let ctx = null;
let catalog = null;
let loading = false;

let activeCat = 'ALL';     // 'ALL' | 'PREVIEW' | 'REVIEW' | 'OUTLOOK' | 'NOTE'
let activeEvent = 'ALL';   // 'ALL' | 'FOMC' | 'CPI' | 'NFP' | 'PCE' | 'ECB' | 'BOJ' | 'BOK' | 'GDP' | 'OUTLOOK' | 'ETC'
let searchQuery = '';
let selectedId = null;
let readerExpanded = false;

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

const CAT_META = {
  PREVIEW: { label: 'Preview', ko: '프리뷰', bg: 'rgba(37,99,235,0.13)', fg: '#1d4ed8', bd: 'rgba(37,99,235,0.34)' },
  REVIEW:  { label: 'Review',  ko: '리뷰',   bg: 'rgba(13,148,136,0.14)', fg: '#0f766e', bd: 'rgba(13,148,136,0.36)' },
  OUTLOOK: { label: 'Outlook', ko: '전망',   bg: 'rgba(124,58,237,0.12)', fg: '#6d28d9', bd: 'rgba(124,58,237,0.34)' },
  NOTE:    { label: 'Note',    ko: '메모',   bg: 'rgba(100,116,139,0.14)', fg: '#475569', bd: 'rgba(100,116,139,0.32)' },
};

const EVENT_META = {
  FOMC:    { bg: 'rgba(220,38,38,0.12)',  fg: '#b91c1c', bd: 'rgba(220,38,38,0.34)' },
  CPI:     { bg: 'rgba(217,119,6,0.14)',  fg: '#b45309', bd: 'rgba(217,119,6,0.36)' },
  NFP:     { bg: 'rgba(37,99,235,0.12)',  fg: '#1d4ed8', bd: 'rgba(37,99,235,0.34)' },
  PCE:     { bg: 'rgba(234,88,12,0.13)',  fg: '#c2410c', bd: 'rgba(234,88,12,0.34)' },
  ECB:     { bg: 'rgba(13,148,136,0.13)', fg: '#0f766e', bd: 'rgba(13,148,136,0.34)' },
  BOJ:     { bg: 'rgba(8,145,178,0.13)',  fg: '#0e7490', bd: 'rgba(8,145,178,0.34)' },
  BOK:     { bg: 'rgba(79,70,229,0.12)',  fg: '#4338ca', bd: 'rgba(79,70,229,0.34)' },
  GDP:     { bg: 'rgba(101,163,13,0.13)', fg: '#4d7c0f', bd: 'rgba(101,163,13,0.34)' },
  OUTLOOK: { bg: 'rgba(124,58,237,0.12)', fg: '#6d28d9', bd: 'rgba(124,58,237,0.32)' },
  ETC:     { bg: 'var(--panel2)',         fg: 'var(--muted)', bd: 'var(--line)' },
};

const STANCE_META = {
  HAWKISH: { label: '매파 · 금리↑', bg: 'rgba(220,38,38,0.12)', fg: '#b91c1c', bd: 'rgba(220,38,38,0.32)' },
  BEARISH: { label: '채권 약세',    bg: 'rgba(220,38,38,0.12)', fg: '#b91c1c', bd: 'rgba(220,38,38,0.32)' },
  NEUTRAL: { label: '중립 · 균형',  bg: 'var(--panel2)',        fg: 'var(--muted)', bd: 'var(--line)' },
  DOVISH:  { label: '비둘기 · 금리↓', bg: 'rgba(13,148,136,0.14)', fg: '#0f766e', bd: 'rgba(13,148,136,0.35)' },
  BULLISH: { label: '채권 강세',    bg: 'rgba(13,148,136,0.14)', fg: '#0f766e', bd: 'rgba(13,148,136,0.35)' },
};

function badge(text, styleObj) {
  const s = styleObj || { bg: 'var(--panel2)', fg: 'var(--muted)', bd: 'var(--line)' };
  return `<span style="display:inline-flex;align-items:center;padding:2px 8px;border-radius:999px;font-size:10.8px;font-weight:800;white-space:nowrap;border:1px solid ${s.bd};background:${s.bg};color:${s.fg};">${esc(text)}</span>`;
}

function fmtSize(bytes) {
  const b = Number(bytes || 0);
  if (!b) return '';
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
}

// Lightweight, XSS-safe Markdown renderer (headings, bold, inline code, tables, lists, blockquotes)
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
    const r = await fetch('/api/research?t=' + Date.now(), { cache: 'no-store' });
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
  FOMC_PREVIEW: {
    category: 'PREVIEW',
    event_type: 'FOMC',
    title: 'FOMC 프리뷰 — 점도표 · 기자회견 핵심 체크포인트',
    stance: 'NEUTRAL',
    tags: 'FOMC, 연준, 점도표, UST, USD',
    summary: '금리 결정(컨센서스), SEP/점도표 중간값 변화 여부, 파월 의장 기자회견의 고용·물가 밸런스 발언에 따른 2Y/10Y 및 달러 방향성 점검.',
    consensus: '기준금리 동결 / 25bp 인하 (시장 프라이싱 OO%)',
    house_view: '당사 뷰: 성명서·점도표 미세 매파/비둘기 리스크 점검',
    scenarios: {
      hawkish: '점도표 상향 / 인하 신중론 강조 → US2Y +8~12bp, 2s10s 베어플랫, DXY 강세',
      base: '컨센서스 부합 · 데이터 의존 강조 → 단기 변동성 후 기존 추세 복귀',
      dovish: '고용 둔화 우려 · 추가 완화 시사 → US2Y -10~15bp, 2s10s 불스티프, 달러 약세',
    },
    body_md: '## 1. 핵심 체크포인트\n- **성명서 문구 변화:** 인플레이션 진전 및 고용 리스크 균형 표현\n- **SEP / 점도표:** 2027년 말 중간값 및 장기 중립금리(r*) 상향 여부\n- **기자회견:** 관세·재정·노동시장 관련 Q&A 톤\n\n## 2. 데스크 포지션 대응\n- 기존 A2 국채 숏 / FX4 포지션 리스크 버퍼 점검\n',
  },
  CPI_PREVIEW: {
    category: 'PREVIEW',
    event_type: 'CPI',
    title: '미국 CPI 프리뷰 — 근원 서비스·주거비 점검',
    stance: 'NEUTRAL',
    tags: 'CPI, 인플레이션, 미국채, USD',
    summary: '헤드라인 및 근원(Core) CPI MoM 컨센서스 대비 상·하방 서프라이즈 시나리오와 주거비(OER)·슈퍼코어 세부 항목 체크포인트.',
    consensus: 'Headline MoM +0.2% (YoY 2.7%) / Core MoM +0.3% (YoY 3.2%)',
    house_view: '당사 뷰: 중고차·항공료 반등 vs 주거비 완만 둔화',
    scenarios: {
      hawkish: 'Core MoM ≥ +0.4% → US2Y +10~15bp 급등, 연준 인하 프라이싱 후퇴, 강달러',
      base: 'Core MoM +0.25~0.34% 부합 → 세부 슈퍼코어·PCE 환산치에 따라 제한적 등락',
      dovish: 'Core MoM ≤ +0.2% → US2Y -10~14bp 랠리, 커브 스티프닝, 리스크온',
    },
    body_md: '## 1. 세부 항목 체크\n- **주거비(Shelter / OER):** 전월 대비 둔화 지속 여부\n- **핵심 상품(Core Goods):** 중고차·의류 반등 폭\n- **슈퍼코어(주거비 제외 근원 서비스):** 임금 연동 항목 추이\n',
  },
  NFP_PREVIEW: {
    category: 'PREVIEW',
    event_type: 'NFP',
    title: '미국 고용보고서(NFP) 프리뷰 — 비농업고용 · 실업률 · 임금',
    stance: 'NEUTRAL',
    tags: 'NFP, 고용, 실업률, 미국채',
    summary: '비농업 신규고용, 실업률(소수점 둘째자리 포함), 시간당 평균임금(AHE) 및 직전 2개월 수정치(Revisions) 점검.',
    consensus: 'NFP +180k / 실업률 4.2% / AHE MoM +0.3%',
    house_view: '당사 뷰: 민간고용 둔화 여부 및 실업률 4.3% 상회 경계',
    scenarios: {
      hawkish: 'NFP ≥ +230k & 실업률 ≤ 4.1% → US2Y +12bp, 강달러',
      base: 'NFP +150k~210k & 실업률 4.2% → 임금(AHE) 및 수정치에 따라 방향 결정',
      dovish: 'NFP ≤ +120k 또는 실업률 ≥ 4.3% → US2Y -15bp 급락, 빅컷 기대 재점화',
    },
    body_md: '## 1. 선행 지표 점검\n- ADP 민간고용 / ISM 고용지수 / 주간 신규실업수당 청구건수\n\n## 2. 수정치(Revision) 및 가계조사\n- 직전 2개월 순수정 폭과 경제활동참가율(LFPR) 변화 확인\n',
  },
  EVENT_REVIEW: {
    category: 'REVIEW',
    event_type: 'FOMC',
    title: '이벤트 리뷰 — 발표 결과 · 시장 반응 · 포지션 복기',
    stance: 'NEUTRAL',
    tags: 'Review, 시장반응, 복기',
    summary: '발표 실제치 vs 컨센서스 비교, 발표 직후 2Y/10Y/달러/FX 반응 요약 및 향후 데스크 포지션 시사점.',
    consensus: '예상치 vs 실제치 요약 입력',
    house_view: '시장 반응 해석 & 데스크 포지션 점검 결과',
    scenarios: {
      hawkish: '',
      base: '',
      dovish: '',
    },
    body_md: '## 1. 발표 결과 (Actual vs Consensus)\n| 항목 | 컨센서스 | 실제 | 전월 | 비고 |\n| --- | --- | --- | --- | --- |\n| 주요 지표 1 | - | - | - | - |\n| 주요 지표 2 | - | - | - | - |\n\n## 2. 시장 반응 (발표 전후)\n- **US 2Y / 10Y:** \n- **DXY / EUR / JPY:** \n\n## 3. 데스크 시사점 및 대응\n- \n',
  },
  OUTLOOK_NEW: {
    category: 'OUTLOOK',
    event_type: 'OUTLOOK',
    title: '2027 Outlook — 신규 전망 리포트',
    stance: 'NEUTRAL',
    tags: '2027전망, Outlook, Macro',
    summary: '핵심 전망 요약 2~3줄을 입력하세요. HTML 또는 PDF 파일을 첨부하면 화면 내에서 바로 열람할 수 있습니다.',
    consensus: '',
    house_view: '',
    scenarios: { hawkish: '', base: '', dovish: '' },
    body_md: '',
  },
};

function openResearchModal(existingItem = null, presetKey = null) {
  const d = $('#position-dialog');
  if (!d) return;
  const isEdit = Boolean(existingItem);
  const preset = presetKey && TEMPLATES[presetKey] ? TEMPLATES[presetKey] : null;
  const init = existingItem || preset || {
    category: 'PREVIEW',
    event_type: 'CPI',
    title: '',
    date: todayKst(),
    event_date: todayKst(),
    author: 'FITD Desk',
    stance: 'NEUTRAL',
    tags: '',
    summary: '',
    consensus: '',
    house_view: '',
    scenarios: { hawkish: '', base: '', dovish: '' },
    body_md: '',
    pinned: false,
  };

  let uploadedFile = null; // { file_name, file_mime, file_b64, size }
  let fileReadPromise = null;

  const tagsStr = Array.isArray(init.tags) ? init.tags.join(', ') : (init.tags || '');
  const sc = init.scenarios || { hawkish: '', base: '', dovish: '' };

  d.innerHTML = `<form id="res-upload-form" style="max-width:740px;width:92vw;">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
      <div>
        <div class="eyebrow">FITD RESEARCH LIBRARY</div>
        <h2 style="margin:2px 0 6px;">${isEdit ? '리서치 자료 수정' : '리서치 자료 업로드 / 작성'}</h2>
      </div>
      ${
        !isEdit
          ? `<div style="display:flex;gap:4px;flex-wrap:wrap;justify-content:flex-end;">
              <button type="button" class="btn quiet res-tpl-btn" data-tpl="FOMC_PREVIEW" style="padding:3px 8px;font-size:11px;">FOMC 프리뷰</button>
              <button type="button" class="btn quiet res-tpl-btn" data-tpl="CPI_PREVIEW" style="padding:3px 8px;font-size:11px;">CPI 프리뷰</button>
              <button type="button" class="btn quiet res-tpl-btn" data-tpl="NFP_PREVIEW" style="padding:3px 8px;font-size:11px;">NFP 프리뷰</button>
              <button type="button" class="btn quiet res-tpl-btn" data-tpl="EVENT_REVIEW" style="padding:3px 8px;font-size:11px;">이벤트 리뷰</button>
              <button type="button" class="btn quiet res-tpl-btn" data-tpl="OUTLOOK_NEW" style="padding:3px 8px;font-size:11px;">전망(Outlook)</button>
            </div>`
          : ''
      }
    </div>
    <p class="muted" style="font-size:12px;margin:0 0 12px;">
      <b>PPTX · PDF</b> 파일을 올리면 <b>슬라이드별 핵심 내용 · 표 · 차트를 자동 추출</b>해 우측 화면에 시각화합니다. HTML · Markdown(.md) · 이미지 첨부 및 직접 작성도 지원하며 <b>GitHub Pages에 자동 배포</b>됩니다.
    </p>

    <!-- FILE DROP ZONE -->
    <div id="res-dropzone" style="border:1.5px dashed var(--line);border-radius:10px;padding:12px 14px;background:var(--panel2);margin-bottom:12px;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;cursor:pointer;">
      <div style="font-size:12px;flex:1;min-width:220px;">
        <b id="res-file-label">${existingItem?.file_name ? `현재 첨부: ${esc(existingItem.file_name)} (새 파일 선택 시 교체 및 자동 분석)` : '파일을 드래그하거나 이 영역을 클릭하여 첨부 (PPTX · PDF 자동 분석 · HTML · MD · 이미지 · 최대 40MB)'}</b>
        <div id="res-file-sub" class="muted" style="font-size:11px;margin-top:2px;">PPTX·PDF 첨부 시 슬라이드 핵심내용·표·차트가 자동 추출됩니다.</div>
      </div>
      <button type="button" id="res-pick-btn" class="btn primary" style="padding:5px 11px;font-size:11.5px;margin:0;">파일 선택</button>
      <input id="res-file-input" type="file" accept=".pptx,.ppt,.pdf,.html,.htm,.md,.markdown,.txt,.png,.jpg,.jpeg,.webp,.docx,.xlsx" style="display:none;">
    </div>

    <div class="form-grid" style="grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;">
      <label>카테고리
        <select id="res-cat">
          <option value="PREVIEW" ${init.category === 'PREVIEW' ? 'selected' : ''}>Preview (프리뷰)</option>
          <option value="REVIEW" ${init.category === 'REVIEW' ? 'selected' : ''}>Review (리뷰)</option>
          <option value="OUTLOOK" ${init.category === 'OUTLOOK' ? 'selected' : ''}>Outlook (전망)</option>
          <option value="NOTE" ${init.category === 'NOTE' ? 'selected' : ''}>Note (메모·스페셜)</option>
        </select>
      </label>
      <label>이벤트 / 테마
        <select id="res-ev">
          ${['FOMC', 'CPI', 'NFP', 'PCE', 'ECB', 'BOJ', 'BOK', 'GDP', 'OUTLOOK', 'ETC']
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
      <label>작성일
        <input id="res-date" type="date" value="${esc(init.date || todayKst())}" required>
      </label>
      <label>이벤트 발표일 (선택)
        <input id="res-evdate" type="date" value="${esc(init.event_date || '')}">
      </label>
      <label>작성자
        <input id="res-author" type="text" value="${esc(init.author || 'FITD Desk')}" placeholder="FITD Desk">
      </label>
    </div>

    <div style="margin-top:10px;display:grid;grid-template-columns:2fr 1fr;gap:10px;">
      <label>리포트 제목 *
        <input id="res-title" type="text" value="${esc(init.title || '')}" placeholder="예: 12월 미국 CPI 프리뷰 — 주거비 및 슈퍼코어 체크" required>
      </label>
      <label>태그 (쉼표 구분)
        <input id="res-tags" type="text" value="${esc(tagsStr)}" placeholder="예: CPI, UST, 연준">
      </label>
    </div>

    <label style="display:block;margin-top:10px;">핵심 요약 (목록 카드 및 상단 브리프 박스에 표시)
      <textarea id="res-summary" rows="2" placeholder="핵심 결론 2~3줄을 입력하세요">${esc(init.summary || '')}</textarea>
    </label>

    <div style="margin-top:10px;display:grid;grid-template-columns:1fr 1fr;gap:10px;">
      <label>시장 컨센서스 / 기준치 (프리뷰·리뷰용)
        <input id="res-cons" type="text" value="${esc(init.consensus || '')}" placeholder="예: Core CPI +0.3% MoM / NFP +180k">
      </label>
      <label>당사 뷰 / 핵심 판단 (프리뷰·리뷰용)
        <input id="res-view" type="text" value="${esc(init.house_view || '')}" placeholder="예: 주거비 둔화 지연 → 소폭 상방 리스크">
      </label>
    </div>

    <div style="margin-top:10px;display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;">
      <label style="font-size:11.5px;color:#b91c1c;">매파 서프라이즈 시나리오
        <textarea id="res-sc-hawk" rows="2" placeholder="예: Core ≥ +0.4% → 2Y +12bp">${esc(sc.hawkish || '')}</textarea>
      </label>
      <label style="font-size:11.5px;color:#1d4ed8;">컨센서스 부합 (Base)
        <textarea id="res-sc-base" rows="2" placeholder="예: 예상 부합 → 제한적 등락">${esc(sc.base || '')}</textarea>
      </label>
      <label style="font-size:11.5px;color:#0f766e;">비둘기 서프라이즈 시나리오
        <textarea id="res-sc-dove" rows="2" placeholder="예: Core ≤ +0.2% → 2Y -12bp">${esc(sc.dovish || '')}</textarea>
      </label>
    </div>

    <label style="display:block;margin-top:10px;">상세 본문 (Markdown 지원 · HTML/PDF 파일만 올릴 경우 비워도 됩니다)
      <textarea id="res-body" rows="6" style="font-family:monospace;font-size:12px;" placeholder="## 핵심 내용&#10;- 불릿 포인트&#10;**강조 텍스트**&#10;| 지표 | 예상 | 실제 |">${esc(init.body_md || '')}</textarea>
    </label>

    <label style="display:inline-flex;align-items:center;gap:6px;margin-top:8px;font-size:12px;font-weight:700;cursor:pointer;">
      <input id="res-pin" type="checkbox" ${init.pinned ? 'checked' : ''}> 상단 고정 (Pinned)
    </label>

    <div id="res-form-err" class="form-error" hidden style="margin-top:8px;"></div>
    <div class="dialog-actions" style="margin-top:14px;">
      <button type="button" id="res-cancel" class="btn">취소</button>
      <button type="submit" id="res-submit" class="btn primary">${isEdit ? '수정 저장' : '리서치 등록 및 게시'}</button>
    </div>
  </form>`;

  const handleFile = (file) => {
    if (!file) return;
    const er = $('#res-form-err');
    if (file.size > 40 * 1024 * 1024) {
      er.textContent = '파일 크기가 40MB를 초과합니다.';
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
            ? '등록 버튼을 누르면 슬라이드/페이지별 핵심 내용 · 표 · 차트가 자동 분석됩니다.'
            : ext === 'ppt'
            ? '구형 .ppt 파일은 PowerPoint에서 .pptx로 저장 후 올리시면 자동 차트 분석이 지원됩니다.'
            : '등록 버튼을 누르면 파일이 저장되고 클라우드에 동기화됩니다.';
        if (!$('#res-title').value.trim()) {
          $('#res-title').value = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
        }
        if (['html', 'htm', 'md', 'markdown', 'txt'].includes(ext)) {
          const txtReader = new FileReader();
          txtReader.onload = () => {
            const text = String(txtReader.result || '');
            if (ext === 'html' || ext === 'htm') {
              const m = text.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
              if (m && m[1].trim()) $('#res-title').value = m[1].trim();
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
  const pickBtn = $('#res-pick-btn');
  pickBtn.onclick = (e) => {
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
      $('#res-ev').value = t.event_type;
      $('#res-stance').value = t.stance;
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
      btn.textContent = uploadedFile && /\.(pptx|pdf)$/i.test(uploadedFile.file_name || '')
        ? '업로드 및 핵심내용·차트 자동 분석 중...'
        : '저장 중...';
      const payload = {
        action: isEdit ? 'update' : 'create',
        id: existingItem?.id,
        category: $('#res-cat').value,
        event_type: $('#res-ev').value,
        stance: $('#res-stance').value,
        date: $('#res-date').value,
        event_date: $('#res-evdate').value,
        author: $('#res-author').value.trim() || 'FITD Desk',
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
        ? ` (자동 분석 완료: ${an.analyzed_pages || 0}p · 차트 ${an.chart_count || 0}건 · 표 ${an.table_count || 0}건)`
        : '';
      ctx.toast((isEdit ? '리서치 자료를 수정했습니다.' : '리서치 자료를 등록했습니다.') + anMsg);
      await renderResearch($('#view'));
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

function renderSpotlight(items) {
  const prItems = items
    .filter((x) => x.category === 'PREVIEW' || x.category === 'REVIEW')
    .sort((a, b) => String(b.event_date || b.date || '').localeCompare(String(a.event_date || a.date || '')))
    .slice(0, 4);

  if (!prItems.length) {
    return `<div class="panel" style="margin-bottom:14px;padding:14px 16px;background:linear-gradient(135deg, rgba(37,99,235,0.06), rgba(13,148,136,0.06));border-color:rgba(37,99,235,0.25);">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
        <div>
          <div style="font-size:13.5px;font-weight:900;color:var(--ink);">주요 매크로 이벤트 Preview / Review 빠른 작성 · 업로드</div>
          <div class="muted" style="font-size:12px;margin-top:3px;">CPI · NFP · FOMC 프리뷰와 발표 리뷰를 올리면 상단에 가시성 높게 카드형으로 정리되고, 컨센서스·당사뷰·시나리오 대응표가 즉시 렌더링됩니다.</div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button type="button" class="btn primary res-quick-new" data-tpl="FOMC_PREVIEW" style="padding:5px 10px;font-size:11.5px;">+ FOMC 프리뷰</button>
          <button type="button" class="btn quiet res-quick-new" data-tpl="CPI_PREVIEW" style="padding:5px 10px;font-size:11.5px;">+ CPI 프리뷰</button>
          <button type="button" class="btn quiet res-quick-new" data-tpl="NFP_PREVIEW" style="padding:5px 10px;font-size:11.5px;">+ NFP 프리뷰</button>
          <button type="button" class="btn quiet res-quick-new" data-tpl="EVENT_REVIEW" style="padding:5px 10px;font-size:11.5px;">+ 이벤트 리뷰</button>
        </div>
      </div>
    </div>`;
  }

  return `<div style="margin-bottom:14px;">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
      <span style="font-size:12px;font-weight:800;color:var(--muted);">최근 이벤트 프리뷰 · 리뷰 스포트라이트 (클릭하여 즉시 열람)</span>
      <span class="muted" style="font-size:11px;">최신 ${prItems.length}건</span>
    </div>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(265px,1fr));gap:10px;">
      ${prItems
        .map((it) => {
          const cm = CAT_META[it.category] || CAT_META.NOTE;
          const em = EVENT_META[it.event_type] || EVENT_META.ETC;
          const sm = STANCE_META[it.stance] || STANCE_META.NEUTRAL;
          const isSel = it.id === selectedId;
          return `<div class="panel res-pick-card" data-id="${esc(it.id)}"
            style="padding:12px 14px;cursor:pointer;border-left:4px solid ${em.fg};${isSel ? 'outline:2px solid #2563eb;background:rgba(37,99,235,0.05);' : ''}">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:6px;flex-wrap:wrap;">
              <div style="display:flex;gap:4px;align-items:center;">
                ${badge(it.event_type || 'ETC', em)}
                ${badge(cm.label, cm)}
              </div>
              <span class="muted" style="font-size:11px;font-weight:700;">${esc(it.event_date || it.date || '')}</span>
            </div>
            <div style="font-size:13.5px;font-weight:900;color:var(--ink);line-height:1.35;margin-bottom:5px;">${esc(it.title)}</div>
            ${
              it.consensus || it.house_view
                ? `<div style="font-size:11.2px;padding:6px 8px;border-radius:7px;background:var(--panel2);border:1px solid var(--line);margin-bottom:5px;line-height:1.45;">
                    ${it.consensus ? `<div><b style="color:var(--muted);">컨센:</b> ${esc(it.consensus)}</div>` : ''}
                    ${it.house_view ? `<div><b style="color:#1d4ed8;">당사뷰:</b> ${esc(it.house_view)}</div>` : ''}
                  </div>`
                : ''
            }
            ${it.summary ? `<div class="muted" style="font-size:11.5px;line-height:1.45;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;">${esc(it.summary)}</div>` : ''}
            <div style="margin-top:6px;display:flex;justify-content:space-between;align-items:center;">
              ${badge(sm.label, sm)}
              <span class="muted" style="font-size:10.5px;">${it.file_type && it.file_type !== 'note' ? it.file_type.toUpperCase() + ' 첨부' : '브리프 노트'}</span>
            </div>
          </div>`;
        })
        .join('')}
    </div>
  </div>`;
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
                style="cursor:pointer;border:1px solid var(--line);border-radius:9px;overflow:hidden;background:#fff;transition:transform 0.12s;">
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
                ${badge(`${unit === '슬라이드' ? 'S' : 'P'}${sec.index}`, { bg: 'rgba(37,99,235,0.11)', fg: '#1d4ed8', bd: 'rgba(37,99,235,0.28)' })}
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

function renderReader(item) {
  if (!item) {
    return `<div style="padding:40px 20px;text-align:center;color:var(--muted);">
      <div style="font-size:14px;font-weight:700;margin-bottom:6px;">좌측 목록에서 리서치 자료를 선택하세요</div>
      <div style="font-size:12px;">2027 연간전망, 이벤트 프리뷰(CPI/NFP/FOMC), 리뷰 문서를 이 화면에서 바로 열람할 수 있습니다.</div>
    </div>`;
  }
  const cm = CAT_META[item.category] || CAT_META.NOTE;
  const em = EVENT_META[item.event_type] || EVENT_META.ETC;
  const sm = STANCE_META[item.stance] || STANCE_META.NEUTRAL;
  const sc = item.scenarios || {};
  const hasScenarios = Boolean(sc.hawkish || sc.base || sc.dovish);
  const hasExecBox = Boolean(item.summary || item.consensus || item.house_view || hasScenarios);
  const ftype = String(item.file_type || 'note').toLowerCase();
  const furl = item.file_url || '';

  let fileViewerHtml = '';
  if (furl) {
    if (ftype === 'html') {
      fileViewerHtml = `<div style="border:1px solid var(--line);border-radius:10px;overflow:hidden;background:#fff;">
        <div style="padding:7px 12px;background:var(--panel2);border-bottom:1px solid var(--line);display:flex;justify-content:space-between;align-items:center;font-size:11.5px;">
          <span><b>HTML 리포트 뷰어</b> · <code>${esc(item.file_name || furl)}</code></span>
          <a href="${esc(furl)}" target="_blank" rel="noopener" class="btn quiet" style="padding:3px 9px;font-size:11px;text-decoration:none;">새 탭 전체화면 ↗</a>
        </div>
        <iframe src="${esc(furl)}" title="${esc(item.title)}" style="width:100%;height:${readerExpanded ? '820px' : '700px'};border:0;display:block;background:#fff;"></iframe>
      </div>`;
    } else if (ftype === 'pdf') {
      fileViewerHtml = `<div style="border:1px solid var(--line);border-radius:10px;overflow:hidden;background:var(--panel2);">
        <div style="padding:7px 12px;border-bottom:1px solid var(--line);display:flex;justify-content:space-between;align-items:center;font-size:11.5px;">
          <span><b>PDF 리포트 뷰어</b> · <code>${esc(item.file_name)}</code> ${fmtSize(item.file_size)}</span>
          <div style="display:flex;gap:6px;">
            <a href="${esc(furl)}" target="_blank" rel="noopener" class="btn quiet" style="padding:3px 9px;font-size:11px;text-decoration:none;">새 탭 열기 ↗</a>
            <a href="${esc(furl)}" download="${esc(item.file_name)}" class="btn quiet" style="padding:3px 9px;font-size:11px;text-decoration:none;">다운로드</a>
          </div>
        </div>
        <iframe src="${esc(furl)}#view=FitH" title="${esc(item.title)}" style="width:100%;height:${readerExpanded ? '820px' : '700px'};border:0;display:block;"></iframe>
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
        <a href="${esc(furl)}" download="${esc(item.file_name)}" class="btn primary" style="text-decoration:none;padding:6px 12px;font-size:12px;">파일 다운로드</a>
      </div>`;
    }
  }

  const mdHtml = item.body_md ? renderMarkdown(item.body_md) : '';

  return `<div style="padding:14px 16px;display:flex;flex-direction:column;gap:12px;">
    <!-- HEADER -->
    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;border-bottom:1px solid var(--line);padding-bottom:12px;">
      <div style="flex:1;min-width:240px;">
        <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;margin-bottom:6px;">
          ${badge(cm.label + ' · ' + cm.ko, cm)}
          ${badge(item.event_type || 'ETC', em)}
          ${badge(sm.label, sm)}
          ${item.pinned ? badge('📌 상단 고정', { bg: 'rgba(217,119,6,0.14)', fg: '#b45309', bd: 'rgba(217,119,6,0.34)' }) : ''}
        </div>
        <h2 style="margin:0 0 6px;font-size:18px;line-height:1.35;">${esc(item.title)}</h2>
        <div class="muted" style="font-size:11.8px;display:flex;gap:10px;flex-wrap:wrap;">
          <span>작성일 <b>${esc(item.date || '—')}</b></span>
          ${item.event_date ? `<span>이벤트일 <b>${esc(item.event_date)}</b></span>` : ''}
          <span>작성자 <b>${esc(item.author || 'FITD Desk')}</b></span>
          ${(item.tags || []).length ? `<span>${item.tags.map((t) => `#${esc(t)}`).join(' ')}</span>` : ''}
        </div>
      </div>
      <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;">
        ${furl ? `<a href="${esc(furl)}" target="_blank" rel="noopener" class="btn quiet" style="padding:4px 9px;font-size:11.5px;text-decoration:none;">새 창 ↗</a>` : ''}
        ${(ftype === 'pptx' || ftype === 'pdf') && !item._browser_local ? `<button type="button" class="btn quiet" id="res-analyze-btn" data-id="${esc(item.id)}" style="padding:4px 9px;font-size:11.5px;border-color:rgba(13,148,136,0.45);color:#0f766e;">${item.analysis ? '자동 재분석' : '핵심·차트 자동분석'}</button>` : ''}
        <button type="button" class="btn quiet" id="res-pin-btn" data-id="${esc(item.id)}" style="padding:4px 9px;font-size:11.5px;">${item.pinned ? '고정 해제' : '상단 고정'}</button>
        <button type="button" class="btn quiet" id="res-edit-btn" data-id="${esc(item.id)}" style="padding:4px 9px;font-size:11.5px;">수정</button>
        ${!item.builtin ? `<button type="button" class="btn quiet" id="res-del-btn" data-id="${esc(item.id)}" style="padding:4px 9px;font-size:11.5px;color:#dc2626;">삭제</button>` : ''}
      </div>
    </div>

    ${
      item._browser_local && (ftype === 'pptx' || ftype === 'pdf')
        ? `<div style="padding:10px 13px;border-radius:9px;background:rgba(217,119,6,0.11);border:1px solid rgba(217,119,6,0.35);font-size:12px;color:#b45309;line-height:1.5;">
            <b>브라우저 임시 저장 상태:</b> 현재 로컬 데스크 서버(<code>localhost:8090</code>)에 연결되지 않아 자동 분석이 생략되었습니다. 데스크 PC에서 <code>http://localhost:8090/#research</code>(또는 로컬 서버가 켜진 상태의 GitHub Pages)에서 다시 올리시면 <b>슬라이드 핵심 내용 · 표 · 차트가 자동 추출</b>되어 모든 PC에 공유됩니다.
          </div>`
        : ''
    }

    <!-- EXECUTIVE BRIEF BOX (SUMMARY / CONSENSUS VS HOUSE VIEW / SCENARIOS) -->
    ${
      hasExecBox
        ? `<div style="display:flex;flex-direction:column;gap:10px;">
            ${
              item.summary
                ? `<div style="padding:11px 14px;border-radius:10px;background:var(--panel2);border-left:4px solid ${cm.fg};font-size:13px;line-height:1.6;">
                    <div style="font-size:11px;font-weight:800;color:${cm.fg};margin-bottom:3px;">EXECUTIVE SUMMARY</div>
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
                      <div style="font-size:10.5px;font-weight:800;color:#1d4ed8;margin-bottom:3px;">당사 뷰 / 핵심 판단</div>
                      <div style="font-size:13px;font-weight:800;color:var(--ink);">${esc(item.house_view || '—')}</div>
                    </div>
                  </div>`
                : ''
            }
            ${
              hasScenarios
                ? `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:8px;">
                    <div style="padding:10px 12px;border-radius:9px;background:rgba(220,38,38,0.06);border:1px solid rgba(220,38,38,0.28);">
                      <div style="font-size:11px;font-weight:900;color:#b91c1c;margin-bottom:4px;">▲ 매파 서프라이즈 (Hawkish)</div>
                      <div style="font-size:12px;line-height:1.5;color:var(--ink);">${esc(sc.hawkish || '—')}</div>
                    </div>
                    <div style="padding:10px 12px;border-radius:9px;background:rgba(37,99,235,0.06);border:1px solid rgba(37,99,235,0.28);">
                      <div style="font-size:11px;font-weight:900;color:#1d4ed8;margin-bottom:4px;">● 컨센서스 부합 (Base)</div>
                      <div style="font-size:12px;line-height:1.5;color:var(--ink);">${esc(sc.base || '—')}</div>
                    </div>
                    <div style="padding:10px 12px;border-radius:9px;background:rgba(13,148,136,0.07);border:1px solid rgba(13,148,136,0.30);">
                      <div style="font-size:11px;font-weight:900;color:#0f766e;margin-bottom:4px;">▼ 비둘기 서프라이즈 (Dovish)</div>
                      <div style="font-size:12px;line-height:1.5;color:var(--ink);">${esc(sc.dovish || '—')}</div>
                    </div>
                  </div>`
                : ''
            }
          </div>`
        : ''
    }

    <!-- AUTO-EXTRACTED PPTX / PDF ANALYSIS (TAKEAWAYS + CHART GALLERY + SLIDE CARDS) -->
    ${renderAutoAnalysisView(item)}

    <!-- MARKDOWN BODY -->
    ${
      mdHtml
        ? `<div style="padding:12px 16px;border-radius:10px;border:1px solid var(--line);background:var(--panel);font-size:13px;">
            ${mdHtml}
          </div>`
        : ''
    }

    <!-- ATTACHED FILE VIEWER (HTML / PDF / IMAGE / DOWNLOAD) -->
    ${fileViewerHtml}
  </div>`;
}

export async function renderResearch(target) {
  if (!target) return;
  if (!catalog) {
    target.innerHTML = '<div class="panel" style="padding:28px;text-align:center;"><div class="spinner" style="margin:0 auto 12px;"></div><b>리서치 라이브러리를 불러오는 중입니다...</b></div>';
  }
  const data = await fetchCatalog(false);
  const allItems = Array.isArray(data?.items) ? data.items : [];

  const counts = {
    ALL: allItems.length,
    PREVIEW: allItems.filter((x) => x.category === 'PREVIEW').length,
    REVIEW: allItems.filter((x) => x.category === 'REVIEW').length,
    OUTLOOK: allItems.filter((x) => x.category === 'OUTLOOK').length,
    NOTE: allItems.filter((x) => x.category === 'NOTE').length,
  };

  const q = searchQuery.trim().toLowerCase();
  const filtered = allItems
    .filter((it) => {
      if (activeCat !== 'ALL' && it.category !== activeCat) return false;
      if (activeEvent !== 'ALL' && it.event_type !== activeEvent) return false;
      if (q) {
        const hay = `${it.title} ${it.summary} ${it.consensus} ${it.house_view} ${it.event_type} ${it.category} ${(it.tags || []).join(' ')} ${it.body_md || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      return String(b.date || '').localeCompare(String(a.date || ''));
    });

  if (!selectedId || !allItems.some((x) => x.id === selectedId)) {
    selectedId = filtered[0]?.id || allItems[0]?.id || null;
  }
  const curItem = allItems.find((x) => x.id === selectedId) || filtered[0] || null;

  target.innerHTML = `
    <!-- TOP COMMAND BAR -->
    <div class="panel" style="padding:12px 14px;margin-bottom:14px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
      <div style="display:flex;align-items:center;flex-wrap:wrap;gap:8px;">
        <div class="segmented" role="group" aria-label="리서치 카테고리">
          <button type="button" data-res-cat="ALL" class="${activeCat === 'ALL' ? 'on' : ''}">전체 (${counts.ALL})</button>
          <button type="button" data-res-cat="PREVIEW" class="${activeCat === 'PREVIEW' ? 'on' : ''}">Preview 프리뷰 (${counts.PREVIEW})</button>
          <button type="button" data-res-cat="REVIEW" class="${activeCat === 'REVIEW' ? 'on' : ''}">Review 리뷰 (${counts.REVIEW})</button>
          <button type="button" data-res-cat="OUTLOOK" class="${activeCat === 'OUTLOOK' ? 'on' : ''}">2027 Outlook (${counts.OUTLOOK})</button>
          <button type="button" data-res-cat="NOTE" class="${activeCat === 'NOTE' ? 'on' : ''}">Note (${counts.NOTE})</button>
        </div>
      </div>
      <div style="display:flex;align-items:center;flex-wrap:wrap;gap:8px;">
        <input id="res-search" type="text" placeholder="제목 · CPI · FOMC · 태그 검색..." value="${esc(searchQuery)}" style="width:200px;font-size:12px;padding:5px 10px;">
        <button type="button" class="btn quiet" id="res-expand-btn" style="padding:5px 10px;font-size:12px;">${readerExpanded ? '◫ 좌우 분할 보기' : '⤢ 리포트 넓게 보기'}</button>
        <button type="button" class="btn primary" id="res-new-btn" style="padding:6px 12px;font-size:12px;">+ 자료 업로드 / 작성</button>
      </div>
    </div>

    <!-- EVENT QUICK FILTER CHIPS -->
    <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:12px;">
      <span class="muted" style="font-size:11.5px;font-weight:700;margin-right:2px;">이벤트 필터:</span>
      ${['ALL', 'FOMC', 'CPI', 'NFP', 'PCE', 'ECB', 'BOJ', 'BOK', 'GDP', 'OUTLOOK', 'ETC']
        .map((ev) => {
          const on = activeEvent === ev;
          return `<button type="button" data-res-ev="${ev}"
            style="cursor:pointer;padding:3px 9px;border-radius:999px;font-size:11px;font-weight:700;border:1px solid ${on ? '#2563eb' : 'var(--line)'};background:${on ? 'rgba(37,99,235,0.13)' : 'var(--panel)'};color:${on ? '#1d4ed8' : 'var(--muted)'};">
            ${ev === 'ALL' ? '전체' : ev}
          </button>`;
        })
        .join('')}
    </div>

    <!-- HIGH-VISIBILITY PREVIEW / REVIEW SPOTLIGHT -->
    ${activeCat === 'ALL' || activeCat === 'PREVIEW' || activeCat === 'REVIEW' ? renderSpotlight(allItems) : ''}

    <!-- MAIN SPLIT-PANE LIBRARY & READER -->
    <div style="display:grid;grid-template-columns:${readerExpanded ? '1fr' : 'minmax(320px,0.9fr) minmax(520px,1.75fr)'};gap:14px;align-items:start;">
      <!-- LEFT: LIBRARY LIST -->
      <div class="panel" style="overflow:hidden;">
        <div class="panel-head">
          <div>
            <h2 style="margin:0;">리서치 아카이브 <span class="count">${filtered.length}건</span></h2>
            <small>상단 고정 항목 우선 · 최신순 정렬</small>
          </div>
        </div>
        <div style="max-height:780px;overflow-y:auto;padding:8px;display:flex;flex-direction:column;gap:7px;">
          ${
            filtered.length
              ? filtered
                  .map((it) => {
                    const cm = CAT_META[it.category] || CAT_META.NOTE;
                    const em = EVENT_META[it.event_type] || EVENT_META.ETC;
                    const isSel = it.id === curItem?.id;
                    return `<div class="res-list-item" data-id="${esc(it.id)}"
                      style="padding:10px 12px;border-radius:9px;cursor:pointer;border:${isSel ? '2px solid #2563eb' : '1px solid var(--line)'};background:${isSel ? 'rgba(37,99,235,0.06)' : 'var(--panel2)'};transition:all 0.12s;">
                      <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;margin-bottom:5px;flex-wrap:wrap;">
                        <div style="display:flex;gap:4px;align-items:center;">
                          ${it.pinned ? '<span title="상단 고정" style="font-size:11px;">📌</span>' : ''}
                          ${badge(cm.label, cm)}
                          ${it.event_type && it.event_type !== it.category ? badge(it.event_type, em) : ''}
                        </div>
                        <span class="muted" style="font-size:10.8px;font-weight:700;">${esc(it.date || '')}</span>
                      </div>
                      <div style="font-size:13px;font-weight:800;color:var(--ink);line-height:1.35;">${esc(it.title)}</div>
                      ${it.summary ? `<div class="muted" style="font-size:11.3px;margin-top:4px;line-height:1.42;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;">${esc(it.summary)}</div>` : ''}
                      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:6px;font-size:10.5px;color:var(--muted);">
                        <span>${esc(it.author || 'FITD Desk')}${it.event_date && it.category !== 'OUTLOOK' ? ` · 발표 ${esc(it.event_date)}` : ''}</span>
                        <span style="font-weight:700;">${it.file_type && it.file_type !== 'note' ? it.file_type.toUpperCase() : 'NOTE'}</span>
                      </div>
                    </div>`;
                  })
                  .join('')
              : `<div style="padding:28px 14px;text-align:center;color:var(--muted);font-size:12.5px;">
                  조건에 맞는 리서치 자료가 없습니다.<br>우측 상단 <b>[+ 자료 업로드 / 작성]</b> 버튼으로 새 자료를 추가하세요.
                </div>`
          }
        </div>
      </div>

      <!-- RIGHT: DOCUMENT READER -->
      <div class="panel" style="min-height:600px;">
        ${renderReader(curItem)}
      </div>
    </div>
  `;

  // Bind events
  target.querySelectorAll('[data-res-cat]').forEach((b) => {
    b.onclick = () => {
      activeCat = b.dataset.resCat;
      renderResearch(target);
    };
  });
  target.querySelectorAll('[data-res-ev]').forEach((b) => {
    b.onclick = () => {
      activeEvent = b.dataset.resEv;
      renderResearch(target);
    };
  });
  const searchEl = target.querySelector('#res-search');
  if (searchEl) {
    searchEl.oninput = () => {
      searchQuery = searchEl.value;
      renderResearch(target);
      const el2 = target.querySelector('#res-search');
      if (el2) {
        el2.focus();
        el2.setSelectionRange(el2.value.length, el2.value.length);
      }
    };
  }
  const expBtn = target.querySelector('#res-expand-btn');
  if (expBtn) {
    expBtn.onclick = () => {
      readerExpanded = !readerExpanded;
      renderResearch(target);
    };
  }
  const newBtn = target.querySelector('#res-new-btn');
  if (newBtn) {
    newBtn.onclick = () => openResearchModal(null, null);
  }
  target.querySelectorAll('.res-quick-new').forEach((b) => {
    b.onclick = () => openResearchModal(null, b.dataset.tpl);
  });
  target.querySelectorAll('.res-list-item, .res-pick-card').forEach((el) => {
    el.onclick = () => {
      selectedId = el.dataset.id;
      renderResearch(target);
    };
  });
  const pinBtn = target.querySelector('#res-pin-btn');
  if (pinBtn) {
    pinBtn.onclick = async () => {
      try {
        await ctx.api('/api/research', { action: 'toggle_pin', id: pinBtn.dataset.id });
        catalog = null;
        await renderResearch(target);
      } catch (e) {
        ctx.toast('고정 변경 실패: ' + e.message);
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
        await renderResearch(target);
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
        await renderResearch(target);
      } catch (e) {
        ctx.toast('삭제 실패: ' + e.message);
      }
    };
  }
}
