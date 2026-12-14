import crypto from 'crypto';
import { config } from './config.ts';
import { contentCatalog } from './content.ts';
import type { Store } from './store/types.ts';
import type { Certificate, DashboardPayload, Student, TopicStat } from './types.ts';

export const TOTAL_LAB_FIGURES = 52;

/**
 * Computes the student's dashboard analytics on the server.
 *
 * Overall % formula:
 * Weighted average of each attempted chapter's best percentage in the student's class,
 * weighted by that best attempt's maxScore (so fuller tests carry natural weight).
 * Chapters not yet attempted are excluded from the percentage numerator/denominator
 * while tracked separately in chaptersCompleted / chaptersTotal.
 */
export async function buildStudentDashboard(
  store: Store,
  student: Student,
): Promise<DashboardPayload> {
  const classChapters = contentCatalog.chapters.filter((c) => c.class === student.class);
  const runtime = await store.getRuntimeSettings();
  const attempts = await store.listAttemptsByStudent(student.id);
  const videoViews = await store.listVideoViewsByStudent(student.id);
  const labUsage = await store.listLabUsageByStudent(student.id);
  const calcUsage = await store.getCalcUsageByStudent(student.id);

  // Best percentage per chapter
  const bestByChapter = new Map<string, { bestPct: number; maxScore: number; count: number }>();
  for (const att of attempts) {
    const cur = bestByChapter.get(att.chapterId);
    if (!cur) {
      bestByChapter.set(att.chapterId, {
        bestPct: att.percentage,
        maxScore: att.maxScore || 21,
        count: 1,
      });
    } else {
      cur.count += 1;
      if (att.percentage > cur.bestPct) {
        cur.bestPct = att.percentage;
        cur.maxScore = att.maxScore || 21;
      }
    }
  }

  let weightedSum = 0;
  let weightTotal = 0;
  let mathsSum = 0;
  let mathsWeight = 0;
  let sciSum = 0;
  let sciWeight = 0;
  let chaptersCompleted = 0;

  const chapterProgress = classChapters.map((ch) => {
    const stat = bestByChapter.get(ch.id);
    const bestPercentage = stat?.bestPct ?? 0;
    const completed = Boolean(stat && bestPercentage >= runtime.passPercent);
    if (completed) chaptersCompleted += 1;

    if (stat) {
      weightedSum += bestPercentage * stat.maxScore;
      weightTotal += stat.maxScore;
      if (ch.subject === 'Maths') {
        mathsSum += bestPercentage * stat.maxScore;
        mathsWeight += stat.maxScore;
      } else {
        sciSum += bestPercentage * stat.maxScore;
        sciWeight += stat.maxScore;
      }
    }

    return {
      chapterId: ch.id,
      title: ch.title,
      subject: ch.subject,
      bestPercentage,
      attempts: stat?.count ?? 0,
      completed,
    };
  });

  const overallPercent = weightTotal > 0 ? Math.round(weightedSum / weightTotal) : 0;
  const mathsPercent = mathsWeight > 0 ? Math.round(mathsSum / mathsWeight) : 0;
  const sciencePercent = sciWeight > 0 ? Math.round(sciSum / sciWeight) : 0;

  // Topic accuracy aggregation from graded answers & wrongTopics
  const topicBuckets = new Map<
    string,
    { earned: number; total: number; attemptsCount: number; wrongCount: number }
  >();

  for (const att of attempts) {
    if (att.answers && att.answers.length > 0) {
      for (const ans of att.answers) {
        const bucket = topicBuckets.get(ans.topic) ?? {
          earned: 0,
          total: 0,
          attemptsCount: 0,
          wrongCount: 0,
        };
        bucket.earned += ans.marksAwarded;
        bucket.total += ans.maxMarks;
        bucket.attemptsCount += 1;
        if (!ans.isCorrect) bucket.wrongCount += 1;
        topicBuckets.set(ans.topic, bucket);
      }
    } else {
      const ch = contentCatalog.chaptersById.get(att.chapterId);
      const wrongSet = new Set(att.wrongTopics);
      for (const wt of att.wrongTopics) {
        const bucket = topicBuckets.get(wt) ?? {
          earned: 0,
          total: 0,
          attemptsCount: 0,
          wrongCount: 0,
        };
        bucket.earned += 0;
        bucket.total += 100;
        bucket.attemptsCount += 1;
        bucket.wrongCount += 1;
        topicBuckets.set(wt, bucket);
      }
      if (ch) {
        for (const t of ch.topics) {
          if (wrongSet.has(t)) continue;
          const bucket = topicBuckets.get(t) ?? {
            earned: 0,
            total: 0,
            attemptsCount: 0,
            wrongCount: 0,
          };
          bucket.earned += att.percentage;
          bucket.total += 100;
          bucket.attemptsCount += 1;
          topicBuckets.set(t, bucket);
        }
      }
    }
  }

  const allTopicStats: TopicStat[] = Array.from(topicBuckets.entries()).map(([topic, b]) => ({
    topic,
    accuracy: b.total > 0 ? Math.round((b.earned / b.total) * 100) : 0,
    attemptsCount: b.attemptsCount,
    wrongCount: b.wrongCount,
  }));

  const strongTopics = allTopicStats
    .filter((t) => t.accuracy >= 75)
    .sort((a, b) => b.accuracy - a.accuracy)
    .slice(0, 8);

  const weakTopics = allTopicStats
    .filter((t) => t.accuracy < 50 || t.wrongCount > 0)
    .filter((t) => t.accuracy < 50)
    .sort((a, b) => a.accuracy - b.accuracy || b.wrongCount - a.wrongCount)
    .slice(0, 8);

  const scoreTrend = attempts.slice(-20).map((att) => ({
    date: att.createdAt,
    chapterId: att.chapterId,
    chapterTitle: contentCatalog.chaptersById.get(att.chapterId)?.title ?? att.chapterId,
    percentage: att.percentage,
    subject: att.subject,
  }));

  let mathsSec = 0;
  let scienceSec = 0;
  for (const att of attempts) {
    if (att.subject === 'Maths') mathsSec += att.timeSpentSec;
    else scienceSec += att.timeSpentSec;
  }
  const labMinutes = Math.round(labUsage.reduce((acc, u) => acc + u.minutes, 0));
  const calcMinutes = Math.round(calcUsage?.minutes ?? 0);
  const mathsMinutes = Math.round(mathsSec / 60);
  const scienceMinutes = Math.round(scienceSec / 60);
  const totalMinutes = mathsMinutes + scienceMinutes + labMinutes + calcMinutes;

  const uniqueVideosWatched = new Set(videoViews.map((v) => `${v.chapterId}:${v.videoId}`)).size;
  const figuresExplored = new Set(labUsage.map((l) => l.figureId)).size;

  const radarMetrics = [
    { label: 'Maths', value: mathsPercent },
    { label: 'Science', value: sciencePercent },
    {
      label: 'Syllabus',
      value: classChapters.length > 0 ? Math.round((chaptersCompleted / classChapters.length) * 100) : 0,
    },
    {
      label: '3D Lab',
      value: Math.min(100, Math.round((figuresExplored / Math.max(1, TOTAL_LAB_FIGURES)) * 400)),
    },
    { label: 'Speed', value: attempts.length > 0 ? Math.min(100, 50 + attempts.length * 5) : 0 },
  ];

  return {
    student,
    overallPercent,
    subjectPercentages: {
      Maths: mathsPercent,
      Science: sciencePercent,
    },
    chaptersCompleted,
    chaptersTotal: classChapters.length,
    chapterProgress,
    strongTopics,
    weakTopics,
    scoreTrend,
    timeSpent: {
      totalMinutes,
      mathsMinutes,
      scienceMinutes,
      labMinutes,
      calcMinutes,
    },
    videosWatched: uniqueVideosWatched,
    figuresExplored,
    figuresTotal: TOTAL_LAB_FIGURES,
    radarMetrics,
  };
}

export async function getCertificateStatus(
  store: Store,
  studentId: string,
): Promise<{
  eligible: boolean;
  chaptersDone: number;
  chaptersTotal: number;
  missing: Array<{ id: string; title: string; subject: 'Maths' | 'Science' }>;
}> {
  const class10Chapters = contentCatalog.chapters.filter((c) => c.class === 10);
  const runtime = await store.getRuntimeSettings();
  const attempts = await store.listAttemptsByStudent(studentId);

  const bestMap = new Map<string, number>();
  for (const att of attempts) {
    const prev = bestMap.get(att.chapterId) ?? 0;
    if (att.percentage > prev) bestMap.set(att.chapterId, att.percentage);
  }

  const missing: Array<{ id: string; title: string; subject: 'Maths' | 'Science' }> = [];
  let chaptersDone = 0;

  for (const ch of class10Chapters) {
    const best = bestMap.get(ch.id) ?? -1;
    if (best >= runtime.passPercent) {
      chaptersDone += 1;
    } else {
      missing.push({ id: ch.id, title: ch.title, subject: ch.subject });
    }
  }

  return {
    eligible: class10Chapters.length > 0 && missing.length === 0,
    chaptersDone,
    chaptersTotal: class10Chapters.length,
    missing,
  };
}

export async function issueCertificateIdempotent(
  store: Store,
  student: Student,
): Promise<Certificate> {
  const existing = await store.getCertificateByStudent(student.id);
  if (existing) {
    return existing;
  }

  const status = await getCertificateStatus(store, student.id);
  if (!status.eligible) {
    const err = new Error(
      `Abhi certificate unlock nahi hua hai (${status.chaptersDone}/${status.chaptersTotal} Class 10 chapters pass hue hain).`,
    );
    (err as Error & { status?: number; code?: string }).status = 403;
    (err as Error & { status?: number; code?: string }).code = 'NOT_ELIGIBLE';
    throw err;
  }

  const year = new Date().getFullYear();
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  const cert: Certificate = {
    id: `PI-${year}-${suffix}`,
    studentId: student.id,
    studentName: student.name,
    class10Completed: true,
    issuedAt: new Date().toISOString(),
  };

  return store.createCertificate(cert);
}
