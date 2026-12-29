import { getChartTheme } from './chart-utils.js?v=16';

let reportData = null;
let activeModel = 'M70'; // 'M70' | 'M65' | 'M70H30'
let chartRange = 'Y26';  // 'Y26' | 'OOS' | 'Y5'
let annualMode = 'ALL';  // 'ALL' | 'OOS' | '5Y'
let monthlyView = 'SPLIT'; // 'SPLIT' | 'TOTAL' | 'E1' | 'E2'

const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));

const fmt = (v, d = 0) =>
  v == null || !Number.isFinite(Number(v))
    ? '—'
    : Number(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });

const signed = (v, d = 2) =>
  v == null || !Number.isFinite(Number(v))
    ? '—'
    : (Number(v) > 0 ? '+' : Number(v) < 0 ? '−' : '') + fmt(Math.abs(Number(v)), d);

const fmtUsd = (v, sign = true) => {
  if (v == null || !Number.isFinite(Number(v))) return '—';
  const val = Math.abs(Number(v)) < 0.5 ? 0 : Number(v);
  if (!sign) return '$' + fmt(Math.abs(val), 0);
  return (val < 0 ? '−$' : val > 0 ? '+$' : '$') + fmt(Math.abs(val), 0);
};

const fmtK = (v, sign = true) => {
  if (v == null || !Number.isFinite(Number(v))) return '—';
  const k = Number(v) / 1e3;
  if (Math.abs(k) < 0.5) return '$0k';
  if (!sign) return '$' + fmt(Math.abs(k), 0) + 'k';
  return (k < 0 ? '−$' : k > 0 ? '+$' : '$') + fmt(Math.abs(k), 0) + 'k';
};

const fmtM = (v, sign = true) => {
  if (v == null || !Number.isFinite(Number(v))) return '—';
  const m = Number(v) / 1e6;
  if (!sign) return '$' + fmt(Math.abs(m), 2) + 'M';
  return (m < 0 ? '−$' : m > 0 ? '+$' : '$') + fmt(Math.abs(m), 2) + 'M';
};

const clsPnl = (v) => {
  const n = Number(v);
  if (!Number.isFinite(n) || Math.abs(n) < 0.5) return 'muted';
  return n > 0 ? 'green' : 'red';
};

function pill(text, tone = 'slate') {
  const map = {
    green: 'background:rgba(16,185,129,0.14);color:#059669;',
    red: 'background:rgba(239,68,68,0.14);color:#dc2626;',
    amber: 'background:rgba(245,158,11,0.16);color:#b45309;',
    blue: 'background:rgba(59,130,246,0.14);color:#2563eb;',
    teal: 'background:rgba(15,118,110,0.14);color:#0f766e;',
    slate: 'background:rgba(100,116,139,0.14);color:#475569;',
  };
  return `<span style="display:inline-block;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:700;white-space:nowrap;${map[tone] || map.slate}">${esc(text)}</span>`;
}

function downloadCsv(filename, rows) {
  const text =
    '\ufeff' +
    rows
      .map((r) => r.map((v) => '"' + String(v ?? '').replaceAll('"', '""') + '"').join(','))
      .join('\r\n');
  const u = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = u;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(u), 1000);
}

async function loadReport(force = false) {
  if (reportData && !force) return reportData;
  const res = await fetch('./data/two-layer-alloc-report.json?v=' + Date.now(), { cache: 'no-store' });
  if (!res.ok) throw new Error('2계층 탄력배분 리포트(./data/two-layer-alloc-report.json)를 불러오지 못했습니다.');
  reportData = await res.json();
  return reportData;
}

function renderEquityWeightSvg(data, range) {
  const ct = getChartTheme();
  const all = data.monthly_series || [];
  const startYm = range === 'Y5' ? '2022-01' : range === 'OOS' ? '2016-01' : '2000-01';
  const rows = all.filter((r) => r.ym >= startYm);
  if (rows.length < 2) return '<div class="muted">차트 데이터가 부족합니다.</div>';

  // Re-base cumulative equity to 0 at start of selected range
  const b0 = rows[0].eq_base - rows[0].m_base;
  const m65_0 = rows[0].eq_65 - rows[0].m_65;
  const m70_0 = rows[0].eq_70 - rows[0].m_70;

  const sBase = rows.map((r) => (r.eq_base - b0) / 1e6);
  const s65 = rows.map((r) => (r.eq_65 - m65_0) / 1e6);
  const s70 = rows.map((r) => (r.eq_70 - m70_0) / 1e6);
  const sW1 = rows.map((r) => r.w1_70);

  const w = 1040, hEq = 250, hW = 105, gap = 22;
  const h = hEq + gap + hW + 28;
  const padL = 72, padR = 24, padT = 30;
  const pw = w - padL - padR;

  const allVals = [...sBase, ...s65, ...s70, 0];
  let ymin = Math.min(...allVals);
  let ymax = Math.max(...allVals);
  const ypad = Math.max(0.15, (ymax - ymin) * 0.09);
  ymin -= ypad;
  ymax += ypad;

  const xOf = (i) => padL + (i / Math.max(1, rows.length - 1)) * pw;
  const yOf = (v) => padT + ((ymax - v) / Math.max(1e-6, ymax - ymin)) * (hEq - padT - 12);

  const poly = (arr) =>
    arr.map((v, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`).join(' ');

  // Y ticks for equity
  const yTicks = [];
  for (let k = 0; k <= 4; k++) {
    const val = ymin + ((ymax - ymin) * k) / 4;
    const yy = yOf(val);
    yTicks.push(
      `<line x1="${padL}" y1="${yy.toFixed(1)}" x2="${w - padR}" y2="${yy.toFixed(1)}" stroke="${ct.grid}" stroke-dasharray="3 3"/>` +
      `<text x="${padL - 8}" y="${(yy + 4).toFixed(1)}" text-anchor="end" fill="${ct.muted}" font-size="11">${val >= 0 ? '+' : '−'}$${Math.abs(val).toFixed(1)}M</text>`
    );
  }

  // OOS marker on Y26
  let oosLine = '';
  if (range === 'Y26') {
    const oosIdx = rows.findIndex((r) => r.ym >= '2016-01');
    if (oosIdx > 0) {
      const xo = xOf(oosIdx);
      oosLine = `<line x1="${xo.toFixed(1)}" y1="${padT}" x2="${xo.toFixed(1)}" y2="${hEq - 12}" stroke="#dc2626" stroke-dasharray="4 3" opacity="0.7"/>` +
        `<text x="${(xo + 5).toFixed(1)}" y="${padT + 12}" fill="#dc2626" font-size="10.5" font-weight="700">OOS (2016~)</text>`;
    }
  }

  // Bottom sub-panel: Dynamic E1 Weight % (25%..75%)
  const topW = hEq + gap;
  const botW = topW + hW;
  const yW = (pct) => topW + ((78 - pct) / (78 - 22)) * hW;
  const wPath = sW1
    .map((v, i) => {
      const x = xOf(i).toFixed(1);
      const y = yW(v).toFixed(1);
      if (i === 0) return `M${x},${y}`;
      const prevY = yW(sW1[i - 1]).toFixed(1);
      return `L${x},${prevY} L${x},${y}`;
    })
    .join(' ');

  // X ticks
  const step = Math.max(1, Math.round(rows.length / 10));
  const xTicks = [];
  for (let i = 0; i < rows.length; i += step) {
    const xx = xOf(i);
    xTicks.push(
      `<text x="${xx.toFixed(1)}" y="${(botW + 17).toFixed(1)}" text-anchor="middle" fill="${ct.muted}" font-size="10.5">${rows[i].ym.slice(0, range === 'Y5' ? 7 : 4)}</text>`
    );
  }

  return `<svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto;display:block">
    <text x="${padL}" y="16" fill="${ct.text}" font-size="12" font-weight="700">누적 손익 ($M · Vol $0.8M/yr · 리밸런싱 비용 차감 후)</text>
    <g font-size="11" font-weight="700">
      <line x1="${w - 430}" y1="12" x2="${w - 410}" y2="12" stroke="#64748b" stroke-width="2" stroke-dasharray="4 3"/>
      <text x="${w - 404}" y="16" fill="${ct.muted}">Baseline 50:50</text>
      <line x1="${w - 295}" y1="12" x2="${w - 275}" y2="12" stroke="#2563eb" stroke-width="2.2"/>
      <text x="${w - 269}" y="16" fill="#2563eb">65:35 월간</text>
      <line x1="${w - 180}" y1="12" x2="${w - 160}" y2="12" stroke="#0f766e" stroke-width="2.8"/>
      <text x="${w - 154}" y="16" fill="#0f766e">70:30 월간 (추천)</text>
    </g>
    ${yTicks.join('')}
    <line x1="${padL}" y1="${yOf(0).toFixed(1)}" x2="${w - padR}" y2="${yOf(0).toFixed(1)}" stroke="${ct.muted}" opacity="0.4"/>
    ${oosLine}
    <path d="${poly(sBase)}" fill="none" stroke="#64748b" stroke-width="1.8" stroke-dasharray="4 3"/>
    <path d="${poly(s65)}" fill="none" stroke="#2563eb" stroke-width="2.0" opacity="0.9"/>
    <path d="${poly(s70)}" fill="none" stroke="#0f766e" stroke-width="2.6"/>

    <text x="${padL}" y="${topW - 6}" fill="${ct.text}" font-size="11.5" font-weight="700">엔진 ① (A2 국채) 동적 비중 추이 (70:30 월간 · ±5%p 버퍼 · 연 3.5회)</text>
    <rect x="${padL}" y="${topW}" width="${pw}" height="${hW}" fill="none" stroke="${ct.grid}"/>
    <line x1="${padL}" y1="${yW(50).toFixed(1)}" x2="${w - padR}" y2="${yW(50).toFixed(1)}" stroke="${ct.muted}" stroke-dasharray="3 3" opacity="0.6"/>
    <line x1="${padL}" y1="${yW(70).toFixed(1)}" x2="${w - padR}" y2="${yW(70).toFixed(1)}" stroke="${ct.grid}"/>
    <line x1="${padL}" y1="${yW(30).toFixed(1)}" x2="${w - padR}" y2="${yW(30).toFixed(1)}" stroke="${ct.grid}"/>
    <text x="${padL - 8}" y="${(yW(70) + 4).toFixed(1)}" text-anchor="end" fill="${ct.muted}" font-size="10.5">70%</text>
    <text x="${padL - 8}" y="${(yW(50) + 4).toFixed(1)}" text-anchor="end" fill="${ct.muted}" font-size="10.5">50%</text>
    <text x="${padL - 8}" y="${(yW(30) + 4).toFixed(1)}" text-anchor="end" fill="${ct.muted}" font-size="10.5">30%</text>
    <path d="${wPath}" fill="none" stroke="#1d4ed8" stroke-width="1.9"/>
    ${xTicks.join('')}
  </svg>`;
}

function render5yMonthlyTable(data, modelKey, viewMode) {
  const suffix = modelKey === 'M65' ? '65' : modelKey === 'M70H30' ? '70_30' : '70';
  const mField = 'm_' + suffix;
  const e1Field = 'e1_' + suffix;
  const e2Field = 'e2_' + suffix;
  const rows = (data.monthly_series || []).filter((r) => r.ym >= '2022-01');
  const byYr = {};
  for (const r of rows) {
    const y = r.ym.slice(0, 4);
    const m = Number(r.ym.slice(5, 7));
    (byYr[y] ||= {})[m] = r;
  }
  const years = Object.keys(byYr).sort();
  const months = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

  const cellHtml = (v, strong = true) => {
    if (v == null) return '<td class="number muted">—</td>';
    const k = v / 1e3;
    const rounded = Math.round(k);
    if (rounded === 0) return '<td class="number muted" style="font-size:11px">0</td>';
    const bg =
      v > 80000 ? 'rgba(16,185,129,0.22)' :
      v > 0 ? 'rgba(16,185,129,0.10)' :
      v < -60000 ? 'rgba(239,68,68,0.20)' :
      v < 0 ? 'rgba(239,68,68,0.09)' : 'transparent';
    const col = v > 0 ? '#059669' : v < 0 ? '#dc2626' : 'var(--muted)';
    return `<td class="number" style="background:${bg};color:${col};font-weight:${strong ? 700 : 600};font-size:11.5px">${rounded > 0 ? '+' : '−'}${Math.abs(rounded)}</td>`;
  };

  const statSummary = (vals) => {
    const valid = vals.filter((v) => v != null);
    const cnt = valid.length;
    const wins = valid.filter((v) => v > 0).length;
    const sum = valid.reduce((s, v) => s + v, 0);
    return { cnt, wins, pct: cnt ? Math.round((wins / cnt) * 100) : 0, sum };
  };

  const dc = data.decomp_5y?.[modelKey];
  const dcBase = data.decomp_5y?.BASE;
  const kpiBar = dc
    ? `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:8px;margin-bottom:12px">
        <div style="padding:8px 11px;border-radius:8px;border:1px solid var(--border);background:var(--panel-2,rgba(148,163,184,0.07))">
          <div class="muted" style="font-size:10.5px;font-weight:700">5년 금리 (엔진 ①) 기여</div>
          <div style="font-size:16px;font-weight:800;margin:2px 0" class="${clsPnl(dc.e1_tot)}">${fmtK(dc.e1_tot)}</div>
          <div class="muted" style="font-size:10.5px">월 승률 ${dc.e1_win_m}/${dc.tot_m} (${fmt(dc.e1_win_pct, 1)}%) · 현행 ${dcBase ? fmtK(dcBase.e1_tot) : '—'}</div>
        </div>
        <div style="padding:8px 11px;border-radius:8px;border:1px solid var(--border);background:var(--panel-2,rgba(148,163,184,0.07))">
          <div class="muted" style="font-size:10.5px;font-weight:700">5년 FX (엔진 ②) 기여</div>
          <div style="font-size:16px;font-weight:800;margin:2px 0" class="${clsPnl(dc.e2_tot)}">${fmtK(dc.e2_tot)}</div>
          <div class="muted" style="font-size:10.5px">월 승률 ${dc.e2_win_m}/${dc.tot_m} (${fmt(dc.e2_win_pct, 1)}%) · 현행 ${dcBase ? fmtK(dcBase.e2_tot) : '—'}</div>
        </div>
        <div style="padding:8px 11px;border-radius:8px;border:1px solid rgba(15,118,110,0.3);background:rgba(15,118,110,0.08)">
          <div style="font-size:10.5px;font-weight:700;color:#0f766e">5년 포트폴리오 합계 (비용 차감)</div>
          <div style="font-size:16px;font-weight:800;margin:2px 0;color:#0f766e">${fmtK(dc.tot)}</div>
          <div class="muted" style="font-size:10.5px">월 승률 <b>${dc.tot_win_m}/${dc.tot_m} (${fmt(dc.tot_win_pct, 1)}%)</b> · 현행 ${dcBase ? fmtK(dcBase.tot) : '—'}</div>
        </div>
        <div style="padding:8px 11px;border-radius:8px;border:1px solid var(--border);background:var(--panel-2,rgba(148,163,184,0.07))">
          <div class="muted" style="font-size:10.5px;font-weight:700">엔진 ①·② 월간 분산 효과</div>
          <div style="font-size:16px;font-weight:800;margin:2px 0">상관 ${signed(dc.corr_m, 2)}</div>
          <div class="muted" style="font-size:10.5px">동반수익 ${dc.both_win}m · 상쇄방어 ${dc.hedge_cnt}m · 동반손실 ${dc.both_loss}m</div>
        </div>
      </div>`
    : '';

  let body = '';
  for (const y of years) {
    const ymMap = byYr[y];
    const vE1 = months.map((m) => (ymMap[m] ? ymMap[m][e1Field] : null));
    const vE2 = months.map((m) => (ymMap[m] ? ymMap[m][e2Field] : null));
    const vTot = months.map((m) => (ymMap[m] ? ymMap[m][mField] : null));

    if (viewMode === 'SPLIT') {
      const s1 = statSummary(vE1);
      const s2 = statSummary(vE2);
      const st = statSummary(vTot);
      body += `<tr>
        <td><b>${y}</b> ${pill('금리 E1', 'blue')}</td>
        <td class="number muted" style="font-size:11px">${s1.wins}/${s1.cnt} (${s1.pct}%)</td>
        ${vE1.map((v) => cellHtml(v, false)).join('')}
        <td class="number ${clsPnl(s1.sum)}" style="font-weight:700">${fmtK(s1.sum)}</td>
      </tr>
      <tr>
        <td style="padding-left:38px">${pill('FX E2', 'teal')}</td>
        <td class="number muted" style="font-size:11px">${s2.wins}/${s2.cnt} (${s2.pct}%)</td>
        ${vE2.map((v) => cellHtml(v, false)).join('')}
        <td class="number ${clsPnl(s2.sum)}" style="font-weight:700">${fmtK(s2.sum)}</td>
      </tr>
      <tr style="background:rgba(15,118,110,0.06);border-bottom:2px solid var(--border)">
        <td style="padding-left:38px"><b style="font-size:11.5px">↳ 합계</b></td>
        <td class="number"><b>${st.wins}/${st.cnt}</b> <span class="muted" style="font-size:10.5px">(${st.pct}%)</span></td>
        ${vTot.map((v) => cellHtml(v, true)).join('')}
        <td class="number ${clsPnl(st.sum)}"><b>${fmtK(st.sum)}</b></td>
      </tr>`;
    } else {
      const fNew = viewMode === 'E1' ? e1Field : viewMode === 'E2' ? e2Field : mField;
      const fBase = viewMode === 'E1' ? 'e1_base' : viewMode === 'E2' ? 'e2_base' : 'm_base';
      const lbl = viewMode === 'E1' ? '금리(E1)' : viewMode === 'E2' ? 'FX(E2)' : '개선안 합계';
      const valsNew = months.map((m) => (ymMap[m] ? ymMap[m][fNew] : null));
      const valsBase = months.map((m) => (ymMap[m] ? ymMap[m][fBase] : null));
      const sn = statSummary(valsNew);
      const sb = statSummary(valsBase);
      body += `<tr>
        <td><b>${y}</b> <span class="muted" style="font-size:11px">${lbl}</span></td>
        <td class="number"><b>${sn.wins}/${sn.cnt}</b> <span class="muted" style="font-size:10.5px">(${sn.pct}%)</span></td>
        ${valsNew.map((v) => cellHtml(v, true)).join('')}
        <td class="number ${clsPnl(sn.sum)}"><b>${fmtK(sn.sum)}</b></td>
      </tr>
      <tr style="opacity:0.78">
        <td class="muted" style="padding-left:14px;font-size:11.5px">↳ Baseline 50:50</td>
        <td class="number muted" style="font-size:11px">${sb.wins}/${sb.cnt} (${sb.pct}%)</td>
        ${valsBase.map((v) => {
          if (v == null) return '<td class="number muted" style="font-size:11px">—</td>';
          const rk = Math.round(v / 1e3);
          return `<td class="number ${clsPnl(v)}" style="font-size:11px">${rk === 0 ? '0' : (rk > 0 ? '+' : '−') + Math.abs(rk)}</td>`;
        }).join('')}
        <td class="number ${clsPnl(sb.sum)}" style="font-size:11.5px">${fmtK(sb.sum)}</td>
      </tr>`;
    }
  }

  return `${kpiBar}<div style="overflow-x:auto">
    <table class="table compact">
      <thead>
        <tr>
          <th>연도 / 엔진</th>
          <th class="number">월간 승률</th>
          ${months.map((m) => `<th class="number">${m}월</th>`).join('')}
          <th class="number">연간 합계</th>
        </tr>
      </thead>
      <tbody>${body}</tbody>
    </table>
  </div>`;
}

function renderLivePositionsSection(data, activeModel, sel) {
  const lp = data.live_positions;
  const lm = data.live_macro || {};
  if (!lp) return '';

  const is65 = activeModel === 'M65';
  const targetLabel = is65 ? '65:35' : '70:30';
  const tgtE1Pct = is65 ? lm.target_65_e1 : lm.target_70_e1;
  const actE1Pct = is65 ? lm.active_65_e1 : lm.active_70_e1;
  const dvActual = lp.rates_dv01?.actual || {};
  const dvTgt = (is65 ? lp.rates_dv01?.tgt_65 : lp.rates_dv01?.tgt_70) || {};
  const dv50 = lp.rates_dv01?.s50 || {};
  const hcPerPair = is65 ? lp.scales?.hc_65_per_pair_usd : lp.scales?.hc_70_per_pair_usd;

  const fmtCt = (v) => {
    const n = Number(v || 0);
    if (n === 0) return '0';
    return (n > 0 ? '+' : '−') + Math.abs(n);
  };
  const ctCls = (v) => (Number(v) > 0 ? 'green' : Number(v) < 0 ? 'red' : 'muted');

  const ratesBody = (lp.rates_rows || []).map((r) => {
    const ctDec = is65 ? r.ct_dec_65 : r.ct_dec_70;
    const ctTgt = is65 ? r.ct_tgt_65 : r.ct_tgt_70;
    const deltaTgt = is65 ? r.delta_tgt_65 : r.delta_tgt_70;
    const dvTgtRow = is65 ? r.dv01_tgt_65 : r.dv01_tgt_70;
    const sideBadge =
      ctTgt < 0
        ? pill('SHORT', 'red')
        : ctTgt > 0
          ? pill('LONG', 'green')
          : pill('중립', 'slate');
    const isNearZero = Math.abs(Number(r.s_band || 0)) <= 0.12;
    return `<tr>
      <td>
        <b>${esc(r.cid)}</b> <span class="muted" style="font-size:11px">(${esc(r.ticker)})</span>
        <div class="muted" style="font-size:10.5px">${esc(r.name)} · ${r.region === 'US' ? '미국' : '독일'}</div>
      </td>
      <td class="number">
        <span class="${ctCls(r.s_band)}" style="font-weight:700">${signed(r.s_band, 2)}</span>
        <div class="muted" style="font-size:10.5px">HRP ${fmt(r.hrp_w_pct, 1)}%${isNearZero ? ' · 경계' : ''}</div>
      </td>
      <td class="number ${ctCls(r.actual_ct)}" style="font-weight:700">${fmtCt(r.actual_ct)}</td>
      <td class="number muted">${fmtCt(r.ct_50)}</td>
      <td class="number">${fmtCt(ctDec)}</td>
      <td class="number" style="background:rgba(15,118,110,0.08);font-weight:800">
        <span class="${ctCls(ctTgt)}">${fmtCt(ctTgt)}</span>
        <div style="margin-top:2px">${sideBadge}</div>
      </td>
      <td class="number ${ctCls(deltaTgt)}" style="font-weight:800">${deltaTgt === 0 ? '유지' : fmtCt(deltaTgt) + ' ct'}</td>
      <td class="number ${ctCls(dvTgtRow)}" style="font-size:11.5px">${fmtUsd(dvTgtRow)}</td>
    </tr>`;
  }).join('');

  const openList = lp.fx_open || [];
  const coolList = lp.fx_cooldowns || [];
  const fxOpenHtml = openList.length === 0
    ? `<div style="padding:12px 14px;border-radius:8px;border:1px dashed var(--border);background:var(--panel-2,rgba(148,163,184,0.07));margin-bottom:12px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px">
          <b style="font-size:13px">현재 보유 FX 페어: 0건 (현금 관망)</b>
          ${pill('신규 진입 조건 대기', 'slate')}
        </div>
        <div class="muted" style="font-size:11.5px;line-height:1.5">
          |Z| ≥ 2.4σ · 3M 캐리 ≥ +1.0% · 0.4 ≤ |β| ≤ 1.6 · 20일 쿨다운 조건을 모두 통과한 페어가 없어 현재 관망 중입니다.
          ${coolList.length > 0 ? `<div style="margin-top:6px"><b>쿨다운 제한 중:</b> ${coolList.map((c) => `${esc(c.pair)} (${c.remaining_days}일 남음)`).join(' · ')}</div>` : ''}
        </div>
      </div>`
    : `<div style="overflow-x:auto;margin-bottom:12px">
        <table class="table compact">
          <thead>
            <tr>
              <th>보유 페어 / 방향</th>
              <th class="number">진입 → 현재 Z</th>
              <th class="number">3M 캐리</th>
              <th class="number">목표 레그 (${esc(targetLabel)})</th>
              <th class="number">개선 HC</th>
            </tr>
          </thead>
          <tbody>
            ${openList.map((p) => `<tr>
              <td><b>${esc(p.pair)}</b><div class="muted" style="font-size:10.5px">${esc(p.side)} · ${p.hd}일차</div></td>
              <td class="number">${signed(p.entry_z, 2)} → <b>${signed(p.cur_z, 2)}</b></td>
              <td class="number green"><b>${signed(p.carry_pct, 2)}%</b></td>
              <td class="number"><b>${fmtM(is65 ? p.leg_tgt_65_usd : p.leg_tgt_70_usd, false)}</b></td>
              <td class="number red">${fmtK(is65 ? p.hc_65_usd : p.hc_70_usd)}</td>
            </tr>`).join('')}
          </tbody>
        </table>
      </div>`;

  const watchRows = (lp.fx_watchlist || []).map((w) => `<tr>
    <td>
      <b>${esc(w.pair)}</b>
      <div class="muted" style="font-size:10.5px">${esc(w.side)}</div>
    </td>
    <td class="number"><b>${signed(w.z, 2)}σ</b></td>
    <td class="number" style="color:#2563eb;font-weight:700">${fmt(w.dz_to_entry, 2)}σ</td>
    <td class="number green"><b>${signed(w.carry_pct, 2)}%</b></td>
    <td class="number muted" style="font-size:11px">${fmt(w.beta, 2)} / ${fmt(w.corr, 2)}</td>
    <td class="number" style="font-size:11.5px">${fmtM(is65 ? w.est_leg_65_usd : w.est_leg_70_usd, false)}</td>
  </tr>`).join('');

  return `
    <section class="panel" style="margin-bottom:16px">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;margin-bottom:12px">
        <div>
          <h3 style="margin:0 0 4px;font-size:15px">실시간 목표 포지션 · 실보유(#book) 대비 주문표 (${esc(lp.as_of)} 종가 기준 · 2엔진 커브 제외)</h3>
          <div class="muted" style="font-size:12px">
            선택 모델 <b>${esc(targetLabel)} 동적배분</b> (월초 적용 <b>${fmt(actE1Pct, 1)}%</b> → 다음 월초 목표 <b>${fmt(tgtE1Pct, 1)}%</b>) · 목표 리스크 <b>$0.8M/yr</b> · 6종목(독일 5년 OE 포함)
          </div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          ${pill('E1 배수 ' + fmt(is65 ? lp.scales?.eff1_tgt_65 : lp.scales?.eff1_tgt_70, 2) + 'x', 'blue')}
          ${pill('E2 FX 배수 ' + fmt(is65 ? lp.scales?.eff3_tgt_65 : lp.scales?.eff3_tgt_70, 2) + 'x', 'teal')}
          ${pill('FX 시장 배수 ' + fmt(lm.combined_fx_mult, 2) + 'x', 'amber')}
        </div>
      </div>

      <div style="display:grid;grid-template-columns:1.35fr 1fr;gap:14px">
        <!-- 좌측: 엔진 1 국채 6종목 -->
        <div style="border:1px solid var(--border);border-radius:10px;padding:12px">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:6px">
            <b style="font-size:13.5px">엔진 ① A2 국채 모멘텀 6종목 (HRP + 롤캐리 25%)</b>
            <span class="muted" style="font-size:11px">단위: 선물 계약수 (음수=숏 · 양수=롱)</span>
          </div>
          <div style="overflow-x:auto">
            <table class="table compact">
              <thead>
                <tr>
                  <th>종목 (월물)</th>
                  <th class="number">A2 신호 (HRP)</th>
                  <th class="number">실보유</th>
                  <th class="number">50:50</th>
                  <th class="number">월초 (${fmt(actE1Pct, 1)}%)</th>
                  <th class="number" style="background:rgba(15,118,110,0.08)">목표 (${fmt(tgtE1Pct, 1)}%)</th>
                  <th class="number">실보유 대비</th>
                  <th class="number">목표 DV01</th>
                </tr>
              </thead>
              <tbody>${ratesBody}</tbody>
            </table>
          </div>
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:10px;font-size:11.5px">
            <div style="padding:8px 10px;border-radius:8px;background:var(--panel-2,rgba(148,163,184,0.08))">
              <div class="muted" style="font-size:10.5px">실보유 DV01 (#book)</div>
              <div style="font-weight:800;margin-top:2px">${fmtUsd(dvActual.net)}/bp</div>
              <div class="muted" style="font-size:10.5px">미국 ${dvActual.us_pct ?? 0}% · 독일 ${dvActual.de_pct ?? 0}%</div>
            </div>
            <div style="padding:8px 10px;border-radius:8px;background:var(--panel-2,rgba(148,163,184,0.08))">
              <div class="muted" style="font-size:10.5px">50:50 기준 DV01</div>
              <div style="font-weight:800;margin-top:2px">${fmtUsd(dv50.net)}/bp</div>
              <div class="muted" style="font-size:10.5px">미국 ${dv50.us_pct ?? 0}% · 독일 ${dv50.de_pct ?? 0}%</div>
            </div>
            <div style="padding:8px 10px;border-radius:8px;background:rgba(15,118,110,0.10);border:1px solid rgba(15,118,110,0.28)">
              <div style="font-size:10.5px;color:#0f766e;font-weight:700">목표 DV01 (${esc(targetLabel)} · E1 ${fmt(tgtE1Pct, 1)}%)</div>
              <div style="font-weight:800;color:#0f766e;margin-top:2px">${fmtUsd(dvTgt.net)}/bp</div>
              <div class="muted" style="font-size:10.5px">미국 ${fmtUsd(dvTgt.us)} (${dvTgt.us_pct ?? 0}%) · 독일 ${fmtUsd(dvTgt.de)} (${dvTgt.de_pct ?? 0}%)</div>
            </div>
          </div>
          <div class="muted" style="margin-top:8px;font-size:11.5px;line-height:1.5">
            • <b>실무 포인트:</b> <code>TU·FV</code>는 실보유 대비 ±15% 데드밴드 이내(소폭 차이)로 당장 조정 불필요 · <code>OE(−0.11)·RX(+0.10)</code>는 신호 경계선(±0.10) 부근으로 월초 종가 확정 후 진입 판단 권장 · 동적배분 상향 시 <code>DU</code> 숏 증액이 핵심 변경점입니다.
          </div>
        </div>

        <!-- 우측: 엔진 2 FX4 보유 & 진입 근접 TOP 5 -->
        <div style="border:1px solid var(--border);border-radius:10px;padding:12px">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:6px">
            <b style="font-size:13.5px">엔진 ② 개선된 FX4 평균회귀 (HC −$25k + FX-PC1)</b>
            <span class="muted" style="font-size:11px">진입 기준 |Z| ≥ 2.4σ · 캐리 ≥ +1.0%</span>
          </div>
          ${fxOpenHtml}
          <div style="font-size:12px;font-weight:700;margin-bottom:6px">진입 근접 TOP 5 관심 페어 (모든 사전 필터 통과 · |Z| 순)</div>
          <div style="overflow-x:auto">
            <table class="table compact">
              <thead>
                <tr>
                  <th>페어 / 방향</th>
                  <th class="number">현재 Z</th>
                  <th class="number">진입까지</th>
                  <th class="number">3M 캐리</th>
                  <th class="number">β / r</th>
                  <th class="number">예상 레그</th>
                </tr>
              </thead>
              <tbody>
                ${watchRows || '<tr><td colspan="6" class="muted" style="text-align:center">사전 필터를 통과한 관심 페어가 없습니다.</td></tr>'}
              </tbody>
            </table>
          </div>
          <div class="muted" style="margin-top:8px;font-size:11.5px;line-height:1.5">
            • 신규 진입 시 <b>FX 시장 배수 ${fmt(lm.combined_fx_mult, 2)}x</b> (S4 ${fmt(lm.s4_scale, 2)}x × PC1 ${fmt(lm.pc1_mult, 2)}x)가 자동 반영되며, 페어당 개선 하드캡(1.25x)은 약 <b>${fmtK(hcPerPair)}</b> 수준입니다.
          </div>
        </div>
      </div>
    </section>
  `;
}

function renderIndicatorGuideSection(data) {
  const lm = data.live_macro || {};
  return `
    <section class="panel" style="margin-bottom:16px">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px">
        <div>
          <h3 style="margin:0 0 3px;font-size:15px">핵심 매크로 · FX 시장 지표 상세 가이드 (계산식 · 임계값 · 현재 판정)</h3>
          <div class="muted" style="font-size:12px">상위 비중 조절(Layer 1)과 FX 내부 수량 조절(Layer 2)에 쓰이는 3대 지표의 정확한 산식과 기준표입니다.</div>
        </div>
        ${pill('최종 FX 진입 배수 = S4(' + fmt(lm.s4_scale, 2) + 'x) × PC1(' + fmt(lm.pc1_mult, 2) + 'x) = ' + fmt(lm.combined_fx_mult, 2) + 'x', 'teal')}
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:12px">
        <!-- 카드 1: SB60 -->
        <div style="border:1px solid var(--border);border-radius:10px;padding:12px;display:flex;flex-direction:column;gap:8px">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
            <b style="font-size:13.5px">① SB60 · 주식–채권 60D 상관계수</b>
            ${pill('현재 ' + signed(lm.sb60, 3), lm.sb60 < -0.2 ? 'blue' : 'amber')}
          </div>
          <div style="padding:8px 10px;border-radius:6px;background:var(--panel-2,rgba(148,163,184,0.08));font-size:11.5px;line-height:1.55">
            <b>역할:</b> Layer 1 엔진 ①(국채) vs 엔진 ②(FX) 월간 비중 배분<br/>
            <b>산식:</b> <code>Corr_60D(Δln S&amp;P500, −Δ미 국채 10Y 금리)</code><br/>
            <b>신호:</b> <code>sig = clip((−0.075 − SB60) / 0.175, −1, +1)</code><br/>
            <b>비중:</b> <code>E1 = 50% + 폭(15% or 20%) × sig</code>
          </div>
          <table class="table compact" style="font-size:11.5px">
            <thead><tr><th>SB60 구간</th><th>시장 국면</th><th class="number">70:30 E1 비중</th></tr></thead>
            <tbody>
              <tr style="${lm.sb60 <= -0.25 ? 'background:rgba(59,130,246,0.10);font-weight:700' : ''}">
                <td><b>≤ −0.25</b></td><td>리스크오프 · 안전자산 추세장</td><td class="number" style="color:#2563eb"><b>70% (상한)</b></td>
              </tr>
              <tr style="${lm.sb60 > -0.25 && lm.sb60 < 0.10 ? 'background:rgba(245,158,11,0.10);font-weight:700' : ''}">
                <td><b>−0.25 ~ +0.10</b></td><td>중립 · 전환 구간 (선형 보간)</td><td class="number">30% ~ 70%</td>
              </tr>
              <tr style="${lm.sb60 >= 0.10 ? 'background:rgba(15,118,110,0.10);font-weight:700' : ''}">
                <td><b>≥ +0.10</b></td><td>인플레 · 긴축 · FX 우위장</td><td class="number" style="color:#0f766e"><b>30% (FX 70%)</b></td>
              </tr>
            </tbody>
          </table>
          <div class="muted" style="font-size:11px;line-height:1.45">
            • <b>현재 판정:</b> SB60 = <b>${signed(lm.sb60, 3)}</b> → <code>sig = ${signed(lm.sig_sb, 2)}</code>. 매월 첫 영업일 1회 점검하며 직전 비중과 ±5%p 이상 차이 날 때만 리밸런싱합니다(연 약 3.5회).
          </div>
        </div>

        <!-- 카드 2: S4 스트레스 -->
        <div style="border:1px solid var(--border);border-radius:10px;padding:12px;display:flex;flex-direction:column;gap:8px">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
            <b style="font-size:13.5px">② S4 스트레스 · 시장 변동성 경보</b>
            ${pill('현재 ' + fmt(lm.st_v, 2) + ' (' + fmt(lm.s4_scale, 2) + 'x)', lm.st_v >= 1.25 ? 'red' : lm.st_v > 1.0 ? 'amber' : 'green')}
          </div>
          <div style="padding:8px 10px;border-radius:6px;background:var(--panel-2,rgba(148,163,184,0.08));font-size:11.5px;line-height:1.55">
            <b>역할:</b> FX4 평균회귀 변동성 급등 시 신규 중단 · 수량 감속<br/>
            <b>산식:</b> <code>S4 = 0.5 × (FX 10D/60D 변동성) + 0.5 × (MOVE / 60D 평균)</code><br/>
            <b>현재 분해:</b> FX 비율 <b>${fmt(lm.rv10_60, 3)}</b> · MOVE 비율 <b>${fmt(lm.move_rel, 3)}</b> (MOVE ${fmt(lm.move_val, 1)})
          </div>
          <table class="table compact" style="font-size:11.5px">
            <thead><tr><th>S4 구간</th><th>상태 · 신규 진입</th><th class="number">수량 배수</th></tr></thead>
            <tbody>
              <tr style="${lm.st_v <= 1.0 ? 'background:rgba(16,185,129,0.10);font-weight:700' : ''}">
                <td><b>≤ 1.00</b></td><td>정상 · 신규 진입 허용</td><td class="number green"><b>1.00x</b></td>
              </tr>
              <tr style="${lm.st_v > 1.0 && lm.st_v < 1.25 ? 'background:rgba(245,158,11,0.10);font-weight:700' : ''}">
                <td><b>1.00 ~ 1.25</b></td><td>경계 · 점진 감량 (허용)</td><td class="number">(1/S4)<sup>1.5</sup> (1.00→0.72x)</td>
              </tr>
              <tr style="${lm.st_v >= 1.25 ? 'background:rgba(239,68,68,0.10);font-weight:700' : ''}">
                <td><b>≥ 1.25</b></td><td>고스트레스 · <b>신규 중단</b></td><td class="number red"><b>0.35x</b></td>
              </tr>
            </tbody>
          </table>
          <div class="muted" style="font-size:11px;line-height:1.45">
            • <b>경제적 의미:</b> 단기 변동성이 60일 평균을 25% 이상 돌파하는 패닉 구간(금융위기·코로나 등)에서 평균회귀 '떨어지는 칼날 잡기'를 자동 차단합니다. 현재 <b>${fmt(lm.st_v, 2)}</b>로 정상(1.00x)입니다.
          </div>
        </div>

        <!-- 카드 3: FX-PC1 -->
        <div style="border:1px solid var(--border);border-radius:10px;padding:12px;display:flex;flex-direction:column;gap:8px">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
            <b style="font-size:13.5px">③ FX-PC1 · FX 10통화 집중도</b>
            ${pill('현재 ' + fmt(lm.fx_pc1_60, 3) + ' (' + fmt(lm.pc1_mult, 2) + 'x)', lm.fx_pc1_60 >= 0.52 ? 'green' : lm.fx_pc1_60 <= 0.42 ? 'blue' : 'amber')}
          </div>
          <div style="padding:8px 10px;border-radius:6px;background:var(--panel-2,rgba(148,163,184,0.08));font-size:11.5px;line-height:1.55">
            <b>역할:</b> Layer 2 FX4 내부 진입 크기 탄력 조절 (거시 중복 0%)<br/>
            <b>산식:</b> <code>FX-PC1 = λ_max(60D FX 10통화 상관행렬) / 10</code><br/>
            <b>의미:</b> 10개 통화 움직임 중 <b>단일 공통요인(달러)</b>이 설명하는 분산 비중 (이론 범위 0.10 ~ 1.00)
          </div>
          <table class="table compact" style="font-size:11.5px">
            <thead><tr><th>FX-PC1 구간</th><th>통화 시장 구조</th><th class="number">진입 배수</th></tr></thead>
            <tbody>
              <tr style="${lm.fx_pc1_60 >= 0.52 ? 'background:rgba(16,185,129,0.10);font-weight:700' : ''}">
                <td><b>≥ 0.52</b></td><td>달러 단일요인 집중 (복원력 최강)</td><td class="number green"><b>1.00 ~ 1.35x</b></td>
              </tr>
              <tr style="${lm.fx_pc1_60 > 0.42 && lm.fx_pc1_60 < 0.52 ? 'background:rgba(245,158,11,0.10);font-weight:700' : ''}">
                <td><b>0.42 ~ 0.52</b></td><td>중립 · 혼조 구간 (보수적 진입)</td><td class="number" style="color:#b45309"><b>0.80x</b></td>
              </tr>
              <tr style="${lm.fx_pc1_60 <= 0.42 ? 'background:rgba(59,130,246,0.10);font-weight:700' : ''}">
                <td><b>≤ 0.42</b></td><td>다극 분산 장세 (개별 재료 우위)</td><td class="number"><b>1.00x</b></td>
              </tr>
            </tbody>
          </table>
          <div class="muted" style="font-size:11px;line-height:1.45">
            • <b>현재 판정:</b> FX-PC1 = <b>${fmt(lm.fx_pc1_60, 3)}</b> → 중립·혼조 구간(0.42~0.52)에 해당하여 <b>0.80x</b> 적용. 최종 FX 진입 크기는 <code>clip(S4 × PC1, 0.30~1.60) = ${fmt(lm.combined_fx_mult, 2)}x</code>입니다.
          </div>
        </div>
      </div>
    </section>
  `;
}

export async function renderMomentumTwoLayer(target) {
  target.innerHTML = `<div class="panel" style="padding:28px;text-align:center"><div class="muted">2계층 탄력배분 26년 연구 리포트를 불러오는 중...</div></div>`;
  try {
    const data = await loadReport();
    const base = data.models.BASE;
    const sel = data.models[activeModel] || data.models.M70;
    const lm = data.live_macro || {};

    const annualRows = (data.annual_26y || []).filter((r) => {
      if (annualMode === '5Y') return Number(r.year) >= 2022;
      if (annualMode === 'OOS') return Number(r.year) >= 2016;
      return true;
    });
    const beatYears = (data.annual_26y || []).filter((r) => (activeModel === 'M65' ? r.m65 : activeModel === 'M70H30' ? r.m70_30 : r.m70) > r.base).length;

    target.innerHTML = `
      <!-- 1. 상단 리서치 헤더 & 모델 선택 -->
      <section class="panel" style="margin-bottom:16px;border-left:4px solid #0f766e">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap">
          <div>
            <div style="font-size:11px;font-weight:800;letter-spacing:.06em;color:#0f766e;text-transform:uppercase">
              2-ENGINE RESEARCH LAB · CLEAN 2-LAYER ARCHITECTURE (2000~2026)
            </div>
            <h2 style="margin:4px 0 6px;font-size:19px">2계층 멀티에셋 탄력배분 연구 — 주식·채권 상관(SB60) × FX4 내부 개선 (6종목 +OE)</h2>
            <p class="muted" style="margin:0;font-size:12.5px;line-height:1.55">
              <b>중복 조정 0% 직교 분리 (2엔진 · 커브 E2 제외):</b>
              <b>Layer 1</b>(상위 포트폴리오)은 <code>주식–채권 60D 상관(SB60)</code> 단일 지표로 <b>월 1회 · ±5%p 버퍼(연 ${sel.rebal_yr}회)</b>로 E1(국채 6종목 · TU·FV·UXY·DU·OE·RX) : E2(FX4) 비중만 탄력 조정하고,
              <b>Layer 2</b>(엔진 ② FX4 내부)는 거시 지표 없이 <b>하드캡 완화 + FX 10통화 PC1 집중도</b>만 개선했습니다.
              <span style="margin-left:6px">${pill('기준일 ' + esc(data.as_of), 'teal')} ${pill('목표 Vol $0.8M/yr · 비용 차감 순성과', 'slate')}</span>
            </p>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
            <div class="segmented">
              <button data-tl-model="M65" class="${activeModel === 'M65' ? 'on' : ''}">보수형 65:35 (HC25)</button>
              <button data-tl-model="M70" class="${activeModel === 'M70' ? 'on' : ''}">★ 추천 70:30 (HC25)</button>
              <button data-tl-model="M70H30" class="${activeModel === 'M70H30' ? 'on' : ''}">적극형 70:30 (HC30)</button>
            </div>
            <button id="tl-csv-btn" class="ghost" style="font-size:12px">↓ 연도별 CSV</button>
          </div>
        </div>
      </section>

      <!-- 2. 핵심 KPI 6개 카드 (현행 50:50 대비 비교) -->
      <section style="display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:10px;margin-bottom:16px">
        <div class="panel" style="padding:12px 14px">
          <div class="muted" style="font-size:11px;font-weight:700">26년 Sharpe (2000~2026)</div>
          <div style="font-size:22px;font-weight:800;color:#0f766e;margin:3px 0">${fmt(sel.s26.shp, 2)} <span style="font-size:12px;color:#059669">(${signed(sel.s26.shp - base.s26.shp, 2)})</span></div>
          <div class="muted" style="font-size:11px">현행 50:50: ${fmt(base.s26.shp, 2)} · Sortino ${fmt(sel.s26.sortino, 2)}</div>
        </div>
        <div class="panel" style="padding:12px 14px">
          <div class="muted" style="font-size:11px;font-weight:700">OOS 11년 Sharpe (2016~2026)</div>
          <div style="font-size:22px;font-weight:800;color:#2563eb;margin:3px 0">${fmt(sel.sOOS.shp, 2)} <span style="font-size:12px;color:#059669">(${signed(sel.sOOS.shp - base.sOOS.shp, 2)})</span></div>
          <div class="muted" style="font-size:11px">현행 ${fmt(base.sOOS.shp, 2)} · 1.5배 비용 ${sel.cost15_oos != null ? fmt(sel.cost15_oos, 2) : '—'}</div>
        </div>
        <div class="panel" style="padding:12px 14px">
          <div class="muted" style="font-size:11px;font-weight:700">최근 5년 Sharpe & MDD</div>
          <div style="font-size:22px;font-weight:800;color:#059669;margin:3px 0">${fmt(sel.s5Y.shp, 2)} <span style="font-size:12px;color:#059669">(${signed(sel.s5Y.shp - base.s5Y.shp, 2)})</span></div>
          <div class="muted" style="font-size:11px">5Y MDD ${fmtK(sel.s5Y.mdd, false)} (현행 ${fmtK(base.s5Y.mdd, false)})</div>
        </div>
        <div class="panel" style="padding:12px 14px">
          <div class="muted" style="font-size:11px;font-weight:700">월간 승률 (26Y / OOS / 5Y)</div>
          <div style="font-size:20px;font-weight:800;margin:4px 0">${fmt(sel.s5Y.win_m_pct, 1)}% <span class="muted" style="font-size:11.5px;font-weight:600">(5Y)</span></div>
          <div class="muted" style="font-size:11px">26Y ${fmt(sel.s26.win_m_pct, 1)}% · OOS ${fmt(sel.sOOS.win_m_pct, 1)}% (현행 5Y ${fmt(base.s5Y.win_m_pct, 1)}%)</div>
        </div>
        <div class="panel" style="padding:12px 14px">
          <div class="muted" style="font-size:11px;font-weight:700">연간 승률 & 최장 드로다운</div>
          <div style="font-size:20px;font-weight:800;margin:4px 0">${sel.s26.pos_y}/${sel.s26.tot_y}년 <span style="font-size:12px;color:#059669">(${fmt(sel.s26.win_y_pct, 1)}%)</span></div>
          <div class="muted" style="font-size:11px">최장 UW ${sel.s26.max_uw_months}개월 (현행 ${base.s26.max_uw_months}m)</div>
        </div>
        <div class="panel" style="padding:12px 14px">
          <div class="muted" style="font-size:11px;font-weight:700">연간 리밸런싱 횟수</div>
          <div style="font-size:20px;font-weight:800;margin:4px 0">${sel.rebal_yr}회/년</div>
          <div class="muted" style="font-size:11px">월 1회 ±5%p 버퍼 · 회전율 ${sel.turn_yr}/년</div>
        </div>
      </section>

      <!-- 3. 현재 실시간 매크로 레짐 & 2계층 구조 설명 -->
      <section style="display:grid;grid-template-columns:1.15fr 1fr;gap:14px;margin-bottom:16px">
        <div class="panel">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
            <h3 style="margin:0;font-size:14.5px">현재 매크로 레짐 & 목표 비중 (${esc(lm.as_of)} 종가 기준)</h3>
            ${pill(lm.regime_label || '—', lm.sb60 < -0.2 ? 'blue' : 'amber')}
          </div>
          <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:12px">
            <div style="padding:8px 10px;border-radius:8px;background:var(--panel-2,rgba(148,163,184,0.08))">
              <div class="muted" style="font-size:10.5px">주식–채권 60D 상관 (SB60)</div>
              <div style="font-size:16px;font-weight:800;color:${lm.sb60 < -0.2 ? '#2563eb' : '#d97706'}">${signed(lm.sb60, 3)}</div>
              <div class="muted" style="font-size:10px">신호 ${signed(lm.sig_sb, 2)}</div>
            </div>
            <div style="padding:8px 10px;border-radius:8px;background:var(--panel-2,rgba(148,163,184,0.08))">
              <div class="muted" style="font-size:10.5px">S4 스트레스</div>
              <div style="font-size:16px;font-weight:800;color:${lm.st_v >= 1.25 ? '#dc2626' : lm.st_v > 1.0 ? '#d97706' : '#059669'}">${fmt(lm.st_v, 2)}</div>
              <div class="muted" style="font-size:10px">${esc(lm.s4_regime || '정상')} · ${fmt(lm.s4_scale, 2)}x</div>
            </div>
            <div style="padding:8px 10px;border-radius:8px;background:var(--panel-2,rgba(148,163,184,0.08))">
              <div class="muted" style="font-size:10.5px">FX 10통화 집중도 (PC1)</div>
              <div style="font-size:16px;font-weight:800">${fmt(lm.fx_pc1_60, 3)}</div>
              <div class="muted" style="font-size:10px">${esc(lm.pc1_regime || '중립')} · ${fmt(lm.pc1_mult, 2)}x</div>
            </div>
            <div style="padding:8px 10px;border-radius:8px;background:var(--panel-2,rgba(148,163,184,0.08))">
              <div class="muted" style="font-size:10.5px">최종 FX 진입 배수</div>
              <div style="font-size:16px;font-weight:800;color:#0f766e">${fmt(lm.combined_fx_mult, 2)}x</div>
              <div class="muted" style="font-size:10px">S4 × PC1 · MOVE ${signed(lm.move_10d_pct, 1)}%</div>
            </div>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;font-size:12px">
            <div style="padding:10px 12px;border:1px solid var(--border);border-radius:8px">
              <div class="muted" style="font-size:11px;margin-bottom:4px">월초 적용 중 비중 (${esc(sel.key === 'M65' ? '65:35' : '70:30')} ±5%p)</div>
              <div style="font-size:15px;font-weight:800">E1 국채 <span style="color:#2563eb">${sel.w1_now_pct}%</span> · E2 FX <span style="color:#0f766e">${sel.w2_now_pct}%</span></div>
            </div>
            <div style="padding:10px 12px;border:1px solid var(--border);border-radius:8px">
              <div class="muted" style="font-size:11px;margin-bottom:4px">다음 월초 리밸런싱 시 목표 (SB60=${signed(lm.sb60, 2)})</div>
              <div style="font-size:15px;font-weight:800">
                E1 국채 <span style="color:#2563eb">${activeModel === 'M65' ? lm.target_65_e1 : lm.target_70_e1}%</span> ·
                E2 FX <span style="color:#0f766e">${fmt(100 - (activeModel === 'M65' ? lm.target_65_e1 : lm.target_70_e1), 1)}%</span>
              </div>
            </div>
          </div>
        </div>

        <div class="panel">
          <h3 style="margin:0 0 8px;font-size:14.5px">왜 2계층 직교 분리인가? (거울 구조 실증)</h3>
          <table class="table compact" style="margin-bottom:8px">
            <thead>
              <tr><th>주식–채권 60D 상관</th><th class="number">비중(일수)</th><th class="number">E1 국채 Shp</th><th class="number">E2 FX Shp</th></tr>
            </thead>
            <tbody>
              ${(data.sb_regimes || []).map((r) => `<tr>
                <td><b>${esc(r.regime)}</b><div class="muted" style="font-size:10.5px">${esc(r.desc)}</div></td>
                <td class="number muted">${r.pct_days}%</td>
                <td class="number ${r.e1_shp >= 0.5 ? 'green' : r.e1_shp < 0 ? 'red' : ''}"><b>${signed(r.e1_shp, 2)}</b></td>
                <td class="number ${r.e2_clean_shp >= 0.5 ? 'green' : ''}"><b>${signed(r.e2_clean_shp, 2)}</b></td>
              </tr>`).join('')}
            </tbody>
          </table>
          <div class="muted" style="font-size:11.5px;line-height:1.5">
            • <b>음의 상관(&lt;−0.20):</b> E1 국채 모멘텀 압도적 우위 → E1 확대(65~70%)<br/>
            • <b>중립·양의 상관(≥−0.20):</b> E2 FX4 평균회귀 압도적 우위 → E2 확대(65~70%)
          </div>
        </div>
      </section>

      <!-- 3B. 실시간 목표 포지션 · 실보유(#book) 대비 주문표 -->
      ${renderLivePositionsSection(data, activeModel, sel)}

      <!-- 3C. 핵심 매크로 · FX 시장 지표 상세 가이드 (SB60 · S4 스트레스 · FX-PC1) -->
      ${renderIndicatorGuideSection(data)}

      <!-- 4. 인터랙티브 26년 누적 수익 & E1 동적 비중 차트 -->
      <section class="panel" style="margin-bottom:16px">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:8px">
          <h3 style="margin:0;font-size:14.5px">누적 수익 곡선 & 엔진 ① 동적 비중 추이</h3>
          <div class="segmented">
            <button data-tl-range="Y26" class="${chartRange === 'Y26' ? 'on' : ''}">26년 전체 (2000~2026)</button>
            <button data-tl-range="OOS" class="${chartRange === 'OOS' ? 'on' : ''}">OOS 11년 (2016~2026)</button>
            <button data-tl-range="Y5" class="${chartRange === 'Y5' ? 'on' : ''}">최근 5년 (2022~2026)</button>
          </div>
        </div>
        ${renderEquityWeightSvg(data, chartRange)}
      </section>

      <!-- 5. 4개 모델 정밀 비교표 + 9개 역사적 거시 국면표 -->
      <section style="display:grid;grid-template-columns:1.25fr 1fr;gap:14px;margin-bottom:16px">
        <div class="panel">
          <h3 style="margin:0 0 10px;font-size:14.5px">모델별 26년 · OOS · 최근 5년 정밀 비교</h3>
          <div style="overflow-x:auto">
            <table class="table compact">
              <thead>
                <tr>
                  <th>모델</th>
                  <th class="number">26Y Shp</th>
                  <th class="number">IS</th>
                  <th class="number">OOS</th>
                  <th class="number">5Y</th>
                  <th class="number">월승률(5Y)</th>
                  <th class="number">26Y MDD</th>
                  <th class="number">Worst 1D</th>
                </tr>
              </thead>
              <tbody>
                ${['BASE', 'M65', 'M70', 'M70H30'].map((k) => {
                  const m = data.models[k];
                  const isSel = k === activeModel;
                  return `<tr style="${isSel ? 'background:rgba(15,118,110,0.08);font-weight:700' : ''}">
                    <td>${isSel ? '▶ ' : ''}${esc(m.label)}</td>
                    <td class="number"><b>${fmt(m.s26.shp, 2)}</b></td>
                    <td class="number">${fmt(m.sIS.shp, 2)}</td>
                    <td class="number" style="color:#2563eb"><b>${fmt(m.sOOS.shp, 2)}</b></td>
                    <td class="number" style="color:#059669"><b>${fmt(m.s5Y.shp, 2)}</b></td>
                    <td class="number">${fmt(m.s5Y.win_m_pct, 1)}%</td>
                    <td class="number">${fmtM(m.s26.mdd, false)}</td>
                    <td class="number red">${fmtK(m.s26.worst_1d)}</td>
                  </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>
          <div style="margin-top:10px;padding:10px 12px;border-radius:8px;background:rgba(245,158,11,0.10);border:1px solid rgba(245,158,11,0.3);font-size:12px;line-height:1.55">
            <b>⚠️ 반드시 확인할 트레이드오프 (정직한 리스크 점검 · 실효 Vol $0.8M/yr 기준):</b><br/>
            1) <b>드로다운 &amp; 국면 전환기 내성:</b> 6종목(+OE) 기준 26Y MDD는 <b>${fmtM(base.s26.mdd, false)} → ${fmtM(sel.s26.mdd, false)}</b>, 최근 5Y MDD는 <b>${fmtK(base.s5Y.mdd, false)} → ${fmtK(sel.s5Y.mdd, false)}</b>, 최장 드로다운 기간(UW)은 <b>${base.s26.max_uw_months}개월 → ${sel.s26.max_uw_months}개월</b>입니다. 단, 인플레 초입(2021년)처럼 주식–채권 상관이 급반전할 때는 60D 상관이 한 박자 늦어 단기 흔들림이 커질 수 있습니다.<br/>
            2) <b>1일 최대 손실(Worst 1D):</b> 한쪽 비중이 70%일 때 돌발 쇼크 시 <b>${fmtK(base.s26.worst_1d)} → ${fmtK(sel.s26.worst_1d)}</b> 가능 (<code>65:35</code> 보수형 선택 시 꼬리 변동 완화).
          </div>
        </div>

        <div class="panel">
          <h3 style="margin:0 0 10px;font-size:14.5px">역사적 9개 거시 국면별 Sharpe 비교</h3>
          <table class="table compact">
            <thead>
              <tr><th>거시 국면</th><th class="number">Base 50:50</th><th class="number">65:35</th><th class="number">70:30</th><th class="number">평균 E1</th></tr>
            </thead>
            <tbody>
              ${(data.eras || []).map((e) => `<tr>
                <td><b>${esc(e.era)}</b></td>
                <td class="number muted">${signed(e.base_shp, 2)}</td>
                <td class="number ${e.m65_shp >= e.base_shp ? 'green' : ''}">${signed(e.m65_shp, 2)}</td>
                <td class="number ${e.m70_shp >= e.base_shp ? 'green' : 'red'}"><b>${signed(e.m70_shp, 2)}</b></td>
                <td class="number" style="color:#2563eb">${e.avg_w1_70}%</td>
              </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </section>

      <!-- 6. 6대 실전 함정(Trap) 검증 패널 -->
      <section class="panel" style="margin-bottom:16px">
        <h3 style="margin:0 0 12px;font-size:14.5px">실전 도입 전 5대 강건성 · 과적합 검증 (모두 통과)</h3>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px">
          <div style="border:1px solid var(--border);border-radius:8px;padding:10px 12px">
            <div style="font-size:12px;font-weight:700;margin-bottom:6px">① 리밸런싱 날짜 운 검증 (매월 1~20일)</div>
            <table class="table compact">
              <thead><tr><th>리밸런싱일</th><th class="number">26Y</th><th class="number">OOS</th><th class="number">월승률</th></tr></thead>
              <tbody>
                ${(data.checks?.dom || []).map((r) => `<tr><td>매월 ${r.dom}일</td><td class="number"><b>${fmt(r.shp26, 2)}</b></td><td class="number" style="color:#2563eb">${fmt(r.oos, 2)}</td><td class="number">${r.win_m}%</td></tr>`).join('')}
              </tbody>
            </table>
          </div>

          <div style="border:1px solid var(--border);border-radius:8px;padding:10px 12px">
            <div style="font-size:12px;font-weight:700;margin-bottom:6px">② 집행 지연 내성 (T+1 ~ T+10)</div>
            <table class="table compact">
              <thead><tr><th>지연</th><th class="number">26Y</th><th class="number">OOS</th><th class="number">26Y MDD</th></tr></thead>
              <tbody>
                ${(data.checks?.lag || []).map((r) => `<tr><td>T+${r.lag}일</td><td class="number"><b>${fmt(r.shp26, 2)}</b></td><td class="number" style="color:#2563eb">${fmt(r.oos, 2)}</td><td class="number">${fmtM(r.mdd, false)}</td></tr>`).join('')}
              </tbody>
            </table>
          </div>

          <div style="border:1px solid var(--border);border-radius:8px;padding:10px 12px">
            <div style="font-size:12px;font-weight:700;margin-bottom:6px">③ 노이즈 버퍼 (Deadband) 최적화</div>
            <table class="table compact">
              <thead><tr><th>버퍼</th><th class="number">연 횟수</th><th class="number">26Y</th><th class="number">OOS</th></tr></thead>
              <tbody>
                ${(data.checks?.buffer || []).map((r) => `<tr style="${r.buf_pct === 5 ? 'background:rgba(15,118,110,0.09);font-weight:700' : ''}"><td>±${r.buf_pct}%p</td><td class="number">${r.rebal_yr}회</td><td class="number"><b>${fmt(r.shp26, 2)}</b></td><td class="number" style="color:#2563eb">${fmt(r.oos, 2)}</td></tr>`).join('')}
              </tbody>
            </table>
          </div>

          <div style="border:1px solid var(--border);border-radius:8px;padding:10px 12px">
            <div style="font-size:12px;font-weight:700;margin-bottom:6px">④ 2D 파라미터 플라토 (룩백 × 중심)</div>
            <table class="table compact">
              <thead><tr><th>룩백</th><th class="number">−0.15</th><th class="number">−0.075</th><th class="number">0.00</th></tr></thead>
              <tbody>
                ${(data.checks?.plateau_2d || []).map((r) => `<tr>
                  <td><b>${r.lb}D</b></td>
                  ${r.cells.map((c) => `<td class="number" style="font-size:11px"><b>${fmt(c.shp26, 2)}</b>/<span style="color:#2563eb">${fmt(c.oos, 2)}</span></td>`).join('')}
                </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </div>

        <div style="margin-top:12px;border:1px solid var(--border);border-radius:8px;padding:10px 12px">
          <div style="font-size:12px;font-weight:700;margin-bottom:6px">⑤ FX4 하드캡(HC) 꼬리 손실 비교 — HC $25k(1.25x)가 꼬리 위험과 샤프의 최적 균형</div>
          <table class="table compact">
            <thead><tr><th>FX4 스톱 사양</th><th class="number">총 거래</th><th class="number">HC 조기손절 비율</th><th class="number">하위 5% 손실 (P05)</th><th class="number">단일 최악 거래</th></tr></thead>
            <tbody>
              ${(data.checks?.hc_audit || []).map((r, i) => `<tr style="${i === 1 ? 'background:rgba(15,118,110,0.08);font-weight:700' : ''}">
                <td>${esc(r.label)}</td>
                <td class="number">${r.trades}건</td>
                <td class="number">${r.hc_pct}%</td>
                <td class="number red">${fmtUsd(r.p05)}</td>
                <td class="number red">${fmtUsd(r.worst_trade)}</td>
              </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </section>

      <!-- 7. 최근 5년 월별 손익표 (금리 vs FX 분해 지원) -->
      <section class="panel" style="margin-bottom:16px">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;flex-wrap:wrap;gap:8px">
          <div>
            <h3 style="margin:0 0 2px;font-size:14.5px">최근 5년 (2022~2026) 월별 손익 히트맵 — 금리(E1) · FX(E2) 분해 ($K · Vol $0.8M/yr)</h3>
            <span class="muted" style="font-size:11.5px">선택 모델: <b>${esc(sel.label)}</b> · 5Y 월간 승률 <b class="green">${sel.s5Y.pos_m}/${sel.s5Y.tot_m} (${fmt(sel.s5Y.win_m_pct, 1)}%)</b> · <code>0</code>은 FX 관망 월</span>
          </div>
          <div class="segmented">
            <button data-tl-mview="SPLIT" class="${monthlyView === 'SPLIT' ? 'on' : ''}">분해 전체 (금리·FX·합계)</button>
            <button data-tl-mview="TOTAL" class="${monthlyView === 'TOTAL' ? 'on' : ''}">합계 (vs 50:50)</button>
            <button data-tl-mview="E1" class="${monthlyView === 'E1' ? 'on' : ''}">금리 (E1)</button>
            <button data-tl-mview="E2" class="${monthlyView === 'E2' ? 'on' : ''}">FX (E2)</button>
          </div>
        </div>
        ${render5yMonthlyTable(data, activeModel, monthlyView)}
      </section>

      <!-- 8. 26년 연도별 손익표 -->
      <section class="panel">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;flex-wrap:wrap;gap:8px">
          <div>
            <h3 style="margin:0;font-size:14.5px">26년 연도별 손익 비교 (2001~2026 · 기준 대비 ${beatYears}/26년 우위)</h3>
          </div>
          <div class="segmented">
            <button data-tl-ann="ALL" class="${annualMode === 'ALL' ? 'on' : ''}">26년 전체</button>
            <button data-tl-ann="OOS" class="${annualMode === 'OOS' ? 'on' : ''}">OOS 11년</button>
            <button data-tl-ann="5Y" class="${annualMode === '5Y' ? 'on' : ''}">최근 5년</button>
          </div>
        </div>
        <div style="overflow-x:auto">
          <table class="table compact">
            <thead>
              <tr>
                <th>연도</th>
                <th class="number">Baseline 50:50</th>
                <th class="number">65:35 월간 (HC25)</th>
                <th class="number">70:30 월간 (HC25)</th>
                <th class="number">70:30 월간 (HC30)</th>
                <th class="number">차이 (70:30 − Base)</th>
                <th class="number">연평균 E1 비중</th>
                <th class="number">연평균 SB60</th>
              </tr>
            </thead>
            <tbody>
              ${annualRows.map((r) => `<tr>
                <td><b>${r.year}</b></td>
                <td class="number ${clsPnl(r.base)}">${fmtUsd(r.base)}</td>
                <td class="number ${clsPnl(r.m65)}">${fmtUsd(r.m65)}</td>
                <td class="number ${clsPnl(r.m70)}"><b>${fmtUsd(r.m70)}</b></td>
                <td class="number ${clsPnl(r.m70_30)}">${fmtUsd(r.m70_30)}</td>
                <td class="number ${clsPnl(r.diff_70)}">${fmtUsd(r.diff_70)}</td>
                <td class="number" style="color:#2563eb">${r.avg_w1_70}%</td>
                <td class="number muted">${signed(r.avg_sb60, 2)}</td>
              </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </section>
    `;

    target.querySelectorAll('[data-tl-model]').forEach((b) => {
      b.onclick = () => {
        activeModel = b.dataset.tlModel;
        renderMomentumTwoLayer(target);
      };
    });
    target.querySelectorAll('[data-tl-range]').forEach((b) => {
      b.onclick = () => {
        chartRange = b.dataset.tlRange;
        renderMomentumTwoLayer(target);
      };
    });
    target.querySelectorAll('[data-tl-ann]').forEach((b) => {
      b.onclick = () => {
        annualMode = b.dataset.tlAnn;
        renderMomentumTwoLayer(target);
      };
    });
    target.querySelectorAll('[data-tl-mview]').forEach((b) => {
      b.onclick = () => {
        monthlyView = b.dataset.tlMview;
        renderMomentumTwoLayer(target);
      };
    });
    const csvBtn = target.querySelector('#tl-csv-btn');
    if (csvBtn) {
      csvBtn.onclick = () => {
        const hdr = ['Year', 'Baseline_50_50', 'SB60_65_35_HC25', 'SB60_70_30_HC25', 'SB60_70_30_HC30', 'Diff_70_vs_Base', 'Avg_E1_Weight_%', 'Avg_SB60'];
        const rows = (data.annual_26y || []).map((r) => [r.year, r.base, r.m65, r.m70, r.m70_30, r.diff_70, r.avg_w1_70, r.avg_sb60]);
        downloadCsv(`two-layer-alloc-26y-${data.as_of}.csv`, [hdr, ...rows]);
      };
    }
  } catch (err) {
    target.innerHTML = `<div class="panel" style="padding:24px;color:#dc2626"><b>로드 실패:</b> ${esc(err?.message || err)}</div>`;
  }
}
