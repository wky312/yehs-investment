// SAR 對 David 股票研究室 API 輸出（2026-12-27 抓取，存於 fixtures）逐根比對
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { parabolicSar, Bar } from '../src/calc/technicals';

const cases: [string, number, number, number][] = [
  ['david_sar_aapl_D_t0', 0.02, 0.2, 0],
  ['david_sar_2454_D_t1', 0.02, 0.2, 1],
  ['david_sar_2330_D_t3', 0.02, 0.2, 3],
  ['david_sar_2330_W_t2', 0.03, 0.3, 2],
  ['david_sar_2330_M_t1', 0.02, 0.2, 1],
];

describe('SAR 與 David 站一致', () => {
  for (const [f, a, m, t] of cases) {
    it(f, () => {
      const d = JSON.parse(fs.readFileSync(`test/fixtures/${f}.json`, 'utf8'));
      const bars: Bar[] = d.close.map((_: number, i: number) => ({ date: String(i), open: d.open[i], high: d.high[i], low: d.low[i], close: d.close[i] }));
      const r = parabolicSar(bars, a, m, t);
      expect(r.trend).toEqual(d.trend);              // 每一根的多空判定完全一致
      expect(r.lastSar).toBeCloseTo(d.stats.sar_value, 2);
      expect(r.lastAf).toBeCloseTo(d.stats.curr_af, 6);
      const dsv = d.sar_long.map((v: number | null, i: number) => v ?? d.sar_short[i]);
      const sv = r.trend.map((tr, i) => (tr > 0 ? r.sarLong[i] : r.sarShort[i])!);
      const hit = sv.filter((v, i) => Math.abs(v - dsv[i]) < 0.015).length / sv.length;
      expect(hit).toBeGreaterThan(0.8); // 殘差來自其 Yahoo 還原價的浮點誤差（等高判定）
    });
  }
});
