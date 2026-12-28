/**
 * CareerHub 2027 - Milestone 3
 * 자소서 스플릿 에디터 (STAR 참조 삽입, 공백 포함/제외 글자 수, 타사 기업명 오기재 자동 감지·하이라이트, 버전 저장/복원)
 */

import { store } from '../store.js';
import {
  calcDDay,
  copyToClipboard,
  countChars,
  escapeHtml,
  formatDateTime,
  generateId,
  getTodayString,
  showToast,
} from '../utils.js';

const STATUS_LABELS = {
  interested: '관심 공고',
  writing: '서류 작성 중',
  submitted: '서류 제출 완료',
  interview: '면접/전형 중',
  result: '최종 결과',
};

// 실전 자소서 문항 프리셋 4종
const ESSAY_PRESETS = [
  {
    id: 'motivation',
    label: '지원동기',
    charLimit: 800,
    question: '지원 동기 및 입사 후 직무 수행 계획을 구체적으로 기술하시오.',
  },
  {
    id: 'competency',
    label: '직무역량',
    charLimit: 500,
    question: '지원 직무와 관련된 본인의 핵심 역량과 이를 입증할 수 있는 경험을 기술하시오.',
  },
  {
    id: 'conflict',
    label: '갈등해결',
    charLimit: 500,
    question: '팀 프로젝트 또는 조직 활동 중 의견 충돌이나 어려움을 극복하고 협업한 경험을 기술하시오.',
  },
  {
    id: 'vision',
    label: '입사 후 포부',
    charLimit: 500,
    question: '입사 후 이루고 싶은 목표와 이를 달성하기 위한 구체적인 실행 방안을 작성하시오.',
  },
];

// 에디터 UI 상태
const ui = {
  activeJobId: null,
  activeEssayId: null,
  refPanelTab: 'star', // 'star' | 'jd'
  refSearch: '',
  refMatchTrackOnly: false,
  focusMode: false,
};

let activeResizeObserver = null;
let activeKeydownHandler = null;

/** 집중 쓰기 모드 DOM 반영 */
function syncFocusModeClass(active) {
  const shell = document.getElementById('app-shell');
  shell?.classList.toggle('focus-mode', Boolean(active));
}

/** 탭 전환 시 분리된 DOM에 대한 ResizeObserver, 단축키, 집중 모드 정리 */
export function cleanupEssayEditor(resetFocus = true) {
  if (activeResizeObserver) {
    activeResizeObserver.disconnect();
    activeResizeObserver = null;
  }
  if (activeKeydownHandler) {
    window.removeEventListener('keydown', activeKeydownHandler);
    activeKeydownHandler = null;
  }
  if (resetFocus) {
    ui.focusMode = false;
    syncFocusModeClass(false);
  }
}

/** 외부 모듈(Milestone 4 칸반 등)에서 특정 공고/문항을 바로 열기 위한 헬퍼 */
export function openEssayInEditor(jobId, essayId = null) {
  ui.activeJobId = jobId;
  ui.activeEssayId = essayId;
  store.update((draft) => {
    draft.settings.activeTab = 'editor';
  });
}

/** 정규식 특수문자 이스케이프 */
function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * 현재 공고를 제외한 파이프라인 타사 기업명(및 별칭) + 사용자 추가 금지어 목록 구성
 */
function buildForbiddenEntries(state, currentJob) {
  const ownNames = new Set(
    [currentJob?.companyName, ...(currentJob?.companyAliases || [])]
      .map((s) => String(s || '').trim().toLowerCase())
      .filter(Boolean)
  );

  const entryMap = new Map();

  // 1) 파이프라인의 다른 공고 기업명 및 별칭
  for (const job of state.pipeline || []) {
    if (!currentJob || job.id === currentJob.id) continue;
    const candidates = [job.companyName, ...(job.companyAliases || [])];
    for (const raw of candidates) {
      const term = String(raw || '').trim();
      if (!term) continue;
      const lower = term.toLowerCase();
      if (ownNames.has(lower)) continue;
      if (!entryMap.has(lower)) {
        entryMap.set(lower, {
          term,
          lower,
          source: 'otherCompany',
          sourceLabel: `타사 공고: ${job.companyName}`,
        });
      }
    }
  }

  // 2) 사용자 추가 금지어 목록
  for (const raw of state.settings?.customForbiddenWords || []) {
    const term = String(raw || '').trim();
    if (!term) continue;
    const lower = term.toLowerCase();
    if (!entryMap.has(lower)) {
      entryMap.set(lower, {
        term,
        lower,
        source: 'custom',
        sourceLabel: '사용자 금지어',
      });
    }
  }

  // 긴 단어 우선 매칭되도록 길이 내림차순 정렬
  return Array.from(entryMap.values()).sort((a, b) => b.term.length - a.term.length);
}

/** 자소서 로컬 퇴고 도우미: 만연체·어미 연속 반복·단어 과다 반복·추상 클리셰 실시간 분석 */
function analyzeWritingQuality(text) {
  const source = String(text || '').trim();
  if (!source) {
    return { isEmpty: true, issues: [], sentenceCount: 0 };
  }

  const sentences = source
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);

  const issues = [];

  // 1) 만연체 문장 감지 (90자 초과)
  const longSentences = sentences.filter((s) => s.length > 90);
  if (longSentences.length > 0) {
    const longest = longSentences.slice().sort((a, b) => b.length - a.length)[0];
    issues.push({
      level: 'warn',
      tag: `만연체 ${longSentences.length}문장`,
      message: `90자 초과 문장이 ${longSentences.length}개 있습니다 (최장 ${longest.length}자: "${longest.slice(0, 26)}…"). 두 문장으로 나누면 가독성이 높아집니다.`,
    });
  }

  // 2) 동일 종결 어미 3연속 반복 감지 (예: ~했습니다 / ~습니다 3연속)
  const endingRe = /(했습니다|합니다|였습니다|입니다|되었습니다|있습니다|겠습니다|보았습니다|느꼈습니다|배웠습니다|습니다)[.!?]?$/;
  let streakEnding = '';
  let streakCount = 0;
  const repeatedEndings = new Set();
  for (const s of sentences) {
    const m = s.match(endingRe);
    const cur = m ? m[1] : '';
    if (cur && cur === streakEnding) {
      streakCount += 1;
      if (streakCount >= 3) repeatedEndings.add(cur);
    } else {
      streakEnding = cur;
      streakCount = cur ? 1 : 0;
    }
  }
  if (repeatedEndings.size > 0) {
    issues.push({
      level: 'info',
      tag: '어미 반복',
      message: `${Array.from(repeatedEndings).map((e) => `"~${e}"`).join(', ')} 어미가 3문장 연속 반복됩니다. 어미를 다양하게 변주해 보세요.`,
    });
  }

  // 3) 동일 단어 과다 반복 감지 (5회 이상)
  const stopWords = new Set([
    '그리고', '하지만', '그러나', '따라서', '또한', '통해', '위해', '대한', '관련',
    '있는', '하는', '되는', '있으며', '하며', '것을', '것이', '것으로', '등을', '등의',
    '저는', '제가', '본인은', '이를', '이에', '가장', '매우', '함께', '직접', '바탕으로',
    '했습니다', '합니다', '입니다', '였습니다', '되었습니다', '있습니다', '겠습니다',
  ]);
  const wordFreq = new Map();
  const koTokens = source.match(/[가-힣]{2,}/g) || [];
  for (const w of koTokens) {
    if (stopWords.has(w)) continue;
    wordFreq.set(w, (wordFreq.get(w) || 0) + 1);
  }
  const overused = Array.from(wordFreq.entries())
    .filter(([, cnt]) => cnt >= 5)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3);
  if (overused.length > 0) {
    issues.push({
      level: 'info',
      tag: '단어 반복',
      message: `특정 표현이 자주 반복됩니다: ${overused.map(([w, c]) => `"${w}"(${c}회)`).join(', ')}. 유의어로 바꿔 보세요.`,
    });
  }

  // 4) 추상적 클리셰 표현 감지
  const clichePatterns = [
    '열심히 하겠습니다',
    '최선을 다하겠습니다',
    '최선을 다해',
    '귀사의 발전에 이바지',
    '발전에 이바지',
    '뼈를 묻',
    '성실함을 바탕으로',
    '무한한 가능성',
    '꾸준히 노력하겠습니다',
    '적극적으로 기여하겠습니다',
    '항상 배우는 자세로',
    '초심을 잃지',
  ];
  const hitCliches = clichePatterns.filter((p) => source.includes(p));
  if (hitCliches.length > 0) {
    issues.push({
      level: 'warn',
      tag: `클리셰 ${hitCliches.length}건`,
      message: `추상적 표현(${hitCliches.slice(0, 3).map((c) => `"${c}"`).join(', ')})이 감지되었습니다. 구체적인 수치·행동 계획으로 바꾸면 설득력이 높아집니다.`,
    });
  }

  return { isEmpty: false, issues, sentenceCount: sentences.length };
}

/** 본문 내 오기재/금지어 감지 및 하이라이트 HTML 생성 */
function analyzeForbiddenMatches(text, entries) {
  const sourceText = String(text ?? '');
  if (!entries.length || !sourceText) {
    const safe = escapeHtml(sourceText);
    return {
      matches: [],
      totalCount: 0,
      highlightedHtml: sourceText.endsWith('\n') ? `${safe} ` : safe,
    };
  }

  const pattern = entries.map((e) => escapeRegExp(e.term)).join('|');
  const regex = new RegExp(pattern, 'gi');
  const entryByLower = new Map(entries.map((e) => [e.lower, e]));
  const hitCounts = new Map();

  let html = '';
  let lastIndex = 0;
  let totalCount = 0;
  let match;

  while ((match = regex.exec(sourceText)) !== null) {
    const start = match.index;
    const matchedStr = match[0];
    if (start > lastIndex) {
      html += escapeHtml(sourceText.slice(lastIndex, start));
    }
    html += `<mark class="forbidden-mark">${escapeHtml(matchedStr)}</mark>`;
    lastIndex = start + matchedStr.length;
    totalCount += 1;

    const lower = matchedStr.toLowerCase();
    const meta = entryByLower.get(lower) || {
      term: matchedStr,
      lower,
      source: 'custom',
      sourceLabel: '금지어',
    };
    const prev = hitCounts.get(lower);
    if (prev) {
      prev.count += 1;
    } else {
      hitCounts.set(lower, { ...meta, count: 1 });
    }
  }

  if (lastIndex < sourceText.length) {
    html += escapeHtml(sourceText.slice(lastIndex));
  }
  if (sourceText.endsWith('\n')) {
    html += ' ';
  }

  return {
    matches: Array.from(hitCounts.values()),
    totalCount,
    highlightedHtml: html,
  };
}

/** 선택된 공고와 문항 유효성 보정 */
function resolveSelection(state) {
  const pipeline = state.pipeline || [];
  if (pipeline.length === 0) {
    ui.activeJobId = null;
    ui.activeEssayId = null;
    return { currentJob: null, currentEssay: null };
  }

  let currentJob = pipeline.find((j) => j.id === ui.activeJobId);
  if (!currentJob) {
    // 서류 작성 중(writing) 공고를 기본 우선 선택
    currentJob = pipeline.find((j) => j.status === 'writing') || pipeline[0];
    ui.activeJobId = currentJob.id;
  }

  const essays = currentJob.essays || [];
  let currentEssay = essays.find((es) => es.id === ui.activeEssayId);
  if (!currentEssay) {
    currentEssay = essays[0] || null;
    ui.activeEssayId = currentEssay ? currentEssay.id : null;
  }

  return { currentJob, currentEssay };
}

/** 현재 공고 전체 문항을 내보내기용 평문 텍스트로 포맷팅 */
function buildAllEssaysPlainText(currentJob) {
  const essays = currentJob.essays || [];
  const headerLines = [
    `[${currentJob.companyName}] ${currentJob.positionTitle}`,
    `마감일: ${currentJob.deadline || '미정'} | 지역: ${currentJob.region || '미정'} | 어학: ${currentJob.languageReqLabel || currentJob.languageReq || '-'}`,
    '============================================================',
    '',
  ];

  const bodyBlocks = essays.map((es, idx) => {
    const c = countChars(es.content || '');
    const limit = Number(es.charLimit) || 500;
    return [
      `[문항 ${idx + 1}] ${es.question || '(질문 미입력)'}`,
      `(공백 포함 ${c.withSpaces}자 / 공백 제외 ${c.withoutSpaces}자 · 목표 ${limit}자)`,
      '------------------------------------------------------------',
      (es.content || '').trim() || '(작성된 내용 없음)',
      '',
    ].join('\n');
  });

  return [...headerLines, ...bodyBlocks].join('\n').trim() + '\n';
}

/** 공고 내 전체 문항에 타사 기업명/금지어 오기재가 있는지 점검 */
function countForbiddenAcrossJob(currentJob, forbiddenEntries) {
  let total = 0;
  for (const es of currentJob.essays || []) {
    const res = analyzeForbiddenMatches(es.content || '', forbiddenEntries);
    total += res.totalCount;
  }
  return total;
}

/** 프리셋 문항 즉시 추가 헬퍼 */
function addPresetEssayToJob(currentJob, preset) {
  const nowIso = new Date().toISOString();
  const newEssay = {
    id: generateId('essay'),
    question: `[${preset.label}] ${preset.question}`,
    charLimit: preset.charLimit,
    countMode: 'withSpaces',
    content: '',
    linkedExperienceIds: [...(currentJob.pinnedExperienceIds || [])],
    versions: [],
    updatedAt: nowIso,
  };
  ui.activeEssayId = newEssay.id;
  store.update((draft) => {
    const job = draft.pipeline.find((j) => j.id === currentJob.id);
    if (!job) return;
    job.essays = [...(job.essays || []), newEssay];
    job.updatedAt = nowIso;
  });
  showToast(`[${preset.label}] 문항(${preset.charLimit}자)이 추가되었습니다.`, 'success');
}

/** 자소서 스플릿 에디터 메인 탭 렌더링 */
export function renderEssayEditorTab(container, state) {
  cleanupEssayEditor(false);
  syncFocusModeClass(ui.focusMode);

  const pipeline = state.pipeline || [];
  const { currentJob, currentEssay } = resolveSelection(state);

  if (!currentJob) {
    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">자소서 스플릿 에디터</h1>
          <p class="page-subtitle">지원 공고에 연결된 자기소개서 문항을 작성하고 타사 기업명 오기재를 자동 감지합니다.</p>
        </div>
      </div>
      <div class="empty-state-box">
        등록된 지원 공고가 없습니다. 지원 공고를 먼저 추가해 주세요.
      </div>
    `;
    return;
  }

  const dday = calcDDay(currentJob.deadline);
  const essays = currentJob.essays || [];
  const forbiddenEntries = buildForbiddenEntries(state, currentJob);
  const otherCompanyEntries = forbiddenEntries.filter((e) => e.source === 'otherCompany');
  const customForbiddenWords = state.settings?.customForbiddenWords || [];

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">자소서 스플릿 에디터</h1>
        <p class="page-subtitle">
          좌측 STAR 경험을 보면서 우측에 바로 작성하세요. 타사 기업명 오기재를 실시간으로 감지해 경고합니다.
        </p>
      </div>
      <div style="display:flex; gap:8px; flex-wrap:wrap;">
        <button
          type="button"
          class="btn ${ui.focusMode ? 'btn-primary' : ''}"
          id="editor-focus-mode-btn"
          title="사이드바와 상단 헤더를 숨기고 자소서 작성에만 집중합니다."
        >
          ${ui.focusMode ? '✕ 집중 모드 종료' : '⛶ 집중 쓰기 모드'}
        </button>
        <button type="button" class="btn" id="editor-copy-all-essays" title="이 공고의 모든 문항을 한 번에 클립보드 복사">
          📋 전체 문항 복사
        </button>
        <button type="button" class="btn" id="editor-export-txt-btn" title="이 공고의 모든 문항을 .txt 파일로 다운로드">
          ⬇ .txt 내보내기
        </button>
        <button type="button" class="btn btn-primary" id="editor-add-essay-btn">+ 새 문항 추가</button>
      </div>
    </div>

    <!-- 상단 공고 & 문항 선택 바 -->
    <section class="editor-topbar" aria-label="지원 공고 및 문항 선택">
      <div class="editor-topbar-row">
        <div class="editor-job-select-wrap">
          <label class="form-label" for="editor-job-select" style="margin:0; white-space:nowrap;">지원 공고</label>
          <select class="select" id="editor-job-select">
            ${pipeline
              .map((job) => {
                const statusLabel = STATUS_LABELS[job.status] || job.status;
                return `
                  <option value="${escapeHtml(job.id)}" ${job.id === currentJob.id ? 'selected' : ''}>
                    [${escapeHtml(statusLabel)}] ${escapeHtml(job.companyName)} · ${escapeHtml(job.positionTitle)} (${(job.essays || []).length}문항)
                  </option>
                `;
              })
              .join('')}
          </select>
        </div>

        <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
          <span class="copy-chip ${dday.isUrgent ? 'copy-chip--danger' : 'copy-chip--accent'}" style="pointer-events:none;">
            ${escapeHtml(dday.label)}${currentJob.deadline ? ` (${escapeHtml(currentJob.deadline)})` : ''}
          </span>
          <span class="copy-chip" style="pointer-events:none;">${escapeHtml(currentJob.region || '지역 미정')}</span>
          <span class="copy-chip copy-chip--warning" style="pointer-events:none;">어학: ${escapeHtml(currentJob.languageReqLabel || currentJob.languageReq)}</span>
          ${(currentJob.tracks || [])
            .map((tr) => `<span class="copy-chip copy-chip--success" style="pointer-events:none;">${escapeHtml(tr)}</span>`)
            .join('')}
        </div>
      </div>

      <div class="essay-tabs-row" role="tablist" aria-label="문항 목록">
        ${essays
          .map((es, idx) => {
            const c = countChars(es.content || '');
            const activeCount = es.countMode === 'withoutSpaces' ? c.withoutSpaces : c.withSpaces;
            const active = currentEssay && es.id === currentEssay.id;
            return `
              <button
                type="button"
                role="tab"
                aria-selected="${active}"
                class="essay-tab-btn ${active ? 'active' : ''}"
                data-select-essay="${escapeHtml(es.id)}"
                title="${escapeHtml(es.question)}"
              >
                <span>문항 ${idx + 1}</span>
                <span class="tab-meta" data-essay-tab-count="${escapeHtml(es.id)}">${activeCount}/${es.charLimit || 500}자</span>
              </button>
            `;
          })
          .join('')}
        <button type="button" class="btn btn-sm btn-ghost" id="editor-inline-add-essay">+ 문항 추가</button>
        <span style="margin-left:auto; display:inline-flex; align-items:center; gap:5px; flex-wrap:wrap;">
          <span class="text-muted" style="font-size:11px;">빠른 프리셋:</span>
          ${ESSAY_PRESETS.map(
            (p) => `
              <button
                type="button"
                class="btn btn-sm btn-ghost"
                style="padding:3px 7px; font-size:11px; border:1px dashed var(--border-default);"
                data-quick-preset="${p.id}"
                title="${escapeHtml(p.question)} (${p.charLimit}자)"
              >
                + ${escapeHtml(p.label)}
              </button>
            `
          ).join('')}
        </span>
      </div>
    </section>

    <div class="essay-split-layout">
      <!-- 좌측: [STAR 참조 | 공고 JD·키워드] 탭 패널 + 오기재 감시/금지어 패널 -->
      <aside class="essay-ref-pane" aria-label="STAR 참조, 공고 JD 및 오기재 감시 패널">
        <section class="card">
          <div class="card-header" style="flex-direction:column; align-items:stretch; gap:10px;">
            <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;">
              <div class="segmented-tabs" role="tablist" aria-label="좌측 참조 패널 전환" style="width:100%;">
                <button
                  type="button"
                  role="tab"
                  aria-selected="${ui.refPanelTab === 'star'}"
                  class="segmented-tab ${ui.refPanelTab === 'star' ? 'active' : ''}"
                  data-ref-tab="star"
                  style="flex:1; justify-content:center;"
                >
                  ★ STAR 참조
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected="${ui.refPanelTab === 'jd'}"
                  class="segmented-tab ${ui.refPanelTab === 'jd' ? 'active' : ''}"
                  data-ref-tab="jd"
                  style="flex:1; justify-content:center;"
                >
                  📋 공고 JD·키워드
                </button>
              </div>
            </div>
            <p class="card-subtitle" style="margin:0;">
              ${
                ui.refPanelTab === 'jd'
                  ? '공고 직무기술서(JD)와 핵심 키워드를 보면서 자소서 방향을 맞추세요. (입력 즉시 자동 저장)'
                  : '버튼을 누르면 커서 위치에 STAR 요약본/힌트를 바로 삽입합니다.'
              }
            </p>
          </div>
          <div class="card-body" style="padding:14px;">
            ${
              ui.refPanelTab === 'star'
                ? `
                  <div style="display:flex; gap:6px; margin-bottom:10px;">
                    <input
                      type="search"
                      class="input"
                      id="ref-exp-search"
                      placeholder="경험·태그 검색..."
                      value="${escapeHtml(ui.refSearch)}"
                      style="padding:6px 10px; font-size:12.5px;"
                    />
                    <button
                      type="button"
                      class="btn btn-sm ${ui.refMatchTrackOnly ? 'btn-primary' : ''}"
                      id="ref-track-filter-btn"
                      title="현재 지원 공고의 직무 트랙과 일치하는 경험만 보기"
                    >
                      추천 직무만
                    </button>
                  </div>
                  <div class="ref-exp-list" id="ref-exp-list"></div>
                `
                : `
                  <div id="ref-jd-panel" style="display:flex; flex-direction:column; gap:12px;">
                    <div style="padding:10px; border-radius:var(--radius-md); background:var(--bg-surface-subtle); border:1px solid var(--border-subtle); font-size:12px; display:flex; flex-direction:column; gap:6px;">
                      <div style="display:flex; align-items:center; justify-content:space-between; gap:6px;">
                        <strong style="color:var(--text-primary); font-size:13px;">${escapeHtml(currentJob.companyName)}</strong>
                        ${
                          currentJob.jobUrl
                            ? `<a href="${escapeHtml(currentJob.jobUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-ghost" style="padding:2px 6px; font-size:11px;">공고 원문 ↗</a>`
                            : ''
                        }
                      </div>
                      <div style="color:var(--text-secondary);">${escapeHtml(currentJob.positionTitle)}</div>
                      <div class="mini-badge-row">
                        ${(currentJob.keywords || []).length > 0
                          ? currentJob.keywords
                              .map((kw) => `<span class="mini-badge" style="border-color:var(--accent-border); color:var(--accent-text);">#${escapeHtml(kw)}</span>`)
                              .join('')
                          : '<span class="text-muted" style="font-size:11.5px;">등록된 공고 키워드 없음 (칸반 상세에서 추가 가능)</span>'}
                      </div>
                    </div>

                    <div class="form-group" style="margin-bottom:0;">
                      <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:5px;">
                        <label class="form-label" for="ref-jd-textarea" style="margin:0;">상세 직무(JD) · 자격요건</label>
                        <button type="button" class="btn btn-sm btn-ghost" id="ref-jd-copy-btn" style="padding:2px 6px; font-size:11px;">복사</button>
                      </div>
                      <textarea
                        class="textarea"
                        id="ref-jd-textarea"
                        rows="9"
                        placeholder="채용 공고의 주요업무, 자격요건, 우대사항을 붙여넣어 두면 자소서를 쓰면서 바로 대조할 수 있습니다."
                        style="font-size:12.5px; line-height:1.55;"
                      >${escapeHtml(currentJob.jdText || '')}</textarea>
                    </div>

                    ${
                      currentJob.memo
                        ? `
                          <div style="padding:9px 10px; border-radius:var(--radius-md); background:var(--bg-surface-subtle); border:1px dashed var(--border-default); font-size:12px;">
                            <div class="form-label" style="margin-bottom:3px;">공고 메모</div>
                            <div style="color:var(--text-secondary); white-space:pre-wrap; line-height:1.5;">${escapeHtml(currentJob.memo)}</div>
                          </div>
                        `
                        : ''
                    }

                    ${
                      (currentJob.pinnedExperienceIds || []).length > 0
                        ? `
                          <div style="padding:9px 10px; border-radius:var(--radius-md); background:var(--accent-soft); border:1px solid var(--accent-border); font-size:12px;">
                            <div style="font-weight:700; color:var(--accent-text); margin-bottom:4px;">📌 연결된 추천 STAR (${currentJob.pinnedExperienceIds.length}건)</div>
                            <ul style="margin:0; padding-left:16px; color:var(--text-primary); display:flex; flex-direction:column; gap:3px;">
                              ${currentJob.pinnedExperienceIds
                                .map((id) => {
                                  const exp = (state.experiences || []).find((e) => e.id === id);
                                  const meta = currentJob.pinnedMatchMeta?.[id];
                                  if (!exp) return '';
                                  return `<li><strong>${escapeHtml(exp.title)}</strong>${meta?.score ? ` <span class="mono">(${meta.score}%)</span>` : ''}</li>`;
                                })
                                .join('')}
                            </ul>
                          </div>
                        `
                        : ''
                    }
                  </div>
                `
            }
          </div>
        </section>

        <section class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">오기재 자동 감시 목록</h2>
              <p class="card-subtitle">현재 지원 기업(<strong>${escapeHtml(currentJob.companyName)}</strong>) 외 타사명 + 금지어를 감시합니다.</p>
            </div>
          </div>
          <div class="card-body" style="padding:14px;">
            <div class="form-group">
              <label class="form-label">자동 감시 중인 타사 기업명 (${otherCompanyEntries.length})</label>
              <div class="spec-chip-list">
                ${
                  otherCompanyEntries.length > 0
                    ? otherCompanyEntries
                        .map((e) => `<span class="watch-pill" title="${escapeHtml(e.sourceLabel)}">⚠ ${escapeHtml(e.term)}</span>`)
                        .join('')
                    : '<span class="text-muted" style="font-size:12px;">감시할 타사 공고가 없습니다.</span>'
                }
              </div>
            </div>

            <div class="form-group" style="margin-bottom:0;">
              <label class="form-label">사용자 추가 금지어 (${customForbiddenWords.length})</label>
              <div class="spec-chip-list" style="margin-bottom:8px;">
                ${
                  customForbiddenWords.length > 0
                    ? customForbiddenWords
                        .map(
                          (word) => `
                            <span class="tag-chip tag-chip--danger">
                              <span>${escapeHtml(word)}</span>
                              <button type="button" class="tag-remove-btn" data-remove-forbidden="${escapeHtml(word)}" title="금지어 삭제">×</button>
                            </span>
                          `
                        )
                        .join('')
                    : '<span class="text-muted" style="font-size:12px;">등록된 사용자 금지어 없음 (예: 이전 지원 기업명)</span>'
                }
              </div>
              <form class="inline-add-row" id="add-forbidden-form">
                <input type="text" class="input" id="new-forbidden-input" placeholder="금지어 추가 (예: OO대학교, 귀사)" style="padding:6px 10px; font-size:12.5px;" />
                <button type="submit" class="btn btn-sm">추가</button>
              </form>
            </div>
          </div>
        </section>
      </aside>

      <!-- 우측: 자소서 본문 에디터 + 경고 배너 + 버전 히스토리 -->
      <div class="essay-main-pane" id="essay-main-pane"></div>
    </div>
  `;

  // 이벤트 바인딩: 공고 선택
  container.querySelector('#editor-job-select')?.addEventListener('change', (e) => {
    ui.activeJobId = e.target.value;
    ui.activeEssayId = null;
    renderEssayEditorTab(container, store.getState());
  });

  // 문항 선택
  container.querySelectorAll('[data-select-essay]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-select-essay');
      if (!id || id === ui.activeEssayId) return;
      ui.activeEssayId = id;
      renderEssayEditorTab(container, store.getState());
    });
  });

  // 집중 쓰기 모드 토글
  container.querySelector('#editor-focus-mode-btn')?.addEventListener('click', () => {
    ui.focusMode = !ui.focusMode;
    syncFocusModeClass(ui.focusMode);
    renderEssayEditorTab(container, store.getState());
    showToast(ui.focusMode ? '집중 쓰기 모드를 켰습니다.' : '집중 쓰기 모드를 종료했습니다.');
  });

  // 새 문항 추가 & 빠른 프리셋
  const handleAddEssay = () => openAddEssayModal(currentJob);
  container.querySelector('#editor-add-essay-btn')?.addEventListener('click', handleAddEssay);
  container.querySelector('#editor-inline-add-essay')?.addEventListener('click', handleAddEssay);

  container.querySelectorAll('[data-quick-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const presetId = btn.getAttribute('data-quick-preset');
      const preset = ESSAY_PRESETS.find((p) => p.id === presetId);
      if (preset) addPresetEssayToJob(currentJob, preset);
    });
  });

  // 전체 문항 일괄 복사
  container.querySelector('#editor-copy-all-essays')?.addEventListener('click', async () => {
    const latestJob = (store.getState().pipeline || []).find((j) => j.id === currentJob.id);
    if (!latestJob || !(latestJob.essays || []).length) {
      showToast('복사할 자소서 문항이 없습니다.', 'warning');
      return;
    }
    const totalWarn = countForbiddenAcrossJob(latestJob, forbiddenEntries);
    if (totalWarn > 0) {
      const ok = window.confirm(
        `경고: 전체 문항 중 타사 기업명 또는 금지어 ${totalWarn}건이 감지되었습니다!\n그래도 전체 문항을 복사할까요?`
      );
      if (!ok) return;
    }
    const plainText = buildAllEssaysPlainText(latestJob);
    const copied = await copyToClipboard(plainText);
    if (copied) {
      showToast(`[${latestJob.companyName}] 전체 ${latestJob.essays.length}문항이 클립보드에 복사되었습니다.`, 'success');
    } else {
      showToast('클립보드 복사에 실패했습니다.', 'error');
    }
  });

  // 전체 문항 .txt 파일 다운로드
  container.querySelector('#editor-export-txt-btn')?.addEventListener('click', () => {
    const latestJob = (store.getState().pipeline || []).find((j) => j.id === currentJob.id);
    if (!latestJob || !(latestJob.essays || []).length) {
      showToast('내보낼 자소서 문항이 없습니다.', 'warning');
      return;
    }
    const totalWarn = countForbiddenAcrossJob(latestJob, forbiddenEntries);
    if (totalWarn > 0) {
      const ok = window.confirm(
        `경고: 전체 문항 중 타사 기업명 또는 금지어 ${totalWarn}건이 감지되었습니다!\n그래도 .txt 파일로 내보낼까요?`
      );
      if (!ok) return;
    }
    const plainText = buildAllEssaysPlainText(latestJob);
    const safeName = String(latestJob.companyName || '자소서').replace(/[\\/:*?"<>|]/g, '_');
    const blob = new Blob([plainText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeName}_자소서_${getTodayString()}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast(`${safeName}_자소서_${getTodayString()}.txt 파일로 내보냈습니다.`, 'success');
  });

  // 좌측 참조 패널 탭 전환 ([STAR 참조] | [공고 JD·키워드])
  container.querySelectorAll('[data-ref-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextTab = btn.getAttribute('data-ref-tab') === 'jd' ? 'jd' : 'star';
      if (ui.refPanelTab === nextTab) return;
      ui.refPanelTab = nextTab;
      renderEssayEditorTab(container, store.getState());
    });
  });

  // 공고 JD 인라인 편집 자동 저장 & 복사
  container.querySelector('#ref-jd-textarea')?.addEventListener('input', (e) => {
    const nextJd = e.target.value;
    store.update(
      (draft) => {
        const job = draft.pipeline.find((j) => j.id === currentJob.id);
        if (!job) return;
        job.jdText = nextJd;
        job.updatedAt = new Date().toISOString();
      },
      { silent: true }
    );
  });

  container.querySelector('#ref-jd-copy-btn')?.addEventListener('click', async () => {
    const val = container.querySelector('#ref-jd-textarea')?.value || '';
    if (!val.trim()) {
      showToast('복사할 JD 내용이 비어 있습니다.', 'warning');
      return;
    }
    const ok = await copyToClipboard(val);
    if (ok) showToast('공고 JD 내용이 클립보드에 복사되었습니다.', 'success');
  });

  // STAR 참조 검색/필터
  container.querySelector('#ref-exp-search')?.addEventListener('input', (e) => {
    ui.refSearch = e.target.value;
    const latestState = store.getState();
    const { currentJob: latestJob, currentEssay: latestEssay } = resolveSelection(latestState);
    if (latestJob) {
      renderStarReferenceList(container, latestState, latestJob, latestEssay);
    }
  });

  container.querySelector('#ref-track-filter-btn')?.addEventListener('click', () => {
    ui.refMatchTrackOnly = !ui.refMatchTrackOnly;
    renderEssayEditorTab(container, store.getState());
  });

  // 사용자 금지어 추가/삭제
  container.querySelector('#add-forbidden-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const input = container.querySelector('#new-forbidden-input');
    const word = input.value.trim();
    if (!word) return;
    if ((state.settings?.customForbiddenWords || []).includes(word)) {
      showToast('이미 등록된 금지어입니다.', 'warning');
      return;
    }
    store.update((draft) => {
      draft.settings.customForbiddenWords = [...(draft.settings.customForbiddenWords || []), word];
    });
    showToast(`금지어가 추가되었습니다: ${word}`, 'success');
  });

  container.querySelectorAll('[data-remove-forbidden]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-remove-forbidden');
      store.update((draft) => {
        draft.settings.customForbiddenWords = (draft.settings.customForbiddenWords || []).filter(
          (w) => w !== target
        );
      });
      showToast(`금지어 삭제됨: ${target}`);
    });
  });

  // 좌측 STAR 참조 목록 & 우측 에디터 본문 렌더링
  renderStarReferenceList(container, state, currentJob, currentEssay);
  renderEssayMainPane(container, state, currentJob, currentEssay, forbiddenEntries);
}

/** 좌측 STAR 경험 빠른 참조 목록 렌더링 (Milestone 6: 추천 경험 Pinned 최상단 고정 포함) */
function renderStarReferenceList(rootContainer, state, currentJob, currentEssay) {
  const listEl = rootContainer.querySelector('#ref-exp-list');
  if (!listEl) return;

  const q = ui.refSearch.trim().toLowerCase();
  const jobTracks = new Set(currentJob.tracks || []);
  const linkedIds = new Set(currentEssay?.linkedExperienceIds || []);
  const pinnedIds = Array.isArray(currentJob.pinnedExperienceIds) ? currentJob.pinnedExperienceIds : [];
  const pinnedIdSet = new Set(pinnedIds);
  const pinnedMetaMap = currentJob.pinnedMatchMeta || {};
  const allExperiences = state.experiences || [];
  const expById = new Map(allExperiences.map((e) => [e.id, e]));

  // 1) Milestone 6 추천 고정 경험 (Pinned) 순서 유지
  const pinnedExps = pinnedIds
    .map((id) => expById.get(id))
    .filter(Boolean)
    .filter((exp) => {
      if (!q) return true;
      const text = [exp.title, exp.summaryHint, ...(exp.tags || []), ...(exp.tracks || [])]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return text.includes(q);
    });

  // 2) 나머지 STAR 경험 목록
  const otherExperiences = allExperiences
    .filter((exp) => !pinnedIdSet.has(exp.id))
    .filter((exp) => {
      if (ui.refMatchTrackOnly && jobTracks.size > 0) {
        const hasOverlap = (exp.tracks || []).some((t) => jobTracks.has(t));
        if (!hasOverlap) return false;
      }
      if (q) {
        const text = [
          exp.title,
          exp.summaryHint,
          ...(exp.tags || []),
          ...(exp.tracks || []),
          exp.summaries?.s300,
          exp.summaries?.s500,
          exp.summaries?.s800,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!text.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      const linkDiff = Number(linkedIds.has(b.id)) - Number(linkedIds.has(a.id));
      if (linkDiff !== 0) return linkDiff;
      return Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
    });

  if (pinnedExps.length === 0 && otherExperiences.length === 0) {
    listEl.innerHTML = `<div class="empty-state-box" style="padding:20px;">조건에 맞는 STAR 경험이 없습니다.</div>`;
    return;
  }

  const renderInsertButtons = (exp, recommendedLen = '') => {
    const has300 = Boolean(exp.summaries?.s300?.trim());
    const has500 = Boolean(exp.summaries?.s500?.trim());
    const has800 = Boolean(exp.summaries?.s800?.trim());
    const isRec500 = recommendedLen === '500자';
    const isRec800 = recommendedLen === '800자';
    return `
      <div class="ref-insert-row">
        <button type="button" class="ref-insert-btn ${has300 ? 'has-content' : ''}" data-insert-exp="${escapeHtml(exp.id)}" data-insert-kind="s300">
          ${has300 ? '300자 삽입' : '300자(비어있음)'}
        </button>
        <button type="button" class="ref-insert-btn ${has500 ? 'has-content' : ''}" style="${isRec500 ? 'background:var(--accent); color:#fff; border-color:var(--accent);' : ''}" data-insert-exp="${escapeHtml(exp.id)}" data-insert-kind="s500">
          ${has500 ? (isRec500 ? '★ 500자 삽입' : '500자 삽입') : '500자(비어있음)'}
        </button>
        <button type="button" class="ref-insert-btn ${has800 ? 'has-content' : ''}" style="${isRec800 ? 'background:var(--accent); color:#fff; border-color:var(--accent);' : ''}" data-insert-exp="${escapeHtml(exp.id)}" data-insert-kind="s800">
          ${has800 ? (isRec800 ? '★ 800자 삽입' : '800자 삽입') : '800자(비어있음)'}
        </button>
        <button type="button" class="ref-insert-btn has-content" data-insert-exp="${escapeHtml(exp.id)}" data-insert-kind="hint">
          힌트/STAR
        </button>
      </div>
    `;
  };

  const pinnedSectionHtml =
    pinnedExps.length > 0
      ? `
        <div class="pinned-ref-section" id="editor-pinned-star-section">
          <div class="pinned-ref-header">
            <span>📌 추천 경험 (Pinned) · TOP ${pinnedExps.length}</span>
            <span class="mono" style="font-size:10.5px; opacity:0.85;">자동 매칭 고정</span>
          </div>
          ${pinnedExps
            .map((exp, idx) => {
              const meta = pinnedMetaMap[exp.id] || {};
              const rank = meta.rank || idx + 1;
              const recLen = meta.recommendedLength || (rank === 1 ? '800자' : '500자');
              return `
                <div class="pinned-ref-card">
                  <div class="ref-exp-head">
                    <div style="min-width:0; flex:1;">
                      <div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap; margin-bottom:3px;">
                        <span class="match-rank-pill ${rank === 1 ? 'match-rank-pill--first' : ''}" style="font-size:10px; padding:1px 6px;">
                          ${rank}위 · ${escapeHtml(recLen)} 권장
                        </span>
                        ${meta.score ? `<span class="mono" style="font-size:10.5px; font-weight:700; color:var(--accent-text);">${meta.score}%</span>` : ''}
                      </div>
                      <span class="ref-exp-title">${escapeHtml(exp.title)}</span>
                    </div>
                    <button
                      type="button"
                      class="btn btn-sm btn-ghost"
                      style="padding:1px 5px; font-size:11px;"
                      data-toggle-pin-job-exp="${escapeHtml(exp.id)}"
                      title="이 공고의 추천 고정에서 해제"
                    >
                      해제
                    </button>
                  </div>
                  ${
                    meta.reason
                      ? `<div class="ref-exp-hint" style="color:var(--text-primary);">💡 ${escapeHtml(meta.reason)}</div>`
                      : `<div class="ref-exp-hint">${escapeHtml(exp.summaryHint || '')}</div>`
                  }
                  ${
                    (meta.recommendedSpecs || []).length > 0
                      ? `<div class="mini-badge-row">${meta.recommendedSpecs.map((s) => `<span class="mini-badge mini-badge--track">🏅 ${escapeHtml(s)}</span>`).join('')}</div>`
                      : ''
                  }
                  ${renderInsertButtons(exp, recLen)}
                </div>
              `;
            })
            .join('')}
        </div>
      `
      : '';

  const othersHtml = otherExperiences
    .map((exp) => {
      const isLinked = linkedIds.has(exp.id);
      return `
        <div class="ref-exp-card ${isLinked ? 'linked' : ''}">
          <div class="ref-exp-head">
            <span class="ref-exp-title">${exp.pinned ? '★ ' : ''}${escapeHtml(exp.title)}</span>
            <div style="display:flex; gap:4px; flex-shrink:0;">
              <button
                type="button"
                class="btn btn-sm btn-ghost"
                style="padding:2px 6px; font-size:10.5px;"
                data-toggle-pin-job-exp="${escapeHtml(exp.id)}"
                title="이 공고의 추천 경험(Pinned)에 고정"
              >
                📌 고정
              </button>
              ${
                currentEssay
                  ? `
                    <button
                      type="button"
                      class="btn btn-sm ${isLinked ? 'btn-primary' : 'btn-ghost'}"
                      style="padding:2px 6px; font-size:10.5px;"
                      data-toggle-link-exp="${escapeHtml(exp.id)}"
                      title="이 문항의 참조 경험으로 연결/해제"
                    >
                      ${isLinked ? '연결됨' : '+ 연결'}
                    </button>
                  `
                  : ''
              }
            </div>
          </div>
          <div class="ref-exp-hint">${escapeHtml(exp.summaryHint || '요약 힌트 없음')}</div>
          <div class="mini-badge-row">
            ${(exp.tags || [])
              .slice(0, 4)
              .map((tg) => `<span class="mini-badge">#${escapeHtml(tg)}</span>`)
              .join('')}
          </div>
          ${renderInsertButtons(exp)}
        </div>
      `;
    })
    .join('');

  listEl.innerHTML = `${pinnedSectionHtml}${othersHtml}`;

  // 공고별 추천 경험(Pinned) 고정/해제 토글
  listEl.querySelectorAll('[data-toggle-pin-job-exp]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const expId = btn.getAttribute('data-toggle-pin-job-exp');
      if (!expId) return;
      store.update((draft) => {
        const job = draft.pipeline.find((j) => j.id === currentJob.id);
        if (!job) return;
        const list = Array.isArray(job.pinnedExperienceIds) ? [...job.pinnedExperienceIds] : [];
        const idx = list.indexOf(expId);
        if (idx !== -1) list.splice(idx, 1);
        else list.push(expId);
        job.pinnedExperienceIds = list;
      });
    });
  });

  // 연결 경험 토글
  listEl.querySelectorAll('[data-toggle-link-exp]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!currentEssay) return;
      const expId = btn.getAttribute('data-toggle-link-exp');
      store.update((draft) => {
        const job = draft.pipeline.find((j) => j.id === currentJob.id);
        const es = job?.essays?.find((item) => item.id === currentEssay.id);
        if (!es) return;
        const set = new Set(es.linkedExperienceIds || []);
        if (set.has(expId)) set.delete(expId);
        else set.add(expId);
        es.linkedExperienceIds = Array.from(set);
      });
    });
  });

  // 에디터 본문에 텍스트 삽입
  listEl.querySelectorAll('[data-insert-exp]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!currentEssay) {
        showToast('먼저 우측에 작성할 문항을 추가해 주세요.', 'warning');
        return;
      }
      const expId = btn.getAttribute('data-insert-exp');
      const kind = btn.getAttribute('data-insert-kind');
      const exp = (store.getState().experiences || []).find((e) => e.id === expId);
      if (!exp) return;

      let textToInsert = '';
      if (kind === 'hint') {
        const starParts = [
          exp.star?.situation?.trim(),
          exp.star?.task?.trim(),
          exp.star?.action?.trim(),
          exp.star?.result?.trim(),
        ].filter(Boolean);
        textToInsert = starParts.length > 0 ? starParts.join(' ') : (exp.summaryHint || '').trim();
      } else {
        textToInsert = (exp.summaries?.[kind] || '').trim();
      }

      if (!textToInsert) {
        showToast('해당 분량 요약이 아직 비어 있습니다. STAR 아카이브에서 먼저 작성하거나 [힌트/STAR]을 이용해 주세요.', 'warning', 3000);
        return;
      }

      const textarea = rootContainer.querySelector('#essay-content-textarea');
      if (!textarea) return;

      const start = textarea.selectionStart ?? textarea.value.length;
      const end = textarea.selectionEnd ?? textarea.value.length;
      const before = textarea.value.slice(0, start);
      const after = textarea.value.slice(end);
      const prefix = before && !before.endsWith('\n') && !before.endsWith(' ') ? '\n' : '';
      textarea.value = `${before}${prefix}${textToInsert}${after}`;
      const nextPos = start + prefix.length + textToInsert.length;
      textarea.focus();
      textarea.setSelectionRange(nextPos, nextPos);
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
      showToast(`[${exp.title}] 내용이 에디터에 삽입되었습니다.`, 'success');
    });
  });
}

/** 우측 자소서 에디터 및 버전 히스토리 패널 렌더링 */
function renderEssayMainPane(rootContainer, state, currentJob, currentEssay, forbiddenEntries) {
  const mainPane = rootContainer.querySelector('#essay-main-pane');
  if (!mainPane) return;

  if (!currentEssay) {
    mainPane.innerHTML = `
      <div class="empty-state-box">
        이 공고에 등록된 자소서 문항이 아직 없습니다.<br/>
        상단의 <strong>+ 새 문항 추가</strong> 버튼을 눌러 첫 문항을 작성해 보세요.
      </div>
    `;
    return;
  }

  const content = currentEssay.content || '';
  const charLimit = Number(currentEssay.charLimit) || 500;
  const countMode = currentEssay.countMode === 'withoutSpaces' ? 'withoutSpaces' : 'withSpaces';
  const versions = Array.isArray(currentEssay.versions) ? currentEssay.versions : [];

  mainPane.innerHTML = `
    <section class="card">
      <div class="card-header">
        <div style="width:100%;">
          <div class="question-config-grid">
            <div class="form-group" style="margin-bottom:0;">
              <label class="form-label" for="essay-question-input">자소서 문항 질문</label>
              <input
                type="text"
                class="input"
                id="essay-question-input"
                value="${escapeHtml(currentEssay.question || '')}"
                placeholder="예: 지원 직무와 관련된 본인의 핵심 역량을 서술하시오."
              />
            </div>

            <div class="form-group" style="margin-bottom:0;">
              <label class="form-label" for="essay-limit-input">목표 글자 수</label>
              <input
                type="number"
                class="input mono"
                id="essay-limit-input"
                min="50"
                max="10000"
                step="50"
                value="${charLimit}"
              />
            </div>

            <div class="form-group" style="margin-bottom:0;">
              <label class="form-label" for="essay-countmode-select">글자 수 기준</label>
              <select class="select" id="essay-countmode-select">
                <option value="withSpaces" ${countMode === 'withSpaces' ? 'selected' : ''}>공백 포함 기준</option>
                <option value="withoutSpaces" ${countMode === 'withoutSpaces' ? 'selected' : ''}>공백 제외 기준</option>
              </select>
            </div>
          </div>
        </div>
      </div>

      <div class="card-body">
        <!-- 타사 기업명 오기재 자동 감지 경고 배너 -->
        <div class="typo-warning-banner hidden" id="typo-warning-banner" role="alert">
          <div class="typo-warning-head">
            <span id="typo-warning-title">⚠ 타사 기업명 또는 금지어가 감지되었습니다!</span>
            <span class="mono" style="font-size:11px;">현재 지원 기업: ${escapeHtml(currentJob.companyName)}</span>
          </div>
          <div class="typo-match-list" id="typo-match-list"></div>
        </div>

        <!-- 하이라이트 백드롭 + 에디터 -->
        <div class="highlight-editor-wrap" id="highlight-editor-wrap" style="margin-top:10px;">
          <div class="essay-highlight-backdrop" id="essay-highlight-backdrop" aria-hidden="true"></div>
          <textarea
            class="essay-overlay-textarea"
            id="essay-content-textarea"
            spellcheck="false"
            placeholder="여기에 자기소개서를 작성하세요. 다른 공고의 기업명이나 금지어가 입력되면 즉시 경고 배너와 빨간 하이라이트로 알려줍니다."
          >${escapeHtml(content)}</textarea>
        </div>

        <!-- 글자 수 미터 & 액션 -->
        <div class="editor-footer-bar">
          <div class="editor-metrics-row">
            <div class="metric-pill-group">
              <div class="metric-pill ${countMode === 'withSpaces' ? 'active-mode' : ''}" id="metric-with-spaces">
                <span>공백 포함</span>
                <strong id="editor-count-with">0</strong>
                <span>자</span>
              </div>
              <div class="metric-pill ${countMode === 'withoutSpaces' ? 'active-mode' : ''}" id="metric-without-spaces">
                <span>공백 제외</span>
                <strong id="editor-count-without">0</strong>
                <span>자</span>
              </div>
              <span class="text-muted" id="editor-limit-hint" style="font-size:12px;"></span>
            </div>

            <div style="display:flex; gap:6px; flex-wrap:wrap;">
              <button
                type="button"
                class="btn btn-sm btn-soft-accent"
                id="essay-auto-draft-btn"
                title="추천 1위 STAR 경험에서 문항 글자 수(300/500/800자)에 맞는 요약본을 자동으로 채워줍니다."
              >
                ⚡ 초안 자동 채우기
              </button>
              <button
                type="button"
                class="btn btn-sm btn-primary"
                id="essay-oneclick-finalize-btn"
                title="타사명 오기재 자동 치환 → 버전 스냅샷 저장 → 클립보드 복사까지 한 번에 완료합니다."
              >
                ✅ 검수·저장·복사 한 방에
              </button>
              <button type="button" class="btn btn-sm" id="essay-copy-content-btn">본문 복사</button>
              <button type="button" class="btn btn-sm btn-danger-outline" id="essay-delete-btn">문항 삭제</button>
            </div>
          </div>

          <div class="char-progress-track">
            <div class="char-progress-fill" id="editor-progress-fill"></div>
          </div>

          <!-- 업그레이드 2: 자소서 로컬 퇴고 도우미 -->
          <div class="writing-coach-box" id="writing-coach-box" aria-live="polite"></div>

          <!-- 버전 스냅샷 저장 바 -->
          <div class="version-save-row">
            <form class="version-save-form" id="save-version-form">
              <input
                type="text"
                class="input"
                id="version-label-input"
                placeholder="버전 메모 (비우면 v${versions.length + 1} 자동 지정)"
              />
              <button type="submit" class="btn btn-sm btn-primary" title="단축키: Ctrl+S">💾 버전 스냅샷 저장 (Ctrl+S)</button>
            </form>
            <span class="text-muted mono" style="font-size:11.5px;">저장된 버전 ${versions.length}개</span>
          </div>
        </div>
      </div>
    </section>

    <!-- 버전 히스토리 카드 -->
    <section class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">버전 히스토리 (${versions.length})</h2>
          <p class="card-subtitle">퇴고 단계별 스냅샷을 저장해 두고, 필요할 때 비교하거나 이전 버전으로 복원할 수 있습니다.</p>
        </div>
      </div>
      <div class="card-body">
        ${
          versions.length > 0
            ? `
              <div class="version-list">
                ${versions
                  .slice()
                  .reverse()
                  .map(
                    (ver) => `
                      <div class="version-item">
                        <div class="version-item-info">
                          <div class="version-item-title">${escapeHtml(ver.label)}</div>
                          <div class="version-item-meta">
                            ${escapeHtml(formatDateTime(ver.savedAt))} · 공백 포함 ${ver.charCountWithSpaces}자 / 공백 제외 ${ver.charCountWithoutSpaces}자
                          </div>
                          <div class="version-item-preview">${escapeHtml((ver.content || '').replace(/\s+/g, ' ').slice(0, 110) || '(내용 없음)')}</div>
                        </div>
                        <div style="display:flex; gap:6px; flex-shrink:0;">
                          <button type="button" class="btn btn-sm" data-preview-version="${escapeHtml(ver.id)}">비교·보기</button>
                          <button type="button" class="btn btn-sm btn-primary" data-restore-version="${escapeHtml(ver.id)}">복원</button>
                          <button type="button" class="btn btn-sm btn-ghost" data-delete-version="${escapeHtml(ver.id)}" title="버전 삭제">✕</button>
                        </div>
                      </div>
                    `
                  )
                  .join('')}
              </div>
            `
            : `<div class="empty-state-box" style="padding:24px;">아직 저장된 버전이 없습니다. 초안 작성 후 <strong>버전 스냅샷 저장</strong>을 눌러 기록을 남겨보세요.</div>`
        }
      </div>
    </section>
  `;

  const textarea = mainPane.querySelector('#essay-content-textarea');
  const backdrop = mainPane.querySelector('#essay-highlight-backdrop');
  const editorWrap = mainPane.querySelector('#highlight-editor-wrap');
  const banner = mainPane.querySelector('#typo-warning-banner');
  const bannerTitle = mainPane.querySelector('#typo-warning-title');
  const matchListEl = mainPane.querySelector('#typo-match-list');

  /** 글자 수 + 타사명 오기재 검사 + 하이라이트 실시간 갱신 */
  const syncEditorAnalysis = () => {
    const text = textarea.value;
    const latestLimit = Math.max(50, Number(mainPane.querySelector('#essay-limit-input')?.value) || charLimit);
    const latestMode = mainPane.querySelector('#essay-countmode-select')?.value || countMode;

    // 1) 글자 수 및 진행 바 갱신
    const counts = countChars(text);
    const activeCount = latestMode === 'withoutSpaces' ? counts.withoutSpaces : counts.withSpaces;
    const pct = Math.min(100, Math.round((activeCount / latestLimit) * 100));
    const isOver = activeCount > latestLimit;
    const isNear = !isOver && activeCount >= Math.floor(latestLimit * 0.9);

    const withEl = mainPane.querySelector('#editor-count-with');
    const withoutEl = mainPane.querySelector('#editor-count-without');
    const withPill = mainPane.querySelector('#metric-with-spaces');
    const withoutPill = mainPane.querySelector('#metric-without-spaces');
    const hintEl = mainPane.querySelector('#editor-limit-hint');
    const fillEl = mainPane.querySelector('#editor-progress-fill');
    const tabCountEl = rootContainer.querySelector(`[data-essay-tab-count="${CSS.escape(currentEssay.id)}"]`);

    if (withEl) withEl.textContent = String(counts.withSpaces);
    if (withoutEl) withoutEl.textContent = String(counts.withoutSpaces);
    if (withPill) {
      withPill.classList.toggle('active-mode', latestMode === 'withSpaces');
      withPill.classList.toggle('over-limit', latestMode === 'withSpaces' && isOver);
    }
    if (withoutPill) {
      withoutPill.classList.toggle('active-mode', latestMode === 'withoutSpaces');
      withoutPill.classList.toggle('over-limit', latestMode === 'withoutSpaces' && isOver);
    }
    if (hintEl) {
      const modeLabel = latestMode === 'withoutSpaces' ? '공백 제외' : '공백 포함';
      hintEl.innerHTML = isOver
        ? `<strong style="color:var(--danger);">${modeLabel} 기준 ${activeCount - latestLimit}자 초과 (${pct}%)</strong>`
        : `${modeLabel} 기준 ${latestLimit}자 중 ${pct}% (여유 ${latestLimit - activeCount}자)`;
    }
    if (fillEl) {
      fillEl.style.width = `${pct}%`;
      fillEl.classList.toggle('over-limit', isOver);
      fillEl.classList.toggle('near-limit', isNear);
    }
    if (tabCountEl) {
      tabCountEl.textContent = `${activeCount}/${latestLimit}자`;
    }

    // 2) 타사 기업명 오기재 및 금지어 감지 + 하이라이트 동기화
    const analysis = analyzeForbiddenMatches(text, forbiddenEntries);
    backdrop.innerHTML = analysis.highlightedHtml;
    backdrop.scrollTop = textarea.scrollTop;
    backdrop.scrollLeft = textarea.scrollLeft;

    const hasWarning = analysis.totalCount > 0;
    editorWrap.classList.toggle('has-warning', hasWarning);
    banner.classList.toggle('hidden', !hasWarning);

    if (hasWarning) {
      bannerTitle.textContent = `⚠ 오기재 주의! 타사 기업명/금지어 ${analysis.totalCount}건이 본문에서 감지되었습니다.`;
      matchListEl.innerHTML = analysis.matches
        .map(
          (m) => `
            <span class="typo-match-pill" title="${escapeHtml(m.sourceLabel)}">
              <span>"${escapeHtml(m.term)}" × ${m.count}</span>
              <span class="text-muted" style="font-weight:500;">(${escapeHtml(m.sourceLabel)})</span>
              ${
                m.source === 'otherCompany' && currentJob.companyName
                  ? `<button type="button" class="typo-replace-btn" data-replace-wrong="${escapeHtml(m.term)}">→ ${escapeHtml(currentJob.companyName)} 치환</button>`
                  : ''
              }
            </span>
          `
        )
        .join('');

      // 타사 기업명 일괄 치환 이벤트
      matchListEl.querySelectorAll('[data-replace-wrong]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const wrongTerm = btn.getAttribute('data-replace-wrong');
          if (!wrongTerm || !currentJob.companyName) return;
          const reg = new RegExp(escapeRegExp(wrongTerm), 'gi');
          textarea.value = textarea.value.replace(reg, currentJob.companyName);
          textarea.dispatchEvent(new Event('input', { bubbles: true }));
          showToast(`"${wrongTerm}" → "${currentJob.companyName}"(으)로 일괄 치환했습니다.`, 'success');
        });
      });
    }

    // 3) 업그레이드 2: 자소서 로컬 퇴고 도우미 실시간 갱신
    const coachBox = mainPane.querySelector('#writing-coach-box');
    if (coachBox) {
      const report = analyzeWritingQuality(text);
      if (report.isEmpty) {
        coachBox.classList.remove('is-clean');
        coachBox.innerHTML = `
          <div class="writing-coach-head">
            <span>✨ 로컬 퇴고 도우미</span>
            <span class="text-muted" style="font-weight:500;">본문을 입력하면 만연체·어미 반복·단어 중복·클리셰를 실시간 점검합니다.</span>
          </div>
        `;
      } else if (report.issues.length === 0) {
        coachBox.classList.add('is-clean');
        coachBox.innerHTML = `
          <div class="writing-coach-head" style="color:var(--success-text);">
            <span>✓ 로컬 퇴고 도우미 · 문장 품질 양호</span>
            <span class="mono" style="font-size:11px;">총 ${report.sentenceCount}문장 · 만연체·반복·클리셰 없음</span>
          </div>
        `;
      } else {
        coachBox.classList.remove('is-clean');
        coachBox.innerHTML = `
          <div class="writing-coach-head">
            <span>✨ 로컬 퇴고 도우미 · 개선 제안 ${report.issues.length}건</span>
            <span class="mono text-muted" style="font-size:11px;">총 ${report.sentenceCount}문장</span>
          </div>
          <div class="writing-coach-list">
            ${report.issues
              .map(
                (iss) => `
                  <div class="writing-coach-item">
                    <span class="coach-tag coach-tag--${iss.level}">${escapeHtml(iss.tag)}</span>
                    <span>${escapeHtml(iss.message)}</span>
                  </div>
                `
              )
              .join('')}
          </div>
        `;
      }
    }
  };

  // 초기 분석 실행
  syncEditorAnalysis();

  // 스크롤 및 리사이즈 동기화
  textarea.addEventListener('scroll', () => {
    backdrop.scrollTop = textarea.scrollTop;
    backdrop.scrollLeft = textarea.scrollLeft;
  });

  if (typeof ResizeObserver !== 'undefined') {
    activeResizeObserver = new ResizeObserver(() => {
      backdrop.style.height = `${textarea.offsetHeight}px`;
      backdrop.scrollTop = textarea.scrollTop;
    });
    activeResizeObserver.observe(textarea);
  }

  // 무중단 자동 저장 헬퍼
  const updateCurrentEssaySilent = (mutateFn) => {
    store.update(
      (draft) => {
        const job = draft.pipeline.find((j) => j.id === currentJob.id);
        const es = job?.essays?.find((item) => item.id === currentEssay.id);
        if (!es) return;
        mutateFn(es);
        es.updatedAt = new Date().toISOString();
        job.updatedAt = es.updatedAt;
      },
      { silent: true }
    );
  };

  // 본문 입력
  textarea.addEventListener('input', () => {
    updateCurrentEssaySilent((es) => {
      es.content = textarea.value;
    });
    syncEditorAnalysis();
  });

  // 문항 질문 입력
  mainPane.querySelector('#essay-question-input')?.addEventListener('input', (e) => {
    updateCurrentEssaySilent((es) => {
      es.question = e.target.value;
    });
  });

  // 목표 글자 수 변경
  mainPane.querySelector('#essay-limit-input')?.addEventListener('input', (e) => {
    const val = Math.max(50, Number(e.target.value) || 500);
    updateCurrentEssaySilent((es) => {
      es.charLimit = val;
    });
    syncEditorAnalysis();
  });

  // 글자 수 계산 기준 토글
  mainPane.querySelector('#essay-countmode-select')?.addEventListener('change', (e) => {
    const nextMode = e.target.value === 'withoutSpaces' ? 'withoutSpaces' : 'withSpaces';
    updateCurrentEssaySilent((es) => {
      es.countMode = nextMode;
    });
    syncEditorAnalysis();
  });

  // ⚡ 초안 자동 채우기 (추천 1위 STAR 경험에서 글자 수에 맞는 요약본 자동 선택)
  mainPane.querySelector('#essay-auto-draft-btn')?.addEventListener('click', () => {
    const latestState = store.getState();
    const allExps = latestState.experiences || [];
    if (allExps.length === 0) {
      showToast('STAR 아카이브에 등록된 경험이 없습니다.', 'warning');
      return;
    }

    const pinnedIds = currentJob.pinnedExperienceIds || [];
    const jobTracks = new Set(currentJob.tracks || []);
    const pickedExp =
      allExps.find((e) => e.id === pinnedIds[0]) ||
      allExps.find((e) => (e.tracks || []).some((tr) => jobTracks.has(tr))) ||
      allExps[0];

    const latestLimit = Math.max(50, Number(mainPane.querySelector('#essay-limit-input')?.value) || charLimit);
    const preferredOrder =
      latestLimit <= 380
        ? ['s300', 's500', 's800']
        : latestLimit <= 650
          ? ['s500', 's800', 's300']
          : ['s800', 's500', 's300'];

    let pickedKey = '';
    let draftText = '';
    for (const k of preferredOrder) {
      const candidate = String(pickedExp.summaries?.[k] || '').trim();
      if (candidate) {
        pickedKey = k;
        draftText = candidate;
        break;
      }
    }
    if (!draftText) draftText = String(pickedExp.summaryHint || '').trim();
    if (!draftText) {
      showToast('추천 경험에 작성된 요약본이 비어 있습니다.', 'warning');
      return;
    }

    if (textarea.value.trim()) {
      const ok = window.confirm(
        `이미 작성 중인 내용이 있습니다.\n[${pickedExp.title}]의 ${pickedKey ? `${pickedKey.slice(1)}자 ` : ''}요약본으로 초안을 덮어쓸까요?`
      );
      if (!ok) return;
    }

    textarea.value = draftText;
    textarea.focus();
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    showToast(
      `⚡ [${pickedExp.title}] ${pickedKey ? `${pickedKey.slice(1)}자 ` : ''}요약본으로 초안을 채웠습니다!`,
      'success',
      3000
    );
  });

  // ✅ 검수·저장·복사 한 방에 (타사명 오기재 자동 치환 -> 버전 스냅샷 자동 저장 -> 클립보드 복사)
  mainPane.querySelector('#essay-oneclick-finalize-btn')?.addEventListener('click', async () => {
    let text = textarea.value;
    if (!text.trim()) {
      showToast('본문이 비어 있습니다. 먼저 [⚡ 초안 자동 채우기] 또는 본문을 작성해 주세요.', 'warning');
      return;
    }

    // 1) 타사 기업명 오기재 자동 치환
    const analysis = analyzeForbiddenMatches(text, forbiddenEntries);
    let replacedCount = 0;
    const otherCompanyHits = analysis.matches.filter((m) => m.source === 'otherCompany');
    if (otherCompanyHits.length > 0 && currentJob.companyName) {
      for (const hit of otherCompanyHits) {
        const reg = new RegExp(escapeRegExp(hit.term), 'gi');
        text = text.replace(reg, currentJob.companyName);
        replacedCount += hit.count;
      }
      textarea.value = text;
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
    }

    // 2) 버전 스냅샷 자동 저장
    const counts = countChars(text);
    const nowIso = new Date().toISOString();
    const label = `최종본 v${versions.length + 1} (${formatDateTime(nowIso).slice(11)})`;
    const snapshot = {
      id: generateId('ver'),
      label,
      content: text,
      savedAt: nowIso,
      charCountWithSpaces: counts.withSpaces,
      charCountWithoutSpaces: counts.withoutSpaces,
    };

    store.update((draft) => {
      const job = draft.pipeline.find((j) => j.id === currentJob.id);
      const es = job?.essays?.find((item) => item.id === currentEssay.id);
      if (!es) return;
      es.content = text;
      es.versions = [...(es.versions || []), snapshot];
      es.updatedAt = nowIso;
    });

    // 3) 클립보드 복사
    await copyToClipboard(text);
    const fixMsg = replacedCount > 0 ? `타사명 ${replacedCount}건 자동 수정 · ` : '';
    showToast(`✅ ${fixMsg}버전 저장 · 클립보드 복사(${counts.withSpaces}자) 완료!`, 'success', 3800);
  });

  // 본문 복사
  mainPane.querySelector('#essay-copy-content-btn')?.addEventListener('click', async () => {
    const text = textarea.value;
    if (!text.trim()) {
      showToast('복사할 본문 내용이 비어 있습니다.', 'warning');
      return;
    }
    const analysis = analyzeForbiddenMatches(text, forbiddenEntries);
    if (analysis.totalCount > 0) {
      const proceed = window.confirm(
        `경고: 본문에 타사 기업명 또는 금지어 ${analysis.totalCount}건이 포함되어 있습니다!\n그래도 클립보드에 복사할까요?`
      );
      if (!proceed) return;
    }
    const ok = await copyToClipboard(text);
    if (ok) showToast(`자소서 본문(${countChars(text).withSpaces}자)이 복사되었습니다.`, 'success');
  });

  // 문항 삭제
  mainPane.querySelector('#essay-delete-btn')?.addEventListener('click', () => {
    const ok = window.confirm(`이 자소서 문항과 저장된 버전(${versions.length}개)을 모두 삭제할까요?`);
    if (!ok) return;
    store.update((draft) => {
      const job = draft.pipeline.find((j) => j.id === currentJob.id);
      if (!job) return;
      job.essays = (job.essays || []).filter((item) => item.id !== currentEssay.id);
    });
    ui.activeEssayId = null;
    showToast('자소서 문항이 삭제되었습니다.');
  });

  // 버전 스냅샷 저장 (버튼 submit 및 Ctrl+S / Cmd+S 공용)
  const saveCurrentVersionSnapshot = (viaShortcut = false) => {
    const text = textarea.value;
    if (!text.trim()) {
      showToast('본문이 비어 있어 버전을 저장할 수 없습니다.', 'warning');
      return;
    }
    const labelInput = mainPane.querySelector('#version-label-input');
    const customLabel = labelInput ? labelInput.value.trim() : '';
    const counts = countChars(text);
    const nowIso = new Date().toISOString();
    const timePart = formatDateTime(nowIso).slice(11);
    const defaultLabel = viaShortcut
      ? `v${versions.length + 1} (${timePart} · Ctrl+S)`
      : `v${versions.length + 1} (${timePart})`;

    const snapshot = {
      id: generateId('ver'),
      label: customLabel || defaultLabel,
      content: text,
      savedAt: nowIso,
      charCountWithSpaces: counts.withSpaces,
      charCountWithoutSpaces: counts.withoutSpaces,
    };

    store.update((draft) => {
      const job = draft.pipeline.find((j) => j.id === currentJob.id);
      const es = job?.essays?.find((item) => item.id === currentEssay.id);
      if (!es) return;
      es.content = text;
      es.versions = [...(es.versions || []), snapshot];
      es.updatedAt = nowIso;
    });

    showToast(`버전 저장됨: ${snapshot.label}`, 'success');
  };

  mainPane.querySelector('#save-version-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    saveCurrentVersionSnapshot(false);
  });

  // Ctrl+S / Cmd+S 즉시 버전 스냅샷 저장 단축키
  activeKeydownHandler = (e) => {
    if ((e.ctrlKey || e.metaKey) && String(e.key).toLowerCase() === 's') {
      const modalRoot = document.getElementById('modal-root');
      if (modalRoot && !modalRoot.classList.contains('hidden')) return;
      e.preventDefault();
      saveCurrentVersionSnapshot(true);
    }
  };
  window.addEventListener('keydown', activeKeydownHandler);

  // 버전 비교·미리보기
  mainPane.querySelectorAll('[data-preview-version]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const verId = btn.getAttribute('data-preview-version');
      const ver = versions.find((v) => v.id === verId);
      if (!ver) return;
      openVersionPreviewModal(ver, textarea.value, currentJob.id, currentEssay.id);
    });
  });

  // 버전 바로 복원
  mainPane.querySelectorAll('[data-restore-version]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const verId = btn.getAttribute('data-restore-version');
      const ver = versions.find((v) => v.id === verId);
      if (!ver) return;
      restoreVersion(ver, currentJob.id, currentEssay.id);
    });
  });

  // 버전 삭제
  mainPane.querySelectorAll('[data-delete-version]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const verId = btn.getAttribute('data-delete-version');
      const ok = window.confirm('선택한 버전 스냅샷을 삭제할까요?');
      if (!ok) return;
      store.update((draft) => {
        const job = draft.pipeline.find((j) => j.id === currentJob.id);
        const es = job?.essays?.find((item) => item.id === currentEssay.id);
        if (!es) return;
        es.versions = (es.versions || []).filter((v) => v.id !== verId);
      });
      showToast('버전이 삭제되었습니다.');
    });
  });
}

/** 버전 복원 실행 */
function restoreVersion(ver, jobId, essayId) {
  const ok = window.confirm(
    `[${ver.label}] 버전의 내용으로 현재 본문을 복원할까요?\n현재 작성 중인 내용이 덮어쓰기 됩니다.`
  );
  if (!ok) return;

  store.update((draft) => {
    const job = draft.pipeline.find((j) => j.id === jobId);
    const es = job?.essays?.find((item) => item.id === essayId);
    if (!es) return;
    es.content = ver.content;
    es.updatedAt = new Date().toISOString();
  });
  showToast(`[${ver.label}] 버전으로 복원했습니다.`, 'success');
}

/** 버전 비교/미리보기 모달 */
function openVersionPreviewModal(ver, currentContent, jobId, essayId) {
  const modalRoot = document.getElementById('modal-root');
  if (!modalRoot) return;

  modalRoot.classList.remove('hidden');
  modalRoot.innerHTML = `
    <div class="modal" style="max-width:780px;" role="dialog" aria-modal="true" aria-labelledby="ver-preview-title">
      <div class="modal-header">
        <div>
          <h3 class="modal-title" id="ver-preview-title">버전 비교 · ${escapeHtml(ver.label)}</h3>
          <div class="card-subtitle mono">
            저장 시각: ${escapeHtml(formatDateTime(ver.savedAt))} · 공백 포함 ${ver.charCountWithSpaces}자 / 제외 ${ver.charCountWithoutSpaces}자
          </div>
        </div>
        <button type="button" class="btn btn-sm btn-ghost" id="close-ver-modal">✕</button>
      </div>
      <div class="modal-body">
        <div class="version-compare-grid">
          <div>
            <div class="form-label" style="margin-bottom:6px;">저장된 버전 (${escapeHtml(ver.label)})</div>
            <div class="version-compare-box">${escapeHtml(ver.content || '')}</div>
          </div>
          <div>
            <div class="form-label" style="margin-bottom:6px;">현재 작성 중인 본문</div>
            <div class="version-compare-box">${escapeHtml(currentContent || '(현재 본문 비어 있음)')}</div>
          </div>
        </div>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn" id="cancel-ver-modal">닫기</button>
        <button type="button" class="btn btn-primary" id="confirm-restore-ver">이 버전으로 복원</button>
      </div>
    </div>
  `;

  const closeModal = () => {
    modalRoot.onclick = null;
    modalRoot.classList.add('hidden');
    modalRoot.innerHTML = '';
  };

  modalRoot.querySelector('#close-ver-modal')?.addEventListener('click', closeModal);
  modalRoot.querySelector('#cancel-ver-modal')?.addEventListener('click', closeModal);
  modalRoot.onclick = (e) => {
    if (e.target === modalRoot) closeModal();
  };

  modalRoot.querySelector('#confirm-restore-ver')?.addEventListener('click', () => {
    closeModal();
    restoreVersion(ver, jobId, essayId);
  });
}

/** 새 자소서 문항 추가 모달 */
function openAddEssayModal(currentJob) {
  const modalRoot = document.getElementById('modal-root');
  if (!modalRoot) return;

  modalRoot.classList.remove('hidden');
  modalRoot.innerHTML = `
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="add-essay-modal-title">
      <div class="modal-header">
        <h3 class="modal-title" id="add-essay-modal-title">새 자소서 문항 추가 (${escapeHtml(currentJob.companyName)})</h3>
        <button type="button" class="btn btn-sm btn-ghost" id="close-add-essay-modal">✕</button>
      </div>
      <form id="add-essay-form">
        <div class="modal-body">
          <div class="form-group">
            <label class="form-label">자주 쓰는 문항 프리셋 (클릭 시 질문·글자 수 자동 입력)</label>
            <div style="display:flex; gap:6px; flex-wrap:wrap;">
              ${ESSAY_PRESETS.map(
                (p) => `
                  <button
                    type="button"
                    class="btn btn-sm"
                    data-modal-preset="${p.id}"
                  >
                    ${escapeHtml(p.label)} (${p.charLimit}자)
                  </button>
                `
              ).join('')}
            </div>
          </div>

          <div class="form-group">
            <label class="form-label" for="new-essay-question">문항 질문 *</label>
            <textarea
              class="textarea"
              id="new-essay-question"
              rows="2"
              placeholder="예: 입사 후 5년 내 달성하고 싶은 목표와 실행 계획을 작성하시오."
              required
            ></textarea>
          </div>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
            <div class="form-group" style="margin-bottom:0;">
              <label class="form-label" for="new-essay-limit">목표 글자 수</label>
              <input type="number" class="input mono" id="new-essay-limit" value="500" min="50" max="10000" step="50" required />
            </div>
            <div class="form-group" style="margin-bottom:0;">
              <label class="form-label" for="new-essay-mode">글자 수 기준</label>
              <select class="select" id="new-essay-mode">
                <option value="withSpaces" selected>공백 포함 기준</option>
                <option value="withoutSpaces">공백 제외 기준</option>
              </select>
            </div>
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn" id="cancel-add-essay-modal">취소</button>
          <button type="submit" class="btn btn-primary">문항 추가</button>
        </div>
      </form>
    </div>
  `;

  const closeModal = () => {
    modalRoot.onclick = null;
    modalRoot.classList.add('hidden');
    modalRoot.innerHTML = '';
  };

  modalRoot.querySelector('#close-add-essay-modal')?.addEventListener('click', closeModal);
  modalRoot.querySelector('#cancel-add-essay-modal')?.addEventListener('click', closeModal);
  modalRoot.onclick = (e) => {
    if (e.target === modalRoot) closeModal();
  };

  modalRoot.querySelectorAll('[data-modal-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const preset = ESSAY_PRESETS.find((p) => p.id === btn.getAttribute('data-modal-preset'));
      if (!preset) return;
      const qEl = modalRoot.querySelector('#new-essay-question');
      const limitEl = modalRoot.querySelector('#new-essay-limit');
      if (qEl) qEl.value = `[${preset.label}] ${preset.question}`;
      if (limitEl) limitEl.value = String(preset.charLimit);
    });
  });

  modalRoot.querySelector('#add-essay-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const question = modalRoot.querySelector('#new-essay-question').value.trim();
    if (!question) return;
    const charLimit = Math.max(50, Number(modalRoot.querySelector('#new-essay-limit').value) || 500);
    const countMode = modalRoot.querySelector('#new-essay-mode').value;

    const newEssay = {
      id: generateId('essay'),
      question,
      charLimit,
      countMode,
      content: '',
      linkedExperienceIds: [],
      versions: [],
      updatedAt: new Date().toISOString(),
    };

    ui.activeEssayId = newEssay.id;
    store.update((draft) => {
      const job = draft.pipeline.find((j) => j.id === currentJob.id);
      if (!job) return;
      job.essays = [...(job.essays || []), newEssay];
    });

    closeModal();
    showToast('새 자소서 문항이 추가되었습니다.', 'success');
  });
}
