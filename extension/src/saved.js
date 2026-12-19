const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
async function load() {
  const { saved = [] } = await chrome.storage.local.get("saved");
  const list = document.getElementById("list");
  list.innerHTML = saved.length ? "" : "<p>Nothing saved yet. Use <b>Save this page</b> in the panel.</p>";
  saved.forEach((s, i) => {
    const a = document.createElement("article");
    a.innerHTML = `<h2>${esc(s.name)}</h2><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.url)}</a>
${s.points && s.points.length ? `<ul>${s.points.map(p => `<li>${esc(p)}</li>`).join("")}</ul>` : ""}
<div class="bar"><button data-copy>Copy</button><button data-del>Remove</button></div>`;
    a.querySelector("[data-copy]").onclick = e => { navigator.clipboard.writeText(asText(s)); e.target.textContent = "Copied ✓"; };
    a.querySelector("[data-del]").onclick = async () => { saved.splice(i, 1); await chrome.storage.local.set({ saved }); load(); };
    list.appendChild(a);
  });
  document.getElementById("export").onclick = () => {
    const blob = new Blob([saved.map(asText).join("\n\n")], { type: "text/plain" });
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `sensory-overlord-saved-${new Date().toISOString().slice(0, 10)}.txt` });
    a.click();
  };
}
const asText = s => `${s.name}\n${s.url}${s.points && s.points.length ? "\n" + s.points.map(p => "- " + p).join("\n") : ""}`;
load();
