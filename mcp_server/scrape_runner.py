"""Detached wrapper that runs one MCP-started scrape (see mcp_server/scrape_tools.py).

    python scrape_runner.py --run-id ID --meta M.json --marker .mcp_scrape.json
                            --status-file .pipeline_status.json --dashboard-log .pipeline.log -- <command...>

Its own stdout is the run log (logs/mcp_scrape_<run_id>.log). Every line of the child's output also goes to
.pipeline.log so the dashboard's status/SSE views show the run live. On exit it writes an
"[MCP_SCRAPE_EXIT] code=N" marker and marks the run finished in the meta, marker and dashboard status files.
"""
import argparse
import json
import os
import subprocess
import sys
from datetime import datetime

EXIT_MARKER = "[MCP_SCRAPE_EXIT]"


def read_json(path):
    try:
        with open(path, "r", encoding="utf-8") as f:
            data = json.load(f)
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def write_json(path, data):
    tmp = f"{path}.{os.getpid()}.tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f)
    os.replace(tmp, path)


def update_run(args, **fields):
    """Updates the per-run meta file, and the marker when it still describes this run."""
    for path in (args.meta, args.marker):
        data = read_json(path)
        if path == args.marker and data.get("runId") != args.run_id:
            continue
        data.update(fields)
        write_json(path, data)


def set_dashboard_status(args, status, exit_code, sources):
    """Writes .pipeline_status.json in the dashboard's format; never clobbers another run's status."""
    current = read_json(args.status_file)
    if status != "Running" and current.get("runId") not in (None, args.run_id):
        return
    write_json(args.status_file, {"status": status, "pid": os.getpid(), "exitCode": exit_code,
                                  "sources": sources, "startedBy": "mcp", "runId": args.run_id})


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--run-id", required=True)
    parser.add_argument("--meta", required=True)
    parser.add_argument("--marker", required=True)
    parser.add_argument("--status-file", required=True)
    parser.add_argument("--dashboard-log", required=True)
    parser.add_argument("command", nargs=argparse.REMAINDER)
    args = parser.parse_args()
    cmd = args.command[1:] if args.command[:1] == ["--"] else args.command

    sources = read_json(args.meta).get("sources") or []
    update_run(args, pid=os.getpid(), status="running")
    set_dashboard_status(args, "Running", None, sources)

    out = sys.stdout.buffer
    code = -1
    try:
        dash = open(args.dashboard_log, "ab")
    except OSError:
        dash = None
    try:
        flags = getattr(subprocess, "CREATE_NO_WINDOW", 0)  # no console window for the child on Windows
        env = dict(os.environ, PYTHONIOENCODING="utf-8")
        proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL,
                                env=env, creationflags=flags)
        for line in proc.stdout:
            out.write(line)
            out.flush()
            if dash:
                dash.write(line)
                dash.flush()
        code = proc.wait()
    except Exception as e:  # the command could not be started
        msg = f"MCP scrape runner error: {e}\n".encode("utf-8")
        out.write(msg)
        if dash:
            dash.write(msg)
    finally:
        tail = f"{EXIT_MARKER} code={code}\n".encode("utf-8")
        out.write(tail)
        out.flush()
        if dash:
            dash.write(tail)
            dash.close()
        update_run(args, status="finished" if code == 0 else "failed", exitCode=code,
                   finishedAt=datetime.utcnow().isoformat() + "Z")
        set_dashboard_status(args, "Success" if code == 0 else "Failed", code, sources)


if __name__ == "__main__":
    main()
