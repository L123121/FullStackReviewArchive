#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""运行内容构建脚本的单元测试。"""
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))


if __name__ == "__main__":
    suite = unittest.defaultTestLoader.discover(str(ROOT / "scripts"), pattern="test_*.py")
    result = unittest.TextTestRunner(verbosity=2).run(suite)
    raise SystemExit(0 if result.wasSuccessful() else 1)
