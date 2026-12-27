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

## 部署
- 線上：https://yehs-investment.vercel.app（Vercel 專案 yehs-investment，已接 GitHub）
- **push 到 main 會自動部署 production**；Vercel 端需設 `FINMIND_TOKEN`。
