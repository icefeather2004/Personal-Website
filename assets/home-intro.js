(function () {
  "use strict";

  var el = document.getElementById("home-lede");
  if (!el || !window.YihanData || !window.YihanData.get) return;

  var DEFAULT_INTRO =
    "我是 Yihan，一名喜欢把硬件和代码放在一起折腾的嵌入式开发者。这里记录我做过的项目、实现思路，以及那些还在继续琢磨的问题。";

  var initialReady = false;

  function finishInitial() {
    if (initialReady) return;
    initialReady = true;
    if (window.YihanReady) window.YihanReady.done();
  }

  if (window.YihanReady) window.YihanReady.register();

  function apply(record) {
    var text =
      record && typeof record.lede === "string" && record.lede.trim()
        ? record.lede.trim()
        : DEFAULT_INTRO;
    if (el.textContent !== text) el.textContent = text;
  }

  function refresh(isInitial) {
    var done = isInitial ? finishInitial : null;
    window.YihanData.get("project:about")
      .then(function (record) {
        apply(record);
        if (done) done();
      })
      .catch(function () {
        apply(null);
        if (done) done();
      });
  }

  refresh(true);
  window.addEventListener("pageshow", function () {
    refresh(false);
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
          refresh(false);
        }
      });
    } catch (e) {}
  }
})();
