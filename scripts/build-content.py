#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""构建拆分版题库数据。

读取 Obsidian 知识库中的 5 个 Markdown 源文件,生成:
  - content-index.js           元数据(题目 id/title/category/index,不含 body),首屏加载
  - content-<key>.js           每题库完整数据(含 body),进入该题库时才懒加载

用法:
  python scripts/build-content.py --src "D:/我的知识库" --out .
"""
import argparse
import hashlib
import json
import os
import re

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


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--src", default=r"D:/我的知识库")
    parser.add_argument("--out", default=".")
    args = parser.parse_args()

    index_payload = {}
    for meta in SOURCES:
        path = os.path.join(args.src, meta["file"])
        if not os.path.exists(path):
            raise SystemExit(f"Missing source file: {path}")
        with open(path, encoding="utf-8") as f:
            content = f.read()
        questions, helpers = parse_source(meta["key"], content, meta["headingLevel"], meta["title"])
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
        out = os.path.join(args.out, f"content-{meta['key']}.js")
        with open(out, "w", encoding="utf-8") as f:
            f.write(f"window.__REVIEW_BODIES__ = window.__REVIEW_BODIES__ || {{}};\n")
            f.write(f"window.__REVIEW_BODIES__[{json.dumps(meta['key'])}] = {json.dumps(body_payload, ensure_ascii=False)};\n")
        print(f"  {out}: {len(questions)} 题, {os.path.getsize(out)} bytes")

    out = os.path.join(args.out, "content-index.js")
    with open(out, "w", encoding="utf-8") as f:
        f.write(f"window.__REVIEW_INDEX__ = {json.dumps(index_payload, ensure_ascii=False)};\n")
    print(f"  {out}: {os.path.getsize(out)} bytes")
    print("done")


if __name__ == "__main__":
    main()
