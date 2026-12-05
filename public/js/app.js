// public/js/app.js —— NoldOJ Mod Studio (类 MCreator 可视化工作台交互逻辑)
'use strict';

(function () {
  const Compiler = window.NoldOJStudioCompiler;
  const Templates = window.NoldOJStudioTemplates;
  const Zip = window.NoldOJZip;

  let project = loadSavedProject() || Templates.cloneTemplate('checkin_wall');
  let selection = { kind: 'meta', index: 0 };
  let activePreviewFile = 'noldoj.mod.json';

  function loadSavedProject() {
    try {
      const raw = localStorage.getItem('noldoj_mod_studio_project');
      return raw ? JSON.parse(raw) : null;
    } catch { return null; }
  }

  function persistProject() {
    try { localStorage.setItem('noldoj_mod_studio_project', JSON.stringify(project)); } catch {}
  }

  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(el._timer);
    el._timer = setTimeout(() => el.classList.remove('show'), 3200);
  }

  function esc(s) {
    return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function renderAll() {
    persistProject();
    document.getElementById('nsPill').textContent = `ns: ${project.modId || 'unnamed'}`;
    renderSidebar();
    renderEditor();
    renderInspector();
  }

  // ── 左侧元素工作区 ──
  function renderSidebar() {
    const sb = document.getElementById('sidebar');
    const isAct = (kind, idx) => selection.kind === kind && selection.index === idx ? ' active' : '';
    const itemHtml = (kind, idx, label, badge) =>
      `<div class="elem-item${isAct(kind, idx)}" data-kind="${kind}" data-index="${idx}">
        <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(label)}</span>
        ${badge ? `<span class="elem-tag">${esc(badge)}</span>` : ''}
      </div>`;

    sb.innerHTML = `
      <div class="section-header"><span>核心配置</span></div>
      ${itemHtml('meta', 0, '⚙️ Mod 信息与依赖', project.version)}

      <div class="section-header">
        <span>🗄️ SQLite 表 (${project.tables.length})</span>
        <button class="btn btn-sm" data-add="table">+</button>
      </div>
      ${project.tables.map((t, i) => itemHtml('table', i, t.name, `${(t.columns || []).length}列`)).join('') || '<div style="font-size:11px;color:#64748b;padding:4px 8px;">暂无表</div>'}

      <div class="section-header">
        <span>🔌 后端接口 (${project.routes.length})</span>
        <button class="btn btn-sm" data-add="route">+</button>
      </div>
      ${project.routes.map((r, i) => itemHtml('route', i, r.path, r.method)).join('') || '<div style="font-size:11px;color:#64748b;padding:4px 8px;">暂无接口</div>'}

      <div class="section-header">
        <span>⚡ 后端钩子 (${project.hooks.length})</span>
        <button class="btn btn-sm" data-add="hook">+</button>
      </div>
      ${project.hooks.map((h, i) => itemHtml('hook', i, h.name || h.id, h.priority || 'NORMAL')).join('') || '<div style="font-size:11px;color:#64748b;padding:4px 8px;">暂无钩子</div>'}

      <div class="section-header">
        <span>📄 前端页面 (${project.pages.length})</span>
        <button class="btn btn-sm" data-add="page">+</button>
      </div>
      ${project.pages.map((p, i) => itemHtml('page', i, p.path, p.mode === 'custom' ? 'HTML' : '可视化')).join('') || '<div style="font-size:11px;color:#64748b;padding:4px 8px;">暂无页面</div>'}

      <div class="section-header">
        <span>🧭 导航栏入口 (${project.navItems.length})</span>
        <button class="btn btn-sm" data-add="nav">+</button>
      </div>
      ${project.navItems.map((n, i) => itemHtml('nav', i, n.label, `#${n.order}`)).join('') || '<div style="font-size:11px;color:#64748b;padding:4px 8px;">暂无导航</div>'}

      <div class="section-header">
        <span>🔐 命名空间权限 (${project.permissions.length})</span>
        <button class="btn btn-sm" data-add="perm">+</button>
      </div>
      ${project.permissions.map((p, i) => itemHtml('perm', i, p.name || p.action, p.action)).join('') || '<div style="font-size:11px;color:#64748b;padding:4px 8px;">暂无权限</div>'}
    `;

    sb.querySelectorAll('.elem-item').forEach(el => {
      el.addEventListener('click', () => {
        selection = { kind: el.dataset.kind, index: parseInt(el.dataset.index, 10) };
        renderAll();
      });
    });

    sb.querySelectorAll('[data-add]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        addElement(btn.dataset.add);
      });
    });
  }

  function addElement(kind) {
    if (kind === 'table') {
      const idx = project.tables.length + 1;
      project.tables.push({
        name: `table_${idx}`,
        columns: [
          { name: 'id', type: 'INTEGER PRIMARY KEY AUTOINCREMENT' },
          { name: 'content', type: 'TEXT NOT NULL' },
          { name: 'created_at', type: "TEXT DEFAULT (datetime('now'))" }
        ]
      });
      selection = { kind: 'table', index: project.tables.length - 1 };
    } else if (kind === 'route') {
      const idx = project.routes.length + 1;
      project.routes.push({
        id: `endpoint_${idx}`,
        name: `接口 ${idx}`,
        method: 'GET',
        path: `/endpoint_${idx}`,
        auth: 'optional',
        permission: '',
        blocks: [{ type: 'http_json', params: { status: 200, payloadExpr: '{ ok: true, namespace: mod.namespace }' } }]
      });
      selection = { kind: 'route', index: project.routes.length - 1 };
    } else if (kind === 'hook') {
      const idx = project.hooks.length + 1;
      project.hooks.push({
        id: `hook_${idx}`,
        name: `事件钩子 ${idx}`,
        event: 'noldoj:judge.after_finish',
        priority: 'NORMAL',
        receiveCanceled: false,
        blocks: [{ type: 'log_info', params: { messageExpr: '`Judge finished: ${event.status}`' } }]
      });
      selection = { kind: 'hook', index: project.hooks.length - 1 };
    } else if (kind === 'page') {
      const idx = project.pages.length + 1;
      const file = idx === 1 ? 'index.html' : `page_${idx}.html`;
      project.pages.push({
        id: file.replace(/\.html$/, ''),
        path: file,
        title: `${project.name} - 页面 ${idx}`,
        subtitle: '',
        mode: 'visual',
        listEndpoint: '',
        postEndpoint: '',
        postField: 'content',
        displayField: 'content',
        metaField: 'created_at'
      });
      selection = { kind: 'page', index: project.pages.length - 1 };
    } else if (kind === 'nav') {
      const idx = project.navItems.length + 1;
      project.navItems.push({
        id: `nav_${idx}`,
        label: `入口${idx}`,
        page: (project.pages[0] && project.pages[0].path) || 'index.html',
        order: 100 + idx * 10,
        requiresAuth: false,
        permission: ''
      });
      selection = { kind: 'nav', index: project.navItems.length - 1 };
    } else if (kind === 'perm') {
      const idx = project.permissions.length + 1;
      project.permissions.push({
        action: `action_${idx}`,
        name: `自定义权限 ${idx}`,
        description: '',
        defaultPresets: ['admin', 'su']
      });
      selection = { kind: 'perm', index: project.permissions.length - 1 };
    }
    renderAll();
  }

  // ── 中间编辑器 ──
  function renderEditor() {
    const pane = document.getElementById('editorPane');
    if (selection.kind === 'meta') return renderMetaEditor(pane);
    if (selection.kind === 'table') return renderTableEditor(pane, project.tables[selection.index]);
    if (selection.kind === 'route') return renderRouteEditor(pane, project.routes[selection.index]);
    if (selection.kind === 'hook') return renderHookEditor(pane, project.hooks[selection.index]);
    if (selection.kind === 'page') return renderPageEditor(pane, project.pages[selection.index]);
    if (selection.kind === 'nav') return renderNavEditor(pane, project.navItems[selection.index]);
    if (selection.kind === 'perm') return renderPermEditor(pane, project.permissions[selection.index]);
    pane.innerHTML = '<div class="card">请在左侧选择一个元素。</div>';
  }

  function renderMetaEditor(pane) {
    const id = project.modId || 'my_mod';
    pane.innerHTML = `
      <div class="card">
        <h2>⚙️ Mod 基本信息与独立命名空间</h2>
        <div class="grid-3">
          <div class="field">
            <label>Mod ID / 独立命名空间 (小写字母/数字/下划线)</label>
            <input id="mModId" value="${esc(project.modId)}">
          </div>
          <div class="field">
            <label>显示名称</label>
            <input id="mName" value="${esc(project.name)}">
          </div>
          <div class="field">
            <label>版本号 (Semver)</label>
            <input id="mVersion" value="${esc(project.version)}">
          </div>
        </div>
        <div class="field">
          <label>功能描述</label>
          <input id="mDesc" value="${esc(project.description || '')}">
        </div>
        <div class="grid-3">
          <div class="field">
            <label>作者（逗号分隔）</label>
            <input id="mAuthors" value="${esc((project.authors || []).join(', '))}">
          </div>
          <div class="field">
            <label>兼容 NoldOJ 版本</label>
            <input id="mOjVer" value="${esc(project.noldojVersion || '>=2.0.0')}">
          </div>
          <div class="field">
            <label>协议 (License)</label>
            <input id="mLicense" value="${esc(project.license || 'MIT')}">
          </div>
        </div>
        <div style="background:#0f172a;border:1px solid #334155;border-radius:10px;padding:12px;font-size:12px;color:#94a3b8;line-height:1.7;">
          <strong style="color:#e2e8f0;">当前命名空间自动隔离边界：</strong><br>
          • 后端 API 前缀：<code>/api/v1/mods/${esc(id)}/*</code><br>
          • 前端页面前缀：<code>/mods/${esc(id)}/*</code><br>
          • SQLite 表前缀：<code>mod_${esc(id)}_*</code><br>
          • 权限键前缀：<code>mod:${esc(id)}:*</code>
        </div>
      </div>

      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
          <h3 style="margin:0;">🔗 前置依赖声明（NeoForge 拓扑排序）</h3>
          <button class="btn btn-sm" id="btnAddDep">+ 添加依赖</button>
        </div>
        ${(project.dependencies || []).map((d, i) => `
          <div class="grid-3" style="align-items:end;margin-bottom:8px;">
            <div class="field" style="margin:0;"><label>前置 modId</label><input data-dep-id="${i}" value="${esc(d.modId)}"></div>
            <div class="field" style="margin:0;"><label>版本范围</label><input data-dep-ver="${i}" value="${esc(d.versionRange || '>=1.0.0')}"></div>
            <div style="display:flex;gap:6px;align-items:center;">
              <select class="btn" data-dep-ord="${i}">
                <option value="AFTER" ${d.ordering !== 'BEFORE' ? 'selected' : ''}>AFTER</option>
                <option value="BEFORE" ${d.ordering === 'BEFORE' ? 'selected' : ''}>BEFORE</option>
              </select>
              <button class="btn btn-danger btn-sm" data-dep-del="${i}">删</button>
            </div>
          </div>
        `).join('') || '<div style="font-size:12px;color:#64748b;">当前无前置 Mod 依赖</div>'}
      </div>
    `;

    const bind = (elId, fn) => document.getElementById(elId).addEventListener('input', (e) => { fn(e.target.value); renderInspector(); persistProject(); if (elId === 'mModId') { document.getElementById('nsPill').textContent = `ns: ${project.modId}`; } });
    bind('mModId', v => { project.modId = v.trim(); });
    bind('mName', v => { project.name = v; });
    bind('mVersion', v => { project.version = v.trim(); });
    bind('mDesc', v => { project.description = v; });
    bind('mAuthors', v => { project.authors = v.split(',').map(s => s.trim()).filter(Boolean); });
    bind('mOjVer', v => { project.noldojVersion = v.trim(); });
    bind('mLicense', v => { project.license = v.trim(); });

    document.getElementById('btnAddDep').addEventListener('click', () => {
      project.dependencies.push({ modId: 'base_lib', versionRange: '>=1.0.0', mandatory: true, ordering: 'AFTER' });
      renderAll();
    });
    pane.querySelectorAll('[data-dep-id]').forEach(el => el.addEventListener('input', e => { project.dependencies[el.dataset.depId].modId = e.target.value.trim(); renderInspector(); persistProject(); }));
    pane.querySelectorAll('[data-dep-ver]').forEach(el => el.addEventListener('input', e => { project.dependencies[el.dataset.depVer].versionRange = e.target.value.trim(); renderInspector(); persistProject(); }));
    pane.querySelectorAll('[data-dep-ord]').forEach(el => el.addEventListener('change', e => { project.dependencies[el.dataset.depOrd].ordering = e.target.value; renderInspector(); persistProject(); }));
    pane.querySelectorAll('[data-dep-del]').forEach(el => el.addEventListener('click', () => { project.dependencies.splice(Number(el.dataset.depDel), 1); renderAll(); }));
  }

  function renderTableEditor(pane, tbl) {
    if (!tbl) return;
    const fullTbl = `mod_${project.modId}_${tbl.name}`;
    pane.innerHTML = `
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
          <h2 style="margin:0;">🗄️ SQLite 数据表：<code>${esc(fullTbl)}</code></h2>
          <button class="btn btn-danger btn-sm" id="btnDelTable">删除此表</button>
        </div>
        <div class="field">
          <label>表短名（系统自动加上前缀 <code>mod_${esc(project.modId)}_</code>）</label>
          <input id="tName" value="${esc(tbl.name)}">
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin:14px 0 8px;">
          <h3 style="margin:0;">字段列表</h3>
          <button class="btn btn-sm" id="btnAddCol">+ 添加列</button>
        </div>
        ${(tbl.columns || []).map((c, i) => `
          <div style="display:grid;grid-template-columns:1fr 2fr auto;gap:8px;margin-bottom:8px;align-items:center;">
            <input class="col-name" data-i="${i}" value="${esc(c.name)}" placeholder="列名" style="background:#0f172a;border:1px solid #334155;border-radius:8px;padding:7px 10px;color:#fff;font-size:12px;">
            <input class="col-type" data-i="${i}" value="${esc(c.type)}" placeholder="SQLite 类型与约束" style="background:#0f172a;border:1px solid #334155;border-radius:8px;padding:7px 10px;color:#fff;font-size:12px;font-family:monospace;">
            <button class="btn btn-danger btn-sm col-del" data-i="${i}">删</button>
          </div>
        `).join('')}
      </div>
    `;
    document.getElementById('tName').addEventListener('input', e => { tbl.name = e.target.value.trim(); renderSidebar(); renderInspector(); persistProject(); });
    document.getElementById('btnDelTable').addEventListener('click', () => { project.tables.splice(selection.index, 1); selection = { kind: 'meta', index: 0 }; renderAll(); });
    document.getElementById('btnAddCol').addEventListener('click', () => { tbl.columns.push({ name: `col_${tbl.columns.length + 1}`, type: "TEXT DEFAULT ''" }); renderAll(); });
    pane.querySelectorAll('.col-name').forEach(el => el.addEventListener('input', e => { tbl.columns[el.dataset.i].name = e.target.value.trim(); renderInspector(); persistProject(); }));
    pane.querySelectorAll('.col-type').forEach(el => el.addEventListener('input', e => { tbl.columns[el.dataset.i].type = e.target.value; renderInspector(); persistProject(); }));
    pane.querySelectorAll('.col-del').forEach(el => el.addEventListener('click', () => { tbl.columns.splice(Number(el.dataset.i), 1); renderAll(); }));
  }

  function renderProcedureCanvas(blocks, scope) {
    const available = Compiler.BLOCK_CATALOG.filter(b => b.scope === 'both' || b.scope === scope);
    const paletteHtml = available.map(b =>
      `<button class="palette-btn pal-${b.color}" data-add-block="${b.type}">+ ${esc(b.label)}</button>`
    ).join('');

    const cardsHtml = (blocks || []).map((b, idx) => {
      const meta = Compiler.BLOCK_CATALOG.find(x => x.type === b.type) || { label: b.type, color: 'slate' };
      return `
        <div class="block-card blk-${meta.color}" data-bidx="${idx}">
          <div class="block-head">
            <span>${idx + 1}. ${esc(meta.label)}</span>
            <div style="display:flex;gap:4px;">
              <button class="btn btn-sm" data-bup="${idx}" ${idx === 0 ? 'disabled' : ''}>↑</button>
              <button class="btn btn-sm" data-bdown="${idx}" ${idx === blocks.length - 1 ? 'disabled' : ''}>↓</button>
              <button class="btn btn-danger btn-sm" data-bdel="${idx}">删</button>
            </div>
          </div>
          ${renderBlockFields(b, idx)}
        </div>
      `;
    }).join('') || '<div style="font-size:12px;color:#64748b;padding:12px;border:1px dashed #334155;border-radius:10px;text-align:center;">点击上方彩色积木块来编排执行逻辑</div>';

    return `
      <div class="card">
        <h3>🧱 可视化积木流程编排（MCreator Procedure 风格）</h3>
        <div class="palette">${paletteHtml}</div>
        <div>${cardsHtml}</div>
      </div>
    `;
  }

  function renderBlockFields(b, idx) {
    const p = b.params || {};
    const inp = (key, label, val, wide) =>
      `<div class="field" style="margin-bottom:6px;${wide ? 'grid-column:1/-1;' : ''}">
        <label>${esc(label)}</label>
        <input data-bk="${idx}" data-key="${key}" value="${esc(val ?? '')}">
      </div>`;

    if (b.type === 'validate_field') {
      return `<div class="grid-3">${inp('field', '请求体字段名 (req.body.?)', p.field)}${inp('maxLen', '最大长度', p.maxLen)}${inp('errorMsg', '错误提示文案', p.errorMsg)}</div>`;
    }
    if (b.type === 'cond_cancel_event') {
      return `<div class="grid-2">${inp('field', '事件字段 (event.?)', p.field)}${inp('op', '比较符 (== != < <= > >= includes)', p.op)}${inp('value', '比较值', p.value)}${inp('reason', '拦截原因文案', p.reason)}</div>`;
    }
    if (b.type === 'db_select') {
      return `<div class="grid-2">${inp('table', '表短名', p.table)}${inp('varName', '结果存入 vars.?', p.varName)}${inp('orderBy', '排序 (如 id DESC)', p.orderBy)}${inp('limit', '最大条数', p.limit)}</div>`;
    }
    if (b.type === 'db_insert') {
      const rawMap = (p.mappings || []).map(m => `${m.column}=${m.expr}`).join('\n');
      return `
        <div class="grid-2">${inp('table', '表短名', p.table)}${inp('varName', '新行存入 vars.?', p.varName)}</div>
        <div class="field" style="margin-bottom:0;">
          <label>列赋值映射（每行一条：列名=JS表达式，例如 user_id=req.user.id）</label>
          <textarea rows="3" data-bk-map="${idx}">${esc(rawMap)}</textarea>
        </div>
      `;
    }
    if (b.type === 'db_delete') {
      return `<div class="grid-2">${inp('table', '表短名', p.table)}${inp('idExpr', 'ID 表达式', p.idExpr)}</div>`;
    }
    if (b.type === 'db_count') {
      return `<div class="grid-2">${inp('table', '表短名', p.table)}${inp('varName', '结果存入 vars.?', p.varName)}</div>`;
    }
    if (b.type === 'service_notify') {
      return `<div class="grid-3">${inp('userIdExpr', '目标用户 ID 表达式', p.userIdExpr)}${inp('title', '通知标题', p.title)}${inp('content', '通知内容', p.content)}</div>`;
    }
    if (b.type === 'log_info') {
      return `<div class="grid-2">${inp('messageExpr', '日志内容 JS 表达式', p.messageExpr, true)}</div>`;
    }
    if (b.type === 'http_json') {
      return `<div class="grid-2">${inp('status', 'HTTP 状态码', p.status)}${inp('payloadExpr', '返回 JSON 表达式', p.payloadExpr)}</div>`;
    }
    if (b.type === 'custom_js') {
      return `<div class="field" style="margin-bottom:0;"><label>自定义 JS 代码</label><textarea rows="4" data-bk-code="${idx}">${esc(p.code || '')}</textarea></div>`;
    }
    return '';
  }

  function bindProcedureCanvas(pane, blocks) {
    pane.querySelectorAll('[data-add-block]').forEach(btn => {
      btn.addEventListener('click', () => {
        const meta = Compiler.BLOCK_CATALOG.find(x => x.type === btn.dataset.addBlock);
        blocks.push({ type: meta.type, params: JSON.parse(JSON.stringify(meta.defaults)) });
        renderAll();
      });
    });
    pane.querySelectorAll('[data-bup]').forEach(btn => {
      btn.addEventListener('click', () => {
        const i = Number(btn.dataset.bup);
        if (i > 0) { const tmp = blocks[i - 1]; blocks[i - 1] = blocks[i]; blocks[i] = tmp; renderAll(); }
      });
    });
    pane.querySelectorAll('[data-bdown]').forEach(btn => {
      btn.addEventListener('click', () => {
        const i = Number(btn.dataset.bdown);
        if (i < blocks.length - 1) { const tmp = blocks[i + 1]; blocks[i + 1] = blocks[i]; blocks[i] = tmp; renderAll(); }
      });
    });
    pane.querySelectorAll('[data-bdel]').forEach(btn => {
      btn.addEventListener('click', () => {
        blocks.splice(Number(btn.dataset.bdel), 1);
        renderAll();
      });
    });
    pane.querySelectorAll('[data-bk]').forEach(el => {
      el.addEventListener('input', e => {
        const b = blocks[Number(el.dataset.bk)];
        if (b) { b.params[el.dataset.key] = e.target.value; renderInspector(); persistProject(); }
      });
    });
    pane.querySelectorAll('[data-bk-code]').forEach(el => {
      el.addEventListener('input', e => {
        const b = blocks[Number(el.dataset.bkCode)];
        if (b) { b.params.code = e.target.value; renderInspector(); persistProject(); }
      });
    });
    pane.querySelectorAll('[data-bk-map]').forEach(el => {
      el.addEventListener('input', e => {
        const b = blocks[Number(el.dataset.bkMap)];
        if (b) {
          b.params.mappings = e.target.value.split('\n').map(l => l.trim()).filter(Boolean).map(l => {
            const eq = l.indexOf('=');
            return eq > 0 ? { column: l.slice(0, eq).trim(), expr: l.slice(eq + 1).trim() } : null;
          }).filter(Boolean);
          renderInspector();
          persistProject();
        }
      });
    });
  }

  function renderRouteEditor(pane, route) {
    if (!route) return;
    pane.innerHTML = `
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
          <h2 style="margin:0;">🔌 后端接口：<code>/api/v1/mods/${esc(project.modId)}${esc(route.path)}</code></h2>
          <button class="btn btn-danger btn-sm" id="btnDelRoute">删除接口</button>
        </div>
        <div class="grid-3">
          <div class="field"><label>注册标识 ID</label><input id="rId" value="${esc(route.id)}"></div>
          <div class="field">
            <label>HTTP 方法</label>
            <select id="rMethod">${['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map(m => `<option ${route.method === m ? 'selected' : ''}>${m}</option>`).join('')}</select>
          </div>
          <div class="field"><label>相对路径（须以 / 开头）</label><input id="rPath" value="${esc(route.path)}"></div>
        </div>
        <div class="grid-2">
          <div class="field">
            <label>登录认证策略</label>
            <select id="rAuth">
              <option value="none" ${route.auth === 'none' ? 'selected' : ''}>公开 (none)</option>
              <option value="optional" ${route.auth === 'optional' ? 'selected' : ''}>可选登录 (optional)</option>
              <option value="required" ${route.auth === 'required' ? 'selected' : ''}>必须登录 (required)</option>
            </select>
          </div>
          <div class="field"><label>所需权限（留空不限；可填本 Mod 权限 action 或全局权限键）</label><input id="rPerm" value="${esc(route.permission || '')}" placeholder="如 delete 或 problem.edit"></div>
        </div>
      </div>
      ${renderProcedureCanvas(route.blocks, 'route')}
    `;
    document.getElementById('rId').addEventListener('input', e => { route.id = e.target.value.trim(); renderInspector(); persistProject(); });
    document.getElementById('rMethod').addEventListener('change', e => { route.method = e.target.value; renderSidebar(); renderInspector(); persistProject(); });
    document.getElementById('rPath').addEventListener('input', e => { route.path = e.target.value.trim(); renderSidebar(); renderInspector(); persistProject(); });
    document.getElementById('rAuth').addEventListener('change', e => { route.auth = e.target.value; renderInspector(); persistProject(); });
    document.getElementById('rPerm').addEventListener('input', e => { route.permission = e.target.value.trim(); renderInspector(); persistProject(); });
    document.getElementById('btnDelRoute').addEventListener('click', () => { project.routes.splice(selection.index, 1); selection = { kind: 'meta', index: 0 }; renderAll(); });
    bindProcedureCanvas(pane, route.blocks);
  }

  function renderHookEditor(pane, hook) {
    if (!hook) return;
    const curEv = Compiler.CORE_EVENTS.find(e => e.key === hook.event);
    pane.innerHTML = `
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
          <h2 style="margin:0;">⚡ 后端事件钩子（EventBus）</h2>
          <button class="btn btn-danger btn-sm" id="btnDelHook">删除钩子</button>
        </div>
        <div class="grid-3">
          <div class="field"><label>钩子标识 ID</label><input id="hId" value="${esc(hook.id)}"></div>
          <div class="field"><label>显示名称</label><input id="hName" value="${esc(hook.name || '')}"></div>
          <div class="field">
            <label>NeoForge 优先级</label>
            <select id="hPrio">${['HIGHEST', 'HIGH', 'NORMAL', 'LOW', 'LOWEST'].map(p => `<option ${hook.priority === p ? 'selected' : ''}>${p}</option>`).join('')}</select>
          </div>
        </div>
        <div class="field">
          <label>监听的 NoldOJ 核心事件</label>
          <select id="hEvent">${Compiler.CORE_EVENTS.map(ev => `<option value="${ev.key}" ${hook.event === ev.key ? 'selected' : ''}>${esc(ev.label)}</option>`).join('')}</select>
        </div>
        <div style="font-size:11.5px;color:#94a3b8;">
          可用事件字段：<code>${esc(curEv ? curEv.fields : '')}</code>
          ${curEv && curEv.cancelable ? ' · <span style="color:#fcd34d;">支持 event.setCanceled(true, 原因) 拦截</span>' : ''}
        </div>
      </div>
      ${renderProcedureCanvas(hook.blocks, 'hook')}
    `;
    document.getElementById('hId').addEventListener('input', e => { hook.id = e.target.value.trim(); renderInspector(); persistProject(); });
    document.getElementById('hName').addEventListener('input', e => { hook.name = e.target.value; renderSidebar(); persistProject(); });
    document.getElementById('hPrio').addEventListener('change', e => { hook.priority = e.target.value; renderSidebar(); renderInspector(); persistProject(); });
    document.getElementById('hEvent').addEventListener('change', e => { hook.event = e.target.value; renderAll(); });
    document.getElementById('btnDelHook').addEventListener('click', () => { project.hooks.splice(selection.index, 1); selection = { kind: 'meta', index: 0 }; renderAll(); });
    bindProcedureCanvas(pane, hook.blocks);
  }

  function renderPageEditor(pane, pg) {
    if (!pg) return;
    pane.innerHTML = `
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
          <h2 style="margin:0;">📄 前端页面：<code>/mods/${esc(project.modId)}/${esc(pg.path)}</code></h2>
          <button class="btn btn-danger btn-sm" id="btnDelPage">删除页面</button>
        </div>
        <div class="grid-3">
          <div class="field"><label>文件名 (.html)</label><input id="pgPath" value="${esc(pg.path)}"></div>
          <div class="field"><label>页面标题</label><input id="pgTitle" value="${esc(pg.title || '')}"></div>
          <div class="field">
            <label>编辑模式</label>
            <select id="pgMode">
              <option value="visual" ${pg.mode !== 'custom' ? 'selected' : ''}>可视化组件生成</option>
              <option value="custom" ${pg.mode === 'custom' ? 'selected' : ''}>自定义完整 HTML</option>
            </select>
          </div>
        </div>
        ${pg.mode === 'custom' ? `
          <div class="field">
            <label>自定义 HTML 源码（服务会自动注入 CSP nonce 与 window.NOLDOJ_MOD）</label>
            <textarea id="pgCustom" rows="16">${esc(pg.customHtml || Compiler.compileFrontendPage(project, { ...pg, mode: 'visual' }))}</textarea>
          </div>
        ` : `
          <div class="field"><label>副标题描述</label><input id="pgSub" value="${esc(pg.subtitle || '')}"></div>
          <div class="grid-2">
            <div class="field"><label>绑定数据列表接口（GET，如 /records，留空不展示列表）</label><input id="pgListEp" value="${esc(pg.listEndpoint || '')}"></div>
            <div class="field"><label>绑定提交表单接口（POST，如 /records，留空不展示表单）</label><input id="pgPostEp" value="${esc(pg.postEndpoint || '')}"></div>
          </div>
          <div class="grid-3">
            <div class="field"><label>表单提交字段名</label><input id="pgPostField" value="${esc(pg.postField || 'content')}"></div>
            <div class="field"><label>列表主显示字段</label><input id="pgDispField" value="${esc(pg.displayField || 'content')}"></div>
            <div class="field"><label>列表辅助字段</label><input id="pgMetaField" value="${esc(pg.metaField || 'created_at')}"></div>
          </div>
        `}
      </div>
    `;
    document.getElementById('pgPath').addEventListener('input', e => { pg.path = e.target.value.trim(); pg.id = pg.path.replace(/\.html$/, ''); renderSidebar(); renderInspector(); persistProject(); });
    document.getElementById('pgTitle').addEventListener('input', e => { pg.title = e.target.value; renderInspector(); persistProject(); });
    document.getElementById('pgMode').addEventListener('change', e => {
      pg.mode = e.target.value;
      if (pg.mode === 'custom' && !pg.customHtml) pg.customHtml = Compiler.compileFrontendPage(project, { ...pg, mode: 'visual' });
      renderAll();
    });
    if (pg.mode === 'custom') {
      document.getElementById('pgCustom').addEventListener('input', e => { pg.customHtml = e.target.value; renderInspector(); persistProject(); });
    } else {
      document.getElementById('pgSub').addEventListener('input', e => { pg.subtitle = e.target.value; renderInspector(); persistProject(); });
      document.getElementById('pgListEp').addEventListener('input', e => { pg.listEndpoint = e.target.value.trim(); renderInspector(); persistProject(); });
      document.getElementById('pgPostEp').addEventListener('input', e => { pg.postEndpoint = e.target.value.trim(); renderInspector(); persistProject(); });
      document.getElementById('pgPostField').addEventListener('input', e => { pg.postField = e.target.value.trim(); renderInspector(); persistProject(); });
      document.getElementById('pgDispField').addEventListener('input', e => { pg.displayField = e.target.value.trim(); renderInspector(); persistProject(); });
      document.getElementById('pgMetaField').addEventListener('input', e => { pg.metaField = e.target.value.trim(); renderInspector(); persistProject(); });
    }
    document.getElementById('btnDelPage').addEventListener('click', () => { project.pages.splice(selection.index, 1); selection = { kind: 'meta', index: 0 }; renderAll(); });
  }

  function renderNavEditor(pane, nav) {
    if (!nav) return;
    pane.innerHTML = `
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
          <h2 style="margin:0;">🧭 顶部导航栏入口：<code>${esc(nav.label)}</code></h2>
          <button class="btn btn-danger btn-sm" id="btnDelNav">删除导航</button>
        </div>
        <div class="grid-2">
          <div class="field"><label>唯一标识 ID</label><input id="nId" value="${esc(nav.id)}"></div>
          <div class="field"><label>导航显示文字</label><input id="nLabel" value="${esc(nav.label)}"></div>
          <div class="field"><label>目标前端页面（自动映射到 /mods/${esc(project.modId)}/?）</label><input id="nPage" value="${esc(nav.page || 'index.html')}"></div>
          <div class="field"><label>排序权重 (越小越靠前)</label><input id="nOrder" type="number" value="${Number(nav.order) || 100}"></div>
          <div class="field"><label>可见所需权限（可选）</label><input id="nPerm" value="${esc(nav.permission || '')}" placeholder="留空所有人可见"></div>
          <div class="field"><label>仅登录可见</label><select id="nAuth"><option value="0" ${!nav.requiresAuth ? 'selected' : ''}>否</option><option value="1" ${nav.requiresAuth ? 'selected' : ''}>是</option></select></div>
        </div>
      </div>
    `;
    document.getElementById('nId').addEventListener('input', e => { nav.id = e.target.value.trim(); renderInspector(); persistProject(); });
    document.getElementById('nLabel').addEventListener('input', e => { nav.label = e.target.value; renderSidebar(); renderInspector(); persistProject(); });
    document.getElementById('nPage').addEventListener('input', e => { nav.page = e.target.value.trim(); renderInspector(); persistProject(); });
    document.getElementById('nOrder').addEventListener('input', e => { nav.order = parseInt(e.target.value, 10) || 100; renderSidebar(); renderInspector(); persistProject(); });
    document.getElementById('nPerm').addEventListener('input', e => { nav.permission = e.target.value.trim(); renderInspector(); persistProject(); });
    document.getElementById('nAuth').addEventListener('change', e => { nav.requiresAuth = e.target.value === '1'; renderInspector(); persistProject(); });
    document.getElementById('btnDelNav').addEventListener('click', () => { project.navItems.splice(selection.index, 1); selection = { kind: 'meta', index: 0 }; renderAll(); });
  }

  function renderPermEditor(pane, perm) {
    if (!perm) return;
    pane.innerHTML = `
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
          <h2 style="margin:0;">🔐 命名空间权限：<code>mod:${esc(project.modId)}:${esc(perm.action)}</code></h2>
          <button class="btn btn-danger btn-sm" id="btnDelPerm">删除权限</button>
        </div>
        <div class="grid-2">
          <div class="field"><label>动作标识 (action)</label><input id="pAction" value="${esc(perm.action)}"></div>
          <div class="field"><label>中文名称</label><input id="pName" value="${esc(perm.name || '')}"></div>
        </div>
        <div class="field"><label>权限说明</label><input id="pDesc" value="${esc(perm.description || '')}"></div>
        <div class="field">
          <label>默认开启的内置预设</label>
          <div style="display:flex;gap:14px;font-size:12.5px;">
            ${['user', 'teacher', 'admin', 'su'].map(pr => `
              <label style="display:flex;align-items:center;gap:5px;color:#e2e8f0;">
                <input type="checkbox" class="p-preset" value="${pr}" ${(perm.defaultPresets || []).includes(pr) ? 'checked' : ''}> ${pr}
              </label>
            `).join('')}
          </div>
        </div>
      </div>
    `;
    document.getElementById('pAction').addEventListener('input', e => { perm.action = e.target.value.trim(); renderSidebar(); renderInspector(); persistProject(); });
    document.getElementById('pName').addEventListener('input', e => { perm.name = e.target.value; renderSidebar(); renderInspector(); persistProject(); });
    document.getElementById('pDesc').addEventListener('input', e => { perm.description = e.target.value; renderInspector(); persistProject(); });
    pane.querySelectorAll('.p-preset').forEach(cb => cb.addEventListener('change', () => {
      perm.defaultPresets = Array.from(pane.querySelectorAll('.p-preset:checked')).map(x => x.value);
      renderInspector(); persistProject();
    }));
    document.getElementById('btnDelPerm').addEventListener('click', () => { project.permissions.splice(selection.index, 1); selection = { kind: 'meta', index: 0 }; renderAll(); });
  }

  // ── 右侧实时编译代码与校验面板 ──
  function renderInspector() {
    const compiled = Compiler.compileProject(project);
    const tabsEl = document.getElementById('inspectorTabs');
    if (!compiled.files.some(f => f.path === activePreviewFile)) {
      activePreviewFile = compiled.files[0].path;
    }
    tabsEl.innerHTML = compiled.files.map(f =>
      `<button class="itab${f.path === activePreviewFile ? ' active' : ''}" data-file="${esc(f.path)}">${esc(f.path)}</button>`
    ).join('');
    tabsEl.querySelectorAll('.itab').forEach(btn => {
      btn.addEventListener('click', () => { activePreviewFile = btn.dataset.file; renderInspector(); });
    });

    const cur = compiled.files.find(f => f.path === activePreviewFile);
    document.getElementById('codePreview').textContent = cur ? cur.content : '';

    const diag = document.getElementById('diagBox');
    if (compiled.validation.ok && compiled.validation.issues.length === 0) {
      diag.innerHTML = `<div class="diag-ok">✓ 命名空间与结构校验全部通过（可随时导出 .nmod）</div>`;
    } else {
      diag.innerHTML = compiled.validation.issues.map(i =>
        `<div class="${i.severity === 'error' ? 'diag-err' : 'diag-warn'}">${i.severity === 'error' ? '✖' : '⚠'} ${esc(i.message)}</div>`
      ).join('');
    }
  }

  // ── 顶部工具栏事件 ──
  document.getElementById('templateSelect').addEventListener('change', (e) => {
    if (!e.target.value) return;
    project = Templates.cloneTemplate(e.target.value);
    selection = { kind: 'meta', index: 0 };
    e.target.value = '';
    renderAll();
    showToast(`已载入模板：${project.name}`);
  });

  document.getElementById('btnSaveJson').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${project.modId || 'mod'}.studio.json`;
    a.click();
    showToast('已导出工程 JSON');
  });

  document.getElementById('btnImportJson').addEventListener('click', () => document.getElementById('importJsonInput').click());
  document.getElementById('importJsonInput').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      project = JSON.parse(await file.text());
      selection = { kind: 'meta', index: 0 };
      renderAll();
      showToast(`已导入工程：${project.name || project.modId}`);
    } catch (err) {
      showToast('导入失败：' + err.message);
    } finally { e.target.value = ''; }
  });

  document.getElementById('btnExportNmod').addEventListener('click', () => {
    const compiled = Compiler.compileProject(project);
    if (!compiled.validation.ok) {
      showToast('校验未通过，请先修复右下角红色错误项');
      return;
    }
    const zipBytes = Zip.buildZipBytes(compiled.files);
    const blob = new Blob([zipBytes], { type: 'application/zip' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${project.modId}-${project.version || '1.0.0'}.nmod`;
    a.click();
    showToast(`已导出 ${a.download}（${compiled.files.length} 个文件，${zipBytes.length} 字节）`);
  });

  const deployModal = document.getElementById('deployModal');
  document.getElementById('btnOpenDeploy').addEventListener('click', () => deployModal.classList.add('open'));
  document.getElementById('btnCloseDeploy').addEventListener('click', () => deployModal.classList.remove('open'));
  document.getElementById('btnDoDeploy').addEventListener('click', async () => {
    const compiled = Compiler.compileProject(project);
    if (!compiled.validation.ok) { showToast('请先修复右下角校验错误'); return; }
    const url = document.getElementById('deployUrl').value.trim().replace(/\/+$/, '');
    const token = document.getElementById('deployToken').value.trim();
    if (!url || !token) { showToast('请填写 NoldOJ 地址和令牌'); return; }
    try {
      const zipBytes = Zip.buildZipBytes(compiled.files);
      const fd = new FormData();
      fd.append('file', new Blob([zipBytes], { type: 'application/zip' }), `${project.modId}-${project.version}.nmod`);
      const res = await fetch(`${url}/api/v1/mods/upload`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: fd
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || `HTTP ${res.status}`);
      deployModal.classList.remove('open');
      showToast(`🎉 已热部署到 ${url}（Mod: ${data.mod?.name || project.modId}）`);
    } catch (err) {
      showToast('推送失败：' + err.message);
    }
  });

  renderAll();
})();
