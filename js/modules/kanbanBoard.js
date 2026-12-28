/**
 * CareerHub 2027 - Milestone 4
 * 지원 현황 칸반 보드 (D-Day 자동 정렬, 어학 무관/우대/필수 필터, 제외 키워드 감지, 자소서 문항 연동)
 */

import { store } from '../store.js';
import {
  calcDDay,
  countChars,
  escapeHtml,
  generateId,
  showToast,
} from '../utils.js';
import { openEssayInEditor } from './essayEditor.js';
import { openInterviewPrepModal } from './interviewPrep.js';

const DOC_TEMPLATES = {
  univ: [
    '졸업증명서 (상명대학교)',
    '성적증명서 (복수전공 표기)',
    '경력증명서 (상명대 교학팀 계약직)',
    '자격증 사본 (ADsP · 컴활 2급)',
    '수상 증빙서류 (학과우수상 · 공모전 장려상)',
  ],
  public: [
    '졸업증명서',
    '성적증명서',
    '자격증 사본 (ADsP · 컴활 2급)',
    '건강보험자격득실확인서',
    '어학성적표 (해당 시)',
  ],
};

const KANBAN_COLUMNS = [
  { id: 'interested', label: '관심 공고', color: '#6366f1' },
  { id: 'writing', label: '서류 작성 중', color: '#2563eb' },
  { id: 'submitted', label: '서류 제출 완료', color: '#059669' },
  { id: 'interview', label: '면접/전형 중', color: '#d97706' },
  { id: 'result', label: '최종 결과', color: '#64748b' },
];

const EMP_BADGE_SLUGS = {
  정규직: 'regular',
  '채용형 인턴': 'intern-hire',
  계약직: 'contract',
  인턴: 'intern',
};

const LANG_META = {
  none: { label: '무관', badgeClass: 'lang-badge--none' },
  none_or_check: { label: '무관/확인필요', badgeClass: 'lang-badge--check' },
  preferred: { label: '우대', badgeClass: 'lang-badge--preferred' },
  required: { label: '필수', badgeClass: 'lang-badge--required' },
};

const LANG_FILTERS = [
  { id: 'ALL', label: '전체' },
  { id: 'NO_REQ_GROUP', label: '어학 무관 (확인필요 포함)' },
  { id: 'none', label: '무관만' },
  { id: 'preferred', label: '어학 우대' },
  { id: 'required', label: '어학 필수' },
];

// 칸반 UI 필터 상태
const ui = {
  searchQuery: '',
  langFilter: 'ALL',
  trackFilter: 'ALL',
  hideExcluded: false,
};

let draggingJobId = null;

/** 제외 키워드 매칭 검사 */
function detectExcludedKeywords(job, excludeKeywords) {
  const keywords = (excludeKeywords || []).map((k) => String(k || '').trim()).filter(Boolean);
  if (keywords.length === 0) return [];
  const haystack = [
    job.companyName,
    job.positionTitle,
    job.memo,
    ...(job.keywords || []),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  return keywords.filter((kw) => haystack.includes(kw.toLowerCase()));
}

/** D-Day 배지 스타일 클래스 산출 */
function getDDayBadgeClass(dday) {
  if (dday.isExpired) return 'dday-badge--expired';
  if (dday.days === null) return 'dday-badge--normal';
  if (dday.days <= 7) return 'dday-badge--urgent';
  if (dday.days <= 14) return 'dday-badge--soon';
  return 'dday-badge--normal';
}

/** 정렬 규칙 적용 (기본: D-Day 자동 오름차순) */
function sortJobs(jobs, sortBy = 'dday_asc') {
  const list = [...jobs];

  if (sortBy === 'updated_desc') {
    return list.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  }
  if (sortBy === 'company_asc') {
    return list.sort((a, b) => String(a.companyName || '').localeCompare(String(b.companyName || ''), 'ko'));
  }

  // 기본: D-Day 마감 임박순 (진행 중 마감일 오름차순 -> 마감 미정 -> 마감 지난 공고)
  return list.sort((a, b) => {
    const da = calcDDay(a.deadline);
    const db = calcDDay(b.deadline);

    const rank = (d) => {
      if (d.days !== null && !d.isExpired) return 0; // 마감 임박 진행 중
      if (d.days === null) return 1; // 상시/미정
      return 2; // 마감 지남
    };

    const ra = rank(da);
    const rb = rank(db);
    if (ra !== rb) return ra - rb;

    if (ra === 0) return da.days - db.days;
    if (ra === 2) return db.days - da.days; // 덜 지난 마감 우선
    return String(a.companyName || '').localeCompare(String(b.companyName || ''), 'ko');
  });
}

/** 현재 필터 조건에 맞는 공고 목록 반환 */
function getFilteredJobs(state) {
  const all = Array.isArray(state.pipeline) ? state.pipeline : [];
  const excludeKeywords = state.settings?.excludeKeywords || [];
  const q = ui.searchQuery.trim().toLowerCase();

  return all.filter((job) => {
    // 어학 요건 필터
    if (ui.langFilter === 'NO_REQ_GROUP') {
      if (job.languageReq !== 'none' && job.languageReq !== 'none_or_check') return false;
    } else if (ui.langFilter !== 'ALL') {
      if (job.languageReq !== ui.langFilter) return false;
    }

    // 직무 트랙 필터
    if (ui.trackFilter !== 'ALL') {
      if (!(job.tracks || []).includes(ui.trackFilter)) return false;
    }

    // 제외 키워드 숨기기
    if (ui.hideExcluded && detectExcludedKeywords(job, excludeKeywords).length > 0) {
      return false;
    }

    // 텍스트 검색
    if (q) {
      const hay = [
        job.companyName,
        ...(job.companyAliases || []),
        job.positionTitle,
        job.region,
        job.memo,
        ...(job.tracks || []),
        ...(job.keywords || []),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }

    return true;
  });
}

/** 지원 현황 칸반 보드 메인 탭 렌더링 */
export function renderKanbanBoardTab(container, state) {
  const allJobs = state.pipeline || [];
  const filteredJobs = getFilteredJobs(state);
  const sortBy = state.settings?.kanbanSortBy || 'dday_asc';
  const excludeKeywords = state.settings?.excludeKeywords || [];

  const targetTracks = Array.from(
    new Set([
      ...(state.profile?.targetTracks || []),
      ...allJobs.flatMap((j) => j.tracks || []),
    ])
  );

  const countByLangFilter = (filterId) => {
    if (filterId === 'ALL') return allJobs.length;
    if (filterId === 'NO_REQ_GROUP') {
      return allJobs.filter((j) => j.languageReq === 'none' || j.languageReq === 'none_or_check').length;
    }
    return allJobs.filter((j) => j.languageReq === filterId).length;
  };

  const excludedCount = allJobs.filter((j) => detectExcludedKeywords(j, excludeKeywords).length > 0).length;
  const hasActiveFilter =
    Boolean(ui.searchQuery.trim()) ||
    ui.langFilter !== 'ALL' ||
    ui.trackFilter !== 'ALL' ||
    ui.hideExcluded;

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">지원 현황 칸반 보드</h1>
        <p class="page-subtitle">
          마감일 기준 D-Day 자동 정렬 · 드래그 앤 드롭으로 전형 단계를 이동하고 자소서 에디터로 바로 연결하세요.
          (전체 <strong class="mono">${allJobs.length}</strong>건 · 현재 표시 <strong class="mono" id="kanban-visible-count">${filteredJobs.length}</strong>건)
        </p>
      </div>
      <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
        <select class="select" id="kanban-sort-select" style="width:auto; padding:6px 10px; font-size:12.5px;" aria-label="정렬 기준">
          <option value="dday_asc" ${sortBy === 'dday_asc' ? 'selected' : ''}>정렬: D-Day 임박순 (자동)</option>
          <option value="updated_desc" ${sortBy === 'updated_desc' ? 'selected' : ''}>정렬: 최근 수정순</option>
          <option value="company_asc" ${sortBy === 'company_asc' ? 'selected' : ''}>정렬: 기업명 가나다순</option>
        </select>
        <button type="button" class="btn btn-primary" id="kanban-add-job-btn">+ 새 공고 추가</button>
      </div>
    </div>

    <section class="filter-panel" aria-label="공고 검색 및 어학·직무 필터">
      <div class="filter-top-row">
        <div class="search-input-wrap">
          <svg class="search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="11" cy="11" r="8"></circle>
            <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
          </svg>
          <input
            type="search"
            class="input"
            id="kanban-search-input"
            placeholder="기업명, 직무명, 지역, 메모, 키워드 검색..."
            value="${escapeHtml(ui.searchQuery)}"
          />
        </div>

        <button
          type="button"
          class="btn btn-sm ${ui.hideExcluded ? 'btn-primary' : ''}"
          id="kanban-hide-excluded-btn"
          title="제외 키워드(${escapeHtml(excludeKeywords.join(', '))})가 포함된 공고를 숨깁니다."
        >
          제외 키워드 숨기기 (${excludedCount})
        </button>

        ${
          hasActiveFilter
            ? `<button type="button" class="btn btn-sm btn-ghost" id="kanban-reset-filter-btn">필터 초기화</button>`
            : ''
        }
      </div>

      <div class="filter-group-row">
        <span class="filter-group-label">어학 요건</span>
        <div class="filter-pill-list">
          ${LANG_FILTERS.map(
            (lf) => `
              <button
                type="button"
                class="filter-pill ${ui.langFilter === lf.id ? 'active' : ''}"
                data-kanban-lang="${lf.id}"
              >
                ${escapeHtml(lf.label)} <span class="filter-pill-count">${countByLangFilter(lf.id)}</span>
              </button>
            `
          ).join('')}
        </div>
      </div>

      <div class="filter-group-row">
        <span class="filter-group-label">직무 트랙</span>
        <div class="filter-pill-list">
          <button
            type="button"
            class="filter-pill ${ui.trackFilter === 'ALL' ? 'active' : ''}"
            data-kanban-track="ALL"
          >
            전체 <span class="filter-pill-count">${allJobs.length}</span>
          </button>
          ${targetTracks
            .map((tr) => {
              const cnt = allJobs.filter((j) => (j.tracks || []).includes(tr)).length;
              return `
                <button
                  type="button"
                  class="filter-pill ${ui.trackFilter === tr ? 'active' : ''}"
                  data-kanban-track="${escapeHtml(tr)}"
                >
                  ${escapeHtml(tr)} <span class="filter-pill-count">${cnt}</span>
                </button>
              `;
            })
            .join('')}
        </div>
      </div>
    </section>

    <section class="kanban-board" id="kanban-board" aria-label="지원 현황 5단계 칸반 보드"></section>
  `;

  // 상단 컨트롤 및 필터 이벤트 바인딩
  container.querySelector('#kanban-add-job-btn')?.addEventListener('click', () => {
    openJobModal(state, null, 'interested');
  });

  container.querySelector('#kanban-sort-select')?.addEventListener('change', (e) => {
    const nextSort = e.target.value;
    store.update((draft) => {
      draft.settings.kanbanSortBy = nextSort;
    });
  });

  // 검색 입력 시 보드 영역만 갱신하여 한글 IME 및 포커스 유지
  container.querySelector('#kanban-search-input')?.addEventListener('input', (e) => {
    ui.searchQuery = e.target.value;
    refreshBoardOnly(container, store.getState());
  });

  container.querySelector('#kanban-hide-excluded-btn')?.addEventListener('click', () => {
    ui.hideExcluded = !ui.hideExcluded;
    renderKanbanBoardTab(container, store.getState());
  });

  container.querySelector('#kanban-reset-filter-btn')?.addEventListener('click', () => {
    ui.searchQuery = '';
    ui.langFilter = 'ALL';
    ui.trackFilter = 'ALL';
    ui.hideExcluded = false;
    renderKanbanBoardTab(container, store.getState());
  });

  container.querySelectorAll('[data-kanban-lang]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.langFilter = btn.getAttribute('data-kanban-lang') || 'ALL';
      renderKanbanBoardTab(container, store.getState());
    });
  });

  container.querySelectorAll('[data-kanban-track]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.trackFilter = btn.getAttribute('data-kanban-track') || 'ALL';
      renderKanbanBoardTab(container, store.getState());
    });
  });

  refreshBoardOnly(container, state);
}

/** 칸반 보드 컬럼 및 카드 영역만 렌더링 */
function refreshBoardOnly(container, state) {
  const boardEl = container.querySelector('#kanban-board');
  if (!boardEl) return;

  const filteredJobs = getFilteredJobs(state);
  const sortBy = state.settings?.kanbanSortBy || 'dday_asc';
  const excludeKeywords = state.settings?.excludeKeywords || [];

  const countEl = container.querySelector('#kanban-visible-count');
  if (countEl) countEl.textContent = String(filteredJobs.length);

  const columnPayloads = KANBAN_COLUMNS.map((col) => {
    const colJobs = sortJobs(
      filteredJobs.filter((j) => j.status === col.id),
      sortBy
    );
    return { col, colJobs };
  });

  // 카드가 있는 활성 컬럼은 넓게, 빈 컬럼은 슬림하게 자동 배분
  boardEl.style.gridTemplateColumns = columnPayloads
    .map(({ colJobs }) => (colJobs.length > 0 ? 'minmax(265px, 1.3fr)' : 'minmax(160px, 0.65fr)'))
    .join(' ');

  boardEl.innerHTML = columnPayloads
    .map(({ col, colJobs }) => {
      const isEmpty = colJobs.length === 0;
      const cardsHtml = !isEmpty
        ? colJobs.map((job) => renderKanbanCardHtml(job, excludeKeywords)).join('')
        : `<div class="kanban-empty-drop">드래그 이동 또는<br/>+ 버튼으로 추가</div>`;

      return `
        <div class="kanban-column ${isEmpty ? 'is-empty' : ''}" data-col-status="${col.id}">
          <div class="kanban-column-header">
            <div class="kanban-col-title-group">
              <span class="kanban-col-dot" style="background:${col.color};"></span>
              <span class="kanban-col-title">${escapeHtml(col.label)}</span>
              <span class="kanban-col-count">${colJobs.length}</span>
            </div>
            <button
              type="button"
              class="kanban-col-add-btn"
              data-col-add="${col.id}"
              title="${escapeHtml(col.label)}에 새 공고 추가"
            >+</button>
          </div>
          <div class="kanban-column-body" data-drop-zone="${col.id}">
            ${cardsHtml}
          </div>
        </div>
      `;
    })
    .join('');

  // 컬럼 '+' 버튼
  boardEl.querySelectorAll('[data-col-add]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const colStatus = btn.getAttribute('data-col-add') || 'interested';
      openJobModal(store.getState(), null, colStatus);
    });
  });

  // 카드 드래그 앤 드롭 바인딩
  boardEl.querySelectorAll('.kanban-card[data-job-id]').forEach((card) => {
    card.addEventListener('dragstart', (e) => {
      draggingJobId = card.getAttribute('data-job-id');
      card.classList.add('dragging');
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', draggingJobId || '');
      }
    });

    card.addEventListener('dragend', () => {
      draggingJobId = null;
      card.classList.remove('dragging');
      boardEl.querySelectorAll('.kanban-column.drag-over').forEach((c) => c.classList.remove('drag-over'));
    });
  });

  boardEl.querySelectorAll('.kanban-column[data-col-status]').forEach((colEl) => {
    const targetStatus = colEl.getAttribute('data-col-status');

    colEl.addEventListener('dragover', (e) => {
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      colEl.classList.add('drag-over');
    });

    colEl.addEventListener('dragleave', (e) => {
      if (!colEl.contains(e.relatedTarget)) {
        colEl.classList.remove('drag-over');
      }
    });

    colEl.addEventListener('drop', (e) => {
      e.preventDefault();
      colEl.classList.remove('drag-over');
      const jobId = draggingJobId || e.dataTransfer?.getData('text/plain');
      if (!jobId || !targetStatus) return;
      moveJobToStatus(jobId, targetStatus);
    });
  });

  // 빠른 상태 변경 드롭다운
  boardEl.querySelectorAll('[data-quick-status]').forEach((select) => {
    select.addEventListener('change', (e) => {
      const jobId = select.getAttribute('data-quick-status');
      const nextStatus = e.target.value;
      if (!jobId || !nextStatus) return;
      moveJobToStatus(jobId, nextStatus);
    });
  });

  // 카드 상세 편집 모달 열기
  boardEl.querySelectorAll('[data-edit-job]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const jobId = btn.getAttribute('data-edit-job');
      const latestState = store.getState();
      const job = (latestState.pipeline || []).find((j) => j.id === jobId);
      if (job) openJobModal(latestState, job, job.status);
    });
  });

  // 자소서 에디터로 바로 이동 연동
  boardEl.querySelectorAll('[data-open-editor-job]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const jobId = btn.getAttribute('data-open-editor-job');
      if (!jobId) return;
      openEssayInEditor(jobId);
    });
  });

  // 면접 준비 모드 바로 열기
  boardEl.querySelectorAll('[data-open-interview-job]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const jobId = btn.getAttribute('data-open-interview-job');
      if (!jobId) return;
      openInterviewPrepModal(jobId);
    });
  });
}

/** 개별 칸반 카드 HTML 생성 */
function renderKanbanCardHtml(job, excludeKeywords) {
  const dday = calcDDay(job.deadline);
  const ddayClass = getDDayBadgeClass(dday);
  const langInfo = LANG_META[job.languageReq] || {
    label: job.languageReqLabel || job.languageReq || '확인필요',
    badgeClass: 'lang-badge--check',
  };
  const matchedExcluded = detectExcludedKeywords(job, excludeKeywords);
  const essays = Array.isArray(job.essays) ? job.essays : [];
  const writtenCount = essays.filter((es) => Boolean((es.content || '').trim())).length;
  const docs = Array.isArray(job.documents) ? job.documents : [];
  const doneDocs = docs.filter((d) => d.done).length;
  const interviewDateRaw = String(job.interviewDate || '').trim();
  const interviewDday = interviewDateRaw ? calcDDay(interviewDateRaw.slice(0, 10)) : null;
  const interviewDisplay = interviewDateRaw ? interviewDateRaw.replace('T', ' ') : '';

  return `
    <article
      class="kanban-card ${matchedExcluded.length > 0 ? 'has-exclude-warn' : ''}"
      draggable="true"
      data-job-id="${escapeHtml(job.id)}"
    >
      <div class="kanban-card-top">
        <span class="dday-badge ${ddayClass}">${escapeHtml(dday.label)}</span>
        <span class="kanban-deadline-date">${escapeHtml(job.deadline || '마감일 미정')}</span>
      </div>

      <div>
        <div class="kanban-card-company">${escapeHtml(job.companyName)}</div>
        <div class="kanban-card-position">${escapeHtml(job.positionTitle)}</div>
      </div>

      ${
        interviewDateRaw
          ? `
            <div style="display:flex; align-items:center; justify-content:space-between; gap:6px; padding:5px 8px; border-radius:var(--radius-sm); background:var(--warning-soft); border:1px solid var(--warning-border); color:var(--warning-text); font-size:11px; font-weight:700;">
              <span>📅 필기/면접: ${escapeHtml(interviewDisplay)}</span>
              ${interviewDday ? `<span class="mono">${escapeHtml(interviewDday.label)}</span>` : ''}
            </div>
          `
          : ''
      }

      <div class="kanban-card-meta">
        ${
          job.employmentType && EMP_BADGE_SLUGS[job.employmentType]
            ? `<span class="emp-pill emp-pill--${EMP_BADGE_SLUGS[job.employmentType]}">${escapeHtml(job.employmentType)}</span>`
            : ''
        }
        <span class="mini-badge ${langInfo.badgeClass}">어학: ${escapeHtml(langInfo.label)}</span>
        ${job.region ? `<span class="mini-badge">${escapeHtml(job.region)}</span>` : ''}
        ${
          docs.length > 0
            ? `<span class="mini-badge ${doneDocs === docs.length ? 'lang-badge--none' : ''}">${doneDocs === docs.length ? `✓ 서류 완료 (${doneDocs}/${docs.length})` : `📎 서류 ${doneDocs}/${docs.length}`}</span>`
            : ''
        }
        ${
          (job.pinnedExperienceIds || []).length > 0
            ? `<span class="mini-badge" style="background:var(--accent-soft); border-color:var(--accent-border); color:var(--accent-text);">📌 추천 STAR ${job.pinnedExperienceIds.length}건</span>`
            : ''
        }
        ${(job.tracks || [])
          .map((tr) => `<span class="mini-badge mini-badge--track">${escapeHtml(tr)}</span>`)
          .join('')}
      </div>

      ${
        matchedExcluded.length > 0
          ? `<div class="kanban-exclude-alert">⚠ 제외 키워드 포함: ${escapeHtml(matchedExcluded.join(', '))}</div>`
          : ''
      }

      ${job.memo ? `<div class="kanban-card-memo">${escapeHtml(job.memo)}</div>` : ''}
      ${
        job.interviewNotes
          ? `<div class="kanban-card-memo" style="border-left:2px solid var(--warning); padding-left:7px; color:var(--text-primary);">💬 ${escapeHtml(job.interviewNotes)}</div>`
          : ''
      }

      <div class="kanban-essay-strip">
        <span class="kanban-essay-info">자소서 ${essays.length}문항 (${writtenCount}/${essays.length})</span>
        <div style="display:flex; gap:4px; flex-shrink:0;">
          <button
            type="button"
            class="btn btn-sm btn-ghost"
            style="padding:3px 6px; font-size:11px;"
            data-open-interview-job="${escapeHtml(job.id)}"
            title="STAR 연계 예상 질문 & 1분 타이머 면접 연습"
          >
            🎤 면접
          </button>
          <button
            type="button"
            class="btn btn-sm btn-primary"
            style="padding:3px 8px; font-size:11px;"
            data-open-editor-job="${escapeHtml(job.id)}"
          >
            자소서 →
          </button>
        </div>
      </div>

      <div class="kanban-card-footer">
        <select class="kanban-status-select" data-quick-status="${escapeHtml(job.id)}" aria-label="전형 상태 이동" style="min-width:104px; flex-shrink:0;">
          ${KANBAN_COLUMNS.map(
            (col) => `
              <option value="${col.id}" ${job.status === col.id ? 'selected' : ''}>${escapeHtml(col.label)}</option>
            `
          ).join('')}
        </select>

        <div style="display:flex; gap:4px; align-items:center; flex-shrink:0;">
          ${
            job.jobUrl
              ? `<a href="${escapeHtml(job.jobUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-ghost" style="padding:3px 6px; font-size:11px;" title="공고 링크 열기">링크↗</a>`
              : ''
          }
          <button
            type="button"
            class="btn btn-sm"
            style="padding:3px 8px; font-size:11px;"
            data-edit-job="${escapeHtml(job.id)}"
          >
            상세·편집
          </button>
        </div>
      </div>
    </article>
  `;
}

/** 카드 상태 이동 처리 */
function moveJobToStatus(jobId, nextStatus) {
  const colMeta = KANBAN_COLUMNS.find((c) => c.id === nextStatus);
  if (!colMeta) return;

  let movedCompany = '';
  let changed = false;

  store.update((draft) => {
    const job = draft.pipeline.find((j) => j.id === jobId);
    if (!job || job.status === nextStatus) return;
    job.status = nextStatus;
    job.updatedAt = new Date().toISOString();
    movedCompany = job.companyName;
    changed = true;
  });

  if (changed) {
    showToast(`[${movedCompany}] → ${colMeta.label}(으)로 이동했습니다.`, 'success');
  }
}

/** 공고 카드 생성 및 상세 편집 모달 */
function openJobModal(state, existingJob = null, defaultStatus = 'interested') {
  const modalRoot = document.getElementById('modal-root');
  if (!modalRoot) return;

  const isEdit = Boolean(existingJob);
  const allTracks = Array.from(
    new Set([...(state.profile?.targetTracks || []), ...(existingJob?.tracks || [])])
  );
  const selectedTracks = new Set(existingJob?.tracks || allTracks.slice(0, 1));
  const essays = existingJob?.essays || [];
  let draftDocs = structuredClone(Array.isArray(existingJob?.documents) ? existingJob.documents : []);

  modalRoot.classList.remove('hidden');
  modalRoot.innerHTML = `
    <div class="modal" style="max-width:640px;" role="dialog" aria-modal="true" aria-labelledby="job-modal-title">
      <div class="modal-header">
        <h3 class="modal-title" id="job-modal-title">${isEdit ? `지원 공고 상세 · ${escapeHtml(existingJob.companyName)}` : '새 지원 공고 추가'}</h3>
        <button type="button" class="btn btn-sm btn-ghost" id="close-job-modal">✕</button>
      </div>

      <form id="job-modal-form">
        <div class="modal-body">
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
            <div class="form-group">
              <label class="form-label" for="job-company-input">기업 / 기관명 *</label>
              <input
                type="text"
                class="input"
                id="job-company-input"
                placeholder="예: 상명대학교, OO기업"
                value="${escapeHtml(existingJob?.companyName || '')}"
                required
              />
            </div>
            <div class="form-group">
              <label class="form-label" for="job-position-input">지원 직무명 *</label>
              <input
                type="text"
                class="input"
                id="job-position-input"
                placeholder="예: 정규직 행정직원, 경영지원"
                value="${escapeHtml(existingJob?.positionTitle || '')}"
                required
              />
            </div>
          </div>

          <div class="form-group">
            <label class="form-label" for="job-aliases-input">기업 약칭/별칭 (쉼표 구분 · 타사 오기재 감지에 자동 반영)</label>
            <input
              type="text"
              class="input"
              id="job-aliases-input"
              placeholder="예: 상명대, SMU"
              value="${escapeHtml((existingJob?.companyAliases || []).join(', '))}"
            />
          </div>

          <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:10px;">
            <div class="form-group">
              <label class="form-label" for="job-status-select">전형 상태</label>
              <select class="select" id="job-status-select">
                ${KANBAN_COLUMNS.map(
                  (col) => `
                    <option value="${col.id}" ${(existingJob?.status || defaultStatus) === col.id ? 'selected' : ''}>
                      ${escapeHtml(col.label)}
                    </option>
                  `
                ).join('')}
              </select>
            </div>

            <div class="form-group">
              <label class="form-label" for="job-lang-select">어학 요건</label>
              <select class="select" id="job-lang-select">
                <option value="none" ${(existingJob?.languageReq || 'none_or_check') === 'none' ? 'selected' : ''}>무관</option>
                <option value="none_or_check" ${(existingJob?.languageReq || 'none_or_check') === 'none_or_check' ? 'selected' : ''}>무관/확인필요</option>
                <option value="preferred" ${existingJob?.languageReq === 'preferred' ? 'selected' : ''}>우대</option>
                <option value="required" ${existingJob?.languageReq === 'required' ? 'selected' : ''}>필수</option>
              </select>
            </div>

            <div class="form-group">
              <label class="form-label" for="job-deadline-input">서류 마감일</label>
              <input
                type="date"
                class="input mono"
                id="job-deadline-input"
                value="${escapeHtml(existingJob?.deadline || '')}"
              />
            </div>
          </div>

          <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:10px;">
            <div class="form-group">
              <label class="form-label" for="job-region-input">근무 지역</label>
              <input
                type="text"
                class="input"
                id="job-region-input"
                placeholder="예: 천안/충청"
                value="${escapeHtml(existingJob?.region || '천안/충청')}"
              />
            </div>
            <div class="form-group">
              <label class="form-label" for="job-emp-select">고용 형태</label>
              <select class="select" id="job-emp-select">
                <option value="" ${!existingJob?.employmentType ? 'selected' : ''}>미정/확인필요</option>
                <option value="정규직" ${existingJob?.employmentType === '정규직' ? 'selected' : ''}>정규직</option>
                <option value="채용형 인턴" ${existingJob?.employmentType === '채용형 인턴' ? 'selected' : ''}>채용형 인턴</option>
                <option value="계약직" ${existingJob?.employmentType === '계약직' ? 'selected' : ''}>계약직</option>
                <option value="인턴" ${existingJob?.employmentType === '인턴' ? 'selected' : ''}>인턴(체험·일반)</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label" for="job-url-input">채용 공고 URL (선택)</label>
              <input
                type="url"
                class="input"
                id="job-url-input"
                placeholder="https://..."
                value="${escapeHtml(existingJob?.jobUrl || '')}"
              />
            </div>
          </div>

          <div class="form-group">
            <label class="form-label">적용 직무 트랙</label>
            <div class="track-toggle-grid" id="job-modal-tracks">
              ${allTracks
                .map(
                  (tr) => `
                    <button
                      type="button"
                      class="track-toggle-chip ${selectedTracks.has(tr) ? 'active' : ''}"
                      data-job-modal-track="${escapeHtml(tr)}"
                    >
                      ${escapeHtml(tr)}
                    </button>
                  `
                )
                .join('')}
            </div>
          </div>

          <div class="form-group">
            <label class="form-label" for="job-keywords-input">공고 핵심 키워드 (쉼표 구분 · 제외 키워드 경고 감지 대상)</label>
            <input
              type="text"
              class="input"
              id="job-keywords-input"
              placeholder="예: 학사행정, 일반행정, 문서작성"
              value="${escapeHtml((existingJob?.keywords || []).join(', '))}"
            />
          </div>

          <div class="form-group">
            <label class="form-label" for="job-memo-input">메모 / 특이사항</label>
            <textarea class="textarea" id="job-memo-input" rows="2" placeholder="제출 서류, 전형 일정, 확인 필요 사항 등을 메모하세요.">${escapeHtml(existingJob?.memo || '')}</textarea>
          </div>

          <div style="padding:10px 12px; border-radius:var(--radius-md); background:var(--bg-surface-subtle); border:1px solid var(--border-subtle); margin-bottom:14px;">
            <div style="font-size:12px; font-weight:700; color:var(--text-primary); margin-bottom:8px;">📅 필기 · 면접 전형 일정 & 후기</div>
            <div class="form-group" style="margin-bottom:8px;">
              <label class="form-label" for="job-interview-date-input">필기/면접 일시 (선택)</label>
              <input
                type="datetime-local"
                class="input mono"
                id="job-interview-date-input"
                value="${escapeHtml(existingJob?.interviewDate || '')}"
              />
            </div>
            <div class="form-group" style="margin-bottom:0;">
              <label class="form-label" for="job-interview-notes-input">면접 예상 질문 · 전형 후기 메모</label>
              <textarea
                class="textarea"
                id="job-interview-notes-input"
                rows="3"
                placeholder="예: 1분 자기소개, 교학팀 계약직 실무 사례 질문 예상, 면접관 3인 / 편안한 분위기..."
              >${escapeHtml(existingJob?.interviewNotes || '')}</textarea>
            </div>
          </div>

          <!-- 업그레이드 5: 지원 제출 서류 체크리스트 -->
          <div style="padding:10px 12px; border-radius:var(--radius-md); background:var(--bg-surface-subtle); border:1px solid var(--border-subtle); margin-bottom:14px;">
            <div style="display:flex; align-items:center; justify-content:space-between; gap:6px; flex-wrap:wrap; margin-bottom:6px;">
              <span style="font-size:12px; font-weight:700; color:var(--text-primary);">📎 제출 서류 체크리스트</span>
              <div style="display:flex; gap:4px; flex-wrap:wrap;">
                <button type="button" class="btn btn-sm btn-ghost" id="doc-tpl-univ" style="font-size:11px; padding:2px 6px;">+ 대학 교직원 기본</button>
                <button type="button" class="btn btn-sm btn-ghost" id="doc-tpl-public" style="font-size:11px; padding:2px 6px;">+ 공기업·일반 기본</button>
              </div>
            </div>
            <div class="doc-checklist-list" id="job-doc-checklist"></div>
            <div style="display:flex; gap:6px;">
              <input type="text" class="input" id="job-new-doc-input" placeholder="서류 항목 추가 (예: 경력증명서, 자격증 사본)" style="padding:5px 8px; font-size:12px;" />
              <button type="button" class="btn btn-sm" id="job-add-doc-btn">추가</button>
            </div>
          </div>

          ${
            isEdit
              ? `
                <div class="form-group" style="margin-bottom:0; padding-top:10px; border-top:1px solid var(--border-subtle);">
                  <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:4px;">
                    <label class="form-label" style="margin:0;">연결된 자소서 문항 (${essays.length})</label>
                    <button type="button" class="btn btn-sm" id="modal-open-editor-all">에디터에서 전체 관리 →</button>
                  </div>
                  <div class="modal-essay-list">
                    ${
                      essays.length > 0
                        ? essays
                            .map((es, idx) => {
                              const c = countChars(es.content || '');
                              return `
                                <div class="modal-essay-row">
                                  <div style="min-width:0; flex:1;">
                                    <strong>문항 ${idx + 1}.</strong> ${escapeHtml(es.question)}
                                    <span class="mono text-muted"> (${c.withSpaces}/${es.charLimit || 500}자)</span>
                                  </div>
                                  <button
                                    type="button"
                                    class="btn btn-sm btn-primary"
                                    style="padding:3px 8px; font-size:11px;"
                                    data-modal-open-essay="${escapeHtml(es.id)}"
                                  >
                                    작성 →
                                  </button>
                                </div>
                              `;
                            })
                            .join('')
                        : '<div class="text-muted" style="font-size:12px;">아직 연결된 자소서 문항이 없습니다.</div>'
                    }
                  </div>
                </div>
              `
              : `
                <div class="form-group" style="margin-bottom:0;">
                  <label style="display:inline-flex; align-items:center; gap:7px; font-size:12.5px; cursor:pointer;">
                    <input type="checkbox" id="job-create-starter-essay" checked />
                    <span>기본 자소서 문항 1개(지원 동기 및 직무 역량, 800자)를 함께 생성</span>
                  </label>
                </div>
              `
          }
        </div>

        <div class="modal-footer" style="justify-content:space-between;">
          <div>
            ${
              isEdit
                ? `<button type="button" class="btn btn-danger-outline" id="delete-job-btn">공고 삭제</button>`
                : ''
            }
          </div>
          <div style="display:flex; gap:8px;">
            <button type="button" class="btn" id="cancel-job-modal">취소</button>
            <button type="submit" class="btn btn-primary">${isEdit ? '변경사항 저장' : '공고 등록'}</button>
          </div>
        </div>
      </form>
    </div>
  `;

  const closeModal = () => {
    modalRoot.onclick = null;
    modalRoot.classList.add('hidden');
    modalRoot.innerHTML = '';
  };

  modalRoot.querySelector('#close-job-modal')?.addEventListener('click', closeModal);
  modalRoot.querySelector('#cancel-job-modal')?.addEventListener('click', closeModal);
  modalRoot.onclick = (e) => {
    if (e.target === modalRoot) closeModal();
  };

  modalRoot.querySelectorAll('[data-job-modal-track]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tr = btn.getAttribute('data-job-modal-track');
      if (!tr) return;
      if (selectedTracks.has(tr)) selectedTracks.delete(tr);
      else selectedTracks.add(tr);
      btn.classList.toggle('active', selectedTracks.has(tr));
    });
  });

  // 모달 내 자소서 에디터 연동 버튼들
  modalRoot.querySelector('#modal-open-editor-all')?.addEventListener('click', () => {
    closeModal();
    openEssayInEditor(existingJob.id);
  });

  modalRoot.querySelectorAll('[data-modal-open-essay]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const essayId = btn.getAttribute('data-modal-open-essay');
      closeModal();
      openEssayInEditor(existingJob.id, essayId);
    });
  });

  // 제출 서류 체크리스트 렌더링 & 조작
  const renderDocChecklist = () => {
    const listEl = modalRoot.querySelector('#job-doc-checklist');
    if (!listEl) return;
    if (draftDocs.length === 0) {
      listEl.innerHTML = `<div class="text-muted" style="font-size:11.5px; padding:4px 0;">등록된 제출 서류가 없습니다. 위 기본 템플릿 버튼으로 빠르게 채워보세요.</div>`;
      return;
    }
    listEl.innerHTML = draftDocs
      .map(
        (doc, idx) => `
          <div class="doc-check-row ${doc.done ? 'is-done' : ''}">
            <label style="display:inline-flex; align-items:center; gap:7px; cursor:pointer; flex:1;">
              <input type="checkbox" data-doc-toggle="${idx}" ${doc.done ? 'checked' : ''} />
              <span>${escapeHtml(doc.name)}</span>
            </label>
            <button type="button" class="btn btn-sm btn-ghost" data-doc-del="${idx}" style="padding:1px 5px; font-size:11px;">×</button>
          </div>
        `
      )
      .join('');

    listEl.querySelectorAll('[data-doc-toggle]').forEach((cb) => {
      cb.addEventListener('change', (e) => {
        const idx = Number(cb.getAttribute('data-doc-toggle'));
        if (draftDocs[idx]) draftDocs[idx].done = e.target.checked;
        renderDocChecklist();
      });
    });

    listEl.querySelectorAll('[data-doc-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-doc-del'));
        draftDocs.splice(idx, 1);
        renderDocChecklist();
      });
    });
  };

  renderDocChecklist();

  const applyDocTemplate = (tplKey) => {
    const existingNames = new Set(draftDocs.map((d) => d.name));
    for (const name of DOC_TEMPLATES[tplKey] || []) {
      if (!existingNames.has(name)) {
        draftDocs.push({ id: generateId('doc'), name, done: false });
      }
    }
    renderDocChecklist();
  };

  modalRoot.querySelector('#doc-tpl-univ')?.addEventListener('click', () => applyDocTemplate('univ'));
  modalRoot.querySelector('#doc-tpl-public')?.addEventListener('click', () => applyDocTemplate('public'));

  const addNewDocItem = () => {
    const inp = modalRoot.querySelector('#job-new-doc-input');
    const name = inp?.value.trim();
    if (!name) return;
    draftDocs.push({ id: generateId('doc'), name, done: false });
    inp.value = '';
    renderDocChecklist();
  };

  modalRoot.querySelector('#job-add-doc-btn')?.addEventListener('click', addNewDocItem);
  modalRoot.querySelector('#job-new-doc-input')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addNewDocItem();
    }
  });

  // 공고 삭제
  modalRoot.querySelector('#delete-job-btn')?.addEventListener('click', () => {
    const ok = window.confirm(
      `[${existingJob.companyName} · ${existingJob.positionTitle}] 공고와 연결된 자소서 문항(${essays.length}개)을 모두 삭제할까요?`
    );
    if (!ok) return;
    store.update((draft) => {
      draft.pipeline = draft.pipeline.filter((j) => j.id !== existingJob.id);
      if (existingJob.jobUrl && draft.inbox?.importedUrls) {
        draft.inbox.importedUrls = draft.inbox.importedUrls.filter((u) => u !== existingJob.jobUrl);
      }
    });
    closeModal();
    showToast('지원 공고가 삭제되었습니다.');
  });

  // 저장 / 신규 등록
  modalRoot.querySelector('#job-modal-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const companyName = modalRoot.querySelector('#job-company-input').value.trim();
    const positionTitle = modalRoot.querySelector('#job-position-input').value.trim();
    if (!companyName || !positionTitle) return;

    const companyAliases = modalRoot
      .querySelector('#job-aliases-input')
      .value.split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const status = modalRoot.querySelector('#job-status-select').value;
    const languageReq = modalRoot.querySelector('#job-lang-select').value;
    const languageReqLabel = LANG_META[languageReq]?.label || '무관/확인필요';
    const deadline = modalRoot.querySelector('#job-deadline-input').value.trim();
    const region = modalRoot.querySelector('#job-region-input').value.trim();
    const employmentType = modalRoot.querySelector('#job-emp-select')?.value || '';
    const jobUrl = modalRoot.querySelector('#job-url-input').value.trim();
    const keywords = modalRoot
      .querySelector('#job-keywords-input')
      .value.split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const memo = modalRoot.querySelector('#job-memo-input').value.trim();
    const interviewDate = modalRoot.querySelector('#job-interview-date-input')?.value.trim() || '';
    const interviewNotes = modalRoot.querySelector('#job-interview-notes-input')?.value.trim() || '';
    const nowIso = new Date().toISOString();

    if (isEdit) {
      store.update((draft) => {
        const target = draft.pipeline.find((j) => j.id === existingJob.id);
        if (!target) return;
        target.companyName = companyName;
        target.companyAliases = companyAliases;
        target.positionTitle = positionTitle;
        target.status = status;
        target.languageReq = languageReq;
        target.languageReqLabel = languageReqLabel;
        target.deadline = deadline;
        target.region = region;
        target.employmentType = employmentType;
        target.jobUrl = jobUrl;
        target.tracks = Array.from(selectedTracks);
        target.keywords = keywords;
        target.memo = memo;
        target.interviewDate = interviewDate;
        target.interviewNotes = interviewNotes;
        target.documents = structuredClone(draftDocs);
        target.updatedAt = nowIso;
      });
      closeModal();
      showToast(`[${companyName}] 공고 정보가 수정되었습니다.`, 'success');
    } else {
      const createStarter = modalRoot.querySelector('#job-create-starter-essay')?.checked;
      const newJob = {
        id: generateId('job'),
        companyName,
        companyAliases,
        positionTitle,
        tracks: Array.from(selectedTracks),
        status,
        employmentType,
        region,
        languageReq,
        languageReqLabel,
        deadline,
        jobUrl,
        memo,
        interviewDate,
        interviewNotes,
        documents: structuredClone(draftDocs),
        keywords,
        essays: createStarter
          ? [
              {
                id: generateId('essay'),
                question: `${positionTitle} 직무 지원 동기 및 입사 후 포부를 기술하시오.`,
                charLimit: 800,
                countMode: 'withSpaces',
                content: '',
                linkedExperienceIds: [],
                versions: [],
                updatedAt: nowIso,
              },
            ]
          : [],
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      store.update((draft) => {
        draft.pipeline.push(newJob);
      });
      closeModal();
      showToast(`새 지원 공고가 추가되었습니다: ${companyName}`, 'success');
    }
  });
}
