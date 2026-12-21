# server/

Node 22 + Fastify 后端服务（第一步仅占位，尚未实现）。

计划内容（见记忆体 `website-redesign-plan.md`）：

- 监听 `127.0.0.1:8788`，由 Nginx 反代 `/api/`、`/api/events`
- SQLite 数据库在服务器 `/var/lib/frostedleaves/site.db`（仓库外，不进 git）
- 依赖：fastify、better-sqlite3、sharp、sanitize-html、@node-rs/argon2
- 接口：`GET /api/content`（ETag/version）、`GET /api/events`（SSE 只推版本号）、登录/会话/上传/作品 CRUD
