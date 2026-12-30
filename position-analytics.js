import { getChartTheme } from './chart-utils.js?v=16';

const INCEPTION_DATE = '2026-12-01';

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

const fmtK = (v) => {
  if (v == null || !Number.isFinite(Number(v))) return '—';
  const k = Number(v) / 1000;
  if (Math.abs(k) < 0.05) return '$0';
  if (Math.abs(k) < 10) return (k < 0 ? '−$' : '+$') + Math.abs(k).toFixed(1) + 'k';
  return (k < 0 ? '−$' : '+$') + Math.round(Math.abs(k)) + 'k';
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

const US_FUT_32_SPEC = {
  TU:  { subDiv: 8, map: ['0', '1', '2', '3', '5', '6', '7', '8'] },
  FV:  { subDiv: 4, map: ['0', '2', '5', '7'] },
  TY:  { subDiv: 2, map: ['0', '5'] },
  UXY: { subDiv: 2, map: ['0', '5'] },
  WN:  { subDiv: 1, map: null },
  US:  { subDiv: 1, map: null },
};

function fmtFutPx(cid, v, decFallback = 3) {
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
}

function pill(text, tone = 'neutral') {
  const styles = {
    green: 'background:rgba(13,148,136,0.13);color:#0f766e;border:1px solid rgba(13,148,136,0.35);',
    red: 'background:rgba(220,38,38,0.12);color:#b91c1c;border:1px solid rgba(220,38,38,0.35);',
    amber: 'background:rgba(217,119,6,0.14);color:#b45309;border:1px solid rgba(217,119,6,0.38);',
    blue: 'background:rgba(37,99,235,0.12);color:#1d4ed8;border:1px solid rgba(37,99,235,0.35);',
    dark: 'background:var(--panel2);color:var(--ink);border:1px solid var(--line);',
    neutral: 'background:var(--panel2);color:var(--muted);border:1px solid var(--line);',
  };
  return `<span style="display:inline-block;padding:2px 7px;border-radius:999px;font-size:11px;font-weight:700;white-space:nowrap;${styles[tone] || styles.neutral}">${esc(text)}</span>`;
}

const LEG1_TO_FUT = {
  CME_ZT: 'TU', UST2: 'TU', USD2Y: 'TU', US2Y: 'TU', TU: 'TU',
  CME_ZF: 'FV', UST5: 'FV', USD5Y: 'FV', US5Y: 'FV', FV: 'FV',
  CME_ZN: 'UXY', UST10: 'UXY', USD10Y: 'UXY', US10Y: 'UXY', UXY: 'UXY', TY: 'TY',
  EUREX_DU: 'DU', BUND2: 'DU', DE2Y: 'DU', DU: 'DU',
  EUREX_OE: 'OE', BUND5: 'OE', DE5Y: 'OE', OE: 'OE',
  EUREX_RX: 'RX', BUND10: 'RX', DE10Y: 'RX', RX: 'RX',
};
const LEG_TO_CCY = {
  CME_6E: 'EUR', CME_6B: 'GBP', CME_6A: 'AUD', CME_6N: 'NZD', CME_6C: 'CAD',
  CME_6J: 'JPY', MOM_CHF: 'CHF', CME_6L: 'BRL', CME_6M: 'MXN', CME_KRW: 'KRW',
};
const CCY_TO_LEG = Object.fromEntries(Object.entries(LEG_TO_CCY).map(([k, v]) => [v, k]));
const FUT_PV_USD = { TU: 2000, FV: 1000, TY: 1000, UXY: 1000, DU: 1080, OE: 1080, RX: 1080 };
const FUT_DV01_DEF = { TU: 38, FV: 46, TY: 65, UXY: 88, DU: 21, OE: 60, RX: 115 };
let _liveKrwRate = 1350.0;
const INVERSE_USD_CCYS = new Set(['JPY', 'CAD', 'CHF', 'MXN', 'BRL', 'KRW']);

function fxMarketLabel(ccy) {
  return INVERSE_USD_CCYS.has(ccy) ? `USD/${ccy}` : `${ccy}/USD`;
}
/**
 * Converts a FITD quote (or manually entered quote) to canonical `USD per 1 unit of ccy`
 * matching `Math.exp(asset_history / 100)`.
 * Handles CAD's `neg_log_100` quirk where `fitd_quote` stores market `USD/CAD` (~1.42) instead of `1/1.42`.
 */
function quoteToUsdPerUnit(ccy, q) {
  const n = Number(q || 0);
  if (!Number.isFinite(n) || n <= 0) return null;
  if (ccy === 'CAD') return n > 1.0 ? 1.0 / n : n;
  if (ccy === 'JPY' && n > 10) return 1.0 / n;
  if (ccy === 'KRW' && n > 100) return 1.0 / n;
  if (ccy === 'MXN' && n > 3) return 1.0 / n;
  if (ccy === 'BRL' && n > 1.5) return 1.0 / n;
  if (ccy === 'CHF' && n < 1.0) return 1.0 / n; // market USD/CHF ~0.84 vs FITD CHF/USD ~1.19
  return n;
}
function fitdToMarketSpot(ccy, q) {
  const u = quoteToUsdPerUnit(ccy, q);
  if (!u) return null;
  return INVERSE_USD_CCYS.has(ccy) ? 1.0 / u : u;
}
function spotDecimals(ccy) {
  if (ccy === 'KRW') return 1;
  if (ccy === 'JPY') return 2;
  return 4;
}

// Module UI state (strictly 2-Engine: E1 Rates Momentum + E2 FX4 from INCEPTION_DATE)
const ui = {
  pnlPeriod: 'DAILY',      // 'DAILY' | 'WEEKLY' | 'MONTHLY'
  posScope: 'ACTUAL',      // 'ACTUAL' | 'MODEL'
  selectedKey: null,
  techDays: 90,            // 60 | 90 | 120
  histEngine: 'ALL',       // 'ALL' | 'E1_RATES' | 'E3_FX4'
  histStatus: 'ALL',       // 'ALL' | 'OPEN' | 'CLOSED'
};

function classify2Engine(p) {
  const cls = String(p.asset_class || (/^(CME_Z|EUREX_|UST_|KRW_|ICE_LG|OSE_JGB|ASX_)/.test(String(p.leg1 || '')) ? 'Rates' : 'FX'));
  const st = String(p.strategy || '').toUpperCase();
  const notes = String(p.notes || '');
  if (st.includes('SHORT_TERM_TY') || st.includes('SHORT_TERM_UXY') || st.includes('SHORT_TERM_BOND') || st.includes('ST_BOND') || st.includes('3B')) {
    return 'ST_BOND_3B';
  }
  if (st.includes('SHORT_TERM_FX') || st.includes('ST_FX') || st.includes('1E5') || st.includes('1E-5')) {
    return 'ST_FX_1E5';
  }
  if (st.includes('FX4') || st.includes('E3') || (cls === 'FX' && (st.includes('ACTIVE_2E') || st.includes('FX') || notes.includes('2엔진') || notes.includes('FX4')))) {
    return 'E3_FX4';
  }
  if (st.includes('E1') || st.includes('MOMENTUM') || (cls === 'Rates' && (p.momentum_meta || p.core_id || LEG1_TO_FUT[p.leg1]))) {
    return 'E1_RATES';
  }
  if (cls === 'FX') return 'E3_FX4';
  return null;
}

function engineLabel(eng) {
  if (eng === 'E1_RATES') return '메인 ① 국채 (A2)';
  if (eng === 'E3_FX4') return '메인 ② FX4 회귀';
  if (eng === 'ST_BOND_3B') return '단기 ③ 국채 (TY 3B)';
  if (eng === 'ST_FX_1E5') return '단기 ④ FX (1E-5)';
  return '기타';
}

const VALID_ENGINES = new Set(['E1_RATES', 'E3_FX4', 'ST_BOND_3B', 'ST_FX_1E5']);

function toUsd(val, ccy) {
  const n = Number(val || 0);
  if (!Number.isFinite(n)) return 0;
  return String(ccy || 'USD').toUpperCase() === 'KRW' ? n / _liveKrwRate : n;
}

function calcDaysBetween(d0, d1) {
  if (!d0 || !d1) return 0;
  const t0 = Date.parse(String(d0).slice(0, 10));
  const t1 = Date.parse(String(d1).slice(0, 10));
  if (!Number.isFinite(t0) || !Number.isFinite(t1)) return 0;
  return Math.max(0, Math.round((t1 - t0) / 86400000));
}

function diagnoseFxPair(c1, c2, side1, side2, hd, totalUsd, le) {
  const fxOp = (le.e3_open || []).find((x) => {
    const parts = String(x.pair || '').split('/');
    return (parts[0] === c1 && parts[1] === c2) || (parts[0] === c2 && parts[1] === c1);
  });
  if (!fxOp) {
    return { label: '모델 청산/이탈', tone: 'amber', detail: 'FX4 모델 오픈 목록에 없음', fxOp: null };
  }
  const lz = Math.abs(Number(fxOp.live_z ?? fxOp.cur_z ?? 0));
  if (lz <= 0.35) return { label: '익절 근접', tone: 'blue', detail: `실시간 Z ${fmtSigned(fxOp.live_z, 2)}σ (목표 ±0.2σ)`, fxOp };
  if (lz >= 3.5) return { label: '손절(4σ) 경계', tone: 'red', detail: `실시간 Z ${fmtSigned(fxOp.live_z, 2)}σ`, fxOp };
  if (Number(fxOp.hd || hd) >= 18 && totalUsd < 0) return { label: '20D 시간손절 임박', tone: 'amber', detail: `보유 ${fxOp.hd || hd}d · 적자 시 20D TF 청산`, fxOp };
  return { label: '정상 회귀 대기', tone: 'green', detail: `실시간 Z ${fmtSigned(fxOp.live_z, 2)}σ · 캐리 +${fmtNum(fxOp.carry_pct, 1)}%`, fxOp };
}

/**
 * Unifies ONLY post-INCEPTION_DATE (2026-12-01+) E1 Rates Momentum & E2 FX4 trades.
 * Automatically pairs separately registered FX legs (e.g. single GBP + single CAD) into a unified FX4 pair view
 * while preserving each leg's individual PnL & entry quote for dual Pair + Leg technical analysis!
 */
function buildUnifiedBook(stateObj, a4Data, ledgerObj) {
  const lo = a4Data?.live_overlay || {};
  const le = a4Data?.live_engines || {};
  const krwCand = Number(lo.live_usdkrw || lo.fx_quotes?.KRW?.live_spot || 1350);
  _liveKrwRate = Number.isFinite(krwCand) && krwCand >= 900 && krwCand <= 2000 ? krwCand : 1350;
  const baseAsOf = a4Data?.meta?.as_of || stateObj?.base_as_of || stateObj?.as_of || INCEPTION_DATE;
  const todayStr = lo.live_date || stateObj?.as_of || baseAsOf || INCEPTION_DATE;
  const isLiveSession = Boolean(todayStr && baseAsOf && todayStr > baseAsOf);

  const getFutPxOnDate = (cid, dt) => {
    const fq = lo.fut_quotes?.[cid];
    if (dt === todayStr && fq?.live_px != null) return Number(fq.live_px);
    if (dt === baseAsOf && fq?.prev_px != null) return Number(fq.prev_px);
    const bars = lo.fut_tech?.[cid]?.bars || [];
    for (let i = bars.length - 1; i >= 0; i--) {
      if (bars[i] && String(bars[i][0]) <= dt && bars[i][1] != null) return Number(bars[i][1]);
    }
    return fq?.prev_px != null ? Number(fq.prev_px) : (fq?.live_px != null ? Number(fq.live_px) : null);
  };

  const getRateYldOnDate = (leg1, cid, dt) => {
    const fq = lo.fut_quotes?.[cid];
    if (dt === todayStr && fq?.live_yield_pct != null) return Number(fq.live_yield_pct);
    const hist = stateObj?.asset_history?.[leg1] || [];
    for (let i = hist.length - 1; i >= 0; i--) {
      const h = hist[i];
      if (h && String(h.date) <= dt && h.value != null) {
        const v = Number(h.value);
        if (Number.isFinite(v)) return v > 20 ? v / 100.0 : v;
      }
    }
    const bars = lo.fut_tech?.[cid]?.bars || [];
    for (let i = bars.length - 1; i >= 0; i--) {
      if (bars[i] && String(bars[i][0]) <= dt && bars[i][9] != null) return Number(bars[i][9]);
    }
    return null;
  };

  const getFxUsdUnitOnDate = (leg, ccy, dt) => {
    if (!ccy) return null;
    if (dt === todayStr) {
      const fq = lo.fx_quotes?.[ccy];
      const liveQ = quoteToUsdPerUnit(ccy, fq?.fitd_quote || fq?.live_spot);
      if (liveQ) return liveQ;
    }
    const hist = stateObj?.asset_history?.[leg] || [];
    for (let i = hist.length - 1; i >= 0; i--) {
      const h = hist[i];
      if (h && String(h.date) <= dt && h.value != null) {
        const v = Number(h.value);
        if (Number.isFinite(v)) return Math.exp(v / 100.0);
      }
    }
    if (dt === baseAsOf && lo.fx_quotes?.[ccy]?.prev_spot) {
      return quoteToUsdPerUnit(ccy, lo.fx_quotes[ccy].prev_spot);
    }
    return null;
  };

  const ledgerById = {};
  (ledgerObj?.trades || []).forEach((t) => {
    if (!t || !t.id || t.status === 'DELETED') return;
    const ent = String(t.entry_date || '').slice(0, 10);
    if (ent && ent < INCEPTION_DATE) return;
    const eng = classify2Engine(t);
    if (VALID_ENGINES.has(eng)) {
      ledgerById[t.id] = { ...t, engine: eng };
    }
  });

  const mergedMap = { ...ledgerById };

  for (const p of (stateObj?.positions || [])) {
    if (!p || !p.id) continue;
    const entDt = String(p.entry_date || '').slice(0, 10);
    // Ignore pre-2026-12-01 CLOSED legacy trades, but NEVER drop currently OPEN E1/FX4 positions
    if (p.status !== 'OPEN' && (!entDt || entDt < INCEPTION_DATE)) continue;
    const eng = classify2Engine(p);
    if (!VALID_ENGINES.has(eng)) continue; // Main 2E + Short-Term Tactical 2 strategies!

    const prev = mergedMap[p.id] || {};
    const cls = p.asset_class || (/^(CME_Z|EUREX_|UST_|KRW_|ICE_LG|OSE_JGB|ASX_|USD\d|US\d|DE\d|BUND)/.test(String(p.leg1 || '')) ? 'Rates' : 'FX');
    const ccy = p.pnl_currency || 'USD';
    const mmeta = p.momentum_meta && typeof p.momentum_meta === 'object' ? p.momentum_meta : null;
    const cid = (mmeta && mmeta.core_id) || LEG1_TO_FUT[p.leg1] || LEG1_TO_FUT[String(p.node1 || '').split(' ')[0]] || prev.core_id || null;
    const side1 = Number(p.side1 || 1);
    const side2 = Number(p.side2 || 0);
    const s1 = Number(p.current_leg1_size ?? p.leg1_size ?? 0);
    const s2 = Number(p.current_leg2_size ?? p.leg2_size ?? 0);
    const ct = mmeta?.contracts != null && Number(mmeta.contracts) > 0
      ? Number(mmeta.contracts)
      : (cls === 'Rates' && cid ? Math.max(1, Math.round(toUsd(s1, ccy) / (FUT_DV01_DEF[cid] || 40))) : null);

    let realUsd = toUsd(p.realized_pnl, ccy);
    let unrealUsd = p.status === 'OPEN' ? toUsd(p.unrealized_pnl, ccy) : 0;
    let leg1PnlUsd = unrealUsd;
    let leg2PnlUsd = 0;
    let curPx = null;
    const rawEntryPx = Number(
      mmeta?.entry_futures_px ??
      (Array.isArray(p.lots) && p.lots[0]?.entry_futures_px) ??
      p._orig_payload?.entry_futures_px ??
      prev.entry_futures_px ??
      0
    );
    const isSynthetic100 = rawEntryPx === 100 && !(p._orig_payload && Number(p._orig_payload.entry_futures_px) === 100);
    let entryPx = rawEntryPx > 10 && !isSynthetic100 ? rawEntryPx : null;
    let entryQ1 = Number(p.average_entry_quote1 ?? p.entry_quote1 ?? prev.entry_quote1 ?? 0);
    let entryQ2 = p.leg2 ? Number(p.average_entry_quote2 ?? p.entry_quote2 ?? prev.entry_quote2 ?? 0) : null;
    let moveMetric = null;

    if (cls === 'Rates' && cid && lo.fut_quotes?.[cid]) {
      const fq = lo.fut_quotes[cid];
      curPx = fq.live_px != null ? Number(fq.live_px) : null;
      const techBars = lo.fut_tech?.[cid]?.bars;
      const techYld = Array.isArray(techBars) && techBars.length ? techBars[techBars.length - 1]?.[9] : null;
      const histArr = stateObj?.asset_history?.[p.leg1];
      const histLastVal = Array.isArray(histArr) && histArr.length ? Number(histArr[histArr.length - 1]?.value) : null;
      const histYld = histLastVal != null && Number.isFinite(histLastVal) ? (histLastVal > 20 ? histLastVal / 100.0 : histLastVal) : null;
      const liveYld = fq.live_yield_pct != null
        ? Number(fq.live_yield_pct)
        : (techYld != null ? Number(techYld) : histYld);
      const entryYldPct = entryQ1 > 20 ? entryQ1 / 100.0 : entryQ1;
      const dvPerC = Number(mmeta?.dv01_per_contract_usd || fq.dv01_ct || FUT_DV01_DEF[cid] || 40);
      const pvUsd = Number(fq.pv_usd || FUT_PV_USD[cid] || 1000);
      const bpPerPt = pvUsd / Math.max(1, dvPerC);
      if (p.status === 'OPEN') {
        if (curPx != null && entryPx != null && ct) {
          // Primary: exact live futures price mark-to-market (entry_futures_px -> live BBG futures price)
          moveMetric = side1 * (curPx - entryPx) * bpPerPt;
          unrealUsd = side1 * ct * (curPx - entryPx) * pvUsd;
          leg1PnlUsd = unrealUsd;
        } else if (liveYld != null && entryYldPct > 0) {
          // Fallback for yield-entered (#book / legacy) Rates positions: exact DV01 * yield move (bp)
          const dyBp = (liveYld - entryYldPct) * 100.0;
          const dvUsd = mmeta?.contracts && mmeta?.entry_futures_px != null ? ct * dvPerC : toUsd(s1, ccy);
          moveMetric = -side1 * dyBp;
          unrealUsd = -side1 * dvUsd * dyBp;
          leg1PnlUsd = unrealUsd;
          if (curPx != null && entryPx == null) {
            entryPx = Number((curPx + dyBp / bpPerPt).toFixed(4));
          }
        }
      }
    } else if (cls === 'FX') {
      const c1 = LEG_TO_CCY[p.leg1];
      const c2 = p.leg2 ? LEG_TO_CCY[p.leg2] : null;
      const u1Now = getFxUsdUnitOnDate(p.leg1, c1, todayStr);
      const u2Now = p.leg2 ? getFxUsdUnitOnDate(p.leg2, c2, todayStr) : null;
      const u1Ent = c1 ? quoteToUsdPerUnit(c1, entryQ1) : null;
      const u2Ent = c2 ? quoteToUsdPerUnit(c2, entryQ2) : null;
      leg1PnlUsd = (u1Now && u1Ent) ? side1 * s1 * Math.log(u1Now / u1Ent) : 0;
      leg2PnlUsd = (p.leg2 && u2Now && u2Ent) ? side2 * s2 * Math.log(u2Now / u2Ent) : 0;
      if (p.leg2 && u1Now && u2Now) {
        curPx = u1Now / u2Now;
        if (u1Ent && u2Ent) {
          moveMetric = side1 * 100 * Math.log(curPx / (u1Ent / u2Ent));
        }
      } else if (u1Now) {
        curPx = fitdToMarketSpot(c1, u1Now);
        if (u1Ent) moveMetric = side1 * 100 * Math.log(u1Now / u1Ent);
      }
      if (p.status === 'OPEN' && (u1Now && u1Ent)) {
        unrealUsd = leg1PnlUsd + leg2PnlUsd;
      }
    }

    const totalUsd = realUsd + unrealUsd;
    const mfe = Math.max(Number(prev.mfe_usd || 0), totalUsd);
    const mae = Math.min(Number(prev.mae_usd || 0), totalUsd);
    const exDt = p.exit_date || prev.exit_date || (p.status === 'CLOSED' ? String(p.closed_at || p.updated_at || '').slice(0, 10) : '');
    const hd = calcDaysBetween(entDt, p.status === 'CLOSED' ? (exDt || todayStr) : todayStr);

    let diag = { label: '정상 보유', tone: 'green', detail: '리스크 범위 내 정상 운용' };
    let fxMeta = null;
    if (p.status === 'CLOSED') {
      diag = { label: '청산 완료', tone: 'neutral', detail: '' };
    } else if (cls === 'Rates' && cid) {
      const e1r = (le.e1_rows || []).find((x) => x.cid === cid);
      const op = e1r?.open;
      const isA2 = e1r?.model_type === 'A2_HRP_CARRY';
      const absS = Math.abs(Number(e1r?.s_band ?? e1r?.cta ?? 0));
      if (!op) diag = { label: '모델 미보유', tone: 'amber', detail: 'E1 A2 모델 현재 중립(FLAT)' };
      else if (op.dir !== side1) diag = { label: '방향 괴리', tone: 'red', detail: `모델 ${op.side} vs 실보유 반대` };
      else if (isA2 && absS < 0.10) diag = { label: '신호 반전 임박', tone: 'red', detail: `A2 S ${fmtSigned(e1r.s_band, 2)} (청산 0.00 근접)` };
      else if (isA2 && absS < 0.20) diag = { label: '신호 약화 주의', tone: 'amber', detail: `A2 S ${fmtSigned(e1r.s_band, 2)} · 감축 가능 구간` };
      else diag = {
        label: 'A2 정상 추세',
        tone: 'green',
        detail: isA2
          ? `A2 S ${fmtSigned(e1r.s_band, 2)} (추세 ${fmtSigned(e1r.s_ms, 2)} / 캐리 ${fmtSigned(e1r.s_carry, 2)}) · HRP ${fmtNum((e1r.hrp_w || 0) * 100, 1)}%`
          : `CTA ${fmtSigned(e1r.cta, 2)} (${e1r.agree}/6)`,
      };
    } else if (cls === 'FX' && p.leg2) {
      const dRes = diagnoseFxPair(LEG_TO_CCY[p.leg1], LEG_TO_CCY[p.leg2], side1, side2, hd, totalUsd, le);
      diag = { label: dRes.label, tone: dRes.tone, detail: dRes.detail };
      fxMeta = dRes.fxOp;
    }

    mergedMap[p.id] = {
      id: p.id,
      name: p.name || p.pair_id || p.id,
      status: p.status || 'OPEN',
      engine: eng,
      strategy: p.strategy || prev.strategy || (eng === 'E1_RATES' ? 'MOMENTUM' : 'ACTIVE_2E_FX4'),
      asset_class: cls,
      shape: p.shape || (p.leg2 ? 'PAIR' : 'SINGLE'),
      pair_id: p.pair_id,
      core_id: cid,
      contract: mmeta?.contract || lo.fut_quotes?.[cid]?.contract || prev.contract || null,
      leg1: p.leg1,
      leg2: p.leg2,
      side1,
      side2,
      signal_date: p.signal_date || prev.signal_date || '',
      entry_date: entDt,
      exit_date: exDt,
      holding_days: hd,
      contracts: ct,
      current_leg1_size: s1,
      current_leg2_size: s2,
      initial_dv01_usd: cls === 'Rates' ? (ct ? Math.round(ct * (mmeta?.dv01_per_contract_usd || FUT_DV01_DEF[cid] || 40)) : Math.round(toUsd(s1, ccy))) : 0,
      initial_notional_usd: cls === 'FX' ? Math.round(s1) : 0,
      entry_futures_px: entryPx,
      cur_px: curPx,
      entry_quote1: entryQ1,
      entry_quote2: entryQ2,
      leg1_pnl_usd: Math.round(leg1PnlUsd),
      leg2_pnl_usd: Math.round(leg2PnlUsd),
      exit_futures_px: prev.exit_futures_px ?? null,
      exit_quote1: prev.exit_quote1 ?? null,
      exit_quote2: prev.exit_quote2 ?? null,
      lots_count: Array.isArray(p.lots) && p.lots.length ? p.lots.length : (prev.lots_count || 1),
      lots: Array.isArray(p.lots) && p.lots.length ? p.lots : null,
      dv01_per_contract_usd: mmeta?.dv01_per_contract_usd ? Number(mmeta.dv01_per_contract_usd) : null,
      _has_explicit_fpx: Boolean(p._orig_payload && Number(p._orig_payload.entry_futures_px) > 10),
      history_points: Array.isArray(p.history_points) ? p.history_points : [],
      realized_pnl_usd: Math.round(realUsd),
      unrealized_pnl_usd: Math.round(unrealUsd),
      total_pnl_usd: Math.round(totalUsd),
      mfe_usd: Math.round(mfe),
      mae_usd: Math.round(mae),
      move_metric: moveMetric,
      fx_meta: fxMeta,
      diag,
      notes: p.notes || '',
      pnl_currency: ccy,
      _browser_local: Boolean(p._browser_local),
    };
  }

  const allTrades = Object.values(mergedMap).sort((a, b) =>
    String(b.entry_date || '').localeCompare(String(a.entry_date || ''))
  );
  const rawOpenTrades = allTrades.filter((t) => t.status === 'OPEN');
  const closedTrades = allTrades.filter((t) => t.status === 'CLOSED');

  // Auto-pair separately registered FX singles (e.g., single GBP + single CAD) into unified FX4 Pair rows!
  const openTrades = [];
  const usedIds = new Set();
  const singleFxByCcy = {};
  rawOpenTrades.forEach((t) => {
    if (t.asset_class === 'FX' && !t.leg2 && t.engine === 'E3_FX4') {
      const c = LEG_TO_CCY[t.leg1];
      if (c && !singleFxByCcy[c]) singleFxByCcy[c] = t;
    }
  });

  // 1) Match against active FX4 model pairs first (e.g. GBP/CAD, EUR/CHF, AUD/EUR)
  for (const op of (le.e3_open || [])) {
    const [c1, c2] = String(op.pair || '').split('/');
    const t1 = singleFxByCcy[c1];
    const t2 = singleFxByCcy[c2];
    if (t1 && t2 && !usedIds.has(t1.id) && !usedIds.has(t2.id) && t1.side1 * t2.side1 < 0) {
      usedIds.add(t1.id);
      usedIds.add(t2.id);
      const u1Now = getFxUsdUnitOnDate(t1.leg1, c1, todayStr);
      const u2Now = getFxUsdUnitOnDate(t2.leg1, c2, todayStr);
      const u1Ent = quoteToUsdPerUnit(c1, t1.entry_quote1);
      const u2Ent = quoteToUsdPerUnit(c2, t2.entry_quote1);
      const curCross = u1Now && u2Now ? u1Now / u2Now : null;
      const entCross = u1Ent && u2Ent ? u1Ent / u2Ent : null;
      const mvPct = curCross && entCross ? t1.side1 * 100 * Math.log(curCross / entCross) : null;
      const totU = (t1.unrealized_pnl_usd || 0) + (t2.unrealized_pnl_usd || 0);
      const totR = (t1.realized_pnl_usd || 0) + (t2.realized_pnl_usd || 0);
      const dRes = diagnoseFxPair(c1, c2, t1.side1, t2.side1, Math.max(t1.holding_days, t2.holding_days), totU + totR, le);
      openTrades.push({
        id: `PAIR_${t1.id}_${t2.id}`,
        name: `${c1}/${c2} (${t1.side1 > 0 ? 'L' : 'S'} ${c1} / ${t2.side1 > 0 ? 'L' : 'S'} ${c2})`,
        status: 'OPEN',
        engine: 'E3_FX4',
        strategy: 'ACTIVE_2E_FX4',
        asset_class: 'FX',
        shape: 'PAIR',
        pair_id: `${t1.leg1}-${t2.leg1}`,
        leg1: t1.leg1,
        leg2: t2.leg1,
        side1: t1.side1,
        side2: t2.side1,
        signal_date: t1.signal_date || t2.signal_date || op.signal_date || '',
        entry_date: t1.entry_date <= t2.entry_date ? t1.entry_date : t2.entry_date,
        holding_days: Math.max(t1.holding_days, t2.holding_days),
        current_leg1_size: t1.current_leg1_size,
        current_leg2_size: t2.current_leg1_size,
        entry_quote1: t1.entry_quote1,
        entry_quote2: t2.entry_quote1,
        cur_px: curCross,
        leg1_pnl_usd: t1.unrealized_pnl_usd,
        leg2_pnl_usd: t2.unrealized_pnl_usd,
        realized_pnl_usd: totR,
        unrealized_pnl_usd: totU,
        total_pnl_usd: totR + totU,
        mfe_usd: Math.max(0, totR + totU, (t1.mfe_usd || 0) + (t2.mfe_usd || 0)),
        mae_usd: Math.min(0, totR + totU, (t1.mae_usd || 0) + (t2.mae_usd || 0)),
        move_metric: mvPct,
        lots_count: Math.max(t1.lots_count, t2.lots_count),
        fx_meta: dRes.fxOp,
        diag: { label: dRes.label, tone: dRes.tone, detail: dRes.detail },
        _browser_local: t1._browser_local || t2._browser_local,
        _auto_paired: true,
      });
    }
  }
  // 2) Add remaining un-paired open positions (Rates + already-paired FX + any remaining single FX)
  rawOpenTrades.forEach((t) => {
    if (!usedIds.has(t.id)) openTrades.push(t);
  });

  // Strictly build post-inception (>= 2026-12-01) daily PnL curve starting from first actual entry date.
  // Historical dates (< todayStr) are marked to official daily CLOSE prices; todayStr in live mode shows
  // live intraday change vs prior close (e.g. 12/1 close PnL on 12/1 + 12/2 intraday delta on 12/2).
  const entryDates = allTrades
    .map((t) => {
      const d = String(t.entry_date || '').slice(0, 10);
      if (!d) return '';
      return d < INCEPTION_DATE ? INCEPTION_DATE : d;
    })
    .filter(Boolean)
    .sort();
  const firstEntryDate = entryDates.length ? entryDates[0] : (rawOpenTrades.length ? todayStr : null);
  const dayMap = {};

  const markTradeOnCloseDate = (t, dt) => {
    const ent = String(t.entry_date || '').slice(0, 10);
    if (!ent || ent > dt) return { real: 0, unreal: 0 };
    if (t.status === 'CLOSED') {
      const exStr = String(t.exit_date || t.closed_at || t.updated_at || '').slice(0, 10);
      if (!exStr || exStr <= dt) {
        return { real: Number(t.realized_pnl_usd || 0), unreal: 0 };
      }
    }
    const cls = t.asset_class;
    const ccy = t.pnl_currency || 'USD';
    const side1 = Number(t.side1 || 1);
    const side2 = Number(t.side2 || 0);
    const hasMultiLots = Array.isArray(t.lots) && t.lots.length > 1;
    let unreal = 0;

    if (cls === 'Rates' && t.core_id) {
      const cid = t.core_id;
      const fq = lo.fut_quotes?.[cid] || {};
      const dvPerC = Number(t.dv01_per_contract_usd || fq.dv01_ct || FUT_DV01_DEF[cid] || 40);
      const pvUsd = Number(fq.pv_usd || FUT_PV_USD[cid] || 1000);
      const pxD = getFutPxOnDate(cid, dt);
      const yldD = getRateYldOnDate(t.leg1, cid, dt);

      const calcLotRates = (lCt, lFpx, lS1, lQ1, explicitFpx) => {
        const isSynth100 = lFpx === 100 && !explicitFpx;
        const cleanFpx = lFpx > 10 && !isSynth100 ? lFpx : null;
        if (pxD != null && cleanFpx != null && lCt > 0) {
          return side1 * lCt * (pxD - cleanFpx) * pvUsd;
        }
        const q1Pct = lQ1 > 20 ? lQ1 / 100.0 : lQ1;
        if (yldD != null && q1Pct > 0) {
          const dvUsd = toUsd(lS1, ccy);
          return -side1 * dvUsd * ((yldD - q1Pct) * 100.0);
        }
        return 0;
      };

      if (hasMultiLots) {
        for (const lot of t.lots) {
          const lotDt = String(lot.entry_date || ent).slice(0, 10);
          if (lotDt > dt) continue;
          const rf = lot.remaining_fraction != null ? Number(lot.remaining_fraction) : 1.0;
          if (rf <= 0) continue;
          const lS1 = Number(lot.leg1_size || 0) * rf;
          const lCt = lot.contracts != null && Number(lot.contracts) > 0
            ? Number(lot.contracts) * rf
            : Math.max(1, Math.round(toUsd(lS1, ccy) / dvPerC));
          const lFpx = Number(lot.entry_futures_px || 0);
          const lQ1 = Number(lot.entry_quote1 ?? t.entry_quote1 ?? 0);
          unreal += calcLotRates(lCt, lFpx, lS1, lQ1, t._has_explicit_fpx);
        }
      } else {
        unreal += calcLotRates(
          Number(t.contracts || 0),
          Number(t.entry_futures_px || 0),
          Number(t.current_leg1_size || 0),
          Number(t.entry_quote1 || 0),
          t._has_explicit_fpx
        );
      }
    } else if (cls === 'FX') {
      const c1 = LEG_TO_CCY[t.leg1];
      const c2 = t.leg2 ? LEG_TO_CCY[t.leg2] : null;
      const u1D = getFxUsdUnitOnDate(t.leg1, c1, dt);
      const u2D = t.leg2 ? getFxUsdUnitOnDate(t.leg2, c2, dt) : null;
      if (hasMultiLots) {
        for (const lot of t.lots) {
          const lotDt = String(lot.entry_date || ent).slice(0, 10);
          if (lotDt > dt) continue;
          const rf = lot.remaining_fraction != null ? Number(lot.remaining_fraction) : 1.0;
          if (rf <= 0) continue;
          const u1E = quoteToUsdPerUnit(c1, lot.entry_quote1 ?? t.entry_quote1);
          const u2E = t.leg2 ? quoteToUsdPerUnit(c2, lot.entry_quote2 ?? t.entry_quote2) : null;
          if (u1D && u1E) unreal += side1 * (Number(lot.leg1_size || 0) * rf) * Math.log(u1D / u1E);
          if (t.leg2 && u2D && u2E) unreal += side2 * (Number(lot.leg2_size || 0) * rf) * Math.log(u2D / u2E);
        }
      } else {
        const u1E = quoteToUsdPerUnit(c1, t.entry_quote1);
        const u2E = t.leg2 ? quoteToUsdPerUnit(c2, t.entry_quote2) : null;
        if (u1D && u1E) unreal += side1 * Number(t.current_leg1_size || 0) * Math.log(u1D / u1E);
        if (t.leg2 && u2D && u2E) unreal += side2 * Number(t.current_leg2_size || 0) * Math.log(u2D / u2E);
      }
    }
    return { real: 0, unreal };
  };

  if (firstEntryDate) {
    // Collect all calendar/trading dates from firstEntryDate through todayStr
    const dateSet = new Set();
    Object.values(stateObj?.asset_history || {}).forEach((arr) => {
      if (!Array.isArray(arr)) return;
      for (let i = Math.max(0, arr.length - 120); i < arr.length; i++) {
        const d = arr[i]?.date;
        if (d && d >= firstEntryDate && d <= todayStr) dateSet.add(d);
      }
    });
    Object.values(lo.fut_tech || {}).forEach((ft) => {
      (ft?.bars || []).forEach((b) => {
        const d = b && b[0];
        if (d && d >= firstEntryDate && d <= todayStr) dateSet.add(d);
      });
    });
    allTrades.forEach((t) => {
      const ed = String(t.entry_date || '').slice(0, 10);
      if (ed && ed >= firstEntryDate && ed <= todayStr) dateSet.add(ed);
      const xd = String(t.exit_date || '').slice(0, 10);
      if (xd && xd >= firstEntryDate && xd <= todayStr) dateSet.add(xd);
    });
    if (baseAsOf && baseAsOf >= firstEntryDate && baseAsOf <= todayStr) dateSet.add(baseAsOf);
    if (todayStr >= firstEntryDate) dateSet.add(todayStr);

    const histDates = [...dateSet].sort();
    for (const dt of histDates) {
      if (dt === todayStr) continue;
      let rSum = 0;
      let uSum = 0;
      for (const t of allTrades) {
        const res = markTradeOnCloseDate(t, dt);
        rSum += res.real;
        uSum += res.unreal;
      }
      dayMap[dt] = {
        date: dt,
        realized: Math.round(rSum),
        unrealized: Math.round(uSum),
        cum: Math.round(rSum + uSum),
        isLive: false,
      };
    }
  }

  const totReal = allTrades.reduce((a, t) => a + (t.realized_pnl_usd || 0), 0);
  const totUnreal = rawOpenTrades.reduce((a, t) => a + (t.unrealized_pnl_usd || 0), 0);
  const totNet = totReal + totUnreal;
  if (firstEntryDate && todayStr >= firstEntryDate) {
    dayMap[todayStr] = {
      date: todayStr,
      realized: Math.round(totReal),
      unrealized: Math.round(totUnreal),
      cum: Math.round(totNet),
      isLive: isLiveSession,
    };
  }

  const sortedDays = Object.keys(dayMap).sort();
  const dailySeries = [];
  let prevCum = 0, peakCum = 0, maxDd = 0;
  for (const dt of sortedDays) {
    const row = dayMap[dt];
    const chg = row.cum - prevCum;
    peakCum = Math.max(peakCum, row.cum);
    const dd = row.cum - peakCum;
    maxDd = Math.min(maxDd, dd);
    dailySeries.push({
      date: dt,
      chg: Math.round(chg),
      cum: Math.round(row.cum),
      realized: row.realized,
      unrealized: row.unrealized,
      dd: Math.round(dd),
      isLive: Boolean(row.isLive),
    });
    prevCum = row.cum;
  }

  function groupByKey(keyFn) {
    const mp = new Map();
    dailySeries.forEach((d) => {
      const k = keyFn(d.date);
      if (!mp.has(k)) mp.set(k, { key: k, chg: 0, cum: d.cum, dd: d.dd, days: 0 });
      const g = mp.get(k);
      g.chg += d.chg;
      g.cum = d.cum;
      g.dd = Math.min(g.dd, d.dd);
      g.days += 1;
    });
    return [...mp.values()];
  }
  const isoWeekKey = (ds) => {
    const dt = new Date(ds + 'T00:00:00Z');
    const day = (dt.getUTCDay() + 6) % 7;
    dt.setUTCDate(dt.getUTCDate() - day + 3);
    const firstThu = new Date(Date.UTC(dt.getUTCFullYear(), 0, 4));
    const wk = 1 + Math.round(((dt - firstThu) / 86400000 - 3 + ((firstThu.getUTCDay() + 6) % 7)) / 7);
    return `${dt.getUTCFullYear()}-W${String(wk).padStart(2, '0')}`;
  };

  const wins = closedTrades.filter((t) => t.total_pnl_usd > 0);
  const losses = closedTrades.filter((t) => t.total_pnl_usd < 0);
  const winSum = wins.reduce((a, t) => a + t.total_pnl_usd, 0);
  const lossSum = losses.reduce((a, t) => a + Math.abs(t.total_pnl_usd), 0);

  const byEngine = {
    E1_RATES: { open: 0, closed: 0, real: 0, unreal: 0, total: 0 },
    E3_FX4: { open: 0, closed: 0, real: 0, unreal: 0, total: 0 },
    ST_BOND_3B: { open: 0, closed: 0, real: 0, unreal: 0, total: 0 },
    ST_FX_1E5: { open: 0, closed: 0, real: 0, unreal: 0, total: 0 },
  };
  openTrades.forEach((t) => {
    const b = byEngine[t.engine];
    if (!b) return;
    b.open += 1;
    b.real += t.realized_pnl_usd || 0;
    b.unreal += t.unrealized_pnl_usd || 0;
    b.total += t.total_pnl_usd || 0;
  });
  closedTrades.forEach((t) => {
    const b = byEngine[t.engine];
    if (!b) return;
    b.closed += 1;
    b.real += t.realized_pnl_usd || 0;
    b.total += t.total_pnl_usd || 0;
  });

  const absDv01 = rawOpenTrades.filter((t) => t.asset_class === 'Rates').reduce((a, t) => a + Math.abs(t.initial_dv01_usd || 0), 0);
  const netDv01 = rawOpenTrades.filter((t) => t.asset_class === 'Rates').reduce((a, t) => a + (t.side1 || 1) * (t.initial_dv01_usd || 0), 0);
  const grossFx = rawOpenTrades.filter((t) => t.asset_class === 'FX').reduce((a, t) => a + Math.abs(t.current_leg1_size || 0) + Math.abs(t.current_leg2_size || 0), 0);

  return {
    todayStr,
    baseAsOf,
    isLiveSession,
    firstEntryDate,
    allTrades,
    openTrades,
    closedTrades,
    dailySeries,
    weeklySeries: groupByKey(isoWeekKey),
    monthlySeries: groupByKey((ds) => ds.slice(0, 7)),
    byEngine,
    stats: {
      totReal,
      totUnreal,
      totNet,
      today1d: dailySeries.length ? dailySeries[dailySeries.length - 1].chg : 0,
      maxDd,
      winRate: closedTrades.length ? (100 * wins.length) / closedTrades.length : null,
      pf: lossSum > 0 ? winSum / lossSum : (wins.length ? 99 : null),
      avgHd: allTrades.length ? allTrades.reduce((a, t) => a + (t.holding_days || 0), 0) / allTrades.length : 0,
      absDv01,
      netDv01,
      grossFx,
      alertCnt: openTrades.filter((t) => t.diag.tone === 'red' || t.diag.tone === 'amber').length,
      localCnt: openTrades.filter((t) => t._browser_local).length,
    },
  };
}

function buildModelPositions(a4Data) {
  const lo = a4Data?.live_overlay || {};
  const le = a4Data?.live_engines || {};
  const out = [];
  for (const r of (le.e1_rows || [])) {
    if (!r.open) continue;
    const op = r.open;
    const fq = lo.fut_quotes?.[r.cid] || {};
    out.push({
      id: `MODEL_E1_${r.cid}`,
      name: `${r.cid} (${r.contract || fq.contract || ''}) · E1 모델`,
      status: 'OPEN',
      engine: 'E1_RATES',
      strategy: 'MODEL_E1',
      asset_class: 'Rates',
      shape: 'SINGLE',
      core_id: r.cid,
      contract: r.contract || fq.contract,
      leg1: r.leg1,
      leg2: null,
      side1: op.dir,
      side2: 0,
      signal_date: op.signal_date || op.entry_date,
      entry_date: op.exec_date || op.entry_date,
      holding_days: op.hd || 0,
      entry_futures_px: op.entry_fut_px != null ? Number(op.entry_fut_px) : (fq.live_px != null && r.cont_live != null ? Number((fq.live_px - (r.cont_live - op.entry_px)).toFixed(4)) : null),
      cur_px: fq.live_px,
      stop_px: op.stop_fut_px != null ? Number(op.stop_fut_px) : (fq.live_px != null && r.cont_live != null && op.trail_px != null ? Number((fq.live_px - (r.cont_live - op.trail_px)).toFixed(4)) : null),
      lots_count: op.stage || 1,
      total_pnl_usd: op.raw_pnl || 0,
      unrealized_pnl_usd: op.raw_pnl || 0,
      realized_pnl_usd: 0,
      mfe_usd: Math.max(0, op.raw_pnl || 0),
      mae_usd: Math.min(0, op.raw_pnl || 0),
      diag: {
        label: r.live_status === 'HOLD' ? 'A2 모델 정상' : (r.live_status || 'HOLD'),
        tone: Math.abs(Number(r.s_band ?? r.cta ?? 0)) < 0.10 ? 'red' : r.live_status === 'NEW_ENTRY' ? 'blue' : 'green',
        detail: r.model_type === 'A2_HRP_CARRY'
          ? `A2 S ${fmtSigned(r.s_band, 2)} (HRP ${fmtNum((r.hrp_w || 0) * 100, 1)}%) · 청산선 0.00`
          : `CTA ${fmtSigned(r.cta, 2)} (${r.agree}/6)`,
      },
      _is_model: true,
    });
  }
  for (const op of (le.e3_open || [])) {
    const [c1, c2] = String(op.pair || '').split('/');
    const l1 = CCY_TO_LEG[c1], l2 = CCY_TO_LEG[c2];
    const q1 = lo.fx_quotes?.[c1], q2 = lo.fx_quotes?.[c2];
    out.push({
      id: `MODEL_FX4_${op.pair}`,
      name: `${op.pair} (${op.side}) · FX4 모델`,
      status: 'OPEN',
      engine: 'E3_FX4',
      strategy: 'MODEL_FX4',
      asset_class: 'FX',
      shape: 'PAIR',
      pair_id: `${l1}-${l2}`,
      leg1: l1,
      leg2: l2,
      side1: op.s1 || 1,
      side2: op.s2 || -1,
      signal_date: op.signal_date || op.entry_date,
      entry_date: op.exec_date || op.entry_date,
      holding_days: op.hd || 0,
      entry_quote1: q1?.fitd_quote || null,
      entry_quote2: q2?.fitd_quote || null,
      cur_px: (() => {
        const u1 = quoteToUsdPerUnit(c1, q1?.fitd_quote || q1?.live_spot);
        const u2 = quoteToUsdPerUnit(c2, q2?.fitd_quote || q2?.live_spot);
        return u1 && u2 ? u1 / u2 : null;
      })(),
      lots_count: 1,
      total_pnl_usd: op.raw_pnl || 0,
      unrealized_pnl_usd: op.raw_pnl || 0,
      realized_pnl_usd: 0,
      mfe_usd: Math.max(0, op.raw_pnl || 0),
      mae_usd: Math.min(0, op.raw_pnl || 0),
      fx_meta: op,
      diag: {
        label: op.live_status === 'TP_NEAR' ? '익절 근접' : op.live_status === 'NEW_TODAY' ? '오늘 신규' : '모델 보유',
        tone: op.live_status === 'TP_NEAR' ? 'blue' : op.live_status === 'STOP_NEAR' ? 'red' : 'green',
        detail: `진입 Z ${fmtSigned(op.entry_z, 2)}σ → 실시간 ${fmtSigned(op.live_z ?? op.cur_z, 2)}σ · 캐리 +${fmtNum(op.carry_pct, 1)}%`,
      },
      _is_model: true,
    });
  }
  return out;
}

// =========================================================================
// SVG CHART 1: DAILY / WEEKLY / MONTHLY PNL & EQUITY + DRAWDOWN
// =========================================================================
function renderPnlEquitySvg(series, mode) {
  const ct = getChartTheme();
  const ink = ct.ink || '#334155';
  if (!series || !series.length) {
    return `<div style="padding:32px;text-align:center;color:var(--muted);font-size:12.5px;">${INCEPTION_DATE} 기준 신규 운용 시작 · 2엔진 포지션을 등록하면 진입 시점($0)부터 일간·주간·월간 손익 추이가 자동 누적됩니다.</div>`;
  }

  const pts = series.slice(-90);
  const w = 1040, hEq = 216, hDd = 76, padL = 72, padR = 26, padT = 26, padB = 30;
  const insetX = pts.length <= 3 ? 180 : (pts.length <= 6 ? 80 : 0);
  const plotL = padL + insetX;
  const plotR = w - padR - insetX;
  const x = (i) => pts.length === 1 ? ((padL + w - padR) / 2) : plotL + (i * (plotR - plotL)) / (pts.length - 1);

  const vals = [0];
  pts.forEach((p) => { vals.push(p.cum, p.chg); });
  const lo = Math.min(-3000, ...vals) * 1.18;
  const hi = Math.max(3000, ...vals) * 1.18;
  const y = (v) => padT + ((hi - v) / Math.max(1, hi - lo)) * (hEq - padT - padB);
  const y0 = y(0);

  const dds = [0, ...pts.map((p) => p.dd || 0)];
  const ddMin = Math.min(-1500, ...dds) * 1.15;
  const yDd = (v) => 10 + ((0 - v) / Math.max(1, -ddMin)) * (hDd - 28);

  const barW = pts.length <= 4 ? 46 : Math.max(6, Math.min(34, ((plotR - plotL) / Math.max(1, pts.length)) * 0.45));
  const linePath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(p.cum).toFixed(1)}`).join(' ');
  const ddPath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${yDd(p.dd || 0).toFixed(1)}`).join(' ');
  const ddArea = pts.length > 1
    ? `${ddPath} L${x(pts.length - 1).toFixed(1)},${yDd(0).toFixed(1)} L${x(0).toFixed(1)},${yDd(0).toFixed(1)} Z`
    : '';

  const ticks = [lo, lo / 2, 0, hi / 2, hi].filter((v, i, a) => a.findIndex((z) => Math.abs(z - v) < (hi - lo) * 0.12) === i);
  const xStep = Math.max(1, Math.ceil(pts.length / 8));
  const modeLbl = mode === 'DAILY' ? '일간' : mode === 'WEEKLY' ? '주간' : '월간';

  return `<svg viewBox="0 0 ${w} ${hEq + hDd}" style="width:100%;height:auto;display:block;" role="img" aria-label="${modeLbl} 손익 추이 및 낙폭">
    <g transform="translate(${padL}, 15)" style="font-size:11px;font-weight:700;fill:${ink};">
      <line x1="0" y1="-4" x2="18" y2="-4" stroke="#2563eb" stroke-width="2.8"/>
      <text x="23" y="0" fill="${ink}">누적 순손익 (${INCEPTION_DATE} 이후)</text>
      <rect x="200" y="-9" width="10" height="10" rx="2" fill="rgba(13,148,136,0.55)"/>
      <text x="215" y="0" fill="${ink}">${modeLbl} 흑자</text>
      <rect x="280" y="-9" width="10" height="10" rx="2" fill="rgba(220,38,38,0.55)"/>
      <text x="295" y="0" fill="${ink}">${modeLbl} 적자</text>
      <rect x="360" y="-9" width="10" height="10" rx="2" fill="rgba(220,38,38,0.22)"/>
      <text x="375" y="0" fill="${ink}">하단: Drawdown (낙폭)</text>
    </g>
    ${ticks.map((tv) => `
      <line x1="${padL}" x2="${w - padR}" y1="${y(tv).toFixed(1)}" y2="${y(tv).toFixed(1)}" stroke="${tv === 0 ? ct.zero : ct.grid}" stroke-width="${tv === 0 ? 1.2 : 1}" stroke-dasharray="${tv === 0 ? '' : '3 3'}"/>
      <text x="${padL - 8}" y="${(y(tv) + 4).toFixed(1)}" text-anchor="end" fill="${ink}" font-size="10.5" font-weight="600">${fmtK(tv)}</text>
    `).join('')}
    ${pts.map((p, i) => {
      const cx = x(i);
      const yv = y(p.chg);
      const top = Math.min(y0, yv);
      const bh = Math.max(2, Math.abs(yv - y0));
      const fill = p.chg >= 0 ? 'rgba(13,148,136,0.52)' : 'rgba(220,38,38,0.52)';
      const tag = mode === 'DAILY' ? (p.isLive ? ' (실시간·전일대비)' : ' (종가 확정)') : '';
      const lbl = `${p.key || p.date}${tag}`;
      const valLbl = pts.length <= 12
        ? `<text x="${cx.toFixed(1)}" y="${(p.chg >= 0 ? top - 5 : top + bh + 12).toFixed(1)}" text-anchor="middle" fill="${p.chg >= 0 ? '#0f766e' : '#b91c1c'}" font-size="10.5" font-weight="800">${esc(fmtUsd(p.chg))}</text>`
        : '';
      return `<rect x="${(cx - barW / 2).toFixed(1)}" y="${top.toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" rx="3" fill="${fill}" ${p.isLive ? 'stroke="#2563eb" stroke-width="1.2" stroke-dasharray="3 2"' : ''}>
        <title>${lbl}: ${modeLbl} ${fmtUsd(p.chg)} | 누적 ${fmtUsd(p.cum)} | DD ${fmtUsd(p.dd)}</title>
      </rect>${valLbl}`;
    }).join('')}
    ${pts.length > 1 ? `<path d="${linePath}" fill="none" stroke="#2563eb" stroke-width="2.6"/>` : ''}
    ${pts.map((p, i) => {
      const tag = mode === 'DAILY' ? (p.isLive ? ' (실시간)' : ' (종가)') : '';
      const lbl = `${p.key || p.date}${tag}`;
      const showDot = pts.length <= 25 || i === pts.length - 1;
      return showDot ? `<circle cx="${x(i).toFixed(1)}" cy="${y(p.cum).toFixed(1)}" r="${i === pts.length - 1 ? 4.8 : 3.2}" fill="#2563eb"><title>${lbl}: 누적 ${fmtUsd(p.cum)} (${modeLbl} ${fmtUsd(p.chg)})</title></circle>` : '';
    }).join('')}
    ${pts.map((p, i) => {
      if (i % xStep !== 0 && i !== pts.length - 1) return '';
      const lbl = String(p.key || p.date);
      const shortLbl = lbl.length === 10 ? lbl.slice(5) : lbl;
      const suffix = mode === 'DAILY' && pts.length <= 10 ? (p.isLive ? ' 실시간' : ' 종가') : '';
      return `<text x="${x(i).toFixed(1)}" y="${hEq - 7}" text-anchor="middle" fill="${p.isLive ? '#1d4ed8' : ink}" font-size="10.5" font-weight="${p.isLive ? '800' : '600'}">${esc(shortLbl + suffix)}</text>`;
    }).join('')}
    <g transform="translate(0, ${hEq})">
      <line x1="${padL}" x2="${w - padR}" y1="${yDd(0).toFixed(1)}" y2="${yDd(0).toFixed(1)}" stroke="${ct.zero}" stroke-width="1"/>
      <line x1="${padL}" x2="${w - padR}" y1="${yDd(ddMin).toFixed(1)}" y2="${yDd(ddMin).toFixed(1)}" stroke="${ct.grid}" stroke-dasharray="3 3"/>
      <text x="${padL - 8}" y="${(yDd(0) + 4).toFixed(1)}" text-anchor="end" fill="${ink}" font-size="10">0</text>
      <text x="${padL - 8}" y="${(yDd(ddMin) + 4).toFixed(1)}" text-anchor="end" fill="#dc2626" font-size="10" font-weight="700">${fmtK(ddMin)}</text>
      ${ddArea ? `<path d="${ddArea}" fill="rgba(220,38,38,0.18)"/>` : ''}
      ${pts.length > 1 ? `<path d="${ddPath}" fill="none" stroke="#dc2626" stroke-width="1.6"/>` : ''}
    </g>
  </svg>`;
}

// =========================================================================
// TECHNICAL ANALYSIS HELPERS: FX PAIR + INDIVIDUAL FX LEG + RATES FUTURES
// =========================================================================
function buildSingleFxSpotSeries(legId, stateObj, a4Data, lookback) {
  const ah = stateObj?.asset_history || {};
  const lo = a4Data?.live_overlay || {};
  const ccy = LEG_TO_CCY[legId];
  const h = ah[legId] || [];
  if (!ccy || !h.length) return null;

  const dates = h.map((pt) => pt.date);
  const pxArr = h.map((pt) => {
    const usdPerUnit = Math.exp(Number(pt.value) / 100.0);
    return INVERSE_USD_CCYS.has(ccy) ? 1.0 / usdPerUnit : usdPerUnit;
  });

  const fq = lo.fx_quotes?.[ccy];
  if (lo.live_date && fq?.live_spot) {
    const lv = Number(fq.live_spot);
    if (dates[dates.length - 1] === lo.live_date) pxArr[pxArr.length - 1] = lv;
    else { dates.push(lo.live_date); pxArr.push(lv); }
  }

  const n = pxArr.length;
  const startK = Math.max(20, n - lookback);
  const bars = [];
  for (let i = startK; i < n; i++) {
    const w20 = pxArr.slice(Math.max(0, i - 19), i + 1);
    const ma20 = w20.reduce((a, b) => a + b, 0) / w20.length;
    const sd20 = Math.sqrt(w20.reduce((a, b) => a + (b - ma20) ** 2, 0) / Math.max(1, w20.length - 1));
    let g = 0, l = 0;
    const r0 = Math.max(1, i - 13);
    for (let j = r0; j <= i; j++) {
      const df = pxArr[j] - pxArr[j - 1];
      if (df > 0) g += df; else l -= df;
    }
    const rsi14 = l < 1e-12 ? 100 : 100 - 100 / (1 + g / l);
    bars.push({ date: dates[i], px: pxArr[i], ma20, bbHi: ma20 + 2 * sd20, bbLo: ma20 - 2 * sd20, rsi14 });
  }
  return { ccy, marketLabel: fxMarketLabel(ccy), dec: spotDecimals(ccy), chgPct: fq?.chg_pct ?? null, bars };
}

function renderMiniFxLegCard({ legId, side, entryFitdQuote, legSizeUsd, legPnlUsd, entryDate, stateObj, a4Data, lookback }) {
  const ct = getChartTheme();
  const ink = ct.ink || '#334155';
  const s = buildSingleFxSpotSeries(legId, stateObj, a4Data, lookback);
  if (!s || !s.bars.length) {
    return `<div style="border:1px solid var(--line);border-radius:10px;padding:12px;color:var(--muted);font-size:12px;">개별 통화(${esc(legId)}) 시계열 없음</div>`;
  }
  const bars = s.bars;
  const last = bars[bars.length - 1];
  const entrySpot = fitdToMarketSpot(s.ccy, entryFitdQuote);
  const dirLabel = side > 0 ? `LONG ${s.ccy}` : `SHORT ${s.ccy}`;
  const pctB = last.bbHi > last.bbLo ? ((last.px - last.bbLo) / (last.bbHi - last.bbLo)) * 100 : 50;
  // Return in user's direction
  const legRetPct = entrySpot && last.px ? (INVERSE_USD_CCYS.has(s.ccy) ? -side : side) * 100 * Math.log(last.px / entrySpot) : null;

  const w = 500, h = 185, padL = 58, padR = 54, padT = 22, padB = 22;
  const x = (i) => padL + (i * (w - padL - padR)) / Math.max(1, bars.length - 1);
  const allP = [];
  bars.forEach((b) => allP.push(b.px, b.bbHi, b.bbLo));
  if (entrySpot) allP.push(entrySpot);
  const pMin = Math.min(...allP), pMax = Math.max(...allP);
  const padP = Math.max(1e-4, (pMax - pMin) * 0.08);
  const loP = pMin - padP, hiP = pMax + padP;
  const y = (v) => padT + ((hiP - v) / Math.max(1e-8, hiP - loP)) * (h - padT - padB);
  const pathOf = (fn) => bars.map((b, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(fn(b)).toFixed(1)}`).join(' ');
  const bbArea = `${bars.map((b, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(b.bbHi).toFixed(1)}`).join(' ')} ${bars.slice().reverse().map((b, ri) => `L${x(bars.length - 1 - ri).toFixed(1)},${y(b.bbLo).toFixed(1)}`).join(' ')} Z`;
  const ticks = [0, 0.5, 1].map((t) => loP + t * (hiP - loP));
  const xStep = Math.max(1, Math.ceil(bars.length / 5));

  return `<div style="border:1px solid var(--line);border-radius:10px;padding:10px 12px;background:var(--panel);">
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:6px;">
      <div>
        <b style="font-size:13px;">${esc(s.marketLabel)}</b>
        ${pill(dirLabel, side > 0 ? 'green' : 'red')}
        ${legSizeUsd ? `<span class="muted" style="font-size:11px;margin-left:4px;">${fmtM(legSizeUsd, false)}</span>` : ''}
      </div>
      <div style="font-size:11.5px;">
        현재 <b>${fmtNum(last.px, s.dec)}</b>
        ${s.chgPct != null ? `<span class="${clsVal(s.chgPct)}">(${fmtSigned(s.chgPct, 2)}%)</span>` : ''}
        ${legPnlUsd != null ? ` · <b class="${clsVal(legPnlUsd)}">${fmtUsd(legPnlUsd)}</b>` : ''}
      </div>
    </div>
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px;font-size:11px;">
      ${entrySpot ? pill(`평단 ${fmtNum(entrySpot, s.dec)}`, 'dark') : ''}
      ${legRetPct != null ? pill(`평단대비 ${fmtSigned(legRetPct, 2)}%`, legRetPct >= 0 ? 'green' : 'red') : ''}
      ${pill(`RSI14 ${fmtNum(last.rsi14, 1)}`, last.rsi14 >= 70 ? 'red' : last.rsi14 <= 30 ? 'green' : 'neutral')}
      ${pill(`BB %B ${fmtNum(pctB, 0)}%`, 'neutral')}
    </div>
    <svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto;display:block;">
      ${ticks.map((tv) => `
        <line x1="${padL}" x2="${w - padR}" y1="${y(tv).toFixed(1)}" y2="${y(tv).toFixed(1)}" stroke="${ct.grid}" stroke-dasharray="3 3"/>
        <text x="${padL - 6}" y="${(y(tv) + 3.5).toFixed(1)}" text-anchor="end" fill="${ink}" font-size="9.5">${fmtNum(tv, s.dec)}</text>
      `).join('')}
      <path d="${bbArea}" fill="rgba(37,99,235,0.10)"/>
      <path d="${pathOf((b) => b.ma20)}" fill="none" stroke="#2563eb" stroke-width="1.5"/>
      <path d="${pathOf((b) => b.px)}" fill="none" stroke="${ink}" stroke-width="2.1"/>
      ${entrySpot ? `
        <line x1="${padL}" x2="${w - padR}" y1="${y(entrySpot).toFixed(1)}" y2="${y(entrySpot).toFixed(1)}" stroke="#0d9488" stroke-width="1.5" stroke-dasharray="5 3"/>
        <text x="${w - padR + 4}" y="${(y(entrySpot) + 3.5).toFixed(1)}" fill="#0d9488" font-size="9.5" font-weight="800">${fmtNum(entrySpot, s.dec)}</text>
      ` : ''}
      <circle cx="${x(bars.length - 1).toFixed(1)}" cy="${y(last.px).toFixed(1)}" r="3.6" fill="#2563eb"/>
      <text x="${w - padR + 4}" y="${(y(last.px) + 3.5).toFixed(1)}" fill="#2563eb" font-size="9.5" font-weight="800">${fmtNum(last.px, s.dec)}</text>
      ${bars.map((b, i) => (i % xStep === 0 || i === bars.length - 1) ? `<text x="${x(i).toFixed(1)}" y="${h - 5}" text-anchor="middle" fill="${ink}" font-size="9">${esc(b.date.slice(5))}</text>` : '').join('')}
    </svg>
  </div>`;
}

function buildFxPairSeries(pos, stateObj, a4Data, lookback) {
  const ah = stateObj?.asset_history || {};
  const lo = a4Data?.live_overlay || {};
  const l1 = pos.leg1, l2 = pos.leg2;
  const h1 = ah[l1] || [], h2 = l2 ? (ah[l2] || []) : [];
  if (!h1.length) return null;

  const m1 = new Map(h1.map((pt) => [pt.date, Math.exp(Number(pt.value) / 100.0)]));
  const m2 = l2 ? new Map(h2.map((pt) => [pt.date, Math.exp(Number(pt.value) / 100.0)])) : null;
  const dates = [...m1.keys()].filter((d) => !l2 || m2.has(d)).sort();
  if (dates.length < 25) return null;

  const pxArr = dates.map((d) => (l2 ? m1.get(d) / m2.get(d) : m1.get(d)));
  const c1 = LEG_TO_CCY[l1], c2 = l2 ? LEG_TO_CCY[l2] : null;
  const q1 = c1 ? lo.fx_quotes?.[c1] : null;
  const q2 = c2 ? lo.fx_quotes?.[c2] : null;
  const u1Live = c1 && q1 ? quoteToUsdPerUnit(c1, q1.fitd_quote || q1.live_spot) : null;
  const u2Live = c2 && q2 ? quoteToUsdPerUnit(c2, q2.fitd_quote || q2.live_spot) : null;
  if (lo.live_date && u1Live && (!l2 || u2Live)) {
    const liveVal = l2 ? u1Live / u2Live : u1Live;
    if (dates[dates.length - 1] === lo.live_date) pxArr[pxArr.length - 1] = liveVal;
    else { dates.push(lo.live_date); pxArr.push(liveVal); }
  }

  const histMap = {};
  if (l2) {
    const pidA = `${l1}-${l2}`, pidB = `${l2}-${l1}`;
    const arr = stateObj?.histories?.[pidA] || stateObj?.histories?.[pidB] || [];
    const signFlip = !stateObj?.histories?.[pidA] && stateObj?.histories?.[pidB] ? -1 : 1;
    arr.forEach((pt) => { if (pt && pt.date != null && pt.z != null) histMap[pt.date] = signFlip * Number(pt.z); });
  }

  const n = pxArr.length;
  const startK = Math.max(20, n - lookback);
  const bars = [];
  for (let i = startK; i < n; i++) {
    const w20 = pxArr.slice(Math.max(0, i - 19), i + 1);
    const ma20 = w20.reduce((a, b) => a + b, 0) / w20.length;
    const sd20 = Math.sqrt(w20.reduce((a, b) => a + (b - ma20) ** 2, 0) / Math.max(1, w20.length - 1));
    let g = 0, l = 0;
    const r0 = Math.max(1, i - 13);
    for (let j = r0; j <= i; j++) {
      const df = pxArr[j] - pxArr[j - 1];
      if (df > 0) g += df; else l -= df;
    }
    const rsi14 = l < 1e-12 ? 100 : 100 - 100 / (1 + g / l);
    let zVal = histMap[dates[i]];
    if (zVal == null) {
      const w60 = pxArr.slice(Math.max(0, i - 59), i + 1).map((v) => Math.log(Math.max(1e-8, v)));
      const mu60 = w60.reduce((a, b) => a + b, 0) / w60.length;
      const sd60 = Math.sqrt(w60.reduce((a, b) => a + (b - mu60) ** 2, 0) / Math.max(1, w60.length - 1));
      zVal = sd60 > 1e-9 ? (w60[w60.length - 1] - mu60) / sd60 : 0;
    }
    bars.push({ date: dates[i], px: pxArr[i], ma20, bbHi: ma20 + 2 * sd20, bbLo: ma20 - 2 * sd20, rsi14, z: zVal });
  }
  return { label: l2 ? `${c1}/${c2} 페어 크로스` : `${fxMarketLabel(c1)} 스팟`, c1, c2, bars };
}

function renderTechPanel(pos, stateObj, a4Data) {
  if (!pos) {
    return `<div style="padding:26px;text-align:center;color:var(--muted);font-size:12.5px;">위 목록에서 포지션을 클릭하면 60~120영업일 기술적 분석 차트가 표시됩니다.</div>`;
  }
  const ct = getChartTheme();
  const ink = ct.ink || '#334155';
  const lo = a4Data?.live_overlay || {};
  const le = a4Data?.live_engines || {};
  const isRates = pos.asset_class === 'Rates';
  const cid = pos.core_id;

  let mainSvg = '';
  let subSvg = '';
  let techPills = [];
  let extraHtml = '';

  if (isRates && cid && lo.fut_tech?.[cid]?.bars?.length) {
    const ft = lo.fut_tech[cid];
    const bars = ft.bars.slice(-ui.techDays).map((b) => ({
      date: b[0], px: b[1], ma20: b[2], ma60: b[3], lo10: b[4], hi10: b[5], lo50: b[6], hi50: b[7], rsi14: b[8], yld: b[9],
    }));
    const last = bars[bars.length - 1];
    const e1r = (le.e1_rows || []).find((x) => x.cid === cid);
    const entryPx = pos.entry_futures_px || null;
    const vol60 = Number(e1r?.vol60 || 0.15);
    const stopPx = pos.stop_px || (entryPx ? entryPx - (pos.side1 || 1) * 7.0 * vol60 : null);

    const w = 1040, hMain = 250, hSub = 105, padL = 74, padR = 78, padT = 26, padB = 26;
    const x = (i) => padL + (i * (w - padL - padR)) / Math.max(1, bars.length - 1);
    const allP = [];
    bars.forEach((b) => allP.push(b.px, b.ma20, b.ma60, b.lo50, b.hi50));
    if (entryPx) allP.push(entryPx);
    if (stopPx && Math.abs(stopPx - last.px) < (Math.max(...allP) - Math.min(...allP)) * 1.5) allP.push(stopPx);
    const pMin = Math.min(...allP), pMax = Math.max(...allP);
    const padP = Math.max(0.05, (pMax - pMin) * 0.08);
    const loP = pMin - padP, hiP = pMax + padP;
    const y = (v) => padT + ((hiP - v) / Math.max(1e-6, hiP - loP)) * (hMain - padT - padB);
    const pathOf = (fn) => bars.map((b, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(fn(b)).toFixed(1)}`).join(' ');
    const band50 = `${bars.map((b, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(b.hi50).toFixed(1)}`).join(' ')} ${bars.slice().reverse().map((b, ri) => `L${x(bars.length - 1 - ri).toFixed(1)},${y(b.lo50).toFixed(1)}`).join(' ')} Z`;
    const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => loP + t * (hiP - loP));
    const xStep = Math.max(1, Math.ceil(bars.length / 8));
    const entIdx = pos.entry_date ? bars.findIndex((b) => b.date >= pos.entry_date) : -1;

    mainSvg = `<svg viewBox="0 0 ${w} ${hMain}" style="width:100%;height:auto;display:block;">
      <g transform="translate(${padL}, 15)" style="font-size:11px;font-weight:700;fill:${ink};">
        <line x1="0" y1="-4" x2="18" y2="-4" stroke="#1e293b" stroke-width="2.4"/><text x="22" y="0" fill="${ink}">${esc(ft.contract || cid)} (롤조정 연속)</text>
        <line x1="170" y1="-4" x2="188" y2="-4" stroke="#2563eb" stroke-width="1.8"/><text x="192" y="0" fill="${ink}">MA20</text>
        <line x1="242" y1="-4" x2="260" y2="-4" stroke="#d97706" stroke-width="1.8"/><text x="264" y="0" fill="${ink}">MA60</text>
        <rect x="315" y="-9" width="12" height="9" fill="rgba(148,163,184,0.18)" stroke="rgba(148,163,184,0.5)"/><text x="331" y="0" fill="${ink}">50D 채널</text>
        ${entryPx ? `<line x1="405" y1="-4" x2="425" y2="-4" stroke="#0d9488" stroke-width="2" stroke-dasharray="5 3"/><text x="429" y="0" fill="#0d9488">내 평단 ${esc(fmtFutPx(cid, entryPx, 3))}</text>` : ''}
        ${stopPx ? `<line x1="560" y1="-4" x2="580" y2="-4" stroke="#dc2626" stroke-width="1.8" stroke-dasharray="3 3"/><text x="584" y="0" fill="#dc2626">스탑 참고 ${esc(fmtFutPx(cid, stopPx, 3))}</text>` : ''}
      </g>
      ${ticks.map((tv) => `
        <line x1="${padL}" x2="${w - padR}" y1="${y(tv).toFixed(1)}" y2="${y(tv).toFixed(1)}" stroke="${ct.grid}" stroke-dasharray="3 3"/>
        <text x="${padL - 8}" y="${(y(tv) + 4).toFixed(1)}" text-anchor="end" fill="${ink}" font-size="10.5">${esc(fmtFutPx(cid, tv, 2))}</text>
      `).join('')}
      <path d="${band50}" fill="rgba(148,163,184,0.13)"/>
      <path d="${pathOf((b) => b.hi10)}" fill="none" stroke="rgba(100,116,139,0.45)" stroke-width="1" stroke-dasharray="2 3"/>
      <path d="${pathOf((b) => b.lo10)}" fill="none" stroke="rgba(100,116,139,0.45)" stroke-width="1" stroke-dasharray="2 3"/>
      <path d="${pathOf((b) => b.ma60)}" fill="none" stroke="#d97706" stroke-width="1.6"/>
      <path d="${pathOf((b) => b.ma20)}" fill="none" stroke="#2563eb" stroke-width="1.8"/>
      <path d="${pathOf((b) => b.px)}" fill="none" stroke="${ink}" stroke-width="2.4"/>
      ${entryPx ? `
        <line x1="${padL}" x2="${w - padR}" y1="${y(entryPx).toFixed(1)}" y2="${y(entryPx).toFixed(1)}" stroke="#0d9488" stroke-width="1.8" stroke-dasharray="6 4"/>
        <text x="${w - padR + 5}" y="${(y(entryPx) + 4).toFixed(1)}" fill="#0d9488" font-size="10.5" font-weight="800">${esc(fmtFutPx(cid, entryPx, 3))}</text>
      ` : ''}
      ${stopPx && stopPx >= loP && stopPx <= hiP ? `
        <line x1="${padL}" x2="${w - padR}" y1="${y(stopPx).toFixed(1)}" y2="${y(stopPx).toFixed(1)}" stroke="#dc2626" stroke-width="1.5" stroke-dasharray="3 3"/>
        <text x="${w - padR + 5}" y="${(y(stopPx) + 4).toFixed(1)}" fill="#dc2626" font-size="10.5" font-weight="800">${esc(fmtFutPx(cid, stopPx, 3))}</text>
      ` : ''}
      ${entIdx >= 0 ? `
        <line x1="${x(entIdx).toFixed(1)}" x2="${x(entIdx).toFixed(1)}" y1="${padT}" y2="${hMain - padB}" stroke="#0d9488" stroke-width="1.2" stroke-dasharray="2 2"/>
        <circle cx="${x(entIdx).toFixed(1)}" cy="${y(entryPx || bars[entIdx].px).toFixed(1)}" r="5" fill="#0d9488" stroke="#fff" stroke-width="1.5"/>
      ` : ''}
      <circle cx="${x(bars.length - 1).toFixed(1)}" cy="${y(last.px).toFixed(1)}" r="4.2" fill="#2563eb"/>
      <text x="${w - padR + 5}" y="${(y(last.px) + 4).toFixed(1)}" fill="#2563eb" font-size="10.5" font-weight="800">${esc(fmtFutPx(cid, last.px, 3))}</text>
      ${bars.map((b, i) => (i % xStep === 0 || i === bars.length - 1) ? `<text x="${x(i).toFixed(1)}" y="${hMain - 6}" text-anchor="middle" fill="${ink}" font-size="10">${esc(b.date.slice(5))}</text>` : '').join('')}
    </svg>`;

    const yR = (v) => 16 + ((100 - v) / 100) * (hSub - 34);
    const rsiPath = bars.map((b, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${yR(b.rsi14).toFixed(1)}`).join(' ');
    subSvg = `<svg viewBox="0 0 ${w} ${hSub}" style="width:100%;height:auto;display:block;">
      <text x="${padL}" y="12" fill="${ink}" font-size="10.5" font-weight="700">RSI(14) 모멘텀 오실레이터 · 현재 ${fmtNum(last.rsi14, 1)}</text>
      <rect x="${padL}" y="${yR(70).toFixed(1)}" width="${w - padL - padR}" height="${(yR(30) - yR(70)).toFixed(1)}" fill="rgba(37,99,235,0.06)"/>
      ${[70, 50, 30].map((rv) => `
        <line x1="${padL}" x2="${w - padR}" y1="${yR(rv).toFixed(1)}" y2="${yR(rv).toFixed(1)}" stroke="${rv === 50 ? ct.zero : ct.grid}" stroke-dasharray="${rv === 50 ? '' : '3 3'}"/>
        <text x="${padL - 8}" y="${(yR(rv) + 3.5).toFixed(1)}" text-anchor="end" fill="${ink}" font-size="9.5">${rv}</text>
      `).join('')}
      <path d="${rsiPath}" fill="none" stroke="#7c3aed" stroke-width="2"/>
      <circle cx="${x(bars.length - 1).toFixed(1)}" cy="${yR(last.rsi14).toFixed(1)}" r="3.6" fill="#7c3aed"/>
    </svg>`;

    const isA2 = e1r?.model_type === 'A2_HRP_CARRY';
    const absS = Math.abs(Number(e1r?.s_band ?? e1r?.cta ?? 0));
    const maAlign = last.px > last.ma20 && last.ma20 > last.ma60 ? '정배열 (강세)' : (last.px < last.ma20 && last.ma20 < last.ma60 ? '역배열 (약세)' : '혼조 구간');
    techPills = [
      {
        k: isA2 ? 'A2 최종신호 (추세/캐리)' : 'CTA 점수 / 동의',
        v: e1r ? (isA2 ? `${fmtSigned(e1r.s_band, 2)} (${fmtSigned(e1r.s_ms, 2)} / ${fmtSigned(e1r.s_carry, 2)})` : `${fmtSigned(e1r.cta, 2)} (${e1r.agree}/6)`) : '—',
        tone: (e1r?.s_band ?? e1r?.cta) > 0 ? 'green' : (e1r?.s_band ?? e1r?.cta) < 0 ? 'red' : 'neutral',
      },
      { k: isA2 ? 'HRP 리스크 비중' : '50D 채널 위치', v: isA2 ? `${fmtNum((e1r.hrp_w || 0) * 100, 1)}%` : '—', tone: 'blue' },
      { k: 'A2 청산 여유 (|S|)', v: e1r ? `${fmtNum(absS, 2)} / 0.00` : '—', tone: absS < 0.10 ? 'red' : absS < 0.20 ? 'amber' : 'green' },
      { k: 'MA20 / MA60 배열', v: maAlign, tone: maAlign.includes('정배열') ? 'green' : maAlign.includes('역배열') ? 'red' : 'amber' },
      { k: '20D 변동성', v: `${fmtNum(ft.vol20_bp, 1)} bp/일`, tone: 'dark' },
      { k: '실보유 평단 대비', v: pos.move_metric != null ? `${fmtSigned(pos.move_metric, 1)} bp` : '—', tone: (pos.move_metric || 0) >= 0 ? 'green' : 'red' },
    ];
  } else {
    const fxPair = buildFxPairSeries(pos, stateObj, a4Data, ui.techDays);
    if (!fxPair || !fxPair.bars.length) {
      return `<div style="padding:24px;text-align:center;color:var(--muted);font-size:12.5px;">선택한 포지션(${esc(pos.name)})의 시계열 데이터를 찾을 수 없습니다.</div>`;
    }
    const bars = fxPair.bars;
    const last = bars[bars.length - 1];
    const u1Ent = quoteToUsdPerUnit(fxPair.c1, pos.entry_quote1);
    const u2Ent = pos.leg2 ? quoteToUsdPerUnit(fxPair.c2, pos.entry_quote2) : null;
    const entryCross = pos.leg2 && u1Ent && u2Ent
      ? u1Ent / u2Ent
      : (u1Ent || null);

    const w = 1040, hMain = 235, hSub = 120, padL = 74, padR = 72, padT = 26, padB = 26;
    const x = (i) => padL + (i * (w - padL - padR)) / Math.max(1, bars.length - 1);
    const allP = [];
    bars.forEach((b) => allP.push(b.px, b.bbHi, b.bbLo));
    if (entryCross) allP.push(entryCross);
    const pMin = Math.min(...allP), pMax = Math.max(...allP);
    const padP = Math.max(1e-4, (pMax - pMin) * 0.08);
    const loP = pMin - padP, hiP = pMax + padP;
    const y = (v) => padT + ((hiP - v) / Math.max(1e-8, hiP - loP)) * (hMain - padT - padB);
    const pathOf = (fn) => bars.map((b, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(fn(b)).toFixed(1)}`).join(' ');
    const bbArea = `${bars.map((b, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(b.bbHi).toFixed(1)}`).join(' ')} ${bars.slice().reverse().map((b, ri) => `L${x(bars.length - 1 - ri).toFixed(1)},${y(b.bbLo).toFixed(1)}`).join(' ')} Z`;
    const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => loP + t * (hiP - loP));
    const xStep = Math.max(1, Math.ceil(bars.length / 8));
    const entIdx = pos.entry_date ? bars.findIndex((b) => b.date >= pos.entry_date) : -1;

    mainSvg = `<svg viewBox="0 0 ${w} ${hMain}" style="width:100%;height:auto;display:block;">
      <g transform="translate(${padL}, 15)" style="font-size:11px;font-weight:700;fill:${ink};">
        <line x1="0" y1="-4" x2="18" y2="-4" stroke="#1e293b" stroke-width="2.4"/><text x="22" y="0" fill="${ink}">${esc(fxPair.label)} (페어 종합)</text>
        <line x1="210" y1="-4" x2="228" y2="-4" stroke="#2563eb" stroke-width="1.8"/><text x="232" y="0" fill="${ink}">MA20</text>
        <rect x="282" y="-9" width="12" height="9" fill="rgba(37,99,235,0.12)" stroke="rgba(37,99,235,0.4)"/><text x="298" y="0" fill="${ink}">볼린저(±2σ)</text>
        ${entryCross ? `<line x1="390" y1="-4" x2="410" y2="-4" stroke="#0d9488" stroke-width="2" stroke-dasharray="5 3"/><text x="414" y="0" fill="#0d9488">페어 평단 ${fmtNum(entryCross, 4)}</text>` : ''}
      </g>
      ${ticks.map((tv) => `
        <line x1="${padL}" x2="${w - padR}" y1="${y(tv).toFixed(1)}" y2="${y(tv).toFixed(1)}" stroke="${ct.grid}" stroke-dasharray="3 3"/>
        <text x="${padL - 8}" y="${(y(tv) + 4).toFixed(1)}" text-anchor="end" fill="${ink}" font-size="10">${fmtNum(tv, 4)}</text>
      `).join('')}
      <path d="${bbArea}" fill="rgba(37,99,235,0.10)"/>
      <path d="${pathOf((b) => b.ma20)}" fill="none" stroke="#2563eb" stroke-width="1.7"/>
      <path d="${pathOf((b) => b.px)}" fill="none" stroke="${ink}" stroke-width="2.4"/>
      ${entryCross ? `
        <line x1="${padL}" x2="${w - padR}" y1="${y(entryCross).toFixed(1)}" y2="${y(entryCross).toFixed(1)}" stroke="#0d9488" stroke-width="1.8" stroke-dasharray="6 4"/>
        <text x="${w - padR + 5}" y="${(y(entryCross) + 4).toFixed(1)}" fill="#0d9488" font-size="10" font-weight="800">${fmtNum(entryCross, 4)}</text>
      ` : ''}
      ${entIdx >= 0 ? `
        <line x1="${x(entIdx).toFixed(1)}" x2="${x(entIdx).toFixed(1)}" y1="${padT}" y2="${hMain - padB}" stroke="#0d9488" stroke-width="1.2" stroke-dasharray="2 2"/>
        <circle cx="${x(entIdx).toFixed(1)}" cy="${y(entryCross || bars[entIdx].px).toFixed(1)}" r="5" fill="#0d9488" stroke="#fff" stroke-width="1.5"/>
      ` : ''}
      <circle cx="${x(bars.length - 1).toFixed(1)}" cy="${y(last.px).toFixed(1)}" r="4.2" fill="#2563eb"/>
      <text x="${w - padR + 5}" y="${(y(last.px) + 4).toFixed(1)}" fill="#2563eb" font-size="10" font-weight="800">${fmtNum(last.px, 4)}</text>
      ${bars.map((b, i) => (i % xStep === 0 || i === bars.length - 1) ? `<text x="${x(i).toFixed(1)}" y="${hMain - 6}" text-anchor="middle" fill="${ink}" font-size="10">${esc(b.date.slice(5))}</text>` : '').join('')}
    </svg>`;

    const zVals = bars.map((b) => b.z);
    const zMax = Math.max(4.2, ...zVals.map((v) => Math.abs(v)));
    const yZ = (v) => 18 + ((zMax - v) / (2 * zMax)) * (hSub - 34);
    const zPath = bars.map((b, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${yZ(b.z).toFixed(1)}`).join(' ');
    const fxOp = pos.fx_meta || (le.e3_open || []).find((op) => {
      const [a, b] = String(op.pair || '').split('/');
      return (a === fxPair.c1 && b === fxPair.c2) || (a === fxPair.c2 && b === fxPair.c1);
    });
    const curZ = fxOp ? Number(fxOp.live_z ?? fxOp.cur_z ?? last.z) : last.z;

    subSvg = `<svg viewBox="0 0 ${w} ${hSub}" style="width:100%;height:auto;display:block;">
      <text x="${padL}" y="12" fill="${ink}" font-size="10.5" font-weight="700">2F-OLS / RV Z-Score 회귀 궤적 · 현재 ${fmtSigned(curZ, 2)}σ (익절 ±0.2σ · 손절 ±4.0σ)</text>
      ${[4, 2.4, 0, -2.4, -4].map((zv) => `
        <line x1="${padL}" x2="${w - padR}" y1="${yZ(zv).toFixed(1)}" y2="${yZ(zv).toFixed(1)}" stroke="${zv === 0 ? '#0d9488' : Math.abs(zv) === 4 ? '#dc2626' : ct.grid}" stroke-width="${zv === 0 ? 1.4 : 1}" stroke-dasharray="${zv === 0 ? '' : '3 3'}"/>
        <text x="${padL - 8}" y="${(yZ(zv) + 3.5).toFixed(1)}" text-anchor="end" fill="${Math.abs(zv) === 4 ? '#dc2626' : ink}" font-size="9.5">${zv > 0 ? '+' : ''}${zv}σ</text>
      `).join('')}
      <path d="${zPath}" fill="none" stroke="#2563eb" stroke-width="2"/>
      <circle cx="${x(bars.length - 1).toFixed(1)}" cy="${yZ(last.z).toFixed(1)}" r="3.8" fill="#2563eb"/>
    </svg>`;

    const pctB = last.bbHi > last.bbLo ? ((last.px - last.bbLo) / (last.bbHi - last.bbLo)) * 100 : 50;
    const remTf = Math.max(0, 20 - Number(fxOp?.hd ?? pos.holding_days ?? 0));
    techPills = [
      { k: '실시간 Z-Score', v: `${fmtSigned(curZ, 2)}σ`, tone: Math.abs(curZ) <= 0.35 ? 'blue' : Math.abs(curZ) >= 3.5 ? 'red' : 'dark' },
      { k: '3M 실캐리', v: fxOp ? `+${fmtNum(fxOp.carry_pct, 2)}%` : '—', tone: 'green' },
      { k: '페어 RSI(14)', v: fmtNum(last.rsi14, 1), tone: last.rsi14 >= 70 ? 'red' : last.rsi14 <= 30 ? 'green' : 'neutral' },
      { k: '페어 볼린저 %B', v: `${fmtNum(pctB, 0)}%`, tone: 'dark' },
      { k: '20D TF 잔여', v: `${remTf}영업일`, tone: remTf <= 2 ? 'amber' : 'neutral' },
      { k: '페어 평단 대비', v: pos.move_metric != null ? `${fmtSigned(pos.move_metric, 2)}%` : '—', tone: (pos.move_metric || 0) >= 0 ? 'green' : 'red' },
    ];

    // Individual Leg 1 + Leg 2 side-by-side technical analysis cards for FX pairs!
    if (pos.leg2) {
      extraHtml = `
        <div style="margin-top:12px;">
          <div style="font-size:12px;font-weight:800;margin-bottom:8px;">개별 통화 레그 기술적 분석 (${esc(fxMarketLabel(fxPair.c1))} · ${esc(fxMarketLabel(fxPair.c2))})</div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(340px,1fr));gap:10px;">
            ${renderMiniFxLegCard({ legId: pos.leg1, side: pos.side1, entryFitdQuote: pos.entry_quote1, legSizeUsd: pos.current_leg1_size, legPnlUsd: pos._is_model ? null : pos.leg1_pnl_usd, entryDate: pos.entry_date, stateObj, a4Data, lookback: ui.techDays })}
            ${renderMiniFxLegCard({ legId: pos.leg2, side: pos.side2, entryFitdQuote: pos.entry_quote2, legSizeUsd: pos.current_leg2_size, legPnlUsd: pos._is_model ? null : pos.leg2_pnl_usd, entryDate: pos.entry_date, stateObj, a4Data, lookback: ui.techDays })}
          </div>
        </div>`;
    }
  }

  return `
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
      <div>
        <strong style="font-size:14px;">${esc(pos.name)}</strong>
        ${pill(pos.leg2 ? 'FX4 페어' : (pos.side1 > 0 ? 'LONG' : 'SHORT'), pos.leg2 ? 'blue' : (pos.side1 > 0 ? 'green' : 'red'))}
        ${pill(pos.diag.label, pos.diag.tone)}
        <span style="font-size:11.5px;color:var(--muted);margin-left:6px;">${esc(pos.diag.detail || '')}</span>
      </div>
      <div class="segmented" role="group" aria-label="차트 기간">
        ${[60, 90, 120].map((d) => `<button type="button" data-pa-days="${d}" class="${ui.techDays === d ? 'on' : ''}">${d}D</button>`).join('')}
      </div>
    </div>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:8px;margin-bottom:10px;">
      ${techPills.map((tp) => `
        <div style="background:var(--panel2);border:1px solid var(--line);border-radius:8px;padding:7px 10px;">
          <div style="font-size:10.5px;color:var(--muted);font-weight:700;">${esc(tp.k)}</div>
          <div style="margin-top:3px;font-size:13px;font-weight:800;">${pill(tp.v, tp.tone)}</div>
        </div>
      `).join('')}
    </div>
    <div style="border:1px solid var(--line);border-radius:10px;padding:8px 10px;background:var(--panel);">
      ${mainSvg}
      <div style="border-top:1px dashed var(--line);margin-top:6px;padding-top:6px;">
        ${subSvg}
      </div>
    </div>
    ${extraHtml}
  `;
}

// =========================================================================
// MAIN VIEW RENDERER: 포지션 성과분석 (E1 국채 모멘텀 + E2 FX4 전용 · 2026-12-01~)
// =========================================================================
export function renderPositionAnalyticsView(a4Data, stateObj, ledgerObj) {
  const book = buildUnifiedBook(stateObj, a4Data, ledgerObj);
  const modelPos = buildModelPositions(a4Data);
  const st = book.stats;

  const inspectList = ui.posScope === 'MODEL' ? modelPos : book.openTrades;
  let selPos = inspectList.find((p) => p.id === ui.selectedKey) || inspectList[0] || null;
  if (!selPos && ui.posScope === 'ACTUAL' && !book.openTrades.length && modelPos.length) {
    selPos = modelPos[0];
  }
  if (selPos) ui.selectedKey = selPos.id;

  const activeSeries = ui.pnlPeriod === 'DAILY' ? book.dailySeries : ui.pnlPeriod === 'WEEKLY' ? book.weeklySeries : book.monthlySeries;

  const filteredHist = book.allTrades.filter((t) => {
    if (ui.histEngine !== 'ALL' && t.engine !== ui.histEngine) return false;
    if (ui.histStatus !== 'ALL' && t.status !== ui.histStatus) return false;
    return true;
  });

  const engCards = [
    { label: '메인 ① 국채 (A2)', b: book.byEngine.E1_RATES },
    { label: '메인 ② FX4 회귀', b: book.byEngine.E3_FX4 },
    { label: '단기 ③ 국채 (TY 3B)', b: book.byEngine.ST_BOND_3B },
    { label: '단기 ④ FX (1E-5)', b: book.byEngine.ST_FX_1E5 },
  ];

  return `
    <!-- 1. TOP REAL-BOOK KPI STRIP (2026-12-01~ E1 + E2 FX4 ONLY) -->
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:10px;margin-bottom:12px;">
      <div class="panel" style="padding:12px 14px;">
        <div style="font-size:11px;color:var(--muted);font-weight:700;">누적 순손익 (${INCEPTION_DATE} 이후)</div>
        <div class="${clsVal(st.totNet)}" style="font-size:21px;font-weight:900;margin-top:4px;">${fmtUsd(st.totNet)}</div>
        <div style="font-size:11px;color:var(--muted);margin-top:3px;">실현 ${fmtUsd(st.totReal)} · 미실현 ${fmtUsd(st.totUnreal)}</div>
      </div>
      <div class="panel" style="padding:12px 14px;">
        <div style="font-size:11px;color:var(--muted);font-weight:700;">당일 손익 변동 (1D)</div>
        <div class="${clsVal(st.today1d)}" style="font-size:21px;font-weight:900;margin-top:4px;">${fmtUsd(st.today1d)}</div>
        <div style="font-size:11px;color:var(--muted);margin-top:3px;">${book.isLiveSession ? `${esc(book.todayStr)} 실시간 (전일 ${esc(book.baseAsOf)} 종가 대비)` : `기준일 ${esc(book.todayStr)} 종가 확정`} · 운용 ${book.dailySeries.length}일차</div>
      </div>
      <div class="panel" style="padding:12px 14px;">
        <div style="font-size:11px;color:var(--muted);font-weight:700;">실현 승률 · 손익비 (PF)</div>
        <div style="font-size:21px;font-weight:900;margin-top:4px;">${st.winRate != null ? `${fmtNum(st.winRate, 1)}%` : '—'} <span style="font-size:13px;color:var(--muted);">/ PF ${st.pf != null ? fmtNum(st.pf, 2) : '—'}</span></div>
        <div style="font-size:11px;color:var(--muted);margin-top:3px;">청산 ${book.closedTrades.length}건 · 평균 보유 ${fmtNum(st.avgHd, 1)}일</div>
      </div>
      <div class="panel" style="padding:12px 14px;">
        <div style="font-size:11px;color:var(--muted);font-weight:700;">실거래 최대 낙폭 (MDD)</div>
        <div class="${st.maxDd < 0 ? 'red' : 'muted'}" style="font-size:21px;font-weight:900;margin-top:4px;">${fmtUsd(st.maxDd)}</div>
        <div style="font-size:11px;color:var(--muted);margin-top:3px;">${INCEPTION_DATE} 이후 고점 대비</div>
      </div>
      <div class="panel" style="padding:12px 14px;">
        <div style="font-size:11px;color:var(--muted);font-weight:700;">현재 2엔진 익스포저</div>
        <div style="font-size:18px;font-weight:900;margin-top:4px;">${fmtUsd(st.absDv01, false)}<span style="font-size:11px;color:var(--muted);">/bp</span> · ${fmtM(st.grossFx, false)}</div>
        <div style="font-size:11px;color:var(--muted);margin-top:3px;">순 DV01 ${fmtUsd(st.netDv01)}/bp · 보유 ${book.openTrades.length}건</div>
      </div>
      <div class="panel" style="padding:12px 14px;">
        <div style="font-size:11px;color:var(--muted);font-weight:700;">포지션 건강도 점검</div>
        <div style="font-size:18px;font-weight:900;margin-top:4px;">${st.alertCnt > 0 ? pill(`경계/점검 ${st.alertCnt}건`, 'amber') : pill(`정상 ${book.openTrades.length}건`, 'green')}</div>
        <div style="font-size:11px;color:var(--muted);margin-top:5px;">${st.localCnt ? `브라우저 저장 ${st.localCnt}건 포함` : '서버 원장 동기화'}</div>
      </div>
    </div>

    <!-- ENGINE ATTRIBUTION BAR (MAIN 7:3 + SHORT-TERM TACTICAL BOOK) -->
    <div class="panel" style="padding:10px 14px;margin-bottom:14px;">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
        <div style="font-size:12px;font-weight:800;">전략별 실거래 성과 귀속 (${INCEPTION_DATE} 기준 · 메인 7:3 + 단기 전술북)</div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;font-size:12px;">
          ${engCards.map((c) => `
            <span style="padding:4px 10px;border-radius:8px;background:var(--panel2);border:1px solid var(--line);">
              <b>${esc(c.label)}</b>
              <span class="muted">(${c.b.open}보유/${c.b.closed}청산)</span>
              <b class="${clsVal(c.b.total)}" style="margin-left:4px;">${fmtUsd(c.b.total)}</b>
            </span>
          `).join('')}
        </div>
      </div>
    </div>

    <!-- 2. DAILY / WEEKLY / MONTHLY PNL TREND -->
    <div class="panel" style="margin-bottom:14px;">
      <div class="panel-head">
        <div>
          <h2 style="margin:0;">실거래 손익 추이 (일간 · 주간 · 월간)</h2>
          <small>${INCEPTION_DATE} 이후 진입한 <b>E1 국채 모멘텀 · E2 FX4</b> 포지션의 진입 시점($0) 기준 누적·기간별 손익입니다.</small>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          <div class="segmented" role="group" aria-label="손익 집계 주기">
            <button type="button" data-pa-period="DAILY" class="${ui.pnlPeriod === 'DAILY' ? 'on' : ''}">일간</button>
            <button type="button" data-pa-period="WEEKLY" class="${ui.pnlPeriod === 'WEEKLY' ? 'on' : ''}">주간</button>
            <button type="button" data-pa-period="MONTHLY" class="${ui.pnlPeriod === 'MONTHLY' ? 'on' : ''}">월간</button>
          </div>
          <button type="button" class="btn quiet" id="pa-download-csv" style="padding:5px 10px;font-size:11.5px;">백데이터 CSV</button>
        </div>
      </div>
      <div style="padding:10px 14px;">
        ${renderPnlEquitySvg(activeSeries, ui.pnlPeriod)}
      </div>
      ${activeSeries.length ? `
        <div class="table-scroll" style="border-top:1px solid var(--line);max-height:190px;overflow-y:auto;">
          <table class="wide-table" style="font-size:11.8px;">
            <thead><tr><th>기간</th><th class="number">기간 손익 (USD)</th><th class="number">누적 순손익 (USD)</th><th class="number">낙폭 (DD)</th></tr></thead>
            <tbody>
              ${activeSeries.slice().reverse().slice(0, 12).map((r) => `
                <tr>
                  <td><b>${esc(r.key || r.date)}</b> ${ui.pnlPeriod === 'DAILY' ? (r.isLive ? pill('실시간 · 전일대비', 'blue') : pill('종가 확정', 'neutral')) : ''}</td>
                  <td class="number"><b class="${clsVal(r.chg)}">${fmtUsd(r.chg)}</b></td>
                  <td class="number"><b class="${clsVal(r.cum)}">${fmtUsd(r.cum)}</b></td>
                  <td class="number ${r.dd < 0 ? 'red' : 'muted'}">${fmtUsd(r.dd)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      ` : ''}
    </div>

    <!-- 3. OPEN POSITIONS HEALTH TABLE + TECHNICAL ANALYSIS DRILLDOWN -->
    <div class="panel" style="margin-bottom:14px;">
      <div class="panel-head">
        <div>
          <h2 style="margin:0;">보유 포지션 상태 점검 & 기술적 분석</h2>
          <small>FX 페어(예: <code>GBP/CAD</code>)는 자동으로 페어 통합되며, 클릭 시 <b>페어 크로스·Z-Score 분석 + 개별 통화 레그 분석</b>을 동시에 표시합니다.</small>
        </div>
        <div class="segmented" role="group" aria-label="조회 대상">
          <button type="button" data-pa-scope="ACTUAL" class="${ui.posScope === 'ACTUAL' ? 'on' : ''}">내 실보유 (${book.openTrades.length})</button>
          <button type="button" data-pa-scope="MODEL" class="${ui.posScope === 'MODEL' ? 'on' : ''}">모델 보유 참고 (${modelPos.length})</button>
        </div>
      </div>
      ${inspectList.length ? `
        <div class="table-scroll">
          <table class="wide-table" style="font-size:12px;">
            <thead>
              <tr>
                <th>포지션 (클릭 시 차트 전환)</th>
                <th>엔진</th>
                <th>시그널 → 진입 (보유일)</th>
                <th class="number">평균 단가</th>
                <th class="number">현재가 (BBG)</th>
                <th class="number">규모</th>
                <th class="number">미실현 손익</th>
                <th class="number">MFE / MAE</th>
                <th>상태 진단</th>
              </tr>
            </thead>
            <tbody>
              ${inspectList.map((p) => {
                const isSel = selPos && selPos.id === p.id;
                const c1p = LEG_TO_CCY[p.leg1], c2p = p.leg2 ? LEG_TO_CCY[p.leg2] : null;
                const u1p = c1p ? quoteToUsdPerUnit(c1p, p.entry_quote1) : null;
                const u2p = c2p ? quoteToUsdPerUnit(c2p, p.entry_quote2) : null;
                const avgTxt = p.asset_class === 'Rates' && p.entry_futures_px
                  ? fmtFutPx(p.core_id, p.entry_futures_px, 3)
                  : (p.leg2 && u1p && u2p ? fmtNum(u1p / u2p, 4) : (u1p ? fmtNum(fitdToMarketSpot(c1p, u1p), spotDecimals(c1p)) : '—'));
                const curTxt = p.asset_class === 'Rates' && p.cur_px
                  ? fmtFutPx(p.core_id, p.cur_px, 3)
                  : (p.cur_px ? fmtNum(p.cur_px, 4) : '—');
                const szTxt = p._is_model
                  ? '<span class="muted">모델 1x</span>'
                  : (p.asset_class === 'Rates'
                    ? (p.contracts ? `${p.side1 > 0 ? '+' : '−'}${p.contracts} ct` : `${fmtUsd(p.side1 * p.current_leg1_size)}/bp`)
                    : `${fmtM(p.side1 * p.current_leg1_size)}${p.leg2 ? ` / ${fmtM(p.side2 * p.current_leg2_size)}` : ''}`);
                const mvSub = p.move_metric != null
                  ? `<div class="pair-sub ${clsVal(p.move_metric)}">${fmtSigned(p.move_metric, 1)}${p.asset_class === 'Rates' ? 'bp' : '%'}</div>`
                  : '';
                const legSub = p.leg2 && !p._is_model
                  ? `<div class="pair-sub">${esc(LEG_TO_CCY[p.leg1] || '')} ${fmtUsd(p.leg1_pnl_usd)} / ${esc(LEG_TO_CCY[p.leg2] || '')} ${fmtUsd(p.leg2_pnl_usd)}</div>`
                  : '';
                return `<tr class="pa-pos-row" data-pa-sel="${esc(p.id)}" style="cursor:pointer;${isSel ? 'background:rgba(37,99,235,0.09);outline:1.5px solid rgba(37,99,235,0.35);' : ''}">
                  <td><b>${esc(p.name)}</b>${p._auto_paired ? ` ${pill('페어 통합', 'blue')}` : ''}${p._browser_local ? ` ${pill('로컬', 'amber')}` : ''}<div class="pair-sub">${p.lots_count > 1 ? `${p.lots_count}회 분할` : esc(p.contract || '')}</div></td>
                  <td>${pill(engineLabel(p.engine), 'dark')}</td>
                  <td><b>${esc(fmtMd(p.entry_date))}</b> <span class="muted">(${p.holding_days}d)</span>${p.signal_date ? `<div class="pair-sub">시그널 ${esc(fmtMd(p.signal_date))}</div>` : ''}</td>
                  <td class="number"><b>${esc(avgTxt)}</b></td>
                  <td class="number"><b>${esc(curTxt)}</b>${mvSub}</td>
                  <td class="number"><b>${szTxt}</b></td>
                  <td class="number"><b class="${clsVal(p.unrealized_pnl_usd)}">${fmtUsd(p.unrealized_pnl_usd)}</b>${legSub}</td>
                  <td class="number"><span class="green">${fmtUsd(p.mfe_usd)}</span><div class="pair-sub red">${fmtUsd(p.mae_usd)}</div></td>
                  <td>${pill(p.diag.label, p.diag.tone)}<div class="pair-sub">${esc(p.diag.detail)}</div></td>
                </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
      ` : `<div style="padding:18px;text-align:center;color:var(--muted);font-size:12.5px;">
        ${INCEPTION_DATE} 이후 등록된 오픈 포지션이 없습니다. 우측 상단 <b>[모델 보유 참고]</b>로 E1·FX4 모델 차트를 먼저 보실 수 있습니다.
      </div>`}
      <div style="padding:14px;border-top:1px solid var(--line);">
        ${renderTechPanel(selPos, stateObj, a4Data)}
      </div>
    </div>

    <!-- 4. 2-ENGINE TRADE HISTORY & CLOSED REVIEW LEDGER -->
    <div class="panel">
      <div class="panel-head">
        <div>
          <h2 style="margin:0;">통합 거래 이력 원장 (${INCEPTION_DATE}~ · ${filteredHist.length}건)</h2>
          <small>메인 7:3 북(E1 국채 · FX4) 및 단기 전술북(TY 3B · FX 1E-5) 포지션의 시그널일·진입일·평단·실현/미실현 손익을 누적 관리합니다.</small>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <div class="segmented" role="group" aria-label="엔진 필터">
            ${[['ALL', '전체'], ['E1_RATES', '메인① 국채'], ['E3_FX4', '메인② FX4'], ['ST_BOND_3B', '단기③ TY 3B'], ['ST_FX_1E5', '단기④ FX 1E-5']].map(([k, l]) =>
              `<button type="button" data-pa-eng="${k}" class="${ui.histEngine === k ? 'on' : ''}">${l}</button>`
            ).join('')}
          </div>
          <div class="segmented" role="group" aria-label="상태 필터">
            ${[['ALL', '전체'], ['OPEN', '보유중'], ['CLOSED', '청산완료']].map(([k, l]) =>
              `<button type="button" data-pa-stat="${k}" class="${ui.histStatus === k ? 'on' : ''}">${l}</button>`
            ).join('')}
          </div>
        </div>
      </div>
      ${filteredHist.length ? `
        <div class="table-scroll">
          <table class="wide-table" style="font-size:11.8px;">
            <thead>
              <tr>
                <th>상태</th>
                <th>포지션 / 엔진</th>
                <th>시그널 → 진입 → 청산</th>
                <th class="number">보유일</th>
                <th class="number">평단 → 청산/현재</th>
                <th class="number">실현 손익</th>
                <th class="number">미실현 손익</th>
                <th class="number">합계 (USD)</th>
                <th class="number">MFE / MAE</th>
              </tr>
            </thead>
            <tbody>
              ${filteredHist.map((t) => {
                const c1t = LEG_TO_CCY[t.leg1], c2t = t.leg2 ? LEG_TO_CCY[t.leg2] : null;
                const u1t = c1t ? quoteToUsdPerUnit(c1t, t.entry_quote1) : null;
                const u2t = c2t ? quoteToUsdPerUnit(c2t, t.entry_quote2) : null;
                const entPxTxt = t.asset_class === 'Rates' && t.entry_futures_px
                  ? fmtFutPx(t.core_id, t.entry_futures_px, 3)
                  : (t.leg2 && u1t && u2t ? fmtNum(u1t / u2t, 4) : (u1t ? fmtNum(fitdToMarketSpot(c1t, u1t), spotDecimals(c1t)) : '—'));
                const endPxVal = t.status === 'CLOSED' ? (t.exit_futures_px || t.exit_quote1) : (t.cur_px || null);
                const endPxTxt = t.asset_class === 'Rates' && endPxVal
                  ? fmtFutPx(t.core_id, endPxVal, 3)
                  : (endPxVal ? fmtNum(endPxVal, 4) : '—');
                return `<tr>
                  <td>${pill(t.status === 'OPEN' ? '보유중' : '청산', t.status === 'OPEN' ? 'green' : 'neutral')}</td>
                  <td><b>${esc(t.name)}</b><div class="pair-sub">${esc(engineLabel(t.engine))}</div></td>
                  <td>${t.signal_date ? `<span class="muted">${esc(fmtMd(t.signal_date))} →</span> ` : ''}<b>${esc(t.entry_date || '—')}</b>${t.exit_date ? ` → ${esc(t.exit_date)}` : ''}</td>
                  <td class="number">${t.holding_days}d</td>
                  <td class="number">${esc(entPxTxt)} → <b>${esc(endPxTxt)}</b></td>
                  <td class="number ${clsVal(t.realized_pnl_usd)}">${fmtUsd(t.realized_pnl_usd)}</td>
                  <td class="number ${clsVal(t.unrealized_pnl_usd)}">${fmtUsd(t.unrealized_pnl_usd)}</td>
                  <td class="number"><b class="${clsVal(t.total_pnl_usd)}">${fmtUsd(t.total_pnl_usd)}</b></td>
                  <td class="number"><span class="green">${fmtUsd(t.mfe_usd)}</span> / <span class="red">${fmtUsd(t.mae_usd)}</span></td>
                </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
      ` : `<div style="padding:18px;text-align:center;color:var(--muted);font-size:12.5px;">${INCEPTION_DATE} 이후 기록된 2엔진 거래가 아직 없습니다.</div>`}
    </div>
  `;
}

export function bindPositionAnalyticsEvents(target, rerender, onDownloadCsv) {
  target.querySelectorAll('[data-pa-period]').forEach((b) => {
    b.onclick = () => { ui.pnlPeriod = b.dataset.paPeriod; rerender(); };
  });
  target.querySelectorAll('[data-pa-scope]').forEach((b) => {
    b.onclick = () => { ui.posScope = b.dataset.paScope; ui.selectedKey = null; rerender(); };
  });
  target.querySelectorAll('[data-pa-sel]').forEach((tr) => {
    tr.onclick = () => { ui.selectedKey = tr.dataset.paSel; rerender(); };
  });
  target.querySelectorAll('[data-pa-days]').forEach((b) => {
    b.onclick = () => { ui.techDays = Number(b.dataset.paDays); rerender(); };
  });
  target.querySelectorAll('[data-pa-eng]').forEach((b) => {
    b.onclick = () => { ui.histEngine = b.dataset.paEng; rerender(); };
  });
  target.querySelectorAll('[data-pa-stat]').forEach((b) => {
    b.onclick = () => { ui.histStatus = b.dataset.paStat; rerender(); };
  });
  const csvBtn = target.querySelector('#pa-download-csv');
  if (csvBtn && onDownloadCsv) csvBtn.onclick = onDownloadCsv;
}
