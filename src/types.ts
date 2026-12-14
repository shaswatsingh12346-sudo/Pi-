export type Subject = 'Maths' | 'Science';
export type StudentClass = 6 | 7 | 8 | 9 | 10;

export interface Chapter {
  id: string;
  class: StudentClass;
  subject: Subject;
  number: number;
  title: string;
  emoji: string;
  gradient: [string, string];
  topics: string[];
}

export interface VideoItem {
  id: string;
  title: string;
  youtubeUrl: string;
}

export interface Student {
  id: string;
  name: string;
  class: StudentClass;
  school: string;
  preferredLanguage?: string;
  dailyGoalMinutes?: number;
  whatsappNumber?: string;
  aiTokens?: number;
  aiTokensUsed?: number;
  suspended?: boolean;
  createdAt: string;
  lastActiveAt: string;
}

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface NotebookPage {
  id: string;
  studentId: string;
  title: string;
  paperStyle: 'ruled' | 'grid' | 'blank';
  inkDataUrl: string;
  textNotes: string;
  chapterId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface FounderInquiry {
  id: string;
  visitorName: string;
  contact: string;
  language: string;
  message: string;
  aiReply?: string;
  status: 'open' | 'resolved';
  createdAt: string;
}

export interface RuntimeSettings {
  passPercent: number;
  testDurationSeconds: number;
  testCalculatorAllowed: boolean;
  defaultStudentTokens?: number;
  announcement: string;
  enableAiNews: boolean;
  enableNotebook: boolean;
  enableFounderAgent: boolean;
  updatedAt: string;
}

export type NewsCategory = 'All' | 'AI' | 'Space' | 'Science' | 'Maths' | 'Youth';

export interface NewsItem {
  id: string;
  title: string;
  summary: string;
  category: Exclude<NewsCategory, 'All'>;
  whyInspiring: string;
  sourceUrl?: string;
  sourceTitle?: string;
  publishedLabel: string;
}

export interface TopicStat {
  topic: string;
  accuracy: number;
  attemptsCount: number;
  wrongCount: number;
}

export interface DashboardPayload {
  student: Student;
  overallPercent: number;
  subjectPercentages: {
    Maths: number;
    Science: number;
  };
  chaptersCompleted: number;
  chaptersTotal: number;
  chapterProgress: Array<{
    chapterId: string;
    title: string;
    subject: Subject;
    bestPercentage: number;
    attempts: number;
    completed: boolean;
  }>;
  strongTopics: TopicStat[];
  weakTopics: TopicStat[];
  scoreTrend: Array<{
    date: string;
    chapterId: string;
    chapterTitle: string;
    percentage: number;
    subject: Subject;
  }>;
  timeSpent: {
    totalMinutes: number;
    mathsMinutes: number;
    scienceMinutes: number;
    labMinutes: number;
    calcMinutes: number;
  };
  videosWatched: number;
  figuresExplored: number;
  figuresTotal: number;
  radarMetrics: Array<{
    label: string;
    value: number;
  }>;
}

export interface TestQuestionPublic {
  id: string;
  type: 'mcq' | 'short' | 'long';
  marks: number;
  topic: string;
  prompt: string;
  options?: string[];
}

export interface GradedAnswer {
  questionId: string;
  type: 'mcq' | 'short' | 'long';
  topic: string;
  studentAnswer: string;
  selectedOptionIndex?: number;
  marksAwarded: number;
  maxMarks: number;
  isCorrect: boolean;
  correctAnswer: string;
  explanation: string;
  feedback: string;
  approx?: boolean;
}

export interface AttemptResult {
  attempt: {
    id: string;
    chapterId: string;
    score: number;
    maxScore: number;
    percentage: number;
    timeSpentSec: number;
    wrongTopics: string[];
    answers: GradedAnswer[];
  };
  status: 'submitted' | 'expired';
  chapterCompleted: boolean;
  whatsappAutoSent?: boolean;
}

export interface Certificate {
  id: string;
  studentId: string;
  studentName: string;
  class10Completed: true;
  issuedAt: string;
}

export interface CertificateStatus {
  eligible: boolean;
  chaptersDone: number;
  chaptersTotal: number;
  missing: Array<{ id: string; title: string; subject: Subject }>;
}

export type ActiveTab =
  | 'home'
  | 'teacher'
  | 'notebook'
  | 'news'
  | 'test'
  | 'lab'
  | 'calculator'
  | 'dashboard'
  | 'profile'
  | 'certificate'
  | 'admin';

export type ReportScope = '1day' | 'all' | 'both';

export interface StudentReportSummary {
  generatedAt: string;
  student: {
    id: string;
    name: string;
    class: StudentClass;
    school: string;
    whatsappNumber?: string;
  };
  latestTest?: {
    attemptId: string;
    chapterTitle: string;
    subject: Subject;
    score: number;
    maxScore: number;
    percentage: number;
    passed: boolean;
    timeSpentSec: number;
    wrongTopics: string[];
  };
  oneDay: {
    dateLabel: string;
    testsTaken: number;
    averagePercent: number;
    bestPercent: number;
    studyMinutes: number;
    chaptersAttempted: string[];
    weakTopicsToday: string[];
  };
  allTime: {
    overallPercent: number;
    mathsPercent: number;
    sciencePercent: number;
    chaptersCompleted: number;
    chaptersTotal: number;
    totalTestsTaken: number;
    totalStudyMinutes: number;
    notesSaved: number;
    videosWatched: number;
    figuresExplored: number;
    strongTopics: string[];
    weakTopics: string[];
    certificateEligible: boolean;
  };
}

