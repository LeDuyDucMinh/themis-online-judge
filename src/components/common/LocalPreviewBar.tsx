import React, { useState } from 'react';
import { useJudge } from '../../context/JudgeContext';
import { useUnifiedFeatures } from '../../context/UnifiedFeatureContext';
import { RotateCcw, ChevronDown, ChevronUp } from 'lucide-react';

interface LocalPreviewBarProps {
  onSwitchedRole?: (target: 'student' | 'teacher' | 'admin') => void;
}

/**
 * Thanh chuyển nhanh Học sinh ↔ Giáo viên ↔ Admin chỉ xuất hiện trên localhost / 127.0.0.1
 * để duyệt trước giao diện mà không ảnh hưởng dữ liệu hay phiên đăng nhập trên web thật.
 */
export const LocalPreviewBar: React.FC<LocalPreviewBarProps> = ({ onSwitchedRole }) => {
  const {
    isLocalPreviewHost,
    isAdminAuthenticated,
    isInAdminPortal,
    setLocalPreviewRole,
    showToast,
  } = useJudge();
  const { resetAllLocalDemoData } = useUnifiedFeatures();

  const [collapsed, setCollapsed] = useState(false);

  if (!isLocalPreviewHost) return null;

  const currentMode: 'student' | 'teacher' | 'admin' = isInAdminPortal
    ? 'admin'
    : isAdminAuthenticated
    ? 'teacher'
    : 'student';

  const handleSwitch = (target: 'student' | 'teacher' | 'admin') => {
    setLocalPreviewRole(target);
    onSwitchedRole?.(target);
  };

  const currentLabel =
    currentMode === 'admin' ? 'Admin' : currentMode === 'teacher' ? 'Giáo viên' : 'Học sinh';

  if (collapsed) {
    return (
      <button
        type="button"
        onClick={() => setCollapsed(false)}
        className="fixed bottom-3.5 right-3.5 z-[60] flex items-center gap-2 rounded-full bg-[#18181B]/95 text-[#FFFFFF] px-3 py-1.5 shadow-lg border border-[#27272A] text-[12px] font-semibold cursor-pointer hover:bg-[#18181B]"
        style={{ fontFamily: "'Be Vietnam Pro', sans-serif" }}
      >
        <span className="inline-block w-2 h-2 rounded-full bg-[#1B8A4B]" />
        <span>Localhost · {currentLabel}</span>
        <ChevronUp className="w-3.5 h-3.5 text-[#A1A1AA]" />
      </button>
    );
  }

  return (
    <div
      className="fixed bottom-3.5 right-3.5 z-[60] flex items-center gap-2 rounded-full bg-[#18181B]/95 text-[#FFFFFF] px-3 py-1.5 shadow-xl border border-[#27272A] text-[12px] backdrop-blur-xs"
      style={{ fontFamily: "'Be Vietnam Pro', sans-serif" }}
    >
      <span
        className="inline-block w-2 h-2 rounded-full bg-[#1B8A4B] shrink-0"
        title="Đang chạy xem trước Localhost — không đẩy lên web"
      />

      <div className="flex items-center rounded-full bg-[#2E2A24] p-0.5">
        <button
          type="button"
          onClick={() => handleSwitch('student')}
          className={`px-2.5 py-1 rounded-full font-semibold transition-colors cursor-pointer border-none ${
            currentMode === 'student'
              ? 'bg-[#D32F2F] text-white'
              : 'bg-transparent text-[#D4D4D8] hover:text-white'
          }`}
        >
          Học sinh
        </button>
        <button
          type="button"
          onClick={() => handleSwitch('teacher')}
          className={`px-2.5 py-1 rounded-full font-semibold transition-colors cursor-pointer border-none ${
            currentMode === 'teacher'
              ? 'bg-[#D32F2F] text-white'
              : 'bg-transparent text-[#D4D4D8] hover:text-white'
          }`}
        >
          Giáo viên
        </button>
        <button
          type="button"
          onClick={() => handleSwitch('admin')}
          className={`px-2.5 py-1 rounded-full font-semibold transition-colors cursor-pointer border-none ${
            currentMode === 'admin'
              ? 'bg-[#D32F2F] text-white'
              : 'bg-transparent text-[#D4D4D8] hover:text-white'
          }`}
        >
          Admin
        </button>
      </div>

      <button
        type="button"
        onClick={() => {
          resetAllLocalDemoData();
          showToast(
            'Đã đặt lại dữ liệu mẫu',
            'Bộ đề và Khóa học cục bộ đã trở về trạng thái mẫu ban đầu.',
            'info'
          );
        }}
        className="p-1.5 rounded-full text-[#D4D4D8] hover:text-white hover:bg-[#2E2A24] bg-transparent border-none cursor-pointer"
        title="Đặt lại dữ liệu mẫu cục bộ"
      >
        <RotateCcw className="w-3.5 h-3.5" />
      </button>

      <button
        type="button"
        onClick={() => setCollapsed(true)}
        className="p-1 rounded-full text-[#A1A1AA] hover:text-white hover:bg-[#2E2A24] bg-transparent border-none cursor-pointer"
        title="Thu gọn"
      >
        <ChevronDown className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
