# noldoj-mod

NoldOJ 内置 Mod 系统（NeoForge 风格、强制独立命名空间隔离）的官方配套开发工具集。

## 分支说明

本仓库通过不同分支分别维护两套配套工具：

| 分支 | 工具 | 说明 |
|---|---|---|
| `studio` | **NoldOJ Mod Studio（类 MCreator Web 制作器）** | 浏览器内可视化管理 Mod 元素（SQLite 表、后端接口、后端事件钩子、前端页面、导航栏、命名空间权限），带积木式流程编排器、代码实时预览、命名空间静态校验、一键导出 `.nmod` 安装包及直连推送安装。 |
| `vscode-extension` | **NoldOJ Mod Dev（VSCode 插件）** | 提供 `noldoj.mod.json` JSON Schema 补全与校验、NeoForge 风格代码片段、实时命名空间与跨表 SQL 诊断、Mod 脚手架创建、一键打包 `.nmod` 与直传部署到 NoldOJ 服务器。 |

## NoldOJ Mod 命名空间规范速览

每个 Mod 必须声明全局唯一且合法的 `modId`（`/^[a-z][a-z0-9_]{1,31}$/`，且 `namespace === modId`）：

- **后端 API**：`/api/v1/mods/<modId>/*`
- **前端页面与资源**：`/mods/<modId>/*`（HTML 自动注入 CSP nonce 与 `window.NOLDOJ_MOD`）
- **SQLite 数据表**：强制前缀 `mod_<modId>_*`（跨表访问核心表或其他 Mod 表会被 `ScopedDB` 拦截）
- **细粒度权限**：`mod:<modId>:<action>`（自动接入 NoldOJ 细化权限管理目录）
- **核心事件总线**：`noldoj:judge.after_finish`、`noldoj:submission.before_create`、`noldoj:user.before_login` 等
