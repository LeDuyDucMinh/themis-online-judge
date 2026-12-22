import React, { useState, useEffect, useMemo } from 'react';
import { useJudge } from '../../context/JudgeContext';
import { useUnifiedFeatures } from '../../context/UnifiedFeatureContext';
import {
  formatProblemDisplayCode,
  getDuplicateProblemCodeSet,
} from '../../types/judge';
import {
  buildWeeklyZaloReport,
  isLiveAccessActive,
  parseCleanVideoSource,
  type Course,
  type CourseEnrollment,
  type CourseLevelCode,
  type CourseModule,
  type CourseProblemGuide,
  type CourseProblemProgress,
  type CourseSession,
} from '../../types/course';
import { courseService } from '../../services/courseService';
import {
  Plus,
  ArrowLeft,
  Save,
  Trash2,
  RefreshCw,
  Copy,
  Check,
  Search,
  Lock,
  Video,
  Users,
  MessageSquare,
  BookOpen,
  X,
} from 'lucide-react';

type CourseEditorTab = 'setup' | 'curriculum' | 'students' | 'live_zalo';

const LEVEL_LABELS: Record<CourseLevelCode, string> = {
  MG: 'Mức 1 · Khởi động (MG)',
  CB: 'Mức 2 · Nền tảng (CB)',
  HG: 'Mức 3 · Chinh phục HSG (HG)',
  OTHER: 'Khóa học chuyên đề',
};

function createBlankCourse(teacherEmail: string): Course {
  const id = `course_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const nowIso = new Date().toISOString();
  return {
    id,
    teacherId: teacherEmail || 'leduyducminh@gmail.com',
    levelCode: 'MG',
    title: 'Khóa tự học C++ mới',
    subtitle: '',
    description: '',
    priceLabel: '299.000đ',
    originalPriceLabel: '499.000đ',
    liveWeeksDefault: 6,
    paymentNote: '',
    paymentQrUrl: null,
    placementNote: '',
    modules: [
      {
        id: `mod_${Date.now().toString(36)}_1`,
        order: 1,
        title: 'Chặng 1',
        summary: '',
        sessions: [
          {
            id: `sess_${Date.now().toString(36)}_1`,
            order: 1,
            title: 'Buổi 1',
            videoUrl: '',
            videoTitle: '',
            problemIds: [],
          },
        ],
      },
    ],
    liveConfig: {
      scheduleText: 'Tối Chủ nhật (20:00 – 21:15)',
      platform: 'meet',
      meetingUrl: '',
      cutoffHour: 16,
      recordings: [],
    },
    isPublished: false,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

function createPilotMgTemplate(teacherEmail: string): Course {
  const base = createBlankCourse(teacherEmail);
  const ts = Date.now().toString(36);
  const modules: CourseModule[] = [
    {
      id: `mod_${ts}_0`,
      order: 1,
      title: 'Buổi 0 · Cài đặt môi trường Code::Blocks & làm quen hệ thống',
      summary: 'Hướng dẫn cài đặt Code::Blocks, thư viện chuẩn và cách nộp bài',
      sessions: [
        {
          id: `sess_${ts}_0_1`,
          order: 1,
          title: 'Buổi 0: Cài đặt Code::Blocks & chạy chương trình đầu tiên',
          videoUrl: '',
          videoTitle: 'Cài đặt Code::Blocks & làm quen FAMINH Judge',
          problemIds: [],
        },
      ],
    },
    ...[1, 2, 3, 4].map((cIdx) => ({
      id: `mod_${ts}_${cIdx}`,
      order: cIdx + 1,
      title: `Chặng ${cIdx} (Tuần ${cIdx})`,
      summary: '3 buổi học chuẩn kèm luyện tập tự chấm và chữa bài cuối tuần',
      sessions: [1, 2, 3].map((sIdx) => ({
        id: `sess_${ts}_${cIdx}_${sIdx}`,
        order: sIdx,
        title: `Buổi ${(cIdx - 1) * 3 + sIdx}`,
        videoUrl: '',
        videoTitle: '',
        problemIds: [],
      })),
    })),
  ];

  return {
    ...base,
    levelCode: 'MG',
    title: 'Gói tự học C++ · Mức 1 – Khởi động (Pilot)',
    subtitle: '4 chặng · 12 buổi + Buổi 0 · 36 bài tự chấm · 6 tuần chữa bài trực tiếp',
    description:
      'Dành cho học sinh mới bắt đầu hoặc cần củng cố vòng lặp, mảng 1 chiều, hàm cơ bản theo mô hình lớp học đảo ngược.',
    priceLabel: '299.000đ',
    originalPriceLabel: '499.000đ',
    liveWeeksDefault: 6,
    paymentNote: 'Chuyển khoản theo mã QR và ghi rõ Họ tên + Gmail đăng nhập.',
    placementNote: 'Phù hợp học sinh mới bắt đầu hoặc chưa vượt qua bài kiểm tra xếp lớp vào Mức 2.',
    modules,
    liveConfig: {
      scheduleText: 'Tối Chủ nhật hàng tuần (20:00 – 21:15)',
      platform: 'meet',
      meetingUrl: '',
      cutoffHour: 16,
      recordings: [],
    },
  };
}

function toVnDateStr(iso?: string | null): string {
  if (!iso) return '';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const vn = new Date(ms + 7 * 60 * 60 * 1000);
  const y = vn.getUTCFullYear();
  const m = String(vn.getUTCMonth() + 1).padStart(2, '0');
  const d = String(vn.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatVnDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '—';
  return new Date(ms).toLocaleString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

interface TeacherCourseManagerProps {
  canCreateCourses: boolean;
  onBreadcrumbChange?: (parts: string[]) => void;
}

export const TeacherCourseManager: React.FC<TeacherCourseManagerProps> = ({
  canCreateCourses,
  onBreadcrumbChange,
}) => {
  const {
    isSuperAdmin,
    adminEmail,
    topics,
    problems,
    allStudents,
    showToast,
    openConfirmModal,
    serverNowMs,
  } = useJudge();
  const { paymentConfig } = useUnifiedFeatures();

  const hasAccess = isSuperAdmin || canCreateCourses;

  const [courses, setCourses] = useState<Course[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [draft, setDraft] = useState<Course | null>(null);
  const [activeTab, setActiveTab] = useState<CourseEditorTab>('setup');
  const [isSaving, setIsSaving] = useState(false);

  // Guides cho các bài tập trong khóa
  const [guidesMap, setGuidesMap] = useState<Record<string, CourseProblemGuide>>({});
  const [editingGuideProblemId, setEditingGuideProblemId] = useState<string | null>(null);
  const [guideDraft, setGuideDraft] = useState<CourseProblemGuide | null>(null);
  const [isSavingGuide, setIsSavingGuide] = useState(false);

  // Bộ chọn thêm bài vào Buổi
  const [pickingSession, setPickingSession] = useState<{
    moduleId: string;
    sessionId: string;
  } | null>(null);
  const [problemSearch, setProblemSearch] = useState('');

  // Học viên & Tiến độ
  const [enrollments, setEnrollments] = useState<CourseEnrollment[]>([]);
  const [progressList, setProgressList] = useState<CourseProblemProgress[]>([]);
  const [isLoadingStudents, setIsLoadingStudents] = useState(false);
  const [addStudentEmail, setAddStudentEmail] = useState('');
  const [copiedGmails, setCopiedGmails] = useState(false);
  const [weekLabel, setWeekLabel] = useState('Tuần 1');
  const [copiedReportUserId, setCopiedReportUserId] = useState<string | null>(null);

  const loadCourses = async () => {
    if (!hasAccess) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setLoadError(null);
    try {
      const list = await courseService.fetchCourses({ onlyPublished: false });
      const cleanEmail = (adminEmail || '').trim().toLowerCase();
      const filtered = isSuperAdmin
        ? list
        : list.filter((c) => !cleanEmail || c.teacherId.toLowerCase() === cleanEmail);
      setCourses(filtered);
    } catch (err: unknown) {
      setLoadError((err as Error)?.message || 'Không tải được danh sách khóa học');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadCourses();
  }, [hasAccess, isSuperAdmin, adminEmail]);

  useEffect(() => {
    if (!onBreadcrumbChange) return;
    if (!draft) {
      onBreadcrumbChange(['Khóa học']);
    } else {
      const tabName =
        activeTab === 'setup'
          ? 'Thiết lập & Live'
          : activeTab === 'curriculum'
          ? 'Chặng, Buổi & Bài tập'
          : activeTab === 'students'
          ? 'Học viên & Hạn Live'
          : 'Chữa bài Live & Báo cáo';
      onBreadcrumbChange(['Khóa học', draft.title || 'Khóa mới', tabName]);
    }
  }, [draft?.title, activeTab, onBreadcrumbChange]);

  const loadCourseExtras = async (courseId: string) => {
    if (!courseId) return;
    setIsLoadingStudents(true);
    try {
      const [guides, enrs, progs] = await Promise.all([
        courseService.fetchCourseGuidesForTeacher(courseId).catch(() => []),
        courseService.fetchEnrollments(courseId).catch(() => []),
        courseService.fetchCourseProgress(courseId).catch(() => []),
      ]);
      const gMap: Record<string, CourseProblemGuide> = {};
      for (const g of guides) gMap[g.problemId] = g;
      setGuidesMap(gMap);
      setEnrollments(enrs);
      setProgressList(progs);
    } finally {
      setIsLoadingStudents(false);
    }
  };

  const handleOpenCourse = (course: Course, tab: CourseEditorTab = 'setup') => {
    setDraft(JSON.parse(JSON.stringify(course)) as Course);
    setActiveTab(tab);
    void loadCourseExtras(course.id);
  };

  const handleCreateCourse = (usePilotTemplate: boolean) => {
    const email = adminEmail || 'leduyducminh@gmail.com';
    const created = usePilotTemplate
      ? createPilotMgTemplate(email)
      : createBlankCourse(email);
    if (paymentConfig.qrImageUrl) {
      created.paymentQrUrl = paymentConfig.qrImageUrl;
    }
    setDraft(created);
    setActiveTab('setup');
    setGuidesMap({});
    setEnrollments([]);
    setProgressList([]);
  };

  const handleSaveCourse = async (override?: Course, silent = false) => {
    const target = override || draft;
    if (!target) return;
    setIsSaving(true);
    try {
      const saved = await courseService.saveCourse(target);
      setDraft(saved);
      setCourses((prev) => {
        const exists = prev.some((c) => c.id === saved.id);
        return exists ? prev.map((c) => (c.id === saved.id ? saved : c)) : [saved, ...prev];
      });
      if (!silent) {
        showToast('Đã lưu khóa học', `"${saved.title}" đã được cập nhật.`, 'success');
      }
    } catch (err: unknown) {
      showToast('Không thể lưu khóa học', (err as Error)?.message || 'Lỗi lưu dữ liệu', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteCourse = (course: Course) => {
    openConfirmModal({
      title: 'Xóa khóa học',
      message: `Xóa khóa học "${course.title}" cùng toàn bộ lộ trình và danh sách học viên đăng ký?`,
      confirmLabel: 'Xóa khóa học',
      onConfirm: async () => {
        try {
          await courseService.deleteCourse(course.id);
          setCourses((prev) => prev.filter((c) => c.id !== course.id));
          if (draft?.id === course.id) setDraft(null);
          showToast('Đã xóa khóa học', `"${course.title}" đã được gỡ bỏ.`, 'success');
        } catch (err: unknown) {
          showToast('Lỗi xóa khóa học', (err as Error)?.message || 'Không thể xóa', 'error');
        }
      },
    });
  };

  const problemById = useMemo(() => {
    const m = new Map<string, (typeof problems)[number]>();
    for (const p of problems) m.set(p.id, p);
    return m;
  }, [problems]);

  const duplicateCodes = useMemo(() => getDuplicateProblemCodeSet(problems), [problems]);

  const allCourseProblemIds = useMemo(() => {
    if (!draft) return [];
    const ids: string[] = [];
    const seen = new Set<string>();
    for (const mod of draft.modules) {
      for (const sess of mod.sessions) {
        for (const pid of sess.problemIds) {
          if (!seen.has(pid)) {
            seen.add(pid);
            ids.push(pid);
          }
        }
      }
    }
    return ids;
  }, [draft?.modules]);

  const filteredPickerProblems = useMemo(() => {
    const q = problemSearch.trim().toLowerCase();
    const list = q
      ? problems.filter(
          (p) =>
            p.code.toLowerCase().includes(q) || (p.title || '').toLowerCase().includes(q)
        )
      : problems;
    return list.slice(0, 60);
  }, [problems, problemSearch]);

  const handleOpenGuideModal = (problemId: string) => {
    if (!draft) return;
    const existing = guidesMap[problemId];
    setEditingGuideProblemId(problemId);
    setGuideDraft(
      existing
        ? (JSON.parse(JSON.stringify(existing)) as CourseProblemGuide)
        : {
            courseId: draft.id,
            problemId,
            hint1: '',
            hint2: '',
            hint3: '',
            solutionMarkdown: '',
            testNotes: [],
          }
    );
  };

  const handleSaveGuideModal = async () => {
    if (!guideDraft || !draft) return;
    setIsSavingGuide(true);
    try {
      // Đảm bảo khóa học đã tồn tại trên DB trước khi lưu guide (FK)
      if (!courses.some((c) => c.id === draft.id)) {
        await handleSaveCourse(draft, true);
      }
      const saved = await courseService.saveCourseProblemGuide(guideDraft);
      setGuidesMap((prev) => ({ ...prev, [saved.problemId]: saved }));
      setEditingGuideProblemId(null);
      setGuideDraft(null);
      showToast('Đã lưu gợi ý & lời giải', 'Cập nhật hướng dẫn bài tập thành công.', 'success');
    } catch (err: unknown) {
      showToast('Lỗi lưu hướng dẫn', (err as Error)?.message || 'Không thể lưu', 'error');
    } finally {
      setIsSavingGuide(false);
    }
  };

  const approvedEnrollments = useMemo(
    () => enrollments.filter((e) => e.status === 'approved'),
    [enrollments]
  );
  const pendingEnrollments = useMemo(
    () => enrollments.filter((e) => e.status === 'pending'),
    [enrollments]
  );

  const handleCopyApprovedGmails = () => {
    const emails = approvedEnrollments
      .map((e) => (e.studentEmail || '').trim())
      .filter((em) => em.includes('@'));
    if (emails.length === 0) {
      showToast('Chưa có Gmail học viên', 'Chưa có học viên nào được duyệt có email hợp lệ.', 'warning');
      return;
    }
    navigator.clipboard.writeText(emails.join(', '));
    setCopiedGmails(true);
    window.setTimeout(() => setCopiedGmails(false), 2000);
    showToast(
      'Đã sao chép danh sách Gmail',
      `Đã copy ${emails.length} email học viên để bạn dán trực tiếp vào mục chia sẻ quyền xem video.`,
      'success'
    );
  };

  const handleAddStudentDirectly = async () => {
    if (!draft) return;
    const q = addStudentEmail.trim().toLowerCase();
    if (!q) return;
    const matched = allStudents.find(
      (s) =>
        (s.email || '').trim().toLowerCase() === q ||
        (s.username || '').trim().toLowerCase() === q
    );
    if (!matched) {
      showToast('Không tìm thấy tài khoản', `Chưa có tài khoản học sinh nào khớp "${addStudentEmail}".`, 'warning');
      return;
    }
    try {
      if (!courses.some((c) => c.id === draft.id)) {
        await handleSaveCourse(draft, true);
      }
      const saved = await courseService.upsertApprovedEnrollment({
        courseId: draft.id,
        userId: matched.id,
        studentEmail: matched.email || matched.username,
        studentName: matched.fullName || matched.email || matched.username,
        liveWeeks: draft.liveWeeksDefault || 6,
      });
      setEnrollments((prev) => {
        const rest = prev.filter((e) => e.userId !== saved.userId);
        return [saved, ...rest];
      });
      setAddStudentEmail('');
      showToast('Đã thêm học viên', `${saved.studentName} đã được mở khóa và cấp ${draft.liveWeeksDefault} tuần Live.`, 'success');
    } catch (err: unknown) {
      showToast('Không thể thêm học viên', (err as Error)?.message || 'Lỗi thao tác', 'error');
    }
  };

  const handleExtendLiveWeeks = async (enr: CourseEnrollment, weeks: number) => {
    const baseMs =
      enr.liveExpiresAt && Date.parse(enr.liveExpiresAt) > serverNowMs
        ? Date.parse(enr.liveExpiresAt)
        : serverNowMs;
    const nextIso = new Date(baseMs + weeks * 7 * 24 * 60 * 60 * 1000).toISOString();
    try {
      await courseService.updateEnrollmentLiveExpiry(enr.id, nextIso);
      setEnrollments((prev) =>
        prev.map((x) => (x.id === enr.id ? { ...x, liveExpiresAt: nextIso } : x))
      );
      showToast('Đã gia hạn Live', `Đã cộng thêm ${weeks} tuần cho ${enr.studentName || enr.studentEmail}.`, 'success');
    } catch (err: unknown) {
      showToast('Lỗi cập nhật hạn Live', (err as Error)?.message || 'Thao tác thất bại', 'error');
    }
  };

  // Danh sách bài học sinh đăng ký chữa Live
  const liveQueueItems = useMemo(() => {
    const enrollMap = new Map(enrollments.map((e) => [e.userId, e]));
    const cutoff = draft?.liveConfig?.cutoffHour ?? 16;

    return progressList
      .filter((p) => Boolean(p.liveRequestedAt) && !p.solvedAt)
      .map((p) => {
        const stu = enrollMap.get(p.userId);
        const prob = problemById.get(p.problemId);
        const reqMs = p.liveRequestedAt ? Date.parse(p.liveRequestedAt) : 0;
        const vnHour = Number.isFinite(reqMs)
          ? new Date(reqMs + 7 * 60 * 60 * 1000).getUTCHours()
          : 0;
        const afterCutoff = vnHour >= cutoff;
        return {
          progress: p,
          studentName: stu?.studentName || stu?.studentEmail || p.userId,
          studentEmail: stu?.studentEmail || '',
          problemCode: prob?.code || p.problemId,
          problemTitle: prob?.title || '',
          afterCutoff,
        };
      })
      .sort((a, b) => {
        const c = a.problemCode.localeCompare(b.problemCode);
        if (c !== 0) return c;
        return (Date.parse(a.progress.liveRequestedAt || '') || 0) -
          (Date.parse(b.progress.liveRequestedAt || '') || 0);
      });
  }, [progressList, enrollments, problemById, draft?.liveConfig?.cutoffHour]);

  if (!hasAccess) {
    return (
      <div
        className="border border-[#D9D2C3] bg-[#FFFDF8] p-10 text-center space-y-3"
        style={{ borderRadius: 4, fontFamily: "'Be Vietnam Pro', sans-serif" }}
      >
        <Lock className="w-8 h-8 text-[#B4281F] mx-auto" />
        <h2 className="text-[18px] font-bold text-[#1F1D1A]">
          Chưa được cấp quyền tạo Khóa học
        </h2>
        <p className="text-[13.5px] text-[#6B655C] max-w-md mx-auto">
          Tính năng Khóa học chỉ dành cho Giáo viên đã được Admin hệ thống cấp quyền. Vui lòng liên hệ Admin để bật quyền tại mục Quản lý giáo viên.
        </p>
      </div>
    );
  }

  // ============================================================================
  // MÀN HÌNH 1: DANH SÁCH KHÓA HỌC CỦA GIÁO VIÊN
  // ============================================================================
  if (!draft) {
    return (
      <div
        className="space-y-6 text-[#1F1D1A]"
        style={{ fontFamily: "'Be Vietnam Pro', sans-serif" }}
      >
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#D9D2C3] pb-4">
          <div>
            <h1 className="text-[24px] font-extrabold tracking-tight text-[#1F1D1A]">
              Khóa học tự học C++
            </h1>
            <p className="text-[13.5px] text-[#6B655C] mt-1">
              Quản lý lộ trình Chặng / Buổi, video bài giảng, gợi ý 3 bậc, lời giải sau AC và quyền chữa bài Live.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => void loadCourses()}
              className="px-3.5 py-2 border border-[#D9D2C3] bg-[#FFFDF8] hover:bg-[#F4F0E8] text-[13px] font-semibold text-[#1F1D1A] inline-flex items-center gap-1.5 cursor-pointer"
              style={{ borderRadius: 4 }}
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
              Làm mới
            </button>
            <button
              type="button"
              onClick={() => handleCreateCourse(true)}
              className="px-3.5 py-2 border border-[#1F1D1A] bg-[#FFFDF8] hover:bg-[#F4F0E8] text-[13px] font-semibold text-[#1F1D1A] cursor-pointer"
              style={{ borderRadius: 4 }}
            >
              Tạo nhanh mẫu Mức 1 (MG)
            </button>
            <button
              type="button"
              onClick={() => handleCreateCourse(false)}
              className="px-4 py-2 bg-[#B4281F] hover:bg-[#961F17] text-[#FFFDF8] text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
              style={{ borderRadius: 4 }}
            >
              <Plus className="w-4 h-4" />
              Tạo khóa học mới
            </button>
          </div>
        </div>

        {loadError && (
          <div className="border border-[#B4281F] bg-[#FFFDF8] p-4 text-[13.5px] text-[#B4281F]">
            <div className="font-bold">Chưa kết nối được dữ liệu Khóa học</div>
            <div className="mt-1">{loadError}</div>
          </div>
        )}

        {isLoading ? (
          <div className="border border-[#D9D2C3] bg-[#FFFDF8] p-10 text-center text-[14px] text-[#6B655C]">
            Đang tải danh sách khóa học...
          </div>
        ) : courses.length === 0 ? (
          <div className="border border-[#D9D2C3] bg-[#FFFDF8] p-12 text-center space-y-3">
            <BookOpen className="w-9 h-9 text-[#B4281F] mx-auto" />
            <div className="text-[16px] font-bold text-[#1F1D1A]">Chưa có khóa học nào</div>
            <p className="text-[13.5px] text-[#6B655C] max-w-md mx-auto">
              Bấm "Tạo nhanh mẫu Mức 1 (MG)" để khởi tạo sẵn khung 4 Chặng và Buổi 0 chuẩn lộ trình FAMINH, hoặc tạo khóa mới từ đầu.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4">
            {courses.map((c) => {
              const totalSessions = c.modules.reduce((acc, m) => acc + m.sessions.length, 0);
              const totalProbs = c.modules.reduce(
                (acc, m) => acc + m.sessions.reduce((sAcc, s) => sAcc + s.problemIds.length, 0),
                0
              );
              return (
                <div
                  key={c.id}
                  className="border border-[#D9D2C3] bg-[#FFFDF8] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  style={{ borderRadius: 4 }}
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="font-mono text-[12px] font-bold px-2 py-0.5 border border-[#D9D2C3] bg-[#F4F0E8] text-[#1F1D1A]">
                        {c.levelCode}
                      </span>
                      <h2 className="text-[17px] font-bold text-[#1F1D1A] truncate">{c.title}</h2>
                      <span
                        className={`text-[12px] font-bold px-2 py-0.5 border ${
                          c.isPublished
                            ? 'border-[#2F6B3F] text-[#2F6B3F] bg-[#FFFDF8]'
                            : 'border-[#D9D2C3] text-[#6B655C] bg-[#F4F0E8]'
                        }`}
                      >
                        {c.isPublished ? 'Đang mở cho HS' : 'Bản nháp'}
                      </span>
                    </div>
                    <div className="text-[13px] text-[#6B655C] flex flex-wrap gap-x-5 gap-y-1">
                      <span>
                        Học phí: <b className="text-[#B4281F]">{c.priceLabel}</b>
                        {c.originalPriceLabel && (
                          <span className="line-through ml-1.5">{c.originalPriceLabel}</span>
                        )}
                      </span>
                      <span>
                        {c.modules.length} chặng · {totalSessions} buổi · {totalProbs} bài tập
                      </span>
                      <span>Hạn Live mặc định: {c.liveWeeksDefault} tuần</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap shrink-0">
                    <button
                      type="button"
                      onClick={() => handleOpenCourse(c, 'setup')}
                      className="px-3 py-1.5 border border-[#D9D2C3] bg-[#FFFDF8] hover:bg-[#F4F0E8] text-[13px] font-semibold cursor-pointer"
                      style={{ borderRadius: 4 }}
                    >
                      Thiết lập
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenCourse(c, 'curriculum')}
                      className="px-3 py-1.5 border border-[#D9D2C3] bg-[#FFFDF8] hover:bg-[#F4F0E8] text-[13px] font-semibold cursor-pointer"
                      style={{ borderRadius: 4 }}
                    >
                      Chặng & Bài
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenCourse(c, 'students')}
                      className="px-3 py-1.5 border border-[#D9D2C3] bg-[#FFFDF8] hover:bg-[#F4F0E8] text-[13px] font-semibold cursor-pointer"
                      style={{ borderRadius: 4 }}
                    >
                      Học viên
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenCourse(c, 'live_zalo')}
                      className="px-3 py-1.5 bg-[#1F1D1A] hover:bg-[#33302B] text-[#FFFDF8] text-[13px] font-semibold cursor-pointer"
                      style={{ borderRadius: 4 }}
                    >
                      Live & Zalo
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteCourse(c)}
                      className="p-2 border border-[#D9D2C3] text-[#B4281F] hover:bg-[#F4F0E8] cursor-pointer"
                      style={{ borderRadius: 4 }}
                      title="Xóa khóa học"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // ============================================================================
  // MÀN HÌNH 2: QUẢN LÝ CHI TIẾT KHÓA HỌC (4 TAB)
  // ============================================================================
  return (
    <div
      className="space-y-5 text-[#1F1D1A]"
      style={{ fontFamily: "'Be Vietnam Pro', sans-serif" }}
    >
      {/* Header */}
      <div className="border border-[#D9D2C3] bg-[#FFFDF8] p-4 flex flex-col md:flex-row md:items-center justify-between gap-4" style={{ borderRadius: 4 }}>
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => {
              setDraft(null);
              void loadCourses();
            }}
            className="p-2 border border-[#D9D2C3] hover:bg-[#F4F0E8] text-[#1F1D1A] cursor-pointer shrink-0"
            style={{ borderRadius: 4 }}
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-[12px] font-bold px-2 py-0.5 border border-[#D9D2C3] bg-[#F4F0E8]">
                {draft.levelCode}
              </span>
              <h1 className="text-[19px] font-extrabold text-[#1F1D1A] truncate">{draft.title}</h1>
            </div>
            <p className="text-[12.5px] text-[#6B655C] mt-0.5">
              {draft.isPublished ? 'Đang hiển thị ở mục Khóa học của học sinh' : 'Bản nháp (chưa công bố)'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap shrink-0">
          <button
            type="button"
            disabled={isSaving}
            onClick={() => void handleSaveCourse({ ...draft, isPublished: !draft.isPublished })}
            className={`px-3.5 py-2 border text-[13px] font-semibold cursor-pointer ${
              draft.isPublished
                ? 'border-[#D69A1F] text-[#8C620B] bg-[#FFFDF8]'
                : 'border-[#2F6B3F] text-[#2F6B3F] bg-[#FFFDF8]'
            }`}
            style={{ borderRadius: 4 }}
          >
            {draft.isPublished ? 'Ẩn về Bản nháp' : 'Công bố khóa học'}
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={() => void handleSaveCourse()}
            className="px-4 py-2 bg-[#B4281F] hover:bg-[#961F17] text-[#FFFDF8] text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
            style={{ borderRadius: 4 }}
          >
            <Save className="w-4 h-4" />
            {isSaving ? 'Đang lưu...' : 'Lưu khóa học'}
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 border-b border-[#D9D2C3] overflow-x-auto">
        {(
          [
            { id: 'setup', label: '1. Thiết lập & Live' },
            { id: 'curriculum', label: `2. Chặng, Buổi & Bài (${allCourseProblemIds.length})` },
            { id: 'students', label: `3. Học viên (${approvedEnrollments.length})` },
            { id: 'live_zalo', label: `4. Chữa bài Live (${liveQueueItems.length}) & Zalo` },
          ] as Array<{ id: CourseEditorTab; label: string }>
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`px-4 py-2.5 text-[13.5px] font-semibold whitespace-nowrap border-b-2 cursor-pointer ${
              activeTab === t.id
                ? 'border-[#B4281F] text-[#B4281F] bg-[#FFFDF8]'
                : 'border-transparent text-[#6B655C] hover:text-[#1F1D1A]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: THIẾT LẬP & LIVE */}
      {activeTab === 'setup' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-6 border border-[#D9D2C3] bg-[#FFFDF8] p-5 space-y-4" style={{ borderRadius: 4 }}>
            <h2 className="text-[15.5px] font-bold text-[#1F1D1A]">Thông tin khóa học & Học phí</h2>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[12.5px] font-semibold mb-1">Mức độ</label>
                <select
                  value={draft.levelCode}
                  onChange={(e) => setDraft({ ...draft, levelCode: e.target.value as CourseLevelCode })}
                  className="w-full px-3 py-2 border border-[#D9D2C3] bg-[#FFFDF8] text-[13.5px]"
                  style={{ borderRadius: 4 }}
                >
                  {(['MG', 'CB', 'HG', 'OTHER'] as CourseLevelCode[]).map((lv) => (
                    <option key={lv} value={lv}>
                      {LEVEL_LABELS[lv]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[12.5px] font-semibold mb-1">Tên khóa học</label>
                <input
                  type="text"
                  value={draft.title}
                  onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                  className="w-full px-3 py-2 border border-[#D9D2C3] bg-[#FFFDF8] text-[13.5px]"
                  style={{ borderRadius: 4 }}
                />
              </div>
            </div>

            <div>
              <label className="block text-[12.5px] font-semibold mb-1">Tóm tắt ngắn</label>
              <input
                type="text"
                value={draft.subtitle}
                onChange={(e) => setDraft({ ...draft, subtitle: e.target.value })}
                placeholder="VD: 4 chặng · 36 bài · 6 tuần chữa bài trực tiếp"
                className="w-full px-3 py-2 border border-[#D9D2C3] bg-[#FFFDF8] text-[13.5px]"
                style={{ borderRadius: 4 }}
              />
            </div>

            <div>
              <label className="block text-[12.5px] font-semibold mb-1">Mô tả chi tiết</label>
              <textarea
                rows={3}
                value={draft.description}
                onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                className="w-full px-3 py-2 border border-[#D9D2C3] bg-[#FFFDF8] text-[13.5px]"
                style={{ borderRadius: 4 }}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[12.5px] font-semibold mb-1">Học phí hiện tại</label>
                <input
                  type="text"
                  value={draft.priceLabel}
                  onChange={(e) => setDraft({ ...draft, priceLabel: e.target.value })}
                  placeholder="299.000đ"
                  className="w-full px-3 py-2 border border-[#D9D2C3] bg-[#FFFDF8] text-[13.5px] font-mono font-bold"
                  style={{ borderRadius: 4 }}
                />
              </div>
              <div>
                <label className="block text-[12.5px] font-semibold mb-1">Giá gốc neo</label>
                <input
                  type="text"
                  value={draft.originalPriceLabel || ''}
                  onChange={(e) => setDraft({ ...draft, originalPriceLabel: e.target.value })}
                  placeholder="499.000đ"
                  className="w-full px-3 py-2 border border-[#D9D2C3] bg-[#FFFDF8] text-[13.5px] font-mono"
                  style={{ borderRadius: 4 }}
                />
              </div>
              <div>
                <label className="block text-[12.5px] font-semibold mb-1">Số tuần Live mặc định</label>
                <input
                  type="number"
                  min={1}
                  max={52}
                  value={draft.liveWeeksDefault}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      liveWeeksDefault: Math.max(1, parseInt(e.target.value || '6', 10) || 6),
                    })
                  }
                  className="w-full px-3 py-2 border border-[#D9D2C3] bg-[#FFFDF8] text-[13.5px] font-mono"
                  style={{ borderRadius: 4 }}
                />
              </div>
            </div>

            <div>
              <label className="block text-[12.5px] font-semibold mb-1">Ghi chú thanh toán</label>
              <input
                type="text"
                value={draft.paymentNote || ''}
                onChange={(e) => setDraft({ ...draft, paymentNote: e.target.value })}
                className="w-full px-3 py-2 border border-[#D9D2C3] bg-[#FFFDF8] text-[13.5px]"
                style={{ borderRadius: 4 }}
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[12.5px] font-semibold">Ảnh QR thanh toán (URL)</label>
                {paymentConfig.qrImageUrl && (
                  <button
                    type="button"
                    onClick={() => setDraft({ ...draft, paymentQrUrl: paymentConfig.qrImageUrl })}
                    className="text-[12px] font-semibold text-[#B4281F] hover:underline cursor-pointer bg-transparent border-none p-0"
                  >
                    Dùng QR chung của hệ thống
                  </button>
                )}
              </div>
              <input
                type="text"
                value={draft.paymentQrUrl || ''}
                onChange={(e) => setDraft({ ...draft, paymentQrUrl: e.target.value })}
                placeholder="https://..."
                className="w-full px-3 py-2 border border-[#D9D2C3] bg-[#FFFDF8] text-[13px] font-mono"
                style={{ borderRadius: 4 }}
              />
            </div>

            <div>
              <label className="block text-[12.5px] font-semibold mb-1">Gợi ý xếp lớp đầu vào</label>
              <input
                type="text"
                value={draft.placementNote || ''}
                onChange={(e) => setDraft({ ...draft, placementNote: e.target.value })}
                className="w-full px-3 py-2 border border-[#D9D2C3] bg-[#FFFDF8] text-[13.5px]"
                style={{ borderRadius: 4 }}
              />
            </div>
          </div>

          <div className="lg:col-span-6 border border-[#D9D2C3] bg-[#FFFDF8] p-5 space-y-4" style={{ borderRadius: 4 }}>
            <h2 className="text-[15.5px] font-bold text-[#1F1D1A]">
              Lịch chữa bài Live (Google Meet / Facebook Live)
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[12.5px] font-semibold mb-1">Nền tảng Live</label>
                <select
                  value={draft.liveConfig.platform}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      liveConfig: {
                        ...draft.liveConfig,
                        platform: e.target.value === 'facebook' ? 'facebook' : 'meet',
                      },
                    })
                  }
                  className="w-full px-3 py-2 border border-[#D9D2C3] bg-[#FFFDF8] text-[13.5px]"
                  style={{ borderRadius: 4 }}
                >
                  <option value="meet">Google Meet</option>
                  <option value="facebook">Facebook Live (Nhóm kín)</option>
                </select>
              </div>
              <div>
                <label className="block text-[12.5px] font-semibold mb-1">Giờ chốt bài (giờ VN)</label>
                <input
                  type="number"
                  min={0}
                  max={23}
                  value={draft.liveConfig.cutoffHour}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      liveConfig: {
                        ...draft.liveConfig,
                        cutoffHour: Math.max(0, Math.min(23, parseInt(e.target.value || '16', 10) || 16)),
                      },
                    })
                  }
                  className="w-full px-3 py-2 border border-[#D9D2C3] bg-[#FFFDF8] text-[13.5px] font-mono"
                  style={{ borderRadius: 4 }}
                />
              </div>
            </div>

            <div>
              <label className="block text-[12.5px] font-semibold mb-1">Lịch live hàng tuần</label>
              <input
                type="text"
                value={draft.liveConfig.scheduleText}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    liveConfig: { ...draft.liveConfig, scheduleText: e.target.value },
                  })
                }
                placeholder="VD: Tối Chủ nhật (20:00 – 21:15)"
                className="w-full px-3 py-2 border border-[#D9D2C3] bg-[#FFFDF8] text-[13.5px]"
                style={{ borderRadius: 4 }}
              />
            </div>

            <div>
              <label className="block text-[12.5px] font-semibold mb-1">
                Đường dẫn phòng Live (chỉ hiện cho học viên còn hạn Live)
              </label>
              <input
                type="text"
                value={draft.liveConfig.meetingUrl}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    liveConfig: { ...draft.liveConfig, meetingUrl: e.target.value },
                  })
                }
                placeholder="https://meet.google.com/... hoặc link nhóm Facebook"
                className="w-full px-3 py-2 border border-[#D9D2C3] bg-[#FFFDF8] text-[13px] font-mono"
                style={{ borderRadius: 4 }}
              />
            </div>

            <div className="pt-3 border-t border-[#D9D2C3] space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-[14px] font-bold text-[#1F1D1A]">
                  Bản ghi các buổi chữa bài Live
                </h3>
                <button
                  type="button"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      liveConfig: {
                        ...draft.liveConfig,
                        recordings: [
                          ...draft.liveConfig.recordings,
                          {
                            id: `rec_${Date.now().toString(36)}`,
                            title: `Buổi chữa bài #${draft.liveConfig.recordings.length + 1}`,
                            dateLabel: '',
                            videoUrl: '',
                          },
                        ],
                      },
                    })
                  }
                  className="px-2.5 py-1 border border-[#D9D2C3] bg-[#F4F0E8] hover:bg-[#EAE3D5] text-[12px] font-semibold cursor-pointer"
                  style={{ borderRadius: 4 }}
                >
                  + Thêm bản ghi
                </button>
              </div>

              {draft.liveConfig.recordings.length === 0 ? (
                <p className="text-[12.5px] text-[#6B655C]">
                  Chưa có bản ghi buổi chữa bài nào. Sau mỗi buổi live, dán link Drive hoặc YouTube tại đây để học viên xem lại.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {draft.liveConfig.recordings.map((rec, rIdx) => (
                    <div
                      key={rec.id}
                      className="p-3 border border-[#D9D2C3] bg-[#F4F0E8] space-y-2"
                      style={{ borderRadius: 4 }}
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={rec.title}
                          onChange={(e) => {
                            const next = [...draft.liveConfig.recordings];
                            next[rIdx] = { ...rec, title: e.target.value };
                            setDraft({ ...draft, liveConfig: { ...draft.liveConfig, recordings: next } });
                          }}
                          placeholder="Tiêu đề bản ghi"
                          className="flex-1 px-2.5 py-1.5 border border-[#D9D2C3] bg-[#FFFDF8] text-[13px]"
                        />
                        <input
                          type="text"
                          value={rec.dateLabel}
                          onChange={(e) => {
                            const next = [...draft.liveConfig.recordings];
                            next[rIdx] = { ...rec, dateLabel: e.target.value };
                            setDraft({ ...draft, liveConfig: { ...draft.liveConfig, recordings: next } });
                          }}
                          placeholder="Ngày (vd 20/12)"
                          className="w-28 px-2.5 py-1.5 border border-[#D9D2C3] bg-[#FFFDF8] text-[13px]"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const next = draft.liveConfig.recordings.filter((_, i) => i !== rIdx);
                            setDraft({ ...draft, liveConfig: { ...draft.liveConfig, recordings: next } });
                          }}
                          className="p-1.5 text-[#B4281F] hover:bg-[#FFFDF8] cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <input
                        type="text"
                        value={rec.videoUrl}
                        onChange={(e) => {
                          const next = [...draft.liveConfig.recordings];
                          next[rIdx] = { ...rec, videoUrl: e.target.value };
                          setDraft({ ...draft, liveConfig: { ...draft.liveConfig, recordings: next } });
                        }}
                        placeholder="Dán link video Google Drive hoặc YouTube"
                        className="w-full px-2.5 py-1.5 border border-[#D9D2C3] bg-[#FFFDF8] text-[12.5px] font-mono"
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: CHẶNG, BUỔI & BÀI TẬP */}
      {activeTab === 'curriculum' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between border border-[#D9D2C3] bg-[#FFFDF8] p-4" style={{ borderRadius: 4 }}>
            <div className="text-[13px] text-[#6B655C]">
              Dán link video từ Google Drive hoặc YouTube cho từng buổi. Trên giao diện học sinh, trình phát sẽ tự ẩn hoàn toàn nguồn lưu trữ.
            </div>
            <button
              type="button"
              onClick={() =>
                setDraft({
                  ...draft,
                  modules: [
                    ...draft.modules,
                    {
                      id: `mod_${Date.now().toString(36)}`,
                      order: draft.modules.length + 1,
                      title: `Chặng ${draft.modules.length + 1}`,
                      summary: '',
                      sessions: [],
                    },
                  ],
                })
              }
              className="px-3.5 py-2 bg-[#1F1D1A] hover:bg-[#33302B] text-[#FFFDF8] text-[13px] font-semibold shrink-0 cursor-pointer"
              style={{ borderRadius: 4 }}
            >
              + Thêm Chặng
            </button>
          </div>

          {draft.modules.map((mod, mIdx) => (
            <div
              key={mod.id}
              className="border border-[#D9D2C3] bg-[#FFFDF8] p-5 space-y-4"
              style={{ borderRadius: 4 }}
            >
              <div className="flex flex-col sm:flex-row sm:items-center gap-3 pb-3 border-b border-[#D9D2C3]">
                <input
                  type="text"
                  value={mod.title}
                  onChange={(e) => {
                    const next = [...draft.modules];
                    next[mIdx] = { ...mod, title: e.target.value };
                    setDraft({ ...draft, modules: next });
                  }}
                  className="flex-1 px-3 py-1.5 border border-[#D9D2C3] bg-[#FFFDF8] text-[15px] font-bold"
                />
                <input
                  type="text"
                  value={mod.summary || ''}
                  onChange={(e) => {
                    const next = [...draft.modules];
                    next[mIdx] = { ...mod, summary: e.target.value };
                    setDraft({ ...draft, modules: next });
                  }}
                  placeholder="Mô tả ngắn chặng..."
                  className="flex-1 px-3 py-1.5 border border-[#D9D2C3] bg-[#FFFDF8] text-[13px]"
                />
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const next = [...draft.modules];
                      const newSess: CourseSession = {
                        id: `sess_${Date.now().toString(36)}_${mod.sessions.length + 1}`,
                        order: mod.sessions.length + 1,
                        title: `Buổi ${mod.sessions.length + 1}`,
                        videoUrl: '',
                        videoTitle: '',
                        problemIds: [],
                      };
                      next[mIdx] = { ...mod, sessions: [...mod.sessions, newSess] };
                      setDraft({ ...draft, modules: next });
                    }}
                    className="px-3 py-1.5 border border-[#D9D2C3] bg-[#F4F0E8] hover:bg-[#EAE3D5] text-[12.5px] font-semibold cursor-pointer"
                  >
                    + Thêm Buổi
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next = draft.modules.filter((_, i) => i !== mIdx);
                      setDraft({ ...draft, modules: next });
                    }}
                    className="p-1.5 border border-[#D9D2C3] text-[#B4281F] hover:bg-[#F4F0E8] cursor-pointer"
                    title="Xóa Chặng"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {mod.sessions.length === 0 ? (
                <div className="text-[13px] text-[#6B655C]">Chưa có buổi học nào trong chặng này.</div>
              ) : (
                <div className="space-y-3">
                  {mod.sessions.map((sess, sIdx) => {
                    const parsedVideo = parseCleanVideoSource(sess.videoUrl);
                    return (
                      <div
                        key={sess.id}
                        className="border border-[#D9D2C3] bg-[#F4F0E8] p-4 space-y-3"
                        style={{ borderRadius: 4 }}
                      >
                        <div className="flex flex-col md:flex-row md:items-center gap-2.5">
                          <input
                            type="text"
                            value={sess.title}
                            onChange={(e) => {
                              const nextMods = [...draft.modules];
                              const nextSess = [...mod.sessions];
                              nextSess[sIdx] = { ...sess, title: e.target.value };
                              nextMods[mIdx] = { ...mod, sessions: nextSess };
                              setDraft({ ...draft, modules: nextMods });
                            }}
                            placeholder="Tên buổi học"
                            className="flex-1 px-3 py-1.5 border border-[#D9D2C3] bg-[#FFFDF8] text-[13.5px] font-bold"
                          />
                          <input
                            type="text"
                            value={sess.videoTitle || ''}
                            onChange={(e) => {
                              const nextMods = [...draft.modules];
                              const nextSess = [...mod.sessions];
                              nextSess[sIdx] = { ...sess, videoTitle: e.target.value };
                              nextMods[mIdx] = { ...mod, sessions: nextSess };
                              setDraft({ ...draft, modules: nextMods });
                            }}
                            placeholder="Tiêu đề hiển thị trên video"
                            className="flex-1 px-3 py-1.5 border border-[#D9D2C3] bg-[#FFFDF8] text-[13px]"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const nextMods = [...draft.modules];
                              nextMods[mIdx] = {
                                ...mod,
                                sessions: mod.sessions.filter((_, i) => i !== sIdx),
                              };
                              setDraft({ ...draft, modules: nextMods });
                            }}
                            className="p-1.5 border border-[#D9D2C3] bg-[#FFFDF8] text-[#B4281F] cursor-pointer self-end md:self-auto"
                            title="Xóa buổi"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                          <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[#1F1D1A] shrink-0">
                            <Video className="w-4 h-4 text-[#B4281F]" />
                            Link bài giảng:
                          </div>
                          <input
                            type="text"
                            value={sess.videoUrl || ''}
                            onChange={(e) => {
                              const nextMods = [...draft.modules];
                              const nextSess = [...mod.sessions];
                              nextSess[sIdx] = { ...sess, videoUrl: e.target.value };
                              nextMods[mIdx] = { ...mod, sessions: nextSess };
                              setDraft({ ...draft, modules: nextMods });
                            }}
                            placeholder="Dán link Google Drive hoặc YouTube Unlisted"
                            className="flex-1 px-3 py-1.5 border border-[#D9D2C3] bg-[#FFFDF8] text-[12.5px] font-mono"
                          />
                          {sess.videoUrl && (
                            <span
                              className={`text-[11.5px] font-semibold px-2 py-1 border shrink-0 ${
                                parsedVideo
                                  ? 'border-[#2F6B3F] text-[#2F6B3F] bg-[#FFFDF8]'
                                  : 'border-[#B4281F] text-[#B4281F] bg-[#FFFDF8]'
                              }`}
                            >
                              {parsedVideo
                                ? parsedVideo.provider === 'drive'
                                  ? 'Nhận diện: Drive (HS không thấy nguồn)'
                                  : parsedVideo.provider === 'youtube'
                                  ? 'Nhận diện: Video nhúng (HS không thấy nguồn)'
                                  : 'Liên kết hợp lệ'
                                : 'Link chưa đúng định dạng'}
                            </span>
                          )}
                        </div>

                        {/* Danh sách bài tập của buổi */}
                        <div className="space-y-2 pt-1">
                          <div className="flex items-center justify-between">
                            <span className="text-[12.5px] font-bold text-[#6B655C]">
                              Bài tập thực hành ({sess.problemIds.length})
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setProblemSearch('');
                                setPickingSession({ moduleId: mod.id, sessionId: sess.id });
                              }}
                              className="px-2.5 py-1 border border-[#1F1D1A] bg-[#FFFDF8] hover:bg-[#1F1D1A] hover:text-[#FFFDF8] text-[12px] font-semibold cursor-pointer"
                            >
                              + Gắn bài từ Kho bài
                            </button>
                          </div>

                          {sess.problemIds.length > 0 && (
                            <div className="border border-[#D9D2C3] bg-[#FFFDF8] divide-y divide-[#E7E1D4]">
                              {sess.problemIds.map((pid) => {
                                const prob = problemById.get(pid);
                                const g = guidesMap[pid];
                                const hasGuide = Boolean(
                                  g && (g.hint1 || g.hint2 || g.hint3 || g.solutionMarkdown || g.testNotes.length > 0)
                                );
                                return (
                                  <div
                                    key={pid}
                                    className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[13px]"
                                  >
                                    <div className="flex items-center gap-2 min-w-0">
                                      <span className="font-mono font-bold text-[#1F1D1A]">
                                        {prob
                                          ? formatProblemDisplayCode(prob, topics, { duplicateCodes })
                                          : pid}
                                      </span>
                                      <span className="text-[#6B655C] truncate">
                                        {prob?.title || 'Không tìm thấy trong kho bài'}
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0">
                                      <button
                                        type="button"
                                        onClick={() => handleOpenGuideModal(pid)}
                                        className={`px-2.5 py-1 border text-[12px] font-semibold cursor-pointer ${
                                          hasGuide
                                            ? 'border-[#2F6B3F] text-[#2F6B3F] bg-[#FFFDF8]'
                                            : 'border-[#D9D2C3] text-[#1F1D1A] bg-[#F4F0E8]'
                                        }`}
                                      >
                                        {hasGuide ? 'Sửa Gợi ý & Lời giải' : 'Thêm Gợi ý & Lời giải'}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const nextMods = [...draft.modules];
                                          const nextSess = [...mod.sessions];
                                          nextSess[sIdx] = {
                                            ...sess,
                                            problemIds: sess.problemIds.filter((id) => id !== pid),
                                          };
                                          nextMods[mIdx] = { ...mod, sessions: nextSess };
                                          setDraft({ ...draft, modules: nextMods });
                                        }}
                                        className="text-[12px] font-semibold text-[#B4281F] hover:underline cursor-pointer bg-transparent border-none p-1"
                                      >
                                        Gỡ
                                      </button>
                                    </div>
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
          ))}
        </div>
      )}

      {/* TAB 3: HỌC VIÊN & HẠN LIVE */}
      {activeTab === 'students' && (
        <div className="space-y-5">
          {pendingEnrollments.length > 0 && (
            <div className="border border-[#D69A1F] bg-[#FFFDF8] p-5 space-y-3" style={{ borderRadius: 4 }}>
              <h2 className="text-[15.5px] font-bold text-[#1F1D1A]">
                Đăng ký chờ duyệt ({pendingEnrollments.length})
              </h2>
              <div className="divide-y divide-[#E7E1D4] border-t border-[#D9D2C3]">
                {pendingEnrollments.map((enr) => (
                  <div
                    key={enr.id}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[13.5px]"
                  >
                    <div>
                      <div className="font-bold text-[#1F1D1A]">
                        {enr.studentName || enr.studentEmail || enr.userId}
                      </div>
                      <div className="text-[12.5px] text-[#6B655C] font-mono">
                        Gmail: {enr.studentEmail || '—'} · Zalo PH: {enr.parentZalo || '—'}
                      </div>
                      {enr.transferNote && (
                        <div className="text-[12.5px] text-[#1F1D1A] mt-0.5">
                          Ghi chú CK: {enr.transferNote}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={async () => {
                          await courseService.updateEnrollmentStatus(
                            enr.id,
                            'approved',
                            draft.liveWeeksDefault || 6
                          );
                          await loadCourseExtras(draft.id);
                          showToast(
                            'Đã duyệt học viên',
                            `Đã mở khóa học & cấp ${draft.liveWeeksDefault} tuần Live cho ${enr.studentName || enr.studentEmail}.`,
                            'success'
                          );
                        }}
                        className="px-3 py-1.5 bg-[#2F6B3F] text-[#FFFDF8] text-[12.5px] font-bold cursor-pointer"
                      >
                        Duyệt & cấp {draft.liveWeeksDefault} tuần Live
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await courseService.updateEnrollmentStatus(enr.id, 'rejected');
                          await loadCourseExtras(draft.id);
                        }}
                        className="px-3 py-1.5 border border-[#D9D2C3] text-[#B4281F] text-[12.5px] font-semibold cursor-pointer"
                      >
                        Từ chối
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="border border-[#D9D2C3] bg-[#FFFDF8] p-5 space-y-4" style={{ borderRadius: 4 }}>
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-[#D9D2C3]">
              <div>
                <h2 className="text-[15.5px] font-bold text-[#1F1D1A] flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#B4281F]" />
                  Danh sách học viên đã tham gia ({approvedEnrollments.length})
                </h2>
                <p className="text-[12.5px] text-[#6B655C] mt-0.5">
                  Sao chép nhanh danh sách Gmail để cấp quyền xem thư mục/video Drive cho học viên.
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopyApprovedGmails}
                className="px-3.5 py-2 border border-[#1F1D1A] bg-[#F4F0E8] hover:bg-[#EAE3D5] text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer self-start"
                style={{ borderRadius: 4 }}
              >
                {copiedGmails ? <Check className="w-4 h-4 text-[#2F6B3F]" /> : <Copy className="w-4 h-4" />}
                {copiedGmails ? 'Đã chép Gmail' : 'Sao chép Gmail học viên'}
              </button>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={addStudentEmail}
                onChange={(e) => setAddStudentEmail(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleAddStudentDirectly();
                }}
                placeholder="Nhập Gmail tài khoản học sinh để thêm thẳng vào khóa..."
                className="flex-1 px-3 py-2 border border-[#D9D2C3] bg-[#FFFDF8] text-[13.5px]"
              />
              <button
                type="button"
                onClick={() => void handleAddStudentDirectly()}
                className="px-4 py-2 bg-[#1F1D1A] hover:bg-[#33302B] text-[#FFFDF8] text-[13px] font-semibold cursor-pointer"
              >
                Thêm học viên
              </button>
            </div>

            <div className="overflow-x-auto border border-[#D9D2C3]">
              <table className="w-full text-left border-collapse text-[13px]">
                <thead>
                  <tr className="bg-[#F4F0E8] border-b border-[#D9D2C3] text-[#6B655C] text-[12px] uppercase">
                    <th className="py-2.5 px-3">Học viên</th>
                    <th className="py-2.5 px-3">Gmail</th>
                    <th className="py-2.5 px-3">Hạn quyền Live (6 tuần)</th>
                    <th className="py-2.5 px-3">Trạng thái Live</th>
                    <th className="py-2.5 px-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7E1D4]">
                  {isLoadingStudents ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-[#6B655C]">
                        Đang tải danh sách học viên...
                      </td>
                    </tr>
                  ) : approvedEnrollments.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-[#6B655C]">
                        Chưa có học viên nào được duyệt vào khóa học này.
                      </td>
                    </tr>
                  ) : (
                    approvedEnrollments.map((enr) => {
                      const liveActive = isLiveAccessActive(enr.liveExpiresAt, serverNowMs);
                      return (
                        <tr key={enr.id}>
                          <td className="py-2.5 px-3 font-bold text-[#1F1D1A]">
                            {enr.studentName || 'Học viên'}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-[#6B655C]">
                            {enr.studentEmail || '—'}
                          </td>
                          <td className="py-2.5 px-3">
                            <input
                              type="date"
                              value={toVnDateStr(enr.liveExpiresAt)}
                              onChange={async (e) => {
                                const val = e.target.value;
                                const nextIso = val ? `${val}T23:59:59+07:00` : null;
                                await courseService.updateEnrollmentLiveExpiry(enr.id, nextIso);
                                setEnrollments((prev) =>
                                  prev.map((x) =>
                                    x.id === enr.id ? { ...x, liveExpiresAt: nextIso } : x
                                  )
                                );
                              }}
                              className="px-2 py-1 border border-[#D9D2C3] bg-[#FFFDF8] font-mono text-[12.5px]"
                            />
                          </td>
                          <td className="py-2.5 px-3">
                            {liveActive ? (
                              <span className="text-[#2F6B3F] font-semibold">Còn hạn Live</span>
                            ) : (
                              <span className="text-[#6B655C]">Hết hạn Live (vẫn xem video)</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right space-x-2 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => void handleExtendLiveWeeks(enr, 2)}
                              className="text-[12px] font-semibold text-[#1F1D1A] hover:underline cursor-pointer bg-transparent border-none"
                            >
                              +2 tuần
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleExtendLiveWeeks(enr, 6)}
                              className="text-[12px] font-semibold text-[#2F6B3F] hover:underline cursor-pointer bg-transparent border-none"
                            >
                              +6 tuần
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await courseService.removeCourseEnrollment(enr.id);
                                setEnrollments((prev) => prev.filter((x) => x.id !== enr.id));
                              }}
                              className="text-[12px] font-semibold text-[#B4281F] hover:underline cursor-pointer bg-transparent border-none"
                            >
                              Xóa
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: CHỮA BÀI LIVE & BÁO CÁO ZALO */}
      {activeTab === 'live_zalo' && (
        <div className="space-y-5">
          {/* Danh sách bài đăng ký chữa Live */}
          <div className="border border-[#D9D2C3] bg-[#FFFDF8] p-5 space-y-4" style={{ borderRadius: 4 }}>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#D9D2C3]">
              <div>
                <h2 className="text-[15.5px] font-bold text-[#1F1D1A]">
                  Danh sách bài chốt chữa Live (Hạn chốt {draft.liveConfig.cutoffHour}:00)
                </h2>
                <p className="text-[12.5px] text-[#6B655C]">
                  Chỉ hiển thị các bài học viên đã mở xem video và đã nộp sai tối thiểu 3 lần.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void loadCourseExtras(draft.id)}
                className="px-3 py-1.5 border border-[#D9D2C3] bg-[#F4F0E8] text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer self-start"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Cập nhật
              </button>
            </div>

            {liveQueueItems.length === 0 ? (
              <div className="py-6 text-center text-[13.5px] text-[#6B655C]">
                Chưa có học viên nào đăng ký bài chữa trong buổi Live sắp tới.
              </div>
            ) : (
              <div className="overflow-x-auto border border-[#D9D2C3]">
                <table className="w-full text-left border-collapse text-[13px]">
                  <thead>
                    <tr className="bg-[#F4F0E8] border-b border-[#D9D2C3] text-[#6B655C] text-[12px] uppercase">
                      <th className="py-2.5 px-3">Mã bài</th>
                      <th className="py-2.5 px-3">Học viên</th>
                      <th className="py-2.5 px-3">Số lần sai</th>
                      <th className="py-2.5 px-3">Ghi chú học viên</th>
                      <th className="py-2.5 px-3">Gửi lúc</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E7E1D4]">
                    {liveQueueItems.map((item) => (
                      <tr key={item.progress.id}>
                        <td className="py-2.5 px-3 font-mono font-bold text-[#B4281F]">
                          {item.problemCode}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-[#1F1D1A]">{item.studentName}</div>
                          {item.studentEmail && (
                            <div className="text-[11.5px] font-mono text-[#6B655C]">
                              {item.studentEmail}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-mono font-bold">
                          {item.progress.wrongAttempts} lần
                        </td>
                        <td className="py-2.5 px-3 text-[#1F1D1A]">
                          {item.progress.liveRequestNote || '—'}
                        </td>
                        <td className="py-2.5 px-3 text-[12px]">
                          <div>{formatVnDateTime(item.progress.liveRequestedAt)}</div>
                          {item.afterCutoff && (
                            <div className="text-[#8C620B] font-semibold">
                              Sau {draft.liveConfig.cutoffHour}:00 (đẩy buổi sau)
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Báo cáo tiến độ hàng tuần gửi Zalo phụ huynh */}
          <div className="border border-[#D9D2C3] bg-[#FFFDF8] p-5 space-y-4" style={{ borderRadius: 4 }}>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#D9D2C3]">
              <div>
                <h2 className="text-[15.5px] font-bold text-[#1F1D1A] flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-[#2F6B3F]" />
                  Báo cáo tiến độ tuần gửi Zalo phụ huynh
                </h2>
                <p className="text-[12.5px] text-[#6B655C]">
                  Quy ước "Học đều": hoàn thành ít nhất 3 buổi học/tuần.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <label className="text-[12.5px] font-semibold">Nhãn tuần:</label>
                <input
                  type="text"
                  value={weekLabel}
                  onChange={(e) => setWeekLabel(e.target.value)}
                  className="w-32 px-2.5 py-1.5 border border-[#D9D2C3] bg-[#FFFDF8] text-[13px]"
                />
              </div>
            </div>

            <div className="overflow-x-auto border border-[#D9D2C3]">
              <table className="w-full text-left border-collapse text-[13px]">
                <thead>
                  <tr className="bg-[#F4F0E8] border-b border-[#D9D2C3] text-[#6B655C] text-[12px] uppercase">
                    <th className="py-2.5 px-3">Học viên</th>
                    <th className="py-2.5 px-3">Số bài AC</th>
                    <th className="py-2.5 px-3">Buổi đạt trong khóa</th>
                    <th className="py-2.5 px-3">Đánh giá nhịp học</th>
                    <th className="py-2.5 px-3 text-right">Xuất Zalo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7E1D4]">
                  {approvedEnrollments.map((enr) => {
                    const stuProgs = progressList.filter((p) => p.userId === enr.userId);
                    const solvedSet = new Set(stuProgs.filter((p) => Boolean(p.solvedAt)).map((p) => p.problemId));
                    let completedSessions = 0;
                    for (const mod of draft.modules) {
                      for (const sess of mod.sessions) {
                        if (
                          sess.problemIds.length > 0 &&
                          sess.problemIds.every((pid) => solvedSet.has(pid))
                        ) {
                          completedSessions++;
                        }
                      }
                    }
                    const liveActive = isLiveAccessActive(enr.liveExpiresAt, serverNowMs);
                    const reportText = buildWeeklyZaloReport({
                      courseTitle: draft.title,
                      studentName: enr.studentName || enr.studentEmail || enr.userId,
                      weekLabel,
                      completedSessionsInWeek: completedSessions,
                      targetSessionsPerWeek: 3,
                      solvedCount: solvedSet.size,
                      totalProblems: allCourseProblemIds.length,
                      liveActive,
                    });
                    return (
                      <tr key={enr.id}>
                        <td className="py-2.5 px-3">
                          <div className="font-bold text-[#1F1D1A]">{enr.studentName || enr.studentEmail}</div>
                          <div className="text-[11.5px] font-mono text-[#6B655C]">
                            Zalo PH: {enr.parentZalo || 'Chưa nhập'}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-mono font-bold">
                          {solvedSet.size} / {allCourseProblemIds.length}
                        </td>
                        <td className="py-2.5 px-3 font-mono">{completedSessions} buổi</td>
                        <td className="py-2.5 px-3">
                          {completedSessions >= 3 ? (
                            <span className="font-semibold text-[#2F6B3F]">Học đều</span>
                          ) : (
                            <span className="text-[#8C620B]">Cần nhắc nhịp</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard.writeText(reportText);
                              setCopiedReportUserId(enr.userId);
                              window.setTimeout(() => setCopiedReportUserId(null), 2000);
                            }}
                            className="px-3 py-1 border border-[#D9D2C3] bg-[#F4F0E8] hover:bg-[#EAE3D5] text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            {copiedReportUserId === enr.userId ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-[#2F6B3F]" /> Đã chép
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" /> Sao chép Zalo
                              </>
                            )}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* MODAL CHỌN BÀI TẬP TỪ KHO BÀI GẮN VÀO BUỔI */}
      {pickingSession && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setPickingSession(null);
          }}
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
        >
          <div className="bg-[#FFFDF8] border border-[#D9D2C3] max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden" style={{ borderRadius: 4 }}>
            <div className="px-5 py-4 border-b border-[#D9D2C3] flex items-center justify-between">
              <h3 className="text-[16px] font-bold text-[#1F1D1A]">Chọn bài tập từ Kho bài</h3>
              <button
                type="button"
                onClick={() => setPickingSession(null)}
                className="p-1 text-[#6B655C] hover:text-[#1F1D1A] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 border-b border-[#D9D2C3]">
              <div className="relative">
                <Search className="w-4 h-4 text-[#6B655C] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={problemSearch}
                  onChange={(e) => setProblemSearch(e.target.value)}
                  placeholder="Tìm theo mã bài hoặc tên bài..."
                  className="w-full pl-9 pr-3 py-2 border border-[#D9D2C3] bg-[#FFFDF8] text-[13.5px]"
                />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-[#E7E1D4]">
              {filteredPickerProblems.map((prob) => {
                const mod = draft.modules.find((m) => m.id === pickingSession.moduleId);
                const sess = mod?.sessions.find((s) => s.id === pickingSession.sessionId);
                const attached = Boolean(sess?.problemIds.includes(prob.id));
                return (
                  <div
                    key={prob.id}
                    className="px-5 py-3 flex items-center justify-between gap-3 text-[13.5px] hover:bg-[#F4F0E8]"
                  >
                    <div className="min-w-0">
                      <span className="font-mono font-bold text-[#1F1D1A]">
                        {formatProblemDisplayCode(prob, topics, { duplicateCodes })}
                      </span>
                      <span className="text-[#6B655C] ml-2">{prob.title}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const nextMods = draft.modules.map((m) => {
                          if (m.id !== pickingSession.moduleId) return m;
                          return {
                            ...m,
                            sessions: m.sessions.map((s) => {
                              if (s.id !== pickingSession.sessionId) return s;
                              const nextIds = attached
                                ? s.problemIds.filter((id) => id !== prob.id)
                                : [...s.problemIds, prob.id];
                              return { ...s, problemIds: nextIds };
                            }),
                          };
                        });
                        setDraft({ ...draft, modules: nextMods });
                      }}
                      className={`px-3 py-1 border text-[12.5px] font-semibold cursor-pointer shrink-0 ${
                        attached
                          ? 'border-[#2F6B3F] text-[#2F6B3F] bg-[#FFFDF8]'
                          : 'border-[#1F1D1A] bg-[#1F1D1A] text-[#FFFDF8]'
                      }`}
                    >
                      {attached ? 'Đã gắn (Bấm gỡ)' : 'Gắn vào buổi'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* MODAL SOẠN GỢI Ý 3 BẬC, LỜI GIẢI SAU AC & GHI CHÚ THEO TEST */}
      {editingGuideProblemId && guideDraft && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget && !isSavingGuide) {
              setEditingGuideProblemId(null);
              setGuideDraft(null);
            }
          }}
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
        >
          <div className="bg-[#FFFDF8] border border-[#D9D2C3] max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden" style={{ borderRadius: 4 }}>
            <div className="px-5 py-4 border-b border-[#D9D2C3] flex items-center justify-between">
              <h3 className="text-[16px] font-bold text-[#1F1D1A]">
                Gợi ý 3 bậc & Lời giải ·{' '}
                <span className="font-mono text-[#B4281F]">
                  {problemById.get(editingGuideProblemId)?.code || editingGuideProblemId}
                </span>
              </h3>
              <button
                type="button"
                onClick={() => {
                  setEditingGuideProblemId(null);
                  setGuideDraft(null);
                }}
                className="p-1 text-[#6B655C] hover:text-[#1F1D1A] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              <div>
                <label className="block text-[12.5px] font-bold mb-1">
                  Gợi ý bậc 1 (Mở sau 3 lần nộp sai hoặc sau 24 giờ)
                </label>
                <textarea
                  rows={2}
                  value={guideDraft.hint1}
                  onChange={(e) => setGuideDraft({ ...guideDraft, hint1: e.target.value })}
                  className="w-full px-3 py-2 border border-[#D9D2C3] bg-[#FFFDF8] text-[13px]"
                />
              </div>

              <div>
                <label className="block text-[12.5px] font-bold mb-1">
                  Gợi ý bậc 2 (Mở sau 6 lần nộp sai hoặc sau 24 giờ)
                </label>
                <textarea
                  rows={2}
                  value={guideDraft.hint2}
                  onChange={(e) => setGuideDraft({ ...guideDraft, hint2: e.target.value })}
                  className="w-full px-3 py-2 border border-[#D9D2C3] bg-[#FFFDF8] text-[13px]"
                />
              </div>

              <div>
                <label className="block text-[12.5px] font-bold mb-1">
                  Gợi ý bậc 3 (Mở sau 10 lần nộp sai hoặc sau 24 giờ)
                </label>
                <textarea
                  rows={2}
                  value={guideDraft.hint3}
                  onChange={(e) => setGuideDraft({ ...guideDraft, hint3: e.target.value })}
                  className="w-full px-3 py-2 border border-[#D9D2C3] bg-[#FFFDF8] text-[13px]"
                />
              </div>

              <div>
                <label className="block text-[12.5px] font-bold mb-1">
                  Lời giải chi tiết (Chỉ tự mở sau khi học sinh đạt AC)
                </label>
                <textarea
                  rows={5}
                  value={guideDraft.solutionMarkdown}
                  onChange={(e) =>
                    setGuideDraft({ ...guideDraft, solutionMarkdown: e.target.value })
                  }
                  placeholder="Phân tích thuật toán, độ phức tạp và mã nguồn tham khảo (hỗ trợ Markdown + LaTeX)..."
                  className="w-full px-3 py-2 border border-[#D9D2C3] bg-[#FFFDF8] text-[13px] font-mono"
                />
              </div>

              <div className="space-y-2 pt-2 border-t border-[#D9D2C3]">
                <div className="flex items-center justify-between">
                  <label className="text-[12.5px] font-bold">Ghi chú giáo viên theo từng Test</label>
                  <button
                    type="button"
                    onClick={() =>
                      setGuideDraft({
                        ...guideDraft,
                        testNotes: [...guideDraft.testNotes, { testRange: '', note: '' }],
                      })
                    }
                    className="px-2.5 py-1 border border-[#D9D2C3] bg-[#F4F0E8] text-[12px] font-semibold cursor-pointer"
                  >
                    + Thêm ghi chú test
                  </button>
                </div>
                {guideDraft.testNotes.map((tn, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={tn.testRange}
                      onChange={(e) => {
                        const next = [...guideDraft.testNotes];
                        next[idx] = { ...tn, testRange: e.target.value };
                        setGuideDraft({ ...guideDraft, testNotes: next });
                      }}
                      placeholder="VD: Test 1-5"
                      className="w-36 px-2.5 py-1.5 border border-[#D9D2C3] bg-[#FFFDF8] text-[12.5px] font-mono"
                    />
                    <input
                      type="text"
                      value={tn.note}
                      onChange={(e) => {
                        const next = [...guideDraft.testNotes];
                        next[idx] = { ...tn, note: e.target.value };
                        setGuideDraft({ ...guideDraft, testNotes: next });
                      }}
                      placeholder="VD: Kiểm tra trường hợp n = 0 hoặc tràn số int"
                      className="flex-1 px-2.5 py-1.5 border border-[#D9D2C3] bg-[#FFFDF8] text-[12.5px]"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setGuideDraft({
                          ...guideDraft,
                          testNotes: guideDraft.testNotes.filter((_, i) => i !== idx),
                        })
                      }
                      className="p-1.5 text-[#B4281F] cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-[#D9D2C3] flex items-center justify-end gap-2.5 bg-[#F4F0E8]">
              <button
                type="button"
                disabled={isSavingGuide}
                onClick={() => {
                  setEditingGuideProblemId(null);
                  setGuideDraft(null);
                }}
                className="px-4 py-2 border border-[#D9D2C3] bg-[#FFFDF8] text-[13px] font-semibold cursor-pointer"
              >
                Đóng
              </button>
              <button
                type="button"
                disabled={isSavingGuide}
                onClick={() => void handleSaveGuideModal()}
                className="px-4 py-2 bg-[#B4281F] hover:bg-[#961F17] text-[#FFFDF8] text-[13px] font-bold cursor-pointer"
              >
                {isSavingGuide ? 'Đang lưu...' : 'Lưu hướng dẫn'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
