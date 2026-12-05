// public/js/templates.js —— NoldOJ Mod Studio 内置 MCreator 风格 starter 模板
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.NoldOJStudioTemplates = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const TEMPLATES = {
    checkin_wall: {
      modId: 'checkin_wall',
      name: '每日签到墙',
      version: '1.0.0',
      description: '支持学生发签到留言、统计总签到数、AC 题目时自动记录并推送通知的完整示例 Mod',
      authors: ['NoldOJ Studio'],
      license: 'MIT',
      noldojVersion: '>=2.0.0',
      dependencies: [],
      defaultConfig: { maxLength: 160 },
      permissions: [
        { action: 'delete', name: '删除签到记录', description: '允许删除他人签到墙留言', defaultPresets: ['admin', 'su'] }
      ],
      tables: [
        {
          name: 'records',
          columns: [
            { name: 'id', type: 'INTEGER PRIMARY KEY AUTOINCREMENT' },
            { name: 'user_id', type: 'INTEGER NOT NULL' },
            { name: 'username', type: 'TEXT NOT NULL' },
            { name: 'content', type: 'TEXT NOT NULL' },
            { name: 'created_at', type: "TEXT DEFAULT (datetime('now'))" }
          ]
        }
      ],
      routes: [
        {
          id: 'list_records',
          name: '获取签到列表',
          method: 'GET',
          path: '/records',
          auth: 'optional',
          permission: '',
          blocks: [
            { type: 'db_select', params: { table: 'records', varName: 'items', orderBy: 'id DESC', limit: 50 } },
            { type: 'db_count', params: { table: 'records', varName: 'total' } },
            { type: 'http_json', params: { status: 200, payloadExpr: '{ namespace: mod.namespace, total: vars.total, items: vars.items }' } }
          ]
        },
        {
          id: 'create_record',
          name: '发布签到留言',
          method: 'POST',
          path: '/records',
          auth: 'required',
          permission: '',
          blocks: [
            { type: 'validate_field', params: { field: 'content', maxLen: 160, errorMsg: '签到内容不能为空且不超过 160 字' } },
            {
              type: 'db_insert',
              params: {
                table: 'records',
                varName: 'created',
                mappings: [
                  { column: 'user_id', expr: 'req.user.id' },
                  { column: 'username', expr: 'req.user.username' },
                  { column: 'content', expr: '_val_content' }
                ]
              }
            },
            { type: 'http_json', params: { status: 201, payloadExpr: '{ item: vars.created }' } }
          ]
        },
        {
          id: 'delete_record',
          name: '删除签到记录',
          method: 'DELETE',
          path: '/records/:id',
          auth: 'required',
          permission: 'delete',
          blocks: [
            { type: 'db_delete', params: { table: 'records', idExpr: 'req.params.id' } },
            { type: 'http_json', params: { status: 200, payloadExpr: '{ deleted: vars.deletedChanges > 0 }' } }
          ]
        }
      ],
      hooks: [
        {
          id: 'on_ac_checkin',
          name: 'AC 后写入签到墙并记录日志',
          event: 'noldoj:judge.after_finish',
          priority: 'NORMAL',
          receiveCanceled: false,
          blocks: [
            { type: 'custom_js', params: { code: "if (event.status !== 'accepted' || event.examId) return;\nconst u = mod.services.getUser(event.userId);\nif (!u) return;" } },
            {
              type: 'db_insert',
              params: {
                table: 'records',
                varName: 'acRow',
                mappings: [
                  { column: 'user_id', expr: 'event.userId' },
                  { column: 'username', expr: 'u.username' },
                  { column: 'content', expr: '`AC 了题目 #${event.problemId}！`' }
                ]
              }
            },
            { type: 'log_info', params: { messageExpr: '`Recorded AC on checkin_wall for user #${event.userId}`' } }
          ]
        }
      ],
      pages: [
        {
          id: 'index',
          path: 'index.html',
          title: '每日签到墙',
          subtitle: '打卡今日刷题计划，AC 自动上墙',
          mode: 'visual',
          listEndpoint: '/records',
          postEndpoint: '/records',
          postField: 'content',
          postPlaceholder: '写下今天的刷题目标...',
          postBtnLabel: '立即签到',
          displayField: 'content',
          metaField: 'username'
        }
      ],
      navItems: [
        { id: 'home', label: '签到墙', page: 'index.html', order: 90, requiresAuth: false, permission: '' }
      ]
    },

    submit_guard: {
      modId: 'submit_guard',
      name: '提交规范护盾',
      version: '1.0.0',
      description: '通过可取消的 submission.before_create 事件钩子自动拦截极短无效提交并记录审计日志',
      authors: ['NoldOJ Studio'],
      license: 'MIT',
      noldojVersion: '>=2.0.0',
      dependencies: [],
      defaultConfig: { minCodeLength: 10 },
      permissions: [],
      tables: [
        {
          name: 'blocks',
          columns: [
            { name: 'id', type: 'INTEGER PRIMARY KEY AUTOINCREMENT' },
            { name: 'user_id', type: 'INTEGER NOT NULL' },
            { name: 'problem_id', type: 'INTEGER NOT NULL' },
            { name: 'reason', type: 'TEXT NOT NULL' },
            { name: 'created_at', type: "TEXT DEFAULT (datetime('now'))" }
          ]
        }
      ],
      routes: [
        {
          id: 'list_blocks',
          name: '查询拦截记录',
          method: 'GET',
          path: '/blocks',
          auth: 'required',
          permission: '',
          blocks: [
            { type: 'db_select', params: { table: 'blocks', varName: 'items', orderBy: 'id DESC', limit: 30 } },
            { type: 'http_json', params: { status: 200, payloadExpr: '{ namespace: mod.namespace, items: vars.items }' } }
          ]
        }
      ],
      hooks: [
        {
          id: 'guard_short_code',
          name: '拦截过短代码提交',
          event: 'noldoj:submission.before_create',
          priority: 'HIGH',
          receiveCanceled: false,
          blocks: [
            { type: 'cond_cancel_event', params: { field: 'sourceLength', op: '<', value: '10', reason: '代码长度不足 10 字符，疑似误提交，已被提交护盾拦截。' } }
          ]
        },
        {
          id: 'log_canceled_submission',
          name: '记录被拦截的提交审计日志',
          event: 'noldoj:submission.before_create',
          priority: 'LOWEST',
          receiveCanceled: true,
          blocks: [
            { type: 'custom_js', params: { code: 'if (!event.isCanceled()) return;' } },
            {
              type: 'db_insert',
              params: {
                table: 'blocks',
                varName: 'auditRow',
                mappings: [
                  { column: 'user_id', expr: 'event.userId' },
                  { column: 'problem_id', expr: 'event.problemId' },
                  { column: 'reason', expr: "event.getCancelReason() || 'blocked'" }
                ]
              }
            }
          ]
        }
      ],
      pages: [
        {
          id: 'index',
          path: 'index.html',
          title: '提交护盾记录',
          subtitle: '查看被 submit_guard 拦截的提交日志',
          mode: 'visual',
          listEndpoint: '/blocks',
          postEndpoint: '',
          displayField: 'reason',
          metaField: 'created_at'
        }
      ],
      navItems: [
        { id: 'guard', label: '提交护盾', page: 'index.html', order: 120, requiresAuth: true, permission: '' }
      ]
    },

    blank: {
      modId: 'my_first_mod',
      name: '我的第一个 Mod',
      version: '1.0.0',
      description: '从零开始的 NoldOJ Mod 工程',
      authors: ['Developer'],
      license: 'MIT',
      noldojVersion: '>=2.0.0',
      dependencies: [],
      defaultConfig: {},
      permissions: [],
      tables: [],
      routes: [
        {
          id: 'hello',
          name: 'Hello 接口',
          method: 'GET',
          path: '/hello',
          auth: 'none',
          permission: '',
          blocks: [
            { type: 'http_json', params: { status: 200, payloadExpr: "{ hello: 'world', namespace: mod.namespace }" } }
          ]
        }
      ],
      hooks: [],
      pages: [
        {
          id: 'index',
          path: 'index.html',
          title: '我的 Mod 页面',
          subtitle: '由 NoldOJ Mod Studio 创建',
          mode: 'visual',
          listEndpoint: '',
          postEndpoint: '',
          bodyHtml: '欢迎使用 NoldOJ Mod Studio！在左侧添加 SQLite 表、后端接口与事件钩子吧。'
        }
      ],
      navItems: [
        { id: 'home', label: '我的Mod', page: 'index.html', order: 100, requiresAuth: false, permission: '' }
      ]
    }
  };

  function cloneTemplate(key) {
    return JSON.parse(JSON.stringify(TEMPLATES[key] || TEMPLATES.checkin_wall));
  }

  return { TEMPLATES, cloneTemplate };
});
