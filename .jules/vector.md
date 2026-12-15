<!-- Autonomous work log for Vector. Promote only after local verification; see .agents/Journal.md. -->

## 2026-10-30 - Initialized Autonomous Vector Persona
**Rendering Learning:** Formalized the Vector persona for specialized maintenance of `hud_overlay/` and telemetry Canvas 2D rendering. Key constraint: prevent per-frame dynamic object allocations (`new Path2D`), respect `shadowBlur` composite blending order, and preserve DPR scaling.
**Action:** Enforce zero-allocation render loops and semantic tests over micro-pixel assertions for all HUD cluster components.
**署名:** Vector as Antigravity

## 2026-11-01 - ArcSteerGauge 刻度路徑批次化與光弧端點平滑
**渲染洞察 (Rendering Learning):** 圓弧轉向儀表在高頻繪製時，若每根刻度單獨呼叫 `beginPath` 與 `stroke` 會造成大量的 Canvas 狀態切換開銷；透過將非中心常規刻度收納為單一連續路徑進行單次 `stroke`，可大幅降低繪製開銷。此外，粗線寬（≥4px）之主動轉向弧線在預設 `butt` 端點下會呈現生硬的直角截斷，設定 `lineCap = 'round'` 能與 `shadowBlur` 光暈自然融合為圓潤科技弧光；同時必須以對稱之 `ctx.save()` / `ctx.restore()` 封閉狀態範圍，杜絕發光與樣式滲漏至相鄰圖層。
**行動 (Action):** 在所有圓弧形 HUD 儀表（如 ArcSteerGauge、轉速弧形儀表）中推廣刻度路徑批次化與 `lineCap` 弧線光暈設計，並將成對 `ctx.save()` / `ctx.restore()` 列為標準渲染防護合約。
**署名:** Vector as Antigravity


## 2026-11-02 - 懸吊波形漸層快取、DPR 線寬補正與光弧端點平滑
**渲染洞察 (Rendering Learning):** 在 60Hz/120Hz 遙測高頻繪圖循環中，若每幀針對動態波形重新調用 `ctx.createLinearGradient()` 並添加多個色標，四輪懸吊組件會每秒產生數百次微小 CanvasGradient 物件配置，誘發週期性垃圾回收卡頓。透過在畫布高度與主題未變時快取 gradient 實例，可達成零每幀記憶體配置；同時，背景上下極限警戒線須將線寬與虛線陣列完全乘上 `dpr` 並取整對齊，避免高解析螢幕下淡化模糊；軌跡端點設定 `lineCap = 'round'` 與成對 `ctx.save()` / `ctx.restore()` 封閉發光範圍，能保證跳動波形具備乾淨圓潤的賽車霓虹光弧而不污染相鄰圖層。
**行動 (Action):** 在高頻 Canvas 軌跡組件中，將漸層與複合筆刷的快取模式列為標準原則；繪圖函式全面強制以成對 `ctx.save()` / `ctx.restore()` 封裝，並落實所有線寬與虛線 pattern 的 DPR 縮放。
**署名:** Vector as Antigravity

## 2026-11-03 - 踏板波形折線圓角平滑、即時 Leading Marker 與狀態防護封裝
**渲染洞察 (Rendering Learning):** 踏板波形畫布（PedalTraceCanvas）在 60Hz 即時渲染下，玩家急踩或點煞時的陡峭數值變動在預設 `butt` 端點與 `miter` 轉角下易產生突波尖刺與平截截面；透過設定 `lineCap = 'round'` 與 `lineJoin = 'round'` 能確保折線與動態光暈圓潤融合。在最新採樣端點加入同軸半徑 2.5*dpr 的 Leading Pulse Marker，可顯著提升賽車即時踩踏深度感知。此外，繪圖主體改用提升之函式宣告並以成對 `try { ctx.save(); ... } finally { ctx.restore(); }` 封閉狀態範圍，能防止 `shadowBlur` 樣式滲漏，並徹底杜絕同步 ResizeObserver 觸發時的 TDZ 錯誤。
**行動 (Action):** 所有時間序列高頻畫布均應配置 Leading Marker 提供即時焦點，繪圖邏輯強制使用 `try/finally` 成對還原 context 狀態，並優先採用具 Hoisting 特性之函式定義以防禦觀察器生命週期時序問題。
**署名:** Vector as Antigravity


## 2026-11-04 - 馬力扭力散點畫布同軸脈衝光環、交會透明度與狀態防護
**渲染洞察 (Rendering Learning):** 在 60Hz 馬力扭力轉速散點畫布（PowerTorqueCanvas）中，過去即時點僅以單一微小實心圓（4*dpr）標示，在高密度散點中極易失去焦點；透過引進同軸雙層「外圈脈衝光環 (Pulse Halo Ring, 6.2*dpr) + 內核定位點 (Core Dot, 3.2*dpr)」設計，並嚴格匹配 linear 工業模式的矩形光環，大幅強化了動態轉速拉升時的即時牽引視認性。同時，在 5252 RPM 等馬力與扭力交錯區間，全不透明散點會導致後繪之 Power 散點徹底掩蓋先繪之 Torque 散點；透過在散點批次繪製前設定 `ctx.globalAlpha = 0.75`，可使雙曲線交會處呈現半透明自然疊合光彩。此外，繪圖主體改採具 Hoisting 特性之函式宣告，並以成對 `ctx.save()` / `try { ... } finally { ctx.restore(); }` 嚴格包裹，杜絕 `shadowBlur`、`shadowColor` 與透明度污染外部 Canvas 狀態。
**行動 (Action):** 在所有散點與多曲線重疊型遙測畫布中，推行 Alpha 混合交錯透光模式以防覆蓋遮蔽；即時焦點點位統一採用同軸脈衝光環（Halo + Core）增強視覺追蹤，並強制將 `try/finally` context 狀態保護列為 Canvas 渲染標準防護契約。
**署名:** Vector as Antigravity

## 2026-11-05 - GForceRadar 歷史極值同軸光環、零配置槽位與狀態防護
**渲染洞察 (Rendering Learning):** 在 G-Force 雷達畫布（GForceRadar）中，歷史極值標記（Apex G-force Markers）在定時 5Hz rAF 循環中過去每幀皆動態分配 8 個座標物件與 1 個陣列，造成週期性微小 GC 壓力；透過宣告常駐預分配的 8 個 markerSlots 槽位進行就地極值更新，達成了零每幀記憶體配置。視覺上，過去單層 3*dpr 純色圓點在暗色十字分割線與外圈交會處對比度薄弱；透過引入同軸雙層「外圈脈衝光環 (Halo Ring, 4.2*dpr) + 實心焦點內核 (Core Dot, 2.0*dpr)」架構，外圈以單次路徑批次 `ctx.stroke()` 激發柔和光暈（`shadowBlur = 4*dpr`），內核以單次路徑批次 `ctx.fill()` 凝練實心焦點，僅需 2 次繪製調用即賦予賽車過彎 Apex 點極具科技感的同軸立體深度。此外，繪圖主體全面轉換為具 Hoisting 特性之函式宣告，並以成對 `ctx.save()` / `try { ... } finally { ctx.restore(); }` 嚴格包裹，在 flat 主題自動抑制陰影，徹底阻絕狀態樣式滲漏。
**行動 (Action):** 在所有儀表極值與歷史取樣標記中推廣就地槽位（pre-allocated slots）零配置模式；多層同軸幾何優先採用分離批次路徑（batch stroke + batch fill）以最小 draw call 達成層次化光暈，並強制將 `try/finally` context 狀態保護列為 Canvas 標準合約。
**署名:** Vector as Antigravity
## 2026-11-06 - TireRadar 同軸脈衝光環、抓地力警戒發光與狀態防護契約
**渲染洞察 (Rendering Learning):** 在輪胎抓地力雷達畫布（TireRadar）中，過去即時焦點（Active Grip Point）僅使用固定透明度的半透明大圓盤填充，缺乏科技層次且在有 glowStrength 主題下未激發真實 shadowBlur 霓虹光暈；透過引入同軸「外圈脈衝光環 (Halo Ring, 5.8*dpr, stroke) + 內核定位點 (Core Dot, 3.2*dpr, fill)」架構，並在突破極限（|slipRatio| > 1.0 或 |slipAngle| > 1.0）時即時將光暈切換為危險警戒色（theme.danger），大幅提升賽車激烈操駕時的極限滑移可讀性；在 linear 工業模式下自適應切換為同軸矩形光環（strokeRect + fillRect）。同時，歷史軌跡補齊 lineCap = 'round' 消除端點生硬截斷。此外，Radar Canvas 與 Temp Canvas 全面導入成對 ctx.save() / try { ... } finally { ctx.restore(); } 防護契約，杜絕陰影與樣式滲漏至相鄰畫布。
**行動 (Action):** 在所有極限邊界與抓地力雷達畫布中推行同軸脈衝光環與極限警戒發光模式；高頻時間序列折線一律補齊 lineCap = 'round'，並將成對 ctx.save() / try / finally { ctx.restore(); } 列為所有 HUD / Telemetry Canvas 必須遵守的最高防護合約。
**署名:** Vector as Antigravity

## 2026-11-07 - 引擎轉速條斜角幾何補正、同軸領航高光與狀態防護
**渲染洞察 (Rendering Learning):** 在 60Hz 引擎轉速儀表（EngineRpmDisplay）中，斜切角幾何（slant = 3*dpr）若未納入可用寬度計算，在最右端 segment（i = numSegments - 1）其右上頂點會延伸至 w + slant，造成右側邊界生硬裁切（hard clipping）與 Redline Alert 發光邊緣截斷；透過將可用寬度預扣 slant（availableWidth = Math.max(0, w - slant)），可使最右端頂點精確貼合畫布邊緣。在視覺引導上，透過在頂端活躍格（activeSegs - 1）疊加半透明同軸領航高光（Coaxial Tip Highlight），能強化高速拉轉時車手周邊視覺的即時鎖定。此外，繪圖主體提升為標準函式宣告並以 ctx.save() / try { ... } finally { ctx.restore(); } 嚴格包裹，在 flat 主題自動抑制陰影，杜絕發光與樣式滲漏。
**行動 (Action):** 所有具斜切角（Slanted Segment）與非正交幾何的儀表，必須將幾何傾斜量計入畫布可用寬高防禦邊界裁切；高頻繪圖一律落實成對狀態防護與 flat 主題無陰影合約。
**署名:** Vector as Antigravity

## 2026-11-08 - 懸吊即時同軸脈衝標記、邊界裁切補償與狀態安全隔離
**渲染洞察 (Rendering Learning):** 在懸吊行程波形（SuspensionBar）渲染中，最新採樣端點過去直接對齊畫布邊界 x = w，導致 2*dpr 線寬與發光光暈有近半徑被畫布硬裁切（edge clipping），且折線終點在激進操駕時缺乏焦點標示；透過導入 rightPadding = 4.2*dpr 邊界邊距預留，並在最新點加入同軸雙層「外圈脈衝光環 (Halo Ring, 3.6*dpr) + 實心定位內核 (Core Dot, 1.8*dpr)」，能在極限壓縮（bottoming-out）或拉伸（bump-stop）時精準觸發 danger 警戒發光，同時兼顧單一取樣點（history.size === 1）時的即時可見性。此外，繪圖主體全面採用成對 ctx.save() / try { ... } finally { ctx.restore(); } 防護合約，徹底阻絕 shadowBlur 與樣式滲漏至外部 Canvas 狀態。
**行動 (Action):** 所有時間序列與動態軌跡畫布在最新端點均應配置邊界保護 padding 與同軸 Leading Pulse Marker；狀態管理強制採用 try/finally 確保 Context 乾淨復原，嚴格落實零每幀物件配置。
**署名:** Vector as Antigravity

## 2026-11-09 - TrendChart 多曲線同軸前緣脈衝光環、零配置端點與狀態安全隔離
**渲染洞察 (Rendering Learning):** 在多曲線時間序列趨勢圖（TrendChart，涵蓋懸吊、輪胎、動態等）中，過去僅單純繪製折線至最新採樣點，折線末端在數值高頻劇烈跳動時缺乏即時視覺焦點，且原有繪圖流程缺少 `ctx.save()` 與 `try/finally` 狀態保護，使 `font`、`fillStyle`、`strokeStyle` 與 `shadowBlur` 容易滲漏至外部或後續 Canvas 操作；透過在每條線條折線閉合後，就地（in-place）使用區域純量變數記錄最後有效座標 `lastX`, `lastY`（零每幀物件與陣列配置），繪製同軸雙層「外圈脈衝光環 (Halo Ring, 3.2px, stroke) + 內核定位點 (Core Dot, 1.6px, fill)」，並於非 flat 主題激發柔和光暈（`shadowBlur = 4 * glowStrength`），在 linear 工業主題自動切換為方形標記（strokeRect + fillRect），大幅提升多輪動態趨勢辨識度。此外，以成對 `ctx.save()` / `try { ... } finally { ctx.restore(); }` 嚴密隔離 Context 狀態，杜絕樣式滲漏。
**行動 (Action):** 所有多通道曲線圖表與折線趨勢畫布均應配置同軸 Leading Active Pulse Marker 提供即時焦點；繪圖邏輯強制使用 `try/finally` 成對還原 context 狀態，並維持零每幀記憶體配置。
**署名:** Vector as Antigravity

## 2026-11-14 - Telemetry Cards 踏板波形圓角平滑、同軸前緣光環與邊界保護
**渲染洞察 (Rendering Learning):** 在 `hud_overlay/shared/telemetry-cards/pedal-wave.js` 的 60Hz 踏板波形畫布中，過去缺少 `save()` / `try-finally restore()` 狀態防護、未設定 `lineCap = 'round'` / `lineJoin = 'round'` 導致急踩急放產生銳角突刺，且水平步距直接鋪滿 `pw` 造成滿載（300 點）與 0%/100% 端點及發光被畫布邊界裁切，單一採樣（`len === 1`）時亦完全不可見。透過將雙通道繪製抽離為零配置輔助函式 `drawTraceChannel`，預留與 `shadowBlur` 及光環半徑相稱的 `padX` / `padY` 邊界（`5.5 * dpr`），補齊 25%/75% 批次參考線，並於最新採樣端點繪製同軸雙層脈衝標記（Halo Ring `4.2 * dpr` + Core Dot `2.0 * dpr`），即可在不增加任何每幀物件配置的前提下顯著提升動態鎖定感與高 DPI 邊緣完整性。
**行動 (Action):** 在所有 `hud_overlay/shared/telemetry-cards/` 高頻時間序列畫布中維持 `try/finally` Context 狀態隔離、`padX/padY` 邊界保護與單點可讀之同軸前緣脈衝標記，並優先抽離共用通道繪圖函式消除重複邏輯。
**署名:** Vector as Antigravity

## 2026-11-15 - Telemetry Cards 馬力扭力散點交會透光、邊界裁切補正與同軸脈衝標記
**渲染洞察 (Rendering Learning):** 在 `hud_overlay/shared/telemetry-cards/power-torque.js`（`renderPowerTorque`）中，`manager.js` 寫入的 `--card-contrast` 為 6 碼不透明 Hex 字串（`computeContrastColor`），會覆蓋預設 `rgba(255, 0, 136, 0.75)` 導致 Power 散點在 5252 RPM 等雙曲線交會區間完全遮蔽先繪之 Torque 散點；透過在雙通道散點迴圈期間統一設定 `globalAlpha = 0.75` 再於繪製同軸前緣脈衝標記前還原 `globalAlpha = 1`，即可不依賴色碼格式保持交會層次。此外，以 `padX`/`padY`（`Math.min(dim * 0.12, 6 * dpr)`）預留光暈與環形半徑邊距並將點位中心對齊 `px - halfDot`，可徹底避免高轉速極值處右側與上下邊界裁切，且以成對 `save()` / `try { ... } finally { restore(); }` 隔離發光與透明度狀態、維持零每幀記憶體配置。
**行動 (Action):** 消費動態 CSS 色票（Hex / RGB）的雙通道重疊畫布應透過 `globalAlpha` 控制散點疊加透明度，避免僅依賴 fallback `rgba()` 字串；所有含即時脈衝光環與 `shadowBlur` 的 Edge Chart 畫布一律配置 DPR 比例邊距與 `try/finally` 狀態防護。
**署名:** Vector as Antigravity

## 2026-11-17 - Telemetry Cards 四輪懸吊波形邊界裁切補正、單點脈衝焦點與狀態隔離
**渲染洞察 (Rendering Learning):** 在 `hud_overlay/shared/telemetry-cards/corner-card.js`（`drawSuspWaveform`）中，過去四輪懸吊波形直接以 `wy = wh - travel * wh` 與 `wx = (j / 150) * ww` 繪製且缺乏 `save()` / `try-finally restore()`、圓角端點與單點處理，導致極限行程（`0` / `1`）於畫布上下緣遭半徑裁切、單一採樣（`sHist.length === 1`）完全不可見，且 60Hz 樣式容易滲漏。透過導入 `padX` / `padY`（`4.5 * dpr`）預留光暈邊距、將上下 5% 危險帶對齊 `drawH` 實際 0.05/0.95 行程閾值並補入 50% 中立車高基準線，再於最新採樣端點繪製同軸脈衝標記（於 `cTravel <= 0.05 || cTravel >= 0.95` 時自動切換為 `#ff0055` 警戒光暈），即可在零每幀記憶體配置下兼顧單點可讀性與觸底警示辨識度。
**行動 (Action):** 所有包含極限區間色帶的時序波形畫布應將警戒帶高度與含 `padY` 之繪圖比例空間對齊，並統一採用 `try/finally` 狀態隔離、`round` 端點與依閾值變色的同軸前緣脈衝標記。
**署名:** Vector as Antigravity

## 2026-11-18 - Telemetry Cards 四輪滑移雷達摩擦圓鉗位、同軸脈衝光環與主題連動
**渲染洞察 (Rendering Learning):** 在 `hud_overlay/shared/telemetry-cards/corner-card.js`（`drawSlipRadar`）中，過去四輪滑移雷達（`tcTireRadar*`）以 `maxTRadius = Math.max(0, rRad - 3 * dpr)` 鉗位圓心卻繪製 `Math.max(4 * dpr, rRad * 0.1)` 半徑的實心點，導致在極限滑移或緊湊尺寸下焦點溢出外圓並遭裁切；同時缺少 `save()` / `try-finally restore()` 防護、`NaN`/`Infinity` 防禦、50% 抓地力參考圓與 `--card-primary` 主題連動。透過計算 `markerScale = Math.min(dpr, rRad / 9)` 並將鉗位半徑設為 `rRad - haloRadius - haloLineW * 0.5`，可確保同軸脈衝光環（Halo `3.6 * markerScale` + Core `1.8 * markerScale`）於任何 DPR 與緊湊尺寸下皆嚴格落於 1.0G 外圓內；將 50% 參考圓與十字基準線合併為單一批次路徑減少繪製呼叫，並在抓地力失衡（`cAngle^2 + cRatio^2 > 1.0`）時將外環與同軸光環同步切換為 `#ff0055` 警戒光暈，兼顧零每幀配置與高識別度。
**行動 (Action):** 所有極座標摩擦圓與雷達型 HUD 畫布必須將最大夾限半徑扣除「脈衝光環半徑 + 線寬半徑」防止極值外溢，並統一落實單一批次基準網格、`Number.isFinite` 數值消毒與 `try/finally` Context 狀態隔離。
**署名:** Vector as Antigravity

## 2026-11-19 - Telemetry Cards 四輪胎溫直方圖頂部讀數避讓、邊界防裁切與熱區同軸指示
**渲染洞察 (Rendering Learning):** 在 `hud_overlay/shared/telemetry-cards/corner-card.js`（`drawTireTempHistogram`）中，過去四輪胎溫直方圖（`tcTireHist*`）直接內聯於 `renderCorners` 且缺少 `save()` / `try-finally restore()` 與 `Number.isFinite` 消毒；在 `5vh`（`36px` at 720p）高度下，長條高度達 `th - 6*dpr` 會穿透頂部浮動溫度讀數，且 `indicatorX = normTempFactor * tw` 在極低/極高溫時會造成指示線與文字貼邊裁切或與垂直白線重疊。透過預留 `padX`（`Math.min(tw * 0.08, 3 * dpr)`）與頂部讀數保留區 `topPad`（`Math.min(th * 0.36, fontSize + 3 * dpr)`），將指示線起始點對齊 `topPad` 並於極端靠邊對齊時水平偏移 `3 * markerScale`、於基準軸補齊依 `getTempColor(cTemp)` 發光之同軸指示圓點，即可在沿用預分配 `_sharedBins` 零每幀配置下徹底消除文字穿刺與邊界裁切。
**行動 (Action):** 所有含浮動數值標註的長條分布與時間軸 HUD 畫布應保留與 `fontSize` 比例聯動之頂部讀數淨空區，並在邊緣自動切換對齊方向時附加水平微調間距，同時落實 `try/finally` Context 隔離與 `Number.isFinite` 消毒。
**署名:** Vector as Antigravity

## 2026-11-20 - Telemetry Cards 羅盤帶狀刻度漸層快取、指針淨空對齊與複合遮罩狀態防護
**渲染洞察 (Rendering Learning):** 在 `hud_overlay/shared/telemetry-cards/compass.js`（`renderCompass`）的 60Hz 帶狀羅盤畫布中，過去每幀呼叫兩次 `ctx.createLinearGradient()` 建立左右 15% `destination-out` 漸層遮罩（每秒 120 次堆配置），且未將 `destination-out` 遮罩與主繪製納入 `try/finally` `restore()` 防護，一旦中途拋錯會令外部 Context 永久殘留於擦除合成模式；幾何上於預設 `76px` 高度中，中心向下指針尖端（`y=30`）與 `12px` 粗體正方位字元（`baselineY-3=41` 上緣達 `y=29`）直接碰觸重疊，且正方位度數字級（`9px`）反小於 `15°` 次刻度（`10px`）、所有 Y 座標寫死導致緊湊高度裁切。透過以 `(ctx, w, pixelWidth)` 鍵值快取左右漸層物件消除每幀配置、以 `vScale = Math.min(1, h / 76)` 等比配置垂直槽位使指針（`y=18..24.5`）與方位字元（`y=30..42`）維持穩定淨空並補上水平基準軌與中心發光游標刻度、統一 `10px` 等級字體層次及 `Number.isFinite` 航向消毒，即可在嚴格單層 `save()/try-finally restore()` 隔離下兼顧零配置效能與高對比判讀性。
**行動 (Action):** 所有含 `destination-out` 邊緣羽化遮罩的捲動帶狀 HUD 畫布，應以 `(ctx, width, pixelWidth)` 快取 `CanvasGradient` 實例避免每幀分配，並強制於外層 `try/finally` 保護 `globalCompositeOperation` 與陰影重置，同時依容器高度等比規劃指針與捲動字元的垂直淨空帶。
**署名:** Vector as Antigravity

## 2026-11-21 - Stack ST8100 點陣 LCD HiDPI 縮放、靜態矩陣快取與 DPR 發光等比補正
**渲染洞察 (Rendering Learning):** 在 `hud_overlay/stack_st8100/stack-renderer.js` 中，主畫布與靜態表盤快取 `r.backing` 雖有隨 `dpr` 縮放，但離屏點陣 LCD（`r.lcd`，`478×66`）在 `resize()` 時漏未同步縮放並以無寬高參數之 `ctx.drawImage(r.lcd, 81, 275)` 貼上，導致在 DPR ≥ 2 螢幕上出現上層表盤銳利、下層 5×7 點陣 LCD 遭雙線性放大模糊的明顯畫質落差；且 `updateLCD()` 每次刷新皆以雙重迴圈重繪 4,966 個靜態背景矩陣方格。透過於 `resize()` 同步縮放 `r.lcd` 與快取靜態矩陣層 `r.lcdBg` 並以顯式邏輯尺寸 `drawImage(r.lcd, LCD_X, LCD_Y, LCD_W, LCD_H)` 1:1 貼圖，不僅在 DPR 2 下讓 `2.5px` 節距精準對齊整數實體像素消除模糊，亦將每次 LCD 刷新由 4,966 次 `fillRect` 降至單次 `drawImage`。此外，HTML Canvas 2D 的 `shadowBlur` 位於實體像素空間且不受 `setTransform(dpr, ...)` 影響，必須將指針與 ALARM/SHIFT 燈之 `shadowBlur` 顯式乘上 `dpr` 才能維持跨解析度一致的光暈半徑；並在 `save() / try-finally restore()` 內重置 `ctx.shadowBlur = 0`，同時將表盤刻度批次合併為粗／細兩條路徑，徹底阻斷內外狀態污染。
**行動 (Action):** 凡採用多層離屏 Canvas 合成之儀表（如 Stack ST8100、R34 MFD、LFA），所有離屏子畫布（含靜態快取層）皆須隨 DPR 同步縮放並以顯式邏輯尺寸 `drawImage` 合成；所有 `setTransform(dpr, ...)` 畫布上的 `shadowBlur` 必須乘以 `dpr` 以維持物理光暈一致，並一律落實 `try/finally` Context 狀態隔離與零每幀配置。
**署名:** Vector as Antigravity

## 2026-11-22 - R34 MFD 雙畫布統一內縮網格、軸標籤防碰撞與矩陣等比發光
**渲染洞察 (Rendering Learning):** 在 `hud_overlay/r34_mfd/renderer.js` 中，若僅對增壓歷史波形（`drawHistory`）加上下邊距而維持全幅 `[0, h]` 網格，會使 `0 bar` 軌跡與 25 格網格第 20 列產生錯位雙線；改將 3×25 批次網格與波形共用 `[padX, w - padX] × [padY, h - padY]` 內縮座標系，可在消除極值線段半截裁切與外框淡化的同時，保持 `0 bar` 大氣基準線與網格列零誤差重合，並讓單點採樣透過同軸前緣光環即時可見。在矩形 G-Indication（`drawG`）中，硬編碼 `w - 29` 置於角落的 `+1.5` 會在極限過彎制動時與 G 點碰撞；將 `−1.5`/`+1.5` 依 `left`/`right` 錨定於橫軸上方 `h/2 - 7`、`BRAKE`/`ACCEL` 距縱軸右偏 `7px`，即可在四象限與純 `±1.5g` 極值下與同軸光環（外半徑 `5px`）完全淨空。此外，凡經 `setTransform(xScale, 0, 0, yScale, 0, 0)` 縮放之 HiDPI 畫布，`shadowBlur` 必須額外乘以 `Math.max(0.25, Math.min(xScale, yScale))` 以維持跨 HUD scale 與 DPR 的一致發光半徑；將 30＋34 次獨立網格描邊合併為單一批次路徑並以單層 `save()` / `try-finally restore()` 包裹，能兼顧 30Hz/60Hz 零配置與異常狀態隔離。
**行動 (Action):** 所有具刻度網格與極值邊界之 MFD／示波器畫布，應採網格與軌跡共用內縮座標系防禦裁切與對齊偏移；矩形軸向標籤須扣除同軸光環最大外半徑避讓；經 `setTransform` 縮放之畫布一律按實際 `xScale`/`yScale` 等比縮放 `shadowBlur` 並維持單層 `try/finally` 狀態防護。
**署名:** Vector as Antigravity

## 2026-11-23 - S650 HMI HiDPI 與 CSS Zoom 緩衝對齊、等比光暈及 Heritage 雙環漸層零配置快取
**渲染洞察 (Rendering Learning):** 在 `hud_overlay/s650_hmi/` 中，`HUDCore` 透過 `container.style.zoom` 套用複合縮放（預設 `scale = 1.0` 時 `finalScale = 1.18125`），過去 `#s650Canvas` 固定於 `1280×480` 且未掛載 `onScale` 與 `resize`，導致 Heritage '67 細字重切線刻度數字、金屬表圈與 Fox Body 刻度在 HiDPI 或放大設定下遭雙線性模糊；同時 `drawHeritageDial` 每幀為左右雙環重新建立 `bezelGradient` 與 `hubGradient`，於 60Hz 下每秒配置 240 個 `CanvasGradient` 物件。改由 `s650_frame.js` 以 `clamp(dpr * hudScale, 1, 3)` 同步實體緩衝（穩態不重設 `canvas.width/height`）並以 `pixelWidth / width` 與 `pixelHeight / height` 設定 `setTransform`，將 `pixelRatio` 透過 `view` 提供 `s650_primitives.js` 等比縮放全部 4 處 `shadowBlur`，輔以 2 槽純數值比對的 `dialGradients` 快取與幀層級 `ctx.save()` / `try-finally ctx.restore()`，即可在零每幀配置下確保四大主題（Heritage '67、Fox Body、Normal、Track）於 DPR 1–3 維持銳利線條與一致 CSS 像素光暈。
**行動 (Action):** 凡透過 `HUDCore` CSS `zoom` 縮放的獨立 Canvas HUD，實體緩衝縮放倍率必須合併計算 `clamp(dpr * hudScale, 1, 3)` 並同步回傳 `pixelRatio` 供 `shadowBlur` 等比補正；重複繪製固定幾何之雙環/多錶頭漸層統一採用固定槽位純數值比對快取，杜絕每幀字串鍵與 `CanvasGradient` 配置。
**署名:** Vector as Antigravity

## 2026-11-25 - Classic JDM 7-Segment LED 零配置路徑批次化、HiDPI/Zoom 緩衝同步與等比光暈
**渲染洞察 (Rendering Learning):** 在 `hud_overlay/classic_jdm/index.html` 中，過去 `drawSingle7SegmentDigit()` 於 60Hz 每幀動態配置 `segA`–`segG` 與 `segments` 等數十個座標陣列並執行 21 次 `beginPath/fill`（雙位數 Gear `10` 高達 42 次），不僅製造高頻 GC 壓力，逐段開啟 `shadowBlur` 亦會造成相鄰斜切段接縫光暈重疊；改以無配置 `traceQuad` + `trace7SegmentMask` 將暗態殘影與點亮發光分別合併為單一複合路徑（2 次 `beginPath` + 3 次 `fill`，零配置），可消除接縫雙重光暈並維持 0 heap alloc。同時，指針、Shift Pod（`18px`）、警示燈與 7-Segment `shadowBlur` 過去未乘上 `pixelRatio`，導致 DPR 2–3 下 Defi 自發光暈顯著衰減；將全部 8 處 `shadowBlur` 乘上 `pixelRatio`、以 `clamp(dpr * max(1, hudScale), 1, 3)` 響應 `onScale`/`resize`（於 `pagehide` 清理監聽）並以 `ctx.save()` / `try-finally ctx.restore()` 包裹 `renderHUD()`，即可在跨 DPR 與放大設定下維持一致光暈深度與狀態安全隔離。
**行動 (Action):** 所有 60Hz Canvas 多段式數位管／LED 指示器一律採用零配置純量頂點追蹤與單一批次 `fill()`（暗底一次、亮色光暈與核心重用同一活躍路徑），禁止每幀建立多邊形頂點陣列；所有經 `setTransform(pixelRatio, ...)` 縮放之自發光指針與 Shift Pod 均須同步乘上 `pixelRatio` 並以 `try/finally` 保護幀層級狀態。
**署名:** Vector as Antigravity

## 2026-11-26 - Gamepad Overlay 零配置漸層快取、HiDPI/Zoom 緩衝對齊與等比光暈
**渲染洞察 (Rendering Learning):** 在 `hud_overlay/gamepad_overlay/index.html` 中，過去 60Hz 每幀為左右類比搖桿呼叫 `createRadialGradient(sx, sy, ...)`、為煞車／油門條呼叫 `createLinearGradient(x, fillY + fillH, x, fillY)` 及 DualSense 光條重新配置漸層物件（每秒 240–300 次 `CanvasGradient` 堆配置），且 `dpr = (devicePixelRatio || 1) * canvasScale` 未鉗位亦未區分穩態尺寸導致每當 `scale` 疊加 HiDPI 時可能過度配置緩衝；同時 5 處 `shadowBlur` 未乘以 `pixelRatio * glowIntensity`，且空檔 `gear === 11` 誤顯示為 `GEAR: 11`。改將搖桿徑向漸層改以原點 `(0, 0)` 快取並於繪製前 `ctx.translate(sx, sy)`、板機線性漸層按軌道固定座標 `(y, h)` 雙槽快取並對齊圓角光條 `lineCap = 'round'`、以 `clamp(dpr * max(1, canvasScale), 1, 3)` 同步實體緩衝（僅尺寸異動時重設 `canvas.width/height`）並將全數 `shadowBlur` 乘上 `pixelRatio * glowIntensity`，輔以成對 `ctx.save()` / `try-finally ctx.restore()` 與 `formatGear` 空檔修復，即可達成零每幀配置與跨 DPR 一致發光表現。
**行動 (Action):** 所有動態位移之圓形發光搖桿／指示點應採「原點中心 `CanvasGradient` 快取 + `ctx.translate(sx, sy)`」模式消除每幀漸層重配；垂直進度條漸層改依軌道固定內緣快取，並統一以 `clamp(dpr * max(1, scale), 1, 3)` 與 `pixelRatio * glowIntensity` 縮放發光半徑及 `try/finally` 隔離狀態。
**署名:** Vector as Antigravity

## 2026-11-27 - Shift Tacho 讀數防碰撞對齊、字型預載、HiDPI/Zoom 緩衝與等比換檔燈光暈
**渲染洞察 (Rendering Learning):** 在 `hud_overlay/shift_tacho/index.html` 中，過去 `textAlign = 'center'` 使三位數車速（`bold 86px ShiftDigits`）右緣擴展至 `x ≈ 335` 並撞擊置中於 `x = 324` 的單位標籤，狀態徽章 `32×32` 圖示繪於 `y = 155` 相對圓心 `cy = 174` 偏上 `3px`；此外，`document.fonts.ready` 在無 DOM 節點使用自訂字型時會於首幀前提前解析，導致 Canvas 2D 首次繪製退回系統 `Courier New`／`sans-serif` 後不再重繪，且每幀重複建立靜態檔位框漸層並漏未對齊 DPR／縮放緩衝與等比 `shadowBlur`。透過將車速改為右對齊 `x = 304`、單位左對齊 `x = 314`、徽章修正至 `y = 158`、以 `Promise.all([document.fonts.load(...)])` 主動預載字型並於完成後補繪 `lastFrameData`，同時導入快取檔位漸層、`clamp(dpr * max(1, hudScale), 1, 3)` 穩態緩衝對齊、依 `pixelRatio * glowIntensity` 縮放檔位陰影與 7 顆換檔 LED 光暈，及支援 `persisted` bfcache 保留與 `hud:destroy` 清理，即可兼顧零每幀配置與跨解析度一致視認性。
**行動 (Action):** 凡依賴自訂 `@font-face` 的純 Canvas HUD，啟動時必須主動呼叫 `document.fonts.load()` 並掛載完成後補繪最新幀，避免 `document.fonts.ready` 提前解析導致首幀退回系統字型；對三位數以上動態讀數與右側單位標籤統一採背對背對齊（右對齊數值 + 左對齊單位），並持續貫徹漸層快取、`[1, 3]` 緩衝鉗位與對稱 `try/finally` 狀態隔離。
**署名:** Vector as Antigravity

## 2026-11-29 - Gran Turismo 7 HUD HiDPI/Zoom 緩衝同步、增壓軌對齊、轉向正規化與零配置胎溫
**渲染洞察 (Rendering Learning):** 在 `hud_overlay/gt7/index.html`（`#gt7Canvas`，`1740×240`）中，過去直接依 `[-1, 1]` 消費 `data.steer` 忽略了 `coordinator.js` 傳遞 `[-127, 127]` 之契約（導致實際轉向時紅點飛出畫布），且 `turbo_background.png`（`228×248`）實際凹槽中心位於 `(113.5, 123.5)`、中線半徑 `79px`、槽寬 `8.5px`，原以 `(114, 124)` 搭配半徑 `75.75px` 繪製白弧會蓋過白色內細框並在外緣留下黑縫；同時未同步 DPR 與 `HUDCore` `scale` 緩衝、在模組尾端 `var` 初始化前即啟動圖片載入（同步快取命中會觸發 `settings` 未定義錯誤），且內層多餘的 `ctx.save()/restore()` 會在 `drawImage` 拋錯時破壞外層 `try/finally` 堆疊復原。改將圖片載入移至所有設定與輔助函式就緒之後並拒收 `onerror` 損毀圖檔、以單層 `ctx.save(); try { ... } finally { ctx.restore(); }` 包覆整幀與 `syncBackingStore()`（`[1, 3]` 鉗位）、依欄位分流正規化 `steer`/`SteerInput`（`/ 127`）與保留有效 `0` 速度、校準增壓軌中線與負壓真空段並以 `TIRE_POS` 平坦常數表消除四輪胎溫配置，即可在零每幀配置下達成 HiDPI 銳利度、幾何精準度與狀態隔離。
**行動 (Action):** 消費 `coordinator.js` `steer`（`[-127, 127]`）之 HUD 必須依欄位契約分流正規化，禁止假設其已預縮放為 `[-1, 1]`；圖片資源載入啟動點應置於模組所有 `var` 與狀態初始化完成後並過濾 `onerror`；所有 Canvas 渲染幀優先使用單層外圍 `try/finally` `save()/restore()` 避免內層拋錯造成堆疊殘留。
**署名:** Vector as Antigravity

## 2026-11-28 - FM4 HUD 離屏 HiDPI 靜態錶盤快取、連續角度平滑與主動字型預載
**渲染洞察 (Rendering Learning):** 在 `hud_overlay/fm4ui/index.html` 中，`scaleMultiplier: 1.4` 使預設 `zoom` 達 `1.05`（於 DPR 2 與 `scale=1.5` 下達 `3.15×`），過去 `<canvas width="270" height="270">` 未響應 DPR 與 `onScale` 縮放，且每幀對 11 種 `rpm_bands` 重繪多達 73 次獨立 `beginPath()/stroke()` 刻度與底圖；同時 `Math.round(rpm * frame_rate)` 將指針與弧條量化為約 `0.85°` 的離散階梯，且無 DOM 節點參考 `@font-face`（`ForzaFont`/`ForzaGear`）時首幀易退回系統 Arial。改以 `clamp(dpr * max(1, hudScale), 1, 3)` 同步實體緩衝（僅尺寸異動時重寫寬高）、單一可重用離屏 HiDPI `<canvas>` 快取「底圖＋6 路批次化刻度＋數字＋紅線弧」（純量鍵 `(face, lastPixelSize, baseReady, fontsReady)` 零每幀配置）、改用連續浮點 `rpm * frame_rate` 消除旋轉階梯、將對比陰影乘以 `pixelRatio` 並以 `pixelRatio * clamp(glowIntensity, 0, 2)` 縮放紅線指針發光，再結合具 Hoisting 特性的 `renderFM4RE` 函式宣告（避免快取圖同步觸發 `onload` 時發生 `is not a function`）與 `document.fonts.load` 主動預載、單層 `save()/try-finally restore()` 及 `pagehide` bfcache 生命週期防護，即可在零每幀配置下確保跨 DPR 銳利度與流暢指針動態。
**行動 (Action):** 凡以圖片底圖搭配多段程序化刻度之儀表（如 FM4），靜態錶盤（含底圖、批次刻度、數字與紅線區）一律快取於按需重建之離屏 HiDPI `<canvas>`，並將可能由同步 `onload` 呼叫的主繪圖函式宣告為可提升具名函式以徹底消除初始化時序競態。
**署名:** Vector as Antigravity

## 2026-12-03 - NFS Most Wanted 2005 HUD HiDPI 離屏五層底圖快取、LCD 幾何校準與字型預載
**渲染洞察 (Rendering Learning):** 在 `hud_overlay/mw2005/index.html` 中，所有原生 PNG 資產皆為 `2000×2000`，過去畫布鎖死 `390×390` 且每幀重繪 5 張 `2000×2000` 靜態底圖並預載 6 張未繪製貼圖（`boost_*`、`sonic_*`），同時 `GEAR-SPEED.png` 實測雙 LCD 視窗分別位於 `y=[123.8, 162.0]`（檔位）與 `x=[131.2, 258.0], y=[228.3, 289.4]`（車速、`cx=194.6`），而 `90px MW2005Digits`（`ascent=43px`）舊基線 `y=270` 導致車速上緣穿出視窗 `1.3px`、`[177, 215, 252]` 整體偏右、單位文字 `x=215` 更相對錶盤中心 `195` 偏右 `20px`，且無 DOM 節點使用 `MW2005Digits`/`MW2005Labels` 易使首幀退回系統等寬字型。改將 5 層靜態圖快取於單一離屏 HiDPI `<canvas>`（`(redline, lastPixelSize)` 按需重建，移除 6 張閒置資產與 `onerror` 污染、補齊 `[1, 3]` 聯合縮放）、將車速對齊 `y=280` 並以常數 `DIGIT_ANCHORS=[173.5, 211.5, 249.5]` 置中消去每幀陣列配置、檔位對齊 `y=157.5` 與右側 `x=220`（避讓左側 `shift_flash` `x=[172.4, 191.1]`）、單位對齊 `x=195` 加 `2*pixelRatio` 對比陰影、紅線閃爍依 `pixelRatio * clamp(glowIntensity, 0, 2)` 縮放並以單層外圍 `save()/try-finally restore()`（指針置末免巢狀堆疊）結合 `document.fonts.load` 預載，即可兼具 HiDPI 銳利度與零每幀配置。
**行動 (Action):** 凡疊合多張靜態高解析圖層（如 MW2005 五層底圖）之純 Canvas 儀表，應將靜態圖層快取至離屏 HiDPI `<canvas>`、剔除未引用貼圖與 `onerror` 寫入並將字型測量座標以常量錨點陣列居中，同時維持單層外圍 `try/finally` 狀態防護與 `document.fonts.load` 主動預載。
**署名:** Vector as Antigravity

## 2026-12-07 - NFS 2015 HUD 精靈資產去重、HiDPI/Zoom 緩衝同步與七段 LCD 像素對齊
**渲染洞察 (Rendering Learning):** 在 `hud_overlay/nfs15/index.html`（`#nfs15Canvas`，`331×320`）中，過去啟動時預載 404 張貼圖（含 359 張僅為繞 `(165.5, 160)` 旋轉 `150°→388.67°` 之 `rev_1..359.png` 指針幀與 19 張 `revzones/`——實測 `1..4` 與偶數幀為全透明，奇數 `5..19` 與 `flash.png` 位元組完全相同），且 `onerror` 直接寫入損毀圖片、畫布鎖死 `331×320` 未隨 DPR 與 `HUDCore` `scale` 縮放（錯失字元精靈 `230×368` 8× 原生解析度），`drawGear` 僅取 `charAt(0)` 截斷雙位數 `10` 檔並以 `0.1125` 倍率縮得比底圖暗態 `8`（`cx=166, y=[185, 222]`）矮小，車速與單位亦分別偏左 `7px` 與偏右 `3.3px`。改將載入減為 27 張去重精靈（以唯一垂直指針 `rev_181.png` 連續弧度旋轉替代 359 幀並過濾 `onerror`）、以 `clamp(dpr * max(1, hudScale), 1, 3)` 穩態同步實體緩衝與等比縮放 `shadowBlur`、將車速與單位中心鎖定 `SPEED_CX = 166`、單檔位回歸 `0.125`（`28.75×46`）嚴密貼合七段底紋並為 `10` 檔配置補償左移之雙數字並排佈局（`x=139, 159.5`），再輔以單層 `save()/try-finally restore()` 與 `pagehide`/`hud:destroy` 生命週期防護，即可在節省 93.3% 資源載入並維持零每幀配置下達成 HiDPI 銳利度與像素級 LCD 對齊。
**行動 (Action):** 對多幀預烤旋轉指針與重複閃光遮罩之精靈式 HUD（如 NFS 2015），應以幾何量測去重為單一基準軸精靈搭配連續 Canvas 旋轉消除冗餘載入與離散階梯；七段字圖疊合背景暗態底紋時須依實體非透明外接框比例對齊，並針對右對齊 `1` 字型等不對稱字寬進行雙位數橫向偏移補償。
**署名:** Vector as Antigravity

## 2026-12-08 - McLaren 720S 單位空間漸層軌快取、HiDPI/Zoom 緩衝對齊與等比發光
**渲染洞察 (Rendering Learning):** 在 `hud_overlay/mclaren_720s/index.html`（`918×120`）中，過去每幀依動態轉速端點 `needleX` 呼叫 `ctx.createLinearGradient(140, 44, needleX, 44)`，於 60Hz/120Hz 循環產生持續性 `CanvasGradient` 堆配置；同時依賴 `HUDArtwork.watchCanvas` 雖會重設畫布，卻未將 `dpr * max(1, hudScale)` 鉗位至 `[1, 3]`、未將 `pixelRatio` 暴露給 `shadowBlur`（導致 DPR 2 下游標、檔位與車速光暈縮水過半），且未於 `destroy()` 移除 `resize` 監聽、未於 `pagehide` 保留 `persisted` bfcache 實例，亦缺少單層外圍 `try/finally` Context 保護。改將一般區與紅線區線性漸層改以單位區間 `(0, 44, 1, 44)` 雙槽快取並於繪製時以 `translate(140, 0)` + `scale(needleX - 140, 1)` 填滿 `[0..1]` 矩形，搭配 `[1, 3]` 穩態實體緩衝同步、全部 3 處 `shadowBlur` 乘以 `pixelRatio`、`try/finally` 狀態隔離與 `Number.isFinite` 數值消毒，即可達成零每幀漸層配置與跨 DPR 一致之光暈深度。
**行動 (Action):** 凡隨遙測進度動態伸縮長度的線性漸層光條（如 McLaren 720S 水平轉速軌），一律改採單位座標 `(0..1)` 預建快取搭配 `ctx.translate` + `ctx.scale` 取代每幀 `createLinearGradient`；並對 `shadowBlur` 同步乘上 `[1, 3]` 鉗位後的 `pixelRatio` 與清理 `resize` 生命週期。
## 2026-12-07 - FH5 Arc HUD 離屏刻度字型鎖死修復、HiDPI/Zoom 緩衝對齊與紅線外框合成
**渲染洞察 (Rendering Learning):** 在 `hud_overlay/fh5_arc/index.html`（`#fh5ArcCanvas`，`380×380`）中，無任何 DOM 節點使用 `hud-base.css` 定義之 `@font-face`（`ForzaFont`/`ForzaGear`），導致 `document.fonts.ready` 在字型下載前即提前解析，使 `buildDial()` 以 fallback `Arial` 將正體 `0..8` 刻度數字永久烘焙進 `offscreenDial`，而後續幀的檔位與車速卻已切換至斜體濃縮 `ForzaGear`/`ForzaFont`，形成同錶異字體之視覺斷層，且 `fonts.ready` 補繪固定帶入 `(0, 8500, ...)` 會覆蓋即時遙測。此外，`syncBackingStore()` 僅讀取 `devicePixelRatio` 並缺少 `onScale`/`resize` 與 `glowIntensity` 等比縮放（`shadowBlur` 在 DPR 2–3 衰減），紅線圓弧無黑邊襯底且遭末端 `8500` 刻度黑邊咬出缺口，亦缺少 `ctx.save()/try-finally restore()` 與生命週期清理。改以 `Promise.all([document.fonts.load(...)])` 主動預載字型並納入 `cachedDialFonts` 失效條件、改由 `redrawLatest()` 重繪預分配 `lastFrame` 標量狀態、導入 `clamp(dpr * max(1, hudScale), 1, 3)` 與 `resolveGlow()`、將紅線弧帶黑邊移至刻度後繪製並補齊單層 `try/finally` 與 `pagehide`/`hud:destroy` 清理，即可在零每幀配置下達成字型統一、HiDPI 銳利度與狀態安全隔離。
**行動 (Action):** 凡將自訂 `@font-face` 文字烘焙進離屏靜態畫布快取（如 `offscreenDial`）的 HUD，快取失效鍵必須顯式納入 `fontsLoaded` 狀態並改由 `document.fonts.load()` 主動觸發預載與重繪最近有效幀；同時維持 `clamp(dpr * max(1, hudScale), 1, 3)` 與成對 `try/finally` `save()/restore()` 防護。
**署名:** Vector as Antigravity

## 2026-12-14 - VFD Suite 雙畫布 HiDPI/Zoom 同步、批次化去狀態抖動與 Alpha 滲漏修復
**渲染洞察 (Rendering Learning):** 在 `hud_overlay/vfd/index.html`（`#vfdCanvas`，`1120×520`）中，主畫布與離屏靜態背景層 `staticLayerCanvas` 過去鎖死 `1×` 像素尺寸且未監聽 `HUDCore` `onScale`／`resize`，`VFD_GLOW_RADIUS` 及 `SHIFT`/`ABS`/`TCS`/`TUR` 硬編碼 `shadowBlur`（`10`/`14`）未隨實體緩衝倍率與 `[0, 2]` 鉗位後的 `glowIntensity` 等比縮放，亦缺少外層 `try/finally` 狀態保護與 `VFDDigits`/`VFDAlpha` 主動字型預載；此外，`drawCellBar()` 未保存還原 `globalAlpha = 0.42`（連同 `MEDIA: OFF` 的 `0.6` 透明度一同滲漏至 VU `L`/`R` 標籤），而 48 格跑馬燈與 384 格 EQ 暗底每幀各產生近百次 `save/restore` 與數百次 `fillStyle` 切換。改以 `syncBackingStore()` 同步主畫布與 `staticLayerCanvas` 至 `clamp(dpr * max(1, hudScale), 1, 3)`、以 `glowScale = backingRatio * clamp(glowIntensity, 0, 2)` 統一縮放全數 14 處 `shadowBlur`、將 `drawCellBar()`／跑馬燈／EQ 暗底合併為零配置批次路徑並補回 `L`/`R` 標籤 `globalAlpha = 1.0`、輔以 `document.fonts.load()` 預載與單層外圍 `try/finally` 隔離，即可在零每幀配置下達成跨 DPR 銳利度、一致 VFD 螢光光暈與大幅降低每幀狀態切換成本。
**行動 (Action):** 凡含離屏靜態網格快取（`staticLayerCanvas`）與大量固定格段陣列（如 VFD EQ 與跑馬燈）之純 Canvas HUD，離屏層必須與主畫布共用 `[1, 3]` HiDPI/Zoom 緩衝同步；所有 `shadowBlur` 須統一乘以 `backingRatio * clamp(glowIntensity, 0, 2)`，且共用格條繪製函式一律以成對 `save()/restore()` 嚴格隔離 `globalAlpha` 並將暗底格段合併為單一批次路徑。
**署名:** Vector as Antigravity
