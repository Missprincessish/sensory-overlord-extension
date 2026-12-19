// Sensory Overlord panel guide: one step per control, "this button does this".
// Shows by itself the first time the panel opens. "Show the guide" at the bottom brings it back any time.
(() => {
  const STEPS = [
    { title: "Welcome, Overlord.", text: "This panel is your control room for fighting overstimulating web pages. This quick guide shows what each button does. Every switch is off until you turn it on, and you can turn anything off again at any time." },
    { el: "#rowMaster", title: "The big ON/OFF", text: "This turns everything off at once, and pages go right back to normal. Your choices are saved for when you turn it back on. You can also double-click the shield in your toolbar: full color means on, grayed means off. One click opens this panel." },
    { el: ".seg", title: "Page colors", text: "Normal leaves the page alone. Paper makes white pages softer and warmer. Dark turns white pages a soft gray, never pitch black, and pictures keep their real colors." },
    { el: "#rowGentle", title: "Gentle gray", text: "Prefer the soft gray look from Google Docs everywhere? Turn this on. White pages turn soft gray, black letters stay black, and pages that are already dark are left alone." },
    { el: "#rowText", title: "Bigger text", text: "Slide to make the words bigger on any website, for days when your eyes need it. Pictures stay the same size." },
    { el: "#rowDys", title: "Dyslexia font", text: "Switches the letters to OpenDyslexic and adds space between letters, words and lines." },
    { el: "#rowMotion", title: "Stop flashing and motion", text: "Freezes blinking, sliding and moving pictures, and stops videos from playing by themselves." },
    { el: "#rowCover", title: "Cover moving things", text: "Puts a calm block over moving ads and videos. Tap a block to see what's under it." },
    { el: "#rowSwap", title: "Swap colors that bother me", text: "Pick a color that upsets you and a calm color to use instead. Close shades get swapped too." },
    { el: "#rowLabels", title: "Color labels", text: "Point at anything to see its color in words, like \"dark green\". Turn on hex codes to also see the exact color code. This helps if you're color-blind. Labels never cover a box you're typing in." },
    { el: "#tldr", title: "TLDR in plain words", text: "One click explains the whole page, part by part, in easy words, with hard words explained. It's great for research papers." },
    { el: "#rowRead", title: "Read aloud", text: "Reads the words you selected out loud, or the whole page if nothing is selected. Stop reading ends it." },
    { el: "#rowSave", title: "Save this page", text: "Saves the link with the date and website, plus the main points if you made a TLDR. Find them all in My saved pages." },
    { el: "#reqForm", title: "Request A Website", text: "Does a website still look wonky? Type it and press Send. Websites get hand-tuned one at a time." },
    { el: "#rowCount", title: "Count my use", text: "An anonymous count of how many people use Sensory Overlord. It never sends your pages, links, words or name. You can turn it off here." },
    { el: "#showGuide", title: "That's everything", text: "If you want this guide again, it's right here at the bottom of the panel." },
  ];
  const $ = s => document.querySelector(s);
  const tour = $("#tour"), spot = $("#tourSpot"), card = $("#tourCard");
  let i = 0;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  function place() {
    const s = STEPS[i];
    $("#tourStep").textContent = `Step ${i + 1} of ${STEPS.length}`;
    $("#tourTitle").textContent = s.title;
    $("#tourText").textContent = s.text;
    $("#tourBack").hidden = i === 0;
    $("#tourSkip").hidden = i === STEPS.length - 1;
    $("#tourNext").textContent = i === STEPS.length - 1 ? "OK, got it" : i === 0 ? "Show me" : "Next";
    const target = s.el && document.querySelector(s.el);
    if (!target) {
      spot.className = "none"; Object.assign(spot.style, { left: "50%", top: "30%", width: "0px", height: "0px" });
      card.style.top = "120px"; card.style.bottom = ""; return;
    }
    spot.className = "";
    target.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "instant" });
    const r = target.getBoundingClientRect(), pad = 6;
    Object.assign(spot.style, { left: r.left - pad + "px", top: r.top - pad + "px", width: r.width + pad * 2 + "px", height: r.height + pad * 2 + "px" });
    // card goes below the highlighted control, or above it when there's no room
    const below = r.bottom + 14, h = card.offsetHeight || 170;
    if (below + h < innerHeight) { card.style.top = below + "px"; card.style.bottom = ""; }
    else { card.style.top = Math.max(8, r.top - 14 - h) + "px"; card.style.bottom = ""; }
    requestAnimationFrame(() => { // second pass now the card's real height is known
      const h2 = card.offsetHeight;
      if (r.bottom + 14 + h2 >= innerHeight) card.style.top = Math.max(8, r.top - 14 - h2) + "px";
    });
  }
  function open() { i = 0; tour.hidden = false; place(); $("#tourNext").focus(); }
  function close() { tour.hidden = true; chrome.storage.local.set({ guideSeen: true }); scrollTo(0, 0); $("#showGuide").focus(); }
  $("#tourNext").onclick = () => { if (i === STEPS.length - 1) close(); else { i++; place(); } };
  $("#tourBack").onclick = () => { if (i > 0) { i--; place(); } };
  $("#tourSkip").onclick = close;
  $("#showGuide").onclick = open;
  addEventListener("keydown", e => {
    if (tour.hidden) return;
    if (e.key === "Escape") close();
    else if (e.key === "ArrowRight") $("#tourNext").click();
    else if (e.key === "ArrowLeft") $("#tourBack").click();
  });
  addEventListener("resize", () => { if (!tour.hidden) place(); });
  $("#ver").textContent = "v" + chrome.runtime.getManifest().version;
  chrome.storage.local.get({ guideSeen: false }, v => { if (!v.guideSeen) setTimeout(open, 250); });
  window.__soGuide = { open, close, steps: STEPS.length };
})();
