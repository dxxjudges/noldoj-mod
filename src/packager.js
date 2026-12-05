// src/packager.js —— 将 NoldOJ Mod 工作区打包为标准 .nmod (ZIP) 并支持一键上传部署
'use strict';

const fs = require('fs');
const path = require('path');
const { createZipBuffer } = require('./zipWriter');
const { validateModWorkspace } = require('./validator');

const IGNORE_NAMES = new Set(['.git', 'node_modules', '.DS_Store', 'Thumbs.db', '.vscode']);

function collectFiles(rootDir, curDir = rootDir, out = []) {
  for (const ent of fs.readdirSync(curDir, { withFileTypes: true })) {
    if (IGNORE_NAMES.has(ent.name)) continue;
    if (ent.isFile() && /\.(nmod|zip|vsix)$/i.test(ent.name)) continue;
    const abs = path.join(curDir, ent.name);
    const rel = path.relative(rootDir, abs).replace(/\\/g, '/');
    if (ent.isDirectory()) {
      collectFiles(rootDir, abs, out);
    } else if (ent.isFile()) {
      out.push({ name: rel, content: fs.readFileSync(abs) });
    }
  }
  return out;
}

function packageModDirectory(modDir, outputPath) {
  const validation = validateModWorkspace(modDir);
  if (!validation.ok) {
    const errs = validation.issues.filter(i => i.severity === 'error').map(i => i.message).join('; ');
    throw new Error(`Mod 校验未通过，无法打包：${errs}`);
  }
  const manifest = validation.manifest;
  const files = collectFiles(modDir);
  const zipBuf = createZipBuffer(files);
  const outFile = outputPath || path.join(modDir, `${manifest.modId}-${manifest.version}.nmod`);
  fs.writeFileSync(outFile, zipBuf);
  return {
    outputPath: outFile,
    modId: manifest.modId,
    version: manifest.version,
    fileCount: files.length,
    bytes: zipBuf.length,
    buffer: zipBuf
  };
}

async function deployModArchive(serverUrl, token, archiveBuffer, filename) {
  const base = String(serverUrl || '').replace(/\/+$/, '');
  if (!base) throw new Error('未配置 NoldOJ 服务器地址 (noldojMod.serverUrl)。');
  if (!token) throw new Error('未配置访问令牌 (noldojMod.token)。');
  const form = new FormData();
  form.append('file', new Blob([archiveBuffer]), filename || 'mod.nmod');
  const originHeader = (() => {
    try { return new URL(base).origin; } catch { return base; }
  })();
  const res = await fetch(`${base}/api/v1/mods/upload`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      Origin: originHeader
    },
    body: form
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || `上传失败 (HTTP ${res.status})`);
  }
  return data;
}

module.exports = { packageModDirectory, deployModArchive };
