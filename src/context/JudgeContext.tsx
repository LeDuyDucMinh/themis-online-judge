import React, { createContext, useContext, useState, useEffect, useMemo, useRef, type ReactNode } from 'react';
import {
  type UserRole,
  type AdminWorkspaceMode,
  type Topic,
  type Problem,
  type Submission,
  type UserStats,
  type StudentUser,
  type Classroom,
  type ClassStudent,
  type TestCase,
  type HomeBanner,
  type ExamCountdown,
  normalizeOwnerEmail,
  isResourceOwnedByTeacher,
} from '../types/judge';
import { storageService, resolveStudentFullName } from '../services/storageService';
import { apiService } from '../services/apiService';
import { idbService } from '../services/db';
import { gradeSubmission, type GradingProgressCallback, type SupportedLanguage } from '../services/judgeEngine';
import { supabase, fetchUserRoleFromSupabase } from '../services/supabaseClient';
import {
  claimStudentDeviceSession,
  verifyStudentDeviceSession,
  subscribeStudentSessionKick,
  isExemptFromSingleDevice,
  resetDeviceSessionMemoryCache,
} from '../services/deviceSessionService';
import {
  syncServerClock,
  getServerNowMs,
  isClassMembershipExpired,
  formatExpiryDateVN,
} from '../utils/serverTime';
import confetti from 'canvas-confetti';

interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  title: string;
  message: string;
}

interface ConfirmModalState {
  isOpen: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  onConfirm: () => void;
}

interface JudgeContextType {
  role: UserRole;
  setRole: (role: UserRole) => void;
  isSuperAdmin: boolean;
  isTeacher: boolean;
  adminWorkspaceMode: AdminWorkspaceMode;
  setAdminWorkspaceMode: (mode: AdminWorkspaceMode) => void;
  isInAdminPortal: boolean;
  isAdminAuthenticated: boolean;
  setIsAdminAuthenticated: (auth: boolean) => void;
  adminEmail: string | null;
  setAdminEmail: (email: string | null) => void;
  currentStudent: StudentUser | null;
  setCurrentStudent: (student: StudentUser | null) => void;
  students: StudentUser[];
  allStudents: StudentUser[];
  teachers: StudentUser[];
  updateUserRole: (userId: string, email: string, newRole: 'teacher' | 'student') => Promise<void>;
  reassignClassTeacher: (classId: string, newTeacherEmail: string) => Promise<void>;
  isAuthLoading: boolean;
  isAuthModalOpen: boolean;
  setIsAuthModalOpen: (open: boolean) => void;
  authModalTab: 'student' | 'admin';
  setAuthModalTab: (tab: 'student' | 'admin') => void;
  isStudentModalOpen: boolean;
  setIsStudentModalOpen: (open: boolean) => void;
  isChangePasswordModalOpen: boolean;
  setIsChangePasswordModalOpen: (open: boolean) => void;
  isChangeNameModalOpen: boolean;
  setIsChangeNameModalOpen: (open: boolean) => void;
  isServerConfigModalOpen: boolean;
  setIsServerConfigModalOpen: (open: boolean) => void;

  // Cơ chế "Lưới điện" (Action-Triggered Logout) - Modal cảnh báo phiên làm việc bị thu hồi
  isSessionRevokedModalOpen: boolean;
  setIsSessionRevokedModalOpen: (open: boolean) => void;
  handleAcknowledgeRevokedSession: () => void;

  // Theme (Dark / Light)
  theme: 'dark' | 'light';
  toggleTheme: () => void;

  // Centered Confirm Dialog
  confirmModalState: ConfirmModalState;
  openConfirmModal: (options: {
    title: string;
    message: string;
    confirmLabel?: string;
    onConfirm: () => void;
  }) => void;
  closeConfirmModal: () => void;

  // Student Auth & Management Actions
  loginStudent: (username: string, password: string) => Promise<{ success: boolean; message: string }>;
  logoutStudent: (options?: { reason?: string } | any) => void;
  verifyStudentAccountStatus: (options?: { force?: boolean }) => Promise<boolean>;
  addStudent: (fullName: string, username: string, password: string) => Promise<{ success: boolean; message: string }>;
  updateStudentPassword: (id: string, newPassword: string) => Promise<{ success: boolean; message: string }>;
  updateStudentName: (newName: string) => Promise<{ success: boolean; message: string }>;
  deleteStudent: (id: string) => Promise<void>;

  // Admin Auth Actions
  loginAdmin: (password: string) => Promise<{ success: boolean; message: string }>;
  logoutAdmin: () => void;
  changeAdminPassword: (oldPass: string, newPass: string) => Promise<{ success: boolean; message: string }>;

  // Refresh & Anti-Cache
  refreshAllData: () => Promise<void>;
  refreshStudents: () => Promise<void>;
  isRefreshing: boolean;

  // Multi-Classroom (Nhiều lớp học độc lập)
  classes: Classroom[];
  allClasses: Classroom[];
  classStudents: ClassStudent[];
  serverNowMs: number;
  activeClassId: string | null;
  setActiveClassId: (id: string | null) => void;
  activeClass: Classroom | null;
  studentClasses: Classroom[];
  pendingClasses: Classroom[];
  createClass: (className: string, description: string) => Promise<Classroom>;
  updateClass: (id: string, data: Partial<Classroom>) => Promise<void>;
  deleteClass: (id: string) => Promise<void>;
  joinClassByCode: (joinCode: string) => Promise<{ success: boolean; message: string; pending?: boolean; classroom?: Classroom }>;
  getStudentsInClass: (classId: string) => StudentUser[];
  getPendingStudentsInClass: (classId: string) => Array<{ student: StudentUser; joinedAt: string }>;
  approveStudentJoin: (classId: string, studentId: string) => Promise<void>;
  rejectStudentJoin: (classId: string, studentId: string) => Promise<void>;
  enrollStudentToClass: (classId: string, studentId: string) => Promise<void>;
  removeStudentFromClass: (classId: string, studentId: string, studentUsername?: string, studentEmail?: string) => Promise<void>;
  updateStudentClassExpiry: (
    classId: string,
    studentId: string,
    expiresAt: string | null,
    studentUsername?: string,
    studentEmail?: string
  ) => Promise<void>;
  getStudentClassExpiry: (
    classId: string,
    student?: Pick<StudentUser, 'id' | 'username' | 'email'> | null
  ) => string | null;
  leaveClass: (classId: string) => Promise<void>;

  // Data
  topics: Topic[];
  allTopics: Topic[];
  problems: Problem[];
  allProblems: Problem[];
  submissions: Submission[];
  homeBanners: HomeBanner[];
  saveHomeBanners: (nextList: HomeBanner[]) => Promise<HomeBanner[]>;
  examCountdowns: ExamCountdown[];
  saveExamCountdowns: (nextList: ExamCountdown[]) => Promise<ExamCountdown[]>;
  problemTestCounts: Record<string, number>;
  refreshProblemTestCounts: (force?: boolean) => Promise<Record<string, number>>;
  activeProblem: Problem | null;
  setActiveProblem: (problem: Problem | null) => void;
  activeTopicId: string | null;
  setActiveTopicId: (topicId: string | null) => void;
  stats: UserStats;
  toasts: ToastMessage[];
  showToast: (title: string, message: string, type?: ToastMessage['type']) => void;
  removeToast: (id: string) => void;

  // Actions
  addTopic: (topic: Omit<Topic, 'id'>) => Promise<Topic>;
  updateTopic: (id: string, topic: Partial<Topic>) => Promise<void>;
  deleteTopic: (id: string) => Promise<void>;
  reorderTopics: (topicIds: string[]) => Promise<void>;

  addProblem: (problem: Omit<Problem, 'id' | 'createdAt' | 'updatedAt'>) => Promise<Problem>;
  updateProblem: (id: string, problem: Partial<Problem>) => Promise<void>;
  deleteProblem: (id: string) => Promise<void>;

  submitCode: (
    problemId: string,
    code: string,
    language: SupportedLanguage,
    onProgress?: GradingProgressCallback
  ) => Promise<Submission>;

  getProblemStatus: (problemId: string) => 'UNSOLVED' | 'PARTIAL' | 'SOLVED';
  resetAllData: () => void;
  syncToCloud: () => Promise<{ success: boolean; message: string; problemsCount?: number }>;
  isCloudConfigured: boolean;
  // Chế độ xem thử giao diện cục bộ (chỉ hoạt động trên localhost / 127.0.0.1, không ghi Supabase)
  isLocalPreviewHost: boolean;
  localPreviewRole: 'auto' | 'student' | 'teacher' | 'admin';
  setLocalPreviewRole: (mode: 'auto' | 'student' | 'teacher' | 'admin') => void;
}


const JudgeContext = createContext<JudgeContextType | undefined>(undefined);

export const JudgeProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  // Theme state
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved = localStorage.getItem('faminh_judge_theme_v1');
    return (saved as 'dark' | 'light') || 'dark';
  });

  useEffect(() => {
    localStorage.setItem('faminh_judge_theme_v1', theme);
    document.documentElement.setAttribute('data-theme', theme);
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
      document.documentElement.classList.remove('light');
    } else {
      document.documentElement.classList.remove('dark');
      document.documentElement.classList.add('light');
    }
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  // Centered Confirm Modal State
  const [confirmModalState, setConfirmModalState] = useState<ConfirmModalState>({
    isOpen: false,
    title: '',
    message: '',
    confirmLabel: 'Xác nhận xóa',
    onConfirm: () => {},
  });

  const openConfirmModal = (options: {
    title: string;
    message: string;
    confirmLabel?: string;
    onConfirm: () => void;
  }) => {
    setConfirmModalState({
      isOpen: true,
      title: options.title,
      message: options.message,
      confirmLabel: options.confirmLabel || 'Xác nhận xóa',
      onConfirm: options.onConfirm,
    });
  };

  const closeConfirmModal = () => {
    setConfirmModalState((prev) => ({ ...prev, isOpen: false }));
  };

  // Cờ máy chủ chạy thử localhost (chỉ dùng cho xem trước giao diện cục bộ, tuyệt đối không kích hoạt trên web thật)
  const isLocalPreviewHost =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

  const [localPreviewRole, setLocalPreviewRoleState] = useState<'auto' | 'student' | 'teacher' | 'admin'>(() => {
    if (!isLocalPreviewHost) return 'auto';
    try {
      const saved = localStorage.getItem('faminh_localhost_preview_role_v1');
      if (saved === 'student' || saved === 'teacher' || saved === 'admin' || saved === 'auto') {
        return saved;
      }
    } catch {}
    return 'student';
  });

  const [adminWorkspaceModeState, setAdminWorkspaceModeState] = useState<AdminWorkspaceMode>(() => {
    try {
      const saved = sessionStorage.getItem('faminh_admin_workspace_mode_v1');
      if (saved === 'admin' || saved === 'teacher') return saved;
    } catch {}
    return 'admin';
  });

  const setAdminWorkspaceMode = (mode: AdminWorkspaceMode) => {
    setAdminWorkspaceModeState(mode);
    try {
      sessionStorage.setItem('faminh_admin_workspace_mode_v1', mode);
    } catch {}
  };

  const setLocalPreviewRole = (nextMode: 'auto' | 'student' | 'teacher' | 'admin') => {
    if (!isLocalPreviewHost) return;
    setLocalPreviewRoleState(nextMode);
    if (nextMode === 'admin') {
      setAdminWorkspaceMode('admin');
    } else if (nextMode === 'teacher') {
      setAdminWorkspaceMode('teacher');
    }
    try {
      localStorage.setItem('faminh_localhost_preview_role_v1', nextMode);
    } catch {}
    if (nextMode !== 'auto') {
      setIsAuthModalOpen(false);
    }
  };

  // Cờ trạng thái loading xác thực (Auth Loading Flag) - Chống triệt để Race Condition khi tải trang / chuyển trang
  const [isAuthLoading, setIsAuthLoading] = useState<boolean>(true);

  // Mặc định luôn là USER để học sinh không thể truy cập trái phép
  const [isAdminAuthenticated, setIsAdminAuthenticated] = useState<boolean>(() => {
    return storageService.isAdminSessionActive();
  });
  const [adminEmail, setAdminEmail] = useState<string | null>(() => {
    return storageService.getAdminEmail();
  });
  const [currentStudent, setCurrentStudent] = useState<StudentUser | null>(() => {
    return storageService.getStudentSession();
  });
  const [students, setStudents] = useState<StudentUser[]>(() => {
    return storageService.getStudents();
  });
  const [role, setRoleState] = useState<UserRole>(() => {
    if (!storageService.isAdminSessionActive()) return 'USER';
    const savedEmail = (storageService.getAdminEmail() || '').trim().toLowerCase();
    const rolesMap = storageService.getUserRolesMap();
    if (rolesMap[savedEmail] === 'admin') {
      return 'ADMIN';
    }
    return 'TEACHER';
  });

  const setRole = (newRole: UserRole) => {
    setRoleState(newRole);
    storageService.setUserRole(newRole);
  };

  const effectiveIsAdminAuthenticated =
    isLocalPreviewHost && localPreviewRole !== 'auto'
      ? localPreviewRole === 'teacher' || localPreviewRole === 'admin'
      : isAdminAuthenticated;

  const effectiveRole: UserRole =
    isLocalPreviewHost && localPreviewRole !== 'auto'
      ? localPreviewRole === 'admin'
        ? 'ADMIN'
        : localPreviewRole === 'teacher'
        ? 'TEACHER'
        : 'USER'
      : role;

  const effectiveIsSuperAdmin = effectiveIsAdminAuthenticated && effectiveRole === 'ADMIN';
  const adminWorkspaceMode: AdminWorkspaceMode = effectiveIsSuperAdmin ? adminWorkspaceModeState : 'teacher';
  const isInAdminPortal = effectiveIsSuperAdmin && adminWorkspaceMode === 'admin';
  const isInAdminPortalRef = useRef(isInAdminPortal);
  isInAdminPortalRef.current = isInAdminPortal;

  const effectiveAdminEmail = useMemo(() => {
    if (adminEmail && adminEmail.trim()) return adminEmail.trim().toLowerCase();
    if (isLocalPreviewHost && localPreviewRole === 'admin') {
      return 'minh.ldd2610979@sis.hust.edu.vn';
    }
    if (effectiveIsAdminAuthenticated) {
      return 'leduyducminh@gmail.com';
    }
    return null;
  }, [adminEmail, isLocalPreviewHost, localPreviewRole, effectiveIsAdminAuthenticated]);

  // Bắt buộc Đăng nhập khi vào web: Tuyệt đối KHÔNG mở modal khi hệ thống đang trong quá trình tải và đọc session
  const [isAuthModalOpen, setIsAuthModalOpen] = useState<boolean>(false);
  const [authModalTab, setAuthModalTab] = useState<'student' | 'admin'>('student');
  const [isStudentModalOpen, setIsStudentModalOpen] = useState(false);
  const [isChangePasswordModalOpen, setIsChangePasswordModalOpen] = useState(false);
  const [isChangeNameModalOpen, setIsChangeNameModalOpen] = useState(false);
  const [isServerConfigModalOpen, setIsServerConfigModalOpen] = useState(false);

  // Cơ chế "Lưới điện" (Action-Triggered Logout) - Modal cảnh báo phiên làm việc bị thu hồi
  const [isSessionRevokedModalOpen, setIsSessionRevokedModalOpen] = useState(false);

  // Multi-Classroom State (allClasses lưu toàn bộ lớp trên hệ thống; classes đã lọc theo giáo viên nếu role === 'TEACHER')
  const [allClasses, setAllClasses] = useState<Classroom[]>(() => storageService.getClasses());
  const [classStudents, setClassStudents] = useState<ClassStudent[]>(() => storageService.getClassStudents());
  const [serverNowMs, setServerNowMs] = useState<number>(() => getServerNowMs());
  const isPruningExpiredRef = useRef<boolean>(false);
  const notifiedExpiredKeysRef = useRef<Set<string>>(new Set());
  const isForcingDeviceKickRef = useRef<boolean>(false);
  const [homeBanners, setHomeBanners] = useState<HomeBanner[]>(() => storageService.getHomeBanners());
  const [examCountdowns, setExamCountdowns] = useState<ExamCountdown[]>(() => storageService.getExamCountdowns());
  const [problemTestCounts, setProblemTestCounts] = useState<Record<string, number>>({});

  const refreshProblemTestCounts = async (force: boolean = false): Promise<Record<string, number>> => {
    const counts = await apiService.fetchProblemTestCounts({ force });
    setProblemTestCounts(counts);
    return counts;
  };

  // Chỉ tải bản đồ đếm số test trên Cloud khi là Giáo viên ở khu vực Teacher (Admin & Học sinh không tốn byte nào)
  useEffect(() => {
    if (!effectiveIsAdminAuthenticated || isInAdminPortal) return;
    refreshProblemTestCounts(false).catch(() => {});
  }, [effectiveIsAdminAuthenticated, isInAdminPortal]);

  const saveHomeBanners = async (nextList: HomeBanner[]): Promise<HomeBanner[]> => {
    if (!effectiveIsSuperAdmin) {
      showToast('Chỉ dành cho FAMINH Admin', 'Tài khoản giáo viên không có quyền chỉnh sửa Banner trang chủ học sinh.', 'error');
      throw new Error('Forbidden');
    }
    const normalized = nextList.map((b, idx) => ({ ...b, order: idx + 1 }));
    const saved = await apiService.saveHomeBanners(normalized);
    setHomeBanners(saved);
    return saved;
  };

  const saveExamCountdowns = async (nextList: ExamCountdown[]): Promise<ExamCountdown[]> => {
    if (!effectiveIsSuperAdmin) {
      showToast('Chỉ dành cho FAMINH Admin', 'Tài khoản giáo viên không có quyền chỉnh sửa Đếm ngược kỳ thi.', 'error');
      throw new Error('Forbidden');
    }
    const saved = await apiService.saveExamCountdowns(nextList);
    setExamCountdowns(saved);
    return saved;
  };
  const [activeClassId, setActiveClassIdState] = useState<string | null>(() => {
    if (typeof window !== 'undefined' && window.location.hash) {
      const hash = window.location.hash.replace(/^#\/?/, '');
      const match = hash.match(/(?:admin\/)?classes\/([^/?#]+)/);
      if (match && match[1] && match[1] !== 'new') {
        return match[1];
      }
    }
    return storageService.getActiveClassId();
  });

  // Cô lập lớp học giữa các Giáo viên:
  // - FAMINH Admin (isInAdminPortal): thấy toàn bộ lớp trên hệ thống
  // - FAMINH Teacher (effectiveIsAdminAuthenticated && !isInAdminPortal): chỉ thấy lớp thuộc quyền sở hữu của giáo viên hiện tại
  // - Học sinh: thấy toàn bộ lớp để tham gia theo mã và hiển thị lớp đã vào
  const classes = useMemo(() => {
    if (isInAdminPortal) return allClasses;
    if (effectiveIsAdminAuthenticated) {
      return allClasses.filter((cls) => isResourceOwnedByTeacher(cls.teacherId, effectiveAdminEmail));
    }
    return allClasses;
  }, [allClasses, isInAdminPortal, effectiveIsAdminAuthenticated, effectiveAdminEmail]);

  const setActiveClassId = (id: string | null) => {
    setActiveClassIdState(id);
    storageService.setActiveClassId(id);
  };

  const activeClass = useMemo(() => {
    return activeClassId ? classes.find((c) => c.id === activeClassId) || null : null;
  }, [activeClassId, classes]);

  const studentClasses = useMemo(() => {
    if (!currentStudent) return [];
    return storageService.getClassesForStudent(currentStudent.id, currentStudent.username, currentStudent.email);
  }, [currentStudent, classStudents, allClasses, serverNowMs]);

  const pendingClasses = useMemo(() => {
    if (!currentStudent) return [];
    return storageService.getPendingClassesForStudent(currentStudent.id, currentStudent.username, currentStudent.email);
  }, [currentStudent, classStudents, allClasses]);

  const createClass = async (className: string, description: string): Promise<Classroom> => {
    const ownerEmail = normalizeOwnerEmail(effectiveAdminEmail || adminEmail || storageService.getAdminEmail());
    const newClass = storageService.addClass({ className, description, teacherId: ownerEmail });
    try {
      await apiService.saveClassroom(newClass);
    } catch (e) {
      console.warn('Lỗi lưu lớp học lên Cloud:', e);
    }
    setAllClasses(storageService.getClasses());
    showToast('Tạo lớp thành công', `Đã tạo lớp "${newClass.className}" - Mã tham gia: ${newClass.joinCode}`, 'success');
    return newClass;
  };

  const updateClass = async (id: string, data: Partial<Classroom>): Promise<void> => {
    storageService.updateClass(id, data);
    const updated = storageService.getClassById(id);
    if (updated) {
      try {
        await apiService.saveClassroom(updated);
      } catch (e) {
        console.warn('Lỗi cập nhật lớp học lên Cloud:', e);
      }
    }
    setAllClasses(storageService.getClasses());
    showToast('Cập nhật thành công', 'Đã lưu thay đổi thông tin lớp học', 'success');
  };

  const deleteClass = async (id: string): Promise<void> => {
    storageService.deleteClass(id);
    try {
      await apiService.deleteClassroom(id);
    } catch (e) {
      console.warn('Lỗi xóa lớp học trên Cloud:', e);
    }
    setAllClasses(storageService.getClasses());
    setClassStudents(storageService.getClassStudents());
    setAllTopics(storageService.getTopics());
    setAllProblems(storageService.getProblems());
    if (activeClassId === id) {
      setActiveClassId(null);
    }
    showToast('Đã xóa lớp học', 'Đã xóa lớp học thành công', 'info');
  };

  /**
   * Tự động đăng xuất thiết bị cũ khi phát hiện tài khoản học sinh đã đăng nhập trên thiết bị khác.
   * QUAN TRỌNG: dùng signOut({ scope: 'local' }) để CHỈ đăng xuất máy cũ, không ảnh hưởng máy mới.
   */
  const forceLogoutDueToOtherDevice = () => {
    if (isForcingDeviceKickRef.current) return;
    isForcingDeviceKickRef.current = true;

    supabase.auth
      .signOut({ scope: 'local' })
      .catch((e) => console.warn('[JudgeContext] Lỗi local signOut khi chuyển thiết bị:', e));
    resetDeviceSessionMemoryCache();
    storageService.setStudentSession(null);
    setCurrentStudent(null);
    setActiveClassId(null);
    setActiveProblem(null);
    setIsSessionRevokedModalOpen(true);
    setIsAuthModalOpen(true);
    setAuthModalTab('student');
  };

  const handleAcknowledgeRevokedSession = () => {
    isForcingDeviceKickRef.current = false;
    setIsSessionRevokedModalOpen(false);
    setIsAuthModalOpen(true);
    setAuthModalTab('student');
  };

  /**
   * Kiểm tra phiên 1 thiết bị trước các thao tác quan trọng (Nộp bài, Tham gia lớp).
   * - Quản trị viên & Giáo viên: miễn trừ 100% (luôn trả về true).
   * - Lỗi mạng: trả về true an toàn (tuyệt đối không đá nhầm khi mất mạng).
   */
  const checkActionTriggeredSession = async (studentToCheck?: StudentUser | null): Promise<boolean> => {
    if (isAdminAuthenticated || role === 'ADMIN' || role === 'TEACHER') {
      return true;
    }
    const target = studentToCheck || currentStudent || storageService.getStudentSession();
    if (!target || isExemptFromSingleDevice(target.role, isAdminAuthenticated)) {
      return true;
    }
    const status = await verifyStudentDeviceSession(target);
    if (status === 'kicked') {
      forceLogoutDueToOtherDevice();
      return false;
    }
    return true;
  };

  const verifyStudentAccountStatus = async (options?: { force?: boolean }): Promise<boolean> => {
    if (isAdminAuthenticated || role === 'ADMIN' || role === 'TEACHER') return true;
    const target = currentStudent || storageService.getStudentSession();
    if (!target || isExemptFromSingleDevice(target.role, isAdminAuthenticated)) return true;
    const status = await verifyStudentDeviceSession(target, { force: options?.force });
    if (status === 'kicked') {
      forceLogoutDueToOtherDevice();
      return false;
    }
    return true;
  };

  const joinClassByCode = async (joinCode: string): Promise<{ success: boolean; message: string; pending?: boolean; classroom?: Classroom }> => {
    const student = currentStudent || storageService.getStudentSession();
    if (!student) {
      return { success: false, message: 'Vui lòng đăng nhập tài khoản học sinh trước khi tham gia lớp!' };
    }

    const cleanCode = (joinCode || '').trim().toUpperCase();
    if (!cleanCode) {
      return { success: false, message: 'Vui lòng nhập mã tham gia lớp học!' };
    }

    // CƠ CHẾ "LƯỚI ĐIỆN": Kiểm tra tài khoản khi học sinh thực hiện hành động tham gia lớp
    const isSessionValid = await checkActionTriggeredSession(student);
    if (!isSessionValid) {
      return {
        success: false,
        message: 'Phiên đăng nhập đã hết hạn hoặc tài khoản đã được thu hồi. Vui lòng liên hệ Giáo viên để biết thêm chi tiết.',
      };
    }

    // 1. Luôn kéo danh sách Lớp học mới nhất trực tiếp từ Cloud để đảm bảo máy B tìm được lớp mới tạo trên máy A
    let latestClasses = await apiService.fetchClassrooms();
    if (!latestClasses || latestClasses.length === 0) {
      latestClasses = storageService.getClasses();
    }
    setAllClasses(latestClasses);

    // 2. Tìm lớp học theo mã tham gia (không phân biệt hoa/thường)
    const targetClass = latestClasses.find((c) => c.joinCode && c.joinCode.trim().toUpperCase() === cleanCode);
    if (!targetClass) {
      showToast('Mã không hợp lệ', `Mã tham gia "${cleanCode}" không tồn tại hoặc không chính xác. Vui lòng kiểm tra lại mã do Giáo viên cung cấp!`, 'error');
      return { success: false, message: 'Mã tham gia lớp học không hợp lệ hoặc lớp không tồn tại!' };
    }

    // 3. Kéo danh sách liên kết học sinh - lớp học mới nhất từ Cloud
    let allRelations = await apiService.fetchClassStudents();
    if (!allRelations) {
      allRelations = storageService.getClassStudents();
    }

    const stuId = (student.id || '').trim().toLowerCase();
    const stuUser = (student.username || '').trim().toLowerCase();
    const stuEmail = (student.email || '').trim().toLowerCase();
    const nowServer = await syncServerClock();
    setServerNowMs(nowServer);

    const isSameStuRel = (cs: ClassStudent) => {
      if (cs.classId !== targetClass.id) return false;
      const cId = (cs.studentId || '').trim().toLowerCase();
      const cUser = (cs.studentUsername || '').trim().toLowerCase();
      const cEmail = (cs.studentEmail || '').trim().toLowerCase();
      return Boolean(
        (stuId && (cId === stuId || cUser === stuId || cEmail === stuId)) ||
        (stuUser && (cId === stuUser || cUser === stuUser || cEmail === stuUser)) ||
        (stuEmail && (cId === stuEmail || cUser === stuEmail || cEmail === stuEmail))
      );
    };

    const existing = allRelations.find(isSameStuRel);
    const wasExpired = Boolean(existing && isClassMembershipExpired(existing.expiresAt, nowServer));

    if (existing && !wasExpired) {
      if (!existing.status || existing.status === 'approved') {
        showToast('Đã tham gia', `Em đã là thành viên chính thức của lớp "${targetClass.className}"!`, 'success');
        setActiveClassId(targetClass.id);
        return {
          success: true,
          pending: false,
          message: `Bạn đã là thành viên chính thức của lớp "${targetClass.className}"!`,
          classroom: targetClass,
        };
      }
      if (existing.status === 'pending') {
        showToast('Đang chờ duyệt', `Yêu cầu tham gia lớp "${targetClass.className}" của em đang chờ giáo viên phê duyệt. Em hãy nhắc Thầy/Cô duyệt vào lớp nhé!`, 'info');
        return {
          success: true,
          pending: true,
          message: `Yêu cầu tham gia lớp "${targetClass.className}" đang chờ giáo viên duyệt!`,
          classroom: targetClass,
        };
      }
    }

    // 4. Tạo quan hệ tham gia lớp học ở trạng thái CHỜ PHÊ DUYỆT (pending)
    const newRelation: ClassStudent = {
      classId: targetClass.id,
      studentId: student.id,
      studentName: student.fullName,
      studentUsername: student.username,
      studentEmail: student.email,
      joinedAt: new Date().toISOString(),
      status: 'pending',
      expiresAt: null,
    };

    const updatedRelations = [
      ...allRelations.filter((r) => !isSameStuRel(r)),
      newRelation,
    ];

    storageService.saveClassStudents(updatedRelations);
    setClassStudents(updatedRelations);

    try {
      await apiService.saveClassStudents(updatedRelations, wasExpired ? { replace: true } : undefined);
    } catch (e) {
      console.warn('Lỗi ghi liên kết lớp lên Cloud:', e);
    }

    // Luôn đồng bộ hồ sơ học sinh lên Cloud để Giáo viên nhìn thấy ngay trong danh sách chờ duyệt
    try {
      await apiService.saveStudents([student]);
    } catch (e) {
      console.warn('Lỗi ghi thông tin học sinh lên Cloud:', e);
    }

    showToast(
      'Đã gửi yêu cầu tham gia',
      `Yêu cầu tham gia lớp "${targetClass.className}" đã được gửi tới Giáo viên. Vui lòng chờ Thầy/Cô phê duyệt để vào lớp!`,
      'info'
    );
    return {
      success: true,
      pending: true,
      message: `Yêu cầu tham gia lớp "${targetClass.className}" đang chờ giáo viên phê duyệt!`,
      classroom: targetClass,
    };
  };

  const approveStudentJoin = async (classId: string, studentId: string): Promise<void> => {
    const targetStu =
      students.find((s) => s.id === studentId) ||
      storageService.getStudents().find((s) => s.id === studentId);
    const cleanId = (studentId || '').trim().toLowerCase();
    const cleanEmail = (targetStu?.email || targetStu?.username || '').trim().toLowerCase();

    let relations = await apiService.fetchClassStudents();
    if (!relations || relations.length === 0) {
      relations = storageService.getClassStudents();
    }
    const updatedRelations = relations.map((cs) => {
      if (cs.classId !== classId) return cs;
      const csId = (cs.studentId || '').trim().toLowerCase();
      const csEmail = (cs.studentEmail || '').trim().toLowerCase();
      const csUser = (cs.studentUsername || '').trim().toLowerCase();
      if (
        (cleanId && (csId === cleanId || csEmail === cleanId || csUser === cleanId)) ||
        (cleanEmail && (csId === cleanEmail || csEmail === cleanEmail || csUser === cleanEmail))
      ) {
        return { ...cs, status: 'approved' as const };
      }
      return cs;
    });

    storageService.saveClassStudents(updatedRelations);
    setClassStudents(updatedRelations);
    try {
      await apiService.saveClassStudents(updatedRelations);
    } catch (e) {
      console.warn('Lỗi ghi duyệt học sinh lên Cloud:', e);
    }
    showToast('Đã duyệt học sinh', `Đã duyệt học sinh ${targetStu?.fullName || ''} vào lớp thành công!`, 'success');
  };

  const rejectStudentJoin = async (classId: string, studentId: string): Promise<void> => {
    await apiService.fetchClassStudents().catch(() => {});
    storageService.rejectStudentJoin(classId, studentId);
    const updatedRelations = storageService.getClassStudents();
    setClassStudents(updatedRelations);
    try {
      await apiService.saveClassStudents(updatedRelations, { replace: true });
    } catch (e) {
      console.warn('Lỗi ghi từ chối học sinh lên Cloud:', e);
    }
    const student = storageService.getStudents().find((s) => s.id === studentId);
    showToast('Đã từ chối', `Đã từ chối yêu cầu tham gia của ${student?.fullName || 'học sinh'}`, 'info');
  };

  const getPendingStudentsInClass = (classId: string): Array<{ student: StudentUser; joinedAt: string }> => {
    const rawRelations = classStudents.length > 0 ? classStudents : storageService.getClassStudents();
    const relations = rawRelations.filter(
      (cs) => cs.classId === classId && cs.status === 'pending'
    );
    const rawStudents = students.length > 0 ? students : storageService.getStudents();
    const studentMap = new Map<string, StudentUser>();
    rawStudents.forEach((s) => {
      studentMap.set(s.id, s);
      if (s.username) studentMap.set(s.username.toLowerCase(), s);
      if (s.email) studentMap.set(s.email.toLowerCase(), s);
      if (s.fullName) studentMap.set(s.fullName.toLowerCase(), s);
    });
    return relations.map((rel) => {
      const found = studentMap.get(rel.studentId) ||
        (rel.studentEmail ? studentMap.get(rel.studentEmail.toLowerCase()) : undefined) ||
        (rel.studentUsername ? studentMap.get(rel.studentUsername.toLowerCase()) : undefined) ||
        (rel.studentName ? studentMap.get(rel.studentName.toLowerCase()) : undefined);
      const rawEmail = found?.email || rel.studentEmail || (found?.username?.includes('@') ? found.username : rel.studentUsername?.includes('@') ? rel.studentUsername : undefined);
      const studentEmail = rawEmail;
      const stu: StudentUser = found ? {
        ...found,
        fullName: found.fullName && found.fullName !== 'Học sinh' ? found.fullName : (rel.studentName || found.fullName || 'Học sinh'),
        email: studentEmail,
        username: studentEmail || found.username,
      } : {
        id: rel.studentId,
        fullName: rel.studentName || 'Học sinh',
        username: studentEmail || rel.studentUsername || rel.studentId,
        email: studentEmail,
        password: '',
        createdAt: rel.joinedAt,
      };
      return { student: stu, joinedAt: rel.joinedAt };
    });
  };

  const getStudentsInClass = (classId: string): StudentUser[] => {
    const rawRelations = classStudents.length > 0 ? classStudents : storageService.getClassStudents();
    const relations = rawRelations.filter(
      (cs) =>
        cs.classId === classId &&
        (!cs.status || cs.status === 'approved') &&
        !isClassMembershipExpired(cs.expiresAt, serverNowMs)
    );
    const rawStudents = students.length > 0 ? students : storageService.getStudents();
    const studentMap = new Map<string, StudentUser>();
    rawStudents.forEach((s) => {
      studentMap.set(s.id, s);
      if (s.username) studentMap.set(s.username.toLowerCase(), s);
      if (s.email) studentMap.set(s.email.toLowerCase(), s);
      if (s.fullName) studentMap.set(s.fullName.toLowerCase(), s);
    });

    return relations.map((rel) => {
      const found = studentMap.get(rel.studentId) ||
        (rel.studentEmail ? studentMap.get(rel.studentEmail.toLowerCase()) : undefined) ||
        (rel.studentUsername ? studentMap.get(rel.studentUsername.toLowerCase()) : undefined) ||
        (rel.studentName ? studentMap.get(rel.studentName.toLowerCase()) : undefined);
      if (found) {
        const rawEmail = found.email || rel.studentEmail || (found.username?.includes('@') ? found.username : rel.studentUsername?.includes('@') ? rel.studentUsername : undefined);
        const studentEmail = rawEmail;
        return {
          ...found,
          fullName: found.fullName && found.fullName !== 'Học sinh' ? found.fullName : (rel.studentName || found.fullName || 'Học sinh'),
          email: studentEmail,
          username: studentEmail || found.username,
        };
      }
      const rawEmail = rel.studentEmail || (rel.studentUsername?.includes('@') ? rel.studentUsername : undefined);
      const studentEmail = rawEmail;
      return {
        id: rel.studentId,
        fullName: rel.studentName || 'Học sinh',
        username: studentEmail || rel.studentUsername || rel.studentId,
        email: studentEmail,
        password: '',
        createdAt: rel.joinedAt,
      };
    });
  };

  const enrollStudentToClass = async (classId: string, studentId: string): Promise<void> => {
    storageService.enrollStudentToClass(classId, studentId);
    const updatedRelations = storageService.getClassStudents();
    setClassStudents(updatedRelations);
    try {
      await apiService.saveClassStudents(updatedRelations);
    } catch (e) {
      console.warn('Lỗi ghi liên kết lớp lên Cloud:', e);
    }
    showToast('Thành công', 'Đã thêm học sinh vào lớp', 'success');
  };

  const removeStudentFromClass = async (
    classId: string,
    studentId: string,
    studentUsername?: string,
    studentEmail?: string
  ): Promise<void> => {
    await apiService.fetchClassStudents().catch(() => {});
    storageService.removeStudentFromClass(classId, studentId, studentUsername, studentEmail);
    const updatedRelations = storageService.getClassStudents();
    setClassStudents(updatedRelations);
    try {
      await apiService.saveClassStudents(updatedRelations, { replace: true });
    } catch (e) {
      console.warn('Lỗi ghi hủy liên kết lớp lên Cloud:', e);
    }
    showToast('Đã đưa ra khỏi lớp', 'Đã xóa học sinh khỏi danh sách lớp này', 'info');
  };

  const matchesRelationForStudent = (
    cs: ClassStudent,
    studentId?: string,
    studentUsername?: string,
    studentEmail?: string
  ): boolean => {
    const sId = (studentId || '').trim().toLowerCase();
    const sUser = (studentUsername || '').trim().toLowerCase();
    const sEmail = (studentEmail || '').trim().toLowerCase();
    const cId = (cs.studentId || '').trim().toLowerCase();
    const cUser = (cs.studentUsername || '').trim().toLowerCase();
    const cEmail = (cs.studentEmail || '').trim().toLowerCase();
    return Boolean(
      (sId && (cId === sId || cUser === sId || cEmail === sId)) ||
      (sUser && (cId === sUser || cUser === sUser || cEmail === sUser)) ||
      (sEmail && (cId === sEmail || cUser === sEmail || cEmail === sEmail))
    );
  };

  const getStudentClassExpiry = (
    classId: string,
    student?: Pick<StudentUser, 'id' | 'username' | 'email'> | null
  ): string | null => {
    const target = student || currentStudent;
    if (!target || !classId) return null;
    const rawRelations = classStudents.length > 0 ? classStudents : storageService.getClassStudents();
    const matched = rawRelations.find(
      (cs) =>
        cs.classId === classId &&
        (!cs.status || cs.status === 'approved') &&
        matchesRelationForStudent(cs, target.id, target.username, target.email)
    );
    return matched?.expiresAt || null;
  };

  const updateStudentClassExpiry = async (
    classId: string,
    studentId: string,
    expiresAt: string | null,
    studentUsername?: string,
    studentEmail?: string
  ): Promise<void> => {
    let relations = await apiService.fetchClassStudents().catch(() => null);
    if (!relations || relations.length === 0) {
      relations = classStudents.length > 0 ? classStudents : storageService.getClassStudents();
    }

    const targetStu =
      students.find((s) => s.id === studentId) ||
      storageService.getStudents().find((s) => s.id === studentId);
    const resolvedUser = studentUsername || targetStu?.username;
    const resolvedEmail = studentEmail || targetStu?.email;

    let updatedAny = false;
    const updatedRelations = relations.map((cs) => {
      if (cs.classId !== classId) return cs;
      if (matchesRelationForStudent(cs, studentId, resolvedUser, resolvedEmail)) {
        updatedAny = true;
        return {
          ...cs,
          expiresAt: expiresAt ?? null,
        };
      }
      return cs;
    });

    if (!updatedAny) {
      showToast('Không tìm thấy học sinh trong lớp', 'Học sinh này có thể đã rời khỏi lớp.', 'warning');
      return;
    }

    storageService.saveClassStudents(updatedRelations);
    setClassStudents(updatedRelations);
    try {
      await apiService.saveClassStudents(updatedRelations, { replace: true });
    } catch (e) {
      console.warn('Lỗi ghi thời hạn học sinh trong lớp lên Cloud:', e);
      showToast('Lỗi đồng bộ Cloud', 'Chưa lưu được thời hạn lên máy chủ, vui lòng thử lại.', 'error');
      throw e;
    }

    const stuName = targetStu?.fullName || resolvedEmail || 'Học sinh';
    const clsName = allClasses.find((c) => c.id === classId)?.className || '';
    if (expiresAt) {
      showToast(
        'Đã cập nhật thời hạn',
        `${stuName}${clsName ? ` (${clsName})` : ''} có hạn đến ${formatExpiryDateVN(expiresAt)}.`,
        'success'
      );
    } else {
      showToast(
        'Đã đặt không giới hạn',
        `${stuName}${clsName ? ` (${clsName})` : ''} hiện không còn giới hạn thời gian.`,
        'success'
      );
    }
  };

  /**
   * Tự động phát hiện và xóa hẳn các liên kết học sinh đã quá hạn theo giờ chuẩn Server (0 request thừa).
   */
  const pruneExpiredClassMemberships = (
    relations: ClassStudent[],
    classesSnapshot: Classroom[],
    nowMs: number
  ): ClassStudent[] => {
    const expiredList: ClassStudent[] = [];
    const activeList: ClassStudent[] = [];

    for (const cs of relations) {
      if ((!cs.status || cs.status === 'approved') && isClassMembershipExpired(cs.expiresAt, nowMs)) {
        expiredList.push(cs);
      } else {
        activeList.push(cs);
      }
    }

    if (expiredList.length === 0) return relations;

    // 1. Cập nhật ngay ở Local & đẩy lên Cloud 1 lần để xóa hẳn giống "Rút khỏi lớp"
    storageService.saveClassStudents(activeList);
    if (!isPruningExpiredRef.current) {
      isPruningExpiredRef.current = true;
      apiService
        .saveClassStudents(activeList, { replace: true })
        .catch((e) => console.warn('[Expiry] Lỗi dọn học sinh hết hạn lên Cloud:', e))
        .finally(() => {
          isPruningExpiredRef.current = false;
        });
    }

    // 2. Nếu chính học sinh đang đăng nhập vừa hết hạn ở 1 hoặc nhiều lớp -> đá khỏi lớp và báo rõ
    const activeStu = currentStudent || storageService.getStudentSession();
    if (activeStu && !isAdminAuthenticated) {
      const myExpired = expiredList.filter((cs) =>
        matchesRelationForStudent(cs, activeStu.id, activeStu.username, activeStu.email)
      );
      if (myExpired.length > 0) {
        const expiredClassIds = new Set(myExpired.map((cs) => cs.classId));
        const expiredNames = myExpired
          .map((cs) => classesSnapshot.find((c) => c.id === cs.classId)?.className)
          .filter(Boolean) as string[];
        const notifyKey = myExpired.map((cs) => `${cs.classId}:${cs.expiresAt || ''}`).sort().join('|');

        if (!notifiedExpiredKeysRef.current.has(notifyKey)) {
          notifiedExpiredKeysRef.current.add(notifyKey);
          showToast(
            'Hết hạn tham gia lớp học',
            expiredNames.length > 0
              ? `Thời hạn tham gia lớp ${expiredNames.join(', ')} đã kết thúc, em đã tự động rời khỏi lớp. Hãy liên hệ giáo viên để gia hạn nhé!`
              : 'Thời hạn tham gia lớp học đã kết thúc, em đã tự động rời khỏi lớp. Hãy liên hệ giáo viên để gia hạn nhé!',
            'warning'
          );
        }

        if (activeClassId && expiredClassIds.has(activeClassId)) {
          setActiveClassId(null);
          setActiveProblem(null);
        }
      }
    }

    return activeList;
  };

  // Đồng bộ giờ chuẩn Server lúc khởi chạy & tự động kiểm tra quá hạn mỗi phút (0 request Supabase)
  useEffect(() => {
    let active = true;
    syncServerClock()
      .then((nowMs) => {
        if (active) setServerNowMs(nowMs);
      })
      .catch(() => {});

    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      setServerNowMs(getServerNowMs());
    }, 60000);

    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  // Tự động xóa học sinh quá hạn ngay khi mốc serverNowMs vượt qua expiresAt (kể cả khi tab để mở qua nửa đêm)
  useEffect(() => {
    if (!classStudents || classStudents.length === 0) return;
    const hasExpired = classStudents.some(
      (cs) => (!cs.status || cs.status === 'approved') && isClassMembershipExpired(cs.expiresAt, serverNowMs)
    );
    if (!hasExpired) return;
    const cleaned = pruneExpiredClassMemberships(classStudents, allClasses, serverNowMs);
    if (cleaned.length !== classStudents.length) {
      setClassStudents(cleaned);
    }
  }, [classStudents, serverNowMs, allClasses, currentStudent, isAdminAuthenticated, activeClassId]);

  const leaveClass = async (classId: string): Promise<void> => {
    if (!currentStudent) return;
    await apiService.fetchClassStudents().catch(() => {});
    storageService.removeStudentFromClass(classId, currentStudent.id, currentStudent.username, currentStudent.email);
    const updatedRelations = storageService.getClassStudents();
    setClassStudents(updatedRelations);
    try {
      await apiService.saveClassStudents(updatedRelations, { replace: true });
    } catch (e) {
      console.warn('Lỗi ghi học sinh rời lớp lên Cloud:', e);
    }
    if (activeClassId === classId) {
      setActiveClassId(null);
    }
    showToast('Đã rời khỏi lớp', 'Em đã rời khỏi lớp học thành công.', 'info');
  };

  const [allTopics, setAllTopics] = useState<Topic[]>(() => storageService.getTopics());
  const [allProblems, setAllProblems] = useState<Problem[]>(() => storageService.getProblems());
  const [allSubmissions, setAllSubmissions] = useState<Submission[]>(() => storageService.getSubmissions());

  const topics = useMemo(() => {
    return allTopics;
  }, [allTopics]);

  const problems = useMemo(() => {
    return allProblems;
  }, [allProblems]);

  const teachers = useMemo(() => {
    return students
      .filter((s) => s.role === 'teacher')
      .sort((a, b) => (a.fullName || a.email || '').localeCompare(b.fullName || b.email || '', 'vi'));
  }, [students]);

  const submissions = useMemo(() => {
    if (isInAdminPortal) return allSubmissions;
    if (effectiveIsAdminAuthenticated) {
      const myClassIds = new Set(classes.map((c) => c.id));
      const myStudentKeys = new Set<string>();
      classStudents.forEach((cs) => {
        if (!myClassIds.has(cs.classId)) return;
        if (cs.studentId) myStudentKeys.add(cs.studentId.trim().toLowerCase());
        if (cs.studentUsername) myStudentKeys.add(cs.studentUsername.trim().toLowerCase());
        if (cs.studentEmail) myStudentKeys.add(cs.studentEmail.trim().toLowerCase());
      });
      return allSubmissions.filter((sub) => {
        if (sub.classId && myClassIds.has(sub.classId)) return true;
        if (sub.classId && !myClassIds.has(sub.classId)) return false;
        const subUser = (sub.userId || '').trim().toLowerCase();
        return Boolean(subUser && myStudentKeys.has(subUser));
      });
    }
    return allSubmissions;
  }, [allSubmissions, isInAdminPortal, effectiveIsAdminAuthenticated, classes, classStudents]);

  const [activeProblem, setActiveProblem] = useState<Problem | null>(() => {
    const list = storageService.getProblems();
    return list.length > 0 ? list[0] : null;
  });
  const [activeTopicId, setActiveTopicId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [stats, setStats] = useState<UserStats>(() => storageService.getUserStats());

  const isHydratedRef = useRef(false);
  // Luôn trỏ tới state mới nhất: các hàm chạy ngầm (setInterval, sự kiện focus) được tạo 1 lần
  // nên nếu đọc trực tiếp allProblems/allSubmissions sẽ chỉ thấy giá trị cũ ở lần render đầu.
  const allProblemsRef = useRef<Problem[]>(allProblems);
  allProblemsRef.current = allProblems;
  const allSubmissionsRef = useRef<Submission[]>(allSubmissions);
  allSubmissionsRef.current = allSubmissions;
  const [isRefreshing, setIsRefreshing] = useState(false);
  const activeRefreshPromiseRef = useRef<Promise<void> | null>(null);
  const lastRefreshTimestampRef = useRef<number>(0);

  /**
   * TẢI MỚI DỮ LIỆU TOÀN DIỆN TỪ SUPABASE CLOUD DATABASE (ANTI-CACHE REAL-TIME)
   * Có cơ chế chống trùng lặp (in-flight deduplication) và điều tiết (throttling) để tránh nghẽn mạng & giật lag
   */
  const refreshAllData = async (force: boolean = false, silent: boolean = false): Promise<void> => {
    // 1. Nếu đang có một lượt fetch đang chạy dở, trả về luôn Promise đó để tái sử dụng, tránh bắn thêm 6 request song song
    if (activeRefreshPromiseRef.current) {
      return activeRefreshPromiseRef.current;
    }

    // 2. Tránh làm mới quá dày đặc (trong vòng 3.5 giây) trừ khi được chỉ định force
    const now = Date.now();
    if (!force && now - lastRefreshTimestampRef.current < 3500) {
      return;
    }

    const executeRefresh = async () => {
      // Làm mới ngầm (định kỳ/khi quay lại tab) không bật cờ "đang đồng bộ" để tránh render lại toàn bộ ứng dụng
      if (!silent) setIsRefreshing(true);
      try {
        const shouldSkipProblems = isInAdminPortalRef.current;
        const [cloudClasses, cloudRelations, cloudStudents, cloudTopics, cloudProblems, cloudSubs, homeMedia, syncedNowMs] = await Promise.all([
          apiService.fetchClassrooms(),
          apiService.fetchClassStudents(),
          apiService.fetchStudents(),
          apiService.fetchTopics(),
          shouldSkipProblems ? Promise.resolve(null) : apiService.fetchProblems(),
          apiService.fetchSubmissions({ full: force }),
          apiService.fetchHomeMediaBundle({ force }),
          syncServerClock(),
        ]);

        setServerNowMs(syncedNowMs);

      // Chỉ cập nhật state khi dữ liệu thực sự thay đổi: tránh render lại toàn bộ ứng dụng mỗi 90 giây
      const sameJson = (a: unknown, b: unknown) => {
        try {
          return JSON.stringify(a) === JSON.stringify(b);
        } catch {
          return false;
        }
      };

      if (homeMedia?.banners) {
        setHomeBanners((prev) => (sameJson(prev, homeMedia.banners) ? prev : homeMedia.banners));
      }
      if (homeMedia?.countdowns) {
        setExamCountdowns((prev) => (sameJson(prev, homeMedia.countdowns) ? prev : homeMedia.countdowns));
      }

      if (cloudClasses) {
        setAllClasses((prev) => (sameJson(prev, cloudClasses) ? prev : cloudClasses));
        storageService.saveClasses(cloudClasses);
      }
      if (cloudRelations) {
        const classesForPrune = cloudClasses && cloudClasses.length > 0 ? cloudClasses : allClasses;
        const cleanedRelations = pruneExpiredClassMemberships(cloudRelations, classesForPrune, syncedNowMs);
        setClassStudents((prev) => (sameJson(prev, cleanedRelations) ? prev : cleanedRelations));
        storageService.saveClassStudents(cleanedRelations);
      }

      // Kiểm tra dự phòng phiên 1 thiết bị cho học sinh (~70 bytes khi không đổi, miễn trừ Admin/Teacher)
      if (!isAdminAuthenticated && currentStudent && !isExemptFromSingleDevice(currentStudent.role, false)) {
        verifyStudentDeviceSession(currentStudent)
          .then((sessionStatus) => {
            if (sessionStatus === 'kicked') {
              forceLogoutDueToOtherDevice();
            }
          })
          .catch(() => {});
      }
      if (cloudStudents || storageService.getStudents().length > 0) {
        const local = storageService.getStudents();
        const studentMap = new Map<string, StudentUser>();

        const getEmailKey = (s: StudentUser) => {
          const e = (s.email || '').trim().toLowerCase();
          if (e && e.includes('@')) return e;
          const u = (s.username || '').trim().toLowerCase();
          if (u && u.includes('@')) return u;
          return (s.id || '').trim().toLowerCase();
        };

        const upsertStudent = (s: StudentUser) => {
          const key = getEmailKey(s);
          if (!key) return;
          const existing = studentMap.get(key);
          if (!existing) {
            studentMap.set(key, s);
          } else {
            // Ưu tiên tài khoản Supabase Auth (UUID) hơn ID mock cũ "student_..."
            const isExistingUUID = existing.id && !existing.id.startsWith('student_');
            const isNewUUID = s.id && !s.id.startsWith('student_');
            const mergedRole = s.role || existing.role;
            if (isNewUUID && !isExistingUUID) {
              studentMap.set(key, { ...s, role: mergedRole });
            } else if (new Date(s.createdAt || 0).getTime() >= new Date(existing.createdAt || 0).getTime()) {
              studentMap.set(key, { ...s, role: mergedRole });
            } else {
              studentMap.set(key, { ...existing, role: mergedRole });
            }
          }
        };

        if (cloudStudents && cloudStudents.length > 0) {
          cloudStudents.forEach(upsertStudent);
        }
        local.forEach(upsertStudent);

        const mergedStudents = Array.from(studentMap.values()).filter((s) => {
          if (!s.username) return false;
          return Boolean((s.email && s.email.includes('@')) || (s.username && s.username.includes('@')));
        });
        setStudents((prev) => (sameJson(prev, mergedStudents) ? prev : mergedStudents));
        storageService.saveStudents(mergedStudents);

        // Luôn bảo vệ và cập nhật họ tên tùy chỉnh của học sinh từ Cloud nếu có
        const activeSession = storageService.getStudentSession();
        if (activeSession && cloudStudents && cloudStudents.length > 0) {
          const match = cloudStudents.find((s) =>
            (activeSession.id && s.id === activeSession.id) ||
            (activeSession.email && s.email && s.email.toLowerCase() === activeSession.email.toLowerCase()) ||
            (activeSession.username && s.username && s.username.toLowerCase() === activeSession.username.toLowerCase())
          );
          if (match?.fullName && match.fullName !== 'Học sinh' && match.fullName !== activeSession.fullName) {
            const custom = storageService.getStudentCustomName(activeSession.id, activeSession.email);
            const chosen = custom || match.fullName;
            const updated = { ...activeSession, fullName: chosen };
            setCurrentStudent(updated);
            storageService.setStudentSession(updated);
          }
        }
      }
      if (cloudTopics) {
        setAllTopics((prev) => (sameJson(prev, cloudTopics) ? prev : cloudTopics));
        storageService.saveTopics(cloudTopics);
      }
      if (cloudProblems) {
        const prevProblems = allProblemsRef.current;
        const prevProblemMap = new Map(prevProblems.map((p) => [p.id, p]));
        const enrichedProblems = cloudProblems.map((cp) => {
          if (cp.testCases && cp.testCases.length > 0) return cp;
          const current = prevProblemMap.get(cp.id);
          if (current?.testCases && current.testCases.length > 0) {
            return { ...cp, testCases: current.testCases };
          }
          return cp;
        });
        const problemSig = (p: Problem) =>
          [p.id, p.updatedAt, p.code, p.title, p.classId, p.topicId, p.testCases?.length || 0, p.attachedFile?.name || ''].join('|');
        const problemsUnchanged =
          prevProblems.length === enrichedProblems.length &&
          prevProblems.every((p, i) => problemSig(p) === problemSig(enrichedProblems[i]));
        if (!problemsUnchanged) {
          setAllProblems(enrichedProblems);
          setActiveProblem((curr) => {
            if (!curr) return enrichedProblems[0] || null;
            const updated = enrichedProblems.find((p) => p.id === curr.id);
            return updated || enrichedProblems[0] || null;
          });
        }
      }
      if (cloudSubs) {
        // Tự động làm sạch bài nộp của các tài khoản đã bị xóa khỏi hệ thống
        const currentStudentList = cloudStudents && cloudStudents.length > 0 ? cloudStudents : storageService.getStudents();
        const validStudentUsers = new Set(currentStudentList.map((s) => (s.username || '').trim().toLowerCase()));
        const validStudentEmails = new Set(currentStudentList.map((s) => (s.email || '').trim().toLowerCase()));
        const validStudentNames = new Set(currentStudentList.map((s) => (s.fullName || '').trim().toLowerCase()));
        const validStudentIds = new Set(currentStudentList.map((s) => (s.id || '').trim().toLowerCase()));

        const curSession = storageService.getStudentSession();
        if (curSession) {
          if (curSession.id) validStudentIds.add(curSession.id.trim().toLowerCase());
          if (curSession.username) validStudentUsers.add(curSession.username.trim().toLowerCase());
          if (curSession.email) validStudentEmails.add(curSession.email.trim().toLowerCase());
          if (curSession.fullName) validStudentNames.add(curSession.fullName.trim().toLowerCase());
        }

        const activeSubs = !(cloudStudents && cloudStudents.length > 0) ? cloudSubs : cloudSubs.filter((sub) => {
          if (sub.userId === 'admin_faminh' || sub.userName === 'Giáo viên FAMINH' || sub.userName?.startsWith('Giáo viên')) return true;
          const subUser = (sub.userId || '').trim().toLowerCase();
          const subName = (sub.userName || '').trim().toLowerCase();
          const matchId = Boolean(subUser && validStudentIds.has(subUser));
          const matchUser = Boolean(subUser && validStudentUsers.has(subUser));
          const matchEmail = Boolean(subUser && validStudentEmails.has(subUser));
          const matchName = Boolean(subName && validStudentNames.has(subName));
          return matchId || matchUser || matchEmail || matchName;
        });

        const prevSubs = allSubmissionsRef.current;
        const currentSubMap = new Map(prevSubs.map((s) => [s.id, s]));
        const enrichedSubs = activeSubs.map((sub) => {
          let updatedUserName = sub.userName;
          // Đồng bộ với tên mới nhất của học sinh hiện tại nếu bài nộp thuộc học sinh này
          if (
            curSession &&
            ((sub.userId && curSession.id && sub.userId.trim().toLowerCase() === curSession.id.trim().toLowerCase()) ||
              (sub.userId && curSession.username && sub.userId.trim().toLowerCase() === curSession.username.trim().toLowerCase()) ||
              (sub.userId && curSession.email && sub.userId.trim().toLowerCase() === curSession.email.trim().toLowerCase()))
          ) {
            const custom = storageService.getStudentCustomName(curSession.id, curSession.email);
            updatedUserName = custom || curSession.fullName || updatedUserName;
          }

          const localMatch = currentSubMap.get(sub.id);
          let res: Submission = {
            ...sub,
            userName: updatedUserName,
            sourceCode: sub.sourceCode || localMatch?.sourceCode || '',
          };
          if (res.testResults && res.testResults.length > 0) return res;
          if (localMatch?.testResults && localMatch.testResults.length > 0) {
            return { ...res, testResults: localMatch.testResults };
          }
          return res;
        });

        const subSig = (s: Submission) =>
          [s.id, s.userName, s.totalPointsEarned, s.passedCount, s.overallVerdict, s.testResults?.length || 0].join('|');
        const subsUnchanged =
          prevSubs.length === enrichedSubs.length &&
          prevSubs.every((s, i) => subSig(s) === subSig(enrichedSubs[i]));
        if (!subsUnchanged) {
          setAllSubmissions(enrichedSubs);
          storageService.saveSubmissions(enrichedSubs);
        }
      }
    } catch (err) {
      console.warn('[JudgeContext] Lỗi refreshAllData:', err);
    } finally {
      if (!silent) setIsRefreshing(false);
      isHydratedRef.current = true;
      lastRefreshTimestampRef.current = Date.now();
      activeRefreshPromiseRef.current = null;
    }
  };

    activeRefreshPromiseRef.current = executeRefresh();
    return activeRefreshPromiseRef.current;
  };

  /**
   * Làm mới NHẸ chỉ danh sách học sinh (vài trăm byte) - dùng cho bảng Quản lý học sinh.
   * Giáo viên: tự đẩy học sinh chỉ có trên máy này lên Cloud để máy khác nhìn thấy.
   */
  const PENDING_STUDENTS_KEY = 'faminh_pending_student_ids';
  const getPendingStudentIds = (): string[] => {
    try {
      const v = JSON.parse(localStorage.getItem(PENDING_STUDENTS_KEY) || '[]');
      return Array.isArray(v) ? v : [];
    } catch {
      return [];
    }
  };
  const setPendingStudentIds = (ids: string[]) => {
    try { localStorage.setItem(PENDING_STUDENTS_KEY, JSON.stringify(ids)); } catch {}
  };

  const refreshStudents = async (): Promise<void> => {
    try {
      const raw = await apiService.fetchRawCloudStudents();
      if (raw === null) return;

      // Cloud là chân lý; chỉ giữ thêm các tài khoản máy này mới tạo mà chưa upload được
      const pending = new Set(getPendingStudentIds());
      const studentMap = new Map<string, StudentUser>();
      raw.forEach((s) => studentMap.set((s.username || '').toLowerCase(), s));
      const unsynced: StudentUser[] = [];
      storageService.getStudents().forEach((s) => {
        const u = (s.username || '').toLowerCase();
        if (u && pending.has(s.id) && !studentMap.has(u)) {
          studentMap.set(u, s);
          unsynced.push(s);
        }
      });
      let merged = Array.from(studentMap.values()).filter((s) => s.username);

      if (unsynced.length > 0 && storageService.isAdminSessionActive()) {
        try {
          merged = await apiService.saveStudents(merged);
          setPendingStudentIds([]);
        } catch (e) {
          console.warn('[JudgeContext] Chưa đẩy được học sinh mới lên Cloud, sẽ thử lại:', e);
        }
      } else {
        setPendingStudentIds(Array.from(pending).filter((id) => unsynced.some((u) => u.id === id)));
      }
      storageService.saveStudents(merged);
      setStudents(merged);
    } catch (err) {
      console.warn('[JudgeContext] Lỗi refreshStudents:', err);
    }
  };

  // 1b. LẮNG NGHE REALTIME BROADCAST ĐÁ THIẾT BỊ CŨ (~1 GIÂY) — CHỈ ÁP DỤNG CHO HỌC SINH (MIỄN TRỪ ADMIN & GIÁO VIÊN)
  useEffect(() => {
    if (isAdminAuthenticated || role === 'ADMIN' || role === 'TEACHER') return;
    if (!currentStudent || isExemptFromSingleDevice(currentStudent.role, isAdminAuthenticated)) return;

    const unsubscribe = subscribeStudentSessionKick(currentStudent, () => {
      forceLogoutDueToOtherDevice();
    });

    // Đồng bộ giữa các tab trên cùng 1 trình duyệt: nếu 1 tab bị xóa session thì các tab khác cũng thoát theo
    const handleStorageSync = (e: StorageEvent) => {
      if (e.key === 'faminh_judge_student_session_v1' && !e.newValue) {
        setCurrentStudent(null);
        setActiveClassId(null);
        setActiveProblem(null);
        setIsAuthModalOpen(true);
      }
    };
    window.addEventListener('storage', handleStorageSync);

    return () => {
      unsubscribe();
      window.removeEventListener('storage', handleStorageSync);
    };
  }, [currentStudent?.id, currentStudent?.email, currentStudent?.role, isAdminAuthenticated, role]);

  // 1a. LẮNG NGHE THAY ĐỔI TRẠNG THÁI XÁC THỰC SUPABASE AUTH (OAuth Google & Email/Password)
  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      // 1. Nếu là TOKEN_REFRESHED (xảy ra khi chuyển tab/app hoặc Supabase tự làm mới JWT token ngầm):
      // Tuyệt đối không can thiệp, không query lại DB, không đổi vai trò và không đổi URL/hash của người dùng!
      if (event === 'TOKEN_REFRESHED') {
        return;
      }

      if (session?.user) {
        const u = session.user;
        const fullName = resolveStudentFullName(
          u.id,
          u.email,
          u.user_metadata?.custom_full_name || u.user_metadata?.full_name || u.user_metadata?.name
        );

        // Truy vấn vai trò (Role) trực tiếp từ Supabase Database
        const roleRes = await fetchUserRoleFromSupabase(u.id, u.email);
        const isSuperAdminRole = roleRes.role === 'admin';
        const isTeacherRole = roleRes.role === 'teacher';
        const isStaff = isSuperAdminRole || isTeacherRole || (roleRes.source === 'default' && storageService.isAdminSessionActive());

        // Kiểm tra xem người dùng có phải vừa đăng nhập qua Google OAuth hay không
        const isGoogleLogin = typeof window !== 'undefined' && (
          sessionStorage.getItem('faminh_pending_google_oauth_login') === 'true' ||
          localStorage.getItem('faminh_pending_google_oauth_login') === 'true'
        );
        if (isGoogleLogin && typeof window !== 'undefined') {
          sessionStorage.removeItem('faminh_pending_google_oauth_login');
          localStorage.removeItem('faminh_pending_google_oauth_login');
        }

        if (isStaff) {
          const resolvedRole: UserRole = isSuperAdminRole ? 'ADMIN' : 'TEACHER';
          setIsAdminAuthenticated(true);
          setRole(resolvedRole);
          if (u?.email) {
            setAdminEmail(u.email);
            storageService.setAdminEmail(u.email);
          }
          storageService.setAdminSessionActive(true);
          setCurrentStudent(null);
          setIsAuthModalOpen(false);

          const staffRecord: StudentUser = {
            id: u.id,
            fullName,
            username: u.email || u.id,
            email: u.email,
            password: '',
            createdAt: u.created_at || new Date().toISOString(),
            role: isSuperAdminRole ? 'admin' : 'teacher',
          };
          apiService.saveStudents([staffRecord]).catch(() => {});

          if (isGoogleLogin) {
            if (typeof window !== 'undefined') {
              const cleanHash = window.location.hash.replace(/^#\/?/, '');
              if (isSuperAdminRole) {
                if (!cleanHash.startsWith('super-admin') && !cleanHash.startsWith('admin')) {
                  window.location.hash = '#super-admin/overview';
                }
              } else if (!cleanHash.startsWith('admin') && cleanHash !== 'submissions') {
                window.location.hash = '#admin/classes';
              }
            }
            showToast(
              isSuperAdminRole ? 'FAMINH Admin' : 'Giáo viên Quản trị',
              isSuperAdminRole
                ? `Chào mừng ${fullName}! Đã mở không gian quản trị hệ thống FAMINH Admin.`
                : `Chào mừng Thầy/Cô ${fullName}! Đã mở không gian quản lý lớp học FAMINH.`,
              'success'
            );
          }
        } else {
          // Người dùng là HỌC SINH (Student)
          const studentUser: StudentUser = {
            id: u.id,
            fullName,
            username: u.email || u.id,
            email: u.email,
            password: '',
            createdAt: u.created_at || new Date().toISOString(),
            role: 'student',
          };

          // Nếu là đăng nhập mới qua Google OAuth -> đăng ký máy này làm thiết bị duy nhất & đá máy cũ
          if (isGoogleLogin) {
            isForcingDeviceKickRef.current = false;
            setIsSessionRevokedModalOpen(false);
            await claimStudentDeviceSession(studentUser);
          } else if (event === 'SIGNED_IN') {
            // Email/Password đã claim trong AuthModal; kiểm tra an toàn để tránh tab cũ chiếm lại phiên
            isForcingDeviceKickRef.current = false;
          }

          setCurrentStudent(studentUser);
          storageService.setStudentSession(studentUser);
          setIsAdminAuthenticated(false);
          setRole('USER');
          storageService.setAdminSessionActive(false);
          setIsAuthModalOpen(false);

          // Tự động lưu học sinh lên Cloud để Giáo viên & Admin có thể nhìn thấy
          apiService.saveStudents([studentUser]).catch(() => {});

          if (isGoogleLogin) {
            if (typeof window !== 'undefined') {
              const cleanHash = window.location.hash.replace(/^#\/?/, '');
              if (cleanHash.startsWith('admin') || window.location.pathname.startsWith('/admin') || window.location.pathname === '/login') {
                window.location.hash = '#classes';
              }
            }
            showToast('Đăng nhập thành công', `Chào mừng ${fullName}! Chúc em học tập tốt.`, 'success');
          }
        }
      } else if (event === 'SIGNED_OUT') {
        storageService.setAdminSessionActive(false);
        storageService.setAdminEmail(null);
        setAdminEmail(null);
        storageService.setStudentSession(null);
        setIsAdminAuthenticated(false);
        setCurrentStudent(null);
        setRole('USER');
        if (typeof window !== 'undefined') {
          sessionStorage.removeItem('faminh_pending_google_oauth_login');
          localStorage.removeItem('faminh_pending_google_oauth_login');
          window.location.hash = '#classes';
          window.history.pushState({}, '', '/#classes');
        }
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  // 1. Phục hồi và tự động đồng bộ dữ liệu khi khởi động (Auth Hydration & Cloud Sync)
  useEffect(() => {
    let isMounted = true;
    (async () => {
      try {
        // 1. Khôi phục phiên Supabase Auth (Email / Google OAuth)
        try {
          const { data: { session } } = await supabase.auth.getSession();
          if (session?.user) {
            // Xác thực xem user có thực sự còn tồn tại trên Supabase Auth hay đã bị xóa từ Dashboard
            const { data: userData, error: userErr } = await supabase.auth.getUser();
            if (userErr || !userData?.user) {
              console.warn('[JudgeContext] Tài khoản đã bị xóa khỏi Supabase Auth. Thu hồi phiên ngay.');
              storageService.setStudentSession(null);
              setCurrentStudent(null);
              setIsAdminAuthenticated(false);
              setRole('USER');
              if (isMounted) {
                setIsAuthModalOpen(true);
              }
              return;
            }

            const u = session.user;
            const fullName = resolveStudentFullName(
              u.id,
              u.email,
              u.user_metadata?.custom_full_name || u.user_metadata?.full_name || u.user_metadata?.name
            );

            // Kiểm tra vai trò từ Supabase Database
            const roleRes = await fetchUserRoleFromSupabase(u.id, u.email);
            const isSuperAdminRole = roleRes.role === 'admin';
            const isTeacherRole = roleRes.role === 'teacher';
            const isStaff = isSuperAdminRole || isTeacherRole || (roleRes.source === 'default' && storageService.isAdminSessionActive());

            if (isStaff) {
              const resolvedRole: UserRole = isSuperAdminRole ? 'ADMIN' : 'TEACHER';
              if (isMounted) {
                setIsAdminAuthenticated(true);
                setRole(resolvedRole);
                if (u?.email) {
                  setAdminEmail(u.email);
                  storageService.setAdminEmail(u.email);
                }
                storageService.setAdminSessionActive(true);
                setCurrentStudent(null);
                setIsAuthModalOpen(false);
              }
              const staffRecord: StudentUser = {
                id: u.id,
                fullName,
                username: u.email || u.id,
                email: u.email,
                password: '',
                createdAt: u.created_at || new Date().toISOString(),
                role: isSuperAdminRole ? 'admin' : 'teacher',
              };
              apiService.saveStudents([staffRecord]).catch(() => {});
            } else {
              const student: StudentUser = {
                id: u.id,
                fullName,
                username: u.email || u.id,
                email: u.email,
                password: '',
                createdAt: u.created_at || new Date().toISOString(),
                role: 'student',
              };

              // Nếu KHÔNG phải vừa redirect Google OAuth về -> kiểm tra xem tài khoản đã bị đăng nhập ở thiết bị khác lúc máy này đóng hay chưa
              const isPendingGoogleRedirect =
                typeof window !== 'undefined' &&
                (sessionStorage.getItem('faminh_pending_google_oauth_login') === 'true' ||
                  localStorage.getItem('faminh_pending_google_oauth_login') === 'true');

              if (!isPendingGoogleRedirect) {
                const verifyStatus = await verifyStudentDeviceSession(student, { force: true });
                if (verifyStatus === 'kicked') {
                  if (isMounted) {
                    forceLogoutDueToOtherDevice();
                  }
                  return;
                }
              }

              if (isMounted) {
                storageService.setStudentSession(student);
                setCurrentStudent(student);
                setIsAdminAuthenticated(false);
                setRole('USER');
                storageService.setAdminSessionActive(false);
                setIsAuthModalOpen(false);
              }
              apiService.saveStudents([student]).catch(() => {});
            }
          } else {
            // Không có session Supabase Auth hợp lệ
            const localStudent = storageService.getStudentSession();
            if (localStudent) {
              const isOAuthOrSupabase = Boolean(localStudent.email || localStudent.username?.includes('@'));
              if (isOAuthOrSupabase && apiService.isConfigured()) {
                console.warn('[JudgeContext] Tài khoản OAuth/Email không còn phiên Supabase hợp lệ. Hủy phiên cục bộ.');
                storageService.setStudentSession(null);
                setCurrentStudent(null);
                setIsAdminAuthenticated(false);
                setRole('USER');
                if (isMounted) {
                  setIsAuthModalOpen(true);
                }
              } else {
                if (isMounted) {
                  setCurrentStudent(localStudent);
                  setIsAdminAuthenticated(false);
                  setRole('USER');
                  setIsAuthModalOpen(false);
                }
              }
            } else {
              if (isMounted) {
                setIsAdminAuthenticated(false);
                setRole('USER');
                storageService.setAdminSessionActive(false);
                setIsAuthModalOpen(true);
              }
            }
          }
        } catch (e) {
          console.warn('[JudgeContext] Lỗi đọc session Supabase Auth:', e);
        }

        if (isMounted) {
          setIsAuthLoading(false);
        }

        // Luôn ưu tiên tải dữ liệu mới nhất từ Supabase Cloud (Single Source of Truth) trước tiên
        // Tuyệt đối không chạy syncAllToCloud trước refreshAllData để tránh thiết bị phụ (điện thoại) ghi đè dữ liệu cũ lên Cloud
        await refreshAllData(true);

        // Học sinh giữ nguyên phiên làm việc ổn định, tuyệt đối không tự ý ngắt phiên khi nạp trang
      } catch (err) {
        if (isMounted) {
          console.warn('Lỗi tải dữ liệu khởi động:', err);
          setIsAuthLoading(false);
        }
      }
    })();
    return () => {
      isMounted = false;
    };
  }, []);

  // 1c. TỰ ĐỘNG GIA HẠN THỜI HẠN TOKEN / PHIÊN (SLIDING TOKEN REFRESH)
  // Khi người dùng click, focus hoặc hoạt động, gia hạn cookie/token thêm 30 ngày để không bị hết hạn
  useEffect(() => {
    let lastActivityTime = 0;
    const handleActivity = () => {
      const now = Date.now();
      // Điều tiết (throttle): chỉ gia hạn nếu cách lần trước ít nhất 30 giây để không nghẽn luồng chính trên mỗi cú click chuột
      if (now - lastActivityTime < 30000) return;
      lastActivityTime = now;
      storageService.refreshSessionExpiry(currentStudent);
    };
    window.addEventListener('focus', handleActivity);
    window.addEventListener('click', handleActivity, { passive: true });
    const tokenRefreshTimer = setInterval(handleActivity, 60000); // 1 phút gia hạn 1 lần
    return () => {
      window.removeEventListener('focus', handleActivity);
      window.removeEventListener('click', handleActivity);
      clearInterval(tokenRefreshTimer);
    };
  }, [currentStudent]);

  // Luôn liên tục neo chặt phiên học sinh vào localStorage & cookies khi tài khoản đang đăng nhập
  useEffect(() => {
    if (currentStudent) {
      storageService.setStudentSession(currentStudent);
    }
  }, [currentStudent]);

  // 1.1 TỰ ĐỘNG LÀM MỚI DỮ LIỆU ĐÁM MÂY KHI CHUYỂN TAB HOẶC ĐỊNH KỲ (ĐẢM BẢO HỌC SINH & MÁY B LUÔN CÓ BÀI MỚI)
  useEffect(() => {
    let lastFocusTime = 0;
    const handleWindowFocus = () => {
      const now = Date.now();
      if (now - lastFocusTime < 25000) return; // Không spam refresh quá dồn dập khi click chuột qua lại giữa các cửa sổ
      lastFocusTime = now;
      refreshAllData(false, true).catch(() => {});

      // Kiểm tra xem tài khoản học sinh có bị xóa trên Supabase Auth Dashboard không
      if (currentStudent && (currentStudent.email || currentStudent.username?.includes('@')) && apiService.isConfigured()) {
        supabase.auth.getUser().then(({ data, error }) => {
          if (error || !data?.user) {
            console.warn('[JudgeContext] Phiên học sinh đã bị xóa trên Supabase Auth. Thu hồi phiên ngay lập tức.');
            storageService.setStudentSession(null);
            setCurrentStudent(null);
            setIsAuthModalOpen(true);
            showToast('Phiên làm việc kết thúc', 'Tài khoản của bạn đã bị xóa hoặc phiên làm việc đã hết hạn.', 'error');
          }
        }).catch(() => {});
      }
    };
    window.addEventListener('focus', handleWindowFocus);
    const periodicSync = setInterval(() => {
      // Tab đang ẩn thì không cần tải (tiết kiệm mạng/CPU); khi quay lại tab sự kiện focus sẽ làm mới ngay
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      refreshAllData(false, true).catch(() => {});
    }, 90000);

    return () => {
      window.removeEventListener('focus', handleWindowFocus);
      clearInterval(periodicSync);
    };
  }, []);

  // Ghi cục bộ được gộp lại (debounce): trước đây mỗi lần state đổi là ghi đồng bộ toàn bộ bài tập
  // (kèm test case, file đính kèm) vào localStorage + IndexedDB ngay trên luồng chính gây giật lag.
  useEffect(() => {
    if (!isHydratedRef.current) return;
    const timer = window.setTimeout(() => storageService.saveTopics(allTopics), 800);
    return () => window.clearTimeout(timer);
  }, [allTopics]);

  useEffect(() => {
    if (!isHydratedRef.current) return;
    const timer = window.setTimeout(() => storageService.saveProblems(allProblems), 1200);
    return () => window.clearTimeout(timer);
  }, [allProblems]);

  useEffect(() => {
    setStats(storageService.getUserStats(isAdminAuthenticated ? null : currentStudent, activeClassId, submissions));
  }, [submissions, isAdminAuthenticated, currentStudent, activeClassId]);

  const showToast = (title: string, message: string, type: ToastMessage['type'] = 'info') => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    setToasts((prev) => [...prev, { id, title, message, type }]);
    setTimeout(() => {
      removeToast(id);
    }, 4500);
  };

  const removeToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  // Học sinh Đăng nhập - Tìm kiếm đa tầng (React State, LocalStorage, Supabase Cloud)
  const loginStudent = async (username: string, password: string): Promise<{ success: boolean; message: string }> => {
    if (!username.trim() || !password.trim()) {
      return { success: false, message: 'Vui lòng nhập đầy đủ Tên đăng nhập và Mật khẩu!' };
    }

    const cleanUser = username.trim().toLowerCase();
    const cleanPass = password.trim();

    // Gom học sinh từ mọi nguồn (tránh độ trễ mạng hoặc bộ nhớ cục bộ)
    const studentMap = new Map<string, StudentUser>();
    storageService.getStudents().forEach((s) => studentMap.set((s.username || '').toLowerCase(), s));
    students.forEach((s) => studentMap.set((s.username || '').toLowerCase(), s));
    try {
      const cloudList = await apiService.fetchStudents();
      if (cloudList && cloudList.length > 0) {
        cloudList.forEach((s) => studentMap.set((s.username || '').toLowerCase(), s));
      }
    } catch {}

    const allStudents = Array.from(studentMap.values());
    const found = allStudents.find(
      (s) => s.username.toLowerCase() === cleanUser && (s.password || '123') === cleanPass
    );

    if (found) {
      // Dọn dẹp session admin cũ nếu có
      storageService.setAdminSessionActive(false);
      sessionStorage.removeItem('faminh_admin_verified_pass');
      setIsAdminAuthenticated(false);
      setRole('USER');
      isForcingDeviceKickRef.current = false;
      setIsSessionRevokedModalOpen(false);

      await claimStudentDeviceSession(found);
      setCurrentStudent(found);
      storageService.setStudentSession(found);
      setIsAuthModalOpen(false);

      // Đảm bảo học sinh đã đăng nhập được lưu đồng bộ vào bộ nhớ của máy này
      storageService.saveStudents(allStudents);

      // Tải dữ liệu lớp học ở chế độ nền: không bắt học sinh chờ ~10MB dữ liệu mới vào được web
      refreshAllData().catch((e) => console.warn('[JudgeContext] Lỗi tải nền sau đăng nhập học sinh:', e));

      showToast(
        'Đăng nhập thành công',
        `Chào mừng học sinh ${found.fullName}! Dữ liệu lớp học đã được cập nhật mới nhất.`,
        'success'
      );
      return { success: true, message: 'Đăng nhập thành công' };
    } else {
      return {
        success: false,
        message: 'Tên đăng nhập hoặc mật khẩu học sinh không chính xác! Vui lòng liên hệ Giáo viên nếu quên thông tin.',
      };
    }
  };

  // Học sinh Đăng xuất - Chỉ xóa session cục bộ của thiết bị này, tuyệt đối không xóa database hay ảnh hưởng máy khác
  const logoutStudent = (options?: { reason?: string } | any) => {
    supabase.auth.signOut({ scope: 'local' }).catch((e) => console.warn('[JudgeContext] Lỗi Supabase signOut:', e));
    resetDeviceSessionMemoryCache();
    storageService.setStudentSession(null);
    setCurrentStudent(null);
    setActiveClassId(null);
    setActiveProblem(null);
    setIsAuthModalOpen(true);
    setAuthModalTab('student');
    const customReason =
      options && typeof options === 'object' && 'reason' in options && typeof options.reason === 'string'
        ? options.reason
        : null;
    if (customReason) {
      showToast('Đã đăng xuất', customReason, 'info');
    } else {
      showToast('Đã đăng xuất', 'Đã đăng xuất tài khoản học sinh an toàn.', 'info');
    }
  };

  // Học sinh tự đổi họ và tên - Đồng bộ tức thì lên Cloud (cả học sinh và danh sách lớp) để Giáo viên nhìn thấy ngay
  const updateStudentName = async (newName: string): Promise<{ success: boolean; message: string }> => {
    const cleanName = (newName || '').trim();
    if (!cleanName) {
      showToast('Tên không hợp lệ', 'Họ và tên không được để trống!', 'error');
      return { success: false, message: 'Họ và tên không được để trống!' };
    }
    const student = currentStudent || storageService.getStudentSession();
    if (!student) {
      showToast('Chưa đăng nhập', 'Bạn chưa đăng nhập tài khoản học sinh!', 'warning');
      return { success: false, message: 'Bạn chưa đăng nhập tài khoản học sinh!' };
    }

    const updatedStudent: StudentUser = {
      ...student,
      fullName: cleanName,
    };

    // 0. Lưu vào bảng tên tùy chỉnh bền vững (không bao giờ bị reset khi logout/login)
    storageService.setStudentCustomName(student.id, student.email || student.username, cleanName);

    // 1. Cập nhật currentStudent và local student session
    setCurrentStudent(updatedStudent);
    storageService.setStudentSession(updatedStudent);

    // 2. Cập nhật trong danh sách students
    const currentStudents = students.length > 0 ? students : storageService.getStudents();
    const updatedStudents = currentStudents.map((s) => {
      if (s.id === student.id || (s.username && student.username && s.username.toLowerCase() === student.username.toLowerCase())) {
        return { ...s, fullName: cleanName };
      }
      return s;
    });
    setStudents(updatedStudents);
    storageService.saveStudents(updatedStudents);

    // 3. Cập nhật tên trong toàn bộ quan hệ lớp học (classStudents) của học sinh
    const currentClassStudents = classStudents.length > 0 ? classStudents : storageService.getClassStudents();
    const updatedClassStudents = currentClassStudents.map((cs) => {
      if (cs.studentId === student.id || (cs.studentUsername && student.username && cs.studentUsername.toLowerCase() === student.username.toLowerCase())) {
        return { ...cs, studentName: cleanName };
      }
      return cs;
    });
    setClassStudents(updatedClassStudents);
    storageService.saveClassStudents(updatedClassStudents);

    // 4. Cập nhật tên trong các bài nộp (submissions) của học sinh
    setAllSubmissions((prevSubs) => {
      const sId = (student.id || '').trim().toLowerCase();
      const sUser = (student.username || '').trim().toLowerCase();
      const sEmail = (student.email || '').trim().toLowerCase();
      const oldName = (student.fullName || '').trim().toLowerCase();

      const updatedSubs = prevSubs.map((sub) => {
        const subUser = (sub.userId || '').trim().toLowerCase();
        const subName = (sub.userName || '').trim().toLowerCase();

        const matchId = Boolean(sId && subUser && subUser === sId);
        const matchUser = Boolean(sUser && subUser && subUser === sUser);
        const matchEmail = Boolean(sEmail && subUser && subUser === sEmail);
        const matchOldName = Boolean(oldName && subName && subName === oldName);

        if (matchId || matchUser || matchEmail || matchOldName) {
          return { ...sub, userName: cleanName };
        }
        return sub;
      });
      storageService.saveSubmissions(updatedSubs);
      idbService.saveSubmissions(updatedSubs).catch(() => {});
      return updatedSubs;
    });

    // 5. Đồng bộ tức thì lên Supabase Cloud Database và Supabase Auth
    try {
      await Promise.all([
        apiService.saveStudents([updatedStudent]),
        apiService.saveClassStudents(updatedClassStudents),
        apiService.updateSubmissionsUserName(student.id, student.username, student.email, cleanName),
        supabase.auth.updateUser({ data: { custom_full_name: cleanName, full_name: cleanName, name: cleanName } }).catch(() => {}),
        student.id && student.id.includes('-')
          ? Promise.resolve(supabase.from('profiles').update({ full_name: cleanName }).eq('id', student.id)).catch(() => {})
          : Promise.resolve(),
        student.email
          ? Promise.resolve(supabase.from('profiles').update({ full_name: cleanName }).eq('email', student.email.toLowerCase().trim())).catch(() => {})
          : Promise.resolve(),
      ]);
    } catch (e) {
      console.warn('[JudgeContext] Lỗi đồng bộ đổi tên lên Cloud:', e);
    }

    showToast('Đổi tên thành công', `Họ và tên của em đã được cập nhật thành "${cleanName}"!`, 'success');
    return { success: true, message: 'Cập nhật tên thành công!' };
  };

  // Giáo viên tạo tài khoản Học sinh mới - Đồng bộ tức thì lên Cloud và bộ nhớ máy
  const addStudent = async (fullName: string, username: string, password: string): Promise<{ success: boolean; message: string }> => {
    if (!fullName.trim() || !username.trim() || !password.trim()) {
      return { success: false, message: 'Vui lòng điền đầy đủ Họ và tên, Tên đăng nhập và Mật khẩu!' };
    }
    const cleanUsername = username.trim().toLowerCase();

    // Gom học sinh: Cloud là chân lý; nếu mất mạng mới dùng dữ liệu máy này
    const studentMap = new Map<string, StudentUser>();
    const rawCloud = await apiService.fetchRawCloudStudents();
    if (rawCloud !== null) {
      rawCloud.forEach((s) => studentMap.set((s.username || '').toLowerCase(), s));
      const pendingIds = new Set(getPendingStudentIds());
      storageService.getStudents().forEach((s) => {
        const u = (s.username || '').toLowerCase();
        if (u && pendingIds.has(s.id) && !studentMap.has(u)) studentMap.set(u, s);
      });
    } else {
      storageService.getStudents().forEach((s) => studentMap.set((s.username || '').toLowerCase(), s));
      students.forEach((s) => studentMap.set((s.username || '').toLowerCase(), s));
    }

    if (studentMap.has(cleanUsername)) {
      const msg = `Tên đăng nhập "${cleanUsername}" đã tồn tại trên hệ thống! Vui lòng chọn tên đăng nhập khác.`;
      showToast('Trùng tên đăng nhập', msg, 'error');
      return { success: false, message: msg };
    }

    if (!cleanUsername.includes('@')) {
      const msg = 'Tài khoản bắt buộc phải đăng ký bằng địa chỉ Email/Gmail hợp lệ (chứa ký tự @)!';
      showToast('Email không hợp lệ', msg, 'error');
      return { success: false, message: msg };
    }

    const newStudent: StudentUser = {
      id: `student_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      fullName: fullName.trim(),
      username: cleanUsername,
      email: cleanUsername,
      password: password.trim(),
      createdAt: new Date().toISOString(),
      role: 'student',
    };

    studentMap.set(cleanUsername, newStudent);
    const nextList = [newStudent, ...Array.from(studentMap.values()).filter((s) => s.username.toLowerCase() !== cleanUsername)];
    storageService.saveStudents(nextList);
    setStudents(nextList);
    setPendingStudentIds([...getPendingStudentIds(), newStudent.id]);
    try {
      const savedList = await apiService.saveStudents(nextList);
      setStudents(savedList);
      setPendingStudentIds(getPendingStudentIds().filter((pid) => pid !== newStudent.id));
    } catch (err) {
      console.warn('[JudgeContext] Lỗi ghi học sinh mới lên Cloud:', err);
      showToast('Chưa đồng bộ được lên Cloud', 'Tài khoản mới mới chỉ lưu trên máy này. Hệ thống sẽ tự thử đồng bộ lại khi bảng Quản lý học sinh đang mở.', 'error');
      return { success: true, message: 'Tạo tài khoản thành công (chưa đồng bộ Cloud)' };
    }
    showToast('Cấp tài khoản thành công', `Đã tạo tài khoản cho học sinh ${newStudent.fullName} (${newStudent.username})`, 'success');
    return { success: true, message: 'Tạo tài khoản thành công' };
  };

  // Giáo viên đổi mật khẩu cho Học sinh
  const updateStudentPassword = async (id: string, newPassword: string): Promise<{ success: boolean; message: string }> => {
    if (!newPassword || !newPassword.trim()) {
      return { success: false, message: 'Vui lòng nhập mật khẩu mới!' };
    }
    const cleanPass = newPassword.trim();
    const baseList = (await apiService.fetchStudents()).map((s) => (s.id === id ? { ...s, password: cleanPass } : s));
    storageService.updateStudentPassword(id, cleanPass);
    let updatedList = baseList;
    try {
      updatedList = await apiService.saveStudents(baseList);
    } catch (e) {
      console.warn('[JudgeContext] Đổi mật khẩu: chưa đồng bộ được Cloud:', e);
      showToast('Chưa đồng bộ được lên Cloud', 'Mật khẩu mới mới chỉ lưu trên máy này, vui lòng thử lại khi có mạng.', 'error');
    }
    setStudents(updatedList);
    const target = updatedList.find((s) => s.id === id);
    showToast(
      'Đổi mật khẩu thành công',
      `Đã cập nhật mật khẩu mới cho học sinh ${target?.fullName || target?.username || ''}.`,
      'success'
    );
    return { success: true, message: 'Đổi mật khẩu thành công' };
  };

  // Admin tối cao phân quyền Giáo viên / Học sinh
  const updateUserRole = async (userId: string, email: string, newRole: 'teacher' | 'student'): Promise<void> => {
    if (!effectiveIsSuperAdmin) {
      showToast('Từ chối truy cập', 'Chỉ Admin tối cao mới có quyền phân quyền Giáo viên / Học sinh!', 'error');
      return;
    }
    const cleanEmail = (email || '').trim().toLowerCase();
    const targetUser = students.find(
      (s) => (userId && s.id === userId) || (cleanEmail && (s.email?.toLowerCase() === cleanEmail || s.username?.toLowerCase() === cleanEmail))
    );
    if (targetUser?.role === 'admin') {
      showToast('Được bảo vệ cấp hệ thống', 'Không thể thay đổi quyền của Admin tối cao trên giao diện web. Vui lòng chỉnh sửa trực tiếp trong Supabase nếu cần.', 'warning');
      return;
    }

    await apiService.updateUserRoleOnCloud(userId, cleanEmail, newRole);
    setStudents((prev) => {
      const next = prev.map((s) => {
        const sEmail = (s.email || s.username || '').trim().toLowerCase();
        if ((userId && s.id === userId) || (cleanEmail && sEmail === cleanEmail)) {
          return { ...s, role: newRole };
        }
        return s;
      });
      storageService.saveStudents(next);
      return next;
    });

    showToast(
      newRole === 'teacher' ? 'Đã cấp quyền Giáo viên' : 'Đã thu hồi quyền Giáo viên',
      newRole === 'teacher'
        ? `Tài khoản "${cleanEmail}" đã trở thành Giáo viên chính thức!`
        : `Tài khoản "${cleanEmail}" đã được chuyển về vai trò Học sinh.`,
      'success'
    );
  };

  // Admin chuyển giáo viên phụ trách cho 1 lớp học
  const reassignClassTeacher = async (classId: string, newTeacherEmail: string): Promise<void> => {
    if (!effectiveIsSuperAdmin) {
      showToast('Chỉ dành cho FAMINH Admin', 'Tài khoản giáo viên không có quyền chuyển giáo viên phụ trách lớp.', 'error');
      return;
    }
    const cleanEmail = normalizeOwnerEmail(newTeacherEmail);
    if (!cleanEmail || !cleanEmail.includes('@')) {
      showToast('Email không hợp lệ', 'Vui lòng chọn hoặc nhập email giáo viên hợp lệ.', 'error');
      return;
    }
    storageService.updateClass(classId, { teacherId: cleanEmail });
    const updated = storageService.getClassById(classId);
    if (updated) {
      try {
        await apiService.saveClassroom(updated);
      } catch (e) {
        console.warn('[JudgeContext] Lỗi lưu chuyển giáo viên lên Cloud:', e);
        showToast('Lỗi đồng bộ Cloud', 'Chưa thể cập nhật giáo viên phụ trách lên Cloud.', 'error');
        throw e;
      }
    }
    setAllClasses(storageService.getClasses());
    showToast(
      'Đã đổi giáo viên phụ trách',
      `Lớp "${updated?.className || classId}" hiện do ${cleanEmail} phụ trách.`,
      'success'
    );
  };

  // Admin xóa tài khoản người dùng (Xoá vĩnh viễn khỏi toàn bộ hệ thống; chỉ FAMINH Admin)
  const deleteStudent = async (id: string) => {
    if (!effectiveIsSuperAdmin) {
      showToast('Chỉ dành cho FAMINH Admin', 'Giáo viên chỉ có thể rút học sinh khỏi lớp của mình, không thể xóa vĩnh viễn tài khoản.', 'error');
      return;
    }
    const cleanTarget = (id || '').trim().toLowerCase();
    const studentToDelete =
      students.find((s) => (s.id && s.id.toLowerCase() === cleanTarget) || (s.username && s.username.toLowerCase() === cleanTarget) || (s.email && s.email.toLowerCase() === cleanTarget)) ||
      storageService.getStudents().find((s) => (s.id && s.id.toLowerCase() === cleanTarget) || (s.username && s.username.toLowerCase() === cleanTarget) || (s.email && s.email.toLowerCase() === cleanTarget));

    if (
      studentToDelete?.role === 'admin' ||
      (adminEmail && studentToDelete?.email?.toLowerCase() === adminEmail.toLowerCase())
    ) {
      showToast('Được bảo vệ cấp hệ thống', 'Không thể xóa tài khoản Quản trị viên đang đăng nhập trên web!', 'error');
      return;
    }

    const stuId = studentToDelete?.id || id;
    const stuUsername = studentToDelete?.username;
    const stuFullName = studentToDelete?.fullName;
    const stuEmail = studentToDelete?.email;

    // 1. Xóa khỏi danh sách học sinh & xóa tên tuỳ chỉnh
    storageService.deleteStudent(stuId, stuUsername, stuEmail);
    storageService.removeStudentCustomName(stuId, stuEmail || stuUsername);
    if (stuId && stuId.includes('-')) {
      Promise.resolve(supabase.from('profiles').delete().eq('id', stuId)).catch(() => {});
    }
    if (stuEmail) {
      Promise.resolve(supabase.from('profiles').delete().eq('email', stuEmail.toLowerCase().trim())).catch(() => {});
    }
    try {
      const removeIds = [stuId];
      if (stuUsername) removeIds.push(stuUsername);
      if (stuEmail && stuEmail !== stuUsername) removeIds.push(stuEmail);
      const updatedList = await apiService.saveStudents(storageService.getStudents(), removeIds);
      setStudents(updatedList);
    } catch (e) {
      console.warn('[JudgeContext] Xóa học sinh: chưa đồng bộ được Cloud:', e);
      setStudents(storageService.getStudents());
      showToast('Chưa đồng bộ được lên Cloud', 'Việc xóa học sinh chưa được cập nhật lên Cloud, vui lòng thử lại khi có mạng.', 'error');
    }

    // 2. Xóa khỏi mọi lớp học (Kéo danh sách mới nhất từ Cloud trước rồi mới xóa)
    await apiService.fetchClassStudents().catch(() => {});
    storageService.removeStudentFromAllClasses(stuId, stuUsername, stuEmail);
    const remainingClassStudents = storageService.getClassStudents();
    setClassStudents(remainingClassStudents);
    await apiService.saveClassStudents(remainingClassStudents, { replace: true });

    // 3. XÓA TOÀN BỘ LỊCH SỬ NỘP BÀI CỦA HỌC SINH NÀY (LocalStorage, IndexedDB, Supabase Cloud, React State)
    storageService.deleteSubmissionsForStudent(stuId, stuUsername, stuFullName, stuEmail);
    await apiService.deleteSubmissionsForStudent(stuId, stuUsername, stuFullName, stuEmail);
    setAllSubmissions((prev) =>
      prev.filter((sub) => {
        const subUid = (sub.userId || '').trim().toLowerCase();
        const subName = (sub.userName || '').trim().toLowerCase();
        const matchId = stuId && subUid === stuId.toLowerCase();
        const matchUser = stuUsername && subUid === stuUsername.toLowerCase();
        const matchEmail = stuEmail && subUid === stuEmail.toLowerCase();
        const matchName = stuFullName && subName === stuFullName.toLowerCase();
        return !(matchId || matchUser || matchEmail || matchName);
      })
    );

    // 4. Nếu tài khoản này đang đăng nhập trên trình duyệt hiện tại, thu hồi session
    const curSession = storageService.getStudentSession();
    if (curSession) {
      const curId = (curSession.id || '').trim().toLowerCase();
      const curUser = (curSession.username || '').trim().toLowerCase();
      const curEmail = (curSession.email || '').trim().toLowerCase();
      if (
        (stuId && curId === stuId.toLowerCase()) ||
        (stuUsername && (curUser === stuUsername.toLowerCase() || curId === stuUsername.toLowerCase())) ||
        (stuEmail && (curEmail === stuEmail.toLowerCase() || curUser === stuEmail.toLowerCase()))
      ) {
        storageService.clearStudentSession();
        setCurrentStudent(null);
      }
    }

    showToast('Đã xóa', `Đã xóa vĩnh viễn tài khoản "${stuFullName || stuUsername || ''}" khỏi hệ thống.`, 'info');
  };

  // Giáo viên (Admin) Đăng nhập - BẮT BUỘC ĐỐI CHIẾU TRỰC TIẾP VỚI DATABASE
  const loginAdmin = async (password: string): Promise<{ success: boolean; message: string }> => {
    if (!password || !password.trim()) {
      return { success: false, message: 'Vui lòng nhập mật mã quản trị viên!' };
    }

    const cleanPass = password.trim();
    // 1. Đối chiếu trực tiếp với Supabase Cloud Database qua API
    let isValid = await apiService.verifyAdminPassword(cleanPass);

    // Fallback chỉ khi không cấu hình Supabase Cloud hoặc offline
    if (!isValid && !apiService.isConfigured()) {
      isValid = cleanPass === storageService.getAdminPassword().trim();
    }

    if (isValid) {
      storageService.setAdminPassword(cleanPass);
      // Dọn dẹp session học sinh nếu có
      storageService.setStudentSession(null);
      setCurrentStudent(null);

      setIsAdminAuthenticated(true);
      setRole('ADMIN');
      storageService.setAdminSessionActive(true);
      sessionStorage.setItem('faminh_admin_verified_pass', cleanPass);
      try { localStorage.setItem('faminh_admin_verified_pass', cleanPass); } catch {}
      storageService.setCookie('faminh_admin_verified_pass', cleanPass, 30);
      setIsAuthModalOpen(false);

      // Tải dữ liệu mới nhất từ Cloud về thiết bị trước, sau đó mới đồng bộ các bài tập mới (nếu có)
      refreshAllData(true)
        .then(() => apiService.syncAllToCloud())
        .then((res) => {
          console.log('[JudgeContext] Đồng bộ tự động ngầm thành công:', res);
        })
        .catch((err) => {
          console.warn('[JudgeContext] Lỗi đồng bộ ngầm sau đăng nhập:', err);
        });

      showToast(
        'Xác thực thành công',
        'Chào mừng Quản trị viên! Hệ thống đã tự động bật đồng bộ toàn diện trên Cloud.',
        'success'
      );
      return { success: true, message: 'Đăng nhập thành công' };
    } else {
      // Đối chiếu sai mật khẩu: Chỉ từ chối quyền Admin, tuyệt đối không xóa session học sinh
      storageService.setAdminSessionActive(false);
      sessionStorage.removeItem('faminh_admin_verified_pass');
      try { localStorage.removeItem('faminh_admin_verified_pass'); } catch {}
      storageService.deleteCookie('faminh_admin_verified_pass');
      setIsAdminAuthenticated(false);
      showToast(
        'Từ chối truy cập',
        'Mật mã quản trị viên không chính xác trên Database. Vui lòng thử lại!',
        'error'
      );
      return { success: false, message: 'Mật mã quản trị viên không chính xác trên Database!' };
    }
  };

  // Quản trị viên / Giáo viên Đăng xuất - Chỉ giải phóng phiên, tuyệt đối không xóa dữ liệu lớp, bài tập hay học sinh
  const logoutAdmin = () => {
    supabase.auth.signOut({ scope: 'local' }).catch(() => {});
    storageService.setAdminSessionActive(false);
    storageService.setAdminEmail(null);
    setAdminEmail(null);
    sessionStorage.removeItem('faminh_admin_verified_pass');
    try { localStorage.removeItem('faminh_admin_verified_pass'); } catch {}
    storageService.deleteCookie('faminh_admin_verified_pass');
    setIsAdminAuthenticated(false);
    setRole('USER');
    setActiveClassId(null);
    if (typeof window !== 'undefined') {
      window.location.hash = '#classes';
      window.history.replaceState(null, '', '/#classes');
    }
    setIsAuthModalOpen(true);
    setAuthModalTab('student');
    showToast(
      'Đã đăng xuất',
      'Đã đăng xuất phiên làm việc an toàn.',
      'info'
    );
  };

  const changeAdminPassword = async (
    oldPass: string,
    newPass: string
  ): Promise<{ success: boolean; message: string }> => {
    // 1. Kiểm tra mật khẩu cũ trực tiếp qua Database
    let isOldValid = await apiService.verifyAdminPassword(oldPass);
    if (!isOldValid && !apiService.isConfigured() && oldPass.trim() === storageService.getAdminPassword().trim()) {
      isOldValid = true;
    }
    if (!isOldValid) {
      return { success: false, message: 'Mật mã hiện tại không đúng trên Database!' };
    }
    if (!newPass || newPass.trim().length < 6) {
      return { success: false, message: 'Mật mã mới phải có ít nhất 6 ký tự!' };
    }

    const cleanNewPass = newPass.trim();

    // 2. Cập nhật mật mã mới trực tiếp lên Database Supabase Cloud
    const updated = await apiService.updateAdminPasswordInDatabase(cleanNewPass);
    if (updated) {
      storageService.setAdminPassword(cleanNewPass);
      sessionStorage.setItem('faminh_admin_verified_pass', cleanNewPass);
      try { localStorage.setItem('faminh_admin_verified_pass', cleanNewPass); } catch {}
      storageService.setCookie('faminh_admin_verified_pass', cleanNewPass, 30);
      setIsChangePasswordModalOpen(false);
      showToast('Đổi mật mã thành công', 'Mật mã quản trị FAMINH mới đã được cập nhật an toàn lên Database đám mây.', 'success');
      return { success: true, message: 'Đổi mật mã thành công' };
    } else {
      return { success: false, message: 'Không thể kết nối đến Database để đổi mật mã mới! Vui lòng thử lại.' };
    }
  };

  const addTopic = async (topicData: Omit<Topic, 'id'>): Promise<Topic> => {
    if (!isAdminAuthenticated) {
      showToast('Không có quyền', 'Chỉ giáo viên hoặc quản trị viên mới được tạo chủ đề', 'error');
      throw new Error('Chỉ giáo viên hoặc quản trị viên mới được tạo chủ đề');
    }
    const classIds = topicData.classIds && topicData.classIds.length > 0
      ? topicData.classIds
      : (topicData.classId ? [topicData.classId] : ['ALL']);
    const ownerEmail = normalizeOwnerEmail(topicData.teacherId || adminEmail || storageService.getAdminEmail());

    const newTopic: Topic = {
      ...topicData,
      id: `topic_${Date.now()}`,
      classId: topicData.classId || classIds[0] || 'ALL',
      classIds,
      teacherId: ownerEmail,
    };
    const nextAllTopics = [...allTopics, newTopic];
    try {
      await apiService.saveTopics(nextAllTopics);
    } catch (e) {
      console.warn('Lỗi lưu chủ đề lên Cloud:', e);
    }
    setAllTopics(nextAllTopics);
    showToast('Thành công', `Đã tạo chủ đề "${newTopic.name}"`, 'success');
    return newTopic;
  };

  const updateTopic = async (id: string, updated: Partial<Topic>): Promise<void> => {
    if (!isAdminAuthenticated) return;
    const nextAllTopics = allTopics.map((t) => {
      if (t.id !== id) return t;
      const classIds = updated.classIds !== undefined
        ? updated.classIds
        : (updated.classId ? [updated.classId] : t.classIds || (t.classId ? [t.classId] : ['ALL']));
      const classId = updated.classId || classIds[0] || t.classId || 'ALL';
      return {
        ...t,
        ...updated,
        classId,
        classIds,
        teacherId: normalizeOwnerEmail(updated.teacherId || t.teacherId || adminEmail || storageService.getAdminEmail()),
      };
    });
    try {
      await apiService.saveTopics(nextAllTopics);
    } catch (e) {
      console.warn('Lỗi cập nhật chủ đề lên Cloud:', e);
    }
    setAllTopics(nextAllTopics);
    showToast('Thành công', 'Đã cập nhật chủ đề', 'success');
  };

  const deleteTopic = async (id: string): Promise<void> => {
    if (!isAdminAuthenticated) return;
    const nextAllTopics = allTopics.filter((t) => t.id !== id);
    try {
      await apiService.saveTopics(nextAllTopics);
    } catch (e) {
      console.warn('Lỗi xóa chủ đề trên Cloud:', e);
    }
    setAllTopics(nextAllTopics);
    showToast('Đã xóa', 'Đã xóa chủ đề được chọn', 'info');
  };

  const reorderTopics = async (topicIds: string[]): Promise<void> => {
    if (!isAdminAuthenticated) return;
    const orderMap = new Map<string, number>();
    topicIds.forEach((id, idx) => orderMap.set(id, idx + 1));
    const nextAllTopics = allTopics.map((t) =>
      orderMap.has(t.id) ? { ...t, order: orderMap.get(t.id)! } : t
    );
    try {
      await apiService.saveTopics(nextAllTopics);
    } catch (e) {
      console.warn('Lỗi lưu thứ tự chủ đề lên Cloud:', e);
    }
    setAllTopics(nextAllTopics);
  };

  const addProblem = async (probData: Omit<Problem, 'id' | 'createdAt' | 'updatedAt'>): Promise<Problem> => {
    if (!isAdminAuthenticated) {
      throw new Error('Chỉ giáo viên hoặc quản trị viên mới có quyền tạo đề bài');
    }

    const cleanCode = (probData.code || '').trim().toUpperCase().replace(/\s+/g, '_');
    const duplicate = allProblems.find((p) => (p.code || '').trim().toUpperCase() === cleanCode);
    if (duplicate) {
      const dupTopic = duplicate.topicId ? allTopics.find((t) => t.id === duplicate.topicId) : null;
      const topicInfo = dupTopic ? ` trong chủ đề "${dupTopic.name}"` : '';
      const err = new Error(`Mã bài tập "${cleanCode}" đã tồn tại trên hệ thống${topicInfo}. Vui lòng chọn mã khác (ví dụ: CD2_${cleanCode}).`);
      showToast('Trùng mã bài tập', err.message, 'warning');
      throw err;
    }

    let targetClassId = probData.classId;
    if (!targetClassId || targetClassId === 'class_default_faminh') {
      if (activeClassId) {
        targetClassId = activeClassId;
      } else if (probData.topicId) {
        const parentTopic = allTopics.find((t) => t.id === probData.topicId);
        if (parentTopic) {
          const ids = parentTopic.classIds && parentTopic.classIds.length > 0
            ? parentTopic.classIds
            : (parentTopic.classId ? [parentTopic.classId] : []);
          if (ids[0] && ids[0] !== 'ALL') {
            targetClassId = ids[0];
          }
        }
      }
    }
    if (!targetClassId || targetClassId === 'class_default_faminh') targetClassId = 'ALL';

    const ownerEmail = normalizeOwnerEmail(probData.teacherId || adminEmail || storageService.getAdminEmail());
    const newProblem: Problem = {
      ...probData,
      code: cleanCode,
      classId: targetClassId,
      teacherId: ownerEmail,
      author: probData.author || ownerEmail,
      id: `prob_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    try {
      // 1. BẮT BUỘC AWAIT ĐỂ LƯU THÀNH CÔNG VÀO DATABASE THỰC TẾ TRƯỚC
      await apiService.saveProblem(newProblem);
      if (newProblem.testCases && newProblem.testCases.length > 0) {
        await apiService.saveTestCases(newProblem.id, newProblem.testCases);
      }
      await storageService.saveProblems([newProblem, ...allProblems]);

      // 2. SAU KHI DATABASE LƯU XONG THÌ MỚI UPDATE STATE TRÊN GIAO DIỆN
      setAllProblems((prev) => [newProblem, ...prev]);
      showToast('Đã thêm bài tập', `Đã tạo thành công bài [${newProblem.code}] ${newProblem.title}`, 'success');
      return newProblem;
    } catch (err: unknown) {
      let msg = (err as Error)?.message || 'Lỗi khi lưu bài tập vào cơ sở dữ liệu';
      if (msg.includes('23505') || msg.includes('problems_code_key') || msg.includes('duplicate key')) {
        msg = `Mã bài tập "${newProblem.code}" đã tồn tại trên hệ thống. Vui lòng chọn mã khác.`;
      }
      showToast('Lỗi thêm bài tập', msg, 'error');
      throw err;
    }
  };

  const updateProblem = async (id: string, updated: Partial<Problem>): Promise<void> => {
    if (!isAdminAuthenticated) return;

    const existing = allProblems.find((p) => p.id === id);
    if (!existing) return;

    if (updated.code) {
      const cleanCode = updated.code.trim().toUpperCase().replace(/\s+/g, '_');
      const duplicate = allProblems.find(
        (p) => p.id !== id && (p.code || '').trim().toUpperCase() === cleanCode
      );
      if (duplicate) {
        const err = new Error(`Mã bài tập "${cleanCode}" đã bị trùng với bài tập khác.`);
        showToast('Trùng mã bài tập', err.message, 'warning');
        throw err;
      }
      updated.code = cleanCode;
    }

    // BẢO VỆ TEST CASES: Không bao giờ để một cập nhật bài tập thông thường làm mất bộ test case đang có
    const hasRealContent = (tests?: TestCase[] | null) =>
      Boolean(tests && tests.length > 0 && tests.some((t) => (t.input && t.input.trim()) || (t.expectedOutput && t.expectedOutput.trim())));

    let mergedTestCases =
      updated.testCases !== undefined
        ? updated.testCases
        : (existing.testCases && existing.testCases.length > 0 ? existing.testCases : []);

    if (updated.testCases === undefined && !hasRealContent(mergedTestCases)) {
      const idbTests = await idbService.getTestCases(id);
      if (hasRealContent(idbTests)) {
        mergedTestCases = idbTests!;
      }
    }

    const updatedProblem: Problem = {
      ...existing,
      ...updated,
      teacherId: normalizeOwnerEmail(updated.teacherId || existing.teacherId || existing.author || adminEmail || storageService.getAdminEmail()),
      testCases: mergedTestCases,
      updatedAt: new Date().toISOString(),
    };

    try {
      // 1. BẮT BUỘC AWAIT ĐỂ LƯU THÀNH CÔNG VÀO DATABASE THỰC TẾ TRƯỚC (Chạy song song saveProblem & saveTestCases)
      await Promise.all([
        apiService.saveProblem(updatedProblem),
        updated.testCases && hasRealContent(updated.testCases)
          ? apiService.saveTestCases(id, updated.testCases)
          : Promise.resolve(),
      ]);

      const nextList = allProblems.map((p) => (p.id === id ? updatedProblem : p));
      await storageService.saveProblems(nextList);

      // 2. SAU ĐÓ MỚI CẬP NHẬT STATE TRÊN GIAO DIỆN
      setAllProblems(nextList);
      if (activeProblem?.id === id) {
        setActiveProblem(updatedProblem);
      }
      showToast('Đã cập nhật', 'Cập nhật nội dung bài tập thành công', 'success');
    } catch (err: unknown) {
      let msg = (err as Error)?.message || 'Lỗi khi cập nhật bài tập vào Database';
      if (msg.includes('23505') || msg.includes('problems_code_key') || msg.includes('duplicate key')) {
        msg = `Mã bài tập "${updatedProblem.code}" đã bị trùng với bài khác. Vui lòng chọn mã khác.`;
      }
      showToast('Lỗi cập nhật bài tập', msg, 'error');
      throw err;
    }
  };

  const deleteProblem = async (id: string): Promise<void> => {
    if (!isAdminAuthenticated) return;

    try {
      // 1. BẮT BUỘC AWAIT XÓA TRONG DATABASE THỰC TẾ TRƯỚC
      await apiService.deleteProblem(id);
      const remaining = allProblemsRef.current.filter((p) => p.id !== id);
      // Dùng cập nhật dạng hàm (prev) để không ghi đè nhầm bởi state cũ khi có lượt làm mới đang chạy song song
      setAllProblems((prev) => prev.filter((p) => p.id !== id));
      storageService.saveProblems(remaining);

      // 2. UPDATE STATE TRÊN GIAO DIỆN
      if (activeProblem?.id === id) {
        setActiveProblem(remaining[0] || null);
      }
      showToast('Đã xóa', 'Đã xóa bài tập khỏi hệ thống', 'info');
    } catch (err: unknown) {
      const msg = (err as Error)?.message || 'Lỗi khi xóa bài tập khỏi Database';
      showToast('Lỗi xóa bài tập', msg, 'error');
      throw err;
    }
  };

  const submitCode = async (
    problemId: string,
    code: string,
    language: SupportedLanguage,
    onProgress?: GradingProgressCallback
  ): Promise<Submission> => {
    // CƠ CHẾ "LƯỚI ĐIỆN": Kiểm tra tài khoản khi học sinh nộp bài
    const isSessionValid = await checkActionTriggeredSession();
    if (!isSessionValid) {
      throw new Error('Phiên đăng nhập đã hết hạn hoặc tài khoản đã được thu hồi. Vui lòng liên hệ Giáo viên để biết thêm chi tiết.');
    }

    let problem = allProblems.find((p) => p.id === problemId);
    if (!problem) {
      throw new Error('Không tìm thấy bài tập để chấm');
    }
    const activeProblem: Problem = problem;

    // Nạp đầy đủ từ Database nếu problem trong React state chưa có test hoặc test bị rỗng nội dung input/output
    const hasRealContent = (tests?: TestCase[] | null) =>
      Boolean(tests && tests.length > 0 && tests.some((t) => (t.input && t.input.trim().length > 0) || (t.expectedOutput && t.expectedOutput.trim().length > 0)));

    let submission: Submission | null = null;
    const targetUserId = isAdminAuthenticated ? 'admin_faminh' : (currentStudent?.id || currentStudent?.username || 'student_01');
    const targetUserName = isAdminAuthenticated ? 'Giáo viên FAMINH' : (currentStudent?.fullName || 'Học sinh');
    const targetClassId = activeClassId || (activeProblem.classId !== 'class_default_faminh' ? activeProblem.classId : undefined);

    // ƯU TIÊN #1: CHẤM BẢO MẬT & SIÊU TỐC QUA HÀNG ĐỢI (ASYNC QUEUE + SUPABASE REALTIME)
    // Phản hồi nhận bài trong < 50ms, lắng nghe Realtime từ Worker VPS với độ trễ tối thiểu
    if (typeof window !== 'undefined' && window.location.protocol.startsWith('http')) {
      try {
        const estTotal = activeProblem.testCases?.length || 20;

        onProgress?.(0, estTotal, {
          testId: 'queue_pending',
          testName: 'Đang tiếp nhận...',
          verdict: 'PENDING' as any,
          time: 0,
          memory: 0,
          pointsEarned: 0,
          maxPoints: 1,
        });

        const enqueueRes = await fetch('/api/grade', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Themis-Client': 'themis-web-oj',
            ...apiService.getAntiCacheHeaders(),
          },
          body: JSON.stringify({
            problemId: activeProblem.id,
            code,
            language,
            userId: targetUserId,
            userName: targetUserName,
            classId: targetClassId,
            async: true,
          }),
        });

        if (enqueueRes.ok) {
          const queueInfo = await enqueueRes.json();
          const targetSubId = queueInfo.submissionId || queueInfo.id;
          const actualTotalTests = Number(queueInfo.totalTests) || estTotal;

          if (targetSubId) {
            submission = await new Promise<Submission | null>((resolve) => {
              let isFinished = false;
              let realtimeChannel: any = null;
              let pollTimer: any = null;
              let fallbackTriggerTimer: any = null;

              const cleanup = () => {
                if (isFinished) return;
                isFinished = true;
                if (pollTimer) clearInterval(pollTimer);
                if (fallbackTriggerTimer) clearTimeout(fallbackTriggerTimer);
                if (realtimeChannel) {
                  try {
                    supabase.removeChannel(realtimeChannel);
                  } catch {}
                }
              };

              const handleCompleted = (subData: any) => {
                if (isFinished) return;
                cleanup();

                let rawResults: any[] = [];
                if (Array.isArray(subData.test_results)) {
                  rawResults = subData.test_results;
                } else if (Array.isArray(subData.testResults)) {
                  rawResults = subData.testResults;
                } else if (typeof subData.test_results === 'string' && subData.test_results.trim()) {
                  try {
                    const parsed = JSON.parse(subData.test_results);
                    if (Array.isArray(parsed)) rawResults = parsed;
                  } catch {}
                } else if (typeof subData.testResults === 'string' && subData.testResults.trim()) {
                  try {
                    const parsed = JSON.parse(subData.testResults);
                    if (Array.isArray(parsed)) rawResults = parsed;
                  } catch {}
                }

                const normalizedTestResults = rawResults.map((tr: any) => ({
                  ...tr,
                  time: typeof tr.time === 'number' ? tr.time : (typeof tr.executionTime === 'number' ? tr.executionTime : 0.005),
                  executionTime: typeof tr.executionTime === 'number' ? tr.executionTime : (typeof tr.time === 'number' ? tr.time : 0.005),
                  memory: typeof tr.memory === 'number' ? tr.memory : 1.0,
                  pointsEarned: typeof tr.pointsEarned === 'number' ? tr.pointsEarned : (typeof tr.points_earned === 'number' ? tr.points_earned : (typeof tr.points === 'number' && tr.verdict === 'AC' ? tr.points : 0)),
                  maxPoints: typeof tr.maxPoints === 'number' ? tr.maxPoints : (typeof tr.max_points === 'number' ? tr.max_points : (typeof tr.points === 'number' ? tr.points : 1)),
                  verdict: tr.verdict || (tr.statusId === 3 ? 'AC' : 'WA'),
                }));

                const earnedPts = subData.totalPointsEarned !== undefined
                  ? Number(subData.totalPointsEarned)
                  : (subData.total_points_earned !== undefined ? Number(subData.total_points_earned) : 0);

                const maxPts = subData.maxTotalPoints !== undefined
                  ? Number(subData.maxTotalPoints)
                  : (subData.max_total_points !== undefined ? Number(subData.max_total_points) : (activeProblem.totalPoints || 10));

                const passed = subData.passedCount !== undefined
                  ? Number(subData.passedCount)
                  : (subData.passed_count !== undefined ? Number(subData.passed_count) : normalizedTestResults.filter(r => r.verdict === 'AC').length);

                const total = subData.totalTests !== undefined
                  ? Number(subData.totalTests)
                  : (subData.total_tests !== undefined ? Number(subData.total_tests) : (normalizedTestResults.length || actualTotalTests));

                const isServerError = subData.status === 'ERROR';
                const finalVerdict = isServerError
                  ? 'SYS'
                  : (subData.overallVerdict || subData.verdict || (passed === total && total > 0 ? 'AC' : 'WA'));

                const finalSub: Submission = {
                  id: subData.id || targetSubId,
                  problemId: subData.problem_id || subData.problemId || activeProblem.id,
                  problemCode: subData.problem_code || subData.problemCode || activeProblem.code,
                  problemTitle: subData.problem_title || subData.problemTitle || activeProblem.title,
                  userId: subData.user_id || subData.userId || targetUserId,
                  userName: subData.user_name || subData.userName || targetUserName,
                  classId: subData.class_id || subData.classId || targetClassId,
                  language: subData.language || language,
                  sourceCode: subData.source_code || subData.sourceCode || code,
                  submittedAt: subData.submitted_at || subData.submittedAt || new Date().toISOString(),
                  status: 'COMPLETED',
                  totalPointsEarned: earnedPts,
                  maxTotalPoints: maxPts,
                  passedCount: passed,
                  totalTests: total,
                  overallVerdict: finalVerdict,
                  executionTime: Number(subData.execution_time) || Number(subData.executionTime) || Number(subData.time) || 0,
                  memory: Number(subData.memory) || 0,
                  compilationMessage: subData.compilation_message || subData.compilationMessage,
                  testResults: normalizedTestResults,
                  freopenHandled: subData.freopenHandled,
                };

                if (normalizedTestResults.length > 0) {
                  const lastTr = normalizedTestResults[normalizedTestResults.length - 1];
                  onProgress?.(normalizedTestResults.length, normalizedTestResults.length, lastTr);
                  if ((activeProblem.testCases?.length || 0) !== normalizedTestResults.length) {
                    const syncedMeta: TestCase[] = normalizedTestResults.map((tr: any, idx: number) => ({
                      id: tr.testId || `${activeProblem.id}_tc_${idx + 1}`,
                      name: tr.testName || `Test #${String(idx + 1).padStart(2, '0')}`,
                      input: '',
                      expectedOutput: '',
                      points: Number(tr.maxPoints) || 1,
                      isHidden: true,
                    }));
                    setAllProblems((prev) =>
                      prev.map((p) => (p.id === problemId && (p.testCases?.length || 0) < syncedMeta.length ? { ...p, testCases: syncedMeta } : p))
                    );
                  }
                }
                resolve(finalSub);
              };

              // A. Lắng nghe qua Supabase Realtime WebSocket (nhận trong vài mili-giây)
              try {
                realtimeChannel = supabase
                  .channel(`sub_rt_${targetSubId}`)
                  .on(
                    'postgres_changes',
                    {
                      event: 'UPDATE',
                      schema: 'public',
                      table: 'submissions',
                      filter: `id=eq.${targetSubId}`,
                    },
                    (payload) => {
                      const updated = payload.new;
                      if (!updated) return;
                      if (updated.status === 'RUNNING') {
                        onProgress?.(1, actualTotalTests, {
                          testId: 'running',
                          testName: 'Máy chủ VPS đang chấm...',
                          verdict: 'RUNNING' as any,
                          time: 0,
                          memory: 0,
                          pointsEarned: 0,
                          maxPoints: 1,
                        });
                      } else if (updated.status === 'COMPLETED' || updated.status === 'ERROR') {
                        handleCompleted(updated);
                      }
                    }
                  )
                  .subscribe();
              } catch (rtErr) {
                console.warn('[Realtime Subscription Warning]:', rtErr);
              }

              // B. Polling dự phòng siêu nhẹ (~45 byte hỏi cột `status` mỗi 1.5s; chỉ tải đầy đủ 1 lần khi COMPLETED)
              pollTimer = setInterval(async () => {
                if (isFinished) return;
                try {
                  const st = await apiService.fetchSubmissionStatus(targetSubId);
                  if (st === 'COMPLETED' || st === 'ERROR') {
                    const full = await apiService.fetchSubmissionById(targetSubId);
                    if (full) {
                      handleCompleted(full);
                      void apiService.pruneUserProblemSubmissions(targetUserId, activeProblem.id, 3);
                    }
                  }
                } catch {}
              }, 1500);

              // C. Tự phục hồi: Nếu sau 4.5s bài nộp vẫn ở trạng thái PENDING (chưa có Worker VPS nhận),
              // mới kích hoạt Serverless fallback tự chấm. Nếu Worker đã nhận (RUNNING) thì chờ Worker hoàn tất.
              fallbackTriggerTimer = setTimeout(async () => {
                if (isFinished) return;
                try {
                  const st = await apiService.fetchSubmissionStatus(targetSubId);
                  if (st === 'COMPLETED' || st === 'ERROR') {
                    const full = await apiService.fetchSubmissionById(targetSubId);
                    if (full) handleCompleted(full);
                    return;
                  }
                  if (st === 'RUNNING') {
                    return;
                  }
                  const fallbackGradeRes = await fetch('/api/grade', {
                    method: 'POST',
                    headers: {
                      'Content-Type': 'application/json',
                      'X-Themis-Client': 'themis-web-oj',
                      ...apiService.getAntiCacheHeaders(),
                    },
                    body: JSON.stringify({
                      problemId: activeProblem.id,
                      code,
                      language,
                      userId: targetUserId,
                      userName: targetUserName,
                      classId: targetClassId,
                      submissionId: targetSubId,
                    }),
                  });
                  if (fallbackGradeRes.ok) {
                    const fallbackData = await fallbackGradeRes.json();
                    if (fallbackData && fallbackData.id) {
                      handleCompleted(fallbackData);
                    }
                  }
                } catch (fbErr) {
                  console.warn('[Self-Healing Fallback Error]:', fbErr);
                }
              }, 4500);

              // Timeout tối đa 95 giây để đủ thời gian cho bài test siêu nặng (nhiều lô ~60MB như NTO)
              // tránh ngắt ngang khi VPS vẫn đang chấm và tạo bài nộp dự phòng trùng lặp
              setTimeout(() => {
                if (!isFinished) {
                  cleanup();
                  resolve(null);
                }
              }, 95000);
            });
          }
        }
      } catch (serverErr) {
        console.warn('[Server-side Queue Error]:', serverErr);
      }
    }

    // NẾU SERVER-SIDE GRADING CHƯA KHẢ DỤNG (HOẶC LOCAL/OFFLINE), TỰ ĐỘNG DỰ PHÒNG VỀ CLIENT-SIDE GRADING
    if (!submission) {
      const hasStorageZipPointer = (tests?: TestCase[] | null) =>
        Boolean(
          tests &&
            tests.some(
              (t) =>
                (typeof t.input === 'string' && t.input.startsWith('__STORAGE_ZIP__:')) ||
                (typeof t.expectedOutput === 'string' && t.expectedOutput.startsWith('__STORAGE_ZIP__:'))
            )
        );

      if (!hasRealContent(problem.testCases)) {
        // 1. Thử lấy từ IndexedDB
        let savedTests = await idbService.getTestCases(problem.id);
        // 2. Nếu IndexedDB không có hoặc chỉ chứa test rỗng, bắt buộc nạp ngay từ Cloud
        if (!hasRealContent(savedTests)) {
          savedTests = await apiService.fetchTestCases(problem.id);
        }
        if (hasRealContent(savedTests)) {
          problem = { ...problem, testCases: savedTests! };
          setAllProblems((prev) =>
            prev.map((p) => (p.id === problemId ? { ...p, testCases: savedTests! } : p))
          );
        }
      }

      // Bảo vệ tuyệt đối: Bài dùng kho .ZIP chuẩn VNOI (__STORAGE_ZIP__:) CHỈ ĐƯỢC CHẤM TRÊN SERVER/VPS.
      // Tuyệt đối không ném chuỗi con trỏ __STORAGE_ZIP__: vào trình biên dịch ở client để tránh lỗi 0/20 WA giả!
      if (hasStorageZipPointer(problem.testCases)) {
        showToast(
          'Máy chủ chấm bài đang bận',
          'Bài tập này dùng gói test .ZIP lớn nên cần máy chấm VPS xử lý. Vui lòng chờ vài giây rồi bấm Nộp bài lại.',
          'warning'
        );
        throw new Error(
          'Máy chủ chấm bài VPS đang bận hoặc tạm quá tải khi xử lý bộ test .ZIP lớn. Vui lòng thử nộp lại sau vài giây!'
        );
      }

      // Bảo vệ tuyệt đối: Nếu bài tập chưa có test case có dữ liệu thật, không bao giờ chấm lụi thành đúng hết
      if (!hasRealContent(problem.testCases)) {
        throw new Error(
          'Bài tập này chưa có dữ liệu Test Case thực tế (Input/Output) để chấm điểm. Vui lòng thông báo Giáo viên nạp bộ test case trước khi nộp bài!'
        );
      }

      submission = await gradeSubmission(
        problem,
        code,
        language,
        targetUserId,
        targetUserName,
        onProgress
      );
      submission.classId = targetClassId;

      // Lưu bài nộp vào Database khi chấm tại client
      try {
        await apiService.saveSubmission(submission);
      } catch (err: unknown) {
        const msg = (err as Error)?.message || 'Lỗi lưu bài nộp vào Database';
        console.error('[submitCode] Lỗi lưu Database:', err);
        showToast('Lỗi lưu Database', `Không thể lưu kết quả nộp bài: ${msg}`, 'error');
        throw new Error(`Lỗi lưu Database: ${msg}`);
      }
    }

    // Lưu vào bộ nhớ cục bộ để xem lại lịch sử
    await storageService.saveSubmission(submission);

    // CẬP NHẬT STATE SUBMISSIONS VÀO REACT
    setAllSubmissions((prev) => [submission!, ...prev]);


    if (submission.passedCount === submission.totalTests && submission.totalTests > 0) {
      confetti({
        particleCount: 100,
        spread: 70,
        origin: { y: 0.6 },
      });
      showToast(
        'Chúc mừng! Điểm tối đa!',
        `Bạn đã vượt qua ${submission.totalTests}/${submission.totalTests} test case (${submission.totalPointsEarned}/${submission.maxTotalPoints} điểm)`,
        'success'
      );
    } else if (submission.passedCount > 0) {
      showToast(
        'Đã chấm xong (Chấm một phần)',
        `Đúng ${submission.passedCount}/${submission.totalTests} test. Đạt ${submission.totalPointsEarned}/${submission.maxTotalPoints} điểm.`,
        'warning'
      );
    } else if (submission.overallVerdict === 'CE') {
      showToast('Lỗi biên dịch (CE)', 'Mã nguồn bị lỗi khi biên dịch. Hãy xem chi tiết bên dưới.', 'error');
    } else if (submission.overallVerdict === 'SYS') {
      showToast(
        'Lỗi máy chủ chấm bài (SYS)',
        submission.compilationMessage || 'Máy chủ chấm bài VPS đang gặp sự cố hoặc đầy bộ nhớ. Vui lòng thử lại sau.',
        'error'
      );
    } else {
      showToast(
        'Chưa đạt test nào (0 điểm)',
        `Kết quả kiểm thử không khớp (${submission.overallVerdict}). Hãy kiểm tra lại thuật toán.`,
        'error'
      );
    }

    return submission;
  };

  const getProblemStatus = (problemId: string): 'UNSOLVED' | 'PARTIAL' | 'SOLVED' => {
    const prob = problems.find((p) => p.id === problemId);
    const maxPoints = prob?.totalPoints || 10;

    let relevantSubs = submissions.filter(
      (s) => s.problemId === problemId || (prob && s.problemCode && s.problemCode === prob.code)
    );
    if (!isAdminAuthenticated) {
      if (!currentStudent) return 'UNSOLVED';
      relevantSubs = relevantSubs.filter((s) => {
        const subUser = (s.userId || '').trim().toLowerCase();
        const subName = (s.userName || '').trim().toLowerCase();
        const sId = (currentStudent.id || '').trim().toLowerCase();
        const sUser = (currentStudent.username || '').trim().toLowerCase();
        const sEmail = (currentStudent.email || '').trim().toLowerCase();
        const sName = (currentStudent.fullName || '').trim().toLowerCase();
        const customName = storageService.getStudentCustomName(currentStudent.id, currentStudent.email)?.trim().toLowerCase();

        const matchId = Boolean(sId && subUser && subUser === sId);
        const matchUser = Boolean(sUser && subUser && subUser === sUser);
        const matchEmail = Boolean(sEmail && subUser && subUser === sEmail);
        const matchName = Boolean(sName && subName && subName === sName);
        const matchCustom = Boolean(customName && subName && subName === customName);
        return matchId || matchName || matchUser || matchEmail || matchCustom;
      });
    }

    if (relevantSubs.length === 0) return 'UNSOLVED';
    const isFullAc = relevantSubs.some((s) => {
      const targetMax = maxPoints > 0 ? maxPoints : (s.maxTotalPoints > 0 ? s.maxTotalPoints : 10);
      const isFullPoints = targetMax > 0 && s.totalPointsEarned >= targetMax;
      const isAllTestsPassed = s.totalTests > 0 && s.passedCount === s.totalTests;
      return isFullPoints || isAllTestsPassed;
    });
    if (isFullAc) return 'SOLVED';
    const maxEarned = Math.max(...relevantSubs.map((s) => s.totalPointsEarned));
    if (maxEarned > 0) return 'PARTIAL';
    return 'UNSOLVED';
  };

  const isCloudConfigured = apiService.isConfigured();

  const syncToCloud = async (): Promise<{ success: boolean; message: string; problemsCount?: number }> => {
    try {
      const res = await apiService.syncAllToCloud();
      showToast(
        'Đồng bộ thành công! ☁️',
        `Đã đẩy ${res.problemsCount} bài tập và ${res.testCasesCount} test case lên Supabase Cloud. Mọi thiết bị khác (điện thoại, máy tính) đã có thể xem được ngay!`,
        'success'
      );
      const cloudProbs = await apiService.fetchProblems();
      if (cloudProbs && cloudProbs.length > 0) {
        setAllProblems(cloudProbs);
      }
      return { success: true, message: 'Đồng bộ thành công', problemsCount: res.problemsCount };
    } catch (err: unknown) {
      const msg = (err as Error)?.message || 'Lỗi khi đồng bộ dữ liệu lên Cloud';
      showToast('Lỗi đồng bộ Cloud', msg, 'error');
      return { success: false, message: msg };
    }
  };

  // Khi Admin chuyển sang màn FAMINH Teacher mà trước đó chưa tải Kho bài tập -> tự động tải lại
  useEffect(() => {
    if (effectiveIsAdminAuthenticated && !isInAdminPortal && allProblems.length === 0) {
      refreshAllData(true, true).catch(() => {});
    }
  }, [effectiveIsAdminAuthenticated, isInAdminPortal]);

  const resetAllData = () => {
    if (!effectiveIsAdminAuthenticated) {
      showToast('Từ chối', 'Chỉ Giáo viên hoặc Admin mới có quyền đặt lại bộ nhớ tạm!', 'error');
      return;
    }
    storageService.resetToDefault();
    setAllTopics([]);
    setAllProblems([]);
    setAllSubmissions([]);
    setAllClasses(storageService.getClasses());
    setClassStudents(storageService.getClassStudents());
    setActiveClassId(null);
    setStudents(storageService.getStudents());
    setCurrentStudent(null);
    setActiveProblem(null);
    showToast('Đặt lại dữ liệu', 'Đã làm mới bộ nhớ tạm trên trình duyệt', 'info');
  };

  const effectiveIsTeacher = effectiveIsAdminAuthenticated && !isInAdminPortal;

  const effectiveCurrentStudent: StudentUser | null =
    currentStudent ||
    (isLocalPreviewHost && localPreviewRole === 'student'
      ? {
          id: 'preview_local_student',
          fullName: 'Đức Minh Tester',
          username: 'ducminh_tester',
          email: 'ducminhworkonline@gmail.com',
          role: 'student',
          createdAt: '2026-10-26T00:00:00.000Z',
        }
      : null);

  const effectiveStudentClasses = useMemo(() => {
    if (studentClasses.length > 0) return studentClasses;
    if (isLocalPreviewHost && localPreviewRole === 'student') {
      return allClasses;
    }
    return studentClasses;
  }, [studentClasses, isLocalPreviewHost, localPreviewRole, allClasses]);

  const effectiveIsAuthModalOpen =
    isLocalPreviewHost && localPreviewRole !== 'auto' ? false : isAuthModalOpen;

  return (
    <JudgeContext.Provider
      value={{
        role: effectiveRole,
        setRole,
        isSuperAdmin: effectiveIsSuperAdmin,
        isTeacher: effectiveIsTeacher,
        adminWorkspaceMode,
        setAdminWorkspaceMode,
        isInAdminPortal,
        isAdminAuthenticated: effectiveIsAdminAuthenticated,
        setIsAdminAuthenticated,
        adminEmail: effectiveAdminEmail,
        setAdminEmail,
        currentStudent: effectiveCurrentStudent,
        setCurrentStudent,
        students,
        allStudents: students,
        teachers,
        updateUserRole,
        reassignClassTeacher,
        isAuthLoading,
        isAuthModalOpen: effectiveIsAuthModalOpen,
        setIsAuthModalOpen,
        authModalTab,
        setAuthModalTab,
        isStudentModalOpen,
        setIsStudentModalOpen,
        isChangePasswordModalOpen,
        setIsChangePasswordModalOpen,
        isChangeNameModalOpen,
        setIsChangeNameModalOpen,
        isServerConfigModalOpen,
        setIsServerConfigModalOpen,
        isSessionRevokedModalOpen,
        setIsSessionRevokedModalOpen,
        handleAcknowledgeRevokedSession,
        theme,
        toggleTheme,
        confirmModalState,
        openConfirmModal,
        closeConfirmModal,
        loginStudent,
        logoutStudent,
        verifyStudentAccountStatus,
        addStudent,
        updateStudentPassword,
        updateStudentName,
        deleteStudent,
        loginAdmin,
        logoutAdmin,
        changeAdminPassword,
        refreshAllData,
        refreshStudents,
        isRefreshing,
        classes,
        allClasses,
        classStudents,
        serverNowMs,
        activeClassId,
        setActiveClassId,
        activeClass,
        studentClasses: effectiveStudentClasses,
        pendingClasses,
        createClass,
        updateClass,
        deleteClass,
        joinClassByCode,
        getStudentsInClass,
        getPendingStudentsInClass,
        approveStudentJoin,
        rejectStudentJoin,
        enrollStudentToClass,
        removeStudentFromClass,
        updateStudentClassExpiry,
        getStudentClassExpiry,
        leaveClass,
        topics,
        allTopics,
        problems,
        allProblems,
        submissions,
        homeBanners,
        saveHomeBanners,
        examCountdowns,
        saveExamCountdowns,
        problemTestCounts,
        refreshProblemTestCounts,
        activeProblem,
        setActiveProblem,
        activeTopicId,
        setActiveTopicId,
        stats,
        toasts,
        showToast,
        removeToast,
        addTopic,
        updateTopic,
        deleteTopic,
        reorderTopics,
        addProblem,
        updateProblem,
        deleteProblem,
        submitCode,
        getProblemStatus,
        resetAllData,
        syncToCloud,
        isCloudConfigured,
        isLocalPreviewHost,
        localPreviewRole,
        setLocalPreviewRole,
      }}
    >

      {children}
    </JudgeContext.Provider>
  );
};

export const useJudge = (): JudgeContextType => {
  const context = useContext(JudgeContext);
  if (!context) {
    throw new Error('useJudge must be used within a JudgeProvider');
  }
  return context;
};
