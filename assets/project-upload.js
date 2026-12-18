(function () {
  "use strict";

  var carousel = document.getElementById("work-carousel");
  var tocList = document.querySelector(".work-index-list");
  var uploadBtn = document.getElementById("work-upload-btn");
  var modal = document.getElementById("upload-modal");

  if (
    !carousel ||
    !tocList ||
    !uploadBtn ||
    !modal ||
    !window.YihanUploads ||
    !window.WorkCarousel
  ) {
    return;
  }

  var fileInput = document.getElementById("upload-file");
  var pickBtn = document.getElementById("upload-pick");
  var dropZone = document.getElementById("upload-drop");
  var statusEl = document.getElementById("upload-status");
  var preview = document.getElementById("upload-preview");
  var nameInput = document.getElementById("upload-name");
  var summaryInput = document.getElementById("upload-summary");
  var coverImg = document.getElementById("upload-cover");
  var coverFallback = document.getElementById("upload-cover-fallback");
  var addBtn = document.getElementById("upload-add-btn");
  var toastEl = document.getElementById("home-toast");

  var parsed = null;
  var parsing = false;
  var saving = false;
  var lastFocus = null;
  var toastTimer = null;
  var webpSupport = null;

  var PLACEHOLDER_IMAGE =
    "data:image/svg+xml;charset=utf-8," +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450" viewBox="0 0 800 450">' +
        '<rect width="800" height="450" fill="#f1f1ef"/>' +
        '<rect x="40" y="40" width="720" height="370" fill="none" stroke="#d2d2d7" stroke-width="2" stroke-dasharray="8 8"/>' +
        '<text x="400" y="235" text-anchor="middle" fill="#9b9b9b" font-family="sans-serif" font-size="24">图片未随文档上传</text>' +
        "</svg>"
    );

  function showToast(message) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastEl.classList.remove("is-visible");
    }, 2600);
  }

  function setStatus(text, mode) {
    statusEl.textContent = text || "";
    statusEl.className = "upload-status";
    if (mode) statusEl.classList.add("is-" + mode);
  }

  function pad2(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function cleanText(text) {
    return String(text || "").replace(/\s+/g, " ").trim();
  }

  function cleanTitle(text) {
    return cleanText(text)
      .replace(/\s*[|·-]\s*Notion\s*$/i, "")
      .trim();
  }

  function baseName(path) {
    var name = String(path || "").split("/").pop() || "";
    return name.replace(/\.[^.]+$/, "");
  }

  /* ---------- render uploaded projects ---------- */

  function defaultArt(uid) {
    return (
      '<svg viewBox="0 0 960 640" fill="none" preserveAspectRatio="xMidYMid slice">' +
      '<defs><pattern id="upload-grid-' +
      uid +
      '" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M40 0H0V40" stroke="rgba(255,255,255,0.05)" stroke-width="1"/></pattern></defs>' +
      '<rect width="960" height="640" fill="url(#upload-grid-' +
      uid +
      ')"/>' +
      '<circle cx="480" cy="320" r="190" stroke="rgba(255,255,255,0.16)" stroke-width="1.2" stroke-dasharray="2 10"/>' +
      '<rect x="404" y="214" width="152" height="204" rx="16" stroke="#ffffff" stroke-width="3"/>' +
      '<path d="M440 276h80M440 312h80M440 348h52" stroke="rgba(255,255,255,0.55)" stroke-width="3" stroke-linecap="round"/>' +
      '<path d="M438 388l-20 20 20 20M522 388l20 20-20 20" stroke="rgba(77,148,255,0.9)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<circle cx="480" cy="130" r="3.5" fill="#4d94ff"/>' +
      "</svg>"
    );
  }

  function uploadedYear(meta) {
    var d = new Date(meta.createdAt || Date.now());
    return isNaN(d.getTime()) ? String(new Date().getFullYear()) : String(d.getFullYear());
  }

  function createUploadedToc(meta, number) {
    var li = document.createElement("li");
    li.className = "is-uploaded";
    var link = document.createElement("a");
    link.href = "#project-upload-" + meta.id;
    var name = document.createElement("span");
    name.className = "work-index-name";
    name.textContent = meta.title || "未命名项目";
    link.appendChild(name);
    li.appendChild(link);
    return li;
  }

  function createUploadedSlide(meta, number) {
    var slideId = "project-upload-" + meta.id;
    var titleId = slideId + "-title";
    var slide = document.createElement("a");
    slide.className = "project-tile is-uploaded";
    slide.id = slideId;
    slide.href = "projects/uploaded.html?id=" + encodeURIComponent(meta.id);
    slide.setAttribute("aria-labelledby", titleId);

    var art = document.createElement("div");
    art.className = "project-tile-art";
    art.setAttribute("aria-hidden", "true");
    art.innerHTML = defaultArt(slideId);
    slide.appendChild(art);

    if (meta.cover) {
      var img = document.createElement("img");
      img.className = "project-tile-img";
      img.src = meta.cover;
      img.alt = "";
      slide.classList.add("has-cover");
      slide.appendChild(img);
    }

    var top = document.createElement("div");
    top.className = "project-tile-top";
    top.innerHTML =
      '<span class="project-tile-index"></span>' +
      '<span class="project-tile-year"></span>' +
      '<span class="project-tile-open" aria-hidden="true">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17 17 7M9 7h8v8"/></svg>' +
      "</span>";
    top.querySelector(".project-tile-index").textContent = pad2(number);
    top.querySelector(".project-tile-year").textContent =
      uploadedYear(meta) + " · 文档";
    slide.appendChild(top);

    var overlay = document.createElement("div");
    overlay.className = "project-tile-overlay";
    var h3 = document.createElement("h3");
    h3.id = titleId;
    h3.textContent = meta.title || "未命名项目";
    var desc = document.createElement("p");
    desc.className = "project-tile-desc";
    desc.textContent = meta.summary || "Notion 导入的项目文档。";
    var cta = document.createElement("span");
    cta.className = "project-tile-cta";
    cta.innerHTML =
      '查看项目 <span class="arrow" aria-hidden="true">→</span>';
    overlay.appendChild(h3);
    overlay.appendChild(desc);
    overlay.appendChild(cta);
    slide.appendChild(overlay);
    return slide;
  }

  function removeUploadedNodes() {
    Array.prototype.forEach.call(
      carousel.querySelectorAll(".project-tile.is-uploaded"),
      function (node) {
        node.remove();
      }
    );
    Array.prototype.forEach.call(
      tocList.querySelectorAll("li.is-uploaded"),
      function (node) {
        node.remove();
      }
    );
  }

  function staticSlideCount() {
    return carousel.querySelectorAll(".project-tile:not(.is-uploaded)").length;
  }

  function renderUploads(callback) {
    return window.YihanUploads.getIndex().then(function (index) {
      removeUploadedNodes();
      var base = staticSlideCount();
      index.forEach(function (meta, i) {
        tocList.appendChild(createUploadedToc(meta, base + i + 1));
        carousel.appendChild(createUploadedSlide(meta, base + i + 1));
      });
      window.WorkCarousel.refresh();
      if (typeof callback === "function") callback(index);
      return index;
    });
  }

  /* ---------- modal ---------- */

  function resetModal() {
    parsed = null;
    parsing = false;
    saving = false;
    fileInput.value = "";
    nameInput.value = "";
    summaryInput.value = "";
    preview.hidden = true;
    addBtn.disabled = false;
    setStatus("");
    coverImg.hidden = true;
    coverImg.removeAttribute("src");
    coverFallback.hidden = false;
    dropZone.classList.remove("is-dragover");
  }

  function openModal() {
    lastFocus = document.activeElement;
    resetModal();
    modal.hidden = false;
    document.body.style.overflow = "hidden";
    setTimeout(function () {
      pickBtn.focus();
    }, 0);
  }

  function closeModal() {
    if (saving) return;
    modal.hidden = true;
    document.body.style.overflow = "";
    resetModal();
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  function setCoverPreview(cover) {
    if (cover) {
      coverImg.src = cover;
      coverImg.hidden = false;
      coverFallback.hidden = true;
    } else {
      coverImg.hidden = true;
      coverImg.removeAttribute("src");
      coverFallback.hidden = false;
    }
  }

  function handleParsed(result) {
    parsed = result;
    nameInput.value = result.title || "";
    summaryInput.value = result.summary || "";
    setCoverPreview(result.cover || "");
    preview.hidden = false;
    addBtn.disabled = false;

    var warnings = (result.warnings || []).join("；");
    if (warnings) {
      setStatus("解析完成。" + warnings, "error");
    } else {
      setStatus("解析完成，确认名称和简介后添加到项目。");
    }
  }

  function handleFile(file) {
    if (!file || parsing || saving) return;
    var name = (file.name || "").toLowerCase();
    var isHtml = /\.html?$/.test(name);
    var isZip = /\.zip$/.test(name);

    if (!isHtml && !isZip) {
      setStatus("请选择 Notion 导出的 .zip 或 .html 文件。", "error");
      return;
    }
    if (file.size > 60 * 1024 * 1024) {
      setStatus("文件超过 60MB，暂时无法导入。", "error");
      return;
    }

    parsing = true;
    preview.hidden = true;
    addBtn.disabled = true;
    setStatus("正在解析 Notion HTML…", "busy");

    parseFile(file)
      .then(function (result) {
        parsing = false;
        handleParsed(result);
      })
      .catch(function (error) {
        parsing = false;
        setStatus(
          "解析失败：" + (error && error.message ? error.message : "文件格式无法识别"),
          "error"
        );
      });
  }

  function addProject() {
    if (!parsed || parsing || saving) return;

    var title = cleanText(nameInput.value) || parsed.title || "未命名项目";
    var summary = cleanText(summaryInput.value) || parsed.summary || "";
    saving = true;
    addBtn.disabled = true;
    setStatus("正在保存项目…", "busy");

    window.YihanUploads.addProject({
      title: title,
      summary: summary,
      cover: parsed.cover || "",
      content: parsed.content || "",
      format: "Notion HTML",
      fileName: parsed.fileName || "",
      createdAt: Date.now()
    })
      .then(function (meta) {
        saving = false;
        closeModal();
        return renderUploads(function () {
          var slide = document.getElementById("project-upload-" + meta.id);
          if (slide) {
            var slides = Array.prototype.slice.call(
              carousel.querySelectorAll(".project-tile")
            );
            var index = slides.indexOf(slide);
            if (index >= 0) window.WorkCarousel.goTo(index);
          }
        }).then(function () {
          showToast("项目已添加，可以上下滑动查看");
        });
      })
      .catch(function (error) {
        saving = false;
        addBtn.disabled = false;
        setStatus(
          "保存失败：" + (error && error.message ? error.message : "浏览器存储空间可能不足"),
          "error"
        );
      });
  }

  uploadBtn.addEventListener("click", openModal);
  if (pickBtn) {
    pickBtn.addEventListener("click", function () {
      fileInput.value = "";
      fileInput.click();
    });
  }
  fileInput.addEventListener("change", function () {
    var file = fileInput.files && fileInput.files[0];
    fileInput.value = "";
    if (file) handleFile(file);
  });

  Array.prototype.forEach.call(
    modal.querySelectorAll("[data-upload-close]"),
    function (node) {
      node.addEventListener("click", closeModal);
    }
  );

  dropZone.addEventListener("click", function (event) {
    if (event.target.closest("button")) return;
    fileInput.value = "";
    fileInput.click();
  });

  ["dragenter", "dragover"].forEach(function (type) {
    dropZone.addEventListener(type, function (event) {
      event.preventDefault();
      dropZone.classList.add("is-dragover");
    });
  });

  ["dragleave", "drop"].forEach(function (type) {
    dropZone.addEventListener(type, function (event) {
      event.preventDefault();
      dropZone.classList.remove("is-dragover");
    });
  });

  dropZone.addEventListener("drop", function (event) {
    var files = event.dataTransfer && event.dataTransfer.files;
    if (files && files[0]) handleFile(files[0]);
  });

  addBtn.addEventListener("click", addProject);

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && !modal.hidden) closeModal();
  });

  /* ============================================================
     Notion HTML parsing
     ============================================================ */

  function parseFile(file) {
    var name = (file.name || "").toLowerCase();
    var isHtml = /\.html?$/.test(name);
    var isZip = /\.zip$/.test(name);

    if (isZip) {
      return file
        .arrayBuffer()
        .then(function (buffer) {
          return readZip(new Uint8Array(buffer));
        })
        .then(function (zip) {
          var htmlEntry = findHtmlEntry(zip.entries);
          if (!htmlEntry) {
            throw new Error("zip 里没有找到 HTML 文件，请确认是 Notion 的 HTML 导出");
          }
          return zip.readEntry(htmlEntry).then(function (bytes) {
            var text = new TextDecoder("utf-8").decode(bytes);
            return parseHtmlDocument(text, {
              fileName: file.name,
              htmlPath: htmlEntry.name,
              zip: zip,
              zipMap: buildZipMap(zip)
            });
          });
        });
    }

    if (isHtml) {
      return file.text().then(function (text) {
        return parseHtmlDocument(text, {
          fileName: file.name,
          htmlPath: file.name,
          zip: null,
          zipMap: null
        });
      });
    }

    return Promise.reject(new Error("只支持 Notion 导出的 zip 或 html 文件"));
  }

  function findHtmlEntry(entries) {
    var htmls = entries.filter(function (entry) {
      return (
        /\.html?$/i.test(entry.name) &&
        entry.name.indexOf("__MACOSX/") !== 0 &&
        !/(^|\/)\._/.test(entry.name)
      );
    });
    htmls.sort(function (a, b) {
      return (
        a.name.split("/").length - b.name.split("/").length ||
        a.name.length - b.name.length
      );
    });
    return htmls[0] || null;
  }

  function buildZipMap(zip) {
    var map = {};
    zip.entries.forEach(function (entry) {
      map[entry.name] = entry;
      map[decodePath(entry.name)] = entry;
    });
    return map;
  }

  function readZip(bytes) {
    if (bytes.length < 22) {
      return Promise.reject(new Error("zip 文件不完整"));
    }
    var view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    var eocd = -1;
    var minimum = Math.max(0, bytes.length - 65557);

    for (var i = bytes.length - 22; i >= minimum; i--) {
      if (view.getUint32(i, true) === 0x06054b50) {
        eocd = i;
        break;
      }
    }
    if (eocd < 0) return Promise.reject(new Error("不是有效的 zip 文件"));

    var count = view.getUint16(eocd + 10, true);
    var centralOffset = view.getUint32(eocd + 16, true);
    var entries = [];
    var p = centralOffset;

    for (var n = 0; n < count; n++) {
      if (p + 46 > bytes.length || view.getUint32(p, true) !== 0x02014b50) {
        break;
      }
      var method = view.getUint16(p + 10, true);
      var compSize = view.getUint32(p + 20, true);
      var uncompSize = view.getUint32(p + 24, true);
      var nameLen = view.getUint16(p + 28, true);
      var extraLen = view.getUint16(p + 30, true);
      var commentLen = view.getUint16(p + 32, true);
      var localOffset = view.getUint32(p + 42, true);
      var name = new TextDecoder("utf-8").decode(
        bytes.subarray(p + 46, p + 46 + nameLen)
      );
      entries.push({
        name: name,
        method: method,
        compSize: compSize,
        uncompSize: uncompSize,
        localOffset: localOffset
      });
      p += 46 + nameLen + extraLen + commentLen;
    }

    function readEntry(entry) {
      var local = entry.localOffset;
      if (view.getUint32(local, true) !== 0x04034b50) {
        return Promise.reject(new Error("zip 条目损坏"));
      }
      var localNameLen = view.getUint16(local + 26, true);
      var localExtraLen = view.getUint16(local + 28, true);
      var start = local + 30 + localNameLen + localExtraLen;
      var data = bytes.subarray(start, start + entry.compSize);

      if (entry.method === 0) {
        return Promise.resolve(new Uint8Array(data));
      }
      if (entry.method === 8) {
        if (typeof DecompressionStream === "undefined") {
          return Promise.reject(
            new Error("当前浏览器不支持解压 zip，请改用单个 HTML 文件")
          );
        }
        var stream = new Blob([data])
          .stream()
          .pipeThrough(new DecompressionStream("deflate-raw"));
        return new Response(stream)
          .arrayBuffer()
          .then(function (buffer) {
            return new Uint8Array(buffer);
          });
      }
      return Promise.reject(new Error("不支持的 zip 压缩格式"));
    }

    return Promise.resolve({ entries: entries, readEntry: readEntry });
  }

  function decodePath(path) {
    try {
      return decodeURIComponent(path);
    } catch (e) {
      return path;
    }
  }

  function normalizePath(path) {
    var parts = [];
    String(path || "")
      .replace(/\\/g, "/")
      .split("/")
      .forEach(function (part) {
        if (!part || part === ".") return;
        if (part === "..") parts.pop();
        else parts.push(part);
      });
    return parts.join("/");
  }

  function resolveRelativePath(baseFile, src) {
    if (/^(?:data:|https?:|mailto:)/i.test(src)) return null;
    var clean = src.split("#")[0].split("?")[0];
    if (!clean) return null;
    if (clean.charAt(0) === "/") {
      return normalizePath(decodePath(clean.slice(1)));
    }
    var baseDir = baseFile.includes("/")
      ? baseFile.slice(0, baseFile.lastIndexOf("/") + 1)
      : "";
    return normalizePath(baseDir + decodePath(clean));
  }

  function findZipEntry(zipMap, htmlPath, src) {
    var path = resolveRelativePath(htmlPath, src);
    if (!path) return null;
    if (zipMap[path]) return zipMap[path];
    var decoded = decodePath(path);
    if (zipMap[decoded]) return zipMap[decoded];

    var base = decoded.split("/").pop();
    var keys = Object.keys(zipMap);
    for (var i = 0; i < keys.length; i++) {
      if (decodePath(keys[i]).split("/").pop() === base) {
        return zipMap[keys[i]];
      }
    }
    return null;
  }

  /* ---------- HTML extraction and sanitizing ---------- */

  function parseHtmlDocument(text, context) {
    var doc = new DOMParser().parseFromString(text, "text/html");
    var title = extractTitle(doc, context);
    var coverSrc = extractCoverSrc(doc);

    var root =
      doc.querySelector("article .page-body") ||
      doc.querySelector(".page-body") ||
      doc.querySelector(".notion-page-content") ||
      doc.querySelector("article") ||
      doc.body;

    if (!root) {
      return Promise.reject(new Error("HTML 里没有找到正文"));
    }

    var clone = root.cloneNode(true);

    Array.prototype.forEach.call(
      clone.querySelectorAll(
        "script,style,noscript,iframe,object,embed,form,input,button,svg,canvas,nav,header,footer,aside,.page-cover,.page-title"
      ),
      function (node) {
        node.remove();
      }
    );

    if (title) {
      var h1s = clone.querySelectorAll("h1");
      for (var i = 0; i < h1s.length; i++) {
        if (cleanTitle(h1s[i].textContent) === title) {
          h1s[i].remove();
          break;
        }
      }
    }

    var content = sanitizeContent(clone);

    return resolveContentImages(content, context)
      .then(function (unresolved) {
        var summary = makeSummary(content);
        var firstImage = content.querySelector("img");
        var firstImageSrc =
          firstImage && firstImage.getAttribute("src")
            ? firstImage.getAttribute("src")
            : "";

        return resolveCover(coverSrc, context).then(function (cover) {
          if (!cover && /^(data:|https?:)/i.test(firstImageSrc)) {
            cover = firstImageSrc;
          }
          var warnings = [];
          if (unresolved > 0) {
            warnings.push(
              unresolved +
                " 张本地图片未能导入" +
                (context.zip ? "" : "，建议上传 Notion 导出的 zip")
            );
          }
          return {
            title: title,
            summary: summary,
            cover: cover || "",
            content: content.innerHTML,
            fileName: context.fileName || "",
            warnings: warnings
          };
        });
      });
  }

  function extractTitle(doc, context) {
    var candidates = [];
    var h1 = doc.querySelector("article h1, .page-title, h1");
    if (h1) candidates.push(h1.textContent);
    if (doc.title) candidates.push(doc.title);

    for (var i = 0; i < candidates.length; i++) {
      var title = cleanTitle(candidates[i]);
      if (title) return title;
    }
    return baseName(context.htmlPath || context.fileName) || "未命名项目";
  }

  function extractCoverSrc(doc) {
    var img = doc.querySelector(
      ".page-cover img, [class*='page-cover'] img, article header img"
    );
    if (img) return img.getAttribute("src") || "";

    var cover = doc.querySelector(".page-cover, [class*='page-cover']");
    if (cover) {
      var style = cover.getAttribute("style") || "";
      var match = style.match(/url\((['"]?)([^'")]+)\1\)/);
      if (match) return match[2];
    }

    var og = doc.querySelector('meta[property="og:image"]');
    if (og) return og.getAttribute("content") || "";
    return "";
  }

  function makeSummary(content) {
    var first = content.querySelector("p, blockquote");
    var text = cleanText(first ? first.textContent : content.textContent);
    if (!text) return "Notion 导入的项目文档。";
    return text.length > 160 ? text.slice(0, 160) + "…" : text;
  }

  var INLINE_TAGS = {
    a: 1,
    strong: 1,
    b: 1,
    em: 1,
    i: 1,
    u: 1,
    s: 1,
    del: 1,
    code: 1,
    span: 1,
    br: 1,
    img: 1
  };

  function sanitizeContent(root) {
    var source = root.cloneNode(true);
    Array.prototype.forEach.call(
      source.querySelectorAll(
        "script,style,noscript,iframe,object,embed,form,input,button,svg,canvas,nav,header,footer,aside"
      ),
      function (node) {
        node.remove();
      }
    );
    Array.prototype.forEach.call(
      source.querySelectorAll(".page-cover,.page-title"),
      function (node) {
        node.remove();
      }
    );

    convertClassBlocks(source);

    var out = document.createElement("div");
    appendBlocks(source, out);

    Array.prototype.forEach.call(out.querySelectorAll("p"), function (p) {
      if (!p.textContent.trim() && !p.querySelector("img")) p.remove();
    });
    return out;
  }

  function classString(el) {
    return typeof el.className === "string" ? el.className : "";
  }

  function blockTagFor(el) {
    if (el.tagName.toLowerCase() !== "div") return el.tagName.toLowerCase();
    var cls = classString(el);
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
    Array.prototype.forEach.call(source.querySelectorAll("div"), function (el) {
      var tag = blockTagFor(el);
      if (tag === "div") return;
      if (tag === "hr") {
        el.replaceWith(document.createElement("hr"));
        return;
      }
      var replacement = document.createElement(tag);
      while (el.firstChild) replacement.appendChild(el.firstChild);
      el.replaceWith(replacement);
    });
  }

  function hasBlockChild(el) {
    return !!(
      el.querySelector &&
      el.querySelector(
        "p,h1,h2,h3,h4,h5,h6,ul,ol,li,blockquote,pre,table,figure,hr"
      )
    );
  }

  function appendBlocks(source, target) {
    var buffer = [];

    function flush() {
      if (!buffer.length) return;
      var p = document.createElement("p");
      buffer.forEach(function (node) {
        p.appendChild(node);
      });
      if (p.textContent.trim() || p.querySelector("img")) target.appendChild(p);
      buffer = [];
    }

    Array.prototype.forEach.call(source.childNodes, function (node) {
      if (node.nodeType === 3) {
        var text = node.textContent;
        if (text.trim()) {
          buffer.push(document.createTextNode(text.replace(/\s+/g, " ")));
        } else if (buffer.length) {
          buffer.push(document.createTextNode(" "));
        }
        return;
      }
      if (node.nodeType !== 1) return;

      var tag = node.tagName.toLowerCase();
      if (tag === "br") {
        buffer.push(document.createElement("br"));
        return;
      }
      if (tag === "img") {
        var img = cleanImg(node);
        if (img) buffer.push(img);
        return;
      }
      if (INLINE_TAGS[tag]) {
        var inline = sanitizeInline(node);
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
          var p = document.createElement("p");
          appendInline(node, p);
          if (p.textContent.trim() || p.querySelector("img")) {
            target.appendChild(p);
          }
        }
        return;
      }

      flush();
      var block = sanitizeBlock(node);
      if (block) target.appendChild(block);
    });

    flush();
  }

  function appendInline(source, target) {
    Array.prototype.forEach.call(source.childNodes, function (node) {
      if (node.nodeType === 3) {
        target.appendChild(
          document.createTextNode(node.textContent.replace(/\s+/g, " "))
        );
        return;
      }
      if (node.nodeType !== 1) return;

      var tag = node.tagName.toLowerCase();
      if (tag === "br") {
        target.appendChild(document.createElement("br"));
        return;
      }
      if (tag === "img") {
        var img = cleanImg(node);
        if (img) target.appendChild(img);
        return;
      }
      if (tag === "div" || tag === "span" || tag === "section") {
        appendInline(node, target);
        return;
      }
      if (INLINE_TAGS[tag]) {
        var inline = sanitizeInline(node);
        if (inline) target.appendChild(inline);
        return;
      }
      appendInline(node, target);
    });
  }

  function sanitizeInline(el) {
    var tag = el.tagName.toLowerCase();
    if (tag === "span") {
      var frag = document.createDocumentFragment();
      appendInline(el, frag);
      return frag.childNodes.length ? frag : null;
    }
    if (!INLINE_TAGS[tag] || tag === "br" || tag === "img") return null;

    var outTag =
      tag === "b" ? "strong" : tag === "i" ? "em" : tag === "del" ? "s" : tag;
    var out = document.createElement(outTag);

    if (tag === "a") {
      var href = sanitizeHref(el.getAttribute("href"));
      if (!href) {
        var linkFrag = document.createDocumentFragment();
        appendInline(el, linkFrag);
        return linkFrag.childNodes.length ? linkFrag : null;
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

  function sanitizeHref(href) {
    var value = String(href || "").trim();
    if (!value) return "";
    if (/^(https?:|mailto:)/i.test(value)) return value;
    if (value.charAt(0) === "#") return value;
    return "";
  }

  function cleanImg(el) {
    var src = el.getAttribute("src") || el.getAttribute("data-src") || "";
    if (!src) return null;
    var img = document.createElement("img");
    img.setAttribute("src", src);
    img.setAttribute("alt", el.getAttribute("alt") || "");
    img.setAttribute("loading", "lazy");
    return img;
  }

  function sanitizeBlock(el) {
    var tag = el.tagName.toLowerCase();

    if (tag === "h1" || tag === "h2") {
      var h2 = document.createElement("h2");
      appendInline(el, h2);
      return h2.textContent.trim() ? h2 : null;
    }
    if (tag === "h3" || tag === "h4") {
      var h3 = document.createElement("h3");
      appendInline(el, h3);
      return h3.textContent.trim() ? h3 : null;
    }
    if (tag === "h5" || tag === "h6") {
      var h4 = document.createElement("h4");
      appendInline(el, h4);
      return h4.textContent.trim() ? h4 : null;
    }
    if (tag === "p") {
      var p = document.createElement("p");
      appendInline(el, p);
      return p.textContent.trim() || p.querySelector("img") ? p : null;
    }
    if (tag === "ul" || tag === "ol") return sanitizeList(el);
    if (tag === "blockquote") {
      var bq = document.createElement("blockquote");
      if (hasBlockChild(el)) appendBlocks(el, bq);
      else appendInline(el, bq);
      return bq.textContent.trim() || bq.querySelector("img") ? bq : null;
    }
    if (tag === "pre") {
      var pre = document.createElement("pre");
      var code = document.createElement("code");
      code.textContent = el.textContent.replace(/^\n+|\n+$/g, "");
      pre.appendChild(code);
      return pre;
    }
    if (tag === "table") return sanitizeTable(el);
    if (tag === "figure") return sanitizeFigure(el);
    if (tag === "hr") return document.createElement("hr");
    return null;
  }

  function sanitizeList(el) {
    var tag = el.tagName.toLowerCase();
    var out = document.createElement(tag);
    var children = Array.prototype.slice.call(el.children);
    var liChildren = children.filter(function (child) {
      return child.tagName.toLowerCase() === "li";
    });

    if (liChildren.length) {
      liChildren.forEach(function (li) {
        var item = document.createElement("li");
        if (hasBlockChild(li)) appendBlocks(li, item);
        else appendInline(li, item);
        if (item.textContent.trim() || item.querySelector("img")) {
          out.appendChild(item);
        }
      });
    } else if (children.length) {
      children.forEach(function (child) {
        var item = document.createElement("li");
        if (hasBlockChild(child)) appendBlocks(child, item);
        else appendInline(child, item);
        if (item.textContent.trim() || item.querySelector("img")) {
          out.appendChild(item);
        }
      });
    } else {
      var item = document.createElement("li");
      appendInline(el, item);
      if (item.textContent.trim()) out.appendChild(item);
    }

    return out.children.length ? out : null;
  }

  function sanitizeTable(el) {
    var rows = el.querySelectorAll("tr");
    if (!rows.length) return null;

    var table = document.createElement("table");
    var tbody = document.createElement("tbody");

    Array.prototype.forEach.call(rows, function (tr) {
      var row = document.createElement("tr");
      Array.prototype.forEach.call(tr.children, function (cell) {
        var tag = cell.tagName.toLowerCase();
        if (tag !== "td" && tag !== "th") return;
        var cleanCell = document.createElement(tag);
        var colspan = parseInt(cell.getAttribute("colspan"), 10);
        var rowspan = parseInt(cell.getAttribute("rowspan"), 10);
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
    var figure = document.createElement("figure");
    var img = el.querySelector("img");
    if (img) {
      var clean = cleanImg(img);
      if (clean) figure.appendChild(clean);
    }
    var caption = el.querySelector("figcaption");
    if (caption) {
      var cleanCaption = document.createElement("figcaption");
      appendInline(caption, cleanCaption);
      if (cleanCaption.textContent.trim()) figure.appendChild(cleanCaption);
    }
    return figure.querySelector("img") ? figure : null;
  }

  /* ---------- image resolution ---------- */

  function supportsWebp() {
    if (webpSupport !== null) return webpSupport;
    try {
      var canvas = document.createElement("canvas");
      canvas.width = 1;
      canvas.height = 1;
      webpSupport = canvas
        .toDataURL("image/webp")
        .indexOf("data:image/webp") === 0;
    } catch (e) {
      webpSupport = false;
    }
    return webpSupport;
  }

  function mimeForName(name) {
    var ext = String(name || "").split(".").pop().toLowerCase();
    return (
      {
        png: "image/png",
        jpg: "image/jpeg",
        jpeg: "image/jpeg",
        webp: "image/webp",
        gif: "image/gif",
        svg: "image/svg+xml",
        avif: "image/avif",
        bmp: "image/bmp"
      }[ext] || ""
    );
  }

  function bytesToDataUrl(bytes, mime) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () {
        resolve(reader.result);
      };
      reader.onerror = function () {
        reject(reader.error);
      };
      reader.readAsDataURL(new Blob([bytes], { type: mime }));
    });
  }

  function loadImage(url) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () {
        resolve(img);
      };
      img.onerror = function () {
        reject(new Error("image load failed"));
      };
      img.src = url;
    });
  }

  function compressImage(dataUrl, mime) {
    if (mime === "image/gif" || mime === "image/svg+xml") {
      return Promise.resolve(dataUrl);
    }
    return loadImage(dataUrl)
      .then(function (img) {
        var max = 1600;
        var width = img.naturalWidth || max;
        var height = img.naturalHeight || max;
        var scale = Math.min(1, max / Math.max(width, height));
        var w = Math.max(1, Math.round(width * scale));
        var h = Math.max(1, Math.round(height * scale));
        var canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        var ctx = canvas.getContext("2d");
        var useWebp = supportsWebp();
        if (!useWebp) {
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, w, h);
        }
        ctx.drawImage(img, 0, 0, w, h);
        var out = useWebp
          ? canvas.toDataURL("image/webp", 0.88)
          : canvas.toDataURL("image/jpeg", 0.86);
        return out || dataUrl;
      })
      .catch(function () {
        return dataUrl;
      });
  }

  function imageFromZip(entry, zip) {
    var mime = mimeForName(entry.name) || "image/png";
    return zip.readEntry(entry).then(function (bytes) {
      return bytesToDataUrl(bytes, mime).then(function (dataUrl) {
        return compressImage(dataUrl, mime);
      });
    });
  }

  function resolveContentImages(container, context) {
    var images = Array.prototype.slice.call(container.querySelectorAll("img"));
    var unresolved = 0;
    var chain = Promise.resolve();

    images.forEach(function (img) {
      chain = chain.then(function () {
        var src = img.getAttribute("src") || "";
        if (!src) {
          img.setAttribute("src", PLACEHOLDER_IMAGE);
          unresolved++;
          return;
        }
        if (/^data:/i.test(src) || /^https?:/i.test(src)) return;
        if (context.zip) {
          var entry = findZipEntry(context.zipMap, context.htmlPath, src);
          if (entry) {
            return imageFromZip(entry, context.zip).then(function (dataUrl) {
              img.setAttribute("src", dataUrl);
            });
          }
        }
        img.setAttribute("src", PLACEHOLDER_IMAGE);
        unresolved++;
      });
    });

    return chain.then(function () {
      return unresolved;
    });
  }

  function resolveCover(src, context) {
    if (!src) return Promise.resolve("");
    if (/^data:/i.test(src) || /^https?:/i.test(src)) {
      return Promise.resolve(src);
    }
    if (!context.zip) return Promise.resolve("");
    var entry = findZipEntry(context.zipMap, context.htmlPath, src);
    if (!entry) return Promise.resolve("");
    return imageFromZip(entry, context.zip).catch(function () {
      return "";
    });
  }

  /* ---------- init ---------- */

  function waitForImage(img) {
    return new Promise(function (resolve) {
      if (!img || img.complete) {
        resolve();
        return;
      }
      var done = false;
      function finish() {
        if (done) return;
        done = true;
        resolve();
      }
      img.addEventListener("load", finish, { once: true });
      img.addEventListener("error", finish, { once: true });
    });
  }

  function waitForUploadedCovers() {
    var imgs = Array.prototype.slice.call(
      carousel.querySelectorAll(".project-tile.is-uploaded .project-tile-img")
    );
    return Promise.all(imgs.map(waitForImage));
  }

  window.YihanHtmlImport = { parseFile: parseFile };

  if (window.YihanReady) window.YihanReady.register();
  renderUploads()
    .then(waitForUploadedCovers)
    .then(function () {
      if (window.YihanReady) window.YihanReady.done();
    })
    .catch(function () {
      if (window.YihanReady) window.YihanReady.done();
    });
})();
