import ctypes
import os
import platform
import shutil
import subprocess
from datetime import datetime
from pathlib import Path
from typing import Any, Optional

import psutil

from ..config import BASE_DIR, load_settings

SCREENSHOT_DIR = BASE_DIR / "screenshots"

# Shortcuts for common Windows apps
APP_ALIASES: dict[str, str] = {
    "notepad": "notepad.exe",
    "calculator": "calc.exe",
    "calc": "calc.exe",
    "explorer": "explorer.exe",
    "file explorer": "explorer.exe",
    "cmd": "cmd.exe",
    "powershell": "powershell.exe",
    "terminal": "wt.exe",
    "windows terminal": "wt.exe",
    "vscode": "code",
    "vs code": "code",
    "chrome": "chrome",
    "edge": "msedge",
    "paint": "mspaint.exe",
    "task manager": "taskmgr.exe",
    "settings": "ms-settings:",
}

# Catastrophic patterns blocked from unattended execution
CRITICAL_BLOCK_PATTERNS = [
    "format-volume",
    "format c:",
    "format d:",
    "remove-item -recurse -force c:\\",
    "del /s /q c:\\",
    "rd /s /q c:\\",
    "bcdedit",
    "diskpart",
    "cipher /w",
]


def _resolve_user_path(path_str: str) -> Path:
    raw = (path_str or "").strip()
    if not raw or raw in {"~", "home"}:
        return Path.home()
    if raw.lower() in {"desktop", "documents", "downloads", "pictures", "music", "videos"}:
        return Path.home() / raw.capitalize()
    expanded = os.path.expandvars(os.path.expanduser(raw))
    return Path(expanded).resolve()


def get_system_stats() -> dict[str, Any]:
    """Return live CPU, RAM, disk, battery, uptime, and top processes."""
    cpu_pct = psutil.cpu_percent(interval=0.2)
    mem = psutil.virtual_memory()

    disks = []
    for part in psutil.disk_partitions(all=False):
        try:
            usage = psutil.disk_usage(part.mountpoint)
            disks.append(
                {
                    "device": part.device,
                    "mountpoint": part.mountpoint,
                    "fstype": part.fstype,
                    "total_gb": round(usage.total / (1024**3), 2),
                    "used_gb": round(usage.used / (1024**3), 2),
                    "free_gb": round(usage.free / (1024**3), 2),
                    "percent": usage.percent,
                }
            )
        except Exception:
            continue

    battery_info = None
    try:
        bat = psutil.sensors_battery()
        if bat:
            battery_info = {
                "percent": round(bat.percent, 1),
                "plugged_in": bool(bat.power_plugged),
                "secs_left": bat.secsleft if bat.secsleft not in (-1, -2) else None,
            }
    except Exception:
        pass

    procs = []
    for p in psutil.process_iter(["pid", "name", "cpu_percent", "memory_info"]):
        try:
            info = p.info
            mem_mb = round((info["memory_info"].rss if info.get("memory_info") else 0) / (1024**2), 1)
            procs.append(
                {
                    "pid": info["pid"],
                    "name": info.get("name") or "unknown",
                    "cpu_percent": round(info.get("cpu_percent") or 0.0, 1),
                    "memory_mb": mem_mb,
                }
            )
        except Exception:
            continue

    procs.sort(key=lambda item: (item["memory_mb"], item["cpu_percent"]), reverse=True)
    boot_ts = datetime.fromtimestamp(psutil.boot_time()).astimezone().isoformat()

    return {
        "status": "ok",
        "hostname": platform.node(),
        "os": f"{platform.system()} {platform.release()}",
        "arch": platform.machine(),
        "cpu_cores": psutil.cpu_count(logical=True),
        "cpu_percent": cpu_pct,
        "memory": {
            "total_gb": round(mem.total / (1024**3), 2),
            "used_gb": round(mem.used / (1024**3), 2),
            "available_gb": round(mem.available / (1024**3), 2),
            "percent": mem.percent,
        },
        "disks": disks,
        "battery": battery_info,
        "boot_time": boot_ts,
        "top_processes": procs[:12],
    }


def list_directory(path: str = "~", max_items: int = 50) -> dict[str, Any]:
    target = _resolve_user_path(path)
    if not target.exists():
        return {"status": "error", "error": f"Path does not exist: {target}"}
    if not target.is_dir():
        return {"status": "error", "error": f"Not a directory: {target}"}

    entries = []
    try:
        for item in sorted(target.iterdir(), key=lambda p: (not p.is_dir(), p.name.lower())):
            if len(entries) >= max(1, min(200, int(max_items))):
                break
            try:
                stat = item.stat()
                entries.append(
                    {
                        "name": item.name,
                        "path": str(item),
                        "is_dir": item.is_dir(),
                        "size_bytes": 0 if item.is_dir() else stat.st_size,
                        "modified": datetime.fromtimestamp(stat.st_mtime).isoformat(timespec="seconds"),
                    }
                )
            except Exception:
                entries.append({"name": item.name, "path": str(item), "is_dir": item.is_dir()})
    except PermissionError as exc:
        return {"status": "error", "error": f"Access denied: {exc}"}

    return {
        "status": "ok",
        "path": str(target),
        "parent": str(target.parent) if target.parent != target else None,
        "count": len(entries),
        "entries": entries,
    }


def search_files(directory: str = "~", pattern: str = "*", max_results: int = 30) -> dict[str, Any]:
    root = _resolve_user_path(directory)
    if not root.exists() or not root.is_dir():
        return {"status": "error", "error": f"Invalid search directory: {root}"}

    glob_pat = pattern.strip() or "*"
    if "*" not in glob_pat and "?" not in glob_pat:
        glob_pat = f"*{glob_pat}*"

    matches = []
    limit = max(1, min(100, int(max_results)))
    for dirpath, dirnames, filenames in os.walk(root):
        # Skip massive system/cache folders unless explicitly targeted
        dirnames[:] = [
            d for d in dirnames
            if d not in {"node_modules", ".git", "__pycache__", ".venv", "AppData"}
        ]
        for fname in filenames:
            if Path(fname).match(glob_pat) or glob_pat.strip("*").lower() in fname.lower():
                full = Path(dirpath) / fname
                try:
                    size = full.stat().st_size
                except Exception:
                    size = 0
                matches.append({"name": fname, "path": str(full), "size_bytes": size})
                if len(matches) >= limit:
                    return {
                        "status": "ok",
                        "directory": str(root),
                        "pattern": pattern,
                        "count": len(matches),
                        "matches": matches,
                    }

    return {
        "status": "ok",
        "directory": str(root),
        "pattern": pattern,
        "count": len(matches),
        "matches": matches,
    }


def read_local_file(path: str, max_chars: int = 8000) -> dict[str, Any]:
    target = _resolve_user_path(path)
    if not target.exists() or not target.is_file():
        return {"status": "error", "error": f"File not found: {target}"}
    try:
        text = target.read_text(encoding="utf-8", errors="replace")
        truncated = len(text) > max_chars
        return {
            "status": "ok",
            "path": str(target),
            "size_bytes": target.stat().st_size,
            "truncated": truncated,
            "content": text[:max_chars],
        }
    except Exception as exc:
        return {"status": "error", "error": str(exc)}


def write_local_file(path: str, content: str, append: bool = False) -> dict[str, Any]:
    settings = load_settings()
    if not settings.system_access_enabled:
        return {"status": "blocked", "error": "System access is disabled in Core Config."}

    target = _resolve_user_path(path)
    try:
        target.parent.mkdir(parents=True, exist_ok=True)
        mode = "a" if append else "w"
        with open(target, mode, encoding="utf-8") as f:
            f.write(content)
        return {
            "status": "ok",
            "path": str(target),
            "bytes_written": len(content.encode("utf-8")),
            "mode": "append" if append else "overwrite",
        }
    except Exception as exc:
        return {"status": "error", "error": str(exc)}


def launch_application(target: str, args: Optional[list[str]] = None) -> dict[str, Any]:
    settings = load_settings()
    if not settings.system_access_enabled:
        return {"status": "blocked", "error": "System access is disabled in Core Config."}

    raw = (target or "").strip()
    if not raw:
        return {"status": "error", "error": "Target application or path is required."}

    resolved_alias = APP_ALIASES.get(raw.lower(), raw)
    try:
        # Check if it's a local path or URI scheme
        candidate_path = _resolve_user_path(resolved_alias) if ("\\" in resolved_alias or "/" in resolved_alias or resolved_alias.startswith("~")) else None
        if candidate_path and candidate_path.exists() and not args:
            os.startfile(str(candidate_path))  # type: ignore[attr-defined]
            return {"status": "launched", "target": str(candidate_path)}

        if resolved_alias.startswith(("http://", "https://", "ms-settings:")):
            os.startfile(resolved_alias)  # type: ignore[attr-defined]
            return {"status": "launched", "target": resolved_alias}

        exe = shutil.which(resolved_alias) or resolved_alias
        cmd = [exe] + (args or [])
        proc = subprocess.Popen(cmd, shell=False)
        return {"status": "launched", "target": exe, "pid": proc.pid}
    except Exception as exc:
        try:
            os.startfile(resolved_alias)  # type: ignore[attr-defined]
            return {"status": "launched", "target": resolved_alias}
        except Exception:
            return {"status": "error", "target": raw, "error": str(exc)}


def manage_process(action: str = "list", pid: Optional[int] = None, name: Optional[str] = None) -> dict[str, Any]:
    settings = load_settings()
    act = (action or "list").lower().strip()

    if act == "list":
        stats = get_system_stats()
        return {"status": "ok", "processes": stats["top_processes"]}

    if not settings.system_access_enabled:
        return {"status": "blocked", "error": "System access is disabled in Core Config."}

    if act == "kill":
        killed = []
        if pid is not None:
            try:
                p = psutil.Process(int(pid))
                pname = p.name()
                p.terminate()
                killed.append({"pid": pid, "name": pname})
            except Exception as exc:
                return {"status": "error", "error": f"Failed to terminate PID {pid}: {exc}"}
        elif name:
            target_name = name.lower().strip()
            for p in psutil.process_iter(["pid", "name"]):
                if (p.info.get("name") or "").lower() == target_name:
                    try:
                        p.terminate()
                        killed.append({"pid": p.info["pid"], "name": p.info["name"]})
                    except Exception:
                        pass
        else:
            return {"status": "error", "error": "Provide pid or name to terminate."}

        return {"status": "ok", "terminated": killed, "count": len(killed)}

    return {"status": "error", "error": f"Unsupported process action: {action}"}


def system_control_action(action: str) -> dict[str, Any]:
    """Perform OS-level media/volume/display/screenshot actions on Windows."""
    settings = load_settings()
    if not settings.system_access_enabled:
        return {"status": "blocked", "error": "System access is disabled in Core Config."}

    act = (action or "").lower().strip()
    vk_map = {
        "volume_mute": 0xAD,
        "volume_down": 0xAE,
        "volume_up": 0xAF,
        "media_next": 0xB0,
        "media_prev": 0xB1,
        "media_stop": 0xB2,
        "media_play_pause": 0xB3,
    }

    if act in vk_map:
        try:
            vk = vk_map[act]
            steps = 5 if act in {"volume_up", "volume_down"} else 1
            for _ in range(steps):
                ctypes.windll.user32.keybd_event(vk, 0, 0, 0)
                ctypes.windll.user32.keybd_event(vk, 0, 2, 0)
            return {"status": "ok", "action": act}
        except Exception as exc:
            return {"status": "error", "error": str(exc)}

    if act == "lock_screen":
        try:
            ctypes.windll.user32.LockWorkStation()
            return {"status": "ok", "action": "lock_screen"}
        except Exception as exc:
            return {"status": "error", "error": str(exc)}

    if act == "screenshot":
        try:
            SCREENSHOT_DIR.mkdir(parents=True, exist_ok=True)
            ts = datetime.now().strftime("%Y%m%d_%H%M%S")
            out_path = SCREENSHOT_DIR / f"screen_{ts}.png"
            ps_script = (
                "Add-Type -AssemblyName System.Windows.Forms,System.Drawing; "
                "$bounds = [System.Windows.Forms.SystemInformation]::VirtualScreen; "
                "$bmp = New-Object System.Drawing.Bitmap $bounds.Width, $bounds.Height; "
                "$g = [System.Drawing.Graphics]::FromImage($bmp); "
                "$g.CopyFromScreen($bounds.Left, $bounds.Top, 0, 0, $bmp.Size); "
                f"$bmp.Save('{str(out_path)}', [System.Drawing.Imaging.ImageFormat]::Png); "
                "$g.Dispose(); $bmp.Dispose()"
            )
            res = subprocess.run(
                ["powershell", "-NoProfile", "-Command", ps_script],
                capture_output=True,
                text=True,
                timeout=15,
            )
            if res.returncode != 0:
                return {"status": "error", "error": res.stderr.strip() or "Screenshot failed"}
            return {
                "status": "ok",
                "action": "screenshot",
                "path": str(out_path),
                "filename": out_path.name,
            }
        except Exception as exc:
            return {"status": "error", "error": str(exc)}

    return {
        "status": "error",
        "error": f"Unknown system action '{action}'. Supported: volume_up, volume_down, volume_mute, media_play_pause, media_next, media_prev, lock_screen, screenshot.",
    }


def run_powershell(command: str, timeout_seconds: int = 20) -> dict[str, Any]:
    """Execute a PowerShell command on the local Windows device."""
    settings = load_settings()
    if not settings.system_access_enabled:
        return {"status": "blocked", "error": "System access is disabled in Core Config."}
    if not settings.allow_shell_commands:
        return {
            "status": "blocked",
            "error": "Shell command execution is disabled. Enable 'Full Shell Access' in Core Config.",
        }

    cmd_text = (command or "").strip()
    if not cmd_text:
        return {"status": "error", "error": "Command cannot be empty."}

    lowered = cmd_text.lower()
    for pat in CRITICAL_BLOCK_PATTERNS:
        if pat in lowered:
            return {
                "status": "blocked",
                "error": f"Blocked critical destructive pattern '{pat}' for device safety.",
            }

    try:
        completed = subprocess.run(
            ["powershell", "-NoProfile", "-Command", cmd_text],
            capture_output=True,
            text=True,
            timeout=max(2, min(60, int(timeout_seconds))),
        )
        return {
            "status": "ok" if completed.returncode == 0 else "error",
            "exit_code": completed.returncode,
            "stdout": (completed.stdout or "")[:6000],
            "stderr": (completed.stderr or "")[:2000],
        }
    except subprocess.TimeoutExpired:
        return {"status": "error", "error": f"Command timed out after {timeout_seconds}s."}
    except Exception as exc:
        return {"status": "error", "error": str(exc)}
