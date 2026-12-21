# server/

Node 22 + Fastify + SQLite 后端服务。

## 运行与测试

```bash
cd server
npm install
npm test          # 运行 node --test 自动化测试套件
npm start         # 监听 127.0.0.1:8788（非 production 环境下同时提供 public/ 同源静态预览）
```

## 环境变量

- `HOST`：默认 `127.0.0.1`
- `PORT`：默认 `8788`
- `DATA_DIR`：默认 `server/data`（生产环境为 `/var/lib/frostedleaves`）
- `DATABASE_PATH`：默认 `$DATA_DIR/site.db`
- `AUTH_FILE`：默认 `$DATA_DIR/auth.json`（也可通过 `FL_PASSWORD_HASH` 直接注入哈希）
- `NODE_ENV`：`production` 时仅允许 `https://frostedleaves.com`（及 `www`）写来源，并使用 `__Host-fl_session` Secure Cookie

## 接口一览

- `GET /api/health`：健康检查
- `GET /api/content`：公开读取 `{ version, profile, works }`（支持 `ETag` / `If-None-Match` 304）
- `GET /api/events`：SSE 实时版本号通知（`hello` / `content-updated` / 20s 心跳 / 连接上限保护）
- `GET /api/auth/me`、`POST /api/auth/login`、`POST /api/auth/logout`：登录会话（Argon2id + IP 5 次失败锁 15 分钟 + HttpOnly Cookie + CSRF）
- `PUT /api/admin/profile`：更新站点资料（`baseUpdatedAt` 409 冲突检测 + `revisions`）
- `POST /api/admin/works`、`PUT /api/admin/works/:id`、`DELETE /api/admin/works/:id`：作品 CRUD（`baseUpdatedAt` 409 + `revisions` + HTML 白名单清洗）
- `POST /api/admin/uploads`：图片上传（魔数校验 JPEG/PNG/WebP/GIF，拒 SVG，≤5 MB，`sharp` 重编码 WebP 去元数据）
- `GET /api/admin/revisions`、`GET /api/admin/export`：历史版本查询与 JSON 导出
