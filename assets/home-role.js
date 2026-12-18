(function () {
  "use strict";

  var el = document.querySelector(".home-role");
  if (!el || !window.YihanData || !window.YihanData.get) return;

  var DEFAULT_ROLE = "嵌入式开发者";

  var initialReady = false;

  function finishInitial() {
    if (initialReady) return;
    initialReady = true;
    if (window.YihanReady) window.YihanReady.done();
  }

  if (window.YihanReady) window.YihanReady.register();

  function apply(record) {
    var text =
      record &&
      record.props &&
      typeof record.props.identity === "string" &&
      record.props.identity.trim()
        ? record.props.identity.trim()
        : DEFAULT_ROLE;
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
