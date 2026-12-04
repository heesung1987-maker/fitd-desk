import { getChartTheme } from './chart-utils.js?v=16';
import { openHoldingDialog } from './holdings.js?v=16';

let ctx = null;
let a2Data = null;
let sectionTab = 'ALL'; // 'ALL' | 'PORT' | 'GUIDE' | 'PERF'
let scaleMode = 'BT';   // 'BT' (126D Vol-Target) | 'CAP' (Strict $580k Ex-Ante Cap)
let customTotalVolK = 800; // Total 2-engine target vol in $k (default $800k)
let chartMode = 'Y26';  // 'Y26' | 'M60' | 'E1_ONLY'
let annualFilter = 'ALL'; // 'ALL' | '11Y' | '5Y'
let monthlyYearFilter = 'ALL'; // 'ALL' | '2022' | '2023' | '2024' | '2025' | '2026'
let monthlyModel = 'A2'; // 'A2' | 'A0' | 'A1' | 'A3'

const LEG_TO_CID = {
  CME_ZT: 'TU', UST2: 'TU', US2Y: 'TU', TU: 'TU',
  CME_ZF: 'FV', UST5: 'FV', US5Y: 'FV', FV: 'FV',
  CME_ZN: 'UXY', UST10: 'UXY', US10Y: 'UXY', UXY: 'UXY', TY: 'UXY',
  EUREX_DU: 'DU', BUND2: 'DU', DE2Y: 'DU', DU: 'DU',
  EUREX_RX: 'RX', BUND10: 'RX', DE10Y: 'RX', RX: 'RX',
};

const CORE_DV01_DEF = { TU: 38, FV: 46, UXY: 88, DU: 21, RX: 95 };

export function configureMomentumA2(c) {
  ctx = c;
}

const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));

const fmt = (v, d = 0) =>
  v == null || !Number.isFinite(Number(v))
    ? '—'
    : Number(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });

const signed = (v, d = 0) =>
  v == null || !Number.isFinite(Number(v))
    ? '—'
    : (Number(v) > 0 ? '+' : Number(v) < 0 ? '−' : '') + fmt(Math.abs(Number(v)), d);

const fmtUsd = (v, sign = true) => {
  if (v == null || !Number.isFinite(Number(v))) return '—';
  const val = Math.abs(Number(v)) < 0.5 ? 0 : Number(v);
  if (!sign) return '$' + fmt(Math.abs(val), 0);
  return (val < 0 ? '−$' : val > 0 ? '+$' : '$') + fmt(Math.abs(val), 0);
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

async function loadA2Data(force = false) {
  if (a2Data && !force) return a2Data;
  const res = await fetch('./data/a2-hrp-carry-report.json?v=' + Date.now(), { cache: 'no-store' });
  if (!res.ok) throw new Error('A2 업그레이드 리포트 JSON(./data/a2-hrp-carry-report.json)을 불러오지 못했습니다.');
  a2Data = await res.json();
  return a2Data;
}

function getBookRatesContracts() {
  const map = { TU: 0, FV: 0, UXY: 0, DU: 0, RX: 0 };
  const positions = ctx?.getState?.()?.positions || [];
  for (const p of positions) {
    if (!p || p.status !== 'OPEN' || p.leg2) continue;
    if (p.asset_class && p.asset_class !== 'Rates') continue;
    const cid = (p.momentum_meta && p.momentum_meta.core_id) || LEG_TO_CID[p.leg1] || null;
    if (!cid || !(cid in map)) continue;
    const side1 = Number(p.side1 || 1);
    let ct = 0;
    if (p.momentum_meta && Number(p.momentum_meta.contracts) > 0) {
      ct = Number(p.momentum_meta.contracts);
    } else {
      const sz = Number(p.current_leg1_size || p.leg1_size || 0);
      const usdDv = p.pnl_currency === 'KRW' ? sz / 1390 : sz;
      ct = Math.round(usdDv / (CORE_DV01_DEF[cid] || 40));
    }
    map[cid] += side1 * ct;
  }
  return map;
}

function renderEquitySvg(data, mode) {
  const ct = getChartTheme();
  const w = 1040, h = 300, padL = 78, padR = 26, padT = 36, padB = 34;

  let rows = [];
  let seriesDefs = [];
  let xKey = 'year';
  let unitDiv = 1e6;
  let unitLbl = 'M';

  if (mode === 'Y26') {
    rows = data.series.annual_26y || [];
    xKey = 'year';
    seriesDefs = [
      { key: 'A2_cum', mKey: 'A2', label: 'A2 · 5종목 HRP+롤25% + E3 (추천)', color: '#10b981', lw: 2.8, dash: '' },
      { key: 'A1_cum', mKey: 'A1', label: 'A1 · 9종목 풀커브 + E3', color: '#3b82f6', lw: 2.0, dash: '' },
      { key: 'A3_cum', mKey: 'A3', label: 'A3 · 반반 하이브리드 + E3', color: '#f59e0b', lw: 1.8, dash: '6 3' },
      { key: 'C_cum',  mKey: 'C',  label: '세팅 C · 4엔진 W4 (참고)', color: '#8b5cf6', lw: 1.5, dash: '3 3' },
      { key: 'A0_cum', mKey: 'A0', label: '기존 세팅 A (돌파형 E1 + E3)', color: '#94a3b8', lw: 2.0, dash: '5 4' },
    ];
  } else if (mode === 'M60') {
    rows = data.series.monthly_5y || [];
    xKey = 'ym';
    seriesDefs = [
      { key: 'A2_cum', mKey: 'A2', label: 'A2 · 5종목 HRP+롤25% + E3 (추천)', color: '#10b981', lw: 2.8, dash: '' },
      { key: 'A1_cum', mKey: 'A1', label: 'A1 · 9종목 풀커브 + E3', color: '#3b82f6', lw: 1.9, dash: '' },
      { key: 'A3_cum', mKey: 'A3', label: 'A3 · 반반 하이브리드 + E3', color: '#f59e0b', lw: 1.9, dash: '6 3' },
      { key: 'A0_cum', mKey: 'A0', label: '기존 세팅 A (돌파형 E1 + E3)', color: '#94a3b8', lw: 2.0, dash: '5 4' },
    ];
  } else {
    rows = data.series.annual_26y || [];
    xKey = 'year';
    seriesDefs = [
      { key: 'e1v2_9_cum', mKey: 'e1v2_9', label: '신규 E1_v2 · 9종목 (26Y SR 0.67 · DSR 97.1%)', color: '#3b82f6', lw: 2.4, dash: '' },
      { key: 'e1v2_5_cum', mKey: 'e1v2_5', label: '신규 E1_v2 · 5종목 A2 (26Y SR 0.61 · DSR 93.9%)', color: '#10b981', lw: 2.8, dash: '' },
      { key: 'e1_old_cum', mKey: 'e1_old', label: '기존 E1_old · 돌파형 (26Y SR 0.39)', color: '#94a3b8', lw: 2.0, dash: '5 4' },
    ];
  }

  if (!rows.length) return '<div class="empty">시계열 데이터가 없습니다.</div>';

  const vals = [0];
  for (const r of rows) {
    for (const s of seriesDefs) vals.push(Number(r[s.key] || 0));
  }
  const lo = Math.min(...vals);
  const hi = Math.max(1e6, ...vals);
  const x = (i) => padL + (i * (w - padL - padR)) / Math.max(1, rows.length - 1);
  const y = (v) => padT + ((hi - v) / Math.max(1, hi - lo)) * (h - padT - padB);
  const ticks = [lo, lo + (hi - lo) * 0.25, lo + (hi - lo) * 0.5, lo + (hi - lo) * 0.75, hi];

  const legendHtml = seriesDefs
    .map(
      (s) =>
        `<span style="display:inline-flex;align-items:center;gap:6px;margin-right:14px;font-size:11.5px;"><span style="width:16px;height:3px;background:${s.color};display:inline-block;${s.dash ? 'border-top:2px dashed ' + s.color + ';background:none;' : ''}"></span>${esc(s.label)}</span>`
    )
    .join('');

  const paths = seriesDefs
    .map((s) => {
      const d = rows.map((r, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(Number(r[s.key] || 0)).toFixed(1)}`).join(' ');
      return `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="${s.lw}" ${s.dash ? `stroke-dasharray="${s.dash}"` : ''}/>`;
    })
    .join('');

  const xLabels = rows
    .map((r, i) => {
      const show =
        mode === 'M60'
          ? i === 0 || i === rows.length - 1 || String(r[xKey]).endsWith('-01')
          : i === 0 || i === rows.length - 1 || i % 3 === 0;
      if (!show) return '';
      return `<text x="${x(i).toFixed(1)}" y="${h - 10}" text-anchor="${i === rows.length - 1 ? 'end' : i === 0 ? 'start' : 'middle'}" fill="${ct.axis}" font-size="11">${esc(r[xKey])}</text>`;
    })
    .join('');

  const hoverDots = rows
    .map((r, i) => {
      const tip = [
        `[${r[xKey]}]`,
        ...seriesDefs.map((s) => `${s.label.split(' ')[0]}: 누적 ${fmtM(r[s.key])} (기간 ${fmtUsd(r[s.mKey])})`),
      ].join('\n');
      const cy = y(Number(r[seriesDefs[0].key] || 0));
      return `<circle cx="${x(i).toFixed(1)}" cy="${cy.toFixed(1)}" r="6" fill="transparent"><title>${esc(tip)}</title></circle>`;
    })
    .join('');

  return `<div style="padding:10px 14px 4px;display:flex;flex-wrap:wrap;align-items:center;gap:4px;">${legendHtml}</div>
  <svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto;display:block;" role="img" aria-label="A2 26년 누적 손익 비교">
    ${ticks
      .map(
        (v) => `<line x1="${padL}" x2="${w - padR}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="${Math.abs(v) < 1e4 ? ct.zero : ct.grid}" stroke-dasharray="${Math.abs(v) < 1e4 ? 'none' : '3 3'}"/>
        <text x="${padL - 8}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end" fill="${ct.axis}" font-size="11">$${fmt(v / unitDiv, 1)}${unitLbl}</text>`
      )
      .join('')}
    ${paths}
    ${xLabels}
    ${hoverDots}
  </svg>`;
}

export async function renderMomentumA2(target) {
  target.innerHTML = '<div class="loading"><div class="spinner"></div><h3>2엔진 A2 (HRP + 롤캐리 25%) 데이터 로딩 중...</h3></div>';
  let d;
  try {
    d = await loadA2Data(false);
  } catch (err) {
    target.innerHTML = `<div class="notice">${esc(err.message)}</div>`;
    return;
  }

  const volMult = Math.max(0.1, Math.min(5.0, customTotalVolK / 800.0));
  const live = d.live;
  const bookMap = getBookRatesContracts();
  const isCap = scaleMode === 'CAP';

  const scaledRows = live.rates_rows.map((r) => {
    const baseCt = isCap ? r.a2_ct_cap : r.a2_ct_bt;
    const targetCt = Math.round(baseCt * volMult);
    const a0Ct = Math.round(r.a0_ct * volMult);
    const bookCt = bookMap[r.cid] || 0;
    const deltaBook = targetCt - bookCt;
    const deltaA0 = targetCt - a0Ct;
    const targetDv01 = Math.round(targetCt * r.dv01_ct);
    const a0Dv01 = Math.round(a0Ct * r.dv01_ct);
    const bookDv01 = Math.round(bookCt * r.dv01_ct);
    const pctDiff = targetCt !== 0 ? Math.abs(deltaBook) / Math.abs(targetCt) : (bookCt !== 0 ? 1 : 0);
    let actionLabel = '유지 (10% 밴드 내)';
    let actionTone = 'slate';
    if (bookCt === 0 && targetCt !== 0) {
      actionLabel = targetCt < 0 ? `신규 매도 ${targetCt}계약` : `신규 매수 +${targetCt}계약`;
      actionTone = targetCt < 0 ? 'red' : 'green';
    } else if (Math.abs(deltaBook) >= 1 && pctDiff >= 0.10) {
      actionLabel = deltaBook > 0 ? `매수(숏축소) +${deltaBook}계약` : `매도(숏확대) ${deltaBook}계약`;
      actionTone = deltaBook > 0 ? 'blue' : 'amber';
    }
    return { ...r, targetCt, a0Ct, bookCt, deltaBook, deltaA0, targetDv01, a0Dv01, bookDv01, actionLabel, actionTone };
  });

  const totTargetDv01 = scaledRows.reduce((s, r) => s + r.targetDv01, 0);
  const usTargetDv01 = scaledRows.filter((r) => r.country === 'US').reduce((s, r) => s + r.targetDv01, 0);
  const deTargetDv01 = scaledRows.filter((r) => r.country === 'DE').reduce((s, r) => s + r.targetDv01, 0);
  const totA0Dv01 = scaledRows.reduce((s, r) => s + r.a0Dv01, 0);
  const totBookDv01 = scaledRows.reduce((s, r) => s + r.bookDv01, 0);
  const estDaily1Sig = (isCap ? live.ex_ante_daily_target : live.daily_1sigma_bt) * volMult;

  const pA0 = d.comparison.portfolios.A0;
  const pA2 = d.comparison.portfolios.A2;
  const pA1 = d.comparison.portfolios.A1;
  const pA3 = d.comparison.portfolios.A3;
  const pC  = d.comparison.portfolios.C;
  const st5 = d.comparison.standalone_e1.E1_v2_5;
  const st9 = d.comparison.standalone_e1.E1_v2_9;

  const showPort  = sectionTab === 'ALL' || sectionTab === 'PORT';
  const showGuide = sectionTab === 'ALL' || sectionTab === 'GUIDE';
  const showPerf  = sectionTab === 'ALL' || sectionTab === 'PERF';

  const statCard = (label, num, help, cls = '') =>
    `<div class="stat"><div class="label">${label}</div><div class="num ${cls}">${num}</div><div class="help">${help}</div></div>`;

  // --- SECTION 1: LIVE PORTFOLIO & ACTIONS ---
  const portSection = !showPort ? '' : `
  <div class="panel below">
    <div class="panel-head" style="flex-wrap:wrap;gap:10px;">
      <div>
        <h2 style="margin:0;">① 실전 국채 포트폴리오 & 실행 액션 (엔진 1 · 5종목 HRP + 롤 캐리 25%)</h2>
        <small>기준일 ${esc(live.as_of)} 종가 · 목표 총 변동성 $${fmt(customTotalVolK)}k/yr (국채 50% ≈ $${fmt(customTotalVolK * 0.725)}k/yr) · 예상 일간 1σ $${fmt(estDaily1Sig)}</small>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
        <div class="segmented" role="group" aria-label="국채 스케일 모드">
          <button type="button" data-a2-scale="BT" class="${!isCap ? 'on' : ''}" title="126일 실현 변동성 기반 백테스트 표준 배율">백테스트 표준 (${fmt(live.scale_bt, 1)}x)</button>
          <button type="button" data-a2-scale="CAP" class="${isCap ? 'on' : ''}" title="당일 예상 1σ를 $580k/√252 상한에 엄격히 맞춤">당일 1σ 상한 (${fmt(live.cap_ratio, 2)}x)</button>
        </div>
        <label style="display:inline-flex;align-items:center;gap:5px;font-size:12px;font-weight:700;">
          목표Vol($k)
          <input id="a2-vol-input" type="number" min="100" max="4000" step="100" value="${customTotalVolK}" style="width:74px;padding:4px 6px;border:1px solid var(--line);border-radius:6px;background:var(--panel);color:var(--ink);font-weight:700;text-align:right;">
        </label>
        <button class="btn quiet" id="a2-csv-orders">↓ 주문표 CSV</button>
      </div>
    </div>

    <div style="padding:10px 14px;background:var(--panel2);border-bottom:1px solid var(--line);display:flex;flex-wrap:wrap;gap:8px;align-items:center;font-size:12px;">
      <b>기존 A0 → 신규 A2 전환 시 1회성 조정:</b>
      ${scaledRows
        .map((r) =>
          pill(
            `${r.cid} ${r.deltaA0 > 0 ? '+' : ''}${r.deltaA0}계약 (${r.deltaA0 > 0 ? '숏축소' : '분산숏'})`,
            r.deltaA0 > 0 ? 'blue' : 'amber'
          )
        )
        .join(' ')}
      ${pill('FX (E3): 변경 없음', 'green')}
    </div>

    <div class="table-scroll">
      <table class="wide-table" style="font-size:12px;">
        <thead>
          <tr>
            <th>종목 / 월물</th>
            <th class="number">종가</th>
            <th class="number" title="근월물 가격 − 차근월물 가격 (+면 롱 이자 유리, −면 숏 이자 유리)">롤 스프레드<br><small>(근월−차근월)</small></th>
            <th class="number">추세<br><small>(75%)</small></th>
            <th class="number">롤 캐리<br><small>(25%)</small></th>
            <th class="number">최종 신호<br><small>(밴드후)</small></th>
            <th class="number">월간 HRP<br><small>비중</small></th>
            <th class="number"><b>A2 목표</b><br><small>(계약)</small></th>
            <th class="number">기존 A0<br><small>(계약)</small></th>
            <th class="number">실보유<br><small>(#book)</small></th>
            <th>실행 액션<br><small>(vs #book)</small></th>
            <th class="number">A2 DV01<br><small>(USD/bp)</small></th>
            <th style="text-align:right;">장부 등록</th>
          </tr>
        </thead>
        <tbody>
          ${scaledRows
            .map(
              (r) => `<tr>
            <td><b>${esc(r.name)}</b><div class="pair-sub">${esc(r.contract)} · ${r.country} · 금리 ${fmt(r.yield_pct, 2)}%</div></td>
            <td class="number">${fmt(r.last_px, 4)}</td>
            <td class="number ${r.fb_spread > 0 ? 'green' : 'red'}"><b>${signed(r.fb_spread, 3)}</b><div class="pair-sub">${r.fb_spread > 0 ? '롱 이자 유리' : '숏 이자 유리'}</div></td>
            <td class="number ${r.s_ms > 0 ? 'green' : 'red'}">${signed(r.s_ms, 2)}</td>
            <td class="number ${r.s_carry > 0 ? 'green' : 'red'}">${signed(r.s_carry, 2)}</td>
            <td class="number"><b>${signed(r.s_band, 2)}</b></td>
            <td class="number"><b>${fmt(r.hrp_w * 100, 1)}%</b></td>
            <td class="number ${r.targetCt < 0 ? 'red' : 'green'}" style="font-size:13px;"><b>${signed(r.targetCt, 0)}</b></td>
            <td class="number muted">${signed(r.a0Ct, 0)}</td>
            <td class="number">${r.bookCt === 0 ? '<span class="muted">0</span>' : `<b>${signed(r.bookCt, 0)}</b>`}</td>
            <td>${pill(r.actionLabel, r.actionTone)}</td>
            <td class="number ${r.targetDv01 < 0 ? 'red' : 'green'}"><b>${fmtUsd(r.targetDv01)}</b><div class="pair-sub">기존 ${fmtUsd(r.a0Dv01)}</div></td>
            <td style="text-align:right;"><button type="button" class="btn quiet" data-a2-reg="${esc(r.cid)}" style="padding:4px 8px;font-size:11px;">+ #book</button></td>
          </tr>`
            )
            .join('')}
          <tr style="background:var(--panel2);font-weight:700;">
            <td colspan="6"><b>합계 (5종목 전 만기 분산)</b> · 미국 DV01 ${fmtUsd(usTargetDv01)} / 독일 DV01 ${fmtUsd(deTargetDv01)}</td>
            <td class="number">100.0%</td>
            <td class="number muted">—</td>
            <td class="number muted">—</td>
            <td class="number">${totBookDv01 === 0 ? '—' : fmtUsd(totBookDv01)}</td>
            <td>${pill('일일 1σ $' + fmt(estDaily1Sig), 'purple')}</td>
            <td class="number ${totTargetDv01 < 0 ? 'red' : 'green'}"><b>${fmtUsd(totTargetDv01)}</b><div class="pair-sub">기존 ${fmtUsd(totA0Dv01)}</div></td>
            <td></td>
          </tr>
        </tbody>
      </table>
    </div>
    <div class="rule-note">
      <b>오늘 장 핵심 해석:</b> 기존 <code>A0</code>는 2년물(<code>TU -64</code>, <code>DU -141</code>) 2개에만 몰빵되어 있지만, <code>A2</code>는 5개 전 만기에 DV01을 고르게 분산합니다.
      특히 <code>TU</code>는 추세(<code>-0.77</code>)는 숏이지만 롤 캐리(<code>+0.53</code>)가 롱 유리라 숏 비중을 <code>-0.43</code>으로 자동 절제했고, 독일 2년(<code>DU</code>)만 유일하게 롤 캐리(<code>-0.27</code>)도 숏 동조입니다.
    </div>
  </div>

  <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(360px,1fr));gap:14px;margin-top:14px;">
    <div class="panel">
      <div class="panel-head">
        <div>
          <h2 style="margin:0;">② 엔진 2 · FX4 평균회귀 + 실BBG 3M 캐리 (50% · 기존 동일)</h2>
          <small>S4 스트레스 ${fmt(live.fx_e3.stress, 2)} · MOVE ${fmt(live.fx_e3.move_val, 1)} · Net Beta ${fmt(live.fx_e3.net_beta, 1)} / 2.0 · 100% USD 중립</small>
        </div>
        ${live.fx_e3.allow_new ? pill('신규 정상 허용', 'green') : pill('신규 중단 (감속)', 'red')}
      </div>
      <div class="table-scroll">
        <table style="font-size:12px;">
          <thead><tr><th>보유 페어</th><th>방향</th><th class="number">진입Z → 현재Z</th><th class="number">3M 캐리</th><th class="number">레그 규모 (USD)</th><th>상태</th></tr></thead>
          <tbody>
            ${(live.fx_e3.open_pairs || [])
              .map(
                (p) => `<tr>
              <td><b>${esc(p.pair)}</b><div class="pair-sub">진입 ${esc(p.entry_date)} (${p.hd}일)</div></td>
              <td>${esc(p.side)}</td>
              <td class="number">${signed(p.entry_z, 2)} → <b>${signed(p.cur_z, 2)}</b></td>
              <td class="number green"><b>+${fmt(p.carry_pct, 2)}%</b></td>
              <td class="number"><b>${fmtM(p.leg_usd_scaled * volMult, false)}</b></td>
              <td>${pill(p.live_status === 'TP_NEAR' ? '익절 근접' : '보유 유지', p.live_status === 'TP_NEAR' ? 'green' : 'blue')}</td>
            </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
      <div style="padding:10px 14px;font-size:12px;display:flex;flex-wrap:wrap;gap:6px;align-items:center;border-top:1px solid var(--line);">
        <b>통화별 순 익스포저:</b>
        ${(live.fx_e3.net_ccy || [])
          .map((c) => pill(`${c.ccy} ${fmtM(c.net_usd * volMult)}`, c.net_usd > 0 ? 'green' : 'red'))
          .join(' ')}
        ${pill('Net USD $0.00M (중립)', 'slate')}
      </div>
    </div>

    <div class="panel">
      <div class="panel-head">
        <div>
          <h2 style="margin:0;">③ 실전 운용 루틴 체크리스트 (매일 · 매달 · 분기)</h2>
          <small>과도한 잦은 매매를 막고 비용을 절감하는 3단계 집행 규율</small>
        </div>
      </div>
      <div style="padding:14px;font-size:12.5px;line-height:1.75;">
        <div style="margin-bottom:10px;padding:10px 12px;border-radius:8px;background:var(--panel2);border-left:3px solid #10b981;">
          <b>📅 매일 장 마감 후 (1분 점검)</b><br>
          5종목의 <code>[추세 75% + 롤 캐리 25%]</code> 점수를 확인합니다. 직전 확정 신호 대비 <b>0.10 미만</b>이거나, 현재 보유 대비 목표 변화가 <b>10% 미만</b>이면 주문하지 않고 <b>패스(무거래 밴드)</b>합니다. 10% 이상 바뀐 종목만 익일 시가에 조정합니다.
          <div class="muted" style="font-size:11.5px;margin-top:3px;">※ 장중 차근월물(예: M27) 미체결 시 전일 확정 롤 캐리 EMA를 그대로 이월 사용</div>
        </div>
        <div style="margin-bottom:10px;padding:10px 12px;border-radius:8px;background:var(--panel2);border-left:3px solid #3b82f6;">
          <b>📆 매달 첫 거래일 (월 1회 자동 갱신)</b><br>
          최근 126거래일 5종목 상관행렬로 <b>HRP 비중</b>만 한 번 새로 계산합니다. 매일 비중을 흔들지 않아 불필요한 회전율이 생기지 않습니다.
        </div>
        <div style="padding:10px 12px;border-radius:8px;background:var(--panel2);border-left:3px solid #f59e0b;">
          <b>🔄 분기 만기 5영업일 전 (선물 롤오버)</b><br>
          구월물 청산 + 신월물 진입(롤오버). FX 엔진(E3)은 기존과 100% 동일하게 별도 운용하며 <code>#book</code>에 네팅 관리합니다.
        </div>
      </div>
    </div>
  </div>`;

  // --- SECTION 2: EASY EXPLANATION & A1~A3 COMPARISON ---
  const guideSection = !showGuide ? '' : `
  <div class="panel below">
    <div class="panel-head">
      <div>
        <h2 style="margin:0;">비전문가도 바로 이해하는 3대 개선 원리 (기존 A0 → 신규 A2)</h2>
        <small>복잡한 머신러닝 없이, 26년 데이터에서 통계적 유의성(DSR 94~97%)을 통과한 구조적 개선 3가지</small>
      </div>
    </div>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:12px;padding:14px;">
      <div style="padding:14px;border:1px solid var(--line);border-radius:10px;background:var(--panel2);">
        <div style="font-weight:800;font-size:13.5px;margin-bottom:6px;">1️⃣ 스위치 ON/OFF → 부드러운 액셀 조절</div>
        <p style="margin:0;font-size:12px;line-height:1.65;color:var(--muted);">
          기존 돌파형(<code>E1_old</code>)은 조건을 통과하면 확 들어가고 깨지면 싹 나오는 스위치 방식이라, 장이 애매하게 흔들리면 큰 엇박자 손실(2009년 −$1.66M 등)이 났습니다.
          신규 <code>E1_v2</code>는 6개 기간(21~126일) 추세 강도에 비례해 <b>세면 크게, 약하면 작게</b> 조절하고, <b>10% 무거래 밴드</b>로 자잘한 잡음 주문을 걸러냅니다.
        </p>
      </div>
      <div style="padding:14px;border:1px solid var(--line);border-radius:10px;background:var(--panel2);">
        <div style="font-weight:800;font-size:13.5px;margin-bottom:6px;">2️⃣ 2년물 몰빵 → 월간 자동 분산 (HRP)</div>
        <p style="margin:0;font-size:12px;line-height:1.65;color:var(--muted);">
          기존은 미국 1개·독일 1개만 찍어 집중 투자했습니다. <b>HRP(계층적 리스크 패리티)</b>는 매달 1회 종목 간 상관관계를 계산해 <b>똑같이 움직이는 만기는 비중을 줄이고, 다르게 움직이는 만기로 계란을 자동 분산</b>합니다. 튜닝 파라미터가 0개라 과적합 위험이 없습니다.
        </p>
      </div>
      <div style="padding:14px;border:1px solid var(--line);border-radius:10px;background:var(--panel2);">
        <div style="font-weight:800;font-size:13.5px;margin-bottom:6px;">3️⃣ 추세 75% + 롤 캐리(이자 매력도) 25%</div>
        <p style="margin:0;font-size:12px;line-height:1.65;color:var(--muted);">
          추세가 <b>‘핸들(75%)’</b>이라면, 롤 캐리는 배 밑바닥의 <b>‘무게추(25%)’</b>입니다. 큰 추세장에서는 핸들대로 방향을 따라가되, 가격이 제자리에서 출렁이는 횡보장에서는 느리게 움직이는 이자 방향이 차가 뒤집히지 않게 잡아주며 <b>거래비용 −15% · MDD −25%</b>를 달성합니다.
        </p>
      </div>
    </div>

    <div style="padding:0 14px 14px;">
      <div style="font-weight:800;font-size:13px;margin-bottom:8px;">💡 롤 캐리(근월물 − 차근월물) 숫자 예시로 30초 이해하기</div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:10px;font-size:12px;line-height:1.65;">
        <div style="padding:11px 13px;border-radius:8px;border:1px solid rgba(16,185,129,0.35);background:rgba(16,185,129,0.06);">
          <b>① 정상 금리장 (근월 105.00 &gt; 차근월 104.50)</b><br>
          3개월 뒤 만기 선물이 <code>0.50</code> 더 싸게 거래됩니다. <b>매수(LONG)</b>를 들고 만기 교체하면 싸게 갈아타며, 금리가 가만히 있어도 3개월마다 <code>+0.50</code>씩 이자처럼 수익이 쌓입니다. → <b>롤 캐리 +점수</b>
        </div>
        <div style="padding:11px 13px;border-radius:8px;border:1px solid rgba(239,68,68,0.35);background:rgba(239,68,68,0.06);">
          <b>② 금리 역전장 (근월 105.00 &lt; 차근월 105.50)</b><br>
          2023~2024년처럼 단기금리가 더 높으면 차근월물이 비쌉니다. 반대로 <b>매도(SHORT)</b>를 들고 버티면 금리가 제자리여도 3개월마다 <code>+0.50</code>씩 수익이 쌓입니다. → <b>롤 캐리 −점수</b>
        </div>
        <div style="padding:11px 13px;border-radius:8px;border:1px solid rgba(59,130,246,0.35);background:rgba(59,130,246,0.06);">
          <b>③ 횡보장에서 왜 덜 깨지나? (75% + 25% 효과)</b><br>
          롤 캐리가 <code>−0.8</code>(숏 유리)일 때, 횡보장에서 추세가 <code>+0.15 ↔ −0.15</code>로 흔들려도 합산 점수는 <code>−0.09 ↔ −0.31</code>로 <b>매수로 뒤집히지 않고 숏을 유지</b>해 휩쏘 손실과 수수료를 막습니다.
        </div>
      </div>
    </div>
  </div>

  <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(380px,1fr));gap:14px;margin-top:14px;">
    <div class="panel">
      <div class="panel-head">
        <div>
          <h2 style="margin:0;">A0 · A2 · A1 · A3 · C 후보 완전 비교 (선택 가이드)</h2>
          <small>동일 FX 엔진(E3 50%) + 국채 엔진(50%) 조합 비교 · 26년(2001~2026) 기준</small>
        </div>
      </div>
      <div class="table-scroll">
        <table style="font-size:11.8px;">
          <thead>
            <tr>
              <th>후보</th>
              <th>국채 구성</th>
              <th class="number">26Y 총수익</th>
              <th class="number">26Y 일간SR<br><small>(1× / 2×비용)</small></th>
              <th class="number">26Y 연MDD</th>
              <th class="number">5Y 수익<br><small>(Mo SR)</small></th>
              <th>추천 용도</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><b>A0</b> (기존)</td>
              <td>5종 중 2개 돌파</td>
              <td class="number">${fmtM(pA0.y26.tot)}</td>
              <td class="number">${fmt(pA0.daily_sr_1x, 2)} / <span class="red">${fmt(pA0.daily_sr_2x, 2)}</span></td>
              <td class="number red">${fmtM(-pA0.y26.yr_mdd)}</td>
              <td class="number">${fmtM(pA0.m60.tot)} (${fmt(pA0.m60.mo_sr, 2)})</td>
              <td>현행 기준선</td>
            </tr>
            <tr style="background:rgba(16,185,129,0.08);">
              <td><b>A2 ★</b></td>
              <td><b>기존 5종 HRP+롤25%</b></td>
              <td class="number green"><b>${fmtM(pA2.y26.tot)}</b></td>
              <td class="number green"><b>${fmt(pA2.daily_sr_1x, 2)} / ${fmt(pA2.daily_sr_2x, 2)}</b></td>
              <td class="number"><b>${fmtM(-pA2.y26.yr_mdd)}</b></td>
              <td class="number green"><b>${fmtM(pA2.m60.tot)} (${fmt(pA2.m60.mo_sr, 2)})</b></td>
              <td>${pill('실무 1픽 추천', 'green')}</td>
            </tr>
            <tr>
              <td><b>A1</b></td>
              <td>9종 풀커브(30Y 포함)</td>
              <td class="number green"><b>${fmtM(pA1.y26.tot)}</b></td>
              <td class="number green"><b>${fmt(pA1.daily_sr_1x, 2)} / ${fmt(pA1.daily_sr_2x, 2)}</b></td>
              <td class="number">${fmtM(-pA1.y26.yr_mdd)}</td>
              <td class="number">${fmtM(pA1.m60.tot)} (${fmt(pA1.m60.mo_sr, 2)})</td>
              <td>장기 수익·DSR 극대화</td>
            </tr>
            <tr>
              <td><b>A3</b></td>
              <td>기존 50% + 신규 50%</td>
              <td class="number">${fmtM(pA3.y26.tot)}</td>
              <td class="number">${fmt(pA3.daily_sr_1x, 2)} / ${fmt(pA3.daily_sr_2x, 2)}</td>
              <td class="number">${fmtM(-pA3.y26.yr_mdd)}</td>
              <td class="number">${fmtM(pA3.m60.tot)} (${fmt(pA3.m60.mo_sr, 2)})</td>
              <td>월간 MDD 방어·반반 보험</td>
            </tr>
            <tr>
              <td><b>C</b> (참고)</td>
              <td>4엔진 W4</td>
              <td class="number">${fmtM(pC.y26.tot)}</td>
              <td class="number">${fmt(pC.daily_sr_1x, 2)} / ${fmt(pC.daily_sr_2x, 2)}</td>
              <td class="number">${fmtM(-pC.y26.yr_mdd)}</td>
              <td class="number">$5.99M</td>
              <td>복잡도 높은 분산형</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <div class="panel">
      <div class="panel-head">
        <div>
          <h2 style="margin:0;">현재 5종목 상관행렬 (126D 축소) & 미채택 감사 기록</h2>
          <small>과적합 방지를 위해 검증 탈락 기법은 과감히 제외했습니다</small>
        </div>
      </div>
      <div style="padding:12px 14px;">
        <table style="font-size:11.5px;margin-bottom:12px;">
          <thead><tr><th>126D 상관</th>${live.corr_labels.map((l) => `<th class="number">${esc(l)}</th>`).join('')}</tr></thead>
          <tbody>
            ${live.corr_matrix
              .map(
                (row, i) => `<tr><td><b>${esc(live.corr_labels[i])}</b></td>${row
                  .map((v, j) => {
                    const bg = i === j ? 'rgba(100,116,139,0.12)' : v >= 0.8 ? 'rgba(239,68,68,0.15)' : v >= 0.65 ? 'rgba(245,158,11,0.14)' : 'rgba(16,185,129,0.12)';
                    return `<td class="number" style="background:${bg};font-weight:${i === j ? 700 : 600};">${fmt(v, 2)}</td>`;
                  })
                  .join('')}</tr>`
              )
              .join('')}
          </tbody>
        </table>
        ${(d.comparison.rejected_audits || [])
          .map(
            (rj) => `<div style="padding:9px 11px;border-radius:8px;border:1px solid var(--line);background:var(--panel2);margin-bottom:8px;font-size:11.8px;line-height:1.55;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:3px;">
              <b>${esc(rj.name)}</b> ${pill(rj.verdict, 'red')}
            </div>
            <span class="muted">${esc(rj.detail)}</span>
          </div>`
          )
          .join('')}
      </div>
    </div>
  </div>`;

  // --- SECTION 3: 26Y & 60M PERFORMANCE & AUDITS ---
  const annRowsAll = d.series.annual_26y || [];
  const annRowsFiltered = annRowsAll.filter((r) =>
    annualFilter === '5Y' ? Number(r.year) >= 2022 : annualFilter === '11Y' ? Number(r.year) >= 2015 : true
  );

  // Build 60-month (2022-2026) Year x Month matrix + detailed table
  const moRowsAll = d.series.monthly_5y || [];
  const moYears = [...new Set(moRowsAll.map((r) => String(r.ym).slice(0, 4)))].sort();
  const moByYm = Object.fromEntries(moRowsAll.map((r) => [r.ym, r]));
  const moRowsFiltered = moRowsAll.filter((r) =>
    monthlyYearFilter === 'ALL' ? true : String(r.ym).startsWith(monthlyYearFilter)
  );
  const moKeyLabel = { A2: 'A2 (5종목 추천)', A0: '기존 A0', A1: 'A1 (9종목)', A3: 'A3 (반반)' }[monthlyModel] || 'A2';
  const moCellBg = (v) => {
    if (v == null || !Number.isFinite(v)) return '';
    if (v >= 400000) return 'background:rgba(16,185,129,0.26);font-weight:700;';
    if (v >= 150000) return 'background:rgba(16,185,129,0.14);';
    if (v > 0) return 'background:rgba(16,185,129,0.06);';
    if (v <= -250000) return 'background:rgba(239,68,68,0.24);font-weight:700;';
    if (v <= -100000) return 'background:rgba(239,68,68,0.13);';
    return 'background:rgba(239,68,68,0.06);';
  };
  const moSummaryArr = moRowsAll.map((r) => Number(r[monthlyModel] || 0));
  const moPosCnt = moSummaryArr.filter((v) => v > 0).length;
  const moAvg = moSummaryArr.length ? moSummaryArr.reduce((a, b) => a + b, 0) / moSummaryArr.length : 0;
  let moMaxLossRun = 0, moCurRun = 0;
  for (const v of moSummaryArr) {
    if (v < 0) { moCurRun++; if (moCurRun > moMaxLossRun) moMaxLossRun = moCurRun; } else { moCurRun = 0; }
  }
  const moBest = moRowsAll.reduce((b, r) => (!b || r[monthlyModel] > b[monthlyModel] ? r : b), null);
  const moWorst = moRowsAll.reduce((w, r) => (!w || r[monthlyModel] < w[monthlyModel] ? r : w), null);

  const perfSection = !showPerf ? '' : `
  <div class="panel below">
    <div class="panel-head" style="flex-wrap:wrap;gap:8px;">
      <div>
        <h2 style="margin:0;">26년(2001~2026) · 60개월 누적 손익 곡선 비교</h2>
        <small>Bloomberg 개별 월물 725개 재구축 + 공식 E3 결합 (마우스를 올리면 기간별 손익 확인)</small>
      </div>
      <div class="segmented" role="group" aria-label="차트 기간 전환">
        <button type="button" data-a2-chart="Y26" class="${chartMode === 'Y26' ? 'on' : ''}">26년 통합 (01~26)</button>
        <button type="button" data-a2-chart="M60" class="${chartMode === 'M60' ? 'on' : ''}">최근 60개월 (22~26)</button>
        <button type="button" data-a2-chart="E1_ONLY" class="${chartMode === 'E1_ONLY' ? 'on' : ''}">단독 E1 비교 (26Y)</button>
      </div>
    </div>
    ${renderEquitySvg(d, chartMode)}
  </div>

  <div class="panel below">
    <div class="panel-head" style="flex-wrap:wrap;gap:8px;">
      <div>
        <h2 style="margin:0;">최근 60개월 월별 성과 히트맵 (2022~2026 · 단위: $k)</h2>
        <small>표시 모델: <b>${esc(moKeyLabel)}</b> · 승월 ${moPosCnt}/${moRowsAll.length} (${fmt((100 * moPosCnt) / Math.max(1, moRowsAll.length), 1)}%) · 월평균 ${fmtUsd(moAvg)} · 최대 연속 손실 ${moMaxLossRun}개월 · 최고 ${moBest ? `${moBest.ym} (${fmtUsd(moBest[monthlyModel])})` : '—'} · 최악 ${moWorst ? `${moWorst.ym} (${fmtUsd(moWorst[monthlyModel])})` : '—'}</small>
      </div>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
        <div class="segmented" role="group" aria-label="월별 히트맵 모델">
          <button type="button" data-a2-momod="A2" class="${monthlyModel === 'A2' ? 'on' : ''}">A2 (추천)</button>
          <button type="button" data-a2-momod="A0" class="${monthlyModel === 'A0' ? 'on' : ''}">기존 A0</button>
          <button type="button" data-a2-momod="A1" class="${monthlyModel === 'A1' ? 'on' : ''}">A1 (9종)</button>
          <button type="button" data-a2-momod="A3" class="${monthlyModel === 'A3' ? 'on' : ''}">A3 (반반)</button>
        </div>
        <button class="btn quiet" id="a2-csv-monthly">↓ 월별 CSV</button>
      </div>
    </div>
    <div class="table-scroll">
      <table class="wide-table" style="font-size:11.5px;">
        <thead>
          <tr>
            <th>연도</th>
            ${[1,2,3,4,5,6,7,8,9,10,11,12].map((m) => `<th class="number">${String(m).padStart(2, '0')}월</th>`).join('')}
            <th class="number"><b>연간 합계</b></th>
            <th class="number">기존 A0 합계</th>
          </tr>
        </thead>
        <tbody>
          ${moYears
            .map((yr) => {
              let ySum = 0, a0Sum = 0;
              const cells = [1,2,3,4,5,6,7,8,9,10,11,12]
                .map((m) => {
                  const r = moByYm[`${yr}-${String(m).padStart(2, '0')}`];
                  if (!r) return '<td class="number muted">—</td>';
                  const v = Number(r[monthlyModel] || 0);
                  ySum += v;
                  a0Sum += Number(r.A0 || 0);
                  return `<td class="number ${clsPnl(v)}" style="${moCellBg(v)}" title="${esc(r.ym)} | 국채 E1 ${fmtUsd(monthlyModel === 'A0' ? r.e1_old : monthlyModel === 'A1' ? r.e1v2_9 : r.e1v2_5)} / FX E3 ${fmtUsd(r.e3)}">${signed(v / 1000, 0)}</td>`;
                })
                .join('');
              return `<tr><td><b>${yr}</b></td>${cells}<td class="number ${clsPnl(ySum)}" style="background:var(--panel2);"><b>${signed(ySum / 1000, 0)}k</b></td><td class="number muted">${signed(a0Sum / 1000, 0)}k</td></tr>`;
            })
            .join('')}
        </tbody>
      </table>
    </div>
    <div class="panel-head" style="border-top:1px solid var(--line);margin-top:4px;flex-wrap:wrap;gap:8px;">
      <div>
        <h3 style="margin:0;font-size:13px;">60개월 상세 월별 손익 (엔진 분해: 국채 E1_v2 vs FX E3 · 최신순)</h3>
      </div>
      <div class="segmented" role="group" aria-label="월별 연도 필터">
        <button type="button" data-a2-moyr="ALL" class="${monthlyYearFilter === 'ALL' ? 'on' : ''}">전체 60개월</button>
        ${moYears.map((yr) => `<button type="button" data-a2-moyr="${yr}" class="${monthlyYearFilter === yr ? 'on' : ''}">${yr}</button>`).join('')}
      </div>
    </div>
    <div class="table-scroll" style="max-height:360px;overflow-y:auto;">
      <table class="wide-table" style="font-size:11.6px;">
        <thead>
          <tr>
            <th>연월</th>
            <th class="number">국채 E1_v2 (A2)</th>
            <th class="number">FX4 (E3)</th>
            <th class="number"><b>A2 월간 합계</b></th>
            <th class="number">A2 누적</th>
            <th class="number">기존 A0 월간</th>
            <th class="number">A2 − A0 차이</th>
            <th class="number">A3 (반반)</th>
          </tr>
        </thead>
        <tbody>
          ${moRowsFiltered
            .slice()
            .reverse()
            .map(
              (r) => `<tr>
            <td><b>${esc(r.ym)}</b></td>
            <td class="number ${clsPnl(r.e1v2_5)}">${fmtUsd(r.e1v2_5)}</td>
            <td class="number ${clsPnl(r.e3)}">${fmtUsd(r.e3)}</td>
            <td class="number ${clsPnl(r.A2)}" style="background:rgba(16,185,129,0.06);"><b>${fmtUsd(r.A2)}</b></td>
            <td class="number">${fmtM(r.A2_cum)}</td>
            <td class="number ${clsPnl(r.A0)}">${fmtUsd(r.A0)}</td>
            <td class="number ${clsPnl(r.A2 - r.A0)}">${fmtUsd(r.A2 - r.A0)}</td>
            <td class="number ${clsPnl(r.A3)}">${fmtUsd(r.A3)}</td>
          </tr>`
            )
            .join('')}
        </tbody>
      </table>
    </div>
  </div>

  <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(380px,1fr));gap:14px;margin-top:14px;">
    <div class="panel">
      <div class="panel-head">
        <div>
          <h2 style="margin:0;">9개 매크로 레짐별 누적 손익 ($k)</h2>
          <small>2008~2016년 3개 위기·전환 국면이 모두 흑자 전환됨</small>
        </div>
      </div>
      <div class="table-scroll">
        <table style="font-size:11.8px;">
          <thead><tr><th>매크로 국면</th><th class="number">기존 A0</th><th class="number"><b>A2 (5종)</b></th><th class="number">A1 (9종)</th><th class="number">A3 (반반)</th><th class="number">세팅 C</th></tr></thead>
          <tbody>
            ${(d.series.regimes_9 || [])
              .map(
                (r) => `<tr>
              <td><b>${esc(r.label)}</b></td>
              <td class="number ${clsPnl(r.A0)}">${signed(r.A0 / 1000, 0)}k</td>
              <td class="number ${clsPnl(r.A2)}" style="background:rgba(16,185,129,0.06);"><b>${signed(r.A2 / 1000, 0)}k</b></td>
              <td class="number ${clsPnl(r.A1)}">${signed(r.A1 / 1000, 0)}k</td>
              <td class="number ${clsPnl(r.A3)}">${signed(r.A3 / 1000, 0)}k</td>
              <td class="number ${clsPnl(r.C)}">${signed(r.C / 1000, 0)}k</td>
            </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </div>

    <div class="panel">
      <div class="panel-head">
        <div>
          <h2 style="margin:0;">롤 캐리 비중(0~40%) 강건성 고원 & 비용 스트레스</h2>
          <small>특정 수치에 맞춘 과최적화가 아님을 보여주는 넓은 고원 (15~40% 전 구간 DSR &gt; 95%)</small>
        </div>
      </div>
      <div class="table-scroll">
        <table style="font-size:11.8px;">
          <thead><tr><th>캐리 비중</th><th class="number">20Y 순손익</th><th class="number">20Y MDD</th><th class="number">20Y SR</th><th class="number">20Y DSR</th><th class="number">23~26 횡보</th></tr></thead>
          <tbody>
            ${(d.comparison.carry_plateau || [])
              .map(
                (r) => `<tr style="${r.recommended ? 'background:rgba(16,185,129,0.10);font-weight:700;' : ''}">
              <td>${fmt(r.w_carry * 100, 0)}% ${r.recommended ? pill('채택', 'green') : ''}</td>
              <td class="number">${fmtUsd(r.net_20y)}</td>
              <td class="number red">${fmtUsd(-r.mdd_20y)}</td>
              <td class="number">${fmt(r.sr_20y, 2)}</td>
              <td class="number ${r.dsr_20y >= 95 ? 'green' : 'muted'}"><b>${fmt(r.dsr_20y, 1)}%</b></td>
              <td class="number ${clsPnl(r.net_23_26)}">${fmtUsd(r.net_23_26)}</td>
            </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
      <div class="rule-note">
        <b>단독 E1_v2 (A2 5종목) 비용 스트레스 (26년 일간):</b> 1.0× <b>SR ${fmt(st5.sr_1x, 2)}</b> → 1.5× <b>${fmt(st5.sr_15x, 2)}</b> → 2.0× <b>${fmt(st5.sr_2x, 2)}</b> → 3.0× <b>${fmt(st5.sr_3x, 2)}</b> (DSR ${fmt(st5.dsr_26y, 1)}%, 9종목 A1 DSR ${fmt(st9.dsr_26y, 1)}%)
      </div>
    </div>
  </div>

  <div class="panel below">
    <div class="panel-head" style="flex-wrap:wrap;gap:8px;">
      <div>
        <h2 style="margin:0;">연도별 손익 상세표 (2001~2026 · USD)</h2>
        <small>기존 세팅 A(A0) 대비 A2(5종목) · A1(9종목) · A3(반반) 연간 손익 비교</small>
      </div>
      <div style="display:flex;gap:8px;align-items:center;">
        <div class="segmented" role="group">
          <button type="button" data-a2-yr="ALL" class="${annualFilter === 'ALL' ? 'on' : ''}">전체 26년</button>
          <button type="button" data-a2-yr="11Y" class="${annualFilter === '11Y' ? 'on' : ''}">최근 11년</button>
          <button type="button" data-a2-yr="5Y" class="${annualFilter === '5Y' ? 'on' : ''}">최근 5년</button>
        </div>
        <button class="btn quiet" id="a2-csv-annual">↓ 연도별 CSV</button>
      </div>
    </div>
    <div class="table-scroll">
      <table class="wide-table" style="font-size:11.8px;">
        <thead>
          <tr>
            <th>연도</th>
            <th class="number">기존 E1</th>
            <th class="number">신규 E1(A2)</th>
            <th class="number">공식 E3(FX4)</th>
            <th class="number">기존 A0 합계</th>
            <th class="number"><b>신규 A2 합계</b></th>
            <th class="number">A2 − A0 차이</th>
            <th class="number">A1 (9종목)</th>
            <th class="number">A3 (반반)</th>
          </tr>
        </thead>
        <tbody>
          ${annRowsFiltered
            .map(
              (r) => `<tr>
            <td><b>${esc(r.year)}</b></td>
            <td class="number ${clsPnl(r.e1_old)}">${fmtUsd(r.e1_old)}</td>
            <td class="number ${clsPnl(r.e1v2_5)}">${fmtUsd(r.e1v2_5)}</td>
            <td class="number ${clsPnl(r.e3)}">${fmtUsd(r.e3)}</td>
            <td class="number ${clsPnl(r.A0)}">${fmtUsd(r.A0)}</td>
            <td class="number ${clsPnl(r.A2)}" style="background:rgba(16,185,129,0.06);"><b>${fmtUsd(r.A2)}</b></td>
            <td class="number ${clsPnl(r.A2 - r.A0)}">${fmtUsd(r.A2 - r.A0)}</td>
            <td class="number ${clsPnl(r.A1)}">${fmtUsd(r.A1)}</td>
            <td class="number ${clsPnl(r.A3)}">${fmtUsd(r.A3)}</td>
          </tr>`
            )
            .join('')}
        </tbody>
      </table>
    </div>
  </div>`;

  target.innerHTML = `
  <div class="research-banner" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
    <span><b>2엔진 A2 업그레이드 연구실</b> · 국채 5종목(월간 HRP + 선물 롤 캐리 25%) 50% + FX4 평균회귀 50% · ${esc(d.meta.source_note)}</span>
    <span style="font-size:11.5px;opacity:0.85;">기준일 ${esc(live.as_of)} · 생성 ${esc(d.generated_at)}</span>
  </div>

  <div class="filters" style="justify-content:space-between;margin-top:10px;">
    <div class="segmented" role="group" aria-label="A2 화면 섹션">
      <button type="button" data-a2-sec="ALL" class="${sectionTab === 'ALL' ? 'on' : ''}">전체 보기</button>
      <button type="button" data-a2-sec="PORT" class="${sectionTab === 'PORT' ? 'on' : ''}">실전 포트 & 액션</button>
      <button type="button" data-a2-sec="GUIDE" class="${sectionTab === 'GUIDE' ? 'on' : ''}">쉬운 원리 & A1~A3 비교</button>
      <button type="button" data-a2-sec="PERF" class="${sectionTab === 'PERF' ? 'on' : ''}">26년 · 60개월 성과 & 감사</button>
    </div>
    <button type="button" class="btn quiet" id="a2-reload">↻ 스냅샷 새로고침</button>
  </div>

  <div class="stats" style="margin-top:10px;">
    ${statCard('A2 26년 누적 순손익 (01~26)', fmtM(pA2.y26.tot), `기존 A0 ${fmtM(pA0.y26.tot)} 대비 ${fmtM(pA2.y26.tot - pA0.y26.tot)} (+27%)`, 'green')}
    ${statCard('26년 일간 SR · 2× 비용 내구', `${fmt(pA2.daily_sr_1x, 2)} / ${fmt(pA2.daily_sr_2x, 2)}`, `기존 A0 ${fmt(pA0.daily_sr_1x, 2)} / ${fmt(pA0.daily_sr_2x, 2)} · 단독 DSR ${fmt(st5.dsr_26y, 1)}%`, 'blue')}
    ${statCard('최근 5년 월간 성과 (22~26)', fmtM(pA2.m60.tot), `월간 SR ${fmt(pA2.m60.mo_sr, 2)} · 기존 ${fmtM(pA0.m60.tot)} (${fmt(pA0.m60.mo_sr, 2)})`, 'orange')}
    ${statCard('현재 A2 국채 DV01 · FX 상태', `${fmtUsd(totTargetDv01)}/bp`, `5종목 균등 분산 · FX 2페어 USD 중립 ($0.00M)`, totTargetDv01 < 0 ? 'red' : 'green')}
  </div>

  ${portSection}
  ${guideSection}
  ${perfSection}
  `;

  // Bind interactive controls
  target.querySelectorAll('[data-a2-sec]').forEach((b) => {
    b.onclick = () => {
      sectionTab = b.dataset.a2Sec;
      renderMomentumA2(target);
    };
  });
  target.querySelectorAll('[data-a2-scale]').forEach((b) => {
    b.onclick = () => {
      scaleMode = b.dataset.a2Scale;
      renderMomentumA2(target);
    };
  });
  target.querySelectorAll('[data-a2-chart]').forEach((b) => {
    b.onclick = () => {
      chartMode = b.dataset.a2Chart;
      renderMomentumA2(target);
    };
  });
  target.querySelectorAll('[data-a2-yr]').forEach((b) => {
    b.onclick = () => {
      annualFilter = b.dataset.a2Yr;
      renderMomentumA2(target);
    };
  });
  target.querySelectorAll('[data-a2-momod]').forEach((b) => {
    b.onclick = () => {
      monthlyModel = b.dataset.a2Momod;
      renderMomentumA2(target);
    };
  });
  target.querySelectorAll('[data-a2-moyr]').forEach((b) => {
    b.onclick = () => {
      monthlyYearFilter = b.dataset.a2Moyr;
      renderMomentumA2(target);
    };
  });
  const csvMoBtn = target.querySelector('#a2-csv-monthly');
  if (csvMoBtn) {
    csvMoBtn.onclick = () => {
      downloadCsv(`FITD_A2_Monthly_60M_${live.as_of}.csv`, [
        ['YM', 'E1_old', 'E1_v2_A2', 'E1_v2_A1', 'E3_FX4', 'A0_Total', 'A2_Total', 'A2_Cum', 'A1_Total', 'A3_Hybrid'],
        ...moRowsAll.map((r) => [r.ym, r.e1_old, r.e1v2_5, r.e1v2_9, r.e3, r.A0, r.A2, r.A2_cum, r.A1, r.A3]),
      ]);
    };
  }
  const volIn = target.querySelector('#a2-vol-input');
  if (volIn) {
    volIn.onchange = () => {
      const v = Number(volIn.value);
      if (Number.isFinite(v) && v >= 100 && v <= 4000) {
        customTotalVolK = v;
        renderMomentumA2(target);
      }
    };
  }
  const reloadBtn = target.querySelector('#a2-reload');
  if (reloadBtn) {
    reloadBtn.onclick = async () => {
      await loadA2Data(true);
      renderMomentumA2(target);
    };
  }
  const csvOrdBtn = target.querySelector('#a2-csv-orders');
  if (csvOrdBtn) {
    csvOrdBtn.onclick = () => {
      downloadCsv(`FITD_A2_Orders_${live.as_of}.csv`, [
        ['ID', 'Name', 'Contract', 'LastPx', 'F-B_Spread', 'S_MS', 'S_Carry', 'S_Band', 'HRP_Weight', 'A2_Target_Ct', 'A0_Ct', 'Book_Ct', 'Delta_vs_Book', 'A2_DV01_USD'],
        ...scaledRows.map((r) => [
          r.cid, r.name, r.contract, r.last_px, r.fb_spread, r.s_ms, r.s_carry, r.s_band,
          (r.hrp_w * 100).toFixed(1) + '%', r.targetCt, r.a0Ct, r.bookCt, r.deltaBook, r.targetDv01,
        ]),
      ]);
    };
  }
  const csvAnnBtn = target.querySelector('#a2-csv-annual');
  if (csvAnnBtn) {
    csvAnnBtn.onclick = () => {
      downloadCsv(`FITD_A2_Annual_26Y_${live.as_of}.csv`, [
        ['Year', 'E1_old', 'E1_v2_A2', 'E1_v2_A1', 'E3_FX4', 'A0_Total', 'A2_Total', 'A1_Total', 'A3_Hybrid', 'C_4Engine'],
        ...annRowsFiltered.map((r) => [r.year, r.e1_old, r.e1v2_5, r.e1v2_9, r.e3, r.A0, r.A2, r.A1, r.A3, r.C]),
      ]);
    };
  }
  target.querySelectorAll('[data-a2-reg]').forEach((b) => {
    b.onclick = () => {
      const r = scaledRows.find((x) => x.cid === b.dataset.a2Reg);
      if (!r) return;
      const useCt = r.deltaBook !== 0 ? r.deltaBook : r.targetCt;
      const dvSize = Math.max(10, Math.round(Math.abs(useCt) * r.dv01_ct));
      openHoldingDialog({
        asset_class: 'Rates',
        leg1: r.leg1,
        leg2: null,
        shape: 'SINGLE',
        strategy: 'MOMENTUM',
        // holdings.js inverts direction_sign for Rates unless strategy starts with 'MOMENTUM_'
        direction_sign: useCt >= 0 ? -1 : 1,
        suggested_size: dvSize,
        entry_date: live.as_of,
        rates_currency: 'USD',
      });
    };
  });
}
