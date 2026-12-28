/**
 * CareerHub 2027 - Milestone 1
 * 스펙 헤더(원클릭 복사, 어학 상태 토글), 대시보드 스펙 관리 뷰, 프로필 편집 모달
 */

import { store } from '../store.js';
import {
  buildFullSpecSummary,
  calcDDay,
  copyToClipboard,
  escapeHtml,
  formatDateTime,
  generateId,
  showToast,
} from '../utils.js';
import { openEssayInEditor } from './essayEditor.js';
import { renderCalendarCard, renderPipelineStatsCard } from './calendarStats.js';
import { openInterviewPrepModal } from './interviewPrep.js';
import { oneClickPrepareJob, triggerCollectAndGetTopJobs } from './jobInbox.js';

const PIPELINE_STATUS_LABELS = {
  interested: '관심 공고',
  writing: '서류 작성 중',
  submitted: '서류 제출 완료',
  interview: '면접/전형 중',
  result: '최종 결과',
};

const COPY_ICON_SVG = `
  <svg class="chip-copy-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
  </svg>
`;

const tabSpecHeaderOverrides = new Map();

/** 현재 탭 기준 스펙 헤더 접힘 여부 산출 (대시보드는 기본 펼침, 작업 탭은 기본 슬림 접힘) */
function isSpecHeaderCollapsedForTab(activeTab) {
  if (tabSpecHeaderOverrides.has(activeTab)) {
    return tabSpecHeaderOverrides.get(activeTab);
  }
  return activeTab !== 'overview';
}

/** 상단 고정 스펙 헤더 렌더링 */
export function renderSpecHeader(state) {
  const headerEl = document.getElementById('spec-header');
  if (!headerEl) return;

  const { profile, settings } = state;
  const activeTab = settings?.activeTab || 'overview';
  const isSpecHeaderCollapsed = isSpecHeaderCollapsedForTab(activeTab);
  const lang = profile.languageGoal || {};
  const isAcquired = lang.status === 'acquired';
  const langCopyText = isAcquired
    ? `${lang.exam} ${lang.acquiredLevel || lang.targetLevel} 취득${lang.acquiredDate ? ` (${lang.acquiredDate})` : ''}`
    : `${lang.exam} 준비 중 (목표 ${lang.targetLevel})`;

  headerEl.classList.toggle('collapsed', isSpecHeaderCollapsed);

  const awardsChips = (profile.awards || [])
    .map((a) => {
      const text = `${a.title}${a.note ? `(${a.note})` : ''}`;
      return `
        <button type="button" class="copy-chip copy-chip--purple" data-copy="${escapeHtml(text)}" title="클릭하여 복사">
          <span>${escapeHtml(text)}</span>
          ${COPY_ICON_SVG}
        </button>
      `;
    })
    .join('');

  const certChips = (profile.certifications || [])
    .map((c) => {
      const text = c.displayText || `${c.name}${c.year ? `(${c.year})` : ''}`;
      return `
        <button type="button" class="copy-chip copy-chip--accent" data-copy="${escapeHtml(text)}" title="클릭하여 복사">
          <span>${escapeHtml(text)}</span>
          ${COPY_ICON_SVG}
        </button>
      `;
    })
    .join('');

  const toolChips = (profile.tools || [])
    .map(
      (t) => `
        <button type="button" class="copy-chip" data-copy="${escapeHtml(t)}" title="클릭하여 복사">
          <span>${escapeHtml(t)}</span>
          ${COPY_ICON_SVG}
        </button>
      `
    )
    .join('');

  const trackChips = (profile.targetTracks || [])
    .map(
      (tr) => `
        <button type="button" class="copy-chip copy-chip--success" data-copy="${escapeHtml(tr)}" title="클릭하여 복사">
          <span>${escapeHtml(tr)}</span>
          ${COPY_ICON_SVG}
        </button>
      `
    )
    .join('');

  const excludeChips = (settings.excludeKeywords || [])
    .map(
      (kw) => `
        <button type="button" class="copy-chip copy-chip--danger" data-copy="${escapeHtml(kw)}" title="제외 키워드 (클릭하여 복사)">
          <span>제외: ${escapeHtml(kw)}</span>
          ${COPY_ICON_SVG}
        </button>
      `
    )
    .join('');

  headerEl.innerHTML = `
    <div class="spec-header-top">
      <div class="spec-header-title-group">
        <button type="button" class="btn btn-sm mobile-menu-btn" id="mobile-menu-btn" aria-label="메뉴 열기">
          ☰ 메뉴
        </button>
        <span class="spec-header-eyebrow">SPEC QUICK COPY</span>
        <span
          class="spec-header-edu"
          data-copy="${escapeHtml(profile.education?.displayText || '')}"
          title="클릭하여 학력 정보 복사"
        >
          ${escapeHtml(profile.education?.displayText || '학력 정보를 입력하세요')}
        </span>
      </div>

      <div class="spec-header-actions">
        <div class="lang-toggle-group" title="어학 목표 상태 전환">
          <span
            style="cursor:pointer"
            data-copy="${escapeHtml(langCopyText)}"
            title="클릭하여 어학 정보 복사"
          >
            <strong>${escapeHtml(lang.exam || 'TOEIC Speaking')}</strong>
            <span class="text-muted">${escapeHtml(isAcquired && lang.acquiredLevel ? lang.acquiredLevel : `목표 ${lang.targetLevel || 'IM2~IH'}`)}</span>
          </span>
          <button
            type="button"
            class="lang-toggle-btn ${isAcquired ? 'acquired' : 'preparing'}"
            id="header-lang-toggle"
            title="클릭하여 준비 중 / 취득 완료 전환"
          >
            ${isAcquired ? '✓ 취득 완료' : '● 준비 중'}
          </button>
        </div>

        <button type="button" class="btn btn-sm btn-primary" id="header-copy-all">
          전체 스펙 복사
        </button>
        <button type="button" class="btn btn-sm" id="header-edit-spec">
          스펙 편집
        </button>
        <button type="button" class="btn btn-sm btn-ghost" id="header-collapse-btn" title="스펙 헤더 접기/펼치기">
          ${isSpecHeaderCollapsed ? '펼치기 ▾' : '접기 ▴'}
        </button>
      </div>
    </div>

    <div class="spec-header-body">
      <div class="spec-row">
        <span class="spec-row-label">수상 내역</span>
        <div class="spec-chip-list">${awardsChips || '<span class="text-muted">등록된 수상 내역 없음</span>'}</div>
      </div>
      <div class="spec-row">
        <span class="spec-row-label">자격·실무툴</span>
        <div class="spec-chip-list">
          ${certChips}
          ${toolChips}
        </div>
      </div>
      <div class="spec-row">
        <span class="spec-row-label">트랙·제외</span>
        <div class="spec-chip-list">
          ${trackChips}
          ${excludeChips}
        </div>
      </div>
    </div>
  `;

  // 이벤트 바인딩
  headerEl.querySelector('#header-lang-toggle')?.addEventListener('click', toggleLanguageStatus);
  headerEl.querySelector('#header-copy-all')?.addEventListener('click', () => handleCopyAllSpec(state));
  headerEl.querySelector('#header-edit-spec')?.addEventListener('click', () => openSpecEditModal(state));
  headerEl.querySelector('#header-collapse-btn')?.addEventListener('click', () => {
    const curState = store.getState();
    const curTab = curState?.settings?.activeTab || 'overview';
    tabSpecHeaderOverrides.set(curTab, !isSpecHeaderCollapsedForTab(curTab));
    renderSpecHeader(curState);
  });
  headerEl.querySelector('#mobile-menu-btn')?.addEventListener('click', () => {
    document.getElementById('sidebar')?.classList.add('open');
    document.getElementById('sidebar-backdrop')?.classList.add('open');
  });
}

/** 대시보드 & 스펙 메인 뷰 렌더링 (Milestone 1) */
export function renderOverviewTab(container, state) {
  const { profile, settings, experiences, pipeline, meta } = state;
  const lang = profile.languageGoal || {};
  const isAcquired = lang.status === 'acquired';

  // 가장 임박한 마감 공고 계산
  const upcomingJobs = (pipeline || [])
    .map((job) => ({ job, dday: calcDDay(job.deadline) }))
    .filter((item) => item.dday.days !== null && !item.dday.isExpired)
    .sort((a, b) => a.dday.days - b.dday.days);
  const nearestJob = upcomingJobs[0] || null;
  const writingCount = (pipeline || []).filter((j) => j.status === 'writing').length;
  const pinnedExpCount = (experiences || []).filter((e) => e.pinned).length;

  // 이번 주 마감 임박(D-7) · 서류 작성 중 · 예정 전형 공고 목록 구성
  const urgentAndWritingJobs = (pipeline || [])
    .map((job) => {
      const dday = calcDDay(job.deadline);
      const interviewDday = job.interviewDate ? calcDDay(String(job.interviewDate).slice(0, 10)) : null;
      const isUrgent =
        dday.days !== null &&
        !dday.isExpired &&
        dday.days <= 7 &&
        job.status !== 'submitted' &&
        job.status !== 'result';
      const isWriting = job.status === 'writing';
      const hasUpcomingInterview =
        interviewDday && interviewDday.days !== null && !interviewDday.isExpired && job.status !== 'result';
      const priorityScore =
        (isUrgent ? 100 - Math.min(dday.days, 7) * 5 : 0) +
        (hasUpcomingInterview ? 60 : 0) +
        (isWriting ? 40 : 0);
      return {
        job,
        dday,
        interviewDday,
        isUrgent,
        isWriting,
        hasUpcomingInterview,
        priorityScore,
      };
    })
    .filter((item) => item.isUrgent || item.isWriting || item.hasUpcomingInterview)
    .sort((a, b) => {
      if (b.priorityScore !== a.priorityScore) return b.priorityScore - a.priorityScore;
      const da = a.dday.days ?? 999;
      const db = b.dday.days ?? 999;
      return da - db;
    });

  const autoBackupLabel = store.lastAutoBackupAt
    ? formatDateTime(store.lastAutoBackupAt)
    : '로컬 파일 동기화 준비 중';

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">대시보드 & 내 스펙</h1>
        <p class="page-subtitle">
          지원서 작성 시 자주 쓰는 학력·자격·수상 항목을 클릭 한 번으로 복사하고, 모든 데이터를 JSON으로 안전하게 백업하세요.
        </p>
      </div>
      <div style="display:flex; gap:8px; flex-wrap:wrap;">
        <button type="button" class="btn btn-primary" id="overview-copy-all">전체 스펙 텍스트 복사</button>
        <button type="button" class="btn" id="overview-open-edit">프로필 상세 편집</button>
      </div>
    </div>

    <!-- 오늘의 원클릭(딸깍!) 액션 바 -->
    <section class="quick-routine-bar" aria-label="오늘의 원클릭 취업 루틴">
      <div class="quick-routine-head">
        <div>
          <span class="spec-header-eyebrow">⚡ ONE-CLICK ROUTINE</span>
          <strong style="font-size:14.5px; margin-left:6px; color:var(--text-primary);">복잡하게 찾지 말고 버튼 한 번으로 바로 시작하세요</strong>
        </div>
        <button type="button" class="btn btn-sm btn-ghost" id="routine-instant-top5-btn" style="font-size:11.5px;">
          🎯 수집된 TOP 5 바로 보기
        </button>
      </div>
      <div class="quick-routine-grid">
        <button type="button" class="quick-routine-btn quick-routine-btn--primary" id="routine-collect-top5-btn">
          <span class="quick-routine-icon">🔍</span>
          <span class="quick-routine-text">
            <strong>오늘 공고 수집 + 맞춤 TOP 5</strong>
            <small>20개 사이트 수집 후 나에게 맞는 상위 5건 바로 추천</small>
          </span>
        </button>

        <button type="button" class="quick-routine-btn" id="routine-continue-essay-btn">
          <span class="quick-routine-icon">✍️</span>
          <span class="quick-routine-text">
            <strong>급한 자소서 바로 이어 쓰기</strong>
            <small>${urgentAndWritingJobs[0] ? `${escapeHtml(urgentAndWritingJobs[0].job.companyName)} · ${escapeHtml(urgentAndWritingJobs[0].dday.label)}` : '최근 작업 공고 자소서 에디터로 즉시 이동'}</small>
          </span>
        </button>

        <button type="button" class="quick-routine-btn" id="routine-practice-interview-btn">
          <span class="quick-routine-icon">🎤</span>
          <span class="quick-routine-text">
            <strong>다음 면접 바로 연습하기</strong>
            <small>STAR 연계 예상 질문 카드 + 1분 타이머 즉시 실행</small>
          </span>
        </button>
      </div>
    </section>

    <section class="kpi-grid" aria-label="핵심 요약 지표">
      <div class="kpi-card">
        <div class="kpi-label"><span>STAR 경험 아카이브</span><span class="mono">M2</span></div>
        <div class="kpi-value">${experiences.length}<span style="font-size:14px; font-weight:500; margin-left:2px;">건</span></div>
        <div class="kpi-meta">핵심 고정 경험 ${pinnedExpCount}건 포함</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-label"><span>지원 파이프라인</span><span class="mono">M4</span></div>
        <div class="kpi-value">${pipeline.length}<span style="font-size:14px; font-weight:500; margin-left:2px;">건</span></div>
        <div class="kpi-meta">서류 작성 중 ${writingCount}건 · 관심 공고 ${pipeline.filter((j) => j.status === 'interested').length}건</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-label"><span>가장 임박한 마감</span><span class="mono">D-DAY</span></div>
        <div class="kpi-value" style="color:${nearestJob?.dday.isUrgent ? 'var(--danger)' : 'var(--accent)'}">
          ${nearestJob ? escapeHtml(nearestJob.dday.label) : '-'}
        </div>
        <div class="kpi-meta">
          ${nearestJob ? `${escapeHtml(nearestJob.job.companyName)} (${escapeHtml(nearestJob.job.positionTitle)})` : '예정된 마감 공고 없음'}
        </div>
      </div>

      <div class="kpi-card">
        <div class="kpi-label"><span>어학 목표</span><span class="mono">LANG</span></div>
        <div class="kpi-value text-mode" style="color:${isAcquired ? 'var(--success)' : 'var(--warning)'}">
          ${isAcquired ? '취득 완료' : '준비 중'}
        </div>
        <div class="kpi-meta">
          ${escapeHtml(lang.exam || 'TOEIC Speaking')} · ${isAcquired && lang.acquiredLevel ? escapeHtml(lang.acquiredLevel) : `목표 ${escapeHtml(lang.targetLevel || 'IM2~IH')}`}
        </div>
      </div>
    </section>

    <div class="dashboard-grid">
      <div class="stack-col">
        <section class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">스펙 마스터 카드 (클릭 시 즉시 복사)</h2>
              <p class="card-subtitle">개별 항목 또는 섹션 우측 복사 버튼을 눌러 지원서에 바로 붙여넣으세요.</p>
            </div>
            <button type="button" class="btn btn-sm" id="card-edit-spec-btn">항목 편집</button>
          </div>
          <div class="card-body">
            <div class="spec-detail-list">
              <div class="spec-detail-item">
                <div class="spec-detail-head">
                  <span class="spec-detail-label">학력</span>
                  <button type="button" class="btn btn-sm btn-ghost" data-copy="${escapeHtml(profile.education?.displayText || '')}">복사</button>
                </div>
                <div class="spec-detail-value">${escapeHtml(profile.education?.displayText || '-')}</div>
              </div>

              <div class="spec-detail-item">
                <div class="spec-detail-head">
                  <span class="spec-detail-label">수상 내역 (${(profile.awards || []).length})</span>
                  <button
                    type="button"
                    class="btn btn-sm btn-ghost"
                    data-copy="${escapeHtml((profile.awards || []).map((a) => `${a.title}${a.note ? `(${a.note})` : ''}`).join(', '))}"
                  >전체 복사</button>
                </div>
                <div class="spec-chip-list">
                  ${(profile.awards || [])
                    .map((a) => {
                      const label = `${a.title}${a.note ? `(${a.note})` : ''}`;
                      return `
                        <button type="button" class="copy-chip copy-chip--purple" data-copy="${escapeHtml(label)}">
                          <span>${escapeHtml(label)}</span>
                          ${COPY_ICON_SVG}
                        </button>
                      `;
                    })
                    .join('')}
                </div>
              </div>

              <div class="spec-detail-item">
                <div class="spec-detail-head">
                  <span class="spec-detail-label">자격증 (${(profile.certifications || []).length})</span>
                  <button
                    type="button"
                    class="btn btn-sm btn-ghost"
                    data-copy="${escapeHtml((profile.certifications || []).map((c) => c.displayText || `${c.name}(${c.year})`).join(', '))}"
                  >전체 복사</button>
                </div>
                <div class="spec-chip-list">
                  ${(profile.certifications || [])
                    .map((c) => {
                      const label = c.displayText || `${c.name}${c.year ? `(${c.year})` : ''}`;
                      return `
                        <button type="button" class="copy-chip copy-chip--accent" data-copy="${escapeHtml(label)}">
                          <span>${escapeHtml(label)}</span>
                          ${COPY_ICON_SVG}
                        </button>
                      `;
                    })
                    .join('')}
                </div>
              </div>

              <div class="spec-detail-item">
                <div class="spec-detail-head">
                  <span class="spec-detail-label">실무툴</span>
                  <button type="button" class="btn btn-sm btn-ghost" data-copy="${escapeHtml((profile.tools || []).join(', '))}">전체 복사</button>
                </div>
                <div class="spec-chip-list">
                  ${(profile.tools || [])
                    .map(
                      (t) => `
                        <button type="button" class="copy-chip" data-copy="${escapeHtml(t)}">
                          <span>${escapeHtml(t)}</span>
                          ${COPY_ICON_SVG}
                        </button>
                      `
                    )
                    .join('')}
                </div>
              </div>

              <div class="spec-detail-item">
                <div class="spec-detail-head">
                  <span class="spec-detail-label">어학 목표 & 상태</span>
                  <button type="button" class="lang-toggle-btn ${isAcquired ? 'acquired' : 'preparing'}" id="overview-lang-toggle">
                    ${isAcquired ? '✓ 취득 완료 (클릭하여 전환)' : '● 준비 중 (클릭하여 전환)'}
                  </button>
                </div>
                <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
                  <span class="spec-detail-value">
                    ${escapeHtml(lang.exam || 'TOEIC Speaking')} · 목표 ${escapeHtml(lang.targetLevel || 'IM2~IH')}
                  </span>
                  ${
                    isAcquired
                      ? `
                        <input
                          type="text"
                          class="input"
                          id="acquired-level-input"
                          style="max-width:160px; padding:5px 8px;"
                          placeholder="취득 등급 (예: IH 150)"
                          value="${escapeHtml(lang.acquiredLevel || '')}"
                        />
                      `
                      : ''
                  }
                </div>
              </div>
            </div>
          </div>
        </section>

        <section class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">목표 직무 트랙 & 제외 키워드</h2>
              <p class="card-subtitle">향후 STAR 필터 및 지원 공고 필터링 기준으로 자동 연동됩니다.</p>
            </div>
          </div>
          <div class="card-body">
            <div class="form-group">
              <label class="form-label">목표 트랙</label>
              <div class="spec-chip-list" style="margin-bottom:8px;">
                ${(profile.targetTracks || [])
                  .map(
                    (tr) => `
                      <span class="tag-chip">
                        <span>${escapeHtml(tr)}</span>
                        <button type="button" class="tag-remove-btn" data-remove-track="${escapeHtml(tr)}" title="삭제">×</button>
                      </span>
                    `
                  )
                  .join('')}
              </div>
              <form class="inline-add-row" id="add-track-form">
                <input type="text" class="input" id="new-track-input" placeholder="새 목표 트랙 추가 (예: 공공기관 행정)" />
                <button type="submit" class="btn">추가</button>
              </form>
            </div>

            <div class="form-group" style="margin-bottom:0; margin-top:16px;">
              <label class="form-label">제외 키워드 기본값 (공고 필터링 경고 대상)</label>
              <div class="spec-chip-list" style="margin-bottom:8px;">
                ${(settings.excludeKeywords || [])
                  .map(
                    (kw) => `
                      <span class="tag-chip tag-chip--danger">
                        <span>${escapeHtml(kw)}</span>
                        <button type="button" class="tag-remove-btn" data-remove-exclude="${escapeHtml(kw)}" title="삭제">×</button>
                      </span>
                    `
                  )
                  .join('')}
              </div>
              <form class="inline-add-row" id="add-exclude-form">
                <input type="text" class="input" id="new-exclude-input" placeholder="제외 키워드 추가 (예: 교대근무)" />
                <button type="submit" class="btn">추가</button>
              </form>
            </div>
          </div>
        </section>
      </div>

      <div class="stack-col">
        <section class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">로컬 저장 & JSON 백업/복원</h2>
              <p class="card-subtitle">모든 수정 사항은 브라우저 localStorage에 즉시 자동 저장됩니다.</p>
            </div>
          </div>
          <div class="card-body">
            <div class="meta-kv-list">
              <div class="meta-kv">
                <span class="meta-kv-key">저장 방식</span>
                <span class="meta-kv-val">localStorage (자동 저장)</span>
              </div>
              <div class="meta-kv">
                <span class="meta-kv-key">마지막 저장 시각</span>
                <span class="meta-kv-val">${escapeHtml(formatDateTime(meta?.updatedAt))}</span>
              </div>
              <div class="meta-kv">
                <span class="meta-kv-key">로컬 파일 자동백업</span>
                <span class="meta-kv-val" id="overview-autobackup-time">${escapeHtml(autoBackupLabel)}</span>
              </div>
              <div class="meta-kv">
                <span class="meta-kv-key">현재 데이터 크기</span>
                <span class="meta-kv-val">${store.getStorageSizeKB()} KB</span>
              </div>
              <div class="meta-kv">
                <span class="meta-kv-key">스키마 버전</span>
                <span class="meta-kv-val">v${escapeHtml(state.schemaVersion)}</span>
              </div>
            </div>

            <div class="action-stack">
              <button type="button" class="btn btn-primary btn-block" id="overview-export-json">
                ↓ JSON 전체 백업 파일 다운로드
              </button>
              <button type="button" class="btn btn-block" id="overview-import-json">
                ↑ JSON 백업 파일에서 복원하기
              </button>
              <button type="button" class="btn btn-block" id="overview-restore-autobackup" title="data/autosave_backup.json 파일에서 최신 저장 상태를 즉시 복구합니다.">
                ↺ 로컬 자동백업(autosave_backup.json)에서 복구
              </button>
              <button type="button" class="btn btn-danger-outline btn-block" id="overview-reset-seed">
                ↺ 초기 시드 데이터(seed.json)로 초기화
              </button>
            </div>
          </div>
        </section>

        <section class="card" id="overview-action-widget">
          <div class="card-header">
            <div>
              <h2 class="card-title">🔥 이번 주 마감 임박(D-7) & 작성 중 자소서</h2>
              <p class="card-subtitle">마감이 임박했거나 작성·전형 진행 중인 공고를 클릭해 바로 자소서 에디터로 이동하세요.</p>
            </div>
            <button type="button" class="btn btn-sm btn-ghost" id="overview-goto-kanban">칸반 전체 →</button>
          </div>
          <div class="card-body">
            ${
              urgentAndWritingJobs.length > 0
                ? `
                  <div style="display:flex; flex-direction:column; gap:8px;">
                    ${urgentAndWritingJobs
                      .slice(0, 6)
                      .map(({ job, dday, interviewDday, isUrgent, hasUpcomingInterview }) => {
                        const essays = Array.isArray(job.essays) ? job.essays : [];
                        const writtenCnt = essays.filter((es) => Boolean((es.content || '').trim())).length;
                        const stLabel = PIPELINE_STATUS_LABELS[job.status] || job.status;
                        return `
                          <div
                            style="display:flex; align-items:center; justify-content:space-between; gap:10px; padding:10px 12px; border:1px solid ${isUrgent ? 'var(--danger-border)' : 'var(--border-subtle)'}; border-radius:var(--radius-md); background:${isUrgent ? 'var(--danger-soft)' : 'var(--bg-surface-subtle)'};"
                          >
                            <div style="min-width:0; flex:1;">
                              <div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap; margin-bottom:4px;">
                                <span class="dday-badge ${dday.isExpired ? 'dday-badge--expired' : dday.isUrgent ? 'dday-badge--urgent' : 'dday-badge--soon'}" style="font-size:10.5px;">
                                  ${escapeHtml(dday.label)}
                                </span>
                                <span class="mini-badge">${escapeHtml(stLabel)}</span>
                                ${
                                  hasUpcomingInterview
                                    ? `<span class="mini-badge" style="background:var(--warning-soft); border-color:var(--warning-border); color:var(--warning-text);">📅 전형 ${escapeHtml(interviewDday.label)}</span>`
                                    : ''
                                }
                              </div>
                              <div style="font-weight:700; font-size:13.5px; color:var(--text-primary); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                                ${escapeHtml(job.companyName)}
                              </div>
                              <div style="font-size:12px; color:var(--text-secondary); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                                ${escapeHtml(job.positionTitle)} · 자소서 ${writtenCnt}/${essays.length}문항 작성
                              </div>
                            </div>
                            <button
                              type="button"
                              class="btn btn-sm btn-primary"
                              style="flex-shrink:0;"
                              data-overview-open-essay="${escapeHtml(job.id)}"
                            >
                              자소서 →
                            </button>
                          </div>
                        `;
                      })
                      .join('')}
                  </div>
                `
                : `
                  <div class="empty-state-box" style="padding:20px;">
                    <div style="margin-bottom:10px;">현재 D-7 이내 마감 임박 또는 작성 중인 공고가 없습니다.</div>
                    <div style="display:flex; justify-content:center; gap:8px; flex-wrap:wrap;">
                      <button type="button" class="btn btn-sm btn-primary" id="overview-goto-inbox">공고 인박스 탐색 →</button>
                      <button type="button" class="btn btn-sm" id="overview-goto-kanban-empty">칸반 보드 열기</button>
                    </div>
                  </div>
                `
            }
          </div>
        </section>
      </div>
    </div>

    <!-- 업그레이드 1 & 6: 월간 채용 캘린더(.ics) + 지원 현황 분석 & 전환율 리포트 -->
    <div class="dashboard-grid" style="margin-top:20px;">
      <section class="card" id="overview-calendar-card"></section>
      <section class="card" id="overview-stats-card"></section>
    </div>
  `;

  // 캘린더 & 통계 리포트 렌더링
  renderCalendarCard(container.querySelector('#overview-calendar-card'), state);
  renderPipelineStatsCard(container.querySelector('#overview-stats-card'), state);

  // 이벤트 바인딩
  container.querySelector('#overview-copy-all')?.addEventListener('click', () => handleCopyAllSpec(state));
  container.querySelector('#overview-open-edit')?.addEventListener('click', () => openSpecEditModal(state));

  // 오늘의 원클릭 액션 바 1: 수집 + TOP 5 맞춤 추천
  const handleShowTop5 = async (runLive) => {
    const collectBtn = container.querySelector('#routine-collect-top5-btn');
    const instantBtn = container.querySelector('#routine-instant-top5-btn');
    if (collectBtn) collectBtn.disabled = true;
    if (instantBtn) instantBtn.disabled = true;
    const origHtml = collectBtn?.innerHTML;
    if (runLive && collectBtn) {
      collectBtn.innerHTML = `<span class="quick-routine-icon">⏳</span><span class="quick-routine-text"><strong>20개 사이트 수집 중...</strong><small>완료되면 맞춤 TOP 5 공고를 바로 띄워드려요</small></span>`;
    }
    try {
      const result = await triggerCollectAndGetTopJobs(5, runLive);
      openTop5RecommendModal(result, runLive);
    } catch (err) {
      showToast(`공고 불러오기 실패: ${err.message}`, 'error', 4000);
    } finally {
      if (collectBtn) {
        collectBtn.disabled = false;
        if (origHtml) collectBtn.innerHTML = origHtml;
      }
      if (instantBtn) instantBtn.disabled = false;
    }
  };

  container.querySelector('#routine-collect-top5-btn')?.addEventListener('click', () => handleShowTop5(true));
  container.querySelector('#routine-instant-top5-btn')?.addEventListener('click', () => handleShowTop5(false));

  // 오늘의 원클릭 액션 바 2: 급한 자소서 바로 이어 쓰기
  container.querySelector('#routine-continue-essay-btn')?.addEventListener('click', () => {
    const target = urgentAndWritingJobs[0]?.job || (pipeline || [])[0];
    if (!target) {
      showToast('아직 지원 칸반에 공고가 없습니다. 먼저 공고를 수집해 보세요.', 'warning');
      return;
    }
    openEssayInEditor(target.id);
  });

  // 오늘의 원클릭 액션 바 3: 다음 면접 바로 연습하기
  container.querySelector('#routine-practice-interview-btn')?.addEventListener('click', () => {
    const list = pipeline || [];
    const withInterview = list
      .filter((j) => j.interviewDate)
      .sort((a, b) => String(a.interviewDate).localeCompare(String(b.interviewDate)));
    const target =
      withInterview[0] ||
      list.find((j) => j.status === 'interview') ||
      list.find((j) => j.status === 'writing') ||
      list[0];
    if (!target) {
      showToast('연습할 지원 공고가 없습니다. 공고를 먼저 추가해 주세요.', 'warning');
      return;
    }
    openInterviewPrepModal(target.id);
  });
  container.querySelector('#card-edit-spec-btn')?.addEventListener('click', () => openSpecEditModal(state));
  container.querySelector('#overview-lang-toggle')?.addEventListener('click', toggleLanguageStatus);

  container.querySelector('#acquired-level-input')?.addEventListener('change', (e) => {
    const val = e.target.value.trim();
    store.update((draft) => {
      draft.profile.languageGoal.acquiredLevel = val;
    });
    showToast('어학 취득 등급이 저장되었습니다.', 'success');
  });

  // 목표 트랙 추가/삭제
  container.querySelector('#add-track-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const input = container.querySelector('#new-track-input');
    const val = input.value.trim();
    if (!val) return;
    if ((state.profile.targetTracks || []).includes(val)) {
      showToast('이미 등록된 목표 트랙입니다.', 'warning');
      return;
    }
    store.update((draft) => {
      draft.profile.targetTracks = [...(draft.profile.targetTracks || []), val];
    });
    showToast(`목표 트랙 추가됨: ${val}`, 'success');
  });

  container.querySelectorAll('[data-remove-track]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-remove-track');
      store.update((draft) => {
        draft.profile.targetTracks = (draft.profile.targetTracks || []).filter((t) => t !== target);
      });
      showToast(`목표 트랙 삭제됨: ${target}`);
    });
  });

  // 제외 키워드 추가/삭제
  container.querySelector('#add-exclude-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const input = container.querySelector('#new-exclude-input');
    const val = input.value.trim();
    if (!val) return;
    if ((state.settings.excludeKeywords || []).includes(val)) {
      showToast('이미 등록된 제외 키워드입니다.', 'warning');
      return;
    }
    store.update((draft) => {
      draft.settings.excludeKeywords = [...(draft.settings.excludeKeywords || []), val];
    });
    showToast(`제외 키워드 추가됨: ${val}`, 'success');
  });

  container.querySelectorAll('[data-remove-exclude]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-remove-exclude');
      store.update((draft) => {
        draft.settings.excludeKeywords = (draft.settings.excludeKeywords || []).filter((k) => k !== target);
      });
      showToast(`제외 키워드 삭제됨: ${target}`);
    });
  });

  // JSON 백업/복원/초기화 버튼 연결
  container.querySelector('#overview-export-json')?.addEventListener('click', () => {
    store.exportToJsonFile();
    showToast('전체 데이터를 JSON 파일로 백업했습니다.', 'success');
  });

  container.querySelector('#overview-import-json')?.addEventListener('click', () => {
    document.getElementById('json-import-input')?.click();
  });

  // 로컬 자동백업(data/autosave_backup.json)에서 수동 복구
  container.querySelector('#overview-restore-autobackup')?.addEventListener('click', async () => {
    const confirmed = window.confirm(
      '로컬 서버에 자동 백업된 data/autosave_backup.json 파일로 현재 데이터를 복구할까요?'
    );
    if (!confirmed) return;
    try {
      const res = await store.restoreFromAutoBackup();
      if (!res.ok) {
        showToast(res.error || '자동 백업 복구에 실패했습니다.', 'warning', 3500);
        return;
      }
      showToast(
        `로컬 자동백업 복구 완료! (경험 ${res.summary.experiences}건, 공고 ${res.summary.pipeline}건)`,
        'success',
        3500
      );
    } catch (err) {
      showToast(`복구 오류: ${err.message}`, 'error');
    }
  });

  // 이번 주 마감 임박 / 작성 중 자소서 액션 위젯 클릭 연동
  container.querySelectorAll('[data-overview-open-essay]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const jobId = btn.getAttribute('data-overview-open-essay');
      if (jobId) openEssayInEditor(jobId);
    });
  });

  const gotoKanban = () => {
    store.update((draft) => {
      draft.settings.activeTab = 'kanban';
    });
  };
  container.querySelector('#overview-goto-kanban')?.addEventListener('click', gotoKanban);
  container.querySelector('#overview-goto-kanban-empty')?.addEventListener('click', gotoKanban);
  container.querySelector('#overview-goto-inbox')?.addEventListener('click', () => {
    store.update((draft) => {
      draft.settings.activeTab = 'inbox';
    });
  });

  container.querySelector('#overview-reset-seed')?.addEventListener('click', async () => {
    const confirmed = window.confirm(
      '현재 저장된 모든 변경사항을 지우고 초기 seed.json 데이터로 되돌릴까요?\n(필요하다면 먼저 JSON 백업을 권장합니다.)'
    );
    if (!confirmed) return;
    try {
      await store.resetToSeed();
      showToast('초기 시드 데이터로 복원되었습니다.', 'success');
    } catch (err) {
      showToast(`초기화 실패: ${err.message}`, 'error');
    }
  });
}

/** 어학 목표 상태 토글 (준비 중 <-> 취득 완료) */
function toggleLanguageStatus() {
  let nextStatus = 'preparing';
  store.update((draft) => {
    const cur = draft.profile.languageGoal?.status || 'preparing';
    nextStatus = cur === 'acquired' ? 'preparing' : 'acquired';
    draft.profile.languageGoal = {
      ...(draft.profile.languageGoal || { exam: 'TOEIC Speaking', targetLevel: 'IM2~IH' }),
      status: nextStatus,
    };
  });
  showToast(
    nextStatus === 'acquired'
      ? '어학 상태를 [취득 완료]로 변경했습니다.'
      : '어학 상태를 [준비 중]으로 변경했습니다.',
    'success'
  );
}

/** 전체 스펙 요약 텍스트 클립보드 복사 */
async function handleCopyAllSpec(state) {
  const summary = buildFullSpecSummary(state.profile, state.settings);
  const ok = await copyToClipboard(summary);
  if (ok) {
    showToast('전체 스펙 요약 텍스트가 클립보드에 복사되었습니다.', 'success');
  } else {
    showToast('클립보드 복사에 실패했습니다.', 'error');
  }
}

/** 프로필 상세 편집 모달 열기 */
export function openSpecEditModal(state) {
  const modalRoot = document.getElementById('modal-root');
  if (!modalRoot) return;

  const { profile } = state;
  const awardsLines = (profile.awards || [])
    .map((a) => `${a.title}${a.note ? ` | ${a.note}` : ''}`)
    .join('\n');
  const certLines = (profile.certifications || [])
    .map((c) => c.displayText || `${c.name}${c.year ? `(${c.year})` : ''}`)
    .join('\n');
  const toolLines = (profile.tools || []).join('\n');
  const lang = profile.languageGoal || {};

  modalRoot.classList.remove('hidden');
  modalRoot.innerHTML = `
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="spec-modal-title">
      <div class="modal-header">
        <h3 class="modal-title" id="spec-modal-title">프로필 & 스펙 편집</h3>
        <button type="button" class="btn btn-sm btn-ghost" id="close-spec-modal">✕</button>
      </div>
      <form id="spec-edit-form">
        <div class="modal-body">
          <div class="form-group">
            <label class="form-label" for="edit-education">학력 (표시 및 복사용 문구)</label>
            <input
              type="text"
              class="input"
              id="edit-education"
              value="${escapeHtml(profile.education?.displayText || '')}"
              required
            />
          </div>

          <div class="form-group">
            <label class="form-label" for="edit-awards">수상 내역 (한 줄에 하나씩, 비고는 <code>|</code>로 구분)</label>
            <textarea class="textarea" id="edit-awards" rows="3">${escapeHtml(awardsLines)}</textarea>
          </div>

          <div class="form-group">
            <label class="form-label" for="edit-certs">자격증 (한 줄에 하나씩)</label>
            <textarea class="textarea" id="edit-certs" rows="3">${escapeHtml(certLines)}</textarea>
          </div>

          <div class="form-group">
            <label class="form-label" for="edit-tools">실무툴 (한 줄에 하나씩)</label>
            <textarea class="textarea" id="edit-tools" rows="2">${escapeHtml(toolLines)}</textarea>
          </div>

          <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
            <div class="form-group">
              <label class="form-label" for="edit-lang-exam">어학 시험명</label>
              <input type="text" class="input" id="edit-lang-exam" value="${escapeHtml(lang.exam || '')}" />
            </div>
            <div class="form-group">
              <label class="form-label" for="edit-lang-target">목표 등급</label>
              <input type="text" class="input" id="edit-lang-target" value="${escapeHtml(lang.targetLevel || '')}" />
            </div>
          </div>

          <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
            <div class="form-group" style="margin-bottom:0;">
              <label class="form-label" for="edit-lang-status">어학 상태</label>
              <select class="select" id="edit-lang-status">
                <option value="preparing" ${lang.status !== 'acquired' ? 'selected' : ''}>준비 중</option>
                <option value="acquired" ${lang.status === 'acquired' ? 'selected' : ''}>취득 완료</option>
              </select>
            </div>
            <div class="form-group" style="margin-bottom:0;">
              <label class="form-label" for="edit-lang-acquired">취득 점수/등급 (선택)</label>
              <input type="text" class="input" id="edit-lang-acquired" placeholder="예: IH (150)" value="${escapeHtml(lang.acquiredLevel || '')}" />
            </div>
          </div>
        </div>

        <div class="modal-footer">
          <button type="button" class="btn" id="cancel-spec-modal">취소</button>
          <button type="submit" class="btn btn-primary">저장하기</button>
        </div>
      </form>
    </div>
  `;

  const closeModal = () => {
    modalRoot.onclick = null;
    modalRoot.classList.add('hidden');
    modalRoot.innerHTML = '';
  };

  modalRoot.querySelector('#close-spec-modal')?.addEventListener('click', closeModal);
  modalRoot.querySelector('#cancel-spec-modal')?.addEventListener('click', closeModal);
  modalRoot.onclick = (e) => {
    if (e.target === modalRoot) closeModal();
  };

  modalRoot.querySelector('#spec-edit-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const eduText = modalRoot.querySelector('#edit-education').value.trim();
    const awardsRaw = modalRoot.querySelector('#edit-awards').value.split('\n').map((s) => s.trim()).filter(Boolean);
    const certsRaw = modalRoot.querySelector('#edit-certs').value.split('\n').map((s) => s.trim()).filter(Boolean);
    const toolsRaw = modalRoot.querySelector('#edit-tools').value.split('\n').map((s) => s.trim()).filter(Boolean);

    const langExam = modalRoot.querySelector('#edit-lang-exam').value.trim();
    const langTarget = modalRoot.querySelector('#edit-lang-target').value.trim();
    const langStatus = modalRoot.querySelector('#edit-lang-status').value;
    const langAcquired = modalRoot.querySelector('#edit-lang-acquired').value.trim();

    store.update((draft) => {
      draft.profile.education = {
        ...(draft.profile.education || {}),
        displayText: eduText,
      };
      draft.profile.awards = awardsRaw.map((line, idx) => {
        const [title, note = ''] = line.split('|').map((s) => s.trim());
        return { id: `award-${idx + 1}-${generateId('a')}`, title, year: '', note };
      });
      draft.profile.certifications = certsRaw.map((line, idx) => ({
        id: `cert-${idx + 1}-${generateId('c')}`,
        name: line,
        year: '',
        displayText: line,
      }));
      draft.profile.tools = toolsRaw;
      draft.profile.languageGoal = {
        ...(draft.profile.languageGoal || {}),
        exam: langExam || 'TOEIC Speaking',
        targetLevel: langTarget || 'IM2~IH',
        status: langStatus,
        acquiredLevel: langAcquired,
      };
    });

    closeModal();
    showToast('프로필 및 스펙 정보가 저장되었습니다.', 'success');
  });
}

/** 오늘의 맞춤 추천 TOP 5 공고 원클릭 모달 */
function openTop5RecommendModal(result, wasLiveCollect) {
  const modalRoot = document.getElementById('modal-root');
  if (!modalRoot) return;
  const topJobs = Array.isArray(result?.topJobs) ? result.topJobs : [];

  modalRoot.classList.remove('hidden');
  modalRoot.innerHTML = `
    <div class="modal" style="max-width:720px;" role="dialog" aria-modal="true" aria-labelledby="top5-modal-title">
      <div class="modal-header">
        <div>
          <h3 class="modal-title" id="top5-modal-title">🎯 오늘의 맞춤 추천 공고 TOP ${topJobs.length}</h3>
          <div class="card-subtitle">
            ${wasLiveCollect ? '최신 20개 소스 수집 완료 · ' : ''}파견·마감 공고 제외 ${result.totalEligible || 0}건 중 내 조건 추천 점수 상위 공고입니다.
          </div>
        </div>
        <button type="button" class="btn btn-sm btn-ghost" id="close-top5-modal">✕</button>
      </div>
      <div class="modal-body">
        ${
          topJobs.length > 0
            ? `
              <div style="display:flex; flex-direction:column; gap:10px;">
                ${topJobs
                  .map((job, idx) => {
                    const dday = job.deadline ? calcDDay(job.deadline) : null;
                    return `
                      <div style="display:flex; align-items:center; justify-content:space-between; gap:12px; padding:12px; border:1px solid var(--border-subtle); border-radius:var(--radius-md); background:var(--bg-surface-subtle); flex-wrap:wrap;">
                        <div style="min-width:0; flex:1;">
                          <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap; margin-bottom:4px;">
                            <span class="match-rank-pill ${idx === 0 ? 'match-rank-pill--first' : ''}" style="font-size:10.5px; padding:1px 7px;">${idx + 1}위</span>
                            <strong style="font-size:12.5px; color:var(--accent-text);">${escapeHtml(job.organization)}</strong>
                            <span class="mini-badge">${escapeHtml(job._companyType || job.companyType || '')}</span>
                            ${job._employmentType && job._employmentType !== '확인필요' ? `<span class="mini-badge">${escapeHtml(job._employmentType)}</span>` : ''}
                            ${job.deadline ? `<span class="dday-badge ${dday?.isUrgent ? 'dday-badge--urgent' : 'dday-badge--normal'}">${escapeHtml(dday?.label || '')}</span>` : ''}
                          </div>
                          <div style="font-size:13.5px; font-weight:700; color:var(--text-primary); line-height:1.38;">
                            ${escapeHtml(job.title)}
                          </div>
                          <div style="font-size:11.5px; color:var(--text-muted); margin-top:3px;">
                            ${escapeHtml(job.region || '')} · 추천 ${job.matchScore ?? 0}점 · 출처: ${escapeHtml(job.sourceName || '')}
                          </div>
                        </div>
                        <div style="display:flex; gap:6px; flex-shrink:0;">
                          <button type="button" class="btn btn-sm btn-primary" data-top5-oneclick="${idx}">
                            ⚡ 원클릭 지원 준비
                          </button>
                          <a href="${escapeHtml(job.url)}" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-ghost">원문 ↗</a>
                        </div>
                      </div>
                    `;
                  })
                  .join('')}
              </div>
            `
            : `<div class="empty-state-box">표시할 추천 공고가 없습니다. 먼저 공고 수집을 실행해 주세요.</div>`
        }
      </div>
      <div class="modal-footer">
        <button type="button" class="btn" id="top5-goto-inbox">공고 인박스 전체 보기 →</button>
        <button type="button" class="btn btn-primary" id="done-top5-modal">닫기</button>
      </div>
    </div>
  `;

  const closeModal = () => {
    modalRoot.onclick = null;
    modalRoot.classList.add('hidden');
    modalRoot.innerHTML = '';
  };

  modalRoot.querySelector('#close-top5-modal')?.addEventListener('click', closeModal);
  modalRoot.querySelector('#done-top5-modal')?.addEventListener('click', closeModal);
  modalRoot.onclick = (e) => {
    if (e.target === modalRoot) closeModal();
  };

  modalRoot.querySelector('#top5-goto-inbox')?.addEventListener('click', () => {
    closeModal();
    store.update((draft) => {
      draft.settings.activeTab = 'inbox';
    });
  });

  modalRoot.querySelectorAll('[data-top5-oneclick]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const idx = Number(btn.getAttribute('data-top5-oneclick'));
      const picked = topJobs[idx];
      if (!picked) return;
      closeModal();
      await oneClickPrepareJob(picked);
    });
  });
}
