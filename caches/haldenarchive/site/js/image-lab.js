/* Forensic Image & CCTV Lab: LSB Extractor, RGB Channel Isolator, Pixel Diff/XOR, Binary PNG Carver, CCTV Frame-Step Player */
window.HaldenImageLab = (function () {
  let loadedImg = null;
  let cctvPlaying = false;
  let cctvTimer = null;
  let cctvFrameIdx = 0;
  let cctvFrames = []; // Rendered forensic CCTV frames (16 frames matching CCTV_CAM_C2_LOOP.gif)

  function loadImgFromUrl(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Could not load " + url));
      img.src = url;
    });
  }

  function applyFilter(img, canvas, mode, contrast = 1.0, invert = false) {
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0);
    if (mode === "normal" && contrast === 1.0 && !invert) return;
    const id = ctx.getImageData(0, 0, img.width, img.height);
    const d = id.data;
    for (let i = 0; i < d.length; i += 4) {
      let r = d[i], g = d[i + 1], b = d[i + 2];
      if (mode === "R") { r = r; g = 0; b = 0; }
      else if (mode === "G") { r = 0; g = g; b = 0; }
      else if (mode === "B") { r = 0; g = 0; b = b; }
      else if (mode === "R_GRAY") { r = g = b = d[i]; }
      else if (mode === "G_GRAY") { r = g = b = d[i + 1]; }
      else if (mode === "B_GRAY") { r = g = b = d[i + 2]; }
      else if (mode === "LSB") { r = (r & 1) * 255; g = (g & 1) * 255; b = (b & 1) * 255; }
      if (contrast !== 1.0) {
        r = Math.max(0, Math.min(255, (r - 128) * contrast + 128));
        g = Math.max(0, Math.min(255, (g - 128) * contrast + 128));
        b = Math.max(0, Math.min(255, (b - 128) * contrast + 128));
      }
      if (invert) { r = 255 - r; g = 255 - g; b = 255 - b; }
      d[i] = r; d[i + 1] = g; d[i + 2] = b;
    }
    ctx.putImageData(id, 0, 0);
  }

  function extractLSBString(img) {
    const tmp = document.createElement("canvas");
    tmp.width = img.width; tmp.height = img.height;
    const ctx = tmp.getContext("2d");
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, img.width, img.height).data;
    // Extract RGB bytes skipping alpha channel
    const rgbBits = [];
    const maxBytes = 240;
    for (let i = 0; i < d.length && rgbBits.length < maxBytes * 8; i += 4) {
      rgbBits.push(d[i] & 1, d[i + 1] & 1, d[i + 2] & 1);
    }
    let out = "";
    for (let b = 0; b + 8 <= rgbBits.length; b += 8) {
      let val = 0;
      for (let k = 0; k < 8; k++) val = (val << 1) | rgbBits[b + k];
      if (val === 0) break;
      out += val >= 32 && val <= 126 ? String.fromCharCode(val) : ".";
    }
    return out;
  }

  async function inspectImage(url) {
    const canvas = document.getElementById("imgLabCanvas");
    const out = document.getElementById("imgLabOut");
    const mode = document.getElementById("imgFilterMode")?.value || "normal";
    const contrast = Number(document.getElementById("imgContrast")?.value || 1.0);
    const invert = Boolean(document.getElementById("imgInvert")?.checked);
    try {
      loadedImg = await loadImgFromUrl(url);
      applyFilter(loadedImg, canvas, mode, contrast, invert);
      const lsb = extractLSBString(loadedImg);
      out.textContent = `IMAGE: ${url} (${loadedImg.width}x${loadedImg.height})\nMODE: ${mode.toUpperCase()} | CONTRAST: ${contrast}x\n\nLSB BIT-PLANE PREVIEW:\n${lsb.startsWith("HALDEN_LSB::") ? lsb : "(No HALDEN_LSB header at offset 0 — try RGB isolation or DIFF mode)"}`;
    } catch (e) {
      out.textContent = "ERROR: " + e.message;
    }
  }

  function rerenderFilter() {
    if (!loadedImg) return;
    const canvas = document.getElementById("imgLabCanvas");
    const mode = document.getElementById("imgFilterMode")?.value || "normal";
    const contrast = Number(document.getElementById("imgContrast")?.value || 1.0);
    const invert = Boolean(document.getElementById("imgInvert")?.checked);
    applyFilter(loadedImg, canvas, mode, contrast, invert);
  }

  async function runPixelDiff() {
    const canvas = document.getElementById("imgLabCanvas");
    const out = document.getElementById("imgLabOut");
    const gain = 10;
    try {
      const [imgA, imgB] = await Promise.all([
        loadImgFromUrl("downloads/05_MEDIA/CCTV_DIFF_FRAME_A.png"),
        loadImgFromUrl("downloads/05_MEDIA/CCTV_DIFF_FRAME_B.png"),
      ]);
      const w = imgA.width, h = imgA.height;
      const cA = document.createElement("canvas"); cA.width = w; cA.height = h;
      const cB = document.createElement("canvas"); cB.width = w; cB.height = h;
      cA.getContext("2d").drawImage(imgA, 0, 0);
      cB.getContext("2d").drawImage(imgB, 0, 0);
      const dA = cA.getContext("2d").getImageData(0, 0, w, h).data;
      const dB = cB.getContext("2d").getImageData(0, 0, w, h).data;
      canvas.width = w; canvas.height = h;
      const res = canvas.getContext("2d").createImageData(w, h);
      let changed = 0;
      for (let i = 0; i < dA.length; i += 4) {
        const dr = Math.abs(dA[i] - dB[i]);
        const dg = Math.abs(dA[i + 1] - dB[i + 1]);
        const db = Math.abs(dA[i + 2] - dB[i + 2]);
        if (dr + dg + db > 15) changed++;
        res.data[i] = Math.min(255, dr * gain);
        res.data[i + 1] = Math.min(255, dg * gain);
        res.data[i + 2] = Math.min(255, db * gain);
        res.data[i + 3] = 255;
      }
      canvas.getContext("2d").putImageData(res, 0, 0);
      loadedImg = null;
      out.textContent = `PIXEL DIFF COMPLETE: CCTV_DIFF_FRAME_A.png vs CCTV_DIFF_FRAME_B.png\nDELTA GAIN: ${gain}x | CHANGED PIXELS: ${changed}\nInspect canvas above to read hidden layer.`;
    } catch (e) {
      out.textContent = "DIFF ERROR: " + e.message;
    }
  }

  async function carveUnknownDat() {
    const out = document.getElementById("imgLabOut");
    try {
      const resp = await fetch("downloads/06_TECHNICAL/UNKNOWN_FORMAT.dat");
      const buf = new Uint8Array(await resp.arrayBuffer());
      const sig = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];
      let offset = -1;
      for (let i = 0; i < buf.length - 8; i++) {
        if (sig.every((v, k) => buf[i + k] === v)) { offset = i; break; }
      }
      if (offset < 0) { out.textContent = "No embedded PNG found."; return; }
      const pngBytes = buf.slice(offset);
      const blobUrl = URL.createObjectURL(new Blob([pngBytes], { type: "image/png" }));
      loadedImg = await loadImgFromUrl(blobUrl);
      const canvas = document.getElementById("imgLabCanvas");
      applyFilter(loadedImg, canvas, document.getElementById("imgFilterMode")?.value || "normal", 1.0, false);
      out.textContent = `CARVED EMBEDDED PNG FROM UNKNOWN_FORMAT.dat AT OFFSET 0x${offset.toString(16).toUpperCase()} (${pngBytes.length} bytes)!\nTIP: Switch Filter Mode to RED / GREEN / BLUE to isolate each overlapping plane!`;
    } catch (e) {
      out.textContent = "CARVE ERROR: " + e.message;
    }
  }

  // Genuine frame-step CCTV analyzer mirroring CCTV_CAM_C2_LOOP.gif (16 frames, Flash Frame 09!)
  function buildCCTVFrames() {
    if (cctvFrames.length) return;
    const ledSeq = [1,0,1,1,0,1,0,0,1,1,1,0,1,0,0,1];
    for (let fi = 0; fi < 16; fi++) {
      const c = document.createElement("canvas");
      c.width = 480; c.height = 270;
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#060b08"; ctx.fillRect(0, 0, 480, 270);
      ctx.strokeStyle = "#22402d"; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(135, 64); ctx.moveTo(480, 0); ctx.lineTo(345, 64);
      ctx.moveTo(0, 270); ctx.lineTo(135, 200); ctx.moveTo(480, 270); ctx.lineTo(345, 200); ctx.stroke();
      ctx.strokeRect(135, 64, 210, 136);
      // Hall C door
      ctx.fillStyle = "#0d1812"; ctx.fillRect(192, 82, 96, 118);
      ctx.strokeStyle = "#3f7d56"; ctx.strokeRect(192, 82, 96, 118);
      // Badge reader
      ctx.fillStyle = "#285038"; ctx.fillRect(298, 126, 16, 24);
      ctx.fillStyle = ledSeq[fi] ? "#e2a442" : "#112016";
      ctx.beginPath(); ctx.arc(306, 135, 3, 0, Math.PI * 2); ctx.fill();
      // Approaching figure holding TAPE-09C canister
      if (fi < 11) {
        const sx = 82 + fi * 14;
        ctx.fillStyle = "#16261d";
        ctx.beginPath(); ctx.arc(sx, 128, 10, 0, Math.PI * 2); ctx.fill();
        ctx.fillRect(sx - 9, 139, 18, 44);
        ctx.fillStyle = "#53b878"; ctx.fillRect(sx + 8, 152, 10, 13);
      }
      // Hidden Flash Frame 09 (index 8)!
      if (fi === 8) {
        ctx.fillStyle = "#050907"; ctx.fillRect(36, 70, 408, 128);
        ctx.strokeStyle = "#e2a442"; ctx.lineWidth = 2; ctx.strokeRect(36, 70, 408, 128);
        ctx.fillStyle = "#ffcc6e"; ctx.font = "bold 30px monospace";
        ctx.fillText("EXEC-04 // 01:52", 90, 120);
        ctx.fillStyle = "#e2a442"; ctx.font = "bold 16px monospace";
        ctx.fillText("MANUAL MUTE CONFIRMED", 132, 152);
        ctx.fillStyle = "#4fd17e"; ctx.font = "14px monospace";
        ctx.fillText("KEY: TAPE-09C / 25", 160, 178);
      }
      // HUD
      const sec = 55 + fi;
      const mm = 30 + Math.floor(sec / 60);
      const ss = sec % 60;
      ctx.fillStyle = "#0d1410"; ctx.fillRect(0, 0, 480, 24); ctx.fillRect(0, 246, 480, 24);
      ctx.fillStyle = "#67d890"; ctx.font = "12px monospace";
      ctx.fillText("CAM-C2  HALL_C_DOOR", 12, 16);
      ctx.fillStyle = fi % 2 === 0 ? "#df5b4b" : "#3a7d52";
      ctx.fillText(`F${String(fi + 1).padStart(2, "0")}/16 REC`, 392, 16);
      ctx.fillStyle = "#8bc8a0";
      ctx.fillText(`2009-03-14  02:${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")} UTC`, 12, 262);
      cctvFrames.push(c);
    }
  }

  function renderCCTVFrame(idx) {
    buildCCTVFrames();
    cctvFrameIdx = (idx + 16) % 16;
    const canvas = document.getElementById("cctvCanvas");
    if (!canvas) return;
    canvas.width = 480; canvas.height = 270;
    canvas.getContext("2d").drawImage(cctvFrames[cctvFrameIdx], 0, 0);
    const lbl = document.getElementById("cctvFrameLabel");
    if (lbl) lbl.textContent = `FRAME ${String(cctvFrameIdx + 1).padStart(2, "0")} / 16`;
    const scrub = document.getElementById("cctvScrub");
    if (scrub) scrub.value = cctvFrameIdx;
  }

  function toggleCCTVPlay() {
    cctvPlaying = !cctvPlaying;
    const btn = document.getElementById("cctvPlayBtn");
    if (btn) btn.textContent = cctvPlaying ? "PAUSE" : "PLAY";
    clearInterval(cctvTimer);
    if (cctvPlaying) {
      cctvTimer = setInterval(() => renderCCTVFrame(cctvFrameIdx + 1), 210);
    }
  }

  function bindUI() {
    const sel = document.getElementById("imgFileSelect");
    const mode = document.getElementById("imgFilterMode");
    const con = document.getElementById("imgContrast");
    const inv = document.getElementById("imgInvert");
    const diffBtn = document.getElementById("imgDiffBtn");
    const carveBtn = document.getElementById("imgCarveBtn");
    if (sel) sel.onchange = () => inspectImage(sel.value);
    if (mode) mode.onchange = rerenderFilter;
    if (con) con.oninput = rerenderFilter;
    if (inv) inv.onchange = rerenderFilter;
    if (diffBtn) diffBtn.onclick = runPixelDiff;
    if (carveBtn) carveBtn.onclick = carveUnknownDat;

    const pBtn = document.getElementById("cctvPlayBtn");
    const prevBtn = document.getElementById("cctvPrevBtn");
    const nextBtn = document.getElementById("cctvNextBtn");
    const scrub = document.getElementById("cctvScrub");
    if (pBtn) pBtn.onclick = toggleCCTVPlay;
    if (prevBtn) prevBtn.onclick = () => { if (cctvPlaying) toggleCCTVPlay(); renderCCTVFrame(cctvFrameIdx - 1); };
    if (nextBtn) nextBtn.onclick = () => { if (cctvPlaying) toggleCCTVPlay(); renderCCTVFrame(cctvFrameIdx + 1); };
    if (scrub) scrub.oninput = () => { if (cctvPlaying) toggleCCTVPlay(); renderCCTVFrame(Number(scrub.value)); };
  }

  return { bindUI, inspectImage, runPixelDiff, carveUnknownDat, renderCCTVFrame };
})();
