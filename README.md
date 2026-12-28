# CareerHub 2027 — 취업 준비 통합 워크스페이스

별도의 백엔드 DB 없이 브라우저에서 즉시 동작하는 고밀도 취업 준비 대시보드 및 경량 채용 공고 자동 수집기입니다.

🔗 **라이브 데모 (GitHub Pages)**: https://ylunky1-cyber.github.io/careerhub-2027/

---

## 주요 기능

- **대시보드 & 스펙 헤더**: 학력·수상·자격증·실무 툴·어학 목표를 상단에서 한눈에 관리하고 원클릭 복사 지원
- **STAR 경험 아카이브**: 경험별 Situation / Task / Action / Result 구조화 및 300자·500자·800자 맞춤 요약본 관리
- **자소서 스플릿 에디터**: 공고별 문항 작성, 실시간 글자 수(공백 포함/제외) 카운트, **타사명 오기재 자동 감지·하이라이트**, 버전 스냅샷 저장
- **지원 현황 칸반 보드 & 일정 통계**: 관심 공고 → 서류 작성 → 제출 → 면접 → 결과 단계 관리, D-Day 자동 정렬, 어학/직무 필터
- **공고 인박스 & 경험 매칭**: 대학 공식 채용 게시판·잡알리오·사람인 등 다중 소스 수집(`server.mjs` / `serve.ps1` 로컬 실행 시 실시간 수집 지원) 및 공고별 STAR 경험 적합도 추천
- **면접 준비 모듈 & 데이터 백업**: `localStorage` 자동 저장, JSON 전체 백업/복원, 다크/라이트 테마 전환

## 실행 방법

### 1. 웹에서 바로 체험하기
GitHub Pages 라이브 데모 링크를 열면 `data/seed.json` 초기 데이터로 즉시 동작하며, 모든 편집 내역은 브라우저 `localStorage`에 저장됩니다.

### 2. 로컬에서 전체 기능(실시간 공고 수집·자동 백업 포함) 실행하기
- **Windows 원클릭 실행**: `start.bat` 실행 (Node.js 우선, 미설치 시 PowerShell `serve.ps1` 자동 폴백)
- **Node.js 실행**:
  ```bash
  npm install
  npm start
  ```

## 기술 스택
- Vanilla HTML5, CSS3 (CSS Variables, Light/Dark Theme), ES Modules JavaScript
- Local Collector & Server: Node.js (`server.mjs`, `cheerio`) / PowerShell (`serve.ps1`)
- 상세 설계 문서는 [`SPEC.md`](./SPEC.md)를 참고하세요.
