// public/js/compiler.js —— 类 MCreator 可视化 Mod 工程编译器（浏览器与 Node.js 同构）
// 将可视化元素（基本信息、命名空间、SQLite 表、积木式后端接口与事件钩子、前端页面、导航栏、权限）
// 编译为 100% 符合 NoldOJ NeoForge 风格规范的可运行 Mod 文件包。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.NoldOJStudioCompiler = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const MOD_ID_RE = /^[a-z][a-z0-9_]{1,31}$/;
  const TABLE_RE = /^[a-z][a-z0-9_]{0,47}$/;
  const COL_RE = /^[a-zA-Z_][a-zA-Z0-9_]{0,63}$/;
  const RESERVED_IDS = new Set([
    'noldoj', 'core', 'system', 'admin', 'auth', 'api', 'mods', 'mod',
    'public', 'pages', 'static', 'assets', 'uploads', 'internal', 'default'
  ]);

  const CORE_EVENTS = [
    { key: 'noldoj:judge.after_finish', label: '判题完成 (judge.after_finish)', cancelable: false, fields: 'submissionId, userId, problemId, language, status, score, examId' },
    { key: 'noldoj:judge.before_run', label: '判题开始前 (judge.before_run)', cancelable: false, fields: 'submissionId, userId, problemId, language' },
    { key: 'noldoj:submission.before_create', label: '提交代码前 (可拦截)', cancelable: true, fields: 'userId, problemId, language, sourceLength' },
    { key: 'noldoj:submission.after_create', label: '提交代码后 (submission.after_create)', cancelable: false, fields: 'submissionId, userId, problemId, language' },
    { key: 'noldoj:user.before_login', label: '用户登录前 (可拦截)', cancelable: true, fields: 'userId, username, ip' },
    { key: 'noldoj:user.after_login', label: '用户登录后 (user.after_login)', cancelable: false, fields: 'userId, username, role' },
    { key: 'noldoj:user.after_register', label: '用户注册后 (user.after_register)', cancelable: false, fields: 'userId, username, nickname' },
    { key: 'noldoj:problem.after_create', label: '创建题目后 (problem.after_create)', cancelable: false, fields: 'problemId, title, userId' },
    { key: 'noldoj:contest.after_create', label: '创建比赛后 (contest.after_create)', cancelable: false, fields: 'contestId, title, userId' },
    { key: 'noldoj:discussion.before_create', label: '发布讨论前 (可拦截)', cancelable: true, fields: 'userId, problemId, contestId, title' },
    { key: 'noldoj:discussion.after_create', label: '发布讨论后 (discussion.after_create)', cancelable: false, fields: 'discussionId, userId, title' },
    { key: 'noldoj:server.started', label: '服务器启动完成 (server.started)', cancelable: false, fields: 'port' }
  ];

  const BLOCK_CATALOG = [
    { type: 'validate_field', category: '控制流', color: 'blue', label: '校验必填字段 (否则返回 400)', scope: 'route', defaults: { field: 'content', maxLen: 200, errorMsg: '内容不能为空且不能超长' } },
    { type: 'cond_cancel_event', category: '控制流', color: 'blue', label: '条件拦截取消事件 (setCanceled)', scope: 'hook', defaults: { field: 'sourceLength', op: '<', value: '10', reason: '代码长度不符合规范，已被模组拦截' } },
    { type: 'db_select', category: 'SQLite 表', color: 'emerald', label: '查询表记录列表 (SELECT)', scope: 'both', defaults: { table: 'records', varName: 'items', orderBy: 'id DESC', limit: 50 } },
    { type: 'db_insert', category: 'SQLite 表', color: 'emerald', label: '向表插入一条记录 (INSERT)', scope: 'both', defaults: { table: 'records', mappings: [{ column: 'user_id', expr: 'req.user.id' }, { column: 'content', expr: 'req.body.content' }], varName: 'created' } },
    { type: 'db_delete', category: 'SQLite 表', color: 'emerald', label: '按 ID 删除表记录 (DELETE)', scope: 'route', defaults: { table: 'records', idExpr: 'req.params.id' } },
    { type: 'db_count', category: 'SQLite 表', color: 'emerald', label: '统计表总行数 (COUNT)', scope: 'both', defaults: { table: 'records', varName: 'totalCount' } },
    { type: 'service_notify', category: 'OJ 服务', color: 'amber', label: '向用户发送站内通知', scope: 'both', defaults: { userIdExpr: 'event.userId', title: '模组通知', content: '你触发了一条模组事件' } },
    { type: 'log_info', category: '日志与响应', color: 'purple', label: '记录 Mod 日志 (mod.logger.info)', scope: 'both', defaults: { messageExpr: "'Mod event triggered'" } },
    { type: 'http_json', category: '日志与响应', color: 'purple', label: '返回 JSON 响应 (res.json)', scope: 'route', defaults: { status: 200, payloadExpr: '{ namespace: mod.namespace, items: vars.items || [] }' } },
    { type: 'custom_js', category: '高级', color: 'slate', label: '自定义 JS 代码块', scope: 'both', defaults: { code: '// 在这里编写任意自定义逻辑（可直接使用 mod, req, res, event, vars）' } }
  ];

  function safeIdent(s, fallback) {
    const clean = String(s || '').replace(/[^a-zA-Z0-9_]/g, '_');
    return /^[a-zA-Z_]/.test(clean) ? clean : (fallback || 'item');
  }

  function validateProject(project) {
    const issues = [];
    if (!project || typeof project !== 'object') {
      return { ok: false, issues: [{ severity: 'error', message: '工程数据为空' }] };
    }
    const id = String(project.modId || '').trim();
    if (!MOD_ID_RE.test(id)) {
      issues.push({ severity: 'error', message: `Mod ID / 命名空间 "${id}" 非法：须 2-32 位小写字母/数字/下划线，且以字母开头。` });
    } else if (RESERVED_IDS.has(id)) {
      issues.push({ severity: 'error', message: `命名空间 "${id}" 为 NoldOJ 系统保留字，请换一个名称。` });
    }
    if (!/^\d+\.\d+\.\d+/.test(String(project.version || ''))) {
      issues.push({ severity: 'error', message: '版本号须为语义化版本（例如 1.0.0）。' });
    }
    if (!String(project.name || '').trim()) {
      issues.push({ severity: 'error', message: 'Mod 名称不能为空。' });
    }

    const tableNames = new Set();
    for (const t of project.tables || []) {
      if (!TABLE_RE.test(String(t.name || ''))) {
        issues.push({ severity: 'error', message: `SQLite 表短名 "${t.name}" 非法（仅小写字母/数字/下划线）。` });
      }
      if (tableNames.has(t.name)) {
        issues.push({ severity: 'error', message: `重复的数据表名: "${t.name}"` });
      }
      tableNames.add(t.name);
      if (!Array.isArray(t.columns) || t.columns.length === 0) {
        issues.push({ severity: 'error', message: `数据表 "${t.name}" 至少需要一列。` });
      } else {
        for (const c of t.columns) {
          if (!COL_RE.test(String(c.name || ''))) {
            issues.push({ severity: 'error', message: `表 "${t.name}" 中列名 "${c.name}" 非法。` });
          }
        }
      }
    }

    for (const r of project.routes || []) {
      if (!String(r.path || '').startsWith('/')) {
        issues.push({ severity: 'error', message: `后端接口 "${r.name || r.path}" 的路径必须以 "/" 开头。` });
      }
    }

    const pageFiles = new Set();
    for (const p of project.pages || []) {
      if (!p.path || String(p.path).includes('..') || !String(p.path).endsWith('.html')) {
        issues.push({ severity: 'error', message: `前端页面路径 "${p.path}" 必须是以 .html 结尾的安全相对路径。` });
      }
      pageFiles.add(p.path);
    }

    for (const n of project.navItems || []) {
      if (n.page && pageFiles.size > 0 && !pageFiles.has(n.page)) {
        issues.push({ severity: 'warning', message: `导航项 "${n.label}" 指向的页面 "${n.page}" 尚未在前端页面列表中创建。` });
      }
    }

    return {
      ok: !issues.some(i => i.severity === 'error'),
      issues
    };
  }

  function compileBlock(block, modId, contextKind) {
    const t = block.type;
    const p = block.params || {};
    const prefix = `mod_${modId}_`;

    if (t === 'validate_field' && contextKind === 'route') {
      const f = safeIdent(p.field || 'content', 'content');
      const maxLen = Number(p.maxLen) || 200;
      const errMsg = JSON.stringify(p.errorMsg || `${f} 不能为空且不超过 ${maxLen} 字`);
      return [
        `const _val_${f} = String(req.body?.${f} ?? '').trim();`,
        `if (!_val_${f} || _val_${f}.length > ${maxLen}) {`,
        `  return res.status(400).json({ code: 1, reason: 'ERR_INVALID_ARGUMENT', message: ${errMsg} });`,
        '}'
      ].join('\n');
    }

    if (t === 'cond_cancel_event' && contextKind === 'hook') {
      const f = safeIdent(p.field || 'sourceLength', 'sourceLength');
      const allowedOps = new Set(['==', '!=', '<', '<=', '>', '>=', 'includes']);
      const op = allowedOps.has(p.op) ? p.op : '<';
      const rawVal = String(p.value ?? '');
      const valLiteral = /^-?\d+(\.\d+)?$/.test(rawVal) ? rawVal : JSON.stringify(rawVal);
      const cond = op === 'includes'
        ? `String(event.${f} ?? '').includes(${JSON.stringify(rawVal)})`
        : `event.${f} ${op} ${valLiteral}`;
      const reason = JSON.stringify(p.reason || '已被 Mod 规则拦截');
      return [
        `if (${cond}) {`,
        `  if (typeof event.setCanceled === 'function' && event.isCancelable()) {`,
        `    event.setCanceled(true, ${reason});`,
        '  }',
        '  return;',
        '}'
      ].join('\n');
    }

    if (t === 'db_select') {
      const tbl = `${prefix}${safeIdent(p.table || 'records', 'records')}`;
      const vName = safeIdent(p.varName || 'items', 'items');
      const order = /^[a-zA-Z_][a-zA-Z0-9_]*(\s+(ASC|DESC))?$/i.test(String(p.orderBy || ''))
        ? String(p.orderBy)
        : 'id DESC';
      const limit = Math.max(1, Math.min(500, parseInt(p.limit, 10) || 50));
      return `vars.${vName} = mod.db.prepare('SELECT * FROM ${tbl} ORDER BY ${order} LIMIT ${limit}').all();`;
    }

    if (t === 'db_insert') {
      const tbl = `${prefix}${safeIdent(p.table || 'records', 'records')}`;
      const vName = safeIdent(p.varName || 'created', 'created');
      const mappings = Array.isArray(p.mappings) && p.mappings.length > 0
        ? p.mappings
        : [{ column: 'content', expr: "String(req.body?.content || '')" }];
      const cols = mappings.map(m => safeIdent(m.column, 'col'));
      const placeholders = cols.map(() => '?').join(', ');
      const args = mappings.map(m => String(m.expr || "''")).join(', ');
      return [
        `const _ins_${vName} = mod.db.prepare('INSERT INTO ${tbl} (${cols.join(', ')}) VALUES (${placeholders})').run(${args});`,
        `vars.${vName} = mod.db.prepare('SELECT * FROM ${tbl} WHERE id = ?').get(_ins_${vName}.lastInsertRowid);`
      ].join('\n');
    }

    if (t === 'db_delete') {
      const tbl = `${prefix}${safeIdent(p.table || 'records', 'records')}`;
      const idExpr = String(p.idExpr || 'req.params.id');
      return `vars.deletedChanges = mod.db.prepare('DELETE FROM ${tbl} WHERE id = ?').run(${idExpr}).changes;`;
    }

    if (t === 'db_count') {
      const tbl = `${prefix}${safeIdent(p.table || 'records', 'records')}`;
      const vName = safeIdent(p.varName || 'totalCount', 'totalCount');
      return `vars.${vName} = mod.db.prepare('SELECT COUNT(*) as c FROM ${tbl}').get().c;`;
    }

    if (t === 'service_notify') {
      const uidExpr = String(p.userIdExpr || (contextKind === 'hook' ? 'event.userId' : 'req.user.id'));
      return `if (${uidExpr}) { mod.services.notifyUser(${uidExpr}, { type: 'mod', title: ${JSON.stringify(p.title || '模组通知')}, content: ${JSON.stringify(p.content || '')}, link: '/mods/${modId}/index.html' }); }`;
    }

    if (t === 'log_info') {
      return `mod.logger.info(${String(p.messageExpr || "'Mod action executed'")});`;
    }

    if (t === 'http_json' && contextKind === 'route') {
      const st = parseInt(p.status, 10) || 200;
      const expr = String(p.payloadExpr || '{ ok: true, namespace: mod.namespace }');
      return `return res.status(${st}).json(${expr});`;
    }

    if (t === 'custom_js') {
      return String(p.code || '// custom logic');
    }

    return `// unsupported block: ${t}`;
  }

  function indent(code, spaces) {
    const pad = ' '.repeat(spaces);
    return String(code).split('\n').map(l => (l ? pad + l : l)).join('\n');
  }

  function compileBackendJs(project) {
    const modId = project.modId;
    const lines = [
      `// 由 NoldOJ Mod Studio 生成 —— 命名空间: ${modId} (NeoForge 风格 DeferredRegister + EventBus)`,
      "'use strict';",
      '',
      'module.exports = function initMod(mod) {',
      "  const routes = mod.createDeferredRegister('routes');",
      "  const hooks = mod.createDeferredRegister('hooks');",
      ''
    ];

    for (const r of project.routes || []) {
      const rName = safeIdent(r.id || r.name || 'route', 'route');
      const method = String(r.method || 'GET').toUpperCase();
      const routePath = String(r.path || '/');
      const auth = r.auth || 'optional';
      const permLine = r.permission ? `    permission: ${JSON.stringify(r.permission)},\n` : '';
      const blocks = Array.isArray(r.blocks) ? r.blocks : [];
      const bodyCode = blocks.length > 0
        ? blocks.map(b => compileBlock(b, modId, 'route')).join('\n')
        : 'res.json({ ok: true, namespace: mod.namespace });';

      lines.push(
        `  routes.register(${JSON.stringify(rName)}, {`,
        `    method: ${JSON.stringify(method)},`,
        `    path: ${JSON.stringify(routePath)},`,
        `    auth: ${JSON.stringify(auth)},`,
        `${permLine}    handler: async (req, res) => {`,
        '      const vars = {};',
        indent(bodyCode, 6),
        '    }',
        '  });',
        ''
      );
    }

    for (const h of project.hooks || []) {
      const hName = safeIdent(h.id || h.name || 'hook', 'hook');
      const eventName = String(h.event || 'noldoj:judge.after_finish');
      const priority = String(h.priority || 'NORMAL');
      const blocks = Array.isArray(h.blocks) ? h.blocks : [];
      const bodyCode = blocks.length > 0
        ? blocks.map(b => compileBlock(b, modId, 'hook')).join('\n')
        : `mod.logger.info('Event ${eventName} received');`;

      lines.push(
        `  hooks.register(${JSON.stringify(hName)}, {`,
        `    event: ${JSON.stringify(eventName)},`,
        `    priority: ${JSON.stringify(priority)},`,
        `    receiveCanceled: ${!!h.receiveCanceled},`,
        '    handler: (event) => {',
        '      const vars = {};',
        indent(bodyCode, 6),
        '    }',
        '  });',
        ''
      );
    }

    lines.push('};', '');
    return lines.join('\n');
  }

  function escapeHtml(s) {
    return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function compileFrontendPage(project, page) {
    if (page.mode === 'custom' && page.customHtml) {
      return page.customHtml;
    }
    const modId = project.modId;
    const title = escapeHtml(page.title || project.name || modId);
    const subtitle = escapeHtml(page.subtitle || project.description || `命名空间: ${modId}`);
    const listEndpoint = page.listEndpoint || '';
    const postEndpoint = page.postEndpoint || '';
    const postField = safeIdent(page.postField || 'content', 'content');
    const postPlaceholder = escapeHtml(page.postPlaceholder || '输入内容...');
    const postBtnLabel = escapeHtml(page.postBtnLabel || '提交');
    const displayField = safeIdent(page.displayField || 'content', 'content');
    const metaField = safeIdent(page.metaField || 'created_at', 'created_at');

    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title} - NoldOJ</title>
  <link rel="icon" type="image/svg+xml" href="/favicon.svg">
  <script src="/js/tailwind.js"></script>
  <script>tailwind.config={darkMode:'class'}</script>
  <script src="/js/api.js"></script>
</head>
<body class="bg-gray-50 dark:bg-gray-900 min-h-screen text-gray-900 dark:text-white">
  <div id="nav"></div>
  <main class="max-w-4xl mx-auto px-4 py-8 space-y-6">
    <div class="flex items-center justify-between flex-wrap gap-2">
      <div>
        <h1 class="text-2xl font-bold">${title}</h1>
        <p class="text-sm text-gray-500 dark:text-gray-400 mt-1">${subtitle}</p>
      </div>
      <span class="px-2.5 py-1 text-xs rounded-full bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 font-mono">ns: ${escapeHtml(modId)}</span>
    </div>
${postEndpoint ? `
    <div class="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 p-4 flex gap-3">
      <input id="modFormInput" placeholder="${postPlaceholder}" class="flex-1 px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-xl text-sm dark:bg-gray-700 dark:text-white">
      <button onclick="submitModForm()" class="px-4 py-2 bg-indigo-600 text-white rounded-xl text-sm font-semibold hover:bg-indigo-700">${postBtnLabel}</button>
    </div>` : ''}
${listEndpoint ? `
    <div id="modDataList" class="space-y-3"></div>` : `
    <div class="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 p-6 text-sm text-gray-600 dark:text-gray-300">
      ${page.bodyHtml || '该页面由 NoldOJ Mod Studio 可视化生成。'}
    </div>`}
  </main>
  <script>
    document.getElementById('nav').innerHTML = renderNav('mod:${escapeHtml(modId)}');
    const API_BASE = (window.NOLDOJ_MOD && window.NOLDOJ_MOD.apiBase) || '/api/v1/mods/${escapeHtml(modId)}';
${listEndpoint ? `
    async function loadModList() {
      const box = document.getElementById('modDataList');
      try {
        const token = getToken();
        const res = await fetch(API_BASE + ${JSON.stringify(listEndpoint)}, {
          headers: token ? { Authorization: 'Bearer ' + token } : {}
        });
        const data = await res.json();
        const items = data.items || data.list || [];
        if (!items.length) {
          box.innerHTML = '<p class="text-center text-sm text-gray-400 py-8">暂无记录</p>';
          return;
        }
        box.innerHTML = items.map(it =>
          '<div class="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-4">' +
          '<div class="text-sm font-medium">' + escapeHtml(String(it.${displayField} ?? JSON.stringify(it))) + '</div>' +
          '<div class="text-xs text-gray-400 mt-1">' + escapeHtml(String(it.${metaField} ?? '')) + '</div>' +
          '</div>'
        ).join('');
      } catch (e) {
        box.innerHTML = '<p class="text-red-500 text-sm">加载失败: ' + escapeHtml(e.message || String(e)) + '</p>';
      }
    }
    loadModList();` : ''}
${postEndpoint ? `
    async function submitModForm() {
      const input = document.getElementById('modFormInput');
      const val = input.value.trim();
      if (!val) return;
      const token = getToken();
      if (!token) { showToast('请先登录', 'warning'); return; }
      const res = await fetch(API_BASE + ${JSON.stringify(postEndpoint)}, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({ ${postField}: val })
      });
      const data = await res.json();
      if (!res.ok) return showToast(data.message || '提交失败', 'error');
      input.value = '';
      showToast('提交成功', 'success');
      if (typeof loadModList === 'function') loadModList();
    }` : ''}
  </script>
</body>
</html>
`;
  }

  function compileManifest(project) {
    return {
      schemaVersion: 1,
      modId: project.modId,
      namespace: project.modId,
      name: project.name,
      version: project.version || '1.0.0',
      description: project.description || '',
      authors: Array.isArray(project.authors) ? project.authors : [project.author || 'NoldOJ Studio User'],
      license: project.license || 'MIT',
      noldojVersion: project.noldojVersion || '>=2.0.0',
      entry: 'backend/index.js',
      frontendDir: 'frontend',
      dependencies: (project.dependencies || []).map(d => ({
        modId: d.modId,
        versionRange: d.versionRange || '*',
        mandatory: d.mandatory !== false,
        ordering: d.ordering || 'AFTER'
      })),
      permissions: (project.permissions || []).map(p => ({
        action: p.action,
        name: p.name || p.action,
        description: p.description || '',
        defaultPresets: Array.isArray(p.defaultPresets) ? p.defaultPresets : ['admin', 'su']
      })),
      navItems: (project.navItems || []).map(n => ({
        id: n.id,
        label: n.label,
        page: n.page || 'index.html',
        order: Number(n.order) || 100,
        requiresAuth: !!n.requiresAuth,
        permission: n.permission || null
      })),
      pages: (project.pages || []).map(pg => ({
        id: pg.id,
        path: pg.path,
        title: pg.title || project.name
      })),
      tables: (project.tables || []).map(t => ({
        name: t.name,
        columns: t.columns || []
      })),
      defaultConfig: project.defaultConfig || {}
    };
  }

  function compileProject(project) {
    const validation = validateProject(project);
    const manifest = compileManifest(project);
    const files = [
      { path: 'noldoj.mod.json', content: JSON.stringify(manifest, null, 2) + '\n' },
      { path: 'backend/index.js', content: compileBackendJs(project) }
    ];
    for (const pg of project.pages || []) {
      files.push({
        path: `frontend/${pg.path}`,
        content: compileFrontendPage(project, pg)
      });
    }
    return { validation, manifest, files };
  }

  return {
    CORE_EVENTS,
    BLOCK_CATALOG,
    validateProject,
    compileProject,
    compileManifest,
    compileBackendJs,
    compileFrontendPage
  };
});
