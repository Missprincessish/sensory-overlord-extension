// Sensory Overlord — background worker: counting, TLDR requests, Request A Website, saved pages, right-click menu.
try { importScripts("sites.js"); } catch { /* Firefox loads sites.js as its own background script */ }
// Firefox asks people before an add-on sends data (Mozilla's data collection permissions). Chrome/Edge: always true.
const isFirefox = /Firefox\//.test(navigator.userAgent);
const dataOk = kind => isFirefox ? chrome.permissions.contains({ data_collection: [kind] }).catch(() => false) : Promise.resolve(true);
const SERVER = "https://sensory-overlord.missprincessishangie.workers.dev";
const VERSION = chrome.runtime.getManifest().version;
const browserName = () => (/Firefox\//.test(navigator.userAgent) ? "firefox" : /Edg\//.test(navigator.userAgent) ? "edge" : /Chrome\//.test(navigator.userAgent) ? "chrome" : "other");
const FEATURE_KEYS = { gentle: "gentle", motion: "motion", cover: "cover", dyslexia: "dyslexia", colorSwap: "colorSwap", labels: "labels", hex: "hex" };

// ---------- counting (installs + active days). Off switch: settings.analytics ----------
async function installId() {
  let { installId: id } = await chrome.storage.local.get("installId");
  if (!id) { id = crypto.randomUUID(); await chrome.storage.local.set({ installId: id }); }
  return id;
}
async function countingOn() {
  const { analytics } = await chrome.storage.sync.get({ analytics: true });
  return analytics !== false && await dataOk("technicalAndInteraction");
}
async function send(kind) {
  if (!(await countingOn())) return;
  const s = await chrome.storage.sync.get(null);
  const features = Object.keys(FEATURE_KEYS).filter(k => s[k]);
  if (s.mode === "dark" || s.mode === "paper") features.push(s.mode);
  if (s.textSize && s.textSize !== 100) features.push("bigText");
  const used = (await chrome.storage.local.get({ usedToday: [] })).usedToday;
  try {
    const r = await fetch(SERVER + "/v1/event", { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: await installId(), kind, version: VERSION, browser: browserName(), features: [...new Set([...features, ...used])] }) });
    if (r.ok) await chrome.storage.local.set({ usedToday: [] });
    return r.ok;
  } catch { return false; }
}
async function dailyCheck() {
  const today = new Date().toISOString().slice(0, 10);
  const { lastDay, installSent } = await chrome.storage.local.get(["lastDay", "installSent"]);
  if (!installSent && await send("install")) await chrome.storage.local.set({ installSent: true });
  if (lastDay !== today && await send("day")) await chrome.storage.local.set({ lastDay: today });
}
async function noteUse(feature) {
  const { usedToday = [] } = await chrome.storage.local.get("usedToday");
  if (!usedToday.includes(feature)) await chrome.storage.local.set({ usedToday: [...usedToday, feature] });
}

chrome.runtime.onInstalled.addListener(({ reason }) => {
  chrome.alarms.create("daily", { periodInMinutes: 60 });
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: "so-read", title: "Read aloud", contexts: ["selection", "page"] });
    chrome.contextMenus.create({ id: "so-tldr", title: "TLDR this page in plain words", contexts: ["page"] });
    chrome.contextMenus.create({ id: "so-panel", title: "Open settings", contexts: ["action"] });
    chrome.contextMenus.create({ id: "so-toggle", title: "Turn everything on or off", contexts: ["action"] });
  });
  showOnOff();
  dailyCheck();
  addToOpenTabs(reason === "update");
  syncEarlyCss();
});
// Tabs that were already open when Sensory Overlord was installed or updated get it right away, no reload needed.
// After an update, each open page also gets a small "Updated, press OK" box; OK refreshes that page so the new version is fully in.
async function addToOpenTabs(updated) {
  const version = chrome.runtime.getManifest().version;
  for (const t of await chrome.tabs.query({ url: ["http://*/*", "https://*/*"] })) {
    chrome.scripting.executeScript({ target: { tabId: t.id }, files: ["src/sites.js", "src/modes.js", "src/content.js"] })
      .then(() => updated && chrome.scripting.executeScript({ target: { tabId: t.id }, func: showUpdateBox, args: [version] }))
      .catch(() => {});
  }
}
// Runs inside the page. Its own sealed-off box (shadow DOM), so the website's styles can't mess it up.
function showUpdateBox(version) {
  if (document.getElementById("so-update")) return;
  const host = document.createElement("div"); host.id = "so-update";
  host.style.cssText = "all:initial;position:fixed;top:0;left:0;width:100vw;height:0;z-index:2147483647";
  const box = host.attachShadow({ mode: "closed" });
  box.innerHTML = `<style>
    .card{position:absolute;top:16px;left:50%;transform:translateX(-50%);width:min(380px,calc(100vw - 32px));box-sizing:border-box;
      background:#333;color:#eee;border:2px solid #3fd9b5;border-radius:14px;padding:18px 20px;box-shadow:0 10px 40px rgba(0,0,0,.5);
      font:16px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;z-index:2147483647}
    h2{margin:0 0 6px;font-size:18px;color:#3fd9b5;letter-spacing:.02em}
    p{margin:0 0 14px}
    button{font:inherit;font-weight:700;background:#3fd9b5;color:#102a24;border:0;border-radius:10px;padding:10px 22px;cursor:pointer}
    button:focus-visible{outline:3px solid #f2c14e;outline-offset:2px}
  </style>
  <div class="card" role="alertdialog" aria-labelledby="t" aria-describedby="d">
    <h2 id="t">Sensory Overlord updated</h2>
    <p id="d">Version ${version} is ready. Press OK to refresh this page so everything works.</p>
    <button type="button">OK</button>
  </div>`;
  box.querySelector("button").onclick = () => location.reload();
  document.documentElement.appendChild(host);
  box.querySelector("button").focus({ preventScroll: true });
}
chrome.runtime.onStartup.addListener(dailyCheck);

// ---------- no flash of white: paint Dark/Paper before the page shows ----------
// The browser itself adds early-dark.css / early-paper.css to every page at the very start, before anything is drawn.
// The page script then takes over (and switches the early CSS off with the so-early-off class).
// Hand-tuned sites (Google Docs) and "Gentle gray" use a page filter that only the page script can add, so they're left out.
async function syncEarlyCss() {
  const s = await chrome.storage.sync.get({ mode: "off", gentle: false, on: true });
  await chrome.scripting.unregisterContentScripts({ ids: ["so-early"] }).catch(() => {});
  if (s.on === false || (s.mode !== "dark" && s.mode !== "paper") || s.gentle) return;
  const tuned = (typeof SO_SITES !== "undefined" ? SO_SITES : []).flatMap(x => x.hosts.map(h => `*://${h}/*`));
  await chrome.scripting.registerContentScripts([{ id: "so-early", matches: ["<all_urls>"], excludeMatches: tuned,
    css: [`src/early-${s.mode}.css`], runAt: "document_start", allFrames: false, persistAcrossSessions: true }]).catch(e => console.warn("early css", e));
}
chrome.runtime.onStartup.addListener(syncEarlyCss);
chrome.storage.onChanged.addListener((ch, area) => {
  if (area !== "sync") return;
  if (ch.mode || ch.gentle || ch.on) syncEarlyCss();
  if (ch.on) showOnOff();
});

// ---------- the toolbar button: click = turn everything on/off. Right-click = settings ----------
// ON: full-color shield. OFF: the same shield, softly grayed (still easy to spot and recognize).
const ICONS = suffix => Object.fromEntries([16, 32, 48, 128].map(n => [n, `/icons/icon${n}${suffix}.png`]));
async function showOnOff() {
  const { on } = await chrome.storage.sync.get({ on: true });
  await chrome.action.setIcon({ path: ICONS(on ? "" : "-off") }).catch(() => {});
  await chrome.action.setTitle({ title: on
    ? "Sensory Overlord is ON. Click for settings. Double-click to turn everything off."
    : "Sensory Overlord is OFF. Click for settings. Double-click to turn it back on." });
}
async function openPanel() {
  // Show the normal panel under the button. If the browser won't (older versions), open it in a small window.
  try {
    await chrome.action.setPopup({ popup: "src/popup.html" });
    await chrome.action.openPopup();
    self.SO_lastPanel = "popup";
  } catch {
    self.SO_lastPanel = "window";
    await chrome.action.setPopup({ popup: "" }).catch(() => {});
    chrome.windows.create({ url: chrome.runtime.getURL("src/popup.html?window=1"), type: "popup", width: 420, height: 680 });
  }
}
async function toggleAll() {
  const { on } = await chrome.storage.sync.get({ on: true });
  await chrome.storage.sync.set({ on: !on });
}
// One click = open the panel. Double-click (two clicks within 350 ms) = turn everything on/off.
let clickTimer = 0;
function onButton() {
  if (clickTimer) { clearTimeout(clickTimer); clickTimer = 0; return toggleAll(); }
  clickTimer = setTimeout(() => { clickTimer = 0; openPanel(); }, 350);
}
chrome.action.onClicked.addListener(onButton);
chrome.runtime.onStartup.addListener(showOnOff);
self.SO_toggleAll = toggleAll; self.SO_button = onButton; // used by the tests
chrome.alarms.onAlarm.addListener(a => a.name === "daily" && dailyCheck());

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === "so-panel") return openPanel();
  if (info.menuItemId === "so-toggle") return chrome.storage.sync.get({ on: true }).then(({ on }) => chrome.storage.sync.set({ on: !on }));
  if (!tab || tab.id < 0) return;
  if (info.menuItemId === "so-read") { chrome.tabs.sendMessage(tab.id, { type: "read", what: info.selectionText ? "selection" : "page" }); noteUse("readAloud"); }
  if (info.menuItemId === "so-tldr") {
    // Firefox: ask right here (a menu click counts as the person asking). Chrome/Edge: nothing to ask.
    const ask = isFirefox ? chrome.permissions.request({ data_collection: ["websiteContent"] }).catch(() => false) : Promise.resolve(true);
    ask.then(() => chrome.tabs.sendMessage(tab.id, { type: "tldr" }));
  }
});

// ---------- messages from pages and the panel ----------
chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  (async () => {
    if (msg.type === "tldr") {
      if (!(await dataOk("websiteContent"))) return reply({ error: "needs_ok" });
      noteUse("tldr");
      try {
        const r = await fetch(SERVER + "/v1/tldr", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ title: msg.title, parts: msg.parts }) });
        return reply(await r.json());
      } catch { return reply({ error: "offline" }); }
    }
    if (msg.type === "request") {
      noteUse("request");
      try {
        const r = await fetch(SERVER + "/v1/request", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ site: msg.site, note: msg.note || "" }) });
        return reply(await r.json());
      } catch { return reply({ error: "offline" }); }
    }
    if (msg.type === "save") {
      noteUse("save");
      const { saved = [] } = await chrome.storage.local.get("saved");
      const i = saved.findIndex(s => s.url === msg.item.url && s.date === msg.item.date);
      if (i >= 0) saved[i] = { ...saved[i], ...msg.item, points: msg.item.points.length ? msg.item.points : saved[i].points };
      else saved.unshift(msg.item);
      await chrome.storage.local.set({ saved: saved.slice(0, 500) });
      return reply({ ok: true });
    }
    if (msg.type === "docsExport") {
      // Plain-text copy of a Google Doc the user already has open (their own access). Only used for TLDR / Read aloud.
      if (!/^[\w-]{20,80}$/.test(msg.id || "")) return reply({});
      try {
        const r = await fetch(`https://docs.google.com/document/d/${msg.id}/export?format=txt`, { credentials: "include" });
        return reply(r.ok ? { text: (await r.text()).slice(0, 60000) } : {});
      } catch { return reply({}); }
    }
    if (msg.type === "used") { noteUse(msg.feature); return reply({ ok: true }); }
    if (msg.type === "countingChanged") { if (msg.on) dailyCheck(); return reply({ ok: true }); }
  })();
  return true;
});
