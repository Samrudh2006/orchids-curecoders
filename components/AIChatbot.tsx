import React, { useState, useRef, useEffect } from "react";
import {
  MessageCircle,
  Send,
  X,
  Minimize2,
  Maximize2,
  Bot,
  User,
  Sparkles,
  Settings,
  Mic,
  MicOff,
  Trash2,
} from "./Icons";
import { useVoiceAssistant } from "../context/VoiceAssistantContext";
import {
  VOICE_STATES,
  chatStream,
  textToSpeech,
} from "../services/voiceService";
import RichChatRenderer from "./RichChatRenderer";
import getApiUrl from "../services/apiConfig";

interface Message {
  id: string;
  content: string;
  sender: "user" | "bot";
  timestamp: Date;
  isTyping?: boolean;
}

const STORAGE_KEY = "curecoders_chat_history";

const getInitialMessage = (): Message => ({
  id: "1",
  content:
    "Hello! I'm your AI assistant for CureCoders pharmaceutical platform. I can help you with questions about drug discovery, market analysis, document uploads, and navigating our features. What would you like to know?",
  sender: "bot",
  timestamp: new Date(),
});

const AIChatbot: React.FC = () => {
  const {
    speak,
    isEnabled,
    toggleVoice,
    isSpeaking,
    playSarvamAudio,
    isListening,
    startListening,
    stopListening,
    voiceState,
  } = useVoiceAssistant();
  const [isOpen, setIsOpen] = useState(false);
  // The little status dot used to pulse green no matter what. It now reports
  // the assistant's real state, read from the same endpoint the app uses to
  // decide which AI provider answers: green and pulsing only when a provider
  // key is configured, grey while checking, amber when nothing is configured.
  const [aiStatus, setAiStatus] = useState<'checking' | 'available' | 'unavailable'>('checking');
  const [aiProvider, setAiProvider] = useState('');
  useEffect(() => {
    let cancelled = false;
    fetch(`${getApiUrl()}/api/ai/providers`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        const configured = Array.isArray(data && data.configured)
          ? data.configured.filter((name: unknown): name is string => typeof name === 'string')
          : [];
        setAiProvider(configured[0] || '');
        setAiStatus(configured.length > 0 ? 'available' : 'unavailable');
      })
      .catch(() => { if (!cancelled) setAiStatus('unavailable'); });
    return () => { cancelled = true; };
  }, []);
  const aiStatusLabel =
    aiStatus === 'available'
      ? `AI service available${aiProvider ? `: ${aiProvider}` : ''}`
      : aiStatus === 'checking'
        ? 'Checking the AI service'
        : 'AI service not configured';
  const aiDotClass =
    aiStatus === 'available' ? 'bg-green-400 animate-pulse' : aiStatus === 'checking' ? 'bg-slate-300' : 'bg-amber-400';
  const [isExpanded, setIsExpanded] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [messages, setMessages] = useState<Message[]>([getInitialMessage()]);
  const [inputValue, setInputValue] = useState("");
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        const restored = parsed.map((m: any) => ({
          ...m,
          timestamp: new Date(m.timestamp),
        }));
        if (restored.length > 0) {
          setMessages(restored);
        }
      } catch (e) {
        console.error("Failed to restore chat history:", e);
      }
    }
  }, []);

  useEffect(() => {
    if (messages.length > 1) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(messages));
    }
  }, [messages]);

  const clearHistory = () => {
    setMessages([getInitialMessage()]);
    localStorage.removeItem(STORAGE_KEY);
  };

  const scrollToBottom = (smooth = true) => {
    const el = messagesRef.current;
    if (!el) return;
    if (smooth && typeof el.scrollTo === "function") {
      el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    } else {
      el.scrollTop = el.scrollHeight;
    }
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  useEffect(() => {
    if (!isOpen) return;
    const id = requestAnimationFrame(() => scrollToBottom(false));
    return () => cancelAnimationFrame(id);
  }, [isOpen]);

  useEffect(() => {
    if (isOpen && inputRef.current) {
      inputRef.current.focus();
    }
  }, [isOpen]);

  const handleSendMessage = async () => {
    if (!inputValue.trim() || isLoading) return;

    const userMessage: Message = {
      id: Date.now().toString(),
      content: inputValue,
      sender: "user",
      timestamp: new Date(),
    };

    setMessages((prev) => [...prev, userMessage]);
    const currentInput = inputValue;
    setInputValue("");
    setIsLoading(true);
    let botId: string | null = null;

    try {
      // Stream the AI response token-by-token so the bot text appears
      // immediately, then synthesize speech asynchronously (TTS no longer
      // blocks the chat UI).
      let fullText = "";
      botId = (Date.now() + 1).toString();
      const botMessage: Message = {
        id: botId,
        content: "",
        sender: "bot",
        timestamp: new Date(),
        isTyping: true,
      };
      setMessages((prev) => [...prev, botMessage]);

      try {
        await chatStream(currentInput, "en-IN", (delta) => {
          fullText += delta;
          setMessages((prev) =>
            prev.map((m) => (m.id === botId ? { ...m, content: fullText } : m)),
          );
        });
      } catch (streamErr) {
        console.warn("Streaming chat failed, falling back:", streamErr);
        const res = await fetch(`${getApiUrl()}/api/voice-chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: currentInput, language: "en-IN" }),
        });
        if (res.ok) {
          const data = await res.json();
          fullText = data.text || "Sorry, I had trouble processing that.";
          setMessages((prev) =>
            prev.map((m) => (m.id === botId ? { ...m, content: fullText } : m)),
          );
        } else {
          throw new Error("Backend failed");
        }
      }

      // An empty reply (proxy error page, blank model output) is a failure, not a message.
      if (!fullText.trim()) {
        throw new Error("Empty reply from the chat service");
      }

      // Finalize the message and kick off TTS asynchronously.
      setMessages((prev) =>
        prev.map((m) => (m.id === botId ? { ...m, isTyping: false } : m)),
      );
      if (isEnabled && fullText) {
        textToSpeech(fullText, "en-IN")
          .then((audio) => {
            if (audio) playSarvamAudio(audio);
            else speak(fullText);
          })
          .catch(() => speak(fullText));
      }
    } catch (error) {
      console.error("Chat error:", error);
      // Drop the empty placeholder bubble so no typing indicator is left behind.
      setMessages((prev) => prev.filter((m) => !(botId && m.id === botId && !m.content)));
      const errorMessage: Message = {
        id: (Date.now() + 1).toString(),
        content: "Sorry, I had trouble connecting to the server.",
        sender: "bot",
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, errorMessage]);
      if (isEnabled) {
        speak("Sorry, I had trouble connecting to the server.");
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  // Sarvam AI Speech-to-Text flow via the VoiceAssistant context.
  // startListening/stopListening handle MediaRecorder capture + upload to
  // /api/voice/stt and automatically run the AI chat + TTS pipeline.
  const startLocalListening = () => {
    if (!isEnabled || typeof window === "undefined") return;
    startListening();
  };

  const stopLocalListening = () => {
    stopListening();
  };

  const quickQuestions = [
    "How do I use the platform?",
    "What are the AI agents?",
    "How to export reports?",
    "Tell me about voice assistant",
    "Document upload help",
  ];

  return (
    <>
      {/* Inline Button - Always visible in position */}
      <button
        onClick={() => setIsOpen(true)}
        className="flex items-center justify-center gap-3 w-full py-4 px-6 bg-gradient-to-r from-emerald-700 via-teal-700 to-primary hover:from-emerald-800 hover:via-teal-800 hover:to-primary-dark text-white font-bold rounded-2xl shadow-lg hover:shadow-xl transition-all duration-300 transform hover:scale-[1.02] group"
      >
        <div className="relative flex-shrink-0">
          <div className="w-8 h-8 rounded-full overflow-hidden border border-white/50 bg-white">
            <img
              src={`${import.meta.env.BASE_URL}assistant-avatar.webp`}
              alt="AI Assistant"
              className="w-full h-full object-cover"
            />
          </div>
          <div className={`absolute -top-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-white ${aiDotClass}`} aria-hidden="true"></div>
          <span className="sr-only">{aiStatusLabel}</span>
        </div>
        <span className="text-lg">AI Chat Assistant</span>
        <MessageCircle className="w-5 h-5 opacity-80 group-hover:opacity-100 transition-opacity" />
      </button>

      {/* Modal Overlay */}
      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
          onClick={() => setIsOpen(false)}
        >
          <div
            className={`${isExpanded ? "w-full h-full max-w-none" : "w-full max-w-lg h-[600px] max-h-[calc(100dvh-1.5rem)]"} bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 flex flex-col transition-all duration-300 overflow-hidden`}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between p-4 border-b border-slate-200 dark:border-slate-700 bg-gradient-to-r from-emerald-50 via-teal-50 to-cyan-50 dark:from-emerald-900/30 dark:via-teal-900/30 dark:to-cyan-900/30">
              <div className="flex items-center space-x-3">
                <div className="relative">
                  <div className="flex items-center justify-center w-12 h-12 rounded-xl overflow-hidden border border-teal-500 bg-white shadow-lg">
                    <img
                      src={`${import.meta.env.BASE_URL}assistant-avatar.webp`}
                      alt="AI Assistant"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className={`absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full border-2 border-white dark:border-slate-900 ${aiDotClass}`} aria-hidden="true"></div>
                  <span className="sr-only">{aiStatusLabel}</span>
                </div>
                <div>
                  <h3 className="font-bold text-slate-800 dark:text-slate-200 text-lg">
                    AI Chat Assistant
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    CureCoders Help & Support
                  </p>
                </div>
              </div>
              <div className="flex items-center space-x-1">
                {messages.length > 1 && (
                  <button
                    onClick={clearHistory}
                    className="p-2.5 hover:bg-orange-100 dark:hover:bg-orange-900/30 rounded-lg transition-colors"
                    title="Clear chat history"
                  >
                    <Trash2 className="w-5 h-5 text-slate-600 dark:text-slate-400 hover:text-orange-500" />
                  </button>
                )}
                <button
                  onClick={() => setIsExpanded(!isExpanded)}
                  className="p-2.5 hover:bg-slate-200/70 dark:hover:bg-slate-700/70 rounded-lg transition-colors"
                  title={isExpanded ? "Minimize" : "Expand"}
                >
                  {isExpanded ? (
                    <Minimize2 className="w-5 h-5 text-slate-600 dark:text-slate-400" />
                  ) : (
                    <Maximize2 className="w-5 h-5 text-slate-600 dark:text-slate-400" />
                  )}
                </button>
                <button
                  onClick={() => setIsOpen(false)}
                  className="p-2.5 hover:bg-red-100 dark:hover:bg-red-900/30 rounded-lg transition-colors group"
                  title="Close"
                >
                  <X className="w-5 h-5 text-slate-600 dark:text-slate-400 group-hover:text-red-500" />
                </button>
              </div>
            </div>

            {/* Messages */}
            <div
              ref={messagesRef}
              className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 space-y-4 bg-slate-50/50 dark:bg-slate-900/50"
            >
              {messages.map((message) => (
                <div
                  key={message.id}
                  className={`flex ${message.sender === "user" ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[85%] ${message.sender === "user" ? "bg-gradient-to-r from-emerald-500 via-teal-500 to-primary text-white" : "bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 shadow-md border border-slate-100 dark:border-slate-700"} rounded-2xl px-4 py-3`}
                  >
                    <div className="flex items-start space-x-3">
                      {message.sender === "bot" && (
                        <div className="w-8 h-8 rounded-full overflow-hidden border border-teal-100 dark:border-teal-900 bg-white flex-shrink-0 mt-0.5 shadow-sm">
                          <img
                            src={`${import.meta.env.BASE_URL}assistant-avatar.webp`}
                            alt="AI Assistant"
                            className="w-full h-full object-cover"
                          />
                        </div>
                      )}
                      {message.sender === "user" && (
                        <User className="w-5 h-5 mt-1 flex-shrink-0" />
                      )}
                      <div className="flex-1">
                        {message.sender === "bot" ? (
                          <RichChatRenderer content={message.content} />
                        ) : (
                          <div className="whitespace-pre-wrap text-sm leading-relaxed">
                            {message.content}
                          </div>
                        )}
                        <div
                          className={`text-xs mt-2.5 ${message.sender === "user" ? "text-white/70" : "text-slate-400 dark:text-slate-500"}`}
                        >
                          {message.timestamp.toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              ))}

              {isLoading && (
                <div className="flex justify-start">
                  <div className="bg-white dark:bg-slate-800 rounded-2xl px-4 py-3 shadow-md border border-slate-100 dark:border-slate-700">
                    <div className="flex items-center space-x-3">
                      <div className="w-8 h-8 rounded-full overflow-hidden border border-teal-100 dark:border-teal-900 bg-white flex-shrink-0 shadow-sm">
                        <img
                          src={`${import.meta.env.BASE_URL}assistant-avatar.webp`}
                          alt="AI Assistant"
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="flex space-x-1.5">
                        <div className="w-2.5 h-2.5 bg-teal-500 rounded-full animate-bounce"></div>
                        <div
                          className="w-2.5 h-2.5 bg-teal-500 rounded-full animate-bounce"
                          style={{ animationDelay: "0.15s" }}
                        ></div>
                        <div
                          className="w-2.5 h-2.5 bg-teal-500 rounded-full animate-bounce"
                          style={{ animationDelay: "0.3s" }}
                        ></div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Quick Questions */}
            {messages.length === 1 && !isLoading && (
              <div className="px-4 py-3 bg-white dark:bg-slate-900 border-t border-slate-100 dark:border-slate-800">
                <p className="text-xs text-slate-500 dark:text-slate-400 mb-2 font-semibold uppercase tracking-wide">
                  Quick questions:
                </p>
                <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
                  {quickQuestions.map((question, index) => (
                    <button
                      key={index}
                      onClick={() => setInputValue(question)}
                      className="flex-shrink-0 whitespace-nowrap text-xs px-3 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-teal-100 dark:hover:bg-teal-900/30 hover:text-teal-700 dark:hover:text-teal-400 rounded-full transition-all duration-200 border border-transparent hover:border-teal-300 dark:hover:border-teal-800 font-medium"
                    >
                      {question}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Input Area */}
            <div className="p-4 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-700">
              <div className="flex items-center gap-3">
                {/* Voice toggle button */}
                <button
                  onClick={toggleVoice}
                  className={`flex-shrink-0 p-3 rounded-xl transition-all duration-200 ${
                    isEnabled
                      ? isSpeaking
                        ? "bg-orange-100 dark:bg-orange-900/30 text-orange-500"
                        : "bg-teal-100 dark:bg-teal-900/30 text-teal-500"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
                  }`}
                  title={
                    isEnabled
                      ? isSpeaking
                        ? "Speaking..."
                        : "Voice enabled"
                      : "Enable voice"
                  }
                >
                  {isEnabled ? (
                    <Mic className="w-5 h-5" />
                  ) : (
                    <MicOff className="w-5 h-5" />
                  )}
                </button>

                {/* Direct Voice Chat Button */}
                {isEnabled && (
                  <button
                    onClick={
                      isListening ? stopLocalListening : startLocalListening
                    }
                    className={`flex-shrink-0 p-3 rounded-xl transition-all duration-200 ${
                      isListening
                        ? "bg-red-500 text-white animate-pulse shadow-lg"
                        : "bg-pink-100 dark:bg-pink-900/30 text-pink-500 hover:bg-pink-200 dark:hover:bg-pink-900/50 hover:shadow-md"
                    }`}
                    title={
                      isListening ? "Stop Listening" : "Tap to Chat with ARIA"
                    }
                  >
                    <Sparkles className="w-5 h-5" />
                  </button>
                )}

                {/* Input Field */}
                <div className="flex-1 relative">
                  <input
                    ref={inputRef}
                    type="text"
                    value={inputValue}
                    onChange={(e) => setInputValue(e.target.value)}
                    onKeyPress={handleKeyPress}
                    placeholder="Ask me anything..."
                    className="w-full px-4 py-3 border-2 border-slate-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-teal-500 focus:border-teal-500 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-200 placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-all duration-200"
                    disabled={isLoading}
                  />
                </div>

                {/* Send Button */}
                <button
                  onClick={handleSendMessage}
                  disabled={!inputValue.trim() || isLoading}
                  className="flex-shrink-0 p-3.5 bg-gradient-to-r from-emerald-500 via-teal-500 to-primary hover:from-emerald-600 hover:via-teal-600 hover:to-primary-dark disabled:from-slate-300 disabled:to-slate-400 dark:disabled:from-slate-600 dark:disabled:to-slate-700 text-white rounded-xl transition-all duration-200 disabled:cursor-not-allowed shadow-lg hover:shadow-xl disabled:shadow-none transform hover:scale-105 disabled:scale-100"
                  title="Send message"
                >
                  <Send className="w-5 h-5" />
                </button>
              </div>

              {/* Voice status indicator */}
              {isEnabled && (
                <div className="flex items-center gap-2 mt-3 text-xs text-slate-500 dark:text-slate-400">
                  <div
                    className={`w-2 h-2 rounded-full ${isSpeaking ? "bg-orange-500 animate-pulse" : "bg-green-500"}`}
                  ></div>
                  <span>
                    {isSpeaking
                      ? "ARIA is speaking..."
                      : "Voice assistant ready"}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default AIChatbot;
