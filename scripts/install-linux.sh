#!/usr/bin/env bash
# KAGURA VJ v2.5.2 — Linux Installer (Ubuntu/Debian/Fedora/Arch)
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
echo "  KAGURA VJ v2.5.2 — Linux Installer (x86_64 / ARM64)"
echo "  Created by Trần Bình (© 2026 Trần Bình)"
if [[ "$WITH_LOCAL_AI" -eq 1 ]]; then
  echo "  Edition: FULL LOCAL AI (Ollama + Embedded Neural AI)"
else
  echo "  Edition: EMBEDDED NEURAL AI (Offline 100%)"
fi
echo "================================================================"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

mkdir -p "$INSTALL_DIR" "$BIN_DIR" "$DESKTOP_DIR"

# 1. Install or build Linux binary
if [[ -f "${SCRIPT_DIR}/app/kagura-vj" ]]; then
  echo "[1/4] Installing prebuilt Linux binary..."
  cp -f "${SCRIPT_DIR}/app/kagura-vj" "${INSTALL_DIR}/kagura-vj"
  chmod +x "${INSTALL_DIR}/kagura-vj"
elif [[ -f "${REPO_ROOT}/src-tauri/Cargo.toml" ]]; then
  echo "[1/4] Checking Linux Tauri v2 & Audio dependencies..."
  if command -v apt-get >/dev/null 2>&1; then
    echo "      (Ubuntu/Debian detected — ensure libwebkit2gtk-4.1-dev libasound2-dev libgtk-3-dev libssl-dev are installed)"
  elif command -v dnf >/dev/null 2>&1; then
    echo "      (Fedora detected — ensure webkit2gtk4.1-devel alsa-lib-devel gtk3-devel openssl-devel are installed)"
  elif command -v pacman >/dev/null 2>&1; then
    echo "      (Arch detected — ensure webkit2gtk-4.1 alsa-lib gtk3 openssl are installed)"
  fi
  echo "      Building frontend & Rust release binary..."
  (cd "$REPO_ROOT" && npm ci --no-audit --no-fund && npm run build)
  (cd "${REPO_ROOT}/src-tauri" && cargo build --release --features tauri/custom-protocol)
  cp -f "${REPO_ROOT}/src-tauri/target/release/kagura-vj" "${INSTALL_DIR}/kagura-vj"
  chmod +x "${INSTALL_DIR}/kagura-vj"
else
  echo "[ERROR] No prebuilt Linux binary or source repo found!"
  exit 1
fi

# 2. Install icon & default settings
if [[ -f "${REPO_ROOT}/src-tauri/icons/128x128.png" ]]; then
  cp -f "${REPO_ROOT}/src-tauri/icons/128x128.png" "${INSTALL_DIR}/icon.png"
fi

AI_BACKEND="embedded_neural"
if [[ "$WITH_LOCAL_AI" -eq 1 ]]; then AI_BACKEND="ollama_local"; fi
CFG_DIR="${HOME}/.local/share/jp.kagura.vj"
mkdir -p "$CFG_DIR"
if [[ ! -f "${CFG_DIR}/kagura-settings.json" ]]; then
  cat > "${CFG_DIR}/kagura-settings.json" <<EOF
{
  "version": 1,
  "uiLang": "vi",
  "aiConfig": {
    "backend": "${AI_BACKEND}",
    "autoFallback": true,
    "genreProfile": "auto",
    "ollamaModel": "${OLLAMA_MODEL}"
  }
}
EOF
fi

# 3. Create CLI symlink & .desktop Application Launcher
echo "[2/4] Creating desktop entry & launcher..."
ln -sf "${INSTALL_DIR}/kagura-vj" "${BIN_DIR}/kagura-vj"
cat > "${DESKTOP_DIR}/kagura-vj.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=KAGURA VJ
Comment=Real-time Live VJ Engine — Created by Trần Bình
Exec=${INSTALL_DIR}/kagura-vj
Icon=${INSTALL_DIR}/icon.png
Terminal=false
Categories=AudioVideo;Audio;Video;Music;
EOF
chmod +x "${DESKTOP_DIR}/kagura-vj.desktop"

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
  echo "[3/4] Embedded Neural AI is ready 100% offline!"
fi

echo "[4/4] KAGURA VJ v2.5.2 installed successfully! Run 'kagura-vj' or launch from Applications."
