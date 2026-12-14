import React, { useEffect, useRef, useState } from 'react';
import { Bot, CheckCircle2, PhoneCall, Send, Sparkles, Volume2, X } from 'lucide-react';
import { api } from '../api/client';
import { SUPPORTED_LANGUAGES } from '../constants/languages';
import { STRINGS } from '../strings';
import { speakNatural, stopSpeaking } from '../utils/voice';

interface FounderAgentModalProps {
  defaultName?: string;
  defaultLanguage?: string;
  onClose: () => void;
}

interface AgentMsg {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

export const FounderAgentModal: React.FC<FounderAgentModalProps> = ({
  defaultName = '',
  defaultLanguage = 'hinglish',
  onClose,
}) => {
  const [language, setLanguage] = useState(defaultLanguage);
  const [messages, setMessages] = useState<AgentMsg[]>([
    {
      id: 'init',
      role: 'assistant',
      content:
        'Namaste! Main Shashwat Singh Tomar (Founder, π Group of Industries · 7887222907) ka AI Agent hu. Poocho kaise madad kar sakta hu, ya direct callback request chhod do!',
    },
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Callback / Inquiry submission
  const [showInquiryForm, setShowInquiryForm] = useState(false);
  const [visitorName, setVisitorName] = useState(defaultName);
  const [contact, setContact] = useState('');
  const [inquiryNote, setInquiryNote] = useState('');
  const [inquirySaving, setInquirySaving] = useState(false);
  const [inquirySuccess, setInquirySuccess] = useState(false);

  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, sending]);

  useEffect(() => {
    return () => {
      stopSpeaking();
    };
  }, []);

  const sendToAgent = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim();
    if (!text || sending) return;

    const userMsg: AgentMsg = { id: `u-${Date.now()}`, role: 'user', content: text };
    const next = [...messages, userMsg];
    setMessages(next);
    if (!textOverride) setInput('');
    setError(null);
    setSending(true);

    try {
      const history = next
        .filter((m) => m.id !== 'init')
        .slice(-10)
        .map((m) => ({ role: m.role, content: m.content }));
      const res = await api.askFounderAgent({
        language,
        visitorName: visitorName.trim() || undefined,
        messages: history.length > 0 ? history : [{ role: 'user', content: text }],
      });
      setMessages((prev) => [
        ...prev,
        { id: `a-${Date.now()}`, role: 'assistant', content: res.reply },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : STRINGS.errors.generic);
    } finally {
      setSending(false);
    }
  };

  const handleInquirySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (visitorName.trim().length < 2 || contact.trim().length < 3 || inquiryNote.trim().length < 3) {
      setError('Apna naam, phone/email aur message sahi bharo.');
      return;
    }
    setInquirySaving(true);
    setError(null);
    try {
      const lastAi = [...messages].reverse().find((m) => m.role === 'assistant')?.content;
      await api.submitFounderInquiry({
        visitorName: visitorName.trim(),
        contact: contact.trim(),
        language,
        message: inquiryNote.trim(),
        aiReply: lastAi?.slice(0, 1400),
      });
      setInquirySuccess(true);
      setInquiryNote('');
      setShowInquiryForm(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : STRINGS.errors.generic);
    } finally {
      setInquirySaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label="Shashwat AI Agent"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-[#aa88ff]/35 bg-[#0e1024] shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#141735] px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-[#5b5bff] to-[#aa88ff] text-white shadow-lg">
              <Bot className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-white">Shashwat Singh Tomar · AI Agent</h2>
              <p className="font-mono-ui text-[11px] text-[#aa88ff]">
                {STRINGS.credits.group} · {STRINGS.credits.mobileLabel}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              aria-label="Agent language"
              className="rounded-xl border border-white/15 bg-black/40 px-2.5 py-1.5 text-xs text-white focus:border-[#aa88ff] focus:outline-none"
            >
              {SUPPORTED_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code} className="bg-[#0e1024]">
                  {l.nativeLabel} ({l.label})
                </option>
              ))}
            </select>

            <a
              href={STRINGS.credits.mobileTel}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/20 px-3 py-1.5 text-xs font-semibold text-emerald-200 border border-emerald-400/35 hover:bg-emerald-500/30"
            >
              <PhoneCall className="h-3.5 w-3.5" />
              <span>Call Direct</span>
            </a>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="rounded-xl bg-white/10 p-2 text-slate-300 hover:bg-white/20"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Quick Prompts & Callback Trigger */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-black/25 px-4 py-2.5">
          <div className="flex flex-wrap gap-1.5">
            {[
              'π Group of Industries ke baare me batao',
              'School / Collaboration inquiry',
              'Shashwat Sir ko message bhejna hai',
            ].map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => void sendToAgent(chip)}
                className="rounded-xl border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/10"
              >
                {chip}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setShowInquiryForm((v) => !v)}
            className="inline-flex items-center gap-1 rounded-xl bg-[#aa88ff]/20 px-3 py-1 text-[11px] font-bold text-[#dcd0ff] border border-[#aa88ff]/40 hover:bg-[#aa88ff]/30"
          >
            <Sparkles className="h-3 w-3" />
            <span>{showInquiryForm ? 'Hide Callback Form' : 'Send Callback Request'}</span>
          </button>
        </div>

        {/* Optional Callback Form */}
        {showInquiryForm && (
          <form onSubmit={handleInquirySubmit} className="space-y-2.5 border-b border-white/10 bg-[#121633] p-4">
            <div className="grid gap-2 sm:grid-cols-2">
              <input
                type="text"
                value={visitorName}
                onChange={(e) => setVisitorName(e.target.value)}
                placeholder="Tumhara naam"
                maxLength={60}
                className="rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-xs text-white focus:border-[#aa88ff] focus:outline-none"
              />
              <input
                type="text"
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                placeholder="Phone number ya email"
                maxLength={100}
                className="rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-xs text-white focus:border-[#aa88ff] focus:outline-none"
              />
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={inquiryNote}
                onChange={(e) => setInquiryNote(e.target.value)}
                placeholder="Shashwat Sir ke liye apna message likho..."
                maxLength={1000}
                className="flex-1 rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-xs text-white focus:border-[#aa88ff] focus:outline-none"
              />
              <button
                type="submit"
                disabled={inquirySaving}
                className="rounded-xl bg-[#5b5bff] px-4 py-2 text-xs font-bold text-white hover:bg-[#4949e0] disabled:opacity-60"
              >
                {inquirySaving ? 'Saving...' : 'Send to Admin'}
              </button>
            </div>
          </form>
        )}

        {inquirySuccess && (
          <div className="flex items-center gap-2 border-b border-emerald-400/20 bg-emerald-500/15 px-4 py-2.5 text-xs text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>Tumhara callback message Shashwat ke Admin Control Centre me save ho gaya hai!</span>
          </div>
        )}

        {/* Messages */}
        <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto p-4">
          {messages.map((m) => (
            <div key={m.id} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'bg-[#5b5bff] text-white'
                    : 'border border-white/10 bg-[#171b38] text-slate-100'
                }`}
              >
                {m.content}
              </div>
              {m.role === 'assistant' && (
                <button
                  type="button"
                  onClick={() => void speakNatural(m.content, language, true, 'Charon')}
                  className="mt-1 inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] text-[#dcd0ff] hover:bg-white/10"
                >
                  <Volume2 className="h-3 w-3" />
                  <span>Suno</span>
                </button>
              )}
            </div>
          ))}
          {sending && (
            <div className="inline-flex rounded-2xl border border-[#aa88ff]/30 bg-[#171b38] px-3.5 py-2 text-xs text-[#dcd0ff]">
              Shashwat AI Agent soch raha hai...
            </div>
          )}
        </div>

        {error && (
          <div className="mx-4 mb-2 rounded-xl border border-rose-400/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-100">
            {error}
          </div>
        )}

        {/* Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendToAgent();
          }}
          className="flex items-center gap-2 border-t border-white/10 bg-[#141735] p-3"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Shashwat AI Agent se kuch bhi poocho..."
            maxLength={1200}
            className="min-w-0 flex-1 rounded-2xl border border-white/15 bg-black/40 px-4 py-2.5 text-xs text-white placeholder:text-slate-400 focus:border-[#aa88ff] focus:outline-none"
          />
          <button
            type="submit"
            disabled={sending}
            className="inline-flex items-center gap-1.5 rounded-2xl bg-[#5b5bff] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#4949e0] disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            <span>Bhejo</span>
          </button>
        </form>
      </div>
    </div>
  );
};
