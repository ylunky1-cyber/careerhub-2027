# CareerHub 2027 — 프로젝트 명세서 (`SPEC.md`)

> 취업 준비생용 로컬 정적 웹 대시보드 **CareerHub 2027**의 아키텍처, 데이터 스키마, 기능 명세 및 마일스톤 구현 계획서입니다.

---

## 1. 프로젝트 개요 및 기술 원칙

- **목표**: 별도의 백엔드 서버나 외부 DB 없이 브라우저에서 즉시 동작하는 고밀도 취업 준비 대시보드 구축
- **기술 스택**:
  - **Vanilla HTML5 + CSS3 (CSS Variables) + ES Modules JavaScript** (외부 런타임/프레임워크 의존성 `0개`)
  - 폰트: `Pretendard` / 시스템 산세리프 폴백 + 코드/글자수 카운터용 `JetBrains Mono` / 고정폭 폰트
- **데이터 영속성**:
  - 모든 상태 변경 시 `localStorage` (`careerhub_2027_state_v1`)에 자동 저장 (디바운스 적용)
  - 최초 실행 시 `data/seed.json`을 로드하여 초기화 (로컬 정적 서버 및 `file://` 환경 모두 안전하게 동작하도록 시드 로더 구성)
  - **전체 JSON 백업(Export)** / **복원(Import, 스키마 검증 포함)** / **초기 시드 데이터로 리셋** 기능 제공
- **UI/UX 방향**:
  - 좌측 고정 사이드바 탭 전환 + 상단 컴팩트 스펙 헤더 + 우측 고밀도 메인 워크스페이스
  - 다크/라이트 테마 전환 지원 (CSS 변수 기반, `localStorage` 유지)
  - 빠른 복사(원클릭 클립보드 + 토스트 알림), 키보드 친화적 입력, 깔끔한 타이포그래피

---

## 2. 디렉터리 및 파일 구조 (계획)

```text
careerhub-2027/
├── SPEC.md                     # 프로젝트 명세서 (현재 문서)
├── package.json                # 경량 수집기 의존성 (cheerio) 및 실행 스크립트
├── server.mjs                  # [M5] Node.js 로컬 정적 서버 + /api/* 수집/설정/파싱 API
├── serve.ps1                   # Windows PowerShell 무의존성 폴백 로컬 서버 (+ /api/* 호환)
├── start.bat                   # 원클릭 실행 배치 파일 (Node.js 우선, 미설치 시 PowerShell 폴백)
├── index.html                  # 메인 엔트리 (사이드바, 스펙 헤더, 탭 뷰 컨테이너, 모달/토스트)
├── scripts/
│   └── collect_jobs.mjs        # [M5] fetch + cheerio 경량 공고 수집기 (--mock 샘플 모드 지원)
├── utils/
│   └── experienceMatcher.js    # [M6] 공고별 STAR 경험 적합도(100점) 및 TOP 3 추천 순수 계산 모듈
├── data/
│   ├── seed.json               # 초기 프로필, STAR 경험 8종, 채용 파이프라인
│   ├── collector_config.json   # [M5] 수집 대상 소스(HTML/RSS) 및 필터 키워드 설정
│   ├── collected_jobs.json     # [M5] 수집 결과 및 소스별 수집 로그 저장 파일
│   └── matcher_rules.json      # [M6] 역량 클러스터 동의어 사전, 경험 기본 가중치, OA 시너지 규칙
├── css/
│   ├── tokens.css              # 디자인 토큰 (라이트/다크 테마 색상, 타이포그래피, 간격)
│   ├── layout.css              # 대시보드 셸, 사이드바, 스펙 헤더, 반응형 레이아웃
│   └── components.css          # 카드, 배지, 탭, 스플릿 에디터, 칸반 보드, 공고 인박스
└── js/
    ├── app.js                  # 앱 초기화, 탭 라우팅, 전역 이벤트 바인딩
    ├── store.js                # 상태 관리, localStorage 자동 저장, seed.json 로드, JSON 백업/복원
    ├── utils.js                # 클립보드 복사, 토스트, D-Day 계산, 글자 수 계산, HTML 이스케이프
    └── modules/
        ├── headerSpec.js       # [M1] 스펙 헤더 렌더링, 어학 토글, 원클릭 복사, 테마/백업 컨트롤
        ├── starArchive.js      # [M2] STAR 경험 아카이브 CRUD, 필터링, 300/500/800자 요약 탭
        ├── essayEditor.js      # [M3] 자소서 스플릿 에디터, 타사명 오기재 감지/하이라이트, 버전 저장
        ├── kanbanBoard.js      # [M4] 지원 현황 칸반 보드, D-Day 자동 정렬, 어학/직무 필터, 에디터 연동
        └── jobInbox.js         # [M5] 공고 인박스 탭, 수집 실행, 소스 관리, URL 빠른 등록, 칸반 이관
```

---

## 3. 데이터 스키마 (`data/seed.json` 및 `localStorage`)

최상위 상태 객체 구조:

| 최상위 키 | 타입 | 설명 |
|---|---|---|
| `schemaVersion` | `string` | 스키마 버전 (`"1.0.0"`), 백업 복원 시 호환성 검증에 사용 |
| `meta` | `object` | 앱 이름, 생성일, 마지막 수정 시각 (`updatedAt`) |
| `settings` | `object` | 테마(`light`/`dark`), 활성 탭, 제외 키워드(`excludeKeywords`), 사용자 추가 금지어(`customForbiddenWords`), 칸반 정렬 옵션 |
| `profile` | `object` | 학력, 수상, 자격증, 실무툴, 어학 목표(`preparing`/`acquired` 토글), 목표 트랙 |
| `experiences` | `Experience[]` | STAR 경험 아카이브 배열 (초기 8종) |
| `pipeline` | `PipelineCard[]` | 지원 현황 칸반 카드 배열 (초기 3종) 및 카드별 연결 자소서 문항(`essays`) |

### 주요 엔티티 상세

1. **`Experience` (STAR 경험)**
   - `id`, `title`, `period`, `organization`, `role`
   - `tracks`: 목표 직무 트랙 배열 (`대학 교직원`, `일반행정/경영지원`, `마케팅`, `영업관리`)
   - `tags`: 역량 키워드 배열
   - `summaryHint`: 핵심 요약 힌트
   - `star`: `{ situation, task, action, result }`
   - `summaries`: `{ s300, s500, s800 }` (글자 수별 맞춤 요약본)
   - `pinned`, `updatedAt`

2. **`PipelineCard` (지원 공고 카드)**
   - `id`, `companyName`, `companyAliases` (약칭/별칭 오기재 검사용), `positionTitle`
   - `tracks`: 관련 직무 트랙 배열
   - `status`: `"interested"` (관심 공고) | `"writing"` (서류 작성 중) | `"submitted"` (서류 제출 완료) | `"interview"` (면접/전형 중) | `"result"` (최종 결과)
   - `region`: 근무 지역 (예: `천안/충청`)
   - `languageReq`: `"none"` (무관) | `"none_or_check"` (무관/확인필요) | `"preferred"` (우대) | `"required"` (필수)
   - `deadline`: 마감일 (`YYYY-MM-DD`, D-Day 계산 기준)
   - `jobUrl`, `memo`, `keywords` (제외 키워드 매칭 검사 대상)
   - `essays`: 해당 공고에 연결된 자소서 문항 배열 (`EssayItem[]`)

3. **`EssayItem` (자소서 문항)**
   - `id`, `question`, `charLimit` (목표 글자 수), `countMode` (`"withSpaces"` | `"withoutSpaces"`), `content`
   - `linkedExperienceIds`: 참조한 STAR 경험 ID 목록
   - `versions`: 저장된 스냅샷 배열 (`{ id, label, content, savedAt, charCountWithSpaces, charCountWithoutSpaces }`)

---

## 4. 핵심 UX 상세 명세

### 4.1 타사 기업명 오기재 자동 감지 및 하이라이트 (Milestone 3 핵심)
- **검사 대상 단어 목록 생성 규칙**:
  1. 파이프라인(`pipeline`)에 등록된 모든 카드 중 **현재 선택된 지원 카드(`activeJobId`)를 제외한** 나머지 카드들의 `companyName` 및 `companyAliases` (단, 현재 선택된 카드의 `companyName`과 완전히 동일한 문자열은 제외)
  2. 사용자가 직접 등록한 추가 금지어 목록 (`settings.customForbiddenWords`, 예: 이전 지원 기업명, 오타 주의 단어)
- **실시간 감지 및 표시**:
  - 에디터 입력 시 대소문자 구분 없이(`case-insensitive`) 본문 내 포함 여부를 즉시 검사
  - 1개 이상 감지되면 에디터 상단에 **고대비 경고 배너** 노출 (감지된 단어별 출현 횟수 및 출처 공고 표시)
  - 텍스트 영역 하단/배경 동기화 레이어(Backdrop Highlight Overlay)를 통해 본문 내 **해당 단어를 실시간 하이라이트 표시**
  - 스크롤 동기화 및 리사이즈 대응으로 커서 위치와 하이라이트 정렬 유지

### 4.2 스펙 헤더 원클릭 복사 (Milestone 1)
- 지원서 작성 시 반복 입력하는 학력, 수상, 자격증, 실무툴, 어학 상태를 상단 스펙 바/서랍에서 **개별 칩 클릭 복사** 또는 **전체 요약 복사** 가능
- 어학 목표(`TOEIC Speaking IM2~IH`)는 헤더에서 즉시 `준비 중` ↔ `취득 완료` 토글 가능 (`취득 완료` 시 점수/등급 입력 표시)
- 제외 키워드(`일본어 특화`, `일본어 필수`)는 설정 및 칸반 공고 경고 배지와 연동

### 4.3 D-Day 자동 정렬 및 어학 필터 (Milestone 4)
- 마감일 기준 `D-N`, `D-Day`, `마감(D+N)` 배지 자동 산출 (임박 3일 이내 강조 색상)
- 칸반 각 컬럼 내 카드가 기본으로 **마감 임박순(D-Day 오름차순, 마감 지난 공고는 하단)** 자동 정렬
- 상단 필터 바에서 **어학 요건(`전체 / 무관(확인필요 포함) / 무관만 / 우대 / 필수`)**, **목표 직무 트랙**, **제외 키워드 포함 공고 숨기기/경고** 필터 제공

---

## 5. 마일스톤별 구현 계획

### Milestone 1: 레이아웃, 다크/라이트 테마, 스펙 헤더, JSON 백업/복원
- 대시보드 기본 레이아웃(사이드바 탭: `대시보드/스펙`, `STAR 아카이브`, `자소서 에디터`, `지원 칸반`) 구축
- 라이트/다크 테마 전환 및 영속화
- 스펙 헤더 구현: 학력·수상·자격증·실무툴·어학 토글·목표 트랙·제외 키워드 표시 및 편집, 항목별/전체 원클릭 복사
- `localStorage` 자동 저장 엔진 + JSON 전체 내보내기(다운로드) / 불러오기(유효성 검증) / 초기 시드 복구

### Milestone 2: STAR 경험 아카이브
- 초기 8종 경험 목록 카드/리스트 뷰 및 상세 편집 패널
- 경험 추가(Create), 수정(Update), 삭제(Delete), 핀 고정(Pin)
- 검색창 + 목표 직무 트랙 필터 + 태그 멀티 필터
- `S / T / A / R` 구조화 입력 폼 및 **`300자` / `500자` / `800자` 요약 탭** (실시간 글자 수 카운트, 한도 초과 표시, 요약본 원클릭 복사)

### Milestone 3: 자소서 스플릿 에디터
- 좌우 스플릿 레이아웃:
  - 좌측: STAR 경험 아카이브 검색·필터 + 300/500/800자 요약 미리보기 및 원클릭 본문 삽입/복사
  - 우측: 지원 공고 및 문항 선택기, 문항 추가/수정/삭제, 본문 에디터
- 실시간 글자 수 카운터 (공백 포함 / 공백 제외 동시 표시 + 목표 글자 수 진행 바)
- **타사 기업명 오기재 자동 감지 경고 배너 + 본문 실시간 하이라이트 + 사용자 금지어 관리**
- 문항별 **버전 스냅샷 저장**, 목록 조회, 이전 버전 미리보기 및 복원

### Milestone 4: 지원 현황 칸반 보드
- 5단계 상태 컬럼 (`관심 공고`, `서류 작성 중`, `서류 제출 완료`, `면접/전형 중`, `최종 결과`)
- 카드 생성/수정/삭제 및 상태 이동 (드래그 앤 드롭 + 모바일/키보드용 빠른 상태 변경 드롭다운)
- D-Day 자동 계산 및 컬럼 내 마감 임박순 자동 정렬
- 어학 요건 필터 (`무관/확인필요`, `무관`, `우대`, `필수`), 직무 트랙 필터, 제외 키워드 경고 배지
- 카드 상세에서 자소서 문항 현황 확인 및 **"자소서 에디터로 이동"** 원클릭 연동 (해당 공고·문항 자동 선택)

### Milestone 5: 조건별 채용 공고 자동 수집기 & 공고 인박스 연동
1. **수집 설정 (`data/collector_config.json`)**
   - `sources`: HTML 게시판 및 RSS 피드 수집 대상 목록 (충청권·수도권 대학 채용 게시판 템플릿 + 공기업·공공기관 RSS 템플릿 + 사기업(중견·일반기업) 채용 피드 템플릿 기본 탑재, 대시보드에서 URL/선택자/활성화 토글 편집 가능)
   - `filters`: `includeRegions` (충청권 + 수도권 서울·경기·인천·판교·수원·평택 등), `includeKeywords`, `excludeKeywords`, `languageKeywords`
2. **경량 수집 스크립트 (`scripts/collect_jobs.mjs`)**
   - `fetch` + `cheerio` 기반 경량 파서 (브라우저 자동화 미사용)
   - `excludeKeywords` 자동 제외 → `includeKeywords`/`includeRegions` 매칭 점수 및 추천 태그 부여 → 기업 유형(`대학 교직원` / `공기업/공공기관` / `사기업`) 및 권역(`충청권` / `수도권` / `기타`) 자동 분류 → `languageKeywords` 기반 어학 상태(`"조건 있음"` / `"무관/확인필요"`) 자동 태깅 → URL 기준 중복 제거 후 `data/collected_jobs.json` 저장
   - 개별 소스 실패 시 전체 중단 없이 오류 로그 기록 (`logs[]`)
   - 오프라인/초기 연동 테스트용 `--mock` 샘플 모드 지원 (수도권·충청권 × 대학·공기업·사기업 샘플 포함)
3. **로컬 API 서버 (`server.mjs` + `serve.ps1` 호환 + `start.bat`)**
   - `GET /api/collected-jobs`: 최신 수집 공고 및 로그 조회
   - `POST /api/collect`: 수집 실행 (`{ mock: boolean }`) 후 즉시 결과 반환
   - `GET / PUT /api/collector-config`: 수집 소스·필터 설정 조회 및 저장
   - `POST /api/parse-url`: URL 빠른 등록용 페이지 제목/기관명 경량 파싱
   - `start.bat`: Node.js 설치 환경에서는 `node server.mjs`를 우선 실행하고, 미설치 환경에서도 PowerShell 서버(`serve.ps1`)가 동일한 `/api/*` 엔드포인트를 제공하여 즉시 동작
4. **대시보드 UI (`공고 인박스` 탭, `js/modules/jobInbox.js`)**
   - 상단 바: `[지금 공고 수집]`, `[샘플 수집 (--mock)]`, 마지막 수집 시각, `[소스 관리]` 모달, 유형 필터 칩(`전체` / `어학 무관·확인필요` / `대학 교직원` / `공기업/공공기관` / `사기업`) 및 지역 권역 필터(`전체 지역` / `충청권` / `수도권`)
   - 보조 입력기 (URL 빠른 등록): 크롤링이 막힌 채용 포털 공고 URL을 붙여넣어 제목·기관명을 임시 파싱하거나 바로 입력해 인박스 또는 칸반에 추가
   - 카드 액션: `[+ 지원 칸반에 추가]`(관심 공고 카드 생성 + `이관됨` 배지 표시), `[원문 보기]`, `[숨기기]`(`dismissedUrls` 영속 저장으로 재노출 방지)

### Milestone 6: 공고별 STAR 경험 TOP 3 자동 매칭 & 자소서 연동
1. **역량 클러스터 & 동의어 사전 (`data/matcher_rules.json`)**
   - 7대 역량 클러스터(`행정실무`, `예산감사`, `기획·마케팅`, `리더십·협업`, `고객응대·영업관리`, `행사운영`, `성실성·자기관리`) 동의어 사전
   - 8종 STAR 경험의 실무·증빙력 기본 변별력 가중치(`basePriority`: 5~10점)
   - OA·데이터 시너지 키워드 및 연계 어필 자격증/스펙 추천 규칙
2. **순수 매칭 계산 모듈 (`utils/experienceMatcher.js`)**
   - `recommendExperiences(job, experiences, rules)`: 외부 API 없이 로컬에서 100점 환산 적합도 산출
     - 직무 트랙 일치(+35점) + 키워드/동의어 매칭(최대 45점, `title` 매칭 1.5배 가중치) + 실무 기본 가중치(`basePriority`, 최대 10점) + OA·데이터 시너지 보너스(+10점 및 자격증 추천 배지)
   - 상위 3개 경험 반환: `experience`, `score`(0~100), `matchedKeywords`(최대 5개), `reason`(한 줄 추천 사유), `recommendedLength`(1순위 `800자`, 2~3순위 `500자`), `recommendedSpecs`
3. **공고 인박스 상세 슬라이드 드로어 & 자소서 에디터 연동**
   - 공고 카드 클릭 시 우측 슬라이드 드로어 오픈
   - 상단 **'상세 직무(JD) 붙여넣기'** 입력창: 붙여넣기·수정 시 200ms 디바운스로 TOP 3 경험 및 적합도 실시간 재계산
   - 중단 **추천 STAR 경험 TOP 3 카드**: 순위 배지, 적합도(%) 진행 바, 매칭 키워드 칩, 한 줄 추천 사유, 함께 어필할 스펙/자격증 배지, 선택 체크박스 및 다른 경험으로 교체 기능
   - 하단 **`[+ 칸반 추가 & 추천 경험 자소서에 고정]`**: 칸반 `관심 공고` 카드 생성(또는 업데이트) 시 `pinnedExperienceIds` 저장 → **자소서 스플릿 에디터**에서 해당 공고를 열면 좌측 STAR 패널 최상단에 **`추천 경험 (Pinned)`** 섹션으로 자동 고정 표시

---

## 6. 로컬 실행 방법

바탕화면 바로가기 또는 프로젝트 루트의 `start.bat`을 더블클릭하면 로컬 서버(`http://localhost:5500`)와 브라우저가 자동으로 열립니다.

```powershell
# Node.js 환경 (권장: cheerio 기반 실제 HTML/RSS 수집)
npm install
npm run collect:mock   # 오프라인 샘플 수집 테스트
npm start              # server.mjs 실행 (http://localhost:5500)

# 또는 Windows에서 start.bat 더블클릭 (Node.js 미설치 시 PowerShell API 서버로 자동 폴백)
```
