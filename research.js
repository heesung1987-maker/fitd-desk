let ctx = null;
let catalog = null;
let loading = false;

let activeCat = 'ALL';     // 'ALL' | 'DAILY' | 'WEEKLY' | 'PREVIEW' | 'REVIEW' | 'OUTLOOK' | 'NOTE'
let activeHouse = 'ALL';
let activeEvent = 'ALL';
let starredOnly = false;
let searchQuery = '';
let selectedId = null;
let tableCollapsed = false;
let sortCol = 'no';        // 'no' | 'received_at' | 'date' | 'house' | 'sub_category'
let sortDir = 'desc';      // 'desc' | 'asc'

const pdfBytesCache = new Map();
const htmlTextCache = new Map();
let pdfJsLoadPromise = null;
let pdfScale = 1.35;
const AUTHOR_STORAGE_KEY = 'fitd-research-author';

const $ = (s) => document.querySelector(s);

const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c]));

function todayKst() {
  const p = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  return ['year', 'month', 'day'].map((k) => p.find((x) => x.type === k).value).join('-');
}

function getSavedAuthor() {
  try {
    return localStorage.getItem(AUTHOR_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

function saveAuthor(name) {
  try {
    if (name && name.trim()) localStorage.setItem(AUTHOR_STORAGE_KEY, name.trim());
  } catch {}
}

function formatReceived(item) {
  if (item?.received_at) return String(item.received_at).slice(0, 16);
  const ca = String(item?.created_at || '');
  if (ca.length >= 16 && ca.includes('T')) {
    try {
      const d = new Date(ca);
      if (!Number.isNaN(d.getTime())) {
        const parts = new Intl.DateTimeFormat('en-CA', {
          timeZone: 'Asia/Seoul',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }).formatToParts(d);
        const get = (t) => parts.find((x) => x.type === t)?.value || '00';
        return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}`;
      }
    } catch {}
    return ca.slice(0, 10) + ' ' + ca.slice(11, 16);
  }
  return (item?.date || '—') + (item?.date ? ' 09:00' : '');
}

function formatFileBadge(item) {
  const ft = String(item?.file_type || 'note').toLowerCase();
  if (ft === 'image') return 'IMG';
  if (ft === 'note' || !ft) return item?.body_md ? 'MD' : 'NOTE';
  if (ft === 'markdown') return 'MD';
  return ft.toUpperCase().slice(0, 4);
}

const CAT_META = {
  DAILY:   { label: 'Daily',   ko: '데일리', bg: 'rgba(100,116,139,0.12)', fg: '#64748b', bd: 'rgba(148,163,184,0.42)' },
  WEEKLY:  { label: 'Weekly',  ko: '위클리', bg: 'rgba(8,145,178,0.12)',   fg: '#0891b2', bd: 'rgba(6,182,212,0.45)' },
  PREVIEW: { label: 'Preview', ko: '프리뷰', bg: 'rgba(37,99,235,0.12)',   fg: '#3b82f6', bd: 'rgba(59,130,246,0.42)' },
  REVIEW:  { label: 'Review',  ko: '리뷰',   bg: 'rgba(13,148,136,0.12)',  fg: '#14b8a6', bd: 'rgba(20,184,166,0.42)' },
  OUTLOOK: { label: 'Outlook', ko: '전망',   bg: 'rgba(124,58,237,0.12)',  fg: '#8b5cf6', bd: 'rgba(139,92,246,0.42)' },
  NOTE:    { label: 'Note',    ko: '메모',   bg: 'rgba(100,116,139,0.12)', fg: '#64748b', bd: 'rgba(148,163,184,0.38)' },
};

const SUBCAT_STYLE = {
  Daily:       { bg: 'rgba(148,163,184,0.10)', fg: 'var(--muted)', bd: 'rgba(148,163,184,0.45)' },
  Weekly:      { bg: 'rgba(8,145,178,0.12)',   fg: '#0891b2',      bd: 'rgba(6,182,212,0.48)' },
  Economics:   { bg: 'rgba(59,130,246,0.12)',  fg: '#3b82f6',      bd: 'rgba(59,130,246,0.48)' },
  Commodity:   { bg: 'rgba(217,119,6,0.12)',   fg: '#d97706',      bd: 'rgba(217,119,6,0.48)' },
  Derivatives: { bg: 'rgba(14,165,233,0.12)',  fg: '#0ea5e9',      bd: 'rgba(14,165,233,0.48)' },
  Outlook:     { bg: 'rgba(139,92,246,0.12)',  fg: '#8b5cf6',      bd: 'rgba(139,92,246,0.45)' },
  Strategy:    { bg: 'rgba(99,102,241,0.13)',  fg: '#6366f1',      bd: 'rgba(99,102,241,0.48)' },
  Issue:       { bg: 'rgba(148,163,184,0.11)', fg: 'var(--muted)', bd: 'rgba(148,163,184,0.42)' },
  Rates:       { bg: 'rgba(13,148,136,0.12)',  fg: '#0d9488',      bd: 'rgba(13,148,136,0.48)' },
  FX:          { bg: 'rgba(16,185,129,0.12)',  fg: '#10b981',      bd: 'rgba(16,185,129,0.48)' },
  Credit:      { bg: 'rgba(244,63,94,0.11)',   fg: '#e11d48',      bd: 'rgba(244,63,94,0.44)' },
  Preview:     { bg: 'rgba(37,99,235,0.12)',   fg: '#2563eb',      bd: 'rgba(37,99,235,0.45)' },
  Review:      { bg: 'rgba(13,148,136,0.12)',  fg: '#0f766e',      bd: 'rgba(13,148,136,0.45)' },
  Note:        { bg: 'rgba(100,116,139,0.12)', fg: '#64748b',      bd: 'rgba(100,116,139,0.40)' },
};

const SUBCAT_OPTIONS = [
  'Daily', 'Weekly', 'Economics', 'Strategy', 'Rates', 'FX', 'Credit',
  'Commodity', 'Derivatives', 'Issue', 'Outlook', 'Preview', 'Review', 'Note',
];

const HOUSE_SUGGESTIONS = [
  'FITD Desk', 'Morgan Stanley', 'Societe Generale', 'Goldman Sachs', 'JPMorgan',
  'BofA', 'Citi', 'Barclays', 'UBS', 'Deutsche Bank', 'HSBC', 'Nomura', 'BNP Paribas',
  'KB증권', 'NH투자증권', '한국투자증권', '미래에셋증권', '메리츠증권', '삼성증권', '신한투자증권',
];

const EVENT_META = {
  FOMC:    { bg: 'rgba(220,38,38,0.12)',  fg: '#dc2626', bd: 'rgba(220,38,38,0.34)' },
  CPI:     { bg: 'rgba(217,119,6,0.14)',  fg: '#d97706', bd: 'rgba(217,119,6,0.36)' },
  NFP:     { bg: 'rgba(37,99,235,0.12)',  fg: '#2563eb', bd: 'rgba(37,99,235,0.34)' },
  PCE:     { bg: 'rgba(234,88,12,0.13)',  fg: '#ea580c', bd: 'rgba(234,88,12,0.34)' },
  ECB:     { bg: 'rgba(13,148,136,0.13)', fg: '#0d9488', bd: 'rgba(13,148,136,0.34)' },
  BOJ:     { bg: 'rgba(8,145,178,0.13)',  fg: '#0891b2', bd: 'rgba(8,145,178,0.34)' },
  BOK:     { bg: 'rgba(79,70,229,0.12)',  fg: '#4f46e5', bd: 'rgba(79,70,229,0.34)' },
  GDP:     { bg: 'rgba(101,163,13,0.13)', fg: '#65a30d', bd: 'rgba(101,163,13,0.34)' },
  OUTLOOK: { bg: 'rgba(124,58,237,0.12)', fg: '#7c3aed', bd: 'rgba(124,58,237,0.32)' },
  DAILY:   { bg: 'rgba(100,116,139,0.12)', fg: 'var(--muted)', bd: 'var(--line)' },
  ETC:     { bg: 'var(--panel2)',         fg: 'var(--muted)', bd: 'var(--line)' },
};

const STANCE_META = {
  HAWKISH: { label: '매파 · 금리↑',  bg: 'rgba(220,38,38,0.12)', fg: '#dc2626', bd: 'rgba(220,38,38,0.32)' },
  BEARISH: { label: '채권 약세',     bg: 'rgba(220,38,38,0.12)', fg: '#dc2626', bd: 'rgba(220,38,38,0.32)' },
  NEUTRAL: { label: '중립 · 균형',   bg: 'var(--panel2)',        fg: 'var(--muted)', bd: 'var(--line)' },
  DOVISH:  { label: '비둘기 · 금리↓', bg: 'rgba(13,148,136,0.14)', fg: '#0d9488', bd: 'rgba(13,148,136,0.35)' },
  BULLISH: { label: '채권 강세',     bg: 'rgba(13,148,136,0.14)', fg: '#0d9488', bd: 'rgba(13,148,136,0.35)' },
};

function badge(text, styleObj) {
  const s = styleObj || { bg: 'var(--panel2)', fg: 'var(--muted)', bd: 'var(--line)' };
  return `<span style="display:inline-flex;align-items:center;justify-content:center;padding:2px 9px;border-radius:999px;font-size:11px;font-weight:700;white-space:nowrap;border:1px solid ${s.bd};background:${s.bg};color:${s.fg};line-height:1.35;">${esc(text)}</span>`;
}

function fmtSize(bytes) {
  const b = Number(bytes || 0);
  if (!b) return '';
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
}

function getEffectiveFileUrl(item) {
  if (!item) return '';
  const isLocal = window.fitdSharedSync ? window.fitdSharedSync.isLocalServer : false;
  if (!isLocal && item.remote_file_url) return item.remote_file_url;
  return item.file_url || item.remote_file_url || '';
}

// Lightweight, XSS-safe Markdown renderer
function renderMarkdown(md) {
  const raw = String(md || '').replace(/\r\n/g, '\n').trim();
  if (!raw) return '';
  const lines = raw.split('\n');
  const out = [];
  let inList = false;
  let inTable = false;
  let tableRows = [];

  const inline = (s) =>
    esc(s)
      .replace(/`([^`]+)`/g, '<code style="background:var(--panel2);padding:1px 5px;border-radius:4px;font-size:0.92em;">$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
      .replace(/\*([^*]+)\*/g, '<i>$1</i>');

  const flushList = () => {
    if (inList) {
      out.push('</ul>');
      inList = false;
    }
  };
  const flushTable = () => {
    if (!inTable) return;
    if (tableRows.length >= 2) {
      const head = tableRows[0];
      const body = tableRows.slice(2);
      out.push(
        `<div class="table-scroll" style="margin:10px 0;"><table class="wide-table" style="font-size:12px;"><thead><tr>${head
          .map((c) => `<th>${inline(c)}</th>`)
          .join('')}</tr></thead><tbody>${body
          .map((r) => `<tr>${r.map((c) => `<td style="white-space:normal;">${inline(c)}</td>`).join('')}</tr>`)
          .join('')}</tbody></table></div>`
      );
    }
    inTable = false;
    tableRows = [];
  };

  for (const line of lines) {
    const tr = line.trim();
    if (tr.startsWith('|') && tr.endsWith('|')) {
      flushList();
      inTable = true;
      tableRows.push(tr.slice(1, -1).split('|').map((c) => c.trim()));
      continue;
    }
    flushTable();
    if (!tr) {
      flushList();
      continue;
    }
    if (/^---+$/.test(tr)) {
      flushList();
      out.push('<hr style="border:none;border-top:1px solid var(--line);margin:12px 0;">');
      continue;
    }
    const hm = tr.match(/^(#{1,4})\s+(.+)$/);
    if (hm) {
      flushList();
      const lvl = hm[1].length;
      const sz = lvl === 1 ? '17px' : lvl === 2 ? '15px' : '13.5px';
      out.push(`<h${lvl + 1} style="margin:14px 0 6px;font-size:${sz};color:var(--ink);">${inline(hm[2])}</h${lvl + 1}>`);
      continue;
    }
    if (tr.startsWith('>')) {
      flushList();
      out.push(`<blockquote style="margin:8px 0;padding:8px 12px;border-left:3px solid #2563eb;background:var(--panel2);border-radius:0 8px 8px 0;font-size:12.5px;">${inline(tr.slice(1).trim())}</blockquote>`);
      continue;
    }
    const lm = tr.match(/^[-*•]\s+(.+)$/);
    if (lm) {
      if (!inList) {
        out.push('<ul style="margin:6px 0 10px 18px;padding:0;line-height:1.65;">');
        inList = true;
      }
      out.push(`<li style="margin:3px 0;">${inline(lm[1])}</li>`);
      continue;
    }
    flushList();
    out.push(`<p style="margin:6px 0;line-height:1.68;">${inline(tr)}</p>`);
  }
  flushList();
  flushTable();
  return out.join('');
}

export function configureResearch(context) {
  ctx = context;
}

async function fetchCatalog(force = false) {
  if (catalog && !force) return catalog;
  loading = true;
  try {
    const r = await fetch(`/api/research?t=${Date.now()}${force ? '&force=1' : ''}`, { cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    catalog = await r.json();
    return catalog;
  } catch (e) {
    try {
      const r2 = await fetch('./data/research-library.json?t=' + Date.now(), { cache: 'no-store' });
      if (r2.ok) {
        catalog = await r2.json();
        return catalog;
      }
    } catch {}
    catalog = { items: [], updated_at: '' };
    return catalog;
  } finally {
    loading = false;
  }
}

const TEMPLATES = {
  DAILY_REPORT: {
    category: 'DAILY',
    sub_category: 'Daily',
    event_type: 'DAILY',
    house: 'FITD Desk',
    title: `${todayKst()} 글로벌 채권·FX 데일리 코멘터리`,
    stance: 'NEUTRAL',
    tags: 'Daily, Macro, UST, FX',
    summary: '전일 미국채·독일채 금리 동향, 주요 매크로 지표 및 FX 흐름 핵심 요약.',
    consensus: '',
    house_view: '',
    scenarios: { hawkish: '', base: '', dovish: '' },
    body_md: '## 1. 전일 시장 요약\n- **미국채 (UST 2Y / 10Y):** \n- **유럽·아시아 금리 (Bund / JGB / KTB):** \n- **FX & 원자재:** \n\n## 2. 오늘의 주요 일정 및 체크포인트\n- \n',
  },
  WEEKLY_REPORT: {
    category: 'WEEKLY',
    sub_category: 'Weekly',
    event_type: 'ETC',
    house: 'FITD Desk',
    title: `${todayKst()} 글로벌 채권·FX 위클리 리뷰 & 프리뷰`,
    stance: 'NEUTRAL',
    tags: 'Weekly, Macro, UST, FX',
    summary: '주간 글로벌 금리·FX 핵심 변동 요약 및 차주 주요 지표·입찰·중앙은행 일정 점검.',
    consensus: '',
    house_view: '',
    scenarios: { hawkish: '', base: '', dovish: '' },
    body_md: '## 1. 주간 시장 리뷰\n- **글로벌 금리:** \n- **FX & 크레딧:** \n\n## 2. 차주 핵심 이벤트 & 전략\n- \n',
  },
  FOMC_PREVIEW: {
    category: 'PREVIEW',
    sub_category: 'Preview',
    event_type: 'FOMC',
    house: 'FITD Desk',
    title: 'FOMC 프리뷰 — 점도표 · 기자회견 핵심 체크포인트',
    stance: 'NEUTRAL',
    tags: 'FOMC, 연준, 점도표, UST, USD',
    summary: '금리 결정(컨센서스), SEP/점도표 중간값 변화 여부, 기자회견의 고용·물가 밸런스 발언에 따른 2Y/10Y 및 달러 방향성 점검.',
    consensus: '기준금리 동결 / 25bp 인하 (시장 프라이싱 OO%)',
    house_view: '당사 뷰: 성명서·점도표 미세 매파/비둘기 리스크 점검',
    scenarios: {
      hawkish: '점도표 상향 / 인하 신중론 강조 → US2Y +8~12bp, 2s10s 베어플랫, DXY 강세',
      base: '컨센서스 부합 · 데이터 의존 강조 → 단기 변동성 후 기존 추세 복귀',
      dovish: '고용 둔화 우려 · 추가 완화 시사 → US2Y -10~15bp, 2s10s 불스티프, 달러 약세',
    },
    body_md: '## 1. 핵심 체크포인트\n- **성명서 문구 변화:** 인플레이션 진전 및 고용 리스크 균형 표현\n- **SEP / 점도표:** 2027년 말 중간값 및 장기 중립금리(r*) 상향 여부\n- **기자회견:** 관세·재정·노동시장 관련 Q&A 톤\n',
  },
  CPI_PREVIEW: {
    category: 'PREVIEW',
    sub_category: 'Preview',
    event_type: 'CPI',
    house: 'FITD Desk',
    title: '미국 CPI 프리뷰 — 근원 서비스·주거비 점검',
    stance: 'NEUTRAL',
    tags: 'CPI, 인플레이션, 미국채, USD',
    summary: '헤드라인 및 근원(Core) CPI MoM 컨센서스 대비 상·하방 서프라이즈 시나리오와 주거비(OER)·슈퍼코어 세부 항목 체크포인트.',
    consensus: 'Headline MoM +0.2% / Core MoM +0.3%',
    house_view: '당사 뷰: 중고차·항공료 반등 vs 주거비 완만 둔화',
    scenarios: {
      hawkish: 'Core MoM ≥ +0.4% → US2Y +10~15bp 급등, 강달러',
      base: 'Core MoM +0.25~0.34% 부합 → 슈퍼코어에 따라 제한적 등락',
      dovish: 'Core MoM ≤ +0.2% → US2Y -10~14bp 랠리, 커브 스티프닝',
    },
    body_md: '## 1. 세부 항목 체크\n- **주거비(Shelter / OER):** 전월 대비 둔화 지속 여부\n- **핵심 상품(Core Goods):** 중고차·의류 반등 폭\n- **슈퍼코어:** 임금 연동 항목 추이\n',
  },
  NFP_PREVIEW: {
    category: 'PREVIEW',
    sub_category: 'Preview',
    event_type: 'NFP',
    house: 'FITD Desk',
    title: '미국 고용보고서(NFP) 프리뷰 — 비농업고용 · 실업률 · 임금',
    stance: 'NEUTRAL',
    tags: 'NFP, 고용, 실업률, 미국채',
    summary: '비농업 신규고용, 실업률, 시간당 평균임금(AHE) 및 직전 2개월 수정치(Revisions) 점검.',
    consensus: 'NFP +180k / 실업률 4.2% / AHE MoM +0.3%',
    house_view: '당사 뷰: 민간고용 둔화 여부 및 실업률 상방 경계',
    scenarios: {
      hawkish: 'NFP ≥ +230k & 실업률 ≤ 4.1% → US2Y +12bp, 강달러',
      base: 'NFP +150k~210k & 실업률 4.2% → 임금(AHE) 및 수정치에 따라 방향 결정',
      dovish: 'NFP ≤ +120k 또는 실업률 ≥ 4.3% → US2Y -15bp 급락',
    },
    body_md: '## 1. 선행 지표 점검\n- ADP 민간고용 / ISM 고용지수 / 주간 신규실업수당 청구건수\n',
  },
  EVENT_REVIEW: {
    category: 'REVIEW',
    sub_category: 'Review',
    event_type: 'FOMC',
    house: 'FITD Desk',
    title: '이벤트 리뷰 — 발표 결과 · 시장 반응 · 포지션 복기',
    stance: 'NEUTRAL',
    tags: 'Review, 시장반응, 복기',
    summary: '발표 실제치 vs 컨센서스 비교, 발표 직후 2Y/10Y/달러/FX 반응 요약 및 향후 데스크 시사점.',
    consensus: '예상치 vs 실제치 요약 입력',
    house_view: '시장 반응 해석 & 데스크 포지션 점검 결과',
    scenarios: { hawkish: '', base: '', dovish: '' },
    body_md: '## 1. 발표 결과 (Actual vs Consensus)\n| 항목 | 컨센서스 | 실제 | 전월 | 비고 |\n| --- | --- | --- | --- | --- |\n| 주요 지표 1 | - | - | - | - |\n\n## 2. 시장 반응\n- **US 2Y / 10Y:** \n- **DXY / EUR / JPY:** \n',
  },
  OUTLOOK_NEW: {
    category: 'OUTLOOK',
    sub_category: 'Outlook',
    event_type: 'OUTLOOK',
    house: 'FITD Desk',
    title: '2027 Outlook — 신규 전망 리포트',
    stance: 'NEUTRAL',
    tags: '2027전망, Outlook, Macro',
    summary: '핵심 전망 요약 2~3줄을 입력하세요. HTML · PDF · PPTX 파일을 첨부하면 화면 내에서 바로 열람할 수 있습니다.',
    consensus: '',
    house_view: '',
    scenarios: { hawkish: '', base: '', dovish: '' },
    body_md: '',
  },
};

function openTeamResearchSyncDialog(onConnectedCallback = null) {
  const syncApi = window.fitdSharedSync;
  const st = syncApi ? syncApi.getStatus() : { isLocalServer: true, hasWriteKey: false };
  const d = $('#position-dialog');
  if (!d) return;

  const renderModal = (inviteInfo, errMsg) => {
    const curAuthor = getSavedAuthor() || st.deviceLabel || '';
    const resUrl = inviteInfo?.research_invite_url || inviteInfo?.invite_url || '';
    const syncCode = inviteInfo?.sync_code || '';

    if (st.isLocalServer) {
      d.innerHTML = `<div style="max-width:640px;width:92vw;">
        <div class="eyebrow">TEAM CLOUD RESEARCH UPLOAD</div>
        <h2 style="margin:2px 0 8px;">팀원 PC 리서치 공유 업로드 초대 링크</h2>
        <p class="muted" style="font-size:12.5px;line-height:1.58;margin:0 0 12px;">
          팀원들이 각자 PC에서 <code>https://heesung1987-maker.github.io/fitd-desk/index.html#research</code>에 접속해
          <b>데일리·IB 리포트·프리뷰·리뷰를 직접 업로드하고 실시간으로 공유</b>할 수 있습니다.<br>
          아래 <b>1-클릭 초대 링크</b>를 팀원에게 전달해 <b>최초 1회만 클릭</b>하게 하시면 해당 PC 브라우저에 업로드 권한이 자동 연결됩니다.
        </p>
        ${
          errMsg
            ? `<div class="form-error" style="margin-bottom:10px;">${esc(errMsg)}</div>`
            : resUrl
            ? `<div style="padding:12px 14px;border-radius:10px;background:rgba(13,148,136,0.08);border:1px solid rgba(13,148,136,0.34);margin-bottom:12px;">
                <div style="font-size:11.5px;font-weight:800;color:#0f766e;margin-bottom:6px;">팀원 전용 1-클릭 리서치 초대 링크 (최초 1회 클릭 후 자동 연결)</div>
                <textarea id="res-sync-url" rows="3" readonly style="width:100%;font-family:monospace;font-size:11.5px;background:var(--panel);border:1px solid var(--line);border-radius:6px;padding:8px;">${esc(resUrl)}</textarea>
                <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap;">
                  <button type="button" id="res-copy-url" class="btn primary" style="padding:6px 12px;font-size:12px;">초대 링크 복사</button>
                  <button type="button" id="res-copy-code" class="btn quiet" style="padding:6px 12px;font-size:12px;">동기화 코드만 복사</button>
                </div>
              </div>
              <div style="font-size:11.8px;color:var(--muted);line-height:1.6;padding:10px 12px;border-radius:8px;background:var(--panel2);border:1px solid var(--line);">
                <b>팀원 사용 방법:</b><br>
                1. 전달받은 초대 링크를 본인 PC 브라우저(Chrome/Edge)에서 <b>1번 클릭</b>합니다. (주소창 키는 즉시 안전하게 제거됨)<br>
                2. 이후부터는 일반 대시보드 주소(<code>.../fitd-desk/index.html#research</code>)로 들어가 <b>[+ 자료 업로드 / 작성]</b>으로 PDF·PPTX·MD·HTML을 바로 올릴 수 있습니다.<br>
                3. 업로드된 자료는 <b>0초 지연으로 전 팀원 PC에 즉시 표시</b>되며, 메인 데스크 PC가 켜져 있으면 PPTX/PDF 차트 자동 분석까지 백그라운드로 보강됩니다.
              </div>`
            : `<div class="muted" style="padding:14px;text-align:center;">초대 링크를 불러오는 중...</div>`
        }
        <div class="dialog-actions" style="margin-top:14px;">
          <button type="button" id="res-sync-close" class="btn primary">닫기</button>
        </div>
      </div>`;

      $('#res-sync-close').onclick = () => d.close();
      const copyUrlBtn = $('#res-copy-url');
      if (copyUrlBtn) {
        copyUrlBtn.onclick = async () => {
          try {
            await navigator.clipboard.writeText(resUrl);
            ctx.toast('팀원 리서치 초대 링크를 복사했습니다! 메신저로 팀원에게 전달해 주세요.');
          } catch {
            $('#res-sync-url').select();
            document.execCommand('copy');
            ctx.toast('초대 링크를 복사했습니다.');
          }
        };
      }
      const copyCodeBtn = $('#res-copy-code');
      if (copyCodeBtn) {
        copyCodeBtn.onclick = async () => {
          try {
            await navigator.clipboard.writeText(syncCode);
            ctx.toast('동기화 코드를 복사했습니다.');
          } catch {}
        };
      }
      return;
    }

    // Cloud browser (GitHub Pages on teammate PC)
    const connected = Boolean(st.hasWriteKey);
    const browserInvite = connected && syncApi ? syncApi.buildShareInviteFromBrowser() : null;
    d.innerHTML = `<form id="res-sync-connect-form" style="max-width:600px;width:92vw;">
      <div class="eyebrow">TEAM CLOUD RESEARCH UPLOAD</div>
      <h2 style="margin:2px 0 8px;">${connected ? '팀 공유 업로드 연결됨' : '팀 공유 리서치 업로드 연결'}</h2>
      ${
        connected
          ? `<div style="padding:11px 13px;border-radius:9px;background:rgba(13,148,136,0.09);border:1px solid rgba(13,148,136,0.34);font-size:12.5px;margin-bottom:12px;">
              <b style="color:#0f766e;">● 실시간 팀 공유 업로드 활성화됨</b> (${esc(st.owner)}/${esc(st.repo)} · <code>research</code>)<br>
              <span class="muted" style="font-size:11.5px;">지금 이 PC에서 업로드·수정·즐겨찾기하는 모든 데일리/리서치 자료가 전 팀원에게 즉시 공유됩니다.</span>
            </div>
            <label style="display:block;margin-bottom:10px;font-size:12px;">내 기본 작성자 / 팀원명 (업로드 시 자동 입력)
              <input id="res-sync-author" type="text" value="${esc(curAuthor)}" placeholder="예: 홍길동 / 금리팀">
            </label>
            ${
              browserInvite?.research_invite_url
                ? `<div style="margin-bottom:10px;padding:10px 12px;border-radius:8px;background:var(--panel2);border:1px solid var(--line);">
                    <div style="font-size:11px;font-weight:700;color:var(--muted);margin-bottom:5px;">다른 팀원에게 초대 링크 전달하기</div>
                    <button type="button" id="res-copy-peer-url" class="btn quiet" style="padding:5px 10px;font-size:11.5px;">팀원 초대 링크 복사</button>
                  </div>`
                : ''
            }`
          : `<p class="muted" style="font-size:12.5px;line-height:1.58;margin:0 0 12px;">
              메인 데스크에서 공유받은 <b>팀 초대 링크</b>(또는 동기화 코드 / GitHub 토큰)를 한 번만 입력하면,
              이후부터 이 PC에서 바로 데일리·IB 리포트·프리뷰·리뷰를 업로드해 전 팀원과 실시간 공유할 수 있습니다.
            </p>
            <label style="display:block;margin-bottom:10px;font-size:12px;">팀 초대 링크 또는 동기화 코드 *
              <textarea id="res-sync-key-input" rows="3" placeholder="https://heesung1987-maker.github.io/fitd-desk/index.html#research&sync_key=... 또는 동기화 코드 붙여넣기" required></textarea>
            </label>
            <label style="display:block;margin-bottom:10px;font-size:12px;">내 이름 / 작성자명 (선택)
              <input id="res-sync-author" type="text" value="${esc(curAuthor)}" placeholder="예: 홍길동 (업로드 시 작성자 칸에 자동 입력)">
            </label>`
      }
      <div id="res-sync-err" class="form-error" ${errMsg ? '' : 'hidden'} style="margin-bottom:8px;">${esc(errMsg || '')}</div>
      <div class="dialog-actions" style="margin-top:12px;justify-content:space-between;">
        <div>
          ${connected ? `<button type="button" id="res-sync-disconnect" class="btn quiet" style="color:#dc2626;">연결 해제</button>` : ''}
        </div>
        <div style="display:flex;gap:8px;">
          <button type="button" id="res-sync-close" class="btn">닫기</button>
          <button type="submit" id="res-sync-submit" class="btn primary">${connected ? '작성자명 저장' : '팀 공유 업로드 연결'}</button>
        </div>
      </div>
    </form>`;

    $('#res-sync-close').onclick = () => d.close();
    const discBtn = $('#res-sync-disconnect');
    if (discBtn) {
      discBtn.onclick = () => {
        if (!confirm('이 브라우저에서 팀 공유 업로드 연결을 해제할까요?')) return;
        syncApi.disconnect();
        d.close();
        ctx.toast('팀 공유 업로드 연결을 해제했습니다.');
        renderResearch($('#view'));
      };
    }
    const peerCopy = $('#res-copy-peer-url');
    if (peerCopy && browserInvite?.research_invite_url) {
      peerCopy.onclick = async () => {
        try {
          await navigator.clipboard.writeText(browserInvite.research_invite_url);
          ctx.toast('팀원 초대 링크를 복사했습니다.');
        } catch {}
      };
    }
    $('#res-sync-connect-form').onsubmit = async (e) => {
      e.preventDefault();
      const authorName = ($('#res-sync-author')?.value || '').trim();
      if (authorName) saveAuthor(authorName);
      if (connected) {
        d.close();
        ctx.toast('작성자명을 저장했습니다.');
        if (onConnectedCallback) onConnectedCallback();
        return;
      }
      const btn = $('#res-sync-submit');
      const er = $('#res-sync-err');
      btn.disabled = true;
      btn.textContent = '연결 확인 중...';
      er.hidden = true;
      try {
        const raw = $('#res-sync-key-input').value.trim();
        await syncApi.connectWithInput(raw, authorName || 'team-member');
        d.close();
        catalog = null;
        ctx.toast('팀 공유 리서치 업로드에 연결되었습니다! 이제 바로 자료를 올릴 수 있습니다.');
        await renderResearch($('#view'));
        if (onConnectedCallback) onConnectedCallback();
      } catch (err) {
        er.textContent = err.message || '연결 실패';
        er.hidden = false;
      } finally {
        btn.disabled = false;
        btn.textContent = '팀 공유 업로드 연결';
      }
    };
  };

  renderModal(null, '');
  d.showModal();

  if (st.isLocalServer) {
    fetch('/api/shared-sync-invite', { cache: 'no-store' })
      .then((r) => r.json())
      .then((j) => {
        if (j && j.ok) renderModal(j, '');
        else renderModal(null, j?.error || 'GitHub 클라우드 토큰이 설정되지 않았습니다.');
      })
      .catch((err) => renderModal(null, '초대 링크 조회 실패: ' + err.message));
  }
}

function openResearchModal(existingItem = null, presetKey = null) {
  const d = $('#position-dialog');
  if (!d) return;
  const isEdit = Boolean(existingItem);
  const preset = presetKey && TEMPLATES[presetKey] ? TEMPLATES[presetKey] : null;
  const defaultCat = activeCat !== 'ALL' ? activeCat : 'DAILY';
  const defaultSubMap = { DAILY: 'Daily', WEEKLY: 'Weekly', PREVIEW: 'Preview', REVIEW: 'Review', OUTLOOK: 'Outlook', NOTE: 'Note' };
  const savedAuth = getSavedAuthor();

  const init = existingItem || preset || {
    category: defaultCat,
    sub_category: defaultSubMap[defaultCat] || 'Daily',
    event_type: defaultCat === 'DAILY' ? 'DAILY' : (defaultCat === 'OUTLOOK' ? 'OUTLOOK' : 'ETC'),
    title: '',
    date: todayKst(),
    event_date: '',
    house: 'FITD Desk',
    author: savedAuth || 'FITD Desk',
    stance: 'NEUTRAL',
    tags: '',
    summary: '',
    consensus: '',
    house_view: '',
    scenarios: { hawkish: '', base: '', dovish: '' },
    body_md: '',
    pinned: false,
  };

  const syncSt = window.fitdSharedSync ? window.fitdSharedSync.getStatus() : { isLocalServer: true, hasWriteKey: false };
  const isCloudReadOnly = !syncSt.isLocalServer && !syncSt.hasWriteKey;

  let uploadedFile = null;
  let fileReadPromise = null;

  const tagsStr = Array.isArray(init.tags) ? init.tags.join(', ') : (init.tags || '');
  const sc = init.scenarios || { hawkish: '', base: '', dovish: '' };
  const showEventDetailsOpen = init.category === 'PREVIEW' || init.category === 'REVIEW' || Boolean(init.consensus || init.house_view || sc.hawkish || sc.base || sc.dovish);

  d.innerHTML = `<form id="res-upload-form" style="max-width:760px;width:93vw;">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap;">
      <div>
        <div class="eyebrow">FITD RESEARCH LIBRARY</div>
        <h2 style="margin:2px 0 6px;">${isEdit ? '리서치 자료 수정' : '리서치 / 데일리 자료 업로드'}</h2>
      </div>
      ${
        !isEdit
          ? `<div style="display:flex;gap:4px;flex-wrap:wrap;justify-content:flex-end;">
              <button type="button" class="btn quiet res-tpl-btn" data-tpl="DAILY_REPORT" style="padding:3px 8px;font-size:11px;">Daily 데일리</button>
              <button type="button" class="btn quiet res-tpl-btn" data-tpl="WEEKLY_REPORT" style="padding:3px 8px;font-size:11px;">Weekly 위클리</button>
              <button type="button" class="btn quiet res-tpl-btn" data-tpl="FOMC_PREVIEW" style="padding:3px 8px;font-size:11px;">FOMC 프리뷰</button>
              <button type="button" class="btn quiet res-tpl-btn" data-tpl="CPI_PREVIEW" style="padding:3px 8px;font-size:11px;">CPI 프리뷰</button>
              <button type="button" class="btn quiet res-tpl-btn" data-tpl="NFP_PREVIEW" style="padding:3px 8px;font-size:11px;">NFP 프리뷰</button>
              <button type="button" class="btn quiet res-tpl-btn" data-tpl="EVENT_REVIEW" style="padding:3px 8px;font-size:11px;">이벤트 리뷰</button>
              <button type="button" class="btn quiet res-tpl-btn" data-tpl="OUTLOOK_NEW" style="padding:3px 8px;font-size:11px;">전망</button>
            </div>`
          : ''
      }
    </div>

    ${
      isCloudReadOnly
        ? `<div style="padding:9px 12px;border-radius:9px;background:rgba(217,119,6,0.11);border:1px solid rgba(217,119,6,0.36);margin-bottom:10px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;font-size:12px;">
            <span style="color:#b45309;"><b>팀 공유 미연결 상태:</b> 지금 올리면 내 브라우저에만 임시 저장됩니다. <b>팀 초대 키</b>를 한 번 연결하면 팀원 전체에게 즉시 공유됩니다.</span>
            <button type="button" id="res-modal-connect" class="btn primary" style="padding:4px 10px;font-size:11.5px;margin:0;">팀 공유 연결</button>
          </div>`
        : `<div style="padding:7px 11px;border-radius:8px;background:rgba(13,148,136,0.08);border:1px solid rgba(13,148,136,0.30);margin-bottom:10px;font-size:11.8px;color:#0f766e;">
            <b>● ${syncSt.isLocalServer ? '메인 데스크 서버 연결됨' : '팀 공유 클라우드 업로드 연결됨'}</b> — 등록 즉시 전 팀원 PC의 대시보드에 실시간 반영됩니다. (최대 ${syncSt.isLocalServer ? '40' : '25'}MB · PDF/PPTX/MD/HTML/이미지)
          </div>`
    }

    <!-- FILE DROP ZONE -->
    <div id="res-dropzone" style="border:1.5px dashed var(--line);border-radius:10px;padding:12px 14px;background:var(--panel2);margin-bottom:12px;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;cursor:pointer;">
      <div style="font-size:12px;flex:1;min-width:220px;">
        <b id="res-file-label">${existingItem?.file_name ? `현재 첨부: ${esc(existingItem.file_name)} (새 파일 선택 시 교체)` : '파일을 드래그하거나 클릭하여 첨부 (PDF · PPTX · MD · HTML · 이미지)'}</b>
        <div id="res-file-sub" class="muted" style="font-size:11px;margin-top:2px;">파일을 올리면 제목이 자동 입력되며, MD/TXT는 본문으로 자동 변환됩니다.</div>
      </div>
      <button type="button" id="res-pick-btn" class="btn primary" style="padding:5px 11px;font-size:11.5px;margin:0;">파일 선택</button>
      <input id="res-file-input" type="file" accept=".pdf,.pptx,.ppt,.md,.markdown,.html,.htm,.txt,.png,.jpg,.jpeg,.webp,.docx,.xlsx" style="display:none;">
    </div>

    <div class="form-grid" style="grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:10px;">
      <label>구분 (탭)
        <select id="res-cat">
          <option value="DAILY" ${init.category === 'DAILY' ? 'selected' : ''}>Daily (데일리)</option>
          <option value="WEEKLY" ${init.category === 'WEEKLY' ? 'selected' : ''}>Weekly (위클리)</option>
          <option value="PREVIEW" ${init.category === 'PREVIEW' ? 'selected' : ''}>Preview (프리뷰)</option>
          <option value="REVIEW" ${init.category === 'REVIEW' ? 'selected' : ''}>Review (리뷰)</option>
          <option value="OUTLOOK" ${init.category === 'OUTLOOK' ? 'selected' : ''}>Outlook (전망)</option>
          <option value="NOTE" ${init.category === 'NOTE' ? 'selected' : ''}>Note (메모·스페셜)</option>
        </select>
      </label>
      <label>Category (배지)
        <select id="res-subcat">
          ${SUBCAT_OPTIONS.map((scOpt) => `<option value="${scOpt}" ${(init.sub_category || defaultSubMap[init.category] || 'Daily') === scOpt ? 'selected' : ''}>${scOpt}</option>`).join('')}
        </select>
      </label>
      <label>House (하우스·출처)
        <input id="res-house" type="text" list="res-house-list" value="${esc(init.house || init.author || 'FITD Desk')}" placeholder="예: Morgan Stanley, FITD Desk">
        <datalist id="res-house-list">
          ${HOUSE_SUGGESTIONS.map((h) => `<option value="${esc(h)}"></option>`).join('')}
        </datalist>
      </label>
      <label>Published (발행일)
        <input id="res-date" type="date" value="${esc(init.date || todayKst())}" required>
      </label>
      <label>업로더 / 작성자
        <input id="res-author" type="text" value="${esc(init.author || savedAuth || 'FITD Desk')}" placeholder="팀원명 또는 FITD Desk">
      </label>
    </div>

    <div style="margin-top:10px;display:grid;grid-template-columns:2.2fr 1fr;gap:10px;">
      <label>Title (리포트 제목) *
        <input id="res-title" type="text" value="${esc(init.title || '')}" placeholder="예: Global Macro Commentary / Dec 2026 FOMC Postmortem" required>
      </label>
      <label>태그 (쉼표 구분)
        <input id="res-tags" type="text" value="${esc(tagsStr)}" placeholder="예: UST, FOMC, Daily">
      </label>
    </div>

    <label style="display:block;margin-top:10px;">핵심 요약 (선택 · 상단 브리프 박스에 표시)
      <textarea id="res-summary" rows="2" placeholder="핵심 내용 1~2줄 요약 (비워두어도 됩니다)">${esc(init.summary || '')}</textarea>
    </label>

    <details ${showEventDetailsOpen ? 'open' : ''} style="margin-top:10px;border:1px solid var(--line);border-radius:9px;padding:8px 11px;background:var(--panel2);">
      <summary style="cursor:pointer;font-size:12px;font-weight:800;color:var(--ink);">이벤트 프리뷰 · 리뷰 상세 항목 (컨센서스 · 당사뷰 · 시나리오 · 스탠스)</summary>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:8px;margin-top:10px;">
        <label>이벤트 / 테마
          <select id="res-ev">
            ${['DAILY', 'FOMC', 'CPI', 'NFP', 'PCE', 'ECB', 'BOJ', 'BOK', 'GDP', 'OUTLOOK', 'ETC']
              .map((ev) => `<option value="${ev}" ${init.event_type === ev ? 'selected' : ''}>${ev}</option>`)
              .join('')}
          </select>
        </label>
        <label>스탠스 / 뷰 방향
          <select id="res-stance">
            <option value="NEUTRAL" ${init.stance === 'NEUTRAL' ? 'selected' : ''}>중립 · 균형</option>
            <option value="HAWKISH" ${init.stance === 'HAWKISH' ? 'selected' : ''}>매파 · 금리↑</option>
            <option value="DOVISH" ${init.stance === 'DOVISH' ? 'selected' : ''}>비둘기 · 금리↓</option>
            <option value="BULLISH" ${init.stance === 'BULLISH' ? 'selected' : ''}>채권 강세 (Bullish)</option>
            <option value="BEARISH" ${init.stance === 'BEARISH' ? 'selected' : ''}>채권 약세 (Bearish)</option>
          </select>
        </label>
        <label>이벤트 발표일 (선택)
          <input id="res-evdate" type="date" value="${esc(init.event_date || '')}">
        </label>
      </div>
      <div style="margin-top:8px;display:grid;grid-template-columns:1fr 1fr;gap:8px;">
        <label>시장 컨센서스 / 기준치
          <input id="res-cons" type="text" value="${esc(init.consensus || '')}" placeholder="예: Core CPI +0.3% MoM">
        </label>
        <label>당사 뷰 / 핵심 판단
          <input id="res-view" type="text" value="${esc(init.house_view || '')}" placeholder="예: 주거비 둔화 지연 → 소폭 상방">
        </label>
      </div>
      <div style="margin-top:8px;display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;">
        <label style="font-size:11.5px;color:#b91c1c;">매파 서프라이즈
          <textarea id="res-sc-hawk" rows="2">${esc(sc.hawkish || '')}</textarea>
        </label>
        <label style="font-size:11.5px;color:#1d4ed8;">컨센서스 부합 (Base)
          <textarea id="res-sc-base" rows="2">${esc(sc.base || '')}</textarea>
        </label>
        <label style="font-size:11.5px;color:#0f766e;">비둘기 서프라이즈
          <textarea id="res-sc-dove" rows="2">${esc(sc.dovish || '')}</textarea>
        </label>
      </div>
    </details>

    <label style="display:block;margin-top:10px;">본문 / Markdown 노트 (PDF·PPTX·HTML 파일만 올릴 경우 비워도 됩니다)
      <textarea id="res-body" rows="5" style="font-family:monospace;font-size:12px;" placeholder="## 핵심 내용&#10;- 불릿 포인트&#10;**강조 텍스트**">${esc(init.body_md || '')}</textarea>
    </label>

    <label style="display:inline-flex;align-items:center;gap:6px;margin-top:8px;font-size:12px;font-weight:700;cursor:pointer;">
      <input id="res-pin" type="checkbox" ${init.pinned ? 'checked' : ''}> ★ 중요 표시 (즐겨찾기)
    </label>

    <div id="res-form-err" class="form-error" hidden style="margin-top:8px;"></div>
    <div class="dialog-actions" style="margin-top:14px;">
      <button type="button" id="res-cancel" class="btn">취소</button>
      <button type="submit" id="res-submit" class="btn primary">${isEdit ? '수정 저장' : '리서치 등록 및 팀 공유'}</button>
    </div>
  </form>`;

  const modalConnBtn = $('#res-modal-connect');
  if (modalConnBtn) {
    modalConnBtn.onclick = () => {
      d.close();
      openTeamResearchSyncDialog(() => openResearchModal(existingItem, presetKey));
    };
  }

  // Sync default sub_category when main category changes
  $('#res-cat').onchange = () => {
    const c = $('#res-cat').value;
    const mapped = defaultSubMap[c];
    if (mapped) $('#res-subcat').value = mapped;
  };

  const handleFile = (file) => {
    if (!file) return;
    const er = $('#res-form-err');
    const maxMb = syncSt.isLocalServer ? 40 : 25;
    if (file.size > maxMb * 1024 * 1024) {
      er.textContent = `파일 크기가 제한(${maxMb}MB)을 초과합니다.`;
      er.hidden = false;
      return;
    }
    er.hidden = true;
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    const lbl = $('#res-file-label');
    const sub = $('#res-file-sub');
    const dzBox = $('#res-dropzone');
    lbl.textContent = `파일 읽는 중: ${file.name} (${fmtSize(file.size)})...`;
    sub.textContent = '잠시만 기다려 주세요...';
    uploadedFile = null;

    fileReadPromise = new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('파일을 읽지 못했습니다.'));
      reader.onload = () => {
        uploadedFile = {
          file_name: file.name,
          file_mime: file.type || '',
          file_b64: String(reader.result || ''),
          size: file.size,
        };
        dzBox.style.borderColor = '#0d9488';
        dzBox.style.background = 'rgba(13,148,136,0.08)';
        lbl.innerHTML = `<span style="color:#0f766e;">✓ 첨부 준비 완료: ${esc(file.name)} (${fmtSize(file.size)})</span>`;
        sub.textContent =
          ext === 'pptx' || ext === 'pdf'
            ? '등록 버튼을 누르면 팀 클라우드에 즉시 업로드되고 화면에서 바로 열람할 수 있습니다.'
            : '등록 버튼을 누르면 파일이 팀 클라우드에 즉시 공유됩니다.';
        if (!$('#res-title').value.trim()) {
          $('#res-title').value = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
        }
        if (['html', 'htm', 'md', 'markdown', 'txt'].includes(ext)) {
          const txtReader = new FileReader();
          txtReader.onload = () => {
            const text = String(txtReader.result || '');
            if (ext === 'html' || ext === 'htm') {
              const m = text.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
              if (m && m[1].trim() && !$('#res-title').value.trim()) $('#res-title').value = m[1].trim();
            } else if (!$('#res-body').value.trim()) {
              $('#res-body').value = text;
            }
          };
          txtReader.readAsText(file, 'utf-8');
        }
        resolve(uploadedFile);
      };
      reader.readAsDataURL(file);
    });
  };

  const dz = $('#res-dropzone');
  const fi = $('#res-file-input');
  $('#res-pick-btn').onclick = (e) => {
    e.stopPropagation();
    fi.click();
  };
  dz.onclick = () => fi.click();
  fi.onchange = () => handleFile(fi.files?.[0]);
  dz.ondragover = (e) => {
    e.preventDefault();
    dz.style.borderColor = '#2563eb';
  };
  dz.ondragleave = () => {
    dz.style.borderColor = uploadedFile ? '#0d9488' : 'var(--line)';
  };
  dz.ondrop = (e) => {
    e.preventDefault();
    dz.style.borderColor = 'var(--line)';
    handleFile(e.dataTransfer?.files?.[0]);
  };

  d.querySelectorAll('.res-tpl-btn').forEach((btn) => {
    btn.onclick = () => {
      const t = TEMPLATES[btn.dataset.tpl];
      if (!t) return;
      $('#res-cat').value = t.category;
      $('#res-subcat').value = t.sub_category || defaultSubMap[t.category] || 'Daily';
      $('#res-ev').value = t.event_type;
      $('#res-stance').value = t.stance;
      if (t.house) $('#res-house').value = t.house;
      $('#res-title').value = t.title;
      $('#res-tags').value = t.tags;
      $('#res-summary').value = t.summary;
      $('#res-cons').value = t.consensus;
      $('#res-view').value = t.house_view;
      $('#res-sc-hawk').value = t.scenarios.hawkish;
      $('#res-sc-base').value = t.scenarios.base;
      $('#res-sc-dove').value = t.scenarios.dovish;
      $('#res-body').value = t.body_md;
    };
  });

  $('#res-cancel').onclick = () => d.close();

  $('#res-upload-form').onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('#res-submit');
    const er = $('#res-form-err');
    const origTxt = btn.textContent;
    btn.disabled = true;
    er.hidden = true;
    try {
      if (fileReadPromise) {
        btn.textContent = '파일 로딩 대기 중...';
        await fileReadPromise;
      }
      const authorVal = $('#res-author').value.trim() || 'FITD Desk';
      saveAuthor(authorVal);
      btn.textContent = uploadedFile
        ? (syncSt.isLocalServer && /\.(pptx|pdf)$/i.test(uploadedFile.file_name || '')
          ? '업로드 및 핵심내용·차트 자동 분석 중...'
          : '파일 팀 클라우드 업로드 중...')
        : '팀 클라우드에 저장 중...';
      const payload = {
        action: isEdit ? 'update' : 'create',
        id: existingItem?.id,
        category: $('#res-cat').value,
        sub_category: $('#res-subcat').value,
        event_type: $('#res-ev').value,
        stance: $('#res-stance').value,
        date: $('#res-date').value,
        event_date: $('#res-evdate').value,
        house: $('#res-house').value.trim() || authorVal,
        author: authorVal,
        title: $('#res-title').value.trim(),
        tags: $('#res-tags').value,
        summary: $('#res-summary').value.trim(),
        consensus: $('#res-cons').value.trim(),
        house_view: $('#res-view').value.trim(),
        scenarios: {
          hawkish: $('#res-sc-hawk').value.trim(),
          base: $('#res-sc-base').value.trim(),
          dovish: $('#res-sc-dove').value.trim(),
        },
        body_md: $('#res-body').value,
        pinned: $('#res-pin').checked,
      };
      if (uploadedFile) {
        payload.file_name = uploadedFile.file_name;
        payload.file_mime = uploadedFile.file_mime;
        payload.file_b64 = uploadedFile.file_b64;
      }
      const res = await ctx.api('/api/research', payload);
      d.close();
      if (res?.item?.id) selectedId = res.item.id;
      catalog = null;
      const an = res?.item?.analysis;
      const anMsg = an && !an.error
        ? ` (자동 분석 완료: ${an.analyzed_pages || 0}p · 차트 ${an.chart_count || 0}건)`
        : res?.shared_cloud
        ? ' (전 팀원 대시보드에 즉시 공유 완료!)'
        : res?.local_only
        ? ' (내 브라우저 임시 저장 — 팀 공유 연결 시 전체 공유)'
        : '';
      ctx.toast((isEdit ? '리서치 자료를 수정했습니다.' : '리서치 자료를 등록했습니다.') + anMsg);
      await renderResearch($('#view'), true);
    } catch (err) {
      er.textContent = err.message || '저장 실패';
      er.hidden = false;
    } finally {
      btn.disabled = false;
      btn.textContent = origTxt;
    }
  };

  d.showModal();
}

function openChartLightbox(url, caption) {
  const d = $('#position-dialog');
  if (!d) return;
  d.innerHTML = `<div style="max-width:960px;width:92vw;">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px;">
      <b style="font-size:14px;">${esc(caption || '차트 확대 보기')}</b>
      <div style="display:flex;gap:6px;">
        <a href="${esc(url)}" target="_blank" rel="noopener" class="btn quiet" style="padding:4px 10px;font-size:11.5px;text-decoration:none;">새 창 열기 ↗</a>
        <button type="button" id="res-lb-close" class="btn primary" style="padding:4px 12px;font-size:11.5px;">닫기</button>
      </div>
    </div>
    <div style="background:#fff;border:1px solid var(--line);border-radius:10px;padding:10px;text-align:center;">
      <img src="${esc(url)}" alt="${esc(caption || '')}" style="max-width:100%;max-height:78vh;object-fit:contain;border-radius:6px;">
    </div>
  </div>`;
  $('#res-lb-close').onclick = () => d.close();
  d.showModal();
}

function renderAutoAnalysisView(item) {
  const an = item?.analysis;
  if (!an) return '';
  if (an.error) {
    return `<div style="padding:10px 14px;border-radius:9px;background:rgba(220,38,38,0.08);border:1px solid rgba(220,38,38,0.28);font-size:12px;color:#b91c1c;">
      <b>자동 분석 오류:</b> ${esc(an.error)}
    </div>`;
  }
  const unit = an.source_type === 'pptx' ? '슬라이드' : '페이지';
  const takeaways = Array.isArray(an.key_takeaways) ? an.key_takeaways : [];
  const charts = Array.isArray(an.charts) ? an.charts : [];
  const sections = Array.isArray(an.sections) ? an.sections : [];

  const takeawaysHtml = takeaways.length
    ? `<div style="padding:12px 14px;border-radius:10px;background:rgba(13,148,136,0.07);border:1px solid rgba(13,148,136,0.28);">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:7px;flex-wrap:wrap;">
          <span style="font-size:11.5px;font-weight:900;color:#0f766e;">✦ 자동 추출 핵심 내용 (KEY TAKEAWAYS)</span>
          <span class="muted" style="font-size:11px;">${an.analyzed_pages || 0}/${an.total_pages || 0} ${unit} · 차트 ${an.chart_count || 0}건 · 표 ${an.table_count || 0}건</span>
        </div>
        <ol style="margin:0;padding-left:18px;font-size:12.5px;line-height:1.62;color:var(--ink);">
          ${takeaways.map((t) => `<li style="margin:3px 0;">${esc(t)}</li>`).join('')}
        </ol>
      </div>`
    : '';

  const chartsGalleryHtml = charts.length
    ? `<div style="border:1px solid var(--line);border-radius:10px;padding:12px 14px;background:var(--panel2);">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:9px;">
          <b style="font-size:12.5px;color:var(--ink);">추출된 핵심 차트 · 비주얼 (${charts.length}건 · 클릭하여 확대)</b>
          <span class="muted" style="font-size:11px;">${an.source_type === 'pptx' ? '네이티브 PPT 차트 + 삽입 차트' : 'PDF 차트 이미지 + 시각화 페이지'}</span>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(290px,1fr));gap:10px;">
          ${charts
            .map(
              (c) => `<div class="res-chart-zoom" data-url="${esc(c.url)}" data-cap="${esc(`${unit} ${c.slide} · ${c.title || ''}`)}"
                style="cursor:pointer;border:1px solid var(--line);border-radius:9px;overflow:hidden;background:#fff;">
                <div style="padding:5px 9px;background:var(--panel);border-bottom:1px solid var(--line);display:flex;justify-content:space-between;align-items:center;gap:6px;font-size:11px;">
                  <b style="color:var(--ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(c.title || `${unit} ${c.slide}`)}</b>
                  <span class="muted" style="white-space:nowrap;">${unit} ${c.slide}</span>
                </div>
                <div style="padding:6px;text-align:center;background:#fff;">
                  <img src="${esc(c.url)}" alt="${esc(c.title || '')}" loading="lazy" style="max-width:100%;max-height:260px;object-fit:contain;display:block;margin:0 auto;">
                </div>
              </div>`
            )
            .join('')}
        </div>
      </div>`
    : '';

  const sectionsHtml = sections.length
    ? `<div style="display:flex;flex-direction:column;gap:10px;">
        <div style="font-size:12px;font-weight:800;color:var(--muted);">${unit}별 상세 내용 · 표 (${sections.length}${unit})</div>
        ${sections
          .map((sec) => {
            const hasContent = (sec.bullets && sec.bullets.length) || (sec.tables && sec.tables.length) || (sec.charts && sec.charts.length);
            if (!hasContent && !sec.title) return '';
            const tblHtml = (sec.tables || [])
              .map(
                (tbl) => `<div class="table-scroll" style="margin-top:8px;">
                  <table class="wide-table" style="font-size:11.5px;">
                    <thead><tr>${tbl[0].map((c) => `<th style="white-space:normal;">${esc(c)}</th>`).join('')}</tr></thead>
                    <tbody>${tbl
                      .slice(1)
                      .map((r) => `<tr>${r.map((c) => `<td style="white-space:normal;">${esc(c)}</td>`).join('')}</tr>`)
                      .join('')}</tbody>
                  </table>
                </div>`
              )
              .join('');
            const inlineChartsHtml = (sec.charts || []).length
              ? `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:8px;margin-top:8px;">
                  ${sec.charts
                    .map(
                      (c) => `<div class="res-chart-zoom" data-url="${esc(c.url)}" data-cap="${esc(`${unit} ${sec.index} · ${c.title || sec.title}`)}"
                        style="cursor:pointer;border:1px solid var(--line);border-radius:8px;padding:5px;background:#fff;text-align:center;">
                        <img src="${esc(c.url)}" alt="${esc(c.title || '')}" loading="lazy" style="max-width:100%;max-height:210px;object-fit:contain;display:block;margin:0 auto;">
                      </div>`
                    )
                    .join('')}
                </div>`
              : '';
            return `<div style="border:1px solid var(--line);border-radius:10px;padding:11px 14px;background:var(--panel);">
              <div style="display:flex;align-items:center;gap:7px;margin-bottom:6px;">
                ${badge(`${unit === '슬라이드' ? 'S' : 'P'}${sec.index}`, { bg: 'rgba(37,99,235,0.11)', fg: '#2563eb', bd: 'rgba(37,99,235,0.28)' })}
                <b style="font-size:13.2px;color:var(--ink);">${esc(sec.title)}</b>
              </div>
              ${
                sec.bullets && sec.bullets.length
                  ? `<ul style="margin:0;padding-left:18px;font-size:12.2px;line-height:1.58;color:var(--ink);">
                      ${sec.bullets.map((b) => `<li style="margin:2px 0;">${esc(b)}</li>`).join('')}
                    </ul>`
                  : ''
              }
              ${tblHtml}
              ${inlineChartsHtml}
              ${sec.notes ? `<div class="muted" style="font-size:11px;margin-top:6px;padding-top:5px;border-top:1px dashed var(--line);"><b>발표 노트:</b> ${esc(sec.notes)}</div>` : ''}
            </div>`;
          })
          .join('')}
      </div>`
    : '';

  return `<div style="display:flex;flex-direction:column;gap:12px;">
    ${takeawaysHtml}
    ${chartsGalleryHtml}
    ${sectionsHtml}
  </div>`;
}

function loadPdfJs() {
  if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
  if (pdfJsLoadPromise) return pdfJsLoadPromise;
  pdfJsLoadPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = './vendor/pdf.min.js';
    s.onload = () => {
      if (window.pdfjsLib) {
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = './vendor/pdf.worker.min.js';
        resolve(window.pdfjsLib);
      } else {
        reject(new Error('PDF.js 로드 실패'));
      }
    };
    s.onerror = () => reject(new Error('PDF.js 스크립트 로드 실패'));
    document.head.appendChild(s);
  });
  return pdfJsLoadPromise;
}

async function loadPdfBytesOnce(url) {
  if (pdfBytesCache.has(url)) return pdfBytesCache.get(url);
  let bytes;
  if (url.startsWith('data:')) {
    const commaIdx = url.indexOf(',');
    const b64 = commaIdx !== -1 ? url.slice(commaIdx + 1) : '';
    const bin = atob(b64.replace(/\s+/g, ''));
    bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  } else {
    const resp = await fetch(url, { cache: 'force-cache' });
    if (!resp.ok) throw new Error('HTTP ' + resp.status);
    bytes = new Uint8Array(await resp.arrayBuffer());
  }
  pdfBytesCache.set(url, bytes);
  return bytes;
}

function hydrateRemoteInlineFrames(container) {
  // 1) Render PDFs via self-hosted PDF.js <canvas> — NEVER creates blob:...pdf iframe so corporate DLP/RBI never triggers download popups!
  container.querySelectorAll('[data-pdf-canvas-url]').forEach(async (holder) => {
    const url = holder.dataset.pdfCanvasUrl;
    if (!url) return;
    const renderToken = String(Date.now()) + '_' + Math.random();
    holder.dataset.renderToken = renderToken;

    try {
      const [pdfjsLib, rawBytes] = await Promise.all([loadPdfJs(), loadPdfBytesOnce(url)]);
      if (holder.dataset.renderToken !== renderToken) return;
      const pdfDoc = await pdfjsLib.getDocument({ data: rawBytes.slice(0) }).promise;
      if (holder.dataset.renderToken !== renderToken) return;

      const totalPages = pdfDoc.numPages;
      const pageCountEl = container.querySelector('#res-pdf-page-info');
      if (pageCountEl) pageCountEl.textContent = `총 ${totalPages}페이지 · ${Math.round(pdfScale * 100)}%`;

      holder.innerHTML = '';
      const pagesWrap = document.createElement('div');
      pagesWrap.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:12px;padding:14px;';
      holder.appendChild(pagesWrap);

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const BATCH = 12;
      let renderedUpTo = 0;

      const renderNextBatch = async () => {
        const start = renderedUpTo + 1;
        const end = Math.min(totalPages, renderedUpTo + BATCH);
        const moreBtnOld = holder.querySelector('#res-pdf-more-btn');
        if (moreBtnOld) moreBtnOld.remove();

        for (let p = start; p <= end; p++) {
          if (holder.dataset.renderToken !== renderToken) return;
          const page = await pdfDoc.getPage(p);
          const viewport = page.getViewport({ scale: pdfScale });
          const card = document.createElement('div');
          card.style.cssText = 'background:#fff;border-radius:6px;box-shadow:0 2px 10px rgba(0,0,0,0.12);overflow:hidden;max-width:100%;';
          const canvas = document.createElement('canvas');
          canvas.width = Math.floor(viewport.width * dpr);
          canvas.height = Math.floor(viewport.height * dpr);
          canvas.style.cssText = `display:block;width:${Math.floor(viewport.width)}px;max-width:100%;height:auto;`;
          const cctx = canvas.getContext('2d');
          cctx.scale(dpr, dpr);
          await page.render({ canvasContext: cctx, viewport }).promise;
          const cap = document.createElement('div');
          cap.style.cssText = 'text-align:right;font-size:10.5px;color:#64748b;padding:3px 10px;background:#f8fafc;border-top:1px solid #e2e8f0;font-family:monospace;';
          cap.textContent = `${p} / ${totalPages}`;
          card.appendChild(canvas);
          card.appendChild(cap);
          pagesWrap.appendChild(card);
        }
        renderedUpTo = end;
        if (renderedUpTo < totalPages) {
          const btn = document.createElement('button');
          btn.id = 'res-pdf-more-btn';
          btn.type = 'button';
          btn.className = 'btn primary';
          btn.style.cssText = 'margin:6px auto 14px;display:block;padding:7px 16px;font-size:12px;';
          btn.textContent = `다음 페이지 더 보기 (${renderedUpTo + 1} ~ ${Math.min(totalPages, renderedUpTo + BATCH)} / 총 ${totalPages}p)`;
          btn.onclick = renderNextBatch;
          holder.appendChild(btn);
        }
      };

      await renderNextBatch();
    } catch (e) {
      if (holder.dataset.renderToken !== renderToken) return;
      const msg = String(e?.message || e || '');
      const isDrm = /invalid pdf|password|encrypt|safer/i.test(msg);
      holder.innerHTML = `<div style="padding:26px 18px;text-align:center;font-size:12.5px;color:var(--muted);line-height:1.6;">
        ${isDrm ? '<b>사내 보안(DRM) 암호화 PDF 또는 보호된 문서입니다.</b><br>브라우저 직접 렌더링이 제한되므로 상단 <b>다운로드</b> 버튼으로 로컬 뷰어에서 열어주세요.' : `PDF 미리보기를 표시하지 못했습니다 (${esc(msg)}). 상단 <b>다운로드</b> 버튼으로 열어주세요.`}
      </div>`;
    }
  });

  // 2) Render remote HTML via iframe srcdoc (zero blob: download trigger)
  container.querySelectorAll('[data-remote-html]').forEach(async (holder) => {
    const rawUrl = holder.dataset.remoteHtml;
    const height = holder.dataset.frameHeight || '740px';
    const title = holder.dataset.frameTitle || 'HTML Report';
    if (!rawUrl) return;
    try {
      let htmlTxt = htmlTextCache.get(rawUrl);
      if (htmlTxt === undefined) {
        const resp = await fetch(rawUrl, { cache: 'force-cache' });
        if (!resp.ok) throw new Error('HTTP ' + resp.status);
        htmlTxt = await resp.text();
        htmlTextCache.set(rawUrl, htmlTxt);
      }
      const ifr = document.createElement('iframe');
      ifr.title = title;
      ifr.style.cssText = `width:100%;height:${height};border:0;display:block;background:#fff;`;
      ifr.srcdoc = htmlTxt;
      holder.innerHTML = '';
      holder.appendChild(ifr);
    } catch (e) {
      holder.innerHTML = `<div style="padding:20px;text-align:center;font-size:12.5px;color:var(--muted);">
        HTML 리포트를 불러오지 못했습니다 (${esc(e.message)}).
      </div>`;
    }
  });
}

async function triggerBlobDownload(url, fileName) {
  try {
    const resp = await fetch(url, { cache: 'no-store' });
    if (!resp.ok) throw new Error('HTTP ' + resp.status);
    const blob = await resp.blob();
    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objUrl;
    a.download = fileName || 'document';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(objUrl), 4000);
  } catch {
    window.open(url, '_blank', 'noopener');
  }
}

function renderReader(item) {
  if (!item) {
    return `<div style="padding:36px 20px;text-align:center;color:var(--muted);">
      <div style="font-size:14px;font-weight:700;margin-bottom:6px;">위 리스트에서 리서치 자료를 클릭하세요</div>
      <div style="font-size:12px;">데일리, 2027 연간전망, 프리뷰·리뷰 문서와 첨부 파일(PDF/HTML/MD/PPTX)을 이 화면에서 바로 열람합니다.</div>
    </div>`;
  }
  const cm = CAT_META[item.category] || CAT_META.NOTE;
  const subLabel = item.sub_category || cm.label;
  const subStyle = SUBCAT_STYLE[subLabel] || cm;
  const em = EVENT_META[item.event_type] || EVENT_META.ETC;
  const sm = STANCE_META[item.stance] || STANCE_META.NEUTRAL;
  const sc = item.scenarios || {};
  const hasScenarios = Boolean(sc.hawkish || sc.base || sc.dovish);
  const ftype = String(item.file_type || 'note').toLowerCase();
  const isDailyPdf = (item.category === 'DAILY' || item.category === 'WEEKLY') && ftype === 'pdf';
  const showSummary = Boolean(item.summary) && !(isDailyPdf && item.analysis && item.summary === item.analysis.auto_summary);
  const hasExecBox = Boolean(showSummary || item.consensus || item.house_view || hasScenarios);
  const furl = getEffectiveFileUrl(item);
  const isRemoteRaw = /^https:\/\/raw\.githubusercontent\.com\//i.test(furl);
  const isLocal = window.fitdSharedSync ? window.fitdSharedSync.isLocalServer : true;

  let fileViewerHtml = '';
  if (furl) {
    if (ftype === 'html') {
      fileViewerHtml = `<div style="border:1px solid var(--line);border-radius:10px;overflow:hidden;background:#fff;">
        <div style="padding:7px 12px;background:var(--panel2);border-bottom:1px solid var(--line);display:flex;justify-content:space-between;align-items:center;font-size:11.5px;">
          <span><b>HTML 리포트 뷰어</b> · <code>${esc(item.file_name || furl)}</code></span>
          <div style="display:flex;gap:6px;">
            <a href="${esc(furl)}" target="_blank" rel="noopener" class="btn quiet" style="padding:3px 9px;font-size:11px;text-decoration:none;">새 탭 전체화면 ↗</a>
          </div>
        </div>
        ${
          isRemoteRaw
            ? `<div data-remote-html="${esc(furl)}" data-frame-height="${tableCollapsed ? '840px' : '740px'}" data-frame-title="${esc(item.title)}" style="padding:28px;text-align:center;color:var(--muted);font-size:12px;">HTML 리포트를 불러오는 중...</div>`
            : `<iframe src="${esc(furl)}" title="${esc(item.title)}" style="width:100%;height:${tableCollapsed ? '840px' : '740px'};border:0;display:block;background:#fff;"></iframe>`
        }
      </div>`;
    } else if (ftype === 'pdf') {
      fileViewerHtml = `<div style="border:1px solid var(--line);border-radius:10px;overflow:hidden;background:var(--panel2);">
        <div style="padding:7px 12px;border-bottom:1px solid var(--line);display:flex;justify-content:space-between;align-items:center;font-size:11.5px;flex-wrap:wrap;gap:6px;">
          <span><b>PDF 인라인 뷰어</b> · <code>${esc(item.file_name)}</code> ${fmtSize(item.file_size)} <span id="res-pdf-page-info" class="muted" style="margin-left:6px;"></span></span>
          <div style="display:flex;gap:5px;align-items:center;">
            <button type="button" class="btn quiet res-pdf-zoom" data-delta="-0.2" style="padding:2px 8px;font-size:12px;" title="축소">−</button>
            <button type="button" class="btn quiet res-pdf-zoom" data-delta="0.2" style="padding:2px 8px;font-size:12px;" title="확대">+</button>
            <button type="button" class="btn quiet res-dl-btn" data-url="${esc(furl)}" data-fname="${esc(item.file_name || 'report.pdf')}" style="padding:3px 9px;font-size:11px;">↓ 파일 다운로드</button>
          </div>
        </div>
        <div data-pdf-canvas-url="${esc(furl)}" style="max-height:${tableCollapsed ? '880px' : '780px'};overflow:auto;background:rgba(15,23,42,0.06);min-height:220px;">
          <div style="padding:32px;text-align:center;color:var(--muted);font-size:12px;">PDF 페이지를 화면에 그리는 중...</div>
        </div>
      </div>`;
    } else if (ftype === 'image') {
      fileViewerHtml = `<div style="border:1px solid var(--line);border-radius:10px;padding:12px;background:var(--panel2);text-align:center;">
        <img src="${esc(furl)}" alt="${esc(item.title)}" style="max-width:100%;max-height:680px;border-radius:8px;box-shadow:0 2px 10px rgba(0,0,0,0.08);">
        <div style="margin-top:8px;"><a href="${esc(furl)}" target="_blank" rel="noopener" class="btn quiet" style="padding:4px 10px;font-size:11.5px;text-decoration:none;">원본 이미지 열기 ↗</a></div>
      </div>`;
    } else if (ftype !== 'md' && ftype !== 'txt') {
      fileViewerHtml = `<div style="border:1px solid var(--line);border-radius:10px;padding:14px 16px;background:var(--panel2);display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
        <div>
          <div style="font-size:13px;font-weight:800;">첨부 파일: ${esc(item.file_name)}</div>
          <div class="muted" style="font-size:11.5px;">형식 ${esc(ftype.toUpperCase())}${item.file_size ? ` · ${fmtSize(item.file_size)}` : ''}</div>
        </div>
        <button type="button" class="btn primary res-dl-btn" data-url="${esc(furl)}" data-fname="${esc(item.file_name || 'attachment')}" style="padding:6px 12px;font-size:12px;">파일 다운로드</button>
      </div>`;
    }
  }

  const mdHtml = item.body_md ? renderMarkdown(item.body_md) : '';

  return `<div style="padding:16px 18px;display:flex;flex-direction:column;gap:12px;">
    <!-- HEADER -->
    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;border-bottom:1px solid var(--line);padding-bottom:12px;">
      <div style="flex:1;min-width:260px;">
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:6px;">
          ${item.no ? `<span style="font-family:monospace;font-size:12px;font-weight:800;color:#3b82f6;">#${item.no}</span>` : ''}
          ${badge(subLabel, subStyle)}
          ${subLabel.toLowerCase() !== cm.label.toLowerCase() ? badge(cm.label, cm) : ''}
          ${item.event_type && !['ETC', 'DAILY', 'OUTLOOK'].includes(item.event_type) ? badge(item.event_type, em) : ''}
          ${item.stance && item.stance !== 'NEUTRAL' ? badge(sm.label, sm) : ''}
          ${item.pinned ? badge('★ 중요', { bg: 'rgba(245,158,11,0.14)', fg: '#d97706', bd: 'rgba(245,158,11,0.40)' }) : ''}
        </div>
        <h2 style="margin:0 0 6px;font-size:18px;line-height:1.35;">${esc(item.title)}</h2>
        <div class="muted" style="font-size:11.8px;display:flex;gap:12px;flex-wrap:wrap;">
          <span>House <b>${esc(item.house || item.author || 'FITD Desk')}</b></span>
          <span>Published <b style="font-family:monospace;">${esc(item.date || '—')}</b></span>
          <span>Received <b style="font-family:monospace;">${esc(formatReceived(item))}</b></span>
          ${item.author && item.author !== item.house ? `<span>업로더 <b>${esc(item.author)}</b></span>` : ''}
          ${(item.tags || []).length ? `<span>${item.tags.map((t) => `#${esc(t)}`).join(' ')}</span>` : ''}
        </div>
      </div>
      <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;">
        ${furl ? `<button type="button" class="btn quiet res-dl-btn" data-url="${esc(furl)}" data-fname="${esc(item.file_name || 'document')}" style="padding:4px 9px;font-size:11.5px;">↓ 다운로드</button>` : ''}
        ${!isDailyPdf && (ftype === 'pptx' || ftype === 'pdf') && !item._browser_local ? `<button type="button" class="btn quiet" id="res-analyze-btn" data-id="${esc(item.id)}" style="padding:4px 9px;font-size:11.5px;border-color:rgba(13,148,136,0.45);color:#0f766e;">${item.analysis ? '자동 재분석' : '핵심·차트 자동분석'}</button>` : ''}
        <button type="button" class="btn quiet" id="res-pin-btn" data-id="${esc(item.id)}" style="padding:4px 9px;font-size:11.5px;">${item.pinned ? '★ 즐겨찾기 해제' : '☆ 즐겨찾기'}</button>
        <button type="button" class="btn quiet" id="res-edit-btn" data-id="${esc(item.id)}" style="padding:4px 9px;font-size:11.5px;">수정</button>
        ${!item.builtin ? `<button type="button" class="btn quiet" id="res-del-btn" data-id="${esc(item.id)}" style="padding:4px 9px;font-size:11.5px;color:#dc2626;">삭제</button>` : ''}
      </div>
    </div>

    <!-- EXECUTIVE BRIEF BOX -->
    ${
      hasExecBox
        ? `<div style="display:flex;flex-direction:column;gap:10px;">
            ${
              showSummary
                ? `<div style="padding:11px 14px;border-radius:10px;background:var(--panel2);border-left:4px solid ${subStyle.fg};font-size:13px;line-height:1.6;">
                    <div style="font-size:11px;font-weight:800;color:${subStyle.fg};margin-bottom:3px;">EXECUTIVE SUMMARY</div>
                    ${esc(item.summary)}
                  </div>`
                : ''
            }
            ${
              item.consensus || item.house_view
                ? `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;">
                    <div style="padding:10px 12px;border-radius:9px;background:var(--panel2);border:1px solid var(--line);">
                      <div style="font-size:10.5px;font-weight:800;color:var(--muted);margin-bottom:3px;">시장 컨센서스 / 기준치</div>
                      <div style="font-size:13px;font-weight:800;color:var(--ink);">${esc(item.consensus || '—')}</div>
                    </div>
                    <div style="padding:10px 12px;border-radius:9px;background:rgba(37,99,235,0.07);border:1px solid rgba(37,99,235,0.28);">
                      <div style="font-size:10.5px;font-weight:800;color:#2563eb;margin-bottom:3px;">당사 뷰 / 핵심 판단</div>
                      <div style="font-size:13px;font-weight:800;color:var(--ink);">${esc(item.house_view || '—')}</div>
                    </div>
                  </div>`
                : ''
            }
            ${
              hasScenarios
                ? `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:8px;">
                    <div style="padding:10px 12px;border-radius:9px;background:rgba(220,38,38,0.06);border:1px solid rgba(220,38,38,0.28);">
                      <div style="font-size:11px;font-weight:900;color:#dc2626;margin-bottom:4px;">▲ 매파 서프라이즈 (Hawkish)</div>
                      <div style="font-size:12px;line-height:1.5;color:var(--ink);">${esc(sc.hawkish || '—')}</div>
                    </div>
                    <div style="padding:10px 12px;border-radius:9px;background:rgba(37,99,235,0.06);border:1px solid rgba(37,99,235,0.28);">
                      <div style="font-size:11px;font-weight:900;color:#2563eb;margin-bottom:4px;">● 컨센서스 부합 (Base)</div>
                      <div style="font-size:12px;line-height:1.5;color:var(--ink);">${esc(sc.base || '—')}</div>
                    </div>
                    <div style="padding:10px 12px;border-radius:9px;background:rgba(13,148,136,0.07);border:1px solid rgba(13,148,136,0.30);">
                      <div style="font-size:11px;font-weight:900;color:#0d9488;margin-bottom:4px;">▼ 비둘기 서프라이즈 (Dovish)</div>
                      <div style="font-size:12px;line-height:1.5;color:var(--ink);">${esc(sc.dovish || '—')}</div>
                    </div>
                  </div>`
                : ''
            }
          </div>`
        : ''
    }

    <!-- AUTO-EXTRACTED PPTX / PDF ANALYSIS (disabled for Daily PDF so PDF displays directly) -->
    ${isDailyPdf ? '' : renderAutoAnalysisView(item)}

    <!-- MARKDOWN BODY -->
    ${
      mdHtml
        ? `<div style="padding:14px 18px;border-radius:10px;border:1px solid var(--line);background:var(--panel);font-size:13.2px;">
            ${mdHtml}
          </div>`
        : ''
    }

    <!-- ATTACHED FILE VIEWER -->
    ${fileViewerHtml}
  </div>`;
}

function renderResearchTable(filtered, curItem) {
  const thSort = (col, label, align = 'left', width = '') => {
    const active = sortCol === col;
    const arrow = active ? (sortDir === 'desc' ? ' ↓' : ' ↑') : '';
    return `<th class="res-sort-th" data-sort="${col}" style="cursor:pointer;user-select:none;text-align:${align};${width ? `width:${width};` : ''}padding:10px 12px;font-size:11.5px;font-weight:700;color:${active ? 'var(--ink)' : 'var(--muted)'};border-bottom:1px solid var(--line);background:var(--panel);position:sticky;top:0;z-index:2;white-space:nowrap;">${label}${arrow}</th>`;
  };

  return `<div class="panel" style="overflow:hidden;margin-bottom:14px;">
    <div style="display:flex;justify-content:space-between;align-items:center;padding:9px 14px;border-bottom:1px solid var(--line);background:var(--panel2);gap:8px;flex-wrap:wrap;">
      <div style="display:flex;align-items:center;gap:8px;font-size:12.5px;">
        <b>리서치 피드</b>
        <span class="muted" style="font-size:11.5px;">${filtered.length}건 표시</span>
        ${starredOnly ? badge('★ 즐겨찾기만', { bg: 'rgba(245,158,11,0.14)', fg: '#d97706', bd: 'rgba(245,158,11,0.40)' }) : ''}
      </div>
      <div style="display:flex;align-items:center;gap:6px;">
        <button type="button" class="btn quiet" id="res-toggle-tbl" style="padding:3px 9px;font-size:11px;">${tableCollapsed ? '▼ 리스트 펼치기' : '▲ 리스트 접기 (뷰어 확대)'}</button>
      </div>
    </div>

    ${
      tableCollapsed
        ? ''
        : `<div style="max-height:440px;overflow:auto;">
            <table style="width:100%;border-collapse:collapse;font-size:13px;">
              <thead>
                <tr>
                  ${thSort('no', 'No', 'left', '64px')}
                  <th style="width:36px;text-align:center;padding:10px 6px;font-size:12px;color:var(--muted);border-bottom:1px solid var(--line);background:var(--panel);position:sticky;top:0;z-index:2;">★</th>
                  ${thSort('received_at', 'Received', 'left', '142px')}
                  ${thSort('date', 'Published', 'left', '104px')}
                  ${thSort('house', 'House', 'center', '148px')}
                  ${thSort('sub_category', 'Category', 'center', '118px')}
                  <th style="text-align:left;padding:10px 14px;font-size:11.5px;font-weight:700;color:var(--muted);border-bottom:1px solid var(--line);background:var(--panel);position:sticky;top:0;z-index:2;">Title</th>
                  <th style="width:54px;text-align:right;padding:10px 14px 10px 6px;font-size:11.5px;font-weight:700;color:var(--muted);border-bottom:1px solid var(--line);background:var(--panel);position:sticky;top:0;z-index:2;">MD</th>
                </tr>
              </thead>
              <tbody>
                ${
                  filtered.length
                    ? filtered
                        .map((it) => {
                          const cm = CAT_META[it.category] || CAT_META.NOTE;
                          const subLabel = it.sub_category || cm.label;
                          const subStyle = SUBCAT_STYLE[subLabel] || cm;
                          const isSel = it.id === curItem?.id;
                          const fmtTag = formatFileBadge(it);
                          const isDailyPdfRow = (it.category === 'DAILY' || it.category === 'WEEKLY') && String(it.file_type || '').toLowerCase() === 'pdf';
                          const hasAi = !isDailyPdfRow && Boolean(it.analysis && !it.analysis.error);
                          return `<tr class="res-row" data-id="${esc(it.id)}"
                            style="cursor:pointer;border-bottom:1px solid var(--line);transition:background 0.1s;${isSel ? 'background:rgba(59,130,246,0.10);box-shadow:inset 3px 0 0 #3b82f6;' : ''}">
                            <td style="padding:11px 12px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12.5px;font-weight:700;color:#3b82f6;white-space:nowrap;font-variant-numeric:tabular-nums;">${it.no || '—'}</td>
                            <td style="padding:11px 6px;text-align:center;">
                              <button type="button" class="res-star-btn" data-id="${esc(it.id)}" title="${it.pinned ? '즐겨찾기 해제' : '즐겨찾기 추가'}"
                                style="background:none;border:0;cursor:pointer;font-size:15px;line-height:1;padding:2px 4px;color:${it.pinned ? '#f59e0b' : 'var(--muted)'};opacity:${it.pinned ? '1' : '0.32'};">★</button>
                            </td>
                            <td style="padding:11px 12px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;color:var(--muted);white-space:nowrap;font-variant-numeric:tabular-nums;">${esc(formatReceived(it))}</td>
                            <td style="padding:11px 12px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;color:var(--muted);white-space:nowrap;font-variant-numeric:tabular-nums;">${esc(it.date || '—')}</td>
                            <td style="padding:11px 10px;text-align:center;font-size:12.5px;color:var(--muted);white-space:nowrap;max-width:160px;overflow:hidden;text-overflow:ellipsis;" title="${esc(it.house || it.author || 'FITD Desk')}">${esc(it.house || it.author || 'FITD Desk')}</td>
                            <td style="padding:11px 10px;text-align:center;white-space:nowrap;">${badge(subLabel, subStyle)}</td>
                            <td style="padding:11px 14px;font-size:13.5px;font-weight:${isSel ? '800' : '600'};color:var(--ink);line-height:1.35;">
                              <span>${esc(it.title)}</span>
                              ${hasAi ? `<span style="margin-left:6px;font-size:10px;font-weight:800;padding:1px 6px;border-radius:999px;background:rgba(13,148,136,0.12);color:#0f766e;border:1px solid rgba(13,148,136,0.32);vertical-align:middle;">차트분석</span>` : ''}
                              ${it._browser_local ? `<span style="margin-left:6px;font-size:10px;font-weight:800;padding:1px 6px;border-radius:999px;background:rgba(217,119,6,0.12);color:#b45309;border:1px solid rgba(217,119,6,0.32);vertical-align:middle;">로컬임시</span>` : ''}
                            </td>
                            <td style="padding:11px 14px 11px 6px;text-align:right;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;font-weight:700;color:var(--muted);opacity:0.75;white-space:nowrap;">${esc(fmtTag)}</td>
                          </tr>`;
                        })
                        .join('')
                    : `<tr><td colspan="8" style="padding:32px 16px;text-align:center;color:var(--muted);font-size:12.5px;">
                        조건에 맞는 리서치 자료가 없습니다. 우측 상단 <b>[+ 자료 업로드 / 작성]</b> 버튼으로 새 데일리·리서치를 등록하세요.
                      </td></tr>`
                }
              </tbody>
            </table>
          </div>`
    }
  </div>`;
}

export async function renderResearch(target, forceReload = false) {
  if (!target) return;

  if (window.fitdSharedSync?.consumeJustConnected?.()) {
    ctx?.toast('팀 공유 리서치 업로드에 자동 연결되었습니다! 이제 어느 PC에서나 데일리·리서치를 바로 업로드할 수 있습니다.');
    forceReload = true;
  }

  if (!catalog || forceReload) {
    if (!catalog) {
      target.innerHTML = '<div class="panel" style="padding:28px;text-align:center;"><div class="spinner" style="margin:0 auto 12px;"></div><b>리서치 라이브러리를 불러오는 중입니다...</b></div>';
    }
  }
  const data = await fetchCatalog(forceReload);
  const allItems = Array.isArray(data?.items) ? data.items : [];

  const counts = {
    ALL: allItems.length,
    DAILY: allItems.filter((x) => x.category === 'DAILY').length,
    WEEKLY: allItems.filter((x) => x.category === 'WEEKLY').length,
    PREVIEW: allItems.filter((x) => x.category === 'PREVIEW').length,
    REVIEW: allItems.filter((x) => x.category === 'REVIEW').length,
    OUTLOOK: allItems.filter((x) => x.category === 'OUTLOOK').length,
    NOTE: allItems.filter((x) => x.category === 'NOTE').length,
  };

  const houses = Array.from(
    new Set(allItems.map((x) => String(x.house || x.author || 'FITD Desk').trim()).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));

  const q = searchQuery.trim().toLowerCase();
  const filtered = allItems
    .filter((it) => {
      if (activeCat !== 'ALL' && it.category !== activeCat) return false;
      if (activeHouse !== 'ALL' && String(it.house || it.author || 'FITD Desk').trim() !== activeHouse) return false;
      if (activeEvent !== 'ALL' && it.event_type !== activeEvent) return false;
      if (starredOnly && !it.pinned) return false;
      if (q) {
        const hay = `${it.no || ''} ${it.title} ${it.house || ''} ${it.author || ''} ${it.sub_category || ''} ${it.summary || ''} ${it.consensus || ''} ${it.house_view || ''} ${it.event_type || ''} ${it.category || ''} ${(it.tags || []).join(' ')} ${it.body_md || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      const mul = sortDir === 'desc' ? -1 : 1;
      if (sortCol === 'no') {
        const d = (Number(a.no || 0) - Number(b.no || 0)) * mul;
        if (d !== 0) return d;
        return String(a.created_at || '').localeCompare(String(b.created_at || '')) * mul;
      }
      if (sortCol === 'received_at') {
        return formatReceived(a).localeCompare(formatReceived(b)) * mul;
      }
      if (sortCol === 'date') {
        return String(a.date || '').localeCompare(String(b.date || '')) * mul;
      }
      if (sortCol === 'house') {
        return String(a.house || a.author || '').localeCompare(String(b.house || b.author || '')) * mul;
      }
      if (sortCol === 'sub_category') {
        return String(a.sub_category || a.category || '').localeCompare(String(b.sub_category || b.category || '')) * mul;
      }
      return 0;
    });

  if (!selectedId || !filtered.some((x) => x.id === selectedId)) {
    selectedId = filtered[0]?.id || allItems[0]?.id || null;
  }
  const curItem = allItems.find((x) => x.id === selectedId) || filtered[0] || null;

  const syncSt = window.fitdSharedSync ? window.fitdSharedSync.getStatus() : { isLocalServer: true, hasWriteKey: false };
  const localGhostCount = allItems.filter((x) => x && x._browser_local).length;
  const teamBtnHtml = syncSt.isLocalServer
    ? `<button type="button" class="btn quiet" id="res-team-sync-btn" style="padding:5px 10px;font-size:11.8px;border-color:rgba(13,148,136,0.45);color:#0f766e;">팀원 업로드 초대 링크</button>`
    : syncSt.hasWriteKey
    ? `<button type="button" class="btn quiet" id="res-team-sync-btn" style="padding:5px 10px;font-size:11.8px;border-color:rgba(13,148,136,0.45);color:#0f766e;">● 팀 공유 · 초대 링크</button>`
    : `<button type="button" class="btn quiet" id="res-team-sync-btn" style="padding:5px 10px;font-size:11.8px;border-color:rgba(217,119,6,0.55);color:#b45309;">팀 공유 업로드 연결</button>`;

  const localGhostBanner = localGhostCount > 0
    ? `<div class="panel" style="padding:10px 14px;margin-bottom:12px;background:rgba(217,119,6,0.09);border-color:rgba(217,119,6,0.38);display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;font-size:12.2px;">
        <span style="color:#b45309;"><b>브라우저 임시 항목 ${localGhostCount}건 감지됨:</b> 이전 연결 전에 이 브라우저에만 저장된 자료(<code>로컬임시</code>)입니다. 팀 GitHub로 올리거나 비우면 모든 PC 화면이 100% 동일해집니다.</span>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          ${syncSt.hasWriteKey ? `<button type="button" id="res-migrate-local" class="btn primary" style="padding:4px 10px;font-size:11.5px;">GitHub 팀 공유로 올리기</button>` : ''}
          <button type="button" id="res-clear-local" class="btn quiet" style="padding:4px 10px;font-size:11.5px;color:#dc2626;">임시 항목 비우기</button>
        </div>
      </div>`
    : '';

  target.innerHTML = `
    ${localGhostBanner}
    <!-- TOP COMMAND BAR -->
    <div class="panel" style="padding:11px 14px;margin-bottom:12px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
      <div style="display:flex;align-items:center;flex-wrap:wrap;gap:8px;">
        <div class="segmented" role="group" aria-label="리서치 카테고리">
          <button type="button" data-res-cat="ALL" class="${activeCat === 'ALL' ? 'on' : ''}">전체 (${counts.ALL})</button>
          <button type="button" data-res-cat="DAILY" class="${activeCat === 'DAILY' ? 'on' : ''}">Daily 데일리 (${counts.DAILY})</button>
          <button type="button" data-res-cat="WEEKLY" class="${activeCat === 'WEEKLY' ? 'on' : ''}">Weekly 위클리 (${counts.WEEKLY})</button>
          <button type="button" data-res-cat="PREVIEW" class="${activeCat === 'PREVIEW' ? 'on' : ''}">Preview (${counts.PREVIEW})</button>
          <button type="button" data-res-cat="REVIEW" class="${activeCat === 'REVIEW' ? 'on' : ''}">Review (${counts.REVIEW})</button>
          <button type="button" data-res-cat="OUTLOOK" class="${activeCat === 'OUTLOOK' ? 'on' : ''}">Outlook (${counts.OUTLOOK})</button>
          <button type="button" data-res-cat="NOTE" class="${activeCat === 'NOTE' ? 'on' : ''}">Note (${counts.NOTE})</button>
        </div>
        <button type="button" id="res-star-filter" class="btn quiet" style="padding:4px 9px;font-size:11.8px;${starredOnly ? 'border-color:#f59e0b;background:rgba(245,158,11,0.14);color:#d97706;' : ''}">★ 즐겨찾기</button>
      </div>
      <div style="display:flex;align-items:center;flex-wrap:wrap;gap:7px;">
        <select id="res-house-filter" style="font-size:12px;padding:5px 8px;border-radius:7px;border:1px solid var(--line);background:var(--panel2);color:var(--ink);">
          <option value="ALL">전체 House</option>
          ${houses.map((h) => `<option value="${esc(h)}" ${activeHouse === h ? 'selected' : ''}>${esc(h)}</option>`).join('')}
        </select>
        <input id="res-search" type="text" placeholder="제목 · House · 태그 검색..." value="${esc(searchQuery)}" style="width:190px;font-size:12px;padding:5px 10px;">
        <button type="button" class="btn quiet" id="res-refresh-btn" title="팀원 신규 업로드 즉시 불러오기" style="padding:5px 9px;font-size:12px;">↻</button>
        ${teamBtnHtml}
        <button type="button" class="btn primary" id="res-new-btn" style="padding:6px 12px;font-size:12px;">+ 자료 업로드</button>
      </div>
    </div>

    <!-- EVENT QUICK FILTER CHIPS (for Preview / Review) -->
    ${
      activeCat === 'PREVIEW' || activeCat === 'REVIEW'
        ? `<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:10px;">
            <span class="muted" style="font-size:11.5px;font-weight:700;margin-right:2px;">이벤트 필터:</span>
            ${['ALL', 'FOMC', 'CPI', 'NFP', 'PCE', 'ECB', 'BOJ', 'BOK', 'GDP', 'ETC']
              .map((ev) => {
                const on = activeEvent === ev;
                return `<button type="button" data-res-ev="${ev}"
                  style="cursor:pointer;padding:3px 9px;border-radius:999px;font-size:11px;font-weight:700;border:1px solid ${on ? '#2563eb' : 'var(--line)'};background:${on ? 'rgba(37,99,235,0.13)' : 'var(--panel)'};color:${on ? '#2563eb' : 'var(--muted)'};">
                  ${ev === 'ALL' ? '전체' : ev}
                </button>`;
              })
              .join('')}
          </div>`
        : ''
    }

    <!-- FULL-WIDTH RESEARCH FEED TABLE (Screenshot Style) -->
    ${renderResearchTable(filtered, curItem)}

    <!-- DOCUMENT READER PANEL -->
    <div class="panel" id="res-reader-panel" style="min-height:420px;">
      ${renderReader(curItem)}
    </div>
  `;

  // Hydrate remote PDF/HTML inline frames via Blob URL
  hydrateRemoteInlineFrames(target);

  // Hover styling for table rows
  target.querySelectorAll('.res-row').forEach((tr) => {
    const isSel = tr.dataset.id === curItem?.id;
    tr.onmouseenter = () => {
      if (!isSel) tr.style.background = 'var(--panel2)';
    };
    tr.onmouseleave = () => {
      if (!isSel) tr.style.background = '';
    };
    tr.onclick = () => {
      selectedId = tr.dataset.id;
      renderResearch(target, false);
    };
  });

  // Inline star toggle in table
  target.querySelectorAll('.res-star-btn').forEach((btn) => {
    btn.onclick = async (e) => {
      e.stopPropagation();
      btn.disabled = true;
      try {
        await ctx.api('/api/research', { action: 'toggle_pin', id: btn.dataset.id });
        catalog = null;
        await renderResearch(target, true);
      } catch (err) {
        ctx.toast('즐겨찾기 변경 실패: ' + err.message);
      } finally {
        btn.disabled = false;
      }
    };
  });

  // Column sorting
  target.querySelectorAll('.res-sort-th').forEach((th) => {
    th.onclick = () => {
      const col = th.dataset.sort;
      if (sortCol === col) sortDir = sortDir === 'desc' ? 'asc' : 'desc';
      else {
        sortCol = col;
        sortDir = col === 'no' || col === 'received_at' || col === 'date' ? 'desc' : 'asc';
      }
      renderResearch(target, false);
    };
  });

  // Category & filter bindings
  target.querySelectorAll('[data-res-cat]').forEach((b) => {
    b.onclick = () => {
      activeCat = b.dataset.resCat;
      if (activeCat !== 'PREVIEW' && activeCat !== 'REVIEW') activeEvent = 'ALL';
      renderResearch(target, false);
    };
  });
  target.querySelectorAll('[data-res-ev]').forEach((b) => {
    b.onclick = () => {
      activeEvent = b.dataset.resEv;
      renderResearch(target, false);
    };
  });
  const starFilterBtn = target.querySelector('#res-star-filter');
  if (starFilterBtn) {
    starFilterBtn.onclick = () => {
      starredOnly = !starredOnly;
      renderResearch(target, false);
    };
  }
  const houseSel = target.querySelector('#res-house-filter');
  if (houseSel) {
    houseSel.onchange = () => {
      activeHouse = houseSel.value;
      renderResearch(target, false);
    };
  }
  const searchEl = target.querySelector('#res-search');
  if (searchEl) {
    searchEl.oninput = () => {
      searchQuery = searchEl.value;
      renderResearch(target, false);
      const el2 = target.querySelector('#res-search');
      if (el2) {
        el2.focus();
        el2.setSelectionRange(el2.value.length, el2.value.length);
      }
    };
  }
  const toggleTblBtn = target.querySelector('#res-toggle-tbl');
  if (toggleTblBtn) {
    toggleTblBtn.onclick = () => {
      tableCollapsed = !tableCollapsed;
      renderResearch(target, false);
    };
  }
  const refreshBtn = target.querySelector('#res-refresh-btn');
  if (refreshBtn) {
    refreshBtn.onclick = async () => {
      catalog = null;
      await renderResearch(target, true);
      ctx.toast('팀 공유 리서치 목록을 최신으로 갱신했습니다.');
    };
  }
  const teamSyncBtn = target.querySelector('#res-team-sync-btn');
  if (teamSyncBtn) {
    teamSyncBtn.onclick = () => openTeamResearchSyncDialog();
  }
  const newBtn = target.querySelector('#res-new-btn');
  if (newBtn) {
    newBtn.onclick = () => {
      const stNow = window.fitdSharedSync ? window.fitdSharedSync.getStatus() : { isLocalServer: true, hasWriteKey: true };
      if (!stNow.isLocalServer && !stNow.hasWriteKey) {
        openTeamResearchSyncDialog(() => openResearchModal(null, null));
        return;
      }
      openResearchModal(null, null);
    };
  }
  const migrateLocalBtn = target.querySelector('#res-migrate-local');
  if (migrateLocalBtn) {
    migrateLocalBtn.onclick = async () => {
      migrateLocalBtn.disabled = true;
      migrateLocalBtn.textContent = 'GitHub 업로드 중...';
      try {
        const r = await window.fitdSharedSync.uploadLocalResearch();
        catalog = null;
        ctx.toast(`임시 자료 ${r.uploaded}건을 GitHub 팀 공유로 이전 완료했습니다!`);
        await renderResearch(target, true);
      } catch (e) {
        ctx.toast('이전 실패: ' + e.message);
        migrateLocalBtn.disabled = false;
        migrateLocalBtn.textContent = 'GitHub 팀 공유로 올리기';
      }
    };
  }
  const clearLocalBtn = target.querySelector('#res-clear-local');
  if (clearLocalBtn) {
    clearLocalBtn.onclick = async () => {
      if (!confirm('이 브라우저에만 남아있는 로컬임시 리서치 항목을 비울까요? (GitHub 공유 자료에는 영향 없음)')) return;
      window.fitdSharedSync?.clearLocalResearch?.();
      selectedId = null;
      catalog = null;
      ctx.toast('브라우저 임시 항목을 정리했습니다. 이제 GitHub와 100% 동일합니다.');
      await renderResearch(target, true);
    };
  }
  target.querySelectorAll('.res-dl-btn').forEach((b) => {
    b.onclick = () => triggerBlobDownload(b.dataset.url, b.dataset.fname);
  });
  target.querySelectorAll('.res-pdf-zoom').forEach((b) => {
    b.onclick = () => {
      const d = Number(b.dataset.delta || 0);
      pdfScale = Math.max(0.75, Math.min(2.4, Math.round((pdfScale + d) * 100) / 100));
      hydrateRemoteInlineFrames(target);
    };
  });
  const pinBtn = target.querySelector('#res-pin-btn');
  if (pinBtn) {
    pinBtn.onclick = async () => {
      try {
        await ctx.api('/api/research', { action: 'toggle_pin', id: pinBtn.dataset.id });
        catalog = null;
        await renderResearch(target, true);
      } catch (e) {
        ctx.toast('즐겨찾기 변경 실패: ' + e.message);
      }
    };
  }
  const analyzeBtn = target.querySelector('#res-analyze-btn');
  if (analyzeBtn) {
    analyzeBtn.onclick = async () => {
      analyzeBtn.disabled = true;
      analyzeBtn.textContent = '분석 중...';
      try {
        const res = await ctx.api('/api/research', { action: 'analyze', id: analyzeBtn.dataset.id });
        catalog = null;
        const an = res?.item?.analysis;
        ctx.toast(
          an && !an.error
            ? `자동 분석 완료 (${an.analyzed_pages || 0}p · 차트 ${an.chart_count || 0}건 · 표 ${an.table_count || 0}건)`
            : '자동 분석이 완료되었습니다.'
        );
        await renderResearch(target, true);
      } catch (e) {
        ctx.toast('자동 분석 실패: ' + e.message);
      } finally {
        analyzeBtn.disabled = false;
      }
    };
  }
  target.querySelectorAll('.res-chart-zoom').forEach((el) => {
    el.onclick = () => openChartLightbox(el.dataset.url, el.dataset.cap);
  });
  const editBtn = target.querySelector('#res-edit-btn');
  if (editBtn) {
    editBtn.onclick = () => {
      const it = allItems.find((x) => x.id === editBtn.dataset.id);
      if (it) openResearchModal(it, null);
    };
  }
  const delBtn = target.querySelector('#res-del-btn');
  if (delBtn) {
    delBtn.onclick = async () => {
      const it = allItems.find((x) => x.id === delBtn.dataset.id);
      if (!it || !confirm(`"${it.title}" 리서치 자료를 삭제할까요?`)) return;
      try {
        await ctx.api('/api/research', { action: 'delete', id: it.id });
        selectedId = null;
        catalog = null;
        ctx.toast('리서치 자료를 삭제했습니다.');
        await renderResearch(target, true);
      } catch (e) {
        ctx.toast('삭제 실패: ' + e.message);
      }
    };
  }
}
