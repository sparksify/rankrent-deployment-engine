import type { DesignSystem } from "../design/types.js";
import type { MediaCandidate, MediaPlanSlot } from "./types.js";

/**
 * A media generator turns a plan slot's brief into candidate images. Swappable:
 * this SVG-diorama generator produces deterministic, palette-driven,
 * illustrative placeholders; an AiImageGenerator or StockProvider could
 * implement the same interface later without changing the pipeline.
 */
export interface MediaGenerator {
  readonly name: string;
  generate(slot: MediaPlanSlot, design: DesignSystem, variant: number): Promise<MediaCandidate>;
}

const grain = (id: string, o = 0.05) =>
  `<filter id="${id}"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" stitchTiles="stitch"/><feColorMatrix type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 ${o} 0"/></filter>`;

function motifFor(text: string, accent: string): string {
  const k = text.toLowerCase();
  if (/foam|polyurethane|injection/.test(k))
    return `<path d="M0 -78 V-26"/><path d="M-40 -26 H40 l-12 54 H-28 Z"/><path d="M0 32 V70"/><circle cx="0" cy="92" r="18" fill="${accent}" stroke="none"/>`;
  if (/mud|slab jack/.test(k))
    return `<path d="M-150 46 H150"/><path d="M-95 46 V-36 h82 l54 54 v28"/><circle cx="-72" cy="76" r="14"/><circle cx="66" cy="76" r="14"/>`;
  // leveling / default
  return `<path d="M-150 26 H150"/><rect x="-84" y="-12" width="168" height="36" rx="7" stroke-width="7"/><circle cx="0" cy="8" r="8" fill="${accent}" stroke="none"/><path d="M-150 50 H150" stroke-opacity="0.4"/>`;
}

export class SvgDioramaGenerator implements MediaGenerator {
  readonly name = "svg-diorama.v1";

  async generate(slot: MediaPlanSlot, design: DesignSystem, variant: number): Promise<MediaCandidate> {
    const p = design.palette;
    const w = slot.width, h = slot.height;
    let svg = "", provenance: MediaCandidate["provenance"] = "placeholder";
    if (slot.role === "hero") { svg = this.hero(w, h, p, variant); provenance = "placeholder"; }
    else if (slot.role === "method") { svg = this.method(w, h, p); provenance = "generated_diagram"; }
    else if (slot.role === "area") { svg = this.area(w, h, p, variant); provenance = "geographic_reference"; }
    else { svg = this.tile(w, h, p, motifFor(slot.alt, p.accent), variant); provenance = "placeholder"; }
    return { slotKey: slot.key, variant, svg, width: w, height: h, provenance };
  }

  private hero(w: number, h: number, p: any, v: number): string {
    const peak = v % 2 ? 0.4 : 0.46;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs>
      <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f2c58c"/><stop offset=".34" stop-color="#c98a4e"/><stop offset=".62" stop-color="${p.brand}"/><stop offset="1" stop-color="${p.brandDark}"/></linearGradient>
      <linearGradient id="slab" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d8d2c6"/><stop offset="1" stop-color="#a49d90"/></linearGradient>
      <radialGradient id="sun" cx=".78" cy=".26" r=".5"><stop offset="0" stop-color="#ffe6c2" stop-opacity=".9"/><stop offset="1" stop-color="#ffe6c2" stop-opacity="0"/></radialGradient>${grain("g")}</defs>
      <rect width="${w}" height="${h}" fill="url(#sky)"/><rect width="${w}" height="${h}" fill="url(#sun)"/>
      <path d="M0 ${h * (peak + .08)} L${w * .16} ${h * peak} L${w * .3} ${h * (peak + .06)} L${w * .46} ${h * (peak - .04)} L${w * .62} ${h * (peak + .06)} L${w * .78} ${h * (peak - .02)} L${w} ${h * (peak + .03)} L${w} ${h * .6} L0 ${h * .6} Z" fill="#2c4657" opacity=".85"/>
      <path d="M0 ${h * .58} L${w * .2} ${h * .5} L${w * .38} ${h * .57} L${w * .55} ${h * .48} L${w * .72} ${h * .57} L${w * .9} ${h * .5} L${w} ${h * .56} L${w} ${h * .66} L0 ${h * .66} Z" fill="#213b4a"/>
      <rect y="${h * .63}" width="${w}" height="${h * .37}" fill="#6f6558"/><rect y="${h * .63}" width="${w}" height="${h * .06}" fill="#7d7568"/>
      <path d="M${w * .28} ${h * .66} L${w * .72} ${h * .66} L${w} ${h} L0 ${h} Z" fill="url(#slab)"/>
      <path d="M${w * .5} ${h * .66} L${w * .5} ${h}" stroke="#8f887b" stroke-width="3" opacity=".5"/>
      <path d="M${w * .16} ${h * .86} L${w * .84} ${h * .86}" stroke="#8f887b" stroke-width="3" opacity=".4"/>
      <path d="M${w * .28} ${h * .66} L${w * .72} ${h * .66} L${w * .735} ${h * .7} L${w * .265} ${h * .7} Z" fill="${p.accent}" opacity=".25"/>
      <rect width="${w}" height="${h}" filter="url(#g)"/><rect width="${w}" height="${h}" fill="#0d1a22" opacity=".14"/></svg>`;
  }

  private tile(w: number, h: number, p: any, motif: string, v: number): string {
    const a = v % 2 ? 1 : 0;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs>
      <linearGradient id="d" x1="${a}" y1="0" x2="${1 - a}" y2="1"><stop offset="0" stop-color="${p.brand}"/><stop offset="1" stop-color="${p.brandDark}"/></linearGradient>${grain("gg")}</defs>
      <rect width="${w}" height="${h}" fill="url(#d)"/>
      <g opacity=".14" stroke="#fff" stroke-width="2">${Array.from({ length: 7 }, (_, i) => `<path d="M0 ${h * (.2 + i * .1)} H${w}"/>`).join("")}</g>
      <g transform="translate(${w / 2},${h / 2}) scale(1.5)" stroke="${p.accent}" stroke-opacity=".95" fill="none" stroke-width="6" stroke-linecap="round" stroke-linejoin="round">${motif}</g>
      <rect y="${h * .68}" width="${w}" height="${h * .32}" fill="${p.brandDark}" opacity=".4"/>
      <rect width="${w}" height="${h}" filter="url(#gg)"/></svg>`;
  }

  private method(w: number, h: number, p: any): string {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs>
      <linearGradient id="sk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.brandTint}"/><stop offset="1" stop-color="#cdd8de"/></linearGradient>
      <linearGradient id="so" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b79a6f"/><stop offset="1" stop-color="#8a7350"/></linearGradient>${grain("g3", .045)}</defs>
      <rect width="${w}" height="${h}" fill="url(#sk)"/><rect y="${h * .46}" width="${w}" height="${h * .54}" fill="url(#so)"/>
      <rect x="0" y="${h * .46}" width="${w}" height="8" fill="#c8ad82"/><path d="M0 ${h * .62} H${w} M0 ${h * .78} H${w}" stroke="#6f5c3f" stroke-opacity=".5" stroke-width="3"/>
      <g fill="${p.accent}" opacity=".92"><ellipse cx="${w * .42}" cy="${h * .48}" rx="${w * .19}" ry="20"/><circle cx="${w * .3}" cy="${h * .47}" r="14"/><circle cx="${w * .55}" cy="${h * .48}" r="17"/></g>
      <rect x="${w * .12}" y="${h * .36}" width="${w * .66}" height="${h * .09}" rx="6" fill="#dcd6c9" stroke="#b7b0a1"/><rect x="${w * .12}" y="${h * .36}" width="${w * .66}" height="14" rx="6" fill="#ece7dc"/>
      <g stroke="${p.brand}" stroke-width="10" stroke-linecap="round"><path d="M${w * .7} ${h * .18} V${h * .42}"/><path d="M${w * .7} ${h * .18} h44"/></g><circle cx="${w * .78}" cy="${h * .18}" r="13" fill="${p.brand}"/>
      <g stroke="${p.brand}" stroke-width="11" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M${w * .24} ${h * .6} V${h * .46} m-16 22 16-22 16 22"/></g>
      <rect width="${w}" height="${h}" filter="url(#g3)"/></svg>`;
  }

  private area(w: number, h: number, p: any, v: number): string {
    const pins: Array<[number, number]> = [[.5, .42], [.32, .6], [.68, .58], [.44, .74], [.6, .3]];
    const contours = Array.from({ length: 7 }, (_, i) => `<path d="M${w * .1} ${h * (.2 + i * .08)} Q ${w * .35} ${h * (.12 + i * .08)} ${w * .6} ${h * (.22 + i * .08)} T ${w * .95} ${h * (.2 + i * .08)}" fill="none" stroke="#fff" stroke-opacity=".14" stroke-width="2"/>`).join("");
    const pinEls = pins.map(([x, y], i) => `<g transform="translate(${w * x},${h * y})"><circle r="${i === 0 ? 15 : 9}" fill="${i === 0 ? p.accent : "#fff"}" fill-opacity="${i === 0 ? 1 : .85}"/><circle r="${i === 0 ? 5 : 3}" fill="${p.brandDark}"/></g>`).join("");
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs><linearGradient id="m" x1="${v % 2}" y1="0" x2="${1 - (v % 2)}" y2="1"><stop offset="0" stop-color="${p.brand}"/><stop offset="1" stop-color="${p.brandDark}"/></linearGradient>${grain("g4")}</defs>
      <rect width="${w}" height="${h}" fill="url(#m)"/>${contours}
      <path d="M${w * .2} ${h * .5} L${w * .5} ${h * .4} L${w * .78} ${h * .55} L${w * .6} ${h * .8} L${w * .3} ${h * .75} Z" fill="#fff" fill-opacity=".05" stroke="#fff" stroke-opacity=".18" stroke-width="2"/>${pinEls}
      <rect width="${w}" height="${h}" filter="url(#g4)"/></svg>`;
  }
}
