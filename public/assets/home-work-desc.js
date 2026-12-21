(function () {
  "use strict";

  var tiles = Array.prototype.slice.call(
    document.querySelectorAll(".project-tile[data-project]")
  );

  if (!tiles.length || !window.YihanData || !window.YihanData.get) return;

  var entries = [];

  tiles.forEach(function (tile) {
    var key = tile.getAttribute("data-project");
    if (!key) return;

    var desc = tile.querySelector(".project-tile-desc");
    if (!desc) return;

    entries.push({
      key: key,
      desc: desc,
      defaultDesc: desc.textContent.trim()
    });
  });

  if (!entries.length) return;

  var pendingInitial = entries.length;
  var initialReady = false;

  if (window.YihanReady) window.YihanReady.register();

  function finishInitial() {
    if (pendingInitial > 0) pendingInitial--;
    if (pendingInitial === 0 && !initialReady) {
      initialReady = true;
      if (window.YihanReady) window.YihanReady.done();
    }
  }

  function apply(entry, record) {
    document.documentElement.classList.remove("work-text-pending");
    if (window.YihanData && window.YihanData.writeMirror) {
      window.YihanData.writeMirror("project:" + entry.key, record || null);
    }
    var lede =
      record && typeof record.lede === "string" ? record.lede.trim() : "";
    entry.desc.textContent = lede || entry.defaultDesc;
  }

  function refresh(entry, done) {
    window.YihanData.get("project:" + entry.key)
      .then(function (record) {
        apply(entry, record);
        if (done) done();
      })
      .catch(function () {
        apply(entry, null);
        if (done) done();
      });
  }

  entries.forEach(function (entry) {
    refresh(entry, finishInitial);
  });

  window.addEventListener("pageshow", function () {
    entries.forEach(function (entry) {
      refresh(entry, null);
    });
  });

  if ("BroadcastChannel" in window) {
    try {
      var channel = new BroadcastChannel("yihan-site");
      channel.addEventListener("message", function (event) {
        var data = event.data;
        if (!data || data.type !== "page-updated") return;
        entries.forEach(function (entry) {
          if (entry.key === data.project) refresh(entry, null);
        });
      });
    } catch (e) {}
  }
})();
