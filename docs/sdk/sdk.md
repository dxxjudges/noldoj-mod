# NoldOJ Mod SDK 开发文档

> 适用于 **NoldOJ v3.0.0+** 内置 Mod 系统（NeoForge 风格生命周期 + 强制独立命名空间隔离 + 可逆内存级 Mixin 注入引擎）。
> 本文档覆盖清单规范、后端 `ModContext` SDK、`ScopedDB` 数据隔离、`EventBus` 核心事件、`Mixin` 方法/代码/字节流注入、前端运行时、打包部署与双源模组商店接入规范。

---

## 1. 架构概览与命名空间规范

NoldOJ 的 Mod 系统借鉴了 NeoForge 的分阶段加载和资源定位思想，强制要求每个 Mod 在独立命名空间内运行，确保多 Mod 共存时不冲突、不越权，并支持热重载与卸载回滚。

### 1.1 命名空间强制约束（`modId === namespace`）

每个 Mod 必须拥有全局唯一的 `modId`，且 `namespace` 必须与 `modId` 完全一致：

| 规则项 | 约束说明 |
| --- | --- |
| `modId` 正则 | `/^[a-z][a-z0-9_]{1,31}$/`（小写字母开头，总长度 2–32，仅含小写字母、数字、下划线） |
| 保留命名空间（禁止使用） | `noldoj`、`core`、`system`、`admin`、`auth`、`api`、`mods`、`mod`、`public`、`pages`、`static`、`assets`、`uploads`、`internal`、`default`、`store` |
| 后端 API 挂载点 | `/api/v1/mods/<modId>/*` |
| 前端页面与静态资源 | `/mods/<modId>/*`（HTML 自动注入 CSP `nonce` 与 `window.NOLDOJ_MOD`） |
| SQLite 数据表前缀 | `mod_<modId>_*`（由 `ScopedDB` 强制校验，拦截任何跨表与系统表 SQL） |
| 细粒度权限键 | `mod:<modId>:<action>`（自动注册进后台「权限管理」目录） |
| `ResourceLocation` | `<modId>:<path>`（路径正则 `/^[a-z0-9_./-]{1,128}$/`，禁止 `..`） |

### 1.2 六阶段生命周期

NoldOJ 启动（在 `initDB()` 之后、核心路由挂载之前）或调用 `POST /api/v1/mods/reload` 时，按以下顺序执行：

1. **UNLOAD（热卸载）**：按加载逆序向旧 Mod 派发 `noldoj:unload`，自动移除其全部事件监听器、权限项、Mixin 补丁与 `require.cache`。
2. **DISCOVER（发现）**：扫描项目根目录 `mods/`（或 `NOLDOJ_MODS_DIR` 环境变量指定目录）下的子目录，读取 `noldoj.mod.json` 或 `META-INF/noldoj.mods.toml`，并与数据库中的启用状态和独立配置合并。
3. **RESOLVE（依赖与拓扑排序）**：校验 `noldojVersion` 与各 `dependencies` 版本区间（不满足强制依赖时自动隔离报错），按 `BEFORE` / `AFTER` 执行 Kahn 拓扑排序并检测循环依赖。
4. **CONSTRUCT（构造）**：为每个 Mod 构造专属 `ModContext`，执行入口脚本（支持 `async`）；此时可创建 `DeferredRegister`、监听 `modEventBus` 事件或调用 `exposeApi()`。
5. **REGISTER（注册）**：
   - 自动处理清单中的声明式 `tables`、`permissions`、`pages`、`navItems`、`mixinConfigs`、`mixins`；
   - 在 `modEventBus` 同步派发 `noldoj:register`（命令式注册入口）；
   - 冻结并收集全部 `DeferredRegister`，完成建表、挂载 Express 路由、注册权限、事件钩子与 Mixin。
6. **COMMON_SETUP（通用初始化）**：在 `modEventBus` 异步派发 `noldoj:common_setup`，供 Mod 读取跨 Mod 暴露的 API 或执行启动期数据初始化。

> 任一 Mod 在任意阶段抛错都会自动隔离回滚（清理该 Mod 已注册的事件、权限与 Mixin），不会拖垮主站或其他 Mod。

---

## 2. 目录结构与清单规范

### 2.1 标准 Mod 目录结构

```text
my_mod/
├── noldoj.mod.json            # 清单文件（或改用 META-INF/noldoj.mods.toml）
├── backend/
│   └── index.js               # 后端入口脚本（可选）
├── frontend/
│   ├── index.html             # 前端页面（访问路径 /mods/my_mod/index.html）
│   └── app.js                 # 静态资源（访问路径 /mods/my_mod/app.js）
└── mixins/
    └── my_mod.mixins.json     # 独立 Mixin 配置文件（可选）
```

### 2.2 JSON 清单：`noldoj.mod.json`

```json
{
  "schemaVersion": 1,
  "modId": "checkin_wall",
  "namespace": "checkin_wall",
  "name": "每日签到墙",
  "version": "1.0.0",
  "description": "演示独立表、API、事件钩子、前端页面与 Mixin 的完整 Mod",
  "authors": ["YourName"],
  "license": "MIT",
  "noldojVersion": ">=3.0.0",
  "entry": "backend/index.js",
  "frontendDir": "frontend",
  "dependencies": [
    {
      "modId": "base_lib",
      "versionRange": ">=1.0.0 <2.0.0",
      "mandatory": true,
      "ordering": "AFTER"
    }
  ],
  "permissions": [
    {
      "action": "delete_any",
      "name": "删除任意签到",
      "description": "允许删除任意用户的签到记录",
      "defaultPresets": ["admin", "su"]
    }
  ],
  "navItems": [
    {
      "id": "wall",
      "label": "签到墙",
      "page": "index.html",
      "order": 100,
      "requiresAuth": false,
      "permission": null
    }
  ],
  "pages": [
    {
      "id": "index",
      "path": "index.html",
      "title": "每日签到墙 - NoldOJ"
    }
  ],
  "tables": [
    {
      "name": "records",
      "columns": [
        { "name": "id", "type": "INTEGER PRIMARY KEY AUTOINCREMENT" },
        { "name": "user_id", "type": "INTEGER NOT NULL" },
        { "name": "content", "type": "TEXT NOT NULL" },
        { "name": "created_at", "type": "TEXT DEFAULT (datetime('now'))" }
      ],
      "indexes": [
        { "name": "user_idx", "columns": ["user_id"], "unique": false }
      ]
    }
  ],
  "mixinConfigs": ["mixins/checkin_wall.mixins.json"],
  "mixins": [],
  "defaultConfig": {
    "maxLength": 120,
    "notifyOnAc": true
  }
}
```

#### 清单字段说明

| 字段 | 类型 | 必填 | 默认值 | 说明 |
| --- | --- | --- | --- | --- |
| `schemaVersion` | `number` | 否 | `1` | 清单架构版本 |
| `modId` | `string` | **是** | — | 唯一模组 ID，须匹配 `/^[a-z][a-z0-9_]{1,31}$/` |
| `namespace` | `string` | 否 | 同 `modId` | 若填写，必须与 `modId` 完全相同 |
| `name` | `string` | 否 | 同 `modId` | 展示名称（TOML 中也可写 `displayName`） |
| `version` | `string` | 否 | `"1.0.0"` | 语义化版本号（`major.minor.patch`） |
| `description` | `string` | 否 | `""` | 模组简介 |
| `authors` | `string[]` | 否 | `[]` | 作者列表（也可写单字段 `author`） |
| `license` | `string` | 否 | `"MIT"` | 开源协议 |
| `noldojVersion` | `string` | 否 | `">=2.0.0"` | 要求的 NoldOJ 版本范围（未填时加载器默认 `>=2.0.0`；若使用了 Mixin 等 v3.0.0+ 特性建议显式写 `">=3.0.0"`） |
| `entry` | `string` | 否 | `"backend/index.js"` | 后端入口脚本路径（相对 Mod 根目录） |
| `frontendDir` | `string` | 否 | `"frontend"` | 前端静态资源根目录 |
| `dependencies` | `Dependency[]` | 否 | `[]` | 前置依赖：`modId`、`versionRange`、`mandatory`（默认 `true`）、`ordering`（`AFTER`/`BEFORE`/`NONE`） |
| `permissions` | `PermDef[]` | 否 | `[]` | 声明式权限列表，注册为 `mod:<modId>:<action>` |
| `navItems` | `NavDef[]` | 否 | `[]` | 顶部导航「扩展模组」折叠菜单项 |
| `pages` | `PageDef[]` | 否 | `[]` | 前端页面清单（供管理面板展示直达链接） |
| `tables` | `TableDef[]` | 否 | `[]` | 声明式建表定义（自动创建 `mod_<modId>_<name>`） |
| `mixinConfigs` | `string[]` | 否 | `[]` | 外部 Mixin JSON 配置文件路径列表 |
| `mixins` | `MixinDef[]` | 否 | `[]` | 内联 Mixin 定义数组 |
| `defaultConfig` | `object` | 否 | `{}` | 默认配置对象，后台可热修改并与默认值浅合并 |

> **版本范围语法**：支持空格或逗号分隔的多条件组合，运算符包括 `>=`、`<=`、`>`、`<`、`=`、`^`（兼容主版本）、`~`（兼容次版本）及通配符 `*` / `any`。

### 2.3 NeoForge 风格 TOML 清单：`META-INF/noldoj.mods.toml`

当目录中不存在 `noldoj.mod.json` 时，加载器会自动读取 `META-INF/noldoj.mods.toml`：

```toml
noldojVersion = ">=3.0.0"

[[mods]]
modId = "hello_toml"
displayName = "TOML 示例模组"
version = "1.0.0"
authors = ["dxxjudges"]
license = "MIT"
description = "使用 NeoForge 风格 TOML 清单的示例 Mod"
entry = "backend/index.js"

[[dependencies.hello_toml]]
modId = "base_lib"
mandatory = true
versionRange = ">=1.0.0"
ordering = "AFTER"

[[mixins]]
config = "mixins/hello_toml.mixins.json"
```

---

## 3. 后端入口与 `ModContext` SDK

后端入口脚本（默认 `backend/index.js`）支持三种导出形式（均支持 `async`）：

```js
'use strict';

// 方式一（推荐）：直接导出函数
module.exports = function initMod(mod) {
  // ...
};

// 方式二 / 三：导出含 init 或 setup 方法的对象
// module.exports = { async init(mod) { ... } };
// module.exports = { async setup(mod) { ... } };
```

### 3.1 `ModContext` 属性与方法总览

| 成员 | 类型 | 说明 |
| --- | --- | --- |
| `mod.modId` | `string` | 当前 Mod 的唯一 ID |
| `mod.namespace` | `string` | 命名空间（恒等于 `mod.modId`） |
| `mod.version` | `string` | 清单中声明的版本号 |
| `mod.manifest` | `object` | 规范化后的完整清单对象 |
| `mod.modDir` | `string` | 当前 Mod 在磁盘上的绝对路径 |
| `mod.apiBase` | `string` | 后端 API 基址：`/api/v1/mods/<modId>` |
| `mod.pageBase` | `string` | 前端页面基址：`/mods/<modId>` |
| `mod.config` | `object` | 合并后的运行配置（`defaultConfig` + 数据库保存的用户配置） |
| `mod.CORE_EVENTS` | `Readonly<object>` | NoldOJ 核心事件名常量字典 |
| `mod.CallbackInfo` | `class` | Mixin 方法切面回调上下文类 |
| `mod.rl(path)` | `(string) => ResourceLocation` | 生成当前命名空间的 `ResourceLocation`（`<modId>:<path>`） |
| `mod.db` | `ScopedDB` | 命名空间隔离的 SQLite 接口（详见第 4 节） |
| `mod.modEventBus` | `EventBus` | Mod 私有生命周期事件总线（`noldoj:register` / `noldoj:common_setup` / `noldoj:unload`） |
| `mod.ojEventBus` | `ScopedEventBus` | 全局核心事件总线封装（自动绑定 `modId`，卸载时自动清理） |
| `mod.mixins` | `{ register, list, all }` | Mixin 运行时注册与查询接口（详见第 7 节） |
| `mod.createDeferredRegister(type)` | `(RegistryType) => DeferredRegister` | 创建延迟注册器，支持 `routes`、`tables`、`nav_items`、`pages`、`permissions`、`hooks`、`mixins` |
| `mod.auth` | `object` | 认证与权限中间件工具集（详见第 5 节） |
| `mod.permissions` | `{ key, register }` | 权限键拼接与动态权限注册 |
| `mod.services` | `{ getUser, getProblem, notifyUser, getModApi }` | 核心安全只读/通知服务与跨 Mod API 访问 |
| `mod.exposeApi(apiObj)` | `(any) => void` | 向其他 Mod 暴露公共 API 对象 |
| `mod.logger` | `{ info, warn, error }` | 带 `[MOD:<modId>]` 标签的标准日志器 |

### 3.2 `DeferredRegister` 延迟注册（推荐）

`DeferredRegister` 与 NeoForge 设计一致：在构造阶段声明条目，在 `REGISTER` 阶段自动冻结并绑定。调用 `register(name, valueOrSupplier)` 会返回 `DeferredHolder`（在注册阶段结束后可通过 `holder.get()` 获取值）。

```js
module.exports = function init(mod) {
  const tables = mod.createDeferredRegister('tables');
  const routes = mod.createDeferredRegister('routes');
  const hooks = mod.createDeferredRegister('hooks');
  const mixins = mod.createDeferredRegister('mixins');

  tables.register('notes', {
    columns: [
      { name: 'id', type: 'INTEGER PRIMARY KEY AUTOINCREMENT' },
      { name: 'user_id', type: 'INTEGER NOT NULL' },
      { name: 'body', type: 'TEXT NOT NULL' }
    ]
  });

  routes.register('ping', {
    method: 'GET',
    path: '/ping',
    auth: 'none',
    handler: (req, res) => res.json({ ok: true, mod: mod.modId })
  });

  hooks.register('on_ac', {
    event: mod.CORE_EVENTS.JUDGE_AFTER_FINISH,
    priority: 'NORMAL',
    handler: (evt) => {
      if (evt.status === 'accepted') mod.logger.info(`user ${evt.userId} AC #${evt.problemId}`);
    }
  });
};
```

### 3.3 生命周期事件（`mod.modEventBus`）

除 `DeferredRegister` 外，也可以直接监听 Mod 专属生命周期总线：

```js
module.exports = function init(mod) {
  // REGISTER 阶段（同步）：命令式注册
  mod.modEventBus.addListener('noldoj:register', (evt) => {
    evt.registerRoute('hello', {
      method: 'GET',
      path: '/hello',
      handler: (req, res) => res.json({ hello: mod.namespace })
    });
    // 同样提供：evt.registerTable / registerNavItem / registerPage / registerPermission / registerHook / registerMixin
  });

  // COMMON_SETUP 阶段（支持 async）：全部 Mod 注册完毕后执行
  mod.modEventBus.addListener('noldoj:common_setup', async () => {
    const baseApi = mod.services.getModApi('base_lib');
    if (baseApi) mod.logger.info('Connected to base_lib');
  });

  // UNLOAD 阶段（支持 async）：重载或卸载前释放定时器/句柄
  mod.modEventBus.addListener('noldoj:unload', async () => {
    mod.logger.info('Cleaning up resources...');
  });
};
```

---

## 4. 独立命名空间 SQLite（`mod.db`）

`mod.db` 是基于 Node.js 内置 `node:sqlite` 封装的命名空间隔离实例。

### 4.1 API 方法

| 方法 | 说明 |
| --- | --- |
| `mod.db.prefix` | 物理表前缀，固定为 `mod_<modId>_` |
| `mod.db.tableName(shortName)` | 校验短名（`/^[a-z][a-z0-9_]{0,47}$/`）并返回物理表名 `mod_<modId>_<shortName>` |
| `mod.db.createTable(shortName, columnsOrSql, indexes?)` | 执行 `CREATE TABLE IF NOT EXISTS` 并可选创建索引，返回物理表名 |
| `mod.db.prepare(sql)` | 校验 SQL 安全边界后返回原生 SQLite `Statement`（支持 `.get()`、`.all()`、`.run()`） |
| `mod.db.listTables()` | 列出当前 Mod 拥有的全部物理表名 |
| `mod.db.dropAllOwnedTables()` | 删除当前 Mod 的全部物理表（仅在需要彻底清理时使用） |

### 4.2 安全边界与使用示例

`mod.db.prepare(sql)` 在执行前会进行静态解析检查：
- 必须且只能引用前缀为 `mod_<modId>_` 的数据表；访问核心表（如 `users`、`problems`）或其他 Mod 的表将直接抛错。
- 禁止单次调用拼接多条语句（不允许中间分号 `;`）。
- 禁止危险指令：`ATTACH`、`DETACH`、`PRAGMA`、`VACUUM`、`REINDEX`、`LOAD_EXTENSION`。
- 如需查询核心用户信息或题目基础信息，请使用 `mod.services.getUser(userId)` 与 `mod.services.getProblem(problemId)`。

```js
const tbl = mod.db.tableName('records'); // -> mod_checkin_wall_records

// 参数化查询（始终使用 ? 占位符防止 SQL 注入）
const rows = mod.db
  .prepare(`SELECT id, user_id, content, created_at FROM ${tbl} ORDER BY id DESC LIMIT ?`)
  .all(20);

const info = mod.db
  .prepare(`INSERT INTO ${tbl} (user_id, content) VALUES (?, ?)`)
  .run(req.user.id, content);
```

---

## 5. 自定义路由、认证与细粒度权限

### 5.1 路由注册选项

通过 `routes.register(name, def)` 或 `evt.registerRoute(name, def)` 注册的路由会自动挂载于 `/api/v1/mods/<modId><def.path>`：

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `method` | `'GET' \| 'POST' \| 'PUT' \| 'PATCH' \| 'DELETE'` | `'GET'` | HTTP 方法 |
| `path` | `string` | `'/'` | 子路径（支持 Express 路径参数，如 `/items/:id`） |
| `auth` | `'none' \| 'optional' \| 'required'` | 有 `permission` 时为 `'required'`，否则 `'none'` | 认证策略：`required` 强制登录、`optional` 尝试解析 `req.user` |
| `permission` | `string` | `null` | 权限键：写短名（如 `'delete_any'`）自动补全为 `mod:<modId>:delete_any`；也可直接写系统权限（如 `'problem.edit'`） |
| `middlewares` | `Function[]` | `[]` | 追加的自定义 Express 中间件数组 |
| `handler` | `(req, res, ctx) => any \| Promise<any>` | **必填** | 业务处理函数，异步异常会自动交给 Express 错误处理 |

### 5.2 权限注册与运行时校验

```js
// 1. 注册命名空间权限（也可在清单 permissions 数组中声明）
const delPerm = mod.permissions.register('delete_any', {
  name: '删除任意记录',
  description: '允许删除本 Mod 中其他用户创建的记录',
  defaultPresets: ['admin', 'su'] // 可选：'user' | 'teacher' | 'admin' | 'su'
});
// delPerm === 'mod:<modId>:delete_any'

// 2. 在 handler 中手动检查权限
const canDelete = mod.auth.hasPermission(req.user, mod.permissions.key('delete_any'));

// 3. 作为中间件传入 routes 的 middlewares
mod.auth.requireAuth;
mod.auth.optionalAuth;
mod.auth.requirePermission('problem.edit');
mod.auth.requireAnyPermission(['problem.edit', 'problem.create']);
mod.auth.requireModPermission('delete_any');
```

### 5.3 核心服务与跨 Mod 通信（`mod.services`）

| 方法 | 说明 |
| --- | --- |
| `mod.services.getUser(userId)` | 返回 `{ id, username, nickname, role, rating, created_at }` 或 `null` |
| `mod.services.getProblem(problemId)` | 返回 `{ id, title, difficulty, time_limit, memory_limit, is_public, is_hidden }` 或 `null` |
| `mod.services.notifyUser(userId, payload)` | 发送站内通知（支持 `{ type, title, content, link }`） |
| `mod.exposeApi(apiObj)` | 暴露本 Mod 的公共服务对象 |
| `mod.services.getModApi(otherModId)` | 获取其他已加载 Mod 暴露的 API 对象（建议在 `dependencies` 中声明 `ordering: "AFTER"`） |

---

## 6. 事件总线（`EventBus`）与核心事件目录

### 6.1 监听与取消机制

- 监听器按 `priority` 从小到大执行：`HIGHEST (0)` → `HIGH (1)` → `NORMAL (2)` → `LOW (3)` → `LOWEST (4)`；同优先级按注册先后执行。
- 单个监听器抛错会被捕获并记入 `[MOD-EVENT]` 日志，不会中断后续监听器或主流程。
- 对于 `cancelable: true` 的事件，监听器可调用 `evt.setCanceled(true, '拦截原因')` 阻止核心操作；后续监听器默认不会收到已取消的事件，除非注册时显式设置 `receiveCanceled: true`。

```js
mod.ojEventBus.addListener(
  mod.CORE_EVENTS.SUBMISSION_BEFORE_CREATE,
  (evt) => {
    if (evt.sourceLength < 10) {
      evt.setCanceled(true, '代码过短，已由提交规范护盾拦截。');
    }
  },
  { priority: 'HIGH' }
);

// 派发本 Mod 的自定义事件（自动加前缀 <modId>:）
await mod.ojEventBus.post('checkin_created', { userId: req.user.id });
```

### 6.2 全部 15 项 `CORE_EVENTS` 详表

| 常量键 (`mod.CORE_EVENTS.*`) | 事件名 | 派发方式 | 可取消 | Payload 字段 |
| --- | --- | --- | --- | --- |
| `SERVER_STARTED` | `noldoj:server.started` | 异步 | 否 | `{ port }` |
| `SERVER_STOPPING` | `noldoj:server.stopping` | 同步 | 否 | `{ signal }` |
| `USER_BEFORE_LOGIN` | `noldoj:user.before_login` | 异步 | **是** | `{ userId, username, ip }` |
| `USER_AFTER_LOGIN` | `noldoj:user.after_login` | 异步 | 否 | `{ userId, username, role }` |
| `USER_AFTER_REGISTER` | `noldoj:user.after_register` | 异步 | 否 | `{ userId, username, nickname }` |
| `SUBMISSION_BEFORE_CREATE` | `noldoj:submission.before_create` | 同步 | **是** | `{ userId, problemId, language, sourceLength }` |
| `SUBMISSION_AFTER_CREATE` | `noldoj:submission.after_create` | 同步 | 否 | `{ submissionId, userId, problemId, language }` |
| `JUDGE_BEFORE_RUN` | `noldoj:judge.before_run` | 异步 | 否 | `{ submissionId, userId, problemId, language }` |
| `JUDGE_AFTER_FINISH` | `noldoj:judge.after_finish` | 异步 | 否 | `{ submissionId, userId, problemId, language, status, score, ... }` |
| `PROBLEM_AFTER_CREATE` | `noldoj:problem.after_create` | 同步 | 否 | `{ problemId, title, userId }` |
| `PROBLEM_AFTER_UPDATE` | `noldoj:problem.after_update` | 同步 | 否 | `{ problemId, title, userId }` |
| `PROBLEM_AFTER_DELETE` | `noldoj:problem.after_delete` | 同步 | 否 | `{ problemId, userId }` |
| `CONTEST_AFTER_CREATE` | `noldoj:contest.after_create` | 同步 | 否 | `{ contestId, title, userId }` |
| `DISCUSSION_BEFORE_CREATE` | `noldoj:discussion.before_create` | 同步 | **是** | `{ userId, problemId, contestId, title }` |
| `DISCUSSION_AFTER_CREATE` | `noldoj:discussion.after_create` | 同步 | 否 | `{ discussionId, userId, title }` |

---

## 7. Mixin 注入引擎（方法切面 / 代码注入 / 字节流变换）

NoldOJ 内置了类 SpongePowered / NeoForge 风格的 **可逆内存级 Mixin 引擎**，允许 Mod 在**完全不修改磁盘源文件**的前提下，直接对后端模块函数、源码文本、前端资源和原始字节流进行切面注入或二进制补丁。热禁用、热重载或卸载 Mod 时，所有 Mixin 均会完整回滚。

### 7.1 注册 Mixin 的 4 种方式

1. **JSON 清单 `mixinConfigs`**：引用独立 JSON 文件（如 `mixins/my_mod.mixins.json`），结构为 `{ "required": false, "priority": 1000, "mixins": [ ... ] }`。
2. **TOML 清单 `[[mixins]]`**：通过 `config = "mixins/my_mod.mixins.json"` 指定配置文件。
3. **清单内联 `mixins`**：直接在 `noldoj.mod.json` 的 `"mixins": [...]` 中编写定义。
4. **脚本动态注册**：
   - `const mixins = mod.createDeferredRegister('mixins'); mixins.register('patch_1', def);`
   - `mod.mixins.register('patch_1', def);`
   - `mod.modEventBus.addListener('noldoj:register', (evt) => evt.registerMixin('patch_1', def));`

### 7.2 类型一：`method`（后端方法切面注入）

对任意后端模块导出对象上的同步或 `async` 方法进行拦截、改参、取消或覆写。

| 字段 | 说明 |
| --- | --- |
| `type` | `'method'` |
| `target` | 后端模块相对路径（如 `'services/judge/compare.js'` 或 `'backend/utils/roles.js'`） |
| `method` | 目标方法名（若目标模块导出嵌套对象，支持点号路径如 `'nested.fn'`） |
| `at` / `point` | 注入点：`HEAD`（别名 `BEFORE`）、`RETURN`（别名 `AFTER`）、`TAIL`、`AROUND`（别名 `REDIRECT`）、`OVERWRITE` |
| `priority` | 优先级数字，越小越先执行（默认 `1000`） |
| `handler` | JS 回调函数：普通切面为 `(ci) => {}`；`AROUND` 为 `(proceed, ci) => {}` |
| `code` / `codeFile` | 当在 JSON 配置文件中声明 `method` Mixin 时，可直接写函数体源码字符串或指向 Mod 内 `.js` 文件（函数体内可访问 `ci`、`proceed`、`ctx`、`require`） |

#### `CallbackInfo` API

| 属性 / 方法 | 说明 |
| --- | --- |
| `ci.args` | 当前调用参数数组 |
| `ci.getArg(i)` / `ci.setArg(i, val)` | 读取或修改第 `i` 个参数（`HEAD` 阶段修改后传递给原方法） |
| `ci.cancel(returnValue?)` | 取消原方法执行并立即返回指定值（`HEAD` 阶段生效） |
| `ci.isCanceled()` | 判断当前调用是否已被取消 |
| `ci.returnValue` / `ci.setReturnValue(val)` | 读取或覆盖返回值（`RETURN` / `TAIL` 阶段生效，自动解包并重包 Promise） |

```js
// 示例：拦截后端导出方法并按条件改写返回值
mod.mixins.register('custom_compare', {
  type: 'method',
  target: 'services/judge/compare.js',
  method: 'compareOutput',
  at: 'HEAD',
  priority: 100,
  handler(ci) {
    // 读取或修改参数：ci.getArg(0), ci.setArg(1, ...)
    // 若满足特定条件可直接短路返回：ci.cancel({ passed: true, message: 'Custom AC' })
  }
});
```

### 7.3 类型二：`code`（源码级直接注入）

支持向后端 `.js` 模块（通过可逆 `Module._extensions['.js']` 内存钩子编译，不改动磁盘文件）或前端 `.html` / `.js` / `.css` 资源（响应时实时注入，HTML 自动补全 CSP `nonce`）直接注入代码。

| 字段 | 说明 |
| --- | --- |
| `type` | `'code'` |
| `target` | 后端 `.js` 路径（如 `'backend/routes/daily.js'`）或前端路径/通配符（如 `'frontend/pages/*.html'`、`'frontend/js/api.js'`、`'frontend/css/prose.css'`） |
| `at` / `point` | `HEAD`（文件头）、`TAIL`（文件尾）、`HEAD_END`（`</head>` 前）、`BODY_HEAD`（`<body>` 后）、`BODY_END`（`</body>` 前）、`BEFORE` / `AFTER` / `REPLACE`（配合 `anchor` / `match` 与可选 `regex: true`、`all: true`）、`TRANSFORM`（配合 `transform(source, meta) => string`） |
| `code` / `codeFile` | 注入的源码文本或 Mod 内相对文件路径 |
| `anchor` / `match` | `BEFORE` / `AFTER` / `REPLACE` 使用的定位字符串或正则表达式 |
| `priority` | 优先级（越小越先应用，默认 `1000`） |

```json
{
  "required": false,
  "mixins": [
    {
      "id": "footer_banner",
      "type": "code",
      "target": "frontend/pages/*.html",
      "at": "BODY_END",
      "code": "<script>console.info('[MyMod] injected with CSP nonce');</script>"
    }
  ]
}
```

### 7.4 类型三：`bytes`（原始字节流 `Buffer` 直接注入与补丁）

直接对原始 `Buffer` 字节流做二进制拼接、查找替换、字节区间剪接或自定义 `Buffer` 变换，支持三类目标：
- **后端 `.js` 模块**（如 `backend/utils/xxx.js`）：在内存编译前按原始 UTF-8 字节流变换；
- **前端静态资源与 HTML**（如 `frontend/js/*.js`、`frontend/img/logo.svg`）：在响应发送前直接变换响应 `Buffer`；
- **任意 HTTP 响应字节流**（`http:<pathPattern>`，如 `http:/api/v1/health`、`http:/pages/*`）：通过 `mixinManager.createHttpMixinMiddleware()` 对匹配路径的响应体 `Buffer` 实时变换。

| 字段 | 说明 |
| --- | --- |
| `type` | `'bytes'` |
| `target` | 后端文件、前端文件/通配符、或 `http:<pathPattern>` |
| `at` / `operation` | `HEAD`（别名 `PREPEND`）、`TAIL`（别名 `APPEND`）、`BEFORE`、`AFTER`、`REPLACE`（支持 `all: true`）、`SPLICE`（配合 `offset`、`deleteCount`）、`TRANSFORM`（配合 `transform(buf, meta) => Buffer`） |
| 载荷字段（任选其一） | `bytes`（`Buffer` / `Uint8Array` / 数字数组）、`hex`（十六进制字符串，如 `"0a2f2f"`）、`base64`、`utf8`（文本转字节）、`payloadFile`（Mod 内二进制文件路径） |
| 匹配字节（`BEFORE`/`AFTER`/`REPLACE`） | `search` / `anchor`（`Buffer` / 字符串）或 `searchHex` / `searchBase64` |

```js
// 示例：向指定 HTTP 响应字节流追加字节，或用 hex 替换字节序列
mod.mixins.register('binary_patch', {
  type: 'bytes',
  target: 'http:/api/v1/health',
  at: 'TRANSFORM',
  priority: 200,
  transform(buf, meta) {
    // buf 为原始 Buffer，返回新的 Buffer 即可替换响应字节流
    return buf;
  }
});
```

### 7.5 安全边界与运行期诊断

- **路径 containment**：严禁 `..` 目录穿越、禁止读取 Mod 目录外的 `codeFile`/`payloadFile`、禁止指向项目根目录外的目标文件。
- **核心自我保护**：Mixin 引擎禁止修改 `backend/mods/mixinManager.js` 自身。
- **运行期审计**：拥有 `mod.manage` 权限的管理员可访问 `GET /api/v1/mods/mixins` 查看当前生效的全部 Mixin，也可在后台「模组管理」点击「明细」展开查看每个 Mod 注册的 Mixin。

---

## 8. 前端页面、导航栏与 CSP 运行时

将页面文件放在 Mod 目录的 `frontend/`（或清单中自定义的 `frontendDir`）下，加载后自动通过 `/mods/<modId>/<file>` 对外提供服务。

### 8.1 自动注入的运行时上下文 `window.NOLDOJ_MOD`

所有 `.html` 页面响应时，NoldOJ 会自动为内联 `<script>` 补全当前请求的 CSP `nonce`，并在 `</head>` 前注入全局元信息：

```js
window.NOLDOJ_MOD = {
  modId: 'hello_board',
  namespace: 'hello_board',
  name: '留言板示例 Mod',
  version: '1.0.0',
  apiBase: '/api/v1/mods/hello_board',
  pageBase: '/mods/hello_board'
};
```

### 8.2 复用主站导航、暗色模式与工具函数

Mod 页面可以直接引入主站 `/js/tailwind.js` 与 `/js/api.js`：

```html
<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>我的模组页面</title>
  <script src="/js/tailwind.js"></script>
  <script>tailwind.config = { darkMode: 'class' };</script>
  <script src="/js/api.js"></script>
</head>
<body class="bg-gray-50 dark:bg-gray-900 min-h-screen text-gray-900 dark:text-white">
  <div id="nav"></div>
  <main class="max-w-4xl mx-auto px-4 py-8">
    <h1 class="text-2xl font-bold" id="title"></h1>
  </main>
  <script>
    document.getElementById('nav').innerHTML = renderNav('mod:' + window.NOLDOJ_MOD.modId);
    document.getElementById('title').textContent = window.NOLDOJ_MOD.name;

    async function loadData() {
      const res = await fetch(window.NOLDOJ_MOD.apiBase + '/items', {
        headers: getToken() ? { Authorization: 'Bearer ' + getToken() } : {}
      });
      const data = await res.json();
      console.log(data);
    }
    loadData();
  </script>
</body>
</html>
```

> 导航栏中声明的 `navItems` 会经由 `GET /api/v1/mods/public/ui` 自动按用户登录态与权限过滤，并收纳在顶栏的 **「扩展模组」** 分类折叠下拉菜单中。

---

## 9. 打包、热部署与管理 API 速查

### 9.1 `.nmod` 安装包格式

`.nmod` 本质为标准 ZIP 压缩包（最大 16 MB），支持以下两种根目录结构：
- 清单位于压缩包根目录：`noldoj.mod.json`、`backend/index.js`、`frontend/index.html`
- 清单位于单层同名子目录：`<modId>/noldoj.mod.json`、`<modId>/backend/index.js`

上传接口会自动执行 **Zip-Slip 路径穿越校验**，并在解压后即时触发热加载。

### 9.2 Mod 管理 REST API 速查（前缀 `/api/v1/mods`）

| 方法与路径 | 所需权限 | 说明 |
| --- | --- | --- |
| `GET /public/ui` | 公开（可选登录） | 获取当前用户可见的 Mod 导航项 |
| `GET /` | `mod.manage` | 列出所有已发现 Mod 及注册资源/Mixin 摘要 |
| `GET /events` | `mod.manage` | 查询所有可用核心事件名 |
| `GET /mixins` | `mod.manage` | 查询当前已注册的全部 Mixin 条目 |
| `GET /:modId/meta` | `mod.manage` | 查询单个 Mod 详细元信息与当前配置 |
| `POST /upload` | `mod.manage` | 上传 `.nmod` / `.zip` 模组包并热加载（multipart 字段 `file`） |
| `POST /reload` | `mod.manage` | 热重载 `mods/` 目录全部 Mod |
| `PUT /:modId/toggle` | `mod.manage` | 启停 Mod（Body: `{ "enabled": true \| false }`） |
| `PUT /:modId/config` | `mod.manage` | 更新 Mod 独立配置 JSON（Body: `{ "config": { ... } }`） |
| `DELETE /:modId` | `mod.manage` | 卸载 Mod（Query: `?drop_tables=1` 可同时删除 `mod_<modId>_*` 表） |
| `GET /store/catalog` | `mod.store` | 拉取已启用商店源的模组目录 |
| `POST /store/install` | `mod.store` | 从商店校验 SHA-256 并一键安装（Body: `{ "modId", "sourceId?" }`） |
| `GET/POST/PUT/DELETE /store/sources` | `mod.store` / `mod.manage` | 管理 GitHub / Gitee 商店源 |

> 使用 `noldoj-cli` 或脚本调用 `POST /api/v1/mods/upload` 时，可使用具备 `write` 作用域和 `mod.manage` 权限的私人访问令牌（PAT，`Authorization: Bearer noldoj_pat_...`）。

---

## 10. 发布到模组商店（GitHub / Gitee 双源规范）

任何公开的 GitHub 或 Gitee 仓库只要在根目录放置 `registry.json` 与 `.nmod` 包，即可直接作为 NoldOJ 模组商店源（支持自动适配 `main` / `master` 分支）：

```json
{
  "schemaVersion": 1,
  "storeName": "我的自定义模组商店",
  "description": "面向校内 OJ 的扩展模组源",
  "repo": "https://github.com/your-org/your-mod-store",
  "updatedAt": "2026-12-12T12:00:00Z",
  "mods": [
    {
      "modId": "checkin_wall",
      "namespace": "checkin_wall",
      "name": "每日签到墙",
      "version": "1.0.0",
      "description": "一句话说明功能",
      "authors": ["YourName"],
      "license": "MIT",
      "noldojVersion": ">=3.0.0",
      "category": "社区互动",
      "tags": ["签到", "示例"],
      "downloadUrl": "packages/checkin_wall-1.0.0.nmod",
      "sha256": "<64位小写SHA-256摘要>",
      "sizeBytes": 8169,
      "permissions": ["mod:checkin_wall:delete_any"],
      "tables": ["mod_checkin_wall_records"],
      "navItems": ["签到墙"],
      "events": ["noldoj:judge.after_finish"]
    }
  ]
}
```

### 计算 `.nmod` 包 SHA-256 摘要

```bash
# Linux / macOS
sha256sum packages/checkin_wall-1.0.0.nmod

# Windows PowerShell
(Get-FileHash packages\checkin_wall-1.0.0.nmod -Algorithm SHA256).Hash.ToLower()
```

---

## 11. 配套官方开发工具

你可以在 [NoldOJ Mod 中心（nojmod.dxxj.de5.net）](https://nojmod.dxxj.de5.net/) 使用智能镜像测速一键下载以下工具：

1. **NoldOJ Mod Dev（VSCode 插件，分支 `vscode-extension`）**：提供 `noldoj.mod.json` Schema 补全、代码片段（`noldoj-mod-init` / `noldoj-route` / `noldoj-hook` / `noldoj-table`）、跨命名空间 SQL 静态诊断、脚手架创建、一键打包 `.nmod` 与直传热部署。
2. **NoldOJ Mod Studio（类 MCreator Web 可视化制作器，分支 `studio`）**：浏览器内零依赖可视化编排数据表、接口、积木式事件钩子、前端页面与权限，实时预览生成源码并一键导出 `.nmod`。
3. **NoldOJ Mod 起步模板（Starter Kit）**：开箱即用的最小 Mod 工程，包含标准清单、后端路由、前端页面与 Mixin 示例配置。
