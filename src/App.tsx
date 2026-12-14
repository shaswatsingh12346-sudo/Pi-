import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import {
  Award,
  BarChart3,
  BookOpen,
  Calculator as CalcIcon,
  Cuboid,
  Home as HomeIcon,
  Info,
  LogOut,
  NotebookPen,
  Shield,
  Sparkles,
  UserCircle2,
  X,
} from 'lucide-react';
import {
  type AppConfigResponse,
  api,
  getAuthToken,
  setAuthToken,
  setOnUnauthorized,
} from './api/client';
import { AboutModal } from './components/AboutModal';
import { AdminControlCentre } from './components/AdminControlCentre';
import { CertificateView } from './components/CertificateView';
import { Dashboard } from './components/Dashboard';
import { Footer } from './components/Footer';
import { FounderAgentModal } from './components/FounderAgentModal';
import { Home } from './components/Home';
import { InspirationNews } from './components/InspirationNews';
import { MockTest } from './components/MockTest';
import { Onboarding } from './components/Onboarding';
import { ParticlePiBackdrop } from './components/ParticlePiBackdrop';
import { PiLogo } from './components/PiLogo';
import { PiNotebook } from './components/PiNotebook';
import { StudentProfile } from './components/StudentProfile';
import { TeacherChat } from './components/TeacherChat';
import { VerifyCertificatePage } from './components/VerifyCertificatePage';
import { VideoPlayerModal } from './components/VideoPlayerModal';
import { STRINGS } from './strings';
import { type User, auth, firebaseReady, onAuthStateChanged, signOut } from './firebase';
import type { ActiveTab, Chapter, DashboardPayload, RuntimeSettings, Student, VideoItem } from './types';

const GeometryLab = lazy(() =>
  import('./components/GeometryLab').then((m) => ({ default: m.GeometryLab })),
);
const ScientificCalculator = lazy(() =>
  import('./components/ScientificCalculator').then((m) => ({ default: m.ScientificCalculator })),
);

function parseVerifyRoute(): string | null {
  if (typeof window === 'undefined') return null;
  const match = window.location.pathname.match(/^\/verify\/([^/]+)$/);
  return match ? decodeURIComponent(match[1]) : null;
}

export default function App() {
  const [verifyCertId, setVerifyCertId] = useState<string | null>(() => parseVerifyRoute());
  const [booting, setBooting] = useState(true);
  const [student, setStudent] = useState<Student | null>(null);
  const [dashboard, setDashboard] = useState<DashboardPayload | null>(null);
  const [notesCount, setNotesCount] = useState(0);

  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [videos, setVideos] = useState<Record<string, VideoItem[]>>({});
  const [labLinks, setLabLinks] = useState<Record<string, string[]>>({});
  const [appConfig, setAppConfig] = useState<AppConfigResponse>({
    passPercent: 40,
    testDurationSeconds: 1200,
    testCalculatorAllowed: false,
    defaultStudentTokens: 500,
    announcement: '',
    enableAiNews: true,
    enableNotebook: true,
    enableFounderAgent: true,
    aiAvailable: false,
    firebaseEnabled: false,
    whatsappCloudConfigured: false,
  });
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(() => !firebaseReady);

  const [activeTab, setActiveTab] = useState<ActiveTab>('home');
  const [chatChapter, setChatChapter] = useState<Chapter | null>(null);
  const [chatInitialQuestion, setChatInitialQuestion] = useState<string | null>(null);
  const [chatInitialImage, setChatInitialImage] = useState<{
    mimeType: 'image/png';
    base64: string;
    label?: string;
  } | null>(null);
  const [testChapter, setTestChapter] = useState<Chapter | null>(null);
  const [labFigureId, setLabFigureId] = useState<string | null>(null);
  const [calcInitialExpr, setCalcInitialExpr] = useState<string | undefined>(undefined);
  const [calcDrawerOpen, setCalcDrawerOpen] = useState(false);

  const [videoModalChapter, setVideoModalChapter] = useState<Chapter | null>(null);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [founderAgentOpen, setFounderAgentOpen] = useState(false);

  const refreshDashboard = useCallback(async () => {
    if (!getAuthToken()) return;
    try {
      const dash = await api.getDashboard();
      setDashboard(dash);
      setStudent(dash.student);
    } catch {
      // handled by 401 listener if unauthorized
    }
  }, []);

  const refreshNotesCount = useCallback(async () => {
    if (!getAuthToken()) return;
    try {
      const res = await api.listNotes();
      setNotesCount(res.notes.length);
    } catch {
      // ignore notes count preload failures
    }
  }, []);

  useEffect(() => {
    setOnUnauthorized(() => {
      setStudent(null);
      setDashboard(null);
      setNotesCount(0);
      setActiveTab('home');
      setCalcDrawerOpen(false);
    });
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setVerifyCertId(parseVerifyRoute());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (!firebaseReady || !auth) {
      setAuthReady(true);
      return;
    }
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user && user.emailVerified ? user : null);
      setAuthReady(true);
    });
    const fallbackTimer = setTimeout(() => setAuthReady(true), 2000);
    return () => {
      unsub();
      clearTimeout(fallbackTimer);
    };
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [chRes, vidRes, labRes, cfgRes] = await Promise.all([
          api.getChapters(),
          api.getVideos(),
          api.getLabLinks(),
          api.getConfig(),
        ]);
        if (!active) return;
        setChapters(chRes.chapters);
        setVideos(vidRes.videos);
        setLabLinks(labRes.labLinks);
        setAppConfig(cfgRes);

        if (getAuthToken()) {
          try {
            const [meRes, dashRes, notesRes] = await Promise.all([
              api.getMe(),
              api.getDashboard(),
              api.listNotes().catch(() => ({ notes: [] })),
            ]);
            if (active) {
              setStudent(meRes.student);
              setDashboard(dashRes);
              setNotesCount(notesRes.notes.length);
            }
          } catch {
            setAuthToken(null);
          }
        }
      } catch {
        // startup fetch errors fall back gracefully
      } finally {
        if (active) setBooting(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const openVerifyPage = (certId: string) => {
    window.history.pushState({}, '', `/verify/${encodeURIComponent(certId)}`);
    setVerifyCertId(certId);
  };

  const closeVerifyPage = () => {
    window.history.pushState({}, '', '/');
    setVerifyCertId(null);
  };

  const handleLogout = () => {
    setAuthToken(null);
    if (auth?.currentUser) {
      void signOut(auth).catch(() => {});
    }
    setFirebaseUser(null);
    setStudent(null);
    setDashboard(null);
    setNotesCount(0);
    setActiveTab('home');
    setCalcDrawerOpen(false);
  };

  const handleOpenChat = (chapter?: Chapter, initialQuestion?: string) => {
    if (chapter) setChatChapter(chapter);
    if (initialQuestion) setChatInitialQuestion(initialQuestion);
    setActiveTab('teacher');
  };

  const handleStartTest = (chapter: Chapter) => {
    setTestChapter(chapter);
    setCalcDrawerOpen(false);
    setActiveTab('test');
  };

  const handleOpenLab = (figureId?: string) => {
    if (figureId) setLabFigureId(figureId);
    setActiveTab('lab');
  };

  const handleOpenCalculator = (initialExpr?: string) => {
    if (initialExpr !== undefined) setCalcInitialExpr(initialExpr);
    if (activeTab === 'teacher' || activeTab === 'lab' || activeTab === 'notebook') {
      setCalcDrawerOpen(true);
    } else if (activeTab === 'test') {
      if (appConfig.testCalculatorAllowed) setCalcDrawerOpen(true);
    } else {
      setActiveTab('calculator');
    }
  };

  const handleCheckNotebookWithPi = (imageBase64: string, title: string, textNotes: string) => {
    setChatInitialImage({
      mimeType: 'image/png',
      base64: imageBase64,
      label: title,
    });
    const promptNote = textNotes.trim()
      ? `Notes text: "${textNotes.trim()}". `
      : '';
    setChatInitialQuestion(
      `Meri π Crater Notebook page "${title}" check karo. ${promptNote}Galtiyan sudharo aur step-by-step feedback do.`,
    );
    setActiveTab('teacher');
  };

  const handleAskPiFromNews = (question: string) => {
    setChatChapter(null);
    setChatInitialQuestion(question);
    setActiveTab('teacher');
  };

  const handleSettingsUpdated = (settings: RuntimeSettings) => {
    setAppConfig((prev) => ({
      ...prev,
      passPercent: settings.passPercent,
      testDurationSeconds: settings.testDurationSeconds,
      testCalculatorAllowed: settings.testCalculatorAllowed,
      defaultStudentTokens: settings.defaultStudentTokens ?? prev.defaultStudentTokens,
      announcement: settings.announcement,
      enableAiNews: settings.enableAiNews,
      enableNotebook: settings.enableNotebook,
      enableFounderAgent: settings.enableFounderAgent,
    }));
  };

  const handleTokensUpdated = useCallback(
    (rem: number) => {
      setStudent((prev) => {
        if (!prev) return prev;
        const total = Math.max(prev.aiTokens ?? appConfig.defaultStudentTokens ?? 500, rem);
        return {
          ...prev,
          aiTokens: total,
          aiTokensUsed: Math.max(0, total - rem),
        };
      });
    },
    [appConfig.defaultStudentTokens],
  );

  const studentTokensRemaining = student
    ? Math.max(
        0,
        (student.aiTokens ?? appConfig.defaultStudentTokens ?? 500) - (student.aiTokensUsed ?? 0),
      )
    : 0;

  const showBackdrop = Boolean(verifyCertId) || !student || activeTab === 'home';

  const desktopNavItems: Array<{ id: ActiveTab; label: string; icon: React.ReactNode }> = [
    { id: 'home', label: STRINGS.nav.home, icon: <HomeIcon className="h-4 w-4" /> },
    { id: 'teacher', label: STRINGS.nav.teacher, icon: <BookOpen className="h-4 w-4" /> },
    ...(appConfig.enableNotebook
      ? [{ id: 'notebook' as ActiveTab, label: 'Notebook', icon: <NotebookPen className="h-4 w-4" /> }]
      : []),
    { id: 'lab', label: STRINGS.nav.lab, icon: <Cuboid className="h-4 w-4" /> },
    { id: 'calculator', label: STRINGS.nav.calculator, icon: <CalcIcon className="h-4 w-4" /> },
    ...(appConfig.enableAiNews
      ? [{ id: 'news' as ActiveTab, label: 'Air News', icon: <Sparkles className="h-4 w-4" /> }]
      : []),
    { id: 'dashboard', label: STRINGS.nav.dashboard, icon: <BarChart3 className="h-4 w-4" /> },
    { id: 'profile', label: 'Profile', icon: <UserCircle2 className="h-4 w-4" /> },
  ];

  const mobileNavItems: Array<{ id: ActiveTab; label: string; icon: React.ReactNode }> = [
    { id: 'home', label: STRINGS.nav.home, icon: <HomeIcon className="h-4 w-4" /> },
    { id: 'teacher', label: 'Pi AI', icon: <BookOpen className="h-4 w-4" /> },
    ...(appConfig.enableNotebook
      ? [{ id: 'notebook' as ActiveTab, label: 'Copy', icon: <NotebookPen className="h-4 w-4" /> }]
      : []),
    { id: 'lab', label: '3D Lab', icon: <Cuboid className="h-4 w-4" /> },
    ...(appConfig.enableAiNews
      ? [{ id: 'news' as ActiveTab, label: 'News', icon: <Sparkles className="h-4 w-4" /> }]
      : []),
    { id: 'profile', label: 'Profile', icon: <UserCircle2 className="h-4 w-4" /> },
  ];

  const showFloatingCalc =
    Boolean(student) &&
    !verifyCertId &&
    (activeTab === 'teacher' || activeTab === 'lab' || activeTab === 'test' || activeTab === 'notebook');

  const floatingCalcDisabled = activeTab === 'test' && !appConfig.testCalculatorAllowed;

  return (
    <div className="pi-grain relative flex min-h-screen flex-col bg-[#05060f] text-slate-100">
      {showBackdrop && <ParticlePiBackdrop active={showBackdrop} />}

      {/* Desktop / Mobile Top Header */}
      {student && !verifyCertId && (
        <header className="sticky top-0 z-30 border-b border-white/10 bg-[#05060f]/85 backdrop-blur-md">
          <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-2 px-4 py-2.5">
            <button
              type="button"
              onClick={() => setActiveTab('home')}
              className="flex shrink-0 items-center gap-2.5 text-left focus-visible:outline-2 focus-visible:outline-[#aa88ff]"
            >
              <PiLogo size={32} />
              <div className="leading-tight">
                <span className="plus-lighter-glow block text-base font-extrabold text-white">
                  {STRINGS.brand.name}
                </span>
                <span className="block font-mono-ui text-[10px] text-[#aa88ff]">
                  {student.name} · Class {student.class}
                </span>
              </div>
            </button>

            <nav className="hidden items-center gap-1 overflow-x-auto lg:flex" aria-label="Primary navigation">
              {desktopNavItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 py-2 text-xs font-semibold transition ${
                    activeTab === item.id
                      ? 'bg-[#5b5bff] text-white'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              ))}
            </nav>

            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => setActiveTab('certificate')}
                title={STRINGS.nav.certificate}
                aria-label={STRINGS.nav.certificate}
                className={`rounded-xl p-2 transition ${
                  activeTab === 'certificate'
                    ? 'bg-[#5b5bff] text-white'
                    : 'bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Award className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('admin')}
                title="Owner Admin Control Centre"
                aria-label="Owner Admin Control Centre"
                className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
                  activeTab === 'admin'
                    ? 'border-[#aa88ff] bg-[#5b5bff] text-white'
                    : 'border-white/15 bg-white/5 text-amber-300 hover:bg-white/10'
                }`}
              >
                <Shield className="h-3.5 w-3.5" />
                <span className="hidden xl:inline">Admin</span>
              </button>
              <button
                type="button"
                onClick={() => setAboutOpen(true)}
                aria-label={STRINGS.nav.about}
                className="rounded-xl bg-white/5 p-2 text-slate-300 hover:bg-white/10 hover:text-white"
              >
                <Info className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{STRINGS.nav.logout}</span>
              </button>
            </div>
          </div>
        </header>
      )}

      {/* Main Content */}
      <main className="relative z-10 flex-1">
        {booting || !authReady ? (
          <div className="flex min-h-[65vh] flex-col items-center justify-center gap-3">
            <PiLogo size={52} />
            <p className="font-mono-ui text-xs text-[#aa88ff]">π Pi load ho raha hai...</p>
          </div>
        ) : verifyCertId ? (
          <VerifyCertificatePage certId={verifyCertId} onGoHome={closeVerifyPage} />
        ) : !student ? (
          <Onboarding
            existingStudent={null}
            preAuthedFirebaseUser={firebaseUser}
            firebaseEnabled={appConfig.firebaseEnabled}
            onComplete={(newStudent, token, newDash) => {
              setAuthToken(token);
              setStudent(newStudent);
              setDashboard(newDash);
              void refreshNotesCount();
              setActiveTab('home');
            }}
            onDeleted={handleLogout}
          />
        ) : (
          <>
            {activeTab === 'home' && (
              <Home
                student={student}
                chapters={chapters}
                videos={videos}
                labLinks={labLinks}
                dashboard={dashboard}
                announcement={appConfig.announcement}
                enableNotebook={appConfig.enableNotebook}
                enableAiNews={appConfig.enableAiNews}
                onOpenChat={handleOpenChat}
                onStartTest={handleStartTest}
                onOpenVideos={(ch) => setVideoModalChapter(ch)}
                onOpenLab={handleOpenLab}
                onOpenCalculator={handleOpenCalculator}
                onOpenDashboard={() => setActiveTab('dashboard')}
                onOpenCertificate={() => setActiveTab('certificate')}
                onOpenNotebook={() => setActiveTab('notebook')}
                onOpenNews={() => setActiveTab('news')}
                onOpenProfile={() => setActiveTab('profile')}
              />
            )}

            {activeTab === 'teacher' && (
              <TeacherChat
                activeChapter={chatChapter}
                defaultLanguage={student.preferredLanguage || 'hinglish'}
                tokensRemaining={studentTokensRemaining}
                initialQuestion={chatInitialQuestion}
                initialImage={chatInitialImage}
                videos={videos}
                labLinks={labLinks}
                onClearInitialQuestion={() => setChatInitialQuestion(null)}
                onClearInitialImage={() => setChatInitialImage(null)}
                onTokensUpdated={handleTokensUpdated}
                onOpenVideos={(ch) => setVideoModalChapter(ch)}
                onOpenLab={handleOpenLab}
                onOpenCalculator={handleOpenCalculator}
              />
            )}

            {activeTab === 'notebook' && appConfig.enableNotebook && (
              <PiNotebook
                student={student}
                onCheckWithPi={handleCheckNotebookWithPi}
                onNotesCountChange={setNotesCount}
                onTokensUpdated={handleTokensUpdated}
              />
            )}

            {activeTab === 'news' && appConfig.enableAiNews && (
              <InspirationNews
                defaultLanguage={student.preferredLanguage || 'hinglish'}
                onAskPi={handleAskPiFromNews}
              />
            )}

            {activeTab === 'test' && (
              <MockTest
                student={student}
                chapter={
                  testChapter ||
                  chapters.find((c) => c.class === student.class) ||
                  chapters[0]
                }
                calculatorAllowed={appConfig.testCalculatorAllowed}
                onOpenCalculator={() => handleOpenCalculator()}
                onFinished={() => {
                  void refreshDashboard();
                }}
                onBackHome={() => setActiveTab('home')}
                onStudentUpdated={(updated) => {
                  setStudent(updated);
                }}
              />
            )}

            {activeTab === 'lab' && (
              <Suspense
                fallback={
                  <div className="flex min-h-[55vh] items-center justify-center font-mono-ui text-xs text-[#aa88ff]">
                    3D Geometry Lab load ho raha hai...
                  </div>
                }
              >
                <GeometryLab
                  initialFigureId={labFigureId}
                  onPracticeTracked={() => {
                    void refreshDashboard();
                  }}
                  onTokensUpdated={handleTokensUpdated}
                />
              </Suspense>
            )}

            {activeTab === 'calculator' && (
              <Suspense
                fallback={
                  <div className="flex min-h-[55vh] items-center justify-center font-mono-ui text-xs text-[#aa88ff]">
                    Scientific Calculator load ho raha hai...
                  </div>
                }
              >
                <ScientificCalculator
                  initialExpression={calcInitialExpr}
                  onTokensUpdated={handleTokensUpdated}
                />
              </Suspense>
            )}

            {activeTab === 'dashboard' && dashboard && (
              <Dashboard
                dashboard={dashboard}
                onRefresh={() => {
                  void refreshDashboard();
                }}
                onStudentUpdated={(updated) => {
                  setStudent(updated);
                }}
                onTokensUpdated={handleTokensUpdated}
              />
            )}

            {activeTab === 'profile' && (
              <StudentProfile
                student={student}
                dashboard={dashboard}
                notesCount={notesCount}
                tokensRemaining={studentTokensRemaining}
                onUpdated={(updated) => {
                  setStudent(updated);
                  void refreshDashboard();
                }}
                onDeleted={handleLogout}
                onOpenCertificate={() => setActiveTab('certificate')}
              />
            )}

            {activeTab === 'certificate' && (
              <CertificateView onOpenVerify={openVerifyPage} />
            )}

            {activeTab === 'admin' && (
              <AdminControlCentre onSettingsUpdated={handleSettingsUpdated} />
            )}
          </>
        )}
      </main>

      {/* Floating Calculator Toggle Button in AI Teacher, Lab, Notebook & Mock Test */}
      {showFloatingCalc && (
        <button
          type="button"
          disabled={floatingCalcDisabled}
          onClick={() => setCalcDrawerOpen(true)}
          title={
            floatingCalcDisabled
              ? STRINGS.test.calcBlocked
              : 'Scientific Calculator kholo'
          }
          aria-label="Open Scientific Calculator"
          className={`fixed bottom-20 right-4 z-30 flex h-12 w-12 items-center justify-center rounded-2xl border border-white/20 text-xl shadow-2xl transition md:bottom-6 md:right-6 ${
            floatingCalcDisabled
              ? 'cursor-not-allowed bg-slate-800/80 text-slate-500'
              : 'bg-[#5b5bff] text-white hover:bg-[#4949e0] hover:scale-105'
          }`}
        >
          🧮
        </button>
      )}

      {/* Slide-over Calculator Drawer */}
      {calcDrawerOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Scientific Calculator Drawer"
        >
          <div className="relative h-full w-full max-w-2xl overflow-y-auto bg-[#0b0d1f] p-2 shadow-2xl border-l border-white/15">
            <div className="flex justify-end p-2">
              <button
                type="button"
                onClick={() => setCalcDrawerOpen(false)}
                aria-label="Close calculator drawer"
                className="rounded-xl bg-white/10 p-2 text-slate-300 hover:bg-white/20"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <Suspense
              fallback={
                <div className="p-8 text-center font-mono-ui text-xs text-[#aa88ff]">
                  Calculator load ho raha hai...
                </div>
              }
            >
              <ScientificCalculator
                initialExpression={calcInitialExpr}
                isDrawer
                onClose={() => setCalcDrawerOpen(false)}
                onTokensUpdated={handleTokensUpdated}
              />
            </Suspense>
          </div>
        </div>
      )}

      {/* Mobile Sticky Bottom Navigation Bar */}
      {student && !verifyCertId && (
        <nav
          className="fixed bottom-0 left-0 right-0 z-30 flex items-center justify-around border-t border-white/15 bg-[#05060f]/95 px-1 py-1.5 backdrop-blur-md lg:hidden"
          aria-label="Mobile navigation"
        >
          {mobileNavItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center gap-0.5 rounded-xl px-2 py-1 text-[10px] font-medium ${
                activeTab === item.id ? 'text-[#aa88ff] font-bold' : 'text-slate-400'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </nav>
      )}

      {/* Video Player Modal */}
      {videoModalChapter && (
        <VideoPlayerModal
          chapter={videoModalChapter}
          videos={videos[videoModalChapter.id] || []}
          onClose={() => setVideoModalChapter(null)}
          onWatched={() => {
            void refreshDashboard();
          }}
        />
      )}

      {/* About Modal */}
      {aboutOpen && (
        <AboutModal
          onClose={() => setAboutOpen(false)}
          onOpenFounderAgent={() => {
            if (appConfig.enableFounderAgent) {
              setAboutOpen(false);
              setFounderAgentOpen(true);
            }
          }}
        />
      )}

      {/* Shashwat Singh Tomar AI Agent Modal (triggered when clicking 7887222907) */}
      {founderAgentOpen && appConfig.enableFounderAgent && (
        <FounderAgentModal
          defaultName={student?.name || ''}
          defaultLanguage={student?.preferredLanguage || 'hinglish'}
          onClose={() => setFounderAgentOpen(false)}
        />
      )}

      {/* Always-visible Credits Footer */}
      <div className={student && !verifyCertId ? 'pb-14 lg:pb-0' : ''}>
        <Footer
          onOpenAbout={() => setAboutOpen(true)}
          onOpenFounderAgent={() => {
            if (appConfig.enableFounderAgent) {
              setFounderAgentOpen(true);
            }
          }}
        />
      </div>
    </div>
  );
}
