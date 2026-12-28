// 選股快照：把一檔股票的原始資料算成一列可篩選的欄位。
// 計算路徑與個股頁（src/main.ts run + render 的摘要）完全相同，兩邊數字才會一致。
import { analyzeRevenue, revenueChannel, type MonthRev } from './revenue';
import { adjustBars, coppock, parabolicSar, biasRegression, regressionChannel, type Bar, type DivEvent } from './technicals';
import { revenueItems } from './summary';

export interface ScreenInput {
  id: string; name: string; market: string; industry: string;
  /** 月營收，單位：元 */
  revenue: { ym: string; rev: number }[];
  /** 未還原日 K（volume 單位：股） */
  bars: (Bar & { volume: number })[];
  divs: DivEvent[];
  revStart?: string; // 預設 2015-01，同個股頁
}

export interface ScreenRow {
  id: string; name: string; market: string; industry: string;
  // 基本
  date: string | null; close: number | null; chg: number | null; // chg：近一日漲跌 %
  vol20: number | null; // 20 日均量（張）
  val20: number | null; // 20 日均成交值（億元）
  // 營收
  ym: string | null; rev: number | null; // 單月營收（億元）
  yoy: number | null; mom: number | null; cumYoy: number | null;
  ma3: number | null; ma12: number | null; mom3v12: number | null; // 3M 均相對 12M 均 %
  cross: number | null; // 距最近一次 3M 均向上穿越 12M 均的月數（0＝最新月剛穿越）；目前在下方為 null
  dblStreak: number; newHigh: boolean; fromHigh: number | null;
  cagr3: number | null; cagr5: number | null; cagr10: number | null; // %
  chLin: number | null; chLog: number | null; // 營收趨勢通道 σ
  revGood: number; revItems: number; // 營收燈號佳的項數／總項數（線性通道）
  // 技術
  cop: number | null; copRising: boolean | null; copPos: number | null; // copPos：距由負轉正的月數（目前在 0 以下為 null）
  sar: 1 | -1 | null; sarDays: number | null; sarDist: number | null; // sarDays：轉向後第幾個交易日（0＝今天轉向）；sarDist：收盤距 SAR %
  bias: number | null; biasZ: number | null; chZ: number | null;
}

const r2 = (v: number | null | undefined, d = 2) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10 ** d) / 10 ** d);
const minusYears = (d: string, n: number) => `${Number(d.slice(0, 4)) - n}${d.slice(4)}`;

/** 最新一筆往回數：最近一次「前一月 3M ≤ 12M、當月 3M > 12M」是幾個月前；最新月 3M ≤ 12M 則為 null */
export function crossMonths(ma3: (number | null)[], ma12: (number | null)[]): number | null {
  const n = ma3.length;
  const above = (i: number) => ma3[i] != null && ma12[i] != null && ma3[i]! > ma12[i]!;
  if (!n || !above(n - 1)) return null;
  for (let i = n - 1; i > 0; i--) {
    if (!above(i - 1)) return ma3[i - 1] == null || ma12[i - 1] == null ? null : n - 1 - i;
  }
  return null; // 整段都在上方，找不到穿越點
}

/** 最新值 > 0 時，距最近一次由 ≤0 轉 >0 的期數；最新 ≤0 為 null */
function sincePositive(v: (number | null)[]): number | null {
  const s = v.filter((x): x is number => x != null);
  const n = s.length;
  if (!n || s[n - 1] <= 0) return null;
  for (let i = n - 1; i > 0; i--) if (s[i - 1] <= 0) return n - 1 - i;
  return null;
}

export function screenRow(x: ScreenInput): ScreenRow {
  const base = { id: x.id, name: x.name, market: x.market, industry: x.industry };

  // ---------- 營收（與個股頁相同：去掉開頭 0 營收、單位億元） ----------
  const rev = [...x.revenue].sort((a, b) => (a.ym < b.ym ? -1 : 1));
  while (rev.length && !(rev[0].rev > 0)) rev.shift();
  const months: MonthRev[] = rev.map((r) => ({ ym: r.ym, rev: r.rev / 1e8 }));
  const a = months.length ? analyzeRevenue(months, x.revStart ?? '2015-01') : null;
  const L = a?.latest ?? null;
  const lin = a ? revenueChannel(a.rows, 'linear') : null;
  const lg = a ? revenueChannel(a.rows, 'log') : null;
  const items = a && L ? revenueItems(a, '億元', lin!) : [];
  const revVals = a ? a.rows.filter((r) => r.rev != null).map((r) => r.rev!) : [];
  const maxRev = revVals.length ? Math.max(...revVals) : null;
  const cg = (k: number) => (a?.cagr.find((c) => c.years === k)?.rate ?? null);

  // ---------- 股價 ----------
  const raw = [...x.bars].filter((b) => b.close > 0).sort((p, q) => (p.date < q.date ? -1 : 1));
  const bars = adjustBars(raw, x.divs);
  const end = bars.length ? bars[bars.length - 1].date : null;
  const last20 = raw.slice(-20);
  const vol20 = last20.length ? last20.reduce((s, b) => s + b.volume, 0) / last20.length / 1000 : null;
  const val20 = last20.length ? last20.reduce((s, b) => s + b.volume * b.close, 0) / last20.length / 1e8 : null;
  const lastRaw = raw[raw.length - 1];
  const prevRaw = raw[raw.length - 2];

  // 技術指標參數＝個股頁摘要預設值（通道為等比）
  const cop = end && bars.length > 30 ? coppock(bars.filter((b) => b.date >= minusYears(end, 20))) : null;
  const sarBars = end ? bars.filter((b) => b.date >= minusYears(end, 1)) : [];
  const sar = sarBars.length > 5 ? parabolicSar(sarBars, 0.02, 0.2, 1) : null;
  const bias = end ? biasRegression(bars, 260, minusYears(end, 5)) : null;
  const ch = end ? regressionChannel(bars, '2022-10-03', 'log') : null;
  let sarDays: number | null = null;
  if (sar && Number.isFinite(sar.lastSar)) {
    const i = sar.bars.findIndex((b) => b.date === sar.flipDate);
    sarDays = i >= 0 ? sar.bars.length - 1 - i : null;
  }
  const sarOk = sar && Number.isFinite(sar.lastSar);

  return {
    ...base,
    date: end, close: lastRaw ? lastRaw.close : null,
    chg: lastRaw && prevRaw ? r2((lastRaw.close / prevRaw.close - 1) * 100) : null,
    vol20: r2(vol20, 0), val20: r2(val20, 2),
    ym: L ? L.ym : null, rev: r2(L?.rev ?? null), yoy: r2(L?.yoy ?? null), mom: r2(L?.mom ?? null), cumYoy: r2(L?.cumYoy ?? null),
    ma3: r2(L?.ma3 ?? null), ma12: r2(L?.ma12 ?? null),
    mom3v12: L?.ma3 != null && L?.ma12 ? r2((L.ma3 / L.ma12 - 1) * 100) : null,
    cross: a ? crossMonths(a.rows.map((r) => r.ma3), a.rows.map((r) => r.ma12)) : null,
    dblStreak: a?.doubleUpStreak ?? 0, newHigh: !!L?.newHigh,
    fromHigh: L?.rev != null && maxRev ? r2((L.rev / maxRev - 1) * 100) : null,
    cagr3: r2(cg(3) == null ? null : cg(3)! * 100), cagr5: r2(cg(5) == null ? null : cg(5)! * 100), cagr10: r2(cg(10) == null ? null : cg(10)! * 100),
    chLin: r2(lin?.z ?? null), chLog: r2(lg?.z ?? null),
    revGood: items.filter((i) => i.level === 'good').length, revItems: items.length,
    cop: r2(cop?.last ?? null), copRising: cop?.rising ?? null, copPos: cop ? sincePositive(cop.coppock) : null,
    sar: sarOk ? (sar!.lastTrend > 0 ? 1 : -1) : null, sarDays,
    sarDist: sarOk ? r2((sar!.bars[sar!.bars.length - 1].close / sar!.lastSar - 1) * 100) : null,
    bias: r2(bias?.lastBias ?? null), biasZ: r2(bias?.z ?? null), chZ: r2(ch?.z ?? null),
  };
}
