(function () {
  "use strict";
  var IO = "IntersectionObserver" in window;

  /* ---- motion helpers, after Apple's fluid-interface approach ----
     Spring: each value springs to its target on its own (x and y never share one spring), starting from
     wherever it is now and with the velocity it already has, so any motion can be grabbed and redirected
     mid-flight. Tuned with Apple's two numbers: damping ratio (1 = no overshoot) and response (seconds). */
  function Spring(apply) { this.x = {}; this.v = {}; this.t = {}; this.apply = apply; this.raf = 0; this.running = false; }
  Spring.prototype.set = function (vals) {
    this.stop();
    for (var k in vals) { this.x[k] = this.t[k] = vals[k]; this.v[k] = 0; }
    this.apply(this.x);
  };
  Spring.prototype.stop = function () { cancelAnimationFrame(this.raf); this.running = false; };
  Spring.prototype.to = function (targets, opt, done) {
    var self = this; opt = opt || {};
    var resp = opt.response || 0.4, damp = opt.damping == null ? 1 : opt.damping;
    var K = Math.pow(2 * Math.PI / resp, 2), C = 4 * Math.PI * damp / resp, last = 0;
    for (var k in targets) {
      if (this.x[k] == null) { this.x[k] = targets[k]; this.v[k] = 0; }
      this.t[k] = targets[k];
      if (opt.velocity && opt.velocity[k] != null) this.v[k] = opt.velocity[k];
    }
    cancelAnimationFrame(this.raf); this.running = true;
    var tick = function (now) {
      var dt = last ? Math.min(0.12, (now - last) / 1000) : 1 / 60; last = now;           // real time, even on a slow frame
      var n = Math.max(1, Math.ceil(dt / 0.004)), h = dt / n, still = true;
      for (var k in self.t) {
        var x = self.x[k], v = self.v[k] || 0, g = self.t[k];
        for (var i = 0; i < n; i++) { v += (-K * (x - g) - C * v) * h; x += v * h; }
        var tol = Math.max(1e-3, Math.abs(g) * 1e-4);
        if (Math.abs(x - g) < tol * 4 && Math.abs(v) < tol * 40) { x = g; v = 0; } else still = false;
        self.x[k] = x; self.v[k] = v;
      }
      self.apply(self.x);
      if (still) { self.running = false; if (done) done(); } else self.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  };
  window.__Spring = Spring;                                           // shared with the Goblet tour
  // soft edge: the further past a boundary you pull, the less it follows (Apple's rubber-band constant)
  function rubber(over, dim) { var c = 0.55; return (over * dim * c) / (dim + c * Math.abs(over)); }
  // where a flick would come to rest, like scroll deceleration (rate .998 per ms)
  function project(v, rate) { rate = rate || 0.998; return (v / 1000) * rate / (1 - rate); }
  // pointer velocity (px/s) from the last ~100 ms of movement
  function Track() { this.h = []; }
  Track.prototype.add = function (x, y) { var t = performance.now(); this.h.push([t, x, y]); while (this.h.length > 2 && t - this.h[0][0] > 100) this.h.shift(); };
  Track.prototype.vel = function () {
    var h = this.h; if (h.length < 2) return [0, 0];
    var a = h[0], b = h[h.length - 1], dt = (b[0] - a[0]) / 1000;
    if (dt <= 0 || performance.now() - b[0] > 80) return [0, 0];       // held still before letting go: no throw
    return [(b[1] - a[1]) / dt, (b[2] - a[2]) / dt];
  };

  /* smooth, weighted wheel scrolling everywhere (Lenis). Touch and keyboard scrolling stay native, nested
     scrollers (the experience rail) keep their own gestures, and in-page links glide to their target. */
  /* arriving from the end of the Goblet tour: the scroll that pulled this page in is usually still going
     (wheel notches, trackpad momentum). Swallow it, so the page opens at its top, and only respond to a
     fresh scroll that starts after a pause. Registered before Lenis so it sees the wheel first. */
  var handoff = false, handoffY = 0;   // the tour hands over with the page already lifted this far
  try {
    var hv = sessionStorage.getItem("gx-handoff");
    if (hv != null) { handoff = true; handoffY = Math.max(0, parseInt(hv, 10) || 0); sessionStorage.removeItem("gx-handoff"); }
  } catch (e) {}
  if (handoff) {
    var hw = performance.now(), hEnd = hw + 700;
    var swallow = function (e) {
      var now = performance.now(), gap = now - hw; hw = now;
      if (now < hEnd || gap < 220) { if (e.cancelable) e.preventDefault(); e.stopImmediatePropagation(); return; }
      window.removeEventListener("wheel", swallow, { capture: true });
    };
    window.addEventListener("wheel", swallow, { capture: true, passive: false });
    window.scrollTo(0, handoffY);
  }

  var lenis = null;
  if (window.Lenis) {
    try {
      // tuned after hermeus.com: every wheel input glides for 0.9 s on an exponential ease-out. Like the hero flame, it stays on even when the system asks for reduced
      // motion (Lenis would otherwise quietly fall back to plain scrolling there).
      lenis = new window.Lenis({
        duration: 0.9, easing: function (t) { return Math.min(1, 1.001 - Math.pow(2, -10 * t)); },
        wheelMultiplier: 1, touchMultiplier: 1.4, anchors: true, allowNestedScroll: true, autoRaf: true,
        respectReducedMotion: false
      });
      window.__lenis = lenis;
    } catch (e) { lenis = null; }
  }

  /* a project page opened fresh (a link, a tile, the end of the Goblet tour) starts at its top. Some hosts
     and previews carry over or restore the previous page's scroll position after load, which would drop
     you mid-article; hold the top (or, coming from the tour, the spot it handed over at) until you scroll yourself. Back/forward and reload keep their place,
     and #links still go to their section. */
  var navEntry = performance.getEntriesByType ? performance.getEntriesByType("navigation")[0] : null;
  if (document.querySelector(".p-head") && !location.hash && (!navEntry || navEntry.type === "navigate")) {
    var moved = false, holdUntil = Infinity;
    var mine = function () { moved = true; };
    ["wheel", "touchstart", "keydown", "pointerdown"].forEach(function (ev) { window.addEventListener(ev, mine, { capture: true, passive: true }); });
    var holdTop = function () {
      if (moved || performance.now() > holdUntil) return;
      if (Math.abs(window.scrollY - handoffY) > 0.5) { if (lenis) lenis.scrollTo(handoffY, { immediate: true, force: true }); else window.scrollTo(0, handoffY); }
      requestAnimationFrame(holdTop);
    };
    var startHold = function () { holdUntil = performance.now() + 1500; };
    if (document.readyState === "complete") startHold(); else window.addEventListener("load", startHold);
    requestAnimationFrame(holdTop);
  }

  /* nav hairline once the page leaves the very top */
  var nav = document.querySelector(".nav"), top = document.getElementById("top-sentinel");
  if (nav && top && IO) new IntersectionObserver(function (e) { nav.classList.toggle("edge", !e[0].isIntersecting); }).observe(top);

  /* where-am-I rail on the left (desktop): shows once the hero has mostly scrolled away; the current
     section is the last one whose top has passed 35% of the way down (the same rule as the nav), and at
     the very bottom of the page the last section counts even if it is too short to get there. */
  var loc = document.querySelector(".loc");
  if (loc) {
    var locLinks = Array.prototype.slice.call(loc.querySelectorAll("a[data-loc]"));
    var locSecs = locLinks.map(function (a) { return document.getElementById(a.getAttribute("data-loc")); });
    var heroEl = document.querySelector(".hero"), locTick = 0;
    var locUpdate = function () {
      locTick = 0;
      loc.classList.toggle("show", !heroEl || heroEl.getBoundingClientRect().bottom < innerHeight * 0.45);
      var line = innerHeight * 0.35, id = "";
      locSecs.forEach(function (el) { if (el && el.getBoundingClientRect().top <= line) id = el.id; });
      if (innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4 && locSecs[locSecs.length - 1]) id = locSecs[locSecs.length - 1].id;
      locLinks.forEach(function (a) { a.classList.toggle("on", a.getAttribute("data-loc") === id); });
    };
    window.addEventListener("scroll", function () { if (!locTick) locTick = requestAnimationFrame(locUpdate); }, { passive: true });
    window.addEventListener("resize", locUpdate);
    locUpdate();
  }

  /* project filter: show the tiles of one type. Tiles that stay glide from where they were to where they land
     (FLIP), and ones that appear fade up; filtered, the bento becomes an even grid (see CSS). */
  var pfBar = document.querySelector(".pf"), bento = document.querySelector(".bento");
  if (pfBar && bento) {
    var pfTiles = Array.prototype.slice.call(bento.querySelectorAll(".tile"));
    var pfBtns = Array.prototype.slice.call(pfBar.querySelectorAll("button[data-f]"));
    var pfStatus = document.querySelector("[data-pf-status]");
    var EASE = "cubic-bezier(0.16, 1, 0.3, 1)";
    var applyFilter = function (f) {
      var before = new Map();
      pfTiles.forEach(function (t) { if (t.getAnimations) t.getAnimations().forEach(function (x) { x.cancel(); }); if (!t.hidden) before.set(t, t.getBoundingClientRect()); });
      var n = 0;
      pfTiles.forEach(function (t) {
        var show = f === "all" || (" " + (t.getAttribute("data-tags") || "") + " ").indexOf(" " + f + " ") >= 0;
        t.hidden = !show; if (show) n++;
      });
      bento.classList.toggle("filtered", f !== "all");
      pfBtns.forEach(function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-f") === f ? "true" : "false"); });
      if (pfStatus) pfStatus.textContent = "Showing " + n + " project" + (n === 1 ? "" : "s");
      if (!pfTiles[0].animate) return;
      pfTiles.forEach(function (t, i) {
        if (t.hidden) return;
        t.classList.add("in", "now");                      // never wait on the scroll reveal for a tile that just appeared
        var a = before.get(t), b = t.getBoundingClientRect();
        if (a) {
          var dx = a.left - b.left, dy = a.top - b.top;
          if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(a.width - b.width) < 1) return;
          t.animate([{ transform: "translate(" + dx + "px," + dy + "px)", opacity: a.width !== b.width ? 0.55 : 1 }, { transform: "none", opacity: 1 }],
                    { duration: 560, easing: EASE });
        } else {
          t.animate([{ opacity: 0, transform: "translateY(14px) scale(.98)" }, { opacity: 1, transform: "none" }],
                    { duration: 480, delay: Math.min(i, 6) * 30, easing: EASE, fill: "backwards" });
        }
      });
    };
    pfBar.addEventListener("click", function (e) {
      var b = e.target.closest("button[data-f]");
      if (b && b.getAttribute("aria-pressed") !== "true") applyFilter(b.getAttribute("data-f"));
    });
  }

  /* Work and Personal open collapsed to their highlighted projects (marked data-pin in the HTML). "Show all"
     opens the rest: they fade up in order, and the two Work stars go back to full size (on wide screens they
     sit side by side while collapsed, so they fade up into their new places too).
     "Show fewer" folds them away again, scrolling back up to the heading if it has gone off screen.
     A link to a project that is folded away (like #work-gse) opens its section first. */
  var moreBtns = Array.prototype.slice.call(document.querySelectorAll("button[data-more]"));
  function setOpen(btn, open, instant) {
    var grid = document.getElementById(btn.getAttribute("aria-controls"));
    if (!grid || grid.classList.contains("is-collapsed") === !open) return;
    var head = btn.getAttribute("data-more") === "personal" ? document.getElementById("personal") : document.getElementById("work");
    if (!open && grid.classList.contains("filtered") && pfBar) {      // fold back to the unfiltered highlights
      var all = pfBar.querySelector('button[data-f="all"]'); if (all) all.click();
    }
    grid.classList.toggle("is-collapsed", !open);
    if (head && head.id === "personal") { if (open) head.removeAttribute("data-collapsed"); else head.setAttribute("data-collapsed", ""); }
    btn.setAttribute("aria-expanded", open ? "true" : "false");
    var label = btn.querySelector(".more-l");
    if (!btn._more) btn._more = label.textContent;
    label.textContent = open ? "Show fewer" : btn._more;
    if (window.__lenis && window.__lenis.resize) window.__lenis.resize();
    // wide screens lay the collapsed Work stars out side by side, so they re-settle in their new places
    if (!instant && grid.id === "work-grid" && window.matchMedia("(min-width: 1024px)").matches)
      Array.prototype.slice.call(grid.querySelectorAll("[data-pin]")).forEach(function (t, i) {
        if (t.animate) t.animate([{ opacity: 0, transform: "translateY(12px)" }, { opacity: 1, transform: "none" }],
          { duration: 480, delay: i * 55, easing: "cubic-bezier(0.16, 1, 0.3, 1)", fill: "backwards" });
      });
    if (open) {
      var fresh = Array.prototype.slice.call(grid.children).filter(function (t) { return !t.hasAttribute("data-pin") && !t.hidden; });
      fresh.forEach(function (t, i) {
        t.classList.add("in", "now");                  // they are already on screen: skip the scroll reveal
        if (!instant && t.animate) t.animate([{ opacity: 0, transform: "translateY(18px)" }, { opacity: 1, transform: "none" }],
          { duration: 560, delay: 110 + i * 55, easing: "cubic-bezier(0.16, 1, 0.3, 1)", fill: "backwards" });
      });
      if (head && head.id === "personal" && !instant && pfBar && pfBar.animate)
        pfBar.animate([{ opacity: 0, transform: "translateY(-6px)" }, { opacity: 1, transform: "none" }], { duration: 420, easing: "ease-out" });
    } else if (head && head.getBoundingClientRect().top < 0) {
      if (window.__lenis) window.__lenis.scrollTo(head, { offset: -96 });
      else head.scrollIntoView({ behavior: "smooth" });
    }
  }
  // the first time each collapsed "Show all" comes into view, it plays its one-off sweep (CSS, desktop only)
  if ("IntersectionObserver" in window) {
    var seen = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        seen.unobserve(e.target);
        if (e.target.getAttribute("aria-expanded") === "false") e.target.classList.add("nudge");
      });
    }, { threshold: 1, rootMargin: "0px 0px -12% 0px" });
    moreBtns.forEach(function (btn) { seen.observe(btn); });
  }
  moreBtns.forEach(function (btn) {
    btn.addEventListener("click", function () { setOpen(btn, btn.getAttribute("aria-expanded") !== "true"); });
  });
  var deep = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)));
  if (deep) moreBtns.forEach(function (btn) {
    var grid = document.getElementById(btn.getAttribute("aria-controls"));
    if (grid && grid.contains(deep) && grid.classList.contains("is-collapsed") && !deep.closest("[data-pin]")) setOpen(btn, true, true);
  });

  /* where am I: the nav link for the section you are reading lights up, and a bar slides under it.
     A section counts as current once its top passes 35% of the way down the screen. On project pages
     Portfolio is always current. On phones the link row scrolls itself to keep the current one in view. */
  var navSec = document.querySelector(".nav-sec"), navInd = navSec && navSec.querySelector(".nav-ind");
  if (navSec && navInd) {
    var navLinks = Array.prototype.slice.call(navSec.querySelectorAll("a[data-sec]"));
    var here = navSec.parentNode.getAttribute("data-here");
    var secs = here ? [] : navLinks.map(function (a) { return document.getElementById(a.getAttribute("data-sec")); });
    var curSec = null, navTick = 0;
    var placeInd = function (a, instant) {
      if (!a) { navInd.style.opacity = 0; return; }
      if (instant) navInd.style.transition = "none";
      navInd.style.transform = "translateX(" + a.offsetLeft + "px) scaleX(" + (a.offsetWidth / 100) + ")";
      navInd.style.opacity = 1;
      if (instant) { navInd.offsetWidth; navInd.style.transition = ""; }
    };
    var setSec = function (id, instant) {
      if (id === curSec) return;
      var first = curSec === null; curSec = id;
      var on = null;
      navLinks.forEach(function (a) {
        var m = a.getAttribute("data-sec") === id;
        a.classList.toggle("on", m);
        if (m) { a.setAttribute("aria-current", "location"); on = a; } else a.removeAttribute("aria-current");
      });
      placeInd(on, instant || first);
      if (on && navSec.scrollWidth > navSec.clientWidth + 1) {        // phones: keep it in view, without touching the page scroll
        var l = on.offsetLeft - 12, r = on.offsetLeft + on.offsetWidth + 30 - navSec.clientWidth;
        if (navSec.scrollLeft > l) navSec.scrollTo({ left: l, behavior: instant ? "auto" : "smooth" });
        else if (navSec.scrollLeft < r) navSec.scrollTo({ left: r, behavior: instant ? "auto" : "smooth" });
      }
    };
    var whereAmI = function () {
      navTick = 0;
      if (here) return setSec(here);
      var line = innerHeight * 0.35, id = "";
      secs.forEach(function (el) { if (el && el.getBoundingClientRect().top <= line) id = el.id; });
      setSec(id);
    };
    window.addEventListener("scroll", function () { if (!navTick) navTick = requestAnimationFrame(whereAmI); }, { passive: true });
    window.addEventListener("resize", function () { var a = navSec.querySelector("a.on"); placeInd(a, true); });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { placeInd(navSec.querySelector("a.on"), true); });
    whereAmI();
  }

  /* reveal on entry */
  var rv = document.querySelectorAll(".reveal");
  // anything already on screen when the page loads (or lands on a #section) shows at once, unanimated
  rv.forEach(function (el) {
    var r = el.getBoundingClientRect();
    if (r.top < innerHeight && r.bottom > 0) el.classList.add("now", "in");
  });
  if (IO) {
    var ro = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("in"); ro.unobserve(e.target); } });
    }, { rootMargin: "0px 0px -8% 0px" });
    rv.forEach(function (el) { ro.observe(el); });
  } else rv.forEach(function (el) { el.classList.add("in"); });

  /* timeline: roles that haven't started yet get a dashed line; checked against today, not the build date */
  var nowKey = new Date().getFullYear() * 12 + new Date().getMonth();
  document.querySelectorAll(".tl time[datetime]").forEach(function (t) {
    var d = t.getAttribute("datetime").split("-");
    t.closest(".tl").classList.toggle("future", +d[0] * 12 + (+d[1] - 1) > nowKey);
  });

  /* experience rail. Native scrolling (trackpad, touch) is left alone; on top of it:
     - with a mouse, grab the cards and drag them: they follow the pointer exactly, and pull softly
       past the first and last role instead of stopping dead
     - letting go throws it: the flick's momentum is projected to where it would come to rest, it snaps
       to the role nearest that point, and the spring starts at the flick's own speed
     - the scrubber below and the arrow buttons move it with the same spring
     Any of these can be grabbed mid-motion; a wheel or touch takes over at once. */
  var rail = document.querySelector(".rail");
  if (rail) {
    var prev = document.querySelector("[data-rail=prev]"), next = document.querySelector("[data-rail=next]");
    var cards = rail.children;
    var maxX = function () { return Math.max(0, rail.scrollWidth - rail.clientWidth); };
    var snapPoints = function () {
      var pad = parseFloat(getComputedStyle(rail).scrollPaddingLeft) || 0, rl = rail.getBoundingClientRect().left + pad, m = maxX(), out = [];
      for (var i = 0; i < cards.length; i++) out.push(Math.min(m, Math.max(0, rail.scrollLeft + cards[i].getBoundingClientRect().left - rl)));
      return out;
    };
    var nearest = function (x) {
      var pts = snapPoints(), best = 0, bd = Infinity;
      pts.forEach(function (p) { if (Math.abs(p - x) < bd) { bd = Math.abs(p - x); best = p; } });
      return best;
    };
    // one spring drives the rail's position; beyond either end it shows as a soft overshoot
    var rs = new Spring(function (v) {
      var m = maxX(), x = v.x, over = x < 0 ? x : (x > m ? x - m : 0);
      rail.scrollLeft = Math.min(m, Math.max(0, x));
      rail.style.transform = over ? "translateX(" + (-over).toFixed(2) + "px)" : "";
    });
    var snapOff = function () { rail.style.scrollSnapType = "none"; };
    var snapOn = function () { rail.style.scrollSnapType = ""; rail.style.transform = ""; };
    var livePos = function () { return rs.running ? rs.x.x : rail.scrollLeft; };             // the live position
    var glideTo = function (target, v) {
      snapOff();
      if (!rs.running) rs.set({ x: livePos() });
      rs.to({ x: target }, { damping: 1, response: 0.45, velocity: { x: v || 0 } }, snapOn);
    };
    var throwFrom = function (x, v) {                                                // momentum: land where the flick would
      var m = maxX(), land = Math.min(m, Math.max(0, x + project(v)));
      if (!rs.running) rs.set({ x: x });
      snapOff();
      rs.to({ x: nearest(land) }, { damping: 1, response: 0.45, velocity: { x: v } }, snapOn);
    };
    var stepBy = function (dir) {
      var pts = snapPoints(), cur = rs.running ? rs.t.x : rail.scrollLeft, i = 0, bd = Infinity;
      pts.forEach(function (p, k) { if (Math.abs(p - cur) < bd) { bd = Math.abs(p - cur); i = k; } });
      var j = Math.min(pts.length - 1, Math.max(0, i + dir));
      while (j > 0 && j < pts.length - 1 && pts[j] === pts[i]) j += dir;                  // skip stops that clamp to the same place
      glideTo(pts[j], rs.running ? rs.v.x : 0);
    };
    prev && prev.addEventListener("click", function () { stepBy(-1); });
    next && next.addEventListener("click", function () { stepBy(1); });
    // a wheel or a finger takes over immediately
    ["wheel", "touchstart"].forEach(function (t) {
      rail.addEventListener(t, function () { if (rs.running) { rs.stop(); snapOn(); } }, { passive: true });
    });
    if (IO && cards.length) {
      var ends = new IntersectionObserver(function (es) {
        es.forEach(function (e) {
          if (e.target === cards[0] && prev) prev.disabled = e.intersectionRatio > 0.9;
          if (e.target === cards[cards.length - 1] && next) next.disabled = e.intersectionRatio > 0.9;
        });
      }, { root: rail, threshold: [0, 0.9, 1] });
      ends.observe(cards[0]); ends.observe(cards[cards.length - 1]);
    }

    // mouse drag on the cards themselves
    var dragging = false, pressed = false, sx = 0, sScroll = 0, tr = new Track(), moved = false;
    rail.addEventListener("dragstart", function (e) { e.preventDefault(); });
    rail.addEventListener("pointerdown", function (e) {
      if (e.pointerType !== "mouse" || e.button !== 0 || e.target.closest("a, button")) return;
      pressed = true; moved = false; sx = e.clientX; sScroll = livePos();
      if (rs.running) { rs.stop(); snapOff(); }                                       // caught mid-flight: hold it right there
      tr = new Track(); tr.add(e.clientX, 0);
      e.preventDefault();                                                            // no text selection while dragging
    });
    rail.addEventListener("pointermove", function (e) {
      if (!pressed) return;
      var dx = e.clientX - sx;
      if (!moved) {
        if (Math.abs(dx) < 6) return;                                                // a little give before it commits to a drag
        moved = dragging = true; try { rail.setPointerCapture(e.pointerId); } catch (_) {} rail.classList.add("dragging"); snapOff();
      }
      tr.add(e.clientX, 0);
      var m = maxX(), x = sScroll - dx;
      if (x < 0) x = rubber(x, rail.clientWidth); else if (x > m) x = m + rubber(x - m, rail.clientWidth);
      rs.set({ x: x });
    });
    var endDrag = function () {
      if (!pressed) return;
      pressed = false;
      if (!moved) return;
      dragging = false; rail.classList.remove("dragging");
      throwFrom(rs.x.x, -tr.vel()[0]);
    };
    rail.addEventListener("pointerup", endDrag);
    rail.addEventListener("pointercancel", endDrag);
    rail.addEventListener("click", function (e) { if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; } }, true);

    /* scrubber: the thumb shows how much of the timeline is in view and where. Drag it, click the track to
       jump there, or use the arrow / Home / End keys. Releasing a drag throws the timeline, as above. */
    var bar = document.querySelector(".rail-bar"), thumb = bar && bar.querySelector(".rail-thumb");
    if (bar && thumb) {
      bar.hidden = false;
      var scrubbing = false, grab = 0, ttr = new Track();
      var geo = function () {
        var max = maxX(), bw = bar.clientWidth;
        var tw = Math.max(48, bw * rail.clientWidth / Math.max(rail.scrollWidth, 1));
        return { max: max, bw: bw, tw: tw, room: Math.max(bw - tw, 1) };
      };
      var paint = function () {
        var g = geo(), f = g.max > 0 ? rail.scrollLeft / g.max : 0;
        bar.hidden = g.max <= 1;
        thumb.style.width = g.tw + "px";
        thumb.style.transform = "translateX(" + (f * g.room) + "px)";
        bar.setAttribute("aria-valuenow", Math.round(f * 100));
      };
      var thumbTo = function (x) {
        var g = geo(), f = Math.min(1, Math.max(0, (x - grab) / g.room));
        rs.set({ x: f * g.max });
      };
      var px = function (e) { return e.clientX - bar.getBoundingClientRect().left; };
      bar.addEventListener("pointerdown", function (e) {
        var g = geo(), x = px(e), t0 = livePos() / Math.max(g.max, 1) * g.room;
        var onThumb = x >= t0 && x <= t0 + g.tw;
        grab = onThumb ? x - t0 : g.tw / 2;                                          // keep hold of the thumb where it was grabbed
        scrubbing = true; bar.classList.add("drag"); try { bar.setPointerCapture(e.pointerId); } catch (_) {}
        rs.stop(); snapOff(); ttr = new Track(); ttr.add(x, 0);
        if (!onThumb) { var tgt = Math.min(1, Math.max(0, (x - grab) / g.room)) * g.max; glideTo(tgt, 0); }
        e.preventDefault();
      });
      bar.addEventListener("pointermove", function (e) {
        if (!scrubbing) return;
        var x = px(e); ttr.add(x, 0); thumbTo(x);
      });
      var release = function () {
        if (!scrubbing) return;
        scrubbing = false; bar.classList.remove("drag");
        var g = geo(), v = ttr.vel()[0] * g.max / g.room;                            // thumb speed, in timeline terms
        throwFrom(livePos(), v);
      };
      bar.addEventListener("pointerup", release);
      bar.addEventListener("pointercancel", release);
      bar.addEventListener("keydown", function (e) {
        var k = e.key;
        if (k === "ArrowRight" || k === "ArrowDown") stepBy(1);
        else if (k === "ArrowLeft" || k === "ArrowUp") stepBy(-1);
        else if (k === "Home") glideTo(0, 0);
        else if (k === "End") glideTo(maxX(), 0);
        else return;
        e.preventDefault();
      });
      rail.addEventListener("scroll", paint, { passive: true });
      window.addEventListener("resize", paint);
      paint();
    }
  }

  /* clips play only while on screen */
  var vids = document.querySelectorAll("video[data-autoplay]");
  if (IO) {
    var vo = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        var v = e.target;
        if (e.isIntersecting) { var p = v.play(); if (p && p.catch) p.catch(function () {}); } else v.pause();
      });
    }, { rootMargin: "100px" });
    vids.forEach(function (v) { vo.observe(v); });
  }


  /* table of contents */
  var toc = document.querySelectorAll(".toc a");
  if (toc.length && IO) {
    var map = {}; toc.forEach(function (a) { map[a.getAttribute("href").slice(1)] = a; });
    var to = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (e.isIntersecting) { toc.forEach(function (a) { a.classList.remove("on"); }); var a = map[e.target.id]; if (a) a.classList.add("on"); }
      });
    }, { rootMargin: "-30% 0px -60% 0px" });
    document.querySelectorAll(".prose section[id]").forEach(function (s) { to.observe(s); });
  }

  /* photo viewer, after Apple's photo browsing:
     - it grows out of the photo you clicked and shrinks back into it when closed, over a darkening backdrop
     - swipe sideways (or the arrows / arrow keys) to page; the photo follows your finger exactly, pulls
       softly at the first and last, and a quick flick is enough to turn the page
     - swipe down to dismiss: the photo shrinks a little and the backdrop lightens as you drag; let go
       past the point (or with a flick) and it returns to its spot on the page, otherwise it settles back
     Every motion is a spring from where things are now, so a photo can be caught mid-animation. */
  var links = Array.prototype.slice.call(document.querySelectorAll("a[data-lb]"));
  if (!links.length || typeof HTMLDialogElement === "undefined") return;
  var ICON = window.__ICONS || {};
  var dlg = document.createElement("dialog");
  dlg.className = "lb"; dlg.setAttribute("aria-label", "Image viewer");
  dlg.innerHTML = '<div class="lb-scrim"></div><div class="lb-in"><div class="lb-bar"><span class="lb-count"></span><span class="lb-btns">' +
    '<button class="icon-btn" type="button" data-a="prev" aria-label="Previous">' + (ICON.prev || "&lsaquo;") + '</button>' +
    '<button class="icon-btn" type="button" data-a="next" aria-label="Next">' + (ICON.next || "&rsaquo;") + '</button>' +
    '<button class="icon-btn" type="button" data-a="close" aria-label="Close">' + (ICON.close || "&times;") + '</button></span></div>' +
    '<div class="lb-stage"></div></div>';
  document.body.appendChild(dlg);
  var stage = dlg.querySelector(".lb-stage"), count = dlg.querySelector(".lb-count"), scrim = dlg.querySelector(".lb-scrim");
  var barEl = dlg.querySelector(".lb-bar"), bPrev = dlg.querySelector("[data-a=prev]"), bNext = dlg.querySelector("[data-a=next]");
  var idx = 0, cur = null, closing = false, GAP = 32;

  var thumbOf = function (k) { return links[k].querySelector("img, video") || links[k]; };
  var aspectOf = function (k) {
    var t = thumbOf(k);
    var w = t.naturalWidth || t.videoWidth || +t.getAttribute("width") || 4, h = t.naturalHeight || t.videoHeight || +t.getAttribute("height") || 3;
    return w / h;
  };
  var fitRect = function (k) {                                     // where the photo sits when open: fitted into the stage
    var r = stage.getBoundingClientRect(), a = aspectOf(k), w = r.width, h = w / a;
    if (h > r.height) { h = r.height; w = h * a; }
    return { left: (r.width - w) / 2, top: (r.height - h) / 2, width: w, height: h, sl: r.left, st: r.top };
  };
  var onScreen = function (el) { var r = el.getBoundingClientRect(); return r.width > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth; };
  var fromThumb = function (k, F) {                                // the transform that puts the open photo exactly over its thumbnail
    var T = thumbOf(k).getBoundingClientRect();
    return { tx: T.left - (F.sl + F.left), ty: T.top - (F.st + F.top), s: T.width / F.width };
  };
  var makeItem = function (k) {
    var a = links[k], el, it = document.createElement("div");
    it.className = "lb-item";
    if (a.hasAttribute("data-video")) {
      el = document.createElement("video"); el.src = a.getAttribute("href"); el.muted = true; el.loop = true; el.playsInline = true; el.controls = true;
      var pv = thumbOf(k); if (pv.poster) el.poster = pv.poster;
      el.autoplay = true;
    } else {
      el = document.createElement("img"); el.alt = a.getAttribute("data-alt") || ""; el.draggable = false;
      var th = thumbOf(k); el.src = th.currentSrc || a.getAttribute("href");      // the thumbnail is already loaded: no blank frame
      var full = new Image(); full.onload = function () { el.src = full.src; }; full.src = a.getAttribute("href");
    }
    it.appendChild(el);
    var F = fitRect(k);
    it.style.cssText = "left:" + F.left + "px;top:" + F.top + "px;width:" + F.width + "px;height:" + F.height + "px";
    stage.appendChild(it);
    var o = { k: k, el: it, F: F };
    o.sp = new Spring(function (v) {
      it.style.transform = "translate(" + v.tx.toFixed(2) + "px," + v.ty.toFixed(2) + "px) scale(" + v.s.toFixed(4) + ")";
      it.style.opacity = v.f == null ? 1 : v.f;
      if (o === cur) { scrim.style.opacity = v.o; barEl.style.opacity = Math.max(0, v.o * 1.4 - 0.4); }
    });
    return o;
  };
  var ui = function () {
    count.textContent = (idx + 1) + " / " + links.length;
    bPrev.disabled = idx === 0; bNext.disabled = idx === links.length - 1;
  };
  var hideThumb = function (k, on) { thumbOf(k).style.visibility = on ? "hidden" : ""; };

  function open(k) {
    closing = false; idx = k;
    if (!dlg.open) { dlg.showModal(); if (lenis) lenis.stop(); }
    stage.innerHTML = ""; ui();
    cur = makeItem(k);
    var st = onScreen(thumbOf(k)) ? fromThumb(k, cur.F) : { tx: 0, ty: 24, s: 0.92 };
    cur.sp.set({ tx: st.tx, ty: st.ty, s: st.s, o: 0, f: 1 });
    hideThumb(k, true);
    cur.sp.to({ tx: 0, ty: 0, s: 1, o: 1 }, { damping: 1, response: 0.38 });
  }
  function close(vy) {
    if (!cur || closing) return;
    closing = true;
    var c = cur, back = onScreen(thumbOf(c.k));
    var tg = back ? fromThumb(c.k, c.F) : { tx: c.sp.x.tx, ty: c.sp.x.ty + 60, s: 0.9 };
    tg.o = 0; if (!back) tg.f = 0;
    c.sp.to(tg, { damping: 1, response: 0.34, velocity: { ty: vy || 0 } }, function () {
      hideThumb(c.k, false); stage.innerHTML = ""; cur = null; closing = false;
      if (dlg.open) dlg.close();
    });
  }
  function page(dir, v) {                                           // dir +1 = next
    var j = idx + dir;
    if (!cur || j < 0 || j >= links.length) { if (cur) cur.sp.to({ tx: 0 }, { damping: 1, response: 0.4, velocity: { tx: v || 0 } }); return; }
    var old = cur, W = stage.getBoundingClientRect().width + GAP;
    hideThumb(old.k, false); idx = j; ui();
    cur = makeItem(j); hideThumb(j, true);
    cur.sp.set({ tx: dir * W + (old.sp.x.tx || 0), ty: 0, s: 1, o: old.sp.x.o == null ? 1 : old.sp.x.o, f: 1 });
    old.sp.to({ tx: -dir * W }, { damping: 1, response: 0.42, velocity: { tx: v || 0 } }, function () { old.el.remove(); });   // out the way it is going
    cur.sp.to({ tx: 0, o: 1 }, { damping: 1, response: 0.42, velocity: { tx: v || 0 } });
  }

  links.forEach(function (a, k) {
    a.addEventListener("click", function (e) {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault(); open(k);
    });
  });
  dlg.addEventListener("click", function (e) {
    var b = e.target.closest("button");
    if (!b) return;
    var act = b.getAttribute("data-a");
    if (act === "prev") page(-1); else if (act === "next") page(1); else if (act === "close") close();
  });
  dlg.addEventListener("cancel", function (e) { e.preventDefault(); close(); });            // Esc: animate out too
  dlg.addEventListener("keydown", function (e) {
    if (e.key === "ArrowLeft") page(-1);
    if (e.key === "ArrowRight") page(1);
  });
  dlg.addEventListener("close", function () {
    if (cur) hideThumb(cur.k, false);
    stage.innerHTML = ""; cur = null; closing = false; if (lenis) lenis.start();
  });
  window.addEventListener("resize", function () {
    if (!cur) return;
    var F = fitRect(cur.k); cur.F = F;
    cur.el.style.cssText += ";left:" + F.left + "px;top:" + F.top + "px;width:" + F.width + "px;height:" + F.height + "px";
  });

  // swipes on the stage
  var g = null;
  stage.addEventListener("pointerdown", function (e) {
    if (!cur || closing) return;
    if (e.pointerType === "mouse" && e.target.tagName === "VIDEO") return;                 // leave the video controls alone
    cur.sp.stop();                                                                      // caught mid-animation: hold it there
    g = { id: e.pointerId, x: e.clientX, y: e.clientY, axis: "", tr: new Track(), x0: cur.sp.x.tx || 0, y0: cur.sp.x.ty || 0, onMedia: !!e.target.closest(".lb-item") };
    g.tr.add(e.clientX, e.clientY);
  });
  stage.addEventListener("pointermove", function (e) {
    if (!g || e.pointerId !== g.id || !cur) return;
    var dx = e.clientX - g.x, dy = e.clientY - g.y;
    g.tr.add(e.clientX, e.clientY);
    if (!g.axis) {
      if (Math.hypot(dx, dy) < 10) return;                                                // hysteresis before choosing a direction
      g.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
      try { stage.setPointerCapture(e.pointerId); } catch (_) {}
    }
    var R = stage.getBoundingClientRect();
    if (g.axis === "x") {
      var edge = (dx > 0 && idx === 0) || (dx < 0 && idx === links.length - 1);
      cur.sp.set({ tx: g.x0 + (edge ? rubber(dx, R.width) : dx), ty: cur.sp.x.ty, s: cur.sp.x.s, o: cur.sp.x.o, f: 1 });
    } else {
      var d = g.y0 + dy, down = Math.max(0, d);
      cur.sp.set({ tx: cur.sp.x.tx, ty: d > 0 ? d : rubber(d, R.height), s: 1 - Math.min(0.25, down / R.height * 0.5), o: 1 - Math.min(0.85, down / (R.height * 0.6)), f: 1 });
    }
  });
  var endSwipe = function (e) {
    if (!g || e.pointerId !== g.id || !cur) { g = null; return; }
    var v = g.tr.vel(), R = stage.getBoundingClientRect(), axis = g.axis, wasMedia = g.onMedia; g = null;
    if (!axis) { if (!wasMedia) close(); else cur.sp.to({ tx: 0, ty: 0, s: 1, o: 1 }, { damping: 1, response: 0.35 }); return; }   // a tap
    if (axis === "x") {
      // a deliberate flick turns the page the way it was thrown; a slow drag turns it once past the middle
      var land = cur.sp.x.tx + project(v[0], 0.995);
      var dir = Math.abs(v[0]) > 300 ? (v[0] < 0 ? 1 : -1) : (land < -R.width * 0.5 ? 1 : land > R.width * 0.5 ? -1 : 0);
      if (dir && idx + dir >= 0 && idx + dir < links.length) page(dir, v[0]);
      else cur.sp.to({ tx: 0, ty: 0, s: 1, o: 1 }, { damping: 1, response: 0.4, velocity: { tx: v[0] } });
    } else {
      var landY = cur.sp.x.ty + project(v[1], 0.995);
      if (v[1] > 500 || (v[1] > -300 && landY > R.height * 0.22)) close(v[1]);
      else cur.sp.to({ tx: 0, ty: 0, s: 1, o: 1 }, { damping: 1, response: 0.4, velocity: { ty: v[1] } });
    }
  };
  stage.addEventListener("pointerup", endSwipe);
  stage.addEventListener("pointercancel", endSwipe);
})();

/* Work projects: a tile expands into a larger card in the middle of the screen, over a dimmed page.
   The card's box grows out of the tile's own rectangle, and the tile's photo, company tag, title and
   subtitle each travel from where they sit on the tile to where they sit on the card (a stand-in copy of
   each makes the trip, cross-fading from the tile's styling to the card's), so the tile morphs into the
   card. Closing runs the same morph backwards. Each tile keeps its longer text and any photos in a hidden
   .wk-more block, which moves into the panel while it is open (so photos there open in the photo viewer
   like everywhere else). Back (or Esc) closes it. */
(function () {
  var tiles = Array.prototype.slice.call(document.querySelectorAll(".wk"));
  if (!tiles.length || typeof HTMLDialogElement === "undefined") return;
  var ICON = window.__ICONS || {};
  var dlg = document.createElement("dialog");
  dlg.className = "wx"; dlg.setAttribute("aria-labelledby", "wx-title");
  dlg.innerHTML = '<div class="wx-dim"></div><div class="wx-panel"><button class="icon-btn wx-close" type="button" aria-label="Close">' + (ICON.close || "&times;") +
    '</button><div class="wx-scroll" data-lenis-prevent></div></div>';
  document.body.appendChild(dlg);
  var dim = dlg.querySelector(".wx-dim"), panel = dlg.querySelector(".wx-panel"), scroller = dlg.querySelector(".wx-scroll"), closeBtn = dlg.querySelector(".wx-close");
  var cur = null, busy = false, EASE = "cubic-bezier(.32,.72,0,1)", T_OPEN = 560, T_CLOSE = 460;
  var TEXT_PROPS = ["fontFamily", "fontSize", "fontWeight", "fontStyle", "letterSpacing", "lineHeight", "textTransform", "color", "textWrap", "display", "alignItems", "gap"];

  // the card's box as keyframe values; animating the box (not a scale) means nothing inside is ever stretched
  function box(r) {
    return { left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px", right: "auto", bottom: "auto", margin: "0px", maxHeight: "none" };
  }
  function build(t) {
    scroller.innerHTML = "";
    var bg = t.querySelector(".wk-img img");          // the tile's photo heads the panel, framed the same way
    if (bg) {
      var hero = document.createElement("div"); hero.className = "wx-hero";
      hero.appendChild(bg.cloneNode()); hero.firstChild.loading = "eager"; scroller.appendChild(hero);
    }
    var inner = document.createElement("div"); inner.className = "wrap wx-in";
    inner.appendChild(t.querySelector(".wk-co").cloneNode(true));
    var h = document.createElement("h2"); h.className = "wx-title"; h.id = "wx-title";
    h.innerHTML = t.querySelector("h4 button").innerHTML; inner.appendChild(h);
    var sub = t.querySelector(".wk-subt");
    if (sub) { var sb = sub.cloneNode(true); sb.className = "wx-sub"; inner.appendChild(sb); }
    var more = t.querySelector(".wk-more");
    if (more) { more.hidden = false; inner.appendChild(more); }
    scroller.appendChild(inner);
    return inner;
  }
  function restore(t) {
    var more = scroller.querySelector(".wk-more");
    if (more) {
      // drop the closing fade: it holds its end (invisible) and would otherwise still apply the next time this card opens
      more.getAnimations().forEach(function (a) { a.cancel(); });
      more.hidden = true; t.appendChild(more);
    }
  }

  /* ---- the morph ----
     Stand-ins live inside the panel, positioned against it. The panel's box and every stand-in run on the
     same easing and duration, so a stand-in's place on screen is exactly the straight blend of where it
     starts and where it ends, while the panel's edge clips it the whole way. */
  var ghosts = [];
  function origin(r) { return { x: r.left + panel.clientLeft, y: r.top + panel.clientTop }; }   // the panel's padding box
  function rel(r, o) { return { x: r.left - o.x, y: r.top - o.y, w: r.width, h: r.height }; }
  function textGhost(el, r) {                        // a copy of el, styled the way it looks where it is now
    var g = el.cloneNode(true), cs = getComputedStyle(el);
    g.removeAttribute("id"); g.className = el.className + " wx-ghost"; g.style.visibility = "";
    var btn = g.querySelector("button"); if (btn) btn.replaceWith.apply(btn, Array.prototype.slice.call(btn.childNodes));   // the title's button is just its text here
    TEXT_PROPS.forEach(function (k) { g.style[k] = cs[k]; });
    g.style.width = r.w + "px"; g.style.left = r.x + "px"; g.style.top = r.y + "px";
    panel.appendChild(g); ghosts.push(g); return g;
  }
  function move(a, b, k) {                           // the transform that takes rect a's corner onto rect b's, scaled by k
    return "translate(" + (b.x - a.x) + "px," + (b.y - a.y) + "px) scale(" + k + ")";
  }
  // a pair of stand-ins for one element: the "from" copy fades out as the "to" copy fades in, both on one path
  function morphText(fromEl, fromR, toEl, toR, dur) {
    var A = textGhost(fromEl, fromR), B = textGhost(toEl, toR);
    // scaled by the ratio of the type sizes, so a line that wraps differently at each end still reads at the right size
    var k = (parseFloat(getComputedStyle(toEl).fontSize) || 1) / (parseFloat(getComputedStyle(fromEl).fontSize) || 1);
    var o = { duration: dur, easing: EASE, fill: "both" };
    A.animate([{ transform: "none", opacity: 1 }, { opacity: 0, offset: .55 }, { transform: move(fromR, toR, k), opacity: 0 }], o);
    B.animate([{ transform: move(toR, fromR, 1 / k), opacity: 0 }, { opacity: 0, offset: .25 }, { transform: "none", opacity: 1 }], o);
  }
  // the photo: a framed copy whose frame travels between the two crops, so the photo re-frames as it goes
  function photoGhost(src, fromR, fromClip, fromTf, toR, toClip, toTf, dur) {
    var g = document.createElement("div"); g.className = "wx-ghost wx-ghost-photo";
    var img = src.cloneNode(); img.removeAttribute("loading"); g.appendChild(img);
    panel.appendChild(g); ghosts.push(g);
    var o = { duration: dur, easing: EASE, fill: "both" };
    g.animate([
      { left: fromR.x + "px", top: fromR.y + "px", width: fromR.w + "px", height: fromR.h + "px", clipPath: fromClip },
      { left: toR.x + "px", top: toR.y + "px", width: toR.w + "px", height: toR.h + "px", clipPath: toClip }
    ], o);
    img.animate([{ transform: fromTf }, { transform: toTf }], o);
  }
  // how much of the tile's photo shows: its solid text cover hides part of it (and slides on hover)
  function tileClip(t, imgR) {
    var tr = t.getBoundingClientRect(), cs = getComputedStyle(t, "::before");
    var w = parseFloat(cs.width), l = parseFloat(cs.left), tx = 0;
    if (!(w > 0) || isNaN(l)) return "inset(0px 0px 0px 0px)";
    if (cs.transform && cs.transform !== "none") tx = new DOMMatrixReadOnly(cs.transform).m41;
    var cl = tr.left + t.clientLeft + l + tx, cr = cl + w, L = 0, R = 0;
    if (cl <= imgR.left + 1 && cr > imgR.left) L = Math.min(imgR.width, cr - imgR.left);          // cover on the left
    else if (cr >= imgR.right - 1 && cl < imgR.right) R = Math.min(imgR.width, imgR.right - cl);  // cover on the right
    return "inset(0px " + Math.max(0, R) + "px 0px " + Math.max(0, L) + "px)";
  }
  function tileImgTf(t) { var img = t.querySelector(".wk-img img"); var v = img && getComputedStyle(img).transform; return v && v !== "none" ? v : "none"; }
  function clearGhosts() { ghosts.forEach(function (g) { g.remove(); }); ghosts = []; }

  // the matching pieces of a tile and of the open card
  function pieces(t) {
    var inner = scroller.querySelector(".wx-in");
    return [
      [t.querySelector(".wk-co"), inner && inner.querySelector(".wk-co")],
      [t.querySelector("h4"), scroller.querySelector(".wx-title")],
      [t.querySelector(".wk-subt"), scroller.querySelector(".wx-sub")]
    ].filter(function (p) { return p[0] && p[1]; });
  }
  // what the tile shows that the card does not (its one-line summary, stats and arrow): fades out, or back in
  function extras(t) { return Array.prototype.slice.call(t.querySelectorAll(".wk-sum, .wk-stats, .go")); }

  function show(t, instant) {
    if (busy || cur) return;
    busy = true; cur = t;
    var inner = build(t);
    dlg.showModal(); scroller.scrollTop = 0;
    if (window.__lenis) window.__lenis.stop();
    if (instant) { busy = false; return; }
    var to = panel.getBoundingClientRect(), from = t.getBoundingClientRect();
    var o0 = origin(from), o1 = origin(to);
    // measure everything at both ends before anything moves
    var pairs = pieces(t).map(function (p) { return [p[0], rel(p[0].getBoundingClientRect(), o0), p[1], rel(p[1].getBoundingClientRect(), o1)]; });
    var timg = t.querySelector(".wk-img img"), hero = scroller.querySelector(".wx-hero");
    var photo = timg && hero ? [timg, rel(timg.getBoundingClientRect(), o0), tileClip(t, timg.getBoundingClientRect()), tileImgTf(t), rel(hero.getBoundingClientRect(), o1)] : null;
    var ex = extras(t).map(function (el) { return [el, rel(el.getBoundingClientRect(), o0)]; });

    scroller.style.opacity = "0";                    // the real card shows once the stand-ins have landed on it
    panel.animate([box(from), box(to)], { duration: T_OPEN, easing: EASE }).onfinish = function () {
      scroller.style.opacity = ""; clearGhosts(); busy = false;
      var more = inner.querySelector(".wk-more");
      if (more) more.animate([{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], { duration: 320, easing: "cubic-bezier(.2,.8,.2,1)" });
    };
    dim.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 360, easing: "ease-out" });
    if (photo) photoGhost(photo[0], photo[1], photo[2], photo[3], photo[4], "inset(0px 0px 0px 0px)", "none", T_OPEN);
    pairs.forEach(function (p) { morphText(p[0], p[1], p[2], p[3], T_OPEN); });
    ex.forEach(function (e) {
      textGhost(e[0], e[1]).animate([{ opacity: 1 }, { opacity: 0 }], { duration: 110, easing: "ease-out", fill: "both" });
    });
    closeBtn.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: T_OPEN - 200, fill: "backwards" });
  }
  function hide() {
    if (!cur || busy) return;
    busy = true;
    var t = cur;
    function done() {
      restore(t); dlg.close(); scroller.innerHTML = ""; clearGhosts(); scroller.style.opacity = "";
      panel.getAnimations().forEach(function (a) { a.cancel(); });
      if (window.__lenis) window.__lenis.start();
      cur = null; busy = false;
      t.querySelector("h4 button").focus({ preventScroll: true });
    }
    var from = panel.getBoundingClientRect(), to = t.getBoundingClientRect();
    var o0 = origin(from), o1 = origin(to);
    var pairs = pieces(t).map(function (p) { return [p[1], rel(p[1].getBoundingClientRect(), o0), p[0], rel(p[0].getBoundingClientRect(), o1)]; });
    var timg = t.querySelector(".wk-img img"), hero = scroller.querySelector(".wx-hero img");
    var photo = timg && hero ? [hero, rel(hero.parentNode.getBoundingClientRect(), o0), hero.style.transform || "none", rel(timg.getBoundingClientRect(), o1), tileClip(t, timg.getBoundingClientRect()), tileImgTf(t)] : null;
    var ex = extras(t).map(function (el) { return [el, rel(el.getBoundingClientRect(), o1)]; });

    // the card's own copy hands over to the stand-ins at once (they start exactly on top of it), and its
    // longer text and photos fade out
    var more = scroller.querySelector(".wk-more");
    if (more) more.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, fill: "forwards" });
    closeBtn.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, fill: "forwards" });
    dim.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 380, easing: "ease-in", fill: "forwards" });
    if (photo) photoGhost(photo[0], photo[1], "inset(0px 0px 0px 0px)", photo[2], photo[3], photo[4], photo[5], T_CLOSE);
    pairs.forEach(function (p) { morphText(p[0], p[1], p[2], p[3], T_CLOSE); });
    ex.forEach(function (e) {
      textGhost(e[0], e[1]).animate([{ opacity: 0 }, { opacity: 0, offset: .6 }, { opacity: 1 }], { duration: T_CLOSE, easing: "ease-in", fill: "both" });
    });
    pieces(t).forEach(function (p) { p[1].style.visibility = "hidden"; });
    var heroBox = scroller.querySelector(".wx-hero"); if (heroBox && photo) heroBox.style.visibility = "hidden";
    panel.animate([box(from), box(to)], { duration: T_CLOSE, easing: EASE, fill: "forwards" })
      .onfinish = function () { closeBtn.getAnimations().forEach(function (a) { a.cancel(); }); dim.getAnimations().forEach(function (a) { a.cancel(); }); done(); };
  }
  // the panel is a history entry, so Back (or a swipe back on a phone) closes it instead of leaving the page
  function requestClose() { if (history.state && history.state.wx) history.back(); else hide(); }
  function open(t, instant) {
    if (busy || cur) return;
    history.pushState({ wx: t.id }, "", "#" + t.id);
    show(t, instant);
  }
  // parallax: when the card scrolls, its photo moves at half speed, so the text box below slides up over it
  scroller.addEventListener("scroll", function () {
    var img = scroller.querySelector(".wx-hero img");
    if (img) img.style.transform = "translate3d(0," + (scroller.scrollTop * 0.5).toFixed(1) + "px,0)";
  }, { passive: true });
  window.addEventListener("popstate", function () { if (cur) hide(); });
  tiles.forEach(function (t) { t.querySelector("h4 button").addEventListener("click", function () { open(t); }); });
  closeBtn.addEventListener("click", requestClose);
  dim.addEventListener("click", requestClose);                  // clicking the dimmed page around the card closes it
  dlg.addEventListener("cancel", function (e) { e.preventDefault(); requestClose(); });
  // a link to #work-<project> opens that project
  var deep = location.hash && document.getElementById(location.hash.slice(1));
  if (deep && deep.classList.contains("wk")) {
    history.replaceState(null, "", location.pathname + location.search);
    open(deep, true);
  }
})();
