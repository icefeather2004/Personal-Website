(function () {
  "use strict";

  var webpSupport = null;

  function supportsWebp() {
    if (webpSupport !== null) return webpSupport;
    try {
      var canvas = document.createElement("canvas");
      canvas.width = 1;
      canvas.height = 1;
      webpSupport =
        canvas.toDataURL("image/webp").indexOf("data:image/webp") === 0;
    } catch (e) {
      webpSupport = false;
    }
    return webpSupport;
  }

  function loadImage(url) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () {
        resolve(img);
      };
      img.onerror = function () {
        reject(new Error("image load failed"));
      };
      img.src = url;
    });
  }

  // Resize an already-loaded image and encode it as webp (or jpeg fallback).
  // Returns "" on failure.
  function encode(img, maxDim, quality) {
    try {
      var max = maxDim || 1600;
      var width = img.naturalWidth || max;
      var height = img.naturalHeight || max;
      var scale = Math.min(1, max / Math.max(width, height));
      var w = Math.max(1, Math.round(width * scale));
      var h = Math.max(1, Math.round(height * scale));
      var canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      var ctx = canvas.getContext("2d");
      var useWebp = supportsWebp();
      if (!useWebp) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, w, h);
      }
      ctx.drawImage(img, 0, 0, w, h);
      var out = "";
      try {
        out = useWebp
          ? canvas.toDataURL("image/webp", quality || 0.88)
          : canvas.toDataURL("image/jpeg", quality || 0.86);
      } catch (e) {}
      if (!out || out.indexOf("data:image/") !== 0) {
        out = canvas.toDataURL("image/jpeg", quality || 0.86);
      }
      return out || "";
    } catch (e) {
      return "";
    }
  }

  // data URL -> compressed data URL. GIF/SVG are returned untouched; on any
  // failure the original data URL is returned.
  function shrinkDataUrl(dataUrl, mime, maxDim, quality) {
    if (mime === "image/gif" || mime === "image/svg+xml") {
      return Promise.resolve(dataUrl);
    }
    return loadImage(dataUrl)
      .then(function (img) {
        return encode(img, maxDim, quality) || dataUrl;
      })
      .catch(function () {
        return dataUrl;
      });
  }

  // Local image File -> compressed data URL. Rejects with a user-facing
  // message for invalid/oversized/unreadable files.
  function fileToDataUrl(file, maxDim, quality) {
    return new Promise(function (resolve, reject) {
      if (
        !file ||
        !file.type ||
        file.type.indexOf("image/") !== 0 ||
        file.type === "image/svg+xml"
      ) {
        reject(new Error("请选择 PNG / JPG / WebP / GIF 图片"));
        return;
      }
      if (file.size > 20 * 1024 * 1024) {
        reject(new Error("图片超过 20MB"));
        return;
      }
      var url = URL.createObjectURL(file);
      loadImage(url).then(
        function (img) {
          var out = encode(img, maxDim, quality);
          URL.revokeObjectURL(url);
          if (!out) {
            reject(new Error("图片处理失败"));
            return;
          }
          resolve(out);
        },
        function () {
          URL.revokeObjectURL(url);
          reject(new Error("图片无法读取"));
        }
      );
    });
  }

  window.YihanImage = {
    supportsWebp: supportsWebp,
    loadImage: loadImage,
    encode: encode,
    shrinkDataUrl: shrinkDataUrl,
    fileToDataUrl: fileToDataUrl
  };
})();
