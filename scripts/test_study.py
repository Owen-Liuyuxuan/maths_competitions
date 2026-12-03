"""Integrity and public-boundary tests for the Olympiad self-study curriculum and web bundle."""
import json
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import unittest

from build_study import FORBIDDEN_PROBLEM_KEYS, build_study_data, load_curriculum


class StudyTests(unittest.TestCase):
    def test_curriculum_mapping_and_references(self):
        root = Path(__file__).resolve().parents[1]
        data = build_study_data(root)
        self.assertEqual(data["stats"]["total_problems"], 240)
        self.assertEqual(data["stats"]["topics"], 6)
        self.assertEqual(data["stats"]["virtual_guides"], 15)
        self.assertEqual(data["stats"]["conclusions"], 21)

        for p in data["problems"]:
            self.assertEqual(p["level"], "高中")
            self.assertTrue(p["study_note"].strip())
            self.assertFalse(FORBIDDEN_PROBLEM_KEYS & p.keys())

    def test_curriculum_uses_katex_delimiters_only(self):
        root = Path(__file__).resolve().parents[1]
        for path in (root / "curriculum").rglob("*.json"):
            txt = path.read_text()
            self.assertFalse(
                re.search(r"(?<!\\)\$[^$\n]+\$", txt),
                f"Found $...$ delimiter in {path.relative_to(root)}; use \\(...\\) or \\[...\\] instead.",
            )

    def test_public_build_includes_study_and_excludes_copyright_content(self):
        root = Path(__file__).resolve().parents[1]
        with tempfile.TemporaryDirectory() as tmp:
            fixture = Path(tmp)
            shutil.copytree(root / "scripts", fixture / "scripts")
            shutil.copytree(root / "web", fixture / "web")
            shutil.copytree(root / "curriculum", fixture / "curriculum")
            (fixture / "catalog").mkdir()
            for name in ("resources.json", "question-index.json", "competitions.json", "review-queue.json"):
                shutil.copy2(root / "catalog" / name, fixture / "catalog" / name)
            shutil.copytree(root / "catalog/editorial", fixture / "catalog/editorial")
            shutil.copytree(root / "catalog/teaching", fixture / "catalog/teaching")

            subprocess.run(
                [sys.executable, str(fixture / "scripts/build.py"), "--public"],
                check=True,
                capture_output=True,
                text=True,
            )
            pub = fixture / "dist/public"
            for fname in ("index.html", "study.html", "study.css", "study.js", "study-data.js"):
                self.assertTrue((pub / fname).is_file(), f"Missing {fname} in public build")
            self.assertIn('href="study.html"', (pub / "index.html").read_text())

            sdata = json.loads(
                (pub / "study-data.js").read_text().removeprefix("window.MATH_STUDY = ").rstrip(";\n")
            )
            self.assertEqual(len(sdata["problems"]), 240)
            for p in sdata["problems"]:
                self.assertFalse(FORBIDDEN_PROBLEM_KEYS & p.keys())

    def test_pages_build_includes_statements_teaching_and_study(self):
        root = Path(__file__).resolve().parents[1]
        with tempfile.TemporaryDirectory() as tmp:
            fixture = Path(tmp)
            shutil.copytree(root / "scripts", fixture / "scripts")
            shutil.copytree(root / "web", fixture / "web")
            shutil.copytree(root / "curriculum", fixture / "curriculum")
            (fixture / "catalog").mkdir()
            for name in ("resources.json", "question-index.json", "competitions.json", "review-queue.json"):
                shutil.copy2(root / "catalog" / name, fixture / "catalog" / name)
            shutil.copytree(root / "catalog/editorial", fixture / "catalog/editorial")
            shutil.copytree(root / "catalog/teaching", fixture / "catalog/teaching")

            subprocess.run(
                [sys.executable, str(fixture / "scripts/build.py"), "--pages"],
                check=True,
                capture_output=True,
                text=True,
            )
            pages = fixture / "dist/pages"
            for fname in ("index.html", "data.js", "study.html", "study.css", "study.js", "study-data.js"):
                self.assertTrue((pages / fname).is_file(), f"Missing {fname} in pages build")
            data = json.loads(
                (pages / "data.js").read_text().removeprefix("window.MATH_ATLAS = ").rstrip(";\n")
            )
            self.assertEqual(data["mode"], "pages")
            q9 = next(q for q in data["questions"] if q["id"] == "chsmo-2026-scoped-A-round1-questions-q9")
            self.assertTrue(q9.get("body_zh"))
            self.assertTrue(q9.get("teaching", {}).get("solution_breakdown"))
            for q in data["questions"]:
                self.assertFalse({"segments", "source_sha256"} & q.keys())
            for r in data["resources"]:
                self.assertNotIn("local_path", r)


if __name__ == "__main__":
    unittest.main()
