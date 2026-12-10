import React, { useState, useEffect, useMemo } from 'react';
import { useJudge } from '../../context/JudgeContext';
import { useUnifiedFeatures } from '../../context/UnifiedFeatureContext';
import type { Classroom } from '../../types/judge';
import type { SelfStudyPackage } from '../../types/unified';
import { getRemainingDays } from '../../utils/serverTime';
import { PaymentConfigModal } from './PaymentConfigModal';
import { X, QrCode } from 'lucide-react';

interface TeacherClassListProps {
  onOpenSelfStudyPackage?: (pkgId: string) => void;
}

export const TeacherClassList: React.FC<TeacherClassListProps> = ({ onOpenSelfStudyPackage }) => {
  const {
    classes,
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
    selfStudyPackages,
    paymentConfig,
    classPaymentSettings,
    setClassPaymentSetting,
    classAcademicProfiles,
    setClassAcademicProfile,
    createSelfStudyPackage,
    updateSelfStudyPackage,
    deleteSelfStudyPackage,
  } = useUnifiedFeatures();

  useEffect(() => {
    refreshAllData().catch(() => { });
    const interval = setInterval(() => {
      refreshAllData().catch(() => { });
    }, 20000);
    return () => clearInterval(interval);
  }, []);

  const [filterTab, setFilterTab] = useState<'all' | 'regular' | 'self_study'>('all');
  const [searchTerm, setSearchTerm] = useState('');

  // Modal Cấu hình Ảnh STK & Thanh toán dùng chung
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);

  // Modal Tạo / Sửa lớp học hoặc Khóa học
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingClass, setEditingClass] = useState<Classroom | null>(null);
  const [editingSelfStudy, setEditingSelfStudy] = useState<SelfStudyPackage | null>(null);
  const [createKind, setCreateKind] = useState<'regular' | 'self_study'>('regular');
  const [classNameInput, setClassNameInput] = useState('');
  const [descriptionInput, setDescriptionInput] = useState('');
  const [levelLabelInput, setLevelLabelInput] = useState('Cơ bản');
  const [codePrefixInput, setCodePrefixInput] = useState('CB');
  const [requirePaymentInput, setRequirePaymentInput] = useState(false);
  const [tuitionFeeInput, setTuitionFeeInput] = useState('');

  // Thông tin riêng cho Lớp gia sư trong Modal
  const [formatLabelInput, setFormatLabelInput] = useState('');
  const [scheduleLabelInput, setScheduleLabelInput] = useState('');
  const [classTargetAudienceInput, setClassTargetAudienceInput] = useState('');

  // Thông tin học thuật & Marketing cho Khóa học trong Modal
  const [targetAudienceInput, setTargetAudienceInput] = useState('');
  const [outcomesInput, setOutcomesInput] = useState('');

  const COURSE_LEVEL_PRESETS = ['Nền tảng', 'Cơ bản', 'Nâng cao'] as const;

  const handleOpenCreateModal = (initialKind: 'regular' | 'self_study' = 'regular') => {
    const nextCourseNum = selfStudyPackages.length + 1;
    const defaultTier =
      nextCourseNum === 1 ? 'Nền tảng' : nextCourseNum === 2 ? 'Cơ bản' : 'Nâng cao';
    const defaultPrefix = nextCourseNum === 1 ? 'NT' : nextCourseNum === 2 ? 'CB' : 'NC';
    setEditingClass(null);
    setEditingSelfStudy(null);
    setCreateKind(initialKind);
    setClassNameInput('');
    setDescriptionInput('');
    setLevelLabelInput(defaultTier);
    setCodePrefixInput(defaultPrefix);
    setRequirePaymentInput(initialKind === 'self_study');
    setTuitionFeeInput('');
    setFormatLabelInput('');
    setScheduleLabelInput('');
    setClassTargetAudienceInput('');
    setTargetAudienceInput('');
    setOutcomesInput('');
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (cls: Classroom) => {
    const payCfg = classPaymentSettings[cls.id];
    const prof = classAcademicProfiles[cls.id];
    setEditingClass(cls);
    setEditingSelfStudy(null);
    setCreateKind('regular');
    setClassNameInput(cls.className);
    setDescriptionInput(cls.description);
    setRequirePaymentInput(Boolean(payCfg?.requirePayment));
    setTuitionFeeInput(payCfg?.tuitionFee || '');
    setFormatLabelInput(prof?.formatLabel || '');
    setScheduleLabelInput(prof?.scheduleLabel || '');
    setClassTargetAudienceInput(prof?.targetAudience || '');
    setIsModalOpen(true);
  };

  const handleOpenEditSelfStudyModal = (pkg: SelfStudyPackage) => {
    setEditingClass(null);
    setEditingSelfStudy(pkg);
    setCreateKind('self_study');
    setClassNameInput(pkg.name);
    setDescriptionInput(pkg.description || '');
    setLevelLabelInput(pkg.levelLabel);
    setCodePrefixInput(pkg.codePrefix);
    setRequirePaymentInput(pkg.requirePayment !== false);
    setTuitionFeeInput(pkg.tuitionFee || '');
    setTargetAudienceInput(pkg.targetAudience || '');
    setOutcomesInput((pkg.outcomes || []).join('\n'));
    setIsModalOpen(true);
  };

  const handleDeleteSelfStudy = (pkg: SelfStudyPackage) => {
    openConfirmModal({
      title: `Xóa khóa học "${pkg.shortName}"`,
      message: `Bạn có chắc muốn xóa khóa học này cùng toàn bộ ${pkg.stages.length} chặng và dữ liệu cục bộ của khóa?`,
      confirmLabel: 'Xác nhận xóa khóa học',
      onConfirm: () => {
        const ok = deleteSelfStudyPackage(pkg.id);
        if (ok) {
          showToast('Đã xóa khóa học', `Đã xóa "${pkg.shortName}" khỏi danh sách cục bộ.`, 'info');
        }
      },
    });
  };

  const handleSaveClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!classNameInput.trim()) {
      showToast('Thiếu thông tin', 'Vui lòng nhập tên lớp học hoặc khóa học!', 'warning');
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
        linkedCourseIds: [],
        includeCourseAccess: false,
        formatLabel: formatLabelInput.trim() || undefined,
        scheduleLabel: scheduleLabelInput.trim() || undefined,
        targetAudience: classTargetAudienceInput.trim() || undefined,
      });
    } else if (editingSelfStudy) {
      const parsedOutcomes = outcomesInput
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);
      updateSelfStudyPackage(editingSelfStudy.id, {
        name: classNameInput.trim(),
        shortName: classNameInput.trim(),
        levelLabel: levelLabelInput.trim(),
        codePrefix: codePrefixInput.trim(),
        description: descriptionInput.trim() || undefined,
        targetAudience: targetAudienceInput.trim(),
        outcomes: parsedOutcomes,
        recommendedClassId: '',
        requirePayment: requirePaymentInput,
        tuitionFee: requirePaymentInput ? tuitionFeeInput.trim() : '',
      });
      showToast('Đã cập nhật khóa học', `Đã lưu thông tin "${classNameInput.trim()}".`, 'success');
    } else if (createKind === 'self_study') {
      const parsedOutcomes = outcomesInput
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);
      const created = createSelfStudyPackage(
        classNameInput.trim(),
        levelLabelInput,
        codePrefixInput,
        descriptionInput.trim() || undefined,
        requirePaymentInput ? tuitionFeeInput.trim() || undefined : undefined,
        requirePaymentInput,
        {
          targetAudience: targetAudienceInput.trim() || undefined,
          outcomes: parsedOutcomes.length > 0 ? parsedOutcomes : undefined,
        }
      );
      showToast(
        'Đã tạo khóa học mới (cục bộ)',
        `Đã khởi tạo "${created.name}" (mã ${created.joinCode}). Lưu cục bộ trên máy này.`,
        'success'
      );
      setIsModalOpen(false);
      onOpenSelfStudyPackage?.(created.id);
      return;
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
            linkedCourseIds: [],
            includeCourseAccess: false,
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

  const selfStudyRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return selfStudyPackages
      .filter((pkg) => {
        if (!q) return true;
        return (
          pkg.name.toLowerCase().includes(q) ||
          pkg.shortName.toLowerCase().includes(q) ||
          pkg.codePrefix.toLowerCase().includes(q) ||
          pkg.joinCode.toLowerCase().includes(q)
        );
      })
      .map((pkg) => {
        const pendingTransfers = pkg.pendingTransfers.length;
        const unansweredQuestions = pkg.questions.filter((qu) => qu.status === 'pending').length;
        const missingZalo = pkg.learners.filter((l) => !l.parentZalo.trim()).length;
        const pendingPause = pkg.pauseRequests.filter((r) => r.status === 'pending').length;

        const alerts: string[] = [];
        if (pendingTransfers > 0) alerts.push(`${pendingTransfers} chờ xác nhận CK`);
        if (unansweredQuestions > 0) alerts.push(`${unansweredQuestions} câu hỏi`);
        if (missingZalo > 0) alerts.push(`${missingZalo} thiếu Zalo`);
        if (pendingPause > 0) alerts.push(`${pendingPause} xin bảo lưu`);

        return {
          pkg,
          studentCount: pkg.learners.length,
          hasAlert: alerts.length > 0,
          alerts,
        };
      });
  }, [selfStudyPackages, searchTerm]);

  const totalRegular = classes.length;
  const totalSelfStudy = selfStudyPackages.length;
  const totalAll = totalRegular + totalSelfStudy;

  const showRegular = filterTab === 'all' || filterTab === 'regular';
  const showSelfStudy = filterTab === 'all' || filterTab === 'self_study';

  return (
    <div
      className="banner-editorial-page w-full text-[#18181B] animate-in fade-in duration-150 space-y-6"
      style={{ fontFamily: "'Be Vietnam Pro', sans-serif" }}
    >
      {/* Header */}
      <div className="flex flex-wrap justify-between items-end gap-4">
        <div>
          <h1 className="text-[32px] font-bold text-[#18181B] tracking-tight leading-tight">
            Lớp học &amp; Khóa học
          </h1>
          <p className="text-[14.5px] text-[#52525B] mt-1.5 max-w-[620px]">
            Mỗi lớp học hoặc khóa học là một không gian riêng với học sinh, lộ trình và bảng điểm.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setIsPaymentModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-[8px] border border-[#D4D4D8] bg-[#FFFFFF] hover:border-[#18181B] text-[#18181B] text-[14px] font-semibold transition-colors cursor-pointer"
            title="Cấu hình ảnh mã QR và số tài khoản dùng chung cho mọi khóa học"
          >
            <QrCode className="w-4 h-4 text-[#D32F2F]" />
            <span>{paymentConfig.qrImageUrl ? 'Ảnh STK (Đã gắn)' : 'Cài đặt ảnh STK'}</span>
          </button>
          <button
            type="button"
            onClick={() => handleOpenCreateModal('regular')}
            className="px-4 py-2.5 rounded-[8px] border-[1.5px] border-[#18181B] text-[#18181B] hover:bg-[#F4F4F5] text-[14.5px] font-semibold transition-colors cursor-pointer"
          >
            + Tạo lớp gia sư
          </button>
          <button
            type="button"
            onClick={() => handleOpenCreateModal('self_study')}
            className="px-5 py-2.5 rounded-[8px] bg-[#D32F2F] hover:bg-[#B71C1C] text-white text-[14.5px] font-semibold transition-colors cursor-pointer"
          >
            + Tạo khóa học
          </button>
        </div>
      </div>

      {/* Tabs gạch chân + Ô tìm kiếm trực tiếp trên nền giấy #FFFFFF */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#D4D4D8]">
        <div className="flex flex-wrap items-center gap-6">
          {(
            [
              { id: 'all', label: `Tất cả (${totalAll})` },
              { id: 'regular', label: `Lớp gia sư (${totalRegular})` },
              { id: 'self_study', label: `Khóa học (${totalSelfStudy})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterTab(tab.id)}
              className={`py-2.5 text-[15px] whitespace-nowrap border-b-2 -mb-[1px] transition-colors cursor-pointer ${filterTab === tab.id
                ? 'border-[#D32F2F] text-[#18181B] font-semibold'
                : 'border-transparent text-[#52525B] hover:text-[#18181B] font-medium'
                }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="pb-2 w-full sm:w-[280px]">
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Tìm theo tên lớp, khóa học hoặc mã tham gia"
            className="w-full px-3.5 py-2 rounded-[8px] border border-[#D4D4D8] bg-[#FFFFFF] text-[14px] text-[#18181B] placeholder-[#71717A] focus:outline-none focus:border-[#18181B]"
          />
        </div>
      </div>

      {/* Bảng phẳng dưới đường kẻ đen 2px */}
      <div className="overflow-x-auto">
        <div className="min-w-[820px]">
          <div className="border-t-2 border-[#18181B] py-3 grid grid-cols-[1.6fr_150px_110px_80px_1.3fr_190px] gap-4 items-center text-[13px] text-[#52525B]">
            <span>Lớp / Khóa học</span>
            <span>Mã tham gia</span>
            <span>Loại hình</span>
            <span>Sĩ số</span>
            <span>Cần xử lý</span>
            <span />
          </div>

          <div className="border-b border-[#D4D4D8] divide-y divide-[#D4D4D8]">
            {/* Khóa học */}
            {showSelfStudy &&
              selfStudyRows.map(({ pkg, studentCount, alerts }) => {
                const hasStk = pkg.requirePayment !== false;
                return (
                  <div
                    key={pkg.id}
                    className="fj-row-hover py-4 grid grid-cols-[1.6fr_150px_110px_80px_1.3fr_190px] gap-4 items-center text-[14px]"
                  >
                    <div className="min-w-0">
                      <span className="font-bold text-[#18181B] text-[15px] block truncate">
                        {pkg.shortName}
                      </span>
                      <div className="text-[12.5px] text-[#52525B] flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                        <span className="inline-block px-1.5 py-0.5 rounded bg-[#FEF2F2] text-[#D32F2F] text-[11px] font-bold">
                          {pkg.levelLabel}
                        </span>
                        <span>·</span>
                        <span className={hasStk ? 'text-[#B35F00] font-semibold' : 'text-[#1B8A4B] font-semibold'}>
                          {hasStk ? (pkg.tuitionFee ? `Có STK · ${pkg.tuitionFee}` : 'Có STK') : 'Miễn phí'}
                        </span>
                        <span>·</span>
                        <button
                          type="button"
                          onClick={() => {
                            updateSelfStudyPackage(pkg.id, { requirePayment: !hasStk });
                            showToast(
                              !hasStk ? 'Đã gắn ảnh STK' : 'Đã bỏ ảnh STK (Miễn phí)',
                              !hasStk
                                ? `Khóa "${pkg.shortName}" sẽ hiện ảnh STK khi học sinh đăng ký.`
                                : `Khóa "${pkg.shortName}" đã chuyển sang Miễn phí (không hiện ảnh STK).`,
                              'info'
                            );
                          }}
                          className="text-[12px] text-[#52525B] hover:text-[#D32F2F] underline underline-offset-2 cursor-pointer"
                        >
                          {hasStk ? 'Bỏ STK' : 'Gắn STK'}
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-[14px] text-[#18181B]">
                        {pkg.joinCode}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => handleCopyJoinCode(pkg.joinCode, e)}
                        className="text-[12.5px] text-[#52525B] hover:text-[#18181B] underline underline-offset-2 cursor-pointer"
                      >
                        Sao chép
                      </button>
                    </div>

                    <div className="text-[13.5px] font-semibold text-[#D32F2F]">Khóa học</div>

                    <div className="font-mono text-[#18181B]">{studentCount}</div>

                    <div className="text-[13px]">
                      {alerts.length > 0 ? (
                        <span className="text-[#D32F2F] font-medium">{alerts.join(' · ')}</span>
                      ) : (
                        <span className="text-[#52525B]">Ổn định</span>
                      )}
                    </div>

                    <div className="text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleOpenEditSelfStudyModal(pkg)}
                        className="text-[13.5px] text-[#52525B] hover:text-[#18181B] cursor-pointer"
                      >
                        Sửa
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteSelfStudy(pkg)}
                        title={`Xóa khóa học ${pkg.shortName}`}
                        className="text-[13.5px] text-[#52525B] hover:text-[#D32F2F] cursor-pointer ml-3"
                      >
                        Xóa
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenSelfStudyPackage?.(pkg.id)}
                        className="text-[14px] font-semibold text-[#D32F2F] hover:underline cursor-pointer ml-4"
                      >
                        Quản lý →
                      </button>
                    </div>
                  </div>
                );
              })}

            {/* Lớp gia sư */}
            {showRegular &&
              regularRows.map(({ cls, studentCount, needsAttention, alerts }) => {
                const payCfg = classPaymentSettings[cls.id];
                const hasStk = Boolean(payCfg?.requirePayment);
                const academicProfile = classAcademicProfiles[cls.id];
                const tutorMeta = [academicProfile?.formatLabel, academicProfile?.scheduleLabel]
                  .filter(Boolean)
                  .join(' · ');
                return (
                  <div
                    key={cls.id}
                    className="fj-row-hover py-4 grid grid-cols-[1.6fr_150px_110px_80px_1.3fr_190px] gap-4 items-center text-[14px]"
                  >
                    <div className="min-w-0">
                      <span className="font-bold text-[#18181B] text-[15px] block truncate">
                        {cls.className}
                      </span>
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

                    <div className="text-[13.5px] text-[#52525B] font-medium">Lớp gia sư</div>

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
                      <button
                        type="button"
                        onClick={() => handleDeleteClass(cls)}
                        className="text-[13.5px] text-[#52525B] hover:text-[#D32F2F] cursor-pointer ml-3"
                      >
                        Xóa
                      </button>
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

            {(!showRegular || regularRows.length === 0) &&
              (!showSelfStudy || selfStudyRows.length === 0) && (
                <div className="py-12 text-center text-[14px] text-[#52525B]">
                  Không tìm thấy lớp học hay khóa học nào khớp bộ lọc.
                </div>
              )}
          </div>
        </div>
      </div>

      <p className="text-[12.5px] text-[#52525B] m-0">
        Dữ liệu Khóa học đang lưu cục bộ trên trình duyệt này (xem trước localhost), không ghi vào Supabase thật.
      </p>

      {/* Modal Tạo / Sửa lớp học hoặc Khóa học */}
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
                {editingClass
                  ? 'Chỉnh sửa lớp gia sư'
                  : editingSelfStudy
                    ? 'Chỉnh sửa khóa học'
                    : createKind === 'self_study'
                      ? 'Tạo khóa học mới'
                      : 'Tạo lớp gia sư mới'}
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
              {!editingClass && !editingSelfStudy && (
                <div>
                  <label className="block text-[13.5px] font-semibold text-[#18181B] mb-2">
                    Loại hình
                  </label>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setCreateKind('regular');
                        setRequirePaymentInput(false);
                      }}
                      className={`px-3 py-2.5 rounded-[8px] border text-[14px] font-semibold cursor-pointer transition-colors ${createKind === 'regular'
                        ? 'banner-pill-active bg-[#18181B] text-[#FFFFFF] border-[#18181B]'
                        : 'bg-[#FFFFFF] text-[#18181B] border-[#D4D4D8]'
                        }`}
                    >
                      Lớp gia sư
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCreateKind('self_study');
                        setRequirePaymentInput(true);
                      }}
                      className={`px-3 py-2.5 rounded-[8px] border text-[14px] font-semibold cursor-pointer transition-colors ${createKind === 'self_study'
                        ? 'banner-pill-active bg-[#18181B] text-[#FFFFFF] border-[#18181B]'
                        : 'bg-[#FFFFFF] text-[#18181B] border-[#D4D4D8]'
                        }`}
                    >
                      Khóa học
                    </button>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-[13.5px] font-semibold text-[#18181B] mb-1.5">
                  {createKind === 'self_study' ? 'Tên khóa học *' : 'Tên lớp học *'}
                </label>
                <input
                  type="text"
                  value={classNameInput}
                  onChange={(e) => setClassNameInput(e.target.value)}
                  placeholder={
                    createKind === 'self_study'
                      ? 'Ví dụ: C++ Mức 2 · Cấu trúc dữ liệu & Thuật toán'
                      : 'Ví dụ: CPP05 - Luyện thi Chuyên Tin'
                  }
                  className="w-full px-3.5 py-2.5 bg-[#FFFFFF] border border-[#D4D4D8] rounded-lg text-sm text-[#18181B] focus:outline-none focus:border-[#18181B]"
                  required
                  autoFocus
                />
              </div>

              {createKind === 'self_study' && !editingClass && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-[13.5px] font-semibold text-[#18181B] mb-1.5">
                      Bậc học
                    </label>
                    <div className="grid grid-cols-3 gap-2 mb-2">
                      {COURSE_LEVEL_PRESETS.map((tier) => (
                        <button
                          key={tier}
                          type="button"
                          onClick={() => setLevelLabelInput(tier)}
                          className={`px-2.5 py-2 rounded-[7px] border text-[13px] font-semibold transition-colors cursor-pointer ${
                            levelLabelInput.trim().toLowerCase() === tier.toLowerCase()
                              ? 'bg-[#18181B] text-[#FFFFFF] border-[#18181B]'
                              : 'bg-[#FFFFFF] text-[#18181B] border-[#D4D4D8] hover:border-[#18181B]'
                          }`}
                        >
                          {tier}
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <input
                        type="text"
                        value={levelLabelInput}
                        onChange={(e) => setLevelLabelInput(e.target.value)}
                        placeholder="VD: Nền tảng / Cơ bản / Nâng cao"
                        className="w-full px-3 py-2 bg-[#FFFFFF] border border-[#D4D4D8] rounded-lg text-sm"
                      />
                      <input
                        type="text"
                        value={codePrefixInput}
                        onChange={(e) => setCodePrefixInput(e.target.value.toUpperCase())}
                        placeholder="Tiền tố mã (VD: CB)"
                        aria-label="Tiền tố mã"
                        className="w-full px-3 py-2 bg-[#FFFFFF] border border-[#D4D4D8] rounded-lg text-sm font-mono"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Bật / Tắt gắn ảnh STK thu phí (dùng chung cho cả Lớp học lẫn Khóa học) */}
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
                  placeholder={
                    createKind === 'self_study'
                      ? 'Tóm tắt mục tiêu và đối tượng phù hợp với khóa học...'
                      : 'Mô tả nội dung hoặc yêu cầu lớp gia sư...'
                  }
                  className="w-full p-3 bg-[#FFFFFF] border border-[#D4D4D8] rounded-lg text-sm text-[#18181B] focus:outline-none focus:border-[#18181B] resize-none"
                />
              </div>

              {/* Thông tin riêng cho Lớp gia sư (độc lập với Khóa học) */}
              {(createKind === 'regular' || Boolean(editingClass)) && !editingSelfStudy && (
                <div className="p-3.5 rounded-[8px] bg-[#FAFAFA] border border-[#D4D4D8] space-y-3">
                  <div className="text-[13.5px] font-bold text-[#18181B]">
                    Thông tin Lớp gia sư{' '}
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
              )}

              {/* Phần tùy chọn Học thuật & Marketing cho Khóa học (độc lập với Lớp gia sư) */}
              {(createKind === 'self_study' || Boolean(editingSelfStudy)) && !editingClass && (
                <div className="p-3.5 rounded-[8px] bg-[#FAFAFA] border border-[#D4D4D8] space-y-3">
                  <div className="text-[13.5px] font-bold text-[#18181B]">
                    Thông tin học thuật &amp; Marketing{' '}
                    <span className="font-normal text-[#52525B]">(tùy chọn)</span>
                  </div>

                  <div>
                    <label className="block text-[12px] font-semibold text-[#52525B] mb-1">
                      Đối tượng phù hợp
                    </label>
                    <input
                      type="text"
                      value={targetAudienceInput}
                      onChange={(e) => setTargetAudienceInput(e.target.value)}
                      placeholder="VD: Học sinh lớp 8–10 mục tiêu HSG Tin học & Chuyên Tin"
                      className="w-full px-3 py-1.5 bg-[#FFFFFF] border border-[#D4D4D8] rounded-lg text-[13px] text-[#18181B]"
                    />
                  </div>

                  <div>
                    <label className="block text-[12px] font-semibold text-[#52525B] mb-1">
                      Chuẩn đầu ra (mỗi dòng 1 ý)
                    </label>
                    <textarea
                      rows={3}
                      value={outcomesInput}
                      onChange={(e) => setOutcomesInput(e.target.value)}
                      placeholder={'Mỗi dòng 1 chuẩn đầu ra rõ ràng...\nVD: Thành thạo tìm kiếm nhị phân và hai con trỏ'}
                      className="w-full p-2.5 bg-[#FFFFFF] border border-[#D4D4D8] rounded-lg text-[13px] text-[#18181B] resize-none"
                    />
                  </div>
                </div>
              )}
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
                  {editingClass || editingSelfStudy
                    ? 'Lưu thay đổi'
                    : createKind === 'self_study'
                      ? 'Tạo khóa học'
                      : 'Tạo lớp ngay'}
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
