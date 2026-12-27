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
 * Wilder Parabolic SAR。tolerance(%)：收盤價需穿越 SAR 超過此比例才判定反轉，降低假突破。
 */
export function parabolicSar(bars: Bar[], afStart = 0.02, afMax = 0.2, tolerancePct = 1): SarResult {
  const n = bars.length;
  const sarL: (number | null)[] = Array(n).fill(null);
  const sarS: (number | null)[] = Array(n).fill(null);
  const trend: number[] = Array(n).fill(1);
  if (n < 2) return { bars, sarLong: sarL, sarShort: sarS, trend, lastTrend: 1, lastSar: NaN, lastAf: afStart, flipDate: '' };
  const tol = tolerancePct / 100;
  let up = bars[1].close >= bars[0].close;
  let af = afStart;
  let ep = up ? Math.max(bars[0].high, bars[1].high) : Math.min(bars[0].low, bars[1].low);
  let sar = up ? Math.min(bars[0].low, bars[1].low) : Math.max(bars[0].high, bars[1].high);
  let flipDate = bars[1].date;
  const put = (i: number) => {
    trend[i] = up ? 1 : -1;
    if (up) sarL[i] = sar; else sarS[i] = sar;
  };
  put(1);
  for (let i = 2; i < n; i++) {
    const b = bars[i];
    let next = sar + af * (ep - sar);
    if (up) {
      next = Math.min(next, bars[i - 1].low, bars[i - 2].low);
      if (b.close < next * (1 - tol)) {
        up = false; next = ep; ep = b.low; af = afStart; flipDate = b.date;
      } else if (b.high > ep) { ep = b.high; af = Math.min(af + afStart, afMax); }
    } else {
      next = Math.max(next, bars[i - 1].high, bars[i - 2].high);
      if (b.close > next * (1 + tol)) {
        up = true; next = ep; ep = b.high; af = afStart; flipDate = b.date;
      } else if (b.low < ep) { ep = b.low; af = Math.min(af + afStart, afMax); }
    }
    sar = next;
    put(i);
  }
  // 下一根的 SAR（今日收盤後可預先得知的停損/壓力）
  return { bars, sarLong: sarL, sarShort: sarS, trend, lastTrend: up ? 1 : -1, lastSar: sar, lastAf: af, flipDate };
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
