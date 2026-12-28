/**
 * CareerHub 2027 - 상태 저장소 (localStorage 자동 저장 + seed.json 로드 + JSON 백업/복원)
 */

import { getTodayString } from './utils.js';

export const STORAGE_KEY = 'careerhub_2027_state_v1';
const SEED_URL = './data/seed.json';

class Store {
  constructor() {
    this.state = null;
    this.listeners = new Set();
    this.lastSyncNotice = '';
    this.lastAutoBackupAt = null;
    this._backupTimer = null;
  }

  /** 초기 상태 로드 (localStorage 우선 -> 로컬 자동백업 복구 -> seed.json 순) */
  async init() {
    let saved = this._readFromStorage();
    let restoredFromDisk = false;

    // 브라우저 캐시 삭제 등으로 localStorage가 비었을 때 로컬 파일 자동 백업(autosave_backup.json)에서 자동 복구
    if (!saved || !this.validateState(saved).valid) {
      const diskBackup = await this._fetchAutoBackup();
      if (diskBackup && this.validateState(diskBackup).valid) {
        saved = diskBackup;
        restoredFromDisk = true;
      }
    }

    let seed = null;
    try {
      seed = await this._fetchSeed();
    } catch (err) {
      if (saved && this.validateState(saved).valid) {
        saved.inbox = {
          dismissedUrls: [],
          importedUrls: [],
          manualItems: [],
          bookmarkedUrls: [],
          savedPresets: null,
          ...(saved.inbox || {}),
        };
        this.state = saved;
        return this.state;
      }
      throw err;
    }

    if (saved && this.validateState(saved).valid) {
      const merged = this._mergeSeedRevisionIfNeeded(saved, seed);
      merged.inbox = {
        dismissedUrls: [],
        importedUrls: [],
        manualItems: [],
        bookmarkedUrls: [],
        savedPresets: null,
        ...(merged.inbox || {}),
      };
      this.state = merged;
      this._writeToStorage(this.state);
      if (restoredFromDisk && !this.lastSyncNotice) {
        this.lastSyncNotice = '로컬 자동 백업 파일(autosave_backup.json)에서 이전 데이터를 복구했습니다.';
      }
      this._scheduleAutoBackup();
      return this.state;
    }

    seed.inbox = {
      dismissedUrls: [],
      importedUrls: [],
      manualItems: [],
      bookmarkedUrls: [],
      savedPresets: null,
      ...(seed.inbox || {}),
    };
    this.state = seed;
    this._writeToStorage(this.state);
    this._scheduleAutoBackup();
    return this.state;
  }

  /** seed.json에 새 리비전이 있을 때 기존 사용자 작성 내용을 보존하며 비파괴 병합 */
  _mergeSeedRevisionIfNeeded(saved, seed) {
    const seedRev = seed?.meta?.seedRevision;
    const savedRev = saved?.meta?.seedRevision;
    if (!seedRev || seedRev === savedRev) {
      return saved;
    }

    const next = structuredClone(saved);
    let filledStarCount = 0;
    let addedJobCount = 0;

    // 1) STAR 경험: 비어 있는 STAR 및 300/500/800자 요약본만 채움 (사용자 작성본 보존)
    const seedExpById = new Map((seed.experiences || []).map((e) => [e.id, e]));
    for (const localExp of next.experiences || []) {
      const src = seedExpById.get(localExp.id);
      if (!src) continue;

      let touched = false;
      if (!String(localExp.period || '').trim() && src.period) {
        localExp.period = src.period;
        touched = true;
      }
      localExp.star = localExp.star || { situation: '', task: '', action: '', result: '' };
      for (const k of ['situation', 'task', 'action', 'result']) {
        if (!String(localExp.star[k] || '').trim() && src.star?.[k]) {
          localExp.star[k] = src.star[k];
          touched = true;
        }
      }
      localExp.summaries = localExp.summaries || { s300: '', s500: '', s800: '' };
      for (const k of ['s300', 's500', 's800']) {
        if (!String(localExp.summaries[k] || '').trim() && src.summaries?.[k]) {
          localExp.summaries[k] = src.summaries[k];
          touched = true;
        }
      }
      if (touched) {
        localExp.updatedAt = new Date().toISOString();
        filledStarCount += 1;
      }
    }

    // 2) 파이프라인: 본문이 비어 있는 초기 샘플(job-1~3) 정리 후 신규 검색 공고 추가
    const placeholderIds = new Set(['job-1', 'job-2', 'job-3']);
    next.pipeline = (next.pipeline || []).filter((job) => {
      if (!placeholderIds.has(job.id)) return true;
      const hasWrittenEssay = (job.essays || []).some((es) => Boolean(String(es.content || '').trim()));
      return hasWrittenEssay;
    });

    const existingJobIds = new Set((next.pipeline || []).map((j) => j.id));
    for (const seedJob of seed.pipeline || []) {
      if (!existingJobIds.has(seedJob.id)) {
        next.pipeline.push(structuredClone(seedJob));
        addedJobCount += 1;
      }
    }

    next.meta = {
      ...(next.meta || { appName: 'CareerHub 2027' }),
      seedRevision: seedRev,
      updatedAt: new Date().toISOString(),
    };

    if (filledStarCount > 0 || addedJobCount > 0) {
      this.lastSyncNotice = `업데이트 반영 완료: STAR 요약 ${filledStarCount}건 · 채용공고 ${addedJobCount}건`;
    }

    return next;
  }

  /** 현재 상태 조회 */
  getState() {
    return this.state;
  }

  /** 상태 변경 리스너 등록 */
  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** 상태 갱신 및 localStorage 자동 저장 (silent: true 시 리렌더 없이 저장만 수행) */
  update(updater, options = {}) {
    if (!this.state) return;
    const { silent = false } = options;
    const draft = structuredClone(this.state);
    updater(draft);
    draft.meta = {
      ...(draft.meta || { appName: 'CareerHub 2027' }),
      updatedAt: new Date().toISOString(),
    };
    this.state = draft;
    this._writeToStorage(this.state);
    this._scheduleAutoBackup();
    if (!silent) {
      this._notify();
    } else {
      window.dispatchEvent(new CustomEvent('careerhub:saved', { detail: this.state.meta.updatedAt }));
    }
  }

  /** 전체 상태 교체 (JSON 복원 / 시드 초기화용) */
  replaceState(nextState) {
    const check = this.validateState(nextState);
    if (!check.valid) {
      throw new Error(check.error);
    }
    const cloned = structuredClone(nextState);
    cloned.inbox = {
      dismissedUrls: [],
      importedUrls: [],
      manualItems: [],
      bookmarkedUrls: [],
      savedPresets: null,
      ...(cloned.inbox || {}),
    };
    cloned.meta = {
      ...(cloned.meta || { appName: 'CareerHub 2027' }),
      updatedAt: new Date().toISOString(),
    };
    this.state = cloned;
    this._writeToStorage(this.state);
    this._scheduleAutoBackup();
    this._notify();
  }

  /** JSON 파일로 전체 백업 다운로드 */
  exportToJsonFile() {
    if (!this.state) return;
    const json = JSON.stringify(this.state, null, 2);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `careerhub-2027-backup-${getTodayString()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  /** 업로드된 JSON 문자열 검증 후 복원 */
  importFromJsonText(jsonText) {
    let parsed;
    try {
      parsed = JSON.parse(jsonText);
    } catch {
      return { ok: false, error: '올바른 JSON 형식이 아닙니다. 파일 내용을 확인해 주세요.' };
    }

    const validation = this.validateState(parsed);
    if (!validation.valid) {
      return { ok: false, error: validation.error };
    }

    this.replaceState(parsed);
    return {
      ok: true,
      summary: {
        experiences: parsed.experiences.length,
        pipeline: parsed.pipeline.length,
      },
    };
  }

  /** 초기 seed.json 데이터로 완전 초기화 */
  async resetToSeed() {
    const seed = await this._fetchSeed();
    this.replaceState(seed);
    return this.state;
  }

  /** 로컬 자동 백업 파일(data/autosave_backup.json)에서 수동 복구 */
  async restoreFromAutoBackup() {
    const backup = await this._fetchAutoBackup();
    if (!backup || !this.validateState(backup).valid) {
      return { ok: false, error: '저장된 로컬 자동 백업 파일이 아직 없습니다.' };
    }
    this.replaceState(backup);
    return {
      ok: true,
      summary: {
        experiences: backup.experiences.length,
        pipeline: backup.pipeline.length,
      },
    };
  }

  /** 변경 후 1.5초 디바운스로 로컬 파일(data/autosave_backup.json) 자동 스냅샷 저장 */
  _scheduleAutoBackup() {
    if (this._backupTimer) {
      window.clearTimeout(this._backupTimer);
    }
    this._backupTimer = window.setTimeout(async () => {
      if (!this.state) return;
      try {
        const res = await fetch('/api/auto-backup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(this.state),
        });
        if (res.ok) {
          const data = await res.json();
          this.lastAutoBackupAt = data.savedAt || new Date().toISOString();
          window.dispatchEvent(new CustomEvent('careerhub:autobackup', { detail: this.lastAutoBackupAt }));
        }
      } catch {
        // 오프라인/정적 모드에서는 조용히 무시
      }
    }, 1500);
  }

  async _fetchAutoBackup() {
    try {
      const res = await fetch('/api/auto-backup', { cache: 'no-store' });
      if (!res.ok) return null;
      const data = await res.json();
      return data?.exists ? data.state : null;
    } catch {
      return null;
    }
  }

  /** 현재 localStorage 사용량(KB) 반환 */
  getStorageSizeKB() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY) || '';
      const bytes = new Blob([raw]).size;
      return (bytes / 1024).toFixed(1);
    } catch {
      return '0.0';
    }
  }

  /** 스키마 유효성 검증 */
  validateState(data) {
    if (!data || typeof data !== 'object') {
      return { valid: false, error: '데이터 최상위 구조가 객체가 아닙니다.' };
    }
    if (!data.schemaVersion) {
      return { valid: false, error: 'schemaVersion 필드가 누락되었습니다.' };
    }
    if (!data.profile || typeof data.profile !== 'object') {
      return { valid: false, error: 'profile 데이터가 누락되었습니다.' };
    }
    if (!Array.isArray(data.experiences)) {
      return { valid: false, error: 'experiences 목록이 배열 형태가 아닙니다.' };
    }
    if (!Array.isArray(data.pipeline)) {
      return { valid: false, error: 'pipeline 목록이 배열 형태가 아닙니다.' };
    }
    if (!data.settings || typeof data.settings !== 'object') {
      return { valid: false, error: 'settings 객체가 누락되었습니다.' };
    }
    return { valid: true };
  }

  _notify() {
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }

  _readFromStorage() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  _writeToStorage(data) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (err) {
      console.error('[CareerHub] localStorage 저장 실패:', err);
    }
  }

  async _fetchSeed() {
    const res = await fetch(SEED_URL, { cache: 'no-store' });
    if (!res.ok) {
      throw new Error(`seed.json 로드 실패 (HTTP ${res.status})`);
    }
    return res.json();
  }
}

export const store = new Store();
