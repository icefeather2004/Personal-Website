import sanitizeHtml from "sanitize-html";

export class ValidationError extends Error {
  constructor(message, field = "") {
    super(message);
    this.name = "ValidationError";
    this.statusCode = 400;
    this.field = field;
  }
}

const UPLOAD_PATH_RE = /^\/uploads\/[a-zA-Z0-9._-]+\.(?:webp|png|jpe?g|gif)$/;
const LOCAL_EMBED_RE = /^(?:\/)?posts\/[a-zA-Z0-9._-]+\.html$/;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function cleanText(value, maxLen = 200) {
  if (value === null || value === undefined) return "";
  return String(value).replace(/\s+/g, " ").trim().slice(0, maxLen);
}

export function cleanMultilineText(value, maxLen = 1000) {
  if (value === null || value === undefined) return "";
  return String(value).replace(/\r\n/g, "\n").trim().slice(0, maxLen);
}

/**
 * Strict URL validator with protocol whitelist.
 * Rejects javascript:, data:, vbscript:, file:, etc.
 */
export function sanitizeUrl(
  raw,
  {
    allowMailto = false,
    allowAnchor = false,
    allowLocalUpload = false,
    allowRelativePage = false,
    strict = false,
    field = "url",
  } = {}
) {
  const val = String(raw ?? "").trim();
  if (!val) return "";

  if (allowAnchor && val.startsWith("#")) {
    return val.slice(0, 200);
  }

  if (allowLocalUpload && UPLOAD_PATH_RE.test(val)) {
    return val;
  }

  if (
    allowRelativePage &&
    /^(?:posts|projects)\/[a-zA-Z0-9._-]+\.html(?:#[a-zA-Z0-9_-]+)?$/.test(val)
  ) {
    return val;
  }

  try {
    const parsed = new URL(val);
    const proto = parsed.protocol.toLowerCase();
    if (proto === "http:" || proto === "https:") {
      return parsed.toString();
    }
    if (allowMailto && proto === "mailto:") {
      return val.slice(0, 256);
    }
  } catch {
    // fall through
  }

  if (strict) {
    throw new ValidationError(`链接格式或协议不受支持: ${field}`, field);
  }
  return "";
}

export function sanitizeMediaUrl(raw, { strict = false, field = "image" } = {}) {
  const val = String(raw ?? "").trim();
  if (!val) return "";
  if (UPLOAD_PATH_RE.test(val)) return val;
  try {
    const parsed = new URL(val);
    if (parsed.protocol === "https:") return parsed.toString();
  } catch {
    // fall through
  }
  if (strict) {
    throw new ValidationError(`图片地址必须是 /uploads/... 或 https:// 链接`, field);
  }
  return "";
}

function positiveIntAttr(val) {
  const n = Number.parseInt(String(val ?? ""), 10);
  return Number.isFinite(n) && n > 0 && n <= 10000 ? String(n) : undefined;
}

export function sanitizeBodyHtml(dirtyHtml) {
  const input = typeof dirtyHtml === "string" ? dirtyHtml : "";
  if (!input.trim()) return "";

  const cleaned = sanitizeHtml(input, {
    allowedTags: [
      "h2",
      "h3",
      "h4",
      "p",
      "strong",
      "em",
      "s",
      "code",
      "pre",
      "blockquote",
      "ul",
      "ol",
      "li",
      "figure",
      "iframe",
      "img",
      "figcaption",
      "a",
      "table",
      "thead",
      "tbody",
      "tr",
      "th",
      "td",
      "hr",
      "br",
    ],
    disallowedTagsMode: "discard",
    allowedAttributes: {
      a: ["href", "target", "rel"],
      figure: ["class"],
      iframe: ["src", "title", "loading"],
      img: ["src", "alt", "width", "height", "loading", "decoding"],
      th: ["scope", "colspan", "rowspan"],
      td: ["colspan", "rowspan"],
    },
    // Enforce URL scheme checks inside sanitize-html and our custom transformTags
    allowedSchemes: ["http", "https", "mailto"],
    allowedSchemesByTag: {
      img: ["https"],
    },
    allowProtocolRelative: false,
    transformTags: {
      h1: "h2",
      b: "strong",
      i: "em",
      del: "s",
      a(tagName, attribs) {
        const safeHref = sanitizeUrl(attribs.href, {
          allowMailto: true,
          allowAnchor: true,
          allowRelativePage: true,
          strict: false,
        });
        if (!safeHref) {
          return { tagName: "span", attribs: {} };
        }
        const nextAttribs = { href: safeHref };
        if (/^https?:\/\//i.test(safeHref)) {
          nextAttribs.target = "_blank";
          nextAttribs.rel = "noopener noreferrer";
        }
        return { tagName, attribs: nextAttribs };
      },
      figure(tagName, attribs) {
        const cls = String(attribs.class || "")
          .split(/\s+/)
          .filter((c) => c === "np-embed")
          .join(" ");
        return {
          tagName,
          attribs: cls ? { class: cls } : {},
        };
      },
      iframe(tagName, attribs) {
        let rawSrc = String(attribs.src || "").trim();
        if (rawSrc === "pid-animation.html") {
          rawSrc = "posts/pid-animation.html";
        }
        if (!LOCAL_EMBED_RE.test(rawSrc)) {
          return { tagName: "span", attribs: {} };
        }
        const cleanSrc = rawSrc.replace(/^\//, "");
        return {
          tagName,
          attribs: {
            src: cleanSrc,
            title: cleanText(attribs.title || "交互演示", 160),
            loading: "lazy",
          },
        };
      },
      img(tagName, attribs) {
        const safeSrc = sanitizeMediaUrl(attribs.src, { strict: false });
        if (!safeSrc) {
          return { tagName: "span", attribs: {} };
        }
        const nextAttribs = {
          src: safeSrc,
          alt: cleanText(attribs.alt ?? "", 240),
          loading: "lazy",
          decoding: "async",
        };
        const w = positiveIntAttr(attribs.width);
        const h = positiveIntAttr(attribs.height);
        if (w) nextAttribs.width = w;
        if (h) nextAttribs.height = h;
        return { tagName, attribs: nextAttribs };
      },
      th(tagName, attribs) {
        const next = {};
        if (attribs.scope === "row" || attribs.scope === "col") {
          next.scope = attribs.scope;
        }
        const cs = positiveIntAttr(attribs.colspan);
        const rs = positiveIntAttr(attribs.rowspan);
        if (cs && Number(cs) <= 20) next.colspan = cs;
        if (rs && Number(rs) <= 50) next.rowspan = rs;
        return { tagName, attribs: next };
      },
      td(tagName, attribs) {
        const next = {};
        const cs = positiveIntAttr(attribs.colspan);
        const rs = positiveIntAttr(attribs.rowspan);
        if (cs && Number(cs) <= 20) next.colspan = cs;
        if (rs && Number(rs) <= 50) next.rowspan = rs;
        return { tagName, attribs: next };
      },
    },
  });

  // Strip empty <p><br></p> editor artifacts
  return cleaned.replace(/<p>\s*(?:<br\s*\/?>\s*)+<\/p>/gi, "").trim();
}

export function normalizeStack(raw) {
  let items = [];
  if (Array.isArray(raw)) {
    items = raw;
  } else if (typeof raw === "string") {
    items = raw.split(/[,，]/);
  }
  const seen = new Set();
  const out = [];
  for (const item of items) {
    const tag = cleanText(item, 40);
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    out.push(tag);
    if (out.length >= 20) break;
  }
  return out;
}

export function normalizeLinks(raw, { allowMailto = false, field = "links" } = {}) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const label = cleanText(item.label, 60);
    const url = sanitizeUrl(item.url, {
      allowMailto,
      strict: true,
      field,
    });
    if (!url) continue;
    const entry = { label: label || url, url };
    if (item.icon) {
      entry.icon = cleanText(item.icon, 32);
    }
    out.push(entry);
    if (out.length >= 12) break;
  }
  return out;
}

export function normalizeMetrics(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const value = cleanText(item.value, 40);
    const label = cleanText(item.label, 60);
    const note = cleanText(item.note, 120);
    if (!value && !label) continue;
    out.push({ value, label, note });
    if (out.length >= 8) break;
  }
  return out;
}

export function normalizeProfile(input) {
  if (!input || typeof input !== "object") {
    throw new ValidationError("站点资料格式无效", "profile");
  }
  const name = cleanText(input.name, 80);
  if (!name) {
    throw new ValidationError("姓名不能为空", "name");
  }

  const rawAboutProps =
    input.aboutProps && typeof input.aboutProps === "object"
      ? input.aboutProps
      : {};

  return {
    name,
    role: cleanText(input.role, 120),
    headline: cleanText(input.headline, 200),
    lede: cleanMultilineText(input.lede, 600),
    bio: cleanMultilineText(input.bio, 600),
    aboutTitle: cleanText(input.aboutTitle || "关于我", 120) || "关于我",
    aboutCoverUrl: sanitizeMediaUrl(input.aboutCoverUrl, {
      strict: true,
      field: "aboutCoverUrl",
    }),
    aboutProps: {
      identity: cleanText(rawAboutProps.identity ?? input.role, 120),
      focus: cleanText(rawAboutProps.focus, 160),
      now: cleanText(rawAboutProps.now, 160),
      email: cleanText(rawAboutProps.email ?? input.email, 160),
      stack: normalizeStack(rawAboutProps.stack),
      repo: sanitizeUrl(rawAboutProps.repo, {
        strict: true,
        field: "aboutProps.repo",
      }),
    },
    about: sanitizeBodyHtml(input.about),
    email: cleanText(input.email, 160),
    github: sanitizeUrl(input.github, { strict: true, field: "github" }),
    avatarUrl: sanitizeMediaUrl(input.avatarUrl, {
      strict: true,
      field: "avatarUrl",
    }),
    socialLinks: normalizeLinks(input.socialLinks, {
      allowMailto: true,
      field: "socialLinks",
    }),
  };
}

export function validateSlug(raw) {
  const slug = String(raw ?? "").trim().toLowerCase();
  if (!slug || slug.length > 80 || !SLUG_RE.test(slug)) {
    throw new ValidationError(
      "作品标识 (slug) 需为小写字母、数字或连字符，例如 reuleaux-triangle",
      "slug"
    );
  }
  return slug;
}

export function normalizeWork(input) {
  if (!input || typeof input !== "object") {
    throw new ValidationError("作品数据格式无效", "work");
  }
  const title = cleanText(input.title, 160);
  if (!title) {
    throw new ValidationError("作品标题不能为空", "title");
  }
  const slug = validateSlug(input.slug);
  const rawProps =
    input.props && typeof input.props === "object" ? input.props : {};

  let sortOrder = 0;
  if (input.sortOrder !== undefined && input.sortOrder !== null && input.sortOrder !== "") {
    const parsed = Number.parseInt(String(input.sortOrder), 10);
    if (!Number.isFinite(parsed) || parsed < -10000 || parsed > 100000) {
      throw new ValidationError("排序值无效", "sortOrder");
    }
    sortOrder = parsed;
  }

  return {
    slug,
    title,
    sortOrder,
    data: {
      lede: cleanMultilineText(input.lede, 600),
      category: cleanText(input.category, 80),
      year: cleanText(input.year, 40),
      coverUrl: sanitizeMediaUrl(input.coverUrl, {
        strict: true,
        field: "coverUrl",
      }),
      props: {
        role: cleanText(rawProps.role, 120),
        time: cleanText(rawProps.time, 120),
        platform: cleanText(rawProps.platform, 200),
        status: cleanText(rawProps.status, 200),
        stack: normalizeStack(rawProps.stack),
        repo: sanitizeUrl(rawProps.repo, {
          strict: true,
          field: "props.repo",
        }),
      },
      links: normalizeLinks(input.links, {
        allowMailto: false,
        field: "links",
      }),
      metrics: normalizeMetrics(input.metrics),
      bodyHtml: sanitizeBodyHtml(input.bodyHtml),
    },
  };
}

export function normalizePost(input) {
  if (!input || typeof input !== "object") {
    throw new ValidationError("帖子数据格式无效", "post");
  }
  const title = cleanText(input.title, 160);
  if (!title) {
    throw new ValidationError("帖子标题不能为空", "title");
  }
  const slug = validateSlug(input.slug);

  let sortOrder = 0;
  if (
    input.sortOrder !== undefined &&
    input.sortOrder !== null &&
    input.sortOrder !== ""
  ) {
    const parsed = Number.parseInt(String(input.sortOrder), 10);
    if (!Number.isFinite(parsed) || parsed < -10000 || parsed > 100000) {
      throw new ValidationError("排序值无效", "sortOrder");
    }
    sortOrder = parsed;
  }

  return {
    slug,
    title,
    sortOrder,
    data: {
      summary: cleanMultilineText(input.summary, 600),
      publishedAt: cleanText(input.publishedAt, 40),
      coverUrl: sanitizeMediaUrl(input.coverUrl, {
        strict: true,
        field: "coverUrl",
      }),
      bodyHtml: sanitizeBodyHtml(input.bodyHtml),
    },
  };
}
