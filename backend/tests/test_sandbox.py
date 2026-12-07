"""The sandbox hands code to the container on stdin — no host files, no bind mounts.

A fake `docker` on PATH runs the container's command locally, so this checks how code is
delivered without needing Docker in the test environment.
"""
from __future__ import annotations

import asyncio
import os

from backend.app import sandbox

FAKE_DOCKER = """#!/usr/bin/env python3
import os, sys
args = sys.argv[1:]
with open(os.environ["FAKE_DOCKER_LOG"], "a") as fh:
    fh.write(" ".join(args) + "\\n")
takes_value = {"--network", "--memory", "--cpus", "--pids-limit", "--tmpfs", "-w", "-v", "--mount"}
i = 1  # skip "run"
while i < len(args) and args[i].startswith("-"):
    i += 2 if args[i] in takes_value else 1
argv = [sys.executable if a == "python" else a for a in args[i + 1:]]
os.execvp(argv[0], argv)
"""


def _fake_docker(tmp_path, monkeypatch):
    fake = tmp_path / "docker"
    fake.write_text(FAKE_DOCKER)
    fake.chmod(0o755)
    monkeypatch.setenv("PATH", f"{tmp_path}{os.pathsep}{os.environ['PATH']}")
    monkeypatch.setenv("FAKE_DOCKER_LOG", str(tmp_path / "calls.log"))
    return tmp_path / "calls.log"


def test_python_code_arrives_on_stdin(tmp_path, monkeypatch):
    calls = _fake_docker(tmp_path, monkeypatch)
    res = asyncio.run(sandbox.run_python("import sys\nprint(-7 // 2, __name__)\nprint('err', file=sys.stderr)"))
    assert res.ok, res.stderr
    assert res.stdout == "-4 __main__\n"
    assert res.stderr == "err\n"
    log = calls.read_text()
    assert " -i " in log and " -v " not in log and "--mount" not in log


def test_python_errors_are_reported(tmp_path, monkeypatch):
    _fake_docker(tmp_path, monkeypatch)
    res = asyncio.run(sandbox.run_python("x = 10\ndef f():\n    print(x)\n    x = 5\nf()\n"))
    assert not res.ok and res.exit_code == 1
    assert "UnboundLocalError" in res.stderr


def test_bash_script_arrives_on_stdin(tmp_path, monkeypatch):
    _fake_docker(tmp_path, monkeypatch)
    res = asyncio.run(sandbox.run_bash("for i in 1 2; do echo line $i; done"))
    assert res.ok and res.stdout == "line 1\nline 2\n"
