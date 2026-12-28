#!/usr/bin/env node
/**
 * CareerHub 2027 - Milestone 5 (실제 채용 사이트 실연동 확장)
 * 경량 채용 공고 자동 수집기 (fetch + cheerio / 공개 JSON 기반, --mock 오프라인 샘플 모드 지원)
 *
 * 지원 소스 유형:
 *   - saramin   : 사람인 공개 검색 결과 HTML 파서
 *   - alio      : 잡알리오(공기업·공공기관) 실시간 채용 게시판 파서
 *   - wanted    : 원티드 공개 JSON API 파서
 *   - jinhakpro : 진학프로 대학 채용 목록 파서
 *   - html      : 일반 대학/기관 HTML 게시판 CSS 선택자 파서
 *   - rss       : 표준 RSS/Atom 피드 파서
 */

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(ROOT_DIR, 'data', 'collector_config.json');
const OUTPUT_PATH = path.join(ROOT_DIR, 'data', 'collected_jobs.json');

const FETCH_TIMEOUT_MS = 10000;
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36';

async function loadCheerio() {
  try {
    return await import('cheerio');
  } catch {
    return null;
  }
}

function resolveUrl(href, baseUrl) {
  if (!href) return '';
  try {
    return new URL(href.trim(), baseUrl).toString();
  } catch {
    return href.trim();
  }
}

/** 다양한 한국식 날짜('2026.12.29', '26.12.24', '~ 12/17(목)') -> YYYY-MM-DD 변환 */
function extractIsoDate(text = '') {
  const str = String(text || '');
  // 1) YYYY.MM.DD / YYYY-MM-DD / YYYY/MM/DD
  let m = str.match(/(20\d{2})[.\-/](\d{1,2})[.\-/](\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;

  // 2) YY.MM.DD (잡알리오 마감일: 26.12.24)
  m = str.match(/\b(\d{2})[.\-/](\d{1,2})[.\-/](\d{1,2})\b/);
  if (m) return `20${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;

  // 3) ~ MM/DD (사람인 마감일: ~ 12/17(목))
  m = str.match(/~\s*(\d{1,2})\/(\d{1,2})/);
  if (m) {
    const now = new Date();
    const mo = Number(m[1]);
    const day = Number(m[2]);
    let year = now.getFullYear();
    if (now.getMonth() + 1 >= 11 && mo <= 2) year += 1;
    return `${year}-${String(mo).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  return '';
}

function inferRecommendedTracks(text, category) {
  const lower = text.toLowerCase();
  const tracks = new Set();

  if (category === '대학 교직원' || /교직원|교학|학사|대학|산학협력단|입학처/.test(lower)) {
    tracks.add('대학 교직원');
  }
  if (/행정|경영지원|총무|사무|인사|예산|공공|공기업|업무지원|사업지원/.test(lower)) {
    tracks.add('일반행정/경영지원');
  }
  if (/마케팅|홍보|브랜드|콘텐츠|기획|시딩|퍼포먼스|marketer|marketing|bm/.test(lower)) {
    tracks.add('마케팅');
  }
  if (/영업관리|영업지원|국내영업|영업|scm|고객관리|사업개발|sales/.test(lower)) {
    tracks.add('영업관리');
  }

  if (tracks.size === 0) {
    tracks.add(category === '대학 교직원' ? '대학 교직원' : '일반행정/경영지원');
  }
  return Array.from(tracks);
}

function inferCategory(rawItem, source) {
  const combined = `${rawItem.title || ''} ${rawItem.organization || ''}`;
  if (/대학|교학|교직원|산학협력단/.test(combined)) return '대학 교직원';
  if (/공단|공사|연구원|진흥원|재단|시험원|공기업|공공기관|진흥공단|위원회/.test(combined)) {
    return '공기업/공공기관';
  }
  if (rawItem.category) {
    if (rawItem.category === '중견기업') return '사기업';
    if (rawItem.category === '공공/일반행정') return '공기업/공공기관';
    return rawItem.category;
  }
  const srcCat = source?.category || '';
  if (srcCat === '중견기업') return '사기업';
  if (srcCat === '공공/일반행정') return '공기업/공공기관';
  return srcCat || '사기업';
}

function inferRegionGroup(text = '') {
  const str = String(text || '');
  const hasMetro = /서울|경기|인천|수도권|판교|분당|성남|수원|용인|평택|화성|고양|안양|부천|송도/.test(str);
  const hasChung = /천안|아산|충남|충북|대전|세종|충청|청주|공주/.test(str);
  if (hasMetro && !hasChung) return '수도권';
  if (hasChung && !hasMetro) return '충청권';
  if (hasMetro && hasChung) return '수도권/충청권';
  return '기타/전국';
}

function getMockRawItems() {
  return [
    {
      sourceId: 'src-saramin-univ',
      sourceName: '충청권 대학 채용 (Mock)',
      category: '대학 교직원',
      organization: '상명대학교 천안캠퍼스',
      title: '[천안] 2027학년도 단과대학 교학팀 일반행정 계약직원 채용 공고',
      url: 'https://example.ac.kr/recruit/mock-smu-2027-admin',
      postedDate: '2026-12-10',
      deadline: '2026-12-24',
      region: '천안',
      snippet: '학사 행정 및 문서 작성(아래한글, 엑셀 활용), 어학성적 무관',
    },
    {
      sourceId: 'src-saramin-univ',
      sourceName: '충청권 대학 채용 (Mock)',
      category: '대학 교직원',
      organization: '단국대학교 천안캠퍼스',
      title: '[천안] 산학협력단 RISE 사업 일반행정 및 사무 전담직원 모집',
      url: 'https://example.ac.kr/recruit/mock-dku-rise-admin',
      postedDate: '2026-12-09',
      deadline: '2026-12-27',
      region: '천안',
      snippet: '정부재정지원사업 예산 집행 및 행정 사무 지원, TOEIC 등 어학성적 제출 우대',
    },
    {
      sourceId: 'src-saramin-univ',
      sourceName: '대학 채용 제외 테스트 (Mock)',
      category: '대학 교직원',
      organization: '단국대학교 천안캠퍼스',
      title: '2027학년도 1학기 전임교원(조교수) 및 박사 연구원 초빙 공고',
      url: 'https://example.ac.kr/recruit/mock-dku-professor-excluded',
      postedDate: '2026-12-08',
      deadline: '2026-12-26',
      region: '천안',
      snippet: '제외 키워드(전임교원, 교수, 박사) 자동 필터링 테스트용 샘플',
    },
    {
      sourceId: 'src-jinhakpro-univ',
      sourceName: '수도권 대학 채용 (Mock)',
      category: '대학 교직원',
      organization: '수도권 주요 대학(서울)',
      title: '[서울] 2027학년도 학생처·교무처 일반행정 정규직 교직원 신입 채용',
      url: 'https://example.ac.kr/recruit/mock-seoul-univ-staff-2027',
      postedDate: '2026-12-11',
      deadline: '2026-12-29',
      region: '서울',
      snippet: '학사·학생 행사 운영 및 공문 기안(한글/엑셀), 어학성적 무관',
    },
    {
      sourceId: 'src-jinhakpro-univ',
      sourceName: '대학 채용 제외 테스트 (Mock)',
      category: '대학 교직원',
      organization: '수도권 대학 예시',
      title: '2027학년도 학과 행정 조교 모집 안내',
      url: 'https://example.ac.kr/recruit/mock-ta-excluded',
      postedDate: '2026-12-10',
      deadline: '2026-12-22',
      region: '서울',
      snippet: '제외 키워드(조교) 자동 필터링 테스트용 샘플',
    },
    {
      sourceId: 'src-alio-public',
      sourceName: '잡알리오 공기업·공공기관 (Mock)',
      category: '공기업/공공기관',
      organization: '충남지역산업진흥원',
      title: '[충남/세종 공기업·공공] 기업지원 일반행정·사무 전담인력 채용 (지역인재 우대)',
      url: 'https://example.go.kr/recruit/mock-cn-public-admin',
      postedDate: '2026-12-11',
      deadline: '2026-12-31',
      region: '충남/세종',
      snippet: '충청권 기업 지원 행정 및 예산 정산, 문서 기획 실무, 어학 무관',
    },
    {
      sourceId: 'src-alio-public',
      sourceName: '잡알리오 공기업·공공기관 (Mock)',
      category: '공기업/공공기관',
      organization: '수도권 도시시설관리공단',
      title: '[서울/경기 공기업] 2027년 상반기 일반행정·총무 신입직원 공개채용 (NCS)',
      url: 'https://example.go.kr/recruit/mock-metro-public-corp-2027',
      postedDate: '2026-12-11',
      deadline: '2027-01-04',
      region: '서울/경기',
      snippet: '공기업 일반행정·예산 결산·대민 민원 응대, 컴활·한글 OA 우대, 어학 제한 없음',
    },
    {
      sourceId: 'src-saramin-ga',
      sourceName: '사람인 사기업 (Mock)',
      category: '사기업',
      organization: '충청테크솔루션(주)',
      title: '[천안/아산 중견 사기업] 경영지원·총무팀 신입 정규직 채용 (어학 무관)',
      url: 'https://example.co.kr/recruit/mock-chungcheong-ga-2027',
      postedDate: '2026-12-11',
      deadline: '2026-12-23',
      region: '천안/아산',
      snippet: '중견기업 경영지원 및 총무 사무 업무, 컴퓨터활용능력 우대',
    },
    {
      sourceId: 'src-saramin-sales',
      sourceName: '사람인 사기업 (Mock)',
      category: '사기업',
      organization: '아산바이오헬스(주)',
      title: '[아산 중견 사기업] 국내 영업관리 및 마케팅 기획 신입 채용',
      url: 'https://example.co.kr/recruit/mock-asan-sales-mkt-2027',
      postedDate: '2026-12-10',
      deadline: '2027-01-05',
      region: '아산',
      snippet: '거래처 영업관리 및 브랜드 마케팅 기획, 토스(TOEIC Speaking) 우대',
    },
    {
      sourceId: 'src-wanted-mkt',
      sourceName: '원티드 수도권 사기업 (Mock)',
      category: '사기업',
      organization: '넥스트리테일커머스(주)',
      title: '[서울/판교 사기업] 브랜드 마케팅 기획 및 데이터 분석 신입 채용',
      url: 'https://example.co.kr/recruit/mock-seoul-brand-mkt-2027',
      postedDate: '2026-12-11',
      deadline: '2026-12-28',
      region: '서울/판교',
      snippet: '시장분석·프로모션 캠페인 기획 및 엑셀/데이터 분석(ADsP 우대), 어학 무관',
    },
    {
      sourceId: 'src-wanted-sales',
      sourceName: '원티드 수도권 사기업 (Mock)',
      category: '사기업',
      organization: '경인로지스틱스(주)',
      title: '[인천/경기 사기업] 고객사 영업관리 및 현장 운영지원 신입 사원 모집',
      url: 'https://example.co.kr/recruit/mock-incheon-sales-ops-2027',
      postedDate: '2026-12-10',
      deadline: '2027-01-02',
      region: '인천/경기',
      snippet: '거래처 고객 응대·CS 관리·현장 운영 협업 및 엑셀 실적 관리, TOEIC 등 영어성적 우대',
    },
    {
      sourceId: 'src-saramin-sales',
      sourceName: '사기업 제외 테스트 (Mock)',
      category: '사기업',
      organization: '글로벌재팬무역(주)',
      title: '[서울/천안] 일본어 필수 해외영업 경력직 채용 공고',
      url: 'https://example.co.kr/recruit/mock-jp-excluded',
      postedDate: '2026-12-09',
      deadline: '2026-12-30',
      region: '서울/천안',
      snippet: '제외 키워드(일본어 필수, 경력직) 자동 필터링 테스트용 샘플',
    },
  ];
}

async function fetchTextWithTimeout(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'text/html,application/xhtml+xml,application/json,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'ko-KR,ko;q=0.9',
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} ${res.statusText}`);
    }
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

/** 1) 사람인 공개 검색 결과 파서 */
function parseSaraminSource(html, source, cheerio) {
  const items = [];
  if (!cheerio) {
    throw new Error('cheerio가 필요합니다 (`npm install`).');
  }
  const $ = cheerio.load(html);
  $('div.item_recruit').each((_, el) => {
    const $el = $(el);
    const $a = $el.find('h2.job_tit a').first();
    const title = ($a.attr('title') || $a.text() || '')
      .replace(/\s+/g, ' ')
      .replace(/^[/|·\-\s]+/, '')
      .trim();
    const rawHref = $a.attr('href') || '';
    const recIdx = rawHref.match(/rec_idx=(\d+)/)?.[1];
    const url = recIdx
      ? `https://www.saramin.co.kr/zf_user/jobs/relay/view?rec_idx=${recIdx}`
      : resolveUrl(rawHref, source.url);
    if (!title || !url) return;

    const org = ($el.find('strong.corp_name a').first().text() || '').replace(/\s+/g, ' ').trim() || source.organization;
    const condSpans = $el
      .find('div.job_condition span')
      .map((__, sp) => $(sp).text().replace(/\s+/g, ' ').trim())
      .get()
      .filter(Boolean);
    const region = condSpans[0] || '';
    const sectorText = $el
      .find('div.job_sector')
      .text()
      .replace(/(등록일|수정일)\s*\d{2}\/\d{2}\/\d{2}\.?/g, '')
      .replace(/\s+/g, ' ')
      .replace(/^>\s*/, '')
      .trim();
    const dateRaw = $el.find('span.date').first().text().trim();

    items.push({
      sourceId: source.id,
      sourceName: source.name,
      category: source.category,
      organization: org,
      title,
      url,
      postedDate: new Date().toISOString().slice(0, 10),
      deadline: extractIsoDate(dateRaw),
      region,
      snippet: [...condSpans, sectorText]
        .filter(Boolean)
        .join(' · ')
        .replace(/\s*·\s*>\s*/g, ' · ')
        .slice(0, 200),
    });
  });
  return items;
}

/** 2) 잡알리오(공기업·공공기관) 실시간 게시판 파서 */
function parseAlioSource(html, source, cheerio) {
  const items = [];
  if (!cheerio) {
    throw new Error('cheerio가 필요합니다 (`npm install`).');
  }
  const $ = cheerio.load(html);
  $('table tbody tr').each((_, el) => {
    const $tds = $(el).find('td');
    if ($tds.length < 7) return;
    const $link = $(el).find('a[href*="recruitview.do"]').first();
    if (!$link.length) return;
    const title = $link.text().replace(/\s+/g, ' ').trim();
    const url = resolveUrl($link.attr('href') || '', 'https://job.alio.go.kr/');
    const org = $tds.eq(3).text().replace(/\s+/g, ' ').trim() || source.organization;
    const region = $tds.eq(4).text().replace(/\s+/g, ' ').trim();
    const empType = $tds.eq(5).text().replace(/\s+/g, ' ').trim();
    const postedRaw = $tds.eq(6).text().replace(/\s+/g, ' ').trim();
    const deadlineRaw = $tds.eq(7).text().replace(/\s+/g, ' ').trim();

    if (!title || !url) return;
    items.push({
      sourceId: source.id,
      sourceName: source.name,
      category: '공기업/공공기관',
      organization: org,
      title,
      url,
      postedDate: extractIsoDate(postedRaw),
      deadline: extractIsoDate(deadlineRaw),
      region,
      employmentTypeRaw: empType,
      snippet: `${org} · ${region} · ${empType} · 마감 ${deadlineRaw}`.slice(0, 220),
    });
  });
  return items;
}

/** 3) 원티드 공개 JSON API 파서 */
function parseWantedSource(jsonText, source) {
  const parsed = JSON.parse(jsonText);
  const rows = Array.isArray(parsed?.data) ? parsed.data : [];
  return rows
    .filter((row) => row?.id && row?.position)
    .map((row) => {
      const loc = [row.address?.location, row.address?.district].filter(Boolean).join(' ');
      const annFrom = typeof row.annual_from === 'number' ? row.annual_from : 0;
      const annTo = typeof row.annual_to === 'number' ? row.annual_to : 1;
      return {
        sourceId: source.id,
        sourceName: source.name,
        sourceType: 'wanted',
        category: source.category || '사기업',
        organization: row.company?.name || '원티드 등록기업',
        title: String(row.position).trim(),
        url: `https://www.wanted.co.kr/wd/${row.id}`,
        postedDate: new Date().toISOString().slice(0, 10),
        deadline: extractIsoDate(row.due_time || ''),
        region: loc || '서울/수도권',
        annualFrom: annFrom,
        annualTo: annTo,
        snippet: `${row.company?.name || ''} · ${loc || '수도권'} · 신입(${annFrom}~${annTo}년) (${source.name})`.slice(0, 220),
      };
    });
}

/** 4) 진학프로 대학 채용 파서 */
function parseJinhakproSource(html, source, cheerio) {
  const items = [];
  if (!cheerio) {
    throw new Error('cheerio가 필요합니다 (`npm install`).');
  }
  const $ = cheerio.load(html);
  $('a[href*="/recruit/"]').each((_, el) => {
    const $a = $(el);
    const href = $a.attr('href') || '';
    if (!/\/recruit\/\d+/.test(href)) return;
    const text = $a.text().replace(/\s+/g, ' ').trim();
    if (text.length < 8) return;
    const url = resolveUrl(href, 'https://www.jinhakpro.com/');
    const univMatch = text.match(/([가-힣A-Za-z]+대학교?)/);
    const org = univMatch ? univMatch[1] : '대학 채용(진학프로)';
    items.push({
      sourceId: source.id,
      sourceName: source.name,
      category: '대학 교직원',
      organization: org,
      title: text.slice(0, 110),
      url,
      postedDate: new Date().toISOString().slice(0, 10),
      deadline: extractIsoDate(text),
      region: '',
      snippet: text.slice(0, 220),
    });
  });
  return items;
}

/** 4-b) 충청권 대학 공식 채용 게시판 파서 (상명대/공주대/백석대 등) */
function parseUnivBoardSource(html, source, cheerio) {
  const items = [];
  if (!cheerio) {
    throw new Error('cheerio가 필요합니다 (`npm install`).');
  }
  const $ = cheerio.load(html);
  const linkPattern = source.selectors?.linkPattern || 'artclView.do';
  const today = new Date().toISOString().slice(0, 10);

  $('a[href]').each((_, el) => {
    const $a = $(el);
    const href = ($a.attr('href') || '').trim();
    if (!href || href.includes('mode=download') || !href.includes(linkPattern)) return;
    const rawTitle = $a.text().replace(/\s+/g, ' ').replace(/\s*새글\s*$/, '').trim();
    if (rawTitle.length < 6) return;
    const url = resolveUrl(href, source.url);
    const rowText = $a.closest('tr, li').text().replace(/\s+/g, ' ').trim();
    const defaultRegion =
      source.organization === '상명대학교'
        ? '서울/천안'
        : source.organization === '국립공주대학교'
          ? '천안/충남'
          : source.organization === '백석대학교'
            ? '천안'
            : '충청권';

    items.push({
      sourceId: source.id,
      sourceName: source.name,
      category: '대학 교직원',
      organization: source.organization || source.name,
      title: rawTitle,
      url,
      postedDate: extractIsoDate(rowText) || today,
      deadline: '',
      region: /서울/.test(rawTitle) ? '서울' : /천안/.test(rawTitle) ? '천안' : defaultRegion,
      snippet: `${source.organization} 공식 채용 게시판 · ${rawTitle}`.slice(0, 220),
    });
  });
  return items;
}

/** 5) 일반 HTML 게시판 파서 */
function parseHtmlSource(html, source, cheerio) {
  const items = [];
  if (!cheerio) {
    throw new Error('cheerio 패키지가 설치되어 있지 않습니다. `npm install`을 실행해 주세요.');
  }
  const $ = cheerio.load(html);
  const sel = source.selectors || {};
  const rowSelector = sel.item || 'table tbody tr, ul li';
  const titleSelector = sel.title || 'a';
  const linkSelector = sel.link || titleSelector;
  const dateSelector = sel.date || '';
  const companySelector = sel.company || '';

  $(rowSelector).each((_, el) => {
    const $row = $(el);
    const $titleEl = titleSelector === 'self' ? $row : $row.find(titleSelector).first();
    const $linkEl = linkSelector === 'self' ? $row : $row.find(linkSelector).first();

    const title = ($titleEl.text() || '').replace(/\s+/g, ' ').trim();
    const rawHref = $linkEl.attr('href') || $titleEl.attr('href') || '';
    const url = resolveUrl(rawHref, source.url);
    if (!title || !url || url.startsWith('javascript:')) return;

    const dateText = dateSelector ? $row.find(dateSelector).first().text().trim() : $row.text();
    const orgText = companySelector
      ? $row.find(companySelector).first().text().replace(/\s+/g, ' ').trim()
      : source.organization || source.name;

    items.push({
      sourceId: source.id,
      sourceName: source.name,
      category: source.category || '대학 교직원',
      organization: orgText || source.name,
      title,
      url,
      postedDate: extractIsoDate(dateText),
      deadline: '',
      region: '',
      snippet: $row.text().replace(/\s+/g, ' ').trim().slice(0, 220),
    });
  });
  return items;
}

/** 6) RSS / Atom 피드 파서 */
function parseRssSource(xml, source, cheerio) {
  const items = [];
  if (!cheerio) {
    throw new Error('cheerio 패키지가 설치되어 있지 않습니다. `npm install`을 실행해 주세요.');
  }
  const $ = cheerio.load(xml, { xmlMode: true });
  const sel = source.selectors || {};
  $(sel.item || 'item, entry').each((_, el) => {
    const $el = $(el);
    const title = $el.find(sel.title || 'title').first().text().replace(/\s+/g, ' ').trim();
    let link = $el.find(sel.link || 'link').first().text().trim();
    if (!link) link = $el.find('link').first().attr('href') || '';
    const url = resolveUrl(link, source.url);
    if (!title || !url) return;

    const dateRaw = $el.find(sel.date || 'pubDate, updated, published').first().text().trim() || '';
    const desc = $el
      .find('description, summary, content')
      .first()
      .text()
      .replace(/<[^>]*>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const org =
      $el.find(sel.company || 'author').first().text().replace(/\s+/g, ' ').trim() ||
      source.organization ||
      source.name;

    let postedDate = extractIsoDate(dateRaw);
    if (!postedDate && dateRaw) {
      const parsed = new Date(dateRaw);
      if (!Number.isNaN(parsed.getTime())) postedDate = parsed.toISOString().slice(0, 10);
    }

    items.push({
      sourceId: source.id,
      sourceName: source.name,
      category: source.category || '공기업/공공기관',
      organization: org,
      title,
      url,
      postedDate,
      deadline: extractIsoDate(desc),
      region: '',
      snippet: desc.slice(0, 220),
    });
  });
  return items;
}

/** 사람인·잡코리아 표준 기반 11개 세부 회사 유형 자동 판별 */
function classifyCompanyType(rawItem, source) {
  const org = String(rawItem.organization || '').trim();
  const title = String(rawItem.title || '').trim();
  const snip = String(rawItem.snippet || '').trim();
  const text = `${org} ${title} ${snip}`.toLowerCase();
  const orgLower = org.toLowerCase();
  const defaultType = String(source?.defaultCompanyType || '');

  // 1) 비영리·협회·의료
  const nonprofitMedRe =
    /대학교병원|대학병원|의료원|병원$|치과병원|한방병원|요양원|복지관|사회복지|협회$|협회\s|연합회|상공회의소|사단법인|재단법인|협동조합|비영리|노동조합|봉사단체|어린이재단|월드비전|굿네이버스|세이브더칠드런|적십자/;
  if (
    defaultType === '비영리·협회·의료' ||
    (nonprofitMedRe.test(orgLower) && !/한국.+연구원|국립.+연구원|테크노파크/.test(orgLower))
  ) {
    return '비영리·협회·의료';
  }

  // 2) 대학교·교육
  if (
    defaultType === '대학교·교육' ||
    defaultType === '대학교' ||
    source?.type === 'univ_board' ||
    source?.type === 'jinhakpro' ||
    /대학교|대학$|산학협력단|고등학교|중학교|초등학교|유치원|교육재단|평생교육원/.test(orgLower) ||
    /교직원|교학팀|대학\s*행정/.test(title)
  ) {
    return '대학교·교육';
  }

  // 3) 공기업
  const publicCorpRe =
    /한국전력공사|한국철도공사|코레일|한국수자원공사|한국도로공사|한국토지주택공사|한국가스공사|인천국제공항공사|한국공항공사|한국지역난방공사|한국석유공사|한국석탄공사|한국마사회|강원랜드|한국조폐공사|한국방송광고진흥공사|한국수력원자력|남동발전|남부발전|동서발전|서부발전|중부발전|주택도시보증공사|한국부동산원|에스알|인천항만공사|부산항만공사|여수광양항만공사|울산항만공사|서울교통공사|인천교통공사|대전교통공사|경기주택도시공사|서울주택도시공사|충남개발공사|대전도시공사|충북개발공사|세종도시교통공사|도시공사|개발공사|교통공사|시설공사|관광공사|환경공사|공사$|공기업/;
  if (defaultType === '공기업' || publicCorpRe.test(orgLower) || /공기업|도시공사|개발공사|교통공사/.test(title)) {
    return '공기업';
  }

  // 4) 공공기관
  const publicInstRe =
    /공단$|공단\s|연구원|진흥원|개발원|관리원|평가원|시험원|보증기금|신용보증|기술보증|산업인력|건강보험|국민연금|근로복지|고용정보|국립|시청$|도청$|교육청|구청$|군청$|공공기관|출연연|테크노파크|창조경제혁신센터|문화재단|복지재단|장학재단|신용회복위원회|금융감독원|예금보험/;
  if (
    source?.type === 'alio' ||
    defaultType === '공공기관' ||
    publicInstRe.test(orgLower) ||
    /공공기관|산하기관|출자출연/.test(title)
  ) {
    return '공공기관';
  }

  // 5) 금융기관
  const financeRe =
    /은행$|은행\(|증권|생명보험|손해보험|손해사정|화재해상|해상보험|자산운용|투자신탁|캐피탈|카드$|저축은행|신협|새마을금고|신용협동조합|금융지주|인슈어런스|신탁|여신금융|투자자문|벤처캐피탈|금융투자|생명$|라이프생명|에셋어드바이저|금융서비스/;
  if (defaultType === '금융기관' || financeRe.test(orgLower)) {
    return '금융기관';
  }

  // 6) 외국계기업
  const foreignRe =
    /코리아\(|코리아$|코퍼레이션|인터내셔널|인터내셔날|\(유\)|유한회사|유한책임회사|외국계|구글코리아|마이크로소프트|아마존|애플코리아|지멘스|보쉬|로레알|샤넬|루이비통|에르메스|디올|구찌|프라다|에트로|아디다스|나이키|이케아|코스트코|스타벅스|맥도날드|볼보|벤츠|비엠더블유|폭스바겐|테슬라|필립스|화이자|노바티스|로슈|사노피|존슨앤드존슨|유니레버|네슬레|오라클|캐논코리아|소니코리아|파나소닉|도요타|혼다|르노코리아|한국지엠|맨파워그룹|크릭앤리버/;
  if (defaultType === '외국계기업' || foreignRe.test(orgLower) || /외국계/.test(text)) {
    return '외국계기업';
  }

  // 7) 대기업
  const majorCorpRe =
    /삼성|현대자동차|현대모비스|현대건설|현대제철|현대글로비스|현대백화점|현대위아|현대트랜시스|현대엔지니어링|기아\(|^기아$|에스케이|\bsk[가-힣a-z0-9]|엘지|\blg[가-힣a-z0-9]|롯데|포스코|한화|\bgs[가-힣a-z0-9]|hd현대|신세계|이마트|케이티|\bkt[가-힣a-z0-9]|씨제이|\bcj[가-힣a-z0-9]|한진|대한항공|아시아나|카카오|네이버|라인플러스|두산|\bls[가-힣a-z0-9]|효성|디엘|\bdl이앤씨|에쓰오일|s-oil|쿠팡|넥슨|크래프톤|엔씨소프트|넷마블|셀트리온|에코프로|아모레퍼시픽|대기업|매출1000대/;
  if (defaultType === '대기업' || majorCorpRe.test(orgLower) || /대기업|매출1000대/.test(text)) {
    return '대기업';
  }

  // 8) 중견기업
  const midCorpRe =
    /오뚜기|농심|대상\(|풀무원|동원|삼양|매일유업|빙그레|오리온|하림|한국콜마|코스맥스|한미약품|유한양행|녹십자|종근당|대웅제약|보령|동아제약|영원무역|한샘|경동나비엔|쿠쿠|코웨이|세스코|휴온스|모토닉|흥국에프엔비|에스피씨|spc|이랜드|동국제강|세아|태광|금호|코오롱|호반|중흥|계룡건설|한솔|무림|깨끗한나라|에스원|다우기술|안랩|더존비즈온|한글과컴퓨터|솔브레인|원익|주성엔지니어링|리노공업|이오테크닉스|심텍|하나마이크론|에스에프에이|유라코퍼레이션|만도|에스엘|서연이화|동희산업|화신|한국단자|중견기업|중견|코스피|코스닥|상장사/;
  if (defaultType === '중견기업' || midCorpRe.test(orgLower) || /중견기업|코스피|코스닥|상장사/.test(text)) {
    return '중견기업';
  }

  // 9) 강소기업
  if (defaultType === '강소기업' || /강소기업|청년친화|이노비즈|innobiz|메인비즈|mainbiz|글로벌강소|수출유망|월드클래스/.test(text)) {
    return '강소기업';
  }

  // 10) 스타트업/벤처
  if (defaultType === '스타트업/벤처' || source?.type === 'wanted' || /스타트업|벤처기업|벤처확인|시리즈\s*[a-c]|saas|플랫폼/.test(text)) {
    return '스타트업/벤처';
  }

  // 11) 중소기업
  return '중소기업';
}

/** 고용형태 5종 자동 판별 ('정규직' | '채용형 인턴' | '계약직' | '인턴' | '확인필요') */
function classifyEmploymentType(rawItem) {
  const text = `${rawItem.employmentTypeRaw || ''} ${rawItem.title || ''} ${rawItem.snippet || ''}`.toLowerCase();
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

/** 신입·인턴·경력무관 전용 정책: 경력직·연차 필수·신입/경력 혼재 공고 차단 */
function isExperiencedOnly(rawItem, source) {
  const title = String(rawItem.title || '').trim();
  const snip = String(rawItem.snippet || '').trim();
  const titleLower = title.toLowerCase();
  const snipLower = snip.toLowerCase();
  const allLower = `${titleLower} ${snipLower}`;
  const isIntern = /인턴|intern/.test(allLower);
  const srcType = rawItem.sourceType || source?.type || '';

  if (
    /경력직|경력사원|경력\s*채용|경력\s*모집|경력자|경력\s*\d+\s*년|\d+\s*년\s*이상|\d+\s*년\s*이하|과장|차장|부장|팀장|실장|국장|이사급|총무이사|임원|책임급|선임급|수석급|시니어|\bsenior\b|\blead\b/.test(
      titleLower
    ) &&
    !isIntern
  ) {
    return true;
  }
  if (/대리급|대리\s*~/.test(titleLower) && !isIntern) return true;
  if (/신입[·/\s,]+경력|신입\s*및\s*경력/.test(titleLower) && !isIntern) return true;

  if (srcType === 'saramin') {
    if (isIntern) return false;
    if (/경력\s*\d+|신입·경력|신입\/경력|(^|·|\s)경력(\s*·|\s*$)/.test(snipLower)) {
      return true;
    }
    if (!/신입|신규\s*채용|공채|경력무관/.test(allLower)) return true;
  }

  if (srcType === 'wanted') {
    if (isIntern) return false;
    if (typeof rawItem.annualFrom === 'number' && rawItem.annualFrom > 0) return true;
    if (typeof rawItem.annualTo === 'number' && rawItem.annualTo > 1) return true;
  }

  if (['univ_board', 'jinhakpro', 'alio'].includes(srcType)) {
    if (/경력직|경력\s*채용|경력\s*\d+\s*년|경력사원|경력자|책임급|선임급|수석급/.test(allLower) && !isIntern) {
      return true;
    }
  }
  return false;
}

/** 경력 요건 라벨 분류 ('신입' | '인턴' | '경력무관') */
function classifyCareerLevel(rawItem, empType) {
  const text = `${rawItem.title || ''} ${rawItem.snippet || ''}`.toLowerCase();
  if (empType === '채용형 인턴' || empType === '인턴' || /인턴|intern/.test(text)) return '인턴';
  if (/경력무관/.test(text) && !/신입|신규\s*채용|공채/.test(text)) return '경력무관';
  return '신입';
}

/** 필터링, 지역 권역 필터, 추천 점수, 어학 상태 태깅 */
function evaluateItem(rawItem, filters, source, isLive) {
  const haystack = [
    rawItem.title,
    rawItem.organization,
    rawItem.region,
    rawItem.snippet,
  ]
    .filter(Boolean)
    .join(' ');
  const lower = haystack.toLowerCase();

  // 1) 제외 키워드 및 경력 전용 공고 차단 검사
  const excludeHits = (filters.excludeKeywords || []).filter((kw) =>
    lower.includes(String(kw).toLowerCase())
  );
  if (excludeHits.length > 0) {
    return { excluded: true, excludeHits };
  }
  if (isExperiencedOnly(rawItem, source)) {
    return { excluded: true, excludeHits: ['경력전용'] };
  }

  // 2) 지역 및 직무 키워드 매칭 점수
  const matchedRegions = (filters.includeRegions || []).filter((reg) =>
    lower.includes(String(reg).toLowerCase())
  );
  const matchedKeywords = (filters.includeKeywords || []).filter((kw) =>
    lower.includes(String(kw).toLowerCase())
  );

  const companyType = classifyCompanyType(rawItem, source);
  const employmentType = classifyEmploymentType(rawItem);
  const careerLevel = classifyCareerLevel(rawItem, employmentType);
  const category =
    companyType === '대학교·교육'
      ? '대학 교직원'
      : companyType === '공기업' || companyType === '공공기관'
        ? '공기업/공공기관'
        : '사기업';
  const regionLabel =
    rawItem.region || (matchedRegions.length > 0 ? matchedRegions.slice(0, 2).join('/') : '지역 확인필요');
  const regionGroup = inferRegionGroup(`${regionLabel} ${haystack}`);

  // 실수집 모드에서는 타 지역(경남·전남·부산 등 충청/수도권 외) 공고 자동 제외
  if (isLive && regionGroup === '기타/전국' && rawItem.region && !/전국|재택|무관/.test(rawItem.region)) {
    return { excluded: true, excludeHits: ['비선호지역'] };
  }

  // 잡알리오 전체 목록에서는 행정/사무/지원 등 직무 키워드가 1개 이상 매칭되거나 대학/행정 계열인 경우 우선 통과
  if (isLive && source?.type === 'alio' && matchedKeywords.length === 0) {
    return { excluded: true, excludeHits: ['비관련직무'] };
  }

  const matchScore = matchedKeywords.length * 2 + matchedRegions.length;

  // 3) 어학 상태 3단계 판별 -> "조건 있음" | "어학 무관" | "확인필요"
  const matchedLanguageKeywords = (filters.languageKeywords || []).filter((lk) =>
    lower.includes(String(lk).toLowerCase())
  );
  const hasExplicitNoLang = /어학\s*(무관|제한\s*없음)|어학성적\s*무관/.test(lower);
  const languageStatus = hasExplicitNoLang
    ? '어학 무관'
    : matchedLanguageKeywords.length > 0
      ? '조건 있음'
      : '확인필요';

  const isDispatchOrTemp = /파견직|파견계약|도급|아르바이트|\b알바\b/.test(lower);
  const recommendedTracks = inferRecommendedTracks(haystack, category);

  return {
    excluded: false,
    job: {
      id: `col-${crypto.createHash('sha256').update(String(rawItem.url)).digest('hex').slice(0, 14)}`,
      title: rawItem.title,
      organization: rawItem.organization || source?.organization || source?.name || '기관명 확인필요',
      url: rawItem.url,
      sourceId: rawItem.sourceId || source?.id || 'manual',
      sourceName: rawItem.sourceName || source?.name || '수집 소스',
      category,
      companyType,
      employmentType,
      careerLevel,
      region: regionLabel,
      regionGroup,
      postedDate: rawItem.postedDate || '',
      deadline: rawItem.deadline || '',
      languageStatus,
      isDispatchOrTemp,
      matchedLanguageKeywords,
      matchedRegions,
      matchedKeywords,
      recommendedTracks,
      matchScore,
      snippet: rawItem.snippet || '',
      collectedAt: new Date().toISOString(),
    },
  };
}

export async function collectJobs({ mock = false } = {}) {
  const configRaw = await fs.readFile(CONFIG_PATH, 'utf-8');
  const config = JSON.parse(configRaw);
  const sources = Array.isArray(config.sources) ? config.sources : [];
  const filters = config.filters || {
    includeRegions: [],
    includeKeywords: [],
    excludeKeywords: [],
    languageKeywords: [],
  };

  const cheerio = mock ? null : await loadCheerio();
  const logs = [];
  const rawCollected = [];
  let succeededSources = 0;
  let failedSources = 0;

  if (mock) {
    const mockItems = getMockRawItems();
    rawCollected.push(...mockItems);
    succeededSources = sources.filter((s) => s.enabled !== false).length;
    logs.push({
      sourceId: 'mock',
      sourceName: '오프라인 샘플 모드 (--mock)',
      status: 'ok',
      fetched: mockItems.length,
      message: `샘플 공고 ${mockItems.length}건 로드 완료 (제외 키워드 필터링 테스트 포함)`,
    });
  } else {
    const activeSources = sources.filter((s) => s.enabled !== false);
    for (const source of activeSources) {
      const url = String(source.url || '').trim();
      if (
        !url ||
        url.includes('example.ac.kr') ||
        url.includes('example.go.kr') ||
        url.includes('example.co.kr') ||
        url.includes('example.com') ||
        url.includes('placeholder')
      ) {
        failedSources += 1;
        logs.push({
          sourceId: source.id,
          sourceName: source.name,
          status: 'skipped',
          fetched: 0,
          message: '플레이스홀더 URL입니다. [소스 관리]에서 실제 URL로 교체해 주세요.',
        });
        continue;
      }

      try {
        let parsed = [];
        if (source.type === 'alio') {
          const maxPages = Math.max(1, Math.min(5, Number(source.pages || 3)));
          for (let pageNo = 1; pageNo <= maxPages; pageNo++) {
            const pageUrl = pageNo === 1 ? url : `${url}${url.includes('?') ? '&' : '?'}pageNo=${pageNo}`;
            const pageBody = await fetchTextWithTimeout(pageUrl);
            parsed.push(...parseAlioSource(pageBody, source, cheerio));
          }
        } else {
          const body = await fetchTextWithTimeout(url);
          if (source.type === 'wanted') parsed = parseWantedSource(body, source);
          else if (source.type === 'saramin') parsed = parseSaraminSource(body, source, cheerio);
          else if (source.type === 'univ_board') parsed = parseUnivBoardSource(body, source, cheerio);
          else if (source.type === 'jinhakpro') parsed = parseJinhakproSource(body, source, cheerio);
          else if (source.type === 'rss') parsed = parseRssSource(body, source, cheerio);
          else parsed = parseHtmlSource(body, source, cheerio);
        }

        rawCollected.push(...parsed);
        succeededSources += 1;
        logs.push({
          sourceId: source.id,
          sourceName: source.name,
          status: 'ok',
          fetched: parsed.length,
          message: `${parsed.length}건 파싱 완료`,
        });
      } catch (err) {
        failedSources += 1;
        logs.push({
          sourceId: source.id,
          sourceName: source.name,
          status: 'error',
          fetched: 0,
          message: err?.message || '요청 실패',
        });
      }
    }
  }

  const sourceMap = new Map(sources.map((s) => [s.id, s]));
  const seenUrls = new Set();
  const acceptedJobs = [];
  let excludedItems = 0;
  let dedupedItems = 0;

  for (const rawItem of rawCollected) {
    const normUrl = String(rawItem.url || '').trim();
    if (!normUrl) continue;
    if (seenUrls.has(normUrl)) {
      dedupedItems += 1;
      continue;
    }
    seenUrls.add(normUrl);

    const res = evaluateItem(rawItem, filters, sourceMap.get(rawItem.sourceId), !mock);
    if (res.excluded) {
      excludedItems += 1;
      continue;
    }
    acceptedJobs.push(res.job);
  }

  // 직전 수집 URL 목록을 읽어 신규 공고(isNew) 태깅
  let prevUrlSet = new Set();
  try {
    const prevRaw = await fs.readFile(OUTPUT_PATH, 'utf-8');
    const prevData = JSON.parse(prevRaw);
    if (Array.isArray(prevData?.jobs) && prevData.mode === (mock ? 'mock' : 'live')) {
      prevUrlSet = new Set(prevData.jobs.map((j) => j.url).filter(Boolean));
    }
  } catch {
    // 첫 수집 시 무시
  }

  for (const job of acceptedJobs) {
    job.isNew = prevUrlSet.size > 0 && !prevUrlSet.has(job.url);
  }

  acceptedJobs.sort(
    (a, b) =>
      Number(Boolean(b.isNew)) - Number(Boolean(a.isNew)) ||
      b.matchScore - a.matchScore ||
      String(b.postedDate || '').localeCompare(String(a.postedDate || ''))
  );

  const resultPayload = {
    schemaVersion: '1.0.0',
    mode: mock ? 'mock' : 'live',
    collectedAt: new Date().toISOString(),
    stats: {
      totalSources: sources.filter((s) => s.enabled !== false).length,
      succeededSources,
      failedSources,
      rawItems: rawCollected.length,
      excludedItems,
      dedupedItems,
      savedItems: acceptedJobs.length,
    },
    logs,
    jobs: acceptedJobs,
  };

  await fs.writeFile(OUTPUT_PATH, JSON.stringify(resultPayload, null, 2), 'utf-8');
  return resultPayload;
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const isMock = process.argv.includes('--mock');
  collectJobs({ mock: isMock })
    .then((res) => {
      console.log(
        `[CareerHub Collector] 완료 (${res.mode}) — 수집 ${res.stats.rawItems}건 / 제외 ${res.stats.excludedItems}건 / 최종 저장 ${res.stats.savedItems}건`
      );
      for (const log of res.logs) {
        console.log(`  - [${log.status.toUpperCase()}] ${log.sourceName}: ${log.message}`);
      }
    })
    .catch((err) => {
      console.error('[CareerHub Collector] 치명적 오류:', err);
      process.exitCode = 1;
    });
}
