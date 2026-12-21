(function () {
  "use strict";

  var params = new URLSearchParams(window.location.search);
  var id = params.get("id");
  var project = null;

  var doc = document.getElementById("uploaded-doc");
  var errorEl = document.getElementById("uploaded-error");
  var coverEl = document.getElementById("uploaded-cover");
  var coverImg = document.getElementById("uploaded-cover-img");
  var titleEl = document.getElementById("uploaded-title");
  var summaryEl = document.getElementById("uploaded-summary");
  var dateEl = document.getElementById("uploaded-date");
  var fileEl = document.getElementById("uploaded-file");
  var contentEl = document.getElementById("uploaded-content");
  var crumbEl = document.getElementById("uploaded-crumb");
  var footerEl = document.getElementById("uploaded-footer");
  var deleteBtn = document.getElementById("uploaded-delete");

  function pad2(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function formatDate(ts) {
    var d = new Date(ts);
    if (isNaN(d.getTime())) return "—";
    return (
      d.getFullYear() +
      "." +
      pad2(d.getMonth() + 1) +
      "." +
      pad2(d.getDate())
    );
  }

  var initialReady = false;

  function finishInitial() {
    document.documentElement.classList.remove("detail-text-pending");
    if (initialReady) return;
    initialReady = true;
    if (window.YihanReady) window.YihanReady.done();
  }

  if (window.YihanReady) window.YihanReady.register();

  function showError() {
    if (doc) doc.hidden = true;
    if (coverEl) coverEl.hidden = true;
    if (errorEl) errorEl.hidden = false;
    document.title = "项目不存在 · Yihan";
  }

  if (!id || !window.YihanUploads) {
    showError();
    finishInitial();
    return;
  }

  window.YihanUploads.getProject(id)
    .then(function (record) {
      if (!record) {
        showError();
        finishInitial();
        return;
      }

      project = record;
      var title = record.title || "未命名项目";

      document.title = title + " · Yihan";
      if (crumbEl) crumbEl.textContent = title;
      if (titleEl) titleEl.textContent = title;
      if (summaryEl) summaryEl.textContent = record.summary || "";
      if (dateEl) dateEl.textContent = formatDate(record.createdAt);
      if (fileEl) fileEl.textContent = record.fileName || "—";
      if (footerEl) {
        footerEl.textContent = "由 Notion HTML 导入 · " + formatDate(record.createdAt);
      }
      if (contentEl) contentEl.innerHTML = record.content || "";

      var coverPromise = Promise.resolve();

      if (window.YihanData && window.YihanData.setCoverHint) {
        window.YihanData.setCoverHint("upload:" + id, !!record.cover);
      }
      if (window.YihanData && window.YihanData.cacheCover) {
        window.YihanData.cacheCover("upload:" + id, record.cover || "");
      }
      if (window.YihanData && window.YihanData.writeMirror) {
        window.YihanData.writeMirror("uploads:" + id, record);
      }

      if (record.cover && coverImg && coverEl) {
        if (window.YihanCoverArt) {
          window.YihanCoverArt.detach(coverEl, ".uploaded-cover-art");
        }
        coverPromise = new Promise(function (resolve) {
          var settled = false;

          function settle() {
            if (settled) return;
            settled = true;
            resolve();
          }

          coverImg.onerror = function () {
            coverImg.hidden = true;
            coverImg.removeAttribute("src");
            coverEl.classList.remove("has-cover");
            if (window.YihanCoverArt) {
              window.YihanCoverArt.restore(coverEl, ".uploaded-cover-art");
            }
            settle();
          };
          coverImg.onload = settle;
          coverImg.src = record.cover;
          coverImg.hidden = false;
          coverEl.classList.add("has-cover");
          if (coverImg.complete) settle();
        });
      } else if (coverEl && window.YihanCoverArt) {
        window.YihanCoverArt.restore(coverEl, ".uploaded-cover-art");
      }

      if (deleteBtn) {
        deleteBtn.addEventListener("click", function () {
          var ok = window.confirm(
            "删除这个上传的项目？删除后无法恢复。"
          );
          if (!ok) return;

          deleteBtn.disabled = true;
          window.YihanUploads.removeProject(id)
            .then(function () {
              window.location.href = "../index.html#work";
            })
            .catch(function () {
              deleteBtn.disabled = false;
              window.alert("删除失败，请重试。");
            });
        });
      }

      return coverPromise;
    })
    .then(function () {
      finishInitial();
    })
    .catch(function () {
      showError();
      finishInitial();
    });
})();
