import hashlib
import importlib.util
import json
from pathlib import Path
import shutil
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "scripts" / "build-content.py"
SPEC = importlib.util.spec_from_file_location("build_content", SCRIPT)
BUILD = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(BUILD)


class BuildContentTests(unittest.TestCase):
    def test_source_resolution_requires_explicit_or_bundled_sources(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory)
            for meta in BUILD.SOURCES:
                (path / meta["file"]).write_text("# 测试\n", encoding="utf-8")
            self.assertEqual(BUILD.resolve_source(path), path.resolve())
            with self.assertRaises(SystemExit):
                BUILD.resolve_source(path / "missing")

    def test_parse_source_creates_stable_ids_and_keeps_categories(self):
        source = """---
created: 2026-01-01
---
## 模块速查表
| 忽略 |
## JavaScript
### 1. 闭包
第一段
### 2. 原型链
- 第二段
"""
        questions, helpers = BUILD.parse_source("fundamentals", source, 3, "前端八股")
        self.assertEqual(len(questions), 2)
        self.assertEqual(helpers, "")
        self.assertEqual(questions[0]["category"], "JavaScript")
        self.assertNotIn("模块速查表", questions[0]["body"])
        self.assertEqual(questions[0]["id"], BUILD.stable_id("fundamentals", questions[0]["title"], set()))
        self.assertEqual(questions[1]["index"], 2)

    def test_manifest_preserves_provenance_and_updates_hashes(self):
        original = (ROOT / "content-sources.json").read_bytes()
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory)
            source_root = path / "source"
            source_root.mkdir()
            for meta in BUILD.SOURCES:
                (source_root / meta["file"]).write_bytes("# 测试\n".encode("utf-8"))
            output = path / "out"
            output.mkdir()
            shutil.copy2(ROOT / "content-sources.json", output / "content-sources.json")
            stats = {meta["key"]: 1 for meta in BUILD.SOURCES}
            target = BUILD.write_source_manifest(source_root, output, stats)
            data = json.loads(target.read_text(encoding="utf-8"))
            self.assertEqual(len(data["sources"]), 5)
            first = next(item for item in data["sources"] if item["key"] == "fundamentals")
            manifest = json.loads((ROOT / "content-sources.json").read_text(encoding="utf-8"))
            first_source = next(item for item in manifest["sources"] if item["key"] == "fundamentals")
            self.assertEqual(first_source["firstCommit"], "6e0e40de57a64423166d8becf9b80b3da2f5cc49")
            self.assertEqual(first["sha256"], hashlib.sha256("# 测试\n".encode("utf-8")).hexdigest())
        self.assertEqual((ROOT / "content-sources.json").read_bytes(), original)
    def test_manifest_schema_and_build_outputs_are_reproducible(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory)
            source_root = path / "source"
            source_root.mkdir()
            for meta in BUILD.SOURCES:
                (source_root / meta["file"]).write_bytes("# 测试\n".encode("utf-8"))
            output = path / "out"
            output.mkdir()
            stats = {meta["key"]: 1 for meta in BUILD.SOURCES}
            target = BUILD.write_source_manifest(source_root, output, stats)
            data = json.loads(target.read_text(encoding="utf-8"))
            self.assertEqual(data["schemaVersion"], 1)
            self.assertEqual(len(data["sources"]), 5)
            for source in data["sources"]:
                self.assertRegex(source["sha256"], r"^[a-f0-9]{64}$")
                self.assertEqual(source["questions"], stats[source["key"]])

    def test_manifest_generation_does_not_modify_repository_manifest(self):
        original = (ROOT / "content-sources.json").read_bytes()
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory)
            source_root = path / "source"
            source_root.mkdir()
            for meta in BUILD.SOURCES:
                (source_root / meta["file"]).write_bytes("# 测试\n".encode("utf-8"))
            output = path / "out"
            output.mkdir()
            BUILD.write_source_manifest(source_root, output, {meta["key"]: 1 for meta in BUILD.SOURCES})
        self.assertEqual((ROOT / "content-sources.json").read_bytes(), original)


if __name__ == "__main__":
    unittest.main()
