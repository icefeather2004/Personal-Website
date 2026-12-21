(function () {
  "use strict";

  var tiles = Array.prototype.slice.call(
    document.querySelectorAll(".project-tile[data-project]")
  );

  if (!tiles.length || !window.YihanData || !window.YihanData.get) return;

  var entries = [];

  tiles.forEach(function (tile) {
    var id = tile.id;
    var key = tile.getAttribute("data-project");
    if (!id || !key) return;

    var indexName = document.querySelector(
      '.work-index-list a[href="#' + id + '"] .work-index-name'
    );
    var overlayTitle = document.getElementById(id + "-title");
    if (!indexName && !overlayTitle) return;

    entries.push({
      key: key,
      indexName: indexName,
      overlayTitle: overlayTitle,
      defaultIndex: indexName ? indexName.textContent : "",
      defaultTitle: overlayTitle ? overlayTitle.textContent : ""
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
    var title =
      record && typeof record.title === "string" ? record.title.trim() : "";
    if (entry.indexName) {
      entry.indexName.textContent = title || entry.defaultIndex;
    }
    if (entry.overlayTitle) {
      entry.overlayTitle.textContent = title || entry.defaultTitle;
    }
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

  window.addEventListener("pageshow", function (event) {
    if (!event.persisted) return;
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
