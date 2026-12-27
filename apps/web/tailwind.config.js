/** @type {import('tailwindcss').Config} */
export default {
  content: { relative: true, files: ['./index.html', './src/**/*.{ts,tsx}'] },
  theme: { extend: { colors: { ink: '#16151c', canvas: '#f9f9f9', brandOrange: '#ce340b', leaf: '#44785a' },
    fontFamily: { sans: ['DM Sans Variable', 'ui-sans-serif', 'system-ui', 'sans-serif'] },
    boxShadow: { soft: '0 12px 36px rgba(38, 32, 22, .06)' } } },
  plugins: [],
};
