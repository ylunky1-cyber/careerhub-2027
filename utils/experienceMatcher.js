/**
 * CareerHub 2027 - Milestone 6
 * 공고별 STAR 경험 적합도(100점 환산) 및 TOP 3 자동 추천 순수 계산 모듈
 * (외부 API 및 DOM 의존성 없음)
 */

/** 배열 정규화 헬퍼 */
function toArray(val) {
  if (!val) return [];
  return Array.isArray(val) ? val : [val];
}

/** 문자열 정규화 (소문자) */
function norm(str = '') {
  return String(str ?? '').toLowerCase();
}

/** 경험 객체의 핵심 시그널 코퍼스(태그 + 제목/역할/요약힌트) 구성 */
function buildExperienceCorpus(exp) {
  const tagsText = (exp.tags || []).join(' ');
  const summaryText = [
    exp.title,
    exp.role,
    exp.summaryHint,
    exp.summary,
  ]
    .filter(Boolean)
    .join(' ');

  return {
    tagsLower: norm(tagsText),
    fullLower: norm(`${tagsText} ${summaryText}`),
  };
}

/** 경험이 특정 역량 클러스터와 연결되어 있는지 판별 */
function getExperienceClusters(exp, clusters) {
  const { tagsLower, fullLower } = buildExperienceCorpus(exp);
  const connected = new Map();

  for (const [clusterName, synonyms] of Object.entries(clusters || {})) {
    const clusterNorm = norm(clusterName);
    let inTags = tagsLower.includes(clusterNorm);
    let inSummary = fullLower.includes(clusterNorm);

    for (const syn of synonyms || []) {
      const s = norm(syn);
      if (!s) continue;
      if (tagsLower.includes(s)) inTags = true;
      if (fullLower.includes(s)) inSummary = true;
      if (inTags && inSummary) break;
    }

    if (inTags || inSummary) {
      connected.set(clusterName, { inTags, inSummary });
    }
  }

  return connected;
}

/** 공고 입력 객체 정규화 */
function normalizeJobInput(job = {}) {
  const title = String(job.title || job.positionTitle || '').trim();
  const company = String(job.company || job.organization || job.companyName || '').trim();
  const tracks = Array.from(
    new Set(
      [
        ...toArray(job.track),
        ...toArray(job.tracks),
        ...toArray(job.recommendedTracks),
      ]
        .map((t) => String(t || '').trim())
        .filter(Boolean)
    )
  );
  const tags = Array.from(
    new Set(
      [...toArray(job.tags), ...toArray(job.matchedKeywords), ...toArray(job.keywords)]
        .map((t) => String(t || '').trim())
        .filter(Boolean)
    )
  );
  const jdText = String(job.jdText || job.snippet || '').trim();

  return {
    title,
    company,
    tracks,
    tags,
    jdText,
    titleLower: norm(title),
    bodyLower: norm(`${tags.join(' ')} ${jdText}`),
    fullLower: norm(`${title} ${company} ${tags.join(' ')} ${jdText}`),
  };
}

/** 추천 사유 한 줄 생성 */
function buildReasonSentence({ exp, matchedKeywords, matchedTracks, oaBonus, rules }) {
  const coreLabel =
    rules?.experienceCoreLabels?.[exp.id] ||
    exp.role ||
    exp.title ||
    '핵심 경험 역량';

  if (matchedKeywords.length > 0) {
    const topKw = matchedKeywords.slice(0, 3).join('·');
    if (oaBonus > 0) {
      return `공고의 '${topKw}' 키워드와 ${coreLabel}이 높게 일치하며 OA·데이터 자격 시너지가 뛰어납니다.`;
    }
    return `공고의 '${topKw}' 키워드와 ${coreLabel}이 높게 일치합니다.`;
  }

  if (matchedTracks.length > 0) {
    return `지원 직무('${matchedTracks[0]}')와 직접 부합하며 ${coreLabel}을 효과적으로 어필할 수 있습니다.`;
  }

  return `전반적 직무 수행 태도로 ${coreLabel}을 보조 어필 소재로 활용할 수 있습니다.`;
}

/** 함께 어필할 자격증/스펙 배지 산출 */
function buildRecommendedSpecs({ exp, jobInfo, oaBonus, rules }) {
  const specs = new Set();
  const oaCfg = rules?.oaDataSynergy || {};

  // 1) OA·데이터 시너지 또는 트리거 키워드 기반 자격증 배지
  for (const badge of oaCfg.specBadges || []) {
    const hit = (badge.triggers || []).some((kw) => jobInfo.fullLower.includes(norm(kw)));
    if (hit && (oaBonus > 0 || (rules?.experienceSpecMap?.[exp.id] || []).includes(badge.label))) {
      specs.add(badge.label);
    }
  }

  // 2) 경험 고유 연계 스펙 배지
  for (const baseSpec of rules?.experienceSpecMap?.[exp.id] || []) {
    specs.add(baseSpec);
  }

  return Array.from(specs).slice(0, 3);
}

/**
 * 전체 STAR 경험을 적합도(0~100) 순으로 평가·정렬하여 반환
 * @param {object} job - 공고 객체 ({ title, company, track, tags, jdText })
 * @param {Array} experiences - STAR 경험 배열
 * @param {object} rules - matcher_rules.json 객체
 * @returns {Array} 전체 정렬된 추천 결과 배열
 */
export function rankAllExperiences(job, experiences = [], rules = {}) {
  const jobInfo = normalizeJobInput(job);
  const clusters = rules?.clusters || {};
  const basePriorityMap = rules?.basePriority || {};
  const oaCfg = rules?.oaDataSynergy || {};

  // 공고에 OA/데이터 트리거 키워드가 포함되어 있는지 선계산
  const oaTriggers = oaCfg.triggerKeywords || ['엑셀', '한글', '데이터', '분석', 'OA'];
  const matchedOaTriggers = oaTriggers.filter((kw) => jobInfo.fullLower.includes(norm(kw)));
  const hasJobOaSignal = matchedOaTriggers.length > 0;

  // 공고에서 클러스터별 매칭된 동의어 추출 (title 매칭 여부 구분)
  const jobClusterHits = new Map();
  for (const [clusterName, synonyms] of Object.entries(clusters)) {
    const titleHits = [];
    const bodyHits = [];

    for (const syn of synonyms || []) {
      const sLower = norm(syn);
      if (!sLower) continue;
      if (jobInfo.titleLower.includes(sLower)) {
        titleHits.push(syn);
      } else if (jobInfo.bodyLower.includes(sLower)) {
        bodyHits.push(syn);
      }
    }

    if (titleHits.length > 0 || bodyHits.length > 0) {
      jobClusterHits.set(clusterName, { titleHits, bodyHits });
    }
  }

  const scored = (experiences || []).map((exp) => {
    const expTracks = exp.targetTracks || exp.tracks || [];
    const matchedTracks = jobInfo.tracks.filter((tr) => expTracks.includes(tr));

    // 1) 직무 트랙 일치 (+35점)
    const trackScore = matchedTracks.length > 0 ? 35 : 0;

    // 2) 키워드/동의어 매칭 (최대 45점, title 매칭 1.5배 가중치)
    const expClusters = getExperienceClusters(exp, clusters);
    let rawKwPoints = 0;
    const titleMatchedKw = [];
    const bodyMatchedKw = [];
    const matchedClusters = [];

    for (const [clusterName, hits] of jobClusterHits.entries()) {
      const expLink = expClusters.get(clusterName);
      if (!expLink) continue;

      matchedClusters.push(clusterName);
      // 경험 태그에 직접 연결된 핵심 클러스터는 높은 가중치, 요약 힌트 간접 연결은 보조 가중치
      const tagMultiplier = expLink.inTags ? 1.15 : 0.65;

      for (const kw of hits.titleHits) {
        rawKwPoints += 7 * 1.5 * tagMultiplier; // 제목 매칭 1.5배 가중치
        titleMatchedKw.push(kw);
      }
      for (const kw of hits.bodyHits) {
        rawKwPoints += 7 * tagMultiplier;
        bodyMatchedKw.push(kw);
      }
    }

    // 경험 태그 자체가 공고에 직접 언급된 경우 추가 반영
    for (const tag of exp.tags || []) {
      const tLower = norm(tag);
      if (!tLower) continue;
      if (jobInfo.titleLower.includes(tLower)) {
        rawKwPoints += 4 * 1.5;
        titleMatchedKw.push(tag);
      } else if (jobInfo.bodyLower.includes(tLower)) {
        rawKwPoints += 4;
        bodyMatchedKw.push(tag);
      }
    }

    const keywordScore = Math.min(45, Math.round(rawKwPoints));

    // 중복 제거된 실제 매칭 키워드 (제목 매칭 우선, 최대 5개)
    const seenKw = new Set();
    const matchedKeywords = [];
    for (const kw of [...titleMatchedKw, ...bodyMatchedKw]) {
      const k = norm(kw);
      if (!seenKw.has(k)) {
        seenKw.add(k);
        matchedKeywords.push(kw);
      }
      if (matchedKeywords.length >= 5) break;
    }

    // 3) 실무/증빙력 기본 가중치 (최대 10점)
    const rawPriority = Number(basePriorityMap[exp.id] ?? 5);
    const priorityScore = Math.max(1, Math.min(10, rawPriority));

    // 4) OA·데이터 시너지 보너스 (+10점)
    const relatedExpIds = new Set(oaCfg.relatedExperienceIds || []);
    const relatedClusterNames = new Set(oaCfg.relatedClusters || []);
    const isExpOaRelated =
      relatedExpIds.has(exp.id) ||
      matchedClusters.some((c) => relatedClusterNames.has(c));

    const oaBonus =
      hasJobOaSignal && isExpOaRelated ? Number(oaCfg.bonusPoints ?? 10) : 0;

    const totalScore = Math.min(
      100,
      Math.round(trackScore + keywordScore + priorityScore + oaBonus)
    );

    const recommendedSpecs = buildRecommendedSpecs({ exp, jobInfo, oaBonus, rules });
    const reason = buildReasonSentence({
      exp,
      matchedKeywords,
      matchedTracks,
      oaBonus,
      rules,
    });

    return {
      experience: exp,
      score: totalScore,
      breakdown: {
        trackScore,
        keywordScore,
        priorityScore,
        oaBonus,
      },
      matchedKeywords,
      matchedClusters,
      recommendedSpecs,
      reason,
      recommendedLength: '500자',
    };
  });

  // 적합도 내림차순 -> 기본 가중치 내림차순 -> 핀 고정 우선
  scored.sort(
    (a, b) =>
      b.score - a.score ||
      b.breakdown.priorityScore - a.breakdown.priorityScore ||
      Number(Boolean(b.experience.pinned)) - Number(Boolean(a.experience.pinned))
  );

  // 순위 및 추천 분량 부여 (1순위는 800자 권장, 그 외 500자 기본)
  return scored.map((item, idx) => ({
    ...item,
    rank: idx + 1,
    recommendedLength: idx === 0 ? '800자' : '500자',
  }));
}

/**
 * 공고에 가장 잘 맞는 STAR 경험 TOP 3 추천 반환
 * @param {object} job
 * @param {Array} experiences
 * @param {object} rules
 * @returns {Array} 상위 3개 추천 경험 객체 배열
 */
export function recommendExperiences(job, experiences = [], rules = {}) {
  return rankAllExperiences(job, experiences, rules).slice(0, 3);
}
