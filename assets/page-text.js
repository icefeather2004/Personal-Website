(function () {
  "use strict";

  var root = document.documentElement;

  function pad2(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function formatDate(ts) {
    var d = new Date(ts);
    if (isNaN(d.getTime())) return "";
    return d.getFullYear() + "." + pad2(d.getMonth() + 1) + "." + pad2(d.getDate());
  }

  // Runs synchronously during parsing (placed right after the article) so the
  // saved page text replaces the static defaults before first paint.
  try {
    // About page icon avatar (site avatar) from the synchronous mirror.
    try {
      var avRaw = localStorage.getItem("yihan:mirror:avatar:site");
      if (avRaw) {
        var av = JSON.parse(avRaw) || {};
        var avImg = document.getElementById("np-avatar-img");
        var icon = document.getElementById("np-page-icon");
        if (avImg && icon && typeof av.dataUrl === "string" && av.dataUrl) {
          avImg.src = av.dataUrl;
          avImg.hidden = false;
          icon.classList.add("has-avatar");
        }
      }
    } catch (e) {}

    var page = document.querySelector(".np-page");
    var key = page && page.getAttribute("data-project");
    if (key) {
      var raw = localStorage.getItem("yihan:mirror:project:" + key);
      if (raw) {
        var data = JSON.parse(raw) || {};

        if (typeof data.title === "string" && data.title.trim()) {
          var title = data.title.trim();
          var titleEl = document.getElementById("np-title");
          if (titleEl) titleEl.textContent = title;
          var crumb = document.querySelector(".np-crumb-current");
          if (crumb) crumb.textContent = title;
          document.title = title + " · Yihan";
        }

        if (typeof data.lede === "string") {
          var ledeEl = document.getElementById("np-lede");
          if (ledeEl) ledeEl.textContent = data.lede;
        }

        if (data.props && typeof data.props === "object") {
          Array.prototype.forEach.call(
            document.querySelectorAll("[data-prop]"),
            function (el) {
              var value = data.props[el.getAttribute("data-prop")];
              if (typeof value === "string") el.textContent = value;
            }
          );

          var stackRaw = data.props.stack;
          var stackTags = document.getElementById("np-stack-tags");
          if (typeof stackRaw === "string" && stackTags) {
            var tags = stackRaw
              .split(/[,，]/)
              .map(function (t) {
                return t.trim();
              })
              .filter(Boolean);
            stackTags.textContent = "";
            tags.forEach(function (t) {
              var li = document.createElement("li");
              li.textContent = t;
              stackTags.appendChild(li);
            });
          }
        }

        if (data.labels && typeof data.labels === "object") {
          Array.prototype.forEach.call(
            document.querySelectorAll("[data-prop-label]"),
            function (el) {
              var value = data.labels[el.getAttribute("data-prop-label")];
              if (typeof value === "string") el.textContent = value;
            }
          );
        }

        if (typeof data.content === "string") {
          var contentEl = document.getElementById("np-content");
          if (contentEl) contentEl.innerHTML = data.content;
        }

        if (data.updatedAt) {
          var dateText = formatDate(data.updatedAt);
          var updatedEl = document.querySelector("[data-updated]");
          if (updatedEl && dateText) updatedEl.textContent = "最后更新于 " + dateText;
        }
      }
    }
  } catch (e) {}

  root.classList.remove("page-text-pending");
})();
