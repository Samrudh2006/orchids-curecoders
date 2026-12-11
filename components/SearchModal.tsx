import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, Sparkles, Clock, History, FileText, X, ExternalLink, Database } from './Icons';
import { readBrowserHistory, type BrowserHistoryEntry } from '../services/browserHistory';
import { useAppContext } from '../hooks/useAppContext';

interface SearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSearch: (query: string) => void;
}

/**
 * The pages this box can take you to, with the words someone would plausibly
 * type for each. Paths and labels match the header navigation.
 */
const PAGES = [
  { path: '/', label: 'Home', detail: 'Ask a research question', keywords: 'home start ask query workspace agents run' },
  { path: '/architecture', label: 'Architecture', detail: 'How the agent pipeline works', keywords: 'architecture agents pipeline diagram how it works orchestration' },
  { path: '/samples', label: 'Agent Outputs', detail: 'What each agent returns', keywords: 'samples outputs agent results examples evidence' },
  { path: '/apis', label: 'Data Source APIs', detail: 'The public sources the agents call', keywords: 'apis data sources pubmed clinicaltrials patents pubchem openfda drugs trials' },
  { path: '/queries', label: 'Strategic Queries', detail: 'Research questions to start from', keywords: 'queries strategic templates prompts questions library' },
  { path: '/journey', label: 'Product Journey', detail: 'How a query becomes a report', keywords: 'journey process timeline steps roadmap' },
  { path: '/reports', label: 'Reports', detail: 'Excel and PowerPoint exports', keywords: 'reports export excel spreadsheet powerpoint pptx deck download' },
  { path: '/history', label: 'Search History', detail: 'Runs you have made in this browser', keywords: 'history past runs saved previous' },
];

type ResultItem =
  | { kind: 'run'; key: string; title: string; detail: string; run: BrowserHistoryEntry }
  | { kind: 'page'; key: string; title: string; detail: string; path: string }
  | { kind: 'ask'; key: string; title: string; detail: string; query: string };

function tokensOf(query: string): string[] {
  return query.toLowerCase().split(/\s+/).filter(Boolean);
}

function matches(haystack: string, tokens: string[]): boolean {
  const text = haystack.toLowerCase();
  return tokens.every((token) => text.includes(token));
}

function readRecentSearches(): string[] {
  try {
    const raw = localStorage.getItem('curecoders_recent_searches');
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string').slice(0, 5) : [];
  } catch {
    return [];
  }
}

export default function SearchModal({ isOpen, onClose, onSearch }: SearchModalProps) {
  const navigate = useNavigate();
  // Saved runs live behind the account wall (the History page needs a signed-in
  // user), so a signed-out visitor is not offered a link they cannot open.
  const { user } = useAppContext();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [runs, setRuns] = useState<BrowserHistoryEntry[]>([]);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);

  // Runs are read when the box opens, so a run finished a moment ago is here.
  useEffect(() => {
    if (!isOpen) return;
    setRuns(user ? readBrowserHistory() : []);
    setRecentSearches(readRecentSearches());
  }, [isOpen, user]);

  // Remember what had focus, lock the page behind the dialog, and put focus
  // back where it was on close.
  useEffect(() => {
    if (!isOpen) return;
    restoreFocusRef.current = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusTimer = window.setTimeout(() => inputRef.current?.focus(), 0);
    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = previousOverflow;
      restoreFocusRef.current?.focus?.();
    };
  }, [isOpen]);

  const results = useMemo<ResultItem[]>(() => {
    const tokens = tokensOf(query);
    if (tokens.length === 0) return [];

    const runMatches: ResultItem[] = runs
      .filter((run) => matches(`${run.prompt} ${run.summary}`, tokens))
      .slice(0, 4)
      .map((run) => ({
        kind: 'run',
        key: `run-${run.id}`,
        title: run.prompt,
        detail: `Run from ${new Date(run.timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} · ${run.agentCount} agent${run.agentCount === 1 ? '' : 's'} returned data`,
        run,
      }));

    const pageMatches: ResultItem[] = PAGES
      .filter((page) => matches(`${page.label} ${page.detail} ${page.keywords}`, tokens))
      .slice(0, 4)
      .map((page) => ({
        kind: 'page',
        key: `page-${page.path}`,
        title: page.label,
        detail: page.detail,
        path: page.path,
      }));

    const ask: ResultItem = {
      kind: 'ask',
      key: 'ask',
      title: `Run AI analysis for "${query.trim()}"`,
      detail: 'Sends this question to the agents on the home page',
      query: query.trim(),
    };

    return [...runMatches, ...pageMatches, ask];
  }, [query, runs]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  const activate = useCallback(
    (item: ResultItem) => {
      if (item.kind === 'run') {
        navigate(`/history?q=${encodeURIComponent(item.run.prompt)}`);
        onClose();
        return;
      }
      if (item.kind === 'page') {
        navigate(item.path);
        onClose();
        return;
      }
      onSearch(item.query);
      onClose();
      setQuery('');
    },
    [navigate, onClose, onSearch],
  );

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      return;
    }

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (results.length === 0) return;
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActiveIndex((current) => (current + step + results.length) % results.length);
      return;
    }

    if (event.key === 'Enter') {
      // Enter during an IME composition commits the composition, not the search.
      if (event.nativeEvent.isComposing) return;
      const item = results[activeIndex];
      if (item) {
        event.preventDefault();
        activate(item);
      }
      return;
    }

    if (event.key === 'Tab') {
      const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
        'input, button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
      );
      if (!focusable || focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  };

  if (!isOpen) return null;

  const quickLinks = [
    { path: '/queries', label: 'Strategic Queries', icon: Sparkles },
    { path: '/history', label: 'Search History', icon: History },
    { path: '/reports', label: 'Reports', icon: FileText },
    { path: '/apis', label: 'Data Source APIs', icon: Database },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[15vh] p-4 bg-black/60 backdrop-blur-sm"
      onClick={onClose}
      role="presentation"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Search runs and pages"
        onKeyDown={onKeyDown}
        onClick={(event) => event.stopPropagation()}
        className="w-full max-w-2xl bg-white dark:bg-slate-900 rounded-2xl shadow-2xl overflow-hidden"
      >
        <div className="flex items-center gap-3 p-4 border-b border-slate-200 dark:border-slate-700">
          <Search className="w-5 h-5 text-slate-400" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            role="combobox"
            aria-expanded={results.length > 0}
            aria-controls="search-results"
            aria-autocomplete="list"
            aria-activedescendant={results.length > 0 ? `search-result-${activeIndex}` : undefined}
            aria-label="Search your runs and pages, or ask a new question"
            placeholder="Search your runs and pages, or ask a new question..."
            className="flex-1 bg-transparent text-lg text-slate-800 dark:text-white placeholder-slate-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-2 max-h-[52vh] overflow-y-auto">
          {query.trim() ? (
            <ul id="search-results" role="listbox" aria-label="Search results" className="space-y-1">
              {results.map((item, index) => {
                const isActive = index === activeIndex;
                return (
                  // The option itself is the click target: a button inside a
                  // role="option" is a nested interactive control. Keyboard use
                  // goes through the combobox (arrows move, Enter opens).
                  <li
                    key={item.key}
                    id={`search-result-${index}`}
                    role="option"
                    aria-selected={isActive}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => activate(item)}
                    className={`flex cursor-pointer items-start gap-3 rounded-lg p-3 transition-colors ${
                      isActive ? 'bg-slate-100 dark:bg-slate-800' : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="mt-0.5 text-primary dark:text-primary-light" aria-hidden="true">
                      {item.kind === 'run' ? <Clock className="w-5 h-5" /> : item.kind === 'page' ? <FileText className="w-5 h-5" /> : <Sparkles className="w-5 h-5" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-slate-800 dark:text-white">{item.title}</span>
                      <span className="mt-0.5 block text-xs text-slate-600 dark:text-slate-400">{item.detail}</span>
                    </span>
                    {item.kind !== 'ask' && (
                      <ExternalLink className="mt-1 h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="p-2 space-y-5">
              <div>
                <h3 className="px-2 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">Go to</h3>
                <div className="grid grid-cols-2 gap-2">
                  {quickLinks.map((link) => (
                    <button
                      key={link.path}
                      type="button"
                      onClick={() => {
                        navigate(link.path);
                        onClose();
                      }}
                      className="flex items-center gap-2 p-3 rounded-lg text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors text-left"
                    >
                      <link.icon className="w-4 h-4 text-primary dark:text-primary-light" aria-hidden="true" />
                      {link.label}
                    </button>
                  ))}
                </div>
              </div>

              {runs.length > 0 ? (
                <div>
                  <h3 className="px-2 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">Your last runs</h3>
                  <div className="space-y-1">
                    {runs.slice(0, 3).map((run) => (
                      <button
                        key={run.id}
                        type="button"
                        onClick={() => {
                          navigate(`/history?q=${encodeURIComponent(run.prompt)}`);
                          onClose();
                        }}
                        className="w-full flex items-center gap-3 p-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      >
                        <Clock className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
                        <span className="text-sm text-slate-600 dark:text-slate-300 truncate">{run.prompt}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : recentSearches.length > 0 ? (
                <div>
                  <h3 className="px-2 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">Recent searches</h3>
                  <div className="space-y-1">
                    {recentSearches.map((search) => (
                      <button
                        key={search}
                        type="button"
                        onClick={() => setQuery(search)}
                        className="w-full flex items-center gap-3 p-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      >
                        <Clock className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
                        <span className="text-sm text-slate-600 dark:text-slate-300 truncate">{search}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between px-4 py-3 bg-slate-50 dark:bg-slate-800/50 border-t border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300">
          <span className="flex items-center gap-2">
            <kbd className="px-1.5 py-0.5 bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 rounded">↑</kbd>
            <kbd className="px-1.5 py-0.5 bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 rounded">↓</kbd>
            to move
            <kbd className="ml-2 px-1.5 py-0.5 bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 rounded">Enter</kbd>
            to open
          </span>
          <span className="flex items-center gap-2">
            <kbd className="px-1.5 py-0.5 bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 rounded">Esc</kbd>
            to close
          </span>
        </div>
      </div>
    </div>
  );
}
