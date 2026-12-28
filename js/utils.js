/**
 * CareerHub 2027 - 공용 유틸리티 함수 모음
 */

/** HTML 특수문자 이스케이프 */
export function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** 클립보드 복사 (Clipboard API + 구형/비보안 컨텍스트 폴백) */
export async function copyToClipboard(text) {
  const value = String(text ?? '').trim();
  if (!value) return false;

  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // 폴백 경로로 진행
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = value;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

/** 우측 하단 토스트 알림 표시 */
export function showToast(message, type = 'default', duration = 2400) {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast${type !== 'default' ? ` toast--${type}` : ''}`;
  toast.setAttribute('role', 'status');
  toast.textContent = message;

  container.appendChild(toast);

  window.setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(6px)';
    toast.style.transition = 'opacity 160ms ease, transform 160ms ease';
    window.setTimeout(() => toast.remove(), 180);
  }, duration);
}

/** ISO 날짜 문자열을 읽기 좋은 한국어 시각으로 포맷 */
export function formatDateTime(isoString) {
  if (!isoString) return '-';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return isoString;
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** 오늘 날짜 YYYY-MM-DD */
export function getTodayString() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** 마감일 기준 D-Day 계산 */
export function calcDDay(deadlineStr) {
  if (!deadlineStr) return { days: null, label: '상시/미정', isExpired: false, isUrgent: false };
  const target = new Date(`${deadlineStr}T00:00:00`);
  if (Number.isNaN(target.getTime())) {
    return { days: null, label: '날짜 오류', isExpired: false, isUrgent: false };
  }
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.round((target - today) / (1000 * 60 * 60 * 24));

  if (diffDays === 0) return { days: 0, label: 'D-Day', isExpired: false, isUrgent: true };
  if (diffDays > 0) {
    return {
      days: diffDays,
      label: `D-${diffDays}`,
      isExpired: false,
      isUrgent: diffDays <= 7,
    };
  }
  return {
    days: diffDays,
    label: `마감(D+${Math.abs(diffDays)})`,
    isExpired: true,
    isUrgent: false,
  };
}

/** 프로필 전체 스펙을 지원서 입력용 요약 텍스트로 변환 */
export function buildFullSpecSummary(profile, settings) {
  const awardsText = (profile.awards || [])
    .map((a) => `${a.title}${a.note ? `(${a.note})` : ''}`)
    .join(', ');

  const certsText = (profile.certifications || [])
    .map((c) => c.displayText || `${c.name}${c.year ? `(${c.year})` : ''}`)
    .join(', ');

  const toolsText = (profile.tools || []).join(', ');
  const lang = profile.languageGoal || {};
  const langStatus =
    lang.status === 'acquired'
      ? `취득 완료${lang.acquiredLevel ? ` (${lang.acquiredLevel})` : ''}`
      : `준비 중 (목표 ${lang.targetLevel || 'IM2~IH'})`;

  const tracksText = (profile.targetTracks || []).join(', ');
  const excludeText = (settings?.excludeKeywords || []).join(', ');

  return [
    `[학력] ${profile.education?.displayText || ''}`,
    `[수상] ${awardsText || '-'}`,
    `[자격증] ${certsText || '-'}`,
    `[실무툴] ${toolsText || '-'}`,
    `[어학] ${lang.exam || 'TOEIC Speaking'} - ${langStatus}`,
    `[목표 직무] ${tracksText || '-'}`,
    excludeText ? `[제외 키워드] ${excludeText}` : null,
  ]
    .filter(Boolean)
    .join('\n');
}

/** 고유 ID 생성 */
export function generateId(prefix = 'id') {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/** 문자열 글자 수 계산 (공백 포함 / 공백 제외) */
export function countChars(text = '') {
  const str = String(text ?? '');
  const withSpaces = str.length;
  const withoutSpaces = str.replace(/\s/g, '').length;
  return { withSpaces, withoutSpaces };
}

