#!/usr/bin/env python3
"""AI Job Hunt Agent - Automated MCP Setup

This script automatically registers the Job Hunt Agent MCP server into your local
AI client configuration (Antigravity IDE, Claude Desktop, and Cursor) on ANY device
(Windows, macOS, Linux) without manual JSON editing.

Usage:
    python init_mcp.py
    python init_mcp.py --install-deps
    python init_mcp.py --verify-only
"""

import os
import sys
import json
import shutil
import platform
import argparse
import subprocess
from pathlib import Path

# Paths
MCP_SERVER_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = MCP_SERVER_DIR.parent
REQUIREMENTS_PATH = MCP_SERVER_DIR / "requirements.txt"


def find_python_executable() -> str:
    """Find the best Python executable to run the MCP server (prefers project venv)."""
    is_windows = platform.system().lower() == "windows"
    
    # Check project venv
    venv_py_win = PROJECT_ROOT / "venv" / "Scripts" / "python.exe"
    venv_py_unix = PROJECT_ROOT / "venv" / "bin" / "python"
    
    if is_windows and venv_py_win.exists():
        return str(venv_py_win)
    elif not is_windows and venv_py_unix.exists():
        return str(venv_py_unix)
    
    # Fallback to current running Python
    return sys.executable


def install_mcp_dependencies(python_exe: str):
    """Installs required packages for MCP server."""
    if not REQUIREMENTS_PATH.exists():
        print(f"[!] requirements.txt not found at {REQUIREMENTS_PATH}")
        return

    print(f"[*] Verifying/installing MCP dependencies using {python_exe}...")
    try:
        subprocess.run(
            [python_exe, "-m", "pip", "install", "-r", str(REQUIREMENTS_PATH)],
            check=True,
            cwd=str(PROJECT_ROOT)
        )
        print("[+] MCP dependencies installed successfully.")
    except Exception as e:
        print(f"[!] Error installing dependencies: {e}")


def test_server_startup(python_exe: str) -> bool:
    """Quickly tests if the MCP server starts up without import errors."""
    print(f"[*] Testing server startup with {python_exe}...")
    test_code = (
        "import sys; "
        "import mcp; "
        "import pydantic; "
        "from mcp_server.server import server; "
        "print('MCP Server loaded successfully:', server.name)"
    )
    env = os.environ.copy()
    env["PYTHONPATH"] = str(PROJECT_ROOT)
    
    try:
        proc = subprocess.run(
            [python_exe, "-c", test_code],
            capture_output=True,
            text=True,
            cwd=str(PROJECT_ROOT),
            env=env,
            timeout=10
        )
        if proc.returncode == 0:
            output_msg = proc.stdout.strip()
            print(f"[+] Health check passed: {output_msg}")
            return True
        else:
            print(f"[!] Health check failed (stderr): {proc.stderr.strip()}")
            return False
    except subprocess.TimeoutExpired:
        print("[!] Health check timed out.")
        return False
    except Exception as e:
        print(f"[!] Health check error: {e}")
        return False


def update_antigravity_config(python_exe: str) -> bool:
    """Configures Antigravity IDE (~/.gemini/config/mcp_config.json)."""
    home = Path.home()
    config_dir = home / ".gemini" / "config"
    config_file = config_dir / "mcp_config.json"

    config_dir.mkdir(parents=True, exist_ok=True)
    
    data = {"mcpServers": {}}
    if config_file.exists():
        try:
            with open(config_file, "r", encoding="utf-8") as f:
                data = json.load(f)
            if "mcpServers" not in data or not isinstance(data["mcpServers"], dict):
                data["mcpServers"] = {}
        except Exception as e:
            print(f"[!] Warning: Could not read existing Antigravity config: {e}. Backing up...")
            shutil.copyfile(config_file, config_file.with_suffix(".json.bak"))
            data = {"mcpServers": {}}

    existing_entry = data["mcpServers"].get("job-hunt-agent", {})
    type_name = existing_entry.get("$typeName", "exa.cascade_plugins_pb.CascadePluginCommandTemplate")

    server_entry = {
        "$typeName": type_name,
        "command": python_exe,
        "args": ["-m", "mcp_server.server"],
        "cwd": str(PROJECT_ROOT),
        "env": {
            "PYTHONPATH": str(PROJECT_ROOT)
        }
    }

    data["mcpServers"]["job-hunt-agent"] = server_entry

    with open(config_file, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2)

    print(f"[+] Antigravity configuration updated: {config_file}")
    return True


def update_claude_desktop_config(python_exe: str) -> bool:
    """Configures Claude Desktop (claude_desktop_config.json)."""
    system = platform.system().lower()
    if system == "windows":
        appdata = os.environ.get("APPDATA")
        if not appdata:
            return False
        config_dir = Path(appdata) / "Claude"
    elif system == "darwin":  # macOS
        config_dir = Path.home() / "Library" / "Application Support" / "Claude"
    else:  # Linux
        config_dir = Path.home() / ".config" / "Claude"

    config_file = config_dir / "claude_desktop_config.json"

    # Only configure if Claude directory exists or user has Claude installed
    if not config_dir.exists():
        return False

    data = {"mcpServers": {}}
    if config_file.exists():
        try:
            with open(config_file, "r", encoding="utf-8") as f:
                data = json.load(f)
            if "mcpServers" not in data or not isinstance(data["mcpServers"], dict):
                data["mcpServers"] = {}
        except Exception as e:
            print(f"[!] Warning: Could not read existing Claude config: {e}. Backing up...")
            shutil.copyfile(config_file, config_file.with_suffix(".json.bak"))
            data = {"mcpServers": {}}

    server_entry = {
        "command": python_exe,
        "args": ["-m", "mcp_server.server"],
        "cwd": str(PROJECT_ROOT),
        "env": {
            "PYTHONPATH": str(PROJECT_ROOT)
        }
    }

    data["mcpServers"]["job-hunt-agent"] = server_entry

    with open(config_file, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2)

    print(f"[+] Claude Desktop configuration updated: {config_file}")
    return True


def update_cursor_config(python_exe: str) -> bool:
    """Creates project-level .cursor/mcp.json for Cursor users."""
    cursor_dir = PROJECT_ROOT / ".cursor"
    cursor_dir.mkdir(parents=True, exist_ok=True)
    config_file = cursor_dir / "mcp.json"

    data = {"mcpServers": {}}
    if config_file.exists():
        try:
            with open(config_file, "r", encoding="utf-8") as f:
                data = json.load(f)
            if "mcpServers" not in data or not isinstance(data["mcpServers"], dict):
                data["mcpServers"] = {}
        except Exception:
            data = {"mcpServers": {}}

    data["mcpServers"]["job-hunt-agent"] = {
        "command": python_exe,
        "args": ["-m", "mcp_server.server"],
        "cwd": str(PROJECT_ROOT),
        "env": {
            "PYTHONPATH": str(PROJECT_ROOT)
        }
    }

    with open(config_file, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2)

    print(f"[+] Cursor project configuration updated: {config_file}")
    return True


def confirm(question: str, assume_yes: bool) -> bool:
    """Asks before touching a config file outside this project."""
    if assume_yes:
        return True
    try:
        return input(f"[?] {question} [y/N]: ").strip().lower() in ("y", "yes")
    except EOFError:
        return False


def main():
    parser = argparse.ArgumentParser(description="Automated MCP Setup for AI Job Hunt Agent")
    parser.add_argument("--install-deps", action="store_true", help="Force install MCP requirements")
    parser.add_argument("--verify-only", action="store_true", help="Only verify server startup without updating configs")
    parser.add_argument("--skip-cursor", action="store_true", help="Skip creating project .cursor/mcp.json")
    parser.add_argument("--yes", "-y", action="store_true", help="Update global client configs without asking")
    args = parser.parse_args()

    print("==================================================")
    print("   AI Job Hunt Agent - Automated MCP Setup        ")
    print("==================================================")
    print(f"[*] Detected Platform    : {platform.system()} ({platform.machine()})")
    print(f"[*] Detected Project Root: {PROJECT_ROOT}")

    python_exe = find_python_executable()
    print(f"[*] Using Python Binary  : {python_exe}")

    if args.install_deps or not (PROJECT_ROOT / "venv").exists():
        install_mcp_dependencies(python_exe)

    # Health check
    healthy = test_server_startup(python_exe)
    if not healthy:
        print("\n[!] WARNING: Startup test failed. Attempting to install missing dependencies...")
        install_mcp_dependencies(python_exe)
        healthy = test_server_startup(python_exe)
        if not healthy:
            print("[!] Could not verify MCP server. Please check your venv and requirements.")

    if args.verify_only:
        print("[*] Verification complete.")
        return

    print("\n[*] Updating AI Client Configurations...")
    # 1. Antigravity IDE
    if confirm("Register job-hunt-agent in Antigravity (~/.gemini/config/mcp_config.json)?", args.yes):
        update_antigravity_config(python_exe)
    else:
        print("[-] Antigravity config skipped.")

    # 2. Claude Desktop (if installed)
    if confirm("Register job-hunt-agent in Claude Desktop (claude_desktop_config.json)?", args.yes):
        updated_claude = update_claude_desktop_config(python_exe)
        if not updated_claude:
            print("[-] Claude Desktop config skipped (Claude installation folder not detected).")
    else:
        print("[-] Claude Desktop config skipped.")

    # 3. Cursor
    if not args.skip_cursor:
        update_cursor_config(python_exe)

    print("\n==================================================")
    print("   MCP Registration Complete!                     ")
    print("==================================================")
    print("Your 'job-hunt-agent' tools are now configured:")
    print("  - analyze_job")
    print("  - list_jobs")
    print("  - find_hr_contacts")
    print("  - verify_email_contact")
    print("  - generate_application_docs")
    print("  - log_outreach")
    print("  - check_inbox_replies")
    print("  - get_profile_summary")
    print("Restart or refresh your AI assistant to begin using the tools.")
    print("==================================================")


if __name__ == "__main__":
    main()
