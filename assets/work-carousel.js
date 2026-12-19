(function () {
  "use strict";

  var carousel = document.getElementById("work-carousel");
  var list = document.querySelector(".work-index-list");
  var controls = document.getElementById("work-carousel-controls");
  var prevBtn = document.getElementById("work-prev-btn");
  var nextBtn = document.getElementById("work-next-btn");
  if (!carousel) return;

  var slides = [];
  var links = [];
  var activeIndex = 0;
  var ticking = false;
  var resizeTimer = null;
  var motionQuery =
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)");
  var mobileQuery =
    window.matchMedia && window.matchMedia("(max-width: 760px)");

  function updateSquircle() {
    if (!window.YihanSquircle) return;
    window.YihanSquircle.observe(carousel, function () {
      return mobileQuery && mobileQuery.matches ? 18 : 24;
    });
  }

  function behaviour() {
    return motionQuery && motionQuery.matches ? "auto" : "smooth";
  }

  function collect() {
    slides = Array.prototype.slice.call(
      carousel.querySelectorAll(".project-tile")
    );
    links = list
      ? Array.prototype.slice.call(list.querySelectorAll("a"))
      : [];
  }

  function revealLink(link) {
    if (!list || !list.clientHeight) return;
    if (list.scrollHeight <= list.clientHeight + 1) return;
    var lr = link.getBoundingClientRect();
    var cr = list.getBoundingClientRect();
    if (lr.top < cr.top) {
      list.scrollTop -= cr.top - lr.top;
    } else if (lr.bottom > cr.bottom) {
      list.scrollTop += lr.bottom - cr.bottom;
    }
  }

  function setActive(index) {
    activeIndex = slides.length
      ? Math.max(0, Math.min(slides.length - 1, index))
      : 0;
    links.forEach(function (link, i) {
      var isActive = i === activeIndex;
      link.classList.toggle("is-active", isActive);
      if (isActive) {
        link.setAttribute("aria-current", "true");
        revealLink(link);
      } else {
        link.removeAttribute("aria-current");
      }
    });

    if (controls) {
      controls.hidden = slides.length <= 1;
    }
    if (prevBtn) {
      prevBtn.disabled = activeIndex <= 0;
    }
    if (nextBtn) {
      nextBtn.disabled = activeIndex >= slides.length - 1;
    }
  }

  function indexFromScroll() {
    var height = carousel.clientHeight || 1;
    return Math.round(carousel.scrollTop / height);
  }

  function refresh() {
    collect();
    setActive(indexFromScroll());
    updateSquircle();
  }

  function goTo(index) {
    collect();
    if (!slides.length) return;
    index = Math.max(0, Math.min(slides.length - 1, index));
    setActive(index);
    carousel.scrollTo({
      top: index * carousel.clientHeight,
      behavior: behaviour()
    });
  }

  carousel.addEventListener(
    "scroll",
    function () {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(function () {
        setActive(indexFromScroll());
        ticking = false;
      });
    },
    { passive: true }
  );

  if (list) {
    list.addEventListener("click", function (event) {
      var link = event.target.closest ? event.target.closest("a") : null;
      if (!link || !list.contains(link)) return;

      var href = link.getAttribute("href") || "";
      if (href.charAt(0) !== "#") return;

      var slide = document.getElementById(href.slice(1));
      if (!slide || slide.parentNode !== carousel) return;

      event.preventDefault();
      collect();
      var index = slides.indexOf(slide);
      if (index >= 0) goTo(index);
    });
  }

  if (prevBtn) {
    prevBtn.addEventListener("click", function () {
      goTo(activeIndex - 1);
    });
  }

  if (nextBtn) {
    nextBtn.addEventListener("click", function () {
      goTo(activeIndex + 1);
    });
  }

  carousel.addEventListener("focusin", function (event) {
    var slide = event.target.closest
      ? event.target.closest(".project-tile")
      : null;
    if (!slide || slide.parentNode !== carousel) return;

    collect();
    var index = slides.indexOf(slide);
    if (index >= 0) goTo(index);
  });

  window.addEventListener("pageshow", refresh);

  window.addEventListener("resize", function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      carousel.scrollTo({
        top: activeIndex * carousel.clientHeight,
        behavior: "auto"
      });
      refresh();
    }, 120);
  });

  refresh();

  window.WorkCarousel = {
    refresh: refresh,
    goTo: goTo
  };
})();
