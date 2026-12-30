import { getChartTheme } from './chart-utils.js?v=16';
import { renderPositionAnalyticsView, bindPositionAnalyticsEvents } from './position-analytics.js?v=10';
import { renderTrendsMonitorView, bindTrendsMonitorEvents } from './momentum-trends.js?v=5';

let ctx = null;
let a4Data = null;
let ledgerData = null;
let lastStateKey = null;
let loading = false;

let activeTab = 'COCKPIT'; // 'COCKPIT' | 'TRENDS' | 'MY_POS' | 'ANALOG' | 'PERF' | 'RULES' | 'AUDIT'
let selectedSetting = 'A'; // 'A' (메인 7:3 동적 추천) | 'B' (통합: 메인+단기 ★) | 'C' (기존 50/50 비교)
let customVolM = 0.8;      // Linear scaler for Setting A (0.4, 0.6, 0.8, 1.0, 1.2)
let stTier = 'T200';       // Short-Term Tactical Book risk tier: 'T150' | 'T200' | 'T300'
let perfPeriod = '11Y';    // '11Y' | '26Y' | 'REGIMES'
let monthlyView = 'ALL';   // 'ALL' | 'COMB' | 'MAIN' | 'ST'
let selectedAnalogRank = 1;

const $ = (s) => document.querySelector(s);

const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c]));

const fmtNum = (v, d = 0) =>
  v == null || !Number.isFinite(Number(v))
    ? '—'
    : Number(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });

const US_FUT_32_SPEC = {
  TU:  { subDiv: 8, map: ['0', '1', '2', '3', '5', '6', '7', '8'] },
  FV:  { subDiv: 4, map: ['0', '2', '5', '7'] },
  TY:  { subDiv: 2, map: ['0', '5'] },
  UXY: { subDiv: 2, map: ['0', '5'] },
  WN:  { subDiv: 1, map: null },
  US:  { subDiv: 1, map: null },
};

const fmtFutPx = (cid, v, decFallback = 3) => {
  if (v == null || !Number.isFinite(Number(v))) return '—';
  const n = Number(v);
  const spec = US_FUT_32_SPEC[String(cid || '').toUpperCase()];
  if (!spec) return fmtNum(n, decFallback);
  const sign = n < 0 ? '-' : '';
  const denom = 32 * spec.subDiv;
  const totalTicks = Math.round(Math.abs(n) * denom);
  const handle = Math.floor(totalTicks / denom);
  const rem = totalTicks % denom;
  const t32 = Math.floor(rem / spec.subDiv);
  const sub = rem % spec.subDiv;
  const t32Str = String(t32).padStart(2, '0');
  if (spec.subDiv === 1) return `${sign}${handle}'${t32Str}`;
  return `${sign}${handle}'${t32Str}.${spec.map[sub]}`;
};

const fmtSigned = (v, d = 2) => {
  if (v == null || !Number.isFinite(Number(v))) return '—';
  const n = Number(v);
  return (n > 0 ? '+' : '') + fmtNum(n, d);
};

const fmtUsd = (v, signed = true) => {
  if (v == null || !Number.isFinite(Number(v))) return '—';
  const val = Math.abs(Number(v)) < 0.5 ? 0 : Number(v);
  if (!signed) return '$' + fmtNum(Math.abs(val), 0);
  return (val < 0 ? '−$' : val > 0 ? '+$' : '$') + fmtNum(Math.abs(val), 0);
};

const fmtK = (v, signed = true) => {
  if (v == null || !Number.isFinite(Number(v))) return '—';
  const k = Number(v) / 1000;
  if (Math.abs(k) < 0.5) return '$0k';
  if (!signed) return '$' + fmtNum(Math.abs(k), 0) + 'k';
  return (k < 0 ? '−$' : '+$') + fmtNum(Math.abs(k), 0) + 'k';
};

const fmtM = (v, signed = true) => {
  if (v == null || !Number.isFinite(Number(v))) return '—';
  const m = Number(v) / 1e6;
  if (!signed) return '$' + fmtNum(Math.abs(m), 2) + 'M';
  return (m < 0 ? '−$' : m > 0 ? '+$' : '$') + fmtNum(Math.abs(m), 2) + 'M';
};

const clsVal = (v) => {
  const n = Number(v);
  if (!Number.isFinite(n) || Math.abs(n) < 1e-6) return 'muted';
  return n > 0 ? 'green' : 'red';
};

const fmtMd = (d) => (d && String(d).length >= 10 ? String(d).slice(5, 10) : (d || '—'));

const LEG1_TO_FUT = {
  CME_ZT: 'TU', UST2: 'TU', USD2Y: 'TU', US2Y: 'TU', TU: 'TU',
  CME_ZF: 'FV', UST5: 'FV', USD5Y: 'FV', US5Y: 'FV', FV: 'FV',
  CME_ZN: 'UXY', UST10: 'UXY', USD10Y: 'UXY', US10Y: 'UXY', UXY: 'UXY', TY: 'UXY',
  EUREX_DU: 'DU', BUND2: 'DU', DE2Y: 'DU', DU: 'DU',
  EUREX_OE: 'OE', BUND5: 'OE', DE5Y: 'OE', OE: 'OE',
  EUREX_RX: 'RX', BUND10: 'RX', DE10Y: 'RX', RX: 'RX',
};

const LEG_TO_CCY = {
  CME_6E: 'EUR',
  CME_6B: 'GBP',
  CME_6A: 'AUD',
  CME_6N: 'NZD',
  CME_6C: 'CAD',
  CME_6J: 'JPY',
  MOM_CHF: 'CHF',
  CME_6L: 'BRL',
  CME_6M: 'MXN',
  CME_KRW: 'KRW',
};

const FUT_PV_USD = { TU: 2000, FV: 1000, UXY: 1000, DU: 1080, OE: 1080, RX: 1080 };
const FUT_DV01_DEF = { TU: 38, FV: 46, UXY: 88, DU: 21, OE: 60, RX: 115 };

function getLiveKrwRate(lo) {
  const v = Number(lo?.live_usdkrw || lo?.fx_quotes?.KRW?.live_spot || 1350);
  return Number.isFinite(v) && v >= 900 && v <= 2000 ? v : 1350;
}
function getLiveEurUsd(lo) {
  const v = Number(lo?.live_eurusd || lo?.fx_quotes?.EUR?.live_spot || 1.08);
  return Number.isFinite(v) && v >= 0.7 && v <= 1.6 ? v : 1.08;
}

function reconcileFromLiveState(statePositions, lo) {
  const futActual = {};
  const stFutActual = {};
  ['TU', 'FV', 'UXY', 'DU', 'OE', 'RX'].forEach((c) => {
    futActual[c] = { cid: c, actual_ct: 0, actual_dv01: 0, unrealized_usd: 0, pos_ids: [] };
    stFutActual[c] = { cid: c, actual_ct: 0, actual_dv01: 0, unrealized_usd: 0, pos_ids: [] };
  });
  const fxActual = {};
  const stFxActual = {};
  Object.values(LEG_TO_CCY).forEach((ccy) => {
    fxActual[ccy] = { ccy, actual_usd: 0, unrealized_usd: 0, pos_ids: [] };
    stFxActual[ccy] = { ccy, actual_usd: 0, unrealized_usd: 0, pos_ids: [] };
  });
  const openList = [];

  for (const p of statePositions || []) {
    if (!p || p.status !== 'OPEN') continue;
    const pid = p.id;
    const stratStr = String(p.strategy || 'MANUAL');
    const isSt = /^SHORT_TERM_/i.test(stratStr);
    const tgtFut = isSt ? stFutActual : futActual;
    const tgtFx = isSt ? stFxActual : fxActual;
    const cls = p.asset_class || (/^(CME_Z|EUREX_|UST_|KRW_|ICE_LG|OSE_JGB|ASX_)/.test(String(p.leg1 || '')) ? 'Rates' : 'FX');
    const side1 = Number(p.side1 || 1);
    const side2 = Number(p.side2 || 0);
    const pnlCcy = p.pnl_currency || 'USD';
    const mmeta = p.momentum_meta && typeof p.momentum_meta === 'object' ? p.momentum_meta : null;
    const cid1 = (mmeta && mmeta.core_id) || LEG1_TO_FUT[p.leg1] || null;
    const s1 = Number(p.current_leg1_size ?? p.leg1_size ?? 0);
    const s2 = Number(p.current_leg2_size ?? p.leg2_size ?? 0);

    const krwRate = getLiveKrwRate(lo);
    const eurRate = getLiveEurUsd(lo);
    let pnlUsd = Number(p.unrealized_pnl || 0);
    if (pnlCcy === 'KRW') pnlUsd /= krwRate;

    // Always mark OPEN positions live from actual entry price / yield to live BBG quote
    if (cls === 'Rates' && cid1 && lo?.fut_quotes?.[cid1]) {
      const fq = lo.fut_quotes[cid1];
      const dvPerC = Number(fq.dv01_ct || FUT_DV01_DEF[cid1] || mmeta?.dv01_per_contract_usd || 40);
      const pvUsd = Number(fq.pv_usd || (cid1 === 'DU' || cid1 === 'OE' || cid1 === 'RX' ? 1000 * eurRate : FUT_PV_USD[cid1]) || 1000);
      const ct = Number(mmeta?.contracts || Math.max(1, Math.round((pnlCcy === 'KRW' ? s1 / krwRate : s1) / dvPerC)));
      const rawEp = Number(mmeta?.entry_futures_px ?? p._orig_payload?.entry_futures_px ?? 0);
      const isSynth100 = rawEp === 100 && !(p._orig_payload && Number(p._orig_payload.entry_futures_px) === 100);
      const lp = Number(fq.live_px || 0);
      const techBars = lo?.fut_tech?.[cid1]?.bars;
      const techYld = Array.isArray(techBars) && techBars.length ? techBars[techBars.length - 1]?.[9] : null;
      const liveYld = fq.live_yield_pct != null ? Number(fq.live_yield_pct) : (techYld != null ? Number(techYld) : null);
      const rawEntryYld = Number(p.average_entry_quote1 ?? p.entry_quote1 ?? 0);
      const entryYld = rawEntryYld > 20 ? rawEntryYld / 100.0 : rawEntryYld;
      if (rawEp > 10 && !isSynth100 && lp > 0 && ct > 0) {
        pnlUsd = side1 * ct * (lp - rawEp) * pvUsd;
      } else if (liveYld != null && entryYld > 0) {
        const dvUsd = mmeta?.contracts && mmeta?.entry_futures_px != null ? ct * dvPerC : (pnlCcy === 'KRW' ? s1 / krwRate : s1);
        pnlUsd = -side1 * dvUsd * ((liveYld - entryYld) * 100.0);
      }
    } else if (cls === 'FX') {
      const toUsdUnit = (ccy, q) => {
        const n = Number(q || 0);
        if (!Number.isFinite(n) || n <= 0) return null;
        if (ccy === 'CAD') return n > 1.0 ? 1.0 / n : n;
        if (ccy === 'JPY' && n > 10) return 1.0 / n;
        if (ccy === 'KRW' && n > 100) return 1.0 / n;
        if (ccy === 'MXN' && n > 3) return 1.0 / n;
        if (ccy === 'BRL' && n > 1.5) return 1.0 / n;
        if (ccy === 'CHF' && n < 1.0) return 1.0 / n;
        return n;
      };
      const c1 = LEG_TO_CCY[p.leg1];
      const c2 = p.leg2 ? LEG_TO_CCY[p.leg2] : null;
      let fxPnl = 0;
      let hasQuote = false;
      const eq1Fx = Number(p.average_entry_quote1 ?? p.entry_quote1 ?? 0);
      const eq2Fx = Number(p.average_entry_quote2 ?? p.entry_quote2 ?? 0);
      if (c1 && lo?.fx_quotes?.[c1] && eq1Fx > 0) {
        const u1Now = toUsdUnit(c1, lo.fx_quotes[c1].fitd_quote || lo.fx_quotes[c1].live_spot);
        const u1Ent = toUsdUnit(c1, eq1Fx);
        if (u1Now && u1Ent) { fxPnl += side1 * s1 * Math.log(u1Now / u1Ent); hasQuote = true; }
      }
      if (c2 && lo?.fx_quotes?.[c2] && eq2Fx > 0) {
        const u2Now = toUsdUnit(c2, lo.fx_quotes[c2].fitd_quote || lo.fx_quotes[c2].live_spot);
        const u2Ent = toUsdUnit(c2, eq2Fx);
        if (u2Now && u2Ent) { fxPnl += side2 * s2 * Math.log(u2Now / u2Ent); hasQuote = true; }
      }
      if (hasQuote) pnlUsd = fxPnl;
    }

    const ctVal = mmeta && mmeta.contracts ? Number(mmeta.contracts) : (cls === 'Rates' && cid1 ? Math.round(((pnlCcy === 'KRW' ? s1 / krwRate : s1) / (FUT_DV01_DEF[cid1] || 40))) : null);
    openList.push({
      id: pid,
      name: p.name || p.pair_id || pid,
      asset_class: cls,
      strategy: stratStr,
      book_group: isSt ? 'SHORT_TERM' : 'MAIN',
      shape: p.shape || (p.leg2 ? 'PAIR' : 'SINGLE'),
      signal_date: p.signal_date || '',
      entry_date: p.entry_date || '',
      side1,
      side2,
      leg1: p.leg1,
      leg2: p.leg2,
      contracts: ctVal,
      core_id: cid1,
      contract: mmeta?.contract || null,
      entry_futures_px: mmeta?.entry_futures_px != null ? Number(mmeta.entry_futures_px) : null,
      average_entry_quote1: Number(p.average_entry_quote1 ?? p.entry_quote1 ?? 0),
      average_entry_quote2: p.leg2 ? Number(p.average_entry_quote2 ?? p.entry_quote2 ?? 0) : null,
      lots_count: Array.isArray(p.lots) && p.lots.length ? p.lots.length : 1,
      current_leg1_size: s1,
      current_leg2_size: s2,
      pnl_currency: pnlCcy,
      unrealized_usd: Math.round(pnlUsd),
      monitor: p.monitor || 'HOLD',
      notes: p.notes || '',
      _browser_local: Boolean(p._browser_local),
      _orig_payload: p._orig_payload || null,
    });

    if (cls === 'Rates') {
      if (cid1 && tgtFut[cid1]) {
        const dvUnit = Number(lo?.fut_quotes?.[cid1]?.dv01_ct || FUT_DV01_DEF[cid1] || mmeta?.dv01_per_contract_usd || 40);
        const ct1 = mmeta && mmeta.contracts ? Number(mmeta.contracts) * side1 : ((pnlCcy === 'KRW' ? s1 / krwRate : s1) * side1) / dvUnit;
        const dv1 = ct1 * dvUnit;
        tgtFut[cid1].actual_ct += ct1;
        tgtFut[cid1].actual_dv01 += dv1;
        tgtFut[cid1].unrealized_usd += pnlUsd;
        if (!tgtFut[cid1].pos_ids.includes(pid)) tgtFut[cid1].pos_ids.push(pid);
      }
      if (p.leg2) {
        const cid2 = LEG1_TO_FUT[p.leg2];
        if (cid2 && tgtFut[cid2]) {
          const dvUnit2 = FUT_DV01_DEF[cid2] || 40;
          const dv2 = (pnlCcy === 'KRW' ? s2 / krwRate : s2) * side2;
          tgtFut[cid2].actual_ct += dv2 / dvUnit2;
          tgtFut[cid2].actual_dv01 += dv2;
          if (!tgtFut[cid2].pos_ids.includes(pid)) tgtFut[cid2].pos_ids.push(pid);
        }
      }
    } else if (cls === 'FX') {
      const c1 = LEG_TO_CCY[p.leg1];
      if (c1 && tgtFx[c1]) {
        tgtFx[c1].actual_usd += side1 * s1;
        tgtFx[c1].unrealized_usd += pnlUsd;
        if (!tgtFx[c1].pos_ids.includes(pid)) tgtFx[c1].pos_ids.push(pid);
      }
      if (p.leg2) {
        const c2 = LEG_TO_CCY[p.leg2];
        if (c2 && tgtFx[c2]) {
          tgtFx[c2].actual_usd += side2 * s2;
          if (!tgtFx[c2].pos_ids.includes(pid)) tgtFx[c2].pos_ids.push(pid);
        }
      }
    }
  }

  return { futActMap: futActual, fxActMap: fxActual, stFutActMap: stFutActual, stFxActMap: stFxActual, openPositions: openList };
}

function todayKst() {
  const p = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  return ['year', 'month', 'day'].map((k) => p.find((x) => x.type === k).value).join('-');
}

const pill = (text, tone = 'neutral') => {
  const map = {
    green: ['rgba(13,148,136,0.14)', '#0d9488'],
    red: ['rgba(220,38,38,0.14)', '#dc2626'],
    amber: ['rgba(217,119,6,0.16)', '#b45309'],
    blue: ['rgba(37,99,235,0.14)', '#2563eb'],
    dark: ['rgba(15,23,42,0.12)', 'var(--ink)'],
    neutral: ['rgba(100,116,139,0.14)', '#64748b'],
  };
  const [bg, fg] = map[tone] || map.neutral;
  return `<span style="display:inline-block;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:700;background:${bg};color:${fg};white-space:nowrap;">${esc(text)}</span>`;
};

function bandPill(st) {
  if (st === 'IN_BAND') return pill('밴드 내 유지 (±15%)', 'green');
  if (st === 'NEW_ORDER') return pill('신규 집행 필요', 'blue');
  if (st === 'REBAL_NEEDED') return pill('리밸런싱 필요', 'amber');
  if (st === 'CLOSE_NEEDED') return pill('청산 필요', 'red');
  return pill('무포지션', 'neutral');
}

const FX_FUT_SPEC = {
  EUR: { code: '6E', mult: 125000, quote: 'XXXUSD', desc: 'CME 125k EUR' },
  GBP: { code: '6B', mult: 62500, quote: 'XXXUSD', desc: 'CME 62.5k GBP' },
  AUD: { code: '6A', mult: 100000, quote: 'XXXUSD', desc: 'CME 100k AUD' },
  NZD: { code: '6N', mult: 100000, quote: 'XXXUSD', desc: 'CME 100k NZD' },
  CAD: { code: '6C', mult: 100000, quote: 'USDXXX', desc: 'CME 100k CAD' },
  JPY: { code: '6J', mult: 12500000, quote: 'USDXXX', desc: 'CME 12.5M JPY' },
  CHF: { code: '6S', mult: 125000, quote: 'USDXXX', desc: 'CME 125k CHF' },
  BRL: { code: '6L', mult: 100000, quote: 'USDXXX', desc: 'CME 100k BRL' },
  MXN: { code: '6M', mult: 500000, quote: 'USDXXX', desc: 'CME 500k MXN' },
  KRW: { code: 'KRX USD', mult: 10000, quote: 'USD_FIXED_INV', desc: 'KRX $10k (역방향)' },
};

function calcFxFut(ccy, signedUsd, spot) {
  const sp = FX_FUT_SPEC[ccy];
  const s = Number(spot);
  if (!sp || !Number.isFinite(s) || s <= 0) return { code: sp?.code || ccy, usdPerCt: 0, ct: 0, desc: sp?.desc || '' };
  let usdPerCt = 0;
  let ct = 0;
  if (sp.quote === 'XXXUSD') {
    usdPerCt = sp.mult * s;
    ct = Math.round(Number(signedUsd || 0) / Math.max(1, usdPerCt));
  } else if (sp.quote === 'USDXXX') {
    usdPerCt = sp.mult / s;
    ct = Math.round(Number(signedUsd || 0) / Math.max(1, usdPerCt));
  } else {
    usdPerCt = sp.mult;
    ct = Math.round(-Number(signedUsd || 0) / Math.max(1, usdPerCt));
  }
  return { code: sp.code, usdPerCt: Math.round(usdPerCt), ct, desc: sp.desc };
}

function liveStatusPill(st) {
  if (st === 'NEW_ENTRY') return pill('오늘 신규', 'green');
  if (st === 'EXIT_ALERT') return pill('청산선 돌파', 'red');
  if (st === 'STOP_ALERT') return pill('손절 경보', 'red');
  if (st === 'TP_REACHED') return pill('익절 도달', 'green');
  if (st === 'TP_NEAR') return pill('익절 초근접', 'green');
  if (st === 'NEAR_EXIT') return pill('청산 임박', 'amber');
  if (st === 'LIVE_BREAK_LONG') return pill('10D 상향돌파', 'green');
  if (st === 'LIVE_BREAK_SHORT') return pill('10D 하향돌파', 'red');
  if (st === 'HOLD' || st === 'OPEN') return pill('보유중', 'blue');
  if (st === 'SIGNAL') return pill('진입신호', 'green');
  if (st && st.startsWith('COOLDOWN')) return pill(st.replace('COOLDOWN', '쿨다운'), 'red');
  if (st === 'BETA_CAP') return pill('베타캡 차단', 'amber');
  if (st === 'NODE_CAP') return pill('통화한도', 'amber');
  if (st === 'S4_PAUSE') return pill('S4 중단', 'red');
  return pill('관찰', 'neutral');
}

function downloadCsv(filename, rows) {
  const text =
    '\ufeff' +
    rows.map((r) => r.map((v) => '"' + String(v ?? '').replaceAll('"', '""') + '"').join(',')).join('\r\n');
  const u = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = u;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(u);
}

export function configureMomentumStrategy(context) {
  ctx = context;
}

function getLinearVolScale() {
  if (selectedSetting !== 'A') return 1.0;
  return customVolM / 0.8;
}

async function fetchActive4ePayload(force = false) {
  const st = ctx?.getState?.();
  const stateKey = `${st?.data_mode || 'live'}|${st?.updated_at || ''}|${(st?.positions || []).length}`;
  if (!force && a4Data && lastStateKey === stateKey) return a4Data;
  loading = true;
  try {
    const res = await ctx.api('/api/active-4e?t=' + Date.now());
    a4Data = res;
    lastStateKey = stateKey;
  } catch (e) {
    try {
      const r = await fetch('./data/active-4e-report.json?t=' + Date.now(), { cache: 'no-store' });
      if (r.ok) a4Data = await r.json();
      else throw e;
    } catch {
      ctx?.toast?.('2엔진 50/50 전략 데이터 조회 실패: ' + e.message);
    }
  } finally {
    loading = false;
  }
  return a4Data;
}

// =========================================================================
// EXECUTION DIALOGS (1-CLICK SYNC TO /api/positions & #book)
// =========================================================================
function openDialogShell(eyebrow, title, subtitle, bodyHtml, submitLabel) {
  const d = $('#position-dialog');
  d.innerHTML = `
    <form id="a4-exec-form" style="min-width:min(640px, 92vw);">
      <div class="eyebrow">${esc(eyebrow)}</div>
      <h2 style="margin:4px 0 6px;">${title}</h2>
      <p class="muted" style="margin:0 0 14px; font-size:12.5px; line-height:1.5;">${subtitle}</p>
      ${bodyHtml}
      <div id="a4-dialog-err" role="alert" class="form-error" hidden></div>
      <div class="dialog-actions" style="margin-top:16px;">
        <button type="button" id="a4-dialog-cancel" class="btn">취소</button>
        <button type="submit" id="a4-dialog-submit" class="btn primary">${esc(submitLabel)}</button>
      </div>
    </form>`;
  $('#a4-dialog-cancel').onclick = () => d.close();
  d.showModal();
  return $('#a4-exec-form');
}

function openTeamSyncDialog() {
  const syncApi = window.fitdSharedSync;
  const st = syncApi ? syncApi.getStatus() : { isLocalServer: true, hasWriteKey: false, localPendingCount: 0 };

  const d = $('#position-dialog');
  if (!d) return;

  const renderModal = (inviteInfo = null, errMsg = '') => {
    const curSt = syncApi ? syncApi.getStatus() : st;
    const isLocal = curSt.isLocalServer;
    const connected = isLocal || curSt.hasWriteKey;

    let bodyHtml = '';
    if (isLocal) {
      const invUrl = inviteInfo?.invite_url || '';
      const invCode = inviteInfo?.sync_code || '';
      bodyHtml = `
        <div style="padding:10px 12px;border-radius:8px;background:rgba(13,148,136,0.10);border:1px solid rgba(13,148,136,0.32);font-size:12.5px;margin-bottom:12px;">
          <b style="color:#0f766e;">메인 데스크 PC · 공유 클라우드 원장 자동 양방향 동기화 중</b><br>
          <span class="muted">저장소: <code>${esc(curSt.owner)}/${esc(curSt.repo)}</code> · 브랜치 <code>${esc(curSt.branch)}</code> · 파일 <code>${esc(curSt.path)}</code></span>
        </div>
        <p style="font-size:12.5px;line-height:1.55;margin:0 0 10px;">
          다른 PC(회사·집·팀원 PC)에서 <b>조회</b>는 별도 설정 없이 GitHub Pages 주소만 열면 바로 보입니다.<br>
          다른 PC에서도 <b>포지션 등록·수정·청산</b>을 하려면 아래 <b>1클릭 초대 링크</b>를 해당 PC 브라우저에서 <b>딱 1회만</b> 열어주세요.
        </p>
        ${
          invUrl
            ? `<label style="display:block;font-size:12px;font-weight:700;margin-bottom:6px;">1클릭 팀원 초대 링크 (열자마자 주소창에서 키 자동 제거 후 브라우저에 안전 저장)
                <div style="display:flex;gap:6px;margin-top:4px;">
                  <input id="ts-invite-url" type="text" readonly value="${esc(invUrl)}" style="flex:1;font-size:11.5px;">
                  <button type="button" class="btn primary" id="ts-copy-url">링크 복사</button>
                </div>
              </label>
              <label style="display:block;font-size:12px;font-weight:700;margin:10px 0 6px;">또는 동기화 코드 (직접 붙여넣기용)
                <div style="display:flex;gap:6px;margin-top:4px;">
                  <input id="ts-sync-code" type="text" readonly value="${esc(invCode)}" style="flex:1;font-size:11.5px;">
                  <button type="button" class="btn quiet" id="ts-copy-code">코드 복사</button>
                </div>
              </label>`
            : `<div class="muted" style="font-size:12px;margin-bottom:10px;">초대 링크를 불러오는 중...</div>`
        }
        <div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn quiet" id="ts-server-pull-now">지금 원격 원장 동기화</button>
        </div>
      `;
    } else if (connected) {
      const shareInv = syncApi.buildShareInviteFromBrowser();
      bodyHtml = `
        <div style="padding:10px 12px;border-radius:8px;background:rgba(13,148,136,0.10);border:1px solid rgba(13,148,136,0.32);font-size:12.5px;margin-bottom:12px;">
          <b style="color:#0f766e;">팀 공유 클라우드 원장 연결됨 (모든 PC 실시간 공유)</b><br>
          <span class="muted">이 브라우저에서 등록·수정·청산한 포지션은 즉시 <code>${esc(curSt.owner)}/${esc(curSt.repo)}@${esc(curSt.branch)}</code>에 저장되어 모든 PC에 공유됩니다.</span>
          ${curSt.lastRemoteAt ? `<br><span class="muted">최근 원장 갱신: ${esc(String(curSt.lastRemoteAt).replace('T', ' ').slice(0, 19))} · 보유 ${curSt.lastRemoteOpen}건</span>` : ''}
        </div>
        ${
          curSt.localPendingCount > 0
            ? `<div style="padding:10px 12px;border-radius:8px;background:rgba(217,119,6,0.12);border:1px solid rgba(217,119,6,0.35);font-size:12.5px;margin-bottom:12px;">
                이 브라우저에 이전 임시 저장 포지션 <b>${curSt.localPendingCount}건</b>이 남아 있습니다. 아래 버튼으로 공용 원장에 한 번에 올릴 수 있습니다.
                <div style="margin-top:8px;">
                  <button type="button" class="btn primary" id="ts-upload-local">임시 포지션 ${curSt.localPendingCount}건 공용 원장에 올리기</button>
                </div>
              </div>`
            : ''
        }
        ${
          shareInv
            ? `<label style="display:block;font-size:12px;font-weight:700;margin-bottom:8px;">다른 PC / 팀원용 1클릭 초대 링크
                <div style="display:flex;gap:6px;margin-top:4px;">
                  <input id="ts-invite-url" type="text" readonly value="${esc(shareInv.invite_url)}" style="flex:1;font-size:11.5px;">
                  <button type="button" class="btn quiet" id="ts-copy-url">링크 복사</button>
                </div>
              </label>`
            : ''
        }
        <div style="margin-top:12px;display:flex;gap:8px;justify-content:space-between;align-items:center;">
          <button type="button" class="btn quiet" id="ts-force-pull">원격 원장 즉시 새로고침</button>
          <button type="button" class="btn quiet" id="ts-disconnect" style="color:#dc2626;">이 브라우저 쓰기 연결 해제</button>
        </div>
      `;
    } else {
      bodyHtml = `
        <div style="padding:10px 12px;border-radius:8px;background:rgba(37,99,235,0.09);border:1px solid rgba(37,99,235,0.30);font-size:12.5px;margin-bottom:12px;">
          <b style="color:#1d4ed8;">공유 원장 조회 전용 모드</b><br>
          <span class="muted">다른 PC에서 공용 원장에 등록한 포지션은 지금도 자동 조회됩니다. 이 PC에서도 직접 등록·수정해서 팀 전체에 공유하려면 아래에 초대 링크 또는 동기화 코드를 한 번만 입력하세요.</span>
        </div>
        <label style="display:block;font-size:12px;font-weight:700;margin-bottom:8px;">초대 링크 / 동기화 코드 / GitHub 토큰
          <textarea id="ts-input-key" rows="3" placeholder="메인 PC에서 복사한 초대 링크(https://...#...&sync_key=...) 또는 동기화 코드 / 토큰(ghp_...)을 붙여넣으세요" style="width:100%;margin-top:4px;font-size:12px;"></textarea>
        </label>
        <label style="display:block;font-size:12px;font-weight:700;margin-bottom:8px;">기기 별칭 (선택 · 예: 회사PC, 집PC, 홍길동)
          <input id="ts-device-label" type="text" placeholder="예: 회사PC" value="${esc(curSt.deviceLabel || '')}" style="width:100%;margin-top:4px;">
        </label>
        <div style="margin-top:10px;">
          <button type="button" class="btn primary" id="ts-connect-btn">공용 원장 쓰기 연결</button>
        </div>
      `;
    }

    d.innerHTML = `<form id="team-sync-form" style="max-width:560px;">
      <div class="eyebrow">TEAM CLOUD LEDGER SYNC</div>
      <h2 style="margin:2px 0 10px;">팀 공유 클라우드 포지션 원장</h2>
      ${bodyHtml}
      ${errMsg ? `<div class="form-error" style="margin-top:10px;">${esc(errMsg)}</div>` : ''}
      <div class="dialog-actions" style="margin-top:16px;">
        <button type="button" id="ts-close" class="btn">닫기</button>
      </div>
    </form>`;

    $('#ts-close').onclick = () => d.close();
    const copyUrlBtn = $('#ts-copy-url');
    if (copyUrlBtn) {
      copyUrlBtn.onclick = async () => {
        const v = $('#ts-invite-url')?.value || '';
        try { await navigator.clipboard.writeText(v); ctx.toast('팀원 초대 링크를 클립보드에 복사했습니다.'); }
        catch (e) { $('#ts-invite-url')?.select(); document.execCommand('copy'); ctx.toast('초대 링크를 복사했습니다.'); }
      };
    }
    const copyCodeBtn = $('#ts-copy-code');
    if (copyCodeBtn) {
      copyCodeBtn.onclick = async () => {
        const v = $('#ts-sync-code')?.value || '';
        try { await navigator.clipboard.writeText(v); ctx.toast('동기화 코드를 복사했습니다.'); }
        catch (e) { $('#ts-sync-code')?.select(); document.execCommand('copy'); ctx.toast('동기화 코드를 복사했습니다.'); }
      };
    }
    const srvPullBtn = $('#ts-server-pull-now');
    if (srvPullBtn) {
      srvPullBtn.onclick = async () => {
        srvPullBtn.disabled = true;
        try {
          const r = await fetch('/api/shared-ledger-sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ push_local: true }) });
          const j = await r.json();
          if (!r.ok || !j.ok) throw new Error(j.reason || j.error || '동기화 실패');
          ctx.toast(`공유 원장 동기화 완료 (보유 ${j.open_count}건 / 전체 ${j.total_count}건)`);
          lastStateKey = null;
          await ctx.onChange(true);
          d.close();
        } catch (e) {
          renderModal(inviteInfo, e.message);
        } finally {
          srvPullBtn.disabled = false;
        }
      };
    }
    const connectBtn = $('#ts-connect-btn');
    if (connectBtn && syncApi) {
      connectBtn.onclick = async () => {
        connectBtn.disabled = true;
        try {
          const rawKey = $('#ts-input-key')?.value || '';
          const devLbl = $('#ts-device-label')?.value || '';
          await syncApi.connectWithInput(rawKey, devLbl);
          ctx.toast('팀 공유 클라우드 원장에 연결되었습니다! 이제 등록·수정 내역이 모든 PC에 실시간 공유됩니다.');
          lastStateKey = null;
          await ctx.onChange(true);
          renderModal(null, '');
        } catch (e) {
          renderModal(null, e.message);
        } finally {
          connectBtn.disabled = false;
        }
      };
    }
    const upLocalBtn = $('#ts-upload-local');
    if (upLocalBtn && syncApi) {
      upLocalBtn.onclick = async () => {
        upLocalBtn.disabled = true;
        try {
          const r = await syncApi.uploadLocalPositions();
          ctx.toast(`브라우저 임시 포지션 ${r.uploaded}건을 팀 공유 원장에 업로드했습니다! 이제 모든 PC에서 보입니다.`);
          lastStateKey = null;
          await ctx.onChange(true);
          d.close();
        } catch (e) {
          renderModal(null, e.message);
        } finally {
          upLocalBtn.disabled = false;
        }
      };
    }
    const forcePullBtn = $('#ts-force-pull');
    if (forcePullBtn && syncApi) {
      forcePullBtn.onclick = async () => {
        forcePullBtn.disabled = true;
        try {
          await syncApi.fetchSharedLedger(true);
          ctx.toast('원격 공유 원장을 새로 불러왔습니다.');
          lastStateKey = null;
          await ctx.onChange(true);
          d.close();
        } catch (e) {
          renderModal(null, e.message);
        } finally {
          forcePullBtn.disabled = false;
        }
      };
    }
    const discBtn = $('#ts-disconnect');
    if (discBtn && syncApi) {
      discBtn.onclick = () => {
        syncApi.disconnect();
        ctx.toast('이 브라우저의 쓰기 연결을 해제했습니다 (조회 전용으로 전환).');
        renderModal(null, '');
      };
    }
  };

  renderModal(null, '');
  d.showModal();

  if (st.isLocalServer) {
    fetch('/api/shared-sync-invite', { cache: 'no-store' })
      .then((r) => r.json())
      .then((j) => {
        if (j && j.ok) renderModal(j, '');
        else renderModal(null, j?.error || '초대 링크를 생성할 수 없습니다.');
      })
      .catch((e) => renderModal(null, e.message));
  }
}

function openFuturesOrderDialog(cid, suggestedSignedCt, engineTag = 'MAIN-E1', strategyOverride = 'MOMENTUM') {
  const lo = a4Data?.live_overlay || {};
  const fq = lo.fut_quotes?.[cid];
  const e1r = (a4Data?.live_engines?.e1_rows || []).find((x) => x.cid === cid);
  if (!fq) return;
  const isStUxy = strategyOverride === 'SHORT_TERM_UXY_3B';
  const sideInit = suggestedSignedCt < 0 ? -1 : 1;
  const absCt = Math.max(1, Math.round(Math.abs(suggestedSignedCt || 10)));
  const livePx = Number(fq.live_px || 100);
  const vol60 = Number(fq.vol60 || 0.12);
  const stopPxInit = Number((livePx - sideInit * (isStUxy ? 3.5 : 7.0) * vol60).toFixed(4));
  const trailPxInit = Number((livePx - sideInit * 8.0 * vol60).toFixed(4));
  const yldInit = Number(fq.live_yield_pct || 4.0);

  const form = openDialogShell(
    isStUxy ? 'SHORT-TERM TACTICAL BOOK · UXY 3B EXECUTION' : 'MAIN 7:3 DYNAMIC BOOK · FUTURES EXECUTION',
    `${isStUxy ? '단기 전술북 (UXY 3B) 체결 등록' : '국채선물 체결 등록'} · ${esc(fq.name)} (${esc(fq.contract)})`,
    isStUxy
      ? '<b>단기 전술북(SHORT_TERM_UXY_3B)</b>으로 분리 등록되어 메인 북 UXY 포지션과 섞이지 않고 별도 손익·평단이 추적됩니다.'
      : '실제 체결한 계약수와 선물 가격을 입력하면 <b>포지션 모니터(#book)</b>에 즉시 반영되고 모델 vs 실보유 주문표가 자동 동기화됩니다.',
    `
    <div style="background:var(--panel2);border:1px solid var(--line);border-radius:10px;padding:10px 12px;margin-bottom:12px;display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;font-size:12.5px;">
      <div>실시간 BBG가: <b>${fmtNum(livePx, 4)}</b> (${fmtSigned(fq.chg_bp, 1)}bp) · 1σ <b>${fmtNum(fq.vol60_bp, 1)}bp</b> · ${isStUxy ? '청산: 글로벌 5/6 이탈 또는 CTA ±0.25 붕괴' : `7σ 참고폭 <b>${fmtNum(fq.stop7_bp, 1)}bp</b>`}</div>
      <div>계약당 DV01: <b>$${fmtNum(fq.dv01_ct, 0)}/bp</b></div>
    </div>
    <div class="form-grid">
      <label>체결일
        <input id="f-date" type="date" value="${esc(lo.live_date || todayKst())}" max="${todayKst()}" required>
      </label>
      <label>방향
        <select id="f-side">
          <option value="-1" ${sideInit < 0 ? 'selected' : ''}>채권 SHORT (매도 · 금리 상승)</option>
          <option value="1" ${sideInit > 0 ? 'selected' : ''}>채권 LONG (매수 · 금리 하락)</option>
        </select>
      </label>
      <label>체결 계약수 (Contracts)
        <input id="f-ct" type="number" min="1" max="5000" step="1" value="${absCt}" required>
      </label>
      <label>체결 선물가격 (${esc(fq.contract)} · BBG ${esc(fmtFutPx(cid, livePx, 3))})
        <input id="f-px" type="number" step="any" value="${livePx}" required>
      </label>
      <label>대응 현물금리 (%)
        <input id="f-yld" type="number" step="any" value="${yldInit}" required>
      </label>
      <label>${isStUxy ? '비상 참고 선물가 (3.5σ)' : '7σ 참고 선물가'}
        <input id="f-stop" type="number" step="any" value="${stopPxInit}" required>
      </label>
    </div>
    <div id="f-preview" style="margin:10px 0;padding:8px 12px;background:var(--panel2);border-radius:8px;font-size:12.5px;font-weight:700;"></div>
    <label>메모
      <textarea id="f-notes" rows="2">${isStUxy ? `단기 전술북 (${esc(engineTag)} · ${esc(stTier)}) · ${esc(fq.contract)} ${sideInit < 0 ? 'SHORT' : 'LONG'} ${absCt}ct 체결 (±15% 데드밴드)` : `메인 7:3 동적 (${esc(engineTag)}) · ${esc(fq.contract)} ${sideInit < 0 ? 'SHORT' : 'LONG'} ${absCt}ct 체결 (8σ 트레일 참고 ${trailPxInit})`}</textarea>
    </label>`,
    isStUxy ? '단기 전술북 체결 확정 (#book 등록)' : '체결 확정 및 #book 등록'
  );

  const upd = () => {
    const c = Math.max(1, Math.round(Number($('#f-ct').value) || 1));
    const dv = c * fq.dv01_ct;
    const stopUsd = dv * (fq.stop7_bp || 35);
    $('#f-preview').innerHTML = `등록 규모: <b>${c}계약 (${esc(fq.contract)})</b> · DV01 <b>$${fmtNum(dv, 0)}/bp</b> · ${isStUxy ? '전략 태그 <b>SHORT_TERM_UXY_3B</b> (메인 북 분리)' : `7σ 참고 변동폭 약 <b>$${fmtNum(stopUsd, 0)}</b>`}`;
  };
  $('#f-ct').oninput = upd;
  $('#f-side').onchange = () => {
    const s = Number($('#f-side').value);
    const p = Number($('#f-px').value) || livePx;
    $('#f-stop').value = (p - s * (isStUxy ? 3.5 : 7.0) * vol60).toFixed(4);
  };
  upd();

  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('#a4-dialog-submit');
    btn.disabled = true;
    try {
      const c = Math.max(1, Math.round(Number($('#f-ct').value) || 1));
      const side1 = Number($('#f-side').value);
      const eurNow = getLiveEurUsd(lo);
      const ptVal = cid === 'TU' ? 2000 : 1000;
      const fxRate = cid === 'DU' || cid === 'OE' || cid === 'RX' ? eurNow : 1.0;
      const res = await ctx.api('/api/positions', {
        action: 'manual_open',
        shape: 'SINGLE',
        strategy: strategyOverride,
        pricing_mode: 'FUTURES',
        core_id: cid,
        leg1: fq.leg1,
        contract: fq.contract,
        side1,
        contracts: c,
        point_value: ptVal,
        fx_rate: Number(fxRate.toFixed(5)),
        rates_currency: 'USD',
        total_dv01_usd: Math.round(c * (fq.dv01_ct || FUT_DV01_DEF[cid] || 40)),
        signal_date: isStUxy ? (lo.base_as_of || '') : (e1r?.open?.signal_date || ''),
        entry_date: $('#f-date').value,
        entry_futures_px: Number($('#f-px').value),
        quote1: Number($('#f-yld').value),
        stop_futures_px: Number($('#f-stop').value),
        stage: isStUxy ? 'TACTICAL_3B' : (e1r?.open?.stage === 1 ? 'STAGE_1_SCOUT' : 'STAGE_2_MAIN'),
        stage_label: isStUxy ? `단기 전술북 UXY 3B (${c}계약)` : `메인 7:3 ${engineTag} (${c}계약)`,
        notes: $('#f-notes').value,
      });
      $('#position-dialog').close();
      const msg = res?.merged
        ? `${fq.contract} ${side1 < 0 ? 'SHORT' : 'LONG'} +${c}계약 기존 포지션 합산 완료 (평단 자동 갱신)`
        : res?.netted
        ? `${fq.contract} 반대 방향 ${c}계약 자동 상계 처리 완료`
        : `${fq.contract} ${side1 < 0 ? 'SHORT' : 'LONG'} ${c}계약 등록 완료 (#book 동기화)`;
      ctx.toast(msg);
      lastStateKey = null;
      await ctx.onChange(true);
    } catch (err) {
      const er = $('#a4-dialog-err');
      er.textContent = err.message;
      er.hidden = false;
    } finally {
      btn.disabled = false;
    }
  };
}

function openFxOrderDialog({ mode = 'SINGLE', ccy1, ccy2 = null, side1 = 1, side2 = -1, mio1 = 1.0, mio2 = 1.0, strategy = 'ACTIVE_2E_FX4', label = '', signalDate = '' }) {
  const lo = a4Data?.live_overlay || {};
  const q1 = lo.fx_quotes?.[ccy1] || {};
  const q2 = ccy2 ? (lo.fx_quotes?.[ccy2] || {}) : null;
  const isPair = mode === 'PAIR' && ccy2;
  const px1 = Number(q1.fitd_quote || q1.live_spot || 1.0);
  const px2 = isPair ? Number(q2.fitd_quote || q2.live_spot || 1.0) : null;

  const f1 = calcFxFut(ccy1, side1 * mio1 * 1e6, q1.live_spot);
  const f2 = isPair ? calcFxFut(ccy2, side2 * mio2 * 1e6, q2.live_spot) : null;
  const form = openDialogShell(
    isPair ? '2-ENGINE 50/50 · FX4 PAIR EXECUTION' : '2-ENGINE 50/50 · FX NET EXECUTION',
    isPair ? `FX4 페어 체결 등록 · ${esc(ccy1)}/${esc(ccy2)}` : `FX 통화 체결 등록 · ${esc(ccy1)} (vs USD)`,
    '실제 체결 명목금액(USD mio)과 환율을 입력하면 <b>포지션 모니터(#book)</b>에 등록되어 모델 vs 실보유 델타에 즉시 반영됩니다.',
    `
    <div style="background:var(--panel2);border:1px solid var(--line);border-radius:10px;padding:10px 12px;margin-bottom:12px;font-size:12.5px;line-height:1.55;">
      <div>실시간 BBG 스팟: <b>${esc(ccy1)} ${fmtNum(q1.live_spot, 4)}</b> (${fmtSigned(q1.chg_pct, 2)}%)${isPair ? ` · <b>${esc(ccy2)} ${fmtNum(q2.live_spot, 4)}</b> (${fmtSigned(q2.chg_pct, 2)}%)` : ''}</div>
      <div style="color:#0d9488;font-weight:700;margin-top:3px;">FX 선물 환산: ${esc(f1.code)} ${fmtSigned(f1.ct, 0)} ct (1계약 약 $${fmtNum(f1.usdPerCt, 0)})${isPair && f2 ? ` / ${esc(f2.code)} ${fmtSigned(f2.ct, 0)} ct (1계약 약 $${fmtNum(f2.usdPerCt, 0)})` : ''}</div>
    </div>
    <div class="form-grid">
      <label>체결일
        <input id="fx-date" type="date" value="${esc(lo.live_date || todayKst())}" max="${todayKst()}" required>
      </label>
      <label>전략 태그
        <input id="fx-strat" type="text" value="${esc(strategy)}" required>
      </label>
      <label>${esc(ccy1)} 방향
        <select id="fx-s1">
          <option value="1" ${side1 > 0 ? 'selected' : ''}>LONG ${esc(ccy1)}</option>
          <option value="-1" ${side1 < 0 ? 'selected' : ''}>SHORT ${esc(ccy1)}</option>
        </select>
      </label>
      <label>${esc(ccy1)} 명목금액 (USD mio)
        <input id="fx-m1" type="number" min="0.01" max="50" step="0.01" value="${Math.max(0.05, Math.abs(mio1)).toFixed(2)}" required>
      </label>
      <label>${esc(ccy1)} 진입 기준가 (USD/1단위)
        <input id="fx-q1" type="number" step="any" value="${px1}" required>
      </label>
      ${isPair ? `
      <label>${esc(ccy2)} 방향
        <select id="fx-s2">
          <option value="1" ${side2 > 0 ? 'selected' : ''}>LONG ${esc(ccy2)}</option>
          <option value="-1" ${side2 < 0 ? 'selected' : ''}>SHORT ${esc(ccy2)}</option>
        </select>
      </label>
      <label>${esc(ccy2)} 명목금액 (USD mio)
        <input id="fx-m2" type="number" min="0.01" max="50" step="0.01" value="${Math.max(0.05, Math.abs(mio2)).toFixed(2)}" required>
      </label>
      <label>${esc(ccy2)} 진입 기준가 (USD/1단위)
        <input id="fx-q2" type="number" step="any" value="${px2}" required>
      </label>` : ''}
    </div>
    <label style="margin-top:10px;display:block;">메모
      <textarea id="fx-notes" rows="2">${esc(label || `2엔진 50/50 · ${isPair ? `${ccy1}/${ccy2}` : ccy1} 체결`)}</textarea>
    </label>`,
    'FX 체결 확정 및 #book 등록'
  );

  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('#a4-dialog-submit');
    btn.disabled = true;
    try {
      const res = await ctx.api('/api/positions', {
        action: 'manual_open',
        shape: isPair ? 'PAIR' : 'SINGLE',
        strategy: $('#fx-strat').value.trim() || strategy,
        leg1: q1.leg_id,
        leg2: isPair ? q2.leg_id : null,
        side1: Number($('#fx-s1').value),
        side2: isPair ? Number($('#fx-s2').value) : 0,
        mio1: Number($('#fx-m1').value),
        mio2: isPair ? Number($('#fx-m2').value) : 0,
        quote1: Number($('#fx-q1').value),
        quote2: isPair ? Number($('#fx-q2').value) : null,
        signal_date: signalDate || '',
        entry_date: $('#fx-date').value,
        notes: $('#fx-notes').value,
      });
      $('#position-dialog').close();
      const fxNm = isPair ? `${ccy1}/${ccy2}` : ccy1;
      ctx.toast(
        res?.merged
          ? `${fxNm} 기존 포지션 합산 완료 (평단 자동 갱신)`
          : res?.netted
          ? `${fxNm} 반대 방향 자동 상계 처리 완료`
          : `${fxNm} FX 포지션 등록 완료 (#book 동기화)`
      );
      lastStateKey = null;
      await ctx.onChange(true);
    } catch (err) {
      const er = $('#a4-dialog-err');
      er.textContent = err.message;
      er.hidden = false;
    } finally {
      btn.disabled = false;
    }
  };
}

function openClosePositionDialog(pos) {
  if (!pos) return;
  const lo = a4Data?.live_overlay || {};
  const isFut = pos.asset_class === 'Rates' && pos.contracts > 0;
  const fq = pos.core_id ? lo.fut_quotes?.[pos.core_id] : null;
  const form = openDialogShell(
    'POSITION CLOSE · #BOOK SYNC',
    `보유 포지션 청산 · ${esc(pos.name)}`,
    '전량 또는 부분 청산 비율을 선택하면 실현손익이 자동 정산되어 포지션 모니터(#book)에 반영됩니다.',
    `
    <div style="background:var(--panel2);border:1px solid var(--line);border-radius:10px;padding:10px 12px;margin-bottom:12px;font-size:12.5px;">
      현재 전략: <b>${esc(pos.strategy)}</b> · 진입일 <b>${esc(pos.entry_date || '—')}</b> · 현재 미실현 <b class="${clsVal(pos.unrealized_usd)}">${fmtUsd(pos.unrealized_usd)}</b>
    </div>
    <div class="form-grid">
      <label>청산일
        <input id="cl-date" type="date" value="${esc(lo.live_date || todayKst())}" max="${todayKst()}" required>
      </label>
      <label>청산 비율 (%)
        <select id="cl-pct">
          <option value="100" selected>100% 전량 청산</option>
          <option value="50">50% 부분 청산</option>
          <option value="25">25% 일부 축소</option>
        </select>
      </label>
      ${isFut && fq ? `
      <label>청산 체결 선물가 (${esc(fq.contract)} · BBG ${esc(fmtFutPx(pos.core_id, fq.live_px, 3))})
        <input id="cl-fpx" type="number" step="any" value="${fq.live_px}" required>
      </label>` : ''}
    </div>
    <label style="margin-top:10px;display:block;">청산 메모
      <textarea id="cl-notes" rows="2">2엔진 50/50 운용 콕핏에서 청산 집행</textarea>
    </label>`,
    '청산 확정'
  );

  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('#a4-dialog-submit');
    btn.disabled = true;
    try {
      const pctNum = Number($('#cl-pct').value);
      const payload = {
        action: 'manual_close',
        id: pos.id,
        trade_date: $('#cl-date').value,
        percent: pctNum,
        close_fraction: pctNum / 100,
        notes: $('#cl-notes').value,
      };
      if (isFut && $('#cl-fpx')) payload.exit_futures_px = Number($('#cl-fpx').value);
      await ctx.api('/api/positions', payload);
      $('#position-dialog').close();
      ctx.toast(`${pos.name} 청산 완료 (#book 동기화)`);
      lastStateKey = null;
      await ctx.onChange(true);
    } catch (err) {
      const er = $('#a4-dialog-err');
      er.textContent = err.message;
      er.hidden = false;
    } finally {
      btn.disabled = false;
    }
  };
}

function openEditPositionDialog(pos) {
  if (!pos) return;
  const lo = a4Data?.live_overlay || {};
  const isRates = pos.asset_class === 'Rates';
  const cid = pos.core_id || LEG1_TO_FUT[pos.leg1] || null;
  const fq = cid ? lo.fut_quotes?.[cid] : null;
  const form = openDialogShell(
    'POSITION EDIT · ENTRY & SIZE RECONCILE',
    `보유 포지션 평단·수량 교정 · ${esc(pos.name)}`,
    '실제 브로커 체결 평단·계약수·월물 코드를 직접 교정하면 <code>#book</code>, <code>lots</code>, 실시간 미실현 손익이 즉시 일치하도록 재정렬됩니다.',
    isRates
      ? `
      <div style="background:var(--panel2);border:1px solid var(--line);border-radius:10px;padding:10px 12px;margin-bottom:12px;font-size:12px;">
        현재 실시간 BBG (${esc(fq?.contract || pos.contract || cid)}): <b>${esc(fmtFutPx(cid, fq?.live_px, 3))}</b> (${fmtNum(fq?.live_px, 4)}) · 1계약 DV01 <b>$${fmtNum(fq?.dv01_ct || FUT_DV01_DEF[cid] || 40, 0)}/bp</b>
      </div>
      <div class="form-grid">
        <label>월물 코드 (예: ${esc(fq?.contract || (cid + 'H27'))})
          <input id="ed-contract" type="text" value="${esc(pos.contract || fq?.contract || (cid ? cid + 'H27' : ''))}" required>
        </label>
        <label>실보유 계약수 (절대값)
          <input id="ed-ct" type="number" min="1" max="5000" step="1" value="${Math.max(1, Math.round(pos.contracts || 1))}" required>
        </label>
        <label>진입 평균 선물가 (십진수 · BBG ${fmtNum(fq?.live_px, 4)})
          <input id="ed-fpx" type="number" step="any" value="${pos.entry_futures_px ?? fq?.live_px ?? ''}" required>
        </label>
        <label>대응 진입 금리 (%)
          <input id="ed-q1" type="number" step="any" value="${pos.average_entry_quote1 || fq?.live_yield_pct || ''}" required>
        </label>
        <label>진입일
          <input id="ed-date" type="date" value="${esc(pos.entry_date || todayKst())}" max="${todayKst()}" required>
        </label>
      </div>
      <label style="margin-top:10px;display:block;">교정 메모
        <textarea id="ed-notes" rows="2">${esc(pos.notes || '브로커 체결 기준 평단·계약수 교정')}</textarea>
      </label>`
      : `
      <div class="form-grid">
        <label>Leg1 명목금액 (USD mio)
          <input id="ed-m1" type="number" min="0.01" max="50" step="0.01" value="${(Math.abs(pos.current_leg1_size || 0) / 1e6).toFixed(2)}" required>
        </label>
        <label>Leg1 진입 환율
          <input id="ed-q1" type="number" step="any" value="${pos.average_entry_quote1 || ''}" required>
        </label>
        ${pos.leg2 ? `
        <label>Leg2 명목금액 (USD mio)
          <input id="ed-m2" type="number" min="0.01" max="50" step="0.01" value="${(Math.abs(pos.current_leg2_size || 0) / 1e6).toFixed(2)}" required>
        </label>
        <label>Leg2 진입 환율
          <input id="ed-q2" type="number" step="any" value="${pos.average_entry_quote2 || ''}" required>
        </label>` : ''}
        <label>진입일
          <input id="ed-date" type="date" value="${esc(pos.entry_date || todayKst())}" max="${todayKst()}" required>
        </label>
      </div>
      <label style="margin-top:10px;display:block;">교정 메모
        <textarea id="ed-notes" rows="2">${esc(pos.notes || '브로커 체결 기준 FX 평단·금액 교정')}</textarea>
      </label>`,
    '평단·수량 교정 저장'
  );

  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('#a4-dialog-submit');
    btn.disabled = true;
    try {
      const payload = {
        action: 'manual_edit',
        id: pos.id,
        trade_date: todayKst(),
        entry_date: $('#ed-date').value,
        quote1: Number($('#ed-q1').value),
        notes: $('#ed-notes').value,
      };
      if (isRates) {
        payload.contract = $('#ed-contract').value.trim().toUpperCase();
        payload.contracts = Math.max(1, Math.round(Number($('#ed-ct').value) || 1));
        payload.entry_futures_px = Number($('#ed-fpx').value);
      } else {
        payload.mio1 = Number($('#ed-m1').value);
        if (pos.leg2) {
          payload.mio2 = Number($('#ed-m2').value);
          payload.quote2 = Number($('#ed-q2').value);
        }
      }
      await ctx.api('/api/positions', payload);
      $('#position-dialog').close();
      ctx.toast(`${pos.name} 평단·수량 교정 완료 (#book 동기화)`);
      lastStateKey = null;
      await ctx.onChange(true);
    } catch (err) {
      const er = $('#a4-dialog-err');
      er.textContent = err.message;
      er.hidden = false;
    } finally {
      btn.disabled = false;
    }
  };
}

function openRollFuturesDialog(pos) {
  if (!pos || pos.asset_class !== 'Rates') return;
  const lo = a4Data?.live_overlay || {};
  const cid = pos.core_id || LEG1_TO_FUT[pos.leg1];
  const fq = cid ? lo.fut_quotes?.[cid] : null;
  const oldCt = Math.max(1, Math.round(pos.contracts || 1));
  const oldEp = Number(pos.entry_futures_px || fq?.live_px || 100);
  const newDefContract = fq?.contract || (cid ? cid + 'H27' : '');
  const pvUsd = Number(fq?.pv_usd || (cid === 'DU' || cid === 'OE' || cid === 'RX' ? 1000 * getLiveEurUsd(lo) : FUT_PV_USD[cid]) || 1000);

  const form = openDialogShell(
    'FUTURES QUARTERLY ROLLOVER',
    `국채선물 만기 롤오버 · ${esc(pos.name)}`,
    '구월물 청산 손익을 실현손익으로 정확히 확정하고, 신월물 진입가로 평단을 교체해 <b>롤 갭(캘린더 스프레드)에 의한 손익 왜곡을 차단</b>합니다.',
    `
    <div style="background:var(--panel2);border:1px solid var(--line);border-radius:10px;padding:10px 12px;margin-bottom:12px;font-size:12px;line-height:1.55;">
      <div>현재 보유: <b>${esc(pos.contract || cid)} ${pos.side1 < 0 ? 'SHORT' : 'LONG'} ${oldCt}계약</b> · 구월물 평단 <b>${esc(fmtFutPx(cid, oldEp, 3))}</b> (${fmtNum(oldEp, 4)})</div>
      <div>실시간 신월물 BBG: <b>${esc(newDefContract)} ${esc(fmtFutPx(cid, fq?.live_px, 3))}</b> (${fmtNum(fq?.live_px, 4)}) · 1pt = <b>$${fmtNum(pvUsd, 0)}</b></div>
    </div>
    <div class="form-grid">
      <label>롤오버 실행일
        <input id="rl-date" type="date" value="${esc(lo.live_date || todayKst())}" max="${todayKst()}" required>
      </label>
      <label>신월물 코드
        <input id="rl-newc" type="text" value="${esc(newDefContract)}" required>
      </label>
      <label>구월물 청산 체결가 (십진수)
        <input id="rl-oldpx" type="number" step="any" value="${fq?.prev_px ?? oldEp}" required>
      </label>
      <label>신월물 진입 체결가 (십진수)
        <input id="rl-newpx" type="number" step="any" value="${fq?.live_px ?? oldEp}" required>
      </label>
      <label>유지 계약수
        <input id="rl-ct" type="number" min="1" max="5000" step="1" value="${oldCt}" required>
      </label>
    </div>
    <div id="rl-preview" style="margin:10px 0;padding:8px 12px;background:var(--panel2);border-radius:8px;font-size:12px;font-weight:700;"></div>
    <label>메모
      <textarea id="rl-notes" rows="2">${esc(pos.contract || cid)} → ${esc(newDefContract)} 만기 롤오버</textarea>
    </label>`,
    '롤오버 확정 및 평단 교체'
  );

  const upd = () => {
    const opx = Number($('#rl-oldpx').value || 0);
    const npx = Number($('#rl-newpx').value || 0);
    const c = Math.max(1, Math.round(Number($('#rl-ct').value) || oldCt));
    const sp = npx - opx;
    const rlPnl = pos.side1 * (opx - oldEp) * c * pvUsd;
    $('#rl-preview').innerHTML = `구월물 확정 손익: <b class="${clsVal(rlPnl)}">${fmtUsd(rlPnl)}</b> · 롤 스프레드(신−구): <b>${fmtSigned(sp, 4)}pt</b> → 신월물 평단 <b>${fmtNum(npx, 4)}</b>`;
  };
  $('#rl-oldpx').oninput = upd;
  $('#rl-newpx').oninput = upd;
  $('#rl-ct').oninput = upd;
  upd();

  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('#a4-dialog-submit');
    btn.disabled = true;
    try {
      await ctx.api('/api/positions', {
        action: 'roll_futures',
        id: pos.id,
        trade_date: $('#rl-date').value,
        new_contract: $('#rl-newc').value.trim().toUpperCase(),
        old_exit_px: Number($('#rl-oldpx').value),
        new_entry_px: Number($('#rl-newpx').value),
        contracts: Math.max(1, Math.round(Number($('#rl-ct').value) || oldCt)),
        quote1: fq?.live_yield_pct || pos.average_entry_quote1,
        notes: $('#rl-notes').value,
      });
      $('#position-dialog').close();
      ctx.toast(`${pos.name} → ${$('#rl-newc').value.trim().toUpperCase()} 롤오버 완료 (#book 동기화)`);
      lastStateKey = null;
      await ctx.onChange(true);
    } catch (err) {
      const er = $('#a4-dialog-err');
      er.textContent = err.message;
      er.hidden = false;
    } finally {
      btn.disabled = false;
    }
  };
}

// =========================================================================
// CHARTS (5Y EQUITY CURVE & TOP 8 ANALOG 60D TRAJECTORIES)
// =========================================================================
function renderMonthlyEquitySvg(data, activeKey) {
  const ct = getChartTheme();
  const ink = ct.ink || '#0f172a';
  const mA = data.settings.A.monthly_5y || [];
  const mB = data.settings.B.monthly_5y || [];
  const mC = data.settings.C.monthly_5y || [];
  if (!mA.length) return '<div class="empty">월간 시계열 데이터가 없습니다.</div>';

  const n = mA.length;
  const vals = [...mA.map((r) => r.cum), ...mB.map((r) => r.cum), ...mC.map((r) => r.cum), 0];
  const lo = Math.min(0, ...vals);
  const hi = Math.max(1000000, ...vals);
  const w = 1040, h = 285, padL = 82, padR = 24, padT = 38, padB = 34;
  const x = (i) => padL + (i * (w - padL - padR)) / Math.max(1, n - 1);
  const y = (v) => padT + ((hi - v) / Math.max(1, hi - lo)) * (h - padT - padB);
  const makePath = (arr) => arr.map((r, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(r.cum).toFixed(1)}`).join(' ');
  const ticks = [lo, lo + (hi - lo) * 0.25, lo + (hi - lo) * 0.5, lo + (hi - lo) * 0.75, hi];

  const mainArr = data.settings[activeKey].monthly_5y;
  const styles = {
    A: { col: '#0d9488', lbl: '세팅 A · 메인 7:3 동적배분 (추천 · Vol $0.8M)' },
    B: { col: '#2563eb', lbl: '세팅 B ★ · 통합 북 (메인 $0.8M + 단기 $0.2M)' },
    C: { col: '#94a3b8', lbl: '세팅 C · 기존 50/50 고정 비교 (Vol $0.8M)' },
  };

  return `<svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto;display:block;" role="img" aria-label="최근 5년 누적 손익 곡선">
    <g transform="translate(${padL}, 18)" style="font-size:11.5px;font-weight:700;fill:${ink};">
      <line x1="0" y1="-4" x2="20" y2="-4" stroke="${styles.A.col}" stroke-width="${activeKey === 'A' ? 3.2 : 1.8}" ${activeKey === 'A' ? '' : 'stroke-dasharray="5 3"'}/>
      <text x="25" y="0" fill="${ink}">세팅 A (메인 7:3 동적): ${fmtM(mA.at(-1)?.cum)}</text>
      <line x1="275" y1="-4" x2="295" y2="-4" stroke="${styles.B.col}" stroke-width="${activeKey === 'B' ? 3.2 : 1.8}" ${activeKey === 'B' ? '' : 'stroke-dasharray="5 3"'}/>
      <text x="300" y="0" fill="${ink}">세팅 B ★ (통합 메인+단기): ${fmtM(mB.at(-1)?.cum)}</text>
      <line x1="565" y1="-4" x2="585" y2="-4" stroke="${styles.C.col}" stroke-width="${activeKey === 'C' ? 3.2 : 1.8}" ${activeKey === 'C' ? '' : 'stroke-dasharray="3 3"'}/>
      <text x="590" y="0" fill="${ink}">세팅 C (기존 50/50 비교): ${fmtM(mC.at(-1)?.cum)}</text>
    </g>
    ${ticks.map((tv) => `
      <line x1="${padL}" x2="${w - padR}" y1="${y(tv).toFixed(1)}" y2="${y(tv).toFixed(1)}" stroke="${ct.grid}" stroke-dasharray="3 3"/>
      <text x="${padL - 8}" y="${(y(tv) + 4).toFixed(1)}" text-anchor="end" fill="${ink}" font-size="11" font-weight="600">$${fmtNum(tv / 1e6, 1)}M</text>`).join('')}
    <line x1="${padL}" x2="${w - padR}" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}" stroke="${ct.zero}" stroke-width="1.2"/>
    <path d="${makePath(mC)}" fill="none" stroke="${styles.C.col}" stroke-width="${activeKey === 'C' ? 3.2 : 1.7}" ${activeKey === 'C' ? '' : 'stroke-dasharray="3 3"'}/>
    <path d="${makePath(mB)}" fill="none" stroke="${styles.B.col}" stroke-width="${activeKey === 'B' ? 3.2 : 1.9}" ${activeKey === 'B' ? '' : 'stroke-dasharray="5 3"'}/>
    <path d="${makePath(mA)}" fill="none" stroke="${styles.A.col}" stroke-width="${activeKey === 'A' ? 3.2 : 1.9}" ${activeKey === 'A' ? '' : 'stroke-dasharray="5 3"'}/>
    ${mainArr.map((r, i) => `
      <circle cx="${x(i).toFixed(1)}" cy="${y(r.cum).toFixed(1)}" r="3.8" fill="${styles[activeKey].col}" opacity="0.88">
        <title>[${r.ym}] ${styles[activeKey].lbl}\n월간 손익: ${fmtUsd(r.pnl)} | 누적: ${fmtUsd(r.cum)}\n메인 E1 ${fmtK(r.e1)} / 메인 FX4 ${fmtK(r.e3)}${activeKey === 'B' ? ` / 단기 UXY ${fmtK(r.e2)} / 단기 FX ${fmtK(r.e4)}` : ''}</title>
      </circle>`).join('')}
    ${mainArr
      .filter((r, i) => i === 0 || r.ym.endsWith('-01') || i === n - 1)
      .map((r) => {
        const idx = mainArr.indexOf(r);
        return `<text x="${x(idx).toFixed(1)}" y="${h - 10}" text-anchor="${idx === n - 1 ? 'end' : 'middle'}" fill="${ink}" font-size="11" font-weight="600">${r.ym}</text>`;
      })
      .join('')}
  </svg>`;
}

function renderAnalogTrajectoriesSvg(analog, selRank) {
  const ct = getChartTheme();
  const ink = ct.ink || '#0f172a';
  const top8 = analog?.top8 || [];
  const days = analog?.curve_days || [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60];
  const avgCurve = analog?.summary?.avg_curve_60d || [];
  if (!top8.length) return '<div class="empty">싱크로율 시계열 데이터가 없습니다.</div>';

  const allVals = [0, ...avgCurve];
  top8.forEach((t) => (t.fwd_3m?.curve_60d || []).forEach((v) => allVals.push(v)));
  const lo = Math.min(-150000, ...allVals);
  const hi = Math.max(250000, ...allVals);
  const w = 1040, h = 290, padL = 78, padR = 92, padT = 36, padB = 34;
  const x = (i) => padL + (i * (w - padL - padR)) / Math.max(1, days.length - 1);
  const y = (v) => padT + ((hi - v) / Math.max(1, hi - lo)) * (h - padT - padB);
  const pathOf = (arr) => arr.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const ticks = [lo, lo + (hi - lo) * 0.25, 0, lo + (hi - lo) * 0.75, hi].filter(
    (v, i, a) => a.findIndex((z) => Math.abs(z - v) < (hi - lo) * 0.1) === i
  );

  // Month boundary vertical guides (D+20 = M+1, D+40 = M+2, D+60 = M+3)
  const mGuides = [
    [4, 'M+1 (20D)'],
    [8, 'M+2 (40D)'],
    [12, 'M+3 (60D)'],
  ];

  const winCnt = top8.filter((t) => (t.fwd_3m?.pnl || 0) >= 0).length;
  const lossCnt = top8.length - winCnt;

  return `<svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto;display:block;" role="img" aria-label="TOP 8 유사 국면 직후 3개월 2엔진 누적 손익 궤적">
    <g transform="translate(${padL}, 17)" style="font-size:11.5px;font-weight:700;fill:${ink};">
      <line x1="0" y1="-4" x2="20" y2="-4" stroke="#0d9488" stroke-width="2.2"/>
      <text x="25" y="0" fill="${ink}">3M 흑자 국면 (${winCnt}개)</text>
      <line x1="160" y1="-4" x2="180" y2="-4" stroke="#dc2626" stroke-width="2.2"/>
      <text x="185" y="0" fill="${ink}">3M 조정 국면 (${lossCnt}개)</text>
      <line x1="320" y1="-4" x2="344" y2="-4" stroke="#1e293b" stroke-width="3.2" stroke-dasharray="6 4"/>
      <text x="349" y="0" fill="${ink}">TOP 8 평균 궤적 (${fmtK(avgCurve.at(-1))})</text>
      <line x1="560" y1="-4" x2="582" y2="-4" stroke="#2563eb" stroke-width="3.6"/>
      <text x="587" y="0" fill="#2563eb">선택 국면 강조 (#${selRank})</text>
    </g>
    ${ticks.map((tv) => `
      <line x1="${padL}" x2="${w - padR}" y1="${y(tv).toFixed(1)}" y2="${y(tv).toFixed(1)}" stroke="${tv === 0 ? ct.zero : ct.grid}" stroke-width="${tv === 0 ? 1.3 : 1}" stroke-dasharray="${tv === 0 ? '' : '3 3'}"/>
      <text x="${padL - 8}" y="${(y(tv) + 4).toFixed(1)}" text-anchor="end" fill="${ink}" font-size="11" font-weight="600">${fmtK(tv)}</text>`).join('')}
    ${mGuides.map(([idx, lbl]) => `
      <line x1="${x(idx).toFixed(1)}" x2="${x(idx).toFixed(1)}" y1="${padT}" y2="${h - padB}" stroke="${ct.grid}" stroke-dasharray="2 3"/>
      <text x="${x(idx).toFixed(1)}" y="${h - 10}" text-anchor="middle" fill="${ink}" font-size="11" font-weight="700">${lbl}</text>`).join('')}
    <text x="${x(0).toFixed(1)}" y="${h - 10}" text-anchor="middle" fill="${ink}" font-size="11" font-weight="700">D+0</text>
    ${top8
      .filter((t) => t.rank !== selRank)
      .map((t) => {
        const arr = t.fwd_3m?.curve_60d || [];
        const win = (t.fwd_3m?.pnl || 0) >= 0;
        const col = win ? '#0d9488' : '#dc2626';
        return `<path d="${pathOf(arr)}" fill="none" stroke="${col}" stroke-width="1.6" opacity="0.45"><title>#${t.rank} ${t.ym} (${t.sim_all}%): 3M ${fmtUsd(t.fwd_3m?.pnl)}</title></path>
          <text x="${(x(arr.length - 1) + 6).toFixed(1)}" y="${(y(arr.at(-1)) + 3).toFixed(1)}" fill="${col}" font-size="10" font-weight="700" opacity="0.72">#${t.rank} ${t.ym.slice(2)}</text>`;
      })
      .join('')}
    ${avgCurve.length ? `<path d="${pathOf(avgCurve)}" fill="none" stroke="#1e293b" stroke-width="3.0" stroke-dasharray="6 4"/>` : ''}
    ${(() => {
      const sel = top8.find((t) => t.rank === selRank) || top8[0];
      const arr = sel.fwd_3m?.curve_60d || [];
      return `<path d="${pathOf(arr)}" fill="none" stroke="#2563eb" stroke-width="3.6"/>
        ${arr.map((v, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="3.6" fill="#2563eb"><title>#${sel.rank} ${sel.date} (D+${days[i]}): ${fmtUsd(v)}</title></circle>`).join('')}
        <text x="${(x(arr.length - 1) + 6).toFixed(1)}" y="${(y(arr.at(-1)) + 4).toFixed(1)}" fill="#2563eb" font-size="11" font-weight="900">#${sel.rank} ${sel.ym.slice(2)} (${fmtK(arr.at(-1))})</text>`;
    })()}
  </svg>`;
}

// =========================================================================
// VIEW 1: REAL-TIME EXECUTION COCKPIT (MAIN 7:3 DYNAMIC + SHORT-TERM TACTICAL)
// =========================================================================
function renderCockpit(data, s, scaleMul) {
  const lo = data.live_overlay || {};
  const le = data.live_engines || {};
  const rec = lo.reconcile || {};
  const actions = lo.action_queue || [];
  const e3m = le.e3_macro || {};
  const ls = s.live_scales || {};
  const dyn = data.dynamic_alloc || {};
  const stBlk = data.short_term || {};
  const stLive = stBlk.live || {};
  const stTierObj = stBlk.tiers?.[stTier] || stBlk.tiers?.T200 || {};
  const isComb = selectedSetting === 'B';
  const is2E = !isComb;

  // Always reconcile directly against live ctx.getState().positions (separating Main Book & Short-Term Book!)
  const liveStatePos = ctx?.getState?.()?.positions;
  const useClientRec = Array.isArray(liveStatePos) && liveStatePos.some((p) => p && p.status === 'OPEN');
  const clientRec = useClientRec ? reconcileFromLiveState(liveStatePos, lo) : null;

  const futActMap = {};
  const stFutActMap = {};
  if (clientRec) {
    Object.assign(futActMap, clientRec.futActMap);
    Object.assign(stFutActMap, clientRec.stFutActMap);
  } else {
    (rec.futures || []).forEach((r) => (futActMap[r.cid] = r));
    Object.entries(rec.st_futures || {}).forEach(([c, v]) => (stFutActMap[c] = { cid: c, actual_ct: v.ct, actual_dv01: v.dv01_usd, pos_ids: v.pos_ids || [] }));
  }
  const fxActMap = {};
  const stFxActMap = {};
  if (clientRec) {
    Object.assign(fxActMap, clientRec.fxActMap);
    Object.assign(stFxActMap, clientRec.stFxActMap);
  } else {
    (rec.fx || []).forEach((r) => (fxActMap[r.ccy] = r));
    Object.entries(rec.st_fx || {}).forEach(([c, v]) => (stFxActMap[c] = { ccy: c, actual_usd: v.net_usd, pos_ids: v.pos_ids || [] }));
  }

  const futExecRows = (s.live_net_futures?.rows || []).map((frow) => {
    const baseRec = futActMap[frow.cid] || {};
    const stRec = stFutActMap[frow.cid] || {};
    const fq = lo.fut_quotes?.[frow.cid] || {};
    const tgtCt = Math.round((frow.net_ct || 0) * scaleMul);
    const e1Ct = (frow.e1_ct || 0) * scaleMul;
    const e2Ct = (frow.e2_ct || 0) * scaleMul;
    const actCt = Number(baseRec.actual_ct || 0) + (isComb ? Number(stRec.actual_ct || 0) : 0);
    const deltaCt = Math.round(tgtCt - actCt);
    const dv01Unit = fq.dv01_ct || 40;
    let band = 'FLAT';
    if (tgtCt === 0 && Math.abs(actCt) >= 0.5) band = 'CLOSE_NEEDED';
    else if (tgtCt !== 0 && Math.abs(actCt) < 0.5) band = 'NEW_ORDER';
    else if (tgtCt !== 0) {
      const drift = (Math.abs(actCt - tgtCt) / Math.abs(tgtCt)) * 100;
      band = drift <= 15 ? 'IN_BAND' : 'REBAL_NEEDED';
    }
    return {
      cid: frow.cid, name: frow.name, contract: fq.contract || frow.cid + 'H27',
      live_px: fq.live_px, chg_bp: fq.chg_bp, live_yield_pct: fq.live_yield_pct,
      e1_ct: e1Ct, e2_ct: e2Ct, target_ct: tgtCt, actual_ct: actCt, delta_ct: deltaCt,
      actual_dv01: Number(baseRec.actual_dv01 || 0) + (isComb ? Number(stRec.actual_dv01 || 0) : 0),
      delta_dv01: Math.round(deltaCt * dv01Unit),
      band, pos_ids: [...(baseRec.pos_ids || []), ...(isComb ? (stRec.pos_ids || []) : [])],
    };
  });

  const targetFxMap = {};
  (s.live_net_fx?.rows || []).forEach((r) => (targetFxMap[r.ccy] = r));
  const fxCcys = [...new Set([...Object.keys(targetFxMap), ...Object.keys(fxActMap), ...(isComb ? Object.keys(stFxActMap) : [])])];
  const fxExecRows = fxCcys
    .map((ccy) => {
      const tr = targetFxMap[ccy] || { e3_usd: 0, e4_usd: 0, net_usd: 0 };
      const br = fxActMap[ccy] || { actual_usd: 0, pos_ids: [] };
      const sr = stFxActMap[ccy] || { actual_usd: 0, pos_ids: [] };
      const fq = lo.fx_quotes?.[ccy] || {};
      const tgtUsd = Math.round((tr.net_usd || 0) * scaleMul);
      const actUsd = Math.round((br.actual_usd || 0) + (isComb ? (sr.actual_usd || 0) : 0));
      const deltaUsd = tgtUsd - actUsd;
      let band = 'FLAT';
      if (Math.abs(tgtUsd) < 50000 && Math.abs(actUsd) >= 50000) band = 'CLOSE_NEEDED';
      else if (Math.abs(tgtUsd) >= 50000 && Math.abs(actUsd) < 50000) band = 'NEW_ORDER';
      else if (Math.abs(tgtUsd) >= 50000) {
        const drift = (Math.abs(actUsd - tgtUsd) / Math.abs(tgtUsd)) * 100;
        band = drift <= 15 ? 'IN_BAND' : 'REBAL_NEEDED';
      }
      return {
        ccy, live_spot: fq.live_spot, chg_pct: fq.chg_pct,
        e3_usd: Math.round((tr.e3_usd || 0) * scaleMul), e4_usd: Math.round((tr.e4_usd || 0) * scaleMul),
        target_usd: tgtUsd, actual_usd: actUsd, delta_usd: deltaUsd, band,
        pos_ids: [...(br.pos_ids || []), ...(isComb ? (sr.pos_ids || []) : [])],
      };
    })
    .filter((r) => Math.abs(r.target_usd) >= 50000 || Math.abs(r.actual_usd) >= 50000)
    .sort((a, b) => Math.abs(b.target_usd) - Math.abs(a.target_usd));

  const targetAbsDv01 = Math.round((s.live_net_futures?.abs_dv01_usd || 0) * scaleMul);
  const targetNetDv01 = Math.round((s.live_net_futures?.net_dv01_usd || 0) * scaleMul);
  const targetGrossFx = Math.round((s.live_net_fx?.gross_fx_usd || 0) * scaleMul);
  const targetNetUsdLeg = Math.round((s.live_net_fx?.net_usd_leg || 0) * scaleMul);
  const actualAbsDv01 = futExecRows.reduce((acc, r) => acc + Math.abs(r.actual_dv01 || 0), 0);
  const actualGrossFx = fxExecRows.reduce((acc, r) => acc + Math.abs(r.actual_usd || 0), 0);
  const pendingOrders =
    futExecRows.filter((r) => ['NEW_ORDER', 'REBAL_NEEDED', 'CLOSE_NEEDED'].includes(r.band)).length +
    fxExecRows.filter((r) => ['NEW_ORDER', 'REBAL_NEEDED', 'CLOSE_NEEDED'].includes(r.band)).length;
  const urgentCnt = actions.filter((a) => a.level === 'URGENT').length;

  const stressVal = Number(e3m.stress || 1.0);
  const stressPct = Math.min(100, Math.max(0, (stressVal / 1.5) * 100));
  const stressTone = stressVal >= 1.25 ? '#dc2626' : stressVal >= 1.12 ? '#d97706' : '#0d9488';
  const pc1Val = Number(e3m.fx_pc1 ?? 0.45);
  const openPositions = clientRec ? clientRec.openPositions : (rec.actual_open_positions || []);
  const localOnlyCnt = openPositions.filter((p) => p._browser_local).length;
  const eff1 = Number(ls.eff_e1 || 2.60) * scaleMul;
  const eff3 = Number(ls.eff_e3 || 2.14) * scaleMul;

  const curW1Pct = Number(dyn.cur_w_e1_pct ?? 50);
  const curW3Pct = Number(dyn.cur_w_e3_pct ?? 50);
  const nxtW1Pct = Number(dyn.next_w_e1_pct ?? curW1Pct);
  const nxtW3Pct = Number(dyn.next_w_e3_pct ?? curW3Pct);
  const uxyRow = (stLive.bond_rows || []).find((r) => r.is_exec) || {};
  const uxyTgtCt = Number(uxyRow.sizing?.[stTier]?.live_ct || 0);
  const uxyRefCt = Number(uxyRow.sizing?.[stTier]?.ref_ct || 0);
  const uxyActCt = Number(stFutActMap.UXY?.actual_ct || 0);
  const stFxSigCnt = (stLive.fx_rows || []).filter((r) => r.status === '★ 진입').length;
  const stFxWatchCnt = (stLive.fx_rows || []).filter((r) => r.status === '관찰').length;
  const stFxOpenCnt = (stLive.fx_open || []).length;
  const brd = stLive.bond_breadth || { long_cnt: 0, short_cnt: 0, req: 5, regime: '중립 관망' };
  const nextFutMap = {};
  (data.settings?.A?.next_net_futures?.rows || []).forEach((r) => (nextFutMap[r.cid] = Math.round((r.net_ct || 0) * scaleMul)));

  return `
    <!-- 1. EXECUTIVE LIVE KPI STRIP (6 CARDS: ALERTS · SB60 7:3 · RATES · FX · S4/PC1 · SHORT-TERM) -->
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(195px,1fr));gap:10px;margin-bottom:14px;">
      <div class="panel" style="padding:13px 15px;border-left:4px solid ${urgentCnt > 0 ? '#dc2626' : pendingOrders > 0 ? '#2563eb' : '#0d9488'};">
        <div style="font-size:11px;font-weight:700;color:var(--muted);">실시간 경보 · 대기 주문</div>
        <div style="font-size:20px;font-weight:900;margin:4px 0;color:${urgentCnt > 0 ? '#dc2626' : 'var(--ink)'};">
          긴급 ${urgentCnt}건 · 주문 ${pendingOrders}건
        </div>
        <div style="font-size:11.3px;color:var(--muted);">메인 국채 ${(le.e1_rows || []).filter((r) => r.open).length}종 + FX4 ${le.e3_open?.length || 0}페어 · 단기 ${stFxOpenCnt + (uxyTgtCt ? 1 : 0)}건</div>
      </div>

      <div class="panel" style="padding:13px 15px;border-left:4px solid #7c3aed;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <span style="font-size:11px;font-weight:700;color:var(--muted);">Layer 1 · 7:3 동적배분 (SB60)</span>
          ${dyn.next_rebal_needed ? pill(`익월 ${fmtNum(nxtW1Pct, 0)}:${fmtNum(nxtW3Pct, 0)} 예고`, 'amber') : pill('비중 유지', 'green')}
        </div>
        <div style="font-size:20px;font-weight:900;margin:4px 0;">
          E1 ${fmtNum(curW1Pct, 0)}% : FX4 ${fmtNum(curW3Pct, 0)}%
        </div>
        <div style="height:5px;background:var(--line);border-radius:99px;overflow:hidden;display:flex;margin-bottom:4px;">
          <div style="width:${curW1Pct}%;background:#2563eb;"></div>
          <div style="width:${curW3Pct}%;background:#0d9488;"></div>
        </div>
        <div style="font-size:11px;color:var(--muted);">SB60 <b>${fmtSigned(dyn.sb60_now, 2)}</b> (${esc(dyn.sb60_regime || '중립')})</div>
      </div>

      <div class="panel" style="padding:13px 15px;border-left:4px solid #2563eb;">
        <div style="font-size:11px;font-weight:700;color:var(--muted);">국채선물 |DV01| (${isComb ? '통합' : '메인'} 목표 / 실보유)</div>
        <div style="font-size:20px;font-weight:900;margin:4px 0;">
          $${fmtNum(targetAbsDv01, 0)} <span style="font-size:12.5px;font-weight:700;color:var(--muted);">/ $${fmtNum(actualAbsDv01, 0)}</span>
        </div>
        <div style="font-size:11.3px;color:var(--muted);">순 DV01 <b class="${clsVal(targetNetDv01)}">${fmtUsd(targetNetDv01)}</b> · 6종목(US3·DE3) HRP</div>
      </div>

      <div class="panel" style="padding:13px 15px;border-left:4px solid #0d9488;">
        <div style="font-size:11px;font-weight:700;color:var(--muted);">FX Gross (${isComb ? '통합' : '메인'} 목표 / 실보유)</div>
        <div style="font-size:20px;font-weight:900;margin:4px 0;">
          ${fmtM(targetGrossFx, false)} <span style="font-size:12.5px;font-weight:700;color:var(--muted);">/ ${fmtM(actualGrossFx, false)}</span>
        </div>
        <div style="font-size:11.3px;color:var(--muted);">${is2E ? '<b>100% USD 중립</b> · HC −$25k · 캐리 ≥1%' : `Net USD ${fmtM(targetNetUsdLeg)}`}</div>
      </div>

      <div class="panel" style="padding:13px 15px;border-left:4px solid ${stressTone};">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <span style="font-size:11px;font-weight:700;color:var(--muted);">Layer 2 · S4 · FX-PC1</span>
          ${e3m.allow_new ? pill('정상', 'green') : pill('중단', 'red')}
        </div>
        <div style="font-size:19px;font-weight:900;margin:4px 0;color:${stressTone};">S4 ${fmtNum(stressVal, 2)} <span style="font-size:12px;color:var(--ink);font-weight:700;">· PC1 ${fmtNum(pc1Val, 3)}</span></div>
        <div style="height:5px;background:var(--line);border-radius:99px;overflow:hidden;margin-bottom:4px;">
          <div style="width:${stressPct.toFixed(0)}%;height:100%;background:${stressTone};"></div>
        </div>
        <div style="font-size:11px;color:var(--muted);">PC1 틸트 <b>${fmtNum(e3m.pc1_mult ?? 1.0, 2)}x</b> · S4 배율 ${fmtNum(e3m.s4_scale, 2)}x · MOVE ${fmtNum(e3m.move_val, 0)}</div>
      </div>

      <div class="panel" style="padding:13px 15px;border-left:4px solid #f59e0b;cursor:pointer;" id="a4-jump-st" title="클릭 시 하단 단기 전술북 보드로 이동">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <span style="font-size:11px;font-weight:700;color:var(--muted);">단기 전술북 (${esc(stTier)} · $${fmtNum((stTierObj.book_vol || 200000) / 1000, 0)}k)</span>
          ${uxyTgtCt !== 0 || stFxSigCnt > 0 ? pill('신호 활성', 'green') : pill('관망', 'neutral')}
        </div>
        <div style="font-size:18px;font-weight:900;margin:4px 0;">
          UXY ${uxyTgtCt ? fmtSigned(uxyTgtCt, 0) + 'ct' : '관망'} · FX ${stFxSigCnt}진입/${stFxOpenCnt}보유
        </div>
        <div style="font-size:11.3px;color:var(--muted);">국채 일치 L ${brd.long_cnt}/6 · S ${brd.short_cnt}/6 · 통합 5Y Shp <b>${fmtNum(stTierObj.comb_5y?.shp, 2)}</b></div>
      </div>
    </div>

    <!-- 2. TODAY'S PRIORITY ACTION QUEUE -->
    <div class="panel" style="margin-bottom:14px;">
      <div class="panel-head">
        <div>
          <h2 style="margin:0;">오늘의 운용 액션 · 실시간 경보 큐</h2>
          <small>BBG 15분 실시간 시세와 A2(3.5σ 급변동) · FX4(익절 ±0.2σ / 손절 ±4.0σ) 기준을 자동 대조합니다.</small>
        </div>
        <div style="display:flex;gap:6px;align-items:center;">
          ${pill(`감속기 ${ls.dd_scale === 1 ? 'OFF (1.00x)' : fmtNum(ls.dd_scale, 2) + 'x'}`, ls.dd_scale === 1 ? 'green' : 'amber')}
          ${pill(`목표 Vol $${fmtNum(selectedSetting === 'A' ? customVolM : (s.target_vol || 800000) / 1e6, 1)}M/yr`, 'blue')}
        </div>
      </div>
      ${
        actions.length
          ? `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:10px;padding:12px 14px;">
              ${actions
                .map((a) => {
                  const bcol = a.level === 'URGENT' ? '#dc2626' : a.level === 'WARN' ? '#d97706' : a.level === 'SIGNAL' ? '#0d9488' : '#2563eb';
                  const tagTxt = a.level === 'URGENT' ? '긴급 액션' : a.level === 'WARN' ? '청산 임박' : a.level === 'SIGNAL' ? '오늘 신규 진입' : '모니터링';
                  const tone = a.level === 'URGENT' ? 'red' : a.level === 'WARN' ? 'amber' : a.level === 'SIGNAL' ? 'green' : 'blue';
                  let extraLine = '';
                  let actionBtn = '';
                  if (a.action_type === 'OPEN_FX4' && a.c1 && a.c2 && a.raw_leg_1x) {
                    const legUsd = Math.round(Number(a.raw_leg_1x) * eff3);
                    const f1 = calcFxFut(a.c1, (a.s1 || 1) * legUsd, lo.fx_quotes?.[a.c1]?.live_spot);
                    const f2 = calcFxFut(a.c2, (a.s2 || -1) * legUsd, lo.fx_quotes?.[a.c2]?.live_spot);
                    extraLine = `<div style="margin-top:6px;padding:6px 8px;border-radius:7px;background:rgba(13,148,136,0.08);font-size:11.5px;font-weight:700;color:var(--ink);">
                      목표 규모(Vol $${fmtNum(selectedSetting === 'A' ? customVolM : (s.target_vol || 800000) / 1e6, 1)}M): 레그당 <b>${fmtM(legUsd, false)}</b> · FX선물 <b style="color:#0d9488;">${esc(f1.code)} ${fmtSigned(f1.ct, 0)} ct / ${esc(f2.code)} ${fmtSigned(f2.ct, 0)} ct</b>
                    </div>`;
                    actionBtn = `<div style="margin-top:8px;display:flex;justify-content:flex-end;">
                      <button type="button" class="btn primary a4-open-fx-pair"
                        data-c1="${esc(a.c1)}" data-c2="${esc(a.c2)}" data-s1="${a.s1 || 1}" data-s2="${a.s2 || -1}" data-mio="${(legUsd / 1e6).toFixed(2)}"
                        style="padding:5px 11px;font-size:11.5px;">신규 페어 등록 (${esc(a.pair)})</button>
                    </div>`;
                  } else if (a.action_type === 'OPEN_FUT' && a.core_id && a.raw_ct_1x) {
                    const tgtCt = Math.round(Number(a.raw_ct_1x) * eff1);
                    extraLine = `<div style="margin-top:6px;padding:6px 8px;border-radius:7px;background:rgba(13,148,136,0.08);font-size:11.5px;font-weight:700;color:var(--ink);">
                      목표 계약(Vol $${fmtNum(selectedSetting === 'A' ? customVolM : (s.target_vol || 800000) / 1e6, 1)}M): <b>${esc(a.core_id)} ${fmtSigned(tgtCt, 0)} ct</b>
                    </div>`;
                    actionBtn = `<div style="margin-top:8px;display:flex;justify-content:flex-end;">
                      <button type="button" class="btn primary a4-open-fut"
                        data-cid="${esc(a.core_id)}" data-ct="${tgtCt}"
                        style="padding:5px 11px;font-size:11.5px;">신규 선물 등록 (${esc(a.core_id)})</button>
                    </div>`;
                  } else if (a.action_type === 'OPEN_ST_UXY' && a.target_ct_t200) {
                    actionBtn = `<div style="margin-top:8px;display:flex;justify-content:flex-end;">
                      <button type="button" class="btn primary a4-open-st-uxy"
                        data-ct="${uxyTgtCt || a.target_ct_t200}"
                        style="padding:5px 11px;font-size:11.5px;">단기 UXY 3B 등록 (${fmtSigned(uxyTgtCt || a.target_ct_t200, 0)} ct)</button>
                    </div>`;
                  } else if (a.action_type === 'OPEN_ST_FX' && a.ccy) {
                    actionBtn = `<div style="margin-top:8px;display:flex;justify-content:flex-end;">
                      <button type="button" class="btn primary a4-open-st-fx"
                        data-ccy="${esc(a.ccy)}" data-side="${a.side || 1}" data-mio="${((a.notional_t200 || 1300000) / 1e6).toFixed(2)}"
                        style="padding:5px 11px;font-size:11.5px;">단기 FX 1E-5 등록 (${esc(a.ccy)})</button>
                    </div>`;
                  }
                  return `<div style="border:1px solid var(--line);border-left:4px solid ${bcol};border-radius:10px;padding:10px 12px;background:var(--panel2);">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:4px;">
                      <span style="font-size:11px;font-weight:800;color:var(--muted);">${esc(a.engine)} · ${esc(a.instrument)}</span>
                      ${pill(tagTxt, tone)}
                    </div>
                    <div style="font-size:13px;font-weight:800;color:var(--ink);margin-bottom:3px;">${esc(a.title)}</div>
                    <div style="font-size:11.5px;color:var(--muted);line-height:1.45;">${esc(a.detail)}</div>
                    ${extraLine}
                    ${actionBtn}
                  </div>`;
                })
                .join('')}
            </div>`
          : `<div style="padding:14px 16px;font-size:12.5px;color:#0d9488;font-weight:700;">
              현재 긴급 손절·급변동 경보가 없습니다. 아래 모델 목표 vs 실보유(#book) 실행 주문표에서 미반영 주문만 점검하세요.
            </div>`
      }
    </div>

    <!-- 3. EXECUTION ORDER TICKET: MODEL TARGET VS #BOOK ACTUAL -->
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(490px,1fr));gap:14px;margin-bottom:14px;">
      <!-- 3A. US/DE FUTURES EXECUTION BOARD -->
      <div class="panel">
        <div class="panel-head">
          <div>
            <h2 style="margin:0;">국채선물 실행 주문표 (${isComb ? '메인 E1 + 단기 UXY 3B 통합' : `메인 E1 (${fmtNum(curW1Pct, 0)}%) · A2 6종목 HRP`})</h2>
            <small>6종목(TU·FV·UXY·DU·OE·RX) 월간 HRP · ±15% 데드밴드${dyn.next_rebal_needed && selectedSetting === 'A' ? ` · <b style="color:#b45309;">익월 1일 ${fmtNum(nxtW1Pct, 0)}:${fmtNum(nxtW3Pct, 0)} 전환 예정</b>` : ''}</small>
          </div>
          <span style="font-size:11.5px;font-weight:700;color:var(--muted);">총 |DV01| $${fmtNum(targetAbsDv01, 0)}</span>
        </div>
        <div class="table-scroll">
          <table class="wide-table" style="font-size:12px;">
            <thead>
              <tr>
                <th>종목 / 월물</th>
                <th class="number">BBG 실시간가</th>
                <th class="number">모델 목표</th>
                <th class="number">실보유 (#book)</th>
                <th class="number">실행 주문 (Delta)</th>
                <th>상태</th>
                <th style="text-align:right;">액션</th>
              </tr>
            </thead>
            <tbody>
              ${futExecRows
                .map((r) => {
                  const ordTxt =
                    r.delta_ct === 0
                      ? '<span class="muted">0 ct</span>'
                      : `<b class="${r.delta_ct > 0 ? 'green' : 'red'}">${r.delta_ct > 0 ? '매수 +' : '매도 '}${r.delta_ct} ct</b><div class="pair-sub">${fmtUsd(r.delta_dv01)}/bp</div>`;
                  const hasPos = r.pos_ids.length > 0;
                  return `<tr>
                    <td><b>${esc(r.cid)}</b> <span class="muted">${esc(r.contract)}</span><div class="pair-sub">${esc(r.name)}</div></td>
                    <td class="number" title="십진수 ${fmtNum(r.live_px, 4)}"><b>${fmtFutPx(r.cid, r.live_px, 3)}</b><div class="pair-sub ${clsVal(-(r.chg_bp || 0))}">${fmtSigned(r.chg_bp, 1)}bp (${fmtNum(r.live_yield_pct, 2)}%)</div></td>
                    <td class="number"><b class="${clsVal(r.target_ct)}">${fmtSigned(r.target_ct, 0)} ct</b>${isComb ? `<div class="pair-sub">메인 ${fmtSigned(r.e1_ct, 0)} / 단기 ${fmtSigned(r.e2_ct, 0)}</div>` : (dyn.next_rebal_needed && selectedSetting === 'A' && nextFutMap[r.cid] != null ? `<div class="pair-sub" style="color:#b45309;">익월예정 ${fmtSigned(nextFutMap[r.cid], 0)}ct</div>` : '')}</td>
                    <td class="number"><b>${fmtSigned(r.actual_ct, 0)} ct</b><div class="pair-sub">${fmtUsd(r.actual_dv01)}/bp</div></td>
                    <td class="number">${ordTxt}</td>
                    <td>${bandPill(r.band)}</td>
                    <td style="text-align:right;white-space:nowrap;">
                      <button type="button" class="btn ${r.delta_ct !== 0 ? 'primary' : 'quiet'} a4-open-fut" data-cid="${esc(r.cid)}" data-ct="${r.delta_ct || r.target_ct || -10}" style="padding:4px 9px;font-size:11px;">${r.delta_ct !== 0 ? '주문 등록' : '입력'}</button>
                      ${hasPos ? `<button type="button" class="btn quiet a4-close-pos" data-pid="${esc(r.pos_ids[0])}" style="padding:4px 8px;font-size:11px;margin-left:4px;">청산</button>` : ''}
                    </td>
                  </tr>`;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      </div>

      <!-- 3B. FX NETTED EXECUTION BOARD -->
      <div class="panel">
        <div class="panel-head">
          <div>
            <h2 style="margin:0;">FX 통화별 네팅 실행 주문표 (${isComb ? '메인 FX4 + 단기 1E-5 통합' : `메인 FX4 (${fmtNum(curW3Pct, 0)}%) · USD 중립`})</h2>
            <small>전일 뉴욕 종가 신규 신호 포함 · HC −$25k · FX-PC1 ${fmtNum(pc1Val, 3)} (${fmtNum(e3m.pc1_mult ?? 1.0, 2)}x)</small>
          </div>
          <span style="font-size:11.5px;font-weight:700;color:var(--muted);">Net USD ${fmtM(targetNetUsdLeg)}</span>
        </div>
        <div class="table-scroll">
          <table class="wide-table" style="font-size:12px;">
            <thead>
              <tr>
                <th>통화 / 선물</th>
                <th class="number">BBG 스팟 (%)</th>
                <th class="number">모델 목표 (선물)</th>
                <th class="number">실보유 (#book)</th>
                <th class="number">실행 주문 (Delta)</th>
                <th>상태</th>
                <th style="text-align:right;">액션</th>
              </tr>
            </thead>
            <tbody>
              ${fxExecRows
                .map((r) => {
                  const ftTgt = calcFxFut(r.ccy, r.target_usd, r.live_spot);
                  const ftAct = calcFxFut(r.ccy, r.actual_usd, r.live_spot);
                  const ftDlt = calcFxFut(r.ccy, r.delta_usd, r.live_spot);
                  const ordTxt =
                    Math.abs(r.delta_usd) < 50000
                      ? '<span class="muted">$0.00M (0 ct)</span>'
                      : `<b class="${r.delta_usd > 0 ? 'green' : 'red'}">${r.delta_usd > 0 ? 'LONG +' : 'SHORT '}${fmtM(r.delta_usd, false)}</b><div class="pair-sub"><b class="${clsVal(ftDlt.ct)}">${esc(ftDlt.code)} ${ftDlt.ct > 0 ? '매수 +' : '매도 '}${ftDlt.ct} ct</b></div>`;
                  const hasPos = r.pos_ids.length > 0;
                  return `<tr>
                    <td><b>${esc(r.ccy)}</b> <span class="muted">${esc(ftTgt.code)}</span><div class="pair-sub">1ct ≈ $${fmtNum(ftTgt.usdPerCt, 0)}</div></td>
                    <td class="number"><b>${fmtNum(r.live_spot, 4)}</b><div class="pair-sub ${clsVal(r.chg_pct)}">${fmtSigned(r.chg_pct, 2)}%</div></td>
                    <td class="number"><b class="${clsVal(r.target_usd)}">${fmtM(r.target_usd)}</b><div class="pair-sub">${esc(ftTgt.code)} <b>${fmtSigned(ftTgt.ct, 0)} ct</b>${!is2E ? ` (E3 ${fmtM(r.e3_usd)})` : ''}</div></td>
                    <td class="number"><b>${fmtM(r.actual_usd)}</b><div class="pair-sub">${fmtSigned(ftAct.ct, 0)} ct</div></td>
                    <td class="number">${ordTxt}</td>
                    <td>${bandPill(r.band)}</td>
                    <td style="text-align:right;white-space:nowrap;">
                      <button type="button" class="btn ${Math.abs(r.delta_usd) >= 50000 ? 'primary' : 'quiet'} a4-open-fx-single"
                        data-ccy="${esc(r.ccy)}" data-side="${r.delta_usd >= 0 ? 1 : -1}" data-mio="${(Math.abs(r.delta_usd || r.target_usd) / 1e6).toFixed(2)}"
                        style="padding:4px 9px;font-size:11px;">FX 등록</button>
                      ${hasPos ? `<button type="button" class="btn quiet a4-close-pos" data-pid="${esc(r.pos_ids[0])}" style="padding:4px 8px;font-size:11px;margin-left:4px;">청산</button>` : ''}
                    </td>
                  </tr>`;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    </div>

    <!-- 4. CORE 2-ENGINE LIVE MONITORING PANELS (SIDE-BY-SIDE) -->
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(490px,1fr));gap:14px;margin-bottom:14px;">
      <!-- ENGINE 1: US/DE OUTRIGHT RATES (A2 HRP + ROLL CARRY 25%) -->
      <div class="panel">
        <div class="panel-head">
          <div>
            <h2 style="margin:0;">엔진 ① A2 국채 6종목 HRP + 롤캐리 25% (당월 ${fmtNum(curW1Pct, 0)}% · 실효 ${fmtNum(eff1, 2)}x)</h2>
            <small>추세(75%) + 근월−차근월 롤캐리(25%) · 월간 HRP 자동 분산 · 10% 무거래 버퍼</small>
          </div>
        </div>
        <div class="table-scroll">
          <table class="wide-table" style="font-size:11.8px;">
            <thead>
              <tr>
                <th>종목 / 월물</th>
                <th>진입 → 실시간 · A2 신호 게이지 (청산 0.00 ← 현재 |S| → 강세 1.00)</th>
                <th class="number">추세 / 롤캐리</th>
                <th class="number">신호 (HRP)</th>
                <th class="number">목표 계약</th>
                <th>상태</th>
              </tr>
            </thead>
            <tbody>
              ${(le.e1_rows || [])
                .map((r) => {
                  const op = r.open;
                  const tgtCt = op ? Math.round(op.raw_ct_1x * eff1) : 0;
                  const isA2 = r.model_type === 'A2_HRP_CARRY';
                  const sigCell = isA2
                    ? `<b class="${clsVal(r.s_ms)}">${fmtSigned(r.s_ms, 2)}</b> / <b class="${clsVal(r.s_carry)}">${fmtSigned(r.s_carry, 2)}</b><div class="pair-sub">F−B ${r.fb_spread != null ? fmtSigned(r.fb_spread, 3) : '—'} (${r.agree}/6)</div>`
                    : `<b class="${clsVal(r.cta)}">${fmtSigned(r.cta, 2)}</b> <span class="muted">(${r.agree}/6)</span>`;
                  const hrpCell = isA2
                    ? `<b class="${clsVal(r.s_band)}">${fmtSigned(r.s_band, 2)}</b> <span class="muted">(${fmtNum((r.hrp_w || 0) * 100, 1)}%)</span><div class="pair-sub">${r.held_buffer ? '10% 버퍼 유지' : '갱신 ' + esc(fmtMd(r.last_band_dt || ''))}</div>`
                    : `<span class="muted">${op ? `${esc(op.side)} (${op.hd}d)` : '관망'}</span>`;
                  let gaugeCell = `<div style="font-size:11px;">실시간 <b>${fmtFutPx(r.cid, r.live_px, 3)}</b> <span class="muted">(${fmtSigned(r.chg_bp, 1)}bp)</span></div>`;
                  if (op && op.entry_fut_px != null) {
                    const sBand = Number(r.s_band ?? r.cta ?? 0);
                    const absS = Math.abs(sBand);
                    const pnlBp = Number(op.pnl_from_entry_bp ?? 0);
                    const pct = Math.min(100, Math.max(5, absS * 100));
                    const volBp = Math.max(0.5, Number(r.vol60_bp || 5));
                    // Positive shockSig = adverse intraday move against position direction
                    const intraAdverseSig = (Number(op.dir || -1) * Number(r.chg_bp || 0)) / volBp;
                    const gcol =
                      absS < 0.10 || intraAdverseSig >= 3.5
                        ? '#dc2626'
                        : absS < 0.20 || intraAdverseSig >= 2.5
                        ? '#d97706'
                        : absS >= 0.40
                        ? '#0d9488'
                        : '#2563eb';
                    const stateNote =
                      intraAdverseSig >= 3.5
                        ? `장중 역행 ${fmtNum(intraAdverseSig, 1)}σ 경보`
                        : absS < 0.10
                        ? '신호 0 교차 임박 (청산/반전 주의)'
                        : absS < 0.20
                        ? '신호 약화 (감축 주의)'
                        : absS >= 0.40
                        ? '강한 추세 유지'
                        : '추세 유지 (HOLD)';
                    const tip = [
                      `${r.cid} ${op.side} (${op.entry_date || ''} 진입 · ${op.hd}일)`,
                      `진입 환산가(롤조정): ${fmtFutPx(r.cid, op.entry_fut_px, 3)} (${fmtNum(op.entry_fut_px, 4)})`,
                      `실시간 BBG가: ${fmtFutPx(r.cid, r.live_px, 3)} (${fmtNum(r.live_px, 4)} · 금일 ${fmtSigned(r.chg_bp, 1)}bp)`,
                      `A2 실제 청산 기준: 복합신호 S_band(${fmtSigned(sBand, 2)})가 0.00 교차 시 반전/청산`,
                      `세부 신호: 추세(75%) ${fmtSigned(r.s_ms, 2)} (${r.agree}/6 동의) · 롤캐리(25%) ${fmtSigned(r.s_carry, 2)}`,
                      op.stop_fut_px != null ? `참고(고점대비 8σ): ${fmtFutPx(r.cid, op.stop_fut_px, 3)} (자동 청산선 아님)` : '',
                    ]
                      .filter(Boolean)
                      .join('\n');
                    gaugeCell = `<div title="${esc(tip)}" style="min-width:198px;">
                      <div style="font-size:11px;white-space:nowrap;">
                        진입 ${fmtFutPx(r.cid, op.entry_fut_px, 3)} → <b style="color:${gcol};">실시간 ${fmtFutPx(r.cid, r.live_px, 3)}</b>
                        <span class="${clsVal(pnlBp)}" style="font-weight:700;margin-left:2px;">(${fmtSigned(pnlBp, 0)}bp)</span>
                      </div>
                      <div style="height:5px;background:var(--line);border-radius:99px;overflow:hidden;margin-top:3px;max-width:192px;">
                        <div style="width:${pct.toFixed(0)}%;height:100%;background:${gcol};"></div>
                      </div>
                      <div class="pair-sub" style="margin-top:2px;white-space:nowrap;">
                        신호 <b>${fmtSigned(sBand, 2)}</b> <span class="muted">(청산 0.00)</span> · <span style="color:${absS < 0.20 || intraAdverseSig >= 2.5 ? gcol : 'var(--muted)'};font-weight:${absS < 0.20 || intraAdverseSig >= 2.5 ? '700' : '500'};">${stateNote}</span>
                      </div>
                    </div>`;
                  }
                  return `<tr>
                    <td><b>${esc(r.cid)}</b> <span class="muted">${esc(r.contract || '')}</span><div class="pair-sub">${op ? `${esc(op.side)} · ${esc(fmtMd(op.entry_date || ''))} (${op.hd}d)` : '중립'}</div><div class="pair-sub ${clsVal(-(r.chg_bp || 0))}">금일 ${fmtSigned(r.chg_bp, 1)}bp</div></td>
                    <td>${gaugeCell}</td>
                    <td class="number">${sigCell}</td>
                    <td class="number">${hrpCell}</td>
                    <td class="number"><b class="${clsVal(tgtCt)}">${tgtCt ? fmtSigned(tgtCt, 0) + ' ct' : '—'}</b></td>
                    <td>${liveStatusPill(r.live_status)}</td>
                  </tr>`;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      </div>

      <!-- ENGINE 2 (FX4): RATES-ADJUSTED POSITIVE-CARRY MR -->
      <div class="panel">
        <div class="panel-head">
          <div>
            <h2 style="margin:0;">엔진 ② FX4 평균회귀 · Layer 2 개선 (당월 ${fmtNum(curW3Pct, 0)}% · 실효 ${fmtNum(eff3, 2)}x)</h2>
            <small>보유 ${le.e3_open?.length || 0}/6 페어 · 순베타 ${fmtNum(e3m.net_beta, 1)} / 2.0 · HC −$25k · PC1 ${fmtNum(pc1Val, 3)} (${fmtNum(e3m.pc1_mult ?? 1.0, 2)}x) · 3M 캐리 ≥ +1.0%</small>
          </div>
        </div>
        <div class="table-scroll">
          <table class="wide-table" style="font-size:11.8px;">
            <thead>
              <tr>
                <th>보유 페어</th>
                <th>실시간 2F-Z 게이지 (익절 0.2 ← 현재 → 손절 4.0)</th>
                <th class="number">3M 캐리</th>
                <th class="number">목표 레그</th>
                <th>상태</th>
                <th style="text-align:right;">액션</th>
              </tr>
            </thead>
            <tbody>
              ${(le.e3_open || [])
                .map((op) => {
                  const lz = Number(op.live_z ?? op.cur_z ?? 0);
                  const absZ = Math.abs(lz);
                  const pct = Math.min(100, Math.max(3, (absZ / 4.0) * 100));
                  const zcol = absZ <= 0.35 ? '#0d9488' : absZ >= 3.5 ? '#dc2626' : '#2563eb';
                  const legUsd = Math.round((op.raw_leg_1x || 0) * eff3);
                  const [c1, c2] = op.pair.split('/');
                  const f1 = calcFxFut(c1, (op.s1 || 1) * legUsd, lo.fx_quotes?.[c1]?.live_spot);
                  const f2 = calcFxFut(c2, (op.s2 || -1) * legUsd, lo.fx_quotes?.[c2]?.live_spot);
                  const isNew = Boolean(op.new_today);
                  const sigDt = op.signal_date || op.entry_date || '';
                  const entDt = op.exec_date || op.entry_date || '';
                  return `<tr style="${isNew ? 'background:rgba(13,148,136,0.07);' : ''}">
                    <td><b>${esc(op.pair)}</b><div class="pair-sub">${esc(op.side)} · ${isNew ? '오늘 아침 신규(0d)' : `${op.hd}d`}</div><div class="pair-sub">시그널 <b>${esc(fmtMd(sigDt))}</b> → 진입 <b>${esc(fmtMd(entDt))}</b></div></td>
                    <td>
                      <div style="font-size:11px;">진입 ${fmtSigned(op.entry_z, 2)}σ → <b style="color:${zcol};">실시간 ${fmtSigned(lz, 2)}σ</b></div>
                      <div style="height:5px;background:var(--line);border-radius:99px;overflow:hidden;margin-top:3px;max-width:170px;">
                        <div style="width:${pct.toFixed(0)}%;height:100%;background:${zcol};"></div>
                      </div>
                    </td>
                    <td class="number"><b class="green">+${fmtNum(op.carry_pct, 2)}%</b></td>
                    <td class="number"><b>${fmtM(legUsd, false)}</b><div class="pair-sub">${esc(f1.code)} ${fmtSigned(f1.ct, 0)} / ${esc(f2.code)} ${fmtSigned(f2.ct, 0)} ct</div></td>
                    <td>${liveStatusPill(op.live_status)}</td>
                    <td style="text-align:right;">
                      <button type="button" class="btn ${isNew ? 'primary' : 'quiet'} a4-open-fx-pair"
                        data-c1="${esc(c1)}" data-c2="${esc(c2)}" data-s1="${op.s1 || 1}" data-s2="${op.s2 || -1}" data-mio="${(legUsd / 1e6).toFixed(2)}" data-sigdate="${esc(sigDt)}"
                        style="padding:3px 8px;font-size:11px;">${isNew ? '신규 등록' : '페어 등록'}</button>
                    </td>
                  </tr>`;
                })
                .join('')}
            </tbody>
          </table>
        </div>
        ${
          (le.e3_candidates || []).filter((c) => c.status !== 'OPEN').length
            ? `<div style="padding:8px 14px 12px;border-top:1px solid var(--line);">
                <div style="font-size:11px;font-weight:800;color:var(--muted);margin-bottom:6px;">관찰 · 쿨다운 · 베타캡 대기 상위 후보</div>
                <div style="display:flex;flex-wrap:wrap;gap:6px;">
                  ${(le.e3_candidates || [])
                    .filter((c) => c.status !== 'OPEN')
                    .slice(0, 6)
                    .map(
                      (c) => `<span style="font-size:11px;padding:3px 8px;border:1px solid var(--line);border-radius:8px;background:var(--panel2);">
                        <b>${esc(c.pair)}</b> Z ${fmtSigned(c.z, 2)} · 캐리 ${fmtSigned(c.carry_pct, 1)}% · ${liveStatusPill(c.status)}
                      </span>`
                    )
                    .join('')}
                </div>
              </div>`
            : ''
        }
      </div>
    </div>

    <!-- 4B. SHORT-TERM TACTICAL BOOK LIVE SIGNAL & 1-CLICK EXECUTION BOARD -->
    <div class="panel" id="a4-st-board" style="margin-bottom:14px;border-top:3px solid #f59e0b;">
      <div class="panel-head">
        <div>
          <h2 style="margin:0;">단기 전술북 (Tactical Book) 실시간 시그널 & 1클릭 주문 보드</h2>
          <small>메인 7:3 북과 <b>독립 원장</b>으로 운용 (일간 상관 ${fmtSigned(stBlk.sleeves?.corr_st_main_d ?? 0.26, 2)}) · 단기 금리(<b>UXY 3B</b>) + 단기 FX(<b>2Y 금리차 선행 1E-5</b>)</small>
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <div class="segmented" role="group" aria-label="단기 전술북 리스크 체급">
            ${[['T150', '보수 $150k'], ['T200', '★ 권장 $200k'], ['T300', '적극 $300k']].map(([k, l]) =>
              `<button type="button" data-st-tier="${k}" class="${stTier === k ? 'on' : ''}">${l}</button>`
            ).join('')}
          </div>
          ${pill(`통합 5Y Shp ${fmtNum(stTierObj.comb_5y?.shp, 2)} · 26년 ${fmtK(stTierObj.st_2026?.tot)}`, 'green')}
        </div>
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(490px,1fr));gap:14px;padding:12px 14px;">
        <!-- LEFT: SHORT-TERM RATES (UXY 3B) -->
        <div style="border:1px solid var(--line);border-radius:10px;overflow:hidden;background:var(--panel);">
          <div style="padding:10px 12px;background:var(--panel2);border-bottom:1px solid var(--line);display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;">
            <div>
              <div style="font-size:13px;font-weight:900;">단기 ③ 금리 · 국채 3B (6종 신호 → UXY 단독 집행)</div>
              <div style="font-size:11px;color:var(--muted);">글로벌 일치: <b class="green">LONG ${brd.long_cnt}/6</b> · <b class="red">SHORT ${brd.short_cnt}/6</b> (기준 ≥5/6) · 단기 #book UXY <b>${fmtSigned(uxyActCt, 0)} ct</b></div>
            </div>
            <div style="display:flex;gap:6px;align-items:center;">
              ${pill(brd.regime || '관망', brd.long_cnt >= 5 ? 'green' : brd.short_cnt >= 5 ? 'red' : 'neutral')}
              <button type="button" class="btn ${uxyTgtCt !== 0 ? 'primary' : 'quiet'} a4-open-st-uxy" data-ct="${uxyTgtCt || -uxyRefCt || -38}" style="padding:4px 9px;font-size:11px;">UXY 3B 등록 (${uxyTgtCt ? fmtSigned(uxyTgtCt, 0) + 'ct' : `참고 ${uxyRefCt}ct`})</button>
            </div>
          </div>
          <div class="table-scroll">
            <table class="wide-table" style="font-size:11.6px;">
              <thead>
                <tr>
                  <th>종목 / 월물</th>
                  <th class="number">BBG 실시간 (bp)</th>
                  <th class="number">3/15D EWMA (±0.25)</th>
                  <th class="number">CTA 7·14·21D</th>
                  <th class="number">UXY 목표 (${esc(stTier)})</th>
                  <th>역할 / 상태</th>
                </tr>
              </thead>
              <tbody>
                ${(stLive.bond_rows || []).map((br) => {
                  const sz = br.sizing?.[stTier] || {};
                  const ewCol = br.ewma_3_15 > 0.25 ? 'green' : br.ewma_3_15 < -0.25 ? 'red' : 'muted';
                  const ctaCol = br.cta_7_14_21 >= 0.25 ? 'green' : br.cta_7_14_21 <= -0.25 ? 'red' : 'muted';
                  return `<tr style="${br.is_exec ? 'background:rgba(37,99,235,0.06);font-weight:700;' : ''}">
                    <td><b>${esc(br.cid)}</b> <span class="muted">${esc(br.contract || br.ticker || '')}</span>${br.is_exec ? ` ${pill('집행종목', 'blue')}` : ''}</td>
                    <td class="number">${fmtFutPx(br.cid, br.live_px, 3)}<div class="pair-sub ${clsVal(-(br.chg_bp || 0))}">${fmtSigned(br.chg_bp, 1)}bp</div></td>
                    <td class="number"><b class="${ewCol}">${fmtSigned(br.ewma_3_15, 2)}</b></td>
                    <td class="number"><b class="${ctaCol}">${fmtSigned(br.cta_7_14_21, 2)}</b></td>
                    <td class="number">${br.is_exec ? (sz.live_ct ? `<b class="${clsVal(sz.live_ct)}">${fmtSigned(sz.live_ct, 0)} ct</b><div class="pair-sub">${fmtUsd(sz.live_dv01)}/bp</div>` : `<span class="muted">0 ct</span><div class="pair-sub">신호시 ~${sz.ref_ct || 0}ct</div>`) : '<span class="muted">신호참조</span>'}</td>
                    <td>${pill(br.status || '참조', br.sig_3b > 0 ? 'green' : br.sig_3b < 0 ? 'red' : br.is_exec ? 'blue' : 'neutral')}</td>
                  </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>

        <!-- RIGHT: SHORT-TERM FX (1E-5) -->
        <div style="border:1px solid var(--line);border-radius:10px;overflow:hidden;background:var(--panel);">
          <div style="padding:10px 12px;background:var(--panel2);border-bottom:1px solid var(--line);display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;">
            <div>
              <div style="font-size:13px;font-weight:900;">단기 ④ FX · 2Y 금리차 선행 1E-5 (G10 7통화 vs USD)</div>
              <div style="font-size:11px;color:var(--muted);">① |z_dy|≥1.25 · ② 방향×z_fx&lt;0.5|z_dy| · ③ 3M캐리≥+0.5% · 청산 2.5 ATR / 10일</div>
            </div>
            <div>${pill(`진입 ${stFxSigCnt} · 보유 ${stFxOpenCnt} · 관찰 ${stFxWatchCnt}`, stFxSigCnt > 0 ? 'green' : stFxOpenCnt > 0 ? 'blue' : 'neutral')}</div>
          </div>
          ${stFxOpenCnt ? `
            <div style="padding:8px 12px;background:rgba(13,148,136,0.07);border-bottom:1px solid var(--line);font-size:11.5px;">
              <b>모델 보유중 (${stFxOpenCnt}건):</b>
              ${(stLive.fx_open || []).map((fo) => `<span style="margin-left:8px;"><b>${esc(fo.pair)} ${esc(fo.dir)}</b> (${fo.ed} · ${fo.hd}/10d · 2.5ATR 스톱)</span>`).join('')}
            </div>` : ''}
          <div class="table-scroll">
            <table class="wide-table" style="font-size:11.5px;">
              <thead>
                <tr>
                  <th>통화 / 후보</th>
                  <th class="number">① 5D 금리차 (z_dy)</th>
                  <th class="number">② 환율시차 (상한)</th>
                  <th class="number">③ 3M 캐리</th>
                  <th class="number">목표 (${esc(stTier)}) / 스톱</th>
                  <th>상태</th>
                  <th style="text-align:right;">액션</th>
                </tr>
              </thead>
              <tbody>
                ${(stLive.fx_rows || []).map((fr) => {
                  const sz = fr.sizing?.[stTier] || {};
                  const notM = ((sz.notional || 0) / 1e6).toFixed(2);
                  const sgn = fr.dir_cand === 'LONG' ? 1 : -1;
                  const actU = Number(stFxActMap[fr.ccy]?.actual_usd || 0);
                  const isEntry = fr.status === '★ 진입';
                  return `<tr style="${isEntry ? 'background:rgba(13,148,136,0.09);' : ''}">
                    <td><b>${esc(fr.ccy)}</b> <span class="${sgn > 0 ? 'green' : 'red'}" style="font-weight:700;">${esc(fr.dir_cand)}</span><div class="pair-sub">${fmtNum(fr.live_spot, fr.ccy === 'JPY' ? 2 : 4)} (${fmtSigned(fr.chg_pct, 2)}%)</div></td>
                    <td class="number"><b class="${fr.g1_rate ? 'green' : 'muted'}">${fmtSigned(fr.z_dy, 2)}σ</b><div class="pair-sub">${fmtSigned(fr.d_y2_5d_bp, 1)}bp ${fr.g1_rate ? '✓' : ''}</div></td>
                    <td class="number"><span class="${fr.g2_catchup ? 'green' : 'red'}" style="font-weight:700;">${fmtSigned(fr.catchup_lhs, 2)}</span> <span class="muted">&lt; ${fmtNum(fr.catchup_rhs, 2)}</span><div class="pair-sub">z_fx ${fmtSigned(fr.z_fx, 2)} ${fr.g2_catchup ? '✓' : '차단'}</div></td>
                    <td class="number"><b class="${fr.g3_carry ? 'green' : 'red'}">${fmtSigned(fr.carry_dir_pct, 2)}%</b></td>
                    <td class="number"><b>$${notM}M</b><div class="pair-sub">2.5ATR ${fmtNum(fr.atr_25_pct, 2)}% (${fmtK(sz.stop_usd)})</div>${Math.abs(actU) >= 50000 ? `<div class="pair-sub" style="color:#2563eb;font-weight:700;">보유 ${fmtM(actU)}</div>` : ''}</td>
                    <td>${pill(fr.status || '대기', isEntry ? 'green' : fr.status === '보유중' ? 'blue' : fr.status === '관찰' ? 'amber' : 'neutral')}</td>
                    <td style="text-align:right;">
                      <button type="button" class="btn ${isEntry ? 'primary' : 'quiet'} a4-open-st-fx" data-ccy="${esc(fr.ccy)}" data-side="${sgn}" data-mio="${notM}" style="padding:3px 7px;font-size:11px;">1E-5 등록</button>
                    </td>
                  </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>

    <!-- 5. REGISTERED #BOOK OPEN POSITIONS TRACKER -->
    <div class="panel">
      <div class="panel-head">
        <div>
          <h2 style="margin:0;">현재 등록된 실보유 북 (#book 실시간 연동 · ${openPositions.length}건)</h2>
          <small>위 주문표에서 [주문 등록] · [FX 등록] · [페어 등록]으로 입력한 포지션이 실시간 추적되며, 데스크 성과 백데이터(<code>desk_trade_ledger</code>)에 자동 누적됩니다.${localOnlyCnt ? ` <b style="color:#d97706;">(브라우저 임시저장 ${localOnlyCnt}건 포함)</b>` : ''}</small>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
          ${localOnlyCnt ? `<button type="button" class="btn primary" id="a4-sync-local-to-server" style="padding:5px 10px;font-size:11.5px;">${window.fitdSharedSync?.getStatus()?.hasWriteKey ? `공용 원장에 올리기 (${localOnlyCnt})` : `팀 공유 연결 후 올리기 (${localOnlyCnt})`}</button>` : ''}
          <button type="button" class="btn quiet" id="a4-team-sync-inline" style="padding:5px 10px;font-size:11.5px;">팀 공유 설정</button>
          <button type="button" class="btn quiet" id="a4-ledger-csv" style="padding:5px 10px;font-size:11.5px;">성과 백데이터 CSV</button>
          ${!window.fitdSharedSync || window.fitdSharedSync.isOwner() ? `<button type="button" class="btn quiet" id="a4-goto-book">포지션 모니터(#book) 전체 보기</button>` : ''}
        </div>
      </div>
      ${
        openPositions.length
          ? `<div class="table-scroll">
              <table class="wide-table" style="font-size:12px;">
                <thead><tr><th>포지션</th><th>전략</th><th>시그널 / 진입일</th><th class="number">평균 단가</th><th class="number">현재 규모</th><th class="number">미실현 손익 (USD)</th><th>상태</th><th style="text-align:right;">액션</th></tr></thead>
                <tbody>
                  ${openPositions
                    .map((p) => {
                      const szTxt =
                        p.asset_class === 'Rates'
                          ? p.contracts
                            ? `${p.side1 > 0 ? '+' : '−'}${p.contracts} ct`
                            : `${fmtUsd(p.side1 * p.current_leg1_size)}/bp`
                          : `${fmtM(p.side1 * p.current_leg1_size)}${p.leg2 ? ` / ${fmtM(p.side2 * p.current_leg2_size)}` : ''}`;
                      const lotsSub = p.lots_count > 1 ? `<div class="pair-sub">${p.lots_count}회 분할 평단</div>` : '';
                      let avgPxHtml = '—';
                      let avgPxTitle = '';
                      if (p.asset_class === 'Rates' && p.entry_futures_px) {
                        avgPxHtml = `<b>${esc(fmtFutPx(p.core_id, p.entry_futures_px, 3))}</b>${lotsSub}`;
                        avgPxTitle = `십진수 평단 ${fmtNum(p.entry_futures_px, 4)}`;
                      } else if (p.asset_class === 'Rates' && p.average_entry_quote1) {
                        avgPxHtml = `<b>${fmtNum(p.average_entry_quote1, 3)}%</b>${lotsSub}`;
                      } else if (p.asset_class === 'FX' && p.average_entry_quote1) {
                        avgPxHtml = p.leg2 && p.average_entry_quote2
                          ? `<b>${fmtNum(p.average_entry_quote1, 4)}</b><div class="pair-sub">/ ${fmtNum(p.average_entry_quote2, 4)}${p.lots_count > 1 ? ` · ${p.lots_count}회` : ''}</div>`
                          : `<b>${fmtNum(p.average_entry_quote1, 4)}</b>${lotsSub}`;
                      }
                      const dtCell = p.signal_date
                        ? `<b>${esc(p.entry_date || '—')}</b><div class="pair-sub">시그널 ${esc(fmtMd(p.signal_date))}</div>`
                        : `<b>${esc(p.entry_date || '—')}</b>`;
                      const localTag = p._browser_local ? ` ${pill('브라우저 저장', 'amber')}` : '';
                      const bkTag = p.book_group === 'SHORT_TERM' || /^SHORT_TERM_/i.test(String(p.strategy || ''))
                        ? pill('단기 전술북', 'amber')
                        : pill('메인 7:3', 'blue');
                      return `<tr>
                        <td><b>${esc(p.name)}</b> ${bkTag}${localTag}<div class="pair-sub">${esc(p.notes || '')}</div></td>
                        <td>${pill(p.strategy, 'dark')}</td>
                        <td>${dtCell}</td>
                        <td class="number" title="${esc(avgPxTitle)}">${avgPxHtml}</td>
                        <td class="number"><b>${szTxt}</b></td>
                        <td class="number"><b class="${clsVal(p.unrealized_usd)}">${fmtUsd(p.unrealized_usd)}</b></td>
                        <td>${liveStatusPill(p.monitor)}</td>
                        <td style="text-align:right;white-space:nowrap;">
                          <button type="button" class="btn quiet a4-edit-pos" data-pid="${esc(p.id)}" style="padding:4px 8px;font-size:11px;">평단 교정</button>
                          ${p.asset_class === 'Rates' ? `<button type="button" class="btn quiet a4-roll-pos" data-pid="${esc(p.id)}" style="padding:4px 8px;font-size:11px;margin-left:3px;">롤오버</button>` : ''}
                          <button type="button" class="btn quiet a4-close-pos" data-pid="${esc(p.id)}" style="padding:4px 8px;font-size:11px;margin-left:3px;">청산</button>
                        </td>
                      </tr>`;
                    })
                    .join('')}
                </tbody>
              </table>
            </div>`
          : `<div style="padding:18px;text-align:center;color:var(--muted);font-size:12.5px;">
              현재 #book에 등록된 오픈 포지션이 없습니다. 위 <b>국채선물 / FX 실행 주문표</b>에서 <b>[주문 등록]</b>을 클릭해 실거래를 등록하세요.
            </div>`
      }
    </div>`;
}

// =========================================================================
// VIEW 2: 26-YEAR HISTORICAL REGIME SIMILARITY (싱크로율 TOP 8)
// =========================================================================
function renderAnalogView(data) {
  const an = data.analog_analysis;
  if (!an || !an.top8?.length) {
    return '<div class="panel" style="padding:20px;">싱크로율 분석 데이터가 없습니다. build_active_4e_snapshot.py를 실행하세요.</div>';
  }
  const sum = an.summary || {};
  const top8 = an.top8;
  const sel = top8.find((x) => x.rank === selectedAnalogRank) || top8[0];

  return `
    <!-- A. CURRENT REGIME 16-FACTOR DNA -->
    <div class="panel" style="margin-bottom:14px;">
      <div class="panel-head">
        <div>
          <h2 style="margin:0;">현재 FICC 국면 DNA (${esc(an.window_60d)} · 직전 60영업일)</h2>
          <small>26년 전체(2001~2026) 16개 금리·커브·FX·변동성·주식 팩터를 표준화해 방향(55%) + 강도(45%) 종합 싱크로율을 계산합니다.</small>
        </div>
        ${pill(`기준일 ${an.as_of}`, 'blue')}
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:6px;padding:10px 14px 14px;">
        ${(an.current_factors || [])
          .map((f) => {
            const z = Number(f.z26 || 0);
            const tone = Math.abs(z) >= 1.0 ? (z > 0 ? '#dc2626' : '#2563eb') : 'var(--ink)';
            return `<div style="border:1px solid var(--line);border-radius:8px;padding:6px 10px;background:var(--panel2);min-width:118px;">
              <div style="font-size:10.5px;color:var(--muted);font-weight:700;">${esc(f.name)}</div>
              <div style="font-size:13px;font-weight:900;color:${tone};margin-top:2px;">${fmtSigned(f.val, 1)}${esc(f.unit)} <span style="font-size:10.5px;font-weight:600;color:var(--muted);">(${fmtSigned(z, 1)}σ)</span></div>
            </div>`;
          })
          .join('')}
      </div>
    </div>

    <!-- B. TOP 8 SUMMARY KPI STRIP -->
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;margin-bottom:14px;">
      <div class="panel" style="padding:13px 15px;border-left:4px solid #0d9488;">
        <div style="font-size:11px;font-weight:700;color:var(--muted);">TOP 8 직후 3개월 · 메인 7:3 동적 평균</div>
        <div style="font-size:21px;font-weight:900;margin:4px 0;" class="${clsVal(sum.avg_3m)}">${fmtUsd(sum.avg_3m)}</div>
        <div style="font-size:11.5px;color:var(--muted);">중앙값 <b>${fmtUsd(sum.med_3m)}</b> · 승률 <b>${sum.win_3m}/8</b> (vs 기존 50/50 ${fmtK(sum.avg_w4_3m)})</div>
      </div>
      <div class="panel" style="padding:13px 15px;border-left:4px solid #f59e0b;">
        <div style="font-size:11px;font-weight:700;color:var(--muted);">TOP 8 직후 3개월 · 단기 전술북 & 통합</div>
        <div style="font-size:20px;font-weight:900;margin:4px 0;" class="${clsVal(sum.avg_comb_3m ?? sum.avg_3m)}">통합 ${fmtUsd(sum.avg_comb_3m ?? sum.avg_3m)}</div>
        <div style="font-size:11.5px;color:var(--muted);">단기 북 <b>${fmtK(sum.avg_st_3m ?? 0)}</b> (${sum.win_st_3m ?? 0}/8승) · 통합 승률 <b>${sum.win_comb_3m ?? sum.win_3m}/8</b></div>
      </div>
      <div class="panel" style="padding:13px 15px;border-left:4px solid #2563eb;">
        <div style="font-size:11px;font-weight:700;color:var(--muted);">해당월 & 직후 1개월(M+1) 성과</div>
        <div style="font-size:21px;font-weight:900;margin:4px 0;" class="${clsVal(sum.avg_m1)}">M+1 ${fmtUsd(sum.avg_m1)}</div>
        <div style="font-size:11.5px;color:var(--muted);">M+1 승률 <b>${sum.win_m1}/8</b> · 해당월 평균 ${fmtK(sum.avg_same_month)} (${sum.win_same_month}/8승)</div>
      </div>
      <div class="panel" style="padding:13px 15px;border-left:4px solid #d97706;">
        <div style="font-size:11px;font-weight:700;color:var(--muted);">직후 3개월 시장 공통 경향 & 평균 MDD</div>
        <div style="font-size:19px;font-weight:900;margin:4px 0;">10Y 하락 ${sum.cnt_us10_down}/8 · 플랫 ${sum.cnt_flattening}/8</div>
        <div style="font-size:11.5px;color:var(--muted);">US10Y 중앙 <b>${fmtSigned(sum.med_us10_3m_bp, 0)}bp</b> · 평균 3M MDD <b class="red">−${fmtUsd(sum.avg_mdd_3m, false)}</b></div>
      </div>
    </div>

    <!-- C. 60-DAY CUMULATIVE TRAJECTORY SVG -->
    <div class="panel" style="margin-bottom:14px;">
      <div class="panel-head">
        <div>
          <h2 style="margin:0;">TOP 8 유사 국면 직후 60영업일(3개월) 메인 7:3 동적배분 누적 손익 궤적</h2>
          <small>아래 표에서 국면을 클릭하면 파란색 강조선과 하단 상세 해부 카드가 즉시 전환됩니다. (Vol $0.8M · 메인 7:3 동적 기준)</small>
        </div>
      </div>
      <div style="padding:10px 14px 14px;">${renderAnalogTrajectoriesSvg(an, sel.rank)}</div>
    </div>

    <!-- D. TOP 8 MASTER TABLE -->
    <div class="panel" style="margin-bottom:14px;">
      <div class="panel-head">
        <div>
          <h2 style="margin:0;">과거 고(高)싱크로율 TOP 8 국면 — 당시 SB60 비중 · 포지션 · 직후 3개월 메인+단기 성과</h2>
          <small>최소 4개월(80영업일) 이상 떨어진 독립 국면만 추출 · 행 클릭 시 상세 분석</small>
        </div>
      </div>
      <div class="table-scroll">
        <table class="wide-table" style="font-size:11.8px;">
          <thead>
            <tr>
              <th>순위 / 과거 국면</th>
              <th class="number">종합 싱크로 (SB60·비중)</th>
              <th>당시 메인 보유 포지션 (E1 + FX4)</th>
              <th class="number">해당월 성과</th>
              <th class="number">M+1</th>
              <th class="number">M+2</th>
              <th class="number">M+3</th>
              <th class="number">직후 3M 메인 (단기/통합)</th>
              <th class="number">3M 시장 (10Y/2s10s/USD)</th>
            </tr>
          </thead>
          <tbody>
            ${top8
              .map((t) => {
                const isSel = t.rank === sel.rank;
                const e1Chips = (t.positions_2e?.e1 || []).map((raw) => {
                  const m = String(raw).match(/^([A-Z0-9]+)\s+(LONG|SHORT)(?:\s+\(HRP\s+(\d+)%\))?/i);
                  if (!m) return `<span style="display:inline-block;padding:1px 5px;border-radius:4px;background:var(--panel2);border:1px solid var(--line);font-size:10.5px;">${esc(raw)}</span>`;
                  const isL = m[2].toUpperCase() === 'LONG';
                  const bg = isL ? 'rgba(13,148,136,0.13)' : 'rgba(220,38,38,0.11)';
                  const fg = isL ? '#0f766e' : '#b91c1c';
                  const bd = isL ? 'rgba(13,148,136,0.32)' : 'rgba(220,38,38,0.30)';
                  return `<span title="${esc(raw)}" style="display:inline-block;padding:1px 5px;border-radius:4px;background:${bg};color:${fg};border:1px solid ${bd};font-size:10.3px;font-weight:700;">${esc(m[1])} ${isL ? 'L' : 'S'}${m[3] ? ` ${m[3]}%` : ''}</span>`;
                }).join(' ');
                const fxList = t.positions_2e?.fx4_pairs || [];
                const fxTxt = fxList.slice(0, 2).join(', ') + (fxList.length > 2 ? ` 외 ${fxList.length - 2}개` : '');
                const m1 = t.fwd_months?.[0]?.pnl || 0;
                const m2 = t.fwd_months?.[1]?.pnl || 0;
                const m3 = t.fwd_months?.[2]?.pnl || 0;
                return `<tr class="a4-analog-row" data-rank="${t.rank}" style="cursor:pointer;${isSel ? 'background:rgba(37,99,235,0.09);outline:1.5px solid #2563eb;' : ''}">
                  <td>
                    <b>#${t.rank} · ${esc(t.ym)}</b> <span class="muted">(${esc(t.date)})</span>
                    <div class="pair-sub">${esc(t.tag)}</div>
                  </td>
                  <td class="number">
                    <b style="font-size:13px;color:#2563eb;">${fmtNum(t.sim_all, 1)}%</b>
                    <div class="pair-sub">금리 ${fmtNum(t.sim_rates, 0)}% · FX ${fmtNum(t.sim_fx, 0)}%</div>
                    ${t.sb60 != null ? `<div class="pair-sub">SB60 ${fmtSigned(t.sb60, 2)} · <b>${fmtNum(t.w_e1_pct, 0)}:${fmtNum(t.w_e3_pct, 0)}</b></div>` : ''}
                  </td>
                  <td style="min-width:230px;max-width:295px;white-space:normal;word-break:keep-all;overflow-wrap:anywhere;line-height:1.45;">
                    <div style="display:flex;flex-wrap:wrap;gap:3px;align-items:center;margin-bottom:3px;">
                      <b style="font-size:10.5px;margin-right:2px;">E1:</b>${e1Chips || '<span class="muted" style="font-size:10.5px;">없음</span>'}
                    </div>
                    <div style="font-size:10.8px;color:var(--muted);white-space:normal;" title="${esc(fxList.join(' · '))}"><b>FX4 (${fxList.length}):</b> ${esc(fxTxt || '무포지션')}</div>
                  </td>
                  <td class="number">
                    <b class="${clsVal(t.same_month?.pnl)}">${fmtK(t.same_month?.pnl)}</b>
                    <div class="pair-sub">E1 ${fmtK(t.same_month?.e1)} / FX ${fmtK(t.same_month?.e3)}</div>
                  </td>
                  <td class="number ${clsVal(m1)}">${fmtK(m1)}</td>
                  <td class="number ${clsVal(m2)}">${fmtK(m2)}</td>
                  <td class="number ${clsVal(m3)}">${fmtK(m3)}</td>
                  <td class="number">
                    <b class="${clsVal(t.fwd_3m?.pnl)}" style="font-size:12.5px;">${fmtK(t.fwd_3m?.pnl)}</b>
                    <div class="pair-sub">단기 <b class="${clsVal(t.fwd_3m?.st_pnl)}">${fmtK(t.fwd_3m?.st_pnl ?? 0)}</b> · 통합 <b class="${clsVal(t.fwd_3m?.comb_pnl)}">${fmtK(t.fwd_3m?.comb_pnl ?? t.fwd_3m?.pnl)}</b></div>
                    <div class="pair-sub red">MDD −${fmtK(t.fwd_3m?.mdd, false)}</div>
                  </td>
                  <td class="number">
                    <span>${fmtSigned(t.fwd_3m?.us10_bp, 0)}bp / ${fmtSigned(t.fwd_3m?.slp_bp, 0)}bp</span>
                    <div class="pair-sub">USD ${fmtSigned(t.fwd_3m?.usd_pct, 1)}% · 50/50 ${fmtK(t.fwd_3m?.w4_pnl)}</div>
                  </td>
                </tr>`;
              })
              .join('')}
          </tbody>
        </table>
      </div>
    </div>

    <!-- E. SELECTED ANALOG DEEP DIVE CARD -->
    <div class="panel">
      <div class="panel-head">
        <div>
          <h2 style="margin:0;">선택 국면 상세 해부 — #${sel.rank} · ${esc(sel.date)} (${esc(sel.tag)} · 싱크로율 ${fmtNum(sel.sim_all, 1)}%)</h2>
          <small>당시 레벨: US2Y ${fmtNum(sel.levels?.us2, 2)}% · US10Y ${fmtNum(sel.levels?.us10, 2)}% · DE2Y ${fmtNum(sel.levels?.de2, 2)}% · 2s10s ${fmtSigned(sel.levels?.us_2s10s, 0)}bp · MOVE ${fmtNum(sel.levels?.move, 0)} · EUR ${fmtNum(sel.levels?.eur, 3)} · JPY ${fmtNum(sel.levels?.jpy, 1)} · AUD ${fmtNum(sel.levels?.aud, 3)} · KRW ${fmtNum(sel.levels?.krw, 0)}</small>
        </div>
        ${pill((sel.fwd_3m?.pnl || 0) >= 0 ? '3M 흑자 전개' : '3M 조정 전개', (sel.fwd_3m?.pnl || 0) >= 0 ? 'green' : 'red')}
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:12px;padding:12px 14px;">
        <div style="border:1px solid var(--line);border-radius:10px;padding:12px;background:var(--panel2);">
          <div style="font-size:12px;font-weight:800;margin-bottom:8px;">당시 2엔진 실제 보유 포지션 & 해당월(${esc(sel.same_month?.ym)}) 성과</div>
          <div style="font-size:12px;line-height:1.7;overflow-wrap:anywhere;word-break:keep-all;">
            <div><b>① E1 A2 국채 (HRP+롤캐리):</b> ${esc((sel.positions_2e?.e1 || []).join(' · ') || '무포지션')}</div>
            <div><b>② FX4 평균회귀</b> (Stress ${fmtNum(sel.positions_2e?.fx4_stress, 2)} · ${sel.positions_2e?.fx4_allow ? '허용' : '중단'}):<br>
              <span class="muted">${esc((sel.positions_2e?.fx4_pairs || []).join(' · ') || '무포지션')}</span>
            </div>
            <div style="margin-top:8px;padding-top:8px;border-top:1px solid var(--line);">
              <b>해당월(${esc(sel.same_month?.ym)}) 2엔진 손익:</b>
              <b class="${clsVal(sel.same_month?.pnl)}">${fmtUsd(sel.same_month?.pnl)}</b>
              (E1 ${fmtK(sel.same_month?.e1)} / FX4 ${fmtK(sel.same_month?.e3)} · 월중 DD −${fmtK(sel.same_month?.mdd, false)})
            </div>
          </div>
        </div>

        <div style="border:1px solid var(--line);border-radius:10px;padding:12px;background:var(--panel2);">
          <div style="font-size:12px;font-weight:800;margin-bottom:8px;">직후 3개월 (M+1 / M+2 / M+3) 시장 궤적 & 2엔진 월별 성과</div>
          <table class="wide-table" style="font-size:11.5px;">
            <thead><tr><th>구간</th><th class="number">US2Y/10Y</th><th class="number">2s10s</th><th class="number">USD/SPX</th><th class="number">2엔진 손익</th><th class="number">E1 / FX4</th></tr></thead>
            <tbody>
              ${(sel.fwd_months || [])
                .map(
                  (fm) => `<tr>
                    <td><b>${esc(fm.m)}</b> <span class="muted">${esc(fm.span)}</span></td>
                    <td class="number">${fmtSigned(fm.us2_bp, 0)} / ${fmtSigned(fm.us10_bp, 0)}bp</td>
                    <td class="number">${fmtSigned(fm.slp_bp, 0)}bp</td>
                    <td class="number">${fmtSigned(fm.usd_pct, 1)}% / ${fmtSigned(fm.spx_pct, 1)}%</td>
                    <td class="number"><b class="${clsVal(fm.pnl)}">${fmtK(fm.pnl)}</b></td>
                    <td class="number">${fmtK(fm.e1)} / ${fmtK(fm.e3)}</td>
                  </tr>`
                )
                .join('')}
              <tr style="font-weight:800;border-top:1.5px solid var(--line);">
                <td>3M 합계</td>
                <td class="number">${fmtSigned(sel.fwd_3m?.us2_bp, 0)} / ${fmtSigned(sel.fwd_3m?.us10_bp, 0)}bp</td>
                <td class="number">${fmtSigned(sel.fwd_3m?.slp_bp, 0)}bp</td>
                <td class="number">USD ${fmtSigned(sel.fwd_3m?.usd_pct, 1)}%</td>
                <td class="number ${clsVal(sel.fwd_3m?.pnl)}">${fmtK(sel.fwd_3m?.pnl)}</td>
                <td class="number">${fmtK(sel.fwd_3m?.e1)} / ${fmtK(sel.fwd_3m?.e3)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>`;
}

// =========================================================================
// VIEW 3: PERFORMANCE & MONTHLY ANALYSIS (5Y MTM HEATMAP + 4x4 CORR)
// =========================================================================
function render5yMonthlyHeatmap(decomp, mode) {
  if (!Array.isArray(decomp) || !decomp.length) return '';
  const byYr = {};
  decomp.forEach((r) => {
    const y = r.ym.slice(0, 4);
    const mo = Number(r.ym.slice(5, 7));
    if (!byYr[y]) byYr[y] = {};
    byYr[y][mo] = r;
  });
  const yrs = Object.keys(byYr).sort();
  const months = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  const cellBg = (v) => {
    if (v == null || Math.abs(v) < 1) return 'transparent';
    const alpha = Math.min(0.32, 0.06 + (Math.abs(v) / 450000) * 0.26);
    return v > 0 ? `rgba(13,148,136,${alpha.toFixed(2)})` : `rgba(220,38,38,${alpha.toFixed(2)})`;
  };
  const fmtCell = (v) => (v == null ? '—' : Math.abs(v) < 500 ? '0' : (v > 0 ? '+' : '−') + Math.round(Math.abs(v) / 1000));
  const rowSpec =
    mode === 'COMB'
      ? [{ key: 'comb', lbl: '통합 합계', bold: true }]
      : mode === 'MAIN'
      ? [{ key: 'e1', lbl: '메인 E1' }, { key: 'e3', lbl: '메인 FX4' }, { key: 'main', lbl: '↳ 메인 소계', bold: true }]
      : mode === 'ST'
      ? [{ key: 'st_bond', lbl: '단기 UXY' }, { key: 'st_fx', lbl: '단기 FX' }, { key: 'st', lbl: '↳ 단기 소계', bold: true }]
      : [
          { key: 'e1', lbl: '메인① E1' },
          { key: 'e3', lbl: '메인② FX4' },
          { key: 'st_bond', lbl: '단기③ UXY' },
          { key: 'st_fx', lbl: '단기④ FX' },
          { key: 'comb', lbl: '↳ 통합 합계', bold: true },
        ];

  return `<div class="table-scroll">
    <table class="wide-table" style="font-size:11.3px;">
      <thead>
        <tr>
          <th style="min-width:110px;">연도 / 전략</th>
          <th class="number">월간 승률</th>
          ${months.map((m) => `<th class="number">${m}월</th>`).join('')}
          <th class="number">연간 합계</th>
        </tr>
      </thead>
      <tbody>
        ${yrs.map((yr) => {
          const ymObj = byYr[yr];
          return rowSpec.map((rs, rIdx) => {
            const vals = months.map((m) => (ymObj[m] ? Number(ymObj[m][rs.key] || 0) : null));
            const valid = vals.filter((v) => v != null);
            const pos = valid.filter((v) => v > 0).length;
            const tot = valid.reduce((a, b) => a + b, 0);
            const wr = valid.length ? Math.round((100 * pos) / valid.length) : 0;
            return `<tr style="${rs.bold ? 'border-bottom:2px solid var(--line);font-weight:800;background:rgba(15,23,42,0.025);' : ''}">
              <td>${rIdx === 0 ? `<b>${yr}</b> ` : '<span style="display:inline-block;width:32px;"></span>'}<span class="${rs.bold ? '' : 'muted'}">${rs.lbl}</span></td>
              <td class="number muted">${pos}/${valid.length} (${wr}%)</td>
              ${vals.map((v) => `<td class="number ${v == null ? 'muted' : clsVal(v)}" style="background:${cellBg(v)};">${fmtCell(v)}</td>`).join('')}
              <td class="number ${clsVal(tot)}"><b>${fmtK(tot)}</b></td>
            </tr>`;
          }).join('');
        }).join('')}
      </tbody>
    </table>
  </div>`;
}

function renderPerfView(data, s) {
  const s5 = s.summary_5y || {};
  const s11 = s.summary_11y || {};
  const s26 = s.summary_26y || {};
  const m5 = s.monthly_5y || [];
  const ann11 = s.annual_11y || [];
  const ann26 = s.annual_26y || [];
  const regs = s.regimes_26y || [];
  const corr = data.corr_matrix || {};
  const decomp5y = data.monthly_5y_decomp || [];
  const isComb = selectedSetting === 'B';

  return `
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;margin-bottom:14px;">
      <div class="panel" style="padding:13px 15px;">
        <div style="font-size:11px;font-weight:700;color:var(--muted);">최근 5년 (2022~2026)</div>
        <div style="font-size:21px;font-weight:900;margin:4px 0;" class="green">${fmtM(s5.tot)} <span style="font-size:13px;color:var(--muted);">Shp ${fmtNum(s5.shp, 2)}</span></div>
        <div style="font-size:11.5px;color:var(--muted);">MDD ${fmtM(-s5.mdd)} · 월승률 <b>${fmtNum(s5.win_m_pct, 1)}%</b> (${s5.pos_m}/${s5.tot_m}) · ${s5.pos_y}/${s5.tot_y}년 흑자</div>
      </div>
      <div class="panel" style="padding:13px 15px;">
        <div style="font-size:11px;font-weight:700;color:var(--muted);">11.1년 실선물 (2015~2026)</div>
        <div style="font-size:21px;font-weight:900;margin:4px 0;">${fmtK(s11.ann)}/y <span style="font-size:13px;color:var(--muted);">Shp ${fmtNum(s11.shp, 2)}</span></div>
        <div style="font-size:11.5px;color:var(--muted);">누적 ${fmtM(s11.tot)} · MDD ${fmtM(-s11.mdd)} · 월승률 ${fmtNum(s11.win_m_pct, 1)}%</div>
      </div>
      <div class="panel" style="padding:13px 15px;">
        <div style="font-size:11px;font-weight:700;color:var(--muted);">26년 장기 (2001~2026)</div>
        <div style="font-size:21px;font-weight:900;margin:4px 0;">${fmtK(s26.ann)}/y <span style="font-size:13px;color:var(--muted);">Shp ${fmtNum(s26.shp, 2)}</span></div>
        <div style="font-size:11.5px;color:var(--muted);">누적 ${fmtM(s26.tot)} · MDD ${fmtM(-s26.mdd)} · ${s26.pos_y}/${s26.tot_y}년 흑자</div>
      </div>
      <div class="panel" style="padding:13px 15px;">
        <div style="font-size:11px;font-weight:700;color:var(--muted);">실현 변동성 · 4전략 분산</div>
        <div style="font-size:21px;font-weight:900;margin:4px 0;">${fmtM(s11.ann_vol, false)}/yr</div>
        <div style="font-size:11.5px;color:var(--muted);">메인↔단기 일간상관 <b>${fmtSigned(data.short_term?.sleeves?.corr_st_main_d ?? 0.26, 2)}</b> · 월말 MTM 기준</div>
      </div>
    </div>

    <div class="panel" style="margin-bottom:14px;">
      <div class="panel-head">
        <div>
          <h2 style="margin:0;">최근 5년 누적 손익 곡선 — 메인 7:3 동적 vs 통합(메인+단기) vs 기존 50/50 비교</h2>
          <small>${esc(s.desc || '')}</small>
        </div>
        <button type="button" class="btn quiet" id="a4-csv-59m">월간 분해 CSV 다운로드</button>
      </div>
      <div style="padding:10px 14px 14px;">${renderMonthlyEquitySvg(data, selectedSetting)}</div>
    </div>

    ${decomp5y.length ? `
    <div class="panel" style="margin-bottom:14px;">
      <div class="panel-head">
        <div>
          <h2 style="margin:0;">최근 5년(2022~2026) 월간 MTM 손익 분해 히트맵 (단위: $1k · 월말 미실현 포함)</h2>
          <small>메인 북 7:3 동적($0.8M) + 단기 전술북 T200($0.2M) 각 전략별 월간 발생 손익(Mark-to-Market) 기준</small>
        </div>
        <div class="segmented" role="group" aria-label="월간 히트맵 보기 전환">
          ${[['ALL', '전체 분해'], ['COMB', '통합 합계'], ['MAIN', '메인 7:3'], ['ST', '단기 전술북']].map(([k, l]) =>
            `<button type="button" data-mv="${k}" class="${monthlyView === k ? 'on' : ''}">${l}</button>`
          ).join('')}
        </div>
      </div>
      ${render5yMonthlyHeatmap(decomp5y, monthlyView)}
    </div>` : ''}

    <div class="panel" style="margin-bottom:14px;">
      <div class="panel-head">
        <h2 style="margin:0;">연도별 · 9대 매크로 국면별 성과</h2>
        <div class="segmented">
          <button type="button" data-perf-p="11Y" class="${perfPeriod === '11Y' ? 'on' : ''}">11.1년 실선물</button>
          <button type="button" data-perf-p="26Y" class="${perfPeriod === '26Y' ? 'on' : ''}">26년 장기</button>
          <button type="button" data-perf-p="REGIMES" class="${perfPeriod === 'REGIMES' ? 'on' : ''}">9대 매크로 국면</button>
        </div>
      </div>
      <div class="table-scroll">
        ${
          perfPeriod === 'REGIMES'
            ? `<table class="wide-table" style="font-size:12px;">
                <thead><tr><th>매크로 국면</th><th class="number">누적 손익</th><th class="number">연평균 손익</th><th class="number">Sharpe</th><th class="number">구간 MDD</th></tr></thead>
                <tbody>${regs.map((r) => `<tr><td><b>${esc(r.label)}</b></td><td class="number ${clsVal(r.tot)}"><b>${fmtUsd(r.tot)}</b></td><td class="number ${clsVal(r.ann)}">${fmtUsd(r.ann)}</td><td class="number"><b>${fmtSigned(r.shp, 2)}</b></td><td class="number red">${fmtUsd(-r.mdd)}</td></tr>`).join('')}</tbody>
              </table>`
            : `<table class="wide-table" style="font-size:12px;">
                <thead><tr><th>연도</th><th>구간</th><th class="number">합산 손익</th><th class="number">연중 DD</th><th class="number">메인① E1 국채</th><th class="number">메인② FX4</th>${isComb ? '<th class="number">단기③ UXY 3B</th><th class="number">단기④ FX 1E-5</th>' : ''}</tr></thead>
                <tbody>${(perfPeriod === '11Y' ? ann11 : ann26).slice().reverse().map((r) => `<tr>
                  <td><b>${esc(r.year)}</b></td><td>${pill(r.period, r.period === '5Y' ? 'blue' : 'neutral')}</td>
                  <td class="number ${clsVal(r.pnl)}"><b>${fmtUsd(r.pnl)}</b></td>
                  <td class="number red">${fmtUsd(-r.yr_dd)}</td>
                  <td class="number ${clsVal(r.e1)}">${fmtK(r.e1)}</td>
                  <td class="number ${clsVal(r.e3)}">${fmtK(r.e3)}</td>
                  ${isComb ? `<td class="number ${clsVal(r.e2)}">${fmtK(r.e2)}</td><td class="number ${clsVal(r.e4)}">${fmtK(r.e4)}</td>` : ''}
                </tr>`).join('')}</tbody>
              </table>`
        }
      </div>
    </div>

    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(440px,1fr));gap:14px;">
      <div class="panel">
        <div class="panel-head"><h2 style="margin:0;">최근 60개월 월간 손익표 (최신순 · ${esc(s.key === 'B' ? '통합 북' : s.key === 'A' ? '메인 7:3' : '기존 50/50')})</h2></div>
        <div class="table-scroll" style="max-height:360px;overflow-y:auto;">
          <table class="wide-table" style="font-size:11.8px;">
            <thead><tr><th>연월</th><th class="number">월간 손익</th><th class="number">누적 손익</th><th class="number">메인 E1</th><th class="number">메인 FX4</th>${isComb ? '<th class="number">단기 UXY</th><th class="number">단기 FX</th>' : ''}</tr></thead>
            <tbody>${m5.slice().reverse().map((r) => `<tr>
              <td><b>${esc(r.ym)}</b></td>
              <td class="number ${clsVal(r.pnl)}"><b>${fmtK(r.pnl)}</b></td>
              <td class="number">${fmtM(r.cum)}</td>
              <td class="number ${clsVal(r.e1)}">${fmtK(r.e1)}</td>
              <td class="number ${clsVal(r.e3)}">${fmtK(r.e3)}</td>
              ${isComb ? `<td class="number ${clsVal(r.e2)}">${fmtK(r.e2)}</td><td class="number ${clsVal(r.e4)}">${fmtK(r.e4)}</td>` : ''}
            </tr>`).join('')}</tbody>
          </table>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head"><h2 style="margin:0;">4전략 일간 상관관계 매트릭스 (26년 · 메인 vs 단기 분산 확인)</h2></div>
        <div class="table-scroll">
          <table class="wide-table" style="font-size:12px;">
            <thead><tr><th>전략</th>${(corr.labels || []).map((l) => `<th class="number">${esc(l)}</th>`).join('')}</tr></thead>
            <tbody>${(corr.matrix_26y || corr.c26 || []).map((row, i) => `<tr><td><b>${esc(corr.labels?.[i] || '')}</b></td>${row.map((v, j) => `<td class="number" style="font-weight:${i === j ? 800 : 600};">${fmtNum(v, 2)}</td>`).join('')}</tr>`).join('')}</tbody>
          </table>
        </div>
        ${(data.attribution?.e1_instruments || []).length ? `
        <div class="panel-head" style="border-top:1px solid var(--line);margin-top:6px;"><h3 style="margin:0;font-size:13px;">A2 국채 6종목별 귀속 (11.1년 실선물)</h3></div>
        <div class="table-scroll">
          <table class="wide-table" style="font-size:11.5px;">
            <thead><tr><th>종목</th><th class="number">평균 HRP</th><th class="number">11Y 손익 (1x)</th><th class="number">11Y SR</th><th class="number">방향 전환</th><th class="number">PF</th></tr></thead>
            <tbody>${data.attribution.e1_instruments.map((x) => `<tr>
              <td><b>${esc(x.name)}</b></td>
              <td class="number">${x.hrp_w_avg != null ? fmtNum(x.hrp_w_avg, 1) + '%' : '—'}</td>
              <td class="number ${clsVal(x.pnl_11y)}"><b>${fmtUsd(x.pnl_11y)}</b></td>
              <td class="number">${x.shp_11y != null ? fmtNum(x.shp_11y, 2) : '—'}</td>
              <td class="number">${x.trades}회</td>
              <td class="number">${fmtNum(x.pf, 2)}</td>
            </tr>`).join('')}</tbody>
          </table>
        </div>` : ''}
      </div>
    </div>`;
}

// =========================================================================
// VIEW 4 & 5: RULES & AUDIT (2027 PRODUCTION RULEBOOK)
// =========================================================================
function renderRulesView(data) {
  const m = data.meta || {};
  const dyn = data.dynamic_alloc || {};
  return `
    <div class="panel">
      <div class="panel-head">
        <div>
          <h2 style="margin:0;">FITD 2027 확정 전략 룰북 — 메인 7:3 동적배분 + 단기 전술북 (4전략 통합 체계)</h2>
          <small>${esc(m.carry_source || '')}</small>
        </div>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:12px;padding:14px;">
        <div style="border:1px solid var(--line);border-left:4px solid #7c3aed;border-radius:10px;padding:14px;background:var(--panel2);">
          <div style="font-weight:900;font-size:13.5px;margin-bottom:6px;">Layer 1 · 월간 주식-채권 상관(SB60) 7:3 동적배분</div>
          <ul style="margin:0;padding-left:16px;font-size:12px;line-height:1.7;color:var(--muted);">
            <li><b>핵심 지표 (SB60)</b>: 최근 60영업일 S&amp;P500 일간수익률과 미 국채 10Y 가격변화(−Δ금리)의 상관계수 (현재 <b>${fmtSigned(dyn.sb60_now, 3)}</b>)</li>
            <li><b>목표 비중 산식</b>: <code>w_E1 = 50% + 20% × clip((−0.075 − SB60) / 0.175, −1, +1)</code> → <b>70:30 ↔ 30:70</b> 범위 내 자동 조절</li>
            <li><b>리밸런싱 규칙</b>: 매월 1일(첫 영업일) 기준 목표 비중이 기존 비중과 <b>±5%p 이상</b> 차이 날 때만 실행 (연 평균 ~${fmtNum(dyn.rebal_per_yr ?? 3.5, 1)}회)</li>
            <li><b>경제적 논리</b>: 주식-채권 음(−)상관(전통적 경기둔화·안전자산 랠리)엔 <b>국채 추세 70%</b>, 양(+)상관(인플레·박스권)엔 <b>FX4 캐리 70%</b>로 자동 대응</li>
          </ul>
        </div>
        <div style="border:1px solid var(--line);border-left:4px solid #2563eb;border-radius:10px;padding:14px;background:var(--panel2);">
          <div style="font-weight:900;font-size:13.5px;margin-bottom:6px;">메인 ① · A2 US/DE 국채 6종목 HRP + 롤캐리 25%</div>
          <ul style="margin:0;padding-left:16px;font-size:12px;line-height:1.7;color:var(--muted);">
            <li><b>유니버스</b>: 미국 3종(<code>TU · FV · UXY</code>) + 독일 3종(<code>DU · OE · RX</code>) 전 만기 6종목 대칭 운용</li>
            <li><b>복합 신호 (75:25)</b>: 6주기 다중 추세 EWMA(반감기 5 vs 21~126D, 과열감쇠) <b>75%</b> + 근월−차근월 선물 롤캐리(21D 평활) <b>25%</b></li>
            <li><b>비중 &amp; 버퍼</b>: 월 1회 126D 축소 상관행렬 <b>HRP 자동 분산</b> · 신호 0.10 밴드 &amp; 10% 무거래 버퍼 · 국가 40% / 전체 65% 위험 상한</li>
            <li><b>청산 기준</b>: 복합신호 <code>S_band</code>가 0.00 교차 시 방향 반전/청산 · 보유 중 ±15% 이내 계약수 변화는 무시</li>
          </ul>
        </div>
        <div style="border:1px solid var(--line);border-left:4px solid #0d9488;border-radius:10px;padding:14px;background:var(--panel2);">
          <div style="font-weight:900;font-size:13.5px;margin-bottom:6px;">메인 ② · Layer 2 FX4 평균회귀 (HC −$25k · FX-PC1)</div>
          <ul style="margin:0;padding-left:16px;font-size:12px;line-height:1.7;color:var(--muted);">
            <li><b>적정가 &amp; 진입</b>: 10통화 45페어 70D 2요인 OLS(실BBG 2Y 금리차) · <code>2.4 ≤ |2F-Z| &lt; 3.85</code> · 3M 캐리 ≥ +1.0% · 기대엣지 ≥ 8배</li>
            <li><b>Layer 2 개선 ① (하드캡 완화)</b>: 조기 손절(Whipsaw) 방지를 위해 원시 하드캡을 −$20k → <b>−$25k (1.25x)</b>로 완화</li>
            <li><b>Layer 2 개선 ② (FX-PC1 집중도 틸트)</b>: 10통화 60D 상관행렬 제1주성분 비중 <code>≥ 0.52</code> 시 최대 <b>1.35x</b> 확대, <code>0.42~0.52</code> 중립 <b>0.80x</b>, <code>≤ 0.42</code> <b>1.00x</b></li>
            <li><b>방어</b>: 최대 6페어 · 통화당 2개 · |Net Beta| ≤ 2.0 · S4 스트레스 ≥ 1.25 신규 중단(0.35x) · TP ±0.2σ / 손절 4.0σ·−$25k / 20D TF</li>
          </ul>
        </div>
        <div style="border:1px solid var(--line);border-left:4px solid #f59e0b;border-radius:10px;padding:14px;background:var(--panel2);">
          <div style="font-weight:900;font-size:13.5px;margin-bottom:6px;">단기 ③ · 단기 금리 전술 (국채 3B · UXY 단독 집행)</div>
          <ul style="margin:0;padding-left:16px;font-size:12px;line-height:1.7;color:var(--muted);">
            <li><b>신호 참조(6종) vs 집행(1종)</b>: 미·독 국채 6종(<code>TU·FV·UXY·DU·OE·RX</code>)을 모두 스캔하되 실제 체결은 유동성 최상위 <b>UXY 단독</b></li>
            <li><b>1차 게이트 (글로벌 일치)</b>: 6종 중 <code>(EMA 3D − EMA 15D) / (20D변동성×√15)</code>가 <b>5종목 이상</b> 같은 방향(±0.25 초과)일 때만 허용</li>
            <li><b>2차 게이트 (CTA 확인)</b>: UXY의 FITD CTA 단중기(7·14·21D 평균)가 같은 방향으로 <b>±0.25 이상</b>일 때만 체결</li>
            <li><b>청산 &amp; 리밸런싱</b>: 동일 방향 <b>±15% 데드밴드</b> · 글로벌 5/6 붕괴 또는 UXY CTA ±0.25 이탈 시 즉시 청산 (연 ~8회 세션)</li>
          </ul>
        </div>
        <div style="border:1px solid var(--line);border-left:4px solid #ec4899;border-radius:10px;padding:14px;background:var(--panel2);">
          <div style="font-weight:900;font-size:13.5px;margin-bottom:6px;">단기 ④ · 단기 FX 전술 (2Y 금리차 선행 1E-5)</div>
          <ul style="margin:0;padding-left:16px;font-size:12px;line-height:1.7;color:var(--muted);">
            <li><b>유니버스</b>: 유동성 최상위 G10 7통화 vs USD (<code>EUR · GBP · AUD · NZD · CAD · JPY · CHF</code> · 편도 2bp)</li>
            <li><b>게이트 ① (금리차 급변)</b>: 최근 5영업일 상대국−미국 2Y 금리차 변화 <code>|z_dy| ≥ 1.25</code></li>
            <li><b>게이트 ② (뒷북 추격 차단)</b>: <code>진입방향 × z_fx &lt; 0.5 × |z_dy|</code> — 환율이 아직 금리차의 절반도 못 따라왔을 때만 진입</li>
            <li><b>게이트 ③ &amp; 청산</b>: 3M 선도환 연율 캐리 <b>≥ +0.5%</b> · 진입 후 최고/최저점 대비 <b>2.5 ATR 트레일링 스톱</b> 또는 <b>최대 10영업일</b> 청산</li>
          </ul>
        </div>
        <div style="border:1px solid var(--line);border-left:4px solid #475569;border-radius:10px;padding:14px;background:var(--panel2);">
          <div style="font-weight:900;font-size:13.5px;margin-bottom:6px;">통합 리스크 예산 · 실무 주문 집행 수칙</div>
          <ul style="margin:0;padding-left:16px;font-size:12px;line-height:1.7;color:var(--muted);">
            <li><b>권장 체급</b>: <b>메인 7:3 동적 북 연 Vol $0.8M</b> (일 1σ ~$50k) + <b>별도 단기 전술북 연 Vol $0.2M</b> (T200 권장 · UXY 평균 ~38ct / FX 건당 ~$1.3M)</li>
            <li><b>북 분리 원장</b>: 단기 전술북은 <code>SHORT_TERM_UXY_3B</code> / <code>SHORT_TERM_FX_1E5</code> 태그로 등록되어 메인 북 포지션과 자동 합산·상계되지 않고 독립 손익 추적</li>
            <li><b>운용 루틴</b>: 매일 아침 전일 뉴욕 종가 기준 신규 시그널·트레일링 스톱 확인 → 매월 첫 영업일 SB60 7:3 비중 및 HRP 리밸런싱 → 분기 만기 5영업일 전 롤오버</li>
          </ul>
        </div>
      </div>
    </div>`;
}

function renderAuditView(data) {
  const st = data.stress_table || [];
  return `
    <div class="panel">
      <div class="panel-head">
        <div>
          <h2 style="margin:0;">거래비용 스트레스(1.5x / 2.0x) · SB60 밴드 · A2 롤캐리 고원 검증</h2>
          <small>메인 7:3 동적배분($0.8M) 및 통합 북(메인+단기 $0.2M) 기준 26년 장기 및 11.1년 실선물 강건성 검증 결과입니다.</small>
        </div>
      </div>
      <div class="table-scroll">
        <table class="wide-table" style="font-size:12px;">
          <thead><tr><th>테스트 시나리오</th><th class="number">26Y Sharpe</th><th class="number">11.1Y Sharpe</th><th class="number">5Y 총손익</th><th class="number">11.1Y MDD</th><th>판정</th></tr></thead>
          <tbody>${st.map((r) => `<tr>
            <td><b>${esc(r.label)}</b></td>
            <td class="number"><b>${fmtNum(r.shp_26y ?? r.a_26_shp, 2)}</b></td>
            <td class="number"><b>${fmtNum(r.shp_11y ?? r.a_11_shp, 2)}</b></td>
            <td class="number ${clsVal(r.tot_5y)}">${r.tot_5y != null ? fmtM(r.tot_5y) : '—'}</td>
            <td class="number red">${r.mdd_11y != null ? fmtM(-r.mdd_11y) : '—'}</td>
            <td>${pill(r.verdict || '통과', 'green')}</td>
          </tr>`).join('')}</tbody>
        </table>
      </div>
    </div>`;
}

// =========================================================================
// MAIN RENDER ENTRYPOINT
// =========================================================================
export async function renderMomentumStrategy(target) {
  if (!target) return;
  if (!a4Data) {
    target.innerHTML = '<div class="panel" style="padding:28px;text-align:center;"><div class="spinner" style="margin:0 auto 12px;"></div><b>2엔진 50/50 실시간 운용 콕핏을 불러오는 중입니다...</b></div>';
  }
  const data = await fetchActive4ePayload(false);
  if (!data || data.error) {
    target.innerHTML = `<div class="panel" style="padding:20px;color:#dc2626;"><b>데이터 오류:</b> ${esc(data?.error || '스냅샷을 불러올 수 없습니다.')}</div>`;
    return;
  }
  if (activeTab === 'MY_POS') {
    try {
      const lr = await fetch('/api/desk-ledger?t=' + Date.now(), { cache: 'no-store' });
      if (lr.ok) ledgerData = await lr.json();
    } catch (e) {}
  }

  const s = data.settings?.[selectedSetting] || data.settings?.A;
  const lo = data.live_overlay || {};
  const scaleMul = getLinearVolScale();
  const isLive = lo.mode === 'live' && lo.bbg_connected;
  const fetchedTime = lo.fetched_at ? String(lo.fetched_at).replace('T', ' ').slice(0, 19) : '—';

  target.innerHTML = `
    <!-- TOP STICKY COMMAND BAR -->
    <div class="panel" style="padding:12px 14px;margin-bottom:14px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
      <div style="display:flex;align-items:center;flex-wrap:wrap;gap:8px;">
        <div class="segmented" role="group" aria-label="2엔진 화면 전환">
          <button type="button" data-a4-tab="COCKPIT" class="${activeTab === 'COCKPIT' ? 'on' : ''}">실시간 운용·액션</button>
          <button type="button" data-a4-tab="TRENDS" class="${activeTab === 'TRENDS' ? 'on' : ''}">금리·FX 추세 모니터</button>
          <button type="button" data-a4-tab="MY_POS" class="${activeTab === 'MY_POS' ? 'on' : ''}">포지션 성과분석</button>
          <button type="button" data-a4-tab="ANALOG" class="${activeTab === 'ANALOG' ? 'on' : ''}">싱크로율 분석 (TOP 8)</button>
          <button type="button" data-a4-tab="PERF" class="${activeTab === 'PERF' ? 'on' : ''}">성과·월간 분석</button>
          <button type="button" data-a4-tab="RULES" class="${activeTab === 'RULES' ? 'on' : ''}">전략 룰북</button>
          <button type="button" data-a4-tab="AUDIT" class="${activeTab === 'AUDIT' ? 'on' : ''}">스트레스 검증</button>
        </div>
        ${pill(`모델 종가 ${lo.base_as_of || data.meta?.as_of || '—'}`, 'neutral')}
        ${isLive ? pill(`BBG 실시간 · ${fetchedTime.slice(11, 16)} KST`, 'green') : pill('종가 모드', 'neutral')}
        ${(() => {
          const ts = window.fitdSharedSync?.getStatus();
          if (!ts) return '';
          if (ts.isLocalServer) {
            return `<button type="button" class="btn quiet" id="a4-team-sync-top" style="padding:3px 9px;font-size:11.5px;border-color:rgba(13,148,136,0.45);color:#0f766e;">팀 공유 원장 · 초대 링크</button>`;
          }
          if (ts.hasWriteKey) {
            return `<button type="button" class="btn quiet" id="a4-team-sync-top" style="padding:3px 9px;font-size:11.5px;border-color:rgba(13,148,136,0.45);color:#0f766e;">팀 공유 연결됨${ts.localPendingCount ? ` · 미업로드 ${ts.localPendingCount}` : ''}</button>`;
          }
          return `<button type="button" class="btn primary" id="a4-team-sync-top" style="padding:3px 9px;font-size:11.5px;">팀 공유 쓰기 연결</button>`;
        })()}
      </div>

      <div style="display:flex;align-items:center;flex-wrap:wrap;gap:8px;">
        <div class="segmented" role="group" aria-label="세팅 선택">
          <button type="button" data-a4-set="A" class="${selectedSetting === 'A' ? 'on' : ''}">세팅 A (메인 7:3 동적)</button>
          <button type="button" data-a4-set="B" class="${selectedSetting === 'B' ? 'on' : ''}">세팅 B ★ (통합 메인+단기)</button>
          <button type="button" data-a4-set="C" class="${selectedSetting === 'C' ? 'on' : ''}">세팅 C (기존 50/50 비교)</button>
        </div>

        ${
          selectedSetting === 'A'
            ? `<div class="segmented" role="group" aria-label="목표 연변동성 체급">
                ${[0.4, 0.6, 0.8, 1.0, 1.2]
                  .map((v) => `<button type="button" data-a4-vol="${v}" class="${Math.abs(customVolM - v) < 0.01 ? 'on' : ''}" title="목표 연 변동성 $${v}M/yr (일 1σ 약 $${Math.round((v * 1000) / Math.sqrt(252))}k)">$${v.toFixed(1)}M</button>`)
                  .join('')}
              </div>`
            : ''
        }

        <a href="./FITD_2Engine_Active_FICC_Guide.pdf" target="_blank" rel="noopener" class="btn quiet" style="text-decoration:none;">설명자료 PDF</a>
        <button type="button" class="btn quiet" id="a4-live-refresh" ${loading ? 'disabled' : ''}>BBG 즉시 갱신</button>
      </div>
    </div>

    ${
      activeTab === 'COCKPIT'
        ? renderCockpit(data, s, scaleMul)
        : activeTab === 'TRENDS'
        ? renderTrendsMonitorView(data, s, scaleMul, ctx?.getState?.())
        : activeTab === 'MY_POS'
        ? renderPositionAnalyticsView(data, ctx?.getState?.(), ledgerData)
        : activeTab === 'ANALOG'
        ? renderAnalogView(data)
        : activeTab === 'PERF'
        ? renderPerfView(data, s)
        : activeTab === 'RULES'
        ? renderRulesView(data)
        : renderAuditView(data)
    }
  `;

  // Bind controls
  target.querySelectorAll('[data-a4-tab]').forEach((b) => {
    b.onclick = () => {
      activeTab = b.dataset.a4Tab;
      renderMomentumStrategy(target);
    };
  });
  target.querySelectorAll('[data-a4-set]').forEach((b) => {
    b.onclick = () => {
      selectedSetting = b.dataset.a4Set;
      renderMomentumStrategy(target);
    };
  });
  target.querySelectorAll('[data-a4-vol]').forEach((b) => {
    b.onclick = () => {
      customVolM = Number(b.dataset.a4Vol);
      renderMomentumStrategy(target);
    };
  });
  target.querySelectorAll('[data-perf-p]').forEach((b) => {
    b.onclick = () => {
      perfPeriod = b.dataset.perfP;
      renderMomentumStrategy(target);
    };
  });
  target.querySelectorAll('[data-st-tier]').forEach((b) => {
    b.onclick = () => {
      stTier = b.dataset.stTier;
      renderMomentumStrategy(target);
    };
  });
  target.querySelectorAll('[data-mv]').forEach((b) => {
    b.onclick = () => {
      monthlyView = b.dataset.mv;
      renderMomentumStrategy(target);
    };
  });
  target.querySelectorAll('.a4-analog-row').forEach((tr) => {
    tr.onclick = () => {
      selectedAnalogRank = Number(tr.dataset.rank);
      renderMomentumStrategy(target);
    };
  });

  const jumpSt = target.querySelector('#a4-jump-st');
  if (jumpSt) {
    jumpSt.onclick = () => {
      const el = target.querySelector('#a4-st-board');
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
  }

  const jumpAnalog = target.querySelector('#a4-jump-analog');
  if (jumpAnalog) {
    jumpAnalog.onclick = () => {
      activeTab = 'ANALOG';
      renderMomentumStrategy(target);
    };
  }

  const refBtn = target.querySelector('#a4-live-refresh');
  if (refBtn) {
    refBtn.onclick = async () => {
      refBtn.disabled = true;
      refBtn.textContent = '갱신 중...';
      try {
        await ctx.api('/api/refresh', { mode: ctx.getState?.()?.data_mode || 'live' });
        lastStateKey = null;
        await ctx.onChange(true);
        ctx.toast('블룸버그 실시간 가격 및 2엔진 주문표를 갱신했습니다.');
      } catch (e) {
        ctx.toast('갱신 실패: ' + e.message);
      } finally {
        refBtn.disabled = false;
        refBtn.textContent = 'BBG 즉시 갱신';
      }
    };
  }

  const gotoBook = target.querySelector('#a4-goto-book');
  if (gotoBook) gotoBook.onclick = () => ctx.setTab('book');

  const triggerLedgerCsv = () => {
    const isLocal = location.hostname === 'localhost' || location.hostname === '127.0.0.1' || location.port === '8090';
    if (isLocal) {
      window.open('/api/desk-ledger.csv', '_blank');
      return;
    }
    const allPos = ctx?.getState?.()?.positions || [];
    const rows = [['id', 'status', 'strategy', 'asset_class', 'name', 'signal_date', 'entry_date', 'exit_date', 'side1', 'side2', 'leg1_size', 'leg2_size', 'contracts', 'entry_futures_px', 'entry_quote1', 'entry_quote2', 'realized_pnl', 'unrealized_pnl', 'pnl_currency', 'notes']];
    allPos.forEach((p) => {
      const mm = p.momentum_meta || {};
      rows.push([
        p.id, p.status, p.strategy, p.asset_class, p.name,
        p.signal_date || '', p.entry_date || '', p.exit_date || '',
        p.side1 || 0, p.side2 || 0, p.leg1_size || 0, p.leg2_size || 0,
        mm.contracts || '', mm.entry_futures_px || '',
        p.entry_quote1 || '', p.entry_quote2 || '',
        p.realized_pnl || 0, p.unrealized_pnl || 0, p.pnl_currency || 'USD', p.notes || '',
      ]);
    });
    downloadCsv(`fitd_desk_trade_ledger_${todayKst()}.csv`, rows);
    ctx.toast('성과 분석용 거래 백데이터 CSV를 다운로드했습니다.');
  };

  if (activeTab === 'TRENDS') {
    bindTrendsMonitorEvents(target, () => renderMomentumStrategy(target));
  }
  if (activeTab === 'MY_POS') {
    bindPositionAnalyticsEvents(target, () => renderMomentumStrategy(target), triggerLedgerCsv);
  }

  const ledgerCsvBtn = target.querySelector('#a4-ledger-csv');
  if (ledgerCsvBtn) {
    ledgerCsvBtn.onclick = triggerLedgerCsv;
  }

  if (window.fitdSharedSync?.consumeJustConnected?.()) {
    ctx.toast('팀 공유 클라우드 원장에 자동 연결되었습니다! 이제 어느 PC에서 등록해도 모든 PC에 즉시 공유됩니다.');
  }

  target.querySelectorAll('#a4-team-sync-top, #a4-team-sync-inline').forEach((btn) => {
    btn.onclick = () => openTeamSyncDialog();
  });

  const syncLocalBtn = target.querySelector('#a4-sync-local-to-server');
  if (syncLocalBtn) {
    syncLocalBtn.onclick = async () => {
      if (window.fitdSharedSync && !window.fitdSharedSync.isLocalServer) {
        if (!window.fitdSharedSync.getStatus().hasWriteKey) {
          openTeamSyncDialog();
          return;
        }
        syncLocalBtn.disabled = true;
        try {
          const r = await window.fitdSharedSync.uploadLocalPositions();
          ctx.toast(`브라우저 임시 포지션 ${r.uploaded}건을 팀 공유 클라우드 원장에 업로드 완료! 이제 모든 PC에서 보입니다.`);
          lastStateKey = null;
          await ctx.onChange(true);
        } catch (e) {
          ctx.toast('공용 원장 업로드 실패: ' + e.message);
        } finally {
          syncLocalBtn.disabled = false;
        }
        return;
      }
      syncLocalBtn.disabled = true;
      try {
        const raw = JSON.parse(localStorage.getItem('fitd-cloud-local-positions') || '[]');
        let okCnt = 0;
        const remain = [];
        for (const p of raw) {
          if (!p || p.status !== 'OPEN' || !p._browser_local) {
            remain.push(p);
            continue;
          }
          const payload = p._orig_payload || {
            action: 'manual_open',
            shape: p.shape || (p.leg2 ? 'PAIR' : 'SINGLE'),
            strategy: p.strategy || 'MANUAL',
            core_id: p.momentum_meta?.core_id || LEG1_TO_FUT[p.leg1] || undefined,
            contract: p.momentum_meta?.contract || undefined,
            contracts: p.momentum_meta?.contracts || undefined,
            entry_futures_px: p.momentum_meta?.entry_futures_px || undefined,
            rates_currency: p.pnl_currency || 'USD',
            total_dv01_usd: p.asset_class === 'Rates' ? Number(p.leg1_size || 0) : undefined,
            leg1: p.leg1,
            leg2: p.leg2 || null,
            side1: p.side1,
            side2: p.side2 || 0,
            mio1: p.asset_class === 'FX' ? Number(p.leg1_size || 0) / 1e6 : undefined,
            mio2: p.asset_class === 'FX' && p.leg2 ? Number(p.leg2_size || 0) / 1e6 : 0,
            quote1: p.entry_quote1,
            quote2: p.entry_quote2,
            signal_date: p.signal_date || '',
            entry_date: p.entry_date,
            notes: p.notes || '',
          };
          const resp = await fetch('http://localhost:8090/api/positions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
          if (resp.ok) okCnt += 1;
          else remain.push(p);
        }
        if (okCnt > 0) {
          localStorage.setItem('fitd-cloud-local-positions', JSON.stringify(remain));
          ctx.toast(`브라우저 임시 포지션 ${okCnt}건을 데스크 서버 백데이터로 이관 완료!`);
          lastStateKey = null;
          await ctx.onChange(true);
        } else {
          openTeamSyncDialog();
        }
      } catch (e) {
        openTeamSyncDialog();
      } finally {
        syncLocalBtn.disabled = false;
      }
    };
  }

  const csvBtn = target.querySelector('#a4-csv-59m');
  if (csvBtn) {
    csvBtn.onclick = () => {
      const dec = data.monthly_5y_decomp || [];
      if (dec.length) {
        const rows = [['연월', 'E1비중(%)', '메인E1', '메인FX4', '메인합계', '단기UXY3B', '단기FX1E5', '단기합계', '통합월간', '통합누적']];
        dec.forEach((r) => rows.push([r.ym, r.w1_pct, r.e1, r.e3, r.main, r.st_bond, r.st_fx, r.st, r.comb, r.cum_comb]));
        downloadCsv(`FITD_Main73_ShortTerm_5Y_MTM_${todayKst()}.csv`, rows);
      } else {
        const rows = [['연월', '월간손익(USD)', '누적손익(USD)', 'E1국채', 'FX4회귀']];
        (s.monthly_5y || []).forEach((r) => rows.push([r.ym, r.pnl, r.cum, r.e1, r.e3]));
        downloadCsv(`FITD_Main73_${selectedSetting}_5Y.csv`, rows);
      }
    };
  }

  target.querySelectorAll('.a4-open-fut').forEach((b) => {
    b.onclick = () => openFuturesOrderDialog(b.dataset.cid, Number(b.dataset.ct), 'MAIN-73-E1', 'MOMENTUM');
  });
  target.querySelectorAll('.a4-open-st-uxy').forEach((b) => {
    b.onclick = () => openFuturesOrderDialog('UXY', Number(b.dataset.ct), 'ST-UXY-3B', 'SHORT_TERM_UXY_3B');
  });
  target.querySelectorAll('.a4-open-st-fx').forEach((b) => {
    b.onclick = () =>
      openFxOrderDialog({
        mode: 'SINGLE',
        ccy1: b.dataset.ccy,
        side1: Number(b.dataset.side),
        mio1: Number(b.dataset.mio),
        strategy: 'SHORT_TERM_FX_1E5',
        label: `단기 전술북 FX 1E-5 (${stTier}) · ${b.dataset.ccy} ${Number(b.dataset.side) > 0 ? 'LONG' : 'SHORT'} (2.5 ATR 트레일링 / 최대 10D)`,
        signalDate: lo.base_as_of || '',
      });
  });
  target.querySelectorAll('.a4-open-fx-single').forEach((b) => {
    b.onclick = () =>
      openFxOrderDialog({
        mode: 'SINGLE',
        ccy1: b.dataset.ccy,
        side1: Number(b.dataset.side),
        mio1: Number(b.dataset.mio),
        strategy: 'ACTIVE_2E_FX4',
      });
  });
  target.querySelectorAll('.a4-open-fx-pair').forEach((b) => {
    b.onclick = () =>
      openFxOrderDialog({
        mode: 'PAIR',
        ccy1: b.dataset.c1,
        ccy2: b.dataset.c2,
        side1: Number(b.dataset.s1),
        side2: Number(b.dataset.s2),
        mio1: Number(b.dataset.mio),
        mio2: Number(b.dataset.mio),
        strategy: 'ACTIVE_2E_FX4',
        label: `2엔진 50/50 FX4 · ${b.dataset.c1}/${b.dataset.c2} 페어 체결`,
        signalDate: b.dataset.sigdate || '',
      });
  });
  const openPosMap = {};
  (lo.reconcile?.actual_open_positions || []).forEach((p) => (openPosMap[p.id] = p));
  const livePosAll = ctx?.getState?.()?.positions;
  if (Array.isArray(livePosAll)) {
    reconcileFromLiveState(livePosAll, lo).openPositions.forEach((p) => (openPosMap[p.id] = p));
  }
  target.querySelectorAll('.a4-edit-pos').forEach((b) => {
    b.onclick = () => openEditPositionDialog(openPosMap[b.dataset.pid]);
  });
  target.querySelectorAll('.a4-roll-pos').forEach((b) => {
    b.onclick = () => openRollFuturesDialog(openPosMap[b.dataset.pid]);
  });
  target.querySelectorAll('.a4-close-pos').forEach((b) => {
    b.onclick = () => openClosePositionDialog(openPosMap[b.dataset.pid]);
  });
}
