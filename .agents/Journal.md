# Agent 開發經驗日誌 (Journal) - FH6-HorizonTuner

## 2026-12-21 / V1.8.9 LTS（Antigravity as Antigravity）

- 採用 `github`、`portable-release-validation`。依作者要求將專案授權由 MIT 更新為 [the-shop/mitnc](https://github.com/the-shop/mitnc) 之 **MIT + NO CLAUDE License (`MITNC-1.0`, `LicenseRef-MITNC-1.0`)**，並於 `LICENSE`、`README.md`、`README.en.md` 與發行說明明確聲明（即便可能不具備法律溯及效力）此次授權變更溯及既往，表達本專案與作者對 NO CLAUDE 的聲援。
- 合併 Dependabot PR #805（`frontend/src-tauri/Cargo.lock`）、#806（`.github/workflows/companion.yml`）與 #807（`frontend/package.json`、`pnpm-lock.yaml`）。
- 更新 `backend-rust/Cargo.toml` 為 `license-file = "../LICENSE"`、根目錄 `package.json` 為 `"license": "SEE LICENSE IN LICENSE"`，並同步升級 runtime 版本至 `11.45.31`（`SECURITY.md`、`backend-rust/Cargo.*`、`frontend/src-tauri/Cargo.*`、`frontend/src-tauri/tauri.conf.json`）。

## 2026-12-15 / V1.8.8 LTS（Codex as Codex）

- Windows 的 `cmd /C mklink /J` 會將混用分隔符的 `/linked_hud` 當作選項。以兩次 `Path::join` 組合目錄和子項，讓測試使用原生分隔符。
- 整合 #791 時保留 #800 的數值縮放及兩組回歸案例，補上首檔與末檔目標順序檢查。使用 `physics-tuning-math`、`portable-release-validation`。
- 執行版本 11.45.30。前端建置成功，Vitest 通過 1880 項，Rust 預設組態通過 399 項、略過 7 項。發布及平台工具通過 18 項。依本版範圍略過人工審查與實機驗證。

## 2026-12-07 / 遙測錄製、單圈與全段分析的狀態邊界（Codex as Codex）

- 分析分頁保留已儲存紀錄的 ID，時間窗只改變本機分析選取，不修改紀錄或 MoTeC 匯出範圍。全段摘要、地圖與曲線共用同一批時間窗樣本。
- 錄製中的遙測整秒和樣本數使用同一狀態快照。靜止於同一錄製秒時維持上一個樣本數，切換錄製 ID 後重新計數。
- 單圈沿用既有完整性證據和錄製模式。Lap 遞增與遊戲單圈時間歸零的混合判斷留待 FH6 實錄驗證。
- 驗證：Vitest 1857 passed，Cargo 392 passed／7 ignored（預設桌面／Windows 功能集；`--no-default-features` 為 380 passed／6 ignored），LAN 與 Windows 前端構建通過。Chromium 以合成資料驗證兩種分析範圍與錄製秒數節奏（僅作行為確認，尚待補齊 `.agents/rules/ui-visual-review.md` 跨主題與響應式截圖）。

## 2026-11-29 / 內建 HUD 共通行為（Aster as Codex）

- 採用 `halfmoon-design-system`、`telemetry-udp-protocol` 與 `pr-author-maintainer`。在同一個啟動器停用插值後送入 100、200、150 三個來源時間戳，可分辨 AP1 與 R34 對舊封包的處理。重複繪製同一筆來源時，訊號逾時仍須從最後一次來源時間戳推進起算。
- 停送後關動效，應在設定事件返回時檢查 iframe 的 filter、transform 和外層彈簧位移。測銷毀時保留原文件，再送一次動畫或遙測訊息。直接移除 iframe 會連帶終止排程，遮蔽清理缺漏。

## 2026-11-24 / 原生 ONNX OCR 接入與實圖比較（Codex）

- 後續發行／準確度研究採用 portable-release-validation。固定54個答案的開發集，排除驅動／鎖頭圖示，已知單行用rec但badge保留det，7輪由51/54、1510ms改善為53/54、1221ms。這組改了2個ROI，非同ROI只換模型的比較，仍需獨立驗證集。原始ROI隔離DLL測試：bicubic改bilinear＋PixelOffsetModeHalf為52/54（2輪）；不可宣稱等價OpenCV。stats錯讀4.001時confidence仍約.988，不能以高分取代單位／欄位證據。未修改正式OCR預設或發布資產。

- 採用 modular-refactoring、cross-agent-collaboration。現行 OCR 介面新增可選的 C++ DLL／ONNX Runtime 1.32.0 CPU session，PP-OCRv6 small det／rec 常駐，Python 僅以 ctypes 呼叫。預設仍為 Windows OCR；缺少原生資產會明確失敗，不隱式回退。
- 相同 17 張 DB5 真實截圖、54 個人工轉錄區域：Windows 原始辨識 37/54，原生偵測＋識別 51/54；兩者冷啟動第一張車卡中位數約 765／553 ms，暖機後整批約 481／1542 ms。單行略過偵測約 1243 ms、50/54；已安裝標誌被輸出為簡體是嚴格文字比較失分，不能把 alias 當作模型全對。原生在本批資料更準、暖機後更慢，不能只用冷啟動推論總流程更快。
- 車卡 ROI 必須排除傳動圖示；扭力窄區域可避免多行 ft·lb 中 l/I 混淆。僅對已安裝狀態接受已安装，不改寫數字。正式調校讀值還有字形與雙區域核對，原始 Windows OCR 的 16/26 並非正式流程只有 16 個值正確。完整入口重播在兩種引擎下均讀回 26 值、車卡與前後胎規。
- 原生程式的 GDI+ include 需在 windows.h／objidl.h 之後；clang-format 排序須保留這個依賴。實圖回歸與 DLL 建置不代表新一輪遊戲 Step 1～3 或乾淨 Windows 發行驗收；原生資產仍未整合正式發行包。

## 2026-11-24 / Windows 實驗性自動調校（Codex）

- Windows 遊戲換頁期間可能已出現標題卻仍未接受下一個按鍵。用同一張截圖批次辨識分頁、車輛、單位與數值，再決定是否重送切頁。DB5 在防傾桿選取列顯示的 33.60 曾被讀成 33.50，調整後以字形內圈、兩個 OCR 裁切與重新進入調校頁的讀值核對。
- 檔案輪詢可能在 Windows 短暫阻擋以 rename 發布新截圖或狀態。控制器保留上一份完整檔案，遇到共享鎖後短暫退避；桌面以子程序狀態識別已退出的工作。
- 車庫也可能持續回傳上一個道路位置的 Data Out。離庫先核對駕駛 HUD，傳送後核對座標與車速，再移至起跑位置。以遙測確認靜止三檔後開始量測，引擎資料與齒比資格沿用 Rust 工作流。
- 實機盲測以 1964 DB5 B600、Road／Circuit、冬季完成。原生分頁從開始到最後核對共 206.562 秒。三檔採樣 1,190 筆，Rust 接受 13.603 秒，覆蓋 16 個轉速區間。重新開啟調校頁核對了 19 個底盤值與 7 個傳動比，實機證據限於本次車況、語言與顯示設定。

## 2026-11-17 / #678–#682 合併後邊界修復（Codex as Codex）

- **範圍與技能**：依使用者要求直接修改 `main`；採用 `pr-review-evaluation`、`halfmoon-design-system`、`physics-tuning-math`、`portable-release-validation`、`huge-component-refactoring`。
- **可重現學習點**：行內確認不可向整個 window 攔截 Escape，亦不可將 void 儲存呼叫當成完成；非同步完成時須確認焦點仍屬於面板。Windows 快取 executable 的內容驗證須與 spawn 透過禁止 write/delete 的 handle 連續保護，同時固定目錄避免路徑被替換。`floor(max * 10) / 10` 仍可能因浮點數尺度回捨入而超過 max，floor／ceil 候選均須檢查雙邊界。Canvas 脈衝的半徑與描邊須配合實際 padding 縮放，不能只隨 DPR 放大。
- **驗證**：前端 228 檔案／1681 項通過與 Windows 目標前端建置通過；後端 314 項通過（4 項既有忽略）、no-default-features check 與 lib／tuning_contract 35 項通過；原 21 組 golden fixtures 未改。兩個 crate 的 fmt 與 diff check 通過。sidecar 的 std-only Linux harness 2 項通過，Windows 鎖／啟動測試完成交叉型別檢查；Tauri 完整測試受 Linux 缺少 GTK/WebKit 限制，Windows 執行驗收尚未完成。
- **證據**：[修復與驗證紀錄](../docs/visual-review/main-678-682-followup/README.md)、[擷取版本與覆蓋矩陣](../docs/visual-review/main-678-682-followup/manifest.json)。未把瀏覽器 fixture 或交叉型別檢查當作 Windows／遊戲驗收。

## 2026-11-12 / AEGO 堆疊獨立審查：封存原資料保全（Codex as Codex）

- **範圍**：PR #659，依序同步 #654～#657 的已驗證修正；採用 `pr-review-evaluation`、`pr-author-maintainer`、`physics-tuning-math`、`modular-refactoring`、`halfmoon-design-system`、`cross-agent-collaboration`、`ponytail`。不合併 PR。
- **學習**：唯讀歷史的邊界包含啟動復原。退役 workflow 的中斷 run 必須在 finalize session／新增 summary 前略過，仍保留 active recovery。Road documents 只有 session 關聯；不可用 setup 內假 capture 宣稱已匯出實際試跑幀。
- **修正**：封存 run 重啟不改原始 documents／session metadata；每筆 run 以既有 saved capture GET 匯出錄製幀，文件 JSON 與幀分開。ICE raw replay 修正歸位 #657、Rally 刻度修正歸位 #654，以一般 merge commit 同步。
- **驗證**：完整 locked Cargo301 passed／3既有ignored、no-default-features291 passed／2既有ignored，含doc-tests；本機僅省略除錯符號，斷言／優化／容差不變。前端219 files／1649項、Windows與LAN構建、Cargo fmt及diff check通過；638個產品檔案同步後與測試來源一致。原21 tuning／10 EV fixture不變。
- **畫面與資料**：22瀏覽器案例、三份實際JSON下載、50張新PNG逐張獨立看圖通過；558個LF正規化來源hash、50個raw image hash及固定擷取binary／下載檔hash核對。合成SQLite session與兩筆telemetry對應下載內容；沒有實車、原生對話框、手機或讀屏驗收。
- **政策**：保留必要DangerSign內部行為，不新增第五模型；不恢復已刪除的舊solver或退役期間測試集。新回歸屬現行封存／原始證據行為。各新head CI與討論串收尾在PR Body／Review記錄。

## 2026-11-12 / AEGO 整合獨立審查：保存證據回放（Codex as Codex）

- **範圍**：PR #657；採用 `pr-review-evaluation`、`pr-author-maintainer`、`physics-tuning-math`、`modular-refactoring`、`cross-agent-collaboration`、`ponytail`。
- **學習**：derived cache 不等於原始證據。ICE 的快取載入與 cold replay 共用原始 capture qualification，先核對 schema／外層與 nested ID／workflow namespace，再由原始幀重建 engine、summary、tire evidence；保存驗證不依 cached 數字取得資格。
- **證據**：只有 cache 沒有 raw 的原 head 失敗案例，以及 cache 竄改、raw envelope 無效、raw 移除、read-only DB 不變等行為測試通過。完整 locked Cargo 306 passed／3 既有 ignored（本機僅省略除錯符號）、前端2033項通過；650個產品檔案同步後與測試來源一致。原21 tuning／10 EV fixture與容差不變。
- **畫面沿用**：本輪未改 frontend／lang；圖集保留原擷取版本2c72，補記後端變更與舊manifest的證據界線。新head CI另於PR記錄；不合併PR。

## 2026-11-12 / AEGO 堆疊獨立審查：Rally 刻度可行性（Codex as Codex）

- **範圍**：PR #654；採用 `pr-review-evaluation`、`pr-author-maintainer`、`physics-tuning-math`、`modular-refactoring`、`ponytail`。修正沿 #655～#659 同步，不合併 PR。
- **學習**：輪速是齒比的倒數；最近齒比刻度不一定是符合輪速容差的刻度。檢查 round／floor／ceil 經合法範圍限制後的候選，直接套用原運動學公式與原公差，可避免反推速度區間引入額外浮點餘裕。
- **證據**：新增固定 FD 6.28、99.02 km/h 的相鄰刻度反例及 FD 3.50 的浮點邊界案例；原最近 tick 解法可重現失敗，修正後針對性測試通過。原 21 tuning／10 EV fixture 值與公差未改；完整測試與新 head CI 另記於 PR Body。

## 2026-11-12 / v1.8.4 Tag、Release Note 與 Wiki 同步（Codex as Codex）

- **範圍**：依使用者要求，以最新 main 發布 `v1.8.4` Tag，runtime 維持已備妥的 `11.45.26`。Release Note 對照 v1.8.3、v1.8.2、v1.8.1 的實際公開內容，沿用 What's New／What's Fixed／What's Changed 與 PR、Full Changelog 格式；同步中英文 README、安全版本映射及獨立 Wiki。未合併的 #648 不列入變更。
- **驗證**：pnpm `11.27.0`／Node `24.19.0`；完整前端 2,028 passed，TypeScript／Vite production build 通過。Rust `1.99.1` 完整預設組態 267 passed／2 ignored，無預設功能 257 passed／2 ignored，含 doc-tests 通過；平台資產與發布工具 18 passed。五處版本契約均為 `11.45.26`，文件連結與 diff 檢查通過。
- **本地 smoke**：無 HUD Linux debug sidecar 回報版本 `11.45.26`、零嵌入 HUD；占用首選 HTTP port 後成功使用動態 port，處理 10 個合成 UDP frames，stdin EOF 後正常退出且 UDP listener 可重新綁定。證據保留於任務 `work/v1.8.4-sidecar-smoke`，不是 AppImage／Windows 正式簽章產物或遊戲實機驗收。
- **發布邊界**：Tag push 不觸發 `release.yml`，須另外發布 GitHub Release。使用者已要求一併發布 Release；GitHub API 的 `api.github.com` 目前遭此環境網路規則拒絕，需恢復存取後完成 Release 建立與打包狀態讀回。Git repository 與 Wiki 可透過 HTTPS Git 獨立推送。
- **採用技能**：`portable-release-validation`、`agent-governance-audit`。技能目錄、frontmatter 與索引名稱一致。

## 2026-11-11 / runtime 11.45.26 發行準備（Codex as Codex）

- **Scope**：依使用者要求提升下一版 runtime，保留 `v1.8.4` 未建立 tag／Release 的狀態。採用 `portable-release-validation`、`pr-author-maintainer`。
- **Changes**：Tauri 設定、前後端 Cargo manifest 與兩份 Cargo lockfile 同步為 `11.45.26`；`SECURITY.md` 中英文公開版本對照修正為 `v1.8.3`／`11.45.25`，明示 `v1.8.4`／`11.45.26` 僅為準備中的候選；跨平台發行指南同步記錄剩餘正式產物驗收與 #648 排除範圍。
- **Evidence**：版本一致性檢查回報五處均為 `11.45.26`；18 項平台資產與發布工具測試通過；前端 2,028 項測試與 production build 通過。Rust 完整測試 267 passed／2 ignored，含 doc-tests 通過。Linux 本地 sidecar 的 build-info、health API 均回報 `11.45.26`，動態 HTTP readiness 與 stdin EOF 後程序退出／listener 釋放通過。`logs/web_port.txt` 是保留的診斷檔，不以刪除該檔案判定程序是否停止。
- **Boundary**：本次不建立 tag、不建立 Release、不更新公開 OTA channel；Linux 本地 smoke 與 CI 測試不能代替正式 Windows 簽章產物及真實遊戲驗收。

## 2026-11-11 / Companion 停用邊界審查修正（Codex as Codex）

- **Scope**：PR #650；採用 `pr-review-evaluation`、`pr-author-maintainer`、`modular-refactoring`、`halfmoon-design-system`、`portable-release-validation`。
- **Learning**：設定開關必須由後端封鎖既有 session 的 LAN HTTP／WebSocket，不能只關閉新配對與隱藏 UI。LAN stream 需在停用後終止；USB 探測、連線與停用清理共用 operation lock，避免先檢查開關後等待鎖而在停用完成後重啟 ADB。設定停用後由後端最佳努力清理 ADB，前端不再重複送出非序列化 kill。
- **Evidence**：`backend-rust/tests/companion_lan.rs` 新增已配對裝置停用後 HTTP 拒絕、既有 WebSocket 中止與新握手拒絕測試。Windows bundled ADB 的實機清理仍須 Windows 驗收，Linux 測試不能證明硬體結果。
- **Build ordering**：前端 build 會替換 `frontend/dist/assets` 的雜湊檔名；Rust build.rs 產生的 `include_bytes!` 清單與後續 rustdoc 必須使用同一份固定產物，不可與前端重建並行。曾重現產品測試全過但 rustdoc 找不到舊雜湊檔案；固定 dist 後重新執行 Cargo doc-test 與相關契約驗證。
- **Release**：v1.8.3 已發行且使用 runtime `11.45.25`；main 沿用相同 runtime，下一版必須提高版本並同步五處版本契約。Release Packaging Test 的合成資產與測試簽章不能取代正式 Windows portable／sidecar smoke test。

## 2026-11-10 / 連動 APP (Companion) ADB 常駐行程解耦、生命週期管控與雙層開關防護（Sentinel as Antigravity）

- **Scope**：徹底解決連動 APP 缺乏有效開關導致 ADB 於啟動時自動常駐與搜尋裝置之問題。採用 `modular-refactoring`、`halfmoon-design-system`、`pr-author-maintainer`、`ui-visual-review`。
- **Learning**：
  1. **ADB 隱式背景伺服器喚醒與生命週期解耦 (ADB Daemon Lifecycle Decoupling)**：`CompanionUsbControls` 原先在 React `useEffect` mount 時無條件執行 `scan()` 呼叫後端 `GET /api/companion/usb/devices`。在 Windows/PC 環境下，`adb devices` 指令會自動於本機 `127.0.0.1:5037` 啟動背景常駐的 `adb.exe` 伺服器且不會自行退出。此生命週期必須與前端渲染嚴格解耦：取消 mount 自動 probe，改為使用者手動觸發；並建立 `companion_enabled`（預設 true，保持 Wi-Fi LAN 配對可用）與 `companion_usb_enabled`（預設 false，嚴格 opt-in）雙層設定防護。後端於端點層進行 403 權限防禦，並提供 `POST /api/companion/usb/kill` 端點主動呼叫 `adb kill-server`，在使用者關閉 USB 開關或點擊停用時徹底回收系統行程與連接埠。
  2. **SettingsProvider 靜態合併遺漏防護 (Settings Hydration Deserialization Guard)**：`SettingsContext.tsx` 的 `fetchSettings` 原先以顯式屬性列舉方式合併後端設定，造成後端回傳之非列舉屬性（如 `companion_usb_enabled`、`telemetry_port`）在前端完成 `/api/settings` 同步後被靜默丟棄並重設為預設值。透過將 `defaultSettings` 與過濾後的 `data` 動態展開合併，消除了設定在網路來回傳遞時被截斷的隱蔽 bug。
  3. **Offcanvas 抽屜在窄視窗與自適應 CSS Grid 佈局修復**：`.companion-settings-content` 原先寫死 2 欄 Grid，在 320px 窄視窗下會將控制項壓縮至 140px 直列排版。透過 `grid-column: 1 / -1` 讓主開關與提示橫跨全寬，並在 `@media (max-width: 767.98px)` 下轉為單欄，同時確保 `.offcanvas.app-menu-drawer` 在小螢幕下獲得完整 `100vw` 寬度。
- **Evidence**：
  - 後端單元測試與契約測試：`companion_lan`（含 403 路由防護測試 `companion_setting_gates_block_disabled_subsystems`）、`config_contract`（含 `companion_settings_defaults_and_merge_behave_as_expected`）及全部 100+ 個 Cargo 測試全數通過。
  - 前端單元測試：`CompanionUsbControls.test.tsx`（4 測資）、`CompanionSettingsCard.localization.test.tsx`（6 測資）及全量前端 251 測試檔（2,025 測資）全數通過；`pnpm -C frontend run build` 與 TypeScript 編譯 0 錯誤。
  - 視覺審查備查：建立 `scripts/capture_companion_review.cjs`，在 headless Chromium 擷取 10 組核心／語系／尺寸矩陣，覆蓋日夜模式、多語在地化（zh-tw, en-us, ja-jp）與 320px 響應式佈局，完整產出 6 張實作截圖與 `manifest.json` 於 `docs/visual-review/companion-adb-lifecycle/`。
- **Skills**：`modular-refactoring`、`halfmoon-design-system`、`pr-author-maintainer`。
## 2026-11-10 / R34 MFD 儀表版面黑洞消除、邊緣避讓、MFD 顯隱控制與 LCD 檔位格式化修復（Vector as Antigravity）

- **Scope**：修復 Nissan Skyline GT-R R34 儀表風格（R34 MFD HUD Overlay）之 Tach/Speed 中央 ~350px 誇張黑洞、MFD 靠邊避讓間隙不足、專屬設定卡片缺乏 MFD 螢幕顯隱開關，以及時速表 LCD 顯示 `GN`、`GR`、`G—` 異常前綴等問題。採用 `halfmoon-design-system`、`pr-author-maintainer`、`ui-visual-review`。
- **Learning**：
  1. **HUD 複合儀表組幾何中心偏移收斂與動態避讓**：在包含主指針表、副儀表與附加多功能螢幕（MFD）的複合 HUD 中，儀表位置計算若將視窗寬度剩餘空間全數灌入中央偏移（`availableOffset`），在 1080p 等標準視窗下會使 Tachometer 與 Speedometer 之間拉開超過 350px 的不自然空洞。解法是建立自然的基礎表距偏移（`minOffsetBase = 136`, `preferredOffsetBase = 146`），並收斂右側外邊距（`screenMarginX = 8~14px`），使 MFD 在不超出螢幕空間的前提下自然靠邊，同時以夾限運算保證右側 Boost 增壓表與 MFD 螢幕之間擁有 >100px 的安全淨空。
  2. **專屬 HUD 子模組開關與全域 elements 解耦**：原先 R34 MFD 螢幕借用全域 `elements.showCenterInfo` 作為顯隱判斷，導致若在其他通用介面關閉中央資訊，R34 MFD 螢幕會連帶遭到隱藏。經使用者指示，將 MFD 螢幕狀態與 `showCenterInfo` 完全解耦，引進專屬的 `r34ShowMfd` 配置鍵，並於 Rust 後端、前端 `HudConfig`、`normalizeR34MfdConfig` 及 overlay `renderer.configure` 中將 MFD 顯隱改由 `r34ShowMfd` 獨立控制，徹底杜絕 `showCenterInfo` 對 MFD 渲染的任何副作用。
  3. **數位液晶檔位前綴之語義分離**：JDM 液晶時速表中的「G」字元代表 Gear，但空檔（`N`）、倒檔（`R`）以及未讀取狀態（`—`）具有全字語意，若直接固定拼裝會產生 `GN`、`GR`、`G—` 等混淆讀數。在 SVG 模板中將 prefix 拆為專屬 `<tspan id="r34GearPrefix">`，並在渲染邏輯中僅對正則匹配 `^[1-9][0-9]?$` 之數值前進檔給予 `G` 前綴，其餘狀態清空，達成兼顧 SVG 文字置中對齊與動態語義正確。
- **Evidence**：
  - PR `#649`：`fix(hud): resolve R34 MFD layout void and gauge rendering issues`。
  - 前端測試全數通過：`pnpm -C frontend run test r34_mfd`（6 檔案 171 測試）、全倉 Vitest（251 檔案 2025 測試）。
  - 生產環境構建通過：`pnpm -C frontend run build`。
  - 視覺審查證據保存於 `docs/assets/r34-mfd/` 並於 PR Body 提供 commit-pinned 圖片展示與 320px 窄幅／多語系／模式覆蓋。

## 2026-11-08 / 18 筆開啟 PR 全量審查、問題修復、無效死碼淘汰與視覺審查收斂（Gemini as Antigravity）

- **Scope**：審查並處理開啟中之全部 18 筆 PR（`#622`–`#639`），合入 16 筆有效 PR（含 7 筆直接審查合併、9 筆衝突消解／問題修復／視覺審查補齊後合併），並關閉 2 筆無實際產線價值之死碼 PR（`#629`、`#637`）。採用 `pr-review-evaluation`、`pr-author-maintainer`、`halfmoon-design-system`、`physics-tuning-math`、`telemetry-udp-protocol`、`github-security-audit`。
- **Learning**：
  1. **死碼組件識別與無效 PR 淘汰 (Dead-Code PR Triage)**：自主代理針對 `TuningSlider.tsx`（`#629`）與 `DynoChart.tsx`（`#637`）提交無障礙與在地化修正，但經全倉靜態引用追蹤，該二組件僅分別被早已未掛載於現有桌面與隨行路由的舊版 `TuningSliderGrid.tsx` 與 `CarParamsView.tsx` 引用（現行正式流程已由 `TuningView.tsx` 四步驟工作流與 `EngineCurveChart.tsx` 取代）。審查時必須先驗證目標組件是否存在於有效執行圖（Reachable Component Graph），對孤島死碼之修飾應直接附理由關閉，避免無謂增加維護負擔。
  2. **Modal 背景點擊穿透與安裝鎖定護欄 (`#623`)**：在 `ModalPortal` 雙層架構中，`.modal-dialog` 預設應保持 `pointer-events: none` 並僅在 `.modal-content` 設為 `pointer-events: auto`，若在 `.modal-dialog` 覆寫 `pointerEvents: 'auto'` 會攔截對話框兩側空白區域的 backdrop 點擊關閉事件；此外，`UpdateModal` 在 `status === 'downloaded'` 自動重啟倒數階段必須同時封鎖 `Escape` 鍵與背景點擊關閉，防止更新安裝流程遭意外中斷。
  3. **Canvas 同軸光環邊界內縮與主題指標色一致化 (`#627`、`#633`、`#639`)**：在 `TireRadar`、`EngineRpmDisplay` 與 `SuspensionBar` 等高頻 Canvas 組件導入同軸脈衝光環（Outer Halo Ring + Core Dot）與發光陰影（`shadowBlur`）時，必須將外圈光環半徑與描邊寬度納入可用繪圖半徑／座標夾限（如 `TireRadar` 之 `maxTR = Math.max(10, (radius - 6.6) * dpr)` 與 `SuspensionBar` 之 `markerY` 上下邊界夾限），避免極限 G 值或滿行程時光環遭畫布邊緣硬裁切；同時 `EngineRpmDisplay` 領航高光應統一使用 `theme.pointer` 而非寫死 `#ffffff`，確保亮色主題下具備足夠對比度。
  4. **Playwright 單一 Context 視覺審查穩定性與主題同步**：在受限沙盒環境擷取 16 組主題／語系／視窗尺寸視覺審查矩陣時，重用單一 `BrowserContext` 與 `Page` 並開啟 `--disable-dev-shm-usage` 可徹底避免多次啟動 Chromium 造成的 `/dev/shm` 記憶體耗盡；且切換主題時須同時同步 `localStorage.themeSettings` 與 `/api/settings` 回傳之 `theme: { mode, halfmoonCore, customCSS }`，待 `document.documentElement.dataset.bsTheme` 與 `dataset.bsCore` 對齊後再行截圖。
- **Evidence**：
  - 合入後端效能與安全 PR：`#622`、`#624`、`#626`、`#628`、`#630`、`#632`、`#634`、`#636`、`#638`。
  - 修復、補齊 `docs/visual-review/pr-{623,625,627,631,633,635,639}/` 視覺審查證據並合入前端 PR：`#623`、`#625`、`#627`、`#631`、`#633`、`#635`、`#639`。
  - 附完整說明關閉孤島死碼 PR：`#629`、`#637`，並透過全入口（`main.tsx`、`lite-main.tsx`、`companion-main.tsx`、`platform/hud.*.tsx`）靜態可達性分析，於 `main` 分支一併移除 21 個舊版孤島組件與孤立測試檔（`CarParamsView.tsx`、`DynoChart.tsx`、`AdjustabilityLimits.tsx`、`AdvancedGeometry.tsx`、`BasicCarInfo.tsx`、`CommonStyles.ts`、`ToggleSwitch.tsx`、`TuningSlider.tsx`、`TuningSliderGrid.tsx`、`ARBTuner.tsx`、`AppliedSetupTable.tsx`／`.test.ts`、`DifferentialTuner.tsx`、`DragTestSection.tsx`、`DriftModeGuidance.tsx`、`RecommendationComparisonPanel.tsx`／`.test.tsx`、`Step2GearboxSetup.tsx`、`SuspensionTuner.tsx`、`SteerBar.tsx`、`utils/qrCode.ts`），保留仍由 `Step1GoalSetup.tsx` 與 `CarParamsContext.tsx` 消費之 `EvModeSwitch.tsx` 及 `dynoQuality.ts`。
  - `main` 分支 Rust 後端測試、前端 Vitest 測試、`pnpm -C frontend run build`、`cargo fmt --check`、`check_repo_path_case.py` 與 `git diff --check` 全數通過，開啟中 PR 數量歸零。

## 2026-11-06 / 60Hz UDP 接收熱迴圈之 SocketAddr 零拷貝與度量收集器零配置（Bolt as Antigravity）

- **重現與效能瓶頸**：在 60Hz+ UDP 遙測接收熱迴圈 (`receive_udp`) 中，每個資料包呼叫 `source.to_string()` 將 stack 上的 `SocketAddr` 格式化並配置堆字串；在 `Metrics::parsed` 內部，使用 `entry(schema.into())` 與無條件 `self.last_schema = Some(schema.into())` 每幀重複配置堆字串，且在 `App::process` 中每幀對 `stages.entry(name.into())` 進行堆配置。在 60Hz 高頻運作下，每小時在持有 `app.metrics` Mutex 臨界區內產生超過 1,080,000 次冗餘堆積配置與釋放，造成高頻接收鎖競爭與記憶體配置器壓力。
- **處理**：
  1. 將 Copy 類型的 `SocketAddr` 直接傳入 `Metrics::parsed` 並以 `Option<SocketAddr>` 保存，徹底消除 `source.to_string()`。
  2. 在 `Metrics::parsed` 與 `Metrics::stage` 改用 `&str` 透過 `get_mut` 查詢，命中時就地累加，僅在初次插入或值改變時進行堆配置，實現 steady-state 零堆配置。
  3. `WheelOnRumbleStrip` 改以 `vec![Value::from(i32_at(...)), ...]` 直接展開 4-元素陣列，消除 Range iterator 與動態 collect 開銷。
- **驗證**：新增 `test_diagnostics_metrics_parsed_zero_alloc_hot_path_and_stage_update` 契約測試通過，`cargo check` 通過，`git diff --check` 通過。
- **Skills**：`telemetry-udp-protocol`、`pr-author-maintainer`。

## 2026-11-05 / 60Hz 遙測處理迴圈之 Settings 零拷貝與 RaceRecorder 冗餘 Map 移除（Bolt as Antigravity）

- **重現與效能瓶頸**：在 60Hz+ 遙測處理工作執行緒 (`App::process`) 中，每幀呼叫 `self.config.settings()` 會持有 Mutex 並深拷貝整個 `serde_json::Value` 樹；緊接著傳入 `engine.race.update_settings` 時，`RaceRecorder` 又會將整個 `settings.as_object()` 二次深拷貝至 `self.settings: Map<String, Value>`。然而 `self.settings` 在整個 `RaceRecorder` 中僅用於讀取單一布林值 `race_recording`，而該值早已儲存於 `self.config.race_recording`。在 60Hz UDP 高頻環境下，每小時產生超過 430,000 次完全冗餘的堆積記憶體配置與回收 (heap churn)。
- **處理**：
  1. 在 `ConfigService` 採用 `Mutex<Arc<Value>>`，提供 `settings_arc(&self) -> Arc<Value>`，以 O(1) 原子計數提供 60Hz 遙測工作者共享不可變設定，同時保留 `settings(&self) -> Value` 確保向後相容。
  2. `App::process` 改用 `self.config.settings_arc()`，徹底消除每幀深拷貝。
  3. `RaceRecorder` 移除完全無用的 `self.settings: Map<String, Value>` 欄位與 `self.settings = m.clone()`，直接於 `update_settings` 就地更新純量組態。
- **驗證**：新增 `settings_arc_provides_zero_copy_atomic_sharing` 與 `race_recorder_settings_update_in_place_without_cloning` 單元測試，`config_contract` 與 `telemetry_contract` 全數通過，`cargo check` 通過。
- **Skills**：`telemetry-udp-protocol`、`pr-author-maintainer`。
## 2026-11-05 / 音響整面向量重繪退回原素材（Codex as Codex）

- **使用者回饋**：#541 的 Pioneer DEH-P835R、Alpine CDA-7848／CDA-9815RB 整面重繪未通過視覺審查，要求回退；其他面板僅允許有相同向量來源佐證的局部元素替換。此回饋取代先前將整面向量化當作改善的判斷。
- **處理**：九款全部改用原有 *_clean.png，逐一確認與 ff6baf5b 位元組相同。保留該版矩形及材質 alpha 處理，靜態圖層只在切換型號時更新，動態 Canvas 與設定不變。未啟用局部替換；現有 SVG、品牌來源與正規化安全修復僅保留歷史備查／回歸。
- **學習**：有來源的商標不代表整面重繪忠實；字型重排、點陣描摹及手工重建不能宣稱為相同原生向量。局部替換須確認圖形、比例、年代／版式、配色與位置，缺少證據就保留原圖，細則見音響 assets/README.md。生成器及像素契約通過不能代替使用者視覺審查。
- **驗證**：完整前端 1,939 passed／1 既有 skip，TypeScript／Vite build 通過；獨立瀏覽器 336 組版面、90 次 fixture 保存、66 張擷取、零 page errors／非預期 API。九款完整底圖 RGB、原生尺寸及材質 alpha 檢查通過，未載入 SVG。更新設定頁與九款共 19 張圖及來源雜湊，供重新視覺審查；未做真實音訊、遊戲、原生跨螢幕或讀屏驗收。
- **Skills**：halfmoon-design-system、pr-author-maintainer。

## 2026-11-04 / 介面 PR 截圖與視覺備查成為共通規範（Codex as Codex）

- **規範來源**：使用者明確要求未來所有介面調整 PR 都以截圖展示改動並保存視覺審查備查，隨 #541 提交。AGENTS 設必要交付門檻，詳細契約集中於 rules/ui-visual-review.md；UI 架構、Halfmoon、作者／審查技能與 PR 範本以連結引用，不各自維護覆蓋矩陣。
- **內容**：Body 嵌圖、各頁／分頁／新增樣式覆蓋、跨設計系統日夜及窄幅代表圖、可追溯的版本／環境／資料／重現紀錄；明確區分 fixture、原生、遊戲及讀屏驗收。變更介面須更新圖片，文件後續提交可註明版本後沿用。
- **本次交付**：只有規範文件變更，#541 介面仍與 4085520b 相同，沿用該版本的 19 張圖與測試紀錄；不重拍或重跑產品測試。檢查 canonical skill ID／索引、修改文件的相對連結與路徑大小寫、PR Body 格式及 git diff --check。
- **Skills**：agent-governance-audit、pr-author-maintainer。

## 2026-11-04 / 音響 X／Y 位移拉桿與對齊限制（Codex as Codex）

- **變更**：音響位置改用共用 HudRange，X 正值向右、Y 正值向下；左／上對齊的對應軸下限為 0，右／下上限為 0。每次 1 px，保留既有 4000 px 距離範圍、鍵盤方向鍵與 Home／End、即時保存及隱藏時設定。
- **相容學習**：UI 的螢幕 X／Y 不等於持久化的向內／沿邊位移。以純函式 read／write 投影保留 audioHeadOffset、audioHeadCenterOffset，不修改 Rust 或 renderer。切換對齊前先讀 X／Y，再按新邊緣限制值並寫回；直接沿用正的向內距離會讓右側 X 語意相反，直接交換儲存欄位也會誤換兩軸。
- **驗證**：新增 10 項純函式契約（四邊舊設定往返、方向限制、跨軸對齊與範圍），完整前端 1,939 passed／1 既有 skip，TypeScript／Vite build 與 diff check 通過。獨立瀏覽器重跑 336 組版面與真實 launcher 的四邊向內移動、0 界限、保存重載，90 次 fixture 保存／66 張擷取／零 page errors 與非預期 API；重新選用 19 張圖，三設計系統日夜設定頁展示靠右 X 上限 0。沿用隔離模擬音訊，不作為原生、遊戲或讀屏驗收。
- **Skills**：halfmoon-design-system、modular-refactoring、pr-author-maintainer。

## 2026-11-04 / HUD 與共用工作區樣式對齊（Codex as Codex）

- **重現**：HUD 使用滿版 `card-header`，與 Tune 的內縮面板標頭不同；Swiss 的標頭 token 會清除 header padding，讓標題貼邊。內容再加一層 `p-3` 也與 AppShell 留白重複。
- **處理**：改用共通 `glass-panel`、`workspace-panel-header` 與 `workspace-section-heading`，遙測卡片共用 `HudSettingsSection`；保持各設計系統 token，不另建 HUD 配色。移除重複水平 padding 與樣式設定頂端分隔線。
- **學習**：裸面板 fixture 會漏掉 AppShell 留白與 app-scoped 標題規則；視覺驗證須掛載正式外框並從實際導覽進入，還要附同主題既有頁面供比較。
- **驗證**：正式 AppShell 的 252 組版面／互動檢查、45 張瀏覽器截圖與零 page errors；完整 Vitest 1,862 項通過、1 項既有跳過，TypeScript／Vite build 通過。三套設計系統日夜圖及 Tune 參考見 [截圖來源與對照](../docs/frontend/hud-settings-screenshots/README.md)。本次為隔離瀏覽器資料，未重跑原生、遊戲或讀屏驗收。
- **Skills**：`halfmoon-design-system`、`huge-component-refactoring`、`modular-refactoring`、`pr-author-maintainer`。

## 2026-11-04 / HUD 分頁與保存邊界（Codex as Codex）

- **處理**：共用工具列加有序分頁定義；面板常駐掛載並各自持有捲動容器，`hidden` 排除不可見控制項。面板使用窄型別設定與巢狀局部 `HudConfigPatch`，既有 runtime 繼續唯一管理串行寫入與重試。
- **學習**：`SettingsContext.t` 在英文模式回傳原 key，因此分頁翻譯鍵須採英文顯示文字；只添加 en-us 字典的抽象 key 仍會原樣顯示。重設驗證須等待完整元素設定與同步完成，不能只以部分 top-level 值判定整份保存已穩定。
- **草稿邊界**：只測空白草稿會漏掉「有效數字因切頁失焦而提交」；瀏覽器回歸已重現多一次保存。數值及 ST8100 閾值欄位辨識焦點移往分頁時不提交，保留 Enter／一般失焦語意。
- **驗證**：前端 1,862 項通過／1 項既有跳過，TypeScript／Vite build；252 組版面矩陣與六種專屬表單三語 320px；R34、LFA、ST8100 獨立瀏覽器契約；Windows 隔離資料原生啟閉、主儀表顯示即時套用及雙螢幕移動。詳見 [控制項對照與驗證紀錄](../docs/frontend/hud-settings-workspace.md)。未執行遊戲或 Narrator／NVDA 驗收。
- **Skills**：`halfmoon-design-system`、`huge-component-refactoring`、`modular-refactoring`、`cross-agent-collaboration`、`pr-author-maintainer`、`computer-use`。#541 更新與 Audio Head 獨立縮放另案處理。

## 2026-11-03 / Tune 保存與計算 pending 的 UI 邊界（Jonas as  Codex）

- **重現**：Step1 數值輸入觸發 workflow 計算；pending 的 unavailable readiness 被誤當缺少有效車重，block alert 插入、頁首導引移除與預覽縮短共同造成位移。原生 WebView2 延遲三秒回覆即可穩定重現，並非自動保存。
- **處理**：換頁共用車輛參數保存與版本檢查；相同快照防重複、保存期間的新編輯保留 dirty，失敗保留原頁供重試。計算狀態使用既有頁首區域，導引保留空間；預覽只保留幾何高度，舊值立即離開 DOM，不能用 stale readiness 繼續操作。
- **證據**：原生檔案鎖重現保存失敗／解除後重試、API 讀回與鍵盤返回；測試及截圖見 `docs/frontend/tune-save-navigation-591.md`。UIA 與 DOM 回歸不等同實際讀屏朗讀理解，Issue 保留該驗收。
- **Skills**：`halfmoon-design-system`、`huge-component-refactoring`、`pr-author-maintainer`、`cross-agent-collaboration`、`computer-use`、`ponytail`。

## 2026-11-03 / App Menu 初始焦點的測試前提（Jonas as  Codex）

- **重現**：選單外層 ref 同時包含 trigger；使用者已聚焦 trigger 時，contains(activeElement) 不能判定焦點是否已進入選單。未先 focus 的合成 keydown 測試會漏掉這個入口。
- **處理／驗證**：以實際 menuitems 判斷既有焦點；ArrowDown／Enter／Space 的 focused-trigger 案例修正前 3 項失敗，修正後連同 ArrowUp 排程與循環／Home／End／Escape 共 4 項通過。這是 DOM 鍵盤契約，不是實機讀屏驗收。
- **Skills**：`halfmoon-design-system`、`pr-author-maintainer`、`pr-review-evaluation`、`cross-agent-collaboration`、`ponytail`。

## 2026-11-02 / Tune 目標草稿與換頁提交邊界（Bagley as Dot）

- **Learning**：Step1 的選單編輯 baseline 草稿；正式底盤、ICE 齒比與 snapshot 共用 workflow goal。只替換頁按鈕加儲存不能提交目標，且 async save 完成時必須重查目前草稿，避免舊 handler 跳過新選擇。
- **處理（#592）**：保留明確 Apply／Cancel；未套用的不同目標阻擋 Next、Save & Proceed、tabs 與導引入口，頁首顯示已套用／草稿目標並可保留舊目標。返回 Step1 仍可用。不修改 Rust 公式或基準欄位套用語意；跨步驟儲存語彙另由 #591 追蹤。
- **驗證範圍**：Provider／View 模擬傳輸 regression 覆蓋三模式、非 Road 已套用目標、取消後晚回覆、儲存期間編輯目標；僅驗證 UI／請求契約，不代表遊戲實測。完整測試與 build 數據記錄於 PR Body。
- **Skills**：`pr-author-maintainer`、`halfmoon-design-system`。

## 2026-10-30 / 自主排程代理陣容擴充與 Jules 委派規範正式棄用（Gemini as Antigravity）

- **Scope**：更新專案合約驗證腳本 `.agents/skills/jules_coding/scripts/validate_jules_intake.py`、合約測試 `tests/test_jules_intake_contract.py`、`.jules/README.md`、`.agents/AGENTS.md`，並正式標記 `jules_coding` 為已棄用。同時初始化 `.jules/mechanic.md` 與 `.jules/vector.md`。
- **Context & Architecture Decision**：
  1. **Jules 外部委派機制棄用**：專案歷史上的 Google Jules 外部委派與收件流程，已全面由 Antigravity 本地自主排程代理陣容取代。原 `jules_coding` 技能標註為 Deprecated 僅保留歷史相容。
  2. **代理陣容細化與職責分工**：
     - `Bolt` (00:00)：極致高頻效能與 React memoization。
     - `Palette` (01:00)：微體驗 (Micro-UX) 與無障礙 (a11y) 拋光。
     - `Sentinel` (02:00)：漏洞防禦與敏感資料保護。
     - `Narrator` (03:00)：多語系在地化抽取與 `lang/*.json` 對齊。
     - `Mechanic` (04:00)：純函式底盤與齒輪比物理演算法、金標契約維持。
     - `Vector` (05:00)：HUD 賽車儀表板與 Canvas 2D 高頻渲染（零每幀物件配置、發光順序保護）。
  3. **階梯式改動預算模型 (Tiered LOC Budget)**：打破單一硬性 `< 50 行` 限制，改採「核心生產代碼 50~90 行 + 測試/語系字典 60~150 行 + 核心檔案 ≤ 3 個」之雙軌預算，避免代理為達標而被迫閹割單元測試。
- **Evidence**：
  - `validate_jules_intake.py` 納入 `mechanic` 與 `vector` 規範別名與日誌對照。
  - `pytest tests/test_jules_intake_contract.py` 21 項測試 100% 通過。
  - 全域 `pytest` 32 項測試 100% 通過。
  - `ruff check` 檢查無任何違規。

## 2026-11-02 / #594 手動終傳比等價重配（Bagley as Dot）

- **Scope**：採用 `physics-tuning-math`、`modular-refactoring`、`halfmoon-design-system`、`pr-author-maintainer`；Rust owner 與 workflow、Step3 請求 UI 及 context-scoped 草稿。未合入歷史分支的 TypeScript 公式。
- **Learning**：先取整縮放倍數會吞掉 FD 的 `.01` 編輯；逐檔取整後也可能越界或重合。從每次合格證據重算的不可變原始總比枚舉合法 FD 格點，才能同時保留範圍、嚴格順序及可解釋容差。保存的是請求，重播時仍由後端重建原推薦，不能把前一次已取整結果當成 baseline。
- **Boundary**：現有 capability owner 並不知道遊戲齒比上下限；新入口要求 `user-observed` 範圍及 `.01` 步進確認，不拿 AEGO 模型先驗冒充遊戲範圍。正式契約與實機缺口見 [ratio-balance-v1](../docs/tuning/ratio-balance-v1.md)。

## 2026-10-12 / Companion 橢圓背景與 Rhine 導覽（Codex as Codex）

- **Scope**：由 main `c1e86317` 建立 `codex/issue-485-native-theme-parity`；採用 `halfmoon-design-system`、`pr-author-maintainer`、`cross-agent-collaboration`。限原生 Halfmoon background、Rhine marker／underline 與相應測試／[差異矩陣](../docs/frontend/companion-native-theme-parity/README.md)，不改 Gradle、release、CI、字型或 bridge。
- **Learning**：CSS corner ellipse 的 farthest-corner 半徑為 `width×√2`／`height×√2`，需要兩軸獨立縮放；日間 135deg 也不能用矩形端點對角線冒充固定角度。原生頁各自繪製背景會重新定位 anchor；只在 shell 繪製並隱藏已掛載的 WebView pixels，可避免 alpha 面板露出舊 document，無需重建 WebView。alpha 並非輸入／焦點／accessibility 隔離，相關裝置驗收仍需實測。
- **Motion**：已核對 Compose 1.9.4 的 WindowRecomposer sources，其 coroutine context 會動態接收 `ANIMATOR_DURATION_SCALE`。Rhine tween 沿用此倍率，不另讀 Settings、不重複乘 duration；animation State 只在 draw 讀取，marker／underline 不改文字或量測。
- **Evidence**：本地完整 Vitest 1,785 passed／1 skipped、TypeScript／Windows profile production build 通過；Gradle protocol 5 tests 通過。Kotlin 2.2.21／Compose compiler、實際 Android AAR 與 android-all 的 JVM 編譯及 theme／ThemeSession 22 tests 通過（shell compile-only 使用 Activity enums／BuildConfig／R 的最小 stubs；不是 MainActivity／Android Gradle build）。獨立 reviewer 核對 CSS、實際 1.9.4 sources、分層與文件，無阻塞 findings；最終 published head／CI actual checkout／tree 結果保存於 Draft PR，不引用舊 main CI。
- **Boundary**：本地 Android unit／lint／assemble 因 SDK location not found 未執行，未下載 SDK 或接受新條款。MiSans 原始資產／授權與 Halfmoon backdrop blur 均明列殘留，不作永久降級決定。Android／WebView／TalkBack／native＋Web 同框／GPU／實機矩陣全部 NOT_RUN；純 JVM、前端或 APK 建置均不代替裝置驗收。

## 2026-10-12 / Issue #487 正常保存車輛離線入口（Codex as Codex）

- **Scope**：從 main `c1e86317` 建立 `codex/issue-487-offline-vehicle-selection`；採用 `cross-agent-collaboration`、`halfmoon-design-system`、`huge-component-refactoring`、`modular-refactoring`、`pr-author-maintainer`。不寫入 Jules 分支、Rust evidence／新底盤模型或 CVT 面板。
- **Learning**：同一 carId 的 saved→live 切換也需要 generation；只依 ID 或 loadedCarId 相等會讓較早的 profile／dyno 回覆污染新選取。同步 render 隱藏舊 profile，再依 generation 接受 normalize 回覆，可守住 A→B→A。
- **Evidence**：12 個 actual-provider synthetic tests；完整 Vitest 1,797 passed／1 skipped、TypeScript／Vite、Cargo default／no-default-features、fmt／Ruff／版本／路徑／diff checks。獨立審查重現同 ID 舊 evidence 分析 ready 但 recommendation 不可用的提示缺口；補上三語 review-only 原因與完成後分析測試，不放寬既有 stale owner。
- **UI／Boundary**：390px 繁中／英文七核心 × 日夜 28 組正常 selector 操作；兩份合成 profile 前後 hash 不變。DB11／2527 原始資料未提供，qualified tire card／真實 provenance／A/B／遊戲與原生 GUI 均 NOT_RUN。詳細契約與工作樹證據見 [離線選車](../docs/frontend/offline-tune-selection.md)。

## 2026-10-12 / 底盤 PR 的既有 CI 阻擋修復（Mihaly as Codex）

- **Scope**：沿用 `pr-author-maintainer`、`ponytail`、`halfmoon-design-system`；修復 PR #515 從 main 繼承的 Ruff 排序及 R34 間距失敗，不調整底盤定案。
- **Learning**：本地 Ruff 0.16.8 通過不代表 CI 0.17.0 通過；`tomllib` 應與其他標準庫 import 同組，使用 CI 相同版本確認。R34 輔助表中心距 160 小於兩個模組半徑之和 114 + 54，僅檢查中心左右順序會漏掉交疊；間距由半徑加少量留白推得，並同步保留完整外緣給 MFD。
- **Evidence**：CI `38153407046` 的 I001 與 `38153406990` 的 outside-left/right 斷言重現。原有瀏覽器防重疊斷言保留，單元測試補回同一外緣關係；本機 1280×720 實際 HUD 的兩側間隙均約 1.61 px、右輔助表至 MFD 約 16.02 px。Ruff 0.17.0 check／format 與維護工具 53 項測試通過。
- **Boundary**：R34 為瀏覽器幾何與 fixture 驗證，不是遊戲或 Windows 原生 HUD 驗收；中央安全區與 MFD 右側錨點沿用既有設計。

## 2026-10-11 / 底盤彈簧防溢出截斷與小數邊界保護（Gemini as Antigravity）

- **Scope**：採用 `physics-tuning-math`、`modular-refactoring`；修復 2008 Subaru Impreza WRX STi（Car ID: 1060）等帶有小數上限之車型在底盤調校中因四捨五入進位溢出滑桿上限之問題。
- **Root Cause & Learning**：
  1. **截斷與進位順序錯置**：`r1(clamp(val, min, max))` 在數值達到或觸頂邊界時，四捨五入至小數點一位的運算可能向上進位（例如 `15.556` 進位為 `15.6`）。當上限由英制轉換而來（如 871.1 lbs/in = 15.556 kgf/mm），推薦值 `15.6` (873.6 lbs/in) 將突破使用者與遊戲實機的滑桿上限（871.1 lbs/in），並在 `baseline.rs` 中被判定為 `value-outside-range`。
  2. **防溢出截斷機制（Anti-Overflow Clamping）**：實作 `clamp_round` 純函數，當進位結果 `rounded > max` 時向下安全取整至 `(max * 10.0).floor() / 10.0`，反之下探時向上取整至 `ceil()`，嚴格保證輸出值收斂於 `[min, max]` 區間內。
  3. **基準容差保護**：在 `baseline.rs` 引入 `1e-4` 浮點比對容差，避免浮點精度微小誤差造成誤判出界。
- **Evidence**：
  - 新增 `tuning_contract.rs::fractional_spring_bounds_never_overflow_max` 測試通過。
  - 後端 `mechanical_contract`、`baseline_preview_contract`、`workflow_calculation_contract` 測試全數通過。
  - 前端 Vitest 207 個測試檔、1,780 項單元測試全數通過。
  - `git diff --check`、`cargo fmt --check`、`uv run ruff check .` 全部通過。

## 2026-10-10 / source-map-js 間接依賴安全修補（Mihaly as Codex）

- **Scope**：採用 `github-security-audit`、`pr-author-maintainer`；針對 [GHSA-68fv-2mgg-jv7q](https://github.com/advisories/GHSA-68fv-2mgg-jv7q)，只將 css-tree 3.2.1 與 PostCSS 8.5.23 的 source-map-js edge 移至鎖檔既有 1.2.2，移除無引用的 1.2.1 區塊。父套件官方範圍皆為 `^1.2.1`，未改 importer、父版本、override、產品 API 或 audit policy。
- **Learning**：鎖檔同時存在修補版本仍可能經其他父節點到達舊版本；需以完整依賴圖與原始 audit 驗證。現行 CI 將 audit 非零結果轉成 warning，因此 job success 本身不代表 audit 無警告。
- **Evidence**：Node 24.13.0／pnpm 11.27.0 的 frozen install 與 `why` 通過，依賴圖只剩 source-map-js 1.2.2；直接 `audit --json` exit 0，advisories 為空、各嚴重度皆為 0。Vitest 1,774 passed／1 skipped、TypeScript／Vite Windows build、Cargo locked 204 passed／3 ignored、Rust fmt 與 diff check 通過；前端 build 先於 Cargo。
- **界線**：audit 僅為本次鎖定依賴圖的即時結果，沒有極大 offset DoS、完整安全稽核或實機驗收宣稱；未手動解除 alert。後續同步主線仍須 fresh exact-head CI 與合併後 dependency graph 確認。

## 2026-10-10 / PR #504 CVT 審查契約與 Companion 修補（Codex as Codex）

- **新審查重現**：新增四個 Rust fixtures，於修補前重現 canonical `is_electric` 漏判 EV+CVT、重複／衝突拼字仍可保存、等長窗先 dense 後 sparse 掉成 7 samples、fractional byte controls 被接受；兩個 mounted Companion tests 重現 Engine target 缺失與要求 CVT 執行已停用的 ICE measurement。
- **Rust owner**：qualification／save 改用既有 `TuningCarParams` serde 語意，兩種合法動力拼字共用結果，重複／衝突欄位明確拒絕。最長窗同時長時選較多 samples，保留排除幀邊界與 strictly-longer sparse policy；byte controls 只接受有限範圍內整數，不改原始單位或四捨五入。
- **Companion**：共用 `companion-engine` 外層 section，CVT／discrete 導航均實際 scroll 到目前 panel。Gearing 使用既有 CVT unavailable 訊息，即使收到 stale discrete gearing 也不顯示數值／要求 ICE measurement。未改 Step1 或語系檔，未混入其他 PR。
- **驗收界線**：新增測試全為 synthetic／DOM 契約，沒有新物理公式、真實 CVT capture 或 solver 完成宣稱。保存／workflow 的合法與拒絕結果由產品 HTTP 入口驗證；日期 Journal 條目全部保留。
- **最終 Gate**：Cargo default 196 passed／2 ignored、no-HUD 188 passed／2 ignored（含 doctest），CVT 專項 13 tests；Vitest 198 files／1,748 tests passed、1 skipped。TypeScript／Vite、Rust binaries build、Clippy all-targets（既存 warnings）、兩個 manifest fmt、Ruff check／format、版本／路徑大小寫與 diff check 通過。
- **整合紀錄**：重新讀取 Issue comment `6093430484` 與 review `5477593015`；cold-read thread 已由 Reviewer 解除，本輪不 resolve 他人 thread。review `5477570385` 對先前 #499／#504 heads 的 read-only merge-tree 報告六項內容衝突（Rust workflow、tuning README、TuneSessionProvider、TuningView 與兩個 EV／workflow transport tests）。待其中一支另經授權合併後，後者需保留 setup/evidence invalidation 與 CVT 排除兩組保護並跑 fresh CI；本輪僅記錄，未 merge／rebase 其他分支。

## 2026-10-10 / PR #504 saved CVT cold replay 唯讀修補（Codex as Codex）

- **審查與重現**：`SavedCvt` 未沿用 saved ICE／EV 的缺庫檢查，`Connection::open` 在 cold CLI／MCP 失敗查詢前會留下零位元組的 `telemetry_sessions.db`。新增兩個契約測試於修正前均失敗，精確重現資料夾由空變成新 DB。
- **最小修正**：先確認既有 DB，再以 SQLite read-only flags 查詢 `cvt-evidence/v1`，避免檢查後移除 DB 的情況建立新檔。原本 RoadStore 寫入路徑保留；僅共用既有文件查詢／kind 驗證。
- **測試邊界**：CLI／MCP 各驗證缺庫、零位元組、損壞內容、有效 SQLite 但沒有 road table 四種錯誤，執行前後完整檔案清單與每檔位元組相同。正常 HTTP／MCP／CLI 保存重播仍一致，且主 DB 位元組不變；SQLite read-only WAL reader 的輔助檔生命週期不等於寫入 evidence，不能對仍可改動的 live DB 使用 `immutable=1`。參考 [SQLite WAL 官方文件](https://www.sqlite.org/wal.html#read_only_databases)。
- **本地 Gate**：完整 Cargo default 192 passed／2 ignored、no-HUD 184 passed／2 ignored（含 doctest）；CVT 專項 9 tests。Vitest 197 files／1,746 tests passed、1 skipped；Rust binaries build、Clippy all-targets（既存 warnings）、兩個 manifest fmt、Ruff check／format、version consistency、tracked path case 與 diff check 通過。前端 source 無變動，沿用首版通過的 TypeScript／Vite build。
- **範圍**：同一 foundation 專用分支；未混入 #498／#499／#501，未增加 CVT solver 或變更 ICE／EV 演算法；所有既有 Journal 日期條目保留。

## 2026-10-10 / Issue #434 CVT 能力分流與 Rust evidence foundation（Codex as Codex）

- **來源／範圍**：`local`／`verified`；依審查留言 `6093430484` 從遠端 main `d4e0fe3762c613240f7d6902d07edcb212aa5926` 建立 `feat/issue-434-cvt-foundation`。採用 `physics-tuning-math`、`telemetry-udp-protocol`、`modular-refactoring`、`halfmoon-design-system`、`pr-author-maintainer`。不混入 PR #498／#499；Ruff 0.17 的主線 I001 僅修正 `scripts/validate_version_consistency.py` import 排序。
- **Learning**：動力類型 `isElectric` 與明確 `transmission`／能力各自保存；缺少新欄位維持 ICE／EV 序列化、依賴 key 與 capture replay。CVT 不從車名或一／兩檔推斷，也不進 ICE／EV collector 或離散齒比 solver。前端 A→B→A／延遲回覆與舊伺服器皆需 fail closed。
- **Evidence**：`cvt-capture/v1` 保存 raw JSON、來源與未知 null 時間／版本；`cvt-qualification/v1` 只做有界的資料安全檢查。保存 `cvt-evidence/v1` 後各入口重新驗證 raw，不信任舊 summary。新增 variant 後，CLI 的 saved-evidence 路由也必須新增 `SavedCvt`，否則 HTTP／MCP 可讀的 capture 在 CLI 會誤判 wrong mode；HTTP／MCP／離線 CLI 一致性測試已重現並修正。
- **驗證順序**：Rust `build.rs` 會產生 frontend dist 的 `include_bytes!` 路徑；前端重建與 Cargo doctest 不可並行，否則舊資產消失導致 doctest 編譯失敗。本次依序完成前端 build 後重跑完整 Cargo，包含 default／no-default-features 的 doctest 全數通過。
- **最終本地 Gate**：Cargo default 190 passed／2 ignored、無 HUD 182 passed／2 ignored；CVT 專項 7 cases（全部 synthetic）。Vitest 197 files／1,746 tests passed，另有 1 skipped；TypeScript／Vite、Rust binaries build、兩個 manifest 的 rustfmt、Ruff check／format、版本一致性、tracked path case、`git diff --check` 通過；維護工具 49 passed／4 skipped。Clippy all-targets 通過但仍有主線既存 warnings，本次 CVT 模組無新增 warning。
- **界線**：沒有真實 CVT capture、專用 live recorder、已校準 ratio preview 或 solver；所有 CVT gearing／recommendation 為 null，測試只能證明契約安全與舊 ICE／EV 不退化。固定／模擬檔位及 EV+CVT 保持 unsupported。真實 capture、限位來源、不可達目標與可套用 solver 的後續驗收見 [CVT foundation 文件](../docs/tuning/cvt-foundation.md)；Issue #434 保持 open，不 merge／release。

## 2026-10-07 / 遙測錄製管線解耦、計時賽修整邊界與 MoTeC 標記契約（Gemini as Antigravity）

- **Scope**：解決 PR #495 審查（Issue #484）由 Codex as Codex 提出的 13 項回歸問題。採用 `pr-author-maintainer`、`pr-review-evaluation`、`telemetry-udp-protocol`、`modular-refactoring`。
- **Learning**：
  1. **IsRaceOn 訊號不可靠性與錄製解耦**：遊戲遙測中的 `IsRaceOn` 旗標在自由漫遊及特殊賽事中經常不穩定。UDP 封包解析器與 `RaceRecorder` 絕不可將其視為封包有效性或起錄之 gate；計時賽與漫遊自訂路線起錄獨立於常規賽事開關。DragRecorder 透過追蹤起跑時的 `started_with_race_on` 狀態，使漫遊模式（`IsRaceOn == 0`）下的加速測試不再首幀誤判終止，同時完全保留常規賽事結束停止契約。
  2. **計時賽未閉合尾圈與通過時間契約**：計時賽停止時，最後一圈未通過起點閉合之殘留樣本必須自動排除於分析、最快圈速與預設匯出，維持零有效圈時不捏造圈速；圈速計算必須以相鄰起點通過事件之精確時間差為準，而非圈內樣本的 observed_span。
  3. **起點防抖與高速穿球檢測**：起點門檻採用磁滯半徑 (hysteresis) 與進入狀態追蹤，車輛停在門內時武裝起錄需等待離開後再次進入；後續高速閉圈採用線段相交球體演算法，確保兩端點皆在球外的高速幀能正確判定閉圈。
  4. **MoTeC .ld 與 .ldx 標記軸對齊與完整圈過濾**：LD 匯出以首個有效樣本重設為 0 秒起點，當遙測點經過修整時，.ldx 標記必須隨修整視窗之起始時間偏移並排除超出 log 長度之標記；且僅有 `complete == 1` 的有效圈才計入 Total Laps 與最快圈速。
  5. **自訂路線匯入原子性與格式驗證**：批次匯入自訂路線前先執行完整校驗（包含 schema 版本、UUID 格式與 roaming 終點座標），並以單一 SQLite 交易保存，避免部分成功造成資料庫髒讀。
- **Evidence**：
  - 新增 `pr495_review_regressions.rs`（16 個專項回歸測試）全部 passed。
  - 後端 `cargo test --locked --manifest-path backend-rust/Cargo.toml` 全部 passed。
  - 前端 Vitest `pnpm -C frontend run test` 196 檔案／1,730 測資全數 passed。
  - 前端 `pnpm -C frontend run build` 通過。
  - `cargo fmt --check`、`uv run ruff check .`、`git diff --check` 通過。

## 2026-10-07 / 多 PR 並行合併與 Jules 非同步協作護欄（Gemini as Antigravity）

- **Scope**：依序審核、修復並合入 PR #490、#488、#492 及 #491。採用 `pr-author-maintainer`、`pr-review-evaluation`、`cross-agent-collaboration`。
- **Learning**：
  1. **多 PR 文件追蹤衝突 (Journal Footprint Collisions)**：不同任務的 PR（如 PR #488 與 PR #492）若皆在 `.jules/bolt.md` 等歷史日誌檔尾部新增條目，會發生同位衝突。依事件日期排序（如 2026-10-04 先於 2026-10-06）循序合併與 rebase 能完整保留多 Agent 的經驗紀錄。
  2. **Jules 自動響應與本地 Worktree 漂移**：Jules 處於非 Reactive Mode 時，任何對 PR 的留言均可能觸發 Jules 重新建置並推動 commit。若 Jules 之雲端容器未即時 fetch 主線最新 merge commit，可能在舊 tree 上覆寫已合入之檔案。協作時若需手動介入修復 PR，應建立乾淨分支直接以 `origin/main` 為 base 挑出目標變更，並以 `--force-with-lease` 推送至目標分支，確認 HEAD SHA 與 diff 範圍完全吻合。
  3. **Rust 格式合約 (rustfmt in CI)**：PR #491 修正例外外洩時因長字串方法鏈超過寬度觸發 CI `cargo fmt --check` 失敗；提交前必須嚴格以 `cargo fmt --manifest-path backend-rust/Cargo.toml -- --check` 驗證。
- **Action & Result**：
  - 修復 PR #491 格式，通過全部 Rust 契約與單元測試。
  - 先後依依賴與無衝突原則依序 squash merge PR #490、PR #488。
  - 在 PR #492 中解決 `.jules/bolt.md` 衝突並跑通全部前端 Vitest，合入 PR #492。
  - 待 PR #491 CI 靜態檢查、Rust Backend Contracts、Vitest 通過後，順利合入 PR #491。
- **Evidence**：前端 195 測試檔／1,717 測資、Rust 後端 11 個契約測試套件全數 passed；`ruff check`、`ruff format --check`、`git diff --check` 通過；所有開源 PR 清空並收攏至 main 分支。

## 2026-10-06 / Live 增量分箱與保留資料的可見性繪製（Codex as Codex）

- **來源／狀態**：local／verified；使用者要求新 stacked PR 疊於 #489，只處理增量胎溫 histogram 與 off-viewport 卡片繪製。採用 halfmoon-design-system、huge-component-refactoring、modular-refactoring、cross-agent-collaboration、pr-author-maintainer；獨立審查採用 pr-review-evaluation。
- **Learning**：ring 寫入 O(1) 不代表 histogram 已增量化。每輪需獨立計數，扣除舊值後加入新值，bin 數改變才重建；最大分箱會因 eviction 降低，須重新掃描 bins。NaN 在加／減兩側都忽略，Infinity 保留既有端點 clamp。
- **Lifecycle**：卡片可見性只能 gate painting，不能 gate 取樣、峰值或 history。重入呼叫 retained-state renderer，不能假造新 telemetry event／時間。隱藏 resize 保留 CSS 尺寸，DPR／theme 可在重入重畫；IntersectionObserver 與 resolution callbacks 均須防止清理後的延遲回呼。將初次 DOM 寫入搬進 renderer 時，需保留尚無封包的 N／STEER 等初始讀值。
- **Evidence**：完整前端 195 files／1,716 tests passed，各 1 skipped；TypeScript／Vite build 與 whitespace 通過。12,000-step 分箱等值、TireRadar 1,000 次隱藏更新的完整 900 筆窗口／時間、suspension history／min-max、dynamics peaks／單位、StrictMode／DPR cleanup 等回歸通過。獨立 reviewer 最終 10 files／28 tests 與 TypeScript 通過，先前初始檔位問題已修復。
- **Boundary**：五卡 120-frame probe 為 600 ingestions／120 paint commits 的合成 contract；Node 演算法 microbenchmark 不含 Canvas／GPU／原生 host，不宣稱已解決 100ms p95。雲端 localhost browser 已受存取限制阻擋，沒有繞過；原生實測仍未完成。詳見 [Live 效能說明](../docs/frontend/live-performance.md)。

## 2026-10-06 / Swiss 遙測與跨頁 Core 圖表契約（Codex as Codex）

- **來源／狀態**：`local`／`verified`；使用者要求 Sol 研究並實作 Swiss 五卡差異化，再擴及 AEGO、賽事與其他圖表，併入 PR #489。使用 `ponytail`（full）、`halfmoon-design-system`、`huge-component-refactoring`、`modular-refactoring`、`pr-author-maintainer`、`pr-review-evaluation`；沿用隔離資料驗收與 `computer-use:computer-use`。
- **Learning**：只監聽明暗模式會漏掉同模式換 Core；Canvas 也不會因晚到的 webfont 自動刷新。共用快取需監聽 Core／系統／style 與 `document.fonts.loadingdone`，卸載時一起清理。高頻訂閱不應每幀呼叫 computed style。Bootstrap `text-body !important` 會覆蓋 inline 危險色，功能性警示必須避免該 class。
- **Action**：將 `canvasTheme` 移至共用 utils，Swiss 平面材質與穩定警示和 Rhine 線性幾何分開。AEGO、馬力、加速 SVG 與賽事 Canvas 共用字體／格線／曲線 token；只格式化 RPM 軸標籤，不更動齒比公式。圈速圖預留兩子圖間距，內層 flex 可縮小，保留外層 360px 高度。
- **Evidence**：前端 189 files／1,700 tests passed、各 1 skipped；TypeScript／Vite 通過。Swiss 三 Core 明暗截圖、Rhine／Swiss AEGO 三組相同數值與六条曲線路徑、賽事四組 Session 保留已保存。Sol 原 P2 色彩問題修正後獨立複核；三個 Canvas 掛載／字體更新／卸載的 listener 與 observer 無持續增加。完整數據與限制見 [驗收文件](../docs/frontend/rhine-lab-validation.md)。
- **Boundary**：合成 UDP／既有去識別引擎 fixture 不代表新真實遊戲量測；舊版 p95 與 WebView2 證據保留其原提交範圍。200% 已由使用者設定並實測，OS 動畫效果人工驗收依使用者要求取消。
- **追加理論優化**：本機有背景工作，使用者要求停止實際效能量測、留待稍後。保留 `6883dfa9` 的 raw runs（Live 中位 p95 基準66.9ms／Rhine100.0ms，沒有通過門檻）；不把先前約17ms的結果當新版證明。純文字讀值改為 `textContent` 相同時不覆寫，避免重複建立文字節點；不改取樣、插值、歷史、警示或圖表頻率。這是代碼層減少工作量，沒有宣稱實測 FPS 提升。原生新版 Rhine／Swiss 五卡及 Swiss 賽事畫面另外保存。
- **最終 Gate**：讀值去重後前端 189 files／1,701 tests passed、各 1 skipped；TypeScript／Vite 與 `git diff --check` 通過。Sol 核對所有 helper targets 均為葉節點，新增 DOM case 的 jsdom pragma 修正後 10 個聚焦案例通過，未發現剩餘可重現 P1／P2。

## 2026-10-06 / Rhine Lab 純 2D 設計系統與對話框生命週期（Codex as Codex）

- **來源／狀態**：`local`／`verified`；使用者核准第三設計系統計畫，實作期間再確認完整移除實驗 3D，保留全部 2D 設計。採用 `ponytail`（full，外部）、`halfmoon-design-system`、`modular-refactoring`、`huge-component-refactoring`、`agent-governance-audit`；Windows 互動驗收另使用 `computer-use:computer-use`。
- **Learning**：原生 `inert` 會在延後執行的焦點 effect 之前清除原觸發按鈕的焦點。AppDialog 必須在隔離背景前保存該元素，退出時保持隔離，卸載先還原 inert 再還原焦點；只依 transform 的 transitionend 無法涵蓋自訂 CSS／零動效，需依 computed transition duration／delay 提供完成一次的保護。
- **Action**：新增 `rhine`／`rhine-lab`、七 Core 明暗首幀契約、獨立預覽 class、六個主選單紙頁面板、刻度與短暫動畫。ArcSteerGauge 在主題變更時重繪快取數值，解決無新封包時沿用舊色問題，不增加每幀 CSS 查詢。素材使用既有 `/assets/` 路由，保留 MiSans 原始 400／600 分片、雜湊與分開的字體／工具授權；不修改來源專案。
- **Scope decision**：不透明工作面板遮住大部分 3D 效果，使用者判斷實用性不足後確認移除。刪除場景、依賴、模型、偏好讀寫、開關及文件，沒有只隱藏 UI。下一階段以閱讀編排區別 Swiss Editorial，以檔案／儀器工作台區別 Rhine；共用對話框及預覽品質改善回饋各系統。
- **Evidence**：最終前端 188 files／1,697 tests passed、各 1 skipped；TypeScript／Vite、frozen workspace install、素材雜湊、技能 validator 與 `git diff --check` 通過。Edge 七 Core 明暗矩陣、五種寬度的設定視窗與 Escape 焦點還原通過；Windows WebView2 154.0.4258.53 取得 1280×720 淺色儀表實際畫面。
- **Boundary**：使用者停止電腦操作後不再繼續 UI 驗收。完整 p95 基準比較、明暗錄影、200% 縮放、OS reduced motion、草稿／Session 狀態組合、release EXE、Android 及真實遊戲仍未驗收；詳見 [Rhine 驗收紀錄](../docs/frontend/rhine-lab-validation.md)。
- **PR 階段補驗**：後續繼續分階段 commit 與 PR 交付，新增 `pr-author-maintainer`、`pr-review-evaluation`；嘗試 `cross-agent-collaboration`／`codex-antigravity-bridge` 時發現 agy 未安裝，尚未取得外部審查。Git blob 雜湊複核找出文字檔自動換行問題，匯入器與 `.gitattributes` 固定 LF 後，382 項 index 雜湊全部符合。明暗實際設定畫面找出共用 CSS 後載入覆蓋 Rhine 單欄規則，已提高限定 selector 優先序並驗證。合成資料錄製 26 筆的已選 Session 跨三系統切換，ID／資料及底部閱讀位置保留。

- **使用者追加要求**：六個主選單 surface 統一桌面紙頁，共用 useDialogTransition 並維持常態掛載。五張遙測卡片的 Canvas 改用快取 CSS token、主題／resize 時重畫現有資料；補回 SuspensionBar 漏失 update 訂閱。新增生命週期、token 與懸吊讀值回歸；最終 188 files／1,697 tests passed、各 1 skipped。使用者指派 Sol 子代理完成五卡唯讀設計研究，本輪實作與下一階段建議分開記錄。
- **獨立核對修正**：Sol 重現停止封包後輪胎 renderCharts 關閉／開啟，effect local 樣本歸零但 DOM 讀值保留。最新原始樣本與時間須以 ref 保存；同樣修正 RPM／alert 與散點轉速上限，避免 settings converter identity 變更重啟 effect 時丟資料。新增單一資料保留／單位重繪回歸；前端 189 files／1,698 tests passed、各 1 skipped，TypeScript／Vite 通過。
- **後續驗收**：使用者保持 Edge 前景後完成同資料、同尺寸、每畫面三輪的 p95 比較；Live 三輪 p95 中位數無退化，最差輪約 +0.3%，26 筆 Session 無退化。保留一次 383.3ms 最大間隔，不將短時間合成負載推論為真實遊戲。Windows Computer Use 另補驗 WebView2 暗色 Canvas、外觀 Escape 及設定背景點擊，新增三張原生截圖；200% 縮放、OS reduced motion、錄影及其餘原生組合仍待驗收，以驗收文件為目前狀態。`7af98d56` 的 17 個 CI checks 全部成功，PR 仍維持 Draft。

## 2026-10-06 / HUD 樣式並行合併後單位型別契約修復（Gemini as Antigravity）

- **Scope**：主分支合併 PR #474、#473、#482、#483 及 #486 後的主線 CI 修復。採用 `modular-refactoring`、`pr-review-evaluation`。
- **Learning**：PR #483 擴充全域 `HudDisplayUnits` 加入大寫溫度型別 (`'C' | 'F'`)，而並行開發之 PR #482 `StackSt8100DisplayUnits` 則宣告小寫溫度單位 (`'c' | 'f'`) 並 `extends HudDisplayUnits`。單元測試 (`vitest run`) 在未全域執行 `tsc` 型別編譯時通過，但 CI 流程在 `Frontend Build Test & Audit` (`tsc && vite build`) 時遭遇 `TS2430` 型別不相容失敗。
- **Action**：將 `StackSt8100DisplayUnits` 改為 `extends Omit<HudDisplayUnits, 'temperature'>`，隔離單獨儀表小寫溫度單位與全域 HUD 單位型別，並於本地完整執行 `pnpm --prefix frontend run build` 與 `cargo test`。
- **Evidence**：`tsc && vite build` 順利產出 bundles（0 錯誤）；前端 185 測試檔案（1,677 測資）全數通過；Rust 契約測試全數通過；`git diff --check` 通過。

## 2026-10-05 / 懸吊歷史時間窗與靜止遙測一致性（Sol as Codex）

- **Scope**：以 `main`／`v1.7.1` 的 `59e9e83` 為基準；採用 `ponytail`、`halfmoon-design-system`、`huge-component-refactoring`、`pr-author-maintainer`。
- **Learning**：`telemetryEmitter` 由 `requestAnimationFrame` 驅動，不保證 60Hz。逐渲染幀覆寫 180 筆懸吊 ring buffer，卻使用固定 2500ms X 軸，會在 144Hz 只保留約 1243ms，曲線僅覆蓋右側一半。將新增歷史點限制為最多 60Hz，期間原地更新最新端點，能兼顧完整時間窗、即時讀數與固定記憶體。
- **Stationary assessment**：懸吊、輪胎與 G 力原本在靜止時仍繪圖，另以 O(N) 逐筆平移時間戳凍結歷史；這不是停止繪圖的性能保護。移除三處速度門檻及胎溫直方圖的靜止樣本過濾，改為持續 O(1) 寫入固定容量 ring，讓輪胎變化、懸吊波形與 G 力歷史正常更新／老化。既有圖表開關、HUD 暫停與比賽／車輛重置仍適用。
- **Evidence**：純歷史回歸 10 cases 涵蓋 30／60／120／144／165／240／360Hz、多次 wraparound、即時端點、恆定行程持續捲動與 reset。隔離瀏覽器回放實際三種 React 組件：144Hz 四輪曲線覆蓋率由 50% 恢復 100%，240Hz 由 30% 恢復 100%；靜止回放、停車後胎溫分佈／G 力標記、relative／absolute、亮暗主題及圖表開關皆檢查。最終前端 gate：`pnpm -C frontend run test` 156 files／1115 passed、1 skipped；`pnpm -C frontend run build` 與 `git diff --check` 通過。
- **Boundary**：瀏覽器使用合成資料及模擬時鐘，不是實際 FH6、Tauri WebView 或發行 EXE 驗收；O(1) 寫入是程式路徑分析，不代表已測得整頁 FPS 改善。

## 2026-10-05 / Swiss 開發文件與 PR 送審整理（Codex as Codex）

- **來源／狀態**：`local`／`verified`；使用者要求整理開發文件，將 PR #481 整理至 Ready to Review。
- **Learning**：規格第一節已登錄新設計系統，不代表下方元件表同步完成。原文件仍將互動位移／光暈、徽章外觀與分頁底線寫成所有核心的固定規則；frontend README 也仍指向已淘汰的 `src/utils/tuningMath.ts`。開發入口、實作責任與元件表必須共同核對。
- **Action**：新增 `docs/frontend/design-systems.md` 作為責任地圖、擴充與驗收入口；重寫 frontend README、串接中英文 README／文件索引、區分 2026-09-24 階段紀錄。規格升至 2.5.1，修正六核心、系統限定外觀、右側抽屜、焦點及 Halfmoon 即時卡片材質描述。Companion README 明示原生主題同步由 #485 追蹤。
- **Evidence**：本輪僅修改 Markdown；變更文件的本地連結、13 個 canonical skill ID、技能 validator、tracked path case 與 `git diff --check` 通過。依 AGENTS 的純文件驗證分流不重跑產品測試；前端 1,131 passed／1 skipped、Rust 122 passed／3 ignored 與瀏覽器證據仍明確歸屬產品提交 `dcd9be9f`，新 HEAD 的 CI 另在 PR 記錄。
- **Skills**：`ponytail`（full）、`halfmoon-design-system`、`pr-author-maintainer`、`agent-governance-audit`。保留既有未提交的 `frontend/src-tauri/Cargo.toml`，不納入文件提交。

## 2026-10-05 / Swiss Editorial 與 Contrast 核心主題（Codex as Codex）

- **來源／狀態**：`local`／`verified`；使用者核准規劃後，在 PR #481 新增 Swiss 的另外兩組 Core Theme。
- **Learning**：核心選擇卡若以巢狀 `data-bs-theme` 顯示獨立預覽，Halfmoon 會在該節點重新設定原生主色；必須共用 `themeColorProperties`，才能讓預覽與正式控制項使用相同三色。核心差異由各預覽節點的 token 決定，避免外層核心 selector 汙染其他預覽。反差標頭只改標題及底色，按鈕／徽章／提示保留獨立表面，焦點線改用標頭文字色。
- **Action**：catalog 登錄 `swiss-editorial`／`swiss-contrast`，保留 `swiss` ID 與 schema 2。Editorial 採暖紙色、2px 面板及閱讀標題；Contrast 採中性灰階、直角與反差標頭。共用 `workspace-panel-header` 套用即時、直線加速、調校、賽事摘要及設定；遙測標頭最小高度隨內距調整，使五張卡片對齊。外觀設定加入真實 CSS 元件預覽，更新三語文案、Cheatsheet 及規範。
- **Evidence**：前端 157 files passed／1 skipped、1,131 tests passed／1 skipped；TypeScript／Vite build、Rust 122 passed／3 ignored（含文件測試）及 `git diff --check` 通過，build 與 Cargo 不並行。新增案例涵蓋兩核心首幀／React 歸屬、UI 選取、配色保留、JSON 往返及預覽配色映射。
- **Browser**：六核心 × 日夜模式確認材質與原配色保留；Mono 日間黑／夜間白、Swiss Signal 與自訂配色正常。Editorial 重載保留。1440px 調校四步各 352px；Contrast 五張儀表標頭皆 45px。MoTeC 既有 fixture 經 UI 匯入後，四張摘要標頭等高且語意徽章可讀；320px 賽事捲到底、外觀與系統設定無水平溢出。反差標頭鍵盤焦點以深色線顯示在淺色標頭上。未啟動原生 HUD，Companion 原生同步仍由 #485 追蹤。
- **Skills**：`ponytail`（full）、`halfmoon-design-system`、`pr-author-maintainer`、`agent-governance-audit`。

## 2026-10-05 / Core Theme 的設計系統歸屬與外觀設定分組（Codex as Codex）

- **來源／狀態**：`local`／`verified`；PR #481 依使用者補充重新定義 Core Theme，同時管理配色、材質與元件細節。
- **Learning**：只分離配色 token，卻把 Swiss 徽章／分頁 selector 放在共用 CSS，仍會讓其他核心套上 Swiss 細節。使用 catalog 推導 `data-design-system`，以系統模組隔離元件 selector，首幀與 React 共用同一個 DOM 套用入口。保留 `halfmoonCore` 舊儲存欄位可避免無必要的 API／JSON 遷移。
- **Action**：Halfmoon／Swiss 模組分開；Canvas 光暈改讀快取 token，移除核心名稱判斷。外觀設定依系統分組、三個色票搭配可編輯 HEX、Color Presets 納入系統色彩調配；CSS 編輯器與 Cheatsheet 預設折疊，既有 CSS 保持套用。外觀抽屜寬度使用既有上限，避免短翻譯讓 fit-content 擠成不必要的直列。
- **Evidence**：新增 7 項整合案例涵蓋四核心首幀／React 對應、跨系統切換、舊 JSON 匯入、配色保留、UI 分組、預設折疊與 HEX 草稿。瀏覽器驗證 4 cores × 2 modes，Halfmoon 圓角／實色徽章與 Swiss 底線／細框徽章互相隔離；配色更新三欄且不換核心，重載保留設計系統；320px 無水平溢出，可捲至進階區塊並展開速查表。
- **邊界**：Companion Android 原生外殼與跨層設計同步依使用者決定留待 #485；本次瀏覽器及合成資料驗證不代表實車或 Android 驗收。
- **即時圖層修正**：使用者回報切回 Halfmoon 後，滑鼠移動會在儀表卡片角落出現毛玻璃覆蓋。DOM 確認五個 Canvas 卡片有 14px 背景模糊，開關提示另有第二層模糊；移除這兩處背景模糊，保留卡片底色、圓角與陰影，提示使用不透明模式底色。瀏覽器確認五卡與提示的 filter 均為 none；使用者再次實測回覆「目前沒有再出現」。此為實際改善證據，未宣稱已證明 Chromium 內部合成機制。
- **Halfmoon 舊版參照**：再依使用者要求對照 PR base `22f9660f`，僅還原按鈕與卡片材質。移除套到 Halfmoon 的統一按鈕圓角／secondary outline 覆寫，恢復原生 `.btn` 尺寸與 cyber hover；把整片卡片、額外投影／邊框及內層強制圓角限定於 Swiss。Halfmoon 一般即時卡片外層恢復透明排版容器，既有 glass/card 容器繼續使用原始材質。分頁、配色連動、對齊與捲動修正維持。
- **本地 Gate**：最終前端 157 files passed／1 skipped、1,125 tests passed／1 skipped；TypeScript／Vite build 與 `git diff --check` 通過。Rust 122 passed／3 ignored、文件測試通過；build 與 Cargo 未並行。瀏覽器複核 Swiss 2px 按鈕／1px 卡片與 Halfmoon 原生 4px 小按鈕／透明外層互不干擾。
- **Skills**：`ponytail`（full）、`halfmoon-design-system`、`modular-refactoring`、`huge-component-refactoring`、`pr-author-maintainer`、`pr-review-evaluation`、`agent-governance-audit`。

## 2026-10-05 / 賽事紀錄與跨頁排版巡檢（Codex as Codex）

- **來源／狀態**：`local`／`verified`；PR #481 使用者回報賽事頁尺寸、對齊與無法捲動。
- **Learning**：AppShell 的 `overflow-hidden` 需要各工作區提供有界捲動容器。只移除 AnalysisView 的固定高度，會使分析與 Road library 一同被外層裁切；應在 SessionsWorkspace 統一承接捲動。行內 tooltip 包裝也會產生文字基線空間，包住按鈕時使用 `inline-flex`。
- **Action**：賽事工具列分為狀態、選擇／分析與檔案操作；摘要卡片以 subgrid 對齊標題、徽章與數值區，圖表依寬度切換單／雙欄。補齊直線加速的共用按鈕與表面 token、修正 tooltip 包裝，手機設定抽屜使用全寬。
- **Evidence**：既有 MoTeC 測試 CSV 透過 UI 匯入；320px 賽事工作區可捲至 Road 區底部，桌面同樣能抵達頁尾，兩者無水平溢出。1440px 四張摘要卡片的標題、徽章與數值區起點各自一致。即時、直線加速、調校第 1–3 步、HUD 及六種應用程式面板完成排版巡檢；第 4 步保留量測門檻，未以假資料繞過。Vitest 1,118 passed／1 skipped、frontend build 與 `git diff --check` 通過。
- **Skills**：`ponytail`（full）、`halfmoon-design-system`、`huge-component-refactoring`、`pr-author-maintainer`、`pr-review-evaluation`。

## 2026-10-05 / 全站主題與分頁規則收攏（Codex as Codex）

- **來源／狀態**：`local`／`verified`；依 PR #481 使用者回饋補齊跨頁一致性，遠端 Checks 按新提交另核對。
- **Learning**：只更新 `--primary` 不會覆蓋 Halfmoon core 的原生 Primary/HSL、開關 SVG 與連結色，造成 Color Presets 部分失效。應由首幀與 React 共用 `themeColorProperties`，集中映射兩套變數。CSS 的核心差異也應透過 token 表達，不在每頁追加 Swiss selector。
- **Action**：`App.css` 分流至 `styles/{themes,base,components,navigation}.css`；共用按鈕、徽章、面板、表單與分頁。一般分頁無編號、依內容寬度且最大 14rem；調校保留步驟編號與等寬全列，手機兩欄。Companion 同步使用共用樣式；功能性警示色獨立於品牌配色。
- **Evidence**：4 cores × 日夜 × Swiss Signal／Bauhaus Mono 共 16 組瀏覽器檢查原生 Primary 與開關同步，另切換全部 10 組 preset。1440px 調校列寬 1408px、四步各 352px；390／320px 無頁面橫向溢出。方向鍵切換與 Portal Escape 焦點還原正常。瀏覽器使用隔離資料根目錄，未啟用原生 HUD 或真實遊戲量測。
- **本地 Gate**：Vitest 1,118 passed／1 skipped；frontend build 通過；Cargo 122 passed／3 ignored，文件測試通過。前端 build 與 Cargo 循序執行，避免嵌入 hashed assets 時互相覆寫。
- **Skills**：`ponytail`（full）、`halfmoon-design-system`、`huge-component-refactoring`、`modular-refactoring`、`pr-author-maintainer`、`pr-review-evaluation`、`agent-governance-audit`。

## 2026-10-05 / Swiss Technical 三階段實作（Codex as Codex）

- **來源／狀態**：`local`／`verified`；對應 #480、PR #481，遠端 CI 另按最終提交確認。
- **Learning**：首幀與 React 必須共用配色正規化；Bauhaus Mono 的黑白主色需隨模式轉換。Canvas 僅監聽 `data-bs-theme` 會漏掉單獨更換配色或核心；主題／style 變更時更新快取，避免每幀讀 CSS。
- **Action**：Swiss 實色表面、無模糊、1px 卡片邊框、8px 遙測節奏、16px 精靈網格、四步驟導覽；手機四輪單欄；沿用所有步驟門檻及 Portal。保留八組既有配色，新增 Swiss Signal／Bauhaus Mono，按鈕主色自動選取黑白文字。關閉 Swiss 的裝飾性 Canvas 光暈，保留物理警示色。
- **Evidence**：Vitest 1,114 passed／1 skipped；frontend build 通過；Windows Cargo 122 passed／3 ignored。實際 Rust 後端＋Vite／瀏覽器驗證四款核心的日夜模式、Mono 重載、1440／390／320px 版型與 Portal Escape 焦點。合成 UDP 回放 1111→8888 RPM 寬度皆 46.546875px，11→88 km/h 皆 42px，Canvas transition 為 0s；不代表真實遊戲或原生裝置驗收。
- **驗證順序**：Cargo 以 `include_bytes!` 嵌入 frontend/dist；不可同時執行會清換 hashed assets 的 Vite build 與 Cargo／doc-tests。此處先完成 frontend build，再跑 Cargo，已消除資源消失錯誤。
- **Skills**：`ponytail`（full）、`halfmoon-design-system`、`huge-component-refactoring`、`portable-release-validation`、`pr-author-maintainer`、`pr-review-evaluation`、`agent-governance-audit`。
## 2026-10-05 / ST8100 原始遙測與巢狀捲動截圖證據（Bagley as Codex）

- **來源／狀態**：固定 source `60dfae6` 的 sandboxed Chrome CI／verified；不是 Windows 原生或真實遊戲驗收。
- **Learning**：視覺插值可將原始7,000 RPM外插成7,250，故警示／峰值／圈事件必須使用唯讀原始sourceTelemetry與前進timestamp，不得以顯示幀當新封包。LastLap事件須記住已完成圈identity，避免相同圈時漏播或延遲更正重播。
- **截圖邊界**：Playwright元素截圖不能穿透祖先overflow:auto；即使水平fits=true，大型設定卡仍可能被巢狀scrollport裁切。先在原始viewport逐項捲動，檢查所有clipping ancestors、hit-test和focus，再於相同寬度且記錄高度的較高viewport保存完整圖；不可隱藏產品toolbar或改CSS製造通過。
- **Evidence**：[Visual run37291320148](https://github.com/eddie772tw/FH6-HorizonTuner/actions/runs/37291320148) 與 [style provenance](../docs/assets/stack-st8100/provenance.json)；完整設定9組，每組31內容目標／22控制項；390×844分段圖保留原viewport證據。
- **Skills**：`halfmoon-design-system`、`huge-component-refactoring`、`modular-refactoring`、`pr-author-maintainer`；相關用法詳見 [ST8100設計文件](../docs/hud/stack-st8100.md)。

## 2026-10-05 / v1.7.1 候選收尾與 Rust SSOT 邊界（Codex as Codex）

- **來源／狀態**：`local`／`verified`；另有固定 PR SHA 的 Windows Host Diagnostics 證據。
- **Learning**：Vite `generateBundle` 的 renderedLength 只能觀察 tree shaking 後結果，無法攔住已被消除的錯誤 dependency。guard 改在原始 TS transform／resolution 階段檢查，並以真實建置驗證未使用的直接匯入、re-export、dynamic import 與舊路徑。純型別抽離不改變 Rust 算法 owner；runtime defaults 不得混入型別檔。
- **Action**：43 個產品型別抽離、62 個凍結模型／測試移出 src；刪除未掛載組件與未使用 helper；Vite 8.3.2；移除 Halfmoon 未使用的 CSS 建置 CLI 及其弱點鏈。EV smoke 改接獨立 Rust HTTP，保留原始 Taycan 回放並驗證重啟持久化。SQLite 仍在資料根目錄，Diagnostics 依 v1.7 既有合約修正，不進行使用者資料遷移。
- **Evidence**：前端 1,105 passed／1 skipped；Windows／LAN build 通過；audit 0；Rust full 與 no-default-features 通過；Windows Host Diagnostics 7 passed；EV 真實 HTTP 回放、保存／重啟、六種主題與繁中／英文成功。最後候選 SHA 的 CI 與 artifact 另按 [驗收紀錄](../docs/releases/v1.7.1-acceptance.md) 核對，不能用這些歷史結果代替。
- **Skills**：`portable-release-validation`、`pr-author-maintainer`、`pr-review-evaluation`、`physics-tuning-math`、`modular-refactoring`、`agent-governance-audit`、`github-security-audit`、`ponytail`。

## 2026-10-05 / R34 原型比例與實際HUD畫面的分層驗證（Bagley as Codex）

- **來源／狀態**：原廠型錄／實物圖片比較，加上固定source `bed166f` 的sandboxed Chrome CI；不是原生Windows或FH6實機驗收。
- **Learning**：沒有文字裁切、模式能切換，不代表車輛原型外觀已成立。本次以高解析Nissan型錄、OEM儀表、完整右駕座艙與NISMO實物照，重驗銀色連續面板、儀表／MFD左右位置、低寬機殼和搖桿比例；不得拿320km/h改裝表或JGTC賽車推定原廠V·spec。透視照片只能支持HUD設計比例，不能宣稱工廠工程尺寸。
- **Action／Evidence**：先比較原創靜態SVG正視圖與照片，再以[Visual run37295509701](https://github.com/eddie772tw/FH6-HorizonTuner/actions/runs/37295509701)檢查真正五模式、透明背景、DPR／單位／缺值及控制顯隱；靜態樣稿不冒充runtime。隱藏速度時，獨立overscale註記也須一起隱藏，已加browser regression。
- **Boundary／Skills**：原型油壓／水溫仍N/A且無假針，只有遊戲真實欄位；`halfmoon-design-system`、`huge-component-refactoring`、`modular-refactoring`、`pr-author-maintainer`。詳見[R34設計文件](../docs/hud/r34-mfd.md)。

## 2026-10-05 / R34 分離錶盤與溫度單位契約（Bagley as Codex）

- **Learning**：app 的一般單位設定會依 speed 正規化整組公制／英制；browser fixture 若只把 temperature 改成 F、卻保留 kmh，會在 hydration 回到 C。測試應使用現有 `applyGeneralUnitSystem`，再等待真正的 effectiveUnits broadcast；HUD 獨立 C/F 設定則走既有持久化管線。
- **Action／Evidence**：使用者選定 S650 式分離定位及 Nür300 固定 kmh。HUDCore 校準保持不變，viewport root 取消整體 zoom，由純 layout 函式對獨立錶盤／MFD做寬高 fit；加入矮寬視窗、DPR、固定 kmh、四輪原始胎溫齊全與 C/F 幾何不變契約。修正檔位開關誤藏 REV 燈。
- **Boundary**：[Visual run37305964564](https://github.com/eddie772tw/FH6-HorizonTuner/actions/runs/37305964564) 真正 Chrome HUD／Launcher／GUI 全部成功；原型照片估角是 HUD 視覺適配，不是工廠校準。完整驗證及來源見 [R34設計文件](../docs/hud/r34-mfd.md)，不代表 Windows／遊戲實測。

## 2026-10-05 / R34 雙 LCD 與壓縮刻度的字形邊界（Bagley as Codex）

- **Learning**：SVG小字在靜態圖可辨識，不代表Chrome的字型邊界不相交。壓縮RPM低段須在固定刻度幾何之外調整數字尺寸，browser檢查亦須計入變換後的stroke；雙行LCD要保留實際字型metric間隙，不能只比較font-size與baseline距離。
- **Action／Evidence**：保留0／10、3／9對稱與等距低段；加入偏心軸共用幾何、類比kmh／數位單位分離、雙LCD包含／相鄰文字檢查，失敗時先保存bounds與截圖。CurrentLap初始0不可當有效計時，只有已觀察rollover可取得固定3秒零值期限；重複封包不延長。
- **Boundary**：[Visual run37325254056](https://github.com/eddie772tw/FH6-HorizonTuner/actions/runs/37325254056)通過真正HUD／Launcher／設定驗證；無計時的功率／扭力保持獨立缺值，BestLap／LastLap的0仍不可用。來源及限制見[R34設計文件](../docs/hud/r34-mfd.md)，不是原生Windows或遊戲實測。

## 歷史摘要 / v1.6 以前開發經驗與跨架構演進核心紀錄（Pre-v1.6 Architecture Archive & Core Learnings）

- **來源／狀態**：`archive`／`verified`；本條目為 v1.6 以前（2026-08-11 ~ 2026-09-15）跨版本開發經驗、歷史踩坑與架構演進之單一收攏精簡摘要（SSOT 封存）。
- **Learning**：
  1. **UDP 高頻遙測與 60Hz 效能護欄 (Hot Path Invariants)**：
     - Forza 遙測封包為 324-byte 二進位結構（位移與封包長度必須嚴格吻合協議）。
     - 60Hz+ 接收循環絕不可引入同步磁碟 I/O、阻塞式資料庫操作或重量級網路請求；日誌僅限 Ring Buffer、批次佇列或非同步落地。
     - Canvas 渲染路徑採用離屏 Double Buffering、直接像素座標變形與常數記憶體複用，嚴禁在每幀迴圈中分配垃圾或進行過深物件拷貝。
     - WASAPI 音訊捕捉與即時資料流必須獨立執行緒解耦，避免阻塞遙測事件分發。
  2. **車輛物理調校與 AEGO 齒比演算法 (Physics & Gearing SSOT)**：
     - 懸吊、彈簧、防傾桿 (ARB) 與阻尼比 (Critical Damping) 計算必須保持純函式與數學無狀態性，禁止在 UI 層硬編碼物理常數。
     - AEGO (Adaptive Engine-Gearing Optimizer) 齒比演算法歷經 Road、Circuit、Rally、Drag 等情境分流求解器演進；必須分層處理遊戲原生單位（ft-lb, rad/s, N/m）、領域物理單位與多語系顯示單位。
     - 扭力/轉速曲線平滑與斷油點判定採用特徵閉環自動識別，嚴禁仰賴未校準之常數推導有效紅線。
  3. **Halfmoon CSS 設計系統、UI/UX 與無障礙架構 (UI & A11y Standards)**：
     - 前端採用 Halfmoon CSS v2 雙層主題架構，禁止任意引入第三方重型 UI 框架或內嵌非規範樣式。
     - 嚴格落實防破圖閃爍 (Anti-FOUC) 與 DOM 快取隔離；全域彈窗必須受 `ModalPortal` 容器約束，下拉式 Popover 統一向下展開以避免位移擠壓。
     - 嚴格遵守無障礙規格 (ARIA standards)，互動元件必須具備完整鍵盤導航支援與可訪問性屬性；UI 字串與代碼中全面禁用裝飾性 Emoji。
  4. **路徑安全、儲存防護與端點隔離 (Security & Isolation Boundary)**：
     - 檔案與 Preset 存取強制採用 `safe_path`（路徑白名單與符號連結解析後的邊界判定），防範目錄穿越 (Path Traversal)。
     - 遙測 UDP 連接埠 (8000) 與 HTTP API 連接埠 (8001/動態 Release Port) 嚴格隔離，本機唯讀 MCP Server 僅限本機 loopback 調用，嚴禁對外暴露敏感系統端點。
  5. **跨語言雙端對齊、工具鏈標準與測試金字塔 (Tooling & Testing Strategy)**：
     - 產品核心後端全面向 Rust 遷移收攏；選用 Python 僅維護輔助診斷、維護工具與發行輔助腳本（統一使用 `uv` 管理）。
     - 嚴禁撰寫以正則/字串比對 YAML/JSON 設定檔之脆弱測試；嚴格禁止在 UI/Canvas 測試中斷言底層 API 呼叫次數或硬編碼像素座標。
     - 測試金字塔落實分流：Vitest 單元與合約測試、Cargo 後端整合測試、跨端 Golden Fixture 契約比對 (`tuning_golden_fixtures.json`)。
  6. **多代理人協作與架構治理協議 (Governance & Agent Collaboration)**：
     - 建立 Google Antigravity、Codex 與 Jules 之非同步協作分工機制；Jules 原始英文日誌留存於 `.jules/*.md`，經本機驗證之知識與規範始同步收攏至 `.agents/`。
     - 廢除通讀全量檔案之反模式，全面落實按需載入 (On-Demand Loading) 與技能探索閘門機制。
- **Action**：
  1. 封存 2026-08-11 至 2026-09-15 期間之歷史日誌、重複條目與過渡期規範，全面濃縮為本條六大領域架構不變量。
  2. 既有專案規則與不可違反之紅線已全面收攏至 `.agents/AGENTS.md` 與 `.agents/rules/`。
- **Evidence**：歷史 PR（#185 至 #351 等百餘項 PR）與多版本（v1.0 ~ v1.6）發行演進驗收數據；後續所有功能開發與重構均以本摘要及模組化規則為契約基準。
- **Skills**：`telemetry-udp-protocol`, `physics-tuning-math`, `halfmoon-design-system`, `modular-refactoring`, `testing-strategy`, `agent-governance-audit`。

## 2026-10-07 / 重啟賽事分析：MoTeC、計時賽與漫遊路線錄製落地 (#484)（Gemini as Antigravity）

- **來源／狀態**：`local`／`verified`；完成 Issue #484 賽事分析重啟，建立 PR #495。
- **Learning**：
  1. **無鎖 60Hz 接收與 3D 球體檢測門契約**：在 UDP 接收主線路保持零阻塞 I/O，以 $O(1)$ 歐幾里得距離運算搭配 20% 遲滯門檻保護，杜絕邊界抖動造成的重複觸發；在自由漫遊模式下允許 `IsRaceOn == 0` 持續計時與取樣。
  2. **非破壞性修剪 (Non-Destructive Trimming) 與資料主權**：SQLite 資料庫維持原始所有通道取樣點，僅於 session metadata 紀錄 `trim_analysis`（包含起步前與停車後的修剪秒數及有效邊界）；前端與匯出介面提供即時切換與「匯出時改用未修剪原始資料」選項，兼顧分析乾淨度與原始遙測完整性。
  3. **MoTeC CSV 純前端記憶體工作流與動態圈速推導**：使用者匯入本機 MoTeC CSV 時嚴格維持記憶體狀態（`selection.kind = 'local'`），不寫入後端 SQLite，透過純前端純函式 `calculateLapsFromPoints` 動態由點位推導圈數清單，無縫支援多圈切換與圈速對比。
  4. **巨型元件模組化拆分 (< 250 行)**：依據 `huge-component-refactoring` 守則，將擴增後的賽事分析 UI 拆解為 `ManualRecordingToolbar`、`TimeTrialRoutePanel`、`RoamingRoutePanel`、`SessionTrimSummaryCard`、`MotecFieldMappingModal`、`useAnalysisSessionData` 與 `useCustomRoutes`，使核心 `AnalysisView.tsx` 嚴格控制於 213 行。
- **Action**：
  1. 擴充 Rust 後端 `custom_routes` 表、CRUD API、計時賽/漫遊路線武裝與二進位回放測試。
  2. 修正 README.md 與 README.en.md 中關於 MoTeC `.ld` 的陳述為標準 41 頻道 CSV 與 i2 工作區範本。
  3. 建立 PR #495（`feat/issue-484-race-analysis`）。
- **Evidence**：後端 `cargo test` 全數通過（含 25 項 `telemetry_contract` 測試）；前端 196 個測試檔、1728 個測試通過；`pnpm build` 與 `git diff --check` 通過。
- **Skills**：`telemetry-udp-protocol`, `huge-component-refactoring`, `modular-refactoring`, `halfmoon-design-system`, `testing-strategy`, `pr-author-maintainer`。

## 2026-10-05 / v1.7.1 Release Chore 發行整備與 Rust Tuning SSOT 落地（Gemini as Antigravity）

- **來源／狀態**：`local`／`verified`；完成 v1.7.1 版本發行前置整備（Chore），雙端版本契約統一遞增至 `11.45.21`。
- **Learning**：
  1. **Tuning 核心架構單一真理 (SSOT) 正式落地**：PR #460 完成後端調校公式與責任契約全面收攏至 Rust (`backend-rust/src/tuning/`)，取代歷史雙端 SSOT，由 Rust 作為物理計算、資格審查與數值診斷之唯一擁有者，前端 TypeScript 舊模型凍結並拒絕 runtime 引用。
  2. **高頻遙測與渲染極致熱路徑優化**：整合 PR #461（Tape Compass 樣式快取）、PR #463（`.slice(0, 4).every()` 展開）與 PR #465（`readFour` 迴圈展開），消除 60Hz 渲染與遙測解碼中的高頻閉包分配與樣式計算瓶頸。
  3. **Release 版本單一真理契約與支援矩陣維護**：依據 `scripts/validate_version_consistency.py` 規範，Runtime version 以 `frontend/src-tauri/tauri.conf.json` 為 SSOT，並同步更新 `backend-rust/Cargo.toml`、`backend-rust/Cargo.lock`、`frontend/src-tauri/Cargo.toml`、`frontend/src-tauri/Cargo.lock` 至 `11.45.21`。同步更新 `SECURITY.md` 支援版本矩陣（`1.7.x` 支援、`1.6.x` 維護、`< 1.6` 停止支援）。
- **Action**：
  1. 同步遞增 `backend-rust/Cargo.toml`、`frontend/src-tauri/Cargo.toml`、`frontend/src-tauri/tauri.conf.json` 至 `11.45.21`，並刷新對應 `Cargo.lock`。
  2. 建立 `docs/releases/v1.7.1.md` 發行說明文件，涵蓋 PR #460、#457、#461、#463、#465、#464、Tauri 2.12 對齊與 Dependabot 安全升級。
  3. 更新 `SECURITY.md` 中英文支援版本矩陣至 `1.7.x`。
  4. 更新 `README.md`、`README.en.md` 與 `docs/contracts/tuning_responsibilities.md` 中的 v1.7.1 狀態。
  5. 依使用者指示做好所有 Release chore 準備工作，不執行 git commit 與 git push main。
- **Evidence**：`python scripts/validate_version_consistency.py` 驗證 `11.45.21` 通過；前端測試通過；後端測試通過；`git diff --check` 通過。
- **Skills**：`portable-release-validation`。

## 2026-10-03 / Tauri 相依 PR 的跨端版本合約（Sol as Codex）

- **依賴合約**：`tauri-plugin-process 2.4.0` 與 `tauri-plugin-updater 2.13.0` 的 Rust manifest 都要求 `tauri 2.12`；不能只補 JavaScript lockfile 就假定插件 PR 可獨立打包。先將 Rust Tauri 2.12.0 與 JavaScript API 2.12.1 對齊、保留兩端舊插件，再於後續 PR 同步更新兩端插件及 Cargo／pnpm lockfile。
- **本地證據**：原生 Tauri 5 個測試及前端 1099 個測試通過；這些證據不等於遊戲或 OTA 更新驗收。
- **採用技能**：`pr-author-maintainer`、`pr-review-evaluation`、`portable-release-validation`、`agent-governance-audit`、`halfmoon-design-system` 與 `ponytail`。

## 2026-10-01 / v1.7.1 Rust 調校唯一 owner（Bagley as Dot）

- 使用者授權取代 #430 Twin SSOT；專用分支與 draft PR #460，未合併／發行。#458、#459 未合併；loaded-sweep/v4 以 main 的完整 capture summaries 鎖定。
- Rust 擁有機械／定位、ICE/EV 量測、readiness、能力過濾、推薦、輪胎證據、profile 預設、實驗模型與 dyno 數值 guidance。桌面／Companion 使用同一 provider result；offline CLI／MCP 新 workflow 入口直接重用 library。
- CLI、MCP quick 與 desktop experimental 為三個明確 legacy model，保留既有 wire output；新推薦明確 Rust version，歷史持久化不變。
- 發現並補上 toFixed binary rounding 與 width*(aspect/100) 運算順序邊界；不可重寫既有 21 tuning／10 EV golden，也不可缺檔自動生成。
- 新增 React hook 真實非同步順序／失敗重試測試；build boundary 拒絕 TS legacy solver 進入產品。capture replay 在 receiver mutex 外；LAN allowlist 不變。
- 驗證結果見 PR 精確 commit；Windows 平台驗證交由 CI，未聲稱 Linux 已跑 Windows 原生 UI 或遊戲實測。


### 2026-10-01 / PR #460 獨立審查後的來源邊界修補

- 審查指出「把公式搬到 Rust」不等於「客戶端 supplied peaks 是後端合格證據」。撤回完成宣稱；workflow 改用 Rust 重播不可變 capture 後的 opaque qualification，裸 ICE peaks／EV moments 不得建立 measured recommendation。
- 保存時載入 backend-only、明確版本的 evidence metadata，重組推薦並比較；ICE 必須匹配保存觀測與 engine dependency，EV 同時保存原始 frames 及資格紀錄。重播只在接收器鎖外，離線 CLI 仍共用 library。
- EV preview 503 會顯示 error 並自動重試；Step 2／4 不再把 pending/error 顯示成缺少車輛或引擎輸入。新增實際 React 元件重試／訊息回歸及真實 capture persistence/restart/篡改負例。
- MCP／離線 CLI 保持唯讀：cold-cache 只重播、不新增 qualification；已保存資格可重用。新增 cache 不變回歸，完整 Rust 預設／no-default-features suites 通過。
- EV 真實桌面投影漏掉 SteerInput，完整 capture fixture 曾掩蓋 transport 缺欄；補上通道並以實際 React session 投影對照 frozen transport contract，Rust API 重播同一投影驗證資格／保存與缺 steering 拒絕。

### 2026-10-01 / #462 Road 模型修正（Bagley as Dot）

- 使用 physics-tuning-math、modular-refactoring、pr-author-maintainer；使用者授權納入PR460。逐commit固定輸入重播定位972e9c2首次引入高扭力退化；397/412、EV445、446後續limiter修補不是固定輸入公式變更來源。
- v3以兩個既有先驗的較短齒比作工程啟發式；明確不把traction上限說成物理下限，不宣稱最佳起步。保留低功率、v4量測、共同網格與無解；新增後端運動學診斷。
- Road正式推薦升v2；歷史v1依凍結gearing v2驗證。舊goldens不改，新基線分檔；歷史與新模型都須經相同資格及保存檢查。
- 實車資料仍未補齊；因果、矩陣、候選輸出及界限見docs/tuning/aego-road-launch-v3.md。沒有合併／發行或關閉462。
- 獨立審查重現歷史v1驗證曾照抄caller的v3標籤／roadLaunch；改為檢查版本專屬保留metadata，保留真正無標籤的v1相容，並拒絕非Road偽造診斷。

### 2026-10-01 / Road v3 理論覆核與有效上限診斷（Codex as Codex）

- 採用 `ponytail` full、`physics-tuning-math`、`pr-review-evaluation`、`pr-author-maintainer`；依使用者要求委派 `gpt-6-luna` 只讀研究 Rspeed。完整推導與研究路線見 [Road v3 文件](../docs/tuning/aego-road-launch-v3.md)。
- `Rfirst=max(Rspeed,A/T)` 等價於功率峰值一檔速度 `min(Vbaseline,KT/A)`，可限制高扭力長一檔退化並保留低扭力縮短。Rload仍是特定抓地先驗上限，max並非無滑移保證；#462合成例要求輪上力約3.86g，同一μ=1先驗下可傳遞扭力約峰值25.9%。固定速度、動力帶及最適換檔尚未校準。
- 正式workflow的診斷曾把名義engineMaxRpm當有效上限；原Beetle capture辨識5248但診斷輸出5999.9966，新qualification/workflow回歸先失敗。最小修正讀取proof已覆蓋的engineCalculation.effectiveRedline，缺省回退名義值；不重寫引擎身份、起步／頂檔目標或歷史v1。
- 兩組Beetle／Pajero limiter capture的正式診斷回歸通過，並檢查偽造snapshot不能決定有效上限。完整Rust locked suite為119 passed／3 ignored（兩個選用效能probe及一個需要真實Windows音訊／GSMTC的測試）；前端154 files／1099 tests passed，1既有skipped；Cargo fmt及git diff --check通過。獨立Node核對14個新基線的目標／取整誤差與扭力分段性質通過。
- Luna建議先做固定環境、同車齒比掃描與重複0–100 A/B，再補T(n)、起步控制、抓地／滑移及阻力資料建模。現有moving loaded sweep不能唯一辨認launch target，故不換另一組未校準Rspeed常數。未做新遊戲試車；#462保持開放。

### 2026-10-02 / #462 Pagani 靜態回報與端點界限（Bagley as Dot）

- 採用 `physics-tuning-math`、`pr-author-maintainer`；保留另一工作樹的6e49801有效上限修正，main仍為ca195c7。沒有平行修正或合併其他PR。
- 已補車型、完整七速與靜態規格，沒有Step 3動態資料。新增獨立report fixture、唯讀release TS重播及兩個Rust回歸；歷史1400kg合成案例不改標為Pagani，原始21/10 goldens不變。
- 正式Step 1換算得到1104.0451416kg／1117.197245Nm、名義後輪半徑.3457m。v1.7任意AWD分配的Rload≤3.72377003，而回報FD3.78／G1=1.00要求≥3.7611，不能僅靠RPM補值解釋。原始保存值／輸入入口／人工調整尚未證實；不杜撰量測覆蓋。
- 顯式8000/6000/9000RPM比較情境可得到舊版同七比值但FD3.74；v3為FD3.88、一檔3.51。另驗證缺失RPM預設與歷史合成RPM情境。新資料未確認額外公式缺陷，故不改v3常數。
- Linux Rust locked完整121 passed／2 ignored；no-default-features完整113 passed／2 ignored；前端154 files、1099 passed／1 skipped，TypeScript/Vite build、Cargo fmt、git diff --check、歷史TS唯讀重播通過。未執行新遊戲／Windows GUI驗收。
- 更新#462矛盾敘述與模型文件；PR #460維持使用者授權Ready、Issue開放，未合併／發行。README原draft敘述同步修正。

## 2026-10-01 — v1.7.1 後端 SSOT 第一階段（Bagley as Dot）

- 採用 skills：physics-tuning-math、modular-refactoring、huge-component-refactoring、halfmoon-design-system、pr-author-maintainer；測試規範來源為 rules/testing-strategy.md（無 testing/SKILL.md）。
- main ca195c7 的 Rust range normalization 曾把正值小於 1 的 minima 拉高；遷移以桌面行為為準，新增 66 組凍結 mechanical fixtures，原 21 tuning / 10 EV fixtures 不改寫。
- `/api/tuning/mechanical` 為無狀態計算入口，不使用 engine mutex。provider 使用完整草稿 key，桌面與 Companion 共用結果。engineDependencyKey 只適用量測，不足以識別底盤草稿。
- 驗證：Rust locked 全套通過；前端 150 files / 1092 tests 通過；tsc + Vite build 與 diff check 通過。Linux 原生 Windows HUD 未驗收。
- 全量 SSOT 尚未完成：量測資格、齒比、readiness、建議組合與診斷繼續遷移；PR 保持 draft。

## 2026-09-30 / v1.6.2 Release Chore 發行整備、依賴雙端對齊與多 PR 依序整合（Gemini as Antigravity）

- **來源／狀態**：`local`／`verified`；審查並依序合併 PR #451、#453、#447，關閉重複之 #452，完成 v1.6.2 版本前置整備與雙端版本契約遞增（`11.45.20`）。
- **Learning**：
  1. **Dependabot 雙端跨語言生態路徑脫鉤陷阱**：在多語言與 Desktop 架構中，若 `.github/dependabot.yml` 將 cargo 指向 `/frontend/src-tauri` 但 npm 設為根目錄 `/`（而非 `/frontend`），Dependabot 升級 Rust Crate（如 `tauri-plugin-updater` 2.12.0）時無法同步升級前端 `@tauri-apps/plugin-updater`，導致 Tauri 打包檢查拋出 fatal version mismatch。在 PR 中同步升級前端 NPM package 並刷新 `pnpm-lock.yaml` 可解除 blocker，未來應將 npm 配置路徑修正為 `"/frontend"`。
  2. **多 Agent / Jules 紀錄衝突排解**：當多個 Jules 或 Agent 同時向 `.jules/bolt.md` 末尾追加經驗紀錄時容易引發 Git 內容衝突。Rebase 循序保留各方條目可乾淨恢復 MERGEABLE 狀態且不破壞歷史脈絡。
  3. **Release 版本單一真理 (SSOT) 驗證契約**：依據 `scripts/validate_version_consistency.py` 規範，Runtime version 以 `frontend/src-tauri/tauri.conf.json` 為 SSOT，並嚴格要求 `backend-rust/Cargo.toml`、`backend-rust/Cargo.lock`、`frontend/src-tauri/Cargo.toml`、`frontend/src-tauri/Cargo.lock` 保持 100% 一致。
- **Action**：
  1. 依序合併 PR #451 (`perf: Optimize sessionDebriefMath processing loops`)、PR #453 (`perf: optimize resolveColor in telemetry chart primitives`)、PR #447 (`deps(rust)(deps): bump the rust-dependencies group in /frontend/src-tauri with 2 updates`)。
  2. 關閉已由 PR #450 覆蓋之重複 PR #452。
  3. 同步遞增 `backend-rust/Cargo.toml`、`frontend/src-tauri/Cargo.toml`、`frontend/src-tauri/tauri.conf.json` 至 `11.45.20`，並刷新對應 `Cargo.lock`。
  4. 建立 `docs/releases/v1.6.2.md` 發行說明文件。
- **Evidence**：`python scripts/validate_version_consistency.py` 驗證 `11.45.20` 通過；前端 149 檔案 1089 tests 通過；Vite build 成功；Rust sidecar & tauri check 通過；`git diff --check` 通過。
- **Skills**：`portable-release-validation`、`pr-review-evaluation`、`pr-author-maintainer`。

## 2026-09-28 / AEGO 六項實車驗收完成與 PR 文件同步（Codex as Codex）

- **最新驗收狀態**：使用者明確確認 PR #446「In-Game Confirmation & Remaining Evidence」六項均已完成，包含基準／候選各至少三次可比試車、0–30／0–60 與換檔記錄，以及 v4 補丁後的獨立新實車量測。此狀態取代下方 2026-09-27 歷史紀錄中的待完成項目。
- **證據歸屬**：六項完成依使用者確認；已保存 capture 與重播仍分開標記。不虛構本輪未附的各次秒數、候選完整齒比、新 observation ID 或性能提升比例；不把定量驗收改成由 fixture 代替。
- **同步範圍**：更新中英文 README、調校索引、[修正／驗收紀錄](../docs/tuning/aego-low-power-20260927.md) 與 PR 內文，回覆 Reviewer 的驗收缺口及後續整合順序。產品程式、fixtures、原始量測與遊戲設定不變；文件檢查採 `git diff --check`。
- **Draft 與整合**：程式碼 head `0fc20cf` 的 14 checks 成功、當前無合併衝突。可建議解除 Draft 進入正式審查，但本輪僅評估、未切換；#445 若先合併，須另行 rebase 並核對新 head 的完整驗證。驗收完成不等於全車款校準，也不授權自動合併／發布。
- **採用技能**：pr-author-maintainer、pr-review-evaluation；維持作者／審查者身分區分、Living Changelog 與精確 head 驗證。輪詢保持暫停。

## 2026-09-27 / EV 獨立量測與齒比基礎模型

- **分流契約**：EV 開關可持久化，與傳統檔位數互斥；同樣四個步驟，使用獨立的 `ev-measurement/v1`、`ev-capture/v1` 與 TS/Rust EV solver。ICE archive、peak-RPM AEGO、Companion 傳統量測命令不能接收 EV 流程。車輛／模式／量測配置改變會失效結果；驗證快照拒絕兩種模型混用。
- **實測學習**：Taycan 的持續正功率平台不等於限轉；需分開保存正輸出曲線、高轉速零輸出與低打滑的 RPM／車速映射。A/B/A 二檔 2.00→2.20→2.00 的錄製回放可重現約 +10% 並回復的映射變化；不據此宣稱辨識單顆馬達、抓地力或最佳換檔點。
- **單速與能力邊界**：單一前進檔可完成 EV 流程；檔位數與可調能力互不推導。終傳與各檔預設鎖定，未顯示的比值保存 null，仍可量測基準。只有已知、確認可調的終傳可預覽變更；鎖定或未知數值不進入待套用設定，不沿用傳統 gearbox 的 Full 預設。
- **驗證與來源**：前端 145 files／1,030 tests 與 build 通過；Rust 完整 gate 87 passed／3 ignored、Cargo fmt 通過。TS/Rust 共用十個 EV golden cases，含單速、全鎖定、未知齒比、僅終傳可調。選用瀏覽器測試 mock 全部 backend HTTP/WS，驗證跨步驟、模式失效、保存再載入、六種主題組合與繁中標籤；不注入遊戲 UDP。實際單速 EV、新 UI 遊戲操作與最佳化效果尚未實機驗收。採用技能、交接與工程一手來源見 [EV 模型文件](../docs/calibration/ev-foundation.md)。

## 2026-09-27 / Pajero 首筆切斷掉轉與功率峰值近限轉（Codex as Codex）

- **重現**：ordinal 2652／PI600 的 v3 匯出已有 30.297 秒有效資料與 13 箱，仍卡高轉。7998 RPM 正輸出後首筆負輸出已掉至 7917 RPM，低於 99% 進入門檻約 7919 RPM；取樣影格不是斷油觸發瞬間。保存前 20 秒、1,197 筆必要通道 fixture，原始完整檔不動。
- **修補**：v4 以緊鄰前一筆合格正輸出證明接近上緣，再確認有界掉轉及多影格恢復；負輸出／中斷清除該參考，不能沿用歷史最高點。保留 4% 範圍、三循環、6 秒及控制 gate，Pajero 在 17.828 秒重播就緒，Beetle 仍為 19.281 秒。
- **峰值與上限分離**：切斷／恢復循環不能依賴「功率峰值＋5%」；功率平台或上升曲線可一直延伸到斷油。新增近限轉峰值／平台／持續上升正例，沒有切斷與過期上緣負例；不外推不可達的功率、不等同最佳換檔點。軟限轉及其他輸出切斷辨識仍有工程先驗限制。
- **提示與技能**：高轉不足提示要求已反覆斷油者匯出資料，而非無限延長試車。採用 physics-tuning-math、ponytail、halfmoon-design-system、pr-author-maintainer；沿用同一分析 reducer、Halfmoon 狀態元件與 Draft PR，不加依賴。詳見 [修正紀錄](../docs/tuning/aego-low-power-20260927.md)。
- **建置順序**：Rust 的 build.rs 會將 frontend/dist 的雜湊資源路徑寫入 include_bytes!；不能與會清空 dist 的前端 build 並行。此次並行先出現資源路徑不存在，待前端完成後以同一隔離 target-dir 重跑，86 passed／3 existing opt-in ignored；不需停止 dev 服務。

## 2026-09-27 / AEGO 斷油循環與齒比顯示補強（Codex as Codex）

- **可重現盲點**：VW Beetle 已在約 5250 RPM 斷油，但功率切斷伴隨掉轉超過 50 RPM，v2 的窄平台計時反覆歸零。完整 9,070-frame capture 到 152.172 秒才就緒；不可把包含中斷的總時長寫成連續全油門。
- **最小修正**：v3 以同檔、有載、切斷／恢復各多影格的三次有界循環取代正功率平台推論。保留 5 km/h、500 ms、6 秒有效正輸出及低轉覆蓋，不將負輸出放入峰值或有效時長；控制／換檔／斷流中斷會重設待確認循環。相同完整 capture 重播於 19.281 秒就緒。
- **版本與證據**：第一份歷史 capture 在 v3 可辨識真實斷油而就緒，第二份仍不足 6 秒；這修正了下方初版 v2「兩份均需補測」的結論。v2 摘要不能直接升版，必須重播原 capture；Road 公式版本仍為 v2。加入去位置等無關通道的前 20 秒真實 fixture 及負例。
- **顯示**：左齒比窗格依檔數展開，右圖依最新要求維持 16:9，窄視窗改上下排列；Halfmoon 六種主題與 4／6／10 檔 smoke check 通過。使用既有語意色與網格，不加依賴。
- **驗收邊界**：使用者確認公式修正已讓本車產出實際可用設定；未據此虛構三次定量試車、候選套用值或跨車款校準。詳見 [修正紀錄](../docs/tuning/aego-low-power-20260927.md)。輪詢暫停，Draft 不自動解除。
- **採用技能**：physics-tuning-math、halfmoon-design-system、ponytail、pr-author-maintainer。Rust 測試採單工作與獨立 target-dir，避開 Windows 記憶體不足與正在執行的 sidecar 檔案鎖，不停止使用者遊戲或服務。

## 2026-09-27 / AEGO 起步瞬態與低功率 Road 齒比（Codex as Codex）

- **可重現盲點**：低於 1 km/h 且 ClutchInput=0 的瞬態仍會污染功率峰值。兩份本車 capture 的固定分箱峰值約 3984 RPM，不能把約 3365 RPM 的瞬時峰值當成換檔硬上限，也不能歸因為 NA 標籤。
- **相容性**：保留原始觀測，分析另帶版本與 observation ID。重播使用同一採樣 reducer，缺少 capture 或未通過 6 秒／覆蓋 gate 就阻擋新推薦；初版 v2 兩份舊 capture 均未就緒，後續 v3 斷油循環調查及更正見上方紀錄，不為了得到結果放寬門檻。
- **幾何限制**：共同分配起步與頂檔總減速比，整數百分位網格保留端點與全檔間距；無解是模型衝突，不是汽車無法行駛。重複夾至 0.40 不是合法修復。
- **證據邊界**：真實 fixture、TS/Rust golden、全量本地測試與隔離 Halfmoon 元件檢查不等於實車起步可用；Race 六速初始設定不能誤寫成原廠四速。詳見 [修正紀錄](../docs/tuning/aego-low-power-20260927.md)。
- **採用技能**：physics-tuning-math、ponytail、modular-refactoring、halfmoon-design-system、pr-author-maintainer。保留既有依賴與其他賽事公式，沒有完整曲線最佳化器。

## 2026-09-26 / Rust 原生媒體補強與 Python 後端接替（Codex as Codex）

- **證據**：基準 Rust 並未缺少 WASAPI／GSMTC；使用者啟動 Spotify 後能讀到原生頻譜與專輯資訊。但把選定裝置設為已移除 ID 可重現持續 unavailable，Python 參考會退回預設裝置。Rust 已補 fallback 與預設裝置／重新連接偵測。
- **並行邊界**：媒體 snapshot 不得同步等待原生查詢，否則共用 overlay worker 的音訊廣播會被拖慢。single flight、timeout、退避及 stale grace 可同時保護 HTTP 延遲、執行緒數與錯誤可見性；新 WS client 需收到 config／audio／media 初始快取。
- **相容性**：真實車庫使用 display_name，REST Preset 使用 car-name.json；MCP 必須依實際資料欄位與檔名讀取，且不可跨車輛 fallback。CLI 舊 `tuning-dev/v1` 與正式調校核心數值不同，移植使用 28 組 Python oracle 保留輸出，沒有重算 golden。
- **MCP 檔案邊界**：遞迴掃描需使用不跟隨連結的 entry file type，跳過 symlink／Windows junction；否則唯讀工具仍可能讀到目錄外資料或循環掃描。已用暫存目錄及真實 junction 驗證，不刪除外部 sentinel。
- **移除邊界**：Python HTTP／MCP／CLI／PyInstaller 已移除；車庫與開發資料路徑沿用。維護及發行工具仍可使用 uv，requirements 不再安裝 Python 原生音訊／HTTP runtime。第二個 Cargo binary 加入後須指定 default-run，否則舊 cargo run 入口失效。
- **驗證**：75 個繼承 HTTP method/path、26 個 MCP tools、Rust 全／無 HUD 契約、Spotify metadata／封面／真實 WASAPI 與失效裝置恢復；前端只有測試及 build，未啟動。完整命令、結果與限制見 [接替紀錄](../docs/backend-rust/parity-hardening.md)。
- **release 實機補驗**：Spotify 暫停時可能仍提供完整 GSMTC metadata／封面，但沒有可驗收的 WASAPI 串流；這不等於 WinRT 失效。取得使用者播放控制授權後，以 GSMTC 恢復播放並指定 release sidecar 重跑 opt-in：1 passed，連續 32 頻帶、124,176 bytes 封面、快取狀態及失效裝置 fallback 均通過；隨後恢復 paused 並重新查證。沿用 `portable-release-validation`，未啟動應用程式前端。
- **環境**：Windows 高平行 Rust 連結曾遇到 os 1455，使用 `-j 2` 完成；不修改 paging-file。API／CLI／裝置證據不等於 HUD 畫面、實際遊戲、Discord 或 Android 驗收。

## 2026-09-26 / Rust 效能承接、文件治理與 Wiki 對齊（Codex as Codex）

- **採用技能與 ownership**：`modular-refactoring`、`agent-governance-audit`、`cross-agent-collaboration`、`pr-author-maintainer`、`ponytail`。依使用者授權由 Luna 子代理盤點歷史 PR、處理 Road/SQLite 局部優化與文件；主線整合 writer、profile I/O、快取、測試與發布。
- **可重現缺口**：UDP socket 與 processing worker 分離不代表磁碟 I/O 已隔離。原 Rust 在持有 engine lock 時同步寫 SQLite/profile，慢磁碟仍可延遲 live frame。新增有界 FIFO writer、預留 finalizer、飽和丟樣指標、stop/shutdown drain；profile 首讀與合併寫入另由 worker 執行。外部鎖住 SQLite 時仍發布 120 個 frame，stop 後資料全數可讀；Road 身分切換亦不等待磁碟。
- **交易與生命週期**：SQLite batch prepare-once 需同時保留 rollback；lap rows、metadata、session totals 必須同交易，否則可留下 finalized metadata 卻沒有 lap rows。明確 clear 也須完成已接受 session 的 finalizer，避免反覆 start/clear 耗盡保留空間。
- **量測教訓**：減少迴圈內 Vec 不足以推定 matching 較快；初次 probe 反而變慢。索引深複製完整 JSON 才是明顯配置來源，改為借用 point，並以完整 JSON 等值與交錯舊／新量測核對。原始資料、歷史 PR 對照及限制見 [效能承接盤查](../docs/backend-rust/performance-inheritance.md)。
- **文件邊界**：Skills/README 以 Cargo 作產品後端 gate，Python 限維護／發行工具與 frozen fixtures；不重寫歷史日誌。Wiki 7 頁已推送至獨立 repo `master` 的 `2b6937c`，明確區分 v1.6.1 Rust/MCP Beta、後續 #426 平台工作及未發布的 #443。
- **驗證與限制**：Rust default 80 passed、no-HUD 72 passed；Road 9 項在最後借用修改後再通過。原生宿主與性能 probe 為 opt-in；原 Spotify 實機驗收見接替紀錄，本輪未重新控制播放器。未啟動前端、遊戲或其他裝置，不從契約測試推定高負載尾延遲或所有原生驅動皆已驗收。

## 2026-09-26 / Python Release 與 Rust 性能對照（Codex as Codex）

- **來源與方法**：v1.6 tag `cd96d86` 是引入 Rust 前公開 Release。驗證 asset SHA-256 後，從 Full portable 的 include_bytes payload 抽出原始 PyInstaller sidecar，未啟動前端；與 `caf518a` Rust release 交錯七輪，各用新資料目錄及隔離 UDP port。Road 另以 release-tag 原始 Python 模組與 Rust library、相同 fixture 做 21 次函式計時及完整輸出比對。
- **結果與邊界**：啟動 1,757.33→89.25 ms，Working Set 83.33→29.49 MiB；settings/language/MCP initialize 中位數減少 71.9%/87.4%/75.4%，Road summary/matching 減少 87.8%/94.0%。UDP→JSON WS 中位數反而 0.398→1.268 ms，七輪皆 130 processed／0 dropped，不能宣稱所有路徑加速。Private Bytes 不等於駐留實體 RAM；啟動未清 OS cache；MCP initialize 不能代表全部工具。方法、raw samples、hash 與重現命令見 [Release 性能對照](../docs/backend-rust/release-performance-comparison.md)。
- **CI 時序修正**：`caf518a` Windows portable job 在 Road start 時收到 stale telemetry 409；測試原先在送 frame 後做 SQLite 前置作業，可能超過 2 秒窗口。兩個 lifecycle 測試改為每次 start 前送新遞增 frame，產品 freshness 條件不變。
- **驗證**：完整 Cargo gate 80 passed／3 ignored；opt-in release comparison 七輪皆成功、完整輸出在 abs/rel 1e-6 容差內一致；維護工具 53 passed；Cargo fmt、兩個新 benchmark 工具 Ruff、diff check。無前端／遊戲／HUD 畫面驗收。
- **60 Hz 後續調查**：改用獨立固定 deadline sender，recorder 關閉／開啟各 30 秒，前後及 Python 控制組共八個 streams 皆 1,800/1,800 接收，Rust queue peak=1/end=0，writer 無丟樣或失敗。找到 App::process 每幀 clone 651 輛車的 Drag database；移至 App::new 一次設定後，Rust 中位數 1.309/1.294→0.231/0.230 ms，p95 2.031/2.007→0.276/0.271 ms。新增經 App prepare/process/analysis/clear 的兩車非 fallback 名稱回歸。最終 default 81 passed/3 ignored、no-HUD 73 passed/2 ignored、release bins build 成功。修正前此負載已無塞車，修正後降低固定處理成本；單 consumer/localhost 不代表遊戲滿載驗收。

## 2026-09-26 / Rust API 全量物件成本與資料庫讀取盤查（Codex as Codex）

- **可重現成本**：`json!(owned_value)` 經借用 Serialize 重建 Value，不會自動 move；analysis/MCP 已擁有的 Vec/JSON result 應直接移入 `Value::Array`／response。Drag status 原先為 len 複製整段 session；save 的 snapshot 仍需 ownership，但磁碟 I/O 不需持有 engine lock。
- **SQL 範圍與排序**：Road 清單原先在 Rust parse 完 capture 才移除，恢復舊 Python 的 SQLite JSON projection。MCP 改為讀取時先按 ordinal stride 決定是否 decode、owned map retain；snapshot 只取最後一點。原 full-session 查詢以 session/distance index 加暫存 B-tree 排序；新增 `(session_id,id)` index 保留順序並避免搬動大量 raw JSON。
- **比較陷阱**：v1.6 HTTP analysis 與 MCP 使用不同 DB 路徑，必須用相同 fixture 同時填入 root 和 sessions/，不能把空結果當成速度優勢。Storage overview 的生成檔案本來就跨版本不同，從等價與百分比比較排除。Windows `uv` 工具只做客戶端與 fixture，產品仍不依賴 Python。
- **盤查範圍**：兩個明確指定 Luna 的子代理分別實作／覆核 MCP-SQLite 與 Road projection；主線處理整合、API ownership、測試和同機 release 測量。未量測的 Discord/profile/dyno/settings/thumbnail/audio 等成本仍列候選，不將靜態 clone 清單說成 profiler 結果。詳見[盤查](../docs/backend-rust/performance-audit.md)。
- **採用技能**：`modular-refactoring`、`cross-agent-collaboration`、`pr-author-maintainer`、`ponytail`。保留 API shape、raw/legacy units、window/stride、路徑安全與交易回滾；損壞 DB 未抽中列不再 decode 的邊界另有測試與文件，不隱藏語義範圍。
- **正式 API 測量**：實際官方 Python v1.6、Rust `3cf6bb0` 與修正後 release 各三輪，每 workload 90 樣本；九個 process 的 23 個可比較回應一致，storage 因版本生成檔案不同排除。Rust 本輪 MCP sparse／snapshot、Road list、Drag status 中位數耗時減少 84.8%／97.4%／73.4%／86.7%；HTTP 10k points 減少 42.8%，Debrief／MoTeC 減少 17.0%／15.0%。Road list、laps、MCP sessions／summary 仍慢於 Python，全部樣本與限制見[正式報告](../docs/backend-rust/api-workload-performance.md)。
- **錄製與驗證**：新增索引後另跑 Python／Rust 各 30 秒固定 60 Hz；Rust 1,800/1,800 收齊，p50/p95 0.229/0.269 ms，telemetry 與 writer queue peak=1/end=0，6 batches、0 dropped／failed，未見積壓。完整 Cargo default 84 passed/3 ignored、no-HUD 76 passed/2 ignored、維護工具 53 passed；Ruff 全域 check/format、Cargo fmt、release bins build 通過。未啟動前端，未量 cold cache、100k points、多 client 或遊戲滿載。

## 2026-09-26 / Tape Compass HUD 解析度與比例修復

- **分支與技能**：`codex/fix-tape-compass-resolution` 從 `origin/main` 的 `ec7d769` 建立。採用 `ponytail`、`halfmoon-design-system`、`huge-component-refactoring`。
- **可重現根因**：#421 固定使用 `800×52` bitmap，CSS 卻以 `50vw×52px` 顯示；2560×1440 瀏覽器實測顯示為 `1280×52`，橫縱比例分別為 0.625／1，且未處理 DPR。改以 CSS 尺寸作為繪圖座標、按 DPR 配置 bitmap，尺寸不變時不重設 bitmap；隱藏時不採用舊 bitmap 尺寸，避免反覆倍增。
- **可讀性與真實 DOM**：固定讀數與捲動方位標籤分行，保留 50vw 寬度並將高度調為 76px。瀏覽器另重現上下切換時 `parentElement` 為唯讀所造成的 TypeError；移除手動賦值，交由 DOM 掛載方法維護父節點，並使既有 mock 的 `parentElement` 同樣唯讀。
- **驗證**：修改前 141 files／996 tests 通過；修改後 `pnpm -C frontend run test` 為 142 files／1004 tests 通過，`pnpm -C frontend run build` 與 `git diff --check` 通過。新增 HUD-owned 測試驗證尺寸／DPR 幾何比例、視窗縮放、DPR 改變及隱藏後恢復，不斷言繪圖 API 次數或刻度像素座標。
- **瀏覽器證據與邊界**：以實際 renderer、template、manager 與字型製成獨立靜態頁面，透過限 loopback、僅提供兩個預覽路徑的 HTTP server 驗證；未啟動前端、後端或桌面控制。720p／1080p／1440p／3440 超寬／4K 及 DPR 1／1.25／1.5／2 通過；4K、DPR 2 的羅盤為 CSS `1920×76`、bitmap `3840×152`。上下切換、隱藏後縮放恢復、重建與亮暗背景均通過；不代表 Tauri WebView、實體螢幕或真實 FH6 遊戲驗收。

## 2026-09-25 / PR #426 移除 macOS 與同步 main

- **範圍**：依使用者要求，平台發行保留 Windows Full／Lite 與 Linux x86_64 Full，移除 macOS workflow、Tauri config、打包／smoke 分支及 OTA channel。上述 macOS 紀錄保留為歷史，不代表目前支援。採用 `pr-review-evaluation`、`pr-author-maintainer`、`portable-release-validation`、`halfmoon-design-system` 與 `ponytail`。
- **整合**：先審查並合併 #436、#439、#440，#441 因輪胎輸入驗證回歸而關閉，再將 main `a0b323d` 整合至 #426。工具列同時保留 Post-Race Analysis、disabled export tooltip 與 `localMotecLaunch`；三份語系保留最新翻譯與 LAN 字串，移除本分支重複加入的兩個 key。
- **可重現測試落差**：`scripts/tests/test_build_entry.py` 仍模擬舊 uv／Python 打包，但 `build_all.bat` 已使用 PowerShell／Rust；在乾淨 fixture 中缺少 `scripts/build_backend.ps1`。改為受控 Rust 建置腳本，驗證成功、backend 失敗、frontend 失敗與跨目錄路徑，沒有改動產品打包入口。
- **驗證順序**：backend build.rs 會將 `frontend/dist` 資產以 include_bytes 嵌入；前端重建會刪除舊 hash 檔案，因此 frontend build 與 Cargo 編譯不能同時改讀同一輸出。先完成並固定 frontend dist，再執行 default／no-default-features 與 Tauri 驗證。
- **本地證據**：前端 141 files／996 tests、Windows／LAN build；Python 與工具腳本 425 passed／8 deselected，Ruff check／format、Rust format 與版本一致性通過。新增 OTA carry 測試確認歷史 macOS channel 被忽略且 Linux channel 保留；這些測試不代表真實 FH6 跨機或 OTA 安裝驗收。

## 2026-09-23 / v1.6.1 Release Chore 發行整備、雙端版本遞增與高壓測試逾時防禦（Antigravity as Antigravity）

- **來源／狀態**：`local`／`verified`；完成 v1.6.1 發行整備與多組件版本同步（`11.45.19`），更新發行日誌草稿，並排查修復高併發測試逾時問題。
- **Learning**：
  1. **高併發 Vitest 下的大型壓力測試逾時防禦**：在 138 檔案並行執行下，包含 39,000 次轉換與 312,000 項斷言的極限壓力測試（`useTelemetry.stress.test.ts`）因 CPU 爭搶而偶發超過預設 5000ms 限制。為大型計算壓力測試指定顯式 timeout（`20000ms`）可徹底防止在 CI 或本機負載時 flakiness。
  2. **多端協同版本真理同步邊界**：本專案涵蓋 Rust Backend (`backend-rust/Cargo.toml`)、Tauri Host (`frontend/src-tauri/Cargo.toml`, `tauri.conf.json`)、Python 工具與 CLI (`backend/main.py`, `backend/agent_cli.py`, `backend/version_info.txt`)。版本遞增至 `11.45.19`（發行 Tag `v1.6.1`）需同步對齊全部入口與診斷 bundle 斷言，確保執行時回報與建置資訊完全一致。
- **Action**：
  1. 建立 `docs/releases/v1.6.1.md`。
  2. 同步遞增 `backend-rust/Cargo.toml`、`frontend/src-tauri/Cargo.toml`、`tauri.conf.json`、`backend/main.py`、`backend/agent_cli.py`、`backend/version_info.txt` 至 `11.45.19` / `11.45.19.0`。
  3. 更新 `tests/test_diagnostic_support_bundle.py` 與 `docs/guides/agent-cli-guide.md`。
  4. 更新 `README.md` 與 `README.en.md` 之 Android Companion Beta 標註與發行說明。
  5. 為 `useTelemetry.stress.test.ts` 壓力測試補齊 20000ms timeout 避免 worker 爭搶逾時。
- **Evidence**：後端 Rust 55 tests 通過；Python 377 passed, 8 deselected 全部通過；前端 138 檔案 982 tests 全部通過；Vite build 通過；`ruff check .` 與 `git diff --check` 通過。
- **Skills**：`portable-release-validation`、`pr-author-maintainer`。

## 2026-09-23 / Android Google Play 上架整備、RFC 1918 私有 IP 白名單與 Release AAB 構建合約（Antigravity as Antigravity）

- **來源／狀態**：`local`／`verified`；落實 Issue #433 與 PR #425 Google Play 商店正式上架規範，完成網路安全加固、權限最小化、模式分流與 Release AAB 打包。
- **Learning**：
  1. **Android Network Security Config 與 IP 白名單之雙層明文防禦**：Android 的 `network-security-config.xml` 中 `<domain>` 標籤不支援通配 IP 或 CIDR 遮罩（如 `192.168.*.*`）。若要滿足本地區域網路 (LAN) 通訊同時禁止公網明文 HTTP，最佳架構實踐為：在 `network_security_config.xml` 中移除全域 `usesCleartextTraffic="true"` 並嚴格規範信任錨點；並在應用層（`MainActivity.kt` 的 `buildOrigin` 與 `buildCompanionUrl`）實施 RFC 1918 私有 IP（`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`）與 Loopback/Link-Local 強制白名單校驗，嚴禁向公網發送明文 HTTP 請求。
  2. **Release AAB 簽名降級與 ProGuard WebView 保護**：在無正式上傳金鑰環境（CI/本地自動化測試）中執行 `:app:bundleRelease` 時，透過 Gradle `signingConfigs` 友善降級 fallback 至 Debug 簽名，可確保 AAB 產物構建可重現；同時必須在 `proguard-rules.pro` 中加入 `-keepattributes JavascriptInterface` 與 `@android.webkit.JavascriptInterface` 保留規則，防止 R8 混淆破壞 WebView 與 Native Compose 之間的通訊 Bridge。
  3. **正式版與開發版模式分流之使用者體驗護欄**：Google Play 面向的一般玩家不應被複雜的 USB/ADB 連線選項困擾。透過 `BuildConfig.DEBUG` 判定，正式發行版預設僅呈現直覺的相機 QR 掃碼配對，將 USB/ADB 入口收折於進階選項（標示為開發者選項）；開發版維持快速切換，兼顧生產純粹度與本機偵錯效率。
- **Action**：
  1. 建立 `companion/app/src/main/res/xml/network_security_config.xml` 與 `companion/app/proguard-rules.pro`。
  2. 修改 `AndroidManifest.xml`、`build.gradle.kts`、`MainActivity.kt`、`CompanionShell.kt`、`LanQrScanner.kt`。
  3. 撰寫 `docs/architecture/google-play-distribution.md` (V1)。
- **Evidence**：`:protocol-core:test :app:lintDebug :app:assembleDebug :app:bundleRelease` 全部通過；產出 `app-release.aab` (19.29 MB)；前端 941 tests、後端 47 tests、pytest 349 tests 全部通過。
- **Skills**：`pr-author-maintainer`、`portable-release-validation`。

## 2026-09-23 / Companion 平板整合與版型驗收

- **Scope**：Android Compose/WebView 外殼、Tauri 單一算牌 owner 的工作流 bridge、Rust 命令佇列與回覆、五張共用遙測卡、內嵌 Windows ADB 及多設備選單；本輪依使用者調整暫移 APP HUD。
- **實機發現**：Android WebView 中 `html/body/#root` 被既有 flex 規則壓為 0 高，即使子層有 `100vh` 仍導致方向盤圓弧過小；根容器以 visualViewport 高度固定後，五卡皆可用。平板旋轉後 `matchMedia('(orientation: portrait)')` 曾仍回 false，寬度斷點較可靠；390px 模擬顯示 Tires/Suspension 兩欄文字擠壓，改單欄卡內捲動。
- **連線與界線**：ADB `reverse --list` 的首欄在該平板回 `UsbFfs`，不能假定等於裝置 serial；連線需以指定 serial 的反向規則與實際 port 驗證。受控 324-byte UDP 回放在 Android 實機顯示五卡；APP 草稿輸入到 Tauri working draft、桌面算牌結果回 APP 均已觀察，但不等於 FH6 gameplay 驗收。APP HUD 預覽曾遭 Android `lmkd watchdog` 終止，依新範圍移除入口與專用程式碼，桌面 HUD 保留。

## 2026-09-23 / Companion LAN 與相機 QR 配對

- **Scope**：在既有 USB 除錯模式之外，Rust sidecar 增設獨立 LAN listener、限縮 Companion 路徑、一次性短碼與含所有非 loopback IPv4／實際 port／到期時間的 QR 契約；Android 依序嘗試各位址並保存配對工作階段，桌面設定產生 QR，連線狀態合成單一三色 badge。Android launcher 改用 `frontend/src-tauri/icons/icon.ico`；根目錄 `app.ico` 實為另一專案圖樣，未採用。
- **實機發現**：平板 `bd411745` 不用 `adb reverse`，透過 192.168.4.4 → 192.168.4.3:8002 的 Wi-Fi 連上 Companion；工作流程命令由 Android 送出、桌面 host exchange 收到並 ack，Android 再讀到 applied 與 snapshot。原生 WebView 對 LAN HTTP 無 `crypto.randomUUID()`，改用 `crypto.getRandomValues()` UUID。MIUI 的 CameraX 預設 SurfaceView 在 Compose Dialog 中全黑，`PreviewView.ImplementationMode.COMPATIBLE` 後實機截圖有即時畫面。
- **驗證**：Rust `cargo test --locked` 全通過（含 LAN host/origin/session/revocation）；前端 134 files／939 tests 與 build；Python 349 passed／8 deselected、Ruff check／format；Android `:protocol-core:test :app:lintDebug :app:assembleDebug` 成功，最新 APK 已安裝於平板。LAN listener 未授權靜態與工作流請求 401、拒絕管理 API 404、已認證 WS 101；實機顯示單一黃色 badge「桌面前端未連線」符合 sidecar-only 情境。
- **QR 實機驗收**：使用者以平板相機掃描本輪 sidecar 產生、含 192.168.12.3／192.168.4.3 的五分鐘 QR 後回報已連線。後端裝置紀錄的同一平板 `paired_at=2026-09-23T05:31:06Z` 證實本輪確實重新配對；重新安裝後的 Android SharedPreferences 與 WebView Connection 均顯示成功保存的 192.168.4.3:8002，代表前一個候選位址未成而落到第二個。後端曾顯示 `active_connections=1`，實機只有單一黃色「桌面前端未連線」badge，符合 sidecar-only 情境。沒有檔案或相簿匯入 QR 的產品入口。
- **驗收界線**：控制式工作流測試不等於實際 FH6 駕駛；本輪沒有將桌面 Tauri 主視窗叫到前景，故 QR 後的綠色雙端狀態仍待桌面前端連上時確認。Google Play 發行整備另追蹤 #433，非本輪完成事項。

## 2026-09-23 / Companion 原生外框與一致化 UI

- **決策**：Android Compose 統一持有 Telemetry／Tuning／Connection 分頁、離線提示、QR 優先的連線設定、折疊式手動欄位與診斷資訊；只有連線後的共用遙測圖表與 Tuning 內容由 WebView 呈現。原生與 WebView 對齊深色面板、青色作用中分頁及藍色操作按鈕；初次連線前延後建立 WebView。
- **實機驗證**：平板 `bd411745` 在 LAN 連線前後使用同一組 Compose 分頁；Telemetry 五卡、Tuning 等待桌面快照頁、Connection 進階欄位均可切換。切換 LAN／USB 會先斷開舊連線，避免模式與實際通道不一致；USB 無反向轉發時顯示 `ERR_CONNECTION_REFUSED`、重試與返回主畫面，返回後仍可用原生分頁。連線指示區分 WebView 載入、Companion 後端輪詢及桌面前端心跳，以免後端離線誤報為只有前端未連線。
- **驗證**：Android `:protocol-core:test :app:lintDebug :app:assembleDebug` 成功；前端 135 files／941 tests 與 production build 成功；Python Ruff check／format 與 349 passed／8 deselected。實機 sidecar-only 連線為黃色「桌面前端未連線」，停止測試 sidecar 後後端輪詢轉 Offline、badge 轉紅，沒有繼續誤報黃色；CI 結果見 PR #425 的最終驗證紀錄。

## 2026-09-23 / PR #426 Linux AppImage 本機驗證（Lynn as Hermes）

- **範圍**：在本機 Ubuntu 22.04 x86_64 容器中驗證 PR #426 Linux LAN release 路徑；隔離 worktree 為 `FH6-HorizonTuner-pr-426`，未改動 main worktree。文件補上本機建置命令，並新增 root `/.pnpm-store/` ignore，避免 pnpm cache 讓 PR worktree 顯示未追蹤檔。
- **工具鏈與建置**：Node 22.23.2、pnpm 11.27.0、uv 0.12.18、Rust stable。版本一致性、Rust format、Rust no-default-features tests、release helper pytest、Tauri host tests（5 passed）、LAN frontend production build 與 Linux native backend build 均完成。Linux AppImage 與測試 updater signature 成功產生；AppImage 為 86,911,480 bytes，signature 為 436 bytes。環境原先帶有 `UV_PYTHON_PREFERENCE=only-managed` 時，`uv venv --managed-python` 會拒絕執行；本機指南用 `env -u` 限定移除此衝突變數。
- **封裝 smoke**：`smoke_native_release.py` 回報 runtime `linux`、10 個 frames、HTTP requested port 44595 fallback 至 37015、UDP telemetry port 43204，且 shutdown 為 `clean`。另以 DBus + Xvfb 啟動 AppImage，5 秒內建立 `FH6-Horizon Tuner` 視窗。
- **前端測試差異**：標準 5 秒 timeout 的完整本機 Vitest 首次有 1 個 stress test timeout；同一 stress 檔 22 tests 在 30 秒 timeout 下通過。完整 140 files／989 tests 在 `--testTimeout=30000 --maxWorkers=2 --no-file-parallelism` 下全通過，用時 107.60 秒；PR 上標準 frontend CI check 亦為 pass。沒有修改測試斷言或其標準 timeout。
- **邊界與工具限制**：Xvfb 視窗建立不等同實際桌面／Wayland 操作；OTA 真實安裝、跨裝置遊戲驗收仍未完成。容器驗證 wrapper 最後的 `git status` 因 worktree `.git` 指向未掛載的 parent repo 而退出 128；已在 host 另行檢查 Git 狀態，這不是產品 build 或 smoke failure。
- **操作文件**：[跨平台發行指南](../docs/guides/cross-platform-release.md)。使用 `portable-release-validation`、`pr-author-maintainer`、`cross-agent-collaboration`、`engineering-governance`、`agent-governance-audit`。

## 2026-09-23 / PR #426 同步最新 main 與重新驗證

- **Main 同步**：`origin/main` 在 PR #431、#432 合併後前進到 `2426238`；main worktree 已 fast-forward 且乾淨。PR 隔離分支合併最新 main，唯一內容衝突在 `AnalysisSessionToolbar.tsx`；保留 LAN 的 `localMotecLaunch` capability gate，並整合 main 的 disabled export tooltip。
- **最新 Linux 產物**：以更新後 `11.45.19` 在 Ubuntu 22.04 x86_64 建置；AppImage 86,907,384 bytes，臨時測試簽章 436 bytes，SHA-256 `9bba3a2bbd11f3923a4276e484f1017a1aa3f7f5401c918d418ac20bb25a3d1d`。`prepare_native_signing.py --cleanup` 後私鑰、公鑰與暫存 config 均不存在。
- **重新驗證**：version consistency、Rust format、backend no-default-features tests、Python Ruff check／format、pytest（375 passed／8 deselected）、release helper（19 passed）、Tauri host tests（5 passed）、LAN frontend build 與 native backend build 均通過。AppImage sidecar 處理 10 frames，HTTP requested port 41799 fallback 至 40789、UDP port 39393、shutdown `clean`；DBus + Xvfb 於 5 秒內建立主視窗。
- **Vitest 可攜性修正**：最新 main 的 Mission Stress 5 原設 20 秒 timeout；本機實測約 20.8 秒。只將此測試的 runner timeout 調為 30 秒，保留全部 39,000 iterations 與 assertions；focused stress 檔 22/22 通過，標準 `pnpm --prefix frontend run test` 140/140 files、989/989 tests 通過，用時 42.29 秒。未放寬任何產品行為或斷言門檻；新 merge commit 的 GitHub checks 待推送後驗證。
- **邊界**：Xvfb 只證明視窗可建立，不等同實體桌面／Wayland 互動；原生安裝、OTA 與跨裝置 FH6 遊玩仍未驗收。

## 2026-09-22 / GitHub Actions Host Diagnostics 建置失敗修復（Gemini as Antigravity）

- **來源／狀態**：`local`／`verified`；修復 GitHub Actions 定時與手動執行的 `Host Diagnostics` 工作流程始終在 `Build Full Portable Tauri Executable` 步驟失敗的問題。
- **Learning**：
  1. **Tauri CI 設定覆蓋 beforeBuildCommand 之依賴斷鏈**：在 `frontend/src-tauri/tauri.ci.conf.json` 與 `tauri.lite.conf.json` 中，為避免在 CI 重複編譯前端，`beforeBuildCommand` 被覆寫為 `echo Using verified frontend distribution...`，並預期 `frontendDist: "../dist"`（即 `frontend/dist`）已事先備妥。在常規 `ci.yml` 中，該目錄由前置 job 建置並透過 artifact 下載；然而在獨立單一 job 的 `diagnostics.yml` 中，流程僅安裝了依賴，未曾執行 `pnpm --prefix frontend run build`，導致 Tauri 建置時因找不到 web assets 而中斷退出。
  2. **獨立測試流水線之完整前置驗證**：任何需調用 `tauri build --config ...` 的獨立工作流程（如 nightly/on-demand diagnostics），必須確保在進入 Tauri native compilation 前，前端資源已完整產出（Full 與 Lite 雙入口）。
- **Action**：
  1. 在 `.github/workflows/diagnostics.yml` 的 `Install Python & Frontend Dependencies` 步驟後，追加 `Build Frontend Distribution`（`pnpm --prefix frontend run build`）。
- **Evidence**：本地 `pnpm --prefix frontend run build` 驗證 exit 0 且產出 `dist/index.html` 與 `dist/lite/index.html`；`git diff --check` 通過。
- **Skills**：`portable-release-validation`。

## 2026-09-22 / 以 Rust sidecar 保留後端輸入輸出契約

- **Scope**：`codex/rust-backend`；使用者授權將 Python 產品後端移至獨立 Rust crate，保留前後端分離，以輸入／輸出相容為本地驗證基準。採用 `cross-agent-collaboration`、`modular-refactoring`、`telemetry-udp-protocol`、`portable-release-validation`、`pr-author-maintainer`、`agent-governance-audit`、`github-security-audit`；三個 Luna 子代理分別持有 telemetry、Road、native/MCP，root 管理 HTTP/runtime、建置、整合與除錯。
- **Architecture**：Tokio UDP 接收只解析並送入有界佇列；同步 SQLite、錄製與分析在處理 worker。獨立 Axum HTTP／WS 契約維持前端用法，Tauri 管理 stdin ownership 與 readiness。產品 launch/build 改走 Cargo，不需要 Python／PyInstaller；Python 暫留為 oracle、CLI 與維護工具。
- **Reproduced findings**：Python fixtures 揭露 NULL SQLite metadata、Road slider grid、Dyno rounding、MoTeC 空白列、MCP 小數四捨五入與原生 PCM gain 差異；整合 review 另修 Discord 設定來源／telemetry timestamp、Windows UDP reset suppression、language list 的 en-us 順序。設定 schema 升級需落盤及保留備份，已接受的 UDP frame 在 EOF 關閉前需排空。
- **Evidence**：Rust 契約測試涵蓋設定、MoTeC、26 MCP tools/resources、Road lifecycle、232/324-byte 封包、exact 128-byte binary、Dyno／Drag／Race 與 SQLite。真實 subprocess 測試涵蓋 HTTP／multipart／UDP／三條 WS、手動錄製、動態 port、開啟中的 WS 與 stdin EOF。Rust release sidecar 可建置，Windows PE version 為 11.45.18.0。驗證命令與最新結果以 PR 內文為準。
- **Boundary**：本地 I/O 契約及 release 編譯不等同真實 FH6、原生音訊／GSMTC／Discord、GUI 或跨機驗收；不宣稱特定效能提升百分比。既有前後端調校 solver／顯示單位分工差異另提 enhancement #423，本次不重新設計。
- **CI learning**：MoTeC CSV 是 byte contract，須避免 Git 正規化 CRLF。Road JSON／SQLite 的 immutable equality 需 `serde_json/float_roundtrip`；以 CI 捕捉到的 `1790061494.4082587` 在本地重現單一 ULP 漂移，再修正解析器，保留精確相等 assertion。CodeQL path finding 的修正改為以受信任目錄列舉項目解析路徑，避免 `exists()` 略過 dangling link；Windows junction／case alias／dangling junction 均有回歸驗證。
- **Reference**：[Rust 後端指南](../docs/backend-rust/README.md)、[開發指南](../docs/guides/development.md)。
- **CodeQL source audit**：SARIF analysis `1816409922` 的三條剩餘資料流皆從 WebSocket handler 的 `State<Arc<dyn Backend>>` 出發，經 server-owned root 讀取固定 `hud_config.json`；非客戶端提供路徑。依 [Axum closure capture](https://docs.rs/axum/latest/axum/#using-closure-captures) 將啟動時 backend 注入與 request extractors 分離，讓 [CodeQL Axum parameter model](https://github.com/github/codeql/blob/main/rust/ql/lib/codeql/rust/frameworks/axum.model.yml) 保留真正 request sources；未排除規則或 dismiss alert。既有三條 WS I/O 及新增 foreign-Origin 403 契約通過，檔案 containment 防護保留。

## 2026-09-22 / 跨平台 Full 發行與獨立 OTA channel

- **範圍**：依使用者修正，先將 `codex/cross-platform-release-ota` 建立於更新後 `origin/main` 的 `b6259865a442dedf90062eb6e46bc0ef95fea686`，不沿用 Companion 架構分支。採用 `portable-release-validation`、`modular-refactoring`、`halfmoon-design-system`、`huge-component-refactoring`。產品基礎已遷移 Rust，因此原生套件使用 Rust sidecar，而非重新引入 Python 打包。
- **能力邊界**：macOS ARM64 Full 與 Linux x86_64 Full 使用 no-HUD Cargo feature profile 及前端 LAN 入口。Rust 不嵌入 HUD，不建立音訊／媒體 worker；Vite 模組圖拒絕 HUD／overlay_control imports。Live 頁面的 HUD 設定讀取與 BroadcastChannel 也必須受能力控制，僅移除 HUD 導航並不足夠。
- **可重現的 port 問題**：啟動時 `TELEMETRY_PORT` 與設定檔 port 不同，儲存語言等設定曾使新的接收器控制邏輯切回設定 port。環境變數現在在啟動及設定更新時均優先，runtime API 只回報成功 bind 的地址。重新 bind 失敗時保留原接收器，回報錯誤。
- **OTA 與重跑**：payload／signature 不可覆寫已發布的不同 bytes；驗證上傳內容後才發布 manifest。carry-forward 保存舊 runtime version、URL、簽章，不為首次失敗的平台假造 channel。GitHub asset 替換不具原子性，保留短暫空窗與重跑復原說明。publisher-only retry 必須使用不含 `run_attempt` 的 artifact 名稱，才能下載先前成功建置的同一組 bytes；實際 GitHub 重跑仍待 CI 驗證。
- **本機證據**：前端 131 files／930 tests；Windows Full／Lite 與 LAN bundle 建置；Rust 有 HUD／無 HUD 契約；Tauri host 單元測試；24 個發布／簽章工具測試；三份 workflow 的 Actionlint、Ruff、version consistency、Rust format 及 diff whitespace 檢查。Windows release sidecar 與 Tauri EXE 可編譯。macOS／Linux `cargo tree --target ... --no-default-features --edges normal` 不含 rustfft 與 Windows API crates。
- **受控介面／程序證據**：以暫存資料目錄啟動 Windows 上的 no-HUD backend 與 LAN web bundle，導航僅有 Live／Tune／Sessions；Data Out 顯示實際 LAN IP 與覆寫 port 18000，20 個合成封包顯示 20 個有效影格。檢查 default／modern／elegant 深淺主題，無新增 console error。獨立 smoke helper 驗證 `embeddedHudFiles=0`、HTTP occupied-port fallback、10 個合成封包、stdin EOF 與 UDP port 釋放；證據保存在本機 ignored `scratch/lan-backend-smoke-ig2c9ocu/`。
- **限制**：Windows no-HUD 編譯／本機 UDP 與瀏覽器介面，不等於 macOS／Linux 原生套件、GTK／Cocoa 儲存視窗、完整 OTA 安裝或真實跨機 FH6 驗收。native CI 已接入相同 reusable packaging workflow，PR／手動測試使用臨時簽章，不發布 Release。未以本次本機結果宣稱跨平台驗收完成。
- **操作文件**：[跨平台發行指南](../docs/guides/cross-platform-release.md)。

## 2026-09-21 / Canvas 60Hz 環形緩衝區優化與 FrameInterpolator 物件語意決策（Gemini as Antigravity）

- **來源／狀態**：`local`／`verified`；消除 `SuspensionBar` 與 `GForceRadar` 在 60Hz 高頻渲染循環中 `Array.shift()` 的 $O(N)$ 記憶體搬移與 GC 抖動，並確立 `FrameInterpolator` 保留 React 物件語意的架構決策。
- **Learning**：
  1. **高頻 Canvas 環形緩衝區 (Circular Buffer) 零搬移合約**：在 60Hz 高頻遙測路徑中，`SuspensionBar`（固定 180 筆）與 `GForceRadar`（固定 900 筆）若使用 `Array.shift()` 維護歷史隊列，在隊列滿載後每幀皆觸發 $O(N)$ 記憶體搬移與陣列重分配。改採固定尺寸陣列配合 `offsetRef` 原地更新，達成 $O(1)$ 常數時間複雜度，與 `PedalTraceCanvas` 及 `PowerTorqueCanvas` 模式統一。
  2. **繪圖依序模運算 vs 極值無序掃描之差異化遍歷**：波形連線組件（`SuspensionBar`）繪製時依賴時間軸連續性，須透過模運算 `(offsetRef.current + k) % len` 由舊至新依序走訪，以正確對齊最新時間錨點 `maxT`；而雷達極值標記（`GForceRadar` markers）僅尋找全局八方位極值，為順序無關（order-independent），因此直接線性遍歷，避免多餘模除運算。
  3. **FrameInterpolator 原型繼承破壞 React 物件語意之反思**：嘗試在 60Hz 遙測插值中以 `Object.create(curr)` 代替 `{ ...curr }` 雖然能加速物件複製，但會將屬性置於原型鏈（prototype chain）而非自有效屬性（own properties），導致 `Object.keys()`、展開運算子及 JSON 序列化遺失屬性，破壞 React 下游組件的資料契約。故回退該變更，嚴格維持淺拷貝以確保安全性。
- **Action**：
  1. 修改 `SuspensionBar.tsx`：引入 `offsetRef`，在重置狀態時重置 offset，將 60Hz 更新改為 $O(1)$ circular buffer，繪製時採模運算依序走訪。
  2. 修改 `GForceRadar.tsx`：引入 `offsetRef`，在重置狀態時重置 offset，將 60Hz 更新改為 $O(1)$ circular buffer，Marker 搜尋維持直接線性走訪。
  3. 更新 `.jules/bolt.md` 與 `.agents/Journal.md` 登錄學習點。
- **Evidence**：前端測試 128 檔案 920 tests 全數通過；前端 Vite 生產打包通過；`git diff --check` 通過。
- **Skills**：`huge-component-refactoring`、`modular-refactoring`。

## 2026-09-21 / HUD 刻度式羅盤功能優化、60Hz Canvas 雙級刻度與螢幕邊緣對齊（Gemini as Antigravity）

- **Scope**：遙測卡片叢集追加刻度式羅盤 HUD；採用 `halfmoon-design-system`、`pr-author-maintainer`。
- **Verified learning**：
  1. **無邊框無實體背景 HUD 的高對比抗干擾策略**：在 Canvas 繪製中同時啟用 `ctx.shadowColor = 'rgba(0, 0, 0, 0.95)'; ctx.shadowBlur = 4; ctx.shadowOffsetY = 1;`，搭配容器層 `filter: drop-shadow(0 2px 4px rgba(0, 0, 0, 0.95))` 與兩側線性平滑漸層羽化（Fade Out Mask），能在不遮擋駕駛視線的前提下，使 50vw 寬度的刻度羅盤在雪地、艷陽或夜間等複雜背景中維持高對比與清晰度。
  2. **雙級刻度與八方位輔助判讀架構**：以正北 (N) 為 0°，將 360° 方位角依 5° 間距劃分。次刻度（Minor Tick）7px 長/1px 粗；每 15° 的主刻度（Major Tick）14px 長/2px 粗並附帶輔助方位角數字；其中 0°, 45°, 90°, 135°, 180°, 225°, 270°, 315° 等八方位角以主色彩突出顯示英文縮寫（`N`, `NE`, `E`, `SE`, `S`, `SW`, `W`, `NW`），兼顧航空級精確度與即時判讀性。
  3. **螢幕上緣／下緣邊界安全掛載**：利用現有 `tcTopEdgeContainer`（`flex-direction: column`）與 `tcBottomEdgeContainer`（`flex-direction: column-reverse`），以 `insertBefore(..., firstChild)` 確保羅盤無論配置於上緣或下緣皆緊貼最外側螢幕邊緣，且在 DOM Mock 環境中做好 `insertBefore` 與 `parentElement` 安全相容防護。
- **Action**：
  1. 新增 `hud_overlay/shared/telemetry-cards/compass.js`。
  2. 修改 `template.js`、`manager.js`、`telemetry-cards.js`。
  3. 修改 `hudConfig.ts`、`HudLayoutPanel.tsx`、`lang/zh-tw.json`。
  4. 擴充 `telemetryCards.test.ts`。
- **Evidence**：前端 128 files / 924 tests 全部通過；Vite build 843ms 通過；後端 pytest 350 passed, 8 deselected 全部通過；`ruff check .` 與 `git diff --check` 通過。

## 2026-09-20 / #396 零輸出斷油與窄轉速採集（Astra as Codex）

- **Scope**：在已合併 #397 的 `844ad1b` 上獨立修正；採用 `physics-tuning-math`、`modular-refactoring`、`pr-author-maintainer`。
- **Verified learning**：斷油特徵的時間戳必須與正輸出採樣時間分離。全油門、同檔、有效車輛與連續時間下的零／負輸出可支持斷油判定，但不得增加 clean duration、bins 或 peak。控制輸入／檔位／資料中斷會重置待確認的平原期。
- **Coverage**：固定最多 64 個證據桶保留正輸出 sums/counts；推定有效上限後重新聚合成最多 16 個有效轉速桶，不複製樣本。可涵蓋斷油點低於表底 55% 與舊分組少於 6 bins 的情境。額外拉轉超過暫定上限時撤銷舊推論。
- **Evidence**：前端 127 files／903 tests、production build；後端 350 passed／8 deselected；Ruff 與 whitespace 通過。
- **Boundary**：合成低轉／歸零／負輸出、控制中斷及 archive round-trip 測試；沒有實際 FH6 跨車校準。平原期、衰退仍屬觀測 heuristic，不能視為馬力機或 ECU 認證。

## 2026-09-20 / PR #397 與 session controller 整合修正（Astra as Codex）

- **Scope**：採用 `pr-author-maintainer`、`pr-review-evaluation`、`cross-agent-collaboration`、`halfmoon-design-system`、`huge-component-refactoring`、`modular-refactoring`、`physics-tuning-math`；root 持有產品實作，Luna 補快取與 API 邊界測試。
- **Verified learning**：ready、local archive、API 的完整性門檻必須一致；一般 90%／8 bins，具嚴格 boolean morphology 與有效觀測上限時才使用該上限 90%／6 bins。不能用 truthy flags、非法 limit 或無條件降低 bins 繞過採集要求。
- **Lifecycle**：Dyno 圖改讀 session-owned accepted bins，隨 5Hz UI publication、resize、主題與單位變更重畫；不再自行訂閱 raw telemetry、混入不合格 frame 或在切頁後遺失圖表資料。本版採平均 bins 平滑連線，取代 9/18 條目的 10 RPM shadow buckets 說明。
- **Evidence**：前端 126 files／892 tests、build；完整後端 349 passed／8 deselected，補測後 workflow API 4 passed；Ruff 與 diff whitespace 通過。
- **Boundary**：零／負輸出仍在 morphology 前被排除，#396 必須以後續 PR 補足，不能宣稱全面修復。未做 FH6 實車與原生 GUI 驗收；上限與動力帶仍為觀測 heuristic。

## 2026-09-20 / 原生檔案匯出與瀏覽器手勢期限（Astra as Codex）

- **Scope**：#391／#392 共用儲存流程；採用 `pr-author-maintainer`、`cross-agent-collaboration`、`halfmoon-design-system`、`modular-refactoring`、`computer-use`。Root 持有共用服務／原生 IPC，Luna 遷移三個獨立入口及補純服務測試。
- **Verified learning**：跨來源後端 anchor 可能導覽主 WebView；必須由既有 backend transport 取得且驗證 Blob，再交給儲存流程。瀏覽器 picker 必須在網路等待前消耗點擊手勢，原生 picker 則可在資料準備完成後開啟。取消／失敗不能靜默改走下載。
- **Native evidence**：Windows debug Tauri 真實 XML 儲存（中文檔名、完整路徑通知）、取消、HTTP 200 JSON error、後端離線留頁均已觀察；Rust 二進位覆寫／失敗保留測試通過。
- **Boundary**：909 frontend tests、350 backend tests、5 Rust tests 與 Full／Lite build 通過。瀏覽器 picker／fallback 是注入測試；未逐一實機覆蓋所有入口、剪貼簿內容、不同瀏覽器、發行 EXE 或真實遊戲。詳細範圍見 [檔案匯出指南](../docs/guides/file-exports.md)。

## 2026-09-18 / 斷油點特徵閉環自動判定、平滑 Dyno 曲線與齒比圖斷油端點對齊（Gemini as Antigravity）

- **來源／狀態**：`local`／`verified`；解決部分車輛實際斷油轉速低於表底導致調校工作流 Step 3 資料採集卡死問題，並將調校齒比圖端點對齊至斷油轉速。
- **Learning**：
  1. **Dyno 形態特徵閉環自適應採集判定**：部分 Forza 車輛（如特定改裝或美式大排量引擎）之實際斷油轉速遠低於表底紅線（`EngineMaxRpm * 0.9`），導致傳統固定 16-bin 與 90% 表底門檻在 Step 3 永遠無法滿足。演算法改為偵測真實 Dyno 形態特徵：後峰值動力衰退達標（$\ge 12\%$）或全油門高轉斷油平原期累加（$\ge 350\text{ms}$），即可自適應收縮採集範圍為 `effectiveRedline * 0.85` 並以 $\ge 6$ bins 閉環判定完成，徹底捨棄脆弱的手動確認按鈕。
  2. **10 RPM 聚合桶與二次貝茲平滑 Dyno 渲染**：即時 60Hz 遙測存在微小齒比震盪與離散噪聲。在 `<LiveDynoCurveCanvas />` 中採用 10 RPM 區間中位數/均值聚合，並以相鄰中點二次貝茲曲線插值繪製平滑雙曲線（Power 主色、Torque 副色），背景半透明高亮動力帶（Powerband）區域並垂直標注 Peak HP/TQ/Cutoff 指示線，提供直觀清晰的視覺回饋。
  3. **齒比圖鋸齒升檔曲線端點對齊斷油轉速**：齒比圖（Speed vs RPM Chart）各檔理論最高速原先以錶底 `yLimit` 計算，造成低斷油轉速車輛的齒比線段右側終點虛高，連帶使下一檔切入點偏離實際。修正為統一以 `cutoffRpm`（優先取 `effectiveRedline`，fallback 至 `yLimit`）計算各檔終點車速與繪圖上限，使各檔線段右側終點精確貼齊斷油轉速，並使下一檔左側起點精確對齊換檔掉轉轉速 $(cutoffRpm \times \frac{ratio_{N+1}}{ratio_N})$，完美呈現實際換檔轉速域與車速。
- **Action**：
  1. 修改 `tuningMeasurement.ts`、`engineMeasurementArchive.ts`、`road_models.py`，新增動力衰退與平原期斷油檢測及前後端資料驗證。
  2. 新增 `LiveDynoCurveCanvas.tsx`，並整合至 `TuningMeasurementStep.tsx`。
  3. 修改 `GearingTuner.tsx`，導出 `computeGearingChartData` 純函數並加入斷油轉速參考線。
  4. 擴充 `tuningMeasurement.test.ts`、`engineMeasurementArchive.test.ts`、`test_workflow_api.py`、`GearingTuner.test.ts`。
  5. 於 `lang/zh-tw.json` 補充 `Rev Limiter` 翻譯。
- **Evidence**：前端測試 110 檔案 789 tests 通過；後端 pytest 349 tests 通過；`tsc && vite build` 通過；`ruff check .` / `ruff format --check .` / `git diff --check` 通過。
- **Skills**：`physics-tuning-math`、`halfmoon-design-system`、`modular-refactoring`。

## 2026-09-16 / V1.6 Release 發行前準備、版本契約平滑推進與文檔全域同步（Gemini as Antigravity）

- **來源／狀態**：`local`／`verified`；完成 V1.6.0 Release 發行前版本號全域同步、安全支援週期轉移、發行說明撰寫與多語系主文檔更新。
- **Learning**：
  1. **Tauri OTA 序列推進與 Git Tag 雙軌相容性**：專案對外發布 Tag 為 `v1.6.0`，而 Tauri v2 updater 的內建比對機制嚴格採用 SemVer 序列（`remote > current`）。從上一版 V1.5.2 的 `11.45.17` 平滑推進至 `11.45.18`（Sidecar `11.45.18.0`），確保既有 `v1.4.x` 與 `v1.5.x` 客戶端能順利觸發 OTA 更新通知，同時維持 `validate_version_consistency.py` 的跨語言（Rust Cargo/Python/JSON/PyInstaller）強契約一致性。
  2. **支援政策生命週期轉移**：依據 `portable-release-validation` 規範更新 `SECURITY.md`，將主要支援版本推進至 `1.6.x`，上一版 `1.5.x` 轉為維護過渡期，`1.4.x` 及更早版本終止支援，同步維護中英文雙語條目。
  3. **Release Highlights 結構化梳理**：本次 V1.6 聚合三大核心革新：Tuning Workflow V2（4 階段 3 欄位佈局與 Race Evidence 實測遙測特徵驅動）、HorizonTuner-cli (`fh6-agent`) AI Agent 零相依工具鏈、Classic JDM 復古儀表群組與街機多聯錶，並包含全域 60Hz O(1) 環形緩衝區與自訂公式 RCE 重大安全修復。
- **Action**：
  1. 同步更新 `tauri.conf.json`、`Cargo.toml`、`Cargo.lock`、`backend/main.py`、`backend/agent_cli.py`、`backend/version_info.txt`、`test_diagnostic_support_bundle.py` 與 `agent-cli-guide.md` 之版本號至 `11.45.18` / `11.45.18.0`。
  2. 更新 `SECURITY.md` 支援矩陣至 `1.6.x`。
  3. 建立 `docs/releases/v1.6.0.md` 發行說明。
  4. 同步更新 `README.md` 與 `README.en.md` 核心功能與專案架構樹。
- **Evidence**：`scripts/validate_version_consistency.py` 輸出 `Application version contract OK: 11.45.18`；後端測試 335 passed, 8 deselected；前端測試 108 files / 752 tests 通過；Vite 生產建置 726 modules 通過；Ruff check/format 通過；`git diff --check` 通過。
- **Skills**：`portable-release-validation`、`modular-refactoring`。

## 2026-10-06 / Rhine Lab 主題 Live Telemetry Traces 100% 數值覆蓋問題修復（Gemini as Antigravity）

- **來源／狀態**：`local`／`verified`；修復 Rhine Lab 與 Swiss 主題下，遙測卡片 Live Telemetry Traces 之 INPUT WAVEFORM（油門/煞車）數值點在 100% 時因圖例表面 (`.telemetry-trace-legend`) 不透明背景覆蓋而隱沒之問題。
- **Learning**：
  1. **實色圖例遮擋高頻波形頂部極值之幾何失效**：Rhine Lab 與 Swiss 為呈現平直紙面與儀表檔案欄風格，將 `.telemetry-trace-legend` 樣式設定為實色 `var(--surface-1)` 及底邊框。但在既有 `PedalTraceCanvas` 與 `PowerTorqueCanvas` 中，繪圖頂部內距硬編碼為 `padTop = 26 * dpr`，而圖例使用 `p-2`（上下 8px 內距）加上文字行高，高度達 35px。使得輸入在 100%（以及 >91%）時之波形頂部數值點落在 `Y = 26px`，完全隱沒於實色圖例下方。
  2. **圖例緊湊化與繪圖幾何 SSOT 契約解耦**：
     - 於 `canvasTheme.ts` 建立統一幾何常數 `TRACE_PAD_TOP = 32` 與 `TRACE_PAD_BOTTOM = 12`，並重構 `drawTraceGrid` 的格線範圍與垂直線起點（`padTop`），同時補齊 100% 水平格線（`i <= 4`）。
     - 將圖例 padding 調整為 `px-2 py-1` 並賦予 `line-height: 1.25`，將圖例高度壓縮至約 25px，使 100% 波形值（Y = 32px）與圖例底邊保留安全間距，完全避免被實色圖例遮擋。
     - 在標準 140px 面板高度下，繪圖有效高度 `plotH = 96px` 為 4 的整數倍（每格剛好 24px），同時消除了先前 102 / 4 = 25.5px 造成的亞像素抗鋸齒模糊問題。
- **Action**：
  1. 修改 `canvasTheme.ts`：導出 `TRACE_PAD_TOP` (32) 與 `TRACE_PAD_BOTTOM` (12)，重構 `drawTraceGrid` 包含 100% 水平線與對齊垂直線。
  2. 修改 `PedalTraceCanvas.tsx` 與 `PowerTorqueCanvas.tsx`：引入 `TRACE_PAD_TOP` / `TRACE_PAD_BOTTOM`，圖例改為 `px-2 py-1`。
  3. 修改 `rhine.css` 與 `swiss.css`：為 `.telemetry-trace-legend` 補充 `line-height: 1.25` 鎖定圖例高度。
  4. 擴充 `canvasTheme.test.ts` 驗證常數餘量契約與格線無異常繪製。
- **Evidence**：`git diff --check` 通過；`pnpm -C frontend exec vitest run src/utils/canvasTheme.test.ts` 5 passed；前端全量測試 189 test files / 1702 tests 全數通過。
- **Skills**：`halfmoon-design-system`。

## 2026-10-07 / MoTeC 原生二進位 .ld 結構、.ldx 單圈標記與 60Hz 網格重取樣整合（Gemini as Antigravity）

- **來源／狀態**：`local`／`verified`；依據 Issue #484 與 PR #495 擴充賽事遙測匯出功能，實現原生 MoTeC .ld 二進位格式、.ldx XML 單圈標記 companion 輸出與前端雙軌匯出。
- **Learning**：
  1. **MoTeC .ld 二進位版面與固定偏移指標結構**：
     - Header magic 固定為 `0x00000040` (u32 LE)，通道元資料指標設於 `13384` (`0x3448`)，通道資料起始位址設於 `18468` (`13384 + 41 * 124`)。
     - 41 個通道元資料維持雙向 linked list（每個 124 bytes，包含 `data_ptr`, `data_count`, `datatype = 5`, `datasize = 4`, `sample_rate = 60`），通道資料區採小端序 `f32` 平坦連續陣列。
     - 封裝 sparse runs template（13384 bytes），確保 MoTeC i2 Pro 能正常解析檔案結構與通道元資料。
  2. **60Hz 等間隔時間網格線性重取樣**：
     - 遊戲遙測封包時間戳記受網路與影格渲染波動影響，非嚴格等間隔。透過 `resample_to_grid` 將原始點重取樣至 60Hz 均勻時間網格（`dt = 1/60s`）。
     - 連續物理通道（速度、轉速、G 值、懸吊、胎溫、油門煞車等）採線性插值，離散狀態通道（`Gear`, `LapNumber`）採 nearest step 保留整數跳變，避免非物理中間值。
  3. **.ldx Companion XML 標記契約**：
     - 伴隨產出之 `.ldx` XML 內建 `Beacons` 群組（`ClassName="BCN"`, `Flags="77"`），單圈標記時間採科學記號微秒格式（`Time="9.54200000000000000E+07"`），並包含 `Total Laps` 與 `Fastest Lap` 摘要。
     - API 匯出端點（`GET /api/analysis/export/motec/{id}?format=ld`）打包為 ZIP 格式包含 `{id}.ld` 與 `{id}.ldx`，瀏覽器下載後解壓縮即可在 MoTeC i2 Pro 中直接開啟並識別單圈區間。
  4. **無頭/測試環境之 ShellExecuteW 彈窗阻塞防護**：
     - 在 Windows 自動化測試中，調用 `open_in_viewer`（`ShellExecuteW`）可能因系統未關聯 `.ld` 應用程式而彈出「選擇開啟方式」模態對話框，導致 CI/測試工作階段無窮等待。
  5. **時間軸相對化、單圈邊界標記補齊與通道別名容錯**：
     - 若遙測 session 經歷修剪或非零時間戳起點，`resample_to_grid` 若洩漏絕對時間至通道 `Time`，會造成與自 `0.0s` 起算之 `.ldx` 單圈標記不同步達百秒以上。通道 `Time` 必須標準化為自 `0.0s` 開始的相對記錄時間（`k * dt`），且重取樣前須依時間排序防止封包微抖動。
     - 當 `laps` 表無資料但有跨圈 points 時，舊實作僅在單圈遞增處產生標記，導致最後一圈缺失終點標記，且單圈 session 僅有 1 個標記而無法在 MoTeC 構成有效單圈。修正於點序列結尾補齊終點標記，並支援以各標記區間長度計算最快單圈。
     - 若 `laps` 中包含未完賽圈（`lap_time` 為 null），退回採計 `observed_span`，防止單圈被全數略過。
     - `extract_point_channels` 支援 `accel_pct`, `brake_pct`, `DistanceTraveled`, `speed`, `NormalizedSuspensionTravel` 等欄位別名，確保無論原始 UDP 封包或 SQLite 欄位名稱皆能完整萃取 41 頻道。
- **Action**：
  1. 修改 `backend-rust/src/motec.rs`：新增 `resample_to_grid`（含時間軸相對化與點排序）、41 通道元資料 linked list 產生、.ld 二進位與 .ldx XML 序列化純函式 `export_ld`（含終點標記補齊、`observed_span` 回退、時間與賽道動態計算）。
  2. 修改 `backend-rust/src/app.rs`：於 `motec_api` 支援 `format=ld` 之 ZIP 封裝匯出與 session 本地檔案寫入啟動，加固 `storage::safe_path` 前之 `sessions` 目錄建立，並加固 `open_in_viewer` 之測試環境防護。
  3. 擴充 `backend-rust/tests/telemetry_contract.rs`：新增完整合約測試 `test_motec_ld_binary_structure_and_ldx_beacons` 與邊界測試 `test_motec_ld_edge_cases_and_beacon_robustness`。
  4. 修改 `frontend/src/context/TelemetryRecorderContext.tsx`、`AnalysisSessionToolbar.tsx`、`AnalysisView.tsx`：支援 `format: "csv" | "ld"`，工具列新增 MoTeC .ld 專用匯出按鈕，行數維持 183 行（嚴格遵守 < 250 行規範）。
  5. 更新多語系字串 `lang/en-us.json`、`lang/zh-tw.json` 與主文檔 `README.md`、`README.en.md`。
- **Evidence**：後端全量測試 30 files 通過（含 29 個 telemetry contract 測試）；前端全量測試 196 files / 1729 tests 通過；Vite build 成功；Ruff check 通過；`git diff --check` 通過。
- **Skills**：`telemetry-udp-protocol`、`huge-component-refactoring`、`pr-author-maintainer`。

## 2026-10-07 / 賽事分析 PR #495 審查反饋修復：Drag 狀態旗標解耦、起點武裝停等與 LDX 邊界約束（Gemini as Antigravity）

- **來源／狀態**：`local`／`verified`；修復 PR #495 第二輪審查回饋之 5 項阻塞項目，補齊 `pr495_review_regressions.rs` 與現有合約測試。
- **Learning**：
  1. **DragRecorder 徹底解耦 `IsRaceOn` 停錄邏輯**：遊戲自由漫遊（Free Roam）直線加速測試中，`IsRaceOn` 常態為 0 或受活動狀態波動影響。移除依賴 `IsRaceOn` 判定之停錄邏輯，改為嚴格由油門釋放（`accel < 150` 超過 0.8 秒）、最大錄製時限逾時或靜止逾時作為唯一終止判定，確保自由漫遊測試不被中斷。
  2. **停車武裝防護與連續性護欄**：在起點球體範圍內武裝路線（`armed`）時，若車輛已停在半徑內，記錄 `armed_was_inside_start = true` 並透過 $1.2 \times r$ 遲滯半徑等待車輛離開後重新進入才觸發起錄。跨幀軌跡線段檢驗前，嚴格檢驗車輛連續性：在更換車輛（`CarOrdinal` 改變）、時間戳回退、時間戳或 tick 斷層（$\ge 3.0$ 秒）或缺失 `TimestampMS` 時重設連續性，防止跨車或跨時空虛假連線觸發閘門。
  3. **LDX 單圈標記嚴格邊界約束**：產出 companion `.ldx` XML 時，排除未閉合尾圈之累加時間，且所有單圈 Beacon 時間戳記必須嚴格約束於匯出點時間跨度（`t_end - t_start`）內，即便起點時間為 `0.0s` 亦不得溢出。
  4. **CSV 匯入單圈完整度契約**：在無閘門穿越事件的 CSV 匯入情境下，移除 150 米距離門檻與本圈 `LastLap` 推定；單圈完整性必須依賴向後轉移至下一圈群組（`hasNextLap`）之事實，且以次圈之 `LastLap`（或本圈觀測區間）作為官方計時依據。
- **Action**：
  1. 修改 `backend-rust/src/telemetry/drag.rs`：徹底移除 `started_with_race_on` 與 `IsRaceOn` 停錄邏輯。
  2. 修改 `backend-rust/src/telemetry/race.rs`：加入空間與時間連續性追蹤（`last_pos_ordinal`, `last_pos_ts`, `last_pos_now`）、重設護欄與停駐起點遲滯檢驗。
  3. 修改 `backend-rust/src/motec.rs`：於 `generate_ldx_xml` 約束 beacon 不超出匯出時間窗口，排除未閉合單圈。
  4. 修改 `frontend/src/features/analysis/routeTriggerMath.ts`：以次圈轉移作為完成單圈之必要條件。
  5. 更新 `backend-rust/tests/pr495_review_regressions.rs` 與 `backend-rust/tests/telemetry_contract.rs` 合約測試。
- **Evidence**：`cargo test` 全量通過（含 22 個 review regression 測試與 29 個 telemetry contract 測試）；`cargo fmt -- --check` 通過；前端全量測試 196 test files / 1732 tests 通過；前端 build 通過；Ruff check 通過；`git diff --check` 通過。
- **Skills**：`telemetry-udp-protocol`、`pr-author-maintainer`。

## 2026-10-09 / PR #495 錄製連續性、停止刷新與匯出資格修正（Codex as Codex）

- **來源／狀態**：`local`／`verified`；接手 Issue #484 的 PR 維護，所有 tracked 修正由單一 owner 寫入，後端與前端／匯出子代理獨立只讀重現。
- **Learning**：
  1. 清除座標線段前點只能阻止虛假穿越，不能證明當圈資料完整。自訂模式的缺座標、識別、時間倒退或長缺口須保存 `invalid_laps`；SQLite 不給該圈有效圈速，並用 `valid_lap_windows` 排除中間壞圈、保留相鄰完整圈閉合點。原始樣本不刪除，後續完整圈可恢復資格。
  2. 錄製停止時的最後讀取不能沿用定期 poll 的 in-flight 略過策略；須以新 generation 取代舊讀取，並依實際 current session ID／錄製狀態刷新 metadata、laps 與最後樣本。零有效樣本不能回退成 raw 資料或被時間零點漏進。
  3. CSV 圈次資格需要觀察起點與下一圈閉合，不能用前一 group 存在、片段長度或前圈 LastLap 代替；零起算來源圈號須一次正規化，時間估算須在介面標示。累積距離 CSV 可用三秒內相鄰且沒有相矛盾遊戲圈時計的圈號轉移證明後續起點，長缺口不能冒充。
  4. 原生 LD 的固定網格重採樣會跨空洞插值，預設多段有效窗口應拒絕 LD 並保留 CSV／明確 raw 選項。Gear／LapNumber 使用前值保持；Boost 的 CSV／LD psi 通道須與領域 Pa 雙向換算。LDX 圈數、最快圈與 Beacon 都要套用同一匯出窗口。
  5. HTTP 新建與 v1 分享匯入須共用 UUID 語意：建立可生成 UUID，分享不可缺 UUID；大小寫別名統一後再查同批／已存碰撞。未知或缺 schema、錯誤／缺值 UUID 與碰撞整批拒絕，不能默默換 ID／覆寫。
- **Evidence**：完整 Cargo 契約 183 passed／3 ignored；Vitest 196 passed files、1740 passed／1 skipped；`tsc && vite build` 通過。獨立後端 17 cases、前端 16 個 hook／DOM／provider 補充案例及 180000 筆 CSV 重現通過，scratch 證據不加入產品單元 gate。最終 commit 與遠端 CI 在 PR 留言記錄。
- **Boundary**：未做真實 FH6 高速穿越、跨車種半徑校準或 MoTeC i2 開檔驗收；README／操作指南／UI 標示 LD／LDX 實驗性。`IsRaceOn` 不參與此錄製及 Road／ICE／EV 收錄資格；來源欄位與 HUD 顯示語意保留。
- **Skills**：`pr-author-maintainer`、`pr-review-evaluation`、`cross-agent-collaboration`、`telemetry-udp-protocol`、`halfmoon-design-system`、`physics-tuning-math`、`ponytail`。

## 2026-10-09 / Issue #485 主題同步第一切片（Codex as Codex）

- **來源／狀態**：`local`／`partial_verified`；基準及遠端 main 皆為 `d4e0fe3762c613240f7d6902d07edcb212aa5926`，獨立分支 `feature/issue-485-theme-sync`。初次交付保留本機 diff；後續使用者授權只提交此切片、push 並建立 draft PR，SDK 授權仍暫停，不合併／發布。完整審查範圍見 `docs/frontend/companion-theme-sync-review/README.md`。
- **Learning**：
  1. Companion LAN 不開放完整 settings；主題必須由 ConfigService 投影到 authenticated workflow GET 的 snapshot 外，不能依賴 desktop lease 或 tuning revision，也不能由 desktop host bridge 另存權威。
  2. React remote receive 要與 settings POST 分離；command busy 的 acknowledgement workflow poll 同樣須接收主題。缺省或失敗只保留最後有效值，不回寫設定或重掛工作區。
  3. Native bootstrap／cache 要綁 canonical endpoint origin；每次連線 generation 的有效性需在 main-thread 套用時再檢查。舊配對／Cookie 回呼亦須檢查 connection attempt。
  4. Linux 預設 Vite LAN profile 不輸出 Companion；驗證嵌入 sidecar 前須用 `FH6_PLATFORM=windows pnpm -C frontend run build`，確認 index/assets 存在。
- **Evidence**：Vitest 198 passed files／1747 passed tests／1 skipped；LAN 與 Windows profile build 通過。含 Companion assets 的 Cargo 184 passed／2 ignored，無預設功能 176 passed／2 ignored；Rust fmt／diff check 通過。Kotlin 2.2.21／Compose compiler＋實際 libraries 的 6 個 native contract／token 案例通過；protocol Gradle 5 tests 通過；Shell compile-only 檢查通過（Activity enums／BuildConfig 用 stubs）。Chromium 151 的 390×844 七核心 × 日夜、dirty draft 與頁面溢出檢查通過，使用合成資料。
- **Boundary**：初次本機 Android gate 被 SDK 36／Build Tools 35.0.0 未接受授權阻擋；後續遠端 compile／unit／lint／assemble／APK 證據見下節。本地 SDK 授權未接受，Android／WebView／裝置執行與真實遊戲未驗證。Compose 用 Android sans-serif fallback，CSS blur／radial anchor／Rhine 動效尚未實作。原始 log／完整 diff 另交獨立 review，不將純 JVM 或瀏覽器證據當成裝置驗收。
- **Skills**：`halfmoon-design-system`、`modular-refactoring`、`pr-author-maintainer`。

## 2026-10-09 / Issue #485 Android CI 證據留存（Codex as Codex）

- **Learning**：Android Gradle task 成功可證明編譯與 gate 執行，但預設 log 不列 JUnit 計數；未 upload artifact 就無法取得 APK hash 或原始 XML。CI 應留存各模組 XML、lint、APK、head／checkout SHA 與 source hash，而不是用 source 的 @Test 數量當執行結果。
- **Evidence**：head `c8ad8e479c087a31327beea7c6a864afba9e7a76` 的 run `37967243385` 已 success，但 artifacts 為空。補留存與 XML header 輸出後，head `add0c1fde401f99a2789c8f97e5a5d895c632fa9` 的 run `37969337059`／job `113951643171` 已 success，實際 protocol 5／theme 4／app 2 tests，0 failure／error／skipped；MainActivity compile、lint、assemble 均完成。artifact `11635360782` 包含原始 XML、lint、APK 與 provenance，APK runner SHA-256 `75b5d34cfe35365e7d57703d367108516d52a84346f688aee870b6dc34cce12e`。30 個 Android source hashes 與本機相同；產品程式碼未更動，合成 merge 不是合併 main。
- **Boundary**：本地 SDK 授權保持暫停，不為重複 compile 安裝 SDK；Android／WebView／native 同框與生命週期仍需裝置驗收。工作區下載及檔案匯入受環境阻擋，未取得本機 APK bytes／重算 hash；實際 XML suite 計數來自 CI log，完整 XML／APK 留在 GitHub artifact。原始 job logs／metadata／計數及 hash 摘要保留。
- **Skills**：`pr-author-maintainer`。

## 2026-10-09 / Issue #487 P1 中性基準預覽與就地證據（Codex as Codex）

- **來源／狀態**：`local`／`verified`（Rust／DOM 契約）；基於 main `d4e0fe3762c613240f7d6902d07edcb212aa5926`，僅本地差異供獨立審查，未做遠端寫入。
- **Learning**：
  1. 引擎相依鍵只涵蓋 powertrain，不能當作完整設定版本。完整 profile／本地基準變更必須讓 archive 保存、hydration、EV 回覆、採集與 workflow 同步失效；A→B→A 也不能讓舊 capture 自動復活。設定版本仍未知，不可由 context 的 UI 防護推論為同設定實車證據。
  2. ICE observation 的 `capturedAt` 是建立觀察的時刻；EV 沒有對等欄位。最小 provenance envelope 須把 `observationRecordedAt` 和尚未知的採集時間／session／設定版本／圈窗分開，不能用 store 或分析時間補值。
  3. Rust build script 嵌入 `frontend/dist`，前端 build 的清理／更新與 Rust doctest 不是獨立操作。平行執行可能刪掉已生成 `include_bytes!` 引用的舊資產；先固定前端產物再執行 Cargo 全套，重跑可消除這個已重現的驗證競態。
- **Evidence**：Cargo 預設 188 passed／2 ignored，無預設功能 180 passed／2 ignored；Vitest 200 passed files、1747 passed／1 skipped；typecheck／Windows frontend build、backend／Tauri fmt、Clippy 與 diff check 通過。raw logs 位於 `/workspace/issue-487-evidence/rawlogs/`，含安裝失敗、資產競態及後續成功紀錄。
- **Boundary**：沒有非中性偏好校準、WOT 圖或頻率模型；沒有修改正式 Road／frozen legacy 公式、golden fixtures、共享 ThemeContext、全域 CSS 或 Companion theme。雲端 Chromium SUID sandbox 啟動失敗，未關閉 sandbox／更改權限；窄畫面／主題視覺及真實 FH6／Android 驗收未完成。詳細契約見 [P1 文件](../docs/tuning/neutral-baseline-preview-p1.md)。
- **Skills**：`physics-tuning-math`、`halfmoon-design-system`、`modular-refactoring`、`pr-author-maintainer`。

## 2026-10-09 / Issue #487 P1 獨立審查回歸修正（Codex as Codex）

- **來源／狀態**：`local`／`verified`（Rust／DOM 契約）；在 `eda09b83` 上重現兩項審查發現。本次修正只建立本地 commit，先前已推送分支不包含這些修正。
- **Learning**：
  1. 為舊合格 ICE cache 補輪胎摘要時，readonly replay 必須保留已載入的可信 qualified evidence ID，否則 provenance 與 recommendation snapshot 會退回 imported-capture。只從成功載入的 cache 沿用 ID；cold cache 保持 null，readonly 不寫入。
  2. 完整 profile 是預覽／證據的失效邊界，不應同時用來重設草稿目標。同車 Rally／Drag、重量／範圍或引擎參數編輯需保留草稿與已套用值；換車或實際 live build identity 才重設。初次 idle identity hydration 仍保留草稿，完整 setup／sequence 防護不移除。
- **Evidence**：修正前 Rust 契約重現 evidenceId 為 null；DOM 整合測試重現 Rally／Drag 編輯後退回 Road。修正後 readonly 資料列及資料庫位元組均未改變；聚焦前端 10 項通過，完整 Vitest 201 passed files、1749 passed／1 skipped，Cargo 預設 189 passed／2 ignored、無預設功能 181 passed／2 ignored；typecheck、Windows frontend build、backend／Tauri fmt、Clippy（含 warnings）通過。原始失敗及最終 raw logs 保留於 `/workspace/issue-487-evidence/rawlogs/`。
- **Boundary**：本次沒有推送、PR 發布、留言、merge 或 release；不改瀏覽器、窄畫面／主題視覺、FH6／Android 與同設定 A/B 的未驗收標記，不改公式或共享主題檔。
- **Skills**：`physics-tuning-math`、`halfmoon-design-system`、`pr-author-maintainer`。

## 2026-10-10 / PR #499 預覽 context 與 CI lint 修正（Codex as Codex）

- **來源／狀態**：`local`／`verified`（Rust／DOM 契約）；基於審查 head `61f2222b1f5133747efbd7e2d657318da4b41902` 重現 review `5477396731` 與 inline `4236251871`，遠端新 head CI 另行核對。
- **Learning**：
  1. 草稿重設 generation 不會自動進入 workflow request：同車 Road→Road、空的已套用欄位與 PI／Class 改變可能產生相同 request key。完整 UI context 必須進入 snapshot，Apply 也須獨立核對捕獲的 context 與目前 phase；identity generation 保留 A→B→A 失效邊界。profile／season 編輯只使預覽失效，仍保留草稿目標。這個 UI token 不是可信設定版本或採集 provenance。
  2. Ruff 0.17.0 把 `tomllib` 視為標準函式庫；CI 的 I001 可由 `import re`、`import tomllib`、`from pathlib import Path` 同組排列修正，不需要降低工具版本。
- **Evidence**：修正前 9 個 PI／Class ready／late、A→B→A 與獨立 Apply 案例失敗；修正後聚焦前端 19 項及完整 Vitest 201 passed files、1758 passed／1 skipped 通過。Cargo 預設 189 passed／2 ignored、無預設功能 181 passed／2 ignored；typecheck、Windows-target frontend build、backend／Tauri fmt、Clippy（含 warnings）、Ruff 0.17.0 check／format、版本一致性、路徑大小寫與 diff check 通過。Python 維護測試 49 passed／4 skipped，不替代 Rust 產品 gate。raw logs 保留於 `/workspace/issue-499-review-evidence/rawlogs/`。
- **Boundary**：保留 Draft，審查 thread 不自行 resolve；不 merge、release 或關閉 #487。沒有擴充 provenance、懸吊證據、P2 WOT 或 P3 模型；瀏覽器／窄畫面／主題視覺、真實 FH6／Android 與同設定 A/B 仍未驗收。
- **Skills**：`halfmoon-design-system`、`pr-author-maintainer`。

## 2026-10-10 / PR #499 與 #504 中性基準及 CVT foundation 整合（Mihaly as Codex）

- **來源／狀態**：`local`／`verified`（Rust／DOM 契約）；自有 `codex/mihaly-baseline-cvt-integration` 分支保留 #504 `50baa622`、main `0dfddf7f`（含 #498）與 #499 `8b3521ef` 的 ancestry。未修改作者分支或發布遠端變更。
- **Learning**：CVT early return 仍須提供共用的中性底盤預覽，但引擎／輪胎證據及齒比推薦必須保持 null；Provider 的 EV hook 需同時接受完整 setup context 與 CVT 採集停用條件，不能在手動合併時保留重複 hook 或丟掉任一防護。設定失效 token 仍不是可信的實車設定版本。
- **Evidence**：保留兩個來源的測試，另補 CVT 與本地底盤基準共存的 Rust／產品 Provider 契約。完整 Vitest 205 passed files、1774 passed／1 skipped；TypeScript／Vite build 通過後固定 dist，再執行 Cargo 預設全套 204 passed／3 ignored，含 CVT 14 項及 workflow 13 項。backend fmt、Ruff 0.17.0 的版本工具 check／format、diff check 通過。raw logs 保留於本機 `fh6-review-20261010-mihaly` 暫存證據目錄。
- **Boundary**：既有 release performance、Windows audio／media 裝置及 cross-version comparison 測試仍 ignored；沒有真實 CVT、FH6、Android 或同設定 A/B 驗收。窄畫面／主題／鍵盤瀏覽器驗收由獨立 reviewer 執行後另記；未新增公式、求解器、採集器、來源推定或 dependency。Python 僅驗證共通 import 修正。
- **Skills**：`physics-tuning-math`、`halfmoon-design-system`、`ponytail`。

## 2026-10-10 / Issue #485 typography roles 最小切片（Codex as Codex）

- **Learning**：Swiss Technical heading `.04em` 與 control `.025em` 是不同角色；Contrast 的 readout `.08em` 繼承 Swiss，不能拿 `.02em` control tracking 代用。`Typography` 的未指定 roles 會保留 Material defaults，需集中明示 family／weight／tracking／數字特性。diagnostics dt/dd 是 body，不套用 instrument label uppercase／tracking。
- **Evidence**：新增七 core mapping tests，純 JVM 的實際 Google Maven Compose AAR／Kotlin 2.2.21 contracts 15 passed、0 failure／error／skipped；前端 1747 passed／1 skipped 與 Companion build 通過。MiSans 376 WOFF2 分片共 12,197,248 bytes 與既有 manifest 逐檔雜湊一致。來源、角色表、驗證命令與 fallback 差距見 `docs/frontend/companion-typography-fidelity/README.md`；精確 head Android CI 於 push 後保留於 stacked PR body。
- **Boundary**：專用分支基於 #498 的 `901c545d`，沒有修改 #498 分支或標 Ready。無新字體／格式轉換／協議接受；MiSans 分包工具 Apache 不代表字體本身授權，官方格式來源未核實，body 仍為明示 SansSerif fallback。native＋WebView 視覺／裝置矩陣 NOT_RUN，不宣稱像素一致；bridge／安全／主題投影／調校流程與 blur／動畫 scope 均未擴大。
- **Skills**：`halfmoon-design-system`、`pr-author-maintainer`。

## 2026-10-10 / PR #503 Rhine badge 字距審查修正（Codex as Codex）

- **Learning**：badge 不一定繼承 control 字距。`rhine.css` 的 `.badge` 明定 `.025em`，control 為 `.015em`；Swiss badge 才消費 `--control-tracking`，Halfmoon 連線狀態 badge 繼承 normal spacing。集中 role 時仍須逐用途核對 CSS。
- **Evidence**：七 core mapping test 加入 badge 字距欄位，先重現 Rhine expected `.025em`／actual `.015em`，分離 badge tracking 後純 JVM 15 passed、0 failures／errors／skipped；前端 198 passed files／1747 passed tests／1 skipped，diff check 通過。新 head 的 Android unit／lint／assemble 與 artifact 證據更新於 #503 PR body。
- **Boundary**：只改 Rhine badge 字距；heading／control／readout 未改。Halfmoon 基底 badge 字重 400 與目前 native 600 的差距另外記錄；字體 fallback、裝置／native＋WebView 視覺 QA NOT_RUN 與 #498 stacked Draft 依賴維持。
- **Skills**：`halfmoon-design-system`、`pr-author-maintainer`。

## 2026-10-10 / PR #503 Halfmoon badge 字重審查修正（Codex as Codex）

- **Learning**：Halfmoon 2.0.2 `.badge` 消費 normal=400，不能將 Swiss／Rhine 的 600 無條件套用。cores／shared／Companion CSS 與連線 status markup 沒有字重覆寫，badge weight 應獨立於 control role 管理。
- **Evidence**：完整 Companion stylesheet／status markup 的 CSSOM 字重與來源字距核對，七 core×日夜×三種狀態共 42 cases 通過。七 core mapping test 先重現 expected 400／actual 600，修正後純 JVM 15 passed／0 failures、errors、skipped；前端 198 passed files／1747 passed tests／1 skipped；diff check 通過。
- **Boundary**：只修 Halfmoon badge weight，control／selected-tab／heading／readout 原值不變。CSSOM custom-property chain 明確解析，並非字形或像素驗收；Chromium sandbox helper 配置阻止啟動，未改系統安全設定。實際字型素材／CJK／裝置 QA 缺口仍保留，新 head Android CI 證據記錄於 #503 PR body。
- **Skills**：`halfmoon-design-system`、`pr-author-maintainer`。

## 2026-10-10 / Issue #485 原始 Outfit／Inter resources 與原生 resolver（Codex as Codex）

- **Learning**：Compose font list 的 weight/style matching 不是 CSS 缺 glyph fallback；Compose 1.9.4 的 loaded Android Typeface wrapper 也不依 style request 重選 weight。每個 weight descriptor 要提供 Android `CustomFallbackBuilder` 完整 ordered chain，並讓 `wght`、native Font／Typeface style 一致。Inter `opsz` 要在角色最後字級確定後設定；其 Google Fonts archive 4.1 不等於 SFNT 內部 4.001。
- **Evidence**：固定官方 commits 的原始 Outfit 110884／Inter 876576 bytes，Git blob SHA-1 與使用者提供值一致，另計 binary SHA-256；完整原始 OFL／copyright／Inter metadata 隨 APK assets 保留。實際 SFNT name／fvar／GSUB tnum→hmtx 等寬與 resolver／七 core mapping 的純 JVM 10 tests pass；frontend 1747 passed／1 skipped。精確 head Android unit／lint／assemble、APK entries 與同 runner base APK 增量於 stacked Draft PR 保留，詳見 `docs/frontend/companion-native-fonts/README.md`。
- **Boundary**：基於 #503 `b294d634`，Depends on #503／#498，Related to #485。Rhine MiSans 來源／font 協議／4.003 仍待核實，未下載／轉換 shards，不接受永久 SansSerif；兩字型預設 lining、沒有獨立 lnum tag。無 device，mixed CJK／Latin／baseline／truncation／native＋WebView 視覺 NOT_RUN；未改 session、bridge、安全、調校、Web 設計或安裝 SDK。
- **Skills**：`halfmoon-design-system`、`pr-author-maintainer`。

## 2026-10-10 / PR #505 APK verifier pipeline 失敗傳遞（Codex as Codex）

- **Learning**：GitHub Linux 未指定 shell 的 run 使用 `bash -e`，不是明示 `shell: bash` 的 `bash --noprofile --norc -e -o pipefail`。verifier→tee 需要明示 pipefail，不能只看 step 結果；pipeline 最後一段成功可能吞掉字體驗證錯誤。
- **Evidence**：缺少 Outfit entry 的獨立 ZIP fixture 重現舊 invocation exit 0／修正 invocation exit 1；正向 fixture 與正常來源 SHA-256 前後一致。job 明示 shell，加 CI negative control，確認 missing-entry pipeline 必須拒絕；修正後 exact-head CI 留於 #505。
- **Boundary**：僅 CI／verifier 負向證據；不改正常 APK、font bytes、resolver 或 parent PR，不 resolve 外部審查。不新增安裝或協議。
- **Skills**：`pr-author-maintainer`。

## 2026-10-10 / Ready #503／#505 原生字型與 typography 整合（Mihaly as Codex）

- **來源／狀態**：`local`／`verified`（Git source／Rust／DOM 契約）；自有 `codex/mihaly-companion-integration` 正常合併 Ready #505 `28da9c9c`（含 #503 `b294d634`）至 main `60f4e4e4`，只解 Journal 衝突並完整保留兩側原始紀錄。作者分支未改寫。
- **Learning**：stacked head 的 native tree、font／notice bytes 與 workflow 可以原樣保留，同時讓主線 baseline／CVT 與前端 bridge 維持既有 tree；不能把前一 base 的 APK／synthetic checkout 證據沿用為新整合 head CI。兩側 Journal 各完整段落與目錄／blob IDs 比對可直接證明此邊界，不需為合併新增功能或改動既有 tests。
- **Evidence**：完整 Vitest 205 passed files、1774 passed／1 skipped；Cargo locked 預設 204 passed／3 ignored、無預設功能 196 passed／2 ignored，backend fmt／diff check 通過。Companion、Android workflow、字型 notices 與兩份 TTF 均與 `28da9c9c` 相同；frontend／backend／Tauri／HUD／golden fixtures 與 `60f4e4e4` 相同。現有 frontend dist 的編譯來源未變，未重建前端；Cargo gate 完成後恢復預設功能 executable，避免 reviewer 誤用無 HUD 產物。
- **Boundary**：沒有本地 JDK／SDK／Gradle／APK verifier Java 執行或裝置驗收，未安裝工具或接受協議。新整合 CI、APK provenance、native／WebView／CJK／MiSans 與實車 gate 由主線及獨立 reviewer 收斂；沒有 push、PR／GitHub 操作或 release。raw logs 於本機 `fh6-review-20261010-mihaly` 暫存證據目錄。
- **Skills**：`pr-author-maintainer`、`halfmoon-design-system`、`ponytail`。

## 2026-10-10 / PR #500／#501／#502 限定功能接手與本地驗收（Mihaly as Codex）

- **來源／狀態**：`local`／`verified`（Git source、實際 translator／DOM 與 loaded-session 契約）；自有 `codex/mihaly-pr-queue-takeover` 從 main `15f91fd3` 提取 #500 `6ea5a45c` 的三組 disabled-button 提示、#501 `1fab407b` 的兩處 Hz 翻譯及 #502 `43024f3a` 的單圈彙整功能。未匯入 flattened heads 的舊 main snapshot，原作者分支未改寫。
- **Learning**：原生 disabled button 的 wrapper title 只補充滑鼠提示；native disabled、busy、USB 未選裝置／serial request 與 HUD aria／fieldset 契約仍由原元件保留。建立／掃描／連線／選擇 USB／装置未就緒字串需三語實際字典；Hz 不能套用於輪胎 R 或方向 R。loaded-session 單 loop 避免中間陣列，不代表 live 60Hz 性能已測得提升。
- **Evidence**：新增 real SettingsProvider／USB mounted regression，修正前 en-us 1 passed、ja-jp／zh-tw 2 failed，補齊唯一字串後 focused 3 files／31 tests passed；完整 Vitest 206 passed files、1777 passed／1 skipped，TypeScript＋Windows Vite build 與 diff check 通過。full tests／build 使用本地 pnpm 11.20.0；另以 CI 同版 11.27.0 frozen install 證實 graph 前後相同，lock／manifest 未變。三語原有 key/value、主線 baseline／CVT、native fonts／APK gates 與 security lock 保留。
- **Boundary**：本輪只做本地驗收，未做遊戲、USB 裝置、native hover／視覺或實車測試；新案例驗證實際 translator 與產品 DOM，backend responses 為受控 fixture。僅 stage 指定來源提供 frozen tree；commit、PR、CI 與合併交主線及獨立 reviewer。raw logs 位於本機 `fh6-review-20261010-mihaly` 暫存證據目錄。
- **Skills**：`pr-author-maintainer`、`pr-review-evaluation`、`halfmoon-design-system`、`ponytail`。


## 2026-10-10 / V1.7.2 release preparation（Mihaly as Codex）

- **來源／狀態**：`local`／`partial_verified`；自有 `codex/chore-v1.7.2-release-prep` 由 accepted main6a8c1176建立，root獨占source／GitHub ownership，三位子代理只讀核對行為、測量證據及整合。使用者允許WIP／Known Issues，四個Issue仍開啟。
- **變更**：五個runtime owner同步11.45.22；新增v1.7.2 notes／acceptance，更新雙語README、docs index與SECURITY支援邊界。Companion以局部English fallback修正raw namespace key，保留ja／zh用語、canonical指令與全域translator契約；實際SettingsProvider三語測試先重現再通過，既有theme測試改驗可讀dirty label。
- **Evidence**：focused10及fullfrontend1780 passed／1 existing skip；TypeScript／Windows Vite build、version consistency／Rust fmt／diff checks通過。Rust完整locked suite（含doctest）依序重跑204 passed／3ignored／0failed；第一次同時重建dist造成doctest資產引用失敗，保留失敗記錄。
- **Boundary**：未新增Rust公式／依賴／權限／SDK／game／device操作；FH6保持關閉。原始車輛資料與主工作區保留。完整signedpackage／cleanWindowsGUI／LinuxGUI／publicOTA／Android仍NOT_RUN，版本準備不宣稱已發布。現存ADB payload僅hash核對後複製到ownedignoredstage，沒有下載或接受SDK條款。
- **Skills**：`portable-release-validation`、`pr-author-maintainer`、`pr-review-evaluation`、`cross-agent-collaboration`、`halfmoon-design-system`、`ponytail`（full）。

## 2026-10-11 / main 建置缺陷修正與 Rally 歷史根因追溯（Gemini as Antigravity）

- **來源／狀態**：`local`／`verified`；使用者回報 main 版本測試四項缺陷，依指示完成追溯、修復、分流驗證並直接更新 main。
- **問題 1 歷史根因與追溯**：
  - 缺陷起源於 **PR #134 (`feat(tuning): Full Rework Tuning Workflow`)**，由 commit `16632bc63e1ffe7cda984133717cd242af6ca93f` (`feat: chassis tuner`，2026-08-05) 於 `frontend/src/features/tuning/utils/tuningMath.ts` 引入：原設計意圖為軟化可調行程權重 65%，但代碼誤寫為 `springF = baseSpringF * 0.65;`，導致彈簧下限截距 $K_{min}$ 一同被打折；後續於 **PR #423 (`38d1c945`)** 實作純 Rust `tuning_core` 時逐字移植至 `backend-rust/src/tuning/chassis.rs`。
  - 修復方案：將 Rally 與 DangerSign 彈簧公式修正為區間插值 `k_min + (k_max - k_min) * (w / 100.0) * spring_scale`；同步更新 `tests/fixtures/tuning_golden_fixtures.json`、`tests/fixtures/mechanical_desktop_v162.json` 與前端測試參考。Focus RS WRC Rally 彈簧輸出自前 6.8 / 後 6.7 修正為前 10.5 / 後 10.3 kgf/mm。
- **問題 2 調校 Step 3 暫停回退修復**：
  - 根因：遊戲暫停或進入選單時 Forza UDP 送出 `IsRaceOn = 0` 且 `CarOrdinal <= 0`，`tuneSessionController.ts` 的 `selectedEngineObservationMatchesLiveTelemetry` 判定失配而呼叫 `invalidate()` 清空觀測。
  - 修復方案：在失配比對中加入暫停與選單封包放行保護；在 `TuneSessionProvider.tsx` 增加 `hasProducedGearing` 守衛，Step 3 齒比產出後鎖定狀態與觀測資料，不再受即時遙測波動影響。
- **問題 3 & 4 HUD 儀表 1440P 縮放與 R34 MFD 渲染修復**：
  - 根因：AP1 與 LFA 樣式在 CSS (`zoom: .75`) 與 HUDCore 發生雙重打折；V1.7 新樣式預設 `scaleBaseline` 為 1.0（遠低於 S650 的 2.1 基準），導致 1440P 與各解析度下偏小；R34 MFD 在初始化階段 `clientWidth === 0` 時被標記為 `drawable: false` 且未動態恢復。
  - 修復方案：移除 AP1 與 LFA 的 CSS 硬編碼 zoom，統一新樣式 `scaleBaseline` 至 1.35~1.45；放寬 R34 `heightFactor` clamp 上限至 1.5；`renderer.js` 增加 intrinsic fallback 與渲染時動態 geometry 恢復邏輯。
- **Evidence**：
  - 後端測試：`cargo test --locked --manifest-path backend-rust/Cargo.toml` 全量通過（含 `tuning_contract`、`mechanical_contract` 66 組 cases）。
  - 前端測試：`cmd /c "pnpm -C frontend run test"` 208 test files、1780 passed、1 skipped 全數通過；HUD 測試 57 files／658 tests 全通；R34 單元測試 170 tests 全通。
  - 程式碼品質：`uv run ruff check .`、`uv run ruff format --check .`、`git diff --check` 全部通過無警告。
- **追加調整**：
  - 調校 Step 3 介面上移：將齒比折線圖與設定值面板（`EngineCalculationStatus` 與 `GearingTuner`）上移至引擎觀測歷史與即時測量區塊上方，產出後第一時間可見無需滾動。
  - R34 MFD 與環表排擠修正：小環表中心距由 `190*scale` 貼近至 `160*scale`（外緣縮至 `214*scale`），MFD 右側邊距自 `margin` 放寬至 `screenMarginX`（右移約 16~22px），並設 `minOffset = 260*scale` 護欄，徹底根絕中央環表內縮擠壓安全區現象。
- **Boundary**：遵循 Rust 物理計算唯一 SSOT 與 `AGENTS.md` 規範，無 UI 硬編碼物理公式。
- **Skills**：`physics-tuning-math`、`telemetry-udp-protocol`、`halfmoon-design-system`、`modular-refactoring`、`pr-author-maintainer`。

## 2026-10-11 / 底盤彈簧重構與 Road 路徑評估（Codex）

- **來源／狀態**：`local`／`research`；由乾淨 main `9bfd6c90` 在原目錄建立 `codex/chassis-spring-refactor`，依使用者要求不新增 worktree。詳細數據與規劃見 [評估文件](../docs/tuning/chassis-spring-refactor-evaluation-20261011.md)。
- **Learning**：未提供下壓力與 Fixed／單軸空力能力仍可能經 resolver 改變 Road 彈簧；正式 `TuningCarParams` 沒有讀入 adjustability。`clamp_round` 在 `[3.11,3.11]` 或 `[3.11,3.14]` 仍輸出 3.1，預覽回報 `value-outside-range`；一位小數與合法邊界在此不可同時滿足。歷史 recommendation 會經共同 chassis owner 重算，新公式須連同版本路由規劃。
- **Evidence**：三組 Rust 契約 18 passed；正式 workflow CLI 重播六個案例。精確 Impreza 範例的 Rally A Mixed 候選為 9.1／7.1，而非原計畫 9.1／7.2。
- **Boundary**：僅研究與文件，未實作候選公式、改寫歷史 fixture、commit／push 或驗證 FH6 實機；R3 為建議，Road 模型尚未由使用者選定。
- **Skills**：`physics-tuning-math`、`ponytail`。

### 使用者追加：可選下壓力與空力平衡反推

- **決策**：兩軸皆未填不做下壓力補正；單軸已填時必須明確填入前軸空力占比，以此反推另一軸；雙軸已填直接採用，既有平衡不能覆蓋輸入值。此需求取代初版評估中「另一軸一律不推導」的建議，詳見評估文件 2.5。
- **程式核對**：`aeroBalance` 存在於前端型別與 profile defaults（0.5），正式 Rust `TuningCarParams`／chassis 尚未消費。開發時不可把 loader 預設值當成玩家明確輸入；推導值也不可回寫為已填值。可調能力與實際負載須分開。
- **狀態／驗證**：本次同步計畫、索引與驗收矩陣，僅文件變更；反推例以前 100／後 150 kgf、前占比 40% 算術核對。產品實作與新契約測試尚未執行，未改變 Road 模型待選定的狀態。

### 工程合理基準收斂（Codex）

- **需求與定案**：依使用者要求停止追求最優解，採 Road R3 保留 FWD 偏置、Rally A 的 0.35／0.48 基線；空力改為 `K0 × (1+F/W)`，依每軸已解析下壓力與靜態軸重作相對支撐修正；阻尼用實際限界後彈簧與既有參考剛性之比的平方根修正。完整實作準據見 [底盤工程基準 v1](../docs/tuning/chassis-engineering-baseline-v1.md)。
- **Learning**：相對負載模型可避免新增未知運動比／簧載質量輸入，但使用總軸重代理不能宣稱真實下沉量或頻率不變；空力是外力，不增加慣性質量。阻尼必須消費實際可達彈簧值，避免彈簧觸頂後仍依 raw 目標提高阻尼。Forza 滑桿縮放只是工程近似。
- **Evidence**：本機研究腳本 `scratch/chassis-engineering-baseline-20261011.mjs` 重播 7,875 組有效輸入，上下限、零空力恆等、空力單調性與 Cross／Mixed 關係通過；另核對反推與窄／鎖定區間。此為算術檢查，不是 Rust／遊戲證據。
- **Boundary**：計畫已可進入開發；R1／R2 不納入本次，不再等待最佳模型。產品公式尚未修改，未 commit／push；實機只規劃基本可用性驗收，不以圈速最優為交付條件。技能：`physics-tuning-math`、`ponytail`。

### 既有完整量測配置驗證（Codex）

- **Scope**：依使用者補充，只採完整量測配置，以 Road 或 Rally 至少一個合理基準判定，不要求各改裝組合適用所有模式。使用 `physics-tuning-math`、`ponytail`；沿用本機分支，未新增 worktree。
- **Evidence**：7 台、8 份合格原始量測（40,324 幀）；正式 Rust workflow 的 Road／Rally 共 16 次合格重播。新公式研究算式 21 組模式、171 項檢查通過；無彈簧基線 clamp、無阻尼飽和。詳見 [逐車驗證](../docs/tuning/chassis-existing-vehicles-validation-20261011.md)。
- **Learning**：舊 observation 標記 ready 不代表現行 owner 仍可重播；Beetle 一份 874 幀紀錄被拒絕但另兩份可用。Furai 雖可重播，量測約 627 hp／517 Nm 與車檔 458 hp／377 Nm 不一致，dependency key 合格也不能取代數值一致性核對，故暫不列完整配置驗收。
- **Boundary**：維持 Road R3／Rally A 及現有定案常數。原資料庫與驗證車檔雜湊未變；沒有改寫使用者資料或生產公式。這批只有 AWD／RWD、未提供空力，不宣稱完成 FWD／有空力或新底盤實機驗證；不因覆蓋缺口追加量測。

### 工程基準 v1 導入正式 Rust workflow（Codex）

- **Implementation**：`chassis_load.rs` 擁有 Road／Rally 工程基準、可選空力、合法刻度與阻尼相對修正。v2 mechanical／workflow 回傳可為 null 的 chassis 及逐軸診斷；保留 v1 形狀與數值。ICE v3／EV v2 recommendation 由新 owner 重播，歷史 ICE v1/v2／EV v1 使用舊 owner，凍結 fixtures 未改。
- **Learning**：下壓力的缺值／0 必須連同 profile 語意版本一起保存；舊 Auto 0 與預設 balance 不能當明確輸入。清空欄位需送 null，避免 JSON 略去 undefined 後保留舊值。推導載荷只進入診斷與計算，不回填車檔；僅有部分合格底盤欄位時，不將完整補正標為可用。
- **Evidence**：完整 Cargo 214 passed／3 ignored；新底盤契約 8 項與推薦重播、防偽、CLI／MCP／API 一致性契約通過。正式 CLI 重播完整 7 台／8 份／40,324 幀，24 次數值與定案表一致；原檔雜湊未變。前端可選欄位、三語 Companion 診斷與過期回覆保護已測試；本機元件預覽確認七核心日夜模式、三語、空白／0／單雙軸欄位切換。
- **Boundary**：量測重播、UI fixture 與數值契約不是新底盤設定的實機操控證據。沒有新增量測、修改原始車檔或另建 worktree。Windows 全套編譯曾因多個 linker 記憶體競爭拖慢並造成 Vitest worker 啟動失敗，降低 Cargo `-j 2`、Vitest `--maxWorkers=2` 後重新驗證；失敗程序不算通過。
- **Skills**：`physics-tuning-math`、`ponytail`、`halfmoon-design-system`、`huge-component-refactoring`、`modular-refactoring`、`pr-author-maintainer`、`agent-governance-audit`。

## 2026-10-12 / Companion APK 正式交付契約（APK Contract as Codex）

- **Scope／ownership**：從 main `c1e86317` 建立 `codex/issue-485-release-apk-contract`；只處理 #485 signing／version／artifact provenance，排除 Kotlin CodeQL、安全設定、native 視覺及發布。採用 `pr-author-maintainer`、`cross-agent-collaboration`。
- **Learning**：`assembleRelease` 成功不表示正式維護者簽章。正式入口須 fail closed，且 Android code/name 與 desktop label/runtime 分開映射。Delivery overrides 必須只作用 release variant，避免維護者 shell 殘留設定改变 debug identity。建置後重取 source contract，複製後重取 APK hash，防止 evidence 記錄先前內容。
- **Evidence**：uv/Python 3.13 delivery 行為測試 27 passed（加 PR tooling 共 36）；全量 frontend 1785 passed／1 skipped、production build 通過；Rust 214 passed。Ruff check／format、Rust fmt、version/path case、bash syntax、diff checks 通過。獨立 reviewer 原 P2 source mutation 與 debug 邊界建議已納入修正及回歸。實際 Android release 正反 gates 使用既有 hosted CI，結果記錄在 PR／artifact，不將本地 fixture 當成實際簽署證據。
- **Boundary**：僅 CI temporary NON-PRODUCTION key；production configuration／key 未提供或建立，沒有 secrets／security／Release 操作。Android／WebView／TalkBack、安裝升級與資料保留仍 NOT_RUN。維護者步驟與工具限制見 [交付契約](../docs/guides/companion-apk-delivery.md)。

## 2026-10-12 / EV 證據生命週期與 Rust owner 護欄（Codex）

- **Learning**：保存 qualified moments 不等於保存後仍可 raw replay；main 的隔離 HTTP 實際重現刪空 EV raw 仍 ready。saved-ev 必須重新資格審核，raw 缺失不可退回 cache。capture-time/profile provenance 缺值與使用者現在確認需分開。
- **Contract**：EV current workflow／recommendation v3要求獨立 ev-context/v1；v1/v2保留歷史shape與數值。新capture保存動力配置，未知歷史不猜值。private exact-request token只在鎖外驗證後提供，Road保存不可把重播放進receiver mutex；尾slash與重複prefix也需盤點。
- **Lifecycle**：明確重新確認同raw需新selection lifetime，不能由A→B→A自動復活。decoded短窗身分變更與provider-scope connectivity都取消延遲回覆，不能依賴Step3是否掛載。未知來源的saved export不補為decoded-websocket。
- **Evidence**：獨立只讀審查已重現並複測上述lifecycle問題；Rust產品負向矩陣、三版本HTTP／CLI／MCP／restart契約與 mounted React測試見[詳細範圍](../docs/tuning/issue-435-ev-completeness.md)。精確gate及CI數據附PR body。凍結fixtures未更動。
- **Boundary**：真正單速FD A→B→A、fresh game與廣泛optimizer仍NOT_RUN；Chromium既有sandbox helper使完整browser驗收受阻，未停用sandbox或改安全權限。未修改#518/#519分支、遊戲設備、release或Issue狀態。
- **Skills**：physics-tuning-math、modular-refactoring、halfmoon-design-system、cross-agent-collaboration、pr-author-maintainer。

## 2026-10-12 / #434 既有 CVT evidence 選取（Mihaly as Codex）

- **Learning**：初次 live identity hydration 會使正在讀取的 discovery 回覆過期；需重讀清單，不能把過期讀取綁回新身分。共享 foundation 面板也用於 Companion；桌面才注入 evidence session，避免遠端面板依賴 desktop context 或擴大 LAN 白名單。
- **Evidence**：Rust 新增 cold discovery／raw read／restart、未知與損壞 schema／envelope、非法 ID 和 stale 身分／設定契約；mounted provider 測試驗證空白獨立確認、保存傳輸、live identity、A→B→A 與過期回覆。完整命令與結果見 Draft PR 及 `docs/tuning/cvt-evidence-selection.md`。
- **Boundary**：沿用現有保存／資格與 Rust owner，不變更 #515 公式或全局選車入口，不新增 live recorder／solver。WAL 輔助檔生命週期不等於主庫改寫；缺庫／壞庫仍核對完整檔案 snapshot。真實 CVT、設備與瀏覽器視覺 gate 為 NOT_RUN；既有 Chromium sandbox 配置未變。
- **Skills**：`cross-agent-collaboration`、`physics-tuning-math`、`halfmoon-design-system`、`pr-author-maintainer`。

## 2026-10-12 / Ruff target-version 鎖定與 tomllib 標準庫排序一致性修復（Gemini as Antigravity）

- **來源／狀態**：`local`／`verified`；修復 main 分支 CI `Backend Lint & Static Check` 因 `I001` (isort) 導入區塊排序錯誤而失敗之問題。
- **Learning**：
  1. **Ruff 預設 target-version 與 Python 3.11+ 標準庫識別**：若 `pyproject.toml` 中未明訂 `[tool.ruff]` 的 `target-version`，Ruff 在無專案環境下預設推斷版本低於 Python 3.11，會誤將 Python 3.11 起納入標準庫之 `tomllib` 識別為第三方套件（Third-party package），致使排序分離；而在 CI 之 managed Python 3.13 環境下，Ruff 依據 3.13 將 `tomllib` 視為標準庫模組，要求其與 `sys`, `zipfile`, `from pathlib import Path` 緊鄰排列並依字母順序排序。
  2. **pyproject.toml 明確鎖定契約**：在 `[tool.ruff]` 中明確指定 `target-version = "py313"`，徹底消除跨環境（本地 vs CI）對 Python 標準庫模組判定之歧義，使全域 `ruff check` 與 isort 一致化。
- **Action**：
  1. 修改 `pyproject.toml`：於 `[tool.ruff]` 追加 `target-version = "py313"`。
  2. 修改 `scripts/build_companion_apk.py` 與 `scripts/validate_version_consistency.py`：將 `import tomllib` 依字母順序收整至標準庫 import 區塊。
- **Evidence**：本地 `uv run --no-project ruff check .` 與 `uv run --no-project ruff format --check .` 通過；`uv run --no-project pytest scripts/tests/` 97 passed；GitHub Actions CI Pipeline run `38257562846` 之 `Backend Lint & Static Check` (11s) 與 `Frontend Build Test & Audit` (19s) 均通過轉綠。
- **Skills**：`agent-governance-audit`、`modular-refactoring`。

## 2026-10-19 / 第二輪 HUD 視覺審查 PR #543（Codex as Codex）

- **修正／Learning**：NFSU2 使用既有共用 artwork 載入處理，純黑區 alpha 設為 0.15，亮色盤面／刻度保留；移除 CSS 外緣輪廓光。
- **驗證界線**：先跑完整 frontend Vitest 與 build，再保存最後提交的實際 Forza 漫遊截圖與設定；靜態圖片不作為動態駕駛或跨更新率效能證據。未新增個別樣式測試。
- **Skills**：`huge-component-refactoring`、`halfmoon-design-system`、`pr-author-maintainer`、`ponytail`。

## 2026-10-19 / NFSU2 實心材質與半透明底板修正（Codex as Codex）

- **Learning／根因**：第二輪以 RGB 亮度判斷底板，會破壞原 t61 錶面內的實心黑色圖案與半透明環框。原 D3D11 `res_125` 將 t61（11 款圖案／環框）與 t62（共同底板／N2O）分層混合，必須依來源 alpha 區分。
- **修正**：以原 shader 建立每款靜態圖案 alpha，先去除字型與指針取樣，核對 DDS／decoded atlas 完整輸出 alpha 最大差異 0。離線準備 11 張 PNG，保留圖案覆蓋量，僅剩餘暗底用 alpha=0.15；執行時普通 Image 載入，沒有每幀影像處理。
- **驗證**：完整 frontend Vitest 修改前／後均 1809 passed、1 skipped；TypeScript／Vite build 通過。離線產生流程驗證 RGB、外部透明區與實心暗圖案不變、alpha 不增加、無圖案純黑底為 38/255；原素材來源雜湊與逐款影響數據在 `hud_overlay/nfsu2/tools/material-audit.json`。未新增個別樣式單元測試；實際漫遊截圖另附最終 SHA 與有效設定。
- **Skills**：`huge-component-refactoring`、`halfmoon-design-system`、`pr-author-maintainer`、`ponytail`、`computer-use:computer-use`。

## 2026-10-19 / 第二輪 HUD 視覺審查 PR #535（Codex as Codex）

- **修正／Learning**：JZX100／Soarer 縮小 10%；Supra 底圖原始 tick 半徑約為 X=130、Y=142，將錶面高度校正為 306／334，指針圓形幾何不隨底圖拉伸，樞軸與 LCD 位置按相同高度比例定位，整體再縮小 20%。
- **驗證界線**：先跑完整 frontend Vitest 與 build，再保存最後提交的實際 Forza 漫遊截圖與設定；靜態圖片不作為動態駕駛或跨更新率效能證據。未新增個別樣式測試。
- **Skills**：`huge-component-refactoring`、`halfmoon-design-system`、`pr-author-maintainer`、`ponytail`。

## 2026-10-19 / 第二輪 HUD 視覺審查 PR #536（Codex as Codex）

- **修正／Learning**：AP1 在前輪視覺基準上縮小 10%，保留中下位置及 DPR backing。
## 2026-10-19 / 第二輪 HUD 視覺審查 PR #537（Codex as Codex）

- **修正／Learning**：McLaren 在前輪視覺基準上縮小 25%，改為中下置中，保留面板背景。
- **驗證界線**：先跑完整 frontend Vitest 與 build，再保存最後提交的實際 Forza 漫遊截圖與設定；靜態圖片不作為動態駕駛或跨更新率效能證據。未新增個別樣式測試。
- **Skills**：`huge-component-refactoring`、`halfmoon-design-system`、`pr-author-maintainer`、`ponytail`。


### 2026-10-19 Toyota Classic 平均胎溫與面板透明度

- 四款水溫表統一共用四輪 raw °F 平均轉 °C，移除猜單位、coolant fallback 與 RPM=0 改寫；Altezza 油溫／油壓代理維持原模型。Altezza 底板 alpha=0.5，刻度與指針保留。
- 採用技能：`ponytail`、`pr-author-maintainer`、`halfmoon-design-system`、`huge-component-refactoring`、`telemetry-udp-protocol`。共用 helper 與兩個共用測試和 iDrive PR 相同；不新增樣式測試。
- 完整前端測試與 build 於提交前驗證，日誌 round4-535。

### 2026-10-19 Altezza 幾何底板

- 毛邊來自依貼圖亮度產生的輪廓。底板改為三個整圓與兩個LCD矩形的單一Path2D聯集，以alpha=0.5填一次，再疊原圖的標記層；移除外圍CSS陰影，重疊區不增加alpha。圖層只在載入時快取。
- 技能：`ponytail`、`pr-author-maintainer`、`halfmoon-design-system`、`huge-component-refactoring`。基線及修改後完整前端1811 passed／1 skipped、build通過。棋盤格離線預覽無JS錯誤；另做真實遊戲截圖，不新增樣式測試。

### 2026-10-19 Altezza 外圍標記與 LCD 原始比例

- 三個圓形半徑改為108／152／75，納入外側數字及刻度；畫布545×330、座標整體留白20px，避免擴大後的完整圓被裁切。幾何底板仍以50%單次聯集填色，貼圖及指針保持原尺寸與相對座標。
- res_125.asm 的Altezza分支t3對應res_256分段字形；檔位與時間改用原圖、深色LCD、顯示窗內置中。字形格使用同一縮放因子，字距獨立，避免非等比縮放造成窄字。
- 技能：`ponytail`、`pr-author-maintainer`、`halfmoon-design-system`、`huge-component-refactoring`。基線及最後等比修正後完整前端1811 passed／1 skipped、build通過；離線預覽無JS錯誤，未新增個別樣式測試。真實遊戲證據另存第六輪，前輪封存保持原狀。
### 2026-10-19 AP1 原生弧形 LED 推進

- 原 res_125.asm style=10 使用共用圓心 (390.747,594.75)、半徑 567.749，素材 crop padding=10；RPM 0..110 段，每 100 RPM 推進；水溫 50..130°C 每 4°C 一段，油量 20 段。改以預建 Path2D 弧形整段裁切，避免水平裁切穿過斜 LED。
- 三組裁切僅於初始化配置；動畫使用時間差，重觸發取消舊 RAF，掃描期間不接受即時幀覆蓋，結束恢復即時資料。保留原刻度素材與 baseline=1.89。
- 採用技能：`ponytail`、`pr-author-maintainer`、`halfmoon-design-system`、`huge-component-refactoring`。完整前端測試與 build 於提交前驗證，日誌 round4-536；不新增樣式測試。

- 追加：右側數字改為實際增壓 kPa 與四輪平均胎溫 °C；載入時覆寫烘焙標籤並保留底板 RGBA，移除未使用油壓／油溫代理。共用平均胎溫 helper 與共用測試沿用 iDrive 修正。
- 紅線起點改為 maxRPM−2000（最低 0），超過 maxRPM 的剩餘刻度同為紅區；0..11000 原刻度固定。僅影像載入／maxRPM 改變時重建暗／亮 LED RGB，保留 alpha、外框與數字；不在每幀掃像素。
- 離線 Edge 控制輸入保存 6 組 RPM、4 組 maxRPM 與重觸發掃描驗證，均無 JS 錯誤；此證據不能當成真實遊戲截圖。

- 字體審查追加：AP1 時速改直接繪製 res_507 的 68×68 點陣字形與反射，字距56；其餘數字／檔位／時鐘／新標籤改 t65=res_266 ASCII atlas，去除通用 Consolas 與額外 glow。已讀四份內嵌向量 font name table，但未有位圖 family 歸屬證據，採原位圖而不猜字型。來源 SHA 與通道解碼記於 assets/README.md。

### 2026-10-19 AP1 下緣間隔修訂

- 視覺審查要求下移：只將該樣式 wrapper 的 padding-bottom 從共用30px覆寫為15px；縮放與置中不變。
- 技能：`ponytail`、`pr-author-maintainer`、`halfmoon-design-system`、`huge-component-refactoring`。基線及修改後完整前端1714 passed／1 skipped，build通過；無新增樣式測試。
### 2026-10-19 McLaren 面板背景 75%

- 使用既有載入時 artwork 處理將暗底板 alpha 設為 0.75，亮刻度、動態數字／游標、原生外框與 baseline=1.575／中下位置保留。
- 採用技能：`ponytail`、`pr-author-maintainer`、`halfmoon-design-system`。完整前端測試與 build 於提交前驗證，日誌 round4-537；不新增樣式測試。

## 2026-10-19 / 第二輪 HUD 視覺審查 PR #538（Codex as Codex）

- **修正／Learning**：對照 D:/ForzaHUD/horizontuner_integration/raw_renders/dash_ford_gt_raw.png 與 docs/acceptance_screenshots/10_dash_Ford_GT.png；依使用者確認恢復左上檔位，位於 RPM 上升弧外側。
- **驗證界線**：先跑完整 frontend Vitest 與 build，再保存最後提交的實際 Forza 漫遊截圖與設定；靜態圖片不作為動態駕駛或跨更新率效能證據。未新增個別樣式測試。
- **Skills**：`huge-component-refactoring`、`halfmoon-design-system`、`pr-author-maintainer`、`ponytail`。


### 2026-10-19 Ford GT 面板背景 25%

- 暗底板 alpha 改 0.25，保留原生刻度、指針、亮標記與原始左上檔位位置 (33,99)。
- 採用技能：`ponytail`、`pr-author-maintainer`、`halfmoon-design-system`。完整前端測試與 build 於提交前驗證，日誌 round4-538；不新增樣式測試。

### 2026-10-19 Ford GT 四列真實遙測

- 右側依序為平均胎溫°C、增壓psi、扭力N·m、馬力hp，清除舊烘焙圖示／單位，移除水溫閾值猜測與油液代理。只取有單位的別名或canonical raw欄位；缺值顯示破折號。胎溫沿用共用四輪raw°F helper與兩項共用測試。
- 技能：`ponytail`、`pr-author-maintainer`、`halfmoon-design-system`、`huge-component-refactoring`、`telemetry-udp-protocol`。基線1809／1、修改後1811／1完整前端通過，build通過。離線95°C／12.3psi／456Nm／321hp畫面無JS錯誤；另做實機驗證，未新增樣式測試。


## 2026-10-19 / 第二輪 HUD 視覺審查 PR #534（Codex as Codex）

- **修正／Learning**：BMW 超轉僅保留固定紅光，移除會改變整體縮放的 CSS 脈動。
- **驗證界線**：先跑完整 frontend Vitest 與 build，再保存最後提交的實際 Forza 漫遊截圖與設定；靜態圖片不作為動態駕駛或跨更新率效能證據。未新增個別樣式測試。
- **Skills**：`huge-component-refactoring`、`halfmoon-design-system`、`pr-author-maintainer`、`ponytail`。


### 2026-10-19 HUD 四輪平均胎溫與原始單位

- 水溫表來源使用共用 `HUDCore.getAverageTireTemperatureC`，四個有限數值才成立；依 raw °F 合約固定轉 °C，不能以 125 閾值猜單位。零度仍是數值，缺資料回冷端，不加 RPM 補正。
- 採用技能：`ponytail`、`pr-author-maintainer`、`halfmoon-design-system`、`huge-component-refactoring`、`telemetry-udp-protocol`。共用純函式涵蓋冷／熱、aliases、缺值；沒有新增個別樣式測試。
- 修改前前端 1809 passed / 1 skipped；修改後完整前端測試與 build 於提交前驗證，詳見本機 round4-534 日誌。


## 2026-10-19 / WASAPI 高取樣率頻譜範圍（Codex as Codex）

- **Learning**：頻譜 JSON 有完整 32 段，不代表頻段涵蓋範圍正確。實機 endpoint 為 192 kHz；將正頻率 FFT 全部配置到顯示時，右半部涵蓋約 24–96 kHz，導致一般音訊只在左側活動。同一 2 kHz 音調在舊版 44.1／96 kHz 下的峰值位置也會改變。
- **Contract**：WASAPI 使用 `GetMixFormat().nSamplesPerSec`，將顯示範圍上限限制為 20 kHz 或較低 Nyquist；保留 32 段、平方頻段分配、增益與 VU。診斷新增 `native.audio.sampleRate`。無取樣率參數的 external PCM fixture 維持舊相容輸出，不能代替原生取樣率回歸。
- **Evidence**：受控 2／8 kHz 音調跨 44.1／48／96／192 kHz 維持頻段位置，另驗證超音頻排除與 16 kHz 低取樣率邊界。實機 WASAPI 複測的後半 16 段皆有活動；這是 API 資料證據，與完整 HUD 畫面、播放裝置普遍驗收及遊戲效能分開記錄。
- **Skills**：`pr-author-maintainer`、`cross-agent-collaboration`、`ponytail`；`computer-use:computer-use` 僅用於將既有遊戲帶回前景取得真實音訊。
## 2026-10-19 / 手把遙測卡片與延後 Subsystems（Codex as Codex）

- **Scope**：PR #542 僅公開可與主儀表並存的手把卡片，Xbox／DualSense 在遙測元素區切換。Minimap、Touge Pacenotes、Telemetry Data Cards 與 Speed Sense FX 保留原碼／資產及 TODO，不在一般、WIP 或 fallback 選單顯示。
- **Learning**：卡片應由共用 telemetry manager 管理 iframe／設定／資料重播，使用同一條遙測串流。主儀表切換不重載卡片；卡片與遙測總開關、destroy 會移除 iframe，HTML reload 後重播最新設定與資料。手把圖顯示遊戲遙測輸入而非實體手把連線狀態；`steer` 依 signed byte／127、`hand_brake` 依 byte／255 正規化，轉向標示百分比而非臆測輪角。
- **設定契約**：舊 gamepad 樣式遷移為 VFD＋`showTeleGamepad`；保留明確卡片開關、總開關及版型。延後模組遷移回 VFD 並保存其設定。Rust、GUI 與 launcher 共用相同語意，兩欄 author metadata 與指定作者名稱保留。
- **Evidence**：完整前端 1,811 passed／1 skipped，Windows 與獨立輸出的 LAN build 通過；Rust 預設全量 227 passed／3 ignored、無 HUD 全量 219 passed／2 ignored。共用設定／選單／frame lifecycle 契約涵蓋遷移、保存、重啟、主儀表並存、晚載入與清理。隔離瀏覽器核對雙版型、WIP 排除、獨立／總開關、左下位置、主儀表隱藏及 HTML reload 後仍保留卡片。
- **Boundary**：未新增個別樣式的 Canvas 測試。瀏覽器截圖逾時；合成串流與 DOM／版面讀值不代表實體控制器、Tauri 或遊戲驗收。行為及延後範圍見 [說明](../docs/hud-subsystems.md)。

## 2026-10-19 / HUD 視覺校準與螢幕百分比位移（Codex as Codex）

- **Learning**：透明視窗與透明 body 正確，仍可能被 PNG 中不透明的暗色背景蓋住。新樣式共用素材載入處理只在圖片解碼時軟化暗色 alpha，保留亮色刻度；亮燈覆蓋層需移除重複暗底，避免疊圖再次加深背景。Forza 實機 Ford GT 與 Toyota 儀表已可透出道路。
- **Scale**：使用既有 HUDCore 的 baseline × multiplier × global × user scale，不能直接改共用全域倍率。放大時 backing canvas 必須跟隨實際 zoom 與 DPR，繪圖座標仍維持原始設計單位，避免再縮放一次或變模糊。
- **Controller**：依使用者修訂，手把卡片錨點預設為螢幕中心，X／Y 位移預設 0%，限制 −50..50%；分別相對視窗寬／高，正值往右／下。外層中心錨點不受內部儀表 zoom 影響。共用 normalizer 與 runtime 測試涵蓋預設值、正負小數、上限與非有限數。
- **Skills**：`pr-author-maintainer`、`cross-agent-collaboration`、`huge-component-refactoring`、`halfmoon-design-system`、`ponytail`、`computer-use`。

## 2026-10-20 / PR #543 單位與漂移契約重建驗證（Bagley as dot）

- 與 main 35a60078 獨立整合；保留完整 NFSU2 normalization 與 main gamepad／minimap sibling blocks、遙測卡片與 deferred filters。選單與設定欄位採聯集，無重複註冊；Rust config 相對 main 僅增加原 NFSU2 七行驗證。
- 依提供的來源 patch 重建 renderer 與 inert-fragment parser 測試，兩個檔案 SHA256 與提供值一致；速度採 displayUnits.speed，漂移採既有 body velocity 慣例。共用 Canvas 修正與測試只移植 #534 的相關變更。
- Linux x64、Node 24.19.0、pnpm 11.19.0、Rust 1.99.1：完整 frontend 1823 passed／1 skipped；Windows 與 LAN build 通過；Cargo 預設 229 passed／2 ignored、無預設 219 passed／2 ignored；fmt 與 diff 檢查通過。main 手把遷移與延後模組保存契約均通過。
- 未放寬 timeout、assertion 或 skip；不宣稱重現舊整棵 tree 或完成 Windows 原生視覺驗收。來源來自提供的 patch，不是 Library 下載。
- Skills：pr-author-maintainer、pr-review-evaluation、halfmoon-design-system。
## 2026-10-20 / PR #536 遙測與生命週期修正重建驗證（Bagley as dot）

- 以原 PR head 與 main 35a60078 獨立整合，保留兩側 Journal。透過提供的來源 patch 重建 AP1 renderer、model 與測試，三個檔案 SHA256 與提供值一致；不是 Library 下載成功，也不宣稱與遺失的整棵 tree 相同。
- 固定 km/h 讀值、來源 timestamp freshness、無資料／暫停／錯誤狀態、獨立時鐘與清理；保留手動 sweep。共用 Canvas 修正只移植 #534 的隱藏保留 bitmap／顯示重新量測及 lifecycle 測試。
- Linux x64、Node 24.19.0、pnpm 11.19.0、Rust 1.99.1：完整 frontend 1738 passed／1 skipped；Windows 與 LAN build 通過；Cargo 預設 229 passed／2 ignored、無預設 219 passed／2 ignored；fmt 與 diff 檢查通過。全量測試依序執行，未放寬 timeout、assertion 或 skip。
- Rust defaults、config、native audio 與 config tests 與指定 main 完全一致；本輪不代表 Windows 原生視覺驗收。
- Skills：pr-author-maintainer、pr-review-evaluation、halfmoon-design-system。
## 2026-10-23 / 首批 HUD display-check 與 live telemetry 交錯（Bagley as dot）

- **Learning**：示範 sweep 與 live frame 不能寫入同一個狀態物件；只記最新 raw packet 也會破壞 partial update 的正規化欄位。`hud:destroy` 只清空 body，不會觸發 unload。
- **處理**：BMW、McLaren、Ford 維護獨立的正規化 live state；動畫只寫顯示副本，正常 frame 不打斷手動 sweep，結束即還原最新 live state。重複動畫取消前一 RAF；各款式自行處理 hud:destroy/pagehide 清理與防止復活，沒有改 shared core、暫停政策、刻度或外觀。
- **驗證**：22 項 regression 在原 head 失敗、修正後通過，含連續資料、partial updates、初始基準、resize/image-load、BMW redline、Ford 缺值與卸載。整合最新 main 44b1f526：1847 passed / 1 skipped，tsc 和 Windows-target build 通過，Chromium 實際訊息路徑通過。不代表 Windows／真遊戲驗收。
- **Skills**：`pr-review-evaluation`、`halfmoon-design-system`、`pr-author-maintainer`。

## 2026-10-23 / PNG-backed HUD 局部效果相容性（Bagley as dot）

- **Learning**：VFD motion 是 canonical G-force translate/blur，與 glow 或 physics spring 不同；三款 compositor 的 PNG 色條不能全畫面 hue-shift。獨立 nested motion wrapper 避免覆寫 BMW redline filter 與 HUDCore zoom。
- **處理**：三款 opt-in artwork-effects，重用既有色彩、glow 與 motion 設定；只變程序 accent，保留白色讀值／素材／語意警告。VFD 原 3.5px blur 在 Ford 小字明顯失讀，compact helper 降為 0.75px；VFD 本身不變。無新 RAF。另裁切 Ford RPM lit PNG 排除重新標示的輔助區，避免高轉時舊圖示污染；destroy 後 render/image callback 立即退出。
- **驗證**：預設畫面對原 head pixel hash 相同（中轉基準）；18 組尺寸/DPR 高 G/reset/redline 共存通過，3 款 combined sweep/config 測試通過；原 Ford 輔助區隨 RPM 變動，修正後穩定。完整前端1850 passed/1 skipped、tsc、Windows-target build 通過；原生 Windows/真遊戲未測。720S/Ford 向量小原型未達像素保真，不進產品。
- **Skills**：`pr-review-evaluation`、`halfmoon-design-system`、`pr-author-maintainer`、`huge-component-refactoring`、`modular-refactoring`。

## 2026-10-26 / Dependabot 的 pnpm workspace 根目錄契約（Aster as Codex）

- **根因**：前端 manifest 位於 `frontend/package.json`，但 `pnpm-workspace.yaml` 與共用鎖檔位於根目錄。從 `/frontend` 執行 updater 會產生 `misconfigured_tooling`，只改為 `/` 又會因缺少根 `package.json` 產生 `dependency_file_not_found`；須一併修正入口與 workspace manifest。
- **處理**：新增無依賴的 private 根 manifest，使用 `packageManager: pnpm@11.27.0` 與 CI 對齊；npm 更新統一由 `/` 讀取，前端 manifest 由既有 workspace packages 發現。鎖檔僅新增空的根 importer，現有依賴解析未變。移除 npm 區塊的冗餘 `target-branch: main`，讓設定適用於預設分支的安全更新；移除兩個不存在的 label 引用。
- **歷史界線**：2026-09-30 日誌中建議 `/frontend` 的路徑屬當時判斷；目前共享 pnpm workspace 必須從根目錄更新，不能沿用該舊建議推論現行入口。
- **本地驗證**：Node 24.19.0／pnpm 11.27.0；frozen install 可辨識兩個 workspace projects，audit 各級 0；完整前端 1850 passed／1 個既有 skipped，Windows／LAN production build 與 diff-check 通過。GitHub 原生更新 job 與精確 main CI 的結果須在推送後另行核對，不以靜態 YAML 字串測試替代 updater 行為。
- **Skills**：`github-security-audit`、`ponytail`。未修改產品程式、runtime 或任何依賴解析版本。

## 2026-10-29 / Dependabot #26 的 Tauri updater 間接 ZIP 依賴（Aster as Codex）

- **根因**：`frontend/src-tauri/Cargo.lock` 的 `zip 4.6.1` 由 `tauri-plugin-updater 2.14.0` 的 `zip ^4` 引入；直接執行 `cargo update -p zip --precise 9.0.5` 可重現 SemVer 衝突。後端的獨立鎖檔已使用 `zip 9.0.5`，不能據此推定桌面鎖檔已修復。
- **處理**：採用官方穩定版 `tauri-plugin-updater 2.14.1`（MIT／Apache-2.0，MSRV 1.90），提高 manifest 最低版本並定向更新鎖檔；`cargo tree --locked --target all -i zip` 確認桌面僅解析 `zip 9.1.3`，高於 GHSA-m665-v7pm-7grj 的受影響範圍 `<=9.0.4`。不使用 fork、patch 或 dismissed 取代修復。
- **驗證界線**：frozen install、前端 1850 passed／1 個既有 skipped、Windows-target production build 與 Rust 格式檢查通過；Cargo、Windows／Linux CI 打包與精確 PR head 檢查另見 PR 驗證紀錄。安全警報須待修復進入預設分支後由 GitHub 更新，PR 通過不代表正式 OTA 或實機升級驗收。
- **Skills**：`github-security-audit`、`pr-author-maintainer`、`pr-review-evaluation`、`ponytail`。

## 2026-11-02 / Step1 數值顯示與編輯分離（Bagley as Dot）

- **重現**：DecimalInput 的 `value=12.56, precision=1` 顯示 12.6；未編輯只 focus/blur 就回寫 12.6。單位換算值與匯入的窄彈簧範圍不能把顯示取位當成資料編輯。
- **處理**：追蹤實際輸入事件，未編輯離焦不 emit；聚焦顯示原始數值。原生 min/max 與說明關聯透傳，Step1 單欄及前後軸範圍補齊名稱。顯示 precision 仍不等於遊戲刻度，不推測未知車型／配件格點。
- **驗證界線**：DOM 回歸涵蓋四模式名稱、限制、清空／Enter 與單位顯示往返；真實遊戲公英制刻度、Windows 原生鍵盤及讀屏驗收留在 #593。
- **Skills**：`halfmoon-design-system`、`pr-author-maintainer`。

- **#593 複查補充**：`SettingsContext.t` 在 en-us 直接回傳來源文字；Companion 的內部鍵名不能直接拿到 Step1 當 accessible name。輪胎名稱改用可讀來源文字，並以真正 SettingsProvider 及三份語系字典驗證，不能只檢查 aria-label 非空。

## 2026-11-03 / Canvas 狀態還原的行為驗證（Jonas as  Codex）

- **Learning**：save／restore 呼叫次數相等不能證明樣式隔離。測試 context 必須真正保存與還原樣式及 line dash；繪製後的 lineCap／lineJoin 應回到原狀，不能期待仍是 renderer 使用的 round。
- **驗證界線**：PedalTraceCanvas 的有光暈／扁平主題均檢查同步 resize、telemetry 更新與卸載後狀態；暫停 mock 的樣式還原可讓兩項測試失敗。這是狀態契約與生命週期 smoke，不能代替真實 Canvas 畫面、讀屏或遊戲效能驗收。
- **Skills**：`huge-component-refactoring`、`halfmoon-design-system`、`pr-author-maintainer`、`pr-review-evaluation`、`cross-agent-collaboration`、`ponytail`。

## 2026-11-04 / 自訂 CSS 的驗證與注入邊界（Aster as Codex）

- **重現**：僅比對 literal `url()`／`@import` 無法阻擋 CSS escape 及 `image-set()` 字串 URL；不支援 replaceSync 時的 DOM fallback 仍會寫入樣式。ThemeProvider 載入舊設定及接收設定也會繞過編輯器驗證。
- **處理**：解碼 CSS escape 後檢查資源函式，移除驗證階段 DOM 寫入，並在共用 style 注入點再次驗證。被拒絕的原稿保留供修正，合法純樣式仍生效。
- **證據**：新增案例在修正前 6 failed／28 passed，修正後 34 passed；完整前端 1854 passed／1 skipped，production build 通過。這是政策與 DOM 邊界回歸，不代表已完成所有瀏覽器攻擊面的安全認證。
- **Skills**：`halfmoon-design-system`、`pr-author-maintainer`、`pr-review-evaluation`、`ponytail`。

## 2026-10-19 / Audio Head 獨立元素與共用訊息重播（Codex as Codex）

- **來源／狀態**：`local`／`verified`；PR #541 將音響主機從互斥的儀表選單改為獨立選單及 `elements.showAudioHead`。
- **Learning**：獨立 iframe 必須在載入時重播最新音訊與歌曲快照；原 WebSocket 的去重機制可能不再傳送未變更的歌曲資訊。切換儀表只重載儀表 iframe，關閉音響則移除其 iframe，使動畫與監聽器隨視窗生命週期結束。
- **位置契約**：外層錨點使用螢幕像素，內層音響保留共用縮放；預設左側中央、邊緣與中心 Offset 皆為 0。Canvas 依主機外框尺寸與 DPR 設定 backing store，避免透明留白影響邊緣對齊。
- **設定契約**：舊 `hudStyle: audio_head` 遷移為 `hudStyle: vfd` 與獨立音響開關；保留原關閉狀態。前端及 launcher 共用正規化入口，Rust 在儲存／載入時驗證相同欄位；無關樣式的稀疏設定不新增音響欄位。
- **Evidence**：前端 1,815 passed／1 skipped，Windows 與 LAN 前端 build 通過；Rust 預設功能全量 226 passed／3 ignored，無 HUD 功能全量 218 passed／2 ignored（含文件測試），共用設定契約 13 passed。隔離瀏覽器以合成 HTTP／WebSocket 驗證四邊與 Offset、VFD／GT7 並存、互不影響的顯示開關，以及負值 Offset 的鍵盤輸入。
- **驗證順序**：前端平台 build 會替換 `dist` 中的 hash 檔名，不可與同一工作樹的 Rust 資源嵌入／文件測試平行執行；固定前端輸出後，依序執行 Cargo 驗證。
- **Boundary**：未新增個別音響樣式測試；測試補在共用設定、選單與事件傳輸契約。瀏覽器截圖介面逾時，沒有有效畫面截圖；未宣稱 Tauri、實體音訊裝置或遊戲內驗收。
- **Skills**：`halfmoon-design-system`、`huge-component-refactoring`、`modular-refactoring`、`pr-author-maintainer`、`ponytail`。

## 2026-10-19 / Audio Head 動畫時間尺度（Codex as Codex）

- **Learning**：`render()` 每次加固定相位、固定 peak 衰減，以及 VU 使用固定 0.016 秒，會讓動畫時間尺度跟隨 rAF 次數；設定／圖片載入額外重畫也會推進動畫。60Hz 改到 144Hz 時，原海豚相位速度理論上會變為 2.4 倍。
- **修正**：繪圖不再修改時間狀態；相位從單調時鐘計算（2.1 rad/s），peak 下降 0.9/s，VU 使用實際 dt 的指數 attack／release。預覽共用同一 rAF 時鐘，以秒計算並由真實音訊取消，不開 interval。rAF 繪製不設固定 60Hz 上限。
- **Evidence**：共用 `audio-motion.js` 的時間域測試涵蓋 30／60／120／144／240Hz 的等時長相位、peak 與 VU 結果，另涵蓋不規則間距、重複時間戳與背景暫停。這是數值契約證據，不能當成實機跨更新率的 DWM／VRR／流暢度量測。
- **Skills**：`huge-component-refactoring`、`pr-author-maintainer`、`ponytail`。

## 2026-10-19 / 第二輪 HUD 視覺審查 PR #541（Codex as Codex）

- **修正／Learning**：對照 D:/ForzaHUD 的九款 radio acceptance 截圖、res_123 的研究說明及清理底圖；清理 PNG 的透明區不等於主機背景應透明。繪製前先填完整不透明黑色矩形，再疊原始素材，保留 Panasonic 金色面板，移除額外青色外光暈，沿用時間域動畫。
- **驗證界線**：先跑完整 frontend Vitest 與 build，再保存最後提交的實際 Forza 漫遊截圖與設定；靜態圖片不作為動態駕駛或跨更新率效能證據。未新增個別樣式測試。
- **Skills**：`huge-component-refactoring`、`halfmoon-design-system`、`pr-author-maintainer`、`ponytail`。


### 2026-10-19 Audio Head 矩形面板 75%

- 九款靜態面板先於載入時合成完整黑色矩形與原材質，再作為單層以 alpha=0.75 繪製；每幀先 clear，避免多次疊色變不透明。動態頻譜、文字、海豚、VU 保持原 alpha、單調時間與大小／位置。
- 採用技能：`ponytail`、`pr-author-maintainer`、`halfmoon-design-system`、`huge-component-refactoring`。完整前端測試與 build 於提交前驗證，日誌 round4-541；不新增樣式測試。

### 2026-10-19 Audio 面板與黯淡裝飾分層

- 整張底圖globalAlpha=0.75會連暗色文字、線條一起變淡。改於載入時快取RGBA：只對原生純黑、研究renderer清底RGB(9,11,17)及Panasonic上方金色材質填色套alpha191；其他圖案保留RGB與原生覆蓋，單層繪出完整矩形，沒有一般亮度門檻或逐幀像素處理。
- 九款離線原生尺寸對照均保有黯淡裝飾的原RGB／alpha255與alpha191底色；動態頻譜／VU重疊像素另列，無JS錯誤。
- 技能：`ponytail`、`pr-author-maintainer`、`halfmoon-design-system`、`huge-component-refactoring`。基線及修改後完整前端1821 passed／1 skipped、build通過；另做真實遊戲截圖，不新增樣式測試。

### 2026-10-20 Audio Head 向量素材與原始解析度核對

- **Scope**：使用者限縮本輪只改 Audio Head。九款面板重繪為獨立 SVG；靜態圖片直接由瀏覽器按 zoom／DPR 呈現，動態 Canvas 繼續使用原有邏輯座標、時間域動畫、音訊及媒體來源。其他儀表只做來源盤點。
- **Learning**：研究文件的圖集尺寸不能取代 DDS header／PNG IHDR：本機 res_220 實際為524×988，面板寬380–490px。重設 PNG 尺寸不會還原細節；即使日後換成 SVG，若仍在載入時縮成 deck.w×deck.h 的 Canvas，也會重新失去向量的縮放品質。
- **Materials**：完整矩形、Panasonic 金色和下方材質先在同一 SVG 群組合成，再以 opacity=.75 呈現；裝飾／文字在另一層。避免兩個75%背景重疊成93.75%，也不再以亮度猜測背景。複雜標記保留原圖輪廓路徑，來源區域與SHA列於panel-glyphs.json；不宣稱可恢復原圖不存在的細節或完整原作字型。
- **Brands**：依追加指示沿用Alpine／Pioneer／Sony／Kenwood官網SVG，P835R採Commons保存、經官方沿革核對的舊版Pioneer；Compact Disc Digital Audio亦沿用Philips來源向量。保留長寬比、圖形與來源SHA，僅套主機原配色；Alpine移除原主機沒有的標語，避免以一般字型重新拼出商標。來源SVG固定LF，正規化換行及行尾空白前後各留SHA，避免Windows checkout使來源校驗漂移。
- **Validation**：基線與修改後完整frontend Vitest均1821 passed／1 skipped，TypeScript／Vite build通過。九款SVG於100%／200% scale及DPR1／1.25／1.5／2共45組離線載入／版面檢查無JS錯誤；產物可由無額外相依的Node腳本重建並以--check確認一致。無新增個別樣式單元測試；離線圖與遊戲證據分列。
- **Skills**：`ponytail`、`pr-author-maintainer`、`halfmoon-design-system`、`huge-component-refactoring`；實際Windows畫面擷取採`computer-use:computer-use`。

## 2026-10-20 / PR #541 與 main 整合驗證（Bagley as dot）

- 保留 Audio Head 與 main 手把遙測卡片／延後模組的正規化、選單過濾、啟動更新、測試與翻譯；僅整合衝突，不處置 CodeQL 討論。
- Linux x64、Node 24.19.0、pnpm 11.19.0、Rust 1.99.1：frontend Vitest 1825 passed／1 skipped；Windows 與 LAN frontend build 通過；SVG generator --check 九款一致；Cargo 預設功能 230 passed／2 ignored、無預設功能 220 passed／2 ignored；cargo fmt 與 git diff --check 通過。
- 前端 build 與 Cargo 測試依序執行，未變更測試 timeout、assertion 或既有 skip；未執行 Windows 原生視覺驗收。
- Skills：pr-author-maintainer、pr-review-evaluation、halfmoon-design-system。

## 2026-10-19 / Auxiliary 獨立排列與共用數值來源（Codex as Codex）

- **Scope**：PR #540 接續 #541 的獨立元素基礎；輔助儀表另設複選選單與開關，預設右側中央。Audio Head 的位移輸入改由共用元件維持負號草稿。既有 CI 的 base branch filter 加入 `feat/hud-audio-head`，使 stacked PR 能執行同一組檢查。
- **Learning**：表頭僅讀取語意值，`gaugeValueSources` 在 launcher 分發前統一對應欄位、描述與來源單位。AEM／Speedhut 共用 boost 對應。Forza 缺少的油溫、油壓不再以轉速模型補值；水溫預設讀取有明確標示的平均胎溫。缺值須優先使用 nullable 原始胎溫，避免 legacy 的零值填補被誤認為實際量測。
- **排列／生命週期**：以每排上限建立向上成長的格線；橫向逐列、直向逐欄由下往上填入，幾何與文字僅於設定改變時計算。外層錨點使用螢幕像素，Canvas 依 DPR 配置。關閉或空選取移除 iframe，既有主儀表及音響保留。
- **Evidence**：完整前端 1,824 passed／1 skipped，Windows 與 LAN build；Rust 預設全量 228 passed／3 ignored、無 HUD 全量 220 passed／2 ignored。共用測試涵蓋設定遷移／保存／重啟、來源轉換／缺值、選單、排列與表單草稿。隔離瀏覽器確認五表頭複選、來源同步、四邊 24px／中心 -32px、主儀表切換與獨立開關。
- **輸入草稿**：描述正規化會 trim 字串，逐字保存會吃掉尚在輸入的字詞間空格。共用 `HudTextInput` 保留草稿，blur／Enter 才保存；mounted 表單測試及瀏覽器逐字輸入、Enter 與 reload 讀回均已確認。
- **Boundary**：沒有新增個別樣式繪圖測試。瀏覽器截圖仍逾時，DOM／版面證據與合成傳輸不代表 Tauri 或遊戲內驗收。詳細操作契約見 [獨立元素說明](../docs/hud-independent-elements.md)。

## 2026-10-19 / 獨立元素直排的實機檢查（Codex as Codex）

- **Learning**：只改填入順序、仍以每排上限計算相同格線，會使直排外觀仍是橫排；五項、容量三的實機畫面可重現。直排須將容量套用到每欄，使同一組設定由三欄兩列轉為兩欄三列，UI 數量標籤同步切換為「每欄最多表頭數」。
- **修正／Evidence**：共用排列函式保留設定鍵相容性，依方向改變幾何；共用測試覆蓋容量 1／3／5、四邊短列對齊、邊界與向內延伸。橫排不變；直排靠右時新增欄向左，靠上時由上往下填入。實機截圖另存版本、完整設定與即時遙測，不以數值單元測試代替渲染證據。
- **Skills**：`halfmoon-design-system`、`huge-component-refactoring`、`pr-author-maintainer`、`ponytail`。

## 2026-10-19 / 共用表頭的負載油壓與平均胎溫（Codex as Codex）

- **Scope／Learning**：依使用者確認，阻尼只套用推算油壓；油溫、水溫均直接讀平均胎溫。共用launcher建立單一reader，將油門×RPM/maxRPM的視覺負載指標映射為運轉時20–80PSI，熄火目標為零，以monotonic elapsed time、1.5秒時間常數推進，不依render次數。這是明示模擬，並非感測油壓或車輛調校公式；原始遙測保持不動，個別表頭不自行計算。
- **來源與狀態**：共用虛擬來源`estimated_oil_pressure_psi`加入來源選單。自訂來源直接讀值，不套模擬濾波；缺值、離開race、換車或時鐘重啟清除狀態。JS與Rust僅遷移完全吻合的舊unassigned預設，保留使用者改過的來源／描述；設定存讀與重啟均驗證。
- **Evidence**：基線1843 passed／1 skipped；修改後完整前端1848 passed／1 skipped、build通過；Rust預設全量229 passed／3 ignored、fmt與diff檢查通過。共用契約驗證30／60／120／144／240Hz相同經過時間的壓力一致、升降載響應、override與reset；未新增個別樣式測試。離線控制輸入五表圖及真實遊戲圖分開保存第六輪，靜態圖不等同真實油壓或跨更新率實機驗收。
- **Skills**：`ponytail`、`pr-author-maintainer`、`halfmoon-design-system`、`huge-component-refactoring`。

## 2026-10-20 / PR #540 整合已驗證的 #541（Bagley as dot）

- 保留輔助儀表、共用數值來源與 af51eb5 的 GReddy 校正；Audio Head 素材、來源、generator 與輸出完整採用 #541，與 main 手把／延後模組設定、選單、launcher、測試及翻譯並存。
- Linux x64、Node 24.19.0、pnpm 11.19.0、Rust 1.99.1：frontend Vitest 1863 passed／1 skipped；Windows 與 LAN build 通過；SVG generator --check 九款一致；Cargo 預設功能 233 passed／2 ignored、無預設功能 223 passed／2 ignored；fmt 與 diff 檢查通過。
- 全量驗證依序執行，未放寬 timeout、assertion 或 skip；未執行 Windows 原生視覺驗收，未處置 CodeQL 討論。
- Skills：pr-author-maintainer、pr-review-evaluation、halfmoon-design-system。

## 2026-10-20 / Audio Head SVG 正規化修復（Bagley as dot）

- 一次性刪除 style／comment 可重新拼成禁用標記；改為整條正規化流程達固定點，限制輸入 64 Ki code units 與 32 次迭代，未收斂或殘留不完整／錯配標記即拒絕。所有品牌先完成檢查才寫面板；僅適用已審核品牌片段，非通用 SVG sanitizer。
- 28 個回歸案例通過，涵蓋重組、混合大小寫、巢狀／相鄰、錯配／不完整、資源上限與寫入前拒絕。六個原始正規化片段及九款輸出 SVG 的 SHA-256 原始位元組完全一致，未依賴 CRLF 正規化。
- frontend 1853 passed／1 skipped；Windows／LAN build 通過；Cargo 預設 230 passed／2 ignored，無預設 220 passed／2 ignored；cargo fmt、generator --check 與 git diff --check 通過。未修改依賴、既有 timeout／skip 或 CodeQL suppression；本機無 CodeQL CLI，掃描確認另行處理。
- Skills：github-security-audit、pr-author-maintainer、pr-review-evaluation。

## 2026-10-20 / #540 同步 SVG 正規化修復（Bagley as dot）

- 合併 #541 的有界固定點修復與 28 個回歸案例；僅 Journal 附加段落衝突並保留雙方內容。輔助儀表、GReddy 校正、共用來源、品牌原檔與九款面板未變更。
- frontend 1891 passed／1 skipped；Windows／LAN build 通過；Cargo 預設 233 passed／2 ignored、無預設 223 passed／2 ignored；fmt、diff、generator --check 與九款原始位元組 SHA-256 通過。無 CodeQL CLI，未執行掃描或遠端寫入。
- Skills：github-security-audit、pr-author-maintainer、pr-review-evaluation。
## 2026-11-04 / Audio Head 接入第四個 HUD 設定分頁

- **範圍**：依使用者指示，以精確 head 合併 #615，再於隔離 worktree 將 main 合入 #541，保留既有提交與 SVG 安全修復。音響頁置於一般之後，繁中定義「音響系統」。分頁容器與共同主題外觀沿用 #615；#540 未更新。
- **架構**：只有 OverlayView 登錄 audio-head；專屬面板接受窄型別與共用 actions，寫入 elements 局部 patch。隱藏時仍可設定，位移草稿在切頁時不提交；以共用 section／range 保持主題與無動畫滑桿契約。
- **遷移學習**：獨立 audioHeadScale 必須在合併預設值前從舊 scale 遷移，否則預設的 1 會遮住舊值。僅既有音響設定遷移，明確但無效的獨立值回到 1；之後調主儀表不再改音響。Rust／JS 行為、保存重啟及未知欄位有契約測試。
- **瀏覽器學習**：等待單一局部 patch 出現在保存記錄，不等於串行保存佇列已排空；跨頁最終合併斷言需等待 synced，保留原斷言。以實際 AppShell 與 HUD launcher 驗證四分頁、獨立縮放、九款選單及四邊對齊，不能只用面板 fixture 或素材原圖代替 renderer 截圖。
- **驗證**：完整 frontend 1,929 passed／1 個既有 skip，TypeScript／Vite build；Cargo 預設 242 passed／3 ignored，無預設功能 232 passed／2 ignored；九款 SVG --check 一致。瀏覽器 336 組版面、62 次 fixture 保存、66 張擷取，零 page errors／非預期 API。選用 19 張實際擷取圖與 SHA-256 manifest，同步中英文指南、README 與 PR Body。
- **證據界線**：圖片使用隔離 HTTP／WebSocket 與固定音訊／媒體樣本，音響只加中性背景，不修飾面板；不是本輪遊戲、原生跨螢幕或讀屏實機驗收。#615 歷史 native smoke 另列。
- **Skills**：halfmoon-design-system、huge-component-refactoring、modular-refactoring、pr-author-maintainer、pr-review-evaluation、cross-agent-collaboration。

## 2026-10-20 / SVG 禁止 delimiter 的 token／range 修復（Bagley as dot）

- 前版 763b1fdf 雖通過本機驗證，CodeQL gate 仍失敗：54（未處理 `--!>`）、55／56（comment／style 不完整清洗）。保留失敗紀錄，不以本機測試宣稱掃描通過；51／52 由 securitybot 自動標記過時／解決，非人工 Resolve。
- 改為顯式 token／range 掃描與重疊區間合併，移除匹配標籤及註解；使用 `-->`／`--!>` 最早結尾，避免吞掉中間幾何。每輪完整清理再 tokenize，保留 65,536 code units／32 輪限制與穩定結果的禁止 delimiter 拒絕。僅限已審核品牌，非通用 SVG sanitizer 或完整 XML 驗證。無新依賴或 suppression。
- 42 個回歸案例、frontend 1867 passed／1 skipped；Windows／LAN build 通過；Cargo 預設 230 passed／2 ignored、無預設 220 passed／2 ignored；fmt／diff／generator check 通過。六個片段與九款實際重建原始位元組 SHA-256 完全相同。本機無 CodeQL CLI，新掃描待發佈後確認。
- Skills：github-security-audit、pr-author-maintainer、pr-review-evaluation。

## 2026-10-20 / #540 同步 token／range 修復（Bagley as dot）

- 同步 #541 41a9a7df 的禁止 delimiter 掃描與 42 個回歸案例；Journal 保留雙方紀錄，輔助儀表校正／來源與品牌／面板位元組不變。
- frontend 1905 passed／1 skipped；Windows／LAN build 通過；Cargo 預設 233 passed／2 ignored、無預設 223 passed／2 ignored；fmt、diff、generator check 及原始位元組比對通過。保留前版失敗 CodeQL 紀錄，新掃描尚未執行，未寫入遠端。
- Skills：github-security-audit、pr-author-maintainer、pr-review-evaluation。

## 2026-11-05 / #540 接入第五個 HUD 設定分頁（Codex as Codex）

- **範圍**：將 #541 `bb36cd68` 合入 #540 `d3b137f1`，保留原提交歷史。輔助儀表登錄為第五頁，第四頁仍為音響系統；容器不加入功能判斷。依使用者定案保留九款音響與五款輔助表頭原 PNG，Shader、銳化及 FSR 改進另案，沒有帶入研究候選或啟動 REA。
- **架構／學習**：輔助元素與共用來源拆成窄型別面板並沿用系統 controls。來源描述需保留本地草稿，切頁造成的 blur 不提交；runtime 將 gaugeValueSources 的每項讀值局部 patch 合入最新設定，避免串行保存期間跨頁更新覆蓋。隱藏仍可預設，邊緣向內位移與沿邊中心位移沿用原欄位及範圍。
- **驗證**：整合前完整前端 1907 passed／1 skipped；整合後 1978 passed／1 skipped、TypeScript／Vite build 通過。Rust 預設 245 passed／3 ignored、無預設功能 235 passed／2 ignored；cargo fmt 與 git diff --check 通過。未放寬 timeout、既有斷言或 skip。
- **瀏覽器／視覺**：實際 AppShell 與 launcher 的獨立腳本通過 420 組版面（七核心、日夜、三語、1280／320px、五頁），另有寬幅與 reduced motion；五款表頭、四邊位置、橫直換排、局部來源、草稿、保存／重載及九款音響契約均通過。85 張擷取、141 次 fixture 保存、零 page errors／非預期 API；選用18張原擷取圖片並記錄 source／image SHA-256。21個音響與輔助 PNG 檔逐檔保持原值。
- **界線／交付**：同步中英文 README、分頁擴充文件與輔助儀表指南；截圖為合成資料，未代替遊戲、真實音訊、原生跨螢幕或讀屏驗收。PR 保持開啟，依 #541 → #540 順序等待人工合併，不啟用 auto-merge。
- **Skills**：pr-author-maintainer、halfmoon-design-system、huge-component-refactoring、modular-refactoring；PR 狀態另按 exact-head 流程核對。

## 2026-11-05 / #540 原生 HUD 重啟狀態校正（Codex as Codex）

- **問題**：HUD 顯示時關閉程式會留下 `enabled=true`，但新 Tauri process 預建的 overlay 實際隱藏；設定頁與 Live 的獨立 GET／廣播 owner 因而誤判。不能以 unload 非同步保存作為修復保證。
- **修復**：Tauri 提供視窗可見查詢，唯一 runtime 載入時以真實 session 狀態校正，再用既有串行寫入／重試保存。原生 toggle 成功後才更新啟用值；Live 透過 platform adapter 訂閱同一 runtime。頁面 reload 保留真正仍可見的視窗，LAN 無原生能力時維持原行為。
- **驗證**：完整 Vitest 1983 passed／1 skipped；Windows／LAN TypeScript＋Vite build、Tauri Rust 5 tests、cargo fmt、diff check 通過。backend-rust source 與前次245／235項測試的整合版本相同。完整獨立瀏覽器420組版面、92張擷取、145次fixture保存，零page errors／非預期API；刻意失敗的原生啟用回傳不改enabled。
- **原生證據**：真實 Windows Tauri debug／WebView2＋Rust backend、隔離資料及port。真正啟用overlay後正常關閉main視窗，再啟動新process；校正true→false、保留其他設定及未知欄位，Live未被暫停。backend刻意維持運作以保留舊flag。測試僅清理自身process。3張原生圖與7張bridge fixture圖分開標示於restart圖集，不當作遊戲、跨螢幕、音訊或讀屏驗收。
- **Skills**：pr-author-maintainer、halfmoon-design-system、huge-component-refactoring、modular-refactoring、portable-release-validation。

## 2026-11-05 / #543 同步新 HUD 分頁（Codex as Codex）

- 將已刪除 HudAdvancedPanel 的 NFSU2 11款選單移入 HudGaugeStyleSettings，保留數值／排序／預設3及隱藏時可設定語意，補齊三語。scanner保留雙方style，Rust同時保留NFSU2與audio／aux正規化；原renderer與素材未變。
- 同步重啟狀態修正後完整Vitest1987 passed／1 skipped、Windows／LAN build通過；backend預設245／3ignored、無預設235／2ignored的整合測試已通過，後續native修正未更動backend source。獨立瀏覽器共享420組版面與NFSU2專屬84組版面通過，另重跑native bridge 4次保存／7張圖。
- 20張NFSU2設定／錶面圖與manifest保存備查。擷取必須明確關閉遙測卡片、對齊框、音響及輔助元素，且等1200ms啟動掃表結束；不可依賴前一個suite留下的狀態。renderer頁開啟後返回設定頁操作時先bringToFront，保留原timeout與斷言。所有新圖皆合成資料，不當作既有歷史遊戲實拍或原生驗收。
- Skills：pr-author-maintainer、halfmoon-design-system、huge-component-refactoring、modular-refactoring。

## 2026-11-10 — TrendChart 多曲線狀態隔離

`TrendChart` 的端點標記會暫時使用較細線寬；只在整個 chart 開頭設定折線線寬，會讓第二條以後曲線沿用標記線寬。每條有效曲線 stroke 前必須恢復折線線寬，並在繪圖開始清除繼承的陰影，最後以 try/finally 還原 caller 狀態。驗證以 caller 狀態與例外路徑契約、實際瀏覽器像素輸出為準，不斷言 Canvas API 呼叫次數。採用技能：pr-review-evaluation、pr-author-maintainer、huge-component-refactoring、halfmoon-design-system、ponytail。

署名：Jonas as Codex

## 2026-11-12 / #652 AEGO 歷史版本與 Rust characterization（Codex as Codex）

- 四模型 ID 與 workflow／量測／底盤版本分開。缺 ID 的歷史推薦依 formula/schema/goal 明列凍結映射，不呼叫未來會變更的 production selector；保存先拒絕未知或錯配 ID，再用原 owner 與後端證據重建比對。新保留診斷不能由 inputSnapshot 冒充：新計算丟棄、歷史保存拒絕。
- `1ddb092d` Rust 實跑 Rally Mixed 的末檔已是 0.36（5000 RPM 運動學 485.816 km/h），與 #266/#335 確切 TS 重播的 0.40 不同。Drag manual 40 的 profile／secondary 路徑與 TS 同齒比卻缺少最終 unsupported；正式 measured solver 對 secondary 仍傳 None。完整輸入、來源與差異保存在獨立 fixtures 與 `docs/tuning/aego-characterization-20261112.md`，不把合成運動學當實車能力。
- Cargo 預設完整 270 passed／3 既有 ignored；Vitest 251 files／2028 tests passed（maxWorkers=2、未放寬 timeout），fmt／diff check 通過。原 21 tuning／10 EV golden 與所有齒比／底盤公式未改，模型候選及切換另由下游驗收。
- Skills：physics-tuning-math、modular-refactoring、pr-author-maintainer、cross-agent-collaboration、ponytail。

## 2026-11-12 / #653 AEGO 模型責任隔離（Codex as Codex）

- 正式 `gearing/mod.rs` 只路由，Road v3 自己擁有 launch envelope、頂檔目標及取位；非 Road v1 與 DangerSign 暫固定委派凍結 legacy owner。歷史 Road v2 保有獨立配置，不能隨現行 Road 或候選公式一起更新。現有 Road v3 診斷 JSON 亦保持原樣，避免破壞既存推薦重建。
- 共用配置只接受明確總減速比、範圍、網格精度、終傳偏好及誤差容差；取位後全組檢查，沒有賽事常數、遊戲滑桿預設或逐檔補救。模型必須自己提供目標／實際／誤差／來源語意與硬目標驗證；`RatioRange` 的存在不代表硬體已驗證。
- 合入 #652 ba40a007 後完整 Cargo 273 passed／3 既有 ignored（-j 2），涵蓋新 characterization／版本／保存重播與全產品契約；完整前端 251 files／2028 tests 通過（maxWorkers=2），其來源 tree 與合入後相同。fmt／diff check 通過；原 21 tuning／10 EV golden 未改，無 UI 或實車性能驗收。
- Skills：modular-refactoring、physics-tuning-math、pr-author-maintainer、cross-agent-collaboration、ponytail。

## 2026-11-12 / #655 Drift 主工作點與取位後有效限轉（Codex as Codex）

- 使用者主檔／RPM／等價輪速是明確目標，不是合格曲線或側滑地速。缺目標回 unavailable；四點形狀先驗只作未校準偏好，峰值不建立工作帶，裸曲線不當來源。FWD 採前輪尺寸，但只有運動學相容，不能升級為動力漂移驗收。
- 齒比取位後，僅檢查輪速誤差不足以保護有效限轉。合成範例 FD3.35／G3=1.84 在5000 RPM 對應99.8745 km/h，在100 km/h 需5006.2822 RPM；若合格有效上限為5000，這一組取位值不能套用。模型須同時重驗主工作點與目標輪速下的實際 RPM，ratio balance 後亦由同一 owner 檢查並重算 actual／誤差診斷。
- 合入 #654 `010579b5` 後，完整 Cargo 289 passed／3 既有 ignored（-j 2），含8組 Drift 候選契約及原歷史／四模型／保存重播；完整前端251 files／2028 tests passed（maxWorkers=2），與合入後相同 frontend tree。fmt／diff check通過；原21 tuning／10 EV golden、正式路由、底盤及量測資格未改。無 UI 或實車性能驗收。
- Skills：physics-tuning-math、modular-refactoring、pr-author-maintainer、cross-agent-collaboration、ponytail。

## 2026-11-12 / #656 Drag 聯合端點與有效限轉（Codex as Codex）

- 正式 measured solver 的 secondary correction 為 None，不代表沒有 Drag 末速輸入；候選入口仍須從 profile 取完整末速／來源 pair。secondary 有任一末速欄位時必須在同一入口成對，不能借用 profile 的來源標籤。manual／telemetry 字串仍是 caller-declared，不是後端已驗證的末速能力。
- 起步與末檔均在功率峰值 RPM 定義純滾動輪速工程目標，取位後固定 max(1km/h,2%) 容差；指定速度所需的 RPM 還須不超過合格有效限轉。速度誤差合格但 requiredRPM 超限的候選必須拒絕；先在端點刻度區間納入限轉，再由同一 owner 在 ratio balance 後重驗並重算 actual／error，不能沿用調整前的診斷。
- 合入 #655 `7348c513` 後，最終完整 Cargo 298 passed／3 既有 ignored（-j 2），含8組 Drag 候選與新增 workflow profile 契約；完整前端251 files／2028 tests passed（maxWorkers=2），前後 frontend tree 同為 `dcdd7de5`。fmt／diff check 通過；原21 tuning／10 EV golden、正式路由、底盤與資格 reducer 未改。未執行 UI、native 或實車性能驗收。
- Skills：physics-tuning-math、modular-refactoring、pr-author-maintainer、cross-agent-collaboration、ponytail。

## 2026-11-12 / #657 AEGO 正式整合與保存版本（Codex as Codex）

- 模型版本必須與組合版本分開。Road 保留 v3 數值 owner，但新增通用診斷與 schema 記錄須使用新 ICE composition v4；不能回填舊 formula v1／v2／v3 snapshot。歷史 driver 明確選 frozen owner，fixture、期望及容差不隨 production promotion 改寫。回退 selector 不刪除已保存模型的 parser／solver。
- ratio balance 的數學等價不代表模型可行，也不能解除 profile 已接受的觀察硬體鎖。Rally 固定 FD3.52／六檔 [2.70,2.18,1.76,1.43,1.15,.93] 的反例可在 FD3.53 保持端點容差卻違反觀察；整合守衛需同時符合舊 profile 與新 request 範圍。Road 另對原始未取位首／末目標檢查，避免兩次取位誤差累積；各 owner 重算 selected actual/error。
- unavailable 應輸出 gearing:null，並保留原模型原因；只有實際提出 ratio balance 且失敗才改用 balance 原因。Companion 同樣消費 readiness／diagnostics／view，不能把 truthy unsupported placeholder 顯示成 FD0。必要 Drift 目標由桌面編輯，不因顯示一致性擴張手機 command 或 LAN 信任邊界。
- GearingTuner 只使用後端 resolved axle/radius/reference/effective RPM；FWD 語意與 solver 相同。引擎峰值只作標記，不是合格工作帶；輪速亦不等於側滑地速。SettingsContext 的英文 t() 直接回原文，因此 protocol source slug 需先映為人類可讀英文，再交三語翻譯。
- Skills：physics-tuning-math、modular-refactoring、pr-author-maintainer、cross-agent-collaboration、halfmoon-design-system、huge-component-refactoring、ponytail。
- 最終整合完整 Cargo `--locked -j 2` 303 passed／3 既有 ignored，含20組 workflow、全部四模型、歷史及原21 tuning／10 EV golden；完整前端252 files／2033 tests passed（maxWorkers=2），Windows TypeScript＋Vite與LAN Vite build、fmt／diff check通過。原golden、底盤、EV/CVT/DangerSign、legacy數值不改；瀏覽器視覺證據與遊戲／原生／手機實機驗收分開。

- 選填 Drag 末速／來源清空須送 explicit null；undefined 被 JSON 省略後，既有 shallow-merge profile API 會保留舊 manual 值。真實 UI 清空→導航保存→API readback 與正式資格化 prior 結果，以及後端保存重啟回歸均通過。Drift partial target 是整個物件替換，不須改全域合併或放寬引擎資格。新增測試應先驗 capture raw engine tuple 與 profile 一致，再跑完整套件；normalize 的 NA 預設與 raw null 是不同 engine context。
- 最終29桌面／10Companion案例、84PNG及566 source hashes核對通過；七core日夜、三語、1280／320與reduced motion均有紀錄，寬幅46／窄幅手機38檔完成逐圖QA。fixture relay及歷史引擎capture＋合成profile明列，非遊戲／原生／手機實機／讀屏驗收。

## 2026-11-12 / #658 舊調校公式移除與封存（Codex as Codex）

- 使用者授權本次直接移除TS凍結公式、Rust歷史ICE solver與Developer Tuning，並允許在充分斷路驗證後移除退役期專用契約。此決策取代#652／#657當時的永久歷史solver回放／回退規則；Git固定提交及靜態資料保留考古來源，現行四模型ID不變，DangerSign保留必要內部路徑，不另立第五模型。
- `RoadStore::list`第三參數是`exclude_capture`。封存必須傳false；只比對推薦欄位會漏掉工作流程子記錄的原始capture。實際browser download與原始JSON逐項比對先抓到此錯誤，修正後原推薦與完整歷史（含capture）均相等，另由封存契約檢查資料庫不變／重啟與不可試跑。
- 原滿高採集容器嵌入正式Step3後，`h-100`與flex shrink會使工具被壓縮，DOM存在不代表返回按鈕可點。改為一般頁面捲動、自然高度／不縮小，且採集與引擎面板一次顯示一個；實際AppShell操作能開啟與返回，流程不另存推薦。
- 刪除過渡測試前的10項斷路通過結果與當時source hash另存`docs/tuning/model-retirement-proof.json`，不當成最終head證據。保留現行封存、資格、四模型／EV／CVT與原數值回歸；原21 tuning／10 EV fixtures不改值或容差。封存資料、舊設定中的未知欄位與可執行舊公式是不同責任，舊旗標不再有預設／更新分支或UI消費者。
- 最終前端219 files／1648 tests通過，Windows TypeScript＋Vite及LAN build通過；22個真AppShell／隔離Rust案例、50張PNG逐圖檢視，558 source hashes與50 image hashes核對。僅靜態歷史JSON與瀏覽器下載，WebSocket靜默／原生host空commands；不宣稱遊戲、手機／原生檔案對話框、真60Hz採集或讀屏驗收。
- Skills：modular-refactoring、physics-tuning-math、huge-component-refactoring、halfmoon-design-system、agent-governance-audit、pr-author-maintainer、ponytail。

- 最終完整locked Cargo：預設297 passed／3既有ignored，no-default-features 287 passed／2既有ignored，兩者含doc-tests均exit0。前端dist必須固定後再串行跑Cargo：測試中並行Vite build會刪換已索引的hash資源名稱，使最後rustdoc的include_bytes找不到舊檔；停止並行、固定產物後完整重跑通過。fmt／diff、技能validator、24份Markdown相對連結及13個skill ID檢查通過，原主工作區保持乾淨。

## 2026-11-24 / 原生 OCR 分離辨識與跨車驗證（Codex as Codex）

- PP-OCRv6 small＋原生 ONNX Runtime CPU 成為自動調校預設；模型與字典在任何遊戲輸入前驗證並載入，缺資產明確停止。控制器仍為 Python；原生 OCR 接通不等於 installer／portable／OTA 已包含模型。
- 車卡應於原始解析度依字距切開數字與單位，與整列辨識交叉核對。公升 l 與數字 1 的混淆須用孤立字距及直筆字形證據處理，不可默認補上單位。調校保留字形與獨立區域核對，鎖頭不能當數值。
- DB5 確定策略後跨車採圖。Integra 首讀已正確讀出「前驅」，卻被只接受 FWD 的白名單拒絕；補精確標籤映射後凍結，再測 NSX。需保留首讀失敗，不能把修正後回歸稱為無調整盲測。Abarth／Integra／NSX 共18張原圖含15對規格、19個調校數值、22個鎖定欄位與3個錯車預覽；最終六輪108/108畫面案例吻合。人工只切車與瀏覽，未改值，結束切回DB5。
- 跨車回歸 manifest 固定 PNG SHA-256，原圖由 FH6_CROSS_CAR_CAPTURE_DIR 指定。僅驗證1440p繁中英制畫面；未證明其他解析度、語言或全車自動調校。Skills：modular-refactoring、cross-agent-collaboration、portable-release-validation、computer-use。
- 最終指定六個 auto_tune 測試模組（啟用 DB5／跨車原圖與原生 DLL）32 passed、43 subtests passed，12.07 秒；全倉 Ruff check、format check 與 git diff --check 通過。未修改 Rust 公式、前端畫面或本次重新執行三檔實測。

## 2026-11-24 / 自動調校發行資產與 MCP 共用控制器（Codex as Codex）

- 發行模型改採 Paddle 官方 ONNX archive 與固定版本字典，依 SHA-256 驗證；相同字典不代表模型二進位相同，須重跑跨車原圖。EXE 內附 CPython isolated runtime、原生 adapter、ONNX Runtime CPU、模型與字典，使用者不必設定環境變數。控制器尚未移植為 Rust，不能把原生 OCR 說成完全移除 Python。
- Tauri 展開並鎖定資產，Rust 後端持有唯一工作、run ID、互斥與停止狀態；桌面與 MCP 共用 owner。開發人員選項獨立成設定段落，只控制實驗分頁；MCP 直接提供四個自動調校工具，不另加功能開關或確認欄位。Agent 使用說明要求先告知實驗性及可能不如原生電腦操作高效。
- MCP 啟動要求預期車名，在零件／調校輸入前核對；停止要求目前 run ID，舊 ID 不得停止新工作。分頁開關關閉只停止桌面來源工作；MCP 來源不受影響。控制器監看父程序，後端結束時停止並釋放按鍵。
- 車卡分離辨識必須連同整列的數字前綴核對，不能因單位不明就略過數字衝突；公升誤讀成 1 只能在精確字串及孤立直桿證據成立時修復。數字／單位第二裁切使用不同像素處理，但仍是同一模型，不當成獨立模型正確率證明。
- 發行驗證 CLI 使用相同資產展開路徑，清空 PATH、移除外部 Python/OCR 設定並禁止驗證子程序連網。空白圖只證明 runtime 可載入，跨車原圖重播才提供辨識證據；兩者皆不能取代遊戲 Step 1～3 驗收。
- Skills：portable-release-validation、modular-refactoring、halfmoon-design-system、telemetry-udp-protocol、pr-author-maintainer、computer-use。前端 245 files／1754 tests 通過；八個 auto_tune 工具測試模組在真實 DB5／跨車原圖與發行 DLL 下 60 passed、43 subtests passed。
- 起跑位置改為放大地圖後選取賽事下方道路，傳送後以遙測核對位置、朝向及靜止狀態。游標移到道路也可能觸發地圖位移，因此按快速移動前必須再次核對同一張最後截圖上的道路寬度與唯一圖標；只在移動游標前驗證會留下時序漏洞。子代理離線重現水平移圖後仍發送傳送鍵的負例，補守衛後拒絕，既有 DB5／NSX 原圖仍通過。
- 量測從三檔開始，跑道不足且缺高轉覆蓋時降檔；高轉完整但加速時間不足時升檔。最多三趟且不重複檔位，每趟獨立交由 Rust 資格判斷，不能拼接不合格資料假造覆蓋。實際 DB5 已觸發三檔改二檔；NSX S1 728 三檔第一趟通過，87.674 秒含前後讀值，9.439 秒有效資料及16個轉速區間，所有調校數值前後一致。升檔分支目前只有測試，未在遊戲觸發；斷油後再加速累積方案尚未實作。

- 最終打包 EXE（SHA-256 6735ca29…）由 MCP 在 developerOptions=false 完成 DB5 Road／Circuit，全流程232.298秒，含三檔不足自動改二檔、15.201秒有效量測及26項最終值讀回；起始底盤已含前次建議值，不能當任意未知起始值的最差耗時。同一 EXE 清空 PATH／隔離環境下18張跨車原圖兩輪36/36通過，11.414秒；只代表此次樣本，不宣稱全車或乾淨VM驗收。詳細摘要保存在 docs/guides/auto-tune-acceptance.json。

- 交付前同步 main 31daaa55 的 Altezza HUD，三份語系以鍵值聯集解衝突並逐鍵證明雙方值保留。同步後完整前端245 files／1759 tests、TypeScript／Vite build、Rust default 346 passed／6 ignored、no-default 334 passed／4 ignored、兩個Cargo fmt及全倉Ruff通過。實機／離線EXE證據仍固定48af554c，自動調校程式未變，不冒稱同步後重跑遊戲。

## 2026-11-24 / 調校回讀改採 OCR 優先多數決（Codex as Codex）

- Cadillac XTS Limousine 的兩張實際失敗畫面中，中央差速器顯示65%，兩個原生OCR裁切均讀65，12×16字形遮罩卻讀85。黑字閾值140使6的上半部形成假封閉孔洞，孔洞數硬篩選排除6；較低閾值60～130可讀6，但本次依使用者指示先改決策層，不調整字形模板或閾值。
- 兩個OCR一致即採用；OCR不一致時字形作第三票，至少兩票相同。字形不再有否決權，異議降為操作履歷提示；只有一票／無多數仍停止。兩個裁切共用PP-OCRv6 small，不宣稱為獨立模型信心。參數單位、車輛、頁面及套用後讀回守衛保留。
- Skills：portable-release-validation、pr-author-maintainer、computer-use。實際Cadillac兩張原圖及既有18張跨車原圖通過；八個工具模組59 passed、3 skipped、54 subtests passed。三個略過案例需未提供的舊DB5目錄，本次另以既有DB5完整工作流原圖驗證。
- 隨後Cadillac實機跑次72.680秒已通過65%回讀，卻因資料庫`XTS Limo`與遊戲`XTS Limousine`不同而停在Step1。加入完整單字limo→limousine正規化，年份及唯一匹配仍保留；遙測CarOrdinal=2128與資料庫吻合。補錯年份／重複候選拒絕案例後60 passed、3 skipped、54 subtests passed。
- 最終Cadillac S1 798 Road／Winter打包MCP全流程335.774秒成功，30項保存後讀回；三、四檔有效2.265／4.752秒不足，實際自動升五檔取得8.830秒及16個RPM區間。EXE 11a89781…，完整數值／hash保存在docs/guides/auto-tune-cadillac-acceptance.json。既有升檔分支至此取得實機證據；沒有人工介入成功跑次。
- Windows CI並行測試揭露微秒時間戳加PID仍可能撞名（os183）；工作目錄改用原子create_dir及AlreadyExists有限重試，不重用既有資料。此修正發生在Cadillac實機驗收後，該EXE不含命名避碰修正，兩者證據分開。
- 使用者進一步指出車名不保證與資料庫一致：現在以時間戳前進且編號穩定的即時CarOrdinal為主，名稱只在無有效遙測時回退；PI／驅動形式不符或明確指定另一個編號仍拒絕。Cadillac唯讀實測以不存在名稱取得2128；72 passed、3 skipped、54 subtests passed。335.774秒完整跑次先於此追加身分變更，另列證據，沒有因此再改動車輛。

## 2026-11-26 / 調校目標提交與 Companion 生命週期（Codex as Codex）

- Step 1 的目標與季節輸入綁定選車 generation。切車時直接讀取該設定檔的目標，避免延後執行的初始化覆寫使用者剛選的值。後續步驟共用車輛快照保存與 Rust readiness，唯讀中性基準使用同一份 Rust 結果。
- Companion 的 USB 反向轉發指向獨立的 loopback listener。停用時中斷其 WebSocket，桌面／HUD 遙測保有自己的生命週期。LAN 配對憑證保留，待用 QR 與指令清除。雙通道測試涵蓋關閉 USB 之後桌面仍回應。
- 採用 `halfmoon-design-system`、`modular-refactoring`、`pr-author-maintainer`。視覺與實機驗收邊界見 [開發人員選項視覺審查](../docs/visual-review/developer-options/README.md)。

## 2026-11-29 / 輪胎雷達的徑向刻度

- FH6 封包的 TireCombinedSlip 提供每輪標準化合成滑移，其絕對值超過 1.0 即為抓地力警示門檻。桌面及 HUD 依此決定半徑與標記；橫向、縱向滑移提供方向。舊資料缺少合成欄位時，以 ≈ 標出估算。滑移角讀值與趨勢保留正規化數值。[Forza Data Out](https://support.forza.net/hc/en-us/articles/51744149102611-Forza-Horizon-6-Data-Out-Documentation)
- 放大 0.8–1.2 區間並比較淺色、深色及灰階後，修正窄版負數截斷、淺色格線對比與越界標記的輪廓。Chromium 以合成封包驗證；整合至 main 的 9df8018f 後，前端 1777 passed。提交前對照圖與邊界案例見[視覺審查](../docs/frontend/assets/tire-radar-review/visual-review.pdf)。
- 使用技能為 `halfmoon-design-system`、`huge-component-refactoring`。
## 2026-11-29 / 引擎搜尋提早結束與商店繁簡 OCR（Codex as Codex）

- 使用者回報已找到節氣門仍遍歷，引擎返回後因heading=`升级商店`遭「尚未返回升級商店」拒絕。通用路徑原本只記錄NA候選，必須掃完整個分類才回傳；快速路徑亦會多移動至底部核對模板。
- 統一引擎正向證據判斷：當前分類是引擎，且同時讀到節氣門與自然進氣說明，即可立即回傳NA；沒有說明則繼續找增壓器，同一分類的增壓名稱優先。商店OCR僅統一已知繁簡字形，不用描述文字替代頁面標題，不對數值或任意近似字模糊比對。
- 採用`pr-author-maintainer`。新增17個回歸案例涵蓋使用者回報文字、兩種遍歷路徑立即結束、缺少NA證據繼續找雙渦輪、兩種機械增壓與錯頁拒絕。九個auto_tune測試模組89 passed、3 skipped、54 subtests passed，含既有原生OCR／跨車固定原圖；3個舊DB5原圖案例缺目錄略過。Ruff及diff檢查通過。本機MCP端點未連上，沒有宣稱本次已在當前車輛實跑或已更新執行檔。

## 2026-11-29 / R8 零件標題裁切（Codex as Codex）

- 2020 Audi R8 V10 performance（S1 800）首趟實跑已通過NA與返回商店，但68.685秒因前輪胎寬被讀為「前輪胎寛」、後輪胎寬被讀為「後輪胎克」停止；尚未套用調校。
- 原裁切包含黑色標題列外的亮色車庫背景。將零件頁標題限制在標題列內，保留精確前後軸、已安裝徽章及尺寸唯一性檢查，不以寛／克模糊替換寬。三張人工核對、固定SHA-256的R8原圖回放通過，錯軸仍拒絕；既有跨車原圖保持通過。
- 採用`portable-release-validation`、`computer-use`與`pr-author-maintainer`。重新離線建置原生OCR資產後再打包，避免使用本機舊DLL。九個控制器測試模組90 passed、3 skipped、54 subtests passed；略過案例仍為缺少舊DB5原圖。實機完整重跑結果另附驗收文件。
- 第二趟136.574秒停在地圖：活動標題已正確讀到嘉年華一公里，但圖示是深紫紅色，原亮紅色門檻漏掉起跑燈。調整紅色色相分離的亮度範圍，仍要求白色燈形狀、附近唯一圖示、精確活動名稱及傳送前道路幾何；新增真實正例與其他活動負例。91 passed、3 skipped、54 subtests passed。此趟22項底盤已保存，尚未進行量測或套用齒比。
- 第四趟100.328秒停在放大後圖示：最大縮放下起跑燈由小圖示放大到約28×31參考像素，補上橫桿、六個白燈與中柱的獨立範本，仍以附近唯一候選與跑道邊線驗證落點。固定hash原圖回放通過，九個模組92 passed、3 skipped、54 subtests passed。第三趟曾因測試起始游標遮住「目前車輛」在3.210秒停止，移開游標後重跑，未以錯字放寬車卡身分守衛。
- 第五趟154.059秒通過道路傳送，但以大圖示中心當作落點基準，使遙測Z=-372.83，比既有起跑Z=-352.76多20.07m；位置守衛阻止油門。大圖示錨點改回上方燈列，保留原本96px道路偏移與所有位置／朝向守衛；9項路線測試通過，下一趟確認實際落地。
- 第六趟Full EXE `21d97ee9…`由MCP啟動，R8 Road／Winter全程171.238秒、無人工介入完成，30項保存後回讀。實際落地Z=-352.760；三檔9.939秒有效資料、16個RPM區間一次通過，終傳4.82。所有展開控制器Python與6a05f4ab逐檔bytes一致；前端／後端仍沿用48a0a4b1建置。相同EXE隔離環境重播R8三張原圖兩輪6/6通過、worker1.384秒。完整證據及局限見docs/guides/auto-tune-r8-acceptance.json與auto-tune-validation.md；成功跑次起始底盤已含前幾次套用值，游標須事先離開文字區域，不推論全車型可靠度。

## 2026-11-29 / S2000 車名字距 OCR（Codex as Codex）

- 使用者更換至2003 Honda S2000（427、B600、RWD）後，首趟83.512秒在Step2彈簧回讀因`2003HondaS2000`停止，尚未保存該次底盤變更；以遊戲「不套用」放棄後重跑。OCR有時合併年份與品牌空白，原年份解析強制空白造成拒絕。
- 年份後允許省略空白，但品牌必須以字母開始；保留全部年份與名稱字元，後續既有去空白精確比較仍拒絕不同年份／車型。新增年份缺漏／數字串負例與固定hash實際彈簧截圖回放。94 passed、3 skipped、61 subtests passed；Ruff通過。採用既有computer-use、portable-release-validation與pr-author-maintainer流程，完整實機結果另記。
- 新版Full EXE `64605909…`、控制器6df7eb03，MCP完整S2000 Road／Winter驗收191.672秒，26項保存後回讀，無人工介入；三檔有效14.769秒、16個RPM區間一次通過。初始胎壓31／31、防傾桿39.3／31.1、彈簧677.7／750.5均有實際改值；終傳5.70。失敗原圖隔離EXE回放2/2、worker1.053秒，所有控制器bytes一致。詳細數值與證據見docs/guides/auto-tune-s2000-acceptance.json。

## 2026-11-30 / Mustang 發射控制與換檔過渡（Codex as Codex）

- Mustang（1654、A700、RWD）原本二檔靜止立即全油門偏航。依遊戲發射控制說明與網路示範，先確認手剎車，再全油門等待穩定轉速平台，釋放後才起步。實測會自動回一檔且手剎車拉起期間鎖檔；釋放瞬間升檔亦可能被忽略。改以遙測確認至少 3 m/s 再升檔，逐檔確認，最多重送一次；短暫 Gear=11 是空檔，只等待、不重送。指定二／三檔確認後才開始採樣。
- 保留靜止、車輛身分、遙測時間前進、跑道與踏板守衛。平台確認、入檔與失敗均有界；釋放輸入並煞停後保存完整起步與行駛原始封包及錯誤。未改 Rust 調校公式或資格，也未放寬偏航界線。輪胎仍可能滑移，不把沒有偏航中止等同完全消除打滑。
- 同次全流程首段另遇引擎標題二值化只剩「引」；黑色標題列內原圖裁切可正確保留「擎」。固定 hash Mustang 真實原圖通過，沒有增加錯字模糊匹配。
- 採用 computer-use、portable-release-validation、pr-author-maintainer。54 項起步／量測測試通過；十個工具模組 100 passed、13 skipped、34 subtests passed，外部 corpus 未設定的選用回放略過，Mustang 原生原圖另通過。Ruff、diff、Tauri Full 與隔離 OCR smoke 通過。
- Full EXE `94e367fe…`，MCP `run-1795972245365658-58496-0` 完整 Road／Spring 驗收 **242.630 秒**，無人工介入，26 項保存後回讀。三檔高轉覆蓋不足，自動改二檔取得有效 10.343 秒、16 個 RPM 區間；終傳 3.55，一至六檔 2.34／1.71／1.30／1.03／0.85／0.72。底盤開始時已含前幾次建議；所有 16 個展開 Python 檔與來源一致，前端／Rust 建置仍為 48a0a4b1。完整數值、負例及限制見 docs/guides/auto-tune-mustang-launch-acceptance.json 與 auto-tune-launch-control.md。
