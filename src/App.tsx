import { useState, useEffect, useMemo } from 'react';
import { JudgeProvider, useJudge } from './context/JudgeContext';
import { UnifiedFeatureProvider } from './context/UnifiedFeatureContext';
import { Navbar } from './components/common/Navbar';
import { ToastContainer } from './components/common/Toast';
import { LocalPreviewBar } from './components/common/LocalPreviewBar';
import { UserProblemList } from './components/user/UserProblemList';
import { ProblemView } from './components/user/ProblemView';
import { SubmissionHistory } from './components/user/SubmissionHistory';
import { StudentClassList } from './components/user/StudentClassList';
import { StudentExamSetsView } from './components/user/StudentExamSetsView';
import { StudentSelfStudyWorkspace } from './components/user/StudentSelfStudyWorkspace';
import { TeacherClassList } from './components/admin/TeacherClassList';
import { TeacherClassDetail, type TeacherClassV2Tab } from './components/admin/TeacherClassDetail';
import { TeacherSelfStudyWorkspace } from './components/admin/TeacherSelfStudyWorkspace';
import { TeacherOverview } from './components/admin/TeacherOverview';
import { ProblemBank, type ProblemBankFilterMode } from './components/admin/ProblemBank';
import { TeacherProblemWorkspace } from './components/admin/TeacherProblemWorkspace';
import { StudentHomeManager } from './components/admin/StudentHomeManager';
import { UserManager } from './components/admin/UserManager';
import { AdminLayout, type AdminTabType } from './components/admin/AdminLayout';
import { SuperAdminLayout, type SuperAdminTabType } from './components/admin/SuperAdminLayout';
import { SuperAdminOverview } from './components/admin/SuperAdminOverview';
import { SuperAdminTeachers } from './components/admin/SuperAdminTeachers';
import { SuperAdminClasses } from './components/admin/SuperAdminClasses';
import { AuthModal } from './components/auth/AuthModal';
import { SessionRevokedModal } from './components/common/SessionRevokedModal';
import { ChangeNameModal } from './components/user/ChangeNameModal';
import { UnifiedJoinCodeModal } from './components/user/UnifiedJoinCodeModal';
import { ServerConfigModal } from './components/admin/ServerConfigModal';
import { ConfirmModal } from './components/common/ConfirmModal';
import type { Problem } from './types/judge';
import { Heart } from 'lucide-react';

import { storageService } from './services/storageService';

const ADMIN_TABS: AdminTabType[] = [
  'admin_overview',
  'admin_classes',
  'admin_topics',
  'admin_student_home',
  'admin_users',
  'admin_banners',
  'admin_countdowns',
];

function isAdminOnlyTab(tab: AdminTabType): boolean {
  return ADMIN_TABS.includes(tab);
}

function MainApp() {
  const {
    isAdminAuthenticated,
    isSuperAdmin,
    isInAdminPortal,
    setAdminWorkspaceMode,
    isAuthLoading,
    setIsAuthModalOpen,
    classes,
    allClasses,
    activeClassId,
    setActiveClassId,
    isServerConfigModalOpen,
    setIsServerConfigModalOpen,
    problems,
    refreshAllData,
    showToast,
    isLocalPreviewHost,
    setLocalPreviewRole,
  } = useJudge();

  const [superAdminTab, setSuperAdminTab] = useState<SuperAdminTabType>(() => {
    if (typeof window !== 'undefined' && window.location.hash) {
      const hash = window.location.hash.replace(/^#\/?/, '');
      if (hash.startsWith('super-admin/teachers')) return 'super_teachers';
      if (hash.startsWith('super-admin/classes')) return 'super_classes';
      if (hash.startsWith('super-admin/students')) return 'super_students';
      if (hash.startsWith('super-admin/student-home')) return 'super_student_home';
    }
    return 'super_overview';
  });
  const [superAdminTeacherFilter, setSuperAdminTeacherFilter] = useState<string>('ALL');
  const [superAdminSelectedClassId, setSuperAdminSelectedClassId] = useState<string | null>(() => {
    if (typeof window !== 'undefined' && window.location.hash) {
      const hash = window.location.hash.replace(/^#\/?/, '');
      const m = hash.match(/^super-admin\/classes\/([^/?#]+)/);
      if (m && m[1]) return m[1];
    }
    return null;
  });

  const [currentTab, setCurrentTab] = useState<AdminTabType>(() => {
    if (typeof window !== 'undefined' && window.location.hash) {
      const hash = window.location.hash.replace(/^#\/?/, '');
      if (hash.startsWith('submissions')) return 'submissions';
      if (hash.startsWith('exam-sets')) return 'exam_sets';
      if (hash.startsWith('self-study')) return 'self_study';
      if (hash.startsWith('admin/countdowns')) return 'admin_student_home';
      if (hash.startsWith('admin/banners')) return 'admin_student_home';
      if (hash.startsWith('admin/student-home')) return 'admin_student_home';
      if (hash.startsWith('admin/users')) return 'admin_users';
      if (hash.startsWith('admin/topics') || hash.startsWith('admin/problems')) return 'admin_topics';
      if (hash.startsWith('admin/classes') || hash.startsWith('admin/self-study')) return 'admin_classes';
      if (hash.startsWith('admin/overview') || hash === 'admin') return 'admin_overview';
      if (hash.startsWith('classes')) return 'classes';
    }
    const saved = storageService.getCurrentTab() as AdminTabType | null;
    if (saved === 'submissions' || saved === 'exam_sets' || saved === 'self_study') return saved;
    if (isAdminAuthenticated) {
      if (saved === 'admin_banners' || saved === 'admin_countdowns') return 'admin_student_home';
      if (saved && isAdminOnlyTab(saved)) return saved;
      return 'admin_overview';
    }
    return 'classes';
  });

  // Modal nhập mã dùng chung (Lớp thường / Bộ đề / Gói tự học) cho màn Học sinh
  const [isJoinCodeModalOpen, setIsJoinCodeModalOpen] = useState(false);

  // Trạng thái điều hướng phụ cho giao diện GV v2 + Gói tự học + Bộ đề
  const [studentHomeSubTab, setStudentHomeSubTab] = useState<'banners' | 'countdowns'>(() => {
    if (typeof window !== 'undefined' && window.location.hash.includes('countdowns')) {
      return 'countdowns';
    }
    return 'banners';
  });
  const [problemBankFilter, setProblemBankFilter] = useState<ProblemBankFilterMode>('all');
  const [classInitialTab, setClassInitialTab] = useState<TeacherClassV2Tab>('students');
  const [classFilterZeroAc, setClassFilterZeroAc] = useState(false);

  // Khóa học & Bộ đề đang mở ở màn Giáo viên & màn Học sinh
  const [activeSelfStudyPkgId, setActiveSelfStudyPkgId] = useState<string | null>(null);
  const [activeStudentCourseId, setActiveStudentCourseId] = useState<string | null>(null);
  const [activeStudentExamSetId, setActiveStudentExamSetId] = useState<string | null>(null);
  // Breadcrumb động từ màn Bộ đề / Gói tự học của Giáo viên
  const [dynamicBreadcrumbParts, setDynamicBreadcrumbParts] = useState<string[] | null>(null);

  // Trang Sửa bài một trang (GV v2)
  const [editingProblemId, setEditingProblemId] = useState<string | 'NEW' | null>(null);
  const [editingProblemFocus, setEditingProblemFocus] = useState<'info' | 'de' | 'test' | 'giao' | undefined>(
    undefined
  );
  const [editingOriginTab, setEditingOriginTab] = useState<AdminTabType>('admin_topics');

  // Bài tập đang mở ở màn Học sinh (từ Lớp thường HOẶC từ Bộ đề)
  const [selectedProblem, setSelectedProblem] = useState<Problem | null>(() => {
    if (typeof window !== 'undefined' && window.location.hash) {
      const hash = window.location.hash.replace(/^#\/?/, '');
      const probMatch = hash.match(/problems\/([^/?#]+)/);
      if (probMatch && probMatch[1]) {
        const probId = probMatch[1];
        const list = storageService.getProblems();
        const found = list.find((p) => p.id === probId || p.code?.toLowerCase() === probId.toLowerCase());
        if (found) return found;
      }
    }
    const savedProblemId = storageService.getSelectedProblemId();
    if (savedProblemId) {
      const list = storageService.getProblems();
      return list.find((p) => p.id === savedProblemId) || null;
    }
    return null;
  });
  const [examSetProblemContext, setExamSetProblemContext] = useState<string | undefined>(undefined);

  useEffect(() => {
    const savedProblemId = storageService.getSelectedProblemId();
    if (savedProblemId && problems.length > 0) {
      const found = problems.find((p) => p.id === savedProblemId);
      if (found && (!selectedProblem || selectedProblem.id !== found.id)) {
        setSelectedProblem(found);
      }
    }
  }, [problems]);

  const activeSelectedProblem = useMemo(() => {
    if (!selectedProblem) return null;
    return problems.find((p) => p.id === selectedProblem.id) || selectedProblem;
  }, [selectedProblem, problems]);

  const activeClassObj = useMemo(
    () => (activeClassId ? classes.find((c) => c.id === activeClassId) || null : null),
    [activeClassId, classes]
  );

  const superAdminSelectedClassObj = useMemo(
    () =>
      superAdminSelectedClassId
        ? allClasses.find((c) => c.id === superAdminSelectedClassId) || null
        : null,
    [superAdminSelectedClassId, allClasses]
  );

  const editingProblemObj = useMemo(
    () =>
      editingProblemId && editingProblemId !== 'NEW'
        ? problems.find((p) => p.id === editingProblemId) || null
        : null,
    [editingProblemId, problems]
  );

  // Route Guard cho khu vực Admin
  useEffect(() => {
    if (isAuthLoading) return;

    const currentHash = typeof window !== 'undefined' ? window.location.hash.replace(/^#\/?/, '') : '';
    const currentPath = typeof window !== 'undefined' ? window.location.pathname.replace(/^\//, '') : '';
    const isTargetingAdmin =
      currentHash.startsWith('admin') ||
      currentHash.startsWith('super-admin') ||
      currentPath.startsWith('admin') ||
      isAdminOnlyTab(currentTab);

    if (isTargetingAdmin && !isAdminAuthenticated) {
      setCurrentTab('classes');
      storageService.setCurrentTab('classes');
      setActiveClassId(null);
      setActiveSelfStudyPkgId(null);
      setSelectedProblem(null);
      setEditingProblemId(null);

      if (typeof window !== 'undefined') {
        window.history.replaceState(null, '', '/#classes');
      }

      if (!isLocalPreviewHost) {
        showToast(
          'Từ chối truy cập',
          'Khu vực Quản trị viên chỉ dành cho tài khoản Admin đã được cấp quyền. Đã chuyển về trang chủ.',
          'error'
        );
      }
      return;
    }

    // Giáo viên thường không vào được màn FAMINH Admin hay Trang chủ học sinh
    if (isAdminAuthenticated && !isSuperAdmin) {
      if (
        currentHash.startsWith('super-admin') ||
        currentTab === 'admin_student_home' ||
        currentTab === 'admin_banners' ||
        currentTab === 'admin_countdowns'
      ) {
        setCurrentTab('admin_overview');
        storageService.setCurrentTab('admin_overview');
      }
    }
  }, [isAdminAuthenticated, isSuperAdmin, isAuthLoading, currentTab, isLocalPreviewHost]);

  // Đặt màn hình mặc định theo vai trò
  useEffect(() => {
    if (isAuthLoading) return;
    if (isAdminAuthenticated) {
      if (
        currentTab === 'classes' ||
        currentTab === 'problems' ||
        currentTab === 'exam_sets' ||
        currentTab === 'self_study'
      ) {
        setCurrentTab('admin_overview');
        storageService.setCurrentTab('admin_overview');
      }
      setSelectedProblem(null);
      setExamSetProblemContext(undefined);
      storageService.setSelectedProblemId(null);
    } else {
      if (isAdminOnlyTab(currentTab)) {
        setCurrentTab('classes');
        storageService.setCurrentTab('classes');
        setActiveSelfStudyPkgId(null);
        setDynamicBreadcrumbParts(null);
      }
    }
  }, [isAdminAuthenticated, isAuthLoading, currentTab]);

  // Đồng bộ URL Hash & localStorage
  useEffect(() => {
    if (isAuthLoading) return;

    let targetHash = '';
    if (isInAdminPortal) {
      if (superAdminTab === 'super_teachers') {
        targetHash = '#super-admin/teachers';
      } else if (superAdminTab === 'super_classes') {
        targetHash = superAdminSelectedClassId
          ? `#super-admin/classes/${superAdminSelectedClassId}`
          : '#super-admin/classes';
      } else if (superAdminTab === 'super_students') {
        targetHash = '#super-admin/students';
      } else if (superAdminTab === 'super_student_home') {
        targetHash = '#super-admin/student-home';
      } else {
        targetHash = '#super-admin/overview';
      }
    } else if (isAdminAuthenticated) {
      if (editingProblemId) {
        targetHash =
          editingProblemId === 'NEW'
            ? '#admin/problems/new'
            : `#admin/problems/${editingProblemId}`;
      } else if (currentTab === 'admin_overview') {
        targetHash = '#admin/overview';
      } else if (currentTab === 'admin_users') {
        targetHash = '#admin/users';
      } else if (
        currentTab === 'admin_student_home' ||
        currentTab === 'admin_banners' ||
        currentTab === 'admin_countdowns'
      ) {
        targetHash =
          studentHomeSubTab === 'countdowns' ? '#admin/countdowns' : '#admin/student-home';
      } else if (currentTab === 'admin_classes') {
        if (activeSelfStudyPkgId) {
          targetHash = `#admin/self-study/${activeSelfStudyPkgId}`;
        } else {
          targetHash = activeClassId ? `#admin/classes/${activeClassId}` : '#admin/classes';
        }
      } else if (currentTab === 'admin_topics') {
        targetHash = '#admin/topics';
      } else if (currentTab === 'submissions') {
        targetHash = '#submissions';
      } else {
        targetHash = '#admin/overview';
      }
    } else {
      if (currentTab === 'exam_sets') {
        targetHash = '#exam-sets';
      } else if (currentTab === 'self_study') {
        targetHash = '#self-study';
      } else if (currentTab === 'classes') {
        if (activeClassId) {
          if (selectedProblem) {
            targetHash = `#classes/${activeClassId}/problems/${selectedProblem.id}`;
          } else {
            targetHash = `#classes/${activeClassId}`;
          }
        } else {
          targetHash = '#classes';
        }
      } else if (currentTab === 'submissions') {
        targetHash = '#submissions';
      } else {
        targetHash = '#classes';
      }
    }

    if (targetHash && typeof window !== 'undefined') {
      if (window.location.hash !== targetHash) {
        window.history.replaceState(null, '', targetHash);
      }
    }
    storageService.setCurrentTab(currentTab);
  }, [
    currentTab,
    superAdminTab,
    superAdminSelectedClassId,
    isInAdminPortal,
    activeClassId,
    activeSelfStudyPkgId,
    selectedProblem,
    editingProblemId,
    studentHomeSubTab,
    isAdminAuthenticated,
    isAuthLoading,
  ]);

  // Lắng nghe hashchange
  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash.replace(/^#\/?/, '');
      if (hash.startsWith('submissions')) {
        setEditingProblemId(null);
        setCurrentTab('submissions');
        storageService.setCurrentTab('submissions');
      } else if (hash.startsWith('exam-sets')) {
        if (!isAdminAuthenticated) {
          setActiveClassId(null);
          setSelectedProblem(null);
          setExamSetProblemContext(undefined);
          setCurrentTab('exam_sets');
        }
      } else if (hash.startsWith('self-study')) {
        if (!isAdminAuthenticated) {
          setActiveClassId(null);
          setSelectedProblem(null);
          setExamSetProblemContext(undefined);
          setCurrentTab('self_study');
        }
      } else if (hash.startsWith('super-admin')) {
        if (!isAdminAuthenticated || !isSuperAdmin) {
          window.history.replaceState(
            null,
            '',
            isAdminAuthenticated ? '/#admin/overview' : '/#classes'
          );
          if (isAdminAuthenticated) {
            setCurrentTab('admin_overview');
          } else {
            setCurrentTab('classes');
          }
          return;
        }
        setAdminWorkspaceMode('admin');
        if (hash.startsWith('super-admin/teachers')) {
          setSuperAdminSelectedClassId(null);
          setSuperAdminTab('super_teachers');
        } else if (hash.startsWith('super-admin/classes')) {
          setSuperAdminTab('super_classes');
          const cm = hash.match(/^super-admin\/classes\/([^/?#]+)/);
          setSuperAdminSelectedClassId(cm && cm[1] ? cm[1] : null);
        } else if (hash.startsWith('super-admin/students')) {
          setSuperAdminSelectedClassId(null);
          setSuperAdminTab('super_students');
        } else if (hash.startsWith('super-admin/student-home')) {
          setSuperAdminSelectedClassId(null);
          setSuperAdminTab('super_student_home');
        } else {
          setSuperAdminSelectedClassId(null);
          setSuperAdminTab('super_overview');
        }
      } else if (hash.startsWith('admin')) {
        if (!isAdminAuthenticated) {
          window.history.replaceState(null, '', '/#classes');
          setCurrentTab('classes');
          storageService.setCurrentTab('classes');
          return;
        }

        if (hash.startsWith('admin/countdowns')) {
          setEditingProblemId(null);
          setActiveSelfStudyPkgId(null);
          setStudentHomeSubTab('countdowns');
          setCurrentTab('admin_student_home');
        } else if (hash.startsWith('admin/banners') || hash.startsWith('admin/student-home')) {
          setEditingProblemId(null);
          setActiveSelfStudyPkgId(null);
          setStudentHomeSubTab('banners');
          setCurrentTab('admin_student_home');
        } else if (hash.startsWith('admin/users')) {
          setEditingProblemId(null);
          setActiveSelfStudyPkgId(null);
          setCurrentTab('admin_users');
          setActiveClassId(null);
        } else if (hash.startsWith('admin/topics') || hash.startsWith('admin/problems')) {
          setActiveSelfStudyPkgId(null);
          setCurrentTab('admin_topics');
          const m = hash.match(/^admin\/problems\/([^/?#]+)/);
          if (m && m[1]) {
            setEditingProblemId(m[1] === 'new' ? 'NEW' : m[1]);
          } else {
            setEditingProblemId(null);
          }
        } else if (hash.startsWith('admin/self-study')) {
          setEditingProblemId(null);
          setActiveClassId(null);
          setCurrentTab('admin_classes');
          const pkgMatch = hash.match(/^admin\/self-study\/([^/?#]+)/);
          setActiveSelfStudyPkgId(pkgMatch && pkgMatch[1] ? pkgMatch[1] : 'pkg_tuhoc_muc1');
        } else if (hash.startsWith('admin/classes')) {
          setEditingProblemId(null);
          setActiveSelfStudyPkgId(null);
          setCurrentTab('admin_classes');
          const classMatch = hash.match(/^admin\/classes\/([^/?#]+)/);
          setActiveClassId(classMatch && classMatch[1] ? classMatch[1] : null);
        } else {
          setEditingProblemId(null);
          setActiveClassId(null);
          setActiveSelfStudyPkgId(null);
          setCurrentTab('admin_overview');
        }
      } else if (hash.startsWith('classes')) {
        if (!isAdminAuthenticated) {
          setCurrentTab('classes');
          storageService.setCurrentTab('classes');
          const classMatch = hash.match(/^classes\/([^/?#]+)/);
          if (classMatch && classMatch[1]) {
            setActiveClassId(classMatch[1]);
            const probMatch = hash.match(/problems\/([^/?#]+)/);
            if (probMatch && probMatch[1]) {
              const pId = probMatch[1];
              const found = problems.find(
                (p) => p.id === pId || p.code?.toLowerCase() === pId.toLowerCase()
              );
              if (found) setSelectedProblem(found);
            } else {
              setSelectedProblem(null);
            }
          } else {
            setActiveClassId(null);
            setSelectedProblem(null);
          }
        }
      }
    };

    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, [isAdminAuthenticated, problems, setActiveClassId]);

  useEffect(() => {
    refreshAllData().catch(() => {});
  }, [currentTab, activeClassId]);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        refreshAllData().catch(() => {});
      }
    };
    window.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleVisibility);
    return () => {
      window.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleVisibility);
    };
  }, []);

  const handleSelectProblem = (p: Problem, contextLabel?: string) => {
    setSelectedProblem(p);
    setExamSetProblemContext(contextLabel);
    storageService.setSelectedProblemId(p.id);
  };

  const handleBackToList = () => {
    setSelectedProblem(null);
    setExamSetProblemContext(undefined);
    storageService.setSelectedProblemId(null);
  };

  // Điều hướng GV v2 dùng chung
  const handleOpenProblemEditor = (
    problemId: string | 'NEW',
    focusSection?: 'info' | 'de' | 'test' | 'giao'
  ) => {
    setEditingOriginTab(currentTab);
    setEditingProblemId(problemId);
    setEditingProblemFocus(focusSection);
    setActiveSelfStudyPkgId(null);
    setDynamicBreadcrumbParts(null);
    setCurrentTab('admin_topics');
  };

  const handleCloseProblemEditor = () => {
    setEditingProblemId(null);
    setEditingProblemFocus(undefined);
    if (editingOriginTab === 'admin_classes' && activeClassId) {
      setCurrentTab('admin_classes');
    } else if (editingOriginTab === 'admin_overview') {
      setCurrentTab('admin_overview');
    } else {
      setCurrentTab('admin_topics');
    }
  };

  const handleOpenClassFromV2 = (
    classId: string,
    options?: { tab?: TeacherClassV2Tab; filterZeroAc?: boolean }
  ) => {
    setEditingProblemId(null);
    setActiveSelfStudyPkgId(null);
    setDynamicBreadcrumbParts(null);
    setClassInitialTab(options?.tab || 'students');
    setClassFilterZeroAc(Boolean(options?.filterZeroAc));
    setActiveClassId(classId);
    setCurrentTab('admin_classes');
  };

  const handleOpenSelfStudyPackage = (pkgId: string) => {
    setEditingProblemId(null);
    setActiveClassId(null);
    setActiveSelfStudyPkgId(pkgId);
    setCurrentTab('admin_classes');
  };

  const handleNavigateV2Tab = (
    tab: AdminTabType,
    options?: {
      studentHomeSubTab?: 'banners' | 'countdowns';
      problemBankFilter?: ProblemBankFilterMode;
    }
  ) => {
    setEditingProblemId(null);
    setActiveSelfStudyPkgId(null);
    setDynamicBreadcrumbParts(null);
    if (options?.studentHomeSubTab) {
      setStudentHomeSubTab(options.studentHomeSubTab);
    }
    if (options?.problemBankFilter) {
      setProblemBankFilter(options.problemBankFilter);
    } else if (tab === 'admin_topics') {
      setProblemBankFilter('all');
    }
    if (tab !== 'admin_classes') {
      setActiveClassId(null);
    }
    setCurrentTab(tab);
  };

  // Breadcrumb động chuẩn GV v3 trên top bar
  const adminBreadcrumb = useMemo(() => {
    if (editingProblemId) {
      const label = editingProblemId === 'NEW' ? 'Bài mới' : editingProblemObj?.code || 'Sửa bài';
      return (
        <span>
          <button
            type="button"
            onClick={() => {
              setEditingProblemId(null);
              setCurrentTab('admin_topics');
            }}
            className="underline underline-offset-[3px] hover:text-[#18181B] cursor-pointer"
          >
            Kho học liệu
          </button>{' '}
          / <span className="text-[#18181B] font-medium font-mono">{label}</span>
        </span>
      );
    }

    if (dynamicBreadcrumbParts && dynamicBreadcrumbParts.length > 0) {
      return (
        <span>
          {dynamicBreadcrumbParts.map((part, idx) => (
            <span key={`${part}-${idx}`}>
              {idx > 0 && ' / '}
              {idx === dynamicBreadcrumbParts.length - 1 ? (
                <span className="text-[#18181B] font-medium">{part}</span>
              ) : (
                <span>{part}</span>
              )}
            </span>
          ))}
        </span>
      );
    }

    if (currentTab === 'admin_classes' && activeClassObj) {
      return (
        <span>
          <button
            type="button"
            onClick={() => setActiveClassId(null)}
            className="underline underline-offset-[3px] hover:text-[#18181B] cursor-pointer"
          >
            Lớp học &amp; Khóa học
          </button>{' '}
          / <span className="text-[#18181B] font-medium">{activeClassObj.className}</span>
        </span>
      );
    }

    return undefined;
  }, [editingProblemId, editingProblemObj, dynamicBreadcrumbParts, currentTab, activeClassObj, setActiveClassId]);

  return (
    <>
      <ToastContainer />
      <SessionRevokedModal />
      <AuthModal />
      <ChangeNameModal />
      <ServerConfigModal
        isOpen={isServerConfigModalOpen}
        onClose={() => setIsServerConfigModalOpen(false)}
      />
      <ConfirmModal />
      <UnifiedJoinCodeModal
        isOpen={isJoinCodeModalOpen}
        onClose={() => setIsJoinCodeModalOpen(false)}
        onJoinedClass={(classId) => {
          setActiveClassId(classId);
          setSelectedProblem(null);
          setExamSetProblemContext(undefined);
          storageService.setSelectedProblemId(null);
          setCurrentTab('classes');
        }}
        onJoinedExamSet={() => {
          setActiveClassId(null);
          setSelectedProblem(null);
          setExamSetProblemContext(undefined);
          storageService.setSelectedProblemId(null);
          setActiveStudentExamSetId(null);
          setCurrentTab('exam_sets');
        }}
        onJoinedSelfStudy={(courseId) => {
          setActiveClassId(null);
          setSelectedProblem(null);
          setExamSetProblemContext(undefined);
          storageService.setSelectedProblemId(null);
          setActiveStudentCourseId(courseId);
          setCurrentTab('self_study');
        }}
      />
      <LocalPreviewBar
        onSwitchedRole={(target) => {
          setEditingProblemId(null);
          setActiveClassId(null);
          setActiveSelfStudyPkgId(null);
          setActiveStudentCourseId(null);
          setActiveStudentExamSetId(null);
          setDynamicBreadcrumbParts(null);
          setSelectedProblem(null);
          setExamSetProblemContext(undefined);
          setSuperAdminSelectedClassId(null);
          if (target === 'admin') {
            setSuperAdminTab('super_overview');
          } else if (target === 'teacher') {
            setCurrentTab('admin_overview');
          } else {
            setCurrentTab('classes');
          }
        }}
      />

      {/* GIAO DIỆN FAMINH ADMIN (TOÀN HỆ THỐNG, KHÔNG KHO BÀI TẬP) */}
      {isInAdminPortal ? (
        <SuperAdminLayout
          currentTab={superAdminTab}
          setCurrentTab={(tab) => {
            if (tab !== 'super_classes') {
              setSuperAdminSelectedClassId(null);
            }
            setSuperAdminTab(tab);
          }}
          breadcrumb={
            superAdminTab === 'super_classes' && superAdminSelectedClassObj ? (
              <span>
                <button
                  type="button"
                  onClick={() => setSuperAdminSelectedClassId(null)}
                  className="underline underline-offset-[3px] hover:text-[#18181B] cursor-pointer"
                >
                  Tất cả lớp học
                </button>{' '}
                /{' '}
                <span className="text-[#18181B] font-medium">
                  {superAdminSelectedClassObj.className}
                </span>
              </span>
            ) : undefined
          }
          onResetSelection={() => {
            setSuperAdminSelectedClassId(null);
            setSuperAdminTeacherFilter('ALL');
          }}
          onSwitchToTeacher={() => {
            setEditingProblemId(null);
            setActiveClassId(null);
            setActiveSelfStudyPkgId(null);
            setDynamicBreadcrumbParts(null);
            setCurrentTab('admin_overview');
            setAdminWorkspaceMode('teacher');
          }}
          onOpenStudentView={() => {
            if (isLocalPreviewHost) {
              setLocalPreviewRole('student');
              setSuperAdminSelectedClassId(null);
              setCurrentTab('classes');
            } else if (typeof window !== 'undefined') {
              window.open('/#classes', '_blank');
            }
          }}
        >
          {superAdminTab === 'super_overview' && (
            <div className="fj-view-enter">
              <SuperAdminOverview
                onNavigateTab={(tab, options) => {
                  setSuperAdminSelectedClassId(null);
                  if (options?.teacherEmail) {
                    setSuperAdminTeacherFilter(options.teacherEmail);
                  } else if (tab === 'super_classes') {
                    setSuperAdminTeacherFilter('ALL');
                  }
                  setSuperAdminTab(tab);
                }}
                onOpenServerConfig={() => setIsServerConfigModalOpen(true)}
              />
            </div>
          )}

          {superAdminTab === 'super_teachers' && (
            <div className="fj-view-enter">
              <SuperAdminTeachers
                onOpenTeacherClasses={(teacherEmail, classId) => {
                  setSuperAdminTeacherFilter(teacherEmail);
                  setSuperAdminSelectedClassId(classId || null);
                  setSuperAdminTab('super_classes');
                }}
              />
            </div>
          )}

          {superAdminTab === 'super_classes' && (
            <div className="fj-view-enter">
              <SuperAdminClasses
                initialTeacherFilter={superAdminTeacherFilter}
                selectedClassId={superAdminSelectedClassId}
                onSelectClassId={setSuperAdminSelectedClassId}
              />
            </div>
          )}

          {superAdminTab === 'super_students' && (
            <div className="fj-view-enter">
              <UserManager mode="admin" />
            </div>
          )}

          {superAdminTab === 'super_student_home' && (
            <div className="fj-view-enter">
              <StudentHomeManager initialSubTab={studentHomeSubTab} />
            </div>
          )}
        </SuperAdminLayout>
      ) : isAdminAuthenticated ? (
        <AdminLayout
          currentTab={currentTab}
          setCurrentTab={(tab) => handleNavigateV2Tab(tab)}
          breadcrumb={adminBreadcrumb}
          onResetEditing={() => {
            setEditingProblemId(null);
            setEditingProblemFocus(undefined);
            setActiveSelfStudyPkgId(null);
            setDynamicBreadcrumbParts(null);
          }}
          onSwitchToAdmin={
            isSuperAdmin
              ? () => {
                  setEditingProblemId(null);
                  setActiveClassId(null);
                  setActiveSelfStudyPkgId(null);
                  setDynamicBreadcrumbParts(null);
                  setSuperAdminSelectedClassId(null);
                  setSuperAdminTab('super_overview');
                  setAdminWorkspaceMode('admin');
                }
              : undefined
          }
        >
          {editingProblemId ? (
            <TeacherProblemWorkspace
              key={editingProblemId}
              problemId={editingProblemId}
              initialClassId={activeClassId || undefined}
              focusSection={editingProblemFocus}
              onClose={handleCloseProblemEditor}
              onSavedProblemId={(newId) => setEditingProblemId(newId)}
            />
          ) : (
            <>
              {/* 1. Tổng quan */}
              {currentTab === 'admin_overview' && (
                <div className="fj-view-enter">
                  <TeacherOverview
                    onOpenProblemEditor={handleOpenProblemEditor}
                    onOpenClass={handleOpenClassFromV2}
                    onNavigateTab={handleNavigateV2Tab}
                    onOpenServerConfig={() => setIsServerConfigModalOpen(true)}
                    onOpenSelfStudyPackage={handleOpenSelfStudyPackage}
                    onOpenAdminStudentHome={
                      isSuperAdmin
                        ? () => {
                            setStudentHomeSubTab('countdowns');
                            setSuperAdminTab('super_student_home');
                            setAdminWorkspaceMode('admin');
                          }
                        : undefined
                    }
                  />
                </div>
              )}

              {/* 2. Lớp học (Lớp thường + Gói tự học) */}
              {currentTab === 'admin_classes' &&
                (activeSelfStudyPkgId ? (
                  <div className="fj-view-enter">
                    <TeacherSelfStudyWorkspace
                      packageId={activeSelfStudyPkgId}
                      onBackToClasses={() => {
                        setActiveSelfStudyPkgId(null);
                        setDynamicBreadcrumbParts(null);
                      }}
                      onBreadcrumbChange={(parts) => setDynamicBreadcrumbParts(parts)}
                      onOpenSubmissions={() => {
                        setActiveSelfStudyPkgId(null);
                        setDynamicBreadcrumbParts(null);
                        setCurrentTab('submissions');
                      }}
                      onPreviewAsStudent={() => {
                        if (isLocalPreviewHost) {
                          setLocalPreviewRole('student');
                          setActiveSelfStudyPkgId(null);
                          setDynamicBreadcrumbParts(null);
                          setCurrentTab('self_study');
                        } else {
                          window.open('/#self-study', '_blank');
                        }
                      }}
                    />
                  </div>
                ) : activeClassId ? (
                  <div className="fj-view-enter">
                    <TeacherClassDetail
                      classId={activeClassId}
                      initialTab={classInitialTab}
                      initialFilterZeroAc={classFilterZeroAc}
                      onOpenProblemEditor={handleOpenProblemEditor}
                    />
                  </div>
                ) : (
                  <div className="fj-view-enter">
                    <TeacherClassList onOpenSelfStudyPackage={handleOpenSelfStudyPackage} />
                  </div>
                ))}

              {/* 3. Kho bài (Bài tập · Chủ đề · Bộ đề) */}
              {currentTab === 'admin_topics' && (
                <div className="fj-view-enter">
                  <ProblemBank
                    initialFilter={problemBankFilter}
                    onOpenProblemEditor={handleOpenProblemEditor}
                    onOpenClass={(clsId) => handleOpenClassFromV2(clsId, { tab: 'assignments' })}
                    onBreadcrumbChange={setDynamicBreadcrumbParts}
                  />
                </div>
              )}

              {/* 4. Trang chủ học sinh (chỉ Admin tối cao) */}
              {isSuperAdmin &&
                (currentTab === 'admin_student_home' ||
                  currentTab === 'admin_banners' ||
                  currentTab === 'admin_countdowns') && (
                  <div className="fj-view-enter">
                    <StudentHomeManager
                      initialSubTab={
                        currentTab === 'admin_countdowns'
                          ? 'countdowns'
                          : currentTab === 'admin_banners'
                          ? 'banners'
                          : studentHomeSubTab
                      }
                    />
                  </div>
                )}

              {/* Trang phụ: Học sinh trong lớp của giáo viên */}
              {currentTab === 'admin_users' && (
                <div className="fj-view-enter">
                  <UserManager mode="teacher" />
                </div>
              )}

              {/* Trang phụ: Toàn bộ lịch sử nộp bài */}
              {currentTab === 'submissions' && (
                <div className="fj-view-enter">
                  <SubmissionHistory />
                </div>
              )}
            </>
          )}
        </AdminLayout>
      ) : (
        /* GIAO DIỆN HỌC SINH HỢP NHẤT (Lớp thường · Bộ đề · Gói tự học) */
        <div className="min-h-screen flex flex-col fj-student-root selection:bg-[#D32F2F] selection:text-white">
          <Navbar
            currentTab={currentTab}
            onOpenJoinCodeModal={() => setIsJoinCodeModalOpen(true)}
            onResetCourseSelection={() => setActiveStudentCourseId(null)}
            onResetExamSetSelection={() => setActiveStudentExamSetId(null)}
            setCurrentTab={(tab) => {
              if (isAuthLoading) return;
              if (isAdminOnlyTab(tab) && !isAdminAuthenticated) {
                setIsAuthModalOpen(true);
                return;
              }
              if ((tab === 'classes' || tab === 'problems') && isAdminAuthenticated) {
                return;
              }
              setCurrentTab(tab);
              storageService.setCurrentTab(tab);
              setSelectedProblem(null);
              setExamSetProblemContext(undefined);
              storageService.setSelectedProblemId(null);
            }}
          />

          <main className="flex-1">
            {/* Khóa học (Danh sách nhiều khóa học -> Lộ trình · Buổi học · Làm bài · Kiểm tra) */}
            {currentTab === 'self_study' && (
              <div className="fj-view-enter">
                <StudentSelfStudyWorkspace
                  selectedCourseId={activeStudentCourseId}
                  onSelectCourse={(cid) => setActiveStudentCourseId(cid)}
                  onBackToHome={() => {
                    setActiveStudentCourseId(null);
                    setCurrentTab('classes');
                  }}
                  onOpenJoinCodeModal={() => setIsJoinCodeModalOpen(true)}
                />
              </div>
            )}

            {/* Bộ đề của tôi (Bộ đề · Các đề · Chi tiết đề -> Làm bài) */}
            {currentTab === 'exam_sets' &&
              (activeSelectedProblem ? (
                <div className="fj-view-enter">
                  <ProblemView
                    problem={activeSelectedProblem}
                    contextLabel={examSetProblemContext || 'Bộ đề'}
                    onBackToList={handleBackToList}
                  />
                </div>
              ) : (
                <div className="fj-view-enter">
                  <StudentExamSetsView
                    selectedExamSetId={activeStudentExamSetId}
                    onSelectExamSet={(eid) => setActiveStudentExamSetId(eid)}
                    onSelectProblem={handleSelectProblem}
                    onOpenJoinCodeModal={() => setIsJoinCodeModalOpen(true)}
                  />
                </div>
              ))}

            {/* Lớp học của tôi (Trang chủ 2 cột · Trang lớp · Danh sách bài · Làm bài) */}
            {currentTab === 'classes' &&
              (activeClassId ? (
                activeSelectedProblem ? (
                  <div className="fj-view-enter">
                    <ProblemView
                      problem={activeSelectedProblem}
                      onBackToList={handleBackToList}
                    />
                  </div>
                ) : (
                  <div className="fj-view-enter">
                    <UserProblemList
                      onSelectProblem={(p) => handleSelectProblem(p)}
                      onBackToClasses={() => {
                        setActiveClassId(null);
                        setSelectedProblem(null);
                        storageService.setSelectedProblemId(null);
                        storageService.setActiveTopicId(null);
                      }}
                    />
                  </div>
                )
              ) : (
                <div className="fj-view-enter">
                  <StudentClassList
                    onSelectProblem={(p) => handleSelectProblem(p)}
                    onOpenSelfStudy={(courseId) => {
                      setActiveStudentCourseId(courseId || null);
                      setCurrentTab('self_study');
                    }}
                    onOpenExamSets={(examSetId) => {
                      setActiveStudentExamSetId(examSetId || null);
                      setCurrentTab('exam_sets');
                    }}
                    onOpenJoinCodeModal={() => setIsJoinCodeModalOpen(true)}
                  />
                </div>
              ))}

            {currentTab === 'submissions' && (
              <div className="fj-view-enter">
                <SubmissionHistory />
              </div>
            )}
          </main>

          <footer className="border-t border-[#D4D4D8] bg-[#FFFFFF] py-6 text-xs text-[#52525B]">
            <div className="fj-w flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <img
                  src="/faminh-mark.webp"
                  alt="Logo FAMINH"
                  width={26}
                  height={26}
                  className="w-[26px] h-[26px] object-contain shrink-0"
                />
                <span className="font-bold text-[#18181B]">
                  FAMINH <span style={{ color: '#D32F2F' }}>Judge</span>
                </span>
                <span>— Nền tảng luyện thi &amp; Chấm bài tự động chuẩn Themis</span>
              </div>

              <div className="flex items-center gap-2 text-[#52525B]">
                <span>Học sinh</span>
                <span>•</span>
                <span className="flex items-center gap-1">
                  Bản quyền thuộc <span className="font-semibold text-[#18181B]">FAMINH</span>{' '}
                  <Heart className="w-3 h-3 text-[#D32F2F] fill-[#D32F2F]" />
                </span>
              </div>
            </div>
          </footer>
        </div>
      )}
    </>
  );
}

export default function App() {
  return (
    <JudgeProvider>
      <UnifiedFeatureProvider>
        <MainApp />
      </UnifiedFeatureProvider>
    </JudgeProvider>
  );
}
