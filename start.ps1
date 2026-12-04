<#
  像素生存岛 · 一键启动 / 停止
  用法：
    start.bat              启动网页版（默认 MySQL）
    start.bat h2           启动网页版（内嵌 H2，不依赖 MySQL）
    start.bat desktop      启动桌面像素版（Pygame 窗口）
    start.bat desktop-full 启动桌面像素版（全屏）
    stop.bat               停止网页版占用 8080 / 3000 的进程
#>
param(
    [switch]$Stop,
    [switch]$H2,
    [switch]$Desktop,
    [switch]$Fullscreen
)

$ErrorActionPreference = 'Stop'
$Root     = Split-Path -Parent $MyInvocation.MyCommand.Path
$Backend  = Join-Path $Root 'pixel-survival-backend'
$Frontend = Join-Path $Root 'game-frontend'
$DbProfile = if ($H2) { 'h2' } else { 'mysql' }
$Ports = @(8080, 3000)

function Write-Title($text) {
    Write-Host ''
    Write-Host "  $text" -ForegroundColor Cyan
    Write-Host ('  ' + ('-' * ($text.Length)))
}
function Write-Step($index, $total, $text) {
    Write-Host ("  [{0}/{1}] " -f $index, $total) -ForegroundColor DarkGray -NoNewline
    Write-Host $text
}
function Write-Ok($text)   { Write-Host "  [OK]   $text" -ForegroundColor Green }
function Write-Warn2($text){ Write-Host "  [!]    $text" -ForegroundColor Yellow }
function Write-Err($text)  { Write-Host "  [X]    $text" -ForegroundColor Red }

function Test-Port([int]$port) {
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $iar = $client.BeginConnect('127.0.0.1', $port, $null, $null)
        if (-not $iar.AsyncWaitHandle.WaitOne(400)) { return $false }
        $client.EndConnect($iar)
        return $true
    } catch {
        return $false
    } finally {
        $client.Dispose()
    }
}

function Wait-Http([int]$port, [string]$path, [int]$seconds) {
    $url = "http://127.0.0.1:$port$path"
    $deadline = (Get-Date).AddSeconds($seconds)
    while ((Get-Date) -lt $deadline) {
        try {
            $res = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 3 -ErrorAction Stop
            if ($res.StatusCode -ge 200 -and $res.StatusCode -lt 500) { return $true }
        } catch {
            # 还没起来，继续等
        }
        Start-Sleep -Seconds 2
    }
    return $false
}

function Get-PortOwner([int]$port) {
    try {
        return (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction Stop |
                Select-Object -First 1 -ExpandProperty OwningProcess)
    } catch {
        return $null
    }
}

# ==================== 桌面像素版（Pygame） ====================
if ($Desktop) {
    Set-Location $Root
    Write-Host ''
    Write-Host '  ==================================================' -ForegroundColor DarkCyan
    Write-Host '    像素生存岛 · 桌面像素版' -ForegroundColor White
    Write-Host '    1280x720 窗口 · F11 全屏 · Esc 回标题' -ForegroundColor DarkGray
    Write-Host '  ==================================================' -ForegroundColor DarkCyan

    Write-Title 'Python 环境'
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
    Write-Ok "$exe $($pre -join ' ')  ($ver)"

    Write-Title '依赖'
    if (-not $hasPygame) {
        Write-Warn2 '缺少 pygame，需要安装 pygame-ce（约 10 MB）'
        $answer = Read-Host '       现在安装？(Y/n)'
        if ($answer -and $answer.ToLower().StartsWith('n')) {
            Write-Host '  已取消。手动安装：pip install pygame-ce' -ForegroundColor DarkGray
            Read-Host '按回车退出'
            exit 1
        }
        & $exe @pre -m pip install pygame-ce --index-url https://pypi.org/simple
        if ($LASTEXITCODE -ne 0) {
            Write-Err '安装失败，可换国内源重试：pip install pygame-ce -i https://pypi.tuna.tsinghua.edu.cn/simple'
            Read-Host '按回车退出'
            exit 1
        }
        Write-Ok 'pygame-ce 安装完成'
    } else {
        Write-Ok 'pygame 已就绪'
    }

    Write-Title '启动'
    $gameArgs = @('main.py')
    if ($Fullscreen) { $gameArgs += '--fullscreen' }
    & $exe @pre @gameArgs
    if ($LASTEXITCODE -ne 0) {
        Write-Err "游戏异常退出（code $LASTEXITCODE），可以把上面的报错发我"
        Read-Host '按回车关闭'
    }
    exit $LASTEXITCODE
}

# ==================== 停止 ====================
if ($Stop) {
    Write-Title '停止像素生存岛'
    $killed = 0
    foreach ($port in $Ports) {
        $pid_ = Get-PortOwner $port
        if ($pid_) {
            & taskkill /F /T /PID $pid_ 2>$null | Out-Null
            if ($LASTEXITCODE -eq 0) {
                Write-Ok "已停止 $port (PID=$pid_)"
                $killed++
            } else {
                Write-Warn2 "$port 上的进程 PID=$pid_ 停止失败，可能已退出或无权限"
            }
        } else {
            Write-Host "  [--]   $port 没有在跑" -ForegroundColor DarkGray
        }
    }
    if ($killed -eq 0) { Write-Host "  没有需要停止的服务`n" -ForegroundColor DarkGray }
    Start-Sleep -Seconds 2
    exit 0
}

# ==================== 启动 ====================
Write-Host ''
Write-Host '  ==================================================' -ForegroundColor DarkCyan
Write-Host '    像素生存岛 · 一键启动' -ForegroundColor White
Write-Host '    前端  http://localhost:3000' -ForegroundColor DarkGray
Write-Host '    后端  http://localhost:8080' -ForegroundColor DarkGray
Write-Host "    数据库 $DbProfile" -ForegroundColor DarkGray
Write-Host '  ==================================================' -ForegroundColor DarkCyan

Write-Title '环境检查'
foreach ($cmd in @('java', 'mvn', 'node')) {
    if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) {
        Write-Err "没找到 $cmd，请确认它已安装并在 PATH 里"
        Read-Host '按回车退出'
        exit 1
    }
}
Write-Ok 'java / mvn / node 都在'

Write-Title '数据库'
if ($DbProfile -eq 'mysql') {
    if (-not (Test-Port 3306)) {
        Write-Err 'MySQL 没在 3306 上监听'
        Write-Host '         先启动 MySQL 服务，或者改用内嵌库：start.bat h2' -ForegroundColor DarkGray
        Read-Host '按回车退出'
        exit 1
    }
    Write-Ok 'MySQL 3306 在监听，使用库 pixel_survival'
} else {
    Write-Ok '使用内嵌 H2 文件库（pixel-survival-backend\data）'
}

Write-Title '前端依赖'
if (Test-Path (Join-Path $Frontend 'node_modules')) {
    Write-Ok 'node_modules 已就绪'
} else {
    Write-Warn2 '首次运行，安装前端依赖，可能要几分钟...'
    Push-Location $Frontend
    try {
        & npm install
        if ($LASTEXITCODE -ne 0) { throw 'npm install 失败' }
    } catch {
        Pop-Location
        Write-Err $_.Exception.Message
        Read-Host '按回车退出'
        exit 1
    }
    Pop-Location
    Write-Ok '依赖安装完成'
}

Write-Title '后端 8080'
if (Test-Port 8080) {
    Write-Warn2 '8080 已经在跑，跳过启动（要重启就先跑 stop.bat）'
} else {
    $mvnArgs = 'mvn spring-boot:run'
    if ($DbProfile -eq 'h2') { $mvnArgs += ' -Dspring-boot.run.profiles=h2' }
    Start-Process -FilePath 'cmd.exe' -ArgumentList '/k', $mvnArgs -WorkingDirectory $Backend | Out-Null
    Write-Host '  编译启动中...' -ForegroundColor DarkGray
    if (-not (Wait-Http 8080 '/v3/api-docs' 180)) {
        Write-Err '180 秒内没起来，去看"后端 8080"那个窗口的报错'
        Read-Host '按回车退出'
        exit 1
    }
    Write-Ok '后端就绪 http://localhost:8080/swagger-ui.html'
}

Write-Title '前端 3000'
if (Test-Port 3000) {
    Write-Warn2 '3000 已经在跑，跳过启动'
} else {
    Start-Process -FilePath 'cmd.exe' -ArgumentList '/k', 'npm run dev' -WorkingDirectory $Frontend | Out-Null
    Write-Host '  等待 Next 编译...' -ForegroundColor DarkGray
    if (-not (Wait-Http 3000 '/' 180)) {
        Write-Err '180 秒内没起来，去看"前端 3000"那个窗口的报错'
        Read-Host '按回车退出'
        exit 1
    }
    Write-Ok '前端就绪 http://localhost:3000'
}

Write-Host ''
Write-Host '  全部就绪，正在打开浏览器...' -ForegroundColor Green
Write-Host '  停止服务：双击 stop.bat，或直接关掉那两个黑窗口' -ForegroundColor DarkGray
Write-Host ''
Start-Process 'http://localhost:3000' | Out-Null
Start-Sleep -Seconds 4
exit 0
