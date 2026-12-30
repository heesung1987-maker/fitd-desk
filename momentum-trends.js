import {
  getChartTheme,
  renderRangeControls,
  bindRangeControls,
  filterSeriesByRange,
  enhanceInteractiveCharts,
} from './chart-utils.js?v=16';

let viewScope = 'ALL';      // 'ALL' | 'RATES' | 'FX' | 'SHORT_TERM'
let selectedBond = 'TU';    // 'TU' | 'FV' | 'UXY' | 'DU' | 'OE' | 'RX'
let bondChartMode = 'PX';   // 'PX' | 'YLD'
let selectedFxPair = null;  // e.g. 'EUR/AUD'
let selectedStCcy = 'EUR';  // G10 currency selected in Short-Term FX 1E-5 trend monitor
let fxFilter = 'ALL';       // 'ALL' | 'ACTIVE' | 'CANDIDATE' | 'EXTREME' | 'G10' | 'EM'
let fxSort = 'PRIORITY';    // 'PRIORITY' | 'ABS_Z' | 'CARRY' | 'DZ'
let fxSearch = '';
let fxDetailExpanded = false;

const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c]));

const fmtNum = (v, d = 2) =>
  v == null || !Number.isFinite(Number(v))
    ? '—'
    : Number(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });

const fmtSigned = (v, d = 2) => {
  if (v == null || !Number.isFinite(Number(v))) return '—';
  const n = Number(v);
  return (n > 0 ? '+' : '') + fmtNum(n, d);
};

const clsVal = (v) => (Number(v) > 0 ? 'green' : Number(v) < 0 ? 'red' : '');

const US_FUT_32_SPEC = {
  TU:  { subDiv: 8, map: ['0', '1', '2', '3', '5', '6', '7', '8'] },
  FV:  { subDiv: 4, map: ['0', '2', '5', '7'] },
  TY:  { subDiv: 2, map: ['0', '5'] },
  UXY: { subDiv: 2, map: ['0', '5'] },
};

const fmtFutPx = (cid, v, dec = 2) => {
  if (v == null || !Number.isFinite(Number(v))) return '—';
  const n = Number(v);
  const spec = US_FUT_32_SPEC[String(cid || '').toUpperCase()];
  if (!spec) return fmtNum(n, dec);
  const sign = n < 0 ? '-' : '';
  const denom = 32 * spec.subDiv;
  const totalTicks = Math.round(Math.abs(n) * denom);
  const handle = Math.floor(totalTicks / denom);
  const rem = totalTicks % denom;
  const t32 = Math.floor(rem / spec.subDiv);
  const sub = rem % spec.subDiv;
  return `${sign}${handle}'${String(t32).padStart(2, '0')}.${spec.map[sub]}`;
};

const pill = (text, tone = 'neutral') => {
  const map = {
    green: 'background:rgba(13,148,136,0.14);color:#0f766e;border-color:rgba(13,148,136,0.35);',
    red: 'background:rgba(220,38,38,0.13);color:#b91c1c;border-color:rgba(220,38,38,0.35);',
    amber: 'background:rgba(217,119,6,0.14);color:#b45309;border-color:rgba(217,119,6,0.38);',
    blue: 'background:rgba(37,99,235,0.12);color:#1d4ed8;border-color:rgba(37,99,235,0.32);',
    neutral: 'background:var(--panel2);color:var(--muted);border-color:var(--line);',
  };
  return `<span style="display:inline-flex;align-items:center;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:700;border:1px solid;white-space:nowrap;${map[tone] || map.neutral}">${esc(text)}</span>`;
};

function fxStatusPill(st) {
  if (st === 'OPEN') return pill('보유 OPEN', 'green');
  if (st === 'SIGNAL') return pill('진입 시그널', 'blue');
  if (st === 'BETA_CAP') return pill('베타캡 대기', 'amber');
  if (st === 'NODE_CAP') return pill('노드캡 대기', 'amber');
  if (st === 'S4_PAUSE') return pill('S4 보류', 'red');
  if (String(st || '').startsWith('COOLDOWN')) return pill(st, 'neutral');
  return pill('관찰', 'neutral');
}

function renderMiniSparkline(arr, col) {
  if (!Array.isArray(arr) || arr.length < 3) return '';
  const sub = arr.slice(-60).map(Number).filter(Number.isFinite);
  if (sub.length < 3) return '';
  const lo = Math.min(...sub);
  const hi = Math.max(...sub);
  const span = Math.max(1e-6, hi - lo);
  const w = 120, h = 28;
  const pts = sub
    .map((v, i) => `${((i / (sub.length - 1)) * w).toFixed(1)},${(h - 3 - ((v - lo) / span) * (h - 6)).toFixed(1)}`)
    .join(' ');
  const lastY = (h - 3 - ((sub[sub.length - 1] - lo) / span) * (h - 6)).toFixed(1);
  return `<svg viewBox="0 0 ${w} ${h}" style="width:100%;height:28px;display:block;overflow:visible;">
    <polyline fill="none" stroke="${col}" stroke-width="1.8" points="${pts}"/>
    <circle cx="${w}" cy="${lastY}" r="2.6" fill="${col}"/>
  </svg>`;
}

// =========================================================================
// RATES SECTION (5 A2 BONDS: PRICE/YIELD + MA20/60 + ENTRY/STOP + A2 SIGNAL)
// =========================================================================
function renderBondMainSvg(cid, rows, meta, mode, bookEntry = null) {
  const ct = getChartTheme();
  const ink = ct.ink || '#0f172a';
  if (!rows.length) return '<div class="empty">시계열 데이터가 없습니다.</div>';

  const isPx = mode === 'PX';
  const vals = [];
  rows.forEach((r) => {
    if (isPx) {
      if (Number.isFinite(r.px)) vals.push(r.px);
      if (Number.isFinite(r.ma20)) vals.push(r.ma20);
      if (Number.isFinite(r.ma60)) vals.push(r.ma60);
    } else if (Number.isFinite(r.yld)) {
      vals.push(r.yld);
    }
  });
  const entryPx = isPx && Number.isFinite(Number(meta.entry_fut_px)) ? Number(meta.entry_fut_px) : null;
  const stopPx = isPx && Number.isFinite(Number(meta.stop_fut_px)) ? Number(meta.stop_fut_px) : null;
  const bookPx = isPx && bookEntry && Number(bookEntry.entry_futures_px) > 10 && Number(bookEntry.entry_futures_px) !== 100
    ? Number(bookEntry.entry_futures_px)
    : null;
  if (entryPx !== null) vals.push(entryPx);
  if (stopPx !== null) vals.push(stopPx);
  if (bookPx !== null) vals.push(bookPx);
  if (!vals.length) return '<div class="empty">표시할 값이 없습니다.</div>';

  let lo = Math.min(...vals);
  let hi = Math.max(...vals);
  const padY = Math.max(isPx ? 0.15 : 0.08, (hi - lo) * 0.10);
  lo -= padY;
  hi += padY;

  const n = rows.length;
  const w = 1040, h = 250, padL = 74, padR = 96, padT = 32, padB = 28;
  const x = (i) => padL + (i * (w - padL - padR)) / Math.max(1, n - 1);
  const y = (v) => padT + ((hi - v) / Math.max(1e-6, hi - lo)) * (h - padT - padB);
  const pathOf = (getter) =>
    rows
      .map((r, i) => {
        const v = getter(r);
        return Number.isFinite(v) ? `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(v).toFixed(1)}` : '';
      })
      .filter(Boolean)
      .join(' ');

  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => lo + (hi - lo) * f);
  const stepX = Math.max(1, Math.floor(n / 6));
  const xTicks = rows.map((r, i) => [i, r.dt]).filter((_, i) => i === 0 || i === n - 1 || i % stepX === 0);
  const last = rows[n - 1];
  const lastVal = isPx ? last.px : last.yld;

  return `<svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto;display:block;" role="img" aria-label="${esc(cid)} 가격 추세">
    <g transform="translate(${padL}, 16)" style="font-size:11px;font-weight:700;fill:${ink};">
      <line x1="0" y1="-4" x2="18" y2="-4" stroke="#2563eb" stroke-width="2.6"/>
      <text x="23" y="0" fill="${ink}">${isPx ? `${esc(meta.contract || cid)} 선물가(롤조정)` : `${esc(cid)} 대응 현물금리(%)`}</text>
      ${
        isPx
          ? `<line x1="185" y1="-4" x2="203" y2="-4" stroke="#0d9488" stroke-width="1.6" stroke-dasharray="4 3"/>
             <text x="208" y="0" fill="${ink}">MA20</text>
             <line x1="258" y1="-4" x2="276" y2="-4" stroke="#d97706" stroke-width="1.6" stroke-dasharray="5 3"/>
             <text x="281" y="0" fill="${ink}">MA60</text>
             ${entryPx !== null ? `<line x1="334" y1="-4" x2="352" y2="-4" stroke="#6366f1" stroke-width="1.5" stroke-dasharray="3 3"/><text x="357" y="0" fill="#4f46e5">모델 진입 ${esc(fmtFutPx(cid, entryPx, 2))}</text>` : ''}
             ${stopPx !== null ? `<line x1="485" y1="-4" x2="503" y2="-4" stroke="#94a3b8" stroke-width="1.3" stroke-dasharray="4 3"/><text x="508" y="0" fill="#64748b">8σ 참고 ${esc(fmtFutPx(cid, stopPx, 2))}</text>` : ''}
             ${bookPx !== null ? `<line x1="635" y1="-4" x2="653" y2="-4" stroke="#059669" stroke-width="1.9" stroke-dasharray="2 2"/><text x="658" y="0" fill="#059669">실보유 평단 ${esc(fmtFutPx(cid, bookPx, 2))}</text>` : ''}`
          : ''
      }
    </g>
    ${ticks
      .map(
        (tv) => `
      <line x1="${padL}" x2="${w - padR}" y1="${y(tv).toFixed(1)}" y2="${y(tv).toFixed(1)}" stroke="${ct.grid}" stroke-dasharray="3 3"/>
      <text x="${padL - 7}" y="${(y(tv) + 4).toFixed(1)}" text-anchor="end" fill="${ink}" font-size="10.5" font-weight="600">${isPx ? fmtNum(tv, 2) : fmtNum(tv, 2) + '%'}</text>`
      )
      .join('')}
    ${
      entryPx !== null
        ? `<line x1="${padL}" x2="${w - padR}" y1="${y(entryPx).toFixed(1)}" y2="${y(entryPx).toFixed(1)}" stroke="#6366f1" stroke-width="1.4" stroke-dasharray="3 3"/>
           <text x="${w - padR + 6}" y="${(y(entryPx) + 3.5).toFixed(1)}" fill="#4f46e5" font-size="10.5" font-weight="800">진입 ${esc(fmtFutPx(cid, entryPx, 2))}</text>`
        : ''
    }
    ${
      stopPx !== null
        ? `<line x1="${padL}" x2="${w - padR}" y1="${y(stopPx).toFixed(1)}" y2="${y(stopPx).toFixed(1)}" stroke="#94a3b8" stroke-width="1.3" stroke-dasharray="5 3"/>
           <text x="${w - padR + 6}" y="${(y(stopPx) + 3.5).toFixed(1)}" fill="#64748b" font-size="10" font-weight="700">참고 ${esc(fmtFutPx(cid, stopPx, 2))}</text>`
        : ''
    }
    ${
      bookPx !== null
        ? `<line x1="${padL}" x2="${w - padR}" y1="${y(bookPx).toFixed(1)}" y2="${y(bookPx).toFixed(1)}" stroke="#059669" stroke-width="1.8" stroke-dasharray="2 2"/>
           <text x="${padL + 6}" y="${(y(bookPx) - 5).toFixed(1)}" fill="#059669" font-size="10.5" font-weight="800">실보유 평단 ${esc(fmtFutPx(cid, bookPx, 2))} (${bookEntry.contracts || ''}ct)</text>`
        : ''
    }
    ${isPx ? `<path d="${pathOf((r) => r.ma60)}" fill="none" stroke="#d97706" stroke-width="1.5" stroke-dasharray="5 3" opacity="0.88"/>` : ''}
    ${isPx ? `<path d="${pathOf((r) => r.ma20)}" fill="none" stroke="#0d9488" stroke-width="1.6" stroke-dasharray="4 3" opacity="0.92"/>` : ''}
    <path d="${pathOf((r) => (isPx ? r.px : r.yld))}" fill="none" stroke="#2563eb" stroke-width="2.4"/>
    ${
      Number.isFinite(lastVal)
        ? `<circle cx="${x(n - 1).toFixed(1)}" cy="${y(lastVal).toFixed(1)}" r="4.2" fill="#2563eb" stroke="#fff" stroke-width="1.5"/>
           <text x="${w - padR + 6}" y="${(y(lastVal) + 3.5).toFixed(1)}" fill="#2563eb" font-size="11" font-weight="900">현재 ${isPx ? esc(fmtFutPx(cid, lastVal, 2)) : fmtNum(lastVal, 2) + '%'}</text>`
        : ''
    }
    ${rows
      .filter((_, i) => n <= 80 || i % Math.ceil(n / 80) === 0 || i === n - 1)
      .map((r) => {
        const i = rows.indexOf(r);
        const v = isPx ? r.px : r.yld;
        if (!Number.isFinite(v)) return '';
        return `<circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="4.5" fill="transparent" stroke="none">
          <title>[${r.dt}] ${cid}\n선물가: ${fmtFutPx(cid, r.px, 3)} (${fmtNum(r.px, 4)}) | 금리: ${fmtNum(r.yld, 3)}%\nMA20: ${fmtNum(r.ma20, 3)} | MA60: ${fmtNum(r.ma60, 3)}\nA2 최종신호: ${fmtSigned(r.s_band, 2)} (추세 ${fmtSigned(r.s_ms, 2)} / 롤캐리 ${fmtSigned(r.s_carry, 2)})</title>
        </circle>`;
      })
      .join('')}
    ${xTicks
      .map(
        ([idx, dt]) =>
          `<text x="${x(idx).toFixed(1)}" y="${h - 8}" text-anchor="${idx === 0 ? 'start' : idx === n - 1 ? 'end' : 'middle'}" fill="${ink}" font-size="10.5" font-weight="600">${dt.slice(2)}</text>`
      )
      .join('')}
  </svg>`;
}

function renderBondSignalSvg(cid, rows) {
  const ct = getChartTheme();
  const ink = ct.ink || '#0f172a';
  if (!rows.length) return '';
  const n = rows.length;
  const w = 1040, h = 155, padL = 74, padR = 96, padT = 26, padB = 24;
  const lo = -1.05, hi = 1.05;
  const x = (i) => padL + (i * (w - padL - padR)) / Math.max(1, n - 1);
  const y = (v) => padT + ((hi - v) / (hi - lo)) * (h - padT - padB);
  const pathOf = (k) => rows.map((r, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(Number(r[k] || 0)).toFixed(1)}`).join(' ');
  const last = rows[n - 1];
  const stepX = Math.max(1, Math.floor(n / 6));
  const xTicks = rows.map((r, i) => [i, r.dt]).filter((_, i) => i === 0 || i === n - 1 || i % stepX === 0);

  return `<svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto;display:block;" role="img" aria-label="${esc(cid)} A2 시그널 분해">
    <g transform="translate(${padL}, 14)" style="font-size:11px;font-weight:700;fill:${ink};">
      <line x1="0" y1="-4" x2="18" y2="-4" stroke="${ink}" stroke-width="2.6"/>
      <text x="23" y="0" fill="${ink}">최종 A2 신호 S_band (${fmtSigned(last.s_band, 2)})</text>
      <line x1="210" y1="-4" x2="228" y2="-4" stroke="#2563eb" stroke-width="1.8"/>
      <text x="233" y="0" fill="#2563eb">가격 추세 75% (${fmtSigned(last.s_ms, 2)})</text>
      <line x1="395" y1="-4" x2="413" y2="-4" stroke="#0d9488" stroke-width="1.8" stroke-dasharray="4 3"/>
      <text x="418" y="0" fill="#0d9488">롤 캐리 25% (${fmtSigned(last.s_carry, 2)})</text>
    </g>
    <rect x="${padL}" y="${y(0.1).toFixed(1)}" width="${w - padL - padR}" height="${(y(-0.1) - y(0.1)).toFixed(1)}" fill="rgba(148,163,184,0.14)"/>
    ${[-1.0, -0.5, 0, 0.5, 1.0]
      .map(
        (tv) => `
      <line x1="${padL}" x2="${w - padR}" y1="${y(tv).toFixed(1)}" y2="${y(tv).toFixed(1)}" stroke="${tv === 0 ? ct.zero : ct.grid}" stroke-width="${tv === 0 ? 1.3 : 1}" stroke-dasharray="${tv === 0 ? '' : '3 3'}"/>
      <text x="${padL - 7}" y="${(y(tv) + 3.5).toFixed(1)}" text-anchor="end" fill="${ink}" font-size="10" font-weight="600">${tv > 0 ? '+' : ''}${tv.toFixed(1)}</text>`
      )
      .join('')}
    <path d="${pathOf('s_carry')}" fill="none" stroke="#0d9488" stroke-width="1.6" stroke-dasharray="4 3" opacity="0.9"/>
    <path d="${pathOf('s_ms')}" fill="none" stroke="#2563eb" stroke-width="1.7" opacity="0.88"/>
    <path d="${pathOf('s_band')}" fill="none" stroke="${ink}" stroke-width="2.4"/>
    <circle cx="${x(n - 1).toFixed(1)}" cy="${y(Number(last.s_band || 0)).toFixed(1)}" r="3.8" fill="${ink}"/>
    <text x="${w - padR + 6}" y="${(y(Number(last.s_band || 0)) + 3.5).toFixed(1)}" fill="${ink}" font-size="10.5" font-weight="800">${fmtSigned(last.s_band, 2)}</text>
    ${xTicks
      .map(
        ([idx, dt]) =>
          `<text x="${x(idx).toFixed(1)}" y="${h - 6}" text-anchor="${idx === 0 ? 'start' : idx === n - 1 ? 'end' : 'middle'}" fill="${ink}" font-size="10" font-weight="600">${dt.slice(2)}</text>`
      )
      .join('')}
  </svg>`;
}

function renderRatesSection(tm, bookMap = {}) {
  const dates = tm.dates || [];
  const ratesMap = tm.rates || {};
  const cids = ['TU', 'FV', 'UXY', 'DU', 'OE', 'RX'].filter((c) => ratesMap[c]);
  if (!cids.length) return '';
  if (!ratesMap[selectedBond]) selectedBond = cids[0];

  const cardsHtml = cids
    .map((cid) => {
      const m = ratesMap[cid];
      const isSel = cid === selectedBond;
      const pnlBp = Number(m.pnl_from_entry_bp ?? 0);
      const sBand = (m.s_band || []).at(-1);
      const absS = Math.abs(Number(sBand ?? 0));
      const sparkCol = absS < 0.10 ? '#dc2626' : absS < 0.20 ? '#d97706' : absS >= 0.40 ? '#0d9488' : '#2563eb';
      const sMs = (m.s_ms || []).at(-1);
      const sRc = (m.s_carry || []).at(-1);
      return `<button type="button" class="a4-trend-bond-card" data-bond="${esc(cid)}"
        style="text-align:left;cursor:pointer;padding:10px 12px;border-radius:11px;border:${isSel ? '2px solid #2563eb' : '1px solid var(--line)'};background:${isSel ? 'rgba(37,99,235,0.06)' : 'var(--panel)'};color:var(--ink);transition:all 0.12s;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;">
          <div><b style="font-size:13.5px;">${esc(cid)}</b> <span class="muted" style="font-size:11px;">${esc(m.contract || '')}</span></div>
          ${pill(m.side ? `${m.side} ${m.hd || 0}d` : '중립', m.side === 'SHORT' ? 'red' : m.side === 'LONG' ? 'green' : 'neutral')}
        </div>
        <div style="display:flex;justify-content:space-between;align-items:baseline;margin-top:5px;">
          <b style="font-size:14px;">${esc(fmtFutPx(cid, m.live_px ?? (m.px || []).at(-1), 2))}</b>
          <span class="${clsVal(-(m.chg_bp || 0))}" style="font-size:11px;font-weight:700;">금일 ${fmtSigned(m.chg_bp, 1)}bp</span>
        </div>
        <div style="margin:4px 0;">${renderMiniSparkline(m.px, sparkCol)}</div>
        <div style="display:flex;justify-content:space-between;font-size:10.8px;color:var(--muted);">
          <span>진입대비 <b class="${clsVal(pnlBp)}">${fmtSigned(pnlBp, 0)}bp</b></span>
          <span>신호강도 <b style="color:${sparkCol};">${fmtNum(absS, 2)}</b></span>
        </div>
        <div style="display:flex;justify-content:space-between;font-size:10.5px;color:var(--muted);margin-top:3px;border-top:1px dashed var(--line);padding-top:3px;">
          <span>S <b class="${clsVal(sBand)}">${fmtSigned(sBand, 2)}</b> (${fmtSigned(sMs, 2)}/${fmtSigned(sRc, 2)})</span>
          <span>HRP <b>${fmtNum((m.hrp_w || 0) * 100, 1)}%</b></span>
        </div>
      </button>`;
    })
    .join('');

  const cur = ratesMap[selectedBond];
  const fullRows = dates.map((dt, i) => ({
    dt,
    px: Number(cur.px?.[i]),
    ma20: Number(cur.ma20?.[i]),
    ma60: Number(cur.ma60?.[i]),
    yld: Number(cur.yld?.[i]),
    s_ms: Number(cur.s_ms?.[i]),
    s_carry: Number(cur.s_carry?.[i]),
    s_band: Number(cur.s_band?.[i]),
  }));
  const visRows = filterSeriesByRange(fullRows, 'a4_rates_trend', (r) => r.dt, '6M');
  const firstPx = visRows[0]?.px;
  const lastPx = visRows.at(-1)?.px;
  const firstYld = visRows[0]?.yld;
  const lastYld = visRows.at(-1)?.yld;
  const rangeYldBp = Number.isFinite(firstYld) && Number.isFinite(lastYld) ? (lastYld - firstYld) * 100 : null;

  return `<div class="panel" style="margin-bottom:14px;">
    <div class="panel-head">
      <div>
        <h2 style="margin:0;">① A2 국채 6종목 추세 · 시그널 모니터 (TU · FV · UXY · DU · OE · RX)</h2>
        <small>종목 카드를 클릭하면 롤조정 선물가 · MA20/60 · 진입가 · 8σ 손절선 · A2 추세(75%)+롤캐리(25%) 시그널 추이를 기간별로 확인합니다.</small>
      </div>
      <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
        <div class="segmented" role="group" aria-label="국채 축 선택">
          <button type="button" data-bond-mode="PX" class="${bondChartMode === 'PX' ? 'on' : ''}">선물가격 (롤조정)</button>
          <button type="button" data-bond-mode="YLD" class="${bondChartMode === 'YLD' ? 'on' : ''}">현물금리 (%)</button>
        </div>
      </div>
    </div>
    <div style="padding:12px 14px 4px;display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px;">
      ${cardsHtml}
    </div>
    <div style="padding:10px 14px 14px;">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;padding:8px 10px;border-radius:9px;background:var(--panel2);border:1px solid var(--line);">
        <div style="font-size:12.5px;">
          <b>${esc(cur.name)} (${esc(cur.contract || selectedBond)})</b>
          · 현재 <b>${esc(fmtFutPx(selectedBond, cur.live_px ?? lastPx, 3))}</b>
          ${Number.isFinite(lastYld) ? ` · 금리 <b>${fmtNum(lastYld, 2)}%</b>` : ''}
          ${rangeYldBp != null ? ` · 구간 금리변동 <b class="${clsVal(-rangeYldBp)}">${fmtSigned(rangeYldBp, 1)}bp</b>` : ''}
          ${cur.entry_fut_px != null ? ` · 모델진입 <b>${esc(fmtFutPx(selectedBond, cur.entry_fut_px, 2))}</b> (${esc(cur.entry_date || '')})` : ''}
          ${bookMap[selectedBond]?.entry_futures_px > 10 ? ` · <b style="color:#059669;">실보유 평단 ${esc(fmtFutPx(selectedBond, bookMap[selectedBond].entry_futures_px, 2))} (${bookMap[selectedBond].contracts || ''}ct)</b>` : ''}
          ${cur.stop_fut_px != null ? ` · 8σ 참고선 <span class="muted"><b>${esc(fmtFutPx(selectedBond, cur.stop_fut_px, 2))}</b></span>` : ''}
        </div>
        ${renderRangeControls('a4_rates_trend', {
          presets: ['1M', '3M', '6M', 'YTD', '1Y'],
          defaultPreset: '6M',
          minDate: dates[0] || '',
          maxDate: dates.at(-1) || '',
          compact: true,
        })}
      </div>
      <div style="border:1px solid var(--line);border-radius:10px;padding:8px 10px;background:var(--panel);margin-bottom:8px;">
        ${renderBondMainSvg(selectedBond, visRows, cur, bondChartMode, bookMap[selectedBond] || null)}
      </div>
      <div style="border:1px solid var(--line);border-radius:10px;padding:8px 10px;background:var(--panel);">
        ${renderBondSignalSvg(selectedBond, visRows)}
      </div>
    </div>
  </div>`;
}

// =========================================================================
// FX4 SECTION (RV-STYLE 45-PAIR Z-SCORE TABLE + DETAIL Z & RATES CHARTS)
// =========================================================================
function fxZGaugeHtml(p) {
  const lz = Number(p.live_z ?? p.z ?? 0);
  const bz = Number(p.z ?? lz);
  const absZ = Math.abs(lz);
  const pct = Math.min(100, Math.max(2, (absZ / 4.0) * 100));
  const fill = absZ >= 3.5 ? '#dc2626' : absZ >= 2.4 ? (lz > 0 ? '#d97706' : '#0d9488') : '#2563eb';
  const showClose = Math.abs(lz - bz) >= 0.02;
  return `<div style="display:flex;align-items:center;justify-content:flex-end;gap:7px;">
    <b style="color:${fill};font-size:12.5px;min-width:44px;text-align:right;">${fmtSigned(lz, 2)}σ</b>
    <span style="display:inline-block;width:54px;height:5px;border-radius:99px;background:var(--line);overflow:hidden;">
      <span style="display:block;width:${pct.toFixed(0)}%;height:100%;background:${fill};"></span>
    </span>
  </div>${showClose ? `<div class="pair-sub" style="text-align:right;">종가 ${fmtSigned(bz, 2)}σ</div>` : ''}`;
}

function renderFxZScoreSvg(pairObj, rows) {
  const ct = getChartTheme();
  const ink = ct.ink || '#0f172a';
  if (!rows.length) return '<div class="empty">Z-Score 시계열이 없습니다.</div>';

  const zs = rows.map((r) => r.z).filter(Number.isFinite);
  const maxAbs = Math.max(4.2, ...zs.map((v) => Math.abs(v)), Math.abs(Number(pairObj.entry_z || 0)) + 0.3);
  const hi = Math.min(6.0, Math.ceil(maxAbs * 2) / 2);
  const lo = -hi;
  const n = rows.length;
  const w = 680, h = 240, padL = 52, padR = 66, padT = 28, padB = 26;
  const x = (i) => padL + (i * (w - padL - padR)) / Math.max(1, n - 1);
  const y = (v) => padT + ((hi - v) / (hi - lo)) * (h - padT - padB);
  const pathZ = rows.map((r, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(r.z).toFixed(1)}`).join(' ');
  const last = rows[n - 1];
  const lz = last.z;
  const lcol = Math.abs(lz) >= 3.5 ? '#dc2626' : Math.abs(lz) >= 2.4 ? '#d97706' : Math.abs(lz) <= 0.35 ? '#0d9488' : '#2563eb';
  const ez = pairObj.entry_z != null ? Number(pairObj.entry_z) : null;
  const stepX = Math.max(1, Math.floor(n / 5));
  const xTicks = rows.map((r, i) => [i, r.dt]).filter((_, i) => i === 0 || i === n - 1 || i % stepX === 0);

  return `<svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto;display:block;" role="img" aria-label="${esc(pairObj.pair)} 2F-OLS Z-Score 추세">
    <g transform="translate(${padL}, 15)" style="font-size:10.5px;font-weight:700;fill:${ink};">
      <line x1="0" y1="-4" x2="16" y2="-4" stroke="#2563eb" stroke-width="2.4"/>
      <text x="20" y="0" fill="${ink}">2F-OLS Z-Score</text>
      <line x1="125" y1="-4" x2="141" y2="-4" stroke="#d97706" stroke-width="1.4" stroke-dasharray="4 3"/>
      <text x="145" y="0" fill="#b45309">진입 ±2.4σ</text>
      <line x1="215" y1="-4" x2="231" y2="-4" stroke="#dc2626" stroke-width="1.4" stroke-dasharray="4 2"/>
      <text x="235" y="0" fill="#dc2626">손절 ±4.0σ</text>
      <rect x="305" y="-9" width="14" height="9" fill="rgba(13,148,136,0.22)"/>
      <text x="323" y="0" fill="#0f766e">익절 ±0.2σ</text>
      ${ez != null ? `<line x1="395" y1="-4" x2="411" y2="-4" stroke="#6366f1" stroke-width="1.6" stroke-dasharray="2 2"/><text x="415" y="0" fill="#4f46e5">진입 ${fmtSigned(ez, 2)}σ</text>` : ''}
    </g>
    <rect x="${padL}" y="${y(0.2).toFixed(1)}" width="${w - padL - padR}" height="${Math.max(2, y(-0.2) - y(0.2)).toFixed(1)}" fill="rgba(13,148,136,0.18)"/>
    ${[-4, -2.4, 0, 2.4, 4]
      .filter((tv) => tv >= lo && tv <= hi)
      .map((tv) => {
        const col = Math.abs(tv) === 4 ? '#dc2626' : Math.abs(tv) === 2.4 ? '#d97706' : ct.zero;
        const dash = tv === 0 ? '' : Math.abs(tv) === 4 ? '5 3' : '4 3';
        return `<line x1="${padL}" x2="${w - padR}" y1="${y(tv).toFixed(1)}" y2="${y(tv).toFixed(1)}" stroke="${col}" stroke-width="${tv === 0 ? 1.3 : 1.1}" stroke-dasharray="${dash}" opacity="${tv === 0 ? 0.9 : 0.72}"/>
          <text x="${padL - 6}" y="${(y(tv) + 3.5).toFixed(1)}" text-anchor="end" fill="${tv === 0 ? ink : col}" font-size="10" font-weight="700">${tv > 0 ? '+' : ''}${tv.toFixed(1)}σ</text>`;
      })
      .join('')}
    ${
      ez != null
        ? `<line x1="${padL}" x2="${w - padR}" y1="${y(ez).toFixed(1)}" y2="${y(ez).toFixed(1)}" stroke="#6366f1" stroke-width="1.5" stroke-dasharray="2 2"/>`
        : ''
    }
    <path d="${pathZ}" fill="none" stroke="#2563eb" stroke-width="2.2"/>
    <circle cx="${x(n - 1).toFixed(1)}" cy="${y(lz).toFixed(1)}" r="4.5" fill="${lcol}" stroke="#fff" stroke-width="1.5"/>
    <text x="${w - padR + 5}" y="${(y(lz) + 3.5).toFixed(1)}" fill="${lcol}" font-size="11" font-weight="900">${fmtSigned(lz, 2)}σ</text>
    ${rows
      .filter((_, i) => n <= 80 || i % Math.ceil(n / 80) === 0 || i === n - 1)
      .map((r) => {
        const i = rows.indexOf(r);
        return `<circle cx="${x(i).toFixed(1)}" cy="${y(r.z).toFixed(1)}" r="4.5" fill="transparent">
          <title>[${r.dt}] ${pairObj.pair}\n2F-OLS Z: ${fmtSigned(r.z, 2)}σ\n${pairObj.c1} 누적: ${fmtSigned(r.r1, 2)}% | ${pairObj.c2} 누적: ${fmtSigned(r.r2, 2)}%\n2Y 금리차(${pairObj.c1}−${pairObj.c2}): ${fmtSigned(r.rdiff, 2)}%p</title>
        </circle>`;
      })
      .join('')}
    ${xTicks
      .map(
        ([idx, dt]) =>
          `<text x="${x(idx).toFixed(1)}" y="${h - 7}" text-anchor="${idx === 0 ? 'start' : idx === n - 1 ? 'end' : 'middle'}" fill="${ink}" font-size="10" font-weight="600">${dt.slice(2)}</text>`
      )
      .join('')}
  </svg>`;
}

function renderFxLegsAndRatesSvg(pairObj, rows) {
  const ct = getChartTheme();
  const ink = ct.ink || '#0f172a';
  if (!rows.length) return '';
  const n = rows.length;
  const w = 680, h = 195, padL = 52, padR = 66, padT = 26, padB = 24;
  const x = (i) => padL + (i * (w - padL - padR)) / Math.max(1, n - 1);

  const rets = [...rows.map((r) => r.r1), ...rows.map((r) => r.r2), 0].filter(Number.isFinite);
  let rLo = Math.min(...rets), rHi = Math.max(...rets);
  const rPad = Math.max(0.5, (rHi - rLo) * 0.12);
  rLo -= rPad; rHi += rPad;
  const yR = (v) => padT + ((rHi - v) / Math.max(1e-6, rHi - rLo)) * (h - padT - padB);

  const diffs = rows.map((r) => r.rdiff).filter(Number.isFinite);
  let dLo = diffs.length ? Math.min(...diffs) : -1;
  let dHi = diffs.length ? Math.max(...diffs) : 1;
  const dPad = Math.max(0.15, (dHi - dLo) * 0.15);
  dLo -= dPad; dHi += dPad;
  const yD = (v) => padT + ((dHi - v) / Math.max(1e-6, dHi - dLo)) * (h - padT - padB);

  const pathOf = (fn, yf) => rows.map((r, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${yf(fn(r)).toFixed(1)}`).join(' ');
  const last = rows[n - 1];
  const stepX = Math.max(1, Math.floor(n / 5));
  const xTicks = rows.map((r, i) => [i, r.dt]).filter((_, i) => i === 0 || i === n - 1 || i % stepX === 0);

  return `<svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto;display:block;" role="img" aria-label="${esc(pairObj.pair)} 통화 상대 추이 및 2Y 금리차">
    <g transform="translate(${padL}, 14)" style="font-size:10.5px;font-weight:700;fill:${ink};">
      <line x1="0" y1="-4" x2="16" y2="-4" stroke="#2563eb" stroke-width="2.2"/>
      <text x="20" y="0" fill="#2563eb">${esc(pairObj.c1)} vs USD (${fmtSigned(last.r1, 1)}%)</text>
      <line x1="168" y1="-4" x2="184" y2="-4" stroke="#0d9488" stroke-width="2.2"/>
      <text x="188" y="0" fill="#0f766e">${esc(pairObj.c2)} vs USD (${fmtSigned(last.r2, 1)}%)</text>
      <line x1="336" y1="-4" x2="352" y2="-4" stroke="#d97706" stroke-width="1.6" stroke-dasharray="4 3"/>
      <text x="356" y="0" fill="#b45309">2Y 금리차(우축 · ${fmtSigned(last.rdiff, 2)}%p)</text>
    </g>
    ${[rLo, (rLo + rHi) / 2, rHi]
      .map(
        (tv) => `
      <line x1="${padL}" x2="${w - padR}" y1="${yR(tv).toFixed(1)}" y2="${yR(tv).toFixed(1)}" stroke="${ct.grid}" stroke-dasharray="3 3"/>
      <text x="${padL - 6}" y="${(yR(tv) + 3.5).toFixed(1)}" text-anchor="end" fill="${ink}" font-size="9.8" font-weight="600">${fmtSigned(tv, 1)}%</text>`
      )
      .join('')}
    <line x1="${padL}" x2="${w - padR}" y1="${yR(0).toFixed(1)}" y2="${yR(0).toFixed(1)}" stroke="${ct.zero}" stroke-width="1.1"/>
    ${[dLo, (dLo + dHi) / 2, dHi]
      .map(
        (tv) => `<text x="${w - padR + 5}" y="${(yD(tv) + 3.5).toFixed(1)}" fill="#b45309" font-size="9.5" font-weight="700">${fmtSigned(tv, 2)}%</text>`
      )
      .join('')}
    <path d="${pathOf((r) => r.rdiff, yD)}" fill="none" stroke="#d97706" stroke-width="1.6" stroke-dasharray="4 3" opacity="0.88"/>
    <path d="${pathOf((r) => r.r2, yR)}" fill="none" stroke="#0d9488" stroke-width="2.0"/>
    <path d="${pathOf((r) => r.r1, yR)}" fill="none" stroke="#2563eb" stroke-width="2.1"/>
    ${xTicks
      .map(
        ([idx, dt]) =>
          `<text x="${x(idx).toFixed(1)}" y="${h - 6}" text-anchor="${idx === 0 ? 'start' : idx === n - 1 ? 'end' : 'middle'}" fill="${ink}" font-size="10" font-weight="600">${dt.slice(2)}</text>`
      )
      .join('')}
  </svg>`;
}

function evaluateFxPairGates(p, allPairs, stressVal) {
  const lz = Number(p.live_z ?? p.z ?? 0);
  const absZ = Math.abs(lz);
  const dz = Math.abs(Number(p.live_dz ?? p.dz ?? 0));
  const carry = Number(p.carry_pct ?? 0);
  const beta = Number(p.beta ?? 0);
  const absB = Math.abs(beta);
  const corr = Number(p.corr ?? 0);
  const absR = Math.abs(corr);
  const edge = Number(p.edge_x ?? 0);
  const qual = Number(p.quality ?? 0);
  const sdPct = Number(p.sd_pct ?? 0);
  const stStr = String(p.status || 'WATCH');
  const isCool = stStr.startsWith('COOLDOWN');
  const revSide = `${Number(p.s1) > 0 ? 'S' : 'L'} ${p.c1} / ${Number(p.s2) > 0 ? 'S' : 'L'} ${p.c2}`;
  const revCarry = -carry;

  const openPairs = (allPairs || []).filter((x) => x.status === 'OPEN');
  const curNetBeta = openPairs.reduce((a, x) => a + Number(x.beta_add || 0), 0);
  const projNetBeta = curNetBeta + Number(p.beta_add || 0);

  // Gate 1: |Z| in [2.40, 3.85)
  let gZ;
  if (absZ >= 2.4 && absZ < 3.85) {
    gZ = { ok: true, state: 'PASS', label: '① 2F-OLS |Z|', cur: `${fmtSigned(lz, 2)}σ`, req: '2.40 ~ 3.85σ', note: '진입 구간 충족' };
  } else if (absZ < 2.4) {
    const needZ = 2.4 - absZ;
    const needPct = needZ * sdPct;
    const dirTxt = lz >= 0 ? `+${fmtNum(needZ, 2)}σ 상향` : `-${fmtNum(needZ, 2)}σ 하향`;
    gZ = {
      ok: false,
      state: 'WAIT',
      label: '① 2F-OLS |Z|',
      cur: `${fmtSigned(lz, 2)}σ`,
      req: '2.40 ~ 3.85σ',
      note: `${dirTxt} 필요 (스프레드 약 ${fmtNum(needPct, 2)}% 추가 이격)`,
    };
  } else {
    gZ = {
      ok: false,
      state: 'BLOCK',
      label: '① 2F-OLS |Z|',
      cur: `${fmtSigned(lz, 2)}σ`,
      req: '< 3.85σ',
      note: `과이격 상한 초과 → ${fmtNum(absZ - 3.85, 2)}σ 이상 진정 필요`,
    };
  }

  // Gate 2: 3M Forward Carry >= +1.00%
  let gCarry;
  if (carry >= 1.0) {
    gCarry = { ok: true, state: 'PASS', label: '② 3M 캐리', cur: `${fmtSigned(carry, 2)}%`, req: '≥ +1.00%', note: '양(+) 캐리 통과' };
  } else {
    const gap = 1.0 - carry;
    const revHint = revCarry >= 1.0 ? ` · 반대(${revSide}) 시 +${fmtNum(revCarry, 2)}% 통과` : '';
    gCarry = {
      ok: false,
      state: 'BLOCK',
      label: '② 3M 캐리',
      cur: `${fmtSigned(carry, 2)}%`,
      req: '≥ +1.00%',
      note: `현 방향 +${fmtNum(gap, 2)}%p 부족${revHint}`,
    };
  }

  // Gate 3: Expected Edge >= 8.0x
  let gEdge;
  const edgeAt24 = absZ > 0.25 ? edge * (2.2 / Math.max(0.15, absZ - 0.2)) : edge;
  if (edge >= 8.0) {
    gEdge = { ok: true, state: 'PASS', label: '③ 기대 엣지', cur: `${fmtNum(edge, 1)}x`, req: '≥ 8.0x', note: '거래비용 대비 엣지 충분' };
  } else if (absZ < 2.4 && edgeAt24 >= 8.0) {
    gEdge = {
      ok: false,
      state: 'WAIT',
      label: '③ 기대 엣지',
      cur: `${fmtNum(edge, 1)}x`,
      req: '≥ 8.0x',
      note: `|Z| 2.4σ 도달 시 약 ${fmtNum(edgeAt24, 1)}x로 자동 충족`,
    };
  } else {
    gEdge = {
      ok: false,
      state: 'BLOCK',
      label: '③ 기대 엣지',
      cur: `${fmtNum(edge, 1)}x`,
      req: '≥ 8.0x',
      note: `+${fmtNum(8.0 - edge, 1)}x 부족 (잔차 1σ 확대 또는 추가 이격 필요)`,
    };
  }

  // Gate 4: OLS Beta [0.40, 1.60] & |Corr| >= 0.35
  const bOk = absB >= 0.4 && absB <= 1.6;
  const rOk = absR >= 0.35;
  const bReasons = [];
  if (absB < 0.4) bReasons.push(`|β| 하한 0.40 미달 (+${fmtNum(0.4 - absB, 2)} 필요)`);
  if (absB > 1.6) bReasons.push(`|β| 상한 1.60 초과 (${fmtNum(absB - 1.6, 2)} 축소 필요)`);
  if (!rOk) bReasons.push(`상관 |r| 0.35 미달 (+${fmtNum(0.35 - absR, 2)} 필요)`);
  const gOls = {
    ok: bOk && rOk,
    state: bOk && rOk ? 'PASS' : 'BLOCK',
    label: '④ OLS β · 상관',
    cur: `β ${fmtNum(beta, 2)} / r ${fmtNum(corr, 2)}`,
    req: '|β| 0.4~1.6 · |r|≥0.35',
    note: bOk && rOk ? (beta < 0 ? '통과 (음β 동방향 헤지)' : '회귀 구조 안정') : bReasons.join(' · '),
  };

  // Gate 5: Cointegration Quality >= Q2 & No Cooldown
  const qOk = qual >= 2;
  const qReasons = [];
  if (!qOk) qReasons.push(`품질 Q${qual} → Q2 이상 개선 필요`);
  if (isCool) qReasons.push(`${stStr} 해제 대기`);
  const gQual = {
    ok: qOk && !isCool,
    state: qOk && !isCool ? 'PASS' : (isCool && qOk ? 'WAIT' : 'BLOCK'),
    label: '⑤ 품질 · 쿨다운',
    cur: `Q${qual}${isCool ? ` · ${stStr}` : ''}`,
    req: 'Q≥2 · 쿨다운 無',
    note: qOk && !isCool ? '통계 품질·대기 없음 통과' : qReasons.join(' · '),
  };

  // Gate 6: Jump filter |Δ|Z|| <= 1.0, |Net Beta| <= 2.0, S4 < 1.25, <6 pairs
  const jOk = dz <= 1.0;
  const nbOk = Math.abs(projNetBeta) <= 2.0 + 1e-6;
  const s4Ok = stressVal == null || Number(stressVal) < 1.25;
  const slotOk = openPairs.length < 6 || p.status === 'OPEN';
  const riskReasons = [];
  if (!jOk) riskReasons.push(`전일 급변 Δ|Z|=${fmtNum(dz, 2)} → 1.0 이하 진정 필요`);
  if (!nbOk) riskReasons.push(`편입 시 Net β=${fmtSigned(projNetBeta, 1)} (한도 ±2.0 초과)`);
  if (!s4Ok) riskReasons.push(`S4 스트레스 ${fmtNum(stressVal, 2)} ≥ 1.25 (신규 중단)`);
  if (!slotOk) riskReasons.push('최대 6페어 한도 도달');
  const gRisk = {
    ok: jOk && nbOk && s4Ok && slotOk,
    state: jOk && nbOk && s4Ok && slotOk ? 'PASS' : 'WAIT',
    label: '⑥ 급변 · 리스크 한도',
    cur: `Δ|Z| ${fmtNum(dz, 2)} · β ${fmtSigned(p.beta_add, 1)}`,
    req: 'Δ≤1.0 · |Netβ|≤2.0',
    note: riskReasons.length ? riskReasons.join(' · ') : `편입 시 Net β ${fmtSigned(projNetBeta, 1)} (여유)`,
  };

  const gates = [gZ, gCarry, gEdge, gOls, gQual, gRisk];
  const passCount = gates.filter((g) => g.ok).length;
  const failed = gates.filter((g) => !g.ok);
  const structReady = gCarry.ok && gOls.ok && gQual.ok; // All structural/carry filters pass -> genuine watchlist!
  const zOnlyWait = structReady && gRisk.ok && !gZ.ok && absZ < 2.4 && (gEdge.ok || edgeAt24 >= 8.0);
  const revCandidate = !gCarry.ok && revCarry >= 1.0 && gOls.ok && gQual.ok;

  return {
    gates,
    passCount,
    failed,
    structReady,
    zOnlyWait,
    revCandidate,
    revSide,
    revCarry,
    needZ: absZ < 2.4 ? 2.4 - absZ : 0,
    needPct: absZ < 2.4 ? (2.4 - absZ) * sdPct : 0,
    absZ,
    sdPct,
  };
}

function renderFxChecklistBox(cur, allPairs, stressVal) {
  const ev = evaluateFxPairGates(cur, allPairs, stressVal);
  const st = String(cur.status || 'WATCH');

  let bannerBg = 'rgba(100,116,139,0.09)';
  let bannerBd = 'rgba(100,116,139,0.28)';
  let bannerCol = 'var(--ink)';
  let headline = '';
  let subline = '';

  if (st === 'OPEN') {
    bannerBg = 'rgba(13,148,136,0.10)';
    bannerBd = 'rgba(13,148,136,0.35)';
    bannerCol = '#0f766e';
    const toTpZ = Math.max(0, ev.absZ - 0.2);
    const toTpPct = toTpZ * ev.sdPct;
    const toStopZ = Math.max(0, 4.0 - ev.absZ);
    const hd = Number(cur.hd || 0);
    headline = `보유 중 (${cur.side}) · 청산/관리 관찰 포인트`;
    subline = `익절(±0.2σ)까지 남은 회귀폭 <b>${fmtNum(toTpZ, 2)}σ (약 ${fmtNum(toTpPct, 2)}%)</b> · 손절(4.0σ) 여유 <b>${fmtNum(toStopZ, 2)}σ</b> · 보유 ${hd}일 (20D 적자손절 잔여 ${Math.max(0, 20 - hd)}d / 45D 만기 잔여 ${Math.max(0, 45 - hd)}d)`;
  } else if (st === 'SIGNAL' || ev.passCount === 6) {
    bannerBg = 'rgba(37,99,235,0.10)';
    bannerBd = 'rgba(37,99,235,0.36)';
    bannerCol = '#1d4ed8';
    headline = `진입 조건 6/6 통과 — 포지션 편입 가능 (${cur.side})`;
    subline = `2F-OLS Z(${fmtSigned(cur.live_z ?? cur.z, 2)}σ) · 3M 캐리(${fmtSigned(cur.carry_pct, 2)}%) · 기대엣지(${fmtNum(cur.edge_x, 1)}x) 모두 충족. 우측 <b>[페어 등록]</b>으로 진입할 수 있습니다.`;
  } else if (ev.zOnlyWait) {
    bannerBg = 'rgba(13,148,136,0.09)';
    bannerBd = 'rgba(13,148,136,0.34)';
    bannerCol = '#0f766e';
    headline = `핵심 진입 후보 (구조·캐리 통과 · |Z|만 대기)`;
    subline = `캐리(${fmtSigned(cur.carry_pct, 2)}%)·β·품질(Q${cur.quality}) 이미 통과! <b>|Z|가 ${fmtNum(ev.needZ, 2)}σ 더 벌어지면 (스프레드 약 ${fmtNum(ev.needPct, 2)}% 추가 괴리)</b> <b>${esc(cur.side)}</b> 진입 시그널이 발생합니다.`;
  } else {
    bannerBg = 'rgba(217,119,6,0.09)';
    bannerBd = 'rgba(217,119,6,0.34)';
    bannerCol = '#b45309';
    const failNames = ev.failed.map((g) => g.label.replace(/^[①-⑥]\s*/, '')).join(', ');
    headline = `현재 방향 진입 보류 (${ev.passCount}/6 통과 · 미충족: ${failNames})`;
    const actions = ev.failed.map((g) => `<b>${esc(g.label.replace(/^[①-⑥]\s*/, ''))}</b>: ${esc(g.note)}`).join(' / ');
    const revNote = ev.revCandidate
      ? `<div style="margin-top:4px;color:#1d4ed8;">💡 <b>관찰 팁:</b> 현 방향(${esc(cur.side)})은 역캐리지만, Z가 반대편(<b>${Number(cur.s1) > 0 ? '+2.40σ 이상' : '-2.40σ 이하'}</b>)으로 반전하면 <b>${esc(ev.revSide)}</b> 방향 캐리 <b>+${fmtNum(ev.revCarry, 2)}%</b>로 실전 진입 후보로 전환됩니다.</div>`
      : '';
    subline = `${actions}${revNote}`;
  }

  const stateBadge = (g) => {
    if (g.ok) return '<span style="color:#0f766e;font-weight:800;font-size:10.5px;">✓ 통과</span>';
    if (g.state === 'WAIT') return '<span style="color:#b45309;font-weight:800;font-size:10.5px;">⏳ 대기</span>';
    return '<span style="color:#b91c1c;font-weight:800;font-size:10.5px;">✕ 차단</span>';
  };

  return `<div style="border:1px solid ${bannerBd};border-radius:9px;padding:10px 12px;background:${bannerBg};display:flex;flex-direction:column;gap:8px;">
    <div>
      <div style="font-size:12.5px;font-weight:900;color:${bannerCol};">${headline}</div>
      <div style="font-size:11.3px;color:var(--ink);margin-top:3px;line-height:1.5;">${subline}</div>
    </div>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:6px;">
      ${ev.gates
        .map(
          (g) => `<div style="padding:6px 8px;border-radius:7px;background:var(--panel);border:1px solid ${g.ok ? 'rgba(13,148,136,0.28)' : g.state === 'WAIT' ? 'rgba(217,119,6,0.34)' : 'rgba(220,38,38,0.28)'};">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;">
            <span style="font-size:10.5px;font-weight:800;color:var(--muted);">${esc(g.label)}</span>
            ${stateBadge(g)}
          </div>
          <div style="font-size:11.8px;font-weight:800;margin-top:2px;">${esc(g.cur)} <span style="font-size:10px;font-weight:600;color:var(--muted);">/ ${esc(g.req)}</span></div>
          <div style="font-size:10.4px;color:${g.ok ? 'var(--muted)' : 'var(--ink)'};margin-top:2px;line-height:1.35;">${esc(g.note)}</div>
        </div>`
        )
        .join('')}
    </div>
  </div>`;
}

function renderFxSection(tm, s, scaleMul, stressVal = null) {
  const dates = tm.dates || [];
  const allPairs = tm.fx_pairs || [];
  const legs = tm.fx_legs || {};
  if (!allPairs.length) return '';

  const openCnt = allPairs.filter((p) => p.status === 'OPEN').length;
  const sigCnt = allPairs.filter((p) => p.status === 'SIGNAL').length;
  const candSet = new Set(
    allPairs
      .filter((p) => {
        const ev = evaluateFxPairGates(p, allPairs, stressVal);
        return p.status === 'OPEN' || p.status === 'SIGNAL' || ev.structReady;
      })
      .map((p) => p.pair)
  );
  const candCnt = candSet.size;
  const extCnt = allPairs.filter((p) => Math.abs(Number(p.live_z ?? p.z ?? 0)) >= 1.8).length;

  const q = fxSearch.trim().toLowerCase();
  let list = allPairs.filter((p) => {
    if (fxFilter === 'ACTIVE' && p.status !== 'OPEN' && p.status !== 'SIGNAL') return false;
    if (fxFilter === 'CANDIDATE' && !candSet.has(p.pair)) return false;
    if (fxFilter === 'EXTREME' && Math.abs(Number(p.live_z ?? p.z ?? 0)) < 1.8) return false;
    if (fxFilter === 'G10' && !p.is_g10) return false;
    if (fxFilter === 'EM' && p.is_g10) return false;
    if (q && !`${p.pair} ${p.side} ${p.status}`.toLowerCase().includes(q)) return false;
    return true;
  });

  list = [...list].sort((a, b) => {
    const za = Math.abs(Number(a.live_z ?? a.z ?? 0));
    const zb = Math.abs(Number(b.live_z ?? b.z ?? 0));
    if (fxSort === 'ABS_Z') return zb - za;
    if (fxSort === 'CARRY') return Number(b.carry_pct || -99) - Number(a.carry_pct || -99);
    if (fxSort === 'DZ') return Number(b.live_dz ?? b.dz ?? -99) - Number(a.live_dz ?? a.dz ?? -99);
    const ra = a.status === 'OPEN' ? 0 : a.status === 'SIGNAL' ? 1 : candSet.has(a.pair) ? 2 : 3;
    const rb = b.status === 'OPEN' ? 0 : b.status === 'SIGNAL' ? 1 : candSet.has(b.pair) ? 2 : 3;
    return ra !== rb ? ra - rb : zb - za;
  });

  if (!selectedFxPair || !allPairs.some((p) => p.pair === selectedFxPair)) {
    selectedFxPair = list[0]?.pair || allPairs[0]?.pair;
  }
  const cur = allPairs.find((p) => p.pair === selectedFxPair) || allPairs[0];
  const leg1 = legs[cur.c1] || { val: [], y2: [] };
  const leg2 = legs[cur.c2] || { val: [], y2: [] };

  const fullRows = dates.map((dt, i) => ({
    dt,
    z: Number(cur.z_series?.[i] ?? 0),
    v1: Number(leg1.val?.[i] ?? 0),
    v2: Number(leg2.val?.[i] ?? 0),
    rdiff: Number(leg1.y2?.[i] ?? 0) - Number(leg2.y2?.[i] ?? 0),
  }));
  const rawVis = filterSeriesByRange(fullRows, 'a4_fx_trend', (r) => r.dt, '6M');
  const v1Base = rawVis[0]?.v1 ?? 0;
  const v2Base = rawVis[0]?.v2 ?? 0;
  const visRows = rawVis.map((r) => ({
    ...r,
    r1: r.v1 - v1Base,
    r2: r.v2 - v2Base,
  }));

  const eff3 = (s?.live_scales?.eff_e3 || 1) * scaleMul;
  const legUsd = cur.raw_leg_1x ? Math.round(cur.raw_leg_1x * eff3) : Math.round(1000000 * scaleMul);
  const lz = Number(cur.live_z ?? cur.z ?? 0);
  const dz = Number(cur.live_dz ?? cur.dz ?? 0);

  return `<div class="panel">
    <div class="panel-head">
      <div>
        <h2 style="margin:0;">② FX4 페어 Z-Score 현황 · 추세 모니터 <span class="count">${allPairs.length} pairs</span></h2>
        <small>통계적 차익거래와 동일하게 전체 45개 FX4 페어의 실시간 2F-OLS Z-Score·3M 캐리·2Y 금리차 추세를 좌우 분할로 비교합니다.</small>
      </div>
      <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
        ${pill(`보유 ${openCnt}건`, 'green')}
        ${pill(`신규 시그널 ${sigCnt}건`, sigCnt ? 'blue' : 'neutral')}
        ${pill(`진입후보 ${candCnt}건`, candCnt ? 'green' : 'neutral')}
        ${pill(`|Z|≥1.8 · ${extCnt}건`, 'amber')}
        <button type="button" class="btn quiet" id="a4-fx-expand-btn" style="padding:4px 9px;font-size:11.5px;">${fxDetailExpanded ? '◫ 좌우 분할 보기' : '⤢ 상세 차트 넓게 보기'}</button>
      </div>
    </div>

    <div style="display:grid;grid-template-columns:${fxDetailExpanded ? '1fr' : 'minmax(420px,1.02fr) minmax(440px,1.18fr)'};gap:12px;padding:12px 14px;">
      <!-- LEFT: 45-PAIR TABLE -->
      <div style="border:1px solid var(--line);border-radius:10px;overflow:hidden;background:var(--panel);display:flex;flex-direction:column;">
        <div style="padding:8px 10px;border-bottom:1px solid var(--line);display:flex;flex-wrap:wrap;gap:6px;align-items:center;justify-content:space-between;background:var(--panel2);">
          <div class="segmented" role="group" aria-label="FX 페어 필터">
            ${[
              ['ALL', `전체 (${allPairs.length})`],
              ['CANDIDATE', `진입후보 (${candCnt})`],
              ['ACTIVE', `보유·시그널 (${openCnt + sigCnt})`],
              ['EXTREME', `|Z|≥1.8 (${extCnt})`],
              ['G10', 'G10'],
              ['EM', 'EM'],
            ]
              .map(([k, lbl]) => `<button type="button" data-fx-filter="${k}" class="${fxFilter === k ? 'on' : ''}">${lbl}</button>`)
              .join('')}
          </div>
          <div style="display:flex;gap:6px;align-items:center;">
            <select id="a4-fx-sort" style="font-size:11.5px;padding:3px 7px;">
              <option value="PRIORITY" ${fxSort === 'PRIORITY' ? 'selected' : ''}>우선순위순</option>
              <option value="ABS_Z" ${fxSort === 'ABS_Z' ? 'selected' : ''}>|Z| 큰 순</option>
              <option value="CARRY" ${fxSort === 'CARRY' ? 'selected' : ''}>3M 캐리순</option>
              <option value="DZ" ${fxSort === 'DZ' ? 'selected' : ''}>Δ|Z| 확대순</option>
            </select>
            <input id="a4-fx-search" type="text" placeholder="통화 검색 (EUR, JPY...)" value="${esc(fxSearch)}" style="width:128px;font-size:11.5px;padding:3px 8px;">
          </div>
        </div>
        <div class="table-scroll" style="max-height:540px;overflow-y:auto;">
          <table class="wide-table" style="font-size:11.6px;">
            <thead>
              <tr>
                <th>페어 / 방향</th>
                <th class="number">실시간 2F-Z</th>
                <th class="number">Δ|Z|</th>
                <th class="number">β / 상관</th>
                <th class="number">3M 캐리</th>
                <th>상태</th>
              </tr>
            </thead>
            <tbody>
              ${
                list.length
                  ? list
                      .map((p) => {
                        const isSel = p.pair === cur.pair;
                        const dzV = Number(p.live_dz ?? p.dz ?? 0);
                        return `<tr class="a4-fx-trend-row ${isSel ? 'selected' : ''}" data-pair="${esc(p.pair)}" style="cursor:pointer;${isSel ? 'background:rgba(37,99,235,0.09);' : ''}">
                          <td>
                            <b>${esc(p.pair)}</b> ${p.is_g10 ? '' : '<span class="muted" style="font-size:10px;">EM</span>'}
                            <div class="pair-sub">${esc(p.side)}${p.hd != null ? ` · ${p.hd}d` : ''}</div>
                          </td>
                          <td class="number">${fxZGaugeHtml(p)}</td>
                          <td class="number" style="${dzV >= 1.0 ? 'color:#d97706;font-weight:800;' : ''}">${fmtSigned(dzV, 2)}</td>
                          <td class="number">${fmtNum(p.beta, 2)}<div class="pair-sub">r ${fmtNum(p.corr, 2)}</div></td>
                          <td class="number"><b class="${Number(p.carry_pct) >= 1.0 ? 'green' : Number(p.carry_pct) < 0 ? 'red' : ''}">${fmtSigned(p.carry_pct, 2)}%</b></td>
                          <td>${p.status === 'WATCH' && candSet.has(p.pair) ? pill('진입후보', 'green') : fxStatusPill(p.status)}</td>
                        </tr>`;
                      })
                      .join('')
                  : `<tr><td colspan="6" class="empty">조건에 맞는 FX 페어가 없습니다.</td></tr>`
              }
            </tbody>
          </table>
        </div>
      </div>

      <!-- RIGHT: SELECTED PAIR DETAIL CHARTS -->
      <div style="border:1px solid var(--line);border-radius:10px;padding:12px 14px;background:var(--panel);display:flex;flex-direction:column;gap:10px;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:8px;">
          <div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <h3 style="margin:0;font-size:16px;">${esc(cur.pair)}</h3>
              ${fxStatusPill(cur.status)}
              <span style="font-size:12px;font-weight:700;color:var(--muted);">${esc(cur.side)}</span>
            </div>
            <div style="font-size:11.5px;color:var(--muted);margin-top:3px;">
              ${cur.c1} 스팟 <b>${fmtNum(cur.c1_spot, 4)}</b> (${fmtSigned(cur.c1_chg_pct, 2)}%) · ${cur.c2} 스팟 <b>${fmtNum(cur.c2_spot, 4)}</b> (${fmtSigned(cur.c2_chg_pct, 2)}%)
              ${cur.entry_date ? ` · 진입일 <b>${esc(cur.entry_date)}</b> (${cur.hd}d)` : ''}
            </div>
          </div>
          <button type="button" class="btn primary a4-open-fx-pair"
            data-c1="${esc(cur.c1)}" data-c2="${esc(cur.c2)}" data-s1="${cur.s1}" data-s2="${cur.s2}" data-mio="${(legUsd / 1e6).toFixed(2)}"
            style="padding:5px 10px;font-size:11.5px;">페어 등록</button>
        </div>

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(125px,1fr));gap:8px;">
          <div style="padding:8px 10px;border-radius:8px;background:var(--panel2);border:1px solid var(--line);">
            <div style="font-size:10.5px;color:var(--muted);font-weight:700;">실시간 2F-OLS Z</div>
            <div style="font-size:15px;font-weight:900;color:${Math.abs(lz) >= 3.5 ? '#dc2626' : Math.abs(lz) >= 2.4 ? '#d97706' : '#2563eb'};">${fmtSigned(lz, 2)}σ</div>
            <div style="font-size:10.5px;color:var(--muted);">${cur.entry_z != null ? `진입 ${fmtSigned(cur.entry_z, 2)}σ` : `Δ|Z| ${fmtSigned(dz, 2)}`}</div>
          </div>
          <div style="padding:8px 10px;border-radius:8px;background:var(--panel2);border:1px solid var(--line);">
            <div style="font-size:10.5px;color:var(--muted);font-weight:700;">3M Forward 캐리</div>
            <div style="font-size:15px;font-weight:900;" class="${Number(cur.carry_pct) >= 1.0 ? 'green' : 'red'}">${fmtSigned(cur.carry_pct, 2)}%</div>
            <div style="font-size:10.5px;color:var(--muted);">기준 ≥ +1.00% (${Number(cur.carry_pct) >= 1.0 ? '통과' : '미달'})</div>
          </div>
          <div style="padding:8px 10px;border-radius:8px;background:var(--panel2);border:1px solid var(--line);">
            <div style="font-size:10.5px;color:var(--muted);font-weight:700;">OLS β · 1σ(잔차)</div>
            <div style="font-size:15px;font-weight:900;">${fmtNum(cur.beta, 2)} <span style="font-size:11.5px;font-weight:600;color:var(--muted);">/ ${fmtNum(cur.sd_pct, 2)}%</span></div>
            <div style="font-size:10.5px;color:var(--muted);">상관 r = ${fmtNum(cur.corr, 2)} · Q${cur.quality}</div>
          </div>
          <div style="padding:8px 10px;border-radius:8px;background:var(--panel2);border:1px solid var(--line);">
            <div style="font-size:10.5px;color:var(--muted);font-weight:700;">2Y 금리차 · Edge</div>
            <div style="font-size:15px;font-weight:900;">${fmtSigned(cur.rate_diff_2y, 2)}%p</div>
            <div style="font-size:10.5px;color:var(--muted);">기대 엣지 ${fmtNum(cur.edge_x, 1)}x · β기여 ${fmtSigned(cur.beta_add, 1)}</div>
          </div>
        </div>

        ${renderFxChecklistBox(cur, allPairs, stressVal)}

        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;">
          <span style="font-size:11.5px;font-weight:800;color:var(--muted);">기간 선택 (${esc(visRows[0]?.dt || '')} ~ ${esc(visRows.at(-1)?.dt || '')} · ${visRows.length}영업일)</span>
          ${renderRangeControls('a4_fx_trend', {
            presets: ['1M', '3M', '6M', 'YTD', '1Y'],
            defaultPreset: '6M',
            minDate: dates[0] || '',
            maxDate: dates.at(-1) || '',
            compact: true,
          })}
        </div>

        <div style="border:1px solid var(--line);border-radius:9px;padding:8px;background:var(--panel2);">
          ${renderFxZScoreSvg(cur, visRows)}
        </div>
        <div style="border:1px solid var(--line);border-radius:9px;padding:8px;background:var(--panel2);">
          ${renderFxLegsAndRatesSvg(cur, visRows)}
        </div>
      </div>
    </div>
  </div>`;
}

// =========================================================================
// SHORT-TERM TACTICAL BOOK TREND MONITOR (TY 3B + FX 1E-5)
// =========================================================================
function renderStTyPriceSvg(b120, tyMeta, bookTy) {
  const ct = getChartTheme();
  const ink = ct.ink || '#0f172a';
  const dts = b120?.dates || [];
  const px = b120?.ty_px || [];
  const e3 = b120?.ty_ema3 || [];
  const e15 = b120?.ty_ema15 || [];
  const sig = b120?.sig_3b || [];
  if (!dts.length || !px.length) return '<div class="empty">단기 금리 시계열이 없습니다.</div>';

  const n = dts.length;
  const bookPx = bookTy && Number(bookTy.entry_futures_px) > 10 && Number(bookTy.entry_futures_px) !== 100 ? Number(bookTy.entry_futures_px) : null;
  const vals = [...px, ...e3, ...e15].map(Number).filter(Number.isFinite);
  if (bookPx !== null) vals.push(bookPx);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const pad = Math.max(0.15, (hi - lo) * 0.12);
  lo -= pad; hi += pad;
  const w = 1040, h = 235, padL = 72, padR = 92, padT = 30, padB = 26;
  const x = (i) => padL + (i * (w - padL - padR)) / Math.max(1, n - 1);
  const y = (v) => padT + ((hi - v) / Math.max(1e-6, hi - lo)) * (h - padT - padB);
  const pathOf = (arr) => arr.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(Number(v)).toFixed(1)}`).join(' ');
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => lo + (hi - lo) * f);
  const stepX = Math.max(1, Math.floor(n / 6));
  const xTicks = dts.map((dt, i) => [i, dt]).filter((_, i) => i === 0 || i === n - 1 || i % stepX === 0);

  // Active signal shaded spans
  const spans = [];
  for (let i = 0; i < n; i++) {
    const sv = Number(sig[i] || 0);
    if (Math.abs(sv) > 1e-6) {
      const x0 = x(Math.max(0, i - 0.5));
      const x1 = x(Math.min(n - 1, i + 0.5));
      spans.push(`<rect x="${x0.toFixed(1)}" y="${padT}" width="${Math.max(2, x1 - x0).toFixed(1)}" height="${(h - padT - padB).toFixed(1)}" fill="${sv > 0 ? 'rgba(13,148,136,0.13)' : 'rgba(220,38,38,0.11)'}"/>`);
    }
  }
  const lastPx = Number(px[n - 1]);
  return `<svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto;display:block;" role="img" aria-label="TY 단기 금리 집행가 및 EMA 3/15D">
    <g transform="translate(${padL}, 15)" style="font-size:11px;font-weight:700;fill:${ink};">
      <line x1="0" y1="-4" x2="18" y2="-4" stroke="#2563eb" stroke-width="2.5"/>
      <text x="23" y="0" fill="${ink}">${esc(tyMeta.contract || 'TYH27')} 선물가 (${esc(fmtFutPx('TY', lastPx, 3))})</text>
      <line x1="205" y1="-4" x2="223" y2="-4" stroke="#0d9488" stroke-width="1.7"/>
      <text x="228" y="0" fill="#0d9488">EMA 3D</text>
      <line x1="295" y1="-4" x2="313" y2="-4" stroke="#d97706" stroke-width="1.7" stroke-dasharray="4 3"/>
      <text x="318" y="0" fill="#b45309">EMA 15D</text>
      <rect x="390" y="-10" width="12" height="10" fill="rgba(13,148,136,0.22)"/>
      <text x="407" y="0" fill="${ink}">LONG 활성</text>
      <rect x="480" y="-10" width="12" height="10" fill="rgba(220,38,38,0.20)"/>
      <text x="497" y="0" fill="${ink}">SHORT 활성</text>
      ${bookPx !== null ? `<line x1="585" y1="-4" x2="603" y2="-4" stroke="#059669" stroke-width="2" stroke-dasharray="2 2"/><text x="608" y="0" fill="#059669">실보유 평단 ${esc(fmtFutPx('TY', bookPx, 3))}</text>` : ''}
    </g>
    ${spans.join('')}
    ${ticks.map((tv) => `
      <line x1="${padL}" x2="${w - padR}" y1="${y(tv).toFixed(1)}" y2="${y(tv).toFixed(1)}" stroke="${ct.grid}" stroke-dasharray="3 3"/>
      <text x="${padL - 7}" y="${(y(tv) + 4).toFixed(1)}" text-anchor="end" fill="${ink}" font-size="10.5" font-weight="600">${fmtNum(tv, 2)}</text>`).join('')}
    ${bookPx !== null ? `<line x1="${padL}" x2="${w - padR}" y1="${y(bookPx).toFixed(1)}" y2="${y(bookPx).toFixed(1)}" stroke="#059669" stroke-width="1.8" stroke-dasharray="2 2"/>` : ''}
    <path d="${pathOf(e15)}" fill="none" stroke="#d97706" stroke-width="1.6" stroke-dasharray="4 3"/>
    <path d="${pathOf(e3)}" fill="none" stroke="#0d9488" stroke-width="1.6"/>
    <path d="${pathOf(px)}" fill="none" stroke="#2563eb" stroke-width="2.3"/>
    <circle cx="${x(n - 1).toFixed(1)}" cy="${y(lastPx).toFixed(1)}" r="4" fill="#2563eb" stroke="#fff" stroke-width="1.4"/>
    <text x="${w - padR + 6}" y="${(y(lastPx) + 3.5).toFixed(1)}" fill="#2563eb" font-size="11" font-weight="900">${esc(fmtFutPx('TY', lastPx, 3))}</text>
    ${xTicks.map(([idx, dt]) => `<text x="${x(idx).toFixed(1)}" y="${h - 7}" text-anchor="${idx === 0 ? 'start' : idx === n - 1 ? 'end' : 'middle'}" fill="${ink}" font-size="10.5" font-weight="600">${dt.slice(2)}</text>`).join('')}
  </svg>`;
}

function renderStBreadthSvg(b120) {
  const ct = getChartTheme();
  const ink = ct.ink || '#0f172a';
  const dts = b120?.dates || [];
  const bl = b120?.breadth_long || [];
  const bs = b120?.breadth_short || [];
  const cta = b120?.uxy_cta || [];
  if (!dts.length) return '';
  const n = dts.length;
  const w = 1040, h = 165, padL = 72, padR = 92, padT = 26, padB = 24;
  const x = (i) => padL + (i * (w - padL - padR)) / Math.max(1, n - 1);
  const yB = (v) => padT + ((6.5 - v) / 13.0) * (h - padT - padB); // -6.5 .. +6.5
  const yC = (v) => yB(Number(v || 0) * 6.0); // scale CTA [-1, +1] to [-6, +6]
  const stepX = Math.max(1, Math.floor(n / 6));
  const xTicks = dts.map((dt, i) => [i, dt]).filter((_, i) => i === 0 || i === n - 1 || i % stepX === 0);
  const barW = Math.max(2, ((w - padL - padR) / n) * 0.65);
  const ctaPath = cta.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${yC(v).toFixed(1)}`).join(' ');
  const lastCta = Number(cta[n - 1] || 0);
  return `<svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto;display:block;" role="img" aria-label="6종 글로벌 일치 수 및 UXY CTA 추이">
    <g transform="translate(${padL}, 14)" style="font-size:11px;font-weight:700;fill:${ink};">
      <rect x="0" y="-9" width="11" height="9" fill="rgba(13,148,136,0.55)"/>
      <text x="15" y="0" fill="#0f766e">LONG 일치 (현재 ${bl[n - 1] || 0}/6)</text>
      <rect x="155" y="-9" width="11" height="9" fill="rgba(220,38,38,0.50)"/>
      <text x="170" y="0" fill="#b91c1c">SHORT 일치 (현재 ${bs[n - 1] || 0}/6)</text>
      <line x1="335" y1="-4" x2="355" y2="-4" stroke="#2563eb" stroke-width="2.2"/>
      <text x="360" y="0" fill="#2563eb">UXY CTA 7·14·21D (현재 ${fmtSigned(lastCta, 2)} · 기준 ±0.25)</text>
    </g>
    <line x1="${padL}" x2="${w - padR}" y1="${yB(5).toFixed(1)}" y2="${yB(5).toFixed(1)}" stroke="#0d9488" stroke-width="1.3" stroke-dasharray="4 3"/>
    <text x="${w - padR + 6}" y="${(yB(5) + 3.5).toFixed(1)}" fill="#0d9488" font-size="10.5" font-weight="800">+5/6 진입선</text>
    <line x1="${padL}" x2="${w - padR}" y1="${yB(-5).toFixed(1)}" y2="${yB(-5).toFixed(1)}" stroke="#dc2626" stroke-width="1.3" stroke-dasharray="4 3"/>
    <text x="${w - padR + 6}" y="${(yB(-5) + 3.5).toFixed(1)}" fill="#dc2626" font-size="10.5" font-weight="800">−5/6 진입선</text>
    <line x1="${padL}" x2="${w - padR}" y1="${yB(0).toFixed(1)}" y2="${yB(0).toFixed(1)}" stroke="${ct.zero}" stroke-width="1.1"/>
    ${[-6, -3, 0, 3, 6].map((tv) => `<text x="${padL - 7}" y="${(yB(tv) + 3.5).toFixed(1)}" text-anchor="end" fill="${ink}" font-size="10" font-weight="600">${tv > 0 ? '+' + tv : tv}</text>`).join('')}
    ${dts.map((dt, i) => {
      const l = Number(bl[i] || 0), s = Number(bs[i] || 0);
      const cx = x(i) - barW / 2;
      let out = '';
      if (l > 0) out += `<rect x="${cx.toFixed(1)}" y="${yB(l).toFixed(1)}" width="${barW.toFixed(1)}" height="${(yB(0) - yB(l)).toFixed(1)}" fill="rgba(13,148,136,0.50)"><title>[${dt}] LONG ${l}/6 · SHORT ${s}/6 · UXY CTA ${fmtSigned(cta[i], 2)}</title></rect>`;
      if (s > 0) out += `<rect x="${cx.toFixed(1)}" y="${yB(0).toFixed(1)}" width="${barW.toFixed(1)}" height="${(yB(-s) - yB(0)).toFixed(1)}" fill="rgba(220,38,38,0.48)"><title>[${dt}] LONG ${l}/6 · SHORT ${s}/6 · UXY CTA ${fmtSigned(cta[i], 2)}</title></rect>`;
      return out;
    }).join('')}
    <path d="${ctaPath}" fill="none" stroke="#2563eb" stroke-width="2.1"/>
    ${xTicks.map(([idx, dt]) => `<text x="${x(idx).toFixed(1)}" y="${h - 6}" text-anchor="${idx === 0 ? 'start' : idx === n - 1 ? 'end' : 'middle'}" fill="${ink}" font-size="10" font-weight="600">${dt.slice(2)}</text>`).join('')}
  </svg>`;
}

function renderStFxZSvg(ccy, dts, ser) {
  const ct = getChartTheme();
  const ink = ct.ink || '#0f172a';
  const zdy = ser?.z_dy || [];
  const zfx = ser?.z_fx || [];
  if (!dts.length || !zdy.length) return '<div class="empty">단기 FX 시계열이 없습니다.</div>';
  const n = dts.length;
  const allV = [...zdy, ...zfx, 1.5, -1.5].map(Number).filter(Number.isFinite);
  const absMax = Math.max(2.0, Math.min(4.2, Math.max(...allV.map(Math.abs)) + 0.3));
  const lo = -absMax, hi = absMax;
  const w = 1040, h = 210, padL = 62, padR = 88, padT = 28, padB = 24;
  const x = (i) => padL + (i * (w - padL - padR)) / Math.max(1, n - 1);
  const y = (v) => padT + ((hi - v) / (hi - lo)) * (h - padT - padB);
  const pathOf = (arr) => arr.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(Math.max(lo, Math.min(hi, Number(v || 0)))).toFixed(1)}`).join(' ');
  const stepX = Math.max(1, Math.floor(n / 6));
  const xTicks = dts.map((dt, i) => [i, dt]).filter((_, i) => i === 0 || i === n - 1 || i % stepX === 0);
  const ldy = Number(zdy[n - 1] || 0), lfx = Number(zfx[n - 1] || 0);
  return `<svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto;display:block;" role="img" aria-label="${esc(ccy)} 5D 2Y 금리차 z_dy vs 환율 z_fx">
    <g transform="translate(${padL}, 15)" style="font-size:11px;font-weight:700;fill:${ink};">
      <line x1="0" y1="-4" x2="18" y2="-4" stroke="#2563eb" stroke-width="2.5"/>
      <text x="23" y="0" fill="#2563eb">① 5D 2Y 금리차 z_dy (현재 ${fmtSigned(ldy, 2)}σ · 진입 ±1.25σ)</text>
      <line x1="340" y1="-4" x2="358" y2="-4" stroke="#0d9488" stroke-width="1.9" stroke-dasharray="4 3"/>
      <text x="363" y="0" fill="#0d9488">② 5D 환율 반응 z_fx (현재 ${fmtSigned(lfx, 2)}σ)</text>
    </g>
    <line x1="${padL}" x2="${w - padR}" y1="${y(1.25).toFixed(1)}" y2="${y(1.25).toFixed(1)}" stroke="#0d9488" stroke-width="1.3" stroke-dasharray="4 3"/>
    <text x="${w - padR + 6}" y="${(y(1.25) + 3.5).toFixed(1)}" fill="#0d9488" font-size="10.5" font-weight="800">+1.25σ LONG</text>
    <line x1="${padL}" x2="${w - padR}" y1="${y(-1.25).toFixed(1)}" y2="${y(-1.25).toFixed(1)}" stroke="#dc2626" stroke-width="1.3" stroke-dasharray="4 3"/>
    <text x="${w - padR + 6}" y="${(y(-1.25) + 3.5).toFixed(1)}" fill="#dc2626" font-size="10.5" font-weight="800">−1.25σ SHORT</text>
    <line x1="${padL}" x2="${w - padR}" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}" stroke="${ct.zero}" stroke-width="1.1"/>
    ${[-2.5, -1.25, 0, 1.25, 2.5].filter((tv) => tv >= lo && tv <= hi).map((tv) => `<text x="${padL - 7}" y="${(y(tv) + 3.5).toFixed(1)}" text-anchor="end" fill="${ink}" font-size="10" font-weight="600">${fmtSigned(tv, 2)}</text>`).join('')}
    <path d="${pathOf(zfx)}" fill="none" stroke="#0d9488" stroke-width="1.8" stroke-dasharray="4 3"/>
    <path d="${pathOf(zdy)}" fill="none" stroke="#2563eb" stroke-width="2.4"/>
    <circle cx="${x(n - 1).toFixed(1)}" cy="${y(ldy).toFixed(1)}" r="4" fill="#2563eb" stroke="#fff" stroke-width="1.3"/>
    ${xTicks.map(([idx, dt]) => `<text x="${x(idx).toFixed(1)}" y="${h - 6}" text-anchor="${idx === 0 ? 'start' : idx === n - 1 ? 'end' : 'middle'}" fill="${ink}" font-size="10" font-weight="600">${dt.slice(2)}</text>`).join('')}
  </svg>`;
}

function renderStFxSpotSvg(ccy, dts, ser, atr25Pct) {
  const ct = getChartTheme();
  const ink = ct.ink || '#0f172a';
  const sp = ser?.spot || [];
  const cy = ser?.carry_long || [];
  if (!dts.length || !sp.length) return '';
  const n = dts.length;
  const vals = sp.map(Number).filter(Number.isFinite);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const pad = Math.max((hi - lo) * 0.12, hi * 0.005);
  lo -= pad; hi += pad;
  const w = 1040, h = 165, padL = 62, padR = 88, padT = 26, padB = 24;
  const x = (i) => padL + (i * (w - padL - padR)) / Math.max(1, n - 1);
  const y = (v) => padT + ((hi - v) / Math.max(1e-6, hi - lo)) * (h - padT - padB);
  const pathOf = (arr) => arr.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(Number(v)).toFixed(1)}`).join(' ');
  const dec = ccy === 'JPY' ? 2 : 4;
  const lastSp = Number(sp[n - 1]);
  const bandPct = Number(atr25Pct || 1.0) / 100.0;
  const hiBand = lastSp * (1 + bandPct), loBand = lastSp * (1 - bandPct);
  const stepX = Math.max(1, Math.floor(n / 6));
  const xTicks = dts.map((dt, i) => [i, dt]).filter((_, i) => i === 0 || i === n - 1 || i % stepX === 0);
  const lastCy = Number(cy[n - 1] || 0);
  return `<svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto;display:block;" role="img" aria-label="${esc(ser.pair || ccy)} 현물 환율 및 2.5 ATR 트레일링 폭">
    <g transform="translate(${padL}, 14)" style="font-size:11px;font-weight:700;fill:${ink};">
      <line x1="0" y1="-4" x2="18" y2="-4" stroke="#0f172a" stroke-width="2.2"/>
      <text x="23" y="0" fill="${ink}">${esc(ser.pair || ccy)} 현물 (${fmtNum(lastSp, dec)}) · 2.5 ATR 폭 ±${fmtNum(atr25Pct, 2)}% (${fmtNum(loBand, dec)} ~ ${fmtNum(hiBand, dec)})</text>
      <text x="640" y="0" fill="${lastCy >= 0 ? '#0d9488' : '#dc2626'}">3M 캐리(LONG 기준): ${fmtSigned(lastCy, 2)}%/yr</text>
    </g>
    <rect x="${padL}" y="${Math.max(padT, y(hiBand)).toFixed(1)}" width="${(w - padL - padR).toFixed(1)}" height="${Math.max(4, Math.min(h - padB, y(loBand)) - Math.max(padT, y(hiBand))).toFixed(1)}" fill="rgba(245,158,11,0.10)"/>
    ${[lo, (lo + hi) / 2, hi].map((tv) => `
      <line x1="${padL}" x2="${w - padR}" y1="${y(tv).toFixed(1)}" y2="${y(tv).toFixed(1)}" stroke="${ct.grid}" stroke-dasharray="3 3"/>
      <text x="${padL - 7}" y="${(y(tv) + 3.5).toFixed(1)}" text-anchor="end" fill="${ink}" font-size="10" font-weight="600">${fmtNum(tv, dec)}</text>`).join('')}
    <path d="${pathOf(sp)}" fill="none" stroke="#334155" stroke-width="2.1"/>
    <circle cx="${x(n - 1).toFixed(1)}" cy="${y(lastSp).toFixed(1)}" r="3.8" fill="#2563eb"/>
    <text x="${w - padR + 6}" y="${(y(lastSp) + 3.5).toFixed(1)}" fill="#2563eb" font-size="10.5" font-weight="900">${fmtNum(lastSp, dec)}</text>
    ${xTicks.map(([idx, dt]) => `<text x="${x(idx).toFixed(1)}" y="${h - 6}" text-anchor="${idx === 0 ? 'start' : idx === n - 1 ? 'end' : 'middle'}" fill="${ink}" font-size="10" font-weight="600">${dt.slice(2)}</text>`).join('')}
  </svg>`;
}

function renderShortTermTrendsSection(data, bookMap) {
  const stBlk = data?.short_term || {};
  const stLive = stBlk.live || {};
  const stTrends = data?.trends_monitor?.short_term || {};
  const b120 = stTrends.bond_120 || {};
  const f120 = stTrends.fx_120 || {};
  const bondRows = stLive.bond_rows || [];
  const sigBonds = bondRows.filter((r) => !r.is_exec);
  const tyRow = bondRows.find((r) => r.is_exec) || { cid: 'TY', contract: 'TYH27', sizing: {} };
  const brd = stLive.bond_breadth || { long_cnt: 0, short_cnt: 0, req: 5, regime: '중립 관망' };
  const uxySigRow = sigBonds.find((r) => r.cid === 'UXY') || {};
  const uxyCta = Number(uxySigRow.cta_7_14_21 || 0);
  const tyTgtCt = Number(tyRow.sizing?.T200?.live_ct || 0);
  const tyRefCt = Number(tyRow.sizing?.T200?.ref_ct || 50);

  // Closest bonds to ±0.25 EWMA threshold for "what needs to change" guidance
  const needLong = Math.max(0, 5 - (brd.long_cnt || 0));
  const needShort = Math.max(0, 5 - (brd.short_cnt || 0));
  const nearLong = sigBonds.filter((r) => Number(r.ewma_3_15) <= 0.25).sort((a, b) => Number(b.ewma_3_15) - Number(a.ewma_3_15)).slice(0, 2);
  const nearShort = sigBonds.filter((r) => Number(r.ewma_3_15) >= -0.25).sort((a, b) => Number(a.ewma_3_15) - Number(b.ewma_3_15)).slice(0, 2);

  // Short-Term FX 1E-5 selected currency
  const fxRows = stLive.fx_rows || [];
  const curFx = fxRows.find((r) => r.ccy === selectedStCcy) || fxRows[0] || {};
  selectedStCcy = curFx.ccy || 'EUR';
  const curFxSer = f120.by_ccy?.[selectedStCcy] || {};
  const fDates = f120.dates || [];
  const sdSpBp = Number(curFx.sd_sp_bp || 8.0);
  const dBpNow = Number(curFx.d_y2_5d_bp || 0);
  const thBp = 1.25 * sdSpBp;
  const remBp = Math.max(0, thBp - Math.abs(dBpNow));
  const cyLong = Number(curFx.carry_long_pct || 0);
  const cyValidDir = cyLong >= 0.5 ? 'LONG' : (cyLong <= -0.5 ? 'SHORT' : '양방향 캐리 미달');
  const not200M = ((curFx.sizing?.T200?.notional || 1300000) / 1e6).toFixed(2);

  return `
    <!-- SHORT-TERM PART 1: TY 3B RATES MONITOR -->
    <div class="panel" style="margin-bottom:14px;border-top:3px solid #2563eb;">
      <div class="panel-head">
        <div>
          <h2 style="margin:0;">단기 ③ 금리 전술 추세 모니터 — 6종 글로벌 일치 → TY 단독 집행 (3B)</h2>
          <small>미·독 6종목의 3/15D EWMA가 5종목 이상 같은 방향(±0.25 초과) + UXY CTA(7·14·21D) ±0.25 확인 시 유동성 최상위 <b>TY(${esc(tyRow.contract || 'TYH27')})</b> 단독 체결</small>
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          ${pill(`LONG ${brd.long_cnt}/6 · SHORT ${brd.short_cnt}/6`, brd.long_cnt >= 5 ? 'green' : brd.short_cnt >= 5 ? 'red' : 'neutral')}
          <button type="button" class="btn ${tyTgtCt !== 0 ? 'primary' : 'quiet'} a4-open-st-ty" data-ct="${tyTgtCt || -tyRefCt}" style="padding:5px 10px;font-size:11.5px;">TY 3B 주문 등록 (${tyTgtCt ? fmtSigned(tyTgtCt, 0) + 'ct' : `참고 ${tyRefCt}ct`})</button>
        </div>
      </div>

      <!-- 6 SIGNAL BONDS + 1 TY EXECUTION STRIP -->
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:8px;padding:10px 14px 4px;">
        ${sigBonds.map((r) => {
          const ew = Number(r.ewma_3_15 || 0);
          const col = ew > 0.25 ? '#0d9488' : ew < -0.25 ? '#dc2626' : '#64748b';
          const spk = b120.ewma_by_cid?.[r.cid] || [];
          return `<div style="border:1px solid var(--line);border-left:3px solid ${col};border-radius:8px;padding:8px 10px;background:var(--panel2);">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <b style="font-size:12px;">${esc(r.cid)}</b>
              <span style="font-size:10.5px;font-weight:800;color:${col};">${ew > 0.25 ? 'LONG ✓' : ew < -0.25 ? 'SHORT ✓' : '중립'}</span>
            </div>
            <div style="font-size:14px;font-weight:900;color:${col};margin:2px 0;">EWMA ${fmtSigned(ew, 2)}</div>
            <div style="font-size:10.5px;color:var(--muted);">CTA ${fmtSigned(r.cta_7_14_21, 2)} · ${fmtSigned(r.chg_bp, 1)}bp</div>
            ${renderMiniSparkline(spk, col)}
          </div>`;
        }).join('')}
        <div style="border:1.5px solid #2563eb;border-radius:8px;padding:8px 10px;background:rgba(37,99,235,0.06);">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <b style="font-size:12px;color:#2563eb;">★ TY 집행</b>
            ${pill(tyRow.contract || 'TYH27', 'blue')}
          </div>
          <div style="font-size:14px;font-weight:900;margin:2px 0;">${esc(fmtFutPx('TY', tyRow.live_px, 3))}</div>
          <div style="font-size:10.5px;color:var(--muted);">DV01 $65/ct · ${tyTgtCt ? `목표 ${fmtSigned(tyTgtCt, 0)}ct` : `신호시 ~${tyRefCt}ct`}</div>
          ${renderMiniSparkline(b120.ty_px || [], '#2563eb')}
        </div>
      </div>

      <!-- ENTRY CONDITION CHECKLIST BOX -->
      <div style="margin:8px 14px;padding:10px 12px;border-radius:9px;background:var(--panel2);border:1px solid var(--line);font-size:12px;line-height:1.6;">
        <div style="font-weight:800;margin-bottom:4px;">지금 TY 3B 진입까지 필요한 변화 (체크리스트)</div>
        <div>① <b>글로벌 6종 일치 (기준 ≥5/6 · |EWMA| &gt; 0.25)</b>:
          현재 <b class="green">LONG ${brd.long_cnt}/6</b> · <b class="red">SHORT ${brd.short_cnt}/6</b>
          → ${brd.long_cnt >= 5 ? '<b class="green">LONG 게이트 통과!</b>' : brd.short_cnt >= 5 ? '<b class="red">SHORT 게이트 통과!</b>' : `<b>SHORT 진입</b>은 <b>${needShort}종목 추가 하락</b> 필요 (근접: ${nearShort.map((x) => `${x.cid} ${fmtSigned(x.ewma_3_15, 2)}`).join(', ')}) · <b>LONG 진입</b>은 <b>${needLong}종목 추가 상승</b> 필요 (근접: ${nearLong.map((x) => `${x.cid} ${fmtSigned(x.ewma_3_15, 2)}`).join(', ')})`}
        </div>
        <div>② <b>UXY CTA 7·14·21D 확인 (기준 ±0.25 이상 같은 방향)</b>:
          현재 UXY CTA = <b class="${clsVal(uxyCta)}">${fmtSigned(uxyCta, 2)}</b> (${Math.abs(uxyCta) >= 0.25 ? `<span class="${clsVal(uxyCta)}">${uxyCta > 0 ? 'LONG' : 'SHORT'} 방향 확인됨 ✓</span>` : '±0.25 미달 · 관망'}) · <b>체결</b>: 조건 충족 즉시 <b>TY(${esc(tyRow.contract || 'TYH27')})</b> 집행 (동일 방향 ±15% 데드밴드)
        </div>
      </div>

      <div style="padding:4px 14px 10px;">
        <div style="border:1px solid var(--line);border-radius:9px;padding:8px;background:var(--panel2);margin-bottom:10px;">
          ${renderStTyPriceSvg(b120, tyRow, bookMap?.TY || null)}
        </div>
        <div style="border:1px solid var(--line);border-radius:9px;padding:8px;background:var(--panel2);">
          ${renderStBreadthSvg(b120)}
        </div>
      </div>
    </div>

    <!-- SHORT-TERM PART 2: FX 1E-5 MONITOR -->
    <div class="panel" style="border-top:3px solid #f59e0b;">
      <div class="panel-head">
        <div>
          <h2 style="margin:0;">단기 ④ FX 전술 추세 모니터 — G10 7통화 2Y 금리차 선행 (1E-5)</h2>
          <small>좌측 통화를 클릭하면 최근 120영업일 <b>5D 2Y 금리차(z_dy) vs 5D 환율(z_fx) 시차 차트</b>와 <b>진입까지 필요한 정확한 금리차 변화(bp)</b>를 확인합니다.</small>
        </div>
        ${pill(`기준일 ${fDates.at(-1) || stLive.as_of || '—'}`, 'neutral')}
      </div>

      <div style="display:grid;grid-template-columns:minmax(265px,330px) 1fr;gap:12px;padding:12px 14px;">
        <!-- LEFT: 7 G10 CURRENCIES LIST -->
        <div style="border:1px solid var(--line);border-radius:9px;overflow:hidden;">
          <table class="wide-table" style="font-size:11.6px;">
            <thead><tr><th>통화 / 후보</th><th class="number">z_dy</th><th class="number">캐리</th><th class="number">게이트</th></tr></thead>
            <tbody>
              ${fxRows.map((fr) => {
                const isSel = fr.ccy === selectedStCcy;
                const gCnt = (fr.g1_rate ? 1 : 0) + (fr.g2_catchup ? 1 : 0) + (fr.g3_carry ? 1 : 0);
                return `<tr class="a4-st-fx-row" data-st-ccy="${esc(fr.ccy)}" style="cursor:pointer;${isSel ? 'background:rgba(37,99,235,0.10);outline:1.5px solid #2563eb;' : ''}">
                  <td><b>${esc(fr.ccy)}</b> <span class="${fr.dir_cand === 'LONG' ? 'green' : 'red'}" style="font-weight:700;">${esc(fr.dir_cand)}</span><div class="pair-sub">${esc(fr.pair)} · ${fmtNum(fr.live_spot, fr.ccy === 'JPY' ? 2 : 4)}</div></td>
                  <td class="number"><b class="${fr.g1_rate ? 'green' : 'muted'}">${fmtSigned(fr.z_dy, 2)}</b><div class="pair-sub">${fmtSigned(fr.d_y2_5d_bp, 1)}bp</div></td>
                  <td class="number"><b class="${fr.g3_carry ? 'green' : 'red'}">${fmtSigned(fr.carry_dir_pct, 1)}%</b></td>
                  <td class="number">${pill(`${gCnt}/3`, gCnt === 3 ? 'green' : gCnt === 2 ? 'amber' : 'neutral')}</td>
                </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>

        <!-- RIGHT: SELECTED G10 CURRENCY DRILLDOWN -->
        <div style="border:1px solid var(--line);border-radius:9px;padding:12px 14px;background:var(--panel);display:flex;flex-direction:column;gap:10px;">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
            <div>
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                <h3 style="margin:0;font-size:16px;">${esc(curFx.pair || curFx.ccy)} · ${esc(curFx.dir_cand || '')} 후보</h3>
                ${pill(curFx.status || '대기', curFx.status === '★ 진입' ? 'green' : curFx.status === '보유중' ? 'blue' : curFx.status === '관찰' ? 'amber' : 'neutral')}
              </div>
              <div style="font-size:11.5px;color:var(--muted);margin-top:2px;">
                실시간 스팟 <b>${fmtNum(curFx.live_spot, curFx.ccy === 'JPY' ? 2 : 4)}</b> (${fmtSigned(curFx.chg_pct, 2)}%) · 일간변동성(1 ATR) <b>${fmtNum(curFx.vol_1d_pct, 2)}%</b> · 2.5 ATR 스톱폭 <b>${fmtNum(curFx.atr_25_pct, 2)}%</b>
              </div>
            </div>
            <button type="button" class="btn ${curFx.status === '★ 진입' ? 'primary' : 'quiet'} a4-open-st-fx"
              data-ccy="${esc(curFx.ccy)}" data-side="${curFx.dir_cand === 'LONG' ? 1 : -1}" data-mio="${not200M}"
              style="padding:5px 10px;font-size:11.5px;">1E-5 등록 ($${not200M}M)</button>
          </div>

          <!-- 3-GATE ENTRY CHECKLIST ("WHAT NEEDS TO CHANGE") -->
          <div style="padding:10px 12px;border-radius:8px;background:var(--panel2);border:1px solid var(--line);font-size:11.8px;line-height:1.65;">
            <div style="font-weight:800;margin-bottom:3px;">지금 ${esc(curFx.ccy)} 진입까지 필요한 조건 변화 (3게이트 점검)</div>
            <div>① <b>5D 2Y 금리차 급변 (|z_dy| ≥ 1.25)</b>:
              현재 <b>${fmtSigned(curFx.z_dy, 2)}σ</b> (${fmtSigned(dBpNow, 1)}bp · 1σ = ${fmtNum(sdSpBp, 1)}bp)
              → ${curFx.g1_rate ? '<b class="green">통과 ✓</b>' : `진입 기준 <b>±${fmtNum(thBp, 1)}bp</b>까지 5일 금리차가 <b>약 ${fmtNum(remBp, 1)}bp 추가 확대</b> 필요`}
            </div>
            <div>② <b>환율 시차 · 뒷북 차단 (방향×z_fx &lt; 0.5|z_dy|)</b>:
              현재 따라온 정도 <b>${fmtSigned(curFx.catchup_lhs, 2)}σ</b> vs 허용 상한 <b>${fmtNum(curFx.catchup_rhs, 2)}σ</b> (z_fx ${fmtSigned(curFx.z_fx, 2)}σ)
              → ${curFx.g2_catchup ? '<b class="green">통과 ✓ (환율 아직 미반영)</b>' : '<b class="red">차단 (환율이 이미 절반 이상 선반영)</b>'}
            </div>
            <div>③ <b>3M 양(+)캐리 순풍 (≥ +0.50%/yr)</b>:
              현재 후보 방향 캐리 <b class="${curFx.g3_carry ? 'green' : 'red'}">${fmtSigned(curFx.carry_dir_pct, 2)}%</b>
              → ${curFx.g3_carry ? '<b class="green">통과 ✓</b>' : `역캐리 차단 — 현재 금리 구조에서는 <b>${esc(curFx.ccy)} ${esc(cyValidDir)}</b> 방향으로 2Y 금리차가 ±${fmtNum(thBp, 1)}bp 이상 급변할 때만 진입 가능`}
            </div>
          </div>

          <div style="border:1px solid var(--line);border-radius:9px;padding:8px;background:var(--panel2);">
            ${renderStFxZSvg(selectedStCcy, fDates, curFxSer)}
          </div>
          <div style="border:1px solid var(--line);border-radius:9px;padding:8px;background:var(--panel2);">
            ${renderStFxSpotSvg(selectedStCcy, fDates, curFxSer, curFx.atr_25_pct)}
          </div>
        </div>
      </div>
    </div>
  `;
}

export function renderTrendsMonitorView(data, s, scaleMul, stateObj = null) {
  const tm = data?.trends_monitor;
  if (!tm || !Array.isArray(tm.dates) || !tm.dates.length) {
    return `<div class="panel" style="padding:20px;">
      <b>추세 모니터 데이터가 아직 생성되지 않았습니다.</b>
      <div class="muted" style="margin-top:6px;"><code>build_active_4e_snapshot.py</code>를 재실행하면 260일 국채·FX4 시계열이 자동으로 채워집니다.</div>
    </div>`;
  }

  // Extract actual #book open Rates entry prices per core_id so they can be overlaid on the 5 bond charts
  const leg2cid = { CME_ZT: 'TU', CME_ZF: 'FV', CME_ZN: 'UXY', EUREX_DU: 'DU', EUREX_OE: 'OE', EUREX_RX: 'RX' };
  const bookMap = {};
  const srcPos = Array.isArray(stateObj?.positions) && stateObj.positions.length
    ? stateObj.positions
    : (data?.live_overlay?.reconcile?.actual_open_positions || []);
  for (const p of srcPos) {
    if (!p || (p.status && p.status !== 'OPEN')) continue;
    if (p.asset_class !== 'Rates') continue;
    const cid = p.momentum_meta?.core_id || p.core_id || leg2cid[p.leg1];
    const ep = Number(p.momentum_meta?.entry_futures_px ?? p.entry_futures_px ?? 0);
    if (cid && ep > 10 && ep !== 100) {
      bookMap[cid] = {
        entry_futures_px: ep,
        contracts: p.momentum_meta?.contracts || p.contracts || null,
        contract: p.momentum_meta?.contract || p.contract || null,
      };
    }
  }

  return `
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px;">
      <div class="segmented" role="group" aria-label="추세 섹션 보기 선택">
        <button type="button" data-trend-scope="ALL" class="${viewScope === 'ALL' ? 'on' : ''}">메인 북 전체 (국채 + FX4)</button>
        <button type="button" data-trend-scope="RATES" class="${viewScope === 'RATES' ? 'on' : ''}">① 메인 국채 6종</button>
        <button type="button" data-trend-scope="FX" class="${viewScope === 'FX' ? 'on' : ''}">② 메인 FX4 45페어</button>
        <button type="button" data-trend-scope="SHORT_TERM" class="${viewScope === 'SHORT_TERM' ? 'on' : ''}">③ 단기 전술북 (TY 3B · FX 1E-5)</button>
      </div>
      <span class="muted" style="font-size:11.5px;">최근 1년(${tm.dates.length}영업일 · ${esc(tm.dates[0])} ~ ${esc(tm.dates.at(-1))})${tm.live_appended ? ' · BBG 실시간 점 반영' : ''}</span>
    </div>
    ${viewScope === 'SHORT_TERM' ? renderShortTermTrendsSection(data, bookMap) : ''}
    ${viewScope === 'ALL' || viewScope === 'RATES' ? renderRatesSection(tm, bookMap) : ''}
    ${viewScope === 'ALL' || viewScope === 'FX' ? renderFxSection(tm, s, scaleMul, data?.live_overlay?.fx_stress ?? data?.meta?.fx_stress ?? null) : ''}
  `;
}

export function bindTrendsMonitorEvents(target, rerender) {
  if (!target) return;
  target.querySelectorAll('[data-trend-scope]').forEach((b) => {
    b.onclick = () => {
      viewScope = b.dataset.trendScope;
      rerender();
    };
  });
  target.querySelectorAll('.a4-trend-bond-card').forEach((b) => {
    b.onclick = () => {
      selectedBond = b.dataset.bond;
      rerender();
    };
  });
  target.querySelectorAll('[data-bond-mode]').forEach((b) => {
    b.onclick = () => {
      bondChartMode = b.dataset.bondMode;
      rerender();
    };
  });
  target.querySelectorAll('[data-fx-filter]').forEach((b) => {
    b.onclick = () => {
      fxFilter = b.dataset.fxFilter;
      rerender();
    };
  });
  const sortEl = target.querySelector('#a4-fx-sort');
  if (sortEl) {
    sortEl.onchange = () => {
      fxSort = sortEl.value;
      rerender();
    };
  }
  const searchEl = target.querySelector('#a4-fx-search');
  if (searchEl) {
    searchEl.oninput = () => {
      fxSearch = searchEl.value;
      rerender();
      const el2 = target.querySelector('#a4-fx-search');
      if (el2) {
        el2.focus();
        el2.setSelectionRange(el2.value.length, el2.value.length);
      }
    };
  }
  const expBtn = target.querySelector('#a4-fx-expand-btn');
  if (expBtn) {
    expBtn.onclick = () => {
      fxDetailExpanded = !fxDetailExpanded;
      rerender();
    };
  }
  target.querySelectorAll('.a4-fx-trend-row').forEach((tr) => {
    tr.onclick = () => {
      selectedFxPair = tr.dataset.pair;
      rerender();
    };
  });
  target.querySelectorAll('.a4-st-fx-row').forEach((tr) => {
    tr.onclick = () => {
      selectedStCcy = tr.dataset.stCcy;
      rerender();
    };
  });
  bindRangeControls(target, () => rerender());
  enhanceInteractiveCharts(target);
}
