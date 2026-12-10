import React, { useState, useRef, useEffect, lazy, Suspense } from 'react';
import { Clipboard, ClipboardCheck, Download, FileSpreadsheet, FilePresentation, ChevronDown, Bookmark, Share2 } from './Icons';
import { Spinner } from './Spinner';
import { Link } from 'react-router-dom';
import { useAppContext } from '../hooks/useAppContext';
import getApiUrl, { getAuthHeaders } from '../services/apiConfig';

interface SummaryDisplayProps {
    summary: string;
    onDownloadPdf: () => void;
    onExportExcel: () => void;
    onExportPpt: () => void;
    isReportReady: boolean;
    isDownloadingPdf: boolean;
    isExportingExcel: boolean;
    isExportingPpt: boolean;
}

// The report body is the only place markdown is rendered, and it only exists
// after a query finishes. Markdown plus its parser is about a third of the
// bundle, so it is fetched when the first report appears, not on page load.
const LazyMarkdown = lazy(async () => {
    const [{ default: ReactMarkdown }, { default: remarkGfm }] = await Promise.all([
        import('react-markdown'),
        import('remark-gfm'),
    ]);
    const Markdown: React.FC<{ content: string }> = ({ content }) => (
        <ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown>
    );
    return { default: Markdown };
});

const MarkdownRenderer: React.FC<{ content: string }> = ({ content }) => {
    return (
        <Suspense fallback={<div className="whitespace-pre-wrap">{content}</div>}>
            <LazyMarkdown content={content} />
        </Suspense>
    );
};

const SummaryDisplay: React.FC<SummaryDisplayProps> = ({ summary, onDownloadPdf, onExportExcel, onExportPpt, isReportReady, isDownloadingPdf, isExportingExcel, isExportingPpt }) => {
    const [copied, setCopied] = useState(false);
    const [isDropdownOpen, setIsDropdownOpen] = useState(false);
    const dropdownRef = useRef<HTMLDivElement>(null);
    const { queryId, user, currentRunPrompt, summary: contextSummary, agents } = useAppContext();

    const [isBookmarked, setIsBookmarked] = useState(false);
    const [bookmarkId, setBookmarkId] = useState<string | null>(null);
    const [isUnbookmarking, setIsUnbookmarking] = useState(false);
    const [isSharing, setIsSharing] = useState(false);
    const [isShared, setIsShared] = useState(false);
    const [showShareDialog, setShowShareDialog] = useState(false);
    const [shareEmail, setShareEmail] = useState('');
    const [sharePermission, setSharePermission] = useState<'Viewer' | 'Commenter' | 'Editor'>('Viewer');
    const [shareError, setShareError] = useState<string | null>(null);
    const [shareResult, setShareResult] = useState<string | null>(null);

    const isLoading = isDownloadingPdf || isExportingExcel || isExportingPpt;

    const handleCopy = () => {
        navigator.clipboard.writeText(summary);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    const handleBookmark = async () => {
        if (!queryId) return;
        try {
            const agentResults = agents.map(a => ({ name: a.name, result: a.data || a.error }));
            
            const response = await fetch(`${getApiUrl()}/api/bookmarks`, {
                method: 'POST',
                headers: { 
                    'Content-Type': 'application/json',
                    ...getAuthHeaders()
                },
                body: JSON.stringify({ 
                    userId: user?.id || 'temp-id', 
                    title: currentRunPrompt.substring(0, 50) + '...',
                    query: currentRunPrompt,
                    summary: contextSummary,
                    agentResults,
                    tags: [] 
                })
            });
            if (response.ok) {
                setIsBookmarked(true);
            }
        } catch (err) {
            console.error("Error bookmarking:", err);
        }
    };

    // Removing a bookmark: the saved row's own id is the only thing that deletes it,
    // so the button is wired to the real DELETE route instead of sitting dead.
    const handleUnbookmark = async () => {
        if (!bookmarkId) return;
        setIsUnbookmarking(true);
        try {
            const response = await fetch(`${getApiUrl()}/api/bookmarks/${bookmarkId}`, {
                method: 'DELETE',
                headers: getAuthHeaders(),
            });
            if (response.ok) {
                setIsBookmarked(false);
                setBookmarkId(null);
            }
        } catch (err) {
            console.error('Error removing bookmark:', err);
        } finally {
            setIsUnbookmarking(false);
        }
    };

    const handleShare = async () => {
        if (!currentRunPrompt) return;
        setShareError(null);
        setShareResult(null);
        setIsSharing(true);
        try {
            const agentResults = agents.map(a => ({ name: a.name, result: a.data || a.error }));

            const response = await fetch(`${getApiUrl()}/api/collaboration/share`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...getAuthHeaders()
                },
                body: JSON.stringify({
                    sharedWith: shareEmail,
                    permission: sharePermission,
                    query: currentRunPrompt,
                    result: { synthesis: contextSummary, agentResults }
                })
            });
            const data = await response.json().catch(() => ({}));
            if (!response.ok) {
                throw new Error(data.error || `Sharing failed (${response.status})`);
            }
            setIsShared(true);
            setShareResult(
                data.sharedWith && data.sharedWith.length
                    ? `Shared with ${data.sharedWith.join(', ')} as ${data.permission}.`
                    : 'Shared with your team.'
            );
            setShareEmail('');
        } catch (err) {
            setShareError(err instanceof Error ? err.message : 'Sharing failed');
        } finally {
            setIsSharing(false);
        }
    };
    
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
                setIsDropdownOpen(false);
            }
        };
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, []);

    useEffect(() => {
        if (queryId && user) {
            fetch(`${getApiUrl()}/api/bookmarks`, {
                headers: getAuthHeaders()
            })
                .then(res => res.json())
                .then(bookmarks => {
                    if (Array.isArray(bookmarks)) {
                        const match = bookmarks.find(b => b.queryId === queryId);
                        setIsBookmarked(Boolean(match));
                        setBookmarkId(match ? match.id : null);
                    }
                })
                .catch(err => console.error("Error checking bookmark status:", err));

            fetch(`${getApiUrl()}/api/collaboration/shared`, {
                headers: getAuthHeaders()
            })
                .then(res => res.json())
                .then(shared => {
                    if (Array.isArray(shared)) {
                        setIsShared(shared.some(s => s.query === currentRunPrompt));
                    }
                })
                .catch(err => console.error("Error checking shared status:", err));
        } else {
            setIsBookmarked(false);
            setIsShared(false);
        }
    }, [queryId, user]);


    const shareDialog = showShareDialog ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl shadow-2xl p-6">
                <h3 className="text-lg font-bold text-slate-800 dark:text-white mb-1">Share this result</h3>
                <p className="text-sm text-slate-500 dark:text-slate-400 mb-4">
                    Enter the email your teammate registered with. They see this result in Team, Shared Queries.
                </p>
                <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1" htmlFor="share-email">
                    Teammate email
                </label>
                <input
                    id="share-email"
                    type="email"
                    value={shareEmail}
                    onChange={(e) => setShareEmail(e.target.value)}
                    placeholder="teammate@example.com"
                    className="w-full px-3 py-2 mb-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-white focus:ring-2 focus:ring-primary focus:border-transparent"
                />
                <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1" htmlFor="share-permission">
                    What they can do
                </label>
                <select
                    id="share-permission"
                    value={sharePermission}
                    onChange={(e) => setSharePermission(e.target.value as 'Viewer' | 'Commenter' | 'Editor')}
                    className="w-full px-3 py-2 mb-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-white"
                >
                    <option value="Viewer">Viewer - can read it</option>
                    <option value="Commenter">Commenter - can read and comment</option>
                    <option value="Editor">Editor - can read, comment and change it</option>
                </select>
                {shareError && <p className="text-sm text-red-500 mb-3">{shareError}</p>}
                {shareResult && <p className="text-sm text-emerald-600 dark:text-emerald-400 mb-3">{shareResult}</p>}
                <div className="flex justify-end gap-2">
                    <button
                        onClick={() => setShowShareDialog(false)}
                        className="px-4 py-2 text-sm font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                    >
                        Close
                    </button>
                    <button
                        onClick={handleShare}
                        disabled={isSharing || !shareEmail.trim()}
                        className="px-4 py-2 text-sm font-semibold text-white bg-primary-dark rounded-lg hover:bg-primary disabled:opacity-50 transition-colors"
                    >
                        {isSharing ? 'Sharing...' : 'Share'}
                    </button>
                </div>
            </div>
        </div>
    ) : null;

    return (
        <div className="bg-white/50 dark:bg-slate-800/50 backdrop-blur-md border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg">
            {shareDialog}
            <div className="p-4 flex justify-between items-center border-b border-slate-200 dark:border-slate-700">
                <h3 className="font-display text-xl font-bold">Synthesis & AI Recommendations</h3>
                <div className="flex items-center gap-2">
                    {user ? (
                        <>
                            {queryId && (
                                <>
                                    {isBookmarked ? (
                                        <div className="flex items-center space-x-2">
                                            <span className="text-yellow-500 font-medium flex items-center gap-1">⭐ Saved</span>
                                            <Link to="/queries" className="text-xs text-blue-500 hover:underline">Open</Link>
                                            <button
                                                onClick={handleUnbookmark}
                                                disabled={isUnbookmarking || !bookmarkId}
                                                className="text-xs text-slate-400 hover:text-slate-600 disabled:opacity-50"
                                            >
                                                {isUnbookmarking ? 'Undoing...' : 'Undo'}
                                            </button>
                                        </div>
                                    ) : (
                                        <button 
                                            onClick={handleBookmark}
                                            className="flex items-center space-x-1.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 transition-colors"
                                        >
                                            <Bookmark className="w-4 h-4" />
                                            <span className="text-sm font-medium">Bookmark</span>
                                        </button>
                                    )}
                                    {isShared ? (
                                        <button
                                            onClick={() => { setShareResult(null); setShareError(null); setShowShareDialog(true); }}
                                            className="flex items-center space-x-1.5 text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/20 px-2 py-1 rounded"
                                        >
                                            <span className="text-sm font-medium">Shared - change who sees it</span>
                                        </button>
                                    ) : (
                                        <button 
                                            onClick={() => { setShareError(null); setShareResult(null); setShowShareDialog(true); }}
                                            disabled={isSharing}
                                            className="flex items-center space-x-1.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 transition-colors disabled:opacity-50"
                                        >
                                            {isSharing ? <Spinner className="w-4 h-4" /> : <Share2 className="w-4 h-4" />}
                                            <span className="text-sm font-medium">Share to Team</span>
                                        </button>
                                    )}
                                </>
                            )}
                            <button
                                onClick={handleCopy}
                                className="flex items-center gap-2 px-3 py-1.5 text-sm font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-700 rounded-md hover:bg-slate-200 dark:hover:bg-slate-600 transition-colors"
                            >
                                {copied ? <ClipboardCheck className="w-4 h-4 text-secondary" /> : <Clipboard className="w-4 h-4" />}
                                {copied ? 'Copied!' : 'Copy'}
                            </button>
                            
                            <div ref={dropdownRef} className="relative">
                                 <button
                                    onClick={() => setIsDropdownOpen(!isDropdownOpen)}
                                    disabled={!isReportReady || isLoading}
                                    className="flex items-center gap-2 pl-3 pr-2 py-1.5 text-sm font-semibold text-white bg-primary rounded-md hover:bg-primary-dark transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                    aria-label="Export Options"
                                 >
                                   {isDownloadingPdf ? <><Spinner className="w-4 h-4" /> PDF...</> :
                                    isExportingExcel ? <><Spinner className="w-4 h-4" /> Excel...</> :
                                    isExportingPpt ? <><Spinner className="w-4 h-4" /> PPT...</> :
                                    <> <Download className="w-4 h-4" /> Export</>
                                   }
                                   <ChevronDown className={`w-4 h-4 transition-transform ${isDropdownOpen ? 'rotate-180' : ''}`} />
                                 </button>
                                 {isDropdownOpen && (
                                     <div className="absolute right-0 mt-2 w-48 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md shadow-lg z-10">
                                         <button onClick={() => { onDownloadPdf(); setIsDropdownOpen(false); }} className="w-full text-left flex items-center gap-3 px-4 py-2 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700">
                                             <Download className="w-4 h-4" /> Download PDF
                                         </button>
                                         <button onClick={() => { onExportExcel(); setIsDropdownOpen(false); }} className="w-full text-left flex items-center gap-3 px-4 py-2 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700">
                                             <FileSpreadsheet className="w-4 h-4" /> Export to Excel
                                         </button>
                                         <button onClick={() => { onExportPpt(); setIsDropdownOpen(false); }} className="w-full text-left flex items-center gap-3 px-4 py-2 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700">
                                             <FilePresentation className="w-4 h-4" /> Export to PPT
                                         </button>
                                     </div>
                                 )}
                            </div>
                        </>
                    ) : (
                        <div className="flex items-center gap-2 px-3 py-1.5 text-sm font-semibold text-slate-500 bg-slate-100 dark:bg-slate-700 rounded-md">
                            Log in to Bookmark & Export
                        </div>
                    )}
                </div>
            </div>
            <div className="p-6 prose prose-slate dark:prose-invert max-w-none">
                <MarkdownRenderer content={summary} />
            </div>
        </div>
    );
};

export default SummaryDisplay;