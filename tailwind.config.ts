import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: { DEFAULT: "#0F172A", 50: "#F1F5F9", 100: "#E2E8F0", 200: "#CBD5E1", 400: "#64748B", 600: "#334155", 800: "#1E293B", 900: "#0F172A" },
        paper: "#F8FAFC",
        mint: { DEFAULT: "#10B981", 50: "#ECFDF5", 100: "#D1FAE5", 600: "#059669", 700: "#047857" },
      },
      fontFamily: {
        sans: ["ui-sans-serif", "system-ui", "-apple-system", "Segoe UI", "Roboto", "Helvetica Neue", "Arial", "sans-serif"],
        serif: ["ui-serif", "Georgia", "Cambria", "Times New Roman", "serif"],
      },
      boxShadow: { card: "0 1px 2px rgba(15,23,42,0.04), 0 4px 16px rgba(15,23,42,0.06)" },
    },
  },
  plugins: [],
};
export default config;
