// Sensory Overlord panel.
const DEFAULTS = { motion: false, cover: false, textSize: 100, mode: "off", gentle: false, dyslexia: false, colorSwap: false, swaps: [], labels: false, hex: false, analytics: true, on: true };
// These change how pages look. Turning one on while the big switch is off turns the big switch back on.
const PAGE_KEYS = ["motion", "cover", "textSize", "mode", "gentle", "dyslexia", "colorSwap", "swaps", "labels", "hex"];
const $ = s => document.querySelector(s);
const show = (el, text) => { el.textContent = text; el.hidden = false; };
let S = { ...DEFAULTS };
let tab = null, info = { supported: false };

function theme() {
  document.body.className = (S.mode === "dark" ? "dark" : S.mode === "paper" ? "paper" : "") + (S.on === false ? " alloff" : "");
  $("#master").checked = S.on !== false;
  $("#masterWord").textContent = S.on !== false ? "ALL ON" : "ALL OFF";
  $("#offNote").hidden = S.on !== false;
}

function render() {
  theme();
  for (const b of document.querySelectorAll(".seg button")) {
    b.setAttribute("aria-checked", String(S.mode === b.dataset.mode));
  }
  for (const sw of document.querySelectorAll(".switch[data-key]")) sw.checked = !!S[sw.dataset.key];
  $("#textSize").value = S.textSize; $("#textSizeOut").textContent = S.textSize + "%";
  renderSwaps();
}
function renderSwaps() {
  const box = $("#swaps"); box.innerHTML = "";
  S.swaps.forEach((sw, i) => {
    const row = document.createElement("div"); row.className = "swap";
    row.innerHTML = `<span>Swap</span><input type="color" aria-label="Color that bothers me" value="${sw.from}"><span>for</span><input type="color" aria-label="Calm color" value="${sw.to}"><button class="small" aria-label="Remove">Remove</button>`;
    const [from, to] = row.querySelectorAll("input");
    from.onchange = () => { S.swaps[i].from = from.value; save({ swaps: S.swaps }); };
    to.onchange = () => { S.swaps[i].to = to.value; save({ swaps: S.swaps }); };
    row.querySelector("button").onclick = () => { S.swaps.splice(i, 1); save({ swaps: S.swaps }); render(); };
    box.appendChild(row);
  });
}
function save(obj) {
  if (S.on === false && Object.keys(obj).some(k => PAGE_KEYS.includes(k))) obj = { ...obj, on: true };
  Object.assign(S, obj); chrome.storage.sync.set(obj); theme();
}
$("#master").onchange = e => { S.on = e.target.checked; chrome.storage.sync.set({ on: S.on }); theme(); };
// Firefox asks people before an add-on sends data. Must be called straight from a click. Chrome/Edge: always true.
const isFirefox = /Firefox\//.test(navigator.userAgent);
const askData = kind => isFirefox ? chrome.permissions.request({ data_collection: [kind] }).catch(() => false) : Promise.resolve(true);
const toTab = (msg) => tab && chrome.tabs.sendMessage(tab.id, msg).catch(() => null);

// Firefox lets people turn off website access; without it nothing on the page can change.
async function checkAccess() {
  const ok = await chrome.permissions.contains({ origins: ["<all_urls>"] }).catch(() => true);
  $("#needAccess").hidden = ok;
  return ok;
}
$("#grantAccess").onclick = async () => { if (await chrome.permissions.request({ origins: ["<all_urls>"] }).catch(() => false)) { await checkAccess(); init(); } };

async function init() {
  // Opened from right-click "Open settings": put the toolbar button back to "click = on/off".
  chrome.action.setPopup({ popup: "" }).catch(() => {});
  await checkAccess();
  S = { ...DEFAULTS, ...(await chrome.storage.sync.get(DEFAULTS)) };
  if (location.search.includes("window=1")) { // opened as its own small window: act on the page in the last browser window
    const w = await chrome.windows.getLastFocused({ windowTypes: ["normal"] }).catch(() => null);
    [tab] = w ? await chrome.tabs.query({ active: true, windowId: w.id }) : [];
  } else [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  let host = "";
  try { host = new URL(tab.url).hostname; } catch { tab = null; }
  info = { supported: SO_SITES.some(s => s.hosts.includes(host)) };
  const site = SO_SITES.find(s => s.hosts.includes(host));
  $("#site").textContent = tab && /^https?:/.test(tab.url) ? (site ? `${site.name} · hand-tuned look` : host) : "Open a website to use these.";
  if (!tab || !/^https?:/.test(tab.url)) tab = null;
  // Tabs opened before Sensory Overlord was installed don't have it yet: add it now, no reload needed.
  if (tab && !(await toTab({ type: "siteInfo" }))) {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["src/sites.js", "src/modes.js", "src/content.js"] }).catch(() => null);
  }
  $("#supported").textContent = "Hand-tuned so far: " + SO_SITES.map(s => s.name).join(", ") + ".";
  render();
}

document.querySelectorAll(".seg button").forEach(b => b.onclick = () => { save({ mode: b.dataset.mode }); render(); });
document.querySelectorAll(".switch[data-key]").forEach(sw => sw.onchange = async () => {
  if (sw.dataset.key === "analytics" && sw.checked && !(await askData("technicalAndInteraction"))) { sw.checked = false; return; }
  save({ [sw.dataset.key]: sw.checked });
  if (sw.dataset.key === "analytics") chrome.runtime.sendMessage({ type: "countingChanged", on: sw.checked });
  if (sw.dataset.key === "colorSwap" && sw.checked && !S.swaps.length) { S.swaps.push({ from: "#ff0000", to: "#7a9e8e" }); save({ swaps: S.swaps }); render(); }
});
let tsTimer = 0;
$("#textSize").oninput = e => { $("#textSizeOut").textContent = e.target.value + "%"; clearTimeout(tsTimer); tsTimer = setTimeout(() => save({ textSize: +e.target.value }), 250); };
$("#addSwap").onclick = () => { S.swaps.push({ from: "#ff0000", to: "#7a9e8e" }); save({ swaps: S.swaps }); render(); };

$("#tldr").onclick = async () => { if (!tab) return; if (!(await askData("websiteContent"))) return; await toTab({ type: "tldr" }); window.close(); };
$("#read").onclick = () => { toTab({ type: "read" }); chrome.runtime.sendMessage({ type: "used", feature: "readAloud" }); };
$("#stop").onclick = () => toTab({ type: "stop" });
$("#save").onclick = async () => {
  const r = await toTab({ type: "savePage" });
  show($("#saveMsg"), r && r.ok ? "Saved. Find it in My saved pages." : "This page can't be saved. Try a normal website.");
};
$("#openSaved").onclick = () => chrome.tabs.create({ url: chrome.runtime.getURL("src/saved.html") });

$("#reqForm").onsubmit = async e => {
  e.preventDefault();
  const site = $("#reqSite").value.trim();
  if (!site) return show($("#reqMsg"), "Type a website first.");
  if (site.length > 200) return show($("#reqMsg"), "That's too long. Just the website name is fine.");
  show($("#reqMsg"), "Sending…");
  const r = await chrome.runtime.sendMessage({ type: "request", site });
  if (r && r.ok) { $("#reqSite").value = ""; show($("#reqMsg"), "Sent! Thank you. We'll tune websites one at a time, most-asked first."); }
  else show($("#reqMsg"), r && r.error === "slow_down" ? "You sent a lot just now. Try again in a few minutes." : "Couldn't send right now. Check your internet and try again.");
};

init();
