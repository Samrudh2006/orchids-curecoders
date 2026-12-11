import React, { useState, useEffect } from 'react';
import { X, Users, Share2, MessageCircle, Send, User, Clock, CheckCircle } from './Icons';
import getApiUrl, { getAuthHeaders } from '../services/apiConfig';
import { useAppContext } from '../hooks/useAppContext';
import LockedFeatureGate from './LockedFeatureGate';

interface TeamMember {
  id: string;
  name: string;
  email: string;
  avatar: string;
  role: string;
  joinedAt: string;
}

interface SharedQuery {
  id: string;
  query: string;
  sharedBy: string;
  isOwner: boolean;
  permission: string;
  sharedWith: string[];
  timestamp: string;
  comments: number;
  canComment: boolean;
}

// Rows from the collaboration API are normalised before they reach state.
// One malformed row (a null, a bare string, a proxy error page) used to take
// the whole app down through the error boundary; a row we cannot use is
// dropped, and a missing field becomes an empty value rather than a crash.
const isRow = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

const toMember = (value: unknown): TeamMember | null => {
  if (!isRow(value)) return null;
  return {
    id: str(value.id),
    name: str(value.name),
    email: str(value.email),
    avatar: str(value.avatar),
    role: str(value.role),
    joinedAt: str(value.joinedAt),
  };
};

const toSharedQuery = (value: unknown): SharedQuery | null => {
  if (!isRow(value)) return null;
  return {
    id: str(value.id),
    query: str(value.query),
    sharedBy: str(value.sharedBy),
    isOwner: value.isOwner === true,
    permission: str(value.permission),
    sharedWith: Array.isArray(value.sharedWith) ? value.sharedWith.filter((e): e is string => typeof e === 'string') : [],
    timestamp: str(value.timestamp),
    comments: typeof value.comments === 'number' ? value.comments : 0,
    canComment: value.canComment === true,
  };
};

const toChatMessage = (value: unknown) => {
  if (!isRow(value)) return null;
  return {
    id: str(value.id),
    userEmail: str(value.userEmail),
    userName: str(value.userName),
    content: str(value.content),
    createdAt: str(value.createdAt),
  };
};

const rows = <T,>(data: unknown, map: (v: unknown) => T | null): T[] =>
  Array.isArray(data) ? data.map(map).filter((v): v is T => v !== null) : [];

interface CollaborationPanelProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function CollaborationPanel({ isOpen, onClose }: CollaborationPanelProps) {
  const { user } = useAppContext();
  const [activeTab, setActiveTab] = useState<'team' | 'shared' | 'chat'>('team');
  const [chatMessage, setChatMessage] = useState('');
  const [sharedQueries, setSharedQueries] = useState<SharedQuery[]>([]);
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [chatMessages, setChatMessages] = useState<any[]>([]);
  const [openShare, setOpenShare] = useState<SharedQuery | null>(null);
  const [comments, setComments] = useState<any[]>([]);
  const [commentText, setCommentText] = useState('');
  const [commentStatus, setCommentStatus] = useState<string | null>(null);
  const [sharedDetail, setSharedDetail] = useState<any>(null);

  useEffect(() => {
    if (!isOpen || !user) return;
    
    // Load members
    fetch(`${getApiUrl()}/api/collaboration/members`, {
      headers: getAuthHeaders()
    })
      .then(res => res.json())
      .then(data => setTeamMembers(rows(data, toMember)))
      .catch(err => console.error('Error fetching members:', err));

    // Load shared queries
    fetch(`${getApiUrl()}/api/collaboration/shared`, {
      headers: getAuthHeaders()
    })
      .then(res => res.json())
      .then(data => setSharedQueries(rows(data, toSharedQuery)))
      .catch(err => console.error('Error fetching shared queries:', err));

    // Load chat messages
    fetch(`${getApiUrl()}/api/collaboration/chat`, {
      headers: getAuthHeaders()
    })
      .then(res => res.json())
      .then(data => setChatMessages(rows(data, toChatMessage)))
      .catch(err => console.error('Error fetching chat:', err));
  }, [isOpen, user]);

  const openSharedResult = async (item: SharedQuery) => {
    setOpenShare(item);
    setComments([]);
    setCommentText('');
    setCommentStatus(null);
    setSharedDetail(null);
    try {
      const detailRes = await fetch(`${getApiUrl()}/api/collaboration/${item.id}`, {
        headers: getAuthHeaders(),
      });
      const detail = await detailRes.json().catch(() => ({}));
      if (detailRes.ok) setSharedDetail(detail);
      else setCommentStatus(detail.error || 'Could not open this result.');

      const res = await fetch(`${getApiUrl()}/api/collaboration/${item.id}/comments`, {
        headers: getAuthHeaders(),
      });
      const json = await res.json().catch(() => []);
      if (res.ok) setComments(rows(json, (c) => (isRow(c) ? c : null)));
      else if (json && json.error) setCommentStatus(json.error);
    } catch (err) {
      setCommentStatus('Could not load the comments.');
    }
  };

  const postComment = async () => {
    if (!openShare || !commentText.trim()) return;
    setCommentStatus(null);
    try {
      const res = await fetch(`${getApiUrl()}/api/collaboration/${openShare.id}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({ content: commentText.trim() }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `Comment failed (${res.status})`);
      setComments((prev) => [...prev, json]);
      setCommentText('');
    } catch (err) {
      setCommentStatus(err instanceof Error ? err.message : 'Could not add the comment.');
    }
  };

  const handleSendChat = () => {
    if (!chatMessage.trim()) return;
    
    fetch(`${getApiUrl()}/api/collaboration/chat`, {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        ...getAuthHeaders()
      },
      body: JSON.stringify({ content: chatMessage.trim() })
    })
      .then(res => res.json())
      .then(newMsg => {
        setChatMessages(prev => [...prev, newMsg]);
        setChatMessage('');
      })
      .catch(err => console.error('Error sending chat message:', err));
  };

  const teamMembersList = teamMembers;

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <div className="w-full max-w-2xl max-h-[80vh] bg-white dark:bg-slate-900 rounded-2xl shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-slate-200 dark:border-slate-700 bg-gradient-to-r from-indigo-50 to-blue-50 dark:from-indigo-900/20 dark:to-blue-900/20">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-indigo-500 rounded-xl">
              <Users className="w-6 h-6 text-white" />
            </div>
            <div>
              <h2 className="text-2xl font-bold text-slate-800 dark:text-white">Team Collaboration</h2>
              <p className="text-sm text-slate-500 dark:text-slate-400">Share research and collaborate in real-time</p>
            </div>
          </div>
          <button onClick={onClose} aria-label="Close" className="p-2 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors">
            <X className="w-6 h-6 text-slate-500" />
          </button>
        </div>

        {/* Body — gated or authenticated content */}
        {!user ? (
          <div className="flex-1 overflow-auto p-8 flex items-center justify-center">
            <LockedFeatureGate featureName="Team Collaboration Panel" />
          </div>
        ) : (
          <div className="flex flex-col flex-1 overflow-hidden">
            {/* Tabs */}
            <div className="flex border-b border-slate-200 dark:border-slate-700 flex-shrink-0">
              {[
                { id: 'team', label: 'Team', icon: Users },
                { id: 'shared', label: 'Shared Queries', icon: Share2 },
                { id: 'chat', label: 'Chat', icon: MessageCircle }
              ].map(tab => (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id as typeof activeTab)}
                  className={`flex-1 flex items-center justify-center gap-2 py-3 px-4 text-sm font-medium transition-colors ${
                    activeTab === tab.id
                      ? 'text-indigo-600 dark:text-indigo-400 border-b-2 border-indigo-600 dark:border-indigo-400 bg-indigo-50/50 dark:bg-indigo-900/20'
                      : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
                  }`}
                >
                  <tab.icon className="w-4 h-4" />
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Tab Content */}
            <div className="flex-1 overflow-auto p-6">
              {activeTab === 'team' && (
                <div className="space-y-6">
                  <div className="rounded-lg bg-indigo-50 dark:bg-indigo-900/20 border border-indigo-100 dark:border-indigo-900/40 p-4">
                    <h3 className="font-semibold text-slate-700 dark:text-slate-200 mb-1">Sharing a result</h3>
                    <p className="text-sm text-slate-600 dark:text-slate-300">
                      Open a finished result and press Share to Team. Enter your teammate's email and pick Viewer,
                      Commenter or Editor. They need a free CureCoders account with that email to see it.
                    </p>
                  </div>

                  <div>
                    <h3 className="font-semibold text-slate-700 dark:text-slate-200 mb-3">Registered users ({teamMembersList.length})</h3>
                    <div className="space-y-2">
                      {teamMembersList.map(member => (
                        <div key={member.id} className="flex items-center justify-between p-3 bg-slate-50 dark:bg-slate-800 rounded-lg">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 bg-indigo-500 rounded-full flex items-center justify-center text-white font-medium">
                              {member.avatar}
                            </div>
                            <div>
                              <p className="font-medium text-slate-800 dark:text-white">{member.name}</p>
                              <p className="text-xs text-slate-500">{member.email}</p>
                            </div>
                          </div>
                          <span className="text-xs px-2 py-1 rounded-full bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                            {member.role}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'shared' && (
                openShare ? (
                  <div className="space-y-4">
                    <button
                      onClick={() => setOpenShare(null)}
                      className="text-sm text-indigo-600 dark:text-indigo-400 hover:underline"
                    >
                      Back to shared results
                    </button>
                    <div className="p-4 bg-slate-50 dark:bg-slate-800 rounded-lg">
                      <p className="font-medium text-slate-800 dark:text-white">{openShare.query}</p>
                      <div className="flex flex-wrap items-center gap-3 mt-2 text-xs text-slate-500">
                        <span>{openShare.isOwner ? 'Shared by you' : `Shared by ${openShare.sharedBy}`}</span>
                        <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300">
                          {openShare.isOwner ? 'Owner' : openShare.permission}
                        </span>
                        <span>{openShare.timestamp}</span>
                      </div>
                    </div>
                    <div className="p-4 bg-slate-50 dark:bg-slate-800 rounded-lg">
                      <h4 className="font-semibold text-sm text-slate-700 dark:text-slate-200 mb-2">Result</h4>
                      {sharedDetail && sharedDetail.result ? (
                        <pre className="text-xs whitespace-pre-wrap break-words text-slate-700 dark:text-slate-200 max-h-64 overflow-auto">
                          {(() => {
                            try {
                              const parsed = JSON.parse(sharedDetail.result);
                              return parsed.synthesis || JSON.stringify(parsed, null, 2);
                            } catch {
                              return String(sharedDetail.result);
                            }
                          })()}
                        </pre>
                      ) : (
                        <p className="text-xs text-slate-400">Loading the result...</p>
                      )}
                    </div>
                    <div className="p-4 bg-slate-50 dark:bg-slate-800 rounded-lg">
                      <h4 className="font-semibold text-sm text-slate-700 dark:text-slate-200 mb-2">
                        Comments ({comments.length})
                      </h4>
                      {comments.length === 0 ? (
                        <p className="text-xs text-slate-400">No comments yet.</p>
                      ) : (
                        <ul className="space-y-2 mb-3">
                          {comments.map((c) => (
                            <li key={c.id} className="text-xs">
                              <span className="font-semibold text-slate-700 dark:text-slate-200">{c.userEmail}</span>
                              <span className="text-slate-400"> {new Date(c.createdAt).toLocaleString()}</span>
                              <p className="text-slate-600 dark:text-slate-300 whitespace-pre-wrap">{c.content}</p>
                            </li>
                          ))}
                        </ul>
                      )}
                      {openShare.canComment ? (
                        <div className="flex gap-2">
                          <input
                            value={commentText}
                            onChange={(e) => setCommentText(e.target.value)}
                            placeholder="Add a comment"
                            className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-white"
                          />
                          <button
                            onClick={postComment}
                            disabled={!commentText.trim()}
                            className="px-3 py-2 text-sm font-semibold text-white bg-indigo-500 rounded-lg hover:bg-indigo-600 disabled:opacity-50 transition-colors"
                          >
                            Comment
                          </button>
                        </div>
                      ) : (
                        <p className="text-xs text-slate-500">
                          You have view-only access to this result, so you cannot comment.
                        </p>
                      )}
                      {commentStatus && <p className="mt-2 text-xs text-red-500">{commentStatus}</p>}
                    </div>
                  </div>
                ) : (
                <div className="space-y-4">
                  {sharedQueries.length === 0 ? (
                    <div className="text-center py-12">
                      <Share2 className="w-12 h-12 mx-auto text-slate-300 dark:text-slate-600 mb-3" />
                      <p className="text-slate-500 dark:text-slate-400">Nothing shared yet</p>
                      <p className="text-sm text-slate-400 dark:text-slate-500 mt-1">Run a query, then press Share to Team on the result</p>
                    </div>
                  ) : (
                    sharedQueries.map(query => (
                      <button
                        key={query.id}
                        onClick={() => openSharedResult(query)}
                        className="w-full text-left p-4 bg-slate-50 dark:bg-slate-800 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
                      >
                        <p className="font-medium text-slate-800 dark:text-white">{query.query}</p>
                        <div className="flex flex-wrap items-center gap-4 mt-2 text-xs text-slate-500">
                          <span className="flex items-center gap-1">
                            <User className="w-3 h-3" />
                            {query.isOwner ? 'Shared by you' : `Shared by ${query.sharedBy}`}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300">
                            {query.isOwner ? 'Owner' : query.permission}
                          </span>
                          <span className="flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {query.timestamp}
                          </span>
                          <span className="flex items-center gap-1">
                            <MessageCircle className="w-3 h-3" />
                            {query.comments} comments
                          </span>
                        </div>
                      </button>
                    ))
                  )}
                </div>
                )
              )}

              {activeTab === 'chat' && (
                <div className="flex flex-col h-full">
                  <div className="flex-1 space-y-4 mb-4 min-h-[300px] max-h-[350px] overflow-y-auto pr-1">
                    {chatMessages.length === 0 ? (
                      <p className="text-center text-slate-400 py-8 text-sm">No messages yet. Send a message to start collaboration!</p>
                    ) : (
                      chatMessages.map(msg => (
                        <div key={msg.id} className={`flex gap-3 ${msg.userEmail === user?.email ? 'justify-end' : ''}`}>
                          <div className={`w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-bold flex-shrink-0 ${
                            msg.userEmail === user?.email ? 'bg-primary order-last' : 'bg-indigo-500'
                          }`}>
                            {msg.userName ? msg.userName.slice(0, 2).toUpperCase() : 'AN'}
                          </div>
                          <div className={`rounded-lg px-4 py-2 max-w-[80%] ${
                            msg.userEmail === user?.email ? 'bg-indigo-500 text-white' : 'bg-slate-100 dark:bg-slate-800'
                          }`}>
                            <p className={`text-[10px] font-bold mb-0.5 ${
                              msg.userEmail === user?.email ? 'text-indigo-200' : 'text-slate-500'
                            }`}>{msg.userName}</p>
                            <p className="text-sm">{msg.content}</p>
                            <p className={`text-[9px] mt-1 ${
                              msg.userEmail === user?.email ? 'text-indigo-300' : 'text-slate-400'
                            }`}>
                              {new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </p>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                  <div className="flex gap-2 pt-4 border-t border-slate-200 dark:border-slate-700">
                    <input
                      type="text"
                      value={chatMessage}
                      onChange={(e) => setChatMessage(e.target.value)}
                      placeholder="Type a message..."
                      className="flex-1 px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-800 dark:text-white focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                      onKeyPress={(e) => e.key === 'Enter' && handleSendChat()}
                    />
                    <button
                      onClick={handleSendChat}
                      className="p-2 bg-indigo-500 hover:bg-indigo-600 text-white rounded-lg transition-colors"
                    >
                      <Send className="w-5 h-5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
