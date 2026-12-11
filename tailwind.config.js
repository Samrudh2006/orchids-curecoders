/** Tailwind build config. Mirrors the theme the CDN script used to carry. */
module.exports = {
        darkMode: 'class',
        theme: {
          extend: {
            fontFamily: {
              sans: ['Inter', 'sans-serif'],
              display: ['Newsreader', 'Georgia', 'serif'],
            },
            colors: {
              primary: {
                // #0e7490 is the teal the hero button already uses; white text on
                // it clears 4.5:1, which #06b6d4 did not.
                DEFAULT: '#0b7a8f', // CureCoders teal
                light: '#2ba3b8',
                dark: '#085f70',
              },
              secondary: {
                DEFAULT: '#f59e0b', // Pharmaceutical Orange
                light: '#fbbf24',
                dark: '#d97706',
              },
              pharma: {
                blue: '#1e293b',
                cyan: '#0b7a8f',
                orange: '#f59e0b',
                green: '#10b981',
                red: '#ef4444',
                purple: '#8b5cf6',
              }
            },
            boxShadow: {
                md: '0 1px 2px rgba(15,23,42,0.10), 0 2px 6px rgba(15,23,42,0.06)',
                lg: '0 1px 3px rgba(15,23,42,0.10), 0 6px 14px rgba(15,23,42,0.07)',
                xl: '0 2px 4px rgba(15,23,42,0.10), 0 10px 22px rgba(15,23,42,0.08)',
                '2xl': '0 3px 6px rgba(15,23,42,0.12), 0 16px 32px rgba(15,23,42,0.10)',
            },
            animation: {
                'gradient-x': 'gradient-x 5s ease infinite',
                'pulse-fast': 'pulse 1.5s cubic-bezier(0.4, 0, 0.6, 1) infinite',
                'float': 'float 8s ease-in-out infinite',
                'fade-in': 'fade-in 0.6s ease-out',
                'slide-up': 'slide-up 0.6s ease-out',
                'slide-in-right': 'slide-in-right 0.6s ease-out',
                'scale-in': 'scale-in 0.3s ease-out',
                'bounce-soft': 'bounce-soft 2s infinite',
                'overlay-in': 'overlay-in 0.18s ease-out',
                'dialog-in': 'dialog-in 0.2s ease-out',
                'shimmer': 'shimmer 3s linear infinite',
                'spotlight': 'spotlight 8s ease-in-out infinite',
            },
            keyframes: {
                'gradient-x': {
                    '0%, 100%': { 'background-position': '0% 50%' },
                    '50%': { 'background-position': '100% 50%' },
                },
                'float': {
                    '0%': { transform: 'translateY(0px)', opacity: 0.6 },
                    '50%': { transform: 'translateY(-25px)', opacity: 1 },
                    '100%': { transform: 'translateY(0px)', opacity: 0.6 },
                },
                'fade-in': {
                    '0%': { opacity: 0, transform: 'translateY(10px)' },
                    '100%': { opacity: 1, transform: 'translateY(0)' },
                },
                'slide-up': {
                    '0%': { opacity: 0, transform: 'translateY(30px)' },
                    '100%': { opacity: 1, transform: 'translateY(0)' },
                },
                'slide-in-right': {
                    '0%': { opacity: 0, transform: 'translateX(30px)' },
                    '100%': { opacity: 1, transform: 'translateX(0)' },
                },
                'overlay-in': {
                    '0%': { opacity: 0 },
                    '100%': { opacity: 1 },
                },
                'dialog-in': {
                    '0%': { opacity: 0, transform: 'translate(-50%, -48%) scale(0.96)' },
                    '100%': { opacity: 1, transform: 'translate(-50%, -50%) scale(1)' },
                },
                'shimmer': {
                    '0%': { 'background-position': '200% 0' },
                    '100%': { 'background-position': '-200% 0' },
                },
                'spotlight': {
                    '0%, 100%': { opacity: 0.3 },
                    '50%': { opacity: 0.6 },
                },
                'scale-in': {
                    '0%': { opacity: 0, transform: 'scale(0.95)' },
                    '100%': { opacity: 1, transform: 'scale(1)' },
                },
                'bounce-soft': {
                    '0%, 20%, 53%, 80%, 100%': { transform: 'translateY(0)' },
                    '40%, 43%': { transform: 'translateY(-10px)' },
                    '70%': { transform: 'translateY(-5px)' },
                    '90%': { transform: 'translateY(-2px)' },
                }
            }
          }
        }
      };

module.exports.content = [
  './index.html',
  './*.tsx',
  './components/**/*.{ts,tsx}',
  './pages/**/*.{ts,tsx}',
  './context/**/*.{ts,tsx}',
  './hooks/**/*.{ts,tsx}',
  './services/**/*.{ts,tsx}',
];

// Classes assembled at runtime, so the scanner cannot see them.
module.exports.safelist = [
  'bg-indigo-400', 'bg-emerald-400', 'bg-amber-400', 'bg-red-400', 'bg-violet-400',
  'bg-pink-400', 'bg-cyan-400', 'bg-blue-400', 'bg-green-400', 'bg-purple-400',
  'bg-slate-400', 'bg-orange-400', 'bg-teal-400',
];
