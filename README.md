# NoldOJ Mod Dev（VSCode 插件）

分支：`vscode-extension`（仓库：`dxxjudges/noldoj-mod`）

为 NoldOJ 内置 Mod 系统（NeoForge 风格 + 强制独立命名空间隔离）提供完整的 VSCode 开发体验。

## 功能特性

- **JSON Schema 自动补全与校验**：打开 `noldoj.mod.json` 自动启用字段提示、命名空间正则检查与结构校验；
- **NeoForge 风格代码片段**：输入 `noldoj-mod-init`、`noldoj-route`、`noldoj-hook`、`noldoj-table`、`noldoj-permission` 一键展开；
- **SDK 补全与悬浮文档**：输入 `mod.` 或 `noldoj:` 自动提示事件名与 SDK 方法文档；
- **实时命名空间与 SQL 诊断**：保存文件时自动校验 `namespace === modId`、保留命名空间、页面路径安全，以及扫描 `backend/*.js` 中越权访问非 `mod_<modId>_*` 表的 SQL；
- **脚手架与快速添加元素**：命令面板支持创建 JSON 或 NeoForge `META-INF/noldoj.mods.toml` 清单 Mod，及快速添加表/页面/导航/权限；
- **一键打包 `.nmod` 与直传热部署**：零依赖直接打包标准 `.nmod` 安装包，并可配置 `noldojMod.serverUrl` + `noldojMod.token` 一键上传到运行中的 NoldOJ 热加载。

## 本地运行与测试

```bash
npm test
```

在 VSCode 中打开本目录，按 `F5` 即可启动插件调试窗口（Extension Development Host）；打包 `.vsix` 安装包可执行 `npm run package-vsix`。

## 许可证

本项目基于 [MIT License](LICENSE) 开源，版权归 NoldOJ 维护者所有。

你可以在保留版权声明与许可声明的前提下，自由使用、修改和分发本项目的代码与文档。
