import React, { useState, useMemo, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAppContext } from '../hooks/useAppContext';
import { useVoiceFeatures } from '../hooks/useVoiceFeatures';
import { History as HistoryIcon, Trash2, Pencil, Calendar, Search, Filter } from '../components/Icons';
import {
  readBrowserHistory,
  removeBrowserHistoryEntry,
  clearBrowserHistory,
  mergeHistory,
  type BrowserHistoryEntry,
} from '../services/browserHistory';
import {
  fetchServerHistory,
  deleteServerHistoryRun,
  deleteAllServerHistory,
} from '../services/historyApi';

const History = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { searchHistory, user } = useAppContext();
  const { speakSectionWelcome, explainFeature, isVoiceEnabled } = useVoiceFeatures();
  // A link from the search box arrives as /history?q=<prompt>, so the filter
  // starts on the run the visitor picked instead of the whole list.
  const linkedQuery = searchParams.get('q') || '';
  const [entries, setEntries] = useState<BrowserHistoryEntry[]>(() => readBrowserHistory());
  const [loadingSaved, setLoadingSaved] = useState(Boolean(user));
  const [historyError, setHistoryError] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState(linkedQuery);
  const [dateFilter, setDateFilter] = useState('all');
  const [showFilters, setShowFilters] = useState(Boolean(linkedQuery));

  // The account's saved runs, merged over this browser's own record.
  useEffect(() => {
    let cancelled = false;
    if (!user) {
      setLoadingSaved(false);
      return;
    }
    setLoadingSaved(true);
    fetchServerHistory()
      .then((saved) => {
        if (cancelled) return;
        setEntries((current) => mergeHistory(saved, current));
      })
      .finally(() => {
        if (!cancelled) setLoadingSaved(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  useEffect(() => {
    if (isVoiceEnabled) {
      speakSectionWelcome('history');
    }
  }, []);

  // Hands the prompt back to the box on the home page so it can be edited and
  // run deliberately. It used to start the run itself, which spent a query on
  // one tap and left no chance to change the wording.
  const handleReplay = (prompt: string) => {
    navigate('/', { state: { prefill: prompt } });
  };

  const handleDelete = async (entry: BrowserHistoryEntry, event: React.MouseEvent) => {
    event.stopPropagation();
    if (!window.confirm('Delete this run from your history? This cannot be undone.')) return;
    setHistoryError('');
    if (entry.queryId) {
      const deleted = await deleteServerHistoryRun(entry.queryId);
      if (!deleted) {
        setHistoryError('That run is still saved on your account. Check your connection and try again.');
        return;
      }
    }
    removeBrowserHistoryEntry(entry.id);
    setEntries((current) => current.filter((item) => item.id !== entry.id));
  };

  const handleClearAll = async () => {
    if (!window.confirm('Are you sure you want to clear all history?')) return;
    setHistoryError('');
    if (user) {
      const cleared = await deleteAllServerHistory();
      if (!cleared) {
        setHistoryError('Your saved runs are still on your account. Check your connection and try again.');
        return;
      }
    }
    clearBrowserHistory();
    setEntries([]);
  };

  // Advanced filtering and search
  const filteredHistory = useMemo(() => {
    let history = entries;
    
    // Search filter
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      history = history.filter((item: any) => 
        item.prompt.toLowerCase().includes(query) ||
        (item.summary && item.summary.toLowerCase().includes(query))
      );
    }
    
    // Date filter
    if (dateFilter !== 'all') {
      const now = new Date();
      history = history.filter((item: any) => {
        const itemDate = new Date(item.timestamp);
        const diffDays = Math.floor((now.getTime() - itemDate.getTime()) / 86400000);
        
        switch (dateFilter) {
          case 'today': return diffDays === 0;
          case 'week': return diffDays <= 7;
          case 'month': return diffDays <= 30;
          case 'quarter': return diffDays <= 90;
          default: return true;
        }
      });
    }
    
    return history;
  }, [entries, searchQuery, dateFilter]);

  const detailedHistory = entries;

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 60) return `${diffMins} minute${diffMins !== 1 ? 's' : ''} ago`;
    if (diffHours < 24) return `${diffHours} hour${diffHours !== 1 ? 's' : ''} ago`;
    if (diffDays < 7) return `${diffDays} day${diffDays !== 1 ? 's' : ''} ago`;
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  };

  return (
    <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-16">
      <div className="max-w-5xl mx-auto">
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <h1 className="font-display text-4xl font-extrabold tracking-tight text-slate-800 dark:text-slate-100 sm:text-5xl">
              Search History
            </h1>
          </div>
          {detailedHistory.length > 0 && (
            <div className="flex flex-wrap items-center gap-3">
              <button
                onClick={() => setShowFilters(!showFilters)}
                className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
              >
                <Filter className="w-4 h-4" />
                Filters
              </button>
              <button
                onClick={handleClearAll}
                className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-900/20 rounded-lg hover:bg-red-100 dark:hover:bg-red-900/40 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
                Clear All
              </button>
            </div>
          )}
        </div>

        {/* Advanced Search & Filters */}
        {detailedHistory.length > 0 && (
          <div className={`transition-all duration-300 overflow-hidden ${showFilters ? 'max-h-96 mb-8' : 'max-h-0'}`}>
            <div className="bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-slate-200 dark:border-slate-700 p-6">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* Search Input */}
                <div className="md:col-span-2">
                  <label htmlFor="history-keyword-filter" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">
                    Search in queries and summaries
                  </label>
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-5 h-5 text-slate-400" />
                    <input
                      id="history-keyword-filter"
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search by keywords, molecules, companies..."
                      className="w-full pl-10 pr-4 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-primary focus:border-transparent"
                    />
                  </div>
                </div>

                {/* Date Filter */}
                <div>
                  <label htmlFor="history-date-filter" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">
                    Time Period
                  </label>
                  <select
                    id="history-date-filter"
                    value={dateFilter}
                    onChange={(e) => setDateFilter(e.target.value)}
                    className="w-full px-4 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-primary focus:border-transparent"
                  >
                    <option value="all">All Time</option>
                    <option value="today">Today</option>
                    <option value="week">This Week</option>
                    <option value="month">This Month</option>
                    <option value="quarter">Last 3 Months</option>
                  </select>
                </div>
              </div>

              {/* Results Count */}
              <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-700">
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Showing {filteredHistory.length} of {detailedHistory.length} results
                  {searchQuery && ` for "${searchQuery}"`}
                  {dateFilter !== 'all' && ` in ${dateFilter === 'today' ? 'today' : dateFilter === 'week' ? 'this week' : dateFilter === 'month' ? 'this month' : 'last 3 months'}`}
                </p>
              </div>
            </div>
          </div>
        )}

        {historyError && (
          <p
            role="alert"
            className="mb-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/40 dark:bg-red-950/30 dark:text-red-300"
          >
            {historyError}
          </p>
        )}

        {detailedHistory.length === 0 && loadingSaved ? (
          <div role="status" className="py-16 text-center text-slate-500 dark:text-slate-400">
            Loading your saved runs...
          </div>
        ) : detailedHistory.length === 0 ? (
          <div className="text-center py-16">
            <HistoryIcon className="w-16 h-16 text-slate-300 dark:text-slate-600 mx-auto mb-4" />
            <h3 className="text-xl font-semibold text-slate-600 dark:text-slate-400 mb-2">
              No search history yet
            </h3>
            <p className="text-slate-600 dark:text-slate-400 mb-6">
              Start by running your first query from the home page
            </p>
            <button
              onClick={() => navigate('/')}
              className="inline-flex items-center gap-2 px-6 py-3 font-semibold text-white bg-primary rounded-lg hover:bg-primary-dark transition-colors"
            >
              Go to Home
            </button>
          </div>
        ) : filteredHistory.length === 0 ? (
          <div className="text-center py-16">
            <Search className="w-16 h-16 text-slate-300 dark:text-slate-600 mx-auto mb-4" />
            <h3 className="text-xl font-semibold text-slate-600 dark:text-slate-400 mb-2">
              No results found
            </h3>
            <p className="text-slate-600 dark:text-slate-400 mb-6">
              Try adjusting your search terms or filters
            </p>
            <button
              onClick={() => {
                setSearchQuery('');
                setDateFilter('all');
              }}
              className="inline-flex items-center gap-2 px-6 py-3 font-semibold text-primary dark:text-primary-light border border-primary rounded-lg hover:bg-primary hover:text-white transition-colors"
            >
              Clear Filters
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredHistory.map((item: any) => (
              <div
                key={item.id}
                className="bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-slate-200 dark:border-slate-700 overflow-hidden transition-all hover:shadow-md"
              >
                <div className="p-6">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-2">
                        <Calendar className="w-4 h-4 text-slate-400" />
                        <span className="text-sm text-slate-500 dark:text-slate-400">
                          {formatDate(item.timestamp)}
                        </span>
                      </div>
                      <h3 className="text-lg font-semibold text-slate-800 dark:text-slate-100 mb-2">
                        {item.prompt}
                      </h3>
                      {item.summary && (
                        <div className="mt-3">
                          <button
                            onClick={() => setExpandedId(expandedId === item.id ? null : item.id)}
                            className="text-sm text-primary dark:text-primary-light hover:text-primary-light font-medium"
                          >
                            {expandedId === item.id ? 'Hide Summary' : 'Show Summary'}
                          </button>
                          {expandedId === item.id && (
                            <div className="mt-3 p-4 bg-slate-50 dark:bg-slate-900 rounded-lg text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                              {item.summary}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        onClick={() => handleReplay(item.prompt)}
                        className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-white transition-colors hover:bg-primary-dark"
                        title="Open this query in the box to edit and run it"
                      >
                        <Pencil className="h-4 w-4" />
                        Replay
                      </button>
                      <button
                        onClick={(e) => handleDelete(item, e)}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-red-50 hover:text-red-600 dark:text-slate-400 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                        title="Delete this entry"
                        aria-label={`Delete the run "${item.prompt}"`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                  {item.agentCount && (
                    <div className="mt-4 flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
                      <span className="inline-flex items-center px-2 py-1 bg-slate-100 dark:bg-slate-700 rounded">
                        {item.agentCount} agent{item.agentCount === 1 ? '' : 's'} deployed
                      </span>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default History;
