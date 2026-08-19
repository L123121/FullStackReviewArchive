# 前端复习档案馆

一个无需后端、无需安装依赖的个人前端面试复习网站。

## 内容来源

- `前端八股.md`
- `高频手写题汇总.md`
- `高频算法题解析.md`
- `高频代码输出题.md`

## 使用方式

直接双击 `index.html` 即可打开，也可以运行 `pwsh -File ".\serve.ps1"` 启动无依赖本地服务；默认地址为 `http://localhost:4173`。

如果端口被占用，可以指定其他端口：

```powershell
pwsh -File ".\serve.ps1" -Port 4174
```

## 更新题库

请在项目根目录执行；脚本会从 `-SourceRoot` 指向的目录读取上述 Markdown 文件。

```powershell
pwsh -File ".\scripts\build-content.ps1" -SourceRoot "." -OutputFile ".\content.js"
```

收藏、掌握度、最近浏览和连续复习天数存储在浏览器 `localStorage` 中。
