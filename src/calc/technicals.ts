// 4 個技術指標（重寫自 David 股票研究室的工具邏輯）

export interface Bar {
  date: string; // YYYY-MM-DD
  open: number;
  high: number;
  low: number;
  close: number;
}

export interface DivEvent {
  date: string;
  before: number;
  after: number;
}

/** 依除權息「前收 → 參考價」比例，向前還原歷史價格 */
export function adjustBars(bars: Bar[], divs: DivEvent[]): Bar[] {
  const evs = divs
    .filter((d) => d.before > 0 && d.after > 0 && d.after < d.before)
    .sort((a, b) => (a.date < b.date ? 1 : -1)); // 新到舊
  if (!evs.length) return bars;
  const out = bars.map((b) => ({ ...b }));
  let f = 1;
  let k = 0;
  for (let i = out.length - 1; i >= 0; i--) {
    while (k < evs.length && out[i].date < evs[k].date) {
      f *= evs[k].after / evs[k].before;
      k++;
    }
    if (f !== 1) {
      out[i].open *= f; out[i].high *= f; out[i].low *= f; out[i].close *= f;
    }
  }
  return out;
}

/** 依週 / 月彙總 K 線（週以週一為鍵，月以 1 日為鍵） */
export function resample(bars: Bar[], period: 'D' | 'W' | 'M'): Bar[] {
  if (period === 'D') return bars;
  const key = (d: string) => {
    if (period === 'M') return d.slice(0, 7) + '-01';
    const t = new Date(d + 'T00:00:00Z');
    const dow = (t.getUTCDay() + 6) % 7; // 週一=0
    t.setUTCDate(t.getUTCDate() - dow);
    return t.toISOString().slice(0, 10);
  };
  const out: Bar[] = [];
  for (const b of bars) {
    const k = key(b.date);
    const last = out[out.length - 1];
    if (last && last.date === k) {
      last.high = Math.max(last.high, b.high);
      last.low = Math.min(last.low, b.low);
      last.close = b.close;
    } else out.push({ date: k, open: b.open, high: b.high, low: b.low, close: b.close });
  }
  return out;
}

// ---------- 線性回歸 ----------
function linreg(y: number[]) {
  const n = y.length;
  const mx = (n + 1) / 2;
  const my = y.reduce((s, v) => s + v, 0) / n;
  let sxy = 0, sxx = 0;
  y.forEach((v, i) => { sxy += (i + 1 - mx) * (v - my); sxx += (i + 1 - mx) ** 2; });
  const slope = sxx ? sxy / sxx : 0;
  const intercept = my - slope * mx;
  const fit = y.map((_, i) => slope * (i + 1) + intercept);
  const sd = Math.sqrt(y.reduce((s, v, i) => s + (v - fit[i]) ** 2, 0) / n);
  return { slope, intercept, fit, sd };
}

export interface Bands {
  mid: number[]; p2: number[]; p1: number[]; m1: number[]; m2: number[]; sd: number;
}
const bandsOf = (fit: number[], sd: number): Bands => ({
  mid: fit, sd,
  p2: fit.map((v) => v + 2 * sd), p1: fit.map((v) => v + sd),
  m1: fit.map((v) => v - sd), m2: fit.map((v) => v - 2 * sd),
});

// ---------- Coppock ----------
export interface CoppockResult {
  dates: string[]; close: number[]; coppock: (number | null)[];
  last: number | null; prev: number | null; bullish: boolean | null; rising: boolean | null;
}
/** 月線：WMA(10) of (ROC(14)+ROC(11)) */
export function coppock(daily: Bar[]): CoppockResult {
  const m = resample(daily, 'M');
  const c = m.map((b) => b.close);
  const roc = (i: number, n: number) => (i >= n ? (c[i] / c[i - n] - 1) * 100 : null);
  const s = c.map((_, i) => {
    const a = roc(i, 14), b = roc(i, 11);
    return a == null || b == null ? null : a + b;
  });
  const cop = s.map((_, i) => {
    if (i < 9) return null;
    let num = 0, den = 0;
    for (let w = 1; w <= 10; w++) {
      const v = s[i - 10 + w];
      if (v == null) return null;
      num += w * v; den += w;
    }
    return num / den;
  });
  const valid = cop.filter((v) => v != null) as number[];
  const last = valid.length ? valid[valid.length - 1] : null;
  const prev = valid.length > 1 ? valid[valid.length - 2] : null;
  return {
    dates: m.map((b) => b.date.slice(0, 7)), close: c, coppock: cop, last, prev,
    bullish: last == null ? null : last > 0,
    rising: last == null || prev == null ? null : last > prev,
  };
}

// ---------- Parabolic SAR ----------
export interface SarResult {
  bars: Bar[]; sarLong: (number | null)[]; sarShort: (number | null)[]; trend: number[];
  lastTrend: number; lastSar: number; lastAf: number; flipDate: string;
}
/**
 * David 股票研究室版 SAR（以其 API 輸出逐根反推並驗證：7 組資料趨勢判定 99%+ 一致，
 * 最後一日 SAR 與 AF 全部相同；殘差來自其 Yahoo 還原價的浮點誤差）。與標準 Wilder 的差別：
 * 1. 起始方向：第一根收紅（收 > 開）為多頭，SAR=第一根低點、EP=高點；反之為空頭。
 * 2. 反轉：用「收盤價」穿越 SAR 超過容錯 % 才反轉，且新趨勢從「下一根」才生效
 *    （當根仍顯示舊趨勢）。反轉後 SAR = max(EP, 當根高)（轉空）/ min(EP, 當根低)（轉多）。
 * 3. 軟翻轉：盤中穿越 SAR 但收盤未確認時，EP 重設為當根反向極值、AF 重設為起始值。
 * 4. AF 加速晚一根生效：先用舊 AF 與新 EP 算出下一根 SAR，再把 AF 加一級。
 * 5. SAR 不得穿越當根與前一根的低點（多）/ 高點（空）。
 */
export function parabolicSar(bars: Bar[], afStart = 0.02, afMax = 0.2, tolerancePct = 1): SarResult {
  const n = bars.length;
  const sarL: (number | null)[] = Array(n).fill(null);
  const sarS: (number | null)[] = Array(n).fill(null);
  const trend: number[] = Array(n).fill(1);
  if (n < 2) return { bars, sarLong: sarL, sarShort: sarS, trend, lastTrend: 1, lastSar: NaN, lastAf: afStart, flipDate: '' };
  const tol = tolerancePct / 100;
  const b0 = bars[0];
  let up = b0.close > b0.open;
  let af = afStart;
  let ep = up ? b0.high : b0.low;
  let sar = up ? b0.low : b0.high;
  let flipDate = b0.date;
  let lastAf = af;
  for (let i = 0; i < n; i++) {
    const b = bars[i];
    trend[i] = up ? 1 : -1;
    if (up) sarL[i] = sar; else sarS[i] = sar;
    if (i > 0 && trend[i] !== trend[i - 1]) flipDate = b.date;
    lastAf = af;
    if (i === n - 1) break;
    const p = bars[Math.max(i - 1, 0)];
    let next: number;
    if (up && b.close < sar * (1 - tol)) {
      up = false; next = Math.max(ep, b.high); ep = b.low; af = afStart;
    } else if (!up && b.close > sar * (1 + tol)) {
      up = true; next = Math.min(ep, b.low); ep = b.high; af = afStart;
    } else {
      let grow = false;
      if (up && b.low < sar) { ep = b.high; af = afStart; }
      else if (!up && b.high > sar) { ep = b.low; af = afStart; }
      else if (up && b.high > ep) { ep = b.high; grow = true; }
      else if (!up && b.low < ep) { ep = b.low; grow = true; }
      next = sar + af * (ep - sar);
      next = up ? Math.min(next, b.low, p.low) : Math.max(next, b.high, p.high);
      if (grow) af = Math.min(af + afStart, afMax);
    }
    sar = next;
  }
  return { bars, sarLong: sarL, sarShort: sarS, trend, lastTrend: trend[n - 1], lastSar: trend[n - 1] > 0 ? sarL[n - 1]! : sarS[n - 1]!, lastAf, flipDate };
}

// ---------- 乖離率回歸 ----------
export interface BiasResult extends Bands {
  dates: string[]; bias: number[]; lastClose: number; lastBias: number; lastMid: number; z: number;
}
/** bars 需包含起始日前至少 maPeriod 根做暖機；startDate 之後才進回歸 */
export function biasRegression(bars: Bar[], maPeriod: number, startDate: string): BiasResult | null {
  const dates: string[] = [], bias: number[] = [];
  let sum = 0;
  for (let i = 0; i < bars.length; i++) {
    sum += bars[i].close;
    if (i >= maPeriod) sum -= bars[i - maPeriod].close;
    if (i >= maPeriod - 1 && bars[i].date >= startDate) {
      const ma = sum / maPeriod;
      dates.push(bars[i].date);
      bias.push((bars[i].close / ma - 1) * 100);
    }
  }
  if (bias.length < 10) return null;
  const r = linreg(bias);
  const b = bandsOf(r.fit, r.sd);
  const k = bias.length - 1;
  return {
    ...b, dates, bias, lastClose: bars[bars.length - 1].close, lastBias: bias[k], lastMid: r.fit[k],
    z: r.sd ? (bias[k] - r.fit[k]) / r.sd : 0,
  };
}

// ---------- 股價回歸通道 ----------
export interface ChannelResult extends Bands {
  dates: string[]; price: number[]; mode: 'diff' | 'log'; lastClose: number; z: number;
  /** 以價格表示的通道（log 模式已 exp 回來，方便畫在價格軸） */
  priceBands: Bands;
}
export function regressionChannel(bars: Bar[], startDate: string, mode: 'diff' | 'log'): ChannelResult | null {
  const sel = bars.filter((b) => b.date >= startDate);
  if (sel.length < 10) return null;
  const close = sel.map((b) => b.close);
  const y = mode === 'log' ? close.map(Math.log) : close;
  const r = linreg(y);
  const b = bandsOf(r.fit, r.sd);
  const k = y.length - 1;
  const conv = (a: number[]) => (mode === 'log' ? a.map(Math.exp) : a);
  return {
    ...b, dates: sel.map((s) => s.date), price: y, mode, lastClose: close[k],
    z: r.sd ? (y[k] - r.fit[k]) / r.sd : 0,
    priceBands: { mid: conv(b.mid), p2: conv(b.p2), p1: conv(b.p1), m1: conv(b.m1), m2: conv(b.m2), sd: r.sd },
  };
}
