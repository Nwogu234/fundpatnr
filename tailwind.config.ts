import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: { DEFAULT: "#0F172A", 50: "#F1F5F9", 100: "#E2E8F0", 200: "#CBD5E1", 300: "#94A3B8", 400: "#64748B", 600: "#334155", 800: "#1E293B", 900: "#0F172A" },
        paper: "#F8FAFC",
        mint: { DEFAULT: "#10B981", 50: "#ECFDF5", 100: "#D1FAE5", 200: "#A7F3D0", 600: "#059669", 700: "#047857" },
      },
      fontFamily: {
        sans: ["'Inter Variable'", "Inter", "ui-sans-serif", "system-ui", "-apple-system", "Segoe UI", "Helvetica Neue", "Arial", "sans-serif"],
        display: ["'Inter Tight Variable'", "'Inter Variable'", "ui-sans-serif", "system-ui", "-apple-system", "sans-serif"],
        // `font-serif` is kept as an alias so older class names render in the display face.
        serif: ["'Inter Tight Variable'", "'Inter Variable'", "ui-sans-serif", "system-ui", "sans-serif"],
      },
      letterSpacing: { tightest: "-0.045em", tighter2: "-0.03em" },
      boxShadow: {
        card: "0 1px 0 rgba(15,23,42,0.04), 0 1px 3px rgba(15,23,42,0.06)",
        lift: "0 1px 2px rgba(15,23,42,0.05), 0 24px 48px -16px rgba(15,23,42,0.18)",
      },
    },
  },
  plugins: [],
};
export default config;
