# server/

Node 22 + Fastify 后端。当前为骨架：内容只读接口 + SSE 已实现，登录/上传/管理写接口待做。

## 运行

```bash
npm install        # 依赖：fastify、better-sqlite3、sharp、sanitize-html、@node-rs/argon2
npm start          # 或 npm run dev（--watch）
```

环境变量：`HOST`（默认 `127.0.0.1`）、`PORT`（默认 `8788`）、`DATA_DIR`（默认 `server/data`，DB 为 `DATA_DIR/site.db`）、`DATABASE_PATH`（直接指定 DB 文件）、`LOG_LEVEL`（`silent` 关闭日志）。

## 已有接口

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/health` | `{"ok":true}` |
| GET | `/api/content` | 返回 `{version, profile, works}`；`ETag: "v<version>"`，`If-None-Match` 命中返回 304；`Cache-Control: no-cache` |
| GET | `/api/events` | SSE：连接时发 `event: hello`（带当前 version）；内容保存后广播 `event: content-updated` `{version}`；20 秒心跳 `: ping`；限制总连接 200 / 单 IP 20 |

## 代码结构

- `src/index.js` 入口：读环境变量、开库、启动监听、优雅退出
- `src/app.js` Fastify 应用（`buildApp({db})` 可注入内存库做测试）
- `src/db.js` SQLite：WAL、表结构（meta/profile/works/media/sessions/login_attempts/revisions）、`content_version` 读写
- `src/content.js` 读内容（profile + works）
- `src/events.js` SSE 连接管理（广播只传版本号，不传 HTML）

## 待做（后续步骤）

- 登录：Argon2id 密码哈希、会话 Cookie `__Host-fl_session`、CSRF、按 IP 失败退避
- 管理写接口：profile / works CRUD（带 `baseUpdatedAt`，冲突返回 409）、revisions、保存时 `bumpContentVersion` + `hub.broadcast`
- 上传：文件头校验、sharp 重编码 WebP、写 `/var/lib/frostedleaves/uploads/`、media 表
- 服务端 HTML 清洗（sanitize-html 白名单）
