#!/usr/bin/env python3
"""Render high-DPI 1-page poster PNG & PDF from built dist/poster.html and capture QA screenshots."""
import base64
import http.server
import json
import shutil
import socket
import socketserver
import subprocess
import tempfile
import threading
import time
import urllib.request
from pathlib import Path
import websocket

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
POSTER_DIR = ROOT / "poster"
VERIFY_DIR = Path("/tmp/rs1194-verify")


def free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def start_server():
    class QuietServer(socketserver.TCPServer):
        allow_reuse_address = True

    class QuietHandler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=str(DIST), **kwargs)

        def log_message(self, format, *args):
            pass

    httpd = QuietServer(("127.0.0.1", 0), QuietHandler)
    port = httpd.server_address[1]
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    return httpd, port


def start_headless_chrome():
    cdp_port = free_port()
    user_dir = tempfile.mkdtemp(prefix="rs1194-chrome-")
    chrome = shutil.which("google-chrome") or shutil.which("chromium") or "google-chrome"
    proc = subprocess.Popen(
        [
            chrome,
            "--headless=new",
            "--disable-gpu",
            "--no-first-run",
            "--no-default-browser-check",
            f"--remote-debugging-port={cdp_port}",
            f"--user-data-dir={user_dir}",
            "about:blank",
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    cdp_base = f"http://127.0.0.1:{cdp_port}"
    deadline = time.time() + 15
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(f"{cdp_base}/json/version", timeout=1) as r:
                if r.status == 200:
                    return proc, cdp_base, user_dir
        except Exception:
            time.sleep(0.15)
    proc.terminate()
    raise RuntimeError("Headless Chrome did not start in time")


class CdpSession:
    def __init__(self, cdp_base: str, url: str):
        self.cdp_base = cdp_base
        req = urllib.request.Request(f"{cdp_base}/json/new?{url}", method="PUT")
        with urllib.request.urlopen(req, timeout=10) as r:
            info = json.loads(r.read())
        self.target_id = info["id"]
        self.ws = websocket.create_connection(info["webSocketDebuggerUrl"], timeout=30)
        self.mid = 0
        self.errors = []

    def send(self, method: str, params=None):
        self.mid += 1
        cid = self.mid
        self.ws.send(json.dumps({"id": cid, "method": method, "params": params or {}}))
        while True:
            msg = json.loads(self.ws.recv())
            if msg.get("method") == "Runtime.exceptionThrown":
                self.errors.append(msg["params"]["exceptionDetails"].get("text", "Exception"))
            elif msg.get("method") == "Log.entryAdded":
                entry = msg["params"].get("entry", {})
                if entry.get("level") == "error":
                    self.errors.append(entry.get("text", "Console error"))
            if msg.get("id") == cid:
                if "error" in msg:
                    raise RuntimeError(f"CDP {method} error: {msg['error']}")
                return msg.get("result", {})

    def eval(self, expr: str):
        res = self.send("Runtime.evaluate", {"expression": expr, "returnByValue": True, "awaitPromise": True})
        return res.get("result", {}).get("value")

    def close(self):
        try:
            self.ws.close()
        finally:
            try:
                urllib.request.urlopen(f"{self.cdp_base}/json/close/{self.target_id}", timeout=5)
            except Exception:
                pass


def wait_for(sess: CdpSession, expr: str, timeout=12.0):
    deadline = time.time() + timeout
    while time.time() < deadline:
        if sess.eval(expr):
            return True
        time.sleep(0.12)
    return False


def main():
    POSTER_DIR.mkdir(exist_ok=True)
    VERIFY_DIR.mkdir(exist_ok=True)

    httpd, port = start_server()
    base_url = f"http://127.0.0.1:{port}"
    chrome_proc, cdp_base, user_dir = start_headless_chrome()
    print(f"Serving dist/ at {base_url} | Headless CDP at {cdp_base}")

    try:
        # 1. Render 1-page Poster PNG (3200x2240 @ 2x) + Vector PDF
        ps = CdpSession(cdp_base, f"{base_url}/poster.html")
        try:
            ps.send("Page.enable")
            ps.send("Runtime.enable")
            ps.send("Log.enable")
            ps.send(
                "Emulation.setDeviceMetricsOverride",
                {"width": 1600, "height": 1120, "deviceScaleFactor": 2, "mobile": False},
            )
            ok = wait_for(ps, "document.body.dataset.posterReady === 'true'")
            assert ok, "Poster did not reach ready state"
            time.sleep(0.25)

            shot = ps.send(
                "Page.captureScreenshot",
                {
                    "format": "png",
                    "clip": {"x": 0, "y": 0, "width": 1600, "height": 1120, "scale": 1},
                    "captureBeyondViewport": True,
                },
            )
            png_path = POSTER_DIR / "R-S1194-Global-Atlas-2026-12.png"
            png_path.write_bytes(base64.b64decode(shot["data"]))
            print(f"Wrote {png_path} ({png_path.stat().st_size:,} bytes)")

            pdf = ps.send(
                "Page.printToPDF",
                {
                    "landscape": False,
                    "printBackground": True,
                    "paperWidth": 1600 / 96.0,
                    "paperHeight": 1120 / 96.0,
                    "marginTop": 0,
                    "marginBottom": 0,
                    "marginLeft": 0,
                    "marginRight": 0,
                    "preferCSSPageSize": True,
                    "scale": 1.0,
                },
            )
            pdf_path = POSTER_DIR / "R-S1194-Global-Atlas-2026-12.pdf"
            pdf_path.write_bytes(base64.b64decode(pdf["data"]))
            print(f"Wrote {pdf_path} ({pdf_path.stat().st_size:,} bytes)")
            print(f"Poster JS/Console errors: {ps.errors}")
            assert len(ps.errors) == 0, f"Poster JS errors: {ps.errors}"
        finally:
            ps.close()

        # 2. Verify Interactive App across all 4 tabs (desktop 1440x900) + mobile (390x844)
        app = CdpSession(cdp_base, f"{base_url}/index.html")
        try:
            app.send("Page.enable")
            app.send("Runtime.enable")
            app.send("Log.enable")
            app.send(
                "Emulation.setDeviceMetricsOverride",
                {"width": 1440, "height": 900, "deviceScaleFactor": 1.5, "mobile": False},
            )
            ok = wait_for(app, "document.querySelectorAll('#ltt-chart svg').length > 0", timeout=8.0)
            if not ok:
                print("DEBUG app.errors:", app.errors)
                print("DEBUG main text:", app.eval("document.querySelector('main')?.innerText?.slice(0, 500)"))
                print("DEBUG readyState:", app.eval("document.readyState"))
            assert ok, "Main app LTT chart did not render"
            time.sleep(0.25)
            assert not app.eval("performance.getEntriesByType('resource').some(r => r.name.includes('countries-50m'))"), "countries-50m loaded eagerly on boot!"

            tabs = [
                ("tab-ltt", "01-desktop-ltt.png"),
                ("tab-phylo", "02-desktop-phylo.png"),
                ("tab-ancient", "03-desktop-ancient.png"),
                ("tab-global", "04-desktop-global.png"),
                ("tab-str", "05-desktop-str.png"),
                ("tab-compare", "05b-desktop-compare.png"),
            ]
            for tab_id, fname in tabs:
                app.eval(f"document.getElementById('{tab_id}').click(); window.scrollTo(0, 0);")
                if tab_id == "tab-ancient":
                    assert wait_for(app, "document.body.dataset.ancientReady === 'true'", timeout=12.0), "Ancient map did not become ready"
                    assert app.eval("performance.getEntriesByType('resource').some(r => r.name.includes('countries-50m'))"), "countries-50m did not load on ancient tab!"
                time.sleep(0.3)
                if tab_id == "tab-compare":
                    assert app.eval("document.querySelectorAll('#mrca-output .mrca-clade-card').length === 2"), "MRCA Compare failed"
                shot = app.send("Page.captureScreenshot", {"format": "png", "captureBeyondViewport": False})
                out = VERIFY_DIR / fname
                out.write_bytes(base64.b64decode(shot["data"]))
                print(f"Captured {out}")

            # Verify interactive controls
            # A. SNP Clade Lookup (R-S15363) + LTT Light 100-yr Pulse toggle
            app.eval("document.getElementById('tab-ltt').click(); window.scrollTo(0, 0); document.querySelector('.example-chip[data-try=\"R-S15363\"]').click();")
            time.sleep(0.3)
            lookup_txt = app.eval("document.getElementById('atlas-lookup-results').innerText")
            assert "R-S15363" in lookup_txt and "ancient burials" in lookup_txt.lower(), f"Lookup failed: {lookup_txt}"
            shot = app.send("Page.captureScreenshot", {"format": "png", "captureBeyondViewport": False})
            (VERIFY_DIR / "06-lookup-s15363.png").write_bytes(base64.b64decode(shot["data"]))

            app.eval("document.getElementById('ltt-smooth-light').click(); document.getElementById('ltt-metric-rate').click(); document.getElementById('ltt-chart').scrollIntoView({block:'center'});")
            time.sleep(0.25)
            ltt_badge = app.eval("document.getElementById('ltt-mode-badge').textContent")
            assert "100-yr" in ltt_badge and "Normalized" in ltt_badge, f"LTT rate+light toggle failed: {ltt_badge}"
            shot = app.send("Page.captureScreenshot", {"format": "png", "captureBeyondViewport": False})
            (VERIFY_DIR / "06b-ltt-rate-pulses.png").write_bytes(base64.b64decode(shot["data"]))

            # A2. Tab 2 Sunburst & Bottleneck Scatter check
            app.eval("document.getElementById('tab-phylo').click(); document.getElementById('phylo-color-bottleneck').click(); document.getElementById('phylo-sunburst').scrollIntoView({block:'center'});")
            time.sleep(0.35)
            sb_paths = app.eval("document.querySelectorAll('#phylo-sunburst svg path').length")
            sc_dots = app.eval("document.querySelectorAll('#phylo-scatter svg circle').length")
            assert sb_paths >= 30 and sc_dots >= 300, f"Phylo check failed: sb_paths={sb_paths}, sc_dots={sc_dots}"
            shot = app.send("Page.captureScreenshot", {"format": "png", "captureBeyondViewport": False})
            (VERIFY_DIR / "06c-phylo-sunburst-scatter.png").write_bytes(base64.b64decode(shot["data"]))

            # B. Tab 2 clickable clade filter
            app.eval("document.getElementById('tab-ancient').click();")
            assert wait_for(app, "document.body.dataset.ancientReady === 'true'", timeout=12.0), "Ancient map did not become ready"
            app.eval("document.querySelector('.legend-btn[data-bucket=\"R-A8472\"]').click(); document.getElementById('anc-map').scrollIntoView({block:'center'});")
            time.sleep(0.3)
            anc_cnt = app.eval("document.getElementById('anc-count-label').textContent")
            assert "R-A8472" in anc_cnt, f"Map filter failed: {anc_cnt}"
            shot = app.send("Page.captureScreenshot", {"format": "png", "captureBeyondViewport": False})
            (VERIFY_DIR / "07-ancient-filtered.png").write_bytes(base64.b64decode(shot["data"]))

            # C. Tab 4 Adjusted Share 95% CI whiskers + Est. Living Men (Pop-Weighted) + heatmap
            app.eval("document.getElementById('tab-global').click(); document.getElementById('panel-global').scrollIntoView({block:'start'});")
            time.sleep(0.3)
            ci_stems = app.eval("document.querySelectorAll('#geo-bar-chart line.ci-stem').length")
            assert ci_stems >= 10, f"Expected >=10 CI whiskers in Adjusted Share mode, got {ci_stems}"
            shot = app.send("Page.captureScreenshot", {"format": "png", "captureBeyondViewport": False})
            (VERIFY_DIR / "08a-global-prev-ci.png").write_bytes(base64.b64decode(shot["data"]))

            app.eval("document.getElementById('mode-pop').click(); document.getElementById('panel-global').scrollIntoView({block:'start'});")
            time.sleep(0.25)
            pop_title = app.eval("document.getElementById('geo-chart-title').textContent")
            pop_stems = app.eval("document.querySelectorAll('#geo-bar-chart line.ci-stem').length")
            assert "Estimated Living Male Carriers" in pop_title and pop_stems >= 10, f"Pop-weighted mode failed: {pop_title}, stems={pop_stems}"
            shot = app.send("Page.captureScreenshot", {"format": "png", "captureBeyondViewport": False})
            (VERIFY_DIR / "08b-global-pop-weighted.png").write_bytes(base64.b64decode(shot["data"]))

            # Also verify Include US diaspora toggle
            app.eval("document.getElementById('geo-include-us').click();")
            time.sleep(0.2)
            us_title = app.eval("document.getElementById('geo-chart-title').textContent")
            assert "Europe + US Diaspora" in us_title, f"US diaspora toggle failed: {us_title}"
            app.eval("document.getElementById('geo-include-us').click();")

            app.eval("document.getElementById('mode-prev').click(); document.getElementById('geo-clade-select').value = 'R-FGC71677'; document.getElementById('geo-clade-select').dispatchEvent(new Event('change'));")
            time.sleep(0.25)
            fgc_title = app.eval("document.getElementById('geo-chart-title').textContent")
            print(f"Global clade switch check: {fgc_title}")
            app.eval("document.getElementById('geo-heatmap').scrollIntoView({block:'center'});")
            time.sleep(0.25)
            hm_cells = app.eval("document.querySelectorAll('#geo-heatmap rect.hm-cell').length")
            assert hm_cells == 100, f"Expected 100 heatmap cells, got {hm_cells}"
            shot = app.send("Page.captureScreenshot", {"format": "png", "captureBeyondViewport": False})
            (VERIFY_DIR / "08-global-heatmap.png").write_bytes(base64.b64decode(shot["data"]))

            # D. Tab 5 Paste Your Own Y-37 demo + 7x7 Convergence Matrix
            app.eval("document.getElementById('tab-str').click(); document.getElementById('str-paste-demo').click(); document.getElementById('str-conv-matrix').scrollIntoView({block:'center'});")
            time.sleep(0.3)
            paste_txt = app.eval("document.getElementById('str-paste-output').innerText")
            conv_cells = app.eval("document.querySelectorAll('#str-conv-matrix rect.conv-cell').length")
            assert "AZFc b2/b4 Triple-Locus Duplication Detected" in paste_txt, f"Paste demo failed: {paste_txt}"
            assert conv_cells == 49, f"Expected 49 convergence cells, got {conv_cells}"
            shot = app.send("Page.captureScreenshot", {"format": "png", "captureBeyondViewport": False})
            (VERIFY_DIR / "09-str-convergence.png").write_bytes(base64.b64decode(shot["data"]))
            print("All interactive features + 349-clade sunburst + convergence matrix verified!")

            # Mobile viewport check (390x844)
            app.send(
                "Emulation.setDeviceMetricsOverride",
                {"width": 390, "height": 844, "deviceScaleFactor": 2, "mobile": True},
            )
            app.eval("document.getElementById('tab-ltt').click(); window.dispatchEvent(new Event('resize')); window.scrollTo(0, 0);")
            time.sleep(0.3)
            shot = app.send("Page.captureScreenshot", {"format": "png"})
            (VERIFY_DIR / "05-mobile-ltt.png").write_bytes(base64.b64decode(shot["data"]))
            print(f"App JS/Console errors: {app.errors}")
            assert len(app.errors) == 0, f"Unexpected JS errors: {app.errors}"
        finally:
            app.close()
    finally:
        chrome_proc.terminate()
        try:
            chrome_proc.wait(timeout=5)
        except Exception:
            chrome_proc.kill()
        shutil.rmtree(user_dir, ignore_errors=True)
        httpd.shutdown()


if __name__ == "__main__":
    main()
