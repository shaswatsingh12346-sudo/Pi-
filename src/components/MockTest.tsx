import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Calculator, CheckCircle2, Clock, RotateCcw, XCircle } from 'lucide-react';
import { api } from '../api/client';
import { syncAttemptToFirestore } from '../services/firebaseDb';
import { STRINGS } from '../strings';
import type { AttemptResult, Chapter, Student, TestQuestionPublic } from '../types';
import { WhatsAppReportCard } from './WhatsAppReportCard';

interface MockTestProps {
  student: Student;
  chapter: Chapter;
  calculatorAllowed: boolean;
  onOpenCalculator: () => void;
  onFinished: () => void;
  onBackHome: () => void;
  onStudentUpdated?: (student: Student) => void;
}

interface SavedSessionState {
  sessionId: string;
  chapterId: string;
  expiresAt: string;
  questions: TestQuestionPublic[];
  mcqAnswers: Record<string, number>;
  textAnswers: Record<string, string>;
}

export const MockTest: React.FC<MockTestProps> = ({
  student,
  chapter,
  calculatorAllowed,
  onOpenCalculator,
  onFinished,
  onBackHome,
  onStudentUpdated,
}) => {
  const storageKey = `pi_active_test_${student.id}_${chapter.id}`;
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [sessionId, setSessionId] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [questions, setQuestions] = useState<TestQuestionPublic[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [mcqAnswers, setMcqAnswers] = useState<Record<string, number>>({});
  const [textAnswers, setTextAnswers] = useState<Record<string, string>>({});
  const [secondsLeft, setSecondsLeft] = useState<number>(1200);
  const [result, setResult] = useState<AttemptResult | null>(null);

  const autoSubmittedRef = useRef(false);

  const startNewTest = useCallback(async () => {
    setLoading(true);
    setError(null);
    setResult(null);
    setMcqAnswers({});
    setTextAnswers({});
    setCurrentIdx(0);
    autoSubmittedRef.current = false;
    try {
      const data = await api.startTest(chapter.id);
      setSessionId(data.sessionId);
      setExpiresAt(data.expiresAt);
      setQuestions(data.questions);
      const left = Math.max(0, Math.floor((new Date(data.expiresAt).getTime() - Date.now()) / 1000));
      setSecondsLeft(left);
    } catch (err) {
      setError(err instanceof Error ? err.message : STRINGS.errors.generic);
    } finally {
      setLoading(false);
    }
  }, [chapter.id]);

  // Restore active test session if unexpired, else start new
  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as SavedSessionState;
        if (
          parsed.sessionId &&
          parsed.expiresAt &&
          new Date(parsed.expiresAt).getTime() > Date.now() + 5000 &&
          Array.isArray(parsed.questions) &&
          parsed.questions.length > 0
        ) {
          setSessionId(parsed.sessionId);
          setExpiresAt(parsed.expiresAt);
          setQuestions(parsed.questions);
          setMcqAnswers(parsed.mcqAnswers || {});
          setTextAnswers(parsed.textAnswers || {});
          setSecondsLeft(
            Math.max(0, Math.floor((new Date(parsed.expiresAt).getTime() - Date.now()) / 1000)),
          );
          setLoading(false);
          return;
        }
      }
    } catch {
      // ignore storage errors
    }
    void startNewTest();
  }, [storageKey, startNewTest]);

  // Autosave answers locally
  useEffect(() => {
    if (!sessionId || !expiresAt || result) return;
    try {
      const payload: SavedSessionState = {
        sessionId,
        chapterId: chapter.id,
        expiresAt,
        questions,
        mcqAnswers,
        textAnswers,
      };
      localStorage.setItem(storageKey, JSON.stringify(payload));
    } catch {
      // ignore
    }
  }, [sessionId, expiresAt, chapter.id, questions, mcqAnswers, textAnswers, result, storageKey]);

  const handleSubmit = useCallback(async () => {
    if (!sessionId || submitting || result) return;
    setSubmitting(true);
    setError(null);
    try {
      const answers = questions.map((q) => ({
        questionId: q.id,
        ...(q.type === 'mcq'
          ? { selectedOptionIndex: mcqAnswers[q.id] }
          : { textAnswer: textAnswers[q.id] ?? '' }),
      }));
      const res = await api.submitTest(sessionId, answers);
      setResult(res);
      syncAttemptToFirestore({
        id: res.attempt.id,
        chapterId: res.attempt.chapterId,
        subject: chapter.subject,
        studentClass: chapter.class,
        score: res.attempt.score,
        maxScore: res.attempt.maxScore,
        percentage: res.attempt.percentage,
        timeSpentSec: res.attempt.timeSpentSec,
        wrongTopics: res.attempt.wrongTopics,
      }).catch(() => {});
      try {
        localStorage.removeItem(storageKey);
      } catch {
        // ignore
      }
      onFinished();
    } catch (err) {
      setError(err instanceof Error ? err.message : STRINGS.errors.generic);
    } finally {
      setSubmitting(false);
    }
  }, [sessionId, submitting, result, questions, mcqAnswers, textAnswers, chapter.subject, chapter.class, storageKey, onFinished]);

  // Countdown driven by server expiresAt
  useEffect(() => {
    if (!expiresAt || result || loading) return;
    const interval = setInterval(() => {
      const remaining = Math.max(0, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000));
      setSecondsLeft(remaining);
      if (remaining === 0 && !autoSubmittedRef.current) {
        autoSubmittedRef.current = true;
        void handleSubmit();
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [expiresAt, result, loading, handleSubmit]);

  const formattedTime = useMemo(() => {
    const mins = Math.floor(secondsLeft / 60);
    const secs = secondsLeft % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }, [secondsLeft]);

  if (loading) {
    return (
      <div className="mx-auto flex min-h-[60vh] max-w-2xl flex-col items-center justify-center px-4 text-center">
        <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-3xl bg-[#5b5bff]/25 text-3xl">
          📝
        </div>
        <h2 className="text-xl font-bold text-white">{STRINGS.test.loading}</h2>
        <p className="mt-2 text-sm text-slate-300">
          {chapter.title} (Class {chapter.class} {chapter.subject})
        </p>
      </div>
    );
  }

  if (error && !sessionId) {
    return (
      <div className="mx-auto max-w-xl px-4 py-12 text-center">
        <div className="rounded-3xl border border-rose-400/30 bg-[#12152e] p-6">
          <p className="text-sm text-rose-200">{error}</p>
          <div className="mt-4 flex justify-center gap-3">
            <button
              type="button"
              onClick={() => void startNewTest()}
              className="rounded-2xl bg-[#5b5bff] px-5 py-2.5 text-xs font-bold text-white"
            >
              Dubara try karo
            </button>
            <button
              type="button"
              onClick={onBackHome}
              className="rounded-2xl bg-white/10 px-5 py-2.5 text-xs font-bold text-white"
            >
              {STRINGS.test.backHome}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (result) {
    const { attempt, chapterCompleted } = result;
    return (
      <div className="mx-auto max-w-4xl space-y-6 px-4 py-6 pb-24">
        <div className="rounded-3xl border border-white/15 bg-[#12152e] p-6 md:p-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="font-mono-ui text-xs uppercase tracking-widest text-[#aa88ff]">
                {chapter.title} · {STRINGS.test.resultTitle}
              </div>
              <h2 className="mt-1 text-3xl font-extrabold text-white tabular-nums">
                {attempt.score} / {attempt.maxScore} ({attempt.percentage}%)
              </h2>
              <p className="mt-1 text-sm text-slate-300">
                {chapterCompleted
                  ? 'Shabaash! Tumne yeh chapter pass kar liya ✅'
                  : 'Koi baat nahi, ek baar revise karke phir try karo!'}
              </p>
            </div>

            <div className="text-right text-xs text-slate-300">
              <div>
                {STRINGS.test.timeTaken}: {Math.round(attempt.timeSpentSec / 60)}m{' '}
                {attempt.timeSpentSec % 60}s
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={onOpenCalculator}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/15"
                >
                  <Calculator className="h-3.5 w-3.5" />
                  <span>Calculator</span>
                </button>
                <button
                  type="button"
                  onClick={() => void startNewTest()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#5b5bff] px-4 py-2 text-xs font-bold text-white hover:bg-[#4848e0]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>{STRINGS.test.retryBtn}</span>
                </button>
              </div>
            </div>
          </div>

          {attempt.wrongTopics.length > 0 && (
            <div className="mt-5 rounded-2xl border border-amber-400/30 bg-amber-500/10 p-4">
              <div className="text-xs font-bold text-amber-200">{STRINGS.test.wrongTopicsTitle}</div>
              <div className="mt-1.5 text-xs text-amber-100">
                {attempt.wrongTopics.join(' · ')}
              </div>
            </div>
          )}
        </div>

        <WhatsAppReportCard
          student={student}
          latestAttemptId={attempt.id}
          autoSentNotification={Boolean(result.whatsappAutoSent)}
          onStudentUpdated={onStudentUpdated}
        />

        <div className="space-y-3">
          {attempt.answers.map((ans, idx) => {
            const q = questions.find((item) => item.id === ans.questionId);
            return (
              <div
                key={ans.questionId}
                className="rounded-3xl border border-white/12 bg-[#12152e] p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono-ui text-xs text-[#aa88ff]">
                    Q{idx + 1} · {ans.topic}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 text-xs font-bold ${
                      ans.isCorrect ? 'text-emerald-400' : 'text-rose-300'
                    }`}
                  >
                    {ans.isCorrect ? (
                      <CheckCircle2 className="h-4 w-4" />
                    ) : (
                      <XCircle className="h-4 w-4" />
                    )}
                    {ans.marksAwarded} / {ans.maxMarks} marks
                    {ans.approx ? ` (${STRINGS.test.approxNote})` : ''}
                  </span>
                </div>

                <p className="mt-2 text-sm font-semibold text-white">{q?.prompt}</p>
                <div className="mt-3 grid gap-2 text-xs md:grid-cols-2">
                  <div className="rounded-2xl bg-black/30 p-3">
                    <div className="text-slate-400">Tumhara jawab:</div>
                    <div className="mt-1 text-white">{ans.studentAnswer}</div>
                  </div>
                  <div className="rounded-2xl bg-[#5b5bff]/15 p-3">
                    <div className="text-[#dcd0ff]">Sahi jawab:</div>
                    <div className="mt-1 text-white">{ans.correctAnswer}</div>
                  </div>
                </div>
                <p className="mt-3 text-xs text-slate-300">
                  <strong className="text-[#aa88ff]">Feedback: </strong>
                  {ans.feedback}
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  <strong>Explanation: </strong>
                  {ans.explanation}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  const currentQ = questions[currentIdx];

  return (
    <div className="mx-auto max-w-4xl space-y-4 px-4 py-5 pb-24">
      {/* Top Bar: Timer + Chapter + Calculator Lock */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-white/15 bg-[#12152e] px-5 py-4">
        <div>
          <div className="font-mono-ui text-xs text-[#aa88ff]">
            Class {chapter.class} · {chapter.subject}
          </div>
          <h2 className="text-base font-bold text-white">{chapter.title}</h2>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={!calculatorAllowed}
            onClick={onOpenCalculator}
            title={!calculatorAllowed ? STRINGS.test.calcBlocked : 'Calculator'}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold ${
              calculatorAllowed
                ? 'bg-white/10 text-white hover:bg-white/15'
                : 'cursor-not-allowed bg-white/5 text-slate-500'
            }`}
          >
            <Calculator className="h-4 w-4" />
            <span>{calculatorAllowed ? 'Calculator' : 'Calc Locked'}</span>
          </button>

          <div
            className={`inline-flex items-center gap-2 rounded-2xl px-4 py-2 font-mono-ui text-sm font-bold tabular-nums ${
              secondsLeft <= 120
                ? 'bg-rose-600/30 text-rose-200 border border-rose-400/50'
                : 'bg-[#5b5bff]/25 text-white border border-[#5b5bff]/50'
            }`}
          >
            <Clock className="h-4 w-4" />
            <span>{formattedTime}</span>
          </div>
        </div>
      </div>

      {!calculatorAllowed && (
        <p className="text-right text-[11px] text-slate-400">{STRINGS.test.calcBlocked}</p>
      )}

      {secondsLeft <= 120 && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-2xl border border-amber-400/40 bg-amber-500/15 px-4 py-2.5 text-xs font-semibold text-amber-100"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{STRINGS.test.lastTwoMinWarning}</span>
        </div>
      )}

      {/* Question Navigator */}
      <div className="flex flex-wrap gap-2 rounded-3xl border border-white/10 bg-[#12152e] p-3">
        {questions.map((q, idx) => {
          const answered =
            q.type === 'mcq'
              ? mcqAnswers[q.id] !== undefined
              : Boolean(textAnswers[q.id]?.trim());
          return (
            <button
              key={q.id}
              type="button"
              onClick={() => setCurrentIdx(idx)}
              className={`h-9 w-9 rounded-xl font-mono-ui text-xs font-bold transition ${
                currentIdx === idx
                  ? 'bg-[#5b5bff] text-white ring-2 ring-[#aa88ff]'
                  : answered
                    ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/40'
                    : 'bg-white/5 text-slate-300 hover:bg-white/10'
              }`}
            >
              {idx + 1}
            </button>
          );
        })}
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-4 py-2.5 text-xs text-rose-100">
          {error}
        </div>
      )}

      {/* Active Question Card */}
      {currentQ && (
        <div className="rounded-3xl border border-white/15 bg-[#12152e] p-6">
          <div className="mb-3 flex items-center justify-between text-xs text-slate-400">
            <span className="font-mono-ui text-[#aa88ff]">
              Q{currentIdx + 1} / {questions.length} ·{' '}
              {currentQ.type === 'mcq'
                ? STRINGS.test.mcqLabel
                : currentQ.type === 'short'
                  ? STRINGS.test.shortLabel
                  : STRINGS.test.longLabel}
            </span>
            <span>Topic: {currentQ.topic}</span>
          </div>

          <h3 className="text-base font-semibold leading-relaxed text-white md:text-lg">
            {currentQ.prompt}
          </h3>

          {currentQ.type === 'mcq' && currentQ.options ? (
            <div className="mt-5 space-y-2.5">
              {currentQ.options.map((opt, optIdx) => {
                const selected = mcqAnswers[currentQ.id] === optIdx;
                return (
                  <button
                    key={optIdx}
                    type="button"
                    onClick={() => setMcqAnswers((prev) => ({ ...prev, [currentQ.id]: optIdx }))}
                    className={`flex w-full items-center gap-3 rounded-2xl border px-4 py-3.5 text-left text-sm transition ${
                      selected
                        ? 'border-[#aa88ff] bg-[#5b5bff]/30 text-white'
                        : 'border-white/10 bg-black/25 text-slate-200 hover:border-white/30'
                    }`}
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/10 font-mono-ui text-xs font-bold">
                      {String.fromCharCode(65 + optIdx)}
                    </span>
                    <span>{opt}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="mt-5">
              <textarea
                rows={currentQ.type === 'long' ? 6 : 4}
                value={textAnswers[currentQ.id] ?? ''}
                onChange={(e) =>
                  setTextAnswers((prev) => ({ ...prev, [currentQ.id]: e.target.value }))
                }
                placeholder="Apna step-by-step jawab Hinglish ya English me likho..."
                className="w-full rounded-2xl border border-white/15 bg-black/30 p-4 text-sm text-white placeholder:text-slate-500 focus:border-[#aa88ff] focus:outline-none"
              />
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <div className="flex gap-2">
              <button
                type="button"
                disabled={currentIdx === 0}
                onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                className="rounded-xl bg-white/10 px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-40"
              >
                ← Pichla
              </button>
              <button
                type="button"
                disabled={currentIdx >= questions.length - 1}
                onClick={() => setCurrentIdx((i) => Math.min(questions.length - 1, i + 1))}
                className="rounded-xl bg-white/10 px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-40"
              >
                Agla →
              </button>
            </div>

            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleSubmit()}
              className="rounded-2xl bg-gradient-to-r from-[#5b5bff] to-[#aa88ff] px-6 py-3 text-xs font-bold text-white transition hover:brightness-110 disabled:opacity-60"
            >
              {submitting ? STRINGS.test.submitting : STRINGS.test.submitBtn}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
