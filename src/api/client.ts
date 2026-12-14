import type {
  AttemptResult,
  Certificate,
  CertificateStatus,
  Chapter,
  DashboardPayload,
  FounderInquiry,
  GroundingSource,
  NewsItem,
  NotebookPage,
  ReportScope,
  RuntimeSettings,
  Student,
  StudentClass,
  StudentReportSummary,
  TestQuestionPublic,
  VideoItem,
} from '../types';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') || '';

export type PiVoiceName = 'Kore' | 'Zephyr' | 'Puck' | 'Charon' | 'Fenrir';

let memoryToken: string | null = null;
let onUnauthorizedCallback: (() => void) | null = null;

export function setOnUnauthorized(cb: () => void): void {
  onUnauthorizedCallback = cb;
}

export function getAuthToken(): string | null {
  return memoryToken;
}

export function setAuthToken(token: string | null): void {
  memoryToken = token;
}

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request<T>(
  path: string,
  options: RequestInit & { tokenOverride?: string | null; skipAuthRedirect?: boolean } = {},
): Promise<T> {
  const { tokenOverride, skipAuthRedirect, headers, ...rest } = options;
  const token = tokenOverride !== undefined ? tokenOverride : getAuthToken();

  const res = await fetch(`${API_BASE}${path}`, {
    ...rest,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(headers || {}),
    },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const code = data?.error?.code || 'HTTP_ERROR';
    const message = data?.error?.message || 'Kuch dikkat aa gayi. Dubara try karo.';
    if (res.status === 401 && !skipAuthRedirect) {
      setAuthToken(null);
      onUnauthorizedCallback?.();
    }
    throw new ApiError(res.status, code, message);
  }
  return data as T;
}

export interface AppConfigResponse {
  passPercent: number;
  testDurationSeconds: number;
  testCalculatorAllowed: boolean;
  defaultStudentTokens?: number;
  announcement: string;
  enableAiNews: boolean;
  enableNotebook: boolean;
  enableFounderAgent: boolean;
  aiAvailable: boolean;
  firebaseEnabled: boolean;
  whatsappCloudConfigured?: boolean;
}

export interface AdminStudentSummary {
  id: string;
  name: string;
  class: number;
  school: string;
  whatsappNumber?: string;
  preferredLanguage: string;
  aiTokens: number;
  aiTokensUsed: number;
  tokensRemaining: number;
  suspended: boolean;
  overallPercent: number;
  chaptersCompleted: number;
  chaptersTotal: number;
  notesCount: number;
  createdAt: string;
  lastActiveAt: string;
}

export interface AdminOverviewPayload {
  ownerEmail: string;
  stats: {
    studentsCount: number;
    attemptsCount: number;
    certificatesCount: number;
    openInquiriesCount: number;
    totalTokensAllocated: number;
    suspendedCount: number;
  };
  students: AdminStudentSummary[];
  inquiries: FounderInquiry[];
  runtimeSettings: RuntimeSettings;
}

export const api = {
  getChapters: () => request<{ chapters: Chapter[] }>('/api/content/chapters', { skipAuthRedirect: true }),
  getVideos: () => request<{ videos: Record<string, VideoItem[]> }>('/api/content/videos', { skipAuthRedirect: true }),
  getLabLinks: () => request<{ labLinks: Record<string, string[]> }>('/api/content/lab-links', { skipAuthRedirect: true }),
  getConfig: () => request<AppConfigResponse>('/api/content/config', { skipAuthRedirect: true }),

  login: (body: {
    name: string;
    class: StudentClass;
    school: string;
    whatsappNumber?: string;
  }) =>
    request<{ token: string; student: Student }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
      skipAuthRedirect: true,
    }),

  firebaseLogin: (body: {
    idToken: string;
    class: StudentClass;
    school: string;
    nameOverride?: string;
    whatsappNumber?: string;
  }) =>
    request<{ token: string; student: Student; firebaseUid: string }>('/api/auth/firebase', {
      method: 'POST',
      body: JSON.stringify(body),
      skipAuthRedirect: true,
    }),

  getTeacherStatus: () =>
    request<{ configured: boolean; source: 'env' | 'claimed' | 'unclaimed' }>(
      '/api/auth/teacher/status',
      { tokenOverride: null, skipAuthRedirect: true },
    ),

  teacherSetup: (pin: string) =>
    request<{ token: string }>('/api/auth/teacher/setup', {
      method: 'POST',
      body: JSON.stringify({ pin }),
      tokenOverride: null,
      skipAuthRedirect: true,
    }),

  teacherLogin: (pin: string) =>
    request<{ token: string }>('/api/auth/teacher', {
      method: 'POST',
      body: JSON.stringify({ pin }),
      tokenOverride: null,
      skipAuthRedirect: true,
    }),

  getMe: () => request<{ student: Student }>('/api/me'),
  updateProfile: (patch: {
    name?: string;
    class?: StudentClass;
    school?: string;
    preferredLanguage?: string;
    dailyGoalMinutes?: number;
    whatsappNumber?: string;
  }) =>
    request<{ student: Student }>('/api/me/profile', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  exportMyData: () => request<Record<string, unknown>>('/api/me/export'),
  deleteMe: () => request<{ deleted: boolean; message: string }>('/api/me', { method: 'DELETE' }),
  getDashboard: () => request<DashboardPayload>('/api/me/dashboard'),

  getReportSummary: (scope: ReportScope = 'both', attemptId?: string) => {
    const qs = new URLSearchParams({ scope });
    if (attemptId) qs.set('attemptId', attemptId);
    return request<{
      report: StudentReportSummary;
      scope: ReportScope;
      messageText: string;
      waMeUrl: string;
      whatsappCloudConfigured: boolean;
    }>(`/api/reports/summary?${qs.toString()}`);
  },

  sendWhatsAppReport: (body: {
    whatsappNumber?: string;
    scope: ReportScope;
    latestAttemptId?: string;
    saveNumber?: boolean;
  }) =>
    request<{
      sentViaApi: boolean;
      provider: 'whatsapp-cloud-api' | 'wa-me-link';
      messageId?: string;
      reason?: string;
      whatsappNumber: string;
      waMeUrl: string;
      messageText: string;
      report: StudentReportSummary;
    }>('/api/reports/whatsapp', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  chat: (body: {
    chapterId?: string;
    language?: string;
    reasoningMode?: 'fast' | 'balanced' | 'deep';
    useWebGrounding?: boolean;
    messages: Array<{ role: 'user' | 'assistant'; content: string }>;
    image?: { mimeType: 'image/jpeg' | 'image/png' | 'image/webp'; base64: string };
  }) =>
    request<{ reply: string; sources?: GroundingSource[]; language?: string; tokensRemaining?: number }>(
      '/api/ai/chat',
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    ),

  chatStream: async (
    body: {
      chapterId?: string;
      language?: string;
      reasoningMode?: 'fast' | 'balanced' | 'deep';
      useWebGrounding?: boolean;
      messages: Array<{ role: 'user' | 'assistant'; content: string }>;
      image?: { mimeType: 'image/jpeg' | 'image/png' | 'image/webp'; base64: string };
    },
    callbacks?: { onDelta?: (delta: string) => void; signal?: AbortSignal },
  ): Promise<{
    reply: string;
    sources?: GroundingSource[];
    language?: string;
    tokensRemaining?: number;
  }> => {
    const token = getAuthToken();
    const res = await fetch(`${API_BASE}/api/ai/chat/stream`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
      signal: callbacks?.signal,
    });

    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      const code = data?.error?.code || 'HTTP_ERROR';
      const message = data?.error?.message || 'Kuch dikkat aa gayi. Dubara try karo.';
      if (res.status === 401) {
        setAuthToken(null);
        onUnauthorizedCallback?.();
      }
      throw new ApiError(res.status, code, message);
    }

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('text/event-stream') || !res.body) {
      return (await res.json()) as {
        reply: string;
        sources?: GroundingSource[];
        language?: string;
        tokensRemaining?: number;
      };
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let accumulated = '';
    let finalPayload: {
      reply: string;
      sources?: GroundingSource[];
      language?: string;
      tokensRemaining?: number;
    } | null = null;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let sepIdx = buffer.indexOf('\n\n');
      while (sepIdx !== -1) {
        const frame = buffer.slice(0, sepIdx);
        buffer = buffer.slice(sepIdx + 2);
        sepIdx = buffer.indexOf('\n\n');

        for (const rawLine of frame.split('\n')) {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) continue;
          const jsonStr = line.slice(5).trim();
          if (!jsonStr) continue;
          let evt: {
            type?: string;
            delta?: string;
            reply?: string;
            sources?: GroundingSource[];
            language?: string;
            tokensRemaining?: number;
            code?: string;
            message?: string;
          };
          try {
            evt = JSON.parse(jsonStr);
          } catch {
            continue;
          }
          if (evt.type === 'chunk' && evt.delta) {
            accumulated += evt.delta;
            callbacks?.onDelta?.(evt.delta);
          } else if (evt.type === 'error') {
            throw new ApiError(502, evt.code || 'AI_ERROR', evt.message || 'Pi reply nahi bana paaya.');
          } else if (evt.type === 'done') {
            finalPayload = {
              reply: evt.reply ?? accumulated,
              sources: evt.sources ?? [],
              language: evt.language,
              tokensRemaining: evt.tokensRemaining,
            };
          }
        }
      }
    }

    if (finalPayload) return finalPayload;
    if (accumulated.trim()) return { reply: accumulated.trim(), sources: [] };
    throw new ApiError(502, 'AI_EMPTY', 'Pi jawab nahi bana paaya, dubara koshish karo.');
  },

  speakText: (text: string, language?: string, voiceName?: PiVoiceName) =>
    request<{ audioBase64: string; mimeType: string }>('/api/ai/speak', {
      method: 'POST',
      body: JSON.stringify({ text, language, ...(voiceName ? { voiceName } : {}) }),
      skipAuthRedirect: true,
    }),

  askFounderAgent: (body: {
    language?: string;
    visitorName?: string;
    messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  }) =>
    request<{ reply: string; language: string }>('/api/agent/founder', {
      method: 'POST',
      body: JSON.stringify(body),
      tokenOverride: null,
      skipAuthRedirect: true,
    }),

  submitFounderInquiry: (body: {
    visitorName: string;
    contact: string;
    language?: string;
    message: string;
    aiReply?: string;
  }) =>
    request<{ inquiry: FounderInquiry }>('/api/agent/founder/inquiry', {
      method: 'POST',
      body: JSON.stringify(body),
      tokenOverride: null,
      skipAuthRedirect: true,
    }),

  getNews: (language = 'hinglish') =>
    request<{ items: NewsItem[]; grounded: boolean; cachedAt: string }>(
      `/api/news/inspirational?lang=${encodeURIComponent(language)}`,
      { skipAuthRedirect: true },
    ),

  refreshNews: (language = 'hinglish') =>
    request<{ items: NewsItem[]; grounded: boolean; cachedAt: string }>('/api/news/refresh', {
      method: 'POST',
      body: JSON.stringify({ language }),
      skipAuthRedirect: true,
    }),

  listNotes: () => request<{ notes: NotebookPage[] }>('/api/notes'),
  saveNote: (body: {
    id?: string;
    title: string;
    paperStyle: 'ruled' | 'grid' | 'blank';
    inkDataUrl: string;
    textNotes: string;
    chapterId?: string;
  }) =>
    request<{ note: NotebookPage }>('/api/notes', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  deleteNote: (noteId: string) =>
    request<{ deleted: boolean }>(`/api/notes/${encodeURIComponent(noteId)}`, {
      method: 'DELETE',
    }),
  readHandwriting: (body: {
    image: { mimeType: 'image/jpeg' | 'image/png' | 'image/webp'; base64: string };
    mode?: 'transcribe' | 'solve';
    language?: string;
  }) =>
    request<{ text: string; tokensRemaining?: number }>('/api/ai/handwriting', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  startTest: (chapterId: string) =>
    request<{
      sessionId: string;
      startedAt: string;
      expiresAt: string;
      questions: TestQuestionPublic[];
    }>('/api/tests/start', {
      method: 'POST',
      body: JSON.stringify({ chapterId }),
    }),

  submitTest: (
    sessionId: string,
    answers: Array<{ questionId: string; selectedOptionIndex?: number; textAnswer?: string }>,
  ) =>
    request<AttemptResult>(`/api/tests/${encodeURIComponent(sessionId)}/submit`, {
      method: 'POST',
      body: JSON.stringify({ answers }),
    }),

  getStudyPlan: () =>
    request<{
      days: Array<{ day: string; focus: string; tasks: string[] }>;
      motivation: string;
      tokensRemaining?: number;
    }>('/api/ai/study-plan', { method: 'POST' }),

  getLabQuestions: (figureId: string, params: Record<string, number | string | boolean>) =>
    request<{
      questions: Array<{
        prompt: string;
        options: string[];
        correctIndex: number;
        explanation: string;
      }>;
      tokensRemaining?: number;
    }>('/api/ai/lab-questions', {
      method: 'POST',
      body: JSON.stringify({ figureId, params }),
    }),

  explain: (kind: 'lab' | 'calculator', payload: Record<string, unknown>) =>
    request<{ explanation: string; tokensRemaining?: number }>('/api/ai/explain', {
      method: 'POST',
      body: JSON.stringify({ kind, payload }),
    }),

  trackVideo: (chapterId: string, videoId: string, secondsWatched: number) =>
    request<{ saved: boolean }>('/api/progress/video', {
      method: 'POST',
      body: JSON.stringify({ chapterId, videoId, secondsWatched }),
    }),

  trackLab: (figureId: string, minutes: number, questionsAnswered: number) =>
    request<{ saved: boolean }>('/api/progress/lab', {
      method: 'POST',
      body: JSON.stringify({ figureId, minutes, questionsAnswered }),
    }),

  trackCalculator: (payload: {
    calculations: number;
    solversUsed: number;
    minutes: number;
    history: Array<{ expression: string; result: string; timestamp: string }>;
  }) =>
    request<{ saved: boolean }>('/api/progress/calculator', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getCertificateStatus: () => request<CertificateStatus>('/api/certificate/status'),
  issueCertificate: () => request<{ certificate: Certificate }>('/api/certificate/issue', { method: 'POST' }),
  verifyCertificate: (id: string) =>
    request<{
      valid: boolean;
      id: string;
      studentName: string;
      class: number;
      issuedAt: string;
    }>(`/api/certificate/verify/${encodeURIComponent(id)}`, {
      tokenOverride: null,
      skipAuthRedirect: true,
    }),

  teacherListStudents: (teacherToken: string) =>
    request<{
      students: Array<{
        id: string;
        name: string;
        class: number;
        school: string;
        overallPercent: number;
        chaptersCompleted: number;
        chaptersTotal: number;
        lastActiveAt: string;
      }>;
    }>('/api/teacher/students', {
      tokenOverride: teacherToken,
      skipAuthRedirect: true,
    }),

  teacherGetStudentDashboard: (teacherToken: string, id: string) =>
    request<DashboardPayload>(`/api/teacher/students/${encodeURIComponent(id)}`, {
      tokenOverride: teacherToken,
      skipAuthRedirect: true,
    }),

  getAdminAuthStatus: () =>
    request<{ configured: boolean; source: 'env' | 'claimed' | 'unclaimed' }>(
      '/api/admin/auth/status',
      { tokenOverride: null, skipAuthRedirect: true },
    ),

  adminSetup: (email: string, passcode: string) =>
    request<{ token: string; ownerEmail: string }>('/api/admin/auth/setup', {
      method: 'POST',
      body: JSON.stringify({ email, passcode }),
      tokenOverride: null,
      skipAuthRedirect: true,
    }),

  adminLogin: (email: string, passcode: string) =>
    request<{ token: string; ownerEmail: string }>('/api/admin/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, passcode }),
      tokenOverride: null,
      skipAuthRedirect: true,
    }),

  adminGetOverview: (adminToken: string) =>
    request<AdminOverviewPayload>('/api/admin/overview', {
      tokenOverride: adminToken,
      skipAuthRedirect: true,
    }),

  adminGetStudentDashboard: (adminToken: string, id: string) =>
    request<DashboardPayload>(`/api/admin/students/${encodeURIComponent(id)}`, {
      tokenOverride: adminToken,
      skipAuthRedirect: true,
    }),

  adminUpdateStudentTokens: (
    adminToken: string,
    id: string,
    body: { mode: 'set' | 'add'; amount: number; resetUsed?: boolean },
  ) =>
    request<{ student: Student; tokensRemaining: number }>(
      `/api/admin/students/${encodeURIComponent(id)}/tokens`,
      {
        method: 'PATCH',
        body: JSON.stringify(body),
        tokenOverride: adminToken,
        skipAuthRedirect: true,
      },
    ),

  adminUpdateStudentStatus: (
    adminToken: string,
    id: string,
    body: { suspended?: boolean; resetProgress?: boolean; class?: StudentClass },
  ) =>
    request<{ student: Student; resetApplied: boolean }>(
      `/api/admin/students/${encodeURIComponent(id)}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify(body),
        tokenOverride: adminToken,
        skipAuthRedirect: true,
      },
    ),

  adminGrantAllTokens: (adminToken: string, amount: number) =>
    request<{ updatedCount: number; addedTokens: number }>('/api/admin/tokens/grant-all', {
      method: 'POST',
      body: JSON.stringify({ amount }),
      tokenOverride: adminToken,
      skipAuthRedirect: true,
    }),

  adminDeleteStudent: (adminToken: string, id: string) =>
    request<{ deleted: boolean; id: string }>(`/api/admin/students/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      tokenOverride: adminToken,
      skipAuthRedirect: true,
    }),

  adminUpdateSettings: (
    adminToken: string,
    patch: Partial<{
      passPercent: number;
      testDurationSeconds: number;
      testCalculatorAllowed: boolean;
      defaultStudentTokens: number;
      announcement: string;
      enableAiNews: boolean;
      enableNotebook: boolean;
      enableFounderAgent: boolean;
    }>,
  ) =>
    request<{ runtimeSettings: RuntimeSettings }>('/api/admin/settings', {
      method: 'PATCH',
      body: JSON.stringify(patch),
      tokenOverride: adminToken,
      skipAuthRedirect: true,
    }),

  adminUpdateInquiry: (adminToken: string, id: string, status: 'open' | 'resolved') =>
    request<{ inquiry: FounderInquiry }>(`/api/admin/inquiries/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
      tokenOverride: adminToken,
      skipAuthRedirect: true,
    }),

  adminDeleteInquiry: (adminToken: string, id: string) =>
    request<{ deleted: boolean }>(`/api/admin/inquiries/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      tokenOverride: adminToken,
      skipAuthRedirect: true,
    }),
};
