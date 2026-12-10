import React from 'react';
import { useJudge } from '../../context/JudgeContext';
import type { AdminTabType } from '../admin/AdminLayout';

interface NavbarProps {
  currentTab: AdminTabType;
  setCurrentTab: (tab: AdminTabType) => void;
  onOpenJoinCodeModal?: () => void;
  onResetCourseSelection?: () => void;
  onResetExamSetSelection?: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentTab,
  setCurrentTab,
  onResetCourseSelection,
  onResetExamSetSelection,
}) => {
  const {
    isAdminAuthenticated,
    currentStudent,
    logoutStudent,
    setAuthModalTab,
    setIsAuthModalOpen,
    setIsChangeNameModalOpen,
    activeClass,
    setActiveClassId,
    isLocalPreviewHost,
    localPreviewRole,
    setLocalPreviewRole,
  } = useJudge();

  const handleBrandClick = () => {
    setActiveClassId(null);
    onResetCourseSelection?.();
    onResetExamSetSelection?.();
    if (isAdminAuthenticated) {
      setCurrentTab('admin_overview');
    } else {
      setCurrentTab('classes');
    }
  };

  return (
    <nav
      className="fj-navbar-dark"
      style={{
        borderBottom: '3px solid #D32F2F',
        background: '#18181B',
        position: 'sticky',
        top: 0,
        zIndex: 40,
      }}
    >
      <div className="fj-w fj-nv overflow-x-auto" style={{ height: 60, gap: 24 }}>
        {/* Brand */}
        <button
          type="button"
          onClick={handleBrandClick}
          className="bg-transparent border-none p-0 cursor-pointer flex items-center gap-2.5 whitespace-nowrap shrink-0"
          style={{ fontSize: 18, fontWeight: 800, color: '#FFFFFF', letterSpacing: '-0.02em' }}
          title="Trang chủ FAMINH Online Judge"
        >
          <span
            style={{
              width: 34,
              height: 34,
              borderRadius: 7,
              background: '#FFFFFF',
              padding: 3,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <img
              src="/faminh-mark.webp"
              alt="Logo FAMINH"
              width={28}
              height={28}
              style={{ width: 28, height: 28, objectFit: 'contain', display: 'block' }}
            />
          </span>
          <span>FAMINH</span>
          <span
            style={{
              background: '#D32F2F',
              color: '#FFFFFF',
              padding: '2px 7px',
              borderRadius: 4,
              fontSize: 12.5,
              fontWeight: 700,
              letterSpacing: '0.01em',
            }}
          >
            Judge
          </span>
        </button>

        {/* Điều hướng gọn theo phong cách báo in */}
        <div className="flex items-center gap-6 h-full">
          <button
            type="button"
            className={`nav-link whitespace-nowrap ${
              currentTab === 'classes' && !activeClass ? 'on' : ''
            }`}
            style={{ height: 60 }}
            onClick={() => {
              setCurrentTab('classes');
              setActiveClassId(null);
            }}
          >
            Lớp học của tôi
          </button>

          {activeClass && (
            <button
              type="button"
              className={`nav-link whitespace-nowrap ${
                currentTab === 'classes' && activeClass ? 'on' : ''
              }`}
              style={{ height: 60 }}
              onClick={() => setCurrentTab('classes')}
            >
              Bài tập lớp
            </button>
          )}

          <button
            type="button"
            className={`nav-link whitespace-nowrap ${currentTab === 'self_study' ? 'on' : ''}`}
            style={{ height: 60 }}
            onClick={() => {
              setCurrentTab('self_study');
              setActiveClassId(null);
              onResetCourseSelection?.();
            }}
          >
            Khóa học
          </button>

          <button
            type="button"
            className={`nav-link whitespace-nowrap ${currentTab === 'exam_sets' ? 'on' : ''}`}
            style={{ height: 60 }}
            onClick={() => {
              setCurrentTab('exam_sets');
              setActiveClassId(null);
              onResetExamSetSelection?.();
            }}
          >
            Luyện đề
          </button>

          <button
            type="button"
            className={`nav-link whitespace-nowrap ${currentTab === 'submissions' ? 'on' : ''}`}
            style={{ height: 60 }}
            onClick={() => setCurrentTab('submissions')}
          >
            Lịch sử nộp bài
          </button>
        </div>

        <span style={{ flex: 1 }} />

        {/* Tài khoản học sinh gọn tối giản trên nền đen than */}
        <div className="flex items-center gap-4 shrink-0 whitespace-nowrap text-[14.5px]">
          {currentStudent ? (
            <>
              <span className="font-semibold text-white" title={currentStudent.email}>
                {currentStudent.fullName}
              </span>
              <button
                type="button"
                onClick={() => setIsChangeNameModalOpen(true)}
                className="text-[#A1A1AA] hover:text-white bg-transparent border-none cursor-pointer p-0 text-[14px]"
              >
                Đổi tên
              </button>
              <button
                type="button"
                onClick={() => {
                  if (isLocalPreviewHost && localPreviewRole !== 'auto') {
                    setLocalPreviewRole('auto');
                    setIsAuthModalOpen(true);
                    return;
                  }
                  logoutStudent();
                }}
                className="text-[#A1A1AA] hover:text-[#FCA5A5] bg-transparent border-none cursor-pointer p-0 text-[14px]"
              >
                Thoát
              </button>
            </>
          ) : (
            <button
              type="button"
              className="px-3.5 py-1.5 rounded-[6px] bg-[#D32F2F] hover:bg-[#B71C1C] text-white border-none cursor-pointer text-[13.5px] font-semibold"
              onClick={() => {
                setAuthModalTab('student');
                setIsAuthModalOpen(true);
              }}
            >
              Đăng nhập
            </button>
          )}
        </div>
      </div>
    </nav>
  );
};
