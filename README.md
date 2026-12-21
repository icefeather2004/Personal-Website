# frostedleaves.com 个人网站

Yihan 的个人作品集网站，线上地址 <https://frostedleaves.com>。

## 目录结构

```
public/   当前静态站（index.html、about.html、posts/、projects/、assets/）
server/   Node 22 + Fastify 后端（已有 /api/health、/api/content、/api/events 骨架；登录/上传/管理接口待做）
tools/    迁移脚本、设密码脚本等工具（计划中）
deploy/   Nginx / systemd / 备份脚本 / 上线切换说明
```

## 本地查看

直接用浏览器打开 `public/index.html`（`file://` 源下编辑入口可见，可本地编辑；编辑内容存在浏览器 IndexedDB，不会自动上线）。

## 部署

本机 `git push` → GitHub `icefeather2004/Personal-Website` → 服务器 `git pull`（或已装 cron 时每 2 分钟自动）→ Nginx 提供 `public/` 静态文件。详细步骤见记忆体 `website-deployment-guide.md`。
