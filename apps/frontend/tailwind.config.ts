import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        surface: {
          950: "#09090B",
          900: "#18181B",
          850: "#1E1E22",
          800: "#27272A",
          700: "#3F3F46",
        },
      },
      fontFamily: {
        sans: ["-apple-system", "BlinkMacSystemFont", "Inter", "ui-sans-serif", "system-ui", "Segoe UI", "sans-serif"],
        mono: ["ui-monospace", "SF Mono", "Fira Code", "Fira Mono", "Roboto Mono", "monospace"],
      },
      boxShadow: {
        panel: "0 1px 0 rgba(255,255,255,0.04) inset, 0 18px 60px rgba(0,0,0,0.28)",
        glow: "0 0 20px rgba(59,130,246,0.2)",
      },
    },
  },
  plugins: [],
};

export default config;
