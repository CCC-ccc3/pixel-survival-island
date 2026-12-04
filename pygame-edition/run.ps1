<#
  像素生存岛 · Pygame 版启动器
  用法：双击 run.bat，或 run.bat -fullscreen 全屏启动

  做三件事：
    1. 找一个装了 pygame 的 Python（优先 py -3，其次 python）
    2. 没有 pygame 就问一句要不要装（pygame-ce，API 兼容原版 pygame）
    3. 启动 main.py
#>
param(
    [switch]$Fullscreen,
    [Parameter(ValueFromRemainingArguments = $true)] $Rest
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $Root

function Write-Step($text) { Write-Host "  $text" -ForegroundColor Cyan }
function Write-Ok($text)   { Write-Host "  [OK] $text" -ForegroundColor Green }
function Write-Err($text)  { Write-Host "  [X]  $text" -ForegroundColor Red }

Write-Host ''
Write-Host '  像素生存岛 · Pygame 桌面版' -ForegroundColor White
Write-Host '  ------------------------------------' -ForegroundColor DarkCyan

# ---------- 1. 找解释器 ----------
$interpreters = @()
if (Get-Command py -ErrorAction SilentlyContinue) {
    $interpreters += , @('py', @('-3'))
}
if (Get-Command python -ErrorAction SilentlyContinue) {
    $interpreters += , @('python', @())
}

if ($interpreters.Count -eq 0) {
    Write-Err '没找到 Python。请先安装 Python 3.9+ 并勾选 Add to PATH'
    Read-Host '按回车退出'
    exit 1
}

$chosen = $null
$hasPygame = $false
foreach ($item in $interpreters) {
    $exe = $item[0]
    $pre = $item[1]
    & $exe @pre --version 2>$null | Out-Null
    if ($LASTEXITCODE -ne 0) { continue }
    if (-not $chosen) { $chosen = $item }
    & $exe @pre -c "import pygame" 2>$null | Out-Null
    if ($LASTEXITCODE -eq 0) {
        $chosen = $item
        $hasPygame = $true
        break
    }
}

if (-not $chosen) {
    Write-Err 'Python 无法运行，请检查安装'
    Read-Host '按回车退出'
    exit 1
}

$exe = $chosen[0]
$pre = $chosen[1]
$ver = (& $exe @pre --version) 2>&1
Write-Ok "使用 $exe $($pre -join ' ')  ($ver)"

# ---------- 2. 依赖 ----------
if (-not $hasPygame) {
    Write-Host '  [..] 缺少 pygame，需要安装 pygame-ce（约 10 MB）' -ForegroundColor Yellow
    $answer = Read-Host '       现在安装？(Y/n)'
    if ($answer -and $answer.ToLower().StartsWith('n')) {
        Write-Host '  已取消。手动安装：pip install pygame-ce' -ForegroundColor DarkGray
        Read-Host '按回车退出'
        exit 1
    }
    & $exe @pre -m pip install pygame-ce --index-url https://pypi.org/simple
    if ($LASTEXITCODE -ne 0) {
        Write-Err '安装失败，可以换国内源重试：pip install pygame-ce -i https://pypi.tuna.tsinghua.edu.cn/simple'
        Read-Host '按回车退出'
        exit 1
    }
    Write-Ok 'pygame-ce 安装完成'
}

# ---------- 3. 启动 ----------
Write-Ok '启动游戏…'
$gameArgs = @('main.py')
if ($Fullscreen) { $gameArgs += '--fullscreen' }
if ($Rest) { $gameArgs += $Rest }
& $exe @pre @gameArgs
if ($LASTEXITCODE -ne 0) {
    Write-Err "游戏异常退出（code $LASTEXITCODE），可以把上面的报错发我"
    Read-Host '按回车关闭'
}
