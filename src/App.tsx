import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import { Download, UploadCloud, X } from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  getClassroomAccessToken,
  initClassroomAuth,
  signInWithGoogleClassroom,
  signOutGoogleClassroom,
} from './auth/googleClassroomAuth';
import { DEMO_CLASSROOM_COURSES } from './data/demoClassroom';
import type {
  ClassroomAssignment,
  ClassroomCourse,
  MasteryEvaluation,
  StudyGraph,
} from './shared/studyGraphSchema';
import { buildStudyGraphMarkdown, downloadMarkdownFile } from './utils/exportMarkdown';
import { IntakeLandingScreen } from './components/IntakeLandingScreen';
import { ClassroomDropdown } from './components/ClassroomDropdown';
import { Neo4jForceGraph } from './components/Neo4jForceGraph';
import { ExpandedNodePanel } from './components/ExpandedNodePanel';

interface RuntimeConfig {
  badgeText: string;
  maxPdfSizeMb: number;
  maxPdfPages: number;
}

export default function App() {
  const [view, setView] = useState<'intake' | 'graph'>('intake');
  const [config, setConfig] = useState<RuntimeConfig>({
    badgeText: '',
    maxPdfSizeMb: 5,
    maxPdfPages: 10,
  });

  const [graph, setGraph] = useState<StudyGraph | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [tutorHighlightNote, setTutorHighlightNote] = useState<string | null>(null);

  const [demoCourses, setDemoCourses] = useState<ClassroomCourse[]>(DEMO_CLASSROOM_COURSES);
  const [googleCourses, setGoogleCourses] = useState<ClassroomCourse[]>([]);
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [googleConnected, setGoogleConnected] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [isLoadingGoogleCourses, setIsLoadingGoogleCourses] = useState(false);
  const [isGeneratingGraph, setIsGeneratingGraph] = useState(false);
  const [appError, setAppError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/config')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && typeof data.maxPdfSizeMb === 'number') {
          setConfig({
            badgeText: String(data.badgeText || ''),
            maxPdfSizeMb: data.maxPdfSizeMb,
            maxPdfPages: data.maxPdfPages,
          });
        }
      })
      .catch(() => {});

    fetch('/api/classroom/courses')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.demoCourses?.length) {
          setDemoCourses(data.demoCourses as ClassroomCourse[]);
        }
      })
      .catch(() => {});
  }, []);

  const fetchGoogleCoursesWithToken = useCallback(async (token: string) => {
    setIsLoadingGoogleCourses(true);
    setAppError(null);
    try {
      const res = await fetch('/api/classroom/courses', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        setGoogleConnected(false);
        setGoogleCourses([]);
        throw new Error(data.error || 'Google Classroom authorization expired. Please sign in again.');
      }
      if (!res.ok) {
        throw new Error(data.error || 'Could not load Google Classroom courses.');
      }
      setGoogleConnected(true);
      setGoogleCourses((data.googleCourses || []) as ClassroomCourse[]);
    } catch (err) {
      setAppError(err instanceof Error ? err.message : 'Failed to fetch Classroom courses.');
    } finally {
      setIsLoadingGoogleCourses(false);
    }
  }, []);

  useEffect(() => {
    return initClassroomAuth(
      (user, accessToken) => {
        setGoogleUser(user);
        setGoogleConnected(true);
        fetchGoogleCoursesWithToken(accessToken);
      },
      () => {
        setGoogleUser(null);
        setGoogleConnected(false);
        setGoogleCourses([]);
      },
    );
  }, [fetchGoogleCoursesWithToken]);

  const handleGoogleSignIn = async () => {
    setIsSigningIn(true);
    setAppError(null);
    try {
      const { user, accessToken } = await signInWithGoogleClassroom();
      setGoogleUser(user);
      setGoogleConnected(true);
      await fetchGoogleCoursesWithToken(accessToken);
    } catch (err) {
      setAppError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleGoogleSignOut = async () => {
    await signOutGoogleClassroom();
    setGoogleUser(null);
    setGoogleConnected(false);
    setGoogleCourses([]);
  };

  const handleRefreshGoogleCourses = async () => {
    const token = getClassroomAccessToken();
    if (!token) {
      setGoogleConnected(false);
      return;
    }
    await fetchGoogleCoursesWithToken(token);
  };

  const activateGraph = (nextGraph: StudyGraph) => {
    setGraph(nextGraph);
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
    setTutorHighlightNote(null);
    setView('graph');
  };

  const handleSelectAssignment = async (
    course: ClassroomCourse,
    assignment: ClassroomAssignment,
    forceRegenerate = false,
  ) => {
    setAppError(null);
    if (!forceRegenerate && assignment.preloadedGraph) {
      activateGraph(assignment.preloadedGraph);
      return;
    }

    setIsGeneratingGraph(true);
    try {
      const sourceOrigin = course.source === 'google' ? 'google_classroom' : 'mock_classroom';
      const sourceLabel =
        course.source === 'google'
          ? `Google Classroom · ${course.name}`
          : `Sample Classroom · ${course.name}`;

      const res = await fetch('/api/graph/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: assignment.title,
          courseTitle: course.name,
          sourceOrigin,
          sourceLabel,
          text: assignment.studyText,
        }),
      });
      const rawBody = await res.text();
      let data: { graph?: StudyGraph; error?: string } = {};
      try {
        data = JSON.parse(rawBody) as { graph?: StudyGraph; error?: string };
      } catch {
        // Non-JSON proxy or gateway error
      }
      if (!res.ok || !data.graph) {
        if (res.status === 413) {
          throw new Error('The uploaded material is too large (HTTP 413). Keep files under 5 MB or paste text notes.');
        }
        if (res.status === 504 || res.status === 502) {
          throw new Error(
            data.error ||
              `The server timed out or returned HTTP ${res.status} while building the graph. Try fewer PDF pages or paste key excerpts.`,
          );
        }
        throw new Error(
          data.error || `Failed to generate concept graph from Classroom (HTTP ${res.status}).`,
        );
      }
      activateGraph(data.graph);
    } catch (err) {
      setAppError(err instanceof Error ? err.message : 'Could not build concept graph.');
    } finally {
      setIsGeneratingGraph(false);
    }
  };

  const handleGenerateFromUpload = async (payload: {
    pdfFile: File | null;
    imageFile: File | null;
    text: string;
    title: string;
  }) => {
    setAppError(null);
    const maxBytes = config.maxPdfSizeMb * 1024 * 1024;
    if (payload.pdfFile && payload.pdfFile.size > maxBytes) {
      setAppError(`Your PDF is ${(payload.pdfFile.size / (1024 * 1024)).toFixed(1)} MB, which exceeds the ${config.maxPdfSizeMb} MB limit.`);
      return;
    }
    if (payload.imageFile && payload.imageFile.size > maxBytes) {
      setAppError(`Your image exceeds the ${config.maxPdfSizeMb} MB size limit.`);
      return;
    }

    setIsGeneratingGraph(true);
    try {
      const formData = new FormData();
      if (payload.pdfFile) formData.append('pdf', payload.pdfFile);
      if (payload.imageFile) formData.append('image', payload.imageFile);
      if (payload.text.trim()) formData.append('text', payload.text.trim());
      if (payload.title.trim()) formData.append('title', payload.title.trim());
      formData.append('courseTitle', 'Uploaded Study Material');
      formData.append('sourceOrigin', 'user_upload');

      const res = await fetch('/api/graph/generate', {
        method: 'POST',
        body: formData,
      });
      const rawBody = await res.text();
      let data: { graph?: StudyGraph; error?: string } = {};
      try {
        data = JSON.parse(rawBody) as { graph?: StudyGraph; error?: string };
      } catch {
        // Non-JSON proxy or gateway error
      }
      if (!res.ok || !data.graph) {
        if (res.status === 413) {
          throw new Error('The uploaded file is too large for the request limit (HTTP 413). Try a smaller PDF or paste notes.');
        }
        if (res.status === 504 || res.status === 502) {
          throw new Error(
            data.error ||
              `Graph extraction timed out or returned HTTP ${res.status}. Try a shorter PDF (1–5 pages) or paste key sections.`,
          );
        }
        throw new Error(
          data.error || `Failed to extract concept graph from upload (HTTP ${res.status}).`,
        );
      }
      activateGraph(data.graph);
    } catch (err) {
      setAppError(err instanceof Error ? err.message : 'Upload processing failed.');
    } finally {
      setIsGeneratingGraph(false);
    }
  };

  const handleUpdateNodeEvaluation = (nodeId: string, evaluation: MasteryEvaluation) => {
    setGraph((prev) =>
      prev
        ? {
            ...prev,
            nodes: prev.nodes.map((n) =>
              n.id === nodeId
                ? {
                    ...n,
                    masteryStatus: evaluation.masteryTier,
                    latestEvaluation: evaluation,
                  }
                : n,
            ),
          }
        : prev,
    );
  };

  const handleTutorFocusNode = (nodeId: string, reason: string) => {
    setSelectedNodeId(nodeId);
    setTutorHighlightNote(reason);
    window.setTimeout(() => {
      setTutorHighlightNote((curr) => (curr === reason ? null : curr));
    }, 6000);
  };

  const selectedNode = useMemo(
    () => (graph && selectedNodeId ? graph.nodes.find((n) => n.id === selectedNodeId) || null : null),
    [graph, selectedNodeId],
  );

  const proficientCount = useMemo(
    () => (graph ? graph.nodes.filter((n) => n.masteryStatus === 'proficient').length : 0),
    [graph],
  );

  const handleExportMarkdown = () => {
    if (!graph) return;
    const md = buildStudyGraphMarkdown(graph);
    const safeName =
      graph.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'study-graph';
    downloadMarkdownFile(`${safeName}-lociai.md`, md);
  };

  return (
    <div className="min-h-screen lg:h-screen flex flex-col bg-[#0B1016] text-[#F1F5F9]">
      {/* Strict 3-Zone Top Bar */}
      <header className="h-[64px] px-4 sm:px-6 border-b border-[#243040] bg-[#0B1016] flex items-center justify-between gap-8 shrink-0 relative z-30">
        {/* Zone 1: Wordmark */}
        <button
          type="button"
          onClick={() => setView('intake')}
          className="font-display text-xl font-bold tracking-tight text-white whitespace-nowrap shrink-0"
        >
          LociAI
        </button>

        {/* Zone 2: Clean Single-Line Nav + In-Website Classroom Dropdown */}
        <nav className="flex items-center gap-6 text-xs font-medium text-slate-400">
          <button
            type="button"
            onClick={() => setView('intake')}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
              view === 'intake' ? 'border-amber-400 text-white' : 'border-transparent hover:text-white'
            }`}
          >
            Upload
          </button>
          <button
            type="button"
            disabled={!graph}
            onClick={() => graph && setView('graph')}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors disabled:opacity-40 ${
              view === 'graph' ? 'border-amber-400 text-white' : 'border-transparent hover:text-white'
            }`}
          >
            Concept Graph
          </button>
          <ClassroomDropdown
            googleUser={googleUser}
            googleConnected={googleConnected}
            googleCourses={googleCourses}
            demoCourses={demoCourses}
            isSigningIn={isSigningIn}
            isLoadingGoogleCourses={isLoadingGoogleCourses}
            isGenerating={isGeneratingGraph}
            onGoogleSignIn={handleGoogleSignIn}
            onGoogleSignOut={handleGoogleSignOut}
            onRefreshGoogleCourses={handleRefreshGoogleCourses}
            onSelectAssignment={handleSelectAssignment}
          />
          {graph && (
            <span className="hidden md:inline font-mono tabular-nums text-[11px] text-slate-400 whitespace-nowrap shrink-0">
              {proficientCount}/{graph.nodes.length} mastered
            </span>
          )}
        </nav>

        {/* Zone 3: Single Primary Action (+ optional BADGE_TEXT revision marker) */}
        <div className="hidden sm:flex items-center gap-3 shrink-0">
          {config.badgeText && (
            <span
              title={config.badgeText}
              className="hidden lg:inline-block max-w-[260px] truncate text-[11px] font-medium text-amber-400 whitespace-nowrap"
            >
              {config.badgeText}
            </span>
          )}
          {graph && view === 'graph' ? (
            <button
              type="button"
              onClick={handleExportMarkdown}
              className="px-3.5 py-1.5 rounded-lg border border-[#2C3A4E] bg-[#141B24] text-xs font-semibold text-white hover:border-amber-400 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5 text-amber-400" />
              <span>Export Notes</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setView(graph ? 'graph' : 'intake')}
              className="px-3.5 py-1.5 rounded-lg bg-amber-500 text-[#0B1016] text-xs font-bold hover:bg-amber-400 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <UploadCloud className="w-3.5 h-3.5" />
              <span>{graph ? 'Open Graph' : 'Upload Material'}</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 min-h-0 relative">
        {view === 'graph' && appError && (
          <div className="absolute top-3 right-3 z-30 max-w-sm rounded-xl border border-rose-500/40 bg-rose-950/90 px-3.5 py-2.5 text-xs text-rose-100 flex items-start justify-between gap-2 shadow-lg">
            <span>{appError}</span>
            <button type="button" onClick={() => setAppError(null)} className="text-rose-200 hover:text-white">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {view === 'intake' || !graph ? (
          <IntakeLandingScreen
            badgeText={config.badgeText}
            maxPdfSizeMb={config.maxPdfSizeMb}
            maxPdfPages={config.maxPdfPages}
            isGenerating={isGeneratingGraph}
            errorMessage={appError}
            hasExistingGraph={Boolean(graph)}
            onReturnToGraph={() => setView('graph')}
            onGenerateFromUpload={handleGenerateFromUpload}
          />
        ) : (
          <div className="h-full relative">
            <Neo4jForceGraph
              graph={graph}
              selectedNodeId={selectedNodeId}
              selectedEdgeId={selectedEdgeId}
              tutorHighlightNote={tutorHighlightNote}
              onSelectNode={setSelectedNodeId}
              onSelectEdge={setSelectedEdgeId}
              onOpenIntake={() => setView('intake')}
            />

            <AnimatePresence>
              {selectedNode && (
                <ExpandedNodePanel
                  key={selectedNode.id}
                  graph={graph}
                  node={selectedNode}
                  onClose={() => setSelectedNodeId(null)}
                  onSelectNode={setSelectedNodeId}
                  onUpdateNodeEvaluation={handleUpdateNodeEvaluation}
                  onTutorFocusNode={handleTutorFocusNode}
                />
              )}
            </AnimatePresence>
          </div>
        )}
      </main>
    </div>
  );
}
