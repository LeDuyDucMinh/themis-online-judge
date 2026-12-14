import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useJudge } from '../../context/JudgeContext';
import {
  getMockExamWindowState,
  matchSubmissionFolderFiles,
  normalizeProblemCode,
  type MockExamAttempt,
  type MockExamAttemptFileMeta,
  type ParsedMockSubmissionFolder,
  type StudentMockExamItem,
} from '../../types/mockExam';
import { mockExamService } from '../../services/mockExamService';
import {
  Clock,
  FileText,
  FolderOpen,
  CheckCircle2,
  AlertTriangle,
  Lock,
  ExternalLink,
  Download,
  RefreshCw,
  Send,
  ShieldCheck,
  ArrowLeft,
  UserCheck,
  XCircle,
} from 'lucide-react';

interface FsFileHandle {
  kind: 'file';
  name: string;
  getFile: () => Promise<File>;
}

interface FsDirectoryHandle {
  kind: 'directory';
  name: string;
  values: () => AsyncIterable<FsFileHandle | FsDirectoryHandle>;
}

type WindowWithDirPicker = Window & {
  showDirectoryPicker?: (options?: { mode?: 'read' | 'readwrite' }) => Promise<FsDirectoryHandle>;
};

const MAX_READ_FILE_BYTES = 300 * 1024;
const SKIP_SCAN_DIRS = new Set(['__MACOSX', '.git', '.svn', '.vscode', '.idea', 'node_modules']);

async function collectFilesFromDirHandle(
  dirHandle: FsDirectoryHandle,
  prefix: string,
  depth = 0
): Promise<Array<{ relativePath: string; name: string; size: number; content: string }>> {
  if (depth > 3) return [];
  const results: Array<{ relativePath: string; name: string; size: number; content: string }> = [];

  for await (const entry of dirHandle.values()) {
    if (entry.kind === 'directory') {
      if (SKIP_SCAN_DIRS.has(entry.name)) continue;
      const sub = await collectFilesFromDirHandle(entry, `${prefix}/${entry.name}`, depth + 1);
      results.push(...sub);
    } else if (entry.kind === 'file') {
      const file = await entry.getFile();
      if (file.size > MAX_READ_FILE_BYTES) {
        results.push({
          relativePath: `${prefix}/${entry.name}`,
          name: entry.name,
          size: file.size,
          content: '',
        });
        continue;
      }
      const content = await file.text();
      results.push({
        relativePath: `${prefix}/${entry.name}`,
        name: entry.name,
        size: file.size,
        content,
      });
    }
  }
  return results;
}

async function collectFilesFromFileList(
  fileList: FileList
): Promise<{
  folderName: string;
  files: Array<{ relativePath: string; name: string; size: number; content: string }>;
}> {
  const arr = Array.from(fileList);
  let folderName = '';
  const files: Array<{ relativePath: string; name: string; size: number; content: string }> = [];

  for (const file of arr) {
    const rel = String((file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name).replace(/\\/g, '/');
    const parts = rel.split('/').filter(Boolean);
    if (!folderName && parts.length >= 2) {
      folderName = parts[0];
    }
    const content = file.size <= MAX_READ_FILE_BYTES ? await file.text() : '';
    files.push({
      relativePath: rel,
      name: file.name,
      size: file.size,
      content,
    });
  }

  return { folderName, files };
}

function formatCountdownMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatVnDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '—';
  return new Date(ms).toLocaleString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatBytes(bytes?: number): string {
  const n = Number(bytes) || 0;
  if (n >= 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${n} B`;
}

export const StudentMockExamView: React.FC = () => {
  const {
    currentStudent,
    studentClasses,
    setAuthModalTab,
    setIsAuthModalOpen,
    showToast,
  } = useJudge();

  const [exams, setExams] = useState<StudentMockExamItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Neo thời gian chuẩn server bằng performance.now()
  const serverAnchorRef = useRef<{ serverMs: number; perfMs: number }>({
    serverMs: Date.now(),
    perfMs: typeof performance !== 'undefined' ? performance.now() : 0,
  });
  const getLiveServerNowMs = useCallback(() => {
    const perfNow = typeof performance !== 'undefined' ? performance.now() : 0;
    return serverAnchorRef.current.serverMs + Math.max(0, perfNow - serverAnchorRef.current.perfMs);
  }, []);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Kỳ thi đang vào phòng thi
  const [activeExamId, setActiveExamId] = useState<string | null>(null);
  const [isStartingExamId, setIsStartingExamId] = useState<string | null>(null);

  // Thư mục SBD0x đã chọn
  const dirHandleRef = useRef<FsDirectoryHandle | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const [parsedFolder, setParsedFolder] = useState<ParsedMockSubmissionFolder | null>(null);
  const [isReadingFolder, setIsReadingFolder] = useState(false);
  const [lastScannedAt, setLastScannedAt] = useState<number | null>(null);

  // Trạng thái nộp bài & hộp xác nhận
  const [isConfirmSubmitOpen, setIsConfirmSubmitOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const autoSubmitFiredRef = useRef<Set<string>>(new Set());

  const supportsDirectoryPicker =
    typeof window !== 'undefined' &&
    typeof (window as WindowWithDirPicker).showDirectoryPicker === 'function';

  useEffect(() => {
    if (folderInputRef.current) {
      folderInputRef.current.setAttribute('webkitdirectory', '');
      folderInputRef.current.setAttribute('directory', '');
    }
  }, [activeExamId]);

  const syncAnchor = useCallback((serverMs: number) => {
    serverAnchorRef.current = {
      serverMs,
      perfMs: typeof performance !== 'undefined' ? performance.now() : 0,
    };
    setNowMs(serverMs);
  }, []);

  const loadExams = useCallback(async () => {
    if (!currentStudent) {
      setExams([]);
      return;
    }
    setIsLoading(true);
    setLoadError(null);
    try {
      const res = await mockExamService.fetchStudentMockExams();
      syncAnchor(res.serverNowMs);
      setExams(res.exams);
    } catch (err: unknown) {
      setLoadError((err as Error)?.message || 'Không tải được danh sách kỳ thi thử');
    } finally {
      setIsLoading(false);
    }
  }, [currentStudent, syncAnchor]);

  useEffect(() => {
    void loadExams();
  }, [loadExams]);

  // Tick đồng hồ chuẩn mỗi giây
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(getLiveServerNowMs());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [getLiveServerNowMs]);

  // Đồng bộ lại giờ server khi học sinh quay lại tab
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && currentStudent) {
        void loadExams();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [currentStudent, loadExams]);

  // Lọc theo lớp học của học sinh
  const visibleExams = useMemo(() => {
    const myClassIds = new Set(studentClasses.map((c) => c.id));
    return exams.filter((ex) => {
      const aud = ex.audienceClassIds || [];
      if (aud.length === 0 || aud.includes('ALL')) return true;
      return aud.some((cid) => myClassIds.has(cid));
    });
  }, [exams, studentClasses]);

  const activeExam = useMemo(
    () => (activeExamId ? visibleExams.find((e) => e.id === activeExamId) || null : null),
    [activeExamId, visibleExams]
  );

  // Nếu đang mở màn hình chờ mà đến đúng giờ mở đề và chưa có pdfUrl -> tự fetch lại để lấy pdfUrl & roster
  const hasMissingPdfAtOpen = useMemo(
    () =>
      visibleExams.some((ex) => {
        const win = getMockExamWindowState(ex, ex.attempt, nowMs);
        return (win.phase === 'OPEN' || win.phase === 'IN_PROGRESS') && !ex.pdfUrl;
      }),
    [visibleExams, nowMs]
  );

  useEffect(() => {
    if (!hasMissingPdfAtOpen) return;
    void loadExams();
  }, [hasMissingPdfAtOpen, loadExams]);

  const handleEnterExam = async (exam: StudentMockExamItem) => {
    setIsStartingExamId(exam.id);
    try {
      const res = await mockExamService.startStudentMockExam(exam.id);
      syncAnchor(res.serverNowMs);
      setExams((prev) =>
        prev.map((item) =>
          item.id === exam.id
            ? {
                ...item,
                pdfUrl: res.pdfUrl ?? item.pdfUrl,
                pdfName: res.pdfName ?? item.pdfName,
                roster: res.roster.length > 0 ? res.roster : item.roster,
                attempt: res.attempt,
              }
            : item
        )
      );
      setActiveExamId(exam.id);
      setParsedFolder(null);
      dirHandleRef.current = null;
      setLastScannedAt(null);
    } catch (err: unknown) {
      showToast('Không thể vào thi', (err as Error)?.message || 'Vui lòng thử lại', 'error');
      void loadExams();
    } finally {
      setIsStartingExamId(null);
    }
  };

  const applyParsedFolder = useCallback(
    (
      exam: StudentMockExamItem,
      folderName: string,
      files: Array<{ relativePath: string; name: string; size: number; content: string }>
    ): ParsedMockSubmissionFolder => {
      const parsed = matchSubmissionFolderFiles(
        folderName,
        files,
        exam.problemsConfig,
        exam.roster || []
      );
      setParsedFolder(parsed);
      setLastScannedAt(Date.now());
      return parsed;
    },
    []
  );

  const handlePickDirectoryNative = async () => {
    if (!activeExam) return;
    const picker = (window as WindowWithDirPicker).showDirectoryPicker;
    if (!picker) return;
    try {
      setIsReadingFolder(true);
      const handle = await picker({ mode: 'read' });
      dirHandleRef.current = handle;
      const files = await collectFilesFromDirHandle(handle, handle.name);
      const parsed = applyParsedFolder(activeExam, handle.name, files);
      if (parsed.matchedStudent) {
        showToast(
          `Đã nhận diện ${parsed.matchedStudent.sbd}`,
          `Thí sinh: ${parsed.matchedStudent.fullName} · Tìm thấy ${parsed.matchedFiles.length}/${activeExam.problemsConfig.length} bài.`,
          'success'
        );
      } else {
        showToast('Tên thư mục chưa khớp SBD', parsed.errorMessage || 'Vui lòng kiểm tra lại tên thư mục.', 'warning');
      }
    } catch (err: unknown) {
      if ((err as { name?: string })?.name !== 'AbortError') {
        showToast('Không đọc được thư mục', (err as Error)?.message || 'Vui lòng thử lại hoặc dùng nút chọn dự phòng.', 'error');
      }
    } finally {
      setIsReadingFolder(false);
    }
  };

  const handleRescanDirectoryHandle = useCallback(async (): Promise<ParsedMockSubmissionFolder | null> => {
    if (!activeExam || !dirHandleRef.current) return null;
    try {
      setIsReadingFolder(true);
      const handle = dirHandleRef.current;
      const files = await collectFilesFromDirHandle(handle, handle.name);
      return applyParsedFolder(activeExam, handle.name, files);
    } catch {
      return null;
    } finally {
      setIsReadingFolder(false);
    }
  }, [activeExam, applyParsedFolder]);

  const handleFallbackFolderSelected = async (fileList: FileList | null) => {
    if (!activeExam || !fileList || fileList.length === 0) return;
    setIsReadingFolder(true);
    try {
      dirHandleRef.current = null;
      const { folderName, files } = await collectFilesFromFileList(fileList);
      const parsed = applyParsedFolder(activeExam, folderName, files);
      if (parsed.matchedStudent) {
        showToast(
          `Đã nhận diện ${parsed.matchedStudent.sbd}`,
          `Thí sinh: ${parsed.matchedStudent.fullName} · Tìm thấy ${parsed.matchedFiles.length}/${activeExam.problemsConfig.length} bài.`,
          'success'
        );
      } else {
        showToast('Tên thư mục chưa khớp SBD', parsed.errorMessage || 'Vui lòng kiểm tra lại tên thư mục.', 'warning');
      }
    } catch (err: unknown) {
      showToast('Lỗi đọc thư mục', (err as Error)?.message || 'Không thể đọc các file trong thư mục', 'error');
    } finally {
      setIsReadingFolder(false);
    }
  };

  const performSubmit = useCallback(
    async (exam: StudentMockExamItem, autoSubmitted: boolean) => {
      if (isSubmitting) return;
      setIsSubmitting(true);
      try {
        let folderData = parsedFolder;
        // Nếu dùng DirectoryHandle (Chrome/Edge) -> luôn đọc lại bản file mới nhất trên ổ cứng trước khi nộp!
        if (dirHandleRef.current) {
          const fresh = await handleRescanDirectoryHandle();
          if (fresh) folderData = fresh;
        }

        const validSbd = folderData?.matchedStudent?.sbd || '';
        if (!autoSubmitted && !validSbd) {
          showToast(
            'Chưa hợp lệ để nộp bài',
            folderData?.errorMessage || 'Vui lòng chọn thư mục mang tên SBD trong danh sách thi trước khi nộp.',
            'error'
          );
          setIsSubmitting(false);
          return;
        }

        const payloadFiles = validSbd
          ? (folderData?.matchedFiles || []).map((f) => ({
              problemCode: f.problemCode,
              fileName: f.fileName,
              language: f.language,
              size: f.size,
              sourceCode: f.sourceCode,
            }))
          : [];

        const res = await mockExamService.submitStudentMockExam({
          examId: exam.id,
          sbd: validSbd,
          files: payloadFiles,
          autoSubmitted,
        });

        setIsConfirmSubmitOpen(false);
        const updatedAttempt: MockExamAttempt = {
          id: exam.attempt?.id || `att_${exam.id}`,
          examId: exam.id,
          userId: currentStudent?.id || '',
          userEmail: currentStudent?.email || null,
          sbd: res.sbd || null,
          studentName: res.studentName || null,
          startedAt: exam.attempt?.startedAt || res.submittedAt,
          deadlineAt: exam.attempt?.deadlineAt || res.submittedAt,
          submittedAt: res.submittedAt,
          autoSubmitted: res.autoSubmitted,
          status: 'SUBMITTED',
          filesMeta: res.submittedFiles,
        };

        setExams((prev) =>
          prev.map((item) =>
            item.id === exam.id ? { ...item, attempt: updatedAttempt } : item
          )
        );

        showToast(
          autoSubmitted ? 'Hết giờ — Đã tự động thu bài' : 'Đã nộp bài thành công',
          res.sbd
            ? `Ghi nhận bài làm của ${res.sbd} - ${res.studentName} (${res.submittedFiles.length} file).`
            : 'Đã khóa lượt thi khi hết giờ.',
          'success'
        );
      } catch (err: unknown) {
        showToast('Lỗi nộp bài', (err as Error)?.message || 'Không thể gửi bài lên máy chủ', 'error');
        void loadExams();
      } finally {
        setIsSubmitting(false);
      }
    },
    [
      isSubmitting,
      parsedFolder,
      handleRescanDirectoryHandle,
      currentStudent,
      showToast,
      loadExams,
    ]
  );

  // Tự động nộp đúng 1 lần khi đồng hồ phòng thi về 00:00
  useEffect(() => {
    if (!activeExam || !activeExam.attempt) return;
    if (activeExam.attempt.status === 'SUBMITTED') return;
    const deadlineMs = Date.parse(activeExam.attempt.deadlineAt);
    if (!Number.isFinite(deadlineMs)) return;

    if (nowMs >= deadlineMs && !autoSubmitFiredRef.current.has(activeExam.id)) {
      autoSubmitFiredRef.current.add(activeExam.id);
      void performSubmit(activeExam, true);
    }
  }, [activeExam, nowMs, performSubmit]);

  // ============================================================================
  // TRƯỜNG HỢP CHƯA ĐĂNG NHẬP
  // ============================================================================
  if (!currentStudent) {
    return (
      <div className="fj-w py-12">
        <div className="max-w-lg mx-auto bg-white border border-[#D4D4D8] rounded-[10px] p-8 text-center space-y-4">
          <Lock className="w-10 h-10 text-[#D32F2F] mx-auto" />
          <h1 className="text-[20px] font-extrabold text-[#18181B]">
            Chế độ Thi thử trực tuyến
          </h1>
          <p className="text-[14px] text-[#52525B] leading-relaxed">
            Vui lòng đăng nhập tài khoản học sinh để xem lịch thi thử, mở đề PDF đúng giờ và nộp bài bằng thư mục SBD.
          </p>
          <button
            type="button"
            onClick={() => {
              setAuthModalTab('student');
              setIsAuthModalOpen(true);
            }}
            className="px-5 py-2.5 rounded-[6px] bg-[#D32F2F] hover:bg-[#B71C1C] text-white text-[14px] font-semibold cursor-pointer"
          >
            Đăng nhập ngay
          </button>
        </div>
      </div>
    );
  }

  // ============================================================================
  // MÀN HÌNH PHÒNG THI TRỰC TIẾP (KHI ĐÃ BẤM VÀO THI)
  // ============================================================================
  if (activeExam) {
    const winState = getMockExamWindowState(activeExam, activeExam.attempt, nowMs);
    const isSubmitted = activeExam.attempt?.status === 'SUBMITTED';
    const isUrgent = winState.phase === 'IN_PROGRESS' && winState.remainingMs <= 10 * 60 * 1000;

    // 1. ĐÃ NỘP BÀI (KHÓA VĨNH VIỄN, KHÔNG HIỂN THỊ ĐIỂM)
    if (isSubmitted && activeExam.attempt) {
      const filesMeta: MockExamAttemptFileMeta[] = activeExam.attempt.filesMeta || [];
      return (
        <div className="fj-w py-8">
          <div className="max-w-2xl mx-auto bg-white border border-[#D4D4D8] rounded-[10px] p-6 sm:p-8 space-y-6">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-full bg-[#E6F4EC] text-[#1B8A4B] flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <div>
                <h1 className="text-[20px] font-extrabold text-[#18181B]">
                  {activeExam.attempt.autoSubmitted
                    ? 'Hết giờ — Hệ thống đã tự động thu bài'
                    : 'Đã nộp bài thi thử thành công'}
                </h1>
                <p className="text-[13.5px] text-[#52525B] mt-1">
                  Kỳ thi: <b className="text-[#18181B]">{activeExam.title}</b>
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-[8px] bg-[#FAFAFA] border border-[#E4E4E7] text-[13.5px]">
              <div>
                <span className="text-[#52525B]">Số báo danh: </span>
                <b className="font-mono text-[#18181B]">{activeExam.attempt.sbd || 'Không có'}</b>
              </div>
              <div>
                <span className="text-[#52525B]">Họ và Tên: </span>
                <b className="text-[#18181B]">{activeExam.attempt.studentName || currentStudent.fullName}</b>
              </div>
              <div>
                <span className="text-[#52525B]">Thời điểm nộp: </span>
                <b className="text-[#18181B]">{formatVnDateTime(activeExam.attempt.submittedAt)}</b>
              </div>
              <div>
                <span className="text-[#52525B]">Số file đã nộp: </span>
                <b className="text-[#1B8A4B]">{filesMeta.length} / {activeExam.problemsConfig.length} bài</b>
              </div>
            </div>

            <div>
              <h2 className="text-[14px] font-bold text-[#18181B] mb-2">
                Danh sách file bài làm đã ghi nhận
              </h2>
              {filesMeta.length === 0 ? (
                <div className="p-4 rounded-[6px] border border-[#F2C98A] bg-[#FFF8EC] text-[13px] text-[#B35F00]">
                  Không có file code hợp lệ nào được nộp trong lượt thi này.
                </div>
              ) : (
                <div className="divide-y divide-[#F4F4F5] border border-[#E4E4E7] rounded-[6px]">
                  {filesMeta.map((f) => (
                    <div
                      key={f.problemCode}
                      className="px-3.5 py-2.5 flex items-center justify-between text-[13px]"
                    >
                      <span className="font-mono font-bold text-[#18181B]">{f.fileName}</span>
                      <span className="text-[#52525B]">
                        Bài {f.problemCode} · {f.language.toUpperCase()} · {formatBytes(f.size)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="p-4 rounded-[8px] bg-[#F4F4F5] border border-[#D4D4D8] flex items-start gap-3 text-[13px] text-[#3F3F46]">
              <ShieldCheck className="w-5 h-5 text-[#18181B] shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-[#18181B]">Quy chế bảo mật kết quả thi thử</div>
                <div className="mt-0.5">
                  Mỗi thí sinh chỉ được nộp bài <b>1 lần duy nhất</b>. Kết quả chấm điểm và bảng xếp hạng được bảo mật và chỉ Giáo viên mới có quyền xem sau khi kết thúc giờ thi.
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setActiveExamId(null)}
              className="px-4 py-2 rounded-[6px] bg-[#18181B] hover:bg-[#27272A] text-white text-[13.5px] font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Quay lại danh sách kỳ thi
            </button>
          </div>
        </div>
      );
    }

    // 2. ĐANG TRONG PHÒNG THI (XEM ĐỀ PDF + CHỌN THƯ MỤC SBD0x + ĐẾM NGƯỢC)
    return (
      <div className="fj-w py-5 space-y-4">
        {/* Thanh trạng thái phòng thi cố định */}
        <div className="bg-white border border-[#D4D4D8] rounded-[8px] px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setActiveExamId(null)}
              className="p-2 rounded-[6px] border border-[#D4D4D8] hover:bg-[#F4F4F6] text-[#18181B] cursor-pointer shrink-0"
              title="Quay lại danh sách (thời gian thi vẫn tiếp tục chạy)"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h1 className="text-[17px] font-extrabold text-[#18181B] truncate">
                {activeExam.title}
              </h1>
              <div className="text-[12.5px] text-[#52525B] flex flex-wrap items-center gap-x-3">
                <span>
                  Hạn nộp: <b className="text-[#18181B]">{formatVnDateTime(activeExam.attempt?.deadlineAt)}</b>
                </span>
                {parsedFolder?.matchedStudent && (
                  <span className="text-[#1B8A4B] font-semibold">
                    · {parsedFolder.matchedStudent.sbd} — {parsedFolder.matchedStudent.fullName}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 flex-wrap justify-end shrink-0">
            <div
              className={`px-3.5 py-1.5 rounded-[6px] font-mono text-[18px] font-extrabold tracking-wider border inline-flex items-center gap-2 ${
                isUrgent
                  ? 'bg-[#D32F2F] text-white border-[#B71C1C] animate-pulse'
                  : 'bg-[#18181B] text-white border-[#18181B]'
              }`}
            >
              <Clock className="w-4 h-4" />
              {formatCountdownMs(winState.remainingMs)}
            </div>

            <button
              type="button"
              disabled={isSubmitting || !parsedFolder?.matchedStudent}
              onClick={() => setIsConfirmSubmitOpen(true)}
              className="px-4 py-2 rounded-[6px] bg-[#D32F2F] hover:bg-[#B71C1C] disabled:opacity-45 disabled:cursor-not-allowed text-white text-[13.5px] font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <Send className="w-4 h-4" />
              {isSubmitting ? 'Đang nộp bài...' : 'Nộp bài (1 lần)'}
            </button>
          </div>
        </div>

        {/* Giao diện 2 cột: Đề PDF bên trái + Nộp thư mục SBD0x bên phải */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* CỘT TRÁI: ĐỀ THI PDF */}
          <div className="lg:col-span-7 bg-white border border-[#D4D4D8] rounded-[8px] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E4E4E7] flex items-center justify-between gap-2 bg-[#FAFAFA]">
              <span className="inline-flex items-center gap-2 text-[14px] font-bold text-[#18181B] truncate">
                <FileText className="w-4 h-4 text-[#D32F2F] shrink-0" />
                <span className="truncate">{activeExam.pdfName || 'Đề thi PDF'}</span>
              </span>
              {activeExam.pdfUrl && (
                <div className="flex items-center gap-3 shrink-0 text-[12.5px] font-semibold">
                  <a
                    href={activeExam.pdfUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[#18181B] hover:text-[#D32F2F]"
                  >
                    Mở tab mới <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  <a
                    href={activeExam.pdfUrl}
                    download={activeExam.pdfName || 'De-thi.pdf'}
                    className="inline-flex items-center gap-1 text-[#D32F2F] hover:underline"
                  >
                    Tải đề <Download className="w-3.5 h-3.5" />
                  </a>
                </div>
              )}
            </div>

            {activeExam.pdfUrl ? (
              <iframe
                src={activeExam.pdfUrl}
                title="Đề thi thử PDF"
                className="w-full h-[580px] lg:h-[calc(100vh-220px)] bg-[#F4F4F5]"
              />
            ) : (
              <div className="p-12 text-center text-[13.5px] text-[#52525B]">
                Giáo viên chưa đính kèm file PDF cho kỳ thi này.
              </div>
            )}
          </div>

          {/* CỘT PHẢI: UPLOAD THƯ MỤC SBD0x */}
          <div className="lg:col-span-5 space-y-4">
            <div className="bg-white border border-[#D4D4D8] rounded-[8px] p-5 space-y-4">
              <div>
                <h2 className="text-[15.5px] font-extrabold text-[#18181B]">
                  Nộp bài bằng thư mục SBD
                </h2>
                <p className="text-[13px] text-[#52525B] mt-1 leading-relaxed">
                  Tạo 1 thư mục mang đúng tên Số báo danh của bạn (ví dụ <b className="font-mono text-[#18181B]">SBD01</b>), đặt các file code bên trong đúng tên bài:{' '}
                  <span className="font-mono font-semibold text-[#18181B]">
                    {activeExam.problemsConfig.map((p) => `${p.code}.cpp`).join(', ')}
                  </span>
                  .
                </p>
              </div>

              <input
                ref={folderInputRef}
                type="file"
                multiple
                className="hidden"
                onChange={(e) => {
                  void handleFallbackFolderSelected(e.target.files);
                  e.target.value = '';
                }}
              />

              <div className="flex flex-col gap-2">
                {supportsDirectoryPicker ? (
                  <>
                    <button
                      type="button"
                      disabled={isReadingFolder || isSubmitting}
                      onClick={() => void handlePickDirectoryNative()}
                      className="w-full px-4 py-3 rounded-[6px] bg-[#18181B] hover:bg-[#27272A] text-white text-[13.5px] font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <FolderOpen className="w-4 h-4" />
                      {isReadingFolder
                        ? 'Đang quét thư mục...'
                        : parsedFolder
                        ? `Đổi thư mục (Đang chọn: ${parsedFolder.folderName})`
                        : 'Chọn thư mục SBD0x trên máy (Hỗ trợ tự thu bài)'}
                    </button>
                    {dirHandleRef.current && (
                      <button
                        type="button"
                        disabled={isReadingFolder || isSubmitting}
                        onClick={() => void handleRescanDirectoryHandle()}
                        className="w-full px-3.5 py-2 rounded-[6px] border border-[#D4D4D8] bg-[#FAFAFA] hover:bg-[#F4F4F6] text-[12.5px] font-semibold text-[#18181B] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isReadingFolder ? 'animate-spin' : ''}`} />
                        Cập nhật lại code mới nhất từ thư mục {parsedFolder?.folderName}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isReadingFolder || isSubmitting}
                      onClick={() => folderInputRef.current?.click()}
                      className="text-[12px] text-[#52525B] hover:text-[#18181B] underline bg-transparent border-none cursor-pointer self-center mt-0.5"
                    >
                      Hoặc tải lên thư mục kiểu truyền thống
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={isReadingFolder || isSubmitting}
                    onClick={() => folderInputRef.current?.click()}
                    className="w-full px-4 py-3 rounded-[6px] bg-[#18181B] hover:bg-[#27272A] text-white text-[13.5px] font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <FolderOpen className="w-4 h-4" />
                    {isReadingFolder
                      ? 'Đang đọc thư mục...'
                      : parsedFolder
                      ? `Chọn lại thư mục (Đang chọn: ${parsedFolder.folderName})`
                      : 'Chọn thư mục SBD0x để nạp bài'}
                  </button>
                )}
              </div>

              {/* Kết quả nhận diện SBD & Họ tên */}
              {parsedFolder && (
                <div
                  className={`p-3.5 rounded-[6px] border text-[13px] ${
                    parsedFolder.matchedStudent
                      ? 'bg-[#E6F4EC] border-[#A7F3D0] text-[#14532D]'
                      : 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
                  }`}
                >
                  {parsedFolder.matchedStudent ? (
                    <div className="flex items-start gap-2.5">
                      <UserCheck className="w-5 h-5 text-[#1B8A4B] shrink-0 mt-0.5" />
                      <div>
                        <div className="font-extrabold text-[14px]">
                          {parsedFolder.matchedStudent.sbd} — {parsedFolder.matchedStudent.fullName}
                        </div>
                        <div className="text-[12px] mt-0.5 opacity-90">
                          Đã khớp thí sinh trong danh sách thi
                          {lastScannedAt
                            ? ` · Quét lúc ${new Date(lastScannedAt).toLocaleTimeString('vi-VN')}`
                            : ''}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-start gap-2.5">
                      <XCircle className="w-5 h-5 text-[#D32F2F] shrink-0 mt-0.5" />
                      <div>
                        <div className="font-bold">Thư mục "{parsedFolder.folderName}" không hợp lệ</div>
                        <div className="mt-0.5">{parsedFolder.errorMessage}</div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Danh sách kiểm tra từng bài */}
              <div className="space-y-2">
                <div className="text-[12.5px] font-bold uppercase tracking-wide text-[#52525B]">
                  Trạng thái các file bài làm ({parsedFolder?.matchedFiles.length || 0}/{activeExam.problemsConfig.length})
                </div>
                <div className="border border-[#E4E4E7] rounded-[6px] divide-y divide-[#F4F4F5]">
                  {activeExam.problemsConfig.map((pc) => {
                    const codeKey = normalizeProblemCode(pc.code);
                    const matched = parsedFolder?.matchedFiles.find((f) => f.problemCode === codeKey);
                    return (
                      <div
                        key={pc.problemId || codeKey}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-[13px]"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {matched ? (
                            <CheckCircle2 className="w-4 h-4 text-[#1B8A4B] shrink-0" />
                          ) : (
                            <AlertTriangle className="w-4 h-4 text-[#B35F00] shrink-0" />
                          )}
                          <span className="font-mono font-bold text-[#18181B]">{codeKey}</span>
                        </div>
                        {matched ? (
                          <span className="font-mono text-[12px] text-[#1B8A4B] font-semibold truncate">
                            {matched.fileName} ({formatBytes(matched.size)})
                          </span>
                        ) : (
                          <span className="text-[12px] text-[#A1A1AA]">
                            Chưa thấy file {codeKey}.cpp
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="p-3 rounded-[6px] bg-[#FFF8EC] border border-[#F2C98A] text-[12.5px] text-[#92400E] space-y-1">
                <div className="font-bold">Lưu ý quan trọng:</div>
                <ul className="list-disc pl-4 space-y-0.5">
                  <li>Chỉ được nộp bài <b>1 lần duy nhất</b> và không xem được kết quả chấm.</li>
                  <li>Nếu hết giờ bạn chưa bấm nộp, hệ thống sẽ tự động thu bài từ thư mục đã chọn (hoặc khóa lượt thi nếu chưa chọn thư mục).</li>
                </ul>
              </div>
            </div>
          </div>
        </div>

        {/* Modal xác nhận nộp bài 1 lần */}
        {isConfirmSubmitOpen && parsedFolder?.matchedStudent && (
          <div
            onClick={(e) => {
              if (e.target === e.currentTarget && !isSubmitting) setIsConfirmSubmitOpen(false);
            }}
            className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          >
            <div className="bg-white border border-[#D4D4D8] rounded-[10px] max-w-md w-full p-6 space-y-4 shadow-2xl">
              <h3 className="text-[18px] font-extrabold text-[#18181B]">
                Xác nhận nộp bài thi thử
              </h3>
              <div className="p-3.5 rounded-[6px] bg-[#FAFAFA] border border-[#E4E4E7] text-[13.5px] space-y-1">
                <div>
                  SBD: <b className="font-mono text-[#18181B]">{parsedFolder.matchedStudent.sbd}</b>
                </div>
                <div>
                  Thí sinh: <b className="text-[#18181B]">{parsedFolder.matchedStudent.fullName}</b>
                </div>
                <div>
                  Số bài tìm thấy:{' '}
                  <b className="text-[#1B8A4B]">
                    {parsedFolder.matchedFiles.length} / {activeExam.problemsConfig.length} bài
                  </b>
                </div>
                {parsedFolder.missingProblemCodes.length > 0 && (
                  <div className="text-[#B35F00] text-[12.5px] pt-1">
                    Chưa có file cho bài: <b>{parsedFolder.missingProblemCodes.join(', ')}</b>
                  </div>
                )}
              </div>
              <p className="text-[13px] text-[#52525B]">
                Sau khi xác nhận, bài làm sẽ được khóa và bạn <b>không thể nộp lại hay chỉnh sửa</b>. Bạn chắc chắn muốn nộp ngay bây giờ?
              </p>
              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setIsConfirmSubmitOpen(false)}
                  className="px-4 py-2 rounded-[6px] border border-[#D4D4D8] bg-white hover:bg-[#F4F4F6] text-[13.5px] font-semibold cursor-pointer"
                >
                  Kiểm tra lại
                </button>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => void performSubmit(activeExam, false)}
                  className="px-4 py-2 rounded-[6px] bg-[#D32F2F] hover:bg-[#B71C1C] text-white text-[13.5px] font-bold cursor-pointer"
                >
                  {isSubmitting ? 'Đang gửi bài...' : 'Xác nhận nộp bài'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ============================================================================
  // MÀN HÌNH DANH SÁCH KỲ THI THỬ CỦA HỌC SINH
  // ============================================================================
  return (
    <div className="fj-w py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-extrabold tracking-tight text-[#18181B]">
            Phòng Thi thử trực tuyến
          </h1>
          <p className="text-[14px] text-[#52525B] mt-1">
            Xem lịch mở đề thi thử. Đến đúng giờ thi, bấm <b>Vào thi ngay</b> để mở đề PDF và nộp thư mục <b>SBD0x</b>.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadExams()}
          className="px-3.5 py-2 rounded-[6px] border border-[#D4D4D8] bg-white hover:bg-[#F4F4F6] text-[13.5px] font-semibold text-[#18181B] inline-flex items-center gap-2 cursor-pointer self-start"
        >
          <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          Làm mới
        </button>
      </div>

      {loadError && (
        <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-[8px] p-4 flex items-start gap-3 text-[13.5px] text-[#991B1B]">
          <AlertTriangle className="w-5 h-5 text-[#D32F2F] shrink-0 mt-0.5" />
          <div>{loadError}</div>
        </div>
      )}

      {isLoading && visibleExams.length === 0 ? (
        <div className="bg-white border border-[#D4D4D8] rounded-[8px] p-10 text-center text-[14px] text-[#52525B]">
          Đang tải lịch thi thử...
        </div>
      ) : visibleExams.length === 0 ? (
        <div className="bg-white border border-[#D4D4D8] rounded-[8px] p-12 text-center">
          <Clock className="w-10 h-10 text-[#A1A1AA] mx-auto mb-3" />
          <h2 className="text-[16px] font-bold text-[#18181B]">Hiện chưa có kỳ thi thử nào</h2>
          <p className="text-[13.5px] text-[#52525B] mt-1">
            Khi giáo viên công bố lịch thi thử mới, kỳ thi sẽ xuất hiện tại đây.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {visibleExams.map((ex) => {
            const win = getMockExamWindowState(ex, ex.attempt, nowMs);
            const codes =
              ex.problemCodes.length > 0
                ? ex.problemCodes
                : ex.problemsConfig.map((p) => p.code);

            return (
              <div
                key={ex.id}
                className="bg-white border border-[#D4D4D8] rounded-[8px] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-2 min-w-0">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h2 className="text-[17px] font-extrabold text-[#18181B]">{ex.title}</h2>
                    {win.phase === 'UPCOMING' && (
                      <span className="px-2.5 py-0.5 rounded-[4px] bg-[#FFF8EC] text-[#B35F00] border border-[#F2C98A] text-[11.5px] font-bold">
                        Mở sau {formatCountdownMs(win.untilOpenMs)}
                      </span>
                    )}
                    {win.phase === 'OPEN' && (
                      <span className="px-2.5 py-0.5 rounded-[4px] bg-[#E6F4EC] text-[#1B8A4B] border border-[#A7F3D0] text-[11.5px] font-bold">
                        Đang mở thi
                      </span>
                    )}
                    {win.phase === 'IN_PROGRESS' && (
                      <span className="px-2.5 py-0.5 rounded-[4px] bg-[#FDECEC] text-[#D32F2F] border border-[#FECACA] text-[11.5px] font-bold">
                        Đang làm bài · Còn {formatCountdownMs(win.remainingMs)}
                      </span>
                    )}
                    {win.phase === 'SUBMITTED' && (
                      <span className="px-2.5 py-0.5 rounded-[4px] bg-[#E6F4EC] text-[#1B8A4B] border border-[#A7F3D0] text-[11.5px] font-bold">
                        Đã nộp bài
                      </span>
                    )}
                    {win.phase === 'ENDED' && (
                      <span className="px-2.5 py-0.5 rounded-[4px] bg-[#F4F4F5] text-[#52525B] border border-[#D4D4D8] text-[11.5px] font-bold">
                        Đã kết thúc
                      </span>
                    )}
                  </div>

                  {ex.description && (
                    <p className="text-[13px] text-[#52525B]">{ex.description}</p>
                  )}

                  <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[13px] text-[#52525B]">
                    <span>
                      Giờ mở đề: <b className="text-[#18181B]">{formatVnDateTime(ex.openAt)}</b>
                    </span>
                    <span>
                      Thời lượng: <b className="text-[#18181B]">{ex.durationMinutes} phút</b>
                    </span>
                    <span>
                      Bài thi:{' '}
                      <b className="font-mono text-[#18181B]">
                        {codes.join(', ') || `${ex.problemsConfig.length} bài`}
                      </b>
                    </span>
                  </div>

                  {win.phase === 'SUBMITTED' && ex.attempt && (
                    <div className="text-[12.5px] text-[#1B8A4B] font-semibold">
                      Đã ghi nhận: {ex.attempt.sbd || 'Không có SBD'}
                      {ex.attempt.studentName ? ` — ${ex.attempt.studentName}` : ''} · Nộp lúc{' '}
                      {formatVnDateTime(ex.attempt.submittedAt)}
                    </div>
                  )}
                </div>

                <div className="shrink-0">
                  {win.phase === 'UPCOMING' && (
                    <button
                      type="button"
                      disabled
                      className="px-4 py-2 rounded-[6px] bg-[#F4F4F5] text-[#71717A] border border-[#D4D4D8] text-[13.5px] font-semibold inline-flex items-center gap-2 cursor-not-allowed"
                    >
                      <Lock className="w-4 h-4" />
                      Chưa đến giờ thi
                    </button>
                  )}

                  {(win.phase === 'OPEN' || win.phase === 'IN_PROGRESS') && (
                    <button
                      type="button"
                      disabled={isStartingExamId === ex.id}
                      onClick={() => void handleEnterExam(ex)}
                      className="px-5 py-2.5 rounded-[6px] bg-[#D32F2F] hover:bg-[#B71C1C] text-white text-[14px] font-bold inline-flex items-center gap-2 cursor-pointer"
                    >
                      {isStartingExamId === ex.id
                        ? 'Đang mở phòng thi...'
                        : win.phase === 'IN_PROGRESS'
                        ? 'Tiếp tục làm bài'
                        : 'Vào thi ngay'}
                    </button>
                  )}

                  {win.phase === 'SUBMITTED' && (
                    <button
                      type="button"
                      onClick={() => setActiveExamId(ex.id)}
                      className="px-4 py-2 rounded-[6px] border border-[#D4D4D8] bg-white hover:bg-[#F4F4F6] text-[#18181B] text-[13.5px] font-semibold cursor-pointer"
                    >
                      Xem biên nhận đã nộp
                    </button>
                  )}

                  {win.phase === 'ENDED' && (
                    <span className="inline-block px-4 py-2 rounded-[6px] bg-[#F4F4F5] text-[#71717A] text-[13px] font-semibold">
                      Đã hết giờ làm bài
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
