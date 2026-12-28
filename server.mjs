/**
 * CareerHub 2027 - Milestone 5
 * 경량 로컬 Node.js 실행 서버 (정적 파일 서빙 + /api/* 공고 수집·설정·URL 파싱)
 */

import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectJobs } from './scripts/collect_jobs.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = __dirname;
const PORT = Number(process.env.PORT || 5500);

const CONFIG_PATH = path.join(ROOT_DIR, 'data', 'collector_config.json');
const COLLECTED_PATH = path.join(ROOT_DIR, 'data', 'collected_jobs.json');
const AUTOBACKUP_PATH = path.join(ROOT_DIR, 'data', 'autosave_backup.json');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.md': 'text/markdown; charset=utf-8',
};

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload, null, 2);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

async function readJsonBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf-8').trim();
  if (!raw) return {};
  return JSON.parse(raw);
}

/** URL 빠른 등록용 경량 메타(title / og:title / og:site_name) 파싱 */
async function parseJobUrlMetadata(targetUrl) {
  let parsedUrl;
  try {
    parsedUrl = new URL(targetUrl);
  } catch {
    return {
      ok: false,
      url: targetUrl,
      title: '',
      organization: '',
      warning: '올바른 URL 형식이 아닙니다. (예: https://...)',
    };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(parsedUrl.toString(), {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const html = await res.text();
    const ogTitle =
      html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i)?.[1] ||
      '';
    const docTitle = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '';
    const ogSite =
      html.match(/<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
      '';

    const clean = (s) =>
      String(s || '')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/\s+/g, ' ')
        .trim();

    return {
      ok: true,
      url: parsedUrl.toString(),
      title: clean(ogTitle || docTitle),
      organization: clean(ogSite || parsedUrl.hostname.replace(/^www\./, '')),
    };
  } catch (err) {
    return {
      ok: false,
      url: targetUrl,
      title: '',
      organization: parsedUrl.hostname.replace(/^www\./, ''),
      warning: `자동 파싱이 제한된 사이트입니다(${err.message}). 제목과 기관명을 직접 입력해 등록하세요.`,
    };
  } finally {
    clearTimeout(timer);
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const reqUrl = new URL(req.url || '/', `http://localhost:${PORT}`);
    const pathname = reqUrl.pathname;

    // 1) API: 수집된 공고 조회
    if (pathname === '/api/collected-jobs' && req.method === 'GET') {
      try {
        const raw = await fs.readFile(COLLECTED_PATH, 'utf-8');
        sendJson(res, 200, JSON.parse(raw));
      } catch {
        sendJson(res, 200, {
          schemaVersion: '1.0.0',
          mode: 'initial',
          collectedAt: null,
          stats: { totalSources: 0, succeededSources: 0, failedSources: 0, rawItems: 0, excludedItems: 0, dedupedItems: 0, savedItems: 0 },
          logs: [],
          jobs: [],
        });
      }
      return;
    }

    // 2) API: 공고 수집 실행
    if (pathname === '/api/collect' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const result = await collectJobs({ mock: Boolean(body.mock) });
      sendJson(res, 200, result);
      return;
    }

    // 3) API: 수집 설정 조회 / 저장
    if (pathname === '/api/collector-config' && req.method === 'GET') {
      const raw = await fs.readFile(CONFIG_PATH, 'utf-8');
      sendJson(res, 200, JSON.parse(raw));
      return;
    }

    if (pathname === '/api/collector-config' && (req.method === 'PUT' || req.method === 'POST')) {
      const body = await readJsonBody(req);
      if (!body || !Array.isArray(body.sources) || !body.filters) {
        sendJson(res, 400, { error: '유효하지 않은 collector_config 구조입니다.' });
        return;
      }
      await fs.writeFile(CONFIG_PATH, JSON.stringify(body, null, 2), 'utf-8');
      sendJson(res, 200, { ok: true, config: body });
      return;
    }

    // 4) API: URL 빠른 등록 메타데이터 파싱
    if (pathname === '/api/parse-url' && req.method === 'POST') {
      const body = await readJsonBody(req);
      if (!body.url) {
        sendJson(res, 400, { ok: false, warning: 'URL을 입력해 주세요.' });
        return;
      }
      const meta = await parseJobUrlMetadata(String(body.url).trim());
      sendJson(res, 200, meta);
      return;
    }

    // 4-b) API: 사용자 상태 로컬 자동 백업 저장 / 조회 (data/autosave_backup.json)
    if (pathname === '/api/auto-backup' && req.method === 'GET') {
      try {
        const raw = await fs.readFile(AUTOBACKUP_PATH, 'utf-8');
        sendJson(res, 200, { exists: true, state: JSON.parse(raw) });
      } catch {
        sendJson(res, 200, { exists: false, state: null });
      }
      return;
    }

    if (pathname === '/api/auto-backup' && (req.method === 'POST' || req.method === 'PUT')) {
      const body = await readJsonBody(req);
      if (!body || !body.schemaVersion || !body.profile) {
        sendJson(res, 400, { ok: false, error: '유효하지 않은 백업 상태 구조입니다.' });
        return;
      }
      await fs.writeFile(AUTOBACKUP_PATH, JSON.stringify(body, null, 2), 'utf-8');
      sendJson(res, 200, { ok: true, savedAt: new Date().toISOString() });
      return;
    }

    // 5) 정적 파일 서빙
    const relPath = decodeURIComponent(pathname.replace(/^\/+/, '')) || 'index.html';
    const fullPath = path.resolve(ROOT_DIR, relPath);
    if (!fullPath.startsWith(ROOT_DIR)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    try {
      const stat = await fs.stat(fullPath);
      if (!stat.isFile()) throw new Error('Not a file');
      const ext = path.extname(fullPath).toLowerCase();
      const data = await fs.readFile(fullPath);
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': 'no-store',
      });
      res.end(data);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404 Not Found');
    }
  } catch (err) {
    console.error('[CareerHub Server Error]', err);
    sendJson(res, 500, { error: err?.message || 'Internal Server Error' });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`CareerHub 2027 로컬 API 서버 실행 중 (Node.js): http://localhost:${PORT}`);
});
