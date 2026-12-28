import { getChartTheme } from './chart-utils.js?v=16';

let reportData = null;
let activeModel = 'M70'; // 'M70' | 'M65' | 'M70H30'
let chartRange = 'Y26';  // 'Y26' | 'OOS' | 'Y5'
let annualMode = 'ALL';  // 'ALL' | 'OOS' | '5Y'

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

function render5yMonthlyTable(data, modelKey) {
  const mField = modelKey === 'M65' ? 'm_65' : modelKey === 'M70H30' ? 'm_70_30' : 'm_70';
  const rows = (data.monthly_series || []).filter((r) => r.ym >= '2022-01');
  const byYr = {};
  for (const r of rows) {
    const y = r.ym.slice(0, 4);
    const m = Number(r.ym.slice(5, 7));
    (byYr[y] ||= {})[m] = r;
  }
  const years = Object.keys(byYr).sort();
  const months = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

  const cellHtml = (v) => {
    if (v == null) return '<td class="number muted">—</td>';
    const k = v / 1e3;
    const bg =
      v > 80000 ? 'rgba(16,185,129,0.22)' :
      v > 0 ? 'rgba(16,185,129,0.10)' :
      v < -60000 ? 'rgba(239,68,68,0.20)' :
      v < 0 ? 'rgba(239,68,68,0.09)' : 'transparent';
    const col = v > 0 ? '#059669' : v < 0 ? '#dc2626' : 'var(--muted)';
    return `<td class="number" style="background:${bg};color:${col};font-weight:700;font-size:11.5px">${k >= 0 ? '+' : '−'}${Math.abs(Math.round(k))}</td>`;
  };

  let body = '';
  for (const y of years) {
    const ymMap = byYr[y];
    const valsNew = months.map((m) => (ymMap[m] ? ymMap[m][mField] : null));
    const valsBase = months.map((m) => (ymMap[m] ? ymMap[m].m_base : null));
    const cnt = valsNew.filter((v) => v != null).length;
    const wNew = valsNew.filter((v) => v != null && v > 0).length;
    const wBase = valsBase.filter((v) => v != null && v > 0).length;
    const sumNew = valsNew.reduce((s, v) => s + (v || 0), 0);
    const sumBase = valsBase.reduce((s, v) => s + (v || 0), 0);

    body += `<tr>
      <td><b>${y}</b> <span class="muted" style="font-size:11px">개선안</span></td>
      <td class="number"><b>${wNew}/${cnt}</b> <span class="muted" style="font-size:10.5px">(${Math.round((wNew / cnt) * 100)}%)</span></td>
      ${valsNew.map(cellHtml).join('')}
      <td class="number ${clsPnl(sumNew)}"><b>${fmtK(sumNew)}</b></td>
    </tr>
    <tr style="opacity:0.78">
      <td class="muted" style="padding-left:14px;font-size:11.5px">↳ Baseline 50:50</td>
      <td class="number muted" style="font-size:11px">${wBase}/${cnt} (${Math.round((wBase / cnt) * 100)}%)</td>
      ${valsBase.map((v) => `<td class="number ${clsPnl(v)}" style="font-size:11px">${v == null ? '—' : (v >= 0 ? '+' : '−') + Math.abs(Math.round(v / 1e3))}</td>`).join('')}
      <td class="number ${clsPnl(sumBase)}" style="font-size:11.5px">${fmtK(sumBase)}</td>
    </tr>`;
  }

  return `<div style="overflow-x:auto">
    <table class="table compact">
      <thead>
        <tr>
          <th>연도 / 모델</th>
          <th class="number">월간 승률</th>
          ${months.map((m) => `<th class="number">${m}월</th>`).join('')}
          <th class="number">연간 합계</th>
        </tr>
      </thead>
      <tbody>${body}</tbody>
    </table>
  </div>`;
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
            <h2 style="margin:4px 0 6px;font-size:19px">2계층 멀티에셋 탄력배분 연구 — 주식·채권 상관(SB60) × FX4 내부 개선</h2>
            <p class="muted" style="margin:0;font-size:12.5px;line-height:1.55">
              <b>중복 조정 0% 직교 분리:</b>
              <b>Layer 1</b>(상위 포트폴리오)은 <code>주식–채권 60D 상관(SB60)</code> 단일 지표로 <b>월 1회 · ±5%p 버퍼(연 ${sel.rebal_yr}회)</b>로 E1:E2 비중만 탄력 조정하고,
              <b>Layer 2</b>(엔진 ② FX4 내부)는 거시 지표 없이 <b>하드캡 완화 + FX 10통화 PC1 집중도</b>만 개선했습니다.
              <span style="margin-left:6px">${pill('기준일 ' + esc(data.as_of), 'teal')} ${pill('Vol $0.8M/yr · 비용 차감 순성과', 'slate')}</span>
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
              <div class="muted" style="font-size:10.5px">주식–채권 60D 상관</div>
              <div style="font-size:16px;font-weight:800;color:${lm.sb60 < -0.2 ? '#2563eb' : '#d97706'}">${signed(lm.sb60, 3)}</div>
            </div>
            <div style="padding:8px 10px;border-radius:8px;background:var(--panel-2,rgba(148,163,184,0.08))">
              <div class="muted" style="font-size:10.5px">자산간 평균 |상관|</div>
              <div style="font-size:16px;font-weight:800">${fmt(lm.xa_abs60, 3)}</div>
            </div>
            <div style="padding:8px 10px;border-radius:8px;background:var(--panel-2,rgba(148,163,184,0.08))">
              <div class="muted" style="font-size:10.5px">FX 10통화 PC1</div>
              <div style="font-size:16px;font-weight:800">${fmt(lm.fx_pc1_60, 3)}</div>
            </div>
            <div style="padding:8px 10px;border-radius:8px;background:var(--panel-2,rgba(148,163,184,0.08))">
              <div class="muted" style="font-size:10.5px">MOVE 10D 변화</div>
              <div style="font-size:16px;font-weight:800">${signed(lm.move_10d_pct, 1)}%</div>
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
            <b>⚠️ 반드시 확인할 트레이드오프 (정직한 리스크 점검):</b><br/>
            1) <b>2021년 급전환기 MDD 소폭 확대:</b> 2021년 인플레 초입에 60D 상관이 한 박자 늦어 26Y MDD가 <b>$876k → $966~977k</b>로 소폭 증가 (단, 최근 5Y MDD는 <b>$356k → $254k</b>로 −29% 축소, 최장 드로다운 기간도 51.5m → 36.7m로 대폭 단축).<br/>
            2) <b>1일 최대 손실(Worst 1D):</b> 한쪽 비중이 70%일 때 돌발 쇼크 시 <b>−$95k → −$110~116k</b> 가능 (<code>65:35</code> 보수형 선택 시 완화).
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

      <!-- 7. 최근 5년 월별 손익표 -->
      <section class="panel" style="margin-bottom:16px">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;flex-wrap:wrap;gap:8px">
          <h3 style="margin:0;font-size:14.5px">최근 5년 (2022~2026) 월별 손익 히트맵 ($K · Vol $0.8M/yr)</h3>
          <span class="muted" style="font-size:12px">선택 모델: <b>${esc(sel.label)}</b> · 5Y 월간 승률 <b class="green">${sel.s5Y.pos_m}/${sel.s5Y.tot_m} (${fmt(sel.s5Y.win_m_pct, 1)}%)</b></span>
        </div>
        ${render5yMonthlyTable(data, activeModel)}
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
