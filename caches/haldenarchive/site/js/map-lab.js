/* Interactive Multi-Layer Halden Station SVG Map + Wind Plume Simulator + DD<->DDM Converter */
window.HaldenMapLab = (function () {
  let show1994 = false;
  let showPlume = false;
  let layer1994Unlocked = false;

  const PINS = [
    { id: "HALL-C", x: 455, y: 192, label: "HALL C / DMP-C4", detail: "Elevation -4.2m. Dense process gas pools here when damper DMP-C4 fails closed and alarm bus is muted." },
    { id: "RDR-C2", x: 412, y: 236, label: "BADGE READER RDR-C2", detail: "Logged HS-0419 (I. Varga) ENTERING Hall C at 02:31:04 UTC. No exit swipe ever recorded." },
    { id: "MUSTER-A", x: 115, y: 210, label: "MUSTER A (WEST GATE)", detail: "Elevation +2.4m. UPWIND of Hall C under WSW 245° wind. Varga overrode Cole's order and saved the crew here." },
    { id: "MUSTER-B", x: 610, y: 145, label: "MUSTER B (EAST YARD)", detail: "Elevation -1.1m. DEAD DOWNWIND of Hall C gas plume! Cole ordered everyone here." },
    { id: "HATCH-C94", x: 506, y: 173, label: "HATCH C-94 / TUNNEL-04", detail: "Decommissioned 1994 condensate hatch behind Hall C (+0.8m). Freed by HS-0419 on 09 Mar 2009. No badge reader!" },
    { id: "CULVERT", x: 534, y: 92, label: "NORTH CREEK CULVERT", detail: "Exit point of TUNNEL-04. Unmonitored by cameras or perimeter readers. Guard told not to log creek road at 02:18." },
  ];

  function unlock1994() {
    layer1994Unlocked = true;
    show1994 = true;
    render();
  }

  function render() {
    const host = document.getElementById("mapSvgHost");
    if (!host) return;

    const tunnelHtml = show1994 ? `
      <g>
        <path d="M 506,173 L 618,173 L 618,92 L 542,92" fill="none" stroke="#f0c850" stroke-width="3.5" stroke-dasharray="8,5"/>
        <circle cx="534" cy="92" r="9" fill="#2c240c" stroke="#f0c850" stroke-width="2" class="map-pin" data-pin="CULVERT"/>
        <rect x="498" y="165" width="16" height="16" fill="#f0c850" class="map-pin" data-pin="HATCH-C94"/>
        <text x="524" y="124" fill="#f0c850" font-family="monospace" font-size="11" font-weight="bold">TUNNEL-04</text>
        <text x="524" y="138" fill="#f0c850" font-family="monospace" font-size="10">CONDUIT-94</text>
        <text x="415" y="76" fill="#f0c850" font-family="monospace" font-size="10">CREEK CULVERT EXIT</text>
        <text x="30" y="452" fill="#67bed9" font-family="monospace" font-size="11">1994 BLUEPRINT ACTIVE // DATUM: SECTOR N 37° / W 122° // M. OKONKWO</text>
      </g>` : `
      <g>
        <rect x="498" y="165" width="12" height="12" fill="none" stroke="#304c3b" stroke-dasharray="2,2"/>
        <text x="518" y="175" fill="#466352" font-family="monospace" font-size="9">WALL SEALED (2009 REV)</text>
        <text x="30" y="452" fill="#5b7867" font-family="monospace" font-size="11">2009 OFFICIAL MAP // 1994 SUBLEVEL LAYER ${layer1994Unlocked ? 'HIDDEN (TOGGLE ABOVE)' : 'LOCKED (try MAP LAYER 1994 in terminal)'}</text>
      </g>`;

    const plumeHtml = showPlume ? `
      <g>
        <defs>
          <linearGradient id="gasPlumeGrad" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stop-color="#df5b4b" stop-opacity="0.72"/>
            <stop offset="100%" stop-color="#e2a442" stop-opacity="0.06"/>
          </linearGradient>
        </defs>
        <polygon points="455,190 675,68 725,186" fill="url(#gasPlumeGrad)" stroke="#df5b4b" stroke-width="1" stroke-dasharray="5,4"/>
        <text x="580" y="108" fill="#ff9e8e" font-family="monospace" font-size="11" font-weight="bold">TOXIC PLUME 245°</text>
      </g>` : "";

    host.innerHTML = `
      <svg viewBox="0 0 760 480" style="width:100%;display:block;background:${show1994 ? '#081722' : '#080e0a'};border:1px solid #1d3225;">
        <g stroke="${show1994 ? '#18364d' : '#13241a'}" stroke-width="1">
          ${Array.from({length: 19}, (_, i) => `<line x1="${i*40}" y1="0" x2="${i*40}" y2="480"/>`).join("")}
          ${Array.from({length: 12}, (_, i) => `<line x1="0" y1="${i*40}" x2="760" y2="${i*40}"/>`).join("")}
        </g>
        <rect x="14" y="14" width="732" height="452" fill="none" stroke="${show1994 ? '#67bed9' : '#2d573d'}" stroke-width="1.5"/>
        <text x="28" y="38" fill="${show1994 ? '#67bed9' : '#4fd17e'}" font-family="monospace" font-size="14" font-weight="bold">HALDEN STATION // ${show1994 ? '1994 SUBLEVEL CONDUIT OVERLAY' : '2009 OFFICIAL SURFACE PLAN'}</text>
        ${plumeHtml}
        <!-- Main building -->
        <rect x="190" y="140" width="310" height="200" fill="none" stroke="#4fd17e" stroke-width="2"/>
        <rect x="200" y="150" width="94" height="84" fill="#0d1712" stroke="#2f6b46"/>
        <text x="224" y="196" fill="#9bc2a8" font-family="monospace" font-size="12">HALL A</text>
        <rect x="304" y="150" width="94" height="84" fill="#0d1712" stroke="#2f6b46"/>
        <text x="328" y="196" fill="#9bc2a8" font-family="monospace" font-size="12">HALL B</text>
        <rect x="408" y="150" width="84" height="84" fill="#1e150b" stroke="#e2a442" stroke-width="1.8" class="map-pin" data-pin="HALL-C" style="cursor:pointer"/>
        <text x="424" y="185" fill="#e2a442" font-family="monospace" font-size="12" font-weight="bold">HALL C</text>
        <text x="421" y="202" fill="#e2a442" font-family="monospace" font-size="10">DMP-C4</text>
        <text x="421" y="218" fill="#df5b4b" font-family="monospace" font-size="9">EL -4.2M</text>
        <rect x="200" y="246" width="292" height="84" fill="#0d1712" stroke="#2f6b46"/>
        <text x="284" y="292" fill="#9bc2a8" font-family="monospace" font-size="12">CONTROL / HALL D</text>
        <!-- RDR-C2 -->
        <rect x="406" y="232" width="14" height="12" fill="#e2a442" class="map-pin" data-pin="RDR-C2" style="cursor:pointer"/>
        <text x="348" y="242" fill="#e2a442" font-family="monospace" font-size="10">RDR-C2</text>
        <!-- Muster A -->
        <circle cx="115" cy="210" r="24" fill="rgba(79,209,126,0.08)" stroke="#4fd17e" stroke-width="2" class="map-pin" data-pin="MUSTER-A" style="cursor:pointer"/>
        <text x="80" y="250" fill="#4fd17e" font-family="monospace" font-size="11" font-weight="bold">MUSTER A</text>
        <text x="84" y="263" fill="#4fd17e" font-family="monospace" font-size="9">UPWIND SAFE</text>
        <!-- Muster B -->
        <circle cx="610" cy="145" r="24" fill="rgba(223,91,75,0.09)" stroke="#df5b4b" stroke-width="2" class="map-pin" data-pin="MUSTER-B" style="cursor:pointer"/>
        <text x="576" y="185" fill="#df5b4b" font-family="monospace" font-size="11" font-weight="bold">MUSTER B</text>
        <text x="572" y="198" fill="#df5b4b" font-family="monospace" font-size="9">DOWNWIND!</text>
        <!-- Wind vector -->
        <line x1="90" y1="398" x2="210" y2="345" stroke="#e2a442" stroke-width="2"/>
        <polygon points="210,345 196,343 202,356" fill="#e2a442"/>
        <text x="58" y="416" fill="#e2a442" font-family="monospace" font-size="11">WIND: WSW 245° → ENE</text>
        <!-- Compass -->
        <circle cx="696" cy="84" r="20" fill="none" stroke="#4fd17e"/>
        <text x="692" y="58" fill="#e2a442" font-family="monospace" font-size="11">N</text>
        <line x1="696" y1="64" x2="696" y2="104" stroke="#4fd17e"/>
        <line x1="676" y1="84" x2="716" y2="84" stroke="#4fd17e"/>
        ${tunnelHtml}
      </svg>
    `;
    host.querySelectorAll(".map-pin").forEach((el) => {
      el.onclick = () => {
        const p = PINS.find((x) => x.id === el.dataset.pin);
        const info = document.getElementById("mapPinInfo");
        if (p && info) info.innerHTML = `<strong style="color:var(--amber)">${p.label}</strong><br>${p.detail}`;
      };
    });
  }

  function convertDDtoDDM(lat, lon) {
    const la = Number(lat), lo = Number(lon);
    if (isNaN(la) || isNaN(lo)) return "Invalid decimal coordinates";
    const laH = la >= 0 ? "N" : "S";
    const loH = lo >= 0 ? "E" : "W";
    const laD = Math.floor(Math.abs(la));
    const laM = ((Math.abs(la) - laD) * 60).toFixed(3).padStart(6, "0");
    const loD = Math.floor(Math.abs(lo));
    const loM = ((Math.abs(lo) - loD) * 60).toFixed(3).padStart(6, "0");
    return `${laH} ${laD}° ${laM}'  ${loH} ${loD}° ${loM}'`;
  }

  function bindUI() {
    const b94 = document.getElementById("mapToggle1994");
    const bp = document.getElementById("mapTogglePlume");
    const convBtn = document.getElementById("mapConvBtn");
    if (b94) {
      b94.onclick = () => {
        if (!layer1994Unlocked) {
          // Allow unlocking from UI after clicking or inspecting blueprint — keeps gameplay fair!
          layer1994Unlocked = true;
        }
        show1994 = !show1994;
        b94.classList.toggle("active", show1994);
        render();
      };
    }
    if (bp) {
      bp.onclick = () => {
        showPlume = !showPlume;
        bp.classList.toggle("active", showPlume);
        render();
      };
    }
    if (convBtn) {
      convBtn.onclick = () => {
        const la = document.getElementById("mapLatIn")?.value;
        const lo = document.getElementById("mapLonIn")?.value;
        const out = document.getElementById("mapConvOut");
        if (out) out.textContent = convertDDtoDDM(la, lo);
      };
    }
    render();
  }

  return { bindUI, render, unlock1994 };
})();
