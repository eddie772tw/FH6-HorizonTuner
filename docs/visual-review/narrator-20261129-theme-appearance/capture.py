import json
import os
import subprocess
import sys
import time
import urllib.request
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright

REPO = Path(__file__).resolve().parents[3]
OUT_DIR = Path(__file__).resolve().parent
FRONTEND_DIR = REPO / "frontend"
VITE_BIN = FRONTEND_DIR / "node_modules" / "vite" / "bin" / "vite.js"
PORT = 4189
BASE_URL = f"http://127.0.0.1:{PORT}/"

CHROMIUM_CANDIDATES = [
    Path(os.environ.get("LOCALAPPDATA", ""))
    / "ms-playwright"
    / "chromium-1234"
    / "chrome-win64"
    / "chrome.exe",
    Path(os.environ.get("LOCALAPPDATA", ""))
    / "ms-playwright"
    / "chromium-1223"
    / "chrome-win64"
    / "chrome.exe",
]
EXECUTABLE = os.environ.get("FH6_CHROMIUM") or next(
    (str(p) for p in CHROMIUM_CANDIDATES if p.exists()), None
)

DICTS = {
    lang: json.loads((REPO / "lang" / f"{lang}.json").read_text(encoding="utf-8"))
    for lang in ("en-us", "zh-tw", "ja-jp")
}

LANGUAGES_PAYLOAD = [
    {"code": "en-us", "name": "English (US)"},
    {"code": "zh-tw", "name": "繁體中文 (台灣)"},
    {"code": "ja-jp", "name": "日本語"},
]

CASES = [
    {
        "name": "default-light-en-us-1280-main.png",
        "core": "default",
        "mode": "light",
        "language": "en-us",
        "width": 1280,
        "height": 720,
        "scenario": "main",
    },
    {
        "name": "default-dark-zh-tw-1280-css-error.png",
        "core": "default",
        "mode": "dark",
        "language": "zh-tw",
        "width": 1280,
        "height": 720,
        "scenario": "css-unexpected-brace",
        "css": ".card { color: red; }}",
    },
    {
        "name": "swiss-light-ja-jp-1280-main.png",
        "core": "swiss",
        "mode": "light",
        "language": "ja-jp",
        "width": 1280,
        "height": 720,
        "scenario": "main",
    },
    {
        "name": "swiss-dark-ja-jp-1280-css-error.png",
        "core": "swiss",
        "mode": "dark",
        "language": "ja-jp",
        "width": 1280,
        "height": 720,
        "scenario": "css-missing-brace",
        "css": ".card {",
    },
    {
        "name": "rhine-lab-light-zh-tw-1280-main.png",
        "core": "rhine-lab",
        "mode": "light",
        "language": "zh-tw",
        "width": 1280,
        "height": 720,
        "scenario": "main",
    },
    {
        "name": "rhine-lab-dark-ja-jp-1280-css-forbidden.png",
        "core": "rhine-lab",
        "mode": "dark",
        "language": "ja-jp",
        "width": 1280,
        "height": 720,
        "scenario": "css-forbidden-import",
        "css": '@import url("https://example.invalid/a.css");',
    },
    {
        "name": "default-dark-zh-tw-320-css-error.png",
        "core": "default",
        "mode": "dark",
        "language": "zh-tw",
        "width": 320,
        "height": 800,
        "scenario": "css-unexpected-brace",
        "css": ".card { color: red; }}",
    },
    {
        "name": "default-dark-ja-jp-320-main.png",
        "core": "default",
        "mode": "dark",
        "language": "ja-jp",
        "width": 320,
        "height": 800,
        "scenario": "main",
    },
]


def wait_for_server(url: str, timeout: float = 20.0) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=1.5) as resp:
                if resp.status == 200:
                    return
        except Exception:
            time.sleep(0.2)
    raise RuntimeError(f"Preview server did not start within {timeout}s at {url}")


def make_theme(core: str, mode: str) -> dict:
    if core == "rhine-lab":
        pal = {
            "primaryColor": "#c5a16b",
            "secondaryColor": "#538a7c",
            "accentColor": "#8c6d46",
        }
    elif core.startswith("swiss"):
        pal = {
            "primaryColor": "#e30613",
            "secondaryColor": "#f59e0b",
            "accentColor": "#2563eb",
        }
    else:
        pal = {
            "primaryColor": "#00f0ff",
            "secondaryColor": "#ff003c",
            "accentColor": "#7000ff",
        }
    return {
        "schemaVersion": 2,
        "mode": mode,
        "halfmoonCore": core,
        **pal,
        "customCSS": "",
    }


def main() -> int:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    server = subprocess.Popen(
        [
            "node",
            str(VITE_BIN),
            "preview",
            "--host",
            "127.0.0.1",
            "--port",
            str(PORT),
            "--strictPort",
        ],
        cwd=str(FRONTEND_DIR),
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    manifest_cases = []
    try:
        wait_for_server(BASE_URL)
        with sync_playwright() as p:
            launch_kwargs = {
                "headless": True,
                "args": ["--no-sandbox", "--disable-dev-shm-usage"],
            }
            if EXECUTABLE:
                launch_kwargs["executable_path"] = EXECUTABLE
            browser = p.chromium.launch(**launch_kwargs)
            try:
                for case in CASES:
                    theme_cfg = make_theme(case["core"], case["mode"])
                    lang = case["language"]
                    context = browser.new_context(
                        viewport={"width": case["width"], "height": case["height"]},
                        reduced_motion="reduce",
                    )
                    context.add_init_script(
                        f"""
                        localStorage.setItem('themeSettings', {json.dumps(json.dumps(theme_cfg))});
                        localStorage.setItem('fh6-data-out-guide/v1', 'skipped');
                        """
                    )

                    context.route_web_socket("**/ws/**", lambda ws: None)

                    def make_api_handler(language, theme):
                        def handle_api(route):
                            path = urlparse(route.request.url).path
                            if path == "/api/runtime":
                                data = {
                                    "platform": "windows",
                                    "capabilities": {
                                        "hudOverlay": False,
                                        "audioSpectrum": False,
                                        "systemMedia": False,
                                        "localMotecLaunch": False,
                                        "companion": False,
                                    },
                                    "telemetry": {
                                        "port": 8000,
                                        "listenAddresses": ["127.0.0.1"],
                                        "error": None,
                                    },
                                }
                            elif path == "/api/languages":
                                data = LANGUAGES_PAYLOAD
                            elif path.startswith("/api/languages/"):
                                code = path.rsplit("/", 1)[-1]
                                data = DICTS.get(code, {})
                            elif path == "/api/settings":
                                data = {
                                    "language": language,
                                    "theme": theme,
                                    "auto_check_updates": False,
                                }
                            elif path == "/api/overlay/config":
                                data = {
                                    "enabled": False,
                                    "pauseTelemetryViewWhenActive": False,
                                }
                            elif path == "/api/cars/database":
                                data = {}
                            elif path in (
                                "/api/cars/with_params",
                                "/api/audio/devices",
                                "/api/hud/styles",
                                "/api/analysis/sessions",
                                "/api/road/workflows",
                            ) or path.endswith("/routes"):
                                data = []
                            elif path == "/api/companion/status":
                                data = {"enabled": False, "clients": []}
                            elif path == "/api/build-info":
                                data = {"version": "1.8.6", "variant": "full"}
                            else:
                                data = {}
                            route.fulfill(
                                status=200,
                                content_type="application/json",
                                body=json.dumps(data),
                            )

                        return handle_api

                    context.route("**/api/**", make_api_handler(lang, theme_cfg))

                    page = context.new_page()
                    errors = []
                    page.on("pageerror", lambda err: errors.append(f"pageerror: {err}"))
                    page.on(
                        "console",
                        lambda msg: (
                            errors.append(f"console.{msg.type}: {msg.text}")
                            if msg.type == "error" and "WebSocket" not in msg.text
                            else None
                        ),
                    )

                    page.goto(BASE_URL)
                    page.wait_for_selector(
                        'button[aria-haspopup="menu"]', timeout=12000
                    )
                    page.wait_for_timeout(250)

                    # Open App Menu and click Appearance (2nd item)
                    page.click('button[aria-haspopup="menu"]')
                    page.wait_for_selector(
                        '#app-menu-items [role="menuitem"]', timeout=5000
                    )
                    page.locator('#app-menu-items [role="menuitem"]').nth(1).click()
                    page.wait_for_selector(".theme-sidebar.show", timeout=5000)
                    page.wait_for_timeout(200)

                    if "css" in case:
                        summary = page.locator(".theme-advanced summary")
                        summary.scroll_into_view_if_needed()
                        summary.click()
                        editor = page.locator("#custom-css-editor")
                        editor.wait_for(state="visible", timeout=5000)
                        editor.fill(case["css"])
                        page.wait_for_timeout(120)
                        page.locator(".theme-advanced").scroll_into_view_if_needed()

                    out_path = OUT_DIR / case["name"]
                    page.screenshot(path=str(out_path))

                    metrics = page.evaluate(
                        """() => {
                          const dialog = document.querySelector('.theme-sidebar');
                          const badge = dialog?.querySelector('.offcanvas-header .badge')?.textContent?.trim() ?? null;
                          const status = dialog?.querySelector('[role="status"]')?.textContent?.trim() ?? null;
                          const help = document.getElementById('custom-css-help')?.textContent?.trim() ?? null;
                          return {
                            innerWidth: window.innerWidth,
                            scrollWidth: document.documentElement.scrollWidth,
                            horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
                            badge,
                            status,
                            help,
                          };
                        }"""
                    )
                    manifest_cases.append(
                        {
                            "name": case["name"],
                            "core": case["core"],
                            "mode": case["mode"],
                            "language": lang,
                            "width": case["width"],
                            "height": case["height"],
                            "scenario": case["scenario"],
                            **metrics,
                            "errors": errors,
                        }
                    )
                    context.close()
            finally:
                browser.close()
    finally:
        server.terminate()
        try:
            server.wait(timeout=5)
        except subprocess.TimeoutExpired:
            server.kill()

    manifest = {
        "captureDate": "2026-11-29",
        "components": [
            "frontend/src/features/theme/ThemeView.tsx",
            "frontend/src/features/theme/components/AppearanceModePanel.tsx",
            "frontend/src/features/theme/components/ColorPickerPanel.tsx",
            "frontend/src/features/theme/components/CustomCSSEditorPanel.tsx",
            "frontend/src/utils/cssValidator.ts",
        ],
        "mockedBackend": True,
        "cases": manifest_cases,
    }
    (OUT_DIR / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(json.dumps(manifest, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
