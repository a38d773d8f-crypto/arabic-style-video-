import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import server


class StudioTests(unittest.TestCase):
    def test_project_can_be_saved_and_reopened(self):
        with tempfile.TemporaryDirectory() as directory:
            original = server.PROJECTS
            server.PROJECTS = Path(directory)
            try:
                server.PROJECTS.mkdir(exist_ok=True)
                saved = server.save_project({
                    "id": "test_project",
                    "name": "فيديو تعليمي",
                    "script": "نص عربي",
                    "scenes": [{"id": "scene_1", "narration": "مرحبا", "duration": 8}],
                    "format": "shorts",
                })
                reopened = server.get_project("test_project")
                self.assertEqual(saved, reopened)
                self.assertEqual(reopened["format"], "shorts")
                self.assertEqual(reopened["scenes"][0]["narration"], "مرحبا")
            finally:
                server.PROJECTS = original

    def test_local_script_and_storyboard_are_generated(self):
        script = server.generate_text({"action": "script", "prompt": "رحلة إلى الفضاء"})
        self.assertEqual(script["provider"], "محلي مجاني")
        self.assertIn("رحلة إلى الفضاء", script["text"])
        board = server.generate_text({"action": "storyboard", "prompt": "المشهد الأول. المشهد الثاني."})
        parsed = json.loads(board["text"])
        self.assertGreaterEqual(len(parsed["scenes"]), 1)
        self.assertTrue(parsed["scenes"][0]["visual"])

    def test_remote_providers_are_locked_without_explicit_free_setup(self):
        with patch.dict(os.environ, {}, clear=True):
            with self.assertRaisesRegex(RuntimeError, "لم نرسل أي طلب"):
                server.generate_text({"action": "script", "prompt": "فكرة", "provider": "gemini"})
            with self.assertRaisesRegex(RuntimeError, "لم نرسل أي طلب"):
                server.pexels_search("nature", "photo")

    def test_media_import_is_local_and_reopenable(self):
        with tempfile.TemporaryDirectory() as directory:
            old_media, old_index = server.MEDIA, server.MEDIA_INDEX
            server.MEDIA = Path(directory) / "media"
            server.MEDIA_INDEX = Path(directory) / "index.json"
            server.MEDIA.mkdir()
            try:
                asset = server.save_upload("صورة.png", b"sample image data")
                self.assertEqual(asset["type"], "image")
                self.assertEqual(server.list_media()[0]["id"], asset["id"])
                self.assertEqual(server.media_path(asset["id"]).read_bytes(), b"sample image data")
            finally:
                server.MEDIA, server.MEDIA_INDEX = old_media, old_index

    def test_subtitles_are_formatted_as_srt(self):
        result = server.make_srt([{"start": 0, "end": 2.5, "text": "أهلاً بالعالم"}], 10)
        self.assertIn("00:00:00,000 --> 00:00:02,500", result)
        self.assertIn("أهلاً بالعالم", result)


if __name__ == "__main__":
    unittest.main()
