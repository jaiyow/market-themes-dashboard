"""Local dashboard server serving `public/` plus live `POST /api/refresh-watchlist` endpoint."""

from __future__ import annotations

import json
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent
PUBLIC_DIR = ROOT_DIR / "public"
PIPELINE_DIR = ROOT_DIR / "pipeline"
sys.path.insert(0, str(PIPELINE_DIR))

from build_datasets import build_market_dataset  # noqa: E402
from build_india_watchlist import build_india_watchlist  # noqa: E402
from build_market_summary import build_market_summaries  # noqa: E402
from config import MARKETS  # noqa: E402
from fetch_finviz_watchlist import build_us_watchlist  # noqa: E402


class DashboardHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(PUBLIC_DIR), **kwargs)

    def do_POST(self) -> None:
        if self.path.split("?")[0] == "/api/refresh-watchlist":
            try:
                dataset = build_us_watchlist()
                build_market_summaries(["us"])
                body = json.dumps(dataset).encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            except Exception as exc:  # noqa: BLE001
                err = json.dumps({"error": str(exc)}).encode("utf-8")
                self.send_response(500)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Content-Length", str(len(err)))
                self.end_headers()
                self.wfile.write(err)
            return

        if self.path.split("?")[0] == "/api/refresh-india":
            try:
                india_cfg = MARKETS["india"]
                india_themes = build_market_dataset(india_cfg, use_nse_mcp=True, session_tag="Live Refresh")
                india_cfg.output_file.parent.mkdir(parents=True, exist_ok=True)
                india_cfg.output_file.write_text(
                    json.dumps(india_themes, separators=(",", ":"), ensure_ascii=False),
                    encoding="utf-8",
                )
                india_wl = build_india_watchlist()
                summary = build_market_summaries(["india"])
                body = json.dumps({"india": india_themes, "india_watchlist": india_wl, "market_summary": summary}).encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            except Exception as exc:  # noqa: BLE001
                err = json.dumps({"error": str(exc)}).encode("utf-8")
                self.send_response(500)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Content-Length", str(len(err)))
                self.end_headers()
                self.wfile.write(err)
            return

        self.send_error(404, "Endpoint not found")


def main() -> None:
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
    server = ThreadingHTTPServer(("127.0.0.1", port), DashboardHandler)
    print(f"Dashboard server running at http://localhost:{port}")
    print("Click 'Refresh' in the US Watchlist tab to pull live Finviz screeners, Pre-Market %, and 48h news.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down.")


if __name__ == "__main__":
    main()
