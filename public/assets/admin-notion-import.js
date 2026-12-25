(function () {
  "use strict";

  function cleanText(text) {
    return String(text || "").replace(/\s+/g, " ").trim();
  }

  function cleanTitle(text) {
    return cleanText(text)
      .replace(/\s*[|·-]\s*Notion\s*$/i, "")
      .trim();
  }

  function baseName(p) {
    const name = String(p || "").split("/").pop() || "";
    return name.replace(/\.[^.]+$/, "");
  }

  function decodePath(p) {
    try {
      return decodeURIComponent(p);
    } catch {
      return p;
    }
  }

  function normalizePath(p) {
    const parts = [];
    String(p || "")
      .replace(/\\/g, "/")
      .split("/")
      .forEach((part) => {
        if (!part || part === ".") return;
        if (part === "..") parts.pop();
        else parts.push(part);
      });
    return parts.join("/");
  }

  function resolveRelativePath(baseFile, src) {
    if (/^(?:data:|https?:|mailto:)/i.test(src)) return null;
    const clean = src.split("#")[0].split("?")[0];
    if (!clean) return null;
    if (clean.charAt(0) === "/") {
      return normalizePath(decodePath(clean.slice(1)));
    }
    const baseDir = baseFile.includes("/")
      ? baseFile.slice(0, baseFile.lastIndexOf("/") + 1)
      : "";
    return normalizePath(baseDir + decodePath(clean));
  }

  function mimeForName(name) {
    const ext = String(name || "").split(".").pop().toLowerCase();
    return (
      {
        png: "image/png",
        jpg: "image/jpeg",
        jpeg: "image/jpeg",
        webp: "image/webp",
        gif: "image/gif",
      }[ext] || ""
    );
  }

  async function readZip(bytes) {
    if (bytes.length < 22) {
      throw new Error("zip 文件不完整");
    }
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let eocd = -1;
    const minimum = Math.max(0, bytes.length - 65557);

    for (let i = bytes.length - 22; i >= minimum; i--) {
      if (view.getUint32(i, true) === 0x06054b50) {
        eocd = i;
        break;
      }
    }
    if (eocd < 0) throw new Error("不是有效的 zip 文件");

    const count = view.getUint16(eocd + 10, true);
    const centralOffset = view.getUint32(eocd + 16, true);
    const entries = [];
    let p = centralOffset;

    for (let n = 0; n < count; n++) {
      if (p + 46 > bytes.length || view.getUint32(p, true) !== 0x02014b50) {
        break;
      }
      const method = view.getUint16(p + 10, true);
      const compSize = view.getUint32(p + 20, true);
      const uncompSize = view.getUint32(p + 24, true);
      const nameLen = view.getUint16(p + 28, true);
      const extraLen = view.getUint16(p + 30, true);
      const commentLen = view.getUint16(p + 32, true);
      const localOffset = view.getUint32(p + 42, true);
      const name = new TextDecoder("utf-8").decode(
        bytes.subarray(p + 46, p + 46 + nameLen)
      );
      entries.push({
        name,
        method,
        compSize,
        uncompSize,
        localOffset,
      });
      p += 46 + nameLen + extraLen + commentLen;
    }

    async function readEntry(entry) {
      const local = entry.localOffset;
      if (view.getUint32(local, true) !== 0x04034b50) {
        throw new Error("zip 条目损坏");
      }
      const localNameLen = view.getUint16(local + 26, true);
      const localExtraLen = view.getUint16(local + 28, true);
      const start = local + 30 + localNameLen + localExtraLen;
      const data = bytes.subarray(start, start + entry.compSize);

      if (entry.method === 0) {
        return new Uint8Array(data);
      }
      if (entry.method === 8) {
        if (typeof DecompressionStream === "undefined") {
          throw new Error("当前浏览器不支持解压 zip，请改用单个 HTML 文件");
        }
        const stream = new Blob([data])
          .stream()
          .pipeThrough(new DecompressionStream("deflate-raw"));
        const buf = await new Response(stream).arrayBuffer();
        return new Uint8Array(buf);
      }
      throw new Error("不支持的 zip 压缩格式");
    }

    return { entries, readEntry };
  }

  function buildZipMap(zip) {
    const map = {};
    zip.entries.forEach((entry) => {
      map[entry.name] = entry;
      map[decodePath(entry.name)] = entry;
    });
    return map;
  }

  function findHtmlEntry(entries) {
    const htmls = entries.filter(
      (entry) =>
        /\.html?$/i.test(entry.name) &&
        !entry.name.startsWith("__MACOSX/") &&
        !/(^|\/)\._/.test(entry.name)
    );
    // Prefer largest/primary Notion article HTML rather than tiny embedded widgets
    htmls.sort(
      (a, b) =>
        a.name.split("/").length - b.name.split("/").length ||
        b.uncompSize - a.uncompSize
    );
    return htmls[0] || null;
  }

  function findZipEntry(zipMap, htmlPath, src) {
    const resolved = resolveRelativePath(htmlPath, src);
    if (!resolved) return null;
    if (zipMap[resolved]) return zipMap[resolved];
    const decoded = decodePath(resolved);
    if (zipMap[decoded]) return zipMap[decoded];

    const base = decoded.split("/").pop();
    for (const key of Object.keys(zipMap)) {
      if (decodePath(key).split("/").pop() === base) {
        return zipMap[key];
      }
    }
    return null;
  }

  function dataUrlToFile(dataUrl, fallbackName) {
    const m = /^data:(image\/(?:png|jpe?g|webp|gif));base64,([a-z0-9+/=\s]+)$/i.exec(
      dataUrl
    );
    if (!m) return null;
    const mime = m[1].toLowerCase();
    const bin = atob(m[2].replace(/\s+/g, ""));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const ext = mime.split("/")[1].replace("jpeg", "jpg");
    return new File([bytes], `${fallbackName}.${ext}`, { type: mime });
  }

  const INLINE_TAGS = new Set([
    "a",
    "strong",
    "b",
    "em",
    "i",
    "s",
    "del",
    "code",
    "span",
    "br",
    "img",
  ]);

  function sanitizeHref(href) {
    const val = String(href || "").trim();
    if (!val) return "";
    if (/^(https?:|mailto:)/i.test(val)) return val;
    if (val.startsWith("#")) return val;
    return "";
  }

  function cleanImg(el) {
    const src = el.getAttribute("src") || el.getAttribute("data-src") || "";
    if (!src) return null;
    const img = document.createElement("img");
    img.setAttribute("src", src);
    img.setAttribute("alt", el.getAttribute("alt") || "");
    img.setAttribute("loading", "lazy");
    return img;
  }

  function hasBlockChild(el) {
    return !!(
      el.querySelector &&
      el.querySelector(
        "p,h1,h2,h3,h4,h5,h6,ul,ol,li,blockquote,pre,table,figure,hr"
      )
    );
  }

  function blockTagFor(el) {
    if (el.tagName.toLowerCase() !== "div") return el.tagName.toLowerCase();
    const cls = typeof el.className === "string" ? el.className : "";
    if (/(^|\s)(heading[-_]?1|heading[-_]?2)(\s|$)/.test(cls)) return "h2";
    if (/(^|\s)heading[-_]?3(\s|$)/.test(cls)) return "h3";
    if (/(^|\s)(bulleted[-_]?list)(\s|$)/.test(cls)) return "ul";
    if (/(^|\s)(numbered[-_]?list)(\s|$)/.test(cls)) return "ol";
    if (/(^|\s)quote(\s|$)/.test(cls)) return "blockquote";
    if (/(^|\s)divider(\s|$)/.test(cls)) return "hr";
    if (/(^|\s)code(\s|$)/.test(cls) && el.querySelector("pre,code")) {
      return "pre";
    }
    return "div";
  }

  function convertClassBlocks(source) {
    Array.from(source.querySelectorAll("div")).forEach((el) => {
      const tag = blockTagFor(el);
      if (tag === "div") return;
      if (tag === "hr") {
        el.replaceWith(document.createElement("hr"));
        return;
      }
      const replacement = document.createElement(tag);
      while (el.firstChild) replacement.appendChild(el.firstChild);
      el.replaceWith(replacement);
    });
  }

  function appendInline(source, target) {
    Array.from(source.childNodes).forEach((node) => {
      if (node.nodeType === 3) {
        target.appendChild(
          document.createTextNode(node.textContent.replace(/\s+/g, " "))
        );
        return;
      }
      if (node.nodeType !== 1) return;
      const tag = node.tagName.toLowerCase();
      if (tag === "br") {
        target.appendChild(document.createElement("br"));
        return;
      }
      if (tag === "img") {
        const img = cleanImg(node);
        if (img) target.appendChild(img);
        return;
      }
      if (tag === "div" || tag === "span" || tag === "section") {
        appendInline(node, target);
        return;
      }
      if (INLINE_TAGS.has(tag)) {
        const inline = sanitizeInline(node);
        if (inline) target.appendChild(inline);
        return;
      }
      appendInline(node, target);
    });
  }

  function sanitizeInline(el) {
    const tag = el.tagName.toLowerCase();
    if (tag === "span") {
      const frag = document.createDocumentFragment();
      appendInline(el, frag);
      return frag.childNodes.length ? frag : null;
    }
    if (!INLINE_TAGS.has(tag) || tag === "br" || tag === "img") return null;
    const outTag =
      tag === "b" ? "strong" : tag === "i" ? "em" : tag === "del" ? "s" : tag;
    const out = document.createElement(outTag);
    if (tag === "a") {
      const href = sanitizeHref(el.getAttribute("href"));
      if (!href) {
        const frag = document.createDocumentFragment();
        appendInline(el, frag);
        return frag.childNodes.length ? frag : null;
      }
      out.setAttribute("href", href);
      if (/^https?:/i.test(href)) {
        out.setAttribute("target", "_blank");
        out.setAttribute("rel", "noopener noreferrer");
      }
    }
    appendInline(el, out);
    return out;
  }

  function sanitizeList(el) {
    const tag = el.tagName.toLowerCase();
    const out = document.createElement(tag);
    const children = Array.from(el.children);
    const liChildren = children.filter((c) => c.tagName.toLowerCase() === "li");
    const listNodes = liChildren.length ? liChildren : children;

    if (listNodes.length) {
      listNodes.forEach((child) => {
        const item = document.createElement("li");
        if (hasBlockChild(child)) appendBlocks(child, item);
        else appendInline(child, item);
        if (item.textContent.trim() || item.querySelector("img")) {
          out.appendChild(item);
        }
      });
    } else {
      const item = document.createElement("li");
      appendInline(el, item);
      if (item.textContent.trim()) out.appendChild(item);
    }
    return out.children.length ? out : null;
  }

  function sanitizeTable(el) {
    const rows = el.querySelectorAll("tr");
    if (!rows.length) return null;
    const table = document.createElement("table");
    const tbody = document.createElement("tbody");
    Array.from(rows).forEach((tr) => {
      const row = document.createElement("tr");
      Array.from(tr.children).forEach((cell) => {
        const tag = cell.tagName.toLowerCase();
        if (tag !== "td" && tag !== "th") return;
        const cleanCell = document.createElement(tag);
        const colspan = parseInt(cell.getAttribute("colspan"), 10);
        const rowspan = parseInt(cell.getAttribute("rowspan"), 10);
        if (colspan > 1) cleanCell.setAttribute("colspan", String(colspan));
        if (rowspan > 1) cleanCell.setAttribute("rowspan", String(rowspan));
        appendInline(cell, cleanCell);
        row.appendChild(cleanCell);
      });
      if (row.children.length) tbody.appendChild(row);
    });
    if (!tbody.children.length) return null;
    table.appendChild(tbody);
    return table;
  }

  function sanitizeFigure(el) {
    const preEl = el.querySelector("pre");
    if (preEl && !el.querySelector("img")) {
      const pre = document.createElement("pre");
      const code = document.createElement("code");
      code.textContent = preEl.textContent.replace(/^\n+|\n+$/g, "");
      pre.appendChild(code);
      return pre;
    }
    const figure = document.createElement("figure");
    const img = el.querySelector("img");
    if (img) {
      const clean = cleanImg(img);
      if (clean) figure.appendChild(clean);
    }
    const caption = el.querySelector("figcaption");
    if (caption) {
      const cleanCaption = document.createElement("figcaption");
      appendInline(caption, cleanCaption);
      if (cleanCaption.textContent.trim()) figure.appendChild(cleanCaption);
    }
    return figure.querySelector("img") ? figure : null;
  }

  function sanitizeBlock(el) {
    const tag = el.tagName.toLowerCase();
    if (tag === "h1" || tag === "h2") {
      const h2 = document.createElement("h2");
      appendInline(el, h2);
      return h2.textContent.trim() ? h2 : null;
    }
    if (tag === "h3" || tag === "h4") {
      const h3 = document.createElement("h3");
      appendInline(el, h3);
      return h3.textContent.trim() ? h3 : null;
    }
    if (tag === "h5" || tag === "h6") {
      const h4 = document.createElement("h4");
      appendInline(el, h4);
      return h4.textContent.trim() ? h4 : null;
    }
    if (tag === "p") {
      const p = document.createElement("p");
      appendInline(el, p);
      return p.textContent.trim() || p.querySelector("img") ? p : null;
    }
    if (tag === "ul" || tag === "ol") return sanitizeList(el);
    if (tag === "blockquote") {
      const bq = document.createElement("blockquote");
      if (hasBlockChild(el)) appendBlocks(el, bq);
      else appendInline(el, bq);
      return bq.textContent.trim() || bq.querySelector("img") ? bq : null;
    }
    if (tag === "pre") {
      const pre = document.createElement("pre");
      const code = document.createElement("code");
      code.textContent = el.textContent.replace(/^\n+|\n+$/g, "");
      pre.appendChild(code);
      return pre;
    }
    if (tag === "table") return sanitizeTable(el);
    if (tag === "figure") return sanitizeFigure(el);
    if (tag === "hr") return document.createElement("hr");
    return null;
  }

  function appendBlocks(source, target) {
    let buffer = [];
    function flush() {
      if (!buffer.length) return;
      const p = document.createElement("p");
      buffer.forEach((n) => p.appendChild(n));
      if (p.textContent.trim() || p.querySelector("img")) target.appendChild(p);
      buffer = [];
    }

    Array.from(source.childNodes).forEach((node) => {
      if (node.nodeType === 3) {
        const text = node.textContent;
        if (text.trim()) {
          buffer.push(document.createTextNode(text.replace(/\s+/g, " ")));
        } else if (buffer.length) {
          buffer.push(document.createTextNode(" "));
        }
        return;
      }
      if (node.nodeType !== 1) return;
      const tag = node.tagName.toLowerCase();
      if (tag === "br") {
        buffer.push(document.createElement("br"));
        return;
      }
      if (tag === "img") {
        const img = cleanImg(node);
        if (img) buffer.push(img);
        return;
      }
      if (INLINE_TAGS.has(tag)) {
        const inline = sanitizeInline(node);
        if (inline) buffer.push(inline);
        return;
      }
      if (
        tag === "div" ||
        tag === "section" ||
        tag === "article" ||
        tag === "main" ||
        tag === "body"
      ) {
        if (hasBlockChild(node)) {
          flush();
          appendBlocks(node, target);
        } else {
          flush();
          const p = document.createElement("p");
          appendInline(node, p);
          if (p.textContent.trim() || p.querySelector("img")) {
            target.appendChild(p);
          }
        }
        return;
      }
      flush();
      const block = sanitizeBlock(node);
      if (block) target.appendChild(block);
    });
    flush();
  }

  function sanitizeContent(root) {
    const source = root.cloneNode(true);
    Array.from(
      source.querySelectorAll(
        "script,style,noscript,iframe,object,embed,form,input,button,svg,canvas,nav,header,footer,aside,.page-cover,.page-title"
      )
    ).forEach((n) => n.remove());
    convertClassBlocks(source);
    const out = document.createElement("div");
    appendBlocks(source, out);
    Array.from(out.querySelectorAll("p")).forEach((p) => {
      if (!p.textContent.trim() && !p.querySelector("img")) p.remove();
    });
    return out;
  }

  function extractTitle(doc, context) {
    const candidates = [];
    const h1 = doc.querySelector("article h1, .page-title, h1");
    if (h1) candidates.push(h1.textContent);
    if (doc.title) candidates.push(doc.title);
    for (const c of candidates) {
      const t = cleanTitle(c);
      if (t) return t;
    }
    return baseName(context.htmlPath || context.fileName) || "未命名帖子";
  }

  function extractCoverSrc(doc) {
    const img = doc.querySelector(
      ".page-cover img, [class*='page-cover'] img, article header img"
    );
    if (img) return img.getAttribute("src") || "";
    const cover = doc.querySelector(".page-cover, [class*='page-cover']");
    if (cover) {
      const style = cover.getAttribute("style") || "";
      const match = style.match(/url\((['"]?)([^'")]+)\1\)/);
      if (match) return match[2];
    }
    return "";
  }

  function makeSummary(content) {
    const first = content.querySelector("p, blockquote");
    const text = cleanText(first ? first.textContent : content.textContent);
    if (!text) return "";
    return text.length > 160 ? text.slice(0, 160) + "…" : text;
  }

  /**
   * Parses a Notion .zip or .html file and uploads embedded images via `uploadFileFn(file)`.
   */
  async function importNotionArchive(file, { uploadFileFn, onProgress } = {}) {
    const lowerName = (file.name || "").toLowerCase();
    const isZip = /\.zip$/.test(lowerName);
    const isHtml = /\.html?$/.test(lowerName);
    if (!isZip && !isHtml) {
      throw new Error("请选择 Notion 导出的 .zip 或 .html 文件");
    }

    let htmlText = "";
    let htmlPath = file.name;
    let zip = null;
    let zipMap = null;

    if (isZip) {
      if (onProgress) onProgress("正在解压 Notion 压缩包…");
      const buf = await file.arrayBuffer();
      zip = await readZip(new Uint8Array(buf));
      const htmlEntry = findHtmlEntry(zip.entries);
      if (!htmlEntry) {
        throw new Error("zip 里没有找到 HTML 文件，请确认是 Notion 的 HTML 导出");
      }
      htmlPath = htmlEntry.name;
      const bytes = await zip.readEntry(htmlEntry);
      htmlText = new TextDecoder("utf-8").decode(bytes);
      zipMap = buildZipMap(zip);
    } else {
      htmlText = await file.text();
    }

    const doc = new DOMParser().parseFromString(htmlText, "text/html");
    const title = extractTitle(doc, { fileName: file.name, htmlPath });
    const rawCoverSrc = extractCoverSrc(doc);

    const root =
      doc.querySelector("article .page-body") ||
      doc.querySelector(".page-body") ||
      doc.querySelector(".notion-page-content") ||
      doc.querySelector("article") ||
      doc.body;
    if (!root) throw new Error("HTML 里没有找到正文内容");

    const clone = root.cloneNode(true);
    if (title) {
      for (const h1 of Array.from(clone.querySelectorAll("h1"))) {
        if (cleanTitle(h1.textContent) === title) {
          h1.remove();
          break;
        }
      }
    }

    const contentEl = sanitizeContent(clone);
    const summary = makeSummary(contentEl);

    const uploadCache = new Map();
    async function uploadSourceToServer(src, indexLabel) {
      if (!src || !uploadFileFn) return "";
      if (/^\/uploads\//.test(src) || /^https:\/\//i.test(src)) return src;
      if (uploadCache.has(src)) return uploadCache.get(src);

      let imgFile = null;
      if (/^data:image\//i.test(src)) {
        imgFile = dataUrlToFile(src, `notion-img-${indexLabel}`);
      } else if (zip && zipMap) {
        const entry = findZipEntry(zipMap, htmlPath, src);
        if (entry) {
          const mime = mimeForName(entry.name);
          if (mime) {
            const bytes = await zip.readEntry(entry);
            const cleanBase = entry.name.split("/").pop() || `notion-${indexLabel}.png`;
            imgFile = new File([bytes], cleanBase, { type: mime });
          }
        }
      }

      if (!imgFile) return "";
      const uploaded = await uploadFileFn(imgFile);
      const url = uploaded && uploaded.url ? uploaded.url : "";
      if (url) uploadCache.set(src, url);
      return url;
    }

    // Upload content images sequentially
    const imgs = Array.from(contentEl.querySelectorAll("img"));
    let unresolved = 0;
    for (let i = 0; i < imgs.length; i++) {
      const img = imgs[i];
      const src = img.getAttribute("src") || "";
      if (onProgress) {
        onProgress(`正在上传正文配图 (${i + 1}/${imgs.length})…`);
      }
      const serverUrl = await uploadSourceToServer(src, i + 1);
      if (serverUrl) {
        img.setAttribute("src", serverUrl);
      } else {
        const fig = img.closest("figure");
        if (fig && fig.querySelectorAll("img").length === 1) fig.remove();
        else img.remove();
        unresolved++;
      }
    }

    // Resolve cover (explicit Notion page cover, or fallback to first uploaded body image)
    let coverUrl = "";
    if (rawCoverSrc) {
      if (onProgress) onProgress("正在上传帖子封面…");
      coverUrl = await uploadSourceToServer(rawCoverSrc, "cover");
    }
    if (!coverUrl) {
      const firstUploadedImg = contentEl.querySelector("img[src]");
      if (firstUploadedImg) {
        coverUrl = firstUploadedImg.getAttribute("src") || "";
      }
    }

    return {
      title,
      summary,
      coverUrl,
      bodyHtml: contentEl.innerHTML.trim(),
      unresolvedImages: unresolved,
    };
  }

  window.AdminNotionImport = {
    importNotionArchive,
  };
})();
