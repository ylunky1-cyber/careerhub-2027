/**
 * CareerHub 2027 - 업그레이드 1 & 6
 * 월간 채용 캘린더(.ics 일정 내보내기) + 지원 현황 분석 & 전환율 리포트
 */

import { countChars, escapeHtml, getTodayString, showToast } from '../utils.js';
import { openEssayInEditor } from './essayEditor.js';

const calUi = {
  year: new Date().getFullYear(),
  month: new Date().getMonth(), // 0-indexed
  initialized: false,
};

const STAGE_META = [
  { id: 'interested', label: '관심 공고', color: '#6366f1' },
  { id: 'writing', label: '서류 작성 중', color: '#2563eb' },
  { id: 'submitted', label: '서류 제출 완료', color: '#059669' },
  { id: 'interview', label: '면접/전형 중', color: '#d97706' },
  { id: 'result', label: '최종 결과', color: '#64748b' },
];

/** RFC 5545 ICS 텍스트 이스케이프 */
function escapeIcsText(str = '') {
  return String(str || '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

/** 날짜 문자열(YYYY-MM-DD)에서 다음 날(YYYYMMDD) 계산 (종일 이벤트 DTEND용) */
function nextDateCompact(isoDate) {
  const parts = String(isoDate).split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return '';
  const dt = new Date(parts[0], parts[1] - 1, parts[2] + 1);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

/** 칸반의 서류 마감일 + 필기/면접 일시를 표준 .ics 파일로 내보내기 */
export function exportScheduleToIcs(pipeline = []) {
  const events = [];
  const dtStamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');

  for (const job of pipeline || []) {
    // 1) 서류 마감일 (종일 이벤트)
    if (job.deadline && /^\d{4}-\d{2}-\d{2}$/.test(job.deadline)) {
      const startCompact = job.deadline.replace(/-/g, '');
      const endCompact = nextDateCompact(job.deadline);
      const summary = `[서류마감] ${job.companyName} · ${job.positionTitle}`;
      const desc = [
        `기업: ${job.companyName}`,
        `직무: ${job.positionTitle}`,
        job.region ? `지역: ${job.region}` : '',
        job.jobUrl ? `공고 URL: ${job.jobUrl}` : '',
        job.memo ? `메모: ${job.memo}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      events.push(
        [
          'BEGIN:VEVENT',
          `UID:careerhub-deadline-${job.id}@local`,
          `DTSTAMP:${dtStamp}`,
          `DTSTART;VALUE=DATE:${startCompact}`,
          `DTEND;VALUE=DATE:${endCompact}`,
          `SUMMARY:${escapeIcsText(summary)}`,
          `DESCRIPTION:${escapeIcsText(desc)}`,
          'BEGIN:VALARM',
          'TRIGGER:-P1D',
          'ACTION:DISPLAY',
          `DESCRIPTION:${escapeIcsText(`${job.companyName} 서류 마감 1일 전입니다.`)}`,
          'END:VALARM',
          'END:VEVENT',
        ].join('\r\n')
      );
    }

    // 2) 필기/면접 일시 (1시간 이벤트)
    if (job.interviewDate && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(job.interviewDate)) {
      const [datePart, timePart] = job.interviewDate.split('T');
      const [hh, mm] = timePart.slice(0, 5).split(':').map(Number);
      const [y, m, d] = datePart.split('-').map(Number);
      const startDt = new Date(y, m - 1, d, hh, mm, 0);
      const endDt = new Date(startDt.getTime() + 60 * 60 * 1000);
      const fmtLocal = (dt) =>
        `${dt.getFullYear()}${String(dt.getMonth() + 1).padStart(2, '0')}${String(dt.getDate()).padStart(2, '0')}T${String(dt.getHours()).padStart(2, '0')}${String(dt.getMinutes()).padStart(2, '0')}00`;

      const summary = `[필기/면접] ${job.companyName} · ${job.positionTitle}`;
      const desc = [
        `기업: ${job.companyName}`,
        `직무: ${job.positionTitle}`,
        job.interviewNotes ? `면접 메모: ${job.interviewNotes}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      events.push(
        [
          'BEGIN:VEVENT',
          `UID:careerhub-interview-${job.id}@local`,
          `DTSTAMP:${dtStamp}`,
          `DTSTART:${fmtLocal(startDt)}`,
          `DTEND:${fmtLocal(endDt)}`,
          `SUMMARY:${escapeIcsText(summary)}`,
          `DESCRIPTION:${escapeIcsText(desc)}`,
          'BEGIN:VALARM',
          'TRIGGER:-PT2H',
          'ACTION:DISPLAY',
          `DESCRIPTION:${escapeIcsText(`${job.companyName} 필기/면접 2시간 전입니다.`)}`,
          'END:VALARM',
          'END:VEVENT',
        ].join('\r\n')
      );
    }
  }

  if (events.length === 0) {
    showToast('내보낼 마감일 또는 필기/면접 일정이 없습니다. 칸반에서 일정을 먼저 입력해 주세요.', 'warning', 3500);
    return;
  }

  const icsContent = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//CareerHub 2027//Local Job Schedule//KO',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    ...events,
    'END:VCALENDAR',
    '',
  ].join('\r\n');

  const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `careerhub-2027-schedule-${getTodayString()}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast(`총 ${events.length}건의 마감·전형 일정을 .ics 파일로 내보냈습니다!`, 'success', 3200);
}

/** 월간 채용 캘린더 카드 렌더링 */
export function renderCalendarCard(targetEl, state) {
  if (!targetEl) return;
  const pipeline = Array.isArray(state.pipeline) ? state.pipeline : [];

  // 최초 진입 시 현재 월 기준으로 초기화
  if (!calUi.initialized) {
    const now = new Date();
    calUi.year = now.getFullYear();
    calUi.month = now.getMonth();
    calUi.initialized = true;
  }

  // 날짜별 일정 맵 구성 (YYYY-MM-DD -> [{ type, job, time }])
  const eventsByDate = new Map();
  const pushEvent = (dateKey, ev) => {
    if (!dateKey || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return;
    if (!eventsByDate.has(dateKey)) eventsByDate.set(dateKey, []);
    eventsByDate.get(dateKey).push(ev);
  };

  for (const job of pipeline) {
    if (job.deadline) {
      pushEvent(String(job.deadline).slice(0, 10), {
        type: 'deadline',
        job,
        label: `마감 · ${job.companyName}`,
      });
    }
    if (job.interviewDate) {
      const dateKey = String(job.interviewDate).slice(0, 10);
      const timePart = String(job.interviewDate).includes('T')
        ? String(job.interviewDate).split('T')[1].slice(0, 5)
        : '';
      pushEvent(dateKey, {
        type: 'interview',
        job,
        label: `${timePart ? `${timePart} ` : ''}전형 · ${job.companyName}`,
      });
    }
  }

  const year = calUi.year;
  const month = calUi.month; // 0~11
  const firstDayOfWeek = new Date(year, month, 1).getDay(); // 0=일
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const todayStr = getTodayString();

  const monthPrefix = `${year}-${String(month + 1).padStart(2, '0')}`;
  let monthEventCount = 0;
  for (const [k, arr] of eventsByDate.entries()) {
    if (k.startsWith(monthPrefix)) monthEventCount += arr.length;
  }

  const cells = [];
  for (let i = 0; i < firstDayOfWeek; i++) {
    cells.push(`<div class="cal-cell cal-cell--empty"></div>`);
  }
  for (let day = 1; day <= daysInMonth; day++) {
    const dateKey = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const dayEvents = eventsByDate.get(dateKey) || [];
    const isToday = dateKey === todayStr;
    const dow = (firstDayOfWeek + day - 1) % 7;

    cells.push(`
      <div class="cal-cell ${isToday ? 'is-today' : ''} ${dayEvents.length > 0 ? 'has-events' : ''}">
        <div class="cal-day-num ${dow === 0 ? 'is-sun' : dow === 6 ? 'is-sat' : ''}">
          <span>${day}</span>
          ${isToday ? `<span class="cal-today-dot">오늘</span>` : ''}
        </div>
        <div class="cal-events">
          ${dayEvents
            .slice(0, 3)
            .map(
              (ev) => `
                <button
                  type="button"
                  class="cal-event-chip cal-event-chip--${ev.type}"
                  data-cal-open-job="${escapeHtml(ev.job.id)}"
                  title="${escapeHtml(`${ev.label} (${ev.job.positionTitle}) — 클릭 시 자소서 에디터 열기`)}"
                >
                  ${escapeHtml(ev.label)}
                </button>
              `
            )
            .join('')}
          ${
            dayEvents.length > 3
              ? `<span class="cal-more-txt">+${dayEvents.length - 3}건</span>`
              : ''
          }
        </div>
      </div>
    `);
  }

  targetEl.innerHTML = `
    <div class="card-header" style="gap:10px;">
      <div style="min-width:0;">
        <h2 class="card-title">📅 월간 채용 캘린더</h2>
        <p class="card-subtitle">서류 마감(파랑)과 필기·면접(주황)을 한눈에 보고 클릭해 이동하세요.</p>
      </div>
      <div style="display:flex; gap:4px; align-items:center; flex-wrap:nowrap; flex-shrink:0;">
        <button type="button" class="btn btn-sm" id="cal-prev-month" style="padding:4px 7px;" aria-label="이전 달">◀</button>
        <strong class="mono" style="font-size:12.5px; min-width:64px; text-align:center;">${year}.${String(month + 1).padStart(2, '0')}</strong>
        <button type="button" class="btn btn-sm" id="cal-next-month" style="padding:4px 7px;" aria-label="다음 달">▶</button>
        <button type="button" class="btn btn-sm btn-ghost" id="cal-today-btn" style="padding:4px 7px;">오늘</button>
        <button type="button" class="btn btn-sm btn-soft-accent" id="cal-export-ics-btn" style="padding:4px 8px; white-space:nowrap;" title="구글·아이폰·아웃룩 캘린더용 .ics 파일 다운로드">
          ⬇ .ics
        </button>
      </div>
    </div>
    <div class="card-body">
      <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:8px; font-size:11.5px; color:var(--text-muted); flex-wrap:wrap; gap:6px;">
        <div style="display:flex; gap:10px; align-items:center;">
          <span><span class="cal-legend-dot cal-legend-dot--deadline"></span> 서류 마감</span>
          <span><span class="cal-legend-dot cal-legend-dot--interview"></span> 필기/면접</span>
        </div>
        <span>이번 달 등록 일정 <strong class="mono" style="color:var(--text-primary);">${monthEventCount}</strong>건</span>
      </div>
      <div class="cal-weekdays">
        <span class="is-sun">일</span><span>월</span><span>화</span><span>수</span><span>목</span><span>금</span><span class="is-sat">토</span>
      </div>
      <div class="cal-grid">
        ${cells.join('')}
      </div>
    </div>
  `;

  targetEl.querySelector('#cal-prev-month')?.addEventListener('click', () => {
    calUi.month -= 1;
    if (calUi.month < 0) {
      calUi.month = 11;
      calUi.year -= 1;
    }
    renderCalendarCard(targetEl, state);
  });

  targetEl.querySelector('#cal-next-month')?.addEventListener('click', () => {
    calUi.month += 1;
    if (calUi.month > 11) {
      calUi.month = 0;
      calUi.year += 1;
    }
    renderCalendarCard(targetEl, state);
  });

  targetEl.querySelector('#cal-today-btn')?.addEventListener('click', () => {
    const now = new Date();
    calUi.year = now.getFullYear();
    calUi.month = now.getMonth();
    renderCalendarCard(targetEl, state);
  });

  targetEl.querySelector('#cal-export-ics-btn')?.addEventListener('click', () => {
    exportScheduleToIcs(pipeline);
  });

  targetEl.querySelectorAll('[data-cal-open-job]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const jobId = btn.getAttribute('data-cal-open-job');
      if (jobId) openEssayInEditor(jobId);
    });
  });
}

/** 지원 현황 분석 & 전환율 리포트 카드 렌더링 */
export function renderPipelineStatsCard(targetEl, state) {
  if (!targetEl) return;
  const pipeline = Array.isArray(state.pipeline) ? state.pipeline : [];
  const totalJobs = pipeline.length;

  // 단계별 건수
  const stageCounts = STAGE_META.map((st) => ({
    ...st,
    count: pipeline.filter((j) => j.status === st.id).length,
  }));
  const maxStage = Math.max(1, ...stageCounts.map((s) => s.count));

  const submittedOrBeyond = pipeline.filter((j) =>
    ['submitted', 'interview', 'result'].includes(j.status)
  ).length;
  const interviewOrBeyond = pipeline.filter((j) => ['interview', 'result'].includes(j.status)).length;
  const submitRate = totalJobs > 0 ? Math.round((submittedOrBeyond / totalJobs) * 100) : 0;
  const interviewRate = submittedOrBeyond > 0 ? Math.round((interviewOrBeyond / submittedOrBeyond) * 100) : 0;

  // 자소서 평균 작성 완성도
  let totalEssays = 0;
  let totalCompletionRatio = 0;
  for (const job of pipeline) {
    for (const es of job.essays || []) {
      totalEssays += 1;
      const limit = Math.max(50, Number(es.charLimit) || 500);
      const cnt = countChars(es.content || '').withSpaces;
      totalCompletionRatio += Math.min(1, cnt / limit);
    }
  }
  const avgEssayPct = totalEssays > 0 ? Math.round((totalCompletionRatio / totalEssays) * 100) : 0;

  // 직무 트랙별 분포
  const trackMap = new Map();
  for (const tr of state.profile?.targetTracks || []) {
    trackMap.set(tr, 0);
  }
  for (const job of pipeline) {
    for (const tr of job.tracks || []) {
      trackMap.set(tr, (trackMap.get(tr) || 0) + 1);
    }
  }
  const trackEntries = Array.from(trackMap.entries()).sort((a, b) => b[1] - a[1]);
  const maxTrack = Math.max(1, ...trackEntries.map(([, c]) => c));

  // 제출 서류 준비 현황
  let totalDocs = 0;
  let doneDocs = 0;
  for (const job of pipeline) {
    for (const d of job.documents || []) {
      totalDocs += 1;
      if (d.done) doneDocs += 1;
    }
  }

  targetEl.innerHTML = `
    <div class="card-header">
      <div>
        <h2 class="card-title">📊 지원 현황 분석 & 전환율 리포트</h2>
        <p class="card-subtitle">파이프라인 단계별 분포, 트랙별 집중도, 자소서 평균 완성도를 실시간 집계합니다.</p>
      </div>
    </div>
    <div class="card-body">
      <!-- 핵심 전환 지표 3종 -->
      <div class="stats-mini-grid">
        <div class="stats-mini-box">
          <span class="stats-mini-label">서류 제출률</span>
          <strong class="stats-mini-val mono">${submitRate}%</strong>
          <span class="stats-mini-sub">${submittedOrBeyond}/${totalJobs}건 제출</span>
        </div>
        <div class="stats-mini-box">
          <span class="stats-mini-label">면접 전환율</span>
          <strong class="stats-mini-val mono" style="color:var(--warning);">${interviewRate}%</strong>
          <span class="stats-mini-sub">제출 중 ${interviewOrBeyond}건</span>
        </div>
        <div class="stats-mini-box">
          <span class="stats-mini-label">자소서 평균 완성도</span>
          <strong class="stats-mini-val mono" style="color:var(--accent);">${avgEssayPct}%</strong>
          <span class="stats-mini-sub">총 ${totalEssays}문항${totalDocs > 0 ? ` · 서류 ${doneDocs}/${totalDocs}` : ''}</span>
        </div>
      </div>

      <!-- 단계별 퍼널 바 -->
      <div style="margin-top:16px;">
        <div class="form-label" style="margin-bottom:8px;">전형 단계별 현황</div>
        <div class="stats-bar-list">
          ${stageCounts
            .map((st) => {
              const widthPct = totalJobs > 0 ? Math.max(st.count > 0 ? 8 : 0, Math.round((st.count / maxStage) * 100)) : 0;
              return `
                <div class="stats-bar-row">
                  <span class="stats-bar-label">${escapeHtml(st.label)}</span>
                  <div class="stats-bar-track">
                    <div class="stats-bar-fill" style="width:${widthPct}%; background:${st.color};"></div>
                  </div>
                  <span class="stats-bar-num mono">${st.count}건</span>
                </div>
              `;
            })
            .join('')}
        </div>
      </div>

      <!-- 목표 트랙별 분포 -->
      <div style="margin-top:16px; padding-top:12px; border-top:1px dashed var(--border-subtle);">
        <div class="form-label" style="margin-bottom:8px;">목표 직무 트랙별 지원 분포</div>
        <div class="stats-bar-list">
          ${trackEntries
            .map(([track, cnt]) => {
              const widthPct = Math.max(cnt > 0 ? 8 : 0, Math.round((cnt / maxTrack) * 100));
              return `
                <div class="stats-bar-row">
                  <span class="stats-bar-label">${escapeHtml(track)}</span>
                  <div class="stats-bar-track">
                    <div class="stats-bar-fill" style="width:${widthPct}%; background:var(--accent);"></div>
                  </div>
                  <span class="stats-bar-num mono">${cnt}건</span>
                </div>
              `;
            })
            .join('')}
        </div>
      </div>
    </div>
  `;
}
