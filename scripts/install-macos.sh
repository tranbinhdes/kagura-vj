#!/usr/bin/env bash
# KAGURA VJ v2.5.2 — macOS Installer (Apple Silicon & Intel)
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
echo "  KAGURA VJ v2.5.2 — macOS Installer (Apple Silicon / Intel)"
echo "  Created by Trần Bình (© 2026 Trần Bình)"
if [[ "$WITH_LOCAL_AI" -eq 1 ]]; then
  echo "  Edition: FULL LOCAL AI (Ollama + Embedded Neural AI)"
else
  echo "  Edition: EMBEDDED NEURAL AI (Offline 100%)"
fi
echo "================================================================"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

# 1. Install prebuilt .app or build via Tauri v2 on macOS
if [[ -d "${SCRIPT_DIR}/app/KAGURA VJ.app" ]]; then
  echo "[1/3] Copying KAGURA VJ.app to /Applications..."
  rm -rf "$APP_DEST"
  cp -R "${SCRIPT_DIR}/app/KAGURA VJ.app" "$APP_DEST"
elif [[ -f "${REPO_ROOT}/src-tauri/Cargo.toml" ]]; then
  echo "[1/3] Building native macOS KAGURA VJ.app..."
  (cd "$REPO_ROOT" && npm ci --no-audit --no-fund && npm run build && npx tauri build --bundles app)
  BUILT_APP="$(find "${REPO_ROOT}/src-tauri/target/release/bundle/macos" -maxdepth 1 -name '*.app' | head -n 1)"
  if [[ -z "$BUILT_APP" ]]; then
    echo "[ERROR] Built .app bundle not found."
    exit 1
  fi
  rm -rf "$APP_DEST"
  cp -R "$BUILT_APP" "$APP_DEST"
else
  echo "[ERROR] No prebuilt KAGURA VJ.app or source repository found!"
  exit 1
fi

# 2. Write clean default settings in ~/Library/Application Support/jp.kagura.vj
AI_BACKEND="embedded_neural"
if [[ "$WITH_LOCAL_AI" -eq 1 ]]; then AI_BACKEND="ollama_local"; fi
CFG_DIR="${HOME}/Library/Application Support/jp.kagura.vj"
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
  echo "[2/3] Embedded Neural AI is ready 100% offline!"
fi

echo "[3/3] KAGURA VJ v2.5.2 installed to ${APP_DEST}!"
open "$APP_DEST" || true
