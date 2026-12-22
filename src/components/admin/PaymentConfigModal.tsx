import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useJudge } from '../../context/JudgeContext';
import { useUnifiedFeatures } from '../../context/UnifiedFeatureContext';
import {
  X,
  Upload,
  Trash2,
  QrCode,
  RotateCw,
  RotateCcw,
  ZoomIn,
  ZoomOut,
  Move,
} from 'lucide-react';

interface PaymentConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type QrAspect = '1:1' | '3:4';

interface CropTransform {
  zoom: number; // 0.6 .. 3.0
  panX: number; // -1.2 .. 1.2 (theo tỉ lệ chiều rộng khung)
  panY: number; // -1.2 .. 1.2 (theo tỉ lệ chiều cao khung)
  rotation: 0 | 90 | 180 | 270;
}

const DEFAULT_TRANSFORM: CropTransform = {
  zoom: 1,
  panX: 0,
  panY: 0,
  rotation: 0,
};

function getDimensionsForAspect(aspect: QrAspect): {
  stageW: number;
  stageH: number;
  exportW: number;
  exportH: number;
} {
  if (aspect === '3:4') {
    return { stageW: 192, stageH: 256, exportW: 480, exportH: 640 };
  }
  return { stageW: 224, stageH: 224, exportW: 640, exportH: 640 };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Vẽ ảnh theo đúng tham số căn chỉnh lên canvas (dùng chung cho cả preview lẫn xuất file => chuẩn xác 100% WYSIWYG)
 */
function drawAdjustedQrOnContext(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  width: number,
  height: number,
  t: CropTransform
) {
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  const natW = img.naturalWidth || img.width || 1;
  const natH = img.naturalHeight || img.height || 1;
  const isSwapped = t.rotation === 90 || t.rotation === 270;
  const effW = isSwapped ? natH : natW;
  const effH = isSwapped ? natW : natH;

  const baseScale = Math.min(width / effW, height / effH);
  const drawScale = baseScale * t.zoom;

  ctx.save();
  ctx.translate(width / 2 + t.panX * width, height / 2 + t.panY * height);
  ctx.rotate((t.rotation * Math.PI) / 180);
  ctx.scale(drawScale, drawScale);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, -natW / 2, -natH / 2, natW, natH);
  ctx.restore();
}

function exportAdjustedQrToDataUrl(
  img: HTMLImageElement,
  aspect: QrAspect,
  t: CropTransform
): { dataUrl: string; kb: number } {
  const { exportW, exportH } = getDimensionsForAspect(aspect);
  const canvas = document.createElement('canvas');
  canvas.width = exportW;
  canvas.height = exportH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { dataUrl: img.src, kb: estimateDataUrlKb(img.src) ?? 1 };
  }

  drawAdjustedQrOnContext(ctx, img, exportW, exportH, t);

  let out = canvas.toDataURL('image/webp', 0.84);
  if (!out.startsWith('data:image/webp')) {
    out = canvas.toDataURL('image/jpeg', 0.86);
  }
  const approxBytes = Math.round((out.length * 3) / 4);
  return { dataUrl: out, kb: Math.max(1, Math.round(approxBytes / 1024)) };
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Không thể đọc dữ liệu ảnh.'));
    el.src = src;
  });
}

function estimateDataUrlKb(url: string): number | null {
  if (!url || !url.startsWith('data:')) return null;
  return Math.max(1, Math.round((url.length * 3) / 4 / 1024));
}

export const PaymentConfigModal: React.FC<PaymentConfigModalProps> = ({ isOpen, onClose }) => {
  const { showToast } = useJudge();
  const { paymentConfig, updatePaymentConfig } = useUnifiedFeatures();

  const [bankName, setBankName] = useState(paymentConfig.bankName);
  const [bankAccountNumber, setBankAccountNumber] = useState(paymentConfig.bankAccountNumber);
  const [accountHolder, setAccountHolder] = useState(paymentConfig.accountHolder);
  const [qrImageUrl, setQrImageUrl] = useState(paymentConfig.qrImageUrl);
  const [note, setNote] = useState(paymentConfig.note || '');

  // Trạng thái căn chỉnh ảnh STK (chỉ dùng trong lúc mở modal; khi Lưu sẽ cắt xuất thành 1 ảnh WebP gọn duy nhất)
  const [sourceImg, setSourceImg] = useState<HTMLImageElement | null>(null);
  const [aspect, setAspect] = useState<QrAspect>('1:1');
  const [transform, setTransform] = useState<CropTransform>(DEFAULT_TRANSFORM);
  const [isImageDirty, setIsImageDirty] = useState(false);
  const [isLoadingImg, setIsLoadingImg] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragOriginRef = useRef<{ clientX: number; clientY: number; panX: number; panY: number } | null>(null);

  // Nạp dữ liệu hiện có khi mở modal
  useEffect(() => {
    if (!isOpen) return;
    setBankName(paymentConfig.bankName);
    setBankAccountNumber(paymentConfig.bankAccountNumber);
    setAccountHolder(paymentConfig.accountHolder);
    setQrImageUrl(paymentConfig.qrImageUrl);
    setNote(paymentConfig.note || '');
    setTransform(DEFAULT_TRANSFORM);
    setIsImageDirty(false);

    let cancelled = false;
    if (paymentConfig.qrImageUrl) {
      setIsLoadingImg(true);
      loadImageElement(paymentConfig.qrImageUrl)
        .then((img) => {
          if (cancelled) return;
          setSourceImg(img);
          const ratio = (img.naturalHeight || 1) / (img.naturalWidth || 1);
          setAspect(ratio > 1.15 ? '3:4' : '1:1');
        })
        .catch(() => {
          if (!cancelled) setSourceImg(null);
        })
        .finally(() => {
          if (!cancelled) setIsLoadingImg(false);
        });
    } else {
      setSourceImg(null);
      setAspect('1:1');
    }

    return () => {
      cancelled = true;
    };
  }, [isOpen, paymentConfig]);

  // Vẽ preview WYSIWYG mỗi khi sourceImg / aspect / transform thay đổi
  const redrawPreview = useCallback(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas || !sourceImg) return;
    const { stageW, stageH } = getDimensionsForAspect(aspect);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(stageW * dpr);
    canvas.height = Math.round(stageH * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawAdjustedQrOnContext(ctx, sourceImg, stageW, stageH, transform);
  }, [sourceImg, aspect, transform]);

  useEffect(() => {
    redrawPreview();
  }, [redrawPreview]);

  if (!isOpen) return null;

  const { stageW, stageH } = getDimensionsForAspect(aspect);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast('Sai định dạng', 'Vui lòng chọn tệp ảnh (PNG, JPG, WebP...).', 'warning');
      return;
    }
    setIsLoadingImg(true);
    try {
      const rawUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Không đọc được tệp ảnh.'));
        reader.readAsDataURL(file);
      });
      const img = await loadImageElement(rawUrl);
      const ratio = (img.naturalHeight || 1) / (img.naturalWidth || 1);
      setSourceImg(img);
      setAspect(ratio > 1.15 ? '3:4' : '1:1');
      setTransform(DEFAULT_TRANSFORM);
      setIsImageDirty(true);
      setQrImageUrl(rawUrl);
    } catch (err) {
      showToast('Không thể đọc ảnh', (err as Error)?.message || 'Vui lòng thử ảnh khác.', 'error');
    } finally {
      setIsLoadingImg(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!sourceImg) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    dragOriginRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      panX: transform.panX,
      panY: transform.panY,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDragging || !dragOriginRef.current) return;
    const dx = e.clientX - dragOriginRef.current.clientX;
    const dy = e.clientY - dragOriginRef.current.clientY;
    setTransform((prev) => ({
      ...prev,
      panX: clamp(dragOriginRef.current!.panX + dx / stageW, -1.2, 1.2),
      panY: clamp(dragOriginRef.current!.panY + dy / stageH, -1.2, 1.2),
    }));
    setIsImageDirty(true);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (isDragging) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Bỏ qua nếu pointer đã nhả
      }
      setIsDragging(false);
      dragOriginRef.current = null;
    }
  };

  const handleZoomChange = (nextZoom: number) => {
    const z = clamp(Number(nextZoom.toFixed(2)), 0.6, 3);
    setTransform((prev) => ({ ...prev, zoom: z }));
    setIsImageDirty(true);
  };

  const handleRotate = () => {
    setTransform((prev) => ({
      ...prev,
      rotation: ((prev.rotation + 90) % 360) as 0 | 90 | 180 | 270,
    }));
    setIsImageDirty(true);
  };

  const handleResetCrop = () => {
    setTransform(DEFAULT_TRANSFORM);
    setIsImageDirty(true);
  };

  const handleRemoveImage = () => {
    setSourceImg(null);
    setQrImageUrl('');
    setTransform(DEFAULT_TRANSFORM);
    setIsImageDirty(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!bankName.trim() || !bankAccountNumber.trim()) {
      showToast('Thiếu thông tin', 'Vui lòng nhập tên ngân hàng và số tài khoản.', 'warning');
      return;
    }

    let finalQrUrl = qrImageUrl.trim();
    let exportedKb: number | null = null;

    if (sourceImg && isImageDirty) {
      try {
        const exported = exportAdjustedQrToDataUrl(sourceImg, aspect, transform);
        finalQrUrl = exported.dataUrl;
        exportedKb = exported.kb;
      } catch {
        showToast(
          'Không thể xuất ảnh đã cắt',
          'Vui lòng tải lại ảnh từ máy tính để căn chỉnh.',
          'warning'
        );
        return;
      }
    } else if (!sourceImg) {
      finalQrUrl = '';
    }

    updatePaymentConfig({
      bankName: bankName.trim(),
      bankAccountNumber: bankAccountNumber.trim(),
      accountHolder: accountHolder.trim().toUpperCase(),
      qrImageUrl: finalQrUrl,
      note: note.trim(),
    });
    showToast(
      'Đã lưu thông tin chuyển khoản',
      exportedKb !== null
        ? `Ảnh STK đã cắt gọn và nén còn ~${exportedKb} KB, áp dụng cho Lớp học và Bộ đề.`
        : 'Thông tin chuyển khoản đã áp dụng dùng chung cho Lớp học và Bộ đề.',
      'success'
    );
    onClose();
  };

  const savedSizeKb = !isImageDirty ? estimateDataUrlKb(qrImageUrl) : null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs fj-modal-backdrop"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[620px] max-h-[90vh] flex flex-col overflow-hidden rounded-xl border border-[#D4D4D8] bg-[#FFFFFF] text-[#18181B] shadow-2xl fj-modal-panel"
        style={{ fontFamily: "'Be Vietnam Pro', sans-serif" }}
      >
        <div className="flex items-start justify-between gap-3 px-6 pt-5 pb-3.5 border-b border-[#D4D4D8] shrink-0">
          <div>
            <h3 className="text-[19px] font-bold text-[#18181B] m-0">
              Thông tin chuyển khoản &amp; Ảnh STK
            </h3>
            <p className="text-[13px] text-[#52525B] mt-1 mb-0">
              Dùng chung cho Lớp học và Bộ đề. Kéo và phóng to ảnh để cắt gọn đúng vùng mã QR / STK.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-[#52525B] hover:text-[#18181B] cursor-pointer"
            aria-label="Đóng"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="flex flex-col flex-1 min-h-0">
          <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          {/* Khu vực tải & căn chỉnh ảnh QR / STK */}
          <div className="p-4 rounded-[8px] border border-[#D4D4D8] bg-[#FAFAFA] flex flex-col sm:flex-row gap-5 items-center sm:items-start">
            {/* Khung xem trước có thể kéo trực tiếp */}
            <div className="flex flex-col items-center shrink-0">
              <div
                style={{ width: stageW, height: stageH }}
                className="rounded-[8px] border border-[#18181B]/35 bg-white flex items-center justify-center overflow-hidden relative select-none"
              >
                {sourceImg ? (
                  <canvas
                    ref={previewCanvasRef}
                    style={{ width: stageW, height: stageH }}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
                    className={`block touch-none ${
                      isDragging ? 'cursor-grabbing' : 'cursor-grab'
                    }`}
                    title="Kéo để di chuyển vị trí ảnh STK"
                  />
                ) : (
                  <div className="text-center px-4 text-[#52525B]">
                    <QrCode className="w-8 h-8 mx-auto mb-1.5 opacity-55" />
                    <div className="text-[12.5px] leading-snug">
                      {isLoadingImg ? 'Đang nạp ảnh...' : 'Chưa có ảnh QR / STK'}
                    </div>
                  </div>
                )}
              </div>

              {sourceImg && (
                <div className="inline-flex items-center gap-1 text-[11.5px] text-[#52525B] mt-2">
                  <Move className="w-3 h-3" />
                  <span>Kéo ảnh để căn vị trí</span>
                </div>
              )}
            </div>

            {/* Thanh điều khiển tải lên & căn chỉnh */}
            <div className="flex-1 min-w-0 w-full space-y-3">
              <div>
                <div className="text-[13.5px] font-semibold text-[#18181B]">
                  Ảnh mã QR / Số tài khoản
                </div>
                <p className="text-[12.5px] text-[#52525B] mt-0.5 mb-0 leading-relaxed">
                  Khi lưu, ảnh được cắt theo khung bên trái và nén gọn về ≤ 640px (~25–50 KB), đủ sắc nét khi học sinh phóng to.
                </p>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="hidden"
              />

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isLoadingImg}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[7px] border-[1.5px] border-[#18181B] bg-[#FFFFFF] hover:bg-[#F4F4F5] text-[13px] font-semibold text-[#18181B] cursor-pointer disabled:opacity-50"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{isLoadingImg ? 'Đang nạp...' : sourceImg ? 'Đổi ảnh STK' : 'Tải ảnh STK lên'}</span>
                </button>

                {sourceImg && (
                  <button
                    type="button"
                    onClick={handleRemoveImage}
                    className="inline-flex items-center gap-1 text-[13px] text-[#52525B] hover:text-[#D32F2F] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Xóa ảnh</span>
                  </button>
                )}
              </div>

              {/* Bộ công cụ căn chỉnh khi đã có ảnh */}
              {sourceImg && (
                <div className="pt-3 border-t border-[#E4E4E7] space-y-3">
                  {/* Chọn tỉ lệ khung */}
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-[12.5px] font-semibold text-[#52525B]">Khung ảnh</span>
                    <div className="inline-flex rounded-[6px] border border-[#D4D4D8] overflow-hidden bg-[#FFFFFF]">
                      {(
                        [
                          { id: '1:1', label: 'Vuông 1:1' },
                          { id: '3:4', label: 'Dọc 3:4' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setAspect(opt.id);
                            setIsImageDirty(true);
                          }}
                          className={`px-2.5 py-1 text-[12px] font-semibold cursor-pointer transition-colors ${
                            aspect === opt.id
                              ? 'bg-[#18181B] text-[#FFFFFF]'
                              : 'text-[#52525B] hover:text-[#18181B]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Thanh trượt Phóng to / Thu nhỏ */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[12.5px]">
                      <span className="font-semibold text-[#52525B]">Thu phóng</span>
                      <span className="font-mono font-semibold text-[#18181B]">
                        {Math.round(transform.zoom * 100)}%
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleZoomChange(transform.zoom - 0.1)}
                        className="p-1 rounded border border-[#D4D4D8] bg-[#FFFFFF] hover:border-[#18181B] text-[#18181B] cursor-pointer"
                        title="Thu nhỏ"
                        aria-label="Thu nhỏ ảnh"
                      >
                        <ZoomOut className="w-3.5 h-3.5" />
                      </button>
                      <input
                        type="range"
                        min={0.6}
                        max={3}
                        step={0.05}
                        value={transform.zoom}
                        onChange={(e) => handleZoomChange(parseFloat(e.target.value))}
                        aria-label="Tỉ lệ thu phóng ảnh STK"
                        className="flex-1 accent-[#D32F2F] cursor-pointer"
                      />
                      <button
                        type="button"
                        onClick={() => handleZoomChange(transform.zoom + 0.1)}
                        className="p-1 rounded border border-[#D4D4D8] bg-[#FFFFFF] hover:border-[#18181B] text-[#18181B] cursor-pointer"
                        title="Phóng to"
                        aria-label="Phóng to ảnh"
                      >
                        <ZoomIn className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Nút Xoay 90° & Đặt lại */}
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={handleRotate}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[6px] border border-[#D4D4D8] bg-[#FFFFFF] hover:border-[#18181B] text-[12.5px] font-semibold text-[#18181B] cursor-pointer"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                      <span>Xoay 90°</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleResetCrop}
                      className="inline-flex items-center gap-1 text-[12.5px] text-[#52525B] hover:text-[#18181B] underline underline-offset-2 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Căn giữa lại</span>
                    </button>
                  </div>
                </div>
              )}

              {savedSizeKb !== null && (
                <div className="text-[12px] text-[#1B8A4B] font-mono">
                  Dung lượng ảnh hiện tại: ~{savedSizeKb} KB
                </div>
              )}
              {sourceImg && isImageDirty && (
                <div className="text-[12px] text-[#B35F00]">
                  Chưa lưu vùng căn chỉnh mới — bấm <b>Lưu thông tin thanh toán</b> bên dưới để cắt &amp; lưu.
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[13.5px] font-semibold text-[#18181B] mb-1.5">
                Ngân hàng *
              </label>
              <input
                type="text"
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                placeholder="VD: Techcombank, MBBank, Vietcombank..."
                className="w-full px-3 py-2 rounded-[8px] border border-[#D4D4D8] bg-[#FFFFFF] text-[14px] focus:outline-none focus:border-[#18181B]"
                required
              />
            </div>

            <div>
              <label className="block text-[13.5px] font-semibold text-[#18181B] mb-1.5">
                Số tài khoản *
              </label>
              <input
                type="text"
                value={bankAccountNumber}
                onChange={(e) => setBankAccountNumber(e.target.value)}
                placeholder="VD: 1903 8888 9999 01"
                className="w-full px-3 py-2 rounded-[8px] border border-[#D4D4D8] bg-[#FFFFFF] text-[14px] font-mono focus:outline-none focus:border-[#18181B]"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-[13.5px] font-semibold text-[#18181B] mb-1.5">
              Chủ tài khoản
            </label>
            <input
              type="text"
              value={accountHolder}
              onChange={(e) => setAccountHolder(e.target.value.toUpperCase())}
              placeholder="VD: LE DUY DUC MINH"
              className="w-full px-3 py-2 rounded-[8px] border border-[#D4D4D8] bg-[#FFFFFF] text-[14px] font-mono focus:outline-none focus:border-[#18181B]"
            />
          </div>

          <div>
            <label className="block text-[13.5px] font-semibold text-[#18181B] mb-1.5">
              Lưu ý cho học sinh khi chuyển khoản
            </label>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="VD: Ghi đúng nội dung chuyển khoản rồi bấm Gửi duyệt, thầy kiểm tra và mở khóa trong ngày."
              className="w-full p-3 rounded-[8px] border border-[#D4D4D8] bg-[#FFFFFF] text-[13.5px] focus:outline-none focus:border-[#18181B] resize-none"
            />
          </div>

          </div>

          <div className="flex items-center justify-end gap-3 px-6 py-3.5 border-t border-[#D4D4D8] bg-[#FAFAFA] shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-[14px] font-semibold text-[#52525B] hover:text-[#18181B] cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-[8px] bg-[#D32F2F] hover:bg-[#B71C1C] text-white text-[14px] font-semibold cursor-pointer"
            >
              Lưu thông tin thanh toán
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
