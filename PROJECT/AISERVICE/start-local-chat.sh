#!/bin/sh
set -eu
cd "$(dirname "$0")"
command -v llama-server >/dev/null || { echo 'Cần cài llama.cpp để chạy chatbot cục bộ.' >&2; exit 1; }
model=.models/qwen3-1.7b.gguf
if [ ! -s "$model" ]; then
    mkdir -p .models
    curl -fL --retry 2 -o "$model.part" 'https://huggingface.co/unsloth/Qwen3-1.7B-GGUF/resolve/main/Qwen3-1.7B-Q4_K_M.gguf?download=true'
    mv "$model.part" "$model"
fi
exec llama-server -m "$model" --host 127.0.0.1 --port 8186 --alias nova-chat --device none -ngl 0 --no-op-offload --ctx-size 8192 --parallel 1 --reasoning off
