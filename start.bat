@echo off
setlocal EnableExtensions
chcp 65001 >nul
title CareerHub 2027 - 로컬 대시보드 & 공고 수집 서버

set "PORT=5500"
set "URL=http://localhost:%PORT%"
set "FALLBACK_DIR=C:\Users\gram\.gemini\antigravity\scratch\careerhub-2027"

:: 1. 프로젝트 루트 자동 탐색 (프로젝트 폴더 또는 바탕화면 어디서 실행해도 동작)
if exist "%~dp0server.mjs" (
  set "APP_DIR=%~dp0"
) else if exist "%FALLBACK_DIR%\server.mjs" (
  set "APP_DIR=%FALLBACK_DIR%"
) else (
  echo [오류] CareerHub 2027 프로젝트 폴더를 찾을 수 없습니다.
  echo 예상 경로: %FALLBACK_DIR%
  pause
  exit /b 1
)

:: 2. 이미 서버가 실행 중인지 포트 확인
powershell -NoProfile -Command "$c = New-Object System.Net.Sockets.TcpClient; try { $ar = $c.BeginConnect('127.0.0.1', %PORT%, $null, $null); if ($ar.AsyncWaitHandle.WaitOne(250, $false) -and $c.Connected) { $c.EndConnect($ar); exit 0 } else { exit 1 } } catch { exit 1 } finally { $c.Dispose() }"
if %errorlevel%==0 (
  echo CareerHub 2027 서버가 이미 실행 중입니다 ^(%URL%^).
  echo 브라우저에서 대시보드를 엽니다...
  start "" "%URL%"
  timeout /t 2 /nobreak >nul
  exit /b 0
)

:: 3. 서버 시작 후 브라우저 자동 열기 (0.9초 지연)
echo ============================================================
echo   CareerHub 2027 로컬 대시보드 및 공고 수집 서버를 시작합니다.
echo   접속 주소: %URL%
echo   이 창을 닫거나 Ctrl+C 를 누르면 서버가 종료됩니다.
echo ============================================================
echo.

start "" /b powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Milliseconds 900; Start-Process '%URL%'"

:: Node.js가 설치되어 있으면 server.mjs(cheerio 지원) 실행, 없으면 PowerShell API 서버 자동 폴백
where node >nul 2>nul
if %errorlevel%==0 (
  echo [엔진] Node.js 로컬 서버 ^(server.mjs^) 실행 중...
  pushd "%APP_DIR%"
  set "PORT=%PORT%"
  node server.mjs
  popd
) else (
  echo [엔진] Node.js 미감지 - Windows 내장 PowerShell API 서버 ^(serve.ps1^)로 실행합니다.
  powershell -NoProfile -ExecutionPolicy Bypass -File "%APP_DIR%\serve.ps1" -Port %PORT%
)

echo.
echo 서버가 종료되었습니다.
pause
