(function () {
  "use strict";

  if (!window.YihanCollection) return;

  var store = window.YihanCollection.create({
    indexKey: "uploads:index",
    prefix: "uploads:",
    hintPrefix: "upload:",
    idPrefix: "u",
    defaultTitle: "未命名项目"
  });

  window.YihanUploads = {
    getIndex: store.getIndex,
    getProject: store.getItem,
    addProject: store.addItem,
    removeProject: store.removeItem,
    makeId: store.makeId
  };
})();
