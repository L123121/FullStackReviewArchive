param([string]$SourceRoot = "..", [string]$OutputFile = "..\content.js")
$ErrorActionPreference = "Stop"
$sourceRootPath = (Resolve-Path $SourceRoot).Path
$outputPath = if ([System.IO.Path]::IsPathRooted($OutputFile)) {
  [System.IO.Path]::GetFullPath($OutputFile)
} else {
  [System.IO.Path]::GetFullPath((Join-Path (Get-Location) $OutputFile))
}
$sources = [ordered]@{
  fundamentals = [ordered]@{ title = "前端八股"; subtitle = "Vue · React · JavaScript · CSS · 浏览器 · 工程化 · TypeScript · 性能 · AI"; file = "前端八股.md"; headingLevel = 3 }
  handwritten = [ordered]@{ title = "高频手写题"; subtitle = "从防抖节流到 Promise 与并发控制"; file = "高频手写题汇总.md"; headingLevel = 2 }
  algorithm = [ordered]@{ title = "CodeTop 算法题"; subtitle = "Top 60 高频题 · JavaScript 解法"; file = "高频算法题解析.md"; headingLevel = 2 }
  output = [ordered]@{ title = "代码输出题"; subtitle = "事件循环 · Promise · async/await"; file = "高频代码输出题.md"; headingLevel = 3 }
}
$payload = [ordered]@{}
foreach ($key in $sources.Keys) {
  $meta = $sources[$key]
  $path = Join-Path $sourceRootPath $meta.file
  if (-not (Test-Path $path)) { throw "Missing source file: $path" }
  $payload[$key] = [ordered]@{ title = $meta.title; subtitle = $meta.subtitle; file = $meta.file; headingLevel = $meta.headingLevel; content = Get-Content -Raw -Encoding UTF8 $path }
}
$json = $payload | ConvertTo-Json -Depth 8 -Compress
[System.IO.Directory]::CreateDirectory([System.IO.Path]::GetDirectoryName($outputPath)) | Out-Null
[System.IO.File]::WriteAllText($outputPath, "window.__REVIEW_SOURCES__ = $json;`n", [System.Text.UTF8Encoding]::new($false))
Write-Output "Generated $outputPath"
