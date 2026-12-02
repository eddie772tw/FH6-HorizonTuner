import json
import os
from pathlib import Path

from playwright.sync_api import sync_playwright

REPO = Path(__file__).resolve().parents[3]
OUT = Path(__file__).resolve().parent
PREVIEW_URL = os.environ.get("PREVIEW_URL", "http://127.0.0.1:4189/")
LOCAL_APPDATA = os.environ.get("LOCALAPPDATA", "")

CHROME_CANDIDATES = [
    os.environ.get("FH6_CHROMIUM", ""),
    os.path.join(LOCAL_APPDATA, "ms-playwright/chromium-1234/chrome-win64/chrome.exe"),
    os.path.join(LOCAL_APPDATA, "ms-playwright/chromium-1223/chrome-win64/chrome.exe"),
    "/usr/bin/chromium",
]
EXECUTABLE = next((p for p in CHROME_CANDIDATES if p and Path(p).exists()), None)

DICTS = {
    lang: json.loads((REPO / "lang" / f"{lang}.json").read_text(encoding="utf-8"))
    for lang in ("en-us", "zh-tw", "ja-jp")
}

RHINE_PALETTES = {
    "light": {
        "primaryColor": "#080a08",
        "secondaryColor": "#9b7247",
        "accentColor": "#66645c",
    },
    "dark": {
        "primaryColor": "#e0e3dc",
        "secondaryColor": "#c5a16b",
        "accentColor": "#a6b0b1",
    },
}

CASES = [
    ("default", "light", "en-us", 1280, True),
    ("default", "dark", "zh-tw", 320, True),
    ("swiss", "light", "zh-tw", 1280, False),
    ("swiss", "dark", "ja-jp", 1280, False),
    ("rhine-lab", "light", "ja-jp", 1280, False),
    ("rhine-lab", "dark", "en-us", 1280, False),
]

DESCRIBED_IDS = [
    "settings-language",
    "settings-unit-general",
    "settings-unit-power",
    "settings-unit-spring",
    "settings-telemetry-port",
    "settings-forward-host",
    "settings-forward-port",
]


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    results = []
    with sync_playwright() as pw:
        launch_kwargs = {
            "headless": True,
            "args": ["--no-sandbox", "--disable-dev-shm-usage"],
        }
        if EXECUTABLE:
            launch_kwargs["executable_path"] = EXECUTABLE
        browser = pw.chromium.launch(**launch_kwargs)
        browser_version = browser.version
        try:
            for core, mode, language, width, capture_top in CASES:
                palette = (
                    RHINE_PALETTES[mode]
                    if core == "rhine-lab"
                    else {
                        "primaryColor": "#00f0ff",
                        "secondaryColor": "#ff003c",
                        "accentColor": "#7000ff",
                    }
                )
                theme = {"halfmoonCore": core, "mode": mode, **palette, "customCSS": ""}
                height = 800 if width == 320 else 720
                context = browser.new_context(
                    viewport={"width": width, "height": height},
                    reduced_motion="reduce",
                )
                context.add_init_script(
                    f"localStorage.setItem('themeSettings', {json.dumps(json.dumps(theme))});"
                    "localStorage.setItem('fh6-data-out-guide/v1', 'skipped');"
                )
                context.route_web_socket("**/ws/**", lambda ws: None)

                def make_api_handler(lang, tcfg):
                    def handle_api(route, _request):
                        path = route.request.url.split("?", 1)[0].split("://", 1)[-1]
                        path = "/" + path.split("/", 1)[1] if "/" in path else "/"
                        data = {}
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
                        elif path == "/api/settings":
                            data = {
                                "language": lang,
                                "theme": tcfg,
                                "telemetry_port": 8000,
                                "forward_telemetry_enabled": True,
                                "forward_telemetry_host": "127.0.0.1",
                                "forward_telemetry_port": 5300,
                                "tuning_diagnostics_enabled": True,
                                "auto_check_updates": True,
                                "race_recording": True,
                                "dyno_recording": False,
                                "dyno_test_gear": 0,
                                "dyno_filter_slip": True,
                                "dyno_filter_transients": True,
                                "mcp_enabled": True,
                                "mcp_allow_live": False,
                                "units": {
                                    "speed": "kmh",
                                    "weight": "kg",
                                    "temperature": "C",
                                    "tirePressure": "bar",
                                    "boostPressure": "bar",
                                    "springRate": "kgfmm",
                                    "rideHeight": "cm",
                                    "suspensionForce": "kgf",
                                    "power": "hp",
                                    "torque": "nm",
                                },
                            }
                        elif path == "/api/languages":
                            data = [{"code": c, "name": c} for c in DICTS]
                        elif path.startswith("/api/languages/"):
                            code = path.rsplit("/", 1)[-1]
                            data = DICTS.get(code, {})
                        elif path == "/api/diagnostics/telemetry-pipeline":
                            data = {
                                "datagrams_received": 0,
                                "valid_frames": 0,
                                "last_packet_at": None,
                                "errors": [],
                            }
                        elif path == "/api/diagnostics/discord-presence":
                            data = {
                                "configured": True,
                                "state": "waiting_for_telemetry",
                                "lastError": r"IPC pipe busy (\\.\pipe\discord-ipc-0)",
                                "lastTelemetryAt": None,
                                "lastAttemptAt": 1732300000,
                                "connectionAttempts": 3,
                                "updatesSent": 12,
                                "reconnects": 1,
                            }
                        elif path == "/api/settings/storage-overview":
                            data = {
                                "format": "fh6-settings/v2",
                                "schema_version": 2,
                                "data_root": "Application data directory",
                                "total_bytes": 4096,
                                "entries": [
                                    {"relative_path": "settings.json", "bytes": 1024}
                                ],
                                "last_backup": None,
                                "capabilities": {
                                    "settings_export": "not_available",
                                    "settings_restore": "not_available",
                                    "sqlite_migration": "not_planned",
                                },
                            }
                        elif path == "/api/mcp/status":
                            data = {
                                "enabled": True,
                                "allow_live": False,
                                "total_requests_served": 4,
                                "transport": "streamable-http",
                                "mcp_endpoint": "http://127.0.0.1:8001/mcp",
                            }
                        route.fulfill(
                            status=200,
                            content_type="application/json",
                            body=json.dumps(data),
                        )

                    return handle_api

                context.route("**/api/**", make_api_handler(language, theme))
                page = context.new_page()
                page.set_default_timeout(15000)
                errors = []
                page.on("pageerror", lambda err: errors.append(str(err)))

                page.goto(PREVIEW_URL)
                page.locator('button[aria-controls="app-menu-items"]').click()
                page.locator('#app-menu-items [role="menuitem"]').first.click()
                page.locator(
                    ".app-dialog--settings.show [data-settings-surface]"
                ).wait_for()
                page.locator('[data-settings-surface] [role="alert"]').wait_for()
                page.wait_for_timeout(150)

                checks = page.evaluate(
                    """(ids) => {
                      const surface = document.querySelector('[data-settings-surface]');
                      const body = document.querySelector('.app-dialog--settings .offcanvas-body');
                      const describedOk = ids.every((id) => {
                        const ctrl = document.getElementById(id);
                        const descId = ctrl?.getAttribute('aria-describedby');
                        const desc = descId ? document.getElementById(descId) : null;
                        return descId === `${id}-description` && Boolean(desc?.textContent?.trim());
                      });
                      const hasLegacyWarning = Boolean(surface?.querySelector('.text-warning'));
                      const endpointCode = surface?.querySelector('code.text-primary-emphasis.text-break');
                      const legacyEndpointCode = Array.from(surface?.querySelectorAll('code') ?? [])
                        .some((el) => el.classList.contains('text-primary'));
                      return {
                        describedOk,
                        hasLegacyWarning,
                        hasEmphasisEndpoint: Boolean(endpointCode),
                        legacyEndpointCode,
                        docOverflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
                        bodyOverflowX: body ? body.scrollWidth > body.clientWidth + 1 : true,
                      };
                    }""",
                    DESCRIBED_IDS,
                )
                if (
                    not checks["describedOk"]
                    or checks["hasLegacyWarning"]
                    or not checks["hasEmphasisEndpoint"]
                    or checks["legacyEndpointCode"]
                    or checks["docOverflowX"]
                    or checks["bodyOverflowX"]
                    or errors
                ):
                    raise RuntimeError(
                        f"Visual checks failed for {core}-{mode}-{width}: {checks} errors={errors}"
                    )

                files = []
                if capture_top:
                    top_name = f"{core}-{mode}-{language}-{width}-settings-top.png"
                    page.screenshot(path=str(OUT / top_name))
                    files.append(top_name)

                page.evaluate(
                    """() => {
                      const body = document.querySelector('.app-dialog--settings .offcanvas-body');
                      if (body) body.scrollTop = body.scrollHeight;
                    }"""
                )
                page.wait_for_timeout(100)
                bottom_name = f"{core}-{mode}-{language}-{width}-settings-bottom.png"
                page.screenshot(path=str(OUT / bottom_name))
                files.append(bottom_name)

                results.append(
                    {
                        "core": core,
                        "mode": mode,
                        "language": language,
                        "width": width,
                        "height": height,
                        "files": files,
                        "checks": checks,
                        "errors": errors,
                    }
                )
                context.close()
        finally:
            browser.close()

    manifest = {
        "date": "2026-12-03",
        "browser": browser_version,
        "viewport": "1280x720 and 320x800",
        "reducedMotion": "reduce",
        "dpr": 1,
        "source": "frontend/dist via vite preview + mock /api/* settings/discord/storage routes + real lang/*.json dictionaries",
        "cases": results,
    }
    (OUT / "manifest.json").write_text(
        json.dumps(manifest, indent=2) + "\n", encoding="utf-8"
    )
    print(f"Captured {sum(len(r['files']) for r in results)} screenshots successfully")


if __name__ == "__main__":
    main()
