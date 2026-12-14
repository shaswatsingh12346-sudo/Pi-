import React, { useEffect, useState } from 'react';
import { BookOpen, Clock, Lock, Sparkles, Users } from 'lucide-react';
import { api } from '../api/client';
import { STRINGS } from '../strings';
import type { DashboardPayload, Student } from '../types';
import { AnalyticsCharts } from './AnalyticsCharts';
import { WhatsAppReportCard } from './WhatsAppReportCard';

interface DashboardProps {
  dashboard: DashboardPayload;
  onRefresh: () => void;
  onStudentUpdated?: (student: Student) => void;
  onTokensUpdated?: (tokensRemaining: number) => void;
}

export const Dashboard: React.FC<DashboardProps> = ({
  dashboard,
  onRefresh,
  onStudentUpdated,
  onTokensUpdated,
}) => {
  const [mode, setMode] = useState<'student' | 'teacher'>('student');
  const [studyPlan, setStudyPlan] = useState<{
    days: Array<{ day: string; focus: string; tasks: string[] }>;
    motivation: string;
  } | null>(null);
  const [planLoading, setPlanLoading] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);

  // Teacher view state
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [teacherConfigured, setTeacherConfigured] = useState<boolean | null>(null);
  const [teacherToken, setTeacherToken] = useState<string | null>(null);
  const [teacherError, setTeacherError] = useState<string | null>(null);
  const [teacherLoading, setTeacherLoading] = useState(false);
  const [studentsList, setStudentsList] = useState<
    Array<{
      id: string;
      name: string;
      class: number;
      school: string;
      overallPercent: number;
      chaptersCompleted: number;
      chaptersTotal: number;
      lastActiveAt: string;
    }>
  >([]);
  const [inspectedStudent, setInspectedStudent] = useState<DashboardPayload | null>(null);

  useEffect(() => {
    if (mode !== 'teacher' || teacherToken) return;
    let active = true;
    api
      .getTeacherStatus()
      .then((res) => {
        if (active) setTeacherConfigured(res.configured);
      })
      .catch(() => {
        if (active) setTeacherConfigured(true);
      });
    return () => {
      active = false;
    };
  }, [mode, teacherToken]);

  const handleGeneratePlan = async () => {
    setPlanLoading(true);
    setPlanError(null);
    try {
      const plan = await api.getStudyPlan();
      setStudyPlan(plan);
      if (typeof plan.tokensRemaining === 'number') {
        onTokensUpdated?.(plan.tokensRemaining);
      }
    } catch (err) {
      setPlanError(err instanceof Error ? err.message : STRINGS.errors.generic);
    } finally {
      setPlanLoading(false);
    }
  };

  const handleTeacherUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pin.trim().length < 4) {
      setTeacherError('Kam se kam 4 characters ka PIN enter karo.');
      return;
    }
    if (teacherConfigured === false && pin !== confirmPin) {
      setTeacherError('Dono PIN match nahi kar rahe.');
      return;
    }
    setTeacherLoading(true);
    setTeacherError(null);
    try {
      const { token } =
        teacherConfigured === false
          ? await api.teacherSetup(pin.trim())
          : await api.teacherLogin(pin.trim());
      setTeacherToken(token);
      setTeacherConfigured(true);
      const { students } = await api.teacherListStudents(token);
      setStudentsList(students);
    } catch (err) {
      setTeacherError(err instanceof Error ? err.message : STRINGS.errors.generic);
    } finally {
      setTeacherLoading(false);
    }
  };

  const handleInspectStudent = async (id: string) => {
    if (!teacherToken) return;
    setTeacherLoading(true);
    setTeacherError(null);
    try {
      const dash = await api.teacherGetStudentDashboard(teacherToken, id);
      setInspectedStudent(dash);
    } catch (err) {
      setTeacherError(err instanceof Error ? err.message : STRINGS.errors.generic);
    } finally {
      setTeacherLoading(false);
    }
  };

  const activeDash = mode === 'teacher' && inspectedStudent ? inspectedStudent : dashboard;

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 pb-24">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-extrabold text-white">{STRINGS.dashboard.title}</h2>
          <p className="text-xs text-slate-300">
            {activeDash.student.name} · Class {activeDash.student.class} · {activeDash.student.school}
          </p>
        </div>

        <div className="flex items-center gap-2 rounded-2xl bg-[#12152e] p-1.5 border border-white/10">
          <button
            type="button"
            onClick={() => {
              setMode('student');
              onRefresh();
            }}
            className={`rounded-xl px-4 py-2 text-xs font-bold transition ${
              mode === 'student' ? 'bg-[#5b5bff] text-white' : 'text-slate-300 hover:text-white'
            }`}
          >
            {STRINGS.dashboard.studentTab}
          </button>
          <button
            type="button"
            onClick={() => setMode('teacher')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition ${
              mode === 'teacher' ? 'bg-[#aa88ff] text-black' : 'text-slate-300 hover:text-white'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            <span>{STRINGS.dashboard.teacherTab}</span>
          </button>
        </div>
      </div>

      {mode === 'teacher' && !teacherToken && (
        <form
          onSubmit={handleTeacherUnlock}
          className="mx-auto max-w-md space-y-4 rounded-3xl border border-white/15 bg-[#12152e] p-6 text-center"
        >
          <Lock className="mx-auto h-8 w-8 text-[#aa88ff]" />
          <div>
            <h3 className="text-base font-bold text-white">
              {teacherConfigured === false ? 'Create Teacher PIN' : STRINGS.dashboard.teacherTab}
            </h3>
            <p className="mt-1 text-xs text-slate-300">
              {teacherConfigured === false
                ? STRINGS.dashboard.teacherPinSetupPrompt
                : STRINGS.dashboard.teacherPinPrompt}
            </p>
          </div>
          {teacherError && (
            <p className="rounded-xl bg-rose-500/20 px-3 py-2 text-xs text-rose-200">
              {teacherError}
            </p>
          )}
          <input
            type="password"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            placeholder={teacherConfigured === false ? 'Naya Teacher PIN set karo' : 'PIN enter karo'}
            maxLength={32}
            className="w-full rounded-2xl border border-white/15 bg-black/40 px-4 py-3 text-center text-sm text-white focus:border-[#aa88ff] focus:outline-none"
          />
          {teacherConfigured === false && (
            <input
              type="password"
              value={confirmPin}
              onChange={(e) => setConfirmPin(e.target.value)}
              placeholder="PIN dubara confirm karo"
              maxLength={32}
              className="w-full rounded-2xl border border-white/15 bg-black/40 px-4 py-3 text-center text-sm text-white focus:border-[#aa88ff] focus:outline-none"
            />
          )}
          <button
            type="submit"
            disabled={teacherLoading || teacherConfigured === null}
            className="w-full rounded-2xl bg-[#5b5bff] py-3 text-xs font-bold text-white hover:bg-[#4949e0] disabled:opacity-60"
          >
            {teacherLoading
              ? 'Verifying...'
              : teacherConfigured === false
                ? 'PIN Set & Unlock Karo'
                : STRINGS.dashboard.teacherUnlock}
          </button>
        </form>
      )}

      {mode === 'teacher' && teacherToken && (
        <div className="rounded-3xl border border-white/15 bg-[#12152e] p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-bold text-white">All Students ({studentsList.length})</h3>
            {inspectedStudent && (
              <button
                type="button"
                onClick={() => setInspectedStudent(null)}
                className="text-xs text-[#aa88ff] hover:underline"
              >
                Close detail
              </button>
            )}
          </div>
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {studentsList.map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => void handleInspectStudent(st.id)}
                className={`rounded-2xl border p-4 text-left transition ${
                  inspectedStudent?.student.id === st.id
                    ? 'border-[#aa88ff] bg-[#5b5bff]/20'
                    : 'border-white/10 bg-black/30 hover:border-white/30'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-white">{st.name}</span>
                  <span className="font-mono-ui text-xs text-[#aa88ff]">{st.overallPercent}%</span>
                </div>
                <div className="mt-1 text-xs text-slate-400">
                  Class {st.class} · {st.school}
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-[#5b5bff]"
                    style={{ width: `${st.overallPercent}%` }}
                  />
                </div>
                <div className="mt-1.5 text-[11px] text-slate-400">
                  Chapters: {st.chaptersCompleted}/{st.chaptersTotal}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {(mode === 'student' || inspectedStudent) && (
        <>
          <AnalyticsCharts data={activeDash} />

          {/* Time Spent & Activity Metrics */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-3xl border border-white/10 bg-[#12152e] p-4">
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <Clock className="h-4 w-4 text-[#aa88ff]" />
                <span>{STRINGS.dashboard.timeSpent}</span>
              </div>
              <div className="mt-2 text-2xl font-bold text-white tabular-nums">
                {activeDash.timeSpent.totalMinutes} min
              </div>
              <div className="mt-1 text-[11px] text-slate-400">
                Maths {activeDash.timeSpent.mathsMinutes}m · Sci {activeDash.timeSpent.scienceMinutes}m
              </div>
            </div>

            <div className="rounded-3xl border border-white/10 bg-[#12152e] p-4">
              <div className="text-xs text-slate-400">{STRINGS.dashboard.videosWatched}</div>
              <div className="mt-2 text-2xl font-bold text-white tabular-nums">
                {activeDash.videosWatched}
              </div>
              <div className="mt-1 text-[11px] text-slate-400">Practical Videos ✅</div>
            </div>

            <div className="rounded-3xl border border-white/10 bg-[#12152e] p-4">
              <div className="text-xs text-slate-400">{STRINGS.dashboard.figuresExplored}</div>
              <div className="mt-2 text-2xl font-bold text-white tabular-nums">
                {activeDash.figuresExplored} / {activeDash.figuresTotal}
              </div>
              <div className="mt-1 text-[11px] text-slate-400">
                Lab time: {activeDash.timeSpent.labMinutes} min
              </div>
            </div>

            <div className="rounded-3xl border border-white/10 bg-[#12152e] p-4">
              <div className="text-xs text-slate-400">Calculator Time</div>
              <div className="mt-2 text-2xl font-bold text-white tabular-nums">
                {activeDash.timeSpent.calcMinutes} min
              </div>
              <div className="mt-1 text-[11px] text-slate-400">Scientific & Solvers</div>
            </div>
          </div>

          {/* Strong & Weak Topics */}
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-3xl border border-emerald-400/20 bg-[#12152e] p-5">
              <h3 className="text-sm font-bold text-emerald-300">{STRINGS.dashboard.strongTopics}</h3>
              {activeDash.strongTopics.length === 0 ? (
                <p className="mt-3 text-xs text-slate-400">
                  Mock tests me 75%+ score karne par strong topics yahan dikhenge.
                </p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {activeDash.strongTopics.map((t) => (
                    <li
                      key={t.topic}
                      className="flex items-center justify-between rounded-2xl bg-emerald-500/10 px-3.5 py-2 text-xs"
                    >
                      <span className="text-white">{t.topic}</span>
                      <span className="font-mono-ui font-bold text-emerald-300">{t.accuracy}%</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-3xl border border-amber-400/20 bg-[#12152e] p-5">
              <h3 className="text-sm font-bold text-amber-300">{STRINGS.dashboard.weakTopics}</h3>
              {activeDash.weakTopics.length === 0 ? (
                <p className="mt-3 text-xs text-slate-400">Abhi koi weak topic flagged nahi hai!</p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {activeDash.weakTopics.map((t) => (
                    <li
                      key={t.topic}
                      className="flex items-center justify-between rounded-2xl bg-amber-500/10 px-3.5 py-2 text-xs"
                    >
                      <span className="text-white">{t.topic}</span>
                      <span className="font-mono-ui font-bold text-amber-300">
                        {t.accuracy}% ({t.wrongCount} wrong)
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* AI 3-Day Study Plan (Student mode) */}
          {mode === 'student' && (
            <div className="rounded-3xl border border-[#aa88ff]/30 bg-[#12152e] p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-white">{STRINGS.dashboard.studyPlanTitle}</h3>
                  <p className="text-xs text-slate-300">
                    Tumhare weak topics aur scores ke hisab se personalised Hinglish plan
                  </p>
                </div>
                <button
                  type="button"
                  disabled={planLoading}
                  onClick={() => void handleGeneratePlan()}
                  className="inline-flex items-center gap-2 rounded-2xl bg-[#5b5bff] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#4949e0] disabled:opacity-60"
                >
                  <Sparkles className="h-4 w-4" />
                  <span>{planLoading ? 'Plan ban raha hai...' : STRINGS.dashboard.studyPlanBtn}</span>
                </button>
              </div>

              {planError && (
                <p className="mt-3 rounded-xl bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
                  {planError}
                </p>
              )}

              {studyPlan && (
                <div className="mt-5 space-y-4">
                  <div className="grid gap-3 md:grid-cols-3">
                    {studyPlan.days.map((d) => (
                      <div key={d.day} className="rounded-2xl border border-white/10 bg-black/30 p-4">
                        <div className="font-mono-ui text-xs font-bold text-[#aa88ff]">{d.day}</div>
                        <div className="mt-1 text-sm font-bold text-white">{d.focus}</div>
                        <ul className="mt-2 space-y-1.5 text-xs text-slate-300">
                          {d.tasks.map((task, i) => (
                            <li key={i} className="flex items-start gap-1.5">
                              <BookOpen className="mt-0.5 h-3 w-3 shrink-0 text-[#5b5bff]" />
                              <span>{task}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                  <div className="rounded-2xl bg-[#5b5bff]/20 px-4 py-3 text-sm font-semibold text-[#dcd0ff]">
                    💪 {studyPlan.motivation}
                  </div>
                </div>
              )}
            </div>
          )}

          {mode === 'student' && (
            <WhatsAppReportCard
              student={dashboard.student}
              onStudentUpdated={onStudentUpdated}
            />
          )}
        </>
      )}
    </div>
  );
};
