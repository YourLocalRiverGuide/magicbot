/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        'mtg-blue': '#0066CC',
        'mtg-black': '#1A1A1A',
        'mtg-gold': '#D4AF37',
        'mtg-green': '#228B22',
        'mtg-red': '#CC0000',
        'mtg-white': '#F5F5DC',
        'mtg-colorless': '#808080',
      }
    },
  },
  plugins: [],
}
