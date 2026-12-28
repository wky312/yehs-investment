// Plotly 圖表（延遲載入）。顏色每次繪圖時從 CSS 變數讀取，切換主題後重畫即可。
import type { RevenueAnalysis, RevChannel } from './calc/revenue';
import type { CoppockResult, SarResult, BiasResult, ChannelResult } from './calc/technicals';

let P: any = null;
export async function plotly() {
  if (!P) P = (await import('plotly.js-dist-min')).default;
  return P;
}

/** 讀取目前主題的色值 */
function theme() {
  const cs = getComputedStyle(document.documentElement);
  const g = (n: string) => cs.getPropertyValue('--' + n).trim();
  return {
    ink: g('ink'), ink2: g('ink2'), rule: g('rule'), surface: g('surface'), accent: g('accent'),
    up: g('up'), down: g('down'), s2: g('s2'), s3: g('s3'), s4: g('s4'), s5: g('s5'),
    band1: g('band1'), band2: g('band2'),
  };
}
type Th = ReturnType<typeof theme>;

const FONT = "'IBM Plex Sans','Noto Sans TC','PingFang TC','Microsoft JhengHei',sans-serif";
function base(t: Th, extra: any = {}) {
  const { xaxis = {}, yaxis = {}, ...rest } = extra;
  return {
    font: { family: FONT, size: 12, color: t.ink2 },
    paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)',
    margin: { l: 56, r: 16, t: 8, b: 36 },
    hovermode: 'x unified',
    hoverlabel: { bgcolor: t.surface, bordercolor: t.rule, font: { color: t.ink, family: FONT } },
    legend: { orientation: 'h', x: 0, y: 1.14, font: { size: 12, color: t.ink2 }, bgcolor: 'rgba(0,0,0,0)' },
    xaxis: { gridcolor: t.rule, linecolor: t.rule, tickcolor: t.rule, zeroline: false, ...xaxis },
    yaxis: { gridcolor: t.rule, zeroline: false, zerolinecolor: t.s4, automargin: true, ...yaxis },
    dragmode: 'pan',
    ...rest,
  };
}
const cfg = { responsive: true, displaylogo: false, scrollZoom: false, modeBarButtonsToRemove: ['lasso2d', 'select2d', 'autoScale2d'] };

const line = (x: any[], y: any[], name: string, color: string, o: any = {}) => {
  const { line: l, ...rest } = o;
  return { type: 'scatter', mode: 'lines', x, y, name, connectgaps: false, ...rest, line: { color, width: 2, ...l } };
};

/** 標準差色帶（±2SD 在下、±1SD 在上）＋回歸中線；hover 仍看得到四個數值 */
function bandTraces(t: Th, x: any[], b: { p2: any[]; p1: any[]; mid: any[]; m1: any[]; m2: any[] }, fmt: string, midName = '回歸中線') {
  const edge = (y: any[], name: string, fill: string | null, color: string, show: boolean, group: string) => ({
    type: 'scatter', mode: 'lines', x, y, name, legendgroup: group, showlegend: show,
    line: { width: 0, color }, fill: fill ? 'tonexty' : 'none', fillcolor: color, hovertemplate: `%{y:${fmt}}`,
  });
  return [
    edge(b.m2, '-2SD', null, t.band2, false, 'sd2'),
    edge(b.p2, '+2SD', 'fill', t.band2, false, 'sd2'),
    edge(b.m1, '-1SD', null, t.band1, false, 'sd1'),
    edge(b.p1, '+1SD', 'fill', t.band1, false, 'sd1'),
    // 圖例用的假色塊
    { type: 'scatter', mode: 'markers', x: [null], y: [null], name: '±1SD', legendgroup: 'sd1', marker: { color: t.band1, size: 12, symbol: 'square' }, hoverinfo: 'skip' },
    { type: 'scatter', mode: 'markers', x: [null], y: [null], name: '±2SD', legendgroup: 'sd2', marker: { color: t.band2, size: 12, symbol: 'square' }, hoverinfo: 'skip' },
    line(x, b.mid, midName, t.s3, { line: { dash: 'dash', width: 1.5 }, hovertemplate: `%{y:${fmt}}` }),
  ];
}

const ymDate = (ym: string) => ym + '-01';

// ---------------- 月營收 ----------------
export async function revCharts(a: RevenueAnalysis, unit: string, el: Record<string, HTMLElement>) {
  const Pl = await plotly();
  const t = theme();
  const x = a.rows.map((r) => ymDate(r.ym));
  const fmt = '.2f';
  const ytitle = { title: { text: unit, font: { size: 12 } } };

  await Pl.react(el.ma, [
    line(x, a.rows.map((r) => r.ma12), '12 個月平均', t.s2, { hovertemplate: `%{y:${fmt}}` }),
    line(x, a.rows.map((r) => r.ma3), '3 個月平均', t.accent, { line: { width: 2.5 }, hovertemplate: `%{y:${fmt}}` }),
  ], base(t, { yaxis: ytitle, xaxis: { hoverformat: '%Y/%m' }, legend: { ...base(t).legend, traceorder: 'reversed' } }), cfg);

  const months = Array.from({ length: 12 }, (_, i) => `${i + 1}月`);
  const yc = [t.accent, t.s2, t.s3, t.s4, t.s5];
  const season = a.years.slice(0, 3).map((y, k) => ({ // 只畫近 3 年，線少比較好讀
    type: 'scatter', mode: k === 0 ? 'lines+markers' : 'lines', x: months, y: a.seasonal[y], name: String(y),
    line: { color: yc[k], width: k === 0 ? 3 : 2 }, marker: { size: 8, color: yc[k], line: { color: t.surface, width: 1.5 } },
    hovertemplate: `%{y:${fmt}}`,
  }));
  await Pl.react(el.season, [...season].reverse(), base(t, { yaxis: ytitle, legend: { ...base(t).legend, traceorder: 'reversed' } }), cfg);

  await Pl.react(el.cum, [
    { type: 'scatter', mode: 'lines+markers', x: months, y: a.cumLastYear, name: `${a.curYear - 1} 去年累增`, line: { color: t.s2, width: 2 }, marker: { size: 7, color: t.s2, line: { color: t.surface, width: 1.5 } }, hovertemplate: '%{y:.2f}%' },
    { type: 'scatter', mode: 'lines+markers', x: months, y: a.cumThisYear, name: `${a.curYear} 今年累增`, line: { color: t.accent, width: 3 }, marker: { size: 8, color: t.accent, line: { color: t.surface, width: 1.5 } }, hovertemplate: '%{y:.2f}%' },
  ], base(t, { yaxis: { ticksuffix: '%', zeroline: true }, legend: { ...base(t).legend, traceorder: 'reversed' } }), cfg);
}

/** 對數軸用 1-2-5 刻度 */
function logTicks(vals: (number | null)[]) {
  const v = vals.filter((x): x is number => x != null && x > 0);
  if (!v.length) return {};
  const lo = Math.min(...v), hi = Math.max(...v);
  const ticks: number[] = [];
  for (let e = Math.floor(Math.log10(lo)); e <= Math.ceil(Math.log10(hi)); e++)
    for (const m of [1, 2, 5]) { const tk = m * 10 ** e; if (tk >= lo * 0.8 && tk <= hi * 1.25) ticks.push(tk); }
  return { tickvals: ticks, ticktext: ticks.map((tk) => tk.toLocaleString('zh-TW', { maximumFractionDigits: 2 })) };
}

export async function trendChart(a: RevenueAnalysis, ch: RevChannel, unit: string, el: HTMLElement) {
  const Pl = await plotly();
  const t = theme();
  const x = a.rows.map((r) => ymDate(r.ym));
  const fmt = '.2f';
  await Pl.react(el, [
    ...bandTraces(t, x, { p2: ch.p2, p1: ch.p1, mid: ch.tl, m1: ch.m1, m2: ch.m2 }, fmt, '趨勢線 TL'),
    line(x, a.rows.map((r) => r.rev), '月營收', t.accent, { line: { width: 2.5 }, hovertemplate: `%{y:${fmt}}` }),
  ], base(t, {
    yaxis: {
      title: { text: ch.mode === 'log' ? `${unit}（對數刻度）` : unit, font: { size: 12 } }, type: ch.mode === 'log' ? 'log' : 'linear',
      ...(ch.mode === 'log' ? logTicks([...a.rows.map((r) => r.rev), ...ch.p2, ...ch.m2]) : {}),
    },
    xaxis: { hoverformat: '%Y/%m' },
  }), cfg);
}

// ---------------- 技術指標 ----------------
export async function coppockChart(c: CoppockResult, el: HTMLElement) {
  const Pl = await plotly();
  const t = theme();
  const x = c.dates.map(ymDate);
  await Pl.react(el, [
    line(x, c.close, '月收盤（還原）', t.accent, { yaxis: 'y', line: { width: 2.5 }, hovertemplate: '%{y:.2f}' }),
    { type: 'bar', x, y: c.coppock, name: 'Coppock', yaxis: 'y2', marker: { color: c.coppock.map((v) => (v != null && v >= 0 ? t.up : t.down)) }, hovertemplate: '%{y:.2f}' },
  ], base(t, {
    showlegend: false, bargap: 0.25,
    xaxis: { hoverformat: '%Y/%m', anchor: 'y2' },
    yaxis: { type: 'log', domain: [0.48, 1], title: { text: '股價（對數）', font: { size: 12 } } },
    yaxis2: { gridcolor: t.rule, domain: [0, 0.42], zeroline: true, zerolinecolor: t.s4, title: { text: 'Coppock', font: { size: 12 } }, automargin: true },
  }), cfg);
}

export type SarView = '3m' | 'ytd' | 'all';
/** SAR K 線：預設只顯示近 3 個月，可切換或拖曳往前看；平移時 Y 軸自動貼合可見範圍 */
export async function sarChart(s: SarResult, el: HTMLElement, view: SarView) {
  const Pl = await plotly();
  const t = theme();
  const x = s.bars.map((b) => b.date);
  const n = x.length;
  const last = x[n - 1];
  const back3m = (() => { const d = new Date(last + 'T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() - 3); return d.toISOString().slice(0, 10); })();
  const cut = view === '3m' ? back3m : view === 'ytd' ? `${last.slice(0, 4)}-01-01` : '';
  let i0 = cut ? x.findIndex((d) => d >= cut) : 0;
  if (i0 < 0 || n - i0 < 5) i0 = Math.max(0, n - 60);
  const yRange = (a: number, b: number) => {
    const lo = Math.max(0, Math.floor(a)), hi = Math.min(n - 1, Math.ceil(b));
    let mn = Infinity, mx = -Infinity;
    for (let i = lo; i <= hi; i++) {
      const bar = s.bars[i];
      const sv = s.sarLong[i] ?? s.sarShort[i];
      mn = Math.min(mn, bar.low, sv ?? Infinity);
      mx = Math.max(mx, bar.high, sv ?? -Infinity);
    }
    const pad = (mx - mn) * 0.05 || mx * 0.02;
    return [mn - pad, mx + pad];
  };
  await Pl.react(el, [
    {
      type: 'candlestick', x, open: s.bars.map((b) => b.open), high: s.bars.map((b) => b.high), low: s.bars.map((b) => b.low), close: s.bars.map((b) => b.close),
      name: 'K 線', increasing: { line: { color: t.up, width: 1 }, fillcolor: t.up }, decreasing: { line: { color: t.down, width: 1 }, fillcolor: t.down },
    },
    { type: 'scatter', mode: 'markers', x, y: s.sarLong, name: 'SAR 支撐（多頭）', marker: { color: t.accent, size: 6 }, hovertemplate: '%{y:.2f}' },
    { type: 'scatter', mode: 'markers', x, y: s.sarShort, name: 'SAR 壓力（空頭）', marker: { color: t.s2, size: 6 }, hovertemplate: '%{y:.2f}' },
  ], base(t, {
    xaxis: { rangeslider: { visible: false }, type: 'category', nticks: 8, range: [i0 - 0.5, n - 0.5] },
    yaxis: { range: yRange(i0, n - 1) },
  }), cfg);
  const div = el as any;
  div.removeAllListeners?.('plotly_relayout');
  div.on('plotly_relayout', (ev: any) => {
    let r: [number, number] | null = null;
    if (ev['xaxis.range[0]'] != null) r = [ev['xaxis.range[0]'], ev['xaxis.range[1]']];
    else if (Array.isArray(ev['xaxis.range'])) r = [ev['xaxis.range'][0], ev['xaxis.range'][1]];
    else if (ev['xaxis.autorange']) r = [0, n - 1];
    if (r) Pl.relayout(el, { 'yaxis.range': yRange(r[0], r[1]) });
  });
}

export async function biasChart(b: BiasResult, el: HTMLElement) {
  const Pl = await plotly();
  const t = theme();
  await Pl.react(el, [
    ...bandTraces(t, b.dates, b, '.2f'),
    line(b.dates, b.bias, '實際乖離率', t.accent, { line: { width: 2.5 }, hovertemplate: '%{y:.2f}%' }),
  ], base(t, { yaxis: { ticksuffix: '%' } }), cfg);
}

export async function channelChart(c: ChannelResult, el: HTMLElement) {
  const Pl = await plotly();
  const t = theme();
  const price = c.mode === 'log' ? c.price.map(Math.exp) : c.price;
  await Pl.react(el, [
    ...bandTraces(t, c.dates, c.priceBands, '.2f'),
    line(c.dates, price, '收盤價（還原）', t.accent, { line: { width: 2.5 }, hovertemplate: '%{y:.2f}' }),
  ], base(t, { yaxis: { type: c.mode === 'log' ? 'log' : 'linear' } }), cfg);
}
