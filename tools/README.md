# tools/

运维与数据迁移脚本（直接复用 `server/node_modules`，无需单独装依赖）。

## 1. 导入现有静态站内容（幂等）

将 `public/` 下的个人资料、关于正文、2 个作品及头像/封面图（经 `sharp` 转为 WebP）导入 SQLite 与 `uploads/`：

```bash
# 本地默认写入 server/data/site.db 与 server/data/uploads/
node tools/migrate.js

# 如需强制用静态站 HTML 覆盖数据库中已有记录：
node tools/migrate.js --force

# 服务器生产目录：
DATA_DIR=/var/lib/frostedleaves node tools/migrate.js
```

## 2. 设置 / 修改管理员密码（Argon2id）

将 Argon2id 密码哈希写入 `DATA_DIR/auth.json`（权限 `0600`，仓库外，不进 git），并立即清空全部已登录会话与登录失败锁定记录：

```bash
# 交互式输入（终端不回显）：
DATA_DIR=/var/lib/frostedleaves node tools/set-password.js

# 非交互管道输入（适合测试或脚本）：
printf '%s\n' 'YourStrongPassword' | DATA_DIR=/var/lib/frostedleaves node tools/set-password.js --stdin
```

*(若使用 `frostedleaves` 系统用户运行服务，在 root 下跑完工具后记得 `chown -R frostedleaves:frostedleaves /var/lib/frostedleaves`。)*

## 3. 导出站点全量 JSON

```bash
DATA_DIR=/var/lib/frostedleaves node tools/export-content.js --out /tmp/site-export.json
```
