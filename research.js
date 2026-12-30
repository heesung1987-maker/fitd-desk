let ctx = null;
let catalog = null;
let loading = false;

let activeViewMode = 'feed'; // 'feed' | 'trades' | 'matrix'
let activeCat = 'ALL';       // 'ALL' | 'IB' | 'DAILY' | 'PREVIEW' | 'REVIEW' | 'OUTLOOK' | 'NOTE'
let activeSubCat = 'ALL';
let activeHouse = 'ALL';
let activeEvent = 'ALL';
let starredOnly = false;
let searchQuery = '';
let expandedId = null;
let currentPage = 1;
const PAGE_SIZE = 30;
let sortCol = 'no';          // 'no' | 'received_at' | 'date' | 'house' | 'sub_category'
let sortDir = 'desc';        // 'desc' | 'asc'

// Trade Ideas view filters
let tiAssetClass = 'ALL';
let tiDirection = 'ALL';

const pdfBytesCache = new Map();
const htmlTextCache = new Map();
const mdContentCache = new Map();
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
  if (item?.md_url || item?.remote_md_url || item?.source_type === 'ib_summary') return 'MD';
  const ft = String(item?.file_type || 'note').toLowerCase();
  if (ft === 'image') return 'IMG';
  if (ft === 'note' || !ft) return item?.body_md ? 'MD' : 'NOTE';
  if (ft === 'markdown') return 'MD';
  return ft.toUpperCase().slice(0, 4);
}

const CAT_META = {
  IB:      { label: 'IB',      ko: '외사 IB', bg: 'rgba(15,118,110,0.12)',  fg: '#0f766e', bd: 'rgba(13,148,136,0.42)' },
  DAILY:   { label: 'Daily',   ko: '데일리',  bg: 'rgba(100,116,139,0.12)', fg: '#64748b', bd: 'rgba(148,163,184,0.42)' },
  PREVIEW: { label: 'Preview', ko: '프리뷰',  bg: 'rgba(37,99,235,0.12)',   fg: '#3b82f6', bd: 'rgba(59,130,246,0.42)' },
  REVIEW:  { label: 'Review',  ko: '리뷰',    bg: 'rgba(13,148,136,0.12)',  fg: '#14b8a6', bd: 'rgba(20,184,166,0.42)' },
  OUTLOOK: { label: 'Outlook', ko: '전망',    bg: 'rgba(124,58,237,0.12)',  fg: '#8b5cf6', bd: 'rgba(139,92,246,0.42)' },
  NOTE:    { label: 'Note',    ko: '메모',    bg: 'rgba(100,116,139,0.12)', fg: '#64748b', bd: 'rgba(148,163,184,0.38)' },
};

const SUBCAT_STYLE = {
  Rates:        { bg: 'rgba(13,148,136,0.12)',  fg: '#0d9488',      bd: 'rgba(13,148,136,0.48)' },
  FX:           { bg: 'rgba(16,185,129,0.12)',  fg: '#059669',      bd: 'rgba(16,185,129,0.48)' },
  Economics:    { bg: 'rgba(59,130,246,0.12)',  fg: '#2563eb',      bd: 'rgba(59,130,246,0.48)' },
  Strategy:     { bg: 'rgba(99,102,241,0.13)',  fg: '#4f46e5',      bd: 'rgba(99,102,241,0.48)' },
  Credit:       { bg: 'rgba(244,63,94,0.11)',   fg: '#e11d48',      bd: 'rgba(244,63,94,0.44)' },
  Commodity:    { bg: 'rgba(217,119,6,0.12)',   fg: '#d97706',      bd: 'rgba(217,119,6,0.48)' },
  Derivatives:  { bg: 'rgba(14,165,233,0.12)',  fg: '#0284c7',      bd: 'rgba(14,165,233,0.48)' },
  Quantitative: { bg: 'rgba(124,58,237,0.12)',  fg: '#7c3aed',      bd: 'rgba(124,58,237,0.45)' },
  Technical:    { bg: 'rgba(234,88,12,0.12)',   fg: '#ea580c',      bd: 'rgba(234,88,12,0.44)' },
  Equity:       { bg: 'rgba(37,99,235,0.10)',   fg: '#1d4ed8',      bd: 'rgba(37,99,235,0.40)' },
  Outlook:      { bg: 'rgba(139,92,246,0.12)',  fg: '#8b5cf6',      bd: 'rgba(139,92,246,0.45)' },
  Daily:        { bg: 'rgba(148,163,184,0.10)', fg: 'var(--muted)', bd: 'rgba(148,163,184,0.45)' },
  Charts:       { bg: 'rgba(8,145,178,0.12)',   fg: '#0891b2',      bd: 'rgba(8,145,178,0.44)' },
  Primer:       { bg: 'rgba(101,163,13,0.12)',  fg: '#4d7c0f',      bd: 'rgba(101,163,13,0.44)' },
  Thematic:     { bg: 'rgba(192,38,211,0.11)',  fg: '#a21caf',      bd: 'rgba(192,38,211,0.40)' },
  Issue:        { bg: 'rgba(148,163,184,0.11)', fg: 'var(--muted)', bd: 'rgba(148,163,184,0.42)' },
  Preview:      { bg: 'rgba(37,99,235,0.12)',   fg: '#2563eb',      bd: 'rgba(37,99,235,0.45)' },
  Review:       { bg: 'rgba(13,148,136,0.12)',  fg: '#0f766e',      bd: 'rgba(13,148,136,0.45)' },
  Note:         { bg: 'rgba(100,116,139,0.12)', fg: '#64748b',      bd: 'rgba(100,116,139,0.40)' },
  Others:       { bg: 'rgba(100,116,139,0.10)', fg: 'var(--muted)', bd: 'rgba(148,163,184,0.38)' },
};

const SUBCAT_OPTIONS = [
  'Rates', 'FX', 'Economics', 'Strategy', 'Credit', 'Commodity',
  'Derivatives', 'Quantitative', 'Technical', 'Equity', 'Outlook',
  'Daily', 'Charts', 'Primer', 'Thematic', 'Issue', 'Preview', 'Review', 'Note', 'Others',
];

const HOUSE_SUGGESTIONS = [
  'FITD Desk', 'Goldman Sachs', 'Bank of America', 'Morgan Stanley', 'JPMorgan',
  'Citi', 'Societe Generale', 'HSBC', 'Barclays', 'UBS', 'Deutsche Bank', 'Nomura', 'BNP Paribas',
  'KB증권', 'NH투자증권', '한국투자증권', '미래에셋증권', '메리츠증권', '삼성증권', '신한투자증권',
];

const EVENT_META = {
  FOMC:    { bg: 'rgba(220,38,38,0.12)',  fg: '#dc2626', bd: 'rgba(220,38,38,0.34)' },
  CPI:     { bg: 'rgba(217,119,6,0.14)',  fg: '#d97706', bd: 'rgba(217,119,6,0.36)' },
  NFP:     { bg: 'rgba(37,99,235,0.12)',  fg: '#2563eb', bd: 'rgba(37,99,235,0.34)' },
  PCE:     { bg: 'rgba(234,88,12,0.13)',  fg: '#ea580c', bd: 'rgba(234,88,12,0.34)' },
  ECB:     { bg: 'rgba(13,148,136,0.13)', fg: '#0d9488', bd: 'rgba(13,148,136,0.34)' },
  BOE:     { bg: 'rgba(15,118,110,0.13)', fg: '#0f766e', bd: 'rgba(15,118,110,0.34)' },
  BOJ:     { bg: 'rgba(8,145,178,0.13)',  fg: '#0891b2', bd: 'rgba(8,145,178,0.34)' },
  BOK:     { bg: 'rgba(79,70,229,0.12)',  fg: '#4f46e5', bd: 'rgba(79,70,229,0.34)' },
  GDP:     { bg: 'rgba(101,163,13,0.13)', fg: '#65a30d', bd: 'rgba(101,163,13,0.34)' },
  OUTLOOK: { bg: 'rgba(124,58,237,0.12)', fg: '#7c3aed', bd: 'rgba(124,58,237,0.32)' },
  DAILY:   { bg: 'rgba(100,116,139,0.12)', fg: 'var(--muted)', bd: 'var(--line)' },
  ETC:     { bg: 'var(--panel2)',         fg: 'var(--muted)', bd: 'var(--line)' },
};

const STANCE_META = {
  HAWKISH: { label: '매파 · 금리↑',   bg: 'rgba(220,38,38,0.12)', fg: '#dc2626', bd: 'rgba(220,38,38,0.32)' },
  BEARISH: { label: '채권 약세',      bg: 'rgba(220,38,38,0.12)', fg: '#dc2626', bd: 'rgba(220,38,38,0.32)' },
  NEUTRAL: { label: '중립 · 균형',    bg: 'var(--panel2)',        fg: 'var(--muted)', bd: 'var(--line)' },
  DOVISH:  { label: '비둘기 · 금리↓', bg: 'rgba(13,148,136,0.14)', fg: '#0d9488', bd: 'rgba(13,148,136,0.35)' },
  BULLISH: { label: '채권 강세',      bg: 'rgba(13,148,136,0.14)', fg: '#0d9488', bd: 'rgba(13,148,136,0.35)' },
};

const DIR_STYLE = {
  LONG:      { bg: 'rgba(13,148,136,0.13)', fg: '#0f766e', bd: 'rgba(13,148,136,0.40)' },
  OW:        { bg: 'rgba(13,148,136,0.13)', fg: '#0f766e', bd: 'rgba(13,148,136,0.40)' },
  SHORT:     { bg: 'rgba(220,38,38,0.12)',  fg: '#dc2626', bd: 'rgba(220,38,38,0.38)' },
  UW:        { bg: 'rgba(220,38,38,0.12)',  fg: '#dc2626', bd: 'rgba(220,38,38,0.38)' },
  STEEPENER: { bg: 'rgba(37,99,235,0.12)',  fg: '#2563eb', bd: 'rgba(37,99,235,0.38)' },
  FLATTENER: { bg: 'rgba(124,58,237,0.12)', fg: '#7c3aed', bd: 'rgba(124,58,237,0.38)' },
  HEDGE:     { bg: 'rgba(217,119,6,0.13)',  fg: '#b45309', bd: 'rgba(217,119,6,0.42)' },
  NEUTRAL:   { bg: 'var(--panel2)',         fg: 'var(--muted)', bd: 'var(--line)' },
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

function getEffectiveMdUrl(item) {
  if (!item) return '';
  const isLocal = window.fitdSharedSync ? window.fitdSharedSync.isLocalServer : false;
  if (!isLocal && item.remote_md_url) return item.remote_md_url;
  return item.md_url || item.remote_md_url || '';
}

async function fetchItemMarkdown(item) {
  if (!item) return '';
  if (item.body_md && String(item.body_md).trim()) return String(item.body_md);
  const url = getEffectiveMdUrl(item);
  if (!url) return '';
  const cacheKey = `${item.id}:${item.revision || 1}:${url}`;
  if (mdContentCache.has(cacheKey)) return mdContentCache.get(cacheKey);
  const candidates = [url];
  if (item.remote_md_url && item.remote_md_url !== url) candidates.push(item.remote_md_url);
  if (item.md_url && item.md_url !== url) candidates.push(item.md_url);
  for (const u of candidates) {
    try {
      const sep = u.includes('?') ? '&' : '?';
      const resp = await fetch(`${u}${sep}r=${item.revision || 1}`, { cache: 'no-store' });
      if (resp.ok) {
        const txt = await resp.text();
        mdContentCache.set(cacheKey, txt);
        return txt;
      }
    } catch {}
  }
  return '';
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
      out.push('<hr style="border:none;border-top:1px solid var(--line);margin:14px 0;">');
      continue;
    }
    const hm = tr.match(/^(#{1,4})\s+(.+)$/);
    if (hm) {
      flushList();
      const lvl = hm[1].length;
      const sz = lvl === 1 ? '17px' : lvl === 2 ? '15.2px' : '13.5px';
      const borderB = lvl === 2 ? 'border-bottom:1px solid var(--line);padding-bottom:5px;' : '';
      out.push(`<h${lvl + 1} style="margin:18px 0 8px;font-size:${sz};color:var(--ink);${borderB}">${inline(hm[2])}</h${lvl + 1}>`);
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
        out.push('<ul style="margin:6px 0 10px 18px;padding:0;line-height:1.72;">');
        inList = true;
      }
      out.push(`<li style="margin:4px 0;">${inline(lm[1])}</li>`);
      continue;
    }
    flushList();
    out.push(`<p style="margin:7px 0;line-height:1.74;">${inline(tr)}</p>`);
  }
  flushList();
  flushTable();
  return out.join('');
}

async function openPrintableMd(item) {
  const mdText = await fetchItemMarkdown(item);
  const body = mdText ? renderMarkdown(mdText) : (item.summary ? `<p>${esc(item.summary)}</p>` : '<p>요약 본문이 없습니다.</p>');
  const metaParts = [
    item.house || item.author || 'FITD Desk',
    item.sub_category || item.category,
    item.date || '',
    item.source_pages ? `원문 ${item.source_pages}p` : '',
  ].filter(Boolean);

  const w = window.open('', '_blank');
  if (!w) {
    ctx?.toast('팝업이 차단되었습니다. 브라우저 팝업을 허용해 주세요.');
    return;
  }
  const safeTitle = esc(item.title || 'Research Summary');
  const rawJsonMd = JSON.stringify(mdText || item.summary || '');
  const safeFileName = JSON.stringify(`${(item.date || 'report').replace(/[^0-9-]/g, '')}_${(item.house || 'IB').replace(/[^A-Za-z0-9_-]/g, '_')}.md`);
  w.document.open();
  w.document.write(`<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><title>${safeTitle} · FITD Desk MD</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Malgun Gothic", "Segoe UI", sans-serif; max-width: 820px; margin: 28px auto; padding: 0 22px 48px; color: #0f172a; line-height: 1.75; font-size: 14.5px; }
  .bar { display: flex; justify-content: space-between; align-items: center; gap: 10px; border-bottom: 1px solid #cbd5e1; padding-bottom: 12px; margin-bottom: 18px; }
  .meta { color: #64748b; font-size: 12.5px; }
  .btn { cursor: pointer; padding: 6px 12px; border-radius: 7px; border: 1px solid #cbd5e1; background: #f8fafc; font-size: 12px; font-weight: 700; color: #0f172a; }
  .btn.pri { background: #0f766e; color: #fff; border-color: #0f766e; }
  h1 { font-size: 22px; line-height: 1.35; margin: 0 0 6px; }
  h3 { font-size: 16px; margin: 20px 0 8px; border-bottom: 1px solid #e2e8f0; padding-bottom: 4px; color: #0f172a; }
  ul { padding-left: 20px; }
  li { margin: 5px 0; }
  table { border-collapse: collapse; width: 100%; margin: 12px 0; font-size: 12.5px; }
  th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
  th { background: #f1f5f9; }
  @media print { .no-print { display: none !important; } body { margin: 0; max-width: none; } }
</style></head><body>
  <div class="bar">
    <div>
      <h1>${safeTitle}</h1>
      <div class="meta">${esc(metaParts.join(' · '))}</div>
    </div>
    <div class="no-print" style="display:flex;gap:6px;flex-shrink:0;">
      <button class="btn" id="dl-md">↓ .md 저장</button>
      <button class="btn pri" onclick="window.print()">인쇄 / PDF 저장</button>
    </div>
  </div>
  <article>${body}</article>
  <script>
    document.getElementById('dl-md').onclick = function() {
      var blob = new Blob([${rawJsonMd}], { type: 'text/markdown;charset=utf-8' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = ${safeFileName};
      a.click();
    };
  </script>
</body></html>`);
  w.document.close();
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
  IB_REPORT: {
    category: 'IB',
    sub_category: 'Rates',
    event_type: 'ETC',
    house: 'Goldman Sachs',
    title: 'Global Rates & FX Strategy Weekly',
    stance: 'NEUTRAL',
    tags: 'IB, UST, FX, Rates',
    summary: '핵심 결론 1줄 요약을 입력하세요. (PDF를 드롭하고 AI 자동요약을 켜면 Gemini가 KIS 스타일 한글 MD로 자동 정리합니다)',
    consensus: '',
    house_view: '',
    scenarios: { hawkish: '', base: '', dovish: '' },
    body_md: '## 핵심 요약\n\n- \n- \n\n## 트레이드 아이디어\n\n- **자산 / 방향 / 목표 / 진입·손절 / 기간 / 핵심 근거**\n\n## 상세 내용\n\n',
  },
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

function openIbIngestSettingsModal() {
  const d = $('#position-dialog');
  if (!d) return;

  const renderLoading = () => {
    d.innerHTML = `<div style="padding:24px;text-align:center;">
      <div class="spinner" style="margin:0 auto 10px;"></div>
      <b>IB 자동수집 설정을 불러오는 중...</b>
    </div>`;
  };

  const renderForm = (st, errMsg = '') => {
    const em = st?.email || {};
    const logs = Array.isArray(st?.recent_logs) ? st.recent_logs : [];
    const wlStr = Array.isArray(em.sender_whitelist) ? em.sender_whitelist.join(', ') : '';

    d.innerHTML = `<form id="ib-cfg-form" style="width:100%;max-width:100%;box-sizing:border-box;">
      <style>
        #ib-cfg-form * { box-sizing: border-box; }
        #ib-cfg-form label { margin: 0; font-size: 11.8px; font-weight: 700; color: var(--muted); display: block; }
        #ib-cfg-form input[type="text"], #ib-cfg-form input[type="password"], #ib-cfg-form input[type="number"],
        #ib-cfg-form select, #ib-cfg-form textarea { padding: 6px 9px; margin-top: 3px; font-size: 12.2px; width: 100%; }
      </style>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
        <div>
          <div class="eyebrow">FOREIGN IB AUTO-INGEST PIPELINE</div>
          <h2 style="margin:2px 0 0;font-size:17px;">외사 IB 리포트 자동 수집 · Gemini 한글 요약 설정</h2>
        </div>
        <button type="button" id="ib-scan-now" class="btn primary" style="padding:6px 12px;font-size:12px;">▶ 지금 즉시 스캔 (메일 + 폴더)</button>
      </div>

      <div style="padding:9px 12px;border-radius:9px;background:rgba(13,148,136,0.08);border:1px solid rgba(13,148,136,0.32);font-size:12px;margin-bottom:10px;line-height:1.55;">
        <b>원문 PDF 미보관 · 요약 MD 전용 아키텍처:</b>
        감시 폴더(<code>${esc(st?.inbox_dir || 'ib_inbox')}</code>)에 PDF를 넣거나 이메일 자동수집을 켜면,
        Gemini가 <b>KIS·DESK 스타일 한글 완독 MD + 트레이드 아이디어 + 하우스 뷰 전망치</b>만 추출해 GitHub에 동기화합니다.
        <div class="muted" style="margin-top:4px;font-size:11.3px;">
          현재 대기 PDF: <b>${st?.pending_pdf_count || 0}건</b> · Gemini 키: <b style="color:${st?.has_gemini_key ? '#0f766e' : '#dc2626'};">${st?.has_gemini_key ? `연결됨 (${esc(st.gemini_key_masked)})` : '미설정'}</b>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:1.4fr 0.9fr;gap:8px;margin-bottom:8px;">
        <label>Gemini API Key ${st?.has_gemini_key ? '(변경 시에만 입력)' : '*'}
          <input id="ib-gemini-key" type="password" placeholder="${st?.has_gemini_key ? '기존 키 유지 중 — 변경 시 새 키 입력' : 'AIza... (Google AI Studio에서 발급)'}">
        </label>
        <label>Gemini 모델
          <select id="ib-gemini-model">
            <option value="gemini-2.5-flash" ${st?.gemini_model === 'gemini-2.5-flash' ? 'selected' : ''}>gemini-2.5-flash (권장 · 빠름/저비용)</option>
            <option value="gemini-2.5-pro" ${st?.gemini_model === 'gemini-2.5-pro' ? 'selected' : ''}>gemini-2.5-pro (고정밀 심층요약)</option>
            <option value="gemini-2.0-flash" ${st?.gemini_model === 'gemini-2.0-flash' ? 'selected' : ''}>gemini-2.0-flash</option>
          </select>
        </label>
      </div>

      <div style="display:grid;grid-template-columns:1.5fr 1fr;gap:8px;margin-bottom:8px;align-items:end;">
        <label>로컬 감시 폴더 (Watch Folder — PDF 드롭 위치)
          <input id="ib-inbox-dir" type="text" value="${esc(st?.inbox_dir || '')}">
        </label>
        <div style="display:flex;flex-direction:column;gap:5px;padding-bottom:3px;font-size:11.8px;">
          <label style="display:inline-flex;align-items:center;gap:6px;color:var(--ink);cursor:pointer;">
            <input id="ib-auto-sync" type="checkbox" style="width:auto;margin:0;" ${st?.auto_sync_github ? 'checked' : ''}> 요약 완료 즉시 GitHub 팀 공유 푸시
          </label>
          <label style="display:inline-flex;align-items:center;gap:6px;color:var(--ink);cursor:pointer;">
            <input id="ib-del-pdf" type="checkbox" style="width:auto;margin:0;" ${st?.delete_original_pdf ? 'checked' : ''}> 처리 후 로컬 원본 PDF 즉시 삭제 (미체크 시 processed/ 보관)
          </label>
        </div>
      </div>

      <details ${em.enabled ? 'open' : ''} style="border:1px solid var(--line);border-radius:9px;padding:8px 11px;background:var(--panel2);margin-bottom:10px;">
        <summary style="cursor:pointer;font-size:12px;font-weight:800;color:var(--ink);">이메일 자동 수집 설정 (Outlook 데스크톱 / Gmail IMAP)</summary>
        <div style="margin-top:8px;display:flex;gap:14px;align-items:center;flex-wrap:wrap;margin-bottom:8px;">
          <label style="display:inline-flex;align-items:center;gap:6px;color:var(--ink);cursor:pointer;">
            <input id="ib-em-enabled" type="checkbox" style="width:auto;margin:0;" ${em.enabled ? 'checked' : ''}> 이메일 자동 수집 활성화
          </label>
          <label style="display:inline-flex;align-items:center;gap:6px;">수집 방식
            <select id="ib-em-mode" style="width:auto;margin:0;">
              <option value="outlook" ${em.mode === 'outlook' ? 'selected' : ''}>Outlook 데스크톱 (사내 메일 권장 · 비밀번호 불필요)</option>
              <option value="imap" ${em.mode !== 'outlook' ? 'selected' : ''}>IMAP (Gmail 앱 비밀번호 / Office365)</option>
            </select>
          </label>
        </div>

        <div id="ib-outlook-box" style="${em.mode === 'outlook' ? '' : 'display:none;'}margin-bottom:6px;">
          <div style="display:grid;grid-template-columns:1.3fr 0.7fr;gap:8px;">
            <label>Outlook 받은 편지함 하위 폴더명
              <input id="ib-ol-folder" type="text" value="${esc(em.outlook_folder || 'IB_Research')}" placeholder="IB_Research">
            </label>
            <label>최근 조회 일수
              <input id="ib-em-days-ol" type="number" min="1" max="30" value="${Number(em.lookback_days || 3)}">
            </label>
          </div>
          <div class="muted" style="font-size:11px;margin-top:4px;">Outlook 규칙으로 외사 리포트 메일을 받은 편지함 아래 <code>IB_Research</code> 폴더로 이동시켜 두면 첨부 PDF를 자동 수집합니다.</div>
        </div>

        <div id="ib-imap-box" style="${em.mode === 'outlook' ? 'display:none;' : ''}">
          <div style="display:grid;grid-template-columns:1.2fr 0.5fr 1fr;gap:8px;margin-bottom:6px;">
            <label>IMAP 서버
              <input id="ib-imap-host" type="text" value="${esc(em.imap_host || 'imap.gmail.com')}">
            </label>
            <label>포트
              <input id="ib-imap-port" type="number" value="${Number(em.imap_port || 993)}">
            </label>
            <label>폴더 / Gmail 라벨명
              <input id="ib-imap-folder" type="text" value="${esc(em.imap_folder || 'IB_Research')}">
            </label>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr 0.6fr;gap:8px;margin-bottom:6px;">
            <label>이메일 아이디
              <input id="ib-imap-user" type="text" value="${esc(em.imap_user || '')}" placeholder="yourname@gmail.com">
            </label>
            <label>앱 비밀번호 ${em.has_imap_password ? '(변경 시 입력)' : ''}
              <input id="ib-imap-pass" type="password" placeholder="${em.has_imap_password ? '기존 비밀번호 유지 중' : '16자리 앱 비밀번호'}">
            </label>
            <label>최근 조회 일수
              <input id="ib-em-days-imap" type="number" min="1" max="30" value="${Number(em.lookback_days || 3)}">
            </label>
          </div>
          <label>허용 발신 도메인 (쉼표 구분 · 비워두면 폴더 내 전체 PDF 수집)
            <textarea id="ib-em-wl" rows="2" style="font-family:monospace;font-size:11.2px;">${esc(wlStr)}</textarea>
          </label>
        </div>
      </details>

      ${
        logs.length
          ? `<details style="border:1px solid var(--line);border-radius:9px;padding:7px 11px;background:var(--panel);margin-bottom:8px;">
              <summary style="cursor:pointer;font-size:11.8px;font-weight:700;color:var(--muted);">최근 자동 처리 로그 (${logs.length}건)</summary>
              <div style="max-height:150px;overflow:auto;margin-top:6px;font-size:11.3px;font-family:monospace;">
                ${logs
                  .slice(0, 15)
                  .map(
                    (lg) => `<div style="padding:3px 0;border-bottom:1px dashed var(--line);color:${lg.status === 'error' ? '#dc2626' : lg.status === 'duplicate' ? 'var(--muted)' : '#0f766e'};">
                      [${esc(String(lg.at || '').slice(5, 16).replace('T', ' '))}] <b>${esc(String(lg.status || '').toUpperCase())}</b> · ${esc(lg.house || lg.file || '')} ${esc(lg.title || lg.error || '')} ${lg.trades ? `(Trade ${lg.trades})` : ''}
                    </div>`
                  )
                  .join('')}
              </div>
            </details>`
          : ''
      }

      <div id="ib-cfg-err" class="form-error" ${errMsg ? '' : 'hidden'} style="margin-bottom:8px;">${esc(errMsg)}</div>
      <div class="dialog-actions" style="justify-content:flex-end;gap:8px;">
        <button type="button" id="ib-cfg-close" class="btn">닫기</button>
        <button type="submit" id="ib-cfg-save" class="btn primary">설정 저장</button>
      </div>
    </form>`;

    $('#ib-cfg-close').onclick = () => d.close();
    $('#ib-em-mode').onchange = () => {
      const m = $('#ib-em-mode').value;
      $('#ib-outlook-box').style.display = m === 'outlook' ? '' : 'none';
      $('#ib-imap-box').style.display = m === 'outlook' ? 'none' : '';
    };
    $('#ib-scan-now').onclick = async () => {
      const btn = $('#ib-scan-now');
      btn.disabled = true;
      btn.textContent = '스캔 및 Gemini 요약 중...';
      try {
        const resp = await fetch('/api/ib-ingest/scan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ include_email: true }),
        });
        const j = await resp.json();
        if (!resp.ok) throw new Error(j.error || 'HTTP ' + resp.status);
        const proc = j?.inbox?.processed || 0;
        const emDl = j?.email?.downloaded || 0;
        ctx.toast(`스캔 완료! 메일 첨부 ${emDl}건 수신 · PDF ${proc}건 처리`);
        catalog = null;
        renderForm(j.status || st, '');
        renderResearch($('#view'), true);
      } catch (e) {
        $('#ib-cfg-err').textContent = e.message || '스캔 실패';
        $('#ib-cfg-err').hidden = false;
      } finally {
        btn.disabled = false;
        btn.textContent = '▶ 지금 즉시 스캔 (메일 + 폴더)';
      }
    };
    $('#ib-cfg-form').onsubmit = async (e) => {
      e.preventDefault();
      const btn = $('#ib-cfg-save');
      btn.disabled = true;
      btn.textContent = '저장 중...';
      try {
        const mode = $('#ib-em-mode').value;
        const payload = {
          gemini_api_key: $('#ib-gemini-key').value.trim(),
          gemini_model: $('#ib-gemini-model').value,
          inbox_dir: $('#ib-inbox-dir').value.trim(),
          auto_sync_github: $('#ib-auto-sync').checked,
          delete_original_pdf: $('#ib-del-pdf').checked,
          archive_original_pdf: !$('#ib-del-pdf').checked,
          email: {
            enabled: $('#ib-em-enabled').checked,
            mode,
            outlook_folder: $('#ib-ol-folder').value.trim() || 'IB_Research',
            imap_host: $('#ib-imap-host').value.trim() || 'imap.gmail.com',
            imap_port: Number($('#ib-imap-port').value || 993),
            imap_folder: $('#ib-imap-folder').value.trim() || 'IB_Research',
            imap_user: $('#ib-imap-user').value.trim(),
            imap_password: $('#ib-imap-pass').value.trim(),
            lookback_days: Number((mode === 'outlook' ? $('#ib-em-days-ol').value : $('#ib-em-days-imap').value) || 3),
            sender_whitelist: $('#ib-em-wl').value,
          },
        };
        const resp = await fetch('/api/ib-ingest/config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const j = await resp.json();
        if (!resp.ok) throw new Error(j.error || 'HTTP ' + resp.status);
        ctx.toast('IB 자동수집 설정을 저장했습니다. 백그라운드 감시가 즉시 적용됩니다.');
        renderForm(j, '');
      } catch (err) {
        $('#ib-cfg-err').textContent = err.message || '저장 실패';
        $('#ib-cfg-err').hidden = false;
      } finally {
        btn.disabled = false;
        btn.textContent = '설정 저장';
      }
    };
  };

  renderLoading();
  d.showModal();
  fetch('/api/ib-ingest/status', { cache: 'no-store' })
    .then((r) => r.json())
    .then((j) => {
      if (j && j.ok) renderForm(j, '');
      else renderForm({}, j?.error || '설정 조회 실패');
    })
    .catch((err) => renderForm({}, '설정 조회 실패: ' + err.message));
}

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
      d.innerHTML = `<div style="width:100%;box-sizing:border-box;">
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
            ctx.toast('팀원 리서치 초대 링크를 복사했습니다!');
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

    const connected = Boolean(st.hasWriteKey);
    const browserInvite = connected && syncApi ? syncApi.buildShareInviteFromBrowser() : null;
    d.innerHTML = `<form id="res-sync-connect-form" style="width:100%;box-sizing:border-box;">
      <div class="eyebrow">TEAM CLOUD RESEARCH UPLOAD</div>
      <h2 style="margin:2px 0 8px;">${connected ? '팀 공유 업로드 연결됨' : '팀 공유 리서치 업로드 연결'}</h2>
      ${
        connected
          ? `<div style="padding:11px 13px;border-radius:9px;background:rgba(13,148,136,0.09);border:1px solid rgba(13,148,136,0.34);font-size:12.5px;margin-bottom:12px;">
              <b style="color:#0f766e;">● 실시간 팀 공유 업로드 활성화됨</b> (${esc(st.owner)}/${esc(st.repo)} · <code>research</code>)<br>
              <span class="muted" style="font-size:11.5px;">지금 이 PC에서 업로드·수정·즐겨찾기하는 모든 리서치 자료가 전 팀원에게 즉시 공유됩니다.</span>
            </div>
            <label style="display:block;margin-bottom:10px;font-size:12px;">내 기본 작성자 / 팀원명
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
              이후부터 이 PC에서 바로 자료를 업로드해 전 팀원과 실시간 공유할 수 있습니다.
            </p>
            <label style="display:block;margin-bottom:10px;font-size:12px;">팀 초대 링크 또는 동기화 코드 *
              <textarea id="res-sync-key-input" rows="3" placeholder="https://heesung1987-maker.github.io/fitd-desk/index.html#research&sync_key=..." required></textarea>
            </label>
            <label style="display:block;margin-bottom:10px;font-size:12px;">내 이름 / 작성자명 (선택)
              <input id="res-sync-author" type="text" value="${esc(curAuthor)}" placeholder="예: 홍길동">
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
        ctx.toast('팀 공유 리서치 업로드에 연결되었습니다!');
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

async function openResearchModal(existingItem = null, presetKey = null) {
  const d = $('#position-dialog');
  if (!d) return;
  const isEdit = Boolean(existingItem);
  const preset = presetKey && TEMPLATES[presetKey] ? TEMPLATES[presetKey] : null;
  const defaultCat = activeCat !== 'ALL' ? activeCat : 'IB';
  const defaultSubMap = { IB: 'Rates', DAILY: 'Daily', PREVIEW: 'Preview', REVIEW: 'Review', OUTLOOK: 'Outlook', NOTE: 'Note' };
  const savedAuth = getSavedAuthor();

  let preloadedMd = existingItem?.body_md || '';
  if (isEdit && !preloadedMd && (existingItem.md_url || existingItem.remote_md_url)) {
    preloadedMd = await fetchItemMarkdown(existingItem);
  }

  const init = existingItem
    ? Object.assign({}, existingItem, { body_md: preloadedMd })
    : (preset || {
        category: defaultCat,
        sub_category: defaultSubMap[defaultCat] || 'Rates',
        event_type: defaultCat === 'DAILY' ? 'DAILY' : (defaultCat === 'OUTLOOK' ? 'OUTLOOK' : 'ETC'),
        title: '',
        date: todayKst(),
        event_date: '',
        house: defaultCat === 'IB' ? '' : 'FITD Desk',
        author: savedAuth || 'FITD Desk',
        stance: 'NEUTRAL',
        tags: '',
        summary: '',
        consensus: '',
        house_view: '',
        scenarios: { hawkish: '', base: '', dovish: '' },
        body_md: '',
        pinned: false,
      });

  const syncSt = window.fitdSharedSync ? window.fitdSharedSync.getStatus() : { isLocalServer: true, hasWriteKey: false };
  const isCloudReadOnly = !syncSt.isLocalServer && !syncSt.hasWriteKey;

  let uploadedFile = null;
  let fileReadPromise = null;

  const tagsStr = Array.isArray(init.tags) ? init.tags.join(', ') : (init.tags || '');
  const sc = init.scenarios || { hawkish: '', base: '', dovish: '' };
  const showEventDetailsOpen = init.category === 'PREVIEW' || init.category === 'REVIEW' || Boolean(init.consensus || init.house_view || sc.hawkish || sc.base || sc.dovish);
  const showBodyOpen = Boolean(init.body_md) || Boolean(presetKey);

  d.innerHTML = `<form id="res-upload-form" style="width:100%;max-width:100%;box-sizing:border-box;">
    <style>
      #res-upload-form * { box-sizing: border-box; }
      #res-upload-form label { margin: 0; font-size: 11.8px; font-weight: 700; color: var(--muted); }
      #res-upload-form input[type="text"],
      #res-upload-form input[type="date"],
      #res-upload-form select,
      #res-upload-form textarea { padding: 6px 9px; margin-top: 3px; font-size: 12.5px; }
      #res-upload-form .dialog-actions { position: static; margin-top: 10px; padding: 6px 0 0; }
    </style>

    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
      <div style="display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;">
        <h2 style="margin:0;font-size:17px;">${isEdit ? '리서치 자료 수정' : '리서치 / 외사 IB 자료 업로드'}</h2>
        ${
          !isCloudReadOnly
            ? `<span style="font-size:11px;font-weight:700;color:#0f766e;">● ${syncSt.isLocalServer ? '데스크 서버' : '팀 공유 클라우드'} 연결됨</span>`
            : ''
        }
      </div>
      ${
        !isEdit
          ? `<div style="display:flex;gap:4px;flex-wrap:wrap;">
              <button type="button" class="btn quiet res-tpl-btn" data-tpl="IB_REPORT" style="padding:2px 7px;font-size:11px;color:#0f766e;border-color:rgba(13,148,136,0.45);">IB</button>
              <button type="button" class="btn quiet res-tpl-btn" data-tpl="DAILY_REPORT" style="padding:2px 7px;font-size:11px;">Daily</button>
              <button type="button" class="btn quiet res-tpl-btn" data-tpl="FOMC_PREVIEW" style="padding:2px 7px;font-size:11px;">FOMC</button>
              <button type="button" class="btn quiet res-tpl-btn" data-tpl="CPI_PREVIEW" style="padding:2px 7px;font-size:11px;">CPI</button>
              <button type="button" class="btn quiet res-tpl-btn" data-tpl="NFP_PREVIEW" style="padding:2px 7px;font-size:11px;">NFP</button>
              <button type="button" class="btn quiet res-tpl-btn" data-tpl="EVENT_REVIEW" style="padding:2px 7px;font-size:11px;">리뷰</button>
              <button type="button" class="btn quiet res-tpl-btn" data-tpl="OUTLOOK_NEW" style="padding:2px 7px;font-size:11px;">전망</button>
            </div>`
          : ''
      }
    </div>

    ${
      isCloudReadOnly
        ? `<div style="padding:7px 10px;border-radius:8px;background:rgba(217,119,6,0.11);border:1px solid rgba(217,119,6,0.36);margin-bottom:8px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;font-size:11.5px;">
            <span style="color:#b45309;"><b>팀 공유 미연결:</b> 초대 키를 1회 연결하면 팀원 전체에 즉시 공유됩니다.</span>
            <button type="button" id="res-modal-connect" class="btn primary" style="padding:3px 9px;font-size:11px;margin:0;">팀 공유 연결</button>
          </div>`
        : ''
    }

    <!-- COMPACT FILE DROP ZONE -->
    <div id="res-dropzone" style="border:1.5px dashed var(--line);border-radius:9px;padding:9px 12px;background:var(--panel2);margin-bottom:8px;display:flex;justify-content:space-between;align-items:center;gap:10px;cursor:pointer;">
      <div style="font-size:12px;flex:1;min-width:0;">
        <div id="res-file-label" style="font-weight:700;color:var(--ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${existingItem?.file_name ? `현재 첨부: ${esc(existingItem.file_name)} (새 파일 선택 시 교체)` : '파일 드래그 또는 클릭하여 첨부 (외사 IB PDF · 데일리 PDF · PPTX · MD · HTML)'}</div>
        <div id="res-file-sub" class="muted" style="font-size:10.8px;margin-top:1px;">외사 IB PDF를 드롭하면 Gemini AI로 KIS 스타일 한글 요약(원문 미저장)을 자동 생성할 수 있습니다</div>
      </div>
      <button type="button" id="res-pick-btn" class="btn primary" style="padding:5px 11px;font-size:11.5px;margin:0;flex-shrink:0;">파일 선택</button>
      <input id="res-file-input" type="file" accept=".pdf,.pptx,.ppt,.md,.markdown,.html,.htm,.txt,.png,.jpg,.jpeg,.webp,.docx,.xlsx" style="display:none;">
    </div>

    ${
      syncSt.isLocalServer && !isEdit
        ? `<div id="res-ib-ai-bar" style="padding:8px 11px;border-radius:9px;background:rgba(13,148,136,0.08);border:1px solid rgba(13,148,136,0.34);margin-bottom:10px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <label style="display:inline-flex;align-items:center;gap:7px;font-size:12px;font-weight:800;color:#0f766e;cursor:pointer;">
              <input id="res-ib-ai-mode" type="checkbox" style="width:auto;margin:0;" ${init.category === 'IB' ? 'checked' : ''}>
              ✦ 외사 IB AI 자동요약 모드 (Gemini · KIS 스타일 한글 MD + 트레이드/전망 추출 · 원문 PDF 미저장)
            </label>
            <span class="muted" style="font-size:10.8px;">PDF만 첨부하고 등록 누르면 제목·하우스·요약 자동 생성</span>
          </div>`
        : ''
    }

    <!-- ROW 1: 4 METADATA COLUMNS -->
    <div style="display:grid;grid-template-columns:1fr 0.95fr 1.15fr 1.1fr;gap:8px;">
      <label>구분 (탭)
        <select id="res-cat">
          <option value="IB" ${init.category === 'IB' ? 'selected' : ''}>IB (외사 IB 리포트)</option>
          <option value="DAILY" ${init.category === 'DAILY' ? 'selected' : ''}>Daily (데일리)</option>
          <option value="PREVIEW" ${init.category === 'PREVIEW' ? 'selected' : ''}>Preview (프리뷰)</option>
          <option value="REVIEW" ${init.category === 'REVIEW' ? 'selected' : ''}>Review (리뷰)</option>
          <option value="OUTLOOK" ${init.category === 'OUTLOOK' ? 'selected' : ''}>Outlook (전망)</option>
          <option value="NOTE" ${init.category === 'NOTE' ? 'selected' : ''}>Note (메모)</option>
        </select>
      </label>
      <label>Category (배지)
        <select id="res-subcat">
          ${SUBCAT_OPTIONS.map((scOpt) => `<option value="${scOpt}" ${(init.sub_category || defaultSubMap[init.category] || 'Rates') === scOpt ? 'selected' : ''}>${scOpt}</option>`).join('')}
        </select>
      </label>
      <label>House (발행사·출처)
        <input id="res-house" type="text" list="res-house-list" value="${esc(init.house || init.author || 'FITD Desk')}" placeholder="Bank of America, Goldman Sachs">
        <datalist id="res-house-list">
          ${HOUSE_SUGGESTIONS.map((h) => `<option value="${esc(h)}"></option>`).join('')}
        </datalist>
      </label>
      <label>Published (발행일)
        <input id="res-date" type="date" value="${esc(init.date || todayKst())}" required>
      </label>
    </div>

    <!-- ROW 2: TITLE + TAGS + AUTHOR -->
    <div style="margin-top:8px;display:grid;grid-template-columns:2fr 1fr 0.9fr;gap:8px;">
      <label>Title (리포트 제목) *
        <input id="res-title" type="text" value="${esc(init.title || '')}" placeholder="AI 자동요약 시 비워두셔도 PDF에서 자동 추출됩니다" ${syncSt.isLocalServer && !isEdit && init.category === 'IB' ? '' : 'required'}>
      </label>
      <label>태그 (쉼표 구분)
        <input id="res-tags" type="text" value="${esc(tagsStr)}" placeholder="UST, FX, FOMC">
      </label>
      <label>업로더 / 작성자
        <input id="res-author" type="text" value="${esc(init.author || savedAuth || 'FITD Desk')}" placeholder="FITD Desk">
      </label>
    </div>

    <!-- ROW 3: COMPACT 1-LINE SUMMARY -->
    <div style="margin-top:8px;">
      <label>핵심 요약 (선택 · 리스트 미리보기용)
        <input id="res-summary" type="text" value="${esc(init.summary || '')}" placeholder="핵심 내용 1줄 요약 (AI 자동요약 또는 PDF만 올릴 경우 비워두세요)">
      </label>
    </div>

    <!-- COLLAPSIBLE DETAILS: MARKDOWN BODY & PREVIEW/REVIEW SCENARIOS -->
    <details id="res-body-details" ${showBodyOpen ? 'open' : ''} style="margin-top:8px;border:1px solid var(--line);border-radius:8px;padding:6px 10px;background:var(--panel2);">
      <summary style="cursor:pointer;font-size:11.8px;font-weight:700;color:var(--ink);">본문 / Markdown 요약 작성 (선택 · KIS 스타일 MD 지원)</summary>
      <textarea id="res-body" rows="6" style="font-family:monospace;font-size:12px;margin-top:6px;" placeholder="## 핵심 요약&#10;- 불릿 포인트&#10;&#10;## 트레이드 아이디어&#10;- **USDCHF / 매수 / 목표 ...**">${esc(init.body_md || '')}</textarea>
    </details>

    <details id="res-ev-details" ${showEventDetailsOpen ? 'open' : ''} style="margin-top:6px;border:1px solid var(--line);border-radius:8px;padding:6px 10px;background:var(--panel2);">
      <summary style="cursor:pointer;font-size:11.8px;font-weight:700;color:var(--ink);">이벤트 프리뷰 · 리뷰 상세 항목 (컨센서스 · 당사뷰 · 시나리오 · 스탠스)</summary>
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;margin-top:8px;">
        <label>이벤트 / 테마
          <select id="res-ev">
            ${['DAILY', 'FOMC', 'CPI', 'NFP', 'PCE', 'ECB', 'BOE', 'BOJ', 'BOK', 'GDP', 'OUTLOOK', 'ETC']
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
      <div style="margin-top:6px;display:grid;grid-template-columns:1fr 1fr;gap:8px;">
        <label>시장 컨센서스 / 기준치
          <input id="res-cons" type="text" value="${esc(init.consensus || '')}" placeholder="예: Core CPI +0.3% MoM">
        </label>
        <label>당사 뷰 / 핵심 판단
          <input id="res-view" type="text" value="${esc(init.house_view || '')}" placeholder="예: 주거비 둔화 지연 → 소폭 상방">
        </label>
      </div>
      <div style="margin-top:6px;display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;">
        <label style="color:#b91c1c;">매파 서프라이즈
          <textarea id="res-sc-hawk" rows="2">${esc(sc.hawkish || '')}</textarea>
        </label>
        <label style="color:#1d4ed8;">컨센서스 부합 (Base)
          <textarea id="res-sc-base" rows="2">${esc(sc.base || '')}</textarea>
        </label>
        <label style="color:#0f766e;">비둘기 서프라이즈
          <textarea id="res-sc-dove" rows="2">${esc(sc.dovish || '')}</textarea>
        </label>
      </div>
    </details>

    <div id="res-form-err" class="form-error" hidden style="margin-top:8px;"></div>
    <div class="dialog-actions" style="justify-content:space-between;align-items:center;">
      <label style="display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:700;color:var(--ink);cursor:pointer;">
        <input id="res-pin" type="checkbox" style="width:auto;margin:0;" ${init.pinned ? 'checked' : ''}> ★ 중요 표시 (추천)
      </label>
      <div style="display:flex;gap:8px;">
        <button type="button" id="res-cancel" class="btn">취소</button>
        <button type="submit" id="res-submit" class="btn primary">${isEdit ? '수정 저장' : '리서치 등록 및 팀 공유'}</button>
      </div>
    </div>
  </form>`;

  const modalConnBtn = $('#res-modal-connect');
  if (modalConnBtn) {
    modalConnBtn.onclick = () => {
      d.close();
      openTeamResearchSyncDialog(() => openResearchModal(existingItem, presetKey));
    };
  }

  const aiChk = $('#res-ib-ai-mode');
  const syncAiTitleReq = () => {
    const tEl = $('#res-title');
    if (tEl && aiChk) {
      if (aiChk.checked) tEl.removeAttribute('required');
      else tEl.setAttribute('required', 'required');
    }
  };
  if (aiChk) aiChk.onchange = syncAiTitleReq;

  $('#res-cat').onchange = () => {
    const c = $('#res-cat').value;
    const mapped = defaultSubMap[c];
    if (mapped) $('#res-subcat').value = mapped;
    if (aiChk) {
      aiChk.checked = c === 'IB';
      syncAiTitleReq();
    }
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
        if (aiChk && ext === 'pdf' && aiChk.checked) {
          sub.textContent = '등록을 누르면 Gemini AI가 KIS 스타일 한글 요약·트레이드 아이디어를 추출하고 원문 PDF는 저장하지 않습니다.';
        } else {
          sub.textContent = '등록 버튼을 누르면 팀 클라우드에 즉시 공유됩니다.';
        }
        if (!$('#res-title').value.trim() && !(aiChk && aiChk.checked && ext === 'pdf')) {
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
      if (t.body_md && $('#res-body-details')) $('#res-body-details').open = true;
      if ((t.category === 'PREVIEW' || t.category === 'REVIEW') && $('#res-ev-details')) $('#res-ev-details').open = true;
      if (aiChk) {
        aiChk.checked = t.category === 'IB';
        syncAiTitleReq();
      }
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

      // IB AI Auto-Summarize mode (localhost + PDF + checkbox ON)
      if (!isEdit && aiChk && aiChk.checked && uploadedFile && /\.pdf$/i.test(uploadedFile.file_name || '')) {
        btn.textContent = 'Gemini AI 한글 요약 · 트레이드 아이디어 추출 중 (15~40초)...';
        const resp = await fetch('/api/ib-ingest/pdf', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            file_name: uploadedFile.file_name,
            file_b64: uploadedFile.file_b64,
            overwrite: false,
          }),
        });
        const j = await resp.json();
        if (!resp.ok || !j.ok) throw new Error(j.error || 'Gemini AI 요약 실패');
        d.close();
        if (j?.item?.id) {
          expandedId = j.item.id;
          activeViewMode = 'feed';
          currentPage = 1;
        }
        catalog = null;
        mdContentCache.clear();
        const it = j.item || {};
        ctx.toast(
          j.duplicate
            ? `이미 등록된 리포트입니다: [${it.house}] ${it.title}`
            : `IB AI 요약 완료! [${it.house}] ${it.title} (${j.elapsed_sec || 0}초 · 원문 미저장)`
        );
        await renderResearch($('#view'), true);
        return;
      }

      const titleVal = $('#res-title').value.trim();
      if (!titleVal) throw new Error('리포트 제목을 입력하세요.');

      const authorVal = $('#res-author').value.trim() || 'FITD Desk';
      saveAuthor(authorVal);
      btn.textContent = uploadedFile ? '업로드 및 팀 클라우드 반영 중...' : '팀 클라우드에 저장 중...';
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
        title: titleVal,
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
      if (res?.item?.id) expandedId = res.item.id;
      catalog = null;
      mdContentCache.clear();
      ctx.toast(isEdit ? '리서치 자료를 수정했습니다.' : '리서치 자료를 등록했습니다.');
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
  d.innerHTML = `<div style="width:100%;box-sizing:border-box;">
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
  // 1) Lazy-load external .md summaries for expanded accordion items
  container.querySelectorAll('[data-lazy-md-id]').forEach(async (holder) => {
    const iid = holder.dataset.lazyMdId;
    const allItems = Array.isArray(catalog?.items) ? catalog.items : [];
    const item = allItems.find((x) => x.id === iid);
    if (!item) return;
    try {
      const mdText = await fetchItemMarkdown(item);
      if (!holder.isConnected) return;
      if (mdText && mdText.trim()) {
        holder.innerHTML = renderMarkdown(mdText);
      } else {
        holder.innerHTML = `<div class="muted" style="font-size:12.5px;">작성된 마크다운 요약 본문이 없습니다.</div>`;
      }
    } catch (e) {
      if (!holder.isConnected) return;
      holder.innerHTML = `<div class="muted" style="font-size:12.5px;">요약 본문을 불러오지 못했습니다 (${esc(e.message)}).</div>`;
    }
  });

  // 2) Render PDFs via self-hosted PDF.js <canvas>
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
      holder.innerHTML = `<div style="padding:24px 18px;text-align:center;font-size:12.5px;color:var(--muted);line-height:1.6;">
        ${isDrm ? '<b>사내 보안(DRM) 암호화 PDF입니다.</b> 상단 다운로드 버튼으로 열어주세요.' : `PDF 미리보기 실패 (${esc(msg)}).`}
      </div>`;
    }
  });

  // 3) Render remote HTML via iframe srcdoc
  container.querySelectorAll('[data-remote-html]').forEach(async (holder) => {
    const rawUrl = holder.dataset.remoteHtml;
    const height = holder.dataset.frameHeight || '720px';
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
      holder.innerHTML = `<div style="padding:20px;text-align:center;font-size:12.5px;color:var(--muted);">HTML 로드 실패 (${esc(e.message)}).</div>`;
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

function renderExpandedDrawer(item, idxInFiltered, totalFiltered) {
  const cm = CAT_META[item.category] || CAT_META.NOTE;
  const subLabel = item.sub_category || cm.label;
  const subStyle = SUBCAT_STYLE[subLabel] || cm;
  const sm = STANCE_META[item.stance] || STANCE_META.NEUTRAL;
  const sc = item.scenarios || {};
  const hasScenarios = Boolean(sc.hawkish || sc.base || sc.dovish);
  const ftype = String(item.file_type || 'note').toLowerCase();
  const isDailyPdf = item.category === 'DAILY' && ftype === 'pdf';
  const furl = getEffectiveFileUrl(item);
  const isRemoteRaw = /^https:\/\/raw\.githubusercontent\.com\//i.test(furl);
  const hasLazyMd = Boolean(getEffectiveMdUrl(item)) && !item.body_md;
  const hasInlineMd = Boolean(item.body_md && String(item.body_md).trim());
  const trades = Array.isArray(item.trade_ideas) ? item.trade_ideas : [];
  const forecasts = Array.isArray(item.forecasts) ? item.forecasts : [];

  const metaParts = [
    item.house || item.author || 'FITD Desk',
    subLabel,
    item.date || '—',
    item.source_pages ? `원문 ${item.source_pages}p` : '',
    item.source_type === 'ib_summary' ? '요약 전용 (원문 미보관)' : '',
  ].filter(Boolean);

  let fileViewerHtml = '';
  if (furl) {
    if (ftype === 'html') {
      fileViewerHtml = `<div style="border:1px solid var(--line);border-radius:10px;overflow:hidden;background:#fff;margin-top:10px;">
        <div style="padding:7px 12px;background:var(--panel2);border-bottom:1px solid var(--line);display:flex;justify-content:space-between;align-items:center;font-size:11.5px;">
          <span><b>HTML 리포트 뷰어</b> · <code>${esc(item.file_name || furl)}</code></span>
          <a href="${esc(furl)}" target="_blank" rel="noopener" class="btn quiet" style="padding:3px 9px;font-size:11px;text-decoration:none;">새 탭 전체화면 ↗</a>
        </div>
        ${
          isRemoteRaw
            ? `<div data-remote-html="${esc(furl)}" data-frame-height="720px" data-frame-title="${esc(item.title)}" style="padding:28px;text-align:center;color:var(--muted);font-size:12px;">HTML 리포트를 불러오는 중...</div>`
            : `<iframe src="${esc(furl)}" title="${esc(item.title)}" style="width:100%;height:720px;border:0;display:block;background:#fff;"></iframe>`
        }
      </div>`;
    } else if (ftype === 'pdf') {
      fileViewerHtml = `<div style="border:1px solid var(--line);border-radius:10px;overflow:hidden;background:var(--panel2);margin-top:10px;">
        <div style="padding:7px 12px;border-bottom:1px solid var(--line);display:flex;justify-content:space-between;align-items:center;font-size:11.5px;flex-wrap:wrap;gap:6px;">
          <span><b>PDF 인라인 뷰어</b> · <code>${esc(item.file_name)}</code> ${fmtSize(item.file_size)} <span id="res-pdf-page-info" class="muted" style="margin-left:6px;"></span></span>
          <div style="display:flex;gap:5px;align-items:center;">
            <button type="button" class="btn quiet res-pdf-zoom" data-delta="-0.2" style="padding:2px 8px;font-size:12px;" title="축소">−</button>
            <button type="button" class="btn quiet res-pdf-zoom" data-delta="0.2" style="padding:2px 8px;font-size:12px;" title="확대">+</button>
            <button type="button" class="btn quiet res-dl-btn" data-url="${esc(furl)}" data-fname="${esc(item.file_name || 'report.pdf')}" style="padding:3px 9px;font-size:11px;">↓ 다운로드</button>
          </div>
        </div>
        <div data-pdf-canvas-url="${esc(furl)}" style="max-height:760px;overflow:auto;background:rgba(15,23,42,0.06);min-height:220px;">
          <div style="padding:32px;text-align:center;color:var(--muted);font-size:12px;">PDF 페이지를 화면에 그리는 중...</div>
        </div>
      </div>`;
    } else if (ftype === 'image') {
      fileViewerHtml = `<div style="border:1px solid var(--line);border-radius:10px;padding:12px;background:var(--panel2);text-align:center;margin-top:10px;">
        <img src="${esc(furl)}" alt="${esc(item.title)}" style="max-width:100%;max-height:660px;border-radius:8px;">
      </div>`;
    } else if (ftype !== 'md' && ftype !== 'txt') {
      fileViewerHtml = `<div style="border:1px solid var(--line);border-radius:10px;padding:12px 14px;background:var(--panel2);display:flex;justify-content:space-between;align-items:center;margin-top:10px;">
        <span style="font-size:12.5px;"><b>첨부 파일:</b> ${esc(item.file_name)} (${esc(ftype.toUpperCase())})</span>
        <button type="button" class="btn primary res-dl-btn" data-url="${esc(furl)}" data-fname="${esc(item.file_name || 'attachment')}" style="padding:5px 11px;font-size:11.5px;">↓ 다운로드</button>
      </div>`;
    }
  }

  const tradesBox = trades.length
    ? `<div style="margin:10px 0;padding:10px 13px;border-radius:9px;background:rgba(15,118,110,0.06);border:1px solid rgba(13,148,136,0.28);">
        <div style="font-size:11px;font-weight:900;color:#0f766e;margin-bottom:6px;letter-spacing:0.03em;">EXTRACTED TRADE IDEAS (${trades.length}건)</div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;">
          ${trades
            .map((t) => {
              const ds = DIR_STYLE[String(t.direction || 'NEUTRAL').toUpperCase()] || DIR_STYLE.NEUTRAL;
              return `<div style="padding:5px 9px;border-radius:7px;background:var(--panel);border:1px solid var(--line);font-size:11.8px;line-height:1.45;">
                ${badge(t.direction || 'CALL', ds)} <b style="margin-left:3px;">${esc(t.asset)}</b>
                ${t.target ? `<span class="muted"> · 목표 <b>${esc(t.target)}</b></span>` : ''}
                ${t.horizon ? `<span class="muted"> (${esc(t.horizon)})</span>` : ''}
              </div>`;
            })
            .join('')}
        </div>
      </div>`
    : '';

  const forecastsBox = forecasts.length
    ? `<div style="margin:8px 0 10px;display:flex;flex-wrap:wrap;gap:6px;align-items:center;">
        <span class="muted" style="font-size:11px;font-weight:800;">주요 전망치:</span>
        ${forecasts
          .slice(0, 10)
          .map(
            (fc) => `<span style="padding:2px 8px;border-radius:6px;background:var(--panel2);border:1px solid var(--line);font-size:11.3px;font-family:monospace;">
              <b>${esc(fc.metric)}</b> ${esc(fc.value)}${fc.horizon ? ` <span class="muted">(${esc(fc.horizon)})</span>` : ''}
            </span>`
          )
          .join('')}
      </div>`
    : '';

  return `<tr class="res-sum-row" data-sum-id="${esc(item.id)}">
    <td colspan="8" style="padding:0;background:var(--panel2);border-bottom:2px solid var(--line);">
      <div style="padding:16px 22px 18px;max-width:1060px;margin:0 auto;">
        <!-- KIS-STYLE META HEADER BAR -->
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;padding-bottom:10px;border-bottom:1px solid var(--line);margin-bottom:12px;">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:12px;color:var(--muted);">
            <b style="color:var(--ink);">${esc(metaParts.join(' · '))}</b>
            ${item.stance && item.stance !== 'NEUTRAL' ? badge(sm.label, sm) : ''}
            ${(item.tags || []).slice(0, 6).map((t) => `<span style="font-size:11px;color:#3b82f6;">#${esc(t)}</span>`).join(' ')}
          </div>
          <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;">
            ${hasLazyMd || hasInlineMd ? `<button type="button" class="btn quiet res-md-print-btn" data-id="${esc(item.id)}" style="padding:3px 9px;font-size:11.3px;color:#0f766e;border-color:rgba(13,148,136,0.45);">MD 출력</button>` : ''}
            ${hasLazyMd || hasInlineMd ? `<button type="button" class="btn quiet res-md-copy-btn" data-id="${esc(item.id)}" style="padding:3px 9px;font-size:11.3px;">복사</button>` : ''}
            ${furl ? `<button type="button" class="btn quiet res-dl-btn" data-url="${esc(furl)}" data-fname="${esc(item.file_name || 'document')}" style="padding:3px 9px;font-size:11.3px;">↓ 파일</button>` : ''}
            ${!isDailyPdf && (ftype === 'pptx' || ftype === 'pdf') && !item._browser_local ? `<button type="button" class="btn quiet" id="res-analyze-btn" data-id="${esc(item.id)}" style="padding:3px 9px;font-size:11.3px;">${item.analysis ? '재분석' : '차트분석'}</button>` : ''}
            <button type="button" class="btn quiet" id="res-edit-btn" data-id="${esc(item.id)}" style="padding:3px 9px;font-size:11.3px;">수정</button>
            ${!item.builtin ? `<button type="button" class="btn quiet" id="res-del-btn" data-id="${esc(item.id)}" style="padding:3px 9px;font-size:11.3px;color:#dc2626;">삭제</button>` : ''}
            <button type="button" class="btn quiet res-collapse-btn" style="padding:3px 8px;font-size:11.3px;" title="접기 (Esc)">✕</button>
          </div>
        </div>

        <!-- STRUCTURED EXTRACTS -->
        ${tradesBox}
        ${forecastsBox}

        <!-- PREVIEW/REVIEW SCENARIOS IF PRESENT -->
        ${
          item.consensus || item.house_view || hasScenarios
            ? `<div style="display:flex;flex-direction:column;gap:8px;margin-bottom:12px;">
                ${
                  item.consensus || item.house_view
                    ? `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px;">
                        <div style="padding:9px 12px;border-radius:8px;background:var(--panel);border:1px solid var(--line);">
                          <div style="font-size:10.5px;font-weight:800;color:var(--muted);">시장 컨센서스</div>
                          <div style="font-size:12.5px;font-weight:700;margin-top:2px;">${esc(item.consensus || '—')}</div>
                        </div>
                        <div style="padding:9px 12px;border-radius:8px;background:rgba(37,99,235,0.06);border:1px solid rgba(37,99,235,0.28);">
                          <div style="font-size:10.5px;font-weight:800;color:#2563eb;">하우스 뷰 / 핵심 판단</div>
                          <div style="font-size:12.5px;font-weight:700;margin-top:2px;">${esc(item.house_view || '—')}</div>
                        </div>
                      </div>`
                    : ''
                }
                ${
                  hasScenarios
                    ? `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:8px;">
                        <div style="padding:8px 11px;border-radius:8px;background:rgba(220,38,38,0.06);border:1px solid rgba(220,38,38,0.25);font-size:12px;"><b style="color:#dc2626;">▲ 매파:</b> ${esc(sc.hawkish || '—')}</div>
                        <div style="padding:8px 11px;border-radius:8px;background:rgba(37,99,235,0.06);border:1px solid rgba(37,99,235,0.25);font-size:12px;"><b style="color:#2563eb;">● 기본:</b> ${esc(sc.base || '—')}</div>
                        <div style="padding:8px 11px;border-radius:8px;background:rgba(13,148,136,0.07);border:1px solid rgba(13,148,136,0.28);font-size:12px;"><b style="color:#0d9488;">▼ 비둘기:</b> ${esc(sc.dovish || '—')}</div>
                      </div>`
                    : ''
                }
              </div>`
            : ''
        }

        <!-- SUMMARY / MARKDOWN BODY -->
        ${
          hasLazyMd
            ? `<div data-lazy-md-id="${esc(item.id)}" style="padding:16px 20px;border-radius:10px;border:1px solid var(--line);background:var(--panel);font-size:13.6px;color:var(--ink);">
                <div class="muted" style="padding:14px;text-align:center;font-size:12.5px;">한글 요약 본문을 불러오는 중...</div>
              </div>`
            : hasInlineMd
            ? `<div style="padding:16px 20px;border-radius:10px;border:1px solid var(--line);background:var(--panel);font-size:13.6px;color:var(--ink);">
                ${renderMarkdown(item.body_md)}
              </div>`
            : item.summary
            ? `<div style="padding:12px 15px;border-radius:9px;background:var(--panel);border-left:4px solid ${subStyle.fg};font-size:13px;line-height:1.65;">
                ${esc(item.summary)}
              </div>`
            : ''
        }

        <!-- AUTO ANALYSIS & ATTACHED FILE VIEWER -->
        ${isDailyPdf ? '' : renderAutoAnalysisView(item)}
        ${fileViewerHtml}

        <!-- KIS-STYLE PREV / NEXT NAVIGATION -->
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:14px;padding-top:10px;border-top:1px solid var(--line);">
          <button type="button" class="btn quiet res-nav-prev" ${idxInFiltered <= 0 ? 'disabled style="opacity:0.4;cursor:not-allowed;"' : ''} style="padding:5px 12px;font-size:12px;">← 이전 리포트</button>
          <span class="muted" style="font-size:11.5px;font-family:monospace;">${idxInFiltered + 1} / ${totalFiltered}</span>
          <button type="button" class="btn quiet res-nav-next" ${idxInFiltered >= totalFiltered - 1 ? 'disabled style="opacity:0.4;cursor:not-allowed;"' : ''} style="padding:5px 12px;font-size:12px;">다음 리포트 →</button>
        </div>
      </div>
    </td>
  </tr>`;
}

function renderResearchTable(filtered) {
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  if (currentPage > totalPages) currentPage = totalPages;
  if (currentPage < 1) currentPage = 1;
  const startIdx = (currentPage - 1) * PAGE_SIZE;
  const pageItems = filtered.slice(startIdx, startIdx + PAGE_SIZE);

  const thSort = (col, label, align = 'left', width = '') => {
    const active = sortCol === col;
    const arrow = active ? (sortDir === 'desc' ? ' ↓' : ' ↑') : '';
    return `<th class="res-sort-th" data-sort="${col}" style="cursor:pointer;user-select:none;text-align:${align};${width ? `width:${width};` : ''}padding:10px 11px;font-size:11.5px;font-weight:700;color:${active ? 'var(--ink)' : 'var(--muted)'};border-bottom:1px solid var(--line);background:var(--panel);position:sticky;top:0;z-index:2;white-space:nowrap;">${label}${arrow}</th>`;
  };

  return `<div class="panel" style="overflow:hidden;margin-bottom:14px;">
    <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 14px;border-bottom:1px solid var(--line);background:var(--panel2);gap:8px;flex-wrap:wrap;">
      <div style="display:flex;align-items:center;gap:8px;font-size:12.2px;">
        <b>리서치 피드</b>
        <span class="muted" style="font-size:11.5px;">${filtered.length.toLocaleString()} reports · 제목을 클릭하면 한글 요약이 펼쳐집니다</span>
        ${starredOnly ? badge('★ 추천만', { bg: 'rgba(245,158,11,0.14)', fg: '#d97706', bd: 'rgba(245,158,11,0.40)' }) : ''}
      </div>
      <div class="muted" style="font-size:11px;">원문 PDF 미보관 · 요약 MD 중심 아카이브</div>
    </div>

    <div class="table-scroll">
      <table style="width:100%;border-collapse:collapse;font-size:13px;">
        <thead>
          <tr>
            ${thSort('no', 'No', 'left', '58px')}
            <th style="width:34px;text-align:center;padding:10px 4px;font-size:12px;color:var(--muted);border-bottom:1px solid var(--line);background:var(--panel);position:sticky;top:0;z-index:2;">★</th>
            ${thSort('received_at', 'Received', 'left', '134px')}
            ${thSort('date', 'Published', 'left', '98px')}
            ${thSort('house', 'House', 'center', '142px')}
            ${thSort('sub_category', 'Category', 'center', '112px')}
            <th style="text-align:left;padding:10px 12px;font-size:11.5px;font-weight:700;color:var(--muted);border-bottom:1px solid var(--line);background:var(--panel);position:sticky;top:0;z-index:2;">Title</th>
            <th style="width:52px;text-align:right;padding:10px 12px 10px 6px;font-size:11.5px;font-weight:700;color:var(--muted);border-bottom:1px solid var(--line);background:var(--panel);position:sticky;top:0;z-index:2;">MD</th>
          </tr>
        </thead>
        <tbody>
          ${
            pageItems.length
              ? pageItems
                  .map((it, localIdx) => {
                    const globalIdx = startIdx + localIdx;
                    const cm = CAT_META[it.category] || CAT_META.NOTE;
                    const subLabel = it.sub_category || cm.label;
                    const subStyle = SUBCAT_STYLE[subLabel] || cm;
                    const isOpen = it.id === expandedId;
                    const fmtTag = formatFileBadge(it);
                    const isMdType = fmtTag === 'MD';
                    const tradeCnt = Array.isArray(it.trade_ideas) ? it.trade_ideas.length : 0;
                    const rowHtml = `<tr class="res-row" data-id="${esc(it.id)}"
                      style="cursor:pointer;border-bottom:1px solid var(--line);transition:background 0.1s;${isOpen ? 'background:rgba(15,118,110,0.08);box-shadow:inset 3px 0 0 #0f766e;' : ''}">
                      <td style="padding:10px 11px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12.2px;font-weight:700;color:#3b82f6;white-space:nowrap;">${it.no || '—'}</td>
                      <td style="padding:10px 4px;text-align:center;">
                        <button type="button" class="res-star-btn" data-id="${esc(it.id)}" title="${it.pinned ? '추천 해제' : '추천 자료 지정'}"
                          style="background:none;border:0;cursor:pointer;font-size:15px;line-height:1;padding:2px 4px;color:${it.pinned ? '#f59e0b' : 'var(--muted)'};opacity:${it.pinned ? '1' : '0.30'};">★</button>
                      </td>
                      <td style="padding:10px 11px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11.8px;color:var(--muted);white-space:nowrap;">${esc(formatReceived(it))}</td>
                      <td style="padding:10px 11px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11.8px;color:var(--muted);white-space:nowrap;">${esc(it.date || '—')}</td>
                      <td style="padding:10px 8px;text-align:center;font-size:12.3px;color:var(--ink);font-weight:600;white-space:nowrap;max-width:155px;overflow:hidden;text-overflow:ellipsis;" title="${esc(it.house || it.author || 'FITD Desk')}">${esc(it.house || it.author || 'FITD Desk')}</td>
                      <td style="padding:10px 8px;text-align:center;white-space:nowrap;">${badge(subLabel, subStyle)}</td>
                      <td style="padding:10px 12px;font-size:13.3px;font-weight:${isOpen ? '800' : '600'};color:var(--ink);line-height:1.38;">
                        <div>
                          <span>${esc(it.title)}</span>
                          ${tradeCnt > 0 ? `<span style="margin-left:6px;font-size:10px;font-weight:800;padding:1px 6px;border-radius:999px;background:rgba(15,118,110,0.12);color:#0f766e;border:1px solid rgba(13,148,136,0.34);vertical-align:middle;">Idea ${tradeCnt}</span>` : ''}
                          ${it.source_pages ? `<span class="muted" style="margin-left:5px;font-size:10.8px;font-weight:500;">${it.source_pages}p</span>` : ''}
                          ${it._browser_local ? `<span style="margin-left:6px;font-size:10px;font-weight:800;padding:1px 6px;border-radius:999px;background:rgba(217,119,6,0.12);color:#b45309;border:1px solid rgba(217,119,6,0.32);vertical-align:middle;">로컬임시</span>` : ''}
                        </div>
                        ${it.summary && !isOpen ? `<div class="muted" style="font-size:11.6px;font-weight:400;margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:680px;">${esc(it.summary)}</div>` : ''}
                      </td>
                      <td style="padding:10px 12px 10px 6px;text-align:right;white-space:nowrap;">
                        ${
                          isMdType
                            ? `<button type="button" class="res-row-md-btn" data-id="${esc(it.id)}" title="요약 MD 출력 형태로 보기"
                                style="cursor:pointer;padding:2px 7px;border-radius:5px;border:1px solid var(--line);background:var(--panel2);font-family:ui-monospace,monospace;font-size:10.8px;font-weight:700;color:var(--muted);">MD</button>`
                            : `<span style="font-family:ui-monospace,monospace;font-size:10.8px;font-weight:700;color:var(--muted);opacity:0.75;">${esc(fmtTag)}</span>`
                        }
                      </td>
                    </tr>`;
                    return isOpen ? rowHtml + renderExpandedDrawer(it, globalIdx, filtered.length) : rowHtml;
                  })
                  .join('')
              : `<tr><td colspan="8" style="padding:36px 16px;text-align:center;color:var(--muted);font-size:12.5px;">
                  조건에 맞는 리서치 자료가 없습니다. <b>[+ 자료 업로드]</b> 또는 <b>[⚙ IB 자동수집]</b>으로 외사 리포트를 추가하세요.
                </td></tr>`
          }
        </tbody>
      </table>
    </div>

    ${
      totalPages > 1
        ? `<div style="display:flex;justify-content:center;align-items:center;gap:12px;padding:11px 14px;border-top:1px solid var(--line);background:var(--panel2);">
            <button type="button" class="btn quiet res-page-prev" ${currentPage <= 1 ? 'disabled style="opacity:0.4;"' : ''} style="padding:4px 11px;font-size:12px;">← 이전</button>
            <span style="font-family:monospace;font-size:12.5px;font-weight:700;">${currentPage} / ${totalPages}</span>
            <button type="button" class="btn quiet res-page-next" ${currentPage >= totalPages ? 'disabled style="opacity:0.4;"' : ''} style="padding:4px 11px;font-size:12px;">다음 →</button>
          </div>`
        : ''
    }
  </div>`;
}

function renderTradeIdeasView(allItems) {
  const flat = [];
  for (const it of allItems) {
    if (!Array.isArray(it.trade_ideas) || !it.trade_ideas.length) continue;
    for (const ti of it.trade_ideas) {
      flat.push({
        ...ti,
        itemId: it.id,
        itemNo: it.no,
        house: it.house || it.author || 'IB',
        date: it.date || '',
        reportTitle: it.title || '',
      });
    }
  }

  const q = searchQuery.trim().toLowerCase();
  const rows = flat.filter((r) => {
    if (activeHouse !== 'ALL' && r.house !== activeHouse) return false;
    if (tiAssetClass !== 'ALL' && String(r.asset_class || '').toLowerCase() !== tiAssetClass.toLowerCase()) return false;
    if (tiDirection !== 'ALL' && String(r.direction || '').toUpperCase() !== tiDirection) return false;
    if (q) {
      const hay = `${r.asset} ${r.asset_class} ${r.direction} ${r.house} ${r.target} ${r.entry} ${r.rationale} ${r.reportTitle}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const classes = ['ALL', 'Rates', 'FX', 'Credit', 'Equity', 'Commodity', 'Cross-Asset'];
  const dirs = ['ALL', 'LONG', 'SHORT', 'OW', 'UW', 'STEEPENER', 'FLATTENER', 'HEDGE'];

  return `<div class="panel" style="overflow:hidden;">
    <div style="padding:11px 14px;border-bottom:1px solid var(--line);background:var(--panel2);display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
        <b style="font-size:13px;">외사 IB 트레이드 아이디어 보드</b>
        <span class="muted" style="font-size:11.5px;">${rows.length}건 (전체 ${flat.length}건)</span>
        <div style="display:flex;gap:4px;flex-wrap:wrap;">
          ${classes
            .map(
              (c) => `<button type="button" class="ti-cls-btn" data-cls="${c}"
                style="cursor:pointer;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:700;border:1px solid ${tiAssetClass === c ? '#0f766e' : 'var(--line)'};background:${tiAssetClass === c ? 'rgba(13,148,136,0.13)' : 'var(--panel)'};color:${tiAssetClass === c ? '#0f766e' : 'var(--muted)'};">
                ${c === 'ALL' ? '전체 자산' : c}
              </button>`
            )
            .join('')}
        </div>
      </div>
      <select id="ti-dir-sel" style="font-size:11.8px;padding:4px 8px;border-radius:6px;border:1px solid var(--line);background:var(--panel);color:var(--ink);">
        ${dirs.map((d) => `<option value="${d}" ${tiDirection === d ? 'selected' : ''}>${d === 'ALL' ? '전체 방향' : d}</option>`).join('')}
      </select>
    </div>

    <div class="table-scroll">
      <table style="width:100%;border-collapse:collapse;font-size:12.5px;">
        <thead>
          <tr style="border-bottom:1px solid var(--line);background:var(--panel);">
            <th style="text-align:left;padding:9px 11px;font-size:11.3px;color:var(--muted);white-space:nowrap;">Published</th>
            <th style="text-align:left;padding:9px 10px;font-size:11.3px;color:var(--muted);white-space:nowrap;">House</th>
            <th style="text-align:left;padding:9px 10px;font-size:11.3px;color:var(--muted);white-space:nowrap;">Asset</th>
            <th style="text-align:center;padding:9px 8px;font-size:11.3px;color:var(--muted);white-space:nowrap;">Direction</th>
            <th style="text-align:left;padding:9px 10px;font-size:11.3px;color:var(--muted);">Target / Entry / Stop</th>
            <th style="text-align:left;padding:9px 10px;font-size:11.3px;color:var(--muted);white-space:nowrap;">Horizon</th>
            <th style="text-align:left;padding:9px 10px;font-size:11.3px;color:var(--muted);">핵심 근거 · 원문 리포트</th>
          </tr>
        </thead>
        <tbody>
          ${
            rows.length
              ? rows
                  .map((r) => {
                    const ds = DIR_STYLE[String(r.direction || 'NEUTRAL').toUpperCase()] || DIR_STYLE.NEUTRAL;
                    const levels = [
                      r.target ? `<b>목표</b> ${esc(r.target)}` : '',
                      r.entry ? `<b>진입</b> ${esc(r.entry)}` : '',
                      r.stop ? `<b>무효화</b> ${esc(r.stop)}` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ');
                    return `<tr style="border-bottom:1px solid var(--line);">
                      <td style="padding:10px 11px;font-family:monospace;font-size:11.5px;color:var(--muted);white-space:nowrap;">${esc(r.date)}</td>
                      <td style="padding:10px 10px;font-weight:700;white-space:nowrap;">${esc(r.house)}</td>
                      <td style="padding:10px 10px;white-space:nowrap;"><b>${esc(r.asset)}</b> <span class="muted" style="font-size:11px;">(${esc(r.asset_class || '')})</span></td>
                      <td style="padding:10px 8px;text-align:center;white-space:nowrap;">${badge(r.direction || 'CALL', ds)}</td>
                      <td style="padding:10px 10px;font-size:12px;line-height:1.45;min-width:190px;">${levels || '—'}</td>
                      <td style="padding:10px 10px;font-size:11.8px;color:var(--muted);white-space:nowrap;">${esc(r.horizon || '—')}</td>
                      <td style="padding:10px 10px;font-size:12px;line-height:1.48;">
                        <div>${esc(r.rationale || '—')}</div>
                        <button type="button" class="res-jump-report" data-id="${esc(r.itemId)}"
                          style="margin-top:3px;background:none;border:0;padding:0;cursor:pointer;font-size:11.2px;color:#2563eb;text-decoration:underline;">
                          #${r.itemNo || ''} ${esc(r.reportTitle)} 보기 →
                        </button>
                      </td>
                    </tr>`;
                  })
                  .join('')
              : `<tr><td colspan="7" style="padding:36px 16px;text-align:center;color:var(--muted);font-size:12.5px;">
                  추출된 트레이드 아이디어가 아직 없습니다. 외사 IB PDF를 AI 자동요약으로 등록하면 추천 트레이드(진입/목표/손절)가 여기에 자동 집계됩니다.
                </td></tr>`
          }
        </tbody>
      </table>
    </div>
  </div>`;
}

function renderHouseViewMatrix(allItems) {
  // Build latest forecast per (house, metric)
  const sorted = [...allItems].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || (Number(b.no || 0) - Number(a.no || 0)));
  const matrix = new Map(); // house -> Map(metric -> entry)
  const metricSet = new Set();

  for (const it of sorted) {
    if (!Array.isArray(it.forecasts) || !it.forecasts.length) continue;
    const h = String(it.house || it.author || 'IB').trim();
    if (!matrix.has(h)) matrix.set(h, new Map());
    const hMap = matrix.get(h);
    for (const fc of it.forecasts) {
      const m = String(fc.metric || '').trim();
      if (!m || !fc.value) continue;
      metricSet.add(m);
      if (!hMap.has(m)) {
        hMap.set(m, {
          ...fc,
          date: it.date || '',
          itemId: it.id,
          reportTitle: it.title || '',
        });
      }
    }
  }

  const preferredOrder = [
    'Fed Rate', 'ECB Rate', 'BoE Rate', 'BoJ Rate', 'BOK Rate',
    'UST 2Y', 'UST 10Y', 'Bund 10Y', 'Gilt 10Y', 'JGB 10Y',
    'DXY', 'EUR/USD', 'USD/JPY', 'GBP/USD', 'USD/CNY', 'USD/KRW',
    'S&P 500', 'WTI', 'Gold', 'US IG', 'US HY',
  ];
  const metrics = Array.from(metricSet).sort((a, b) => {
    const ia = preferredOrder.indexOf(a);
    const ib = preferredOrder.indexOf(b);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.localeCompare(b);
  });
  const houses = Array.from(matrix.keys()).sort((a, b) => a.localeCompare(b));

  return `<div class="panel" style="overflow:hidden;">
    <div style="padding:11px 14px;border-bottom:1px solid var(--line);background:var(--panel2);display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
      <div>
        <b style="font-size:13px;">주요 IB 하우스 뷰 전망 비교 매트릭스</b>
        <span class="muted" style="font-size:11.5px;margin-left:8px;">${houses.length}개 하우스 · ${metrics.length}개 지표 (셀 클릭 시 출처 리포트 이동)</span>
      </div>
      <span class="muted" style="font-size:11px;">각 하우스의 가장 최신 리포트 전망치 자동 반영</span>
    </div>

    ${
      houses.length && metrics.length
        ? `<div class="table-scroll">
            <table style="width:100%;border-collapse:collapse;font-size:12.2px;">
              <thead>
                <tr style="border-bottom:1px solid var(--line);background:var(--panel);">
                  <th style="text-align:left;padding:10px 12px;font-size:11.5px;color:var(--muted);position:sticky;left:0;background:var(--panel);z-index:2;white-space:nowrap;">House</th>
                  ${metrics.map((m) => `<th style="text-align:center;padding:10px 10px;font-size:11.5px;color:var(--ink);white-space:nowrap;">${esc(m)}</th>`).join('')}
                </tr>
              </thead>
              <tbody>
                ${houses
                  .map((h) => {
                    const hMap = matrix.get(h);
                    return `<tr style="border-bottom:1px solid var(--line);">
                      <td style="padding:10px 12px;font-weight:800;position:sticky;left:0;background:var(--panel);white-space:nowrap;border-right:1px solid var(--line);">${esc(h)}</td>
                      ${metrics
                        .map((m) => {
                          const cell = hMap.get(m);
                          if (!cell) return `<td style="padding:9px 10px;text-align:center;color:var(--muted);opacity:0.4;">—</td>`;
                          const vs = DIR_STYLE[String(cell.view || '').toUpperCase()] || null;
                          return `<td class="res-jump-report" data-id="${esc(cell.itemId)}" title="${esc(`${h} · ${cell.reportTitle} (${cell.date})`)}"
                            style="padding:8px 10px;text-align:center;cursor:pointer;white-space:nowrap;transition:background 0.1s;">
                            <div style="font-family:ui-monospace,monospace;font-weight:800;font-size:12.8px;color:var(--ink);">${esc(cell.value)}</div>
                            <div style="font-size:10.3px;color:var(--muted);margin-top:1px;">
                              ${esc(cell.horizon || '')}${cell.view ? ` · <span style="color:${vs ? vs.fg : 'var(--muted)'};font-weight:700;">${esc(cell.view)}</span>` : ''}
                            </div>
                            <div style="font-size:9.8px;color:var(--muted);opacity:0.7;">${esc(String(cell.date || '').slice(5))}</div>
                          </td>`;
                        })
                        .join('')}
                    </tr>`;
                  })
                  .join('')}
              </tbody>
            </table>
          </div>`
        : `<div style="padding:40px 18px;text-align:center;color:var(--muted);font-size:12.5px;line-height:1.6;">
            집계된 정량 전망치가 아직 없습니다.<br>
            외사 IB 리포트 PDF를 <b>AI 자동요약</b>으로 등록하면 기준금리·국채금리·환율·지수 전망치가 하우스별 비교표에 자동으로 채워집니다.
          </div>`
    }
  </div>`;
}

export async function renderResearch(target, forceReload = false) {
  if (!target) return;

  if (window.fitdSharedSync?.consumeJustConnected?.()) {
    ctx?.toast('팀 공유 리서치 업로드에 자동 연결되었습니다!');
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
    IB: allItems.filter((x) => x.category === 'IB').length,
    DAILY: allItems.filter((x) => x.category === 'DAILY').length,
    PREVIEW: allItems.filter((x) => x.category === 'PREVIEW').length,
    REVIEW: allItems.filter((x) => x.category === 'REVIEW').length,
    OUTLOOK: allItems.filter((x) => x.category === 'OUTLOOK').length,
    NOTE: allItems.filter((x) => x.category === 'NOTE').length,
  };
  const totalTradesCount = allItems.reduce((acc, x) => acc + (Array.isArray(x.trade_ideas) ? x.trade_ideas.length : 0), 0);
  const totalForecastHouses = new Set(allItems.filter((x) => Array.isArray(x.forecasts) && x.forecasts.length).map((x) => x.house)).size;

  const houses = Array.from(
    new Set(allItems.map((x) => String(x.house || x.author || 'FITD Desk').trim()).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));

  const subCats = Array.from(
    new Set(allItems.map((x) => String(x.sub_category || CAT_META[x.category]?.label || 'Note').trim()).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));

  const q = searchQuery.trim().toLowerCase();
  const filtered = allItems
    .filter((it) => {
      if (activeCat !== 'ALL' && it.category !== activeCat) return false;
      const scVal = String(it.sub_category || CAT_META[it.category]?.label || 'Note').trim();
      if (activeSubCat !== 'ALL' && scVal !== activeSubCat) return false;
      if (activeHouse !== 'ALL' && String(it.house || it.author || 'FITD Desk').trim() !== activeHouse) return false;
      if (activeEvent !== 'ALL' && it.event_type !== activeEvent) return false;
      if (starredOnly && !it.pinned) return false;
      if (q) {
        const tradeHay = Array.isArray(it.trade_ideas)
          ? it.trade_ideas.map((t) => `${t.asset || ''} ${t.direction || ''} ${t.rationale || ''}`).join(' ')
          : '';
        const fcHay = Array.isArray(it.forecasts)
          ? it.forecasts.map((f) => `${f.metric || ''} ${f.value || ''}`).join(' ')
          : '';
        const hay = `${it.no || ''} ${it.title} ${it.house || ''} ${it.author || ''} ${scVal} ${it.summary || ''} ${it.consensus || ''} ${it.house_view || ''} ${it.event_type || ''} ${it.category || ''} ${(it.tags || []).join(' ')} ${tradeHay} ${fcHay} ${it.body_md || ''}`.toLowerCase();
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
      if (sortCol === 'received_at') return formatReceived(a).localeCompare(formatReceived(b)) * mul;
      if (sortCol === 'date') return String(a.date || '').localeCompare(String(b.date || '')) * mul;
      if (sortCol === 'house') return String(a.house || a.author || '').localeCompare(String(b.house || b.author || '')) * mul;
      if (sortCol === 'sub_category') return String(a.sub_category || a.category || '').localeCompare(String(b.sub_category || b.category || '')) * mul;
      return 0;
    });

  const syncSt = window.fitdSharedSync ? window.fitdSharedSync.getStatus() : { isLocalServer: true, hasWriteKey: false };
  const localGhostCount = allItems.filter((x) => x && x._browser_local).length;
  const teamBtnHtml = syncSt.isLocalServer
    ? `<button type="button" class="btn quiet" id="res-team-sync-btn" style="padding:5px 9px;font-size:11.5px;border-color:rgba(13,148,136,0.45);color:#0f766e;">팀원 초대</button>`
    : syncSt.hasWriteKey
    ? `<button type="button" class="btn quiet" id="res-team-sync-btn" style="padding:5px 9px;font-size:11.5px;border-color:rgba(13,148,136,0.45);color:#0f766e;">● 팀 공유</button>`
    : `<button type="button" class="btn quiet" id="res-team-sync-btn" style="padding:5px 9px;font-size:11.5px;border-color:rgba(217,119,6,0.55);color:#b45309;">팀 공유 연결</button>`;

  const localGhostBanner = localGhostCount > 0
    ? `<div class="panel" style="padding:10px 14px;margin-bottom:12px;background:rgba(217,119,6,0.09);border-color:rgba(217,119,6,0.38);display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;font-size:12.2px;">
        <span style="color:#b45309;"><b>브라우저 임시 항목 ${localGhostCount}건 감지됨:</b> 이전 연결 전에 이 브라우저에만 저장된 자료입니다.</span>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          ${syncSt.hasWriteKey ? `<button type="button" id="res-migrate-local" class="btn primary" style="padding:4px 10px;font-size:11.5px;">GitHub 팀 공유로 올리기</button>` : ''}
          <button type="button" id="res-clear-local" class="btn quiet" style="padding:4px 10px;font-size:11.5px;color:#dc2626;">임시 항목 비우기</button>
        </div>
      </div>`
    : '';

  target.innerHTML = `
    ${localGhostBanner}
    <!-- SUB-VIEW & CATEGORY COMMAND BAR -->
    <div class="panel" style="padding:10px 14px;margin-bottom:10px;display:flex;flex-direction:column;gap:9px;">
      <!-- ROW 1: VIEW MODE + ACTION BUTTONS -->
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <div class="segmented" role="group" aria-label="리서치 뷰 모드">
            <button type="button" data-res-view="feed" class="${activeViewMode === 'feed' ? 'on' : ''}">피드 (${counts.ALL})</button>
            <button type="button" data-res-view="trades" class="${activeViewMode === 'trades' ? 'on' : ''}">트레이드 아이디어 (${totalTradesCount})</button>
            <button type="button" data-res-view="matrix" class="${activeViewMode === 'matrix' ? 'on' : ''}">하우스 뷰 비교 (${totalForecastHouses})</button>
          </div>
          ${
            activeViewMode === 'feed'
              ? `<div class="segmented" role="group" aria-label="리서치 카테고리">
                  <button type="button" data-res-cat="ALL" class="${activeCat === 'ALL' ? 'on' : ''}">전체</button>
                  <button type="button" data-res-cat="IB" class="${activeCat === 'IB' ? 'on' : ''}">외사 IB (${counts.IB})</button>
                  <button type="button" data-res-cat="DAILY" class="${activeCat === 'DAILY' ? 'on' : ''}">Daily (${counts.DAILY})</button>
                  <button type="button" data-res-cat="PREVIEW" class="${activeCat === 'PREVIEW' ? 'on' : ''}">Preview (${counts.PREVIEW})</button>
                  <button type="button" data-res-cat="REVIEW" class="${activeCat === 'REVIEW' ? 'on' : ''}">Review (${counts.REVIEW})</button>
                  <button type="button" data-res-cat="OUTLOOK" class="${activeCat === 'OUTLOOK' ? 'on' : ''}">Outlook (${counts.OUTLOOK})</button>
                  <button type="button" data-res-cat="NOTE" class="${activeCat === 'NOTE' ? 'on' : ''}">Note (${counts.NOTE})</button>
                </div>`
              : ''
          }
        </div>
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
          <button type="button" class="btn quiet" id="res-refresh-btn" title="최신 리서치 불러오기" style="padding:5px 9px;font-size:12px;">↻</button>
          ${syncSt.isLocalServer ? `<button type="button" class="btn quiet" id="res-ib-cfg-btn" style="padding:5px 9px;font-size:11.5px;border-color:rgba(37,99,235,0.42);color:#2563eb;">⚙ IB 자동수집</button>` : ''}
          ${teamBtnHtml}
          <button type="button" class="btn primary" id="res-new-btn" style="padding:6px 12px;font-size:12px;">+ 자료 업로드</button>
        </div>
      </div>

      <!-- ROW 2: KIS-STYLE STICKY FILTER BAR -->
      ${
        activeViewMode !== 'matrix'
          ? `<div style="display:flex;align-items:center;flex-wrap:wrap;gap:7px;padding-top:8px;border-top:1px solid var(--line);">
              <select id="res-house-filter" style="font-size:12px;padding:5px 8px;border-radius:7px;border:1px solid var(--line);background:var(--panel2);color:var(--ink);">
                <option value="ALL">발행사: 전체</option>
                ${houses.map((h) => `<option value="${esc(h)}" ${activeHouse === h ? 'selected' : ''}>${esc(h)}</option>`).join('')}
              </select>
              ${
                activeViewMode === 'feed'
                  ? `<select id="res-subcat-filter" style="font-size:12px;padding:5px 8px;border-radius:7px;border:1px solid var(--line);background:var(--panel2);color:var(--ink);">
                      <option value="ALL">분류: 전체</option>
                      ${subCats.map((sc) => `<option value="${esc(sc)}" ${activeSubCat === sc ? 'selected' : ''}>${esc(sc)}</option>`).join('')}
                    </select>`
                  : ''
              }
              <input id="res-search" type="text" placeholder="제목 · House · 키워드 · 트레이드 자산 검색..." value="${esc(searchQuery)}" style="flex:1;min-width:200px;max-width:360px;font-size:12px;padding:5px 10px;">
              ${
                activeViewMode === 'feed'
                  ? `<button type="button" id="res-star-filter" class="btn quiet" style="padding:4px 10px;font-size:11.8px;${starredOnly ? 'border-color:#f59e0b;background:rgba(245,158,11,0.14);color:#d97706;' : ''}">★ 추천</button>`
                  : ''
              }
              ${
                activeHouse !== 'ALL' || activeSubCat !== 'ALL' || searchQuery || starredOnly || activeCat !== 'ALL'
                  ? `<button type="button" id="res-reset-filters" class="btn quiet" style="padding:4px 9px;font-size:11.3px;">필터 초기화</button>`
                  : ''
              }
            </div>`
          : ''
      }
    </div>

    <!-- EVENT QUICK FILTER CHIPS (for Preview / Review) -->
    ${
      activeViewMode === 'feed' && (activeCat === 'PREVIEW' || activeCat === 'REVIEW')
        ? `<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:10px;">
            <span class="muted" style="font-size:11.5px;font-weight:700;margin-right:2px;">이벤트 필터:</span>
            ${['ALL', 'FOMC', 'CPI', 'NFP', 'PCE', 'ECB', 'BOE', 'BOJ', 'BOK', 'GDP', 'ETC']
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

    <!-- ACTIVE VIEW CONTENT -->
    ${
      activeViewMode === 'feed'
        ? renderResearchTable(filtered)
        : activeViewMode === 'trades'
        ? renderTradeIdeasView(allItems)
        : renderHouseViewMatrix(allItems)
    }
  `;

  // Hydrate lazy MD, PDF.js canvas, and remote HTML frames
  hydrateRemoteInlineFrames(target);

  // View mode switcher
  target.querySelectorAll('[data-res-view]').forEach((b) => {
    b.onclick = () => {
      activeViewMode = b.dataset.resView;
      renderResearch(target, false);
    };
  });

  // Jump from Trade Ideas / House View Matrix straight into expanded report in Feed
  target.querySelectorAll('.res-jump-report').forEach((el) => {
    el.onclick = () => {
      const iid = el.dataset.id;
      activeViewMode = 'feed';
      activeCat = 'ALL';
      activeSubCat = 'ALL';
      activeHouse = 'ALL';
      starredOnly = false;
      searchQuery = '';
      expandedId = iid;
      const idxAll = allItems
        .slice()
        .sort((a, b) => Number(b.no || 0) - Number(a.no || 0))
        .findIndex((x) => x.id === iid);
      currentPage = idxAll >= 0 ? Math.floor(idxAll / PAGE_SIZE) + 1 : 1;
      renderResearch(target, false);
    };
  });

  // Trade Ideas filters
  target.querySelectorAll('.ti-cls-btn').forEach((b) => {
    b.onclick = () => {
      tiAssetClass = b.dataset.cls;
      renderResearch(target, false);
    };
  });
  const tiDirSel = target.querySelector('#ti-dir-sel');
  if (tiDirSel) {
    tiDirSel.onchange = () => {
      tiDirection = tiDirSel.value;
      renderResearch(target, false);
    };
  }

  // Feed row click -> toggle inline accordion drawer (KIS-style)
  target.querySelectorAll('.res-row').forEach((tr) => {
    const isOpen = tr.dataset.id === expandedId;
    tr.onmouseenter = () => {
      if (!isOpen) tr.style.background = 'var(--panel2)';
    };
    tr.onmouseleave = () => {
      if (!isOpen) tr.style.background = '';
    };
    tr.onclick = () => {
      expandedId = expandedId === tr.dataset.id ? null : tr.dataset.id;
      renderResearch(target, false);
    };
  });

  // Inline collapse & Prev/Next navigation inside expanded drawer
  const collapseBtn = target.querySelector('.res-collapse-btn');
  if (collapseBtn) {
    collapseBtn.onclick = () => {
      expandedId = null;
      renderResearch(target, false);
    };
  }
  const navigateExpanded = (delta) => {
    const curIdx = filtered.findIndex((x) => x.id === expandedId);
    if (curIdx === -1) return;
    const nextIdx = curIdx + delta;
    if (nextIdx < 0 || nextIdx >= filtered.length) return;
    expandedId = filtered[nextIdx].id;
    currentPage = Math.floor(nextIdx / PAGE_SIZE) + 1;
    renderResearch(target, false);
  };
  const prevNav = target.querySelector('.res-nav-prev');
  if (prevNav) prevNav.onclick = () => navigateExpanded(-1);
  const nextNav = target.querySelector('.res-nav-next');
  if (nextNav) nextNav.onclick = () => navigateExpanded(1);

  // Pagination controls
  const pagePrev = target.querySelector('.res-page-prev');
  if (pagePrev) {
    pagePrev.onclick = () => {
      if (currentPage > 1) {
        currentPage -= 1;
        expandedId = null;
        renderResearch(target, false);
      }
    };
  }
  const pageNext = target.querySelector('.res-page-next');
  if (pageNext) {
    pageNext.onclick = () => {
      currentPage += 1;
      expandedId = null;
      renderResearch(target, false);
    };
  }

  // Row MD print button & drawer MD print/copy buttons
  target.querySelectorAll('.res-row-md-btn, .res-md-print-btn').forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const it = allItems.find((x) => x.id === btn.dataset.id);
      if (it) openPrintableMd(it);
    };
  });
  target.querySelectorAll('.res-md-copy-btn').forEach((btn) => {
    btn.onclick = async (e) => {
      e.stopPropagation();
      const it = allItems.find((x) => x.id === btn.dataset.id);
      if (!it) return;
      const md = await fetchItemMarkdown(it);
      try {
        await navigator.clipboard.writeText(md || it.summary || '');
        ctx.toast('마크다운 요약을 클립보드에 복사했습니다.');
      } catch {
        ctx.toast('클립보드 복사에 실패했습니다.');
      }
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
        ctx.toast('추천 변경 실패: ' + err.message);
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
      currentPage = 1;
      renderResearch(target, false);
    };
  });

  // Category & filter bindings
  target.querySelectorAll('[data-res-cat]').forEach((b) => {
    b.onclick = () => {
      activeCat = b.dataset.resCat;
      currentPage = 1;
      if (activeCat !== 'PREVIEW' && activeCat !== 'REVIEW') activeEvent = 'ALL';
      renderResearch(target, false);
    };
  });
  target.querySelectorAll('[data-res-ev]').forEach((b) => {
    b.onclick = () => {
      activeEvent = b.dataset.resEv;
      currentPage = 1;
      renderResearch(target, false);
    };
  });
  const starFilterBtn = target.querySelector('#res-star-filter');
  if (starFilterBtn) {
    starFilterBtn.onclick = () => {
      starredOnly = !starredOnly;
      currentPage = 1;
      renderResearch(target, false);
    };
  }
  const houseSel = target.querySelector('#res-house-filter');
  if (houseSel) {
    houseSel.onchange = () => {
      activeHouse = houseSel.value;
      currentPage = 1;
      renderResearch(target, false);
    };
  }
  const subcatSel = target.querySelector('#res-subcat-filter');
  if (subcatSel) {
    subcatSel.onchange = () => {
      activeSubCat = subcatSel.value;
      currentPage = 1;
      renderResearch(target, false);
    };
  }
  const resetBtn = target.querySelector('#res-reset-filters');
  if (resetBtn) {
    resetBtn.onclick = () => {
      activeCat = 'ALL';
      activeSubCat = 'ALL';
      activeHouse = 'ALL';
      activeEvent = 'ALL';
      starredOnly = false;
      searchQuery = '';
      currentPage = 1;
      renderResearch(target, false);
    };
  }
  const searchEl = target.querySelector('#res-search');
  if (searchEl) {
    searchEl.oninput = () => {
      searchQuery = searchEl.value;
      currentPage = 1;
      renderResearch(target, false);
      const el2 = target.querySelector('#res-search');
      if (el2) {
        el2.focus();
        el2.setSelectionRange(el2.value.length, el2.value.length);
      }
    };
  }
  const refreshBtn = target.querySelector('#res-refresh-btn');
  if (refreshBtn) {
    refreshBtn.onclick = async () => {
      catalog = null;
      mdContentCache.clear();
      await renderResearch(target, true);
      ctx.toast('팀 공유 리서치 목록을 최신으로 갱신했습니다.');
    };
  }
  const ibCfgBtn = target.querySelector('#res-ib-cfg-btn');
  if (ibCfgBtn) {
    ibCfgBtn.onclick = () => openIbIngestSettingsModal();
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
      if (!confirm('이 브라우저에만 남아있는 로컬임시 리서치 항목을 비울까요?')) return;
      window.fitdSharedSync?.clearLocalResearch?.();
      expandedId = null;
      catalog = null;
      ctx.toast('브라우저 임시 항목을 정리했습니다.');
      await renderResearch(target, true);
    };
  }
  target.querySelectorAll('.res-dl-btn').forEach((b) => {
    b.onclick = (e) => {
      e.stopPropagation();
      triggerBlobDownload(b.dataset.url, b.dataset.fname);
    };
  });
  target.querySelectorAll('.res-pdf-zoom').forEach((b) => {
    b.onclick = () => {
      const d = Number(b.dataset.delta || 0);
      pdfScale = Math.max(0.75, Math.min(2.4, Math.round((pdfScale + d) * 100) / 100));
      hydrateRemoteInlineFrames(target);
    };
  });
  const analyzeBtn = target.querySelector('#res-analyze-btn');
  if (analyzeBtn) {
    analyzeBtn.onclick = async () => {
      analyzeBtn.disabled = true;
      analyzeBtn.textContent = '분석 중...';
      try {
        const res = await ctx.api('/api/research', { action: 'analyze', id: analyzeBtn.dataset.id });
        catalog = null;
        const an = res?.item?.analysis;
        ctx.toast(an && !an.error ? `자동 분석 완료 (${an.analyzed_pages || 0}p · 차트 ${an.chart_count || 0}건)` : '자동 분석이 완료되었습니다.');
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
        expandedId = null;
        catalog = null;
        ctx.toast('리서치 자료를 삭제했습니다.');
        await renderResearch(target, true);
      } catch (e) {
        ctx.toast('삭제 실패: ' + e.message);
      }
    };
  }
}
