import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  ExternalLink,
  Globe,
  Languages,
  Mic,
  MicOff,
  Radio,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { type PiVoiceName, api } from '../api/client';
import { SUPPORTED_LANGUAGES, getLanguageConfig } from '../constants/languages';
import { STRINGS } from '../strings';
import type { Chapter, GroundingSource, VideoItem } from '../types';
import {
  PI_VOICE_PERSONAS,
  type SpeechRecognitionLike,
  containsWakeWord,
  getSpeechRecognitionCtor,
  interpretVoiceCommand,
  playWakeChime,
  speakNatural,
  stopSpeaking,
  stripWakeWord,
} from '../utils/voice';
import { PiLogo } from './PiLogo';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  imagePreview?: string;
  sources?: GroundingSource[];
}

interface TeacherChatProps {
  activeChapter?: Chapter | null;
  defaultLanguage?: string;
  tokensRemaining?: number;
  initialQuestion?: string | null;
  initialImage?: { mimeType: 'image/png'; base64: string; label?: string } | null;
  videos: Record<string, VideoItem[]>;
  labLinks: Record<string, string[]>;
  onClearInitialQuestion: () => void;
  onClearInitialImage?: () => void;
  onTokensUpdated?: (tokensRemaining: number) => void;
  onOpenVideos: (chapter: Chapter) => void;
  onOpenLab: (figureId?: string) => void;
  onOpenCalculator: (expr?: string) => void;
}

const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export const TeacherChat: React.FC<TeacherChatProps> = ({
  activeChapter,
  defaultLanguage = 'hinglish',
  tokensRemaining,
  initialQuestion,
  initialImage,
  videos,
  labLinks,
  onClearInitialQuestion,
  onClearInitialImage,
  onTokensUpdated,
  onOpenVideos,
  onOpenLab,
  onOpenCalculator,
}) => {
  const [language, setLanguage] = useState(defaultLanguage);
  const [reasoningMode, setReasoningMode] = useState<'fast' | 'balanced' | 'deep'>('balanced');
  const [useWebGrounding, setUseWebGrounding] = useState(false);
  const [hdVoiceOn, setHdVoiceOn] = useState(true);
  const [voiceName, setVoiceName] = useState<PiVoiceName>('Kore');
  const [voiceAutoSend, setVoiceAutoSend] = useState(false);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content: activeChapter
        ? `Namaste! Chalo Class ${activeChapter.class} ${activeChapter.subject} ka chapter "${activeChapter.title}" padhte hain. Kya samjhna hai?`
        : STRINGS.chat.welcome,
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [streamingMsgId, setStreamingMsgId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [micActive, setMicActive] = useState(false);
  const [wakeWordOn, setWakeWordOn] = useState(false);
  const [wakeStatus, setWakeStatus] = useState<string | null>(null);
  const [pendingImage, setPendingImage] = useState<{
    mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
    base64: string;
    previewUrl: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const wakeRecRef = useRef<SpeechRecognitionLike | null>(null);
  const awaitingCommandRef = useRef(false);

  useEffect(() => {
    setLanguage(defaultLanguage);
  }, [defaultLanguage]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, loading]);

  useEffect(() => {
    return () => {
      stopSpeaking();
    };
  }, []);

  const handleToggleSpeak = async (msg: ChatMessage) => {
    if (speakingMsgId === msg.id) {
      stopSpeaking();
      setSpeakingMsgId(null);
      return;
    }
    setSpeakingMsgId(msg.id);
    await speakNatural(msg.content, language, hdVoiceOn, voiceName, () => {
      setSpeakingMsgId((cur) => (cur === msg.id ? null : cur));
    });
  };

  const sendMessage = async (
    overrideText?: string,
    overrideImage?: { mimeType: 'image/jpeg' | 'image/png' | 'image/webp'; base64: string; previewUrl: string },
  ) => {
    const imgToSend = overrideImage ?? pendingImage;
    const text = (overrideText ?? input).trim();
    if (!text && !imgToSend) return;
    if (loading) return;

    const userContent = text || 'Is notebook/photo ko step-by-step check aur explain karo.';
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: userContent,
      imagePreview: imgToSend?.previewUrl,
    };
    const streamId = `a-${Date.now() + 1}`;
    const placeholderAssistant: ChatMessage = {
      id: streamId,
      role: 'assistant',
      content: '',
    };

    const nextMessages = [...messages, userMsg];
    setMessages([...nextMessages, placeholderAssistant]);
    if (!overrideText) setInput('');
    if (!overrideImage) setPendingImage(null);
    setError(null);
    setLoading(true);
    setStreamingMsgId(streamId);

    try {
      const apiHistory = nextMessages
        .filter((m) => m.id !== 'welcome')
        .slice(-12)
        .map((m) => ({ role: m.role, content: m.content }));

      const { reply, sources, tokensRemaining: updatedTokens } = await api.chatStream(
        {
          chapterId: activeChapter?.id,
          language,
          reasoningMode,
          useWebGrounding,
          messages: apiHistory.length > 0 ? apiHistory : [{ role: 'user', content: userContent }],
          image: imgToSend ? { mimeType: imgToSend.mimeType, base64: imgToSend.base64 } : undefined,
        },
        {
          onDelta: (delta) => {
            setMessages((prev) =>
              prev.map((m) => (m.id === streamId ? { ...m, content: m.content + delta } : m)),
            );
          },
        },
      );

      if (typeof updatedTokens === 'number') {
        onTokensUpdated?.(updatedTokens);
      }

      setMessages((prev) =>
        prev.map((m) =>
          m.id === streamId ? { ...m, content: reply, sources } : m,
        ),
      );
      if (autoSpeak) {
        setSpeakingMsgId(streamId);
        void speakNatural(reply, language, hdVoiceOn, voiceName, () => {
          setSpeakingMsgId((cur) => (cur === streamId ? null : cur));
        });
      }
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== streamId || m.content.trim().length > 0));
      setError(err instanceof Error ? err.message : STRINGS.errors.generic);
    } finally {
      setLoading(false);
      setStreamingMsgId(null);
    }
  };

  useEffect(() => {
    if (initialImage && initialImage.base64) {
      const imgPayload = {
        mimeType: 'image/png' as const,
        base64: initialImage.base64,
        previewUrl: `data:image/png;base64,${initialImage.base64}`,
      };
      const prompt = initialQuestion?.trim() || `Mera π Crater Copy page "${initialImage.label || 'Notes'}" check karo aur batao kahan sudhar karu.`;
      onClearInitialImage?.();
      if (initialQuestion) onClearInitialQuestion();
      void sendMessage(prompt, imgPayload);
      return;
    }
    if (initialQuestion && initialQuestion.trim()) {
      const q = initialQuestion.trim();
      onClearInitialQuestion();
      void sendMessage(q);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuestion, initialImage]);

  // Continuous "Hey Pi" wake-word listener in selected language locale
  useEffect(() => {
    if (!wakeWordOn) {
      wakeRecRef.current?.stop();
      wakeRecRef.current = null;
      setWakeStatus(null);
      awaitingCommandRef.current = false;
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setError(STRINGS.errors.voiceUnsupported);
      setWakeWordOn(false);
      return;
    }

    const rec = new Ctor();
    rec.lang = getLanguageConfig(language).speechLocale;
    rec.continuous = true;
    rec.interimResults = false;
    wakeRecRef.current = rec;

    const handleTranscript = (transcript: string) => {
      if (containsWakeWord(transcript)) {
        const rest = stripWakeWord(transcript);
        playWakeChime();
        if (rest.length >= 3) {
          const action = interpretVoiceCommand(rest);
          if (action.type === 'open_lab') {
            void speakNatural('Geometry Lab khol rahi hu!', language, false);
            onOpenLab(action.figureId);
          } else if (action.type === 'open_calc') {
            void speakNatural('Calculator me likh diya!', language, false);
            onOpenCalculator(action.expression);
          } else {
            void sendMessage(action.question);
          }
          awaitingCommandRef.current = false;
        } else {
          awaitingCommandRef.current = true;
          setWakeStatus(STRINGS.chat.wakeWordReply);
          void speakNatural(STRINGS.chat.wakeWordReply, language, false);
        }
        return;
      }

      if (awaitingCommandRef.current && transcript.trim().length >= 2) {
        awaitingCommandRef.current = false;
        setWakeStatus(STRINGS.chat.wakeWordActive);
        const action = interpretVoiceCommand(transcript);
        if (action.type === 'open_lab') {
          void speakNatural('Geometry Lab khol rahi hu!', language, false);
          onOpenLab(action.figureId);
        } else if (action.type === 'open_calc') {
          void speakNatural('Calculator me likh diya!', language, false);
          onOpenCalculator(action.expression);
        } else {
          void sendMessage(action.question);
        }
      }
    };

    rec.onresult = (ev) => {
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        if (ev.results[i].isFinal) {
          handleTranscript(ev.results[i][0].transcript);
        }
      }
    };

    rec.onerror = (ev) => {
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
        setError(STRINGS.errors.micDenied);
        setWakeWordOn(false);
      }
    };

    rec.onend = () => {
      if (wakeWordOn && !document.hidden) {
        try {
          rec.start();
        } catch {
          // ignore restart error
        }
      }
    };

    const onVisChange = () => {
      if (document.hidden) {
        try {
          rec.stop();
        } catch {
          // ignore
        }
      } else if (wakeWordOn) {
        try {
          rec.start();
        } catch {
          // ignore
        }
      }
    };
    document.addEventListener('visibilitychange', onVisChange);

    try {
      rec.start();
      setWakeStatus(STRINGS.chat.wakeWordActive);
    } catch {
      setWakeWordOn(false);
      setError(STRINGS.errors.micDenied);
    }

    return () => {
      document.removeEventListener('visibilitychange', onVisChange);
      try {
        rec.stop();
      } catch {
        // ignore
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wakeWordOn, language]);

  const handleSingleMic = () => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setError(STRINGS.errors.voiceUnsupported);
      return;
    }
    setError(null);
    const rec = new Ctor();
    rec.lang = getLanguageConfig(language).speechLocale;
    rec.continuous = false;
    rec.interimResults = false;
    setMicActive(true);
    rec.onresult = (ev) => {
      const txt = ev.results[0]?.[0]?.transcript?.trim() ?? '';
      setMicActive(false);
      if (txt) {
        const action = interpretVoiceCommand(txt);
        if (action.type === 'open_lab') {
          onOpenLab(action.figureId);
        } else if (action.type === 'open_calc') {
          onOpenCalculator(action.expression);
        } else if (voiceAutoSend) {
          void sendMessage(action.question);
        } else {
          setInput((prev) => (prev ? `${prev} ${action.question}` : action.question));
        }
      }
    };
    rec.onerror = () => {
      setMicActive(false);
      setError(STRINGS.errors.micDenied);
    };
    rec.onend = () => setMicActive(false);
    try {
      rec.start();
    } catch {
      setMicActive(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      setError(STRINGS.chat.imageInvalidType);
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setError(STRINGS.chat.imageTooBig);
      return;
    }
    setError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const base64 = dataUrl.split(',')[1] || '';
      setPendingImage({
        mimeType: file.type as 'image/jpeg' | 'image/png' | 'image/webp',
        base64,
        previewUrl: dataUrl,
      });
    };
    reader.readAsDataURL(file);
  };

  const chapterVideos = activeChapter ? videos[activeChapter.id] ?? [] : [];
  const chapterLabs = activeChapter ? labLinks[activeChapter.id] ?? [] : [];
  const quickChips = activeChapter
    ? [
        `"${activeChapter.title}" ko bilkul aasaan bhasha me samjhao`,
        `${activeChapter.title} ke important formulas aur notes do`,
        `${activeChapter.title} par 3 NCERT practice MCQs do`,
        `${activeChapter.title} ka real-life tech example batao`,
      ]
    : [
        'Euclid division lemma step-by-step samjhao',
        'Quadratic formula aur discriminant trick sikhao',
        'Light reflection & mirrors real-life example se samjhao',
        'Chemical equations balance karne ka sabse easy tarika batao',
      ];

  return (
    <div className="mx-auto flex h-[calc(100vh-148px)] max-w-5xl flex-col px-4 py-4 md:h-[calc(100vh-130px)]">
      {/* Header Card with 15-Language, Reasoning Depth, Web Grounding & HD Voice */}
      <div className="mb-3 space-y-2.5 rounded-3xl border border-white/12 bg-[#12152e] px-5 py-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <PiLogo size={38} />
            <div>
              <h2 className="text-base font-bold text-white">
                {STRINGS.chat.title}
                {activeChapter ? ` · ${activeChapter.title}` : ''}
              </h2>
              <p className="text-xs text-slate-300">{STRINGS.chat.subtitle}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* 15 Language Selector */}
            <div className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-black/35 px-2.5 py-1.5">
              <Languages className="h-3.5 w-3.5 text-[#aa88ff]" />
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                aria-label="Select AI language"
                className="bg-transparent text-xs font-semibold text-white focus:outline-none"
              >
                {SUPPORTED_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code} className="bg-[#12152e]">
                    {l.nativeLabel} ({l.label})
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => setWakeWordOn((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                wakeWordOn
                  ? 'bg-[#5b5bff] text-white'
                  : 'border border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'
              }`}
            >
              <Radio className="h-3.5 w-3.5" />
              <span>{wakeStatus || STRINGS.chat.wakeWordToggle}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const next = !autoSpeak;
                setAutoSpeak(next);
                if (!next) stopSpeaking();
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                autoSpeak
                  ? 'bg-[#aa88ff] text-black'
                  : 'border border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'
              }`}
            >
              {autoSpeak ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
              <span>{STRINGS.chat.autoSpeak}</span>
            </button>
          </div>
        </div>

        {/* Futuristic Controls Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono-ui text-slate-400">Thinking:</span>
            {(['fast', 'balanced', 'deep'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setReasoningMode(m)}
                className={`rounded-lg px-2.5 py-1 font-semibold capitalize transition ${
                  reasoningMode === m
                    ? 'bg-[#5b5bff] text-white'
                    : 'bg-white/5 text-slate-300 hover:bg-white/10'
                }`}
              >
                {m === 'deep' ? 'Deep Reasoning' : m}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {typeof tokensRemaining === 'number' && (
              <span
                title="Admin dwara diye gaye AI Tokens"
                className={`rounded-lg border px-2.5 py-1 font-mono-ui font-bold ${
                  tokensRemaining < 15
                    ? 'border-rose-400/40 bg-rose-500/15 text-rose-200'
                    : 'border-cyan-400/35 bg-cyan-500/10 text-cyan-200'
                }`}
              >
                AI Tokens: {tokensRemaining}
              </span>
            )}
            <button
              type="button"
              onClick={() => setUseWebGrounding((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold transition ${
                useWebGrounding
                  ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40'
                  : 'bg-white/5 text-slate-300 border border-white/10 hover:bg-white/10'
              }`}
            >
              <Globe className="h-3 w-3" />
              <span>Web Grounding {useWebGrounding ? 'ON' : 'OFF'}</span>
            </button>

            <button
              type="button"
              onClick={() => setHdVoiceOn((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold transition ${
                hdVoiceOn
                  ? 'bg-[#aa88ff]/20 text-[#dcd0ff] border border-[#aa88ff]/40'
                  : 'bg-white/5 text-slate-300 border border-white/10'
              }`}
            >
              <Sparkles className="h-3 w-3" />
              <span>HD Neural Voice {hdVoiceOn ? 'ON' : 'OFF'}</span>
            </button>

            {hdVoiceOn && (
              <select
                value={voiceName}
                onChange={(e) => setVoiceName(e.target.value as PiVoiceName)}
                aria-label="Select Pi voice persona"
                className="rounded-lg border border-white/15 bg-black/40 px-2 py-1 text-[11px] font-semibold text-[#dcd0ff] focus:outline-none"
              >
                {PI_VOICE_PERSONAS.map((v) => (
                  <option key={v.id} value={v.id} className="bg-[#12152e]">
                    {v.label}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => setVoiceAutoSend((v) => !v)}
              title="Mic bolte hi message automatically send ho"
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold transition ${
                voiceAutoSend
                  ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40'
                  : 'bg-white/5 text-slate-300 border border-white/10 hover:bg-white/10'
              }`}
            >
              <Mic className="h-3 w-3" />
              <span>Voice Auto-Send {voiceAutoSend ? 'ON' : 'OFF'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Chat Messages */}
      <div
        ref={scrollRef}
        className="flex-1 space-y-4 overflow-y-auto rounded-3xl border border-white/10 bg-[#0c0e20] p-4 md:p-6"
      >
        {messages.map((msg) => {
          const isStreaming = loading && streamingMsgId === msg.id;
          return (
            <div
              key={msg.id}
              className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[88%] rounded-3xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap md:max-w-[78%] ${
                  msg.role === 'user'
                    ? 'bg-[#5b5bff] text-white'
                    : 'border border-white/10 bg-[#171b38] text-slate-100'
                }`}
              >
                {msg.imagePreview && (
                  <img
                    src={msg.imagePreview}
                    alt="Uploaded question"
                    className="mb-2 max-h-48 rounded-2xl bg-white object-contain"
                  />
                )}
                {msg.content || (isStreaming ? STRINGS.chat.thinking : '')}
                {isStreaming && msg.content && (
                  <span className="ml-1 inline-block h-3.5 w-1.5 animate-pulse bg-[#aa88ff] align-middle" />
                )}

                {msg.sources && msg.sources.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5 border-t border-white/10 pt-2">
                    {msg.sources.map((src) => (
                      <a
                        key={src.uri}
                        href={src.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg bg-black/35 px-2 py-1 text-[11px] text-[#dcd0ff] hover:text-white"
                      >
                        <ExternalLink className="h-3 w-3" />
                        <span className="max-w-[180px] truncate">{src.title}</span>
                      </a>
                    ))}
                  </div>
                )}
              </div>

              {msg.role === 'assistant' && !isStreaming && msg.content.trim().length > 0 && (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleToggleSpeak(msg)}
                    className={`rounded-xl border px-3 py-1 text-xs transition ${
                      speakingMsgId === msg.id
                        ? 'border-[#aa88ff] bg-[#aa88ff]/20 text-white'
                        : 'border-white/10 bg-white/5 text-[#dcd0ff] hover:bg-white/10'
                    }`}
                  >
                    {speakingMsgId === msg.id ? '⏹ Stop' : STRINGS.chat.suno}
                  </button>
                  {activeChapter && chapterVideos.length > 0 && (
                    <button
                      type="button"
                      onClick={() => onOpenVideos(activeChapter)}
                      className="rounded-xl border border-white/10 bg-white/5 px-3 py-1 text-xs text-slate-200 hover:bg-white/10"
                    >
                      {STRINGS.chat.chipVideo}
                    </button>
                  )}
                  {chapterLabs.length > 0 && (
                    <button
                      type="button"
                      onClick={() => onOpenLab(chapterLabs[0])}
                      className="rounded-xl border border-white/10 bg-white/5 px-3 py-1 text-xs text-slate-200 hover:bg-white/10"
                    >
                      {STRINGS.chat.chipLab}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onOpenCalculator()}
                    className="rounded-xl border border-white/10 bg-white/5 px-3 py-1 text-xs text-slate-200 hover:bg-white/10"
                  >
                    {STRINGS.chat.chipCalc}
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Quick Study Prompts */}
      <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1">
        {quickChips.map((chip) => (
          <button
            key={chip}
            type="button"
            disabled={loading}
            onClick={() => void sendMessage(chip)}
            className="shrink-0 rounded-xl border border-white/10 bg-[#12152e] px-3 py-1.5 text-[11px] text-slate-200 transition hover:border-[#aa88ff]/50 hover:text-white disabled:opacity-50"
          >
            ✨ {chip}
          </button>
        ))}
      </div>

      {error && (
        <div role="alert" className="mt-2 rounded-xl border border-rose-400/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-100">
          {error}
        </div>
      )}

      {pendingImage && (
        <div className="mt-2 flex items-center gap-3 rounded-2xl border border-white/15 bg-[#12152e] p-2">
          <img src={pendingImage.previewUrl} alt="Preview" className="h-12 w-12 rounded-xl object-cover" />
          <span className="flex-1 text-xs text-slate-300">Photo ready hai — sawal likho ya bhejo!</span>
          <button
            type="button"
            onClick={() => setPendingImage(null)}
            aria-label="Remove photo"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage();
        }}
        className="mt-3 flex items-center gap-2 rounded-3xl border border-white/15 bg-[#12152e] p-2"
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={handleFileChange}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          aria-label={STRINGS.chat.uploadPhoto}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/5 text-slate-200 hover:bg-white/10"
        >
          <Camera className="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={handleSingleMic}
          aria-label="Voice input"
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl transition ${
            micActive ? 'bg-rose-600 text-white' : 'bg-white/5 text-[#aa88ff] hover:bg-white/10'
          }`}
        >
          {micActive ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
        </button>

        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={`Apna sawal poocho (${getLanguageConfig(language).nativeLabel})...`}
          maxLength={2000}
          className="min-w-0 flex-1 bg-transparent px-2 text-sm text-white placeholder:text-slate-400 focus:outline-none"
        />

        <button
          type="submit"
          disabled={loading}
          className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-2xl bg-[#5b5bff] px-4 text-xs font-bold text-white transition hover:bg-[#4949e0] disabled:opacity-50"
        >
          <Send className="h-4 w-4" />
          <span className="hidden sm:inline">{STRINGS.chat.send}</span>
        </button>
      </form>
    </div>
  );
};
