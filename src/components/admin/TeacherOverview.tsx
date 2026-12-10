import React, { useState, useEffect, useMemo } from 'react';
import { useJudge } from '../../context/JudgeContext';
import { useUnifiedFeatures } from '../../context/UnifiedFeatureContext';
import { isProblemInClass, type Submission } from '../../types/judge';
import { apiService } from '../../services/apiService';
import { computeExamState, sortExamCountdowns } from '../common/ExamCountdownCard';
import { ThemisGradingTable } from '../user/ThemisGradingTable';
import {
  checkJudgeServerHealthCached,
  computeClassStudentProgress,
  formatShortSubmissionTime,
  getCachedJudgeHealth,
  getEffectiveTestCount,
  isSubmissionTodayVN,
  type JudgeHealthSnapshot,
} from '../../utils/teacherMetrics';
import type { AdminTabType } from './AdminLayout';
import { X, Copy, Check } from 'lucide-react';

interface TeacherOverviewProps {
  onOpenProblemEditor: (problemId: string | 'NEW', focusSection?: 'info' | 'de' | 'test' | 'giao') => void;
  onOpenClass: (
    classId: string,
    options?: { tab?: 'students' | 'assignments' | 'grades' | 'submissions' | 'settings'; filterZeroAc?: boolean }
  ) => void;
  onNavigateTab: (
    tab: AdminTabType,
    options?: { studentHomeSubTab?: 'banners' | 'countdowns'; problemBankFilter?: 'all' | 'missing_tests' | 'unassigned' }
  ) => void;
  onOpenServerConfig: () => void;
  onOpenSelfStudyPackage?: (pkgId: string) => void;
  onOpenAdminStudentHome?: () => void;
}

export const TeacherOverview: React.FC<TeacherOverviewProps> = ({
  onOpenProblemEditor,
  onOpenClass,
  onNavigateTab,
  onOpenServerConfig,
  onOpenSelfStudyPackage,
  onOpenAdminStudentHome,
}) => {
  const { selfStudyPackages, examSets } = useUnifiedFeatures();
  const {
    classes,
    isSuperAdmin,
    problems,
    topics,
    submissions,
    examCountdowns,
    problemTestCounts,
    refreshProblemTestCounts,
    getStudentsInClass,
    getPendingStudentsInClass,
    createClass,
    showToast,
  } = useJudge();

  const [vpsHealth, setVpsHealth] = useState<JudgeHealthSnapshot | null>(() => getCachedJudgeHealth());
  const [isCheckingVps, setIsCheckingVps] = useState(false);

  // Modal tạo lớp nhanh
  const [isCreateClassOpen, setIsCreateClassOpen] = useState(false);
  const [newClassName, setNewClassName] = useState('');
  const [newClassDesc, setNewClassDesc] = useState('');
  const [isCreatingClass, setIsCreatingClass] = useState(false);

  // Modal xem nhanh chi tiết 1 bài nộp
  const [selectedSub, setSelectedSub] = useState<Submission | null>(null);
  const [isLoadingSubDetail, setIsLoadingSubDetail] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    refreshProblemTestCounts(false).catch(() => { });
    let active = true;
    const cached = getCachedJudgeHealth();
    if (!cached) {
      setIsCheckingVps(true);
    }
    checkJudgeServerHealthCached(false)
      .then((snap) => {
        if (active) setVpsHealth(snap);
      })
      .finally(() => {
        if (active) setIsCheckingVps(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleRecheckVps = async () => {
    setIsCheckingVps(true);
    try {
      const snap = await checkJudgeServerHealthCached(true);
      setVpsHealth(snap);
    } finally {
      setIsCheckingVps(false);
    }
  };

  const studentAccountsCount = useMemo(() => {
    const distinctKeys = new Set<string>();
    classes.forEach((cls) => {
      getStudentsInClass(cls.id).forEach((s) => {
        if (s.role === 'admin' || s.role === 'teacher') return;
        const key = (s.email || s.username || s.id || '').trim().toLowerCase();
        if (key) distinctKeys.add(key);
      });
    });
    return distinctKeys.size;
  }, [classes, getStudentsInClass]);

  const todaySubmissionsCount = useMemo(() => {
    return submissions.filter((s) => isSubmissionTodayVN(s.submittedAt)).length;
  }, [submissions]);

  const recentSubmissions = useMemo(() => {
    return [...submissions]
      .sort((a, b) => new Date(b.submittedAt || 0).getTime() - new Date(a.submittedAt || 0).getTime())
      .slice(0, 6);
  }, [submissions]);

  const classSummaries = useMemo(() => {
    return classes.map((cls) => {
      const clsStudents = getStudentsInClass(cls.id);
      const clsPending = getPendingStudentsInClass(cls.id);
      const clsProblems = problems.filter((p) => isProblemInClass(p, cls.id, topics, classes));
      const progress = computeClassStudentProgress(cls.id, clsStudents, clsProblems, submissions);
      const zeroAcCount = progress.filter((r) => r.acCount === 0).length;
      return {
        cls,
        studentCount: clsStudents.length,
        pendingCount: clsPending.length,
        problemCount: clsProblems.length,
        zeroAcCount,
      };
    });
  }, [classes, problems, topics, submissions, getStudentsInClass, getPendingStudentsInClass]);

  const missingTestProblems = useMemo(() => {
    return problems.filter((p) => getEffectiveTestCount(p, problemTestCounts) === 0);
  }, [problems, problemTestCounts]);

  const upcomingExams = useMemo(() => {
    const now = Date.now();
    return sortExamCountdowns(examCountdowns, now)
      .map((exam) => ({ exam, state: computeExamState(exam, now) }))
      .filter(({ state }) => state.isVisibleToStudent && state.phase !== 'ended')
      .slice(0, 3);
  }, [examCountdowns]);

  const attentionPendingClasses = useMemo(
    () => classSummaries.filter((c) => c.pendingCount > 0),
    [classSummaries]
  );
  const attentionZeroAcClass = useMemo(
    () => classSummaries.find((c) => c.zeroAcCount > 0 && c.problemCount > 0) || null,
    [classSummaries]
  );

  // Tổng số mục cần giáo viên xử lý ngay
  const totalUrgentTasks = useMemo(() => {
    const pkgTasks = selfStudyPackages.reduce(
      (sum, pkg) =>
        sum +
        pkg.pendingTransfers.length +
        pkg.questions.filter((q) => q.status === 'pending').length +
        pkg.pauseRequests.filter((r) => r.status === 'pending').length,
      0
    );
    const joinTasks = attentionPendingClasses.reduce((sum, c) => sum + c.pendingCount, 0);
    const examSetTasks = examSets.reduce((sum, es) => sum + (es.pendingRequests?.length || 0), 0);
    return pkgTasks + joinTasks + examSetTasks + (missingTestProblems.length > 0 ? 1 : 0);
  }, [selfStudyPackages, examSets, attentionPendingClasses, missingTestProblems.length]);

  const handleOpenSubDetail = async (sub: Submission) => {
    setSelectedSub(sub);
    if (!sub.testResults || sub.testResults.length === 0 || !sub.sourceCode) {
      setIsLoadingSubDetail(true);
      try {
        const full = await apiService.fetchSubmissionById(sub.id);
        if (full) {
          setSelectedSub((curr) =>
            curr?.id === sub.id
              ? {
                ...curr,
                ...full,
                testResults: full.testResults?.length ? full.testResults : curr.testResults,
                sourceCode: full.sourceCode || curr.sourceCode,
              }
              : curr
          );
        }
      } finally {
        setIsLoadingSubDetail(false);
      }
    }
  };

  const handleCreateClassSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newClassName.trim()) {
      showToast('Thiếu tên lớp', 'Vui lòng nhập tên lớp học.', 'warning');
      return;
    }
    setIsCreatingClass(true);
    try {
      const created = await createClass(newClassName.trim(), newClassDesc.trim());
      setIsCreateClassOpen(false);
      setNewClassName('');
      setNewClassDesc('');
      onOpenClass(created.id, { tab: 'students' });
    } catch (err: unknown) {
      showToast('Không thể tạo lớp', (err as Error)?.message || 'Lỗi tạo lớp học', 'error');
    } finally {
      setIsCreatingClass(false);
    }
  };

  const renderVerdictCell = (sub: Submission) => {
    if (sub.overallVerdict === 'AC') {
      return (
        <span className="inline-flex items-center whitespace-nowrap">
          <i className="inline-block w-[10px] h-[10px] rounded-[2px] mr-2 bg-[#1B8A4B] shrink-0" />
          <b className="text-[#1B8A4B] text-[14px]">Full AC</b>
        </span>
      );
    }
    if ((sub.passedCount || 0) > 0 || (sub.totalPointsEarned || 0) > 0) {
      return (
        <span className="inline-flex items-center whitespace-nowrap">
          <i className="inline-block w-[10px] h-[10px] rounded-[2px] mr-2 bg-[#E07B00] shrink-0" />
          <b className="text-[#B35F00] text-[14px]">Một phần</b>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center whitespace-nowrap">
        <i className="inline-block w-[10px] h-[10px] rounded-[2px] mr-2 bg-[#D32F2F] shrink-0" />
        <b className="text-[#D32F2F] text-[14px]">{sub.overallVerdict || 'Chưa đạt'}</b>
      </span>
    );
  };

  return (
    <div
      className="banner-editorial-page w-full text-[#18181B] animate-in fade-in duration-150"
      style={{ fontFamily: "'Be Vietnam Pro', sans-serif" }}
    >
      {/* Header */}
      <div className="flex flex-wrap justify-between items-end gap-6 mb-6">
        <div>
          <h1 className="text-[36px] font-bold tracking-tight text-[#18181B] leading-tight">
            Tổng quan
          </h1>
          <p className="text-[15px] text-[#52525B] mt-2 max-w-[600px]">
            Việc cần xem hôm nay, các lớp dạy trực tiếp và khóa học của bạn.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onOpenProblemEditor('NEW')}
            className="px-[18px] py-[9.5px] rounded-[8px] border-[1.5px] border-[#18181B] text-[#18181B] hover:bg-[#F4F4F5] text-[15px] font-semibold transition-colors cursor-pointer"
          >
            + Thêm bài
          </button>
          <button
            type="button"
            onClick={() => setIsCreateClassOpen(true)}
            className="px-5 py-[11px] rounded-[8px] bg-[#D32F2F] hover:bg-[#B71C1C] text-white text-[15px] font-semibold transition-colors cursor-pointer"
          >
            + Tạo lớp
          </button>
        </div>
      </div>

      {/* Dải chỉ số chính phẳng giữa đường kẻ 2px và 1px */}
      <div className="flex flex-wrap gap-10 sm:gap-14 py-5 border-t-2 border-t-[#18181B] border-b border-b-[#D4D4D8] mb-9">
        <button
          type="button"
          onClick={() => onNavigateTab('admin_classes')}
          className="text-left group cursor-pointer"
        >
          <div className="font-mono text-[34px] font-bold leading-none text-[#18181B] group-hover:text-[#D32F2F] transition-colors tabular-nums">
            {classes.length + selfStudyPackages.length}
          </div>
          <div className="text-[14px] text-[#52525B] mt-1.5">
            {classes.length} lớp · {selfStudyPackages.length} khóa học
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('admin_users')}
          className="text-left group cursor-pointer"
          title="Xem toàn bộ tài khoản học sinh trên hệ thống"
        >
          <div className="font-mono text-[34px] font-bold leading-none text-[#18181B] group-hover:text-[#D32F2F] transition-colors tabular-nums">
            {studentAccountsCount}
          </div>
          <div className="text-[14px] text-[#52525B] mt-1.5">tài khoản học sinh</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('submissions')}
          className="text-left group cursor-pointer"
          title="Xem toàn bộ lịch sử nộp bài"
        >
          <div className="font-mono text-[34px] font-bold leading-none text-[#18181B] group-hover:text-[#D32F2F] transition-colors tabular-nums">
            {todaySubmissionsCount}
          </div>
          <div className="text-[14px] text-[#52525B] mt-1.5">lượt nộp hôm nay</div>
        </button>

        <button
          type="button"
          onClick={() => {
            if (selfStudyPackages.length > 0 && selfStudyPackages[0].pendingTransfers.length > 0) {
              onOpenSelfStudyPackage?.(selfStudyPackages[0].id);
            } else {
              onNavigateTab('admin_classes');
            }
          }}
          className="text-left group cursor-pointer"
        >
          <div
            className={`font-mono text-[34px] font-bold leading-none tabular-nums ${totalUrgentTasks > 0 ? 'text-[#D32F2F]' : 'text-[#1B8A4B]'
              }`}
          >
            {totalUrgentTasks}
          </div>
          <div className="text-[14px] text-[#52525B] mt-1.5">việc cần xử lý</div>
        </button>
      </div>

      {/* Bố cục 2 cột phẳng: Trái (Cần chú ý + Nộp bài gần đây) | Phải (Lớp & Khóa học + Kỳ thi sắp tới) */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-12 lg:gap-14 items-start">
        {/* CỘT TRÁI */}
        <div className="min-w-0">
          {/* 1. Cần chú ý */}
          <h2 className="text-[20px] font-bold text-[#18181B] mb-3">Cần chú ý</h2>

          <div className="border-b border-[#D4D4D8]">
            {/* Cảnh báo từ Khóa học */}
            {selfStudyPackages.map((pkg) => {
              const pendingCk = pkg.pendingTransfers.length;
              const pendingQ = pkg.questions.filter((q) => q.status === 'pending').length;
              const pendingPause = pkg.pauseRequests.filter((r) => r.status === 'pending').length;
              if (pendingCk === 0 && pendingQ === 0 && pendingPause === 0) return null;
              const parts: string[] = [];
              if (pendingCk > 0) parts.push(`${pendingCk} chờ xác nhận CK`);
              if (pendingQ > 0) parts.push(`${pendingQ} câu hỏi chưa trả lời`);
              if (pendingPause > 0) parts.push(`${pendingPause} đơn xin bảo lưu`);
              return (
                <div
                  key={`pkg-${pkg.id}`}
                  className="border-t border-[#D4D4D8] py-3.5 grid grid-cols-[22px_1fr_auto] gap-2.5 items-center text-[15px]"
                >
                  <i className="inline-block w-[10px] h-[10px] rounded-[2px] bg-[#D32F2F]" />
                  <span>
                    <b>{pkg.shortName}:</b> {parts.join(' · ')}
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenSelfStudyPackage?.(pkg.id)}
                    className="text-[#D32F2F] hover:text-[#B71C1C] font-semibold text-[14.5px] whitespace-nowrap cursor-pointer"
                  >
                    Mở khóa học →
                  </button>
                </div>
              );
            })}

            {/* Yêu cầu chờ duyệt vào Bộ đề */}
            {examSets.map((es) => {
              const reqCount = (es.pendingRequests || []).length;
              if (reqCount === 0) return null;
              return (
                <div
                  key={`es-${es.id}`}
                  className="border-t border-[#D4D4D8] py-3.5 grid grid-cols-[22px_1fr_auto] gap-2.5 items-center text-[15px]"
                >
                  <i className="inline-block w-[10px] h-[10px] rounded-[2px] bg-[#D32F2F]" />
                  <span>
                    <b>{es.name}:</b> {reqCount} học sinh chờ duyệt vào bộ đề
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigateTab('admin_topics')}
                    className="text-[#D32F2F] hover:text-[#B71C1C] font-semibold text-[14.5px] whitespace-nowrap cursor-pointer"
                  >
                    Mở bộ đề →
                  </button>
                </div>
              );
            })}

            {/* Yêu cầu duyệt vào lớp thường */}
            {attentionPendingClasses.map((item) => (
              <div
                key={`pending-${item.cls.id}`}
                className="border-t border-[#D4D4D8] py-3.5 grid grid-cols-[22px_1fr_auto] gap-2.5 items-center text-[15px]"
              >
                <i className="inline-block w-[10px] h-[10px] rounded-[2px] bg-[#E07B00]" />
                <span>
                  <b>{item.pendingCount} học sinh</b> chờ duyệt vào lớp <b>{item.cls.className}</b>
                </span>
                <button
                  type="button"
                  onClick={() => onOpenClass(item.cls.id, { tab: 'students' })}
                  className="text-[#D32F2F] hover:text-[#B71C1C] font-semibold text-[14.5px] whitespace-nowrap cursor-pointer"
                >
                  Duyệt ngay →
                </button>
              </div>
            ))}

            {/* Học sinh chưa có Full AC */}
            {attentionZeroAcClass && (
              <div className="border-t border-[#D4D4D8] py-3.5 grid grid-cols-[22px_1fr_auto] gap-2.5 items-center text-[15px]">
                <i className="inline-block w-[10px] h-[10px] rounded-[2px] bg-[#52525B]" />
                <span>
                  <b>{attentionZeroAcClass.zeroAcCount} học sinh</b> lớp{' '}
                  <b>{attentionZeroAcClass.cls.className}</b> chưa có bài Full AC nào
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onOpenClass(attentionZeroAcClass.cls.id, { tab: 'students', filterZeroAc: true })
                  }
                  className="text-[#D32F2F] hover:text-[#B71C1C] font-semibold text-[14.5px] whitespace-nowrap cursor-pointer"
                >
                  Xem học sinh →
                </button>
              </div>
            )}

            {/* Bài tập thiếu bộ test */}
            {missingTestProblems.length > 0 && (
              <div className="border-t border-[#D4D4D8] py-3.5 grid grid-cols-[22px_1fr_auto] gap-2.5 items-center text-[15px]">
                <i className="inline-block w-[10px] h-[10px] rounded-[2px] bg-[#E07B00]" />
                <span>
                  {missingTestProblems.length === 1 ? (
                    <>
                      Bài <b className="font-mono">{missingTestProblems[0].code}</b> chưa có test nên học sinh chưa làm được
                    </>
                  ) : (
                    <>
                      Bài <b className="font-mono">{missingTestProblems[0].code}</b> và{' '}
                      {missingTestProblems.length - 1} bài khác chưa có test nên học sinh chưa làm được
                    </>
                  )}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    missingTestProblems.length === 1
                      ? onOpenProblemEditor(missingTestProblems[0].id, 'test')
                      : onNavigateTab('admin_topics', { problemBankFilter: 'missing_tests' })
                  }
                  className="text-[#D32F2F] hover:text-[#B71C1C] font-semibold text-[14.5px] whitespace-nowrap cursor-pointer"
                >
                  Nạp test →
                </button>
              </div>
            )}

            {/* Trạng thái Máy chủ chấm VPS */}
            <div className="border-t border-[#D4D4D8] py-3.5 grid grid-cols-[22px_1fr_auto] gap-2.5 items-center text-[15px]">
              <i
                className={`inline-block w-[10px] h-[10px] rounded-[2px] ${isCheckingVps
                  ? 'bg-[#A1A1AA]'
                  : vpsHealth?.success
                    ? 'bg-[#1B8A4B]'
                    : 'bg-[#E07B00]'
                  }`}
              />
              <span>
                {isCheckingVps ? (
                  <span className="text-[#52525B]">Đang kiểm tra trạng thái máy chủ chấm VPS...</span>
                ) : vpsHealth?.success ? (
                  <>
                    Máy chủ chấm hoạt động tốt, phản hồi{' '}
                    <span className="font-mono">{vpsHealth.latencyMs} ms</span>
                  </>
                ) : (
                  <span>
                    Máy chủ chấm chưa phản hồi ({vpsHealth?.message || 'kiểm tra lại cấu hình VPS'})
                  </span>
                )}
              </span>
              <div className="flex items-center gap-3 whitespace-nowrap">
                <button
                  type="button"
                  onClick={handleRecheckVps}
                  disabled={isCheckingVps}
                  className="text-[13px] text-[#52525B] hover:text-[#18181B] underline underline-offset-3 cursor-pointer disabled:opacity-50"
                >
                  Kiểm tra lại
                </button>
                {isSuperAdmin && (
                  <button
                    type="button"
                    onClick={onOpenServerConfig}
                    className="text-[#D32F2F] hover:text-[#B71C1C] font-semibold text-[14.5px] cursor-pointer"
                  >
                    Cấu hình →
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* 2. Nộp bài gần đây */}
          <div className="flex items-baseline justify-between gap-4 mt-10 mb-3">
            <h2 className="text-[20px] font-bold text-[#18181B]">Nộp bài gần đây</h2>
            <button
              type="button"
              onClick={() => onNavigateTab('submissions')}
              className="text-[13.5px] font-semibold text-[#D32F2F] hover:text-[#B71C1C] hover:underline cursor-pointer"
            >
              Xem tất cả →
            </button>
          </div>

          <div className="overflow-x-auto">
            <div className="min-w-[520px]">
              <div className="border-t-2 border-[#18181B] py-2.5 grid grid-cols-[100px_1fr_1fr_120px] gap-4 items-center text-[13px] text-[#52525B]">
                <span>Thời gian</span>
                <span>Học sinh</span>
                <span>Bài</span>
                <span>Kết quả</span>
              </div>

              {recentSubmissions.length === 0 ? (
                <div className="border-t border-b border-[#D4D4D8] py-6 text-[14px] text-[#52525B]">
                  Chưa có lượt nộp bài nào trên hệ thống.
                </div>
              ) : (
                <div className="border-b border-[#D4D4D8]">
                  {recentSubmissions.map((sub) => (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => handleOpenSubDetail(sub)}
                      className="fj-row-hover w-full text-left border-t border-[#D4D4D8] py-3.5 grid grid-cols-[100px_1fr_1fr_120px] gap-4 items-center cursor-pointer"
                    >
                      <span className="font-mono text-[13px] text-[#52525B] tabular-nums">
                        {formatShortSubmissionTime(sub.submittedAt)}
                      </span>
                      <span className="font-semibold text-[14.5px] text-[#18181B] truncate">
                        {sub.userName || 'Học sinh'}
                      </span>
                      <span className="font-mono text-[13.5px] text-[#3F3F46] truncate">
                        {sub.problemCode}
                      </span>
                      <div>{renderVerdictCell(sub)}</div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* CỘT PHẢI: Lớp & Khóa học + Kỳ thi sắp tới */}
        <aside className="min-w-0 space-y-10">
          <section>
            <div className="flex items-baseline justify-between gap-2 mb-3">
              <h2 className="text-[20px] font-bold text-[#18181B]">Lớp &amp; Khóa học</h2>
              <button
                type="button"
                onClick={() => onNavigateTab('admin_classes')}
                className="text-[13px] font-semibold text-[#52525B] hover:text-[#18181B] cursor-pointer"
              >
                Tất cả →
              </button>
            </div>

            {classSummaries.length === 0 && selfStudyPackages.length === 0 ? (
              <div className="border-t-2 border-t-[#18181B] border-b border-b-[#D4D4D8] py-5 text-[14px] text-[#52525B]">
                Chưa có lớp học nào. Bấm <b>+ Tạo lớp</b> để bắt đầu.
              </div>
            ) : (
              <div className="border-t-2 border-t-[#18181B] border-b border-b-[#D4D4D8] divide-y divide-[#D4D4D8]">
                {selfStudyPackages.map((pkg) => (
                  <button
                    key={pkg.id}
                    type="button"
                    onClick={() => onOpenSelfStudyPackage?.(pkg.id)}
                    className="fj-row-hover w-full text-left py-3.5 flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-[15px] text-[#18181B] truncate">
                        {pkg.shortName}
                      </div>
                      <div className="text-[13px] text-[#52525B] mt-0.5">
                        Khóa học · {pkg.learners.length} học viên
                      </div>
                    </div>
                    <span className="text-[13.5px] font-semibold text-[#D32F2F] shrink-0">Mở →</span>
                  </button>
                ))}

                {classSummaries.map(({ cls, studentCount, problemCount, pendingCount }) => (
                  <button
                    key={cls.id}
                    type="button"
                    onClick={() => onOpenClass(cls.id, { tab: 'students' })}
                    className="fj-row-hover w-full text-left py-3.5 flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="flex items-baseline gap-2">
                        <span className="font-bold text-[15px] text-[#18181B] truncate">
                          {cls.className}
                        </span>
                        {pendingCount > 0 && (
                          <span className="text-[12px] font-semibold text-[#B35F00]">
                            +{pendingCount} chờ duyệt
                          </span>
                        )}
                      </div>
                      <div className="text-[13px] text-[#52525B] mt-0.5">
                        {studentCount} học sinh · {problemCount} bài
                      </div>
                    </div>
                    <span className="text-[13.5px] font-semibold text-[#52525B] shrink-0">Mở →</span>
                  </button>
                ))}
              </div>
            )}
          </section>

          <section>
            <div className="flex items-baseline justify-between gap-2 mb-3">
              <h2 className="text-[20px] font-bold text-[#18181B]">Sắp tới</h2>
              {isSuperAdmin && onOpenAdminStudentHome && (
                <button
                  type="button"
                  onClick={onOpenAdminStudentHome}
                  className="text-[13px] font-semibold text-[#D32F2F] hover:underline cursor-pointer"
                >
                  Quản lý
                </button>
              )}
            </div>

            {upcomingExams.length === 0 ? (
              <div className="border-t-2 border-t-[#18181B] border-b border-b-[#D4D4D8] py-5 text-[14px] text-[#52525B]">
                Chưa có kỳ thi nào đang đếm ngược trên trang chủ học sinh.
              </div>
            ) : (
              <div className="border-t-2 border-t-[#18181B] border-b border-b-[#D4D4D8] divide-y divide-[#D4D4D8]">
                {upcomingExams.map(({ exam, state }) => {
                  const dateFormatted = exam.examDate
                    ? exam.examDate.split('-').reverse().join('/')
                    : '';
                  const remainLabel =
                    state.phase === 'ongoing'
                      ? 'Đang diễn ra'
                      : state.phase === 'today'
                        ? 'Hôm nay thi'
                        : `Còn ${state.days} ngày`;
                  return (
                    <div key={exam.id} className="py-3.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-semibold text-[14.5px] text-[#18181B] truncate">
                          {exam.title}
                        </div>
                        <div className="text-[13px] text-[#52525B] mt-0.5 font-mono">
                          {dateFormatted}
                        </div>
                      </div>
                      <span
                        className={`text-[13px] font-semibold shrink-0 ${state.phase === 'today' || state.phase === 'ongoing'
                          ? 'text-[#D32F2F]'
                          : 'text-[#B35F00]'
                          }`}
                      >
                        {remainLabel}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </aside>
      </div>

      {/* Modal tạo lớp học nhanh */}
      {isCreateClassOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs"
          onClick={() => !isCreatingClass && setIsCreateClassOpen(false)}
        >
          <form
            onSubmit={handleCreateClassSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl bg-[#FFFFFF] border border-[#D4D4D8] p-6 shadow-xl space-y-4 text-[#18181B]"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#D4D4D8]">
              <h3 className="text-[19px] font-bold">Tạo lớp học mới</h3>
              <button
                type="button"
                onClick={() => setIsCreateClassOpen(false)}
                className="p-1 text-[#52525B] hover:text-[#18181B] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <label className="block text-[13.5px] font-semibold mb-1.5">Tên lớp học</label>
              <input
                type="text"
                value={newClassName}
                onChange={(e) => setNewClassName(e.target.value)}
                placeholder="VD: CPP05, Đội tuyển HSG Tỉnh..."
                autoFocus
                className="w-full px-3.5 py-2.5 rounded-lg border border-[#D4D4D8] bg-[#FFFFFF] text-[14px] text-[#18181B] focus:outline-none focus:border-[#18181B]"
              />
            </div>

            <div>
              <label className="block text-[13.5px] font-semibold mb-1.5">
                Mô tả ngắn <span className="font-normal text-[#52525B]">(không bắt buộc)</span>
              </label>
              <textarea
                rows={2}
                value={newClassDesc}
                onChange={(e) => setNewClassDesc(e.target.value)}
                placeholder="Giao đề, bài tập và chấm điểm chuẩn Themis cho học sinh của lớp."
                className="w-full px-3.5 py-2.5 rounded-lg border border-[#D4D4D8] bg-[#FFFFFF] text-[14px] text-[#18181B] focus:outline-none focus:border-[#18181B] resize-none"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#D4D4D8]">
              <button
                type="button"
                onClick={() => setIsCreateClassOpen(false)}
                className="px-4 py-2 text-[14px] font-semibold text-[#52525B] hover:text-[#18181B] cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isCreatingClass}
                className="px-5 py-2 rounded-lg bg-[#D32F2F] hover:bg-[#B71C1C] text-white text-[14px] font-semibold cursor-pointer disabled:opacity-60"
              >
                {isCreatingClass ? 'Đang tạo...' : 'Tạo lớp'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal xem nhanh chi tiết bài nộp */}
      {selectedSub && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
          onClick={() => setSelectedSub(null)}
        >
          <div
            className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-xl bg-[#FFFFFF] border border-[#D4D4D8] shadow-2xl overflow-hidden text-[#18181B]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-[#D4D4D8] flex items-center justify-between gap-4 shrink-0">
              <div className="min-w-0">
                <div className="font-bold text-[17px] text-[#18181B] truncate">
                  {selectedSub.userName} · <span className="font-mono">{selectedSub.problemCode}</span>
                </div>
                <div className="text-[13px] text-[#52525B] mt-0.5">
                  {formatShortSubmissionTime(selectedSub.submittedAt)} · Điểm:{' '}
                  <b className="font-mono text-[#18181B]">
                    {selectedSub.totalPointsEarned}/{selectedSub.maxTotalPoints}
                  </b>{' '}
                  · {selectedSub.passedCount}/{selectedSub.totalTests} test
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSub(null)}
                className="p-1.5 text-[#52525B] hover:text-[#18181B] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              {isLoadingSubDetail ? (
                <div className="py-10 text-center text-[14px] text-[#52525B]">
                  Đang tải mã nguồn và kết quả chấm chi tiết...
                </div>
              ) : (
                <>
                  {selectedSub.sourceCode && (
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-[13px] font-bold text-[#18181B]">
                          Mã nguồn ({selectedSub.language?.toUpperCase() || 'CPP'})
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(selectedSub.sourceCode);
                            setCopiedCode(true);
                            setTimeout(() => setCopiedCode(false), 1800);
                          }}
                          className="inline-flex items-center gap-1.5 text-[12.5px] text-[#52525B] hover:text-[#18181B] cursor-pointer"
                        >
                          {copiedCode ? <Check className="w-3.5 h-3.5 text-[#1B8A4B]" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copiedCode ? 'Đã sao chép' : 'Sao chép code'}</span>
                        </button>
                      </div>
                      <pre className="p-4 rounded-lg bg-[#18181B] text-[#FFFFFF] font-mono text-[12.5px] overflow-x-auto max-h-[260px]">
                        <code>{selectedSub.sourceCode}</code>
                      </pre>
                    </div>
                  )}

                  {selectedSub.testResults && selectedSub.testResults.length > 0 && (
                    <ThemisGradingTable submission={selectedSub} isGrading={false} />
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
