// Plotly 圖表（延遲載入）
import type { RevenueAnalysis, RevChannel } from './calc/revenue';
import type { CoppockResult, SarResult, BiasResult, ChannelResult } from './calc/technicals';

let P: any = null;
export async function plotly() {
  if (!P) P = (await import('plotly.js-dist-min')).default;
  return P;
}

// 類別色（依序使用，不循環）
export const S = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac'];
const INK = '#17211e', INK2 = '#5a6662', GRID = '#edf1ef';
const UP = '#c62f2a', DOWN = '#17834a';
const BAND = { p2: '#e0611f', p1: '#f4a271', mid: '#5a6662', m1: '#7fb2ee', m2: '#1f6fcc' };

const base = (extra: any = {}) => ({
  font: { family: "'Noto Sans TC','PingFang TC',sans-serif", size: 12, color: INK2 },
  paper_bgcolor: '#fff', plot_bgcolor: '#fff',
  margin: { l: 52, r: 16, t: 8, b: 36 },
  hovermode: 'x unified',
  hoverlabel: { bgcolor: '#fff', bordercolor: '#dbe3e0', font: { color: INK } },
  legend: { orientation: 'h', x: 0, y: 1.12, font: { size: 12, color: INK2 } },
  xaxis: { gridcolor: GRID, linecolor: '#c9d3cf', tickcolor: '#c9d3cf', zeroline: false },
  yaxis: { gridcolor: GRID, zeroline: false, automargin: true },
  dragmode: 'pan',
  ...extra,
});
const cfg = { responsive: true, displaylogo: false, scrollZoom: false, modeBarButtonsToRemove: ['lasso2d', 'select2d', 'autoScale2d'] };

const line = (x: any[], y: any[], name: string, color: string, o: any = {}) => {
  const { line: l, ...rest } = o;
  return { type: 'scatter', mode: 'lines', x, y, name, connectgaps: false, ...rest, line: { color, width: 2, ...l } };
};
const bandTraces = (x: any[], b: { p2: number[]; p1: number[]; mid: number[]; m1: number[]; m2: number[] }, fmt: string) => [
  line(x, b.p2, '+2SD 極端樂觀', BAND.p2, { line: { dash: 'dash', width: 1.5 }, hovertemplate: `%{y:${fmt}}` }),
  line(x, b.p1, '+1SD 樂觀', BAND.p1, { line: { dash: 'dash', width: 1.5 }, hovertemplate: `%{y:${fmt}}` }),
  line(x, b.mid, '回歸中線', BAND.mid, { line: { dash: 'dot', width: 1.5 }, hovertemplate: `%{y:${fmt}}` }),
  line(x, b.m1, '-1SD 悲觀', BAND.m1, { line: { dash: 'dash', width: 1.5 }, hovertemplate: `%{y:${fmt}}` }),
  line(x, b.m2, '-2SD 極端悲觀', BAND.m2, { line: { dash: 'dash', width: 1.5 }, hovertemplate: `%{y:${fmt}}` }),
];

const ymDate = (ym: string) => ym + '-01';

// ---------------- 月營收 4 張 ----------------
export async function revCharts(a: RevenueAnalysis, unit: string, el: Record<string, HTMLElement>) {
  const Pl = await plotly();
  const x = a.rows.map((r) => ymDate(r.ym));
  const fmt = '.2f';
  const ytitle = { title: { text: unit, font: { size: 12 } } };

  await Pl.react(el.ma, [
    line(x, a.rows.map((r) => r.ma3), '3 個月平均', S[0], { hovertemplate: `%{y:${fmt}}` }),
    line(x, a.rows.map((r) => r.ma12), '12 個月平均', S[1], { hovertemplate: `%{y:${fmt}}` }),
  ], base({ yaxis: { ...base().yaxis, ...ytitle }, xaxis: { ...base().xaxis, hoverformat: '%Y/%m' } }), cfg);

  const months = Array.from({ length: 12 }, (_, i) => `${i + 1}月`);
  await Pl.react(el.season, a.years.map((y, k) => ({
    type: 'scatter', mode: 'lines+markers', x: months, y: a.seasonal[y], name: String(y),
    line: { color: S[k], width: k === 0 ? 3 : 2 }, marker: { size: k === 0 ? 8 : 6, color: S[k], line: { color: '#fff', width: 1.5 } },
    hovertemplate: `%{y:${fmt}}`,
  })), base({ yaxis: { ...base().yaxis, ...ytitle } }), cfg);

  await Pl.react(el.cum, [
    { type: 'scatter', mode: 'lines+markers', x: months, y: a.cumThisYear, name: `${a.curYear} 今年累增`, line: { color: S[0], width: 3 }, marker: { size: 8, line: { color: '#fff', width: 1.5 } }, hovertemplate: '%{y:.2f}%' },
    { type: 'scatter', mode: 'lines+markers', x: months, y: a.cumLastYear, name: `${a.curYear - 1} 去年累增`, line: { color: S[1], width: 2 }, marker: { size: 7, line: { color: '#fff', width: 1.5 } }, hovertemplate: '%{y:.2f}%' },
  ], base({ yaxis: { ...base().yaxis, ticksuffix: '%', zeroline: true, zerolinecolor: '#b9c4c0' } }), cfg);
}

/** 對數軸用 1-2-5 刻度 */
function logTicks(vals: (number | null)[]) {
  const v = vals.filter((x): x is number => x != null && x > 0);
  if (!v.length) return {};
  const lo = Math.min(...v), hi = Math.max(...v);
  const ticks: number[] = [];
  for (let e = Math.floor(Math.log10(lo)); e <= Math.ceil(Math.log10(hi)); e++)
    for (const m of [1, 2, 5]) { const t = m * 10 ** e; if (t >= lo * 0.8 && t <= hi * 1.25) ticks.push(t); }
  return { tickvals: ticks, ticktext: ticks.map((t) => t.toLocaleString('zh-TW', { maximumFractionDigits: 2 })) };
}

export async function trendChart(a: RevenueAnalysis, ch: RevChannel, unit: string, el: HTMLElement) {
  const Pl = await plotly();
  const x = a.rows.map((r) => ymDate(r.ym));
  const fmt = '.2f';
  await Pl.react(el, [
    ...bandTraces(x, { p2: ch.p2 as number[], p1: ch.p1 as number[], mid: ch.tl as number[], m1: ch.m1 as number[], m2: ch.m2 as number[] }, fmt)
      .map((t: any) => (t.name === '回歸中線' ? { ...t, name: '趨勢線 TL' } : t)),
    line(x, a.rows.map((r) => r.rev), '月營收', INK, { line: { width: 2 }, hovertemplate: `%{y:${fmt}}` }),
  ], base({
    yaxis: { ...base().yaxis, title: { text: ch.mode === 'log' ? `${unit}（對數刻度）` : unit, font: { size: 12 } }, type: ch.mode === 'log' ? 'log' : 'linear', ...(ch.mode === 'log' ? logTicks([...a.rows.map((r) => r.rev), ...ch.p2, ...ch.m2]) : {}) },
    xaxis: { ...base().xaxis, hoverformat: '%Y/%m' },
  }), cfg);
}

// ---------------- 技術指標 ----------------
export async function coppockChart(c: CoppockResult, el: HTMLElement) {
  const Pl = await plotly();
  const x = c.dates.map(ymDate);
  await Pl.react(el, [
    line(x, c.close, '月收盤（還原）', INK, { yaxis: 'y', hovertemplate: '%{y:.2f}' }),
    { type: 'bar', x, y: c.coppock, name: 'Coppock', yaxis: 'y2', marker: { color: c.coppock.map((v) => (v != null && v >= 0 ? UP : DOWN)) }, hovertemplate: '%{y:.2f}' },
  ], base({
    showlegend: false, bargap: 0.25,
    xaxis: { ...base().xaxis, hoverformat: '%Y/%m', anchor: 'y2' },
    yaxis: { ...base().yaxis, type: 'log', domain: [0.48, 1], title: { text: '股價（對數）', font: { size: 12 } } },
    yaxis2: { gridcolor: GRID, domain: [0, 0.42], zeroline: true, zerolinecolor: '#9aa6a2', title: { text: 'Coppock', font: { size: 12 } }, automargin: true },
  }), cfg);
}

export async function sarChart(s: SarResult, el: HTMLElement) {
  const Pl = await plotly();
  const x = s.bars.map((b) => b.date);
  const cat = s.bars.length < 400;
  await Pl.react(el, [
    {
      type: 'candlestick', x, open: s.bars.map((b) => b.open), high: s.bars.map((b) => b.high), low: s.bars.map((b) => b.low), close: s.bars.map((b) => b.close),
      name: 'K 線', increasing: { line: { color: UP, width: 1 }, fillcolor: UP }, decreasing: { line: { color: DOWN, width: 1 }, fillcolor: DOWN },
    },
    { type: 'scatter', mode: 'markers', x, y: s.sarLong, name: 'SAR 支撐（多頭）', marker: { color: S[0], size: 5 }, hovertemplate: '%{y:.2f}' },
    { type: 'scatter', mode: 'markers', x, y: s.sarShort, name: 'SAR 壓力（空頭）', marker: { color: S[1], size: 5 }, hovertemplate: '%{y:.2f}' },
  ], base({
    xaxis: { ...base().xaxis, rangeslider: { visible: false }, type: cat ? 'category' : 'date', nticks: 8 },
  }), cfg);
}

export async function biasChart(b: BiasResult, el: HTMLElement) {
  const Pl = await plotly();
  await Pl.react(el, [
    ...bandTraces(b.dates, b, '.2f'),
    line(b.dates, b.bias, '實際乖離率', INK, { hovertemplate: '%{y:.2f}%' }),
  ], base({ yaxis: { ...base().yaxis, ticksuffix: '%' } }), cfg);
}

export async function channelChart(c: ChannelResult, el: HTMLElement) {
  const Pl = await plotly();
  const price = c.mode === 'log' ? c.price.map(Math.exp) : c.price;
  await Pl.react(el, [
    ...bandTraces(c.dates, c.priceBands, '.2f'),
    line(c.dates, price, '收盤價（還原）', INK, { hovertemplate: '%{y:.2f}' }),
  ], base({ yaxis: { ...base().yaxis, type: c.mode === 'log' ? 'log' : 'linear' } }), cfg);
}
