(function () {
  "use strict";

  var grid = document.getElementById("posts-list");
  var uploadBtn = document.getElementById("post-upload-btn");
  var modal = document.getElementById("post-upload-modal");

  if (
    !grid ||
    !uploadBtn ||
    !modal ||
    !window.YihanPosts ||
    !window.YihanHtmlImport
  ) {
    return;
  }

  var fileInput = document.getElementById("post-upload-file");
  var pickBtn = document.getElementById("post-upload-pick");
  var dropZone = document.getElementById("post-upload-drop");
  var statusEl = document.getElementById("post-upload-status");
  var preview = document.getElementById("post-upload-preview");
  var titleInput = document.getElementById("post-upload-title");
  var summaryInput = document.getElementById("post-upload-summary");
  var coverImg = document.getElementById("post-upload-cover");
  var coverFallback = document.getElementById("post-upload-cover-fallback");
  var coverBtn = document.getElementById("post-upload-cover-btn");
  var coverFileInput = document.getElementById("post-upload-cover-file");
  var addBtn = document.getElementById("post-upload-add-btn");
  var toastEl = document.getElementById("home-toast");

  var parsed = null;
  var parsing = false;
  var saving = false;
  var lastFocus = null;
  var toastTimer = null;

  var EMPTY_HTML =
    '<div class="posts-empty">' +
    '<p class="posts-empty-title">还没有帖子</p>' +
    '<p class="posts-empty-note">之后会在这里放一些学习笔记、项目复盘和心得体会。</p>' +
    "</div>";

  var PLACEHOLDER_ART =
    '<svg viewBox="0 0 640 360" fill="none" aria-hidden="true">' +
    '<rect x="232" y="112" width="176" height="136" rx="14" stroke="currentColor" stroke-width="3"/>' +
    '<path d="M270 156h100M270 186h100M270 216h62" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>' +
    "</svg>";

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

  function cleanText(text) {
    return String(text || "").replace(/\s+/g, " ").trim();
  }

  /* ---------- render posts ---------- */

  function createCard(meta) {
    var article = document.createElement("article");
    article.className = "post-card";

    var link = document.createElement("a");
    link.className = "post-card-link";
    link.href = "posts/post.html?id=" + encodeURIComponent(meta.id);

    var cover = document.createElement("div");
    cover.className = "post-card-cover";
    if (meta.cover) {
      var img = document.createElement("img");
      img.alt = "";
      img.loading = "lazy";
      img.src = meta.cover;
      cover.appendChild(img);
    } else {
      cover.classList.add("post-cover-fallback");
      cover.setAttribute("aria-hidden", "true");
      cover.innerHTML = PLACEHOLDER_ART;
    }

    var title = document.createElement("h3");
    title.className = "post-card-title";
    title.textContent = meta.title || "未命名帖子";

    link.appendChild(cover);
    link.appendChild(title);

    if (meta.summary) {
      var desc = document.createElement("p");
      desc.className = "post-card-desc";
      desc.textContent = meta.summary;
      link.appendChild(desc);
    }

    article.appendChild(link);
    return article;
  }

  function renderPosts() {
    return window.YihanPosts.getIndex()
      .then(function (index) {
        var list = index.slice().sort(function (a, b) {
          return (b.createdAt || 0) - (a.createdAt || 0);
        });
        grid.textContent = "";
        if (!list.length) {
          grid.innerHTML = EMPTY_HTML;
          return list;
        }
        list.forEach(function (meta) {
          grid.appendChild(createCard(meta));
        });
        return list;
      })
      .catch(function () {
        grid.innerHTML = EMPTY_HTML;
        return [];
      });
  }

  function waitForImage(img) {
    return new Promise(function (resolve) {
      if (img.complete) {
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

  function waitForCovers() {
    var imgs = Array.prototype.slice.call(
      grid.querySelectorAll(".post-card-cover img")
    );
    return Promise.all(imgs.map(waitForImage));
  }

  /* ---------- modal ---------- */

  function resetModal() {
    parsed = null;
    parsing = false;
    saving = false;
    fileInput.value = "";
    titleInput.value = "";
    summaryInput.value = "";
    preview.hidden = true;
    addBtn.disabled = false;
    setStatus("");
    coverImg.hidden = true;
    coverImg.removeAttribute("src");
    coverFallback.hidden = false;
    if (coverBtn) coverBtn.textContent = "选择封面";
    if (coverFileInput) coverFileInput.value = "";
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
      if (coverBtn) coverBtn.textContent = "更换封面";
    } else {
      coverImg.hidden = true;
      coverImg.removeAttribute("src");
      coverFallback.hidden = false;
      if (coverBtn) coverBtn.textContent = "选择封面";
    }
  }

  function coverFileToDataUrl(file) {
    return new Promise(function (resolve, reject) {
      if (
        !file ||
        !file.type ||
        file.type.indexOf("image/") !== 0 ||
        file.type === "image/svg+xml"
      ) {
        reject(new Error("请选择 PNG / JPG / WebP / GIF 图片"));
        return;
      }
      if (file.size > 20 * 1024 * 1024) {
        reject(new Error("封面图片超过 20MB"));
        return;
      }
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        try {
          var max = 1280;
          var w = img.naturalWidth || max;
          var h = img.naturalHeight || max;
          var scale = Math.min(1, max / Math.max(w, h));
          var cw = Math.max(1, Math.round(w * scale));
          var ch = Math.max(1, Math.round(h * scale));
          var canvas = document.createElement("canvas");
          canvas.width = cw;
          canvas.height = ch;
          canvas.getContext("2d").drawImage(img, 0, 0, cw, ch);
          var out = "";
          try {
            out = canvas.toDataURL("image/webp", 0.86);
          } catch (e) {}
          if (!out || out.indexOf("data:image/webp") !== 0) {
            out = canvas.toDataURL("image/jpeg", 0.86);
          }
          URL.revokeObjectURL(url);
          resolve(out);
        } catch (e) {
          URL.revokeObjectURL(url);
          reject(new Error("封面处理失败"));
        }
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error("图片无法读取"));
      };
      img.src = url;
    });
  }

  function handleParsed(result) {
    parsed = result;
    titleInput.value = result.title || "";
    summaryInput.value = result.summary || "";
    setCoverPreview(result.cover || "");
    preview.hidden = false;
    addBtn.disabled = false;

    var warnings = (result.warnings || []).join("；");
    if (warnings) {
      setStatus("解析完成。" + warnings, "error");
    } else {
      setStatus("解析完成，确认标题和摘要后发布帖子。");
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

    window.YihanHtmlImport.parseFile(file)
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

  function addPost() {
    if (!parsed || parsing || saving) return;

    var title = cleanText(titleInput.value) || parsed.title || "未命名帖子";
    var summary = cleanText(summaryInput.value) || parsed.summary || "";
    saving = true;
    addBtn.disabled = true;
    setStatus("正在发布帖子…", "busy");

    window.YihanPosts.addPost({
      title: title,
      summary: summary,
      cover: parsed.cover || "",
      content: parsed.content || "",
      format: "Notion HTML",
      fileName: parsed.fileName || "",
      createdAt: Date.now()
    })
      .then(function () {
        saving = false;
        closeModal();
        return renderPosts().then(waitForCovers);
      })
      .then(function () {
        showToast("帖子已发布");
      })
      .catch(function (error) {
        saving = false;
        addBtn.disabled = false;
        setStatus(
          "发布失败：" + (error && error.message ? error.message : "浏览器存储空间可能不足"),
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

  if (coverBtn && coverFileInput) {
    coverBtn.addEventListener("click", function () {
      if (!parsed || saving) return;
      coverFileInput.value = "";
      coverFileInput.click();
    });
    coverFileInput.addEventListener("change", function () {
      var file = coverFileInput.files && coverFileInput.files[0];
      coverFileInput.value = "";
      if (!file || !parsed) return;
      setStatus("正在处理封面…", "busy");
      coverFileToDataUrl(file)
        .then(function (dataUrl) {
          if (!parsed) return;
          parsed.cover = dataUrl;
          setCoverPreview(dataUrl);
          setStatus("封面已更新，确认后发布帖子。");
        })
        .catch(function (error) {
          setStatus(
            error && error.message ? error.message : "封面处理失败",
            "error"
          );
        });
    });
  }

  Array.prototype.forEach.call(
    modal.querySelectorAll("[data-post-upload-close]"),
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

  addBtn.addEventListener("click", addPost);

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && !modal.hidden) closeModal();
  });

  window.addEventListener("pageshow", function () {
    renderPosts().then(waitForCovers);
  });

  if (window.YihanReady) window.YihanReady.register();
  renderPosts()
    .then(waitForCovers)
    .then(function () {
      if (window.YihanReady) window.YihanReady.done();
    })
    .catch(function () {
      if (window.YihanReady) window.YihanReady.done();
    });
})();
