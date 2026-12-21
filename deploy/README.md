# deploy/

服务器部署资料（尚未在服务器上执行——以下步骤留到「上线切换」时一次性做）。

| 文件 | 装到服务器的位置 |
|---|---|
| `nginx-frostedleaves.conf` | `/etc/nginx/sites-available/website`（参考配置，保留服务器上 certbot 写的 ssl 行） |
| `nginx-limits.conf` | `/etc/nginx/conf.d/frostedleaves-limits.conf` |
| `frostedleaves.service` | `/etc/systemd/system/frostedleaves.service` |
| `backup.sh` | 仓库内直接运行（cron 调用），无需复制 |

## 上线切换步骤（更新版）

### 1. 服务器装 Node 22 LTS + sqlite3

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x -o /tmp/nodesource_setup.sh
bash /tmp/nodesource_setup.sh
apt-get install -y nodejs sqlite3
node -v   # 期望 v22.x
```

### 2. 建运行用户与数据目录（数据库在仓库外）

```bash
useradd --system --home /var/lib/frostedleaves --shell /usr/sbin/nologin frostedleaves
install -d -o frostedleaves -g frostedleaves -m 750 /var/lib/frostedleaves /var/lib/frostedleaves/uploads
```

### 3. 安装依赖并启动服务

```bash
cd /var/www/website/server
npm ci --omit=dev        # 或 npm install --omit=dev；sharp 安装慢时可利用现有 2G swap
cp ../deploy/frostedleaves.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now frostedleaves
systemctl status frostedleaves --no-pager
curl -s http://127.0.0.1:8788/api/health      # 期望 {"ok":true}
```

### 4. 切换 Nginx（此时仓库 main 应已包含 `public/` 结构）

```bash
cp /var/www/website/deploy/nginx-limits.conf /etc/nginx/conf.d/frostedleaves-limits.conf
# 按 deploy/nginx-frostedleaves.conf 改写 /etc/nginx/sites-available/website：
#   root 改为 /var/www/website/public；加 /api/、/api/events、/uploads/ 与安全头
nginx -t && systemctl reload nginx
```

### 5. 备份 cron

```bash
chmod +x /var/www/website/deploy/backup.sh
/var/www/website/deploy/backup.sh          # 先手动跑一次验证
(crontab -l 2>/dev/null; echo "15 3 * * * /var/www/website/deploy/backup.sh >> /var/log/frostedleaves-backup.log 2>&1") | crontab -
```

恢复：`systemctl stop frostedleaves` → 把备份目录里的 `site.db`（及 `uploads/`）拷回 `/var/lib/frostedleaves/`，`chown -R frostedleaves:frostedleaves /var/lib/frostedleaves` → `systemctl start frostedleaves`。

## 切换前检查清单

- [ ] `public/posts/pid-animation.html` 的内联 `<style>` / `<script>` 需拆成外链文件（或该页单独放宽 CSP），否则 CSP `script-src 'self'; style-src 'self'` 下动画失效
- [ ] 新展示页/管理页不得有内联脚本、内联事件、HTML `style=""` 属性（CSP 要求）
- [ ] 旧 `/posts/*.html`、`/projects/*.html` 在 CSP 下检查无控制台报错（字体 `local()` 无需处理）
- [ ] `admin.html` 带 `noindex`
- [ ] 1440px / 390px 展示页与管理页无横向溢出
- [ ] 备份手动跑一次 + `PRAGMA integrity_check` 通过
- [ ] 回滚预案：`git checkout <旧 commit>`（或把 Nginx root 改回 `/var/www/website`）+ `systemctl stop frostedleaves`
