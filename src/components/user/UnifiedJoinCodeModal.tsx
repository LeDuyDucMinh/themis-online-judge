import React, { useState, useEffect } from 'react';
import { useJudge } from '../../context/JudgeContext';
import { useUnifiedFeatures } from '../../context/UnifiedFeatureContext';
import { PaymentQrCard, buildTransferNote } from '../common/PaymentQrCard';
import { ArrowLeft, X } from 'lucide-react';

interface UnifiedJoinCodeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onJoinedClass?: (classId: string) => void;
  onJoinedExamSet?: () => void;
  onJoinedSelfStudy?: (courseId: string) => void;
}

type PaymentStepTarget =
  | { kind: 'exam_set'; id: string; title: string; joinCode: string; tuitionFee?: string }
  | { kind: 'class'; id: string; title: string; joinCode: string; tuitionFee?: string };

/**
 * Một hộp thoại nhập mã duy nhất cho Học sinh:
 * - Lớp học: nếu lớp đang gắn STK sẽ hiện bước ảnh STK (phóng to được) rồi gửi chờ GV duyệt; nếu Miễn phí gửi chờ duyệt ngay.
 * - Bộ đề (Luyện đề): bắt buộc có mã + GV duyệt mới được vào (nếu gắn STK sẽ hiện ảnh STK trước khi gửi duyệt).
 * - Khóa học: chuyển thẳng tới khóa học (nếu chưa được duyệt sẽ vào cổng đăng ký / chờ duyệt của khóa).
 */
export const UnifiedJoinCodeModal: React.FC<UnifiedJoinCodeModalProps> = ({
  isOpen,
  onClose,
  onJoinedClass,
  onJoinedExamSet,
  onJoinedSelfStudy,
}) => {
  const {
    classes,
    studentClasses,
    pendingClasses,
    currentStudent,
    joinClassByCode,
    showToast,
  } = useJudge();
  const {
    examSets,
    unlockedExamSetIds,
    pendingExamSetIds,
    selfStudyPackages,
    enrolledPackageIds,
    paymentConfig,
    classPaymentSettings,
    studentEnrollment,
    requestExamSetAccess,
  } = useUnifiedFeatures();

  const [codeInput, setCodeInput] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorText, setErrorText] = useState('');
  const [paymentStep, setPaymentStep] = useState<PaymentStepTarget | null>(null);
  const [transferNoteInput, setTransferNoteInput] = useState('');
  const [parentZaloInput, setParentZaloInput] = useState(studentEnrollment.parentZalo || '');

  useEffect(() => {
    if (!isOpen) {
      setCodeInput('');
      setErrorText('');
      setPaymentStep(null);
      setIsSubmitting(false);
    } else {
      setParentZaloInput(studentEnrollment.parentZalo || '');
    }
  }, [isOpen, studentEnrollment.parentZalo]);

  if (!isOpen) return null;

  const studentDisplayName = currentStudent?.fullName || 'Học sinh';

  const handleClose = () => {
    setPaymentStep(null);
    setErrorText('');
    onClose();
  };

  const handleCheckCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = codeInput.trim().toUpperCase();
    if (!clean) return;
    setErrorText('');

    // 1. Kiểm tra mã Khóa học
    const matchedPkg = selfStudyPackages.find((p) => p.joinCode.toUpperCase() === clean);
    if (matchedPkg) {
      const alreadyEnrolled = enrolledPackageIds.includes(matchedPkg.id);
      handleClose();
      if (alreadyEnrolled) {
        showToast('Đã tham gia khóa học', `Đang mở ${matchedPkg.shortName}.`, 'info');
      } else {
        showToast(
          'Mở trang đăng ký khóa học',
          `Vui lòng gửi yêu cầu duyệt cho "${matchedPkg.shortName}".`,
          'info'
        );
      }
      onJoinedSelfStudy?.(matchedPkg.id);
      return;
    }

    // 2. Kiểm tra mã Bộ đề (BẮT BUỘC giáo viên duyệt mới mở)
    const matchedExamSet = examSets.find((es) => es.joinCode.toUpperCase() === clean);
    if (matchedExamSet) {
      const enrolledClassIds = new Set(studentClasses.map((c) => c.id));
      const enrolledClassNames = new Set(studentClasses.map((c) => c.className.toLowerCase()));
      const byClass =
        matchedExamSet.assignedClassIds.some((cid) => enrolledClassIds.has(cid)) ||
        (matchedExamSet.assignedClassNames || []).some((nm) => enrolledClassNames.has(nm.toLowerCase()));

      if (unlockedExamSetIds.includes(matchedExamSet.id) || byClass) {
        handleClose();
        showToast('Bộ đề đã mở sẵn', `Em đã có quyền làm "${matchedExamSet.name}".`, 'info');
        onJoinedExamSet?.();
        return;
      }

      if (pendingExamSetIds.includes(matchedExamSet.id)) {
        handleClose();
        showToast(
          'Đang chờ giáo viên duyệt',
          `Yêu cầu vào "${matchedExamSet.name}" đã được gửi trước đó. Chờ giáo viên duyệt để mở đề.`,
          'info'
        );
        onJoinedExamSet?.();
        return;
      }

      // Nếu Bộ đề đang gắn STK -> hiện Bước 2 (ảnh STK + xác nhận CK) trước khi gửi duyệt
      if (matchedExamSet.requirePayment) {
        setTransferNoteInput(buildTransferNote(studentDisplayName, matchedExamSet.joinCode));
        setPaymentStep({
          kind: 'exam_set',
          id: matchedExamSet.id,
          title: matchedExamSet.name,
          joinCode: matchedExamSet.joinCode,
          tuitionFee: matchedExamSet.tuitionFee,
        });
        return;
      }

      // Bộ đề Miễn phí (không gắn STK) -> gửi yêu cầu chờ GV duyệt ngay
      const res = requestExamSetAccess(matchedExamSet.id, {
        studentName: studentDisplayName,
        parentZalo: parentZaloInput,
      });
      if (res.success) {
        handleClose();
        showToast('Đã gửi yêu cầu vào Bộ đề', res.message, 'success');
        onJoinedExamSet?.();
      } else {
        setErrorText(res.message);
      }
      return;
    }

    // 3. Kiểm tra mã Lớp thường (nếu lớp đang gắn STK -> hiện Bước 2 ảnh STK trước khi gửi chờ duyệt)
    const matchedClass = classes.find((c) => c.joinCode.toUpperCase() === clean);
    if (matchedClass) {
      const alreadyInClass = studentClasses.some((c) => c.id === matchedClass.id);
      const alreadyPendingClass = pendingClasses.some((c) => c.id === matchedClass.id);
      const classPay = classPaymentSettings[matchedClass.id];

      if (!alreadyInClass && !alreadyPendingClass && classPay?.requirePayment) {
        setTransferNoteInput(buildTransferNote(studentDisplayName, matchedClass.joinCode));
        setPaymentStep({
          kind: 'class',
          id: matchedClass.id,
          title: matchedClass.className,
          joinCode: matchedClass.joinCode,
          tuitionFee: classPay.tuitionFee,
        });
        return;
      }
    }

    // Gửi yêu cầu tham gia lớp học (Miễn phí hoặc lớp trên Supabase)
    setIsSubmitting(true);
    try {
      const res = await joinClassByCode(clean);
      if (res.success) {
        handleClose();
        if (res.classroom && !res.pending) {
          onJoinedClass?.(res.classroom.id);
        }
      } else {
        setErrorText(
          res.message || `Không tìm thấy lớp, bộ đề hay khóa học nào khớp mã "${clean}".`
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmPaidSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentStep) return;

    if (paymentStep.kind === 'exam_set') {
      const res = requestExamSetAccess(paymentStep.id, {
        studentName: studentDisplayName,
        parentZalo: parentZaloInput,
        transferNote: transferNoteInput,
      });
      if (res.success) {
        handleClose();
        showToast('Đã gửi xác nhận chuyển khoản', res.message, 'success');
        onJoinedExamSet?.();
      } else {
        setErrorText(res.message);
      }
      return;
    }

    // Lớp học có gắn STK -> gửi yêu cầu duyệt lớp sau khi học sinh báo đã CK
    setIsSubmitting(true);
    try {
      const res = await joinClassByCode(paymentStep.joinCode);
      if (res.success) {
        handleClose();
        showToast(
          'Đã gửi yêu cầu & xác nhận CK',
          `Đã gửi yêu cầu vào lớp "${paymentStep.title}" (${transferNoteInput}). Chờ giáo viên đối chiếu và duyệt.`,
          'success'
        );
        if (res.classroom && !res.pending) {
          onJoinedClass?.(res.classroom.id);
        }
      } else {
        setErrorText(res.message || 'Không thể gửi yêu cầu vào lớp lúc này.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      onClick={handleClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs fj-modal-backdrop"
    >
      {paymentStep ? (
        /* BƯỚC 2: HIỆN ẢNH STK CHUYỂN KHOẢN (KHI LỚP / BỘ ĐỀ ĐANG GẮN STK) */
        <form
          onSubmit={handleConfirmPaidSubmit}
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-[580px] max-h-[92vh] flex flex-col overflow-hidden rounded-xl bg-[#FFFFFF] border border-[#D4D4D8] text-[#18181B] shadow-2xl fj-modal-panel"
          style={{ fontFamily: "'Be Vietnam Pro', sans-serif" }}
        >
          <div className="flex items-start justify-between gap-3 px-6 pt-5 pb-3.5 border-b border-[#D4D4D8] shrink-0">
            <div className="min-w-0">
              <button
                type="button"
                onClick={() => setPaymentStep(null)}
                className="inline-flex items-center gap-1 text-[12.5px] text-[#52525B] hover:text-[#D32F2F] bg-transparent border-none cursor-pointer p-0 mb-1"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Nhập lại mã khác</span>
              </button>
              <h3 className="text-[19px] font-bold text-[#18181B] m-0 truncate">
                Chuyển khoản để đăng ký {paymentStep.kind === 'exam_set' ? 'Bộ đề' : 'Lớp học'}
              </h3>
              <p className="text-[13px] text-[#52525B] mt-0.5 mb-0">
                <b className="text-[#18181B]">{paymentStep.title}</b>
                {paymentStep.tuitionFee ? ` · Học phí: ${paymentStep.tuitionFee}` : ''} · Chờ giáo viên duyệt mới được vào.
              </p>
            </div>
            <button
              type="button"
              onClick={handleClose}
              className="p-1 text-[#52525B] hover:text-[#18181B] bg-transparent border-none cursor-pointer"
              aria-label="Đóng"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
            <PaymentQrCard
              paymentConfig={paymentConfig}
              transferNote={transferNoteInput}
              tuitionFee={paymentStep.tuitionFee}
              compact
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[13px] font-semibold mb-1">Nội dung đã chuyển khoản *</label>
                <input
                  type="text"
                  value={transferNoteInput}
                  onChange={(e) => setTransferNoteInput(e.target.value.toUpperCase())}
                  className="fj-f fj-mono w-full"
                  required
                />
              </div>
              <div>
                <label className="block text-[13px] font-semibold mb-1">
                  Số Zalo liên hệ <span className="font-normal text-[#52525B]">(không bắt buộc)</span>
                </label>
                <input
                  type="tel"
                  value={parentZaloInput}
                  onChange={(e) => setParentZaloInput(e.target.value)}
                  placeholder="VD: 0912 345 678"
                  className="fj-f fj-mono w-full"
                />
              </div>
            </div>

            {errorText && <p className="text-[13px] text-[#D32F2F] font-medium m-0">{errorText}</p>}
          </div>

          <div className="flex items-center justify-end gap-2.5 px-6 py-3.5 border-t border-[#D4D4D8] bg-[#FAFAFA] shrink-0">
            <button
              type="button"
              onClick={handleClose}
              className="fj-b2"
              style={{ padding: '8px 16px', fontSize: 14 }}
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="fj-btn"
              style={{ padding: '9px 18px', fontSize: 14 }}
            >
              {isSubmitting ? 'Đang gửi...' : 'Tôi đã chuyển khoản — Gửi giáo viên duyệt'}
            </button>
          </div>
        </form>
      ) : (
        /* BƯỚC 1: NHẬP MÃ 6 KÝ TỰ */
        <form
          onSubmit={handleCheckCode}
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-[440px] rounded-xl bg-[#FFFFFF] border border-[#D4D4D8] p-6 text-[#18181B] shadow-2xl fj-modal-panel"
          style={{ fontFamily: "'Be Vietnam Pro', sans-serif" }}
        >
          <div className="flex items-start justify-between gap-3 pb-3.5 border-b border-[#D4D4D8]">
            <div>
              <h3 className="text-[19px] font-bold text-[#18181B] m-0">Nhập mã tham gia</h3>
              <p className="text-[13px] text-[#52525B] mt-1 mb-0">
                Nhập mã 6 ký tự của Lớp học, Bộ đề hoặc Khóa học do giáo viên cung cấp. Yêu cầu sẽ cần giáo viên duyệt để mở.
              </p>
            </div>
            <button
              type="button"
              onClick={handleClose}
              className="p-1 text-[#52525B] hover:text-[#18181B] bg-transparent border-none cursor-pointer"
              aria-label="Đóng"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="mt-5">
            <label className="block text-[13.5px] font-semibold mb-2">Mã gồm 6 ký tự</label>
            <input
              type="text"
              maxLength={10}
              value={codeInput}
              onChange={(e) => {
                setCodeInput(e.target.value.toUpperCase());
                setErrorText('');
              }}
              placeholder="Nhập mã giáo viên cấp..."
              className="fj-f fj-mono w-full text-center tracking-[0.18em] text-[20px] font-bold text-[#D32F2F]"
              autoFocus
              required
            />

            {errorText && <p className="text-[13px] text-[#D32F2F] font-medium mt-2.5 mb-0">{errorText}</p>}
          </div>

          <div className="flex justify-end gap-2.5 mt-6 pt-4 border-t border-[#D4D4D8]">
            <button
              type="button"
              onClick={handleClose}
              className="fj-b2"
              style={{ padding: '8px 16px', fontSize: 14 }}
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={!codeInput.trim() || isSubmitting}
              className="fj-btn"
              style={{ padding: '9px 18px', fontSize: 14 }}
            >
              {isSubmitting ? 'Đang kiểm tra...' : 'Tiếp tục'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
