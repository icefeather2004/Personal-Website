(function () {
  "use strict";

  var ICON_MOON =
    '<svg class="icon-moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M20.5 14.1A8.5 8.5 0 0 1 9.9 3.5 8.5 8.5 0 1 0 20.5 14.1Z" />' +
    "</svg>";
  var ICON_SUN =
    '<svg class="icon-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<circle cx="12" cy="12" r="4" />' +
    '<path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />' +
    "</svg>";

  function esc(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function readJson(key) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function renderHeader(el) {
    if (el.getAttribute("data-rendered") === "true") return;
    var home = el.getAttribute("data-home") || "index.html";
    var back = el.getAttribute("data-back") || home;
    var backLabel = el.getAttribute("data-back-label") || "返回首页";
    var crumb = el.getAttribute("data-crumb") || "";
    var crumbId = el.getAttribute("data-crumb-id");
    var idAttr = crumbId ? ' id="' + esc(crumbId) + '"' : "";
    var rootPrefix = home.replace(/index\.html.*$/i, "");
    var avatarSrc = rootPrefix + "assets/avatar.webp";

    // Prefer synchronous mirrors (saved titles / avatar) over static defaults.
    var crumbKey = el.getAttribute("data-crumb-key");
    if (crumbKey) {
      var crumbRec = readJson("yihan:mirror:" + crumbKey);
      if (crumbRec && typeof crumbRec.title === "string" && crumbRec.title.trim()) {
        crumb = crumbRec.title.trim();
      }
    } else {
      try {
        var qid = new URLSearchParams(location.search).get("id") || "";
        var base = (location.pathname.split("/").pop() || "").toLowerCase();
        if (qid && (base === "uploaded.html" || base === "post.html")) {
          var rec = readJson(
            "yihan:mirror:" +
              (base === "uploaded.html" ? "uploads:" : "posts:") +
              qid
          );
          if (rec && typeof rec.title === "string" && rec.title.trim()) {
            crumb = rec.title.trim();
          }
        }
      } catch (e) {}
    }
    var avRec = readJson("yihan:mirror:avatar:site");
    if (avRec && typeof avRec.dataUrl === "string" && avRec.dataUrl) {
      avatarSrc = avRec.dataUrl;
    }

    var ICON_LINK =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />' +
      '<path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />' +
      "</svg>";

    el.innerHTML =
      '<div class="reader-header-inner">' +
      '<a class="reader-back-btn" href="' +
      esc(back) +
      '" aria-label="' +
      esc(backLabel) +
      '">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="m15 4.5-7.5 7.5L15 19.5" />' +
      "</svg>" +
      "<span>返回</span>" +
      "</a>" +
      '<span class="reader-crumb np-crumb-current"' +
      idAttr +
      ">" +
      esc(crumb) +
      "</span>" +
      '<div class="reader-header-actions">' +
      '<button class="reader-action-btn" type="button" data-copy-link title="复制当前页面链接">' +
      ICON_LINK +
      '<span class="reader-action-label">复制链接</span>' +
      "</button>" +
      '<button class="theme-toggle" type="button" aria-label="切换深色模式" title="切换深色模式">' +
      ICON_MOON +
      ICON_SUN +
      "</button>" +
      "</div>" +
      "</div>";

    var copyBtn = el.querySelector("[data-copy-link]");
    if (copyBtn) {
      copyBtn.addEventListener("click", function () {
        var label = copyBtn.querySelector(".reader-action-label");
        var url = window.location.href;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard
            .writeText(url)
            .then(function () {
              if (label) {
                label.textContent = "已复制";
                setTimeout(function () {
                  label.textContent = "复制链接";
                }, 1800);
              }
            })
            .catch(function () {});
        }
      });
    }
    el.setAttribute("data-rendered", "true");
  }

  function renderFooter(el) {
    if (el.getAttribute("data-rendered") === "true") return;
    el.innerHTML =
      '<div class="container footer-inner">' +
      '<p>© <span data-year>2026</span> Yihan · 保持好奇，持续构建。</p>' +
      '<a href="#main">回到顶部</a>' +
      "</div>";
    el.setAttribute("data-rendered", "true");
  }

  function render() {
    Array.prototype.forEach.call(
      document.querySelectorAll("[data-site-header]"),
      renderHeader
    );
    Array.prototype.forEach.call(
      document.querySelectorAll("[data-site-footer]"),
      renderFooter
    );
  }

  window.YihanChrome = { render: render };
  render();
})();
