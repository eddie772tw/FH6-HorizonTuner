# 輪胎滑移雷達視覺審查

[前後對照 PNG](comparison.png) · [門檻、缺值與灰階驗收 PDF](visual-review.pdf) · [正式遙測頁與輪胎詳情截圖](screens/)

2026-11-29 擷取。對照圖左側為以 `2e4e0f41` 為基底的第一輪非線性原型，當時以兩軸長度判定越界。右側與整頁截圖為 `9df8018f` 加本 PR 的實作。圖中的模擬封包刻意令兩軸長度與合成滑移不一致，方便核對顯示使用的訊號。

## 重現

在即時遙測頁開啟輪胎圖表，向遙測 WebSocket 送入下列單幀資料。輪位順序為左前、右前、左後、右後。在輪胎卡點選展開可檢查詳情的標準化滑移讀值。

```json
{"IsRaceOn":1,"CarOrdinal":1,"EngineMaxRpm":8000,"CurrentEngineRpm":4800,"TireTemp":[180,182,178,178],"TireSlipAngle":[-0.55,0.8,0.6,0.8],"TireSlipRatio":[-0.55,0.8,-0.8,-0.6],"TireCombinedSlip":[-1.08,0.92,1,2.6],"NormalizedSuspensionTravel":[0.25,0.25,0.25,0.25]}
```

| 圖組 | 擷取與檢查條件 |
| --- | --- |
| 前後對照與 PDF | Linux Chromium，1024 × 800，DPR 2，HUD scale 1，中性深色背景。裁切實際左前輪 React 卡與 HUD renderer，再排成對照表。桌面卡 260 × 124，另檢查淺色 232 × 100 與灰階 HUD。PDF 列出每組輸入及結果。 |
| 正式頁面 | Windows 功能目標的 production build 在 Linux Chromium 執行。模擬設定 API 及 WebSocket，載入實際語系檔。1280 × 720、DPR 1、reduced motion，涵蓋 Halfmoon、Swiss、Rhine 日夜模式及英、繁中、日文；另附 320 × 800 繁中窄版與展開的輪胎詳情。 |
| 其他核心 | Modern、Elegant、Swiss Editorial、Swiss Contrast 也載入相同遙測並檢查數值；Modern 另以 1600 × 720 檢查。各組頁面皆無 JavaScript 例外或文件橫向溢出。 |

整頁圖保留正式導覽與面板。瀏覽器模擬驗收涵蓋渲染與讀值，實際遊戲駕駛判讀及原生視窗疊加仍待實機確認。

## 與遙測本地化整合後的複驗

2026-12-01 以 Windows Chromium 擷取，來源為合併 #748 後的 `7ac46698`。建置時該整合尚在暫存區，因此畫面頁首顯示整合前的 HEAD。透過 #748 的遙測頁擷取入口，將 WebSocket 輸入換成上方的四輪滑移數值，並捲到合成滑移讀值。使用實際 production frontend、三份語系字典、模擬 API 與封包。

[八組畫面與檢查清單](localized-integration/manifest.json)涵蓋 Halfmoon、Swiss、Rhine 的日夜模式、繁中／英／日及 320px 窄幅。每組都核對合成滑移 1.08、本地化的滑移角與滑移率提示，未出現水平溢位與頁面錯誤。遊戲駕駛與原生視窗疊加仍待驗證。
