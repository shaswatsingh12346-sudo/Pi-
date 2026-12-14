import fs from 'fs';
import path from 'path';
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

interface FileDbSchema {
  students: Record<string, Student>;
  attempts: Record<string, Attempt>;
  testSessions: Record<string, TestSession>;
  questionHistory: Record<string, QuestionHistory>;
  videoViews: Record<string, VideoView>;
  labUsage: Record<string, LabUsage>;
  calcUsage: Record<string, CalcUsage>;
  certificates: Record<string, Certificate>;
  notes: Record<string, NotebookPage>;
  inquiries: Record<string, FounderInquiry>;
  runtimeSettings?: RuntimeSettings;
  teacherPinHash?: string;
  adminPasscodeHash?: string;
}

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

function emptyDb(): FileDbSchema {
  return {
    students: {},
    attempts: {},
    testSessions: {},
    questionHistory: {},
    videoViews: {},
    labUsage: {},
    calcUsage: {},
    certificates: {},
    notes: {},
    inquiries: {},
    runtimeSettings: defaultRuntimeSettings(),
    teacherPinHash: undefined,
    adminPasscodeHash: undefined,
  };
}

export class FileStore implements Store {
  private filePath: string;
  private db: FileDbSchema;
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(filePath: string) {
    this.filePath = path.resolve(process.cwd(), filePath);
    this.db = this.loadFromDisk();
  }

  private loadFromDisk(): FileDbSchema {
    try {
      if (!fs.existsSync(this.filePath)) {
        return emptyDb();
      }
      const raw = fs.readFileSync(this.filePath, 'utf-8');
      if (!raw.trim()) return emptyDb();
      const parsed = JSON.parse(raw) as Partial<FileDbSchema>;
      return {
        students: parsed.students ?? {},
        attempts: parsed.attempts ?? {},
        testSessions: parsed.testSessions ?? {},
        questionHistory: parsed.questionHistory ?? {},
        videoViews: parsed.videoViews ?? {},
        labUsage: parsed.labUsage ?? {},
        calcUsage: parsed.calcUsage ?? {},
        certificates: parsed.certificates ?? {},
        notes: parsed.notes ?? {},
        inquiries: parsed.inquiries ?? {},
        runtimeSettings: {
          ...defaultRuntimeSettings(),
          ...(parsed.runtimeSettings ?? {}),
        },
        teacherPinHash: parsed.teacherPinHash,
        adminPasscodeHash: parsed.adminPasscodeHash,
      };
    } catch {
      return emptyDb();
    }
  }

  private persist(): Promise<void> {
    this.writeQueue = this.writeQueue.then(async () => {
      const dir = path.dirname(this.filePath);
      await fs.promises.mkdir(dir, { recursive: true });
      const tmpPath = `${this.filePath}.tmp`;
      await fs.promises.writeFile(tmpPath, JSON.stringify(this.db, null, 2), 'utf-8');
      await fs.promises.rename(tmpPath, this.filePath);
    });
    return this.writeQueue;
  }

  async getStudentById(id: string): Promise<Student | null> {
    return this.db.students[id] ?? null;
  }

  async upsertStudent(student: Student): Promise<Student> {
    this.db.students[student.id] = student;
    await this.persist();
    return student;
  }

  async listStudents(): Promise<Student[]> {
    return Object.values(this.db.students).sort((a, b) =>
      b.lastActiveAt.localeCompare(a.lastActiveAt),
    );
  }

  async deleteStudentAndData(studentId: string): Promise<void> {
    delete this.db.students[studentId];
    for (const [k, v] of Object.entries(this.db.attempts)) {
      if (v.studentId === studentId) delete this.db.attempts[k];
    }
    for (const [k, v] of Object.entries(this.db.testSessions)) {
      if (v.studentId === studentId) delete this.db.testSessions[k];
    }
    for (const [k, v] of Object.entries(this.db.questionHistory)) {
      if (v.studentId === studentId) delete this.db.questionHistory[k];
    }
    for (const [k, v] of Object.entries(this.db.videoViews)) {
      if (v.studentId === studentId) delete this.db.videoViews[k];
    }
    for (const [k, v] of Object.entries(this.db.labUsage)) {
      if (v.studentId === studentId) delete this.db.labUsage[k];
    }
    delete this.db.calcUsage[studentId];
    for (const [k, v] of Object.entries(this.db.certificates)) {
      if (v.studentId === studentId) delete this.db.certificates[k];
    }
    for (const [k, v] of Object.entries(this.db.notes)) {
      if (v.studentId === studentId) delete this.db.notes[k];
    }
    await this.persist();
  }

  async createTestSession(session: TestSession): Promise<TestSession> {
    this.db.testSessions[session.id] = session;
    await this.persist();
    return session;
  }

  async getTestSession(sessionId: string): Promise<TestSession | null> {
    return this.db.testSessions[sessionId] ?? null;
  }

  async updateTestSession(session: TestSession): Promise<void> {
    this.db.testSessions[session.id] = session;
    await this.persist();
  }

  async createAttempt(attempt: Attempt): Promise<Attempt> {
    this.db.attempts[attempt.id] = attempt;
    await this.persist();
    return attempt;
  }

  async listAttemptsByStudent(studentId: string): Promise<Attempt[]> {
    return Object.values(this.db.attempts)
      .filter((a) => a.studentId === studentId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  async countAllAttempts(): Promise<number> {
    return Object.keys(this.db.attempts).length;
  }

  async getQuestionHistory(studentId: string, chapterId: string): Promise<string[]> {
    const key = `${studentId}:${chapterId}`;
    return this.db.questionHistory[key]?.recentQuestions ?? [];
  }

  async appendQuestionHistory(
    studentId: string,
    chapterId: string,
    questions: string[],
  ): Promise<void> {
    const key = `${studentId}:${chapterId}`;
    const existing = this.db.questionHistory[key]?.recentQuestions ?? [];
    const merged = [...existing, ...questions].slice(-30);
    this.db.questionHistory[key] = {
      studentId,
      chapterId,
      recentQuestions: merged,
    };
    await this.persist();
  }

  async setQuestionHistory(history: QuestionHistory): Promise<void> {
    const key = `${history.studentId}:${history.chapterId}`;
    this.db.questionHistory[key] = {
      ...history,
      recentQuestions: history.recentQuestions.slice(-30),
    };
    await this.persist();
  }

  async recordVideoView(view: VideoView): Promise<void> {
    const key = `${view.studentId}:${view.chapterId}:${view.videoId}`;
    const prev = this.db.videoViews[key];
    this.db.videoViews[key] = {
      ...view,
      secondsWatched: prev ? Math.max(prev.secondsWatched, view.secondsWatched) : view.secondsWatched,
    };
    await this.persist();
  }

  async listVideoViewsByStudent(studentId: string): Promise<VideoView[]> {
    return Object.values(this.db.videoViews).filter((v) => v.studentId === studentId);
  }

  async recordLabUsage(usage: LabUsage): Promise<void> {
    const key = `${usage.studentId}:${usage.figureId}`;
    const prev = this.db.labUsage[key];
    this.db.labUsage[key] = {
      studentId: usage.studentId,
      figureId: usage.figureId,
      minutes: (prev?.minutes ?? 0) + usage.minutes,
      questionsAnswered: (prev?.questionsAnswered ?? 0) + usage.questionsAnswered,
      lastUsedAt: usage.lastUsedAt,
    };
    await this.persist();
  }

  async listLabUsageByStudent(studentId: string): Promise<LabUsage[]> {
    return Object.values(this.db.labUsage).filter((u) => u.studentId === studentId);
  }

  async recordCalcUsage(usage: CalcUsage): Promise<void> {
    const prev = this.db.calcUsage[usage.studentId];
    const mergedHistory = [...(usage.history ?? []), ...(prev?.history ?? [])].slice(0, 50);
    this.db.calcUsage[usage.studentId] = {
      studentId: usage.studentId,
      calculations: (prev?.calculations ?? 0) + usage.calculations,
      solversUsed: (prev?.solversUsed ?? 0) + usage.solversUsed,
      minutes: (prev?.minutes ?? 0) + usage.minutes,
      history: mergedHistory,
    };
    await this.persist();
  }

  async getCalcUsageByStudent(studentId: string): Promise<CalcUsage | null> {
    return this.db.calcUsage[studentId] ?? null;
  }

  async getCertificateByStudent(studentId: string): Promise<Certificate | null> {
    return (
      Object.values(this.db.certificates).find((c) => c.studentId === studentId) ?? null
    );
  }

  async getCertificateById(certId: string): Promise<Certificate | null> {
    return this.db.certificates[certId] ?? null;
  }

  async createCertificate(cert: Certificate): Promise<Certificate> {
    this.db.certificates[cert.id] = cert;
    await this.persist();
    return cert;
  }

  async countAllCertificates(): Promise<number> {
    return Object.keys(this.db.certificates).length;
  }

  async listNotesByStudent(studentId: string): Promise<NotebookPage[]> {
    return Object.values(this.db.notes)
      .filter((n) => n.studentId === studentId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async upsertNote(note: NotebookPage): Promise<NotebookPage> {
    const key = `${note.studentId}:${note.id}`;
    this.db.notes[key] = note;
    await this.persist();
    return note;
  }

  async deleteNote(studentId: string, noteId: string): Promise<boolean> {
    const key = `${studentId}:${noteId}`;
    if (!this.db.notes[key]) return false;
    delete this.db.notes[key];
    await this.persist();
    return true;
  }

  async createInquiry(inquiry: FounderInquiry): Promise<FounderInquiry> {
    this.db.inquiries[inquiry.id] = inquiry;
    await this.persist();
    return inquiry;
  }

  async listInquiries(): Promise<FounderInquiry[]> {
    return Object.values(this.db.inquiries).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt),
    );
  }

  async updateInquiryStatus(id: string, status: 'open' | 'resolved'): Promise<FounderInquiry | null> {
    const existing = this.db.inquiries[id];
    if (!existing) return null;
    existing.status = status;
    this.db.inquiries[id] = existing;
    await this.persist();
    return existing;
  }

  async deleteInquiry(id: string): Promise<boolean> {
    if (!this.db.inquiries[id]) return false;
    delete this.db.inquiries[id];
    await this.persist();
    return true;
  }

  async getRuntimeSettings(): Promise<RuntimeSettings> {
    if (!this.db.runtimeSettings) {
      this.db.runtimeSettings = defaultRuntimeSettings();
    }
    return this.db.runtimeSettings;
  }

  async updateRuntimeSettings(patch: Partial<RuntimeSettings>): Promise<RuntimeSettings> {
    const current = await this.getRuntimeSettings();
    this.db.runtimeSettings = {
      ...current,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    await this.persist();
    return this.db.runtimeSettings;
  }

  async resetStudentProgress(studentId: string): Promise<void> {
    for (const [k, v] of Object.entries(this.db.attempts)) {
      if (v.studentId === studentId) delete this.db.attempts[k];
    }
    for (const [k, v] of Object.entries(this.db.testSessions)) {
      if (v.studentId === studentId) delete this.db.testSessions[k];
    }
    for (const [k, v] of Object.entries(this.db.questionHistory)) {
      if (v.studentId === studentId) delete this.db.questionHistory[k];
    }
    for (const [k, v] of Object.entries(this.db.videoViews)) {
      if (v.studentId === studentId) delete this.db.videoViews[k];
    }
    for (const [k, v] of Object.entries(this.db.labUsage)) {
      if (v.studentId === studentId) delete this.db.labUsage[k];
    }
    delete this.db.calcUsage[studentId];
    for (const [k, v] of Object.entries(this.db.certificates)) {
      if (v.studentId === studentId) delete this.db.certificates[k];
    }
    await this.persist();
  }

  async deleteSeedData(): Promise<void> {
    const seedIds = new Set(
      Object.values(this.db.students)
        .filter((s) => s.isSeed)
        .map((s) => s.id),
    );
    for (const sid of seedIds) {
      await this.deleteStudentAndData(sid);
    }
  }

  async getTeacherPinHash(): Promise<string | null> {
    return this.db.teacherPinHash ?? null;
  }

  async setTeacherPinHashOnce(hash: string): Promise<boolean> {
    if (this.db.teacherPinHash) return false;
    this.db.teacherPinHash = hash;
    await this.persist();
    return true;
  }

  async getAdminPasscodeHash(): Promise<string | null> {
    return this.db.adminPasscodeHash ?? null;
  }

  async setAdminPasscodeHashOnce(hash: string): Promise<boolean> {
    if (this.db.adminPasscodeHash) return false;
    this.db.adminPasscodeHash = hash;
    await this.persist();
    return true;
  }
}
