import type { CompanyProfile, DeckDesign, DeckFont, DeckTheme, Slide, SlideLayout, SlideTone, ThemeTokens } from "./types";

/**
 * The design system for pitch decks. Claude (or the founder) picks a theme, a font and a
 * layout per slide from these tested options, so every version looks professional and still
 * exports to PDF and PowerPoint.
 */

export type { ThemeTokens };

export const THEMES: Record<DeckTheme, ThemeTokens> = {
  ink: { name: "Ink and emerald", dark: "#0F172A", light: "#FFFFFF", accent: "#10B981", accentInk: "#047857", soft: "#ECFDF5", text: "#0F172A", muted: "#475569", onAccent: "#FFFFFF" },
  forest: { name: "Forest and gold", dark: "#12352B", light: "#FBF8F1", accent: "#D99A1E", accentInk: "#8A5F00", soft: "#F3ECDD", text: "#1C2B25", muted: "#56665E", onAccent: "#12352B" },
  ocean: { name: "Ocean", dark: "#0B2545", light: "#FFFFFF", accent: "#3E92CC", accentInk: "#1F6FAD", soft: "#E8F1FA", text: "#0B2545", muted: "#4A5C74", onAccent: "#FFFFFF" },
  coral: { name: "Coral", dark: "#2B1D2F", light: "#FFF8F4", accent: "#F2654B", accentInk: "#C2412A", soft: "#FDE7DF", text: "#2B1D2F", muted: "#6B5560", onAccent: "#FFFFFF" },
  contrast: { name: "Black and yellow", dark: "#111111", light: "#FFFFFF", accent: "#F5C400", accentInk: "#111111", soft: "#FFF6CC", text: "#111111", muted: "#555555", onAccent: "#111111" },
  violet: { name: "Violet", dark: "#1E1B4B", light: "#FFFFFF", accent: "#8B5CF6", accentInk: "#6D3FE0", soft: "#F1ECFE", text: "#1E1B4B", muted: "#55527A", onAccent: "#FFFFFF" },
};

export const FONTS: Record<DeckFont, { name: string; heading: string; weight: number; pptx: string; pptxBold: boolean }> = {
  modern: { name: "Modern", heading: "'Inter Tight Variable', 'Inter Variable', Arial, sans-serif", weight: 600, pptx: "Arial", pptxBold: true },
  classic: { name: "Classic serif", heading: "Georgia, 'Times New Roman', serif", weight: 500, pptx: "Georgia", pptxBold: false },
  bold: { name: "Bold", heading: "'Inter Tight Variable', 'Inter Variable', 'Arial Black', Arial, sans-serif", weight: 800, pptx: "Arial Black", pptxBold: false },
};

export const LAYOUTS: Record<SlideLayout, string> = {
  title: "Cover: company name, one-line description, founder",
  statement: "One big sentence and nothing else, for a strong claim",
  points: "Headline with 2 to 4 short points, and a big number panel if there is one",
  big_number: "A huge number on one side, the headline and points on the other",
  split: "Headline in a coloured panel on the left, points on the right",
  quote: "A customer or expert quote, large, with who said it",
  steps: "Headline with 3 or 4 numbered steps across the slide, for how it works or a plan",
  cards: "Headline with 2 to 4 cards, for team members, alternatives or market segments",
};

export const THEME_IDS = Object.keys(THEMES) as DeckTheme[];
export const FONT_IDS = Object.keys(FONTS) as DeckFont[];
export const LAYOUT_IDS = Object.keys(LAYOUTS) as SlideLayout[];
export const TONES: SlideTone[] = ["light", "dark", "accent"];

export const DEFAULT_DESIGN: DeckDesign = { theme: "ink", font: "modern" };

/** Free founders get two versions of a deck: the first design and one redesign. */
export const DESIGN_ROUNDS = { free: 2, pro: 6 } as const;

export function cleanDesign(d: unknown): DeckDesign {
  const o = (d && typeof d === "object" ? d : {}) as Record<string, unknown>;
  return {
    theme: THEME_IDS.includes(o.theme as DeckTheme) ? (o.theme as DeckTheme) : DEFAULT_DESIGN.theme,
    font: FONT_IDS.includes(o.font as DeckFont) ? (o.font as DeckFont) : DEFAULT_DESIGN.font,
    ...(typeof o.useBrand === "boolean" ? { useBrand: o.useBrand } : {}),
  };
}

/** The layout and background a slide uses, falling back to sensible ones for older decks. */
export function slideStyle(s: Slide, index: number, total: number): { layout: SlideLayout; tone: SlideTone } {
  const label = s.title.replace(/^\d+[.)]\s*/, "");
  const isAsk = index === total - 1 && /ask/i.test(label);
  const layout: SlideLayout = s.layout && LAYOUT_IDS.includes(s.layout) ? s.layout : index === 0 ? "title" : s.stat ? (isAsk ? "big_number" : "points") : "points";
  const tone: SlideTone = s.tone && TONES.includes(s.tone) ? s.tone : index === 0 || isAsk ? "dark" : "light";
  return { layout, tone };
}

/* ---------------------------------------------------------------- brand */

const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const toHex = (c: number[]) => `#${c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
const mix = (a: string, b: string, t: number) => toHex(rgb(a).map((v, i) => v + (rgb(b)[i] - v) * t));
function luminance(h: string) {
  const [r, g, b] = rgb(h).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};
function saturation(h: string) {
  const c = rgb(h);
  const max = Math.max(...c);
  const min = Math.min(...c);
  return max === 0 ? 0 : (max - min) / max;
}

/** A full deck theme from a founder's brand colours (most used first), readable on every background. */
export function brandTokens(colors: string[]): ThemeTokens | null {
  const cs = colors.map((c) => c.trim().toUpperCase()).filter((c) => /^#[0-9A-F]{6}$/.test(c));
  if (!cs.length) return null;
  const darkOne = cs.find((c) => luminance(c) < 0.06);
  // The most-used colour that reads as a colour (not grey, not near-white) leads.
  const accent = cs.find((c) => c !== darkOne && saturation(c) > 0.3 && luminance(c) > 0.02 && luminance(c) < 0.85) ?? cs.find((c) => c !== darkOne) ?? cs[0];
  const dark = darkOne ?? mix(accent, "#000000", 0.78);
  let accentInk = accent;
  for (let k = 0; k < 8 && contrast(accentInk, "#FFFFFF") < 4.5; k++) accentInk = mix(accentInk, "#000000", 0.15);
  const text = luminance(dark) < 0.03 ? dark : "#0F172A";
  return {
    name: "Your brand",
    dark,
    light: "#FFFFFF",
    accent,
    accentInk,
    soft: mix(accent, "#FFFFFF", 0.9),
    text,
    muted: "#475569",
    onAccent: contrast(accent, "#FFFFFF") >= 3 ? "#FFFFFF" : "#111111",
  };
}

/** The design to render: the founder's own colours and logo unless they picked a preset theme. */
export function withBrand(design: DeckDesign, profile?: CompanyProfile | null): DeckDesign {
  const brand = profile ? brandTokens(profile.colors) : null;
  const logo = profile?.logoUrl ? `/api/profile/logo?url=${encodeURIComponent(profile.logoUrl)}` : undefined;
  return { ...design, brand: brand ?? undefined, logo };
}

/** The colours a design uses. */
export function themeOf(design: DeckDesign): ThemeTokens {
  return design.brand && design.useBrand !== false ? design.brand : THEMES[design.theme] ?? THEMES.ink;
}

/** Colours for one slide, given its background. */
export function palette(design: DeckDesign, tone: SlideTone) {
  const t = themeOf(design);
  if (tone === "dark") return { bg: t.dark, text: "#FFFFFF", muted: "rgba(255,255,255,0.72)", faint: "rgba(255,255,255,0.5)", accent: t.accent, label: t.accent, panel: "rgba(255,255,255,0.07)", shape: `${t.accent}22`, bar: t.accent };
  if (tone === "accent") return { bg: t.accent, text: t.onAccent, muted: t.onAccent === "#FFFFFF" ? "rgba(255,255,255,0.85)" : "rgba(0,0,0,0.7)", faint: t.onAccent === "#FFFFFF" ? "rgba(255,255,255,0.6)" : "rgba(0,0,0,0.5)", accent: t.onAccent, label: t.onAccent, panel: t.onAccent === "#FFFFFF" ? "rgba(255,255,255,0.14)" : "rgba(0,0,0,0.08)", shape: t.onAccent === "#FFFFFF" ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.06)", bar: t.onAccent };
  return { bg: t.light, text: t.text, muted: t.muted, faint: `${t.muted}99`, accent: t.accent, label: t.accentInk, panel: t.soft, shape: t.soft, bar: t.accent };
}
