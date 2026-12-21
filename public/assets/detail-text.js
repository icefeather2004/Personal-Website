(function () {
  "use strict";

  var root = document.documentElement;

  function pad2(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function formatDate(ts) {
    var d = new Date(ts);
    if (isNaN(d.getTime())) return "—";
    return d.getFullYear() + "." + pad2(d.getMonth() + 1) + "." + pad2(d.getDate());
  }

  // Synchronous early text for uploaded project / post detail pages: reads the
  // mirror of the record (written when it was saved or on a previous visit) so
  // the saved title/summary/content paint before the async IndexedDB read.
  try {
    var id = new URLSearchParams(location.search).get("id");
    if (id) {
      var isPost = !!document.getElementById("post-doc");
      var raw = localStorage.getItem(
        "yihan:mirror:" + (isPost ? "posts:" : "uploads:") + id
      );
      if (raw) {
        var rec = JSON.parse(raw) || {};

        var title = rec.title || "";
        if (title) {
          document.title = title + " · Yihan";
          var crumb = document.getElementById(isPost ? "post-crumb" : "uploaded-crumb");
          if (crumb) crumb.textContent = title;
          var h1 = document.getElementById(isPost ? "post-title" : "uploaded-title");
          if (h1) h1.textContent = title;
        }

        var summary = document.getElementById(isPost ? "post-summary" : "uploaded-summary");
        if (summary) summary.textContent = rec.summary || "";

        var dateText = rec.createdAt ? formatDate(rec.createdAt) : "—";
        var dateEl = document.getElementById(isPost ? "post-date" : "uploaded-date");
        if (dateEl) dateEl.textContent = dateText;
        if (!isPost) {
          var fileEl = document.getElementById("uploaded-file");
          if (fileEl) fileEl.textContent = rec.fileName || "—";
        }
        var footerEl = document.getElementById(isPost ? "post-footer" : "uploaded-footer");
        if (footerEl) {
          footerEl.textContent = isPost
            ? "发布于 " + dateText
            : "由 Notion HTML 导入 · " + dateText;
        }

        if (typeof rec.content === "string") {
          var contentEl = document.getElementById(
            isPost ? "post-content" : "uploaded-content"
          );
          if (contentEl) contentEl.innerHTML = rec.content;
        }
      }
    }
  } catch (e) {}

  root.classList.remove("detail-text-pending");
})();
