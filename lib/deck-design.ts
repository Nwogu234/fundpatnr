import type { DeckDesign, DeckFont, DeckTheme, Slide, SlideLayout, SlideTone } from "./types";

/**
 * The design system for pitch decks. Claude (or the founder) picks a theme, a font and a
 * layout per slide from these tested options, so every version looks professional and still
 * exports to PDF and PowerPoint.
 */

export interface ThemeTokens {
  name: string;
  dark: string; // dark background
  light: string; // light background
  accent: string; // big numbers, bars, accent backgrounds
  accentInk: string; // accent for small text on a light background (readable)
  soft: string; // tinted panels on light slides
  text: string; // body text on light
  muted: string; // secondary text on light
  onAccent: string; // text on an accent background
}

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

/** Free founders get three versions of a deck: the first design and two redesigns. */
export const DESIGN_ROUNDS = { free: 3, pro: 6 } as const;

export function cleanDesign(d: unknown): DeckDesign {
  const o = (d && typeof d === "object" ? d : {}) as Record<string, unknown>;
  return {
    theme: THEME_IDS.includes(o.theme as DeckTheme) ? (o.theme as DeckTheme) : DEFAULT_DESIGN.theme,
    font: FONT_IDS.includes(o.font as DeckFont) ? (o.font as DeckFont) : DEFAULT_DESIGN.font,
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

/** Colours for one slide, given its background. */
export function palette(theme: DeckTheme, tone: SlideTone) {
  const t = THEMES[theme];
  if (tone === "dark") return { bg: t.dark, text: "#FFFFFF", muted: "rgba(255,255,255,0.72)", faint: "rgba(255,255,255,0.5)", accent: t.accent, label: t.accent, panel: "rgba(255,255,255,0.07)", shape: `${t.accent}22`, bar: t.accent };
  if (tone === "accent") return { bg: t.accent, text: t.onAccent, muted: t.onAccent === "#FFFFFF" ? "rgba(255,255,255,0.85)" : "rgba(0,0,0,0.7)", faint: t.onAccent === "#FFFFFF" ? "rgba(255,255,255,0.6)" : "rgba(0,0,0,0.5)", accent: t.onAccent, label: t.onAccent, panel: t.onAccent === "#FFFFFF" ? "rgba(255,255,255,0.14)" : "rgba(0,0,0,0.08)", shape: t.onAccent === "#FFFFFF" ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.06)", bar: t.onAccent };
  return { bg: t.light, text: t.text, muted: t.muted, faint: `${t.muted}99`, accent: t.accent, label: t.accentInk, panel: t.soft, shape: t.soft, bar: t.accent };
}
