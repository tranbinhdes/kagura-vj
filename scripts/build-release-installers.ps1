#Requires -Version 5.1
<#
.SYNOPSIS
  KAGURA VJ v2.5.3 — Multi-Platform Installer Packager
  Created by Trần Bình (© 2026 Trần Bình)

  Produces under .\release-installers\:
    1) KAGURA-VJ-v2.5.3-Windows-Setup-Neural-AI.exe      (Native Windows GUI Setup Wizard — Offline Embedded Neural AI)
    2) KAGURA-VJ-v2.5.3-Windows-Setup-Full-Local-AI.exe  (Native Windows GUI Setup Wizard — Full + Local Ollama AI)
    3) KAGURA-VJ-v2.5.3-macOS-Linux-Installers.zip       (macOS & Linux 2-edition installer scripts + guides)
#>
param(
    [string]$ProjectRoot = 'D:\Antigravity Project\kagura-vj-rust',
    [string]$Version = '2.5.3'
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$ExePath       = Join-Path $ProjectRoot 'kagura-vj.exe'
$WebView2Dll   = Join-Path $ProjectRoot 'WebView2Loader.dll'
$IconPath      = Join-Path $ProjectRoot 'src-tauri\icons\icon.ico'
$WizardCs      = Join-Path $ProjectRoot 'scripts\KaguraSetupWizard.cs'
$UninstallerCs = Join-Path $ProjectRoot 'scripts\KaguraUninstaller.cs'
$CscExe        = 'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe'

if (-not (Test-Path $ExePath))       { throw "Missing $ExePath — build release binary first." }
if (-not (Test-Path $WebView2Dll))   { throw "Missing $WebView2Dll — required runtime DLL for WebView2." }
if (-not (Test-Path $WizardCs))      { throw "Missing $WizardCs." }
if (-not (Test-Path $UninstallerCs)) { throw "Missing $UninstallerCs." }
if (-not (Test-Path $CscExe))        { throw "Missing .NET Framework C# compiler: $CscExe" }

$OutRoot  = Join-Path $ProjectRoot 'release-installers'
$StageDir = Join-Path $OutRoot '_staging'
New-Item -ItemType Directory -Force -Path $OutRoot | Out-Null
# Clean old zip/bat artifacts so release-installers stays crisp
Get-ChildItem -Path $OutRoot -Force | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force -Path $StageDir | Out-Null

# Compile native Windows GUI Uninstaller .exe (zero PowerShell!)
$UninstExe = Join-Path $StageDir 'Uninstall-KAGURA-VJ.exe'
$uninstArgs = @(
    '/nologo',
    '/target:winexe',
    '/optimize+',
    '/platform:x64',
    "/out:$UninstExe",
    '/r:System.Windows.Forms.dll',
    '/r:System.Drawing.dll'
)
if (Test-Path $IconPath) { $uninstArgs += "/win32icon:$IconPath" }
$uninstArgs += $UninstallerCs
& $CscExe @uninstArgs
if ($LASTEXITCODE -ne 0) {
    throw "csc.exe failed building Uninstall-KAGURA-VJ.exe (exit $LASTEXITCODE)"
}
Write-Host "BUILT NATIVE GUI UNINSTALLER: $UninstExe" -ForegroundColor Cyan

$BaseSettingsNeural = @'
{
  "version": 1,
  "uiLang": "vi",
  "aiConfig": {
    "backend": "embedded_neural",
    "autoFallback": true,
    "genreProfile": "auto",
    "ollamaModel": "qwen2.5:3b"
  },
  "audioPrefs": {
    "mode": "wasapi",
    "demoAudible": false
  },
  "stage": {
    "mood": "cyberpunk",
    "shaderId": "cyberpunk_01",
    "paletteId": "auto",
    "postFxMode": "bloom",
    "cssEngineMode": "auto",
    "safeStrobe": true,
    "autoCycle": true,
    "bgRelease": 0.55,
    "aiBgBounce": true,
    "overlayAutoCycle": true,
    "adaptive": {
      "mode": "suggest",
      "targetFps": 60,
      "renderScale": 0.67,
      "postFxEnabled": true,
      "igpuMode": true
    },
    "overlay": {
      "id": "neon_opening",
      "name": "Neon Opening",
      "enabled": true,
      "displayMode": "text",
      "text": "DJ KAGURA",
      "subtext": "TOKYO NIGHT",
      "effect": "wave_ribbon",
      "textScale": 1.0,
      "logoScale": 1.0,
      "audioReactive": true,
      "affectedByPostFX": false
    }
  }
}
'@

$BaseSettingsOllama = $BaseSettingsNeural -replace '"backend": "embedded_neural"', '"backend": "ollama_local"'

function Build-WinSetupExe {
    param(
        [string]$OutExeName,
        [string]$SettingsJson,
        [bool]$IsFullLocalAi
    )
    $payDir = Join-Path $StageDir ("pay_" + ($OutExeName -replace '[^a-zA-Z0-9]', '_'))
    $payZip = "$payDir.zip"
    New-Item -ItemType Directory -Force -Path $payDir | Out-Null

    Copy-Item -Path $ExePath -Destination (Join-Path $payDir 'kagura-vj.exe') -Force
    Copy-Item -Path $WebView2Dll -Destination (Join-Path $payDir 'WebView2Loader.dll') -Force
    Copy-Item -Path $UninstExe -Destination (Join-Path $payDir 'Uninstall-KAGURA-VJ.exe') -Force
    [System.IO.File]::WriteAllText((Join-Path $payDir 'kagura-settings.default.json'), $SettingsJson, [System.Text.UTF8Encoding]::new($false))

    if (Test-Path $payZip) { Remove-Item -Force $payZip }
    Compress-Archive -Path (Join-Path $payDir '*') -DestinationPath $payZip -CompressionLevel Optimal

    $outExe = Join-Path $OutRoot $OutExeName
    $cscArgs = @(
        '/nologo',
        '/target:winexe',
        '/optimize+',
        '/platform:x64',
        "/out:$outExe",
        "/resource:$payZip,KaguraPayload.zip",
        '/r:System.Windows.Forms.dll',
        '/r:System.Drawing.dll',
        '/r:System.IO.Compression.dll',
        '/r:System.IO.Compression.FileSystem.dll',
        '/r:Microsoft.CSharp.dll'
    )
    if (Test-Path $IconPath) { $cscArgs += "/win32icon:$IconPath" }
    if ($IsFullLocalAi) { $cscArgs += '/define:FULL_LOCAL_AI' }
    $cscArgs += $WizardCs

    & $CscExe @cscArgs
    if ($LASTEXITCODE -ne 0) {
        throw "csc.exe failed building $OutExeName (exit $LASTEXITCODE)"
    }
    $sizeMb = [math]::Round((Get-Item $outExe).Length / 1MB, 2)
    Write-Host "BUILT WINDOWS EXE INSTALLER: $outExe ($sizeMb MB)" -ForegroundColor Green
}

Build-WinSetupExe -OutExeName "KAGURA-VJ-v$Version-Windows-Setup-Neural-AI.exe"     -SettingsJson $BaseSettingsNeural -IsFullLocalAi $false
Build-WinSetupExe -OutExeName "KAGURA-VJ-v$Version-Windows-Setup-Full-Local-AI.exe" -SettingsJson $BaseSettingsOllama -IsFullLocalAi $true

# ---------- Package macOS & Linux 2-Edition Installer Bundle ----------
$UnixDir = Join-Path $StageDir "KAGURA-VJ-v$Version-macOS-Linux-Installers"
New-Item -ItemType Directory -Force -Path $UnixDir | Out-Null
Copy-Item -Path (Join-Path $ProjectRoot 'scripts\install-macos.sh') -Destination (Join-Path $UnixDir 'install-macos.sh') -Force
Copy-Item -Path (Join-Path $ProjectRoot 'scripts\install-linux.sh') -Destination (Join-Path $UnixDir 'install-linux.sh') -Force

# macOS double-click .command launchers
[System.IO.File]::WriteAllText((Join-Path $UnixDir 'Install-macOS-Neural-AI.command'), "#!/usr/bin/env bash`ncd `"`$(dirname `"`$0`")`"`nchmod +x install-macos.sh`n./install-macos.sh --neural-only`n", [System.Text.UTF8Encoding]::new($false))
[System.IO.File]::WriteAllText((Join-Path $UnixDir 'Install-macOS-Full-Local-AI.command'), "#!/usr/bin/env bash`ncd `"`$(dirname `"`$0`")`"`nchmod +x install-macos.sh`n./install-macos.sh --with-local-ai`n", [System.Text.UTF8Encoding]::new($false))

$UnixGuide = @"
====================================================================
  KAGURA VJ v$Version — HƯỚNG DẪN CÀI ĐẶT CHO macOS & LINUX
  Tác quyền: © 2026 Trần Bình — Được tạo bởi Trần Bình
====================================================================

A. TRÊN macOS (Apple Silicon M1/M2/M3/M4 & Intel, macOS 12+)
   - Bản 1 (Chỉ AI Neural offline): Nhấp đúp Install-macOS-Neural-AI.command
     hoặc chạy Terminal: bash install-macos.sh --neural-only
   - Bản 2 (Full + Local AI Ollama): Nhấp đúp Install-macOS-Full-Local-AI.command
     hoặc chạy Terminal: bash install-macos.sh --with-local-ai
   - Ứng dụng được cài vào /Applications/KAGURA VJ.app.

B. TRÊN LINUX (Ubuntu / Debian / Fedora / Arch)
   - Bản 1 (Chỉ AI Neural offline): bash install-linux.sh --neural-only
   - Bản 2 (Full + Local AI Ollama): bash install-linux.sh --with-local-ai
   - Tạo sẵn biểu tượng KAGURA VJ trong menu ứng dụng và lệnh CLI 'kagura-vj'.

C. XÂY DỰNG FILE .dmg (macOS) & .AppImage / .deb (Linux) TỰ ĐỘNG
   - Đẩy tag v$Version lên GitHub (workflow .github/workflows/release-multiplatform.yml)
     để GitHub Actions tự động biên dịch sẵn bản cài đặt native cho cả 3 hệ điều hành!
"@
[System.IO.File]::WriteAllText((Join-Path $UnixDir 'HUONG-DAN-MACOS-LINUX.txt'), $UnixGuide, [System.Text.UTF8Encoding]::new($true))

$UnixZip = Join-Path $OutRoot "KAGURA-VJ-v$Version-macOS-Linux-Installers.zip"
Compress-Archive -Path $UnixDir -DestinationPath $UnixZip -CompressionLevel Optimal
$unixMb = [math]::Round((Get-Item $UnixZip).Length / 1MB, 2)
Write-Host "BUILT MACOS/LINUX INSTALLER BUNDLE: $UnixZip ($unixMb MB)" -ForegroundColor Green

Remove-Item -Recurse -Force $StageDir -ErrorAction SilentlyContinue
Write-Host 'ALL MULTI-PLATFORM INSTALLERS BUILT SUCCESSFULLY!' -ForegroundColor Cyan
