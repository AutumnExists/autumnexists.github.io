/* THE HALDEN ARCHIVE — Main Workspace Controller */
(function () {
  const STATE_KEY = "halden_state_v1";
  const D = window.HALDEN_DATA;

  let state = loadState();
  let selectedBranch = "BR-01";
  let activeTab = "briefing"; // briefing | files | audio | image | map | verify
  let revealedPayload = null;

  function loadState() {
    try {
      return JSON.parse(localStorage.getItem(STATE_KEY)) || {
        verified: {},
        viewed: ["DOC-003"],
        hintsUsed: {},
        introSeen: false,
        finalSolved: false,
        finalDDMKey: null,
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

  // SHA-256 helper (Web Crypto with pure-JS fallback for file:// safety)
  async function sha256(str) {
    if (window.crypto && window.crypto.subtle) {
      const buf = await window.crypto.subtle.digest("SHA-256", new TextEncoder().encode(str));
      return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
    }
    return sha256Fallback(str);
  }

  function sha256Fallback(ascii) {
    function rr(v, a) { return (v >>> a) | (v << (32 - a)); }
    const m = Math.pow, maxW = m(2, 32);
    let res = "", words = [], len = ascii.length * 8;
    const hash = [], k = [];
    let p = 0; const isComp = {};
    for (let c = 2; p < 64; c++) {
      if (!isComp[c]) {
        for (let i = 0; i < 313; i += c) isComp[i] = c;
        hash[p] = (m(c, 0.5) * maxW) | 0;
        k[p++] = (m(c, 1 / 3) * maxW) | 0;
      }
    }
    ascii += "\x80";
    while ((ascii.length % 64) - 56) ascii += "\x00";
    for (let i = 0; i < ascii.length; i++) {
      const j = ascii.charCodeAt(i);
      words[i >> 2] |= j << (((3 - i) % 4) * 8);
    }
    words[words.length] = (len / maxW) | 0;
    words[words.length] = len;
    for (let j = 0; j < words.length;) {
      const w = words.slice(j, j += 16), oh = hash.slice(0);
      for (let i = 0; i < 64; i++) {
        const w15 = w[i - 15], w2 = w[i - 2];
        const a = hash[0], e = hash[4];
        const t1 = hash[7] + (rr(e, 6) ^ rr(e, 11) ^ rr(e, 25)) + ((e & hash[5]) ^ (~e & hash[6])) + k[i] +
          (w[i] = i < 16 ? w[i] : (w[i - 16] + (rr(w15, 7) ^ rr(w15, 18) ^ (w15 >>> 3)) + w[i - 7] + (rr(w2, 17) ^ rr(w2, 19) ^ (w2 >>> 10))) | 0);
        const t2 = (rr(a, 2) ^ rr(a, 13) ^ rr(a, 22)) + ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
        hash.unshift((t1 + t2) | 0); hash[4] = (hash[4] + t1) | 0; hash.length = 8;
      }
      for (let i = 0; i < 8; i++) hash[i] = (hash[i] + oh[i]) | 0;
    }
    for (let i = 0; i < 8; i++) for (let j = 3; j + 1; j--) {
      const b = (hash[i] >> (j * 8)) & 255;
      res += ((b < 16) ? 0 : "") + b.toString(16);
    }
    return res;
  }

  function normToken(s) {
    return (s || "").trim().toUpperCase().replace(/\s+/g, " ");
  }
  function normCoord(s) {
    return (s || "").toUpperCase().replace(/[^A-Z0-9.]/g, "");
  }

  async function decryptFinalReveal(coordKey) {
    const keyHex = await sha256(coordKey);
    const keyBytes = [];
    for (let i = 0; i < keyHex.length; i += 2) keyBytes.push(parseInt(keyHex.slice(i, i + 2), 16));
    const encBin = atob(D.encryptedReveal);
    const dec = new Uint8Array(encBin.length);
    for (let i = 0; i < encBin.length; i++) dec[i] = encBin.charCodeAt(i) ^ keyBytes[i % keyBytes.length];
    return JSON.parse(new TextDecoder().decode(dec));
  }

  function isBranchUnlocked(br) {
    if (!br.unlock_requires || !br.unlock_requires.length) return true;
    return br.unlock_requires.every((req) => state.verified[req]);
  }

  function countVerified() {
    return D.branches.filter((b) => state.verified[b.id]).length;
  }

  function accessLevelLabel() {
    const n = countVerified();
    if (n >= 8 || state.finalSolved) return { text: "ACCESS: FULL", cls: "access-pill full" };
    if (n >= 5) return { text: "ACCESS: ADVANCED", cls: "access-pill" };
    if (n >= 1) return { text: "ACCESS: ELEVATED", cls: "access-pill" };
    return { text: "ACCESS: RESTRICTED", cls: "access-pill" };
  }

  async function verifyBranchToken(branchId, rawInput) {
    const br = D.branches.find((b) => b.id === branchId);
    if (!br) return { ok: false, msg: "ERROR: Unknown branch." };
    if (!isBranchUnlocked(br)) return { ok: false, msg: `LOCKED: Complete ${br.unlock_requires.join(", ")} first.` };
    if (branchId === "BR-08") return { ok: false, msg: "Use the Final Reconstruction form inside the VERIFY tab." };

    const t1 = normToken(rawInput);
    const t2 = t1.replace(/[^A-Z0-9]/g, "");
    const h1 = await sha256(t1);
    const h2 = await sha256(t2);
    if (br.token_hashes.includes(h1) || br.token_hashes.includes(h2)) {
      state.verified[branchId] = true;
      saveState();
      renderShell();
      toast(`${branchId} (${br.code}) VERIFIED — CLEARANCE GRANTED`);
      return { ok: true, msg: `VERIFIED: ${br.cred_label}` };
    }
    toast(`Token rejected for ${branchId}`, "err");
    return { ok: false, msg: `ERROR 403: INVALID TOKEN FOR ${branchId}. Re-examine evidence or view the branch hint.` };
  }

  function markViewed(fileId) {
    if (!state.viewed.includes(fileId)) {
      state.viewed.unshift(fileId);
      if (state.viewed.length > 20) state.viewed.pop();
      saveState();
    }
    renderRightSidebar();
  }

  function openFileModal(fileId) {
    const f = D.files.find((x) => x.id === fileId);
    if (!f) { toast("Record not found: " + fileId, "err"); return; }
    markViewed(f.id);
    const body = document.getElementById("fileModalBody");
    document.getElementById("fileModalTitle").textContent = `${f.id} // ${f.path}`;
    const bm = HaldenNotebook.isBookmarked(f.id);
    let mediaHtml = "";
    if (f.type === "PNG" || f.type === "SVG") {
      mediaHtml = `<div style="margin:12px 0;text-align:center;background:#040705;border:1px solid var(--border);padding:8px;"><img src="${f.url}" style="max-width:100%;max-height:360px;"/></div>`;
    } else if (f.type === "GIF") {
      mediaHtml = `<div style="margin:12px 0;text-align:center;background:#040705;border:1px solid var(--border);padding:8px;"><img src="${f.url}" style="max-width:100%;max-height:300px;"/><div class="t-dim" style="font-size:11px;margin-top:6px;">Tip: Open inside IMAGE LAB for frame-by-frame stepping (Frame 09!).</div></div>`;
    } else if (f.type === "WAV") {
      mediaHtml = `<div style="margin:12px 0;"><audio controls src="${f.url}" style="width:100%;"></audio><div class="t-dim" style="font-size:11px;margin-top:6px;">Tip: Open inside AUDIO LAB for Spectrogram & Stereo L-R Phase Cancellation!</div></div>`;
    }
    body.innerHTML = `
      <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px;">
        <span class="badge amber">${f.branch}</span>
        <span class="badge">${f.type}</span>
        <span class="badge cyan">${f.size} BYTES</span>
        ${f.redacted ? '<span class="badge redacted">REDACTED LAYER</span>' : ''}
        ${f.has_hidden_layer ? '<span class="badge amber">FORENSIC ANOMALY</span>' : ''}
      </div>
      <div style="font-size:12px;color:var(--text-main);margin-bottom:8px;">${f.description}</div>
      <div style="font-size:10.5px;color:var(--text-dim);word-break:break-all;margin-bottom:10px;">SHA-256: ${f.sha256}</div>
      ${mediaHtml}
      ${f.preview ? `<pre class="output-box" style="max-height:280px;color:#cde0d4;">${f.preview.replace(/</g, "&lt;")}</pre>` : ''}
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px;">
        <a class="btn" href="${f.url}" download="${f.filename}">DOWNLOAD ${f.filename}</a>
        <button class="btn btn-amber" id="modalBookmarkBtn">${bm ? "BOOKMARKED ★" : "BOOKMARK ☆"}</button>
        ${f.type === "WAV" ? `<button class="btn" id="modalSendAudio">OPEN IN AUDIO LAB</button>` : ""}
        ${(f.type === "PNG" || f.type === "GIF" || f.type === "DAT") ? `<button class="btn" id="modalSendImg">OPEN IN IMAGE LAB</button>` : ""}
        ${f.branch === "BR-05" ? `<button class="btn" id="modalSendMap">OPEN IN MAP LAB</button>` : ""}
      </div>
    `;
    document.getElementById("modalBookmarkBtn").onclick = () => {
      const now = HaldenNotebook.toggleBookmark(f.id);
      document.getElementById("modalBookmarkBtn").textContent = now ? "BOOKMARKED ★" : "BOOKMARK ☆";
      toast(now ? `Bookmarked ${f.id}` : `Removed bookmark ${f.id}`);
    };
    const sa = document.getElementById("modalSendAudio");
    if (sa) sa.onclick = () => { closeModals(); switchTab("audio"); setTimeout(() => { document.getElementById("audioFileSelect").value = f.url; HaldenAudioLab.loadAudioUrl(f.url, f.filename); }, 60); };
    const si = document.getElementById("modalSendImg");
    if (si) si.onclick = () => { closeModals(); switchTab("image"); setTimeout(() => { if (f.type === "DAT") HaldenImageLab.carveUnknownDat(); else if (f.type === "GIF") HaldenImageLab.renderCCTVFrame(0); else { document.getElementById("imgFileSelect").value = f.url; HaldenImageLab.inspectImage(f.url); } }, 60); };
    const sm = document.getElementById("modalSendMap");
    if (sm) sm.onclick = () => { closeModals(); switchTab("map"); };
    document.getElementById("fileModal").classList.add("open");
  }

  function closeModals() {
    document.querySelectorAll(".modal-backdrop").forEach((m) => m.classList.remove("open"));
  }

  function renderLeftSidebar() {
    const list = document.getElementById("branchList");
    list.innerHTML = "";
    for (const br of D.branches) {
      const unlocked = isBranchUnlocked(br);
      const done = Boolean(state.verified[br.id]);
      const btn = document.createElement("button");
      btn.className = "branch-card" + (selectedBranch === br.id ? " selected" : "") + (!unlocked ? " locked" : "");
      const statusTxt = done ? "VERIFIED" : !unlocked ? "LOCKED" : "ACTIVE";
      const statusCls = done ? "status-verified" : !unlocked ? "status-locked" : "status-active";
      btn.innerHTML = `
        <div class="branch-card-top"><span>${br.code}</span><span style="font-size:10px;color:var(--text-dim);">${br.id}</span></div>
        <div class="branch-card-sub"><span>${br.title}</span><span class="${statusCls}">${statusTxt}</span></div>
      `;
      btn.onclick = () => {
        selectedBranch = br.id;
        activeTab = br.id === "BR-08" ? "verify" : "briefing";
        renderShell();
      };
      list.appendChild(btn);
    }
    const meta = document.getElementById("caseMeta");
    meta.textContent = `CASE ${D.stats.caseId}\nOPEN | ${countVerified()}/${D.stats.totalBranches} branches\n${D.stats.totalFiles} downloadable files`;
  }

  function renderRightSidebar() {
    const pill = document.getElementById("accessPill");
    const al = accessLevelLabel();
    pill.textContent = al.text;
    pill.className = al.cls;

    const creds = document.getElementById("credList");
    creds.innerHTML = D.branches.map((br) => {
      const held = Boolean(state.verified[br.id]);
      return `<div class="cred-item ${held ? "held" : ""}">${held ? "■ " : "□ "}${br.cred_label}</div>`;
    }).join("");

    const br = D.branches.find((b) => b.id === selectedBranch) || D.branches[0];
    const rel = document.getElementById("relatedList");
    rel.innerHTML = br.file_ids.slice(0, 6).map((fid) => `<button class="mini-link" data-open="${fid}">${fid}</button>`).join("");
    rel.querySelectorAll("[data-open]").forEach((b) => b.onclick = () => openFileModal(b.dataset.open));

    const vw = document.getElementById("viewedList");
    vw.innerHTML = state.viewed.slice(0, 6).map((fid) => `<button class="mini-link" data-open="${fid}">${fid}</button>`).join("");
    vw.querySelectorAll("[data-open]").forEach((b) => b.onclick = () => openFileModal(b.dataset.open));
  }

  function renderFileCard(f) {
    return `
      <div class="file-card">
        <div class="file-card-head">
          <span class="file-id">${f.id} // ${f.branch}</span>
          <span class="badge ${f.redacted ? "redacted" : f.has_hidden_layer ? "amber" : ""}">${f.type}${f.redacted ? " *" : ""}</span>
        </div>
        <div class="file-name">${f.filename}</div>
        <div class="file-desc">${f.description}</div>
        <div class="file-actions">
          <button class="btn" data-open="${f.id}">INSPECT</button>
          <a class="btn btn-dim" href="${f.url}" download="${f.filename}">DL</a>
        </div>
      </div>`;
  }

  function renderMainPane() {
    document.querySelectorAll(".mode-tab").forEach((t) => {
      t.classList.toggle("active", t.dataset.tab === activeTab);
    });
    const host = document.getElementById("mainScroll");
    const br = D.branches.find((b) => b.id === selectedBranch) || D.branches[0];
    const unlocked = isBranchUnlocked(br);
    const done = Boolean(state.verified[br.id]);

    if (activeTab === "briefing") {
      const brFiles = D.files.filter((f) => br.file_ids.includes(f.id));
      const hintShown = Boolean(state.hintsUsed[br.id]);
      host.innerHTML = `
        <div class="dossier-box ${done ? "" : "amber-edge"}">
          <div class="dossier-kicker">
            HALDEN STATION // INTERNAL OVERSIGHT DIVISION<br>
            CASE: ${D.stats.caseId}  &nbsp;|&nbsp;  BRANCH: ${br.id} — ${br.code} (${br.title})<br>
            ARCHIVE STATUS: ${done ? "BRANCH VERIFIED" : unlocked ? "UNDER INVESTIGATION" : "LOCKED"}<span class="cursor-block"></span>
          </div>
          <h2 class="dossier-title">${br.title} INVESTIGATION</h2>
          <div class="dossier-body">${br.brief}</div>
          <div style="margin-top:12px;font-size:11.5px;color:var(--amber);">CROSS-BRANCH NOTE: ${br.fragment_hint}</div>
          ${!unlocked ? `<div class="hint-box" style="border-color:var(--red);color:#f0a89f;">LOCKED — Complete <strong>${br.unlock_requires.join(", ")}</strong> first to unlock this dossier branch.</div>` : ""}
          <div style="margin-top:14px;display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn" id="brOpenTerm">OPEN TERMINAL</button>
            <button class="btn btn-amber" id="brHintBtn">${hintShown ? "VIEW HINT (1/1 USED)" : "REVEAL HINT (1 ALLOWED)"}</button>
            <button class="btn btn-dim" id="brGoVerify">SUBMIT TOKEN</button>
          </div>
          ${hintShown ? `<div class="hint-box"><strong>SINGLE HINT [${br.id}]:</strong> "${br.hint}"</div>` : ""}
        </div>

        <div class="section-label" style="margin-bottom:8px;">ASSIGNED EVIDENCE RECORDS (${brFiles.length})</div>
        <div class="file-grid">${brFiles.map(renderFileCard).join("")}</div>
      `;
      document.getElementById("brOpenTerm").onclick = () => document.getElementById("termOverlay").classList.add("open");
      document.getElementById("brGoVerify").onclick = () => switchTab("verify");
      document.getElementById("brHintBtn").onclick = () => {
        state.hintsUsed[br.id] = true;
        saveState();
        renderMainPane();
      };
      host.querySelectorAll("[data-open]").forEach((b) => b.onclick = () => openFileModal(b.dataset.open));
      return;
    }

    if (activeTab === "files") {
      host.innerHTML = `
        <div class="dossier-box">
          <div class="dossier-kicker">DOWNLOADABLE ARCHIVE DIRECTORY // ${D.files.length} GENUINE FORENSIC FILES</div>
          <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap;">
            <input id="fileSearch" class="input" style="max-width:340px;" placeholder="Filter by ID, filename, type, branch..." />
            <select id="fileBranchFilter" class="input" style="max-width:160px;">
              <option value="">ALL BRANCHES</option>
              ${D.branches.map((b) => `<option value="${b.id}">${b.id} ${b.code}</option>`).join("")}
            </select>
          </div>
        </div>
        <div id="allFilesGrid" class="file-grid">${D.files.map(renderFileCard).join("")}</div>
      `;
      const applyF = () => {
        const q = document.getElementById("fileSearch").value.toLowerCase();
        const bf = document.getElementById("fileBranchFilter").value;
        const hits = D.files.filter((f) => (!bf || f.branch === bf) && (!q || `${f.id} ${f.filename} ${f.type} ${f.description} ${f.path}`.toLowerCase().includes(q)));
        const g = document.getElementById("allFilesGrid");
        g.innerHTML = hits.map(renderFileCard).join("");
        g.querySelectorAll("[data-open]").forEach((b) => b.onclick = () => openFileModal(b.dataset.open));
      };
      document.getElementById("fileSearch").oninput = applyF;
      document.getElementById("fileBranchFilter").onchange = applyF;
      host.querySelectorAll("[data-open]").forEach((b) => b.onclick = () => openFileModal(b.dataset.open));
      return;
    }

    if (activeTab === "audio") {
      const wavs = D.files.filter((f) => f.type === "WAV");
      host.innerHTML = `
        <div class="lab-panel">
          <div class="section-label">FORENSIC AUDIO LAB // SPECTROGRAM • STEREO L−R PHASE CANCELLER • DTMF DETECTOR</div>
          <div class="lab-controls">
            <select id="audioFileSelect" class="input" style="max-width:300px;">
              ${wavs.map((w) => `<option value="${w.url}">${w.id} — ${w.filename}</option>`).join("")}
            </select>
            <select id="audioModeSelect" class="input" style="max-width:190px;">
              <option value="stereo">STEREO MIX (L+R)</option>
              <option value="L">LEFT ONLY (L)</option>
              <option value="R">RIGHT ONLY (R)</option>
              <option value="diff">PHASE CANCEL (L − R)</option>
            </select>
            <select id="audioMaxFreq" class="input" style="max-width:140px;">
              <option value="5500">MAX 5.5 kHz</option>
              <option value="3500">MAX 3.5 kHz</option>
              <option value="8000">MAX 8.0 kHz</option>
            </select>
            <button class="btn" id="audioPlayBtn">PLAY</button>
            <label class="btn btn-dim" style="cursor:pointer;">UPLOAD WAV<input type="file" id="audioUpload" accept=".wav,audio/*" style="display:none"/></label>
          </div>
          <div id="audioStatus" class="t-dim" style="font-size:11px;margin-bottom:8px;">Select a reel above to render waveform & FFT spectrogram.</div>
          <div class="section-label">WAVEFORM</div>
          <canvas id="audioWaveCanvas" class="lab-canvas" width="840" height="90" style="margin-bottom:10px;"></canvas>
          <div class="section-label">FULL-REEL FFT SPECTROGRAM (GREEN → AMBER → WHITE-HOT)</div>
          <canvas id="audioSpecCanvas" class="lab-canvas" width="840" height="250"></canvas>
          <div id="audioDtmfOut" class="output-box" style="margin-top:10px;">DTMF detector idle.</div>
        </div>
      `;
      HaldenAudioLab.bindUI();
      HaldenAudioLab.loadAudioUrl(wavs[0].url, wavs[0].filename);
      return;
    }

    if (activeTab === "image") {
      const imgs = D.files.filter((f) => f.type === "PNG");
      host.innerHTML = `
        <div class="lab-panel">
          <div class="section-label">FORENSIC IMAGE LAB // RGB ISOLATION • LSB BIT-PLANE • PIXEL DIFF • BINARY PNG CARVER</div>
          <div class="lab-controls">
            <select id="imgFileSelect" class="input" style="max-width:290px;">
              ${imgs.map((i) => `<option value="${i.url}">${i.id} — ${i.filename}</option>`).join("")}
            </select>
            <select id="imgFilterMode" class="input" style="max-width:170px;">
              <option value="normal">NORMAL RGB</option>
              <option value="R">RED CHANNEL</option>
              <option value="G">GREEN CHANNEL</option>
              <option value="B">BLUE CHANNEL</option>
              <option value="R_GRAY">RED (GRAYSCALE)</option>
              <option value="G_GRAY">GREEN (GRAYSCALE)</option>
              <option value="B_GRAY">BLUE (GRAYSCALE)</option>
              <option value="LSB">LSB BIT-PLANE</option>
            </select>
            <label style="font-size:10px;color:var(--text-dim);">CON <input id="imgContrast" type="range" min="0.5" max="4" step="0.25" value="1" style="width:76px;vertical-align:middle;"></label>
            <label style="font-size:10px;color:var(--text-dim);"><input id="imgInvert" type="checkbox"> INV</label>
            <button class="btn btn-amber" id="imgDiffBtn">DIFF A vs B</button>
            <button class="btn" id="imgCarveBtn">CARVE .DAT</button>
          </div>
          <canvas id="imgLabCanvas" class="lab-canvas" style="max-height:380px;object-fit:contain;"></canvas>
          <div id="imgLabOut" class="output-box">Select an image or click DIFF A vs B / CARVE .DAT.</div>
        </div>

        <div class="lab-panel">
          <div class="section-label">CCTV FRAME-STEP VIDEO ANALYZER // CAM-C2 (16 FRAMES — MATCHES CCTV_CAM_C2_LOOP.GIF)</div>
          <div class="lab-controls">
            <button class="btn" id="cctvPlayBtn">PLAY</button>
            <button class="btn btn-dim" id="cctvPrevBtn">FRAME −1</button>
            <button class="btn btn-dim" id="cctvNextBtn">FRAME +1</button>
            <input id="cctvScrub" type="range" min="0" max="15" value="0" style="width:200px;">
            <span id="cctvFrameLabel" class="badge amber">FRAME 01 / 16</span>
            <a class="btn btn-dim" href="downloads/05_MEDIA/CCTV_CAM_C2_LOOP.gif" download="CCTV_CAM_C2_LOOP.gif">DOWNLOAD GIF</a>
          </div>
          <canvas id="cctvCanvas" class="lab-canvas" width="480" height="270" style="max-width:560px;"></canvas>
        </div>
      `;
      HaldenImageLab.bindUI();
      HaldenImageLab.inspectImage(imgs[0].url);
      HaldenImageLab.renderCCTVFrame(0);
      return;
    }

    if (activeTab === "map") {
      host.innerHTML = `
        <div class="lab-panel">
          <div class="section-label">HALDEN STATION // INTERACTIVE MULTI-LAYER MAP & PLUME SIMULATOR</div>
          <div class="lab-controls">
            <button class="btn btn-amber" id="mapToggle1994">TOGGLE 1994 BLUEPRINT OVERLAY</button>
            <button class="btn btn-danger" id="mapTogglePlume">TOGGLE WSW 245° GAS PLUME</button>
          </div>
          <div id="mapSvgHost"></div>
          <div id="mapPinInfo" class="output-box" style="color:var(--text-main);">Click any pin on the map (Hall C, RDR-C2, Muster A, Muster B, Hatch C-94, Culvert) to inspect field notes.</div>
        </div>
        <div class="lab-panel">
          <div class="section-label">DD → DDM COORDINATE CONVERTER UTILITY</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <input id="mapLatIn" class="input" style="max-width:170px;" placeholder="Lat DD (e.g. 37.0000)" />
            <input id="mapLonIn" class="input" style="max-width:170px;" placeholder="Lon DD (e.g. -122.0000)" />
            <button class="btn" id="mapConvBtn">CONVERT TO DDM</button>
            <span id="mapConvOut" style="color:var(--green);font-size:13px;"></span>
          </div>
        </div>
      `;
      HaldenMapLab.bindUI();
      return;
    }

    if (activeTab === "verify") {
      if (br.id === "BR-08") {
        if (!unlocked) {
          host.innerHTML = `<div class="dossier-box amber-edge"><h2 class="dossier-title">FINAL SYNTHESIS LOCKED</h2><div class="dossier-body">Complete <strong>BR-07 (CUSTODY)</strong> first to unlock the final 7-point reconstruction & DDM geocache submission console.</div></div>`;
          return;
        }
        host.innerHTML = `
          <div class="dossier-box">
            <div class="dossier-kicker">BR-08 // FINAL RECONSTRUCTION & FIELD CACHE DROP</div>
            <h2 class="dossier-title">CASE HA-0903 — SUBMIT COMPLETE FINDINGS</h2>
            <div class="dossier-body">Every conclusion must match verified archive evidence. Combine all six numeric fragments discovered across the branches to submit the geocache coordinates in <strong>DDM format</strong> (e.g., <code>N XX° XX.XXX' W XXX° XX.XXX'</code>).</div>
          </div>
          <div class="lab-panel">
            <div class="recon-grid">
              <div class="recon-field"><label>1. What caused the 01:52 silence?</label><input id="q1" class="input" placeholder="e.g. manual mute / EXEC-04"></div>
              <div class="recon-field"><label>2. Who warned on 11 Mar & redirected crew?</label><input id="q2" class="input" placeholder="Last name or badge"></div>
              <div class="recon-field"><label>3. Name of ghost replacement hire (HS-0882)</label><input id="q3" class="input" placeholder="Last name or badge"></div>
              <div class="recon-field"><label>4. Clock skew added to official log (minutes)</label><input id="q4" class="input" placeholder="Number"></div>
              <div class="recon-field"><label>5. How did Varga exit unbadged?</label><input id="q5" class="input" placeholder="Tunnel / hatch ID"></div>
              <div class="recon-field"><label>6. Who secretly compiled the mirror archive?</label><input id="q6" class="input" placeholder="Last name or badge"></div>
              <div class="recon-field"><label>7. Why was the archive released in 2026?</label><input id="q7" class="input" placeholder="2 words (e.g. Cole's bid)"></div>
              <div class="recon-field"><label>8. FINAL GEOCACHE COORDINATES (DDM)</label><input id="qddm" class="input" placeholder="N XX° XX.XXX' W XXX° XX.XXX'"></div>
            </div>
            <div style="display:flex;gap:8px;">
              <button class="btn" id="finalSubmitBtn">VERIFY RECONSTRUCTION & DECRYPT DROP</button>
              ${state.finalSolved ? `<button class="btn btn-amber" id="replayEndBtn">REPLAY ENDING CUTSCENE</button>` : ""}
            </div>
            <div id="finalResultHost"></div>
          </div>
        `;
        if (state.finalSolved && state.finalDDMKey) {
          decryptFinalReveal(state.finalDDMKey).then((rev) => {
            revealedPayload = rev;
            renderFinalSuccess(rev);
          }).catch(() => {});
        }
        document.getElementById("replayEndBtn")?.addEventListener("click", () => {
          if (revealedPayload) HaldenCutscenes.playEnding(revealedPayload);
        });
        document.getElementById("finalSubmitBtn").onclick = handleFinalSubmit;
        return;
      }

      // Standard Branch BR-01..BR-07 token verification
      host.innerHTML = `
        <div class="dossier-box ${done ? "" : "amber-edge"}">
          <div class="dossier-kicker">VERIFICATION CONSOLE // ${br.id} — ${br.code}</div>
          <h2 class="dossier-title">${done ? "CLEARANCE ALREADY VERIFIED" : "SUBMIT BRANCH TOKEN"}</h2>
          <div class="dossier-body">${br.prompt}</div>
          <div style="display:flex;gap:8px;margin-top:14px;max-width:520px;">
            <input id="branchTokenIn" class="input" placeholder="Enter reconstructed token..." ${!unlocked ? "disabled" : ""}>
            <button class="btn" id="branchTokenBtn" ${!unlocked ? "disabled" : ""}>SUBMIT</button>
          </div>
          <div id="branchVerifyOut" class="output-box" style="margin-top:12px;">${done ? "VERIFIED: " + br.cred_label : unlocked ? "Awaiting token submission." : "LOCKED: Complete " + br.unlock_requires.join(", ")}</div>
        </div>
      `;
      document.getElementById("branchTokenBtn").onclick = async () => {
        const res = await verifyBranchToken(br.id, document.getElementById("branchTokenIn").value);
        document.getElementById("branchVerifyOut").textContent = res.msg;
      };
    }
  }

  function renderFinalSuccess(rev) {
    const h = document.getElementById("finalResultHost");
    if (!h) return;
    h.innerHTML = `
      <div class="ddm-box">
        <div class="section-label" style="color:var(--green);">${rev.headline}</div>
        <div class="coord-display" style="margin:8px 0;">${rev.ddm}</div>
        <div style="font-size:12px;color:var(--text-dim);margin-bottom:10px;">Decimal Degrees: ${rev.dec}</div>
        <div style="font-size:12.5px;color:#d6e6dc;line-height:1.65;margin-bottom:10px;">${rev.epilogue}</div>
        <div style="font-size:11px;color:var(--amber);font-weight:700;">— ${rev.signed}</div>
      </div>
    `;
  }

  async function handleFinalSubmit() {
    const fc = D.finalChecks;
    const checks = [
      ["1 (Cause)", "q1", fc.q1_cause_hashes, false],
      ["2 (Technician)", "q2", fc.q2_tech_hashes, false],
      ["3 (Ghost hire)", "q3", fc.q3_ghost_hashes, false],
      ["4 (Clock skew)", "q4", fc.q4_skew_hashes, false],
      ["5 (Escape path)", "q5", fc.q5_escape_hashes, false],
      ["6 (Compiler)", "q6", fc.q6_compiler_hashes, false],
      ["7 (Release trigger)", "q7", fc.q7_trigger_hashes, false],
      ["8 (DDM Coordinates)", "qddm", fc.ddm_hashes, true],
    ];
    const failed = [];
    let ddmKey = null;
    for (const [label, id, hashes, isCoord] of checks) {
      const val = document.getElementById(id).value;
      const n = isCoord ? normCoord(val) : normToken(val);
      const h = await sha256(n);
      if (!hashes.includes(h)) failed.push(label);
      else if (isCoord) ddmKey = n;
    }
    const out = document.getElementById("finalResultHost");
    if (failed.length) {
      out.innerHTML = `<div class="hint-box" style="border-color:var(--red);color:#f3a39a;">INCOMPLETE / MISMATCHED ITEMS: <strong>${failed.join(", ")}</strong>. Re-verify your evidence fragments.</div>`;
      toast("Final verification failed on " + failed.length + " item(s)", "err");
      return;
    }
    state.verified["BR-08"] = true;
    state.finalSolved = true;
    state.finalDDMKey = ddmKey;
    saveState();
    revealedPayload = await decryptFinalReveal(ddmKey);
    renderLeftSidebar();
    renderRightSidebar();
    renderFinalSuccess(revealedPayload);
    toast("CASE HA-0903 SOLVED — LAUNCHING ENDING TRANSMISSION");
    setTimeout(() => HaldenCutscenes.playEnding(revealedPayload), 600);
  }

  function switchTab(tab) {
    activeTab = tab;
    renderMainPane();
  }

  function renderShell() {
    renderLeftSidebar();
    renderMainPane();
    renderRightSidebar();
  }

  function init() {
    // Mode tabs
    document.querySelectorAll(".mode-tab").forEach((t) => {
      t.onclick = () => switchTab(t.dataset.tab);
    });

    // Open record by ID
    document.getElementById("openByIdInput").onkeydown = (e) => {
      if (e.key === "Enter") {
        const val = e.target.value.trim().toUpperCase();
        const f = D.files.find((x) => x.id === val || x.filename.toUpperCase().includes(val));
        if (f) { openFileModal(f.id); e.target.value = ""; }
        else toast("Record ID not found: " + val, "err");
      }
    };

    // Right sidebar credential quick-submit
    document.getElementById("quickCredBtn").onclick = async () => {
      const inp = document.getElementById("quickCredInput");
      const val = inp.value.trim();
      if (!val) return;
      // Try matching against any unlocked unverified branch
      let matched = false;
      for (const br of D.branches) {
        if (br.id === "BR-08" || !isBranchUnlocked(br)) continue;
        const h1 = await sha256(normToken(val));
        const h2 = await sha256(normToken(val).replace(/[^A-Z0-9]/g, ""));
        if (br.token_hashes.includes(h1) || br.token_hashes.includes(h2)) {
          await verifyBranchToken(br.id, val);
          inp.value = "";
          matched = true;
          break;
        }
      }
      if (!matched) toast("Credential not recognized for any unlocked branch.", "err");
    };

    // Persistent free-notes
    const notesEl = document.getElementById("sideNotes");
    notesEl.value = HaldenNotebook.load().freeNote || "";
    notesEl.oninput = () => {
      const nb = HaldenNotebook.load();
      nb.freeNote = notesEl.value;
      HaldenNotebook.save(nb);
    };

    // Top bar actions
    document.getElementById("openTermBtn").onclick = () => {
      document.getElementById("termOverlay").classList.add("open");
      setTimeout(() => document.getElementById("termInput").focus(), 40);
    };
    document.getElementById("closeTermBtn").onclick = () => document.getElementById("termOverlay").classList.remove("open");
    document.getElementById("openNbBtn").onclick = () => {
      HaldenNotebook.renderModal();
      document.getElementById("notebookModal").classList.add("open");
    };
    document.getElementById("replayIntroBtn").onclick = () => HaldenCutscenes.playOpening();
    document.getElementById("toggleCrtBtn").onclick = () => document.body.classList.toggle("crt");

    document.getElementById("resetInvBtn").onclick = () => {
      if (!confirm("Reset all verified branches and investigation history?")) return;
      localStorage.removeItem(STATE_KEY);
      state = loadState();
      selectedBranch = "BR-01";
      activeTab = "briefing";
      revealedPayload = null;
      renderShell();
      toast("Investigation state cleared.", "amber");
    };

    // Close modals
    document.querySelectorAll("[data-close-modal]").forEach((b) => b.onclick = closeModals);
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeModals();
        document.getElementById("termOverlay").classList.remove("open");
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        document.getElementById("termOverlay").classList.toggle("open");
        document.getElementById("termInput").focus();
      }
    });

    // Mount terminal
    HaldenTerminal.mount({
      outputEl: document.getElementById("termOutput"),
      inputEl: document.getElementById("termInput"),
      getStateCb: () => state,
      onActionCb: async (act, payload) => {
        if (act === "openFile") openFileModal(payload);
        else if (act === "tab") { document.getElementById("termOverlay").classList.remove("open"); switchTab(payload); }
        else if (act === "unlock1994") { HaldenMapLab.unlock1994(); document.getElementById("termOverlay").classList.remove("open"); switchTab("map"); }
        else if (act === "audio") { document.getElementById("termOverlay").classList.remove("open"); switchTab("audio"); if (payload) setTimeout(() => { document.getElementById("audioFileSelect").value = payload; HaldenAudioLab.loadAudioUrl(payload); }, 60); }
        else if (act === "inspectImage") { document.getElementById("termOverlay").classList.remove("open"); switchTab("image"); if (payload) setTimeout(() => { document.getElementById("imgFileSelect").value = payload; HaldenImageLab.inspectImage(payload); }, 60); }
        else if (act === "runDiff") { document.getElementById("termOverlay").classList.remove("open"); switchTab("image"); setTimeout(() => HaldenImageLab.runPixelDiff(), 60); }
        else if (act === "carveDat") { document.getElementById("termOverlay").classList.remove("open"); switchTab("image"); setTimeout(() => HaldenImageLab.carveUnknownDat(), 60); }
        else if (act === "verify") return await verifyBranchToken(payload.branch, payload.token);
      },
    });

    renderShell();

    // Auto-play opening cutscene on first visit!
    if (!state.introSeen) {
      state.introSeen = true;
      saveState();
      HaldenCutscenes.playOpening();
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
