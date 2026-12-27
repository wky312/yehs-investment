import './style.css';
import { analyzeRevenue, revenueChannel, type ChannelMode, type MonthRev, type RevenueAnalysis } from './calc/revenue';
import { adjustBars, resample, coppock, parabolicSar, biasRegression, regressionChannel, type Bar } from './calc/technicals';
import { revenueItems, techItems, verdict, type Item } from './calc/summary';
import { revCharts, trendChart, coppockChart, sarChart, biasChart, channelChart, type SarView } from './charts';

// ---------- 資料 ----------
interface Stock { id: string; name: string; market: string; industry: string }
const MARKET: Record<string, string> = { twse: '上市', tpex: '上櫃', emerging: '興櫃' };

async function api(kind: string, id = '', start = '') {
  const q = new URLSearchParams({ kind });
  if (id) q.set('id', id);
  if (start) q.set('start', start);
  const r = await fetch(`/api/finmind?${q}`);
  const body = await r.json().catch(() => ({ error: '伺服器回應格式錯誤' }));
  if (!r.ok) throw new Error(body.error || '查詢失敗');
  return body.data as any[];
}

let stocks: Stock[] = [];
async function loadStocks() {
  const KEY = 'stock-info-v1';
  try {
    const c = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (c && Date.now() - c.t < 86400000) { stocks = c.d; return; }
  } catch { /* ignore */ }
  stocks = await api('info');
  try { localStorage.setItem(KEY, JSON.stringify({ t: Date.now(), d: stocks })); } catch { /* quota */ }
}

// ---------- 小工具 ----------
const $ = <T extends HTMLElement = HTMLElement>(s: string, root: ParentNode = document) => root.querySelector(s) as T;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const pctCell = (v: number | null, d = 2) =>
  v == null ? '<td>–</td>' : `<td class="${v > 0 ? 'up' : v < 0 ? 'down' : ''}">${v > 0 ? '+' : ''}${v.toFixed(d)}%</td>`;
const num = (v: number | null, d = 2) => (v == null ? '–' : v.toLocaleString('zh-TW', { minimumFractionDigits: d, maximumFractionDigits: d }));
const addMonths = (ym: string, n: number) => {
  const [y, m] = ym.split('-').map(Number);
  const t = y * 12 + m - 1 + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
};
const minusYears = (d: string, n: number) => `${Number(d.slice(0, 4)) - n}${d.slice(4)}`;

function setStatus(msg: string, err = false) {
  const s = $('#status');
  s.hidden = !msg;
  s.textContent = msg;
  s.classList.toggle('err', err);
}

// ---------- 主題 ----------
const themeBtn = $<HTMLButtonElement>('#theme');
const SUN = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"></circle><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.5 1.5M16.9 16.9l1.5 1.5M5.6 18.4l1.5-1.5M16.9 7.1l1.5-1.5"></path></svg>';
const MOON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"></path></svg>';
const curTheme = () => (document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark');
function paintThemeBtn() {
  const dark = curTheme() === 'dark';
  // 按鈕顯示「將切換到的模式」
  themeBtn.innerHTML = dark ? `${SUN}亮色` : `${MOON}深色`;
  themeBtn.setAttribute('aria-label', dark ? '切換到亮色模式' : '切換到深色模式');
}
paintThemeBtn();
themeBtn.addEventListener('click', () => {
  const next = curTheme() === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  try { localStorage.setItem('theme', next); } catch { /* ignore */ }
  paintThemeBtn();
  if (!ctx) return;
  // 只重畫看得到的分頁；隱藏的那頁切過去時再畫（隱藏時量不到寬度）
  if ($('#tab-tech').hidden) { drawRev(ctx); techDrawn = false; }
  else { drawTech(true); revDirty = true; }
});

// ---------- 自動完成 ----------
const input = $<HTMLInputElement>('#sid');
const sugg = $<HTMLUListElement>('#sugg');
let active = -1;
function matches(q: string) {
  q = q.trim().toUpperCase();
  if (!q) return [];
  const a = stocks.filter((s) => s.id.startsWith(q));
  const b = stocks.filter((s) => !s.id.startsWith(q) && s.name.toUpperCase().includes(q));
  return [...a, ...b].slice(0, 12);
}
function renderSugg() {
  const list = matches(input.value);
  active = -1;
  sugg.hidden = !list.length;
  sugg.innerHTML = list
    .map((s, i) => `<li role="option" data-id="${s.id}" data-i="${i}"><span class="code">${s.id}</span><span>${esc(s.name)}</span><span class="mk">${MARKET[s.market] ?? ''}・${esc(s.industry)}</span></li>`)
    .join('');
}
input.addEventListener('input', renderSugg);
input.addEventListener('keydown', (e) => {
  const items = [...sugg.querySelectorAll('li')];
  if (!items.length || sugg.hidden) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    active = (active + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    items.forEach((li, i) => li.setAttribute('aria-selected', String(i === active)));
  } else if (e.key === 'Enter' && active >= 0) {
    e.preventDefault();
    input.value = items[active].dataset.id!;
    sugg.hidden = true;
    submit();
  } else if (e.key === 'Escape') sugg.hidden = true;
});
sugg.addEventListener('mousedown', (e) => {
  const li = (e.target as HTMLElement).closest('li');
  if (!li) return;
  e.preventDefault();
  input.value = li.dataset.id!;
  sugg.hidden = true;
  submit();
});
input.addEventListener('blur', () => setTimeout(() => (sugg.hidden = true), 100));

function resolve(q: string): Stock | null {
  q = q.trim().toUpperCase();
  return stocks.find((s) => s.id === q) ?? stocks.find((s) => s.name.toUpperCase() === q) ?? matches(q)[0] ?? null;
}

// ---------- 查詢 ----------
const form = $<HTMLFormElement>('#q');
const fromEl = $<HTMLInputElement>('#from');
form.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
function submit() {
  const st = resolve(input.value);
  if (!st) { $('#result').hidden = true; setStatus(`找不到「${input.value}」。請輸入 4 碼股票代號或公司名稱。`, true); return; }
  input.value = st.id;
  const from = fromEl.value || '2015-01';
  history.pushState(null, '', `?id=${st.id}&from=${from}`);
  run(st, from);
}
window.addEventListener('popstate', boot);

interface Ctx {
  st: Stock; from: string; unit: string; a: RevenueAnalysis; bars: Bar[]; end: string;
}
let ctx: Ctx | null = null;
let seq = 0;

async function run(st: Stock, from: string) {
  const my = ++seq;
  const go = $<HTMLButtonElement>('#go');
  go.disabled = true;
  $('#empty').hidden = true;
  $('#result').hidden = true;
  setStatus(`正在抓取 ${st.id} ${st.name} 的月營收與股價…`);
  try {
    const today = new Date().toISOString().slice(0, 10);
    const [rev, px, dv] = await Promise.all([
      api('revenue', st.id, addMonths(from, -12) + '-01'),
      api('price', st.id, minusYears(today, 22)),
      api('dividend', st.id, '2000-01-01'),
    ]);
    if (my !== seq) return;
    if (!rev.length) throw new Error(`${st.id} ${st.name} 在 ${from.replace('-', '/')} 之後沒有月營收資料。`);
    // 去掉最前面營收為 0 的月份（尚未營運），從第一筆實際營收起算
    while (rev.length && !(rev[0][1] > 0)) rev.shift();
    if (!rev.length) throw new Error(`${st.id} ${st.name} 尚無實際營收資料。`);
    const max = Math.max(...rev.map((r: any) => r[1]));
    const [div, unit] = max >= 1e9 ? [1e8, '億元'] : [1e6, '百萬元'];
    const months: MonthRev[] = rev.map((r: any) => ({ ym: r[0], rev: r[1] / div }));
    const a = analyzeRevenue(months, from);
    const raw: Bar[] = px.map((r: any) => ({ date: r[0], open: r[1], high: r[2], low: r[3], close: r[4] }));
    const bars = adjustBars(raw, dv.map((d: any) => ({ date: d[0], before: d[1], after: d[2] })));
    ctx = { st, from, unit, a, bars, end: bars.length ? bars[bars.length - 1].date : today };
    setStatus('');
    render(ctx);
  } catch (e: any) {
    if (my === seq) setStatus(e.message || '查詢失敗', true);
  } finally {
    if (my === seq) go.disabled = false;
  }
}

// ---------- 技術指標參數 ----------
const T = {
  sarPeriod: 'D' as 'D' | 'W' | 'M', sarView: '3m' as SarView, afStart: 0.02, afMax: 0.2, tol: 1,
  biasMa: 260, biasStart: '',
  chStart: '2022-10-03', chMode: 'diff' as 'diff' | 'log',
};

function computeTech(c: Ctx) {
  const { bars, end } = c;
  const cop = bars.length > 30 ? coppock(bars.filter((b) => b.date >= minusYears(end, 20))) : null;
  const sarBack = { D: 1, W: 3, M: 5 }[T.sarPeriod];
  const sarBars = resample(bars.filter((b) => b.date >= minusYears(end, sarBack)), T.sarPeriod);
  const sar = sarBars.length > 5 ? parabolicSar(sarBars, T.afStart, T.afMax, T.tol) : null;
  const bias = biasRegression(bars, T.biasMa, T.biasStart || minusYears(end, 5));
  const ch = regressionChannel(bars, T.chStart, T.chMode);
  return { cop, sar, bias, ch };
}

// ---------- 版面 ----------
const WORD = { good: '佳', mid: '中性', bad: '留意' } as const;
function reportRows(items: Item[]) {
  return items.map((x) => `
    <div class="tile">
      <div class="t-top"><span class="nm">${esc(x.name)}</span><span class="tag ${x.level}">${WORD[x.level]}</span></div>
      <div class="val">${esc(x.value)}</div>
      <div class="note">${esc(x.note)}</div>
    </div>`).join('');
}
function subtotalTile(items: Item[]) {
  const n = (l: Item['level']) => items.filter((x) => x.level === l).length;
  const [g, m, b] = [n('good'), n('mid'), n('bad')];
  const parts = [m ? `${m} 項中性` : '', b ? `${b} 項需要留意` : ''].filter(Boolean);
  const note = b ? parts.join('，') : `${parts.length ? parts[0] + '，' : ''}沒有需要留意的項目`;
  return `<div class="tile sum-tile">
      <div class="t-top"><span class="nm">營收小計</span><span class="tag sum">小計</span></div>
      <div class="val">${items.length} 項中 ${g} 項佳</div>
      <div class="note">${note}</div>
    </div>`;
}
const revTiles = (items: Item[]) => reportRows(items) + subtotalTile(items);

const CHEV = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3l5 5-5 5"></path></svg>';

function render(c: Ctx) {
  const { st, a, unit } = c;
  // 摘要固定用預設參數，避免使用者調技術圖參數時摘要跟著跳
  const d = (() => {
    const save = { ...T };
    Object.assign(T, { sarPeriod: 'D', afStart: 0.02, afMax: 0.2, tol: 1, biasMa: 260, biasStart: '', chStart: '2022-10-03', chMode: 'diff' });
    const r = computeTech(c);
    Object.assign(T, save);
    return r;
  })();
  const ri = revenueItems(a, unit, revenueChannel(a.rows, revMode));
  const ti = techItems(d.cop, d.sar, d.bias, d.ch);
  const v = verdict(ri, ti, a, d.sar, d.ch);
  const L = a.latest!;
  const first = a.rows[0];
  const lastClose = c.bars.length ? c.bars[c.bars.length - 1] : null;

  const el = $('#result');
  el.innerHTML = `
    <section class="head">
      <div>
        <div class="kick"><span>${esc(MARKET[st.market] ?? st.market)}</span><span aria-hidden="true">／</span><span>${esc(st.industry)}</span></div>
        <h1>${esc(st.name)}<small>${st.id}</small></h1>
      </div>
      ${lastClose ? `<div><div class="kick">收盤（${lastClose.date}）</div><div class="px">${lastClose.close.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div></div>` : ''}
      <div class="verdict-box">
        <p class="verdict">${esc(v)}</p>
        <p class="verdict-sub">營收資料 ${first.ym.replace('-', '/')}–${L.ym.replace('-', '/')}，共 ${a.rows.length} 個月${first.ym > c.from ? '（此股最早公告月起）' : ''}。僅供研究參考，非投資建議。</p>
      </div>
    </section>
    <section class="report" aria-label="指標摘要">
      <div class="grp rev"><div class="grp-h"><h2>營收狀況</h2><span>截至 ${L.ym.replace('-', '/')}</span></div><div class="tiles">${revTiles(ri)}</div></div>
      <div class="grp tech"><div class="grp-h"><h2>技術面</h2><span>日線 SAR、年線乖離、2022/10/03 起通道</span></div>${ti.length ? `<div class="tiles">${reportRows(ti)}</div>` : '<p class="tab-note">股價資料不足，無法計算。</p>'}</div>
    </section>
    <nav class="tabs" role="tablist">
      <button type="button" role="tab" aria-selected="true" data-tab="rev">月營收分析</button>
      <button type="button" role="tab" aria-selected="false" data-tab="tech">技術指標</button>
    </nav>
    <section id="tab-rev">
      <div class="grid2">
        <div class="panel"><h3>營收均線：3 個月 vs 12 個月</h3><p class="desc">3 個月均在 12 個月均之上，代表近期營收動能高於過去一年平均。單位：${unit}。</p><div class="chart" id="c-ma"></div></div>
        <div class="panel"><h3>月營收與長期趨勢通道</h3>
          <div class="ctrls"><span class="seg" id="rev-mode"><button type="button" data-v="linear">線性回歸</button><button type="button" data-v="log">對數回歸</button></span></div>
          <p class="desc" id="trend-desc"></p><div class="chart" id="c-trend"></div><div class="stats" id="s-trend"></div></div>
        <div class="panel"><h3>季節性：近 ${a.years.length} 年各月營收</h3><p class="desc">同一個月份跨年比較，看淡旺季與今年是否超越往年。單位：${unit}。</p><div class="chart" id="c-season"></div></div>
        <div class="panel"><h3>營收同期累增：今年 vs 去年</h3><p class="desc">每個月份的「年初至今累計營收」相對前一年同期的成長率。</p><div class="chart" id="c-cum"></div></div>
      </div>
      <div class="panel stack"><h3>營收總表</h3><p class="desc">單位：${unit}。累增＝年初至該月累計營收的年增率；年成長＝全年合計相對前一年。</p>
        ${cagrBlock(a)}
        <div class="tbl-wrap">${matrixTable(a)}</div>
      </div>
      <div class="panel stack detail">
        <div class="detail-h">
          <button type="button" class="detail-toggle" id="detail-toggle" aria-expanded="false" aria-controls="detail-tbl">${CHEV}逐月明細（${a.rows.length} 筆）</button>
          <button type="button" class="btn-ghost" id="csv">下載 CSV</button>
        </div>
        <div class="detail-tbl" id="detail-tbl" hidden></div>
      </div>
    </section>
    <section id="tab-tech" hidden>
      <p class="tab-note">股價為 FinMind 日成交資料，依除權息參考價向前還原；最新資料日 ${c.end}。</p>
      <div class="grid1">
        <div class="panel"><h3>Coppock 估波指標（月線，近 20 年）</h3><p class="desc">WMA(10) of (ROC14 + ROC11)。由負轉正、且從低點翻揚，常被視為長線買點。</p>
          <div class="chart tall" id="c-cop"></div><div class="stats" id="s-cop"></div></div>
        <div class="panel"><h3>SAR 趨勢追蹤（K 線）</h3>
          <div class="ctrls">
            <span class="seg" id="sar-period"><button type="button" data-v="D">日線</button><button type="button" data-v="W">週線</button><button type="button" data-v="M">月線</button></span>
            <span class="seg" id="sar-view"><button type="button" data-v="3m">近 3 個月</button><button type="button" data-v="ytd">年初至今</button><button type="button" data-v="all">全部</button></span>
            <label>AF 起始 <input type="number" id="af-start" step="0.01" min="0.01" max="0.1" value="0.02"></label>
            <label>AF 上限 <input type="number" id="af-max" step="0.01" min="0.1" max="0.5" value="0.2"></label>
            <label>容錯 % <input type="number" id="sar-tol" step="0.5" min="0" max="5" value="1"></label>
          </div>
          <p class="desc" id="sar-desc"></p>
          <div class="chart tall" id="c-sar"></div><div class="stats" id="s-sar"></div></div>
        <div class="panel"><h3>乖離率線性回歸</h3>
          <div class="ctrls">
            <span class="seg" id="bias-ma"><button type="button" data-v="100">100 日均線</button><button type="button" data-v="260">260 日均線</button></span>
            <label>起始日 <input type="date" id="bias-start"></label>
          </div>
          <p class="desc">乖離率＝收盤價相對均線的偏離 %，再對時間做回歸，看目前偏熱或偏冷。</p>
          <div class="chart" id="c-bias"></div><div class="stats" id="s-bias"></div></div>
        <div class="panel"><h3>股價回歸通道</h3>
          <div class="ctrls">
            <span class="seg" id="ch-start"><button type="button" data-v="2020-03-02">2020/03/02</button><button type="button" data-v="2022-10-03">2022/10/03</button><button type="button" data-v="2025-04-01">2025/04/01</button></span>
            <label>自訂起點 <input type="date" id="ch-custom"></label>
            <span class="seg" id="ch-mode"><button type="button" data-v="diff">等差</button><button type="button" data-v="log">等比</button></span>
          </div>
          <p class="desc">從起點到最新一日的收盤價做線性（等差）或對數（等比）回歸，±1、±2 個標準差為通道。</p>
          <div class="chart tall" id="c-ch"></div><div class="stats" id="s-ch"></div></div>
      </div>
    </section>`;
  el.hidden = false;
  document.title = `${st.id} ${st.name}｜個股體檢`;

  // 分頁
  el.querySelectorAll<HTMLButtonElement>('.tabs button').forEach((b) =>
    b.addEventListener('click', () => {
      el.querySelectorAll('.tabs button').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
      const tech = b.dataset.tab === 'tech';
      $('#tab-rev').hidden = tech;
      $('#tab-tech').hidden = !tech;
      if (tech) drawTech(); // 隱藏時 Plotly 量不到寬度，切換時才畫
      else if (revDirty) drawRev(c);
    }));

  const tg = $<HTMLButtonElement>('#detail-toggle');
  const box = $('#detail-tbl');
  tg.addEventListener('click', () => {
    const open = tg.getAttribute('aria-expanded') !== 'true';
    tg.setAttribute('aria-expanded', String(open));
    if (open && !box.innerHTML) box.innerHTML = detailTable(a);
    box.hidden = !open;
  });
  $('#csv').addEventListener('click', (e) => { e.preventDefault(); downloadCsv(c); });
  document.querySelectorAll<HTMLButtonElement>('#rev-mode button').forEach((b) =>
    b.addEventListener('click', () => {
      revMode = b.dataset.v as ChannelMode;
      try { localStorage.setItem('rev-mode', revMode); } catch { /* ignore */ }
      drawTrend(c, true);
    }));
  drawRev(c);
  bindTech();
  techDrawn = false;
}

let revDirty = false;
function drawRev(c: Ctx) {
  revDirty = false;
  revCharts(c.a, c.unit, { ma: $('#c-ma'), season: $('#c-season'), cum: $('#c-cum') });
  drawTrend(c, false);
}

let revMode: ChannelMode = (localStorage.getItem('rev-mode') as ChannelMode) === 'log' ? 'log' : 'linear';

function drawTrend(c: Ctx, refreshSummary: boolean) {
  const lin = revenueChannel(c.a.rows, 'linear');
  const lg = revenueChannel(c.a.rows, 'log');
  const ch = revMode === 'log' ? lg : lin;
  segSync('rev-mode', revMode);
  $('#trend-desc').textContent = revMode === 'log'
    ? '對 ln(月營收) 做回歸＝假設營收以固定「成長率」複利成長；±1、±2 個標準差是等比例的波動帶，適合長期高成長股。'
    : '對月營收做線性回歸＝假設每月固定「增加金額」；±1、±2 個標準差畫出正常波動範圍（與 Excel 相同）。';
  trendChart(c.a, ch, c.unit, $('#c-trend'));
  const pct = (v: number | null, d = 1) => (v == null ? '–' : v.toFixed(d) + '%');
  const r2 = (v: number | null) => (v == null ? '–' : v.toFixed(2));
  const better = lin.oosMape != null && lg.oosMape != null ? (lg.oosMape < lin.oosMape ? '對數' : '線性') : null;
  $('#s-trend').innerHTML = stat([
    ['目前位置', ch.z == null ? '–' : `${ch.z >= 0 ? '+' : ''}${ch.z.toFixed(2)}σ`],
    [revMode === 'log' ? '趨勢月成長率' : '趨勢每月增加', revMode === 'log' ? pct(ch.monthlyGrowth, 2) : `${num(ch.monthlyGrowth)} ${c.unit}`],
    ['擬合度 R²（線性／對數）', `${r2(lin.r2)}／${r2(lg.r2)}`],
    ['預測最近 12 個月誤差（線性／對數）', `${pct(lin.oosMape)}／${pct(lg.oosMape)}${better ? `，${better}較準` : ''}`],
  ]);
  if (refreshSummary) {
    const tiles = document.querySelectorAll('.grp.rev .tile');
    const items = revenueItems(c.a, c.unit, ch);
    const idx = items.findIndex((x) => x.name.startsWith('營收趨勢通道'));
    if (idx >= 0) tiles[idx].outerHTML = reportRows([items[idx]]);
    const sum = document.querySelector('.grp.rev .sum-tile');
    if (sum) sum.outerHTML = subtotalTile(items);
  }
}

function cagrBlock(a: RevenueAnalysis) {
  return `<div class="cagr">${a.cagr.map((x) => `<div><span>${x.label} CAGR</span><b>${x.rate == null ? '–' : (x.rate * 100).toFixed(2) + '%'}</b><span>${x.rate == null ? '資料不足' : `${x.startYm.replace('-', '/')} → ${x.endYm.replace('-', '/')}，12M 均 ${num(x.start)} → ${num(x.end)}`}</span></div>`).join('')}</div>`;
}

function matrixTable(a: RevenueAnalysis) {
  const ys = a.years;
  const head = `<thead><tr><th scope="col">月份</th><th scope="col">${a.curYear} 今年累增</th><th scope="col">${a.curYear - 1} 去年累增</th>${ys.map((y) => `<th scope="col">${y}</th>`).join('')}</tr></thead>`;
  const L = a.latest!;
  const body = Array.from({ length: 12 }, (_, m) => `<tr><th scope="row">${m + 1} 月</th>${pctCell(a.cumThisYear[m])}${pctCell(a.cumLastYear[m])}${ys
    .map((y) => `<td class="${y === L.year && m + 1 === L.month ? 'now' : ''}">${num(a.seasonal[y][m])}</td>`).join('')}</tr>`).join('');
  const sum = `<tfoot><tr><th scope="row">年成長</th><td></td><td></td>${ys.map((y) => pctCell(a.annualGrowth[y])).join('')}</tr></tfoot>`;
  return `<table class="mx">${head}<tbody>${body}</tbody>${sum}</table>`;
}

function detailTable(a: RevenueAnalysis) {
  const rows = [...a.rows].reverse().map((r) => `<tr><th scope="row">${r.ym.replace('-', '/')}</th><td>${num(r.rev)}</td>${pctCell(r.mom)}${pctCell(r.yoy)}${pctCell(r.cumYoy)}<td>${num(r.ma3)}</td><td>${num(r.ma12)}</td><td>${r.doubleUp ? '雙增' : ''}</td><td>${r.newHigh ? '新高' : ''}</td></tr>`).join('');
  return `<table class="mx"><thead><tr><th scope="col">年月</th><th scope="col">營收</th><th scope="col">月增</th><th scope="col">年增</th><th scope="col">累計年增</th><th scope="col">3M 均</th><th scope="col">12M 均</th><th scope="col">雙增</th><th scope="col">創新高</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function downloadCsv(c: Ctx) {
  const f = (v: number | null) => (v == null ? '' : v.toFixed(4));
  const lines = [`年月,營收(${c.unit}),MOM%,YOY%,累計YOY%,雙增,創新高,3M營收,12M營收,TL,TL+2SD,TL+1SD,TL-1SD,TL-2SD`,
    ...c.a.rows.map((r) => [r.ym, f(r.rev), f(r.mom), f(r.yoy), f(r.cumYoy), r.doubleUp ? 1 : 0, r.newHigh ? 1 : 0, f(r.ma3), f(r.ma12), f(r.tl), f(r.p2), f(r.p1), f(r.m1), f(r.m2)].join(','))];
  const blob = new Blob(['\ufeff' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `${c.st.id}_${c.st.name}_月營收.csv`;
  link.click();
  URL.revokeObjectURL(link.href);
}

// ---------- 技術分頁 ----------
let techDrawn = false;
function segSync(id: string, v: string) {
  document.querySelectorAll<HTMLButtonElement>(`#${id} button`).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === v)));
}
function bindTech() {
  const seg = (id: string, fn: (v: string) => void) =>
    document.querySelectorAll<HTMLButtonElement>(`#${id} button`).forEach((b) => b.addEventListener('click', () => { fn(b.dataset.v!); drawTech(true); }));
  seg('sar-period', (v) => { T.sarPeriod = v as any; T.sarView = v === 'D' ? '3m' : 'all'; });
  seg('sar-view', (v) => (T.sarView = v as SarView));
  seg('bias-ma', (v) => (T.biasMa = Number(v)));
  seg('ch-start', (v) => { T.chStart = v; $<HTMLInputElement>('#ch-custom').value = ''; });
  seg('ch-mode', (v) => (T.chMode = v as any));
  const numIn = (id: string, fn: (v: number) => void) => $<HTMLInputElement>(`#${id}`).addEventListener('change', (e) => {
    const v = Number((e.target as HTMLInputElement).value);
    if (Number.isFinite(v)) { fn(v); drawTech(true); }
  });
  numIn('af-start', (v) => (T.afStart = v));
  numIn('af-max', (v) => (T.afMax = v));
  numIn('sar-tol', (v) => (T.tol = v));
  $<HTMLInputElement>('#af-start').value = String(T.afStart);
  $<HTMLInputElement>('#af-max').value = String(T.afMax);
  $<HTMLInputElement>('#sar-tol').value = String(T.tol);
  const bs = $<HTMLInputElement>('#bias-start');
  bs.value = T.biasStart || (ctx ? minusYears(ctx.end, 5) : '');
  bs.addEventListener('change', () => { T.biasStart = bs.value; drawTech(true); });
  const cc = $<HTMLInputElement>('#ch-custom');
  cc.addEventListener('change', () => { if (cc.value) { T.chStart = cc.value; drawTech(true); } });
}

const stat = (pairs: [string, string][]) => pairs.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('');

function drawTech(force = false) {
  if (!ctx || (techDrawn && !force)) return;
  techDrawn = true;
  segSync('sar-period', T.sarPeriod);
  segSync('sar-view', T.sarView);
  segSync('bias-ma', String(T.biasMa));
  segSync('ch-start', T.chStart);
  segSync('ch-mode', T.chMode);
  const { cop, sar, bias, ch } = computeTech(ctx);

  if (cop && cop.last != null) {
    coppockChart(cop, $('#c-cop'));
    $('#s-cop').innerHTML = stat([['最新月收盤', cop.close[cop.close.length - 1].toFixed(2)], ['最新 Coppock', cop.last.toFixed(2)], ['目前狀態', `${cop.bullish ? '多頭區（>0）' : '空頭區（<0）'}，${cop.rising ? '走升' : '走弱'}`]]);
  } else $('#s-cop').textContent = '月線資料不足 24 個月，無法計算 Coppock。';

  $('#sar-desc').textContent = { D: '日 K 線，回溯最近 1 年', W: '週 K 線，回溯最近 3 年（週一對齊）', M: '月 K 線，回溯最近 5 年' }[T.sarPeriod] + '。收盤價穿越 SAR 超過容錯 % 才判定反轉。圖可左右拖曳往前看，雙擊回到全部。';
  if (sar) {
    sarChart(sar, $('#c-sar'), T.sarView);
    $('#s-sar').innerHTML = stat([['目前趨勢', sar.lastTrend > 0 ? '看漲（多頭）' : '看跌（空頭）'], ['收盤價', sar.bars[sar.bars.length - 1].close.toFixed(2)], [sar.lastTrend > 0 ? 'SAR 支撐位置' : 'SAR 壓力位置', sar.lastSar.toFixed(2)], ['目前 AF', sar.lastAf.toFixed(2)], ['轉向日', sar.flipDate]]);
  } else $('#s-sar').textContent = '股價資料不足。';

  if (bias) {
    biasChart(bias, $('#c-bias'));
    $('#s-bias').innerHTML = stat([['最後收盤價', bias.lastClose.toFixed(2)], ['目前乖離率', bias.lastBias.toFixed(2) + '%'], ['回歸中線值', bias.lastMid.toFixed(2) + '%'], ['標準差 SD', bias.sd.toFixed(2) + '%'], ['位置', `${bias.z >= 0 ? '+' : ''}${bias.z.toFixed(2)}σ`]]);
  } else $('#s-bias').textContent = `股價資料不足 ${T.biasMa} 個交易日，無法計算。`;

  if (ch) {
    channelChart(ch, $('#c-ch'));
    const k = ch.dates.length - 1;
    $('#s-ch').innerHTML = stat([['收盤價', ch.lastClose.toFixed(2)], ['回歸中線', ch.priceBands.mid[k].toFixed(2)], ['+1SD／-1SD', `${ch.priceBands.p1[k].toFixed(2)}／${ch.priceBands.m1[k].toFixed(2)}`], [ch.mode === 'log' ? '對數離差 SD' : '離差 SD', ch.sd.toFixed(ch.mode === 'log' ? 4 : 2)], ['目前乖離倍數', `${ch.z >= 0 ? '+' : ''}${ch.z.toFixed(2)}σ`]]);
  } else $('#s-ch').textContent = '起點之後的股價資料不足。';
}

// ---------- 啟動 ----------
async function boot() {
  const p = new URLSearchParams(location.search);
  const id = p.get('id');
  const from = p.get('from');
  if (from && /^\d{4}-\d{2}$/.test(from)) fromEl.value = from;
  if (!stocks.length) {
    try { await loadStocks(); } catch (e: any) { setStatus(`股票清單載入失敗：${e.message}`, true); return; }
  }
  if (id) {
    input.value = id;
    const st = resolve(id);
    if (st) run(st, fromEl.value || '2015-01');
    else { $('#result').hidden = true; setStatus(`找不到股票代號 ${id}。請輸入 4 碼股票代號或公司名稱。`, true); }
  } else {
    $('#empty').hidden = false;
    $('#result').hidden = true;
  }
}
boot();
