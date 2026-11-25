#!/usr/bin/env bash
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

echo "=================================================="
echo "   AI Job Hunt Agent - Standalone MCP Initializer "
echo "=================================================="

PYTHON_EXE="../venv/bin/python"
if [ ! -f "$PYTHON_EXE" ]; then
    PYTHON_EXE="python3"
fi

echo "[*] Executing init_mcp.py using $PYTHON_EXE..."
"$PYTHON_EXE" init_mcp.py "$@"

echo ""
echo "[+] MCP Initialization finished successfully!"
