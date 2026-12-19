(function () {
  "use strict";

  var params = new URLSearchParams(window.location.search);
  var id = params.get("id");
  var post = null;

  var doc = document.getElementById("post-doc");
  var errorEl = document.getElementById("post-error");
  var coverEl = document.getElementById("post-cover");
  var coverImg = document.getElementById("post-cover-img");
  var titleEl = document.getElementById("post-title");
  var summaryEl = document.getElementById("post-summary");
  var dateEl = document.getElementById("post-date");
  var fileEl = document.getElementById("post-file");
  var contentEl = document.getElementById("post-content");
  var crumbEl = document.getElementById("post-crumb");
  var footerEl = document.getElementById("post-footer");
  var deleteBtn = document.getElementById("post-delete");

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
    document.title = "帖子不存在 · Yihan";
  }

  if (!id || !window.YihanPosts) {
    showError();
    finishInitial();
    return;
  }

  window.YihanPosts.getPost(id)
    .then(function (record) {
      if (!record) {
        showError();
        finishInitial();
        return;
      }

      post = record;
      var title = record.title || "未命名帖子";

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
        window.YihanData.setCoverHint("post:" + id, !!record.cover);
      }
      if (window.YihanData && window.YihanData.cacheCover) {
        window.YihanData.cacheCover("post:" + id, record.cover || "");
      }
      if (window.YihanData && window.YihanData.writeMirror) {
        window.YihanData.writeMirror("posts:" + id, record);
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
          var ok = window.confirm("删除这篇帖子？删除后无法恢复。");
          if (!ok) return;

          deleteBtn.disabled = true;
          window.YihanPosts.removePost(id)
            .then(function () {
              window.location.href = "../index.html#posts";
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
