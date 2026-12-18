(function () {
  "use strict";

  var INDEX_KEY = "posts:index";
  var PREFIX = "posts:";

  function data() {
    return window.YihanData;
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

  function getPost(id) {
    if (!data() || !id) return Promise.resolve(null);
    return data()
      .get(PREFIX + id)
      .catch(function () {
        return null;
      });
  }

  function makeId() {
    return (
      "p" +
      Date.now().toString(36) +
      "-" +
      Math.random().toString(36).slice(2, 7)
    );
  }

  function addPost(post) {
    if (!data()) {
      return Promise.reject(new Error("storage unavailable"));
    }

    var id = post.id || makeId();
    var record = Object.assign({}, post, { id: id });
    var meta = {
      id: id,
      title: record.title || "未命名帖子",
      summary: record.summary || "",
      cover: record.cover || "",
      createdAt: record.createdAt || Date.now(),
      format: record.format || "Notion HTML",
      fileName: record.fileName || ""
    };

    return getIndex().then(function (index) {
      var next = index
        .filter(function (item) {
          return item.id !== id;
        })
        .concat([meta]);

      return data()
        .set(PREFIX + id, record)
        .then(function () {
          return data().set(INDEX_KEY, next);
        })
        .then(function () {
          return meta;
        });
    });
  }

  function removePost(id) {
    if (!data()) return Promise.resolve();
    return getIndex().then(function (index) {
      var next = index.filter(function (item) {
        return item.id !== id;
      });
      return data()
        .remove(PREFIX + id)
        .then(function () {
          return data().set(INDEX_KEY, next);
        });
    });
  }

  window.YihanPosts = {
    getIndex: getIndex,
    getPost: getPost,
    addPost: addPost,
    removePost: removePost,
    makeId: makeId
  };
})();
