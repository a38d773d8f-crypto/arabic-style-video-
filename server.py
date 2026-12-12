#!/usr/bin/env python3
"""Local-only backend for Animation AI Studio; standard library only."""

from __future__ import annotations

import json
import mimetypes
import os
import re
import shutil
import subprocess
import threading
import time
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import quote, unquote, urlparse
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"
PROJECTS = DATA / "projects"
MEDIA = DATA / "media"
RENDERS = DATA / "renders"
MEDIA_INDEX = DATA / "media-index.json"
STATIC = ROOT
MAX_BODY = 24 * 1024 * 1024
GEMINI_MODEL = "gemini-2.5-flash"
COMFY_HOST = "127.0.0.1"
COMFY_PORT = 8188

for folder in (PROJECTS, MEDIA, RENDERS):
    folder.mkdir(parents=True, exist_ok=True)

COMFY_TASKS: dict[str, dict] = {}
COMFY_LOCK = threading.Lock()


def json_bytes(data: object) -> bytes:
    return json.dumps(data, ensure_ascii=False).encode("utf-8")


def safe_id(value: str) -> str:
    if not re.fullmatch(r"[a-zA-Z0-9_-]{1,80}", value or ""):
        raise ValueError("معرّف غير صالح.")
    return value


def get_project(project_id: str) -> dict:
    path = PROJECTS / f"{safe_id(project_id)}.json"
    if not path.is_file():
        raise FileNotFoundError("المشروع غير موجود.")
    return json.loads(path.read_text(encoding="utf-8"))


def save_project(payload: dict) -> dict:
    project_id = safe_id(str(payload.get("id") or uuid.uuid4().hex[:12]))
    name = str(payload.get("name") or "مشروع جديد").strip()[:120]
    project = {
        "id": project_id,
        "name": name or "مشروع جديد",
        "updatedAt": int(time.time()),
        "script": str(payload.get("script") or "")[:100_000],
        "scenes": payload.get("scenes") if isinstance(payload.get("scenes"), list) else [],
        "audioId": payload.get("audioId") if isinstance(payload.get("audioId"), str) else None,
        "subtitles": payload.get("subtitles") if isinstance(payload.get("subtitles"), list) else [],
        "format": payload.get("format") if payload.get("format") in ("landscape", "shorts") else "landscape",
    }
    temp = PROJECTS / f".{project_id}.{uuid.uuid4().hex}.tmp"
    temp.write_bytes(json_bytes(project))
    temp.replace(PROJECTS / f"{project_id}.json")
    return project


def media_path(media_id: str) -> Path:
    media_id = safe_id(media_id)
    matches = list(MEDIA.glob(f"{media_id}.*"))
    if not matches or not matches[0].is_file():
        raise FileNotFoundError("الملف غير موجود.")
    return matches[0]


def register_media(media_id: str, filename: str, kind: str) -> None:
    try:
        index = json.loads(MEDIA_INDEX.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        index = {}
    index[media_id] = {"id": media_id, "name": filename[:120], "type": kind, "url": f"/api/media/{media_id}{Path(filename).suffix.lower()}"}
    MEDIA_INDEX.write_bytes(json_bytes(index))


def list_media() -> list[dict]:
    try:
        index = json.loads(MEDIA_INDEX.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        index = {}
    return [asset for asset in index.values() if media_path(asset["id"]).is_file()]


def free_services() -> list[dict]:
    gemini_ready = bool(os.environ.get("GEMINI_API_KEY")) and os.environ.get("GEMINI_FREE_TIER_CONFIRMED") == "1"
    pexels_ready = bool(os.environ.get("PEXELS_API_KEY")) and os.environ.get("PEXELS_FREE_TIER_CONFIRMED") == "1"
    comfy = local_service(COMFY_HOST, COMFY_PORT)
    piper_model = os.environ.get("PIPER_ARABIC_MODEL", "")
    piper_ready = bool(piper_model and Path(piper_model).is_file() and shutil.which("piper"))
    return [
        {"id": "gemini", "name": "Gemini API (Free Tier)", "kind": "remote", "ready": gemini_ready,
         "message": "يتطلب مفتاح AI Studio وتأكيدًا صريحًا أن الفوترة غير مفعّلة." if not gemini_ready else "مهيأ باستخدام متغيرات البيئة."},
        {"id": "pexels", "name": "Pexels API", "kind": "remote", "ready": pexels_ready,
         "message": "يتطلب مفتاح Pexels وتأكيد شروط الاستخدام المجاني." if not pexels_ready else "مهيأ باستخدام متغيرات البيئة."},
        {"id": "comfyui", "name": "ComfyUI محلي", "kind": "local", "ready": comfy,
         "message": "شغّل ComfyUI على 127.0.0.1:8188 لتحويل المطالبات إلى صور." if not comfy else "متصل محليًا."},
        {"id": "piper", "name": "Piper بصوت عربي محلي", "kind": "local", "ready": piper_ready,
         "message": "ثبّت Piper وجهّز نموذجًا عربيًا محليًا؛ لا يتم تنزيل نماذج تلقائيًا." if not piper_ready else "النموذج العربي المحلي جاهز."},
        {"id": "ffmpeg", "name": "FFmpeg محلي", "kind": "local", "ready": bool(shutil.which("ffmpeg")),
         "message": "ثبّت FFmpeg لتصدير MP4." if not shutil.which("ffmpeg") else "جاهز للتصدير المحلي."},
    ]


def local_service(host: str, port: int) -> bool:
    try:
        with urlopen(f"http://{host}:{port}/system_stats", timeout=1) as response:
            return response.status == 200
    except Exception:
        return False


def remote_json(url: str, headers: dict, body: dict | None = None, timeout: int = 45) -> dict:
    req = Request(url, data=json_bytes(body) if body is not None else None, headers=headers, method="POST" if body is not None else "GET")
    try:
        with urlopen(req, timeout=timeout) as response:
            return json.loads(response.read().decode("utf-8"))
    except HTTPError as exc:
        if exc.code in (402, 429):
            raise RuntimeError("انتهت الحصة المجانية أو تم تجاوز حد الطلبات. أوقفنا الاتصال؛ استخدم البديل المحلي أو حاول لاحقًا.")
        if exc.code in (401, 403):
            raise RuntimeError("رفض المزود الطلب. تحقق من المفتاح وإعدادات الخطة المجانية؛ لم تتم محاولة أي خدمة أخرى.")
        detail = exc.read(1000).decode("utf-8", "replace")
        raise RuntimeError(f"تعذر إكمال الطلب ({exc.code}): {detail}")
    except URLError as exc:
        raise RuntimeError(f"تعذر الاتصال بالمزود المجاني: {exc.reason}")


def generate_text(payload: dict) -> dict:
    action = payload.get("action", "script")
    prompt = str(payload.get("prompt") or "").strip()[:8000]
    if not prompt:
        raise ValueError("اكتب فكرة أو نصًا أولًا.")
    if payload.get("provider") == "gemini":
        if not (os.environ.get("GEMINI_API_KEY") and os.environ.get("GEMINI_FREE_TIER_CONFIRMED") == "1"):
            raise RuntimeError("Gemini غير مفعّل: أضف مفتاح AI Studio وأكد أن الفوترة غير مفعّلة. لم نرسل أي طلب.")
        instructions = {
            "script": "اكتب سيناريو فيديو YouTube عربيًا جذابًا، واضحًا ومناسبًا للمبتدئين. أعد النص فقط.",
            "storyboard": "حوّل النص إلى مشاهد مرتبة. أعد JSON فقط بالشكل {\"scenes\":[{\"narration\":\"...\",\"visual\":\"...\",\"duration\":8}]}، من 3 إلى 12 مشهدًا.",
            "metadata": "اقترح عنوان YouTube ووصفًا موجزًا وكلمات مفتاحية بالعربية. أعد JSON فقط بالشكل {\"title\":\"...\",\"description\":\"...\",\"tags\":[...]}.",
        }
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{GEMINI_MODEL}:generateContent?key={quote(os.environ['GEMINI_API_KEY'])}"
        result = remote_json(url, {"Content-Type": "application/json"}, {
            "system_instruction": {"parts": [{"text": instructions.get(action, instructions["script"])}]},
            "contents": [{"parts": [{"text": prompt}]}],
            "generationConfig": {"temperature": 0.7, "responseMimeType": "application/json" if action in ("storyboard", "metadata") else "text/plain"},
        })
        try:
            text = result["candidates"][0]["content"]["parts"][0]["text"]
        except (KeyError, IndexError, TypeError):
            raise RuntimeError("لم يُرجع Gemini نصًا صالحًا. لم نستخدم مزودًا بديلًا.")
        return {"text": text, "provider": "Gemini API"}
    return {"text": local_text(action, prompt), "provider": "محلي مجاني"}


def local_text(action: str, prompt: str) -> str:
    subject = prompt.strip().rstrip(".؟! ")
    if action == "script":
        return (
            f"العنوان: {subject}\n\n"
            f"المقدمة:\nهل تساءلت يومًا عن {subject}؟ في هذا الفيديو سنشرح الفكرة ببساطة، "
            "ونكتشف أهم التفاصيل خطوة بخطوة.\n\n"
            f"المحتوى:\nأولًا، لنبدأ بالأساسيات المتعلقة بـ {subject}. "
            "تخيّل مثالًا عمليًا يساعدنا على فهم الصورة كاملة. "
            "بعد ذلك، ننتقل إلى النقاط المهمة ونوضح كيف ترتبط ببعضها.\n\n"
            "الخاتمة:\nالآن أصبحت لديك فكرة أوضح. ما رأيك؟ شاركنا رأيك في التعليقات، "
            "ولا تنسَ الاشتراك لمزيد من الفيديوهات."
        )
    if action == "storyboard":
        lines = [line.strip() for line in subject.splitlines() if line.strip()]
        chunks = re.split(r"(?<=[.!؟])\s+", " ".join(lines))
        chunks = [chunk for chunk in chunks if len(chunk) > 4][:12] or [subject]
        scenes = []
        for i, line in enumerate(chunks):
            scenes.append({"narration": line, "visual": f"لقطة سينمائية توضيحية للمشهد: {line[:160]}", "duration": 8})
        return json.dumps({"scenes": scenes}, ensure_ascii=False, indent=2)
    if action == "metadata":
        return json.dumps({"title": subject[:90], "description": f"اكتشف معنا {subject} في هذا الفيديو العربي المبسط.", "tags": ["تعلم", "عربي", subject[:30]]}, ensure_ascii=False, indent=2)
    return subject


def pexels_search(query: str, media_type: str) -> dict:
    if not (os.environ.get("PEXELS_API_KEY") and os.environ.get("PEXELS_FREE_TIER_CONFIRMED") == "1"):
        raise RuntimeError("Pexels غير مفعّل. أضف مفتاح API بعد التحقق من الشروط المجانية؛ لم نرسل أي طلب.")
    endpoint = "videos/search" if media_type == "video" else "search"
    url = f"https://api.pexels.com/v1/{endpoint}?query={quote(query[:120])}&per_page=12"
    data = remote_json(url, {"Authorization": os.environ["PEXELS_API_KEY"]})
    results = []
    for item in (data.get("videos", []) if media_type == "video" else data.get("photos", [])):
        src = item.get("video_files", [{}])[0].get("link") if media_type == "video" else item.get("src", {}).get("large")
        results.append({
            "id": item.get("id"),
            "url": src,
            "preview": item.get("image") if media_type == "video" else item.get("src", {}).get("medium"),
            "photographer": item.get("user", {}).get("name") if media_type == "video" else item.get("photographer"),
            "sourceUrl": item.get("url"),
            "type": media_type,
        })
    return {"results": results, "provider": "Pexels", "license": "تحقق من الترخيص والشروط قبل النشر، واحتفظ ببيانات المصدر."}


def comfy_prompt(prompt: str) -> dict:
    prompt = prompt.strip()[:2000]
    if not prompt:
        raise ValueError("اكتب وصف الصورة أولًا.")
    workflow = {
        "1": {"class_type": "CheckpointLoaderSimple", "inputs": {"ckpt_name": "REPLACE_WITH_AVAILABLE_CHECKPOINT"}},
        "2": {"class_type": "CLIPTextEncode", "inputs": {"text": prompt, "clip": ["1", 1]}},
        "3": {"class_type": "CLIPTextEncode", "inputs": {"text": "blurry, low quality, watermark, text", "clip": ["1", 1]}},
        "4": {"class_type": "EmptyLatentImage", "inputs": {"width": 1024, "height": 1024, "batch_size": 1}},
        "5": {"class_type": "KSampler", "inputs": {"seed": int(time.time()) % (2**32), "steps": 20, "cfg": 7, "sampler_name": "euler", "scheduler": "normal", "denoise": 1, "model": ["1", 0], "positive": ["2", 0], "negative": ["3", 0], "latent_image": ["4", 0]}},
        "6": {"class_type": "VAEDecode", "inputs": {"samples": ["5", 0], "vae": ["1", 2]}},
        "7": {"class_type": "SaveImage", "inputs": {"filename_prefix": "animation-ai-studio", "images": ["6", 0]}},
    }
    try:
        models = remote_json(f"http://{COMFY_HOST}:{COMFY_PORT}/object_info", {})
        checkpoints = models.get("CheckpointLoaderSimple", {}).get("input", {}).get("required", {}).get("ckpt_name", [[]])[0]
        if not checkpoints:
            raise RuntimeError("لم يتم العثور على checkpoint في ComfyUI. أضف نموذجًا محليًا في models/checkpoints.")
        workflow["1"]["inputs"]["ckpt_name"] = checkpoints[0]
        result = remote_json(f"http://{COMFY_HOST}:{COMFY_PORT}/prompt", {}, {"prompt": workflow})
        prompt_id = result.get("prompt_id")
        if not prompt_id:
            raise RuntimeError("رفض ComfyUI سير العمل. تحقق من سجل ComfyUI والنموذج المحلي.")
        with COMFY_LOCK:
            COMFY_TASKS[prompt_id] = {"status": "running", "started": time.time()}
        return {"promptId": prompt_id, "status": "running"}
    except (HTTPError, URLError) as exc:
        raise RuntimeError(f"تعذر الاتصال بـ ComfyUI المحلي: {exc}")


def comfy_status(prompt_id: str) -> dict:
    with COMFY_LOCK:
        task = COMFY_TASKS.get(prompt_id)
    if not task:
        raise FileNotFoundError("مهمة ComfyUI غير موجودة أو انتهت صلاحيتها.")
    try:
        result = remote_json(f"http://{COMFY_HOST}:{COMFY_PORT}/history/{quote(prompt_id)}", {})
        history = result.get(prompt_id)
        if not history:
            if time.time() - task["started"] > 600:
                raise RuntimeError("انتهت مهلة توليد الصورة في ComfyUI.")
            return {"status": "running"}
        images = [im for output in history.get("outputs", {}).values() for im in output.get("images", [])]
        if not images:
            raise RuntimeError("انتهى التوليد دون صورة. تحقق من نموذج ComfyUI.")
        image = images[0]
        image_url = f"http://{COMFY_HOST}:{COMFY_PORT}/view?filename={quote(image['filename'])}&subfolder={quote(image.get('subfolder', ''))}&type={quote(image.get('type', 'output'))}"
        req = Request(image_url)
        with urlopen(req, timeout=30) as response:
            raw = response.read(20 * 1024 * 1024)
        media_id = uuid.uuid4().hex[:16]
        path = MEDIA / f"{media_id}.png"
        path.write_bytes(raw)
        register_media(media_id, "صورة ComfyUI.png", "image")
        with COMFY_LOCK:
            COMFY_TASKS.pop(prompt_id, None)
        return {"status": "complete", "asset": {"id": media_id, "name": "صورة ComfyUI", "type": "image", "url": f"/api/media/{media_id}.png"}}
    except HTTPError as exc:
        raise RuntimeError(f"خطأ من ComfyUI المحلي: {exc.code}")


def save_upload(filename: str, raw: bytes) -> dict:
    extension = Path(filename).suffix.lower()
    allowed = {".png", ".jpg", ".jpeg", ".webp", ".mp3", ".wav", ".m4a", ".ogg"}
    if extension not in allowed:
        raise ValueError("نوع الملف غير مدعوم. استخدم صورة أو ملفًا صوتيًا شائعًا.")
    if not raw or len(raw) > MAX_BODY:
        raise ValueError("الملف فارغ أو أكبر من الحد المسموح (24MB).")
    media_id = uuid.uuid4().hex[:16]
    path = MEDIA / f"{media_id}{extension}"
    path.write_bytes(raw)
    kind = "audio" if extension in {".mp3", ".wav", ".m4a", ".ogg"} else "image"
    register_media(media_id, Path(filename).name, kind)
    return {"id": media_id, "name": Path(filename).name[:120], "type": kind, "url": f"/api/media/{path.name}"}


def make_srt(subtitles: list, duration: float) -> str:
    lines = []
    total = max(1, len(subtitles))
    for index, item in enumerate(subtitles[:300], 1):
        text = str(item.get("text", "")).replace("-->", "→").strip()
        if not text:
            continue
        start = float(item.get("start", (index - 1) * duration / total))
        end = float(item.get("end", index * duration / total))
        start = max(0.0, min(start, duration))
        end = max(start + 0.2, min(end, duration))
        lines.extend([str(index), f"{srt_time(start)} --> {srt_time(end)}", text, ""])
    return "\n".join(lines)


def srt_time(seconds: float) -> str:
    ms = int(seconds * 1000)
    hours, ms = divmod(ms, 3_600_000)
    minutes, ms = divmod(ms, 60_000)
    seconds_whole, ms = divmod(ms, 1000)
    return f"{hours:02}:{minutes:02}:{seconds_whole:02},{ms:03}"


def render_video(payload: dict) -> dict:
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        raise RuntimeError("FFmpeg غير مثبت. ثبّته محليًا ثم أعد المحاولة؛ لم يتم إرسال أي ملف إلى خدمة خارجية.")
    project_id = safe_id(str(payload.get("projectId", "")))
    project = get_project(project_id)
    scenes = payload.get("scenes") or project.get("scenes") or []
    if not scenes:
        raise ValueError("أضف مشهدًا واحدًا على الأقل مع صورة قبل التصدير.")
    assets = []
    total_duration = 0.0
    for scene in scenes[:80]:
        asset_id = scene.get("imageId")
        if not asset_id:
            raise ValueError("يوجد مشهد بلا صورة. استورد صورة أو أنشئها محليًا لكل مشهد.")
        image = media_path(str(asset_id))
        if image.suffix.lower() not in (".png", ".jpg", ".jpeg", ".webp"):
            raise ValueError("أحد أصول المشهد ليس صورة مدعومة.")
        duration = max(1.0, min(float(scene.get("duration", 5)), 120.0))
        assets.append((image, duration))
        total_duration += duration
    audio_id = payload.get("audioId") or project.get("audioId")
    audio = media_path(audio_id) if audio_id else None
    subtitles = payload.get("subtitles") or project.get("subtitles") or []
    width, height = (1080, 1920) if payload.get("format", project.get("format")) == "shorts" else (1920, 1080)
    job = uuid.uuid4().hex[:12]
    srt_file = RENDERS / f"{job}.srt"
    output = RENDERS / f"{job}.mp4"
    srt_file.write_text(make_srt(subtitles, total_duration), encoding="utf-8")
    command = [ffmpeg, "-y", "-hide_banner", "-loglevel", "error"]
    filters = []
    concat_inputs = []
    fps = 30
    for index, (image, duration) in enumerate(assets):
        frames = max(1, int(duration * fps))
        zoom_step = 0.08 / frames
        motion = scenes[index].get("motion", "zoom_in")
        movement = {
            "zoom_in": f"z='min(zoom+{zoom_step:.8f},1.08)'",
            "zoom_out": f"z='max(1.0,1.08-on*{zoom_step:.8f})'",
            "pan_left": f"z='1.08':x='(iw-iw/zoom)*on/{frames}'",
            "pan_right": f"z='1.08':x='(iw-iw/zoom)*(1-on/{frames})'",
            "static": "z='1.0'",
        }.get(motion, f"z='min(zoom+{zoom_step:.8f},1.08)'")
        fade_duration = min(0.25, duration / 4)
        fade_out_start = max(0, duration - fade_duration)
        command.extend(["-loop", "1", "-framerate", "1", "-t", "1", "-i", str(image)])
        filters.append(
            f"[{index}:v]scale={width}:{height}:force_original_aspect_ratio=increase,"
            f"crop={width}:{height},eq=brightness=0.015:contrast=1.04:saturation=1.1,"
            f"zoompan={movement}:y='ih/2-(ih/zoom/2)':d={frames}:s={width}x{height}:fps={fps},"
            f"fade=t=in:st=0:d={fade_duration:.3f},fade=t=out:st={fade_out_start:.3f}:d={fade_duration:.3f},"
            f"format=yuv420p[v{index}]"
        )
        concat_inputs.append(f"[v{index}]")
    if audio:
        command.extend(["-i", str(audio)])
    filters.append(f"{''.join(concat_inputs)}concat=n={len(assets)}:v=1:a=0[vout]")
    video_output = "[vout]"
    if subtitles:
        subtitle_path = str(srt_file).replace("\\", "\\\\").replace(":", "\\:").replace("'", "\\'")
        filters.append(f"[vout]subtitles='{subtitle_path}':charenc=UTF-8:force_style='FontSize=26,Outline=2,Shadow=1,BorderStyle=1,Alignment=2'[vfinal]")
        video_output = "[vfinal]"
    command.extend(["-filter_complex", ";".join(filters), "-map", video_output])
    if audio:
        command.extend(["-map", f"{len(assets)}:a:0", "-af", "apad", "-t", f"{total_duration:.3f}"])
    else:
        command.extend(["-an"])
    command.extend(["-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(output)])
    try:
        result = subprocess.run(command, capture_output=True, text=True, timeout=1800, check=False)
    except subprocess.TimeoutExpired:
        raise RuntimeError("تجاوز التصدير المحلي 30 دقيقة وتوقف.")
    if result.returncode or not output.is_file() or output.stat().st_size == 0:
        output.unlink(missing_ok=True)
        raise RuntimeError(f"فشل FFmpeg في إنتاج الفيديو: {(result.stderr or 'تحقق من ترميز الصور والصوت').strip()[-1200:]}")
    return {"url": f"/api/render/{job}.mp4", "name": f"{project.get('name', 'video')}.mp4", "size": output.stat().st_size}


class Handler(BaseHTTPRequestHandler):
    server_version = "AnimationAIStudio/1.0"

    def log_message(self, fmt, *args):
        print(f"[{self.log_date_time_string()}] {fmt % args}")

    def send_json(self, status: int, data: object):
        raw = json_bytes(data)
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(raw)

    def body_json(self) -> dict:
        length = int(self.headers.get("Content-Length", "0"))
        if length > MAX_BODY:
            raise ValueError("حجم الطلب أكبر من الحد المسموح.")
        raw = self.rfile.read(length)
        return json.loads(raw.decode("utf-8")) if raw else {}

    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path
        try:
            if path == "/api/health":
                return self.send_json(200, {"freeOnlyMode": True, "services": free_services()})
            if path == "/api/projects":
                items = [json.loads(p.read_text(encoding="utf-8")) for p in PROJECTS.glob("*.json")]
                return self.send_json(200, sorted(items, key=lambda x: x.get("updatedAt", 0), reverse=True))
            if path == "/api/media":
                return self.send_json(200, list_media())
            if path.startswith("/api/projects/"):
                return self.send_json(200, get_project(path.rsplit("/", 1)[-1]))
            if path.startswith("/api/comfyui/tasks/"):
                return self.send_json(200, comfy_status(path.rsplit("/", 1)[-1]))
            if path.startswith("/api/media/") or path.startswith("/api/render/"):
                requested = Path(path).name
                base = MEDIA if path.startswith("/api/media/") else RENDERS
                file_path = base / requested
                if not file_path.is_file():
                    return self.send_json(404, {"error": "الملف غير موجود."})
                return self.send_file(file_path)
            if path == "/" or path.startswith("/static/"):
                static_path = STATIC / ("index.html" if path == "/" else path.removeprefix("/static/"))
                if not static_path.is_file() or not static_path.resolve().is_relative_to(STATIC.resolve()):
                    return self.send_json(404, {"error": "الملف غير موجود."})
                return self.send_file(static_path)
            return self.send_json(404, {"error": "المسار غير موجود."})
        except FileNotFoundError as exc:
            self.send_json(404, {"error": str(exc)})
        except Exception as exc:
            self.send_json(500, {"error": str(exc)})

    def send_file(self, path: Path):
        raw = path.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", mimetypes.guess_type(path.name)[0] or "application/octet-stream")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(raw)

    def do_POST(self):
        path = urlparse(self.path).path
        try:
            if path == "/api/projects":
                payload = self.body_json()
                existed = (PROJECTS / f"{safe_id(str(payload.get('id', '')))}.json").is_file() if payload.get("id") else False
                return self.send_json(200 if existed else 201, save_project(payload))
            if path == "/api/generate/text":
                return self.send_json(200, generate_text(self.body_json()))
            if path == "/api/pexels/search":
                payload = self.body_json()
                return self.send_json(200, pexels_search(str(payload.get("query", "")), str(payload.get("type", "photo"))))
            if path == "/api/comfyui/generate":
                return self.send_json(202, comfy_prompt(str(self.body_json().get("prompt", ""))))
            if path == "/api/upload":
                length = int(self.headers.get("Content-Length", "0"))
                if length <= 0 or length > MAX_BODY:
                    return self.send_json(413, {"error": "الملف فارغ أو أكبر من 24MB."})
                filename = unquote(self.headers.get("X-Filename", "upload.png"))
                result = save_upload(filename, self.rfile.read(length))
                return self.send_json(201, result)
            if path == "/api/tts":
                payload = self.body_json()
                model = os.environ.get("PIPER_ARABIC_MODEL")
                piper = shutil.which("piper")
                text = str(payload.get("text", "")).strip()
                if not text or len(text) > 12_000:
                    raise ValueError("أدخل نصًا عربيًا لا يتجاوز 12,000 حرف.")
                if not piper or not model or not Path(model).is_file():
                    raise RuntimeError("محرك Piper أو النموذج العربي المحلي غير جاهز. استورد تسجيلًا صوتيًا أو جهّز نموذجًا عربيًا محليًا.")
                media_id = uuid.uuid4().hex[:16]
                output = MEDIA / f"{media_id}.wav"
                result = subprocess.run([piper, "--model", model, "--output_file", str(output)], input=text, capture_output=True, text=True, timeout=300, check=False)
                if result.returncode or not output.is_file():
                    raise RuntimeError(f"تعذر توليد الصوت المحلي: {(result.stderr or 'خطأ في Piper').strip()[-800:]}")
                register_media(media_id, "تعليق عربي محلي.wav", "audio")
                return self.send_json(201, {"id": media_id, "name": "تعليق عربي محلي.wav", "type": "audio", "url": f"/api/media/{output.name}"})
            if path == "/api/render":
                return self.send_json(201, render_video(self.body_json()))
            return self.send_json(404, {"error": "المسار غير موجود."})
        except ValueError as exc:
            self.send_json(400, {"error": str(exc)})
        except FileNotFoundError as exc:
            self.send_json(404, {"error": str(exc)})
        except RuntimeError as exc:
            self.send_json(503, {"error": str(exc)})
        except Exception as exc:
            self.send_json(500, {"error": f"حدث خطأ غير متوقع: {exc}"})


def main():
    host = os.environ.get("STUDIO_HOST", "127.0.0.1")
    port = int(os.environ.get("STUDIO_PORT", "8000"))
    if host not in ("127.0.0.1", "localhost"):
        raise SystemExit("لأسباب أمنية، يعمل الخادم على الجهاز المحلي فقط.")
    httpd = ThreadingHTTPServer((host, port), Handler)
    print(f"Animation AI Studio is ready: http://{host}:{port}")
    print("Free-only mode is ON. External providers are disabled unless explicitly confirmed.")
    httpd.serve_forever()


if __name__ == "__main__":
    main()
