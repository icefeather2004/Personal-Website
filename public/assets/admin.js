(function () {
  "use strict";

  // =========================================================================
  // 1. Theme toggles
  // =========================================================================
  const root = document.documentElement;
  const darkMq = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)");
  const themeButtons = Array.from(document.querySelectorAll("[data-theme-toggle]"));

  function currentTheme() {
    if (root.dataset.theme === "dark" || root.dataset.theme === "light") {
      return root.dataset.theme;
    }
    return darkMq && darkMq.matches ? "dark" : "light";
  }

  function applyTheme(next, persist) {
    root.dataset.theme = next;
    if (persist) {
      try {
        localStorage.setItem("theme", next);
      } catch {}
    }
    const label = next === "dark" ? "切换浅色模式" : "切换深色模式";
    themeButtons.forEach((b) => {
      b.setAttribute("aria-label", label);
      b.setAttribute("title", label);
    });
  }

  applyTheme(currentTheme(), false);
  themeButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      applyTheme(currentTheme() === "dark" ? "light" : "dark", true);
    });
  });

  // =========================================================================
  // 2. State & DOM references
  // =========================================================================
  const state = {
    authenticated: false,
    csrfToken: "",
    version: 0,
    profile: null,
    works: [],
    posts: [],
    selectedWorkId: null, // null means creating a new work
    selectedPostId: null, // null means creating a new post
    pendingDeleteKind: null, // 'work' | 'post'
    workCoverUrl: "",
    postCoverUrl: "",
    profileAvatarUrl: "",
    profileCoverUrl: "",
    activeUploads: 0,
    saving: false
  };

  const el = {
    boot: document.getElementById("admin-boot"),
    loginScreen: document.getElementById("admin-login-screen"),
    loginForm: document.getElementById("admin-login-form"),
    passwordInput: document.getElementById("admin-password-input"),
    loginError: document.getElementById("admin-login-error"),
    loginSubmit: document.getElementById("admin-login-submit"),
    app: document.getElementById("admin-app"),
    syncPill: document.getElementById("admin-sync-pill"),
    exportBtn: document.getElementById("admin-export-btn"),
    logoutBtn: document.getElementById("admin-logout-btn"),
    tabWorks: document.getElementById("tab-btn-works"),
    tabPosts: document.getElementById("tab-btn-posts"),
    tabProfile: document.getElementById("tab-btn-profile"),
    panelWorks: document.getElementById("panel-works"),
    panelPosts: document.getElementById("panel-posts"),
    panelProfile: document.getElementById("panel-profile"),
    conflictBanner: document.getElementById("admin-conflict-banner"),
    conflictMsg: document.getElementById("admin-conflict-msg"),
    conflictReload: document.getElementById("admin-conflict-reload"),
    conflictDismiss: document.getElementById("admin-conflict-dismiss"),
    // Works
    workList: document.getElementById("admin-work-list"),
    workNewBtn: document.getElementById("work-new-btn"),
    workForm: document.getElementById("work-form"),
    workHeading: document.getElementById("work-editor-heading"),
    workMeta: document.getElementById("work-editor-meta"),
    workPreviewLink: document.getElementById("work-preview-link"),
    workDeleteBtn: document.getElementById("work-delete-btn"),
    workSaveBtn: document.getElementById("work-save-btn"),
    workTitle: document.getElementById("work-title"),
    workYear: document.getElementById("work-year"),
    workCategory: document.getElementById("work-category"),
    workLede: document.getElementById("work-lede"),
    workCoverPreview: document.getElementById("work-cover-preview"),
    workCoverEmpty: document.getElementById("work-cover-empty"),
    workCoverUploadBtn: document.getElementById("work-cover-upload-btn"),
    workCoverClearBtn: document.getElementById("work-cover-clear-btn"),
    workCoverFile: document.getElementById("work-cover-file"),
    workCoverStatus: document.getElementById("work-cover-status"),
    workPropTime: document.getElementById("work-prop-time"),
    workPropRole: document.getElementById("work-prop-role"),
    workPropPlatform: document.getElementById("work-prop-platform"),
    workPropStatus: document.getElementById("work-prop-status"),
    workPropStack: document.getElementById("work-prop-stack"),
    workPropRepo: document.getElementById("work-prop-repo"),
    workAddMetricBtn: document.getElementById("work-add-metric-btn"),
    workMetricsList: document.getElementById("work-metrics-list"),
    workAddLinkBtn: document.getElementById("work-add-link-btn"),
    workLinksList: document.getElementById("work-links-list"),
    workBodyEditor: document.getElementById("work-body-editor"),
    workBodySource: document.getElementById("work-body-source"),
    // Posts
    postList: document.getElementById("admin-post-list"),
    postNewBtn: document.getElementById("post-new-btn"),
    postForm: document.getElementById("post-form"),
    postHeading: document.getElementById("post-editor-heading"),
    postMeta: document.getElementById("post-editor-meta"),
    postPreviewLink: document.getElementById("post-preview-link"),
    postDeleteBtn: document.getElementById("post-delete-btn"),
    postSaveBtn: document.getElementById("post-save-btn"),
    postNotionDrop: document.getElementById("post-notion-drop"),
    postNotionStatus: document.getElementById("post-notion-status"),
    postNotionPickBtn: document.getElementById("post-notion-pick-btn"),
    postNotionFile: document.getElementById("post-notion-file"),
    postTitle: document.getElementById("post-title-input"),
    postDate: document.getElementById("post-date-input"),
    postSummary: document.getElementById("post-summary-input"),
    postCoverPreview: document.getElementById("post-cover-preview"),
    postCoverEmpty: document.getElementById("post-cover-empty"),
    postCoverUploadBtn: document.getElementById("post-cover-upload-btn"),
    postCoverClearBtn: document.getElementById("post-cover-clear-btn"),
    postCoverFile: document.getElementById("post-cover-file"),
    postCoverStatus: document.getElementById("post-cover-status"),
    postBodyEditor: document.getElementById("post-body-editor"),
    postBodySource: document.getElementById("post-body-source"),
    // Profile
    profileForm: document.getElementById("profile-form"),
    profileSaveBtn: document.getElementById("profile-save-btn"),
    profileAvatarPreview: document.getElementById("profile-avatar-preview"),
    profileAvatarEmpty: document.getElementById("profile-avatar-empty"),
    profileAvatarUploadBtn: document.getElementById("profile-avatar-upload-btn"),
    profileAvatarFile: document.getElementById("profile-avatar-file"),
    profileAvatarStatus: document.getElementById("profile-avatar-status"),
    profileName: document.getElementById("profile-name"),
    profileRole: document.getElementById("profile-role"),
    profileHeadline: document.getElementById("profile-headline"),
    profileLede: document.getElementById("profile-lede"),
    profileEmail: document.getElementById("profile-email"),
    profileGithub: document.getElementById("profile-github"),
    profileAddSocialBtn: document.getElementById("profile-add-social-btn"),
    profileSocialList: document.getElementById("profile-social-list"),
    profileAboutTitle: document.getElementById("profile-about-title"),
    profileAboutStack: document.getElementById("profile-about-stack"),
    profileBio: document.getElementById("profile-bio"),
    profileAboutIdentity: document.getElementById("profile-about-identity"),
    profileAboutFocus: document.getElementById("profile-about-focus"),
    profileAboutNow: document.getElementById("profile-about-now"),
    profileCoverPreview: document.getElementById("profile-cover-preview"),
    profileCoverEmpty: document.getElementById("profile-cover-empty"),
    profileCoverUploadBtn: document.getElementById("profile-cover-upload-btn"),
    profileCoverClearBtn: document.getElementById("profile-cover-clear-btn"),
    profileCoverFile: document.getElementById("profile-cover-file"),
    profileCoverStatus: document.getElementById("profile-cover-status"),
    aboutBodyEditor: document.getElementById("about-body-editor"),
    aboutBodySource: document.getElementById("about-body-source"),
    // Modal & toast
    deleteModal: document.getElementById("admin-delete-modal"),
    deleteTitle: document.getElementById("admin-delete-title"),
    deleteDesc: document.getElementById("admin-delete-desc"),
    deleteCancel: document.getElementById("admin-delete-cancel"),
    deleteConfirm: document.getElementById("admin-delete-confirm"),
    toast: document.getElementById("admin-toast")
  };

  let toastTimer = null;
  function showToast(text) {
    el.toast.textContent = text;
    el.toast.classList.add("is-visible");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.toast.classList.remove("is-visible");
    }, 2400);
  }

  function setSyncState(text, mode) {
    el.syncPill.textContent = text;
    el.syncPill.classList.toggle("is-busy", mode === "busy");
    el.syncPill.classList.toggle("is-error", mode === "error");
  }

  function updateSaveButtonsLock() {
    const locked = state.activeUploads > 0 || state.saving;
    el.workSaveBtn.disabled = locked;
    if (el.postSaveBtn) el.postSaveBtn.disabled = locked;
    el.profileSaveBtn.disabled = locked;
    if (state.activeUploads > 0) {
      setSyncState(`正在上传图片 (${state.activeUploads})…`, "busy");
    }
  }

  // =========================================================================
  // 3. API Client Helpers (Session Cookie + CSRF Header)
  // =========================================================================
  async function apiJson(url, { method = "GET", body } = {}) {
    const headers = { Accept: "application/json" };
    if (method !== "GET" && method !== "HEAD") {
      headers["Content-Type"] = "application/json";
      if (state.csrfToken) {
        headers["X-CSRF-Token"] = state.csrfToken;
      }
    }
    const res = await fetch(url, {
      method,
      headers,
      credentials: "same-origin",
      body: body !== undefined ? JSON.stringify(body) : undefined
    });

    let payload = null;
    try {
      payload = await res.json();
    } catch {}

    if (res.status === 401 && url !== "/api/auth/login" && url !== "/api/auth/me") {
      showLoginScreen("会话已过期，请重新输入管理密码");
    }
    return { status: res.status, ok: res.ok, data: payload };
  }

  async function uploadImageFile(file, statusEl) {
    if (!file) return null;
    if (file.size > 5 * 1024 * 1024) {
      showToast("图片不能超过 5 MB");
      if (statusEl) statusEl.textContent = "上传失败：文件超过 5 MB 上限";
      return null;
    }

    state.activeUploads += 1;
    updateSaveButtonsLock();
    if (statusEl) statusEl.textContent = `正在上传并转换为 WebP (${(file.size / 1024).toFixed(0)} KB)…`;

    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/admin/uploads", {
        method: "POST",
        headers: state.csrfToken ? { "X-CSRF-Token": state.csrfToken } : {},
        credentials: "same-origin",
        body: fd
      });

      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = payload.message || "图片上传失败";
        if (statusEl) statusEl.textContent = msg;
        setSyncState("上传失败", "error");
        showToast(msg);
        return null;
      }

      if (statusEl) {
        statusEl.textContent = `已上传 WebP (${payload.width}×${payload.height}, ${(payload.bytes / 1024).toFixed(1)} KB)`;
      }
      setSyncState("图片已就绪", "ok");
      return payload;
    } catch {
      if (statusEl) statusEl.textContent = "网络异常，上传未完成";
      setSyncState("网络错误", "error");
      showToast("图片上传网络异常");
      return null;
    } finally {
      state.activeUploads = Math.max(0, state.activeUploads - 1);
      updateSaveButtonsLock();
    }
  }

  // =========================================================================
  // 4. Auth Lifecycle & Tabs
  // =========================================================================
  function showLoginScreen(errorMsg) {
    state.authenticated = false;
    state.csrfToken = "";
    el.boot.hidden = true;
    el.app.hidden = true;
    el.loginScreen.hidden = false;
    el.passwordInput.value = "";
    if (errorMsg) {
      el.loginError.textContent = errorMsg;
      el.loginError.hidden = false;
    } else {
      el.loginError.hidden = true;
    }
    setTimeout(() => el.passwordInput.focus(), 30);
  }

  async function enterStudio(csrfToken) {
    state.authenticated = true;
    state.csrfToken = csrfToken || "";
    el.boot.hidden = true;
    el.loginScreen.hidden = true;
    el.app.hidden = false;
    await loadAllContent(true);
  }

  el.loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const password = el.passwordInput.value;
    if (!password) return;

    el.loginSubmit.disabled = true;
    el.loginError.hidden = true;

    try {
      const res = await apiJson("/api/auth/login", {
        method: "POST",
        body: { password }
      });

      if (!res.ok || !res.data || !res.data.authenticated) {
        el.loginError.textContent =
          (res.data && res.data.message) || "密码验证未通过";
        el.loginError.hidden = false;
        return;
      }

      await enterStudio(res.data.csrfToken);
      showToast("欢迎回来");
    } catch {
      el.loginError.textContent = "无法连接到本地或服务器接口";
      el.loginError.hidden = false;
    } finally {
      el.loginSubmit.disabled = false;
    }
  });

  el.logoutBtn.addEventListener("click", async () => {
    await apiJson("/api/auth/logout", { method: "POST", body: {} }).catch(() => {});
    showLoginScreen("");
    showToast("已安全退出");
  });

  el.exportBtn.addEventListener("click", async () => {
    setSyncState("正在导出…", "busy");
    const res = await apiJson("/api/admin/export");
    if (!res.ok || !res.data) {
      setSyncState("导出失败", "error");
      showToast("导出失败");
      return;
    }
    const blob = new Blob([JSON.stringify(res.data, null, 2)], {
      type: "application/json;charset=utf-8"
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `frostedleaves-backup-v${res.data.version || 1}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setSyncState(`已同步 v${state.version}`, "ok");
    showToast("JSON 备份已下载");
  });

  function switchTab(tabName) {
    const tabs = [
      { key: "works", btn: el.tabWorks, panel: el.panelWorks },
      { key: "posts", btn: el.tabPosts, panel: el.panelPosts },
      { key: "profile", btn: el.tabProfile, panel: el.panelProfile }
    ];
    tabs.forEach((t) => {
      if (!t.btn || !t.panel) return;
      const active = t.key === tabName;
      t.btn.classList.toggle("is-active", active);
      t.btn.setAttribute("aria-selected", String(active));
      t.panel.hidden = !active;
    });
  }

  el.tabWorks.addEventListener("click", () => switchTab("works"));
  if (el.tabPosts) el.tabPosts.addEventListener("click", () => switchTab("posts"));
  el.tabProfile.addEventListener("click", () => switchTab("profile"));

  // =========================================================================
  // 5. Repeatable Row Builders (Metrics, External Links, Social Links)
  // =========================================================================
  function createRemoveRowBtn(onRemove) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "admin-icon-btn";
    btn.title = "删除此行";
    btn.setAttribute("aria-label", "删除此行");
    btn.textContent = "✕";
    btn.addEventListener("click", onRemove);
    return btn;
  }

  function addMetricRow(item = {}) {
    const row = document.createElement("div");
    row.className = "admin-repeat-row is-metric";

    const valInput = document.createElement("input");
    valInput.type = "text";
    valInput.className = "admin-input";
    valInput.placeholder = "数值 (如 10 ms)";
    valInput.maxLength = 40;
    valInput.value = item.value || "";
    valInput.dataset.field = "value";

    const labelInput = document.createElement("input");
    labelInput.type = "text";
    labelInput.className = "admin-input";
    labelInput.placeholder = "指标名 (如 控制周期)";
    labelInput.maxLength = 60;
    labelInput.value = item.label || "";
    labelInput.dataset.field = "label";

    const noteInput = document.createElement("input");
    noteInput.type = "text";
    noteInput.className = "admin-input";
    noteInput.placeholder = "补充说明（可选）";
    noteInput.maxLength = 120;
    noteInput.value = item.note || "";
    noteInput.dataset.field = "note";

    row.appendChild(valInput);
    row.appendChild(labelInput);
    row.appendChild(noteInput);
    row.appendChild(createRemoveRowBtn(() => row.remove()));
    el.workMetricsList.appendChild(row);
  }

  function addWorkLinkRow(item = {}) {
    const row = document.createElement("div");
    row.className = "admin-repeat-row is-two-col";

    const labelInput = document.createElement("input");
    labelInput.type = "text";
    labelInput.className = "admin-input";
    labelInput.placeholder = "按钮文字 (如 演示视频)";
    labelInput.maxLength = 60;
    labelInput.value = item.label || "";
    labelInput.dataset.field = "label";

    const urlInput = document.createElement("input");
    urlInput.type = "url";
    urlInput.className = "admin-input is-mono";
    urlInput.placeholder = "https://...";
    urlInput.maxLength = 260;
    urlInput.value = item.url || "";
    urlInput.dataset.field = "url";

    row.appendChild(labelInput);
    row.appendChild(urlInput);
    row.appendChild(createRemoveRowBtn(() => row.remove()));
    el.workLinksList.appendChild(row);
  }

  function addSocialLinkRow(item = {}) {
    const row = document.createElement("div");
    row.className = "admin-repeat-row";

    const labelInput = document.createElement("input");
    labelInput.type = "text";
    labelInput.className = "admin-input";
    labelInput.placeholder = "名称 (如 GitHub)";
    labelInput.maxLength = 60;
    labelInput.value = item.label || "";
    labelInput.dataset.field = "label";

    const urlInput = document.createElement("input");
    urlInput.type = "text";
    urlInput.className = "admin-input is-mono";
    urlInput.placeholder = "https://... 或 mailto:...";
    urlInput.maxLength = 260;
    urlInput.value = item.url || "";
    urlInput.dataset.field = "url";

    const iconInput = document.createElement("input");
    iconInput.type = "text";
    iconInput.className = "admin-input is-mono";
    iconInput.placeholder = "图标 (可选)";
    iconInput.maxLength = 32;
    iconInput.value = item.icon || "";
    iconInput.dataset.field = "icon";

    row.appendChild(labelInput);
    row.appendChild(urlInput);
    row.appendChild(iconInput);
    row.appendChild(createRemoveRowBtn(() => row.remove()));
    el.profileSocialList.appendChild(row);
  }

  el.workAddMetricBtn.addEventListener("click", () => addMetricRow());
  el.workAddLinkBtn.addEventListener("click", () => addWorkLinkRow());
  el.profileAddSocialBtn.addEventListener("click", () => addSocialLinkRow());

  function collectRows(container) {
    return Array.from(container.querySelectorAll(".admin-repeat-row")).map((row) => {
      const obj = {};
      row.querySelectorAll("input[data-field]").forEach((inp) => {
        obj[inp.dataset.field] = inp.value.trim();
      });
      return obj;
    });
  }

  // =========================================================================
  // 6. Media Preview Helpers
  // =========================================================================
  function setMediaPreview(imgEl, emptyEl, url) {
    if (url) {
      imgEl.src = url;
      imgEl.hidden = false;
      emptyEl.hidden = true;
    } else {
      imgEl.removeAttribute("src");
      imgEl.hidden = true;
      emptyEl.hidden = false;
    }
  }

  el.workCoverUploadBtn.addEventListener("click", () => el.workCoverFile.click());
  el.workCoverFile.addEventListener("change", async () => {
    const file = el.workCoverFile.files && el.workCoverFile.files[0];
    el.workCoverFile.value = "";
    const uploaded = await uploadImageFile(file, el.workCoverStatus);
    if (uploaded && uploaded.url) {
      state.workCoverUrl = uploaded.url;
      setMediaPreview(el.workCoverPreview, el.workCoverEmpty, uploaded.url);
    }
  });
  el.workCoverClearBtn.addEventListener("click", () => {
    state.workCoverUrl = "";
    setMediaPreview(el.workCoverPreview, el.workCoverEmpty, "");
    el.workCoverStatus.textContent = "封面已移除（保存后生效）";
  });

  el.postCoverUploadBtn.addEventListener("click", () => el.postCoverFile.click());
  el.postCoverFile.addEventListener("change", async () => {
    const file = el.postCoverFile.files && el.postCoverFile.files[0];
    el.postCoverFile.value = "";
    const uploaded = await uploadImageFile(file, el.postCoverStatus);
    if (uploaded && uploaded.url) {
      state.postCoverUrl = uploaded.url;
      setMediaPreview(el.postCoverPreview, el.postCoverEmpty, uploaded.url);
    }
  });
  el.postCoverClearBtn.addEventListener("click", () => {
    state.postCoverUrl = "";
    setMediaPreview(el.postCoverPreview, el.postCoverEmpty, "");
    el.postCoverStatus.textContent = "封面已移除（保存后生效）";
  });

  el.profileAvatarUploadBtn.addEventListener("click", () => el.profileAvatarFile.click());
  el.profileAvatarFile.addEventListener("change", async () => {
    const file = el.profileAvatarFile.files && el.profileAvatarFile.files[0];
    el.profileAvatarFile.value = "";
    const uploaded = await uploadImageFile(file, el.profileAvatarStatus);
    if (uploaded && uploaded.url) {
      state.profileAvatarUrl = uploaded.url;
      setMediaPreview(el.profileAvatarPreview, el.profileAvatarEmpty, uploaded.url);
    }
  });

  el.profileCoverUploadBtn.addEventListener("click", () => el.profileCoverFile.click());
  el.profileCoverFile.addEventListener("change", async () => {
    const file = el.profileCoverFile.files && el.profileCoverFile.files[0];
    el.profileCoverFile.value = "";
    const uploaded = await uploadImageFile(file, el.profileCoverStatus);
    if (uploaded && uploaded.url) {
      state.profileCoverUrl = uploaded.url;
      setMediaPreview(el.profileCoverPreview, el.profileCoverEmpty, uploaded.url);
    }
  });
  el.profileCoverClearBtn.addEventListener("click", () => {
    state.profileCoverUrl = "";
    setMediaPreview(el.profileCoverPreview, el.profileCoverEmpty, "");
    el.profileCoverStatus.textContent = "横幅已移除（保存后生效）";
  });

  // =========================================================================
  // 7. Simplified Button-based Rich-Text Editor
  // =========================================================================
  function setupRichEditor(wrapper) {
    const editor = wrapper.querySelector(".admin-richtext");
    const source = wrapper.querySelector(".admin-html-source");
    const fileInput = wrapper.querySelector("[data-editor-file]");
    const linkBar = wrapper.querySelector("[data-link-bar]");
    const linkInput = wrapper.querySelector("[data-link-input]");
    const linkApply = wrapper.querySelector("[data-link-apply]");
    const linkUnlink = wrapper.querySelector("[data-link-unlink]");
    const linkClose = wrapper.querySelector("[data-link-close]");
    const sourceBtn = wrapper.querySelector('[data-cmd="source"]');

    let savedRange = null;
    let sourceMode = false;

    function saveSelection() {
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0 && editor.contains(sel.anchorNode)) {
        savedRange = sel.getRangeAt(0).cloneRange();
      }
    }

    function restoreSelection() {
      editor.focus();
      if (!savedRange) return;
      const sel = window.getSelection();
      if (sel) {
        sel.removeAllRanges();
        sel.addRange(savedRange);
      }
    }

    editor.addEventListener("keyup", saveSelection);
    editor.addEventListener("mouseup", saveSelection);

    function insertNodeAtCaret(node) {
      restoreSelection();
      const sel = window.getSelection();
      if (!sel || !sel.rangeCount || !editor.contains(sel.anchorNode)) {
        editor.appendChild(node);
        return;
      }
      const range = sel.getRangeAt(0);
      range.deleteContents();
      range.insertNode(node);
      range.setStartAfter(node);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
      saveSelection();
    }

    function wrapInlineTag(tagName) {
      restoreSelection();
      const sel = window.getSelection();
      if (!sel || !sel.rangeCount) return;
      const range = sel.getRangeAt(0);
      const selectedText = range.toString() || "代码";
      const node = document.createElement(tagName);
      node.textContent = selectedText;
      range.deleteContents();
      range.insertNode(node);
      saveSelection();
    }

    function setSourceMode(next) {
      sourceMode = next;
      if (sourceBtn) sourceBtn.classList.toggle("is-active", sourceMode);
      if (sourceMode) {
        source.value = editor.innerHTML.trim();
        editor.hidden = true;
        source.hidden = false;
      } else {
        editor.innerHTML = source.value;
        source.hidden = true;
        editor.hidden = false;
      }
    }

    // Paste plain text or clean HTML without inline styles
    editor.addEventListener("paste", (ev) => {
      const cd = ev.clipboardData;
      if (!cd) return;
      if (cd.files && cd.files.length > 0) {
        const imgFile = Array.from(cd.files).find((f) => f.type.startsWith("image/"));
        if (imgFile) {
          ev.preventDefault();
          handleEditorImageUpload(imgFile);
          return;
        }
      }
      ev.preventDefault();
      const text = cd.getData("text/plain") || "";
      document.execCommand("insertText", false, text);
    });

    async function handleEditorImageUpload(file) {
      const media = await uploadImageFile(file, null);
      if (!media || !media.url) return;

      const fig = document.createElement("figure");
      const img = document.createElement("img");
      img.src = media.url;
      img.alt = "";
      if (media.width) img.width = media.width;
      if (media.height) img.height = media.height;
      const cap = document.createElement("figcaption");
      cap.textContent = "图片说明（可编辑或清空）";
      fig.appendChild(img);
      fig.appendChild(cap);

      const trailingP = document.createElement("p");
      trailingP.appendChild(document.createElement("br"));

      if (sourceMode) {
        source.value += `\n${fig.outerHTML}\n`;
      } else {
        insertNodeAtCaret(fig);
        fig.after(trailingP);
      }
      showToast("图片已插入正文");
    }

    fileInput.addEventListener("change", () => {
      const f = fileInput.files && fileInput.files[0];
      fileInput.value = "";
      if (f) handleEditorImageUpload(f);
    });

    wrapper.querySelector(".admin-editor-toolbar").addEventListener("click", (ev) => {
      const btn = ev.target.closest("button[data-cmd]");
      if (!btn) return;
      const cmd = btn.dataset.cmd;

      if (cmd === "source") {
        setSourceMode(!sourceMode);
        return;
      }
      if (sourceMode) {
        setSourceMode(false);
      }

      restoreSelection();
      switch (cmd) {
        case "h2":
          document.execCommand("formatBlock", false, "H2");
          break;
        case "h3":
          document.execCommand("formatBlock", false, "H3");
          break;
        case "p":
          document.execCommand("formatBlock", false, "P");
          break;
        case "bold":
          document.execCommand("bold", false);
          break;
        case "italic":
          document.execCommand("italic", false);
          break;
        case "strike":
          document.execCommand("strikeThrough", false);
          break;
        case "inline-code":
          wrapInlineTag("code");
          break;
        case "ul":
          document.execCommand("insertUnorderedList", false);
          break;
        case "ol":
          document.execCommand("insertOrderedList", false);
          break;
        case "quote":
          document.execCommand("formatBlock", false, "BLOCKQUOTE");
          break;
        case "codeblock": {
          const pre = document.createElement("pre");
          const code = document.createElement("code");
          const sel = window.getSelection();
          code.textContent = (sel && sel.toString()) || "// 在此输入代码\n";
          pre.appendChild(code);
          insertNodeAtCaret(pre);
          const p = document.createElement("p");
          p.appendChild(document.createElement("br"));
          pre.after(p);
          break;
        }
        case "table": {
          const table = document.createElement("table");
          const tbody = document.createElement("tbody");
          for (let r = 0; r < 3; r++) {
            const tr = document.createElement("tr");
            const cellTag = r === 0 ? "th" : "td";
            const c1 = document.createElement(cellTag);
            const c2 = document.createElement(cellTag);
            c1.textContent = r === 0 ? "参数 / 模块" : "项目";
            c2.textContent = r === 0 ? "说明" : "内容";
            tr.appendChild(c1);
            tr.appendChild(c2);
            tbody.appendChild(tr);
          }
          table.appendChild(tbody);
          insertNodeAtCaret(table);
          break;
        }
        case "hr":
          document.execCommand("insertHorizontalRule", false);
          break;
        case "link":
          saveSelection();
          linkBar.hidden = false;
          linkInput.value = "https://";
          linkInput.focus();
          linkInput.select();
          break;
        case "image":
          saveSelection();
          fileInput.click();
          break;
        default:
          break;
      }
    });

    linkApply.addEventListener("click", () => {
      const url = linkInput.value.trim();
      linkBar.hidden = true;
      if (!url) return;
      restoreSelection();
      document.execCommand("createLink", false, url);
    });

    linkUnlink.addEventListener("click", () => {
      linkBar.hidden = true;
      restoreSelection();
      document.execCommand("unlink", false);
    });

    linkClose.addEventListener("click", () => {
      linkBar.hidden = true;
    });

    return {
      getHtml() {
        return sourceMode ? source.value.trim() : editor.innerHTML.trim();
      },
      setHtml(html) {
        if (sourceMode) setSourceMode(false);
        editor.innerHTML = html || "";
        source.value = html || "";
      }
    };
  }

  const workRichEditor = setupRichEditor(document.querySelector('[data-editor="work"]'));
  const postRichEditor = setupRichEditor(document.querySelector('[data-editor="post"]'));
  const aboutRichEditor = setupRichEditor(document.querySelector('[data-editor="about"]'));

  // =========================================================================
  // 8. Populate Forms & Handle Save / Delete / 409 Conflict
  // =========================================================================
  function showConflictBanner(message) {
    el.conflictMsg.textContent =
      message || "检测到其他窗口刚刚保存了新版本，请重新加载后再修改。";
    el.conflictBanner.hidden = false;
    setSyncState("版本冲突 (409)", "error");
  }

  el.conflictDismiss.addEventListener("click", () => {
    el.conflictBanner.hidden = true;
  });

  el.conflictReload.addEventListener("click", async () => {
    el.conflictBanner.hidden = true;
    await loadAllContent(true);
    showToast("已重新加载服务器最新内容");
  });

  async function loadAllContent(preserveSelection) {
    setSyncState("加载中…", "busy");
    const res = await fetch("/api/content", {
      headers: { Accept: "application/json" },
      cache: "no-store"
    });
    if (!res.ok) {
      setSyncState("读取失败", "error");
      return;
    }

    const data = await res.json();
    state.version = Number(data.version || 1);
    state.profile = data.profile || null;
    state.works = Array.isArray(data.works) ? data.works : [];
    state.posts = Array.isArray(data.posts) ? data.posts : [];

    populateProfileForm(state.profile);
    renderWorksSidebar();
    renderPostsSidebar();

    if (
      preserveSelection &&
      state.selectedWorkId &&
      state.works.some((w) => w.id === state.selectedWorkId)
    ) {
      selectWork(state.selectedWorkId);
    } else if (state.works.length > 0) {
      selectWork(state.works[0].id);
    } else {
      startNewWork();
    }

    if (
      preserveSelection &&
      state.selectedPostId &&
      state.posts.some((p) => p.id === state.selectedPostId)
    ) {
      selectPost(state.selectedPostId);
    } else if (state.posts.length > 0) {
      selectPost(state.posts[0].id);
    } else {
      startNewPost();
    }

    setSyncState(`已同步 v${state.version}`, "ok");
  }

  function renderWorksSidebar() {
    el.workList.replaceChildren();
    state.works.forEach((w) => {
      const li = document.createElement("li");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className =
        w.id === state.selectedWorkId
          ? "admin-work-item-btn is-active"
          : "admin-work-item-btn";

      const title = document.createElement("span");
      title.className = "admin-work-item-title";
      title.textContent = w.title;

      btn.appendChild(title);
      btn.addEventListener("click", () => selectWork(w.id));
      li.appendChild(btn);
      el.workList.appendChild(li);
    });
  }

  function selectWork(workId) {
    const work = state.works.find((w) => w.id === workId);
    if (!work) return;

    state.selectedWorkId = work.id;
    renderWorksSidebar();

    el.workHeading.textContent = `编辑作品：${work.title}`;
    el.workMeta.textContent = `上次更新：${work.updatedAt ? new Date(work.updatedAt).toLocaleString("zh-CN") : "刚刚"}`;
    el.workPreviewLink.href = `index.html#work/${encodeURIComponent(work.slug)}`;
    el.workPreviewLink.hidden = false;
    el.workDeleteBtn.hidden = false;

    el.workTitle.value = work.title || "";
    el.workYear.value = work.year || "";
    el.workCategory.value = work.category || "";
    el.workLede.value = work.lede || "";

    state.workCoverUrl = work.coverUrl || "";
    setMediaPreview(el.workCoverPreview, el.workCoverEmpty, state.workCoverUrl);
    el.workCoverStatus.textContent = state.workCoverUrl
      ? `当前封面：${state.workCoverUrl}`
      : "尚未设置封面图片";

    const props = work.props || {};
    el.workPropTime.value = props.time || "";
    el.workPropRole.value = props.role || "";
    el.workPropPlatform.value = props.platform || "";
    el.workPropStatus.value = props.status || "";
    el.workPropStack.value = Array.isArray(props.stack) ? props.stack.join(", ") : "";
    el.workPropRepo.value = props.repo || "";

    el.workMetricsList.replaceChildren();
    (Array.isArray(work.metrics) ? work.metrics : []).forEach((m) => addMetricRow(m));

    el.workLinksList.replaceChildren();
    (Array.isArray(work.links) ? work.links : []).forEach((l) => addWorkLinkRow(l));

    workRichEditor.setHtml(work.bodyHtml || "");
  }

  function startNewWork() {
    state.selectedWorkId = null;
    renderWorksSidebar();

    el.workHeading.textContent = "新建作品";
    el.workMeta.textContent = "填写作品内容后点击“保存并发布”";
    el.workPreviewLink.hidden = true;
    el.workDeleteBtn.hidden = true;

    el.workTitle.value = "";
    el.workYear.value = String(new Date().getFullYear());
    el.workCategory.value = "";
    el.workLede.value = "";

    state.workCoverUrl = "";
    setMediaPreview(el.workCoverPreview, el.workCoverEmpty, "");
    el.workCoverStatus.textContent = "建议比例 3:2 或 4:3，上传完成后再点保存。";

    el.workPropTime.value = "";
    el.workPropRole.value = "";
    el.workPropPlatform.value = "";
    el.workPropStatus.value = "";
    el.workPropStack.value = "";
    el.workPropRepo.value = "";

    el.workMetricsList.replaceChildren();
    el.workLinksList.replaceChildren();
    workRichEditor.setHtml("");
    el.workTitle.focus();
  }

  el.workNewBtn.addEventListener("click", startNewWork);

  function generateUniqueSlug(title, itemsList, defaultPrefix) {
    const base = String(title || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48);
    const taken = new Set((itemsList || []).map((w) => w.slug));
    if (base && !taken.has(base)) return base;
    const prefix = base || defaultPrefix || "item";
    let candidate = `${prefix}-${Date.now().toString(36).slice(-5)}`;
    let n = 2;
    while (taken.has(candidate)) {
      candidate = `${prefix}-${n++}`;
    }
    return candidate;
  }

  el.workForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (state.activeUploads > 0 || state.saving) return;

    const existing = state.selectedWorkId
      ? state.works.find((w) => w.id === state.selectedWorkId)
      : null;

    const title = el.workTitle.value.trim();
    const slug = existing
      ? existing.slug
      : generateUniqueSlug(title, state.works, "work");
    const sortOrder = existing
      ? Number(existing.sortOrder ?? 0)
      : state.works.reduce((max, w) => Math.max(max, Number(w.sortOrder ?? 0)), -1) + 1;

    const payload = {
      title,
      slug,
      sortOrder,
      year: el.workYear.value.trim(),
      category: el.workCategory.value.trim(),
      lede: el.workLede.value.trim(),
      coverUrl: state.workCoverUrl,
      props: {
        time: el.workPropTime.value.trim(),
        role: el.workPropRole.value.trim(),
        platform: el.workPropPlatform.value.trim(),
        status: el.workPropStatus.value.trim(),
        stack: el.workPropStack.value,
        repo: el.workPropRepo.value.trim()
      },
      metrics: collectRows(el.workMetricsList).filter((m) => m.value || m.label),
      links: collectRows(el.workLinksList).filter((l) => l.url),
      bodyHtml: workRichEditor.getHtml()
    };

    if (existing) {
      payload.baseUpdatedAt = existing.updatedAt;
    }

    state.saving = true;
    updateSaveButtonsLock();
    setSyncState("正在保存…", "busy");

    try {
      const res = existing
        ? await apiJson(`/api/admin/works/${encodeURIComponent(existing.id)}`, {
            method: "PUT",
            body: payload
          })
        : await apiJson("/api/admin/works", {
            method: "POST",
            body: payload
          });

      if (res.status === 409) {
        showConflictBanner(res.data && res.data.message);
        return;
      }

      if (!res.ok || !res.data) {
        const msg = (res.data && res.data.message) || "保存失败，请检查输入格式";
        setSyncState("保存失败", "error");
        showToast(msg);
        return;
      }

      state.version = Number(res.data.version || state.version + 1);
      const savedWork = res.data.work;
      const idx = state.works.findIndex((w) => w.id === savedWork.id);
      if (idx >= 0) {
        state.works[idx] = savedWork;
      } else {
        state.works.push(savedWork);
      }
      state.works.sort(
        (a, b) =>
          (a.sortOrder ?? 0) - (b.sortOrder ?? 0) ||
          String(a.createdAt || "").localeCompare(String(b.createdAt || ""))
      );

      selectWork(savedWork.id);
      el.conflictBanner.hidden = true;
      setSyncState(`已同步 v${state.version}`, "ok");
      showToast("已保存并实时同步到展示页");
    } finally {
      state.saving = false;
      updateSaveButtonsLock();
    }
  });

  // Delete work / post modal flow
  el.workDeleteBtn.addEventListener("click", () => {
    if (!state.selectedWorkId) return;
    state.pendingDeleteKind = "work";
    if (el.deleteTitle) el.deleteTitle.textContent = "确认删除作品？";
    if (el.deleteDesc) {
      el.deleteDesc.textContent =
        "删除后展示页将立即移除该作品（数据库 revisions 中会保留最近快照以便紧急恢复）。";
    }
    el.deleteModal.hidden = false;
  });

  el.postDeleteBtn.addEventListener("click", () => {
    if (!state.selectedPostId) return;
    state.pendingDeleteKind = "post";
    if (el.deleteTitle) el.deleteTitle.textContent = "确认删除帖子？";
    if (el.deleteDesc) {
      el.deleteDesc.textContent =
        "删除后展示页将立即移除该帖子（数据库 revisions 中会保留最近快照以便紧急恢复）。";
    }
    el.deleteModal.hidden = false;
  });

  el.deleteCancel.addEventListener("click", () => {
    state.pendingDeleteKind = null;
    el.deleteModal.hidden = true;
  });

  el.deleteConfirm.addEventListener("click", async () => {
    const kind = state.pendingDeleteKind;
    state.pendingDeleteKind = null;
    el.deleteModal.hidden = true;

    if (kind === "post") {
      const targetPost = state.posts.find((p) => p.id === state.selectedPostId);
      if (!targetPost) return;

      state.saving = true;
      updateSaveButtonsLock();
      setSyncState("正在删除…", "busy");
      try {
        const res = await apiJson(`/api/admin/posts/${encodeURIComponent(targetPost.id)}`, {
          method: "DELETE",
          body: { baseUpdatedAt: targetPost.updatedAt }
        });
        if (res.status === 409) {
          showConflictBanner(res.data && res.data.message);
          return;
        }
        if (!res.ok) {
          setSyncState("删除失败", "error");
          showToast((res.data && res.data.message) || "删除失败");
          return;
        }
        state.version = Number((res.data && res.data.version) || state.version + 1);
        state.posts = state.posts.filter((p) => p.id !== targetPost.id);
        if (state.posts.length > 0) {
          selectPost(state.posts[0].id);
        } else {
          startNewPost();
        }
        setSyncState(`已同步 v${state.version}`, "ok");
        showToast("帖子已删除并同步");
      } finally {
        state.saving = false;
        updateSaveButtonsLock();
      }
      return;
    }

    const target = state.works.find((w) => w.id === state.selectedWorkId);
    if (!target) return;

    state.saving = true;
    updateSaveButtonsLock();
    setSyncState("正在删除…", "busy");

    try {
      const res = await apiJson(`/api/admin/works/${encodeURIComponent(target.id)}`, {
        method: "DELETE",
        body: { baseUpdatedAt: target.updatedAt }
      });

      if (res.status === 409) {
        showConflictBanner(res.data && res.data.message);
        return;
      }
      if (!res.ok) {
        setSyncState("删除失败", "error");
        showToast((res.data && res.data.message) || "删除失败");
        return;
      }

      state.version = Number((res.data && res.data.version) || state.version + 1);
      state.works = state.works.filter((w) => w.id !== target.id);
      if (state.works.length > 0) {
        selectWork(state.works[0].id);
      } else {
        startNewWork();
      }
      setSyncState(`已同步 v${state.version}`, "ok");
      showToast("作品已删除并同步");
    } finally {
      state.saving = false;
      updateSaveButtonsLock();
    }
  });

  // =========================================================================
  // 8B. Posts Sidebar, Form CRUD & Notion .zip / .html One-Click Import
  // =========================================================================
  function todayFormatted() {
    const d = new Date();
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${yyyy}.${mm}.${dd}`;
  }

  function renderPostsSidebar() {
    if (!el.postList) return;
    el.postList.replaceChildren();
    state.posts.forEach((p) => {
      const li = document.createElement("li");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className =
        p.id === state.selectedPostId
          ? "admin-work-item-btn is-active"
          : "admin-work-item-btn";

      const title = document.createElement("span");
      title.className = "admin-work-item-title";
      title.textContent = p.title;

      btn.appendChild(title);
      if (p.publishedAt) {
        const sub = document.createElement("span");
        sub.className = "admin-work-item-sub";
        sub.textContent = p.publishedAt;
        btn.appendChild(sub);
      }
      btn.addEventListener("click", () => selectPost(p.id));
      li.appendChild(btn);
      el.postList.appendChild(li);
    });
  }

  function selectPost(postId) {
    const post = state.posts.find((p) => p.id === postId);
    if (!post) return;

    state.selectedPostId = post.id;
    renderPostsSidebar();

    el.postHeading.textContent = `编辑帖子：${post.title}`;
    el.postMeta.textContent = `上次更新：${post.updatedAt ? new Date(post.updatedAt).toLocaleString("zh-CN") : "刚刚"}`;
    el.postPreviewLink.href = `index.html#post/${encodeURIComponent(post.slug)}`;
    el.postPreviewLink.hidden = false;
    el.postDeleteBtn.hidden = false;

    el.postTitle.value = post.title || "";
    el.postDate.value = post.publishedAt || "";
    el.postSummary.value = post.summary || "";

    state.postCoverUrl = post.coverUrl || "";
    setMediaPreview(el.postCoverPreview, el.postCoverEmpty, state.postCoverUrl);
    el.postCoverStatus.textContent = state.postCoverUrl
      ? `当前封面：${state.postCoverUrl}`
      : "尚未设置封面图片";
    el.postNotionStatus.textContent =
      "拖入 Notion 压缩包可覆盖导入当前正文，或点左栏“+ 新建帖子”再导入新帖";

    postRichEditor.setHtml(post.bodyHtml || "");
  }

  function startNewPost() {
    state.selectedPostId = null;
    renderPostsSidebar();

    el.postHeading.textContent = "新建帖子";
    el.postMeta.textContent = "拖入 Notion 导出的 .zip / .html 一键导入，或直接在线撰写";
    el.postPreviewLink.hidden = true;
    el.postDeleteBtn.hidden = true;

    el.postTitle.value = "";
    el.postDate.value = todayFormatted();
    el.postSummary.value = "";

    state.postCoverUrl = "";
    setMediaPreview(el.postCoverPreview, el.postCoverEmpty, "");
    el.postCoverStatus.textContent = "建议比例 16:9；若从 Notion 导入有配图会自动提取首图。";
    el.postNotionStatus.textContent =
      "拖入 Notion 压缩包，自动解析标题、摘要并将所有配图上传转为服务器 WebP";

    postRichEditor.setHtml("");
    el.postTitle.focus();
  }

  el.postNewBtn.addEventListener("click", startNewPost);

  async function handleNotionPostFile(file) {
    if (!file || !window.AdminNotionImport) return;
    if (state.activeUploads > 0 || state.saving) return;

    el.postNotionStatus.textContent = "正在解析 Notion 文档…";
    try {
      const imported = await window.AdminNotionImport.importNotionArchive(file, {
        uploadFileFn: (imgFile) => uploadImageFile(imgFile, null),
        onProgress: (msg) => {
          el.postNotionStatus.textContent = msg;
        }
      });

      if (imported.title) el.postTitle.value = imported.title;
      if (imported.summary) el.postSummary.value = imported.summary;
      if (!el.postDate.value.trim()) el.postDate.value = todayFormatted();
      if (imported.coverUrl) {
        state.postCoverUrl = imported.coverUrl;
        setMediaPreview(el.postCoverPreview, el.postCoverEmpty, imported.coverUrl);
        el.postCoverStatus.textContent = `已从 Notion 提取封面：${imported.coverUrl}`;
      }
      postRichEditor.setHtml(imported.bodyHtml || "");

      const warn =
        imported.unresolvedImages > 0
          ? `（有 ${imported.unresolvedImages} 张本地图未找到，请确认上传的是完整 .zip）`
          : "";
      el.postNotionStatus.textContent = `导入完成${warn}！确认下方内容后点击右上角“保存并发布”。`;
      showToast("Notion 文档已解析导入，点“保存并发布”即可上线");
    } catch (err) {
      const msg = (err && err.message) || "Notion 文件解析失败";
      el.postNotionStatus.textContent = `导入失败：${msg}`;
      showToast(msg);
    }
  }

  el.postNotionPickBtn.addEventListener("click", () => {
    el.postNotionFile.value = "";
    el.postNotionFile.click();
  });

  el.postNotionFile.addEventListener("change", () => {
    const f = el.postNotionFile.files && el.postNotionFile.files[0];
    el.postNotionFile.value = "";
    if (f) handleNotionPostFile(f);
  });

  ["dragenter", "dragover"].forEach((evtName) => {
    el.postNotionDrop.addEventListener(evtName, (ev) => {
      ev.preventDefault();
      el.postNotionDrop.classList.add("is-dragover");
    });
  });

  ["dragleave", "drop"].forEach((evtName) => {
    el.postNotionDrop.addEventListener(evtName, (ev) => {
      ev.preventDefault();
      el.postNotionDrop.classList.remove("is-dragover");
    });
  });

  el.postNotionDrop.addEventListener("drop", (ev) => {
    const files = ev.dataTransfer && ev.dataTransfer.files;
    if (files && files[0]) handleNotionPostFile(files[0]);
  });

  el.postForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (state.activeUploads > 0 || state.saving) return;

    const existing = state.selectedPostId
      ? state.posts.find((p) => p.id === state.selectedPostId)
      : null;

    const title = el.postTitle.value.trim();
    const slug = existing
      ? existing.slug
      : generateUniqueSlug(title, state.posts, "post");
    const sortOrder = existing
      ? Number(existing.sortOrder ?? 0)
      : state.posts.reduce((min, p) => Math.min(min, Number(p.sortOrder ?? 0)), 1) - 1;

    const payload = {
      title,
      slug,
      sortOrder,
      publishedAt: el.postDate.value.trim() || todayFormatted(),
      summary: el.postSummary.value.trim(),
      coverUrl: state.postCoverUrl,
      bodyHtml: postRichEditor.getHtml()
    };

    if (existing) {
      payload.baseUpdatedAt = existing.updatedAt;
    }

    state.saving = true;
    updateSaveButtonsLock();
    setSyncState("正在保存…", "busy");

    try {
      const res = existing
        ? await apiJson(`/api/admin/posts/${encodeURIComponent(existing.id)}`, {
            method: "PUT",
            body: payload
          })
        : await apiJson("/api/admin/posts", {
            method: "POST",
            body: payload
          });

      if (res.status === 409) {
        showConflictBanner(res.data && res.data.message);
        return;
      }

      if (!res.ok || !res.data) {
        const msg = (res.data && res.data.message) || "帖子保存失败，请检查输入";
        setSyncState("保存失败", "error");
        showToast(msg);
        return;
      }

      state.version = Number(res.data.version || state.version + 1);
      const savedPost = res.data.post;
      const idx = state.posts.findIndex((p) => p.id === savedPost.id);
      if (idx >= 0) {
        state.posts[idx] = savedPost;
      } else {
        state.posts.unshift(savedPost);
      }
      state.posts.sort(
        (a, b) =>
          (a.sortOrder ?? 0) - (b.sortOrder ?? 0) ||
          String(b.createdAt || "").localeCompare(String(a.createdAt || ""))
      );

      selectPost(savedPost.id);
      el.conflictBanner.hidden = true;
      setSyncState(`已同步 v${state.version}`, "ok");
      showToast("帖子已保存并实时同步到展示页");
    } finally {
      state.saving = false;
      updateSaveButtonsLock();
    }
  });

  let lastFaviconKey = "";
  function syncFavicon(avatarUrl, version) {
    const key = `${avatarUrl || "default"}@${version || 0}`;
    if (key === lastFaviconKey) return;
    lastFaviconKey = key;
    const nextHref = `/api/favicon?v=${encodeURIComponent(key)}`;
    const oldLink =
      document.getElementById("site-favicon") ||
      document.querySelector('link[rel~="icon"]');
    const link = document.createElement("link");
    link.id = "site-favicon";
    link.rel = "icon";
    link.type = "image/png";
    link.href = nextHref;
    if (oldLink && oldLink.parentNode) {
      oldLink.parentNode.replaceChild(link, oldLink);
    } else if (document.head) {
      document.head.appendChild(link);
    }
  }

  // Profile form populate & save
  function populateProfileForm(p) {
    const prof = p || {};
    el.profileName.value = prof.name || "Yihan";
    el.profileRole.value = prof.role || "";
    el.profileHeadline.value = prof.headline || "";
    el.profileLede.value = prof.lede || "";
    el.profileEmail.value = prof.email || "";
    el.profileGithub.value = prof.github || "";

    state.profileAvatarUrl = prof.avatarUrl || "";
    syncFavicon(state.profileAvatarUrl, state.version);
    setMediaPreview(
      el.profileAvatarPreview,
      el.profileAvatarEmpty,
      state.profileAvatarUrl
    );

    state.profileCoverUrl = prof.aboutCoverUrl || "";
    setMediaPreview(
      el.profileCoverPreview,
      el.profileCoverEmpty,
      state.profileCoverUrl
    );

    el.profileSocialList.replaceChildren();
    (Array.isArray(prof.socialLinks) ? prof.socialLinks : []).forEach((s) =>
      addSocialLinkRow(s)
    );

    el.profileAboutTitle.value = prof.aboutTitle || "关于我";
    el.profileBio.value = prof.bio || "";

    const ap = prof.aboutProps || {};
    el.profileAboutIdentity.value = ap.identity || "";
    el.profileAboutFocus.value = ap.focus || "";
    el.profileAboutNow.value = ap.now || "";
    el.profileAboutStack.value = Array.isArray(ap.stack) ? ap.stack.join(", ") : "";

    aboutRichEditor.setHtml(prof.about || "");
  }

  el.profileForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (state.activeUploads > 0 || state.saving) return;

    const payload = {
      baseUpdatedAt: state.profile ? state.profile.updatedAt : null,
      name: el.profileName.value.trim(),
      role: el.profileRole.value.trim(),
      headline: el.profileHeadline.value.trim(),
      lede: el.profileLede.value.trim(),
      email: el.profileEmail.value.trim(),
      github: el.profileGithub.value.trim(),
      avatarUrl: state.profileAvatarUrl,
      aboutTitle: el.profileAboutTitle.value.trim() || "关于我",
      bio: el.profileBio.value.trim(),
      aboutCoverUrl: state.profileCoverUrl,
      aboutProps: {
        identity: el.profileAboutIdentity.value.trim(),
        focus: el.profileAboutFocus.value.trim(),
        now: el.profileAboutNow.value.trim(),
        email: el.profileEmail.value.trim(),
        stack: el.profileAboutStack.value,
        repo: el.profileGithub.value.trim()
      },
      socialLinks: collectRows(el.profileSocialList).filter((s) => s.url),
      about: aboutRichEditor.getHtml()
    };

    state.saving = true;
    updateSaveButtonsLock();
    setSyncState("正在保存…", "busy");

    try {
      const res = await apiJson("/api/admin/profile", {
        method: "PUT",
        body: payload
      });

      if (res.status === 409) {
        showConflictBanner(res.data && res.data.message);
        return;
      }

      if (!res.ok || !res.data) {
        const msg = (res.data && res.data.message) || "站点资料保存失败";
        setSyncState("保存失败", "error");
        showToast(msg);
        return;
      }

      state.version = Number(res.data.version || state.version + 1);
      state.profile = res.data.profile;
      populateProfileForm(state.profile);
      syncFavicon(state.profileAvatarUrl, state.version);
      el.conflictBanner.hidden = true;
      setSyncState(`已同步 v${state.version}`, "ok");
      showToast("站点资料已同步");
    } finally {
      state.saving = false;
      updateSaveButtonsLock();
    }
  });

  // =========================================================================
  // 9. Boot: check session via GET /api/auth/me
  // =========================================================================
  (async function boot() {
    try {
      const res = await apiJson("/api/auth/me");
      if (res.ok && res.data && res.data.authenticated) {
        await enterStudio(res.data.csrfToken);
      } else {
        showLoginScreen("");
      }
    } catch {
      showLoginScreen("无法连接后台服务，请确认 Node 服务已启动");
    }
  })();
})();
