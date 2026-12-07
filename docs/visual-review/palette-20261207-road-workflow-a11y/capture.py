import json
import os
from pathlib import Path

from playwright.sync_api import sync_playwright

REPO = Path(__file__).resolve().parents[3]
OUT = Path(__file__).resolve().parent
PREVIEW_URL = os.environ.get("PREVIEW_URL", "http://127.0.0.1:4193/")
LOCAL_APPDATA = os.environ.get("LOCALAPPDATA", "")

CHROME_CANDIDATES = [
    os.environ.get("FH6_CHROMIUM", ""),
    os.path.join(LOCAL_APPDATA, "ms-playwright/chromium-1234/chrome-win64/chrome.exe"),
    os.path.join(LOCAL_APPDATA, "ms-playwright/chromium-1223/chrome-win64/chrome.exe"),
    "/usr/bin/chromium",
    "/usr/bin/google-chrome",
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
    ("default", "light", "en-us", 1280, "prepare"),
    ("default", "dark", "zh-tw", 320, "prepare"),
    ("swiss", "light", "zh-tw", 1280, "drive"),
    ("swiss", "dark", "ja-jp", 1280, "prepare"),
    ("rhine-lab", "light", "ja-jp", 1280, "prepare"),
    ("rhine-lab", "dark", "en-us", 1280, "drive"),
]

DEMO_IDENTITY = {"ordinal": 42, "performanceIndex": 800, "drivetrain": 1}
DEMO_WORKFLOW = {
    "id": "wf-demo",
    "workflowId": "wf-demo",
    "createdAt": 1733500000,
    "schema": "road-workflow/v1",
    "kind": "workflow",
    "identity": DEMO_IDENTITY,
    "identitySource": "live",
    "carName": "Porsche 911 GT3 RS",
    "configuration": "Road baseline",
    "event": {
        "name": "Horizon Mexico Circuit",
        "format": "circuit",
        "driverAssists": "ABS only",
        "conditions": "Dry",
    },
}
DEMO_SETUP = {
    "id": "setup-demo",
    "workflowId": "wf-demo",
    "createdAt": 1733500001,
    "schema": "road-workflow/v1",
    "kind": "setup",
    "label": "Baseline A",
    "confirmationScope": "confirmed",
    "source": "calculated",
    "baselineSetupId": None,
    "fields": {
        "spring.front": {"value": 124.5, "unit": "kgf/mm", "source": "calculated"},
        "spring.rear": {"value": 118.0, "unit": "kgf/mm", "source": "calculated"},
    },
}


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
            data = {}
        elif path == "/api/cars/with_params":
            data = [{"id": "42", "name": "Porsche 911 GT3 RS"}]
        elif path.startswith("/api/car_params/"):
            data = {
                "weight": 1450,
                "weight_distribution": 40,
                "drivetrain": "RWD",
                "induction": "NA",
                "maxHp": 520,
                "maxTorque": 470,
                "dyno_curve": {},
            }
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
            }
        elif path == "/api/road/live":
            data = {
                "identity": DEMO_IDENTITY,
                "fresh": True,
                "source": "udp",
                "activeRun": None,
                "sampleCount": 12,
                "state": "ready",
                "error": None,
            }
        elif path == "/api/road/workflows":
            data = [DEMO_WORKFLOW]
        elif path == "/api/road/workflows/wf-demo":
            data = [DEMO_WORKFLOW, DEMO_SETUP]
        elif path in (
            "/api/road/engine-observations",
            "/api/road/archives",
            "/api/road/compatibility",
        ):
            data = []
        route.fulfill(
            status=200, content_type="application/json", body=json.dumps(data)
        )

    return handle_api


def verify_and_capture(
    browser, core: str, mode: str, language: str, width: int, view_step: str
) -> dict:
    if core == "rhine-lab":
        palette = RHINE_PALETTES[mode]
    elif core.startswith("swiss"):
        palette = {
            "primaryColor": "#e30613",
            "secondaryColor": "#f59e0b",
            "accentColor": "#2563eb",
        }
    else:
        palette = {
            "primaryColor": "#00f0ff",
            "secondaryColor": "#ff003c",
            "accentColor": "#7000ff",
        }
    theme = {"halfmoonCore": core, "mode": mode, **palette, "customCSS": ""}
    height = 800 if width == 320 else 720
    context = browser.new_context(
        viewport={"width": width, "height": height}, reduced_motion="reduce"
    )
    context.add_init_script(
        f"localStorage.setItem('themeSettings', {json.dumps(json.dumps(theme))});"
        "localStorage.setItem('fh6-data-out-guide/v1', 'skipped');"
        "localStorage.setItem('fh6-road-selected-workflow/v1', '');"
    )
    context.route_web_socket("**/ws/**", lambda ws: None)
    context.route("**/api/**", make_api_handler(language, theme))

    page = context.new_page()
    page.set_default_timeout(15000)
    errors: list[str] = []
    page.on("pageerror", lambda err: errors.append(str(err)))

    page.goto(PREVIEW_URL)
    page.locator(
        "nav.workspace-tabs--primary button", has_text=translate(language, "Tune")
    ).click()
    page.locator("button", has_text=translate(language, "Review saved runs")).click()
    page.locator(
        "h1", has_text=translate(language, "Road comparison assistant")
    ).wait_for()

    if view_step == "drive":
        page.locator(
            f"select[aria-label='{translate(language, 'Saved Road workflow')}']"
        ).select_option("wf-demo")
        steps_sel = f"nav[aria-label='{translate(language, 'Road workflow steps')}']"
        drive_btn = page.locator(f"{steps_sel} button").nth(1)
        drive_btn.wait_for()
        page.wait_for_function(
            "(sel) => !document.querySelectorAll(sel)[1]?.disabled",
            arg=f"{steps_sel} button",
        )
        drive_btn.click()
        drive_heading = page.locator(
            "h2", has_text=translate(language, "Drive one Road event")
        )
        drive_heading.wait_for()
        page.evaluate(
            "(label) => { const el = Array.from(document.querySelectorAll('h2')).find(h => h.textContent?.includes(label))?.closest('section'); el?.scrollIntoView({ block: 'end' }); }",
            translate(language, "Drive one Road event"),
        )
        page.wait_for_timeout(150)
    else:
        page.locator(
            f"select[aria-label='{translate(language, 'Saved Road workflow')}']"
        ).select_option("")
        steps_sel = f"nav[aria-label='{translate(language, 'Road workflow steps')}']"
        page.locator(f"{steps_sel} button").first.click()
        prepare_heading = page.locator(
            "h2", has_text=translate(language, "Improve the current Road setup")
        )
        prepare_heading.wait_for()
        page.evaluate(
            "(label) => { const el = Array.from(document.querySelectorAll('h2')).find(h => h.textContent?.includes(label))?.closest('section'); el?.scrollIntoView({ block: 'end' }); }",
            translate(language, "Improve the current Road setup"),
        )
        page.wait_for_timeout(150)

    checks = page.evaluate(
        """({ step, stepsLabel, startLabel, driveHeading }) => {
          const steps = Array.from(document.querySelectorAll(`nav[aria-label="${stepsLabel}"] button`));
          const allButtonsTyped = steps.length === 3 && steps.every(b => b.type === 'button');
          const docOverflowX = document.documentElement.scrollWidth > window.innerWidth + 1;
          if (step === 'drive') {
            const driveSection = Array.from(document.querySelectorAll('section[aria-labelledby]'))
              .find(s => document.getElementById(s.getAttribute('aria-labelledby') || '')?.textContent?.includes(driveHeading));
            const checks = Array.from(driveSection?.querySelectorAll('.form-check input.form-check-input') ?? []);
            const startBtn = Array.from(driveSection?.querySelectorAll('button') ?? []).find(b => b.textContent?.includes(startLabel));
            return {
              allButtonsTyped,
              formCheckCount: checks.length,
              startDescribed: Boolean(startBtn?.getAttribute('aria-describedby')),
              startPointerEvents: startBtn?.style.pointerEvents ?? null,
              docOverflowX,
            };
          }
          const lockedOk = steps.slice(1).every(b => b.disabled && b.style.pointerEvents === 'none' && Boolean(b.getAttribute('aria-describedby')));
          const submitBtn = document.querySelector('button[type="submit"]');
          return {
            allButtonsTyped,
            lockedOk,
            requiredAttr: document.querySelector('input[required]')?.getAttribute('aria-required') ?? null,
            submitDescribed: Boolean(submitBtn?.getAttribute('aria-describedby')),
            submitIdleNoSpinner: submitBtn?.getAttribute('aria-busy') === 'false' && !submitBtn?.querySelector('.spinner-border'),
            docOverflowX,
          };
        }""",
        {
            "step": view_step,
            "stepsLabel": translate(language, "Road workflow steps"),
            "startLabel": translate(language, "Start Road recording"),
            "driveHeading": translate(language, "Drive one Road event"),
        },
    )
    if (
        not checks["allButtonsTyped"]
        or checks["docOverflowX"]
        or (
            view_step == "prepare"
            and (
                not checks["lockedOk"]
                or checks["requiredAttr"] != "true"
                or not checks["submitDescribed"]
                or not checks["submitIdleNoSpinner"]
            )
        )
        or (
            view_step == "drive"
            and (
                checks["formCheckCount"] != 2
                or not checks["startDescribed"]
                or checks["startPointerEvents"] != "none"
            )
        )
        or errors
    ):
        raise RuntimeError(
            f"Visual checks failed for {core}-{mode}-{width}-{view_step}: {checks} errors={errors}"
        )

    fname = f"{core}-{mode}-{language}-{width}-{view_step}.png"
    page.screenshot(path=str(OUT / fname))
    context.close()
    return {
        "core": core,
        "mode": mode,
        "language": language,
        "width": width,
        "height": height,
        "step": view_step,
        "file": fname,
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
            for core, mode, language, width, view_step in CASES:
                results.append(
                    verify_and_capture(browser, core, mode, language, width, view_step)
                )
        finally:
            browser.close()

    manifest = {
        "date": "2026-12-07",
        "browser": browser_version,
        "viewport": "1280x720 and 320x800",
        "reducedMotion": "reduce",
        "dpr": 1,
        "source": "frontend/dist via vite preview + synthetic /api/road/* & /api/tuning/* fixtures + real lang/*.json dictionaries",
        "cases": results,
    }
    (OUT / "manifest.json").write_text(
        json.dumps(manifest, indent=2) + "\n", encoding="utf-8"
    )
    print(f"Captured {len(results)} screenshots successfully")


if __name__ == "__main__":
    main()
