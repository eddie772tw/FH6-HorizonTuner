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
PORT = 4195
BASE_URL = f"http://127.0.0.1:{PORT}/companion/"

CHROME_CANDIDATES = [
    os.environ.get("FH6_CHROMIUM", ""),
    os.path.join(
        os.environ.get("LOCALAPPDATA", ""),
        "ms-playwright/chromium-1234/chrome-win64/chrome.exe",
    ),
    os.path.join(
        os.environ.get("LOCALAPPDATA", ""),
        "ms-playwright/chromium-1223/chrome-win64/chrome.exe",
    ),
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
]
EXECUTABLE = next((p for p in CHROME_CANDIDATES if p and Path(p).exists()), None)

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
        "name": "default-light-en-us-1280-telemetry-tabs.png",
        "core": "default",
        "mode": "light",
        "language": "en-us",
        "width": 1280,
        "height": 720,
        "scenario": "telemetry-tabs",
        "arrowSteps": 1,
    },
    {
        "name": "default-dark-zh-tw-320-telemetry-tabs.png",
        "core": "default",
        "mode": "dark",
        "language": "zh-tw",
        "width": 320,
        "height": 800,
        "scenario": "telemetry-tabs",
        "arrowSteps": 2,
    },
    {
        "name": "default-light-en-us-1280-connection-error.png",
        "core": "default",
        "mode": "light",
        "language": "en-us",
        "width": 1280,
        "height": 720,
        "scenario": "connection-error-lan",
    },
    {
        "name": "swiss-light-zh-tw-1280-connection-loading.png",
        "core": "swiss",
        "mode": "light",
        "language": "zh-tw",
        "width": 1280,
        "height": 720,
        "scenario": "connection-loading-usb",
    },
    {
        "name": "swiss-dark-ja-jp-1280-connection-error.png",
        "core": "swiss",
        "mode": "dark",
        "language": "ja-jp",
        "width": 1280,
        "height": 720,
        "scenario": "connection-error-lan",
    },
    {
        "name": "rhine-lab-light-ja-jp-1280-telemetry-tabs.png",
        "core": "rhine-lab",
        "mode": "light",
        "language": "ja-jp",
        "width": 1280,
        "height": 720,
        "scenario": "telemetry-tabs",
        "arrowSteps": 3,
    },
    {
        "name": "rhine-lab-dark-en-us-1280-connection-loading.png",
        "core": "rhine-lab",
        "mode": "dark",
        "language": "en-us",
        "width": 1280,
        "height": 720,
        "scenario": "connection-loading-lan",
    },
]

TELEMETRY_STUB = """
const el = (type, props, ...children) => ({
  $$typeof: Symbol.for('react.transitional.element'),
  type,
  key: null,
  props: { ...props, children: children.length === 1 ? children[0] : children },
});
export default function TelemetryView({ focusedCard }) {
  return el(
    'div',
    { className: 'glass-panel p-3', 'data-testid': 'telemetry-preview-card', 'data-card': focusedCard },
    el('div', { className: 'workspace-panel-header pb-2 mb-2 border-bottom' }, el('span', { className: 'workspace-panel-title' }, String(focusedCard).toUpperCase())),
    el('p', { className: 'text-body-secondary mb-0' }, 'Telemetry card viewport fixture: ' + focusedCard)
  );
}
"""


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


def make_visual_theme(core: str, mode: str) -> dict:
    if core == "rhine-lab":
        pal = (
            {
                "primaryColor": "#080a08",
                "secondaryColor": "#9b7247",
                "accentColor": "#66645c",
            }
            if mode == "light"
            else {
                "primaryColor": "#e0e3dc",
                "secondaryColor": "#c5a16b",
                "accentColor": "#a6b0b1",
            }
        )
    elif core == "swiss":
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
    return {"schemaVersion": 1, "mode": mode, "halfmoonCore": core, **pal}


def main() -> int:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    server = subprocess.Popen(
        [
            "node",
            str(VITE_BIN),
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
    browser_version = ""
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
            browser_version = browser.version
            try:
                for case in CASES:
                    visual_theme = make_visual_theme(case["core"], case["mode"])
                    lang = case["language"]
                    context = browser.new_context(
                        viewport={"width": case["width"], "height": case["height"]},
                        reduced_motion="reduce",
                    )
                    context.add_init_script(
                        f"localStorage.setItem('companionVisualTheme/v1', {json.dumps(json.dumps(visual_theme))});"
                    )

                    def make_api_handler(language, theme_cfg):
                        def handle_api(route):
                            path = urlparse(route.request.url).path
                            if path == "/api/languages":
                                data = LANGUAGES_PAYLOAD
                            elif path.startswith("/api/languages/"):
                                data = DICTS.get(path.rsplit("/", 1)[-1], {})
                            elif path == "/api/companion/preferences":
                                data = {"language": language}
                            elif path == "/api/companion/workflow":
                                data = {
                                    "hostOnline": False,
                                    "revision": 1,
                                    "commands": [],
                                    "visualTheme": theme_cfg,
                                    "snapshot": None,
                                }
                            else:
                                data = {}
                            route.fulfill(
                                status=200,
                                content_type="application/json",
                                body=json.dumps(data),
                            )

                        return handle_api

                    context.route("**/api/**", make_api_handler(lang, visual_theme))
                    context.route(
                        "**/src/features/telemetry/TelemetryView.tsx*",
                        lambda route: route.fulfill(
                            status=200,
                            content_type="application/javascript",
                            body=TELEMETRY_STUB,
                        ),
                    )

                    page = context.new_page()
                    errors = []
                    page.on("pageerror", lambda err: errors.append(f"pageerror: {err}"))
                    page.on(
                        "console",
                        lambda msg: (
                            errors.append(f"console.{msg.type}: {msg.text}")
                            if msg.type == "error"
                            else None
                        ),
                    )

                    page.goto(BASE_URL)
                    try:
                        page.wait_for_selector(".companion-tabs button", timeout=12000)
                    except Exception:
                        print("BROWSER ERRORS:", errors, file=sys.stderr)
                        raise
                    page.wait_for_timeout(200)

                    scenario = case["scenario"]
                    if scenario == "telemetry-tabs":
                        first_tab = page.locator(
                            '[role="tablist"] button[role="tab"]'
                        ).first
                        first_tab.focus()
                        for _ in range(case.get("arrowSteps", 1)):
                            page.keyboard.press("ArrowRight")
                        page.wait_for_timeout(120)
                    else:
                        page.locator(".companion-tabs button").nth(2).click()
                        page.wait_for_selector(
                            ".companion-connection-panel", timeout=6000
                        )
                        if scenario == "connection-loading-usb":
                            detail = {
                                "state": "LOADING",
                                "host": "127.0.0.1",
                                "port": "8001",
                                "error": None,
                                "mode": "USB",
                                "paired": False,
                            }
                        elif scenario == "connection-loading-lan":
                            detail = {
                                "state": "LOADING",
                                "host": "192.168.1.20",
                                "port": "8001",
                                "error": None,
                                "mode": "LAN",
                                "paired": True,
                            }
                        else:
                            detail = {
                                "state": "ERROR",
                                "host": "192.168.1.20",
                                "port": "8001",
                                "error": "Connection timed out after 5000 ms",
                                "mode": "LAN",
                                "paired": True,
                            }
                        page.evaluate(
                            "(d) => window.dispatchEvent(new CustomEvent('companion-native-connection', { detail: d }))",
                            detail,
                        )
                        page.wait_for_timeout(180)

                    page.screenshot(path=str(OUT_DIR / case["name"]))
                    metrics = page.evaluate(
                        """() => {
                          const navAriaCurrent = Array.from(document.querySelectorAll('nav.companion-tabs button')).map(b => b.getAttribute('aria-current'));
                          const tabs = Array.from(document.querySelectorAll('[role="tablist"] button[role="tab"]'));
                          const tabIndices = tabs.map(t => t.tabIndex);
                          const activeTabId = document.activeElement?.id ?? null;
                          const panel = document.querySelector('[role="tabpanel"]');
                          const busyBtn = document.querySelector('.companion-connection-actions button[aria-busy="true"]');
                          return {
                            innerWidth: window.innerWidth,
                            docScrollWidth: document.documentElement.scrollWidth,
                            horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
                            navAriaCurrent,
                            tabIndices,
                            activeTabId,
                            panelLabelledBy: panel?.getAttribute('aria-labelledby') ?? null,
                            hasLoadingSpinner: Boolean(busyBtn?.querySelector('.spinner-border[aria-hidden="true"]')),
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
                            "scenario": scenario,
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
        "captureDate": "2026-12-07",
        "browser": browser_version,
        "components": [
            "frontend/src/features/companion/CompanionTelemetry.tsx",
            "frontend/src/features/companion/CompanionApp.tsx",
            "frontend/src/features/companion/companion.css",
        ],
        "mockedBackend": True,
        "telemetryViewStubbed": True,
        "telemetryViewStubReason": "Companion AppProviders intentionally omits CarParamsProvider while TelemetryView calls useCarParams(); stubbing only TelemetryView renders unmodified CompanionApp and CompanionTelemetry.",
        "cases": manifest_cases,
    }
    (OUT_DIR / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(json.dumps(manifest, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
