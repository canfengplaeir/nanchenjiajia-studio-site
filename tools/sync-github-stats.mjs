#!/usr/bin/env node
/**
 * sync-github-stats.mjs — 同步 DEVCL 成员的 GitHub 年度贡献数与仓库 Star/语言数据
 * 零外部依赖（Node 18+），供本地运行或 GitHub Actions 每日定时更新 data/github-stats.json。
 *
 * 用法：
 *   node tools/sync-github-stats.mjs
 *   GITHUB_TOKEN=ghp_xxx node tools/sync-github-stats.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_FILE = path.join(ROOT, 'data', 'github-stats.json');

const MEMBERS = [
  {
    login: 'yunshangnanchen',
    repos: ['lightpress'],
  },
  {
    login: 'canfengplaeir',
    repos: ['astrbot_plugin_humanlike', 'netmux'],
  },
  {
    login: 'zeionl84',
    repos: [
      'astro-pure-studio',
      'wcl',
      'Aether-Minecraft-Launcher',
      'KazeNest',
    ],
  },
];

function resolveToken() {
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN.trim();
  if (process.env.GH_TOKEN) return process.env.GH_TOKEN.trim();
  const candidates = ['gh', 'C:\\Program Files\\GitHub CLI\\gh.exe'];
  for (const bin of candidates) {
    try {
      const t = execFileSync(bin, ['auth', 'token'], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
        timeout: 4000,
      }).trim();
      if (t) return t;
    } catch {}
  }
  return '';
}

const TOKEN = resolveToken();

function apiHeaders() {
  const h = {
    'User-Agent': 'DEVCL-Site-Sync/1.0 (+https://www.devcl.top)',
    Accept: 'application/vnd.github+json',
  };
  if (TOKEN) h.Authorization = `Bearer ${TOKEN}`;
  return h;
}

async function fetchJson(url, opts = {}) {
  const res = await fetch(url, opts);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${url}`);
  }
  return res.json();
}

async function fetchTotalContributions(login) {
  // 1) 有 GITHUB_TOKEN 时优先走 GraphQL，结果最精准
  if (TOKEN) {
    try {
      const query = `
        query($login: String!) {
          user(login: $login) {
            contributionsCollection {
              contributionCalendar {
                totalContributions
              }
            }
          }
        }
      `;
      const data = await fetchJson('https://api.github.com/graphql', {
        method: 'POST',
        headers: { ...apiHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, variables: { login } }),
      });
      const total =
        data?.data?.user?.contributionsCollection?.contributionCalendar
          ?.totalContributions;
      if (typeof total === 'number' && Number.isFinite(total)) return total;
    } catch (err) {
      console.warn(`[warn] GraphQL contributions failed for ${login}:`, err.message);
    }
  }

  // 2) 无 Token 时回退解析公开贡献页 HTML
  try {
    const res = await fetch(`https://github.com/users/${encodeURIComponent(login)}/contributions`, {
      headers: { 'User-Agent': 'DEVCL-Site-Sync/1.0 (+https://www.devcl.top)' },
    });
    if (res.ok) {
      const html = await res.text();
      const m = html.match(/([\d,]+)\s+contributions?\s+in\s+the\s+last\s+year/i);
      if (m) return parseInt(m[1].replace(/,/g, ''), 10);
    }
  } catch (err) {
    console.warn(`[warn] HTML contributions failed for ${login}:`, err.message);
  }

  return null;
}

async function fetchMemberRepos(login, wantedNames) {
  const out = {};
  try {
    const list = await fetchJson(
      `https://api.github.com/users/${encodeURIComponent(login)}/repos?per_page=100&type=owner`,
      { headers: apiHeaders() }
    );
    const byLower = new Map();
    for (const r of Array.isArray(list) ? list : []) {
      if (r && r.name) byLower.set(String(r.name).toLowerCase(), r);
    }
    for (const name of wantedNames) {
      const hit = byLower.get(name.toLowerCase());
      if (hit) {
        out[name] = {
          stars: typeof hit.stargazers_count === 'number' ? hit.stargazers_count : 0,
          lang: hit.language || null,
        };
      }
    }
  } catch (err) {
    console.warn(`[warn] Repos fetch failed for ${login}:`, err.message);
  }
  return out;
}

function readExisting() {
  try {
    return JSON.parse(fs.readFileSync(OUT_FILE, 'utf8'));
  } catch {
    return { updatedAt: '', members: {} };
  }
}

async function main() {
  const prev = readExisting();
  const next = {
    updatedAt: new Date().toISOString(),
    members: {},
  };
  let anySuccess = false;

  for (const m of MEMBERS) {
    const prevMember = prev.members?.[m.login] || {};
    const [total, repos] = await Promise.all([
      fetchTotalContributions(m.login),
      fetchMemberRepos(m.login, m.repos),
    ]);
    if (typeof total === 'number' || Object.keys(repos).length > 0) {
      anySuccess = true;
    }

    const mergedRepos = { ...(prevMember.repos || {}) };
    for (const [k, v] of Object.entries(repos)) {
      mergedRepos[k] = {
        stars: v.stars,
        ...(v.lang ? { lang: v.lang } : mergedRepos[k]?.lang ? { lang: mergedRepos[k].lang } : {}),
      };
    }

    const memberEntry = { repos: mergedRepos };
    if (typeof total === 'number') {
      memberEntry.total = total;
    } else if (typeof prevMember.total === 'number' && prevMember.total > 0) {
      memberEntry.total = prevMember.total;
    }
    next.members[m.login] = memberEntry;

    console.log(
      `  ${m.login}: total=${memberEntry.total ?? 'unchanged'}, repos=${JSON.stringify(memberEntry.repos)}`
    );
  }

  if (!anySuccess) {
    console.error('[error] All GitHub fetches failed; preserving existing data/github-stats.json.');
    process.exit(1);
  }

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, JSON.stringify(next, null, 2) + '\n', 'utf8');
  console.log(`\nWrote ${path.relative(ROOT, OUT_FILE)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
