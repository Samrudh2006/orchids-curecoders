import React, { useState } from 'react';
import getApiUrl from '../services/apiConfig';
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
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [sending, setSending] = useState(false);

  const joinWaitlist = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setStatus(null);
    try {
      const res = await fetch(`${getApiUrl()}/api/waitlist`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `Request failed (${res.status})`);
      setStatus({ ok: true, text: 'You are on the list. We will email you if paid plans are added.' });
      setEmail('');
    } catch (err) {
      setStatus({ ok: false, text: err instanceof Error ? err.message : 'Request failed' });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="bg-gradient-to-br from-slate-900 via-slate-800 to-indigo-900 py-14 lg:py-24">
      <div className="container mx-auto px-4 sm:px-6 lg:px-8 max-w-4xl text-slate-200">
        <Link to="/" className="inline-flex items-center gap-2 text-cyan-300 hover:text-cyan-200 mb-8 text-sm">
          <ArrowLeft className="w-4 h-4" />
          Back to home
        </Link>

        <div className="text-center mb-10">
          <Crown className="w-10 h-10 text-amber-400 mx-auto mb-3" />
          <h1 className="font-display text-4xl sm:text-5xl font-extrabold text-white">Plans</h1>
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
                className="mt-6 w-full px-4 py-3 rounded-xl bg-gradient-to-r from-primary to-blue-600 text-white font-semibold hover:opacity-90 transition"
              >
                Create a free account
              </button>
            )}
          </section>
        </div>

        <section className="mt-10 max-w-xl mx-auto bg-slate-800/60 border border-slate-700 rounded-2xl p-6">
          <h2 className="text-lg font-bold text-white mb-1">Paid plans waitlist</h2>
          <p className="text-sm text-slate-400 mb-4">
            There are no paid plans yet. Leave your email and you will be told if that changes. Nothing is charged.
          </p>
          <form onSubmit={joinWaitlist} className="flex gap-3">
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              aria-label="Email address"
              className="flex-1 min-w-0 px-4 py-2.5 rounded-lg bg-slate-900 border border-slate-600 text-white placeholder-slate-500 focus:outline-none focus:border-primary"
            />
            <button type="submit" disabled={sending} className="px-5 py-2.5 rounded-lg bg-primary-dark hover:bg-primary disabled:opacity-50 text-white font-semibold transition">
              {sending ? 'Sending...' : 'Join'}
            </button>
          </form>
          {status && <p className={`mt-3 text-sm ${status.ok ? 'text-emerald-300' : 'text-red-400'}`}>{status.text}</p>}
        </section>
      </div>
    </div>
  );
}
