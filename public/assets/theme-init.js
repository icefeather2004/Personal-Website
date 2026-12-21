(function () {
  "use strict";

  var root = document.documentElement;
  root.classList.add("js");

  // Owner gate: editing / upload / delete UI is for the site owner only.
  // Local files (file://) and localhost keep it; the deployed site hides it
  // unless this browser is unlocked with ?owner=1 (saved in localStorage;
  // ?owner=0 locks again). UI-only gate, not an auth mechanism.
  try {
    var local =
      location.protocol === "file:" ||
      location.hostname === "localhost" ||
      location.hostname === "127.0.0.1";
    var ownerQuery = new URLSearchParams(location.search);
    if (ownerQuery.get("owner") === "1") {
      localStorage.setItem("yihan:owner", "1");
    } else if (ownerQuery.get("owner") === "0") {
      localStorage.removeItem("yihan:owner");
    }
    if (!(local || localStorage.getItem("yihan:owner") === "1")) {
      root.classList.add("owner-locked");
    }
  } catch (e) {
    root.classList.add("owner-locked");
  }

  try {
    var t = localStorage.getItem("theme");
    if (t === "light" || t === "dark") {
      root.dataset.theme = t;
    } else if (
      window.matchMedia &&
      window.matchMedia("(prefers-color-scheme: dark)").matches
    ) {
      root.dataset.theme = "dark";
    }
  } catch (e) {}

  // Pre-paint cover handling: synchronous localStorage hints + cached cover
  // data URLs so saved covers are visible on the very first frame.
  try {
    var hints =
      JSON.parse(localStorage.getItem("yihan:cover-hints") || "{}") || {};
    var rules = [];

    function cached(token) {
      try {
        var v = localStorage.getItem("yihan:cover-cache:" + token);
        return v && v.indexOf("data:image/") === 0
          ? v.replace(/["\\\r\n]/g, "")
          : "";
      } catch (e) {
        return "";
      }
    }

    function bgRule(selector, dataUrl) {
      return (
        selector +
        "{background-image:url(\"" +
        dataUrl +
        '");background-size:cover;background-position:center;background-repeat:no-repeat}'
      );
    }

    Object.keys(hints).forEach(function (key) {
      if (!/^[a-z0-9_-]+$/i.test(key)) return;
      var tileSel = '.project-tile[data-project="' + key + '"] ';
      rules.push(tileSel + ".project-tile-art{display:none}");
      var c = cached(key);
      if (c) {
        rules.push(tileSel + ".project-tile-img{display:block}");
        rules.push(bgRule(tileSel + ".project-tile-img", c));
      }
    });

    var base = (location.pathname.split("/").pop() || "").toLowerCase();
    var token = "";
    var isUploaded = false;
    if (base === "about.html") {
      token = "about";
    } else if (base === "uploaded.html" || base === "post.html") {
      var id = "";
      try {
        id = new URLSearchParams(location.search).get("id") || "";
      } catch (e) {}
      token = (base === "uploaded.html" ? "upload:" : "post:") + id;
      isUploaded = true;
    } else if (/\.html?$/i.test(base)) {
      token = base.replace(/\.html?$/i, "");
    }

    if (base === "about.html") {
      // The about page ships a static default cover image in the HTML.
      rules.push(".np-cover-art,.np-cover-meta{display:none}");
    } else if (token) {
      var c2 = cached(token);
      var covered = !!hints[token] || !!c2;
      if (covered) {
        rules.push(
          isUploaded
            ? ".uploaded-cover-art{display:none}"
            : ".np-cover-art,.np-cover-meta{display:none}"
        );
        if (c2) {
          var imgSel = isUploaded ? ".uploaded-cover-img" : ".np-cover-img";
          rules.push(imgSel + "{display:block}");
          rules.push(bgRule(imgSel, c2));
        }
      }
    }

    if (rules.length && location.protocol === "file:") {
      var style = document.createElement("style");
      style.id = "yihan-cover-hints-style";
      style.textContent = rules.join("");
      (document.head || root).appendChild(style);
    }
  } catch (e) {}

  // Pre-paint guards: when a synchronous mirror exists, hide the static
  // defaults so old text/avatar can never paint before the mirror script runs.
  try {
    var pending = [];

    function mirrorExists(key) {
      try {
        return !!localStorage.getItem("yihan:mirror:" + key);
      } catch (e) {
        return false;
      }
    }

    var pageBase = (location.pathname.split("/").pop() || "").toLowerCase();
    var isIndex = pageBase === "index.html" || pageBase === "";

    if (isIndex) {
      try {
        var avRaw = localStorage.getItem("yihan:mirror:avatar:site");
        if (avRaw) {
          var av = JSON.parse(avRaw) || {};
          if (typeof av.dataUrl === "string" && av.dataUrl) {
            pending.push("avatar-pending");
          }
        }
      } catch (e) {}

      try {
        var ht = JSON.parse(localStorage.getItem("yihan:home-text") || "null");
        if (ht && (ht.role || ht.lede)) pending.push("home-text-pending");
      } catch (e) {}

      try {
        for (var i = 0; i < localStorage.length; i++) {
          if ((localStorage.key(i) || "").indexOf("yihan:mirror:project:") === 0) {
            pending.push("work-text-pending");
            break;
          }
        }
      } catch (e) {}
    }

    if (
      pageBase === "about.html" ||
      pageBase === "reuleaux-triangle.html" ||
      pageBase === "car3.html"
    ) {
      var pKey =
        pageBase === "about.html" ? "about" : pageBase.replace(/\.html?$/i, "");
      if (mirrorExists("project:" + pKey)) pending.push("page-text-pending");
    } else if (pageBase === "uploaded.html" || pageBase === "post.html") {
      var pid = "";
      try {
        pid = new URLSearchParams(location.search).get("id") || "";
      } catch (e) {}
      var dToken = (pageBase === "uploaded.html" ? "uploads:" : "posts:") + pid;
      if (pid && mirrorExists(dToken)) pending.push("detail-text-pending");
    }

    if (pending.length) {
      pending.forEach(function (cls) {
        root.classList.add(cls);
      });
      // Failsafe: never leave content hidden if a mirror script fails.
      setTimeout(function () {
        pending.forEach(function (cls) {
          root.classList.remove(cls);
        });
      }, 1500);
    }
  } catch (e) {}
})();
