(function () {
  "use strict";

  var ledeEl = document.getElementById("home-lede");
  var roleEl = document.querySelector(".home-role");
  if ((!ledeEl && !roleEl) || !window.YihanData || !window.YihanData.get) return;

  var DEFAULT_INTRO =
    "我是 Yihan，一名喜欢把硬件和代码放在一起折腾的嵌入式开发者。这里记录我做过的项目、实现思路，以及那些还在继续琢磨的问题。";
  var DEFAULT_ROLE = "嵌入式开发者";

  function apply(record) {
    document.documentElement.classList.remove("home-text-pending");
    if (window.YihanData && window.YihanData.syncAboutMirror) {
      window.YihanData.syncAboutMirror(record);
    }

    if (ledeEl) {
      var intro =
        record && typeof record.lede === "string" && record.lede.trim()
          ? record.lede.trim()
          : DEFAULT_INTRO;
      if (ledeEl.textContent !== intro) ledeEl.textContent = intro;
    }

    if (roleEl) {
      var role =
        record &&
        record.props &&
        typeof record.props.identity === "string" &&
        record.props.identity.trim()
          ? record.props.identity.trim()
          : DEFAULT_ROLE;
      if (roleEl.textContent !== role) roleEl.textContent = role;
    }
  }

  function refresh() {
    window.YihanData.get("project:about")
      .then(apply)
      .catch(function () {
        apply(null);
      });
  }

  refresh();
  window.addEventListener("pageshow", function (event) {
    if (event.persisted) refresh();
  });

  if ("BroadcastChannel" in window) {
    try {
      var channel = new BroadcastChannel("yihan-site");
      channel.addEventListener("message", function (event) {
        var data = event.data;
        if (
          data &&
          data.type === "page-updated" &&
          data.project === "about"
        ) {
          refresh();
        }
      });
    } catch (e) {}
  }
})();
