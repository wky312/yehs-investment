import { describe, it, expect } from 'vitest';
import data from './tsmc_excel.json';
import { analyzeRevenue, revenueChannel } from '../src/calc/revenue';
import { screenRow, crossMonths } from '../src/calc/screenRow';

// fixture 單位為億元；screenRow 吃「元」
const revenue = (data as { ym: string; rev: number }[]).map((d) => ({ ym: d.ym, rev: d.rev * 1e8 }));

// 一段合成日 K：穩定上漲，最後 3 天急跌
function synthBars(n: number) {
  const out = [];
  const d0 = Date.UTC(2019, 0, 2);
  let p = 100;
  for (let i = 0, day = 0; out.length < n; day++) {
    const t = new Date(d0 + day * 86400000);
    if (t.getUTCDay() === 0 || t.getUTCDay() === 6) continue;
    p *= out.length > n - 4 ? 0.95 : 1.001 + Math.sin(i++ / 15) * 0.004;
    out.push({ date: t.toISOString().slice(0, 10), open: p * 0.995, high: p * 1.01, low: p * 0.99, close: p, volume: 2_000_000 });
  }
  return out;
}

describe('screenRow 營收欄位與個股頁一致', () => {
  const row = screenRow({ id: '2330', name: '台積電', market: 'twse', industry: '半導體業', revenue, bars: [], divs: [] });
  const a = analyzeRevenue(data as any, '2015-01');
  const L = a.latest!;

  it('最新月、年增、累增', () => {
    expect(row.ym).toBe('2026-11');
    expect(row.rev).toBeCloseTo(L.rev!, 2);
    expect(row.yoy).toBeCloseTo(L.yoy!, 2);
    expect(row.cumYoy).toBeCloseTo(45.29, 2);
  });
  it('CAGR 與 Excel 相同', () => {
    expect(row.cagr10).toBeCloseTo(16.26, 2);
    expect(row.cagr5).toBeCloseTo(23.24, 2);
    expect(row.cagr3).toBeCloseTo(18.92, 2);
  });
  it('趨勢通道 σ', () => {
    expect(row.chLin).toBeCloseTo(revenueChannel(a.rows, 'linear').z!, 2);
    expect(row.chLog).toBeCloseTo(revenueChannel(a.rows, 'log').z!, 2);
  });
  it('沒有股價時技術欄位為 null', () => {
    expect(row.close).toBeNull();
    expect(row.sar).toBeNull();
    expect(row.cop).toBeNull();
  });
});

describe('3M 均向上穿越 12M 均的月數', () => {
  it('最新月剛穿越 → 0', () => {
    expect(crossMonths([1, 1, 3], [2, 2, 2])).toBe(0);
  });
  it('兩個月前穿越、之後維持在上方 → 2', () => {
    expect(crossMonths([1, 3, 4, 5], [2, 2, 2, 2])).toBe(2);
  });
  it('穿越後又跌回下方 → null', () => {
    expect(crossMonths([1, 3, 1], [2, 2, 2])).toBeNull();
  });
  it('從未在上方 → null', () => {
    expect(crossMonths([1, 1, 1], [2, 2, 2])).toBeNull();
  });
  it('整段都在上方、找不到穿越點 → null', () => {
    expect(crossMonths([3, 3, 3], [2, 2, 2])).toBeNull();
  });
  it('穿越前一個月資料不足 → null', () => {
    expect(crossMonths([null, 3, 3], [null, 2, 2])).toBeNull();
  });
});

describe('screenRow 技術欄位', () => {
  const bars = synthBars(1600);
  const row = screenRow({ id: '9999', name: '測試', market: 'twse', industry: '', revenue: [], bars, divs: [] });
  it('基本欄位', () => {
    expect(row.date).toBe(bars[bars.length - 1].date);
    expect(row.vol20).toBe(2000);
    expect(row.chg).toBeCloseTo(-5, 1);
  });
  it('急跌後 SAR 轉空', () => {
    expect(row.sar).toBe(-1);
    expect(row.sarDays).not.toBeNull();
    expect(row.sarDays!).toBeLessThanOrEqual(2);
  });
  it('指標都有值', () => {
    expect(row.cop).not.toBeNull();
    expect(row.bias).not.toBeNull();
    expect(row.chZ).not.toBeNull();
  });
  it('沒有營收時營收欄位為空', () => {
    expect(row.ym).toBeNull();
    expect(row.revItems).toBe(0);
  });
});
