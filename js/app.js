/**
 * CareerHub 2027 - 애플리케이션 메인 엔트리 (App Controller)
 */

import { store } from './store.js';
import { copyToClipboard, escapeHtml, formatDateTime, showToast } from './utils.js';
import { renderOverviewTab, renderSpecHeader } from './modules/headerSpec.js';
import { renderStarArchiveTab } from './modules/starArchive.js';
import { cleanupEssayEditor, openEssayInEditor, renderEssayEditorTab } from './modules/essayEditor.js';
import { cleanupInterviewTimer } from './modules/interviewPrep.js';
import { renderKanbanBoardTab } from './modules/kanbanBoard.js';
import {
  closeActiveInboxDrawer,
  fetchCollectedJobsFromServer,
  getVisibleInboxCount,
  renderJobInboxTab,
} from './modules/jobInbox.js';

const TABS = [
  { id: 'overview', label: '대시보드 & 스펙' },
  { id: 'star', label: 'STAR 아카이브' },
  { id: 'editor', label: '자소서 에디터' },
  { id: 'kanban', label: '지원 현황 칸반' },
  { id: 'inbox', label: '공고 인박스' },
];

/** 테마 적용 */
function applyTheme(theme) {
  const normalized = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', normalized);
  const btn = document.getElementById('theme-toggle-btn');
  const collapsed = Boolean(store.getState()?.settings?.sidebarCollapsed);
  if (btn) {
    if (collapsed) {
      btn.innerHTML = normalized === 'dark' ? '☀' : '☾';
      btn.title = normalized === 'dark' ? '라이트 모드로 전환' : '다크 모드로 전환';
    } else {
      btn.innerHTML = normalized === 'dark' ? '☀ 라이트 모드로 전환' : '☾ 다크 모드로 전환';
      btn.title = '';
    }
  }
}

/** 사이드바 슬림 접기 상태 적용 */
function applySidebarCollapsed(collapsed) {
  const isCollapsed = Boolean(collapsed);
  const shell = document.getElementById('app-shell');
  shell?.classList.toggle('sidebar-collapsed', isCollapsed);

  const toggleBtn = document.getElementById('sidebar-collapse-btn');
  if (toggleBtn) {
    toggleBtn.textContent = isCollapsed ? '»' : '«';
    toggleBtn.title = isCollapsed ? '사이드바 펼치기' : '사이드바 접기';
  }
  const expBtn = document.getElementById('sidebar-export-btn');
  const impBtn = document.getElementById('sidebar-import-btn');
  if (expBtn) expBtn.textContent = isCollapsed ? '↓' : '↓ 백업';
  if (impBtn) impBtn.textContent = isCollapsed ? '↑' : '↑ 복원';
}

/** 사이드바 네비게이션 및 배지/저장 상태 갱신 */
function renderSidebarState(state) {
  const activeTab = state.settings?.activeTab || 'overview';
  document.querySelectorAll('.nav-item[data-tab]').forEach((btn) => {
    const tabId = btn.getAttribute('data-tab');
    btn.classList.toggle('active', tabId === activeTab);
  });

  const starBadge = document.getElementById('badge-star-count');
  const editorBadge = document.getElementById('badge-essay-count');
  const kanbanBadge = document.getElementById('badge-kanban-count');
  const inboxBadge = document.getElementById('badge-inbox-count');

  const essayTotal = (state.pipeline || []).reduce(
    (sum, job) => sum + (Array.isArray(job.essays) ? job.essays.length : 0),
    0
  );

  if (starBadge) starBadge.textContent = String((state.experiences || []).length);
  if (editorBadge) editorBadge.textContent = String(essayTotal);
  if (kanbanBadge) kanbanBadge.textContent = String((state.pipeline || []).length);
  if (inboxBadge) inboxBadge.textContent = String(getVisibleInboxCount(state));

  const saveLabel = document.getElementById('sidebar-save-time');
  if (saveLabel) {
    saveLabel.textContent = `자동 저장됨 · ${formatDateTime(state.meta?.updatedAt).slice(11)}`;
  }
}

let lastRenderedTab = null;

/** 메인 워크스페이스 렌더링 */
function renderWorkspace(state) {
  const workspace = document.getElementById('workspace');
  if (!workspace) return;

  const activeTab = state.settings?.activeTab || 'overview';
  if (lastRenderedTab && lastRenderedTab !== activeTab) {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }
  lastRenderedTab = activeTab;

  if (activeTab !== 'editor') {
    cleanupEssayEditor();
  }
  if (activeTab === 'overview') {
    renderOverviewTab(workspace, state);
  } else if (activeTab === 'star') {
    renderStarArchiveTab(workspace, state);
  } else if (activeTab === 'editor') {
    renderEssayEditorTab(workspace, state);
  } else if (activeTab === 'kanban') {
    renderKanbanBoardTab(workspace, state);
  } else if (activeTab === 'inbox') {
    renderJobInboxTab(workspace, state);
  } else {
    renderOverviewTab(workspace, state);
  }
}

/** 전체 앱 리렌더링 */
function renderApp(state) {
  applySidebarCollapsed(state.settings?.sidebarCollapsed);
  applyTheme(state.settings?.theme || 'light');
  renderSidebarState(state);
  renderSpecHeader(state);
  renderWorkspace(state);
}

/** 모바일 사이드바 닫기 */
function closeMobileSidebar() {
  document.getElementById('sidebar')?.classList.remove('open');
  document.getElementById('sidebar-backdrop')?.classList.remove('open');
}

/** 전역 이벤트 바인딩 */
function bindGlobalEvents() {
  // 탭 전환
  document.querySelectorAll('.nav-item[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextTab = btn.getAttribute('data-tab');
      if (!TABS.some((t) => t.id === nextTab)) return;
      store.update((draft) => {
        draft.settings.activeTab = nextTab;
      });
      closeMobileSidebar();
    });
  });

  // 사이드바 슬림 접기 토글
  document.getElementById('sidebar-collapse-btn')?.addEventListener('click', () => {
    const cur = Boolean(store.getState()?.settings?.sidebarCollapsed);
    store.update((draft) => {
      draft.settings.sidebarCollapsed = !cur;
    });
  });

  // 빠른 통합 검색(Ctrl+K) 트리거
  document.getElementById('sidebar-quick-search-btn')?.addEventListener('click', () => {
    openCommandPalette();
  });

  // 테마 토글
  document.getElementById('theme-toggle-btn')?.addEventListener('click', () => {
    const cur = store.getState()?.settings?.theme || 'light';
    const next = cur === 'dark' ? 'light' : 'dark';
    store.update((draft) => {
      draft.settings.theme = next;
    });
    showToast(next === 'dark' ? '다크 테마로 전환했습니다.' : '라이트 테마로 전환했습니다.');
  });

  // 사이드바 JSON 백업
  document.getElementById('sidebar-export-btn')?.addEventListener('click', () => {
    store.exportToJsonFile();
    showToast('전체 데이터를 JSON 파일로 백업했습니다.', 'success');
  });

  // 사이드바 JSON 복원 트리거
  const fileInput = document.getElementById('json-import-input');
  document.getElementById('sidebar-import-btn')?.addEventListener('click', () => {
    fileInput?.click();
  });

  // JSON 파일 선택 및 복원 처리
  fileInput?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // 동일 파일 재선택 허용
    if (!file) return;

    try {
      const text = await file.text();
      const confirmed = window.confirm(
        `[${file.name}] 파일로 현재 데이터를 복원할까요?\n기존 브라우저 데이터는 덮어쓰기 됩니다.`
      );
      if (!confirmed) return;

      const result = store.importFromJsonText(text);
      if (!result.ok) {
        showToast(`복원 실패: ${result.error}`, 'error', 4000);
        return;
      }
      showToast(
        `복원 완료! (경험 ${result.summary.experiences}건, 공고 ${result.summary.pipeline}건)`,
        'success',
        3200
      );
    } catch (err) {
      showToast(`파일 읽기 오류: ${err.message}`, 'error', 3500);
    }
  });

  // 전역 원클릭 복사 이벤트 위임 ([data-copy])
  document.addEventListener('click', async (e) => {
    const target = e.target.closest('[data-copy]');
    if (!target) return;
    const text = target.getAttribute('data-copy');
    if (!text) return;

    const ok = await copyToClipboard(text);
    if (ok) {
      // 클릭한 칩에 즉각 시각적 복사 피드백 (1.2초)
      target.classList.add('copied');
      if (target._copyTimer) window.clearTimeout(target._copyTimer);
      target._copyTimer = window.setTimeout(() => {
        target.classList.remove('copied');
      }, 1200);

      const preview = text.length > 34 ? `${text.slice(0, 34)}…` : text;
      showToast(`복사됨: ${preview}`, 'success', 1800);
    } else {
      showToast('클립보드 복사에 실패했습니다.', 'error');
    }
  });

  // 모바일 사이드바 백드롭 클릭 시 닫기
  document.getElementById('sidebar-backdrop')?.addEventListener('click', closeMobileSidebar);

  // silent 저장 시 사이드바 저장 시각만 경량 갱신
  window.addEventListener('careerhub:saved', (e) => {
    const saveLabel = document.getElementById('sidebar-save-time');
    if (saveLabel && e.detail) {
      saveLabel.textContent = `자동 저장됨 · ${formatDateTime(e.detail).slice(11)}`;
    }
  });

  // 로컬 파일 자동 백업 완료 시 대시보드 표시 시각 경량 갱신
  window.addEventListener('careerhub:autobackup', (e) => {
    const backupEl = document.getElementById('overview-autobackup-time');
    if (backupEl && e.detail) {
      backupEl.textContent = formatDateTime(e.detail);
    }
  });

  // 공고 인박스 수집/숨김 갱신 시 사이드바 배지 동기화
  window.addEventListener('careerhub:inbox-updated', () => {
    const state = store.getState();
    if (state) renderSidebarState(state);
  });

  // 전역 키보드 단축키 (Ctrl+K 빠른 검색 / Escape 모달·드로어 닫기)
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && String(e.key).toLowerCase() === 'k') {
      e.preventDefault();
      openCommandPalette();
      return;
    }
    if (e.key !== 'Escape') return;
    const modalRoot = document.getElementById('modal-root');
    if (modalRoot && !modalRoot.classList.contains('hidden')) {
      cleanupInterviewTimer();
      modalRoot.onclick = null;
      modalRoot.classList.add('hidden');
      modalRoot.innerHTML = '';
      return;
    }
    const drawerRoot = document.getElementById('inbox-drawer-root');
    if (drawerRoot && !drawerRoot.classList.contains('hidden')) {
      closeActiveInboxDrawer();
    }
  });
}

/** Ctrl+K 통합 빠른 검색 커맨드 팔레트 */
function openCommandPalette() {
  const modalRoot = document.getElementById('modal-root');
  const state = store.getState();
  if (!modalRoot || !state) return;

  const items = [];
  // 1) 탭 이동
  for (const tab of TABS) {
    items.push({
      type: '탭',
      title: `${tab.label} 탭으로 이동`,
      sub: '워크스페이스 화면 전환',
      keywords: `${tab.label} ${tab.id}`,
      action: () => {
        store.update((draft) => {
          draft.settings.activeTab = tab.id;
        });
      },
    });
  }

  // 2) 지원 파이프라인 공고 & 자소서 문항
  for (const job of state.pipeline || []) {
    items.push({
      type: '자소서',
      title: `${job.companyName} · ${job.positionTitle}`,
      sub: `마감 ${job.deadline || '미정'} · 문항 ${(job.essays || []).length}개 (클릭 시 에디터 열기)`,
      keywords: `${job.companyName} ${job.positionTitle} ${(job.tracks || []).join(' ')} ${(job.keywords || []).join(' ')}`,
      action: () => openEssayInEditor(job.id),
    });
  }

  // 3) STAR 경험 아카이브
  for (const exp of state.experiences || []) {
    items.push({
      type: 'STAR',
      title: exp.title,
      sub: `${exp.period || '기간 미정'} · ${(exp.tags || []).slice(0, 4).map((t) => `#${t}`).join(' ')}`,
      keywords: `${exp.title} ${exp.summaryHint || ''} ${(exp.tags || []).join(' ')} ${(exp.tracks || []).join(' ')}`,
      action: () => {
        store.update((draft) => {
          draft.settings.activeTab = 'star';
        });
      },
    });
  }

  modalRoot.classList.remove('hidden');
  modalRoot.innerHTML = `
    <div class="modal cmd-palette" role="dialog" aria-modal="true" aria-label="통합 빠른 검색">
      <div class="cmd-palette-search">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="color:var(--text-muted); flex-shrink:0;">
          <circle cx="11" cy="11" r="8"></circle>
          <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
        </svg>
        <input
          type="text"
          id="cmd-palette-input"
          class="cmd-palette-input"
          placeholder="기업명, STAR 경험, 탭 이름 검색... (↑↓ 이동 · Enter 실행 · ESC 닫기)"
          autocomplete="off"
        />
        <kbd class="kbd-hint">ESC</kbd>
      </div>
      <div class="cmd-palette-list" id="cmd-palette-list"></div>
    </div>
  `;

  const closeModal = () => {
    modalRoot.onclick = null;
    modalRoot.classList.add('hidden');
    modalRoot.innerHTML = '';
  };

  modalRoot.onclick = (e) => {
    if (e.target === modalRoot) closeModal();
  };

  const inputEl = modalRoot.querySelector('#cmd-palette-input');
  const listEl = modalRoot.querySelector('#cmd-palette-list');
  let activeIdx = 0;
  let currentFiltered = items;

  const renderResults = () => {
    const q = (inputEl.value || '').trim().toLowerCase();
    currentFiltered = q
      ? items.filter((it) => `${it.title} ${it.sub} ${it.keywords}`.toLowerCase().includes(q))
      : items.slice(0, 12);

    if (activeIdx >= currentFiltered.length) activeIdx = 0;

    if (currentFiltered.length === 0) {
      listEl.innerHTML = `<div class="cmd-palette-empty">검색 결과가 없습니다.</div>`;
      return;
    }

    listEl.innerHTML = currentFiltered
      .slice(0, 14)
      .map(
        (it, idx) => `
          <button
            type="button"
            class="cmd-palette-item ${idx === activeIdx ? 'active' : ''}"
            data-cmd-idx="${idx}"
          >
            <span class="cmd-palette-badge">${escapeHtml(it.type)}</span>
            <span class="cmd-palette-text">
              <strong>${escapeHtml(it.title)}</strong>
              <small>${escapeHtml(it.sub)}</small>
            </span>
          </button>
        `
      )
      .join('');

    listEl.querySelectorAll('[data-cmd-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-cmd-idx'));
        const picked = currentFiltered[idx];
        closeModal();
        if (picked) picked.action();
      });
    });
  };

  inputEl.addEventListener('input', () => {
    activeIdx = 0;
    renderResults();
  });

  inputEl.addEventListener('keydown', (e) => {
    const maxLen = Math.min(currentFiltered.length, 14);
    if (maxLen === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      activeIdx = (activeIdx + 1) % maxLen;
      renderResults();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      activeIdx = (activeIdx - 1 + maxLen) % maxLen;
      renderResults();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const picked = currentFiltered[activeIdx];
      closeModal();
      if (picked) picked.action();
    }
  });

  renderResults();
  window.setTimeout(() => inputEl.focus(), 10);
}

/** 앱 부트스트랩 */
async function bootstrap() {
  bindGlobalEvents();

  try {
    const initialState = await store.init();
    store.subscribe(renderApp);
    renderApp(initialState);
    // 초기 사이드바 인박스 배지용 경량 로드
    fetchCollectedJobsFromServer().then(() => {
      const latest = store.getState();
      if (latest) {
        renderSidebarState(latest);
        if (latest.settings?.activeTab === 'inbox') {
          renderWorkspace(latest);
        }
      }
    });
    if (store.lastSyncNotice) {
      showToast(store.lastSyncNotice, 'success', 4000);
    }
  } catch (err) {
    console.error('[CareerHub] 초기화 실패:', err);
    const workspace = document.getElementById('workspace');
    if (workspace) {
      workspace.innerHTML = `
        <div class="milestone-placeholder">
          <span class="milestone-tag" style="background:var(--danger-soft); color:var(--danger-text); border-color:var(--danger-border);">초기화 오류</span>
          <h2>시드 데이터를 불러오지 못했습니다</h2>
          <p>
            브라우저 보안 정책(CORS) 때문에 <code>file://</code> 경로에서 직접 열면 <code>data/seed.json</code>을 읽지 못할 수 있습니다.<br/>
            프로젝트 루트에서 로컬 정적 서버(<code>python -m http.server 5500</code> 등)로 접속해 주세요.<br/>
            <span class="text-muted">오류 상세: ${escapeHtml(err.message)}</span>
          </p>
        </div>
      `;
    }
  }
}

bootstrap();
