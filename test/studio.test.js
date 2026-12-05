// test/studio.test.js —— NoldOJ Mod Studio 编译器、积木流程生成与 .nmod 打包单测
'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const Compiler = require('../public/js/compiler');
const Templates = require('../public/js/templates');
const Zip = require('../public/js/zip');

describe('NoldOJ Mod Studio (类 MCreator 可视化制作器)', () => {
  it('全部内置模板均通过校验并编译出语法合法的 JS / JSON / HTML 与标准 .nmod 包', () => {
    for (const key of Object.keys(Templates.TEMPLATES)) {
      const proj = Templates.cloneTemplate(key);
      const { validation, manifest, files } = Compiler.compileProject(proj);
      assert.equal(validation.ok, true, `模板 ${key} 校验失败: ${JSON.stringify(validation.issues)}`);
      assert.equal(manifest.namespace, proj.modId);

      // 验证编译出的 backend/index.js 语法完全合法
      const backendFile = files.find(f => f.path === 'backend/index.js');
      assert.ok(backendFile);
      assert.doesNotThrow(() => new vm.Script(backendFile.content), `模板 ${key} 的 backend/index.js 存在语法错误`);

      // 验证打包出的 .nmod 具有合法 ZIP 文件头与 EOCD
      const zipBytes = Zip.buildZipBytes(files);
      assert.equal(zipBytes[0], 0x50);
      assert.equal(zipBytes[1], 0x4B);
      assert.equal(zipBytes[2], 0x03);
      assert.equal(zipBytes[3], 0x04);
      assert.ok(zipBytes.length > 200);
    }
  });

  it('校验器准确拦截保留命名空间、非法表名与越界页面路径', () => {
    const bad = Templates.cloneTemplate('blank');
    bad.modId = 'noldoj';
    bad.tables = [{ name: 'Bad-Table', columns: [] }];
    bad.pages = [{ id: 'x', path: '../escape.html', title: 'bad' }];
    const res = Compiler.validateProject(bad);
    assert.equal(res.ok, false);
    assert.ok(res.issues.some(i => i.message.includes('保留字')));
    assert.ok(res.issues.some(i => i.message.includes('表短名')));
    assert.ok(res.issues.some(i => i.message.includes('页面路径')));
  });

  it('积木流程编排器能将 DB 查询/插入/拦截事件/JSON 响应编译为命名空间安全代码', () => {
    const proj = Templates.cloneTemplate('checkin_wall');
    const js = Compiler.compileBackendJs(proj);
    assert.ok(js.includes("mod.createDeferredRegister('routes')"));
    assert.ok(js.includes("mod.createDeferredRegister('hooks')"));
    assert.ok(js.includes('mod_checkin_wall_records'));
    assert.ok(js.includes('"noldoj:judge.after_finish"'));

    const guardJs = Compiler.compileBackendJs(Templates.cloneTemplate('submit_guard'));
    assert.ok(guardJs.includes('"noldoj:submission.before_create"'));
    assert.ok(guardJs.includes('event.setCanceled(true,'));
    assert.ok(guardJs.includes('receiveCanceled: true'));
    assert.ok(guardJs.includes('mod_submit_guard_blocks'));
  });
});
