// Sensory Overlord — runs inside every web page (top frame only).
// Every feature reads its switch from chrome.storage.sync and can be turned off without reloading.
(() => {
  // Skip if a live copy is already running; an old copy from before an extension reload doesn't count.
  try { if (window.__sensoryOverlord && window.__sensoryOverlord.id) return; } catch {}
  window.__sensoryOverlord = chrome.runtime;

  const DEFAULTS = {
    motion: false, cover: false, textSize: 100, mode: "off", gentle: false, dyslexia: false,
    colorSwap: false, swaps: [], labels: false, hex: false, analytics: true, on: true,
  };
  // R = what the person chose. S = what is actually used: everything off while the big ON/OFF switch is off,
  // but R stays saved so turning it back on brings their choices back.
  let R = { ...DEFAULTS };
  let S = { ...DEFAULTS };
  const effective = () => (R.on === false ? { ...DEFAULTS, on: false, swaps: R.swaps } : R);
  const host = location.hostname;
  const site = typeof SO_siteFor !== "undefined" ? SO_siteFor(location.href) : undefined;
  const isDocs = host === "docs.google.com" && location.pathname.startsWith("/document/");
  const $ = (tag, props = {}) => Object.assign(document.createElement(tag), props);
  const root = () => document.documentElement;

  // Builds our own generated filter markup with DOM calls. Pages with Trusted Types (Google Sheets, Slides) refuse innerHTML.
  function buildSvg(parent, markup) {
    const NS = "http://www.w3.org/2000/svg", stack = [parent];
    for (const t of markup.match(/<\/?[^>]+>/g) || []) {
      if (t.startsWith("</")) { stack.pop(); continue; }
      const el = document.createElementNS(NS, t.match(/^<([\w:-]+)/)[1]);
      for (const m of t.matchAll(/([\w:-]+)="([^"]*)"/g)) el.setAttribute(m[1], m[2]);
      stack[stack.length - 1].appendChild(el);
      if (!t.endsWith("/>")) stack.push(el);
    }
  }
  // ---------- shared: one style tag per feature ----------
  function setStyle(id, css) {
    let el = document.getElementById(id);
    if (!css) { el && el.remove(); return; }
    if (!el) { el = $("style", { id }); (document.head || root()).appendChild(el); }
    if (el.textContent !== css) el.textContent = css;
  }
  function whenRoot(fn) {
    if (root()) return fn();
    const t = setInterval(() => { if (root()) { clearInterval(t); fn(); } }, 5);
  }

  // ---------- "labels never block text boxes" ----------
  function textBoxRects() {
    const out = [];
    const a = document.activeElement;
    const list = [...document.querySelectorAll("input:not([type=hidden]):not([type=checkbox]):not([type=radio]),textarea,[contenteditable=''],[contenteditable=true],[role=textbox]")];
    if (a && !list.includes(a) && (a.isContentEditable || /^(INPUT|TEXTAREA)$/.test(a.tagName))) list.push(a);
    for (const el of list.slice(0, 300)) {
      const r = el.getBoundingClientRect();
      if (r.width > 2 && r.height > 2 && r.bottom > 0 && r.top < innerHeight) out.push(r);
    }
    return out;
  }
  const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  // Moves a box (x,y,w,h) so it does not sit on any text box. Tries right, left, below, above.
  function placeAwayFromTextBoxes(x, y, w, h) {
    const boxes = textBoxRects();
    const tries = [[x, y], [x - w - 28, y], [x, y + 28], [x, y - h - 28], [x - w - 28, y - h - 28]];
    for (const [tx, ty] of tries) {
      const r = { left: tx, top: ty, right: tx + w, bottom: ty + h };
      if (!boxes.some(b => overlaps(r, b))) return clampToView(tx, ty, w, h);
    }
    // Every spot touches a text box: go to the corner farthest from the nearest one.
    return clampToView(innerWidth - w - 8, 8, w, h);
  }
  const clampToView = (x, y, w, h) => [Math.max(4, Math.min(innerWidth - w - 4, x)), Math.max(4, Math.min(innerHeight - h - 4, y))];

  // ---------- 1. Stop flashing and motion ----------
  const frozen = new Map(); // img -> canvas
  function applyMotion() {
    if (!S.motion) {
      setStyle("so-motion", "");
      for (const [img, cv] of frozen) { cv.remove(); img.style.removeProperty("display"); img.removeAttribute("data-so-hid"); }
      frozen.clear();
      return;
    }
    setStyle("so-motion", `*,*::before,*::after{animation-duration:0s!important;animation-delay:0s!important;animation-iteration-count:1!important;transition:none!important;scroll-behavior:auto!important;caret-color:auto}
marquee{display:none!important}`);
    for (const v of document.querySelectorAll("video")) {
      if (v.autoplay || (!v.paused && v.muted)) { v.autoplay = false; v.pause(); }
    }
    for (const img of document.querySelectorAll("img")) freezeGif(img);
  }
  function freezeGif(img) {
    if (frozen.has(img) || !/\.gif(\?|#|$)/i.test(img.currentSrc || img.src)) return;
    const go = () => {
      if (!img.naturalWidth || frozen.has(img)) return;
      const cv = $("canvas", { width: img.naturalWidth, height: img.naturalHeight, className: img.className });
      cv.getContext("2d").drawImage(img, 0, 0);
      const cs = getComputedStyle(img);
      cv.style.cssText = `width:${img.width || cs.width}px;height:${img.height || cs.height}px;display:${cs.display === "inline" ? "inline-block" : cs.display};`;
      cv.title = img.alt || "";
      cv.setAttribute("data-so-frozen", ""); img.setAttribute("data-so-hid", "");
      img.after(cv); img.style.setProperty("display", "none", "important");
      frozen.set(img, cv);
    };
    img.complete ? go() : img.addEventListener("load", go, { once: true });
  }

  // ---------- 2. Cover video ads and moving things with calm blocks ----------
  const AD = /doubleclick|googlesyndication|adservice|amazon-adsystem|adnxs|taboola|outbrain|criteo|moatads|teads|adsrvr|pubmatic|rubiconproject/i;
  const covers = new Map(); // element -> block
  const shown = new WeakSet(); // user tapped "show"
  let coverLayer = null;
  function isMoving(el) {
    if (el.tagName === "VIDEO") return !el.controls || el.autoplay || el.muted || el.loop;
    if (el.tagName === "IFRAME") return AD.test(el.src || "") || /^(google_ads|aswift)/.test(el.id || "");
    if (el.tagName === "IMG") return /\.gif(\?|#|$)/i.test(el.currentSrc || el.src);
    return el.matches("ins.adsbygoogle,[id^=div-gpt-ad],[data-ad-slot],[data-google-query-id]");
  }
  function applyCover() {
    if (!S.cover) { coverLayer && coverLayer.remove(); coverLayer = null; covers.clear(); return; }
    if (!coverLayer) {
      coverLayer = $("div", { id: "so-cover-layer" });
      coverLayer.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:2147483600;";
      root().appendChild(coverLayer);
    }
    for (const el of document.querySelectorAll("video,iframe,img,ins.adsbygoogle,[id^=div-gpt-ad],[data-ad-slot],[data-google-query-id]")) {
      if (covers.has(el) || shown.has(el) || !isMoving(el)) continue;
      if (el.querySelector && el.querySelector("input,textarea,[contenteditable]")) continue; // never cover text boxes
      const b = $("button", { className: "so-cover", type: "button", textContent: "Calm block — tap to show" });
      b.style.cssText = "position:fixed;pointer-events:auto;border:0;border-radius:10px;background:#3b4a45;color:#e6ece9;font:600 13px/1.3 system-ui,sans-serif;cursor:pointer;display:none;align-items:center;justify-content:center;text-align:center;padding:6px;";
      b.addEventListener("click", e => { e.preventDefault(); e.stopPropagation(); shown.add(el); b.remove(); covers.delete(el); });
      coverLayer.appendChild(b); covers.set(el, b);
    }
    positionCovers();
  }
  let coverRaf = 0;
  function positionCovers() {
    if (coverRaf) return;
    coverRaf = requestAnimationFrame(() => {
      coverRaf = 0;
      for (const [el, b] of covers) {
        if (!el.isConnected) { b.remove(); covers.delete(el); continue; }
        const r = el.getBoundingClientRect();
        const visible = r.width > 24 && r.height > 24 && r.bottom > 0 && r.top < innerHeight;
        b.style.display = visible ? "flex" : "none";
        if (visible) Object.assign(b.style, { left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px" });
      }
    });
  }
  addEventListener("scroll", () => S.cover && positionCovers(), { passive: true, capture: true });
  addEventListener("resize", () => S.cover && positionCovers(), { passive: true });

  // ---------- 3. Bigger text ----------
  const scaled = new WeakMap(); // element -> original inline font-size
  const scaledList = new Set();
  function applyTextSize() {
    const k = (S.textSize || 100) / 100;
    for (const el of scaledList) { el.style.setProperty("font-size", scaled.get(el) || ""); if (!scaled.get(el)) el.style.removeProperty("font-size"); el.removeAttribute("data-so-fs"); }
    scaledList.clear();
    if (k === 1 || !document.body) return;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT);
    const todo = [];
    for (let el = walker.currentNode; el; el = walker.nextNode()) {
      if (el.closest("#so-tldr,#so-label,#so-cover-layer")) continue;
      const hasText = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
      if (hasText || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(el.tagName)) todo.push([el, parseFloat(getComputedStyle(el).fontSize)]);
    }
    for (const [el, px] of todo) {
      if (!px) continue;
      scaled.set(el, el.style.getPropertyValue("font-size")); scaledList.add(el);
      el.setAttribute("data-so-fs", scaled.get(el));
      el.style.setProperty("font-size", (px * k).toFixed(1) + "px", "important");
    }
  }

  // ---------- 4. Dark mode / Paper mode ----------
  // Every website gets a normal Dark and Paper mode. Websites Angie tuned by hand (sites.js, e.g. Google Docs V1.2)
  // use her tuned filter instead.
  const genericCss = want => SO_MODES.css(want); // shared with the early CSS files (src/modes.js)
  // Find big parts of the page that are already dark, so Dark mode leaves them dark instead of turning them light.
  function markDarkParts(scope) {
    if (!(S.mode === "dark" && !lookFor("dark")) || !document.body) return;
    const list = scope && scope !== document.body ? [scope, ...scope.querySelectorAll("*")] : document.body.querySelectorAll("*");
    let n = 0;
    for (const el of list) {
      if (++n > 6000) break;
      if (el.id && el.id.startsWith("so-")) continue;
      const c = parseRgb(getComputedStyle(el).backgroundColor);
      if (!c || c[0] * .299 + c[1] * .587 + c[2] * .114 > 70) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 60 || r.height < 24) continue;
      if (el.parentElement && el.parentElement.closest("[data-so-keep]")) continue;
      el.setAttribute("data-so-keep", "");
    }
  }
  function unmarkDarkParts() { for (const el of document.querySelectorAll("[data-so-keep]")) el.removeAttribute("data-so-keep"); }

  // "Gentle gray on every white page": Angie's V1.2 Google Docs look, used on any page that is white.
  // A page counts as white if its page background is light (or not set, which browsers show as white).
  function pageIsWhite() {
    if (!document.body) return true;
    const ours = document.getElementById("so-mode"); // look past our own page colors
    if (ours && ours.sheet) ours.sheet.disabled = true;
    let white = true;
    for (const el of [document.body, root()]) {
      const c = parseRgb(getComputedStyle(el).backgroundColor);
      if (c) { white = c[0] * .299 + c[1] * .587 + c[2] * .114 > 200; break; }
    }
    if (ours && ours.sheet) ours.sheet.disabled = false;
    return white;
  }
  function lookFor(want) {
    if (site) return site;
    if (S.gentle && want !== "off" && pageIsWhite()) return SO_SITES.find(s => s.id === "docs");
    return null;
  }

  function applyMode() {
    const want = S.mode === "dark" || S.mode === "paper" ? S.mode : "off";
    const look = lookFor(want);
    if (want !== "dark" || look) unmarkDarkParts(); else markDarkParts();
    const old = document.getElementById("so-filter-svg");
    if (want === "off" || !look) old && old.remove();
    // From here on this script's own style is in charge; switch off the early CSS that covered the first paint.
    whenRoot(() => root().classList.add("so-early-off"));
    if (want === "off") { setStyle("so-mode", ""); return; }
    if (!look) { whenRoot(() => setStyle("so-mode", genericCss(want))); return; }
    whenRoot(() => {
      let svg = document.getElementById("so-filter-svg");
      if (!svg || svg.dataset.mode !== want) {
        svg && svg.remove();
        svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.id = "so-filter-svg"; svg.dataset.mode = want;
        svg.setAttribute("aria-hidden", "true");
        svg.style.cssText = "position:absolute;width:0;height:0;overflow:hidden";
        buildSvg(svg, look[want]); // no innerHTML: Sheets and Slides block it (Trusted Types)
        root().appendChild(svg);
      }
      // Filter <body>. Our own panels live outside <body> (directly in <html>), so they keep their real colors.
      // The bit of page outside <body> gets the same gray the filter turns white into.
      const edge = want === "dark" ? "#bfbfbf" : "#dfdfdf";
      setStyle("so-mode", `body{filter:url(#so-${want})!important}html{background:${edge}!important}`);
    });
  }

  // ---------- 5. Trigger colors -> calming colors ----------
  const swapped = new Map(); // element -> {prop: original inline}
  const hex2rgb = h => { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  const parseRgb = s => { const m = s && s.match(/rgba?\(([\d.]+)[, ]+([\d.]+)[, ]+([\d.]+)(?:[, /]+([\d.]+))?/); return m && (m[4] === undefined || +m[4] > 0.05) ? [+m[1], +m[2], +m[3]] : null; };
  const dist = (a, b) => Math.hypot(a[0] - b[0], (a[1] - b[1]) * 1.2, a[2] - b[2]);
  function applySwap(scope) {
    if (!S.colorSwap || !S.swaps.length) {
      for (const [el, o] of swapped) { for (const p in o) o[p] ? el.style.setProperty(p, o[p]) : el.style.removeProperty(p); el.removeAttribute("data-so-swap"); }
      swapped.clear(); return;
    }
    const rules = S.swaps.filter(s => s.from && s.to).map(s => ({ from: hex2rgb(s.from), to: s.to }));
    const base = scope && scope.nodeType === 1 ? scope : document.body;
    if (!base) return;
    const els = [base, ...base.querySelectorAll("*")];
    for (const el of els.slice(0, 6000)) {
      if (el.closest && el.closest("#so-tldr,#so-label,#so-cover-layer")) continue;
      const cs = getComputedStyle(el);
      for (const [prop, val] of [["color", cs.color], ["background-color", cs.backgroundColor], ["border-color", cs.borderTopColor], ["fill", cs.fill]]) {
        const rgb = parseRgb(val); if (!rgb) continue;
        const hit = rules.find(r => dist(rgb, r.from) < 70);
        if (!hit) continue;
        const o = swapped.get(el) || {}; if (!(prop in o)) o[prop] = el.style.getPropertyValue(prop);
        swapped.set(el, o); el.setAttribute("data-so-swap", JSON.stringify(o));
        el.style.setProperty(prop, hit.to, "important");
      }
    }
  }

  // ---------- 6. Color labels (+ hex codes) ----------
  function colorName([r, g, b]) {
    const mx = Math.max(r, g, b) / 255, mn = Math.min(r, g, b) / 255, l = (mx + mn) / 2, d = mx - mn;
    const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
    let h = 0;
    if (d) { const R = r / 255, G = g / 255, B = b / 255; h = mx === R ? 60 * (((G - B) / d) % 6) : mx === G ? 60 * ((B - R) / d + 2) : 60 * ((R - G) / d + 4); }
    if (h < 0) h += 360;
    if (s < 0.12 || d < 0.06) return l > 0.93 ? "white" : l < 0.1 ? "black" : l > 0.7 ? "light gray" : l < 0.35 ? "dark gray" : "gray";
    let n = h < 12 ? "red" : h < 40 ? "orange" : h < 65 ? "yellow" : h < 160 ? "green" : h < 190 ? "teal" : h < 250 ? "blue" : h < 285 ? "purple" : h < 335 ? "pink" : "red";
    if (n === "orange" && l < 0.4) n = "brown";
    if (n === "yellow" && l < 0.35) n = "olive";
    if (n === "blue" && h < 205 && l > 0.6) n = "sky blue";
    return (l < 0.3 ? "dark " : l > 0.75 ? "light " : "") + n;
  }
  const toHex = c => "#" + c.map(v => Math.round(v).toString(16).padStart(2, "0")).join("").toUpperCase();
  function colorAt(x, y, el) {
    if (el && el.tagName === "CANVAS") {
      try { const r = el.getBoundingClientRect(), sx = el.width / r.width, sy = el.height / r.height;
        const p = el.getContext("2d").getImageData((x - r.left) * sx, (y - r.top) * sy, 1, 1).data; if (p[3]) return [p[0], p[1], p[2]]; } catch { /* drawn by another site */ }
    }
    if (el && el.tagName === "IMG") return null;
    for (let e = el; e && e !== document; e = e.parentElement) {
      const bg = parseRgb(getComputedStyle(e).backgroundColor);
      if (bg) return bg;
    }
    return [255, 255, 255];
  }
  let labelEl = null, labelRaf = 0;
  function onLabelMove(e) {
    if (labelRaf) return;
    labelRaf = requestAnimationFrame(() => {
      labelRaf = 0;
      const el = document.elementFromPoint(e.clientX, e.clientY);
      if (!el || el.closest("#so-label,#so-tldr")) return;
      const txt = el.childNodes && [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
      const bg = colorAt(e.clientX, e.clientY, el);
      const fg = txt ? parseRgb(getComputedStyle(el).color) : null;
      if (!bg && !fg) { labelEl.style.display = "none"; return; }
      const line = (c, what) => `<span style="display:inline-block;width:12px;height:12px;border-radius:3px;background:${toHex(c)};border:1px solid #888;vertical-align:-2px;margin-right:6px"></span>${what}${colorName(c)}${S.hex ? ` <b>${toHex(c)}</b>` : ""}`;
      labelEl.innerHTML = [bg && line(bg, fg ? "Background: " : ""), fg && line(fg, "Text: ")].filter(Boolean).join("<br>");
      labelEl.style.display = "block";
      const w = labelEl.offsetWidth, h = labelEl.offsetHeight;
      const [x, y] = placeAwayFromTextBoxes(e.clientX + 18, e.clientY + 18, w, h);
      labelEl.style.left = x + "px"; labelEl.style.top = y + "px";
    });
  }
  function applyLabels() {
    if (!S.labels) { labelEl && labelEl.remove(); labelEl = null; removeEventListener("mousemove", onLabelMove, true); return; }
    if (!labelEl) {
      labelEl = $("div", { id: "so-label" });
      labelEl.style.cssText = "position:fixed;z-index:2147483646;pointer-events:none;display:none;background:#1f2524;color:#eef2f0;font:500 14px/1.5 system-ui,sans-serif;padding:6px 10px;border-radius:8px;box-shadow:0 2px 10px #0006;max-width:260px";
      root().appendChild(labelEl);
      addEventListener("mousemove", onLabelMove, true);
    }
  }

  // ---------- 7. Dyslexia font and spacing ----------
  function applyDyslexia() {
    if (!S.dyslexia) return setStyle("so-dyslexia", "");
    const u = f => chrome.runtime.getURL("fonts/" + f);
    setStyle("so-dyslexia", `@font-face{font-family:"SO OpenDyslexic";src:url("${u("OpenDyslexic-Regular.woff2")}") format("woff2");font-weight:400}
@font-face{font-family:"SO OpenDyslexic";src:url("${u("OpenDyslexic-Bold.woff2")}") format("woff2");font-weight:700}
body :not(svg):not(svg *):not(i):not(code):not(pre):not(kbd):not([class*=icon]):not([class*=Icon]):not([class*=material]):not([class*=fa-]):not([aria-hidden=true]){font-family:"SO OpenDyslexic",Verdana,sans-serif!important;letter-spacing:.05em!important;word-spacing:.16em!important}
body p,body li,body dd,body td,body blockquote{line-height:1.7!important}`);
  }

  // ---------- 8. Page text (used by TLDR and Read aloud) ----------
  // Google Docs draws text on a canvas. If its accessible copy isn't there, ask Docs for the plain-text
  // version of the same document (same site, the user's own access — nothing extra is shared).
  async function docsTextFull() {
    const t = docsText();
    if (t.trim().length > 40) return t;
    const m = location.pathname.match(/\/document\/(?:u\/\d+\/)?d\/([\w-]+)/);
    if (!m) return t;
    const r = await chrome.runtime.sendMessage({ type: "docsExport", id: m[1] }).catch(() => null);
    return r && r.text ? r.text : t;
  }
  function docsText() {
    // Google Docs draws text on a canvas but keeps an accessible copy of each line.
    const lines = [...document.querySelectorAll(".kix-canvas-tile-content svg g[role=paragraph], .kix-canvas-tile-content [aria-label]")]
      .map(g => g.getAttribute("aria-label") || [...g.querySelectorAll("[aria-label]")].map(r => r.getAttribute("aria-label")).join(" "))
      .filter(Boolean);
    if (lines.length) return lines.join("\n");
    const old = document.querySelector(".kix-appview-editor");
    return old ? old.innerText : "";
  }
  async function pageParts() {
    if (isDocs) {
      const t = await docsTextFull();
      // Split the document into parts at short heading-like lines so the TLDR explains it part by part.
      const parts = []; let cur = { heading: document.title.replace(/ - Google Docs$/, ""), text: "" };
      for (const line of t.split(/\n+/)) {
        const l = line.trim(); if (!l) continue;
        if (l.length < 70 && !/[.!?,;:]$/.test(l) && cur.text) { parts.push(cur); cur = { heading: l, text: "" }; }
        else cur.text += l + "\n";
      }
      if (cur.text.trim()) parts.push(cur);
      return parts;
    }
    const main = document.querySelector("main,article,[role=main]") || document.body;
    const parts = []; let cur = { heading: document.title, text: "" };
    const walker = document.createTreeWalker(main, NodeFilter.SHOW_ELEMENT, {
      acceptNode: el => el.closest("nav,footer,aside,script,style,noscript,#so-tldr,[aria-hidden=true]") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
    });
    for (let el = walker.nextNode(); el; el = walker.nextNode()) {
      if (/^H[1-4]$/.test(el.tagName)) { if (cur.text.trim()) parts.push(cur); cur = { heading: el.innerText.trim().slice(0, 200), text: "" }; }
      else if (/^(P|LI|BLOCKQUOTE|TD|FIGCAPTION|DD|PRE)$/.test(el.tagName) && !el.querySelector("p,li")) cur.text += el.innerText.trim() + "\n";
    }
    if (cur.text.trim()) parts.push(cur);
    if (!parts.length) parts.push({ heading: document.title, text: main.innerText.slice(0, 24000) });
    return parts;
  }

  // ---------- 9. TLDR (4th grade, part by part) ----------
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  let lastTldr = null;
  function tldrBox() {
    let box = document.getElementById("so-tldr");
    if (!box) {
      box = $("aside", { id: "so-tldr" });
      box.setAttribute("role", "dialog"); box.setAttribute("aria-label", "TLDR in plain words");
      box.style.cssText = "position:fixed;top:12px;right:12px;bottom:12px;width:min(420px,92vw);z-index:2147483647;background:#1c2120;color:#eef2f0;border-radius:14px;box-shadow:0 6px 30px #0008;font:16px/1.6 system-ui,sans-serif;display:flex;flex-direction:column;filter:none";
      root().appendChild(box);
    }
    return box;
  }
  function renderTldr(html) {
    const box = tldrBox();
    box.innerHTML = `<div style="display:flex;align-items:center;gap:8px;padding:12px 14px;border-bottom:1px solid #333b39"><b style="font-size:18px;flex:1">TLDR — plain words</b>
<button id="so-tldr-read" style="${btn}">Read aloud</button><button id="so-tldr-close" style="${btn}" aria-label="Close">✕</button></div>
<div id="so-tldr-body" style="overflow:auto;padding:14px 16px">${html}</div>`;
    box.querySelector("#so-tldr-close").onclick = () => { box.remove(); speechSynthesis.cancel(); };
    box.querySelector("#so-tldr-read").onclick = () => speak(box.querySelector("#so-tldr-body").innerText);
    const save = box.querySelector("#so-tldr-save");
    if (save) save.onclick = () => savePage(true).then(() => { save.textContent = "Saved ✓"; });
  }
  const btn = "background:#2e3a37;color:#eef2f0;border:0;border-radius:8px;padding:6px 10px;font:600 14px system-ui;cursor:pointer";
  async function runTldr() {
    renderTldr(`<p>Reading this page and putting it in plain words…</p><p style="color:#a9b5b1;font-size:14px">The page text goes to Sensory Overlord's server to be rewritten. Nothing is kept.</p>`);
    const parts = await pageParts();
    const res = await chrome.runtime.sendMessage({ type: "tldr", title: document.title, parts });
    if (!res || res.error) {
      const why = { no_text: "I couldn't find words on this page to explain.", slow_down: "Too many TLDRs in a row. Wait a minute and try again.", needs_ok: "First, Firefox needs your OK to send this page's words to be rewritten. Open the Sensory Overlord panel and press TLDR there." }[res && res.error] || "The TLDR didn't work this time. Try again in a minute.";
      renderTldr(`<p>${why}</p>`); return;
    }
    lastTldr = res;
    renderTldr(`<h3 style="margin:0 0 6px;font-size:17px">The gist</h3><p style="margin-top:0">${esc(res.gist)}</p>
${res.parts.map(p => `<h3 style="margin:16px 0 4px;font-size:16px;color:#a8d5c4">${esc(p.heading)}</h3><p style="margin:0">${esc(p.plain)}</p>`).join("")}
${res.words.length ? `<h3 style="margin:18px 0 6px;font-size:16px">Hard words, made easy</h3><ul style="padding-left:18px;margin:0">${res.words.map(w => `<li><b>${esc(w.word)}</b>: ${esc(w.meaning)}</li>`).join("")}</ul>` : ""}
${res.truncated ? `<p style="color:#a9b5b1;font-size:14px">This page is very long, so this covers the first big chunk.</p>` : ""}
<p><button id="so-tldr-save" style="${btn}">Save link + main points</button></p>`);
  }

  // ---------- 10. Read aloud ----------
  function speak(text) {
    speechSynthesis.cancel();
    const chunks = String(text).replace(/\s+/g, " ").match(/[^.!?]+[.!?]*\s*/g) || [];
    let buf = "";
    const queue = [];
    for (const c of chunks) { if ((buf + c).length > 220) { queue.push(buf); buf = ""; } buf += c; }
    if (buf.trim()) queue.push(buf);
    for (const q of queue) { const u = new SpeechSynthesisUtterance(q); u.rate = 0.95; speechSynthesis.speak(u); }
  }
  async function readAloud(what) {
    const sel = String(getSelection() || "").trim();
    if (what === "selection" || sel) return speak(sel);
    speak(isDocs ? await docsTextFull() : (await pageParts()).map(p => p.heading + ". " + p.text).join("\n"));
  }

  // ---------- 11. Save links and main points ----------
  async function savePage(withPoints) {
    const date = new Date().toISOString().slice(0, 10);
    const title = document.title || location.href;
    const points = withPoints && lastTldr ? [lastTldr.gist, ...lastTldr.parts.map(p => `${p.heading}: ${p.plain}`)] : [];
    return chrome.runtime.sendMessage({ type: "save", item: { name: `${date} — ${host} — ${title}`, date, site: host, title, url: location.href, points } });
  }

  // ---------- the big OFF: undo every change any copy of Sensory Overlord made to this page ----------
  // Changes are marked on the page itself (data-so-*), so even leftovers from an older copy (before an update
  // or reload) come off. Nothing gets stuck.
  function cleanupAll() {
    for (const el of document.querySelectorAll('style[id^="so-"],#so-cover-layer,#so-label,#so-tldr,canvas[data-so-frozen]')) el.remove();
    for (const el of document.querySelectorAll("[data-so-hid]")) { el.style.removeProperty("display"); el.removeAttribute("data-so-hid"); }
    for (const el of document.querySelectorAll("[data-so-fs]")) {
      const o = el.getAttribute("data-so-fs"); o ? el.style.setProperty("font-size", o) : el.style.removeProperty("font-size"); el.removeAttribute("data-so-fs");
    }
    for (const el of document.querySelectorAll("[data-so-swap]")) {
      let o = {}; try { o = JSON.parse(el.getAttribute("data-so-swap")) || {}; } catch {}
      for (const p in o) o[p] ? el.style.setProperty(p, o[p]) : el.style.removeProperty(p);
      el.removeAttribute("data-so-swap");
    }
    unmarkDarkParts();
    frozen.clear(); covers.clear(); swapped.clear(); scaledList.clear();
    coverLayer = null; if (labelEl) { labelEl = null; removeEventListener("mousemove", onLabelMove, true); }
    try { speechSynthesis.cancel(); } catch {}
  }

  // ---------- wiring ----------
  function applyAll() {
    applyMode(); applyMotion(); applyCover(); applyDyslexia(); applyLabels();
    if (document.body) { applyTextSize(); applySwap(); }
  }
  chrome.storage.sync.get(DEFAULTS, v => { R = { ...DEFAULTS, ...v }; S = effective(); cleanupAll(); applyAll(); });
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area !== "sync") return;
    for (const k in ch) R[k] = ch[k].newValue ?? DEFAULTS[k];
    S = effective();
    if (ch.on) { cleanupAll(); applyAll(); return; }
    if (S.on === false) return; // everything stays off until the big switch is turned back on
    if (ch.mode || ch.gentle) applyMode();
    if (ch.motion) applyMotion();
    if (ch.cover) applyCover();
    if (ch.textSize) applyTextSize();
    if (ch.dyslexia) applyDyslexia();
    if (ch.colorSwap || ch.swaps) applySwap();
    if (ch.labels || ch.hex) applyLabels();
  });
  document.addEventListener("DOMContentLoaded", () => { applyTextSize(); applySwap(); applyMotion(); applyCover(); if (S.gentle) applyMode(); markDarkParts(); });
  addEventListener("load", () => { if (S.gentle) applyMode(); markDarkParts(); });

  // New things appearing on the page get the same treatment (batched).
  let pending = new Set(), timer = 0;
  new MutationObserver(muts => {
    if (!(S.motion || S.cover || S.colorSwap || S.textSize !== 100 || (S.mode === "dark" && !site))) return;
    for (const m of muts) for (const n of m.addedNodes) if (n.nodeType === 1 && !(n.id || "").startsWith("so-")) pending.add(n);
    if (timer || !pending.size) return;
    timer = setTimeout(() => {
      timer = 0; const nodes = [...pending]; pending = new Set();
      if (S.motion) applyMotion();
      if (S.cover) applyCover();
      if (S.colorSwap) nodes.slice(0, 200).forEach(applySwap);
      if (S.textSize !== 100) applyTextSize();
      if (S.mode === "dark" && !site) nodes.slice(0, 200).forEach(markDarkParts);
    }, 400);
  }).observe(document, { childList: true, subtree: true });

  chrome.runtime.onMessage.addListener((msg, _s, reply) => {
    if (msg.type === "tldr") runTldr();
    else if (msg.type === "read") readAloud(msg.what);
    else if (msg.type === "stop") speechSynthesis.cancel();
    else if (msg.type === "savePage") { savePage(true).then(reply); return true; }
    else if (msg.type === "siteInfo") reply({ host, supported: !!site, siteName: site && site.name, version: site && site.version });
  });
})();
