# 個股體檢（tw-stock-research）

查一檔台股（上市／上櫃／興櫃）：月營收分析（重現 `營收分析.xlsx` 的 4 張圖＋摘要表）＋ 4 個技術指標（Coppock、SAR、乖離率回歸、股價回歸通道，重寫自 David 股票研究室）＋ 頂端燈號摘要。

## 怎麼跑
```bash
npm install
cp .env.example .env.local   # 填 FINMIND_TOKEN
npm run dev                  # http://localhost:5173（vite 外掛直接跑 api/finmind.ts）
npm test                     # 月營收對 Excel 的 golden test
CROSS_DIR=<存 David API JSON 的資料夾> npm test   # 技術指標交叉比對（選用）
```

## Secrets
- `FINMIND_TOKEN`：只在伺服器端（`api/finmind.ts`）使用。Vercel 要設成環境變數。

## 架構
- `api/finmind.ts`：FinMind 代理（info / revenue / price / dividend 白名單，CDN 快取）。
- `src/calc/revenue.ts`：Excel 邏輯（MOM/YOY/累計、3M/12M、趨勢通道 STDEVP、季節矩陣、年成長、CAGR=XIRR）。
- `src/calc/technicals.ts`：還原權息、週/月 K 彙總、4 指標。
- `src/calc/summary.ts`：燈號規則與一句話結論。

## 眉角
- FinMind 月營收的 `date` 是公告月，實際月份用 `revenue_year/revenue_month`。
- FinMind 還原股價（TaiwanStockPriceAdj）免費層拿不到 → 用 `TaiwanStockDividendResult` 的前收/參考價自己向前還原（未處理減資/分割）。
- SAR 採 David 站算法（由其 API 輸出逐根反推，`test/sar.test.ts` 用 5 組 fixtures 驗證每根多空完全一致）：
  起始方向看第一根收紅/收黑；收盤穿越 SAR 超過容錯 % 才反轉且下一根生效；盤中穿越但收盤未確認→EP、AF 重置；AF 加速晚一根生效。

## 選股（/screen.html）

上市＋上櫃約 2,000 檔（不含興櫃）逐檔即時抓太慢（FinMind 免費版 600 次／小時、不能一次抓全市場），所以改成每晚先算好快照，篩選頁只下載快照、在瀏覽器內過濾。

資料流程：

1. **庫存** `store.json.gz`：日 K（2019 起）、除權息、月營收（2014 起），放在 GitHub Release `data-store`。
2. **初次回補**（本機跑一次，可中斷續跑）：`npx tsx scripts/backfill.ts`
   - 2019–2025 日 K 先匯入 twbreadth 的 FinMind 快取：`~/Claude/twbreadth/.venv/bin/python -I scripts/import-twbreadth.py data/twbreadth.json.gz`
   - 之後的日 K、除權息用證交所／櫃買中心全市場端點；月營收用公開資訊觀測站彙總表；興櫃與缺漏股才用 FinMind 逐檔。
   - 完成後上傳：`gh release create data-store data/store.json.gz data/screen.json`
3. **每日增量**：`.github/workflows/daily.yml` 平日台灣時間 18:30 跑 `scripts/daily.ts` → `scripts/build-snapshot.ts`，上傳覆蓋 Release。可在 Actions 頁手動觸發。
   - 漏跑的日子下次會自動補上（興櫃例外：官方只提供當日行情）。
4. **快照** `screen.json` 由 `src/calc/screenRow.ts` 計算，與個股頁摘要用同一套函式與預設參數；`api/screen.ts` 轉送並快取 30 分鐘。

需要的 GitHub secret：`FINMIND_TOKEN`（新股回補、興櫃除權息輪詢）。

## 部署
- 線上：https://yehs-investment.vercel.app（Vercel 專案 yehs-investment，已接 GitHub）
- **push 到 main 會自動部署 production**；Vercel 端需設 `FINMIND_TOKEN`。
