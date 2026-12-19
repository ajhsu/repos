// Lightweight, cookieless first-party behavior tracker.
// Sends anonymous counts (views, clicks, scroll milestones, section reach, dwell time)
// to same-origin POST /e. Uses no cookies, no storage, and no third-party domains.
(() => {
  try {
    if (navigator.webdriver) return;
    if (!document.currentScript) return;

    const hex = () => {
      if (crypto && crypto.getRandomValues) {
        const b = new Uint8Array(4);
        crypto.getRandomValues(b);
        return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
      }
      return Math.floor(Math.random() * 0xffffffff).toString(16).padStart(8, "0");
    };

    const vid = hex();
    const path = (location.pathname.toLowerCase().replace(/\/+$/, "") || "/").slice(0, 128);
    const params = new URLSearchParams(location.search);
    const utm = {
      s: (params.get("utm_source") || "").slice(0, 64),
      m: (params.get("utm_medium") || "").slice(0, 64),
      c: (params.get("utm_campaign") || "").slice(0, 64),
    };

    let ref = "direct";
    if (document.referrer) {
      try {
        const r = new URL(document.referrer);
        if (r.hostname && r.hostname !== location.hostname) {
          ref = r.hostname.replace(/^www\./, "").slice(0, 80);
        }
      } catch {}
    }

    const vw = Math.round(window.innerWidth / 50) * 50;
    const cs = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";

    // Active visible dwell time only (ignores time spent in background tabs).
    let activeMs = 0;
    let visibleSince = document.visibilityState === "visible" ? performance.now() : null;
    const elapsed = () => {
      const now = performance.now();
      const total = activeMs + (visibleSince !== null ? Math.max(0, now - visibleSince) : 0);
      return Math.round(total / 100) / 10;
    };

    const currentScrollPct = () => {
      const h = Math.max(document.documentElement.scrollHeight, 1);
      return Math.max(0, Math.min(100, Math.round(((window.scrollY + window.innerHeight) / h) * 100)));
    };

    let maxScroll = currentScrollPct();
    let queue = [];
    let flushTimer = null;

    const send = (items) => {
      if (!items.length) return;
      const body = JSON.stringify({ vid, path, ref, utm, vw, cs, events: items });
      if (navigator.sendBeacon && navigator.sendBeacon("/e", body)) return;
      fetch("/e", { method: "POST", body, keepalive: true, credentials: "omit" }).catch(() => {});
    };

    const flush = () => {
      if (flushTimer) {
        clearTimeout(flushTimer);
        flushTimer = null;
      }
      if (!queue.length) return;
      const batch = queue;
      queue = [];
      send(batch);
    };

    const enqueue = (ev, immediate) => {
      queue.push({ ...ev, e: elapsed(), sp: maxScroll });
      if (immediate || queue.length >= 15) {
        flush();
      } else if (!flushTimer) {
        flushTimer = setTimeout(flush, 3000);
      }
    };

    // 1. Page view (sent immediately).
    enqueue({ t: "view" }, true);

    // 2. Clicks (left click and middle-click).
    const onClick = (e) => {
      if (e.type === "auxclick" && e.button !== 1) return;
      const el = e.target && e.target.closest ? e.target.closest("[data-track-target]") : null;
      if (!el) return;
      enqueue(
        {
          t: "click",
          target: el.getAttribute("data-track-target") || "",
          placement: el.getAttribute("data-track-placement") || "",
          detail: el.getAttribute("data-track-detail") || "",
        },
        true,
      );
    };
    document.addEventListener("click", onClick, true);
    document.addEventListener("auxclick", onClick, true);

    // 3. Scroll depth milestones (only after real scrolling).
    const milestones = [25, 50, 75, 100];
    const hitMilestones = new Set();
    let scrollTick = false;
    window.addEventListener(
      "scroll",
      () => {
        if (scrollTick) return;
        scrollTick = true;
        requestAnimationFrame(() => {
          scrollTick = false;
          const pct = currentScrollPct();
          if (pct > maxScroll) maxScroll = pct;
          for (const m of milestones) {
            if (pct >= m && !hitMilestones.has(m)) {
              hitMilestones.add(m);
              enqueue({ t: "scroll", target: String(m) }, false);
            }
          }
        });
      },
      { passive: true },
    );

    // 4. Section visibility (handles both short and very tall sections).
    if ("IntersectionObserver" in window) {
      const seenSections = new Set();
      const io = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            const id = entry.target.getAttribute("data-track-section") || entry.target.id;
            if (!id || seenSections.has(id)) continue;
            seenSections.add(id);
            io.unobserve(entry.target);
            enqueue({ t: "section", target: id }, false);
          }
        },
        { rootMargin: "0px 0px -25% 0px", threshold: 0 },
      );
      for (const el of document.querySelectorAll("[data-track-section]")) {
        io.observe(el);
      }
    }

    // 5. FAQ opens (for <details data-track-faq="...">).
    const openedFaqs = new Set();
    for (const d of document.querySelectorAll("details[data-track-faq]")) {
      d.addEventListener("toggle", () => {
        if (!d.open) return;
        const slug = d.getAttribute("data-track-faq");
        if (!slug || openedFaqs.has(slug)) return;
        openedFaqs.add(slug);
        enqueue({ t: "faq", target: slug }, false);
      });
    }

    // 6. Demo motion toggle buttons (data-track-motion="...").
    for (const btn of document.querySelectorAll("[data-track-motion]")) {
      btn.addEventListener("click", () => {
        const name = btn.getAttribute("data-track-motion") || "";
        queueMicrotask(() => {
          const state = (btn.textContent || "").trim().toLowerCase() === "play" ? "pause" : "play";
          enqueue({ t: "motion", target: name, detail: state }, false);
        });
      });
    }

    // 7. Dwell time & final leave flush.
    let lastLeaveElapsed = -1;
    const emitLeave = () => {
      const now = performance.now();
      if (visibleSince !== null) {
        activeMs += Math.max(0, now - visibleSince);
        visibleSince = null;
      }
      const el = elapsed();
      if (el !== lastLeaveElapsed) {
        lastLeaveElapsed = el;
        queue.push({ t: "leave", e: el, sp: maxScroll });
      }
      flush();
    };

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") {
        emitLeave();
      } else {
        visibleSince = performance.now();
      }
    });
    window.addEventListener("pagehide", emitLeave);
  } catch {}
})();
