(function () {
  "use strict";

  var root = document.documentElement;
  var toggle = document.querySelector(".theme-toggle");
  var mq =
    window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)");

  function storedTheme() {
    try {
      var t = localStorage.getItem("theme");
      return t === "light" || t === "dark" ? t : null;
    } catch (e) {
      return null;
    }
  }

  function currentTheme() {
    if (root.dataset.theme === "light" || root.dataset.theme === "dark") {
      return root.dataset.theme;
    }
    return mq && mq.matches ? "dark" : "light";
  }

  function applyTheme(theme, persist) {
    root.dataset.theme = theme;
    if (persist) {
      try {
        localStorage.setItem("theme", theme);
      } catch (e) {}
    }
    if (toggle) {
      var label = theme === "dark" ? "切换浅色模式" : "切换深色模式";
      toggle.setAttribute("aria-label", label);
      toggle.setAttribute("title", label);
    }
  }

  if (toggle) {
    applyTheme(currentTheme(), false);
    toggle.addEventListener("click", function () {
      applyTheme(currentTheme() === "dark" ? "light" : "dark", true);
    });
  }

  // Follow the system theme while the visitor has not chosen explicitly.
  if (mq) {
    var onSystemChange = function (event) {
      if (!storedTheme()) {
        applyTheme(event.matches ? "dark" : "light", false);
      }
    };
    if (mq.addEventListener) {
      mq.addEventListener("change", onSystemChange);
    } else if (mq.addListener) {
      mq.addListener(onSystemChange);
    }
  }

  // Reveal sections as they enter the viewport.
  var reveals = document.querySelectorAll(".reveal");
  if ("IntersectionObserver" in window) {
    var observer = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -40px 0px" }
    );
    reveals.forEach(function (el) {
      observer.observe(el);
    });
  } else {
    reveals.forEach(function (el) {
      el.classList.add("is-visible");
    });
  }

  // Keep the footer year current.
  document.querySelectorAll("[data-year]").forEach(function (el) {
    el.textContent = String(new Date().getFullYear());
  });

  // G2-continuous smooth corners (squircle)
  var squircleMobileMq =
    window.matchMedia && window.matchMedia("(max-width: 760px)");
  var squircleEntries = [];
  var squircleMap = typeof WeakMap === "function" ? new WeakMap() : null;
  var squircleResizeObs = null;

  function buildSquirclePathD(w, h, r) {
    var radius = Math.min(r, w / 3, h / 3);
    if (radius <= 0) return "";

    // G2-continuous smooth corner (27° cubic feather + 36° circular arc + 27° cubic feather)
    var p = 1.5 * radius;
    var p1 = 0.95035 * radius;
    var p2 = 0.75991 * radius;
    var ax = 0.54601 * radius;
    var ay = 0.10899 * radius;
    var arc = 0.21118 * radius;
    var c1x = ax - arc * 0.89101;
    var c1y = ay + arc * 0.45399;
    var c2x = ay + arc * 0.45399;
    var c2y = ax - arc * 0.89101;

    function n(v) {
      return v.toFixed(2);
    }

    var d = [
      // Top edge -> Top-right corner
      "M", n(p), "0",
      "L", n(w - p), "0",
      "C", n(w - p1), "0", n(w - p2), "0", n(w - ax), n(ay),
      "C", n(w - c1x), n(c1y), n(w - c2x), n(c2y), n(w - ay), n(ax),
      "C", n(w), n(p2), n(w), n(p1), n(w), n(p),

      // Right edge -> Bottom-right corner
      "L", n(w), n(h - p),
      "C", n(w), n(h - p1), n(w), n(h - p2), n(w - ay), n(h - ax),
      "C", n(w - c2x), n(h - c2y), n(w - c1x), n(h - c1y), n(w - ax), n(h - ay),
      "C", n(w - p2), n(h), n(w - p1), n(h), n(w - p), n(h),

      // Bottom edge -> Bottom-left corner
      "L", n(p), n(h),
      "C", n(p1), n(h), n(p2), n(h), n(ax), n(h - ay),
      "C", n(c1x), n(h - c1y), n(c2x), n(h - c2y), n(ay), n(h - ax),
      "C", "0", n(h - p2), "0", n(h - p1), "0", n(h - p),

      // Left edge -> Top-left corner
      "L", "0", n(p),
      "C", "0", n(p1), "0", n(p2), n(ay), n(ax),
      "C", n(c2x), n(c2y), n(c1x), n(c1y), n(ax), n(ay),
      "C", n(p2), "0", n(p1), "0", n(p), "0",
      "Z"
    ];

    return d.join(" ");
  }

  function applySquircle(entry) {
    var el = entry.el;
    if (!el || !el.isConnected) return false;
    var rect = el.getBoundingClientRect();
    var w = rect.width || el.clientWidth;
    var h = rect.height || el.clientHeight;
    if (!w || !h) return true;
    var r =
      typeof entry.getRadius === "function"
        ? entry.getRadius(w, h)
        : entry.getRadius;
    if (!r || r <= 0) return true;
    var wn = w.toFixed(2);
    var hn = h.toFixed(2);
    var key = wn + "x" + hn + ":" + r;
    if (key === entry.lastKey) return true;
    entry.lastKey = key;

    var pathD = buildSquirclePathD(w, h, r);
    if (!pathD) return true;

    var svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' +
      wn +
      " " +
      hn +
      '"><path fill="#fff" d="' +
      pathD +
      '"/></svg>';
    var maskValue = 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';

    el.style.webkitMaskImage = maskValue;
    el.style.maskImage = maskValue;
    el.style.webkitMaskSize = "100% 100%";
    el.style.maskSize = "100% 100%";
    el.style.webkitMaskRepeat = "no-repeat";
    el.style.maskRepeat = "no-repeat";
    el.style.clipPath = "";
    el.style.webkitClipPath = "";

    if (el.style.maskImage || el.style.webkitMaskImage) {
      el.classList.add("has-squircle");
    } else {
      var clipValue = 'path("' + pathD + '")';
      el.style.clipPath = clipValue;
      el.style.webkitClipPath = clipValue;
      if (el.style.clipPath || el.style.webkitClipPath) {
        el.classList.add("has-squircle");
      }
    }
    return true;
  }

  function refreshAllSquircles() {
    for (var i = squircleEntries.length - 1; i >= 0; i--) {
      var entry = squircleEntries[i];
      if (!applySquircle(entry)) {
        if (squircleResizeObs) squircleResizeObs.unobserve(entry.el);
        squircleEntries.splice(i, 1);
      }
    }
  }

  function findEntry(el) {
    if (squircleMap) return squircleMap.get(el) || null;
    for (var i = 0; i < squircleEntries.length; i++) {
      if (squircleEntries[i].el === el) return squircleEntries[i];
    }
    return null;
  }

  function observeSquircle(el, getRadius) {
    if (!el) return;
    var entry = findEntry(el);
    if (entry) {
      entry.getRadius = getRadius;
      applySquircle(entry);
      return;
    }

    entry = { el: el, getRadius: getRadius, lastKey: "" };
    if (squircleMap) squircleMap.set(el, entry);
    squircleEntries.push(entry);

    if (!squircleResizeObs && "ResizeObserver" in window) {
      squircleResizeObs = new ResizeObserver(function (items) {
        items.forEach(function (item) {
          var targetEntry = findEntry(item.target);
          if (targetEntry && !applySquircle(targetEntry)) {
            squircleResizeObs.unobserve(item.target);
          }
        });
      });
    }
    if (squircleResizeObs) squircleResizeObs.observe(el);
    applySquircle(entry);
  }

  window.addEventListener("resize", refreshAllSquircles);

  function defaultCoverRadius() {
    return squircleMobileMq && squircleMobileMq.matches ? 18 : 24;
  }

  document.querySelectorAll(".np-cover").forEach(function (el) {
    observeSquircle(el, defaultCoverRadius);
  });

  window.YihanSquircle = {
    observe: observeSquircle,
    refresh: refreshAllSquircles
  };
})();
