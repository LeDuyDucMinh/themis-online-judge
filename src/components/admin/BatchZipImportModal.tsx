import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useJudge } from '../../context/JudgeContext';
import {
  normalizeOwnerEmail,
  type Problem,
  type TestCase,
} from '../../types/judge';
import { apiService } from '../../services/apiService';
import {
  inspectBatchTestUpload,
  packThemisUploadToZipParts,
  type BatchScannedProblemItem,
} from '../../services/fileParserService';
import {
  X,
  FolderArchive,
  Upload,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  XCircle,
} from 'lucide-react';

interface BatchZipImportModalProps {
  onClose: () => void;
  initialTopicId?: string;
}

type RowStatus = 'idle' | 'running' | 'done' | 'error' | 'skipped';

interface BatchRow extends BatchScannedProblemItem {
  selected: boolean;
  code: string;
  /** 'auto' | 'create' | <existingProblemId> */
  actionMode: string;
  status: RowStatus;
  progressText?: string;
  errorMessage?: string;
}

const formatSizeMb = (bytes: number): string => {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
};

const parseDecimalInput = (raw: string): number => {
  const normalized = raw.replace(',', '.').trim();
  if (!normalized || normalized === '.' || normalized === '-') return NaN;
  const val = parseFloat(normalized);
  return Number.isFinite(val) ? val : NaN;
};

const distributePoints = (count: number, target: number): number[] => {
  if (count <= 0) return [];
  const safeTarget = target > 0 ? +target.toFixed(3) : 10;
  const pts = +(safeTarget / count).toFixed(3);
  return Array.from({ length: count }, (_, idx) =>
    idx === count - 1 ? +(safeTarget - pts * (count - 1)).toFixed(3) : pts
  );
};

export const BatchZipImportModal: React.FC<BatchZipImportModalProps> = ({
  onClose,
  initialTopicId,
}) => {
  const {
    problems,
    topics,
    adminEmail,
    refreshAllData,
    refreshProblemTestCounts,
    showToast,
  } = useJudge();

  const [targetTopicId, setTargetTopicId] = useState<string>(() => {
    if (initialTopicId && topics.some((t) => t.id === initialTopicId)) {
      return initialTopicId;
    }
    return topics[0]?.id || '';
  });
  const [defaultTimeLimit, setDefaultTimeLimit] = useState('1');
  const [defaultMemoryLimit, setDefaultMemoryLimit] = useState('1024');
  const [defaultTotalPoints, setDefaultTotalPoints] = useState('10');
  const [defaultDifficulty, setDefaultDifficulty] = useState('Trung bình');

  const [rows, setRows] = useState<BatchRow[]>([]);
  const [isScanning, setIsScanning] = useState(false);
  const [scanText, setScanText] = useState('');
  const [isDragOver, setIsDragOver] = useState(false);

  const [isRunning, setIsRunning] = useState(false);
  const [runSummary, setRunSummary] = useState<{
    done: number;
    failed: number;
    skipped: number;
  } | null>(null);
  const cancelRef = useRef(false);

  const folderInputRef = useRef<HTMLInputElement>(null);
  const filesInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (folderInputRef.current) {
      folderInputRef.current.setAttribute('webkitdirectory', '');
      folderInputRef.current.setAttribute('directory', '');
    }
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isRunning && !isScanning) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isRunning, isScanning, onClose]);

  const topicNameMap = useMemo(() => {
    const m = new Map<string, string>();
    topics.forEach((t) => m.set(t.id, t.name));
    return m;
  }, [topics]);

  const resolveRowTarget = (
    row: BatchRow
  ): {
    targetProblem: Problem | null;
    sameTopicMatches: Problem[];
    otherTopicMatches: Problem[];
  } => {
    const cleanCode = row.code.trim().toUpperCase().replace(/\s+/g, '_');
    const allMatches = cleanCode
      ? problems.filter((p) => (p.code || '').trim().toUpperCase() === cleanCode)
      : [];
    const sameTopicMatches = allMatches.filter(
      (p) => (p.topicId || '') === (targetTopicId || '')
    );
    const otherTopicMatches = allMatches.filter(
      (p) => (p.topicId || '') !== (targetTopicId || '')
    );

    if (row.actionMode === 'create') {
      return { targetProblem: null, sameTopicMatches, otherTopicMatches };
    }
    if (row.actionMode === 'auto') {
      return {
        targetProblem: sameTopicMatches[0] || null,
        sameTopicMatches,
        otherTopicMatches,
      };
    }
    const explicit = problems.find((p) => p.id === row.actionMode) || null;
    return { targetProblem: explicit, sameTopicMatches, otherTopicMatches };
  };

  const handleFilesSelected = async (files: FileList | File[]) => {
    if (!files || files.length === 0 || isRunning) return;
    setIsScanning(true);
    setRunSummary(null);
    setScanText('Đang quét danh sách file...');

    try {
      const parsedPts = parseDecimalInput(defaultTotalPoints);
      const safePts = Number.isFinite(parsedPts) && parsedPts > 0 ? parsedPts : 10;
      const scanned = await inspectBatchTestUpload(files, safePts, (done, total, currentName) => {
        setScanText(`Đang quét ${done}/${total}: ${currentName}`);
      });

      if (scanned.length === 0) {
        showToast(
          'Không tìm thấy bộ test',
          'Không tìm thấy file .zip hay thư mục bài con chứa file .INP/.OUT hợp lệ.',
          'warning'
        );
        return;
      }

      const nextRows: BatchRow[] = scanned.map((item) => ({
        ...item,
        selected: !item.error && Boolean(item.pkg) && item.pairCount > 0,
        code: item.suggestedCode,
        actionMode: 'auto',
        status: 'idle',
      }));
      setRows(nextRows);
      showToast(
        'Đã quét xong thư mục',
        `Tìm thấy ${nextRows.length} mục (${nextRows.filter((r) => r.selected).length} hợp lệ). Kiểm tra bảng xem trước rồi bấm "Bắt đầu nạp".`,
        'success'
      );
    } catch (err: unknown) {
      showToast(
        'Lỗi quét thư mục',
        (err as Error)?.message || 'Không thể đọc danh sách file đã chọn',
        'error'
      );
    } finally {
      setIsScanning(false);
      setScanText('');
    }
  };

  const summary = useMemo(() => {
    let createCount = 0;
    let updateCount = 0;
    let selectedCount = 0;
    let errorOrSkipCount = 0;
    let selectedBytes = 0;

    for (const r of rows) {
      if (!r.selected || !r.pkg || r.error) {
        errorOrSkipCount += 1;
        continue;
      }
      selectedCount += 1;
      selectedBytes += r.totalBytes;
      const { targetProblem } = resolveRowTarget(r);
      if (targetProblem) updateCount += 1;
      else createCount += 1;
    }

    return {
      total: rows.length,
      selectedCount,
      createCount,
      updateCount,
      errorOrSkipCount,
      selectedBytes,
    };
  }, [rows, problems, targetTopicId]);

  const allValidSelected = useMemo(() => {
    const valid = rows.filter((r) => r.pkg && !r.error);
    return valid.length > 0 && valid.every((r) => r.selected);
  }, [rows]);

  const toggleAllValid = () => {
    const nextVal = !allValidSelected;
    setRows((prev) =>
      prev.map((r) => (r.pkg && !r.error ? { ...r, selected: nextVal } : r))
    );
  };

  const updateRow = (key: string, patch: Partial<BatchRow>) => {
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  };

  const handleStartUpload = async () => {
    if (isRunning || summary.selectedCount === 0) return;

    const tl = parseDecimalInput(defaultTimeLimit);
    const safeTimeLimit = Number.isFinite(tl) && tl > 0 ? tl : 1;
    const ml = parseInt(defaultMemoryLimit, 10);
    const safeMemoryLimit = Number.isFinite(ml) && ml > 0 ? ml : 1024;
    const pts = parseDecimalInput(defaultTotalPoints);
    const safeTotalPoints = Number.isFinite(pts) && pts > 0 ? +pts.toFixed(3) : 10;
    const ownerEmail = normalizeOwnerEmail(adminEmail || 'leduyducminh@gmail.com');

    cancelRef.current = false;
    setIsRunning(true);
    setRunSummary(null);

    let doneCount = 0;
    let failedCount = 0;
    let skippedCount = 0;

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      if (!row.selected || !row.pkg || row.error) {
        continue;
      }
      if (cancelRef.current) {
        skippedCount += 1;
        updateRow(row.key, { status: 'skipped', progressText: 'Đã dừng theo yêu cầu' });
        continue;
      }

      const cleanCode = row.code.trim().toUpperCase().replace(/\s+/g, '_');
      if (!cleanCode) {
        failedCount += 1;
        updateRow(row.key, { status: 'error', errorMessage: 'Mã bài không được để trống' });
        continue;
      }

      const { targetProblem } = resolveRowTarget({ ...row, code: cleanCode });
      const targetPoints = targetProblem ? (Number(targetProblem.totalPoints) || 10) : safeTotalPoints;

      updateRow(row.key, {
        status: 'running',
        code: cleanCode,
        errorMessage: undefined,
        progressText: 'Đang chuẩn bị gói .zip...',
      });

      try {
        // 1. Đóng gói (hoặc giữ nguyên đường siêu tốc <= 48 MB / tự chia nhỏ nếu > 48 MB)
        const parts = await packThemisUploadToZipParts(
          row.pkg,
          row.pkg.pairs,
          (label) => {
            updateRow(row.key, { progressText: label });
          }
        );

        // 2. Tạo bài mới nếu chưa có bài đích
        let targetProblemId = targetProblem?.id || '';
        if (!targetProblem) {
          const newProblem: Problem = {
            id: `prob_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
            code: cleanCode,
            title: cleanCode,
            classId: 'NONE',
            topicId: targetTopicId,
            teacherId: ownerEmail,
            author: ownerEmail,
            difficulty: defaultDifficulty || 'Trung bình',
            timeLimit: safeTimeLimit,
            memoryLimit: safeMemoryLimit,
            totalPoints: safeTotalPoints,
            description: '',
            inputFormat: '',
            outputFormat: '',
            constraints: '',
            samples: [],
            testCases: [],
            videoConfig: { enabled: false, type: 'youtube', url: '', unlockRule: 'always' },
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          };
          updateRow(row.key, { progressText: 'Đang tạo bài mới trong DB...' });
          await apiService.saveProblem(newProblem);
          targetProblemId = newProblem.id;
        }

        // 3. Tải từng gói .zip lên Supabase Storage
        const uploadVersion = Date.now();
        const uploadedObjectPaths: string[] = [];
        const pairToPointerBase = new Map<typeof row.pkg.pairs[number], string>();

        for (let partIdx = 0; partIdx < parts.length; partIdx++) {
          const part = parts[partIdx];
          const partMb = formatSizeMb(part.blob.size);
          const prefix =
            parts.length > 1
              ? `Tải gói ${partIdx + 1}/${parts.length} (${partMb})`
              : `Tải .zip (${partMb})`;
          const uploaded = await apiService.uploadTestCasesZip(
            targetProblemId,
            part.blob,
            (pct) => {
              updateRow(row.key, { progressText: `${prefix}: ${pct}%` });
            },
            {
              version: uploadVersion,
              partIndex: parts.length > 1 ? partIdx + 1 : undefined,
              skipCleanup: true,
            }
          );
          uploadedObjectPaths.push(uploaded.objectPath);
          const pointerBase = `__STORAGE_ZIP__:${uploaded.bucket}/${uploaded.objectPath}?v=${uploaded.version}`;
          for (const p of part.pairs) {
            pairToPointerBase.set(p, pointerBase);
          }
        }

        // 4. Dọn file .zip phiên bản cũ để tiết kiệm dung lượng Storage 1 GB
        void apiService.cleanupOldTestCasesZips(targetProblemId, uploadedObjectPaths);

        // 5. Lưu pointer metadata gọn nhẹ (~90 bytes/test) vào bảng test_cases
        const ptsList = distributePoints(row.pkg.pairs.length, targetPoints);
        const pointerTests: TestCase[] = row.pkg.pairs.map((p, idx) => {
          const pointerBase = pairToPointerBase.get(p) || '';
          return {
            id: `${targetProblemId}_tc_${idx + 1}`,
            name: p.name,
            input: `${pointerBase}#${p.inputEntryName}`,
            expectedOutput: `${pointerBase}#${p.outputEntryName}`,
            points: ptsList[idx],
            isHidden: p.isHidden,
          };
        });

        updateRow(row.key, { progressText: 'Đang lưu danh sách test...' });
        await apiService.saveTestCases(targetProblemId, pointerTests);

        doneCount += 1;
        updateRow(row.key, {
          status: 'done',
          progressText: targetProblem
            ? `Đã cập nhật ${pointerTests.length} test`
            : `Đã tạo mới + ${pointerTests.length} test`,
        });
      } catch (err: unknown) {
        failedCount += 1;
        updateRow(row.key, {
          status: 'error',
          errorMessage: (err as Error)?.message || 'Lỗi nạp bài',
          progressText: undefined,
        });
      }
    }

    setIsRunning(false);
    setRunSummary({ done: doneCount, failed: failedCount, skipped: skippedCount });

    if (doneCount > 0) {
      await Promise.all([
        refreshAllData().catch(() => {}),
        refreshProblemTestCounts(true).catch(() => {}),
      ]);
      showToast(
        'Hoàn tất nạp test hàng loạt',
        `Thành công ${doneCount} bài${failedCount > 0 ? `, lỗi ${failedCount} bài` : ''}${skippedCount > 0 ? `, đã dừng ${skippedCount} bài` : ''}.`,
        failedCount > 0 ? 'warning' : 'success'
      );
    } else if (failedCount > 0) {
      showToast('Nạp hàng loạt thất bại', `Có ${failedCount} bài bị lỗi. Xem chi tiết từng dòng.`, 'error');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
      style={{ fontFamily: "'Be Vietnam Pro', sans-serif" }}
    >
      <div className="bg-[#FFFDF8] border border-[#D4D4D8] rounded-xl max-w-6xl w-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden text-[#18181B]">
        {/* Header */}
        <div className="shrink-0 px-6 py-4 border-b border-[#D4D4D8] bg-[#FFFFFF] flex items-start justify-between gap-4">
          <div>
            <h2 className="text-[20px] font-bold text-[#18181B]">
              Nạp bộ test hàng loạt (.zip)
            </h2>
            <p className="text-[13px] text-[#52525B] mt-1">
              Chọn cả thư mục chứa nhiều file <b className="font-mono">.zip</b> (tên file làm Mã bài). Trùng mã trong <b>cùng chủ đề</b> sẽ cập nhật test; khác chủ đề sẽ tạo bài mới và phân biệt theo tên chủ đề.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isRunning || isScanning}
            className="p-1.5 rounded-lg text-[#52525B] hover:text-[#18181B] hover:bg-[#F4F0E8] disabled:opacity-40 cursor-pointer"
            aria-label="Đóng"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {/* Khu chọn file / thư mục */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragOver(true);
            }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragOver(false);
              if (e.dataTransfer.files?.length) {
                void handleFilesSelected(e.dataTransfer.files);
              }
            }}
            className={`border border-dashed rounded-lg p-5 transition-colors flex flex-wrap items-center justify-between gap-4 ${
              isDragOver
                ? 'border-[#D32F2F] bg-[#FDECEC]/60'
                : 'border-[#A1A1AA] bg-[#FFFFFF]'
            }`}
          >
            <div className="flex items-start gap-3 min-w-[260px]">
              <FolderArchive className="w-6 h-6 text-[#D32F2F] shrink-0 mt-0.5" />
              <div className="text-[13.5px]">
                <div className="font-semibold text-[#18181B]">
                  Kéo thả nhiều file .zip vào đây hoặc chọn từ máy tính
                </div>
                <div className="text-[12.5px] text-[#52525B] mt-0.5">
                  Hỗ trợ cả thư mục chứa nhiều <code className="font-mono">BAI1.zip, TONG.zip...</code> hoặc thư mục chứa nhiều thư mục bài con.
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <input
                ref={folderInputRef}
                type="file"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) void handleFilesSelected(e.target.files);
                  e.target.value = '';
                }}
              />
              <input
                ref={filesInputRef}
                type="file"
                accept=".zip"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) void handleFilesSelected(e.target.files);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                disabled={isScanning || isRunning}
                onClick={() => folderInputRef.current?.click()}
                className="px-3.5 py-2 rounded-[8px] border border-[#18181B] bg-[#FFFFFF] hover:bg-[#F4F0E8] text-[13.5px] font-semibold text-[#18181B] inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                <FolderArchive className="w-4 h-4" />
                Chọn thư mục
              </button>
              <button
                type="button"
                disabled={isScanning || isRunning}
                onClick={() => filesInputRef.current?.click()}
                className="px-3.5 py-2 rounded-[8px] border border-[#D4D4D8] bg-[#FFFFFF] hover:border-[#18181B] text-[13.5px] font-medium text-[#18181B] inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                Chọn nhiều file .zip
              </button>
            </div>
          </div>

          {/* Cấu hình mặc định cho bài tạo mới */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 bg-[#F4F0E8] border border-[#D4D4D8] rounded-lg p-3.5">
            <div className="lg:col-span-2">
              <label className="block text-[12px] font-semibold text-[#52525B] mb-1">
                Chủ đề đích (để khớp mã & gán cho bài mới)
              </label>
              <select
                value={targetTopicId}
                onChange={(e) => setTargetTopicId(e.target.value)}
                disabled={isRunning}
                className="w-full px-3 py-2 rounded-[6px] border border-[#D4D4D8] bg-[#FFFFFF] text-[13.5px] text-[#18181B] focus:outline-none focus:border-[#18181B]"
              >
                <option value="">Chưa gắn chủ đề</option>
                {topics.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[12px] font-semibold text-[#52525B] mb-1">
                Time (giây) · Bài mới
              </label>
              <input
                type="text"
                value={defaultTimeLimit}
                onChange={(e) => setDefaultTimeLimit(e.target.value)}
                disabled={isRunning}
                className="w-full px-3 py-2 rounded-[6px] border border-[#D4D4D8] bg-[#FFFFFF] text-[13.5px] font-mono"
              />
            </div>

            <div>
              <label className="block text-[12px] font-semibold text-[#52525B] mb-1">
                Memory (MB) · Bài mới
              </label>
              <input
                type="text"
                value={defaultMemoryLimit}
                onChange={(e) => setDefaultMemoryLimit(e.target.value)}
                disabled={isRunning}
                className="w-full px-3 py-2 rounded-[6px] border border-[#D4D4D8] bg-[#FFFFFF] text-[13.5px] font-mono"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[12px] font-semibold text-[#52525B] mb-1">
                  Tổng điểm
                </label>
                <input
                  type="text"
                  value={defaultTotalPoints}
                  onChange={(e) => setDefaultTotalPoints(e.target.value)}
                  disabled={isRunning}
                  className="w-full px-2.5 py-2 rounded-[6px] border border-[#D4D4D8] bg-[#FFFFFF] text-[13.5px] font-mono"
                />
              </div>
              <div>
                <label className="block text-[12px] font-semibold text-[#52525B] mb-1">
                  Độ khó
                </label>
                <select
                  value={defaultDifficulty}
                  onChange={(e) => setDefaultDifficulty(e.target.value)}
                  disabled={isRunning}
                  className="w-full px-2 py-2 rounded-[6px] border border-[#D4D4D8] bg-[#FFFFFF] text-[13px]"
                >
                  <option value="Dễ">Dễ</option>
                  <option value="Trung bình">Trung bình</option>
                  <option value="Khó">Khó</option>
                  <option value="Nâng cao">Nâng cao</option>
                </select>
              </div>
            </div>
          </div>

          {isScanning && (
            <div className="flex items-center gap-2.5 text-[13.5px] text-[#52525B] py-4 justify-center">
              <Loader2 className="w-4 h-4 animate-spin text-[#D32F2F]" />
              <span>{scanText || 'Đang quét danh sách file...'}</span>
            </div>
          )}

          {/* Cảnh báo dung lượng Storage khi lô quá lớn */}
          {summary.selectedBytes > 200 * 1024 * 1024 && (
            <div className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-lg border border-amber-300 bg-amber-50 text-[13px] text-amber-950">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                Tổng dung lượng đã chọn khoảng <b>{formatSizeMb(summary.selectedBytes)}</b>. Lưu ý gói Supabase Free có giới hạn <b>1 GB File Storage</b>.
              </span>
            </div>
          )}

          {/* Bảng xem trước */}
          {!isScanning && rows.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-[#52525B]">
                <div>
                  Tổng <b className="font-mono text-[#18181B]">{summary.total}</b> file ·{' '}
                  <b className="font-mono text-[#1B8A4B]">{summary.createCount}</b> tạo mới ·{' '}
                  <b className="font-mono text-[#18181B]">{summary.updateCount}</b> cập nhật test ·{' '}
                  <b className="font-mono text-[#B35F00]">{summary.errorOrSkipCount}</b> lỗi/bỏ qua
                  {summary.selectedBytes > 0 && (
                    <>
                      {' '}· <span className="font-mono">{formatSizeMb(summary.selectedBytes)}</span>
                    </>
                  )}
                </div>
                {runSummary && (
                  <div className="font-semibold text-[#1B8A4B]">
                    Xong: {runSummary.done} thành công
                    {runSummary.failed > 0 ? ` · ${runSummary.failed} lỗi` : ''}
                    {runSummary.skipped > 0 ? ` · ${runSummary.skipped} đã dừng` : ''}
                  </div>
                )}
              </div>

              <div className="overflow-x-auto border-t-2 border-[#18181B] border-b border-b-[#D4D4D8] bg-[#FFFFFF]">
                <table className="w-full text-left border-collapse text-[13px] min-w-[780px]">
                  <thead>
                    <tr className="border-b border-[#D4D4D8] text-[12px] text-[#52525B] bg-[#FFFDF8]">
                      <th className="py-2.5 px-3 w-10">
                        <input
                          type="checkbox"
                          checked={allValidSelected}
                          onChange={toggleAllValid}
                          disabled={isRunning}
                          aria-label="Chọn tất cả"
                        />
                      </th>
                      <th className="py-2.5 px-2">File nguồn</th>
                      <th className="py-2.5 px-2 w-[180px]">Mã bài</th>
                      <th className="py-2.5 px-2 w-[110px]">Test / Dung lượng</th>
                      <th className="py-2.5 px-2 w-[250px]">Hành động</th>
                      <th className="py-2.5 px-3 w-[190px]">Trạng thái</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E4E4E7]">
                    {rows.map((row) => {
                      const { targetProblem, sameTopicMatches, otherTopicMatches } =
                        resolveRowTarget(row);
                      const disabledRow = isRunning || Boolean(row.error) || !row.pkg;

                      return (
                        <tr
                          key={row.key}
                          className={row.selected ? 'bg-[#FFFFFF]' : 'bg-[#FAFAFA] opacity-75'}
                        >
                          <td className="py-2.5 px-3 align-top">
                            <input
                              type="checkbox"
                              checked={row.selected}
                              disabled={disabledRow}
                              onChange={(e) =>
                                updateRow(row.key, { selected: e.target.checked })
                              }
                            />
                          </td>

                          <td className="py-2.5 px-2 align-top">
                            <div className="font-mono text-[12.5px] text-[#18181B] break-all">
                              {row.sourceName}
                            </div>
                            {row.error && (
                              <div className="text-[11.5px] text-[#D32F2F] mt-0.5">
                                {row.error}
                              </div>
                            )}
                            {row.warnings.length > 0 && (
                              <div className="text-[11.5px] text-[#B35F00] mt-0.5">
                                {row.warnings.join(' ')}
                              </div>
                            )}
                          </td>

                          <td className="py-2.5 px-2 align-top">
                            <input
                              type="text"
                              value={row.code}
                              disabled={disabledRow}
                              onChange={(e) =>
                                updateRow(row.key, { code: e.target.value })
                              }
                              onBlur={(e) =>
                                updateRow(row.key, {
                                  code: e.target.value.trim().toUpperCase().replace(/\s+/g, '_'),
                                })
                              }
                              className="w-full px-2.5 py-1 rounded border border-[#D4D4D8] font-mono font-bold text-[12.5px] text-[#18181B] bg-[#FFFFFF] focus:outline-none focus:border-[#18181B] disabled:bg-[#F4F4F5]"
                            />
                            {otherTopicMatches.length > 0 && sameTopicMatches.length === 0 && (
                              <div className="text-[11px] text-[#52525B] mt-1 leading-snug">
                                Có cùng mã ở{' '}
                                <b>
                                  {otherTopicMatches
                                    .map((p) => (p.topicId ? topicNameMap.get(p.topicId) || 'Chủ đề khác' : 'Chưa gắn chủ đề'))
                                    .join(', ')}
                                </b>{' '}
                                → sẽ tạo bài mới
                              </div>
                            )}
                          </td>

                          <td className="py-2.5 px-2 align-top font-mono whitespace-nowrap">
                            {row.pairCount > 0 ? (
                              <>
                                <div className="font-semibold text-[#1B8A4B]">
                                  {row.pairCount} test
                                </div>
                                <div className="text-[11.5px] text-[#52525B]">
                                  {formatSizeMb(row.totalBytes)}
                                </div>
                              </>
                            ) : (
                              <span className="text-[#D32F2F]">—</span>
                            )}
                          </td>

                          <td className="py-2.5 px-2 align-top">
                            <select
                              value={row.actionMode}
                              disabled={disabledRow}
                              onChange={(e) =>
                                updateRow(row.key, { actionMode: e.target.value })
                              }
                              className="w-full px-2 py-1 rounded border border-[#D4D4D8] text-[12.5px] bg-[#FFFFFF] text-[#18181B]"
                            >
                              <option value="auto">
                                Tự động ({targetProblem && row.actionMode === 'auto' ? 'Cập nhật test bài cùng chủ đề' : 'Tạo bài mới'})
                              </option>
                              <option value="create">Luôn tạo bài mới</option>
                              {sameTopicMatches.map((p) => (
                                <option key={p.id} value={p.id}>
                                  Cập nhật: {p.code} ({p.topicId ? topicNameMap.get(p.topicId) : 'Chưa gắn chủ đề'})
                                </option>
                              ))}
                              {otherTopicMatches.map((p) => (
                                <option key={p.id} value={p.id}>
                                  Ghi đè bài khác CĐ: {p.code} ({p.topicId ? topicNameMap.get(p.topicId) : 'Chưa gắn chủ đề'})
                                </option>
                              ))}
                            </select>
                            <div className="text-[11px] mt-1">
                              {targetProblem ? (
                                <span className="text-[#18181B]">
                                  Đích: <b>Cập nhật test</b> (giữ nguyên đề & lớp)
                                </span>
                              ) : (
                                <span className="text-[#1B8A4B]">
                                  Đích: <b>Tạo bài mới</b> + nạp test
                                </span>
                              )}
                            </div>
                          </td>

                          <td className="py-2.5 px-3 align-top text-[12px]">
                            {row.status === 'idle' && (
                              <span className="text-[#71717A]">
                                {row.error ? 'Bỏ qua (lỗi file)' : row.selected ? 'Chờ nạp' : 'Đã bỏ chọn'}
                              </span>
                            )}
                            {row.status === 'running' && (
                              <span className="text-[#18181B] inline-flex items-start gap-1.5">
                                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D32F2F] shrink-0 mt-0.5" />
                                <span>{row.progressText || 'Đang nạp...'}</span>
                              </span>
                            )}
                            {row.status === 'done' && (
                              <span className="text-[#1B8A4B] font-semibold inline-flex items-start gap-1">
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                <span>{row.progressText || 'Hoàn tất'}</span>
                              </span>
                            )}
                            {row.status === 'error' && (
                              <span className="text-[#D32F2F] inline-flex items-start gap-1">
                                <XCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                <span>{row.errorMessage || 'Lỗi nạp bài'}</span>
                              </span>
                            )}
                            {row.status === 'skipped' && (
                              <span className="text-[#B35F00]">
                                {row.progressText || 'Đã bỏ qua'}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="shrink-0 px-6 py-3.5 border-t border-[#D4D4D8] bg-[#FFFFFF] flex flex-wrap items-center justify-between gap-3">
          <div className="text-[12.5px] text-[#52525B]">
            File <code className="font-mono">.zip</code> được tải trực tiếp lên Supabase Storage theo chuẩn Hybrid VNOI.
          </div>

          <div className="flex items-center gap-2.5">
            {isRunning && (
              <button
                type="button"
                onClick={() => {
                  cancelRef.current = true;
                }}
                className="px-4 py-2 rounded-[8px] border border-[#D32F2F] text-[#D32F2F] hover:bg-[#FDECEC] text-[13.5px] font-semibold cursor-pointer"
              >
                Dừng sau bài hiện tại
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              disabled={isRunning || isScanning}
              className="px-4 py-2 rounded-[8px] border border-[#D4D4D8] text-[#18181B] hover:bg-[#F4F0E8] text-[13.5px] font-medium disabled:opacity-50 cursor-pointer"
            >
              {runSummary ? 'Đóng' : 'Hủy'}
            </button>
            <button
              type="button"
              onClick={() => void handleStartUpload()}
              disabled={isRunning || isScanning || summary.selectedCount === 0}
              className="px-5 py-2 rounded-[8px] bg-[#D32F2F] hover:bg-[#B71C1C] text-white text-[13.5px] font-semibold disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
            >
              {isRunning && <Loader2 className="w-4 h-4 animate-spin" />}
              Bắt đầu nạp ({summary.selectedCount} bài)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
