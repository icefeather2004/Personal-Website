(function () {
  "use strict";

  var tiles = Array.prototype.slice.call(
    document.querySelectorAll(".project-tile[data-project]")
  );

  if (!tiles.length || !window.YihanData) return;

  var pendingInitial = tiles.length;
  var initialReady = false;

  if (window.YihanReady) window.YihanReady.register();

  function finishTile() {
    if (pendingInitial > 0) pendingInitial--;
    if (pendingInitial === 0 && !initialReady) {
      initialReady = true;
      if (window.YihanReady) window.YihanReady.done();
    }
  }

  function clearTile(tile) {
    var img = tile.querySelector(".project-tile-img");
    if (!img) return;
    img.onerror = null;
    img.removeAttribute("src");
    img.hidden = true;
    tile.classList.remove("has-cover");
  }

  function applyCover(tile, record, done) {
    var img = tile.querySelector(".project-tile-img");
    var settled = false;

    function settle() {
      if (settled) return;
      settled = true;
      if (done) done();
    }

    if (!img) {
      settle();
      return;
    }

    if (!record || typeof record.dataUrl !== "string" || !record.dataUrl) {
      clearTile(tile);
      settle();
      return;
    }

    img.onerror = function () {
      clearTile(tile);
      settle();
    };
    img.onload = settle;
    img.src = record.dataUrl;
    img.hidden = false;
    tile.classList.add("has-cover");
    if (img.complete) settle();
  }

  function refresh(tile, done) {
    var key = tile.getAttribute("data-project");
    if (!key) {
      if (done) done();
      return;
    }
    window.YihanData.getCover(key)
      .then(function (record) {
        applyCover(tile, record, done);
      })
      .catch(function () {
        clearTile(tile);
        if (done) done();
      });
  }

  tiles.forEach(function (tile) {
    refresh(tile, finishTile);
    var key = tile.getAttribute("data-project");
    if (key) {
      window.YihanData.onCoverChange(key, function () {
        refresh(tile, null);
      });
    }
  });

  window.addEventListener("pageshow", function () {
    tiles.forEach(function (tile) {
      refresh(tile, null);
    });
  });
})();
