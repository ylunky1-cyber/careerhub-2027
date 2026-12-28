/**
 * CareerHub 2027 - Milestone 5 & Milestone 6
 * 공고 인박스(Job Inbox) 탭:
 * - [M5] 로컬 수집 실행, 소스 관리 모달, URL 빠른 등록, 칸반 이관 및 숨기기
 * - [M6] 공고별 STAR 경험 TOP 3 자동 매칭 드로어, 실시간 JD 붙여넣기 재계산, 자소서 고정 연동
 */

import { store } from '../store.js';
import {
  calcDDay,
  escapeHtml,
  formatDateTime,
  generateId,
  showToast,
} from '../utils.js';
import { rankAllExperiences } from '../../utils/experienceMatcher.js';
import { openEssayInEditor } from './essayEditor.js';

const COMPANY_TYPES = [
  { id: '대기업', slug: 'major', label: '대기업', icon: '🏢', color: '#2563eb' },
  { id: '중견기업', slug: 'mid', label: '중견기업', icon: '🏭', color: '#7c3aed' },
  { id: '공기업', slug: 'public-corp', label: '공기업', icon: '⚡', color: '#0891b2' },
  { id: '공공기관', slug: 'public-inst', label: '공공기관', icon: '🏛', color: '#059669' },
  { id: '외국계기업', slug: 'foreign', label: '외국계기업', icon: '🌍', color: '#0284c7' },
  { id: '금융기관', slug: 'finance', label: '금융기관', icon: '🏦', color: '#0d9488' },
  { id: '강소기업', slug: 'hidden', label: '강소기업', icon: '🌱', color: '#d97706' },
  { id: '스타트업/벤처', slug: 'startup', label: '스타트업/벤처', icon: '🚀', color: '#ea580c' },
  { id: '중소기업', slug: 'sme', label: '중소기업', icon: '🏬', color: '#64748b' },
  { id: '대학교·교육', slug: 'univ', label: '대학교·교육', icon: '🎓', color: '#4f46e5' },
  { id: '비영리·협회·의료', slug: 'nonprofit', label: '비영리·협회·의료', icon: '🤝', color: '#be185d' },
];

const COMPANY_TYPE_BY_ID = new Map(COMPANY_TYPES.map((t) => [t.id, t]));

const INBOX_FILTERS = [
  { id: 'ALL', label: '전체' },
  ...COMPANY_TYPES.map((t) => ({ id: `TYPE:${t.id}`, label: `${t.icon} ${t.label}` })),
  { id: 'LANG_EXPLICIT_NONE', label: '어학 무관(명시)' },
  { id: 'LANG_OK', label: '어학 무관·확인필요' },
];

const EMPLOYMENT_TYPES = [
  { id: '정규직', slug: 'regular', label: '정규직', icon: '✅', color: '#059669' },
  { id: '채용형 인턴', slug: 'intern-hire', label: '채용형 인턴', icon: '🔄', color: '#0284c7' },
  { id: '계약직', slug: 'contract', label: '계약직', icon: '📄', color: '#d97706' },
  { id: '인턴', slug: 'intern', label: '인턴(체험·일반)', icon: '🌱', color: '#7c3aed' },
  { id: '확인필요', slug: 'unknown', label: '확인필요', icon: '❔', color: '#64748b' },
];

const EMPLOYMENT_TYPE_BY_ID = new Map(EMPLOYMENT_TYPES.map((e) => [e.id, e]));

const EMP_FILTERS = [
  { id: 'ALL', label: '전체 고용형태' },
  ...EMPLOYMENT_TYPES.map((e) => ({ id: e.id, label: `${e.icon} ${e.label}` })),
];

const DEFAULT_INBOX_PRESETS = [
  {
    id: 'preset-chung-univ',
    name: '충청권 대학 교직원',
    filter: 'TYPE:대학교·교육',
    empFilter: 'ALL',
    regionFilter: 'CHUNGCHEONG',
    searchQuery: '',
  },
  {
    id: 'preset-metro-major-reg',
    name: '수도권 대기업 정규직',
    filter: 'TYPE:대기업',
    empFilter: '정규직',
    regionFilter: 'METRO',
    searchQuery: '',
  },
  {
    id: 'preset-intern-hire',
    name: '채용형 인턴 모아보기',
    filter: 'ALL',
    empFilter: '채용형 인턴',
    regionFilter: 'ALL',
    searchQuery: '',
  },
];

const REGION_FILTERS = [
  { id: 'ALL', label: '전체 지역' },
  { id: 'CHUNGCHEONG', label: '충청권' },
  { id: 'METRO', label: '수도권' },
];

const OFFICIAL_PORTALS = [
  { name: '상명대 채용', url: 'https://www.smu.ac.kr/kor/intro/recruitment.do', auto: true },
  { name: '공주대 채용', url: 'https://www.kongju.ac.kr/KNU/16917/subview.do', auto: true },
  { name: '백석대 채용', url: 'https://www.bu.ac.kr/web/7980/subview.do', auto: true },
  { name: '사람인', url: 'https://www.saramin.co.kr/zf_user/', auto: true },
  { name: '잡알리오', url: 'https://job.alio.go.kr/main.do', auto: true },
  { name: '원티드', url: 'https://www.wanted.co.kr/', auto: true },
  { name: '진학프로', url: 'https://www.jinhakpro.com/', auto: true },
  { name: '잡코리아', url: 'https://www.jobkorea.co.kr/', auto: false },
  { name: '인크루트', url: 'https://www.incruit.com/', auto: false },
  { name: '고용24', url: 'https://www.work24.go.kr/cm/main.do', auto: false },
  { name: '나라일터', url: 'https://www.gojobs.go.kr/mainIndex.do', auto: false },
  { name: '하이브레인넷', url: 'https://www.hibrain.net/', auto: false },
  { name: '프로칼리지', url: 'https://www.procollege.kr/web/main/index.do', auto: false },
  { name: '자소설닷컴', url: 'https://jasoseol.com/', auto: false },
  { name: '링커리어', url: 'https://linkareer.com/', auto: false },
  { name: '캐치', url: 'https://www.catch.co.kr/', auto: false },
  { name: '잡플래닛', url: 'https://www.jobplanet.co.kr/welcome/index', auto: false },
  { name: '리멤버', url: 'https://career.rememberapp.co.kr/job/postings', auto: false },
  { name: '링크드인', url: 'https://www.linkedin.com/jobs/', auto: false },
  { name: '슈퍼루키', url: 'https://www.superookie.com/', auto: false },
];

// 모듈 런타임 상태
const inboxRuntime = {
  loaded: false,
  rulesLoaded: false,
  matcherRules: null,
  isCollecting: false,
  showLogs: false,
  showPortals: false,
  showQuickAdd: false,
  simpleMode: true, // 간편 보기 모드 기본 ON (상세 필터 필요 시 1클릭 펼침)
  viewMode: 'card', // 'card' | 'list'
  groupBy: 'companyType', // 'companyType' | 'employmentType' | 'none'
  collapsedGroups: new Set(),
  groupLimitByType: {}, // { '대기업': 6, ... }
  collectedData: {
    mode: 'initial',
    collectedAt: null,
    stats: {
      totalSources: 0,
      succeededSources: 0,
      failedSources: 0,
      rawItems: 0,
      excludedItems: 0,
      dedupedItems: 0,
      savedItems: 0,
    },
    logs: [],
    jobs: [],
  },
  filter: 'ALL',
  empFilter: 'ALL',
  regionFilter: 'ALL',
  sortBy: 'score_desc', // 'score_desc' | 'dday_asc' | 'posted_desc'
  searchQuery: '',
  hideImported: false,
  hideDispatch: true,
  hideExpired: true,
  newOnly: false,
  bookmarkedOnly: false,
  careerFilter: 'ALL', // 'ALL' | '신입' | '인턴' | '신입+인턴' | '경력무관'
  visibleLimit: 20,
  // Milestone 6 드로어 상태
  activeDrawerJob: null,
  jdDraftByUrl: {},
  drawerSlotExpIds: [],       // 현재 드로어에 표시된 3개 슬롯의 경험 ID
  drawerCheckedExpIds: new Set(), // 체크된 경험 ID 목록
  jdDebounceTimer: null,
};

/** matcher_rules.json 로드 (캐시) */
async function ensureMatcherRules() {
  if (inboxRuntime.rulesLoaded && inboxRuntime.matcherRules) {
    return inboxRuntime.matcherRules;
  }
  try {
    const res = await fetch('./data/matcher_rules.json', { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    inboxRuntime.matcherRules = await res.json();
    inboxRuntime.rulesLoaded = true;
    return inboxRuntime.matcherRules;
  } catch (err) {
    console.error('[CareerHub] matcher_rules.json 로드 실패:', err);
    inboxRuntime.matcherRules = { clusters: {}, basePriority: {}, oaDataSynergy: {} };
    inboxRuntime.rulesLoaded = true;
    return inboxRuntime.matcherRules;
  }
}

/** 서버에서 최신 collected_jobs.json 조회 */
export async function fetchCollectedJobsFromServer() {
  try {
    const res = await fetch('/api/collected-jobs', { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    inboxRuntime.collectedData = {
      ...inboxRuntime.collectedData,
      ...data,
      jobs: Array.isArray(data.jobs) ? data.jobs : [],
      logs: Array.isArray(data.logs) ? data.logs : [],
    };
    inboxRuntime.loaded = true;
    return inboxRuntime.collectedData;
  } catch {
    try {
      const res = await fetch('./data/collected_jobs.json', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        inboxRuntime.collectedData = {
          ...inboxRuntime.collectedData,
          ...data,
          jobs: Array.isArray(data.jobs) ? data.jobs : [],
          logs: Array.isArray(data.logs) ? data.logs : [],
        };
      }
    } catch {
      // 무시
    }
    inboxRuntime.loaded = true;
    return inboxRuntime.collectedData;
  }
}

/** 사이드바 배지용 표시 가능 인박스 공고 건수 계산 */
export function getVisibleInboxCount(state) {
  const dismissed = new Set(state.inbox?.dismissedUrls || []);
  const combined = getCombinedInboxJobs(state);
  return combined.filter((job) => !dismissed.has(job.url)).length;
}

/** 열려 있는 인박스 드로어 닫기 (ESC 키 등 공용) */
export function closeActiveInboxDrawer() {
  if (inboxRuntime.jdDebounceTimer) {
    window.clearTimeout(inboxRuntime.jdDebounceTimer);
    inboxRuntime.jdDebounceTimer = null;
  }
  inboxRuntime.activeDrawerJob = null;
  const drawerRoot = document.getElementById('inbox-drawer-root');
  if (drawerRoot) {
    drawerRoot.onclick = null;
    drawerRoot.classList.add('hidden');
    drawerRoot.innerHTML = '';
  }
}

/** 서버 수집 공고 + 수동(URL 빠른 등록) 공고 통합 목록 */
function getCombinedInboxJobs(state) {
  const manual = Array.isArray(state.inbox?.manualItems) ? state.inbox.manualItems : [];
  const collected = Array.isArray(inboxRuntime.collectedData?.jobs)
    ? inboxRuntime.collectedData.jobs
    : [];

  const seen = new Set();
  const merged = [];
  for (const item of [...manual, ...collected]) {
    const key = String(item.url || item.id || '').trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    merged.push(item);
  }
  return merged;
}

/** 특정 공고가 이미 칸반에 이관되었는지 확인 및 연결된 칸반 카드 반환 */
function findLinkedKanbanCard(job, state) {
  if (!job?.url) return null;
  return (state.pipeline || []).find((p) => p.jobUrl && p.jobUrl === job.url) || null;
}

function isJobImported(job, state) {
  const importedSet = new Set(state.inbox?.importedUrls || []);
  if (job.url && importedSet.has(job.url)) return true;
  return Boolean(findLinkedKanbanCard(job, state));
}

function isJobBookmarked(job, state) {
  if (!job?.url) return false;
  return (state.inbox?.bookmarkedUrls || []).includes(job.url);
}

function getEffectivePresets(state) {
  if (Array.isArray(state.inbox?.savedPresets)) return state.inbox.savedPresets;
  return DEFAULT_INBOX_PRESETS;
}

/** 사람인·잡코리아 표준 기반 11개 세부 회사 유형 판별 */
function getCompanyType(job) {
  const rawType = String(job?.companyType || '').trim();
  if (rawType === '대학교') return '대학교·교육';
  if (rawType && COMPANY_TYPE_BY_ID.has(rawType)) return rawType;

  const rawCat = String(job?.category || '').trim();
  if (rawCat === '대학교') return '대학교·교육';
  if (rawCat && COMPANY_TYPE_BY_ID.has(rawCat)) return rawCat;

  const org = String(job?.organization || '').toLowerCase();
  const title = String(job?.title || '').toLowerCase();
  const text = `${org} ${title} ${String(job?.snippet || '').toLowerCase()}`;

  if (
    /대학교병원|대학병원|의료원|병원$|치과병원|한방병원|요양원|복지관|사회복지|협회$|협회\s|연합회|상공회의소|사단법인|재단법인|협동조합|비영리/.test(org) &&
    !/한국.+연구원|국립.+연구원|테크노파크/.test(org)
  ) {
    return '비영리·협회·의료';
  }
  if (rawCat === '대학 교직원' || /대학교|대학$|산학협력단|고등학교|중학교|교육재단/.test(org) || /교직원|교학팀/.test(title)) {
    return '대학교·교육';
  }
  if (/공사$|도시공사|개발공사|교통공사|시설공사|관광공사|환경공사|한국수력원자력|남동발전|남부발전|동서발전|서부발전|중부발전|강원랜드|한국마사회|코레일|공기업/.test(text)) {
    return '공기업';
  }
  if (rawCat === '공기업/공공기관' || /공단$|연구원|진흥원|개발원|관리원|평가원|시험원|보증기금|국립|시청$|도청$|교육청|공공기관|테크노파크|문화재단|복지재단/.test(text)) {
    return '공공기관';
  }
  if (/은행$|은행\(|증권|생명보험|손해보험|손해사정|화재해상|해상보험|자산운용|투자신탁|캐피탈|카드$|저축은행|신협|새마을금고|금융지주|인슈어런스|신탁|에셋어드바이저|금융서비스/.test(org)) {
    return '금융기관';
  }
  if (/코리아\(|코리아$|코퍼레이션|인터내셔널|인터내셔날|\(유\)|유한회사|유한책임회사|외국계|에트로|맨파워그룹|크릭앤리버/.test(org) || /외국계/.test(text)) {
    return '외국계기업';
  }
  if (/삼성|현대자동차|현대모비스|현대건설|현대제철|현대글로비스|현대백화점|기아|에스케이|\bsk[가-힣a-z0-9]|엘지|\blg[가-힣a-z0-9]|롯데|포스코|한화|\bgs[가-힣a-z0-9]|hd현대|신세계|이마트|케이티|\bkt[가-힣a-z0-9]|씨제이|\bcj[가-힣a-z0-9]|한진|대한항공|카카오|네이버|두산|\bls[가-힣a-z0-9]|효성|에쓰오일|쿠팡|넥슨|크래프톤|엔씨소프트|셀트리온|에코프로|대기업|매출1000대/.test(text)) {
    return '대기업';
  }
  if (/중견기업|중견|코스피|코스닥|상장사|오뚜기|농심|풀무원|동원|삼양|매일유업|빙그레|오리온|하림|한국콜마|코스맥스|한미약품|유한양행|녹십자|종근당|대웅제약|한샘|경동나비엔|쿠쿠|코웨이|세스코|모토닉|흥국에프엔비|이랜드|동국제강|세아|코오롱|한솔|안랩|더존비즈온/.test(text)) {
    return '중견기업';
  }
  if (/강소기업|청년친화|이노비즈|innobiz|메인비즈|mainbiz|글로벌강소|수출유망/.test(text)) {
    return '강소기업';
  }
  if (job?.sourceId?.startsWith('src-wanted') || /스타트업|벤처기업|벤처확인|saas|플랫폼/.test(text)) {
    return '스타트업/벤처';
  }
  return '중소기업';
}

function getCompanyTypeSlug(typeId) {
  return COMPANY_TYPE_BY_ID.get(typeId)?.slug || 'sme';
}

/** 고용형태 5종 판별 ('정규직' | '채용형 인턴' | '계약직' | '인턴' | '확인필요') */
function getEmploymentType(job) {
  const raw = String(job?.employmentType || '').trim();
  if (raw && EMPLOYMENT_TYPE_BY_ID.has(raw)) return raw;

  const text = `${job?.employmentTypeRaw || ''} ${job?.title || ''} ${job?.snippet || ''}`.toLowerCase();
  if (/채용형\s*인턴|전환형\s*인턴|채용연계형|채용전제형|정규직\s*전환|정규직[·,\s/]+인턴|청년인턴\s*\(?\s*채용형/.test(text)) {
    return '채용형 인턴';
  }
  if (/계약직|기간제|한시계약|무기계약|공무직|촉탁|대체인력|육아휴직\s*대체|임시직|파견직|위촉직|비정규직|단시간/.test(text)) {
    return '계약직';
  }
  if (/체험형\s*인턴|청년인턴\s*\(?\s*체험형|인턴십|인턴직|인턴사원|\[인턴\]|\(인턴\)|\b인턴\b|인턴\s*모집|인턴\s*채용/.test(text)) {
    return '인턴';
  }
  if (/정규직|정규\s*직원|정규\s*채용|일반정규직/.test(text)) {
    return '정규직';
  }
  return '확인필요';
}

function getEmploymentTypeSlug(empId) {
  return EMPLOYMENT_TYPE_BY_ID.get(empId)?.slug || 'unknown';
}

/** 경력 요건 라벨 반환 ('신입' | '인턴' | '경력무관') */
function getCareerLevel(job) {
  if (job?.careerLevel === '인턴' || job?.careerLevel === '신입' || job?.careerLevel === '경력무관') {
    return job.careerLevel;
  }
  const emp = getEmploymentType(job);
  const text = `${job?.title || ''} ${job?.snippet || ''}`.toLowerCase();
  if (emp === '채용형 인턴' || emp === '인턴' || /인턴|intern/.test(text)) return '인턴';
  if (/경력무관/.test(text) && !/신입|신규\s*채용|공채/.test(text)) return '경력무관';
  return '신입';
}

/** 공고의 기업 유형 대분류 정규화 (하위 호환용) */
function getNormalizedCategory(job) {
  return getCompanyType(job);
}

/** 공고의 지역 권역 판별 ('수도권' | '충청권' | '수도권/충청권' | '기타/전국') */
function getNormalizedRegionGroup(job) {
  if (job.regionGroup) return job.regionGroup;
  const text = `${job.region || ''} ${job.title || ''} ${(job.matchedRegions || []).join(' ')}`;
  const hasMetro = /서울|경기|인천|수도권|판교|분당|성남|수원|용인|평택|화성|고양|안양|부천|송도/.test(text);
  const hasChung = /천안|아산|충남|충북|대전|세종|충청|청주|공주/.test(text);
  if (hasMetro && hasChung) return '수도권/충청권';
  if (hasMetro) return '수도권';
  if (hasChung) return '충청권';
  return '기타/전국';
}

/** 기업명 정규화 (유사 공고 중복 감지용) */
function normalizeCompanyKey(name = '') {
  return String(name || '')
    .toLowerCase()
    .replace(/\(주\)|주식회사|\(유\)|\(사\)|\(재\)/g, '')
    .replace(/[^a-z0-9가-힣]/g, '');
}

/** 제목 핵심 토큰 추출 (유사 공고 중복 감지용 — 상투어·기업명 자체 제외) */
function extractTitleTokens(title = '', companyKey = '') {
  const stop = new Set([
    '채용', '모집', '공고', '재공고', '신규채용', '직원채용', '기타채용',
    '신입', '정규직', '계약직', '계약직원', '무기계약직원', '한시계약직원',
    '직원', '사원', '담당자', '경력', '무관', '2026', '2027', '2026학년도', '2027학년도',
    '상반기', '하반기', '수시', '서울', '천안', '아산', '충남', '경기',
  ]);
  const tokens = String(title || '')
    .toLowerCase()
    .replace(/[^a-z0-9가-힣\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !stop.has(w) && (!companyKey || w !== companyKey));
  return new Set(tokens);
}

/** 두 제목의 토큰 자카드 유사도 계산 */
function titleSimilarity(aTokens, bTokens) {
  if (aTokens.size === 0 || bTokens.size === 0) return 0;
  let inter = 0;
  for (const t of aTokens) {
    if (bTokens.has(t)) inter += 1;
  }
  const union = new Set([...aTokens, ...bTokens]).size;
  return union > 0 ? inter / union : 0;
}

/** 인박스 내 타 포털 중복 또는 칸반 기존 공고와의 유사 중복 감지 */
function buildDuplicateNoticeMap(jobs, state) {
  const map = new Map();
  const kanbanPrepped = (state.pipeline || []).map((k) => {
    const companyKey = normalizeCompanyKey(k.companyName);
    return {
      id: k.id,
      url: k.jobUrl || '',
      companyKey,
      companyName: k.companyName,
      tokens: extractTitleTokens(k.positionTitle, companyKey),
    };
  });

  const inboxPrepped = jobs.map((j) => {
    const companyKey = normalizeCompanyKey(j.organization);
    return {
      key: j.url || j.id,
      sourceId: j.sourceId || '',
      sourceName: j.sourceName || '',
      companyKey,
      tokens: extractTitleTokens(j.title, companyKey),
    };
  });

  for (let i = 0; i < inboxPrepped.length; i++) {
    const cur = inboxPrepped[i];
    if (!cur.companyKey || cur.companyKey.length < 2) continue;

    // 1) 칸반 기존 카드와 동일 기업 + 유사 직무인지 검사 (이미 URL이 완전 동일한 이관 건은 제외)
    const kanbanHit = kanbanPrepped.find(
      (k) =>
        k.url !== cur.key &&
        k.companyKey === cur.companyKey &&
        titleSimilarity(cur.tokens, k.tokens) >= 0.4
    );
    if (kanbanHit) {
      map.set(cur.key, `칸반 [${kanbanHit.companyName}]과 중복 의심`);
      continue;
    }

    // 2) 인박스 내 서로 다른 출처(타 포털/게시판)의 동일 기업 + 유사 제목 공고인지 검사
    for (let j = 0; j < i; j++) {
      const prev = inboxPrepped[j];
      if (
        prev.sourceId !== cur.sourceId &&
        prev.companyKey === cur.companyKey &&
        titleSimilarity(cur.tokens, prev.tokens) >= 0.5
      ) {
        map.set(cur.key, `타 출처(${prev.sourceName})와 중복 의심`);
        break;
      }
    }
  }
  return map;
}

/** 스니펫 원문 노이즈(사람인 '>', 중복 등록일/수정일/마감일 기호 등) 정리 */
function cleanSnippetDisplay(raw = '') {
  return String(raw || '')
    .replace(/\s*·\s*>\s*/g, ' · ')
    .replace(/(^|\s)>\s*/g, ' ')
    .replace(/(등록일|수정일)\s*\d{2}\/\d{2}\/\d{2}\.?/g, '')
    .replace(/·\s*~\s*\d{2}\/\d{2}\([^)]+\)/g, '')
    .replace(/~\s*\d{2}\/\d{2}\([^)]+\)\s*$/g, '')
    .replace(/\s*·\s*·\s*/g, ' · ')
    .replace(/^\s*·\s*|\s*·\s*$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** 어학 상태 3단계 정규화 ('어학 무관' | '확인필요' | '조건 있음') */
function getNormalizedLangStatus(job) {
  const raw = String(job.languageStatus || '');
  if (raw === '조건 있음') return '조건 있음';
  if (raw === '어학 무관') return '어학 무관';
  const text = `${job.title || ''} ${job.snippet || ''}`;
  if (/어학\s*(무관|제한\s*없음)|어학성적\s*무관/.test(text)) return '어학 무관';
  return '확인필요';
}

/** 파견·도급·알바 여부 판별 */
function isDispatchJob(job) {
  if (typeof job.isDispatchOrTemp === 'boolean') return job.isDispatchOrTemp;
  return /파견직|파견계약|도급|아르바이트|\b알바\b/.test(`${job.title || ''} ${job.snippet || ''}`);
}

/** 정렬 적용 */
function sortInboxJobs(jobs, sortBy) {
  const list = [...jobs];
  if (sortBy === 'dday_asc') {
    return list.sort((a, b) => {
      const da = calcDDay(a.deadline);
      const db = calcDDay(b.deadline);
      const rank = (d) => (d.days !== null && !d.isExpired ? 0 : d.days === null ? 1 : 2);
      const ra = rank(da);
      const rb = rank(db);
      if (ra !== rb) return ra - rb;
      if (ra === 0) return da.days - db.days;
      return (b.matchScore || 0) - (a.matchScore || 0);
    });
  }
  if (sortBy === 'posted_desc') {
    return list.sort(
      (a, b) =>
        Number(Boolean(b.isNew)) - Number(Boolean(a.isNew)) ||
        String(b.postedDate || '').localeCompare(String(a.postedDate || '')) ||
        (b.matchScore || 0) - (a.matchScore || 0)
    );
  }
  // 기본: NEW 우선 -> 추천 점수 내림차순 -> 게시일 최신순
  return list.sort(
    (a, b) =>
      Number(Boolean(b.isNew)) - Number(Boolean(a.isNew)) ||
      (b.matchScore || 0) - (a.matchScore || 0) ||
      String(b.postedDate || '').localeCompare(String(a.postedDate || ''))
  );
}

/** 필터 조건에 맞는 인박스 공고 목록 */
function getFilteredInboxJobs(state) {
  const dismissed = new Set(state.inbox?.dismissedUrls || []);
  const all = getCombinedInboxJobs(state).filter((job) => !dismissed.has(job.url));
  const q = inboxRuntime.searchQuery.trim().toLowerCase();

  const filtered = all.filter((job) => {
    if (inboxRuntime.hideImported && isJobImported(job, state)) return false;
    if (inboxRuntime.hideDispatch && isDispatchJob(job)) return false;
    if (inboxRuntime.hideExpired && job.deadline && calcDDay(job.deadline).isExpired) return false;
    if (inboxRuntime.newOnly && !job.isNew) return false;
    if (inboxRuntime.bookmarkedOnly && !isJobBookmarked(job, state)) return false;
    if (inboxRuntime.careerFilter === '신입+인턴') {
      const cl = getCareerLevel(job);
      if (cl !== '신입' && cl !== '인턴') return false;
    } else if (inboxRuntime.careerFilter !== 'ALL') {
      if (getCareerLevel(job) !== inboxRuntime.careerFilter) return false;
    }

    const companyType = getCompanyType(job);
    const empType = getEmploymentType(job);
    const regGroup = getNormalizedRegionGroup(job);
    const langSt = getNormalizedLangStatus(job);

    if (inboxRuntime.filter === 'LANG_EXPLICIT_NONE') {
      if (langSt !== '어학 무관') return false;
    } else if (inboxRuntime.filter === 'LANG_OK') {
      if (langSt === '조건 있음') return false;
    } else if (inboxRuntime.filter.startsWith('TYPE:')) {
      const wantType = inboxRuntime.filter.slice(5);
      if (companyType !== wantType) return false;
    }

    if (inboxRuntime.empFilter !== 'ALL') {
      if (empType !== inboxRuntime.empFilter) return false;
    }

    if (inboxRuntime.regionFilter === 'METRO') {
      if (!regGroup.includes('수도권')) return false;
    } else if (inboxRuntime.regionFilter === 'CHUNGCHEONG') {
      if (!regGroup.includes('충청권')) return false;
    }

    if (q) {
      const hay = [
        job.title,
        job.organization,
        job.region,
        regGroup,
        companyType,
        empType,
        langSt,
        job.sourceName,
        job.snippet,
        ...(job.matchedKeywords || []),
        ...(job.recommendedTracks || []),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }

    return true;
  });

  return sortInboxJobs(filtered, inboxRuntime.sortBy);
}

/** 공고 인박스 메인 탭 렌더링 */
export function renderJobInboxTab(container, state) {
  if (!inboxRuntime.loaded) {
    container.innerHTML = `<div class="empty-state-box">수집된 공고 목록을 불러오는 중입니다...</div>`;
    Promise.all([fetchCollectedJobsFromServer(), ensureMatcherRules()]).then(() => {
      const latest = store.getState();
      if (latest?.settings?.activeTab === 'inbox') {
        renderJobInboxTab(container, latest);
      }
      window.dispatchEvent(new CustomEvent('careerhub:inbox-updated'));
    });
    return;
  }

  // 매칭 규칙 백그라운드 프리로드
  if (!inboxRuntime.rulesLoaded) {
    ensureMatcherRules();
  }

  const dismissedUrls = state.inbox?.dismissedUrls || [];
  const rawVisibleAll = getCombinedInboxJobs(state).filter((j) => !dismissedUrls.includes(j.url));
  // 파견·마감 토글을 반영한 기본 모집단으로 카운트 산출
  const visibleAll = rawVisibleAll.filter((j) => {
    if (inboxRuntime.hideDispatch && isDispatchJob(j)) return false;
    if (inboxRuntime.hideExpired && j.deadline && calcDDay(j.deadline).isExpired) return false;
    return true;
  });
  const dispatchCount = rawVisibleAll.filter((j) => isDispatchJob(j)).length;
  const expiredCount = rawVisibleAll.filter((j) => j.deadline && calcDDay(j.deadline).isExpired).length;
  const newCount = visibleAll.filter((j) => j.isNew).length;
  const bookmarkedCount = visibleAll.filter((j) => isJobBookmarked(j, state)).length;
  const rookieCount = visibleAll.filter((j) => getCareerLevel(j) === '신입').length;
  const internCount = visibleAll.filter((j) => getCareerLevel(j) === '인턴').length;
  const rookieOrInternCount = rookieCount + internCount;
  const noExpReqCount = visibleAll.filter((j) => getCareerLevel(j) === '경력무관').length;
  const presets = getEffectivePresets(state);
  const { collectedAt, stats, logs, mode } = inboxRuntime.collectedData;

  const countByFilter = (id) => {
    if (id === 'ALL') return visibleAll.length;
    if (id === 'LANG_EXPLICIT_NONE') return visibleAll.filter((j) => getNormalizedLangStatus(j) === '어학 무관').length;
    if (id === 'LANG_OK') return visibleAll.filter((j) => getNormalizedLangStatus(j) !== '조건 있음').length;
    if (id.startsWith('TYPE:')) {
      const wantType = id.slice(5);
      return visibleAll.filter((j) => getCompanyType(j) === wantType).length;
    }
    return 0;
  };

  const countByRegion = (id) => {
    if (id === 'ALL') return visibleAll.length;
    if (id === 'CHUNGCHEONG') return visibleAll.filter((j) => getNormalizedRegionGroup(j).includes('충청권')).length;
    if (id === 'METRO') return visibleAll.filter((j) => getNormalizedRegionGroup(j).includes('수도권')).length;
    return 0;
  };

  const countByEmp = (id) => {
    if (id === 'ALL') return visibleAll.length;
    return visibleAll.filter((j) => getEmploymentType(j) === id).length;
  };

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">공고 인박스 (Job Inbox)</h1>
        <p class="page-subtitle">
          <strong>신입·인턴 지원 가능 공고만 자동 수집</strong>(경력 전용 자동 차단)합니다. 마음에 드는 공고는 <strong>⚡ 원클릭 지원 준비</strong>로 바로 시작하세요.
        </p>
      </div>
      <div style="display:flex; gap:8px; flex-wrap:wrap;">
        <button type="button" class="btn" id="inbox-manage-sources-btn">⚙ 소스 관리</button>
        <button
          type="button"
          class="btn"
          id="inbox-collect-mock-btn"
          ${inboxRuntime.isCollecting ? 'disabled' : ''}
          title="실제 URL 설정 전 오프라인 샘플로 필터링·STAR 매칭·칸반 이관을 바로 테스트합니다."
        >
          🧪 샘플 수집 (--mock)
        </button>
        <button
          type="button"
          class="btn btn-primary"
          id="inbox-collect-now-btn"
          ${inboxRuntime.isCollecting ? 'disabled' : ''}
        >
          ${inboxRuntime.isCollecting ? '수집 실행 중...' : '↻ 지금 공고 수집'}
        </button>
      </div>
    </div>

    <!-- 수집 상태 & 로그 토글 바 -->
    <section class="inbox-action-bar" aria-label="수집 상태 요약">
      <div class="inbox-meta-strip">
        <span>
          <strong>마지막 수집:</strong>
          <span class="mono">${collectedAt ? escapeHtml(formatDateTime(collectedAt)) : '아직 수집 전'}</span>
        </span>
        ${
          collectedAt
            ? `
              <span class="mini-badge">${mode === 'mock' ? '샘플 모드' : '실제 수집'}</span>
              <span>원시 <strong>${stats?.rawItems ?? 0}</strong>건 · 제외 <strong>${stats?.excludedItems ?? 0}</strong>건 · 최종 <strong>${stats?.savedItems ?? 0}</strong>건</span>
            `
            : `<span class="text-muted">상단의 [샘플 수집 (--mock)]으로 바로 테스트하거나, [소스 관리]에서 실제 게시판 URL을 등록해 수집하세요.</span>`
        }
      </div>

      <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
        <button type="button" class="btn btn-sm ${inboxRuntime.showPortals ? 'btn-soft-accent' : 'btn-ghost'}" id="inbox-toggle-portals-btn">
          🌐 사이트 바로가기 (${OFFICIAL_PORTALS.length}) ${inboxRuntime.showPortals ? '▴' : '▾'}
        </button>
        <button type="button" class="btn btn-sm ${inboxRuntime.showQuickAdd ? 'btn-soft-accent' : 'btn-ghost'}" id="inbox-toggle-quickadd-btn">
          🔗 URL 빠른 등록 ${inboxRuntime.showQuickAdd ? '▴' : '▾'}
        </button>
        ${
          logs.length > 0
            ? `<button type="button" class="btn btn-sm btn-ghost" id="inbox-toggle-logs-btn">${inboxRuntime.showLogs ? '수집 로그 접기 ▴' : `수집 로그 (${logs.length}) ▾`}</button>`
            : ''
        }
        ${
          dismissedUrls.length > 0
            ? `<button type="button" class="btn btn-sm btn-ghost" id="inbox-clear-dismissed-btn">숨긴 공고 복구 (${dismissedUrls.length})</button>`
            : ''
        }
      </div>
    </section>

    ${
      inboxRuntime.showLogs && logs.length > 0
        ? `
          <section class="inbox-log-panel" aria-label="최근 수집 로그">
            ${logs
              .map(
                (log) => `
                  <div class="inbox-log-row">
                    <span>
                      <strong style="color:${log.status === 'ok' ? 'var(--success-text)' : log.status === 'skipped' ? 'var(--warning-text)' : 'var(--danger-text)'};">
                        [${escapeHtml(String(log.status || '').toUpperCase())}]
                      </strong>
                      ${escapeHtml(log.sourceName)}
                    </span>
                    <span class="text-muted">${escapeHtml(log.message)}</span>
                  </div>
                `
              )
              .join('')}
          </section>
        `
        : ''
    }

    ${
      inboxRuntime.showPortals
        ? `
          <!-- 공식 채용 사이트 20곳 바로가기 & 연동 현황 (아코디언 펼침) -->
          <section class="quick-add-card" style="padding:12px 16px;" aria-label="공식 채용 사이트 바로가기">
            <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; margin-bottom:8px;">
              <div>
                <strong style="font-size:13.5px;">🌐 공식 채용 사이트 및 대학 게시판 바로가기 (${OFFICIAL_PORTALS.length}곳)</strong>
                <span class="text-muted" style="font-size:11.5px; margin-left:6px;">
                  <strong style="color:var(--accent-text);">⚡ 파란색 7곳</strong>(상명대·공주대·백석대·사람인·잡알리오·원티드·진학프로)은 실시간 자동 수집 연동 중입니다.
                </span>
              </div>
            </div>
            <div class="spec-chip-list">
              ${OFFICIAL_PORTALS.map(
                (p) => `
                  <a
                    href="${escapeHtml(p.url)}"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="copy-chip ${p.auto ? 'copy-chip--accent' : ''}"
                    title="${p.auto ? `${p.name} — 자동 수집 연동됨 (새 탭에서 열기)` : `${p.name} 공식 사이트 열기`}"
                  >
                    <span>${p.auto ? '⚡ ' : ''}${escapeHtml(p.name)} ↗</span>
                  </a>
                `
              ).join('')}
            </div>
          </section>
        `
        : ''
    }

    ${
      inboxRuntime.showQuickAdd
        ? `
          <!-- 보조 입력기: URL 빠른 등록 퀵 폼 (아코디언 펼침) -->
          <section class="quick-add-card" aria-label="URL 빠른 등록 보조 입력기">
            <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;">
              <div>
                <strong style="font-size:14px;">🔗 URL 빠른 등록 (보조 입력기)</strong>
                <span class="text-muted" style="font-size:12px; margin-left:6px;">
                  크롤링이 막힌 채용 포털 공고 URL을 붙여넣어 제목을 자동 파싱하거나 직접 입력해 추가하세요.
                </span>
              </div>
            </div>

            <form id="inbox-quick-add-form">
              <div class="quick-add-grid">
                <div style="display:flex; gap:6px;">
                  <input
                    type="url"
                    class="input"
                    id="quick-url-input"
                    placeholder="채용 공고 URL 붙여넣기 (https://...)"
                    required
                  />
                  <button type="button" class="btn btn-sm" id="quick-parse-url-btn" title="URL에서 페이지 제목과 기관명을 임시 파싱합니다.">
                    자동 파싱
                  </button>
                </div>

                <input
                  type="text"
                  class="input"
                  id="quick-org-input"
                  placeholder="기관 / 기업명 (예: 상명대학교)"
                  required
                />

                <input
                  type="text"
                  class="input"
                  id="quick-title-input"
                  placeholder="공고 제목 (예: 2027 정규직 행정직원 채용)"
                  required
                />
              </div>

              <div class="quick-add-subgrid">
                <select class="select" id="quick-category-select" aria-label="회사 유형 분류">
                  ${COMPANY_TYPES.map(
                    (t) =>
                      `<option value="${escapeHtml(t.id)}" ${t.id === '대학교·교육' ? 'selected' : ''}>유형: ${escapeHtml(t.label)}</option>`
                  ).join('')}
                </select>

                <select class="select" id="quick-region-select" aria-label="근무 지역 권역">
                  <option value="천안/충청">지역: 천안/충청 (충청권)</option>
                  <option value="서울/수도권">지역: 서울/경기/인천 (수도권)</option>
                </select>

                <select class="select" id="quick-lang-select" aria-label="어학 상태">
                  <option value="어학 무관">어학: 어학 무관</option>
                  <option value="확인필요" selected>어학: 확인필요</option>
                  <option value="조건 있음">어학: 조건 있음</option>
                </select>

                <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
                  <select class="select" id="quick-emp-select" aria-label="고용 형태" style="width:128px;">
                    <option value="정규직">고용: 정규직</option>
                    <option value="채용형 인턴">고용: 채용형 인턴</option>
                    <option value="계약직">고용: 계약직</option>
                    <option value="인턴">고용: 인턴</option>
                    <option value="확인필요" selected>고용: 확인필요</option>
                  </select>
                  <input type="date" class="input mono" id="quick-deadline-input" aria-label="마감일(선택)" title="마감일 (선택)" style="width:132px;" />
                  <button type="submit" class="btn btn-sm" data-quick-target="inbox">인박스에 추가</button>
                  <button type="button" class="btn btn-sm btn-primary" id="quick-add-to-kanban-btn">칸반에 바로 추가</button>
                </div>
              </div>
            </form>
          </section>
        `
        : ''
    }

    <!-- 필터 바 (간편 보기 기본 ON / 상세 필터 1클릭 펼침) -->
    <section class="filter-panel" aria-label="공고 인박스 필터">
      <div class="filter-top-row">
        <div class="search-input-wrap">
          <svg class="search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="11" cy="11" r="8"></circle>
            <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
          </svg>
          <input
            type="search"
            class="input"
            id="inbox-search-input"
            placeholder="공고 제목, 기관명, 지역, 매칭 키워드 검색..."
            value="${escapeHtml(inboxRuntime.searchQuery)}"
          />
        </div>

        <button
          type="button"
          class="btn btn-sm ${inboxRuntime.careerFilter === '신입' ? 'btn-primary' : ''}"
          data-career-filter="신입"
          title="신입 모집 공고만 모아봅니다."
        >
          🎓 신입 (${rookieCount})
        </button>

        <button
          type="button"
          class="btn btn-sm ${inboxRuntime.careerFilter === '인턴' ? 'btn-primary' : ''}"
          data-career-filter="인턴"
          title="채용형·체험형 인턴 모집 공고만 모아봅니다."
        >
          🌱 인턴 (${internCount})
        </button>

        <button
          type="button"
          class="btn btn-sm ${inboxRuntime.careerFilter === '신입+인턴' ? 'btn-primary' : ''}"
          data-career-filter="신입+인턴"
          title="경력무관을 제외하고 신입과 인턴 공고만 함께 모아봅니다."
        >
          ✨ 신입+인턴 (${rookieOrInternCount})
        </button>

        <button
          type="button"
          class="btn btn-sm ${inboxRuntime.careerFilter === '경력무관' ? 'btn-primary' : ''}"
          data-career-filter="경력무관"
          title="경력무관 모집 공고만 모아봅니다."
        >
          🔓 경력무관 (${noExpReqCount})
        </button>

        <button
          type="button"
          class="btn btn-sm ${inboxRuntime.bookmarkedOnly ? 'btn-primary' : ''}"
          id="inbox-bookmarked-only-btn"
          title="⭐ 찜해둔 관심 공고만 모아봅니다."
        >
          ⭐ 찜만 (${bookmarkedCount})
        </button>

        <button
          type="button"
          class="btn btn-sm ${!inboxRuntime.simpleMode ? 'btn-soft-accent' : ''}"
          id="inbox-toggle-simple-btn"
          title="회사 유형(11종)·고용 형태(5종)·지역·정렬 상세 필터를 펼치거나 접습니다."
        >
          ${inboxRuntime.simpleMode ? '⚙ 상세 필터 펼치기 ▾' : '✨ 간편 보기로 접기 ▴'}
        </button>

        ${
          !inboxRuntime.simpleMode
            ? `
              <select class="select" id="inbox-sort-select" style="width:auto; padding:5px 9px; font-size:12px;" aria-label="정렬 기준">
                <option value="score_desc" ${inboxRuntime.sortBy === 'score_desc' ? 'selected' : ''}>정렬: 추천 점수순</option>
                <option value="dday_asc" ${inboxRuntime.sortBy === 'dday_asc' ? 'selected' : ''}>정렬: 마감 임박순 (D-Day)</option>
                <option value="posted_desc" ${inboxRuntime.sortBy === 'posted_desc' ? 'selected' : ''}>정렬: 최신 게시순</option>
              </select>

              <button
                type="button"
                class="btn btn-sm ${inboxRuntime.newOnly ? 'btn-primary' : ''}"
                id="inbox-new-only-btn"
                title="직전 수집 대비 새로 추가된 공고만 모아봅니다."
              >
                ✨ NEW만 (${newCount})
              </button>

              <button
                type="button"
                class="btn btn-sm ${inboxRuntime.hideDispatch ? 'btn-primary' : ''}"
                id="inbox-hide-dispatch-btn"
                title="파견직·도급·아르바이트 공고를 목록에서 제외합니다."
              >
                파견·알바 제외 (${dispatchCount})
              </button>

              <button
                type="button"
                class="btn btn-sm ${inboxRuntime.hideExpired ? 'btn-primary' : ''}"
                id="inbox-hide-expired-btn"
                title="마감일이 지난 공고를 숨깁니다."
              >
                마감 숨김 (${expiredCount})
              </button>

              <button
                type="button"
                class="btn btn-sm ${inboxRuntime.hideImported ? 'btn-primary' : ''}"
                id="inbox-hide-imported-btn"
              >
                이관됨 숨기기
              </button>
            `
            : ''
        }
      </div>

      ${
        !inboxRuntime.simpleMode
          ? `
            <div class="filter-group-row">
              <span class="filter-group-label">회사 유형</span>
              <div class="filter-pill-list">
                ${INBOX_FILTERS.map(
                  (f) => `
                    <button
                      type="button"
                      class="filter-pill ${inboxRuntime.filter === f.id ? 'active' : ''}"
                      data-inbox-filter="${f.id}"
                    >
                      ${escapeHtml(f.label)} <span class="filter-pill-count">${countByFilter(f.id)}</span>
                    </button>
                  `
                ).join('')}
              </div>
            </div>

            <div class="filter-group-row">
              <span class="filter-group-label">고용 형태</span>
              <div class="filter-pill-list">
                ${EMP_FILTERS.map(
                  (ef) => `
                    <button
                      type="button"
                      class="filter-pill ${inboxRuntime.empFilter === ef.id ? 'active' : ''}"
                      data-inbox-emp="${escapeHtml(ef.id)}"
                    >
                      ${escapeHtml(ef.label)} <span class="filter-pill-count">${countByEmp(ef.id)}</span>
                    </button>
                  `
                ).join('')}
              </div>
            </div>

            <div class="filter-group-row">
              <span class="filter-group-label">지역 권역</span>
              <div class="filter-pill-list">
                ${REGION_FILTERS.map(
                  (rf) => `
                    <button
                      type="button"
                      class="filter-pill filter-pill--tag ${inboxRuntime.regionFilter === rf.id ? 'active' : ''}"
                      data-inbox-region="${rf.id}"
                    >
                      ${escapeHtml(rf.label)} <span class="filter-pill-count">${countByRegion(rf.id)}</span>
                    </button>
                  `
                ).join('')}
              </div>
            </div>
          `
          : ''
      }

      <!-- 업그레이드 3: 내 맞춤 필터 프리셋 -->
      <div class="preset-bar" aria-label="내 맞춤 필터 프리셋">
        <span class="filter-group-label" style="width:auto;">🔖 맞춤 프리셋</span>
        ${presets
          .map(
            (p) => `
              <span class="preset-chip">
                <button
                  type="button"
                  style="border:none; background:transparent; color:inherit; font:inherit; padding:0;"
                  data-apply-preset="${escapeHtml(p.id)}"
                  title="클릭하여 [${escapeHtml(p.name)}] 조건을 한 번에 적용"
                >
                  ${escapeHtml(p.name)}
                </button>
                <button
                  type="button"
                  class="preset-chip-del"
                  data-delete-preset="${escapeHtml(p.id)}"
                  title="프리셋 삭제"
                  aria-label="프리셋 삭제"
                >×</button>
              </span>
            `
          )
          .join('')}
        <button type="button" class="btn btn-sm btn-ghost" id="inbox-save-preset-btn" style="font-size:11.5px; padding:3px 8px;">
          + 현재 조건 저장
        </button>
        ${
          inboxRuntime.filter !== 'ALL' ||
          inboxRuntime.empFilter !== 'ALL' ||
          inboxRuntime.regionFilter !== 'ALL' ||
          inboxRuntime.careerFilter !== 'ALL' ||
          inboxRuntime.searchQuery.trim() ||
          inboxRuntime.bookmarkedOnly ||
          inboxRuntime.newOnly
            ? `<button type="button" class="btn btn-sm btn-ghost" id="inbox-reset-all-filters-btn" style="font-size:11.5px; padding:3px 8px;">필터 초기화</button>`
            : ''
        }
      </div>
    </section>

    <!-- 공고 카드 리스트 -->
    <section id="inbox-job-list-container" aria-label="수집된 채용 공고 목록"></section>

    <!-- Milestone 6 우측 슬라이드 드로어 컨테이너 -->
    <div class="drawer-backdrop hidden" id="inbox-drawer-root"></div>
  `;

  // 이벤트 바인딩: 수집 실행
  container.querySelector('#inbox-collect-now-btn')?.addEventListener('click', () => {
    runCollect(container, false);
  });

  container.querySelector('#inbox-collect-mock-btn')?.addEventListener('click', () => {
    runCollect(container, true);
  });

  container.querySelector('#inbox-manage-sources-btn')?.addEventListener('click', () => {
    openSourcesConfigModal();
  });

  container.querySelector('#inbox-toggle-portals-btn')?.addEventListener('click', () => {
    inboxRuntime.showPortals = !inboxRuntime.showPortals;
    renderJobInboxTab(container, store.getState());
  });

  container.querySelector('#inbox-toggle-quickadd-btn')?.addEventListener('click', () => {
    inboxRuntime.showQuickAdd = !inboxRuntime.showQuickAdd;
    renderJobInboxTab(container, store.getState());
  });

  container.querySelector('#inbox-toggle-logs-btn')?.addEventListener('click', () => {
    inboxRuntime.showLogs = !inboxRuntime.showLogs;
    renderJobInboxTab(container, store.getState());
  });

  container.querySelector('#inbox-clear-dismissed-btn')?.addEventListener('click', () => {
    const ok = window.confirm(`숨김 처리한 공고 ${dismissedUrls.length}건을 다시 인박스에 표시할까요?`);
    if (!ok) return;
    store.update((draft) => {
      draft.inbox = { ...(draft.inbox || {}), dismissedUrls: [] };
    });
    showToast('숨긴 공고 목록을 초기화했습니다.', 'success');
  });

  // URL 빠른 등록: 자동 파싱
  container.querySelector('#quick-parse-url-btn')?.addEventListener('click', async () => {
    const urlInput = container.querySelector('#quick-url-input');
    const orgInput = container.querySelector('#quick-org-input');
    const titleInput = container.querySelector('#quick-title-input');
    const url = urlInput.value.trim();
    if (!url) {
      showToast('먼저 채용 공고 URL을 입력해 주세요.', 'warning');
      return;
    }
    const btn = container.querySelector('#quick-parse-url-btn');
    btn.disabled = true;
    btn.textContent = '파싱 중...';
    try {
      const res = await fetch('/api/parse-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
      });
      const data = await res.json();
      if (data.title && !titleInput.value.trim()) titleInput.value = data.title;
      if (data.organization && !orgInput.value.trim()) orgInput.value = data.organization;
      if (data.ok && data.title) {
        showToast('페이지 제목과 기관명을 자동으로 불러왔습니다.', 'success');
      } else {
        showToast(data.warning || '제목 자동 파싱이 제한되어 직접 입력해 주세요.', 'warning', 3600);
      }
    } catch {
      showToast('URL 자동 파싱에 실패했습니다. 제목과 기관명을 직접 입력해 주세요.', 'warning');
    } finally {
      btn.disabled = false;
      btn.textContent = '자동 파싱';
    }
  });

  const buildQuickItemFromForm = () => {
    const url = container.querySelector('#quick-url-input').value.trim();
    const org = container.querySelector('#quick-org-input').value.trim();
    const title = container.querySelector('#quick-title-input').value.trim();
    const category = container.querySelector('#quick-category-select').value;
    const region = container.querySelector('#quick-region-select')?.value || '천안/충청';
    const languageStatus = container.querySelector('#quick-lang-select').value;
    const employmentType = container.querySelector('#quick-emp-select')?.value || '확인필요';
    const deadline = container.querySelector('#quick-deadline-input').value.trim();
    if (!url || !org || !title) {
      showToast('URL, 기관/기업명, 공고 제목을 모두 입력해 주세요.', 'warning');
      return null;
    }
    const recommendedTracks =
      category === '대학교·교육' || category === '대학교' || category === '대학 교직원'
        ? ['대학 교직원', '일반행정/경영지원']
        : ['대기업', '중견기업', '외국계기업', '금융기관', '강소기업', '스타트업/벤처', '중소기업', '사기업'].includes(category)
          ? ['일반행정/경영지원', '마케팅', '영업관리']
          : ['일반행정/경영지원'];

    return {
      id: generateId('manual'),
      title,
      organization: org,
      url,
      sourceId: 'manual-quick-add',
      sourceName: 'URL 빠른 등록',
      category,
      companyType: category,
      employmentType,
      region,
      regionGroup: region.includes('수도권') ? '수도권' : '충청권',
      postedDate: new Date().toISOString().slice(0, 10),
      deadline,
      languageStatus,
      matchedLanguageKeywords: languageStatus === '조건 있음' ? ['어학성적'] : [],
      matchedRegions: region.includes('수도권') ? ['서울', '수도권'] : ['천안', '충청'],
      matchedKeywords: [],
      recommendedTracks,
      matchScore: 3,
      snippet: '사용자가 URL 빠른 등록으로 추가한 공고입니다.',
      collectedAt: new Date().toISOString(),
    };
  };

  container.querySelector('#inbox-quick-add-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const item = buildQuickItemFromForm();
    if (!item) return;

    store.update((draft) => {
      draft.inbox = draft.inbox || { dismissedUrls: [], importedUrls: [], manualItems: [] };
      draft.inbox.dismissedUrls = (draft.inbox.dismissedUrls || []).filter((u) => u !== item.url);
      draft.inbox.manualItems = [
        item,
        ...(draft.inbox.manualItems || []).filter((m) => m.url !== item.url),
      ];
    });
    showToast(`[${item.organization}] 공고가 인박스에 추가되었습니다.`, 'success');
  });

  container.querySelector('#quick-add-to-kanban-btn')?.addEventListener('click', () => {
    const item = buildQuickItemFromForm();
    if (!item) return;

    store.update((draft) => {
      draft.inbox = draft.inbox || { dismissedUrls: [], importedUrls: [], manualItems: [] };
      draft.inbox.dismissedUrls = (draft.inbox.dismissedUrls || []).filter((u) => u !== item.url);
      draft.inbox.manualItems = [
        item,
        ...(draft.inbox.manualItems || []).filter((m) => m.url !== item.url),
      ];
    });
    importInboxJobToKanban(item);
  });

  // 필터 & 정렬 & 검색
  container.querySelector('#inbox-search-input')?.addEventListener('input', (e) => {
    inboxRuntime.searchQuery = e.target.value;
    inboxRuntime.visibleLimit = 20;
    renderInboxJobCards(container, store.getState());
  });

  container.querySelector('#inbox-sort-select')?.addEventListener('change', (e) => {
    inboxRuntime.sortBy = e.target.value;
    inboxRuntime.visibleLimit = 20;
    renderInboxJobCards(container, store.getState());
  });

  container.querySelector('#inbox-toggle-simple-btn')?.addEventListener('click', () => {
    inboxRuntime.simpleMode = !inboxRuntime.simpleMode;
    renderJobInboxTab(container, store.getState());
  });

  container.querySelectorAll('[data-career-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-career-filter') || 'ALL';
      inboxRuntime.careerFilter = inboxRuntime.careerFilter === target ? 'ALL' : target;
      inboxRuntime.visibleLimit = 20;
      renderJobInboxTab(container, store.getState());
    });
  });

  container.querySelector('#inbox-bookmarked-only-btn')?.addEventListener('click', () => {
    inboxRuntime.bookmarkedOnly = !inboxRuntime.bookmarkedOnly;
    inboxRuntime.visibleLimit = 20;
    renderJobInboxTab(container, store.getState());
  });

  container.querySelector('#inbox-new-only-btn')?.addEventListener('click', () => {
    inboxRuntime.newOnly = !inboxRuntime.newOnly;
    inboxRuntime.visibleLimit = 20;
    renderJobInboxTab(container, store.getState());
  });

  container.querySelector('#inbox-hide-dispatch-btn')?.addEventListener('click', () => {
    inboxRuntime.hideDispatch = !inboxRuntime.hideDispatch;
    inboxRuntime.visibleLimit = 20;
    renderJobInboxTab(container, store.getState());
  });

  container.querySelector('#inbox-hide-expired-btn')?.addEventListener('click', () => {
    inboxRuntime.hideExpired = !inboxRuntime.hideExpired;
    inboxRuntime.visibleLimit = 20;
    renderJobInboxTab(container, store.getState());
  });

  container.querySelector('#inbox-hide-imported-btn')?.addEventListener('click', () => {
    inboxRuntime.hideImported = !inboxRuntime.hideImported;
    inboxRuntime.visibleLimit = 20;
    renderJobInboxTab(container, store.getState());
  });

  container.querySelectorAll('[data-inbox-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      inboxRuntime.filter = btn.getAttribute('data-inbox-filter') || 'ALL';
      inboxRuntime.visibleLimit = 20;
      renderJobInboxTab(container, store.getState());
    });
  });

  container.querySelectorAll('[data-inbox-emp]').forEach((btn) => {
    btn.addEventListener('click', () => {
      inboxRuntime.empFilter = btn.getAttribute('data-inbox-emp') || 'ALL';
      inboxRuntime.visibleLimit = 20;
      renderJobInboxTab(container, store.getState());
    });
  });

  container.querySelectorAll('[data-inbox-region]').forEach((btn) => {
    btn.addEventListener('click', () => {
      inboxRuntime.regionFilter = btn.getAttribute('data-inbox-region') || 'ALL';
      inboxRuntime.visibleLimit = 20;
      renderJobInboxTab(container, store.getState());
    });
  });

  // 맞춤 필터 프리셋 적용 / 저장 / 삭제 / 초기화
  container.querySelectorAll('[data-apply-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const pid = btn.getAttribute('data-apply-preset');
      const preset = getEffectivePresets(store.getState()).find((p) => p.id === pid);
      if (!preset) return;
      inboxRuntime.filter = preset.filter || 'ALL';
      inboxRuntime.empFilter = preset.empFilter || 'ALL';
      inboxRuntime.regionFilter = preset.regionFilter || 'ALL';
      inboxRuntime.careerFilter = preset.careerFilter || 'ALL';
      inboxRuntime.searchQuery = preset.searchQuery || '';
      inboxRuntime.bookmarkedOnly = Boolean(preset.bookmarkedOnly);
      inboxRuntime.newOnly = Boolean(preset.newOnly);
      inboxRuntime.visibleLimit = 20;
      renderJobInboxTab(container, store.getState());
      showToast(`프리셋 적용됨: [${preset.name}]`, 'success', 2000);
    });
  });

  container.querySelectorAll('[data-delete-preset]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const pid = btn.getAttribute('data-delete-preset');
      store.update((draft) => {
        draft.inbox = draft.inbox || {};
        const cur = Array.isArray(draft.inbox.savedPresets)
          ? draft.inbox.savedPresets
          : structuredClone(DEFAULT_INBOX_PRESETS);
        draft.inbox.savedPresets = cur.filter((p) => p.id !== pid);
      });
      showToast('맞춤 필터 프리셋을 삭제했습니다.');
    });
  });

  container.querySelector('#inbox-save-preset-btn')?.addEventListener('click', () => {
    const suggestedName = [
      inboxRuntime.regionFilter === 'CHUNGCHEONG'
        ? '충청권'
        : inboxRuntime.regionFilter === 'METRO'
          ? '수도권'
          : '',
      inboxRuntime.filter.startsWith('TYPE:') ? inboxRuntime.filter.slice(5) : '',
      inboxRuntime.empFilter !== 'ALL' ? inboxRuntime.empFilter : '',
      inboxRuntime.careerFilter !== 'ALL' ? inboxRuntime.careerFilter : '',
      inboxRuntime.bookmarkedOnly ? '찜목록' : '',
    ]
      .filter(Boolean)
      .join(' ');
    const name = window.prompt(
      '현재 선택한 필터 조건을 저장할 프리셋 이름을 입력하세요:',
      suggestedName || '내 맞춤 필터'
    );
    if (!name || !name.trim()) return;
    const newPreset = {
      id: generateId('preset'),
      name: name.trim(),
      filter: inboxRuntime.filter,
      empFilter: inboxRuntime.empFilter,
      regionFilter: inboxRuntime.regionFilter,
      careerFilter: inboxRuntime.careerFilter,
      searchQuery: inboxRuntime.searchQuery.trim(),
      bookmarkedOnly: inboxRuntime.bookmarkedOnly,
      newOnly: inboxRuntime.newOnly,
    };
    store.update((draft) => {
      draft.inbox = draft.inbox || {};
      const cur = Array.isArray(draft.inbox.savedPresets)
        ? draft.inbox.savedPresets
        : structuredClone(DEFAULT_INBOX_PRESETS);
      draft.inbox.savedPresets = [...cur, newPreset];
    });
    showToast(`맞춤 프리셋 저장됨: [${newPreset.name}]`, 'success');
  });

  container.querySelector('#inbox-reset-all-filters-btn')?.addEventListener('click', () => {
    inboxRuntime.filter = 'ALL';
    inboxRuntime.empFilter = 'ALL';
    inboxRuntime.regionFilter = 'ALL';
    inboxRuntime.searchQuery = '';
    inboxRuntime.bookmarkedOnly = false;
    inboxRuntime.newOnly = false;
    inboxRuntime.careerFilter = 'ALL';
    inboxRuntime.visibleLimit = 20;
    renderJobInboxTab(container, store.getState());
  });

  renderInboxJobCards(container, state);

  // 열려 있는 드로어가 있으면 상태 유지하며 재렌더
  if (inboxRuntime.activeDrawerJob) {
    renderMatchDrawer(container, inboxRuntime.activeDrawerJob, store.getState(), false);
  }
}

/** 인박스 공고 카드 영역만 렌더링 */
function renderInboxJobCards(container, state) {
  const listWrap = container.querySelector('#inbox-job-list-container');
  if (!listWrap) return;

  const jobs = getFilteredInboxJobs(state);
  const dupNoticeMap = buildDuplicateNoticeMap(jobs, state);
  const shownJobs = jobs.slice(0, inboxRuntime.visibleLimit);
  const remainingCount = Math.max(0, jobs.length - shownJobs.length);

  if (jobs.length === 0) {
    listWrap.innerHTML = `
      <div class="empty-state-box">
        표시할 채용 공고가 없습니다.<br/>
        필터 조건(파견·마감·NEW 등)을 조정하거나 상단의 <strong>↻ 지금 공고 수집</strong> 버튼을 눌러보세요.
      </div>
    `;
    return;
  }

  const isListView = inboxRuntime.viewMode === 'list';
  const activeGroupBy =
    inboxRuntime.groupBy === 'companyType' && inboxRuntime.filter.startsWith('TYPE:')
      ? 'none'
      : inboxRuntime.groupBy === 'employmentType' && inboxRuntime.empFilter !== 'ALL'
        ? 'none'
        : inboxRuntime.groupBy;

  /** 공고 1건을 리스트 행 HTML로 변환 */
  const renderSingleListRow = (job) => {
    const imported = isJobImported(job, state);
    const bookmarked = isJobBookmarked(job, state);
    const linkedCard = findLinkedKanbanCard(job, state);
    const pinnedCount = (linkedCard?.pinnedExperienceIds || []).length;
    const dday = job.deadline ? calcDDay(job.deadline) : null;
    const langSt = getNormalizedLangStatus(job);
    const jobKey = job.url || job.id;
    const dupNotice = dupNoticeMap.get(jobKey) || '';
    const companyType = getCompanyType(job);
    const empType = getEmploymentType(job);
    const regionDisplay = job.region || getNormalizedRegionGroup(job);

    return `
      <div class="inbox-list-row ${imported ? 'imported' : ''}" data-open-drawer-key="${escapeHtml(jobKey)}">
        <div class="inbox-list-main">
          <div class="inbox-list-top">
            <span class="inbox-card-org">${escapeHtml(job.organization)}</span>
            <span class="type-pill type-pill--${getCompanyTypeSlug(companyType)}">${escapeHtml(companyType)}</span>
            ${
              empType !== '확인필요'
                ? `<span class="emp-pill emp-pill--${getEmploymentTypeSlug(empType)}">${escapeHtml(empType)}</span>`
                : ''
            }
            <span class="mini-badge">${escapeHtml(getCareerLevel(job))}</span>
            ${job.isNew ? `<span class="mini-badge lang-badge--preferred" style="font-weight:800;">NEW</span>` : ''}
            ${imported ? `<span class="mini-badge lang-badge--none">✓ 이관됨</span>` : ''}
            ${pinnedCount > 0 ? `<span class="mini-badge" style="color:var(--accent-text); border-color:var(--accent-border);">📌 ${pinnedCount}</span>` : ''}
            ${dupNotice ? `<span class="mini-badge lang-badge--preferred" title="${escapeHtml(dupNotice)}">⚠ 중복</span>` : ''}
          </div>
          <div class="inbox-list-title">${escapeHtml(job.title)}</div>
          <div class="inbox-meta-line">
            <span>${escapeHtml(regionDisplay)}</span>
            ${
              langSt !== '확인필요'
                ? `<span>·</span><span style="color:${langSt === '어학 무관' ? 'var(--success-text)' : 'var(--danger-text)'}; font-weight:700;">${escapeHtml(langSt)}</span>`
                : `<span>·</span><span>어학 확인필요</span>`
            }
            <span>·</span>
            <span>${escapeHtml((job.recommendedTracks || []).slice(0, 2).join('/')) || '일반'}</span>
            <span>·</span>
            <span class="mono">추천 ${job.matchScore ?? 0}점</span>
          </div>
        </div>

        <div class="inbox-list-right">
          ${
            job.deadline
              ? `<span class="dday-badge ${dday?.isUrgent ? 'dday-badge--urgent' : dday?.isExpired ? 'dday-badge--expired' : 'dday-badge--normal'}" title="마감일: ${escapeHtml(job.deadline)}">${escapeHtml(dday?.label || job.deadline)}</span>`
              : `<span class="text-muted mono" style="font-size:11px;">상시/미정</span>`
          }
          <button
            type="button"
            class="bookmark-btn ${bookmarked ? 'is-active' : ''}"
            data-bookmark-url="${escapeHtml(job.url)}"
            title="${bookmarked ? '찜 해제' : '관심 공고 찜하기'}"
          >
            ${bookmarked ? '★' : '☆'}
          </button>
          <button
            type="button"
            class="btn btn-sm btn-primary"
            data-oneclick-job-key="${escapeHtml(jobKey)}"
            title="STAR TOP 3 매칭 · 칸반 등록 · 서류 체크리스트 · 자소서 초안까지 1번에 자동 준비!"
          >
            ⚡ 원클릭 준비
          </button>
          <button type="button" class="btn btn-sm btn-soft-accent" data-match-btn-key="${escapeHtml(jobKey)}" title="STAR TOP 3 매칭 드로어 열기">
            🎯 매칭
          </button>
          ${
            imported
              ? `<button type="button" class="btn btn-sm" data-goto-kanban="true">칸반 →</button>`
              : `<button type="button" class="btn btn-sm" data-import-job-key="${escapeHtml(jobKey)}">+ 칸반</button>`
          }
          <a href="${escapeHtml(job.url)}" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-ghost" title="원문 공고 열기">↗</a>
          <button type="button" class="btn btn-sm btn-ghost" data-dismiss-url="${escapeHtml(job.url)}" title="숨기기">✕</button>
        </div>
      </div>
    `;
  };

  /** 공고 1건을 카드 HTML로 변환 */
  const renderSingleCard = (job) => {
    const imported = isJobImported(job, state);
    const bookmarked = isJobBookmarked(job, state);
    const linkedCard = findLinkedKanbanCard(job, state);
    const pinnedCount = (linkedCard?.pinnedExperienceIds || []).length;
    const dday = job.deadline ? calcDDay(job.deadline) : null;
    const langSt = getNormalizedLangStatus(job);
    const langBadgeCls =
      langSt === '어학 무관'
        ? 'lang-badge--none'
        : langSt === '조건 있음'
          ? 'lang-badge--required'
          : '';

    const jobKey = job.url || job.id;
    const dupNotice = dupNoticeMap.get(jobKey) || '';
    const companyType = getCompanyType(job);
    const empType = getEmploymentType(job);
    const regGroup = getNormalizedRegionGroup(job);
    const cleanSnip = cleanSnippetDisplay(job.snippet);

    return `
      <article class="inbox-job-card clickable ${imported ? 'imported' : ''}" data-open-drawer-key="${escapeHtml(jobKey)}">
        <div class="inbox-card-head">
          <div style="min-width:0; flex:1;">
            <div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap;">
              <span class="inbox-card-org">${escapeHtml(job.organization)}</span>
              <span class="type-pill type-pill--${getCompanyTypeSlug(companyType)}">${escapeHtml(companyType)}</span>
              ${
                empType !== '확인필요'
                  ? `<span class="emp-pill emp-pill--${getEmploymentTypeSlug(empType)}">${escapeHtml(empType)}</span>`
                  : ''
              }
              <span class="mini-badge">${escapeHtml(getCareerLevel(job))}</span>
              <span class="text-muted" style="font-size:11px;">· ${escapeHtml(job.region || regGroup)}</span>
            </div>
            <h3 class="inbox-card-title">${escapeHtml(job.title)}</h3>
          </div>
          <div style="display:flex; gap:4px; flex-shrink:0; flex-wrap:wrap; justify-content:flex-end; align-items:center;">
            ${
              job.isNew
                ? `<span class="mini-badge lang-badge--preferred" style="font-weight:800;">NEW</span>`
                : ''
            }
            ${
              imported
                ? `<span class="mini-badge lang-badge--none">✓ 이관됨</span>`
                : ''
            }
            ${
              job.deadline
                ? `<span class="dday-badge ${dday?.isUrgent ? 'dday-badge--urgent' : dday?.isExpired ? 'dday-badge--expired' : 'dday-badge--normal'}">${escapeHtml(dday?.label || '')}</span>`
                : ''
            }
          </div>
        </div>

        <div class="inbox-meta-line">
          ${
            langSt !== '확인필요'
              ? `<span class="mini-badge ${langBadgeCls}">어학: ${escapeHtml(langSt)}</span>`
              : `<span>어학 확인필요</span>`
          }
          ${
            dupNotice
              ? `<span class="mini-badge lang-badge--preferred" title="${escapeHtml(dupNotice)}">⚠ 중복 의심</span>`
              : ''
          }
          ${
            pinnedCount > 0
              ? `<span class="mini-badge" style="color:var(--accent-text); border-color:var(--accent-border);">📌 STAR ${pinnedCount}건</span>`
              : ''
          }
          <span>${escapeHtml((job.recommendedTracks || []).join(' · ')) || '일반행정'}</span>
          <span class="mono">· 추천 ${job.matchScore ?? 0}점</span>
          ${
            (job.matchedKeywords || []).length > 0
              ? `<span>· ${(job.matchedKeywords || []).slice(0, 2).map((kw) => `#${escapeHtml(kw)}`).join(' ')}</span>`
              : ''
          }
        </div>

        ${cleanSnip ? `<div class="inbox-card-snippet inbox-card-snippet--single">${escapeHtml(cleanSnip)}</div>` : ''}

        <div class="inbox-card-dates">
          <span>출처: ${escapeHtml(job.sourceName)}</span>
          ${job.postedDate ? `<span>게시 ${escapeHtml(job.postedDate)}</span>` : ''}
          ${
            job.deadline
              ? `<span style="color:${dday?.isUrgent ? 'var(--danger)' : 'var(--text-secondary)'}; font-weight:${dday?.isUrgent ? '700' : '500'};">마감 ${escapeHtml(job.deadline)}</span>`
              : ''
          }
        </div>

        <div class="inbox-card-actions">
                  <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
                    <button
                      type="button"
                      class="bookmark-btn ${bookmarked ? 'is-active' : ''}"
                      data-bookmark-url="${escapeHtml(job.url)}"
                      title="${bookmarked ? '찜 해제' : '관심 공고 찜하기'}"
                    >
                      ${bookmarked ? '★' : '☆'}
                    </button>
                    <button
                      type="button"
                      class="btn btn-sm btn-primary"
                      data-oneclick-job-key="${escapeHtml(jobKey)}"
                      title="STAR TOP 3 매칭 · 칸반 등록 · 서류 체크리스트 · 자소서 초안까지 1번에 자동 준비!"
                    >
                      ⚡ 원클릭 지원 준비
                    </button>
                    <button type="button" class="btn btn-sm btn-soft-accent" data-match-btn-key="${escapeHtml(jobKey)}">
              🎯 STAR 매칭
            </button>
            ${
              imported
                ? `<button type="button" class="btn btn-sm" data-goto-kanban="true">칸반 보기 →</button>`
                : `<button type="button" class="btn btn-sm" data-import-job-key="${escapeHtml(jobKey)}">+ 칸반 추가</button>`
            }
            <a
              href="${escapeHtml(job.url)}"
              target="_blank"
              rel="noopener noreferrer"
              class="btn btn-sm btn-ghost"
            >
              원문 ↗
            </a>
          </div>

          <button
            type="button"
            class="btn btn-sm btn-ghost"
            data-dismiss-url="${escapeHtml(job.url)}"
            title="숨김 처리하면 다음 수집 이후에도 다시 나타나지 않습니다."
          >
            숨기기
          </button>
        </div>
      </article>
    `;
  };

  const renderJobCollection = (items) =>
    isListView
      ? `<div class="inbox-list-view">${items.map(renderSingleListRow).join('')}</div>`
      : `<div class="inbox-job-grid">${items.map(renderSingleCard).join('')}</div>`;

  const groupSummaryLabel =
    activeGroupBy === 'companyType'
      ? `필터 결과 <strong class="mono" style="color:var(--text-primary);">${jobs.length}</strong>건을 <strong>회사 유형별</strong>로 정리했습니다.`
      : activeGroupBy === 'employmentType'
        ? `필터 결과 <strong class="mono" style="color:var(--text-primary);">${jobs.length}</strong>건을 <strong>고용 형태별(정규직·채용형 인턴·계약직)</strong>로 정리했습니다.`
        : `필터 결과 <strong class="mono" style="color:var(--text-primary);">${jobs.length}</strong>건 중 <strong class="mono" style="color:var(--text-primary);">${shownJobs.length}</strong>건 표시${remainingCount > 0 ? ` · 하단 [더 보기]로 ${remainingCount}건 추가 로드` : ''}`;

  const toolbarHtml = `
    <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; margin-bottom:12px;">
      <div style="font-size:12px; color:var(--text-muted);">${groupSummaryLabel}</div>
      <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
        <div class="segmented-tabs" role="tablist" aria-label="공고 그룹 정리 기준">
          <button
            type="button"
            role="tab"
            aria-selected="${inboxRuntime.groupBy === 'companyType'}"
            class="segmented-tab ${inboxRuntime.groupBy === 'companyType' ? 'active' : ''}"
            data-inbox-groupby="companyType"
            style="padding:4px 9px;"
          >
            📂 회사 유형별
          </button>
          <button
            type="button"
            role="tab"
            aria-selected="${inboxRuntime.groupBy === 'employmentType'}"
            class="segmented-tab ${inboxRuntime.groupBy === 'employmentType' ? 'active' : ''}"
            data-inbox-groupby="employmentType"
            style="padding:4px 9px;"
          >
            📋 고용형태별
          </button>
          <button
            type="button"
            role="tab"
            aria-selected="${inboxRuntime.groupBy === 'none'}"
            class="segmented-tab ${inboxRuntime.groupBy === 'none' ? 'active' : ''}"
            data-inbox-groupby="none"
            style="padding:4px 9px;"
          >
            통합
          </button>
        </div>

        <div class="segmented-tabs" role="tablist" aria-label="공고 목록 보기 방식">
          <button
            type="button"
            role="tab"
            aria-selected="${!isListView}"
            class="segmented-tab ${!isListView ? 'active' : ''}"
            data-inbox-view="card"
            style="padding:4px 10px;"
          >
            ▦ 카드 뷰
          </button>
          <button
            type="button"
            role="tab"
            aria-selected="${isListView}"
            class="segmented-tab ${isListView ? 'active' : ''}"
            data-inbox-view="list"
            style="padding:4px 10px;"
          >
            ☰ 컴팩트 리스트
          </button>
        </div>
      </div>
    </div>
  `;

  let bodyHtml = '';
  if (activeGroupBy === 'companyType' || activeGroupBy === 'employmentType') {
    const isByEmp = activeGroupBy === 'employmentType';
    const metaList = isByEmp ? EMPLOYMENT_TYPES : COMPANY_TYPES;
    const getBucketId = isByEmp ? getEmploymentType : getCompanyType;
    const keyPrefix = isByEmp ? 'emp:' : 'comp:';

    const groupedBuckets = metaList
      .map((meta) => ({
        meta,
        items: jobs.filter((j) => getBucketId(j) === meta.id),
      }))
      .filter((b) => b.items.length > 0);

    const summaryStripHtml = `
      <div class="type-summary-strip" aria-label="${isByEmp ? '고용형태별' : '회사 유형별'} 공고 요약">
        ${metaList
          .map((meta) => {
            const cnt = jobs.filter((j) => getBucketId(j) === meta.id).length;
            return `
              <button
                type="button"
                class="type-summary-chip ${cnt === 0 ? 'is-zero' : ''}"
                data-jump-group="${escapeHtml(meta.id)}"
                data-jump-slug="${escapeHtml(meta.slug)}"
                ${cnt === 0 ? 'disabled' : ''}
              >
                <span>${meta.icon} ${escapeHtml(meta.label)}</span>
                <strong class="mono">${cnt}</strong>
              </button>
            `;
          })
          .join('')}
      </div>
    `;

    const sectionsHtml = groupedBuckets
      .map(({ meta, items }) => {
        const collapseKey = `${keyPrefix}${meta.id}`;
        const isCollapsed = inboxRuntime.collapsedGroups.has(collapseKey);
        const limit = inboxRuntime.groupLimitByType[collapseKey] || 6;
        const sliced = items.slice(0, limit);
        const left = Math.max(0, items.length - sliced.length);

        return `
          <section class="inbox-type-section" id="inbox-group-${escapeHtml(meta.slug)}" data-group-section="${escapeHtml(meta.id)}">
            <div class="inbox-type-section-header">
              <div style="display:flex; align-items:center; gap:8px;">
                <span class="inbox-type-dot" style="background:${meta.color};"></span>
                <strong style="font-size:14.5px; color:var(--text-primary);">${meta.icon} ${escapeHtml(meta.label)}</strong>
                <span class="kanban-col-count">${items.length}건</span>
              </div>
              <div style="display:flex; align-items:center; gap:6px;">
                <button type="button" class="btn btn-sm btn-ghost" data-only-group-mode="${isByEmp ? 'emp' : 'comp'}" data-only-type="${escapeHtml(meta.id)}" style="font-size:11.5px;">
                  이 유형만 보기 →
                </button>
                <button type="button" class="btn btn-sm btn-ghost" data-toggle-group-collapse="${escapeHtml(collapseKey)}" style="font-size:11.5px;">
                  ${isCollapsed ? '펼치기 ▾' : '접기 ▴'}
                </button>
              </div>
            </div>
            ${
              !isCollapsed
                ? `
                  <div class="inbox-type-section-body">
                    ${renderJobCollection(sliced)}
                    ${
                      left > 0
                        ? `
                          <div style="display:flex; justify-content:center; gap:8px; margin-top:10px;">
                            <button type="button" class="btn btn-sm" data-group-more="${escapeHtml(collapseKey)}">
                              ${escapeHtml(meta.label)} 더 보기 (+${Math.min(10, left)}건 / 남은 ${left}건)
                            </button>
                            <button type="button" class="btn btn-sm btn-ghost" data-group-all="${escapeHtml(collapseKey)}">
                              전체 ${items.length}건 펼치기
                            </button>
                          </div>
                        `
                        : ''
                    }
                  </div>
                `
                : ''
            }
          </section>
        `;
      })
      .join('');

    bodyHtml = `${summaryStripHtml}<div class="inbox-type-sections">${sectionsHtml}</div>`;
  } else {
    bodyHtml = `
      ${renderJobCollection(shownJobs)}
      ${
        remainingCount > 0
          ? `
            <div style="display:flex; justify-content:center; gap:8px; margin-top:16px;">
              <button type="button" class="btn" id="inbox-load-more-btn">
                더 보기 +20건 (남은 ${remainingCount}건)
              </button>
              <button type="button" class="btn btn-ghost" id="inbox-load-all-btn">
                전체 모두 보기 (${jobs.length}건)
              </button>
            </div>
          `
          : ''
      }
    `;
  }

  listWrap.innerHTML = `${toolbarHtml}${bodyHtml}`;

  listWrap.querySelectorAll('[data-inbox-groupby]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.getAttribute('data-inbox-groupby') || 'companyType';
      if (inboxRuntime.groupBy === next) return;
      inboxRuntime.groupBy = next;
      renderInboxJobCards(container, store.getState());
    });
  });

  listWrap.querySelectorAll('[data-jump-group]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const typeId = btn.getAttribute('data-jump-group');
      const slug = btn.getAttribute('data-jump-slug');
      if (!typeId || !slug) return;
      const prefix = activeGroupBy === 'employmentType' ? 'emp:' : 'comp:';
      const collapseKey = `${prefix}${typeId}`;
      const wasCollapsed = inboxRuntime.collapsedGroups.has(collapseKey);
      if (wasCollapsed) {
        inboxRuntime.collapsedGroups.delete(collapseKey);
        renderInboxJobCards(container, store.getState());
      }
      const sec = container.querySelector(`#inbox-group-${slug}`);
      if (sec) {
        const stickyHeader = document.getElementById('spec-header');
        const headerOffset =
          stickyHeader && stickyHeader.classList.contains('collapsed')
            ? stickyHeader.getBoundingClientRect().height + 14
            : 16;
        const targetTop = Math.max(0, window.scrollY + sec.getBoundingClientRect().top - headerOffset);
        window.scrollTo({ top: targetTop, behavior: 'smooth' });
      }
    });
  });

  listWrap.querySelectorAll('[data-only-type]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const typeId = btn.getAttribute('data-only-type');
      const mode = btn.getAttribute('data-only-group-mode');
      if (!typeId) return;
      if (mode === 'emp') {
        inboxRuntime.empFilter = typeId;
      } else {
        inboxRuntime.filter = `TYPE:${typeId}`;
      }
      inboxRuntime.visibleLimit = 20;
      renderJobInboxTab(container, store.getState());
    });
  });

  listWrap.querySelectorAll('[data-toggle-group-collapse]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const collapseKey = btn.getAttribute('data-toggle-group-collapse');
      if (!collapseKey) return;
      if (inboxRuntime.collapsedGroups.has(collapseKey)) inboxRuntime.collapsedGroups.delete(collapseKey);
      else inboxRuntime.collapsedGroups.add(collapseKey);
      renderInboxJobCards(container, store.getState());
    });
  });

  listWrap.querySelectorAll('[data-group-more]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const collapseKey = btn.getAttribute('data-group-more');
      if (!collapseKey) return;
      inboxRuntime.groupLimitByType[collapseKey] = (inboxRuntime.groupLimitByType[collapseKey] || 6) + 10;
      renderInboxJobCards(container, store.getState());
    });
  });

  listWrap.querySelectorAll('[data-group-all]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const collapseKey = btn.getAttribute('data-group-all');
      if (!collapseKey) return;
      inboxRuntime.groupLimitByType[collapseKey] = 9999;
      renderInboxJobCards(container, store.getState());
    });
  });

  listWrap.querySelectorAll('[data-inbox-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextMode = btn.getAttribute('data-inbox-view') === 'list' ? 'list' : 'card';
      if (inboxRuntime.viewMode === nextMode) return;
      inboxRuntime.viewMode = nextMode;
      renderInboxJobCards(container, store.getState());
    });
  });

  listWrap.querySelector('#inbox-load-more-btn')?.addEventListener('click', () => {
    inboxRuntime.visibleLimit += 20;
    renderInboxJobCards(container, store.getState());
  });

  listWrap.querySelector('#inbox-load-all-btn')?.addEventListener('click', () => {
    inboxRuntime.visibleLimit = jobs.length;
    renderInboxJobCards(container, store.getState());
  });

  // 카드 본체 클릭 또는 [🎯 STAR TOP 3 매칭] 클릭 -> 우측 슬라이드 드로어 열기
  const findJobByKey = (key) => jobs.find((j) => (j.url || j.id) === key);

  listWrap.querySelectorAll('[data-open-drawer-key]').forEach((cardEl) => {
    cardEl.addEventListener('click', (e) => {
      if (e.target.closest('button, a')) return;
      const key = cardEl.getAttribute('data-open-drawer-key');
      const target = findJobByKey(key);
      if (target) openMatchDrawerForJob(container, target);
    });
  });

  listWrap.querySelectorAll('[data-match-btn-key]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const key = btn.getAttribute('data-match-btn-key');
      const target = findJobByKey(key);
      if (target) openMatchDrawerForJob(container, target);
    });
  });

  // [⚡ 원클릭 지원 준비] (STAR TOP 3 매칭 + 칸반 등록 + 서류 체크리스트 + 자소서 초안 + 에디터 이동)
  listWrap.querySelectorAll('[data-oneclick-job-key]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const key = btn.getAttribute('data-oneclick-job-key');
      const target = findJobByKey(key);
      if (!target) return;
      btn.disabled = true;
      await oneClickPrepareJob(target);
      btn.disabled = false;
    });
  });

  // [+ 칸반 추가]
  listWrap.querySelectorAll('[data-import-job-key]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const key = btn.getAttribute('data-import-job-key');
      const target = findJobByKey(key);
      if (target) importInboxJobToKanban(target);
    });
  });

  // [칸반 보기]
  listWrap.querySelectorAll('[data-goto-kanban]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      store.update((draft) => {
        draft.settings.activeTab = 'kanban';
      });
    });
  });

  // [⭐ 찜하기 토글]
  listWrap.querySelectorAll('[data-bookmark-url]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const url = btn.getAttribute('data-bookmark-url');
      if (!url) return;
      let added = false;
      store.update((draft) => {
        draft.inbox = draft.inbox || {};
        const set = new Set(draft.inbox.bookmarkedUrls || []);
        if (set.has(url)) {
          set.delete(url);
          added = false;
        } else {
          set.add(url);
          added = true;
        }
        draft.inbox.bookmarkedUrls = Array.from(set);
      });
      showToast(added ? '⭐ 관심 공고에 찜했습니다.' : '찜 목록에서 해제했습니다.', added ? 'success' : 'info', 1800);
    });
  });

  // [숨기기]
  listWrap.querySelectorAll('[data-dismiss-url]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const url = btn.getAttribute('data-dismiss-url');
      if (!url) return;
      if (inboxRuntime.activeDrawerJob?.url === url) {
        inboxRuntime.activeDrawerJob = null;
      }
      store.update((draft) => {
        draft.inbox = draft.inbox || { dismissedUrls: [], importedUrls: [], manualItems: [] };
        const set = new Set(draft.inbox.dismissedUrls || []);
        set.add(url);
        draft.inbox.dismissedUrls = Array.from(set);
      });
      window.dispatchEvent(new CustomEvent('careerhub:inbox-updated'));
      showToast('공고를 숨김 처리했습니다. 다음 수집에도 다시 표시되지 않습니다.');
    });
  });
}

/** Milestone 6: 공고 상세 & STAR TOP 3 추천 슬라이드 드로어 열기 */
async function openMatchDrawerForJob(container, job) {
  await ensureMatcherRules();
  const state = store.getState();
  inboxRuntime.activeDrawerJob = job;

  // 기존에 칸반에 저장된 JD나 드래프트 복원
  const linkedCard = findLinkedKanbanCard(job, state);
  const existingJd =
    inboxRuntime.jdDraftByUrl[job.url] ??
    linkedCard?.jdText ??
    job.snippet ??
    '';
  inboxRuntime.jdDraftByUrl[job.url] = existingJd;

  renderMatchDrawer(container, job, state, true);
}

/** 드로어 내부 TOP 3 카드 목록 계산 및 렌더링 */
function renderMatchDrawer(container, job, state, resetSlots = true) {
  const drawerRoot = container.querySelector('#inbox-drawer-root');
  if (!drawerRoot) return;

  const rules = inboxRuntime.matcherRules || { clusters: {}, basePriority: {}, oaDataSynergy: {} };
  const jdText = inboxRuntime.jdDraftByUrl[job.url] ?? job.snippet ?? '';
  const linkedCard = findLinkedKanbanCard(job, state);

  const rankedAll = rankAllExperiences(
    {
      title: job.title,
      company: job.organization,
      tracks: job.recommendedTracks || [],
      tags: job.matchedKeywords || [],
      jdText,
    },
    state.experiences || [],
    rules
  );

  if (resetSlots || inboxRuntime.drawerSlotExpIds.length === 0) {
    const initialIds =
      linkedCard?.pinnedExperienceIds?.length > 0
        ? linkedCard.pinnedExperienceIds.slice(0, 3)
        : rankedAll.slice(0, 3).map((r) => r.experience.id);
    inboxRuntime.drawerSlotExpIds = initialIds;
    inboxRuntime.drawerCheckedExpIds = new Set(initialIds);
  }

  drawerRoot.classList.remove('hidden');
  drawerRoot.innerHTML = `
    <div class="drawer-panel" role="dialog" aria-modal="true" aria-labelledby="drawer-job-title">
      <div class="drawer-header">
        <div style="min-width:0; flex:1;">
          <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap; margin-bottom:4px;">
            <span class="spec-header-eyebrow">STAR TOP 3 MATCH</span>
            <span class="inbox-card-org">${escapeHtml(job.organization)}</span>
            <span class="type-pill type-pill--${getCompanyTypeSlug(getCompanyType(job))}">${escapeHtml(getCompanyType(job))}</span>
            ${(() => {
              const et = getEmploymentType(job);
              return et !== '확인필요'
                ? `<span class="emp-pill emp-pill--${getEmploymentTypeSlug(et)}">${escapeHtml(et)}</span>`
                : '';
            })()}
          </div>
          <h3 class="modal-title" id="drawer-job-title" style="font-size:16px; line-height:1.35;">${escapeHtml(job.title)}</h3>
          <div class="mini-badge-row" style="margin-top:6px;">
            ${(() => {
              const langSt = getNormalizedLangStatus(job);
              const langCls =
                langSt === '어학 무관'
                  ? 'lang-badge--none'
                  : langSt === '조건 있음'
                    ? 'lang-badge--required'
                    : 'lang-badge--check';
              return `<span class="mini-badge ${langCls}">어학: ${escapeHtml(langSt)}</span>`;
            })()}
            <span class="mini-badge">${escapeHtml(job.region || '지역 확인필요')}</span>
            ${(job.recommendedTracks || [])
              .map((tr) => `<span class="mini-badge mini-badge--track">${escapeHtml(tr)}</span>`)
              .join('')}
            <a href="${escapeHtml(job.url)}" target="_blank" rel="noopener noreferrer" class="mini-badge" style="color:var(--accent-text);">원문 링크 ↗</a>
          </div>
        </div>
        <button type="button" class="btn btn-sm btn-ghost" id="close-match-drawer" aria-label="드로어 닫기">✕</button>
      </div>

      <div class="drawer-body">
        <!-- 상세 직무(JD) 붙여넣기 입력창 (200ms 디바운스 실시간 재계산) -->
        <section class="jd-paste-box">
          <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;">
            <label class="form-label" for="drawer-jd-input" style="margin:0;">
              📋 상세 직무(JD) 붙여넣기 <span class="text-muted" style="font-weight:400;">(붙여넣으면 200ms 내 실시간 재계산)</span>
            </label>
            <button type="button" class="btn btn-sm btn-ghost" id="drawer-jd-clear-btn" style="padding:2px 6px; font-size:11px;">지우기</button>
          </div>
          <textarea
            class="textarea"
            id="drawer-jd-input"
            placeholder="채용 공고 페이지의 주요업무·자격요건·우대사항을 그대로 복사해 붙여넣으세요. (예: 학사행정, 공문 기안, 예산 정산, 엑셀/한글 활용, 고객 민원 응대, 데이터 분석 등)"
          >${escapeHtml(jdText)}</textarea>
        </section>

        <!-- 추천 STAR 경험 TOP 3 카드 영역 -->
        <section>
          <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:10px; gap:8px;">
            <div>
              <strong style="font-size:14px;">🎯 추천 STAR 경험 TOP 3</strong>
              <span class="text-muted" style="font-size:11.5px; margin-left:6px;">체크박스로 선택하거나 다른 경험으로 교체할 수 있습니다.</span>
            </div>
            <button type="button" class="btn btn-sm btn-ghost" id="drawer-reset-top3-btn" style="padding:2px 7px; font-size:11px;">자동 TOP 3 재정렬</button>
          </div>
          <div class="match-card-list" id="drawer-match-card-list"></div>
        </section>
      </div>

      <div class="drawer-footer">
        <span class="text-muted" id="drawer-selected-summary" style="font-size:12px;"></span>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          ${
            linkedCard
              ? `<button type="button" class="btn btn-sm" id="drawer-open-editor-btn">자소서 에디터 열기 →</button>`
              : ''
          }
          <button type="button" class="btn btn-primary" id="drawer-pin-to-kanban-btn">
            ${linkedCard ? '📌 추천 경험 자소서에 고정 저장' : '+ 칸반 추가 & 추천 경험 자소서에 고정'}
          </button>
        </div>
      </div>
    </div>
  `;

  const closeDrawer = () => {
    closeActiveInboxDrawer();
  };

  drawerRoot.querySelector('#close-match-drawer')?.addEventListener('click', closeDrawer);
  drawerRoot.onclick = (e) => {
    if (e.target === drawerRoot) closeDrawer();
  };

  // TOP 3 카드만 부분 렌더링하는 함수 (JD 타이핑 시 textarea 포커스 완벽 유지!)
  const renderMatchCardsOnly = (forceRecalcTop3 = false) => {
    const latestState = store.getState();
    const curJd = inboxRuntime.jdDraftByUrl[job.url] ?? '';
    const allRanked = rankAllExperiences(
      {
        title: job.title,
        company: job.organization,
        tracks: job.recommendedTracks || [],
        tags: job.matchedKeywords || [],
        jdText: curJd,
      },
      latestState.experiences || [],
      rules
    );
    const rankedById = new Map(allRanked.map((r) => [r.experience.id, r]));

    if (forceRecalcTop3 || inboxRuntime.drawerSlotExpIds.length === 0) {
      const topIds = allRanked.slice(0, 3).map((r) => r.experience.id);
      inboxRuntime.drawerSlotExpIds = topIds;
      inboxRuntime.drawerCheckedExpIds = new Set(topIds);
    }

    const listEl = drawerRoot.querySelector('#drawer-match-card-list');
    const summaryEl = drawerRoot.querySelector('#drawer-selected-summary');
    if (!listEl) return;

    const slotItems = inboxRuntime.drawerSlotExpIds
      .map((id, slotIdx) => {
        const matchObj = rankedById.get(id);
        if (!matchObj) return null;
        return {
          ...matchObj,
          displayRank: slotIdx + 1,
          recommendedLength: slotIdx === 0 ? '800자' : '500자',
        };
      })
      .filter(Boolean);

    listEl.innerHTML = slotItems
      .map((item, slotIdx) => {
        const exp = item.experience;
        const checked = inboxRuntime.drawerCheckedExpIds.has(exp.id);
        const isFirst = slotIdx === 0;
        const bd = item.breakdown;

        return `
          <div class="match-card ${checked ? 'selected' : ''} ${isFirst ? 'rank-1' : ''}">
            <div class="match-card-top">
              <label class="match-check-label">
                <input type="checkbox" data-match-check="${escapeHtml(exp.id)}" ${checked ? 'checked' : ''} />
                <div style="min-width:0;">
                  <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap; margin-bottom:4px;">
                    <span class="match-rank-pill ${isFirst ? 'match-rank-pill--first' : ''}">
                      ${item.displayRank}위 · ${item.recommendedLength} 권장
                    </span>
                    ${exp.period ? `<span class="mono text-muted" style="font-size:11px;">${escapeHtml(exp.period)}</span>` : ''}
                  </div>
                  <div style="font-size:14px; font-weight:700; color:var(--text-primary); line-height:1.35;">
                    ${escapeHtml(exp.title)}
                  </div>
                </div>
              </label>

              <div
                class="match-score-box"
                title="직무트랙 ${bd.trackScore}점 + 키워드 ${bd.keywordScore}점 + 실무가중치 ${bd.priorityScore}점 + OA보너스 ${bd.oaBonus}점"
              >
                <span class="match-score-num">${item.score}%</span>
                <span class="text-muted" style="font-size:10px;">적합도</span>
              </div>
            </div>

            <div class="match-score-bar">
              <div class="match-score-fill" style="width:${item.score}%;"></div>
            </div>

            <div class="match-reason-text">
              💡 ${escapeHtml(item.reason)}
            </div>

            <div class="mini-badge-row">
              ${
                item.matchedKeywords.length > 0
                  ? item.matchedKeywords
                      .map((kw) => `<span class="mini-badge" style="border-color:var(--accent-border); color:var(--accent-text);">#${escapeHtml(kw)}</span>`)
                      .join('')
                  : '<span class="mini-badge">직무 트랙 기반 매칭</span>'
              }
              ${(item.recommendedSpecs || [])
                .map((sp) => `<span class="mini-badge mini-badge--track">🏅 ${escapeHtml(sp)}</span>`)
                .join('')}
            </div>

            <div class="match-swap-row">
              <span class="mono text-muted" style="font-size:10.5px;">
                트랙 ${bd.trackScore} · 키워드 ${bd.keywordScore} · 실무 ${bd.priorityScore}${bd.oaBonus > 0 ? ` · OA +${bd.oaBonus}` : ''}
              </span>
              <select class="match-swap-select" data-swap-slot="${slotIdx}" aria-label="${item.displayRank}위 경험 교체">
                ${allRanked
                  .map(
                    (cand) => `
                      <option value="${escapeHtml(cand.experience.id)}" ${cand.experience.id === exp.id ? 'selected' : ''}>
                        [${cand.score}%] ${escapeHtml(cand.experience.title)}
                      </option>
                    `
                  )
                  .join('')}
              </select>
            </div>
          </div>
        `;
      })
      .join('');

    if (summaryEl) {
      summaryEl.innerHTML = `선택된 추천 경험 <strong>${inboxRuntime.drawerCheckedExpIds.size}개</strong>`;
    }

    // 체크박스 토글
    listEl.querySelectorAll('[data-match-check]').forEach((cb) => {
      cb.addEventListener('change', (e) => {
        const expId = cb.getAttribute('data-match-check');
        if (e.target.checked) inboxRuntime.drawerCheckedExpIds.add(expId);
        else inboxRuntime.drawerCheckedExpIds.delete(expId);
        renderMatchCardsOnly(false);
      });
    });

    // 다른 경험으로 교체
    listEl.querySelectorAll('[data-swap-slot]').forEach((sel) => {
      sel.addEventListener('change', (e) => {
        const slotIdx = Number(sel.getAttribute('data-swap-slot'));
        const newId = e.target.value;
        const oldId = inboxRuntime.drawerSlotExpIds[slotIdx];
        if (!newId || newId === oldId) return;

        // 이미 다른 슬롯에 있으면 맞바꾸기
        const dupIdx = inboxRuntime.drawerSlotExpIds.indexOf(newId);
        if (dupIdx !== -1) {
          inboxRuntime.drawerSlotExpIds[dupIdx] = oldId;
        } else {
          inboxRuntime.drawerCheckedExpIds.delete(oldId);
          inboxRuntime.drawerCheckedExpIds.add(newId);
        }
        inboxRuntime.drawerSlotExpIds[slotIdx] = newId;
        renderMatchCardsOnly(false);
      });
    });
  };

  // 초기 TOP 3 렌더
  renderMatchCardsOnly(false);

  // JD 입력 시 200ms 디바운스 실시간 재계산
  const jdTextarea = drawerRoot.querySelector('#drawer-jd-input');
  jdTextarea?.addEventListener('input', (e) => {
    inboxRuntime.jdDraftByUrl[job.url] = e.target.value;
    if (inboxRuntime.jdDebounceTimer) {
      window.clearTimeout(inboxRuntime.jdDebounceTimer);
    }
    inboxRuntime.jdDebounceTimer = window.setTimeout(() => {
      renderMatchCardsOnly(true);
    }, 200);
  });

  // JD 지우기
  drawerRoot.querySelector('#drawer-jd-clear-btn')?.addEventListener('click', () => {
    jdTextarea.value = '';
    inboxRuntime.jdDraftByUrl[job.url] = '';
    renderMatchCardsOnly(true);
  });

  // 자동 TOP 3 재정렬
  drawerRoot.querySelector('#drawer-reset-top3-btn')?.addEventListener('click', () => {
    renderMatchCardsOnly(true);
    showToast('현재 JD 기준으로 TOP 3 경험을 다시 정렬했습니다.');
  });

  // 이미 이관된 공고 -> 자소서 에디터 열기
  drawerRoot.querySelector('#drawer-open-editor-btn')?.addEventListener('click', () => {
    const latestLinked = findLinkedKanbanCard(job, store.getState());
    if (!latestLinked) return;
    closeDrawer();
    openEssayInEditor(latestLinked.id);
  });

  // [+ 칸반 추가 & 추천 경험 자소서에 고정]
  drawerRoot.querySelector('#drawer-pin-to-kanban-btn')?.addEventListener('click', () => {
    const selectedIds = inboxRuntime.drawerSlotExpIds.filter((id) =>
      inboxRuntime.drawerCheckedExpIds.has(id)
    );
    if (selectedIds.length === 0) {
      showToast('자소서에 고정할 추천 경험을 최소 1개 이상 선택해 주세요.', 'warning');
      return;
    }

    const latestState = store.getState();
    const curJd = inboxRuntime.jdDraftByUrl[job.url] ?? '';
    const allRanked = rankAllExperiences(
      {
        title: job.title,
        company: job.organization,
        tracks: job.recommendedTracks || [],
        tags: job.matchedKeywords || [],
        jdText: curJd,
      },
      latestState.experiences || [],
      rules
    );
    const rankedById = new Map(allRanked.map((r) => [r.experience.id, r]));

    // 추천 메타데이터(순위별 권장 글자 수, 적합도, 사유, 추천 스펙) 함께 저장
    const pinnedMatchMeta = {};
    selectedIds.forEach((id, idx) => {
      const m = rankedById.get(id);
      if (m) {
        pinnedMatchMeta[id] = {
          rank: idx + 1,
          score: m.score,
          recommendedLength: idx === 0 ? '800자' : '500자',
          reason: m.reason,
          recommendedSpecs: m.recommendedSpecs,
        };
      }
    });

    const targetCardId = importInboxJobToKanban(job, {
      pinnedExperienceIds: selectedIds,
      pinnedMatchMeta,
      jdText: curJd,
    });

    closeDrawer();
    // 자소서 에디터에서 방금 고정한 TOP 3를 바로 쓸 수 있게 이동할지 안내 (또는 즉시 열기)
    openEssayInEditor(targetCardId);
    showToast(
      `[${job.organization}] 칸반 추가 및 추천 경험 ${selectedIds.length}건을 자소서 에디터에 고정했습니다!`,
      'success',
      3800
    );
  });
}

/** 로컬 API(/api/collect) 호출하여 공고 수집 실행 */
async function runCollect(container, isMock) {
  if (inboxRuntime.isCollecting) return;
  inboxRuntime.isCollecting = true;
  renderJobInboxTab(container, store.getState());

  try {
    const res = await fetch('/api/collect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mock: isMock }),
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || `HTTP ${res.status}`);
    }
    const data = await res.json();
    inboxRuntime.collectedData = data;
    inboxRuntime.loaded = true;
    inboxRuntime.showLogs = !isMock && (data.stats?.failedSources > 0 || data.stats?.savedItems === 0);

    showToast(
      isMock
        ? `샘플 수집 완료! ${data.stats.savedItems}건 표시 (제외 키워드 ${data.stats.excludedItems}건 자동 필터링됨)`
        : `수집 완료! ${data.stats.savedItems}건 저장 (제외 ${data.stats.excludedItems}건, 실패/건너뜀 ${data.stats.failedSources}곳)`,
      data.stats.savedItems > 0 ? 'success' : 'warning',
      3800
    );
  } catch (err) {
    showToast(`수집 실행 실패: ${err.message} (로컬 서버가 실행 중인지 확인하세요)`, 'error', 4200);
  } finally {
    inboxRuntime.isCollecting = false;
    renderJobInboxTab(container, store.getState());
    window.dispatchEvent(new CustomEvent('careerhub:inbox-updated'));
  }
}

/**
 * 원클릭(딸깍!) 지원 준비 올인원 자동화:
 * 1) STAR 경험 TOP 3 자동 매칭 & 고정
 * 2) 공고 유형 맞춤 제출 서류 체크리스트 5종 자동 생성
 * 3) 추천 1위 STAR 요약본으로 자소서 초안 자동 채우기 (기존 작성 본문 있으면 보존)
 * 4) 지원 현황 칸반('서류 작성 중') 자동 등록
 * 5) 자소서 스플릿 에디터 즉시 이동
 */
export async function oneClickPrepareJob(job) {
  if (!job) return null;
  await ensureMatcherRules();
  const latestState = store.getState();
  const rules = inboxRuntime.matcherRules || { clusters: {}, basePriority: {}, oaDataSynergy: {} };
  const jdText = inboxRuntime.jdDraftByUrl[job.url] ?? job.snippet ?? '';

  const allRanked = rankAllExperiences(
    {
      title: job.title,
      company: job.organization,
      tracks: job.recommendedTracks || [],
      tags: job.matchedKeywords || [],
      jdText,
    },
    latestState.experiences || [],
    rules
  );

  const top3 = allRanked.slice(0, 3);
  const pinnedExperienceIds = top3.map((r) => r.experience.id);
  const pinnedMatchMeta = {};
  top3.forEach((m, idx) => {
    pinnedMatchMeta[m.experience.id] = {
      rank: idx + 1,
      score: m.score,
      recommendedLength: idx === 0 ? '800자' : '500자',
      reason: m.reason,
      recommendedSpecs: m.recommendedSpecs,
    };
  });

  // 추천 1위 STAR 요약본으로 800자 초안 자동 조립
  const topExp = top3[0]?.experience;
  const autoDraft = topExp
    ? (
        topExp.summaries?.s800 ||
        topExp.summaries?.s500 ||
        topExp.summaries?.s300 ||
        topExp.summaryHint ||
        ''
      ).trim()
    : '';

  // 공고 유형별 기본 제출 서류 체크리스트 5종 자동 생성
  const compType = getCompanyType(job);
  const docNames =
    compType === '대학교·교육'
      ? [
          '졸업증명서 (상명대학교)',
          '성적증명서 (복수전공 표기)',
          '경력증명서 (상명대 교학팀 계약직)',
          '자격증 사본 (ADsP · 컴활 2급)',
          '수상 증빙서류 (학과우수상 · 공모전 장려상)',
        ]
      : [
          '졸업증명서',
          '성적증명서',
          '자격증 사본 (ADsP · 컴활 2급)',
          '건강보험자격득실확인서',
          '어학성적표 (해당 시)',
        ];
  const autoDocuments = docNames.map((name) => ({ id: generateId('doc'), name, done: false }));

  const cardId = importInboxJobToKanban(job, {
    pinnedExperienceIds,
    pinnedMatchMeta,
    jdText,
    initialStatus: 'writing',
    autoDraftContent: autoDraft,
    autoDocuments,
  });

  closeActiveInboxDrawer();
  openEssayInEditor(cardId);
  showToast(
    `⚡ [${job.organization}] 원클릭 준비 완료! (STAR TOP ${pinnedExperienceIds.length} · 서류 5종 · 자소서 초안 세팅)`,
    'success',
    4200
  );
  return cardId;
}

/**
 * 대시보드 원클릭 바용: 실시간 수집(선택) 후 내 조건 상위 TOP N 추천 공고 반환
 */
export async function triggerCollectAndGetTopJobs(limit = 5, runLiveCollect = true) {
  if (runLiveCollect) {
    const res = await fetch('/api/collect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mock: false }),
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || `HTTP ${res.status}`);
    }
    const data = await res.json();
    inboxRuntime.collectedData = data;
    inboxRuntime.loaded = true;
    window.dispatchEvent(new CustomEvent('careerhub:inbox-updated'));
  } else if (!inboxRuntime.loaded) {
    await fetchCollectedJobsFromServer();
  }

  const state = store.getState();
  const dismissed = new Set(state.inbox?.dismissedUrls || []);
  const all = getCombinedInboxJobs(state).filter((job) => {
    if (dismissed.has(job.url)) return false;
    if (isDispatchJob(job)) return false;
    if (job.deadline && calcDDay(job.deadline).isExpired) return false;
    return true;
  });

  const sorted = sortInboxJobs(all, 'score_desc');
  return {
    topJobs: sorted.slice(0, limit).map((j) => ({
      ...j,
      _companyType: getCompanyType(j),
      _employmentType: getEmploymentType(j),
    })),
    totalEligible: all.length,
    stats: inboxRuntime.collectedData?.stats || {},
  };
}

/**
 * 인박스 공고를 Milestone 4 칸반 보드 '관심 공고'(또는 '서류 작성 중') 컬럼으로 이관
 * @returns {string} 생성되거나 업데이트된 칸반 카드 ID
 */
function importInboxJobToKanban(job, options = {}) {
  const {
    pinnedExperienceIds = [],
    pinnedMatchMeta = {},
    jdText = '',
    initialStatus = 'interested',
    autoDraftContent = '',
    autoDocuments = null,
  } = options;
  const nowIso = new Date().toISOString();
  const normLang = getNormalizedLangStatus(job);
  const languageReq =
    normLang === '조건 있음' ? 'required' : normLang === '어학 무관' ? 'none' : 'none_or_check';
  const languageReqLabel =
    normLang === '조건 있음' ? '필수' : normLang === '어학 무관' ? '무관' : '무관/확인필요';

  let resultCardId = null;

  store.update((draft) => {
    const existing = job.url
      ? (draft.pipeline || []).find((p) => p.jobUrl && p.jobUrl === job.url)
      : null;

    if (existing) {
      resultCardId = existing.id;
      if (pinnedExperienceIds.length > 0) {
        existing.pinnedExperienceIds = [...pinnedExperienceIds];
        existing.pinnedMatchMeta = pinnedMatchMeta;
        if (existing.essays?.[0]) {
          existing.essays[0].linkedExperienceIds = Array.from(
            new Set([...pinnedExperienceIds, ...(existing.essays[0].linkedExperienceIds || [])])
          );
          if (autoDraftContent && !String(existing.essays[0].content || '').trim()) {
            existing.essays[0].content = autoDraftContent;
          }
        }
      }
      if (Array.isArray(autoDocuments) && (!existing.documents || existing.documents.length === 0)) {
        existing.documents = autoDocuments;
      }
      if (initialStatus === 'writing' && existing.status === 'interested') {
        existing.status = 'writing';
      }
      if (jdText) existing.jdText = jdText;
      existing.updatedAt = nowIso;
    } else {
      const newCardId = generateId('job');
      resultCardId = newCardId;
      const newKanbanCard = {
        id: newCardId,
        companyName: job.organization || '기관명 확인필요',
        companyAliases: [],
        positionTitle: job.title,
        tracks:
          Array.isArray(job.recommendedTracks) && job.recommendedTracks.length > 0
            ? job.recommendedTracks
            : ['일반행정/경영지원'],
        status: initialStatus,
        employmentType: getEmploymentType(job) !== '확인필요' ? getEmploymentType(job) : '',
        region: job.region || '천안/충청',
        languageReq,
        languageReqLabel,
        deadline: job.deadline || '',
        jobUrl: job.url || '',
        jdText: jdText || job.snippet || '',
        pinnedExperienceIds: [...pinnedExperienceIds],
        pinnedMatchMeta,
        documents: Array.isArray(autoDocuments) ? autoDocuments : [],
        memo: `[공고 인박스 이관 · ${job.sourceName}] ${job.snippet || ''}`.trim(),
        keywords: Array.from(new Set([...(job.matchedKeywords || []), ...(job.matchedRegions || [])])),
        essays: [
          {
            id: generateId('essay'),
            question: `${job.organization} 지원 동기 및 직무 역량을 구체적으로 기술하시오.`,
            charLimit: 800,
            countMode: 'withSpaces',
            content: autoDraftContent || '',
            linkedExperienceIds: [...pinnedExperienceIds],
            versions: [],
            updatedAt: nowIso,
          },
        ],
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      draft.pipeline.push(newKanbanCard);
    }

    draft.inbox = draft.inbox || { dismissedUrls: [], importedUrls: [], manualItems: [] };
    if (job.url) {
      const set = new Set(draft.inbox.importedUrls || []);
      set.add(job.url);
      draft.inbox.importedUrls = Array.from(set);
    }
  });

  if (pinnedExperienceIds.length === 0) {
    showToast(`[${job.organization}] 공고가 지원 칸반(관심 공고)에 추가되었습니다!`, 'success', 3200);
  }
  return resultCardId;
}

/** 소스 관리(collector_config.json 편집) 모달 */
async function openSourcesConfigModal() {
  const modalRoot = document.getElementById('modal-root');
  if (!modalRoot) return;

  let config;
  try {
    const res = await fetch('/api/collector-config', { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    config = await res.json();
  } catch (err) {
    showToast(`수집 설정을 불러오지 못했습니다: ${err.message}`, 'error');
    return;
  }

  let draftSources = structuredClone(config.sources || []);
  const filters = config.filters || {
    includeRegions: [],
    includeKeywords: [],
    excludeKeywords: [],
    languageKeywords: [],
  };

  const renderModal = () => {
    modalRoot.classList.remove('hidden');
    modalRoot.innerHTML = `
      <div class="modal" style="max-width:760px;" role="dialog" aria-modal="true" aria-labelledby="sources-modal-title">
        <div class="modal-header">
          <div>
            <h3 class="modal-title" id="sources-modal-title">수집 소스 및 필터 설정 (collector_config.json)</h3>
            <div class="card-subtitle">실제 대학 채용 게시판 URL 또는 RSS 피드 주소를 입력하고 저장하면 즉시 수집에 반영됩니다.</div>
          </div>
          <button type="button" class="btn btn-sm btn-ghost" id="close-sources-modal">✕</button>
        </div>

        <form id="sources-config-form">
          <div class="modal-body">
            <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:10px;">
              <strong style="font-size:13.5px;">수집 대상 소스 (${draftSources.length}개)</strong>
              <button type="button" class="btn btn-sm" id="add-new-source-btn">+ 새 소스 추가</button>
            </div>

            <div id="sources-editor-list">
              ${draftSources
                .map(
                  (src, idx) => `
                    <div class="source-item-box" data-src-index="${idx}">
                      <div class="source-item-head">
                        <label style="display:inline-flex; align-items:center; gap:6px; font-size:12.5px; font-weight:700; cursor:pointer;">
                          <input type="checkbox" data-src-field="enabled" ${src.enabled !== false ? 'checked' : ''} />
                          <span>활성화</span>
                        </label>
                        <button type="button" class="btn btn-sm btn-ghost" data-remove-src="${idx}" style="color:var(--danger-text);">삭제</button>
                      </div>

                      <div style="display:grid; grid-template-columns:1.4fr 1fr 0.8fr 0.8fr; gap:8px;">
                        <input type="text" class="input" data-src-field="name" placeholder="소스 이름" value="${escapeHtml(src.name || '')}" required />
                        <input type="text" class="input" data-src-field="organization" placeholder="기본 기관명" value="${escapeHtml(src.organization || '')}" />
                        <select class="select" data-src-field="category">
                          ${COMPANY_TYPES.map((t) => {
                            const cur = src.defaultCompanyType || src.category;
                            const isMatch =
                              cur === t.id ||
                              (t.id === '대학교·교육' && (cur === '대학교' || cur === '대학 교직원')) ||
                              (t.id === '공공기관' && cur === '공기업/공공기관') ||
                              (t.id === '중소기업' && cur === '사기업');
                            return `<option value="${escapeHtml(t.id)}" ${isMatch ? 'selected' : ''}>${escapeHtml(t.label)}</option>`;
                          }).join('')}
                        </select>
                        <select class="select" data-src-field="type">
                          <option value="univ_board" ${src.type === 'univ_board' ? 'selected' : ''}>대학 공식 게시판</option>
                          <option value="saramin" ${src.type === 'saramin' ? 'selected' : ''}>사람인</option>
                          <option value="alio" ${src.type === 'alio' ? 'selected' : ''}>잡알리오</option>
                          <option value="wanted" ${src.type === 'wanted' ? 'selected' : ''}>원티드 JSON</option>
                          <option value="jinhakpro" ${src.type === 'jinhakpro' ? 'selected' : ''}>진학프로</option>
                          <option value="html" ${src.type === 'html' ? 'selected' : ''}>일반 HTML</option>
                          <option value="rss" ${src.type === 'rss' ? 'selected' : ''}>RSS</option>
                        </select>
                      </div>

                      <input type="url" class="input mono" data-src-field="url" placeholder="https://..." value="${escapeHtml(src.url || '')}" required style="font-size:12px;" />

                      <div style="display:grid; grid-template-columns:1fr 1fr 1fr 1fr; gap:6px;">
                        <input type="text" class="input mono" data-sel-field="item" placeholder="item 셀렉터" value="${escapeHtml(src.selectors?.item || '')}" style="font-size:11.5px; padding:5px 8px;" />
                        <input type="text" class="input mono" data-sel-field="title" placeholder="title 셀렉터" value="${escapeHtml(src.selectors?.title || '')}" style="font-size:11.5px; padding:5px 8px;" />
                        <input type="text" class="input mono" data-sel-field="link" placeholder="link 셀렉터" value="${escapeHtml(src.selectors?.link || '')}" style="font-size:11.5px; padding:5px 8px;" />
                        <input type="text" class="input mono" data-sel-field="date" placeholder="date 셀렉터" value="${escapeHtml(src.selectors?.date || '')}" style="font-size:11.5px; padding:5px 8px;" />
                      </div>
                    </div>
                  `
                )
                .join('')}
            </div>

            <div style="margin-top:16px; padding-top:14px; border-top:1px solid var(--border-subtle);">
              <strong style="font-size:13.5px; display:block; margin-bottom:10px;">필터 키워드 설정 (쉼표로 구분)</strong>
              <div class="form-group">
                <label class="form-label" for="cfg-regions">선호 지역 (includeRegions)</label>
                <input type="text" class="input" id="cfg-regions" value="${escapeHtml((filters.includeRegions || []).join(', '))}" />
              </div>
              <div class="form-group">
                <label class="form-label" for="cfg-include">추천 직무 키워드 (includeKeywords)</label>
                <input type="text" class="input" id="cfg-include" value="${escapeHtml((filters.includeKeywords || []).join(', '))}" />
              </div>
              <div class="form-group">
                <label class="form-label" for="cfg-exclude">자동 제외 키워드 (excludeKeywords)</label>
                <input type="text" class="input" id="cfg-exclude" value="${escapeHtml((filters.excludeKeywords || []).join(', '))}" />
              </div>
              <div class="form-group" style="margin-bottom:0;">
                <label class="form-label" for="cfg-lang">어학 조건 감지 키워드 (languageKeywords)</label>
                <input type="text" class="input" id="cfg-lang" value="${escapeHtml((filters.languageKeywords || []).join(', '))}" />
              </div>
            </div>
          </div>

          <div class="modal-footer">
            <button type="button" class="btn" id="cancel-sources-modal">취소</button>
            <button type="submit" class="btn btn-primary">설정 파일 저장</button>
          </div>
        </form>
      </div>
    `;

    const closeModal = () => {
      modalRoot.onclick = null;
      modalRoot.classList.add('hidden');
      modalRoot.innerHTML = '';
    };

    const syncDraftFromDom = () => {
      modalRoot.querySelectorAll('.source-item-box[data-src-index]').forEach((box) => {
        const idx = Number(box.getAttribute('data-src-index'));
        const target = draftSources[idx];
        if (!target) return;
        target.enabled = box.querySelector('[data-src-field="enabled"]').checked;
        target.name = box.querySelector('[data-src-field="name"]').value.trim();
        target.organization = box.querySelector('[data-src-field="organization"]').value.trim();
        target.category = box.querySelector('[data-src-field="category"]').value;
        target.defaultCompanyType = target.category;
        target.type = box.querySelector('[data-src-field="type"]').value;
        target.url = box.querySelector('[data-src-field="url"]').value.trim();
        target.selectors = {
          ...(target.selectors || {}),
          item: box.querySelector('[data-sel-field="item"]').value.trim(),
          title: box.querySelector('[data-sel-field="title"]').value.trim(),
          link: box.querySelector('[data-sel-field="link"]').value.trim(),
          date: box.querySelector('[data-sel-field="date"]').value.trim(),
        };
      });
    };

    modalRoot.querySelector('#close-sources-modal')?.addEventListener('click', closeModal);
    modalRoot.querySelector('#cancel-sources-modal')?.addEventListener('click', closeModal);
    modalRoot.onclick = (e) => {
      if (e.target === modalRoot) closeModal();
    };

    modalRoot.querySelector('#add-new-source-btn')?.addEventListener('click', () => {
      syncDraftFromDom();
      draftSources.push({
        id: generateId('src'),
        name: '새 채용 게시판',
        organization: '',
        category: '대학교·교육',
        defaultCompanyType: '대학교·교육',
        type: 'html',
        url: 'https://',
        selectors: { item: 'table tbody tr', title: 'a', link: 'a', date: 'td.date' },
        enabled: true,
      });
      renderModal();
    });

    modalRoot.querySelectorAll('[data-remove-src]').forEach((btn) => {
      btn.addEventListener('click', () => {
        syncDraftFromDom();
        const idx = Number(btn.getAttribute('data-remove-src'));
        draftSources.splice(idx, 1);
        renderModal();
      });
    });

    modalRoot.querySelector('#sources-config-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      syncDraftFromDom();

      const splitCsv = (id) =>
        modalRoot
          .querySelector(id)
          .value.split(',')
          .map((s) => s.trim())
          .filter(Boolean);

      const nextConfig = {
        ...config,
        sources: draftSources,
        filters: {
          includeRegions: splitCsv('#cfg-regions'),
          includeKeywords: splitCsv('#cfg-include'),
          excludeKeywords: splitCsv('#cfg-exclude'),
          languageKeywords: splitCsv('#cfg-lang'),
        },
      };

      try {
        const res = await fetch('/api/collector-config', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(nextConfig),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        closeModal();
        showToast('수집 소스 및 필터 설정이 collector_config.json에 저장되었습니다.', 'success');
      } catch (err) {
        showToast(`설정 저장 실패: ${err.message}`, 'error');
      }
    });
  };

  renderModal();
}
