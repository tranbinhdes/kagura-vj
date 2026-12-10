#!/usr/bin/env bash
# KAGURA VJ v3.3.1 — Linux Native Rust + wgpu (Vulkan) Installer (Ubuntu/Debian/Fedora/Arch)
# Zero WebView, Zero WebKitGTK, Zero Node.js — 100% Pure Rust GPU Engine
# Created by Trần Bình (© 2026 Trần Bình)
# Usage:
#   ./install-linux.sh --neural-only     (Edition 1: Offline Embedded Neural AI)
#   ./install-linux.sh --with-local-ai   (Edition 2: Full + Local Ollama AI)

set -euo pipefail

WITH_LOCAL_AI=0
OLLAMA_MODEL="qwen2.5:3b"
INSTALL_DIR="${HOME}/.local/share/kagura-vj"
BIN_DIR="${HOME}/.local/bin"
DESKTOP_DIR="${HOME}/.local/share/applications"

for arg in "$@"; do
  case "$arg" in
    --with-local-ai) WITH_LOCAL_AI=1 ;;
    --neural-only) WITH_LOCAL_AI=0 ;;
    --model=*) OLLAMA_MODEL="${arg#*=}" ;;
  esac
done

echo "================================================================"
echo "  KAGURA VJ v3.3.1 — Linux Native Vulkan Installer (x86_64 / ARM64)"
echo "  100% Pure Rust + wgpu · Zero WebKitGTK · Created by Trần Bình"
if [[ "$WITH_LOCAL_AI" -eq 1 ]]; then
  echo "  Edition: FULL LOCAL AI (Ollama + Embedded Neural AI)"
else
  echo "  Edition: EMBEDDED NEURAL AI (Offline 100%)"
fi
echo "================================================================"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

mkdir -p "$INSTALL_DIR" "$BIN_DIR" "$DESKTOP_DIR"

# 1. Install prebuilt Linux binary or build Pure Rust native-rust/ via cargo
if [[ -f "${SCRIPT_DIR}/app/kagura-vj-native" ]]; then
  echo "[1/4] Installing prebuilt Linux Vulkan binary..."
  cp -f "${SCRIPT_DIR}/app/kagura-vj-native" "${INSTALL_DIR}/kagura-vj-native"
  chmod +x "${INSTALL_DIR}/kagura-vj-native"
elif [[ -f "${REPO_ROOT}/native-rust/Cargo.toml" ]]; then
  echo "[1/4] Checking Linux Native GPU & Audio dependencies (Zero WebKitGTK required)..."
  if command -v apt-get >/dev/null 2>&1; then
    echo "      (Ubuntu/Debian: ensure libasound2-dev libgtk-3-dev libxkbcommon-dev libvulkan-dev pkg-config are installed)"
  elif command -v dnf >/dev/null 2>&1; then
    echo "      (Fedora: ensure alsa-lib-devel gtk3-devel libxkbcommon-devel vulkan-loader-devel pkgconf-pkg-config are installed)"
  elif command -v pacman >/dev/null 2>&1; then
    echo "      (Arch: ensure alsa-lib gtk3 libxkbcommon vulkan-icd-loader pkgconf are installed)"
  fi
  if ! command -v cargo >/dev/null 2>&1; then
    echo "[ERROR] Rust toolchain (cargo) not found. Install via: curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh"
    exit 1
  fi
  echo "      Building Pure Rust KAGURA VJ v3.3.1 release binary..."
  (cd "${REPO_ROOT}/native-rust" && cargo build --release)
  cp -f "${REPO_ROOT}/native-rust/target/release/kagura-vj-native" "${INSTALL_DIR}/kagura-vj-native"
  chmod +x "${INSTALL_DIR}/kagura-vj-native"
else
  echo "[ERROR] No prebuilt Linux binary or native-rust/ source repo found!"
  exit 1
fi

# 2. Install icon & clean v3.2.1 default settings
if [[ -f "${REPO_ROOT}/native-rust/assets/kagura-icon.png" ]]; then
  cp -f "${REPO_ROOT}/native-rust/assets/kagura-icon.png" "${INSTALL_DIR}/icon.png"
elif [[ -f "${SCRIPT_DIR}/app/icon.png" ]]; then
  cp -f "${SCRIPT_DIR}/app/icon.png" "${INSTALL_DIR}/icon.png"
fi

AI_BACKEND="EmbeddedNeural"
if [[ "$WITH_LOCAL_AI" -eq 1 ]]; then AI_BACKEND="OllamaLocal"; fi
CFG_DIR="${XDG_CONFIG_HOME:-${HOME}/.config}/kagura-vj"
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

# 3. Create CLI symlink & .desktop Application Launcher
echo "[2/4] Creating desktop entry & launcher..."
ln -sf "${INSTALL_DIR}/kagura-vj-native" "${BIN_DIR}/kagura-vj"
cat > "${DESKTOP_DIR}/kagura-vj.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=KAGURA VJ
Comment=Real-Time 60 FPS Pure Rust GPU VJ Engine — Created by Trần Bình
Exec=${INSTALL_DIR}/kagura-vj-native
Icon=${INSTALL_DIR}/icon.png
Terminal=false
Categories=AudioVideo;Audio;Video;Music;
EOF
chmod +x "${DESKTOP_DIR}/kagura-vj.desktop"
command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "$DESKTOP_DIR" 2>/dev/null || true

# 4. Optional Local AI Ollama Setup
if [[ "$WITH_LOCAL_AI" -eq 1 ]]; then
  echo "[3/4] Installing Local AI Ollama & pulling ${OLLAMA_MODEL}..."
  if ! command -v ollama >/dev/null 2>&1; then
    curl -fsSL https://ollama.com/install.sh | sh
  fi
  if ! curl -sf http://127.0.0.1:11434/api/tags >/dev/null 2>&1; then
    nohup ollama serve >/dev/null 2>&1 &
    sleep 3
  fi
  ollama pull "$OLLAMA_MODEL"
else
  echo "[3/4] Embedded Neural AI (0 MB VRAM) is ready 100% offline!"
fi

echo "[4/4] KAGURA VJ v3.3.1 installed successfully! Run 'kagura-vj' or launch from Applications."
echo "      Tip 1: For system audio loopback on Linux, select a PipeWire/PulseAudio .monitor source in Tab 5 (or pavucontrol)."
echo "      Tip 2: For 4K video export & Video VJ Deck, ensure ffmpeg is installed (sudo apt install ffmpeg)."
