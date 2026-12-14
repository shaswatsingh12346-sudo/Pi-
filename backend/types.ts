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

export type VideosMap = Record<string, VideoItem[]>;
export type LabLinksMap = Record<string, string[]>;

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
  isSeed: boolean;
}

export type QuestionType = 'mcq' | 'short' | 'long';

export interface TestQuestionFull {
  id: string;
  type: QuestionType;
  marks: number;
  topic: string;
  prompt: string;
  options?: string[];
  correctOptionIndex?: number;
  modelAnswer: string;
  explanation: string;
}

export interface TestQuestionPublic {
  id: string;
  type: QuestionType;
  marks: number;
  topic: string;
  prompt: string;
  options?: string[];
}

export interface TestSession {
  id: string;
  studentId: string;
  chapterId: string;
  subject: Subject;
  class: StudentClass;
  startedAt: string;
  expiresAt: string;
  status: 'active' | 'submitted' | 'expired';
  questions: TestQuestionFull[];
}

export interface GradedAnswer {
  questionId: string;
  type: QuestionType;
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

export interface Attempt {
  id: string;
  studentId: string;
  chapterId: string;
  subject: Subject;
  class: StudentClass;
  score: number;
  maxScore: number;
  percentage: number;
  timeSpentSec: number;
  wrongTopics: string[];
  answers: GradedAnswer[];
  testSessionId: string;
  createdAt: string;
}

export interface QuestionHistory {
  studentId: string;
  chapterId: string;
  recentQuestions: string[];
}

export interface VideoView {
  studentId: string;
  chapterId: string;
  videoId: string;
  watchedAt: string;
  secondsWatched: number;
}

export interface LabUsage {
  studentId: string;
  figureId: string;
  minutes: number;
  questionsAnswered: number;
  lastUsedAt: string;
}

export interface CalcHistoryEntry {
  expression: string;
  result: string;
  timestamp: string;
}

export interface CalcUsage {
  studentId: string;
  calculations: number;
  solversUsed: number;
  minutes: number;
  history: CalcHistoryEntry[];
}

export interface Certificate {
  id: string;
  studentId: string;
  studentName: string;
  class10Completed: true;
  issuedAt: string;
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

export interface NewsItem {
  id: string;
  title: string;
  summary: string;
  category: 'AI' | 'Space' | 'Science' | 'Maths' | 'Youth';
  whyInspiring: string;
  sourceUrl?: string;
  sourceTitle?: string;
  publishedLabel: string;
}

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

