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
BASE_URL = f"http://127.0.0.1:{PORT}/"

CHROMIUM_CANDIDATES = [
    Path("/usr/bin/google-chrome"),
    Path("/opt/google/chrome/chrome"),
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

COMPAT_DEP_KEY = '["42","RWD","NA",520,600]'

CAR_PROFILE = {
    "weight": 1350,
    "weight_distribution": 54,
    "drivetrain": "RWD",
    "induction": "NA",
    "maxHp": 520,
    "maxTorque": 600,
    "maxHpRpm": 6000,
    "maxTorqueRpm": 4500,
    "aeroEfficiency": 0.5,
    "isElectric": False,
    "tuningTarget": {"goal": "Rally", "season": "Summer"},
    "dyno_curve": {},
    "adjustability": {
        "gears": 6,
        "gearbox": "Full",
        "suspension": "Race",
        "arb": "Adjustable",
        "aero": "Fixed",
        "brakes": "Adjustable",
        "diff": "Adjustable",
    },
}

LIVE_TELEMETRY_FRAME = {
    "IsRaceOn": 0,
    "TimestampMS": 120000,
    "CarOrdinal": 42,
    "CarClass": 3,
    "CarPerformanceIndex": 700,
    "EngineMaxRpm": 7200,
    "EngineIdleRpm": 900,
    "CurrentEngineRpm": 0,
    "SpeedMetersPerSecond": 0.0,
}

OBSERVATION = {
    "schema": "engine-observation/v1",
    "id": "obs-compat",
    "carId": "42",
    "capturedAt": 1765076400000,
    "dependencyKey": COMPAT_DEP_KEY,
    "source": "measured",
    "data": {
        "carId": "42",
        "status": "ready",
        "guidance": "ready",
        "engineMaxRpm": 7200,
        "acceptedMs": 7200,
        "bins": [],
        "observedPeakPower": {"rpm": 6000, "value": 386000},
        "observedPeakTorque": {"rpm": 4500, "value": 465},
        "identity": {"ordinal": 42, "performanceIndex": 700, "carClass": 3},
    },
}

RECOMMENDATION = {
    "formulaVersion": "rust/ice-measured-workflow-v4",
    "inputSnapshot": {"carId": "42", "goal": "Rally", "gearingModelVersion": "fh6-v4"},
    "fields": {
        "pressure.front": {"value": 28.5, "unit": "psi"},
        "pressure.rear": {"value": 27.5, "unit": "psi"},
        "spring.front": {"value": 82.4, "unit": "kgf/mm"},
        "spring.rear": {"value": 74.1, "unit": "kgf/mm"},
        "arb.front": {"value": 24.5, "unit": "slider"},
        "arb.rear": {"value": 21.0, "unit": "slider"},
        "camber.front": {"value": -1.4, "unit": "deg"},
        "toe.front": {"value": 0.0, "unit": "deg"},
        "caster.front": {"value": 5.5, "unit": "deg"},
        "diff.rear.acceleration": {"value": 65, "unit": "%"},
        "gearing.finalDrive": {"value": 3.9, "unit": "ratio"},
        "gearing.gear1": {"value": 3.15, "unit": "ratio"},
    },
}

COMPAT_HISTORY = [
    {
        "id": "compat-rally-1",
        "discipline": "Rally",
        "createdAt": 1765076400,
        "recommendation": RECOMMENDATION,
    }
]

CASES = [
    {
        "name": "default-light-en-us-1280-step4.png",
        "core": "default",
        "mode": "light",
        "language": "en-us",
        "width": 1280,
        "height": 720,
        "scenario": "step4-snapshots",
    },
    {
        "name": "default-dark-zh-tw-1280-step4.png",
        "core": "default",
        "mode": "dark",
        "language": "zh-tw",
        "width": 1280,
        "height": 720,
        "scenario": "step4-snapshots",
    },
    {
        "name": "swiss-light-ja-jp-1280-step4.png",
        "core": "swiss",
        "mode": "light",
        "language": "ja-jp",
        "width": 1280,
        "height": 720,
        "scenario": "step4-snapshots",
    },
    {
        "name": "swiss-dark-ja-jp-1280-nav-guide.png",
        "core": "swiss",
        "mode": "dark",
        "language": "ja-jp",
        "width": 1280,
        "height": 720,
        "scenario": "nav-guide",
    },
    {
        "name": "rhine-lab-light-zh-tw-1280-legacy.png",
        "core": "rhine-lab",
        "mode": "light",
        "language": "zh-tw",
        "width": 1280,
        "height": 720,
        "scenario": "step3-legacy",
    },
    {
        "name": "rhine-lab-dark-ja-jp-1280-step4.png",
        "core": "rhine-lab",
        "mode": "dark",
        "language": "ja-jp",
        "width": 1280,
        "height": 720,
        "scenario": "step4-snapshots",
    },
    {
        "name": "default-dark-zh-tw-320-narrow.png",
        "core": "default",
        "mode": "dark",
        "language": "zh-tw",
        "width": 320,
        "height": 800,
        "scenario": "step4-snapshots",
    },
    {
        "name": "default-dark-ja-jp-320-narrow.png",
        "core": "default",
        "mode": "dark",
        "language": "ja-jp",
        "width": 320,
        "height": 800,
        "scenario": "step4-snapshots",
    },
]


def wait_for_server(url: str, timeout: float = 20.0) -> None:
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with opener.open(url, timeout=1.5) as resp:
                if resp.status == 200:
                    return
        except Exception:
            time.sleep(0.2)
    raise RuntimeError(f"Vite dev server did not start within {timeout}s at {url}")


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
    return {"halfmoonCore": core, "mode": mode, **pal, "customCSS": ""}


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
                "args": [
                    "--no-sandbox",
                    "--disable-dev-shm-usage",
                    "--proxy-bypass-list=127.0.0.1,localhost",
                ],
            }
            if EXECUTABLE:
                launch_kwargs["executable_path"] = EXECUTABLE
            browser = p.chromium.launch(**launch_kwargs)
            try:
                for case in CASES:
                    lang = case["language"]
                    theme = make_theme(case["core"], case["mode"])
                    step_num = 3
                    context = browser.new_context(
                        viewport={"width": case["width"], "height": case["height"]},
                        reduced_motion="reduce",
                    )
                    context.add_init_script(
                        f"""
                        localStorage.setItem('themeSettings', {json.dumps(json.dumps(theme))});
                        localStorage.setItem('fh6-data-out-guide/v1', 'skipped');
                        localStorage.setItem('tuning-workflow-state', {json.dumps(json.dumps({"schema": "tuning-workflow/v3", "step": step_num, "goal": "Rally"}))});
                        """
                    )

                    def handle_ws(ws):
                        ws.send(json.dumps(LIVE_TELEMETRY_FRAME))

                    context.route_web_socket("**/ws/**", handle_ws)

                    def make_api_handler(language: str):
                        def handle_api(route):
                            req = route.request
                            path = urlparse(req.url).path
                            body_text = req.post_data or ""
                            body = (
                                json.loads(body_text)
                                if body_text.startswith(("{", "["))
                                else {}
                            )

                            if path == "/api/runtime":
                                data = {
                                    "platform": "windows",
                                    "capabilities": {
                                        "hudOverlay": True,
                                        "audioSpectrum": True,
                                        "systemMedia": True,
                                        "localMotecLaunch": True,
                                    },
                                    "telemetry": {
                                        "port": 8000,
                                        "listenAddresses": ["127.0.0.1"],
                                        "error": None,
                                    },
                                }
                            elif path == "/api/settings":
                                data = {
                                    "language": language,
                                    "theme": theme,
                                    "auto_check_updates": False,
                                }
                            elif path == "/api/languages":
                                data = LANGUAGES_PAYLOAD
                            elif path.startswith("/api/languages/"):
                                code = path.rsplit("/", 1)[-1]
                                data = DICTS.get(code, {})
                            elif path == "/api/overlay/config":
                                data = {
                                    "enabled": False,
                                    "hudStyle": "simple",
                                    "selectedMonitorIndex": 0,
                                }
                            elif path == "/api/cars/database":
                                data = {"42": "2020 Nissan GT-R NISMO"}
                            elif path == "/api/cars/with_params":
                                data = [{"id": "42", "name": "2020 Nissan GT-R NISMO"}]
                            elif path.startswith("/api/car_params/"):
                                data = body if req.method == "POST" else CAR_PROFILE
                            elif path == "/api/tuning/profile":
                                data = body
                            elif path == "/api/road/engine-observations":
                                data = [OBSERVATION]
                            elif path == "/api/tuning/engine-archive":
                                data = body if isinstance(body, list) else [OBSERVATION]
                            elif (
                                path
                                == "/api/road/engine-observations/obs-compat/capture"
                            ):
                                data = {
                                    "schemaVersion": "tuning-capture/v1",
                                    "metadata": {"carId": "42"},
                                    "samples": [],
                                    "references": {
                                        "engineObservationId": "obs-compat",
                                        "dependencyKey": COMPAT_DEP_KEY,
                                    },
                                }
                            elif path == "/api/road/compatibility":
                                data = COMPAT_HISTORY
                            elif path == "/api/tunings":
                                data = {"tunings": ["42-rally-legacy"]}
                            elif path == "/api/tunings/42/rally-legacy":
                                data = {
                                    "carId": "42",
                                    "discipline": "Rally",
                                    "springFront": 78,
                                }
                            elif path == "/api/tuning/engine-analysis":
                                data = {
                                    "analysisVersion": "engine-loaded-sweep/v4",
                                    "observationId": "obs-compat",
                                    "status": "ready",
                                    "reason": "ready",
                                    "engineMaxRpm": 7200,
                                    "acceptedMs": 7200,
                                    "peakPower": {"rpm": 6000, "value": 386000},
                                    "peakTorque": {"rpm": 4500, "value": 465},
                                }
                            elif path == "/api/tuning/engine-batch":
                                data = {
                                    "state": {
                                        "carId": "42",
                                        "status": "ready",
                                        "guidance": "ready",
                                        "engineMaxRpm": 7200,
                                        "effectiveRedline": 7050,
                                        "acceptedMs": 7200,
                                        "bins": [],
                                        "powerbandStartRpm": 4400,
                                        "powerbandEndRpm": 6900,
                                        "maxObservedNormalizedSlip": 0.42,
                                        "identity": {
                                            "ordinal": 42,
                                            "performanceIndex": 700,
                                            "carClass": 3,
                                        },
                                    },
                                    "readiness": {
                                        "ready": True,
                                        "acceptedMs": 7200,
                                        "minimumAcceptedMs": 6000,
                                        "binCount": 8,
                                        "minimumBins": 8,
                                        "lowRpmCoverage": True,
                                        "highRpmCoverage": True,
                                        "cutoffDetected": False,
                                        "powerDropoffDetected": False,
                                        "guidance": "ready",
                                    },
                                    "readySnapshot": OBSERVATION["data"],
                                }
                            elif path == "/api/tuning/workflow":
                                data = {
                                    "schemaVersion": "tuning-workflow-result/v2",
                                    "chassis": None,
                                    "alignment": None,
                                    "gearing": {
                                        "finalDrive": 3.9,
                                        "gears": [3.15, 2.25, 1.72, 1.38, 1.14, 0.96],
                                        "unsupported": False,
                                    },
                                    "recommendation": RECOMMENDATION,
                                    "tireEvidence": None,
                                    "evidenceProvenance": None,
                                    "readiness": {
                                        "mechanical": True,
                                        "engineInputs": True,
                                        "measuredEngine": True,
                                        "gearingAvailable": True,
                                    },
                                    "baselinePreview": {
                                        "schemaVersion": "tuning-baseline-preview/v1",
                                        "modelVersion": "fh6-v2",
                                        "goal": "Rally",
                                        "stiffness": "neutral",
                                        "balance": "neutral",
                                        "missingInputs": [],
                                        "canApply": True,
                                        "affectedFields": [],
                                        "fields": [],
                                    },
                                }
                            elif path == "/api/companion/status":
                                data = {
                                    "enabled": False,
                                    "active_connections": 0,
                                    "port": 5300,
                                }
                            else:
                                data = []

                            route.fulfill(
                                status=200,
                                content_type="application/json",
                                body=json.dumps(data),
                            )

                        return handle_api

                    context.route("**/api/**", make_api_handler(lang))
                    page = context.new_page()
                    page.set_default_timeout(15000)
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

                    def t(key: str) -> str:
                        return DICTS[lang].get(key, key)

                    try:
                        page.goto(BASE_URL)
                        page.keyboard.press("Escape")
                        page.get_by_role("button", name=t("Tune"), exact=True).click()
                        page.locator("nav.tuning-workflow__steps").wait_for()
                        page.wait_for_timeout(400)
                    except Exception:
                        print("DIAG errors:", errors)
                        print("DIAG url:", page.url)
                        print("DIAG body:", page.inner_text("body")[:1000])
                        raise

                    if case["scenario"] == "step4-snapshots":
                        step4_tab = page.locator(
                            "nav.tuning-workflow__steps button"
                        ).nth(3)
                        step4_tab.wait_for()
                        for _ in range(20):
                            if not step4_tab.is_disabled():
                                break
                            page.wait_for_timeout(150)
                        step4_tab.click()
                        heading = page.locator("h3.workspace-section-heading").filter(
                            has_text=t("Setup verification")
                        )
                        heading.wait_for()
                        snap_details = page.locator("details summary").filter(
                            has_text=t("Saved compatibility snapshots")
                        )
                        snap_details.click()
                        page.wait_for_timeout(200)
                        heading.evaluate(
                            "el => (el.closest('.workspace-section') ?? el).scrollIntoView({block: 'start', inline: 'nearest'})"
                        )
                    elif case["scenario"] == "step3-legacy":
                        legacy_summary = page.locator("details summary").filter(
                            has_text=t("Legacy saved setups")
                        )
                        legacy_summary.wait_for()
                        legacy_summary.click()
                        page.wait_for_timeout(200)
                        legacy_summary.evaluate(
                            "el => el.closest('details').scrollIntoView({block: 'center', inline: 'nearest'})"
                        )
                    else:
                        page.get_by_role(
                            "button", name=t("Confirm setup and record a run")
                        ).wait_for()

                    page.wait_for_timeout(150)
                    out_path = OUT_DIR / case["name"]
                    page.screenshot(path=str(out_path))

                    metrics = page.evaluate(
                        """() => {
                          const tabs = Array.from(document.querySelectorAll('nav.tuning-workflow__steps button')).map(b => b.textContent?.trim());
                          const navLabel = document.querySelector('nav.tuning-workflow__steps')?.getAttribute('aria-label') ?? null;
                          const heading = document.querySelector('section.workspace-section h3.workspace-section-heading')?.textContent?.trim() ?? null;
                          const tableRows = Array.from(document.querySelectorAll('section.workspace-section table tbody tr')).map(tr => tr.textContent?.trim());
                          const detailsSelects = Array.from(document.querySelectorAll('details select'));
                          const legacySummary = detailsSelects.length ? detailsSelects[detailsSelects.length - 1]?.closest('details')?.querySelector('summary')?.textContent?.trim() ?? null : null;
                          return {
                            innerWidth: window.innerWidth,
                            scrollWidth: document.documentElement.scrollWidth,
                            horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
                            navLabel,
                            tabs,
                            heading,
                            tableRowCount: tableRows.length,
                            firstRows: tableRows.slice(0, 4),
                            legacySummary,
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
        "captureDate": "2026-12-07",
        "components": [
            "frontend/src/features/tuning/components/SetupVerificationStep.tsx",
            "frontend/src/features/tuning/components/LegacyTuningHistory.tsx",
            "frontend/src/features/tuning/components/WorkflowGuide.tsx",
            "frontend/src/features/tuning/TuningView.tsx",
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
