/* Cinematic Opening & Ending Cutscenes with Canvas + Web Audio API */
window.HaldenCutscenes = (function () {
  let ctxAudio = null;
  let muted = false;
  let active = false;
  let rafId = null;
  let timers = [];

  function ensureAudio() {
    if (muted) return null;
    if (!ctxAudio) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) ctxAudio = new AC();
    }
    if (ctxAudio && ctxAudio.state === "suspended") {
      ctxAudio.resume().catch(() => {});
    }
    return ctxAudio;
  }

  function tone(freq, dur, vol = 0.04, type = "sine") {
    const ac = ensureAudio();
    if (!ac) return;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(vol, ac.currentTime + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + dur);
    osc.connect(g);
    g.connect(ac.destination);
    osc.start();
    osc.stop(ac.currentTime + dur + 0.02);
  }

  function stopAll() {
    active = false;
    if (rafId) cancelAnimationFrame(rafId);
    timers.forEach((t) => clearTimeout(t));
    timers = [];
    const el = document.getElementById("cutsceneLayer");
    if (el) el.classList.remove("open");
  }

  function drawOpeningFrame(ctx, w, h, elapsed) {
    ctx.fillStyle = "#040806";
    ctx.fillRect(0, 0, w, h);

    // Subtle phosphor grid
    ctx.strokeStyle = "rgba(40, 82, 56, 0.25)";
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 36) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    for (let y = 0; y < h; y += 36) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }

    const s = elapsed / 1000;
    ctx.font = "bold 16px monospace";

    if (s < 4.5) {
      // Scene 1: Signal intercept — alarm bus muted at 01:52
      ctx.fillStyle = "#e2a442";
      ctx.font = "bold 14px monospace";
      ctx.fillText("INTERCEPT // HALDEN STATION — SECTOR 4", 36, 48);
      ctx.strokeStyle = "#4fd17e";
      ctx.lineWidth = 2;
      ctx.beginPath();
      const mid = h * 0.52;
      const mutedNow = s > 2.2;
      for (let x = 36; x < w - 36; x += 3) {
        const amp = mutedNow && x > w * 0.52 ? 1.5 : (mutedNow ? 36 : 44);
        const y = mid + Math.sin(x * 0.06 + s * 14) * amp * Math.sin(x * 0.015);
        if (x === 36) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.fillStyle = mutedNow ? "#df5b4b" : "#4fd17e";
      ctx.font = "bold 28px monospace";
      ctx.fillText(mutedNow ? "01:52:08 UTC — ALARM BUS MUTED" : "14 MAR 2009 // LIVE TELEMETRY", 36, 108);
      if (mutedNow) {
        ctx.fillStyle = "#e2a442";
        ctx.font = "14px monospace";
        ctx.fillText("ORIGIN: EXEC-04  //  MUTE OVERRIDE ENGAGED", 36, 140);
      }
    } else if (s < 9.2) {
      // Scene 2: Redacted work order & stamp
      ctx.fillStyle = "#0e1511";
      ctx.fillRect(60, 48, w - 120, h - 96);
      ctx.strokeStyle = "#2b4d38";
      ctx.strokeRect(60, 48, w - 120, h - 96);
      ctx.fillStyle = "#c8d6cd";
      ctx.font = "bold 18px monospace";
      ctx.fillText("WORK ORDER: WO-090311-C4  //  11 MAR 2009", 96, 104);
      ctx.font = "15px monospace";
      ctx.fillText("FROM: I. VARGA (HS-0419)  —  HALL C VENTILATION", 96, 140);
      ctx.fillStyle = "#e2a442";
      ctx.fillText('"DAMPER DMP-C4 FAILS CLOSED. IF THE ALARM IS MUTED,', 96, 190);
      ctx.fillText(' GAS WILL POOL IN THE LOWER BAY."', 96, 218);
      if (s > 6.4) {
        ctx.save();
        ctx.translate(w * 0.56, h * 0.62);
        ctx.rotate(-0.14);
        ctx.strokeStyle = "#df5b4b";
        ctx.lineWidth = 4;
        ctx.strokeRect(-140, -28, 280, 56);
        ctx.fillStyle = "#df5b4b";
        ctx.font = "bold 24px monospace";
        ctx.fillText("CLOSED: NO ACTION", -124, 9);
        ctx.restore();
      }
    } else if (s < 13.6) {
      // Scene 3: Cover-up collides with 2026 nomination
      ctx.fillStyle = "#e2a442";
      ctx.font = "bold 15px monospace";
      ctx.fillText("NEWS WIRE // 2026 FEDERAL CONFIRMATION", 48, 86);
      ctx.fillStyle = "#eef6f1";
      ctx.font = "bold 30px monospace";
      ctx.fillText("DAVID COLE NOMINATED", 48, 134);
      ctx.fillText("FOR PUBLIC OFFICE", 48, 174);
      const t = Math.min(1, (s - 9.2) / 3.2);
      ctx.fillStyle = "rgba(223, 91, 75, 0.18)";
      ctx.fillRect(48, 224, (w - 96) * t, 96);
      ctx.strokeStyle = "#df5b4b";
      ctx.strokeRect(48, 224, w - 96, 96);
      ctx.fillStyle = "#4fd17e";
      ctx.font = "bold 22px monospace";
      ctx.fillText("DEAD-MAN SWITCH TRIGGERED // SOURCE: H-0", 72, 268);
      ctx.font = "14px monospace";
      ctx.fillStyle = "#c8d6cd";
      ctx.fillText("40 RECOVERED RECORDS  •  8 INVESTIGATION BRANCHES  •  E. MARSH = ?", 72, 300);
    } else {
      // Scene 4: Terminal boot
      ctx.fillStyle = "#4fd17e";
      ctx.font = "bold 34px monospace";
      ctx.fillText("THE HALDEN ARCHIVE", 48, h * 0.42);
      ctx.font = "16px monospace";
      ctx.fillStyle = "#e2a442";
      ctx.fillText("BLACK ARCHIVE SYSTEM v4.7.2 // CASE HA-0903", 48, h * 0.51);
      ctx.fillStyle = "#9ab3a3";
      ctx.font = "13px monospace";
      ctx.fillText("CONNECTION: ESTABLISHED   |   ACCESS: RESTRICTED   |   STATUS: INCOMPLETE", 48, h * 0.59);
      ctx.fillText("FIND OUT WHAT HAPPENED. PROVE IT. RECOVER THE DROP.", 48, h * 0.66);
    }
  }

  function drawEndingFrame(ctx, w, h, elapsed, reveal) {
    ctx.fillStyle = "#040806";
    ctx.fillRect(0, 0, w, h);
    const s = elapsed / 1000;

    // Radar sweep background
    const cx = w / 2, cy = h / 2;
    ctx.strokeStyle = "rgba(79, 209, 126, 0.16)";
    for (let r = 60; r <= 240; r += 60) {
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
    }
    const ang = s * 1.6;
    ctx.strokeStyle = "rgba(79, 209, 126, 0.5)";
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(ang) * 240, cy + Math.sin(ang) * 240); ctx.stroke();

    if (s < 4.2) {
      ctx.fillStyle = "#df5b4b";
      ctx.font = "bold 20px monospace";
      ctx.fillText("EXPUNGING FABRICATED RECORD: E. MARSH (HS-0882)...", 44, 120);
      ctx.fillStyle = "#4fd17e";
      ctx.font = "bold 30px monospace";
      ctx.fillText("RESTORING: I. VARGA (HS-0419)", 44, 180);
      ctx.fillStyle = "#e2a442";
      ctx.font = "18px monospace";
      ctx.fillText("EXIT PATH CONFIRMED: 1994 CONDUIT / TUNNEL-04", 44, 232);
      ctx.fillStyle = "#c8d6cd";
      ctx.font = "15px monospace";
      ctx.fillText("ARCHIVE COMPILED: T. REYES   //   RELEASED BY: H-0 (2026)", 44, 274);
    } else if (s < 8.8) {
      ctx.fillStyle = "#4fd17e";
      ctx.font = "bold 18px monospace";
      ctx.fillText("TRIANGULATING ALL 6 VERIFIED DDM FRAGMENTS...", 44, 96);
      const frags = [
        "LAT DEG  [BR-04 / BR-05]  =>  LOCKED",
        "LAT MIN  [BR-03 DIFF]     =>  LOCKED",
        "LAT DEC  [BR-02 L-R DTMF] =>  LOCKED",
        "LON DEG  [BR-04 / BR-05]  =>  LOCKED",
        "LON MIN  [BR-04 XOR 0x30] =>  LOCKED",
        "LON DEC  [BR-07 SPEC #2]  =>  LOCKED",
      ];
      frags.forEach((txt, i) => {
        if (s > 4.4 + i * 0.55) {
          ctx.fillStyle = i % 2 === 0 ? "#4fd17e" : "#e2a442";
          ctx.font = "16px monospace";
          ctx.fillText(txt, 64, 152 + i * 34);
        }
      });
    } else {
      ctx.fillStyle = "#08120c";
      ctx.fillRect(54, 88, w - 108, h - 176);
      ctx.strokeStyle = "#4fd17e";
      ctx.lineWidth = 2;
      ctx.strokeRect(54, 88, w - 108, h - 176);
      ctx.fillStyle = "#e2a442";
      ctx.font = "bold 14px monospace";
      ctx.fillText("FINAL FIELD CACHE // VERIFIED DDM COORDINATES", 90, 140);
      ctx.fillStyle = "#4fd17e";
      ctx.font = "bold 36px monospace";
      ctx.fillText(reveal ? reveal.ddm : "VERIFIED", 90, 210);
      ctx.fillStyle = "#c8d6cd";
      ctx.font = "15px monospace";
      ctx.fillText("SIGNED: " + (reveal ? reveal.signed : "I. VARGA // H-0"), 90, 266);
      ctx.fillText("CASE HA-0903 — TRUTH RECONSTRUCTED.", 90, 304);
    }
  }

  function play(mode, revealData, onDone) {
    stopAll();
    active = true;
    const layer = document.getElementById("cutsceneLayer");
    const canvas = document.getElementById("cutsceneCanvas");
    const sub = document.getElementById("cutsceneSub");
    const skipBtn = document.getElementById("cutsceneSkip");
    const muteBtn = document.getElementById("cutsceneMute");
    layer.classList.add("open");

    const w = 900, h = 460;
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext("2d");

    const start = performance.now();
    const totalMs = mode === "opening" ? 16800 : 14500;

    if (mode === "opening") {
      tone(110, 1.4, 0.04, "triangle");
      timers.push(setTimeout(() => tone(880, 0.2, 0.05, "square"), 2200));
      timers.push(setTimeout(() => tone(196, 0.6, 0.04, "sawtooth"), 6400));
      timers.push(setTimeout(() => tone(440, 0.5, 0.04, "sine"), 9300));
      timers.push(setTimeout(() => tone(660, 0.9, 0.04, "triangle"), 13600));
    } else {
      tone(220, 1.0, 0.04, "sine");
      timers.push(setTimeout(() => tone(330, 0.8, 0.04, "sine"), 4300));
      timers.push(setTimeout(() => tone(523.25, 0.6, 0.05, "triangle"), 8800));
      timers.push(setTimeout(() => tone(659.25, 1.2, 0.05, "triangle"), 9200));
    }

    skipBtn.onclick = () => { stopAll(); if (onDone) onDone(); };
    muteBtn.onclick = () => {
      muted = !muted;
      muteBtn.textContent = muted ? "UNMUTE" : "MUTE";
    };

    function loop(now) {
      if (!active) return;
      const elapsed = now - start;
      const s = elapsed / 1000;
      if (mode === "opening") {
        drawOpeningFrame(ctx, w, h, elapsed);
        if (s < 4.5) sub.innerHTML = '14 March 2009. At <span class="amber">01:52 UTC</span>, Halden Station\'s alarm bus goes silent.';
        else if (s < 9.2) sub.innerHTML = 'Three days earlier, <span class="green">I. Varga</span> warned gas would pool in Hall C. <span class="red">D. Cole</span> closed the request.';
        else if (s < 13.6) sub.innerHTML = 'Years later, Cole is nominated for public office. Suddenly, <span class="green">40 buried records</span> surface online.';
        else sub.innerHTML = 'No explanation. No manual key. <span class="amber">Reconstruct what actually happened — and recover the final drop.</span>';
      } else {
        drawEndingFrame(ctx, w, h, elapsed, revealData);
        if (s < 4.2) sub.innerHTML = 'The ghost identity collapses. <span class="green">Ilona Varga survived</span> through the 1994 condensate tunnel.';
        else if (s < 8.8) sub.innerHTML = 'Six fragments from six independent branches converge on the <span class="amber">final field cache</span>.';
        else sub.innerHTML = 'Cache resolved: <span class="green">' + (revealData ? revealData.ddm : '') + '</span> — The custody receipt for TAPE-09C is waiting.';
      }
      if (elapsed >= totalMs) {
        stopAll();
        if (onDone) onDone();
        return;
      }
      rafId = requestAnimationFrame(loop);
    }
    rafId = requestAnimationFrame(loop);
  }

  return { playOpening: (cb) => play("opening", null, cb), playEnding: (rev, cb) => play("ending", rev, cb), stop: stopAll };
})();
