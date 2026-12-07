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
PORT = 4194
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
    "IsRaceOn": 1,
    "TimestampMS": 120000,
    "CarOrdinal": 42,
    "CarClass": 3,
    "CarPerformanceIndex": 700,
    "EngineMaxRpm": 7200,
    "EngineIdleRpm": 900,
    "CurrentEngineRpm": 5400,
    "AccelerationX": 0.0,
    "AccelerationY": 0.0,
    "AccelerationZ": 2.4,
    "VelocityX": 0.0,
    "VelocityY": 0.0,
    "VelocityZ": 30.0,
    "Yaw": 0.0,
    "NormalizedSuspensionTravel": [0.45, 0.45, 0.48, 0.48],
    "TireSlipRatio": [0.02, 0.02, 0.05, 0.05],
    "TireSlipAngle": [0.0, 0.0, 0.01, 0.01],
    "SpeedMetersPerSecond": 30.0,
    "PowerWatts": 350000,
    "TorqueNewtons": 465,
    "AccelInput": 255,
    "BrakeInput": 0,
    "ClutchInput": 0,
    "HandBrakeInput": 0,
    "Gear": 3,
}

ENGINE_BATCH_RESPONSE = {
    "state": {
        "carId": "42",
        "status": "collecting",
        "guidance": "collecting",
        "engineMaxRpm": 7200,
        "effectiveRedline": 7050,
        "acceptedMs": 3600,
        "bins": [
            {
                "index": 1,
                "sampleCount": 8,
                "averagePowerWatts": 180000,
                "averageTorqueNewtons": 390,
                "averageRpm": 3200,
                "powerWattsSum": 1440000,
                "torqueNewtonsSum": 3120,
                "rpmSum": 25600,
            },
            {
                "index": 4,
                "sampleCount": 10,
                "averagePowerWatts": 270000,
                "averageTorqueNewtons": 450,
                "averageRpm": 4500,
                "powerWattsSum": 2700000,
                "torqueNewtonsSum": 4500,
                "rpmSum": 45000,
            },
            {
                "index": 8,
                "sampleCount": 12,
                "averagePowerWatts": 386000,
                "averageTorqueNewtons": 465,
                "averageRpm": 6000,
                "powerWattsSum": 4632000,
                "torqueNewtonsSum": 5580,
                "rpmSum": 72000,
            },
        ],
        "powerbandStartRpm": 4400,
        "powerbandEndRpm": 6900,
        "maxObservedNormalizedSlip": 0.42,
        "identity": {"ordinal": 42, "performanceIndex": 700, "carClass": 3},
    },
    "readiness": {
        "ready": False,
        "acceptedMs": 3600,
        "minimumAcceptedMs": 6000,
        "binCount": 5,
        "minimumBins": 8,
        "lowRpmCoverage": True,
        "highRpmCoverage": False,
        "cutoffDetected": False,
        "powerDropoffDetected": False,
        "guidance": "collecting",
    },
    "readySnapshot": None,
}

OBSERVATIONS = [
    {
        "schema": "engine-observation/v1",
        "id": "obs-review",
        "carId": "42",
        "capturedAt": 1765070000000,
        "dependencyKey": '["42","AWD","Turbo",480,550]',
        "source": "measured",
        "data": {
            "carId": "42",
            "status": "ready",
            "guidance": "ready",
            "engineMaxRpm": 7000,
            "acceptedMs": 6400,
            "bins": [],
            "observedPeakPower": {"rpm": 5800, "value": 360000},
            "observedPeakTorque": {"rpm": 4200, "value": 440},
        },
    },
    {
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
    },
]

CASES = [
    {
        "name": "default-light-en-us-1280-measurement.png",
        "core": "default",
        "mode": "light",
        "language": "en-us",
        "width": 1280,
        "height": 720,
        "scenario": "measurement",
    },
    {
        "name": "default-dark-zh-tw-1280-measurement.png",
        "core": "default",
        "mode": "dark",
        "language": "zh-tw",
        "width": 1280,
        "height": 720,
        "scenario": "measurement",
    },
    {
        "name": "swiss-light-ja-jp-1280-measurement.png",
        "core": "swiss",
        "mode": "light",
        "language": "ja-jp",
        "width": 1280,
        "height": 720,
        "scenario": "measurement",
    },
    {
        "name": "swiss-dark-ja-jp-1280-measured-ready.png",
        "core": "swiss",
        "mode": "dark",
        "language": "ja-jp",
        "width": 1280,
        "height": 720,
        "scenario": "measured-ready",
    },
    {
        "name": "rhine-lab-light-zh-tw-1280-measured-ready.png",
        "core": "rhine-lab",
        "mode": "light",
        "language": "zh-tw",
        "width": 1280,
        "height": 720,
        "scenario": "measured-ready",
    },
    {
        "name": "rhine-lab-dark-ja-jp-1280-history-open.png",
        "core": "rhine-lab",
        "mode": "dark",
        "language": "ja-jp",
        "width": 1280,
        "height": 720,
        "scenario": "history-open",
    },
    {
        "name": "default-dark-zh-tw-320-narrow.png",
        "core": "default",
        "mode": "dark",
        "language": "zh-tw",
        "width": 320,
        "height": 800,
        "scenario": "measurement",
    },
    {
        "name": "default-dark-ja-jp-320-narrow.png",
        "core": "default",
        "mode": "dark",
        "language": "ja-jp",
        "width": 320,
        "height": 800,
        "scenario": "history-open",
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
                    context = browser.new_context(
                        viewport={"width": case["width"], "height": case["height"]},
                        reduced_motion="reduce",
                    )
                    context.add_init_script(
                        f"""
                        localStorage.setItem('themeSettings', {json.dumps(json.dumps(theme))});
                        localStorage.setItem('fh6-data-out-guide/v1', 'skipped');
                        localStorage.setItem('tuning-workflow-state', {json.dumps(json.dumps({"schema": "tuning-workflow/v3", "step": 3}))});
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
                                data = OBSERVATIONS
                            elif path == "/api/tuning/engine-archive":
                                data = body if isinstance(body, list) else []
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
                            elif path == "/api/tuning/engine-analysis":
                                data = {
                                    "analysisVersion": "engine-loaded-sweep/v4",
                                    "observationId": "obs-compat",
                                    "status": "ready",
                                    "reason": "ready",
                                    "acceptedMs": 7200,
                                    "peakPower": {"rpm": 6000, "value": 386000},
                                    "peakTorque": {"rpm": 4500, "value": 465},
                                }
                            elif path == "/api/tuning/engine-batch":
                                data = ENGINE_BATCH_RESPONSE
                            elif path == "/api/tuning/workflow":
                                has_evidence = bool(
                                    isinstance(body, dict) and body.get("evidence")
                                )
                                data = {
                                    "schemaVersion": "tuning-workflow-result/v2",
                                    "chassis": None,
                                    "alignment": None,
                                    "gearing": {
                                        "finalDrive": 3.72,
                                        "gears": [3.41, 2.38, 1.79, 1.42, 1.17, 0.99],
                                        "unsupported": False,
                                    }
                                    if has_evidence
                                    else None,
                                    "recommendation": None,
                                    "tireEvidence": None,
                                    "evidenceProvenance": None,
                                    "readiness": {
                                        "mechanical": True,
                                        "engineInputs": True,
                                        "measuredEngine": has_evidence,
                                        "gearingAvailable": has_evidence,
                                    },
                                    "baselinePreview": {
                                        "schemaVersion": "tuning-baseline-preview/v1",
                                        "modelVersion": "fh6-v2",
                                        "goal": body.get("goal", "Road")
                                        if isinstance(body, dict)
                                        else "Road",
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
                        return key if lang == "en-us" else DICTS[lang].get(key, key)

                    page.goto(BASE_URL)
                    page.keyboard.press("Escape")

                    page.get_by_role("button", name=t("Tune"), exact=True).click()
                    step3_heading = page.locator("h3.workspace-section-heading").filter(
                        has_text=t("Engine data & gearing")
                    )
                    step3_heading.wait_for()
                    history_details = page.locator(
                        "details:not(#retired-recommendation-archive)"
                    ).first
                    history_details.locator("summary").first.wait_for(timeout=6000)
                    page.wait_for_timeout(450)

                    if case["scenario"] in ("history-open", "measured-ready"):
                        history_details.locator("summary").first.click()
                        page.wait_for_timeout(150)

                    if case["scenario"] == "measured-ready":
                        checkbox = history_details.locator(
                            "input[type='checkbox']"
                        ).first
                        checkbox.check()
                        page.get_by_role(
                            "button", name=t("Reuse the confirmed engine observation")
                        ).click()
                        page.locator("text=6000 RPM").first.wait_for(timeout=6000)
                        page.wait_for_timeout(200)
                        step3_heading.evaluate(
                            "el => (el.closest('.workspace-section') ?? el).scrollIntoView({block: 'start', inline: 'nearest'})"
                        )
                    elif case["scenario"] == "history-open":
                        history_details.evaluate(
                            "el => el.scrollIntoView({block: 'center', inline: 'nearest'})"
                        )
                    else:
                        step3_heading.evaluate(
                            "el => (el.closest('.workspace-section') ?? el).scrollIntoView({block: 'start', inline: 'nearest'})"
                        )

                    page.wait_for_timeout(150)
                    out_path = OUT_DIR / case["name"]
                    page.screenshot(path=str(out_path))

                    metrics = page.evaluate(
                        """() => {
                          const heading = document.querySelector('h3.workspace-section-heading')?.textContent?.trim() ?? null;
                          const hist = Array.from(document.querySelectorAll('details')).find(el => el.id !== 'retired-recommendation-archive' && el.querySelector('select'));
                          const summary = hist?.querySelector('summary')?.textContent?.trim() ?? null;
                          const selectAriaLabel = hist?.querySelector('select')?.getAttribute('aria-label') ?? null;
                          const optionTexts = Array.from(hist?.querySelectorAll('select option') ?? []).map(o => o.textContent?.trim());
                          const listItems = Array.from(document.querySelectorAll('section ul li')).map(li => li.textContent?.trim());
                          const statusBlocks = Array.from(document.querySelectorAll('[role="status"]')).map(el => el.textContent?.trim()).filter(Boolean);
                          return {
                            innerWidth: window.innerWidth,
                            scrollWidth: document.documentElement.scrollWidth,
                            horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
                            heading,
                            summary,
                            selectAriaLabel,
                            optionTexts,
                            listItems,
                            statusBlocks,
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
            "frontend/src/features/tuning/components/TuningMeasurementStep.tsx",
            "frontend/src/features/tuning/components/EngineObservationHistory.tsx",
            "frontend/src/features/tuning/components/EngineCalculationStatus.tsx",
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
