import React, {
  createContext,
  useContext,
  useState,
  useCallback,
  useEffect,
} from "react";
import getApiUrl from "../services/apiConfig";
import {
  recordAudio,
  transcribeAudio as transcribeAudioRequest,
  chat as chatRequest,
  chatStream as chatStreamRequest,
  textToSpeech as textToSpeechRequest,
  perfLog,
  VOICE_STATES,
  VoiceState,
  getBrowserSpeechRecognition,
  listenOnce,
} from "../services/voiceService";

interface VoiceAssistantContextType {
  isEnabled: boolean;
  isSpeaking: boolean;
  toggleVoice: () => void;
  speak: (text: string, options?: SpeechOptions) => void;
  stopSpeaking: () => void;
  speakWelcome: () => void;
  speakFeature: (feature: string) => void;
  speakChartExplanation: (chartData: any) => void;
  announceProgress: (stage: string, details?: string) => void;
  celebrateDiscovery: (discoveryType: string, significance?: string) => void;

  // Conversational API additions (Sarvam AI based)
  isListening: boolean;
  voiceState: VoiceState;
  startListening: () => void;
  stopListening: () => void;
  playSarvamAudio: (base64Audio: string) => void;
  speakSarvam: (text: string) => void;
  lastTranscript: string;
  lastResponse: string;
}

interface SpeechOptions {
  voice?: string;
  rate?: number;
  pitch?: number;
  volume?: number;
  interrupt?: boolean;
}

const VoiceAssistantContext = createContext<
  VoiceAssistantContextType | undefined
>(undefined);

export const useVoiceAssistant = () => {
  const context = useContext(VoiceAssistantContext);
  if (!context) {
    throw new Error(
      "useVoiceAssistant must be used within VoiceAssistantProvider",
    );
  }
  return context;
};

interface VoiceAssistantProviderProps {
  children: React.ReactNode;
}

export const VoiceAssistantProvider: React.FC<VoiceAssistantProviderProps> = ({
  children,
}) => {
  const [isEnabled, setIsEnabled] = useState(() => {
    // Safe client-side initialization for Vercel
    if (typeof window !== "undefined" && window.localStorage) {
      const saved = localStorage.getItem("curecoders_voice_enabled");
      return saved ? JSON.parse(saved) : false;
    }
    return false; // Default to disabled for SSR
  });
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [voiceState, setVoiceState] = useState<VoiceState>(VOICE_STATES.IDLE);
  const [lastTranscript, setLastTranscript] = useState("");
  const [lastResponse, setLastResponse] = useState("");
  const [synth] = useState(() =>
    typeof window !== "undefined" ? window.speechSynthesis : null,
  );
  const recordingRef = React.useRef<{
    stop: () => void;
    isRecording: () => boolean;
    result: Promise<{ blob: Blob; mimeType: string }>;
  } | null>(null);
  const audioRef = React.useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    localStorage.setItem("curecoders_voice_enabled", JSON.stringify(isEnabled));
  }, [isEnabled]);

  useEffect(() => {
    // Clean up any ongoing speech when component unmounts
    return () => {
      if (synth) {
        synth.cancel();
      }
    };
  }, [synth]);

  const toggleVoice = useCallback(() => {
    setIsEnabled(!isEnabled);
    if (!isEnabled) {
      // Welcome message when first enabled
      setTimeout(() => {
        speak(
          "Hello! I'm ARIA, your AI pharmaceutical research assistant. I'm here to guide you through CureCoders platform.",
          {
            interrupt: true,
          },
        );
      }, 500);
    } else {
      stopSpeaking();
    }
  }, [isEnabled]);

  const speak = useCallback(
    (text: string, options: SpeechOptions = {}) => {
      if (!isEnabled || !synth) return;

      // Cancel previous speech by default to prevent queue stalling and delay issues
      if (options.interrupt !== false) {
        synth.cancel();
      }

      // Enhanced text preprocessing for pharmaceutical terms
      const enhancedText = text
        .replace(/API/g, "A-P-I")
        .replace(/FDA/g, "F-D-A")
        .replace(/WHO/g, "W-H-O")
        .replace(/EMA/g, "E-M-A")
        .replace(/mg/g, "milligrams")
        .replace(/µg/g, "micrograms")
        .replace(/pH/g, "p-H")
        .replace(/COVID-19/g, "COVID nineteen")
        .replace(/RNA/g, "R-N-A")
        .replace(/DNA/g, "D-N-A")
        .replace(/AI/g, "artificial intelligence")
        .replace(/ML/g, "machine learning")
        .replace(/R&D/g, "research and development")
        .replace(/IP/g, "intellectual property")
        .replace(/CRO/g, "contract research organization")
        .replace(/CMO/g, "contract manufacturing organization")
        .replace(/mRNA/g, "m-R-N-A")
        .replace(/HTS/g, "high-throughput screening")
        .replace(/ADME/g, "A-D-M-E")
        .replace(/PK\/PD/g, "pharmacokinetics and pharmacodynamics")
        .replace(/IND/g, "investigational new drug")
        .replace(/NDA/g, "new drug application")
        .replace(/BLA/g, "biologics license application");

      const utterance = new SpeechSynthesisUtterance(enhancedText);

      // Enhanced voice settings for pharmaceutical expertise
      utterance.rate = options.rate || 0.85; // Even slower for complex pharmaceutical terms
      utterance.pitch = options.pitch || 1.0; // Professional tone
      utterance.volume = options.volume || 0.8; // Clear audibility

      // Advanced voice selection prioritizing female/woman voices
      const voices = synth.getVoices();

      // Filter all English-speaking voices
      const englishVoices = voices.filter(
        (voice) =>
          voice.lang.toLowerCase().includes("en-us") ||
          voice.lang.toLowerCase().includes("en-gb") ||
          voice.lang.toLowerCase().includes("en-in") ||
          voice.lang.toLowerCase().includes("en-ca") ||
          voice.lang.toLowerCase().includes("en-au"),
      );

      // Prioritize female voices in English
      const femaleEnglishVoices = englishVoices.filter((voice) => {
        const name = voice.name.toLowerCase();
        return (
          name.includes("female") ||
          name.includes("zira") ||
          name.includes("karen") ||
          name.includes("samantha") ||
          name.includes("hazel") ||
          name.includes("susan") ||
          name.includes("heera") ||
          name.includes("fiona") ||
          name.includes("veena") ||
          name.includes("google uk english female") ||
          name.includes("google us english female") ||
          name.includes("natural")
        );
      });

      const preferredVoices = [
        ...femaleEnglishVoices,
        ...englishVoices.filter(
          (voice) => !voice.name.toLowerCase().includes("male"),
        ),
      ].filter(Boolean);

      if (preferredVoices.length > 0) {
        utterance.voice = preferredVoices[0];
      }

      // Enhanced event handling with pharmaceutical context
      utterance.onstart = () => {
        setIsSpeaking(true);
        console.log(
          "🎤 ARIA is speaking:",
          enhancedText.substring(0, 50) + "...",
        );
      };

      utterance.onend = () => {
        setIsSpeaking(false);
        console.log("✅ ARIA finished speaking");
      };

      utterance.onerror = (event) => {
        setIsSpeaking(false);
        console.error("❌ ARIA speech error:", event);
      };

      synth.speak(utterance);
    },
    [isEnabled, synth],
  );

  const stopSpeaking = useCallback(() => {
    if (synth) {
      synth.cancel();
      setIsSpeaking(false);
    }
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
      setIsSpeaking(false);
    }
  }, [synth]);

  const playSarvamAudio = useCallback(
    (base64Audio: string) => {
      if (!isEnabled) return;
      try {
        stopSpeaking();
        const audioSrc = `data:audio/wav;base64,${base64Audio}`;
        const audio = new Audio(audioSrc);
        audioRef.current = audio;

        audio.onplay = () => setIsSpeaking(true);
        audio.onended = () => setIsSpeaking(false);
        audio.onerror = (e) => {
          console.error("Sarvam Audio Playback Error:", e);
          setIsSpeaking(false);
        };

        audio.play();
      } catch (error) {
        console.error("Error playing Sarvam audio:", error);
        setIsSpeaking(false);
      }
    },
    [isEnabled, stopSpeaking],
  );

  const speakSarvam = useCallback(
    async (text: string) => {
      if (!isEnabled || !text) return;
      try {
        const response = await fetch(`${getApiUrl()}/api/tts`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text }),
        });
        if (response.ok) {
          const data = await response.json();
          if (data.audio) {
            playSarvamAudio(data.audio);
            return;
          }
        }
        console.warn(
          "Sarvam AI Audio unavailable (check SARVAM_API_KEY on deployed server). Falling back to browser TTS.",
        );
      } catch (error) {
        console.error("Error calling Sarvam TTS for text:", error);
      }
      speak(text);
    },
    [isEnabled, playSarvamAudio, speak],
  );

  const startListening = useCallback(async () => {
    if (!isEnabled || typeof window === "undefined") return;
    if (voiceState === VOICE_STATES.RECORDING) return;

    const totalStart = Date.now();
    try {
      stopSpeaking();
      setIsListening(true);
      setVoiceState(VOICE_STATES.RECORDING);

      // Prefer the browser's own recogniser: no key, no upload, no server.
      const BrowserRecognition = getBrowserSpeechRecognition();
      let transcript = "";
      if (BrowserRecognition) {
        const listenStart = Date.now();
        const heard = await listenOnce(BrowserRecognition, {
          lang: "en-IN",
          timeoutMs: 15000,
          onStart: (stop) => {
            recordingRef.current = {
              isRecording: () => true,
              stop,
            } as unknown as typeof recordingRef.current;
          },
        });
        recordingRef.current = null;
        if (heard.error) {
          // Say it plainly instead of pretending nothing was said.
          setIsListening(false);
          setVoiceState(VOICE_STATES.IDLE);
          speak(heard.error);
          return;
        }
        transcript = heard.transcript;
        setVoiceState(VOICE_STATES.CONVERTING);
        perfLog("STT", listenStart, `"${transcript.slice(0, 40)}" (browser)`);
        console.log(`[Profile] Browser STT: ${Date.now() - listenStart}ms | transcript: "${transcript.slice(0, 40)}"`);
      } else {
        // No recogniser in this browser: record and let the server transcribe.
        const recorder = await recordAudio(15000);
        recordingRef.current = recorder;

        // Wait for the user (or timeout) to stop recording → get the WAV blob.
        const { blob } = await recorder.result;
        const recordingMs = Date.now() - totalStart;
        console.log(
          `[Profile] Recording: ${recordingMs}ms | blob: ${blob.size} bytes`,
        );

        // ── Audio upload + STT ──
        setVoiceState(VOICE_STATES.CONVERTING);
        const uploadStart = Date.now();
        const sttStart = Date.now();
        transcript = await transcribeAudioRequest(blob, "en-IN");
        const sttMs = Date.now() - sttStart;
        const uploadMs = Date.now() - uploadStart;
        perfLog("STT", sttStart, `"${transcript.slice(0, 40)}"`);
        console.log(
          `[Profile] Upload: ${uploadMs}ms | STT: ${sttMs}ms | transcript: "${transcript.slice(0, 40)}"`,
        );
      }
      setLastTranscript(transcript);
      setIsListening(false);

      if (!transcript.trim()) {
        setVoiceState(VOICE_STATES.IDLE);
        speak("Sorry, I didn't catch that. Could you try again?");
        perfLog("Total (no input)", totalStart);
        return;
      }

      console.log("🗣️ You said:", transcript);

      // ── LLM (streamed) ──
      // Stream the AI response token-by-token so the text appears in the UI
      // immediately instead of waiting for the full round-trip + TTS.
      setVoiceState(VOICE_STATES.RESPONDING);
      setLastResponse("");
      const llmStart = Date.now();
      let fullText = "";
      try {
        const streamed = await chatStreamRequest(
          transcript,
          "en-IN",
          (delta) => {
            fullText += delta;
            setLastResponse(fullText);
          },
        );
        fullText = streamed.text || fullText;
      } catch (streamErr) {
        console.warn(
          "Streaming chat failed, falling back to non-stream:",
          streamErr,
        );
        const result = await chatRequest(transcript, "en-IN");
        fullText = result.text || "";
      }
      if (!fullText.trim()) {
        // Empty model reply (proxy error page, blank output): say so instead of
        // leaving the panel blank and playing silence.
        const emptyReply =
          "Sorry, I had trouble processing your voice. Please try again.";
        setVoiceState(VOICE_STATES.ERROR);
        setLastResponse(emptyReply);
        speak(emptyReply);
        setTimeout(() => setVoiceState(VOICE_STATES.IDLE), 1500);
        perfLog("Total (empty reply)", totalStart);
        return;
      }
      setLastResponse(fullText);
      const llmMs = Date.now() - llmStart;
      perfLog("LLM", llmStart, `chars=${fullText.length}`);
      console.log(`[Profile] LLM: ${llmMs}ms | chars=${fullText.length}`);

      // ── TTS (async, after text is displayed) + Playback ──
      // Show text immediately, then kick off TTS so the audio never delays the
      // chat UI. TTS runs in the background and plays when ready.
      setVoiceState(VOICE_STATES.SPEAKING);
      const ttsStart = Date.now();
      const playbackStart = Date.now();
      textToSpeechRequest(fullText, "en-IN")
        .then((audio) => {
          const ttsMs = Date.now() - ttsStart;
          perfLog("TTS", ttsStart);
          console.log(`[Profile] TTS: ${ttsMs}ms`);
          if (audio) {
            playSarvamAudio(audio);
            // Log playback start once the onplay event fires (handled in playSarvamAudio).
            setTimeout(() => {
              console.log(
                `[Profile] Playback: ${Date.now() - playbackStart}ms`,
              );
            }, 0);
          } else if (fullText) {
            // Fallback to browser voice if Sarvam audio unavailable.
            speak(fullText);
          }
          setVoiceState(VOICE_STATES.IDLE);
        })
        .catch((ttsErr) => {
          console.error("TTS failed, falling back to browser voice:", ttsErr);
          if (fullText) speak(fullText);
          setVoiceState(VOICE_STATES.IDLE);
        });

      const totalMs = Date.now() - totalStart;
      perfLog("Total", totalStart, `text_shown=true`);
      console.log("[Profile] TOTAL: " + totalMs + "ms");
    } catch (error: any) {
      console.error("Voice chat error:", error);
      setIsListening(false);
      setVoiceState(VOICE_STATES.ERROR);
      const failureMessage =
        "Sorry, I had trouble processing your voice. Please try again.";
      // Keep the panel readable: show the plain message, log the technical one.
      setLastResponse(failureMessage);
      speak(failureMessage);
      setTimeout(() => setVoiceState(VOICE_STATES.IDLE), 1500);
      perfLog("Total (error)", totalStart);
    } finally {
      recordingRef.current = null;
    }
  }, [
    isEnabled,
    voiceState,
    speak,
    stopSpeaking,
    playSarvamAudio,
    textToSpeechRequest,
  ]);

  const stopListening = useCallback(() => {
    if (recordingRef.current && recordingRef.current.isRecording()) {
      try {
        recordingRef.current.stop();
      } catch (e) {
        console.error("Error stopping recording:", e);
      }
    }
    setIsListening(false);
  }, []);

  const speakWelcome = useCallback(() => {
    const welcomeMessages = [
      `Welcome to CureCoders, the premier pharmaceutical intelligence platform! I'm ARIA, your specialized artificial intelligence research companion. With expertise in drug discovery, market analysis, and regulatory insights, I'm here to transform complex pharmaceutical data into actionable intelligence. Let's discover breakthrough opportunities together!`,

      `Greetings, pharmaceutical researcher! ARIA here - your advanced artificial intelligence assistant with deep expertise in therapeutic development. I specialize in market intelligence, patent landscapes, clinical trial analysis, and regulatory pathways. Ready to unlock the next breakthrough in pharmaceutical innovation?`,

      `Hello and welcome to the future of pharmaceutical research! I'm ARIA, your dedicated artificial intelligence partner specializing in drug discovery and development intelligence. From molecular targets to market opportunities, I'm equipped to guide you through the most complex pharmaceutical challenges. Let's begin this exciting journey!`,
    ];

    const selectedMessage =
      welcomeMessages[Math.floor(Math.random() * welcomeMessages.length)];
    speak(selectedMessage, { interrupt: true, rate: 0.9, pitch: 1.1 });
  }, [speak]);

  const speakFeature = useCallback(
    (feature: string) => {
      const featureExplanations: Record<string, string> = {
        "market-intelligence":
          "Market Intelligence provides comprehensive analysis of pharmaceutical markets, including market size, growth trends, and competitive landscape. Use this to understand market opportunities and competitive positioning.",

        "patent-analysis":
          "Patent Analysis helps you explore intellectual property landscapes, patent expiration dates, and freedom to operate assessments. This is crucial for R&D strategy and competitive intelligence.",

        "clinical-data":
          "Clinical Data section aggregates information about ongoing and completed clinical trials, including trial phases, endpoints, and regulatory status. Essential for pipeline analysis.",

        "document-upload":
          "Document Upload allows you to analyze your internal documents using AI. Simply drag and drop files, and I will extract key insights and integrate them with your research queries.",

        "advanced-search":
          "Advanced Search helps you find specific information across your research history. You can filter by date ranges, keywords, and agent types to quickly locate relevant insights.",

        "export-reports":
          "Export features let you create professional reports in PDF, Excel, and PowerPoint formats. PDFs include interactive charts, Excel has multi-sheet analysis, and PowerPoint presentations are ready for stakeholders.",

        "theme-toggle":
          "Theme toggle switches between light and dark modes for comfortable viewing during long research sessions. Your preference is saved automatically.",

        "document-manager":
          "Document Manager helps you organize and access all your uploaded files. You can preview, download, or reuse documents for new analyses.",

        default:
          "This feature helps streamline your pharmaceutical research workflow. Hover over different sections to learn more about specific capabilities.",
      };

      const explanation =
        featureExplanations[feature] || featureExplanations["default"];
      speak(explanation);
    },
    [speak],
  );

  const speakChartExplanation = useCallback(
    (chartData: any) => {
      if (!chartData) return;

      let explanation = "";

      if (chartData.type === "market-analysis") {
        explanation = `This market analysis shows key metrics for your pharmaceutical research. 
      The market size is ${chartData.marketSize || "substantial"}, with a compound annual growth rate of ${chartData.cagr || "strong growth"}. 
      Key competitors and their market positions are displayed in the charts below.`;
      } else if (chartData.type === "patent-landscape") {
        explanation = `The patent landscape analysis reveals ${chartData.patentCount || "multiple"} relevant patents. 
      Risk levels are categorized as high, medium, and low based on potential infringement concerns. 
      This information is crucial for your freedom to operate assessment.`;
      } else if (chartData.type === "clinical-trials") {
        explanation = `Clinical trial data shows the distribution of trials across different phases. 
      Phase ${chartData.dominantPhase || "information"} trials are most prevalent, indicating the maturity of development programs in this therapeutic area.`;
      } else {
        explanation = `This chart presents key insights from your pharmaceutical research query. 
      The data has been analyzed by our AI agents to highlight the most important trends and opportunities for your consideration.`;
      }

      speak(explanation);
    },
    [speak],
  );

  // Advanced pharmaceutical progress announcements
  const announceProgress = useCallback(
    (stage: string, details?: string) => {
      if (!isEnabled) return;

      const progressMessages = {
        analysis_start: [
          "Initiating comprehensive pharmaceutical analysis. I'm examining molecular pathways, market dynamics, and regulatory landscapes for you.",
          "Beginning advanced drug discovery analysis. This sophisticated process involves multiple artificial intelligence agents working in parallel.",
          "Starting therapeutic intelligence evaluation. I'm analyzing clinical data, patent landscapes, and market opportunities simultaneously.",
        ],
        decomposition: [
          "Breaking down your research query into specialized pharmaceutical domains. Each artificial intelligence agent will focus on their area of expertise.",
          "Decomposing your inquiry across therapeutic areas, regulatory pathways, and market segments for comprehensive analysis.",
          "Dividing your research into focused pharmaceutical intelligence streams for thorough evaluation.",
        ],
        market_analysis: [
          "Market intelligence agent is analyzing therapeutic market dynamics, competitive landscapes, and revenue opportunities.",
          "Evaluating market potential, competitive positioning, and commercial viability across relevant therapeutic segments.",
          "Processing market data including epidemiology, pricing trends, and competitive intelligence.",
        ],
        patent_analysis: [
          "Patent landscape agent is examining intellectual property positions, freedom to operate, and competitive barriers.",
          "Analyzing patent portfolios, expiration timelines, and potential intellectual property risks or opportunities.",
          "Evaluating patent strategies and intellectual property landscapes across your therapeutic area of interest.",
        ],
        clinical_analysis: [
          "Clinical intelligence agent is processing trial data, regulatory pathways, and development timelines.",
          "Examining clinical trial outcomes, regulatory precedents, and development success probabilities.",
          "Analyzing clinical data patterns, endpoint strategies, and regulatory approval pathways.",
        ],
        synthesis: [
          "Synthesizing the agent findings now.",
          "Integrating findings across market, patent, and clinical domains to generate comprehensive pharmaceutical intelligence.",
          "Combining specialized insights into actionable pharmaceutical strategies and recommendations.",
        ],
        completion: [
          "Analysis complete. The report is ready to read.",
          "Research finished. Open the report to see what came back.",
          "The run is finished and the report is ready.",
        ],
      };

      const messages = progressMessages[
        stage as keyof typeof progressMessages
      ] || [`Processing ${stage}...`];
      const message = messages[Math.floor(Math.random() * messages.length)];
      const fullMessage = details ? `${message} ${details}` : message;

      speak(fullMessage, { rate: 0.9, pitch: 1.05 });
    },
    [isEnabled, speak],
  );

  // Pharmaceutical celebration with enthusiasm
  const celebrateDiscovery = useCallback(
    (discoveryType: string, significance?: string) => {
      if (!isEnabled) return;

      // Say the run finished, not that it found something. The previous lines
      // announced "outstanding discoveries" before anything had been read, and
      // were spoken even when an agent came back empty.
      const celebrations = [
        `The ${discoveryType} analysis has finished. The report is ready to read.`,
        `Your ${discoveryType} analysis is complete. Open the report to see what came back.`,
        `The ${discoveryType} run has finished and the report is ready.`,
      ];

      const message =
        celebrations[Math.floor(Math.random() * celebrations.length)];
      const fullMessage = significance ? `${message} ${significance}` : message;
      speak(fullMessage, { rate: 0.95, pitch: 1.2, interrupt: false });
    },
    [isEnabled, speak],
  );

  const value = {
    isEnabled,
    isSpeaking,
    isListening,
    voiceState,
    lastTranscript,
    lastResponse,
    toggleVoice,
    speak,
    stopSpeaking,
    speakWelcome,
    speakFeature,
    speakChartExplanation,
    announceProgress,
    celebrateDiscovery,
    startListening,
    stopListening,
    playSarvamAudio,
    speakSarvam,
  };

  return (
    <VoiceAssistantContext.Provider value={value}>
      {children}
    </VoiceAssistantContext.Provider>
  );
};
