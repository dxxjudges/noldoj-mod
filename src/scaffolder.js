// src/scaffolder.js —— 生成符合 NeoForge 风格与命名空间规范的 NoldOJ Mod 项目脚手架
'use strict';

const fs = require('fs');
const path = require('path');
const { validateModId } = require('./validator');

function generateModFiles({
  modId,
  name,
  version = '1.0.0',
  description = '',
  author = 'NoldOJ Developer',
  manifestFormat = 'json'
}) {
  const check = validateModId(modId);
  if (!check.ok) throw new Error(check.message);
  const id = check.modId;
  const displayName = String(name || id).trim();

  const files = [];

  if (manifestFormat === 'toml') {
    files.push({
      path: 'META-INF/noldoj.mods.toml',
      content: [
        'modLoader = "noldoj-neoforge"',
        'loaderVersion = "[1,)"',
        'license = "MIT"',
        '',
        '[[mods]]',
        `modId = "${id}"`,
        `version = "${version}"`,
        `displayName = "${displayName.replace(/"/g, '\\"')}"`,
        `description = "${String(description || `${displayName} Mod`).replace(/"/g, '\\"')}"`,
        'entry = "backend/index.js"',
        'noldojVersion = ">=2.0.0"',
        ''
      ].join('\n')
    });
  } else {
    const manifest = {
      schemaVersion: 1,
      modId: id,
      namespace: id,
      name: displayName,
      version,
      description: description || `${displayName} - NoldOJ 扩展模组`,
      authors: [author],
      license: 'MIT',
      noldojVersion: '>=2.0.0',
      entry: 'backend/index.js',
      frontendDir: 'frontend',
      dependencies: [],
      permissions: [
        {
          action: 'manage',
          name: `管理 ${displayName}`,
          description: `允许管理 ${id} 模组数据`,
          defaultPresets: ['admin', 'su']
        }
      ],
      navItems: [
        {
          id: 'main',
          label: displayName.slice(0, 12),
          page: 'index.html',
          order: 100,
          requiresAuth: false
        }
      ],
      pages: [
        {
          id: 'index',
          path: 'index.html',
          title: `${displayName} - NoldOJ`
        }
      ],
      tables: [
        {
          name: 'items',
          columns: [
            { name: 'id', type: 'INTEGER PRIMARY KEY AUTOINCREMENT' },
            { name: 'user_id', type: 'INTEGER NOT NULL' },
            { name: 'title', type: 'TEXT NOT NULL' },
            { name: 'created_at', type: "TEXT DEFAULT (datetime('now'))" }
          ]
        }
      ],
      defaultConfig: {
        enabledFeature: true
      }
    };
    files.push({ path: 'noldoj.mod.json', content: JSON.stringify(manifest, null, 2) + '\n' });
  }

  files.push({
    path: 'backend/index.js',
    content: [
      `// ${displayName} (${id}) —— NoldOJ Mod 后端入口（NeoForge DeferredRegister + EventBus 风格）`,
      "'use strict';",
      '',
      'module.exports = function initMod(mod) {',
      "  const routes = mod.createDeferredRegister('routes');",
      "  const hooks = mod.createDeferredRegister('hooks');",
      manifestFormat === 'toml'
        ? [
            "  const tables = mod.createDeferredRegister('tables');",
            "  const nav = mod.createDeferredRegister('nav_items');",
            "  const pages = mod.createDeferredRegister('pages');",
            "  tables.register('items', {",
            '    columns: [',
            "      { name: 'id', type: 'INTEGER PRIMARY KEY AUTOINCREMENT' },",
            "      { name: 'user_id', type: 'INTEGER NOT NULL' },",
            "      { name: 'title', type: 'TEXT NOT NULL' },",
            "      { name: 'created_at', type: \"TEXT DEFAULT (datetime('now'))\" }",
            '    ]',
            '  });',
            `  nav.register('main', { label: ${JSON.stringify(displayName.slice(0, 12))}, page: 'index.html', order: 100 });`,
            `  pages.register('index', { path: 'index.html', title: ${JSON.stringify(displayName)} });`
          ].join('\n')
        : "  const tbl = mod.db.tableName('items');",
      manifestFormat === 'toml' ? "  const tbl = mod.db.tableName('items');" : '',
      '',
      "  routes.register('list_items', {",
      "    method: 'GET',",
      "    path: '/items',",
      "    auth: 'optional',",
      '    handler: (req, res) => {',
      '      const rows = mod.db.prepare(`SELECT * FROM ${tbl} ORDER BY id DESC LIMIT 50`).all();',
      '      res.json({ namespace: mod.namespace, table: tbl, items: rows });',
      '    }',
      '  });',
      '',
      "  routes.register('create_item', {",
      "    method: 'POST',",
      "    path: '/items',",
      "    auth: 'required',",
      '    handler: (req, res) => {',
      "      const title = String(req.body?.title || '').trim();",
      '      if (!title || title.length > 200) {',
      "        return res.status(400).json({ code: 1, reason: 'ERR_INVALID_ARGUMENT', message: '标题长度须在 1-200 字符之间。' });",
      '      }',
      '      const r = mod.db.prepare(`INSERT INTO ${tbl} (user_id, title) VALUES (?, ?)`).run(req.user.id, title);',
      '      const item = mod.db.prepare(`SELECT * FROM ${tbl} WHERE id = ?`).get(r.lastInsertRowid);',
      '      res.status(201).json({ item });',
      '    }',
      '  });',
      '',
      "  hooks.register('on_judge_finish', {",
      '    event: mod.CORE_EVENTS.JUDGE_AFTER_FINISH,',
      "    priority: 'NORMAL',",
      '    handler: (event) => {',
      '      mod.logger.info(`判题完成 submission=#${event.submissionId} status=${event.status}`);',
      '    }',
      '  });',
      '};',
      ''
    ].filter(x => x !== undefined).join('\n')
  });

  files.push({
    path: 'frontend/index.html',
    content: `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${displayName} - NoldOJ Mod</title>
  <link rel="icon" type="image/svg+xml" href="/favicon.svg">
  <script src="/js/tailwind.js"></script>
  <script>tailwind.config={darkMode:'class'}</script>
  <script src="/js/api.js"></script>
</head>
<body class="bg-gray-50 dark:bg-gray-900 min-h-screen text-gray-900 dark:text-white">
  <div id="nav"></div>
  <main class="max-w-3xl mx-auto px-4 py-8 space-y-6">
    <div>
      <h1 class="text-2xl font-bold">${displayName}</h1>
      <p class="text-xs text-gray-500 dark:text-gray-400 mt-1">命名空间：<code>${id}</code></p>
    </div>
    <div class="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 p-4 flex gap-3">
      <input id="itemInput" placeholder="输入内容..." class="flex-1 px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-xl text-sm dark:bg-gray-700 dark:text-white">
      <button onclick="addItem()" class="px-4 py-2 bg-indigo-600 text-white rounded-xl text-sm font-semibold hover:bg-indigo-700">提交</button>
    </div>
    <div id="itemsList" class="space-y-2"></div>
  </main>
  <script>
    document.getElementById('nav').innerHTML = renderNav('mod:${id}');
    const API_BASE = (window.NOLDOJ_MOD && window.NOLDOJ_MOD.apiBase) || '/api/v1/mods/${id}';

    async function loadItems() {
      const res = await fetch(API_BASE + '/items');
      const data = await res.json();
      const box = document.getElementById('itemsList');
      const list = data.items || [];
      box.innerHTML = list.length
        ? list.map(it => '<div class="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-3 text-sm">' + escapeHtml(it.title) + '</div>').join('')
        : '<p class="text-center text-gray-400 text-sm py-6">暂无数据</p>';
    }

    async function addItem() {
      const input = document.getElementById('itemInput');
      const title = input.value.trim();
      if (!title) return;
      const res = await fetch(API_BASE + '/items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (getToken() || '') },
        body: JSON.stringify({ title })
      });
      const data = await res.json();
      if (!res.ok) return showToast(data.message || '提交失败', 'error');
      input.value = '';
      loadItems();
    }

    loadItems();
  </script>
</body>
</html>
`
  });

  return files;
}

function writeModScaffold(targetDir, opts) {
  const files = generateModFiles(opts);
  fs.mkdirSync(targetDir, { recursive: true });
  for (const f of files) {
    const abs = path.join(targetDir, f.path);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, f.content, 'utf8');
  }
  return files.map(f => f.path);
}

module.exports = { generateModFiles, writeModScaffold };
