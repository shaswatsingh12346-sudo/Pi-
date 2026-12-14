import React, { useState } from 'react';
import {
  Award,
  CheckCircle2,
  Download,
  Flame,
  Languages,
  Save,
  ShieldCheck,
  Trash2,
  User as UserIcon,
} from 'lucide-react';
import { api } from '../api/client';
import { SUPPORTED_LANGUAGES, getLanguageConfig } from '../constants/languages';
import { auth, signOut } from '../firebase';
import { deleteStudentFromFirestore, syncStudentToFirestore } from '../services/firebaseDb';
import { STRINGS } from '../strings';
import type { DashboardPayload, Student, StudentClass } from '../types';
import { WhatsAppReportCard } from './WhatsAppReportCard';

interface StudentProfileProps {
  student: Student;
  dashboard: DashboardPayload | null;
  notesCount: number;
  tokensRemaining?: number;
  onUpdated: (student: Student) => void;
  onDeleted: () => void;
  onOpenCertificate: () => void;
}

export const StudentProfile: React.FC<StudentProfileProps> = ({
  student,
  dashboard,
  notesCount,
  tokensRemaining,
  onUpdated,
  onDeleted,
  onOpenCertificate,
}) => {
  const [name, setName] = useState(student.name);
  const [studentClass, setStudentClass] = useState<StudentClass>(student.class);
  const [school, setSchool] = useState(student.school);
  const [preferredLanguage, setPreferredLanguage] = useState(student.preferredLanguage || 'hinglish');
  const [dailyGoalMinutes, setDailyGoalMinutes] = useState(student.dailyGoalMinutes || 30);
  const [whatsappNumber, setWhatsappNumber] = useState(student.whatsappNumber || '');

  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSavedMsg(null);
    try {
      const res = await api.updateProfile({
        name: name.trim(),
        class: studentClass,
        school: school.trim(),
        preferredLanguage,
        dailyGoalMinutes,
        whatsappNumber: whatsappNumber.trim(),
      });
      if (auth?.currentUser && auth.currentUser.emailVerified) {
        await syncStudentToFirestore(
          auth.currentUser,
          res.student.class,
          res.student.school,
          res.student.name,
          {
            preferredLanguage: res.student.preferredLanguage,
            dailyGoalMinutes: res.student.dailyGoalMinutes,
            whatsappNumber: res.student.whatsappNumber,
          },
        ).catch(() => {});
      }
      setWhatsappNumber(res.student.whatsappNumber || '');
      onUpdated(res.student);
      setSavedMsg('Profile, WhatsApp no. aur language preference save ho gayi!');
    } catch (err) {
      setError(err instanceof Error ? err.message : STRINGS.errors.generic);
    } finally {
      setSaving(false);
    }
  };

  const handleExport = async () => {
    try {
      const data = await api.exportMyData();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `pi-student-${student.name.toLowerCase().replace(/\s+/g, '-')}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : STRINGS.errors.generic);
    }
  };

  const handleDelete = async () => {
    setSaving(true);
    setError(null);
    try {
      if (auth?.currentUser) {
        await deleteStudentFromFirestore(auth.currentUser.uid).catch(() => {});
        await signOut(auth).catch(() => {});
      }
      await api.deleteMe();
      onDeleted();
    } catch (err) {
      setError(err instanceof Error ? err.message : STRINGS.errors.generic);
    } finally {
      setSaving(false);
    }
  };

  const badges = [
    {
      id: 'first-step',
      title: 'Pi Explorer',
      desc: 'Joined Class 6–10 AI Gurukul',
      unlocked: true,
    },
    {
      id: 'test-ace',
      title: 'Chapter Master',
      desc: 'Pass at least 1 mock test chapter',
      unlocked: (dashboard?.chaptersCompleted ?? 0) >= 1,
    },
    {
      id: 'lab-architect',
      title: '3D Spatial Thinker',
      desc: 'Explore 3+ Geometry Lab shapes',
      unlocked: (dashboard?.figuresExplored ?? 0) >= 3,
    },
    {
      id: 'crater-scribe',
      title: 'π Crater Scribe',
      desc: 'Save notes in your π Crater Copy',
      unlocked: notesCount >= 1,
    },
    {
      id: 'video-scholar',
      title: 'Practical Learner',
      desc: 'Watch 2+ practical science/maths videos',
      unlocked: (dashboard?.videosWatched ?? 0) >= 2,
    },
    {
      id: 'scholar-pro',
      title: '75%+ Honor Roll',
      desc: 'Reach 75% overall accuracy',
      unlocked: (dashboard?.overallPercent ?? 0) >= 75,
    },
  ];

  const langInfo = getLanguageConfig(preferredLanguage);

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 pb-24">
      {/* Top Identity Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-[#aa88ff]/30 bg-gradient-to-r from-[#131736] to-[#1a1438] p-6">
        <div className="flex items-center gap-4">
          <div className="flex h-16 w-16 items-center justify-center rounded-3xl bg-gradient-to-br from-[#5b5bff] to-[#aa88ff] text-2xl font-extrabold text-white shadow-lg">
            {student.name.slice(0, 1).toUpperCase()}
          </div>
          <div>
            <div className="inline-flex items-center gap-1.5 font-mono-ui text-[11px] uppercase tracking-widest text-[#aa88ff]">
              <UserIcon className="h-3.5 w-3.5" />
              <span>Dedicated Student Profile</span>
            </div>
            <h2 className="text-2xl font-extrabold text-white">{student.name}</h2>
            <p className="text-xs text-slate-300">
              Class {student.class} · {student.school} · AI Voice: {langInfo.nativeLabel}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="rounded-2xl border border-white/10 bg-black/35 px-4 py-2.5 text-center">
            <div className="font-mono-ui text-lg font-bold text-white">
              {dashboard?.overallPercent ?? 0}%
            </div>
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Overall</div>
          </div>
          <div className="rounded-2xl border border-white/10 bg-black/35 px-4 py-2.5 text-center">
            <div className="font-mono-ui text-lg font-bold text-[#aa88ff]">
              {dashboard?.chaptersCompleted ?? 0}/{dashboard?.chaptersTotal ?? 27}
            </div>
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Chapters</div>
          </div>
          <div className="rounded-2xl border border-white/10 bg-black/35 px-4 py-2.5 text-center">
            <div className="font-mono-ui text-lg font-bold text-emerald-300">{notesCount}</div>
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Notes</div>
          </div>
          {typeof tokensRemaining === 'number' && (
            <div className="rounded-2xl border border-cyan-400/25 bg-cyan-500/10 px-4 py-2.5 text-center">
              <div className="font-mono-ui text-lg font-bold text-cyan-300">{tokensRemaining}</div>
              <div className="text-[10px] uppercase tracking-wider text-cyan-100/70">AI Tokens</div>
            </div>
          )}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Editable Profile Form */}
        <form
          onSubmit={handleSave}
          className="space-y-4 rounded-3xl border border-white/12 bg-[#12152e] p-6 lg:col-span-7"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-white">Academic & AI Settings</h3>
            <span className="inline-flex items-center gap-1 text-xs text-emerald-300">
              <ShieldCheck className="h-4 w-4" />
              <span>Synced</span>
            </span>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-100">
              {error}
            </div>
          )}
          {savedMsg && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-400/30 bg-emerald-500/15 px-3 py-2 text-xs text-emerald-200">
              <CheckCircle2 className="h-4 w-4" />
              <span>{savedMsg}</span>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">Full Name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={60}
                className="w-full rounded-2xl border border-white/15 bg-black/40 px-4 py-2.5 text-sm text-white focus:border-[#aa88ff] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">NCERT Class</label>
              <select
                value={studentClass}
                onChange={(e) => setStudentClass(Number(e.target.value) as StudentClass)}
                className="w-full rounded-2xl border border-white/15 bg-black/40 px-4 py-2.5 text-sm text-white focus:border-[#aa88ff] focus:outline-none"
              >
                {[6, 7, 8, 9, 10].map((c) => (
                  <option key={c} value={c} className="bg-[#12152e]">
                    Class {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">School Name</label>
              <input
                type="text"
                value={school}
                onChange={(e) => setSchool(e.target.value)}
                maxLength={60}
                className="w-full rounded-2xl border border-white/15 bg-black/40 px-4 py-2.5 text-sm text-white focus:border-[#aa88ff] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                WhatsApp Mobile No. (Test Reports)
              </label>
              <input
                type="tel"
                value={whatsappNumber}
                onChange={(e) => setWhatsappNumber(e.target.value)}
                placeholder="e.g. 9876543210"
                maxLength={22}
                className="w-full rounded-2xl border border-white/15 bg-black/40 px-4 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-300">
                <Languages className="h-3.5 w-3.5 text-[#aa88ff]" />
                <span>Default AI Teacher Language (15)</span>
              </label>
              <select
                value={preferredLanguage}
                onChange={(e) => setPreferredLanguage(e.target.value)}
                className="w-full rounded-2xl border border-white/15 bg-black/40 px-4 py-2.5 text-sm text-white focus:border-[#aa88ff] focus:outline-none"
              >
                {SUPPORTED_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code} className="bg-[#12152e]">
                    {l.nativeLabel} — {l.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-300">
                <Flame className="h-3.5 w-3.5 text-amber-300" />
                <span>Daily Study Goal ({dailyGoalMinutes} min)</span>
              </label>
              <input
                type="range"
                min={10}
                max={180}
                step={5}
                value={dailyGoalMinutes}
                onChange={(e) => setDailyGoalMinutes(Number(e.target.value))}
                className="mt-2 w-full accent-[#aa88ff]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-2xl bg-[#5b5bff] px-5 py-3 text-xs font-bold text-white hover:bg-[#4949e0] disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              <span>{saving ? 'Saving...' : 'Save Profile'}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleExport()}
              className="inline-flex items-center gap-2 rounded-2xl border border-white/15 bg-white/5 px-4 py-3 text-xs font-semibold text-slate-200 hover:bg-white/10"
            >
              <Download className="h-4 w-4 text-[#aa88ff]" />
              <span>Export My Data (JSON)</span>
            </button>
          </div>

          <div className="border-t border-white/10 pt-4">
            {!confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1.5 text-xs text-rose-300 hover:text-rose-200"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{STRINGS.onboarding.deleteDataBtn}</span>
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-rose-200">Pakka saara profile & notes delete karein?</span>
                <button
                  type="button"
                  onClick={() => void handleDelete()}
                  className="rounded-xl bg-rose-600 px-3 py-1.5 font-bold text-white"
                >
                  Haan, Delete Karo
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="rounded-xl bg-white/10 px-3 py-1.5 text-white"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </form>

        {/* Badges & Achievements */}
        <div className="space-y-4 rounded-3xl border border-white/12 bg-[#12152e] p-6 lg:col-span-5">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-white">Achievements & Badges</h3>
            <button
              type="button"
              onClick={onOpenCertificate}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#aa88ff] hover:underline"
            >
              <Award className="h-3.5 w-3.5" />
              <span>Certificate</span>
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
            {badges.map((b) => (
              <div
                key={b.id}
                className={`flex items-center justify-between gap-3 rounded-2xl border p-3.5 ${
                  b.unlocked
                    ? 'border-[#aa88ff]/40 bg-[#5b5bff]/15'
                    : 'border-white/10 bg-black/25 opacity-55'
                }`}
              >
                <div>
                  <div className="text-xs font-bold text-white">{b.title}</div>
                  <div className="text-[11px] text-slate-300">{b.desc}</div>
                </div>
                <span
                  className={`shrink-0 rounded-lg px-2 py-0.5 font-mono-ui text-[10px] font-bold ${
                    b.unlocked ? 'bg-emerald-500/20 text-emerald-200' : 'bg-white/10 text-slate-400'
                  }`}
                >
                  {b.unlocked ? 'UNLOCKED' : 'LOCKED'}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <WhatsAppReportCard student={student} onStudentUpdated={onUpdated} />
    </div>
  );
};
