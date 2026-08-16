# 前端复习档案馆

一个无需后端、无需安装依赖的个人前端面试复习网站。

## 内容来源

- `前端八股.md`
- `React生态学习笔记.md`
- `高频手写题汇总.md`
- `高频算法题解析.md`
- `高频代码输出题.md`

## 使用方式

直接双击 `index.html` 即可打开，也可以运行 `serve.ps1` 启动本地服务。

## 更新题库

```powershell
pwsh -File ".\个人前端复习网站\scripts\build-content.ps1" -SourceRoot "." -OutputFile ".\个人前端复习网站\content.js"
```

收藏、掌握度、最近浏览和连续复习天数存储在浏览器 `localStorage` 中。
