import React, { useEffect, useState } from 'react';
import { ExternalLink, Newspaper, RefreshCw, Sparkles, Volume2 } from 'lucide-react';
import { api } from '../api/client';
import { SUPPORTED_LANGUAGES } from '../constants/languages';
import { STRINGS } from '../strings';
import type { NewsCategory, NewsItem } from '../types';
import { speakNatural, stopSpeaking } from '../utils/voice';

interface InspirationNewsProps {
  defaultLanguage?: string;
  onAskPi: (question: string) => void;
}

const CATEGORIES: NewsCategory[] = ['All', 'AI', 'Space', 'Science', 'Maths', 'Youth'];

export const InspirationNews: React.FC<InspirationNewsProps> = ({
  defaultLanguage = 'hinglish',
  onAskPi,
}) => {
  const [language, setLanguage] = useState(defaultLanguage);
  const [category, setCategory] = useState<NewsCategory>('All');
  const [items, setItems] = useState<NewsItem[]>([]);
  const [grounded, setGrounded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadNews = async (lang: string, force = false) => {
    setError(null);
    if (force) setRefreshing(true);
    else setLoading(true);
    try {
      const res = force ? await api.refreshNews(lang) : await api.getNews(lang);
      setItems(res.items);
      setGrounded(res.grounded);
    } catch (err) {
      setError(err instanceof Error ? err.message : STRINGS.errors.generic);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void loadNews(language, false);
    return () => {
      stopSpeaking();
    };
  }, [language]);

  const filtered = category === 'All' ? items : items.filter((item) => item.category === category);

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 pb-24">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-white/12 bg-[#12152e] p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#5b5bff] to-[#aa88ff] text-white">
            <Newspaper className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-xl font-extrabold text-white">Air & AI Inspiration Wire</h2>
            <p className="text-xs text-slate-300">
              AI, Space (ISRO/NASA), Science, Maths & Young Achievers — har story padhai ko mission banati hai
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            aria-label="News language"
            className="rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-xs text-white focus:border-[#aa88ff] focus:outline-none"
          >
            {SUPPORTED_LANGUAGES.map((l) => (
              <option key={l.code} value={l.code} className="bg-[#12152e]">
                {l.nativeLabel} ({l.label})
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={refreshing}
            onClick={() => void loadNews(language, true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#5b5bff] px-4 py-2 text-xs font-bold text-white hover:bg-[#4949e0] disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Refreshing...' : 'Live Refresh'}</span>
          </button>
        </div>
      </div>

      {/* Category Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                category === cat
                  ? 'bg-[#aa88ff] text-black'
                  : 'border border-white/10 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
        <span className="font-mono-ui text-[11px] text-slate-400">
          {grounded ? 'Live Google Search Grounded' : 'Curated STEM Inspiration'}
        </span>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-400/40 bg-rose-500/15 px-4 py-3 text-xs text-rose-100">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-48 animate-pulse rounded-3xl border border-white/10 bg-[#12152e]/60" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-3xl border border-white/10 bg-[#12152e] p-8 text-center text-sm text-slate-300">
          Is category me abhi stories load nahi hui. &quot;All&quot; select karo ya Live Refresh dabao.
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map((item) => (
            <article
              key={item.id}
              className="flex flex-col justify-between rounded-3xl border border-white/12 bg-[#12152e] p-5 transition hover:border-[#aa88ff]/50"
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="rounded-lg bg-[#5b5bff]/25 px-2.5 py-1 font-mono-ui font-bold text-[#dcd0ff]">
                    {item.category}
                  </span>
                  <span className="font-mono-ui text-slate-400">{item.publishedLabel}</span>
                </div>
                <h3 className="mt-3 text-base font-bold leading-snug text-white">{item.title}</h3>
                <p className="mt-2 text-xs leading-relaxed text-slate-300">{item.summary}</p>
                <div className="mt-3 rounded-2xl border border-[#aa88ff]/25 bg-black/30 p-3 text-xs text-[#dcd0ff]">
                  <span className="font-bold text-[#aa88ff]">Why it inspires: </span>
                  {item.whyInspiring}
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void speakNatural(`${item.title}. ${item.summary} ${item.whyInspiring}`, language, true)
                    }
                    className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/10"
                  >
                    <Volume2 className="h-3.5 w-3.5 text-[#aa88ff]" />
                    <span>Suno</span>
                  </button>
                  {item.sourceUrl && (
                    <a
                      href={item.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-slate-300 hover:text-white"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span className="max-w-[130px] truncate">{item.sourceTitle || 'Source'}</span>
                    </a>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() =>
                    onAskPi(
                      `Is news ke science/maths concept ko simple bhasha me samjhao: "${item.title}" — ${item.summary}`,
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-xl bg-[#5b5bff] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#4949e0]"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Ask Pi →</span>
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
};
