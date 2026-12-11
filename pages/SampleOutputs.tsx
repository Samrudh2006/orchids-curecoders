import React, { useState } from 'react';
import getApiUrl, { getAuthHeaders } from '../services/apiConfig';
import { summariseLocally, localModelName } from '../services/localModel';

type TabId = 'trials' | 'patents' | 'web' | 'market' | 'trade' | 'upload';

const tabs: { id: TabId; label: string; icon: string; agent: string }[] = [
  { id: 'trials', label: 'Clinical Trials', icon: '🔬', agent: 'clinical_trials' },
  { id: 'patents', label: 'Patents', icon: '📄', agent: 'patents' },
  { id: 'web', label: 'Web Intelligence', icon: '🌐', agent: 'web_signals' },
  { id: 'market', label: 'Market Data', icon: '📊', agent: 'market_data' },
  { id: 'trade', label: 'Trade Data', icon: '🚢', agent: 'exim_sourcing' },
  { id: 'upload', label: 'Your Documents', icon: '📁', agent: 'internal_documents' },
];

// Each tab runs the real worker agent for the question typed above.
const SampleOutputs: React.FC = () => {
  const [query, setQuery] = useState('');
  const [activeTab, setActiveTab] = useState<TabId>('trials');
  const [results, setResults] = useState<Record<string, any>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadState, setUploadState] = useState<string | null>(null);
  const [localSummary, setLocalSummary] = useState<string | null>(null);
  const [localStatus, setLocalStatus] = useState<string | null>(null);

  const active = tabs.find((t) => t.id === activeTab)!;

  const runAgent = async () => {
    if (!query.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${getApiUrl()}/api/agent-data`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({ agentName: active.agent, prompt: query.trim() }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `Request failed (${res.status})`);
      setResults((prev) => ({ ...prev, [`${active.id}:${query.trim()}`]: json }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Request failed');
    } finally {
      setLoading(false);
    }
  };

  const uploadDocument = async (file: File) => {
    setUploadState('Uploading and indexing...');
    try {
      const body = new FormData();
      body.append('file', file);
      const res = await fetch(`${getApiUrl()}/api/upload`, { method: 'POST', headers: getAuthHeaders(), body });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `Upload failed (${res.status})`);
      setUploadState(`${file.name} indexed (${json.chunksProcessed} passages). Ask a question above and run it.`);
    } catch (e) {
      setUploadState(e instanceof Error ? e.message : 'Upload failed');
    }
  };

  const data = results[`${active.id}:${query.trim()}`];
  const list: any[] =
    data?.trials || data?.patents || data?.webSignals || [];

  const handlePrint = () => window.print();

  const runLocalSummary = async () => {
    if (!data) return;
    setLocalSummary(null);
    setLocalStatus('Starting the open model...');
    try {
      const summary = await summariseLocally(query.trim(), data, setLocalStatus);
      setLocalSummary(summary);
      setLocalStatus(null);
    } catch (e) {
      setLocalStatus(e instanceof Error ? e.message : 'The open model could not run in this browser.');
    }
  };

  return (
    <div className="bg-gradient-to-br from-slate-900 via-slate-800 to-indigo-900 py-14 lg:py-24 print:bg-white print:text-black">
      <div className="container mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center mb-10">
          <h1 className="font-display text-4xl sm:text-5xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-primary-light via-blue-400 to-purple-400 pb-1">
            Agent Outputs
          </h1>
          <p className="mt-4 text-lg text-slate-300 max-w-3xl mx-auto print:text-gray-600">
            Ask a question and see exactly what each worker agent returns from its real source.
          </p>
          <div className="flex justify-center gap-3 mt-6 print:hidden">
            <button onClick={handlePrint} className="px-4 py-2 bg-slate-700 hover:bg-slate-600 text-white rounded-lg transition">Print</button>
          </div>
        </div>

        <form
          onSubmit={(e) => { e.preventDefault(); runAgent(); }}
          className="max-w-3xl mx-auto mb-8 flex flex-col sm:flex-row gap-3 print:hidden"
        >
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="e.g. semaglutide obesity"
            aria-label="Question for the agent"
            className="flex-1 min-w-0 px-4 py-3 rounded-lg bg-slate-800 border border-slate-600 text-white placeholder-slate-400 focus:outline-none focus:border-primary"
          />
          <button
            type="submit"
            disabled={loading || !query.trim()}
            className="px-6 py-3 rounded-lg bg-primary-dark hover:bg-primary disabled:opacity-50 text-white font-semibold whitespace-nowrap transition"
          >
            {loading ? 'Running...' : 'Run agent'}
          </button>
        </form>

        <div className="bg-slate-800/50 backdrop-blur-sm rounded-2xl shadow-xl overflow-hidden border border-slate-700">
          <div className="border-b border-slate-700">
            {/* Two columns on phones so no tab is hidden off the edge; a single row from sm up. */}
            <nav className="grid grid-cols-2 sm:grid-cols-3 lg:flex lg:overflow-x-auto">
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => { setActiveTab(tab.id); setError(null); }}
                  className={`w-full lg:w-auto lg:flex-1 lg:min-w-[140px] px-4 lg:px-6 py-3.5 lg:py-4 text-sm font-medium text-left transition-colors ${
                    activeTab === tab.id
                      ? 'text-primary-light border-b-2 border-primary-light bg-cyan-900/20'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <span className="mr-2">{tab.icon}</span>
                  {tab.label}
                </button>
              ))}
            </nav>
          </div>

          <div className="p-6 space-y-4 text-slate-200">
            {error && <p className="text-red-400 text-sm">{error}</p>}

            {data && activeTab !== 'upload' && (
              <div className="rounded-lg border border-slate-700 bg-slate-900/60 p-4 print:hidden">
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    onClick={runLocalSummary}
                    disabled={localStatus !== null && localSummary === null}
                    className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-semibold transition"
                  >
                    Summarise in this browser (open model, no API key)
                  </button>
                  <span className="text-xs text-slate-400">
                    Runs {localModelName()} on your device. Nothing is sent to a server.
                  </span>
                </div>
                {localStatus && <p className="mt-3 text-xs text-cyan-300">{localStatus}</p>}
                {localSummary && (
                  <div className="mt-3">
                    <p className="text-xs uppercase tracking-wide text-slate-400 mb-1">Local summary</p>
                    <p className="text-sm text-slate-200 whitespace-pre-wrap">{localSummary}</p>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'upload' && (
              <div className="space-y-4">
                <p className="text-sm text-slate-400">
                  Upload a PDF, DOCX or TXT (signed-in users only). It is split into passages and indexed. Then run a question to see the passages the Internal Docs agent retrieves.
                </p>
                <input
                  type="file"
                  accept=".pdf,.docx,.txt"
                  aria-label="Document to upload"
                  onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadDocument(f); }}
                  className="block text-sm text-slate-300"
                />
                {uploadState && <p className="text-sm text-cyan-300">{uploadState}</p>}
                {Array.isArray(data?.internal_documents?.summary) && (
                  <ul className="space-y-3">
                    {data.internal_documents.summary.map((passage: string, i: number) => (
                      <li key={i} className="p-3 bg-slate-900/60 rounded-lg border border-slate-700 text-sm whitespace-pre-wrap">{passage}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {(activeTab === 'market' || activeTab === 'trade') && data && (
              <p className="text-sm text-slate-400">{data.note || 'No data returned.'}</p>
            )}

            {['trials', 'patents', 'web'].includes(activeTab) && data && list.length === 0 && (
              <p className="text-sm text-slate-400">
                No results from this source for that question.
                {activeTab === 'patents' && ' Patent search is not available yet: the public patent API this feature used was retired, so there is nothing to search.'}
              </p>
            )}

            {activeTab === 'trials' && list.map((t: any, i: number) => (
              <div key={t.id || i} className="p-4 bg-slate-900/60 rounded-lg border border-slate-700">
                {t.id ? (
                  <a href={`https://clinicaltrials.gov/study/${t.id}`} target="_blank" rel="noreferrer" className="font-semibold text-cyan-300 hover:underline">{t.title}</a>
                ) : (
                  <span className="font-semibold text-slate-200">{t.title}</span>
                )}
                <p className="text-xs text-slate-400 mt-1">{[t.id, t.phase, t.status, t.sponsor].filter(Boolean).join(' · ')}</p>
                {t.summary && <p className="text-sm mt-2 text-slate-300">{t.summary}</p>}
              </div>
            ))}

            {activeTab === 'patents' && list.map((p: any, i: number) => (
              <div key={i} className="p-4 bg-slate-900/60 rounded-lg border border-slate-700">
                <a href={p.url} target="_blank" rel="noreferrer" className="font-semibold text-cyan-300 hover:underline">{p.title}</a>
                <p className="text-xs text-slate-400 mt-1">{p.owner} · expires {p.expiryDate} · risk {p.ftRisk}</p>
              </div>
            ))}

            {activeTab === 'web' && list.map((s: any, i: number) => (
              <div key={i} className="p-4 bg-slate-900/60 rounded-lg border border-slate-700">
                <a href={s.url} target="_blank" rel="noreferrer" className="font-semibold text-cyan-300 hover:underline">{s.title}</a>
                <p className="text-xs text-slate-400 mt-1">{s.source}</p>
                {s.excerpt && <p className="text-sm mt-2 text-slate-300">{s.excerpt}</p>}
              </div>
            ))}

            {!data && activeTab !== 'upload' && !error && (
              <p className="text-sm text-slate-400">Type a question above and run the agent.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default SampleOutputs;
