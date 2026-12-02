#!/usr/bin/env python3
"""
run.py -- Unified launcher for the Ultron Voice Agent.

Usage:
    python run.py           # Start the FastAPI backend
    python run.py --all     # Start both FastAPI backend and Next.js frontend
    python run.py --reload  # Start backend with uvicorn auto-reload
"""
from __future__ import annotations

import argparse
import importlib.util
import os
import platform
import shutil
import signal
import subprocess
import sys
import time
from pathlib import Path

import uvicorn

ROOT_DIR = Path(__file__).resolve().parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from backend.app.llm_service import get_llm_mode, validate_llm_startup
from backend.app.settings import get_settings


def _print_startup_summary(with_frontend: bool) -> None:
    from backend.app.voice_service import voice_status

    s = get_settings()
    llm_mode = get_llm_mode()
    v_status = voice_status()

    backend_url = f"http://{s.server.backend_host}:{s.server.backend_port}"
    frontend_url = f"http://localhost:{s.server.frontend_port}"

    print("=" * 64)
    print("  ULTRON VOICE AGENT")
    print("=" * 64)
    print(f"  LLM      : {s.llm.provider} / {s.llm.model} [{llm_mode.upper()}]")
    print(f"  Voice    : {s.voice.approach} / {s.voice.version}")
    print(f"  Backend  : {backend_url}")
    if with_frontend:
        print(f"  Frontend : {frontend_url}")
    if v_status.ready:
        print("  Audio    : READY")
    else:
        print("  Audio    : NOT READY (server will boot with voice_ready=false)")
        print(f"  WARNING  : {v_status.detail}")
    print("=" * 64)


def _terminate_process_tree(proc: subprocess.Popen | None) -> None:
    if proc is None or proc.poll() is not None:
        return
    if platform.system() == "Windows":
        subprocess.run(
            ["taskkill", "/F", "/T", "/PID", str(proc.pid)],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
    else:
        try:
            os.killpg(os.getpgid(proc.pid), signal.SIGTERM)
        except ProcessLookupError:
            pass
    try:
        proc.wait(timeout=5)
    except subprocess.TimeoutExpired:
        proc.kill()


def main() -> int:
    parser = argparse.ArgumentParser(description="Start the Ultron Voice Agent")
    parser.add_argument("--all", action="store_true", help="Start both backend and frontend")
    parser.add_argument("--reload", action="store_true", help="Enable uvicorn auto-reload")
    args = parser.parse_args()

    if importlib.util.find_spec("torch") is None or importlib.util.find_spec("torchaudio") is None:
        print(
            "ERROR: PyTorch is not installed in this environment.\n"
            "Run `uv sync --extra gpu` (CUDA) or `uv sync --extra cpu` (CPU) and try again.",
            file=sys.stderr,
        )
        return 1

    # 1. Validate config.yaml + model.yaml (fail loudly on errors)
    settings = get_settings()

    # 2. Validate API key if llm.mode == "live" (fail loudly if missing)
    validate_llm_startup()

    # 3. Print startup summary (including loud warning if weights or ffmpeg missing)
    _print_startup_summary(with_frontend=args.all)

    if not args.all:
        uvicorn.run(
            "backend.app.main:app",
            host=settings.server.backend_host,
            port=settings.server.backend_port,
            reload=args.reload,
        )
        return 0

    frontend_dir = ROOT_DIR / "frontend"
    npm_cmd = "npm.cmd" if platform.system() == "Windows" else "npm"
    if shutil.which(npm_cmd) is None:
        print(f"ERROR: {npm_cmd} not found on PATH.", file=sys.stderr)
        return 1

    backend_url = f"http://{settings.server.backend_host}:{settings.server.backend_port}"
    fe_env = os.environ.copy()
    fe_env["NEXT_PUBLIC_API_BASE"] = backend_url

    be_cmd = [
        sys.executable,
        "-m",
        "uvicorn",
        "backend.app.main:app",
        "--host",
        settings.server.backend_host,
        "--port",
        str(settings.server.backend_port),
    ]
    if args.reload:
        be_cmd.append("--reload")

    fe_cmd = [npm_cmd, "run", "dev", "--", "--port", str(settings.server.frontend_port)]

    popen_kwargs: dict = {}
    if platform.system() == "Windows":
        popen_kwargs["creationflags"] = subprocess.CREATE_NEW_PROCESS_GROUP
    else:
        popen_kwargs["start_new_session"] = True

    be_proc = subprocess.Popen(be_cmd, cwd=str(ROOT_DIR), **popen_kwargs)
    fe_proc = subprocess.Popen(fe_cmd, cwd=str(frontend_dir), env=fe_env, **popen_kwargs)

    try:
        while True:
            if be_proc.poll() is not None or fe_proc.poll() is not None:
                break
            time.sleep(0.4)
    except KeyboardInterrupt:
        print("\nShutting down backend and frontend...")
    finally:
        _terminate_process_tree(fe_proc)
        _terminate_process_tree(be_proc)

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
