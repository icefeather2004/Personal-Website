(function () {
  "use strict";

  var root = document.documentElement;

  function read(key) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  // Runs synchronously right after the sidebar text nodes so the saved role,
  // intro and avatar replace the static defaults before the first paint.
  try {
    var data = read("yihan:home-text") || {};
    var roleEl = document.querySelector(".home-role");
    var ledeEl = document.getElementById("home-lede");
    if (roleEl && typeof data.role === "string" && data.role) {
      roleEl.textContent = data.role;
    }
    if (ledeEl && typeof data.lede === "string" && data.lede) {
      ledeEl.textContent = data.lede;
    }
  } catch (e) {}

  try {
    var av = read("yihan:mirror:avatar:site");
    var img = document.getElementById("brand-avatar");
    if (av && img && typeof av.dataUrl === "string" && av.dataUrl) {
      img.src = av.dataUrl;
    }
  } catch (e) {}

  root.classList.remove("home-text-pending", "avatar-pending");
})();
