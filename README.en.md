<h1 align="center">FH6-HorizonTuner</h1>

<p align="center">
  <strong>Telemetry, tuning and custom HUDs for Forza Horizon 6</strong><br>
  See how your car behaves, tune from measured data and build your own racing dashboard.
</p>

<p align="center">
  <a href="https://github.com/eddie772tw/FH6-HorizonTuner/releases/latest"><img src="https://img.shields.io/github/v/release/eddie772tw/FH6-HorizonTuner?label=release" alt="Latest stable release"></a>
  <a href="https://github.com/eddie772tw/FH6-HorizonTuner/actions/workflows/ci.yml"><img src="https://github.com/eddie772tw/FH6-HorizonTuner/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI status on main"></a>
  <a href="https://github.com/eddie772tw/FH6-HorizonTuner/releases"><img src="https://img.shields.io/github/downloads/eddie772tw/FH6-HorizonTuner/total" alt="GitHub Release downloads"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MITNC--1.0-red.svg" alt="MITNC-1.0 license"></a>
  <a href="https://hub.xerj.org/contributors/eddie772tw"><img src="https://hub.xerj.org/contributors/eddie772tw/badge.svg" alt="XERJ Corpus Hub contributor"></a>
</p>

<p align="center">
  <a href="README.md">繁體中文</a> · <strong>English</strong>
</p>

<p align="center">
  <a href="#readme-download">Download</a> ·
  <a href="#readme-screenshots">Preview</a> ·
  <a href="#readme-quick-start">Quick start</a> ·
  <a href="#readme-features">Features</a> ·
  <a href="#readme-documentation">Docs</a> ·
  <a href="#readme-development">Development</a> ·
  <a href="#readme-contributing">Contributing</a>
</p>

FH6-HorizonTuner receives vehicle data through the game's **Data Out UDP telemetry** and brings together live dashboards, a four-step tuning workflow, recording and race analysis. On Windows, customizable transparent HUDs run in separate windows without injecting into the game process.

The desktop interface uses Tauri, React and TypeScript. A Rust backend handles telemetry, storage and tuning calculations.

<a id="readme-screenshots"></a>

## Preview

**Live telemetry** puts driver inputs and the car's response on one dashboard. Follow the throttle and brake traces alongside engine speed, G-force, tire temperatures and suspension travel at all four wheels.

![Live dashboard with gear and pedals at top left, input traces in the middle, and vehicle dynamics, tires and suspension alongside and below](docs/assets/readme/en-us/live.webp)

The dashboard and workspace screenshots show the [web interface on `main`](https://github.com/eddie772tw/FH6-HorizonTuner/commit/be2158d630884e786398cef2e94acc583e1e6df7) with sample telemetry and lap data.

| Four-step tuning | Post-race analysis |
| --- | --- |
| ![First step of a Road tune with the tuning goal, vehicle weight and front weight distribution](docs/assets/readme/en-us/tune.webp) | ![Track map colored by speed beside a comparison of speed and pedal inputs for laps two and one](docs/assets/readme/en-us/sessions.webp) |
| Start with the car and tuning goal. After measuring the engine, inspect the backend-resolved wheel speeds and RPM markers. Peaks do not establish a full usable power band. [Six-speed AEGO gearing chart (historical capture)](docs/frontend/assets/rhine-lab/gearing-rhine-light.png) | The heatmap shows the fast and slow sections of a lap. Overlay a second lap's speed trace to compare the same stretch of track. [Race analysis guide](docs/guides/race-analysis.md) |

| Drag test | Android Companion (Beta) |
| --- | --- |
| ![Speed and RPM traces from a drag run beside the run summary and shift analysis](docs/assets/readme/en-us/drag.webp) | ![Companion driver card in landscape with an RPM bar, steering angle and pedal positions](docs/assets/readme/en-us/companion.webp) |
| Each RPM drop on this run marks an upshift. The shift table shows engine speed on either side of the change. | Switch between driver inputs, traces, dynamics, tires and suspension on a second screen. This is the landscape browser view. [Companion connection guide](companion/README.md) |

### Windows HUD

The main cluster, auxiliary gauges and audio head can run together. These offline previews show the NFSU2 cluster on the left, five auxiliary gauges in the middle, and Pioneer and Panasonic audio heads on the right.

![NFSU2 tachometer and speedometer, five analogue auxiliary gauges, and two audio heads with a spectrum display and twin needles](docs/assets/readme/windows-hud.webp)

Browse the settings and original captures for the [NFSU2 faces](https://github.com/eddie772tw/FH6-HorizonTuner/pull/543), [auxiliary gauges](https://github.com/eddie772tw/FH6-HorizonTuner/pull/540) and [audio heads](https://github.com/eddie772tw/FH6-HorizonTuner/pull/541). The [AP1, LFA, Stack and R34 gallery](docs/releases/v1.7.2.md) shows more cluster styles.

<details>
<summary>Appearance and MCP connection</summary>

| Switch desktop themes | Connect an AI tool |
| --- | --- |
| ![Appearance settings with light and dark modes and core options for Halfmoon, Swiss and Rhine Lab](docs/assets/readme/en-us/appearance.webp) | ![MCP settings showing server status, live telemetry access and the local endpoint (older interface)](docs/assets/readme/en-us/mcp.webp) |
| Preview the type, colors and controls of each design system. [Design systems](docs/frontend/design-systems.md) | Get the local MCP address from the desktop app and choose which telemetry the client can read. [MCP setup guide](docs/guides/mcp-setup-guide.md) |

</details>

<a id="readme-download"></a>

## Download

**v1.8.4 · runtime `11.45.26`**: [Release notes](docs/releases/v1.8.4.md) · [Source tag](https://github.com/eddie772tw/FH6-HorizonTuner/tree/v1.8.4) · [Wiki](https://github.com/eddie772tw/FH6-HorizonTuner/wiki)

This version adds NFS Underground 2, four Toyota clusters and six standalone tachometers, five HUD settings tabs, and independent audio heads and auxiliary gauges. It also fixes R34 MFD rendering, tuning boundaries and Companion USB/ADB lifecycle handling. USB is off by default and requires manual activation and scanning. Tags and downloadable assets are published separately; check the Release page for installers and OTA availability.

**[Get the latest stable release →](https://github.com/eddie772tw/FH6-HorizonTuner/releases/latest)**

| Edition | Use it for | Download |
| --- | --- | --- |
| **Windows Full** · x86_64 | Live telemetry, tuning, recording, race analysis and HUDs | [Installer](https://github.com/eddie772tw/FH6-HorizonTuner/releases/latest/download/FH6-HorizonTuner-Full-Installer.exe) · [Portable](https://github.com/eddie772tw/FH6-HorizonTuner/releases/latest/download/FH6-HorizonTuner-Full-Portable.exe) |
| **Windows Lite** · x86_64 | Live telemetry, HUDs and settings | [Installer](https://github.com/eddie772tw/FH6-HorizonTuner/releases/latest/download/FH6-HorizonTuner-Lite-Installer.exe) · [Portable](https://github.com/eddie772tw/FH6-HorizonTuner/releases/latest/download/FH6-HorizonTuner-Lite-Portable.exe) |
| **Linux Full** · x86_64 | Telemetry from another device on the same LAN, tuning, recording and analysis; excludes HUDs, audio spectrum and system media integration | [AppImage](https://github.com/eddie772tw/FH6-HorizonTuner/releases/latest/download/FH6-HorizonTuner-Full-Linux-x86_64.AppImage) |

- **Windows portable bundle**: [Download Full + Lite ZIP](https://github.com/eddie772tw/FH6-HorizonTuner/releases/latest/download/FH6-HorizonTuner-Portable-Bundle.zip). Extract and run the edition you need; no separate backend download is required.
- **Runtime requirements**: Windows requires WebView2 Runtime. Linux requires compatible GTK/WebKitGTK libraries and an AppImage runtime environment. macOS is currently unsupported. See [platform requirements and limitations](docs/guides/cross-platform-release.md).
- **Android Companion (Beta)**: Android 13+ with Windows Full kept running; enable it in Settings → Developer options to use LAN QR pairing or USB/ADB. Published releases currently have no APK. See the [Companion README](companion/README.md) for builds and acceptance status.

> [!NOTE]
> This page describes `main`. Available features and assets depend on the [release you download](https://github.com/eddie772tw/FH6-HorizonTuner/releases). A successful build does not establish acceptance across every platform or gameplay scenario.

<a id="readme-quick-start"></a>

## Quick start

1. **Launch HorizonTuner**: Choose Full or Lite. Run the portable executable directly, or complete the installer.
2. **Enable Data Out in the game**: Open **Settings → HUD and Gameplay**, enable Data Out and enter the values below.
3. **Check incoming data**: Drive briefly, then check the app's Data Out guide and live telemetry view for incoming packets, speed and RPM updates.

| In-game setting | Game and app on the same Windows PC | Game on another LAN device |
| --- | --- | --- |
| Data Out | `ON` | `ON` |
| Data Out IP Address | `127.0.0.1` | Receiver PC's LAN IP shown in the Data Out guide |
| Data Out Port | `8000` by default | UDP port shown in the guide; default `8000` |

For LAN use, connect both devices to the same network and allow the receiving UDP port through the receiver's firewall. If you changed the port, use the value shown in the guide. **The game sends to the UDP telemetry port, not HTTP/MCP port `8001`.** See [LAN Data Out setup](docs/guides/cross-platform-release.md#遊戲端設定).

Start with the live dashboard, then use Full's tuning workspace to configure the car and collect measurements. Apply tuning recommendations manually in the game.

<a id="readme-features"></a>

## Features

- **Live telemetry**: Follow speed, RPM, power/torque, boost, driver inputs, G-force, four-wheel tire temperatures and suspension travel through live charts.
- **Four-step tuning**: Work through goal and setup, chassis and tires, engine measurement and gearing, then setup verification. Road, Rally, Cross Country, Drift and Drag workflows account for measurement quality and available adjustments.
- **Windows HUD settings**: Main gauge, Telemetry cards, General, Audio Head and Auxiliary Gauges tabs group visibility, size and position by element, with settings editable while hidden. Styles include Classic JDM, S650, GT7, Retro VFD and R34 MFD, alongside controller telemetry cards. Audio Head offers nine decks, independent scaling, four-edge placement and X/Y offset sliders with alignment-dependent limits alongside the main gauge. Auxiliary Gauges adds five selectable faces, horizontal/vertical wrapping and shared telemetry mappings. Both elements retain their original raster faceplates; clarity improvements are deferred to separate PRs. See the [tab extension guide](docs/frontend/hud-settings-workspace.en.md), [Audio Head gallery](docs/hud/audio-head.en.md) and [Auxiliary Gauges guide](docs/hud/auxiliary-gauges.en.md).
- **Recording, analysis and acceleration tests**: Save telemetry in SQLite, compare laps and historical sessions, define Time Trial/Free Roam gates, trim recordings non-destructively and time 0–100 km/h, 0–200 km/h and quarter-mile runs.
- **CLI and AI integration**: The Rust `fh6-agent` CLI provides status, telemetry diagnostics and tuning commands. A localhost MCP server exposes live and historical data, vehicle specifications, solvers and experimental automated tuning. [CLI guide](docs/guides/agent-cli-guide.md) · [MCP setup](docs/guides/mcp-setup-guide.md).
- **Themes, languages and updates**: Halfmoon, Swiss and Rhine Lab design systems; Traditional Chinese, English, Japanese and extensible translations; a diagnostic console and OTA updates with signature verification.

### Models and experimental features

| Feature | Current scope and limitations |
| --- | --- |
| Road/Rally and AEGO | Engineering baselines and qualified measurements inform recommendations; insufficient evidence or infeasible targets block them. See [tuning docs](docs/tuning/README.md), the [chassis baseline](docs/tuning/chassis-engineering-baseline-v1.md) and [Road launch model](docs/tuning/aego-road-launch-v3.md). |
| EV | Single/multi-speed measurement, saved evidence replay and final-drive previews. Optimal shift points, attainable top-speed prediction and some vehicle acceptance work remain pending. [EV model](docs/calibration/ev-foundation.md) · [Evidence lifecycle](docs/tuning/issue-435-ev-completeness.md). |
| CVT | Capability selection, capture and replay contracts exist. Applicable recommendations, final-drive solving and ratio previews are not available. [CVT notes](docs/tuning/cvt-foundation.md). |
| Telemetry analysis | Full includes a race recorder, lap comparison with checkpoints, and full-run review with a selectable time range. [Guide](docs/guides/race-analysis.md). |
| MoTeC export | CSV, i2 XML templates and experimental `.ld`/`.ldx` ZIP export. Native-format compatibility still awaits acceptance in MoTeC i2. [Race analysis guide](docs/guides/race-analysis.md). |
| Android Companion | Native connection, tuning and telemetry pages, landscape single-card paging, rotatable details and selectable main instruments downloaded and cached from the PC-owned catalog. Vehicle parameters and targets can be saved from any PC workspace; physical-device acceptance remains pending. [Implementation boundary](docs/architecture/companion-implementation-boundary.md). |

<a id="readme-documentation"></a>

## Documentation

Use the **[documentation index](docs/README.md)** to find guides, architecture references and historical records. Most detailed guides are currently in Traditional Chinese.

| I want to… | Start here |
| --- | --- |
| Record races, compare laps and export data | [Race analysis](docs/guides/race-analysis.md) · [File exports](docs/guides/file-exports.md) |
| Install custom HUDs or understand their fields | [Custom HUD packages](docs/guides/portable-custom-hud.md) · [R34 MFD](docs/hud/r34-mfd.md) · [Stack ST8100](docs/hud/stack-st8100.md) |
| Connect agents or automation tools | [CLI](docs/guides/agent-cli-guide.md) · [MCP](docs/guides/mcp-setup-guide.md) |
| Study tuning formulas and collect evidence | [Tuning development](docs/tuning/README.md) · [Calibration](docs/calibration/README.md) |
| Develop the UI, themes or backend | [Frontend](frontend/README.md) · [Design systems](docs/frontend/design-systems.md) · [Rust backend](docs/backend-rust/README.md) |
| Build, publish or troubleshoot startup | [Development](docs/guides/development.md) · [Cross-platform releases/OTA](docs/guides/cross-platform-release.md) |
| Find past releases and research | [GitHub Releases](https://github.com/eddie772tw/FH6-HorizonTuner/releases) · [Historical docs](docs/archive/README.md) |

<a id="readme-development"></a>

## Development

The steps below target Windows. Install **Git, Node.js 22, pnpm, Rust stable, MSVC Build Tools, Windows SDK and WebView2**. Match pnpm to the version in the [CI workflow](.github/workflows/ci.yml). For Linux builds, use the [cross-platform guide](docs/guides/cross-platform-release.md).

```powershell
git clone https://github.com/eddie772tw/FH6-HorizonTuner.git
cd FH6-HorizonTuner
.\setup_dev.bat
.\dev_full.bat
# For Lite, use .\dev_lite.bat
```

Run `setup_dev.bat` to prepare dependencies, then launch with `dev_full.bat` or `dev_lite.bat`, one at a time. Vite provides frontend HMR; restart after Rust changes. The product backend, MCP server and CLI do not require Python. Optional maintenance tools use the [Python 3.13/uv environment](.agents/rules/python-uv.md).

### Build and validate

Build Windows Full/Lite portable executables:

```powershell
.\setup_build.bat
.\build_all.bat
```

Outputs are `dist/FH6-HorizonTuner.exe` and `dist/FH6-HorizonTuner_lite.exe`. Installers, OTA signing and publication follow the separate [release workflow](docs/guides/cross-platform-release.md).

Run checks that match your changes:

| Changed area | Local check |
| --- | --- |
| Documentation | `git diff --check` |
| Rust backend/CLI | `cargo test --locked --manifest-path backend-rust/Cargo.toml` |
| Rust formatting | `cargo fmt --manifest-path backend-rust/Cargo.toml -- --check` |
| React/TypeScript | `pnpm -C frontend run test`, `pnpm -C frontend run build` |
| Platforms without HUDs | Also test the backend with `--no-default-features` and follow the cross-platform guide |
| Python maintenance tools | Run the relevant tool tests and Ruff through the [uv workflow](.agents/rules/python-uv.md) |

[CI Pipeline](https://github.com/eddie772tw/FH6-HorizonTuner/actions/workflows/ci.yml) runs automated checks. [Host Diagnostics](https://github.com/eddie772tw/FH6-HorizonTuner/actions/workflows/diagnostics.yml) provides scheduled and manual startup diagnostics. Release candidates also need native desktop smoke tests and applicable game/device acceptance; unit tests and offline images cannot replace them.

<details>
<summary><strong>Project structure and data flow</strong></summary>

```text
FH6 Data Out (UDP) → Rust backend → HTTP / WebSocket → Tauri / React / HUD
                                 → SQLite / MCP / Agent CLI

backend-rust/src/    Telemetry, storage, APIs, MCP and production tuning formulas
frontend/src/        React workspaces, workflow and presentation
frontend/src-tauri/  Desktop windows, backend lifecycle and packaging
hud_overlay/        Windows HUD renderers and assets
companion/          Android native pages and local main-instrument renderer
lang/               Translation dictionaries
docs/               Guides, contracts and calibration records
scripts/            Build, release and maintenance tools
```

Production tuning decisions belong to `backend-rust/src/tuning/`. The frontend owns workflow, drafts and display conversions; historical TypeScript models remain test references. See the [responsibility contract](docs/contracts/tuning_responsibilities.md).

Production AEGO recommendations select independent models by goal: Road launch envelope v3, Rally joint v1, Drift working v1 and Drag joint v1. Rust supplies qualification, driven-wheel geometry, model sources, target errors and limitations. Drift requires an explicit main gear, target RPM and wheel speed. Ratio balance rechecks the original targets and observed hardware bounds and refuses infeasible changes.

On Windows Full, enable **Settings → Developer options** to show the separate **Automated tuning** workspace. Select the target vehicle in the FH6 festival garage, choose a goal and season, and press Start. The experimental controller uses an embedded isolated runtime, native PP-OCRv6 small with ONNX Runtime CPU, a 16:9 Traditional Chinese game interface, keyboard and mouse, and FH6 Data Out. The straight-line test starts in manual third gear with the default E upshift binding. It retries one gear lower when runway length is insufficient or one gear higher when valid acceleration time is insufficient, for up to three attempts. It zooms the map to fast-travel onto the launch road, then checks position, heading and gear through telemetry. The workspace shows observed values, Rust recommendations, the latest screenshot, timed actions, and total elapsed time. After applying a batch, it reopens the game tuning menu to verify the saved values.

The [native OCR build and validation guide](native/auto_tune_ocr/README.md) covers the default engine, separate number and unit recognition, and game-frame regression tests across vehicles. Windows release builds embed the DLLs, official models, dictionary, licenses, and an isolated Python 3.13 controller in the EXE. Users need no Python installation, OCR language pack, or environment variables. Workflow control still uses the Python standard library; the guide describes the Rust migration assessment. Windows OCR remains a development comparison engine. MCP directly exposes start, status/results, screenshot and stop tools without developer options or a separate switch. Before use, the Agent must explain that the feature is experimental and may be less efficient than its native computer-use capability.

New ICE recommendations use `rust/ice-measured-workflow-v4` and reconstruct their explicit model from original evidence after restart. Old v1/v2/v3 saves are read-only archives: their solvers are removed, and archived values cannot be applied or resaved as qualified recommendations. Developer Tuning is removed; the raw telemetry capture tool is available from the regular Step 3. See [archives and removed formulas](docs/tuning/model-retirement.md), the [integration contract](docs/tuning/aego-model-integration-v4.md) and [model isolation boundaries](docs/tuning/aego-model-isolation.md). These are engineering baselines: priors, synthetic contracts and browser captures do not establish in-game A/B results, a qualified Drift working band or launch/finish-speed performance.

</details>

<details>
<summary><strong>Ports, updates and data locations</strong></summary>

| Purpose | Protocol | Default |
| --- | --- | --- |
| Game Data Out | UDP | `8000` |
| Optional raw telemetry forwarding | UDP | `127.0.0.1:5300` |
| REST/WebSocket/MCP | HTTP/WebSocket | localhost `8001` |
| Vite development server | HTTP | `1420` |

Development uses HTTP `8001`. Release builds try `8001`, then fall back to an available dynamic port. Find the actual endpoint in Settings → Developer options → MCP or `logs/web_port.txt` under the data directory. `TELEMETRY_PORT` overrides the UDP port. HTTP and MCP remain localhost-only; Companion uses a separate authenticated pairing endpoint.

Windows installers and portable builds embed the Rust backend. Portable builds prefer writable storage beside the executable, with an AppData fallback for protected directories. Full and Lite installers are independent; their OTA manifests are `latest.json` and `latest-lite.json`. Linux uses `latest-linux.json`. See the [release and data-path contract](docs/guides/cross-platform-release.md).

</details>

<a id="readme-contributing"></a>

## Contributing

Bug reports, documentation improvements, translations and fixes are welcome.

- **Report a problem**: Open an [issue](https://github.com/eddie772tw/FH6-HorizonTuner/issues) with your version, operating system, reproduction steps and relevant diagnostics.
- **Submit changes**: For normal contributions, branch from `main`, use Conventional Commits and describe the purpose, changes and validation in your PR. Read the [project rules](.agents/AGENTS.md) and [testing strategy](.agents/rules/testing-strategy.md) first.
- **Add a translation**: Copy `lang/en-us.json`, translate the new locale file, register its name in `lang/iso639.json` and verify complete keys and language switching.
- **Keep docs current**: Update both READMEs when usage or architecture changes, and place detailed material in the relevant `docs/` guide.

<a id="readme-security"></a>

## Security

Report vulnerabilities privately through GitHub Private Vulnerability Reporting, following [SECURITY.md](SECURITY.md).

<a id="readme-license"></a>

## License and acknowledgements

Licensed under the [MIT + NO CLAUDE License (`MITNC-1.0`)](LICENSE) (from [the-shop/mitnc](https://github.com/the-shop/mitnc), SPDX: `LicenseRef-MITNC-1.0`, a source-available license that excludes Anthropic, PBC and its affiliates). Copyright © 2026 罐頭 (eddie772tw) and contributors. Third-party dependencies retain their own upstream licenses.

**Retroactive Application Notice**: Even though this declaration may not carry retroactive legal effect, this project and its author expressly declare that this license change to the **MIT + NO CLAUDE License (`MITNC-1.0`)** applies retroactively to all prior versions, source code, documentation, and associated assets of this project, to express clear support for **NO CLAUDE**.

Thanks to [Paburrito/forza-horizon-6-custom-hud](https://github.com/Paburrito/forza-horizon-6-custom-hud) for the original Custom HUD design and inspiration. Additional asset and design references are documented in the [reference-project index](docs/reference-projects/README.md) and the individual feature guides.
