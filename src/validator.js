// src/validator.js —— NoldOJ Mod 清单、命名空间与跨表 SQL 静态检查器
'use strict';

const fs = require('fs');
const path = require('path');

const MOD_ID_RE = /^[a-z][a-z0-9_]{1,31}$/;
const SEMVER_RE = /^\d+\.\d+\.\d+([-.][a-zA-Z0-9.]+)?$/;
const TABLE_SHORT_RE = /^[a-z][a-z0-9_]{0,47}$/;
const RESERVED_IDS = new Set([
  'noldoj', 'core', 'system', 'admin', 'auth', 'api', 'mods', 'mod',
  'public', 'pages', 'static', 'assets', 'uploads', 'internal', 'default'
]);

const CORE_EVENTS = [
  { key: 'noldoj:server.started', desc: '服务器启动完成后触发' },
  { key: 'noldoj:server.stopping', desc: '服务器关闭前触发' },
  { key: 'noldoj:user.before_login', desc: '用户登录前触发（可取消 event.setCanceled）' },
  { key: 'noldoj:user.after_login', desc: '用户登录成功后触发' },
  { key: 'noldoj:user.after_register', desc: '新用户注册完成后触发' },
  { key: 'noldoj:submission.before_create', desc: '代码提交创建前触发（可取消 event.setCanceled）' },
  { key: 'noldoj:submission.after_create', desc: '代码提交入库后触发' },
  { key: 'noldoj:judge.before_run', desc: '判题执行前触发' },
  { key: 'noldoj:judge.after_finish', desc: '判题完成并写入最终状态后触发' },
  { key: 'noldoj:problem.after_create', desc: '新建题目后触发' },
  { key: 'noldoj:problem.after_update', desc: '编辑题目后触发' },
  { key: 'noldoj:problem.after_delete', desc: '删除题目后触发' },
  { key: 'noldoj:contest.after_create', desc: '创建比赛后触发' },
  { key: 'noldoj:discussion.before_create', desc: '发布讨论前触发（可取消 event.setCanceled）' },
  { key: 'noldoj:discussion.after_create', desc: '发布讨论后触发' }
];

function validateModId(modId) {
  const id = String(modId || '').trim();
  if (!MOD_ID_RE.test(id)) {
    return { ok: false, message: `modId "${id}" 须以小写字母开头，长度 2-32，仅含小写字母/数字/下划线。` };
  }
  if (RESERVED_IDS.has(id)) {
    return { ok: false, message: `modId "${id}" 是系统保留命名空间。` };
  }
  return { ok: true, modId: id };
}

function validateManifestObject(manifest) {
  const issues = [];
  if (!manifest || typeof manifest !== 'object') {
    return [{ severity: 'error', file: 'noldoj.mod.json', line: 0, message: '清单必须是 JSON 对象。' }];
  }

  const idCheck = validateModId(manifest.modId);
  if (!idCheck.ok) {
    issues.push({ severity: 'error', file: 'noldoj.mod.json', line: 0, message: idCheck.message });
  }
  if (manifest.namespace && manifest.namespace !== manifest.modId) {
    issues.push({
      severity: 'error',
      file: 'noldoj.mod.json',
      line: 0,
      message: `namespace ("${manifest.namespace}") 必须与 modId ("${manifest.modId}") 一致。`
    });
  }
  if (!manifest.version || !SEMVER_RE.test(String(manifest.version))) {
    issues.push({ severity: 'error', file: 'noldoj.mod.json', line: 0, message: 'version 必须符合语义化版本（如 1.0.0）。' });
  }

  if (Array.isArray(manifest.tables)) {
    for (const t of manifest.tables) {
      if (!t || !TABLE_SHORT_RE.test(String(t.name || ''))) {
        issues.push({ severity: 'error', file: 'noldoj.mod.json', line: 0, message: `非法数据表短名: "${t && t.name}"` });
      }
      if (!Array.isArray(t?.columns) || t.columns.length === 0) {
        issues.push({ severity: 'error', file: 'noldoj.mod.json', line: 0, message: `表 "${t && t.name}" 至少需要定义一列。` });
      }
    }
  }

  if (Array.isArray(manifest.pages)) {
    for (const p of manifest.pages) {
      if (String(p?.path || '').includes('..')) {
        issues.push({ severity: 'error', file: 'noldoj.mod.json', line: 0, message: `页面路径禁止包含 "..": ${p.path}` });
      }
    }
  }

  if (Array.isArray(manifest.navItems)) {
    for (const n of manifest.navItems) {
      if (String(n?.page || '').includes('..')) {
        issues.push({ severity: 'error', file: 'noldoj.mod.json', line: 0, message: `导航页面路径禁止包含 "..": ${n.page}` });
      }
    }
  }

  if (Array.isArray(manifest.dependencies)) {
    for (const d of manifest.dependencies) {
      if (d?.modId === manifest.modId) {
        issues.push({ severity: 'error', file: 'noldoj.mod.json', line: 0, message: 'Mod 不能依赖自身。' });
      }
    }
  }

  return issues;
}

// 静态扫描后端 JS 源码中 mod.db.prepare(...) 里的 SQL，提前揪出跨命名空间表访问或危险指令
function scanBackendSourceForNamespaceViolations(modId, relFile, sourceText) {
  const issues = [];
  if (!modId) return issues;
  const prefix = `mod_${modId}_`;
  const lines = String(sourceText || '').split(/\r?\n/);
  const sqlCallRe = /\.prepare\(\s*(['"`])([\s\S]*?)\1\s*\)/g;

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx];
    let m;
    sqlCallRe.lastIndex = 0;
    while ((m = sqlCallRe.exec(line)) !== null) {
      const sql = m[2];
      if (/\b(attach|detach|pragma|vacuum)\b/i.test(sql)) {
        issues.push({
          severity: 'error',
          file: relFile,
          line: idx,
          message: `禁止在 Mod SQL 中使用 PRAGMA/ATTACH/VACUUM 指令。`
        });
      }
      // 检测硬编码表名（跳过模板变量 ${...}）
      const tblRe = /\b(?:from|join|into|update)\s+([a-zA-Z_][a-zA-Z0-9_]*)/gi;
      let tm;
      while ((tm = tblRe.exec(sql)) !== null) {
        const tbl = tm[1];
        if (!tbl.startsWith(prefix)) {
          issues.push({
            severity: 'error',
            file: relFile,
            line: idx,
            message: `跨命名空间 SQL 告警：表 "${tbl}" 不属于当前 Mod 命名空间 "${prefix}*"，运行时将被 ScopedDB 拦截。`
          });
        }
      }
    }
  }
  return issues;
}

function validateModWorkspace(modDir) {
  const issues = [];
  const jsonPath = path.join(modDir, 'noldoj.mod.json');
  const tomlPath = path.join(modDir, 'META-INF', 'noldoj.mods.toml');

  let manifest = null;
  if (fs.existsSync(jsonPath)) {
    try {
      manifest = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
      issues.push(...validateManifestObject(manifest));
    } catch (err) {
      issues.push({ severity: 'error', file: 'noldoj.mod.json', line: 0, message: `JSON 语法错误: ${err.message}` });
      return { ok: false, manifest: null, issues };
    }
  } else if (fs.existsSync(tomlPath)) {
    const text = fs.readFileSync(tomlPath, 'utf8');
    const modIdMatch = text.match(/modId\s*=\s*["']([^"']+)["']/);
    const verMatch = text.match(/version\s*=\s*["']([^"']+)["']/);
    const entryMatch = text.match(/entry\s*=\s*["']([^"']+)["']/);
    manifest = {
      modId: modIdMatch ? modIdMatch[1] : '',
      namespace: modIdMatch ? modIdMatch[1] : '',
      version: verMatch ? verMatch[1] : '1.0.0',
      entry: entryMatch ? entryMatch[1] : 'backend/index.js',
      frontendDir: 'frontend'
    };
    issues.push(...validateManifestObject(manifest));
  } else {
    issues.push({ severity: 'error', file: 'noldoj.mod.json', line: 0, message: '未找到 noldoj.mod.json 或 META-INF/noldoj.mods.toml。' });
    return { ok: false, manifest: null, issues };
  }

  // 检查 entry 与 pages 文件是否存在
  if (manifest.entry) {
    const entryAbs = path.join(modDir, manifest.entry);
    if (!fs.existsSync(entryAbs)) {
      issues.push({ severity: 'warning', file: 'noldoj.mod.json', line: 0, message: `入口文件不存在: ${manifest.entry}` });
    } else {
      const code = fs.readFileSync(entryAbs, 'utf8');
      issues.push(...scanBackendSourceForNamespaceViolations(manifest.modId, manifest.entry, code));
    }
  }

  const feDir = path.join(modDir, manifest.frontendDir || 'frontend');
  for (const pg of manifest.pages || []) {
    const pAbs = path.join(feDir, pg.path || '');
    if (!fs.existsSync(pAbs)) {
      issues.push({ severity: 'warning', file: 'noldoj.mod.json', line: 0, message: `声明的前端页面不存在: ${manifest.frontendDir || 'frontend'}/${pg.path}` });
    }
  }

  return {
    ok: !issues.some(i => i.severity === 'error'),
    manifest,
    issues
  };
}

module.exports = {
  CORE_EVENTS,
  validateModId,
  validateManifestObject,
  scanBackendSourceForNamespaceViolations,
  validateModWorkspace
};
