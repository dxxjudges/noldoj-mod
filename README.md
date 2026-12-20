# NoldOJ Mod Studio（类 MCreator Web 可视化 Mod 制作器）

分支：`studio`（仓库：`dxxjudges/noldoj-mod`）

面向 NoldOJ 内置 Mod 系统（NeoForge 风格 + 强制独立命名空间隔离）的零依赖 Web 可视化制作器。

## 核心能力

- **类 MCreator 元素工作区**：一站式可视化创建与编辑 Mod 基本信息、前置依赖（`BEFORE`/`AFTER`）、SQLite 命名空间表（自动前缀 `mod_<modId>_*`）、后端 API 接口（`/api/v1/mods/<modId>/*`）、后端 EventBus 事件钩子、前端页面（`/mods/<modId>/*.html`）、顶部导航栏入口、以及命名空间细粒度权限（`mod:<modId>:*`）。
- **积木式流程编排器（Procedure Blocks）**：无需手写底层样板代码，直接拼装条件校验、可取消事件拦截（`setCanceled`）、SQLite 增删查统计、站内通知、日志与 JSON 响应积木；同时也支持插入高级自定义 JS 代码块。
- **实时代码预览与命名空间校验**：右侧实时展示生成的 `noldoj.mod.json`、`backend/index.js` 和 `frontend/*.html`，并实时拦截非法命名空间、表名和路径穿越。
- **开箱即用模板**：内置「每日签到墙（全功能）」「提交规范护盾（可取消钩子）」「空白 Mod」模板。
- **纯前端导出 `.nmod` 与一键热部署**：浏览器内零依赖直接打包标准 `.nmod` 安装包下载，也可填写 NoldOJ 地址和令牌一键推送安装并热生效。

## 运行与测试

```bash
# 运行单元测试
npm test

# 启动本地 Web 服务（默认 http://localhost:4173）
npm start
```

也可以直接用浏览器打开 `public/index.html` 离线使用。

## 许可证

本项目基于 [MIT License](LICENSE) 开源，版权归 NoldOJ 维护者所有。

你可以在保留版权声明与许可声明的前提下，自由使用、修改和分发本项目的代码与文档。
