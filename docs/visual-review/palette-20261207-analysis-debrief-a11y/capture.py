import json
import math
import os
from pathlib import Path

from playwright.sync_api import sync_playwright

REPO = Path(__file__).resolve().parents[3]
OUT = Path(__file__).resolve().parent
PREVIEW_URL = os.environ.get("PREVIEW_URL", "http://127.0.0.1:4191/")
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
    ("default", "light", "en-us", 1280),
    ("default", "dark", "zh-tw", 320),
    ("swiss", "light", "zh-tw", 1280),
    ("swiss", "dark", "ja-jp", 1280),
    ("rhine-lab", "light", "ja-jp", 1280),
    ("rhine-lab", "dark", "en-us", 1280),
]


def build_synthetic_points(count: int = 120) -> list[dict]:
    points = []
    for i in range(count):
        angle = (i / max(1, count - 1)) * math.tau
        lap = 1 if i < count - 20 else 2
        susp_fl = 0.96 if i in (40, 80) else 0.68
        slip = [0.6, 0.6, 0.2, 0.2] if i % 4 != 0 else [0.2, 0.2, 0.6, 0.6]
        points.append(
            {
                "time": round(i * 0.5, 2),
                "LapNumber": lap,
                "CurrentLap": 0.1 if i == 0 else round(i * 0.5, 2),
                "LastLap": 50.0 if lap == 2 else 0.0,
                "SpeedMetersPerSecond": round(32 + 12 * math.sin(angle), 2),
                "CurrentEngineRpm": 6200,
                "Gear": 4,
                "AccelInput": 220 if math.sin(angle) >= 0 else 40,
                "BrakeInput": 0 if math.sin(angle) >= 0 else 160,
                "AccelerationX": 5.2,
                "AccelerationZ": 1.1,
                "SuspTravel": [susp_fl, 0.72, 0.65, 0.64],
                "TireSlipAngle": slip,
                "TireSlipRatio": [0.05, 0.05, 0.04, 0.04],
                "TireTemp": [182.0, 186.0, 178.0, 180.0],
                "PositionX": round(200 * math.cos(angle), 2),
                "PositionZ": round(200 * math.sin(angle), 2),
            }
        )
    return points


SYNTHETIC_POINTS = build_synthetic_points()


def translate(lang: str, key: str) -> str:
    return key if lang == "en-us" else DICTS[lang].get(key, key)


def make_api_handler(lang: str, tcfg: dict, points: list[dict]):
    def handle_api(route, _request):
        path = route.request.url.split("?", 1)[0].split("://", 1)[-1]
        path = "/" + path.split("/", 1)[1] if "/" in path else "/"
        data: object = {}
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
                "auto_check_updates": False,
                "companion_enabled": False,
            }
        elif path == "/api/languages":
            data = [{"code": c, "name": c} for c in DICTS]
        elif path.startswith("/api/languages/"):
            data = DICTS.get(path.rsplit("/", 1)[-1], {})
        elif path == "/api/diagnostics/telemetry-pipeline":
            data = {
                "datagrams_received": len(points),
                "valid_frames": len(points),
                "last_packet_at": 1732300000,
                "errors": [],
            }
        elif path == "/api/analysis/status":
            data = {
                "isRecording": False,
                "recordingCount": len(points),
                "manualMode": False,
                "recordingMode": "circuit",
                "armed": False,
                "armedRouteId": None,
                "currentSessionId": "session-demo",
            }
        elif path == "/api/analysis/data":
            data = points
        elif path in (
            "/api/analysis/sessions",
            "/api/analysis/routes",
        ) or path.endswith("/laps"):
            data = []
        elif path.endswith("/metadata") or path.endswith("/debrief"):
            data = None
        route.fulfill(
            status=200,
            content_type="application/json",
            body=json.dumps(data),
        )

    return handle_api


def verify_and_capture(
    browser,
    core: str,
    mode: str,
    language: str,
    width: int,
    points: list[dict],
    filename: str,
    empty_mode: bool = False,
) -> dict:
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
    context.route("**/api/**", make_api_handler(language, theme, points))

    page = context.new_page()
    page.set_default_timeout(15000)
    errors: list[str] = []
    page.on("pageerror", lambda err: errors.append(str(err)))

    page.goto(PREVIEW_URL)
    sessions_btn = page.locator(
        "nav.workspace-tabs--primary button",
        has_text=translate(language, "Sessions"),
    )
    sessions_btn.click()

    if empty_mode:
        page.locator(
            ".analysis-empty-state[role='status'][aria-live='polite']"
        ).wait_for()
        page.wait_for_timeout(150)
        checks = page.evaluate(
            """() => {
              const empty = document.querySelector('.analysis-empty-state');
              return {
                emptyRole: empty?.getAttribute('role') ?? null,
                emptyLive: empty?.getAttribute('aria-live') ?? null,
                docOverflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
              };
            }"""
        )
        if (
            checks["emptyRole"] != "status"
            or checks["emptyLive"] != "polite"
            or checks["docOverflowX"]
            or errors
        ):
            raise RuntimeError(f"Empty checks failed: {checks} errors={errors}")
    else:
        page.locator(".analysis-summary-grid section[aria-labelledby]").nth(
            3
        ).wait_for()
        page.wait_for_timeout(150)
        page.evaluate(
            """() => {
              const grid = document.querySelector('.analysis-summary-grid');
              grid?.scrollIntoView({ block: 'start' });
            }"""
        )
        page.wait_for_timeout(120)
        checks = page.evaluate(
            """(metricLabel) => {
              const grid = document.querySelector('.analysis-summary-grid');
              const cardSections = Array.from(grid?.querySelectorAll('section[aria-labelledby]') ?? []);
              const cardHeadingsOk = cardSections.length === 4 && cardSections.every((sec) => {
                const heading = document.getElementById(sec.getAttribute('aria-labelledby') || '');
                return heading?.getAttribute('role') === 'heading' && heading?.getAttribute('aria-level') === '3';
              });
              const dls = Array.from(grid?.querySelectorAll('dl') ?? []);
              const dts = Array.from(grid?.querySelectorAll('dt') ?? []);
              const dds = Array.from(grid?.querySelectorAll('dd') ?? []);
              const primaryEmphasisCount = grid?.querySelectorAll('dd.text-primary-emphasis').length ?? 0;
              const legacyPrimaryInline = Boolean(grid?.querySelector('[style*="--primary"]'));
              const dangerEmphasis = grid?.querySelector('dd.text-danger-emphasis')?.textContent?.trim() ?? null;
              const legendDots = Array.from(grid?.querySelectorAll('span[aria-hidden="true"]') ?? [])
                .filter((el) => el.style.borderRadius === '50%').length;
              const barFills = Array.from(grid?.querySelectorAll('[aria-hidden="true"] > div') ?? []);
              const noBarTransition = barFills.length === 2 && barFills.every((el) => !el.style.transition);
              const heatmapSection = document.querySelector('.analysis-charts section[aria-labelledby]');
              const heatmapHeading = heatmapSection
                ? document.getElementById(heatmapSection.getAttribute('aria-labelledby') || '')
                : null;
              const metricSelect = document.querySelector('.analysis-charts select');
              const metricLabelEl = metricSelect?.id
                ? document.querySelector(`label[for="${CSS.escape(metricSelect.id)}"]`)
                : null;
              return {
                cardHeadingsOk,
                dlCount: dls.length,
                dtCount: dts.length,
                ddCount: dds.length,
                primaryEmphasisCount,
                legacyPrimaryInline,
                dangerEmphasis,
                legendDots,
                noBarTransition,
                heatmapHeadingOk: heatmapHeading?.getAttribute('role') === 'heading'
                  && heatmapHeading?.getAttribute('aria-level') === '3',
                metricLabelBound: Boolean(metricLabelEl?.textContent?.includes(metricLabel)),
                docOverflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
              };
            }""",
            translate(language, "Analysis Metric"),
        )
        if (
            not checks["cardHeadingsOk"]
            or checks["dlCount"] != 3
            or checks["dtCount"] != 8
            or checks["ddCount"] != 8
            or checks["primaryEmphasisCount"] != 2
            or checks["legacyPrimaryInline"]
            or checks["dangerEmphasis"] != "2"
            or checks["legendDots"] != 2
            or not checks["noBarTransition"]
            or not checks["heatmapHeadingOk"]
            or not checks["metricLabelBound"]
            or checks["docOverflowX"]
            or errors
        ):
            raise RuntimeError(
                f"Visual checks failed for {core}-{mode}-{width}: {checks} errors={errors}"
            )

    page.screenshot(path=str(OUT / filename))
    context.close()
    return {
        "core": core,
        "mode": mode,
        "language": language,
        "width": width,
        "height": height,
        "state": "empty" if empty_mode else "active",
        "file": filename,
        "checks": checks,
        "errors": errors,
    }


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
            for core, mode, language, width in CASES:
                fname = f"{core}-{mode}-{language}-{width}-debrief.png"
                results.append(
                    verify_and_capture(
                        browser, core, mode, language, width, SYNTHETIC_POINTS, fname
                    )
                )
            results.append(
                verify_and_capture(
                    browser,
                    "default",
                    "light",
                    "en-us",
                    1280,
                    [],
                    "default-light-en-us-1280-empty.png",
                    empty_mode=True,
                )
            )
        finally:
            browser.close()

    manifest = {
        "date": "2026-12-07",
        "browser": browser_version,
        "viewport": "1280x720 and 320x800",
        "reducedMotion": "reduce",
        "dpr": 1,
        "source": "frontend/dist via vite preview + synthetic /api/analysis/* telemetry points + real lang/*.json dictionaries",
        "cases": results,
    }
    (OUT / "manifest.json").write_text(
        json.dumps(manifest, indent=2) + "\n", encoding="utf-8"
    )
    print(f"Captured {len(results)} screenshots successfully")


if __name__ == "__main__":
    main()
