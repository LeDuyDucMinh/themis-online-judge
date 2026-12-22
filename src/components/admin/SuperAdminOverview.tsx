import React, { useState, useEffect, useMemo } from 'react';
import { useJudge } from '../../context/JudgeContext';
import { apiService } from '../../services/apiService';
import { normalizeCoTeacherIds, normalizeOwnerEmail } from '../../types/judge';
import { computeExamState, sortExamCountdowns } from '../common/ExamCountdownCard';
import {
  checkJudgeServerHealthCached,
  getCachedJudgeHealth,
  isSubmissionTodayVN,
  type JudgeHealthSnapshot,
} from '../../utils/teacherMetrics';
import type { SuperAdminTabType } from './SuperAdminLayout';

interface SuperAdminOverviewProps {
  onNavigateTab: (tab: SuperAdminTabType, options?: { teacherEmail?: string }) => void;
  onOpenServerConfig: () => void;
}

export const SuperAdminOverview: React.FC<SuperAdminOverviewProps> = ({
  onNavigateTab,
  onOpenServerConfig,
}) => {
  const {
    allClasses,
    allStudents,
    teachers,
    submissions,
    examCountdowns,
    getStudentsInClass,
    getPendingStudentsInClass,
    showToast,
    openConfirmModal,
  } = useJudge();

  const [vpsHealth, setVpsHealth] = useState<JudgeHealthSnapshot | null>(() => getCachedJudgeHealth());
  const [isCheckingVps, setIsCheckingVps] = useState(false);

  const [storageAudit, setStorageAudit] = useState<{
    totalFolders: number;
    orphanFolders: number;
    activeFileCount: number;
    activeBytes: number;
    orphanFileCount: number;
    orphanBytes: number;
    orphanPaths: string[];
  } | null>(null);
  const [isAuditingStorage, setIsAuditingStorage] = useState(false);
  const [isCleaningStorage, setIsCleaningStorage] = useState(false);

  const formatStorageSize = (bytes: number): string => {
    if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
    if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${bytes} B`;
  };

  const handleAuditStorage = async () => {
    if (isAuditingStorage || isCleaningStorage) return;
    setIsAuditingStorage(true);
    try {
      const result = await apiService.auditOrphanTestCasesStorage();
      setStorageAudit(result);
    } catch (err: unknown) {
      showToast(
        'Không thể quét Storage',
        (err as Error)?.message || 'Vui lòng thử lại sau.',
        'error'
      );
    } finally {
      setIsAuditingStorage(false);
    }
  };

  const handleCleanOrphanStorage = () => {
    if (!storageAudit || storageAudit.orphanFileCount === 0 || isCleaningStorage) return;
    const count = storageAudit.orphanFileCount;
    const sizeText = formatStorageSize(storageAudit.orphanBytes);
    const pathsToDelete = [...storageAudit.orphanPaths];

    openConfirmModal({
      title: 'Dọn file Storage mồ côi',
      message: `Xóa vĩnh viễn ${count} file .zip rác (${sizeText}) thuộc các bài tập đã xóa hoặc phiên bản cũ bị sót lại? Các bài tập đang tồn tại trên hệ thống không bị ảnh hưởng.`,
      confirmLabel: `Dọn ngay (${sizeText})`,
      onConfirm: async () => {
        setIsCleaningStorage(true);
        try {
          const { deletedCount } = await apiService.deleteTestCaseStoragePaths(pathsToDelete);
          showToast(
            'Đã dọn sạch Storage',
            `Đã xóa ${deletedCount} file .zip mồ côi, giải phóng khoảng ${sizeText}.`,
            'success'
          );
          const refreshed = await apiService.auditOrphanTestCasesStorage();
          setStorageAudit(refreshed);
        } catch (err: unknown) {
          showToast(
            'Lỗi dọn Storage',
            (err as Error)?.message || 'Không thể xóa file trên Supabase Storage.',
            'error'
          );
        } finally {
          setIsCleaningStorage(false);
        }
      },
    });
  };

  useEffect(() => {
    let active = true;
    if (!getCachedJudgeHealth()) {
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
    return allStudents.filter((s) => s.role !== 'admin' && s.role !== 'teacher').length;
  }, [allStudents]);

  const todaySubmissionsCount = useMemo(() => {
    return submissions.filter((s) => isSubmissionTodayVN(s.submittedAt)).length;
  }, [submissions]);

  const totalPendingJoinCount = useMemo(() => {
    return allClasses.reduce((sum, cls) => sum + getPendingStudentsInClass(cls.id).length, 0);
  }, [allClasses, getPendingStudentsInClass]);

  const teacherSummaries = useMemo(() => {
    const emailMap = new Map<
      string,
      {
        email: string;
        fullName: string;
        role: 'teacher' | 'admin';
        classCount: number;
        studentIds: Set<string>;
        pendingCount: number;
      }
    >();

    const ensureEntry = (emailRaw: string, fallbackRole: 'teacher' | 'admin' = 'teacher') => {
      const email = normalizeOwnerEmail(emailRaw);
      let entry = emailMap.get(email);
      if (!entry) {
        const matchedProfile = allStudents.find(
          (s) => (s.email || s.username || '').trim().toLowerCase() === email
        );
        entry = {
          email,
          fullName: matchedProfile?.fullName || email.split('@')[0],
          role: matchedProfile?.role === 'admin' ? 'admin' : fallbackRole,
          classCount: 0,
          studentIds: new Set<string>(),
          pendingCount: 0,
        };
        emailMap.set(email, entry);
      }
      return entry;
    };

    teachers.forEach((t) => {
      const email = (t.email || t.username || '').trim().toLowerCase();
      if (email) {
        const entry = ensureEntry(email, 'teacher');
        if (t.fullName && t.fullName !== 'Học sinh') {
          entry.fullName = t.fullName;
        }
      }
    });

    allClasses.forEach((cls) => {
      const assignedEmails = new Set<string>([
        normalizeOwnerEmail(cls.teacherId),
        ...normalizeCoTeacherIds(cls.coTeacherIds, cls.teacherId),
      ]);
      const clsStudents = getStudentsInClass(cls.id);
      const clsPendingCount = getPendingStudentsInClass(cls.id).length;

      assignedEmails.forEach((email) => {
        if (!email) return;
        const entry = ensureEntry(email, 'teacher');
        entry.classCount += 1;
        clsStudents.forEach((s) => {
          const key = (s.email || s.username || s.id || '').trim().toLowerCase();
          if (key) entry.studentIds.add(key);
        });
        entry.pendingCount += clsPendingCount;
      });
    });

    return Array.from(emailMap.values()).sort((a, b) => {
      if (b.classCount !== a.classCount) return b.classCount - a.classCount;
      return a.fullName.localeCompare(b.fullName, 'vi');
    });
  }, [teachers, allClasses, allStudents, getStudentsInClass, getPendingStudentsInClass]);

  const upcomingExams = useMemo(() => {
    const now = Date.now();
    return sortExamCountdowns(examCountdowns, now)
      .map((exam) => ({ exam, state: computeExamState(exam, now) }))
      .filter(({ state }) => state.isVisibleToStudent && state.phase !== 'ended')
      .slice(0, 4);
  }, [examCountdowns]);

  return (
    <div
      className="banner-editorial-page w-full text-[#18181B] animate-in fade-in duration-150"
      style={{ fontFamily: "'Be Vietnam Pro', sans-serif" }}
    >
      {/* Header */}
      <div className="flex flex-wrap justify-between items-end gap-6 mb-6">
        <div>
          <h1 className="text-[36px] font-bold tracking-tight text-[#18181B] leading-tight">
            Tổng quan hệ thống
          </h1>
          <p className="text-[15px] text-[#52525B] mt-2 max-w-[640px]">
            Quản lý toàn bộ giáo viên, lớp học, tài khoản học sinh và cấu hình vận hành của FAMINH.
          </p>
        </div>
      </div>

      {/* Dải chỉ số chính */}
      <div className="flex flex-wrap gap-10 sm:gap-14 py-5 border-t-2 border-t-[#18181B] border-b border-b-[#D4D4D8] mb-9">
        <button
          type="button"
          onClick={() => onNavigateTab('super_teachers')}
          className="text-left group cursor-pointer"
        >
          <div className="font-mono text-[34px] font-bold leading-none text-[#18181B] group-hover:text-[#D32F2F] transition-colors tabular-nums">
            {teachers.length}
          </div>
          <div className="text-[14px] text-[#52525B] mt-1.5">giáo viên được cấp quyền</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('super_classes')}
          className="text-left group cursor-pointer"
        >
          <div className="font-mono text-[34px] font-bold leading-none text-[#18181B] group-hover:text-[#D32F2F] transition-colors tabular-nums">
            {allClasses.length}
          </div>
          <div className="text-[14px] text-[#52525B] mt-1.5">
            lớp học{totalPendingJoinCount > 0 ? ` · ${totalPendingJoinCount} chờ duyệt` : ''}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('super_students')}
          className="text-left group cursor-pointer"
        >
          <div className="font-mono text-[34px] font-bold leading-none text-[#18181B] group-hover:text-[#D32F2F] transition-colors tabular-nums">
            {studentAccountsCount}
          </div>
          <div className="text-[14px] text-[#52525B] mt-1.5">tài khoản học sinh</div>
        </button>

        <div className="text-left">
          <div className="font-mono text-[34px] font-bold leading-none text-[#18181B] tabular-nums">
            {todaySubmissionsCount}
          </div>
          <div className="text-[14px] text-[#52525B] mt-1.5">lượt nộp hôm nay</div>
        </div>
      </div>

      {/* Bố cục 2 cột */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-12 lg:gap-14 items-start">
        <div className="min-w-0 space-y-9">
          {/* 1. Tình trạng máy chủ chấm VPS */}
          <section>
            <h2 className="text-[20px] font-bold text-[#18181B] mb-3">Hệ thống chấm &amp; vận hành</h2>
            <div className="border-t-2 border-t-[#18181B] border-b border-b-[#D4D4D8] divide-y divide-[#D4D4D8]">
              <div className="py-3.5 grid grid-cols-[22px_1fr_auto] gap-2.5 items-center text-[15px]">
                <i
                  className={`inline-block w-[10px] h-[10px] rounded-[2px] ${
                    isCheckingVps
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
                  <button
                    type="button"
                    onClick={onOpenServerConfig}
                    className="text-[#D32F2F] hover:text-[#B71C1C] font-semibold text-[14.5px] cursor-pointer"
                  >
                    Cấu hình →
                  </button>
                </div>
              </div>

              {/* Dòng kiểm tra & dọn file Storage mồ côi */}
              <div className="py-3.5 grid grid-cols-[22px_1fr_auto] gap-2.5 items-center text-[15px]">
                <i
                  className={`inline-block w-[10px] h-[10px] rounded-[2px] ${
                    isAuditingStorage || isCleaningStorage
                      ? 'bg-[#A1A1AA]'
                      : !storageAudit
                      ? 'bg-[#A1A1AA]'
                      : storageAudit.orphanFileCount === 0
                      ? 'bg-[#1B8A4B]'
                      : 'bg-[#E07B00]'
                  }`}
                />
                <span>
                  {isCleaningStorage ? (
                    <span className="text-[#52525B]">Đang xóa các file .zip mồ côi trên Storage...</span>
                  ) : isAuditingStorage ? (
                    <span className="text-[#52525B]">
                      Đang quét bucket <code className="font-mono">testcases</code> trên Supabase Storage...
                    </span>
                  ) : !storageAudit ? (
                    <span>
                      Kho lưu trữ bộ test (File Storage): bấm &quot;Quét rác&quot; để kiểm tra file{' '}
                      <code className="font-mono">.zip</code> mồ côi của bài đã xóa
                    </span>
                  ) : storageAudit.orphanFileCount === 0 ? (
                    <>
                      Kho bộ test sạch (không có file mồ côi) · Đang dùng{' '}
                      <b className="font-mono">{formatStorageSize(storageAudit.activeBytes)}</b> (
                      {storageAudit.activeFileCount} file)
                    </>
                  ) : (
                    <>
                      Phát hiện <b>{storageAudit.orphanFileCount} file .zip mồ côi / phiên bản cũ</b> (
                      <b className="font-mono">{formatStorageSize(storageAudit.orphanBytes)}</b>) · Đang
                      dùng hợp lệ{' '}
                      <span className="font-mono">{formatStorageSize(storageAudit.activeBytes)}</span>
                    </>
                  )}
                </span>
                <div className="flex items-center gap-3 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => void handleAuditStorage()}
                    disabled={isAuditingStorage || isCleaningStorage}
                    className="text-[13px] text-[#52525B] hover:text-[#18181B] underline underline-offset-3 cursor-pointer disabled:opacity-50"
                  >
                    {storageAudit ? 'Quét lại' : 'Quét rác'}
                  </button>
                  {storageAudit && storageAudit.orphanFileCount > 0 && (
                    <button
                      type="button"
                      onClick={handleCleanOrphanStorage}
                      disabled={isAuditingStorage || isCleaningStorage}
                      className="text-[#D32F2F] hover:text-[#B71C1C] font-semibold text-[14.5px] cursor-pointer disabled:opacity-50"
                    >
                      Dọn ngay ({formatStorageSize(storageAudit.orphanBytes)}) →
                    </button>
                  )}
                </div>
              </div>

              {totalPendingJoinCount > 0 && (
                <div className="py-3.5 grid grid-cols-[22px_1fr_auto] gap-2.5 items-center text-[15px]">
                  <i className="inline-block w-[10px] h-[10px] rounded-[2px] bg-[#D32F2F]" />
                  <span>
                    Có <b>{totalPendingJoinCount} yêu cầu vào lớp</b> đang chờ duyệt trên toàn hệ thống
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigateTab('super_classes')}
                    className="text-[#D32F2F] hover:text-[#B71C1C] font-semibold text-[14.5px] whitespace-nowrap cursor-pointer"
                  >
                    Xem lớp →
                  </button>
                </div>
              )}
            </div>
          </section>

          {/* 2. Tổng hợp theo Giáo viên */}
          <section>
            <div className="flex items-baseline justify-between gap-2 mb-3">
              <h2 className="text-[20px] font-bold text-[#18181B]">Phân bổ theo giáo viên</h2>
              <button
                type="button"
                onClick={() => onNavigateTab('super_teachers')}
                className="text-[13px] font-semibold text-[#D32F2F] hover:underline cursor-pointer"
              >
                Xem tất cả →
              </button>
            </div>

            {teacherSummaries.length === 0 ? (
              <div className="border-t-2 border-t-[#18181B] border-b border-b-[#D4D4D8] py-8 text-center text-[14.5px] text-[#52525B]">
                Chưa có giáo viên nào trên hệ thống. Hãy cấp quyền <code className="font-mono">role = 'teacher'</code> trên Supabase.
              </div>
            ) : (
              <div className="border-t-2 border-t-[#18181B] border-b border-b-[#D4D4D8] divide-y divide-[#D4D4D8]">
                {teacherSummaries.map((item) => (
                  <div
                    key={item.email}
                    className="py-3.5 flex flex-wrap items-center justify-between gap-4 text-[14.5px]"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-[#18181B] truncate">{item.fullName}</span>
                        {item.role === 'admin' && (
                          <span className="px-1.5 py-0.5 rounded-[4px] bg-[#FDECEC] text-[#D32F2F] text-[11px] font-semibold">
                            Admin
                          </span>
                        )}
                      </div>
                      <div className="font-mono text-[12.5px] text-[#52525B] truncate">{item.email}</div>
                    </div>

                    <div className="flex items-center gap-5 shrink-0">
                      <div className="text-right text-[13.5px] text-[#52525B]">
                        <b className="font-mono text-[#18181B]">{item.classCount}</b> lớp ·{' '}
                        <b className="font-mono text-[#18181B]">{item.studentIds.size}</b> học sinh
                        {item.pendingCount > 0 && (
                          <span className="text-[#B35F00] font-semibold"> · +{item.pendingCount} chờ</span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => onNavigateTab('super_classes', { teacherEmail: item.email })}
                        className="text-[13.5px] font-semibold text-[#D32F2F] hover:text-[#B71C1C] whitespace-nowrap cursor-pointer"
                      >
                        Xem lớp →
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* CỘT PHẢI */}
        <aside className="space-y-8">
          <section>
            <div className="flex items-baseline justify-between gap-2 mb-3">
              <h2 className="text-[20px] font-bold text-[#18181B]">Sắp tới</h2>
              <button
                type="button"
                onClick={() => onNavigateTab('super_student_home')}
                className="text-[13px] font-semibold text-[#D32F2F] hover:underline cursor-pointer"
              >
                Quản lý
              </button>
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
                        className={`text-[13px] font-semibold shrink-0 ${
                          state.phase === 'today' || state.phase === 'ongoing'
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

          <section className="fj-card-subtle p-4 rounded-xl border border-[#D4D4D8] space-y-2">
            <div className="text-[14px] font-bold text-[#18181B]">Quy tắc phân quyền Giáo viên</div>
            <p className="text-[13px] text-[#52525B] leading-relaxed">
              Quyền <code className="font-mono text-[#18181B]">teacher</code> được cấp và thu hồi trực tiếp trên
              Supabase (<code className="font-mono text-[#18181B]">public.profiles</code>). Các giáo viên chỉ
              xem và quản lý lớp học, học sinh của riêng mình; kho bài tập được dùng chung.
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
};
