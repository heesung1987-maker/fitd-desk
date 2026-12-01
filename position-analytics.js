import { getChartTheme } from './chart-utils.js?v=16';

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

const LEG1_TO_FUT = { CME_ZT: 'TU', CME_ZF: 'FV', CME_ZN: 'UXY', EUREX_DU: 'DU', EUREX_RX: 'RX' };
const LEG_TO_CCY = {
  CME_6E: 'EUR', CME_6B: 'GBP', CME_6A: 'AUD', CME_6N: 'NZD', CME_6C: 'CAD',
  CME_6J: 'JPY', MOM_CHF: 'CHF', CME_6L: 'BRL', CME_6M: 'MXN', CME_KRW: 'KRW',
};
const CCY_TO_LEG = Object.fromEntries(Object.entries(LEG_TO_CCY).map(([k, v]) => [v, k]));
const FUT_PV_USD = { TU: 2000, FV: 1000, UXY: 1000, DU: 1080, RX: 1080 };
const FUT_DV01_DEF = { TU: 38, FV: 46, UXY: 88, DU: 22, RX: 95 };
const INVERSE_USD_CCYS = new Set(['JPY', 'CAD', 'CHF', 'MXN', 'BRL', 'KRW']);

// Module UI state
const ui = {
  pnlPeriod: 'DAILY',      // 'DAILY' | 'WEEKLY' | 'MONTHLY'
  posScope: 'ACTUAL',      // 'ACTUAL' | 'MODEL'
  selectedKey: null,       // selected position id or model key
  techDays: 90,            // 60 | 90 | 120
  histEngine: 'ALL',       // 'ALL' | 'E1_RATES' | 'E3_FX4' | 'OTHER'
  histStatus: 'ALL',       // 'ALL' | 'OPEN' | 'CLOSED'
};

function classifyEngine(p) {
  if (p.engine) return p.engine;
  const st = String(p.strategy || '').toUpperCase();
  const cls = String(p.asset_class || '');
  const notes = String(p.notes || '');
  if (st.includes('FX4') || st.includes('E3') || (notes.includes('FX4') && cls === 'FX')) return 'E3_FX4';
  if (st.includes('E1') || st.includes('MOMENTUM') || (cls === 'Rates' && (p.momentum_meta || p.core_id))) return 'E1_RATES';
  if (st.includes('FX') && cls === 'FX') return 'E3_FX4';
  if (st === 'RV' || st === 'STATARB') return 'RV';
  return 'MANUAL';
}

function engineLabel(eng) {
  if (eng === 'E1_RATES') return 'E1 국채';
  if (eng === 'E3_FX4') return 'E2 FX4';
  if (eng === 'RV') return 'RV';
  return '수동/기타';
}

function toUsd(val, ccy) {
  const n = Number(val || 0);
  if (!Number.isFinite(n)) return 0;
  return String(ccy || 'USD').toUpperCase() === 'KRW' ? n / 1390.0 : n;
}

function calcDaysBetween(d0, d1) {
  if (!d0 || !d1) return 0;
  const t0 = Date.parse(String(d0).slice(0, 10));
  const t1 = Date.parse(String(d1).slice(0, 10));
  if (!Number.isFinite(t0) || !Number.isFinite(t1)) return 0;
  return Math.max(0, Math.round((t1 - t0) / 86400000));
}

/**
 * Unifies server ledger (`desk_trade_ledger`), live `state.positions` (including GitHub Pages browser-local),
 * and real-time Bloomberg quotes into one analytics dataset.
 */
function buildUnifiedBook(stateObj, a4Data, ledgerObj) {
  const lo = a4Data?.live_overlay || {};
  const le = a4Data?.live_engines || {};
  const todayStr = lo.live_date || stateObj?.as_of || new Date().toISOString().slice(0, 10);

  const ledgerById = {};
  (ledgerObj?.trades || []).forEach((t) => {
    if (t && t.id) ledgerById[t.id] = t;
  });

  const mergedMap = {};
  // Seed from ledger first
  Object.values(ledgerById).forEach((t) => {
    if (t.status === 'DELETED') return;
    mergedMap[t.id] = { ...t, _from_ledger: true };
  });

  // Overlay live state.positions (captures freshest unrealized PnL + browser-local entries!)
  for (const p of (stateObj?.positions || [])) {
    if (!p || !p.id) continue;
    const prev = mergedMap[p.id] || {};
    const cls = p.asset_class || (/^(CME_Z|EUREX_|UST_|KRW_|ICE_LG|OSE_JGB|ASX_)/.test(String(p.leg1 || '')) ? 'Rates' : 'FX');
    const ccy = p.pnl_currency || 'USD';
    const mmeta = p.momentum_meta && typeof p.momentum_meta === 'object' ? p.momentum_meta : null;
    const cid = (mmeta && mmeta.core_id) || LEG1_TO_FUT[p.leg1] || prev.core_id || null;
    const side1 = Number(p.side1 || 1);
    const side2 = Number(p.side2 || 0);
    const s1 = Number(p.current_leg1_size ?? p.leg1_size ?? 0);
    const s2 = Number(p.current_leg2_size ?? p.leg2_size ?? 0);
    const ct = mmeta?.contracts != null
      ? Number(mmeta.contracts)
      : (cls === 'Rates' && cid ? Math.round(toUsd(s1, ccy) / (FUT_DV01_DEF[cid] || 40)) : null);

    let realUsd = toUsd(p.realized_pnl, ccy);
    let unrealUsd = p.status === 'OPEN' ? toUsd(p.unrealized_pnl, ccy) : 0;
    let curPx = null;
    let entryPx = mmeta?.entry_futures_px != null ? Number(mmeta.entry_futures_px) : (prev.entry_futures_px ?? null);
    let entryQ1 = Number(p.average_entry_quote1 ?? p.entry_quote1 ?? prev.entry_quote1 ?? 0);
    let entryQ2 = p.leg2 ? Number(p.average_entry_quote2 ?? p.entry_quote2 ?? prev.entry_quote2 ?? 0) : null;
    let moveBpOrPct = null;

    if (cls === 'Rates' && cid && lo.fut_quotes?.[cid]) {
      const fq = lo.fut_quotes[cid];
      curPx = fq.live_px != null ? Number(fq.live_px) : null;
      if (entryPx == null && curPx != null) entryPx = curPx;
      if (p.status === 'OPEN' && curPx != null && entryPx != null) {
        const bpPerPt = (FUT_PV_USD[cid] || 1000) / (FUT_DV01_DEF[cid] || 40);
        moveBpOrPct = side1 * (curPx - entryPx) * bpPerPt; // positive = profitable bp
        if (p._browser_local && Math.abs(unrealUsd) < 1e-6 && ct) {
          unrealUsd = side1 * ct * (curPx - entryPx) * (FUT_PV_USD[cid] || 1000);
        }
      }
    } else if (cls === 'FX') {
      const c1 = LEG_TO_CCY[p.leg1];
      const c2 = p.leg2 ? LEG_TO_CCY[p.leg2] : null;
      const q1Now = c1 && lo.fx_quotes?.[c1] ? Number(lo.fx_quotes[c1].fitd_quote || lo.fx_quotes[c1].live_spot || 0) : 0;
      const q2Now = c2 && lo.fx_quotes?.[c2] ? Number(lo.fx_quotes[c2].fitd_quote || lo.fx_quotes[c2].live_spot || 0) : 0;
      if (p.leg2 && q1Now > 0 && q2Now > 0) {
        curPx = q1Now / q2Now;
        if (entryQ1 > 0 && entryQ2 > 0) {
          const entryCross = entryQ1 / entryQ2;
          moveBpOrPct = side1 * 100 * Math.log(curPx / entryCross);
        }
      } else if (q1Now > 0) {
        curPx = q1Now;
        if (entryQ1 > 0) moveBpOrPct = side1 * 100 * Math.log(curPx / entryQ1);
      }
      if (p.status === 'OPEN' && p._browser_local && Math.abs(unrealUsd) < 1e-6) {
        let fxPnl = 0;
        if (q1Now > 0 && entryQ1 > 0) fxPnl += side1 * s1 * Math.log(q1Now / entryQ1);
        if (p.leg2 && q2Now > 0 && entryQ2 > 0) fxPnl += side2 * s2 * Math.log(q2Now / entryQ2);
        unrealUsd = fxPnl;
      }
    }

    const totalUsd = realUsd + unrealUsd;
    const mfe = Math.max(Number(prev.mfe_usd || 0), totalUsd);
    const mae = Math.min(Number(prev.mae_usd || 0), totalUsd);
    const entDt = p.entry_date || prev.entry_date || '';
    const exDt = p.exit_date || prev.exit_date || '';
    const hd = calcDaysBetween(entDt, p.status === 'CLOSED' ? (exDt || todayStr) : todayStr);

    // Health diagnostic against live E1 / FX4 model signals
    let diag = { label: '정상 보유', tone: 'green', detail: '리스크 범위 내 정상 운용' };
    if (p.status === 'CLOSED') {
      diag = { label: '청산 완료', tone: 'neutral', detail: '' };
    } else if (cls === 'Rates' && cid) {
      const e1r = (le.e1_rows || []).find((x) => x.cid === cid);
      const op = e1r?.open;
      if (!op) {
        diag = { label: '모델 미보유', tone: 'amber', detail: 'E1 모델은 현재 관망(FLAT) 상태' };
      } else if (op.dir !== side1) {
        diag = { label: '방향 괴리', tone: 'red', detail: `모델 ${op.side} vs 실보유 반대 방향` };
      } else if (Number(op.dist_exit_sig ?? 4) <= 1.2) {
        diag = { label: '스탑/청산 경계', tone: 'red', detail: `청산선까지 여유 ${fmtNum(op.dist_exit_sig, 1)}σ (${fmtNum(op.dist_exit_bp, 1)}bp)` };
      } else {
        diag = { label: '정상 추세', tone: 'green', detail: `CTA ${fmtSigned(e1r.cta, 2)} (${e1r.agree}/6) · 청산 여유 ${fmtNum(op.dist_exit_sig, 1)}σ` };
      }
    } else if (cls === 'FX' && p.leg2) {
      const c1 = LEG_TO_CCY[p.leg1];
      const c2 = LEG_TO_CCY[p.leg2];
      const fxOp = (le.e3_open || []).find((x) => {
        const parts = String(x.pair || '').split('/');
        return (parts[0] === c1 && parts[1] === c2) || (parts[0] === c2 && parts[1] === c1);
      });
      if (!fxOp) {
        diag = { label: '모델 청산/이탈', tone: 'amber', detail: 'FX4 모델 오픈 목록에 없음' };
      } else {
        const lz = Math.abs(Number(fxOp.live_z ?? fxOp.cur_z ?? 0));
        if (lz <= 0.35) diag = { label: '익절 근접', tone: 'blue', detail: `실시간 Z ${fmtSigned(fxOp.live_z, 2)}σ (목표 ±0.2σ)` };
        else if (lz >= 3.5) diag = { label: '손절(4σ) 경계', tone: 'red', detail: `실시간 Z ${fmtSigned(fxOp.live_z, 2)}σ` };
        else if (Number(fxOp.hd || hd) >= 18 && totalUsd < 0) diag = { label: '20D 시간손절 임박', tone: 'amber', detail: `보유 ${fxOp.hd || hd}d · 적자 시 20D TF 청산` };
        else diag = { label: '정상 회귀 대기', tone: 'green', detail: `실시간 Z ${fmtSigned(fxOp.live_z, 2)}σ · 캐리 +${fmtNum(fxOp.carry_pct, 1)}%` };
      }
    }

    mergedMap[p.id] = {
      id: p.id,
      name: p.name || p.pair_id || p.id,
      status: p.status || 'OPEN',
      engine: classifyEngine(p),
      strategy: p.strategy || prev.strategy || 'MANUAL',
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
      exit_futures_px: prev.exit_futures_px ?? null,
      exit_quote1: prev.exit_quote1 ?? null,
      exit_quote2: prev.exit_quote2 ?? null,
      lots_count: Array.isArray(p.lots) && p.lots.length ? p.lots.length : (prev.lots_count || 1),
      lots: Array.isArray(p.lots) ? p.lots : [],
      history_points: Array.isArray(p.history_points) ? p.history_points : [],
      realized_pnl_usd: Math.round(realUsd),
      unrealized_pnl_usd: Math.round(unrealUsd),
      total_pnl_usd: Math.round(totalUsd),
      mfe_usd: Math.round(mfe),
      mae_usd: Math.round(mae),
      move_metric: moveBpOrPct,
      diag,
      notes: p.notes || '',
      pnl_currency: ccy,
      _browser_local: Boolean(p._browser_local),
    };
  }

  const allTrades = Object.values(mergedMap).sort((a, b) =>
    String(b.entry_date || '').localeCompare(String(a.entry_date || ''))
  );
  const openTrades = allTrades.filter((t) => t.status === 'OPEN');
  const closedTrades = allTrades.filter((t) => t.status === 'CLOSED');

  // Build daily equity series from desk_daily_pnl_log + position history_points + today live point
  const dayMap = {};
  (ledgerObj?.daily_series || []).forEach((d) => {
    if (d && d.date) {
      dayMap[d.date] = {
        date: d.date,
        realized: Number(d.realized_pnl_usd || 0),
        unrealized: Number(d.unrealized_pnl_usd || 0),
        cum: Number(d.net_pnl_usd || 0),
      };
    }
  });

  // Backfill historical dates from per-position history_points so closed/historical trades plot smoothly
  const hpByDate = {};
  allTrades.forEach((t) => {
    const ccy = t.pnl_currency || 'USD';
    (t.history_points || []).forEach((hp) => {
      if (!hp || !hp.date) return;
      if (!hpByDate[hp.date]) hpByDate[hp.date] = { realized: 0, unrealized: 0 };
      hpByDate[hp.date].realized += toUsd(hp.realized, ccy);
      hpByDate[hp.date].unrealized += toUsd(hp.unrealized, ccy);
    });
  });
  Object.entries(hpByDate).forEach(([dt, v]) => {
    if (!dayMap[dt]) {
      dayMap[dt] = { date: dt, realized: Math.round(v.realized), unrealized: Math.round(v.unrealized), cum: Math.round(v.realized + v.unrealized) };
    }
  });

  // Always update today's live point with current merged totals
  const totReal = allTrades.reduce((a, t) => a + (t.realized_pnl_usd || 0), 0);
  const totUnreal = openTrades.reduce((a, t) => a + (t.unrealized_pnl_usd || 0), 0);
  const totNet = totReal + totUnreal;
  dayMap[todayStr] = { date: todayStr, realized: Math.round(totReal), unrealized: Math.round(totUnreal), cum: Math.round(totNet) };

  const sortedDays = Object.keys(dayMap).sort();
  const dailySeries = [];
  let prevCum = 0;
  let peakCum = 0;
  let maxDd = 0;
  for (const dt of sortedDays) {
    const row = dayMap[dt];
    const chg = row.cum - prevCum;
    peakCum = Math.max(peakCum, row.cum);
    const dd = row.cum - peakCum;
    maxDd = Math.min(maxDd, dd);
    dailySeries.push({ date: dt, chg: Math.round(chg), cum: Math.round(row.cum), realized: row.realized, unrealized: row.unrealized, dd: Math.round(dd) });
    prevCum = row.cum;
  }

  // Group into Weekly & Monthly series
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
  const weeklySeries = groupByKey(isoWeekKey);
  const monthlySeries = groupByKey((ds) => ds.slice(0, 7));

  // Engine attribution & stats
  const wins = closedTrades.filter((t) => t.total_pnl_usd > 0);
  const losses = closedTrades.filter((t) => t.total_pnl_usd < 0);
  const winSum = wins.reduce((a, t) => a + t.total_pnl_usd, 0);
  const lossSum = losses.reduce((a, t) => a + Math.abs(t.total_pnl_usd), 0);
  const byEngine = {
    E1_RATES: { open: 0, closed: 0, real: 0, unreal: 0, total: 0 },
    E3_FX4: { open: 0, closed: 0, real: 0, unreal: 0, total: 0 },
    RV: { open: 0, closed: 0, real: 0, unreal: 0, total: 0 },
    MANUAL: { open: 0, closed: 0, real: 0, unreal: 0, total: 0 },
  };
  allTrades.forEach((t) => {
    const b = byEngine[t.engine] || byEngine.MANUAL;
    if (t.status === 'OPEN') b.open += 1;
    else b.closed += 1;
    b.real += t.realized_pnl_usd || 0;
    b.unreal += t.unrealized_pnl_usd || 0;
    b.total += t.total_pnl_usd || 0;
  });

  const absDv01 = openTrades.filter((t) => t.asset_class === 'Rates').reduce((a, t) => a + Math.abs(t.initial_dv01_usd || 0), 0);
  const netDv01 = openTrades.filter((t) => t.asset_class === 'Rates').reduce((a, t) => a + (t.side1 || 1) * (t.initial_dv01_usd || 0), 0);
  const grossFx = openTrades.filter((t) => t.asset_class === 'FX').reduce((a, t) => a + Math.abs(t.current_leg1_size || 0) + Math.abs(t.current_leg2_size || 0), 0);
  const today1d = dailySeries.length ? dailySeries[dailySeries.length - 1].chg : 0;

  return {
    todayStr,
    allTrades,
    openTrades,
    closedTrades,
    dailySeries,
    weeklySeries,
    monthlySeries,
    byEngine,
    stats: {
      totReal,
      totUnreal,
      totNet,
      today1d,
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

/**
 * Builds model reference positions list so even when user has 0 actual positions (or clicks "모델 참고"),
 * they can inspect full 60~120D technical charts for every active E1 & FX4 position.
 */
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
      contracts: null,
      entry_futures_px: fq.live_px != null && r.cont_live != null ? Number((fq.live_px - (r.cont_live - op.entry_px)).toFixed(4)) : null,
      cur_px: fq.live_px,
      stop_px: fq.live_px != null && r.cont_live != null && op.trail_px != null ? Number((fq.live_px - (r.cont_live - op.trail_px)).toFixed(4)) : null,
      lots_count: op.stage || 1,
      total_pnl_usd: op.raw_pnl || 0,
      unrealized_pnl_usd: op.raw_pnl || 0,
      realized_pnl_usd: 0,
      mfe_usd: Math.max(0, op.raw_pnl || 0),
      mae_usd: Math.min(0, op.raw_pnl || 0),
      diag: {
        label: r.live_status === 'HOLD' ? '모델 정상' : (r.live_status || 'HOLD'),
        tone: r.live_status === 'STOP_NEAR' ? 'red' : r.live_status === 'NEW_TODAY' ? 'blue' : 'green',
        detail: `CTA ${fmtSigned(r.cta, 2)} (${r.agree}/6) · 청산 여유 ${fmtNum(op.dist_exit_sig, 1)}σ`,
      },
      _is_model: true,
    });
  }
  for (const op of (le.e3_open || [])) {
    const [c1, c2] = String(op.pair || '').split('/');
    const l1 = CCY_TO_LEG[c1];
    const l2 = CCY_TO_LEG[c2];
    const q1 = lo.fx_quotes?.[c1];
    const q2 = lo.fx_quotes?.[c2];
    out.push({
      id: `MODEL_FX4_${op.pair}`,
      name: `${op.pair} (${op.side}) · FX4 모델`,
      status: 'OPEN',
      engine: 'E3_FX4',
      strategy: 'MODEL_FX4',
      asset_class: 'FX',
      shape: 'PAIR',
      pair_id: `${l1}-${l2}`,
      core_id: null,
      leg1: l1,
      leg2: l2,
      side1: op.s1 || 1,
      side2: op.s2 || -1,
      signal_date: op.signal_date || op.entry_date,
      entry_date: op.exec_date || op.entry_date,
      holding_days: op.hd || 0,
      entry_quote1: q1?.fitd_quote || null,
      entry_quote2: q2?.fitd_quote || null,
      cur_px: q1?.fitd_quote && q2?.fitd_quote ? q1.fitd_quote / q2.fitd_quote : null,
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
    return `<div style="padding:32px;text-align:center;color:var(--muted);font-size:12.5px;">아직 누적된 일별 손익 데이터가 없습니다. 포지션을 등록하고 운용을 시작하면 매일 자동으로 손익 곡선이 축적됩니다.</div>`;
  }

  const pts = series.slice(-90);
  const w = 1040, hEq = 210, hDd = 76, padL = 72, padR = 26, padT = 26, padB = 26;
  const x = (i) => pts.length === 1 ? (padL + (w - padL - padR) / 2) : padL + (i * (w - padL - padR)) / (pts.length - 1);

  const vals = [0];
  pts.forEach((p) => { vals.push(p.cum, p.chg); });
  const lo = Math.min(-5000, ...vals) * 1.1;
  const hi = Math.max(5000, ...vals) * 1.1;
  const y = (v) => padT + ((hi - v) / Math.max(1, hi - lo)) * (hEq - padT - padB);
  const y0 = y(0);

  const dds = [0, ...pts.map((p) => p.dd || 0)];
  const ddMin = Math.min(-2000, ...dds) * 1.15;
  const yDd = (v) => 10 + ((0 - v) / Math.max(1, -ddMin)) * (hDd - 28);

  const barW = Math.max(4, Math.min(28, ((w - padL - padR) / Math.max(1, pts.length)) * 0.55));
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
      <text x="23" y="0" fill="${ink}">누적 순손익 (실현+미실현)</text>
      <rect x="175" y="-9" width="10" height="10" rx="2" fill="rgba(13,148,136,0.55)"/>
      <text x="190" y="0" fill="${ink}">${modeLbl} 흑자</text>
      <rect x="255" y="-9" width="10" height="10" rx="2" fill="rgba(220,38,38,0.55)"/>
      <text x="270" y="0" fill="${ink}">${modeLbl} 적자</text>
      <rect x="335" y="-9" width="10" height="10" rx="2" fill="rgba(220,38,38,0.22)"/>
      <text x="350" y="0" fill="${ink}">하단: Drawdown (낙폭)</text>
    </g>
    ${ticks.map((tv) => `
      <line x1="${padL}" x2="${w - padR}" y1="${y(tv).toFixed(1)}" y2="${y(tv).toFixed(1)}" stroke="${tv === 0 ? ct.zero : ct.grid}" stroke-width="${tv === 0 ? 1.2 : 1}" stroke-dasharray="${tv === 0 ? '' : '3 3'}"/>
      <text x="${padL - 8}" y="${(y(tv) + 4).toFixed(1)}" text-anchor="end" fill="${ink}" font-size="10.5" font-weight="600">${fmtK(tv)}</text>
    `).join('')}
    ${pts.map((p, i) => {
      const cx = x(i);
      const yv = y(p.chg);
      const top = Math.min(y0, yv);
      const bh = Math.max(1.5, Math.abs(yv - y0));
      const fill = p.chg >= 0 ? 'rgba(13,148,136,0.45)' : 'rgba(220,38,38,0.45)';
      const lbl = p.key || p.date;
      return `<rect x="${(cx - barW / 2).toFixed(1)}" y="${top.toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" rx="2" fill="${fill}">
        <title>${lbl}: ${modeLbl} ${fmtUsd(p.chg)} | 누적 ${fmtUsd(p.cum)} | DD ${fmtUsd(p.dd)}</title>
      </rect>`;
    }).join('')}
    ${pts.length > 1 ? `<path d="${linePath}" fill="none" stroke="#2563eb" stroke-width="2.6"/>` : ''}
    ${pts.map((p, i) => {
      const lbl = p.key || p.date;
      const showDot = pts.length <= 25 || i === pts.length - 1;
      return showDot ? `<circle cx="${x(i).toFixed(1)}" cy="${y(p.cum).toFixed(1)}" r="${i === pts.length - 1 ? 4.2 : 2.8}" fill="#2563eb"><title>${lbl}: 누적 ${fmtUsd(p.cum)} (${modeLbl} ${fmtUsd(p.chg)})</title></circle>` : '';
    }).join('')}
    ${pts.map((p, i) => {
      if (i % xStep !== 0 && i !== pts.length - 1) return '';
      const lbl = String(p.key || p.date);
      const shortLbl = lbl.length === 10 ? lbl.slice(5) : lbl;
      return `<text x="${x(i).toFixed(1)}" y="${hEq - 7}" text-anchor="middle" fill="${ink}" font-size="10" font-weight="600">${esc(shortLbl)}</text>`;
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
// SVG CHART 2: TECHNICAL ANALYSIS FOR SELECTED POSITION (RATES OR FX)
// =========================================================================
function buildFxTechSeries(pos, stateObj, a4Data, lookback) {
  const ah = stateObj?.asset_history || {};
  const lo = a4Data?.live_overlay || {};
  const l1 = pos.leg1;
  const l2 = pos.leg2;
  const h1 = ah[l1] || [];
  const h2 = l2 ? (ah[l2] || []) : [];
  if (!h1.length) return null;

  // In FITD state.asset_history, FX values are 100 * ln(USD per 1 unit of ccy)
  const m1 = new Map(h1.map((pt) => [pt.date, Math.exp(Number(pt.value) / 100.0)]));
  const m2 = l2 ? new Map(h2.map((pt) => [pt.date, Math.exp(Number(pt.value) / 100.0)])) : null;
  const dates = [...m1.keys()].filter((d) => !l2 || m2.has(d)).sort();
  if (dates.length < 25) return null;

  const pxArr = dates.map((d) => (l2 ? m1.get(d) / m2.get(d) : m1.get(d)));
  // Append today live BBG point if newer
  const liveDate = lo.live_date;
  const c1 = LEG_TO_CCY[l1];
  const c2 = l2 ? LEG_TO_CCY[l2] : null;
  const q1 = c1 ? lo.fx_quotes?.[c1] : null;
  const q2 = c2 ? lo.fx_quotes?.[c2] : null;
  if (liveDate && q1?.fitd_quote && (!l2 || q2?.fitd_quote)) {
    const liveVal = l2 ? Number(q1.fitd_quote) / Number(q2.fitd_quote) : Number(q1.fitd_quote);
    if (dates[dates.length - 1] === liveDate) pxArr[pxArr.length - 1] = liveVal;
    else { dates.push(liveDate); pxArr.push(liveVal); }
  }

  // Pull Z-score history from state.histories[pair_id] if pair exists
  const histMap = {};
  if (l2) {
    const pidA = `${l1}-${l2}`;
    const pidB = `${l2}-${l1}`;
    const arr = stateObj?.histories?.[pidA] || stateObj?.histories?.[pidB] || [];
    const signFlip = !stateObj?.histories?.[pidA] && stateObj?.histories?.[pidB] ? -1 : 1;
    arr.forEach((pt) => {
      if (pt && pt.date != null && pt.z != null) histMap[pt.date] = signFlip * Number(pt.z);
    });
  }

  const n = pxArr.length;
  const startK = Math.max(20, n - lookback);
  const bars = [];
  for (let i = startK; i < n; i++) {
    const win20 = pxArr.slice(Math.max(0, i - 19), i + 1);
    const ma20 = win20.reduce((a, b) => a + b, 0) / win20.length;
    const sd20 = Math.sqrt(win20.reduce((a, b) => a + (b - ma20) ** 2, 0) / Math.max(1, win20.length - 1));
    const bbHi = ma20 + 2 * sd20;
    const bbLo = ma20 - 2 * sd20;
    // RSI(14)
    let g = 0, l = 0;
    const r0 = Math.max(1, i - 13);
    for (let j = r0; j <= i; j++) {
      const diff = pxArr[j] - pxArr[j - 1];
      if (diff > 0) g += diff; else l -= diff;
    }
    const rsi14 = l < 1e-12 ? 100 : 100 - 100 / (1 + g / l);
    // Z-score (state.histories if present, else 60D rolling Z of log price)
    let zVal = histMap[dates[i]];
    if (zVal == null) {
      const w60 = pxArr.slice(Math.max(0, i - 59), i + 1).map((v) => Math.log(Math.max(1e-8, v)));
      const mu60 = w60.reduce((a, b) => a + b, 0) / w60.length;
      const sd60 = Math.sqrt(w60.reduce((a, b) => a + (b - mu60) ** 2, 0) / Math.max(1, w60.length - 1));
      zVal = sd60 > 1e-9 ? (w60[w60.length - 1] - mu60) / sd60 : 0;
    }
    bars.push({ date: dates[i], px: pxArr[i], ma20, bbHi, bbLo, rsi14, z: zVal });
  }
  return {
    type: 'FX',
    label: l2 ? `${c1}/${c2} 크로스 (USD 기준)` : `${c1} 스팟 (USD/1단위)`,
    bars,
  };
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
      <path d="${pathOf((b) => b.px)}" fill="none" stroke="${ct.ink || '#0f172a'}" stroke-width="2.4"/>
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
        <circle cx="${x(entIdx).toFixed(1)}" cy="${y(entryPx || bars[entIdx].px).toFixed(1)}" r="5" fill="#0d9488" stroke="#fff" stroke-width="1.5"><title>진입일 ${bars[entIdx].date}</title></circle>
      ` : ''}
      <circle cx="${x(bars.length - 1).toFixed(1)}" cy="${y(last.px).toFixed(1)}" r="4.2" fill="#2563eb"><title>${last.date}: ${fmtFutPx(cid, last.px, 3)} (${fmtNum(last.px, 4)})</title></circle>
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

    const chPosPct = last.hi50 > last.lo50 ? ((last.px - last.lo50) / (last.hi50 - last.lo50)) * 100 : 50;
    const maAlign = last.px > last.ma20 && last.ma20 > last.ma60 ? '정배열 (강세)' : (last.px < last.ma20 && last.ma20 < last.ma60 ? '역배열 (약세)' : '혼조 구간');
    techPills = [
      { k: 'CTA 점수 / 동의', v: e1r ? `${fmtSigned(e1r.cta, 2)} (${e1r.agree}/6)` : '—', tone: e1r?.cta > 0 ? 'green' : e1r?.cta < 0 ? 'red' : 'neutral' },
      { k: 'MA20 / MA60 배열', v: maAlign, tone: maAlign.includes('정배열') ? 'green' : maAlign.includes('역배열') ? 'red' : 'amber' },
      { k: 'RSI(14)', v: fmtNum(last.rsi14, 1), tone: last.rsi14 >= 70 ? 'red' : last.rsi14 <= 30 ? 'green' : 'neutral' },
      { k: '20D 변동성', v: `${fmtNum(ft.vol20_bp, 1)} bp/일`, tone: 'dark' },
      { k: '50D 채널 위치', v: `${fmtNum(chPosPct, 0)}%`, tone: 'dark' },
      { k: '평단 대비', v: pos.move_metric != null ? `${fmtSigned(pos.move_metric, 1)} bp` : '—', tone: (pos.move_metric || 0) >= 0 ? 'green' : 'red' },
    ];
  } else {
    const fxTech = buildFxTechSeries(pos, stateObj, a4Data, ui.techDays);
    if (!fxTech || !fxTech.bars.length) {
      return `<div style="padding:24px;text-align:center;color:var(--muted);font-size:12.5px;">선택한 포지션(${esc(pos.name)})의 시계열 데이터를 찾을 수 없습니다.</div>`;
    }
    const bars = fxTech.bars;
    const last = bars[bars.length - 1];
    const entryCross = pos.leg2 && pos.entry_quote1 > 0 && pos.entry_quote2 > 0
      ? pos.entry_quote1 / pos.entry_quote2
      : (pos.entry_quote1 > 0 ? pos.entry_quote1 : null);

    const w = 1040, hMain = 240, hSub = 120, padL = 74, padR = 72, padT = 26, padB = 26;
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
        <line x1="0" y1="-4" x2="18" y2="-4" stroke="#1e293b" stroke-width="2.4"/><text x="22" y="0" fill="${ink}">${esc(fxTech.label)}</text>
        <line x1="210" y1="-4" x2="228" y2="-4" stroke="#2563eb" stroke-width="1.8"/><text x="232" y="0" fill="${ink}">MA20</text>
        <rect x="282" y="-9" width="12" height="9" fill="rgba(37,99,235,0.12)" stroke="rgba(37,99,235,0.4)"/><text x="298" y="0" fill="${ink}">볼린저(±2σ)</text>
        ${entryCross ? `<line x1="390" y1="-4" x2="410" y2="-4" stroke="#0d9488" stroke-width="2" stroke-dasharray="5 3"/><text x="414" y="0" fill="#0d9488">내 평단 ${fmtNum(entryCross, 4)}</text>` : ''}
      </g>
      ${ticks.map((tv) => `
        <line x1="${padL}" x2="${w - padR}" y1="${y(tv).toFixed(1)}" y2="${y(tv).toFixed(1)}" stroke="${ct.grid}" stroke-dasharray="3 3"/>
        <text x="${padL - 8}" y="${(y(tv) + 4).toFixed(1)}" text-anchor="end" fill="${ink}" font-size="10">${fmtNum(tv, 4)}</text>
      `).join('')}
      <path d="${bbArea}" fill="rgba(37,99,235,0.10)"/>
      <path d="${pathOf((b) => b.ma20)}" fill="none" stroke="#2563eb" stroke-width="1.7"/>
      <path d="${pathOf((b) => b.px)}" fill="none" stroke="${ct.ink || '#0f172a'}" stroke-width="2.4"/>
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
    const zMax = Math.max(4.2, ...zVals.map((v) => Math.abs(v)) );
    const yZ = (v) => 18 + ((zMax - v) / (2 * zMax)) * (hSub - 34);
    const zPath = bars.map((b, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${yZ(b.z).toFixed(1)}`).join(' ');
    const fxOp = pos.fx_meta || (le.e3_open || []).find((op) => {
      const [a, b] = String(op.pair || '').split('/');
      const c1 = LEG_TO_CCY[pos.leg1], c2 = LEG_TO_CCY[pos.leg2];
      return (a === c1 && b === c2) || (a === c2 && b === c1);
    });
    const curZ = fxOp ? Number(fxOp.live_z ?? fxOp.cur_z ?? last.z) : last.z;

    subSvg = `<svg viewBox="0 0 ${w} ${hSub}" style="width:100%;height:auto;display:block;">
      <text x="${padL}" y="12" fill="${ink}" font-size="10.5" font-weight="700">Z-Score 회귀 궤적 · 현재 ${fmtSigned(curZ, 2)}σ (익절 ±0.2σ · 손절 ±4.0σ)</text>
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
      { k: 'RSI(14)', v: fmtNum(last.rsi14, 1), tone: last.rsi14 >= 70 ? 'red' : last.rsi14 <= 30 ? 'green' : 'neutral' },
      { k: '볼린저 %B', v: `${fmtNum(pctB, 0)}%`, tone: 'dark' },
      { k: '20D TF 잔여', v: `${remTf}영업일`, tone: remTf <= 2 ? 'amber' : 'neutral' },
      { k: '평단 대비', v: pos.move_metric != null ? `${fmtSigned(pos.move_metric, 2)}%` : '—', tone: (pos.move_metric || 0) >= 0 ? 'green' : 'red' },
    ];
  }

  return `
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
      <div>
        <strong style="font-size:14px;">${esc(pos.name)}</strong>
        ${pill(pos.side1 > 0 ? (pos.leg2 ? 'L/S 페어' : 'LONG') : (pos.leg2 ? 'S/L 페어' : 'SHORT'), pos.side1 > 0 ? 'green' : 'red')}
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
  `;
}

// =========================================================================
// MAIN VIEW RENDERER: 포지션 성과분석
// =========================================================================
export function renderPositionAnalyticsView(a4Data, stateObj, ledgerObj) {
  const book = buildUnifiedBook(stateObj, a4Data, ledgerObj);
  const modelPos = buildModelPositions(a4Data);
  const st = book.stats;

  // Auto-select scope if user has 0 actual open positions & hasn't forced ACTUAL
  const inspectList = ui.posScope === 'MODEL' ? modelPos : book.openTrades;
  let selPos = inspectList.find((p) => p.id === ui.selectedKey) || inspectList[0] || null;
  if (!selPos && ui.posScope === 'ACTUAL' && !book.openTrades.length && modelPos.length) {
    selPos = modelPos[0];
  }
  if (selPos) ui.selectedKey = selPos.id;

  const activeSeries = ui.pnlPeriod === 'DAILY' ? book.dailySeries : ui.pnlPeriod === 'WEEKLY' ? book.weeklySeries : book.monthlySeries;

  const filteredHist = book.allTrades.filter((t) => {
    if (ui.histEngine === 'E1_RATES' && t.engine !== 'E1_RATES') return false;
    if (ui.histEngine === 'E3_FX4' && t.engine !== 'E3_FX4') return false;
    if (ui.histEngine === 'OTHER' && (t.engine === 'E1_RATES' || t.engine === 'E3_FX4')) return false;
    if (ui.histStatus !== 'ALL' && t.status !== ui.histStatus) return false;
    return true;
  });

  const engCards = [
    { key: 'E1_RATES', label: 'E1 국채 모멘텀', b: book.byEngine.E1_RATES },
    { key: 'E3_FX4', label: 'E2 FX4 평균회귀', b: book.byEngine.E3_FX4 },
    { key: 'RV', label: 'RV 차익거래', b: book.byEngine.RV },
    { key: 'MANUAL', label: '수동 / 기타', b: book.byEngine.MANUAL },
  ];

  return `
    <!-- 1. TOP REAL-BOOK KPI STRIP -->
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:10px;margin-bottom:14px;">
      <div class="panel" style="padding:12px 14px;">
        <div style="font-size:11px;color:var(--muted);font-weight:700;">누적 순손익 (실현 + 미실현)</div>
        <div class="${clsVal(st.totNet)}" style="font-size:21px;font-weight:900;margin-top:4px;">${fmtUsd(st.totNet)}</div>
        <div style="font-size:11px;color:var(--muted);margin-top:3px;">실현 ${fmtUsd(st.totReal)} · 미실현 ${fmtUsd(st.totUnreal)}</div>
      </div>
      <div class="panel" style="padding:12px 14px;">
        <div style="font-size:11px;color:var(--muted);font-weight:700;">당일 손익 변동 (1D)</div>
        <div class="${clsVal(st.today1d)}" style="font-size:21px;font-weight:900;margin-top:4px;">${fmtUsd(st.today1d)}</div>
        <div style="font-size:11px;color:var(--muted);margin-top:3px;">기준일 ${esc(book.todayStr)} · 기록 ${book.dailySeries.length}일</div>
      </div>
      <div class="panel" style="padding:12px 14px;">
        <div style="font-size:11px;color:var(--muted);font-weight:700;">실현 승률 · 손익비 (PF)</div>
        <div style="font-size:21px;font-weight:900;margin-top:4px;">${st.winRate != null ? `${fmtNum(st.winRate, 1)}%` : '—'} <span style="font-size:13px;color:var(--muted);">/ PF ${st.pf != null ? fmtNum(st.pf, 2) : '—'}</span></div>
        <div style="font-size:11px;color:var(--muted);margin-top:3px;">청산 ${book.closedTrades.length}건 · 평균 보유 ${fmtNum(st.avgHd, 1)}일</div>
      </div>
      <div class="panel" style="padding:12px 14px;">
        <div style="font-size:11px;color:var(--muted);font-weight:700;">실거래 최대 낙폭 (MDD)</div>
        <div class="${st.maxDd < 0 ? 'red' : 'muted'}" style="font-size:21px;font-weight:900;margin-top:4px;">${fmtUsd(st.maxDd)}</div>
        <div style="font-size:11px;color:var(--muted);margin-top:3px;">백데이터 일별 고점 대비 최대 하락</div>
      </div>
      <div class="panel" style="padding:12px 14px;">
        <div style="font-size:11px;color:var(--muted);font-weight:700;">현재 실보유 익스포저</div>
        <div style="font-size:18px;font-weight:900;margin-top:4px;">${fmtUsd(st.absDv01, false)}<span style="font-size:11px;color:var(--muted);">/bp</span> · ${fmtM(st.grossFx, false)}</div>
        <div style="font-size:11px;color:var(--muted);margin-top:3px;">순 DV01 ${fmtUsd(st.netDv01)}/bp · 오픈 ${book.openTrades.length}건</div>
      </div>
      <div class="panel" style="padding:12px 14px;">
        <div style="font-size:11px;color:var(--muted);font-weight:700;">포지션 건강도 점검</div>
        <div style="font-size:18px;font-weight:900;margin-top:4px;">${st.alertCnt > 0 ? pill(`경계/점검 ${st.alertCnt}건`, 'amber') : pill(`정상 ${book.openTrades.length}건`, 'green')}</div>
        <div style="font-size:11px;color:var(--muted);margin-top:5px;">${st.localCnt ? `브라우저 저장 ${st.localCnt}건 포함` : '서버 원장 동기화 완료'}</div>
      </div>
    </div>

    <!-- ENGINE ATTRIBUTION BAR -->
    <div class="panel" style="padding:10px 14px;margin-bottom:14px;">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
        <div style="font-size:12px;font-weight:800;">엔진별 실거래 성과 귀속 (Attribution)</div>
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

    <!-- 2. DAILY / WEEKLY / MONTHLY PNL TREND & TABLE -->
    <div class="panel" style="margin-bottom:14px;">
      <div class="panel-head">
        <div>
          <h2 style="margin:0;">실거래 손익 추이 (일간 · 주간 · 월간)</h2>
          <small>영구 거래 원장(<code>desk_trade_ledger</code> · <code>desk_daily_pnl_log</code>) + 당일 실시간 BBG 평가를 결합해 추적합니다.</small>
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
                  <td><b>${esc(r.key || r.date)}</b></td>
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
          <small>포지션 행을 클릭하면 아래 차트에서 <b>평단·스탑·이평선·돈치안/볼린저·RSI·Z-Score</b> 추이를 즉시 점검할 수 있습니다.</small>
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
                const avgTxt = p.asset_class === 'Rates' && p.entry_futures_px
                  ? fmtFutPx(p.core_id, p.entry_futures_px, 3)
                  : (p.leg2 && p.entry_quote1 && p.entry_quote2 ? fmtNum(p.entry_quote1 / p.entry_quote2, 4) : (p.entry_quote1 ? fmtNum(p.entry_quote1, 4) : '—'));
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
                return `<tr class="pa-pos-row" data-pa-sel="${esc(p.id)}" style="cursor:pointer;${isSel ? 'background:rgba(37,99,235,0.09);outline:1.5px solid rgba(37,99,235,0.35);' : ''}">
                  <td><b>${esc(p.name)}</b>${p._browser_local ? ` ${pill('로컬', 'amber')}` : ''}<div class="pair-sub">${p.lots_count > 1 ? `${p.lots_count}회 분할` : esc(p.contract || '')}</div></td>
                  <td>${pill(engineLabel(p.engine), 'dark')}</td>
                  <td><b>${esc(fmtMd(p.entry_date))}</b> <span class="muted">(${p.holding_days}d)</span>${p.signal_date ? `<div class="pair-sub">시그널 ${esc(fmtMd(p.signal_date))}</div>` : ''}</td>
                  <td class="number"><b>${esc(avgTxt)}</b></td>
                  <td class="number"><b>${esc(curTxt)}</b>${mvSub}</td>
                  <td class="number"><b>${szTxt}</b></td>
                  <td class="number"><b class="${clsVal(p.unrealized_pnl_usd)}">${fmtUsd(p.unrealized_pnl_usd)}</b></td>
                  <td class="number"><span class="green">${fmtUsd(p.mfe_usd)}</span><div class="pair-sub red">${fmtUsd(p.mae_usd)}</div></td>
                  <td>${pill(p.diag.label, p.diag.tone)}<div class="pair-sub">${esc(p.diag.detail)}</div></td>
                </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
      ` : `<div style="padding:18px;text-align:center;color:var(--muted);font-size:12.5px;">
        현재 오픈된 실보유 포지션이 없습니다. 우측 상단 <b>[모델 보유 참고]</b>를 누르면 모델 포지션의 기술적 차트를 바로 확인하실 수 있습니다.
      </div>`}
      <div style="padding:14px;border-top:1px solid var(--line);">
        ${renderTechPanel(selPos, stateObj, a4Data)}
      </div>
    </div>

    <!-- 4. COMPLETE TRADE HISTORY & CLOSED REVIEW LEDGER -->
    <div class="panel">
      <div class="panel-head">
        <div>
          <h2 style="margin:0;">전체 거래 이력 & 청산 복기 원장 (${filteredHist.length}건)</h2>
          <small>보유중·청산완료 전 거래의 시그널일·진입일·평단·실현/미실현 손익 및 MFE/MAE를 누적 관리합니다.</small>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <div class="segmented" role="group" aria-label="엔진 필터">
            ${[['ALL', '전체'], ['E1_RATES', 'E1 국채'], ['E3_FX4', 'E2 FX4'], ['OTHER', 'RV·기타']].map(([k, l]) =>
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
                <th>포지션 / 전략</th>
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
                const entPxTxt = t.asset_class === 'Rates' && t.entry_futures_px
                  ? fmtFutPx(t.core_id, t.entry_futures_px, 3)
                  : (t.entry_quote1 ? fmtNum(t.entry_quote1, 4) : '—');
                const endPxVal = t.status === 'CLOSED' ? (t.exit_futures_px || t.exit_quote1) : (t.cur_px || null);
                const endPxTxt = t.asset_class === 'Rates' && endPxVal
                  ? fmtFutPx(t.core_id, endPxVal, 3)
                  : (endPxVal ? fmtNum(endPxVal, 4) : '—');
                return `<tr>
                  <td>${pill(t.status === 'OPEN' ? '보유중' : '청산', t.status === 'OPEN' ? 'green' : 'neutral')}</td>
                  <td><b>${esc(t.name)}</b><div class="pair-sub">${esc(engineLabel(t.engine))} · ${esc(t.strategy)}</div></td>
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
      ` : `<div style="padding:18px;text-align:center;color:var(--muted);font-size:12.5px;">조건에 해당하는 거래 기록이 없습니다.</div>`}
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
