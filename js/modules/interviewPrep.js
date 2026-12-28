/**
 * CareerHub 2027 - 업그레이드 4
 * 면접 준비 모드 (STAR 경험 연계 예상 질문 자동 생성 + 30초/1분/90초 실전 연습 타이머)
 */

import { store } from '../store.js';
import { escapeHtml, generateId, showToast } from '../utils.js';

let interviewTimerInterval = null;

/** 면접 타이머 정리 (모달 닫기 / ESC 키 공용) */
export function cleanupInterviewTimer() {
  if (interviewTimerInterval) {
    window.clearInterval(interviewTimerInterval);
    interviewTimerInterval = null;
  }
}

/** 공고 정보 + 고정/추천 STAR 경험 기반으로 맞춤 면접 예상 질문 생성 */
function buildAutoInterviewQuestions(job, allExperiences) {
  const company = job.companyName || '지원 기업';
  const position = job.positionTitle || '지원 직무';
  const tracks = Array.isArray(job.tracks) ? job.tracks : [];
  const expById = new Map((allExperiences || []).map((e) => [e.id, e]));

  // 고정(Pinned) STAR 경험 우선, 없으면 직무 트랙 일치 경험 상위 2개 선택
  const pinnedExps = (job.pinnedExperienceIds || []).map((id) => expById.get(id)).filter(Boolean);
  const fallbackExps = (allExperiences || []).filter((e) =>
    tracks.length === 0 ? true : (e.tracks || []).some((tr) => tracks.includes(tr))
  );
  const keyExps = (pinnedExps.length > 0 ? pinnedExps : fallbackExps).slice(0, 2);

  const list = [
    {
      id: generateId('qa'),
      category: '1분 자기소개',
      question: `${company} ${position} 직무 지원자로서 본인의 핵심 강점과 관련 경험을 1분 내로 소개해 주세요.`,
      hint: keyExps[0]
        ? `추천 축: ${keyExps[0].title} + 자격증(ADsP·컴활 2급)`
        : '핵심 직무 강점 1가지 + 근거 경험 1가지 + 입사 후 기여 방향 구조(3단계)',
      answer: '',
    },
    {
      id: generateId('qa'),
      category: '지원동기',
      question: `여러 기관·기업 중 ${company}에 지원한 이유와, 입사 후 가장 먼저 기여하고 싶은 업무는 무엇인가요?`,
      hint: job.jdText
        ? `공고 JD 핵심 참고: ${String(job.jdText).replace(/\s+/g, ' ').slice(0, 90)}`
        : '기업/기관의 최근 방향성과 본인의 실무 준비도를 연결해 답변',
      answer: '',
    },
  ];

  // STAR 경험 기반 꼬리질문
  for (const exp of keyExps) {
    list.push({
      id: generateId('qa'),
      category: 'STAR 꼬리질문',
      question: `[${exp.title}] 활동에서 가장 어려웠던 상황은 무엇이었고, 본인이 주도적으로 해결한 방식과 결과는 어땠나요?`,
      hint: exp.summaryHint || '상황(S)→과제(T)→행동(A)→결과(R) 순서로 40~50초 내 핵심만 압축',
      answer: '',
    });
  }

  // 트랙별 직무 상황 질문
  if (tracks.includes('대학 교직원')) {
    list.push({
      id: generateId('qa'),
      category: '직무 상황',
      question: '학사 일정이 몰리는 시기에 학생 민원과 교수님·유관부서 요청이 동시에 들어온다면 어떤 기준으로 우선순위를 정해 처리하시겠습니까?',
      hint: '규정 준수 · 기한 우선순위 · 사전 안내 소통 원칙 강조',
      answer: '',
    });
  } else if (tracks.includes('마케팅') || tracks.includes('영업관리')) {
    list.push({
      id: generateId('qa'),
      category: '직무 상황',
      question: '담당하는 캠페인이나 거래처 실적이 목표보다 저조할 때, 데이터를 바탕으로 원인을 어떻게 진단하고 개선해 보시겠습니까?',
      hint: '엔젤샤워기 프로젝트 / ADsP 데이터 분석 역량 + 현장 고객 응대 경험 연결',
      answer: '',
    });
  } else {
    list.push({
      id: generateId('qa'),
      category: '직무 상황',
      question: '예산 결산이나 공문·보고서 작성 중 기한이 촉박한 상황에서 오류 위험을 발견했다면 어떻게 대응하시겠습니까?',
      hint: '대의원회 예산 감사·교학팀 문서 처리 경험 기반으로 정확성·보고 체계 강조',
      answer: '',
    });
  }

  list.push({
    id: generateId('qa'),
    category: '마지막 할 말',
    question: '마지막으로 면접관에게 꼭 전하고 싶은 강점이나 궁금한 점이 있다면 말씀해 주세요.',
    hint: '준비된 신입의 즉시 전력감(HWP/Excel·교학 행정 실무·자격증) 20초 요약 + 직무 관련 질문 1개',
    answer: '',
  });

  return list;
}

/** 면접 준비 워크스페이스 모달 열기 */
export function openInterviewPrepModal(jobId) {
  const modalRoot = document.getElementById('modal-root');
  const state = store.getState();
  if (!modalRoot || !state) return;

  const job = (state.pipeline || []).find((j) => j.id === jobId);
  if (!job) return;

  cleanupInterviewTimer();

  // 기존 면접 Q&A가 없으면 자동 생성해 저장
  if (!Array.isArray(job.interviewQa) || job.interviewQa.length === 0) {
    const generated = buildAutoInterviewQuestions(job, state.experiences || []);
    store.update(
      (draft) => {
        const target = draft.pipeline.find((j) => j.id === jobId);
        if (target) target.interviewQa = generated;
      },
      { silent: true }
    );
  }

  let timerTargetSec = 60;
  let timerRemainSec = 60;
  let timerRunning = false;

  const formatClock = (sec) => {
    const neg = sec < 0;
    const abs = Math.abs(sec);
    const m = String(Math.floor(abs / 60)).padStart(2, '0');
    const s = String(abs % 60).padStart(2, '0');
    return `${neg ? '-' : ''}${m}:${s}`;
  };

  const renderModal = () => {
    const latestState = store.getState();
    const latestJob = (latestState.pipeline || []).find((j) => j.id === jobId);
    if (!latestJob) return;
    const qaList = Array.isArray(latestJob.interviewQa) ? latestJob.interviewQa : [];

    modalRoot.classList.remove('hidden');
    modalRoot.innerHTML = `
      <div class="modal" style="max-width:780px;" role="dialog" aria-modal="true" aria-labelledby="interview-modal-title">
        <div class="modal-header">
          <div>
            <h3 class="modal-title" id="interview-modal-title">🎤 면접 준비 모드 · ${escapeHtml(latestJob.companyName)}</h3>
            <div class="card-subtitle">
              ${escapeHtml(latestJob.positionTitle)}${latestJob.interviewDate ? ` · 📅 ${escapeHtml(latestJob.interviewDate.replace('T', ' '))}` : ''}
            </div>
          </div>
          <button type="button" class="btn btn-sm btn-ghost" id="close-interview-modal">✕</button>
        </div>

        <div class="modal-body">
          <!-- 실전 스피치 타이머 -->
          <div class="interview-timer-bar">
            <div>
              <div class="form-label" style="margin-bottom:2px;">⏱ 실전 답변 연습 타이머</div>
              <div
                class="interview-timer-clock ${timerRemainSec < 0 ? 'is-over' : timerRemainSec <= 10 ? 'is-warn' : ''}"
                id="interview-timer-display"
              >
                ${formatClock(timerRemainSec)}
              </div>
            </div>

            <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
              <div class="segmented-tabs" aria-label="목표 시간 선택">
                <button type="button" class="segmented-tab ${timerTargetSec === 30 ? 'active' : ''}" data-timer-preset="30">30초</button>
                <button type="button" class="segmented-tab ${timerTargetSec === 60 ? 'active' : ''}" data-timer-preset="60">1분</button>
                <button type="button" class="segmented-tab ${timerTargetSec === 90 ? 'active' : ''}" data-timer-preset="90">90초</button>
              </div>
              <button type="button" class="btn btn-sm btn-primary" id="interview-timer-toggle">
                ${timerRunning ? '⏸ 일시정지' : '▶ 시작'}
              </button>
              <button type="button" class="btn btn-sm" id="interview-timer-reset">↺ 리셋</button>
            </div>
          </div>

          <!-- 예상 질문 목록 헤더 -->
          <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; margin-bottom:10px;">
            <strong style="font-size:13.5px;">예상 질문 & 답변 키워드 카드 (${qaList.length}문항)</strong>
            <div style="display:flex; gap:6px; flex-wrap:wrap;">
              <button type="button" class="btn btn-sm btn-ghost" id="interview-regenerate-btn" title="STAR 경험·직무 기준으로 기본 예상 질문을 다시 생성합니다.">
                ↻ 기본 질문 재생성
              </button>
            </div>
          </div>

          <div class="interview-qa-list" id="interview-qa-list">
            ${qaList
              .map(
                (qa, idx) => `
                  <div class="interview-qa-card" data-qa-id="${escapeHtml(qa.id)}">
                    <div style="display:flex; align-items:flex-start; justify-content:space-between; gap:8px;">
                      <div style="min-width:0; flex:1;">
                        <span class="mini-badge mini-badge--track" style="margin-bottom:4px;">Q${idx + 1} · ${escapeHtml(qa.category || '예상 질문')}</span>
                        <div class="interview-qa-q">${escapeHtml(qa.question)}</div>
                      </div>
                      <button type="button" class="btn btn-sm btn-ghost" data-del-qa="${escapeHtml(qa.id)}" title="질문 삭제">✕</button>
                    </div>
                    ${
                      qa.hint
                        ? `<div style="font-size:11.5px; color:var(--accent-text);">💡 ${escapeHtml(qa.hint)}</div>`
                        : ''
                    }
                    <textarea
                      class="textarea"
                      rows="2"
                      data-qa-answer="${escapeHtml(qa.id)}"
                      placeholder="답변 핵심 키워드나 3단계 구성(결론→경험→기여)을 메모하세요. (자동 저장)"
                      style="font-size:12.5px; line-height:1.5;"
                    >${escapeHtml(qa.answer || '')}</textarea>
                  </div>
                `
              )
              .join('')}
          </div>

          <!-- 직접 예상 질문 추가 -->
          <form id="interview-add-qa-form" style="display:flex; gap:6px; margin-top:12px;">
            <input
              type="text"
              class="input"
              id="interview-new-q-input"
              placeholder="직접 예상 질문 추가 (예: 본인의 단점과 극복 노력은?)"
            />
            <button type="submit" class="btn btn-sm btn-primary" style="flex-shrink:0;">+ 질문 추가</button>
          </form>
        </div>

        <div class="modal-footer">
          <span class="text-muted" style="font-size:12px; margin-right:auto;">모든 답변 메모는 자동으로 로컬 저장됩니다.</span>
          <button type="button" class="btn btn-primary" id="done-interview-modal">닫기</button>
        </div>
      </div>
    `;

    const closeModal = () => {
      cleanupInterviewTimer();
      modalRoot.onclick = null;
      modalRoot.classList.add('hidden');
      modalRoot.innerHTML = '';
    };

    const syncClockDom = () => {
      const clockEl = modalRoot.querySelector('#interview-timer-display');
      const toggleBtn = modalRoot.querySelector('#interview-timer-toggle');
      if (clockEl) {
        clockEl.textContent = formatClock(timerRemainSec);
        clockEl.classList.toggle('is-over', timerRemainSec < 0);
        clockEl.classList.toggle('is-warn', timerRemainSec >= 0 && timerRemainSec <= 10);
      }
      if (toggleBtn) {
        toggleBtn.textContent = timerRunning ? '⏸ 일시정지' : '▶ 시작';
      }
    };

    modalRoot.querySelector('#close-interview-modal')?.addEventListener('click', closeModal);
    modalRoot.querySelector('#done-interview-modal')?.addEventListener('click', closeModal);
    modalRoot.onclick = (e) => {
      if (e.target === modalRoot) closeModal();
    };

    // 타이머 프리셋 (30초 / 1분 / 90초)
    modalRoot.querySelectorAll('[data-timer-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        cleanupInterviewTimer();
        timerRunning = false;
        timerTargetSec = Number(btn.getAttribute('data-timer-preset')) || 60;
        timerRemainSec = timerTargetSec;
        modalRoot.querySelectorAll('[data-timer-preset]').forEach((b) => {
          b.classList.toggle('active', Number(b.getAttribute('data-timer-preset')) === timerTargetSec);
        });
        syncClockDom();
      });
    });

    // 타이머 시작/일시정지
    modalRoot.querySelector('#interview-timer-toggle')?.addEventListener('click', () => {
      if (timerRunning) {
        cleanupInterviewTimer();
        timerRunning = false;
        syncClockDom();
      } else {
        timerRunning = true;
        syncClockDom();
        interviewTimerInterval = window.setInterval(() => {
          timerRemainSec -= 1;
          syncClockDom();
        }, 1000);
      }
    });

    // 타이머 리셋
    modalRoot.querySelector('#interview-timer-reset')?.addEventListener('click', () => {
      cleanupInterviewTimer();
      timerRunning = false;
      timerRemainSec = timerTargetSec;
      syncClockDom();
    });

    // 답변 입력 자동 저장 (silent: true로 포커스 유지)
    modalRoot.querySelectorAll('[data-qa-answer]').forEach((ta) => {
      ta.addEventListener('input', (e) => {
        const qaId = ta.getAttribute('data-qa-answer');
        const val = e.target.value;
        store.update(
          (draft) => {
            const target = draft.pipeline.find((j) => j.id === jobId);
            const qa = target?.interviewQa?.find((q) => q.id === qaId);
            if (qa) qa.answer = val;
          },
          { silent: true }
        );
      });
    });

    // 질문 삭제
    modalRoot.querySelectorAll('[data-del-qa]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const qaId = btn.getAttribute('data-del-qa');
        store.update(
          (draft) => {
            const target = draft.pipeline.find((j) => j.id === jobId);
            if (target) {
              target.interviewQa = (target.interviewQa || []).filter((q) => q.id !== qaId);
            }
          },
          { silent: true }
        );
        renderModal();
      });
    });

    // 새 예상 질문 추가
    modalRoot.querySelector('#interview-add-qa-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const inp = modalRoot.querySelector('#interview-new-q-input');
      const qText = inp.value.trim();
      if (!qText) return;
      store.update(
        (draft) => {
          const target = draft.pipeline.find((j) => j.id === jobId);
          if (!target) return;
          target.interviewQa = [
            ...(target.interviewQa || []),
            { id: generateId('qa'), category: '사용자 질문', question: qText, hint: '', answer: '' },
          ];
        },
        { silent: true }
      );
      renderModal();
      showToast('예상 질문이 추가되었습니다.', 'success');
    });

    // 기본 예상 질문 재생성
    modalRoot.querySelector('#interview-regenerate-btn')?.addEventListener('click', () => {
      const ok = window.confirm('현재 질문 목록을 STAR 경험·공고 기준의 기본 예상 질문으로 다시 채울까요?');
      if (!ok) return;
      const fresh = buildAutoInterviewQuestions(latestJob, latestState.experiences || []);
      store.update(
        (draft) => {
          const target = draft.pipeline.find((j) => j.id === jobId);
          if (target) target.interviewQa = fresh;
        },
        { silent: true }
      );
      renderModal();
      showToast('맞춤 예상 질문이 재생성되었습니다.', 'success');
    });
  };

  renderModal();
}
