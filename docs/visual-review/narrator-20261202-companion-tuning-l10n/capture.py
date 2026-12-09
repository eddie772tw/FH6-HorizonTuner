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
PORT = 4192
BASE_URL = f"http://127.0.0.1:{PORT}/companion/"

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
        "name": "default-light-en-us-1280-tuning.png",
        "core": "default",
        "mode": "light",
        "language": "en-us",
        "width": 1280,
        "height": 720,
        "scenario": "results-and-measurement",
        "scrollTo": "#companion-gearing",
    },
    {
        "name": "default-dark-zh-tw-1280-tuning.png",
        "core": "default",
        "mode": "dark",
        "language": "zh-tw",
        "width": 1280,
        "height": 720,
        "scenario": "results-and-measurement",
        "scrollTo": "#companion-chassis",
    },
    {
        "name": "swiss-light-ja-jp-1280-tuning.png",
        "core": "swiss",
        "mode": "light",
        "language": "ja-jp",
        "width": 1280,
        "height": 720,
        "scenario": "results-and-measurement",
        "scrollTo": "#companion-chassis",
    },
    {
        "name": "swiss-dark-ja-jp-1280-validation.png",
        "core": "swiss",
        "mode": "dark",
        "language": "ja-jp",
        "width": 1280,
        "height": 720,
        "scenario": "draft-validation",
        "scrollTo": "#companion-setup",
    },
    {
        "name": "rhine-lab-light-zh-tw-1280-gearing-pending.png",
        "core": "rhine-lab",
        "mode": "light",
        "language": "zh-tw",
        "width": 1280,
        "height": 720,
        "scenario": "gearing-pending",
        "scrollTo": "#companion-engine",
    },
    {
        "name": "rhine-lab-dark-ja-jp-1280-tuning.png",
        "core": "rhine-lab",
        "mode": "dark",
        "language": "ja-jp",
        "width": 1280,
        "height": 720,
        "scenario": "results-and-measurement",
        "scrollTo": "#companion-gearing",
    },
    {
        "name": "default-dark-zh-tw-390-mobile.png",
        "core": "default",
        "mode": "dark",
        "language": "zh-tw",
        "width": 390,
        "height": 844,
        "scenario": "results-and-measurement",
        "scrollTo": "#companion-engine",
    },
    {
        "name": "default-dark-ja-jp-320-narrow.png",
        "core": "default",
        "mode": "dark",
        "language": "ja-jp",
        "width": 320,
        "height": 800,
        "scenario": "results-and-measurement",
        "scrollTo": "#companion-alignment",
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


def make_visual_theme(core: str, mode: str) -> dict:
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
        "schemaVersion": 1,
        "mode": mode,
        "halfmoonCore": core,
        **pal,
    }


def make_companion_state(scenario: str, visual_theme: dict) -> dict:
    gearing_ready = scenario == "results-and-measurement"
    return {
        "hostOnline": True,
        "revision": 7,
        "commands": [],
        "visualTheme": visual_theme,
        "snapshot": {
            "carId": "fh6-gt3-rs",
            "carName": "2023 Porsche 911 GT3 RS (Fixture)",
            "profileKey": "synthetic-companion-l10n",
            "profile": {
                "weight": 1450,
                "weight_distribution": 41,
                "drivetrain": "RWD",
                "induction": "NA",
                "frontTireWidth": 275,
                "rearTireWidth": 335,
                "frontTireAspect": 35,
                "rearTireAspect": 30,
                "frontTireRim": 20,
                "rearTireRim": 21,
                "maxHp": 518,
                "maxTorque": 465,
                "maxHpRpm": 8500,
                "maxTorqueRpm": 6300,
            },
            "workflow": {"step": 3, "goal": "Road", "season": "Summer"},
            "results": {
                "chassis": {
                    "arb": {"front": 24.5, "rear": 29.0},
                    "springs": {
                        "front": 124.6,
                        "rear": 152.2,
                        "heightF": 11.4,
                        "heightR": 12.1,
                    },
                    "damping": {
                        "reboundF": 10.4,
                        "reboundR": 12.6,
                        "bumpF": 6.2,
                        "bumpR": 7.5,
                    },
                    "diff": {
                        "accelF": 0,
                        "decelF": 0,
                        "accelR": 48,
                        "decelR": 18,
                        "centerRear": 100,
                    },
                },
                "alignment": {
                    "pcF": 29.5,
                    "pcR": 29.0,
                    "targetPhot": 33.2,
                    "seasonBias": 0.0,
                    "camber": {"front": -1.8, "rear": -1.2},
                    "toe": {"front": "0.0", "rear": "-0.1"},
                    "caster": 6.0,
                    "hwF": 0,
                    "hwR": 0,
                },
                "gearing": (
                    {"finalDrive": 3.72, "gears": [3.41, 2.38, 1.79, 1.42, 1.17, 0.99]}
                    if gearing_ready
                    else None
                ),
                "gearingView": (
                    {
                        "tireRadiusM": 0.34,
                        "drivenTireAxle": "rear",
                        "referenceRpm": 8500,
                        "maxRpm": 9000,
                        "effectiveRedline": 8900,
                        "powerPeakRpm": 8500,
                        "torquePeakRpm": 6300,
                        "speedSemantics": "pure-rolling-wheel-speed-at-peak-power-rpm",
                    }
                    if gearing_ready
                    else None
                ),
            },
            "engine": {
                "phase": "collecting",
                "sampleCount": 48,
                "state": {
                    "carId": "fh6-gt3-rs",
                    "status": "collecting",
                    "guidance": "input-not-wide-open",
                    "acceptedMs": 1400,
                    "bins": [
                        {
                            "index": 1,
                            "sampleCount": 12,
                            "averagePowerWatts": 386272,
                            "averageTorqueNewtons": 465,
                            "averageRpm": 8500,
                            "powerWattsSum": 4635264,
                            "torqueNewtonsSum": 5580,
                            "rpmSum": 102000,
                        }
                    ],
                    "observedPeakPower": {"value": 386272, "rpm": 8500},
                    "observedPeakTorque": {"value": 465, "rpm": 6300},
                },
            },
            "readiness": {
                "mechanical": True,
                "engineInputs": True,
                "measuredEngine": gearing_ready,
                "gearingAvailable": gearing_ready,
            },
            "calculationStatus": "ready",
        },
    }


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
                    visual_theme = make_visual_theme(case["core"], case["mode"])
                    lang = case["language"]
                    state_payload = make_companion_state(case["scenario"], visual_theme)
                    context = browser.new_context(
                        viewport={"width": case["width"], "height": case["height"]},
                        reduced_motion="reduce",
                    )
                    context.add_init_script(
                        f"""
                        localStorage.setItem('companionVisualTheme/v1', {json.dumps(json.dumps(visual_theme))});
                        """
                    )

                    def make_api_handler(language, workflow_state):
                        def handle_api(route):
                            path = urlparse(route.request.url).path
                            if path == "/api/languages":
                                data = LANGUAGES_PAYLOAD
                            elif path.startswith("/api/languages/"):
                                code = path.rsplit("/", 1)[-1]
                                data = DICTS.get(code, {})
                            elif path == "/api/companion/preferences":
                                data = {"language": language}
                            elif path == "/api/companion/workflow":
                                data = workflow_state
                            else:
                                data = {}
                            route.fulfill(
                                status=200,
                                content_type="application/json",
                                body=json.dumps(data),
                            )

                        return handle_api

                    context.route("**/api/**", make_api_handler(lang, state_payload))
                    # origin/main (#737) removed CarParamsProvider from Companion AppProviders while
                    # TelemetryView still calls useCarParams(). Stub only CompanionTelemetry so the
                    # unmodified CompanionApp shell can mount and switch to the Tuning tab under test.
                    context.route(
                        "**/src/features/companion/CompanionTelemetry.tsx*",
                        lambda route: route.fulfill(
                            status=200,
                            content_type="application/javascript",
                            body="export default function CompanionTelemetry() { return null; }\n",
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
                    page.wait_for_selector(".companion-tabs button", timeout=12000)
                    page.wait_for_timeout(200)

                    # Switch to Tuning tab (2nd tab)
                    page.locator(".companion-tabs button").nth(1).click()
                    page.wait_for_selector("#companion-chassis", timeout=6000)
                    page.wait_for_timeout(250)

                    if case["scenario"] == "draft-validation":
                        summary = page.locator(".companion-profile-details summary")
                        summary.click()
                        body = page.locator(".companion-profile-body")
                        body.wait_for(state="visible", timeout=5000)
                        selects = body.locator("select")
                        selects.nth(1).select_option("TwinTurbo")
                        weight_input = body.locator("input").first
                        weight_input.fill("")
                        body.locator("button.btn-primary").click()
                        page.wait_for_selector('[role="alert"]', timeout=5000)
                        page.wait_for_timeout(120)

                    if case.get("scrollTo"):
                        page.locator(case["scrollTo"]).scroll_into_view_if_needed()
                        page.wait_for_timeout(120)

                    out_path = OUT_DIR / case["name"]
                    page.screenshot(path=str(out_path))

                    metrics = page.evaluate(
                        """() => {
                          const content = document.querySelector('.companion-content');
                          const alignmentTitle = document.querySelector('#companion-alignment h3')?.textContent?.trim() ?? null;
                          const engineStats = Array.from(document.querySelectorAll('#companion-engine .companion-stat-grid > div')).map(el => el.textContent?.trim());
                          const alertText = document.querySelector('[role="alert"]')?.textContent?.trim() ?? null;
                          const gearingText = document.querySelector('#companion-gearing')?.textContent?.trim() ?? null;
                          return {
                            innerWidth: window.innerWidth,
                            docScrollWidth: document.documentElement.scrollWidth,
                            contentClientWidth: content?.clientWidth ?? null,
                            contentScrollWidth: content?.scrollWidth ?? null,
                            horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 1 || (content ? content.scrollWidth > content.clientWidth + 1 : false),
                            alignmentTitle,
                            engineStats,
                            alertText,
                            gearingText,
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
        "captureDate": "2026-12-02",
        "components": [
            "frontend/src/features/companion/CompanionTuning.tsx",
            "frontend/src/features/companion/CompanionMeasurement.tsx",
            "frontend/src/features/companion/CompanionResults.tsx",
        ],
        "mockedBackend": True,
        "companionTelemetryStubbed": True,
        "companionTelemetryStubReason": "origin/main (#737) omits CarParamsProvider in Companion AppProviders while TelemetryView unconditionally calls useCarParams(); stubbed only initial CompanionTelemetry tab so real CompanionApp + Tuning tab render without modifying out-of-scope files.",
        "cases": manifest_cases,
    }
    (OUT_DIR / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(json.dumps(manifest, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
