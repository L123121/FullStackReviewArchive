#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""构建拆分版题库数据。

读取 Obsidian 知识库中的 5 个 Markdown 源文件,生成:
  - content-sources.json        来源清单和构建版本(若源目录可用)
  - content-index.js           元数据(题目 id/title/category/index,不含 body),首屏加载
  - content-<key>.js           每题库完整数据(含 body),进入该题库时才懒加载

用法:
  python scripts/build-content.py --src "D:/我的知识库" --out .

`--out` 默认为仓库根目录。不带 --src 时会先检查仓库是否自带原始
Markdown;若两者都不存在则明确报错,不再依赖个人绝对路径。
"""
import argparse
import hashlib
import json
import re
from datetime import datetime
from pathlib import Path

SOURCES = [
    {"key": "fundamentals", "title": "前端八股", "subtitle": "Vue · React · JavaScript · CSS · 浏览器 · 工程化 · TypeScript · 性能 · AI · 监控", "file": "前端八股.md", "headingLevel": 3},
    {"key": "backend", "title": "后端八股", "subtitle": "Node.js · 事件循环 · Stream · MySQL · Redis · 分布式", "file": "后端八股.md", "headingLevel": 3},
    {"key": "handwritten", "title": "高频手写题", "subtitle": "从防抖节流到 Promise 与并发控制", "file": "高频手写题汇总.md", "headingLevel": 2},
    {"key": "algorithm", "title": "CodeTop 算法题", "subtitle": "Top 60 高频题 · JavaScript 解法", "file": "高频算法题解析.md", "headingLevel": 2},
    {"key": "output", "title": "代码输出题", "subtitle": "事件循环 · Promise · async/await", "file": "高频代码输出题.md", "headingLevel": 3},
]

FUNDAMENTAL_MODULES = ["Vue.js", "React", "JavaScript", "CSS", "浏览器 & 网络", "工程化", "TypeScript", "性能优化", "AI相关", "前端监控与埋点", "Web Worker / WebAssembly"]

NON_CATEGORY_HEADINGS = {"模块速查表"}
HELPER_HEADING = "公共辅助代码"


ROOT = Path(__file__).resolve().parents[1]


def clean_title(value):
    return re.sub(r"\s*[⭐🔥]+", " ", value).replace("\u3000", " ")


def stable_id(key, title, seen):
    """按题库 + 标题生成稳定 ID，避免增删题目或题号重排导致进度错位。"""
    normalized = re.sub(r"^\s*\d+(?:\.\d+)?[.、\s]\s*", "", title)
    normalized = re.sub(r"\s+", " ", normalized.replace("`", "")).strip()
    digest = hashlib.sha1(f"{key}:{normalized}".encode("utf-8")).hexdigest()[:10]
    candidate = f"{key}-{digest}"
    suffix = 2
    while candidate in seen:
        candidate = f"{key}-{digest}-{suffix}"
        suffix += 1
    seen.add(candidate)
    return candidate


def parse_source(key, content, heading_level, fallback_category):
    """按标题层级切分题目，返回 (questions, helpers)。

    - 分类标题只更新 category，不写入上一题正文
    - 非题目标题（附录、复习建议、公共辅助代码等）结束当前题目并忽略
    - algorithm 的「公共辅助代码」单独提取为 helpers
    """
    content = re.sub(r"^---[\s\S]*?---\s*", "", content)
    lines = content.split("\n")
    questions = []
    helpers = []
    category = fallback_category
    current = None
    collecting_helpers = False
    category_level = 1 if key == "algorithm" else max(1, heading_level - 1)

    def finish_current():
        nonlocal current
        if current:
            questions.append(current)
            current = None

    for line in lines:
        m = re.match(r"^(#{1,6})\s+(.+)$", line)
        if collecting_helpers:
            if not m:
                helpers.append(line)
                continue
            if len(m.group(1)) <= heading_level:
                collecting_helpers = False
            else:
                helpers.append(line)
                continue
        if m:
            level = len(m.group(1))
            title = clean_title(m.group(2)).strip()
            if key == "algorithm" and level == heading_level and title == HELPER_HEADING:
                finish_current()
                collecting_helpers = True
                continue
            if level == category_level and level < heading_level:
                finish_current()
                if title not in NON_CATEGORY_HEADINGS and (key != "fundamentals" or title in FUNDAMENTAL_MODULES):
                    category = title
                continue
            if level == heading_level:
                finish_current()
                if is_question_heading(key, title):
                    current = {"source": key, "category": category, "title": title, "body_lines": []}
                continue
            if level < heading_level:
                finish_current()
                continue
        if current:
            current["body_lines"].append(line)

    finish_current()

    seen_ids = set()
    for index, q in enumerate(questions):
        q["id"] = stable_id(key, q["title"], seen_ids)
        q["index"] = index + 1
        body = "\n".join(q.pop("body_lines"))
        q["body"] = re.sub(r"\n---\s*$", "", body).strip()
    helper_text = re.sub(r"\n---\s*$", "", "\n".join(helpers)).strip()
    return questions, helper_text


def is_question_heading(key, title):
    if key == "output":
        return bool(re.match(r"^典型题\s*\d+", title))
    return bool(re.match(r"^\d+(?:\.\d+)?[.、\s]", title))


def resolve_source(explicit):
    candidates = [Path(explicit).expanduser()] if explicit else []
    if not explicit:
        candidates.extend([ROOT / "content-src", ROOT.parent / "我的知识库"])
    for candidate in candidates:
        if all((candidate / meta["file"]).is_file() for meta in SOURCES):
            return candidate.resolve()
    locations = ", ".join(str(path) for path in candidates)
    raise SystemExit(f"Missing source Markdown files. Checked: {locations}. Use --src to specify the knowledge-base directory.")


def write_source_manifest(source_root, out_dir, stats):
    manifest_path = ROOT / "content-sources.json"
    if manifest_path.is_file():
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    else:
        manifest = {"schemaVersion": 1, "updatedAt": "", "sources": []}

    by_key = {item["key"]: item for item in manifest.get("sources", [])}
    for meta in SOURCES:
        path = source_root / meta["file"]
        content = path.read_bytes()
        item = by_key.get(meta["key"], {})
        item.update({
            "key": meta["key"],
            "title": meta["title"],
            "file": meta["file"],
            "questions": stats[meta["key"]],
            "sha256": hashlib.sha256(content).hexdigest(),
            "sourceRoot": source_root.as_posix(),
        })
        by_key[meta["key"]] = item
    manifest["schemaVersion"] = 1
    manifest["updatedAt"] = datetime.now().astimezone().isoformat(timespec="seconds")
    manifest["note"] = "来源文件保存在个人 Obsidian 知识库；SHA-256 用于识别构建时使用的版本。sourceRoot 仅作追溯，不是运行依赖。"
    manifest["sources"] = [by_key[meta["key"]] for meta in SOURCES]
    target = Path(out_dir) / "content-sources.json"
    target.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return target


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--src", help="包含 5 个原始 Markdown 文件的目录")
    parser.add_argument("--out", default=str(ROOT))
    args = parser.parse_args()
    source_root = resolve_source(args.src)
    out_dir = Path(args.out).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)

    index_payload = {}
    stats = {}
    for meta in SOURCES:
        path = source_root / meta["file"]
        with path.open(encoding="utf-8") as f:
            content = f.read()
        questions, helpers = parse_source(meta["key"], content, meta["headingLevel"], meta["title"])
        stats[meta["key"]] = len(questions)
        index_payload[meta["key"]] = {
            "title": meta["title"],
            "subtitle": meta["subtitle"],
            "file": meta["file"],
            "headingLevel": meta["headingLevel"],
            "questions": [{k: q[k] for k in ("id", "source", "category", "title", "index")} for q in questions],
        }
        # 每题库一个懒加载文件(含 body)
        body_payload = {
            "title": meta["title"],
            "subtitle": meta["subtitle"],
            "headingLevel": meta["headingLevel"],
            "questions": questions,
        }
        if helpers:
            body_payload["helpers"] = helpers
        out = out_dir / f"content-{meta['key']}.js"
        with out.open("w", encoding="utf-8") as f:
            f.write(f"window.__REVIEW_BODIES__ = window.__REVIEW_BODIES__ || {{}};\n")
            f.write(f"window.__REVIEW_BODIES__[{json.dumps(meta['key'])}] = {json.dumps(body_payload, ensure_ascii=False)};\n")
        print(f"  {out}: {len(questions)} 题, {out.stat().st_size} bytes")

    out = out_dir / "content-index.js"
    with out.open("w", encoding="utf-8") as f:
        f.write(f"window.__REVIEW_INDEX__ = {json.dumps(index_payload, ensure_ascii=False)};\n")
    manifest = write_source_manifest(source_root, out_dir, stats)
    print(f"  {out}: {out.stat().st_size} bytes")
    print(f"  {manifest}: {manifest.stat().st_size} bytes")
    print("done")


if __name__ == "__main__":
    main()
