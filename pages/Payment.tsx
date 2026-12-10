import React from 'react';
import { Link } from 'react-router-dom';
import { Check, ArrowLeft, Crown } from '../components/Icons';
import { useAppContext } from '../hooks/useAppContext';

// What exists in the app today. Every line below maps to a working feature.
const everyone = [
  'Unlimited research queries, no daily cap',
  'Clinical trial results from ClinicalTrials.gov',
  'Web news signals from live headlines',
  'Report export to PDF, Excel and PowerPoint',
  'Documentation pages: architecture, data sources, queries, product journey, reports',
];

const withAccount = [
  'Research history saved to your account',
  'Bookmarks (Saved) for results you want to keep',
  'Compare two research results side by side',
  'Team collaboration: share a workspace and chat',
  'Upload your own documents and search them',
];

export default function Payment() {
  const { user } = useAppContext();

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-indigo-900 py-12">
      <div className="container mx-auto px-4 max-w-4xl text-slate-200">
        <Link to="/" className="inline-flex items-center gap-2 text-cyan-300 hover:text-cyan-200 mb-8 text-sm">
          <ArrowLeft className="w-4 h-4" />
          Back to home
        </Link>

        <div className="text-center mb-10">
          <Crown className="w-10 h-10 text-amber-400 mx-auto mb-3" />
          <h1 className="font-display text-4xl font-extrabold text-white">Plans</h1>
          <p className="mt-3 text-slate-300 max-w-2xl mx-auto">
            CureCoders is free to use right now. No payment is taken on this site, and there are no paid plans yet.
          </p>
        </div>

        <div className="grid md:grid-cols-2 gap-6">
          <section className="bg-slate-800/60 border border-slate-700 rounded-2xl p-6">
            <h2 className="text-xl font-bold text-white mb-1">Everyone</h2>
            <p className="text-sm text-slate-400 mb-4">No account needed</p>
            <ul className="space-y-3">
              {everyone.map((f) => (
                <li key={f} className="flex gap-3 text-sm">
                  <Check className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
                  {f}
                </li>
              ))}
            </ul>
          </section>

          <section className="bg-slate-800/60 border border-cyan-700/60 rounded-2xl p-6">
            <h2 className="text-xl font-bold text-white mb-1">Free account</h2>
            <p className="text-sm text-slate-400 mb-4">Everything above, plus</p>
            <ul className="space-y-3">
              {withAccount.map((f) => (
                <li key={f} className="flex gap-3 text-sm">
                  <Check className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
                  {f}
                </li>
              ))}
            </ul>
            {user ? (
              <p className="mt-6 text-sm text-emerald-300">You are signed in, so all of this is available to you now.</p>
            ) : (
              <button
                onClick={() => window.dispatchEvent(new CustomEvent('open-login'))}
                className="mt-6 w-full px-4 py-3 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 text-white font-semibold hover:opacity-90 transition"
              >
                Create a free account
              </button>
            )}
          </section>
        </div>

        <p className="mt-8 text-center text-sm text-slate-400">
          If paid plans are added later, they will be announced here before anything is charged.
        </p>
      </div>
    </div>
  );
}
