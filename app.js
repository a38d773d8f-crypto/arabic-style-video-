const $ = (selector, root = document) => root.querySelector(selector);
const workspace = $("#workspace");
const titles = {
  dashboard: "لوحة التحكم", script: "كاتب السيناريو", storyboard: "لوحة المشاهد",
  images: "استوديو الصور", voice: "استوديو الصوت العربي", subtitles: "محرر الترجمة",
  timeline: "الخط الزمني", render: "تصدير الفيديو", youtube: "مساعد YouTube",
  library: "مكتبة المشاريع", services: "الخدمات المجانية",
};
const state = {
  view: "dashboard",
  project: null,
  projects: [],
  assets: [],
  health: null,
  generated: null,
  render: null,
};
const localKey = "animation-ai-studio-projects-v1";

function esc(value = "") {
  return String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
}
function notify(message, error = false) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.toggle("error", error);
  toast.classList.add("show");
  clearTimeout(notify.timer);
  notify.timer = setTimeout(() => toast.classList.remove("show"), 3600);
}
async function api(url, options = {}) {
  const response = await fetch(url, options);
  const type = response.headers.get("content-type") || "";
  const result = type.includes("application/json") ? await response.json() : response;
  if (!response.ok) throw new Error(result.error || `تعذر إكمال الطلب (${response.status}).`);
  return result;
}
function saveLocal() {
  if (!state.project) return;
  state.project.updatedAt = Date.now();
  const projects = JSON.parse(localStorage.getItem(localKey) || "[]");
  const index = projects.findIndex((item) => item.id === state.project.id);
  if (index >= 0) projects[index] = state.project;
  else projects.unshift(state.project);
  localStorage.setItem(localKey, JSON.stringify(projects));
}
async function saveProject(silent = true) {
  if (!state.project) return;
  saveLocal();
  try {
    const saved = await api("/api/projects", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(state.project),
    });
    state.project.updatedAt = saved.updatedAt;
    saveLocal();
    if (!silent) notify("تم حفظ المشروع على هذا الجهاز.");
  } catch (error) {
    if (!silent) notify(`حُفظ محليًا في المتصفح فقط: ${error.message}`, true);
  }
}
function newProject(name = "مشروع جديد") {
  return {
    id: `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    name, updatedAt: Date.now(), script: "", scenes: [], audioId: null, subtitles: [], format: "landscape",
  };
}
async function createProject(name) {
  state.project = newProject(name || "مشروع جديد");
  await saveProject();
  render();
  notify("تم إنشاء المشروع وحفظه.");
}
async function refreshProjects() {
  try {
    const remote = await api("/api/projects");
    const local = JSON.parse(localStorage.getItem(localKey) || "[]");
    state.projects = [...remote];
    for (const project of local) if (!state.projects.some((item) => item.id === project.id)) state.projects.push(project);
  } catch {
    state.projects = JSON.parse(localStorage.getItem(localKey) || "[]");
  }
}
async function openProject(id) {
  let project = state.projects.find((item) => item.id === id);
  try { project = await api(`/api/projects/${encodeURIComponent(id)}`); } catch { /* local browser backup */ }
  if (!project) return notify("تعذر العثور على المشروع.", true);
  state.project = project;
  state.assets = [];
  render();
  notify(`تم فتح «${project.name}».`);
}
function currentProject() {
  if (!state.project) state.project = newProject();
  return state.project;
}
function setView(view) {
  state.view = view;
  render();
}
function heading(title, description, action = "") {
  return `<div class="page-heading"><div><div class="eyebrow">ANIMATION AI STUDIO</div><h1>${title}</h1><p>${description}</p></div>${action}</div>`;
}
function panel(title, body, extra = "") {
  return `<section class="panel ${extra}"><div class="panel-head"><h2>${title}</h2></div>${body}</section>`;
}
function projectLabel() {
  return state.project ? `<span class="status-pill ready">المشروع: ${esc(state.project.name)}</span>` : `<span class="status-pill">لم يُحدد مشروع</span>`;
}
function render() {
  $("#page-title").textContent = titles[state.view] || "لوحة التحكم";
  document.querySelectorAll("[data-view]").forEach((el) => el.classList.toggle("active", el.dataset.view === state.view));
  const page = {
    dashboard: renderDashboard, script: renderScript, storyboard: renderStoryboard,
    images: renderImages, voice: renderVoice, subtitles: renderSubtitles,
    timeline: renderTimeline, render: renderRender, youtube: renderYoutube,
    library: renderLibrary, services: renderServices,
  }[state.view] || renderDashboard;
  workspace.innerHTML = page();
}
function renderDashboard() {
  const scenes = state.project?.scenes || [];
  const projects = state.projects.length;
  const ready = state.health?.services?.filter((s) => s.ready).length || 0;
  return `
    <section class="hero">
      <div class="hero-copy"><div class="eyebrow">YOUR FREE CREATIVE WORKSPACE</div>
        <h1>حوّل فكرتك إلى حكاية مرئية.</h1>
        <p>استوديو عربي متكامل لتخطيط الفيديو وكتابة السيناريو وتجهيز المشاهد وتصدير MP4 محليًا. لا اشتراكات، ولا تحويل تلقائي إلى خدمات مدفوعة.</p>
        <div class="hero-actions"><button class="btn btn-primary" data-action="new-project">＋ مشروع جديد</button><button class="btn btn-secondary" data-view="services">تحقق من الخدمات ◈</button></div>
      </div><div class="hero-art"><span>✦</span></div>
    </section>
    <div class="grid grid-4" style="margin:18px 0">
      <div class="panel stat-card"><div class="stat-label">المشاريع المحفوظة</div><div class="stat-value">${projects}</div><div class="stat-foot">محليًا على جهازك</div></div>
      <div class="panel stat-card"><div class="stat-label">مشاهد المشروع الحالي</div><div class="stat-value">${scenes.length}</div><div class="stat-foot">${state.project ? esc(state.project.name) : "ابدأ مشروعك الأول"}</div></div>
      <div class="panel stat-card"><div class="stat-label">خدمات جاهزة الآن</div><div class="stat-value">${ready}<span style="font-size:14px;color:#9298aa"> / 5</span></div><div class="stat-foot">محلية أو مجانية ومؤكدة</div></div>
      <div class="panel stat-card"><div class="stat-label">وضع التشغيل</div><div class="stat-value" style="font-size:20px;color:var(--green)">مجاني فقط</div><div class="stat-foot">منع البدائل المدفوعة</div></div>
    </div>
    <div class="panel" style="margin-bottom:18px"><div class="panel-head"><h2>سير العمل</h2>${projectLabel()}</div>
      <div class="workflow">
        ${workflowLink("script","✎","اكتب السيناريو","الفكرة إلى نص عربي")}
        ${workflowLink("storyboard","▤","قسّم المشاهد","خطط الصور والسرد")}
        ${workflowLink("images","▧","جهز الوسائط","صورك أو ComfyUI")}
        ${workflowLink("voice","♫","أضف الصوت","Piper محلي أو ملف")}
        ${workflowLink("render","▶","صدّر الفيديو","MP4 على جهازك")}
      </div>
    </div>
    ${panel("متابعة المشروع", state.project ? `<div class="grid grid-2"><div><strong>${esc(state.project.name)}</strong><p class="muted">${scenes.length} مشاهد · ${state.project.script ? "سيناريو محفوظ" : "أضف سيناريو للبدء"}</p><button class="btn btn-primary" data-view="timeline">متابعة التحرير ←</button></div><div class="notice info">الحفظ تلقائي محليًا. لن تغادر ملفاتك الجهاز عند استخدام محرر المشروع أو التصدير.</div></div>` : `<div class="empty"><div class="empty-icon">✦</div><p>لا يوجد مشروع مفتوح بعد. أنشئ مشروعًا جديدًا للبدء بكتابة السيناريو وتقسيم المشاهد.</p><button class="btn btn-primary" style="margin-top:14px" data-action="new-project">إنشاء أول مشروع</button></div>`)}
  `;
}
function workflowLink(view, icon, title, caption) {
  return `<a class="workflow-step" href="#" data-view="${view}"><span class="step-icon">${icon}</span><span><strong>${title}</strong><small>${caption}</small></span></a>`;
}
function renderScript() {
  const p = currentProject();
  return `${heading("كاتب السيناريو", "أنشئ نصًا عربيًا أو حسّنه باستخدام مولّد محلي مجاني. اتصال Gemini اختياري ويتطلب تأكيد المجانية من الخادم.", projectLabel())}
    <div class="grid grid-2">
      ${panel("١. الفكرة وإعدادات النص", `<div class="form-grid">
        <div class="field"><label for="script-idea">ما فكرة الفيديو؟</label><textarea id="script-idea" placeholder="مثال: كيف تتشكل السحب ولماذا تمطر؟">${esc(p.script)}</textarea><small>يمكنك كتابة الفكرة أو نص كامل لتحسينه.</small></div>
        <div class="input-row"><div class="field"><label for="script-provider">طريقة التوليد</label><select id="script-provider"><option value="local">محلي مجاني (دون اتصال)</option><option value="gemini">Gemini API المجاني (يتطلب إعدادًا)</option></select></div><div class="field"><label for="script-tone">الأسلوب (للتوجيه المحلي)</label><select id="script-tone"><option>وثائقي مبسط</option><option>حماسي</option><option>تعليمي</option><option>قصصي</option></select></div></div>
        <div class="form-actions"><button class="btn btn-primary" data-action="generate-script">✦ إنشاء السيناريو</button><button class="btn btn-secondary" data-action="save-project">حفظ المشروع</button></div>
      </div>`)}
      ${panel("٢. السيناريو", `<div class="field"><label for="script-output">النص قابل للتحرير</label><textarea id="script-output" class="large" placeholder="سيظهر السيناريو هنا...">${esc(p.script)}</textarea></div><div class="form-actions"><button class="btn btn-secondary" data-action="use-script">حفظ النص في المشروع</button><button class="btn btn-quiet" data-view="storyboard">تقسيم إلى مشاهد ←</button></div><p class="footer-note">لا يتم حفظ مفتاح API داخل المتصفح أو المشروع. عند تجاوز الحصة يتوقف الطلب وتظهر رسالة؛ لا يوجد تحويل تلقائي.</p>`)}
    </div>`;
}
function renderStoryboard() {
  const p = currentProject();
  return `${heading("لوحة المشاهد", "حوّل السيناريو إلى لقطات مرتبة مع تعليق وأوصاف صور قابلة للتعديل.", projectLabel())}
    <div class="grid grid-2">
      ${panel("إنشاء لوحة قصصية", `<div class="field"><label for="story-source">النص المراد تقسيمه</label><textarea id="story-source" class="large" placeholder="اكتب السيناريو أو أنشئه أولًا...">${esc(p.script)}</textarea></div>
        <div class="input-row" style="margin-top:12px"><div class="field"><label for="story-provider">المعالجة</label><select id="story-provider"><option value="local">تقسيم محلي مجاني</option><option value="gemini">Gemini API المجاني (اختياري)</option></select></div><div class="field"><label for="story-count">المشاهد التقريبية</label><select id="story-count"><option value="auto">تلقائي حسب النص</option><option value="6">قصير (حتى 6)</option><option value="12">مفصل (حتى 12)</option></select></div></div>
        <div class="form-actions"><button class="btn btn-primary" data-action="generate-storyboard">تقسيم النص إلى مشاهد</button><button class="btn btn-secondary" data-action="add-scene">＋ إضافة مشهد</button></div>`)}
      ${panel(`المشاهد (${p.scenes.length})`, p.scenes.length ? `<div class="scene-list">${p.scenes.map((s, i) => sceneCard(s, i)).join("")}</div><div class="form-actions"><button class="btn btn-primary" data-action="save-project">حفظ التعديلات</button><button class="btn btn-secondary" data-view="images">تجهيز الصور ←</button></div>` : `<div class="empty"><div class="empty-icon">▤</div><p>ابدأ بتقسيم السيناريو. تستطيع تعديل السرد والوصف والمدة لكل مشهد.</p></div>`)}
    </div>`;
}
function sceneCard(scene, index) {
  const asset = state.assets.find((item) => item.id === scene.imageId);
  const imageAssets = state.assets.filter((item) => item.type === "image");
  return `<article class="scene-card" data-scene="${esc(scene.id)}"><span class="scene-number">${index + 1}</span><div class="scene-meta">
    <div class="field"><label>التعليق الصوتي</label><textarea data-scene-field="narration">${esc(scene.narration)}</textarea></div>
    <div class="field"><label>وصف الصورة</label><textarea data-scene-field="visual">${esc(scene.visual)}</textarea></div>
  </div><div class="scene-side"><div class="scene-thumb">${asset ? `<img src="${esc(asset.url)}" alt="">` : `<span>▧</span>`}</div><div class="field"><label>الصورة</label><select data-scene-image aria-label="اختر صورة للمشهد"><option value="">اختر صورة…</option>${imageAssets.map((item) => `<option value="${esc(item.id)}" ${item.id === scene.imageId ? "selected" : ""}>${esc(item.name)}</option>`).join("")}</select></div><div class="field"><label>الحركة</label><select data-scene-field="motion"><option value="zoom_in" ${!scene.motion || scene.motion === "zoom_in" ? "selected" : ""}>تقريب Zoom In</option><option value="zoom_out" ${scene.motion === "zoom_out" ? "selected" : ""}>إبعاد Zoom Out</option><option value="pan_left" ${scene.motion === "pan_left" ? "selected" : ""}>تحريك لليسار</option><option value="pan_right" ${scene.motion === "pan_right" ? "selected" : ""}>تحريك لليمين</option><option value="static" ${scene.motion === "static" ? "selected" : ""}>ثابت</option></select></div><div class="field"><label>المدة بالثواني</label><input type="number" min="1" max="120" data-scene-field="duration" value="${Number(scene.duration) || 5}"></div><button class="btn btn-quiet" data-action="remove-scene" data-id="${esc(scene.id)}">حذف المشهد</button></div></article>`;
}
function renderImages() {
  currentProject();
  return `${heading("استوديو الصور", "ولّد صورة في ComfyUI المحلي، ابحث عن وسائط Pexels المجانية، أو استورد ملفاتك.", projectLabel())}
    <div class="grid grid-2">
      ${panel("توليد محلي عبر ComfyUI", `<div class="field"><label for="image-prompt">وصف الصورة (يفضّل وصف المشهد بالإنجليزية للحصول على نتائج أفضل)</label><textarea id="image-prompt" placeholder="Cinematic scene, soft lighting, wide composition..."></textarea></div>
        <div class="notice info" style="margin-top:12px">يتصل التطبيق فقط بـ ComfyUI على جهازك (127.0.0.1:8188)، ويستخدم checkpoint موجودًا لديك. لا ينزّل نماذج تلقائيًا.</div>
        <div class="form-actions"><button class="btn btn-primary" data-action="generate-image">✦ توليد محلي</button></div><div id="image-progress" class="hint" style="margin-top:12px"></div>`)}
      ${panel("بحث في Pexels", `<div class="field"><label for="pexels-query">ابحث عن صورة أو مقطع مجاني</label><div class="input-row"><input id="pexels-query" placeholder="nature, desert, city..."><select id="pexels-type" style="max-width:110px"><option value="photo">صور</option><option value="video">فيديو</option></select><button class="btn btn-secondary" data-action="pexels-search">بحث</button></div></div>
        <p class="footer-note">يتطلب إعداد مفتاح Pexels اختياريًا على الخادم. سجّل مصدر كل ملف وتحقق من الترخيص قبل النشر.</p><div id="pexels-results" class="media-result"></div>`)}
    </div>
    <div class="panel" style="margin-top:17px"><div class="panel-head"><h2>استيراد وإدارة الوسائط</h2><label class="btn btn-secondary" for="asset-upload">＋ استيراد ملفات</label><input id="asset-upload" type="file" accept="image/png,image/jpeg,image/webp,audio/*" multiple hidden></div>
      <p class="hint">الصور والصوت المدعومة حتى 24MB لكل ملف. تُحفظ محليًا في مجلد data/media.</p>
      ${state.assets.length ? `<div class="asset-grid">${state.assets.map(assetCard).join("")}</div>` : `<div class="empty"><div class="empty-icon">▧</div><p>لا توجد وسائط في هذه الجلسة. استورد صورك أو اتصل بـ ComfyUI المحلي.</p></div>`}
    </div>`;
}
function assetCard(asset) {
  const media = asset.type === "audio" ? `<audio controls src="${esc(asset.url)}"></audio>` : `<img src="${esc(asset.url)}" alt="${esc(asset.name)}">`;
  return `<div class="asset-card">${media}<div class="asset-info"><strong>${esc(asset.name)}</strong><small>${asset.type === "audio" ? "ملف صوت" : "صورة محلية"}</small></div></div>`;
}
function renderVoice() {
  const p = currentProject();
  const audio = state.assets.find((asset) => asset.id === p.audioId);
  return `${heading("استوديو الصوت العربي", "ولّد الصوت باستخدام نموذج عربي محلي في Piper، أو استورد تسجيلك. لا يستخدم التطبيق خدمات TTS مدفوعة.", projectLabel())}
    <div class="grid grid-2">
      ${panel("توليد التعليق الصوتي محليًا", `<div class="field"><label for="voice-text">نص التعليق</label><textarea id="voice-text" class="large" placeholder="ألصق هنا نص السيناريو أو مقطعًا منه...">${esc(p.script)}</textarea><small>تأكد من جودة النموذج ونطقه العربي قبل اعتماده.</small></div>
        <div class="notice info" style="margin-top:12px">يلزم تثبيت Piper وتجهيز ملف نموذج عربي على جهازك. لا يتم تنزيل الصوت أو النموذج من الإنترنت.</div>
        <div class="form-actions"><button class="btn btn-primary" data-action="generate-voice">♫ توليد صوت محلي</button><label class="btn btn-secondary" for="audio-upload">استيراد تسجيل</label><input id="audio-upload" type="file" accept="audio/*" hidden></div>`)}
      ${panel("المقطع الصوتي للمشروع", audio ? `<div class="asset-card">${`<audio controls src="${esc(audio.url)}"></audio>`}<div class="asset-info"><strong>${esc(audio.name)}</strong><small>مرفق بالمشروع</small></div></div><div class="form-actions"><button class="btn btn-danger" data-action="remove-audio">إزالة الصوت</button></div>` : `<div class="empty"><div class="empty-icon">♫</div><p>لم تتم إضافة تعليق صوتي بعد. ولّد صوتًا محليًا أو استورد تسجيلًا عربيًا.</p></div>`)}
    </div>
    <div class="notice" style="margin-top:17px">ملاحظة: دعم العربية وجودة النطق يعتمدان على نموذج Piper الذي توفره بنفسك. لا نعلن دعمًا صوتيًا قبل تثبيت النموذج واختبار الناتج.</div>`;
}
function renderSubtitles() {
  const p = currentProject();
  return `${heading("محرر الترجمة", "أنشئ مقاطع ترجمة أولية من مشاهدك، ثم راجع النص والتوقيت يدويًا قبل التصدير.", projectLabel())}
    <div class="panel">
      <div class="panel-head"><h2>الترجمة العربية</h2><div class="form-actions" style="margin:0"><button class="btn btn-secondary" data-action="auto-subtitles">إنشاء من السرد</button><button class="btn btn-secondary" data-action="add-subtitle">＋ سطر</button></div></div>
      <div class="notice info" style="margin-bottom:15px">التوقيت الابتدائي موزع على مدد المشاهد، وهو تقديري. عدّله ليتزامن بدقة مع التعليق الصوتي. تُضمّن الترجمة أثناء إخراج MP4.</div>
      <div id="subtitle-list">${p.subtitles.map((item, index) => subtitleRow(item, index)).join("")}</div>
      ${p.subtitles.length ? `<div class="form-actions"><button class="btn btn-primary" data-action="save-project">حفظ الترجمة</button><button class="btn btn-quiet" data-action="download-srt">تنزيل SRT</button></div>` : `<div class="empty"><div class="empty-icon">▱</div><p>أنشئ ترجمة من المشاهد أو أضف سطرًا يدويًا.</p></div>`}
    </div>`;
}
function subtitleRow(item, index) {
  return `<div class="subtitle-row" data-subtitle="${index}"><input type="number" min="0" step="0.1" aria-label="البداية بالثواني" value="${Number(item.start) || 0}" data-sub-field="start"><input type="number" min="0" step="0.1" aria-label="النهاية بالثواني" value="${Number(item.end) || 0}" data-sub-field="end"><input aria-label="نص الترجمة" value="${esc(item.text)}" data-sub-field="text"><button class="btn btn-quiet" title="حذف" data-action="remove-subtitle" data-id="${index}">×</button></div>`;
}
function renderTimeline() {
  const p = currentProject();
  const total = p.scenes.reduce((sum, scene) => sum + (Number(scene.duration) || 0), 0);
  const audio = state.assets.find((asset) => asset.id === p.audioId);
  return `${heading("الخط الزمني", "رتّب المشاهد والصور والصوت. التصدير محلي ويستخدم مؤثر تحريك Zoom خفيفًا.", projectLabel())}
    <div class="grid grid-2">
      ${panel("المشاهد والوسائط", `<div class="field"><label for="project-name">اسم المشروع</label><input id="project-name" value="${esc(p.name)}"></div>
        <div class="field" style="margin-top:12px"><label for="project-format">صيغة YouTube</label><select id="project-format"><option value="landscape" ${p.format !== "shorts" ? "selected" : ""}>16:9 — فيديو عادي، 1080p</option><option value="shorts" ${p.format === "shorts" ? "selected" : ""}>9:16 — YouTube Shorts، 1080p</option></select></div>
        <div class="divider"></div>
        ${p.scenes.length ? `<div class="scene-list">${p.scenes.map((s, i) => sceneCard(s, i)).join("")}</div>` : `<div class="empty"><p>لا توجد مشاهد بعد. أنشئ لوحة قصصية أولًا.</p><button class="btn btn-primary" data-view="storyboard">إنشاء مشاهد</button></div>`}
        <div class="form-actions"><button class="btn btn-secondary" data-action="add-scene">＋ مشهد</button><button class="btn btn-primary" data-action="save-project">حفظ المشروع</button></div>`)}
      ${panel("المسارات", `<h3>الصورة والمشهد</h3>${p.scenes.length ? `<div class="table-wrap"><table><thead><tr><th>المشهد</th><th>المدة</th><th>الصورة</th></tr></thead><tbody>${p.scenes.map((s,i)=>`<tr><td>${i+1}. ${esc(s.narration.slice(0,35) || "مشهد")}</td><td>${Number(s.duration)||5}ث</td><td>${s.imageId ? "مرفقة" : "تحتاج صورة"}</td></tr>`).join("")}</tbody></table></div>` : `<p class="muted">المشاهد ستظهر هنا.</p>`}
        <div class="divider"></div><h3>التعليق الصوتي</h3>${audio ? `<audio controls src="${esc(audio.url)}" style="width:100%"></audio>` : `<p class="muted">لا يوجد ملف صوت مرفق.</p>`}<div class="divider"></div>
        <div class="grid grid-2"><div><div class="stat-label">مدة المشاهد التقديرية</div><strong>${Math.floor(total/60)}:${String(Math.round(total%60)).padStart(2,"0")}</strong></div><div><div class="stat-label">الترجمة</div><strong>${p.subtitles.length} سطر</strong></div></div>
        <div class="form-actions"><button class="btn btn-secondary" data-view="images">إدارة الصور</button><button class="btn btn-secondary" data-view="subtitles">تحرير الترجمة</button><button class="btn btn-primary" data-view="render">انتقال إلى التصدير ←</button></div>`)}
    </div>
    <p class="footer-note">يمكنك إضافة صورة لكل مشهد عبر بطاقة المشهد بعد استيراد الصور. بيانات المشروع تحفظ تلقائيًا محليًا.</p>`;
}
function renderRender() {
  const p = currentProject();
  const ready = state.health?.services?.find((s) => s.id === "ffmpeg")?.ready;
  return `${heading("تصدير Remotion / MP4", "تصدير FFmpeg محلي إلى فيديو MP4 بدقة 1080p، مع مقاس Shorts أو 16:9 وترجمة مضمّنة.", projectLabel())}
    <div class="grid grid-2">
      ${panel("إعدادات التصدير", `<div class="notice ${ready ? "success" : ""}">${ready ? "FFmpeg متاح على هذا الجهاز. سيتم التصدير محليًا دون رفع ملفات." : "FFmpeg غير مكتشف. ثبّته محليًا لتفعيل تصدير MP4."}</div>
        <div class="field" style="margin-top:15px"><label for="render-format">مقاس الفيديو — 1080p</label><select id="render-format"><option value="landscape" ${p.format !== "shorts" ? "selected" : ""}>1920×1080 — 16:9 YouTube</option><option value="shorts" ${p.format === "shorts" ? "selected" : ""}>1080×1920 — Shorts 9:16</option></select></div>
        <div class="form-actions"><button class="btn btn-primary" data-action="render-video" ${!ready ? "disabled" : ""}>▶ تصدير MP4 محليًا</button><button class="btn btn-secondary" data-view="timeline">مراجعة الخط الزمني</button></div><div id="render-state" class="hint" style="margin-top:12px"></div><div id="render-result" style="margin-top:14px">${state.render ? renderLink(state.render) : ""}</div>`)}
      ${panel("قائمة التحقق", `<div class="service-row"><span class="service-icon">▤</span><div><strong>مشاهد مع صور</strong><small>${p.scenes.filter(s=>s.imageId).length} من ${p.scenes.length} مشاهد لديها صورة</small></div><span class="status-pill ${p.scenes.length && p.scenes.every(s=>s.imageId) ? "ready" : "locked"}">${p.scenes.length && p.scenes.every(s=>s.imageId) ? "جاهز" : "مطلوب"}</span></div>
        <div class="service-row"><span class="service-icon">♫</span><div><strong>ملف الصوت</strong><small>اختياري؛ يُزامن إلى مدة الفيديو</small></div><span class="status-pill ${p.audioId ? "ready" : ""}">${p.audioId ? "مرفق" : "اختياري"}</span></div>
        <div class="service-row"><span class="service-icon">▱</span><div><strong>الترجمة العربية</strong><small>${p.subtitles.length} سطر ترجمة</small></div><span class="status-pill ${p.subtitles.length ? "ready" : ""}">${p.subtitles.length ? "مضافة" : "اختياري"}</span></div>
        <p class="footer-note">يتطلب صورة واحدة لكل مشهد. مدة التصدير تعتمد على جهازك، ويُستخدم H.264 مع تحريك Zoom بسيط.</p>`)}
    </div>
    <div class="notice" style="margin-top:17px">Remotion لم يُضف كتبعّية مدفوعة أو خدمة تصيير سحابية. هذا الإصدار ينجز التصيير محليًا عبر FFmpeg؛ لا يُدّعى دعم Remotion.</div>`;
}
function renderLink(result) {
  return `<div class="download-box"><div><strong>اكتمل التصدير</strong><small>${esc(result.name)} · ${(result.size/1048576).toFixed(1)} MB</small></div><a class="btn btn-primary" download="${esc(result.name)}" href="${esc(result.url)}">تنزيل MP4</a></div>`;
}
function renderYoutube() {
  const p = currentProject();
  return `${heading("مساعد YouTube", "جهّز عنوان الفيديو والوصف والكلمات المفتاحية. النشر يتم يدويًا من حسابك ولا تُطلب بيانات دخول YouTube.", projectLabel())}
    <div class="grid grid-2">
      ${panel("إنشاء بيانات وصفية", `<div class="field"><label for="youtube-topic">فكرة الفيديو أو السيناريو</label><textarea id="youtube-topic" class="large" placeholder="اكتب موضوع الفيديو...">${esc(p.script)}</textarea></div><div class="input-row" style="margin-top:12px"><div class="field"><label for="youtube-provider">المعالجة</label><select id="youtube-provider"><option value="local">محلي مجاني</option><option value="gemini">Gemini API المجاني (اختياري)</option></select></div></div><div class="form-actions"><button class="btn btn-primary" data-action="youtube-metadata">إنشاء اقتراحات</button></div>`)}
      ${panel("النتيجة", `<div class="field"><label for="youtube-title">عنوان مقترح</label><input id="youtube-title" placeholder="عنوان جذاب وواضح"></div><div class="field" style="margin-top:12px"><label for="youtube-description">الوصف</label><textarea id="youtube-description" placeholder="وصف الفيديو وروابطه ومصادر الوسائط..."></textarea></div><div class="field" style="margin-top:12px"><label for="youtube-tags">كلمات مفتاحية (مفصولة بفواصل)</label><input id="youtube-tags" placeholder="تعلم, تقنية, ..."></div><div class="form-actions"><button class="btn btn-secondary" data-action="copy-youtube">نسخ البيانات</button></div>`)}
    </div><div class="notice info" style="margin-top:17px">الإصدار الحالي مساعد إعداد فقط؛ لا يرفع فيديوهات أو يتصل بحساب YouTube.</div>`;
}
function renderLibrary() {
  return `${heading("مكتبة المشاريع", "افتح مشروعًا محفوظًا أو أنشئ مشروعًا جديدًا. الحفظ المحلي يعمل حتى عند عدم تشغيل الخادم.", `<button class="btn btn-primary" data-action="new-project">＋ مشروع جديد</button>`)}
    ${state.projects.length ? `<div class="grid grid-3">${state.projects.map((p) => `<article class="panel"><div class="panel-head"><h2>${esc(p.name)}</h2><span class="status-pill">${p.format === "shorts" ? "Shorts" : "16:9"}</span></div><p class="muted">${(p.scenes || []).length} مشاهد · ${p.script ? "سيناريو موجود" : "مسودة فارغة"}</p><small class="muted">آخر تحديث: ${new Date(p.updatedAt || Date.now()).toLocaleString("ar")}</small><div class="form-actions"><button class="btn btn-primary" data-action="open-project" data-id="${esc(p.id)}">فتح المشروع</button></div></article>`).join("")}</div>` : `<div class="panel empty"><div class="empty-icon">▦</div><p>مكتبتك فارغة حاليًا. أنشئ مشروعًا ليُحفظ تلقائيًا هنا.</p></div>`}`;
}
function renderServices() {
  const services = state.health?.services || [];
  const icons = { gemini: "✦", pexels: "▧", comfyui: "▣", piper: "♫", ffmpeg: "▶" };
  return `${heading("الخدمات المجانية", "Free Only Mode دائم التشغيل. لا يمكن تفعيل اشتراك أو خدمة مدفوعة من الواجهة.", `<button class="btn btn-secondary" data-action="refresh-health">↻ تحديث الحالة</button>`)}
    <div class="panel" style="margin-bottom:17px"><div class="notice success"><strong>حماية التكلفة مفعّلة.</strong> لا توجد مفاتيح محفوظة في الواجهة ولا ترقية تلقائية. كل اتصال شبكي اختياري ومحدّد بمضيف مجاني allowlist.</div>
    ${services.length ? services.map((s) => `<div class="service-row"><span class="service-icon">${icons[s.id] || "◈"}</span><div><strong>${esc(s.name)}</strong><small>${esc(s.message)}</small></div><span class="status-pill ${s.ready ? "ready" : s.kind === "remote" ? "locked" : ""}">${s.ready ? "جاهز" : s.kind === "remote" ? "مقفل" : "غير متاح"}</span></div>`).join("") : `<div class="empty"><p>تعذر فحص الخدمات الآن. تحقق من تشغيل الخادم المحلي.</p></div>`}</div>
    <div class="grid grid-2">
      ${panel("تجهيز Gemini المجاني (اختياري)", `<p class="muted">لا يُرسل طلب قبل ضبط مفتاح موثوق من Google AI Studio وتأكيد أن المشروع يستخدم Free Tier مع تعطيل الفوترة.</p><pre class="output-box" style="min-height:auto;direction:ltr;text-align:left">GEMINI_API_KEY=your_ai_studio_key\nGEMINI_FREE_TIER_CONFIRMED=1</pre><p class="footer-note">ضع القيم في بيئة تشغيل الخادم فقط، لا في ملفات الواجهة أو Git. استخدام مفتاح مشروع مفعّل عليه دفع يتعارض مع هذا التطبيق.</p>`)}
      ${panel("تجهيز الخدمات المحلية", `<p class="muted">ComfyUI: شغّله على 127.0.0.1:8188 وثبّت checkpoint محليًا. لا تنزيل تلقائي ولا اتصال بعنوان بعيد.</p><pre class="output-box" style="min-height:auto;direction:ltr;text-align:left">PIPER_ARABIC_MODEL=/absolute/path/to/arabic.onnx\n# install ffmpeg and piper locally</pre><p class="footer-note">لا يدعم Piper كل الأصوات العربية؛ اختبر ناتجًا قصيرًا بنفسك قبل اعتماد النموذج.</p>`)}
      ${panel("تجهيز Pexels المجاني (اختياري)", `<p class="muted">استخدم مفتاح Pexels الرسمي بعد مراجعة الترخيص والحدود المجانية، ولا تفعّل أي اشتراك أو خطة مدفوعة.</p><pre class="output-box" style="min-height:auto;direction:ltr;text-align:left">PEXELS_API_KEY=your_pexels_key\nPEXELS_FREE_TIER_CONFIRMED=1</pre><p class="footer-note">تُعرض بيانات المصدر في نتائج البحث؛ وثّق الأصل والترخيص عند استخدام الوسيط.</p>`)}
      ${panel("سياسة الطلبات", `<p class="muted">الخوادم البعيدة المثبتة في الخادم هي Gemini وPexels فقط. مزود التوليد المحلي محصور على localhost. خطأ حصة 429/402 يوقف الطلب ولا يبدّل المزود.</p><div class="notice">عند عدم وضوح المجانية: يبقى التكامل مقفلًا. لا يتم حفظ الأسرار في المشروع أو المتصفح.</div>`)}
    </div>`;
}

async function uploadFile(file) {
  const result = await api("/api/upload", { method: "POST", headers: { "X-Filename": encodeURIComponent(file.name) }, body: file });
  state.assets.unshift(result);
  return result;
}
function persistSceneFields() {
  if (!state.project) return;
  document.querySelectorAll("[data-scene]").forEach((card) => {
    const scene = state.project.scenes.find((item) => item.id === card.dataset.scene);
    if (!scene) return;
    card.querySelectorAll("[data-scene-field]").forEach((field) => {
      const key = field.dataset.sceneField;
      scene[key] = key === "duration" ? Math.max(1, Number(field.value) || 5) : field.value;
    });
  });
  saveProject();
}
function persistSubtitles() {
  if (!state.project) return;
  state.project.subtitles = [...document.querySelectorAll("[data-subtitle]")].map((row) => ({
    start: Math.max(0, Number(row.querySelector('[data-sub-field="start"]').value) || 0),
    end: Math.max(0.1, Number(row.querySelector('[data-sub-field="end"]').value) || 0),
    text: row.querySelector('[data-sub-field="text"]').value,
  }));
  saveProject();
}
async function generateText(action, prompt, provider) {
  return api("/api/generate/text", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, prompt, provider }) });
}
function parseScenes(text) {
  const clean = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const result = JSON.parse(clean);
  if (!Array.isArray(result.scenes)) throw new Error("صيغة المشاهد غير صالحة.");
  return result.scenes;
}
function addScene(scene = {}) {
  const p = currentProject();
  p.scenes.push({ id: `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`, narration: scene.narration || "", visual: scene.visual || "", duration: Number(scene.duration) || 6, imageId: null, motion: "zoom_in" });
  saveProject();
}
function autoSubtitles() {
  const p = currentProject();
  const scenes = p.scenes.filter((scene) => scene.narration.trim());
  if (!scenes.length) return notify("أضف مشاهد تحتوي على نص سرد أولًا.", true);
  let offset = 0;
  p.subtitles = scenes.map((scene) => {
    const start = offset;
    offset += Number(scene.duration) || 5;
    return { start, end: offset, text: scene.narration.trim() };
  });
  render();
  saveProject();
}
function srtString() {
  const time = (value) => {
    const milliseconds = Math.max(0, Math.round(Number(value) * 1000));
    const h = Math.floor(milliseconds / 3600000);
    const m = Math.floor(milliseconds % 3600000 / 60000);
    const s = Math.floor(milliseconds % 60000 / 1000);
    const ms = milliseconds % 1000;
    return `${String(h).padStart(2,"0")}:${String(m).padStart(2,"0")}:${String(s).padStart(2,"0")},${String(ms).padStart(3,"0")}`;
  };
  return currentProject().subtitles.map((line, i) => `${i+1}\n${time(line.start)} --> ${time(line.end)}\n${line.text}`).join("\n\n");
}
function downloadText(filename, text, mime = "text/plain;charset=utf-8") {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([text], { type: mime }));
  link.download = filename;
  link.click();
  URL.revokeObjectURL(link.href);
}
function attachAssetToScene(asset) {
  const scenes = currentProject().scenes;
  if (!scenes.length) addScene({ visual: asset.name });
  const sceneId = prompt("اكتب رقم المشهد لإرفاق الصورة به (1 = أول مشهد):", "1");
  if (sceneId === null) return;
  const index = Number(sceneId) - 1;
  if (!Number.isInteger(index) || index < 0 || index >= currentProject().scenes.length) return notify("رقم المشهد غير صالح.", true);
  currentProject().scenes[index].imageId = asset.id;
  saveProject();
  render();
  notify("تم إرفاق الصورة بالمشهد.");
}

document.addEventListener("click", async (event) => {
  const viewButton = event.target.closest("[data-view]");
  if (viewButton) { event.preventDefault(); setView(viewButton.dataset.view); return; }
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const action = button.dataset.action;
  try {
    if (action === "new-project") {
      const name = prompt("اسم المشروع:", "مشروعي الأول");
      if (name !== null) await createProject(name.trim() || "مشروع جديد");
    } else if (action === "save-project") {
      persistSceneFields();
      await saveProject(false);
    } else if (action === "use-script") {
      currentProject().script = $("#script-output").value;
      await saveProject(false);
    } else if (action === "generate-script") {
      const promptText = $("#script-idea").value.trim();
      if (!promptText) return notify("اكتب فكرة الفيديو أولًا.", true);
      button.disabled = true; button.textContent = "جارٍ الإنشاء…";
      const result = await generateText("script", promptText, $("#script-provider").value);
      currentProject().script = result.text;
      render();
      notify(`أُنشئ النص عبر ${result.provider}.`);
    } else if (action === "generate-storyboard") {
      const promptText = $("#story-source").value.trim();
      if (!promptText) return notify("اكتب السيناريو أولًا.", true);
      button.disabled = true; button.textContent = "جارٍ التقسيم…";
      const provider = $("#story-provider").value;
      const result = await generateText("storyboard", promptText, provider);
      const scenes = parseScenes(result.text);
      const max = Number($("#story-count").value);
      currentProject().script = promptText;
      currentProject().scenes = scenes.slice(0, Number.isFinite(max) ? max : 12).map((scene, i) => ({
        id: `s_${Date.now().toString(36)}_${i}`, narration: scene.narration || "", visual: scene.visual || "", duration: Number(scene.duration) || 6, imageId: null, motion: "zoom_in",
      }));
      await saveProject();
      render();
      notify(`تم تقسيم السيناريو إلى ${currentProject().scenes.length} مشاهد.`);
    } else if (action === "add-scene") {
      addScene(); render();
    } else if (action === "remove-scene") {
      persistSceneFields();
      currentProject().scenes = currentProject().scenes.filter((s) => s.id !== button.dataset.id);
      await saveProject(); render();
    } else if (action === "pexels-search") {
      const query = $("#pexels-query").value.trim();
      if (!query) return notify("اكتب عبارة البحث.", true);
      button.disabled = true; button.textContent = "بحث…";
      const result = await api("/api/pexels/search", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query, type: $("#pexels-type").value }) });
      $("#pexels-results").innerHTML = result.results.map((item) => `<a href="${esc(item.sourceUrl)}" target="_blank" rel="noopener noreferrer" title="${esc(item.photographer || "Pexels")}"><img src="${esc(item.preview || item.url)}" alt=""><span>${esc(item.photographer || "Pexels")} · فتح المصدر</span></a>`).join("") || `<p class="hint">لا توجد نتائج.</p>`;
      notify("تحقق من الترخيص والمصدر قبل استخدام الوسيط.");
    } else if (action === "generate-image") {
      const promptText = $("#image-prompt").value.trim();
      if (!promptText) return notify("اكتب وصف الصورة.", true);
      button.disabled = true;
      const progress = $("#image-progress"); progress.textContent = "تم إرسال المهمة إلى ComfyUI المحلي…";
      const job = await api("/api/comfyui/generate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prompt: promptText }) });
      while (true) {
        await new Promise((resolve) => setTimeout(resolve, 1800));
        const status = await api(`/api/comfyui/tasks/${encodeURIComponent(job.promptId)}`);
        if (status.status === "complete") {
          state.assets.unshift(status.asset); progress.textContent = "اكتمل توليد الصورة محليًا."; render(); notify("تم توليد الصورة وحفظها محليًا."); break;
        }
        progress.textContent = "ComfyUI يعمل… قد يستغرق التوليد عدة دقائق.";
      }
    } else if (action === "generate-voice") {
      const text = $("#voice-text").value.trim();
      if (!text) return notify("أدخل نص التعليق الصوتي.", true);
      button.disabled = true; button.textContent = "جارٍ التوليد…";
      const result = await api("/api/tts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
      state.assets.unshift(result); currentProject().audioId = result.id;
      await saveProject(); render(); notify("تم توليد الصوت باستخدام Piper المحلي.");
    } else if (action === "remove-audio") {
      currentProject().audioId = null; await saveProject(); render();
    } else if (action === "auto-subtitles") {
      persistSceneFields(); autoSubtitles();
    } else if (action === "add-subtitle") {
      persistSubtitles();
      currentProject().subtitles.push({ start: 0, end: 3, text: "" }); render();
    } else if (action === "remove-subtitle") {
      persistSubtitles(); currentProject().subtitles.splice(Number(button.dataset.id), 1); render(); saveProject();
    } else if (action === "download-srt") {
      persistSubtitles(); downloadText(`${currentProject().name}.srt`, "\uFEFF" + srtString(), "text/srt;charset=utf-8");
    } else if (action === "render-video") {
      persistSceneFields(); persistSubtitles();
      currentProject().format = $("#render-format").value;
      await saveProject();
      button.disabled = true; $("#render-state").textContent = "التصيير يعمل محليًا… لا تغلق الصفحة.";
      state.render = null;
      const result = await api("/api/render", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ projectId: currentProject().id, format: currentProject().format, scenes: currentProject().scenes, subtitles: currentProject().subtitles, audioId: currentProject().audioId }) });
      state.render = result; $("#render-state").textContent = ""; $("#render-result").innerHTML = renderLink(result);
      notify("اكتمل تصدير الفيديو على جهازك.");
    } else if (action === "youtube-metadata") {
      const promptText = $("#youtube-topic").value.trim();
      if (!promptText) return notify("أدخل فكرة الفيديو أولًا.", true);
      button.disabled = true;
      const result = await generateText("metadata", promptText, $("#youtube-provider").value);
      const metadata = JSON.parse(result.text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, ""));
      $("#youtube-title").value = metadata.title || "";
      $("#youtube-description").value = metadata.description || "";
      $("#youtube-tags").value = (metadata.tags || []).join(", ");
      notify(`أُنشئت الاقتراحات عبر ${result.provider}.`);
    } else if (action === "copy-youtube") {
      const text = `${$("#youtube-title").value}\n\n${$("#youtube-description").value}\n\n${$("#youtube-tags").value}`;
      await navigator.clipboard.writeText(text);
      notify("تم نسخ بيانات الفيديو.");
    } else if (action === "open-project") {
      await openProject(button.dataset.id);
    } else if (action === "refresh-health") {
      await checkHealth(); render(); notify("تم تحديث حالة الخدمات.");
    }
  } catch (error) {
    notify(error.message || "حدث خطأ. تحقق من الإعدادات ثم حاول مجددًا.", true);
    const currentButton = document.querySelector(`[data-action="${action}"]`);
    if (currentButton) { currentButton.disabled = false; currentButton.textContent = currentButton.dataset.originalText || currentButton.textContent.replace(/…|بحث|جارٍ.*$/, "إعادة المحاولة"); }
  }
});

document.addEventListener("change", async (event) => {
  const input = event.target;
  if (input.matches("#asset-upload, #audio-upload")) {
    for (const file of input.files || []) {
      try {
        const asset = await uploadFile(file);
        if (asset.type === "audio") currentProject().audioId = asset.id;
        else if (currentProject().scenes.length === 1 && !currentProject().scenes[0].imageId) currentProject().scenes[0].imageId = asset.id;
        await saveProject();
        notify(`تم استيراد ${asset.name}.`);
      } catch (error) { notify(error.message, true); }
    }
    render();
  } else if (input.matches("#project-format")) {
    currentProject().format = input.value; saveProject();
  } else if (input.matches("[data-scene-image]")) {
    const scene = input.closest("[data-scene]");
    const item = currentProject().scenes.find((candidate) => candidate.id === scene.dataset.scene);
    if (item) item.imageId = input.value || null;
    saveProject();
    render();
  } else if (input.matches("#asset-upload")) {
    render();
  }
});
document.addEventListener("input", (event) => {
  const input = event.target;
  if (input.matches("[data-scene-field]")) persistSceneFields();
  if (input.matches("[data-sub-field]")) persistSubtitles();
  if (input.matches("#project-name")) {
    currentProject().name = input.value || "مشروع جديد";
    saveProject();
  }
});
async function checkHealth() {
  try {
    state.health = await api("/api/health");
    const ready = state.health.services.filter((s) => s.ready).length;
    $("#server-label").textContent = `${ready} خدمات جاهزة`;
    $("#server-dot").parentElement.classList.remove("offline");
  } catch {
    state.health = null;
    $("#server-label").textContent = "وضع المتصفح المحلي فقط";
    $("#server-dot").parentElement.classList.add("offline");
  }
}
async function init() {
  await Promise.all([checkHealth(), refreshProjects(), loadAssets()]);
  if (state.projects.length) state.project = state.projects[0];
  render();
}
async function loadAssets() {
  try { state.assets = await api("/api/media"); } catch { state.assets = []; }
}
init();
