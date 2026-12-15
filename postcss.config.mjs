// Tailwind through PostCSS (DEC-88). The normal build (Turbopack) compiles the styles
// with the loader named in next.config.ts and does not need this file. A webpack build
// (`next build --webpack`, which Hostinger's managed hosting requires for this version of
// Next.js) has no such loader: without this file its CSS is left uncompiled and the site
// has no styles.
const config = {
  plugins: {
    "@tailwindcss/postcss": {},
  },
};

export default config;
