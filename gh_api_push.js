#!/usr/bin/env node
/**
 * 备用推送：用 GitHub REST API 把本地 HEAD 推到远端分支。
 * 走 api.github.com（与 github.com 不同域名，git 协议/SNI 被掐时常仍可用）。
 * 用法: GH_TOKEN=xxx [GH_BRANCH=master] node gh_api_push.js [--check]
 */
const { execFileSync } = require('child_process');

// token 不进仓库：优先环境变量，其次 ~/.config/alma/gh_bot_token.txt
const fs = require('fs');
const os = require('os');
const path = require('path');
const TOKEN = process.env.GH_TOKEN || (() => {
  try { return fs.readFileSync(path.join(os.homedir(), '.config', 'alma', 'gh_bot_token.txt'), 'utf8').trim(); }
  catch { return ''; }
})();
if (!TOKEN) { console.error('缺少 GitHub token：设置 GH_TOKEN 或写 ~/.config/alma/gh_bot_token.txt'); process.exit(1); }
const OWNER = 'John138168';
const REPO = 'egg-bao';
const BRANCH = process.env.GH_BRANCH || 'master';
const BASE = 'https://api.github.com/repos/' + OWNER + '/' + REPO;
const CHECK = process.argv.includes('--check');
const FORCE = process.env.GH_FORCE === '1'; // 上次 API 推送产生的远端提交不在本地历史时，显式放行（base_tree=远端树，只覆盖本地改过的文件）

const git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).trim();

async function api(path, opts = {}) {
  const res = await fetch(BASE + path, {
    ...opts,
    headers: {
      Authorization: 'Bearer ' + TOKEN,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'egg-bao-api-push',
      ...(opts.headers || {}),
    },
  });
  const text = await res.text();
  let body;
  try { body = text ? JSON.parse(text) : {}; } catch { body = { raw: text }; }
  if (!res.ok) throw new Error((opts.method || 'GET') + ' ' + path + ' -> ' + res.status + ' ' + text.slice(0, 300));
  return body;
}

function getRef() {
  const p = '/git/ref/heads/' + BRANCH;
  return api(p).then(r => r.object.sha).catch(e => {
    if (/\b404\b/.test(e.message)) return null;
    throw e;
  });
}

(async () => {
  const local = git('rev-parse', 'HEAD');
  const remote = await getRef();
  console.log('local=' + local.slice(0, 7) + ' remote=' + (remote ? remote.slice(0, 7) : '(新分支)'));

  if (remote && local === remote) { console.log('已一致，无需推送'); return; }

  let fastForward = true;
  if (remote) {
    try {
      execFileSync('git', ['cat-file', '-e', remote + '^{commit}'], { stdio: 'ignore' });
      execFileSync('git', ['merge-base', '--is-ancestor', remote, local], { stdio: 'ignore' });
      fastForward = true;
    } catch { fastForward = false; }
  }
  if (!fastForward && !FORCE) {
    console.error('远端 ' + remote.slice(0, 7) + ' 不在本地历史里，无法快进；跳过 API 推送以免覆盖');
    process.exit(2);
  }
  if (!fastForward && FORCE) console.error('GH_FORCE=1：远端不在本地历史，按远端树为底覆盖本地改动文件');

  let remoteTreeSha = null;
  let remoteTree = { tree: [] };
  if (remote) {
    const rc = await api('/git/commits/' + remote);
    remoteTreeSha = rc.tree.sha;
    remoteTree = await api('/git/trees/' + remoteTreeSha + '?recursive=1');
    if (remoteTree.truncated) console.error('远端树被截断，将做增量上传（可能不完整）');
  }
  const remoteBlobs = new Map();
  for (const e of remoteTree.tree || []) if (e.type === 'blob') remoteBlobs.set(e.path, e.sha);

  const list = git('ls-tree', '-r', '-z', 'HEAD').split('\0').filter(Boolean);
  const localEntries = new Map();
  for (const line of list) {
    const tab = line.indexOf('\t');
    const meta = line.slice(0, tab).split(' ');
    const path = line.slice(tab + 1);
    if (meta[1] === 'blob') localEntries.set(path, { mode: meta[0], sha: meta[2] });
  }

  const changed = [];
  for (const [path, v] of localEntries) if (remoteBlobs.get(path) !== v.sha) changed.push({ path, mode: v.mode, sha: v.sha });
  const deleted = [];
  for (const p of remoteBlobs.keys()) if (!localEntries.has(p)) deleted.push(p);

  console.log('需更新 ' + changed.length + ' 个文件，删除 ' + deleted.length + ' 个');
  if (CHECK) {
    changed.slice(0, 10).forEach(c => console.log('  M ' + c.path));
    deleted.slice(0, 10).forEach(p => console.log('  D ' + p));
    return;
  }

  const tree = [];
  for (const c of changed) {
    const content = execFileSync('git', ['cat-file', 'blob', c.sha], { maxBuffer: 64 * 1024 * 1024 });
    const blob = await api('/git/blobs', {
      method: 'POST',
      body: JSON.stringify({ content: content.toString('base64'), encoding: 'base64' }),
    });
    tree.push({ path: c.path, mode: c.mode, type: 'blob', sha: blob.sha });
  }
  for (const p of deleted) tree.push({ path: p, mode: '100644', type: 'blob', sha: null });

  const newTree = await api('/git/trees', {
    method: 'POST',
    body: JSON.stringify(remoteTreeSha ? { base_tree: remoteTreeSha, tree } : { tree }),
  });

  const msg = git('log', '-1', '--pretty=%s') || 'chore: api push';
  const commit = await api('/git/commits', {
    method: 'POST',
    body: JSON.stringify({ message: msg, tree: newTree.sha, parents: remote ? [remote] : [] }),
  });

  if (remote) {
    await api('/git/refs/heads/' + BRANCH, { method: 'PATCH', body: JSON.stringify({ sha: commit.sha, force: false }) });
  } else {
    await api('/git/refs', { method: 'POST', body: JSON.stringify({ ref: 'refs/heads/' + BRANCH, sha: commit.sha }) });
  }
  console.log('API 推送成功 ' + commit.sha.slice(0, 7));
})().catch(e => { console.error('API 推送失败: ' + e.message); process.exit(1); });
