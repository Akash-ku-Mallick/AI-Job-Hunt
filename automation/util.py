"""Process / file helpers shared by the runner and the worker."""
import json
import os
import sys

from .db import ROOT_DIR

PIPELINE_STATUS_FILE = os.path.join(ROOT_DIR, ".pipeline_status.json")
RUN_LOCK_FILE = os.path.join(ROOT_DIR, ".automation_run.lock")
WORKER_LOCK_FILE = os.path.join(ROOT_DIR, ".automation_worker.lock")


def python_cmd():
    venv_py = os.path.join(ROOT_DIR, "venv", "Scripts", "python.exe")
    if os.path.exists(venv_py):
        return venv_py
    venv_posix = os.path.join(ROOT_DIR, "venv", "bin", "python")
    return venv_posix if os.path.exists(venv_posix) else sys.executable


def pid_alive(pid):
    """True when a process with this pid is running. (On Windows os.kill(pid, 0) would send CTRL_C.)"""
    try:
        pid = int(pid)
    except (TypeError, ValueError):
        return False
    if pid <= 0:
        return False
    if os.name == "nt":
        import ctypes
        kernel32 = ctypes.windll.kernel32
        handle = kernel32.OpenProcess(0x1000, False, pid)  # PROCESS_QUERY_LIMITED_INFORMATION
        if not handle:
            return False
        try:
            code = ctypes.c_ulong()
            if not kernel32.GetExitCodeProcess(handle, ctypes.byref(code)):
                return False
            return code.value == 259  # STILL_ACTIVE
        finally:
            kernel32.CloseHandle(handle)
    try:
        os.kill(pid, 0)
        return True
    except OSError:
        return False


def kill_process_tree(proc, grace=5):
    """Stops a subprocess and everything it started (the scraper's browsers). Windows: taskkill /T /F; elsewhere
    SIGTERM, then SIGKILL after `grace` seconds."""
    import subprocess
    if proc.poll() is not None:
        return
    if os.name == "nt":
        try:
            subprocess.run(["taskkill", "/PID", str(proc.pid), "/T", "/F"], capture_output=True, timeout=30)
        except (OSError, subprocess.SubprocessError):
            pass
        if proc.poll() is None:
            proc.kill()
        return
    proc.terminate()
    try:
        proc.wait(timeout=grace)
    except subprocess.TimeoutExpired:
        proc.kill()


def read_json(path):
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def dashboard_pipeline_running():
    """True while a pipeline started from the dashboard is running (.pipeline_status.json)."""
    data = read_json(PIPELINE_STATUS_FILE)
    return data.get("status") == "Running" and pid_alive(data.get("pid"))


class PidLock:
    """A lock file holding the owner's pid. A lock whose pid is gone is taken over."""

    def __init__(self, path):
        self.path = path
        self.held = False

    def acquire(self):
        for _ in range(2):
            try:
                fd = os.open(self.path, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
                with os.fdopen(fd, "w") as f:
                    f.write(str(os.getpid()))
                self.held = True
                return True
            except FileExistsError:
                try:
                    with open(self.path, "r") as f:
                        owner = f.read().strip()
                except OSError:
                    owner = ""
                if owner and pid_alive(owner) and int(owner) != os.getpid():
                    return False
                try:
                    os.remove(self.path)  # stale lock from a process that died
                except OSError:
                    return False
        return False

    def release(self):
        if self.held:
            try:
                os.remove(self.path)
            except OSError:
                pass
            self.held = False
