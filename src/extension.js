// src/extension.js —— NoldOJ Mod Dev VSCode 插件主入口
'use strict';

const fs = require('fs');
const path = require('path');
const vscode = require('vscode');
const { CORE_EVENTS, validateModId, validateModWorkspace } = require('./validator');
const { writeModScaffold } = require('./scaffolder');
const { packageModDirectory, deployModArchive } = require('./packager');

const SDK_HOVER_DOCS = {
  createDeferredRegister: 'NeoForge 风格延迟注册器：`mod.createDeferredRegister("routes" | "tables" | "nav_items" | "pages" | "permissions" | "hooks")`',
  ojEventBus: 'NoldOJ 核心全局事件总线（对应 NeoForge.EVENT_BUS），支持按优先级监听和可取消事件拦截。',
  modEventBus: '当前 Mod 专属生命周期总线（noldoj:register / noldoj:common_setup / noldoj:unload）。',
  tableName: '返回带命名空间前缀的物理 SQLite 表名：`mod_<modId>_<shortName>`。',
  prepare: '命名空间隔离的 SQLite prepare：仅允许访问 `mod_<modId>_*` 表，自动阻断跨表访问与 PRAGMA/ATTACH。',
  exposeApi: '向其他依赖当前 Mod 的模组暴露公共 JS API（对方通过 `mod.services.getModApi(modId)` 获取）。'
};

function getWorkspaceRoot() {
  const folders = vscode.workspace.workspaceFolders;
  return folders && folders.length > 0 ? folders[0].uri.fsPath : null;
}

function activate(context) {
  const diagnostics = vscode.languages.createDiagnosticCollection('noldoj-mod');
  const statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
  statusBar.command = 'noldojMod.validateMod';
  context.subscriptions.push(diagnostics, statusBar);

  function refreshDiagnostics() {
    diagnostics.clear();
    const root = getWorkspaceRoot();
    if (!root) {
      statusBar.hide();
      return;
    }
    const hasManifest = fs.existsSync(path.join(root, 'noldoj.mod.json'))
      || fs.existsSync(path.join(root, 'META-INF', 'noldoj.mods.toml'));
    if (!hasManifest) {
      statusBar.hide();
      return;
    }

    const res = validateModWorkspace(root);
    const byFile = new Map();
    for (const issue of res.issues) {
      const abs = path.join(root, issue.file || 'noldoj.mod.json');
      if (!byFile.has(abs)) byFile.set(abs, []);
      const range = new vscode.Range(issue.line || 0, 0, issue.line || 0, 120);
      const sev = issue.severity === 'error'
        ? vscode.DiagnosticSeverity.Error
        : vscode.DiagnosticSeverity.Warning;
      byFile.get(abs).push(new vscode.Diagnostic(range, issue.message, sev));
    }
    for (const [abs, list] of byFile.entries()) {
      diagnostics.set(vscode.Uri.file(abs), list);
    }

    const modId = res.manifest?.modId || 'invalid';
    const errCount = res.issues.filter(i => i.severity === 'error').length;
    statusBar.text = errCount === 0
      ? `$(package) NoldOJ Mod: ${modId}`
      : `$(error) NoldOJ Mod: ${modId} (${errCount} 错)`;
    statusBar.tooltip = '点击校验 NoldOJ Mod 清单与命名空间';
    statusBar.show();
  }

  // 命令 1: 创建新 Mod 项目脚手架
  context.subscriptions.push(vscode.commands.registerCommand('noldojMod.createMod', async () => {
    const modId = await vscode.window.showInputBox({
      prompt: '输入 Mod ID（即独立命名空间，如 checkin_board）',
      placeHolder: 'my_awesome_mod',
      validateInput: (val) => {
        const c = validateModId(val);
        return c.ok ? null : c.message;
      }
    });
    if (!modId) return;

    const name = await vscode.window.showInputBox({
      prompt: '输入 Mod 显示名称',
      value: modId
    });
    if (!name) return;

    const formatPick = await vscode.window.showQuickPick(
      [
        { label: 'noldoj.mod.json（推荐，支持 JSON Schema 补全）', value: 'json' },
        { label: 'META-INF/noldoj.mods.toml（NeoForge 经典 TOML 风格）', value: 'toml' }
      ],
      { placeHolder: '选择清单格式' }
    );
    if (!formatPick) return;

    const baseDir = getWorkspaceRoot() || (await vscode.window.showOpenDialog({ canSelectFolders: true, canSelectFiles: false }))?.[0]?.fsPath;
    if (!baseDir) return;

    const targetDir = path.join(baseDir, modId);
    const created = writeModScaffold(targetDir, { modId, name, manifestFormat: formatPick.value });
    vscode.window.showInformationMessage(`已创建 NoldOJ Mod "${modId}"（共 ${created.length} 个文件）。`);
    const openFile = path.join(targetDir, created[0]);
    const doc = await vscode.workspace.openTextDocument(openFile);
    await vscode.window.showTextDocument(doc);
    refreshDiagnostics();
  }));

  // 命令 2: 校验清单与命名空间
  context.subscriptions.push(vscode.commands.registerCommand('noldojMod.validateMod', () => {
    const root = getWorkspaceRoot();
    if (!root) return vscode.window.showWarningMessage('请先打开一个 Mod 工作区文件夹。');
    refreshDiagnostics();
    const res = validateModWorkspace(root);
    if (res.ok) {
      vscode.window.showInformationMessage(`NoldOJ Mod "${res.manifest.modId}" 校验通过！命名空间与 SQL 均合规。`);
    } else {
      const count = res.issues.filter(i => i.severity === 'error').length;
      vscode.window.showErrorMessage(`校验发现 ${count} 处错误，请在「问题 (Problems)」面板查看详情。`);
    }
  }));

  // 命令 3: 打包 .nmod
  context.subscriptions.push(vscode.commands.registerCommand('noldojMod.packageMod', () => {
    const root = getWorkspaceRoot();
    if (!root) return vscode.window.showWarningMessage('请先打开一个 Mod 工作区文件夹。');
    try {
      const packed = packageModDirectory(root);
      vscode.window.showInformationMessage(`打包成功：${path.basename(packed.outputPath)}（${packed.fileCount} 文件，${packed.bytes} 字节）`);
    } catch (err) {
      vscode.window.showErrorMessage(err.message || '打包失败');
    }
  }));

  // 命令 4: 打包并部署到 NoldOJ 服务器
  context.subscriptions.push(vscode.commands.registerCommand('noldojMod.deployMod', async () => {
    const root = getWorkspaceRoot();
    if (!root) return vscode.window.showWarningMessage('请先打开一个 Mod 工作区文件夹。');
    const cfg = vscode.workspace.getConfiguration('noldojMod');
    const serverUrl = cfg.get('serverUrl', 'http://localhost:3000');
    const token = cfg.get('token', '');
    try {
      const packed = packageModDirectory(root);
      const result = await deployModArchive(serverUrl, token, packed.buffer, path.basename(packed.outputPath));
      vscode.window.showInformationMessage(`部署成功：${result.mod?.name || packed.modId} 已在 ${serverUrl} 热加载！`);
    } catch (err) {
      vscode.window.showErrorMessage(`部署失败：${err.message}`);
    }
  }));

  // 命令 5: 快速向 noldoj.mod.json 添加新元素
  context.subscriptions.push(vscode.commands.registerCommand('noldojMod.addElement', async () => {
    const root = getWorkspaceRoot();
    const jsonPath = root ? path.join(root, 'noldoj.mod.json') : null;
    if (!jsonPath || !fs.existsSync(jsonPath)) {
      return vscode.window.showWarningMessage('当前工作区根目录未找到 noldoj.mod.json。');
    }
    const kind = await vscode.window.showQuickPick(
      [
        { label: 'SQLite 数据表 (mod_<modId>_*)', value: 'table' },
        { label: '前端页面 (/mods/<modId>/*.html)', value: 'page' },
        { label: '导航栏入口 (navItems)', value: 'nav' },
        { label: '命名空间权限 (mod:<modId>:*)', value: 'perm' }
      ],
      { placeHolder: '选择要添加的 Mod 元素' }
    );
    if (!kind) return;
    const manifest = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    const elemName = await vscode.window.showInputBox({ prompt: '输入元素名称/标识（小写字母与下划线）' });
    if (!elemName) return;

    if (kind.value === 'table') {
      manifest.tables = manifest.tables || [];
      manifest.tables.push({
        name: elemName,
        columns: [
          { name: 'id', type: 'INTEGER PRIMARY KEY AUTOINCREMENT' },
          { name: 'value', type: 'TEXT DEFAULT \'\'' },
          { name: 'created_at', type: "TEXT DEFAULT (datetime('now'))" }
        ]
      });
    } else if (kind.value === 'page') {
      const file = elemName.endsWith('.html') ? elemName : `${elemName}.html`;
      manifest.pages = manifest.pages || [];
      manifest.pages.push({ id: elemName.replace(/\.html$/, ''), path: file, title: elemName });
      const fePath = path.join(root, manifest.frontendDir || 'frontend', file);
      fs.mkdirSync(path.dirname(fePath), { recursive: true });
      if (!fs.existsSync(fePath)) {
        fs.writeFileSync(fePath, `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><title>${elemName}</title><script src="/js/tailwind.js"></script><script src="/js/api.js"></script></head><body class="bg-gray-50 dark:bg-gray-900 min-h-screen"><div id="nav"></div><main class="max-w-4xl mx-auto p-6"><h1 class="text-xl font-bold">${elemName}</h1></main><script>document.getElementById('nav').innerHTML = renderNav('mod:${manifest.modId}');</script></body></html>\n`);
      }
    } else if (kind.value === 'nav') {
      manifest.navItems = manifest.navItems || [];
      manifest.navItems.push({ id: elemName, label: elemName, page: 'index.html', order: 110, requiresAuth: false });
    } else if (kind.value === 'perm') {
      manifest.permissions = manifest.permissions || [];
      manifest.permissions.push({ action: elemName, name: elemName, description: '', defaultPresets: ['admin', 'su'] });
    }
    fs.writeFileSync(jsonPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
    refreshDiagnostics();
    vscode.window.showInformationMessage(`已添加元素 ${elemName} 到 noldoj.mod.json。`);
  }));

  // 自动补全：CORE_EVENTS 与 mod SDK 方法
  context.subscriptions.push(vscode.languages.registerCompletionItemProvider('javascript', {
    provideCompletionItems(document, position) {
      const linePrefix = document.lineAt(position).text.slice(0, position.character);
      if (linePrefix.includes('noldoj:')) {
        return CORE_EVENTS.map(ev => {
          const item = new vscode.CompletionItem(ev.key, vscode.CompletionItemKind.Event);
          item.detail = ev.desc;
          return item;
        });
      }
      if (linePrefix.endsWith('mod.')) {
        return Object.entries(SDK_HOVER_DOCS).map(([k, desc]) => {
          const item = new vscode.CompletionItem(k, vscode.CompletionItemKind.Method);
          item.detail = desc;
          return item;
        });
      }
      return undefined;
    }
  }, '.', ':'));

  // 悬浮文档提示
  context.subscriptions.push(vscode.languages.registerHoverProvider('javascript', {
    provideHover(document, position) {
      const range = document.getWordRangeAtPosition(position, /[a-zA-Z0-9_.:-]+/);
      if (!range) return undefined;
      const word = document.getText(range);
      if (SDK_HOVER_DOCS[word]) {
        return new vscode.Hover(new vscode.MarkdownString(`**NoldOJ Mod SDK**\n\n${SDK_HOVER_DOCS[word]}`));
      }
      const ev = CORE_EVENTS.find(e => e.key === word);
      if (ev) {
        return new vscode.Hover(new vscode.MarkdownString(`**NoldOJ Core Event**: \`${ev.key}\`\n\n${ev.desc}`));
      }
      return undefined;
    }
  }));

  context.subscriptions.push(vscode.workspace.onDidSaveTextDocument(() => refreshDiagnostics()));
  context.subscriptions.push(vscode.workspace.onDidOpenTextDocument(() => refreshDiagnostics()));
  refreshDiagnostics();
}

function deactivate() {}

module.exports = { activate, deactivate };
