(function () {
  "use strict";

  window.YihanReady = {
    register: function () {},
    done: function () {}
  };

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

  /* Synchronous mirror of the about page's homepage-visible text (role + lede)
     so the homepage can paint the saved text on the very first frame. */
  var HOME_TEXT_KEY = "yihan:home-text";
  var ABOUT_KEY = "project:about";

  function syncAboutMirror(value) {
    try {
      if (!value || typeof value !== "object") {
        localStorage.removeItem(HOME_TEXT_KEY);
        return;
      }
      var mirror = {};
      var lede = typeof value.lede === "string" ? value.lede.trim() : "";
      var role =
        value.props && typeof value.props.identity === "string"
          ? value.props.identity.trim()
          : "";
      if (lede) mirror.lede = lede;
      if (role) mirror.role = role;
      if (mirror.lede || mirror.role) {
        localStorage.setItem(HOME_TEXT_KEY, JSON.stringify(mirror));
      } else {
        localStorage.removeItem(HOME_TEXT_KEY);
      }
    } catch (e) {}
  }

  /* Generic synchronous mirror of stored records (localStorage) so pages can
     paint saved text/content on the very first frame instead of flashing the
     static defaults. Falls back to dropping heavy fields if quota is exceeded. */
  var MIRROR_PREFIX = "yihan:mirror:";

  function writeMirror(key, value) {
    if (!key) return;
    try {
      if (value && typeof value === "object") {
        localStorage.setItem(MIRROR_PREFIX + key, JSON.stringify(value));
      } else {
        localStorage.removeItem(MIRROR_PREFIX + key);
      }
    } catch (e) {
      try {
        if (value && typeof value === "object") {
          var light = {};
          for (var k in value) {
            if (k !== "content" && k !== "cover") light[k] = value[k];
          }
          localStorage.setItem(MIRROR_PREFIX + key, JSON.stringify(light));
        } else {
          localStorage.removeItem(MIRROR_PREFIX + key);
        }
      } catch (e2) {}
    }
  }

  function readMirror(key) {
    try {
      var raw = localStorage.getItem(MIRROR_PREFIX + key);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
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
      })
      .then(function (res) {
        if (key === ABOUT_KEY) syncAboutMirror(value);
        if (key === AVATAR_KEY || key.indexOf("project:") === 0) {
          writeMirror(key, value);
        }
        return res;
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
      })
      .then(function (res) {
        if (key === ABOUT_KEY) syncAboutMirror(null);
        if (key === AVATAR_KEY || key.indexOf("project:") === 0) {
          writeMirror(key, null);
        }
        return res;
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

  /* Synchronous localStorage hints so pages can hide default cover art
     before the first paint (IndexedDB reads are async). */
  var HINT_KEY = "yihan:cover-hints";

  function readHints() {
    try {
      var raw = localStorage.getItem(HINT_KEY);
      var obj = raw ? JSON.parse(raw) : {};
      return obj && typeof obj === "object" ? obj : {};
    } catch (e) {
      return {};
    }
  }

  function setCoverHint(token, on) {
    if (!token) return;
    var hints = readHints();
    if (on) {
      hints[token] = 1;
    } else {
      delete hints[token];
    }
    try {
      if (Object.keys(hints).length) {
        localStorage.setItem(HINT_KEY, JSON.stringify(hints));
      } else {
        localStorage.removeItem(HINT_KEY);
      }
    } catch (e) {}
  }

  /* Synchronous mirror of cover data URLs (localStorage) so the <head>
     pre-paint script can show covers on the very first frame. */
  var CACHE_PREFIX = "yihan:cover-cache:";

  function cacheCover(token, dataUrl) {
    if (!token) return;
    try {
      if (typeof dataUrl === "string" && dataUrl.indexOf("data:image/") === 0) {
        localStorage.setItem(CACHE_PREFIX + token, dataUrl);
      } else {
        localStorage.removeItem(CACHE_PREFIX + token);
      }
    } catch (e) {}
  }

  function setCover(projectKey, record) {
    return set(COVER_PREFIX + projectKey, record).then(function () {
      var hasCover = !!(record && typeof record.dataUrl === "string" && record.dataUrl);
      setCoverHint(projectKey, hasCover);
      cacheCover(projectKey, hasCover ? record.dataUrl : "");
      broadcastCover(projectKey);
    });
  }

  function removeCover(projectKey) {
    return remove(COVER_PREFIX + projectKey).then(function () {
      setCoverHint(projectKey, false);
      cacheCover(projectKey, "");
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
    setCoverHint: setCoverHint,
    cacheCover: cacheCover,
    syncAboutMirror: syncAboutMirror,
    writeMirror: writeMirror,
    readMirror: readMirror,
    broadcastCover: broadcastCover,
    onCoverChange: onCoverChange,
    getAvatar: getAvatar,
    setAvatar: setAvatar,
    removeAvatar: removeAvatar,
    onAvatarChange: onAvatarChange
  };
})();
