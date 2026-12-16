#!/usr/bin/env python3
"""Hibi 用 ai& API 中継サーバー（Python 3 標準ライブラリのみ）。"""

import json
import os
import sys
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
MAX_BODY = 20_000_000


def load_dotenv(path):
    """KEY=VALUE 形式の .env を読む。既存の環境変数は上書きしない。"""
    try:
        lines = path.read_text(encoding="utf-8").splitlines()
    except FileNotFoundError:
        return
    for line in lines:
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("export "):
            line = line[len("export "):].lstrip()
        if "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in ("'", '"'):
            value = value[1:-1]
        if key and key not in os.environ:
            os.environ[key] = value


load_dotenv(BASE_DIR / ".env")

AIAND_API_KEY = os.environ.get("AIAND_API_KEY", "")
AIAND_BASE_URL = os.environ.get("AIAND_BASE_URL", "https://api.aiand.com/v1").rstrip("/")
AIAND_MODEL = os.environ.get("AIAND_MODEL", "meta/muse-spark-open")
AIAND_REASONING_EFFORT = os.environ.get("AIAND_REASONING_EFFORT", "low")
HOST = os.environ.get("HOST", "127.0.0.1")
PORT = int(os.environ.get("PORT", "8787"))


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def send_json(self, status, obj):
        payload = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def send_bytes(self, status, payload, content_type, extra_headers=None):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(payload)))
        for key, value in (extra_headers or {}).items():
            self.send_header(key, value)
        self.end_headers()
        self.wfile.write(payload)

    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if path in ("/", "/Hibi.html"):
            try:
                payload = (BASE_DIR / "Hibi.html").read_bytes()
            except OSError:
                self.send_json(404, {"error": {"message": "Not found"}})
                return
            self.send_bytes(
                200,
                payload,
                "text/html; charset=utf-8",
                {"Cache-Control": "no-store"},
            )
            return
        if path == "/api/health":
            self.send_json(
                200,
                {"ok": True, "model": AIAND_MODEL, "configured": bool(AIAND_API_KEY)},
            )
            return
        self.send_json(404, {"error": {"message": "Not found"}})

    def do_POST(self):
        path = self.path.split("?", 1)[0]
        if path != "/api/chat":
            self.send_json(404, {"error": {"message": "Not found"}})
            return

        length_header = self.headers.get("Content-Length")
        if length_header is None:
            self.send_json(413, {"error": {"message": "リクエストが大きすぎます"}})
            return
        try:
            length = int(length_header)
        except ValueError:
            self.send_json(413, {"error": {"message": "リクエストが大きすぎます"}})
            return
        if length < 0 or length > MAX_BODY:
            self.send_json(413, {"error": {"message": "リクエストが大きすぎます"}})
            return

        try:
            body = json.loads(self.rfile.read(length).decode("utf-8"))
        except (ValueError, UnicodeDecodeError):
            self.send_json(400, {"error": {"message": "messages が必要です"}})
            return
        if not isinstance(body, dict) or not isinstance(body.get("messages"), list):
            self.send_json(400, {"error": {"message": "messages が必要です"}})
            return
        if not AIAND_API_KEY:
            self.send_json(503, {"error": {"message": "AIAND_API_KEY が設定されていません"}})
            return

        payload = {
            "model": AIAND_MODEL,
            "messages": body["messages"],
            "max_completion_tokens": 8192,
        }
        tools = body.get("tools")
        if isinstance(tools, list) and tools:
            payload["tools"] = tools
        if AIAND_REASONING_EFFORT:
            payload["reasoning_effort"] = AIAND_REASONING_EFFORT

        request = urllib.request.Request(
            f"{AIAND_BASE_URL}/chat/completions",
            data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
            headers={
                "Authorization": f"Bearer {AIAND_API_KEY}",
                "Content-Type": "application/json",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(request, timeout=120) as response:
                status = response.status
                response_body = response.read()
        except urllib.error.HTTPError as error:
            status = error.code
            response_body = error.read()
        except (urllib.error.URLError, TimeoutError, OSError):
            self.send_json(502, {"error": {"message": "ai& API に接続できませんでした"}})
            return

        self.send_bytes(status, response_body, "application/json")


if __name__ == "__main__":
    if not AIAND_API_KEY:
        print("警告: AIAND_API_KEY が未設定です（.env を作成してください）")
    print(f"Hibi: http://{HOST}:{PORT}")
    try:
        ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()
    except KeyboardInterrupt:
        sys.exit(0)