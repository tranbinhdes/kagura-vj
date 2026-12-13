#Requires -Version 5.1
<#
.SYNOPSIS
  KAGURA VJ Native v3.3.0 - 100% Pure Rust GPU Release & Native Windows Installer Packager
  Created by Trần Bình (© 2026 Trần Bình)

  Produces under .\release-native\:
    1) KAGURA-VJ-Native-v3.3.0-Portable.exe                       (Single-File Portable Native GPU .exe - 0% WebView2)
    2) KAGURA-VJ-Native-v3.3.0-Windows-Setup.exe                  (1-Click Native Windows GUI Setup - Offline Embedded Neural AI)
    3) KAGURA-VJ-Native-v3.3.0-Windows-Setup-Full-Local-AI.exe    (1-Click Native Windows GUI Setup - Full + Local Ollama AI)
#>
param(
    [string]$ProjectRoot = '',
    [string]$ReleaseBin = '',
    [string]$Version = '3.4.1',
    [string]$FfmpegBin = ''
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

if ([string]::IsNullOrWhiteSpace($ProjectRoot)) {
    $ProjectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
}
if ([string]::IsNullOrWhiteSpace($ReleaseBin)) {
    $candidates = @(
        'D:\AI-Rust-Hub\rust\target-kagura-native\release\kagura-vj-native.exe',
        (Join-Path $ProjectRoot 'native-rust\target\release\kagura-vj-native.exe'),
        (Join-Path $ProjectRoot 'kagura-vj-native.exe')
    )
    foreach ($c in $candidates) {
        if (Test-Path $c) { $ReleaseBin = $c; break }
    }
}
if ([string]::IsNullOrWhiteSpace($ReleaseBin) -or -not (Test-Path $ReleaseBin)) {
    throw "Missing release binary ($ReleaseBin) - run cargo build --release first."
}

$RootExe       = Join-Path $ProjectRoot 'kagura-vj-native.exe'
$IconPath      = Join-Path $ProjectRoot 'native-rust\assets\kagura-icon.ico'
$WizardCs      = Join-Path $ProjectRoot 'native-rust\installer\KaguraNativeSetupWizard.cs'
$UninstallerCs = Join-Path $ProjectRoot 'native-rust\installer\KaguraNativeUninstaller.cs'
$CscExe        = 'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe'

# Locate ffmpeg.exe to bundle directly inside the Windows Setup installers so end users can export 1080p/2K/4K video offline!
if ([string]::IsNullOrWhiteSpace($FfmpegBin)) {
    $ffCandidates = @(
        'D:\AI-Rust-Hub\tools\ffmpeg\bin\ffmpeg.exe',
        (Join-Path $ProjectRoot 'ffmpeg.exe'),
        (Join-Path $ProjectRoot 'bin\ffmpeg.exe'),
        'C:\ffmpeg\bin\ffmpeg.exe'
    )
    $cmdFf = Get-Command ffmpeg -ErrorAction SilentlyContinue
    if ($cmdFf -and $cmdFf.Source) { $ffCandidates += $cmdFf.Source }
    foreach ($fc in $ffCandidates) {
        if (Test-Path $fc) { $FfmpegBin = $fc; break }
    }
}
if ([string]::IsNullOrWhiteSpace($FfmpegBin) -or -not (Test-Path $FfmpegBin)) {
    Write-Warning "ffmpeg.exe not found — installers will rely on 1-click Auto-Install FFmpeg inside the app."
} else {
    $ffMb = [math]::Round((Get-Item $FfmpegBin).Length / 1MB, 2)
    Write-Host "BUNDLING FFMPEG FOR END USERS: $FfmpegBin ($ffMb MB)" -ForegroundColor Yellow
}

Stop-Process -Name 'kagura-vj-native' -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 700
Copy-Item -Path $ReleaseBin -Destination $RootExe -Force

$OutRoot  = Join-Path $ProjectRoot 'release-native'
$StageDir = 'D:\AI-Rust-Hub\rust\tmp\kagura_native_installer_stage'
New-Item -ItemType Directory -Force -Path $OutRoot | Out-Null
Remove-Item -Recurse -Force $StageDir -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force -Path $StageDir | Out-Null

# 1. Portable single-file executable
$PortableOut = Join-Path $OutRoot "KAGURA-VJ-Native-v$Version-Portable.exe"
Copy-Item -Path $ReleaseBin -Destination $PortableOut -Force
$portMb = [math]::Round((Get-Item $PortableOut).Length / 1MB, 2)
Write-Host "BUILT PORTABLE NATIVE EXE: $PortableOut ($portMb MB)" -ForegroundColor Cyan

# 2. Native GUI Uninstaller
$UninstExe = Join-Path $StageDir 'Uninstall-KAGURA-VJ-Native.exe'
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
    throw "csc.exe failed building Uninstall-KAGURA-VJ-Native.exe (exit $LASTEXITCODE)"
}

$DefaultSettingsNeural = @'
{
  "version": 3,
  "uiLang": "Vi",
  "aiConfig": {
    "backend": "EmbeddedNeural",
    "profile": "Melodic",
    "autoCoPilot": false,
    "ollamaModel": "qwen2.5:3b",
    "vramSaver": true
  },
  "audioPrefs": {
    "mode": "loopback",
    "demoAudible": false
  }
}
'@

$DefaultSettingsOllama = $DefaultSettingsNeural -replace '"EmbeddedNeural"', '"OllamaLocal"'

function Build-NativeWinSetup {
    param(
        [string]$OutExeName,
        [string]$SettingsJson,
        [bool]$IsFullLocalAi
    )
    $payDir = Join-Path $StageDir ("pay_" + ($OutExeName -replace '[^a-zA-Z0-9]', '_'))
    $payZip = "$payDir.zip"
    New-Item -ItemType Directory -Force -Path $payDir | Out-Null

    Copy-Item -Path $ReleaseBin -Destination (Join-Path $payDir 'kagura-vj-native.exe') -Force
    Copy-Item -Path $UninstExe -Destination (Join-Path $payDir 'Uninstall-KAGURA-VJ-Native.exe') -Force
    if (-not [string]::IsNullOrWhiteSpace($FfmpegBin) -and (Test-Path $FfmpegBin)) {
        Copy-Item -Path $FfmpegBin -Destination (Join-Path $payDir 'ffmpeg.exe') -Force
    }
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
        "/resource:$payZip,KaguraNativePayload.zip",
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
    Write-Host "BUILT NATIVE WINDOWS SETUP: $outExe ($sizeMb MB)" -ForegroundColor Green
}

Build-NativeWinSetup -OutExeName "KAGURA-VJ-Native-v$Version-Windows-Setup.exe"               -SettingsJson $DefaultSettingsNeural -IsFullLocalAi $false
Build-NativeWinSetup -OutExeName "KAGURA-VJ-Native-v$Version-Windows-Setup-Full-Local-AI.exe" -SettingsJson $DefaultSettingsOllama -IsFullLocalAi $true

Remove-Item -Recurse -Force $StageDir -ErrorAction SilentlyContinue
Write-Host "ALL KAGURA VJ NATIVE v$Version PACKAGES READY!" -ForegroundColor Cyan
