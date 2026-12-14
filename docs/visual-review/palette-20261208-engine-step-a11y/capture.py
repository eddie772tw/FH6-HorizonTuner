import json
import os
import subprocess
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

REPO = Path(__file__).resolve().parents[3]
OUT = Path(__file__).resolve().parent
PREVIEW_PORT = int(os.environ.get("PREVIEW_PORT", "4193"))
PREVIEW_URL = os.environ.get("PREVIEW_URL", f"http://127.0.0.1:{PREVIEW_PORT}/")

CHROME_CANDIDATES = [
    os.environ.get("FH6_CHROMIUM", ""),
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
]
EXECUTABLE = next((p for p in CHROME_CANDIDATES if p and Path(p).exists()), None)

DICTS = {
    lang: json.loads((REPO / "lang" / f"{lang}.json").read_text(encoding="utf-8"))
    for lang in ("en-us", "zh-tw", "ja-jp")
}

PALETTES = {
    "default": {
        "light": {
            "primaryColor": "#00f0ff",
            "secondaryColor": "#ff003c",
            "accentColor": "#7000ff",
        },
        "dark": {
            "primaryColor": "#00f0ff",
            "secondaryColor": "#ff003c",
            "accentColor": "#7000ff",
        },
    },
    "swiss": {
        "light": {
            "primaryColor": "#e30613",
            "secondaryColor": "#f59e0b",
            "accentColor": "#2563eb",
        },
        "dark": {
            "primaryColor": "#e30613",
            "secondaryColor": "#f59e0b",
            "accentColor": "#2563eb",
        },
    },
    "rhine-lab": {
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

DEMO_PROFILE = {
    "weight": 1350,
    "weight_distribution": 54,
    "drivetrain": "AWD",
    "induction": "NA",
    "maxHp": 520,
    "maxTorque": 600,
    "maxHpRpm": 7200,
    "maxTorqueRpm": 4800,
    "aeroEfficiency": 0.5,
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

DEMO_OBSERVATIONS = [
    {
        "schema": "engine-observation/v1",
        "id": "obs-demo-42",
        "carId": "42",
        "capturedAt": 1765076400000,
        "dependencyKey": '["42","AWD","NA",520,600]',
        "source": "measured",
        "data": {
            "carId": "42",
            "status": "ready",
            "guidance": "ready",
            "engineMaxRpm": 7400,
            "acceptedMs": 6200,
            "bins": [],
            "observedPeakPower": {"rpm": 7100, "value": 388000},
            "observedPeakTorque": {"rpm": 4900, "value": 595},
        },
    }
]


def translate(lang: str, key: str) -> str:
    return key if lang == "en-us" else DICTS[lang].get(key, key)


def make_api_handler(lang: str, tcfg: dict):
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
        elif path == "/api/cars/database":
            data = {"42": "2020 Nissan GT-R NISMO"}
        elif path == "/api/cars/with_params":
            data = [{"id": "42", "name": "2020 Nissan GT-R NISMO"}]
        elif path.startswith("/api/car_params/"):
            data = DEMO_PROFILE
        elif path == "/api/tuning/profile":
            data = DEMO_PROFILE
        elif path == "/api/road/engine-observations":
            data = DEMO_OBSERVATIONS
        elif path == "/api/tuning/engine-archive":
            data = json.loads(route.request.post_data or "[]")
        elif path == "/api/road/archives":
            data = []
        elif path == "/api/tunings":
            data = {"tunings": []}
        elif path == "/api/tuning/workflow":
            data = {
                "schemaVersion": "tuning-workflow-result/v2",
                "chassis": None,
                "alignment": None,
                "gearing": None,
                "recommendation": None,
                "tireEvidence": None,
                "evidenceProvenance": None,
                "readiness": {
                    "mechanical": True,
                    "engineInputs": True,
                    "measuredEngine": False,
                    "gearingAvailable": False,
                },
                "baselinePreview": {
                    "schemaVersion": "tuning-baseline-preview/v1",
                    "modelVersion": "fh6-v2",
                    "goal": "Road",
                    "stiffness": "neutral",
                    "balance": "neutral",
                    "missingInputs": [],
                    "canApply": True,
                    "affectedFields": [],
                    "fields": [],
                },
            }
        else:
            data = []
        route.fulfill(
            status=200,
            content_type="application/json",
            body=json.dumps(data),
        )

    return handle_api


def verify_and_capture(
    browser, core: str, mode: str, language: str, width: int
) -> dict:
    palette = PALETTES[core][mode]
    theme = {"halfmoonCore": core, "mode": mode, **palette, "customCSS": ""}
    height = 800 if width == 320 else 720
    context = browser.new_context(
        viewport={"width": width, "height": height},
        reduced_motion="reduce",
    )
    wf_state = json.dumps({"schema": "tuning-workflow/v3", "step": 3})
    context.add_init_script(
        f"localStorage.setItem('themeSettings', {json.dumps(json.dumps(theme))});"
        "localStorage.setItem('fh6-data-out-guide/v1', 'skipped');"
        f"localStorage.setItem('tuning-workflow-state', {json.dumps(wf_state)});"
    )
    context.route_web_socket("**/ws/**", lambda ws: None)
    context.route("**/api/**", make_api_handler(language, theme))

    page = context.new_page()
    page.set_default_timeout(15000)
    errors: list[str] = []
    page.on("pageerror", lambda err: errors.append(str(err)))

    page.goto(PREVIEW_URL)
    tune_btn = page.locator(
        "nav.workspace-tabs--primary button",
        has_text=translate(language, "Tune"),
    )
    tune_btn.click()

    select_el = page.locator("#tune-saved-vehicle")
    select_el.wait_for()
    page.wait_for_timeout(150)
    select_el.select_option("42")

    step3_tab = page.locator(
        "nav.tuning-workflow__steps button",
        has_text=translate(language, "Engine data & gearing"),
    )
    step3_tab.click()

    heading_text = translate(language, "Prepare engine data for gearing")
    page.locator("section[aria-labelledby] h3", has_text=heading_text).wait_for()

    obs_summary = page.locator(
        "details summary",
        has_text=translate(language, "Saved engine observations ({count})").replace(
            "{count}", "1"
        ),
    )
    obs_summary.click()
    data_summary = page.locator(
        "details summary",
        has_text=translate(language, "Observation data"),
    )
    data_summary.click()
    page.wait_for_timeout(150)

    checks = page.evaluate(
        """({ headingText, saveText, exportText, reuseText, obsDataText }) => {
          const headings = Array.from(document.querySelectorAll('section[aria-labelledby] h3'));
          const measureHeading = headings.find(h => h.textContent?.trim() === headingText);
          const measureSection = measureHeading?.closest('section[aria-labelledby]');
          const labelledOk = Boolean(
            measureHeading && measureSection &&
            measureSection.getAttribute('aria-labelledby') === measureHeading.id
          );
          const buttons = Array.from(document.querySelectorAll('button'));
          const saveBtn = buttons.find(b => b.textContent?.trim() === saveText);
          const exportBtn = buttons.find(b => b.textContent?.trim() === exportText);
          const reuseBtn = buttons.find(b => b.textContent?.trim() === reuseText);
          const describedText = (btn) => {
            const id = btn?.getAttribute('aria-describedby');
            return id ? document.getElementById(id)?.textContent?.trim() || null : null;
          };
          const checkbox = document.querySelector('input[type="checkbox"].form-check-input');
          const pre = document.querySelector(`pre[role="region"][aria-label="${CSS.escape(obsDataText)}"]`);
          return {
            labelledOk,
            saveDisabledTitle: saveBtn?.parentElement?.getAttribute('title') || null,
            saveDescribedBy: saveBtn?.getAttribute('aria-describedby') || null,
            saveDescribedByText: describedText(saveBtn),
            exportDisabledTitle: exportBtn?.parentElement?.getAttribute('title') || null,
            exportDescribedByText: describedText(exportBtn),
            reuseDisabledTitle: reuseBtn?.parentElement?.getAttribute('title') || null,
            reuseDescribedByText: describedText(reuseBtn),
            hasFormCheckInput: Boolean(checkbox),
            preTabIndex: pre?.getAttribute('tabindex') || null,
            docOverflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
          };
        }""",
        {
            "headingText": heading_text,
            "saveText": translate(language, "Save engine data & calculate"),
            "exportText": translate(language, "Export collected frames"),
            "reuseText": translate(language, "Reuse the confirmed engine observation"),
            "obsDataText": translate(language, "Observation data"),
        },
    )

    if (
        not checks["labelledOk"]
        or not checks["saveDisabledTitle"]
        or not checks["saveDescribedBy"]
        or checks["saveDescribedByText"] != checks["saveDisabledTitle"]
        or not checks["exportDisabledTitle"]
        or checks["exportDescribedByText"] != checks["exportDisabledTitle"]
        or not checks["reuseDisabledTitle"]
        or checks["reuseDescribedByText"] != checks["reuseDisabledTitle"]
        or not checks["hasFormCheckInput"]
        or checks["preTabIndex"] != "0"
        or checks["docOverflowX"]
        or errors
    ):
        raise RuntimeError(f"Checks failed for {core}-{mode}: {checks} errors={errors}")

    page.evaluate(
        """({ headingText }) => {
          const headings = Array.from(document.querySelectorAll('section[aria-labelledby] h3'));
          const measureHeading = headings.find(h => h.textContent?.trim() === headingText);
          const measureSection = measureHeading?.closest('section[aria-labelledby]') || measureHeading;
          const wf = document.querySelector('.tuning-workflow');
          if (measureSection && wf) {
            const top = measureSection.getBoundingClientRect().top - wf.getBoundingClientRect().top + wf.scrollTop - 12;
            wf.scrollTop = Math.max(0, top);
          }
        }""",
        {"headingText": heading_text},
    )
    page.wait_for_timeout(120)
    filename = f"{core}-{mode}-{language}-{width}-step3.png"
    page.screenshot(path=str(OUT / filename), full_page=True)

    page.evaluate(
        """({ obsCountText }) => {
          const summary = Array.from(document.querySelectorAll('details summary')).find(
            el => el.textContent?.includes(obsCountText)
          );
          const details = summary?.closest('details');
          const wf = document.querySelector('.tuning-workflow');
          if (details && wf) {
            const top = details.getBoundingClientRect().top - wf.getBoundingClientRect().top + wf.scrollTop - 12;
            wf.scrollTop = Math.max(0, top);
          }
        }""",
        {
            "obsCountText": translate(language, "Saved engine observations ({count})")
            .split("{count}", 1)[0]
            .strip()
        },
    )
    page.wait_for_timeout(120)
    history_filename = f"{core}-{mode}-{language}-{width}-history.png"
    page.screenshot(path=str(OUT / history_filename), full_page=True)
    context.close()
    return {
        "file": filename,
        "historyFile": history_filename,
        "core": core,
        "mode": mode,
        "language": language,
        "viewport": f"{width}x{height}",
        "checks": checks,
    }


def capture_state_variants(browser) -> list[dict]:
    palette = PALETTES["default"]["light"]
    theme = {"halfmoonCore": "default", "mode": "light", **palette, "customCSS": ""}
    context = browser.new_context(
        viewport={"width": 1280, "height": 720},
        reduced_motion="reduce",
    )
    wf_state = json.dumps({"schema": "tuning-workflow/v3", "step": 3})
    context.add_init_script(
        f"localStorage.setItem('themeSettings', {json.dumps(json.dumps(theme))});"
        "localStorage.setItem('fh6-data-out-guide/v1', 'skipped');"
        f"localStorage.setItem('tuning-workflow-state', {json.dumps(wf_state)});"
    )
    context.route_web_socket("**/ws/**", lambda ws: None)

    incompat_obs = {
        **DEMO_OBSERVATIONS[0],
        "id": "obs-demo-incompat",
        "dependencyKey": '["42","RWD","NA",400,500]',
    }
    pending_routes = []
    base_handler = make_api_handler("en-us", theme)

    def state_api(route, request):
        path = route.request.url.split("?", 1)[0].split("://", 1)[-1]
        path = "/" + path.split("/", 1)[1] if "/" in path else "/"
        if path == "/api/road/engine-observations":
            route.fulfill(
                status=200,
                content_type="application/json",
                body=json.dumps([DEMO_OBSERVATIONS[0], incompat_obs]),
            )
            return
        if path.endswith("/capture"):
            pending_routes.append(route)
            return
        base_handler(route, request)

    context.route("**/api/**", state_api)
    page = context.new_page()
    page.set_default_timeout(15000)
    page.goto(PREVIEW_URL)
    page.locator("nav.workspace-tabs--primary button", has_text="Tune").click()
    select_el = page.locator("#tune-saved-vehicle")
    select_el.wait_for()
    page.wait_for_timeout(150)
    select_el.select_option("42")
    page.locator(
        "nav.tuning-workflow__steps button", has_text="Engine data & gearing"
    ).click()
    page.locator(
        "section[aria-labelledby] h3", has_text="Prepare engine data for gearing"
    ).wait_for()
    page.locator("details summary", has_text="Saved engine observations (2)").click()
    page.wait_for_timeout(150)
    page.evaluate(
        """() => {
          const details = Array.from(document.querySelectorAll('details summary')).find(
            el => el.textContent?.includes('Saved engine observations')
          )?.closest('details');
          const wf = document.querySelector('.tuning-workflow');
          if (details && wf) {
            const top = details.getBoundingClientRect().top - wf.getBoundingClientRect().top + wf.scrollTop - 12;
            wf.scrollTop = Math.max(0, top);
          }
        }"""
    )
    page.wait_for_timeout(120)
    incompat_file = "default-light-en-us-1280-incompatible.png"
    page.screenshot(path=str(OUT / incompat_file), full_page=True)

    page.locator("button", has_text="Export recorded frames").click()
    page.locator("button[aria-busy='true'] .spinner-border").wait_for()
    spinner_file = "default-light-en-us-1280-saving-spinner.png"
    page.screenshot(path=str(OUT / spinner_file), full_page=True)
    for route in pending_routes:
        route.abort()
    context.close()
    return [
        {"file": incompat_file, "state": "incompatible-review-only"},
        {"file": spinner_file, "state": "saving-spinner-aria-busy"},
    ]


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    proc = subprocess.Popen(
        [
            "node",
            str(REPO / "frontend/node_modules/vite/bin/vite.js"),
            "preview",
            "--host",
            "127.0.0.1",
            "--port",
            str(PREVIEW_PORT),
            "--strictPort",
        ],
        cwd=str(REPO / "frontend"),
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    time.sleep(2.0)
    try:
        with sync_playwright() as p:
            launch_kwargs = {
                "headless": True,
                "args": ["--no-sandbox", "--disable-dev-shm-usage"],
            }
            if EXECUTABLE:
                launch_kwargs["executable_path"] = EXECUTABLE
            browser = p.chromium.launch(**launch_kwargs)
            try:
                manifest = [
                    verify_and_capture(browser, core, mode, lang, width)
                    for core, mode, lang, width in CASES
                ]
                manifest.extend(capture_state_variants(browser))
            finally:
                browser.close()
        (OUT / "manifest.json").write_text(
            json.dumps(manifest, indent=2, ensure_ascii=False) + "\n",
            encoding="utf-8",
        )
        print(f"Captured {len(manifest)} visual review screenshots.")
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()


if __name__ == "__main__":
    sys.exit(main())
