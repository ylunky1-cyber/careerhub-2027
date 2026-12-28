/**
 * CareerHub 2027 - Milestone 2
 * STAR 경험 아카이브 (CRUD, 직무 트랙/태그 필터, S-T-A-R 편집, 300/500/800자 요약 탭)
 */

import { store } from '../store.js';
import {
  copyToClipboard,
  countChars,
  escapeHtml,
  generateId,
  showToast,
} from '../utils.js';

const SUMMARY_TABS = [
  { key: 's300', label: '300자 요약', limit: 300, placeholder: '핵심 행동과 성과 중심으로 300자 이내 요약본을 정리하세요.' },
  { key: 's500', label: '500자 요약', limit: 500, placeholder: '가장 자주 쓰이는 500자 자소서 문항용 STAR 압축본을 작성하세요.' },
  { key: 's800', label: '800자 요약', limit: 800, placeholder: '구체적 배경·문제해결 과정·배운 점까지 포함한 800자 확장본을 작성하세요.' },
];

const STAR_FIELDS = [
  { key: 'situation', letter: 'S', label: 'Situation (상황)', placeholder: '언제, 어디서, 어떤 맥락이나 과제가 주어졌는지 작성하세요.' },
  { key: 'task', letter: 'T', label: 'Task (과제·목표)', placeholder: '본인이 맡은 역할과 해결해야 했던 핵심 목표/문제를 적으세요.' },
  { key: 'action', letter: 'A', label: 'Action (구체적 행동)', placeholder: '문제 해결을 위해 본인이 주도한 구체적 방법·도구·소통 과정을 서술하세요.' },
  { key: 'result', letter: 'R', label: 'Result (성과·배운 점)', placeholder: '정량적/정성적 결과와 직무에 연결되는 인사이트를 정리하세요.' },
];

// 모듈 UI 상태
const ui = {
  searchQuery: '',
  selectedTrack: 'ALL',
  selectedTags: new Set(),
  pinnedOnly: false,
  selectedExpId: null,
  activeSummaryTab: 's300',
};

/** 필터링 및 정렬된 경험 목록 반환 */
function getFilteredExperiences(state) {
  const list = Array.isArray(state.experiences) ? state.experiences : [];
  const q = ui.searchQuery.trim().toLowerCase();

  const filtered = list.filter((exp) => {
    if (ui.pinnedOnly && !exp.pinned) return false;

    if (ui.selectedTrack !== 'ALL') {
      if (!(exp.tracks || []).includes(ui.selectedTrack)) return false;
    }

    if (ui.selectedTags.size > 0) {
      const expTags = new Set(exp.tags || []);
      for (const tag of ui.selectedTags) {
        if (!expTags.has(tag)) return false;
      }
    }

    if (q) {
      const haystack = [
        exp.title,
        exp.period,
        exp.organization,
        exp.role,
        exp.summaryHint,
        ...(exp.tracks || []),
        ...(exp.tags || []),
        exp.star?.situation,
        exp.star?.task,
        exp.star?.action,
        exp.star?.result,
        exp.summaries?.s300,
        exp.summaries?.s500,
        exp.summaries?.s800,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      if (!haystack.includes(q)) return false;
    }

    return true;
  });

  // 핀 고정 우선, 동일 우선순위 내에서는 원래 순서 유지
  return filtered.sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));
}

/** 전체 경험에서 태그 및 카운트 집계 */
function collectTagCounts(experiences) {
  const map = new Map();
  for (const exp of experiences || []) {
    for (const tag of exp.tags || []) {
      map.set(tag, (map.get(tag) || 0) + 1);
    }
  }
  return Array.from(map.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ko'));
}

/** 트랙별 경험 카운트 집계 */
function collectTrackCounts(state) {
  const tracks = state.profile?.targetTracks || [];
  const expList = state.experiences || [];
  const counts = new Map();
  for (const t of tracks) {
    counts.set(t, expList.filter((e) => (e.tracks || []).includes(t)).length);
  }
  // 프로필에 없더라도 경험에 존재하는 트랙도 포함
  for (const exp of expList) {
    for (const t of exp.tracks || []) {
      if (!counts.has(t)) {
        counts.set(t, expList.filter((e) => (e.tracks || []).includes(t)).length);
      }
    }
  }
  return Array.from(counts.entries());
}

/** STAR 아카이브 메인 탭 렌더링 */
export function renderStarArchiveTab(container, state) {
  const experiences = state.experiences || [];
  const filtered = getFilteredExperiences(state);

  // 선택 항목 유효성 보정
  if (filtered.length > 0) {
    if (!filtered.some((e) => e.id === ui.selectedExpId)) {
      ui.selectedExpId = filtered[0].id;
    }
  } else {
    ui.selectedExpId = null;
  }

  const trackEntries = collectTrackCounts(state);
  const tagEntries = collectTagCounts(experiences);
  const hasActiveFilter =
    Boolean(ui.searchQuery.trim()) ||
    ui.selectedTrack !== 'ALL' ||
    ui.selectedTags.size > 0 ||
    ui.pinnedOnly;

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">STAR 경험 아카이브</h1>
        <p class="page-subtitle">
          직무별 핵심 경험을 S·T·A·R로 구조화하고 300 / 500 / 800자 요약본을 미리 준비해 두세요.
          (전체 <strong class="mono">${experiences.length}</strong>건 · 현재 표시 <strong class="mono" id="star-visible-count">${filtered.length}</strong>건)
        </p>
      </div>
      <div style="display:flex; gap:8px; flex-wrap:wrap;">
        <button type="button" class="btn btn-primary" id="star-add-btn">+ 새 경험 추가</button>
      </div>
    </div>

    <section class="filter-panel" aria-label="경험 검색 및 필터">
      <div class="filter-top-row">
        <div class="search-input-wrap">
          <svg class="search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="11" cy="11" r="8"></circle>
            <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
          </svg>
          <input
            type="search"
            class="input"
            id="star-search-input"
            placeholder="경험명, 요약 힌트, 태그, STAR 내용 검색..."
            value="${escapeHtml(ui.searchQuery)}"
          />
        </div>

        <button
          type="button"
          class="btn btn-sm ${ui.pinnedOnly ? 'btn-primary' : ''}"
          id="star-pin-filter-btn"
        >
          ★ 핵심 고정만
        </button>

        ${
          hasActiveFilter
            ? `<button type="button" class="btn btn-sm btn-ghost" id="star-reset-filter-btn">필터 초기화</button>`
            : ''
        }
      </div>

      <div class="filter-group-row">
        <span class="filter-group-label">직무 트랙</span>
        <div class="filter-pill-list" id="star-track-filter-list">
          <button type="button" class="filter-pill ${ui.selectedTrack === 'ALL' ? 'active' : ''}" data-filter-track="ALL">
            전체 <span class="filter-pill-count">${experiences.length}</span>
          </button>
          ${trackEntries
            .map(
              ([track, count]) => `
                <button
                  type="button"
                  class="filter-pill ${ui.selectedTrack === track ? 'active' : ''}"
                  data-filter-track="${escapeHtml(track)}"
                >
                  ${escapeHtml(track)} <span class="filter-pill-count">${count}</span>
                </button>
              `
            )
            .join('')}
        </div>
      </div>

      <div class="filter-group-row">
        <span class="filter-group-label">역량 태그</span>
        <div class="filter-pill-list" id="star-tag-filter-list">
          ${
            tagEntries.length > 0
              ? tagEntries
                  .map(
                    ([tag, count]) => `
                      <button
                        type="button"
                        class="filter-pill filter-pill--tag ${ui.selectedTags.has(tag) ? 'active' : ''}"
                        data-filter-tag="${escapeHtml(tag)}"
                      >
                        #${escapeHtml(tag)} <span class="filter-pill-count">${count}</span>
                      </button>
                    `
                  )
                  .join('')
              : '<span class="text-muted" style="font-size:12px;">등록된 태그 없음</span>'
          }
        </div>
      </div>
    </section>

    <div class="star-layout" id="star-layout">
      <div class="star-list-pane" id="star-list-pane" aria-label="경험 목록"></div>
      <div class="star-detail-pane" id="star-detail-pane" aria-label="경험 상세 편집"></div>
    </div>
  `;

  // 상단 버튼 및 필터 이벤트 바인딩
  container.querySelector('#star-add-btn')?.addEventListener('click', () => openCreateExpModal(state));

  // 검색 입력 시에는 목록/상세 영역만 갱신하여 한글 IME 및 포커스 유지
  const searchInput = container.querySelector('#star-search-input');
  searchInput?.addEventListener('input', (e) => {
    ui.searchQuery = e.target.value;
    refreshListAndDetail(container, store.getState());
  });

  container.querySelector('#star-pin-filter-btn')?.addEventListener('click', () => {
    ui.pinnedOnly = !ui.pinnedOnly;
    renderStarArchiveTab(container, store.getState());
  });

  container.querySelector('#star-reset-filter-btn')?.addEventListener('click', () => {
    ui.searchQuery = '';
    ui.selectedTrack = 'ALL';
    ui.selectedTags.clear();
    ui.pinnedOnly = false;
    renderStarArchiveTab(container, store.getState());
  });

  container.querySelectorAll('[data-filter-track]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.selectedTrack = btn.getAttribute('data-filter-track') || 'ALL';
      renderStarArchiveTab(container, store.getState());
    });
  });

  container.querySelectorAll('[data-filter-tag]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tag = btn.getAttribute('data-filter-tag');
      if (!tag) return;
      if (ui.selectedTags.has(tag)) {
        ui.selectedTags.delete(tag);
      } else {
        ui.selectedTags.add(tag);
      }
      renderStarArchiveTab(container, store.getState());
    });
  });

  refreshListAndDetail(container, state);
}

/** 목록 및 상세 영역만 갱신 */
function refreshListAndDetail(container, state) {
  const filtered = getFilteredExperiences(state);

  const visibleCountEl = container.querySelector('#star-visible-count');
  if (visibleCountEl) visibleCountEl.textContent = String(filtered.length);

  if (filtered.length > 0 && !filtered.some((e) => e.id === ui.selectedExpId)) {
    ui.selectedExpId = filtered[0].id;
  } else if (filtered.length === 0) {
    ui.selectedExpId = null;
  }

  const listPane = container.querySelector('#star-list-pane');
  const detailPane = container.querySelector('#star-detail-pane');
  if (!listPane || !detailPane) return;

  renderExperienceList(listPane, filtered, container);

  const selected = filtered.find((e) => e.id === ui.selectedExpId) || null;
  renderExperienceDetail(detailPane, selected, state, container);
}

/** 좌측 경험 목록 카드 렌더링 */
function renderExperienceList(listPane, filtered, rootContainer) {
  if (filtered.length === 0) {
    listPane.innerHTML = `
      <div class="empty-state-box">
        조건에 맞는 경험이 없습니다.<br/>
        검색어나 직무·태그 필터를 조정하거나 새 경험을 추가해 보세요.
      </div>
    `;
    return;
  }

  listPane.innerHTML = filtered
    .map((exp) => {
      const isSelected = exp.id === ui.selectedExpId;
      const s300Filled = Boolean(exp.summaries?.s300?.trim());
      const s500Filled = Boolean(exp.summaries?.s500?.trim());
      const s800Filled = Boolean(exp.summaries?.s800?.trim());
      const starFilled = Boolean(
        exp.star?.situation?.trim() ||
          exp.star?.task?.trim() ||
          exp.star?.action?.trim() ||
          exp.star?.result?.trim()
      );

      return `
        <button
          type="button"
          class="star-list-card ${isSelected ? 'selected' : ''}"
          data-select-exp="${escapeHtml(exp.id)}"
        >
          <div class="star-list-card-head">
            <span class="star-list-title" data-card-title="${escapeHtml(exp.id)}">${escapeHtml(exp.title || '제목 없는 경험')}</span>
            ${exp.pinned ? '<span class="star-pin-mark" title="핵심 고정 경험">★</span>' : ''}
          </div>

          ${
            exp.period
              ? `<div class="star-list-period" data-card-period="${escapeHtml(exp.id)}">${escapeHtml(exp.period)}</div>`
              : `<div class="star-list-period" data-card-period="${escapeHtml(exp.id)}">기간 미입력</div>`
          }

          <div class="star-list-hint" data-card-hint="${escapeHtml(exp.id)}">${escapeHtml(exp.summaryHint || '핵심 요약 힌트를 입력해 두세요.')}</div>

          <div class="mini-badge-row">
            ${(exp.tracks || [])
              .map((tr) => `<span class="mini-badge mini-badge--track">${escapeHtml(tr)}</span>`)
              .join('')}
            ${(exp.tags || [])
              .slice(0, 4)
              .map((tg) => `<span class="mini-badge">#${escapeHtml(tg)}</span>`)
              .join('')}
            ${
              (exp.tags || []).length > 4
                ? `<span class="mini-badge">+${exp.tags.length - 4}</span>`
                : ''
            }
          </div>

          <div class="star-list-meta-row">
            <span class="summary-dots" data-card-dots="${escapeHtml(exp.id)}">
              <span class="summary-dot-pill ${starFilled ? 'filled' : ''}">STAR</span>
              <span class="summary-dot-pill ${s300Filled ? 'filled' : ''}">300</span>
              <span class="summary-dot-pill ${s500Filled ? 'filled' : ''}">500</span>
              <span class="summary-dot-pill ${s800Filled ? 'filled' : ''}">800</span>
            </span>
          </div>
        </button>
      `;
    })
    .join('');

  listPane.querySelectorAll('[data-select-exp]').forEach((card) => {
    card.addEventListener('click', () => {
      const id = card.getAttribute('data-select-exp');
      if (!id || id === ui.selectedExpId) return;
      ui.selectedExpId = id;
      refreshListAndDetail(rootContainer, store.getState());
    });
  });
}

/** 좌측 선택 카드의 진행 상태 배지/제목만 경량 동기화 */
function syncListCardPreview(rootContainer, exp) {
  if (!exp) return;
  const titleEl = rootContainer.querySelector(`[data-card-title="${CSS.escape(exp.id)}"]`);
  const periodEl = rootContainer.querySelector(`[data-card-period="${CSS.escape(exp.id)}"]`);
  const hintEl = rootContainer.querySelector(`[data-card-hint="${CSS.escape(exp.id)}"]`);
  const dotsEl = rootContainer.querySelector(`[data-card-dots="${CSS.escape(exp.id)}"]`);

  if (titleEl) titleEl.textContent = exp.title || '제목 없는 경험';
  if (periodEl) periodEl.textContent = exp.period || '기간 미입력';
  if (hintEl) hintEl.textContent = exp.summaryHint || '핵심 요약 힌트를 입력해 두세요.';

  if (dotsEl) {
    const s300Filled = Boolean(exp.summaries?.s300?.trim());
    const s500Filled = Boolean(exp.summaries?.s500?.trim());
    const s800Filled = Boolean(exp.summaries?.s800?.trim());
    const starFilled = Boolean(
      exp.star?.situation?.trim() ||
        exp.star?.task?.trim() ||
        exp.star?.action?.trim() ||
        exp.star?.result?.trim()
    );
    dotsEl.innerHTML = `
      <span class="summary-dot-pill ${starFilled ? 'filled' : ''}">STAR</span>
      <span class="summary-dot-pill ${s300Filled ? 'filled' : ''}">300</span>
      <span class="summary-dot-pill ${s500Filled ? 'filled' : ''}">500</span>
      <span class="summary-dot-pill ${s800Filled ? 'filled' : ''}">800</span>
    `;
  }
}

/** 우측 상세 편집 패널 렌더링 */
function renderExperienceDetail(detailPane, exp, state, rootContainer) {
  if (!exp) {
    detailPane.innerHTML = `
      <div class="empty-state-box">
        왼쪽 목록에서 경험을 선택하거나 상단의 <strong>+ 새 경험 추가</strong> 버튼으로 경험을 등록해 주세요.
      </div>
    `;
    return;
  }

  const allTracks = Array.from(
    new Set([...(state.profile?.targetTracks || []), ...(exp.tracks || [])])
  );
  const currentTabMeta = SUMMARY_TABS.find((t) => t.key === ui.activeSummaryTab) || SUMMARY_TABS[0];
  const currentSummaryText = exp.summaries?.[currentTabMeta.key] || '';
  const counts = countChars(currentSummaryText);
  const ratio = Math.min(100, Math.round((counts.withSpaces / currentTabMeta.limit) * 100));
  const isOver = counts.withSpaces > currentTabMeta.limit;
  const isNear = !isOver && counts.withSpaces >= Math.floor(currentTabMeta.limit * 0.9);

  detailPane.innerHTML = `
    <!-- 기본 정보 카드 -->
    <section class="card">
      <div class="card-header">
        <div class="star-detail-toolbar" style="width:100%;">
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <button
              type="button"
              class="btn btn-sm ${exp.pinned ? 'btn-primary' : ''}"
              id="exp-pin-toggle"
              title="목록 상단에 핵심 경험으로 고정"
            >
              ${exp.pinned ? '★ 핵심 고정됨' : '☆ 핵심 고정'}
            </button>
            <button type="button" class="btn btn-sm" id="exp-copy-star-btn">STAR 전체 복사</button>
            <button type="button" class="btn btn-sm" id="exp-duplicate-btn">복제</button>
          </div>
          <button type="button" class="btn btn-sm btn-danger-outline" id="exp-delete-btn">삭제</button>
        </div>
      </div>

      <div class="card-body">
        <div class="star-meta-grid">
          <div class="form-group span-2" style="margin-bottom:0;">
            <label class="form-label" for="exp-title-input">경험 제목</label>
            <input type="text" class="input" id="exp-title-input" value="${escapeHtml(exp.title || '')}" />
          </div>

          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label" for="exp-period-input">기간</label>
            <input type="text" class="input" id="exp-period-input" placeholder="예: 2026.03~현재" value="${escapeHtml(exp.period || '')}" />
          </div>

          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label" for="exp-org-input">기관 / 소속</label>
            <input type="text" class="input" id="exp-org-input" placeholder="예: 상명대학교 교학팀" value="${escapeHtml(exp.organization || '')}" />
          </div>

          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label" for="exp-role-input">역할 / 직책</label>
            <input type="text" class="input" id="exp-role-input" placeholder="예: 계약직원, 팀 대표" value="${escapeHtml(exp.role || '')}" />
          </div>

          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label">적용 직무 트랙 (클릭하여 토글)</label>
            <div class="track-toggle-grid">
              ${allTracks
                .map((tr) => {
                  const active = (exp.tracks || []).includes(tr);
                  return `
                    <button
                      type="button"
                      class="track-toggle-chip ${active ? 'active' : ''}"
                      data-toggle-exp-track="${escapeHtml(tr)}"
                    >
                      ${active ? '✓ ' : ''}${escapeHtml(tr)}
                    </button>
                  `;
                })
                .join('')}
            </div>
          </div>

          <div class="form-group span-2" style="margin-bottom:0;">
            <label class="form-label" for="exp-hint-input">핵심 요약 힌트 (한 줄 요약)</label>
            <input type="text" class="input" id="exp-hint-input" value="${escapeHtml(exp.summaryHint || '')}" />
          </div>

          <div class="form-group span-2" style="margin-bottom:0;">
            <label class="form-label">역량 태그</label>
            <div class="spec-chip-list" style="margin-bottom:8px;">
              ${(exp.tags || [])
                .map(
                  (tg) => `
                    <span class="tag-chip">
                      <span>#${escapeHtml(tg)}</span>
                      <button type="button" class="tag-remove-btn" data-remove-exp-tag="${escapeHtml(tg)}" title="태그 삭제">×</button>
                    </span>
                  `
                )
                .join('')}
            </div>
            <form class="inline-add-row" id="exp-add-tag-form">
              <input type="text" class="input" id="exp-new-tag-input" placeholder="태그 입력 후 Enter (쉼표로 여러 개 추가 가능)" />
              <button type="submit" class="btn btn-sm">태그 추가</button>
            </form>
          </div>
        </div>
      </div>
    </section>

    <!-- 300 / 500 / 800자 요약 탭 카드 -->
    <section class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">분량별 자소서 요약본 (300 / 500 / 800자)</h2>
          <p class="card-subtitle">자주 출제되는 글자 수 규격에 맞춰 미리 다듬어 두면 자소서 에디터에서 바로 불러올 수 있습니다.</p>
        </div>
      </div>
      <div class="card-body">
        <div class="summary-tab-bar">
          <div class="segmented-tabs" role="tablist" aria-label="요약 분량 탭">
            ${SUMMARY_TABS.map((tab) => {
              const len = countChars(exp.summaries?.[tab.key] || '').withSpaces;
              const active = tab.key === ui.activeSummaryTab;
              return `
                <button
                  type="button"
                  role="tab"
                  aria-selected="${active}"
                  class="segmented-tab ${active ? 'active' : ''}"
                  data-summary-tab="${tab.key}"
                >
                  <span>${tab.label}</span>
                  <span class="tab-count" data-tab-count="${tab.key}">${len}자</span>
                </button>
              `;
            }).join('')}
          </div>

          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            <button type="button" class="btn btn-sm" id="summary-pull-star-btn" title="작성한 S·T·A·R 내용을 현재 요약 탭으로 조합해 가져옵니다.">
              STAR 초안 가져오기
            </button>
            <button type="button" class="btn btn-sm btn-primary" id="summary-copy-btn">
              ${currentTabMeta.label} 복사
            </button>
          </div>
        </div>

        <textarea
          class="textarea summary-textarea"
          id="exp-summary-textarea"
          placeholder="${escapeHtml(currentTabMeta.placeholder)}"
        >${escapeHtml(currentSummaryText)}</textarea>

        <div class="char-meter-wrap">
          <div class="char-meter-info">
            <span id="summary-limit-status">
              ${
                isOver
                  ? `<strong style="color:var(--danger);">목표 글자 수(${currentTabMeta.limit}자)를 ${counts.withSpaces - currentTabMeta.limit}자 초과했습니다.</strong>`
                  : `목표 분량 ${currentTabMeta.limit}자 (여유 ${currentTabMeta.limit - counts.withSpaces}자)`
              }
            </span>
            <span class="char-meter-numbers">
              <span>공백 포함 <strong id="summary-count-with" class="${isOver ? 'over-limit' : ''}">${counts.withSpaces}</strong> / ${currentTabMeta.limit}자</span>
              <span>공백 제외 <strong id="summary-count-without">${counts.withoutSpaces}</strong>자</span>
            </span>
          </div>
          <div class="char-progress-track">
            <div
              class="char-progress-fill ${isOver ? 'over-limit' : isNear ? 'near-limit' : ''}"
              id="summary-progress-fill"
              style="width:${ratio}%;"
            ></div>
          </div>
        </div>
      </div>
    </section>

    <!-- S-T-A-R 구조화 입력 카드 -->
    <section class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">S · T · A · R 경험 구조화</h2>
          <p class="card-subtitle">입력하는 즉시 localStorage에 자동 저장됩니다.</p>
        </div>
      </div>
      <div class="card-body">
        <div class="star-quad-grid">
          ${STAR_FIELDS.map((field) => {
            const val = exp.star?.[field.key] || '';
            const c = countChars(val).withSpaces;
            return `
              <div class="star-field-box">
                <div class="star-field-head">
                  <span class="star-letter-badge">
                    <span class="star-letter-pill">${field.letter}</span>
                    <span>${field.label}</span>
                  </span>
                  <span class="mono text-muted" style="font-size:11px;" data-star-count="${field.key}">${c}자</span>
                </div>
                <textarea
                  class="textarea"
                  data-star-field="${field.key}"
                  placeholder="${escapeHtml(field.placeholder)}"
                >${escapeHtml(val)}</textarea>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    </section>
  `;

  // === 이벤트 바인딩 ===

  const updateCurrentExpSilent = (mutateFn) => {
    let updatedExp = null;
    store.update(
      (draft) => {
        const target = draft.experiences.find((item) => item.id === exp.id);
        if (!target) return;
        mutateFn(target);
        target.updatedAt = new Date().toISOString();
        updatedExp = target;
      },
      { silent: true }
    );
    if (updatedExp) {
      syncListCardPreview(rootContainer, updatedExp);
    }
  };

  // 메타 텍스트 입력 (무중단 자동 저장)
  detailPane.querySelector('#exp-title-input')?.addEventListener('input', (e) => {
    updateCurrentExpSilent((t) => {
      t.title = e.target.value;
    });
  });

  detailPane.querySelector('#exp-period-input')?.addEventListener('input', (e) => {
    updateCurrentExpSilent((t) => {
      t.period = e.target.value;
    });
  });

  detailPane.querySelector('#exp-org-input')?.addEventListener('input', (e) => {
    updateCurrentExpSilent((t) => {
      t.organization = e.target.value;
    });
  });

  detailPane.querySelector('#exp-role-input')?.addEventListener('input', (e) => {
    updateCurrentExpSilent((t) => {
      t.role = e.target.value;
    });
  });

  detailPane.querySelector('#exp-hint-input')?.addEventListener('input', (e) => {
    updateCurrentExpSilent((t) => {
      t.summaryHint = e.target.value;
    });
  });

  // 핀 고정 토글
  detailPane.querySelector('#exp-pin-toggle')?.addEventListener('click', () => {
    let nextPinned = false;
    store.update((draft) => {
      const target = draft.experiences.find((item) => item.id === exp.id);
      if (!target) return;
      target.pinned = !target.pinned;
      nextPinned = target.pinned;
      target.updatedAt = new Date().toISOString();
    });
    showToast(nextPinned ? '핵심 경험으로 상단 고정했습니다.' : '핵심 고정을 해제했습니다.');
  });

  // 직무 트랙 토글
  detailPane.querySelectorAll('[data-toggle-exp-track]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const track = btn.getAttribute('data-toggle-exp-track');
      if (!track) return;
      store.update((draft) => {
        const target = draft.experiences.find((item) => item.id === exp.id);
        if (!target) return;
        const set = new Set(target.tracks || []);
        if (set.has(track)) set.delete(track);
        else set.add(track);
        target.tracks = Array.from(set);
        target.updatedAt = new Date().toISOString();
      });
    });
  });

  // 태그 추가
  detailPane.querySelector('#exp-add-tag-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const input = detailPane.querySelector('#exp-new-tag-input');
    const rawTags = input.value
      .split(',')
      .map((s) => s.replace(/^#/, '').trim())
      .filter(Boolean);
    if (rawTags.length === 0) return;

    store.update((draft) => {
      const target = draft.experiences.find((item) => item.id === exp.id);
      if (!target) return;
      const set = new Set(target.tags || []);
      rawTags.forEach((t) => set.add(t));
      target.tags = Array.from(set);
      target.updatedAt = new Date().toISOString();
    });
    showToast(`태그 추가됨: ${rawTags.map((t) => `#${t}`).join(', ')}`, 'success');
  });

  // 태그 삭제
  detailPane.querySelectorAll('[data-remove-exp-tag]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tag = btn.getAttribute('data-remove-exp-tag');
      store.update((draft) => {
        const target = draft.experiences.find((item) => item.id === exp.id);
        if (!target) return;
        target.tags = (target.tags || []).filter((t) => t !== tag);
        target.updatedAt = new Date().toISOString();
      });
    });
  });

  // STAR 4필드 입력
  detailPane.querySelectorAll('[data-star-field]').forEach((textarea) => {
    textarea.addEventListener('input', (e) => {
      const fieldKey = textarea.getAttribute('data-star-field');
      const val = e.target.value;
      updateCurrentExpSilent((t) => {
        t.star = { ...(t.star || {}), [fieldKey]: val };
      });
      const countEl = detailPane.querySelector(`[data-star-count="${fieldKey}"]`);
      if (countEl) countEl.textContent = `${countChars(val).withSpaces}자`;
    });
  });

  // 300/500/800자 요약 탭 전환
  detailPane.querySelectorAll('[data-summary-tab]').forEach((tabBtn) => {
    tabBtn.addEventListener('click', () => {
      const nextKey = tabBtn.getAttribute('data-summary-tab');
      if (!nextKey || nextKey === ui.activeSummaryTab) return;
      ui.activeSummaryTab = nextKey;
      const latestExp = (store.getState().experiences || []).find((item) => item.id === exp.id);
      renderExperienceDetail(detailPane, latestExp, store.getState(), rootContainer);
    });
  });

  // 요약본 실시간 입력 + 글자 수 미터 업데이트
  const summaryTextarea = detailPane.querySelector('#exp-summary-textarea');
  summaryTextarea?.addEventListener('input', (e) => {
    const val = e.target.value;
    const tabKey = currentTabMeta.key;
    updateCurrentExpSilent((t) => {
      t.summaries = { ...(t.summaries || { s300: '', s500: '', s800: '' }), [tabKey]: val };
    });

    const c = countChars(val);
    const over = c.withSpaces > currentTabMeta.limit;
    const near = !over && c.withSpaces >= Math.floor(currentTabMeta.limit * 0.9);
    const pct = Math.min(100, Math.round((c.withSpaces / currentTabMeta.limit) * 100));

    const withEl = detailPane.querySelector('#summary-count-with');
    const withoutEl = detailPane.querySelector('#summary-count-without');
    const statusEl = detailPane.querySelector('#summary-limit-status');
    const fillEl = detailPane.querySelector('#summary-progress-fill');
    const tabCountEl = detailPane.querySelector(`[data-tab-count="${tabKey}"]`);

    if (withEl) {
      withEl.textContent = String(c.withSpaces);
      withEl.classList.toggle('over-limit', over);
    }
    if (withoutEl) withoutEl.textContent = String(c.withoutSpaces);
    if (tabCountEl) tabCountEl.textContent = `${c.withSpaces}자`;
    if (statusEl) {
      statusEl.innerHTML = over
        ? `<strong style="color:var(--danger);">목표 글자 수(${currentTabMeta.limit}자)를 ${c.withSpaces - currentTabMeta.limit}자 초과했습니다.</strong>`
        : `목표 분량 ${currentTabMeta.limit}자 (여유 ${currentTabMeta.limit - c.withSpaces}자)`;
    }
    if (fillEl) {
      fillEl.style.width = `${pct}%`;
      fillEl.classList.toggle('over-limit', over);
      fillEl.classList.toggle('near-limit', near);
    }
  });

  // STAR 초안 -> 현재 요약 탭으로 조합 삽입
  detailPane.querySelector('#summary-pull-star-btn')?.addEventListener('click', () => {
    const latestExp = (store.getState().experiences || []).find((item) => item.id === exp.id);
    if (!latestExp) return;
    const starParts = [
      latestExp.star?.situation?.trim(),
      latestExp.star?.task?.trim(),
      latestExp.star?.action?.trim(),
      latestExp.star?.result?.trim(),
    ].filter(Boolean);

    const combined = starParts.length > 0 ? starParts.join(' ') : (latestExp.summaryHint || '').trim();
    if (!combined) {
      showToast('가져올 STAR 내용이나 요약 힌트가 비어 있습니다.', 'warning');
      return;
    }

    const existing = (latestExp.summaries?.[currentTabMeta.key] || '').trim();
    if (existing) {
      const ok = window.confirm(
        `현재 [${currentTabMeta.label}] 탭에 작성 중인 내용이 있습니다.\nSTAR 초안으로 덮어쓸까요?`
      );
      if (!ok) return;
    }

    store.update((draft) => {
      const target = draft.experiences.find((item) => item.id === exp.id);
      if (!target) return;
      target.summaries = {
        ...(target.summaries || { s300: '', s500: '', s800: '' }),
        [currentTabMeta.key]: combined,
      };
      target.updatedAt = new Date().toISOString();
    });
    showToast(`STAR 초안을 [${currentTabMeta.label}] 탭으로 가져왔습니다.`, 'success');
  });

  // 현재 요약본 복사
  detailPane.querySelector('#summary-copy-btn')?.addEventListener('click', async () => {
    const latestExp = (store.getState().experiences || []).find((item) => item.id === exp.id);
    const text = (latestExp?.summaries?.[currentTabMeta.key] || '').trim();
    if (!text) {
      showToast(`${currentTabMeta.label} 내용이 비어 있습니다.`, 'warning');
      return;
    }
    const ok = await copyToClipboard(text);
    if (ok) showToast(`${currentTabMeta.label}(${countChars(text).withSpaces}자)이 복사되었습니다.`, 'success');
  });

  // STAR 전체 복사
  detailPane.querySelector('#exp-copy-star-btn')?.addEventListener('click', async () => {
    const latestExp = (store.getState().experiences || []).find((item) => item.id === exp.id);
    if (!latestExp) return;
    const lines = [
      `[${latestExp.title}${latestExp.period ? ` / ${latestExp.period}` : ''}]`,
      latestExp.summaryHint ? `핵심 요약: ${latestExp.summaryHint}` : null,
      latestExp.star?.situation ? `S(상황): ${latestExp.star.situation}` : null,
      latestExp.star?.task ? `T(과제): ${latestExp.star.task}` : null,
      latestExp.star?.action ? `A(행동): ${latestExp.star.action}` : null,
      latestExp.star?.result ? `R(성과): ${latestExp.star.result}` : null,
    ].filter(Boolean);

    const ok = await copyToClipboard(lines.join('\n'));
    if (ok) showToast('STAR 경험 전체 내용이 클립보드에 복사되었습니다.', 'success');
  });

  // 경험 복제
  detailPane.querySelector('#exp-duplicate-btn')?.addEventListener('click', () => {
    const latestExp = (store.getState().experiences || []).find((item) => item.id === exp.id);
    if (!latestExp) return;
    const cloned = structuredClone(latestExp);
    cloned.id = generateId('exp');
    cloned.title = `${latestExp.title} (복사본)`;
    cloned.pinned = false;
    cloned.updatedAt = new Date().toISOString();

    ui.selectedExpId = cloned.id;
    store.update((draft) => {
      draft.experiences.unshift(cloned);
    });
    showToast('경험을 복제했습니다.', 'success');
  });

  // 경험 삭제 (칸반 고정/자소서 연결 참조도 함께 정리)
  detailPane.querySelector('#exp-delete-btn')?.addEventListener('click', () => {
    const ok = window.confirm(`[${exp.title}] 경험을 아카이브에서 삭제할까요?\n삭제 후 되돌릴 수 없습니다.`);
    if (!ok) return;
    store.update((draft) => {
      draft.experiences = draft.experiences.filter((item) => item.id !== exp.id);
      for (const job of draft.pipeline || []) {
        if (Array.isArray(job.pinnedExperienceIds)) {
          job.pinnedExperienceIds = job.pinnedExperienceIds.filter((id) => id !== exp.id);
        }
        if (job.pinnedMatchMeta && job.pinnedMatchMeta[exp.id]) {
          delete job.pinnedMatchMeta[exp.id];
        }
        for (const es of job.essays || []) {
          if (Array.isArray(es.linkedExperienceIds)) {
            es.linkedExperienceIds = es.linkedExperienceIds.filter((id) => id !== exp.id);
          }
        }
      }
    });
    ui.selectedExpId = null;
    showToast('경험이 삭제되었습니다.');
  });
}

/** 새 경험 추가 모달 */
function openCreateExpModal(state) {
  const modalRoot = document.getElementById('modal-root');
  if (!modalRoot) return;

  const targetTracks = state.profile?.targetTracks || [];
  const selectedModalTracks = new Set(targetTracks.slice(0, 1));

  modalRoot.classList.remove('hidden');
  modalRoot.innerHTML = `
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="create-exp-title">
      <div class="modal-header">
        <h3 class="modal-title" id="create-exp-title">새 STAR 경험 추가</h3>
        <button type="button" class="btn btn-sm btn-ghost" id="close-exp-modal">✕</button>
      </div>
      <form id="create-exp-form">
        <div class="modal-body">
          <div class="form-group">
            <label class="form-label" for="new-exp-title">경험 제목 *</label>
            <input type="text" class="input" id="new-exp-title" placeholder="예: 산학협력단 행정 인턴십" required />
          </div>

          <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
            <div class="form-group">
              <label class="form-label" for="new-exp-period">기간</label>
              <input type="text" class="input" id="new-exp-period" placeholder="예: 2026.01~2026.02" />
            </div>
            <div class="form-group">
              <label class="form-label" for="new-exp-role">역할</label>
              <input type="text" class="input" id="new-exp-role" placeholder="예: 팀장, 인턴" />
            </div>
          </div>

          <div class="form-group">
            <label class="form-label" for="new-exp-org">기관 / 소속</label>
            <input type="text" class="input" id="new-exp-org" placeholder="예: 상명대학교 산학협력단" />
          </div>

          <div class="form-group">
            <label class="form-label">적용 직무 트랙</label>
            <div class="track-toggle-grid" id="modal-track-list">
              ${targetTracks
                .map(
                  (tr) => `
                    <button
                      type="button"
                      class="track-toggle-chip ${selectedModalTracks.has(tr) ? 'active' : ''}"
                      data-modal-track="${escapeHtml(tr)}"
                    >
                      ${escapeHtml(tr)}
                    </button>
                  `
                )
                .join('')}
            </div>
          </div>

          <div class="form-group">
            <label class="form-label" for="new-exp-tags">역량 태그 (쉼표로 구분)</label>
            <input type="text" class="input" id="new-exp-tags" placeholder="예: 문서작성, 협업, 문제해결" />
          </div>

          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label" for="new-exp-hint">핵심 요약 힌트</label>
            <textarea class="textarea" id="new-exp-hint" rows="2" placeholder="이 경험의 핵심 내용을 1~2줄로 요약하세요."></textarea>
          </div>
        </div>

        <div class="modal-footer">
          <button type="button" class="btn" id="cancel-exp-modal">취소</button>
          <button type="submit" class="btn btn-primary">경험 등록</button>
        </div>
      </form>
    </div>
  `;

  const closeModal = () => {
    modalRoot.onclick = null;
    modalRoot.classList.add('hidden');
    modalRoot.innerHTML = '';
  };

  modalRoot.querySelector('#close-exp-modal')?.addEventListener('click', closeModal);
  modalRoot.querySelector('#cancel-exp-modal')?.addEventListener('click', closeModal);
  modalRoot.onclick = (e) => {
    if (e.target === modalRoot) closeModal();
  };

  modalRoot.querySelectorAll('[data-modal-track]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tr = btn.getAttribute('data-modal-track');
      if (!tr) return;
      if (selectedModalTracks.has(tr)) selectedModalTracks.delete(tr);
      else selectedModalTracks.add(tr);
      btn.classList.toggle('active', selectedModalTracks.has(tr));
    });
  });

  modalRoot.querySelector('#create-exp-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const title = modalRoot.querySelector('#new-exp-title').value.trim();
    if (!title) return;

    const newExp = {
      id: generateId('exp'),
      title,
      period: modalRoot.querySelector('#new-exp-period').value.trim(),
      organization: modalRoot.querySelector('#new-exp-org').value.trim(),
      role: modalRoot.querySelector('#new-exp-role').value.trim(),
      tracks: Array.from(selectedModalTracks),
      tags: modalRoot
        .querySelector('#new-exp-tags')
        .value.split(',')
        .map((s) => s.replace(/^#/, '').trim())
        .filter(Boolean),
      summaryHint: modalRoot.querySelector('#new-exp-hint').value.trim(),
      star: { situation: '', task: '', action: '', result: '' },
      summaries: { s300: '', s500: '', s800: '' },
      pinned: false,
      updatedAt: new Date().toISOString(),
    };

    // 새 경험이 바로 보이도록 필터 초기화 및 선택
    ui.searchQuery = '';
    ui.selectedTrack = 'ALL';
    ui.selectedTags.clear();
    ui.pinnedOnly = false;
    ui.selectedExpId = newExp.id;

    store.update((draft) => {
      draft.experiences.unshift(newExp);
    });

    closeModal();
    showToast(`새 경험이 등록되었습니다: ${title}`, 'success');
  });
}
