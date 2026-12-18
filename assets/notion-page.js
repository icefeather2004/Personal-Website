(function () {
  "use strict";

  var page = document.querySelector(".np-page");
  if (!page) return;

  var titleEl = document.getElementById("np-title");
  var ledeEl = document.getElementById("np-lede");
  var contentEl = document.getElementById("np-content");
  var propEls = Array.prototype.slice.call(document.querySelectorAll("[data-prop]"));
  var propLabelEls = Array.prototype.slice.call(
    document.querySelectorAll("[data-prop-label]")
  );
  var stackEditor = document.getElementById("np-stack-editor");
  var stackTags = document.getElementById("np-stack-tags");
  var editableEls = [titleEl, ledeEl, contentEl].concat(propEls, propLabelEls);

  var editBtn = document.getElementById("np-edit-btn");
  var editText = editBtn.querySelector(".np-btn-text");
  var imageBtn = document.getElementById("np-image-btn");
  var fileInput = document.getElementById("np-file");
  var hint = document.getElementById("np-hint");
  var saveState = document.getElementById("np-save-state");
  var resetBtn = document.getElementById("np-reset-btn");
  var modal = document.getElementById("np-modal");
  var resetConfirm = document.getElementById("np-reset-confirm");
  var toolbar = document.getElementById("np-toolbar");
  var linkForm = document.getElementById("np-link-form");
  var linkInput = document.getElementById("np-link-input");
  var linkCancel = document.getElementById("np-link-cancel");
  var toastEl = document.getElementById("np-toast");
  var updatedEl = document.querySelector("[data-updated]");
  var crumbEl = document.querySelector(".np-crumb-current");
  var repoEl = document.querySelector('[data-prop="repo"]');
  var coverEl = document.getElementById("np-cover");
  var coverImg = document.getElementById("np-cover-img");
  var coverBtn = document.getElementById("np-cover-btn");
  var coverBtnText = document.getElementById("np-cover-btn-text");
  var coverRemove = document.getElementById("np-cover-remove");
  var coverFileInput = document.getElementById("np-cover-file");
  var pageIcon = document.getElementById("np-page-icon");
  var avatarBtn = document.getElementById("np-avatar-btn");
  var avatarImg = document.getElementById("np-avatar-img");
  var avatarFileInput = document.getElementById("np-avatar-file");

  var projectKey = page.getAttribute("data-project") || "reuleaux-triangle";
  var KEY = "project:" + projectKey;
  var defaultCoverSrc =
    (coverImg && coverImg.getAttribute("data-default-src")) || "";
  var defaultAvatarSrc =
    (avatarImg && avatarImg.getAttribute("data-default-src")) || "";
  var DB_NAME = "yihan-site";
  var DB_VERSION = 1;
  var STORE = "pages";
  var LS_KEY = "yihan:page:" + KEY;

  var editing = false;
  var linkMode = false;
  var lastRange = null;
  var lastContentRange = null;
  var saveTimer = null;
  var toastTimer = null;
  var saveChain = Promise.resolve();
  var saveSeq = 0;
  var dbPromise = null;
  var webpSupport = null;
  var hasCustomCover = false;
  var hasCoverShown = false;
  var coverBusy = false;
  var avatarBusy = false;

  /* ---------- helpers ---------- */

  function pad2(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function formatDate(ts) {
    var d = new Date(ts);
    return d.getFullYear() + "." + pad2(d.getMonth() + 1) + "." + pad2(d.getDate());
  }

  function formatTime(ts) {
    var d = new Date(ts);
    return pad2(d.getHours()) + ":" + pad2(d.getMinutes());
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function escapeAttr(str) {
    return escapeHtml(str).replace(/'/g, "&#39;");
  }

  function parseUrl(input) {
    var raw = String(input || "").trim();
    if (!raw || /\s/.test(raw)) return null;
    var candidate = raw;
    if (/^www\./i.test(candidate)) {
      candidate = "https://" + candidate;
    } else if (/^[\w.-]+\.[a-z]{2,}(?::\d+)?(?:[/?#].*)?$/i.test(candidate)) {
      candidate = "https://" + candidate;
    }
    try {
      var url = new URL(candidate);
      if (
        url.protocol === "http:" ||
        url.protocol === "https:" ||
        url.protocol === "mailto:"
      ) {
        return url.href;
      }
    } catch (e) {}
    return null;
  }

  function showToast(message) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastEl.classList.remove("is-visible");
    }, 2400);
  }

  function setSaveState(text, isError) {
    if (!saveState) return;
    saveState.textContent = text;
    saveState.classList.toggle("is-error", !!isError);
  }

  function setUpdated(ts) {
    if (updatedEl) updatedEl.textContent = "最后更新于 " + formatDate(ts);
  }

  function syncMeta() {
    var title = (titleEl.textContent || "").trim();
    document.title = (title || "无标题") + " · Yihan";
    if (crumbEl) crumbEl.textContent = title || "无标题";
  }

  function editableRootOf(node) {
    if (!node) return null;
    var el = node.nodeType === 1 ? node : node.parentElement;
    return el && el.closest ? el.closest('[contenteditable="true"]') : null;
  }

  function inContent(node) {
    return !!node && contentEl.contains(node);
  }

  function elementOf(node) {
    if (!node) return null;
    return node.nodeType === 1 ? node : node.parentElement;
  }

  /* ---------- storage ---------- */

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      if (!("indexedDB" in window)) {
        reject(new Error("IndexedDB unavailable"));
        return;
      }
      var req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
      };
      req.onsuccess = function () {
        resolve(req.result);
      };
      req.onerror = function () {
        reject(req.error || new Error("IndexedDB open failed"));
      };
    });
    return dbPromise;
  }

  function readSaved() {
    return openDB()
      .then(function (db) {
        return new Promise(function (resolve, reject) {
          var tx = db.transaction(STORE, "readonly");
          var req = tx.objectStore(STORE).get(KEY);
          req.onsuccess = function () {
            resolve(req.result || null);
          };
          req.onerror = function () {
            reject(req.error);
          };
        });
      })
      .catch(function () {
        try {
          var raw = localStorage.getItem(LS_KEY);
          return raw ? JSON.parse(raw) : null;
        } catch (e) {
          return null;
        }
      });
  }

  function writeSaved(data) {
    return openDB()
      .then(function (db) {
        return new Promise(function (resolve, reject) {
          var tx = db.transaction(STORE, "readwrite");
          tx.objectStore(STORE).put(data, KEY);
          tx.oncomplete = function () {
            resolve();
          };
          tx.onerror = function () {
            reject(tx.error);
          };
          tx.onabort = function () {
            reject(tx.error || new Error("transaction aborted"));
          };
        });
      })
      .then(function () {
        try {
          localStorage.removeItem(LS_KEY);
        } catch (e) {}
      })
      .catch(function (err) {
        localStorage.setItem(LS_KEY, JSON.stringify(data));
        return err;
      });
  }

  function clearSaved() {
    return openDB()
      .then(function (db) {
        return new Promise(function (resolve, reject) {
          var tx = db.transaction(STORE, "readwrite");
          tx.objectStore(STORE).delete(KEY);
          tx.oncomplete = function () {
            resolve();
          };
          tx.onerror = function () {
            reject(tx.error);
          };
        });
      })
      .catch(function () {})
      .then(function () {
        try {
          localStorage.removeItem(LS_KEY);
        } catch (e) {}
      });
  }

  /* ---------- data ---------- */

  function collectData() {
    var props = {};
    propEls.forEach(function (el) {
      props[el.dataset.prop] = (el.textContent || "").trim();
    });

    var labels = {};
    propLabelEls.forEach(function (el) {
      labels[el.dataset.propLabel] = (el.textContent || "").trim();
    });

    return {
      title: (titleEl.textContent || "").trim(),
      lede: (ledeEl.textContent || "").trim(),
      props: props,
      labels: labels,
      content: contentEl.innerHTML,
      updatedAt: Date.now()
    };
  }

  function refreshStack() {
    if (!stackEditor || !stackTags) return;

    var raw = (stackEditor.textContent || "").trim();
    var tags = raw
      .split(/[,，]/)
      .map(function (tag) {
        return tag.trim();
      })
      .filter(Boolean);

    var seen = new Set();
    tags = tags.filter(function (tag) {
      if (seen.has(tag)) return false;
      seen.add(tag);
      return true;
    });

    stackTags.textContent = "";
    tags.forEach(function (tag) {
      var li = document.createElement("li");
      li.textContent = tag;
      stackTags.appendChild(li);
    });
  }

  function applyData(data) {
    if (!data || typeof data !== "object") return;
    if (typeof data.title === "string") titleEl.textContent = data.title;
    if (typeof data.lede === "string") ledeEl.textContent = data.lede;
    if (data.props && typeof data.props === "object") {
      propEls.forEach(function (el) {
        var value = data.props[el.dataset.prop];
        if (typeof value === "string") el.textContent = value;
      });
    }
    if (data.labels && typeof data.labels === "object") {
      propLabelEls.forEach(function (el) {
        var value = data.labels[el.dataset.propLabel];
        if (typeof value === "string") el.textContent = value;
      });
    }
    if (typeof data.content === "string") contentEl.innerHTML = data.content;
    if (data.updatedAt) setUpdated(data.updatedAt);
    refreshStack();
    syncMeta();
  }

  function refreshRepo(isEditing) {
    if (!repoEl) return;
    var text = (repoEl.textContent || "").trim();
    repoEl.classList.remove("is-placeholder");

    if (isEditing) {
      repoEl.textContent = text || "待补充";
      return;
    }

    var url = parseUrl(text);
    if (url) {
      repoEl.textContent = "";
      var link = document.createElement("a");
      link.href = url;
      link.textContent = text;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      repoEl.appendChild(link);
    } else {
      repoEl.textContent = text || "待补充";
      repoEl.classList.add("is-placeholder");
    }
  }

  function normalizeLinks(root) {
    if (!root || !root.querySelectorAll) return;
    Array.prototype.forEach.call(root.querySelectorAll("a"), function (link) {
      var href = link.getAttribute("href") || "";
      if (!parseUrl(href)) {
        link.removeAttribute("href");
        return;
      }
      link.setAttribute("target", "_blank");
      link.setAttribute("rel", "noopener noreferrer");
    });
  }

  /* ---------- saving ---------- */

  function applySavedMeta(data) {
    setUpdated(data.updatedAt);
    syncMeta();
  }

  function notifyPageUpdated() {
    try {
      if ("BroadcastChannel" in window) {
        var channel = new BroadcastChannel("yihan-site");
        channel.postMessage({ type: "page-updated", project: projectKey });
        channel.close();
      }
    } catch (e) {}
    try {
      window.dispatchEvent(
        new CustomEvent("yihan-page-updated", {
          detail: { project: projectKey }
        })
      );
    } catch (e) {}
  }

  function saveNow() {
    var mySeq = ++saveSeq;
    var run = saveChain.then(function () {
      var data = collectData();
      return writeSaved(data).then(function () {
        notifyPageUpdated();
        if (mySeq === saveSeq) {
          applySavedMeta(data);
          setSaveState("已保存 · " + formatTime(data.updatedAt));
        }
        return true;
      });
    });

    saveChain = run.catch(function () {});
    return run.catch(function () {
      if (mySeq === saveSeq) setSaveState("保存失败", true);
      showToast("保存失败：浏览器本地存储可能已满");
      return false;
    });
  }

  function scheduleSave() {
    if (!editing) return;
    setSaveState("保存中…");
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      saveTimer = null;
      void saveNow();
    }, 450);
  }

  /* ---------- editing mode ---------- */

  function setEditingUI(on) {
    editing = on;
    page.classList.toggle("is-editing", on);
    editBtn.setAttribute("aria-pressed", on ? "true" : "false");
    editText.textContent = on ? "完成" : "编辑页面";
    hint.hidden = !on;

    editableEls.forEach(function (el) {
      if (on) {
        el.setAttribute("contenteditable", "true");
        el.setAttribute("spellcheck", el === contentEl ? "true" : "false");
      } else {
        el.removeAttribute("contenteditable");
        el.removeAttribute("spellcheck");
      }
    });

    if (on) {
      try {
        document.execCommand("defaultParagraphSeparator", false, "p");
      } catch (e) {}
      refreshRepo(true);
      setSaveState("自动保存已开启");
      syncMeta();
    } else {
      hideToolbar();
      var active = document.activeElement;
      if (active && active.closest && active.closest("[contenteditable]")) {
        active.blur();
      }
      refreshStack();
      refreshRepo(false);
    }
  }

  function toggleEditing() {
    if (!editing) {
      setEditingUI(true);
      return Promise.resolve();
    }

    clearTimeout(saveTimer);
    saveTimer = null;
    editBtn.disabled = true;
    setSaveState("保存中…");

    return saveNow().then(function (ok) {
      editBtn.disabled = false;
      if (!ok) return;
      setEditingUI(false);
    });
  }

  /* ---------- floating toolbar ---------- */

  function hideToolbar() {
    toolbar.hidden = true;
    toolbar.classList.remove("is-visible", "is-linking");
    linkForm.hidden = true;
    linkInput.classList.remove("is-error");
    linkMode = false;
  }

  function positionToolbar(rect) {
    if (toolbar.hidden) return;
    var box = toolbar.getBoundingClientRect();
    var margin = 10;
    var left = rect.left + rect.width / 2 - box.width / 2;
    var top = rect.top - box.height - margin;

    if (top < 64) top = rect.bottom + margin;
    left = Math.max(8, Math.min(left, window.innerWidth - box.width - 8));
    top = Math.max(8, Math.min(top, window.innerHeight - box.height - 8));

    toolbar.style.left = Math.round(left) + "px";
    toolbar.style.top = Math.round(top) + "px";
  }

  function showToolbar(rect) {
    toolbar.hidden = false;
    toolbar.classList.add("is-visible");
    toolbar.classList.remove("is-linking");
    linkForm.hidden = true;
    linkMode = false;
    requestAnimationFrame(function () {
      positionToolbar(rect);
    });
  }

  function onSelectionChange() {
    if (!editing || linkMode) return;

    var sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) {
      hideToolbar();
      return;
    }

    var range = sel.getRangeAt(0);
    if (!inContent(range.commonAncestorContainer)) {
      hideToolbar();
      return;
    }

    lastRange = range.cloneRange();
    lastContentRange = range.cloneRange();
    showToolbar(range.getBoundingClientRect());
  }

  function restoreRange() {
    if (!lastRange) return;
    try {
      var sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(lastRange);
    } catch (e) {}
  }

  function selectionAnchor() {
    var sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return null;
    var el = elementOf(sel.getRangeAt(0).startContainer);
    return el && el.closest ? el.closest("a") : null;
  }

  function openLinkForm() {
    var sel = window.getSelection();
    if (
      !sel ||
      sel.rangeCount === 0 ||
      !inContent(sel.getRangeAt(0).commonAncestorContainer)
    ) {
      return;
    }

    lastRange = sel.getRangeAt(0).cloneRange();
    var existing = selectionAnchor();
    linkInput.value = existing ? existing.getAttribute("href") || "" : "";
    linkInput.classList.remove("is-error");

    toolbar.hidden = false;
    toolbar.classList.add("is-visible", "is-linking");
    linkForm.hidden = false;
    linkMode = true;

    requestAnimationFrame(function () {
      positionToolbar(lastRange.getBoundingClientRect());
      linkInput.focus();
      linkInput.select();
    });
  }

  function closeLinkForm() {
    linkMode = false;
    toolbar.classList.remove("is-linking");
    linkForm.hidden = true;
    linkInput.classList.remove("is-error");
    hideToolbar();
  }

  function applyLink() {
    var raw = linkInput.value.trim();
    var url = parseUrl(raw);
    if (!url) {
      linkInput.classList.add("is-error");
      linkInput.focus();
      return;
    }

    var targetRoot =
      (lastRange && editableRootOf(lastRange.commonAncestorContainer)) || contentEl;
    restoreRange();

    var sel = window.getSelection();
    var existing = selectionAnchor();

    if (existing) {
      existing.setAttribute("href", url);
      existing.setAttribute("target", "_blank");
      existing.setAttribute("rel", "noopener noreferrer");
    } else if (sel && sel.rangeCount && !sel.isCollapsed) {
      document.execCommand("createLink", false, url);
      normalizeLinks(targetRoot);
    } else if (sel && sel.rangeCount) {
      var link = document.createElement("a");
      link.href = url;
      link.textContent = raw || url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      var range = sel.getRangeAt(0);
      range.insertNode(link);
      range.setStartAfter(link);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
    }

    closeLinkForm();
    scheduleSave();

    if (targetRoot && targetRoot.focus) {
      targetRoot.focus({ preventScroll: true });
    }
  }

  function wrapInlineCode() {
    var sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) {
      showToast("先选中要设为行内代码的文字");
      return;
    }
    var text = sel.toString();
    document.execCommand(
      "insertHTML",
      false,
      "<code>" + escapeHtml(text) + "</code>"
    );
    scheduleSave();
  }

  /* ---------- images ---------- */

  function readAsDataURL(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () {
        resolve(reader.result);
      };
      reader.onerror = function () {
        reject(reader.error);
      };
      reader.readAsDataURL(file);
    });
  }

  function loadImageFile(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error("image decode failed"));
      };
      img.src = url;
    });
  }

  function supportsWebp() {
    if (webpSupport !== null) return webpSupport;
    try {
      var canvas = document.createElement("canvas");
      canvas.width = 1;
      canvas.height = 1;
      webpSupport = canvas.toDataURL("image/webp").indexOf("data:image/webp") === 0;
    } catch (e) {
      webpSupport = false;
    }
    return webpSupport;
  }

  function imageToDataUrl(file, maxDim) {
    if (file.type === "image/gif" && file.size <= 4 * 1024 * 1024) {
      return readAsDataURL(file);
    }
    if (file.size <= 700 * 1024) {
      return readAsDataURL(file);
    }

    return loadImageFile(file).then(function (img) {
      var max = maxDim || 1600;
      var scale = Math.min(
        1,
        max / Math.max(img.naturalWidth || max, img.naturalHeight || max)
      );
      var width = Math.max(1, Math.round((img.naturalWidth || max) * scale));
      var height = Math.max(1, Math.round((img.naturalHeight || max) * scale));
      var canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      var ctx = canvas.getContext("2d");
      var useWebp = supportsWebp();
      if (!useWebp) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, width, height);
      }
      ctx.drawImage(img, 0, 0, width, height);
      var out = useWebp
        ? canvas.toDataURL("image/webp", 0.9)
        : canvas.toDataURL("image/jpeg", 0.86);
      if (!out || out === "data:,") throw new Error("image encode failed");
      return out;
    });
  }

  function insertionAnchor() {
    var sel = window.getSelection();
    var node = null;

    if (sel && sel.rangeCount) {
      var range = sel.getRangeAt(0);
      if (contentEl.contains(range.commonAncestorContainer)) {
        node = range.commonAncestorContainer;
      }
    }
    if (
      !node &&
      lastContentRange &&
      contentEl.contains(lastContentRange.commonAncestorContainer)
    ) {
      node = lastContentRange.commonAncestorContainer;
    }

    if (!node) return contentEl.lastElementChild || contentEl;

    var el = elementOf(node);
    if (!el || !contentEl.contains(el)) {
      return contentEl.lastElementChild || contentEl;
    }

    var block = el.closest("p, h2, h3, li, blockquote, pre, figure, table, div");
    if (block) {
      if (block.tagName === "LI") {
        block = block.closest("ol, ul") || block;
      } else if (block.tagName === "TD" || block.tagName === "TH") {
        block = block.closest("table") || block;
      }
    }
    if (!block || !contentEl.contains(block)) {
      return contentEl.lastElementChild || contentEl;
    }
    return block;
  }

  function insertImages(files) {
    if (!editing || !files || !files.length) return Promise.resolve();

    setSaveState("正在处理图片…");
    var insertAfter = insertionAnchor();
    var lastParagraph = null;
    var insertedAny = false;

    var chain = Promise.resolve();
    Array.prototype.forEach.call(files, function (file) {
      chain = chain.then(function () {
        if (
          !file.type ||
          file.type.indexOf("image/") !== 0 ||
          file.type === "image/svg+xml"
        ) {
          showToast("暂不支持这种图片格式");
          return;
        }
        if (file.size > 20 * 1024 * 1024) {
          showToast("图片超过 20MB，已跳过");
          return;
        }

        return imageToDataUrl(file)
          .then(function (dataUrl) {
            var figure = document.createElement("figure");
            var img = document.createElement("img");
            img.src = dataUrl;
            img.alt = "";
            img.draggable = false;
            var caption = document.createElement("figcaption");
            figure.appendChild(img);
            figure.appendChild(caption);

            var paragraph = document.createElement("p");
            paragraph.appendChild(document.createElement("br"));

            if (insertAfter === contentEl) {
              contentEl.appendChild(figure);
              contentEl.appendChild(paragraph);
            } else {
              var parent = insertAfter.parentNode;
              parent.insertBefore(figure, insertAfter.nextSibling);
              parent.insertBefore(paragraph, figure.nextSibling);
            }

            insertAfter = paragraph;
            lastParagraph = paragraph;
            insertedAny = true;
          })
          .catch(function () {
            showToast("图片处理失败，已跳过");
          });
      });
    });

    return chain.then(function () {
      if (!insertedAny) {
        setSaveState("自动保存已开启");
        return;
      }

      if (lastParagraph) {
        var range = document.createRange();
        range.setStart(lastParagraph, 0);
        range.collapse(true);
        var sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        lastContentRange = range.cloneRange();
      }

      contentEl.focus({ preventScroll: true });
      return saveNow().then(function () {
        showToast("图片已插入并保存");
      });
    });
  }

  function setCaretFromPoint(x, y) {
    var range = null;
    if (document.caretRangeFromPoint) {
      range = document.caretRangeFromPoint(x, y);
    } else if (document.caretPositionFromPoint) {
      var pos = document.caretPositionFromPoint(x, y);
      if (pos) {
        range = document.createRange();
        range.setStart(pos.offsetNode, pos.offset);
        range.collapse(true);
      }
    }
    if (range && contentEl.contains(range.startContainer)) {
      var sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      lastContentRange = range.cloneRange();
    } else {
      lastContentRange = null;
    }
  }

  /* ---------- cover image ---------- */

  function updateCoverUI(hasCustom, hasCover) {
    hasCustomCover = !!hasCustom;
    hasCoverShown = !!hasCover;
    if (coverEl) {
      coverEl.classList.toggle("has-custom", hasCustomCover);
      coverEl.classList.toggle("has-cover", hasCoverShown);
    }
    if (coverBtnText) {
      coverBtnText.textContent = hasCoverShown ? "更换封面" : "添加封面";
    }
    if (coverRemove) coverRemove.hidden = !hasCustomCover;
  }

  function applyCover(record) {
    if (!coverImg) return Promise.resolve();
    var customUrl =
      record && typeof record.dataUrl === "string" && record.dataUrl
        ? record.dataUrl
        : "";
    var url = customUrl || defaultCoverSrc;

    if (!url) {
      coverImg.onerror = null;
      coverImg.removeAttribute("src");
      updateCoverUI(false, false);
      return Promise.resolve();
    }

    return new Promise(function (resolve) {
      var settled = false;

      function settle() {
        if (settled) return;
        settled = true;
        resolve();
      }

      coverImg.onerror = function () {
        coverImg.onerror = null;
        coverImg.removeAttribute("src");
        updateCoverUI(false, false);
        if (customUrl) showToast("封面图片加载失败");
        settle();
      };
      coverImg.onload = settle;
      coverImg.src = url;
      updateCoverUI(!!customUrl, true);
      if (coverImg.complete) settle();
    });
  }

  function loadCover() {
    if (!coverImg) return Promise.resolve();
    if (!window.YihanData || !window.YihanData.getCover) {
      return applyCover(null);
    }
    return window.YihanData.getCover(projectKey)
      .then(applyCover)
      .catch(function () {
        return applyCover(null);
      });
  }

  function setCoverBusy(busy, label) {
    coverBusy = busy;
    if (coverBtn) coverBtn.disabled = busy;
    if (coverRemove) coverRemove.disabled = busy;
    if (coverBtnText) {
      coverBtnText.textContent = busy
        ? label || "处理中…"
        : hasCoverShown
        ? "更换封面"
        : "添加封面";
    }
  }

  function uploadCover(file) {
    if (!editing || coverBusy) return;
    if (
      !file ||
      !file.type ||
      file.type.indexOf("image/") !== 0 ||
      file.type === "image/svg+xml"
    ) {
      showToast("请选择 PNG / JPG / WebP / GIF 图片");
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      showToast("封面图片超过 20MB");
      return;
    }
    if (!window.YihanData || !window.YihanData.setCover) {
      showToast("封面存储不可用");
      return;
    }

    setCoverBusy(true, "处理封面…");
    var savedUrl = "";

    imageToDataUrl(file, 2400)
      .then(function (dataUrl) {
        savedUrl = dataUrl;
        return window.YihanData.setCover(projectKey, {
          dataUrl: dataUrl,
          updatedAt: Date.now(),
          name: file.name || ""
        });
      })
      .then(function () {
        applyCover({ dataUrl: savedUrl });
        setCoverBusy(false);
        showToast("封面已更新，首页会同步显示");
      })
      .catch(function () {
        setCoverBusy(false);
        showToast("封面保存失败，图片可能过大");
      });
  }

  function removeCover() {
    if (!editing || coverBusy) return;
    if (!window.YihanData || !window.YihanData.removeCover) {
      showToast("封面存储不可用");
      return;
    }
    setCoverBusy(true, "移除中…");
    window.YihanData.removeCover(projectKey)
      .then(function () {
        applyCover(null);
        setCoverBusy(false);
        showToast("封面已移除");
      })
      .catch(function () {
        setCoverBusy(false);
        showToast("移除失败，请重试");
      });
  }

  /* ---------- site avatar ---------- */

  function applyAvatar(record) {
    if (!pageIcon || !avatarImg) return Promise.resolve();

    if (!record || typeof record.dataUrl !== "string" || !record.dataUrl) {
      avatarImg.onerror = null;
      avatarImg.removeAttribute("src");
      avatarImg.hidden = true;
      pageIcon.classList.remove("has-avatar");
      return Promise.resolve();
    }

    return new Promise(function (resolve) {
      var settled = false;

      function settle() {
        if (settled) return;
        settled = true;
        resolve();
      }

      avatarImg.onerror = function () {
        avatarImg.onerror = null;
        avatarImg.removeAttribute("src");
        avatarImg.hidden = true;
        pageIcon.classList.remove("has-avatar");
        showToast("头像加载失败");
        settle();
      };
      avatarImg.onload = settle;
      avatarImg.src = record.dataUrl;
      avatarImg.hidden = false;
      pageIcon.classList.add("has-avatar");
      if (avatarImg.complete) settle();
    });
  }

  function loadAvatar() {
    if (!pageIcon || !avatarImg) return Promise.resolve();
    var fallback = defaultAvatarSrc ? { dataUrl: defaultAvatarSrc } : null;
    if (!window.YihanData || !window.YihanData.getAvatar) {
      return applyAvatar(fallback);
    }
    return window.YihanData.getAvatar()
      .then(function (record) {
        return applyAvatar(record && record.dataUrl ? record : fallback);
      })
      .catch(function () {
        return applyAvatar(fallback);
      });
  }

  function avatarToDataUrl(file) {
    return loadImageFile(file).then(function (img) {
      var size = 512;
      var width = img.naturalWidth || size;
      var height = img.naturalHeight || size;
      var side = Math.min(width, height);
      var sx = (width - side) / 2;
      var sy = (height - side) / 2;

      var canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      var ctx = canvas.getContext("2d");
      var useWebp = supportsWebp();

      if (!useWebp) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, size, size);
      }
      ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);

      var out = useWebp
        ? canvas.toDataURL("image/webp", 0.9)
        : canvas.toDataURL("image/jpeg", 0.86);
      if (!out || out === "data:,") throw new Error("avatar encode failed");
      return out;
    });
  }

  function uploadAvatar(file) {
    if (!editing || avatarBusy) return;
    if (
      !file ||
      !file.type ||
      file.type.indexOf("image/") !== 0 ||
      file.type === "image/svg+xml"
    ) {
      showToast("请选择 PNG / JPG / WebP / GIF 图片");
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      showToast("头像图片超过 20MB");
      return;
    }
    if (!window.YihanData || !window.YihanData.setAvatar) {
      showToast("头像存储不可用");
      return;
    }

    avatarBusy = true;
    if (avatarBtn) avatarBtn.disabled = true;
    var savedUrl = "";

    avatarToDataUrl(file)
      .then(function (dataUrl) {
        savedUrl = dataUrl;
        return window.YihanData.setAvatar({
          dataUrl: dataUrl,
          updatedAt: Date.now(),
          name: file.name || ""
        });
      })
      .then(function () {
        applyAvatar({ dataUrl: savedUrl });
        showToast("头像已更新，首页同步显示");
      })
      .catch(function () {
        showToast("头像保存失败，图片可能过大");
      })
      .then(function () {
        avatarBusy = false;
        if (avatarBtn) avatarBtn.disabled = false;
      });
  }

  /* ---------- modal ---------- */

  function openModal() {
    modal.hidden = false;
    setTimeout(function () {
      resetConfirm.focus();
    }, 0);
  }

  function closeModal() {
    modal.hidden = true;
  }

  /* ---------- events ---------- */

  editBtn.addEventListener("click", function () {
    void toggleEditing();
  });

  page.addEventListener("input", function (event) {
    if (!editing) return;
    var target = event.target;
    if (!(target instanceof Element)) return;
    if (!target.closest('[contenteditable="true"]')) return;
    if (titleEl.contains(target)) syncMeta();
    scheduleSave();
  });

  page.addEventListener("focusout", function (event) {
    if (!editing) return;
    var target = event.target;
    if (target instanceof Element && target.closest('[contenteditable="true"]')) {
      scheduleSave();
    }
  });

  page.addEventListener(
    "click",
    function (event) {
      if (!editing) return;
      var link = event.target.closest ? event.target.closest("a") : null;
      if (link && !(event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        showToast("编辑模式下按住 Ctrl / ⌘ 点击可打开链接");
      }
    },
    false
  );

  document.addEventListener("selectionchange", onSelectionChange);

  window.addEventListener(
    "scroll",
    function () {
      if (!linkMode && !toolbar.hidden) hideToolbar();
    },
    { passive: true }
  );

  window.addEventListener("resize", function () {
    if (!linkMode && !toolbar.hidden) hideToolbar();
  });

  document.addEventListener(
    "mousedown",
    function (event) {
      if (toolbar.hidden) return;
      if (toolbar.contains(event.target)) return;
      if (linkMode) {
        closeLinkForm();
        return;
      }
      hideToolbar();
    },
    true
  );

  toolbar.addEventListener("mousedown", function (event) {
    if (event.target.closest("button")) event.preventDefault();
  });

  toolbar.addEventListener("click", function (event) {
    var btn = event.target.closest("[data-cmd]");
    if (!btn) return;
    var cmd = btn.dataset.cmd;
    if (cmd === "link") {
      openLinkForm();
      return;
    }
    if (cmd === "code") {
      wrapInlineCode();
      return;
    }
    try {
      document.execCommand("styleWithCSS", false, false);
      document.execCommand(cmd, false, null);
    } catch (e) {}
    scheduleSave();
    setTimeout(onSelectionChange, 0);
  });

  linkForm.addEventListener("submit", function (event) {
    event.preventDefault();
    applyLink();
  });

  linkCancel.addEventListener("click", function () {
    closeLinkForm();
  });

  linkInput.addEventListener("input", function () {
    linkInput.classList.remove("is-error");
  });

  linkInput.addEventListener("keydown", function (event) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeLinkForm();
    }
  });

  [titleEl, ledeEl].concat(propEls, propLabelEls).forEach(function (el) {
    el.addEventListener("keydown", function (event) {
      if (event.key === "Enter") {
        event.preventDefault();
        el.blur();
      }
    });
  });

  contentEl.addEventListener("paste", function (event) {
    if (!editing) return;
    var clipboard = event.clipboardData;
    if (!clipboard) return;

    var images = [];
    var i;
    if (clipboard.files) {
      for (i = 0; i < clipboard.files.length; i++) {
        if (clipboard.files[i].type.indexOf("image/") === 0) {
          images.push(clipboard.files[i]);
        }
      }
    }
    if (!images.length && clipboard.items) {
      for (i = 0; i < clipboard.items.length; i++) {
        var item = clipboard.items[i];
        if (item.kind === "file" && item.type.indexOf("image/") === 0) {
          var asFile = item.getAsFile();
          if (asFile) images.push(asFile);
        }
      }
    }
    if (images.length) {
      event.preventDefault();
      void insertImages(images);
      return;
    }

    var text = (clipboard.getData("text/plain") || "").trim();
    if (!text) return;
    event.preventDefault();

    var url = parseUrl(text);
    var sel = window.getSelection();
    if (url && !/\s/.test(text)) {
      if (sel && sel.rangeCount && !sel.isCollapsed) {
        document.execCommand("createLink", false, url);
        normalizeLinks(editableRootOf(sel.anchorNode) || contentEl);
      } else {
        document.execCommand(
          "insertHTML",
          false,
          '<a href="' +
            escapeAttr(url) +
            '" target="_blank" rel="noopener noreferrer">' +
            escapeHtml(text) +
            "</a>"
        );
      }
    } else {
      document.execCommand(
        "insertHTML",
        false,
        escapeHtml(text).replace(/\r\n|\r|\n/g, "<br>")
      );
    }
    scheduleSave();
  });

  contentEl.addEventListener("dragover", function (event) {
    if (!editing || !event.dataTransfer) return;
    if (Array.prototype.indexOf.call(event.dataTransfer.types || [], "Files") !== -1) {
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
    }
  });

  contentEl.addEventListener("drop", function (event) {
    if (!editing || !event.dataTransfer) return;
    var files = Array.prototype.slice.call(event.dataTransfer.files || []);
    var images = files.filter(function (file) {
      return file.type && file.type.indexOf("image/") === 0;
    });
    if (!images.length) return;
    event.preventDefault();
    setCaretFromPoint(event.clientX, event.clientY);
    void insertImages(images);
  });

  imageBtn.addEventListener("click", function () {
    if (!editing) return;
    fileInput.value = "";
    fileInput.click();
  });

  fileInput.addEventListener("change", function () {
    var files = Array.prototype.slice.call(fileInput.files || []);
    fileInput.value = "";
    if (files.length) void insertImages(files);
  });

  if (coverBtn && coverFileInput) {
    coverBtn.addEventListener("click", function () {
      if (!editing || coverBusy) return;
      coverFileInput.value = "";
      coverFileInput.click();
    });

    coverFileInput.addEventListener("change", function () {
      var file = coverFileInput.files && coverFileInput.files[0];
      coverFileInput.value = "";
      if (file) uploadCover(file);
    });
  }

  if (coverRemove) {
    coverRemove.addEventListener("click", removeCover);
  }

  if (coverEl) {
    coverEl.addEventListener("dragover", function (event) {
      if (!editing || !event.dataTransfer) return;
      if (
        Array.prototype.indexOf.call(event.dataTransfer.types || [], "Files") !== -1
      ) {
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
      }
    });

    coverEl.addEventListener("drop", function (event) {
      if (!editing || !event.dataTransfer) return;
      var files = Array.prototype.slice.call(event.dataTransfer.files || []);
      var imageFile = files.filter(function (file) {
        return file.type && file.type.indexOf("image/") === 0;
      })[0];
      if (!imageFile) {
        if (files.length) {
          event.preventDefault();
          showToast("请拖入图片文件");
        }
        return;
      }
      event.preventDefault();
      uploadCover(imageFile);
    });
  }

  if (avatarBtn && avatarFileInput) {
    avatarBtn.addEventListener("click", function () {
      if (!editing || avatarBusy) return;
      avatarFileInput.value = "";
      avatarFileInput.click();
    });

    avatarFileInput.addEventListener("change", function () {
      if (!editing) return;
      var file = avatarFileInput.files && avatarFileInput.files[0];
      avatarFileInput.value = "";
      if (file) uploadAvatar(file);
    });
  }

  resetBtn.addEventListener("click", openModal);

  modal.addEventListener("click", function (event) {
    if (event.target.hasAttribute("data-modal-close")) closeModal();
  });

  resetConfirm.addEventListener("click", function () {
    resetConfirm.disabled = true;
    var removeCoverTask =
      window.YihanData && window.YihanData.removeCover
        ? window.YihanData.removeCover(projectKey)
        : Promise.resolve();

    Promise.all([clearSaved(), removeCoverTask])
      .then(function () {
        notifyPageUpdated();
        closeModal();
        showToast("已恢复初始内容，正在刷新…");
        setTimeout(function () {
          window.location.reload();
        }, 350);
      })
      .catch(function () {
        resetConfirm.disabled = false;
        showToast("重置失败，请重试");
      });
  });

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape") {
      if (!modal.hidden) {
        closeModal();
        return;
      }
      if (linkMode) {
        closeLinkForm();
        return;
      }
      if (!toolbar.hidden) {
        hideToolbar();
        return;
      }
      if (editing) {
        event.preventDefault();
        void toggleEditing();
        return;
      }
    }

    if (
      editing &&
      (event.ctrlKey || event.metaKey) &&
      (event.key === "s" || event.key === "S")
    ) {
      event.preventDefault();
      clearTimeout(saveTimer);
      saveTimer = null;
      void saveNow();
    }
  });

  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "hidden" && editing) {
      clearTimeout(saveTimer);
      saveTimer = null;
      void saveNow();
    }
  });

  /* ---------- init ---------- */

  var initialReady = false;

  function finishInitial() {
    if (initialReady) return;
    initialReady = true;
    if (window.YihanReady) window.YihanReady.done();
  }

  if (window.YihanReady) window.YihanReady.register();

  refreshRepo(false);
  syncMeta();
  refreshStack();

  var savedReady = readSaved()
    .then(function (saved) {
      if (saved) {
        applyData(saved);
        refreshRepo(false);
        showToast("已恢复本机保存的修改");
      }
    })
    .catch(function () {});

  var coverReady = loadCover();
  var avatarReady = loadAvatar();

  Promise.all([savedReady, coverReady, avatarReady]).then(
    finishInitial,
    finishInitial
  );

  if (window.YihanData && window.YihanData.onCoverChange) {
    window.YihanData.onCoverChange(projectKey, function () {
      loadCover();
    });
  }

  window.addEventListener("pageshow", function () {
    loadCover();
  });
})();
