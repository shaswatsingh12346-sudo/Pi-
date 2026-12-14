import React, { useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  BookOpen,
  Calculator,
  CheckCircle2,
  ClipboardCheck,
  Cuboid,
  Megaphone,
  Mic,
  MicOff,
  NotebookPen,
  Sparkles,
  UserCircle2,
  Video,
} from 'lucide-react';
import { getLanguageConfig } from '../constants/languages';
import { STRINGS } from '../strings';
import type { Chapter, DashboardPayload, Student, StudentClass, Subject, VideoItem } from '../types';
import { getSpeechRecognitionCtor, interpretVoiceCommand, speakBrowser } from '../utils/voice';
import { PiLogo } from './PiLogo';

interface HomeProps {
  student: Student;
  chapters: Chapter[];
  videos: Record<string, VideoItem[]>;
  labLinks: Record<string, string[]>;
  dashboard: DashboardPayload | null;
  announcement?: string;
  enableNotebook?: boolean;
  enableAiNews?: boolean;
  onOpenChat: (chapter?: Chapter, initialQuestion?: string) => void;
  onStartTest: (chapter: Chapter) => void;
  onOpenVideos: (chapter: Chapter) => void;
  onOpenLab: (figureId?: string) => void;
  onOpenCalculator: (initialExpr?: string) => void;
  onOpenDashboard: () => void;
  onOpenCertificate: () => void;
  onOpenNotebook?: () => void;
  onOpenNews?: () => void;
  onOpenProfile?: () => void;
}

export const Home: React.FC<HomeProps> = ({
  student,
  chapters,
  videos,
  labLinks,
  dashboard,
  announcement,
  enableNotebook = true,
  enableAiNews = true,
  onOpenChat,
  onStartTest,
  onOpenVideos,
  onOpenLab,
  onOpenCalculator,
  onOpenDashboard,
  onOpenCertificate,
  onOpenNotebook,
  onOpenNews,
  onOpenProfile,
}) => {
  const [selectedClass, setSelectedClass] = useState<StudentClass>(student.class);
  const [selectedSubject, setSelectedSubject] = useState<Subject>('Maths');
  const [listening, setListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const langCode = student.preferredLanguage || 'hinglish';
  const langConfig = getLanguageConfig(langCode);

  const filteredChapters = useMemo(
    () =>
      chapters.filter(
        (c) => c.class === selectedClass && c.subject === selectedSubject,
      ),
    [chapters, selectedClass, selectedSubject],
  );

  const completionMap = useMemo(() => {
    const map = new Map<string, { completed: boolean; bestPercentage: number }>();
    for (const cp of dashboard?.chapterProgress ?? []) {
      map.set(cp.chapterId, { completed: cp.completed, bestPercentage: cp.bestPercentage });
    }
    return map;
  }, [dashboard]);

  const handleHeroMic = () => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setVoiceNote(STRINGS.errors.voiceUnsupported);
      return;
    }
    setVoiceNote(null);
    const rec = new Ctor();
    rec.lang = langConfig.speechLocale;
    rec.continuous = false;
    rec.interimResults = false;
    setListening(true);

    rec.onresult = (ev) => {
      const transcript = ev.results[0]?.[0]?.transcript?.trim() ?? '';
      setListening(false);
      if (!transcript) return;
      const action = interpretVoiceCommand(transcript);
      if (action.type === 'open_lab') {
        speakBrowser('Geometry Lab khol rahi hu!', langCode);
        onOpenLab(action.figureId);
      } else if (action.type === 'open_calc') {
        speakBrowser('Calculator me likh diya hai!', langCode);
        onOpenCalculator(action.expression);
      } else {
        onOpenChat(undefined, action.question);
      }
    };

    rec.onerror = () => {
      setListening(false);
      setVoiceNote(STRINGS.errors.micDenied);
    };
    rec.onend = () => setListening(false);
    try {
      rec.start();
    } catch {
      setListening(false);
    }
  };

  return (
    <div className="relative z-10 mx-auto max-w-6xl px-4 pb-24 pt-6 md:px-8 md:pb-12">
      {announcement && announcement.trim().length > 0 && (
        <div className="mb-6 flex items-center gap-3 rounded-2xl border border-[#aa88ff]/40 bg-[#141736]/90 px-4 py-3 text-xs text-slate-100 backdrop-blur-md">
          <Megaphone className="h-4 w-4 shrink-0 text-[#aa88ff]" />
          <p className="leading-relaxed">{announcement}</p>
        </div>
      )}

      {/* Top-Right Round Counter + Hero Right Column / Left Scrollable Chapter Column */}
      <div className="mb-8 flex flex-wrap items-start justify-between gap-6">
        <div className="max-w-2xl">
          <div className="mb-3 flex items-center gap-3">
            <PiLogo size={48} />
            <div>
              <span className="font-mono-ui text-xs uppercase tracking-widest text-[#aa88ff]">
                {STRINGS.brand.subtitle} · Class {student.class} · {langConfig.nativeLabel}
              </span>
              <div className="text-sm text-slate-300">Namaste, {student.name}</div>
            </div>
          </div>
          <h1 className="plus-lighter-glow text-balance text-3xl font-extrabold tracking-tight text-white md:text-5xl">
            {STRINGS.home.heroTitle}
          </h1>
          <p className="mt-3 max-w-xl text-sm text-slate-300 md:text-base">
            {STRINGS.brand.tagline}
          </p>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleHeroMic}
              className={`inline-flex items-center gap-3 rounded-2xl px-6 py-4 text-sm font-bold text-white shadow-lg transition ${
                listening
                  ? 'bg-rose-600 ring-2 ring-rose-300'
                  : 'bg-gradient-to-r from-[#5b5bff] to-[#aa88ff] hover:brightness-110'
              }`}
            >
              {listening ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
              <span>{listening ? STRINGS.home.listening : STRINGS.home.micPrompt}</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenChat()}
              className="rounded-2xl border border-white/20 bg-white/10 px-5 py-4 text-sm font-semibold text-white backdrop-blur-sm transition hover:bg-white/15"
            >
              Type karke poocho →
            </button>
          </div>
          {voiceNote && <p className="mt-2 text-xs text-rose-300">{voiceNote}</p>}
        </div>

        {/* Round Counter Top-Right (from design base) */}
        <div className="flex flex-col items-end">
          <div className="flex h-24 w-24 flex-col items-center justify-center rounded-full border border-[#aa88ff]/50 bg-black/70 text-center backdrop-blur-md">
            <span className="font-mono-ui text-xl font-bold text-white tabular-nums">
              {dashboard?.overallPercent ?? 0}%
            </span>
            <span className="font-mono-ui text-[10px] uppercase tracking-wider text-[#aa88ff]">
              Score
            </span>
          </div>
          <span className="mt-2 font-mono-ui text-[11px] text-slate-400">
            {dashboard ? `${dashboard.chaptersCompleted}/${dashboard.chaptersTotal} Pass` : 'NCERT 6–10'}
          </span>
        </div>
      </div>

      {/* Main Split: Left Scrollable Chapter Column + Right Quick Tools & Info Column */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Class/Subject Filter + Chapter Cards */}
        <section className="lg:col-span-8">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-white/15 bg-black/75 p-4 backdrop-blur-md">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={STRINGS.home.classLabel}>
              {([6, 7, 8, 9, 10] as StudentClass[]).map((cls) => (
                <button
                  key={cls}
                  type="button"
                  onClick={() => setSelectedClass(cls)}
                  className={`rounded-xl px-3.5 py-2 font-mono-ui text-xs font-semibold transition ${
                    selectedClass === cls
                      ? 'bg-[#5b5bff] text-white'
                      : 'bg-white/5 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  Class {cls}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5 rounded-xl bg-white/5 p-1" role="group" aria-label={STRINGS.home.subjectLabel}>
              {(['Maths', 'Science'] as Subject[]).map((sub) => (
                <button
                  key={sub}
                  type="button"
                  onClick={() => setSelectedSubject(sub)}
                  className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
                    selectedSubject === sub
                      ? 'bg-[#aa88ff] text-black'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {sub}
                </button>
              ))}
            </div>
          </div>

          <div className="max-h-[640px] space-y-3 overflow-y-auto pr-1">
            {filteredChapters.map((ch) => {
              const status = completionMap.get(ch.id);
              const chapterVideos = videos[ch.id] ?? [];
              const linkedFigs = labLinks[ch.id] ?? [];
              return (
                <article
                  key={ch.id}
                  className="rounded-3xl border border-white/12 bg-[#0d1025]/92 p-4 backdrop-blur-md transition hover:border-[#aa88ff]/50"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="flex items-start gap-3.5">
                      <div
                        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-2xl shadow-md"
                        style={{
                          background: `linear-gradient(135deg, ${ch.gradient[0]}, ${ch.gradient[1]})`,
                        }}
                        aria-hidden="true"
                      >
                        {ch.emoji}
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                          <span className="font-mono-ui">
                            Class {ch.class} · {ch.subject} · Ch {ch.number}
                          </span>
                          {status?.completed && (
                            <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              {STRINGS.home.completedBadge} ({status.bestPercentage}%)
                            </span>
                          )}
                          {!status?.completed && status && status.bestPercentage > 0 && (
                            <span className="text-amber-300">Best: {status.bestPercentage}%</span>
                          )}
                        </div>
                        <h2 className="mt-0.5 text-base font-bold text-white">{ch.title}</h2>
                        <p className="mt-1 text-xs text-slate-400">{ch.topics.join(' · ')}</p>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenChat(ch)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#5b5bff] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#4949e0]"
                    >
                      <BookOpen className="h-3.5 w-3.5" />
                      <span>{STRINGS.home.padho}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onStartTest(ch)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#aa88ff]/20 px-3.5 py-2 text-xs font-semibold text-[#dcd0ff] border border-[#aa88ff]/40 transition hover:bg-[#aa88ff]/30"
                    >
                      <ClipboardCheck className="h-3.5 w-3.5" />
                      <span>{STRINGS.home.mockTest}</span>
                    </button>

                    <button
                      type="button"
                      disabled={chapterVideos.length === 0}
                      onClick={() => onOpenVideos(ch)}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                        chapterVideos.length > 0
                          ? 'bg-white/10 text-white hover:bg-white/15'
                          : 'cursor-not-allowed bg-white/5 text-slate-500'
                      }`}
                    >
                      <Video className="h-3.5 w-3.5" />
                      <span>
                        🎥{' '}
                        {chapterVideos.length > 0
                          ? `${STRINGS.home.practicalVideos} (${chapterVideos.length})`
                          : STRINGS.home.comingSoon}
                      </span>
                    </button>

                    {linkedFigs.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onOpenLab(linkedFigs[0])}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/15"
                      >
                        <Cuboid className="h-3.5 w-3.5 text-[#aa88ff]" />
                        <span>🧊 {STRINGS.home.openInLab}</span>
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* Right: Interactive Tools Column */}
        <aside className="space-y-4 lg:col-span-4">
          <div className="font-mono-ui text-xs uppercase tracking-widest text-[#aa88ff]">
            {STRINGS.home.quickToolsTitle}
          </div>

          {enableNotebook && onOpenNotebook && (
            <button
              type="button"
              onClick={onOpenNotebook}
              className="w-full rounded-3xl border border-[#aa88ff]/35 bg-gradient-to-br from-[#161a3b]/95 to-[#0c0e22]/95 p-5 text-left backdrop-blur-md transition hover:border-[#aa88ff]"
            >
              <div className="mb-2 flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-[#5b5bff] to-[#aa88ff] text-white">
                  <NotebookPen className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-base font-bold text-white">π Crater Notebook</div>
                  <div className="font-mono-ui text-[10px] uppercase tracking-wider text-[#aa88ff]">
                    Hand Gesture Copy
                  </div>
                </div>
              </div>
              <p className="text-xs leading-relaxed text-slate-300">
                Real spiral copy jisme π crater cover hai — haath ke gestures ya pen se notes likho aur Pi se check karao.
              </p>
            </button>
          )}

          {enableAiNews && onOpenNews && (
            <button
              type="button"
              onClick={onOpenNews}
              className="w-full rounded-3xl border border-white/15 bg-[#121530]/92 p-5 text-left backdrop-blur-md transition hover:border-[#aa88ff]"
            >
              <div className="mb-2 flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-500/20 text-emerald-300">
                  <Sparkles className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-base font-bold text-white">Air & AI Inspiration News</div>
                  <div className="font-mono-ui text-[10px] uppercase tracking-wider text-emerald-300">
                    ISRO · AI · Science
                  </div>
                </div>
              </div>
              <p className="text-xs leading-relaxed text-slate-300">
                Live motivational news aur discoveries 15 languages me suno aur padho.
              </p>
            </button>
          )}

          <button
            type="button"
            onClick={() => onOpenLab()}
            className="w-full rounded-3xl border border-white/15 bg-[#121530]/92 p-5 text-left backdrop-blur-md transition hover:border-[#aa88ff]"
          >
            <div className="mb-2 flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#5b5bff] text-xl">
                🧊
              </div>
              <div className="text-base font-bold text-white">{STRINGS.home.labCardTitle}</div>
            </div>
            <p className="text-xs leading-relaxed text-slate-300">{STRINGS.home.labCardDesc}</p>
          </button>

          <button
            type="button"
            onClick={() => onOpenCalculator()}
            className="w-full rounded-3xl border border-white/15 bg-[#121530]/92 p-5 text-left backdrop-blur-md transition hover:border-[#aa88ff]"
          >
            <div className="mb-2 flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#aa88ff] text-xl text-black">
                <Calculator className="h-5 w-5" />
              </div>
              <div className="text-base font-bold text-white">{STRINGS.home.calcCardTitle}</div>
            </div>
            <p className="text-xs leading-relaxed text-slate-300">{STRINGS.home.calcCardDesc}</p>
          </button>

          <button
            type="button"
            onClick={onOpenDashboard}
            className="w-full rounded-3xl border border-white/15 bg-[#121530]/92 p-5 text-left backdrop-blur-md transition hover:border-[#aa88ff]"
          >
            <div className="mb-2 flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-500/30 text-[#aa88ff]">
                <BarChart3 className="h-5 w-5" />
              </div>
              <div className="text-base font-bold text-white">{STRINGS.home.dashCardTitle}</div>
            </div>
            <p className="text-xs leading-relaxed text-slate-300">{STRINGS.home.dashCardDesc}</p>
          </button>

          <button
            type="button"
            onClick={onOpenCertificate}
            className="w-full rounded-3xl border border-white/15 bg-[#121530]/92 p-5 text-left backdrop-blur-md transition hover:border-[#aa88ff]"
          >
            <div className="mb-2 flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-purple-500/30 text-[#dcd0ff]">
                <Award className="h-5 w-5" />
              </div>
              <div className="text-base font-bold text-white">{STRINGS.home.certCardTitle}</div>
            </div>
            <p className="text-xs leading-relaxed text-slate-300">{STRINGS.home.certCardDesc}</p>
          </button>

          {onOpenProfile && (
            <button
              type="button"
              onClick={onOpenProfile}
              className="w-full rounded-3xl border border-white/15 bg-[#121530]/92 p-5 text-left backdrop-blur-md transition hover:border-[#aa88ff]"
            >
              <div className="mb-2 flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-cyan-500/20 text-cyan-300">
                  <UserCircle2 className="h-5 w-5" />
                </div>
                <div className="text-base font-bold text-white">My Student Profile</div>
              </div>
              <p className="text-xs leading-relaxed text-slate-300">
                15 languages chuno, daily goal set karo, badges dekho ya apna study data export karo.
              </p>
            </button>
          )}
        </aside>
      </div>
    </div>
  );
};
