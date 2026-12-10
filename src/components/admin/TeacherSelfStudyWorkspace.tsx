import React, { useState, useMemo } from 'react';
import { useJudge } from '../../context/JudgeContext';
import { useUnifiedFeatures } from '../../context/UnifiedFeatureContext';
import type { LearnerWeekStatus, SelfStudyLearner, SelfStudyPackage } from '../../types/unified';
import {
  HintEditorDrawer,
  TeacherSelfStudyContentTab,
  TeacherSelfStudyQuestionsTab,
} from './TeacherSelfStudyContentTabs';
import { PaymentConfigModal } from './PaymentConfigModal';
import {
  ArrowLeft,
  Copy,
  X,
  Lock,
  Unlock,
  Trash2,
  QrCode,
  FileText,
} from 'lucide-react';

export type TeacherSelfStudyTab = 'learners' | 'content' | 'questions' | 'reports';

interface TeacherSelfStudyWorkspaceProps {
  packageId: string;
  onBackToClasses: () => void;
  onBreadcrumbChange?: (parts: string[]) => void;
  onOpenSubmissions?: () => void;
  onPreviewAsStudent?: () => void;
}

function buildZaloWeeklyReport(pkg: SelfStudyPackage, learner: SelfStudyLearner): string {
  const stageObj = pkg.stages.find((s) => s.index === learner.currentStage);
  const stageLabel = stageObj ? stageObj.shortTitle : `Chặng ${learner.currentStage}`;
  const remarkMap: Record<LearnerWeekStatus, string> = {
    steady: 'Em học đều.',
    slow: 'Em học hơi chậm, gia đình nhắc em làm thêm 1 buổi cuối tuần.',
    stuck: `Em đang kẹt bài (${learner.stuckNote || 'chưa AC'}), thầy đã hướng dẫn gợi ý.`,
    risk: 'Em ít vào học tuần này, gia đình nhắc em quay lại lộ trình nhé.',
  };
  return [
    `Báo cáo tuần ${pkg.reportWeekNumber} – ${learner.fullName}`,
    `Chặng: ${stageLabel}`,
    `Bài AC: ${learner.acThisStage}/${learner.totalThisStage} (tuần trước ${learner.prevWeekAc}/${learner.prevWeekTotal})`,
    `Buổi đã làm: ${learner.sessionsThisWeek}/3`,
    `Đang kẹt: ${learner.stuckNote || 'không'}`,
    `Nhận xét: ${remarkMap[learner.weekStatus]}`,
  ].join('\n');
}

function renderWeekStatusPill(status: LearnerWeekStatus) {
  if (status === 'steady') return <span className="fj-pill fj-pill-green">Học đều</span>;
  if (status === 'stuck') return <span className="fj-pill fj-pill-amber">Kẹt bài</span>;
  if (status === 'slow') return <span className="fj-pill fj-pill-amber">Hơi chậm</span>;
  return <span className="fj-pill fj-pill-red">Nguy cơ bỏ</span>;
}

export const TeacherSelfStudyWorkspace: React.FC<TeacherSelfStudyWorkspaceProps> = ({
  packageId,
  onBackToClasses,
  onBreadcrumbChange,
  onOpenSubmissions,
}) => {
  const { showToast, openConfirmModal } = useJudge();
  const {
    selfStudyPackages,
    paymentConfig,
    updateSelfStudyPackage,
    confirmPendingTransfer,
    rejectPendingTransfer,
    updateLearnerZalo,
    updateLearnerNote,
    toggleLearnerLocked,
    removeLearnerFromPackage,
    markLearnerReportSent,
    resolvePauseRequest,
  } = useUnifiedFeatures();

  const pkg = selfStudyPackages.find((p) => p.id === packageId) || selfStudyPackages[0] || null;

  const [activeTab, setActiveTab] = useState<TeacherSelfStudyTab>('learners');
  const [learnerSearch, setLearnerSearch] = useState('');
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);

  // Modal chỉnh nhanh Thông tin & Đề cương Marketing
  const COURSE_LEVEL_PRESETS = ['Nền tảng', 'Cơ bản', 'Nâng cao'] as const;
  const [isMarketingModalOpen, setIsMarketingModalOpen] = useState(false);
  const [mkLevelLabel, setMkLevelLabel] = useState('');
  const [mkDescription, setMkDescription] = useState('');
  const [mkTargetAudience, setMkTargetAudience] = useState('');
  const [mkOutcomes, setMkOutcomes] = useState('');
  const [mkTutorSupport, setMkTutorSupport] = useState('');

  const handleOpenMarketingModal = () => {
    if (!pkg) return;
    setMkLevelLabel(pkg.levelLabel || 'Nền tảng');
    setMkDescription(pkg.description || '');
    setMkTargetAudience(pkg.targetAudience || '');
    setMkOutcomes((pkg.outcomes || []).join('\n'));
    setMkTutorSupport(pkg.tutorSupportLabel || '');
    setIsMarketingModalOpen(true);
  };

  const handleSaveMarketingModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pkg) return;
    const parsedOutcomes = mkOutcomes
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    updateSelfStudyPackage(pkg.id, {
      levelLabel: mkLevelLabel.trim() || pkg.levelLabel,
      description: mkDescription,
      targetAudience: mkTargetAudience,
      outcomes: parsedOutcomes,
      tutorSupportLabel: mkTutorSupport,
      recommendedClassId: '',
    });
    setIsMarketingModalOpen(false);
    showToast(
      'Đã lưu thông tin & Đề cương Marketing',
      `Nội dung giới thiệu khóa "${pkg.shortName}" đã được cập nhật.`,
      'success'
    );
  };

  // Slide-over Drawer 1: Hồ sơ học viên & Zalo
  const [drawerLearnerId, setDrawerLearnerId] = useState<string | null>(null);
  const [editingZaloInline, setEditingZaloInline] = useState(false);
  const [zaloDraft, setZaloDraft] = useState('');

  // Slide-over Drawer 2: Sửa gợi ý 3 bậc của bài
  const [hintDrawerCode, setHintDrawerCode] = useState<string | null>(null);

  const [selectedReportLearnerId, setSelectedReportLearnerId] = useState<string>(
    () => pkg?.learners[0]?.id || ''
  );
  const [contentSubCrumb, setContentSubCrumb] = useState<string | null>(null);

  const learners = pkg?.learners ?? [];
  const questions = pkg?.questions ?? [];
  const pauseRequests = pkg?.pauseRequests ?? [];
  const pendingTransfers = pkg?.pendingTransfers ?? [];

  const drawerLearner = drawerLearnerId
    ? learners.find((l) => l.id === drawerLearnerId) || null
    : null;

  const selectedReportLearner =
    learners.find((l) => l.id === selectedReportLearnerId) || learners[0] || null;

  React.useEffect(() => {
    if (!onBreadcrumbChange || !pkg) return;
    const tabLabels: Record<TeacherSelfStudyTab, string> = {
      learners: 'Học viên & Zalo',
      content: 'Nội dung & Lịch mở',
      questions: 'Hộp câu hỏi',
      reports: 'Báo cáo tuần',
    };
    const parts = ['Lớp học & Khóa học', pkg.shortName, tabLabels[activeTab]];
    if (activeTab === 'content' && contentSubCrumb) {
      parts.push(contentSubCrumb);
    }
    onBreadcrumbChange(parts);
  }, [activeTab, contentSubCrumb, pkg]);

  const unansweredCount = useMemo(
    () => questions.filter((q) => q.status === 'pending').length,
    [questions]
  );
  const pendingPauses = useMemo(
    () => pauseRequests.filter((r) => r.status === 'pending'),
    [pauseRequests]
  );
  const pendingPauseCount = pendingPauses.length;
  const totalLearnerRequests = pendingTransfers.length + pendingPauseCount;
  const missingZaloLearners = useMemo(
    () => learners.filter((l) => !l.parentZalo.trim()),
    [learners]
  );

  const filteredLearners = useMemo(() => {
    const q = learnerSearch.trim().toLowerCase();
    if (!q) return learners;
    return learners.filter(
      (l) =>
        l.fullName.toLowerCase().includes(q) ||
        l.parentZalo.toLowerCase().includes(q)
    );
  }, [learners, learnerSearch]);

  const reportStats = useMemo(() => {
    return {
      steady: learners.filter((l) => l.weekStatus === 'steady').length,
      slow: learners.filter((l) => l.weekStatus === 'slow').length,
      stuck: learners.filter((l) => l.weekStatus === 'stuck').length,
      risk: learners.filter((l) => l.weekStatus === 'risk').length,
    };
  }, [learners]);

  if (!pkg) {
    return (
      <div
        className="banner-editorial-page w-full text-[#18181B] space-y-5"
        style={{ fontFamily: "'Be Vietnam Pro', sans-serif" }}
      >
        <button
          type="button"
          onClick={onBackToClasses}
          className="inline-flex items-center gap-1.5 text-[14px] text-[#52525B] hover:text-[#D32F2F] underline underline-offset-[3px] cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Quay lại Lớp học &amp; Khóa học</span>
        </button>
        <div className="border-t-2 border-t-[#18181B] border-b border-b-[#D4D4D8] py-10 text-center text-[15px] text-[#52525B]">
          Khóa học này không còn tồn tại hoặc đã bị xóa.
        </div>
      </div>
    );
  }

  const openLearnerDrawer = (learner: SelfStudyLearner, focusZaloEdit = false) => {
    setDrawerLearnerId(learner.id);
    setZaloDraft(learner.parentZalo || '');
    setEditingZaloInline(focusZaloEdit);
  };

  const handleCopyAllReportsWithPhone = () => {
    const withPhone = pkg.learners.filter((l) => l.parentZalo.trim());
    const combined = withPhone
      .map((l) => `--- Zalo: ${l.parentZalo} ---\n${buildZaloWeeklyReport(pkg, l)}`)
      .join('\n\n');
    navigator.clipboard.writeText(combined);
    showToast(
      `Đã sao chép ${withPhone.length} báo cáo tuần`,
      'Toàn bộ tin nhắn của các em đã có số Zalo đã lưu vào bộ nhớ tạm.',
      'success'
    );
  };

  const tabs: Array<{ id: TeacherSelfStudyTab; label: string; badge?: number }> = [
    {
      id: 'learners',
      label: 'Học viên & Zalo',
      badge: totalLearnerRequests > 0 ? totalLearnerRequests : undefined,
    },
    {
      id: 'content',
      label: 'Nội dung & Lịch mở',
    },
    {
      id: 'questions',
      label: 'Hộp câu hỏi',
      badge: unansweredCount > 0 ? unansweredCount : undefined,
    },
    {
      id: 'reports',
      label: 'Báo cáo tuần',
    },
  ];

  return (
    <div
      className="banner-editorial-page w-full text-[#18181B] space-y-8"
      style={{ fontFamily: "'Be Vietnam Pro', sans-serif" }}
    >
      {/* Header phẳng trực tiếp trên nền giấy #FFFFFF */}
      <div className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <button
              type="button"
              onClick={onBackToClasses}
              className="inline-flex items-center gap-1.5 text-[13.5px] text-[#52525B] hover:text-[#D32F2F] underline underline-offset-[3px] mb-2 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Lớp học &amp; Khóa học</span>
            </button>
            <div className="flex flex-wrap items-baseline gap-3">
              <h1 className="text-[32px] font-bold text-[#18181B] tracking-tight leading-tight">
                {pkg.shortName}
              </h1>
              <span className="text-[13.5px] font-semibold text-[#D32F2F]">Khóa học</span>
              <span className="inline-block px-2 py-0.5 rounded bg-[#FEF2F2] text-[#D32F2F] text-[12px] font-bold">
                {pkg.levelLabel}
              </span>
              <span className="text-[13.5px] text-[#52525B]">·</span>
              <span className="font-mono text-[14px] font-bold text-[#18181B]">
                Mã {pkg.joinCode}
              </span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(pkg.joinCode);
                  showToast('Đã sao chép mã khóa học', `Mã "${pkg.joinCode}" đã lưu vào bộ nhớ tạm.`, 'success');
                }}
                className="text-[13px] text-[#52525B] hover:text-[#18181B] underline underline-offset-2 cursor-pointer"
              >
                Sao chép
              </button>
              <span className="text-[13px] text-[#52525B]">·</span>
              <button
                type="button"
                onClick={() => setIsPaymentModalOpen(true)}
                className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#18181B] hover:text-[#D32F2F] underline underline-offset-2 cursor-pointer"
              >
                <QrCode className="w-3.5 h-3.5 text-[#D32F2F]" />
                <span>{paymentConfig.qrImageUrl ? 'Ảnh STK' : 'Thêm ảnh STK'}</span>
              </button>
              <span className="text-[13px] text-[#52525B]">·</span>
              <button
                type="button"
                onClick={handleOpenMarketingModal}
                className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#18181B] hover:text-[#D32F2F] underline underline-offset-2 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5 text-[#D32F2F]" />
                <span>Thông tin &amp; Đề cương Marketing</span>
              </button>
              <span className="text-[13px] text-[#52525B]">·</span>
              <button
                type="button"
                onClick={() => {
                  const nextPaid = pkg.requirePayment === false;
                  updateSelfStudyPackage(pkg.id, { requirePayment: nextPaid });
                  showToast(
                    nextPaid ? 'Đã gắn ảnh STK cho khóa học' : 'Đã bỏ ảnh STK (Miễn phí)',
                    nextPaid
                      ? 'Học sinh chưa vào khóa sẽ thấy ảnh STK chuyển khoản.'
                      : 'Khóa học chuyển sang Miễn phí — không hiện ảnh STK khi đăng ký.',
                    'info'
                  );
                }}
                className={`text-[13px] font-semibold underline underline-offset-2 cursor-pointer ${
                  pkg.requirePayment !== false
                    ? 'text-[#B35F00] hover:text-[#D32F2F]'
                    : 'text-[#1B8A4B] hover:text-[#18181B]'
                }`}
              >
                {pkg.requirePayment !== false ? 'Đang gắn STK (Bỏ STK)' : 'Miễn phí (Gắn STK)'}
              </button>
            </div>
          </div>

          {/* 3 chỉ số phẳng bên phải header */}
          <div className="flex items-center gap-7 shrink-0 text-[13px]">
            <div>
              <div className="font-mono text-[24px] font-bold leading-none text-[#18181B] tabular-nums">
                {pkg.learners.length}
              </div>
              <div className="text-[#52525B] mt-1">học viên</div>
            </div>
            <div>
              <div
                className={`font-mono text-[24px] font-bold leading-none tabular-nums ${totalLearnerRequests > 0 ? 'text-[#D32F2F]' : 'text-[#18181B]'
                  }`}
              >
                {totalLearnerRequests}
              </div>
              <div className="text-[#52525B] mt-1">chờ duyệt</div>
            </div>
            <div>
              <div
                className={`font-mono text-[24px] font-bold leading-none tabular-nums ${unansweredCount > 0 ? 'text-[#D32F2F]' : 'text-[#1B8A4B]'
                  }`}
              >
                {unansweredCount}
              </div>
              <div className="text-[#52525B] mt-1">câu hỏi</div>
            </div>
          </div>
        </div>

        {/* 4 Tab gạch chân chuẩn GV v2 */}
        <div className="border-b border-[#D4D4D8] flex flex-wrap items-center gap-x-7 gap-y-1">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setActiveTab(t.id);
                setContentSubCrumb(null);
              }}
              className={`py-2.5 text-[15px] whitespace-nowrap border-b-2 -mb-[1px] inline-flex items-center gap-1.5 transition-colors cursor-pointer ${activeTab === t.id
                ? 'border-[#D32F2F] text-[#18181B] font-semibold'
                : 'border-transparent text-[#52525B] hover:text-[#18181B] font-medium'
                }`}
            >
              <span>{t.label}</span>
              {t.badge !== undefined && (
                <span className="font-mono text-[12.5px] font-bold text-[#D32F2F]">
                  ({t.badge})
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* ================================================================
          TAB 1: HỌC VIÊN & ZALO (Chờ CK + Bảo lưu + Học viên đang học — phẳng trên giấy)
          ================================================================ */}
      {activeTab === 'learners' && (
        <div className="space-y-9">
          {/* Chờ duyệt / xác nhận chuyển khoản */}
          {pkg.pendingTransfers.length > 0 && (
            <section>
              <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
                <h2 className="text-[19px] font-bold text-[#D32F2F]">
                  {pkg.requirePayment !== false
                    ? `Chờ xác nhận chuyển khoản (${pkg.pendingTransfers.length})`
                    : `Chờ duyệt vào khóa học (${pkg.pendingTransfers.length})`}
                </h2>
                <span className="text-[13px] text-[#52525B]">
                  {pkg.requirePayment !== false
                    ? 'Đối chiếu sao kê rồi bấm duyệt để mở quyền học ngay'
                    : 'Bấm duyệt để mở khóa học cho học sinh'}
                </span>
              </div>

              <div className="overflow-x-auto">
                <div className="min-w-[680px]">
                  <div className="border-t-2 border-[#D32F2F] py-2.5 grid grid-cols-[1.1fr_0.95fr_1.3fr_105px_210px] gap-4 text-[13px] text-[#52525B]">
                    <span>Học viên</span>
                    <span>Zalo phụ huynh</span>
                    <span>Nội dung CK</span>
                    <span>Nhận lúc</span>
                    <span className="text-right">Thao tác</span>
                  </div>
                  <div className="border-b border-[#D4D4D8] divide-y divide-[#D4D4D8]">
                    {pkg.pendingTransfers.map((tr) => (
                      <div
                        key={tr.id}
                        className="py-3.5 grid grid-cols-[1.1fr_0.95fr_1.3fr_105px_210px] gap-4 items-center text-[14px]"
                      >
                        <b className="text-[#18181B]">{tr.studentName}</b>
                        <span className="font-mono text-[#18181B]">{tr.parentZalo}</span>
                        <span className="font-mono text-[13px] text-[#18181B]">
                          {tr.transferNote}
                        </span>
                        <span className="text-[#52525B] text-[13px]">{tr.receivedAtLabel}</span>
                        <div className="text-right flex items-center justify-end gap-3">
                          <button
                            type="button"
                            onClick={() => {
                              confirmPendingTransfer(pkg.id, tr.id);
                              showToast(
                                `Đã duyệt ${tr.studentName} vào khóa`,
                                `Học sinh đã được mở quyền học ngay trong "${pkg.shortName}".`,
                                'success'
                              );
                            }}
                            className="px-3.5 py-1.5 rounded-[7px] bg-[#1B8A4B] hover:bg-[#146B39] text-white text-[13px] font-semibold cursor-pointer"
                          >
                            Duyệt vào khóa
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              openConfirmModal({
                                title: `Từ chối yêu cầu của "${tr.studentName}"`,
                                message: `Gỡ yêu cầu chuyển khoản (${tr.transferNote}) khỏi danh sách chờ duyệt? Học sinh sẽ chưa vào được khóa và có thể gửi lại nếu cần.`,
                                confirmLabel: 'Xác nhận từ chối',
                                onConfirm: () => {
                                  rejectPendingTransfer(pkg.id, tr.id);
                                  showToast(
                                    `Đã từ chối ${tr.studentName}`,
                                    'Đã gỡ yêu cầu khỏi hàng chờ duyệt chuyển khoản.',
                                    'info'
                                  );
                                },
                              });
                            }}
                            className="text-[13px] font-medium text-[#52525B] hover:text-[#D32F2F] cursor-pointer"
                          >
                            Từ chối
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* Đơn xin bảo lưu chờ duyệt */}
          {pendingPauses.length > 0 && (
            <section>
              <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
                <h2 className="text-[19px] font-bold text-[#B35F00]">
                  Đơn xin bảo lưu chờ duyệt ({pendingPauses.length})
                </h2>
                <span className="text-[13px] text-[#52525B]">
                  Khi duyệt, báo cáo tuần sẽ ghi trạng thái bảo lưu thay vì nghỉ học
                </span>
              </div>

              <div className="border-t-2 border-t-[#E07B00] border-b border-b-[#D4D4D8] divide-y divide-[#D4D4D8]">
                {pendingPauses.map((req) => (
                  <div
                    key={req.id}
                    className="py-4 flex flex-wrap items-center justify-between gap-4"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-baseline gap-2.5">
                        <b className="text-[15px] text-[#18181B]">{req.studentName}</b>
                        <span className="font-mono text-[13px] text-[#B35F00] font-semibold">
                          {req.fromDate} – {req.toDate}
                        </span>
                        <span className="text-[12.5px] text-[#52525B]">
                          · Đã dùng {req.usedCount}/{req.maxCount} lần ở {pkg.levelLabel}
                        </span>
                      </div>
                      <p className="text-[13.5px] text-[#3F3F46] m-0">{req.reason}</p>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          resolvePauseRequest(pkg.id, req.id, 'approved');
                          showToast('Đã duyệt bảo lưu', `Đã duyệt bảo lưu cho ${req.studentName}.`, 'success');
                        }}
                        className="px-3.5 py-1.5 rounded-[7px] bg-[#1B8A4B] hover:bg-[#146B39] text-white text-[13px] font-semibold cursor-pointer"
                      >
                        Duyệt
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          resolvePauseRequest(pkg.id, req.id, 'rejected');
                          showToast('Đã từ chối bảo lưu', `Đã từ chối đơn của ${req.studentName}.`, 'info');
                        }}
                        className="text-[13.5px] text-[#52525B] hover:text-[#D32F2F] font-medium cursor-pointer"
                      >
                        Từ chối
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Học viên đang học */}
          <section>
            <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
              <div>
                <h2 className="text-[19px] font-bold text-[#18181B]">
                  Học viên đang học ({pkg.learners.length})
                </h2>
                {missingZaloLearners.length > 0 && (
                  <p className="text-[13px] text-[#B35F00] font-medium mt-0.5 mb-0">
                    {missingZaloLearners.length} học viên chưa có số Zalo phụ huynh
                  </p>
                )}
              </div>

              <input
                type="text"
                value={learnerSearch}
                onChange={(e) => setLearnerSearch(e.target.value)}
                placeholder="Tìm tên học viên hoặc số Zalo"
                className="w-full sm:w-[270px] px-3.5 py-2 rounded-[8px] border border-[#D4D4D8] bg-[#FFFFFF] text-[14px] focus:outline-none focus:border-[#18181B]"
              />
            </div>

            <div className="overflow-x-auto">
              <div className="min-w-[680px]">
                <div className="border-t-2 border-[#18181B] py-2.5 grid grid-cols-[1.3fr_1.1fr_80px_90px_130px_90px] gap-4 text-[13px] text-[#52525B]">
                  <span>Học viên</span>
                  <span>Zalo phụ huynh</span>
                  <span>Chặng</span>
                  <span>Bài AC</span>
                  <span>Tuần này</span>
                  <span />
                </div>

                <div className="border-b border-[#D4D4D8] divide-y divide-[#D4D4D8]">
                  {filteredLearners.length === 0 ? (
                    <div className="py-8 text-center text-[14px] text-[#52525B]">
                      {pkg.learners.length === 0
                        ? `Chưa có học viên nào trong khóa học này. Chia sẻ mã ${pkg.joinCode} để học sinh tham gia.`
                        : 'Không tìm thấy học viên nào khớp từ khóa.'}
                    </div>
                  ) : (
                    filteredLearners.map((ln) => (
                      <div
                        key={ln.id}
                        className="fj-row-hover py-3.5 grid grid-cols-[1.3fr_1.1fr_80px_90px_130px_90px] gap-4 items-center text-[14px]"
                      >
                        <div className="min-w-0">
                          <b className="text-[#18181B]">{ln.fullName}</b>
                          {ln.locked && (
                            <span className="ml-2 text-[12px] font-semibold text-[#D32F2F]">(Đã khóa)</span>
                          )}
                        </div>

                        <div>
                          {ln.parentZalo ? (
                            <span className="font-mono text-[13.5px] text-[#18181B]">
                              {ln.parentZalo}
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => openLearnerDrawer(ln, true)}
                              className="text-[#D32F2F] font-semibold text-[13.5px] hover:underline cursor-pointer"
                            >
                              Nhập số Zalo
                            </button>
                          )}
                        </div>

                        <span className="font-mono text-[#18181B]">Chặng {ln.currentStage}</span>

                        <span className="font-mono font-semibold text-[#18181B]">
                          {ln.acThisStage}/{ln.totalThisStage}
                        </span>

                        <div>{renderWeekStatusPill(ln.weekStatus)}</div>

                        <div className="text-right">
                          <button
                            type="button"
                            onClick={() => openLearnerDrawer(ln, false)}
                            className="text-[13.5px] font-semibold text-[#D32F2F] hover:underline cursor-pointer"
                          >
                            Hồ sơ →
                          </button>
                        </div>
                      </div>
                    )))}
                </div>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* ================================================================
          TAB 2: NỘI DUNG & LỊCH MỞ
          ================================================================ */}
      {activeTab === 'content' && (
        <TeacherSelfStudyContentTab
          pkg={pkg}
          onSubCrumbChange={setContentSubCrumb}
          onOpenHintDrawer={(code) => setHintDrawerCode(code)}
        />
      )}

      {/* ================================================================
          TAB 3: HỘP CÂU HỎI
          ================================================================ */}
      {activeTab === 'questions' && (
        <TeacherSelfStudyQuestionsTab
          pkg={pkg}
          onOpenProblemHint={(code) => setHintDrawerCode(code)}
        />
      )}

      {/* ================================================================
          TAB 4: BÁO CÁO TUẦN (ZALO) — PHẲNG TRÊN GIẤY
          ================================================================ */}
      {activeTab === 'reports' && (
        <div className="space-y-8">
          {/* Dải 4 chỉ số phẳng */}
          <div className="flex flex-wrap gap-10 sm:gap-14 py-4 border-t-2 border-t-[#18181B] border-b border-b-[#D4D4D8]">
            <div>
              <div className="font-mono text-[30px] font-bold text-[#1B8A4B] leading-none tabular-nums">
                {reportStats.steady}
              </div>
              <div className="text-[13.5px] text-[#52525B] mt-1">học đều</div>
            </div>
            <div>
              <div className="font-mono text-[30px] font-bold text-[#B35F00] leading-none tabular-nums">
                {reportStats.slow}
              </div>
              <div className="text-[13.5px] text-[#52525B] mt-1">hơi chậm</div>
            </div>
            <div>
              <div className="font-mono text-[30px] font-bold text-[#B35F00] leading-none tabular-nums">
                {reportStats.stuck}
              </div>
              <div className="text-[13.5px] text-[#52525B] mt-1">đang kẹt bài</div>
            </div>
            <div>
              <div className="font-mono text-[30px] font-bold text-[#D32F2F] leading-none tabular-nums">
                {reportStats.risk}
              </div>
              <div className="text-[13.5px] text-[#52525B] mt-1">nguy cơ bỏ học</div>
            </div>
          </div>

          {missingZaloLearners.length > 0 && (
            <div className="py-3 border-y border-[#D32F2F]/35 flex flex-wrap items-center justify-between gap-3 text-[14px]">
              <span>
                {missingZaloLearners.length === 1 ? (
                  <>
                    <b className="text-[#D32F2F]">{missingZaloLearners[0].fullName}</b> chưa có số Zalo phụ huynh nên chưa gửi được báo cáo tuần.
                  </>
                ) : (
                  <>
                    <b className="text-[#D32F2F]">{missingZaloLearners.length} học viên</b> chưa có số Zalo phụ huynh (
                    {missingZaloLearners.map((l) => l.fullName).join(', ')}).
                  </>
                )}
              </span>
              <button
                type="button"
                onClick={() => openLearnerDrawer(missingZaloLearners[0], true)}
                className="font-semibold text-[#D32F2F] hover:underline cursor-pointer"
              >
                Nhập số ngay →
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_380px] gap-10 items-start">
            {/* Bảng học viên */}
            <div>
              <div className="flex flex-wrap items-baseline justify-between gap-3 mb-3">
                <div>
                  <h2 className="text-[19px] font-bold text-[#18181B]">
                    Báo cáo tuần {pkg.reportWeekNumber} ({pkg.reportWeekRange})
                  </h2>
                  <p className="text-[13px] text-[#52525B] mt-0.5 mb-0">
                    Bấm chọn dòng để xem tin mẫu bên phải · Bấm tên để mở hồ sơ
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleCopyAllReportsWithPhone}
                  className="text-[13.5px] font-semibold text-[#D32F2F] hover:underline cursor-pointer"
                >
                  Sao chép các em đã có số
                </button>
              </div>

              <div className="overflow-x-auto">
                <div className="min-w-[560px]">
                  <div className="border-t-2 border-[#18181B] py-2.5 grid grid-cols-[1.2fr_1fr_1.1fr_110px_85px] gap-3 text-[13px] text-[#52525B]">
                    <span>Học viên</span>
                    <span>Zalo PH</span>
                    <span>Tiến độ tuần</span>
                    <span>Tình trạng</span>
                    <span className="text-right">Trạng thái</span>
                  </div>

                  <div className="border-b border-[#D4D4D8] divide-y divide-[#D4D4D8]">
                    {pkg.learners.length === 0 ? (
                      <div className="py-8 text-center text-[14px] text-[#52525B]">
                        Chưa có học viên nào để lập báo cáo tuần.
                      </div>
                    ) : (
                      pkg.learners.map((ln) => {
                        const isSelected = selectedReportLearner?.id === ln.id;
                        const hasPhone = Boolean(ln.parentZalo.trim());
                        return (
                          <div
                            key={ln.id}
                            onClick={() => setSelectedReportLearnerId(ln.id)}
                            className={`py-3.5 px-2 -mx-2 rounded-[6px] grid grid-cols-[1.2fr_1fr_1.1fr_110px_85px] gap-3 items-center text-[13.5px] cursor-pointer transition-colors ${isSelected ? 'bg-[#FDECEC]' : 'fj-row-hover'
                              }`}
                          >
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openLearnerDrawer(ln, false);
                              }}
                              className="text-left font-bold text-[#18181B] hover:text-[#D32F2F] cursor-pointer truncate"
                            >
                              {ln.fullName}
                            </button>

                            <div>
                              {hasPhone ? (
                                <span className="font-mono text-[13px]">{ln.parentZalo}</span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openLearnerDrawer(ln, true);
                                  }}
                                  className="text-[#D32F2F] font-semibold underline cursor-pointer"
                                >
                                  Nhập số
                                </button>
                              )}
                            </div>

                            <span className="font-mono text-[13px]">
                              {ln.acThisStage}/{ln.totalThisStage} AC · {ln.sessionsThisWeek}/3 buổi
                            </span>

                            <div>{renderWeekStatusPill(ln.weekStatus)}</div>

                            <div className="text-right">
                              {!hasPhone ? (
                                <span className="text-[#D32F2F] font-semibold text-[12.5px]">Thiếu số</span>
                              ) : ln.weeklyReportSent ? (
                                <span className="text-[#1B8A4B] font-semibold text-[12.5px]">Đã gửi</span>
                              ) : (
                                <span className="text-[#52525B] text-[12.5px]">Chưa gửi</span>
                              )}
                            </div>
                          </div>
                        );
                      }))}
                  </div>
                </div>
              </div>
            </div>

            {/* Khung xem trước tin Zalo phẳng dưới đường kẻ đen 2px */}
            {selectedReportLearner && (
              <aside className="border-t-2 border-[#18181B] pt-4 space-y-4 sticky top-4">
                <div>
                  <h3 className="text-[18px] font-bold text-[#18181B]">Tin gửi phụ huynh (Zalo)</h3>
                  <p className="text-[13px] text-[#52525B] mt-0.5 mb-0">
                    Tới <b className="font-mono text-[#18181B]">{selectedReportLearner.parentZalo || '(chưa có số)'}</b>{' '}
                    · {selectedReportLearner.fullName}
                  </p>
                </div>

                <pre className="m-0 p-4 bg-[#FFFFFF] border border-[#D4D4D8] rounded-[8px] font-mono text-[12.5px] leading-relaxed whitespace-pre-wrap text-[#18181B]">
                  {buildZaloWeeklyReport(pkg, selectedReportLearner)}
                </pre>

                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(buildZaloWeeklyReport(pkg, selectedReportLearner));
                      showToast(
                        'Đã sao chép tin gửi Zalo',
                        `Sẵn sàng dán vào Zalo ${selectedReportLearner.parentZalo || ''}.`,
                        'success'
                      );
                    }}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-[8px] bg-[#D32F2F] hover:bg-[#B71C1C] text-white font-semibold text-[13.5px] cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Sao chép tin</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const nextVal = !selectedReportLearner.weeklyReportSent;
                      markLearnerReportSent(pkg.id, selectedReportLearner.id, nextVal);
                      showToast(
                        nextVal ? 'Đã đánh dấu đã gửi' : 'Đã đặt lại Chưa gửi',
                        `Báo cáo tuần cho phụ huynh em ${selectedReportLearner.fullName}.`,
                        'success'
                      );
                    }}
                    className="px-4 py-2.5 rounded-[8px] border-[1.5px] border-[#18181B] bg-transparent hover:bg-[#F4F4F5] text-[#18181B] font-semibold text-[13.5px] cursor-pointer"
                  >
                    {selectedReportLearner.weeklyReportSent ? 'Đã gửi' : 'Đánh dấu gửi'}
                  </button>
                </div>
              </aside>
            )}
          </div>
        </div>
      )}

      {/* ================================================================
          SLIDE-OVER DRAWER: HỒ SƠ HỌC VIÊN & PHỤ HUYNH (Không nhảy trang!)
          ================================================================ */}
      {drawerLearner && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[1px]"
          onClick={() => setDrawerLearnerId(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[540px] h-full bg-[#FFFFFF] border-l border-[#D4D4D8] shadow-2xl flex flex-col text-[#18181B] animate-in slide-in-from-right duration-150"
          >
            {/* Header Drawer */}
            <div className="px-6 py-4 border-b border-[#D4D4D8] bg-[#FAFAFA] flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-[20px] font-bold text-[#18181B]">{drawerLearner.fullName}</h3>
                  {renderWeekStatusPill(drawerLearner.weekStatus)}
                  {drawerLearner.locked && <span className="fj-pill fj-pill-red">Đã khóa</span>}
                </div>
                <div className="text-[13px] text-[#52525B] mt-0.5">
                  {pkg.levelLabel} · Đang học Chặng {drawerLearner.currentStage}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrawerLearnerId(null)}
                className="p-1.5 rounded-lg text-[#52525B] hover:text-[#18181B] hover:bg-[#F4F4F5] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Nội dung cuộn Drawer */}
            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
              {/* 3 chỉ số nhỏ */}
              <div className="grid grid-cols-3 gap-3">
                <div className="fj-card-subtle p-3">
                  <div className="font-mono text-[22px] font-bold leading-none">
                    {drawerLearner.acThisStage}/{drawerLearner.totalThisStage}
                  </div>
                  <div className="text-[12px] text-[#52525B] mt-1">Bài AC chặng này</div>
                </div>
                <div className="fj-card-subtle p-3">
                  <div className="font-mono text-[22px] font-bold leading-none">
                    {drawerLearner.sessionsThisWeek}/3
                  </div>
                  <div className="text-[12px] text-[#52525B] mt-1">Buổi tuần này</div>
                </div>
                <div className="fj-card-subtle p-3">
                  <div className="font-mono text-[22px] font-bold leading-none">
                    {drawerLearner.submissionsThisWeek}
                  </div>
                  <div className="text-[12px] text-[#52525B] mt-1">Lượt nộp tuần</div>
                </div>
              </div>

              {/* Thông tin Zalo Phụ huynh */}
              <div className="pt-4 border-t border-[#D4D4D8] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-[14.5px] font-bold text-[#18181B]">Phụ huynh &amp; Zalo</h4>
                  <div className="flex items-center gap-3 text-[13px]">
                    <button
                      type="button"
                      onClick={() => {
                        setZaloDraft(drawerLearner.parentZalo || '');
                        setEditingZaloInline((v) => !v);
                      }}
                      className="font-semibold text-[#D32F2F] hover:underline cursor-pointer"
                    >
                      {editingZaloInline ? 'Đóng' : 'Sửa số'}
                    </button>
                    {drawerLearner.parentZalo && (
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(drawerLearner.parentZalo);
                          showToast('Đã sao chép số Zalo', drawerLearner.parentZalo, 'success');
                        }}
                        className="text-[#52525B] hover:text-[#18181B] cursor-pointer"
                      >
                        Sao chép
                      </button>
                    )}
                  </div>
                </div>

                {editingZaloInline && (
                  <div className="flex gap-2">
                    <input
                      type="tel"
                      value={zaloDraft}
                      onChange={(e) => setZaloDraft(e.target.value)}
                      placeholder="Nhập số điện thoại Zalo phụ huynh..."
                      className="flex-1 px-3 py-2 rounded-[7px] border border-[#D4D4D8] bg-white font-mono text-[13.5px]"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={() => {
                        updateLearnerZalo(pkg.id, drawerLearner.id, zaloDraft);
                        setEditingZaloInline(false);
                        showToast('Đã cập nhật số Zalo', zaloDraft || 'Đã xóa số', 'success');
                      }}
                      className="px-4 py-2 rounded-[7px] bg-[#D32F2F] text-white text-[13px] font-semibold cursor-pointer"
                    >
                      Lưu
                    </button>
                  </div>
                )}

                <div className="space-y-1.5 text-[13.5px]">
                  <div className="flex justify-between">
                    <span className="text-[#52525B]">Số Zalo:</span>
                    <b className="font-mono">{drawerLearner.parentZalo || 'Chưa có'}</b>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#52525B]">Đồng ý nhận báo cáo:</span>
                    <span className={drawerLearner.parentConsent ? 'text-[#1B8A4B] font-semibold' : 'text-[#52525B]'}>
                      {drawerLearner.parentConsent ? 'Đã đồng ý' : 'Chưa xác nhận'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#52525B]">Báo cáo gần nhất:</span>
                    <span>{drawerLearner.lastReportSentLabel}</span>
                  </div>
                </div>
              </div>

              {/* 7 ngày gần đây */}
              <div>
                <div className="text-[14px] font-bold text-[#18181B] mb-2">7 ngày gần đây</div>
                <div className="flex items-center gap-1.5">
                  {drawerLearner.last7Days.map((active, i) => (
                    <span key={i} className={`fj-sq ${active ? 'd' : ''}`} />
                  ))}
                  <span className="text-[12.5px] text-[#52525B] ml-2">Ô đậm là ngày có làm bài</span>
                </div>
              </div>

              {/* Tiến độ theo chặng */}
              <div>
                <div className="text-[14px] font-bold text-[#18181B] mb-2">Tiến độ các chặng</div>
                <div className="space-y-2.5">
                  {drawerLearner.stageProgress.map((sp) => {
                    const pct = sp.total > 0 ? Math.round((sp.ac / sp.total) * 100) : 0;
                    return (
                      <div key={sp.stageIndex} className="space-y-1">
                        <div className="flex justify-between text-[13px]">
                          <span className={sp.ac === 0 ? 'text-[#52525B]' : 'font-medium'}>
                            {sp.title}
                          </span>
                          <span className="font-mono font-semibold">
                            {sp.ac}/{sp.total}
                          </span>
                        </div>
                        <div className="h-[6px] bg-[#E4E4E7] rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#D32F2F] rounded-full"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Đang kẹt */}
              <div className="fj-card-subtle p-3.5 text-[13.5px]">
                <div className="font-bold text-[#18181B] mb-1">Tình trạng kẹt bài</div>
                <p className="text-[#3F3F46]">
                  {drawerLearner.stuckNote && drawerLearner.stuckNote !== 'không'
                    ? `Đang kẹt: ${drawerLearner.stuckNote}. `
                    : 'Hiện không có bài nào nộp nhiều lần chưa AC. '}
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerLearnerId(null);
                      onOpenSubmissions?.();
                    }}
                    className="font-semibold text-[#D32F2F] hover:underline cursor-pointer"
                  >
                    Xem lịch sử nộp
                  </button>
                </p>
              </div>

              {/* Ghi chú riêng của thầy */}
              <div>
                <label className="block text-[14px] font-bold text-[#18181B] mb-1.5">
                  Ghi chú của giáo viên <span className="font-normal text-[#52525B]">(chỉ thầy thấy)</span>
                </label>
                <textarea
                  rows={3}
                  value={drawerLearner.teacherNote}
                  onChange={(e) => updateLearnerNote(pkg.id, drawerLearner.id, e.target.value)}
                  placeholder="Ghi chú riêng để theo dõi học viên..."
                  className="w-full px-3 py-2.5 rounded-[8px] border border-[#D4D4D8] bg-white text-[14px]"
                />
              </div>
            </div>

            {/* Footer Drawer */}
            <div className="px-6 py-4 border-t border-[#D4D4D8] bg-[#FAFAFA] flex flex-wrap items-center justify-between gap-2.5 shrink-0">
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={() => {
                    toggleLearnerLocked(pkg.id, drawerLearner.id);
                    showToast(
                      drawerLearner.locked ? 'Đã mở khóa học viên' : 'Đã khóa tài khoản học viên',
                      `Cập nhật trạng thái của ${drawerLearner.fullName}.`,
                      'info'
                    );
                  }}
                  className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#18181B] hover:text-[#D32F2F] cursor-pointer"
                >
                  {drawerLearner.locked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                  <span>{drawerLearner.locked ? 'Mở khóa' : 'Khóa tài khoản'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = drawerLearner;
                    openConfirmModal({
                      title: `Xóa học viên "${target.fullName}"`,
                      message: `Bạn có chắc muốn gỡ học viên "${target.fullName}" khỏi khóa học "${pkg.shortName}" không?`,
                      confirmLabel: 'Xác nhận xóa',
                      onConfirm: () => {
                        removeLearnerFromPackage(pkg.id, target.id);
                        setDrawerLearnerId(null);
                        showToast('Đã xóa học viên', `Đã gỡ ${target.fullName} khỏi khóa học.`, 'info');
                      },
                    });
                  }}
                  className="inline-flex items-center gap-1 text-[13px] font-medium text-[#52525B] hover:text-[#D32F2F] cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Xóa khỏi khóa học</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(buildZaloWeeklyReport(pkg, drawerLearner));
                  showToast(
                    'Đã sao chép báo cáo tuần',
                    `Sẵn sàng dán gửi Zalo cho phụ huynh em ${drawerLearner.fullName}.`,
                    'success'
                  );
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[8px] bg-[#D32F2F] hover:bg-[#B71C1C] text-white text-[13.5px] font-semibold cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Sao chép báo cáo tuần</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================
          SLIDE-OVER DRAWER: SỬA GỢI Ý BÀI TẬP
          ================================================================ */}
      {hintDrawerCode && (
        <HintEditorDrawer
          pkg={pkg}
          problemCode={hintDrawerCode}
          onClose={() => setHintDrawerCode(null)}
        />
      )}

      {/* Modal chỉnh nhanh Thông tin & Đề cương Marketing */}
      {isMarketingModalOpen && (
        <div
          onClick={() => setIsMarketingModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[540px] max-h-[90vh] flex flex-col overflow-hidden rounded-xl border border-[#D4D4D8] bg-[#FFFFFF] text-[#18181B] shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3 px-6 pt-5 pb-3.5 border-b border-[#D4D4D8] shrink-0">
              <div>
                <h3 className="text-[19px] font-bold text-[#18181B] m-0">
                  Thông tin &amp; Đề cương Marketing
                </h3>
                <p className="text-[12.5px] text-[#52525B] mt-0.5 m-0">
                  Hiển thị trực tiếp trên danh mục khóa học và trang Đề cương đăng ký của học sinh / phụ huynh.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsMarketingModalOpen(false)}
                className="text-[#52525B] hover:text-[#18181B] cursor-pointer p-1 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveMarketingModal} className="flex flex-col flex-1 min-h-0">
              <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
                <div>
                  <label className="block text-[13.5px] font-semibold text-[#18181B] mb-1.5">
                    Bậc học
                  </label>
                  <div className="grid grid-cols-3 gap-2 mb-2">
                    {COURSE_LEVEL_PRESETS.map((tier) => (
                      <button
                        key={tier}
                        type="button"
                        onClick={() => setMkLevelLabel(tier)}
                        className={`px-2.5 py-2 rounded-[7px] border text-[13px] font-semibold transition-colors cursor-pointer ${
                          mkLevelLabel.trim().toLowerCase() === tier.toLowerCase()
                            ? 'bg-[#18181B] text-[#FFFFFF] border-[#18181B]'
                            : 'bg-[#FFFFFF] text-[#18181B] border-[#D4D4D8] hover:border-[#18181B]'
                        }`}
                      >
                        {tier}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={mkLevelLabel}
                    onChange={(e) => setMkLevelLabel(e.target.value)}
                    placeholder="VD: Nền tảng / Cơ bản / Nâng cao"
                    className="w-full px-3.5 py-2 bg-[#FFFFFF] border border-[#D4D4D8] rounded-lg text-[13.5px] text-[#18181B] focus:outline-none focus:border-[#18181B]"
                  />
                </div>

                <div>
                  <label className="block text-[13.5px] font-semibold text-[#18181B] mb-1.5">
                    Mô tả ngắn
                  </label>
                  <textarea
                    rows={2}
                    value={mkDescription}
                    onChange={(e) => setMkDescription(e.target.value)}
                    placeholder="Tóm tắt trọng tâm khóa học và giá trị cốt lõi..."
                    className="w-full p-3 bg-[#FFFFFF] border border-[#D4D4D8] rounded-lg text-[14px] text-[#18181B] focus:outline-none focus:border-[#18181B] resize-none"
                  />
                </div>

                <div>
                  <label className="block text-[13.5px] font-semibold text-[#18181B] mb-1.5">
                    Đối tượng phù hợp
                  </label>
                  <input
                    type="text"
                    value={mkTargetAudience}
                    onChange={(e) => setMkTargetAudience(e.target.value)}
                    placeholder="VD: Học sinh lớp 8–10 mục tiêu thi HSG Tin học & Chuyên Tin"
                    className="w-full px-3.5 py-2.5 bg-[#FFFFFF] border border-[#D4D4D8] rounded-lg text-[14px] text-[#18181B] focus:outline-none focus:border-[#18181B]"
                  />
                </div>

                <div>
                  <label className="block text-[13.5px] font-semibold text-[#18181B] mb-1.5">
                    Chuẩn đầu ra (mỗi dòng 1 ý)
                  </label>
                  <textarea
                    rows={4}
                    value={mkOutcomes}
                    onChange={(e) => setMkOutcomes(e.target.value)}
                    placeholder={'Mỗi dòng là 1 gạch đầu dòng chuẩn đầu ra học thuật...\nVD: Thành thạo tìm kiếm nhị phân trên mảng và theo đáp án'}
                    className="w-full p-3 bg-[#FFFFFF] border border-[#D4D4D8] rounded-lg text-[13.5px] text-[#18181B] focus:outline-none focus:border-[#18181B]"
                  />
                </div>

                <div>
                  <label className="block text-[13.5px] font-semibold text-[#18181B] mb-1.5">
                    Cam kết đồng hành của giáo viên
                  </label>
                  <input
                    type="text"
                    value={mkTutorSupport}
                    onChange={(e) => setMkTutorSupport(e.target.value)}
                    placeholder="VD: Giải đáp 1-1 qua hộp câu hỏi + Báo cáo Zalo phụ huynh hằng tuần"
                    className="w-full px-3.5 py-2.5 bg-[#FFFFFF] border border-[#D4D4D8] rounded-lg text-[14px] text-[#18181B] focus:outline-none focus:border-[#18181B]"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 px-6 py-3.5 border-t border-[#D4D4D8] bg-[#FAFAFA] shrink-0">
                <button
                  type="button"
                  onClick={() => setIsMarketingModalOpen(false)}
                  className="px-4 py-2 text-sm font-semibold text-[#52525B] hover:text-[#18181B] cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-lg text-sm font-semibold bg-[#D32F2F] hover:bg-[#B71C1C] text-white transition-colors cursor-pointer"
                >
                  Lưu thay đổi
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Cấu hình Ảnh STK & Thanh toán dùng chung */}
      <PaymentConfigModal
        isOpen={isPaymentModalOpen}
        onClose={() => setIsPaymentModalOpen(false)}
      />
    </div>
  );
};
