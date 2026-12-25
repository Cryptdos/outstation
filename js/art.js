/* Outstation — line-art "photos" for the cutaway cells, and shared SVG defs. */
(function (G) {
  const OS = G.OS;
  const S = '#3c575e', H = '#6b8c93', D = '#22343a';

  // Shared gradients used by the cells and the schematics.
  OS.DEFS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
    <linearGradient id="cellbg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#132126"/><stop offset="1" stop-color="#080f12"/></linearGradient>
    <linearGradient id="gFlame" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#2b6cff"/><stop offset=".35" stop-color="#ffb02e"/><stop offset="1" stop-color="#ffe9a8" stop-opacity=".2"/></linearGradient>
    <radialGradient id="lamp" cx=".5" cy="0" r="1"><stop offset="0" stop-color="#fff3c4" stop-opacity=".55"/><stop offset="1" stop-color="#fff3c4" stop-opacity="0"/></radialGradient>
    <linearGradient id="gWater" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3aa6c9"/><stop offset="1" stop-color="#145a73"/></linearGradient>
    <linearGradient id="tband" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ff7b3f"/><stop offset=".5" stop-color="#3a4a50"/><stop offset="1" stop-color="#52b6ff"/></linearGradient>
  </defs></svg>`;

  const wrap = (inner, cls = '') => `<svg class="art ${cls}" viewBox="0 0 200 90" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="200" height="90" fill="url(#cellbg)"/>${inner}<rect width="200" height="3" fill="#000" opacity=".35"/></svg>`;
  const floor = `<path d="M0 80H200" stroke="${D}" stroke-width="3"/>`;
  const lamps = (n = 4) => {
    let s = '';
    for (let i = 0; i < n; i++) {
      const x = 22 + i * (160 / (n - 1));
      s += `<rect x="${x - 9}" y="4" width="18" height="3" fill="${H}"/><path class="beam" d="M${x - 9} 7L${x - 26} 80H${x + 26}L${x + 9} 7z" fill="url(#lamp)"/>`;
    }
    return s;
  };

  function office() {
    let s = lamps(4) + floor;
    const desks = [28, 72, 128, 172];
    desks.forEach((x, i) => {
      s += `<rect x="${x - 20}" y="58" width="40" height="3" fill="${H}"/><path d="M${x - 17} 61v19M${x + 17} 61v19" stroke="${S}" stroke-width="2"/>`;
      s += `<rect class="scr" x="${x - 12}" y="47" width="10" height="8" fill="#16343b"/><rect class="scr" x="${x + 2}" y="47" width="10" height="8" fill="#16343b"/>`;
      for (let k = 0; k < 2; k++) {
        const px = x + (k ? 11 : -11);
        s += `<g class="ppl p${i * 2 + k}"><circle cx="${px}" cy="52" r="3.4" fill="#cfdadc"/><path d="M${px - 4.5} 66v-6a4.5 4.5 0 019 0v6" fill="#7f9aa0"/></g>`;
      }
    });
    return wrap(s, 'office');
  }
  const core = () => wrap(`${floor}<rect x="18" y="22" width="34" height="58" fill="#101b1f" stroke="${S}"/><path d="M35 22v58" stroke="${S}"/><rect x="60" y="22" width="34" height="58" fill="#101b1f" stroke="${S}"/><path d="M77 22v58" stroke="${S}"/>
    <circle cx="118" cy="40" r="4" fill="${H}"/><path d="M113 64V48h10v16" fill="${H}"/><circle cx="140" cy="40" r="4" fill="${H}"/><path d="M134 64l3-16h6l3 16z" fill="${H}"/>
    <rect x="160" y="16" width="30" height="64" fill="none" stroke="${S}"/><path d="M168 16v64M176 16v64M184 16v64" stroke="#5a3a2d" stroke-width="2"/>`);
  const ahu = () => wrap(`${floor}<rect x="10" y="30" width="180" height="40" fill="#0f1b1f" stroke="${H}"/><path d="M16 34v32M22 34v32M28 34v32" stroke="${S}"/>
    <path d="M44 34l6 8-6 8 6 8-6 8M54 34l6 8-6 8 6 8-6 8" stroke="${S}" fill="none"/><path d="M78 34l5 5-5 5 5 5-5 5 5 5-5 6" stroke="#8a3c28" fill="none" stroke-width="2"/>
    <path d="M98 34l5 5-5 5 5 5-5 5 5 5-5 6" stroke="#25628c" fill="none" stroke-width="2"/><g class="spin"><circle cx="140" cy="50" r="14" fill="none" stroke="${H}" stroke-width="2"/><path d="M140 38v24M128 50h24" stroke="${S}" stroke-width="2"/></g>
    <path d="M168 30V8h16v22" fill="none" stroke="${S}" stroke-width="2"/><path d="M0 50h10" stroke="${S}" stroke-width="2"/>`);
  const chiller = () => wrap(`${floor}<rect x="12" y="36" width="80" height="44" fill="#0f1b1f" stroke="${H}"/><rect x="108" y="36" width="80" height="44" fill="#0f1b1f" stroke="${H}"/>
    ${[32, 72, 128, 168].map((x, i) => `<g class="spin ${i < 2 ? 'u1' : 'u2'}"><circle cx="${x}" cy="30" r="11" fill="none" stroke="${S}" stroke-width="2"/><path d="M${x - 9} 30h18M${x} 21v18" stroke="${S}"/></g>`).join('')}
    <path d="M20 66h64M116 66h64" stroke="#25628c" stroke-width="3"/>`);
  const lift = () => wrap(`${floor}${[40, 100, 160].map((x) => `<g class="spin"><circle cx="${x}" cy="34" r="13" fill="none" stroke="${H}" stroke-width="2.5" stroke-dasharray="6 3"/><circle cx="${x}" cy="34" r="4" fill="${H}"/></g><path d="M${x - 13} 34v46M${x + 13} 34v46" stroke="${S}"/><rect x="${x - 22}" y="56" width="18" height="24" fill="#0f1b1f" stroke="${S}"/>`).join('')}`);
  const reception = () => wrap(`${lamps(3)}${floor}<path d="M30 80V60q50-14 100 0v20" fill="#122025" stroke="${H}"/><rect x="150" y="18" width="40" height="62" fill="#0d2a33" stroke="#4fb3cf" opacity=".7"/><path d="M170 18v62" stroke="#4fb3cf" opacity=".7"/>
    <path d="M14 80v-14h10v14M19 66c-8-6-6-14 0-18 6 4 8 12 0 18" fill="#2f6b4f"/><rect x="92" y="18" width="30" height="20" rx="2" fill="#5a1414" stroke="#c43a2f"/><circle cx="100" cy="28" r="2.5" fill="#ff4a3d"/>`);
  const headend = () => wrap(`${lamps(3)}${floor}<rect x="20" y="62" width="160" height="4" fill="${H}"/><path d="M30 66v14M170 66v14" stroke="${S}" stroke-width="2"/>
    ${[50, 100, 150].map((x) => `<rect class="mon" x="${x - 20}" y="32" width="40" height="26" rx="2" fill="#0b3a40" stroke="${H}"/><path d="M${x - 14} 50l8-8 6 4 10-10" stroke="#48e3c9" fill="none"/><path d="M${x} 58v4" stroke="${S}" stroke-width="2"/>`).join('')}`);
  const cafe = () => wrap(`${lamps(3)}${floor}<rect x="14" y="56" width="120" height="24" fill="#132226" stroke="${H}"/><rect x="146" y="30" width="34" height="50" fill="#132226" stroke="${H}"/><circle cx="163" cy="44" r="6" fill="none" stroke="${S}" stroke-width="2"/>
    ${[34, 58, 82, 106].map((x) => `<path d="M${x - 5} 48h10l-2 8h-6z" fill="${H}"/>`).join('')}`);
  const cycle = () => wrap(`${floor}${[50, 130].map((x) => `<circle cx="${x - 20}" cy="62" r="14" fill="none" stroke="${H}" stroke-width="2"/><circle cx="${x + 20}" cy="62" r="14" fill="none" stroke="${H}" stroke-width="2"/><path d="M${x - 20} 62l14-20h14l8 20M${x - 6} 42l6 20h14" stroke="${S}" stroke-width="2" fill="none"/>`).join('')}`);
  const shower = () => wrap(`${floor}${[40, 100, 160].map((x) => `<path d="M${x} 8v14h10" stroke="${H}" stroke-width="2" fill="none"/><path d="M${x + 6} 24h10l-3 4h-4z" fill="${H}"/><path d="M${x + 8} 32v30M${x + 12} 32v34M${x + 16} 32v26" stroke="#3aa6c9" stroke-dasharray="3 5" opacity=".6"/>`).join('')}`);
  const rack = () => wrap(`${floor}${[50, 100, 150].map((x) => `<rect x="${x - 18}" y="12" width="36" height="68" fill="#0e191c" stroke="${H}"/>${[20, 30, 40, 50, 60, 70].map((y) => `<rect x="${x - 14}" y="${y}" width="28" height="6" fill="#16262b"/><circle cx="${x + 10}" cy="${y + 3}" r="1.5" fill="#48e3c9"/>`).join('')}`).join('')}`);
  const lv = () => wrap(`${floor}${[20, 56, 92, 128, 164].map((x) => `<rect x="${x - 2}" y="14" width="34" height="66" fill="#141f23" stroke="${H}"/><rect x="${x + 6}" y="22" width="18" height="12" fill="#0b3a40"/><circle cx="${x + 15}" cy="50" r="4" fill="none" stroke="${S}" stroke-width="2"/><rect x="${x + 6}" y="62" width="18" height="10" fill="#1c2a2f"/>`).join('')}`);
  const water = () => wrap(`${floor}<rect x="12" y="20" width="62" height="60" fill="#0f1b1f" stroke="${H}"/><rect class="wl" x="13" y="21" width="60" height="58" fill="url(#gWater)" opacity=".7"/><rect x="84" y="20" width="62" height="60" fill="#0f1b1f" stroke="${H}"/><rect class="wl" x="85" y="21" width="60" height="58" fill="url(#gWater)" opacity=".7"/>
    <circle cx="170" cy="66" r="10" fill="none" stroke="${H}" stroke-width="2"/><path d="M170 56V10" stroke="#1f6f85" stroke-width="4"/>`);
  const bins = () => wrap(`${floor}${[36, 84, 132, 170].map((x) => `<path d="M${x - 16} 36h32l-3 44h-26z" fill="#1d3329" stroke="#3f6b52"/><rect x="${x - 18}" y="30" width="36" height="6" fill="#2a4a38"/>`).join('')}`);
  const boiler = () => wrap(`${floor}${[40, 102].map((x) => `<rect x="${x - 24}" y="18" width="48" height="62" fill="#141e22" stroke="${H}"/><rect x="${x - 10}" y="44" width="20" height="16" rx="2" fill="#1a0e08" stroke="${S}"/><path class="fl fl${x === 40 ? 1 : 2}" d="M${x - 6} 58q6-14 12 0z" fill="#ff9a2e" opacity=".85"/>`).join('')}
    <path d="M150 80V24h40" stroke="#9c3a22" stroke-width="5" fill="none"/><path d="M164 80V36h26" stroke="#5b2f27" stroke-width="5" fill="none"/><circle cx="150" cy="56" r="8" fill="#0d1a1e" stroke="${H}" stroke-width="2"/>`);
  const sump = () => wrap(`<path d="M0 40H60V84H140V40H200" stroke="${H}" stroke-width="2" fill="none"/><rect class="sl" x="61" y="41" width="78" height="42" fill="url(#gWater)" opacity=".75"/>
    <rect x="76" y="64" width="14" height="18" fill="#22343a" stroke="${H}"/><rect x="110" y="64" width="14" height="18" fill="#22343a" stroke="${H}"/><path d="M83 64V12M117 64V12" stroke="#4b4338" stroke-width="3"/>`);
  const dhw = () => wrap(`${floor}<rect x="30" y="10" width="44" height="70" rx="20" fill="#141e22" stroke="${H}"/><rect x="96" y="10" width="44" height="70" rx="20" fill="#141e22" stroke="${H}"/><path d="M52 10V2M118 10V2" stroke="#9c3a22" stroke-width="4"/><path d="M160 80V30h30" stroke="#1f6f85" stroke-width="4" fill="none"/>`);

  const bench = () => wrap(`${lamps(3)}${floor}<rect x="14" y="56" width="172" height="5" fill="${H}"/><path d="M24 61v19M176 61v19" stroke="${S}" stroke-width="2"/>
    <rect x="26" y="26" width="40" height="30" rx="2" fill="#0e191c" stroke="${H}"/>${[32, 40, 48, 56].map((x) => `<circle cx="${x}" cy="48" r="2" fill="#c9b13a"/>`).join('')}
    <rect x="84" y="22" width="34" height="34" rx="3" fill="#2a2a1a" stroke="#c9a227"/><rect x="89" y="27" width="24" height="10" fill="#9fb38a"/><circle cx="101" cy="46" r="5" fill="none" stroke="#c9a227" stroke-width="2"/>
    <path d="M118 40q20 -24 38 6" stroke="#ff5a50" stroke-width="2" fill="none"/><path d="M118 46q24 -10 44 8" stroke="#222" stroke-width="2" fill="none"/><rect x="140" y="30" width="34" height="26" rx="3" fill="#18282d" stroke="${H}"/><circle cx="157" cy="43" r="8" fill="none" stroke="${S}" stroke-width="2"/>`);
  OS.ART = { bench, office, core, ahu, chiller, lift, reception, headend, cafe, cycle, shower, rack, lv, water, bins, boiler, sump, dhw };
})(typeof window !== 'undefined' ? window : globalThis);
