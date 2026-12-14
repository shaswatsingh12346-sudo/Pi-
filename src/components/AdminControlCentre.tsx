import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  Coins,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Megaphone,
  MessageSquare,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import { api, type AdminOverviewPayload, type AdminStudentSummary } from '../api/client';
import { STRINGS } from '../strings';
import type { DashboardPayload, RuntimeSettings } from '../types';
import { AnalyticsCharts } from './AnalyticsCharts';

interface AdminControlCentreProps {
  onSettingsUpdated: (settings: RuntimeSettings) => void;
}

export const AdminControlCentre: React.FC<AdminControlCentreProps> = ({ onSettingsUpdated }) => {
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [overview, setOverview] = useState<AdminOverviewPayload | null>(null);
  const [inspectedDash, setInspectedDash] = useState<DashboardPayload | null>(null);

  // Strict Owner Vault Auth state (Email + Passcode)
  const [vaultConfigured, setVaultConfigured] = useState<boolean | null>(null);
  const [ownerEmailInput, setOwnerEmailInput] = useState('');
  const [passcodeInput, setPasscodeInput] = useState('');
  const [confirmPasscodeInput, setConfirmPasscodeInput] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);

  const [authLoading, setAuthLoading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);

  // Editable runtime settings
  const [passPercent, setPassPercent] = useState(40);
  const [testMinutes, setTestMinutes] = useState(20);
  const [defaultStudentTokens, setDefaultStudentTokens] = useState(500);
  const [calcAllowed, setCalcAllowed] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const [enableAiNews, setEnableAiNews] = useState(true);
  const [enableNotebook, setEnableNotebook] = useState(true);
  const [enableFounderAgent, setEnableFounderAgent] = useState(true);

  // Admin student management UI state
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended'>('all');
  const [bulkGrantAmount, setBulkGrantAmount] = useState('250');
  const [customTokenInputs, setCustomTokenInputs] = useState<Record<string, string>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmResetId, setConfirmResetId] = useState<string | null>(null);

  useEffect(() => {
    if (adminToken) return;
    let active = true;
    api
      .getAdminAuthStatus()
      .then((res) => {
        if (active) setVaultConfigured(res.configured);
      })
      .catch(() => {
        if (active) setVaultConfigured(true);
      });
    return () => {
      active = false;
    };
  }, [adminToken]);

  const syncFormFromOverview = (data: AdminOverviewPayload) => {
    const s = data.runtimeSettings;
    setPassPercent(s.passPercent);
    setTestMinutes(Math.max(2, Math.round(s.testDurationSeconds / 60)));
    setDefaultStudentTokens(s.defaultStudentTokens ?? 500);
    setCalcAllowed(s.testCalculatorAllowed);
    setAnnouncement(s.announcement);
    setEnableAiNews(s.enableAiNews);
    setEnableNotebook(s.enableNotebook);
    setEnableFounderAgent(s.enableFounderAgent);
  };

  const loadOverview = useCallback(async (token: string) => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.adminGetOverview(token);
      setOverview(data);
      syncFormFromOverview(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : STRINGS.errors.generic);
    } finally {
      setLoading(false);
    }
  }, []);

  const handleAdminVaultSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = ownerEmailInput.trim();
    if (!cleanEmail) {
      setError('Owner Email ID daalna zaroori hai.');
      return;
    }
    if (passcodeInput.length < 4) {
      setError('Kam se kam 4 characters ka Admin Passcode enter karo.');
      return;
    }
    if (vaultConfigured === false && passcodeInput !== confirmPasscodeInput) {
      setError('Dono Admin Passcode match nahi kar rahe.');
      return;
    }

    setAuthLoading(true);
    setError(null);
    try {
      const res =
        vaultConfigured === false
          ? await api.adminSetup(cleanEmail, passcodeInput)
          : await api.adminLogin(cleanEmail, passcodeInput);
      setAdminToken(res.token);
      setVaultConfigured(true);
      setPasscodeInput('');
      setConfirmPasscodeInput('');
      await loadOverview(res.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Admin verification fail ho gaya.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setLoading(true);
    setError(null);
    setSaveMsg(null);
    try {
      const res = await api.adminUpdateSettings(adminToken, {
        passPercent,
        testDurationSeconds: testMinutes * 60,
        testCalculatorAllowed: calcAllowed,
        defaultStudentTokens,
        announcement,
        enableAiNews,
        enableNotebook,
        enableFounderAgent,
      });
      onSettingsUpdated(res.runtimeSettings);
      if (overview) {
        setOverview({ ...overview, runtimeSettings: res.runtimeSettings });
      }
      setSaveMsg('Live platform rules, default tokens & broadcast update ho gaya!');
    } catch (err) {
      setError(err instanceof Error ? err.message : STRINGS.errors.generic);
    } finally {
      setLoading(false);
    }
  };

  const handleInspectStudent = async (id: string) => {
    if (!adminToken) return;
    setLoading(true);
    setError(null);
    try {
      const dash = await api.adminGetStudentDashboard(adminToken, id);
      setInspectedDash(dash);
    } catch (err) {
      setError(err instanceof Error ? err.message : STRINGS.errors.generic);
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateTokens = async (
    student: AdminStudentSummary,
    mode: 'set' | 'add',
    amount: number,
  ) => {
    if (!adminToken || !Number.isFinite(amount) || amount < 0) return;
    setLoading(true);
    setError(null);
    setSaveMsg(null);
    try {
      const res = await api.adminUpdateStudentTokens(adminToken, student.id, {
        mode,
        amount: Math.floor(amount),
      });
      setSaveMsg(
        `${student.name} ke liye AI Tokens update ho gaye (Bache: ${res.tokensRemaining}).`,
      );
      await loadOverview(adminToken);
    } catch (err) {
      setError(err instanceof Error ? err.message : STRINGS.errors.generic);
    } finally {
      setLoading(false);
    }
  };

  const handleGrantAllTokens = async (amount: number) => {
    if (!adminToken || !Number.isFinite(amount) || amount <= 0) return;
    setLoading(true);
    setError(null);
    setSaveMsg(null);
    try {
      const res = await api.adminGrantAllTokens(adminToken, Math.floor(amount));
      setSaveMsg(`Sabhi ${res.updatedCount} students ko +${res.addedTokens} AI Tokens mil gaye!`);
      await loadOverview(adminToken);
    } catch (err) {
      setError(err instanceof Error ? err.message : STRINGS.errors.generic);
    } finally {
      setLoading(false);
    }
  };

  const handleToggleSuspend = async (student: AdminStudentSummary) => {
    if (!adminToken) return;
    setLoading(true);
    setError(null);
    setSaveMsg(null);
    try {
      await api.adminUpdateStudentStatus(adminToken, student.id, {
        suspended: !student.suspended,
      });
      setSaveMsg(
        `${student.name} ka account ${!student.suspended ? 'SUSPEND' : 'ACTIVATE'} kar diya gaya.`,
      );
      await loadOverview(adminToken);
    } catch (err) {
      setError(err instanceof Error ? err.message : STRINGS.errors.generic);
    } finally {
      setLoading(false);
    }
  };

  const handleResetProgress = async (student: AdminStudentSummary) => {
    if (!adminToken) return;
    setLoading(true);
    setError(null);
    setSaveMsg(null);
    try {
      await api.adminUpdateStudentStatus(adminToken, student.id, {
        resetProgress: true,
      });
      setConfirmResetId(null);
      if (inspectedDash?.student.id === student.id) setInspectedDash(null);
      setSaveMsg(`${student.name} ke tests aur progress reset kar diye gaye.`);
      await loadOverview(adminToken);
    } catch (err) {
      setError(err instanceof Error ? err.message : STRINGS.errors.generic);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteStudent = async (id: string, name: string) => {
    if (!adminToken) return;
    setLoading(true);
    setError(null);
    setSaveMsg(null);
    try {
      await api.adminDeleteStudent(adminToken, id);
      setConfirmDeleteId(null);
      if (inspectedDash?.student.id === id) setInspectedDash(null);
      setSaveMsg(`${name} ka user account permanently remove kar diya gaya.`);
      await loadOverview(adminToken);
    } catch (err) {
      setError(err instanceof Error ? err.message : STRINGS.errors.generic);
    } finally {
      setLoading(false);
    }
  };

  const handleToggleInquiry = async (id: string, nextStatus: 'open' | 'resolved') => {
    if (!adminToken) return;
    try {
      const res = await api.adminUpdateInquiry(adminToken, id, nextStatus);
      setOverview((prev) =>
        prev
          ? {
              ...prev,
              inquiries: prev.inquiries.map((i) => (i.id === id ? res.inquiry : i)),
            }
          : prev,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : STRINGS.errors.generic);
    }
  };

  const handleDeleteInquiry = async (id: string) => {
    if (!adminToken) return;
    try {
      await api.adminDeleteInquiry(adminToken, id);
      await loadOverview(adminToken);
    } catch (err) {
      setError(err instanceof Error ? err.message : STRINGS.errors.generic);
    }
  };

  const filteredStudents = useMemo(() => {
    if (!overview) return [];
    const q = searchQuery.trim().toLowerCase();
    return overview.students.filter((s) => {
      if (statusFilter === 'active' && s.suspended) return false;
      if (statusFilter === 'suspended' && !s.suspended) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.school.toLowerCase().includes(q) ||
        (s.whatsappNumber && s.whatsappNumber.includes(q)) ||
        `class ${s.class}`.includes(q)
      );
    });
  }, [overview, searchQuery, statusFilter]);

  if (!adminToken) {
    return (
      <div className="mx-auto max-w-lg px-4 py-12 pb-24">
        <form
          onSubmit={handleAdminVaultSubmit}
          className="space-y-4 rounded-3xl border border-[#aa88ff]/35 bg-[#12152e] p-7 shadow-2xl"
        >
          <div className="text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[#aa88ff]/40 bg-[#5b5bff]/25 text-[#dcd0ff]">
              <ShieldAlert className="h-7 w-7" />
            </div>
            <span className="mt-3 block font-mono-ui text-[10px] uppercase tracking-widest text-[#aa88ff]">
              π Group of Industries · Strict Owner Vault
            </span>
            <h2 className="mt-1 text-xl font-extrabold text-white">
              {vaultConfigured === false
                ? 'Initialize Owner Admin Vault'
                : 'Owner Admin Control Centre'}
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
              {vaultConfigured === false
                ? 'Pehli baar owner Email ID aur apna Admin Passcode set karke Vault lock karo.'
                : 'Sirf authorized owner Email ID aur sahi Admin Passcode dono enter karne par hi admin account khulega.'}
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-100"
            >
              {error}
            </div>
          )}

          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-300">
              <Mail className="h-3.5 w-3.5 text-[#aa88ff]" />
              <span>Owner Email ID</span>
            </label>
            <input
              type="email"
              required
              autoComplete="email"
              value={ownerEmailInput}
              onChange={(e) => setOwnerEmailInput(e.target.value)}
              placeholder="Enter authorized owner email ID"
              maxLength={120}
              className="w-full rounded-2xl border border-white/15 bg-black/40 px-4 py-3 text-sm text-white placeholder:text-slate-500 focus:border-[#aa88ff] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-300">
              <KeyRound className="h-3.5 w-3.5 text-[#aa88ff]" />
              <span>{vaultConfigured === false ? 'Set Owner Passcode' : 'Owner Admin Passcode'}</span>
            </label>
            <div className="relative">
              <input
                type={showPasscode ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={passcodeInput}
                onChange={(e) => setPasscodeInput(e.target.value)}
                placeholder="Enter secret admin passcode"
                maxLength={64}
                className="w-full rounded-2xl border border-white/15 bg-black/40 px-4 py-3 pr-11 text-sm text-white placeholder:text-slate-500 focus:border-[#aa88ff] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPasscode((v) => !v)}
                aria-label={showPasscode ? 'Hide passcode' : 'Show passcode'}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
              >
                {showPasscode ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {vaultConfigured === false && (
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                Confirm Admin Passcode
              </label>
              <input
                type={showPasscode ? 'text' : 'password'}
                required
                value={confirmPasscodeInput}
                onChange={(e) => setConfirmPasscodeInput(e.target.value)}
                placeholder="Re-enter passcode to confirm"
                maxLength={64}
                className="w-full rounded-2xl border border-white/15 bg-black/40 px-4 py-3 text-sm text-white placeholder:text-slate-500 focus:border-[#aa88ff] focus:outline-none"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={authLoading || vaultConfigured === null}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#5b5bff] to-[#aa88ff] px-5 py-3.5 text-xs font-bold text-white shadow-lg transition hover:brightness-110 disabled:opacity-55"
          >
            <Lock className="h-4 w-4" />
            <span>
              {authLoading
                ? 'Verifying Owner Credentials...'
                : vaultConfigured === false
                  ? 'Initialize & Unlock Admin Vault'
                  : 'Verify & Unlock Admin Control Centre'}
            </span>
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 pb-24">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-[#aa88ff]/30 bg-[#12152e] p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#5b5bff] text-white">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-xl font-extrabold text-white">Owner Admin Control Centre</h2>
            <p className="font-mono-ui text-xs text-[#aa88ff]">
              Verified Owner: {overview?.ownerEmail}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadOverview(adminToken)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setAdminToken(null);
              setOverview(null);
              setInspectedDash(null);
            }}
            className="rounded-xl border border-rose-400/30 bg-rose-500/20 px-3.5 py-2 text-xs font-bold text-rose-200 hover:bg-rose-500/30"
          >
            Lock Vault
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-400/40 bg-rose-500/15 px-4 py-2.5 text-xs text-rose-100"
        >
          {error}
        </div>
      )}
      {saveMsg && (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-400/30 bg-emerald-500/15 px-4 py-2.5 text-xs text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{saveMsg}</span>
        </div>
      )}

      {/* KPI Row */}
      {overview && (
        <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-3xl border border-white/10 bg-[#12152e] p-4">
            <div className="text-[11px] text-slate-400">Total Students</div>
            <div className="mt-1 text-2xl font-extrabold text-white tabular-nums">
              {overview.stats.studentsCount}
            </div>
          </div>
          <div className="rounded-3xl border border-white/10 bg-[#12152e] p-4">
            <div className="text-[11px] text-slate-400">AI Token Pool</div>
            <div className="mt-1 text-2xl font-extrabold text-cyan-300 tabular-nums">
              {overview.stats.totalTokensAllocated}
            </div>
          </div>
          <div className="rounded-3xl border border-white/10 bg-[#12152e] p-4">
            <div className="text-[11px] text-slate-400">Suspended Users</div>
            <div className="mt-1 text-2xl font-extrabold text-rose-300 tabular-nums">
              {overview.stats.suspendedCount}
            </div>
          </div>
          <div className="rounded-3xl border border-white/10 bg-[#12152e] p-4">
            <div className="text-[11px] text-slate-400">Test Attempts</div>
            <div className="mt-1 text-2xl font-extrabold text-[#aa88ff] tabular-nums">
              {overview.stats.attemptsCount}
            </div>
          </div>
          <div className="rounded-3xl border border-white/10 bg-[#12152e] p-4">
            <div className="text-[11px] text-slate-400">Certificates</div>
            <div className="mt-1 text-2xl font-extrabold text-emerald-300 tabular-nums">
              {overview.stats.certificatesCount}
            </div>
          </div>
          <div className="rounded-3xl border border-white/10 bg-[#12152e] p-4">
            <div className="text-[11px] text-slate-400">Open Callbacks</div>
            <div className="mt-1 text-2xl font-extrabold text-amber-300 tabular-nums">
              {overview.stats.openInquiriesCount}
            </div>
          </div>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Live Settings & Broadcast Form */}
        <form
          onSubmit={handleSaveSettings}
          className="space-y-4 rounded-3xl border border-white/12 bg-[#12152e] p-6 lg:col-span-5"
        >
          <div className="flex items-center gap-2 text-base font-bold text-white">
            <Megaphone className="h-4 w-4 text-[#aa88ff]" />
            <span>Live Controls, Tokens & Broadcast</span>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-300">
              Founder Announcement Banner (Visible on Home)
            </label>
            <input
              type="text"
              value={announcement}
              onChange={(e) => setAnnouncement(e.target.value)}
              maxLength={300}
              placeholder="e.g. Sunday Mega Maths Live Test at 6 PM!"
              className="w-full rounded-2xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-xs text-white focus:border-[#aa88ff] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="mb-1 block text-[11px] text-slate-300">Pass %</label>
              <input
                type="number"
                min={10}
                max={95}
                value={passPercent}
                onChange={(e) => setPassPercent(Number(e.target.value))}
                className="w-full rounded-xl border border-white/15 bg-black/40 px-2.5 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-slate-300">Test (min)</label>
              <input
                type="number"
                min={2}
                max={120}
                value={testMinutes}
                onChange={(e) => setTestMinutes(Number(e.target.value))}
                className="w-full rounded-xl border border-white/15 bg-black/40 px-2.5 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-cyan-200">Starter Tokens</label>
              <input
                type="number"
                min={0}
                max={100000}
                value={defaultStudentTokens}
                onChange={(e) => setDefaultStudentTokens(Number(e.target.value))}
                className="w-full rounded-xl border border-cyan-400/30 bg-black/40 px-2.5 py-2 text-xs text-white"
              />
            </div>
          </div>

          <div className="space-y-2 rounded-2xl border border-white/10 bg-black/30 p-3.5 text-xs">
            {[
              { label: 'Allow Calculator During Mock Test', checked: calcAllowed, set: setCalcAllowed },
              { label: 'Enable Air & AI Inspiration News', checked: enableAiNews, set: setEnableAiNews },
              {
                label: 'Enable π Crater Hand-Gesture Notebook',
                checked: enableNotebook,
                set: setEnableNotebook,
              },
              {
                label: 'Enable Founder AI Agent (7887222907)',
                checked: enableFounderAgent,
                set: setEnableFounderAgent,
              },
            ].map((toggle) => (
              <label key={toggle.label} className="flex cursor-pointer items-center justify-between gap-2">
                <span className="text-slate-200">{toggle.label}</span>
                <input
                  type="checkbox"
                  checked={toggle.checked}
                  onChange={(e) => toggle.set(e.target.checked)}
                  className="h-4 w-4 accent-[#5b5bff]"
                />
              </label>
            ))}
          </div>

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#5b5bff] py-3 text-xs font-bold text-white hover:bg-[#4949e0] disabled:opacity-60"
          >
            <Save className="h-4 w-4" />
            <span>Save & Push Live</span>
          </button>
        </form>

        {/* Founder AI Agent Callback Inbox */}
        <div className="space-y-3 rounded-3xl border border-white/12 bg-[#12152e] p-6 lg:col-span-7">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-base font-bold text-white">
              <MessageSquare className="h-4 w-4 text-[#aa88ff]" />
              <span>Shashwat Callback & Agent Inbox ({overview?.inquiries.length ?? 0})</span>
            </div>
          </div>

          {!overview || overview.inquiries.length === 0 ? (
            <p className="rounded-2xl border border-white/10 bg-black/25 p-6 text-center text-xs text-slate-400">
              Abhi koi callback message nahi aaya hai. Jab koi Mobile: 7887222907 AI Agent par message
              chhodega, wo yahan dikhega.
            </p>
          ) : (
            <div className="max-h-80 space-y-2.5 overflow-y-auto pr-1">
              {overview.inquiries.map((inq) => (
                <div
                  key={inq.id}
                  className="rounded-2xl border border-white/10 bg-black/30 p-3.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-bold text-white">{inq.visitorName}</span>
                      <span className="mx-1.5 text-slate-500">·</span>
                      <span className="font-mono-ui text-[#aa88ff]">{inq.contact}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          void handleToggleInquiry(inq.id, inq.status === 'open' ? 'resolved' : 'open')
                        }
                        className={`rounded-lg px-2.5 py-1 text-[10px] font-bold ${
                          inq.status === 'resolved'
                            ? 'bg-emerald-500/20 text-emerald-200'
                            : 'bg-amber-500/20 text-amber-200'
                        }`}
                      >
                        {inq.status === 'resolved' ? 'RESOLVED' : 'MARK RESOLVED'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteInquiry(inq.id)}
                        aria-label="Delete callback inquiry"
                        className="rounded-lg bg-rose-500/15 p-1 text-rose-300 hover:bg-rose-500/30"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <p className="mt-1.5 text-slate-200">{inq.message}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Students Directory: Token Allocation, Suspend, Reset & Remove Controls */}
      {overview && (
        <div className="space-y-4 rounded-3xl border border-white/12 bg-[#12152e] p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-base font-bold text-white">
              <Users className="h-4 w-4 text-[#aa88ff]" />
              <span>User Control & AI Token Manager ({filteredStudents.length})</span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 rounded-xl border border-cyan-400/30 bg-cyan-500/10 px-2.5 py-1.5 text-xs">
                <Coins className="h-3.5 w-3.5 text-cyan-300" />
                <input
                  type="number"
                  min={1}
                  max={100000}
                  value={bulkGrantAmount}
                  onChange={(e) => setBulkGrantAmount(e.target.value)}
                  className="w-16 bg-transparent text-center font-mono-ui text-xs text-white focus:outline-none"
                  aria-label="Bulk token amount"
                />
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void handleGrantAllTokens(Number(bulkGrantAmount))}
                  className="rounded-lg bg-cyan-500 px-2.5 py-1 text-[11px] font-bold text-black hover:bg-cyan-400 disabled:opacity-50"
                >
                  Grant All
                </button>
              </div>
              {inspectedDash && (
                <button
                  type="button"
                  onClick={() => setInspectedDash(null)}
                  className="text-xs font-semibold text-[#aa88ff] hover:underline"
                >
                  Close Analytics Preview
                </button>
              )}
            </div>
          </div>

          {/* Search & Status Filter */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-[220px] flex-1">
              <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search student name, school, class ya WhatsApp no..."
                className="w-full rounded-xl border border-white/15 bg-black/40 py-2 pl-9 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-[#aa88ff] focus:outline-none"
              />
            </div>
            <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-black/30 p-1 text-xs">
              {(['all', 'active', 'suspended'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setStatusFilter(f)}
                  className={`rounded-lg px-3 py-1 font-semibold capitalize transition ${
                    statusFilter === f
                      ? 'bg-[#5b5bff] text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          {filteredStudents.length === 0 ? (
            <p className="rounded-2xl border border-white/10 bg-black/25 p-6 text-center text-xs text-slate-400">
              Koi matching student nahi mila.
            </p>
          ) : (
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {filteredStudents.map((s) => {
                const customVal = customTokenInputs[s.id] ?? String(s.tokensRemaining);
                return (
                  <div
                    key={s.id}
                    className={`flex flex-col justify-between rounded-2xl border p-4 transition ${
                      s.suspended
                        ? 'border-rose-400/40 bg-rose-950/20'
                        : 'border-white/10 bg-black/30'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="truncate font-bold text-white">{s.name}</span>
                          {s.suspended && (
                            <span className="rounded-md bg-rose-500/25 px-1.5 py-0.5 font-mono-ui text-[9px] font-bold text-rose-200">
                              SUSPENDED
                            </span>
                          )}
                        </div>
                        <span className="font-mono-ui text-xs text-[#aa88ff]">{s.overallPercent}%</span>
                      </div>
                      <div className="mt-0.5 text-xs text-slate-400">
                        Class {s.class} · {s.school}
                        {s.whatsappNumber ? ` · 📱 ${s.whatsappNumber}` : ''}
                      </div>
                      <div className="mt-1 text-[11px] text-slate-400">
                        Chapters: {s.chaptersCompleted}/{s.chaptersTotal} · Notes: {s.notesCount} · Lang:{' '}
                        {s.preferredLanguage}
                      </div>

                      {/* AI Token Balance Box */}
                      <div className="mt-3 rounded-xl border border-cyan-400/25 bg-cyan-500/10 p-2.5 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="inline-flex items-center gap-1 font-semibold text-cyan-200">
                            <Sparkles className="h-3 w-3" />
                            <span>AI Tokens Remaining</span>
                          </span>
                          <span className="font-mono-ui font-bold text-white tabular-nums">
                            {s.tokensRemaining}{' '}
                            <span className="text-[10px] font-normal text-slate-400">
                              (used {s.aiTokensUsed})
                            </span>
                          </span>
                        </div>

                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            disabled={loading}
                            onClick={() => void handleUpdateTokens(s, 'add', 100)}
                            className="rounded-lg bg-white/10 px-2 py-1 text-[10px] font-bold text-cyan-200 hover:bg-white/20"
                          >
                            +100
                          </button>
                          <button
                            type="button"
                            disabled={loading}
                            onClick={() => void handleUpdateTokens(s, 'add', 500)}
                            className="rounded-lg bg-white/10 px-2 py-1 text-[10px] font-bold text-cyan-200 hover:bg-white/20"
                          >
                            +500
                          </button>
                          <input
                            type="number"
                            min={0}
                            max={1000000}
                            value={customVal}
                            onChange={(e) =>
                              setCustomTokenInputs((prev) => ({
                                ...prev,
                                [s.id]: e.target.value,
                              }))
                            }
                            aria-label={`Set tokens for ${s.name}`}
                            className="w-20 rounded-lg border border-white/15 bg-black/40 px-2 py-1 text-center font-mono-ui text-[11px] text-white"
                          />
                          <button
                            type="button"
                            disabled={loading}
                            onClick={() => void handleUpdateTokens(s, 'set', Number(customVal))}
                            className="rounded-lg bg-cyan-500 px-2.5 py-1 text-[10px] font-bold text-black hover:bg-cyan-400"
                          >
                            Set
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Action Controls */}
                    <div className="mt-3 space-y-2 border-t border-white/10 pt-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleInspectStudent(s.id)}
                          className="rounded-lg bg-[#5b5bff]/25 px-2.5 py-1 text-[11px] font-semibold text-[#dcd0ff] hover:bg-[#5b5bff]/40"
                        >
                          Inspect
                        </button>

                        <button
                          type="button"
                          disabled={loading}
                          onClick={() => void handleToggleSuspend(s)}
                          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                            s.suspended
                              ? 'bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                              : 'bg-amber-500/20 text-amber-200 hover:bg-amber-500/30'
                          }`}
                        >
                          {s.suspended ? (
                            <>
                              <UserCheck className="h-3 w-3" />
                              <span>Activate</span>
                            </>
                          ) : (
                            <>
                              <Ban className="h-3 w-3" />
                              <span>Suspend</span>
                            </>
                          )}
                        </button>

                        {confirmResetId !== s.id ? (
                          <button
                            type="button"
                            onClick={() => setConfirmResetId(s.id)}
                            title="Reset student progress"
                            className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[11px] text-slate-200 hover:bg-white/20"
                          >
                            <RotateCcw className="h-3 w-3" />
                            <span>Reset</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handleResetProgress(s)}
                            className="rounded-lg bg-amber-600 px-2 py-1 text-[11px] font-bold text-white"
                          >
                            Confirm Reset
                          </button>
                        )}

                        {confirmDeleteId !== s.id ? (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(s.id)}
                            aria-label={`Remove ${s.name}`}
                            className="inline-flex items-center gap-1 rounded-lg bg-rose-500/15 px-2 py-1 text-[11px] text-rose-300 hover:bg-rose-500/30"
                          >
                            <Trash2 className="h-3 w-3" />
                            <span>Remove</span>
                          </button>
                        ) : (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => void handleDeleteStudent(s.id, s.name)}
                              className="rounded-lg bg-rose-600 px-2 py-1 text-[10px] font-bold text-white"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded-lg bg-white/10 px-2 py-1 text-[10px] text-slate-300"
                            >
                              No
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {inspectedDash && (
            <div className="mt-6 border-t border-white/10 pt-6">
              <h3 className="mb-3 text-sm font-bold text-[#dcd0ff]">
                Inspecting: {inspectedDash.student.name} (Class {inspectedDash.student.class})
              </h3>
              <AnalyticsCharts data={inspectedDash} />
            </div>
          )}
        </div>
      )}
    </div>
  );
};
