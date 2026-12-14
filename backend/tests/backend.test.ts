import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  ensurePlayableWavBase64,
  extractJsonText,
  prepareTextForSpeech,
  resetGeminiClient,
  setGeminiClientForTesting,
} from '../ai/gemini.ts';
import { buildStudentDashboard, getCertificateStatus, issueCertificateIdempotent } from '../analytics.ts';
import { createApiApp } from '../app.ts';
import {
  LoginBodySchema,
  computeStudentId,
  hashTeacherPin,
  resetFirebaseTokenVerifier,
  setFirebaseTokenVerifierForTesting,
  verifyTeacherPinHash,
  verifyTeacherPinWithStore,
} from '../auth.ts';
import { config } from '../config.ts';
import { contentCatalog } from '../content.ts';
import { FileStore, setStoreForTesting } from '../store/index.ts';
import {
  GeneratedTestPayloadSchema,
  gradeAndSubmitTestSession,
  startMockTestSession,
} from '../testsEngine.ts';
import type { Attempt, TestSession } from '../types.ts';

function makeTmpStore(): { store: FileStore; dir: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pi-test-'));
  const filePath = path.join(dir, 'db.json');
  return { store: new FileStore(filePath), dir };
}

function makeMockAi() {
  return {
    isAvailable: () => true,
    async generateText() {
      return 'Step 1: Simple Hinglish explanation. Practice Q1, Q2, Q3.';
    },
    async generateTextDetailed() {
      return {
        text: 'Step 1: Simple grounded explanation with real-world example.',
        sources: [{ title: 'NCERT Official', uri: 'https://ncert.nic.in' }],
      };
    },
    async *generateTextStream() {
      yield { delta: 'Step 1: Streamed ' };
      yield { delta: 'Pi explanation.' };
      yield {
        done: true,
        text: 'Step 1: Streamed Pi explanation.',
        sources: [{ title: 'NCERT Stream', uri: 'https://ncert.nic.in' }],
      };
    },
    async generateSpeech() {
      return {
        audioBase64: Buffer.from('RIFFmockwavdata').toString('base64'),
        mimeType: 'audio/wav',
      };
    },
    async generateJson<T>(req: { contents: unknown }) {
      const text = typeof req.contents === 'string' ? req.contents : JSON.stringify(req.contents);
      if (text.includes('Generation Seed:')) {
        return {
          mcq: [
            { topic: 'Topic A', prompt: 'MCQ 1 prompt test?', options: ['A', 'B', 'C', 'D'], correctOptionIndex: 1, explanation: 'B is right.' },
            { topic: 'Topic A', prompt: 'MCQ 2 prompt test?', options: ['A', 'B', 'C', 'D'], correctOptionIndex: 0, explanation: 'A is right.' },
            { topic: 'Topic B', prompt: 'MCQ 3 prompt test?', options: ['A', 'B', 'C', 'D'], correctOptionIndex: 2, explanation: 'C is right.' },
            { topic: 'Topic B', prompt: 'MCQ 4 prompt test?', options: ['A', 'B', 'C', 'D'], correctOptionIndex: 3, explanation: 'D is right.' },
            { topic: 'Topic C', prompt: 'MCQ 5 prompt test?', options: ['A', 'B', 'C', 'D'], correctOptionIndex: 0, explanation: 'A is right.' },
          ],
          short: [
            { topic: 'Topic A', prompt: 'Short 1 prompt?', modelAnswer: 'Euclid division lemma statement proof', explanation: 'Key theorem.' },
            { topic: 'Topic B', prompt: 'Short 2 prompt?', modelAnswer: 'Fundamental theorem of arithmetic factors', explanation: 'Prime factors.' },
            { topic: 'Topic C', prompt: 'Short 3 prompt?', modelAnswer: 'Irrational number root two proof', explanation: 'Contradiction.' },
          ],
          long: [
            { topic: 'Topic A', prompt: 'Long 1 prompt?', modelAnswer: 'Detailed step by step Euclid algorithm derivation', explanation: 'Full steps.' },
            { topic: 'Topic C', prompt: 'Long 2 prompt?', modelAnswer: 'Complete HCF LCM relation verification example', explanation: 'HCF x LCM.' },
          ],
        } as unknown as T;
      }
      if (text.includes('inspirational news')) {
        return {
          items: [
            {
              title: 'ISRO Youth Rocketry Milestone',
              summary: 'Indian students launch CubeSat payload with ISRO.',
              category: 'Space',
              whyInspiring: 'Young innovators can reach orbit with discipline.',
              sourceUrl: 'https://www.isro.gov.in',
              sourceTitle: 'ISRO',
              publishedLabel: 'Today',
            },
          ],
        } as unknown as T;
      }
      if (text.includes('Student Analytics:')) {
        return {
          days: [
            { day: 'Day 1', focus: 'Maths Revision', tasks: ['Revise HCF/LCM'] },
            { day: 'Day 2', focus: 'Science', tasks: ['Balance chemical equations'] },
            { day: 'Day 3', focus: 'Mock Test', tasks: ['Attempt 1 mock test'] },
          ],
          motivation: 'Roz thoda padho, pakka top karoge!',
        } as unknown as T;
      }
      // Subjective grader response
      return {
        grades: [
          { questionId: 'q-short-1', marksAwarded: 2, feedback: 'Bahut badhiya!' },
          { questionId: 'q-short-2', marksAwarded: 1.5, feedback: 'Achha likha hai!' },
          { questionId: 'q-long-1', marksAwarded: 4, feedback: 'Steps clear hain!' },
        ],
      } as unknown as T;
    },
  };
}

describe('Auth, Input Validation & TTS Audio Clarity', () => {
  it('validates Roman names/school and rejects script injection or invalid class', () => {
    expect(
      LoginBodySchema.safeParse({
        name: 'Rahul Sharma',
        class: 10,
        school: 'Kendriya Vidyalaya',
      }).success,
    ).toBe(true);
    expect(
      LoginBodySchema.safeParse({
        name: '<script>alert(1)</script>',
        class: 10,
        school: 'KV',
      }).success,
    ).toBe(false);
    expect(
      LoginBodySchema.safeParse({
        name: 'राहुल',
        class: 10,
        school: 'KV',
      }).success,
    ).toBe(false);
    expect(
      LoginBodySchema.safeParse({
        name: 'Rahul',
        class: 11,
        school: 'KV',
      }).success,
    ).toBe(false);
    expect(
      LoginBodySchema.safeParse({
        name: 'Rahul Sharma',
        class: 10,
        school: 'KV',
        unexpectedField: 'blocked-by-strict',
      }).success,
    ).toBe(false);
  });

  it('computes deterministic student IDs and verifies scrypt-hashed teacher PIN & Unicode admin passcode', async () => {
    const id1 = computeStudentId('Rahul Sharma', 10, 'Delhi Public School');
    const id2 = computeStudentId('  rahul sharma ', 10, 'DELHI PUBLIC SCHOOL ');
    expect(id1).toBe(id2);

    const hash = hashTeacherPin('8426');
    expect(verifyTeacherPinHash('8426', hash)).toBe(true);
    expect(verifyTeacherPinHash('0000', hash)).toBe(false);

    const unicodeHash = hashTeacherPin('test-¹²³⁴-vault');
    expect(verifyTeacherPinHash('test-¹²³⁴-vault', unicodeHash)).toBe(true);
    expect(verifyTeacherPinHash('wrong-unicode', unicodeHash)).toBe(false);

    const { store } = makeTmpStore();
    expect(await verifyTeacherPinWithStore('8426', store)).toBe(false);
    expect(await store.setTeacherPinHashOnce(hash)).toBe(true);
    expect(await store.setTeacherPinHashOnce(hashTeacherPin('9999'))).toBe(false);
    expect(await verifyTeacherPinWithStore('8426', store)).toBe(true);
    expect(await verifyTeacherPinWithStore('wrong-pin', store)).toBe(false);
  });

  it('normalizes math symbols for clear speech and wraps raw PCM bytes with a valid RIFF WAV header', () => {
    const spoken = prepareTextForSpeech(
      'Area of circle = πr², √16 = 4 with \\frac{1}{2}, Δx → θ ± 5°, α^4 ≤ ∞ [NCERT](https://ncert.nic.in)',
    );
    expect(spoken).toContain('pi');
    expect(spoken).toContain('square');
    expect(spoken).toContain('square root of');
    expect(spoken).toContain('1 by 2');
    expect(spoken).toContain('delta');
    expect(spoken).toContain('theta');
    expect(spoken).toContain('plus or minus');
    expect(spoken).toContain('power 4');
    expect(spoken).toContain('infinity');
    expect(spoken).toContain('NCERT');
    expect(spoken).not.toContain('https://ncert.nic.in');

    const pcm = Buffer.alloc(480, 1);
    const wav = ensurePlayableWavBase64(pcm.toString('base64'), 'audio/pcm;rate=24000');
    expect(wav.mimeType).toBe('audio/wav');
    const decoded = Buffer.from(wav.audioBase64, 'base64');
    expect(decoded.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(decoded.subarray(8, 12).toString('ascii')).toBe('WAVE');
    expect(decoded.length).toBe(44 + pcm.length);
  });

  it('extracts JSON from markdown code fences and safely normalizes verbose test schemas', () => {
    const wrapped = 'Sure! Here is your JSON:\n```json\n{"ok":true,"count":5}\n```\nHave fun!';
    expect(JSON.parse(extractJsonText(wrapped))).toEqual({ ok: true, count: 5 });

    const verbosePayload = {
      mcq: Array.from({ length: 6 }, (_, i) => ({
        topic: `Very long NCERT Real Numbers sub-topic description ${i} that exceeds eighty characters easily`,
        prompt: `Question ${i + 1}: Find the HCF of 96 and 404 using prime factorisation.`,
        options: ['Option A', 'Option B', 'Option C', 'Option D', 'Extra Option E'],
        correctOptionIndex: '1',
        explanation: 'E'.repeat(950),
      })),
      short: Array.from({ length: 3 }, (_, i) => ({
        topic: `Short Topic ${i + 1}`,
        prompt: `Explain fundamental theorem of arithmetic example ${i + 1}.`,
        modelAnswer: 'Every composite number can be expressed uniquely as product of primes.',
        explanation: 'Clear theorem application.',
      })),
      long: Array.from({ length: 2 }, (_, i) => ({
        topic: `Long Topic ${i + 1}`,
        prompt: `Prove irrationality of sqrt(${i + 2}) step by step.`,
        modelAnswer: 'Assume rational in simplest form p/q and reach a contradiction.',
        explanation: 'Standard contradiction proof.',
      })),
    };

    const parsed = GeneratedTestPayloadSchema.parse(verbosePayload);
    expect(parsed.mcq).toHaveLength(5);
    expect(parsed.mcq[0].topic.length).toBeLessThanOrEqual(80);
    expect(parsed.mcq[0].options).toHaveLength(4);
    expect(parsed.mcq[0].correctOptionIndex).toBe(1);
    expect(parsed.mcq[0].explanation.length).toBeLessThanOrEqual(800);
  });
});

describe('FileStore, Analytics, Mock Test Engine & Certificates', () => {
  let tmpDir: string;
  let store: FileStore;

  beforeEach(() => {
    const tmp = makeTmpStore();
    store = tmp.store;
    tmpDir = tmp.dir;
    setStoreForTesting(store);
    setGeminiClientForTesting(makeMockAi());
  });

  afterAll(() => {
    resetGeminiClient();
  });

  it('persists students, handles anti-repeat history, and deletes student cleanly', async () => {
    const sid = computeStudentId('Aarav Singh', 9, 'DAV School');
    await store.upsertStudent({
      id: sid,
      name: 'Aarav Singh',
      class: 9,
      school: 'DAV School',
      createdAt: new Date().toISOString(),
      lastActiveAt: new Date().toISOString(),
      isSeed: false,
    });

    const loaded = new FileStore(path.join(tmpDir, 'db.json'));
    expect((await loaded.getStudentById(sid))?.name).toBe('Aarav Singh');

    await store.appendQuestionHistory(sid, 'c9-m-01', Array.from({ length: 35 }, (_, i) => `Q${i}`));
    const hist = await store.getQuestionHistory(sid, 'c9-m-01');
    expect(hist).toHaveLength(30);
    expect(hist[0]).toBe('Q5');

    await store.deleteStudentAndData(sid);
    expect(await store.getStudentById(sid)).toBeNull();
  });

  it('runs test generation without answer leaks, enforces timer, rejects double submit, and updates completion', async () => {
    const sid = computeStudentId('Neha Gupta', 10, 'KV');
    await store.upsertStudent({
      id: sid,
      name: 'Neha Gupta',
      class: 10,
      school: 'KV',
      createdAt: new Date().toISOString(),
      lastActiveAt: new Date().toISOString(),
      isSeed: false,
    });

    const ch = contentCatalog.chapters.find((c) => c.id === 'c10-m-01')!;
    const started = await startMockTestSession(store, sid, ch);
    expect(started.questions).toHaveLength(10);
    for (const q of started.questions) {
      expect((q as unknown as Record<string, unknown>).correctOptionIndex).toBeUndefined();
      expect((q as unknown as Record<string, unknown>).modelAnswer).toBeUndefined();
      expect((q as unknown as Record<string, unknown>).explanation).toBeUndefined();
    }

    const session = (await store.getTestSession(started.sessionId))!;
    const submitRes = await gradeAndSubmitTestSession(
      store,
      session,
      [
        { questionId: 'q-mcq-1', selectedOptionIndex: 1 },
        { questionId: 'q-mcq-2', selectedOptionIndex: 0 },
        { questionId: 'q-short-1', textAnswer: 'Euclid division lemma proof statement' },
        { questionId: 'q-short-2', textAnswer: 'Prime factors theorem' },
        { questionId: 'q-long-1', textAnswer: 'Detailed derivation of Euclid division algorithm' },
      ],
      new Date(session.startedAt).getTime() + 60_000,
    );

    expect(submitRes.status).toBe('submitted');
    expect(submitRes.attempt.maxScore).toBe(21);
    expect(submitRes.attempt.percentage).toBeGreaterThanOrEqual(config.passPercent);
    expect(submitRes.chapterCompleted).toBe(true);

    // Double submit must fail with 409
    await expect(gradeAndSubmitTestSession(store, session, [])).rejects.toMatchObject({
      status: 409,
      code: 'ALREADY_SUBMITTED',
    });

    // Late submission (>10s past expiresAt) marks status = 'expired'
    const started2 = await startMockTestSession(store, sid, ch);
    const session2: TestSession = (await store.getTestSession(started2.sessionId))!;
    const lateRes = await gradeAndSubmitTestSession(
      store,
      session2,
      [{ questionId: 'q-mcq-1', selectedOptionIndex: 1 }],
      new Date(session2.expiresAt).getTime() + 15_000,
    );
    expect(lateRes.status).toBe('expired');
  });

  it('falls back to approx keyword matching when Gemini subjective grader fails', async () => {
    const sid = computeStudentId('Kabir Rao', 10, 'KV');
    const ch = contentCatalog.chapters.find((c) => c.id === 'c10-m-01')!;
    const started = await startMockTestSession(store, sid, ch);
    const session = (await store.getTestSession(started.sessionId))!;

    setGeminiClientForTesting({
      isAvailable: () => false,
      generateText: async () => {
        throw new Error('offline');
      },
      generateJson: async () => {
        throw new Error('offline');
      },
    });

    const res = await gradeAndSubmitTestSession(store, session, [
      { questionId: 'q-short-1', textAnswer: 'Euclid division lemma statement proof' },
    ]);
    const shortGrade = res.attempt.answers.find((a) => a.questionId === 'q-short-1');
    expect(shortGrade?.approx).toBe(true);
    expect(shortGrade?.marksAwarded).toBeGreaterThan(0);
  });

  it('computes analytics correctly and enforces Class 10 certificate eligibility idempotently', async () => {
    const sid = computeStudentId('Ananya Das', 10, 'St Xavier');
    const student = await store.upsertStudent({
      id: sid,
      name: 'Ananya Das',
      class: 10,
      school: 'St Xavier',
      createdAt: new Date().toISOString(),
      lastActiveAt: new Date().toISOString(),
      isSeed: false,
    });

    const c10 = contentCatalog.chapters.filter((c) => c.class === 10);
    expect(c10.length).toBe(27);

    // Pass 26 chapters, fail 1 chapter -> ineligible
    for (let i = 0; i < c10.length; i++) {
      const ch = c10[i];
      const pct = i === c10.length - 1 ? 30 : 80;
      const att: Attempt = {
        id: `att-${i}`,
        studentId: sid,
        chapterId: ch.id,
        subject: ch.subject,
        class: 10,
        score: Math.round((pct / 100) * 21),
        maxScore: 21,
        percentage: pct,
        timeSpentSec: 300,
        wrongTopics: pct < 50 ? [ch.topics[0]] : [],
        answers: [],
        testSessionId: `sess-${i}`,
        createdAt: new Date().toISOString(),
      };
      await store.createAttempt(att);
    }

    const statusBefore = await getCertificateStatus(store, sid);
    expect(statusBefore.eligible).toBe(false);
    expect(statusBefore.chaptersDone).toBe(26);
    expect(statusBefore.missing).toHaveLength(1);
    await expect(issueCertificateIdempotent(store, student)).rejects.toMatchObject({ status: 403 });

    // Pass last chapter too -> eligible + idempotent certificate
    const lastCh = c10[c10.length - 1];
    await store.createAttempt({
      id: 'att-last-pass',
      studentId: sid,
      chapterId: lastCh.id,
      subject: lastCh.subject,
      class: 10,
      score: 18,
      maxScore: 21,
      percentage: 86,
      timeSpentSec: 240,
      wrongTopics: [],
      answers: [],
      testSessionId: 'sess-last-pass',
      createdAt: new Date().toISOString(),
    });

    const dash = await buildStudentDashboard(store, student);
    expect(dash.chaptersCompleted).toBe(27);
    expect(dash.overallPercent).toBeGreaterThanOrEqual(79);
    expect(dash.strongTopics.length).toBeGreaterThan(0);

    const cert1 = await issueCertificateIdempotent(store, student);
    const cert2 = await issueCertificateIdempotent(store, student);
    expect(cert1.id).toMatch(/^PI-\d{4}-[A-F0-9]{6}$/);
    expect(cert2.id).toBe(cert1.id);
  });
});

describe('HTTP Express API Routes', () => {
  let server: http.Server;
  let baseUrl: string;

  beforeAll(async () => {
    const { store } = makeTmpStore();
    setStoreForTesting(store);
    setGeminiClientForTesting(makeMockAi());
    setFirebaseTokenVerifierForTesting(async (idToken) => {
      if (idToken === 'valid-firebase-id-token-verified') {
        return {
          uid: 'firebaseUid123456',
          email: 'student@example.com',
          emailVerified: true,
          name: 'Aarav Firebase',
        };
      }
      if (idToken === 'valid-firebase-id-token-unverified') {
        return {
          uid: 'firebaseUidUnverified',
          email: 'unverified@example.com',
          emailVerified: false,
          name: 'Unverified User',
        };
      }
      throw new Error('Invalid Firebase ID token');
    });

    const app = createApiApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as { port: number };
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    resetGeminiClient();
    resetFirebaseTokenVerifier();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('serves health/content, blocks dangerous payloads, enforces Firebase Auth & first-run Teacher PIN', async () => {
    const health = await fetch(`${baseUrl}/api/health`);
    expect(health.status).toBe(200);
    const healthJson = (await health.json()) as { ok: boolean; firebaseConfigured: boolean };
    expect(healthJson.ok).toBe(true);
    expect(healthJson.firebaseConfigured).toBe(true);

    // Block prototype pollution / NoSQL $ operators
    const badProto = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"name":"Rahul","class":10,"school":"KV","$ne":1}',
    });
    expect(badProto.status).toBe(400);

    // Reject script injection in name
    const badLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: '<script>',
        class: 10,
        school: 'KV',
      }),
    });
    expect(badLogin.status).toBe(400);

    // Valid student login
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Rohan Mehta',
        class: 8,
        school: 'Army Public School',
      }),
    });
    expect(loginRes.status).toBe(200);
    const loginJson = (await loginRes.json()) as { token: string; student: { id: string } };
    expect(loginJson.token).toBeTruthy();

    const unauthMe = await fetch(`${baseUrl}/api/me`);
    expect(unauthMe.status).toBe(401);

    const me = await fetch(`${baseUrl}/api/me`, {
      headers: { Authorization: `Bearer ${loginJson.token}` },
    });
    expect(me.status).toBe(200);

    // Firebase Auth: unverified email rejected
    const fbUnverified = await fetch(`${baseUrl}/api/auth/firebase`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        idToken: 'valid-firebase-id-token-unverified',
        class: 10,
        school: 'Kendriya Vidyalaya',
      }),
    });
    expect(fbUnverified.status).toBe(403);

    // Firebase Auth: valid verified ID token accepted
    const fbLogin = await fetch(`${baseUrl}/api/auth/firebase`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        idToken: 'valid-firebase-id-token-verified',
        class: 10,
        school: 'Kendriya Vidyalaya',
      }),
    });
    expect(fbLogin.status).toBe(200);
    const fbJson = (await fbLogin.json()) as {
      token: string;
      student: { id: string; name: string };
      firebaseUid: string;
    };
    expect(fbJson.firebaseUid).toBe('firebaseUid123456');
    expect(fbJson.student.id).toBe('fb_firebaseUid123456');

    // Teacher PIN status & first-run claim
    const teacherStatusBefore = await fetch(`${baseUrl}/api/auth/teacher/status`);
    expect(teacherStatusBefore.status).toBe(200);
    const statusJson = (await teacherStatusBefore.json()) as { configured: boolean };
    expect(statusJson.configured).toBe(false);

    const setupRes = await fetch(`${baseUrl}/api/auth/teacher/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '7391' }),
    });
    expect(setupRes.status).toBe(200);

    // Second setup attempt must be rejected with 409
    const secondSetup = await fetch(`${baseUrl}/api/auth/teacher/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '9999' }),
    });
    expect(secondSetup.status).toBe(409);

    const badTeacher = await fetch(`${baseUrl}/api/auth/teacher`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '0000' }),
    });
    expect(badTeacher.status).toBe(401);

    const goodTeacher = await fetch(`${baseUrl}/api/auth/teacher`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '7391' }),
    });
    expect(goodTeacher.status).toBe(200);
    const { token: teacherToken } = (await goodTeacher.json()) as { token: string };

    const studentList = await fetch(`${baseUrl}/api/teacher/students`, {
      headers: { Authorization: `Bearer ${teacherToken}` },
    });
    expect(studentList.status).toBe(200);
    const listJson = (await studentList.json()) as { students: Array<{ id: string }> };
    expect(listJson.students.some((s) => s.id === loginJson.student.id)).toBe(true);
    expect(listJson.students.some((s) => s.id === fbJson.student.id)).toBe(true);
  });

  it('enforces strict email+passcode admin vault, AI token quotas, suspend/reset/delete controls, and 15-lang TTS', async () => {
    // Student login
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Ananya Profile',
        class: 9,
        school: 'Modern Public School',
      }),
    });
    expect(loginRes.status).toBe(200);
    const { token: studentToken, student } = (await loginRes.json()) as {
      token: string;
      student: { id: string; aiTokens?: number };
    };
    expect(student.aiTokens).toBe(config.defaultStudentTokens);

    // Update profile language & daily goal
    const patchRes = await fetch(`${baseUrl}/api/me/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${studentToken}`,
      },
      body: JSON.stringify({
        preferredLanguage: 'ta',
        dailyGoalMinutes: 60,
      }),
    });
    expect(patchRes.status).toBe(200);
    const patchJson = (await patchRes.json()) as {
      student: { preferredLanguage: string; dailyGoalMinutes: number };
    };
    expect(patchJson.student.preferredLanguage).toBe('ta');
    expect(patchJson.student.dailyGoalMinutes).toBe(60);

    // Export JSON
    const exportRes = await fetch(`${baseUrl}/api/me/export`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    expect(exportRes.status).toBe(200);

    // Notebook save, list, delete
    const noteSave = await fetch(`${baseUrl}/api/notes`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${studentToken}`,
      },
      body: JSON.stringify({
        title: 'Pythagoras Notes',
        paperStyle: 'ruled',
        inkDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
        textNotes: 'a^2 + b^2 = c^2',
      }),
    });
    expect(noteSave.status).toBe(200);
    const { note } = (await noteSave.json()) as { note: { id: string; title: string } };
    expect(note.title).toBe('Pythagoras Notes');

    const notesList = await fetch(`${baseUrl}/api/notes`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    expect(notesList.status).toBe(200);
    const listBody = (await notesList.json()) as { notes: Array<{ id: string }> };
    expect(listBody.notes.some((n) => n.id === note.id)).toBe(true);

    // Handwriting OCR validates image magic bytes and deducts 3 tokens
    const badHandwriting = await fetch(`${baseUrl}/api/ai/handwriting`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${studentToken}`,
      },
      body: JSON.stringify({
        image: {
          mimeType: 'image/png',
          base64: Buffer.from('not-a-real-png-header-bytes').toString('base64'),
        },
      }),
    });
    expect(badHandwriting.status).toBe(400);

    const validPngBytes = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    ]);
    const okHandwriting = await fetch(`${baseUrl}/api/ai/handwriting`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${studentToken}`,
      },
      body: JSON.stringify({
        image: { mimeType: 'image/png', base64: validPngBytes.toString('base64') },
        mode: 'transcribe',
        language: 'hinglish',
      }),
    });
    expect(okHandwriting.status).toBe(200);
    const hwJson = (await okHandwriting.json()) as { text: string; tokensRemaining?: number };
    expect(hwJson.text).toBeTruthy();
    expect(hwJson.tokensRemaining).toBe(config.defaultStudentTokens - 3);

    // Multilingual AI Chat deducts 5 tokens & HD TTS works
    const chatRes = await fetch(`${baseUrl}/api/ai/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${studentToken}`,
      },
      body: JSON.stringify({
        language: 'ta',
        reasoningMode: 'deep',
        useWebGrounding: true,
        messages: [{ role: 'user', content: 'Explain Ohm law' }],
      }),
    });
    expect(chatRes.status).toBe(200);
    const chatJson = (await chatRes.json()) as {
      reply: string;
      sources?: Array<{ uri: string }>;
      tokensRemaining?: number;
    };
    expect(chatJson.reply).toBeTruthy();
    expect(chatJson.sources?.length).toBeGreaterThan(0);
    expect(chatJson.tokensRemaining).toBe(config.defaultStudentTokens - 8);

    const streamRes = await fetch(`${baseUrl}/api/ai/chat/stream`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${studentToken}`,
      },
      body: JSON.stringify({
        language: 'ta',
        reasoningMode: 'balanced',
        messages: [{ role: 'user', content: 'Stream Ohm law please' }],
      }),
    });
    expect(streamRes.status).toBe(200);
    expect(streamRes.headers.get('content-type')).toContain('text/event-stream');
    const sseBody = await streamRes.text();
    expect(sseBody).toContain('"type":"chunk"');
    expect(sseBody).toContain('"type":"done"');
    expect(sseBody).toContain('Streamed Pi explanation.');
    expect(sseBody).toContain(`"tokensRemaining":${config.defaultStudentTokens - 13}`);

    const speakRes = await fetch(`${baseUrl}/api/ai/speak`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Namaste students!', language: 'hi', voiceName: 'Charon' }),
    });
    expect(speakRes.status).toBe(200);
    const speakJson = (await speakRes.json()) as { audioBase64: string; mimeType: string };
    expect(speakJson.mimeType).toBe('audio/wav');
    expect(speakJson.audioBase64).toBeTruthy();

    const badVoiceRes = await fetch(`${baseUrl}/api/ai/speak`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Hello', voiceName: 'InvalidVoice' }),
    });
    expect(badVoiceRes.status).toBe(400);

    // Founder AI Agent chat & inquiry
    const agentRes = await fetch(`${baseUrl}/api/agent/founder`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        language: 'hinglish',
        visitorName: 'Riya',
        messages: [{ role: 'user', content: 'School partnership karni hai' }],
      }),
    });
    expect(agentRes.status).toBe(200);

    const inquiryRes = await fetch(`${baseUrl}/api/agent/founder/inquiry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        visitorName: 'Riya',
        contact: '9876543210',
        language: 'hinglish',
        message: 'School partnership call back please',
      }),
    });
    expect(inquiryRes.status).toBe(201);
    const { inquiry } = (await inquiryRes.json()) as { inquiry: { id: string } };

    // Inspirational News feed
    const newsRes = await fetch(`${baseUrl}/api/news/inspirational?lang=hinglish`);
    expect(newsRes.status).toBe(200);
    const newsJson = (await newsRes.json()) as { items: Array<{ title: string }> };
    expect(newsJson.items.length).toBeGreaterThan(0);

    // Strict Owner Admin Vault: first-run status is unclaimed, rejects non-owner email (403)
    const statusBefore = await (await fetch(`${baseUrl}/api/admin/auth/status`)).json() as {
      configured: boolean;
    };
    expect(statusBefore.configured).toBe(false);

    const nonOwnerSetup = await fetch(`${baseUrl}/api/admin/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'random@example.com', passcode: 'test-¹²³⁴-vault' }),
    });
    expect(nonOwnerSetup.status).toBe(403);

    // Owner setup with Unicode passcode succeeds once, second setup fails (409)
    const ownerSetup = await fetch(`${baseUrl}/api/admin/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: config.adminEmail, passcode: 'test-¹²³⁴-vault' }),
    });
    expect(ownerSetup.status).toBe(200);

    const secondSetup = await fetch(`${baseUrl}/api/admin/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: config.adminEmail, passcode: 'another-pass' }),
    });
    expect(secondSetup.status).toBe(409);

    // Strict Admin Login: MUST provide BOTH owner email AND passcode
    const wrongEmail = await fetch(`${baseUrl}/api/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'hacker@example.com', passcode: 'test-¹²³⁴-vault' }),
    });
    expect(wrongEmail.status).toBe(401);

    const wrongPass = await fetch(`${baseUrl}/api/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: config.adminEmail, passcode: 'wrong-pass' }),
    });
    expect(wrongPass.status).toBe(401);

    const ownerLogin = await fetch(`${baseUrl}/api/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: config.adminEmail.toUpperCase(), passcode: 'test-¹²³⁴-vault' }),
    });
    expect(ownerLogin.status).toBe(200);
    const { token: adminToken } = (await ownerLogin.json()) as { token: string };

    // Student token cannot hit admin endpoints (403)
    const unauthOverview = await fetch(`${baseUrl}/api/admin/overview`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    expect(unauthOverview.status).toBe(403);

    const overviewRes = await fetch(`${baseUrl}/api/admin/overview`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(overviewRes.status).toBe(200);
    const overview = (await overviewRes.json()) as {
      inquiries: Array<{ id: string }>;
      students: Array<{ id: string; tokensRemaining: number }>;
    };
    expect(overview.inquiries.some((i) => i.id === inquiry.id)).toBe(true);

    // Admin sets student tokens to 0 -> AI Chat blocked with 402 INSUFFICIENT_TOKENS
    const zeroTokens = await fetch(`${baseUrl}/api/admin/students/${encodeURIComponent(student.id)}/tokens`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ mode: 'set', amount: 0 }),
    });
    expect(zeroTokens.status).toBe(200);

    const blockedChat = await fetch(`${baseUrl}/api/ai/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${studentToken}`,
      },
      body: JSON.stringify({
        messages: [{ role: 'user', content: 'Hello?' }],
      }),
    });
    expect(blockedChat.status).toBe(402);

    // Admin grants bulk +200 tokens to all -> chat works again
    const bulkGrant = await fetch(`${baseUrl}/api/admin/tokens/grant-all`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ amount: 200 }),
    });
    expect(bulkGrant.status).toBe(200);

    const restoredChat = await fetch(`${baseUrl}/api/ai/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${studentToken}`,
      },
      body: JSON.stringify({
        messages: [{ role: 'user', content: 'Pi kya hai?' }],
      }),
    });
    expect(restoredChat.status).toBe(200);

    // Admin suspends user -> existing student JWT immediately blocked with 403
    const suspendRes = await fetch(`${baseUrl}/api/admin/students/${encodeURIComponent(student.id)}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ suspended: true }),
    });
    expect(suspendRes.status).toBe(200);

    const suspendedMe = await fetch(`${baseUrl}/api/me`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    expect(suspendedMe.status).toBe(403);

    // Admin activates user again
    const activateRes = await fetch(`${baseUrl}/api/admin/students/${encodeURIComponent(student.id)}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ suspended: false }),
    });
    expect(activateRes.status).toBe(200);

    // Update announcement setting
    const settingsPatch = await fetch(`${baseUrl}/api/admin/settings`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        announcement: 'Board exam revision week live!',
        passPercent: 45,
        defaultStudentTokens: 750,
      }),
    });
    expect(settingsPatch.status).toBe(200);

    const cfgAfter = await (await fetch(`${baseUrl}/api/content/config`)).json() as {
      announcement: string;
      passPercent: number;
      defaultStudentTokens: number;
    };
    expect(cfgAfter.announcement).toBe('Board exam revision week live!');
    expect(cfgAfter.passPercent).toBe(45);
    expect(cfgAfter.defaultStudentTokens).toBe(750);

    // Resolve & delete inquiry, delete note & student
    const inqPatch = await fetch(`${baseUrl}/api/admin/inquiries/${encodeURIComponent(inquiry.id)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ status: 'resolved' }),
    });
    expect(inqPatch.status).toBe(200);

    const delInq = await fetch(`${baseUrl}/api/admin/inquiries/${encodeURIComponent(inquiry.id)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(delInq.status).toBe(200);

    const delNote = await fetch(`${baseUrl}/api/notes/${encodeURIComponent(note.id)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    expect(delNote.status).toBe(200);

    const delStudent = await fetch(`${baseUrl}/api/admin/students/${encodeURIComponent(student.id)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(delStudent.status).toBe(200);
  });

  it('persists student WhatsApp mobile number and generates branded 1-Day & All-Time reports', async () => {
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Kabir Sharma',
        class: 10,
        school: 'Delhi Public School',
        whatsappNumber: '9876543210',
      }),
    });
    expect(loginRes.status).toBe(200);
    const { token: studentToken, student } = (await loginRes.json()) as {
      token: string;
      student: { id: string; whatsappNumber?: string };
    };
    expect(student.whatsappNumber).toBe('919876543210');

    // Invalid mobile patch rejected with 400
    const badPatch = await fetch(`${baseUrl}/api/me/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${studentToken}`,
      },
      body: JSON.stringify({ whatsappNumber: 'invalid-phone' }),
    });
    expect(badPatch.status).toBe(400);

    // Start & submit mock test
    const startRes = await fetch(`${baseUrl}/api/tests/start`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${studentToken}`,
      },
      body: JSON.stringify({ chapterId: 'c10-m-01' }),
    });
    expect(startRes.status).toBe(200);
    const startJson = (await startRes.json()) as { sessionId: string };

    const submitRes = await fetch(`${baseUrl}/api/tests/${encodeURIComponent(startJson.sessionId)}/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${studentToken}`,
      },
      body: JSON.stringify({
        answers: [
          { questionId: 'q-mcq-1', selectedOptionIndex: 1 },
          { questionId: 'q-mcq-2', selectedOptionIndex: 0 },
          { questionId: 'q-short-1', textAnswer: 'Euclid division lemma' },
        ],
      }),
    });
    expect(submitRes.status).toBe(200);
    const submitJson = (await submitRes.json()) as {
      attempt: { id: string };
      whatsappAutoSent: boolean;
    };
    expect(submitJson.whatsappAutoSent).toBe(false);

    // 1-Day + All-Time summary endpoint
    const summaryRes = await fetch(
      `${baseUrl}/api/reports/summary?scope=both&attemptId=${encodeURIComponent(submitJson.attempt.id)}`,
      { headers: { Authorization: `Bearer ${studentToken}` } },
    );
    expect(summaryRes.status).toBe(200);
    const summaryJson = (await summaryRes.json()) as {
      report: {
        oneDay: { testsTaken: number };
        allTime: { totalTestsTaken: number };
        latestTest?: { attemptId: string };
      };
      messageText: string;
      waMeUrl: string;
    };
    expect(summaryJson.report.oneDay.testsTaken).toBe(1);
    expect(summaryJson.report.allTime.totalTestsTaken).toBe(1);
    expect(summaryJson.report.latestTest?.attemptId).toBe(submitJson.attempt.id);
    expect(summaryJson.messageText).toContain('π Pi');
    expect(summaryJson.messageText).toContain('1-Day Report');
    expect(summaryJson.messageText).toContain('All-Time Complete Report');
    expect(summaryJson.waMeUrl.startsWith('https://wa.me/919876543210?text=')).toBe(true);

    // WhatsApp dispatch endpoint validates phone & builds 1-Day only or combined payload
    const badWa = await fetch(`${baseUrl}/api/reports/whatsapp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${studentToken}`,
      },
      body: JSON.stringify({ scope: '1day', whatsappNumber: 'abc' }),
    });
    expect(badWa.status).toBe(400);

    const goodWa = await fetch(`${baseUrl}/api/reports/whatsapp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${studentToken}`,
      },
      body: JSON.stringify({
        scope: 'both',
        whatsappNumber: '9123456789',
        saveNumber: true,
        latestAttemptId: submitJson.attempt.id,
      }),
    });
    expect(goodWa.status).toBe(200);
    const waJson = (await goodWa.json()) as {
      sentViaApi: boolean;
      provider: string;
      whatsappNumber: string;
      waMeUrl: string;
      messageText: string;
    };
    expect(waJson.sentViaApi).toBe(false);
    expect(waJson.provider).toBe('wa-me-link');
    expect(waJson.whatsappNumber).toBe('919123456789');
    expect(waJson.waMeUrl.startsWith('https://wa.me/919123456789?text=')).toBe(true);
    expect(waJson.messageText).toContain('Kabir Sharma');
  });
});
