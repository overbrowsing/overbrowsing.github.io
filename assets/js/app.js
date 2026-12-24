/* ------------------- Dither engine ------------------- */

{
  const BAYER = Float32Array.from([0,32,8,40,2,34,10,42,48,16,56,24,50,18,58,26,12,44,4,36,14,46,6,38,60,28,52,20,62,30,54,22,3,35,11,43,1,33,9,41,51,19,59,27,49,17,57,25,15,47,7,39,13,45,5,37,63,31,55,23,61,29,53,21].map(v => (v + .5) / 64 * 255));

  const items = [], sources = {}, lean = navigator.connection?.saveData;
  let paused = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const scratch = () => document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const swatch = scratch();
  const rgb = c => { const p = swatch; p.fillStyle = c; p.fillRect(0, 0, 1, 1); return p.getImageData(0, 0, 1, 1).data; };

  const source = src => sources[src] ||= Object.assign(document.createElement("video"), { muted: true, loop: true, playsInline: true });

  const init = el => {
    const d = el.dataset, media = source(d.src);
    const it = { el, media, ctx: el.getContext("2d"), probe: scratch(), fit: d.fit, zoom: Math.max(1, +d.zoom || 1), fx: d.x, fy: d.y, seed: (+d.seed || 0) * .6180339, ink: rgb(getComputedStyle(el).color), vis: true, w: 0, h: 0 };
    media.addEventListener("loadeddata", () => { if (paused) media.currentTime = 1; draw(it); });
    media.addEventListener("seeked", () => draw(it));
    new ResizeObserver(() => size(it)).observe(el);
    new IntersectionObserver(e => { if ((it.vis = e[0].isIntersecting) && !lean) media.src ||= d.src; sync(); }, { rootMargin: "200px" }).observe(el);
    items.push(it);
  };

  const size = it => {
    const { el } = it, CELL = innerWidth < 861 ? 1.7 : 3;
    it.w = Math.max(8, Math.ceil(el.clientWidth / CELL)); it.h = Math.max(8, Math.ceil(el.clientHeight / CELL));
    it.mid = innerWidth < 861 ? it.h / 2 : (innerHeight / 2 - el.getBoundingClientRect().top - scrollY) / CELL;
    el.width = it.probe.canvas.width = it.w; el.height = it.probe.canvas.height = it.h;
    it.img = it.ctx.createImageData(it.w, it.h); it.px = new Uint32Array(it.img.data.buffer);
    draw(it);
  };

  const field = it => {
    const { w, h, media: m, probe: p } = it;
    if (m.readyState < 2 || !m.videoWidth) return null;
    p.fillStyle = "#fff"; p.fillRect(0, 0, w, h);
    if (it.fit === "width") {
      const s = w / m.videoWidth, dh = m.videoHeight * s;
      const at = it.mid - dh * .64, y = dh < h || innerWidth < 861 ? at : Math.min(0, Math.max(h - dh, at));
      p.drawImage(m, 0, y, w, dh);
      if (y > 0 || y + dh < h) {
        const k = m.videoHeight * .2, sh = k * s, tile = (sy, ty, flip) => {
          p.save(); p.translate(0, ty + sh / 2); if (flip) p.scale(1, -1);
          p.drawImage(m, 0, sy, m.videoWidth, k, 0, -sh / 2, w, sh); p.restore();
        };
        for (let t = y - sh, i = 0; t > -sh; t -= sh, i++) tile(0, t, !(i % 2));
        for (let t = y + dh, i = 0; t < h; t += sh, i++) tile(m.videoHeight - k, t, !(i % 2));
      }
    } else {
      const z = it.zoom * (innerWidth < 861 && !it.el.closest(".intro") ? 1.3 : 1), s = Math.max(w / m.videoWidth, h / m.videoHeight) * z, sw = w / s, sh = h / s;
      p.drawImage(m, (m.videoWidth - sw) * (it.fx != null ? +it.fx : z > 1 ? .5 : it.seed % 1), (m.videoHeight - sh) * (it.fy != null ? +it.fy : .5), sw, sh, 0, 0, w, h);
    }
    return p.getImageData(0, 0, w, h).data;
  };

  const draw = it => {
    const d = it.img && field(it);
    if (!d) return;
    const { w, h, px, ink } = it, on = (255 << 24 | ink[2] << 16 | ink[1] << 8 | ink[0]) >>> 0;
    for (let y = 0, i = 0; y < h; y++) {
      const row = (y & 7) * 8;
      for (let x = 0; x < w; x++, i++) px[i] = d[i << 2] < BAYER[row + (x & 7)] ? on : 0;
    }
    it.ctx.putImageData(it.img, 0, 0);
  };

  const frame = m => {
    for (const it of items) if (it.media === m && it.vis) draw(it);
    if (m.dataset.run) m.requestVideoFrameCallback(() => frame(m));
  };

  const sync = () => {
    for (const src in sources) {
      const m = sources[src], on = !paused && !document.hidden && items.some(it => it.media === m && it.vis);
      if (on && !m.dataset.run) { m.dataset.run = 1; m.play().catch(() => {}); m.requestVideoFrameCallback(() => frame(m)); }
      else if (!on && m.dataset.run) { delete m.dataset.run; m.pause(); }
    }
  };

  document.querySelectorAll("canvas[data-dither]").forEach(init);
  document.addEventListener("visibilitychange", sync);
}

/* ------------------- Slide ------------------- */

const slide = (el, to) => {
  const fresh = !el.classList.contains("on");
  if (fresh) el.style.transition = "none";
  Object.assign(el.style, { width: to.offsetWidth + "px", height: to.offsetHeight + "px", transform: `translate(${to.offsetLeft}px, ${to.offsetTop}px)` });
  el.classList.add("on");
  if (fresh) { void el.offsetWidth; el.style.transition = ""; }
};

/* ------------------- Navigation ------------------- */

document.querySelectorAll(".seg").forEach(nav => {
  const here = location.pathname.replace(/\.html$/, "").replace(/\/$/, "");
  nav.querySelectorAll("a").forEach(a => {
    if (a.pathname.replace(/\.html$/, "") === here || a.pathname === "/" + (document.body.dataset.section || "")) a.setAttribute("aria-current", "page");
  });
  const thumb = nav.insertBefore(Object.assign(document.createElement("span"), { className: "seg__thumb" }), nav.firstChild);
  const move = el => el ? slide(thumb, el) : thumb.classList.remove("on");
  const rest = () => move(nav.querySelector("[aria-current], [aria-selected=true]"));
  let back;
  nav.addEventListener("pointerover", e => { clearTimeout(back); move(e.target.closest("a, button")); });
  nav.addEventListener("pointerleave", () => back = setTimeout(rest, 180));
  new ResizeObserver(rest).observe(nav);
  new MutationObserver(rest).observe(nav, { subtree: true, attributes: true, attributeFilter: ["aria-selected"] });
  document.fonts.ready.then(rest);
});

/* ------------------- Header ------------------- */

{
  const root = document.documentElement;
  let last = scrollY;
  const edge = () => root.classList.toggle("scrolled", scrollY > 0);
  addEventListener("scroll", () => {
    edge();
    const d = scrollY - last;
    if (Math.abs(d) < 4) return;
    root.classList.toggle("away", d > 0 && scrollY > 120);
    last = scrollY;
  }, { passive: true });
  edge();
  document.querySelector(".site-header").addEventListener("focusin", () => root.classList.remove("away"));
}

/* ------------------- Copy ------------------- */

const copied = (b, t, value) => {
  if (b.dataset.busy) return;
  const text = t.textContent;
  navigator.clipboard.writeText(value).then(() => {
    b.dataset.busy = 1;
    t.textContent = "Copied";
    setTimeout(() => { t.textContent = text; delete b.dataset.busy; }, 1400);
  }).catch(() => {});
};

document.querySelectorAll("[data-copy]").forEach(b => b.addEventListener("click", e => {
  e.preventDefault();
  copied(b, b.querySelector("span:last-child") || b, b.dataset.copy);
}));

document.querySelectorAll("[data-cite]").forEach(b => b.addEventListener("click", () => copied(b, b, b.dataset.cite)));

document.querySelectorAll("[data-code]").forEach(b => b.addEventListener("click", () => {
  if (b.dataset.busy) return;
  navigator.clipboard.writeText(b.closest(".plate").querySelector("pre").textContent).then(() => {
    b.dataset.busy = 1;
    setTimeout(() => delete b.dataset.busy, 1400);
  }).catch(() => {});
}));

/* ------------------- Carousel ------------------- */

document.querySelectorAll(".carousel").forEach(c => {
  const track = c.querySelector(".carousel__track"), tabs = [...c.querySelectorAll("[role=tab]")], n = tabs.length;
  if (!n) return;
  const slides = [...track.children], off = n > 1 ? 1 : 0;
  if (off) {
    const copy = el => { const x = el.cloneNode(true); x.removeAttribute("id"); x.setAttribute("aria-hidden", "true"); x.inert = true; return x; };
    track.prepend(copy(slides[n - 1]));
    track.append(copy(slides[0]));
  }
  const pos = () => Math.round(track.scrollLeft / track.clientWidth);
  const at = () => ((pos() - off) % n + n) % n;
  const jump = p => track.scrollTo({ left: p * track.clientWidth, behavior: "instant" });
  const go = p => track.scrollTo({ left: p * track.clientWidth });
  const sync = () => tabs.forEach((t, i) => { t.setAttribute("aria-selected", i === at()); t.tabIndex = i === at() ? 0 : -1; });
  let settle, last = off;
  const wrap = () => { const p = pos(); if (off && p === 0) jump(n); else if (off && p === n + 1) jump(1); last = pos(); };
  jump(off);
  tabs.forEach((t, i) => t.addEventListener("click", () => go(i + off)));
  c.querySelectorAll("[data-step]").forEach(b => b.addEventListener("click", () => go(pos() + +b.dataset.step)));
  c.querySelector("[role=tablist]").addEventListener("keydown", e => {
    const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!d) return;
    const i = (tabs.indexOf(document.activeElement) + d + n) % n;
    go(i + off);
    tabs[i].focus();
  });
  track.addEventListener("scroll", () => { sync(); clearTimeout(settle); settle = setTimeout(wrap, 120); }, { passive: true });
  new ResizeObserver(() => jump(last)).observe(track);
  sync();
  let timer, seen = false;
  const play = () => { clearInterval(timer); if (seen && !matchMedia("(prefers-reduced-motion: reduce)").matches) timer = setInterval(() => go(pos() + 1), 5000); };
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; play(); }).observe(c);
  c.addEventListener("click", play);
});

/* ------------------- Emissions ------------------- */

{
  const el = document.querySelector(".co2");
  if (el && window.PerformanceObserver) {
    const [grade, figure] = el.querySelectorAll("b, em");
    let bytes = performance.getEntriesByType("navigation").reduce((n, e) => n + (e.transferSize || e.encodedBodySize), 0);
    const show = () => {
      const { total: g = 0, rating: r = "A+" } = co2e(bytes) || {};
      grade.textContent = r;
      figure.innerHTML = Math.max(g, .01).toFixed(2) + "g CO<sub>2</sub>e";
      el.classList.toggle("low", r > "B");
    };
    new PerformanceObserver(list => {
      list.getEntries().forEach(e => bytes += e.transferSize || e.encodedBodySize);
      show();
    }).observe({ type: "resource", buffered: true });
    show();
  }
}

/* ------------------- Year ------------------- */

document.querySelectorAll("[data-year]").forEach(el => el.textContent = new Date().getFullYear());

/* ------------------- Glide ------------------- */

{
  const ROW = "main .cells > li, main .rows > li, .site-footer .cells > li";
  let host, timer;

  const hide = now => {
    const go = () => { host?.querySelector(":scope > .glide")?.classList.remove("on"); host = null; };
    clearTimeout(timer);
    now ? go() : timer = setTimeout(go, 120);
  };

  const glide = li => {
    const h = li?.parentElement;
    if (!h) return;
    if (host && host !== h) hide(true);
    clearTimeout(timer);
    host = h;
    let g = h.querySelector(":scope > .glide");
    if (!g) { g = document.createElement("span"); g.className = "glide"; g.setAttribute("aria-hidden", "true"); h.prepend(g); }
    slide(g, li);
  };

  document.addEventListener("pointerover", e => glide(e.target.closest?.(ROW)));
  document.addEventListener("focusin", e => glide(e.target.closest?.(ROW)));
  document.addEventListener("pointerout", e => { if (host && !host.contains(e.relatedTarget)) hide(); });
}

/* ------------------- Reveal ------------------- */

{
  const io = new IntersectionObserver(e => e.forEach(x => { if (x.isIntersecting) { x.target.classList.add("in"); io.unobserve(x.target); } }), { threshold: .3 });
  document.querySelectorAll("[data-reveal]").forEach(el => io.observe(el));
}

/* ------------------- Chart ------------------- */

{
  document.querySelectorAll(".chart").forEach(c => {
    const svg = c.querySelector("svg"), small = matchMedia("(max-width: 599px)"), fit = () => {
      const v = small.matches ? [-37, -1, 847, 486] : [2, 9, 808, 469];
      svg.setAttribute("viewBox", v.join(" "));
      c.style.setProperty("--u", v[2] / svg.clientWidth);
    };
    new ResizeObserver(fit).observe(svg); fit();
    const panel = c.firstElementChild, tip = panel.querySelector(".chart__tip");
    const pts = [...c.querySelectorAll("[data-name]")];
    const show = g => {
      pts.forEach(q => q.classList.toggle("on", q === g));
      const { name, text, stat } = g.dataset, head = document.createElement("strong"), body = document.createElement("span"), end = document.createElement("span");
      head.textContent = name; body.textContent = text; end.textContent = stat;
      tip.replaceChildren(head, body, end);
      const m = g.querySelector("rect:not(.hit)").getBoundingClientRect(), b = panel.getBoundingClientRect(), x = m.left + m.width / 2 - b.left, y = m.top + m.height / 2 - b.top;
      tip.style.animation = "none"; tip.hidden = false; void tip.offsetWidth; tip.style.animation = "";
      const flip = x > b.width * .55, up = y > b.height * .52, w = tip.offsetWidth, h = tip.offsetHeight, k = 12, l = x + k - (flip ? w + 22 : 0), t = y + k - (up ? h + 22 : 0);
      tip.classList.toggle("flip", flip); tip.classList.toggle("up", up);
      tip.style.left = x + Math.max(k - l, Math.min(0, b.width - k - l - w)) + "px";
      tip.style.top = y + Math.max(k - t, Math.min(0, b.height - k - t - h)) + "px";
    };
    const clear = () => { tip.hidden = true; pts.forEach(q => q.classList.remove("on")); };
    const near = e => {
      let best, low = 28;
      for (const g of pts) {
        const r = g.querySelector("rect:not(.hit)").getBoundingClientRect(), d = Math.hypot(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2);
        if (d < low) { low = d; best = g; }
      }
      return best;
    };
    panel.addEventListener("pointerover", e => {
      if (e.pointerType !== "mouse") return;
      const g = e.target.closest("[data-name]");
      if (g) show(g); else clear();
    });
    panel.addEventListener("pointerleave", e => { if (e.pointerType === "mouse") clear(); });
    panel.addEventListener("click", e => { const g = near(e); if (g) show(g); else clear(); });
    document.addEventListener("pointerdown", e => { if (!panel.contains(e.target)) clear(); });
  });
}

/* ------------------- Tooltip ------------------- */

{
  const tip = document.createElement("div");
  tip.className = "tip"; tip.setAttribute("role", "tooltip"); tip.popover = "manual";
  document.body.append(tip);
  let timer = 0, host = null;
  const hide = () => { clearTimeout(timer); if (tip.matches(":popover-open")) tip.hidePopover(); host = null; };
  const adopt = el => { const t = el.getAttribute("title"); if (t) { el.dataset.tip = t; el.removeAttribute("title"); } };
  document.querySelectorAll("[title]").forEach(adopt);
  const text = el => el.dataset.tip || (el.matches("[data-copy]") ? "Copy email" : "Copy citation");
  document.addEventListener("pointerover", e => {
    if (e.pointerType !== "mouse") return;
    const el = e.target.closest("[data-copy], [data-cite], [data-tip], [title]");
    if (!el || el === host) return;
    hide(); adopt(el);
    host = el;
    timer = setTimeout(() => {
      if (host !== el || !el.isConnected) return;
      tip.textContent = text(el); tip.showPopover();
      const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
      tip.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + "px";
      tip.style.top = (r.bottom + 8 + h < innerHeight ? r.bottom + 8 : r.top - h - 8) + "px";
    }, 450);
  });
  document.addEventListener("pointerout", e => { if (host && !host.contains(e.relatedTarget)) hide(); });
  for (const ev of ["pointerdown", "keydown", "scroll", "blur"]) addEventListener(ev, hide, true);
}