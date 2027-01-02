# 全栈复习档案馆

> 把个人全栈知识库整理成可检索、可追踪、随时能复习的 Web 应用。

[在线访问](https://my-review-stash.vercel.app/) · [GitHub 仓库](https://github.com/L123121/FullStackReviewArchive)

![首页截图](./screenshots/home.png)

## 关于项目

这是一个开源的个人全栈复习网站。我将日常积累的前后端知识库内容重新梳理为结构化题库，并通过更适合复习的交互方式呈现，方便在面试准备、查漏补缺和碎片时间学习时快速调用。

**定位说明：应用框架与交互为原创实现；题目为个人知识库整理内容，包含公开技术资料、官方文档、CodeTop 选题与 AI 辅助整理，不宣称全部题目文本原创。** 详细来源、哈希和再分发边界见 [内容来源说明](./CONTENT_SOURCES.md)。

项目不依赖后端服务：复习记录、收藏和掌握状态均保存在浏览器本地，打开网站即可开始使用。

## 功能亮点

- **多维题库**：覆盖前端八股、后端八股、高频手写题、高频算法题和代码输出题。
- **全局检索**：支持跨题库搜索题目、知识点与代码内容，也可使用 `/` 快速聚焦搜索框。
- **针对性复习**：支持随机抽题（优先待复习题目）、收藏重点内容，以及按待复习、未掌握、复习中、已掌握状态筛选。
- **复习计划**：标记掌握度后按间隔安排下次复习，首页汇总今日待复习与薄弱模块。
- **学习轨迹**：记录最近浏览、连续复习天数与各题掌握进度，支持将学习进度导出为 JSON 备份或导入恢复。
- **轻量体验**：原生 HTML、CSS 与 JavaScript 实现，提供明暗主题与响应式布局。

## 内容范围

| 题库 | 覆盖内容 |
| --- | --- |
| 前端八股 | Vue、React、JavaScript、CSS、浏览器与网络、工程化、TypeScript、性能优化、AI、前端监控、Web Worker 等 |
| 后端八股 | Node.js 运行模型、核心 API、内存与性能、工程实践、服务端网络、MySQL、Redis、分布式与架构 |
| 高频手写题 | 常见 JavaScript 手写实现与思路拆解 |
| 高频算法题 | 高频算法题型、解题思路与代码示例 |
| 代码输出题 | 事件循环、Promise、异步流程等高频输出题 |

当前共 **342 题**，其中 **179 题包含代码**。算法题的题号与分类参考 [CodeTop](https://codetop.cc/)，其他题目主要来自个人知识库的持续整理；逐题来源仍在补充中。

## 技术栈

- HTML / CSS / JavaScript
- 浏览器 `localStorage`
- Vercel 部署

## 开源说明

知识库内容会持续整理与更新，欢迎通过 [Issue](https://github.com/L123121/FullStackReviewArchive/issues) 提出勘误、补充建议或体验反馈，也欢迎提交 Pull Request 一起完善。

本项目应用代码基于 [MIT License](./LICENSE) 开源。**MIT 许可证不自动覆盖题目文本、代码示例和第三方资料**；再分发或商业使用前请阅读 [内容来源与再分发说明](./CONTENT_SOURCES.md)。如发现侵权、错误或不严谨之处，欢迎指出。

## 开发与校验

应用是纯静态站点，无需安装依赖即可运行：

```bash
python -m http.server 4173
# 打开 http://localhost:4173
```

```bash
npm test                  # 内容结构、ID、迁移映射、来源清单与脚本语法
npm run check             # 同时运行 Node 内容测试和 Python 构建测试
npm run test:python       # Python 内容构建测试
```

原始 Markdown 默认从仓库内 `content-src/` 读取；个人知识库需显式传入：

```bash
python -I scripts/build-content.py --src "D:/我的知识库" --out .
```

构建会生成 `content-index.js`、五个正文分包和 `content-sources.json`。运行时不依赖知识库目录。
