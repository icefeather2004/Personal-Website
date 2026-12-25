import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

import { openDb } from "../src/db.js";
import { buildApp } from "../src/app.js";
import { hashPassword } from "../src/auth.js";
import { runMigration } from "../../tools/migrate.js";
import { setAdminPassword } from "../../tools/set-password.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "..", "..");
const TEST_PASSWORD = "TestAdminPassword#2026";
const ORIGIN = "http://localhost:8788";

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "fl-test-"));
}

function extractCookiePair(setCookieHeader) {
  const first = Array.isArray(setCookieHeader)
    ? setCookieHeader[0]
    : setCookieHeader;
  assert.ok(first, "expected Set-Cookie header");
  return first.split(";")[0];
}

test("auth, rate limiting, CSRF/Origin guards, and logout revocation", async (t) => {
  const tmpDir = makeTempDir();
  const db = openDb(path.join(tmpDir, "site.db"));
  const passwordHash = await hashPassword(TEST_PASSWORD);
  const app = buildApp({
    db,
    dataDir: tmpDir,
    passwordHash,
    allowLocalhostOrigin: true,
  });

  t.after(async () => {
    await app.close();
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  // 1. HTTPS login produces __Host-fl_session with Secure + HttpOnly + SameSite=Lax
  const httpsLogin = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    headers: {
      origin: "https://frostedleaves.com",
      "x-forwarded-proto": "https",
      "content-type": "application/json",
    },
    remoteAddress: "127.0.0.1",
    payload: JSON.stringify({ password: TEST_PASSWORD }),
  });
  assert.equal(httpsLogin.statusCode, 200);
  const httpsCookieHeader = String(httpsLogin.headers["set-cookie"]);
  assert.match(httpsCookieHeader, /^__Host-fl_session=/);
  assert.match(httpsCookieHeader, /;\s*HttpOnly/i);
  assert.match(httpsCookieHeader, /;\s*Secure/i);
  assert.match(httpsCookieHeader, /;\s*SameSite=Lax/i);
  assert.match(httpsCookieHeader, /;\s*Path=\//i);

  // 2. Local HTTP login + session lifecycle
  const loginRes = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    headers: {
      origin: ORIGIN,
      "content-type": "application/json",
    },
    payload: JSON.stringify({ password: TEST_PASSWORD }),
  });
  assert.equal(loginRes.statusCode, 200);
  const { csrfToken } = loginRes.json();
  assert.ok(csrfToken);
  const cookie = extractCookiePair(loginRes.headers["set-cookie"]);

  // Write without Cookie -> 401
  const noCookieRes = await app.inject({
    method: "PUT",
    url: "/api/admin/profile",
    headers: {
      origin: ORIGIN,
      "content-type": "application/json",
      "x-csrf-token": csrfToken,
    },
    payload: JSON.stringify({ name: "Yihan", baseUpdatedAt: null }),
  });
  assert.equal(noCookieRes.statusCode, 401);

  // Write without CSRF -> 403
  const noCsrfRes = await app.inject({
    method: "PUT",
    url: "/api/admin/profile",
    headers: {
      origin: ORIGIN,
      cookie,
      "content-type": "application/json",
    },
    payload: JSON.stringify({ name: "Yihan", baseUpdatedAt: null }),
  });
  assert.equal(noCsrfRes.statusCode, 403);

  // Write from foreign Origin -> 403
  const badOriginRes = await app.inject({
    method: "PUT",
    url: "/api/admin/profile",
    headers: {
      origin: "https://evil.example.com",
      cookie,
      "x-csrf-token": csrfToken,
      "content-type": "application/json",
    },
    payload: JSON.stringify({ name: "Yihan", baseUpdatedAt: null }),
  });
  assert.equal(badOriginRes.statusCode, 403);

  // Write with form-urlencoded Content-Type -> 415
  const badCtRes = await app.inject({
    method: "PUT",
    url: "/api/admin/profile",
    headers: {
      origin: ORIGIN,
      cookie,
      "x-csrf-token": csrfToken,
      "content-type": "application/x-www-form-urlencoded",
    },
    payload: "name=Yihan",
  });
  assert.equal(badCtRes.statusCode, 415);

  // Logout invalidates the session immediately
  const logoutRes = await app.inject({
    method: "POST",
    url: "/api/auth/logout",
    headers: {
      origin: ORIGIN,
      cookie,
      "x-csrf-token": csrfToken,
      "content-type": "application/json",
    },
    payload: "{}",
  });
  assert.equal(logoutRes.statusCode, 200);

  const afterLogoutRes = await app.inject({
    method: "PUT",
    url: "/api/admin/profile",
    headers: {
      origin: ORIGIN,
      cookie,
      "x-csrf-token": csrfToken,
      "content-type": "application/json",
    },
    payload: JSON.stringify({ name: "Yihan", baseUpdatedAt: null }),
  });
  assert.equal(afterLogoutRes.statusCode, 401);

  // 3. 5 consecutive wrong passwords lock the IP -> 6th attempt returns 429
  for (let i = 0; i < 5; i++) {
    const failRes = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: {
        origin: ORIGIN,
        "x-forwarded-for": "203.0.113.99",
        "content-type": "application/json",
      },
      remoteAddress: "127.0.0.1",
      payload: JSON.stringify({ password: "wrong-password" }),
    });
    assert.equal(failRes.statusCode, 401);
  }

  const lockedRes = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    headers: {
      origin: ORIGIN,
      "x-forwarded-for": "203.0.113.99",
      "content-type": "application/json",
    },
    remoteAddress: "127.0.0.1",
    payload: JSON.stringify({ password: TEST_PASSWORD }),
  });
  assert.equal(lockedRes.statusCode, 429);
  assert.ok(Number(lockedRes.headers["retry-after"]) > 0);
});

test("profile & works CRUD, 409 conflict, XSS sanitization, ETag, and SSE broadcast", async (t) => {
  const tmpDir = makeTempDir();
  const dbPath = path.join(tmpDir, "site.db");
  await setAdminPassword({
    password: TEST_PASSWORD,
    dataDir: tmpDir,
    dbPath,
  });

  const db = openDb(dbPath);
  const app = buildApp({
    db,
    dataDir: tmpDir,
    allowLocalhostOrigin: true,
    heartbeatMs: 60000,
  });
  const baseUrl = await app.listen({ host: "127.0.0.1", port: 0 });

  t.after(async () => {
    await app.close();
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  // Connect a real SSE client and capture events
  const sseController = new AbortController();
  const sseRes = await fetch(`${baseUrl}/api/events`, {
    signal: sseController.signal,
  });
  assert.equal(sseRes.status, 200);
  const reader = sseRes.body.getReader();
  const decoder = new TextDecoder();
  let sseTranscript = "";

  async function waitForSseMatch(regex, timeoutMs = 3000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (regex.test(sseTranscript)) return;
      const { value, done } = await reader.read();
      if (done) break;
      sseTranscript += decoder.decode(value, { stream: true });
    }
    assert.match(sseTranscript, regex);
  }

  await waitForSseMatch(/event: hello\ndata: \{"version":1\}/);

  // Login
  const loginRes = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    headers: { origin: ORIGIN, "content-type": "application/json" },
    payload: JSON.stringify({ password: TEST_PASSWORD }),
  });
  assert.equal(loginRes.statusCode, 200);
  const cookie = extractCookiePair(loginRes.headers["set-cookie"]);
  const { csrfToken } = loginRes.json();
  const writeHeaders = {
    origin: ORIGIN,
    cookie,
    "x-csrf-token": csrfToken,
    "content-type": "application/json",
  };

  // Reject javascript: URL in structured field
  const badRepoProfile = await app.inject({
    method: "PUT",
    url: "/api/admin/profile",
    headers: writeHeaders,
    payload: JSON.stringify({
      name: "Yihan",
      github: "javascript:alert(1)",
      baseUpdatedAt: null,
    }),
  });
  assert.equal(badRepoProfile.statusCode, 400);

  // Save profile with XSS payloads in HTML -> stripped cleanly
  const saveProfile1 = await app.inject({
    method: "PUT",
    url: "/api/admin/profile",
    headers: writeHeaders,
    payload: JSON.stringify({
      name: "Yihan",
      role: "嵌入式开发者",
      lede: "动手构建硬件与控制回路。",
      github: "https://github.com/icefeather2004",
      about:
        '<h2 style="color:red">关于</h2><script>alert(1)</script><p onclick="evil()">正文<a href="javascript:alert(2)">坏链接</a><a href="https://frostedleaves.com">好链接</a></p><iframe src="https://evil.test"></iframe>',
      baseUpdatedAt: null,
    }),
  });
  assert.equal(saveProfile1.statusCode, 200);
  const p1 = saveProfile1.json().profile;
  assert.ok(!p1.about.includes("<script"));
  assert.ok(!p1.about.includes("onclick"));
  assert.ok(!p1.about.includes("javascript:"));
  assert.ok(!p1.about.includes("<iframe"));
  assert.ok(!p1.about.includes("style="));
  assert.ok(p1.about.includes("<h2>关于</h2>"));
  assert.ok(p1.about.includes('rel="noopener noreferrer"'));

  // SSE client receives version 2 broadcast
  await waitForSseMatch(/event: content-updated\ndata: \{"type":"content-updated","version":2\}/);

  // Create work + test 409 optimistic concurrency conflict
  const createWorkRes = await app.inject({
    method: "POST",
    url: "/api/admin/works",
    headers: writeHeaders,
    payload: JSON.stringify({
      title: "自平衡莱洛三角形",
      slug: "reuleaux-triangle",
      lede: "STM32G431 动量轮自平衡机器人",
      props: { stack: "STM32G431, 卡尔曼滤波, 串级 PID" },
      bodyHtml: "<h2>工作原理</h2><p>10 ms 控制周期。</p>",
    }),
  });
  assert.equal(createWorkRes.statusCode, 201);
  const createdWork = createWorkRes.json().work;
  assert.deepEqual(createdWork.props.stack, [
    "STM32G431",
    "卡尔曼滤波",
    "串级 PID",
  ]);

  // Editor A updates work with createdWork.updatedAt -> 200
  const updateA = await app.inject({
    method: "PUT",
    url: `/api/admin/works/${createdWork.id}`,
    headers: writeHeaders,
    payload: JSON.stringify({
      ...createdWork,
      title: "自平衡莱洛三角形（修订版）",
      baseUpdatedAt: createdWork.updatedAt,
    }),
  });
  assert.equal(updateA.statusCode, 200);

  // Editor B submits stale createdWork.updatedAt -> 409 Conflict & does not overwrite
  const updateB = await app.inject({
    method: "PUT",
    url: `/api/admin/works/${createdWork.id}`,
    headers: writeHeaders,
    payload: JSON.stringify({
      ...createdWork,
      title: "旧窗口覆盖尝试",
      baseUpdatedAt: createdWork.updatedAt,
    }),
  });
  assert.equal(updateB.statusCode, 409);

  // Verify GET /api/content + ETag / 304
  const contentRes = await app.inject({
    method: "GET",
    url: "/api/content",
  });
  assert.equal(contentRes.statusCode, 200);
  assert.equal(contentRes.json().works[0].title, "自平衡莱洛三角形（修订版）");
  const etag = contentRes.headers.etag;
  assert.equal(etag, '"v4"');

  const notModified = await app.inject({
    method: "GET",
    url: "/api/content",
    headers: { "if-none-match": etag },
  });
  assert.equal(notModified.statusCode, 304);

  // Revisions recorded
  const revRes = await app.inject({
    method: "GET",
    url: `/api/admin/revisions?entityType=work&entityId=${createdWork.id}`,
    headers: { cookie },
  });
  assert.equal(revRes.statusCode, 200);
  assert.equal(revRes.json().revisions.length, 1);

  sseController.abort();
});

test("image upload pipeline: accepts PNG -> WebP, rejects SVG, spoofed bytes, and >5MB", async (t) => {
  const tmpDir = makeTempDir();
  const db = openDb(path.join(tmpDir, "site.db"));
  const passwordHash = await hashPassword(TEST_PASSWORD);
  const app = buildApp({
    db,
    dataDir: tmpDir,
    passwordHash,
    allowLocalhostOrigin: true,
  });

  t.after(async () => {
    await app.close();
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  const loginRes = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    headers: { origin: ORIGIN, "content-type": "application/json" },
    payload: JSON.stringify({ password: TEST_PASSWORD }),
  });
  const cookie = extractCookiePair(loginRes.headers["set-cookie"]);
  const { csrfToken } = loginRes.json();

  async function sendMultipart(fileBuffer, filename, mime, alt = "") {
    const fd = new FormData();
    fd.append("file", new Blob([fileBuffer], { type: mime }), filename);
    if (alt) fd.append("alt", alt);
    const req = new Request("http://localhost/upload", {
      method: "POST",
      body: fd,
    });
    const rawBody = Buffer.from(await req.arrayBuffer());
    return app.inject({
      method: "POST",
      url: "/api/admin/uploads",
      headers: {
        origin: ORIGIN,
        cookie,
        "x-csrf-token": csrfToken,
        "content-type": req.headers.get("content-type"),
      },
      payload: rawBody,
    });
  }

  // 1. Valid PNG -> converted to WebP with random 16-hex name
  const pngBuffer = await sharp({
    create: {
      width: 64,
      height: 48,
      channels: 3,
      background: { r: 12, g: 102, b: 255 },
    },
  })
    .png()
    .toBuffer();

  const okRes = await sendMultipart(pngBuffer, "photo.png", "image/png", "测试封面");
  assert.equal(okRes.statusCode, 201);
  const uploaded = okRes.json();
  assert.match(uploaded.url, /^\/uploads\/[0-9a-f]{16}\.webp$/);
  assert.equal(uploaded.width, 64);
  assert.equal(uploaded.height, 48);

  // Served back safely with nosniff
  const getImg = await app.inject({ method: "GET", url: uploaded.url });
  assert.equal(getImg.statusCode, 200);
  assert.equal(getImg.headers["x-content-type-options"], "nosniff");
  assert.equal(getImg.headers["content-type"], "image/webp");

  // 2. SVG disguised as PNG -> rejected by magic byte inspection (400)
  const fakePngSvg = Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
    "utf8"
  );
  const spoofRes = await sendMultipart(fakePngSvg, "trick.png", "image/png");
  assert.equal(spoofRes.statusCode, 400);

  // 3. Oversized > 5 MB file -> rejected with 413
  const bigBuf = Buffer.alloc(5 * 1024 * 1024 + 1024, 0xff);
  const bigRes = await sendMultipart(bigBuf, "huge.jpg", "image/jpeg");
  assert.equal(bigRes.statusCode, 413);
});

test("tools/migrate.js imports existing public/ profile, works, and media idempotently", async (t) => {
  const tmpDir = makeTempDir();
  const dbPath = path.join(tmpDir, "site.db");
  const uploadsDir = path.join(tmpDir, "uploads");
  const db = openDb(dbPath);

  t.after(() => {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  const firstRun = await runMigration({
    db,
    publicDir: path.join(repoRoot, "public"),
    uploadsDir,
    force: false,
  });
  assert.equal(firstRun.profileWritten, true);
  assert.equal(firstRun.worksWritten, 2);
  assert.equal(firstRun.postsWritten, 4);
  assert.ok(firstRun.mediaCount >= 7);

  const app = buildApp({ db, dataDir: tmpDir });
  t.after(async () => {
    await app.close();
  });

  const res = await app.inject({ method: "GET", url: "/api/content" });
  assert.equal(res.statusCode, 200);
  const content = res.json();

  assert.equal(content.profile.name, "Yihan");
  assert.match(content.profile.avatarUrl, /^\/uploads\/[0-9a-f]{16}\.webp$/);
  assert.match(content.profile.aboutCoverUrl, /^\/uploads\/[0-9a-f]{16}\.webp$/);
  assert.equal(content.profile.socialLinks.length, 4);
  assert.ok(content.profile.about.includes("<h2>你好</h2>"));

  assert.equal(content.works.length, 2);
  assert.equal(content.works[0].slug, "reuleaux-triangle");
  assert.equal(content.works[0].title, "自平衡莱洛三角形");
  assert.match(content.works[0].coverUrl, /^\/uploads\/[0-9a-f]{16}\.webp$/);
  assert.ok(content.works[0].bodyHtml.includes("<table>"));

  assert.equal(content.works[1].slug, "car3");
  assert.equal(content.works[1].title, "2024年电赛H题");
  assert.ok(content.works[1].props.stack.includes("STM32F407"));

  assert.equal(content.posts.length, 4);
  assert.equal(content.posts[0].slug, "car-line-following-pid");
  assert.match(content.posts[0].coverUrl, /^\/uploads\/[0-9a-f]{16}\.webp$/);
  assert.ok(
    content.posts[0].bodyHtml.includes('src="posts/pid-animation.html"'),
    "PID animation iframe must be preserved and rewritten to root-relative posts/pid-animation.html"
  );
  assert.doesNotMatch(
    content.posts[0].bodyHtml,
    /data:image\//i,
    "base64 images in post body must be migrated to /uploads/*.webp"
  );

  // Second run without --force is a clean idempotent no-op
  const secondRun = await runMigration({
    db,
    publicDir: path.join(repoRoot, "public"),
    uploadsDir,
    force: false,
  });
  assert.equal(secondRun.profileWritten, false);
  assert.equal(secondRun.worksWritten, 0);
  assert.equal(secondRun.postsWritten, 0);
  assert.equal(secondRun.version, firstRun.version);
  assert.equal(secondRun.mediaCount, firstRun.mediaCount);
});

test("posts admin CRUD: create, update with 409 check, external iframe blocked, delete", async (t) => {
  const tmpDir = makeTempDir();
  const db = openDb(path.join(tmpDir, "site.db"));
  const passwordHash = await hashPassword(TEST_PASSWORD);
  const app = buildApp({
    db,
    dataDir: tmpDir,
    passwordHash,
    allowLocalhostOrigin: true,
  });

  t.after(async () => {
    await app.close();
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  const loginRes = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    headers: { origin: ORIGIN, "content-type": "application/json" },
    payload: JSON.stringify({ password: TEST_PASSWORD }),
  });
  const cookie = extractCookiePair(loginRes.headers["set-cookie"]);
  const { csrfToken } = loginRes.json();
  const headers = {
    origin: ORIGIN,
    cookie,
    "x-csrf-token": csrfToken,
    "content-type": "application/json",
  };

  // Create post with malicious external iframe + legitimate local animation iframe
  const createRes = await app.inject({
    method: "POST",
    url: "/api/admin/posts",
    headers,
    payload: JSON.stringify({
      title: "STM32 串口 DMA 双缓冲笔记",
      slug: "stm32-uart-dma",
      publishedAt: "2026.12.25",
      summary: "用空闲中断配合 DMA 实现不定长帧接收。",
      coverUrl: "",
      bodyHtml:
        '<h2>实现要点</h2><p>正文段落</p><iframe src="https://evil.example.com/x"></iframe><figure class="np-embed"><iframe src="posts/pid-animation.html" title="动画"></iframe></figure>',
    }),
  });
  assert.equal(createRes.statusCode, 201);
  const created = createRes.json().post;
  assert.equal(created.slug, "stm32-uart-dma");
  assert.ok(!created.bodyHtml.includes("evil.example.com"));
  assert.ok(created.bodyHtml.includes('src="posts/pid-animation.html"'));

  // Update post
  const updateRes = await app.inject({
    method: "PUT",
    url: `/api/admin/posts/${created.id}`,
    headers,
    payload: JSON.stringify({
      baseUpdatedAt: created.updatedAt,
      title: "STM32 串口 DMA 双缓冲笔记（修订）",
      slug: "stm32-uart-dma",
      publishedAt: "2026.12.25",
      summary: "修订摘要",
      coverUrl: "",
      bodyHtml: "<h2>修订正文</h2><p>更新完成</p>",
    }),
  });
  assert.equal(updateRes.statusCode, 200);

  // Stale baseUpdatedAt -> 409 conflict
  const staleRes = await app.inject({
    method: "PUT",
    url: `/api/admin/posts/${created.id}`,
    headers,
    payload: JSON.stringify({
      baseUpdatedAt: created.updatedAt,
      title: "过期覆盖",
      slug: "stm32-uart-dma",
    }),
  });
  assert.equal(staleRes.statusCode, 409);

  // Delete post
  const updatedPost = updateRes.json().post;
  const delRes = await app.inject({
    method: "DELETE",
    url: `/api/admin/posts/${created.id}`,
    headers,
    payload: JSON.stringify({ baseUpdatedAt: updatedPost.updatedAt }),
  });
  assert.equal(delRes.statusCode, 200);
});

test("public HTML pages comply with strict CSP and admin.html carries noindex", async (t) => {
  const publicDir = path.join(repoRoot, "public");
  const htmlFiles = [
    path.join(publicDir, "index.html"),
    path.join(publicDir, "admin.html"),
    path.join(publicDir, "about.html"),
    ...fs
      .readdirSync(path.join(publicDir, "posts"))
      .filter((f) => f.endsWith(".html"))
      .map((f) => path.join(publicDir, "posts", f)),
    ...fs
      .readdirSync(path.join(publicDir, "projects"))
      .filter((f) => f.endsWith(".html"))
      .map((f) => path.join(publicDir, "projects", f)),
  ];

  for (const file of htmlFiles) {
    const html = fs.readFileSync(file, "utf8");
    const rel = path.relative(repoRoot, file);
    assert.doesNotMatch(
      html,
      /<script(?![^>]*\bsrc=)[^>]*>/i,
      `${rel} must not contain inline <script>`
    );
    assert.doesNotMatch(
      html,
      /<style[\s>]/i,
      `${rel} must not contain inline <style>`
    );
    assert.doesNotMatch(
      html,
      /\sstyle\s*=\s*["']/i,
      `${rel} must not contain inline style="" attributes`
    );
    assert.doesNotMatch(
      html,
      /\son(?:click|load|error|input|change|submit|keydown|keyup)\s*=/i,
      `${rel} must not contain inline on* event handlers`
    );
  }

  const indexHtml = fs.readFileSync(path.join(publicDir, "index.html"), "utf8");
  assert.doesNotMatch(indexHtml, /admin\.html/i, "index.html must not link to admin.html");

  const adminHtml = fs.readFileSync(path.join(publicDir, "admin.html"), "utf8");
  assert.match(adminHtml, /name=["']robots["'][^>]*content=["']noindex,\s*nofollow["']/i);
  assert.doesNotMatch(
    adminHtml,
    /name=["']username["']|type=["']email["'][^>]*id=["']admin-user/i,
    "admin login must remain password-only"
  );

  // Verify static serving attaches strict CSP & X-Robots-Tag headers
  const tmpDir = makeTempDir();
  const db = openDb(path.join(tmpDir, "site.db"));
  const app = buildApp({ db, dataDir: tmpDir, publicDir });
  t.after(async () => {
    await app.close();
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  const homeRes = await app.inject({ method: "GET", url: "/" });
  assert.equal(homeRes.statusCode, 200);
  assert.match(String(homeRes.headers["content-security-policy"]), /script-src 'self'/);
  assert.match(String(homeRes.headers["content-security-policy"]), /frame-ancestors 'self'/);

  const adminRes = await app.inject({ method: "GET", url: "/admin.html" });
  assert.equal(adminRes.statusCode, 200);
  assert.equal(adminRes.headers["x-robots-tag"], "noindex, nofollow");
  assert.match(String(adminRes.headers["content-security-policy"]), /frame-ancestors 'none'/);

  for (const oldUrl of [
    "/posts/car-line-following-pid.html",
    "/posts/pid-animation.html",
    "/posts/state-machine.html",
    "/projects/reuleaux-triangle.html",
    "/projects/car3.html",
  ]) {
    const r = await app.inject({ method: "GET", url: oldUrl });
    assert.equal(r.statusCode, 200, `expected 200 for ${oldUrl}`);
  }
});

test("GET /api/favicon returns 128x128 rounded-square PNG and updates when avatar changes", async (t) => {
  const tmpDir = makeTempDir();
  const uploadsDir = path.join(tmpDir, "uploads");
  fs.mkdirSync(uploadsDir, { recursive: true });
  const db = openDb(path.join(tmpDir, "site.db"));
  const passwordHash = await hashPassword(TEST_PASSWORD);
  const app = buildApp({
    db,
    dataDir: tmpDir,
    uploadsDir,
    passwordHash,
    allowLocalhostOrigin: true,
  });

  t.after(async () => {
    await app.close();
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  // 1. Default fallback avatar -> 128x128 PNG + ETag/304
  const defaultRes = await app.inject({ method: "GET", url: "/api/favicon" });
  assert.equal(defaultRes.statusCode, 200);
  assert.equal(defaultRes.headers["content-type"], "image/png");
  const etag1 = String(defaultRes.headers["etag"]);
  assert.match(etag1, /^"fav-[0-9a-f]{16}"$/);
  const meta1 = await sharp(defaultRes.rawPayload).metadata();
  assert.equal(meta1.format, "png");
  assert.equal(meta1.width, 128);
  assert.equal(meta1.height, 128);

  const notMod = await app.inject({
    method: "GET",
    url: "/api/favicon",
    headers: { "if-none-match": etag1 },
  });
  assert.equal(notMod.statusCode, 304);

  // 2. Replace profile avatarUrl with a new uploaded WebP -> favicon ETag changes
  const newAvatarFile = "avatar-new-test.webp";
  await sharp({
    create: { width: 120, height: 120, channels: 3, background: { r: 10, g: 120, b: 255 } },
  })
    .webp()
    .toFile(path.join(uploadsDir, newAvatarFile));

  const loginRes = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    headers: { origin: ORIGIN, "content-type": "application/json" },
    payload: JSON.stringify({ password: TEST_PASSWORD }),
  });
  const cookie = extractCookiePair(loginRes.headers["set-cookie"]);
  const { csrfToken } = loginRes.json();

  const saveRes = await app.inject({
    method: "PUT",
    url: "/api/admin/profile",
    headers: {
      origin: ORIGIN,
      cookie,
      "x-csrf-token": csrfToken,
      "content-type": "application/json",
    },
    payload: JSON.stringify({
      baseUpdatedAt: null,
      name: "Yihan",
      avatarUrl: `/uploads/${newAvatarFile}`,
    }),
  });
  assert.equal(saveRes.statusCode, 200);

  const updatedRes = await app.inject({ method: "GET", url: "/api/favicon" });
  assert.equal(updatedRes.statusCode, 200);
  const etag2 = String(updatedRes.headers["etag"]);
  assert.notEqual(etag2, etag1, "favicon ETag must update when avatar changes");
  const meta2 = await sharp(updatedRes.rawPayload).metadata();
  assert.equal(meta2.format, "png");
  assert.equal(meta2.width, 128);
  assert.equal(meta2.height, 128);
});
