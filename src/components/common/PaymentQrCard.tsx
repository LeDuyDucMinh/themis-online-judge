import React, { useState, useEffect } from 'react';
import { useJudge } from '../../context/JudgeContext';
import type { CoursePaymentConfig } from '../../types/unified';
import { Copy, Download, QrCode, X, ZoomIn } from 'lucide-react';

export function buildTransferNote(studentName: string, code: string): string {
  const cleanName = (studentName || 'HOC SINH')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
  const cleanCode = (code || 'FAMINH').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  return `${cleanName || 'HOC SINH'} ${cleanCode}`.trim();
}

interface PaymentQrLightboxProps {
  isOpen: boolean;
  onClose: () => void;
  paymentConfig: CoursePaymentConfig;
  transferNote: string;
  tuitionFee?: string;
  title?: string;
}

/**
 * Hộp phóng to ảnh STK / QR (Lightbox) dùng chung cho Lớp học, Khóa học và Bộ đề.
 * Dùng lại ảnh đã tải trong bộ nhớ trình duyệt => 0 byte Egress phát sinh.
 */
export const PaymentQrLightbox: React.FC<PaymentQrLightboxProps> = ({
  isOpen,
  onClose,
  paymentConfig,
  transferNote,
  tuitionFee,
  title = 'Mã QR / Số tài khoản chuyển khoản',
}) => {
  const { showToast } = useJudge();

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const copyText = (text: string, label: string) => {
    navigator.clipboard.writeText(text).catch(() => {});
    showToast(`Đã sao chép ${label}`, text, 'success');
  };

  return (
    <div
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Phóng to ảnh mã QR chuyển khoản"
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs fj-modal-backdrop"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[480px] max-h-[92vh] overflow-y-auto rounded-xl border border-[#D4D4D8] bg-[#FFFFFF] p-5 text-[#18181B] shadow-2xl space-y-4 fj-modal-panel"
        style={{ fontFamily: "'Be Vietnam Pro', sans-serif" }}
      >
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#D4D4D8]">
          <div className="min-w-0">
            <h3 className="text-[17px] font-bold text-[#18181B] m-0 truncate">{title}</h3>
            <div className="text-[12.5px] text-[#52525B] mt-0.5 truncate">
              {paymentConfig.bankName}
              {paymentConfig.accountHolder ? ` · ${paymentConfig.accountHolder}` : ''}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#52525B] hover:text-[#18181B] hover:bg-[#F4F4F5] bg-transparent border-none cursor-pointer shrink-0"
            aria-label="Đóng ảnh phóng to"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="rounded-[8px] border border-[#D4D4D8] bg-white p-3 flex items-center justify-center">
          {paymentConfig.qrImageUrl ? (
            <img
              src={paymentConfig.qrImageUrl}
              alt="Ảnh mã QR chuyển khoản phóng to"
              className="w-full max-h-[56vh] object-contain"
            />
          ) : (
            <div className="py-10 text-center text-[#52525B]">
              <QrCode className="w-10 h-10 mx-auto mb-2 opacity-45" />
              <div className="text-[13px]">Giáo viên chưa tải ảnh QR — chuyển theo số tài khoản bên dưới.</div>
            </div>
          )}
        </div>

        <div className="p-3.5 rounded-[8px] bg-[#FAFAFA] border border-[#E4E4E7] space-y-2 text-[13.5px]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#52525B]">Số tài khoản:</span>
            <div className="flex items-center gap-2">
              <b className="font-mono text-[#18181B]">{paymentConfig.bankAccountNumber || 'Chưa cập nhật'}</b>
              {paymentConfig.bankAccountNumber && (
                <button
                  type="button"
                  onClick={() => copyText(paymentConfig.bankAccountNumber, 'số tài khoản')}
                  className="text-[12px] font-semibold text-[#D32F2F] hover:underline bg-transparent border-none cursor-pointer p-0"
                >
                  Chép
                </button>
              )}
            </div>
          </div>
          {tuitionFee && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#52525B]">Số tiền:</span>
              <b className="font-mono text-[#D32F2F]">{tuitionFee}</b>
            </div>
          )}
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#52525B] shrink-0">Nội dung CK:</span>
            <div className="flex items-center justify-end gap-2 flex-wrap">
              <b className="font-mono text-[#18181B] break-all">{transferNote}</b>
              <button
                type="button"
                onClick={() => copyText(transferNote, 'nội dung chuyển khoản')}
                className="text-[12px] font-semibold text-[#D32F2F] hover:underline bg-transparent border-none cursor-pointer p-0"
              >
                Chép
              </button>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 pt-1">
          {paymentConfig.qrImageUrl ? (
            <a
              href={paymentConfig.qrImageUrl}
              download={`QR-STK-${(paymentConfig.bankName || 'FAMINH').replace(/\s+/g, '-')}.webp`}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[8px] border border-[#18181B] text-[#18181B] hover:bg-[#F4F4F5] text-[13.5px] font-semibold no-underline"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>Tải ảnh QR về máy</span>
            </a>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-[8px] bg-[#18181B] hover:bg-[#27272A] text-[#FFFFFF] text-[13.5px] font-semibold border-none cursor-pointer"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
};

interface PaymentQrCardProps {
  paymentConfig: CoursePaymentConfig;
  transferNote: string;
  tuitionFee?: string;
  compact?: boolean;
}

export const PaymentQrCard: React.FC<PaymentQrCardProps> = ({
  paymentConfig,
  transferNote,
  tuitionFee,
  compact = false,
}) => {
  const { showToast } = useJudge();
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);

  const copyText = (text: string, label: string) => {
    navigator.clipboard.writeText(text).catch(() => {});
    showToast(`Đã sao chép ${label}`, text, 'success');
  };

  const qrSizeClass = compact
    ? 'w-[148px] min-h-[148px] max-h-[196px]'
    : 'w-[216px] min-h-[216px] max-h-[288px]';
  const qrImgMaxH = compact ? 'max-h-[180px]' : 'max-h-[270px]';

  return (
    <>
      <div
        className={`${
          compact ? 'p-4 gap-4' : 'p-5 gap-6'
        } rounded-[8px] bg-[#FFFFFF] border border-[#D4D4D8] flex flex-col sm:flex-row items-center sm:items-start`}
      >
        {/* Khung ảnh QR / STK — bấm phóng to */}
        <div className={`${compact ? 'w-[148px]' : 'w-[216px]'} shrink-0 flex flex-col items-center`}>
          {paymentConfig.qrImageUrl ? (
            <>
              <button
                type="button"
                onClick={() => setIsLightboxOpen(true)}
                className={`group relative ${qrSizeClass} rounded-[8px] border border-[#D4D4D8] hover:border-[#D32F2F] bg-white p-1.5 flex items-center justify-center overflow-hidden cursor-zoom-in transition-colors`}
                aria-label="Phóng to ảnh mã QR / STK"
              >
                <img
                  src={paymentConfig.qrImageUrl}
                  alt="Ảnh mã QR chuyển khoản học phí"
                  className={`w-full h-full ${qrImgMaxH} object-contain`}
                />
                <span className="absolute bottom-1.5 right-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#18181B]/80 text-[#FFFFFF] text-[10.5px] font-medium opacity-85 group-hover:opacity-100">
                  <ZoomIn className="w-3 h-3" aria-hidden="true" />
                  <span>Phóng to</span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => setIsLightboxOpen(true)}
                className="inline-flex items-center gap-1 text-[11.5px] text-[#52525B] hover:text-[#D32F2F] mt-1.5 bg-transparent border-none cursor-pointer p-0"
              >
                <ZoomIn className="w-3 h-3" aria-hidden="true" />
                <span>Bấm vào ảnh để phóng to</span>
              </button>
            </>
          ) : (
            <div
              className={`${
                compact ? 'w-[148px] h-[148px]' : 'w-[216px] h-[216px]'
              } rounded-[8px] border border-[#D4D4D8] bg-white p-2 flex items-center justify-center overflow-hidden`}
            >
              <div className="text-center px-3 text-[#52525B]">
                <QrCode className="w-8 h-8 mx-auto mb-1.5 opacity-45" aria-hidden="true" />
                <div className="text-[12px] leading-snug">
                  Chưa có ảnh QR. Chuyển theo số tài khoản bên cạnh.
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Bảng thông tin ngân hàng */}
        <div
          className={`flex-1 min-w-0 w-full divide-y divide-[#E4E4E7] ${
            compact ? 'text-[13px]' : 'text-[14px]'
          }`}
        >
          <div className="py-2 first:pt-0 flex items-baseline justify-between gap-3">
            <span className="text-[#52525B] shrink-0">Ngân hàng</span>
            <b className="text-[#18181B] text-right">{paymentConfig.bankName || 'Chưa cập nhật'}</b>
          </div>

          <div className="py-2 flex items-center justify-between gap-3">
            <span className="text-[#52525B] shrink-0">Số tài khoản</span>
            <div className="flex items-center gap-2 min-w-0">
              <b className="font-mono text-[#18181B] truncate">
                {paymentConfig.bankAccountNumber || 'Chưa cập nhật'}
              </b>
              {paymentConfig.bankAccountNumber && (
                <button
                  type="button"
                  onClick={() => copyText(paymentConfig.bankAccountNumber, 'số tài khoản')}
                  className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#D32F2F] hover:underline bg-transparent border-none cursor-pointer shrink-0 p-0"
                >
                  <Copy className="w-3 h-3" aria-hidden="true" />
                  <span>Chép</span>
                </button>
              )}
            </div>
          </div>

          {paymentConfig.accountHolder && (
            <div className="py-2 flex items-baseline justify-between gap-3">
              <span className="text-[#52525B] shrink-0">Chủ tài khoản</span>
              <b className="font-mono text-[#18181B] text-right">{paymentConfig.accountHolder}</b>
            </div>
          )}

          {tuitionFee && (
            <div className="py-2 flex items-baseline justify-between gap-3">
              <span className="text-[#52525B] shrink-0">Số tiền</span>
              <b className="font-mono text-[#D32F2F] text-right">{tuitionFee}</b>
            </div>
          )}

          <div className="py-2 last:pb-0 flex items-center justify-between gap-3">
            <span className="text-[#52525B] shrink-0">Nội dung CK</span>
            <div className="flex items-center justify-end gap-2 min-w-0 flex-wrap">
              <b className="font-mono text-[#18181B] bg-[#F4F4F5] px-2 py-0.5 rounded text-[12.5px] break-all">
                {transferNote}
              </b>
              <button
                type="button"
                onClick={() => copyText(transferNote, 'nội dung chuyển khoản')}
                className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#D32F2F] hover:underline bg-transparent border-none cursor-pointer shrink-0 p-0"
              >
                <Copy className="w-3 h-3" aria-hidden="true" />
                <span>Chép</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <PaymentQrLightbox
        isOpen={isLightboxOpen}
        onClose={() => setIsLightboxOpen(false)}
        paymentConfig={paymentConfig}
        transferNote={transferNote}
        tuitionFee={tuitionFee}
      />
    </>
  );
};
