/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Inter", "ui-sans-serif", "system-ui", "sans-serif"],
        display: ["Manrope", "Inter", "ui-sans-serif", "system-ui", "sans-serif"],
      },
      borderRadius: { lg: "0.75rem", xl: "0.875rem", "2xl": "1.375rem" },
      colors: {
        // The website's ink, and the app's purple and lilac.
        ink: "#211e29",
        action: { DEFAULT: "#211e29", hover: "#554269" },
        lilac: "#d9c8fb",
        // Tailwind's neutral grey, warmed to sit on the website's paper colour.
        slate: {
          50: "#fbf6f3", 100: "#f5edea", 200: "#e9dfdd", 300: "#d9cfd5", 400: "#81778a", 500: "#6b6271",
          600: "#605762", 700: "#443b45", 800: "#332c41", 900: "#211e29", 950: "#17141c",
        },
        primary: "rgb(var(--primary) / <alpha-value>)",
        "primary-foreground": "rgb(var(--primary-foreground) / <alpha-value>)",
        background: "rgb(var(--background) / <alpha-value>)",
        foreground: "rgb(var(--foreground) / <alpha-value>)",
        card: "rgb(var(--card) / <alpha-value>)",
        "card-foreground": "rgb(var(--foreground) / <alpha-value>)",
        muted: "rgb(var(--muted) / <alpha-value>)",
        "muted-foreground": "rgb(var(--muted-foreground) / <alpha-value>)",
        border: "rgb(var(--border) / <alpha-value>)",
        success: "rgb(var(--success) / <alpha-value>)",
        warning: "rgb(var(--warning) / <alpha-value>)",
        destructive: "rgb(var(--destructive) / <alpha-value>)",
        info: "rgb(var(--info) / <alpha-value>)",
      },
    },
  },
  plugins: [],
}
