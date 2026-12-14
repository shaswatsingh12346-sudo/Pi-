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

export interface Store {
  // Students
  getStudentById(id: string): Promise<Student | null>;
  upsertStudent(student: Student): Promise<Student>;
  listStudents(): Promise<Student[]>;
  deleteStudentAndData(studentId: string): Promise<void>;

  // Test sessions
  createTestSession(session: TestSession): Promise<TestSession>;
  getTestSession(sessionId: string): Promise<TestSession | null>;
  updateTestSession(session: TestSession): Promise<void>;

  // Attempts
  createAttempt(attempt: Attempt): Promise<Attempt>;
  listAttemptsByStudent(studentId: string): Promise<Attempt[]>;
  countAllAttempts(): Promise<number>;

  // Question history (last 30 texts per student + chapter)
  getQuestionHistory(studentId: string, chapterId: string): Promise<string[]>;
  appendQuestionHistory(studentId: string, chapterId: string, questions: string[]): Promise<void>;

  // Video views
  recordVideoView(view: VideoView): Promise<void>;
  listVideoViewsByStudent(studentId: string): Promise<VideoView[]>;

  // Lab usage
  recordLabUsage(usage: LabUsage): Promise<void>;
  listLabUsageByStudent(studentId: string): Promise<LabUsage[]>;

  // Calculator usage
  recordCalcUsage(usage: CalcUsage): Promise<void>;
  getCalcUsageByStudent(studentId: string): Promise<CalcUsage | null>;

  // Certificates
  getCertificateByStudent(studentId: string): Promise<Certificate | null>;
  getCertificateById(certId: string): Promise<Certificate | null>;
  createCertificate(cert: Certificate): Promise<Certificate>;
  countAllCertificates(): Promise<number>;

  // Student Notebook Pages (π Crater Copy)
  listNotesByStudent(studentId: string): Promise<NotebookPage[]>;
  upsertNote(note: NotebookPage): Promise<NotebookPage>;
  deleteNote(studentId: string, noteId: string): Promise<boolean>;

  // Founder AI Agent Inquiries
  createInquiry(inquiry: FounderInquiry): Promise<FounderInquiry>;
  listInquiries(): Promise<FounderInquiry[]>;
  updateInquiryStatus(id: string, status: 'open' | 'resolved'): Promise<FounderInquiry | null>;
  deleteInquiry(id: string): Promise<boolean>;

  // Admin Runtime Settings
  getRuntimeSettings(): Promise<RuntimeSettings>;
  updateRuntimeSettings(patch: Partial<RuntimeSettings>): Promise<RuntimeSettings>;

  // Admin user progress reset (keeps profile & tokens)
  resetStudentProgress(studentId: string): Promise<void>;

  // Seed maintenance
  deleteSeedData(): Promise<void>;

  // Teacher/Admin PIN claim (first-run setup when env TEACHER_PIN is unset)
  getTeacherPinHash(): Promise<string | null>;
  setTeacherPinHashOnce(hash: string): Promise<boolean>;

  // Owner Admin passcode claim (first-run setup when env ADMIN_PASSCODE is unset)
  getAdminPasscodeHash(): Promise<string | null>;
  setAdminPasscodeHashOnce(hash: string): Promise<boolean>;

  // Optional raw history helper for seeding
  setQuestionHistory?(history: QuestionHistory): Promise<void>;
}
