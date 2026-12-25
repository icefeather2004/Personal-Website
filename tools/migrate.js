import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { openDb, bumpContentVersion } from "../server/src/db.js";
import {
  cleanText,
  normalizePost,
  normalizeProfile,
  normalizeStack,
  normalizeWork,
} from "../server/src/sanitize.js";
import { processAndSaveImage } from "../server/src/uploads.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "..");

function decodeHtmlEntities(str) {
  return String(str || "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

function stripTags(html) {
  return decodeHtmlEntities(String(html || "").replace(/<[^>]*>/g, ""));
}

/**
 * Extracts balanced innerHTML of an element matching id="<targetId>".
 */
export function extractInnerHtmlById(html, targetId) {
  const openRe = new RegExp(
    `<([a-z0-9]+)\\b[^>]*\\bid=["']${targetId}["'][^>]*>`,
    "i"
  );
  const match = openRe.exec(html);
  if (!match) return "";

  const tag = match[1].toLowerCase();
  const contentStart = match.index + match[0].length;
  const tagTokenRe = new RegExp(`<(\\/)?${tag}\\b[^>]*>`, "gi");
  tagTokenRe.lastIndex = contentStart;

  let depth = 1;
  let tok;
  while ((tok = tagTokenRe.exec(html)) !== null) {
    const full = tok[0];
    const isClose = Boolean(tok[1]);
    const selfClosing = /\/>$/.test(full);
    if (isClose) {
      depth--;
      if (depth === 0) {
        return html.slice(contentStart, tok.index);
      }
    } else if (!selfClosing) {
      depth++;
    }
  }
  return "";
}

function extractTextByClass(html, className) {
  const re = new RegExp(
    `<([a-z0-9]+)\\b[^>]*\\bclass=["'][^"']*\\b${className}\\b[^"']*["'][^>]*>([\\s\\S]*?)<\\/\\1>`,
    "i"
  );
  const m = re.exec(html);
  return m ? cleanText(stripTags(m[2]), 600) : "";
}

function extractPropMap(html) {
  const props = {};
  const re =
    /<([a-z0-9]+)\b[^>]*\bdata-prop=["']([a-z0-9_-]+)["'][^>]*>([\s\S]*?)<\/\1>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    props[m[2]] = cleanText(stripTags(m[3]), 400);
  }
  return props;
}

function extractAttrById(html, targetId, attrName) {
  const re = new RegExp(
    `<[a-z0-9]+\\b[^>]*\\bid=["']${targetId}["'][^>]*>`,
    "i"
  );
  const m = re.exec(html);
  if (!m) return "";
  const attrRe = new RegExp(`\\b${attrName}=["']([^"']*)["']`, "i");
  const am = attrRe.exec(m[0]);
  return am ? decodeHtmlEntities(am[1]).trim() : "";
}

function extractSocialLinks(indexHtml) {
  const links = [];
  const blockRe =
    /<a\b[^>]*\bclass=["'][^"']*\bhome-social-link\b[^"']*["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = blockRe.exec(indexHtml)) !== null) {
    const tag = m[0];
    const inner = m[1];
    const hrefMatch = /\bhref=["']([^"']+)["']/i.exec(tag);
    if (!hrefMatch) continue;
    const url = decodeHtmlEntities(hrefMatch[1]).trim();
    const label = cleanText(stripTags(inner), 40);
    let icon = "";
    const iconMatch = /\bicon-([a-z0-9_-]+)\b/i.exec(inner);
    if (iconMatch) icon = iconMatch[1].toLowerCase();
    links.push({ label: label || icon || url, url, ...(icon ? { icon } : {}) });
  }
  return links;
}

async function importLocalAssetImage(db, publicDir, baseHtmlDir, relSrc, uploadsDir, alt = "") {
  if (!relSrc) return "";
  const cleanRel = relSrc.split("?")[0].split("#")[0].trim();
  if (!cleanRel) return "";
  const absPath = path.resolve(baseHtmlDir, cleanRel);
  const absPublic = path.resolve(publicDir);
  if (!absPath.startsWith(absPublic + path.sep) || !fs.existsSync(absPath)) {
    return "";
  }
  const buffer = fs.readFileSync(absPath);
  const stem = crypto.createHash("sha256").update(buffer).digest("hex").slice(0, 16);
  const saved = await processAndSaveImage(db, {
    buffer,
    uploadsDir,
    alt,
    deterministicStem: stem,
  });
  return saved.url;
}

async function rewriteBodyImagesToUploads(db, htmlFragment, { publicDir, baseHtmlDir, uploadsDir }) {
  if (!htmlFragment) return "";
  const imgTagRe = /<img\b[^>]*>/gi;
  const matches = [...htmlFragment.matchAll(imgTagRe)];
  if (!matches.length) return htmlFragment;

  let result = htmlFragment;
  for (const match of matches) {
    const imgTag = match[0];
    const srcMatch = /\bsrc=["']([^"']+)["']/i.exec(imgTag);
    if (!srcMatch) continue;
    const rawSrc = srcMatch[1].trim();
    const altMatch = /\balt=["']([^"']*)["']/i.exec(imgTag);
    const alt = altMatch ? decodeHtmlEntities(altMatch[1]) : "";

    let newUrl = "";
    const dataMatch = /^data:image\/[a-z0-9.+-]+;base64,([a-z0-9+/=\s]+)$/i.exec(rawSrc);
    if (dataMatch) {
      const buffer = Buffer.from(dataMatch[1], "base64");
      const stem = crypto.createHash("sha256").update(buffer).digest("hex").slice(0, 16);
      const saved = await processAndSaveImage(db, {
        buffer,
        uploadsDir,
        alt,
        deterministicStem: stem,
      });
      newUrl = saved.url;
    } else if (!/^https?:\/\//i.test(rawSrc) && !rawSrc.startsWith("/uploads/")) {
      newUrl = await importLocalAssetImage(db, publicDir, baseHtmlDir, rawSrc, uploadsDir, alt);
    }

    if (newUrl) {
      const updatedTag = imgTag.replace(srcMatch[0], `src="${newUrl}"`);
      result = result.replace(imgTag, updatedTag);
    }
  }
  return result;
}

export async function runMigration({
  db,
  publicDir = path.join(repoRoot, "public"),
  uploadsDir,
  force = false,
}) {
  if (!uploadsDir) {
    throw new Error("uploadsDir is required for runMigration");
  }

  const indexPath = path.join(publicDir, "index.html");
  const aboutPath = path.join(publicDir, "about.html");
  if (!fs.existsSync(indexPath) || !fs.existsSync(aboutPath)) {
    throw new Error(`找不到静态站源文件: ${publicDir}`);
  }

  const indexHtml = fs.readFileSync(indexPath, "utf8");
  const aboutHtml = fs.readFileSync(aboutPath, "utf8");

  // 1. Migrate avatar & about cover
  const avatarSrc =
    extractAttrById(indexHtml, "brand-avatar", "src") || "assets/avatar.webp";
  const avatarUrl = await importLocalAssetImage(
    db,
    publicDir,
    publicDir,
    avatarSrc,
    uploadsDir,
    "头像"
  );

  const aboutCoverSrc =
    extractAttrById(aboutHtml, "np-cover-img", "src") ||
    extractAttrById(aboutHtml, "np-cover-img", "data-default-src");
  const aboutCoverUrl = await importLocalAssetImage(
    db,
    publicDir,
    publicDir,
    aboutCoverSrc,
    uploadsDir,
    "关于我封面"
  );

  // 2. Extract profile
  const aboutPropsMap = extractPropMap(aboutHtml);
  const rawAboutBody = await rewriteBodyImagesToUploads(
    db,
    extractInnerHtmlById(aboutHtml, "np-content"),
    { publicDir, baseHtmlDir: publicDir, uploadsDir }
  );

  const parsedSocialLinks = extractSocialLinks(indexHtml);
  const socialLinks = parsedSocialLinks.length
    ? parsedSocialLinks
    : [
        { label: "YouTube", url: "https://www.youtube.com/@%E7%BE%BD2004", icon: "youtube" },
        { label: "GitHub", url: "https://github.com/icefeather2004", icon: "github" },
        { label: "Bilibili", url: "https://space.bilibili.com/442436849", icon: "bilibili" },
        { label: "Email", url: "mailto:icefeather2004@gmail.com", icon: "email" },
      ];
  const githubSocial = socialLinks.find((l) => l.icon === "github");
  const emailFromMailto = socialLinks
    .find((l) => l.url.toLowerCase().startsWith("mailto:"))
    ?.url.replace(/^mailto:/i, "");

  const profilePayload = normalizeProfile({
    name: extractTextByClass(indexHtml, "home-name") || "Yihan",
    role:
      extractTextByClass(indexHtml, "home-role") ||
      aboutPropsMap.identity ||
      "嵌入式开发者",
    headline: "",
    lede: cleanText(stripTags(extractInnerHtmlById(indexHtml, "home-lede")), 600),
    bio: cleanText(stripTags(extractInnerHtmlById(aboutHtml, "np-lede")), 600),
    aboutTitle:
      cleanText(stripTags(extractInnerHtmlById(aboutHtml, "np-title")), 120) ||
      "关于我",
    aboutCoverUrl,
    aboutProps: {
      identity: aboutPropsMap.identity || "",
      focus: aboutPropsMap.focus || "",
      now: aboutPropsMap.now || "",
      email: aboutPropsMap.email || emailFromMailto || "",
      stack: normalizeStack(aboutPropsMap.stack || ""),
      repo: /^https?:\/\//i.test(aboutPropsMap.repo || "")
        ? aboutPropsMap.repo
        : "",
    },
    about: rawAboutBody,
    email: aboutPropsMap.email || emailFromMailto || "",
    github: githubSocial ? githubSocial.url : "",
    avatarUrl,
    socialLinks,
  });

  // 3. Extract works
  const workDefs = [
    {
      id: "work_reuleaux-triangle",
      slug: "reuleaux-triangle",
      file: path.join(publicDir, "projects", "reuleaux-triangle.html"),
      category: "嵌入式",
      defaultYear: "2026",
      sortOrder: 0,
    },
    {
      id: "work_car3",
      slug: "car3",
      file: path.join(publicDir, "projects", "car3.html"),
      category: "嵌入式",
      defaultYear: "2024",
      sortOrder: 1,
    },
  ];

  const preparedWorks = [];
  for (const def of workDefs) {
    if (!fs.existsSync(def.file)) continue;
    const wHtml = fs.readFileSync(def.file, "utf8");
    const wDir = path.dirname(def.file);
    const propsMap = extractPropMap(wHtml);
    const title =
      cleanText(stripTags(extractInnerHtmlById(wHtml, "np-title")), 160) ||
      def.slug;
    const lede = cleanText(
      stripTags(extractInnerHtmlById(wHtml, "np-lede")),
      600
    );

    const coverSrc =
      extractAttrById(wHtml, "np-cover-img", "src") ||
      extractAttrById(wHtml, "np-cover-img", "data-default-src");
    const coverUrl = await importLocalAssetImage(
      db,
      publicDir,
      wDir,
      coverSrc,
      uploadsDir,
      `${title} 封面`
    );

    const rawBody = await rewriteBodyImagesToUploads(
      db,
      extractInnerHtmlById(wHtml, "np-content"),
      { publicDir, baseHtmlDir: wDir, uploadsDir }
    );

    const repoUrl = /^https?:\/\//i.test(propsMap.repo || "")
      ? propsMap.repo
      : "";
    const links = repoUrl ? [{ label: "源码仓库", url: repoUrl }] : [];
    const yearMatch = /\b(20\d{2})\b/.exec(`${title} ${propsMap.time || ""}`);
    const year = yearMatch ? yearMatch[1] : def.defaultYear;

    const normalized = normalizeWork({
      slug: def.slug,
      title,
      sortOrder: def.sortOrder,
      lede,
      category: def.category,
      year,
      coverUrl,
      props: {
        role: propsMap.role || "",
        time: propsMap.time || "",
        platform: propsMap.platform || "",
        status: propsMap.status || "",
        stack: normalizeStack(propsMap.stack || ""),
        repo: repoUrl,
      },
      links,
      metrics: [],
      bodyHtml: rawBody,
    });

    preparedWorks.push({
      id: def.id,
      ...normalized,
    });
  }

  // 4. Extract static posts (4 baked posts)
  const postDefs = [
    {
      id: "p_car_line_following_pid",
      slug: "car-line-following-pid",
      file: path.join(publicDir, "posts", "car-line-following-pid.html"),
      fallbackCover: "assets/covers/car-line-following-pid.webp",
      sortOrder: 0,
    },
    {
      id: "p_state_machine",
      slug: "state-machine",
      file: path.join(publicDir, "posts", "state-machine.html"),
      fallbackCover: "assets/covers/state-machine.webp",
      sortOrder: 1,
    },
    {
      id: "p_three_led_timer",
      slug: "three-led-timer",
      file: path.join(publicDir, "posts", "three-led-timer.html"),
      fallbackCover: "assets/covers/three-led-timer.webp",
      sortOrder: 2,
    },
    {
      id: "p_flowing_led_state_machine",
      slug: "flowing-led-state-machine",
      file: path.join(publicDir, "posts", "flowing-led-state-machine.html"),
      fallbackCover: "assets/covers/flowing-led-state-machine.webp",
      sortOrder: 3,
    },
  ];

  const preparedPosts = [];
  for (const pDef of postDefs) {
    if (!fs.existsSync(pDef.file)) continue;
    const pHtml = fs.readFileSync(pDef.file, "utf8");
    const pDir = path.dirname(pDef.file);

    const pTitle =
      cleanText(stripTags(extractInnerHtmlById(pHtml, "post-title")), 160) ||
      pDef.slug;
    const pSummary = cleanText(
      stripTags(extractInnerHtmlById(pHtml, "post-summary")),
      600
    );
    const pDate = cleanText(
      stripTags(extractInnerHtmlById(pHtml, "post-date")),
      40
    );

    const existingPostRow = db
      .prepare("SELECT id FROM posts WHERE slug = ?")
      .get(pDef.slug);
    if (existingPostRow && !force) {
      continue;
    }

    const coverSrc = extractAttrById(pHtml, "post-cover-img", "src");
    let pCoverUrl = "";
    if (coverSrc) {
      pCoverUrl = await importLocalAssetImage(
        db,
        publicDir,
        pDir,
        coverSrc,
        uploadsDir,
        `${pTitle} 封面`
      );
    }
    if (!pCoverUrl && pDef.fallbackCover) {
      pCoverUrl = await importLocalAssetImage(
        db,
        publicDir,
        publicDir,
        pDef.fallbackCover,
        uploadsDir,
        `${pTitle} 封面`
      );
    }

    const rawPostBody = await rewriteBodyImagesToUploads(
      db,
      extractInnerHtmlById(pHtml, "post-content"),
      { publicDir, baseHtmlDir: pDir, uploadsDir }
    );

    const normalizedPost = normalizePost({
      slug: pDef.slug,
      title: pTitle,
      sortOrder: pDef.sortOrder,
      summary: pSummary,
      publishedAt: pDate,
      coverUrl: pCoverUrl,
      bodyHtml: rawPostBody,
    });

    preparedPosts.push({
      id: pDef.id,
      ...normalizedPost,
    });
  }

  // 5. Write into SQLite transactionally
  const nowIso = new Date().toISOString();
  const summary = db.transaction(() => {
    let profileWritten = false;
    let worksWritten = 0;
    let postsWritten = 0;

    const existingProfile = db
      .prepare("SELECT id FROM profile WHERE id = 1")
      .get();
    if (!existingProfile || force) {
      db.prepare(
        `INSERT INTO profile (id, data, updated_at)
         VALUES (1, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           data = excluded.data,
           updated_at = excluded.updated_at`
      ).run(JSON.stringify(profilePayload), nowIso);
      profileWritten = true;
    }

    for (const w of preparedWorks) {
      const existingWork = db
        .prepare("SELECT id FROM works WHERE slug = ?")
        .get(w.slug);
      if (!existingWork || force) {
        const targetId = existingWork ? existingWork.id : w.id;
        db.prepare(
          `INSERT INTO works (id, slug, title, sort_order, data, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             slug = excluded.slug,
             title = excluded.title,
             sort_order = excluded.sort_order,
             data = excluded.data,
             updated_at = excluded.updated_at`
        ).run(
          targetId,
          w.slug,
          w.title,
          w.sortOrder,
          JSON.stringify(w.data),
          nowIso,
          nowIso
        );
        worksWritten++;
      }
    }

    for (const p of preparedPosts) {
      const existingPost = db
        .prepare("SELECT id FROM posts WHERE slug = ?")
        .get(p.slug);
      if (!existingPost || force) {
        const targetId = existingPost ? existingPost.id : p.id;
        db.prepare(
          `INSERT INTO posts (id, slug, title, sort_order, data, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             slug = excluded.slug,
             title = excluded.title,
             sort_order = excluded.sort_order,
             data = excluded.data,
             updated_at = excluded.updated_at`
        ).run(
          targetId,
          p.slug,
          p.title,
          p.sortOrder,
          JSON.stringify(p.data),
          nowIso,
          nowIso
        );
        postsWritten++;
      }
    }

    let version = Number(
      db.prepare("SELECT value FROM meta WHERE key = 'content_version'").get()
        ?.value || 1
    );
    if (profileWritten || worksWritten > 0 || postsWritten > 0) {
      version = bumpContentVersion(db);
    }

    return {
      profileWritten,
      worksWritten,
      postsWritten,
      version,
      mediaCount: db.prepare("SELECT COUNT(*) AS c FROM media").get().c,
    };
  })();

  return summary;
}

// CLI entrypoint
const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  const force = process.argv.includes("--force");
  const dataDir =
    process.env.DATA_DIR || path.join(repoRoot, "server", "data");
  const dbPath = process.env.DATABASE_PATH || path.join(dataDir, "site.db");
  const uploadsDir =
    process.env.UPLOADS_DIR || path.join(dataDir, "uploads");
  const publicDir =
    process.env.PUBLIC_DIR || path.join(repoRoot, "public");

  const db = openDb(dbPath);
  try {
    const result = await runMigration({ db, publicDir, uploadsDir, force });
    console.log(
      JSON.stringify(
        {
          ok: true,
          dbPath,
          uploadsDir,
          force,
          ...result,
        },
        null,
        2
      )
    );
  } finally {
    db.close();
  }
}
