import React, { useEffect, useState } from 'react';
import { Mic, MicOff, ArrowRight, ShieldCheck, Trash2, LogIn } from 'lucide-react';
import { api, setAuthToken } from '../api/client';
import {
  type User,
  auth,
  firebaseReady,
  googleProvider,
  signInWithPopup,
  signOut,
} from '../firebase';
import { deleteStudentFromFirestore, syncStudentToFirestore } from '../services/firebaseDb';
import { STRINGS } from '../strings';
import type { DashboardPayload, Student, StudentClass } from '../types';
import { getSpeechRecognitionCtor, speakHinglish } from '../utils/voice';
import { AnalyticsCharts } from './AnalyticsCharts';
import { PiLogo } from './PiLogo';

interface OnboardingProps {
  existingStudent: Student | null;
  preAuthedFirebaseUser?: User | null;
  firebaseEnabled: boolean;
  onComplete: (student: Student, token: string, dashboard: DashboardPayload) => void;
  onDeleted: () => void;
}

function toSafeRomanName(raw: string): string {
  const cleaned = raw.replace(/[^A-Za-z0-9 .,'-]/g, ' ').trim().replace(/\s+/g, ' ').slice(0, 60);
  return cleaned.length >= 2 ? cleaned : '';
}

export const Onboarding: React.FC<OnboardingProps> = ({
  existingStudent,
  preAuthedFirebaseUser = null,
  firebaseEnabled,
  onComplete,
  onDeleted,
}) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(preAuthedFirebaseUser);
  const [step, setStep] = useState<'name' | 'class' | 'school'>(() =>
    preAuthedFirebaseUser ? 'class' : 'name',
  );
  const [name, setName] = useState(
    existingStudent?.name ??
      (preAuthedFirebaseUser?.displayName ? toSafeRomanName(preAuthedFirebaseUser.displayName) : ''),
  );
  const [studentClass, setStudentClass] = useState<StudentClass>(existingStudent?.class ?? 10);
  const [school, setSchool] = useState(existingStudent?.school ?? '');
  const [whatsappNumber, setWhatsappNumber] = useState(existingStudent?.whatsappNumber ?? '');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Live animated preview chart state right after name is entered
  const [previewPhase, setPreviewPhase] = useState(0);

  useEffect(() => {
    if (preAuthedFirebaseUser && !firebaseUser) {
      setFirebaseUser(preAuthedFirebaseUser);
      if (!name && preAuthedFirebaseUser.displayName) {
        setName(toSafeRomanName(preAuthedFirebaseUser.displayName));
      }
      setStep((s) => (s === 'name' ? 'class' : s));
    }
  }, [preAuthedFirebaseUser, firebaseUser, name]);

  useEffect(() => {
    speakHinglish(STRINGS.onboarding.askName);
  }, []);

  useEffect(() => {
    if (step === 'class') {
      const t = setTimeout(() => setPreviewPhase(1), 220);
      return () => clearTimeout(t);
    }
    if (step === 'school') {
      const t = setTimeout(() => setPreviewPhase(2), 220);
      return () => clearTimeout(t);
    }
  }, [step]);

  const handleVoiceInput = (target: 'name' | 'school') => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setError(STRINGS.errors.voiceUnsupported);
      return;
    }
    setError(null);
    const rec = new Ctor();
    rec.lang = 'hi-IN';
    rec.continuous = false;
    rec.interimResults = false;
    setListening(true);
    rec.onresult = (ev) => {
      const txt = ev.results[0]?.[0]?.transcript?.trim() ?? '';
      if (txt) {
        if (target === 'name') setName(txt);
        else setSchool(txt);
      }
      setListening(false);
    };
    rec.onerror = () => {
      setListening(false);
      setError(STRINGS.errors.micDenied);
    };
    rec.onend = () => setListening(false);
    try {
      rec.start();
    } catch {
      setListening(false);
    }
  };

  const handleGoogleSignIn = async () => {
    if (!auth || !firebaseReady) {
      setError('Firebase sign-in abhi configure nahi hai.');
      return;
    }
    setGoogleLoading(true);
    setError(null);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      if (!cred.user.emailVerified) {
        await signOut(auth);
        setError('Verified Google account se sign in karna zaroori hai.');
        return;
      }
      setFirebaseUser(cred.user);
      const safe = toSafeRomanName(cred.user.displayName || cred.user.email?.split('@')[0] || '');
      if (safe) setName(safe);
      setStep('class');
      speakHinglish(STRINGS.onboarding.askClass);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google Sign-In complete nahi ho paya.');
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleNameNext = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = name.trim();
    if (cleaned.length < 2) {
      setError('Apna sahi naam likho (kam se kam 2 letters).');
      return;
    }
    setError(null);
    setStep('class');
    speakHinglish(STRINGS.onboarding.askClass);
  };

  const handleClassSelect = (cls: StudentClass) => {
    setStudentClass(cls);
    setError(null);
    setStep('school');
    speakHinglish(STRINGS.onboarding.askSchool);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedSchool = school.trim();
    if (cleanedSchool.length < 2) {
      setError('Apne school ka naam likho.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const trimmedPhone = whatsappNumber.trim();
      let authRes: { token: string; student: Student };
      if (firebaseUser) {
        const idToken = await firebaseUser.getIdToken();
        const safeName = toSafeRomanName(name.trim());
        authRes = await api.firebaseLogin({
          idToken,
          class: studentClass,
          school: cleanedSchool,
          ...(safeName ? { nameOverride: safeName } : {}),
          ...(trimmedPhone ? { whatsappNumber: trimmedPhone } : {}),
        });
        syncStudentToFirestore(
          firebaseUser,
          studentClass,
          cleanedSchool,
          safeName || authRes.student.name,
          authRes.student.whatsappNumber
            ? { whatsappNumber: authRes.student.whatsappNumber }
            : undefined,
        ).catch(() => {});
      } else {
        authRes = await api.login({
          name: name.trim(),
          class: studentClass,
          school: cleanedSchool,
          ...(trimmedPhone ? { whatsappNumber: trimmedPhone } : {}),
        });
      }

      setAuthToken(authRes.token);
      const dash = await api.getDashboard();
      onComplete(authRes.student, authRes.token, dash);
    } catch (err) {
      setError(err instanceof Error ? err.message : STRINGS.errors.generic);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteMe = async () => {
    setLoading(true);
    setError(null);
    try {
      if (auth?.currentUser) {
        await deleteStudentFromFirestore(auth.currentUser.uid).catch(() => {});
        await signOut(auth).catch(() => {});
      }
      await api.deleteMe();
      setConfirmDelete(false);
      onDeleted();
    } catch (err) {
      setError(err instanceof Error ? err.message : STRINGS.errors.generic);
    } finally {
      setLoading(false);
    }
  };

  const initial = (name.trim()[0] || 'π').toUpperCase();

  // Animated 0% starter dashboard preview once name is entered
  const previewDash: DashboardPayload = {
    student: {
      id: 'preview',
      name: name.trim() || 'Student',
      class: studentClass,
      school: school.trim() || 'Tumhara School',
      createdAt: new Date().toISOString(),
      lastActiveAt: new Date().toISOString(),
    },
    overallPercent: 0,
    subjectPercentages: { Maths: 0, Science: 0 },
    chaptersCompleted: 0,
    chaptersTotal: studentClass === 10 ? 27 : 22,
    chapterProgress: [],
    strongTopics: [],
    weakTopics: [],
    scoreTrend: [],
    timeSpent: { totalMinutes: 0, mathsMinutes: 0, scienceMinutes: 0, labMinutes: 0, calcMinutes: 0 },
    videosWatched: 0,
    figuresExplored: 0,
    figuresTotal: 42,
    radarMetrics: [
      { label: 'Maths', value: 0 },
      { label: 'Science', value: 0 },
      { label: 'Syllabus', value: 0 },
      { label: '3D Lab', value: 0 },
      { label: 'Speed', value: 0 },
    ],
  };

  return (
    <div className="relative z-10 mx-auto flex min-h-[calc(100vh-72px)] max-w-6xl flex-col justify-center px-4 py-8 md:px-8">
      <div className="grid items-center gap-8 lg:grid-cols-12">
        {/* Left: Pi Chat Bubble & Step Form */}
        <div className="lg:col-span-6">
          <div className="rounded-3xl border border-white/15 bg-black/70 p-6 shadow-2xl backdrop-blur-md md:p-8">
            <div className="mb-6 flex items-center gap-3">
              <PiLogo size={44} />
              <div>
                <h1 className="plus-lighter-glow text-2xl font-bold tracking-tight text-white">
                  {STRINGS.brand.name}
                </h1>
                <p className="font-mono-ui text-xs uppercase tracking-widest text-[#aa88ff]">
                  {STRINGS.brand.subtitle}
                </p>
              </div>
            </div>

            {/* Pi Speech Bubble */}
            <div className="mb-6 rounded-2xl border border-[#5b5bff]/40 bg-[#5b5bff]/15 px-4 py-3.5 text-sm text-white">
              <span className="font-semibold text-[#dcd0ff]">π Pi: </span>
              {step === 'name' && STRINGS.onboarding.askName}
              {step === 'class' && `Badhiya ${name.trim()}! ${STRINGS.onboarding.askClass}`}
              {step === 'school' && `Class ${studentClass} set! ${STRINGS.onboarding.askSchool}`}
            </div>

            {error && (
              <div
                role="alert"
                className="mb-4 rounded-xl border border-rose-400/40 bg-rose-500/15 px-4 py-2.5 text-xs text-rose-100"
              >
                {error}
              </div>
            )}

            {firebaseUser && (
              <div className="mb-4 flex items-center justify-between gap-2 rounded-2xl border border-emerald-400/30 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-200">
                <span className="truncate">
                  Firebase Cloud Sync: <strong>{firebaseUser.email || firebaseUser.displayName}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (auth) void signOut(auth);
                    setFirebaseUser(null);
                    setStep('name');
                  }}
                  className="shrink-0 text-[11px] text-slate-300 underline hover:text-white"
                >
                  Change
                </button>
              </div>
            )}

            {step === 'name' && (
              <div className="space-y-4">
                <form onSubmit={handleNameNext} className="space-y-4">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder={STRINGS.onboarding.namePlaceholder}
                      aria-label={STRINGS.onboarding.askName}
                      maxLength={60}
                      autoFocus
                      className="w-full rounded-2xl border border-white/15 bg-[#0e1022] px-4 py-3.5 text-sm text-white placeholder:text-slate-400 focus:border-[#aa88ff] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => handleVoiceInput('name')}
                      aria-label={STRINGS.onboarding.speakNameHint}
                      className={`flex shrink-0 items-center justify-center rounded-2xl border px-4 transition-colors ${
                        listening
                          ? 'border-rose-400 bg-rose-500/20 text-rose-200'
                          : 'border-white/15 bg-white/5 text-[#aa88ff] hover:bg-white/10'
                      }`}
                    >
                      {listening ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
                    </button>
                  </div>
                  <button
                    type="submit"
                    className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#5b5bff] px-5 py-3.5 text-sm font-semibold text-white transition hover:bg-[#4b4be8]"
                  >
                    <span>{STRINGS.onboarding.nextBtn}</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </form>

                {(firebaseEnabled || firebaseReady) && firebaseReady && !firebaseUser && (
                  <>
                    <div className="flex items-center gap-3 text-[11px] text-slate-400">
                      <div className="h-px flex-1 bg-white/10" />
                      <span>ya cloud sync ke saath</span>
                      <div className="h-px flex-1 bg-white/10" />
                    </div>
                    <button
                      type="button"
                      disabled={googleLoading}
                      onClick={() => void handleGoogleSignIn()}
                      className="flex w-full items-center justify-center gap-2 rounded-2xl border border-white/20 bg-white/10 px-5 py-3 text-xs font-semibold text-white transition hover:bg-white/15 disabled:opacity-60"
                    >
                      <LogIn className="h-4 w-4 text-[#aa88ff]" />
                      <span>
                        {googleLoading
                          ? 'Google se connect ho raha hai...'
                          : 'Sign in with Google (Firebase + Cloud Sync)'}
                      </span>
                    </button>
                  </>
                )}
              </div>
            )}

            {step === 'class' && (
              <div className="space-y-4">
                <div className="grid grid-cols-5 gap-2.5">
                  {([6, 7, 8, 9, 10] as StudentClass[]).map((cls) => (
                    <button
                      key={cls}
                      type="button"
                      onClick={() => handleClassSelect(cls)}
                      className={`rounded-2xl border py-3.5 text-center font-bold transition ${
                        studentClass === cls
                          ? 'border-[#aa88ff] bg-[#5b5bff] text-white'
                          : 'border-white/15 bg-[#0e1022] text-slate-200 hover:border-[#aa88ff]/60'
                      }`}
                    >
                      <div className="text-[10px] font-normal text-slate-300">Class</div>
                      <div className="text-lg">{cls}</div>
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setStep('name')}
                  className="text-xs text-slate-400 underline-offset-4 hover:text-white hover:underline"
                >
                  ← Naam badlo
                </button>
              </div>
            )}

            {step === 'school' && (
              <form onSubmit={handleLogin} className="space-y-4">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={school}
                    onChange={(e) => setSchool(e.target.value)}
                    placeholder={STRINGS.onboarding.schoolPlaceholder}
                    aria-label={STRINGS.onboarding.askSchool}
                    maxLength={60}
                    autoFocus
                    className="w-full rounded-2xl border border-white/15 bg-[#0e1022] px-4 py-3.5 text-sm text-white placeholder:text-slate-400 focus:border-[#aa88ff] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleVoiceInput('school')}
                    aria-label={STRINGS.onboarding.speakNameHint}
                    className={`flex shrink-0 items-center justify-center rounded-2xl border px-4 transition-colors ${
                      listening
                        ? 'border-rose-400 bg-rose-500/20 text-rose-200'
                        : 'border-white/15 bg-white/5 text-[#aa88ff] hover:bg-white/10'
                    }`}
                  >
                    {listening ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
                  </button>
                </div>

                <div>
                  <input
                    type="tel"
                    value={whatsappNumber}
                    onChange={(e) => setWhatsappNumber(e.target.value)}
                    placeholder="WhatsApp Mobile No. (Optional — test report ke liye, e.g. 9876543210)"
                    aria-label="WhatsApp Mobile Number"
                    maxLength={22}
                    className="w-full rounded-2xl border border-white/15 bg-[#0e1022] px-4 py-3 text-xs text-white placeholder:text-slate-400 focus:border-emerald-400 focus:outline-none"
                  />
                </div>

                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setStep('class')}
                    className="text-xs text-slate-400 underline-offset-4 hover:text-white hover:underline"
                  >
                    ← Class badlo
                  </button>
                  <button
                    type="submit"
                    disabled={loading}
                    className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-[#5b5bff] px-5 py-3.5 text-sm font-semibold text-white transition hover:bg-[#4b4be8] disabled:opacity-60"
                  >
                    <span>{loading ? 'Profile ban rahi hai...' : STRINGS.onboarding.startBtn}</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </form>
            )}

            <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-4 text-xs text-slate-400">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#aa88ff]" />
                <span>{STRINGS.onboarding.privacyNote}</span>
              </div>
              {existingStudent && (
                <div>
                  {!confirmDelete ? (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      className="inline-flex items-center gap-1 text-rose-300 hover:text-rose-200"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>{STRINGS.onboarding.deleteDataBtn}</span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-2">
                      <span className="text-rose-200">Pakka delete karein?</span>
                      <button
                        type="button"
                        onClick={handleDeleteMe}
                        className="rounded-lg bg-rose-600 px-2.5 py-1 text-white"
                      >
                        Haan
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(false)}
                        className="rounded-lg bg-white/10 px-2.5 py-1 text-white"
                      >
                        Nahi
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right: Step-by-step animated profile card & starter graphs */}
        <div className="lg:col-span-6">
          <div
            className={`rounded-3xl border border-white/15 bg-black/65 p-6 backdrop-blur-md transition-all duration-500 ${
              step === 'name' && name.trim().length < 2
                ? 'opacity-45 scale-[0.98]'
                : 'opacity-100 scale-100'
            }`}
          >
            <div className="mb-4 flex items-center justify-between">
              <span className="font-mono-ui text-[11px] uppercase tracking-widest text-[#aa88ff]">
                {STRINGS.onboarding.liveAnalysisTitle}
              </span>
              <span className="font-mono-ui text-xs text-slate-400">
                {previewPhase === 0 ? '01 / PROFILE' : previewPhase === 1 ? '02 / CLASS' : '03 / READY'}
              </span>
            </div>

            <div className="mb-5 flex items-center gap-4 rounded-2xl border border-white/10 bg-[#12152e]/90 p-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#5b5bff] to-[#aa88ff] text-lg font-bold text-white">
                {initial}
              </div>
              <div className="min-w-0">
                <div className="truncate text-base font-bold text-white">
                  {name.trim() || 'Student Name'}
                </div>
                <div className="truncate text-xs text-slate-300">
                  Class {studentClass} · {school.trim() || 'School'}
                </div>
              </div>
            </div>

            <AnalyticsCharts data={previewDash} compact />

            <p className="mt-4 text-xs text-slate-400">{STRINGS.onboarding.emptyGraphHint}</p>
          </div>
        </div>
      </div>
    </div>
  );
};
