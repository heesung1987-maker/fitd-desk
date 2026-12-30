import { getChartTheme } from './chart-utils.js?v=16';

let reportData = null;
let activeTier = 'T200';   // 'T150' | 'T200' | 'T300'
let chartRange = 'Y5';     // 'Y26' | 'OOS' | 'Y5'
let execTab = 'FX';        // 'FX' | 'BOND'
let monthlyView = 'FULL4'; // 'FULL4' | 'BOOKS' | 'ST_ONLY'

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
  if (Math.abs(k) < 0.05) return '$0k';
  if (Math.abs(k) < 0.5) {
    return (k < 0 ? '−$' : sign ? '+$' : '$') + Math.abs(k).toFixed(1) + 'k';
  }
  if (!sign) return '$' + fmt(Math.abs(k), 0) + 'k';
  return (k < 0 ? '−$' : k > 0 ? '+$' : '$') + fmt(Math.abs(k), 0) + 'k';
};

const fmtM = (v, sign = false) => {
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
    purple: 'background:rgba(139,92,246,0.14);color:#7c3aed;',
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
  const res = await fetch('./data/short-term-book-report.json?v=' + Date.now(), { cache: 'no-store' });
  if (!res.ok) throw new Error('단기 전술 북 리포트(./data/short-term-book-report.json)를 불러오지 못했습니다.');
  reportData = await res.json();
  return reportData;
}

function renderEquitySvg(data, range, tierRatio) {
  const ct = getChartTheme();
  const all = data.monthly_26y || [];
  const startYm = range === 'Y5' ? '2022-01' : range === 'OOS' ? '2016-01' : '2000-01';
  const rows = all.filter((r) => r.ym >= startYm);
  if (rows.length < 2) return '<div class="muted">차트 데이터가 부족합니다.</div>';

  // Re-base cumulative equity to 0 at start of selected range, scaling ST by tierRatio
  let cMain = 0, cSt = 0, cComb = 0;
  const sMain = [], sSt = [], sComb = [];
  for (const r of rows) {
    const mm = r.m_main;
    const ms = r.m_st * tierRatio;
    cMain += mm;
    cSt += ms;
    cComb += mm + ms;
    sMain.push(cMain / 1e6);
    sSt.push(cSt / 1e6);
    sComb.push(cComb / 1e6);
  }

  const w = 1040, h = 290;
  const padL = 74, padR = 24, padT = 32, padB = 28;
  const pw = w - padL - padR;
  const ph = h - padT - padB;

  const allVals = [...sMain, ...sSt, ...sComb, 0];
  let ymin = Math.min(...allVals);
  let ymax = Math.max(...allVals);
  const ypad = Math.max(0.15, (ymax - ymin) * 0.09);
  ymin -= ypad;
  ymax += ypad;

  const xOf = (i) => padL + (i / Math.max(1, rows.length - 1)) * pw;
  const yOf = (v) => padT + ((ymax - v) / Math.max(1e-6, ymax - ymin)) * ph;
  const poly = (arr) =>
    arr.map((v, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`).join(' ');

  const yTicks = [];
  for (let k = 0; k <= 4; k++) {
    const val = ymin + ((ymax - ymin) * k) / 4;
    const yy = yOf(val);
    yTicks.push(
      `<line x1="${padL}" y1="${yy.toFixed(1)}" x2="${w - padR}" y2="${yy.toFixed(1)}" stroke="${ct.grid}" stroke-dasharray="3 3"/>` +
      `<text x="${padL - 8}" y="${(yy + 4).toFixed(1)}" text-anchor="end" fill="${ct.muted}" font-size="11">${val >= 0 ? '+' : '−'}$${Math.abs(val).toFixed(1)}M</text>`
    );
  }

  let oosLine = '';
  if (range === 'Y26') {
    const oosIdx = rows.findIndex((r) => r.ym >= '2016-01');
    if (oosIdx > 0) {
      const xo = xOf(oosIdx);
      oosLine = `<line x1="${xo.toFixed(1)}" y1="${padT}" x2="${xo.toFixed(1)}" y2="${h - padB}" stroke="#dc2626" stroke-dasharray="4 3" opacity="0.7"/>` +
        `<text x="${(xo + 5).toFixed(1)}" y="${padT + 12}" fill="#dc2626" font-size="10.5" font-weight="700">OOS (2016~)</text>`;
    }
  }

  const step = Math.max(1, Math.round(rows.length / 10));
  const xTicks = [];
  for (let i = 0; i < rows.length; i += step) {
    xTicks.push(
      `<text x="${xOf(i).toFixed(1)}" y="${h - 8}" text-anchor="middle" fill="${ct.muted}" font-size="10.5">${rows[i].ym.slice(0, range === 'Y5' ? 7 : 4)}</text>`
    );
  }

  return `<svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto;display:block">
    <text x="${padL}" y="17" fill="${ct.text}" font-size="12" font-weight="700">누적 손익 ($M · 일간 MTM · 비용 차감 후)</text>
    <g font-size="11" font-weight="700">
      <line x1="${w - 495}" y1="13" x2="${w - 475}" y2="13" stroke="#7c3aed" stroke-width="2.2"/>
      <text x="${w - 469}" y="17" fill="#7c3aed">단기 전술 북 단독 ($${Math.round(200 * tierRatio)}k/yr)</text>
      <line x1="${w - 305}" y1="13" x2="${w - 285}" y2="13" stroke="#64748b" stroke-width="1.9" stroke-dasharray="4 3"/>
      <text x="${w - 279}" y="17" fill="${ct.muted}">메인 M70 단독 ($0.8M/yr)</text>
      <line x1="${w - 140}" y1="13" x2="${w - 120}" y2="13" stroke="#0f766e" stroke-width="2.8"/>
      <text x="${w - 114}" y="17" fill="#0f766e">메인 + 단기 결합</text>
    </g>
    ${yTicks.join('')}
    <line x1="${padL}" y1="${yOf(0).toFixed(1)}" x2="${w - padR}" y2="${yOf(0).toFixed(1)}" stroke="${ct.muted}" opacity="0.4"/>
    ${oosLine}
    <path d="${poly(sSt)}" fill="none" stroke="#7c3aed" stroke-width="2.1"/>
    <path d="${poly(sMain)}" fill="none" stroke="#64748b" stroke-width="1.8" stroke-dasharray="4 3"/>
    <path d="${poly(sComb)}" fill="none" stroke="#0f766e" stroke-width="2.7"/>
    ${xTicks.join('')}
  </svg>`;
}

function render5yCombinedHeatmap(data, tierRatio, viewMode) {
  const rows = data.monthly_5y || [];
  const byYr = {};
  for (const r of rows) {
    const y = r.ym.slice(0, 4);
    const m = Number(r.ym.slice(5, 7));
    (byYr[y] ||= {})[m] = {
      main_e1: r.main_e1,
      main_e2: r.main_e2,
      main_tot: r.main_tot,
      st_bond: r.st_bond * tierRatio,
      st_fx: r.st_fx * tierRatio,
      st_tot: r.st_tot * tierRatio,
      comb_tot: r.main_tot + r.st_tot * tierRatio,
    };
  }
  const years = Object.keys(byYr).sort();
  const months = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

  const cellHtml = (v, strong = false) => {
    if (v == null) return '<td class="number muted">—</td>';
    if (Math.abs(v) < 0.5) return '<td class="number muted" style="font-size:11px">—</td>';
    const k = v / 1e3;
    const label = Math.abs(k) < 0.5 ? (k > 0 ? '+' : '−') + Math.abs(k).toFixed(1) : (k > 0 ? '+' : '−') + Math.abs(Math.round(k));
    const bg =
      v > 80000 ? 'rgba(16,185,129,0.22)' :
      v > 0 ? 'rgba(16,185,129,0.10)' :
      v < -60000 ? 'rgba(239,68,68,0.20)' :
      v < 0 ? 'rgba(239,68,68,0.09)' : 'transparent';
    const col = v > 0 ? '#059669' : '#dc2626';
    return `<td class="number" style="background:${bg};color:${col};font-weight:${strong ? 800 : 600};font-size:11.5px">${label}</td>`;
  };

  const statOf = (vals) => {
    const valid = vals.filter((v) => v != null);
    const cnt = valid.length;
    const wins = valid.filter((v) => v > 0).length;
    const sum = valid.reduce((s, v) => s + v, 0);
    return { cnt, wins, pct: cnt ? Math.round((wins / cnt) * 100) : 0, sum };
  };

  // Compute live 5Y summary scaled by tierRatio
  const allScaled = rows.map((r) => ({
    main_tot: r.main_tot,
    st_bond: r.st_bond * tierRatio,
    st_fx: r.st_fx * tierRatio,
    st_tot: r.st_tot * tierRatio,
    comb_tot: r.main_tot + r.st_tot * tierRatio,
  }));
  const sumMain = allScaled.reduce((s, r) => s + r.main_tot, 0);
  const sumStB = allScaled.reduce((s, r) => s + r.st_bond, 0);
  const sumStF = allScaled.reduce((s, r) => s + r.st_fx, 0);
  const sumSt = sumStB + sumStF;
  const sumComb = sumMain + sumSt;
  const nM = allScaled.length;
  const wMain = allScaled.filter((r) => r.main_tot > 0).length;
  const wSt = allScaled.filter((r) => r.st_tot > 0).length;
  const wComb = allScaled.filter((r) => r.comb_tot > 0).length;
  const mainLossM = allScaled.filter((r) => r.main_tot < 0).length;
  const stDefenseM = allScaled.filter((r) => r.main_tot < 0 && r.st_tot > 0).length;
  const s5 = data.summary_5y || {};

  const kpiStrip = `
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:8px;margin-bottom:12px">
      <div style="padding:8px 11px;border-radius:8px;border:1px solid var(--border);background:var(--panel-2,rgba(148,163,184,0.07))">
        <div class="muted" style="font-size:10.5px;font-weight:700">메인 북 M70 ($0.8M/yr) · 5년</div>
        <div style="font-size:16px;font-weight:800;margin:2px 0" class="${clsPnl(sumMain)}">${fmtK(sumMain)}</div>
        <div class="muted" style="font-size:10.5px">월 승률 ${wMain}/${nM} (${Math.round((wMain / nM) * 100)}%) · 금리 ${fmtK(s5.main_e1?.tot)} / FX ${fmtK(s5.main_e2?.tot)}</div>
      </div>
      <div style="padding:8px 11px;border-radius:8px;border:1px solid rgba(139,92,246,0.3);background:rgba(139,92,246,0.08)">
        <div style="font-size:10.5px;font-weight:700;color:#7c3aed">단기 전술 북 2종 ($${Math.round(200 * tierRatio)}k/yr) · 5년</div>
        <div style="font-size:16px;font-weight:800;margin:2px 0;color:#7c3aed">${fmtK(sumSt)}</div>
        <div class="muted" style="font-size:10.5px">월 승률 ${wSt}/${nM} (${Math.round((wSt / nM) * 100)}%) · 국채3B ${fmtK(sumStB)} / FX ${fmtK(sumStF)}</div>
      </div>
      <div style="padding:8px 11px;border-radius:8px;border:1px solid rgba(15,118,110,0.32);background:rgba(15,118,110,0.09)">
        <div style="font-size:10.5px;font-weight:700;color:#0f766e">메인 + 단기 결합 전체 · 5년</div>
        <div style="font-size:16px;font-weight:800;margin:2px 0;color:#0f766e">${fmtK(sumComb)}</div>
        <div class="muted" style="font-size:10.5px">월 승률 <b>${wComb}/${nM} (${((wComb / nM) * 100).toFixed(1)}%)</b> · 단기 추가 기여 ${fmtK(sumSt)}</div>
      </div>
      <div style="padding:8px 11px;border-radius:8px;border:1px solid var(--border);background:var(--panel-2,rgba(148,163,184,0.07))">
        <div class="muted" style="font-size:10.5px;font-weight:700">메인 손실월 방어 & 월간 상관</div>
        <div style="font-size:16px;font-weight:800;margin:2px 0">${stDefenseM}/${mainLossM}개월 방어</div>
        <div class="muted" style="font-size:10.5px">메인–단기 월상관 ${signed(s5.corr_main_st_m, 2)} · 단기 금리–FX ${signed(s5.corr_st_bond_fx_m, 2)}</div>
      </div>
    </div>
  `;

  let body = '';
  for (const y of years) {
    const ymMap = byYr[y];
    const getSeries = (k) => months.map((m) => (ymMap[m] ? ymMap[m][k] : null));
    if (viewMode === 'FULL4') {
      const sM1 = statOf(getSeries('main_e1'));
      const sM2 = statOf(getSeries('main_e2'));
      const sSB = statOf(getSeries('st_bond'));
      const sSF = statOf(getSeries('st_fx'));
      const sCB = statOf(getSeries('comb_tot'));
      body += `
        <tr>
          <td><b>${y}</b> ${pill('메인 금리', 'blue')}</td>
          <td class="number muted" style="font-size:11px">${sM1.wins}/${sM1.cnt}</td>
          ${getSeries('main_e1').map((v) => cellHtml(v, false)).join('')}
          <td class="number ${clsPnl(sM1.sum)}">${fmtK(sM1.sum)}</td>
        </tr>
        <tr>
          <td style="padding-left:38px">${pill('메인 FX', 'teal')}</td>
          <td class="number muted" style="font-size:11px">${sM2.wins}/${sM2.cnt}</td>
          ${getSeries('main_e2').map((v) => cellHtml(v, false)).join('')}
          <td class="number ${clsPnl(sM2.sum)}">${fmtK(sM2.sum)}</td>
        </tr>
        <tr>
          <td style="padding-left:38px">${pill('단기 TY 3B', 'amber')}</td>
          <td class="number muted" style="font-size:11px">${sSB.wins}/${sSB.cnt}</td>
          ${getSeries('st_bond').map((v) => cellHtml(v, false)).join('')}
          <td class="number ${clsPnl(sSB.sum)}">${fmtK(sSB.sum)}</td>
        </tr>
        <tr>
          <td style="padding-left:38px">${pill('단기 FX 1E-5', 'purple')}</td>
          <td class="number muted" style="font-size:11px">${sSF.wins}/${sSF.cnt}</td>
          ${getSeries('st_fx').map((v) => cellHtml(v, false)).join('')}
          <td class="number ${clsPnl(sSF.sum)}">${fmtK(sSF.sum)}</td>
        </tr>
        <tr style="background:rgba(15,118,110,0.07);border-bottom:2px solid var(--border)">
          <td style="padding-left:38px"><b style="font-size:11.5px">↳ 결합 합계</b></td>
          <td class="number"><b>${sCB.wins}/${sCB.cnt}</b> <span class="muted" style="font-size:10.5px">(${sCB.pct}%)</span></td>
          ${getSeries('comb_tot').map((v) => cellHtml(v, true)).join('')}
          <td class="number ${clsPnl(sCB.sum)}"><b>${fmtK(sCB.sum)}</b></td>
        </tr>`;
    } else if (viewMode === 'BOOKS') {
      const sM = statOf(getSeries('main_tot'));
      const sS = statOf(getSeries('st_tot'));
      const sC = statOf(getSeries('comb_tot'));
      body += `
        <tr>
          <td><b>${y}</b> ${pill('메인 M70', 'slate')}</td>
          <td class="number muted" style="font-size:11px">${sM.wins}/${sM.cnt} (${sM.pct}%)</td>
          ${getSeries('main_tot').map((v) => cellHtml(v, false)).join('')}
          <td class="number ${clsPnl(sM.sum)}"><b>${fmtK(sM.sum)}</b></td>
        </tr>
        <tr>
          <td style="padding-left:38px">${pill('단기 북 2종', 'purple')}</td>
          <td class="number muted" style="font-size:11px">${sS.wins}/${sS.cnt} (${sS.pct}%)</td>
          ${getSeries('st_tot').map((v) => cellHtml(v, false)).join('')}
          <td class="number ${clsPnl(sS.sum)}"><b>${fmtK(sS.sum)}</b></td>
        </tr>
        <tr style="background:rgba(15,118,110,0.07);border-bottom:2px solid var(--border)">
          <td style="padding-left:38px"><b style="font-size:11.5px">↳ 결합 합계</b></td>
          <td class="number"><b>${sC.wins}/${sC.cnt}</b> <span class="muted" style="font-size:10.5px">(${sC.pct}%)</span></td>
          ${getSeries('comb_tot').map((v) => cellHtml(v, true)).join('')}
          <td class="number ${clsPnl(sC.sum)}"><b>${fmtK(sC.sum)}</b></td>
        </tr>`;
    } else {
      const sSB = statOf(getSeries('st_bond'));
      const sSF = statOf(getSeries('st_fx'));
      const sST = statOf(getSeries('st_tot'));
      body += `
        <tr>
          <td><b>${y}</b> ${pill('단기 금리 3B', 'amber')}</td>
          <td class="number muted" style="font-size:11px">${sSB.wins}/${sSB.cnt} (${sSB.pct}%)</td>
          ${getSeries('st_bond').map((v) => cellHtml(v, false)).join('')}
          <td class="number ${clsPnl(sSB.sum)}"><b>${fmtK(sSB.sum)}</b></td>
        </tr>
        <tr>
          <td style="padding-left:38px">${pill('단기 FX 1E-5', 'purple')}</td>
          <td class="number muted" style="font-size:11px">${sSF.wins}/${sSF.cnt} (${sSF.pct}%)</td>
          ${getSeries('st_fx').map((v) => cellHtml(v, false)).join('')}
          <td class="number ${clsPnl(sSF.sum)}"><b>${fmtK(sSF.sum)}</b></td>
        </tr>
        <tr style="background:rgba(139,92,246,0.08);border-bottom:2px solid var(--border)">
          <td style="padding-left:38px"><b style="font-size:11.5px">↳ 단기 합계</b></td>
          <td class="number"><b>${sST.wins}/${sST.cnt}</b> <span class="muted" style="font-size:10.5px">(${sST.pct}%)</span></td>
          ${getSeries('st_tot').map((v) => cellHtml(v, true)).join('')}
          <td class="number ${clsPnl(sST.sum)}"><b>${fmtK(sST.sum)}</b></td>
        </tr>`;
    }
  }

  return `${kpiStrip}<div style="overflow-x:auto">
    <table class="table compact">
      <thead>
        <tr>
          <th>연도 / 슬리브</th>
          <th class="number">월간 승률</th>
          ${months.map((m) => `<th class="number">${m}월</th>`).join('')}
          <th class="number">연간 합계</th>
        </tr>
      </thead>
      <tbody>${body}</tbody>
    </table>
  </div>`;
}

export async function renderMomentumShortTerm(target) {
  target.innerHTML = `<div class="panel" style="padding:28px;text-align:center"><div class="muted">단기 전술 북(국채 3B · FX 금리차 선행) 리포트를 불러오는 중...</div></div>`;
  try {
    const data = await loadReport();
    const tier = data.tiers?.[activeTier] || data.tiers?.T200;
    const tierRatio = (tier?.book_vol || 200000) / 200000.0;
    const sl = data.sleeves || {};
    const live = data.live || {};
    const br = live.bond_breadth || {};
    const ex26 = data.execution_2026 || {};

    const fxTrades = ex26.fx_trades || [];
    const fxWins26 = fxTrades.filter((t) => t.pnl_200 > 0).length;
    const bondSess = ex26.bond_sessions || [];
    const bondWins26 = bondSess.filter((s) => s.pnl_200 > 0).length;

    const gateDot = (ok) =>
      ok
        ? '<span style="color:#059669;font-weight:800">●</span>'
        : '<span style="color:#cbd5e1;font-weight:700">○</span>';

    target.innerHTML = `
      <!-- 1. 상단 헤더 & 리스크 규모 선택 -->
      <section class="panel" style="margin-bottom:16px;border-left:4px solid #7c3aed">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap">
          <div>
            <div style="font-size:11px;font-weight:800;letter-spacing:.06em;color:#7c3aed;text-transform:uppercase">
              SHORT-TERM TACTICAL BOOK · 2-SLEEVE PURE MOMENTUM (2001~2026)
            </div>
            <h2 style="margin:4px 0 6px;font-size:19px">단기 전술 북 — 국채 TY 단독 모멘텀(3B) × FX 2Y 금리차 선행(1E-5)</h2>
            <p class="muted" style="margin:0;font-size:12.5px;line-height:1.55">
              메인 북(2계층 탄력배분 · <code>$0.8M/yr</code>)과 별도로 운용하는 <b>보유 5~10일 순수 단기 모멘텀 북</b>입니다.
              국채는 <b>글로벌 6종 일치(≥5/6)</b>로 신호만 확인하고 실제 주문은 유동성 최상위 <b><code>TY</code> 1종목만 집중 집행</b>(메인 북과 종목 완전 분리)하며, 두 전략 간 일간 상관은 <b>${signed(sl.corr_bond_fx, 3)}</b>(완전 독립)입니다.
              <span style="margin-left:6px">${pill('기준일 ' + esc(data.as_of), 'purple')} ${pill(esc(tier.label), 'teal')}</span>
            </p>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
            <div class="segmented">
              <button data-st-tier="T150" class="${activeTier === 'T150' ? 'on' : ''}">보수형 $150k</button>
              <button data-st-tier="T200" class="${activeTier === 'T200' ? 'on' : ''}">★ 권장형 $200k</button>
              <button data-st-tier="T300" class="${activeTier === 'T300' ? 'on' : ''}">적극형 $300k</button>
            </div>
            <button id="st-csv-btn" class="ghost" style="font-size:12px">↓ 5년 월별 CSV</button>
          </div>
        </div>
      </section>

      <!-- 2. 핵심 KPI 6개 카드 -->
      <section style="display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:10px;margin-bottom:16px">
        <div class="panel" style="padding:12px 14px">
          <div class="muted" style="font-size:11px;font-weight:700">단기 북 OOS 11년 / 최근 5년 샤프</div>
          <div style="font-size:21px;font-weight:800;color:#7c3aed;margin:3px 0">${fmt(tier.st_oos.shp, 2)} <span style="font-size:13px;color:#059669">/ ${fmt(tier.st_5y.shp, 2)}</span></div>
          <div class="muted" style="font-size:11px">26Y ${fmt(tier.st_26.shp, 2)} · 2026년 <b>${signed(tier.st_2026.shp, 2)}</b> · 1.5x비용 ${fmt(tier.st_cost15_oos, 2)}</div>
        </div>
        <div class="panel" style="padding:12px 14px">
          <div class="muted" style="font-size:11px;font-weight:700">메인 + 단기 결합 샤프 (OOS / 5Y)</div>
          <div style="font-size:21px;font-weight:800;color:#0f766e;margin:3px 0">${fmt(tier.comb_oos.shp, 2)} <span style="font-size:13px;color:#059669">/ ${fmt(tier.comb_5y.shp, 2)}</span></div>
          <div class="muted" style="font-size:11px">메인 단독 OOS ${fmt(sl.MAIN_M70?.sOOS?.shp, 2)} · 2026 ${signed(sl.MAIN_M70?.s2026?.shp, 2)} → <b>${signed(tier.comb_2026.shp, 2)}</b></div>
        </div>
        <div class="panel" style="padding:12px 14px">
          <div class="muted" style="font-size:11px;font-weight:700">슬리브 간 상관 · 단기 북 리스크</div>
          <div style="font-size:20px;font-weight:800;margin:3px 0">${signed(sl.corr_bond_fx, 3)} <span class="muted" style="font-size:11.5px">(금리–FX)</span></div>
          <div class="muted" style="font-size:11px">목표 Vol ${fmtK(tier.book_vol, false)}/yr · 26Y MDD ${fmtK(tier.st_26.mdd, false)}</div>
        </div>
        <div class="panel" style="padding:12px 14px">
          <div class="muted" style="font-size:11px;font-weight:700">권장 금리 민감도 (TY 단독)</div>
          <div style="font-size:20px;font-weight:800;color:#2563eb;margin:3px 0">${fmtUsd(tier.bond_dv01_avg, false)}/bp <span class="muted" style="font-size:12px">(${tier.bond_ct_avg ?? '—'}ct)</span></div>
          <div class="muted" style="font-size:11px">평균신호(|S|=${sl.BOND_3B?.avg_sig ?? 0.75}) 기준 · 최대 ${fmtUsd(tier.bond_dv01_full, false)}/bp (${tier.bond_ct_full ?? '—'}ct)</div>
        </div>
        <div class="panel" style="padding:12px 14px">
          <div class="muted" style="font-size:11px;font-weight:700">권장 FX 규모 (건당 / 2.5 ATR 손절)</div>
          <div style="font-size:20px;font-weight:800;color:#059669;margin:3px 0">${fmtM(fxLiveMaxNotional(live.fx_rows, activeTier))}</div>
          <div class="muted" style="font-size:11px">건당 손절폭 약 ${fmtK(tier.fx_stop_25atr_usd)} · 평균 ${sl.FX_1E5?.avg_open ?? 1.9}통화 보유</div>
        </div>
        <div class="panel" style="padding:12px 14px">
          <div class="muted" style="font-size:11px;font-weight:700">단기 북 기대 수익 (26Y / 5Y 연평균)</div>
          <div style="font-size:20px;font-weight:800;color:#059669;margin:3px 0">${fmtK(tier.st_5y.ann)} <span class="muted" style="font-size:11px">(5Y)</span></div>
          <div class="muted" style="font-size:11px">26Y 연평균 ${fmtK(tier.st_26.ann)} · 최악 1일 ${fmtK(tier.st_26.worst_1d)}</div>
        </div>
      </section>

      <!-- 3. 두 모델 상세 설명 & 매매 규칙 -->
      <section style="display:grid;grid-template-columns:repeat(auto-fit,minmax(380px,1fr));gap:14px;margin-bottom:16px">
        <div class="panel">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px">
            <h3 style="margin:0;font-size:14.5px">단기 전략 ① · 단기 금리 모멘텀 (국채 3B · 6종 신호 → TY 단독)</h3>
            ${pill('OOS ' + fmt(sl.BOND_3B?.sOOS?.shp, 2) + ' · 연 ' + (sl.BOND_3B?.tr_yr ?? 8) + '건', 'blue')}
          </div>
          <div style="padding:9px 11px;border-radius:8px;background:var(--panel-2,rgba(148,163,184,0.08));font-size:12px;line-height:1.6;margin-bottom:8px">
            <b>신호 참조 (6종):</b> 미국(<code>TU·FV·UXY</code>) + 독일(<code>DU·OE·RX</code>) · <b>실제 체결 (1종):</b> <b><code>TY</code> 단독 (메인 북 분리)</b><br/>
            <b>1차 게이트 (글로벌 일치):</b> 6종 중 <code>EMA(3D) − EMA(15D)</code>가 <b>5종목 이상 같은 방향(±0.25 초과)</b>일 때만 허용 (횡보장 53% 자동 관망)<br/>
            <b>2차 게이트 (CTA 확인):</b> <code>UXY</code>의 <b>FITD CTA 단중기(7D·14D·21D 평균)</b>가 같은 방향으로 <b>±0.25 이상</b> 확인될 때만 체결<br/>
            <b>청산 &amp; 리밸런싱:</b> 동일 방향 ±15% 데드밴드 · 글로벌 일치 5/6 붕괴 또는 UXY CTA ±0.25 이탈 시 즉시 청산
          </div>
          <div class="muted" style="font-size:11.5px;line-height:1.5">
            • <b>리스크 배분 (${esc(tier.label)}):</b> 전략 연 Vol <b>${fmtK(tier.sleeve_vol, false)}</b> · <code>TY</code> 평균신호 <b>${tier.bond_ct_avg ?? '—'}계약 (${fmtUsd(tier.bond_dv01_avg, false)}/bp)</b> · 풀시그널 <b>${tier.bond_ct_full ?? '—'}계약 (${fmtUsd(tier.bond_dv01_full, false)}/bp)</b> · 1.5배 비용 OOS <b>${fmt(sl.BOND_3B?.cost15_oos, 2)}</b>
          </div>
        </div>

        <div class="panel">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px">
            <h3 style="margin:0;font-size:14.5px">슬리브 ② · 단기 FX 2Y 금리차 선행 (FX 1E-5)</h3>
            ${pill('OOS ' + fmt(sl.FX_1E5?.sOOS?.shp, 2) + ' · 5Y ' + fmt(sl.FX_1E5?.s5Y?.shp, 2) + ' · 연 ' + (sl.FX_1E5?.tr_yr ?? 40) + '건', 'purple')}
          </div>
          <div style="padding:9px 11px;border-radius:8px;background:var(--panel-2,rgba(148,163,184,0.08));font-size:12px;line-height:1.6;margin-bottom:8px">
            <b>대상:</b> 유동성 최상위 G10 7통화 vs USD (<code>EUR·GBP·AUD·NZD·CAD·JPY·CHF</code> · 편도 2bp)<br/>
            <b>게이트 ① (금리차 급변):</b> 최근 5영업일 <b>상대국−미국 2Y 금리차 변화</b> <code>|z_dy| ≥ 1.25</code><br/>
            <b>게이트 ② (환율 미반영):</b> 최근 5일 환율 반응 <code>방향 × z_fx &lt; 0.5 × |z_dy|</code> (뒷북 추격 차단)<br/>
            <b>게이트 ③ (양캐리 순풍):</b> 진입 방향 기준 <b>3M 선도환 연율 캐리 ≥ +0.5%</b><br/>
            <b>청산:</b> 진입 후 최고/최저점 대비 <b>2.5 ATR 트레일링 스톱</b> 또는 <b>최대 10영업일 타임스톱</b> (평균 ${sl.FX_1E5?.avg_hd ?? 8.0}일)
          </div>
          <div class="muted" style="font-size:11.5px;line-height:1.5">
            • <b>리스크 배분 (${esc(tier.label)}):</b> 슬리브 연 Vol <b>${fmtK(tier.sleeve_vol, false)}</b> · 건당 1일 목표 Vol <b>${fmtUsd(tier.fx_1d_vol_per_trade, false)}</b> (2.5 ATR 손절 약 <b>${fmtK(tier.fx_stop_25atr_usd)}</b>) · 승률 <b>${sl.FX_1E5?.wr ?? 50.1}%</b> · PF <b>${sl.FX_1E5?.pf ?? 1.23}</b>
          </div>
        </div>
      </section>

      <!-- 4. 실시간 시그널 & 주문 규모 보드 -->
      <section class="panel" style="margin-bottom:16px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px">
          <div>
            <h3 style="margin:0 0 3px;font-size:15px">실시간 시그널 · 권장 주문 규모 보드 (${esc(live.as_of)} 종가 기준 · ${esc(tier.label)})</h3>
            <div class="muted" style="font-size:12px">종가 기준 당일 진입/관망 여부와 현재 20D 변동성으로 역산한 계약수(DV01) 및 FX 명목규모입니다.</div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            ${pill('국채 일치: LONG ' + (br.long_cnt ?? 0) + '/6 · SHORT ' + (br.short_cnt ?? 0) + '/6', (br.long_cnt >= 5 || br.short_cnt >= 5) ? 'green' : 'slate')}
            ${pill('FX 보유중: ' + (live.fx_open?.length || 0) + '건', (live.fx_open?.length || 0) > 0 ? 'purple' : 'slate')}
          </div>
        </div>

        <div style="display:grid;grid-template-columns:1.05fr 1.15fr;gap:14px">
          <!-- 좌측: 국채 3B 실시간 보드 (UXY 단독 체결 + 5종 신호 참조) -->
          <div style="border:1px solid var(--border);border-radius:10px;padding:12px">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;gap:6px;flex-wrap:wrap">
              <b style="font-size:13.5px">국채 3B 실시간 시그널 (6종 일치 참조 → TY 단독 체결)</b>
              ${pill(br.regime || '중립 관망', (br.long_cnt >= 5 || br.short_cnt >= 5) ? 'green' : 'slate')}
            </div>
            <div style="overflow-x:auto">
              <table class="table compact">
                <thead>
                  <tr>
                    <th>종목 (월물)</th>
                    <th class="number">3/15D</th>
                    <th class="number">CTA단기</th>
                    <th>역할 / 상태</th>
                    <th class="number">오늘 목표</th>
                    <th class="number">진입 시 기준 (DV01)</th>
                  </tr>
                </thead>
                <tbody>
                  ${(live.bond_rows || []).map((r) => {
                    const sz = r.sizing?.[activeTier] || {};
                    const isExec = Boolean(r.is_exec);
                    const tone = !isExec ? 'slate' : (r.sig_3b > 0 ? 'green' : r.sig_3b < 0 ? 'red' : 'blue');
                    return `<tr style="${isExec ? 'background:rgba(59,130,246,0.08);font-weight:700' : 'opacity:0.78'}">
                      <td>${isExec ? '★ ' : ''}<b>${esc(r.cid)}</b> <span class="muted" style="font-size:10.5px">(${esc(r.ticker)})</span></td>
                      <td class="number ${clsPnl(r.ewma_3_15 * 100)}"><b>${signed(r.ewma_3_15, 2)}</b></td>
                      <td class="number ${clsPnl(r.cta_7_14_21 * 100)}">${signed(r.cta_7_14_21, 2)}</td>
                      <td>${pill(r.status, tone)}</td>
                      <td class="number ${isExec ? clsPnl(sz.live_ct) : 'muted'}" style="font-weight:800">${!isExec ? '—' : (sz.live_ct === 0 ? '0 ct' : (sz.live_ct > 0 ? '+' : '−') + Math.abs(sz.live_ct) + ' ct')}</td>
                      <td class="number muted" style="font-size:11px">${!isExec ? '주문 안 함' : `<b>${sz.ref_ct} ct</b> (${fmtUsd(sz.ref_dv01, false)}/bp)`}</td>
                    </tr>`;
                  }).join('')}
                </tbody>
              </table>
            </div>
            <div class="muted" style="margin-top:8px;font-size:11px;line-height:1.45">
              • <b>체결 규칙:</b> 6종목 중 <code>3/15D</code>가 <b>5종목 이상</b> 같은 방향일 때 <b><code>TY</code> 1종목만 체결</b>합니다 (평균신호 <b>${tier.bond_ct_avg ?? '—'}ct · ${fmtUsd(tier.bond_dv01_avg, false)}/bp</b>, 최대 ${tier.bond_ct_full ?? '—'}ct · ${fmtUsd(tier.bond_dv01_full, false)}/bp).
            </div>
          </div>

          <!-- 우측: FX 1E-5 실시간 보드 -->
          <div style="border:1px solid var(--border);border-radius:10px;padding:12px">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;gap:6px;flex-wrap:wrap">
              <b style="font-size:13.5px">FX 1E-5 G10 7통화 3-게이트 현황</b>
              <span class="muted" style="font-size:11px">①|z_dy|≥1.25 · ②미반영 · ③캐리≥+0.5%</span>
            </div>
            ${(live.fx_open || []).length > 0 ? `
              <div style="padding:8px 10px;border-radius:8px;background:rgba(139,92,246,0.08);border:1px solid rgba(139,92,246,0.3);margin-bottom:8px;font-size:11.5px">
                <b>현재 보유 포지션 (${live.fx_open.length}건):</b>
                ${live.fx_open.map((o) => {
                  const sz = o.sizing?.[activeTier] || {};
                  return `<div style="margin-top:3px">• <b>${esc(o.ccy)} ${esc(o.dir)}</b> (${esc(o.ed)} · ${o.hd}일차, 잔여 ${o.rem_days}일) · 규모 ${fmtM(sz.notional)} · 평가 ${fmtUsd(sz.upnl)} · 트레일 잔여 ${o.rem_stop_pct}%</div>`;
                }).join('')}
              </div>
            ` : ''}
            <div style="overflow-x:auto">
              <table class="table compact">
                <thead>
                  <tr>
                    <th>통화 (방향)</th>
                    <th class="number">5D 2Y</th>
                    <th class="number">z_dy / z_fx</th>
                    <th class="number">3M 캐리</th>
                    <th class="number">①②③</th>
                    <th>상태</th>
                    <th class="number">진입 규모</th>
                  </tr>
                </thead>
                <tbody>
                  ${(live.fx_rows || []).map((r) => {
                    const sz = r.sizing?.[activeTier] || {};
                    const tone = r.status.includes('진입') || r.status === '보유중' ? 'purple' : r.status === '관찰' ? 'amber' : 'slate';
                    return `<tr>
                      <td><b>${esc(r.ccy)}</b> <span class="muted" style="font-size:10.5px">${r.dir_cand}</span></td>
                      <td class="number muted" style="font-size:11px">${signed(r.d_y2_5d_bp, 1)}bp</td>
                      <td class="number" style="font-size:11px"><b>${signed(r.z_dy, 2)}</b> / <span class="muted">${signed(r.z_fx, 2)}</span></td>
                      <td class="number ${r.carry_dir_pct >= 0.5 ? 'green' : 'muted'}" style="font-size:11px"><b>${signed(r.carry_dir_pct, 2)}%</b></td>
                      <td class="number" style="letter-spacing:1px">${gateDot(r.g1_rate)}${gateDot(r.g2_catchup)}${gateDot(r.g3_carry)}</td>
                      <td>${pill(r.status, tone)}</td>
                      <td class="number" style="font-size:11px"><b>${fmtM(sz.notional)}</b></td>
                    </tr>`;
                  }).join('')}
                </tbody>
              </table>
            </div>
            <div class="muted" style="margin-top:8px;font-size:11px;line-height:1.45">
              • <b>손절폭:</b> 진입 시 건당 <code>2.5 ATR</code> 트레일링 손절 약 <b>${fmtK(tier.fx_stop_25atr_usd)}</b> · 최대 10영업일 보유.
            </div>
          </div>
        </div>
      </section>

      <!-- 5. 2026년 최근 엑스큐션(체결·청산) 현황 -->
      <section class="panel" style="margin-bottom:16px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px">
          <div>
            <h3 style="margin:0 0 2px;font-size:14.5px">2026년 모델 엑스큐션(체결·청산) 이력 (${esc(tier.label)} 환산)</h3>
            <span class="muted" style="font-size:11.5px">
              FX 1E-5: <b>${fxTrades.length}건</b> (승률 ${fxWins26}/${fxTrades.length} = ${fxTrades.length ? Math.round((fxWins26 / fxTrades.length) * 100) : 0}%) ·
              국채 3B: <b>${bondSess.length}개 추세 구간</b> (승률 ${bondWins26}/${bondSess.length} = ${bondSess.length ? Math.round((bondWins26 / bondSess.length) * 100) : 0}%)
            </span>
          </div>
          <div class="segmented">
            <button data-st-exec="FX" class="${execTab === 'FX' ? 'on' : ''}">FX 1E-5 거래 (${fxTrades.length}건)</button>
            <button data-st-exec="BOND" class="${execTab === 'BOND' ? 'on' : ''}">국채 3B · TY 구간 (${bondSess.length}건)</button>
          </div>
        </div>

        ${execTab === 'FX' ? `
          <div style="overflow-x:auto;max-height:360px;overflow-y:auto">
            <table class="table compact">
              <thead>
                <tr>
                  <th>진입일 → 청산일</th>
                  <th>통화 / 방향</th>
                  <th class="number">보유일</th>
                  <th class="number">진입 z_dy / z_fx</th>
                  <th class="number">3M 캐리</th>
                  <th class="number">명목규모</th>
                  <th>청산 사유</th>
                  <th class="number">실손익 (USD)</th>
                </tr>
              </thead>
              <tbody>
                ${fxTrades.map((t) => {
                  const pScaled = Math.round(t.pnl_200 * tierRatio);
                  const nScaled = Math.round(t.notional_200 * tierRatio);
                  return `<tr>
                    <td style="font-size:11.5px">${esc(t.ed)} → <b>${esc(t.xd)}</b></td>
                    <td><b>${esc(t.ccy)}</b> ${pill(t.dir, t.dir === 'LONG' ? 'green' : 'red')}</td>
                    <td class="number muted">${t.hd}d</td>
                    <td class="number" style="font-size:11.5px">${signed(t.z_dy, 2)} / <span class="muted">${signed(t.z_fx, 2)}</span></td>
                    <td class="number green" style="font-size:11.5px">${signed(t.cy, 2)}%</td>
                    <td class="number" style="font-size:11.5px">${fmtM(nScaled)}</td>
                    <td>${pill(t.why === 'TRAIL' ? '2.5 ATR 트레일' : '10일 타임스톱', t.why === 'TRAIL' ? 'amber' : 'blue')}</td>
                    <td class="number ${clsPnl(pScaled)}"><b>${fmtUsd(pScaled)}</b></td>
                  </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>
        ` : `
          <div style="overflow-x:auto;max-height:360px;overflow-y:auto">
            <table class="table compact">
              <thead>
                <tr>
                  <th>구간 (시작 → 종료)</th>
                  <th>방향</th>
                  <th class="number">보유 영업일</th>
                  <th>체결 종목 (글로벌 일치)</th>
                  <th class="number">구간 손익 (USD)</th>
                </tr>
              </thead>
              <tbody>
                ${bondSess.map((s) => {
                  const pScaled = Math.round(s.pnl_200 * tierRatio);
                  return `<tr>
                    <td style="font-size:11.5px">${esc(s.start)} → <b>${esc(s.end)}</b></td>
                    <td>${pill(s.dir, s.dir === 'LONG' ? 'green' : 'red')}</td>
                    <td class="number muted">${s.days}일</td>
                    <td style="font-size:11.5px">${esc((s.cids || []).join(' · '))}</td>
                    <td class="number ${clsPnl(pScaled)}"><b>${fmtUsd(pScaled)}</b></td>
                  </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>
        `}
      </section>

      <!-- 6. 누적 수익 곡선 (단기 북 vs 메인 M70 vs 결합) -->
      <section class="panel" style="margin-bottom:16px">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:8px">
          <h3 style="margin:0;font-size:14.5px">누적 수익 곡선 — 단기 북 단독 vs 메인 M70 vs 메인+단기 결합</h3>
          <div class="segmented">
            <button data-st-range="Y26" class="${chartRange === 'Y26' ? 'on' : ''}">26년 전체</button>
            <button data-st-range="OOS" class="${chartRange === 'OOS' ? 'on' : ''}">OOS 11년 (2016~)</button>
            <button data-st-range="Y5" class="${chartRange === 'Y5' ? 'on' : ''}">최근 5년 (2022~)</button>
          </div>
        </div>
        ${renderEquitySvg(data, chartRange, tierRatio)}
      </section>

      <!-- 7. 최근 5년 (2022~2026) 메인 + 단기 결합 월별 손익 분해 히트맵 -->
      <section class="panel">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;flex-wrap:wrap;gap:8px">
          <div>
            <h3 style="margin:0 0 2px;font-size:14.5px">최근 5년 (2022~2026) 메인 + 단기 전술 북 월별 손익 분해 ($K · 일간 시가평가 MTM)</h3>
            <span class="muted" style="font-size:11.5px">월말 미청산 시가평가 손익 포함 · 메인 북 <code>$0.8M/yr</code> + 단기 북 <code>$${Math.round(200 * tierRatio)}k/yr</code> · <code>—</code>는 해당 월 관망</span>
          </div>
          <div class="segmented">
            <button data-st-mview="FULL4" class="${monthlyView === 'FULL4' ? 'on' : ''}">4슬리브 전체 분해</button>
            <button data-st-mview="BOOKS" class="${monthlyView === 'BOOKS' ? 'on' : ''}">메인 vs 단기 북</button>
            <button data-st-mview="ST_ONLY" class="${monthlyView === 'ST_ONLY' ? 'on' : ''}">단기 북 단독</button>
          </div>
        </div>
        ${render5yCombinedHeatmap(data, tierRatio, monthlyView)}
      </section>
    `;

    target.querySelectorAll('[data-st-tier]').forEach((b) => {
      b.onclick = () => {
        activeTier = b.dataset.stTier;
        renderMomentumShortTerm(target);
      };
    });
    target.querySelectorAll('[data-st-range]').forEach((b) => {
      b.onclick = () => {
        chartRange = b.dataset.stRange;
        renderMomentumShortTerm(target);
      };
    });
    target.querySelectorAll('[data-st-exec]').forEach((b) => {
      b.onclick = () => {
        execTab = b.dataset.stExec;
        renderMomentumShortTerm(target);
      };
    });
    target.querySelectorAll('[data-st-mview]').forEach((b) => {
      b.onclick = () => {
        monthlyView = b.dataset.stMview;
        renderMomentumShortTerm(target);
      };
    });
    const csvBtn = target.querySelector('#st-csv-btn');
    if (csvBtn) {
      csvBtn.onclick = () => {
        const hdr = ['YM', 'Main_Rates_A2', 'Main_FX4', 'Main_M70_Total', 'ST_Bond_3B', 'ST_FX_1E5', 'ST_Total', 'Combined_Total'];
        const rows = (data.monthly_5y || []).map((r) => [
          r.ym,
          r.main_e1,
          r.main_e2,
          r.main_tot,
          Math.round(r.st_bond * tierRatio),
          Math.round(r.st_fx * tierRatio),
          Math.round(r.st_tot * tierRatio),
          Math.round(r.main_tot + r.st_tot * tierRatio),
        ]);
        downloadCsv(`short-term-combined-5y-${activeTier}-${data.as_of}.csv`, [hdr, ...rows]);
      };
    }
  } catch (err) {
    target.innerHTML = `<div class="panel" style="padding:24px;color:#dc2626"><b>로드 실패:</b> ${esc(err?.message || err)}</div>`;
  }
}

function fxLiveMaxNotional(fxRows, tierKey) {
  if (!fxRows || !fxRows.length) return 0;
  return Math.max(...fxRows.map((r) => Number(r.sizing?.[tierKey]?.notional || 0)));
}
