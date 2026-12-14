import crypto from 'crypto';
import { computeStudentId } from './auth.ts';
import { contentCatalog } from './content.ts';
import { getStore } from './store/index.ts';
import type { Attempt, Student } from './types.ts';

function daysAgo(days: number): string {
  return new Date(Date.now() - days * 86400 * 1000).toISOString();
}

function makeAttempt(
  studentId: string,
  chapterId: string,
  percentage: number,
  timeSpentSec: number,
  wrongTopics: string[],
  createdAt: string,
): Attempt {
  const chapter = contentCatalog.chaptersById.get(chapterId);
  if (!chapter) throw new Error(`Missing chapter ${chapterId}`);
  const maxScore = 21;
  const score = Math.round((percentage / 100) * maxScore);
  return {
    id: crypto.randomUUID(),
    studentId,
    chapterId,
    subject: chapter.subject,
    class: chapter.class,
    score,
    maxScore,
    percentage: Math.round((score / maxScore) * 100),
    timeSpentSec,
    wrongTopics,
    answers: [],
    testSessionId: `seed-${crypto.randomUUID().slice(0, 8)}`,
    createdAt,
  };
}

export async function runSeed(reset = false): Promise<void> {
  const store = getStore();
  if (reset) {
    await store.deleteSeedData();
    console.log('Seed data reset ho gaya.');
    return;
  }

  // Rahul (Class 10): strong in Maths, weak in some Science chapters, partially complete
  const rahulId = computeStudentId('Rahul Sharma', 10, 'Kendriya Vidyalaya');
  const rahul: Student = {
    id: rahulId,
    name: 'Rahul Sharma',
    class: 10,
    school: 'Kendriya Vidyalaya',
    createdAt: daysAgo(21),
    lastActiveAt: daysAgo(1),
    isSeed: true,
  };
  await store.upsertStudent(rahul);

  const rahulAttempts: Attempt[] = [
    makeAttempt(rahulId, 'c10-m-01', 86, 780, ['Proof of Irrationality'], daysAgo(20)),
    makeAttempt(rahulId, 'c10-m-02', 90, 690, [], daysAgo(18)),
    makeAttempt(rahulId, 'c10-m-04', 81, 820, ['Nature of Roots (Discriminant)'], daysAgo(15)),
    makeAttempt(rahulId, 'c10-m-07', 95, 650, [], daysAgo(12)),
    makeAttempt(rahulId, 'c10-m-08', 76, 900, ['Trigonometric Identities'], daysAgo(9)),
    makeAttempt(rahulId, 'c10-m-12', 85, 840, ['Combination of Solids'], daysAgo(6)),
    makeAttempt(rahulId, 'c10-s-01', 38, 920, ['Balancing Equations', 'Redox Corrosion Rancidity'], daysAgo(16)),
    makeAttempt(rahulId, 'c10-s-04', 33, 980, ['Homologous Series and IUPAC', 'Ethanol and Ethanoic Acid'], daysAgo(10)),
    makeAttempt(rahulId, 'c10-s-09', 57, 810, ["Snell's Law"], daysAgo(4)),
    makeAttempt(rahulId, 'c10-s-11', 62, 760, ['Series and Parallel Resistance'], daysAgo(2)),
  ];
  for (const att of rahulAttempts) {
    await store.createAttempt(att);
  }
  await store.recordLabUsage({
    studentId: rahulId,
    figureId: 'solid-combination',
    minutes: 18,
    questionsAnswered: 5,
    lastUsedAt: daysAgo(3),
  });
  await store.recordLabUsage({
    studentId: rahulId,
    figureId: 'trig-right-triangle',
    minutes: 12,
    questionsAnswered: 3,
    lastUsedAt: daysAgo(5),
  });
  await store.recordCalcUsage({
    studentId: rahulId,
    calculations: 24,
    solversUsed: 4,
    minutes: 15,
    history: [
      { expression: 'sin(30)', result: '0.5', timestamp: daysAgo(2) },
      { expression: 'sqrt(144)', result: '12', timestamp: daysAgo(2) },
    ],
  });

  // Priya (Class 9): strong in Science, weak in Algebra topics
  const priyaId = computeStudentId('Priya Verma', 9, 'Delhi Public School');
  const priya: Student = {
    id: priyaId,
    name: 'Priya Verma',
    class: 9,
    school: 'Delhi Public School',
    createdAt: daysAgo(19),
    lastActiveAt: daysAgo(1),
    isSeed: true,
  };
  await store.upsertStudent(priya);

  const priyaAttempts: Attempt[] = [
    makeAttempt(priyaId, 'c9-s-01', 90, 620, [], daysAgo(18)),
    makeAttempt(priyaId, 'c9-s-03', 86, 710, ['Molecular Mass and Mole'], daysAgo(14)),
    makeAttempt(priyaId, 'c9-s-05', 95, 590, [], daysAgo(11)),
    makeAttempt(priyaId, 'c9-s-08', 81, 740, ['F = ma and Momentum'], daysAgo(7)),
    makeAttempt(priyaId, 'c9-m-01', 52, 880, ['Rationalising Denominator'], daysAgo(16)),
    makeAttempt(priyaId, 'c9-m-02', 33, 960, ['Factor Theorem', 'Algebraic Identities'], daysAgo(12)),
    makeAttempt(priyaId, 'c9-m-04', 38, 910, ['Graphing Lines', 'Standard Form ax+by+c=0'], daysAgo(5)),
    makeAttempt(priyaId, 'c9-m-09', 71, 800, ['Cyclic Quadrilaterals'], daysAgo(2)),
  ];
  for (const att of priyaAttempts) {
    await store.createAttempt(att);
  }
  await store.recordLabUsage({
    studentId: priyaId,
    figureId: 'circle-theorems',
    minutes: 14,
    questionsAnswered: 4,
    lastUsedAt: daysAgo(2),
  });
  await store.recordCalcUsage({
    studentId: priyaId,
    calculations: 16,
    solversUsed: 2,
    minutes: 9,
    history: [{ expression: '2*pi*7', result: '43.9822971503', timestamp: daysAgo(2) }],
  });

  console.log('Seed complete: Rahul Sharma (Class 10) aur Priya Verma (Class 9) add ho gaye.');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const isReset = process.argv.includes('--reset');
  runSeed(isReset)
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
