(function () {
  "use strict";

  var pendingReady = 0;
  var readyTimer = null;

  function revealWhenReady() {
    document.documentElement.classList.remove("site-loading");
  }

  window.YihanReady = {
    register: function () {
      pendingReady++;
      clearTimeout(readyTimer);
    },
    done: function () {
      if (pendingReady > 0) pendingReady--;
      if (pendingReady === 0) revealWhenReady();
    }
  };

  readyTimer = setTimeout(revealWhenReady, 3000);

  var DB_NAME = "yihan-site";
  var DB_VERSION = 1;
  var STORE = "pages";
  var LS_PREFIX = "yihan:data:";
  var COVER_PREFIX = "cover:";
  var AVATAR_KEY = "avatar:site";
  var AVATAR_EVENT = "yihan-avatar-changed";
  var CHANNEL_NAME = "yihan-site";

  var dbPromise = null;
  var channel = null;

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      if (!("indexedDB" in window)) {
        reject(new Error("IndexedDB unavailable"));
        return;
      }
      var req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(STORE)) {
          db.createObjectStore(STORE);
        }
      };
      req.onsuccess = function () {
        resolve(req.result);
      };
      req.onerror = function () {
        reject(req.error || new Error("IndexedDB open failed"));
      };
    });
    return dbPromise;
  }

  function get(key) {
    return openDB()
      .then(function (db) {
        return new Promise(function (resolve, reject) {
          var tx = db.transaction(STORE, "readonly");
          var req = tx.objectStore(STORE).get(key);
          req.onsuccess = function () {
            resolve(req.result || null);
          };
          req.onerror = function () {
            reject(req.error);
          };
        });
      })
      .catch(function () {
        try {
          var raw = localStorage.getItem(LS_PREFIX + key);
          return raw ? JSON.parse(raw) : null;
        } catch (e) {
          return null;
        }
      });
  }

  function set(key, value) {
    return openDB()
      .then(function (db) {
        return new Promise(function (resolve, reject) {
          var tx = db.transaction(STORE, "readwrite");
          tx.objectStore(STORE).put(value, key);
          tx.oncomplete = function () {
            resolve();
          };
          tx.onerror = function () {
            reject(tx.error);
          };
          tx.onabort = function () {
            reject(tx.error || new Error("transaction aborted"));
          };
        });
      })
      .then(function () {
        try {
          localStorage.removeItem(LS_PREFIX + key);
        } catch (e) {}
      })
      .catch(function (err) {
        localStorage.setItem(LS_PREFIX + key, JSON.stringify(value));
        return err;
      });
  }

  function remove(key) {
    return openDB()
      .then(function (db) {
        return new Promise(function (resolve, reject) {
          var tx = db.transaction(STORE, "readwrite");
          tx.objectStore(STORE).delete(key);
          tx.oncomplete = function () {
            resolve();
          };
          tx.onerror = function () {
            reject(tx.error);
          };
        });
      })
      .catch(function () {})
      .then(function () {
        try {
          localStorage.removeItem(LS_PREFIX + key);
        } catch (e) {}
      });
  }

  function getChannel() {
    if (!("BroadcastChannel" in window)) return null;
    if (!channel) {
      try {
        channel = new BroadcastChannel(CHANNEL_NAME);
      } catch (e) {
        channel = null;
      }
    }
    return channel;
  }

  function broadcastCover(projectKey) {
    var ch = getChannel();
    if (!ch) return;
    try {
      ch.postMessage({ type: "cover-changed", project: projectKey });
    } catch (e) {}
  }

  function getCover(projectKey) {
    return get(COVER_PREFIX + projectKey);
  }

  function setCover(projectKey, record) {
    return set(COVER_PREFIX + projectKey, record).then(function () {
      broadcastCover(projectKey);
    });
  }

  function removeCover(projectKey) {
    return remove(COVER_PREFIX + projectKey).then(function () {
      broadcastCover(projectKey);
    });
  }

  function onCoverChange(projectKey, callback) {
    if (!("BroadcastChannel" in window)) return function () {};
    var ch;
    try {
      ch = new BroadcastChannel(CHANNEL_NAME);
    } catch (e) {
      return function () {};
    }
    function handler(event) {
      var data = event.data;
      if (data && data.type === "cover-changed" && data.project === projectKey) {
        callback();
      }
    }
    ch.addEventListener("message", handler);
    return function () {
      ch.removeEventListener("message", handler);
      ch.close();
    };
  }

  /* ---------- site avatar ---------- */

  function getAvatar() {
    return get(AVATAR_KEY);
  }

  function notifyAvatarChange() {
    var ch = getChannel();
    if (ch) {
      try {
        ch.postMessage({ type: "avatar-changed" });
      } catch (e) {}
    }
    try {
      window.dispatchEvent(new Event(AVATAR_EVENT));
    } catch (e) {}
  }

  function setAvatar(record) {
    return set(AVATAR_KEY, record).then(function () {
      notifyAvatarChange();
    });
  }

  function removeAvatar() {
    return remove(AVATAR_KEY).then(function () {
      notifyAvatarChange();
    });
  }

  function onAvatarChange(callback) {
    var cleanups = [];

    if ("BroadcastChannel" in window) {
      try {
        var ch = new BroadcastChannel(CHANNEL_NAME);
        function handler(event) {
          var data = event.data;
          if (data && data.type === "avatar-changed") callback();
        }
        ch.addEventListener("message", handler);
        cleanups.push(function () {
          ch.removeEventListener("message", handler);
          ch.close();
        });
      } catch (e) {}
    }

    function localHandler() {
      callback();
    }
    window.addEventListener(AVATAR_EVENT, localHandler);
    cleanups.push(function () {
      window.removeEventListener(AVATAR_EVENT, localHandler);
    });

    return function () {
      cleanups.forEach(function (fn) {
        fn();
      });
    };
  }

  window.YihanData = {
    get: get,
    set: set,
    remove: remove,
    getCover: getCover,
    setCover: setCover,
    removeCover: removeCover,
    broadcastCover: broadcastCover,
    onCoverChange: onCoverChange,
    getAvatar: getAvatar,
    setAvatar: setAvatar,
    removeAvatar: removeAvatar,
    onAvatarChange: onAvatarChange
  };
})();
