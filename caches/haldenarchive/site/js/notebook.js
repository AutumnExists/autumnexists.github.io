/* Persistent Investigation Notebook (notes, bookmarks, custom timeline, hypotheses) */
window.HaldenNotebook = (function () {
  const KEY = "halden_notebook_v1";

  function load() {
    try {
      return JSON.parse(localStorage.getItem(KEY)) || { freeNote: "", entries: [], bookmarks: [] };
    } catch {
      return { freeNote: "", entries: [], bookmarks: [] };
    }
  }

  function save(data) {
    localStorage.setItem(KEY, JSON.stringify(data));
  }

  function toggleBookmark(fileId) {
    const data = load();
    const idx = data.bookmarks.indexOf(fileId);
    if (idx >= 0) data.bookmarks.splice(idx, 1);
    else data.bookmarks.push(fileId);
    save(data);
    return data.bookmarks.includes(fileId);
  }

  function isBookmarked(fileId) {
    return load().bookmarks.includes(fileId);
  }

  function addEntry(type, ref, text) {
    if (!text.trim()) return;
    const data = load();
    data.entries.unshift({
      id: Date.now(),
      type,
      ref: ref || "GENERAL",
      text: text.trim(),
      ts: new Date().toISOString().slice(0, 16).replace("T", " "),
    });
    save(data);
  }

  function deleteEntry(id) {
    const data = load();
    data.entries = data.entries.filter((e) => e.id !== id);
    save(data);
  }

  function renderModal(filter = "") {
    const data = load();
    const host = document.getElementById("notebookModalBody");
    if (!host) return;
    const q = filter.toLowerCase();
    const filtered = data.entries.filter(
      (e) => !q || e.text.toLowerCase().includes(q) || e.ref.toLowerCase().includes(q) || e.type.toLowerCase().includes(q)
    );
    host.innerHTML = `
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:12px;">
        <div>
          <label class="section-label">ENTRY TYPE</label>
          <select id="nbType">
            <option>HYPOTHESIS</option>
            <option>CONTRADICTION</option>
            <option>DISCOVERY</option>
            <option>TIMELINE</option>
            <option>FRAGMENT</option>
          </select>
        </div>
        <div>
          <label class="section-label">RECORD REF</label>
          <input id="nbRef" class="input" placeholder="e.g. PER-002 / MED-003" />
        </div>
      </div>
      <textarea id="nbText" class="notes-area" style="min-height:68px;" placeholder="Record evidence connections, cipher keys, timestamps, or suspected contradictions..."></textarea>
      <div style="display:flex;gap:8px;margin-top:8px;margin-bottom:14px;">
        <button class="btn" id="nbAddBtn">LOG ENTRY</button>
        <input id="nbSearch" class="input" style="max-width:260px;margin-left:auto;" placeholder="Search notebook..." value="${filter}" />
      </div>
      <div class="section-label">BOOKMARKED RECORDS (${data.bookmarks.length})</div>
      <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:14px;">
        ${data.bookmarks.length ? data.bookmarks.map((id) => `<span class="badge amber">${id}</span>`).join("") : '<span class="t-dim">None bookmarked yet.</span>'}
      </div>
      <div class="section-label">LOGGED NOTES (${filtered.length})</div>
      <div style="display:flex;flex-direction:column;gap:8px;">
        ${filtered.length ? filtered.map((e) => `
          <div style="border:1px solid var(--border);background:#070c09;padding:8px 10px;">
            <div style="display:flex;justify-content:space-between;font-size:10px;color:var(--amber);margin-bottom:4px;">
              <span>${e.type} // ${e.ref}</span>
              <span>${e.ts} <button data-del="${e.id}" style="background:none;border:none;color:var(--red);cursor:pointer;font-family:var(--font-mono);">[X]</button></span>
            </div>
            <div style="font-size:12px;color:var(--text-main);white-space:pre-wrap;">${e.text.replace(/</g, "&lt;")}</div>
          </div>`).join("") : '<div class="t-dim" style="font-size:11px;">No notebook entries yet.</div>'}
      </div>
    `;
    document.getElementById("nbAddBtn").onclick = () => {
      addEntry(document.getElementById("nbType").value, document.getElementById("nbRef").value, document.getElementById("nbText").value);
      renderModal(document.getElementById("nbSearch").value);
    };
    document.getElementById("nbSearch").oninput = (e) => renderModal(e.target.value);
    host.querySelectorAll("[data-del]").forEach((btn) => {
      btn.onclick = () => { deleteEntry(Number(btn.dataset.del)); renderModal(filter); };
    });
  }

  return { load, save, toggleBookmark, isBookmarked, addEntry, renderModal };
})();
