(function () {
  "use strict";

  var backups = typeof WeakMap === "function" ? new WeakMap() : null;

  function detach(container, selector) {
    if (!container || !backups) return;
    var arts = Array.prototype.slice.call(
      container.querySelectorAll(selector)
    );
    if (!arts.length) return;
    var list = backups.get(container);
    if (!list) {
      list = [];
      backups.set(container, list);
    }
    arts.forEach(function (art) {
      if (art.parentNode !== container) return;
      list.push(art);
      container.removeChild(art);
    });
  }

  function dropEarlyRule(container) {
    var style = document.getElementById("yihan-cover-hints-style");
    if (!style || !style.sheet) return;
    var sheet = style.sheet;
    var key =
      container.getAttribute && container.getAttribute("data-project");
    for (var idx = sheet.cssRules.length - 1; idx >= 0; idx--) {
      var selectorText = sheet.cssRules[idx].selectorText || "";
      if (key) {
        if (selectorText.indexOf('data-project="' + key + '"') !== -1) {
          sheet.deleteRule(idx);
        }
      } else if (
        selectorText.indexOf(".np-cover-art") !== -1 ||
        selectorText.indexOf(".uploaded-cover-art") !== -1 ||
        selectorText.indexOf(".np-cover-img") !== -1 ||
        selectorText.indexOf(".uploaded-cover-img") !== -1
      ) {
        sheet.deleteRule(idx);
      }
    }
  }

  function restore(container, selector) {
    if (!container) return;
    dropEarlyRule(container);
    if (backups) {
      var list = backups.get(container);
      if (list && list.length) {
        var keep = [];
        list.forEach(function (art) {
          if (art.parentNode === container) {
            keep.push(art);
            return;
          }
          if (selector && art.matches && !art.matches(selector)) {
            keep.push(art);
            return;
          }
          art.style.display = "";
          container.insertBefore(art, container.firstChild);
        });
        if (keep.length) backups.set(container, keep);
        else backups.delete(container);
      }
    }
    if (selector) {
      Array.prototype.forEach.call(
        container.querySelectorAll(selector),
        function (art) {
          if (art.style.display === "none") art.style.display = "";
        }
      );
    }
  }

  window.YihanCoverArt = {
    detach: detach,
    restore: restore
  };
})();
