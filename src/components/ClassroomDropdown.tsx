import { useEffect, useRef, useState } from 'react';
import { ChevronDown, FileText, GraduationCap, Loader2, LogOut, RefreshCw } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { ClassroomAssignment, ClassroomCourse } from '../shared/studyGraphSchema';

interface ClassroomDropdownProps {
  googleUser: User | null;
  googleConnected: boolean;
  googleCourses: ClassroomCourse[];
  demoCourses: ClassroomCourse[];
  isSigningIn: boolean;
  isLoadingGoogleCourses: boolean;
  isGenerating: boolean;
  onGoogleSignIn: () => void;
  onGoogleSignOut: () => void;
  onRefreshGoogleCourses: () => void;
  onSelectAssignment: (course: ClassroomCourse, assignment: ClassroomAssignment, forceRegenerate?: boolean) => void;
}

export function ClassroomDropdown({
  googleUser,
  googleConnected,
  googleCourses,
  demoCourses,
  isSigningIn,
  isLoadingGoogleCourses,
  isGenerating,
  onGoogleSignIn,
  onGoogleSignOut,
  onRefreshGoogleCourses,
  onSelectAssignment,
}: ClassroomDropdownProps) {
  const [open, setOpen] = useState(false);
  const [showSampleFallback, setShowSampleFallback] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors flex items-center gap-1.5 ${
          open
            ? 'border-amber-400 text-white'
            : googleConnected
              ? 'border-transparent text-emerald-300 hover:text-white'
              : 'border-transparent hover:text-white'
        }`}
      >
        <span>Classroom</span>
        <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="absolute right-0 md:left-0 mt-3 w-[340px] sm:w-[390px] rounded-xl border border-[#263242] bg-[#141B24] shadow-2xl p-4 z-50 space-y-3 text-left">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#243040]">
            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              <GraduationCap className="w-4 h-4 text-amber-400" />
              <span>Google Classroom Sync</span>
            </div>
            {googleConnected && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={onRefreshGoogleCourses}
                  disabled={isLoadingGoogleCourses}
                  className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-[#1E293B]"
                  title="Refresh courses"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingGoogleCourses ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={onGoogleSignOut}
                  className="px-2 py-1 rounded-md text-[11px] text-slate-400 hover:text-white hover:bg-[#1E293B] flex items-center gap-1"
                >
                  <LogOut className="w-3 h-3" />
                  <span>Sign out</span>
                </button>
              </div>
            )}
          </div>

          {!googleConnected ? (
            <div className="space-y-3">
              <p className="text-xs text-slate-400 leading-relaxed">
                Sign in with Google to browse your active Classroom courses and turn any assignment or material into a concept graph.
              </p>

              <button
                type="button"
                disabled={isSigningIn}
                onClick={onGoogleSignIn}
                className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-lg bg-white text-[#1F1F1F] text-xs font-semibold hover:bg-slate-100 transition-colors disabled:opacity-60"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                </svg>
                <span>{isSigningIn ? 'Signing in...' : 'Sign in with Google'}</span>
              </button>

              {demoCourses.length > 0 && (
                <div className="pt-2 border-t border-[#243040]">
                  <button
                    type="button"
                    onClick={() => setShowSampleFallback((s) => !s)}
                    className="text-[11px] text-slate-400 hover:text-amber-400 transition-colors"
                  >
                    {showSampleFallback ? 'Hide sample Classroom courses' : 'Preview with sample Classroom courses'}
                  </button>

                  {showSampleFallback && (
                    <div className="mt-2.5 max-h-56 overflow-y-auto space-y-2">
                      {demoCourses.map((course) => (
                        <div key={course.id} className="rounded-lg border border-[#243040] bg-[#0B1016] p-2.5 space-y-1.5">
                          <div className="text-xs font-semibold text-white">{course.name}</div>
                          {course.assignments.map((assignment) => (
                            <div key={assignment.id} className="flex items-center justify-between gap-2 pt-1">
                              <span className="text-[11px] text-slate-300 truncate">{assignment.title}</span>
                              <button
                                type="button"
                                disabled={isGenerating}
                                onClick={() => {
                                  setOpen(false);
                                  onSelectAssignment(course, assignment, false);
                                }}
                                className="px-2.5 py-1 rounded bg-amber-500 text-[#0B1016] text-[11px] font-semibold hover:bg-amber-400 shrink-0 disabled:opacity-50"
                              >
                                Load
                              </button>
                            </div>
                          ))}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="text-[11px] text-emerald-300 truncate">
                {googleUser?.displayName || 'Connected'} · {googleUser?.email}
              </div>

              {isLoadingGoogleCourses ? (
                <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-400">
                  <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
                  <span>Syncing courses...</span>
                </div>
              ) : googleCourses.length === 0 ? (
                <p className="text-xs text-slate-400 py-2">
                  No active Google Classroom courses found for this account. Upload a PDF or notes instead.
                </p>
              ) : (
                <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
                  {googleCourses.map((course) => (
                    <div key={course.id} className="rounded-lg border border-[#243040] bg-[#0B1016] p-3 space-y-2">
                      <div className="text-xs font-semibold text-white">{course.name}</div>
                      {course.assignments.length === 0 ? (
                        <p className="text-[11px] text-slate-500">No assignments or materials posted.</p>
                      ) : (
                        course.assignments.map((assignment) => (
                          <div
                            key={assignment.id}
                            className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#1A2432]"
                          >
                            <span className="text-[11px] text-slate-300 truncate flex items-center gap-1.5">
                              <FileText className="w-3 h-3 text-emerald-400 shrink-0" />
                              <span className="truncate">{assignment.title}</span>
                            </span>
                            <button
                              type="button"
                              disabled={isGenerating}
                              onClick={() => {
                                setOpen(false);
                                onSelectAssignment(course, assignment, true);
                              }}
                              className="px-2.5 py-1 rounded bg-emerald-500 text-[#0B1016] text-[11px] font-semibold hover:bg-emerald-400 shrink-0 disabled:opacity-50"
                            >
                              Open
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
