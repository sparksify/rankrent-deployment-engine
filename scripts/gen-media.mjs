// Generate high-quality LOCAL placeholder media by rasterizing designed SVG
// compositions with Chromium. These are tasteful, palette-matched, illustrative
// images (concrete/Colorado/method motifs) — NOT photos of real completed jobs.
// Provenance is tracked as placeholder/generated_diagram/geographic_reference.
// Production should swap in operator_provided / licensed_stock / ai_generated.
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const OUT = "apps/site/public/media/concrete";
mkdirSync(OUT, { recursive: true });

const P = { brand: "#1f3a4d", brandDark: "#0f2028", steel: "#34576e", accent: "#df6a1c", amber: "#f0a35a", warm: "#f6f3ee", concrete: "#c9c3b7", concreteDk: "#9a938599", sky: "#f2c58c" };

const grain = (id, o = 0.06) => `
  <filter id="${id}"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" stitchTiles="stitch"/>
  <feColorMatrix type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 ${o} 0"/></filter>`;

function hero(w, h) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
    <defs>
      <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="${P.sky}"/><stop offset="0.35" stop-color="#c98a4e"/>
        <stop offset="0.62" stop-color="${P.steel}"/><stop offset="1" stop-color="${P.brandDark}"/>
      </linearGradient>
      <linearGradient id="slab" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#d8d2c6"/><stop offset="1" stop-color="#a49d90"/>
      </linearGradient>
      <radialGradient id="sun" cx="0.78" cy="0.26" r="0.5">
        <stop offset="0" stop-color="#ffe6c2" stop-opacity="0.9"/><stop offset="1" stop-color="#ffe6c2" stop-opacity="0"/>
      </radialGradient>
      ${grain("g", 0.05)}
    </defs>
    <rect width="${w}" height="${h}" fill="url(#sky)"/>
    <rect width="${w}" height="${h}" fill="url(#sun)"/>
    <!-- far range -->
    <path d="M0 ${h*0.52} L${w*0.16} ${h*0.44} L${w*0.29} ${h*0.5} L${w*0.44} ${h*0.4} L${w*0.6} ${h*0.5} L${w*0.74} ${h*0.42} L${w*0.88} ${h*0.5} L${w} ${h*0.45} L${w} ${h*0.6} L0 ${h*0.6} Z" fill="#2c4657" opacity="0.85"/>
    <path d="M0 ${h*0.58} L${w*0.2} ${h*0.5} L${w*0.38} ${h*0.57} L${w*0.55} ${h*0.48} L${w*0.72} ${h*0.57} L${w*0.9} ${h*0.5} L${w} ${h*0.56} L${w} ${h*0.66} L0 ${h*0.66} Z" fill="#213b4a"/>
    <!-- ground -->
    <rect y="${h*0.63}" width="${w}" height="${h*0.37}" fill="#6f6558"/>
    <rect y="${h*0.63}" width="${w}" height="${h*0.06}" fill="#7d7568"/>
    <!-- driveway in perspective -->
    <path d="M${w*0.28} ${h*0.66} L${w*0.72} ${h*0.66} L${w} ${h} L0 ${h} Z" fill="url(#slab)"/>
    <path d="M${w*0.5} ${h*0.66} L${w*0.5} ${h}" stroke="#8f887b" stroke-width="3" opacity="0.5"/>
    <path d="M${w*0.28} ${h*0.66} L0 ${h}" stroke="#8f887b" stroke-width="2" opacity="0.35"/>
    <path d="M${w*0.72} ${h*0.66} L${w} ${h}" stroke="#8f887b" stroke-width="2" opacity="0.35"/>
    <path d="M${w*0.16} ${h*0.86} L${w*0.84} ${h*0.86}" stroke="#8f887b" stroke-width="3" opacity="0.4"/>
    <!-- warm rim light on driveway edge -->
    <path d="M${w*0.28} ${h*0.66} L${w*0.72} ${h*0.66} L${w*0.735} ${h*0.7} L${w*0.265} ${h*0.7} Z" fill="${P.amber}" opacity="0.25"/>
    <!-- vignette + grain -->
    <rect width="${w}" height="${h}" fill="url(#sun)" opacity="0.15"/>
    <rect width="${w}" height="${h}" filter="url(#g)"/>
    <rect width="${w}" height="${h}" fill="#0d1a22" opacity="0.14"/>
  </svg>`;
}

function tile(w, h, motif) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
    <defs>
      <linearGradient id="d" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${P.brand}"/><stop offset="1" stop-color="${P.brandDark}"/></linearGradient>
      ${grain("gg", 0.05)}
    </defs>
    <rect width="${w}" height="${h}" fill="url(#d)"/>
    <g transform="translate(${w/2},${h/2})" stroke="${P.amber}" stroke-opacity="0.9" fill="none" stroke-width="7" stroke-linecap="round" stroke-linejoin="round">${motif}</g>
    <rect width="${w}" height="${h}" filter="url(#gg)"/>
    <rect x="0" y="${h*0.7}" width="${w}" height="${h*0.3}" fill="${P.brandDark}" opacity="0.35"/>
  </svg>`;
}

const motifs = {
  leveling: `<path d="M-120 20 H120"/><rect x="-70" y="-8" width="140" height="30" rx="6" stroke-width="6"/><circle cx="0" cy="7" r="7" fill="${P.amber}" stroke="none"/><path d="M-120 40 h240" stroke-opacity="0.4"/>`,
  foam: `<path d="M0 -70 V-20"/><path d="M-34 -20 H34 l-10 46 H-24 Z"/><path d="M0 26 V60"/><circle cx="0" cy="78" r="16" fill="${P.amber}" stroke="none"/>`,
  mud: `<path d="M-120 40 H120"/><path d="M-80 40 V-30 h70 l45 45 v25"/><circle cx="-60" cy="66" r="12"/><circle cx="55" cy="66" r="12"/>`,
};

function method(w, h) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
    <defs>
      <linearGradient id="sky2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${P.brandTint||'#e9f0f4'}"/><stop offset="1" stop-color="#cdd8de"/></linearGradient>
      <linearGradient id="soil" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b79a6f"/><stop offset="1" stop-color="#8a7350"/></linearGradient>
      ${grain("g3",0.045)}
    </defs>
    <rect width="${w}" height="${h}" fill="url(#sky2)"/>
    <rect y="${h*0.46}" width="${w}" height="${h*0.54}" fill="url(#soil)"/>
    <g>
      <rect x="0" y="${h*0.46}" width="${w}" height="8" fill="#c8ad82"/>
      <path d="M0 ${h*0.62} H${w} M0 ${h*0.78} H${w}" stroke="#6f5c3f" stroke-opacity="0.5" stroke-width="3"/>
    </g>
    <!-- foam void -->
    <g fill="${P.accent}" opacity="0.92"><ellipse cx="${w*0.42}" cy="${h*0.48}" rx="${w*0.19}" ry="20"/><circle cx="${w*0.3}" cy="${h*0.47}" r="14"/><circle cx="${w*0.55}" cy="${h*0.48}" r="17"/></g>
    <!-- slab -->
    <rect x="${w*0.12}" y="${h*0.36}" width="${w*0.66}" height="${h*0.09}" rx="6" fill="#dcd6c9" stroke="#b7b0a1"/>
    <rect x="${w*0.12}" y="${h*0.36}" width="${w*0.66}" height="14" rx="6" fill="#ece7dc"/>
    <!-- injection port -->
    <g stroke="${P.brand}" stroke-width="10" stroke-linecap="round"><path d="M${w*0.7} ${h*0.18} V${h*0.42}"/><path d="M${w*0.7} ${h*0.18} h44"/></g>
    <circle cx="${w*0.78}" cy="${h*0.18}" r="13" fill="${P.brand}"/>
    <!-- lift arrows -->
    <g stroke="${P.brand}" stroke-width="11" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M${w*0.24} ${h*0.6} V${h*0.46} m-16 22 16-22 16 22"/></g>
    <rect width="${w}" height="${h}" filter="url(#g3)"/>
  </svg>`;
}

function area(w, h) {
  const pins = [[0.5,0.42],[0.32,0.6],[0.68,0.58],[0.44,0.74],[0.6,0.3]];
  let contours = "";
  for (let i = 1; i < 8; i++) contours += `<path d="M${w*0.1} ${h*(0.2+i*0.08)} Q ${w*0.35} ${h*(0.12+i*0.08)} ${w*0.6} ${h*(0.22+i*0.08)} T ${w*0.95} ${h*(0.2+i*0.08)}" fill="none" stroke="#ffffff" stroke-opacity="0.14" stroke-width="2"/>`;
  let pinEls = pins.map(([x,y],i)=>`<g transform="translate(${w*x},${h*y})"><circle r="${i===0?15:9}" fill="${i===0?P.accent:'#ffffff'}" fill-opacity="${i===0?1:0.85}"/><circle r="${i===0?5:3}" fill="${P.brandDark}"/></g>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
    <defs><linearGradient id="m" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${P.brand}"/><stop offset="1" stop-color="${P.brandDark}"/></linearGradient>${grain("g4",0.05)}</defs>
    <rect width="${w}" height="${h}" fill="url(#m)"/>
    ${contours}
    <path d="M${w*0.2} ${h*0.5} L${w*0.5} ${h*0.4} L${w*0.78} ${h*0.55} L${w*0.6} ${h*0.8} L${w*0.3} ${h*0.75} Z" fill="#ffffff" fill-opacity="0.05" stroke="#ffffff" stroke-opacity="0.18" stroke-width="2"/>
    ${pinEls}
    <rect width="${w}" height="${h}" filter="url(#g4)"/>
  </svg>`;
}

const shots = [
  ["hero.jpg", 1600, 1040, hero(1600, 1040)],
  ["service-concrete-leveling.jpg", 900, 640, tile(900, 640, motifs.leveling)],
  ["service-polyurethane-foam-injection.jpg", 900, 640, tile(900, 640, motifs.foam)],
  ["service-mudjacking.jpg", 900, 640, tile(900, 640, motifs.mud)],
  ["method.jpg", 1000, 760, method(1000, 760)],
  ["area.jpg", 1000, 760, area(1000, 760)],
];

const browser = await chromium.launch({ channel: "chrome" });
for (const [name, w, h, svg] of shots) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await page.setContent(`<!doctype html><html><body style="margin:0">${svg}</body></html>`);
  await page.waitForTimeout(120);
  await page.screenshot({ path: `${OUT}/${name}`, type: "jpeg", quality: 84 });
  console.log(`${OUT}/${name} ${w}x${h}`);
  await ctx.close();
}
await browser.close();
