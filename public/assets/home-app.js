(function () {
  "use strict";

  // =========================================================================
  // 1. Theme synchronization across all [data-theme-toggle] buttons
  // =========================================================================
  const root = document.documentElement;
  const themeButtons = Array.from(document.querySelectorAll("[data-theme-toggle]"));
  const darkMq = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)");
  const mobileMq = window.matchMedia && window.matchMedia("(max-width: 760px)");
  const reducedMotionMq =
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)");

  function getCurrentTheme() {
    if (root.dataset.theme === "dark" || root.dataset.theme === "light") {
      return root.dataset.theme;
    }
    return darkMq && darkMq.matches ? "dark" : "light";
  }

  function syncThemeLabels() {
    const label = getCurrentTheme() === "dark" ? "切换浅色模式" : "切换深色模式";
    themeButtons.forEach((btn) => {
      btn.setAttribute("aria-label", label);
      btn.setAttribute("title", label);
    });
  }

  // First button is already bound by assets/main.js (.theme-toggle); bind extra buttons
  const primaryToggle = document.querySelector(".theme-toggle");
  themeButtons.forEach((btn) => {
    if (btn === primaryToggle) {
      btn.addEventListener("click", () => setTimeout(syncThemeLabels, 0));
      return;
    }
    btn.addEventListener("click", () => {
      const next = getCurrentTheme() === "dark" ? "light" : "dark";
      root.dataset.theme = next;
      try {
        localStorage.setItem("theme", next);
      } catch {}
      syncThemeLabels();
    });
  });
  syncThemeLabels();

  // Nested cards use exact concentric CSS border-radius (R_outer = R_inner + padding)
  function applyPostCardSquircles() {}
  applyPostCardSquircles();

  // =========================================================================
  // 2. Client-side defense-in-depth HTML sanitizer & URL guards
  // =========================================================================
  const ALLOWED_TAGS = new Set([
    "H2",
    "H3",
    "H4",
    "P",
    "STRONG",
    "EM",
    "S",
    "CODE",
    "PRE",
    "BLOCKQUOTE",
    "UL",
    "OL",
    "LI",
    "FIGURE",
    "IFRAME",
    "IMG",
    "FIGCAPTION",
    "A",
    "TABLE",
    "THEAD",
    "TBODY",
    "TR",
    "TH",
    "TD",
    "HR",
    "BR"
  ]);

  const UPLOAD_RE = /^\/uploads\/[a-zA-Z0-9._-]+\.(?:webp|png|jpe?g|gif)$/;
  const STATIC_ASSET_RE = /^assets\/[a-zA-Z0-9./_-]+\.(?:webp|png|jpe?g|gif|svg)$/;
  const REL_PAGE_RE = /^(?:posts|projects)\/[a-zA-Z0-9._-]+\.html(?:#[a-zA-Z0-9_-]+)?$/;
  const LOCAL_EMBED_RE = /^(?:\/)?posts\/[a-zA-Z0-9._-]+\.html$/;

  function safeLinkUrl(raw, allowMailto) {
    const val = String(raw || "").trim();
    if (!val) return "";
    if (val.startsWith("#")) return val;
    if (REL_PAGE_RE.test(val)) return val;
    try {
      const parsed = new URL(val, window.location.origin);
      const proto = parsed.protocol.toLowerCase();
      if (proto === "http:" || proto === "https:") return parsed.href;
      if (allowMailto && proto === "mailto:") return val;
    } catch {}
    return "";
  }

  function safeImageUrl(raw) {
    const val = String(raw || "").trim();
    if (!val) return "";
    if (UPLOAD_RE.test(val) || STATIC_ASSET_RE.test(val)) return val;
    try {
      const parsed = new URL(val);
      if (parsed.protocol.toLowerCase() === "https:") return parsed.href;
    } catch {}
    return "";
  }

  function sanitizeHtmlToFragment(html) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(String(html || ""), "text/html");

    function cleanChildren(srcParent, dstParent) {
      for (const child of Array.from(srcParent.childNodes)) {
        if (child.nodeType === Node.TEXT_NODE) {
          dstParent.appendChild(document.createTextNode(child.textContent || ""));
          continue;
        }
        if (child.nodeType !== Node.ELEMENT_NODE) continue;

        let tag = child.tagName.toUpperCase();
        if (tag === "H1") tag = "H2";
        if (tag === "B") tag = "STRONG";
        if (tag === "I") tag = "EM";
        if (tag === "DEL") tag = "S";

        if (tag === "SCRIPT" || tag === "STYLE" || tag === "OBJECT") {
          continue;
        }

        if (!ALLOWED_TAGS.has(tag)) {
          cleanChildren(child, dstParent);
          continue;
        }

        if (tag === "IFRAME") {
          let rawSrc = String(child.getAttribute("src") || "").trim();
          if (rawSrc === "pid-animation.html") rawSrc = "posts/pid-animation.html";
          if (!LOCAL_EMBED_RE.test(rawSrc)) continue;
          const iframe = document.createElement("iframe");
          iframe.setAttribute("src", rawSrc.replace(/^\//, ""));
          iframe.setAttribute(
            "title",
            (child.getAttribute("title") || "交互演示").slice(0, 160)
          );
          iframe.setAttribute("loading", "lazy");
          dstParent.appendChild(iframe);
          continue;
        }

        if (tag === "IMG") {
          const src = safeImageUrl(child.getAttribute("src"));
          if (!src) continue;
          const img = document.createElement("img");
          img.setAttribute("src", src);
          img.setAttribute("alt", (child.getAttribute("alt") || "").slice(0, 240));
          img.setAttribute("loading", "lazy");
          img.setAttribute("decoding", "async");
          const w = parseInt(child.getAttribute("width") || "", 10);
          const h = parseInt(child.getAttribute("height") || "", 10);
          if (w > 0 && w <= 10000) img.setAttribute("width", String(w));
          if (h > 0 && h <= 10000) img.setAttribute("height", String(h));
          dstParent.appendChild(img);
          continue;
        }

        if (tag === "A") {
          const href = safeLinkUrl(child.getAttribute("href"), true);
          if (!href) {
            cleanChildren(child, dstParent);
            continue;
          }
          const a = document.createElement("a");
          a.setAttribute("href", href);
          if (/^https?:\/\//i.test(href)) {
            a.setAttribute("target", "_blank");
            a.setAttribute("rel", "noopener noreferrer");
          }
          cleanChildren(child, a);
          dstParent.appendChild(a);
          continue;
        }

        const el = document.createElement(tag.toLowerCase());
        if (tag === "FIGURE") {
          const cls = String(child.getAttribute("class") || "")
            .split(/\s+/)
            .filter((c) => c === "np-embed")
            .join(" ");
          if (cls) el.setAttribute("class", cls);
        }
        if (tag === "TH" || tag === "TD") {
          const scope = child.getAttribute("scope");
          if (tag === "TH" && (scope === "row" || scope === "col")) {
            el.setAttribute("scope", scope);
          }
          const cs = parseInt(child.getAttribute("colspan") || "", 10);
          const rs = parseInt(child.getAttribute("rowspan") || "", 10);
          if (cs > 1 && cs <= 20) el.setAttribute("colspan", String(cs));
          if (rs > 1 && rs <= 50) el.setAttribute("rowspan", String(rs));
        }

        if (tag !== "BR" && tag !== "HR") {
          cleanChildren(child, el);
        }
        dstParent.appendChild(el);
      }
    }

    const frag = document.createDocumentFragment();
    cleanChildren(doc.body, frag);
    return frag;
  }

  // =========================================================================
  // 3. SVG icon helpers (CSP-safe DOM construction)
  // =========================================================================
  const SVG_NS = "http://www.w3.org/2000/svg";

  function createSvg(viewBox, cls, buildFn) {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", viewBox);
    svg.setAttribute("aria-hidden", "true");
    if (cls) svg.setAttribute("class", cls);
    buildFn(svg);
    return svg;
  }

  function svgEl(tag, attrs) {
    const node = document.createElementNS(SVG_NS, tag);
    Object.keys(attrs).forEach((k) => node.setAttribute(k, attrs[k]));
    return node;
  }

  function buildSocialIcon(kind, url) {
    const lower = `${kind || ""} ${url || ""}`.toLowerCase();
    if (lower.includes("youtube") || lower.includes("youtu.be")) {
      return createSvg("0 0 24 24", "social-icon icon-youtube", (svg) => {
        svg.appendChild(
          svgEl("rect", { x: "2.2", y: "5", width: "19.6", height: "14", rx: "4.3", fill: "currentColor" })
        );
        svg.appendChild(svgEl("path", { d: "M10 8.9v6.2l5.4-3.1L10 8.9Z", fill: "#fff" }));
      });
    }
    if (lower.includes("github")) {
      return createSvg("0 0 16 16", "social-icon icon-github", (svg) => {
        svg.appendChild(
          svgEl("path", {
            fill: "currentColor",
            "fill-rule": "evenodd",
            d: "M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8Z"
          })
        );
      });
    }
    if (lower.includes("bilibili")) {
      return createSvg("0 0 24 24", "social-icon icon-bilibili", (svg) => {
        svg.appendChild(
          svgEl("path", {
            d: "M7.4 2.3 10 5.2M16.6 2.3 14 5.2",
            fill: "none",
            stroke: "currentColor",
            "stroke-width": "2.2",
            "stroke-linecap": "round"
          })
        );
        svg.appendChild(
          svgEl("rect", { x: "2.5", y: "5.2", width: "19", height: "14.4", rx: "4.8", fill: "currentColor" })
        );
        svg.appendChild(
          svgEl("path", {
            d: "M8.6 9.9c.9 0 1.6.7 1.6 1.6v1.1c0 .9-.7 1.6-1.6 1.6s-1.6-.7-1.6-1.6v-1.1c0-.9.7-1.6 1.6-1.6Zm6.8 0c.9 0 1.6.7 1.6 1.6v1.1c0 .9-.7 1.6-1.6 1.6s-1.6-.7-1.6-1.6v-1.1c0-.9.7-1.6 1.6-1.6Z",
            fill: "#fff"
          })
        );
      });
    }
    if (lower.includes("email") || lower.includes("mailto:")) {
      return createSvg("0 0 24 24", "social-icon icon-email", (svg) => {
        svg.appendChild(
          svgEl("rect", { x: "2.5", y: "5", width: "19", height: "14", rx: "3.2", fill: "currentColor" })
        );
        svg.appendChild(
          svgEl("path", {
            d: "M4.6 7.6 12 13.2l7.4-5.6",
            fill: "none",
            stroke: "#fff",
            "stroke-width": "1.8",
            "stroke-linecap": "round",
            "stroke-linejoin": "round"
          })
        );
      });
    }
    return createSvg("0 0 24 24", "social-icon icon-link", (svg) => {
      svg.setAttribute("fill", "none");
      svg.setAttribute("stroke", "currentColor");
      svg.setAttribute("stroke-width", "1.8");
      svg.setAttribute("stroke-linecap", "round");
      svg.setAttribute("stroke-linejoin", "round");
      svg.appendChild(svgEl("path", { d: "M7 17 17 7" }));
      svg.appendChild(svgEl("path", { d: "M8 7h9v9" }));
    });
  }

  function buildFallbackTileArt(index) {
    return createSvg("0 0 960 640", "", (svg) => {
      svg.setAttribute("fill", "none");
      svg.setAttribute("preserveAspectRatio", "xMidYMid slice");
      svg.appendChild(svgEl("rect", { width: "960", height: "640", fill: "#0a0a0c" }));
      svg.appendChild(
        svgEl("circle", {
          cx: "480",
          cy: "320",
          r: String(168 + (index % 3) * 20),
          stroke: "rgba(255,255,255,0.16)",
          "stroke-width": "1.4",
          "stroke-dasharray": "3 10"
        })
      );
      svg.appendChild(
        svgEl("path", {
          d: "M120 200H840",
          stroke: "rgba(77,148,255,0.42)",
          "stroke-width": "2",
          "stroke-linecap": "round"
        })
      );
      svg.appendChild(
        svgEl("rect", {
          x: "412",
          y: "226",
          width: "136",
          height: "196",
          rx: "34",
          stroke: "rgba(255,255,255,0.82)",
          "stroke-width": "3"
        })
      );
      svg.appendChild(svgEl("circle", { cx: "480", cy: "200", r: "4.5", fill: "#4d94ff" }));
    });
  }

  function buildPropIcon(kind) {
    return createSvg("0 0 24 24", "", (svg) => {
      svg.setAttribute("fill", "none");
      svg.setAttribute("stroke", "currentColor");
      svg.setAttribute("stroke-width", "1.6");
      svg.setAttribute("stroke-linecap", "round");
      svg.setAttribute("stroke-linejoin", "round");
      if (kind === "time") {
        svg.appendChild(svgEl("rect", { x: "3.5", y: "5", width: "17", height: "15", rx: "2" }));
        svg.appendChild(svgEl("path", { d: "M3.5 9.5h17M8 3v4M16 3v4" }));
      } else if (kind === "role") {
        svg.appendChild(svgEl("circle", { cx: "12", cy: "8", r: "3.5" }));
        svg.appendChild(svgEl("path", { d: "M5 19.5c1.6-3.2 4.1-4.8 7-4.8s5.4 1.6 7 4.8" }));
      } else if (kind === "platform") {
        svg.appendChild(svgEl("rect", { x: "6", y: "6", width: "12", height: "12", rx: "2" }));
        svg.appendChild(svgEl("path", { d: "M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3" }));
      } else if (kind === "status") {
        svg.appendChild(svgEl("circle", { cx: "12", cy: "12", r: "8.5" }));
        svg.appendChild(svgEl("path", { d: "m8.5 12.2 2.3 2.3 4.8-5" }));
      } else if (kind === "stack") {
        svg.appendChild(svgEl("path", { d: "m12 3 9 5-9 5-9-5 9-5Z" }));
        svg.appendChild(svgEl("path", { d: "m3 13 9 5 9-5M3 17.5l9 5 9-5" }));
      } else {
        svg.appendChild(svgEl("path", { d: "M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" }));
        svg.appendChild(svgEl("path", { d: "M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" }));
      }
    });
  }

  // =========================================================================
  // 4. DOM references & application state
  // =========================================================================
  const dom = {
    avatarLink: document.getElementById("home-avatar-link"),
    avatarInitial: document.getElementById("brand-avatar-initial"),
    avatarImg: document.getElementById("brand-avatar"),
    name: document.getElementById("home-name"),
    role: document.getElementById("home-role"),
    headline: document.getElementById("home-headline"),
    lede: document.getElementById("home-lede"),
    social: document.getElementById("home-social"),
    workList: document.getElementById("work-index-list"),
    carousel: document.getElementById("work-carousel"),
    postsList: document.getElementById("posts-list"),
    carouselControls: document.getElementById("work-carousel-controls"),
    prevBtn: document.getElementById("work-prev-btn"),
    nextBtn: document.getElementById("work-next-btn"),
    overlay: document.getElementById("reader-overlay"),
    progressBar: document.getElementById("reader-progress-bar"),
    backBtn: document.getElementById("reader-back-btn"),
    crumb: document.getElementById("reader-crumb"),
    copyBtn: document.getElementById("reader-copy-btn"),
    copyLabel: document.getElementById("reader-copy-label"),
    readerCover: document.getElementById("reader-cover"),
    readerCoverImg: document.getElementById("reader-cover-img"),
    readerAvatarBadge: document.getElementById("reader-avatar-badge"),
    readerAvatarImg: document.getElementById("reader-avatar-img"),
    readerKicker: document.getElementById("reader-kicker"),
    readerTitle: document.getElementById("reader-title"),
    readerLede: document.getElementById("reader-lede"),
    readerMetrics: document.getElementById("reader-metrics"),
    readerProps: document.getElementById("reader-props"),
    readerLinks: document.getElementById("reader-links"),
    readerBodyGrid: document.getElementById("reader-body-grid"),
    readerBody: document.getElementById("reader-body"),
    tocAside: document.getElementById("reader-toc-aside"),
    tocList: document.getElementById("reader-toc-list"),
    tocMobile: document.getElementById("reader-toc-mobile"),
    tocMobileList: document.getElementById("reader-toc-mobile-list"),
    readerNeighbors: document.getElementById("reader-neighbors"),
    lightbox: document.getElementById("reader-lightbox"),
    lightboxImg: document.getElementById("reader-lightbox-img"),
    toast: document.getElementById("home-toast")
  };

  const state = {
    version: 0,
    etag: "",
    profile: null,
    works: [],
    posts: [],
    loaded: false,
    activeSlide: 0,
    route: null, // null | { type: 'about' } | { type: 'work', slug } | { type: 'post', slug }
    savedScrollY: 0,
    lastFocused: null,
    tocHeadings: [],
    es: null,
    pollTimer: null,
    fetching: false
  };

  let toastTimer = null;
  function showToast(msg) {
    if (!dom.toast) return;
    dom.toast.textContent = msg;
    dom.toast.classList.add("is-visible");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      dom.toast.classList.remove("is-visible");
    }, 2200);
  }

  let lastFaviconKey = "";
  function syncFavicon(avatarUrl, version) {
    if (window.location.protocol === "file:") return;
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

  // =========================================================================
  // 5. Render sidebar profile & works carousel
  // =========================================================================
  function renderProfile(profile) {
    if (!profile) return;
    const name = profile.name || "Yihan";
    dom.name.textContent = name;
    document.title = state.route ? document.title : `${name} · 个人作品集`;

    dom.avatarInitial.textContent = name.charAt(0).toUpperCase() || "Y";
    const avatarUrl = safeImageUrl(profile.avatarUrl);
    if (avatarUrl) {
      dom.avatarImg.src = avatarUrl;
      dom.avatarLink.classList.add("has-image");
    } else {
      dom.avatarImg.removeAttribute("src");
      dom.avatarLink.classList.remove("has-image");
    }
    syncFavicon(avatarUrl, state.version);

    dom.role.textContent = profile.role || "";
    dom.role.hidden = !profile.role;

    if (profile.headline) {
      dom.headline.textContent = profile.headline;
      dom.headline.hidden = false;
    } else {
      dom.headline.textContent = "";
      dom.headline.hidden = true;
    }

    dom.lede.textContent = profile.lede || "";

    if (Array.isArray(profile.socialLinks) && profile.socialLinks.length) {
      dom.social.replaceChildren();
      profile.socialLinks.forEach((item) => {
        const href = safeLinkUrl(item.url, true);
        if (!href) return;
        const a = document.createElement("a");
        a.className = "home-social-link";
        a.href = href;
        if (/^https?:\/\//i.test(href)) {
          a.target = "_blank";
          a.rel = "noopener noreferrer";
        }
        a.appendChild(buildSocialIcon(item.icon || item.label, href));
        const span = document.createElement("span");
        span.textContent = item.label || href;
        a.appendChild(span);
        dom.social.appendChild(a);
      });
    }
  }

  function updateCarouselSquircle() {}

  function setActiveWorkSlide(index) {
    const count = state.works.length;
    if (!count) {
      state.activeSlide = 0;
      if (dom.carouselControls) dom.carouselControls.hidden = true;
      return;
    }
    const clamped = Math.max(0, Math.min(count - 1, index));
    state.activeSlide = clamped;

    const links = dom.workList.querySelectorAll("a[data-work-index]");
    links.forEach((a, idx) => {
      const active = idx === clamped;
      a.classList.toggle("is-active", active);
      if (active) {
        a.setAttribute("aria-current", "true");
      } else {
        a.removeAttribute("aria-current");
      }
    });

    if (dom.carousel) {
      const cards = dom.carousel.querySelectorAll(".work-bento-card");
      cards.forEach((card, idx) => {
        card.hidden = idx !== clamped;
      });
    }

    if (dom.carouselControls) {
      dom.carouselControls.hidden = count <= 1;
    }
    if (dom.prevBtn) dom.prevBtn.disabled = clamped <= 0;
    if (dom.nextBtn) dom.nextBtn.disabled = clamped >= count - 1;

    requestAnimationFrame(() => {
      if (window.YihanSquircle) window.YihanSquircle.refresh();
    });
  }

  function renderWorks(works) {
    dom.workList.replaceChildren();
    dom.carousel.replaceChildren();

    if (!works.length) {
      const empty = document.createElement("div");
      empty.className = "work-empty-card";
      empty.textContent = "暂无已发布作品";
      dom.carousel.appendChild(empty);
      if (dom.carouselControls) dom.carouselControls.hidden = true;
      return;
    }

    works.forEach((work, idx) => {
      // Index list entry
      const li = document.createElement("li");
      const idxLink = document.createElement("a");
      idxLink.href = `#work/${encodeURIComponent(work.slug)}`;
      idxLink.dataset.workIndex = String(idx);
      idxLink.dataset.slug = work.slug;
      const nameSpan = document.createElement("span");
      nameSpan.className = "work-index-name";
      nameSpan.textContent = work.title;
      idxLink.appendChild(nameSpan);
      li.appendChild(idxLink);
      dom.workList.appendChild(li);

      // Bento work card (matching sspai-style post card aesthetic)
      const tile = document.createElement("a");
      const coverSrc = safeImageUrl(work.coverUrl);
      tile.className = coverSrc
        ? "work-bento-card has-cover"
        : "work-bento-card";
      tile.href = `#work/${encodeURIComponent(work.slug)}`;
      tile.dataset.slug = work.slug;

      const media = document.createElement("div");
      media.className = "work-bento-media";

      const artWrap = document.createElement("div");
      artWrap.className = "project-tile-art";
      artWrap.setAttribute("aria-hidden", "true");
      artWrap.appendChild(buildFallbackTileArt(idx));
      media.appendChild(artWrap);

      if (coverSrc) {
        const img = document.createElement("img");
        img.className = "project-tile-img";
        img.src = coverSrc;
        img.alt = "";
        img.decoding = "async";
        if (idx > 0) img.loading = "lazy";
        media.appendChild(img);
      }

      const body = document.createElement("div");
      body.className = "work-bento-body";

      const headRow = document.createElement("div");
      headRow.className = "work-bento-head";

      const h3 = document.createElement("h3");
      h3.className = "work-bento-title";
      h3.textContent = work.title;
      headRow.appendChild(h3);

      const cta = document.createElement("span");
      cta.className = "work-bento-cta";
      cta.appendChild(document.createTextNode("查看项目"));
      const arrow = createSvg("0 0 24 24", "arrow chevron-icon", (svg) => {
        svg.setAttribute("fill", "none");
        svg.setAttribute("stroke", "currentColor");
        svg.setAttribute("stroke-width", "3.2");
        svg.setAttribute("stroke-linecap", "round");
        svg.setAttribute("stroke-linejoin", "round");
        svg.appendChild(svgEl("path", { d: "m9 4.5 7.5 7.5L9 19.5" }));
      });
      cta.appendChild(arrow);
      headRow.appendChild(cta);
      body.appendChild(headRow);

      if (work.lede) {
        const desc = document.createElement("p");
        desc.className = "work-bento-desc";
        desc.textContent = work.lede;
        body.appendChild(desc);
      }

      tile.appendChild(media);
      tile.appendChild(body);
      dom.carousel.appendChild(tile);
    });

    const targetSlide = Math.min(state.activeSlide, works.length - 1);
    setActiveWorkSlide(targetSlide);
    updateCarouselSquircle();
  }

  function renderPosts(posts) {
    if (!dom.postsList) return;
    dom.postsList.replaceChildren();

    if (!Array.isArray(posts) || !posts.length) {
      const empty = document.createElement("div");
      empty.className = "posts-empty";
      const t = document.createElement("p");
      t.className = "posts-empty-title";
      t.textContent = "暂无已发布帖子";
      empty.appendChild(t);
      dom.postsList.appendChild(empty);
      return;
    }

    posts.forEach((post) => {
      const article = document.createElement("article");
      article.className = "post-card";

      const link = document.createElement("a");
      link.className = "post-card-link";
      link.href = `#post/${encodeURIComponent(post.slug)}`;

      const coverWrap = document.createElement("div");
      coverWrap.className = "post-card-cover";
      const coverSrc = safeImageUrl(post.coverUrl);
      if (coverSrc) {
        const img = document.createElement("img");
        img.src = coverSrc;
        img.alt = "";
        img.loading = "lazy";
        img.decoding = "async";
        coverWrap.appendChild(img);
      } else {
        coverWrap.classList.add("post-cover-fallback");
        coverWrap.appendChild(
          createSvg("0 0 24 24", "", (svg) => {
            svg.setAttribute("fill", "none");
            svg.setAttribute("stroke", "currentColor");
            svg.setAttribute("stroke-width", "1.5");
            svg.setAttribute("stroke-linecap", "round");
            svg.setAttribute("stroke-linejoin", "round");
            svg.appendChild(svgEl("rect", { x: "5", y: "3", width: "14", height: "18", rx: "2" }));
            svg.appendChild(svgEl("path", { d: "M8 8h8M8 12h8M8 16h5" }));
          })
        );
      }

      const body = document.createElement("div");
      body.className = "post-card-body";

      const h3 = document.createElement("h3");
      h3.className = "post-card-title";
      h3.textContent = post.title || "未命名帖子";
      body.appendChild(h3);

      if (post.summary) {
        const desc = document.createElement("p");
        desc.className = "post-card-desc";
        desc.textContent = post.summary;
        body.appendChild(desc);
      }

      link.appendChild(coverWrap);
      link.appendChild(body);
      article.appendChild(link);
      dom.postsList.appendChild(article);
    });

    applyPostCardSquircles();
  }

  // Carousel controls & index list interaction
  let scrollTicking = false;
  if (dom.carousel) {
    dom.carousel.addEventListener(
      "scroll",
      () => {
        if (scrollTicking) return;
        scrollTicking = true;
        requestAnimationFrame(() => {
          const h = dom.carousel.clientHeight || 1;
          const idx = Math.round(dom.carousel.scrollTop / h);
          setActiveWorkSlide(idx, false);
          scrollTicking = false;
        });
      },
      { passive: true }
    );
  }

  if (dom.prevBtn) {
    dom.prevBtn.addEventListener("click", () => {
      setActiveWorkSlide(state.activeSlide - 1, true);
    });
  }

  if (dom.nextBtn) {
    dom.nextBtn.addEventListener("click", () => {
      setActiveWorkSlide(state.activeSlide + 1, true);
    });
  }

  if (dom.workList) {
    dom.workList.addEventListener("click", (e) => {
      const link = e.target.closest("a[data-work-index]");
      if (!link) return;
      const idx = parseInt(link.dataset.workIndex || "0", 10);
      if (idx !== state.activeSlide) {
        // First click switches carousel preview smoothly; clicking active item opens reader
        e.preventDefault();
        setActiveWorkSlide(idx, true);
      }
    });
  }

  window.addEventListener("resize", () => {
    if (dom.carousel && state.works.length) {
      dom.carousel.scrollTop = state.activeSlide * dom.carousel.clientHeight;
    }
  });

  // =========================================================================
  // 6. Full-screen Reader (#work/<slug> & #about)
  // =========================================================================
  function parseHashRoute() {
    const raw = (window.location.hash || "").replace(/^#/, "");
    if (!raw) return null;
    if (raw === "about") return { type: "about" };
    if (raw.startsWith("work/")) {
      const slug = decodeURIComponent(raw.slice(5)).trim();
      if (slug) return { type: "work", slug };
    }
    if (raw.startsWith("post/")) {
      const slug = decodeURIComponent(raw.slice(5)).trim();
      if (slug) return { type: "post", slug };
    }
    return null;
  }

  function appendPropRow(dl, iconKind, label, valueNodeOrText) {
    if (!valueNodeOrText) return;
    if (typeof valueNodeOrText === "string" && !valueNodeOrText.trim()) return;

    const wrap = document.createElement("div");
    wrap.className = "np-prop";

    const dt = document.createElement("dt");
    dt.appendChild(buildPropIcon(iconKind));
    const span = document.createElement("span");
    span.textContent = label;
    dt.appendChild(span);

    const dd = document.createElement("dd");
    if (typeof valueNodeOrText === "string") {
      dd.textContent = valueNodeOrText;
    } else {
      dd.appendChild(valueNodeOrText);
    }

    wrap.appendChild(dt);
    wrap.appendChild(dd);
    dl.appendChild(wrap);
  }

  function buildStackList(tags) {
    if (!Array.isArray(tags) || !tags.length) return null;
    const ul = document.createElement("ul");
    ul.className = "np-tags";
    tags.forEach((t) => {
      if (!t) return;
      const li = document.createElement("li");
      li.textContent = t;
      ul.appendChild(li);
    });
    return ul.childElementCount ? ul : null;
  }

  function buildRepoNode(repoUrl) {
    const href = safeLinkUrl(repoUrl, false);
    if (!href) return null;
    const span = document.createElement("span");
    span.className = "np-prop-link";
    const a = document.createElement("a");
    a.href = href;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.textContent = href.replace(/^https?:\/\//i, "");
    span.appendChild(a);
    return span;
  }

  function buildTocFromReaderBody() {
    dom.tocList.replaceChildren();
    dom.tocMobileList.replaceChildren();
    state.tocHeadings = [];

    const headings = Array.from(dom.readerBody.querySelectorAll("h2, h3"));
    if (headings.length < 2) {
      dom.tocAside.hidden = true;
      dom.tocMobile.hidden = true;
      dom.readerBodyGrid.classList.remove("has-toc");
      return;
    }

    headings.forEach((h, idx) => {
      const id = `reader-sec-${idx + 1}`;
      h.id = id;
      const text = (h.textContent || "").trim() || `章节 ${idx + 1}`;
      const isH3 = h.tagName.toUpperCase() === "H3";
      state.tocHeadings.push({ id, el: h });

      [dom.tocList, dom.tocMobileList].forEach((listEl) => {
        const li = document.createElement("li");
        const a = document.createElement("a");
        a.href = `#${id}`;
        a.dataset.tocTarget = id;
        a.className = isH3 ? "reader-toc-link is-h3" : "reader-toc-link";
        a.textContent = text;
        a.addEventListener("click", (ev) => {
          ev.preventDefault();
          h.scrollIntoView({
            behavior: reducedMotionMq && reducedMotionMq.matches ? "auto" : "smooth",
            block: "start"
          });
          if (dom.tocMobile.open) dom.tocMobile.open = false;
        });
        li.appendChild(a);
        listEl.appendChild(li);
      });
    });

    dom.tocAside.hidden = false;
    dom.tocMobile.hidden = false;
    dom.readerBodyGrid.classList.add("has-toc");
    updateReaderProgressAndToc();
  }

  function updateReaderProgressAndToc() {
    if (dom.overlay.hidden) return;
    const scrollTop = dom.overlay.scrollTop;
    const maxScroll = dom.overlay.scrollHeight - dom.overlay.clientHeight;
    const ratio = maxScroll > 10 ? Math.min(1, Math.max(0, scrollTop / maxScroll)) : 0;
    dom.progressBar.style.transform = `scaleX(${ratio.toFixed(4)})`;

    if (!state.tocHeadings.length) return;
    let activeId = state.tocHeadings[0].id;
    const threshold = 120;
    for (const item of state.tocHeadings) {
      const rect = item.el.getBoundingClientRect();
      if (rect.top <= threshold) {
        activeId = item.id;
      } else {
        break;
      }
    }

    dom.overlay.querySelectorAll("a[data-toc-target]").forEach((a) => {
      a.classList.toggle("is-active", a.dataset.tocTarget === activeId);
    });
  }

  dom.overlay.addEventListener("scroll", updateReaderProgressAndToc, { passive: true });

  function renderNeighbors(items, currentIndex, hashPrefix, noun) {
    dom.readerNeighbors.replaceChildren();
    if (currentIndex < 0 || !Array.isArray(items) || items.length <= 1) {
      dom.readerNeighbors.hidden = true;
      return;
    }

    const prevItem = currentIndex > 0 ? items[currentIndex - 1] : null;
    const nextItem =
      currentIndex < items.length - 1 ? items[currentIndex + 1] : null;

    if (!prevItem && !nextItem) {
      dom.readerNeighbors.hidden = true;
      return;
    }

    if (prevItem) {
      const a = document.createElement("a");
      a.className = "reader-neighbor-card is-prev";
      a.href = `#${hashPrefix}/${encodeURIComponent(prevItem.slug)}`;
      const dir = document.createElement("span");
      dir.className = "reader-neighbor-dir";
      const prevIcon = createSvg("0 0 24 24", "neighbor-chevron", (svg) => {
        svg.setAttribute("fill", "none");
        svg.setAttribute("stroke", "currentColor");
        svg.setAttribute("stroke-width", "3.2");
        svg.setAttribute("stroke-linecap", "round");
        svg.setAttribute("stroke-linejoin", "round");
        svg.appendChild(svgEl("path", { d: "m15 4.5-7.5 7.5L15 19.5" }));
      });
      dir.appendChild(prevIcon);
      dir.appendChild(document.createTextNode(`上一${noun}`));
      const title = document.createElement("span");
      title.className = "reader-neighbor-title";
      title.textContent = prevItem.title;
      a.appendChild(dir);
      a.appendChild(title);
      dom.readerNeighbors.appendChild(a);
    }

    if (nextItem) {
      const a = document.createElement("a");
      a.className = "reader-neighbor-card is-next";
      a.href = `#${hashPrefix}/${encodeURIComponent(nextItem.slug)}`;
      const dir = document.createElement("span");
      dir.className = "reader-neighbor-dir";
      dir.appendChild(document.createTextNode(`下一${noun}`));
      const nextIcon = createSvg("0 0 24 24", "neighbor-chevron", (svg) => {
        svg.setAttribute("fill", "none");
        svg.setAttribute("stroke", "currentColor");
        svg.setAttribute("stroke-width", "3.2");
        svg.setAttribute("stroke-linecap", "round");
        svg.setAttribute("stroke-linejoin", "round");
        svg.appendChild(svgEl("path", { d: "m9 4.5 7.5 7.5L9 19.5" }));
      });
      dir.appendChild(nextIcon);
      const title = document.createElement("span");
      title.className = "reader-neighbor-title";
      title.textContent = nextItem.title;
      a.appendChild(dir);
      a.appendChild(title);
      dom.readerNeighbors.appendChild(a);
    }

    dom.readerNeighbors.hidden = false;
  }

  function renderReaderContent(preserveScroll) {
    const route = state.route;
    if (!route || !state.loaded) return;

    const prevReaderScroll = dom.overlay.scrollTop;

    if (route.type === "about") {
      const p = state.profile || {};
      const title = p.aboutTitle || "关于我";
      document.title = `${title} · ${p.name || "Yihan"}`;
      dom.crumb.textContent = title;

      const coverSrc = safeImageUrl(p.aboutCoverUrl);
      if (coverSrc) {
        dom.readerCoverImg.src = coverSrc;
        dom.readerCover.classList.add("is-banner");
        dom.readerCover.hidden = false;
        if (window.YihanSquircle) {
          window.YihanSquircle.observe(dom.readerCover, () =>
            mobileMq && mobileMq.matches ? 18 : 24
          );
        }
      } else {
        dom.readerCover.hidden = true;
        dom.readerCoverImg.removeAttribute("src");
      }

      const avatarSrc = safeImageUrl(p.avatarUrl);
      if (avatarSrc && coverSrc) {
        dom.readerAvatarImg.src = avatarSrc;
        dom.readerAvatarBadge.hidden = false;
      } else {
        dom.readerAvatarBadge.hidden = true;
      }

      dom.readerKicker.hidden = true;
      dom.readerTitle.textContent = title;
      dom.readerLede.textContent = p.bio || p.lede || "";
      dom.readerLede.hidden = !dom.readerLede.textContent;
      dom.readerMetrics.hidden = true;
      dom.readerMetrics.replaceChildren();

      dom.readerProps.replaceChildren();
      const ap = p.aboutProps || {};
      appendPropRow(dom.readerProps, "role", "身份", ap.identity || p.role || "");
      appendPropRow(dom.readerProps, "platform", "关注方向", ap.focus || "");
      appendPropRow(dom.readerProps, "status", "最近在做", ap.now || "");
      appendPropRow(dom.readerProps, "stack", "常用工具", buildStackList(ap.stack));
      if (ap.email || p.email) {
        const mail = ap.email || p.email;
        const mailWrap = document.createElement("span");
        mailWrap.className = "np-prop-link";
        const mailLink = document.createElement("a");
        mailLink.href = `mailto:${mail}`;
        mailLink.textContent = mail;
        mailWrap.appendChild(mailLink);
        appendPropRow(dom.readerProps, "link", "联系邮箱", mailWrap);
      }
      appendPropRow(dom.readerProps, "link", "GitHub", buildRepoNode(ap.repo || p.github));

      dom.readerLinks.hidden = true;
      dom.readerLinks.replaceChildren();

      dom.readerBody.replaceChildren(sanitizeHtmlToFragment(p.about || ""));
      buildTocFromReaderBody();
      dom.readerNeighbors.hidden = true;
    } else if (route.type === "work") {
      const workIndex = state.works.findIndex((w) => w.slug === route.slug);
      const work = workIndex >= 0 ? state.works[workIndex] : null;

      if (!work) {
        document.title = `未找到作品 · ${(state.profile && state.profile.name) || "Yihan"}`;
        dom.crumb.textContent = "未找到作品";
        dom.readerCover.hidden = true;
        dom.readerAvatarBadge.hidden = true;
        dom.readerKicker.hidden = true;
        dom.readerTitle.textContent = "未找到该作品";
        dom.readerLede.textContent = "该作品可能已被移除或链接地址已更改。";
        dom.readerLede.hidden = false;
        dom.readerMetrics.hidden = true;
        dom.readerProps.replaceChildren();
        dom.readerLinks.hidden = true;
        dom.readerBody.replaceChildren();
        buildTocFromReaderBody();
        dom.readerNeighbors.hidden = true;
        return;
      }

      setActiveWorkSlide(workIndex, false);
      const siteName = (state.profile && state.profile.name) || "Yihan";
      document.title = `${work.title} · ${siteName}`;
      dom.crumb.textContent = work.title;
      dom.readerAvatarBadge.hidden = true;

      const coverSrc = safeImageUrl(work.coverUrl);
      if (coverSrc) {
        dom.readerCoverImg.src = coverSrc;
        dom.readerCover.classList.remove("is-banner");
        dom.readerCover.hidden = false;
        if (window.YihanSquircle) {
          window.YihanSquircle.observe(dom.readerCover, () =>
            mobileMq && mobileMq.matches ? 18 : 24
          );
        }
      } else {
        dom.readerCover.hidden = true;
        dom.readerCoverImg.removeAttribute("src");
      }

      dom.readerKicker.hidden = true;
      dom.readerKicker.textContent = "";

      dom.readerTitle.textContent = work.title;
      dom.readerLede.textContent = work.lede || "";
      dom.readerLede.hidden = !work.lede;

      // Optional metrics cards
      dom.readerMetrics.replaceChildren();
      if (Array.isArray(work.metrics) && work.metrics.length) {
        work.metrics.forEach((m) => {
          if (!m || (!m.value && !m.label)) return;
          const card = document.createElement("div");
          card.className = "reader-metric-card";
          if (m.value) {
            const v = document.createElement("div");
            v.className = "reader-metric-val";
            v.textContent = m.value;
            card.appendChild(v);
          }
          if (m.label) {
            const l = document.createElement("div");
            l.className = "reader-metric-label";
            l.textContent = m.label;
            card.appendChild(l);
          }
          if (m.note) {
            const n = document.createElement("div");
            n.className = "reader-metric-note";
            n.textContent = m.note;
            card.appendChild(n);
          }
          dom.readerMetrics.appendChild(card);
        });
        dom.readerMetrics.hidden = !dom.readerMetrics.childElementCount;
      } else {
        dom.readerMetrics.hidden = true;
      }

      // Metadata props
      dom.readerProps.replaceChildren();
      const props = work.props || {};
      appendPropRow(dom.readerProps, "time", "时间", props.time || work.year || "");
      appendPropRow(dom.readerProps, "role", "角色", props.role || "");
      appendPropRow(dom.readerProps, "platform", "硬件 / 平台", props.platform || "");
      appendPropRow(dom.readerProps, "status", "状态", props.status || "");
      appendPropRow(dom.readerProps, "stack", "技术栈", buildStackList(props.stack));
      appendPropRow(dom.readerProps, "link", "代码仓库", buildRepoNode(props.repo));

      // External links pills
      dom.readerLinks.replaceChildren();
      if (Array.isArray(work.links) && work.links.length) {
        work.links.forEach((item) => {
          const href = safeLinkUrl(item && item.url, false);
          if (!href) return;
          const a = document.createElement("a");
          a.className = "reader-ext-link";
          a.href = href;
          a.target = "_blank";
          a.rel = "noopener noreferrer";
          const span = document.createElement("span");
          span.textContent = item.label || href;
          a.appendChild(span);
          a.appendChild(buildSocialIcon("link", href));
          dom.readerLinks.appendChild(a);
        });
        dom.readerLinks.hidden = !dom.readerLinks.childElementCount;
      } else {
        dom.readerLinks.hidden = true;
      }

      dom.readerBody.replaceChildren(sanitizeHtmlToFragment(work.bodyHtml || ""));
      buildTocFromReaderBody();
      renderNeighbors(state.works, workIndex, "work", "个作品");
    } else if (route.type === "post") {
      const postIndex = state.posts.findIndex((p) => p.slug === route.slug);
      const post = postIndex >= 0 ? state.posts[postIndex] : null;

      if (!post) {
        document.title = `未找到帖子 · ${(state.profile && state.profile.name) || "Yihan"}`;
        dom.crumb.textContent = "未找到帖子";
        dom.readerCover.hidden = true;
        dom.readerAvatarBadge.hidden = true;
        dom.readerKicker.hidden = true;
        dom.readerTitle.textContent = "未找到该帖子";
        dom.readerLede.textContent = "该帖子可能已被移除或链接地址已更改。";
        dom.readerLede.hidden = false;
        dom.readerMetrics.hidden = true;
        dom.readerProps.replaceChildren();
        dom.readerLinks.hidden = true;
        dom.readerBody.replaceChildren();
        buildTocFromReaderBody();
        dom.readerNeighbors.hidden = true;
        return;
      }

      const siteName = (state.profile && state.profile.name) || "Yihan";
      document.title = `${post.title} · ${siteName}`;
      dom.crumb.textContent = post.title;
      dom.readerAvatarBadge.hidden = true;
      dom.readerKicker.hidden = true;
      dom.readerKicker.textContent = "";

      const coverSrc = safeImageUrl(post.coverUrl);
      if (coverSrc) {
        dom.readerCoverImg.src = coverSrc;
        dom.readerCover.classList.add("is-banner");
        dom.readerCover.hidden = false;
        if (window.YihanSquircle) {
          window.YihanSquircle.observe(dom.readerCover, () =>
            mobileMq && mobileMq.matches ? 18 : 24
          );
        }
      } else {
        dom.readerCover.hidden = true;
        dom.readerCoverImg.removeAttribute("src");
      }

      dom.readerTitle.textContent = post.title;
      dom.readerLede.textContent = post.summary || "";
      dom.readerLede.hidden = !post.summary;
      dom.readerMetrics.hidden = true;
      dom.readerMetrics.replaceChildren();

      dom.readerProps.replaceChildren();
      appendPropRow(dom.readerProps, "time", "发布时间", post.publishedAt || "");

      dom.readerLinks.hidden = true;
      dom.readerLinks.replaceChildren();

      dom.readerBody.replaceChildren(sanitizeHtmlToFragment(post.bodyHtml || ""));
      buildTocFromReaderBody();
      renderNeighbors(state.posts, postIndex, "post", "篇帖子");
    }

    if (preserveScroll) {
      dom.overlay.scrollTop = prevReaderScroll;
    } else {
      dom.overlay.scrollTop = 0;
    }
    requestAnimationFrame(() => {
      if (window.YihanSquircle) window.YihanSquircle.refresh();
      updateReaderProgressAndToc();
    });
  }

  let closeAnimTimer = null;

  function lockBodyScroll() {
    if (document.body.classList.contains("reader-open")) return;
    root.style.removeProperty("--scrollbar-comp");
    const widthBefore = root.getBoundingClientRect().width;
    document.body.classList.add("reader-open");
    const widthAfter = root.getBoundingClientRect().width;
    const delta = widthAfter - widthBefore;
    if (delta > 0.5) {
      root.style.setProperty("--scrollbar-comp", `${delta}px`);
    }
  }

  function refreshBodyScrollCompensation() {
    if (
      !document.body.classList.contains("reader-open") ||
      dom.overlay.classList.contains("is-closing")
    ) {
      return;
    }
    root.style.removeProperty("--scrollbar-comp");
    document.body.classList.remove("reader-open");
    const widthWithScrollbar = root.getBoundingClientRect().width;
    document.body.classList.add("reader-open");
    const widthWithoutScrollbar = root.getBoundingClientRect().width;
    const delta = widthWithoutScrollbar - widthWithScrollbar;
    if (delta > 0.5) {
      root.style.setProperty("--scrollbar-comp", `${delta}px`);
    }
  }

  function unlockBodyScroll() {
    document.body.classList.remove("reader-open");
    root.style.removeProperty("--scrollbar-comp");
  }

  function finalizeCloseReader() {
    if (closeAnimTimer) {
      clearTimeout(closeAnimTimer);
      closeAnimTimer = null;
    }
    dom.overlay.classList.remove("is-closing");
    dom.overlay.hidden = true;
    unlockBodyScroll();
    const name = (state.profile && state.profile.name) || "Yihan";
    document.title = `${name} · 个人作品集`;
    if (Math.abs(window.scrollY - state.savedScrollY) > 1) {
      try {
        window.scrollTo({ top: state.savedScrollY, left: 0, behavior: "instant" });
      } catch {
        window.scrollTo(0, state.savedScrollY);
      }
    }
    if (state.lastFocused && typeof state.lastFocused.focus === "function") {
      try {
        state.lastFocused.focus({ preventScroll: true });
      } catch {}
    }
  }

  dom.overlay.addEventListener("animationend", (e) => {
    if (
      e.target === dom.overlay &&
      dom.overlay.classList.contains("is-closing")
    ) {
      finalizeCloseReader();
    }
  });

  window.addEventListener("resize", refreshBodyScrollCompensation);

  function syncRouteFromLocation() {
    const nextRoute = parseHashRoute();
    const isClosing = dom.overlay.classList.contains("is-closing");
    const wasHidden = dom.overlay.hidden;
    const wasOpen = !wasHidden && !isClosing;

    if (!nextRoute) {
      state.route = null;
      if (!wasHidden && !isClosing) {
        closeLightbox();
        if (reducedMotionMq && reducedMotionMq.matches) {
          finalizeCloseReader();
        } else {
          dom.overlay.classList.add("is-closing");
          closeAnimTimer = setTimeout(finalizeCloseReader, 220);
        }
      }
      return;
    }

    if (closeAnimTimer) {
      clearTimeout(closeAnimTimer);
      closeAnimTimer = null;
    }
    if (isClosing) {
      dom.overlay.classList.remove("is-closing");
      void dom.overlay.offsetWidth;
    }

    const sameTarget =
      wasOpen &&
      state.route &&
      state.route.type === nextRoute.type &&
      state.route.slug === nextRoute.slug;

    if (wasHidden) {
      state.savedScrollY = window.scrollY;
      state.lastFocused = document.activeElement;
      lockBodyScroll();
      dom.overlay.hidden = false;
    }

    state.route = nextRoute;
    if (state.loaded) {
      renderReaderContent(sameTarget);
    }
  }

  function closeReader() {
    if (dom.overlay.hidden || dom.overlay.classList.contains("is-closing")) return;
    history.pushState("", document.title, window.location.pathname + window.location.search);
    syncRouteFromLocation();
  }

  dom.backBtn.addEventListener("click", closeReader);

  dom.copyBtn.addEventListener("click", async () => {
    const url = window.location.href;
    try {
      await navigator.clipboard.writeText(url);
      dom.copyLabel.textContent = "已复制";
      showToast("链接已复制到剪贴板");
      setTimeout(() => {
        dom.copyLabel.textContent = "复制链接";
      }, 1800);
    } catch {
      showToast("请从浏览器地址栏复制链接");
    }
  });

  // Lightbox for reader images
  function openLightbox(src, alt) {
    dom.lightboxImg.src = src;
    dom.lightboxImg.alt = alt || "";
    dom.lightbox.hidden = false;
  }

  function closeLightbox() {
    if (dom.lightbox.hidden) return;
    dom.lightbox.hidden = true;
    dom.lightboxImg.removeAttribute("src");
  }

  dom.readerBody.addEventListener("click", (e) => {
    const img = e.target.closest("img");
    if (!img || !dom.readerBody.contains(img)) return;
    const src = safeImageUrl(img.getAttribute("src"));
    if (src) openLightbox(src, img.getAttribute("alt") || "");
  });

  dom.lightbox.addEventListener("click", closeLightbox);

  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!dom.lightbox.hidden) {
        e.preventDefault();
        closeLightbox();
      } else if (!dom.overlay.hidden) {
        e.preventDefault();
        closeReader();
      }
    }
  });

  window.addEventListener("hashchange", syncRouteFromLocation);
  window.addEventListener("popstate", syncRouteFromLocation);

  // =========================================================================
  // 7. Data loading + SSE real-time updates + visibility/45s fallback
  // =========================================================================
  const CONTENT_CACHE_KEY = "fl:content-cache:v1";

  function readCachedContent() {
    try {
      const raw = localStorage.getItem(CONTENT_CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : null;
    } catch {
      return null;
    }
  }

  function writeCachedContent(payload, etag) {
    try {
      localStorage.setItem(
        CONTENT_CACHE_KEY,
        JSON.stringify({
          etag: etag || "",
          version: Number(payload.version || 0),
          profile: payload.profile || null,
          works: Array.isArray(payload.works) ? payload.works : [],
          posts: Array.isArray(payload.posts) ? payload.posts : []
        })
      );
    } catch {}
  }

  function applyContentPayload(payload, etag, preserveReaderScroll) {
    const incomingVersion = Number(payload.version || 0);
    const incomingPosts = Array.isArray(payload.posts) ? payload.posts : [];
    const changed =
      !state.loaded ||
      incomingVersion !== state.version ||
      JSON.stringify(payload.works) !== JSON.stringify(state.works) ||
      JSON.stringify(incomingPosts) !== JSON.stringify(state.posts) ||
      JSON.stringify(payload.profile) !== JSON.stringify(state.profile);

    state.etag = etag || "";
    state.version = incomingVersion;
    state.profile = payload.profile || null;
    state.works = Array.isArray(payload.works) ? payload.works : [];
    state.posts = incomingPosts;
    state.loaded = true;

    if (changed) {
      renderProfile(state.profile);
      renderWorks(state.works);
      renderPosts(state.posts);
      refreshBodyScrollCompensation();
      if (state.route) {
        renderReaderContent(preserveReaderScroll);
      }
    }
  }

  async function fetchContent(force) {
    if (state.fetching && !force) return;
    state.fetching = true;
    try {
      const headers = { Accept: "application/json" };
      if (state.etag && !force) {
        headers["If-None-Match"] = state.etag;
      }
      const res = await fetch("/api/content", {
        method: "GET",
        headers,
        cache: "no-cache"
      });

      if (res.status === 304) {
        return;
      }
      if (!res.ok) return;

      const etag = res.headers.get("ETag") || "";
      const payload = await res.json();
      if (!payload || typeof payload !== "object") return;

      writeCachedContent(payload, etag);
      applyContentPayload(payload, etag, true);
    } catch {
      // Offline or static file preview: keep cached snapshot if available
    } finally {
      state.fetching = false;
    }
  }

  function connectEvents() {
    if (state.es || typeof window.EventSource !== "function") return;
    if (window.location.protocol === "file:") return;

    try {
      const es = new EventSource("/api/events");
      state.es = es;

      es.addEventListener("hello", (ev) => {
        try {
          const data = JSON.parse(ev.data || "{}");
          if (state.loaded && data.version && Number(data.version) !== state.version) {
            fetchContent(true);
          }
        } catch {}
      });

      es.addEventListener("content-updated", (ev) => {
        try {
          const data = JSON.parse(ev.data || "{}");
          if (!data.version || Number(data.version) !== state.version) {
            fetchContent(true);
          }
        } catch {
          fetchContent(true);
        }
      });
    } catch {}
  }

  function disconnectEvents() {
    if (state.es) {
      try {
        state.es.close();
      } catch {}
      state.es = null;
    }
  }

  function startFallbackPolling() {
    if (state.pollTimer || window.location.protocol === "file:") return;
    state.pollTimer = setInterval(() => {
      if (document.visibilityState === "visible") {
        fetchContent(false);
      }
    }, 45000);
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      connectEvents();
      fetchContent(false);
    }
  });

  window.addEventListener("focus", () => {
    connectEvents();
    fetchContent(false);
  });

  window.addEventListener("pagehide", () => {
    disconnectEvents();
  });

  window.addEventListener("pageshow", (ev) => {
    connectEvents();
    if (ev.persisted) {
      fetchContent(false);
    }
  });

  // Boot: hydrate synchronously from last cached snapshot (zero flash), then revalidate
  const cachedSnapshot = readCachedContent();
  if (cachedSnapshot) {
    applyContentPayload(cachedSnapshot, cachedSnapshot.etag, false);
  }
  syncRouteFromLocation();
  fetchContent(!cachedSnapshot).then(() => {
    if (state.route && !cachedSnapshot) {
      renderReaderContent(false);
    }
  });
  connectEvents();
  startFallbackPolling();
})();
