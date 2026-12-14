import { buildStudentDashboard, getCertificateStatus } from './analytics.ts';
import { normalizeWhatsappNumber } from './auth.ts';
import { config } from './config.ts';
import { contentCatalog } from './content.ts';
import type { Store } from './store/types.ts';
import type { Attempt, ReportScope, Student, StudentReportSummary } from './types.ts';

function isSameCalendarDayIst(iso: string, refDate: Date): boolean {
  try {
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    return fmt.format(new Date(iso)) === fmt.format(refDate);
  } catch {
    return Date.now() - new Date(iso).getTime() <= 24 * 60 * 60 * 1000;
  }
}

function formatDateLabelIst(refDate: Date): string {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(refDate);
  } catch {
    return refDate.toISOString().slice(0, 10);
  }
}

export async function buildStudentReportSummary(
  store: Store,
  student: Student,
  latestAttemptId?: string,
): Promise<StudentReportSummary> {
  const now = new Date();
  const [dashboard, attempts, notes, certStatus, runtime] = await Promise.all([
    buildStudentDashboard(store, student),
    store.listAttemptsByStudent(student.id),
    store.listNotesByStudent(student.id),
    getCertificateStatus(store, student.id),
    store.getRuntimeSettings(),
  ]);

  const sortedAttempts = [...attempts].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );

  let latestAtt: Attempt | undefined = latestAttemptId
    ? sortedAttempts.find((a) => a.id === latestAttemptId)
    : sortedAttempts[0];

  const todayAttempts = sortedAttempts.filter((a) => isSameCalendarDayIst(a.createdAt, now));
  const todayTestsTaken = todayAttempts.length;
  const todayAvg =
    todayTestsTaken > 0
      ? Math.round(todayAttempts.reduce((acc, a) => acc + a.percentage, 0) / todayTestsTaken)
      : 0;
  const todayBest =
    todayTestsTaken > 0 ? Math.max(...todayAttempts.map((a) => a.percentage)) : 0;
  const todaySec = todayAttempts.reduce((acc, a) => acc + (a.timeSpentSec || 0), 0);
  const todayChapters = Array.from(
    new Set(
      todayAttempts.map(
        (a) => contentCatalog.chaptersById.get(a.chapterId)?.title || a.chapterId,
      ),
    ),
  );
  const todayWeak = Array.from(
    new Set(todayAttempts.flatMap((a) => a.wrongTopics || [])),
  ).slice(0, 8);

  const latestChapter = latestAtt
    ? contentCatalog.chaptersById.get(latestAtt.chapterId)
    : undefined;

  return {
    generatedAt: now.toISOString(),
    student: {
      id: student.id,
      name: student.name,
      class: student.class,
      school: student.school,
      whatsappNumber: student.whatsappNumber,
    },
    ...(latestAtt
      ? {
          latestTest: {
            attemptId: latestAtt.id,
            chapterTitle: latestChapter?.title || latestAtt.chapterId,
            subject: latestAtt.subject,
            score: latestAtt.score,
            maxScore: latestAtt.maxScore,
            percentage: latestAtt.percentage,
            passed: latestAtt.percentage >= runtime.passPercent,
            timeSpentSec: latestAtt.timeSpentSec,
            wrongTopics: latestAtt.wrongTopics,
          },
        }
      : {}),
    oneDay: {
      dateLabel: formatDateLabelIst(now),
      testsTaken: todayTestsTaken,
      averagePercent: todayAvg,
      bestPercent: todayBest,
      studyMinutes: Math.max(todayTestsTaken > 0 ? 1 : 0, Math.round(todaySec / 60)),
      chaptersAttempted: todayChapters,
      weakTopicsToday: todayWeak,
    },
    allTime: {
      overallPercent: dashboard.overallPercent,
      mathsPercent: dashboard.subjectPercentages.Maths,
      sciencePercent: dashboard.subjectPercentages.Science,
      chaptersCompleted: dashboard.chaptersCompleted,
      chaptersTotal: dashboard.chaptersTotal,
      totalTestsTaken: sortedAttempts.length,
      totalStudyMinutes: dashboard.timeSpent.totalMinutes,
      notesSaved: notes.length,
      videosWatched: dashboard.videosWatched,
      figuresExplored: dashboard.figuresExplored,
      strongTopics: dashboard.strongTopics.map((t) => t.topic).slice(0, 5),
      weakTopics: dashboard.weakTopics.map((t) => t.topic).slice(0, 5),
      certificateEligible: certStatus.eligible,
    },
  };
}

export function buildWhatsappReportText(
  report: StudentReportSummary,
  scope: ReportScope = 'both',
): string {
  const lines: string[] = [
    `*π Pi — AI Teacher | Official Student Report*`,
    `━━━━━━━━━━━━━━━━━━━━━━`,
    `👤 *Student:* ${report.student.name}`,
    `🏫 *Class:* ${report.student.class} · ${report.student.school}`,
    `📅 *Date:* ${report.oneDay.dateLabel}`,
  ];

  if (report.latestTest) {
    const t = report.latestTest;
    lines.push(
      ``,
      `📝 *Latest Test Result (${t.passed ? 'PASS ✅' : 'REVISE 📖'}):*`,
      `• Chapter: ${t.chapterTitle} (${t.subject})`,
      `• Score: *${t.score}/${t.maxScore} (${t.percentage}%)*`,
      `• Time Taken: ${Math.floor(t.timeSpentSec / 60)}m ${t.timeSpentSec % 60}s`,
    );
    if (t.wrongTopics.length > 0) {
      lines.push(`• Focus Topics: ${t.wrongTopics.slice(0, 4).join(', ')}`);
    }
  }

  if (scope === '1day' || scope === 'both') {
    const d = report.oneDay;
    lines.push(
      ``,
      `☀️ *1-Day Report (Today - ${d.dateLabel}):*`,
      `• Tests Today: ${d.testsTaken}`,
      `• Today's Avg: *${d.averagePercent}%* (Best: ${d.bestPercent}%)`,
      `• Active Test Time: ${d.studyMinutes} mins`,
      `• Chapters: ${d.chaptersAttempted.length > 0 ? d.chaptersAttempted.join(', ') : 'No test recorded today yet'}`,
    );
    if (d.weakTopicsToday.length > 0) {
      lines.push(`• Today's Revise List: ${d.weakTopicsToday.slice(0, 4).join(', ')}`);
    }
  }

  if (scope === 'all' || scope === 'both') {
    const a = report.allTime;
    lines.push(
      ``,
      `🏆 *All-Time Complete Report:*`,
      `• Overall Accuracy: *${a.overallPercent}%*`,
      `• Maths: ${a.mathsPercent}% | Science: ${a.sciencePercent}%`,
      `• Chapters Passed: ${a.chaptersCompleted} / ${a.chaptersTotal}`,
      `• Total Tests: ${a.totalTestsTaken} | Study Time: ${a.totalStudyMinutes} mins`,
      `• π Notebook Pages: ${a.notesSaved} | 3D Lab Shapes: ${a.figuresExplored}`,
    );
    if (a.strongTopics.length > 0) {
      lines.push(`• Strong Topics: ${a.strongTopics.join(', ')}`);
    }
    if (a.weakTopics.length > 0) {
      lines.push(`• Revise Next: ${a.weakTopics.join(', ')}`);
    }
  }

  lines.push(
    ``,
    `✨ _Powered by π Pi AI Teacher · π Group of Industries_`,
    `_(Tip: Attach the π Logo Report Card PNG from the app for visual record!)_`,
  );

  return lines.join('\n');
}

export function buildWaMeUrl(rawPhone: string, messageText: string): string {
  const digits = normalizeWhatsappNumber(rawPhone);
  const encoded = encodeURIComponent(messageText);
  return digits ? `https://wa.me/${digits}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export interface WhatsAppDispatchResult {
  sentViaApi: boolean;
  provider: 'whatsapp-cloud-api' | 'wa-me-link';
  messageId?: string;
  reason?: string;
}

export async function dispatchWhatsAppCloudMessage(
  toRaw: string,
  text: string,
): Promise<WhatsAppDispatchResult> {
  const digits = normalizeWhatsappNumber(toRaw);
  if (!/^[1-9]\d{9,14}$/.test(digits)) {
    return {
      sentViaApi: false,
      provider: 'wa-me-link',
      reason: 'INVALID_PHONE',
    };
  }

  if (!config.whatsappAccessToken || !config.whatsappPhoneNumberId) {
    return {
      sentViaApi: false,
      provider: 'wa-me-link',
      reason: 'CLOUD_API_NOT_CONFIGURED',
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const endpoint = `https://graph.facebook.com/v21.0/${encodeURIComponent(
      config.whatsappPhoneNumberId,
    )}/messages`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.whatsappAccessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: digits,
        type: 'text',
        text: {
          preview_url: false,
          body: text.slice(0, 4000),
        },
      }),
      signal: controller.signal,
    });
    const json = (await res.json().catch(() => ({}))) as {
      messages?: Array<{ id?: string }>;
      error?: { message?: string };
    };
    if (!res.ok) {
      return {
        sentViaApi: false,
        provider: 'wa-me-link',
        reason: json.error?.message || `HTTP_${res.status}`,
      };
    }
    return {
      sentViaApi: true,
      provider: 'whatsapp-cloud-api',
      messageId: json.messages?.[0]?.id,
    };
  } catch (err) {
    return {
      sentViaApi: false,
      provider: 'wa-me-link',
      reason: err instanceof Error ? err.message : 'NETWORK_ERROR',
    };
  } finally {
    clearTimeout(timer);
  }
}
