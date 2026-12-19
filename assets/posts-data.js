(function () {
  "use strict";

  if (!window.YihanCollection) return;

  var store = window.YihanCollection.create({
    indexKey: "posts:index",
    prefix: "posts:",
    hintPrefix: "post:",
    idPrefix: "p",
    defaultTitle: "未命名帖子"
  });

  window.YihanPosts = {
    getIndex: store.getIndex,
    getPost: store.getItem,
    addPost: store.addItem,
    removePost: store.removeItem,
    makeId: store.makeId
  };
})();
