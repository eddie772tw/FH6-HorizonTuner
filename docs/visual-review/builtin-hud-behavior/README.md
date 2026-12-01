# 內建 HUD 共通行為驗證

2026-11-29 以 Linux Chromium 151.0.7922.173 開啟 `hud_overlay/index.html`，使用正式啟動器、coordinator 與各款儀表的 iframe。基準為 `main@9df8018f`，以下截圖擷取自該基準加上本次行為修正。HTTP 設定與樣式清單由本機 fixture 提供，遙測使用合成封包。驗證範圍為瀏覽器，不含遊戲連線與原生 Tauri 視窗。

| 重現方式 | 基準表現 | 修正後 |
| --- | --- | --- |
| 關閉平滑，在 AP1 與 R34 依序送入來源時間戳 100、200、150，對應車速 36、72、54 km/h | AP1 回到 54，R34 維持 72 | 兩者維持 72。停送 1.85 秒後，各自進入訊號逾時狀態 |
| 在 BMW、Ford GT、McLaren 依序送入 `Gear=255`、`Gear=11` | BMW 顯示 255，其餘將 255 當作 N。三款都將 11 顯示為 N | 三款分別顯示「—」與「N」 |
| 送入加速度，等到出現模糊與位移；停送後以 `hud:config` 將 `elements.showMotionEffect` 設為 false | Simple、Advanced 會殘留效果，VFD legacy 依賴後續繪製。外層容器收到舊格式加速度時也會保留位移 | Simple、Advanced、兩種 VFD 模式與 BMW 的 transform 和 filter 都回到 none，外層清除位移 |
| 從啟動器向 Drift 與 VFD legacy 的 iframe 送出 `hud:destroy`，保留文件，計數接下來 250 ms 的動畫影格排程 | 各新增 15 次 | 各新增 0 次。另將啟動器導向 `about:blank` 後，子頁框數為 0 |
| 在啟動器依序選 `fm4ui`、舊設定值 `fm4_re` | 只有舊名註冊，舊設定請求不存在的目錄 | 兩個註冊名稱對應同一個樣式，兩個設定值都開啟 `/hud/fm4ui/index.html` |
| 在桌面設定頁提供含 Stack 的樣式清單，再以空清單觸發靜態備援 | 掃描顯示原始 ID，備援缺少此選項 | 兩者都可選取「Stack ST8100 Inspired」並開啟其設定 |

## 畫面備查

HUD 使用各款原生儀表外觀，viewport 為 1280 × 720，DPR 與啟動器 scale 都為 1。一般輸入為 4,500 RPM、72 km/h、4 檔。各圖裁切至儀表容器後等比縮放並排，透明區域使用 `#20252b` 底色。動畫是否停止以排程計數驗證。

- 檔位圖由上至下為 BMW、Ford GT、McLaren。左欄為 255，右欄為 11。[檔位畫面](gears.webp)
- 啟動器圖由上至下依序為 AP1／R34、停流關閉動效後的 Simple／Advanced、Drift／VFD、FM4／Stack ST8100。[各款啟動器畫面](launcher.webp)
- 桌面設定頁採英文 Halfmoon 深色樣式，裁切同一個樣式選擇欄。上圖為 1280 × 720 的正常掃描，下圖為 320 × 720 的靜態備援。[兩種選單畫面](menu.png)

## 整合版 Stack 選單複驗

2026-12-01 以 Windows Chromium 擷取，來源為合併 #750 後的 `17bce006`。建置時該整合尚在暫存區，因此頁首顯示整合前的 HEAD。使用實際 production frontend 與三份語系字典，模擬 HUD manifest 有回傳原始樣式 ID，及清單為空而走靜態備援兩種情境。

依 [Stack 設定頁擷取入口](../palette-20261127-stack-st8100-a11y/capture.mjs) 開啟 HUD 主儀表分頁，從 Simple 選取 Stack ST8100 Inspired，確認設定面板出現。兩種清單來源分別在 Halfmoon、Swiss、Rhine 日夜模式執行，涵蓋三語與 320px 窄幅。12 組皆通過選取、設定面板、頁面錯誤與水平溢位檢查。[檢查清單與圖片索引](stack-select-integration/manifest.json)
