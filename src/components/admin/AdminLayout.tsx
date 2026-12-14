import React, { useState, useEffect, useMemo } from 'react';
import { useJudge } from '../../context/JudgeContext';
import { useUnifiedFeatures } from '../../context/UnifiedFeatureContext';
import { storageService } from '../../services/storageService';
import { supabase } from '../../services/supabaseClient';
import {
  Menu,
  X,
  ArrowLeft,
} from 'lucide-react';

export type AdminTabType =
  | 'classes'
  | 'problems'
  | 'exam_sets'
  | 'mock_exams'
  | 'courses'
  | 'admin_overview'
  | 'admin_classes'
  | 'admin_topics'
  | 'admin_mock_exams'
  | 'admin_courses'
  | 'admin_student_home'
  | 'admin_users'
  | 'admin_banners'
  | 'admin_countdowns'
  | 'submissions';

interface AdminLayoutProps {
  currentTab: AdminTabType;
  setCurrentTab: (tab: AdminTabType) => void;
  breadcrumb?: React.ReactNode;
  canCreateCourses?: boolean;
  onResetEditing?: () => void;
  onSwitchToAdmin?: () => void;
  children: React.ReactNode;
}

export const AdminLayout: React.FC<AdminLayoutProps> = ({
  currentTab,
  setCurrentTab,
  breadcrumb,
  canCreateCourses = false,
  onResetEditing,
  onSwitchToAdmin,
  children,
}) => {
  const {
    adminEmail: contextAdminEmail,
    isSuperAdmin,
    logoutAdmin,
    setActiveClassId,
    classes,
    getPendingStudentsInClass,
  } = useJudge();

  const { examSets } = useUnifiedFeatures();

  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const [displayEmail, setDisplayEmail] = useState<string>(() => {
    return contextAdminEmail || storageService.getAdminEmail() || 'leduyducminh@gmail.com';
  });

  useEffect(() => {
    if (contextAdminEmail) {
      setDisplayEmail(contextAdminEmail);
      return;
    }
    const cached = storageService.getAdminEmail();
    if (cached) {
      setDisplayEmail(cached);
      return;
    }
    supabase.auth
      .getUser()
      .then(({ data }) => {
        if (data?.user?.email) {
          setDisplayEmail(data.user.email);
          storageService.setAdminEmail(data.user.email);
        }
      })
      .catch(() => {});
  }, [contextAdminEmail]);

  // Tổng việc cần xử lý ở Lớp học (hiển thị badge nhỏ trên sidebar)
  const pendingClassActionCount = useMemo(() => {
    return classes.reduce((sum, cls) => sum + getPendingStudentsInClass(cls.id).length, 0);
  }, [classes, getPendingStudentsInClass]);

  const pendingExamSetActionCount = useMemo(() => {
    return examSets.reduce((sum, es) => sum + (es.pendingRequests?.length || 0), 0);
  }, [examSets]);

  const handleLogout = () => {
    logoutAdmin();
    setCurrentTab('classes');
    setActiveClassId(null);
    onResetEditing?.();
  };

  const handleOpenStudentView = () => {
    if (typeof window !== 'undefined') {
      window.open('/#classes', '_blank');
    }
  };

  const navigate = (tab: AdminTabType) => {
    setCurrentTab(tab);
    setActiveClassId(null);
    onResetEditing?.();
    setIsMobileMenuOpen(false);
  };

  const isStudentHomeActive =
    currentTab === 'admin_student_home' ||
    currentTab === 'admin_banners' ||
    currentTab === 'admin_countdowns';

  type SidebarItem = {
    id: string;
    label: string;
    isActive: boolean;
    badge?: number;
    onClick: () => void;
  };

  const navGroups: Array<{ groupLabel: string; items: SidebarItem[] }> = [
    {
      groupLabel: 'Giảng dạy',
      items: [
        {
          id: 'admin_overview',
          label: 'Tổng quan',
          isActive: currentTab === 'admin_overview',
          onClick: () => navigate('admin_overview'),
        },
        {
          id: 'admin_classes',
          label: 'Lớp học',
          isActive: currentTab === 'admin_classes',
          badge: pendingClassActionCount > 0 ? pendingClassActionCount : undefined,
          onClick: () => navigate('admin_classes'),
        },
        {
          id: 'admin_topics',
          label: 'Kho học liệu',
          isActive: currentTab === 'admin_topics',
          badge: pendingExamSetActionCount > 0 ? pendingExamSetActionCount : undefined,
          onClick: () => navigate('admin_topics'),
        },
        {
          id: 'admin_mock_exams',
          label: 'Thi thử',
          isActive: currentTab === 'admin_mock_exams',
          onClick: () => navigate('admin_mock_exams'),
        },
        ...(isSuperAdmin || canCreateCourses
          ? [
              {
                id: 'admin_courses',
                label: 'Khóa học',
                isActive: currentTab === 'admin_courses',
                onClick: () => navigate('admin_courses'),
              },
            ]
          : []),
      ],
    },
    {
      groupLabel: 'Theo dõi học sinh',
      items: [
        {
          id: 'admin_users',
          label: 'Tài khoản học sinh',
          isActive: currentTab === 'admin_users',
          onClick: () => navigate('admin_users'),
        },
        {
          id: 'submissions',
          label: 'Lịch sử nộp bài',
          isActive: currentTab === 'submissions',
          onClick: () => navigate('submissions'),
        },
      ],
    },
  ];

  const defaultBreadcrumbLabel = (() => {
    if (currentTab === 'admin_overview') return 'Tổng quan';
    if (currentTab === 'admin_classes') return 'Lớp học';
    if (currentTab === 'admin_topics') return 'Kho học liệu';
    if (currentTab === 'admin_mock_exams') return 'Thi thử';
    if (currentTab === 'admin_courses') return 'Khóa học';
    if (isStudentHomeActive) return 'Trang chủ học sinh';
    if (currentTab === 'admin_users') return 'Tài khoản học sinh';
    if (currentTab === 'submissions') return 'Lịch sử nộp bài';
    return 'Tổng quan';
  })();

  return (
    <div
      className="gv2-shell min-h-screen h-screen flex overflow-hidden antialiased bg-[#F5F5F7] text-[#18181B]"
      style={{ fontFamily: "'Be Vietnam Pro', sans-serif" }}
    >
      {/* Backdrop mobile */}
      {isMobileMenuOpen && (
        <div
          onClick={() => setIsMobileMenuOpen(false)}
          className="fixed inset-0 bg-black/50 z-40 md:hidden"
        />
      )}

      {/* 1. SIDEBAR GV v2 — Đen than (#18181B) + Đỏ FAMINH (#D32F2F) */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-[236px] h-full md:h-screen shrink-0 bg-[#18181B] text-[#F4F4F5] border-r border-[#27272A] flex flex-col px-[14px] py-5 md:static transition-transform duration-200 select-none ${
          isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        <div className="flex flex-col flex-1 min-h-0 overflow-y-auto">
          {/* Logo */}
          <div className="px-3 pb-4 mb-5 border-b border-[#27272A] flex items-center justify-between">
            <button
              type="button"
              onClick={() => navigate('admin_overview')}
              className="gv2-sidebar-brand inline-flex items-center gap-2 text-[17.5px] font-extrabold tracking-tight text-white cursor-pointer text-left"
            >
              <span>FAMINH</span>
              <span className="px-1.5 py-0.5 rounded-[4px] bg-[#D32F2F] text-white text-[11.5px] font-bold tracking-normal">
                Teacher
              </span>
            </button>
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(false)}
              className="md:hidden text-[#A1A1AA] hover:text-white p-1"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Điều hướng phẳng chuẩn Đỏ · Trắng · Đen than */}
          <nav className="space-y-5">
            {navGroups.map((group, idx) => (
              <div key={group.groupLabel}>
                {idx > 0 && (
                  <div className="gv2-sidebar-muted text-[11.5px] text-[#A1A1AA] mb-[6px] mx-3 font-medium">
                    {group.groupLabel}
                  </div>
                )}
                <div className="space-y-1">
                  {group.items.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={item.onClick}
                      className={`w-full text-left flex items-center justify-between gap-2 px-3 py-[9px] rounded-[6px] text-[14.5px] transition-colors cursor-pointer ${
                        item.isActive
                          ? 'gv2-nav-btn-active bg-[#D32F2F] text-white font-semibold'
                          : 'gv2-nav-btn text-[#D4D4D8] hover:bg-[#27272A] hover:text-white font-medium'
                      }`}
                    >
                      <span className="truncate">{item.label}</span>
                      {item.badge !== undefined && (
                        <span
                          className={`font-mono text-[11px] font-bold px-1.5 py-0.5 rounded-[4px] leading-none shrink-0 ${
                            item.isActive
                              ? 'fj-badge-inv bg-white text-[#D32F2F]'
                              : 'bg-[#D32F2F] text-white'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </nav>
        </div>

        {/* Chân sidebar: Email & Đăng xuất */}
        <div className="pt-3.5 px-3 border-t border-[#27272A] text-[13px] shrink-0">
          <div className="gv2-sidebar-brand font-bold text-white truncate" title={displayEmail}>
            {displayEmail}
          </div>
          <div className="mt-1">
            <button
              type="button"
              onClick={handleLogout}
              className="gv2-sidebar-muted text-[#A1A1AA] hover:text-[#FCA5A5] underline underline-offset-[3px] cursor-pointer"
            >
              Đăng xuất
            </button>
          </div>
        </div>
      </aside>

      {/* 2. VÙNG NỘI DUNG CHÍNH (#F5F5F7) */}
      <div className="flex-1 flex flex-col min-w-0 h-screen overflow-hidden bg-[#F5F5F7]">
        {/* Top Bar 64px nền trắng sạch */}
        <header
          data-studio-header
          className="h-16 min-h-16 shrink-0 border-b border-[#E4E4E7] bg-[#FFFFFF] px-6 sm:px-10 lg:px-12 flex items-center justify-between gap-4 sticky top-0 z-20"
        >
          <div className="flex items-center gap-3 min-w-0 text-[15px] text-[#52525B]">
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(true)}
              className="md:hidden p-1.5 rounded-lg text-[#18181B] hover:bg-[#F4F4F5]"
              aria-label="Mở menu điều hướng"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="truncate">
              {breadcrumb ?? <span>{defaultBreadcrumbLabel}</span>}
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            {isSuperAdmin && onSwitchToAdmin && (
              <button
                type="button"
                onClick={onSwitchToAdmin}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[7px] border border-[#D4D4D8] hover:border-[#18181B] bg-[#FFFFFF] text-[13.5px] font-semibold text-[#18181B] transition-colors whitespace-nowrap cursor-pointer"
                title="Quay lại màn quản trị toàn hệ thống FAMINH Admin"
              >
                <ArrowLeft className="w-3.5 h-3.5 text-[#D32F2F]" />
                <span className="hidden sm:inline">Quay lại FAMINH Admin</span>
                <span className="sm:hidden">Admin</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleOpenStudentView}
              className="text-[14.5px] font-semibold text-[#18181B] hover:text-[#D32F2F] underline underline-offset-[3px] whitespace-nowrap shrink-0 cursor-pointer"
            >
              Xem như học sinh ↗
            </button>
          </div>
        </header>

        {/* Nội dung chính */}
        <main className="flex-1 overflow-y-auto min-h-0 bg-[#F5F5F7] px-6 sm:px-10 lg:px-12 py-8 sm:py-10 pb-20">
          <div className="max-w-[1280px] mx-auto w-full">{children}</div>
        </main>
      </div>
    </div>
  );
};
