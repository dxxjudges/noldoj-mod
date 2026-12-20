# noldoj-mod

NoldOJ 内置 Mod 系统（NeoForge 风格、强制独立命名空间隔离、支持方法/源码/字节流可逆 Mixin 注入）的官方配套开发工具集与 SDK 文档仓库。

- **Mod 中心与自动镜像下载站**：https://nojmod.dxxj.de5.net/
- **在线 Mod SDK 开发文档**：https://nojmod.dxxj.de5.net/sdk/（源文件：[docs/sdk/sdk.md](docs/sdk/sdk.md)）
- **GitHub Releases 下载**：https://github.com/dxxjudges/noldoj-mod/releases
- **NoldOJ 主站官网**：https://nold.dxxj.de5.net/

## 分支说明

| 分支 | 内容 | 说明 |
| --- | --- | --- |
| `main` | **Mod 中心官网与 SDK 文档（`docs/`）** | 托管 GitHub Pages（`nojmod.dxxj.de5.net`），提供 VSCode 插件 / Mod Studio / 起步模板的自动测速镜像下载与实时渲染的 SDK 文档。 |
| `studio` | **NoldOJ Mod Studio（类 MCreator Web 制作器）** | 浏览器内可视化管理 Mod 元素（SQLite 表、后端接口、事件钩子、前端页面、导航栏、命名空间权限），带积木式流程编排器、代码实时预览、命名空间静态校验、一键导出 `.nmod` 安装包及直连推送安装。 |
| `vscode-extension` | **NoldOJ Mod Dev（VSCode 插件）** | 提供 `noldoj.mod.json` JSON Schema 补全与校验、NeoForge 风格代码片段、实时命名空间与跨表 SQL 诊断、Mod 脚手架创建、一键打包 `.nmod` 与直传部署到 NoldOJ 服务器。 |

## NoldOJ Mod 命名空间与 Mixin 速览

每个 Mod 必须声明全局唯一且合法的 `modId`（`/^[a-z][a-z0-9_]{1,31}$/`，且 `namespace === modId`）：

- **后端 API**：`/api/v1/mods/<modId>/*`
- **前端页面与资源**：`/mods/<modId>/*`（HTML 自动注入 CSP nonce 与 `window.NOLDOJ_MOD`）
- **SQLite 数据表**：强制前缀 `mod_<modId>_*`（跨表访问核心表或其他 Mod 表会被 `ScopedDB` 拦截）
- **细粒度权限**：`mod:<modId>:<action>`（自动接入 NoldOJ 细化权限管理目录）
- **核心事件总线**：`noldoj:judge.after_finish`、`noldoj:submission.before_create`、`noldoj:user.before_login` 等 15 项核心事件
- **Mixin 注入引擎**：支持 `method`（方法切面 + `CallbackInfo`）、`code`（后端 `.js` 与前端 `.html`/`.js`/`.css` 内存注入）、`bytes`（原始 `Buffer` 字节流补丁，覆盖后端模块、前端资源与 `http:*` 响应），热禁/卸载自动回滚，不修改磁盘源文件。

完整接口参考、代码示例与双源模组商店 `registry.json` 规范请查阅 **[Mod SDK 开发文档](https://nojmod.dxxj.de5.net/sdk/)**。

## 许可证

本项目（含 `main`、`studio`、`vscode-extension` 三个分支）基于 [MIT License](LICENSE) 开源，版权归 NoldOJ 维护者所有。

你可以在保留版权声明与许可声明的前提下，自由使用、修改和分发本项目的代码与文档。
