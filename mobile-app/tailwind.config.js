/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './app/**/*.{js,jsx,ts,tsx}',
    './src/**/*.{js,jsx,ts,tsx}',
  ],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: {
        brand: {
          primary: '#4A0E17',
          secondary: '#A8182C',
          dark: '#29070C',
          gold: '#D8AC5D',
          goldLight: '#F3D693',
          tint: '#F5EAE0',
        },
        surface: {
          base: '#FFFFFF',
          cream: '#FAF4EC',
          muted: '#F3E9DE',
          border: '#E5D8C9',
          burgundy: '#420C14',
        },
        ink: {
          primary: '#1E1113',
          secondary: '#6B585B',
          muted: '#9C8A8C',
        },
      },
    },
  },
  plugins: [],
};
