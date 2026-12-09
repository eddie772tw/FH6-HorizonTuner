<!-- Raw Jules work log. Promote only after local verification; see .jules/README.md. -->

## 2024-03-24 - Accessible Custom Toggles & Modals
**Learning:** In the `Dashboard.tsx`, the custom toggle for metric/imperial units relied solely on a `<label>` with an `onClick` event, making it inaccessible to keyboard users and screen readers. In `DiagnosticConsole.tsx`, the close button used an icon without an aria-label.
**Action:** Back custom toggles with a visually hidden (`.sr-only`) native `<input type="checkbox">`; bind `checked` and `onChange` to the input. Add `aria-label` to icon-only buttons and global `:focus-visible` styles.

## 2024-07-24 - Missing ARIA Labels on Dynamic Icon Buttons
**Learning:** Dynamically generated UI lists with icon-only actions often lack screen-reader context when labels are not added during iteration.
**Action:** Add an explicit, action-specific `aria-label` to every dynamically generated icon-only button.

## 2026-07-24 - ARIA Current for Navigation Tabs
**Learning:** Visually styled active navigation tabs do not automatically convey the current location to assistive technologies.
**Action:** Add `aria-current="page"` or the appropriate equivalent to the active tab or navigation item.

## 2024-08-01 - Expand Clickable Hit Areas for Settings Rows
**Learning:** Wrapping settings rows that contain checkboxes in `<label>` elements improves keyboard and pointer usability.
**Action:** Wrap checkbox settings rows in `<label>` elements and use `cursor: pointer` to make the complete row clickable.

## 2026-08-03 - Tooltips on Disabled Buttons
**Learning:** A disabled visual state alone may not explain why an action is unavailable or how to resolve it.
**Action:** Add a `title` or tooltip explaining the disabled reason and recovery path.

## 2024-08-03 - Tooltips on Disabled Button Wrappers
**Learning:** Native disabled buttons can swallow pointer events, preventing a tooltip attached directly to the button from appearing.
**Action:** Put the disabled button in an inline-block wrapper, attach the tooltip to the wrapper, and disable pointer events on the button when necessary.
## 2024-08-04 - Tooltips on Disabled Buttons with inline-block wrappers
**Learning:** Adding `title` attributes directly to a `<button>` element is ineffective when the button is disabled, because native disabled buttons swallow pointer events. Furthermore, if a `<span>` wrapper is used but left as `display: inline`, the wrapper's hit area may not correctly cover the disabled button, causing the tooltip to only trigger around the edges or fail completely in flexbox layouts.
**Action:** When adding tooltips to disabled buttons, wrap the button in a `<span title="...">` that explicitly includes `display: 'inline-block'` and `cursor: 'not-allowed'`. The `<button>` itself must have `pointerEvents: 'none'` applied conditionally when disabled so hover events propagate to the wrapper.

## 2024-05-19 - Tooltips on Disabled Buttons in React
**Learning:** In standard HTML/React, native `<button disabled>` elements swallow mouse events, preventing CSS `:hover` states and parent wrappers (like `<span>` with `title` attributes) from receiving the events needed to display tooltips.
**Action:** Always wrap disabled buttons that need tooltips in a `<span>` with `title` and conditionally apply `display: inline-block` and `cursor: not-allowed` to the wrapper, and `pointerEvents: 'none'` to the button itself. This allows the wrapper to catch the event while still showing the disabled cursor.

## 2026-09-01 - Accessible Async Button Spinners
**Learning:** Text-based loading states like `...` in buttons are often skipped or misinterpreted by screen readers, creating an inaccessible async experience. Replacing them with proper spinner components (e.g., `spinner-border`) combined with `aria-hidden="true"` on the spinner and explicit descriptive text provides both a clear visual cue and a semantic cue for assistive technologies.
**Action:** When creating async/loading buttons, use explicit spinner elements and descriptive text instead of relying on ellipsis strings.

## 2024-05-17 - Added loading state to Support Bundle download button
**Learning:** When using Playwright to verify transient UI loading states (like async spinners), use route interception to artificially delay the corresponding API responses to reliably capture the visual state for screenshots and videos.
**Action:** When creating tests or taking screenshots of loading states, add a page.route() handler to delay the API response to avoid the test finishing or state clearing too quickly before verification finishes.

## 2024-11-20 - Ensure accurate mapping for automated accessibility injection
**Learning:** When automating the addition of `aria-label` tags, naive regex scanning can incorrectly map labels (e.g. assigning a previous label to the wrong input because of unexpected structural skips in JSX). Factually incorrect `aria-label`s actively degrade the UX for visually impaired users.
**Action:** When creating text replacement scripts for accessibility features, explicitly define exact mappings or tightly couple the replacement bounds to avoid misassigning labels.

## 2024-05-24 - [Internationalize ARIA Labels]
**Learning:** Hardcoding English strings in ARIA labels (e.g., `aria-label="Close"`) breaks accessibility for non-English screen reader users.
**Action:** Always wrap ARIA label strings in translation functions (e.g., `aria-label={t("Close")}`) when working within i18n-supported components to ensure universal accessibility.
## 2024-03-24 - Tooltips on Disabled Buttons
**Learning:** In React, disabled HTML buttons completely swallow pointer events (like hover), preventing standard browser tooltips (the `title` attribute) from appearing. This hides critical context about *why* an action is unavailable from users.
**Action:** When a button is conditionally disabled for reasons that might not be obvious, wrap it in a `<span>` (e.g., `<span className="d-inline-flex" title={...} style={{ cursor: 'not-allowed' }}>`) and apply `pointerEvents: 'none'` to the disabled `<button>` itself. This allows the wrapper to catch hover events and display the tooltip effectively.

## 2026-11-01 - Skip to Main Content Link in SPA & WebView
**Learning:** In desktop SPA and WebView environments (like Tauri), relying solely on a native anchor link `<a href="#main-content">` may scroll the viewport without transferring actual DOM keyboard focus to non-interactive container elements like `<main>`. Furthermore, setting `tabIndex={-1}` on `<main>` can introduce unsightly default focus outlines across the entire viewport.
**Action:** When implementing skip-to-content links, pair the anchor with an explicit click handler that invokes `main.focus()`, set `tabIndex={-1}` with `outline: 'none'` on the target container, and use `.visually-hidden-focusable` so the bypass link remains hidden until keyboard focused.
**署名:** Palette as Antigravity


## 2026-11-02 - Toast Notifications Live Region Calibration & Disambiguation
**學習 (Learning):** In global toast systems, assigning `role="alert"` and `aria-live="assertive"` indiscriminately across all toast categories causes assistive technologies to abruptly interrupt ongoing speech upon mundane events (like routine settings saves or success notifications). Furthermore, identical generic `aria-label="Close"` buttons create severe ambiguity in screen reader element lists when multiple toasts are visible simultaneously.
**行動 (Action):** Differentiate notification urgency: use `role="status"` and `aria-live="polite"` for non-critical types (`info`, `success`), reserving `role="alert"` and `aria-live="assertive"` strictly for destructive or unexpected conditions (`danger`, `warning`). Disambiguate dismiss controls by incorporating the specific toast title into its accessible name, bind `aria-labelledby` to the header title ID, and support `Escape` key dismissal when focus is contained within the toast.
**署名:** Palette as Antigravity


## 2026-11-03 - WAI-ARIA Menu Semantics & Roving Keyboard Navigation in Header Dropdowns
**學習 (Learning):** In Halfmoon/Bootstrap dropdowns, toggling visibility classes alone leaves assistive technologies unaware that a button controls a menu, and renders items indistinguishable from unrelated document buttons. Furthermore, dismissing the dropdown without explicitly restoring focus to the trigger element causes focus loss to the document body, breaking sequential keyboard flow.
**行動 (Action):** Couple dropdown triggers with `aria-haspopup="menu"`, assign `role="menu"` to the list container, `role="menuitem"` to interactive options, and `role="separator"` to dividers. Support ArrowDown/ArrowUp cycling, Home/End boundaries, auto-focus the first item upon expansion, and reliably restore focus to the trigger button upon Escape dismissal or selection.
**署名:** Palette as Antigravity


## 2026-11-04 - Modal Dialog Focus Trap and Contextual Focus Restoration
**學習 (Learning):** Onboarding and telemetry setup dialogs often rely on naive local focus effects (e.g. focusing a close button on mount) without trapping Tab navigation or restoring focus on exit. This causes keyboard users to bleed out into background navigation during inspection, and drops focus abruptly to `document.body` upon dismissal, destroying sequential keyboard flow.
**行動 (Action):** Connect all full-viewport and floating modals to the unified `useModalFocus` hook on the `role="dialog"` container to guarantee bidirectional focus trapping, reliable Escape dismissal, and automatic focus restoration to the trigger element upon exit. Couple introductory text with `aria-describedby` and telemetry badges with `role="status"` to ensure immediate contextual awareness for assistive technologies.
**署名:** Palette as Antigravity


## 2026-11-05 - Modal Dialog Focus Trapping, Backdrop Dismissal, and Scrollable Table Region Accessibility
**學習 (Learning):** In data-dense modal dialogs (such as telemetry channel mappings), simply rendering a table inside a portal without focus management causes keyboard users to bleed out into the background page, disables Escape key dismissal, and loses focus upon exit. Moreover, when a modal contains an overflow scrollable table (`.table-responsive`), omitting `tabIndex={0}`, `role="region"`, and an explicit accessible label prevents keyboard-only users from focusing and scrolling the dataset using arrow keys. Separating the backdrop overlay from the dialog container while configuring `pointerEvents: 'none'` on the full-screen wrapper and `pointerEvents: 'auto'` on the dialog ensures seamless backdrop dismissal without blocking interactive modal elements.
**行動 (Action):** Integrate `useModalFocus` on the modal dialog container, separate clickable backdrops with `pointerEvents: 'none'` on the viewport overlay, bind `aria-labelledby` and `aria-describedby` to the header and description elements, and always expose overflow scroll containers as keyboard-focusable regions (`tabIndex={0}`, `role="region"`, and `aria-label`).
**署名:** Palette as Antigravity


## 2026-11-06 - Modal Backdrop Guarding During Async Payloads and Progress Bar Semantic ValueText
**學習 (Learning):** In critical system modals like OTA software updates, backdrop overlays and dialog wrappers must decouple pointer events (`pointerEvents: 'none'` on viewport wrapper, `pointerEvents: 'auto'` on dialog content) to allow backdrop click dismissals during idle review, while strictly suppressing backdrop dismissal during active operations (such as downloading payloads or staging application relaunch) to prevent user-initiated race conditions or accidental cancellation. Furthermore, dynamic progress bars during binary payloads require both `aria-label` and `aria-valuetext` (coupling percentage with transferred byte counts) so assistive technologies convey actionable transfer status rather than isolated numbers.
**行動 (Action):** Guard modal backdrop click handlers against active async states (`downloading`, `downloaded`), bind `aria-labelledby` and `aria-describedby` to the header and version transition elements, and always accompany animated progress bars with descriptive `aria-label` and composite byte-progress `aria-valuetext`.
**署名:** Palette as Antigravity

## 2026-11-08 - Escape Cancellation and Out-of-Range ARIA Invariants in Generic Numeric Inputs
**學習 (Learning):** In live data-entry numeric fields (such as `DecimalInput`), firing `onChange` during typing while performing clamp normalization on `blur` creates an interaction trap: pressing `Escape` to discard an accidental edit cannot simply invoke `blur()`, because the native blur event commits the dirty local text and retains clamped errors. Furthermore, postponing range feedback until blur leaves screen readers and keyboard users unaware of invalid inputs while actively typing.
**行動 (Action):** Snapshot entry values in `initialValueRef` on focus and guard blur handlers with an `isCancellingRef` flag. When `Escape` is pressed, revert external state via `onChange(initialValueRef.current)`, restore formatted local text, and safely exit without triggering blur commits. Continuously evaluate numeric text against `min`/`max` bounds to broadcast `aria-invalid` and provide accessible range semantics (`aria-valuemin`, `aria-valuemax`, `aria-valuenow`).
**署名:** Palette as Antigravity


## 2026-11-09 - Accessible Switch Semantics, Description Binding, and Region Landmark Identification in Settings Primitives
**學習 (Learning):** In configuration panels, styling a row with `form-switch` without assigning `role="switch"` and `aria-checked` causes assistive technologies to announce options as plain checkboxes rather than stateful switches. More critically, when explanatory copy (`description`) is rendered without a dedicated DOM ID and `aria-describedby` association, keyboard and screen reader users navigating settings fields only hear the raw label and miss critical operational guidance (e.g. UDP port forward behavior or developer tuning warnings). Furthermore, unlabelled `<section>` tags are treated as generic containers in the accessibility tree, failing to expose actionable navigation landmarks.
**行動 (Action):** Explicitly equip `SettingsSwitch` with `role="switch"`, `aria-checked={checked}`, and link its description via `id={`${id}-description`}` and `aria-describedby`; associate `SettingsSection` with its header via `React.useId()` and `aria-labelledby` to expose standard region landmarks; and attach interactive `cursor: pointer` or disabled `cursor: not-allowed` along with subtle opacity states to switch rows.
**署名:** Palette as Antigravity


## 2026-11-15 - Non-Modal Anchored Dialog Popovers vs Tooltip Containers & Viewport-Aware Alignment
**學習 (Learning):** Interactive popovers anchored to status badges (such as Drag Launch Conditions in `DragTestView`) often combine three subtle traps: triggering from clickable `<div onClick>` wrappers with `<span className="badge">` excludes keyboard users; tagging an interactive popover containing a Close button with `role="tooltip"` violates ARIA semantics and blocks screen reader dialog navigation; and hardcoding `left: 0` with `min-width: 320px` on a right-aligned toolbar item pushes the popover and its close button off the right edge on desktop and beyond 320px viewports on mobile.
**行動 (Action):** Always expose interactive popover triggers as native `<button type="button">` elements with `aria-haspopup="dialog"`, `aria-expanded`, and `aria-controls`; give floating interactive cards `role="dialog"` with `aria-labelledby`, document Escape/pointerdown dismissal that restores focus to the trigger ref, and clamp popover width (`min(300px, calc(100vw - 2rem))`) with trigger-rect edge flipping (`right: 0` when space to the right is insufficient, `left: 0` on narrow left-wrapped rows).
**署名:** Palette as Antigravity


## 2026-11-16 - Polling-Safe Non-Blocking Confirmation, Escape Interception, and Dual-Theme Log Contrast
**學習 (Learning):** In Halfmoon/Bootstrap drawers backed by 1Hz polling (`DiagnosticConsole`), replacing blocking `window.confirm`/`alert` with inline confirmation and inline `role="alert"` banners exposes two subtle traps: (1) unconditional `setErrorMsg(null)` on polling success erases destructive action errors within a second, and (2) document-level `Escape` listeners in `useModalFocus` dismiss the entire drawer before local confirmation state can cancel. Additionally, hardcoded light-on-dark hex terminal colors and `.badge.bg-secondary.bg-opacity-25` (whose default `--bs-badge-color` is `#fff`) render nearly invisible on Light themes (`default`, `swiss`, `rhine-lab`).
**行動 (Action):** Use Halfmoon semantic emphasis tokens (`var(--bs-danger-text-emphasis)`, `var(--bs-warning-text-emphasis)`, `var(--bs-info-text-emphasis)`, `var(--text-primary)`) and `.text-body` on translucent log badges for dual-theme contrast; intercept `Escape` in the `window` capture phase while inline confirmation is active so it cancels confirmation and returns focus to the trigger; move focus safely to the `Cancel` button on open and to the `tabIndex={0}` `role="region"` log container after emptying logs; and avoid clearing action errors during routine log polls.
**署名:** Palette as Antigravity


## 2026-11-18 - Async Deletion Focus Restoration When Trigger Unmounts & 2-Column Mobile Toolbar Grid
**學習 (Learning):** In `AnalysisSessionToolbar`, two structural traps affect inline destructive confirmations: (1) at `<= 575.98px`, `.analysis-toolbar__actions` switches to a 2-column CSS grid and `.analysis-toolbar__actions .btn` forces `width: 100%`, so embedding a confirmation group inside `__actions` squashes prompt text and risks pointer overlap on double-click; and (2) when an async delete handler calls `selectCurrent()` before resolving (`isDeleting` is still `true`), the delete trigger unmounts and `confirmDelete` resets to `false` mid-flight—if `hadConfirmation.current` is overwritten while `isDeleting` is `true`, focus restoration never runs after `finally` and focus drops to `document.body`.
**行動 (Action):** Render the inline confirmation `role="group"` as a full-width row inside `.analysis-toolbar` (with `Cancel` focused first and `overflowWrap: "anywhere"`), early-return `if (isDeleting) return;` in the focus effect so `hadConfirmation.current` survives mid-flight selection resets, and fall back from the unmounted delete trigger ref to the persistent `Select Session` `<select>` ref.
**署名:** Palette as Antigravity


## 2026-11-20 - Always-Mounted Offcanvas Escape Collisions & Overflow Focus Ring Clipping on Toolbar Popovers
**學習 (Learning):** In this repository, `ThemeView`, `DiagnosticConsole`, and `UnitSettingsSidebar` stay mounted in `document.body` with `aria-modal="true"` and toggle `aria-hidden={!show}`. For non-modal toolbar popovers (such as the HUD paused notice in `TelemetryView`) that register document-level `Escape` handlers earlier than modal drawers, naively checking `document.querySelector('[aria-modal="true"]')` blocks `Escape` permanently because hidden always-mounted drawers still match, whereas omitting a modal guard lets background popovers steal `Escape` and focus from open drawers. Additionally, when a compact toolbar sits flush against the top of an `overflow: auto` container (`.telemetry-view`), native `:focus-visible` rings (`outline-offset: 2px`) on toolbar buttons get top-clipped across Swiss and Rhine themes and on 320px wrapped rows.
**行動 (Action):** Guard non-modal popover `Escape` handlers with `document.querySelector('[aria-modal="true"]:not([aria-hidden="true"])')` and only restore focus to the popover trigger when focus was inside the popover container; pair warning status labels with `.text-warning-emphasis` for dual-theme contrast; and preserve top breathing room (`pt-1`) on top-flush toolbars inside scrollable views so keyboard focus rings remain unclipped.
**署名:** Palette as Antigravity


## 2026-11-22 - ModalPortal Escape Propagation, Inline `background` Shorthand vs `.is-invalid`, and Self-Disabling Editor Actions
**學習 (Learning):** Inside `ModalPortal`-mounted drawers backed by `useModalFocus` (`document.addEventListener('keydown', ...)`), calling `setDraft(value)` or synthetic `event.stopPropagation()` in an input's `onKeyDown` still lets the native `Escape` event bubble from `document.body` to `document`, closing the entire drawer (`ThemeView`) instead of cancelling the dirty draft (`ColorPickerPanel`). Separately, in Halfmoon `.form-control.is-invalid` fields (`CustomCSSEditorPanel`), using inline `style={{ background: 'var(--surface-2)' }}` resets `background-image: none` and silently erases the native red `!` validation icon; and editor buttons that synchronously disable themselves on click (`Apply`, `Cancel`, `Clear Current`) drop keyboard focus to `document.body`.
**行動 (Action):** For inputs inside `ModalPortal` dialogs with Escape-to-revert, guard on `draft !== value` and call `event.preventDefault()`, `event.stopPropagation()`, and `event.nativeEvent.stopPropagation()` so the first `Escape` reverts the draft and a clean `Escape` still dismisses the dialog. Always use `backgroundColor` (never `background` shorthand) on `.form-control` inputs to preserve `.is-invalid` icons, and restore focus to the editor ref inside handlers that disable the clicked action button.
**署名:** Palette as Antigravity


## 2026-11-24 - Card-Bounded Tooltip Alignment, Modal-Aware Escape Capture, and Native Offcanvas Reduced-Motion
**學習 (Learning):** In `TelemetryView`, `.telemetry-card-shell` applies `overflow-hidden` while `.telemetry-card-shell__header` enables `flex-wrap`, and `RenderSwitch` renders inside both dashboard cards and expanded `TelemetryCardShell` `role="dialog"` modals. Hardcoding `right: 0` with `text-nowrap` and `pointer-events-none` clips tooltips when wrapped or on 320px viewports and violates WCAG 1.4.13 (not hoverable, not Escape-dismissible). Additionally, attaching inline `transition: 'transform 0.3s ...'` on `UnitSettingsSidebar` overrides Halfmoon's `@media (prefers-reduced-motion: reduce)` `.offcanvas { transition: none }` rule, whereas omitting `inert={!show}` leaves off-screen controls reachable if CSS visibility lags. Also note `TelemetryView.a11y.test.tsx` queries `button[aria-haspopup="dialog"]` exclusively for the HUD paused popover trigger.
**行動 (Action):** Align card tooltips relative to `.telemetry-card-shell` horizontal bounds, wrap them in a non-gapped hover-bridge container without `pointer-events-none` or `text-nowrap`, and capture `Escape` on `window` only when the topmost `[aria-modal="true"]:not([aria-hidden="true"])` either does not exist or contains the tooltip. On persistent `.offcanvas` drawers like `UnitSettingsSidebar`, omit inline `transition` overrides, enforce `inert={!show}`, use `aria-expanded` + `aria-controls` on drawer triggers, and omit redundant `aria-describedby` when `role="tooltip"` text matches the switch's `aria-label`.
**署名:** Palette as Antigravity


## 2026-11-26 - Separating Live-Region Announcements from 1Hz Countdown Timers and Dual-Theme Warning Contrast in Companion Settings
**學習 (Learning):** Wrapping a 1-second `setInterval` countdown container (`.companion-lan-pairing`) with `role="status"` causes assistive technologies to re-announce the entire host name, timer, pairing code, QR alt text, and IP list every second until expiry. Separately, using Bootstrap `.text-warning` for inline status/recovery copy in `CompanionUsbControls` and `CompanionLanControls` renders bright yellow text on white cards across Light themes (`default`, `swiss`, `rhine-lab`), failing WCAG 1.4.3 contrast, while placing `title` directly on disabled `Stop ADB daemon` buttons swallows hover tooltips and omitting `flex-wrap` crushes action buttons on 320px viewports.
**行動 (Action):** Keep ticking countdowns passive (`role="timer" aria-live="off"`) and pair them with a persistent `.visually-hidden[role="status"][aria-live="polite"]` element whose text is derived from immutable pairing metadata (`token` + initial `expires_in_secs`) so creation announces once without 1Hz spam. Use Halfmoon `.text-warning-emphasis` for all inline warning copy across Light/Dark themes, wire `<select>` controls to recovery notices via `id`/`<label htmlFor>`/`aria-describedby`, wrap disabled async buttons in `title`-bearing `<span>` wrappers with `pointerEvents: 'none'` plus `aria-busy` and decorative `.spinner-border.spinner-border-sm[aria-hidden="true"]`, and include `flex-wrap` on action rows for 320px viewports.
**署名:** Palette as Antigravity


## 2026-11-27 - Disambiguating Repeated Fieldset Switches, Post-Edit Numeric Validation, and 320px Column Stacking in Gauge Style Cards
**學習 (Learning):** Style-specific HUD cards nested inside `.hud-settings-section` (`StackSt8100SettingsCard` and `StackSt8100AlarmSettings`) often repeat identical visible toggle labels (`Enabled`) across multiple `<fieldset>` groups (`Shift light`, `Alarm 1..3`) and pair narrow `col-6` / `col-5`+`col-7` Bootstrap grid columns with `input-group` numeric fields (`StackSt8100ThresholdInput`). Without explicit disambiguation, screen readers and voice controls encounter four identical "Enabled" switches, unconditional `.col-6`/`.col-5` grids squash inputs on 320px viewports, and unit-converted inputs without post-edit `aria-invalid`, visible range hints, or `isComposing` guards hide out-of-range feedback and misfire during CJK IME `Enter` or clean `Escape` presses.
**行動 (Action):** Preserve visible `{t('Enabled')}` for WCAG 2.5.3 Label in Name while appending `<span className="visually-hidden"> ({t(groupLegend)})</span>` and explicit `htmlFor`/`id` + `role="switch"` + `aria-checked`; use responsive `col-12 col-sm-*` classes inside style-card subgrids for 320px stacking; keep numeric range hints non-live (`aria-describedby` + `.visually-hidden` when valid, `border-danger text-danger-emphasis` and visible `.text-danger-emphasis` only when `draft !== displayed` is invalid); guard `Enter` with `!event.nativeEvent.isComposing`; and only intercept `Escape` when `draft !== displayed`.
**署名:** Palette as Antigravity


## 2026-11-28 - Header Utility Popover Left-Edge Clipping on 320px Viewports & Live-Region Separation
**學習 (Learning):** In `AppHeader`, viewports `<= 767.98px` wrap the right-hand utility group (`<AppStatus>` + `<AppMenu>`) onto a new line with `margin-left: auto`, placing `<AppStatus>` toward the left half of a 320px screen rather than flush right. Anchoring an interactive popover with `position-absolute end-0` and `width: min(360px, 85vw)` therefore pushes its left edge and header off-screen on 320px viewports. Meanwhile, Halfmoon `.popover` enforces `max-width: 17.25rem` unless `maxWidth` is overridden, `.glass-panel` adds outer padding on top of `.popover-header`/`.popover-body` unless `p-0` is set, and assigning `role="status"` to an interactive popover with buttons suppresses dialog semantics while coupling live-region announcements to dismissal state.
**行動 (Action):** Expose interactive header popovers as `role="dialog"` with `aria-labelledby`/`aria-describedby`, `aria-haspopup="dialog"`, and `aria-controls`, while keeping dynamic status speech in a separate `.visually-hidden[role="status"][aria-live="polite"]`. Remove outer `.glass-panel` padding with `p-0`, use `.text-warning-emphasis` in the popover header, dismiss on outside `pointerdown` and `[aria-modal="true"]:not([aria-hidden="true"])`-guarded `Escape` with focus restoration to the trigger ref (without auto-stealing focus on initial mount), and clamp `left` relative to the anchor wrapper against `8px` viewport margins on resize and open.
**署名:** Palette as Antigravity

## 2026-11-29 - Analysis Recording Toolbar Dual-Theme Surface, Wrapping Mode Controls, and Destructive Clear Confirmation
**學習 (Learning):** In `ManualRecordingToolbar` and `SessionTrimSummaryCard`, pairing `.card` with `.bg-dark-subtle` and `.btn-outline-warning` overrides the design system's `--glass-bg` surface across Light themes and renders low-contrast yellow outline buttons on light backgrounds. Simultaneously, non-wrapping `.btn-group` mode buttons and `.card-header` rows clip or crush controls at `320px`, mode toggles lack `aria-pressed`, disabled `Start Recording` / `Arm Route` / `Clear Buffer` controls hide why they are locked, and clicking `Clear Buffer` clears recorded telemetry immediately without confirmation.
**行動 (Action):** Omit `bg-dark-subtle` on `.card` toolbars, replace `btn-outline-warning` with `btn-warning` and use `text-bg-* text-wrap text-start` badges for dual-theme contrast, switch mode `.btn-group` and `.card-header` rows to `flex-wrap` with `aria-pressed` on mutually exclusive mode buttons, wrap disabled action buttons and locked mode groups with `title` + `cursor: not-allowed` + `pointerEvents: none`, and guard destructive buffer clearing with an inline `role="group"` confirmation panel supporting `Escape` cancellation and focus restoration (while preserving `#rawViewToggle`, `#exportRawCheckbox`, and `Clear recording buffer` test contracts).
**署名:** Palette as Antigravity

## 2026-12-02 - Tuning Wizard Select Arrow Suppression, Oversized Halfmoon Legends, and Dual-Theme Value Badge Contrast
**學習 (Learning):** 在 `Step1GoalSetup` 與 `Step2ChassisTuner` 中有三項與 Halfmoon CSS 耦合的結構陷阱：(1) 於 `.form-select` 套用 inline `background` 簡寫會直接清除 Halfmoon 透過 `background-image` 繪製的下拉箭頭 SVG 並覆蓋 `--input-radius`；(2) Halfmoon v2 並未定義 `.fs-8` 且預設設定 `legend { float: left; width: 100%; font-size: calc(... + .3vw); }`，直接將多輸入群組（彈簧/車高範圍、輪胎規格）的孤兒 `<label>` 轉為 `<fieldset><legend>` 若未重設樣式會導致 `22px` 超大字級與左浮動破版；(3) 淺色主題中 `var(--primary)` (`#00f0ff`)、`var(--bs-warning)` (`#ffc107`) 與深色主題中的 `var(--bs-success)` 在 `--surface-2` 數值膠囊上對比度嚴重不足，而 `components.css` 會強制把所有 `h1–h6` 套上 `--heading-color`，使次級分組小標若升級為 `<h5>` 會失去語意次級對比。
**行動 (Action):** 移除 `.form-select` 上的 inline `background` 簡寫並給予足夠容器寬度（如 `min(100%, 190px)`）以完整顯示下拉箭頭與本地化選項；以 `<fieldset><legend className="text-body fw-semibold fs-8 mb-1 float-none w-auto px-0" style={{ fontSize: 'inherit', letterSpacing: '0.02em' }}>` 取代無控制項的孤兒 `<label>`；數值膠囊與關鍵指標改採 `var(--bs-primary-text-emphasis)`、`var(--bs-success-text-emphasis)`、`var(--bs-warning-text-emphasis)` 與 `text-body` 保障日夜高對比；僅將卡片主標 `.workspace-section-heading` 升級為 `<section>` + `<h4>`，次級分類文字維持非標題元素以保留階層視覺對比。
**署名:** Palette as Antigravity

## 2026-12-07 - Halfmoon Light 標題色強制覆寫與 Analysis Debrief 語意 Landmark／雙主題對比規範
**學習 (Learning):** 在 `SessionHealthDebrief` 與 `AnalysisSessionVisuals` 中，若為了無障礙而直接將 `.workspace-panel-title` 的 `<span>` 改為原生 `<h3>`，`components.css` 全域規則會強制套用 `color: var(--heading-color) !important`，使 Halfmoon Light 模式下卡片標題瞬間變成低對比的亮青色（`--primary: #00f0ff`）；同時該處採用 CSS `subgrid`（`grid-row: span 2`），卡片 `<section>` 內必須嚴格保持兩個直接子元素才能對齊列高。此外，`Peak Travel`、`Valid Laps` 直接使用 `color: var(--primary)` 以及 `Bottom-out Count` 使用 `text-danger`/`text-success`/`text-secondary` 在淺色表面上對比度偏低，且未夾限的 `understeer_pct + oversteer_pct` 在合計超過 100% 時會擠出雙色條。
**行動 (Action):** 卡片標題維持 `<span id={...} role="heading" aria-level={3} className="workspace-panel-title">` 搭配 `<section aria-labelledby={...}>` 與雙子元素結構，既暴露標準三級標題語意與 Landmark，又兼容 Halfmoon Light 高對比與 Swiss Contrast 反白標頭規則；主要指標改用 `.text-primary-emphasis`（由 `themeColorProperties` 對應至 `var(--text-primary)`）與 `.text-danger-emphasis`/`.text-success-emphasis`/`.text-body-secondary`，將純鍵值群組轉換為 `<dl>/<dt>/<dd>`，並為雙色平衡條加上 `0–100%` 正規化夾限與色點圖例（移除 inline `transition` 以尊重 reduced motion）。
**署名:** Palette as Antigravity

## 2026-12-07 - Nested Flex Overflow Collapse and Overloaded `busy` Props in Road Validation Workflow
**學習 (Learning):** 在 `TuningView` 的垂直 flex 捲動容器（`.tuning-workflow.d-flex.flex-column.overflow-auto`）內，若子頁 `RoadWorkflowView` 本身又套用 `overflow-auto` 與 `minHeight: 0` 卻缺少 `flex-shrink-0`，在 `1280x720`（尤其 `320x800`）視窗下會被壓縮成約 30–135px 的狹窄捲動條，導致 `RoadPrepare` 與 `RoadRunPanel` 表單整個被截斷在視窗外。此外，`RoadWorkflowView` 原本將 `!recommendation || busy || ordinalMismatch` 一併傳給 `RoadPrepare` 的 `busy` prop（不同於 `RoadRunPanel` 區分 `busy` 與 `readOnly`），一旦按鈕依 `busy` 顯示 `aria-busy` 與 `.spinner-border`，會在「Review saved runs」閒置封鎖狀態下出現誤導性的永久「Saving changes…」轉圈。
**行動 (Action):** `RoadWorkflowView` 根容器移除巢狀 `overflow-auto` 與 `minHeight: 0` 並改用 `flex-shrink-0`，讓外層 `.tuning-workflow` 完整捲動整張卡片；同時將 `RoadPrepare` 的 `busy` 嚴格限定於進行中的非同步請求，並以獨立的 `blockedReason` prop 傳遞閒置封鎖原因（配合 `pointerEvents: 'none'`、wrapper `title` 與 `aria-describedby`），使步驟分頁與送出按鈕在不顯示假載入狀態下清楚說明停用原因。
## 2026-12-07 - Companion Dual-Layer Navigation vs Telemetry Tablist Semantics & Dual-Theme Status Contrast
**學習 (Learning):** 在 `CompanionApp` 與 `CompanionTelemetry` 中，兩層切換列共用 `.workspace-tabs.nav` 樣式，容易讓人誤以為已具備完整標籤頁語意：頂層 `<nav className="companion-tabs">` 屬於區段導覽（需 `aria-current="page"`），而內層 `.companion-card-picker` 雖標記了 `role="tablist"` 與 `role="tab"`，卻缺少漫遊 `tabIndex`、方向鍵切換與 `role="tabpanel"`/`aria-labelledby` 關聯，導致鍵盤使用者被迫逐一 Tab 穿越所有分頁。同時 `companion.css` 直接使用 `--bs-danger` / `--bs-success`，在淺色設計系統上對比偏低，且原生連線處於 `LOADING` 狀態時僅停用按鈕而無 `aria-busy` 與旋轉指示器。
**行動 (Action):** 區分導覽與分頁語意：頂層頁面切換按鈕標註 `aria-current="page"`；`role="tablist"` 一律實作漫遊 `tabIndex`（`0` / `-1`）、`ArrowLeft`/`ArrowRight`/`Home`/`End` 焦點跟隨與 `aria-controls`/`role="tabpanel"`/`aria-labelledby` 綁定；`companion.css` 訊息與錯誤診斷一律採用 `--bs-danger-text-emphasis` / `--bs-success-text-emphasis`，並在原生連線 `LOADING` 狀態補上 `aria-busy="true"` 與 `.spinner-border.spinner-border-sm`。
**署名:** Palette as Antigravity
