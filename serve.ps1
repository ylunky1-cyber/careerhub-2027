# CareerHub 2027 - 무의존성 로컬 웹 & 실제 채용 사이트 공고 수집 API 서버 (Windows PowerShell 기본 내장)
# 지원 소스 유형: saramin / alio / wanted / jinhakpro / html / rss
param(
  [int]$Port = 5500
)

[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$Root = (Resolve-Path $PSScriptRoot).Path
$ConfigPath = Join-Path $Root "data\collector_config.json"
$CollectedPath = Join-Path $Root "data\collected_jobs.json"
$AutoBackupPath = Join-Path $Root "data\autosave_backup.json"
$Prefix = "http://localhost:$Port/"

$MimeTypes = @{
  ".html" = "text/html; charset=utf-8"
  ".css"  = "text/css; charset=utf-8"
  ".js"   = "application/javascript; charset=utf-8"
  ".mjs"  = "application/javascript; charset=utf-8"
  ".json" = "application/json; charset=utf-8"
  ".svg"  = "image/svg+xml"
  ".png"  = "image/png"
  ".jpg"  = "image/jpeg"
  ".ico"  = "image/x-icon"
  ".md"   = "text/markdown; charset=utf-8"
}

$HttpHeaders = @{
  "User-Agent" = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36"
  "Accept-Language" = "ko-KR,ko;q=0.9"
}

function Send-JsonResponse($Response, [int]$StatusCode, $Obj) {
  $Json = ($Obj | ConvertTo-Json -Depth 12)
  $Bytes = [System.Text.Encoding]::UTF8.GetBytes($Json)
  $Response.StatusCode = $StatusCode
  $Response.ContentType = "application/json; charset=utf-8"
  $Response.Headers.Add("Cache-Control", "no-store")
  $Response.ContentLength64 = $Bytes.Length
  $Response.OutputStream.Write($Bytes, 0, $Bytes.Length)
}

function Read-RequestJson($Request) {
  $Reader = New-Object System.IO.StreamReader($Request.InputStream, [System.Text.Encoding]::UTF8)
  $Text = $Reader.ReadToEnd()
  $Reader.Close()
  if ([string]::IsNullOrWhiteSpace($Text)) { return @{} }
  return ($Text | ConvertFrom-Json)
}

function Clean-HtmlText([string]$Text) {
  if ([string]::IsNullOrWhiteSpace($Text)) { return "" }
  $decoded = [System.Net.WebUtility]::HtmlDecode(($Text -replace '<[^>]+>', ' '))
  return ($decoded -replace '\s+', ' ').Trim()
}

function Extract-IsoDate([string]$Text) {
  if ([string]::IsNullOrWhiteSpace($Text)) { return "" }
  $m = [regex]::Match($Text, '(20\d{2})[.\-/](\d{1,2})[.\-/](\d{1,2})')
  if ($m.Success) {
    return "{0}-{1}-{2}" -f $m.Groups[1].Value, $m.Groups[2].Value.PadLeft(2, '0'), $m.Groups[3].Value.PadLeft(2, '0')
  }
  $m2 = [regex]::Match($Text, '\b(\d{2})[.\-/](\d{1,2})[.\-/](\d{1,2})\b')
  if ($m2.Success) {
    return "20{0}-{1}-{2}" -f $m2.Groups[1].Value, $m2.Groups[2].Value.PadLeft(2, '0'), $m2.Groups[3].Value.PadLeft(2, '0')
  }
  $m3 = [regex]::Match($Text, '~\s*(\d{1,2})/(\d{1,2})')
  if ($m3.Success) {
    $now = Get-Date
    $mo = [int]$m3.Groups[1].Value
    $day = [int]$m3.Groups[2].Value
    $yr = $now.Year
    if ($now.Month -ge 11 -and $mo -le 2) { $yr++ }
    return "{0}-{1:D2}-{2:D2}" -f $yr, $mo, $day
  }
  return ""
}

function Get-MockRawItems {
  return @(
    @{
      sourceId = "src-saramin-univ"; sourceName = "충청권 대학 채용 (Mock)"; category = "대학 교직원"
      organization = "상명대학교 천안캠퍼스"; title = "[천안] 2027학년도 단과대학 교학팀 일반행정 계약직원 채용 공고"
      url = "https://example.ac.kr/recruit/mock-smu-2027-admin"; postedDate = "2026-12-10"; deadline = "2026-12-24"
      region = "천안"; snippet = "학사 행정 및 문서 작성(아래한글, 엑셀 활용), 어학성적 무관"
    },
    @{
      sourceId = "src-saramin-univ"; sourceName = "충청권 대학 채용 (Mock)"; category = "대학 교직원"
      organization = "단국대학교 천안캠퍼스"; title = "[천안] 산학협력단 RISE 사업 일반행정 및 사무 전담직원 모집"
      url = "https://example.ac.kr/recruit/mock-dku-rise-admin"; postedDate = "2026-12-09"; deadline = "2026-12-27"
      region = "천안"; snippet = "정부재정지원사업 예산 집행 및 행정 사무 지원, TOEIC 등 어학성적 제출 우대"
    },
    @{
      sourceId = "src-saramin-univ"; sourceName = "대학 채용 제외 테스트 (Mock)"; category = "대학 교직원"
      organization = "단국대학교 천안캠퍼스"; title = "2027학년도 1학기 전임교원(조교수) 및 박사 연구원 초빙 공고"
      url = "https://example.ac.kr/recruit/mock-dku-professor-excluded"; postedDate = "2026-12-08"; deadline = "2026-12-26"
      region = "천안"; snippet = "제외 키워드(전임교원, 교수, 박사) 자동 필터링 테스트용 샘플"
    },
    @{
      sourceId = "src-jinhakpro-univ"; sourceName = "수도권 대학 채용 (Mock)"; category = "대학 교직원"
      organization = "수도권 주요 대학(서울)"; title = "[서울] 2027학년도 학생처·교무처 일반행정 정규직 교직원 신입 채용"
      url = "https://example.ac.kr/recruit/mock-seoul-univ-staff-2027"; postedDate = "2026-12-11"; deadline = "2026-12-29"
      region = "서울"; snippet = "학사·학생 행사 운영 및 공문 기안(한글/엑셀), 어학성적 무관"
    },
    @{
      sourceId = "src-jinhakpro-univ"; sourceName = "대학 채용 제외 테스트 (Mock)"; category = "대학 교직원"
      organization = "수도권 대학 예시"; title = "2027학년도 학과 행정 조교 모집 안내"
      url = "https://example.ac.kr/recruit/mock-ta-excluded"; postedDate = "2026-12-10"; deadline = "2026-12-22"
      region = "서울"; snippet = "제외 키워드(조교) 자동 필터링 테스트용 샘플"
    },
    @{
      sourceId = "src-alio-public"; sourceName = "잡알리오 공기업·공공기관 (Mock)"; category = "공기업/공공기관"
      organization = "충남지역산업진흥원"; title = "[충남/세종 공기업·공공] 기업지원 일반행정·사무 전담인력 채용 (지역인재 우대)"
      url = "https://example.go.kr/recruit/mock-cn-public-admin"; postedDate = "2026-12-11"; deadline = "2026-12-31"
      region = "충남/세종"; snippet = "충청권 기업 지원 행정 및 예산 정산, 문서 기획 실무, 어학 무관"
    },
    @{
      sourceId = "src-alio-public"; sourceName = "잡알리오 공기업·공공기관 (Mock)"; category = "공기업/공공기관"
      organization = "수도권 도시시설관리공단"; title = "[서울/경기 공기업] 2027년 상반기 일반행정·총무 신입직원 공개채용 (NCS)"
      url = "https://example.go.kr/recruit/mock-metro-public-corp-2027"; postedDate = "2026-12-11"; deadline = "2027-01-04"
      region = "서울/경기"; snippet = "공기업 일반행정·예산 결산·대민 민원 응대, 컴활·한글 OA 우대, 어학 제한 없음"
    },
    @{
      sourceId = "src-saramin-ga"; sourceName = "사람인 사기업 (Mock)"; category = "사기업"
      organization = "충청테크솔루션(주)"; title = "[천안/아산 중견 사기업] 경영지원·총무팀 신입 정규직 채용 (어학 무관)"
      url = "https://example.co.kr/recruit/mock-chungcheong-ga-2027"; postedDate = "2026-12-11"; deadline = "2026-12-23"
      region = "천안/아산"; snippet = "중견기업 경영지원 및 총무 사무 업무, 컴퓨터활용능력 우대"
    },
    @{
      sourceId = "src-saramin-sales"; sourceName = "사람인 사기업 (Mock)"; category = "사기업"
      organization = "아산바이오헬스(주)"; title = "[아산 중견 사기업] 국내 영업관리 및 마케팅 기획 신입 채용"
      url = "https://example.co.kr/recruit/mock-asan-sales-mkt-2027"; postedDate = "2026-12-10"; deadline = "2027-01-05"
      region = "아산"; snippet = "거래처 영업관리 및 브랜드 마케팅 기획, 토스(TOEIC Speaking) 우대"
    },
    @{
      sourceId = "src-wanted-mkt"; sourceName = "원티드 수도권 사기업 (Mock)"; category = "사기업"
      organization = "넥스트리테일커머스(주)"; title = "[서울/판교 사기업] 브랜드 마케팅 기획 및 데이터 분석 신입 채용"
      url = "https://example.co.kr/recruit/mock-seoul-brand-mkt-2027"; postedDate = "2026-12-11"; deadline = "2026-12-28"
      region = "서울/판교"; snippet = "시장분석·프로모션 캠페인 기획 및 엑셀/데이터 분석(ADsP 우대), 어학 무관"
    },
    @{
      sourceId = "src-wanted-sales"; sourceName = "원티드 수도권 사기업 (Mock)"; category = "사기업"
      organization = "경인로지스틱스(주)"; title = "[인천/경기 사기업] 고객사 영업관리 및 현장 운영지원 신입 사원 모집"
      url = "https://example.co.kr/recruit/mock-incheon-sales-ops-2027"; postedDate = "2026-12-10"; deadline = "2027-01-02"
      region = "인천/경기"; snippet = "거래처 고객 응대·CS 관리·현장 운영 협업 및 엑셀 실적 관리, TOEIC 등 영어성적 우대"
    },
    @{
      sourceId = "src-saramin-sales"; sourceName = "사기업 제외 테스트 (Mock)"; category = "사기업"
      organization = "글로벌재팬무역(주)"; title = "[서울/천안] 일본어 필수 해외영업 경력직 채용 공고"
      url = "https://example.co.kr/recruit/mock-jp-excluded"; postedDate = "2026-12-09"; deadline = "2026-12-30"
      region = "서울/천안"; snippet = "제외 키워드(일본어 필수, 경력직) 자동 필터링 테스트용 샘플"
    }
  )
}

function Parse-SaraminHtml([string]$Html, $Src) {
  $List = New-Object System.Collections.ArrayList
  $Today = (Get-Date).ToString("yyyy-MM-dd")
  $Chunks = [regex]::Matches($Html, '<div class="item_recruit"[\s\S]*?(?=<div class="item_recruit"|<div class="pagination"|</section>)')
  foreach ($ch in $Chunks) {
    $block = $ch.Value
    $titBlock = [regex]::Match($block, '<h2 class="job_tit">([\s\S]*?)</h2>').Groups[1].Value
    if (-not $titBlock) { continue }
    $titleAttr = [regex]::Match($titBlock, 'title="([^"]+)"').Groups[1].Value
    $title = if ($titleAttr) { [System.Net.WebUtility]::HtmlDecode($titleAttr).Trim() } else { Clean-HtmlText $titBlock }
    $title = ($title -replace '^[/\|\·\-\s]+', '').Trim()
    $hrefRaw = [regex]::Match($titBlock, 'href="([^"]+)"').Groups[1].Value
    $recIdx = [regex]::Match($hrefRaw, 'rec_idx=(\d+)').Groups[1].Value
    $url = if ($recIdx) { "https://www.saramin.co.kr/zf_user/jobs/relay/view?rec_idx=$recIdx" } elseif ($hrefRaw) { (New-Object System.Uri([System.Uri]"https://www.saramin.co.kr", ([System.Net.WebUtility]::HtmlDecode($hrefRaw)))).AbsoluteUri } else { "" }
    if (-not $title -or -not $url) { continue }

    $corpHtml = [regex]::Match($block, 'class="corp_name"[\s\S]*?<a[^>]*>([\s\S]*?)</a>').Groups[1].Value
    $org = Clean-HtmlText $corpHtml
    if (-not $org) { $org = $Src.organization }

    $condMatches = [regex]::Matches(([regex]::Match($block, 'class="job_condition"([\s\S]*?)</div>').Groups[1].Value), '<span[^>]*>([\s\S]*?)</span>')
    $conds = @($condMatches | ForEach-Object { Clean-HtmlText $_.Groups[1].Value } | Where-Object { $_ })
    $region = if ($conds.Count -gt 0) { $conds[0] } else { "" }
    $sector = (Clean-HtmlText ([regex]::Match($block, 'class="job_sector"([\s\S]*?)</div>').Groups[1].Value))
    $sector = ($sector -replace '(등록일|수정일)\s*\d{2}/\d{2}/\d{2}\.?', '' -replace '^>\s*', '').Trim()
    $dateRaw = Clean-HtmlText ([regex]::Match($block, 'class="date"[^>]*>([\s\S]*?)</span>').Groups[1].Value)

    $snipParts = @($conds + @($sector) | Where-Object { $_ })
    $snip = ($snipParts -join ' · ') -replace '\s*·\s*>\s*', ' · ' -replace '\s+', ' '
    $snip = $snip.Trim()
    if ($snip.Length -gt 200) { $snip = $snip.Substring(0, 200) }

    [void]$List.Add(@{
      sourceId = $Src.id; sourceName = $Src.name; category = $Src.category; sourceType = "saramin"
      organization = $org; title = $title; url = $url
      postedDate = $Today; deadline = (Extract-IsoDate $dateRaw)
      region = $region; snippet = $snip
    })
  }
  return $List
}

function Parse-AlioHtml([string]$Html, $Src) {
  $List = New-Object System.Collections.ArrayList
  $Rows = [regex]::Matches($Html, '<tr[^>]*>[\s\S]*?</tr>')
  foreach ($r in $Rows) {
    $rowHtml = $r.Value
    if ($rowHtml -notmatch 'recruitview\.do') { continue }
    $href = [regex]::Match($rowHtml, 'href="([^"]*recruitview\.do[^"]*)"').Groups[1].Value
    if (-not $href) { continue }
    $url = (New-Object System.Uri([System.Uri]"https://job.alio.go.kr/", ([System.Net.WebUtility]::HtmlDecode($href)))).AbsoluteUri
    $tds = @([regex]::Matches($rowHtml, '<td[^>]*>([\s\S]*?)</td>') | ForEach-Object { Clean-HtmlText $_.Groups[1].Value })
    if ($tds.Count -lt 8) { continue }
    $title = $tds[2]
    $org = if ($tds[3]) { $tds[3] } else { $Src.organization }
    $region = $tds[4]
    $empType = $tds[5]
    $postedRaw = $tds[6]
    $deadlineRaw = $tds[7]
    if (-not $title) { continue }
    [void]$List.Add(@{
      sourceId = $Src.id; sourceName = $Src.name; category = "공기업/공공기관"; sourceType = "alio"
      organization = $org; title = $title; url = $url
      postedDate = (Extract-IsoDate $postedRaw); deadline = (Extract-IsoDate $deadlineRaw)
      region = $region; employmentTypeRaw = $empType; snippet = "$org · $region · $empType · 마감 $deadlineRaw"
    })
  }
  return $List
}

function Parse-WantedJson([string]$JsonText, $Src) {
  $List = New-Object System.Collections.ArrayList
  $Today = (Get-Date).ToString("yyyy-MM-dd")
  $Obj = $JsonText | ConvertFrom-Json
  foreach ($row in @($Obj.data)) {
    if (-not $row.id -or -not $row.position) { continue }
    $locParts = @($row.address.location, $row.address.district) | Where-Object { $_ }
    $loc = if ($locParts.Count -gt 0) { $locParts -join ' ' } else { "서울/수도권" }
    $org = if ($row.company.name) { [string]$row.company.name } else { "원티드 등록기업" }
    $annFrom = if ($null -ne $row.annual_from) { [int]$row.annual_from } else { 0 }
    $annTo = if ($null -ne $row.annual_to) { [int]$row.annual_to } else { 1 }
    [void]$List.Add(@{
      sourceId = $Src.id; sourceName = $Src.name; category = "사기업"; sourceType = "wanted"
      organization = $org; title = ([string]$row.position).Trim()
      url = "https://www.wanted.co.kr/wd/$($row.id)"
      postedDate = $Today; deadline = (Extract-IsoDate ([string]$row.due_time))
      region = $loc; annualFrom = $annFrom; annualTo = $annTo
      snippet = "$org · $loc · 신입(${annFrom}~${annTo}년) ($($Src.name))"
    })
  }
  return $List
}

function Parse-JinhakproHtml([string]$Html, $Src) {
  $List = New-Object System.Collections.ArrayList
  $Today = (Get-Date).ToString("yyyy-MM-dd")
  $Matches = [regex]::Matches($Html, '<a[^>]+href="([^"]*/recruit/\d+[^"]*)"[^>]*>([\s\S]*?)</a>', 'IgnoreCase')
  foreach ($m in $Matches) {
    $href = $m.Groups[1].Value.Trim()
    $txt = Clean-HtmlText $m.Groups[2].Value
    if ($txt.Length -lt 8) { continue }
    $url = (New-Object System.Uri([System.Uri]"https://www.jinhakpro.com/", $href)).AbsoluteUri
    $uMatch = [regex]::Match($txt, '([가-힣A-Za-z]+대학교?)')
    $org = if ($uMatch.Success) { $uMatch.Groups[1].Value } else { "대학 채용(진학프로)" }
    $title = if ($txt.Length -gt 110) { $txt.Substring(0, 110) } else { $txt }
    $snip = if ($txt.Length -gt 220) { $txt.Substring(0, 220) } else { $txt }
    [void]$List.Add(@{
      sourceId = $Src.id; sourceName = $Src.name; category = "대학 교직원"; sourceType = "jinhakpro"
      organization = $org; title = $title; url = $url
      postedDate = $Today; deadline = (Extract-IsoDate $txt)
      region = ""; snippet = $snip
    })
  }
  return $List
}

function Parse-UnivBoardHtml([string]$Html, $Src) {
  $List = New-Object System.Collections.ArrayList
  $Today = (Get-Date).ToString("yyyy-MM-dd")
  $LinkPattern = if ($Src.selectors -and $Src.selectors.linkPattern) { [string]$Src.selectors.linkPattern } else { "artclView.do" }
  $BaseUri = New-Object System.Uri([string]$Src.url)
  $DefaultRegion = switch ([string]$Src.organization) {
    "상명대학교" { "서울/천안" }
    "국립공주대학교" { "천안/충남" }
    "백석대학교" { "천안" }
    default { "충청권" }
  }
  $Matches = [regex]::Matches($Html, '<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)</a>', 'IgnoreCase')
  foreach ($m in $Matches) {
    $hrefRaw = [System.Net.WebUtility]::HtmlDecode($m.Groups[1].Value.Trim())
    if (-not $hrefRaw -or $hrefRaw -match 'mode=download' -or -not $hrefRaw.Contains($LinkPattern)) { continue }
    $title = (Clean-HtmlText $m.Groups[2].Value) -replace '\s*새글\s*$', ''
    $title = $title.Trim()
    if ($title.Length -lt 6) { continue }
    $absUrl = (New-Object System.Uri($BaseUri, $hrefRaw)).AbsoluteUri
    $reg = if ($title -match '서울') { "서울" } elseif ($title -match '천안') { "천안" } else { $DefaultRegion }
    [void]$List.Add(@{
      sourceId = $Src.id; sourceName = $Src.name; category = "대학 교직원"; sourceType = "univ_board"
      organization = if ($Src.organization) { [string]$Src.organization } else { [string]$Src.name }
      title = $title; url = $absUrl; postedDate = $Today; deadline = (Extract-IsoDate $title)
      region = $reg; snippet = "$($Src.organization) 공식 채용 게시판 · $title"
    })
  }
  return $List
}

function Classify-CompanyType($Item, $Src) {
  $Org = ([string]$Item.organization).Trim()
  $Title = ([string]$Item.title).Trim()
  $Snip = ([string]$Item.snippet).Trim()
  $Text = "$Org $Title $Snip".ToLowerInvariant()
  $OrgLower = $Org.ToLowerInvariant()
  $DefaultType = if ($Src -and $Src.defaultCompanyType) { [string]$Src.defaultCompanyType } else { "" }

  # 1) 비영리·협회·의료 (병원·의료기관·협회·상공회의소·사단/재단법인·사회복지기관·민간연구소)
  $NonprofitMedRegex = '대학교병원|대학병원|의료원|병원$|치과병원|한방병원|요양원|복지관|사회복지|협회$|협회\s|연합회|상공회의소|사단법인|재단법인|협동조합|비영리|노동조합|봉사단체|어린이재단|월드비전|굿네이버스|세이브더칠드런|적십자|적십자사'
  if ($DefaultType -eq "비영리·협회·의료" -or ($OrgLower -match $NonprofitMedRegex -and $OrgLower -notmatch '한국.+연구원|국립.+연구원|테크노파크')) {
    return "비영리·협회·의료"
  }

  # 2) 대학교·교육 (대학 공식 게시판·진학프로·산학협력단·학교·교육기관)
  if ($DefaultType -eq "대학교·교육" -or $DefaultType -eq "대학교" -or $Item.sourceType -eq "univ_board" -or $Item.sourceType -eq "jinhakpro" -or ($OrgLower -match '대학교|대학$|산학협력단|고등학교|중학교|초등학교|유치원|교육재단|평생교육원') -or ($Title -match '교직원|교학팀|대학\s*행정')) {
    return "대학교·교육"
  }

  # 3) 공기업 (시장형·준시장형 공기업, 발전사, 지방공사)
  $PublicCorpRegex = '한국전력공사|한국철도공사|코레일|한국수자원공사|한국도로공사|한국토지주택공사|한국가스공사|인천국제공항공사|한국공항공사|한국지역난방공사|한국석유공사|한국석탄공사|한국마사회|강원랜드|한국조폐공사|한국방송광고진흥공사|한국수력원자력|남동발전|남부발전|동서발전|서부발전|중부발전|주택도시보증공사|한국부동산원|에스알|인천항만공사|부산항만공사|여수광양항만공사|울산항만공사|서울교통공사|인천교통공사|대전교통공사|경기주택도시공사|서울주택도시공사|충남개발공사|대전도시공사|충북개발공사|세종도시교통공사|도시공사|개발공사|교통공사|시설공사|관광공사|환경공사|공사$|공기업'
  if ($DefaultType -eq "공기업" -or $OrgLower -match $PublicCorpRegex -or ($Title -match '공기업|도시공사|개발공사|교통공사')) {
    return "공기업"
  }

  # 4) 공공기관 (잡알리오, 사람인 public, 공단·출연연·진흥원·지자체·산하기관)
  $PublicInstRegex = '공단$|공단\s|연구원|진흥원|개발원|관리원|평가원|시험원|보증기금|신용보증|기술보증|산업인력|건강보험|국민연금|근로복지|고용정보|국립|시청$|도청$|교육청|구청$|군청$|공공기관|출연연|테크노파크|창조경제혁신센터|문화재단|복지재단|장학재단|신용회복위원회|금융감독원|예금보험'
  if ($Item.sourceType -eq "alio" -or $DefaultType -eq "공공기관" -or $OrgLower -match $PublicInstRegex -or ($Title -match '공공기관|산하기관|출자출연')) {
    return "공공기관"
  }

  # 5) 금융기관 (사람인 banking-organ · 은행·증권·보험·손해사정·자산운용·카드·캐피탈·저축은행)
  $FinanceRegex = '은행$|은행\(|증권|생명보험|손해보험|손해사정|화재해상|해상보험|자산운용|투자신탁|캐피탈|카드$|저축은행|신협|새마을금고|신용협동조합|금융지주|인슈어런스|신탁|여신금융|투자자문|벤처캐피탈|금융투자|생명$|라이프생명|에셋어드바이저|금융서비스'
  if ($DefaultType -eq "금융기관" -or $OrgLower -match $FinanceRegex) {
    return "금융기관"
  }

  # 6) 외국계기업 (사람인 foreign · 외국계 법인/투자, 유한회사, 글로벌 한국법인)
  $ForeignRegex = '코리아\(|코리아$|코퍼레이션|인터내셔널|인터내셔날|\(유\)|유한회사|유한책임회사|외국계|구글코리아|마이크로소프트|아마존|애플코리아|지멘스|보쉬|로레알|샤넬|루이비통|에르메스|디올|구찌|프라다|에트로|아디다스|나이키|이케아|코스트코|스타벅스|맥도날드|볼보|벤츠|비엠더블유|폭스바겐|테슬라|필립스|화이자|노바티스|로슈|사노피|존슨앤드존슨|유니레버|네슬레|오라클|캐논코리아|소니코리아|파나소닉|도요타|혼다|르노코리아|한국지엠|맨파워그룹|크릭앤리버'
  if ($DefaultType -eq "외국계기업" -or $OrgLower -match $ForeignRegex -or $Text -match '외국계') {
    return "외국계기업"
  }

  # 7) 대기업 (사람인 scale001/scale002 · 국내 주요 대기업 그룹사)
  $MajorCorpRegex = '삼성|현대자동차|현대모비스|현대건설|현대제철|현대글로비스|현대백화점|현대위아|현대트랜시스|현대엔지니어링|기아\(|^기아$|에스케이|\bsk[가-힣a-z0-9]|엘지|\blg[가-힣a-z0-9]|롯데|포스코|한화|\bgs[가-힣a-z0-9]|hd현대|신세계|이마트|케이티|\bkt[가-힣a-z0-9]|씨제이|\bcj[가-힣a-z0-9]|한진|대한항공|아시아나|카카오|네이버|라인플러스|두산|\bls[가-힣a-z0-9]|효성|디엘|\bdl이앤씨|에쓰오일|s-oil|쿠팡|넥슨|크래프톤|엔씨소프트|넷마블|셀트리온|에코프로|아모레퍼시픽|대기업|매출1000대'
  if ($DefaultType -eq "대기업" -or $OrgLower -match $MajorCorpRegex -or $Text -match '대기업|매출1000대') {
    return "대기업"
  }

  # 8) 중견기업 (사람인 scale003 · 코스피/코스닥 상장사 및 주요 중견기업)
  $MidCorpRegex = '오뚜기|농심|대상\(|풀무원|동원|삼양|매일유업|빙그레|오리온|하림|한국콜마|코스맥스|한미약품|유한양행|녹십자|종근당|대웅제약|보령|동아제약|영원무역|한샘|경동나비엔|쿠쿠|코웨이|세스코|휴온스|모토닉|흥국에프엔비|에스피씨|spc|이랜드|동국제강|세아|태광|금호|코오롱|호반|중흥|계룡건설|한솔|무림|깨끗한나라|에스원|다우기술|안랩|더존비즈온|한글과컴퓨터|솔브레인|원익|주성엔지니어링|리노공업|이오테크닉스|심텍|하나마이크론|에스에프에이|유라코퍼레이션|만도|에스엘|서연이화|동희산업|화신|한국단자|중견기업|중견|코스피|코스닥|상장사'
  if ($DefaultType -eq "중견기업" -or $OrgLower -match $MidCorpRegex -or $Text -match '중견기업|코스피|코스닥|상장사') {
    return "중견기업"
  }

  # 9) 강소기업 (강소기업 전용 소스 · 청년친화강소기업·이노비즈·메인비즈·수출유망)
  if ($DefaultType -eq "강소기업" -or $Text -match '강소기업|청년친화|이노비즈|innobiz|메인비즈|mainbiz|글로벌강소|수출유망|월드클래스') {
    return "강소기업"
  }

  # 10) 스타트업/벤처 (사람인 scale005 · 원티드 · 벤처/IT 스타트업)
  if ($DefaultType -eq "스타트업/벤처" -or $Item.sourceType -eq "wanted" -or $Text -match '스타트업|벤처기업|벤처확인|시리즈\s*[a-c]|saas|플랫폼') {
    return "스타트업/벤처"
  }

  # 11) 중소기업 (사람인 scale004/scale006 일반 중소기업 및 개인사업자)
  return "중소기업"
}

function Classify-EmploymentType($Item) {
  $RawEmp = ([string]$Item.employmentTypeRaw).Trim()
  $Title = ([string]$Item.title).Trim()
  $Snip = ([string]$Item.snippet).Trim()
  $Text = "$RawEmp $Title $Snip".ToLowerInvariant()

  # 1) 채용형 인턴 (채용형/전환형/연계형 인턴, 정규직 전환, 사람인 '정규직·인턴직', 잡알리오 '청년인턴(채용형)')
  if ($Text -match '채용형\s*인턴|전환형\s*인턴|채용연계형|채용전제형|정규직\s*전환|정규직[·,\s/]+인턴|청년인턴\s*\(?\s*채용형') {
    return "채용형 인턴"
  }

  # 2) 계약직 (계약직, 기간제, 한시계약, 무기계약, 공무직, 촉탁, 대체인력, 파견/위촉/비정규직)
  if ($Text -match '계약직|기간제|한시계약|무기계약|공무직|촉탁|대체인력|육아휴직\s*대체|임시직|파견직|위촉직|비정규직|단시간') {
    return "계약직"
  }

  # 3) 일반/체험형 인턴 (채용형 키워드 없는 체험형·일반 인턴)
  if ($Text -match '체험형\s*인턴|청년인턴\s*\(?\s*체험형|인턴십|인턴직|인턴사원|\[인턴\]|\(인턴\)|\b인턴\b|인턴\s*모집|인턴\s*채용') {
    return "인턴"
  }

  # 4) 정규직
  if ($Text -match '정규직|정규\s*직원|정규\s*채용|일반정규직') {
    return "정규직"
  }

  return "확인필요"
}

function Test-IsExperiencedOnly($Item) {
  $Title = ([string]$Item.title).Trim()
  $Snip = ([string]$Item.snippet).Trim()
  $TitleLower = $Title.ToLowerInvariant()
  $SnipLower = $Snip.ToLowerInvariant()
  $AllLower = "$TitleLower $SnipLower"
  $IsIntern = ($AllLower -match '인턴|intern')

  # 1) 제목에 명백한 경력 전용 직급/연차/표현이 있으면 즉시 차단 (인턴 제외)
  if ($TitleLower -match '경력직|경력사원|경력\s*채용|경력\s*모집|경력자|경력\s*\d+\s*년|(\d+)\s*년\s*이상|(\d+)\s*년\s*이하|과장|차장|부장|팀장|실장|국장|이사급|총무이사|임원|책임급|선임급|수석급|시니어|\bsenior\b|\blead\b') {
    if (-not $IsIntern) { return $true }
  }
  if ($TitleLower -match '대리급|대리\s*~' -and -not $IsIntern) {
    return $true
  }
  # 제목에 "신입/경력" 혼재 공고 차단 (단, 인턴은 허용)
  if ($TitleLower -match '신입[·/\s,]+경력|신입\s*및\s*경력' -and -not $IsIntern) {
    return $true
  }

  # 2) 사람인: 순수 '신입', '인턴', '경력무관'만 통과 (경력 / 경력N년 / 신입·경력 차단!)
  if ($Item.sourceType -eq "saramin") {
    if ($IsIntern) { return $false }
    if ($SnipLower -match '경력\s*\d+|신입·경력|신입/경력|(^|·|\s)경력(\s*·|\s*$)') {
      return $true
    }
    if ($AllLower -notmatch '신입|신규\s*채용|공채|경력무관') {
      return $true
    }
  }

  # 3) 원티드: 연차 0~1년 순수 신입 또는 인턴만 통과 (annual_to >= 2 경력 혼재 공고 차단)
  if ($Item.sourceType -eq "wanted") {
    if ($IsIntern) { return $false }
    if ($null -ne $Item.annualFrom -and [int]$Item.annualFrom -gt 0) { return $true }
    if ($null -ne $Item.annualTo -and [int]$Item.annualTo -gt 1) { return $true }
  }

  # 4) 대학 공식 게시판 · 진학프로 · 잡알리오: 제목/스니펫에 경력 조건이 있으면 차단
  if ($Item.sourceType -in @("univ_board", "jinhakpro", "alio")) {
    if ($AllLower -match '경력직|경력\s*채용|경력\s*\d+\s*년|경력사원|경력자|책임급|선임급|수석급' -and -not $IsIntern) {
      return $true
    }
  }

  return $false
}

function Classify-CareerLevel($Item, $EmpType) {
  $Text = "$($Item.title) $($Item.snippet)".ToLowerInvariant()
  if ($EmpType -eq "채용형 인턴" -or $EmpType -eq "인턴" -or $Text -match '인턴|intern') { return "인턴" }
  if ($Text -match '경력무관' -and $Text -notmatch '신입|신규\s*채용|공채') { return "경력무관" }
  return "신입"
}

function Invoke-CollectJobs([bool]$IsMock) {
  $Config = Get-Content -Raw -Encoding UTF8 $ConfigPath | ConvertFrom-Json
  $Sources = @($Config.sources)
  $Filters = $Config.filters

  $Logs = New-Object System.Collections.ArrayList
  $RawCollected = New-Object System.Collections.ArrayList
  $Succeeded = 0
  $Failed = 0

  if ($IsMock) {
    $MockItems = Get-MockRawItems
    foreach ($it in $MockItems) { [void]$RawCollected.Add($it) }
    $Succeeded = @($Sources | Where-Object { $_.enabled -ne $false }).Count
    [void]$Logs.Add(@{
      sourceId = "mock"
      sourceName = "오프라인 샘플 모드 (--mock)"
      status = "ok"
      fetched = $MockItems.Count
      message = "샘플 공고 $($MockItems.Count)건 로드 완료 (제외 키워드 필터링 테스트 포함)"
    })
  } else {
    $ActiveSources = @($Sources | Where-Object { $_.enabled -ne $false })
    foreach ($src in $ActiveSources) {
      $u = [string]$src.url
      if ([string]::IsNullOrWhiteSpace($u) -or $u -match 'example\.ac\.kr|example\.go\.kr|example\.co\.kr|example\.com|placeholder') {
        $Failed++
        [void]$Logs.Add(@{
          sourceId = $src.id; sourceName = $src.name; status = "skipped"; fetched = 0
          message = "플레이스홀더 URL입니다. [소스 관리]에서 실제 채용 게시판 URL로 교체해 주세요."
        })
        continue
      }

      try {
        $CountBefore = $RawCollected.Count

        if ($src.type -eq "alio") {
          $MaxPages = if ($src.pages) { [Math]::Min(5, [Math]::Max(1, [int]$src.pages)) } else { 3 }
          for ($pg = 1; $pg -le $MaxPages; $pg++) {
            $pgUrl = if ($pg -eq 1) { $u } elseif ($u.Contains("?")) { "${u}&pageNo=${pg}" } else { "${u}?pageNo=${pg}" }
            $pgResp = Invoke-WebRequest -Uri $pgUrl -TimeoutSec 10 -UseBasicParsing -Headers $HttpHeaders
            foreach ($it in (Parse-AlioHtml ([string]$pgResp.Content) $src)) { [void]$RawCollected.Add($it) }
          }
        } else {
          $Resp = Invoke-WebRequest -Uri $u -TimeoutSec 10 -UseBasicParsing -Headers $HttpHeaders
          $Body = [string]$Resp.Content

          if ($src.type -eq "saramin") {
            foreach ($it in (Parse-SaraminHtml $Body $src)) { [void]$RawCollected.Add($it) }
          } elseif ($src.type -eq "univ_board") {
            foreach ($it in (Parse-UnivBoardHtml $Body $src)) { [void]$RawCollected.Add($it) }
          } elseif ($src.type -eq "wanted") {
            foreach ($it in (Parse-WantedJson $Body $src)) { [void]$RawCollected.Add($it) }
          } elseif ($src.type -eq "jinhakpro") {
            foreach ($it in (Parse-JinhakproHtml $Body $src)) { [void]$RawCollected.Add($it) }
          } elseif ($src.type -eq "rss") {
            [xml]$Xml = $Body
            $Nodes = $Xml.SelectNodes("//item")
            if (-not $Nodes -or $Nodes.Count -eq 0) { $Nodes = $Xml.SelectNodes("//entry") }
            foreach ($n in $Nodes) {
              $t = ([string]$n.title).Trim()
              $l = ([string]$n.link).Trim()
              if (-not $l -and $n.link -and $n.link.href) { $l = [string]$n.link.href }
              if ($t -and $l) {
                $desc = Clean-HtmlText ([string]$n.description)
                [void]$RawCollected.Add(@{
                  sourceId = $src.id; sourceName = $src.name; category = $src.category; sourceType = "rss"
                  organization = if ($src.organization) { $src.organization } else { $src.name }
                  title = $t; url = $l; postedDate = (Extract-IsoDate ([string]$n.pubDate))
                  deadline = (Extract-IsoDate $desc); region = ""; snippet = $desc.Substring(0, [Math]::Min(200, $desc.Length))
                })
              }
            }
          } else {
            $Matches = [regex]::Matches($Body, '<a[^>]+href=["'']([^"'']+)["''][^>]*>([\s\S]*?)</a>', 'IgnoreCase')
            $BaseUri = New-Object System.Uri($u)
            foreach ($m in $Matches) {
              $href = $m.Groups[1].Value.Trim()
              $title = Clean-HtmlText $m.Groups[2].Value
              if ($title.Length -lt 6 -or $href -match '^javascript:|^#') { continue }
              $absUrl = (New-Object System.Uri($BaseUri, $href)).AbsoluteUri
              [void]$RawCollected.Add(@{
                sourceId = $src.id; sourceName = $src.name; category = $src.category; sourceType = "html"
                organization = if ($src.organization) { $src.organization } else { $src.name }
                title = $title; url = $absUrl; postedDate = (Extract-IsoDate $title)
                deadline = ""; region = ""; snippet = $title
              })
            }
          }
        }

        $Added = $RawCollected.Count - $CountBefore
        $Succeeded++
        [void]$Logs.Add(@{
          sourceId = $src.id; sourceName = $src.name; status = "ok"; fetched = $Added
          message = "${Added}건 파싱 완료"
        })
      } catch {
        $Failed++
        [void]$Logs.Add(@{
          sourceId = $src.id; sourceName = $src.name; status = "error"; fetched = 0
          message = $_.Exception.Message
        })
      }
    }
  }

  $SeenUrls = New-Object 'System.Collections.Generic.HashSet[string]'
  $Accepted = New-Object System.Collections.ArrayList
  $ExcludedCount = 0
  $DedupedCount = 0
  $NowIso = (Get-Date).ToString("yyyy-MM-ddTHH:mm:ssK")

  $SourceMap = @{}
  foreach ($s in $Sources) { if ($s.id) { $SourceMap[[string]$s.id] = $s } }

  foreach ($item in $RawCollected) {
    $normUrl = ([string]$item.url).Trim()
    if (-not $normUrl) { continue }
    if (-not $SeenUrls.Add($normUrl)) { $DedupedCount++; continue }

    $hay = "$($item.title) $($item.organization) $($item.region) $($item.snippet)"
    $lower = $hay.ToLowerInvariant()

    $isExcluded = $false
    foreach ($ek in @($Filters.excludeKeywords)) {
      if ($ek -and $lower.Contains(([string]$ek).ToLowerInvariant())) { $isExcluded = $true; break }
    }
    if (-not $isExcluded -and (Test-IsExperiencedOnly $item)) { $isExcluded = $true }
    if ($isExcluded) { $ExcludedCount++; continue }

    $mRegions = @($Filters.includeRegions | Where-Object { $_ -and $lower.Contains(([string]$_).ToLowerInvariant()) })
    $mKeywords = @($Filters.includeKeywords | Where-Object { $_ -and $lower.Contains(([string]$_).ToLowerInvariant()) })
    $mLang = @($Filters.languageKeywords | Where-Object { $_ -and $lower.Contains(([string]$_).ToLowerInvariant()) })
    $explicitNoLang = ($lower -match '어학\s*(무관|제한\s*없음)|어학성적\s*무관')
    $langStatus = if ($explicitNoLang) { "어학 무관" } elseif ($mLang.Count -gt 0) { "조건 있음" } else { "확인필요" }
    $isDispatchOrTemp = [bool]($lower -match '파견직|파견계약|도급|아르바이트|\b알바\b')

    $trackLower = "$($item.title) $($item.snippet) $($item.organization)".ToLowerInvariant()

    $srcObj = if ($item.sourceId -and $SourceMap.ContainsKey([string]$item.sourceId)) { $SourceMap[[string]$item.sourceId] } else { $null }
    $companyType = Classify-CompanyType $item $srcObj
    $employmentType = Classify-EmploymentType $item
    $careerLevel = Classify-CareerLevel $item $employmentType
    $cat = if ($companyType -eq "대학교·교육") { "대학 교직원" } elseif ($companyType -eq "공기업" -or $companyType -eq "공공기관") { "공기업/공공기관" } else { "사기업" }

    $regionLabel = if ($item.region) { [string]$item.region } elseif ($mRegions.Count -gt 0) { ($mRegions[0..([Math]::Min(1, $mRegions.Count - 1))] -join '/') } else { "지역 확인필요" }
    $regCheck = "$regionLabel $trackLower"
    $hasMetro = ($regCheck -match '서울|경기|인천|수도권|판교|분당|성남|수원|용인|평택|화성|고양|안양|부천|송도')
    $hasChung = ($regCheck -match '천안|아산|충남|충북|대전|세종|충청|청주|공주')
    $regionGroup = if ($hasMetro -and -not $hasChung) { "수도권" } elseif ($hasChung -and -not $hasMetro) { "충청권" } elseif ($hasMetro -and $hasChung) { "수도권/충청권" } else { "기타/전국" }

    # 실수집 모드 필터: 수도권·충청권 외 지역(부산/경남/전남 등) 및 잡알리오 비관련 직무 자동 필터링
    if (-not $IsMock) {
      if ($regionGroup -eq "기타/전국" -and $item.region -and ($item.region -notmatch '전국|재택|무관')) {
        $ExcludedCount++
        continue
      }
      if ($item.sourceType -eq "alio" -and $mKeywords.Count -eq 0) {
        $ExcludedCount++
        continue
      }
    }

    $tracks = New-Object System.Collections.ArrayList
    if ($cat -eq "대학 교직원" -or $trackLower -match '교직원|교학|학사|대학|산학협력단') { [void]$tracks.Add("대학 교직원") }
    if ($trackLower -match '행정|경영지원|총무|사무|인사|예산|공공|공기업|진흥원|업무지원|사업지원') { [void]$tracks.Add("일반행정/경영지원") }
    if ($trackLower -match '마케팅|홍보|브랜드|콘텐츠|기획|시딩|퍼포먼스|marketer|marketing|bm') { [void]$tracks.Add("마케팅") }
    if ($trackLower -match '영업관리|영업지원|국내영업|영업|scm|고객관리|사업개발|sales') { [void]$tracks.Add("영업관리") }
    if ($tracks.Count -eq 0) { [void]$tracks.Add("일반행정/경영지원") }

    $score = ($mKeywords.Count * 2) + $mRegions.Count
    $sha = [System.Security.Cryptography.SHA256]::Create()
    $hashBytes = $sha.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($normUrl))
    $sha.Dispose()
    $idHash = ([System.BitConverter]::ToString($hashBytes) -replace '-', '').ToLowerInvariant().Substring(0, 14)

    [void]$Accepted.Add(@{
      id = "col-$idHash"
      title = $item.title
      organization = $item.organization
      url = $normUrl
      sourceId = $item.sourceId
      sourceName = $item.sourceName
      category = $cat
      companyType = $companyType
      employmentType = $employmentType
      careerLevel = $careerLevel
      region = $regionLabel
      regionGroup = $regionGroup
      postedDate = [string]$item.postedDate
      deadline = [string]$item.deadline
      languageStatus = $langStatus
      isDispatchOrTemp = $isDispatchOrTemp
      isNew = $false
      matchedLanguageKeywords = @($mLang)
      matchedRegions = @($mRegions)
      matchedKeywords = @($mKeywords)
      recommendedTracks = @($tracks)
      matchScore = $score
      snippet = [string]$item.snippet
      collectedAt = $NowIso
    })
  }

  # 직전 수집 URL 목록과 비교해 신규(isNew) 태깅
  $PrevUrls = New-Object 'System.Collections.Generic.HashSet[string]'
  $TargetMode = if ($IsMock) { "mock" } else { "live" }
  if (Test-Path -LiteralPath $CollectedPath) {
    try {
      $PrevObj = Get-Content -Raw -Encoding UTF8 $CollectedPath | ConvertFrom-Json
      if ($PrevObj.mode -eq $TargetMode -and $PrevObj.jobs) {
        foreach ($pj in @($PrevObj.jobs)) {
          if ($pj.url) { [void]$PrevUrls.Add([string]$pj.url) }
        }
      }
    } catch {}
  }
  foreach ($acc in $Accepted) {
    $acc.isNew = ($PrevUrls.Count -gt 0 -and -not $PrevUrls.Contains([string]$acc.url))
  }

  $SortedJobs = @($Accepted | Sort-Object @{Expression={[int]$_.isNew}; Descending=$true}, @{Expression={$_.matchScore}; Descending=$true}, @{Expression={$_.postedDate}; Descending=$true})

  $ByCompanyType = @{
    "대기업" = 0; "중견기업" = 0; "공기업" = 0; "공공기관" = 0;
    "외국계기업" = 0; "금융기관" = 0; "강소기업" = 0; "스타트업/벤처" = 0;
    "중소기업" = 0; "대학교·교육" = 0; "비영리·협회·의료" = 0
  }
  $ByEmploymentType = @{ "정규직" = 0; "채용형 인턴" = 0; "계약직" = 0; "인턴" = 0; "확인필요" = 0 }
  foreach ($sj in $SortedJobs) {
    $ct = [string]$sj.companyType
    if ($ByCompanyType.ContainsKey($ct)) { $ByCompanyType[$ct]++ }
    $et = [string]$sj.employmentType
    if ($ByEmploymentType.ContainsKey($et)) { $ByEmploymentType[$et]++ }
  }

  $Payload = @{
    schemaVersion = "1.2.0"
    mode = if ($IsMock) { "mock" } else { "live" }
    collectedAt = $NowIso
    stats = @{
      totalSources = @($Sources | Where-Object { $_.enabled -ne $false }).Count
      succeededSources = $Succeeded
      failedSources = $Failed
      rawItems = $RawCollected.Count
      excludedItems = $ExcludedCount
      dedupedItems = $DedupedCount
      savedItems = $SortedJobs.Count
      byCompanyType = $ByCompanyType
      byEmploymentType = $ByEmploymentType
    }
    logs = @($Logs)
    jobs = @($SortedJobs)
  }

  $OutJson = ($Payload | ConvertTo-Json -Depth 12)
  [System.IO.File]::WriteAllText($CollectedPath, $OutJson, (New-Object System.Text.UTF8Encoding($false)))
  return $Payload
}

function Invoke-ParseUrlMeta([string]$TargetUrl) {
  try {
    $Uri = New-Object System.Uri($TargetUrl)
  } catch {
    return @{ ok = $false; url = $TargetUrl; title = ""; organization = ""; warning = "올바른 URL 형식이 아닙니다." }
  }

  try {
    $Resp = Invoke-WebRequest -Uri $Uri.AbsoluteUri -TimeoutSec 7 -UseBasicParsing -Headers $HttpHeaders
    $Html = [string]$Resp.Content
    $OgTitle = [regex]::Match($Html, '<meta[^>]+property=["'']og:title["''][^>]+content=["'']([^"'']+)["'']', 'IgnoreCase').Groups[1].Value
    $DocTitle = [regex]::Match($Html, '<title[^>]*>([\s\S]*?)</title>', 'IgnoreCase').Groups[1].Value
    $OgSite = [regex]::Match($Html, '<meta[^>]+property=["'']og:site_name["''][^>]+content=["'']([^"'']+)["'']', 'IgnoreCase').Groups[1].Value
    $Title = Clean-HtmlText ($(if ($OgTitle) { $OgTitle } else { $DocTitle }))
    $Org = Clean-HtmlText ($(if ($OgSite) { $OgSite } else { $Uri.Host -replace '^www\.', '' }))
    return @{ ok = $true; url = $Uri.AbsoluteUri; title = $Title; organization = $Org }
  } catch {
    return @{
      ok = $false; url = $Uri.AbsoluteUri; title = ""
      organization = ($Uri.Host -replace '^www\.', '')
      warning = "자동 파싱이 제한된 사이트입니다($($_.Exception.Message)). 제목과 기관명을 직접 입력해 등록하세요."
    }
  }
}

$Listener = New-Object System.Net.HttpListener
$Listener.Prefixes.Add($Prefix)
$Listener.Start()

Write-Host "CareerHub 2027 로컬 API 서버 실행 중 (PowerShell): $Prefix" -ForegroundColor Green
Write-Host "종료하려면 Ctrl+C 를 누르세요." -ForegroundColor DarkGray

try {
  while ($Listener.IsListening) {
    $Context = $Listener.GetContext()
    $Request = $Context.Request
    $Response = $Context.Response

    try {
      $PathName = $Request.Url.AbsolutePath
      $Method = $Request.HttpMethod

      if ($PathName -eq "/api/collected-jobs" -and $Method -eq "GET") {
        if (Test-Path -LiteralPath $CollectedPath) {
          $Bytes = [System.IO.File]::ReadAllBytes($CollectedPath)
          $Response.StatusCode = 200
          $Response.ContentType = "application/json; charset=utf-8"
          $Response.Headers.Add("Cache-Control", "no-store")
          $Response.ContentLength64 = $Bytes.Length
          $Response.OutputStream.Write($Bytes, 0, $Bytes.Length)
        } else {
          Send-JsonResponse $Response 200 @{ schemaVersion = "1.0.0"; mode = "initial"; collectedAt = $null; stats = @{ savedItems = 0 }; logs = @(); jobs = @() }
        }
        continue
      }

      if ($PathName -eq "/api/collect" -and $Method -eq "POST") {
        $Body = Read-RequestJson $Request
        $IsMock = [bool]$Body.mock
        $Result = Invoke-CollectJobs $IsMock
        Send-JsonResponse $Response 200 $Result
        continue
      }

      if ($PathName -eq "/api/collector-config" -and $Method -eq "GET") {
        $Bytes = [System.IO.File]::ReadAllBytes($ConfigPath)
        $Response.StatusCode = 200
        $Response.ContentType = "application/json; charset=utf-8"
        $Response.Headers.Add("Cache-Control", "no-store")
        $Response.ContentLength64 = $Bytes.Length
        $Response.OutputStream.Write($Bytes, 0, $Bytes.Length)
        continue
      }

      if ($PathName -eq "/api/collector-config" -and ($Method -eq "PUT" -or $Method -eq "POST")) {
        $Reader = New-Object System.IO.StreamReader($Request.InputStream, [System.Text.Encoding]::UTF8)
        $RawJson = $Reader.ReadToEnd()
        $Reader.Close()
        $Parsed = $RawJson | ConvertFrom-Json
        if (-not $Parsed -or -not $Parsed.filters) {
          Send-JsonResponse $Response 400 @{ error = "유효하지 않은 collector_config 구조입니다." }
          continue
        }
        [System.IO.File]::WriteAllText($ConfigPath, $RawJson, (New-Object System.Text.UTF8Encoding($false)))
        Send-JsonResponse $Response 200 @{ ok = $true }
        continue
      }

      if ($PathName -eq "/api/parse-url" -and $Method -eq "POST") {
        $Body = Read-RequestJson $Request
        $Meta = Invoke-ParseUrlMeta ([string]$Body.url)
        Send-JsonResponse $Response 200 $Meta
        continue
      }

      if ($PathName -eq "/api/auto-backup" -and $Method -eq "GET") {
        if (Test-Path -LiteralPath $AutoBackupPath) {
          $RawBackup = [System.IO.File]::ReadAllText($AutoBackupPath, [System.Text.Encoding]::UTF8).Trim()
          if ($RawBackup.StartsWith("{")) {
            $WrapperJson = "{`"exists`":true,`"state`":$RawBackup}"
            $Bytes = [System.Text.Encoding]::UTF8.GetBytes($WrapperJson)
            $Response.StatusCode = 200
            $Response.ContentType = "application/json; charset=utf-8"
            $Response.Headers.Add("Cache-Control", "no-store")
            $Response.ContentLength64 = $Bytes.Length
            $Response.OutputStream.Write($Bytes, 0, $Bytes.Length)
          } else {
            Send-JsonResponse $Response 200 @{ exists = $false; state = $null }
          }
        } else {
          Send-JsonResponse $Response 200 @{ exists = $false; state = $null }
        }
        continue
      }

      if ($PathName -eq "/api/auto-backup" -and ($Method -eq "POST" -or $Method -eq "PUT")) {
        $Reader = New-Object System.IO.StreamReader($Request.InputStream, [System.Text.Encoding]::UTF8)
        $RawState = $Reader.ReadToEnd()
        $Reader.Close()
        $ParsedState = $RawState | ConvertFrom-Json
        if (-not $ParsedState -or -not $ParsedState.schemaVersion -or -not $ParsedState.profile) {
          Send-JsonResponse $Response 400 @{ ok = $false; error = "유효하지 않은 백업 상태 구조입니다." }
          continue
        }
        [System.IO.File]::WriteAllText($AutoBackupPath, $RawState, (New-Object System.Text.UTF8Encoding($false)))
        Send-JsonResponse $Response 200 @{ ok = $true; savedAt = (Get-Date).ToString("yyyy-MM-ddTHH:mm:ssK") }
        continue
      }

      # 정적 파일 서빙
      $RelPath = [System.Uri]::UnescapeDataString($PathName.TrimStart('/'))
      if ([string]::IsNullOrWhiteSpace($RelPath)) { $RelPath = "index.html" }

      $CandidatePath = Join-Path $Root ($RelPath -replace '/', '\')
      $FullPath = [System.IO.Path]::GetFullPath($CandidatePath)

      if (-not $FullPath.StartsWith($Root, [System.StringComparison]::OrdinalIgnoreCase)) {
        $Response.StatusCode = 403
        continue
      }

      if (Test-Path -LiteralPath $FullPath -PathType Leaf) {
        $Ext = [System.IO.Path]::GetExtension($FullPath).ToLowerInvariant()
        $ContentType = if ($MimeTypes.ContainsKey($Ext)) { $MimeTypes[$Ext] } else { "application/octet-stream" }
        $Bytes = [System.IO.File]::ReadAllBytes($FullPath)

        $Response.StatusCode = 200
        $Response.ContentType = $ContentType
        $Response.Headers.Add("Cache-Control", "no-store")
        $Response.ContentLength64 = $Bytes.Length
        $Response.OutputStream.Write($Bytes, 0, $Bytes.Length)
      } else {
        $Response.StatusCode = 404
        $Msg = [System.Text.Encoding]::UTF8.GetBytes("404 Not Found")
        $Response.ContentType = "text/plain; charset=utf-8"
        $Response.ContentLength64 = $Msg.Length
        $Response.OutputStream.Write($Msg, 0, $Msg.Length)
      }
    } catch {
      Send-JsonResponse $Response 500 @{ error = $_.Exception.Message }
    } finally {
      $Response.OutputStream.Close()
    }
  }
} finally {
  $Listener.Stop()
  $Listener.Close()
}
