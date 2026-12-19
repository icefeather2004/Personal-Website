(function () {
  "use strict";

  var wrap = document.querySelector(".brand-avatar");
  var img = document.getElementById("brand-avatar");
  var initial = wrap ? wrap.querySelector(".brand-avatar-initial") : null;

  if (!wrap || !img || !window.YihanData || !window.YihanData.getAvatar) return;

  var initialReady = false;

  // Static fallback avatar, resolved relative to this script (assets/avatar.webp).
  var DEFAULT_AVATAR = (function () {
    var scripts = document.querySelectorAll('script[src*="site-avatar.js"]');
    var src = scripts.length ? scripts[scripts.length - 1].src : "";
    return src ? src.replace(/site-avatar\.js(\?.*)?$/, "avatar.webp") : "";
  })();

  function finishInitial() {
    if (initialReady) return;
    initialReady = true;
    if (window.YihanReady) window.YihanReady.done();
  }

  if (window.YihanReady) window.YihanReady.register();

  function clear() {
    document.documentElement.classList.remove("avatar-pending");
    img.onerror = null;
    img.removeAttribute("src");
    img.hidden = true;
    wrap.classList.remove("has-image");
    wrap.style.background = "";
    if (initial) initial.style.display = "";
  }

  function apply(record, done) {
    var settled = false;

    function settle() {
      if (settled) return;
      settled = true;
      if (done) done();
    }

    if (!record || typeof record.dataUrl !== "string" || !record.dataUrl) {
      clear();
      settle();
      return;
    }

    document.documentElement.classList.remove("avatar-pending");
    img.onerror = function () {
      clear();
      settle();
    };
    img.onload = settle;
    img.decoding = "async";
    img.src = record.dataUrl;
    img.hidden = false;
    wrap.classList.add("has-image");
    wrap.style.background = "transparent";
    if (initial) initial.style.display = "none";
    if (img.complete) settle();
  }

  function applyDefault(done) {
    if (DEFAULT_AVATAR) {
      apply({ dataUrl: DEFAULT_AVATAR }, done);
    } else {
      clear();
      if (done) done();
    }
  }

  function refresh(isInitial) {
    var done = isInitial ? finishInitial : null;
    window.YihanData.getAvatar()
      .then(function (record) {
        if (record && record.dataUrl) {
          if (window.YihanData.writeMirror) {
            window.YihanData.writeMirror("avatar:site", record);
          }
          apply(record, done);
        } else {
          if (window.YihanData.writeMirror) {
            window.YihanData.writeMirror("avatar:site", null);
          }
          applyDefault(done);
        }
      })
      .catch(function () {
        applyDefault(done);
      });
  }

  refresh(true);

  if (window.YihanData.onAvatarChange) {
    window.YihanData.onAvatarChange(function () {
      refresh(false);
    });
  }

  window.addEventListener("pageshow", function (event) {
    if (event.persisted) refresh(false);
  });
})();
