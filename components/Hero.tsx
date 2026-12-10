import React from 'react';
import { Link } from 'react-router-dom';
import { useVoiceFeatures } from '../hooks/useVoiceFeatures';
import { useTheme } from '../context/ThemeContext';
import { Spotlight } from './ui/spotlight';
import { ShimmerButton } from './ui/shimmer-button';
import { Reveal } from './ui/reveal';

interface HeroProps {
    onTryDemo: () => void;
}

const MoleculeParticles = () => (
    <div className="absolute inset-0 z-10 pointer-events-none" aria-hidden="true">
        <div className="absolute top-[20%] left-[10%] w-2 h-2 bg-primary-light/60 rounded-full animate-float" style={{ animationDelay: '0s', animationDuration: '10s' }}></div>
        <div className="absolute top-[80%] left-[5%] w-3 h-3 bg-purple-400/60 rounded-full animate-float" style={{ animationDelay: '1.5s', animationDuration: '12s' }}></div>
        <div className="absolute top-[15%] left-[30%] w-1 h-1 bg-primary-light/50 rounded-full animate-float" style={{ animationDelay: '3s', animationDuration: '8s' }}></div>
        <div className="absolute top-[50%] left-[45%] w-3 h-3 bg-blue-400/50 rounded-full animate-float" style={{ animationDelay: '0.5s', animationDuration: '11s' }}></div>
        <div className="absolute top-[5%] left-[60%] w-2 h-2 bg-primary-light/60 rounded-full animate-float" style={{ animationDelay: '2s', animationDuration: '9s' }}></div>
        <div className="absolute top-[70%] left-[75%] w-4 h-4 bg-purple-400/40 rounded-full animate-float" style={{ animationDelay: '1s', animationDuration: '13s' }}></div>
        <div className="absolute top-[30%] left-[90%] w-2 h-2 bg-primary-light/60 rounded-full animate-float" style={{ animationDelay: '2.5s', animationDuration: '10s' }}></div>
        <div className="absolute top-[90%] left-[50%] w-1 h-1 bg-blue-400/40 rounded-full animate-float" style={{ animationDelay: '4s', animationDuration: '7s' }}></div>
    </div>
);

const Hero: React.FC<HeroProps> = ({ onTryDemo }) => {
  const { explainFeature } = useVoiceFeatures();
  const { isDark } = useTheme();

  const handleDemoClick = () => {
    explainFeature('demo-suggestion');
    onTryDemo();
  };

  return (
    <div className="relative overflow-hidden min-h-[85vh] flex items-center bg-[#F8FAFC] dark:bg-[#0f1a24]">

      {/* Background photograph: modern pharmaceutical laboratory, light and dark variants. */}
      <div className="absolute inset-0 z-0" aria-hidden="true">
        {/* Only the active theme's photograph is fetched; the hidden one used to
            download too, which cost about 145 KB on every visit. */}
        <picture>
          <source
            type="image/avif"
            srcSet={(isDark ? "/images/bg/cc-hero-lab-dark-800.avif 800w, /images/bg/cc-hero-lab-dark-1280.avif 1280w"
                           : "/images/bg/cc-hero-lab-light-800.avif 800w, /images/bg/cc-hero-lab-light-1280.avif 1280w")}
            sizes="100vw"
          />
          <img
            src={isDark ? "/images/bg/cc-hero-lab-dark.webp" : "/images/bg/cc-hero-lab-light.webp"}
            srcSet={isDark ? "/images/bg/cc-hero-lab-dark-800.webp 800w, /images/bg/cc-hero-lab-dark-1280.webp 1280w"
                           : "/images/bg/cc-hero-lab-light-800.webp 800w, /images/bg/cc-hero-lab-light-1280.webp 1280w"}
            sizes="100vw"
            alt=""
            className="w-full h-full object-cover object-right"
            decoding="async"
            fetchPriority="high"
          />
        </picture>
        {/* Light veil behind the text only: the photograph fills the whole hero. */}
        <div className="absolute inset-0 sm:hidden bg-[radial-gradient(ellipse_105%_72%_at_50%_42%,rgba(248,250,252,0.95)_0%,rgba(248,250,252,0.88)_55%,rgba(248,250,252,0.55)_80%,rgba(248,250,252,0.30)_100%)] dark:bg-[radial-gradient(ellipse_105%_72%_at_50%_42%,rgba(15,26,36,0.95)_0%,rgba(15,26,36,0.88)_55%,rgba(15,26,36,0.55)_80%,rgba(15,26,36,0.35)_100%)]" />
        <div className="absolute inset-0 hidden sm:block bg-[radial-gradient(ellipse_60%_64%_at_50%_46%,rgba(248,250,252,0.58)_0%,rgba(248,250,252,0.36)_45%,rgba(248,250,252,0.12)_72%,rgba(248,250,252,0.0)_100%)] dark:bg-[radial-gradient(ellipse_60%_64%_at_50%_46%,rgba(15,26,36,0.74)_0%,rgba(15,26,36,0.56)_45%,rgba(15,26,36,0.24)_72%,rgba(15,26,36,0.0)_100%)]" />
        <div className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-[#F8FAFC]/95 via-[#F8FAFC]/45 to-transparent dark:from-[#0f1a24]/95 dark:via-[#0f1a24]/45" />
      </div>

      <Spotlight className="z-10 hidden dark:block" />

      <div className="relative z-20 w-full container mx-auto px-4 sm:px-6 lg:px-8 py-20 sm:py-28 [text-shadow:0_1px_3px_rgba(248,250,252,0.9)] dark:[text-shadow:0_1px_3px_rgba(15,26,36,0.85)]">
        <div className="max-w-4xl mx-auto text-left sm:text-center animate-fade-in">

          <div className="mb-8">
            <div className="inline-flex items-center px-3 py-1.5 rounded-md text-sm font-semibold mb-6
              bg-[#ecf6f8] dark:bg-[#14303a]
              text-[#0b5565] dark:text-[#7dd3e4]
              border border-[#b9dce4] dark:border-[#1f4a58]">
              AI-Powered Pharmaceutical Intelligence
            </div>

            <h1 className="font-display text-5xl sm:text-6xl lg:text-7xl font-semibold tracking-tight leading-[1.05] text-[#0b3a47] dark:text-[#e6f4f7]">
              CureCoders
            </h1>

            <p className="mt-4 font-display text-xl sm:text-2xl lg:text-3xl font-medium text-[#1E293B] dark:text-slate-100">
              Pharmaceutical Intelligence Platform
            </p>
          </div>

          <p className="mt-8 text-lg sm:text-xl max-w-3xl sm:mx-auto leading-relaxed text-[#334155] dark:text-slate-300">
            From query to comprehensive insights in minutes. Our AI agents orchestrate dynamic,
            data-driven reports to accelerate your strategic decisions in drug discovery,
            competitive intelligence, and market analysis.
          </p>

          <ul className="mt-10 flex flex-wrap sm:justify-center gap-x-8 gap-y-2 text-sm font-semibold text-[#1E293B] dark:text-slate-200">
            {['Multi-Agent AI', 'Real-time Analysis', 'Advanced Reporting'].map((label) => (
              <li key={label} className="flex items-center gap-2">
                <span className="inline-block w-2 h-2 bg-[#06b6d4]" aria-hidden="true"></span>
                {label}
              </li>
            ))}
          </ul>

          <div className="mt-10">
            <ShimmerButton
              onClick={handleDemoClick}
              onMouseEnter={() => explainFeature('workspace')}
            >
              <span>Start Your Analysis</span>
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7l5 5-5 5M6 12h12" />
              </svg>
            </ShimmerButton>

            <div className="mt-5 flex justify-start sm:justify-center">
              <p className="inline-flex items-center rounded-md border border-[#cbd5e1] bg-[#F8FAFC]/95 px-3 py-1.5 text-sm font-medium text-[#0f172a] dark:border-slate-600 dark:bg-[#0f1a24]/95 dark:text-slate-100">
                No signup required • Instant access • Professional results
              </p>
            </div>
          </div>

          <Reveal className="mt-14 p-6 rounded-md border border-[#94a3b8] bg-[#F8FAFC]/95 shadow-[0_1px_2px_rgba(15,23,42,0.08)] dark:border-slate-600 dark:bg-[#0f1a24]/95 text-left">
            <h2 className="text-xs font-bold uppercase tracking-wider mb-4 text-[#334155] dark:text-slate-200">
              Explore Our Platform
            </h2>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-10">
              {[
                { to: '/architecture', label: 'Architecture', desc: '7 AI Agents' },
                { to: '/samples',      label: 'Agent Outputs', desc: 'Live Agent Results' },
                { to: '/apis',         label: 'Data Source APIs',      desc: 'Data Sources' },
                { to: '/queries',      label: 'Queries',        desc: '10+ Examples' },
                { to: '/journey',      label: 'Product Journey', desc: '5-Slide PPT' },
                { to: '/reports',      label: 'Reports',        desc: 'PDF & Excel' },
              ].map((item) => (
                <li key={item.to} className="border-b border-[#e2e8f0] dark:border-slate-700">
                  <Link to={item.to} className="flex items-baseline justify-between py-3 text-[#1E293B] dark:text-slate-50 hover:text-[#0e7490] dark:hover:text-[#7dd3e4] transition-colors">
                    <span className="font-bold text-sm text-[#0f172a] dark:text-white">{item.label}</span>
                    <span className="text-xs font-medium text-[#334155] dark:text-slate-300">{item.desc}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Reveal>

        </div>
      </div>
    </div>
  );
};

export default Hero;
