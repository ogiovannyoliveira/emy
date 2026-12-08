(() => {
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const scrollBehavior = reduceMotion ? "auto" : "smooth";

  /* ---------- nav background once the page scrolls ---------- */
  const nav = $("[data-nav]");
  const onScroll = () => nav.classList.toggle("is-scrolled", window.scrollY > 40);
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  /* ---------- reveal on scroll ---------- */
  const revealables = $$("[data-reveal]");
  if ("IntersectionObserver" in window && !reduceMotion) {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("is-visible");
          io.unobserve(entry.target);
        });
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 }
    );
    revealables.forEach((el) => io.observe(el));
  } else {
    revealables.forEach((el) => el.classList.add("is-visible"));
  }

  /* ---------- lightbox ---------- */
  const lightbox = $(".lightbox");
  const lbImg = $(".lightbox__img", lightbox);
  const lbCaption = $(".lightbox__caption", lightbox);
  const lbCount = $(".lightbox__count", lightbox);
  let lbItems = [];
  let lbIndex = 0;

  function showItem(i) {
    lbIndex = (i + lbItems.length) % lbItems.length;
    const item = lbItems[lbIndex];
    lbImg.src = item.src;
    lbImg.alt = item.alt;
    lbCaption.textContent = item.alt;
    lbCount.textContent = lbItems.length > 1 ? `${lbIndex + 1} / ${lbItems.length}` : "";
    // warm up the neighbours
    [lbIndex - 1, lbIndex + 1].forEach((n) => {
      const next = lbItems[(n + lbItems.length) % lbItems.length];
      if (next) new Image().src = next.src;
    });
  }

  function openLightbox(items, index) {
    lbItems = items;
    lightbox.classList.toggle("is-single", items.length < 2);
    showItem(index);
    if (!lightbox.open) lightbox.showModal();
  }

  lightbox.addEventListener("click", (e) => {
    if (e.target === lightbox || e.target.closest("[data-close]")) return lightbox.close();
    const step = e.target.closest("[data-step]");
    if (step) showItem(lbIndex + Number(step.dataset.step));
  });
  lightbox.addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight") showItem(lbIndex + 1);
    if (e.key === "ArrowLeft") showItem(lbIndex - 1);
  });
  lightbox.addEventListener("close", () => {
    lbImg.removeAttribute("src");
  });

  // any element with data-gallery opens its group
  $$("[data-gallery]").forEach((trigger) => {
    trigger.addEventListener("click", () => {
      const group = $$(`[data-gallery="${trigger.dataset.gallery}"]`);
      const items = group.map((el) => {
        const img = $("img", el);
        return { src: el.dataset.full || img.currentSrc || img.src, alt: img.alt };
      });
      openLightbox(items, group.indexOf(trigger));
    });
  });

  /* ---------- social media carousels ---------- */
  $$("[data-carousel]").forEach((carousel) => {
    const track = $(".carousel__track", carousel);
    const slides = $$(".slide", track);
    const count = $(".controls__count", carousel);
    const [prev, next] = $$(".controls [data-step]", carousel);
    const pad = () => parseFloat(getComputedStyle(track).paddingLeft) || 0;

    const currentIndex = () => {
      let best = 0;
      let bestDist = Infinity;
      slides.forEach((slide, i) => {
        const dist = Math.abs(slide.offsetLeft - pad() - track.scrollLeft);
        if (dist < bestDist) { best = i; bestDist = dist; }
      });
      return best;
    };

    const update = () => {
      const maxScroll = track.scrollWidth - track.clientWidth;
      carousel.classList.toggle("is-static", maxScroll <= 2);
      count.textContent = `${currentIndex() + 1} / ${slides.length}`;
      prev.disabled = track.scrollLeft <= 2;
      next.disabled = track.scrollLeft >= maxScroll - 2;
    };

    const go = (dir) => {
      const target = Math.max(0, Math.min(slides.length - 1, currentIndex() + dir));
      track.scrollTo({ left: slides[target].offsetLeft - pad(), behavior: scrollBehavior });
    };

    prev.addEventListener("click", () => go(-1));
    next.addEventListener("click", () => go(1));
    track.addEventListener("keydown", (e) => {
      if (e.target !== track) return;
      if (e.key === "ArrowRight") { e.preventDefault(); go(1); }
      if (e.key === "ArrowLeft") { e.preventDefault(); go(-1); }
    });

    let ticking = false;
    track.addEventListener("scroll", () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => { update(); ticking = false; });
    }, { passive: true });
    window.addEventListener("resize", update);
    update();
  });

  /* ---------- presentation decks ---------- */
  $$("[data-deck]").forEach((deck) => {
    const base = deck.dataset.deck;
    const total = Number(deck.dataset.count);
    const label = deck.dataset.label;
    const stage = $(".deck__stage", deck);
    const stageImg = $("img", stage);
    const thumbs = $(".deck__thumbs", deck);
    const count = $(".controls__count", deck);
    const [prev, next] = $$(".controls [data-step]", deck);
    const pad2 = (n) => String(n).padStart(2, "0");
    const src = (i, thumb = false) => `${base}-${pad2(i + 1)}${thumb ? "-thumb" : ""}.webp`;
    const alt = (i) => `${label}, slide ${i + 1} of ${total}`;
    let current = 0;

    const thumbButtons = Array.from({ length: total }, (_, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "deck__thumb";
      b.setAttribute("aria-label", `Show slide ${i + 1}`);
      const img = document.createElement("img");
      img.src = src(i, true);
      img.alt = "";
      img.width = 400;
      img.height = 225;
      img.loading = "lazy";
      b.append(img);
      b.addEventListener("click", () => go(i));
      thumbs.append(b);
      return b;
    });

    function go(i) {
      current = Math.max(0, Math.min(total - 1, i));
      stageImg.src = src(current);
      stageImg.alt = alt(current);
      count.textContent = `${current + 1} / ${total}`;
      prev.disabled = current === 0;
      next.disabled = current === total - 1;
      thumbButtons.forEach((b, n) => b.setAttribute("aria-current", n === current ? "true" : "false"));
      const t = thumbButtons[current];
      thumbs.scrollTo({ left: t.offsetLeft - thumbs.clientWidth / 2 + t.offsetWidth / 2, behavior: scrollBehavior });
      if (current + 1 < total) new Image().src = src(current + 1);
    }

    prev.addEventListener("click", () => go(current - 1));
    next.addEventListener("click", () => go(current + 1));
    deck.addEventListener("keydown", (e) => {
      if (e.key === "ArrowRight") { e.preventDefault(); go(current + 1); }
      if (e.key === "ArrowLeft") { e.preventDefault(); go(current - 1); }
    });
    stage.addEventListener("click", () => {
      const items = Array.from({ length: total }, (_, i) => ({ src: src(i), alt: alt(i) }));
      openLightbox(items, current);
    });

    go(0);
  });

  /* ---------- footer year ---------- */
  $$("[data-year]").forEach((el) => { el.textContent = new Date().getFullYear(); });
})();
