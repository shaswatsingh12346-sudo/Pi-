import fs from 'fs';
import path from 'path';
import { type ServiceAccount, cert, getApps, initializeApp } from 'firebase-admin/app';
import { type Firestore, getFirestore } from 'firebase-admin/firestore';
import { config } from '../config.ts';
import type {
  Attempt,
  CalcUsage,
  Certificate,
  FounderInquiry,
  LabUsage,
  NotebookPage,
  QuestionHistory,
  RuntimeSettings,
  Student,
  TestSession,
  VideoView,
} from '../types.ts';
import type { Store } from './types.ts';

function defaultRuntimeSettings(): RuntimeSettings {
  return {
    passPercent: config.passPercent,
    testDurationSeconds: config.testDurationSeconds,
    testCalculatorAllowed: config.testCalculatorAllowed,
    defaultStudentTokens: config.defaultStudentTokens,
    announcement: '',
    enableAiNews: true,
    enableNotebook: true,
    enableFounderAgent: true,
    updatedAt: new Date().toISOString(),
  };
}

function parseServiceAccount(raw: string): ServiceAccount {
  const trimmed = raw.trim();
  if (trimmed.startsWith('{')) {
    return JSON.parse(trimmed) as ServiceAccount;
  }
  const maybeFile = path.resolve(process.cwd(), trimmed);
  if (fs.existsSync(maybeFile)) {
    return JSON.parse(fs.readFileSync(maybeFile, 'utf-8')) as ServiceAccount;
  }
  const decoded = Buffer.from(trimmed, 'base64').toString('utf-8');
  return JSON.parse(decoded) as ServiceAccount;
}

export class FirestoreStore implements Store {
  private db: Firestore;

  constructor(serviceAccountInput: string) {
    const serviceAccount = parseServiceAccount(serviceAccountInput);
    if (!getApps().length) {
      initializeApp({
        credential: cert(serviceAccount),
      });
    }
    this.db = getFirestore();
  }

  async getStudentById(id: string): Promise<Student | null> {
    const doc = await this.db.collection('students').doc(id).get();
    return doc.exists ? (doc.data() as Student) : null;
  }

  async upsertStudent(student: Student): Promise<Student> {
    await this.db.collection('students').doc(student.id).set(student);
    return student;
  }

  async listStudents(): Promise<Student[]> {
    const snap = await this.db.collection('students').orderBy('lastActiveAt', 'desc').get();
    return snap.docs.map((d) => d.data() as Student);
  }

  async deleteStudentAndData(studentId: string): Promise<void> {
    const collections = ['attempts', 'testSessions', 'questionHistory', 'videoViews', 'labUsage', 'certificates', 'notebooks'];
    const batch = this.db.batch();
    batch.delete(this.db.collection('students').doc(studentId));
    batch.delete(this.db.collection('calcUsage').doc(studentId));
    for (const col of collections) {
      const snap = await this.db.collection(col).where('studentId', '==', studentId).get();
      snap.docs.forEach((doc) => batch.delete(doc.ref));
    }
    await batch.commit();
  }

  async createTestSession(session: TestSession): Promise<TestSession> {
    await this.db.collection('testSessions').doc(session.id).set(session);
    return session;
  }

  async getTestSession(sessionId: string): Promise<TestSession | null> {
    const doc = await this.db.collection('testSessions').doc(sessionId).get();
    return doc.exists ? (doc.data() as TestSession) : null;
  }

  async updateTestSession(session: TestSession): Promise<void> {
    await this.db.collection('testSessions').doc(session.id).set(session);
  }

  async createAttempt(attempt: Attempt): Promise<Attempt> {
    await this.db.collection('attempts').doc(attempt.id).set(attempt);
    return attempt;
  }

  async listAttemptsByStudent(studentId: string): Promise<Attempt[]> {
    const snap = await this.db
      .collection('attempts')
      .where('studentId', '==', studentId)
      .get();
    return snap.docs
      .map((d) => d.data() as Attempt)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  async countAllAttempts(): Promise<number> {
    const snap = await this.db.collection('attempts').count().get();
    return snap.data().count;
  }

  async getQuestionHistory(studentId: string, chapterId: string): Promise<string[]> {
    const doc = await this.db
      .collection('questionHistory')
      .doc(`${studentId}_${chapterId}`)
      .get();
    return doc.exists ? ((doc.data() as QuestionHistory).recentQuestions ?? []) : [];
  }

  async appendQuestionHistory(
    studentId: string,
    chapterId: string,
    questions: string[],
  ): Promise<void> {
    const ref = this.db.collection('questionHistory').doc(`${studentId}_${chapterId}`);
    const snap = await ref.get();
    const existing = snap.exists ? ((snap.data() as QuestionHistory).recentQuestions ?? []) : [];
    const merged = [...existing, ...questions].slice(-30);
    await ref.set({ studentId, chapterId, recentQuestions: merged });
  }

  async setQuestionHistory(history: QuestionHistory): Promise<void> {
    await this.db
      .collection('questionHistory')
      .doc(`${history.studentId}_${history.chapterId}`)
      .set({ ...history, recentQuestions: history.recentQuestions.slice(-30) });
  }

  async recordVideoView(view: VideoView): Promise<void> {
    const ref = this.db
      .collection('videoViews')
      .doc(`${view.studentId}_${view.chapterId}_${view.videoId}`);
    const snap = await ref.get();
    const prev = snap.exists ? (snap.data() as VideoView) : null;
    await ref.set({
      ...view,
      secondsWatched: prev ? Math.max(prev.secondsWatched, view.secondsWatched) : view.secondsWatched,
    });
  }

  async listVideoViewsByStudent(studentId: string): Promise<VideoView[]> {
    const snap = await this.db.collection('videoViews').where('studentId', '==', studentId).get();
    return snap.docs.map((d) => d.data() as VideoView);
  }

  async recordLabUsage(usage: LabUsage): Promise<void> {
    const ref = this.db.collection('labUsage').doc(`${usage.studentId}_${usage.figureId}`);
    const snap = await ref.get();
    const prev = snap.exists ? (snap.data() as LabUsage) : null;
    await ref.set({
      studentId: usage.studentId,
      figureId: usage.figureId,
      minutes: (prev?.minutes ?? 0) + usage.minutes,
      questionsAnswered: (prev?.questionsAnswered ?? 0) + usage.questionsAnswered,
      lastUsedAt: usage.lastUsedAt,
    });
  }

  async listLabUsageByStudent(studentId: string): Promise<LabUsage[]> {
    const snap = await this.db.collection('labUsage').where('studentId', '==', studentId).get();
    return snap.docs.map((d) => d.data() as LabUsage);
  }

  async recordCalcUsage(usage: CalcUsage): Promise<void> {
    const ref = this.db.collection('calcUsage').doc(usage.studentId);
    const snap = await ref.get();
    const prev = snap.exists ? (snap.data() as CalcUsage) : null;
    const mergedHistory = [...(usage.history ?? []), ...(prev?.history ?? [])].slice(0, 50);
    await ref.set({
      studentId: usage.studentId,
      calculations: (prev?.calculations ?? 0) + usage.calculations,
      solversUsed: (prev?.solversUsed ?? 0) + usage.solversUsed,
      minutes: (prev?.minutes ?? 0) + usage.minutes,
      history: mergedHistory,
    });
  }

  async getCalcUsageByStudent(studentId: string): Promise<CalcUsage | null> {
    const doc = await this.db.collection('calcUsage').doc(studentId).get();
    return doc.exists ? (doc.data() as CalcUsage) : null;
  }

  async getCertificateByStudent(studentId: string): Promise<Certificate | null> {
    const snap = await this.db
      .collection('certificates')
      .where('studentId', '==', studentId)
      .limit(1)
      .get();
    return snap.empty ? null : (snap.docs[0].data() as Certificate);
  }

  async getCertificateById(certId: string): Promise<Certificate | null> {
    const doc = await this.db.collection('certificates').doc(certId).get();
    return doc.exists ? (doc.data() as Certificate) : null;
  }

  async createCertificate(cert: Certificate): Promise<Certificate> {
    await this.db.collection('certificates').doc(cert.id).set(cert);
    return cert;
  }

  async countAllCertificates(): Promise<number> {
    const snap = await this.db.collection('certificates').count().get();
    return snap.data().count;
  }

  async listNotesByStudent(studentId: string): Promise<NotebookPage[]> {
    const snap = await this.db.collection('notebooks').where('studentId', '==', studentId).get();
    return snap.docs
      .map((d) => d.data() as NotebookPage)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async upsertNote(note: NotebookPage): Promise<NotebookPage> {
    await this.db.collection('notebooks').doc(`${note.studentId}_${note.id}`).set(note);
    return note;
  }

  async deleteNote(studentId: string, noteId: string): Promise<boolean> {
    const ref = this.db.collection('notebooks').doc(`${studentId}_${noteId}`);
    const snap = await ref.get();
    if (!snap.exists) return false;
    await ref.delete();
    return true;
  }

  async createInquiry(inquiry: FounderInquiry): Promise<FounderInquiry> {
    await this.db.collection('founderInquiries').doc(inquiry.id).set(inquiry);
    return inquiry;
  }

  async listInquiries(): Promise<FounderInquiry[]> {
    const snap = await this.db.collection('founderInquiries').orderBy('createdAt', 'desc').limit(100).get();
    return snap.docs.map((d) => d.data() as FounderInquiry);
  }

  async updateInquiryStatus(id: string, status: 'open' | 'resolved'): Promise<FounderInquiry | null> {
    const ref = this.db.collection('founderInquiries').doc(id);
    const snap = await ref.get();
    if (!snap.exists) return null;
    const updated = { ...(snap.data() as FounderInquiry), status };
    await ref.set(updated);
    return updated;
  }

  async deleteInquiry(id: string): Promise<boolean> {
    const ref = this.db.collection('founderInquiries').doc(id);
    const snap = await ref.get();
    if (!snap.exists) return false;
    await ref.delete();
    return true;
  }

  async getRuntimeSettings(): Promise<RuntimeSettings> {
    const doc = await this.db.collection('systemConfig').doc('runtimeSettings').get();
    if (!doc.exists) return defaultRuntimeSettings();
    return {
      ...defaultRuntimeSettings(),
      ...(doc.data() as Partial<RuntimeSettings>),
    };
  }

  async updateRuntimeSettings(patch: Partial<RuntimeSettings>): Promise<RuntimeSettings> {
    const current = await this.getRuntimeSettings();
    const next: RuntimeSettings = {
      ...current,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    await this.db.collection('systemConfig').doc('runtimeSettings').set(next);
    return next;
  }

  async resetStudentProgress(studentId: string): Promise<void> {
    const collections = ['attempts', 'testSessions', 'questionHistory', 'videoViews', 'labUsage', 'certificates'];
    const batch = this.db.batch();
    batch.delete(this.db.collection('calcUsage').doc(studentId));
    for (const col of collections) {
      const snap = await this.db.collection(col).where('studentId', '==', studentId).get();
      snap.docs.forEach((doc) => batch.delete(doc.ref));
    }
    await batch.commit();
  }

  async deleteSeedData(): Promise<void> {
    const snap = await this.db.collection('students').where('isSeed', '==', true).get();
    for (const doc of snap.docs) {
      await this.deleteStudentAndData(doc.id);
    }
  }

  async getTeacherPinHash(): Promise<string | null> {
    const doc = await this.db.collection('systemConfig').doc('teacherPin').get();
    return doc.exists ? ((doc.data() as { hash?: string }).hash ?? null) : null;
  }

  async setTeacherPinHashOnce(hash: string): Promise<boolean> {
    const ref = this.db.collection('systemConfig').doc('teacherPin');
    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (snap.exists) return false;
      tx.set(ref, { hash, updatedAt: new Date().toISOString() });
      return true;
    });
  }

  async getAdminPasscodeHash(): Promise<string | null> {
    const doc = await this.db.collection('systemConfig').doc('adminVault').get();
    return doc.exists ? ((doc.data() as { hash?: string }).hash ?? null) : null;
  }

  async setAdminPasscodeHashOnce(hash: string): Promise<boolean> {
    const ref = this.db.collection('systemConfig').doc('adminVault');
    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (snap.exists) return false;
      tx.set(ref, { hash, updatedAt: new Date().toISOString() });
      return true;
    });
  }
}
