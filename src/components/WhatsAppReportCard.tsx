import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  MessageCircle,
  Send,
  Share2,
  Sparkles,
} from 'lucide-react';
import { api } from '../api/client';
import { auth } from '../firebase';
import { syncStudentToFirestore } from '../services/firebaseDb';
import { STRINGS } from '../strings';
import type { ReportScope, Student, StudentReportSummary } from '../types';
import { PiLogo } from './PiLogo';

interface WhatsAppReportCardProps {
  student: Student;
  latestAttemptId?: string;
  autoSentNotification?: boolean;
  onStudentUpdated?: (student: Student) => void;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawPiEmblem(ctx: CanvasRenderingContext2D, cx: number, cy: number, radius: number) {
  ctx.save();
  const grad = ctx.createLinearGradient(cx - radius, cy - radius, cx + radius, cy + radius);
  grad.addColorStop(0, '#5b5bff');
  grad.addColorStop(1, '#aa88ff');

  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(91, 91, 255, 0.16)';
  ctx.fill();
  ctx.lineWidth = Math.max(3, radius * 0.12);
  ctx.strokeStyle = grad;
  ctx.stroke();

  const scale = (radius * 2) / 64;
  ctx.translate(cx - radius, cy - radius);
  ctx.scale(scale, scale);

  ctx.lineCap = 'round';
  ctx.lineWidth = 4;

  // Top bar of π
  ctx.strokeStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(17, 24.5);
  ctx.bezierCurveTo(19.5, 22, 22.5, 22, 25.5, 22);
  ctx.lineTo(47, 22);
  ctx.stroke();

  // Left leg of π
  ctx.beginPath();
  ctx.moveTo(27.5, 22.5);
  ctx.lineTo(24.2, 42.5);
  ctx.stroke();

  // Right leg of π
  ctx.strokeStyle = '#aa88ff';
  ctx.beginPath();
  ctx.moveTo(38.5, 22.5);
  ctx.lineTo(38.2, 38.5);
  ctx.bezierCurveTo(38.2, 41.5, 40, 43.2, 42.5, 42.8);
  ctx.bezierCurveTo(44.2, 42.5, 45.4, 41.3, 46, 39.8);
  ctx.stroke();
  ctx.restore();
}

function renderReportCardBlob(
  report: StudentReportSummary,
  scope: ReportScope,
  phoneDisplay: string,
): Promise<Blob | null> {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1420;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Promise.resolve(null);

  // Dark Cosmic Background
  const bgGrad = ctx.createLinearGradient(0, 0, 1080, 1420);
  bgGrad.addColorStop(0, '#070917');
  bgGrad.addColorStop(0.55, '#0f1330');
  bgGrad.addColorStop(1, '#090b1d');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, 1080, 1420);

  // Subtle decorative glow orbs
  const orb1 = ctx.createRadialGradient(140, 140, 10, 140, 140, 380);
  orb1.addColorStop(0, 'rgba(91, 91, 255, 0.25)');
  orb1.addColorStop(1, 'rgba(91, 91, 255, 0)');
  ctx.fillStyle = orb1;
  ctx.fillRect(0, 0, 1080, 700);

  const orb2 = ctx.createRadialGradient(930, 1180, 10, 930, 1180, 420);
  orb2.addColorStop(0, 'rgba(170, 136, 255, 0.2)');
  orb2.addColorStop(1, 'rgba(170, 136, 255, 0)');
  ctx.fillStyle = orb2;
  ctx.fillRect(200, 600, 880, 820);

  // Outer Card Border
  drawRoundedRect(ctx, 40, 40, 1000, 1340, 40);
  ctx.strokeStyle = 'rgba(170, 136, 255, 0.35)';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Header Brand + π Logo
  drawPiEmblem(ctx, 138, 138, 56);
  ctx.fillStyle = '#aa88ff';
  ctx.font = 'bold 20px monospace';
  ctx.fillText('OFFICIAL STUDENT REPORT · π GROUP OF INDUSTRIES', 220, 110);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 46px sans-serif';
  ctx.fillText('π Pi — AI Teacher Report', 220, 162);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '24px sans-serif';
  ctx.fillText(`Date: ${report.oneDay.dateLabel}   |   Scope: ${scope === '1day' ? '1-Day Today' : scope === 'all' ? 'All-Time' : '1-Day + All-Time'}`, 220, 200);

  // Student Identity Card
  drawRoundedRect(ctx, 76, 240, 928, 152, 26);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 38px sans-serif';
  ctx.fillText(report.student.name, 112, 304);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '25px sans-serif';
  ctx.fillText(`Class ${report.student.class} · ${report.student.school}`, 112, 352);

  ctx.fillStyle = '#34d399';
  ctx.font = 'bold 24px monospace';
  ctx.textAlign = 'right';
  ctx.fillText(phoneDisplay ? `WhatsApp: +${phoneDisplay}` : 'π Student ID Verified', 970, 330);
  ctx.textAlign = 'left';

  let cursorY = 424;

  // Latest Test Banner if available
  if (report.latestTest) {
    const t = report.latestTest;
    drawRoundedRect(ctx, 76, cursorY, 928, 174, 26);
    ctx.fillStyle = t.passed ? 'rgba(16, 185, 129, 0.12)' : 'rgba(245, 158, 11, 0.12)';
    ctx.fill();
    ctx.strokeStyle = t.passed ? 'rgba(52, 211, 153, 0.45)' : 'rgba(251, 191, 36, 0.45)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = t.passed ? '#6ee7b7' : '#fcd34d';
    ctx.font = 'bold 20px monospace';
    ctx.fillText(`LATEST TEST RESULT · ${t.passed ? 'PASS' : 'NEEDS REVISION'}`, 112, cursorY + 46);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 32px sans-serif';
    ctx.fillText(`${t.chapterTitle} (${t.subject})`, 112, cursorY + 95);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '22px sans-serif';
    const weakText =
      t.wrongTopics.length > 0
        ? `Revise: ${t.wrongTopics.slice(0, 3).join(', ')}`
        : 'All concepts answered strongly!';
    ctx.fillText(weakText.slice(0, 56), 112, cursorY + 138);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 48px monospace';
    ctx.fillText(`${t.percentage}%`, 970, cursorY + 96);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '22px monospace';
    ctx.fillText(`${t.score}/${t.maxScore} marks`, 970, cursorY + 136);
    ctx.textAlign = 'left';

    cursorY += 206;
  }

  // 1-Day Section
  if (scope === '1day' || scope === 'both') {
    const d = report.oneDay;
    drawRoundedRect(ctx, 76, cursorY, 928, 232, 26);
    ctx.fillStyle = 'rgba(91, 91, 255, 0.12)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(170, 136, 255, 0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#dcd0ff';
    ctx.font = 'bold 22px monospace';
    ctx.fillText(`1-DAY REPORT · TODAY (${d.dateLabel})`, 112, cursorY + 46);

    const colW = 285;
    const stats = [
      { label: 'Tests Today', val: `${d.testsTaken}` },
      { label: "Today's Avg", val: `${d.averagePercent}%` },
      { label: 'Study Mins Today', val: `${d.studyMinutes}m` },
    ];
    stats.forEach((st, idx) => {
      const bx = 112 + idx * colW;
      drawRoundedRect(ctx, bx, cursorY + 70, 262, 102, 18);
      ctx.fillStyle = 'rgba(5, 6, 15, 0.65)';
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 38px monospace';
      ctx.fillText(st.val, bx + 22, cursorY + 124);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '20px sans-serif';
      ctx.fillText(st.label, bx + 22, cursorY + 156);
    });

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '21px sans-serif';
    const chLine =
      d.chaptersAttempted.length > 0
        ? `Chapters Today: ${d.chaptersAttempted.slice(0, 2).join(', ')}`
        : 'Chapters Today: Attempt a mock test to log today’s score';
    ctx.fillText(chLine.slice(0, 68), 112, cursorY + 208);

    cursorY += 264;
  }

  // All-Time Section
  if (scope === 'all' || scope === 'both') {
    const a = report.allTime;
    const boxH = scope === 'all' ? 500 : 390;
    drawRoundedRect(ctx, 76, cursorY, 928, boxH, 26);
    ctx.fillStyle = 'rgba(18, 21, 46, 0.9)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#aa88ff';
    ctx.font = 'bold 22px monospace';
    ctx.fillText('ALL-TIME CUMULATIVE STUDENT REPORT', 112, cursorY + 48);

    const metricCols = [
      { label: 'Overall Score', val: `${a.overallPercent}%`, color: '#ffffff' },
      { label: 'Maths', val: `${a.mathsPercent}%`, color: '#93c5fd' },
      { label: 'Science', val: `${a.sciencePercent}%`, color: '#6ee7b7' },
      { label: 'Chapters Pass', val: `${a.chaptersCompleted}/${a.chaptersTotal}`, color: '#dcd0ff' },
    ];
    metricCols.forEach((m, idx) => {
      const mx = 112 + idx * 218;
      drawRoundedRect(ctx, mx, cursorY + 72, 200, 108, 18);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
      ctx.fill();
      ctx.fillStyle = m.color;
      ctx.font = 'bold 34px monospace';
      ctx.fillText(m.val, mx + 18, cursorY + 126);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '19px sans-serif';
      ctx.fillText(m.label, mx + 18, cursorY + 160);
    });

    ctx.fillStyle = '#e2e8f0';
    ctx.font = '23px sans-serif';
    ctx.fillText(
      `Total Tests: ${a.totalTestsTaken}  ·  Study Time: ${a.totalStudyMinutes} mins  ·  π Notes: ${a.notesSaved}  ·  3D Shapes: ${a.figuresExplored}`,
      112,
      cursorY + 225,
    );

    ctx.fillStyle = '#6ee7b7';
    ctx.font = '22px sans-serif';
    ctx.fillText(
      `Strong: ${a.strongTopics.length > 0 ? a.strongTopics.slice(0, 3).join(', ') : 'Building mastery...'}`,
      112,
      cursorY + 275,
    );

    ctx.fillStyle = '#fcd34d';
    ctx.fillText(
      `Revise: ${a.weakTopics.length > 0 ? a.weakTopics.slice(0, 3).join(', ') : 'No weak topics pending'}`,
      112,
      cursorY + 320,
    );

    if (a.certificateEligible) {
      ctx.fillStyle = '#a78bfa';
      ctx.font = 'bold 22px monospace';
      ctx.fillText('★ CLASS 10 VERIFIED CERTIFICATE UNLOCKED', 112, cursorY + 365);
    }
  }

  // Footer Branding with mini π mark
  drawPiEmblem(ctx, 104, 1322, 24);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText('π Pi — AI Teacher · Class 6–10 NCERT', 144, 1318);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '19px sans-serif';
  ctx.fillText('Made by Shashwat Singh Tomar · π Group of Industries', 144, 1346);

  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}

export const WhatsAppReportCard: React.FC<WhatsAppReportCardProps> = ({
  student,
  latestAttemptId,
  autoSentNotification = false,
  onStudentUpdated,
}) => {
  const [scope, setScope] = useState<ReportScope>('both');
  const [phoneInput, setPhoneInput] = useState(student.whatsappNumber || '');
  const [saveToProfile, setSaveToProfile] = useState(true);
  const [report, setReport] = useState<StudentReportSummary | null>(null);
  const [messageText, setMessageText] = useState('');
  const [waMeUrl, setWaMeUrl] = useState('');
  const [cloudConfigured, setCloudConfigured] = useState(false);

  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [sentNotice, setSentNotice] = useState<string | null>(
    autoSentNotification && student.whatsappNumber
      ? `Auto-sent on WhatsApp (+${student.whatsappNumber})!`
      : null,
  );
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadSummary = useCallback(
    async (nextScope: ReportScope) => {
      setLoading(true);
      setError(null);
      try {
        const res = await api.getReportSummary(nextScope, latestAttemptId);
        setReport(res.report);
        setMessageText(res.messageText);
        setWaMeUrl(res.waMeUrl);
        setCloudConfigured(res.whatsappCloudConfigured);
      } catch (err) {
        setError(err instanceof Error ? err.message : STRINGS.errors.generic);
      } finally {
        setLoading(false);
      }
    },
    [latestAttemptId],
  );

  useEffect(() => {
    void loadSummary(scope);
  }, [scope, loadSummary]);

  const handlePrepareOrSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setError(null);
    setSentNotice(null);
    try {
      const res = await api.sendWhatsAppReport({
        whatsappNumber: phoneInput.trim(),
        scope,
        latestAttemptId,
        saveNumber: saveToProfile,
      });
      setReport(res.report);
      setMessageText(res.messageText);
      setWaMeUrl(res.waMeUrl);
      setPhoneInput(res.whatsappNumber);

      if (saveToProfile) {
        const updatedStudent: Student = { ...student, whatsappNumber: res.whatsappNumber };
        onStudentUpdated?.(updatedStudent);
        if (auth?.currentUser && auth.currentUser.emailVerified) {
          void syncStudentToFirestore(
            auth.currentUser,
            student.class,
            student.school,
            student.name,
            { whatsappNumber: res.whatsappNumber },
          ).catch(() => {});
        }
      }

      if (res.sentViaApi) {
        setSentNotice(
          `Direct WhatsApp Cloud API se report +${res.whatsappNumber} par bhej di gayi!`,
        );
      } else {
        setSentNotice(
          `Report +${res.whatsappNumber} ke liye ready hai! Neeche "Open WhatsApp" button se turant bhejo.`,
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : STRINGS.errors.generic);
    } finally {
      setSending(false);
    }
  };

  const handleDownloadCard = async () => {
    if (!report) return;
    const digits = phoneInput.replace(/[^\d]/g, '') || student.whatsappNumber || '';
    const blob = await renderReportCardBlob(report, scope, digits);
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pi-student-report-${student.name.toLowerCase().replace(/\s+/g, '-')}-${scope}.png`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleShareCard = async () => {
    if (!report) return;
    const digits = phoneInput.replace(/[^\d]/g, '') || student.whatsappNumber || '';
    const blob = await renderReportCardBlob(report, scope, digits);
    if (!blob) return;
    const file = new File(
      [blob],
      `pi-student-report-${student.name.toLowerCase().replace(/\s+/g, '-')}.png`,
      { type: 'image/png' },
    );
    const nav = navigator as Navigator & {
      canShare?: (data: ShareData) => boolean;
    };
    if (typeof nav.share === 'function' && nav.canShare?.({ files: [file] })) {
      try {
        await nav.share({
          title: `π Pi Student Report — ${student.name}`,
          text: messageText,
          files: [file],
        });
        return;
      } catch {
        // user cancelled or fallback to download
      }
    }
    await handleDownloadCard();
  };

  const handleCopyText = async () => {
    if (!messageText) return;
    try {
      await navigator.clipboard.writeText(messageText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard restriction
    }
  };

  const liveWaHref = (() => {
    const digits = phoneInput.replace(/[^\d]/g, '').replace(/^0+/, '');
    const normalized = digits.length === 10 && /^[6-9]/.test(digits) ? `91${digits}` : digits;
    if (normalized && messageText) {
      return `https://wa.me/${normalized}?text=${encodeURIComponent(messageText)}`;
    }
    return waMeUrl || `https://wa.me/?text=${encodeURIComponent(messageText)}`;
  })();

  return (
    <section className="rounded-3xl border border-emerald-400/35 bg-gradient-to-br from-[#0e1928] via-[#121530] to-[#141129] p-6 shadow-2xl">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <PiLogo size={44} />
          <div>
            <div className="inline-flex items-center gap-1.5 font-mono-ui text-[10px] uppercase tracking-widest text-emerald-300">
              <MessageCircle className="h-3.5 w-3.5" />
              <span>WhatsApp Report · π Logo Card</span>
            </div>
            <h3 className="text-lg font-extrabold text-white">
              Student 1-Day & All-Time Report
            </h3>
          </div>
        </div>

        {/* Scope Switcher */}
        <div className="flex items-center gap-1 rounded-2xl border border-white/10 bg-black/35 p-1">
          {(
            [
              { id: '1day', label: '1-Day Today' },
              { id: 'all', label: 'All-Time' },
              { id: 'both', label: '1-Day + All' },
            ] as Array<{ id: ReportScope; label: string }>
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setScope(item.id)}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                scope === item.id
                  ? 'bg-emerald-500 text-black'
                  : 'text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="mt-4 rounded-xl border border-rose-400/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-100">
          {error}
        </div>
      )}

      {sentNotice && (
        <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3.5 py-2.5 text-xs font-medium text-emerald-100">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-300" />
          <span>{sentNotice}</span>
        </div>
      )}

      {loading && !report ? (
        <div className="py-8 text-center font-mono-ui text-xs text-[#aa88ff]">
          π Student Report taiyaar ho raha hai...
        </div>
      ) : (
        report && (
          <div className="mt-5 grid gap-5 lg:grid-cols-12">
            {/* Branded Preview Card with π Logo */}
            <div className="space-y-3 rounded-2xl border border-white/12 bg-black/45 p-4 lg:col-span-6">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <div className="flex items-center gap-2.5">
                  <PiLogo size={32} />
                  <div>
                    <div className="text-xs font-bold text-white">{report.student.name}</div>
                    <div className="text-[11px] text-slate-400">
                      Class {report.student.class} · {report.student.school}
                    </div>
                  </div>
                </div>
                <span className="rounded-lg bg-[#5b5bff]/25 px-2 py-0.5 font-mono-ui text-[10px] text-[#dcd0ff]">
                  {report.oneDay.dateLabel}
                </span>
              </div>

              {(scope === '1day' || scope === 'both') && (
                <div className="rounded-2xl border border-[#aa88ff]/25 bg-[#5b5bff]/10 p-3">
                  <div className="mb-2 flex items-center justify-between text-[11px] font-bold text-[#dcd0ff]">
                    <span>☀️ 1-Day Report (Today)</span>
                    <span>{report.oneDay.studyMinutes} mins</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-xl bg-black/35 p-2">
                      <div className="font-mono-ui text-sm font-bold text-white">
                        {report.oneDay.testsTaken}
                      </div>
                      <div className="text-[10px] text-slate-400">Tests</div>
                    </div>
                    <div className="rounded-xl bg-black/35 p-2">
                      <div className="font-mono-ui text-sm font-bold text-emerald-300">
                        {report.oneDay.averagePercent}%
                      </div>
                      <div className="text-[10px] text-slate-400">Today Avg</div>
                    </div>
                    <div className="rounded-xl bg-black/35 p-2">
                      <div className="font-mono-ui text-sm font-bold text-[#aa88ff]">
                        {report.oneDay.bestPercent}%
                      </div>
                      <div className="text-[10px] text-slate-400">Best</div>
                    </div>
                  </div>
                </div>
              )}

              {(scope === 'all' || scope === 'both') && (
                <div className="rounded-2xl border border-white/10 bg-white/5 p-3">
                  <div className="mb-2 flex items-center justify-between text-[11px] font-bold text-emerald-300">
                    <span>🏆 All-Time Cumulative Report</span>
                    <span>{report.allTime.totalTestsTaken} Tests</span>
                  </div>
                  <div className="grid grid-cols-4 gap-2 text-center">
                    <div className="rounded-xl bg-black/35 p-2">
                      <div className="font-mono-ui text-sm font-bold text-white">
                        {report.allTime.overallPercent}%
                      </div>
                      <div className="text-[10px] text-slate-400">Overall</div>
                    </div>
                    <div className="rounded-xl bg-black/35 p-2">
                      <div className="font-mono-ui text-sm font-bold text-sky-300">
                        {report.allTime.mathsPercent}%
                      </div>
                      <div className="text-[10px] text-slate-400">Maths</div>
                    </div>
                    <div className="rounded-xl bg-black/35 p-2">
                      <div className="font-mono-ui text-sm font-bold text-emerald-300">
                        {report.allTime.sciencePercent}%
                      </div>
                      <div className="text-[10px] text-slate-400">Science</div>
                    </div>
                    <div className="rounded-xl bg-black/35 p-2">
                      <div className="font-mono-ui text-sm font-bold text-[#dcd0ff]">
                        {report.allTime.chaptersCompleted}/{report.allTime.chaptersTotal}
                      </div>
                      <div className="text-[10px] text-slate-400">Pass</div>
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300">
                    <span>π Notes: {report.allTime.notesSaved}</span>
                    <span>3D Lab Shapes: {report.allTime.figuresExplored}</span>
                    <span>Total Time: {report.allTime.totalStudyMinutes}m</span>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void handleShareCard()}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#5b5bff] to-[#aa88ff] px-3 py-2.5 text-xs font-bold text-white hover:brightness-110"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  <span>Share Card (with π Logo)</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDownloadCard()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3 py-2.5 text-xs font-semibold text-white hover:bg-white/15"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>PNG</span>
                </button>
              </div>
            </div>

            {/* Mobile Number + WhatsApp Send Controls */}
            <form onSubmit={handlePrepareOrSend} className="flex flex-col justify-between gap-3 lg:col-span-6">
              <div className="space-y-3">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-200">
                    Student / Parent WhatsApp Mobile Number
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="tel"
                      value={phoneInput}
                      onChange={(e) => setPhoneInput(e.target.value)}
                      placeholder="e.g. 9876543210 ya +919876543210"
                      className="w-full rounded-2xl border border-white/15 bg-black/45 px-4 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={sending}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-2xl bg-[#5b5bff] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#4949e0] disabled:opacity-60"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>{sending ? 'Preparing...' : cloudConfigured ? 'Auto-Send' : 'Save & Ready'}</span>
                    </button>
                  </div>
                  <label className="mt-2 inline-flex cursor-pointer items-center gap-2 text-[11px] text-slate-300">
                    <input
                      type="checkbox"
                      checked={saveToProfile}
                      onChange={(e) => setSaveToProfile(e.target.checked)}
                      className="accent-emerald-400"
                    />
                    <span>Har test ke baad ke liye mera mobile no. save rakho</span>
                  </label>
                </div>

                <div className="rounded-2xl border border-white/10 bg-black/40 p-3">
                  <div className="mb-1.5 flex items-center justify-between text-[11px] text-slate-400">
                    <span className="inline-flex items-center gap-1 text-emerald-300">
                      <Sparkles className="h-3 w-3" />
                      <span>WhatsApp Message Preview (π Pi Branded)</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopyText()}
                      className="inline-flex items-center gap-1 text-slate-300 hover:text-white"
                    >
                      <Copy className="h-3 w-3" />
                      <span>{copied ? 'Copied!' : 'Copy'}</span>
                    </button>
                  </div>
                  <pre className="max-h-36 overflow-y-auto whitespace-pre-wrap font-sans text-[11px] leading-relaxed text-slate-200">
                    {messageText}
                  </pre>
                </div>
              </div>

              <a
                href={liveWaHref}
                target="_blank"
                rel="noopener noreferrer"
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-5 py-3.5 text-sm font-extrabold text-black shadow-lg transition hover:bg-emerald-400"
              >
                <MessageCircle className="h-4 w-4" />
                <span>
                  {phoneInput.trim()
                    ? `WhatsApp par Report Bhejo (${phoneInput.trim()})`
                    : 'WhatsApp Kholo & Report Bhejo'}
                </span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </form>
          </div>
        )
      )}
    </section>
  );
};
