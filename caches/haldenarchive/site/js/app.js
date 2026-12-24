/* THE HALDEN ARCHIVE — Slate Intelligence Workstation Controller */
(function () {
  const STATE_KEY = "halden_state_v1";
  const D = window.HALDEN_DATA;
  let state = loadState();
  let selectedBranch = "BR-01";
  let activeTab = "briefing"; // briefing | audio | image | map
  let revealedPayload = null;
  let navHistoryLock = false;
  let sessionStart = Date.now();

  function loadState() {
    try {
      return JSON.parse(localStorage.getItem(STATE_KEY)) || {
        verified: {}, viewed: ["DOC-003"], hintsUsed: {}, introSeen: false, finalSolved: false, finalDDMKey: null,
      };
    } catch {
      return { verified: {}, viewed: ["DOC-003"], hintsUsed: {}, introSeen: false, finalSolved: false, finalDDMKey: null };
    }
  }
  function saveState() { localStorage.setItem(STATE_KEY, JSON.stringify(state)); }

  function toast(msg, kind = "") {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.className = "toast show " + kind;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.remove("show"), 3200);
  }

  async function sha256(str) {
    if (window.crypto && window.crypto.subtle) {
      const buf = await window.crypto.subtle.digest("SHA-256", new TextEncoder().encode(str));
      return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
    }
    return sha256Fallback(str);
  }
  function sha256Fallback(ascii) {
    const rr = (v, a) => (v >>> a) | (v << (32 - a));
    const m = Math.pow, maxW = m(2, 32);
    let res = "", words = [], len = ascii.length * 8;
    const hash = [], k = [], isComp = {};
    for (let c = 2, p = 0; p < 64; c++) if (!isComp[c]) {
      for (let i = 0; i < 313; i += c) isComp[i] = c;
      hash[p] = (m(c, 0.5) * maxW) | 0; k[p++] = (m(c, 1 / 3) * maxW) | 0;
    }
    ascii += "\x80"; while ((ascii.length % 64) - 56) ascii += "\x00";
    for (let i = 0; i < ascii.length; i++) words[i >> 2] |= ascii.charCodeAt(i) << (((3 - i) % 4) * 8);
    words.push((len / maxW) | 0, len);
    for (let j = 0; j < words.length;) {
      const w = words.slice(j, j += 16), oh = hash.slice(0);
      for (let i = 0; i < 64; i++) {
        const w15 = w[i - 15], w2 = w[i - 2], a = hash[0], e = hash[4];
        const t1 = hash[7] + (rr(e, 6) ^ rr(e, 11) ^ rr(e, 25)) + ((e & hash[5]) ^ (~e & hash[6])) + k[i] +
          (w[i] = i < 16 ? w[i] : (w[i - 16] + (rr(w15, 7) ^ rr(w15, 18) ^ (w15 >>> 3)) + w[i - 7] + (rr(w2, 17) ^ rr(w2, 19) ^ (w2 >>> 10))) | 0);
        const t2 = (rr(a, 2) ^ rr(a, 13) ^ rr(a, 22)) + ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
        hash.unshift((t1 + t2) | 0); hash[4] = (hash[4] + t1) | 0; hash.length = 8;
      }
      for (let i = 0; i < 8; i++) hash[i] = (hash[i] + oh[i]) | 0;
    }
    for (let i = 0; i < 8; i++) for (let j = 3; j + 1; j--) res += (((hash[i] >> (j * 8)) & 255) < 16 ? "0" : "") + ((hash[i] >> (j * 8)) & 255).toString(16);
    return res;
  }

  const normToken = (s) => (s || "").trim().toUpperCase().replace(/\s+/g, " ");
  const normCoord = (s) => (s || "").toUpperCase().replace(/[^A-Z0-9.]/g, "");

  async function decryptFinalReveal(coordKey) {
    const keyHex = await sha256(coordKey);
    const kb = []; for (let i = 0; i < keyHex.length; i += 2) kb.push(parseInt(keyHex.slice(i, i + 2), 16));
    const enc = atob(D.encryptedReveal), dec = new Uint8Array(enc.length);
    for (let i = 0; i < enc.length; i++) dec[i] = enc.charCodeAt(i) ^ kb[i % kb.length];
    return JSON.parse(new TextDecoder().decode(dec));
  }

  const isUnlocked = (br) => !br.unlock_requires?.length || br.unlock_requires.every((r) => state.verified[r]);
  const countVerified = () => D.branches.filter((b) => state.verified[b.id]).length;
  const pctVerified = () => Math.round((countVerified() / D.branches.length) * 100);

  // URL / Browser History API (Chrome Back & Forward buttons!)
  function hashFor(obj) {
    const p = new URLSearchParams();
    p.set("branch", obj.branch || selectedBranch);
    p.set("tab", obj.tab || activeTab);
    if (obj.file) p.set("file", obj.file);
    if (obj.overlay) p.set("overlay", obj.overlay);
    return "#" + p.toString();
  }
  function pushNav(file = null, overlay = null) {
    if (navHistoryLock) return;
    const st = { branch: selectedBranch, tab: activeTab, file, overlay };
    history.pushState(st, "", hashFor(st));
  }
  function readHash() {
    const p = new URLSearchParams((location.hash || "").replace(/^#/, ""));
    return {
      branch: p.get("branch") || "BR-01",
      tab: p.get("tab") || "briefing",
      file: p.get("file") || null,
      overlay: p.get("overlay") || null,
    };
  }

  // Mini SVG thumbnails for evidence cards
  function thumbSvg(f) {
    if (f.type === "PDF") {
      return `<svg width="42" height="54" viewBox="0 0 42 54">
        <rect x="2" y="2" width="38" height="50" rx="2" fill="#182029" stroke="#c0392b" stroke-width="1"/>
        <rect x="7" y="9" width="20" height="3" fill="#c0392b"/>
        <rect x="7" y="16" width="28" height="2.2" fill="#526476"/>
        <rect x="7" y="22" width="24" height="2.2" fill="#526476"/>
        <rect x="7" y="28" width="22" height="5" fill="${f.redacted ? "#06080a" : "#3a4b5c"}"/>
        <rect x="7" y="37" width="28" height="2.2" fill="#526476"/>
        <rect x="7" y="43" width="18" height="2.2" fill="#e6a23c" opacity="0.7"/>
      </svg>`;
    }
    if (f.type === "CSV") {
      return `<svg width="42" height="54" viewBox="0 0 42 54">
        <rect x="2" y="2" width="38" height="50" rx="2" fill="#131f1b" stroke="#3d9970" stroke-width="1"/>
        <rect x="5" y="7" width="32" height="7" fill="#3d9970" opacity="0.45"/>
        <g stroke="#2c4f41" stroke-width="1">
          <line x1="5" y1="20" x2="37" y2="20"/><line x1="5" y1="27" x2="37" y2="27"/>
          <line x1="5" y1="34" x2="37" y2="34"/><line x1="5" y1="41" x2="37" y2="41"/>
          <line x1="16" y1="7" x2="16" y2="48"/><line x1="27" y1="7" x2="27" y2="48"/>
        </g>
      </svg>`;
    }
    if (f.type === "WAV") {
      return `<svg width="42" height="54" viewBox="0 0 42 54">
        <rect x="2" y="2" width="38" height="50" rx="2" fill="#1d1810" stroke="#d4a359" stroke-width="1"/>
        <g fill="#e6a23c">
          <rect x="7" y="22" width="3" height="10"/><rect x="12" y="14" width="3" height="26"/>
          <rect x="17" y="18" width="3" height="18"/><rect x="22" y="10" width="3" height="34"/>
          <rect x="27" y="19" width="3" height="16"/><rect x="32" y="23" width="3" height="8"/>
        </g>
      </svg>`;
    }
    if (f.type === "PNG" || f.type === "SVG") {
      return `<svg width="42" height="54" viewBox="0 0 42 54">
        <rect x="2" y="2" width="38" height="50" rx="2" fill="#131c24" stroke="#4a7a96" stroke-width="1"/>
        <g>
          ${[0,1,2,3].map((r) => [0,1,2,3].map((c) => `<rect x="${7+c*7}" y="${10+r*8}" width="6" height="6" fill="${(r*3+c*5)%4===0 ? "#e6a23c" : (r+c)%2===0 ? "#4a7a96" : "#22313f"}"/>`).join("")).join("")}
        </g>
      </svg>`;
    }
    if (f.type === "GIF") {
      return `<svg width="42" height="54" viewBox="0 0 42 54">
        <rect x="2" y="2" width="38" height="50" rx="2" fill="#101a22" stroke="#4a7a96" stroke-width="1"/>
        <rect x="8" y="11" width="26" height="32" fill="#0b1116" stroke="#679bb8" stroke-width="1"/>
        <polygon points="18,21 18,33 28,27" fill="#e6a23c"/>
        <rect x="4" y="8" width="2" height="4" fill="#6c7a89"/><rect x="4" y="25" width="2" height="4" fill="#6c7a89"/><rect x="4" y="42" width="2" height="4" fill="#6c7a89"/>
        <rect x="36" y="8" width="2" height="4" fill="#6c7a89"/><rect x="36" y="25" width="2" height="4" fill="#6c7a89"/><rect x="36" y="42" width="2" height="4" fill="#6c7a89"/>
      </svg>`;
    }
    if (f.type === "BIN" || f.type === "DAT" || f.type === "ZIP") {
      return `<svg width="42" height="54" viewBox="0 0 42 54">
        <rect x="2" y="2" width="38" height="50" rx="2" fill="#161d26" stroke="#536478" stroke-width="1"/>
        <text x="7" y="18" fill="#679bb8" font-family="monospace" font-size="8">48 4C</text>
        <text x="7" y="29" fill="#e6a23c" font-family="monospace" font-size="8">09 30</text>
        <text x="7" y="40" fill="#7f91a3" font-family="monospace" font-size="8">${f.type}</text>
      </svg>`;
    }
    return `<svg width="42" height="54" viewBox="0 0 42 54">
      <rect x="2" y="2" width="38" height="50" rx="2" fill="#171e26" stroke="#6c7a89" stroke-width="1"/>
      <rect x="7" y="11" width="28" height="2.4" fill="#8b9db0"/><rect x="7" y="18" width="22" height="2.4" fill="#6c7a89"/>
      <rect x="7" y="25" width="26" height="2.4" fill="#6c7a89"/><rect x="7" y="32" width="18" height="2.4" fill="#6c7a89"/>
      <rect x="7" y="39" width="24" height="2.4" fill="#d4a359" opacity="0.7"/>
    </svg>`;
  }

  function formatSystemManualHtml(preview) {
    const lines = preview.split("\n");
    const rows = lines
      .filter((l) => l.trim() && !l.startsWith("---"))
      .map((l) => {
        const parts = l.trim().split(/\s{2,}/);
        return `<tr><td>${parts[0]}</td><td>${parts.slice(1).join(" ")}</td></tr>`;
      }).join("");
    return `<table class="zebra-table"><thead><tr><th>COMMAND</th><th>DESCRIPTION</th></tr></thead><tbody>${rows}</tbody></table>`;
  }

  function markViewed(id) {
    if (!state.viewed.includes(id)) {
      state.viewed.unshift(id); if (state.viewed.length > 24) state.viewed.pop(); saveState();
    }
    renderHeaderAndDrawer();
  }

  function decodeAction(f) {
    if (f.type === "WAV") {
      switchTab("audio");
      setTimeout(() => { const s = document.getElementById("audioFileSelect"); if (s) { s.value = f.url; HaldenAudioLab.loadAudioUrl(f.url, f.filename); } }, 60);
    } else if (f.type === "PNG" || f.type === "GIF" || f.type === "DAT") {
      switchTab("image");
      setTimeout(() => {
        if (f.type === "DAT") HaldenImageLab.carveUnknownDat();
        else if (f.type === "GIF") HaldenImageLab.renderCCTVFrame(0);
        else { const s = document.getElementById("imgFileSelect"); if (s) { s.value = f.url; HaldenImageLab.inspectImage(f.url); } }
      }, 60);
    } else if (f.branch === "BR-05") {
      switchTab("map");
    } else {
      openTerminal();
      const suggested = f.type === "BIN" ? `XOR ${f.filename} 0x30` : f.id === "MSC-001" ? `ZERO ${f.filename}` : f.id === "PER-002" || f.id === "INC-001" || f.id === "INC-002" ? `HEX ${f.filename} tail` : `CAT ${f.id}`;
      const inp = document.getElementById("termInput");
      if (inp) { inp.value = suggested; inp.focus(); }
      toast("Command staged in Terminal — press Enter!");
    }
  }

  function openFileModal(fileId, pushHistory = true) {
    const f = D.files.find((x) => x.id === fileId);
    if (!f) { toast("Record not found: " + fileId, "err"); return; }
    markViewed(f.id);
    if (pushHistory) pushNav(f.id, null);

    document.getElementById("fileModalTitle").textContent = `${f.id} // ${f.path}`;
    const body = document.getElementById("fileModalBody");
    const bm = HaldenNotebook.isBookmarked(f.id);

    let mediaHtml = "";
    if (f.type === "PNG" || f.type === "SVG" || f.type === "GIF") {
      mediaHtml = `<div style="margin:14px 0;text-align:center;background:#0b0f14;border:1px solid var(--border);border-radius:6px;padding:12px;"><img src="${f.url}" style="max-width:100%;max-height:420px;border-radius:3px;"/></div>`;
    } else if (f.type === "WAV") {
      mediaHtml = `<div style="margin:14px 0;padding:14px;background:#0b0f14;border:1px solid var(--border);border-radius:6px;"><audio controls src="${f.url}" style="width:100%;"></audio></div>`;
    }

    const textBlock = f.id === "DOC-002" && f.preview
      ? formatSystemManualHtml(f.preview)
      : f.preview
        ? `<pre class="output-box" style="max-height:360px;font-size:12.5px;line-height:1.65;">${f.preview.replace(/</g, "&lt;")}</pre>`
        : "";

    body.innerHTML = `
      <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:12px;">
        <span class="type-pill type-${f.type}">${f.type}</span>
        <span class="status-pill amber">${f.branch}</span>
        <span class="status-pill">${f.size.toLocaleString()} bytes</span>
        ${f.redacted ? '<span class="status-pill red">REDACTED LAYER</span>' : ""}
        ${f.has_hidden_layer ? '<span class="status-pill amber">FORENSIC ANOMALY</span>' : ""}
      </div>
      <h3 style="margin:0 0 6px;font-size:18px;color:#f3f7fb;">${f.title}</h3>
      <p style="margin:0 0 10px;color:var(--text-body);font-size:13.5px;">${f.description}</p>
      <div class="mono" style="font-size:10.5px;color:var(--text-dim);word-break:break-all;margin-bottom:12px;">SHA-256: ${f.sha256}</div>
      ${mediaHtml}
      ${textBlock}
      <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:18px;">
        <a class="btn btn-solid-amber" href="${f.url}" download="${f.filename}">DOWNLOAD ${f.filename}</a>
        <button class="btn" id="modalDecodeBtn">SEND TO DECODER</button>
        <button class="btn btn-ghost" id="modalBmBtn">${bm ? "BOOKMARKED ★" : "BOOKMARK ☆"}</button>
        ${f.id === "FMD-003" ? '<a class="btn btn-amber" href="pages/cardan_overlay.html" target="_blank">PRINT / OVERLAY STENCIL ↗</a>' : ""}
      </div>
    `;
    document.getElementById("modalDecodeBtn").onclick = () => { closeModals(false); decodeAction(f); };
    document.getElementById("modalBmBtn").onclick = () => {
      const now = HaldenNotebook.toggleBookmark(f.id);
      document.getElementById("modalBmBtn").textContent = now ? "BOOKMARKED ★" : "BOOKMARK ☆";
      toast(now ? `Bookmarked ${f.id}` : `Removed bookmark ${f.id}`);
    };
    document.getElementById("fileModal").classList.add("open");
  }

  function closeModals(syncHistory = true) {
    document.querySelectorAll(".modal-backdrop").forEach((m) => m.classList.remove("open"));
    document.getElementById("termOverlay")?.classList.remove("open");
    document.body.classList.remove("drawer-open");
    if (syncHistory) pushNav(null, null);
  }

  function openTerminal() {
    document.getElementById("termOverlay").classList.add("open");
    pushNav(null, "terminal");
    setTimeout(() => document.getElementById("termInput").focus(), 40);
  }

  async function verifyBranchToken(branchId, rawInput) {
    const br = D.branches.find((b) => b.id === branchId);
    if (!br) return { ok: false, msg: "Unknown branch." };
    if (!isUnlocked(br)) return { ok: false, msg: `Complete ${br.unlock_requires.join(", ")} first.` };
    if (branchId === "BR-08") return { ok: false, msg: "Use the Final Reconstruction form inside BR-08." };
    const t1 = normToken(rawInput), t2 = t1.replace(/[^A-Z0-9]/g, "");
    const h1 = await sha256(t1), h2 = await sha256(t2);
    if (br.token_hashes.includes(h1) || br.token_hashes.includes(h2)) {
      state.verified[branchId] = true; saveState();
      renderShell(); toast(`${branchId} (${br.code}) VERIFIED`);
      return { ok: true, msg: `VERIFIED: ${br.cred_label}` };
    }
    toast(`Token rejected for ${branchId}`, "err");
    return { ok: false, msg: `Invalid token for ${branchId}. Re-examine evidence or reveal the hint.` };
  }

  function renderHeaderAndDrawer() {
    const n = countVerified(), pct = pctVerified();
    const prog = document.getElementById("topProgress");
    if (prog) prog.innerHTML = `DECODING PROGRESS: <strong>${pct}%</strong> // ENTRY ${n}/${D.branches.length}`;
    const mPill = document.getElementById("missionPill");
    if (mPill) {
      mPill.textContent = state.finalSolved ? "MISSION STATUS: RESOLVED" : "MISSION STATUS: UNRESOLVED";
      mPill.className = "status-pill " + (state.finalSolved ? "green" : "amber");
    }
    const aPill = document.getElementById("accessPill");
    if (aPill) {
      aPill.textContent = n >= 8 || state.finalSolved ? "FULL CLEARANCE" : n >= 4 ? "ELEVATED ACCESS" : "RESTRICTED ACCESS";
      aPill.className = "status-pill " + (n >= 8 || state.finalSolved ? "green" : "red");
    }
    const sub = document.getElementById("brandSub");
    if (sub) sub.textContent = `CASE FILE: HA-0903 // CLEARANCE: ${n >= 8 || state.finalSolved ? "FULL OMEGA" : "TOP SECRET — SECTOR 4"}`;

    const creds = document.getElementById("credList");
    if (creds) creds.innerHTML = D.branches.map((br) => `<div class="cred-item ${state.verified[br.id] ? "held" : ""}">${state.verified[br.id] ? "■ " : "□ "}${br.cred_label}</div>`).join("");
    const br = D.branches.find((b) => b.id === selectedBranch) || D.branches[0];
    const rel = document.getElementById("relatedList");
    if (rel) {
      rel.innerHTML = br.file_ids.slice(0, 6).map((fid) => `<button class="mini-link" data-open="${fid}">${fid}</button>`).join("");
      rel.querySelectorAll("[data-open]").forEach((b) => b.onclick = () => openFileModal(b.dataset.open));
    }
    const vw = document.getElementById("viewedList");
    if (vw) {
      vw.innerHTML = state.viewed.slice(0, 6).map((fid) => `<button class="mini-link" data-open="${fid}">${fid}</button>`).join("");
      vw.querySelectorAll("[data-open]").forEach((b) => b.onclick = () => openFileModal(b.dataset.open));
    }
  }

  function renderLeftSidebar() {
    const list = document.getElementById("branchList");
    list.innerHTML = "";
    for (const br of D.branches) {
      const unlocked = isUnlocked(br), done = Boolean(state.verified[br.id]);
      const btn = document.createElement("button");
      btn.className = "branch-card" + (selectedBranch === br.id ? " selected" : "") + (!unlocked ? " locked" : "");
      const pill = done ? `<span class="b-pill verified">DONE</span>` : !unlocked ? `<span class="b-pill locked">LOCKED</span>` : `<span class="b-pill active">ACTIVE</span>`;
      btn.innerHTML = `
        <div class="branch-card-top"><span class="branch-name">${br.code} // ${br.title}</span>${pill}</div>
        <div class="branch-card-sub"><span>${br.id}</span><span>${br.file_ids.length} FILES</span></div>
      `;
      btn.onclick = () => { selectedBranch = br.id; activeTab = "briefing"; pushNav(null, null); renderShell(); };
      list.appendChild(btn);
    }
  }

  function renderEvidenceCard(f) {
    return `
      <div class="ev-card">
        <div class="ev-thumb">${thumbSvg(f)}</div>
        <div class="ev-content">
          <div class="ev-top">
            <span class="ev-id">${f.id} // ${f.branch}</span>
            <span class="type-pill type-${f.type}">${f.type}</span>
          </div>
          <div class="ev-name" title="${f.filename}">${f.filename}</div>
          <div class="ev-desc">${f.description}</div>
          <div class="ev-actions">
            <button class="btn btn-amber" data-inspect="${f.id}">INSPECT</button>
            <button class="btn btn-ghost" data-decode="${f.id}">DECODE</button>
          </div>
        </div>
      </div>`;
  }

  function bindCardButtons(host) {
    host.querySelectorAll("[data-inspect]").forEach((b) => b.onclick = () => openFileModal(b.dataset.inspect));
    host.querySelectorAll("[data-decode]").forEach((b) => b.onclick = () => {
      const f = D.files.find((x) => x.id === b.dataset.decode);
      if (f) decodeAction(f);
    });
  }

  function renderFieldResources() {
    return `
      <div class="resource-strip">
        <div class="section-label" style="margin-bottom:2px;">EXTERNAL FIELD RESOURCES &amp; PRINTABLES</div>
        <div style="font-size:12px;color:var(--text-dim);">Real printable overlays, archived mock websites, broadcast video mirror, and external decoding tools.</div>
        <div class="resource-grid">
          <a class="res-link" href="pages/cardan_overlay.html" target="_blank"><span class="res-tag">PRINTABLE STENCIL</span><span class="res-title">Cardan Grille (GRID-C94)</span><span class="res-sub">Print &amp; cut — or drag digitally</span></a>
          <a class="res-link" href="print/PRINT_FIELD_CHECKLIST.html" target="_blank"><span class="res-tag">PRINTABLE WORKSHEET</span><span class="res-title">Case HA-0903 Checklist</span><span class="res-sub">Timeline, checklist &amp; DDM boxes</span></a>
          <a class="res-link" href="pages/video_intercept.html" target="_blank"><span class="res-tag">VIDEO MIRROR</span><span class="res-title">Unlisted Broadcast Intercept</span><span class="res-sub">YouTube-style player + comments</span></a>
          <a class="res-link" href="pages/news_archive_2026.html" target="_blank"><span class="res-tag">ARCHIVED WEB</span><span class="res-title">2026 Federal Chronicle</span><span class="res-sub">Cole nomination + reader clue</span></a>
          <a class="res-link" href="pages/cole_campaign.html" target="_blank"><span class="res-tag">MOCK SITE</span><span class="res-title">David Cole Campaign Page</span><span class="res-sub">Check claims &amp; Page Source</span></a>
          <a class="res-link" href="pages/weather_archive_2009.html" target="_blank"><span class="res-tag">MET BUREAU</span><span class="res-title">14 Mar 2009 Wind Record</span><span class="res-sub">Confirms WSW 245° downwind</span></a>
          <a class="res-link" href="https://gchq.github.io/CyberChef/" target="_blank" rel="noopener"><span class="res-tag">EXTERNAL TOOL</span><span class="res-title">CyberChef Decoder ↗</span><span class="res-sub">Base32, Vigenère, Rail-Fence, XOR</span></a>
          <a class="res-link" href="https://www.youtube.com/results?search_query=audio+spectrogram+hidden+message+tutorial" target="_blank" rel="noopener"><span class="res-tag">YOUTUBE</span><span class="res-title">Spectrogram Tutorials ↗</span><span class="res-sub">Guide to acoustic image decoding</span></a>
        </div>
      </div>`;
  }

  function renderMainPane() {
    document.querySelectorAll(".mode-tab").forEach((t) => t.classList.toggle("active", t.dataset.tab === activeTab));
    const host = document.getElementById("mainScroll");
    const br = D.branches.find((b) => b.id === selectedBranch) || D.branches[0];
    const unlocked = isUnlocked(br), done = Boolean(state.verified[br.id]), pct = pctVerified();

    if (activeTab === "briefing") {
      const brFiles = D.files.filter((f) => br.file_ids.includes(f.id));
      const hintShown = Boolean(state.hintsUsed[br.id]);

      const verifyHtml = br.id === "BR-08" ? renderFinalReconHtml(unlocked) : `
        <div class="verify-portal ${done ? "verified" : !unlocked ? "locked" : ""}">
          <div class="section-label" style="color:${done ? "#6bd4a5" : !unlocked ? "#e87e72" : "var(--amber)"};margin-bottom:4px;">
            ${done ? `BRANCH ${br.id} VERIFIED` : !unlocked ? `VERIFICATION LOCKED // ${br.id}` : `VERIFY THIS BRANCH // ${br.id}`}
          </div>
          <div class="verify-title">${done ? br.cred_label : br.prompt}</div>
          ${done || !unlocked ? `<div class="verify-prompt">${done ? "Clearance recorded in local investigation state." : "Complete " + br.unlock_requires.join(", ") + " first to unlock verification."}</div>` : `
            <div class="verify-row">
              <input id="branchTokenIn" class="input" placeholder="Enter reconstructed token (e.g. HS-0419-VARGA)..." autocomplete="off" />
              <button id="branchTokenBtn" class="btn btn-solid-amber">SUBMIT &amp; VERIFY ${br.id}</button>
            </div>
            <div id="branchVerifyFb" class="verify-feedback"></div>
          `}
        </div>`;

      host.innerHTML = `
        <div class="section-label" style="margin-bottom:8px;">MISSION BRIEFING &amp; OBJECTIVES</div>
        <div class="briefing-card">
          <div>
            <span class="directive-pill">CLASSIFIED // MISSION DIRECTIVE</span>
            <h1 class="briefing-title">${br.title} INVESTIGATION // ${br.id}</h1>
            <p class="briefing-desc">${br.brief}</p>
            <div class="key-callout"><strong>CROSS-BRANCH KEY:</strong> ${br.fragment_hint}</div>
            <div class="briefing-actions">
              <button class="btn" id="brOpenTerm">LAUNCH TERMINAL [CMD]</button>
              <button class="btn btn-amber" id="brHintBtn">${hintShown ? "HINT REVEALED (1/1)" : "REVEAL DECODING HINT (1 ALLOWED)"}</button>
            </div>
            ${hintShown ? `<div class="hint-box"><strong>SINGLE HINT [${br.id}]:</strong> "${br.hint}"</div>` : ""}
          </div>
          <div class="briefing-badge-panel">
            <div class="badge-visual">
              <svg width="78" height="78" viewBox="0 0 80 80" fill="none">
                <circle cx="40" cy="40" r="34" stroke="#2b3c4d" stroke-width="1.5"/>
                <circle cx="40" cy="40" r="22" stroke="#4a7a96" stroke-width="1" stroke-dasharray="4 3"/>
                <line x1="40" y1="2" x2="40" y2="78" stroke="#2b3c4d"/>
                <line x1="2" y1="40" x2="78" y2="40" stroke="#2b3c4d"/>
                <circle cx="40" cy="40" r="4" fill="#e6a23c"/>
              </svg>
              <svg width="58" height="66" viewBox="0 0 58 66" fill="none">
                <path d="M29 3L53 12V32C53 47 41 58 29 63C17 58 5 47 5 32V12L29 3Z" fill="#18222c" stroke="#d4a359" stroke-width="2"/>
                <polygon points="29,18 33,27 43,28 35,34 38,44 29,39 20,44 23,34 15,28 25,27" fill="#d4a359" opacity="0.88"/>
              </svg>
              <span class="stamp-classified">${done ? "VERIFIED" : "CLASSIFIED"}</span>
            </div>
            <div class="prog-wrap">
              <div class="prog-meta"><span>DECODING PROGRESS</span><span>${pct}% // ${countVerified()}/${D.branches.length}</span></div>
              <div class="prog-track"><div class="prog-fill" style="width:${pct}%"></div></div>
            </div>
          </div>
        </div>

        ${verifyHtml}

        ${br.id === "BR-08" ? "" : `
          <div class="section-label" style="margin-bottom:10px;">RECOVERED EVIDENCE RECORDS // ${br.id} (${brFiles.length} ITEMS)</div>
          <div class="ev-grid">${brFiles.map(renderEvidenceCard).join("")}</div>
        `}

        ${renderFieldResources()}
      `;

      document.getElementById("brOpenTerm").onclick = openTerminal;
      document.getElementById("brHintBtn").onclick = () => { state.hintsUsed[br.id] = true; saveState(); renderMainPane(); };
      const tBtn = document.getElementById("branchTokenBtn");
      const tIn = document.getElementById("branchTokenIn");
      if (tBtn && tIn) {
        const go = async () => {
          const res = await verifyBranchToken(br.id, tIn.value);
          const fb = document.getElementById("branchVerifyFb");
          if (fb) { fb.textContent = res.msg; fb.className = "verify-feedback " + (res.ok ? "ok" : "err"); }
        };
        tBtn.onclick = go;
        tIn.onkeydown = (e) => { if (e.key === "Enter") go(); };
      }
      if (br.id === "BR-08" && unlocked) bindFinalRecon();
      bindCardButtons(host);
      return;
    }

    if (activeTab === "audio") {
      const wavs = D.files.filter((f) => f.type === "WAV");
      host.innerHTML = `
        <div class="lab-panel">
          <div class="section-label">FORENSIC AUDIO LAB // SPECTROGRAM • STEREO L−R • REVERSE TAPE • DTMF</div>
          <div class="lab-controls">
            <select id="audioFileSelect" class="input" style="max-width:300px;">
              ${wavs.map((w) => `<option value="${w.url}">${w.id} — ${w.filename}</option>`).join("")}
            </select>
            <select id="audioModeSelect" class="input" style="max-width:190px;">
              <option value="stereo">Stereo Mix (L+R)</option>
              <option value="L">Left Channel (L)</option>
              <option value="R">Right Channel (R)</option>
              <option value="diff">Phase Cancel (L − R)</option>
            </select>
            <select id="audioMaxFreq" class="input" style="max-width:130px;">
              <option value="5500">Max 5.5 kHz</option>
              <option value="3500">Max 3.5 kHz</option>
              <option value="8000">Max 8.0 kHz</option>
            </select>
            <button class="btn btn-amber" id="audioRevBtn">REVERSE</button>
            <button class="btn btn-solid-amber" id="audioPlayBtn">PLAY</button>
            <label class="btn btn-ghost" style="cursor:pointer;">UPLOAD WAV<input type="file" id="audioUpload" accept=".wav,audio/*" style="display:none"/></label>
          </div>
          <div id="audioStatus" class="mono" style="font-size:11px;color:var(--text-dim);margin-bottom:8px;">Select a reel to render waveform &amp; spectrogram.</div>
          <div class="section-label">WAVEFORM</div>
          <canvas id="audioWaveCanvas" class="lab-canvas" width="840" height="86" style="margin-bottom:12px;"></canvas>
          <div class="section-label">FULL-REEL FFT SPECTROGRAM</div>
          <canvas id="audioSpecCanvas" class="lab-canvas" width="840" height="250"></canvas>
          <div id="audioDtmfOut" class="output-box">DTMF detector idle.</div>
        </div>
        ${renderFieldResources()}`;
      HaldenAudioLab.bindUI();
      HaldenAudioLab.loadAudioUrl(wavs[0].url, wavs[0].filename);
      return;
    }

    if (activeTab === "image") {
      const imgs = D.files.filter((f) => f.type === "PNG");
      host.innerHTML = `
        <div class="lab-panel">
          <div class="section-label">OPTICS &amp; IMAGE LAB // RGB ISOLATION • LSB BIT-PLANE • PIXEL DIFF • BINARY PNG CARVER</div>
          <div class="lab-controls">
            <select id="imgFileSelect" class="input" style="max-width:300px;">
              ${imgs.map((i) => `<option value="${i.url}">${i.id} — ${i.filename}</option>`).join("")}
            </select>
            <select id="imgFilterMode" class="input" style="max-width:170px;">
              <option value="normal">Normal RGB</option>
              <option value="R">Red Channel</option>
              <option value="G">Green Channel</option>
              <option value="B">Blue Channel</option>
              <option value="R_GRAY">Red (Grayscale)</option>
              <option value="G_GRAY">Green (Grayscale)</option>
              <option value="B_GRAY">Blue (Grayscale)</option>
              <option value="LSB">LSB Bit-Plane</option>
            </select>
            <label style="font-size:11px;color:var(--text-dim);">Contrast <input id="imgContrast" type="range" min="0.5" max="4" step="0.25" value="1" style="width:76px;vertical-align:middle;"></label>
            <label style="font-size:11px;color:var(--text-dim);"><input id="imgInvert" type="checkbox"> Invert</label>
            <button class="btn btn-amber" id="imgDiffBtn">DIFF A vs B</button>
            <button class="btn" id="imgCarveBtn">CARVE .DAT</button>
          </div>
          <canvas id="imgLabCanvas" class="lab-canvas" style="max-height:380px;object-fit:contain;"></canvas>
          <div id="imgLabOut" class="output-box">Select an image or click DIFF A vs B / CARVE .DAT.</div>
        </div>
        <div class="lab-panel">
          <div class="section-label">CCTV FRAME-STEP VIDEO ANALYZER // CAM-C2 (16 FRAMES)</div>
          <div class="lab-controls">
            <button class="btn btn-solid-amber" id="cctvPlayBtn">PLAY</button>
            <button class="btn btn-ghost" id="cctvPrevBtn">FRAME −1</button>
            <button class="btn btn-ghost" id="cctvNextBtn">FRAME +1</button>
            <input id="cctvScrub" type="range" min="0" max="15" value="0" style="width:200px;">
            <span id="cctvFrameLabel" class="status-pill amber">FRAME 01 / 16</span>
            <a class="btn btn-ghost" href="downloads/05_MEDIA/CCTV_CAM_C2_LOOP.gif" download>DL CAM-C2 .GIF</a>
            <a class="btn btn-ghost" href="downloads/08_FIELD_MEDIA/SURVEILLANCE_NORTH_GATE.gif" download>DL CAM-N4 .GIF</a>
            <a class="btn btn-ghost" href="downloads/08_FIELD_MEDIA/HALL_C_PRESSURE_FEED.gif" download>DL SCADA .GIF</a>
          </div>
          <canvas id="cctvCanvas" class="lab-canvas" width="480" height="270" style="max-width:560px;"></canvas>
        </div>`;
      HaldenImageLab.bindUI();
      HaldenImageLab.inspectImage(imgs[0].url);
      HaldenImageLab.renderCCTVFrame(0);
      return;
    }

    if (activeTab === "map") {
      host.innerHTML = `
        <div class="lab-panel">
          <div class="section-label">HALDEN STATION // MULTI-LAYER MAP &amp; WIND PLUME SIMULATOR</div>
          <div class="lab-controls">
            <button class="btn btn-amber" id="mapToggle1994">TOGGLE 1994 BLUEPRINT OVERLAY</button>
            <button class="btn btn-danger" id="mapTogglePlume">TOGGLE WSW 245° GAS PLUME</button>
            <a class="btn btn-ghost" href="pages/weather_archive_2009.html" target="_blank">OPEN 2009 WEATHER BUREAU ↗</a>
          </div>
          <div id="mapSvgHost"></div>
          <div id="mapPinInfo" class="output-box">Click any pin on the map (Hall C, RDR-C2, Muster A, Muster B, Hatch C-94, Culvert) to inspect field notes.</div>
        </div>
        <div class="lab-panel">
          <div class="section-label">DD → DDM COORDINATE CONVERTER</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <input id="mapLatIn" class="input" style="max-width:170px;" placeholder="Lat DD (e.g. 37.0000)" />
            <input id="mapLonIn" class="input" style="max-width:170px;" placeholder="Lon DD (e.g. -122.0000)" />
            <button class="btn btn-amber" id="mapConvBtn">CONVERT TO DDM</button>
            <span id="mapConvOut" class="mono" style="color:#6bd4a5;font-size:13px;"></span>
          </div>
        </div>`;
      HaldenMapLab.bindUI();
    }
  }

  function renderFinalReconHtml(unlocked) {
    if (!unlocked) {
      return `<div class="verify-portal locked"><div class="section-label" style="color:#e87e72;">FINAL SYNTHESIS LOCKED</div><div class="verify-prompt">Complete <strong>BR-07 (CUSTODY)</strong> to unlock the 7-point reconstruction and DDM coordinate submission.</div></div>`;
    }
    return `
      <div class="verify-portal">
        <div class="section-label" style="color:var(--amber);">FINAL RECONSTRUCTION &amp; DDM COORDINATE PORTAL</div>
        <div class="verify-prompt">Submit all 7 verified conclusions plus the assembled geocache coordinates in <strong>DDM format</strong>.</div>
        <div class="recon-grid">
          <div class="recon-field"><label>1. What caused the 01:52 silence?</label><input id="q1" class="input" placeholder="e.g. manual mute / EXEC-04"></div>
          <div class="recon-field"><label>2. Who warned on 11 Mar &amp; redirected crew?</label><input id="q2" class="input" placeholder="Last name or badge"></div>
          <div class="recon-field"><label>3. Ghost replacement hire (HS-0882)</label><input id="q3" class="input" placeholder="Last name or badge"></div>
          <div class="recon-field"><label>4. Clock skew added to official log (minutes)</label><input id="q4" class="input" placeholder="Number"></div>
          <div class="recon-field"><label>5. How did Varga exit unbadged?</label><input id="q5" class="input" placeholder="Tunnel / hatch ID"></div>
          <div class="recon-field"><label>6. Who secretly compiled the mirror archive?</label><input id="q6" class="input" placeholder="Last name or badge"></div>
          <div class="recon-field"><label>7. Why was the archive released in 2026?</label><input id="q7" class="input" placeholder="2 words"></div>
          <div class="recon-field"><label>8. FINAL GEOCACHE COORDINATES (DDM)</label><input id="qddm" class="input mono" placeholder="N XX° XX.XXX' W XXX° XX.XXX'"></div>
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;">
          <button class="btn btn-solid-amber" id="finalSubmitBtn">VERIFY RECONSTRUCTION &amp; DECRYPT DROP</button>
          ${state.finalSolved ? `<button class="btn" id="replayEndBtn">REPLAY ENDING CUTSCENE</button>` : ""}
        </div>
        <div id="finalResultHost"></div>
      </div>`;
  }

  function renderFinalSuccess(rev) {
    const h = document.getElementById("finalResultHost");
    if (!h) return;
    h.innerHTML = `<div class="ddm-box"><div class="section-label" style="color:#6bd4a5;">${rev.headline}</div><div class="coord-display" style="margin:6px 0;">${rev.ddm}</div><div class="mono" style="font-size:12px;color:var(--text-dim);margin-bottom:8px;">Decimal: ${rev.dec}</div><div style="font-size:13px;color:#e1ebf4;line-height:1.65;margin-bottom:8px;">${rev.epilogue}</div><div class="mono" style="font-size:11px;color:var(--amber);">— ${rev.signed}</div></div>`;
  }

  function bindFinalRecon() {
    if (state.finalSolved && state.finalDDMKey) decryptFinalReveal(state.finalDDMKey).then((r) => { revealedPayload = r; renderFinalSuccess(r); }).catch(() => {});
    document.getElementById("replayEndBtn")?.addEventListener("click", () => { if (revealedPayload) HaldenCutscenes.playEnding(revealedPayload); });
    document.getElementById("finalSubmitBtn").onclick = async () => {
      const fc = D.finalChecks;
      const checks = [
        ["1 (Cause)","q1",fc.q1_cause_hashes,false],["2 (Technician)","q2",fc.q2_tech_hashes,false],
        ["3 (Ghost hire)","q3",fc.q3_ghost_hashes,false],["4 (Clock skew)","q4",fc.q4_skew_hashes,false],
        ["5 (Escape)","q5",fc.q5_escape_hashes,false],["6 (Compiler)","q6",fc.q6_compiler_hashes,false],
        ["7 (Trigger)","q7",fc.q7_trigger_hashes,false],["8 (DDM)","qddm",fc.ddm_hashes,true],
      ];
      const failed = []; let ddmKey = null;
      for (const [label, id, hashes, isC] of checks) {
        const val = document.getElementById(id).value, n = isC ? normCoord(val) : normToken(val);
        if (!hashes.includes(await sha256(n))) failed.push(label); else if (isC) ddmKey = n;
      }
      const out = document.getElementById("finalResultHost");
      if (failed.length) { out.innerHTML = `<div class="hint-box" style="border-color:var(--red);color:#f3a39a;">Mismatch on: <strong>${failed.join(", ")}</strong>.</div>`; return; }
      state.verified["BR-08"] = true; state.finalSolved = true; state.finalDDMKey = ddmKey; saveState();
      revealedPayload = await decryptFinalReveal(ddmKey);
      renderLeftSidebar(); renderHeaderAndDrawer(); renderFinalSuccess(revealedPayload);
      setTimeout(() => HaldenCutscenes.playEnding(revealedPayload), 500);
    };
  }

  function switchTab(tab, pushHistory = true) {
    activeTab = tab;
    if (pushHistory) pushNav(null, null);
    renderMainPane();
  }

  function renderShell() { renderLeftSidebar(); renderMainPane(); renderHeaderAndDrawer(); }

  function mountMiniTerminal() {
    const out = document.getElementById("miniTermOut"), inp = document.getElementById("miniTermIn");
    const head = document.getElementById("miniTermHead"), box = document.getElementById("miniTermBox");
    if (!out || !inp) return;
    head.onclick = () => box.classList.toggle("collapsed");
    inp.onkeydown = async (e) => {
      if (e.key !== "Enter") return;
      const cmd = inp.value.trim(); inp.value = "";
      if (!cmd) return;
      out.textContent += `\n> ${cmd}\n`;
      const res = await HaldenTerminal.execute(cmd);
      out.textContent += (res.cls === "clear" ? "" : (res.text || "")).slice(0, 420) + "\n";
      out.scrollTop = out.scrollHeight;
    };
  }

  function init() {
    // Mission timer
    setInterval(() => {
      const el = document.getElementById("missionTimer");
      if (!el) return;
      const s = Math.floor((Date.now() - sessionStart) / 1000);
      el.textContent = `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
    }, 1000);

    document.querySelectorAll(".mode-tab").forEach((t) => { t.onclick = () => switchTab(t.dataset.tab); });

    // Quick Query search
    const runQuery = () => {
      const q = document.getElementById("openByIdInput").value.trim().toUpperCase();
      if (!q) return;
      const f = D.files.find((x) => x.id === q || x.filename.toUpperCase().includes(q));
      if (f) { openFileModal(f.id); document.getElementById("openByIdInput").value = ""; }
      else toast("Record not found: " + q, "err");
    };
    document.getElementById("openByIdInput").onkeydown = (e) => { if (e.key === "Enter") runQuery(); };
    document.getElementById("quickQueryBtn").onclick = runQuery;

    // Right status drawer
    const openDrawer = () => { document.body.classList.add("drawer-open"); pushNav(null, "drawer"); };
    document.getElementById("toggleDrawerBtn").onclick = () => document.body.classList.contains("drawer-open") ? closeModals() : openDrawer();
    document.getElementById("closeDrawerBtn").onclick = () => closeModals();
    document.getElementById("drawerBackdrop").onclick = () => closeModals();

    // Quick credential submit inside drawer
    document.getElementById("quickCredBtn").onclick = async () => {
      const inp = document.getElementById("quickCredInput"), val = inp.value.trim(); if (!val) return;
      for (const br of D.branches) {
        if (br.id === "BR-08" || !isUnlocked(br)) continue;
        const h1 = await sha256(normToken(val)), h2 = await sha256(normToken(val).replace(/[^A-Z0-9]/g, ""));
        if (br.token_hashes.includes(h1) || br.token_hashes.includes(h2)) { await verifyBranchToken(br.id, val); inp.value = ""; return; }
      }
      toast("Token did not match any unlocked branch.", "err");
    };

    const notesEl = document.getElementById("sideNotes");
    notesEl.value = HaldenNotebook.load().freeNote || "";
    notesEl.oninput = () => { const nb = HaldenNotebook.load(); nb.freeNote = notesEl.value; HaldenNotebook.save(nb); };

    document.getElementById("openTermBtn").onclick = openTerminal;
    document.getElementById("closeTermBtn").onclick = () => closeModals();
    document.getElementById("openNbBtn").onclick = () => { HaldenNotebook.renderModal(); document.getElementById("notebookModal").classList.add("open"); pushNav(null, "notebook"); };
    document.getElementById("replayIntroBtn").onclick = () => HaldenCutscenes.playOpening();
    document.getElementById("fileBackBtn").onclick = () => history.back();
    document.querySelectorAll("[data-close-modal]").forEach((b) => b.onclick = () => closeModals());

    document.getElementById("resetInvBtn").onclick = () => {
      if (!confirm("Reset all verified branches and investigation progress?")) return;
      localStorage.removeItem(STATE_KEY); state = loadState(); selectedBranch = "BR-01"; activeTab = "briefing";
      revealedPayload = null; renderShell(); toast("Case reset.", "amber");
    };

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeModals();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); document.getElementById("termOverlay").classList.contains("open") ? closeModals() : openTerminal(); }
    });

    // Mount full terminal + mini terminal
    HaldenTerminal.mount({
      outputEl: document.getElementById("termOutput"),
      inputEl: document.getElementById("termInput"),
      getStateCb: () => state,
      onActionCb: async (act, payload) => {
        if (act === "openFile") openFileModal(payload);
        else if (act === "tab") { closeModals(false); switchTab(payload); }
        else if (act === "unlock1994") { HaldenMapLab.unlock1994(); closeModals(false); switchTab("map"); }
        else if (act === "audio") { closeModals(false); switchTab("audio"); if (payload) setTimeout(() => { document.getElementById("audioFileSelect").value = payload; HaldenAudioLab.loadAudioUrl(payload); }, 60); }
        else if (act === "inspectImage") { closeModals(false); switchTab("image"); if (payload) setTimeout(() => { document.getElementById("imgFileSelect").value = payload; HaldenImageLab.inspectImage(payload); }, 60); }
        else if (act === "runDiff") { closeModals(false); switchTab("image"); setTimeout(() => HaldenImageLab.runPixelDiff(), 60); }
        else if (act === "carveDat") { closeModals(false); switchTab("image"); setTimeout(() => HaldenImageLab.carveUnknownDat(), 60); }
        else if (act === "verify") return await verifyBranchToken(payload.branch, payload.token);
      },
    });
    mountMiniTerminal();

    // Restore initial URL hash or set default
    const initNav = readHash();
    selectedBranch = D.branches.some((b) => b.id === initNav.branch) ? initNav.branch : "BR-01";
    activeTab = ["briefing", "audio", "image", "map"].includes(initNav.tab) ? initNav.tab : "briefing";
    history.replaceState({ branch: selectedBranch, tab: activeTab, file: null, overlay: null }, "", hashFor({ branch: selectedBranch, tab: activeTab }));
    renderShell();

    // Chrome Back/Forward History handler!
    window.addEventListener("popstate", (e) => {
      navHistoryLock = true;
      const st = e.state || readHash();
      selectedBranch = st.branch || "BR-01";
      activeTab = st.tab || "briefing";
      renderShell();
      closeModals(false);
      if (st.overlay === "terminal") document.getElementById("termOverlay").classList.add("open");
      if (st.overlay === "notebook") { HaldenNotebook.renderModal(); document.getElementById("notebookModal").classList.add("open"); }
      if (st.overlay === "drawer") document.body.classList.add("drawer-open");
      if (st.file) openFileModal(st.file, false);
      navHistoryLock = false;
    });

    if (!state.introSeen) { state.introSeen = true; saveState(); HaldenCutscenes.playOpening(); }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
