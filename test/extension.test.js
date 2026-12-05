// test/extension.test.js —— VSCode 插件核心逻辑单测（脚手架 / 校验 / 跨表 SQL 静态检查 / .nmod 打包）
'use strict';

const { describe, it, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { validateModWorkspace, scanBackendSourceForNamespaceViolations } = require('../src/validator');
const { writeModScaffold } = require('../src/scaffolder');
const { packageModDirectory } = require('../src/packager');

describe('NoldOJ Mod VSCode 插件核心模块', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'noldoj-vsc-test-'));

  after(() => {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('生成 JSON 清单 Mod 脚手架 → 校验通过 → 成功打包 .nmod', () => {
    const dir = path.join(tmpRoot, 'checkin_mod');
    const created = writeModScaffold(dir, { modId: 'checkin_mod', name: '每日签到', manifestFormat: 'json' });
    assert.ok(created.includes('noldoj.mod.json'));
    assert.ok(created.includes('backend/index.js'));
    assert.ok(created.includes('frontend/index.html'));

    const val = validateModWorkspace(dir);
    assert.equal(val.ok, true, JSON.stringify(val.issues));

    const packed = packageModDirectory(dir);
    assert.ok(fs.existsSync(packed.outputPath));
    assert.ok(packed.outputPath.endsWith('checkin_mod-1.0.0.nmod'));
    assert.equal(packed.buffer.readUInt32LE(0), 0x04034B50, '输出应为合法 ZIP 头');
  });

  it('生成 NeoForge TOML 清单 Mod 脚手架并通过校验与打包', () => {
    const dir = path.join(tmpRoot, 'toml_demo');
    const created = writeModScaffold(dir, { modId: 'toml_demo', name: 'TOML 示例', manifestFormat: 'toml' });
    assert.ok(created.includes('META-INF/noldoj.mods.toml'));

    const val = validateModWorkspace(dir);
    assert.equal(val.ok, true, JSON.stringify(val.issues));

    const packed = packageModDirectory(dir);
    assert.ok(packed.bytes > 100);
  });

  it('拦截命名空间不一致、保留命名空间与跨命名空间 SQL', () => {
    const badDir = path.join(tmpRoot, 'bad_mod');
    fs.mkdirSync(path.join(badDir, 'backend'), { recursive: true });
    fs.writeFileSync(path.join(badDir, 'noldoj.mod.json'), JSON.stringify({
      modId: 'admin',
      namespace: 'other_ns',
      version: 'bad'
    }));
    const val = validateModWorkspace(badDir);
    assert.equal(val.ok, false);
    assert.ok(val.issues.some(i => i.message.includes('保留命名空间')));
    assert.ok(val.issues.some(i => i.message.includes('namespace')));
    assert.ok(val.issues.some(i => i.message.includes('语义化版本')));

    const sqlIssues = scanBackendSourceForNamespaceViolations(
      'alpha',
      'backend/index.js',
      `const x = mod.db.prepare('SELECT * FROM users');\nconst y = mod.db.prepare('PRAGMA user_version');`
    );
    assert.equal(sqlIssues.length, 2);
    assert.ok(sqlIssues.some(i => i.message.includes('跨命名空间')));
    assert.ok(sqlIssues.some(i => i.message.includes('PRAGMA')));
  });
});
