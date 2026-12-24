/* Forensic Audio Lab: Waveform, Full-File FFT Spectrogram, Stereo L-R Phase Canceller, DTMF Readout */
window.HaldenAudioLab = (function () {
  let audioCtx = null;
  let currentBuffer = null;
  let currentSource = null;
  let currentUrl = null;
  let currentMode = "stereo"; // stereo | L | R | diff (L-R)
  let playing = false;
  let startTime = 0;
  let animId = null;

  function getCtx() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      audioCtx = new AC();
    }
    if (audioCtx.state === "suspended") audioCtx.resume();
    return audioCtx;
  }

  // Radix-2 Cooley-Tukey FFT (pure JS, fast & exact for spectrogram!)
  function fft(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) {
        [re[i], re[j]] = [re[j], re[i]];
        [im[i], im[j]] = [im[j], im[i]];
      }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const ang = -2 * Math.PI / len;
      const wlenR = Math.cos(ang), wlenI = Math.sin(ang);
      for (let i = 0; i < n; i += len) {
        let wr = 1, wi = 0;
        for (let j = 0; j < len / 2; j++) {
          const uR = re[i + j], uI = im[i + j];
          const vR = re[i + j + len / 2] * wr - im[i + j + len / 2] * wi;
          const vI = re[i + j + len / 2] * wi + im[i + j + len / 2] * wr;
          re[i + j] = uR + vR;
          im[i + j] = uI + vI;
          re[i + j + len / 2] = uR - vR;
          im[i + j + len / 2] = uI - vI;
          const nwr = wr * wlenR - wi * wlenI;
          wi = wr * wlenI + wi * wlenR;
          wr = nwr;
        }
      }
    }
  }

  function extractSamples(buffer, mode) {
    const len = buffer.length;
    const L = buffer.getChannelData(0);
    if (buffer.numberOfChannels < 2 || mode === "L") return L;
    const R = buffer.getChannelData(1);
    if (mode === "R") return R;
    const out = new Float32Array(len);
    if (mode === "diff") {
      for (let i = 0; i < len; i++) out[i] = Math.max(-1, Math.min(1, (L[i] - R[i]) * 1.4));
    } else {
      for (let i = 0; i < len; i++) out[i] = (L[i] + R[i]) * 0.5;
    }
    return out;
  }

  function renderWaveform(canvas, samples) {
    const ctx = canvas.getContext("2d");
    const w = canvas.width, h = canvas.height;
    ctx.fillStyle = "#040806";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#192d21";
    ctx.beginPath(); ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2); ctx.stroke();

    const step = Math.max(1, Math.floor(samples.length / w));
    ctx.strokeStyle = "#4fd17e";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x < w; x++) {
      let mn = 1, mx = -1;
      const start = x * step;
      for (let i = 0; i < step; i++) {
        const v = samples[start + i] || 0;
        if (v < mn) mn = v;
        if (v > mx) mx = v;
      }
      ctx.moveTo(x, (1 - mx) * 0.5 * h);
      ctx.lineTo(x, (1 - mn) * 0.5 * h);
    }
    ctx.stroke();
  }

  function renderSpectrogram(canvas, samples, sr, maxFreq = 6000) {
    const ctx = canvas.getContext("2d");
    const w = canvas.width, h = canvas.height;
    ctx.fillStyle = "#030604";
    ctx.fillRect(0, 0, w, h);

    const fftSize = 1024;
    const win = new Float32Array(fftSize);
    for (let i = 0; i < fftSize; i++) win[i] = 0.5 * (1 - Math.cos(2 * Math.PI * i / (fftSize - 1)));

    const maxBin = Math.min(fftSize / 2 - 1, Math.floor(maxFreq / (sr / fftSize)));
    const re = new Float32Array(fftSize);
    const im = new Float32Array(fftSize);
    const img = ctx.createImageData(w, h);

    for (let x = 0; x < w; x++) {
      const center = Math.floor((x / w) * samples.length);
      const start = Math.max(0, center - fftSize / 2);
      for (let i = 0; i < fftSize; i++) {
        re[i] = (samples[start + i] || 0) * win[i];
        im[i] = 0;
      }
      fft(re, im);

      for (let y = 0; y < h; y++) {
        const bin = Math.floor((1 - y / h) * maxBin);
        const mag = Math.sqrt(re[bin] * re[bin] + im[bin] * im[bin]);
        const db = Math.max(0, Math.min(1, (20 * Math.log10(mag + 1e-6) + 28) / 48));
        const idx = (y * w + x) * 4;
        // Crisp phosphor-green -> bright amber -> white-hot heatmap
        if (db < 0.45) {
          const t = db / 0.45;
          img.data[idx] = Math.floor(8 + t * 25);
          img.data[idx + 1] = Math.floor(14 + t * 145);
          img.data[idx + 2] = Math.floor(12 + t * 65);
        } else if (db < 0.8) {
          const t = (db - 0.45) / 0.35;
          img.data[idx] = Math.floor(33 + t * 205);
          img.data[idx + 1] = Math.floor(159 + t * 48);
          img.data[idx + 2] = Math.floor(77 - t * 20);
        } else {
          const t = (db - 0.8) / 0.2;
          img.data[idx] = 240 + Math.floor(t * 15);
          img.data[idx + 1] = 207 + Math.floor(t * 48);
          img.data[idx + 2] = 57 + Math.floor(t * 185);
        }
        img.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    // Frequency axis labels
    ctx.fillStyle = "rgba(226, 164, 66, 0.85)";
    ctx.font = "10px monospace";
    for (let f = 1000; f < maxFreq; f += 1000) {
      const y = Math.floor((1 - f / maxFreq) * h);
      ctx.fillText(f + " Hz", 6, y - 3);
      ctx.fillStyle = "rgba(79,209,126,0.18)";
      ctx.fillRect(0, y, w, 1);
      ctx.fillStyle = "rgba(226, 164, 66, 0.85)";
    }
  }

  // Detect DTMF sequence from samples
  function detectDTMF(samples, sr) {
    const rowF = [697, 770, 852, 941];
    const colF = [1209, 1336, 1477, 1633];
    const grid = [
      ["1","2","3","A"],
      ["4","5","6","B"],
      ["7","8","9","C"],
      ["*","0","#","D"],
    ];
    function goertzel(seg, freq) {
      const k = Math.round(seg.length * freq / sr);
      const w = 2 * Math.PI * k / seg.length;
      const coeff = 2 * Math.cos(w);
      let s0 = 0, s1 = 0, s2 = 0;
      for (let i = 0; i < seg.length; i++) {
        s0 = seg[i] + coeff * s1 - s2;
        s2 = s1; s1 = s0;
      }
      return s1 * s1 + s2 * s2 - coeff * s1 * s2;
    }
    const winN = Math.floor(sr * 0.08);
    let seq = [];
    let last = null;
    let streak = 0;
    for (let pos = 0; pos + winN < samples.length; pos += winN) {
      const seg = samples.subarray(pos, pos + winN);
      let energy = 0;
      for (let i = 0; i < seg.length; i++) energy += seg[i] * seg[i];
      if (energy / winN < 0.008) { last = null; streak = 0; continue; }
      let bestR = 0, bestRV = 0, bestC = 0, bestCV = 0;
      rowF.forEach((f, i) => { const v = goertzel(seg, f); if (v > bestRV) { bestRV = v; bestR = i; } });
      colF.forEach((f, i) => { const v = goertzel(seg, f); if (v > bestCV) { bestCV = v; bestC = i; } });
      if (bestRV > 4000 && bestCV > 4000) {
        const ch = grid[bestR][bestC];
        if (ch === last) streak++;
        else { last = ch; streak = 1; }
        if (streak === 2) seq.push(ch);
      } else { last = null; streak = 0; }
    }
    return seq.join("");
  }

  function stopPlayback() {
    if (currentSource) {
      try { currentSource.stop(); } catch (e) {}
      currentSource = null;
    }
    playing = false;
    if (animId) cancelAnimationFrame(animId);
  }

  function playCurrent() {
    if (!currentBuffer) return;
    stopPlayback();
    const ac = getCtx();
    const samples = extractSamples(currentBuffer, currentMode);
    const playBuf = ac.createBuffer(1, samples.length, currentBuffer.sampleRate);
    playBuf.getChannelData(0).set(samples);
    const src = ac.createBufferSource();
    src.buffer = playBuf;
    src.connect(ac.destination);
    src.onended = () => { playing = false; const el = document.getElementById("audioPlayBtn"); if (el) el.textContent = "PLAY"; };
    currentSource = src;
    startTime = ac.currentTime;
    playing = true;
    src.start();
    const el = document.getElementById("audioPlayBtn");
    if (el) el.textContent = "STOP";
  }

  async function loadAudioUrl(url, label) {
    stopPlayback();
    currentUrl = url;
    const status = document.getElementById("audioStatus");
    if (status) status.textContent = "LOADING " + (label || url) + "...";
    try {
      const resp = await fetch(url);
      const arr = await resp.arrayBuffer();
      await decodeAndRender(arr, label || url);
    } catch (e) {
      if (status) status.textContent = "ERROR loading audio (serve via http:// or use Upload WAV button): " + e.message;
    }
  }

  async function decodeAndRender(arrayBuf, label) {
    const ac = getCtx();
    currentBuffer = await ac.decodeAudioData(arrayBuf.slice(0));
    renderAll(label);
  }

  function renderAll(label) {
    if (!currentBuffer) return;
    const waveC = document.getElementById("audioWaveCanvas");
    const specC = document.getElementById("audioSpecCanvas");
    const maxFreq = Number(document.getElementById("audioMaxFreq")?.value || 5500);
    const samples = extractSamples(currentBuffer, currentMode);
    if (waveC) renderWaveform(waveC, samples);
    if (specC) renderSpectrogram(specC, samples, currentBuffer.sampleRate, maxFreq);
    const status = document.getElementById("audioStatus");
    if (status) {
      const dur = currentBuffer.duration.toFixed(2);
      const ch = currentBuffer.numberOfChannels === 2 ? "STEREO" : "MONO";
      status.textContent = `LOADED: ${label || currentUrl} | ${ch} | ${currentBuffer.sampleRate} Hz | ${dur}s | MODE: ${currentMode.toUpperCase()}`;
    }
    const dtmfOut = document.getElementById("audioDtmfOut");
    if (dtmfOut) {
      const d = detectDTMF(samples, currentBuffer.sampleRate);
      dtmfOut.textContent = d ? `DETECTED DTMF TONES: ${d}` : "NO STRONG DTMF SEQUENCE DETECTED (try L-R CANCEL on stereo reels!)";
    }
  }

  function bindUI() {
    const sel = document.getElementById("audioFileSelect");
    const modeSel = document.getElementById("audioModeSelect");
    const freqSel = document.getElementById("audioMaxFreq");
    const playBtn = document.getElementById("audioPlayBtn");
    const up = document.getElementById("audioUpload");
    if (!sel) return;

    sel.onchange = () => loadAudioUrl(sel.value, sel.options[sel.selectedIndex].text);
    modeSel.onchange = () => { currentMode = modeSel.value; renderAll(sel.options[sel.selectedIndex]?.text); };
    freqSel.onchange = () => renderAll(sel.options[sel.selectedIndex]?.text);
    playBtn.onclick = () => { if (playing) { stopPlayback(); playBtn.textContent = "PLAY"; } else playCurrent(); };
    if (up) {
      up.onchange = async () => {
        const f = up.files[0];
        if (!f) return;
        const buf = await f.arrayBuffer();
        await decodeAndRender(buf, f.name);
      };
    }
  }

  return { bindUI, loadAudioUrl, stopPlayback };
})();
