/* BLACK ARCHIVE SYSTEM v4.7.2 — Simulated Forensic Terminal Engine */
window.HaldenTerminal = (function () {
  let history = [];
  let histIdx = -1;
  let onAction = null; // Callback into app.js (open file, switch lab, verify branch, unlock 1994 map)
  let getState = null;

  const COMMANDS = [
    "HELP", "DIR", "LS", "CAT", "OPEN", "SEARCH", "GREP", "HASH", "HEX",
    "DECODE", "COMPARE", "TIMELINE", "MAP", "AUDIO", "IMAGE", "PERSONNEL",
    "CORRELATE", "VERIFY", "STATUS", "CLEAR",
    // Discoverable forensic commands
    "XOR", "CARVE", "LSB", "ZERO", "DIFF", "SPECTROGRAM", "BOOK", "MUTE",
  ];

  function findFile(q) {
    if (!q) return null;
    const ql = q.replace(/["']/g, "").toLowerCase();
    return window.HALDEN_DATA.files.find(
      (f) => f.id.toLowerCase() === ql || f.filename.toLowerCase() === ql || f.path.toLowerCase() === ql
    ) || window.HALDEN_DATA.files.find(
      (f) => f.filename.toLowerCase().includes(ql) || f.id.toLowerCase().includes(ql)
    );
  }

  function decodeBase32(str) {
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
    const clean = str.toUpperCase().replace(/[^A-Z2-7]/g, "");
    let bits = "";
    for (const c of clean) bits += alphabet.indexOf(c).toString(2).padStart(5, "0");
    let out = "";
    for (let i = 0; i + 8 <= bits.length; i += 8) out += String.fromCharCode(parseInt(bits.slice(i, i + 8), 2));
    return out;
  }

  function caesar(str, shift) {
    return str.replace(/[a-zA-Z]/g, (c) => {
      const base = c <= "Z" ? 65 : 97;
      return String.fromCharCode(((c.charCodeAt(0) - base + shift) % 26 + 26) % 26 + base);
    });
  }

  function vigenereDecrypt(str, key) {
    const k = key.toUpperCase().replace(/[^A-Z]/g, "");
    if (!k) return str;
    let ki = 0;
    return str.replace(/[a-zA-Z]/g, (c) => {
      const base = c <= "Z" ? 65 : 97;
      const sh = k.charCodeAt(ki++ % k.length) - 65;
      return String.fromCharCode(((c.charCodeAt(0) - base - sh + 26) % 26) + base);
    });
  }

  function railFenceDecrypt(str, rails = 3) {
    const n = str.length;
    const pat = Array.from({ length: rails }, () => Array(n).fill(false));
    let r = 0, step = 1;
    for (let i = 0; i < n; i++) {
      pat[r][i] = true;
      if (r === 0) step = 1;
      else if (r === rails - 1) step = -1;
      r += step;
    }
    let idx = 0;
    const grid = Array.from({ length: rails }, () => Array(n).fill(""));
    for (let rr = 0; rr < rails; rr++) {
      for (let i = 0; i < n; i++) {
        if (pat[rr][i]) grid[rr][i] = str[idx++];
      }
    }
    let out = "";
    r = 0; step = 1;
    for (let i = 0; i < n; i++) {
      out += grid[r][i];
      if (r === 0) step = 1;
      else if (r === rails - 1) step = -1;
      r += step;
    }
    return out;
  }

  async function runSingle(rawCmd, pipedInput) {
    const parts = rawCmd.trim().match(/(?:[^\s"]+|"[^"]*")+/g) || [];
    if (!parts.length) return { text: "", cls: "t-dim" };
    const cmd = parts[0].toUpperCase();
    const args = parts.slice(1).map((a) => a.replace(/^"|"$/g, ""));
    const state = getState ? getState() : { verified: {} };
    const files = window.HALDEN_DATA.files;

    if (cmd === "HELP") {
      return {
        cls: "t-ok",
        text: [
          "BLACK ARCHIVE SYSTEM v4.7.2 — COMMAND MATRIX",
          "---------------------------------------------------------------",
          "HELP                      Display command directory",
          "DIR | LS [folder]         List archive folders or files",
          "CAT <file|id>             Read text preview / metadata",
          "OPEN <file|id>            Open record in workspace viewer",
          "SEARCH <term>             Full-archive search (pipeable with |)",
          "GREP <term>               Exact line filter (use with |)",
          "HASH <file|id>            Print SHA-256 digest",
          "HEX <file|id> [offset]    Inspect raw hex bytes (default 0x00)",
          "DECODE <mode> <str> [k]   b64 | b32 | caesar | vig | rail",
          "COMPARE <f1> <f2>         Compare hashes, sizes & metadata",
          "TIMELINE                  Show chronological records",
          "MAP [LAYER 1994]          Open interactive Map Lab / unlock 1994",
          "AUDIO [file]              Open Audio Lab (Spectrogram & L-R)",
          "IMAGE [file]              Open Image Lab (LSB / RGB / Diff)",
          "PERSONNEL [--status X]    Query personnel roster",
          "CORRELATE <id>            Show cross-branch connections",
          "VERIFY <BR-XX> <TOKEN>    Submit branch verification token",
          "STATUS                    Display investigation clearance",
          "CLEAR                     Clear terminal scrollback",
          "",
          "DISCOVERABLE FORENSIC ROUTINES:",
          "  XOR <bin> <key>  |  CARVE <dat>  |  LSB <png>  |  ZERO <txt>",
          "  DIFF <fA> <fB>   |  SPECTROGRAM <wav>  |  BOOK <i> <j> <k>",
          'EXAMPLES:  SEARCH "01:52" | GREP "EXEC"    |    XOR DATA_EXPORT.bin 0x30',
        ].join("\n"),
      };
    }

    if (cmd === "DIR") {
      const folders = [...new Set(files.map((f) => f.folder))].sort();
      return {
        cls: "t-ok",
        text: folders.map((fd) => {
          const cnt = files.filter((f) => f.folder === fd).length;
          return `  ${fd.padEnd(22)}  (${cnt} files)`;
        }).join("\n"),
      };
    }

    if (cmd === "LS") {
      const filter = (args[0] || "").toLowerCase();
      const list = filter ? files.filter((f) => f.folder.toLowerCase().includes(filter) || f.branch.toLowerCase() === filter) : files;
      return {
        cls: "t-ok",
        text: list.map((f) => `${f.id.padEnd(8)} ${f.branch.padEnd(6)} ${f.type.padEnd(4)} ${String(f.size).padStart(7)}B  ${f.path}`).join("\n"),
      };
    }

    if (cmd === "CAT") {
      const f = findFile(args[0]);
      if (!f) return { cls: "t-err", text: "ERROR 404: RECORD NOT FOUND. Try LS to list records." };
      if (f.preview) {
        let extra = "";
        if (f.id === "PER-002" || f.id === "INC-002") {
          extra = "\n\n[FORENSIC LAYER DETECTED] Raw PDF content stream contains hidden text behind redaction rectangles. Use HEX or download PDF & copy text beneath black bars!";
        }
        return { cls: "t-ok", text: `=== ${f.id} :: ${f.path} ===\nSHA-256: ${f.sha256}\n\n${f.preview}${extra}` };
      }
      return {
        cls: "t-warn",
        text: `=== ${f.id} :: ${f.path} (${f.type}, ${f.size} bytes) ===\nBinary/media asset. SHA-256: ${f.sha256}\nDESC: ${f.description}\nTIP: Use HEX, LSB, CARVE, AUDIO, IMAGE, or download directly.`,
      };
    }

    if (cmd === "OPEN") {
      const f = findFile(args[0]);
      if (!f) return { cls: "t-err", text: "ERROR 404: RECORD NOT FOUND." };
      if (onAction) onAction("openFile", f.id);
      return { cls: "t-ok", text: `OPENING ${f.id} (${f.filename}) in workspace viewer...` };
    }

    if (cmd === "SEARCH") {
      const q = (args.join(" ") || "").toLowerCase();
      if (!q) return { cls: "t-warn", text: "Usage: SEARCH <term>" };
      const hits = [];
      for (const f of files) {
        const hay = `${f.id} ${f.path} ${f.title} ${f.description} ${f.preview || ""}`;
        if (hay.toLowerCase().includes(q)) {
          const line = (f.preview || f.description).split("\n").find((l) => l.toLowerCase().includes(q)) || f.title;
          hits.push(`[${f.id}] ${f.filename} :: ${line.trim()}`);
        }
      }
      return hits.length
        ? { cls: "t-ok", text: hits.join("\n") }
        : { cls: "t-warn", text: `NO MATCHES FOR "${q}".` };
    }

    if (cmd === "GREP") {
      const q = (args.join(" ") || "").toLowerCase();
      const source = pipedInput || files.map((f) => `[${f.id}] ${f.filename} :: ${f.description}`).join("\n");
      const lines = source.split("\n").filter((l) => l.toLowerCase().includes(q));
      return lines.length
        ? { cls: "t-ok", text: lines.join("\n") }
        : { cls: "t-warn", text: `GREP: 0 lines matched "${q}".` };
    }

    if (cmd === "HASH") {
      const f = findFile(args[0]);
      if (!f) return { cls: "t-err", text: "Usage: HASH <file|id>" };
      return { cls: "t-ok", text: `${f.sha256}  ${f.path} (${f.size} bytes)` };
    }

    if (cmd === "HEX") {
      const f = findFile(args[0]);
      if (!f) return { cls: "t-err", text: "Usage: HEX <file|id> [offset]" };
      const startOff = args[1] === "tail" ? -1 : parseInt(args[1] || "0", args[1]?.startsWith("0x") ? 16 : 10) || 0;
      try {
        const resp = await fetch(f.url);
        const buf = new Uint8Array(await resp.arrayBuffer());
        const off = startOff < 0 ? Math.max(0, buf.length - 192) : Math.min(buf.length, startOff);
        const slice = buf.slice(off, off + 192);
        const lines = [];
        for (let i = 0; i < slice.length; i += 16) {
          const row = slice.slice(i, i + 16);
          const hex = Array.from(row).map((b) => b.toString(16).padStart(2, "0")).join(" ").padEnd(47);
          const asc = Array.from(row).map((b) => (b >= 32 && b <= 126 ? String.fromCharCode(b) : ".")).join("");
          lines.push(`${(off + i).toString(16).padStart(6, "0")}  ${hex}  |${asc}|`);
        }
        return { cls: "t-ok", text: `HEX DUMP: ${f.filename} (${buf.length} bytes, showing @ 0x${off.toString(16)})\n${lines.join("\n")}\n(Tip: HEX ${f.filename} tail  for trailing bytes!)` };
      } catch (e) {
        return { cls: "t-err", text: "FETCH ERROR: " + e.message };
      }
    }

    if (cmd === "XOR") {
      const f = findFile(args[0] || "DATA_EXPORT.bin");
      if (!f) return { cls: "t-err", text: "Usage: XOR <bin> <key_hex_or_dec>" };
      const kStr = args[1] || "0x30";
      const key = kStr.toLowerCase().startsWith("0x") ? parseInt(kStr, 16) : parseInt(kStr, 10);
      if (isNaN(key)) return { cls: "t-err", text: "Invalid key. Example: XOR DATA_EXPORT.bin 0x30" };
      try {
        const resp = await fetch(f.url);
        const buf = new Uint8Array(await resp.arrayBuffer());
        const start = f.filename.endsWith(".bin") && buf[0] === 0x48 ? 16 : 0;
        const dec = Array.from(buf.slice(start)).map((b) => {
          const v = b ^ (key & 0xff);
          return v >= 32 && v <= 126 ? String.fromCharCode(v) : ".";
        }).join("");
        return { cls: "t-ok", text: `XOR(${kStr} / dec ${key}) ${f.filename} [offset 0x${start.toString(16)}..EOF]:\n\n${dec}` };
      } catch (e) {
        return { cls: "t-err", text: "XOR ERROR: " + e.message };
      }
    }

    if (cmd === "CARVE") {
      const f = findFile(args[0] || "UNKNOWN_FORMAT.dat");
      if (!f) return { cls: "t-err", text: "Usage: CARVE <dat>" };
      try {
        const resp = await fetch(f.url);
        const buf = new Uint8Array(await resp.arrayBuffer());
        const sigs = [
          { name: "PNG", bytes: [0x89,0x50,0x4E,0x47,0x0D,0x0A,0x1A,0x0A] },
          { name: "ZIP", bytes: [0x50,0x4B,0x03,0x04] },
          { name: "PDF", bytes: [0x25,0x50,0x44,0x46] },
          { name: "GIF", bytes: [0x47,0x49,0x46,0x38,0x39,0x61] },
        ];
        const found = [];
        for (const s of sigs) {
          for (let i = 0; i < buf.length - s.bytes.length; i++) {
            if (s.bytes.every((v, k) => buf[i + k] === v)) {
              found.push(`  FOUND ${s.name} SIGNATURE @ OFFSET 0x${i.toString(16).toUpperCase()} (${i} dec)`);
              break;
            }
          }
        }
        if (found.length && onAction) onAction("carveDat");
        return {
          cls: found.length ? "t-ok" : "t-warn",
          text: found.length
            ? `CARVE SCAN: ${f.filename}\n${found.join("\n")}\n-> Auto-loaded carved PNG into IMAGE LAB (isolate R / G / B channels!).`
            : `No embedded file signatures found in ${f.filename}.`,
        };
      } catch (e) {
        return { cls: "t-err", text: "CARVE ERROR: " + e.message };
      }
    }

    if (cmd === "LSB") {
      const f = findFile(args[0] || "PERSONNEL_BADGE_MAP.png");
      if (!f) return { cls: "t-err", text: "Usage: LSB <png>" };
      if (onAction) onAction("inspectImage", f.url);
      return { cls: "t-ok", text: `Loading ${f.filename} into Image Lab LSB Bit-Plane Extractor...` };
    }

    if (cmd === "ZERO") {
      const f = findFile(args[0] || "PERSONAL_NOTES_REYES.txt");
      if (!f) return { cls: "t-err", text: "Usage: ZERO <txt>" };
      try {
        const resp = await fetch(f.url);
        const txt = await resp.text();
        const s0 = txt.indexOf("\ufeff");
        const s1 = txt.indexOf("\ufeff", s0 + 1);
        if (s0 < 0 || s1 < 0) return { cls: "t-warn", text: `No zero-width steganography block detected in ${f.filename}.` };
        const zw = txt.slice(s0 + 1, s1);
        let bits = "";
        for (const ch of zw) {
          if (ch === "\u200b") bits += "0";
          else if (ch === "\u200c") bits += "1";
        }
        let msg = "";
        for (let i = 0; i + 8 <= bits.length; i += 8) msg += String.fromCharCode(parseInt(bits.slice(i, i + 8), 2));
        return { cls: "t-ok", text: `ZERO-WIDTH UNICODE DECODED (${f.filename}, ${bits.length} bits):\n\n  "${msg}"` };
      } catch (e) {
        return { cls: "t-err", text: "ZERO ERROR: " + e.message };
      }
    }

    if (cmd === "BOOK") {
      const idxs = args.map((x) => parseInt(x, 10)).filter((n) => !isNaN(n) && n > 0);
      if (!idxs.length) return { cls: "t-warn", text: "Usage: BOOK <idx1> <idx2> <idx3> (1-based word index in INITIAL_MEMORANDUM.txt)" };
      try {
        const memo = await (await fetch("downloads/00_READ_FIRST/INITIAL_MEMORANDUM.txt")).text();
        const words = memo.split(/\s+/).map((w) => w.replace(/^[.,;:—\[\]()\"']+|[.,;:—\[\]()\"']+$/g, "").toUpperCase());
        const out = idxs.map((i) => `[${i}]=${words[i - 1] || "?"}`);
        return { cls: "t-ok", text: `BOOK CIPHER (INITIAL_MEMORANDUM.txt):\n  ${out.join("  ")}` };
      } catch (e) {
        return { cls: "t-err", text: "BOOK ERROR: " + e.message };
      }
    }

    if (cmd === "DECODE") {
      const mode = (args[0] || "").toLowerCase();
      const input = args[1] || "";
      const key = args[2] || "";
      if (!mode || !input) return { cls: "t-warn", text: "Usage: DECODE <b64|b32|caesar|vig|rail> <text> [key/shift]" };
      if (mode === "b64") return { cls: "t-ok", text: atob(input) };
      if (mode === "b32") return { cls: "t-ok", text: decodeBase32(input) };
      if (mode === "caesar") return { cls: "t-ok", text: caesar(input, parseInt(key || "-3", 10)) };
      if (mode === "vig") return { cls: "t-ok", text: vigenereDecrypt(input, key || "VARGA09") };
      if (mode === "rail") return { cls: "t-ok", text: railFenceDecrypt(input, parseInt(key || "3", 10)) };
      return { cls: "t-err", text: "Unknown decode mode. Supported: b64, b32, caesar, vig, rail." };
    }

    if (cmd === "COMPARE") {
      const f1 = findFile(args[0]), f2 = findFile(args[1]);
      if (!f1 || !f2) return { cls: "t-err", text: "Usage: COMPARE <file1> <file2>" };
      const match = f1.sha256 === f2.sha256;
      return {
        cls: match ? "t-ok" : "t-warn",
        text: [
          `COMPARE: ${f1.id} (${f1.filename}) vs ${f2.id} (${f2.filename})`,
          `  SIZE    : ${f1.size}B  vs  ${f2.size}B`,
          `  BRANCH  : ${f1.branch}  vs  ${f2.branch}`,
          `  SHA-256 : ${f1.sha256.slice(0,24)}... vs ${f2.sha256.slice(0,24)}...`,
          `  VERDICT : ${match ? "IDENTICAL" : "DISTINCT / HASH MISMATCH"}`,
        ].join("\n"),
      };
    }

    if (cmd === "DIFF") {
      if (onAction) onAction("runDiff");
      return { cls: "t-ok", text: "Running pixel delta/XOR on CCTV_DIFF_FRAME_A.png vs CCTV_DIFF_FRAME_B.png in Image Lab..." };
    }

    if (cmd === "TIMELINE") {
      return {
        cls: "t-ok",
        text: window.HALDEN_DATA.timeline.map((e) => `${e.date.padEnd(18)} [${e.ref}]  ${e.event}`).join("\n"),
      };
    }

    if (cmd === "MAP") {
      if (args.join(" ").toUpperCase().includes("1994")) {
        if (onAction) onAction("unlock1994");
        return { cls: "t-ok", text: "1994 SUBLEVEL BLUEPRINT OVERLAY UNLOCKED. Opening Map Lab..." };
      }
      if (onAction) onAction("tab", "map");
      return { cls: "t-ok", text: "Opening Halden Station Map Lab... (Tip: MAP LAYER 1994)" };
    }

    if (cmd === "AUDIO" || cmd === "SPECTROGRAM") {
      const f = findFile(args[0]);
      if (onAction) onAction("audio", f?.url || null);
      return { cls: "t-ok", text: `Opening Forensic Audio Lab${f ? " -> " + f.filename : ""}...` };
    }

    if (cmd === "IMAGE") {
      const f = findFile(args[0]);
      if (onAction) onAction("inspectImage", f?.url || null);
      return { cls: "t-ok", text: `Opening Forensic Image Lab${f ? " -> " + f.filename : ""}...` };
    }

    if (cmd === "PERSONNEL") {
      let rows = [...window.HALDEN_DATA.personnel];
      const stIdx = args.indexOf("--status");
      if (stIdx >= 0 && args[stIdx + 1]) {
        rows = rows.filter((p) => p.status.toLowerCase() === args[stIdx + 1].toLowerCase());
      }
      return {
        cls: "t-ok",
        text: rows.length
          ? rows.map((p) => `${p.badge}  ${p.name.padEnd(14)} ${p.role.padEnd(25)} [${p.status.toUpperCase()}]  ${p.flag}`).join("\n")
          : "No personnel matched filter.",
      };
    }

    if (cmd === "CORRELATE") {
      const f = findFile(args[0]);
      if (!f) return { cls: "t-err", text: "ERROR 041: REFERENCE NOT FOUND." };
      const peers = files.filter((x) => x.branch === f.branch && x.id !== f.id);
      return {
        cls: "t-ok",
        text: `CORRELATION GRAPH FOR ${f.id} (${f.branch}):\n` + peers.map((p) => `  <-> ${p.id.padEnd(8)} ${p.filename} (${p.type})`).join("\n"),
      };
    }

    if (cmd === "VERIFY") {
      const br = (args[0] || "").toUpperCase();
      const tok = args.slice(1).join(" ");
      if (!br || !tok) return { cls: "t-warn", text: "Usage: VERIFY <BR-01..BR-07> <TOKEN>" };
      if (onAction) {
        const res = await onAction("verify", { branch: br, token: tok });
        return { cls: res.ok ? "t-ok" : "t-err", text: res.msg };
      }
      return { cls: "t-warn", text: "Verification handler unavailable." };
    }

    if (cmd === "STATUS") {
      const done = Object.values(state.verified || {}).filter(Boolean).length;
      return {
        cls: done >= 7 ? "t-ok" : "t-warn",
        text: `CASE HA-0903 STATUS\n  VERIFIED BRANCHES : ${done} / 8\n  ACCESS LEVEL      : ${done >= 7 ? "FULL / SYNTHESIS" : done >= 4 ? "ADVANCED" : done >= 1 ? "INTERMEDIATE" : "RESTRICTED"}`,
      };
    }

    if (cmd === "MUTE") {
      return { cls: "t-warn", text: "ERROR 041: EXEC-04 OVERRIDE DETECTED — ALARM BUS MUTED AT 01:52:08 UTC (+2880s SKEW APPLIED TO OFFICIAL LOG)." };
    }

    if (cmd === "CLEAR") return { cls: "clear", text: "" };

    return { cls: "t-err", text: `UNKNOWN COMMAND: "${cmd}". Type HELP for available routines.` };
  }

  async function execute(line) {
    const trimmed = line.trim();
    if (!trimmed) return { cls: "t-dim", text: "" };
    history.push(trimmed);
    histIdx = history.length;

    const stages = trimmed.split("|").map((s) => s.trim()).filter(Boolean);
    let piped = null;
    let res = { cls: "t-ok", text: "" };
    for (const st of stages) {
      res = await runSingle(st, piped);
      if (res.cls === "clear" || res.cls === "t-err") break;
      piped = res.text;
    }
    return res;
  }

  function mount({ outputEl, inputEl, onActionCb, getStateCb }) {
    onAction = onActionCb;
    getState = getStateCb;
    if (!outputEl || !inputEl) return;

    function print(text, cls = "t-ok") {
      if (cls === "clear") { outputEl.innerHTML = ""; return; }
      const d = document.createElement("div");
      d.className = "t-line " + cls;
      d.textContent = text;
      outputEl.appendChild(d);
      outputEl.scrollTop = outputEl.scrollHeight;
    }

    if (!outputEl.dataset.booted) {
      outputEl.dataset.booted = "1";
      print("BLACK ARCHIVE SYSTEM v4.7.2\nCONNECTION: ESTABLISHED\nACCESS LEVEL: RESTRICTED\nARCHIVE STATUS: INCOMPLETE\nUSER: UNKNOWN\n\nType HELP to inspect commands, or LS to list all 40 records.", "t-ok");
    }

    inputEl.onkeydown = async (e) => {
      if (e.key === "Enter") {
        const val = inputEl.value;
        inputEl.value = "";
        print("BA-> " + val, "t-cmd");
        const res = await execute(val);
        if (res.cls === "clear") outputEl.innerHTML = "";
        else if (res.text) print(res.text, res.cls);
      } else if (e.key === "ArrowUp") {
        if (histIdx > 0) { histIdx--; inputEl.value = history[histIdx] || ""; }
        e.preventDefault();
      } else if (e.key === "ArrowDown") {
        if (histIdx < history.length - 1) { histIdx++; inputEl.value = history[histIdx] || ""; }
        else { histIdx = history.length; inputEl.value = ""; }
        e.preventDefault();
      } else if (e.key === "Tab") {
        e.preventDefault();
        const prefix = inputEl.value.trim().toUpperCase();
        const match = COMMANDS.find((c) => c.startsWith(prefix));
        if (match) inputEl.value = match + " ";
      }
    };
  }

  return { mount, execute };
})();
