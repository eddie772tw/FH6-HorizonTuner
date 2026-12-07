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
    Path("/usr/bin/chromium"),
    Path("/usr/bin/chromium-browser"),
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

EV_GEARBOX_SETUP = {
    "finalDrive": 4.03,
    "gearRatios": [3.15, None],
    "finalDriveAdjustable": True,
    "gearAdjustable": [True, False],
    "allForwardGearsConfirmed": True,
}

CAR_PROFILE = {
    "weight": 2150,
    "weight_distribution": 50,
    "drivetrain": "AWD",
    "induction": "NA",
    "maxHp": 751,
    "maxTorque": 1050,
    "maxHpRpm": 11000,
    "maxTorqueRpm": 4500,
    "aeroEfficiency": 0.5,
    "isElectric": True,
    "evGearbox": EV_GEARBOX_SETUP,
    "dyno_curve": {},
    "adjustability": {
        "gears": 2,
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
    "CarClass": 4,
    "CarPerformanceIndex": 795,
    "EngineMaxRpm": 16500,
    "EngineIdleRpm": 0,
    "CurrentEngineRpm": 6200,
    "AccelerationX": 0.0,
    "AccelerationY": 0.0,
    "AccelerationZ": 3.5,
    "VelocityX": 0.0,
    "VelocityY": 0.0,
    "VelocityZ": 28.0,
    "Yaw": 0.0,
    "NormalizedSuspensionTravel": [0.45, 0.45, 0.48, 0.48],
    "TireSlipRatio": [0.02, 0.02, 0.03, 0.03],
    "TireSlipAngle": [0.0, 0.0, 0.01, 0.01],
    "WheelRotationSpeed": [60.0, 60.0, 60.0, 60.0],
    "SpeedMetersPerSecond": 28.0,
    "PowerWatts": 560000,
    "TorqueNewtons": 820,
    "AccelInput": 255,
    "BrakeInput": 0,
    "ClutchInput": 0,
    "HandBrakeInput": 0,
    "SteerInput": 0,
    "Gear": 1,
}

EV_EVIDENCE_METADATA = {
    "evidenceId": "ev-saved-1",
    "carId": "42",
    "identity": {"ordinal": 42, "performanceIndex": 795, "carClass": 4},
    "setup": {"finalDrive": 4.03, "gearRatios": [3.15, None]},
    "powertrain": None,
}

EV_MEASUREMENT_STATE = {
    "schema": "ev-measurement/v1",
    "carId": "42",
    "status": "collecting",
    "guidance": "collecting",
    "frameCount": 1200,
    "identity": {"ordinal": 42, "performanceIndex": 795, "carClass": 4},
    "gears": [
        {
            "gear": 1,
            "acceptedMs": 4200,
            "positiveSamples": 240,
            "zeroOutputSamples": 2,
            "lowestRpm": 1800,
            "highestRpm": 16200,
            "reportedMaxRpm": 16500,
            "cutoff": {"count": 10, "mean": 16200, "m2": 0},
            "rpmPerKmh": {"count": 100, "mean": 72.0, "m2": 1.0},
            "frontRatio": {"count": 100, "mean": 12.69, "m2": 0.1},
            "rearRatio": {"count": 100, "mean": 12.69, "m2": 0.1},
            "curve": [],
        }
    ],
}

EV_GEARING_RESULT = {
    "model": "ev-foundation/v1",
    "basis": "measured-baseline",
    "finalDrive": 4.03,
    "gears": [3.15, None],
    "adjustability": {"finalDrive": True, "gears": [True, False]},
    "envelopes": [
        {
            "gear": 1,
            "lowestRpm": 1800,
            "highestRpm": 16200,
            "powerBandStartRpm": 4500,
            "powerBandEndRpm": 12500,
            "peakPowerKw": 560.0,
            "boundRpm": 16200,
            "boundKind": "observed-cut",
            "baselineRpmPerKmh": 72.0,
            "boundSpeedKmh": 225.0,
        }
    ],
}

CASES = [
    {
        "name": "default-light-en-us-1280-setup.png",
        "core": "default",
        "mode": "light",
        "language": "en-us",
        "width": 1280,
        "height": 720,
        "scenario": "setup",
    },
    {
        "name": "default-dark-zh-tw-1280-setup.png",
        "core": "default",
        "mode": "dark",
        "language": "zh-tw",
        "width": 1280,
        "height": 720,
        "scenario": "setup",
    },
    {
        "name": "swiss-light-ja-jp-1280-setup.png",
        "core": "swiss",
        "mode": "light",
        "language": "ja-jp",
        "width": 1280,
        "height": 720,
        "scenario": "setup",
    },
    {
        "name": "swiss-dark-ja-jp-1280-result.png",
        "core": "swiss",
        "mode": "dark",
        "language": "ja-jp",
        "width": 1280,
        "height": 720,
        "scenario": "result",
    },
    {
        "name": "rhine-lab-light-zh-tw-1280-result.png",
        "core": "rhine-lab",
        "mode": "light",
        "language": "zh-tw",
        "width": 1280,
        "height": 720,
        "scenario": "result",
    },
    {
        "name": "rhine-lab-dark-ja-jp-1280-evidence.png",
        "core": "rhine-lab",
        "mode": "dark",
        "language": "ja-jp",
        "width": 1280,
        "height": 720,
        "scenario": "evidence",
    },
    {
        "name": "default-dark-zh-tw-320-narrow.png",
        "core": "default",
        "mode": "dark",
        "language": "zh-tw",
        "width": 320,
        "height": 800,
        "scenario": "setup",
    },
    {
        "name": "default-dark-ja-jp-320-narrow.png",
        "core": "default",
        "mode": "dark",
        "language": "ja-jp",
        "width": 320,
        "height": 800,
        "scenario": "result",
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
                                    "ev_experimental_enabled": True,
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
                                data = {"42": "2020 Porsche Taycan Turbo S"}
                            elif path == "/api/cars/with_params":
                                data = [
                                    {"id": "42", "name": "2020 Porsche Taycan Turbo S"}
                                ]
                            elif path.startswith("/api/car_params/"):
                                data = body if req.method == "POST" else CAR_PROFILE
                            elif path == "/api/tuning/profile":
                                data = body
                            elif path == "/api/tuning/ev-profile":
                                data = {"ready": True}
                            elif path == "/api/tuning/ev-evidence":
                                data = [EV_EVIDENCE_METADATA]
                            elif path == "/api/tuning/ev-evidence/ev-saved-1":
                                data = {"metadata": EV_EVIDENCE_METADATA}
                            elif path == "/api/tuning/ev-selection":
                                data = {
                                    "evidenceId": "ev-saved-1",
                                    "state": EV_MEASUREMENT_STATE,
                                    "readyGears": [1],
                                    "diagnostics": [],
                                    "capture": {
                                        "frames": [LIVE_TELEMETRY_FRAME] * 5,
                                        "powertrain": None,
                                        "recording": {"source": "decoded-websocket"},
                                    },
                                }
                            elif path == "/api/tuning/ev-preview":
                                data = {
                                    "evidenceStatus": "unverified-preview",
                                    "result": EV_GEARING_RESULT,
                                }
                            elif path == "/api/tuning/ev-gearing":
                                data = EV_GEARING_RESULT
                            elif path == "/api/tuning/workflow":
                                data = {
                                    "schemaVersion": "tuning-workflow-result/v3",
                                    "chassis": None,
                                    "alignment": None,
                                    "gearing": None,
                                    "recommendation": None,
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
                    ev_section = page.locator(
                        f'section[aria-label="{t("EV measurement & gearing")}"]'
                    )
                    ev_section.wait_for(timeout=8000)
                    page.wait_for_timeout(300)

                    if case["scenario"] in ("evidence", "result"):
                        evidence_select = page.locator("#ev-evidence-select")
                        evidence_select.select_option("ev-saved-1")
                        confirm_cb = ev_section.locator(
                            'section[aria-label] input[type="checkbox"]'
                        ).first
                        confirm_cb.wait_for(timeout=6000)
                        confirm_cb.check()
                        if case["scenario"] == "result":
                            page.get_by_role(
                                "button", name=t("Use confirmed EV evidence")
                            ).click()
                            calc_btn = page.get_by_role(
                                "button", name=t("Calculate EV model")
                            )
                            calc_btn.wait_for(timeout=6000)
                            page.wait_for_timeout(200)
                            calc_btn.click()
                            page.locator("text=225.0 km/h").first.wait_for(timeout=6000)
                            page.locator("text=225.0 km/h").first.evaluate(
                                "el => el.closest('.glass-panel')?.scrollIntoView({block: 'center', inline: 'nearest'})"
                            )
                        else:
                            ev_section.locator("#ev-evidence-select").evaluate(
                                "el => el.closest('section')?.scrollIntoView({block: 'center', inline: 'nearest'})"
                            )
                    else:
                        ev_section.locator("fieldset").first.evaluate(
                            "el => el.scrollIntoView({block: 'start', inline: 'nearest'})"
                        )

                    page.wait_for_timeout(200)
                    out_path = OUT_DIR / case["name"]
                    page.screenshot(path=str(out_path))

                    metrics = page.evaluate(
                        """() => {
                          const heading = document.querySelector('h3.workspace-section-heading')?.textContent?.trim() ?? null;
                          const gearLabels = Array.from(document.querySelectorAll('fieldset label.form-label, fieldset label.form-check-label')).map(l => l.textContent?.trim());
                          const optionTexts = Array.from(document.querySelectorAll('#ev-evidence-select option')).map(o => o.textContent?.trim());
                          const statusBlocks = Array.from(document.querySelectorAll('[role="status"]')).map(el => el.textContent?.trim()).filter(Boolean);
                          return {
                            innerWidth: window.innerWidth,
                            scrollWidth: document.documentElement.scrollWidth,
                            horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
                            heading,
                            gearLabels,
                            optionTexts,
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
            "frontend/src/features/tuning/components/EvGearboxSetup.tsx",
            "frontend/src/features/tuning/components/EvPowertrainStep.tsx",
            "frontend/src/features/tuning/components/EvEvidencePanel.tsx",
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
