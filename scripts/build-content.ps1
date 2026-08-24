# 构建拆分版题库数据(由 Python 脚本生成 content-index.js + content-<key>.js)
# 用法(默认源目录为仓库上一级,输出到仓库根):
#   .\scripts\build-content.ps1
#   .\scripts\build-content.ps1 -SourceRoot "D:/Obsidian/我的知识库" -OutputDir .
param(
  [string]$SourceRoot = "..",
  [string]$OutputDir = ".."
)
$ErrorActionPreference = "Stop"
$sourceRootPath = (Resolve-Path $SourceRoot).Path
$outputPath = if ([System.IO.Path]::IsPathRooted($OutputDir)) {
  [System.IO.Path]::GetFullPath($OutputDir)
} else {
  [System.IO.Path]::GetFullPath((Join-Path (Get-Location) $OutputDir))
}
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$pyScript = Join-Path $scriptDir "build-content.py"
if (-not (Get-Command python -ErrorAction SilentlyContinue)) {
  throw "未找到 python,构建脚本 build-content.py 需要 Python 3"
}
& python $pyScript --src $sourceRootPath --out $outputPath
if ($LASTEXITCODE -ne 0) {
  throw "build-content.py 执行失败(exit code $LASTEXITCODE)"
}
Write-Output "已生成拆分题库文件: content-index.js + content-<key>.js → $outputPath"
