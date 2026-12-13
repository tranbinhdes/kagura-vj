#!/usr/bin/env bash
# KAGURA VJ v3.4.0 — macOS Native Rust + wgpu (Metal) Installer (Universal Apple Silicon & Intel)
# Zero WebView, Zero Node.js — 100% Pure Rust GPU Engine
# Created by Trần Bình (© 2026 Trần Bình)
# Usage:
#   ./install-macos.sh --neural-only     (Edition 1: Offline Embedded Neural AI)
#   ./install-macos.sh --with-local-ai   (Edition 2: Full + Local Ollama AI)

set -euo pipefail

WITH_LOCAL_AI=0
OLLAMA_MODEL="qwen2.5:3b"
APP_DEST="/Applications/KAGURA VJ.app"

for arg in "$@"; do
  case "$arg" in
    --with-local-ai) WITH_LOCAL_AI=1 ;;
    --neural-only) WITH_LOCAL_AI=0 ;;
    --model=*) OLLAMA_MODEL="${arg#*=}" ;;
  esac
done

echo "================================================================"
echo "  KAGURA VJ v3.4.0 — macOS Native Metal Installer (Universal Apple Silicon / Intel)"
echo "  100% Pure Rust + wgpu · Zero WebView · Created by Trần Bình"
if [[ "$WITH_LOCAL_AI" -eq 1 ]]; then
  echo "  Edition: FULL LOCAL AI (Ollama + Embedded Neural AI)"
else
  echo "  Edition: EMBEDDED NEURAL AI (Offline 100%)"
fi
echo "================================================================"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

build_app_bundle() {
  local bin_path="$1"
  rm -rf "$APP_DEST"
  mkdir -p "${APP_DEST}/Contents/MacOS" "${APP_DEST}/Contents/Resources"
  cp -f "$bin_path" "${APP_DEST}/Contents/MacOS/kagura-vj-native"
  chmod +x "${APP_DEST}/Contents/MacOS/kagura-vj-native"

  if [[ -f "${REPO_ROOT}/native-rust/assets/kagura-icon.icns" ]]; then
    cp -f "${REPO_ROOT}/native-rust/assets/kagura-icon.icns" "${APP_DEST}/Contents/Resources/AppIcon.icns"
  elif [[ -f "${SCRIPT_DIR}/app/AppIcon.icns" ]]; then
    cp -f "${SCRIPT_DIR}/app/AppIcon.icns" "${APP_DEST}/Contents/Resources/AppIcon.icns"
  fi

  cat > "${APP_DEST}/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key>
  <string>KAGURA VJ</string>
  <key>CFBundleDisplayName</key>
  <string>KAGURA VJ</string>
  <key>CFBundleIdentifier</key>
  <string>jp.kagura.vj</string>
  <key>CFBundleVersion</key>
  <string>3.4.0</string>
  <key>CFBundleShortVersionString</key>
  <string>3.4.0</string>
  <key>CFBundleExecutable</key>
  <string>kagura-vj-native</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleIconFile</key>
  <string>AppIcon</string>
  <key>NSHighResolutionCapable</key>
  <true/>
  <key>NSMicrophoneUsageDescription</key>
  <string>KAGURA VJ captures live audio (CoreAudio / BlackHole / Mic) for real-time 60 FPS visual reactivity.</string>
</dict>
</plist>
PLIST
}

# 1. Install prebuilt .app / binary or compile Pure Rust native-rust/ via cargo
if [[ -d "${SCRIPT_DIR}/app/KAGURA VJ.app" ]]; then
  echo "[1/3] Installing prebuilt KAGURA VJ.app to /Applications..."
  rm -rf "$APP_DEST"
  cp -R "${SCRIPT_DIR}/app/KAGURA VJ.app" "$APP_DEST"
elif [[ -f "${SCRIPT_DIR}/app/kagura-vj-native" ]]; then
  echo "[1/3] Bundling prebuilt macOS Metal binary into /Applications/KAGURA VJ.app..."
  build_app_bundle "${SCRIPT_DIR}/app/kagura-vj-native"
elif [[ -f "${REPO_ROOT}/native-rust/Cargo.toml" ]]; then
  if ! command -v cargo >/dev/null 2>&1; then
    echo "[ERROR] Rust toolchain (cargo) not found. Install via: curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh"
    exit 1
  fi
  echo "[1/3] Building Pure Rust KAGURA VJ v3.4.0 (Metal / CoreAudio)..."
  (cd "${REPO_ROOT}/native-rust" && cargo build --release)
  build_app_bundle "${REPO_ROOT}/native-rust/target/release/kagura-vj-native"
else
  echo "[ERROR] No prebuilt KAGURA VJ binary or native-rust/ source repository found!"
  exit 1
fi

# Clear Gatekeeper quarantine & ensure ad-hoc signature so macOS launches cleanly
xattr -cr "$APP_DEST" 2>/dev/null || true
codesign --force --deep --sign - "$APP_DEST" 2>/dev/null || true

# 2. Write clean v3.4.0 default settings in ~/Library/Application Support/jp.kagura.vj
AI_BACKEND="EmbeddedNeural"
if [[ "$WITH_LOCAL_AI" -eq 1 ]]; then AI_BACKEND="OllamaLocal"; fi
CFG_DIR="${HOME}/Library/Application Support/jp.kagura.vj"
mkdir -p "$CFG_DIR"
if [[ ! -f "${CFG_DIR}/kagura-settings.json" ]]; then
  cat > "${CFG_DIR}/kagura-settings.json" <<EOF
{
  "version": 3,
  "uiLang": "Vi",
  "aiConfig": {
    "backend": "${AI_BACKEND}",
    "profile": "Melodic",
    "autoCoPilot": false,
    "ollamaModel": "${OLLAMA_MODEL}",
    "vramSaver": true
  }
}
EOF
fi

# 3. Optional Local AI Ollama Setup
if [[ "$WITH_LOCAL_AI" -eq 1 ]]; then
  echo "[2/3] Installing Local AI Ollama & pulling ${OLLAMA_MODEL}..."
  if ! command -v ollama >/dev/null 2>&1; then
    if command -v brew >/dev/null 2>&1; then
      brew install --cask ollama
    else
      echo "Downloading Ollama for macOS..."
      curl -L "https://ollama.com/download/Ollama-darwin.zip" -o /tmp/Ollama-darwin.zip
      unzip -o /tmp/Ollama-darwin.zip -d /Applications
      rm -f /tmp/Ollama-darwin.zip
    fi
  fi
  open -a Ollama || true
  sleep 4
  OLLAMA_BIN="$(command -v ollama || echo "/Applications/Ollama.app/Contents/Resources/ollama")"
  "$OLLAMA_BIN" pull "$OLLAMA_MODEL"
else
  echo "[2/3] Embedded Neural AI (0 MB VRAM) is ready 100% offline!"
fi

# 3b. Ensure FFmpeg is installed via Homebrew for 1080p/2K/4K Rec.709 video export
if ! command -v ffmpeg >/dev/null 2>&1 && command -v brew >/dev/null 2>&1; then
  echo "Installing FFmpeg via Homebrew for 1080p/2K/4K video export..."
  brew install ffmpeg || true
fi

echo "[3/3] KAGURA VJ v3.4.0 installed to ${APP_DEST}!"
echo "      Tip 1: Fullscreen Stage on macOS uses Cmd+Ctrl+F (or Cmd+Shift+F / double-click Stage)."
echo "      Tip 2: For system audio loopback on macOS, install BlackHole 2ch (brew install blackhole-2ch)"
echo "             and for 4K video export install FFmpeg (brew install ffmpeg)."
open "$APP_DEST" || true
