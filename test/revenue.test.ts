import { describe, it, expect } from 'vitest';
import data from './tsmc_excel.json';
import { analyzeRevenue } from '../src/calc/revenue';

const a = analyzeRevenue(data as any, '2015-01');
const row = (ym: string) => a.rows.find((r) => r.ym === ym)!;

describe('TSMC 對 Excel', () => {
  it('年成長', () => {
    expect(a.annualGrowth[2025]).toBeCloseTo(31.60726557, 4);
    expect(a.annualGrowth[2024]).toBeCloseTo(33.89290836, 4);
    expect(a.annualGrowth[2023]).toBeCloseTo(-4.51855124, 4);
    expect(a.annualGrowth[2026]).toBeNull();
  });
  it('CAGR (XIRR)', () => {
    expect(a.cagr[0].rate!).toBeCloseTo(0.16257507, 6);
    expect(a.cagr[1].rate!).toBeCloseTo(0.23235022, 6);
    expect(a.cagr[2].rate!).toBeCloseTo(0.18918683, 6);
    expect(a.cagr[0].start!).toBeCloseTo(702.9166667, 4);
  });
  it('累增', () => {
    expect(a.cumLastYear[0]!).toBeCloseTo(35.9128823, 5);
    expect(a.cumLastYear[11]!).toBeCloseTo(31.6072656, 5);
    expect(a.cumThisYear[10]!).toBeCloseTo(45.2889478, 5);
    expect(a.cumThisYear[11]).toBeNull();
  });
  it('欄位與通道', () => {
    const r = row('2016-07');
    expect(r.mom!).toBeCloseTo(-6.143260843, 6);
    expect(r.yoy!).toBeCloseTo(-5.633106856, 6);
    expect(r.cumYoy!).toBeCloseTo(-1.32368271, 6);
    expect(r.ma3!).toBeCloseTo(771.2, 6);
    expect(r.ma12!).toBeCloseTo(697.3083333, 6);
    expect(a.slope).toBeCloseTo(24.08293768, 6);
    expect(a.intercept).toBeCloseTo(-57.46298138, 5);
    expect(a.sd).toBeCloseTo(581.1818311, 5);
    expect(r.tl!).toBeCloseTo(400.1128345, 5);
  });
  it('季節矩陣', () => {
    expect(a.years).toEqual([2026, 2025, 2024, 2023, 2022]);
    expect(a.seasonal[2026][0]).toBe(4013);
    expect(a.seasonal[2022][11]).toBe(1926);
  });
});

import { revenueChannel } from '../src/calc/revenue';
describe('營收通道切換', () => {
  it('線性模式與 Excel 一致', () => {
    const c = revenueChannel(a.rows, 'linear');
    expect(c.sd).toBeCloseTo(581.1818311, 5);
    expect(c.tl[18]!).toBeCloseTo(400.1128345, 5); // 2016-07
  });
  it('對數模式：帶狀以等比例包住趨勢線', () => {
    const c = revenueChannel(a.rows, 'log');
    const k = 50;
    expect(c.p1[k]! / c.tl[k]!).toBeCloseTo(c.tl[k]! / c.m1[k]!, 8);
    expect(c.monthlyGrowth!).toBeGreaterThan(0);
    console.log('TSMC 線性 R2', revenueChannel(a.rows, 'linear').r2, 'OOS', revenueChannel(a.rows, 'linear').oosMape, '| 對數 R2', c.r2, 'OOS', c.oosMape, 'z', c.z);
  });
});
