import React, { useState, useEffect, useMemo } from 'react';
import { useJudge } from '../../context/JudgeContext';
import { useUnifiedFeatures } from '../../context/UnifiedFeatureContext';
import {
  isClassOwner,
  normalizeCoTeacherIds,
  normalizeOwnerEmail,
  type Classroom,
} from '../../types/judge';
import { getRemainingDays } from '../../utils/serverTime';
import { PaymentConfigModal } from './PaymentConfigModal';
import { X, QrCode } from 'lucide-react';

export const TeacherClassList: React.FC = () => {
  const {
    classes,
    adminEmail,
    isSuperAdmin,
    createClass,
    updateClass,
    deleteClass,
    setActiveClassId,
    getStudentsInClass,
    getPendingStudentsInClass,
    classStudents,
    serverNowMs,
    showToast,
    openConfirmModal,
    refreshAllData,
  } = useJudge();

  const {
    paymentConfig,
    classPaymentSettings,
    setClassPaymentSetting,
    classAcademicProfiles,
    setClassAcademicProfile,
  } = useUnifiedFeatures();

  useEffect(() => {
    refreshAllData().catch(() => { });
    const interval = setInterval(() => {
      refreshAllData().catch(() => { });
    }, 20000);
    return () => clearInterval(interval);
  }, []);

  const [searchTerm, setSearchTerm] = useState('');

  // Modal Cấu hình Ảnh STK & Thanh toán dùng chung
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);

  // Modal Tạo / Sửa lớp học
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingClass, setEditingClass] = useState<Classroom | null>(null);
  const [classNameInput, setClassNameInput] = useState('');
  const [descriptionInput, setDescriptionInput] = useState('');
  const [requirePaymentInput, setRequirePaymentInput] = useState(false);
  const [tuitionFeeInput, setTuitionFeeInput] = useState('');

  // Thông tin bổ sung cho Lớp học trong Modal
  const [formatLabelInput, setFormatLabelInput] = useState('');
  const [scheduleLabelInput, setScheduleLabelInput] = useState('');
  const [classTargetAudienceInput, setClassTargetAudienceInput] = useState('');

  const handleOpenCreateModal = () => {
    setEditingClass(null);
    setClassNameInput('');
    setDescriptionInput('');
    setRequirePaymentInput(false);
    setTuitionFeeInput('');
    setFormatLabelInput('');
    setScheduleLabelInput('');
    setClassTargetAudienceInput('');
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (cls: Classroom) => {
    const payCfg = classPaymentSettings[cls.id];
    const prof = classAcademicProfiles[cls.id];
    setEditingClass(cls);
    setClassNameInput(cls.className);
    setDescriptionInput(cls.description);
    setRequirePaymentInput(Boolean(payCfg?.requirePayment));
    setTuitionFeeInput(payCfg?.tuitionFee || '');
    setFormatLabelInput(prof?.formatLabel || '');
    setScheduleLabelInput(prof?.scheduleLabel || '');
    setClassTargetAudienceInput(prof?.targetAudience || '');
    setIsModalOpen(true);
  };

  const handleSaveClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!classNameInput.trim()) {
      showToast('Thiếu thông tin', 'Vui lòng nhập tên lớp học!', 'warning');
      return;
    }

    if (editingClass) {
      updateClass(editingClass.id, {
        className: classNameInput.trim(),
        description: descriptionInput.trim(),
      });
      setClassPaymentSetting(editingClass.id, {
        requirePayment: requirePaymentInput,
        tuitionFee: requirePaymentInput ? tuitionFeeInput.trim() : '',
      });
      setClassAcademicProfile(editingClass.id, {
        formatLabel: formatLabelInput.trim() || undefined,
        scheduleLabel: scheduleLabelInput.trim() || undefined,
        targetAudience: classTargetAudienceInput.trim() || undefined,
      });
    } else {
      const createdCls = await createClass(classNameInput.trim(), descriptionInput.trim());
      if (createdCls?.id) {
        if (requirePaymentInput) {
          setClassPaymentSetting(createdCls.id, {
            requirePayment: true,
            tuitionFee: tuitionFeeInput.trim() || undefined,
          });
        }
        if (
          formatLabelInput.trim() ||
          scheduleLabelInput.trim() ||
          classTargetAudienceInput.trim()
        ) {
          setClassAcademicProfile(createdCls.id, {
            formatLabel: formatLabelInput.trim() || undefined,
            scheduleLabel: scheduleLabelInput.trim() || undefined,
            targetAudience: classTargetAudienceInput.trim() || undefined,
          });
        }
      }
    }

    setIsModalOpen(false);
  };

  const handleDeleteClass = (cls: Classroom) => {
    openConfirmModal({
      title: `Xóa lớp "${cls.className}"`,
      message: `Bạn có chắc chắn muốn xóa lớp học này không? Toàn bộ học sinh và bài tập thuộc lớp sẽ được ngắt kết nối.`,
      confirmLabel: 'Xác nhận xóa lớp',
      onConfirm: () => {
        deleteClass(cls.id);
      },
    });
  };

  const handleCopyJoinCode = (code: string, e: React.MouseEvent) => {
    e.stopPropagation();
    navigator.clipboard.writeText(code);
    showToast('Đã sao chép mã tham gia', `Mã "${code}" đã được lưu vào bộ nhớ tạm.`, 'success');
  };

  const regularRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return classes
      .filter((c) => {
        if (!q) return true;
        return (
          c.className.toLowerCase().includes(q) ||
          c.joinCode.toLowerCase().includes(q) ||
          (c.description || '').toLowerCase().includes(q)
        );
      })
      .map((cls) => {
        const studentCount = getStudentsInClass(cls.id).length;
        const pendingCount = getPendingStudentsInClass(cls.id).length;
        const expiries = classStudents
          .filter((cs) => cs.classId === cls.id && cs.expiresAt && cs.status !== 'rejected')
          .map((cs) => getRemainingDays(cs.expiresAt, serverNowMs))
          .filter((d): d is number => d !== null);
        const minRemain = expiries.length > 0 ? Math.min(...expiries) : null;

        const alerts: string[] = [];
        if (pendingCount > 0) alerts.push(`${pendingCount} chờ duyệt`);
        if (minRemain !== null) alerts.push(`Hạn gần nhất ${minRemain} ngày`);

        return {
          cls,
          studentCount,
          needsAttention: pendingCount > 0,
          alerts,
        };
      });
  }, [classes, searchTerm, getStudentsInClass, getPendingStudentsInClass, classStudents, serverNowMs]);

  return (
    <div
      className="banner-editorial-page w-full text-[#18181B] animate-in fade-in duration-150 space-y-6"
      style={{ fontFamily: "'Be Vietnam Pro', sans-serif" }}
    >
      {/* Header */}
      <div className="flex flex-wrap justify-between items-end gap-4">
        <div>
          <h1 className="text-[32px] font-bold text-[#18181B] tracking-tight leading-tight">
            Lớp học
          </h1>
          <p className="text-[14.5px] text-[#52525B] mt-1.5 max-w-[620px]">
            Mỗi lớp học là một không gian riêng với học sinh, chủ đề và bảng điểm chuẩn Themis.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setIsPaymentModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-[8px] border border-[#D4D4D8] bg-[#FFFFFF] hover:border-[#18181B] text-[#18181B] text-[14px] font-semibold transition-colors cursor-pointer"
            title="Cấu hình ảnh mã QR và số tài khoản khi mở lớp thu phí"
          >
            <QrCode className="w-4 h-4 text-[#D32F2F]" />
            <span>{paymentConfig.qrImageUrl ? 'Ảnh STK (Đã gắn)' : 'Cài đặt ảnh STK'}</span>
          </button>
          <button
            type="button"
            onClick={handleOpenCreateModal}
            className="px-5 py-2.5 rounded-[8px] bg-[#D32F2F] hover:bg-[#B71C1C] text-white text-[14.5px] font-semibold transition-colors cursor-pointer"
          >
            + Tạo lớp học
          </button>
        </div>
      </div>

      {/* Thanh tìm kiếm & tổng số lớp */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#D4D4D8] pb-3">
        <div className="text-[14.5px] font-semibold text-[#18181B]">
          Danh sách lớp ({regularRows.length}/{classes.length})
        </div>

        <div className="w-full sm:w-[300px]">
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Tìm theo tên lớp hoặc mã tham gia"
            className="w-full px-3.5 py-2 rounded-[8px] border border-[#D4D4D8] bg-[#FFFFFF] text-[14px] text-[#18181B] placeholder-[#71717A] focus:outline-none focus:border-[#18181B]"
          />
        </div>
      </div>

      {/* Bảng phẳng dưới đường kẻ đen 2px */}
      <div className="overflow-x-auto">
        <div className="min-w-[780px]">
          <div className="border-t-2 border-[#18181B] py-3 grid grid-cols-[1.6fr_150px_90px_1.4fr_190px] gap-4 items-center text-[13px] text-[#52525B]">
            <span>Lớp học</span>
            <span>Mã tham gia</span>
            <span>Sĩ số</span>
            <span>Cần xử lý</span>
            <span />
          </div>

          <div className="border-b border-[#D4D4D8] divide-y divide-[#D4D4D8]">
            {regularRows.map(({ cls, studentCount, needsAttention, alerts }) => {
              const payCfg = classPaymentSettings[cls.id];
              const hasStk = Boolean(payCfg?.requirePayment);
              const academicProfile = classAcademicProfiles[cls.id];
              const tutorMeta = [academicProfile?.formatLabel, academicProfile?.scheduleLabel]
                .filter(Boolean)
                .join(' · ');
              const isOwner = isClassOwner(cls, adminEmail);
              const coTeachers = normalizeCoTeacherIds(cls.coTeacherIds, cls.teacherId);
              const ownerEmail = normalizeOwnerEmail(cls.teacherId);

              return (
                <div
                  key={cls.id}
                  className="fj-row-hover py-4 grid grid-cols-[1.6fr_150px_90px_1.4fr_190px] gap-4 items-center text-[14px]"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-[#18181B] text-[15px] truncate">
                        {cls.className}
                      </span>
                      {!isOwner && (
                        <span
                          className="px-1.5 py-0.5 rounded bg-[#FEF3C7] text-[#92400E] text-[11px] font-bold shrink-0"
                          title={`Giáo viên chính: ${ownerEmail}`}
                        >
                          Đồng giảng dạy
                        </span>
                      )}
                      {coTeachers.length > 0 && (
                        <span
                          className="px-1.5 py-0.5 rounded bg-[#F4F4F5] border border-[#D4D4D8] text-[#52525B] text-[11px] font-semibold shrink-0"
                          title={`Cùng giảng dạy: ${coTeachers.join(', ')}`}
                        >
                          +{coTeachers.length} GV cùng dạy
                        </span>
                      )}
                    </div>
                    <div className="text-[12.5px] text-[#52525B] flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                      <span className={hasStk ? 'text-[#B35F00] font-semibold' : 'text-[#1B8A4B] font-semibold'}>
                        {hasStk ? (payCfg?.tuitionFee ? `Có STK · ${payCfg.tuitionFee}` : 'Có STK') : 'Miễn phí'}
                      </span>
                      <span>·</span>
                      <button
                        type="button"
                        onClick={() => {
                          setClassPaymentSetting(cls.id, {
                            requirePayment: !hasStk,
                            tuitionFee: payCfg?.tuitionFee,
                          });
                          showToast(
                            !hasStk ? 'Đã gắn ảnh STK cho lớp' : 'Đã bỏ ảnh STK (Miễn phí)',
                            !hasStk
                              ? `Lớp "${cls.className}" sẽ hiện ảnh STK khi học sinh nhập mã xin vào.`
                              : `Lớp "${cls.className}" đã chuyển sang Miễn phí (không hiện ảnh STK).`,
                            'info'
                          );
                        }}
                        className="text-[12px] text-[#52525B] hover:text-[#D32F2F] underline underline-offset-2 cursor-pointer"
                      >
                        {hasStk ? 'Bỏ STK' : 'Gắn STK'}
                      </button>
                    </div>
                    {tutorMeta && (
                      <div className="text-[12px] text-[#52525B] mt-1 truncate" title={tutorMeta}>
                        {tutorMeta}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-[14px] text-[#18181B]">
                      {cls.joinCode}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => handleCopyJoinCode(cls.joinCode, e)}
                      className="text-[12.5px] text-[#52525B] hover:text-[#18181B] underline underline-offset-2 cursor-pointer"
                    >
                      Sao chép
                    </button>
                  </div>

                  <div className="font-mono text-[#18181B]">{studentCount}</div>

                  <div className="text-[13px]">
                    {alerts.length > 0 ? (
                      <span className={needsAttention ? 'text-[#B35F00] font-medium' : 'text-[#52525B]'}>
                        {alerts.join(' · ')}
                      </span>
                    ) : (
                      <span className="text-[#52525B]">Ổn định</span>
                    )}
                  </div>

                  <div className="text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleOpenEditModal(cls)}
                      className="text-[13.5px] text-[#52525B] hover:text-[#18181B] cursor-pointer"
                    >
                      Sửa
                    </button>
                    {(isSuperAdmin || isOwner) && (
                      <button
                        type="button"
                        onClick={() => handleDeleteClass(cls)}
                        className="text-[13.5px] text-[#52525B] hover:text-[#D32F2F] cursor-pointer ml-3"
                      >
                        Xóa
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setActiveClassId(cls.id)}
                      className="text-[14px] font-semibold text-[#D32F2F] hover:underline cursor-pointer ml-4"
                    >
                      Mở lớp →
                    </button>
                  </div>
                </div>
              );
            })}

            {regularRows.length === 0 && (
              <div className="py-12 text-center text-[14px] text-[#52525B]">
                Chưa có lớp học nào khớp bộ lọc.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Modal Tạo / Sửa lớp học */}
      {isModalOpen && (
        <div
          onClick={() => setIsModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[520px] max-h-[90vh] flex flex-col overflow-hidden rounded-xl border border-[#D4D4D8] bg-[#FFFFFF] text-[#18181B] shadow-2xl"
          >
            <div className="flex items-center justify-between px-6 pt-5 pb-3 border-b border-[#D4D4D8] shrink-0">
              <h3 className="text-[19px] font-bold text-[#18181B]">
                {editingClass ? 'Chỉnh sửa lớp học' : 'Tạo lớp học mới'}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="text-[#52525B] hover:text-[#18181B] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveClass} className="flex flex-col flex-1 min-h-0">
              <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
              <div>
                <label className="block text-[13.5px] font-semibold text-[#18181B] mb-1.5">
                  Tên lớp học *
                </label>
                <input
                  type="text"
                  value={classNameInput}
                  onChange={(e) => setClassNameInput(e.target.value)}
                  placeholder="Ví dụ: CPP05 - Luyện thi Chuyên Tin"
                  className="w-full px-3.5 py-2.5 bg-[#FFFFFF] border border-[#D4D4D8] rounded-lg text-sm text-[#18181B] focus:outline-none focus:border-[#18181B]"
                  required
                  autoFocus
                />
              </div>

              {/* Bật / Tắt gắn ảnh STK thu phí */}
              <div className="p-3.5 rounded-[8px] bg-[#FAFAFA] border border-[#D4D4D8] space-y-2.5">
                <label className="flex items-start gap-2.5 cursor-pointer text-[13.5px] text-[#18181B]">
                  <input
                    type="checkbox"
                    checked={requirePaymentInput}
                    onChange={(e) => setRequirePaymentInput(e.target.checked)}
                    className="mt-1 accent-[#D32F2F]"
                  />
                  <span>
                    <b>Gắn ảnh STK chuyển khoản (Thu phí)</b>
                    <span className="block text-[12px] text-[#52525B] mt-0.5">
                      Bật để hiện ảnh QR/STK chung khi học sinh đăng ký; tắt khi muốn mở miễn phí.
                    </span>
                  </span>
                </label>

                {requirePaymentInput && (
                  <div className="pl-6">
                    <label className="block text-[12.5px] font-semibold text-[#18181B] mb-1">
                      Học phí <span className="font-normal text-[#52525B]">(không bắt buộc)</span>
                    </label>
                    <input
                      type="text"
                      value={tuitionFeeInput}
                      onChange={(e) => setTuitionFeeInput(e.target.value)}
                      placeholder="VD: 490.000đ"
                      className="w-full px-3 py-1.5 bg-[#FFFFFF] border border-[#D4D4D8] rounded-lg text-sm font-mono"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[13.5px] font-semibold text-[#18181B] mb-1.5">
                  Mô tả ngắn <span className="font-normal text-[#52525B]">(không bắt buộc)</span>
                </label>
                <textarea
                  rows={2}
                  value={descriptionInput}
                  onChange={(e) => setDescriptionInput(e.target.value)}
                  placeholder="Mô tả nội dung hoặc yêu cầu lớp học..."
                  className="w-full p-3 bg-[#FFFFFF] border border-[#D4D4D8] rounded-lg text-sm text-[#18181B] focus:outline-none focus:border-[#18181B] resize-none"
                />
              </div>

              {/* Thông tin bổ sung cho Lớp học */}
              <div className="p-3.5 rounded-[8px] bg-[#FAFAFA] border border-[#D4D4D8] space-y-3">
                <div className="text-[13.5px] font-bold text-[#18181B]">
                  Thông tin lịch học{' '}
                  <span className="font-normal text-[#52525B]">(tùy chọn)</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[12px] font-semibold text-[#52525B] mb-1">
                      Hình thức lớp
                    </label>
                    <input
                      type="text"
                      value={formatLabelInput}
                      onChange={(e) => setFormatLabelInput(e.target.value)}
                      placeholder="Kèm 1-1 / Nhóm nhỏ"
                      className="w-full px-3 py-1.5 bg-[#FFFFFF] border border-[#D4D4D8] rounded-lg text-[13px] text-[#18181B]"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] font-semibold text-[#52525B] mb-1">
                      Lịch học
                    </label>
                    <input
                      type="text"
                      value={scheduleLabelInput}
                      onChange={(e) => setScheduleLabelInput(e.target.value)}
                      placeholder="Thứ 3 & Thứ 6 · 19:30"
                      className="w-full px-3 py-1.5 bg-[#FFFFFF] border border-[#D4D4D8] rounded-lg text-[13px] text-[#18181B]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[12px] font-semibold text-[#52525B] mb-1">
                    Đối tượng học sinh
                  </label>
                  <input
                    type="text"
                    value={classTargetAudienceInput}
                    onChange={(e) => setClassTargetAudienceInput(e.target.value)}
                    placeholder="VD: HS lớp 8–10 mục tiêu HSG Tin học & Chuyên Tin"
                    className="w-full px-3 py-1.5 bg-[#FFFFFF] border border-[#D4D4D8] rounded-lg text-[13px] text-[#18181B]"
                  />
                </div>
              </div>
              </div>

              <div className="flex items-center justify-end gap-3 px-6 py-3.5 border-t border-[#D4D4D8] bg-[#FAFAFA] shrink-0">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 text-sm font-semibold text-[#52525B] hover:text-[#18181B] cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-lg text-sm font-semibold bg-[#D32F2F] hover:bg-[#B71C1C] text-white transition-colors cursor-pointer"
                >
                  {editingClass ? 'Lưu thay đổi' : 'Tạo lớp ngay'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Cấu hình Ảnh STK & Thông tin chuyển khoản dùng chung */}
      <PaymentConfigModal
        isOpen={isPaymentModalOpen}
        onClose={() => setIsPaymentModalOpen(false)}
      />
    </div>
  );
};
