import React, { useState, useEffect, useMemo } from 'react';
import type { Problem } from '../../types/judge';
import { useJudge } from '../../context/JudgeContext';
import {
  isLiveAccessActive,
  type Course,
  type CourseEnrollment,
  type CourseLevelCode,
  type CourseProblemProgress,
} from '../../types/course';
import { courseService } from '../../services/courseService';
import { ProtectedVideoPlayer } from '../common/ProtectedVideoPlayer';
import {
  ArrowLeft,
  BookOpen,
  Check,
  Clock,
  ExternalLink,
  Lock,
  RefreshCw,
  Video,
  X,
} from 'lucide-react';

export interface ProblemCourseContext {
  courseId: string;
  courseTitle: string;
  sessionTitle: string;
  enrollment: CourseEnrollment | null;
  progress: CourseProblemProgress | null;
  cutoffHour: number;
  onProgressUpdated: (next: CourseProblemProgress) => void;
}

interface StudentCoursesViewProps {
  selectedCourseId: string | null;
  onSelectCourseId: (courseId: string | null) => void;
  onSelectCourseProblem: (problem: Problem, courseContext: ProblemCourseContext) => void;
}

const LEVEL_TITLES: Record<CourseLevelCode, string> = {
  MG: 'Mức 1 · Khởi động (MG)',
  CB: 'Mức 2 · Nền tảng (CB)',
  HG: 'Mức 3 · Chinh phục HSG (HG)',
  OTHER: 'Khóa học chuyên đề',
};

function formatVnDate(iso?: string | null): string {
  if (!iso) return '—';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '—';
  return new Date(ms).toLocaleDateString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export const StudentCoursesView: React.FC<StudentCoursesViewProps> = ({
  selectedCourseId,
  onSelectCourseId,
  onSelectCourseProblem,
}) => {
  const {
    currentStudent,
    problems,
    setAuthModalTab,
    setIsAuthModalOpen,
    showToast,
    serverNowMs,
  } = useJudge();

  const [courses, setCourses] = useState<Course[]>([]);
  const [myEnrollments, setMyEnrollments] = useState<CourseEnrollment[]>([]);
  const [progressByCourse, setProgressByCourse] = useState<
    Record<string, CourseProblemProgress[]>
  >({});
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Modal đăng ký khóa học
  const [registerCourse, setRegisterCourse] = useState<Course | null>(null);
  const [parentZalo, setParentZalo] = useState('');
  const [transferNote, setTransferNote] = useState('');
  const [isSubmittingReg, setIsSubmittingReg] = useState(false);

  // Tab bên trong khóa học
  const [innerTab, setInnerTab] = useState<'curriculum' | 'recordings'>('curriculum');
  const [expandedModuleId, setExpandedModuleId] = useState<string | null>(null);

  const loadData = async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const [courseList, enrList] = await Promise.all([
        courseService.fetchCourses({ onlyPublished: true }),
        currentStudent ? courseService.fetchEnrollments().catch(() => []) : Promise.resolve([]),
      ]);
      setCourses(courseList);
      setMyEnrollments(enrList);
    } catch (err: unknown) {
      setLoadError((err as Error)?.message || 'Không tải được danh sách khóa học');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [currentStudent?.id]);

  const activeCourse = useMemo(
    () => (selectedCourseId ? courses.find((c) => c.id === selectedCourseId) || null : null),
    [selectedCourseId, courses]
  );

  const enrollmentByCourseId = useMemo(() => {
    const map = new Map<string, CourseEnrollment>();
    for (const e of myEnrollments) {
      if (!currentStudent || e.userId === currentStudent.id) {
        map.set(e.courseId, e);
      }
    }
    return map;
  }, [myEnrollments, currentStudent]);

  useEffect(() => {
    if (!activeCourse || !currentStudent) return;
    const enr = enrollmentByCourseId.get(activeCourse.id);
    if (!enr || enr.status !== 'approved') return;
    if (!expandedModuleId && activeCourse.modules[0]) {
      setExpandedModuleId(activeCourse.modules[0].id);
    }
    courseService
      .fetchCourseProgress(activeCourse.id, currentStudent.id)
      .then((list) => {
        setProgressByCourse((prev) => ({ ...prev, [activeCourse.id]: list }));
      })
      .catch(() => {});
  }, [activeCourse?.id, currentStudent?.id, enrollmentByCourseId]);

  const problemById = useMemo(() => {
    const map = new Map<string, Problem>();
    for (const p of problems) map.set(p.id, p);
    return map;
  }, [problems]);

  const handleConfirmRegister = async () => {
    if (!registerCourse || !currentStudent) return;
    if (!parentZalo.trim()) {
      showToast('Thiếu số Zalo', 'Vui lòng nhập số điện thoại Zalo phụ huynh hoặc học sinh để nhận báo cáo tuần.', 'warning');
      return;
    }
    setIsSubmittingReg(true);
    try {
      const saved = await courseService.requestCourseEnrollment({
        courseId: registerCourse.id,
        userId: currentStudent.id,
        studentEmail: currentStudent.email || currentStudent.username,
        studentName: currentStudent.fullName,
        parentZalo: parentZalo.trim(),
        transferNote: transferNote.trim(),
      });
      setMyEnrollments((prev) => {
        const rest = prev.filter((e) => e.courseId !== saved.courseId);
        return [saved, ...rest];
      });
      setRegisterCourse(null);
      setParentZalo('');
      setTransferNote('');
      showToast(
        'Đã gửi đăng ký khóa học',
        'Giáo viên sẽ xác nhận và mở khóa học + cấp quyền xem video bài giảng cho Gmail của bạn.',
        'success'
      );
    } catch (err: unknown) {
      showToast('Không thể đăng ký', (err as Error)?.message || 'Vui lòng thử lại', 'error');
    } finally {
      setIsSubmittingReg(false);
    }
  };

  // ============================================================================
  // GIAO DIỆN BÊN TRONG 1 KHÓA HỌC ĐÃ DUYỆT
  // ============================================================================
  if (activeCourse) {
    const enrollment = enrollmentByCourseId.get(activeCourse.id) || null;
    if (!currentStudent || enrollment?.status !== 'approved') {
      return (
        <div
          className="fj-w py-10 text-[#1F1D1A]"
          style={{ fontFamily: "'Be Vietnam Pro', sans-serif" }}
        >
          <div className="max-w-lg mx-auto border border-[#D9D2C3] bg-[#FFFDF8] p-8 text-center space-y-4" style={{ borderRadius: 4 }}>
            <Lock className="w-8 h-8 text-[#B4281F] mx-auto" />
            <h2 className="text-[18px] font-bold">{activeCourse.title}</h2>
            <p className="text-[13.5px] text-[#6B655C]">
              Bạn cần đăng ký và được giáo viên duyệt vào khóa học này để xem video bài giảng và làm bài.
            </p>
            <button
              type="button"
              onClick={() => onSelectCourseId(null)}
              className="px-4 py-2 bg-[#1F1D1A] text-[#FFFDF8] text-[13px] font-semibold cursor-pointer"
              style={{ borderRadius: 4 }}
            >
              Quay lại danh sách khóa học
            </button>
          </div>
        </div>
      );
    }

    const courseProgress = progressByCourse[activeCourse.id] || [];
    const progressMap = new Map<string, CourseProblemProgress>();
    for (const pr of courseProgress) progressMap.set(pr.problemId, pr);

    const allProblemIds = Array.from(
      new Set(
        activeCourse.modules.flatMap((m) =>
          m.sessions.flatMap((s) => s.problemIds)
        )
      )
    );
    const solvedCount = allProblemIds.filter((pid) => Boolean(progressMap.get(pid)?.solvedAt)).length;
    const progressPct =
      allProblemIds.length > 0 ? Math.round((solvedCount / allProblemIds.length) * 100) : 0;

    const liveActive = isLiveAccessActive(enrollment.liveExpiresAt, serverNowMs);
    const platformLabel =
      activeCourse.liveConfig.platform === 'facebook' ? 'Facebook Live' : 'Google Meet';

    return (
      <div
        className="fj-w py-8 space-y-6 text-[#1F1D1A]"
        style={{ fontFamily: "'Be Vietnam Pro', sans-serif" }}
      >
        {/* Header khóa học */}
        <div className="border border-[#D9D2C3] bg-[#FFFDF8] p-5 space-y-4" style={{ borderRadius: 4 }}>
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
            <div className="space-y-1.5 min-w-0">
              <button
                type="button"
                onClick={() => onSelectCourseId(null)}
                className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#6B655C] hover:text-[#1F1D1A] bg-transparent border-none p-0 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                Danh sách khóa học
              </button>
              <div className="flex items-center gap-2.5 flex-wrap pt-1">
                <span className="font-mono text-[12px] font-bold px-2 py-0.5 border border-[#D9D2C3] bg-[#F4F0E8]">
                  {activeCourse.levelCode}
                </span>
                <h1 className="text-[22px] font-extrabold text-[#1F1D1A]">{activeCourse.title}</h1>
              </div>
              {activeCourse.subtitle && (
                <p className="text-[13.5px] text-[#6B655C]">{activeCourse.subtitle}</p>
              )}
            </div>

            <div className="w-full md:w-64 shrink-0 space-y-1.5">
              <div className="flex items-center justify-between text-[13px]">
                <span className="font-semibold text-[#1F1D1A]">Tiến độ bài tập</span>
                <span className="font-mono font-bold text-[#2F6B3F]">
                  {solvedCount}/{allProblemIds.length} AC ({progressPct}%)
                </span>
              </div>
              <div className="w-full h-2 bg-[#E7E1D4] overflow-hidden">
                <div
                  className="h-full bg-[#2F6B3F] transition-all"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          </div>

          {/* Thông tin buổi Live & Hạn quyền Live 6 tuần */}
          <div className="pt-3 border-t border-[#D9D2C3] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[13px]">
            <div className="space-y-0.5">
              <div className="font-bold text-[#1F1D1A]">
                Chữa bài trực tiếp ({platformLabel}):{' '}
                <span className="font-normal text-[#6B655C]">
                  {activeCourse.liveConfig.scheduleText || 'Theo lịch giáo viên thông báo'}
                </span>
              </div>
              <div className="text-[12.5px] text-[#6B655C]">
                {liveActive ? (
                  <span className="text-[#2F6B3F] font-semibold">
                    Quyền tham gia Live còn hạn đến {formatVnDate(enrollment.liveExpiresAt)} · Chốt danh sách bài trước {activeCourse.liveConfig.cutoffHour}:00
                  </span>
                ) : (
                  <span>
                    Đã hết thời hạn tham gia chữa bài trực tiếp ({formatVnDate(enrollment.liveExpiresAt)}). Bạn vẫn giữ quyền xem toàn bộ bài giảng và nộp code chấm tự động.
                  </span>
                )}
              </div>
            </div>

            {liveActive && activeCourse.liveConfig.meetingUrl && (
              <a
                href={activeCourse.liveConfig.meetingUrl}
                target="_blank"
                rel="noreferrer"
                className="px-4 py-2 bg-[#B4281F] hover:bg-[#961F17] text-[#FFFDF8] text-[13px] font-bold inline-flex items-center gap-1.5 shrink-0 no-underline"
                style={{ borderRadius: 4 }}
              >
                Vào phòng chữa bài trực tiếp
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        </div>

        {/* Tab chuyển Lộ trình học / Bản ghi Live */}
        <div className="flex items-center gap-2 border-b border-[#D9D2C3]">
          <button
            type="button"
            onClick={() => setInnerTab('curriculum')}
            className={`px-4 py-2.5 text-[14px] font-bold border-b-2 cursor-pointer ${
              innerTab === 'curriculum'
                ? 'border-[#B4281F] text-[#B4281F] bg-[#FFFDF8]'
                : 'border-transparent text-[#6B655C] hover:text-[#1F1D1A]'
            }`}
          >
            Lộ trình học ({activeCourse.modules.length} chặng)
          </button>
          <button
            type="button"
            onClick={() => setInnerTab('recordings')}
            className={`px-4 py-2.5 text-[14px] font-bold border-b-2 cursor-pointer ${
              innerTab === 'recordings'
                ? 'border-[#B4281F] text-[#B4281F] bg-[#FFFDF8]'
                : 'border-transparent text-[#6B655C] hover:text-[#1F1D1A]'
            }`}
          >
            Bản ghi buổi chữa bài ({activeCourse.liveConfig.recordings.length})
          </button>
        </div>

        {/* NỘI DUNG LỘ TRÌNH HỌC */}
        {innerTab === 'curriculum' && (
          <div className="space-y-4">
            {activeCourse.modules.map((mod) => {
              const isOpen = expandedModuleId === mod.id;
              const modPids = mod.sessions.flatMap((s) => s.problemIds);
              const modSolved = modPids.filter((pid) => Boolean(progressMap.get(pid)?.solvedAt)).length;
              return (
                <div
                  key={mod.id}
                  className="border border-[#D9D2C3] bg-[#FFFDF8]"
                  style={{ borderRadius: 4 }}
                >
                  <button
                    type="button"
                    onClick={() => setExpandedModuleId(isOpen ? null : mod.id)}
                    className="w-full px-5 py-4 text-left flex items-center justify-between gap-4 cursor-pointer bg-transparent border-none"
                  >
                    <div>
                      <div className="text-[16px] font-bold text-[#1F1D1A]">{mod.title}</div>
                      {mod.summary && (
                        <div className="text-[13px] text-[#6B655C] mt-0.5">{mod.summary}</div>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono text-[13px] font-bold text-[#1F1D1A]">
                        {modSolved}/{modPids.length} AC
                      </div>
                      <div className="text-[12px] text-[#B4281F] font-semibold">
                        {isOpen ? 'Thu gọn' : 'Mở chặng'}
                      </div>
                    </div>
                  </button>

                  {isOpen && (
                    <div className="border-t border-[#D9D2C3] p-5 space-y-6 bg-[#F4F0E8]">
                      {mod.sessions.map((sess) => {
                        const sessWatched =
                          sess.problemIds.length > 0 &&
                          sess.problemIds.some((pid) => Boolean(progressMap.get(pid)?.watchedVideoAt));

                        return (
                          <div
                            key={sess.id}
                            className="border border-[#D9D2C3] bg-[#FFFDF8] p-4 space-y-4"
                            style={{ borderRadius: 4 }}
                          >
                            <div>
                              <h3 className="text-[15.5px] font-bold text-[#1F1D1A]">{sess.title}</h3>
                            </div>

                            {sess.videoUrl && (
                              <ProtectedVideoPlayer
                                videoUrl={sess.videoUrl}
                                title={sess.videoTitle || sess.title}
                                watched={sessWatched}
                                onStartWatch={() => {
                                  if (sess.problemIds.length > 0) {
                                    void courseService.markCourseVideoWatched(
                                      activeCourse.id,
                                      sess.problemIds
                                    );
                                    const nowIso = new Date().toISOString();
                                    setProgressByCourse((prev) => {
                                      const existing = [...(prev[activeCourse.id] || [])];
                                      for (const pid of sess.problemIds) {
                                        const idx = existing.findIndex((p) => p.problemId === pid);
                                        if (idx >= 0) {
                                          existing[idx] = {
                                            ...existing[idx],
                                            watchedVideoAt: existing[idx].watchedVideoAt || nowIso,
                                          };
                                        } else {
                                          existing.push({
                                            id: `${activeCourse.id}__${currentStudent.id}__${pid}`,
                                            courseId: activeCourse.id,
                                            userId: currentStudent.id,
                                            problemId: pid,
                                            wrongAttempts: 0,
                                            watchedVideoAt: nowIso,
                                            bestPoints: 0,
                                          });
                                        }
                                      }
                                      return { ...prev, [activeCourse.id]: existing };
                                    });
                                  }
                                }}
                              />
                            )}

                            {/* Danh sách bài tập của buổi */}
                            <div className="space-y-2">
                              <div className="text-[12.5px] font-bold uppercase tracking-wide text-[#6B655C]">
                                Bài tập thực hành ({sess.problemIds.length})
                              </div>
                              {sess.problemIds.length === 0 ? (
                                <div className="text-[13px] text-[#6B655C]">
                                  Buổi này chưa gắn bài tập thực hành.
                                </div>
                              ) : (
                                <div className="border border-[#D9D2C3] divide-y divide-[#E7E1D4]">
                                  {sess.problemIds.map((pid) => {
                                    const prob = problemById.get(pid);
                                    const prog = progressMap.get(pid) || null;
                                    const isAc = Boolean(prog?.solvedAt);
                                    const wrongCount = prog?.wrongAttempts || 0;

                                    if (!prob) return null;

                                    return (
                                      <div
                                        key={pid}
                                        className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#FFFDF8]"
                                      >
                                        <div className="min-w-0">
                                          <div className="flex items-center gap-2.5 flex-wrap">
                                            <span className="font-mono font-bold text-[13.5px] text-[#1F1D1A]">
                                              {prob.code}
                                            </span>
                                            <span className="text-[14px] font-semibold text-[#1F1D1A]">
                                              {prob.title}
                                            </span>
                                          </div>
                                          <div className="text-[12px] text-[#6B655C] mt-0.5">
                                            {isAc ? (
                                              <span className="text-[#2F6B3F] font-semibold inline-flex items-center gap-1">
                                                <Check className="w-3.5 h-3.5" />
                                                Đã hoàn thành (AC)
                                              </span>
                                            ) : wrongCount > 0 ? (
                                              <span className="text-[#8C620B] font-semibold">
                                                Đang làm · {wrongCount} lần chưa AC
                                              </span>
                                            ) : (
                                              <span>Chưa nộp bài</span>
                                            )}
                                            {prog?.liveRequestedAt && !isAc && (
                                              <span className="ml-2 text-[#B4281F] font-semibold">
                                                · Đã đăng ký chữa Live
                                              </span>
                                            )}
                                          </div>
                                        </div>

                                        <button
                                          type="button"
                                          onClick={() =>
                                            onSelectCourseProblem(prob, {
                                              courseId: activeCourse.id,
                                              courseTitle: activeCourse.title,
                                              sessionTitle: sess.title,
                                              enrollment,
                                              progress: prog,
                                              cutoffHour: activeCourse.liveConfig.cutoffHour ?? 16,
                                              onProgressUpdated: (nextProg) => {
                                                setProgressByCourse((prev) => {
                                                  const list = [...(prev[activeCourse.id] || [])];
                                                  const idx = list.findIndex(
                                                    (item) => item.problemId === nextProg.problemId
                                                  );
                                                  if (idx >= 0) list[idx] = nextProg;
                                                  else list.push(nextProg);
                                                  return { ...prev, [activeCourse.id]: list };
                                                });
                                              },
                                            })
                                          }
                                          className="px-4 py-1.5 bg-[#1F1D1A] hover:bg-[#B4281F] text-[#FFFDF8] text-[13px] font-semibold cursor-pointer shrink-0"
                                          style={{ borderRadius: 4 }}
                                        >
                                          Làm bài
                                        </button>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* BẢN GHI CÁC BUỔI CHỮA BÀI LIVE */}
        {innerTab === 'recordings' && (
          <div className="space-y-4">
            {activeCourse.liveConfig.recordings.length === 0 ? (
              <div className="border border-[#D9D2C3] bg-[#FFFDF8] p-10 text-center text-[13.5px] text-[#6B655C]">
                Chưa có bản ghi buổi chữa bài nào được đăng tải.
              </div>
            ) : (
              activeCourse.liveConfig.recordings.map((rec) => (
                <ProtectedVideoPlayer
                  key={rec.id}
                  videoUrl={rec.videoUrl}
                  title={rec.title}
                  subtitle={rec.dateLabel ? `Ngày: ${rec.dateLabel}` : undefined}
                />
              ))
            )}
          </div>
        )}
      </div>
    );
  }

  // ============================================================================
  // GIAO DIỆN DANH SÁCH KHÓA HỌC CHO HỌC SINH
  // ============================================================================
  return (
    <div
      className="fj-w py-8 space-y-6 text-[#1F1D1A]"
      style={{ fontFamily: "'Be Vietnam Pro', sans-serif" }}
    >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#D9D2C3] pb-4">
        <div>
          <h1 className="text-[26px] font-extrabold tracking-tight text-[#1F1D1A]">
            Khóa học tự học C++
          </h1>
          <p className="text-[14px] text-[#6B655C] mt-1">
            Lộ trình học đảo ngược: video bài giảng từng chặng, hệ thống gợi ý 3 bậc và chữa bài trực tiếp hàng tuần.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadData()}
          className="px-3.5 py-2 border border-[#D9D2C3] bg-[#FFFDF8] hover:bg-[#F4F0E8] text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer self-start"
          style={{ borderRadius: 4 }}
        >
          <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          Làm mới
        </button>
      </div>

      {loadError && (
        <div className="border border-[#B4281F] bg-[#FFFDF8] p-4 text-[13.5px] text-[#B4281F]">
          {loadError}
        </div>
      )}

      {isLoading ? (
        <div className="border border-[#D9D2C3] bg-[#FFFDF8] p-10 text-center text-[14px] text-[#6B655C]">
          Đang tải danh sách khóa học...
        </div>
      ) : courses.length === 0 ? (
        <div className="border border-[#D9D2C3] bg-[#FFFDF8] p-12 text-center space-y-2">
          <BookOpen className="w-9 h-9 text-[#6B655C] mx-auto" />
          <div className="text-[16px] font-bold text-[#1F1D1A]">Hiện chưa có khóa học nào được mở</div>
          <p className="text-[13.5px] text-[#6B655C]">
            Khi giáo viên công bố khóa học mới, bạn có thể xem lộ trình và đăng ký ngay tại đây.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {courses.map((c) => {
            const enrollment = enrollmentByCourseId.get(c.id);
            const totalSessions = c.modules.reduce((acc, m) => acc + m.sessions.length, 0);
            const totalProbs = c.modules.reduce(
              (acc, m) => acc + m.sessions.reduce((sa, s) => sa + s.problemIds.length, 0),
              0
            );

            return (
              <div
                key={c.id}
                className="border border-[#D9D2C3] bg-[#FFFDF8] p-6 flex flex-col justify-between gap-5"
                style={{ borderRadius: 4 }}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[12px] font-bold px-2 py-0.5 border border-[#D9D2C3] bg-[#F4F0E8] text-[#1F1D1A]">
                      {LEVEL_TITLES[c.levelCode]}
                    </span>
                    {enrollment?.status === 'approved' && (
                      <span className="text-[12px] font-bold text-[#2F6B3F]">Đã tham gia</span>
                    )}
                    {enrollment?.status === 'pending' && (
                      <span className="text-[12px] font-bold text-[#8C620B]">Đang chờ duyệt</span>
                    )}
                  </div>

                  <div>
                    <h2 className="text-[19px] font-extrabold text-[#1F1D1A]">{c.title}</h2>
                    {c.subtitle && (
                      <div className="text-[13.5px] font-semibold text-[#6B655C] mt-1">
                        {c.subtitle}
                      </div>
                    )}
                  </div>

                  {c.description && (
                    <p className="text-[13.5px] text-[#1F1D1A] leading-relaxed">{c.description}</p>
                  )}

                  {c.placementNote && (
                    <div className="p-3 border-l-2 border-[#B4281F] bg-[#F4F0E8] text-[12.5px] text-[#1F1D1A]">
                      <span className="font-bold">Xếp lớp phù hợp: </span>
                      {c.placementNote}
                    </div>
                  )}

                  <div className="text-[13px] text-[#6B655C] flex flex-wrap gap-x-4 gap-y-1 pt-1">
                    <span>{c.modules.length} chặng</span>
                    <span>{totalSessions} buổi học</span>
                    <span>{totalProbs} bài tự chấm</span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      {c.liveWeeksDefault} tuần chữa bài Live
                    </span>
                  </div>
                </div>

                <div className="pt-4 border-t border-[#D9D2C3] flex items-center justify-between gap-3 flex-wrap">
                  <div>
                    <span className="text-[20px] font-extrabold font-mono text-[#B4281F]">
                      {c.priceLabel}
                    </span>
                    {c.originalPriceLabel && (
                      <span className="ml-2 text-[13px] font-mono text-[#6B655C] line-through">
                        {c.originalPriceLabel}
                      </span>
                    )}
                  </div>

                  {enrollment?.status === 'approved' ? (
                    <button
                      type="button"
                      onClick={() => onSelectCourseId(c.id)}
                      className="px-4 py-2 bg-[#2F6B3F] hover:bg-[#245330] text-[#FFFDF8] text-[13.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      style={{ borderRadius: 4 }}
                    >
                      <Video className="w-4 h-4" />
                      Vào học ngay
                    </button>
                  ) : enrollment?.status === 'pending' ? (
                    <span className="px-4 py-2 border border-[#D69A1F] text-[#8C620B] text-[13px] font-semibold">
                      Đang chờ giáo viên duyệt
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        if (!currentStudent) {
                          setAuthModalTab('student');
                          setIsAuthModalOpen(true);
                          return;
                        }
                        setRegisterCourse(c);
                      }}
                      className="px-4 py-2 bg-[#B4281F] hover:bg-[#961F17] text-[#FFFDF8] text-[13.5px] font-bold cursor-pointer"
                      style={{ borderRadius: 4 }}
                    >
                      Đăng ký khóa học
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* MODAL ĐĂNG KÝ KHÓA HỌC */}
      {registerCourse && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget && !isSubmittingReg) setRegisterCourse(null);
          }}
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
        >
          <div
            className="bg-[#FFFDF8] border border-[#D9D2C3] max-w-md w-full p-6 space-y-4"
            style={{ borderRadius: 4 }}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-[18px] font-extrabold text-[#1F1D1A]">
                  Đăng ký khóa học
                </h3>
                <p className="text-[13px] text-[#6B655C] mt-0.5">{registerCourse.title}</p>
              </div>
              <button
                type="button"
                onClick={() => setRegisterCourse(null)}
                className="p-1 text-[#6B655C] hover:text-[#1F1D1A] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 border border-[#D9D2C3] bg-[#F4F0E8] space-y-2 text-[13px]">
              <div>
                Học phí:{' '}
                <b className="font-mono text-[#B4281F] text-[15px]">
                  {registerCourse.priceLabel}
                </b>
                <span className="text-[#6B655C] ml-1.5">
                  (Bao gồm {registerCourse.liveWeeksDefault} tuần chữa bài Live)
                </span>
              </div>
              {registerCourse.paymentNote && (
                <div className="text-[#1F1D1A]">{registerCourse.paymentNote}</div>
              )}
              {registerCourse.paymentQrUrl && (
                <img
                  src={registerCourse.paymentQrUrl}
                  alt="Mã QR chuyển khoản học phí"
                  className="w-48 h-auto mx-auto border border-[#D9D2C3] bg-white p-1"
                />
              )}
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-[12.5px] font-bold mb-1">
                  Số Zalo phụ huynh / học sinh (nhận báo cáo tuần)
                </label>
                <input
                  type="text"
                  value={parentZalo}
                  onChange={(e) => setParentZalo(e.target.value)}
                  placeholder="VD: 0912345678"
                  className="w-full px-3 py-2 border border-[#D9D2C3] bg-[#FFFDF8] text-[13.5px]"
                />
              </div>
              <div>
                <label className="block text-[12.5px] font-bold mb-1">
                  Nội dung chuyển khoản / Ghi chú (tùy chọn)
                </label>
                <input
                  type="text"
                  value={transferNote}
                  onChange={(e) => setTransferNote(e.target.value)}
                  placeholder="VD: Đã CK 299k - Nguyễn Văn An"
                  className="w-full px-3 py-2 border border-[#D9D2C3] bg-[#FFFDF8] text-[13.5px]"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={isSubmittingReg}
                onClick={() => setRegisterCourse(null)}
                className="px-4 py-2 border border-[#D9D2C3] bg-[#FFFDF8] text-[13px] font-semibold cursor-pointer"
              >
                Đóng
              </button>
              <button
                type="button"
                disabled={isSubmittingReg}
                onClick={() => void handleConfirmRegister()}
                className="px-4 py-2 bg-[#B4281F] hover:bg-[#961F17] text-[#FFFDF8] text-[13px] font-bold cursor-pointer"
              >
                {isSubmittingReg ? 'Đang gửi...' : 'Gửi đăng ký'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
