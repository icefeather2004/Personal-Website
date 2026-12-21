(function () {
  "use strict";

  // Shared IndexedDB collection store backing uploaded projects and posts.
  function create(options) {
    var INDEX_KEY = options.indexKey;
    var PREFIX = options.prefix;
    var HINT_PREFIX = options.hintPrefix;
    var ID_PREFIX = options.idPrefix;
    var DEFAULT_TITLE = options.defaultTitle;

    function data() {
      return window.YihanData;
    }

    function setHint(id, coverUrl) {
      var has = !!coverUrl;
      if (window.YihanData && window.YihanData.setCoverHint) {
        window.YihanData.setCoverHint(HINT_PREFIX + id, has);
      }
      if (window.YihanData && window.YihanData.cacheCover) {
        window.YihanData.cacheCover(HINT_PREFIX + id, has ? coverUrl : "");
      }
    }

    function getIndex() {
      if (!data()) return Promise.resolve([]);
      return data()
        .get(INDEX_KEY)
        .then(function (value) {
          return Array.isArray(value) ? value : [];
        })
        .catch(function () {
          return [];
        });
    }

    function getItem(id) {
      if (!data() || !id) return Promise.resolve(null);
      return data()
        .get(PREFIX + id)
        .catch(function () {
          return null;
        });
    }

    function makeId() {
      return (
        ID_PREFIX +
        Date.now().toString(36) +
        "-" +
        Math.random().toString(36).slice(2, 7)
      );
    }

    function addItem(item) {
      if (!data()) {
        return Promise.reject(new Error("storage unavailable"));
      }

      var id = item.id || makeId();
      var record = Object.assign({}, item, { id: id });
      var meta = {
        id: id,
        title: record.title || DEFAULT_TITLE,
        summary: record.summary || "",
        cover: record.cover || "",
        createdAt: record.createdAt || Date.now(),
        format: record.format || "Notion HTML",
        fileName: record.fileName || ""
      };

      return getIndex().then(function (index) {
        var next = index
          .filter(function (entry) {
            return entry.id !== id;
          })
          .concat([meta]);

        return data()
          .set(PREFIX + id, record)
          .then(function () {
            return data().set(INDEX_KEY, next);
          })
          .then(function () {
            setHint(id, meta.cover || "");
            if (window.YihanData.writeMirror) {
              window.YihanData.writeMirror(PREFIX + id, record);
            }
            return meta;
          });
      });
    }

    function removeItem(id) {
      if (!data()) return Promise.resolve();
      return getIndex().then(function (index) {
        var next = index.filter(function (entry) {
          return entry.id !== id;
        });
        return data()
          .remove(PREFIX + id)
          .then(function () {
            setHint(id, "");
            if (window.YihanData.writeMirror) {
              window.YihanData.writeMirror(PREFIX + id, null);
            }
          })
          .then(function () {
            return data().set(INDEX_KEY, next);
          });
      });
    }

    return {
      getIndex: getIndex,
      getItem: getItem,
      addItem: addItem,
      removeItem: removeItem,
      makeId: makeId
    };
  }

  window.YihanCollection = { create: create };
})();
