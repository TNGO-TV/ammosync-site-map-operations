#!/usr/bin/env python3
"""Owner desk PTY + exec. Bind localhost. Bearer = job snapshot token. No secrets in logs."""
from __future__ import annotations

import base64
import hashlib
import json
import os
import pty
import select
import signal
import socket
import struct
import subprocess
import termios
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

HOST = os.environ.get("WEB_CLI_PTY_HOST", "127.0.0.1")
PORT = int(os.environ.get("WEB_CLI_PTY_PORT", "8780"))
GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
MAX_SESSIONS = 12
MAX_EXEC = 1_048_576
EXEC_TIMEOUT = 180

PLUGINS = (
    "site",
    "github",
    "cloudflare",
    "tisan",
    "skala",
    "market-lab",
    "radix",
    "base",
)

_sessions = 0
_lock = threading.Lock()
TOKEN = b""


def root() -> Path:
    return Path(os.environ.get("TERVORY_ROOT", "/srv/tervory"))


def token_path() -> Path:
    return Path(
        os.environ.get(
            "JOB_SNAPSHOT_TOKEN_FILE",
            str(root() / "secrets" / "job_snapshot_token"),
        )
    )


def cwd_map() -> dict[str, Path]:
    r = root()
    return {
        "za": r / "workspaces" / "tisan",
        "tisan": r / "workspaces" / "tisan",
        "site": r / "workspaces" / "tisan",
        "github": r / "workspaces" / "tisan",
        "cloudflare": r / "workspaces" / "tisan",
        "market-lab": r / "workspaces" / "market-lab",
        "skala": r / "skala",
        "radix": r / "workspaces" / "radix",
        "base": Path("/srv/ammosync/workspaces/tervory-engine"),
        "boston": Path("/srv/ammosync/workspaces/tervory-engine"),
    }


def load_token() -> bytes:
    raw = token_path().read_text(encoding="utf-8").strip().encode("utf-8")
    if not raw:
        raise SystemExit("web-cli-pty: empty token")
    return raw


def bearer_ok(header: str | None) -> bool:
    if not header or not header.lower().startswith("bearer "):
        return False
    got = header[7:].strip().encode("utf-8")
    if len(got) != len(TOKEN):
        return False
    acc = 0
    for a, b in zip(got, TOKEN):
        acc |= a ^ b
    return acc == 0


def ws_accept(key: str) -> str:
    digest = hashlib.sha1((key + GUID).encode("ascii")).digest()
    return base64.b64encode(digest).decode("ascii")


def cwd_for(plugin: str, box: str) -> Path:
    key = (plugin or box or "za").strip().lower()
    mapping = cwd_map()
    path = mapping.get(key) or mapping["za"]
    if path.is_dir():
        return path
    fallback = root() / "workspaces" / "tisan"
    return fallback if fallback.is_dir() else root()


def owner_env(cwd: Path, box: str, plugin: str) -> dict[str, str]:
    env = os.environ.copy()
    env["HOME"] = os.environ.get("HOME", "/home/ammosync")
    env["USER"] = os.environ.get("USER", "ammosync")
    env["LOGNAME"] = env["USER"]
    env["SHELL"] = "/bin/bash"
    env["TERM"] = "xterm-256color"
    env["TERVORY_LOCAL"] = "1"
    env["TERVORY_BOX"] = box
    env["TERVORY_PLUGIN"] = plugin
    env["TERVORY_DESK"] = "1"
    path = env.get("PATH", "/usr/bin:/bin")
    extra = "/srv/tervory/workspaces/radix/bin:/srv/tervory/runtime/web-cli/bin"
    if extra not in path:
        env["PATH"] = extra + ":" + path
    env["PWD"] = str(cwd)
    return env


def set_winsize(fd: int, rows: int, cols: int) -> None:
    rows = max(8, min(int(rows), 200))
    cols = max(20, min(int(cols), 400))
    packed = struct.pack("HHHH", rows, cols, 0, 0)
    try:
        import fcntl

        fcntl.ioctl(fd, termios.TIOCSWINSZ, packed)
    except OSError:
        pass


def send_frame(sock: socket.socket, opcode: int, payload: bytes) -> None:
    ln = len(payload)
    if ln < 126:
        header = bytes([0x80 | opcode, ln])
    elif ln < 65536:
        header = bytes([0x80 | opcode, 126]) + struct.pack("!H", ln)
    else:
        header = bytes([0x80 | opcode, 127]) + struct.pack("!Q", ln)
    sock.sendall(header + payload)


def read_exact(sock: socket.socket, n: int) -> bytes:
    chunks = []
    while n > 0:
        piece = sock.recv(n)
        if not piece:
            raise ConnectionError("closed")
        chunks.append(piece)
        n -= len(piece)
    return b"".join(chunks)


def read_frame(sock: socket.socket) -> tuple[int, bytes]:
    hdr = read_exact(sock, 2)
    opcode = hdr[0] & 0x0F
    masked = bool(hdr[1] & 0x80)
    ln = hdr[1] & 0x7F
    if ln == 126:
        ln = struct.unpack("!H", read_exact(sock, 2))[0]
    elif ln == 127:
        ln = struct.unpack("!Q", read_exact(sock, 8))[0]
    if ln > 2_000_000:
        raise ConnectionError("frame too large")
    mask = read_exact(sock, 4) if masked else b""
    payload = read_exact(sock, ln) if ln else b""
    if masked:
        payload = bytes(b ^ mask[i % 4] for i, b in enumerate(payload))
    return opcode, payload


def bash_session(sock: socket.socket, cwd: Path, box: str, plugin: str, cols: int, rows: int) -> None:
    global _sessions
    env = owner_env(cwd, box, plugin)
    pid, fd = pty.fork()
    if pid == 0:
        try:
            os.chdir(cwd)
        except OSError:
            os.chdir(str(root()))
        os.execvpe("/bin/bash", ["bash", "-l"], env)
        os._exit(1)
    set_winsize(fd, rows, cols)
    banner = (
        f"Tervory owner desk — real bash on ZA ({cwd}).\n"
        "Anything bash can run, this panel can run. tervory is on PATH.\n"
        "Plugins change folder: site github cloudflare tisan skala market-lab radix base.\n"
        "Boston radio records the box; this shell lives on ZA.\n\n"
    )
    try:
        send_frame(
            sock,
            0x1,
            json.dumps({"type": "ready", "cwd": str(cwd), "box": box, "plugin": plugin}).encode(),
        )
        send_frame(sock, 0x2, banner.encode())
        sock.setblocking(False)
        last_ping = time.time()
        while True:
            now = time.time()
            if now - last_ping > 20:
                send_frame(sock, 0x9, b"desk")
                last_ping = now
            readable, _, _ = select.select([sock, fd], [], [], 5)
            if fd in readable:
                data = os.read(fd, 8192)
                if not data:
                    break
                send_frame(sock, 0x2, data)
            if sock in readable:
                try:
                    opcode, payload = read_frame(sock)
                except (ConnectionError, TimeoutError, OSError, struct.error):
                    break
                if opcode == 0x8:
                    break
                if opcode == 0x9:
                    send_frame(sock, 0xA, payload)
                    continue
                if opcode == 0xA:
                    continue
                if opcode == 0x1:
                    try:
                        msg = json.loads(payload.decode("utf-8", "replace"))
                    except json.JSONDecodeError:
                        os.write(fd, payload)
                        continue
                    if msg.get("type") == "resize":
                        set_winsize(fd, int(msg.get("rows") or rows), int(msg.get("cols") or cols))
                    elif msg.get("type") == "data" and isinstance(msg.get("text"), str):
                        os.write(fd, msg["text"].encode())
                    elif msg.get("type") == "plugin" and isinstance(msg.get("plugin"), str):
                        nxt = cwd_for(msg["plugin"], box)
                        os.write(fd, f"cd {nxt}\n".encode())
                elif opcode == 0x2:
                    os.write(fd, payload)
    finally:
        try:
            os.kill(pid, signal.SIGHUP)
        except OSError:
            pass
        try:
            os.waitpid(pid, os.WNOHANG)
        except OSError:
            pass
        try:
            os.close(fd)
        except OSError:
            pass
        try:
            sock.close()
        except OSError:
            pass
        with _lock:
            _sessions -= 1


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt: str, *args) -> None:
        return

    def _json(self, status: int, payload: bytes) -> None:
        self.send_response(status)
        self.send_header("content-type", "application/json")
        self.send_header("cache-control", "no-store")
        self.send_header("content-length", str(len(payload)))
        self.send_header("connection", "close")
        self.end_headers()
        self.wfile.write(payload)
        self.close_connection = True

    def _auth(self) -> bool:
        if bearer_ok(self.headers.get("Authorization")):
            return True
        self._json(401, b'{"error":"unauthorized"}')
        return False

    def do_GET(self) -> None:  # noqa: N802
        parsed = urlparse(self.path)
        path = parsed.path.rstrip("/") or "/"
        if path in ("/health", "/"):
            self._json(200, b'{"ok":true,"service":"tervory-web-cli-pty"}')
            return
        if path == "/api/cli/plugins":
            if not self._auth():
                return
            items = []
            for name in PLUGINS:
                cwd = cwd_for(name, "za")
                items.append({"id": name, "cwd": str(cwd)})
            self._json(200, json.dumps({"ok": True, "plugins": items}).encode())
            return
        if path != "/api/cli/pty":
            self._json(404, b'{"error":"not_found"}')
            return
        if not self._auth():
            return
        if self.headers.get("Upgrade", "").lower() != "websocket":
            self._json(426, b'{"error":"upgrade_required"}')
            return
        key = self.headers.get("Sec-WebSocket-Key", "")
        if not key:
            self.send_response(400)
            self.end_headers()
            return
        qs = parse_qs(parsed.query)
        box = (qs.get("box") or ["za"])[0]
        plugin = (qs.get("plugin") or ["site"])[0]
        try:
            cols = int((qs.get("cols") or ["100"])[0] or 100)
            rows = int((qs.get("rows") or ["28"])[0] or 28)
        except ValueError:
            cols, rows = 100, 28
        cwd = cwd_for(plugin, box)
        global _sessions
        with _lock:
            if _sessions >= MAX_SESSIONS:
                self.send_response(429)
                self.end_headers()
                return
            _sessions += 1
        self.send_response(101)
        self.send_header("Upgrade", "websocket")
        self.send_header("Connection", "Upgrade")
        self.send_header("Sec-WebSocket-Accept", ws_accept(key))
        self.end_headers()
        try:
            self.wfile.flush()
        except OSError:
            pass
        # Stay on this request thread until the PTY ends so ThreadingHTTPServer
        # does not close the upgraded socket.
        bash_session(self.connection, cwd, box, plugin, cols, rows)

    def do_POST(self) -> None:  # noqa: N802
        parsed = urlparse(self.path)
        path = parsed.path.rstrip("/") or "/"
        if path != "/api/cli/exec":
            self._json(404, b'{"error":"not_found"}')
            return
        if not self._auth():
            return
        length = int(self.headers.get("Content-Length") or 0)
        if length > 200_000:
            self.send_response(413)
            self.end_headers()
            return
        raw = self.rfile.read(length) if length else b"{}"
        try:
            body = json.loads(raw.decode("utf-8"))
        except json.JSONDecodeError:
            self._json(400, b'{"error":"invalid_json"}')
            return
        line = str(body.get("line") or body.get("cmd") or "")
        if not line.strip() or len(line) > 8000 or "\x00" in line:
            self._json(400, b'{"error":"invalid_line"}')
            return
        box = str(body.get("box") or "za")
        plugin = str(body.get("plugin") or "site")
        cwd = cwd_for(plugin, box)
        env = owner_env(cwd, box, plugin)
        try:
            proc = subprocess.run(
                ["/bin/bash", "-lc", line],
                cwd=str(cwd),
                env=env,
                capture_output=True,
                timeout=EXEC_TIMEOUT,
            )
        except subprocess.TimeoutExpired:
            payload = json.dumps(
                {"ok": False, "exitCode": 124, "stdout": "", "stderr": "timeout\n", "cwd": str(cwd), "probed": True}
            )
            self._json(200, payload.encode())
            return
        stdout = proc.stdout[:MAX_EXEC].decode("utf-8", "replace")
        stderr = proc.stderr[: MAX_EXEC // 4].decode("utf-8", "replace")
        payload = json.dumps(
            {
                "ok": proc.returncode == 0,
                "exitCode": proc.returncode,
                "stdout": stdout,
                "stderr": stderr,
                "cwd": str(cwd),
                "plugin": plugin,
                "probed": True,
            }
        )
        self._json(200, payload.encode())


def main() -> None:
    global TOKEN
    TOKEN = load_token()
    httpd = ThreadingHTTPServer((HOST, PORT), Handler)
    httpd.daemon_threads = True
    print(f"[web-cli-pty] listening on http://{HOST}:{PORT}", flush=True)
    httpd.serve_forever()


if __name__ == "__main__":
    main()
