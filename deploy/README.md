# deploy/

服务器部署资料（第一步仅占位，尚未实现）。

计划内容：

- Nginx 站点配置：root 指向 `/var/www/website/public`；`/api/`、`/api/events` 反代到 `127.0.0.1:8788`（SSE 需 `proxy_buffering off` 等）；`/uploads/` 指向 `/var/lib/frostedleaves/uploads/`
- systemd unit：`MemoryHigh=256M`、`MemoryMax=384M`、`NODE_OPTIONS=--max-old-space-size=192`
- 备份脚本：每晚 `sqlite3 .backup` + 同步 uploads，保留 14 日 / 8 周
- 部署步骤说明
