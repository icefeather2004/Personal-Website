(function () {
  "use strict";

  // Runs synchronously during parsing (placed right after the work section)
  // so saved titles / intros replace the static defaults before first paint.
  try {
    Array.prototype.forEach.call(
      document.querySelectorAll(".project-tile[data-project]"),
      function (tile) {
        var key = tile.getAttribute("data-project");
        var raw = localStorage.getItem("yihan:mirror:project:" + key);
        if (!raw) return;
        var data = JSON.parse(raw) || {};
        var id = tile.id;
        var title = typeof data.title === "string" ? data.title.trim() : "";
        var lede = typeof data.lede === "string" ? data.lede.trim() : "";

        if (title && id) {
          var indexName = document.querySelector(
            '.work-index-list a[href="#' + id + '"] .work-index-name'
          );
          if (indexName) indexName.textContent = title;
          var overlayTitle = document.getElementById(id + "-title");
          if (overlayTitle) overlayTitle.textContent = title;
        }
        if (lede) {
          var desc = tile.querySelector(".project-tile-desc");
          if (desc) desc.textContent = lede;
        }
      }
    );
  } catch (e) {}

  document.documentElement.classList.remove("work-text-pending");
})();
