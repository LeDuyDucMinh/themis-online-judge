import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useJudge } from '../../context/JudgeContext';
import type { Problem, Submission } from '../../types/judge';
import {
  MOCK_TOPIC_PREFIX,
  buildHiddenMockProblemCode,
  computeMockExamRankings,
  getMockExamWindowState,
  normalizeProblemCode,
  normalizeSbd,
  parseRosterText,
  type MockExam,
  type MockExamAttempt,
  type MockExamProblemConfig,
  type MockExamRosterEntry,
} from '../../types/mockExam';
import { mockExamService } from '../../services/mockExamService';
import { apiService } from '../../services/apiService';
import { TestCaseManagerModal } from './TestCaseManagerModal';
import { ThemisGradingTable } from '../user/ThemisGradingTable';
import {
  Plus,
  ArrowLeft,
  FileText,
  Upload,
  Trash2,
  Save,
  RefreshCw,
  Download,
  Users,
  Trophy,
  Clock,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  Search,
  ClipboardPaste,
  RotateCcw,
  Eye,
  X,
  FolderArchive,
} from 'lucide-react';

type EditorTab = 'setup' | 'problems' | 'roster' | 'results';

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

function toVnDateTimeInput(iso?: string | null): string {
  const ms = iso ? Date.parse(iso) : Date.now();
  const safeMs = Number.isFinite(ms) ? ms : Date.now();
  const vn = new Date(safeMs + VN_OFFSET_MS);
  const y = vn.getUTCFullYear();
  const m = String(vn.getUTCMonth() + 1).padStart(2, '0');
  const d = String(vn.getUTCDate()).padStart(2, '0');
  const hh = String(vn.getUTCHours()).padStart(2, '0');
  const mm = String(vn.getUTCMinutes()).padStart(2, '0');
  return `${y}-${m}-${d}T${hh}:${mm}`;
}

function fromVnDateTimeInput(inputVal: string): string {
  const clean = String(inputVal || '').trim();
  if (!clean) return new Date().toISOString();
  const isoVn = clean.length === 16 ? `${clean}:00+07:00` : `${clean}+07:00`;
  const parsed = Date.parse(isoVn);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : new Date().toISOString();
}

function formatVnDateTimeDisplay(iso?: string | null): string {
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
  });
}

function buildDefaultDraftExam(teacherEmail: string): MockExam {
  const id = `mock_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const now = new Date();
  const nextHour = new Date(now.getTime() + 60 * 60 * 1000);
  nextHour.setMinutes(0, 0, 0);

  const problemsConfig: MockExamProblemConfig[] = [1, 2, 3].map((idx) => ({
    problemId: `__mockprob_${id}_${idx}`,
    code: `BAI${idx}`,
    title: `BAI${idx}`,
    maxPoints: 10,
    timeLimit: 1.0,
    memoryLimit: 1024,
    testCount: 0,
    order: idx,
  }));

  return {
    id,
    teacherId: teacherEmail || 'leduyducminh@gmail.com',
    title: 'Kỳ thi thử Tin học',
    description: '',
    pdfUrl: null,
    pdfPath: null,
    pdfName: null,
    openAt: nextHour.toISOString(),
    durationMinutes: 120,
    timingMode: 'sync',
    audienceClassIds: [],
    problemsConfig,
    roster: [],
    isPublished: false,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };
}

interface TeacherMockExamManagerProps {
  onBreadcrumbChange?: (parts: string[]) => void;
}

export const TeacherMockExamManager: React.FC<TeacherMockExamManagerProps> = ({
  onBreadcrumbChange,
}) => {
  const { classes, adminEmail, showToast, openConfirmModal, serverNowMs } = useJudge();

  const [exams, setExams] = useState<MockExam[]>([]);
  const [isLoadingList, setIsLoadingList] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selectedExamId, setSelectedExamId] = useState<string | null>(null);
  const [draft, setDraft] = useState<MockExam | null>(null);
  const [activeTab, setActiveTab] = useState<EditorTab>('setup');
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingPdf, setIsUploadingPdf] = useState(false);
  const [removedProblemIds, setRemovedProblemIds] = useState<string[]>([]);

  // Modal nạp test cho 1 bài trong kỳ thi
  const [testModalProblemIdx, setTestModalProblemIdx] = useState<number | null>(null);

  // State tab Danh sách thi (SBD)
  const [newSbd, setNewSbd] = useState('');
  const [newFullName, setNewFullName] = useState('');
  const [rosterSearch, setRosterSearch] = useState('');
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [editingRosterSbd, setEditingRosterSbd] = useState<string | null>(null);
  const [editRosterName, setEditRosterName] = useState('');

  // State tab Kết quả & Xếp hạng
  const [attempts, setAttempts] = useState<MockExamAttempt[]>([]);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [isLoadingResults, setIsLoadingResults] = useState(false);
  const [resultSearch, setResultSearch] = useState('');
  const [detailSubmission, setDetailSubmission] = useState<Submission | null>(null);
  const [isLoadingDetailSub, setIsLoadingDetailSub] = useState(false);

  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const excelRosterInputRef = useRef<HTMLInputElement | null>(null);

  const loadExams = async () => {
    setIsLoadingList(true);
    setLoadError(null);
    try {
      const list = await mockExamService.fetchTeacherMockExams();
      setExams(list);
    } catch (err: unknown) {
      setLoadError((err as Error)?.message || 'Không tải được danh sách kỳ thi thử');
    } finally {
      setIsLoadingList(false);
    }
  };

  useEffect(() => {
    void loadExams();
  }, []);

  useEffect(() => {
    if (!onBreadcrumbChange) return;
    if (!draft) {
      onBreadcrumbChange(['Thi thử']);
    } else {
      const tabLabel =
        activeTab === 'setup'
          ? 'Đề & Lịch thi'
          : activeTab === 'problems'
          ? 'Bài thi & Test'
          : activeTab === 'roster'
          ? 'Danh sách SBD'
          : 'Kết quả & Xếp hạng';
      onBreadcrumbChange(['Thi thử', draft.title || 'Kỳ thi mới', tabLabel]);
    }
  }, [draft?.title, activeTab, onBreadcrumbChange]);

  const loadResultsForExam = async (examId: string, silent = false) => {
    if (!examId) return;
    if (!silent) setIsLoadingResults(true);
    try {
      const [attList, subList] = await Promise.all([
        mockExamService.fetchExamAttempts(examId),
        mockExamService.fetchExamSubmissions(examId),
      ]);
      setAttempts(attList);
      setSubmissions(subList);
    } catch (err: unknown) {
      if (!silent) {
        showToast('Lỗi tải kết quả', (err as Error)?.message || 'Không tải được dữ liệu chấm bài', 'error');
      }
    } finally {
      if (!silent) setIsLoadingResults(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'results' && draft?.id) {
      void loadResultsForExam(draft.id);
    }
  }, [activeTab, draft?.id]);

  // Tự động refresh mỗi 5s khi đang ở tab Kết quả và còn bài PENDING/RUNNING
  const hasGradingInFlight = useMemo(
    () => submissions.some((s) => s.status === 'PENDING' || s.status === 'RUNNING'),
    [submissions]
  );

  useEffect(() => {
    if (activeTab !== 'results' || !draft?.id || !hasGradingInFlight) return;
    const timer = window.setInterval(() => {
      void loadResultsForExam(draft.id, true);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [activeTab, draft?.id, hasGradingInFlight]);

  const handleOpenCreate = () => {
    const newExam = buildDefaultDraftExam(adminEmail || 'leduyducminh@gmail.com');
    setSelectedExamId(newExam.id);
    setDraft(newExam);
    setRemovedProblemIds([]);
    setActiveTab('setup');
    setAttempts([]);
    setSubmissions([]);
  };

  const handleOpenExam = (exam: MockExam, tab: EditorTab = 'setup') => {
    setSelectedExamId(exam.id);
    setDraft(JSON.parse(JSON.stringify(exam)) as MockExam);
    setRemovedProblemIds([]);
    setActiveTab(tab);
  };

  const validateAndNormalizeDraft = (ex: MockExam): MockExam => {
    const seenCodes = new Set<string>();
    const normalizedProblems: MockExamProblemConfig[] = [];
    for (let i = 0; i < ex.problemsConfig.length; i++) {
      const item = ex.problemsConfig[i];
      const code = normalizeProblemCode(item.code) || `BAI${i + 1}`;
      if (seenCodes.has(code)) {
        throw new Error(`Tên bài "${code}" bị trùng lặp. Vui lòng đặt tên khác nhau (vd BAI1, BAI2...).`);
      }
      seenCodes.add(code);
      normalizedProblems.push({
        ...item,
        code,
        title: code,
        maxPoints: Number(item.maxPoints) > 0 ? Number(item.maxPoints) : 10,
        timeLimit: Number(item.timeLimit) > 0 ? Number(item.timeLimit) : 1.0,
        memoryLimit: Number(item.memoryLimit) > 0 ? Number(item.memoryLimit) : 1024,
        order: i + 1,
      });
    }
    return {
      ...ex,
      title: ex.title.trim() || 'Kỳ thi thử',
      durationMinutes: Math.max(5, Math.min(600, Math.round(Number(ex.durationMinutes) || 120))),
      problemsConfig: normalizedProblems,
    };
  };

  const persistDraft = async (nextDraft?: MockExam, silentToast = false): Promise<MockExam> => {
    const target = nextDraft || draft;
    if (!target) throw new Error('Không có dữ liệu kỳ thi để lưu.');
    const normalized = validateAndNormalizeDraft(target);
    setIsSaving(true);
    try {
      const saved = await mockExamService.saveMockExam(normalized);
      if (removedProblemIds.length > 0) {
        await mockExamService.deleteHiddenMockProblems(removedProblemIds);
        setRemovedProblemIds([]);
      }
      // Giữ lại testCount đang hiển thị
      const tcMap = new Map(normalized.problemsConfig.map((p) => [p.problemId, p.testCount]));
      saved.problemsConfig = saved.problemsConfig.map((p) => ({
        ...p,
        testCount: tcMap.get(p.problemId) ?? p.testCount ?? 0,
      }));
      setDraft(saved);
      setExams((prev) => {
        const exists = prev.some((e) => e.id === saved.id);
        return exists ? prev.map((e) => (e.id === saved.id ? saved : e)) : [saved, ...prev];
      });
      if (!silentToast) {
        showToast('Đã lưu kỳ thi thử', `"${saved.title}" đã được cập nhật lên hệ thống.`, 'success');
      }
      return saved;
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveClick = async () => {
    try {
      await persistDraft();
    } catch (err: unknown) {
      showToast('Không thể lưu kỳ thi', (err as Error)?.message || 'Lỗi lưu dữ liệu', 'error');
    }
  };

  const handleTogglePublished = async () => {
    if (!draft) return;
    if (!draft.isPublished && !draft.pdfUrl) {
      showToast('Chưa có đề PDF', 'Vui lòng tải lên đề thi PDF trước khi công bố cho học sinh.', 'warning');
      return;
    }
    const next = { ...draft, isPublished: !draft.isPublished };
    try {
      await persistDraft(next, true);
      showToast(
        next.isPublished ? 'Đã công bố kỳ thi' : 'Đã chuyển về bản nháp',
        next.isPublished
          ? 'Học sinh đã có thể nhìn thấy lịch thi (đề PDF vẫn được khóa đến đúng giờ mở).'
          : 'Kỳ thi đã tạm ẩn khỏi màn hình học sinh.',
        'success'
      );
    } catch (err: unknown) {
      showToast('Lỗi cập nhật trạng thái', (err as Error)?.message || 'Không thể lưu', 'error');
    }
  };

  const handleDeleteExam = (exam: MockExam) => {
    openConfirmModal({
      title: 'Xóa kỳ thi thử',
      message: `Xóa kỳ thi "${exam.title}" cùng toàn bộ đề PDF, bộ test và kết quả thi? Thao tác này không thể hoàn tác.`,
      confirmLabel: 'Xóa vĩnh viễn',
      onConfirm: async () => {
        try {
          await mockExamService.deleteMockExam(exam);
          setExams((prev) => prev.filter((e) => e.id !== exam.id));
          if (selectedExamId === exam.id) {
            setSelectedExamId(null);
            setDraft(null);
          }
          showToast('Đã xóa kỳ thi thử', `"${exam.title}" đã được dọn sạch.`, 'success');
        } catch (err: unknown) {
          showToast('Lỗi xóa kỳ thi', (err as Error)?.message || 'Không thể xóa kỳ thi', 'error');
        }
      },
    });
  };

  const handlePdfUpload = async (file: File | undefined) => {
    if (!file || !draft) return;
    setIsUploadingPdf(true);
    try {
      const oldPath = draft.pdfPath;
      const uploaded = await mockExamService.uploadExamPdf(draft.id, file);
      const next: MockExam = {
        ...draft,
        pdfUrl: uploaded.pdfUrl,
        pdfPath: uploaded.pdfPath,
        pdfName: uploaded.pdfName,
      };
      setDraft(next);
      if (oldPath && oldPath !== uploaded.pdfPath) {
        void mockExamService.deleteExamPdf(oldPath);
      }
      showToast('Đã tải đề PDF lên Cloud', `${uploaded.pdfName} đã sẵn sàng.`, 'success');
    } catch (err: unknown) {
      showToast('Lỗi tải đề PDF', (err as Error)?.message || 'Không tải được file PDF', 'error');
    } finally {
      setIsUploadingPdf(false);
    }
  };

  const handleChangeProblemCount = (countRaw: number) => {
    if (!draft) return;
    const count = Math.max(1, Math.min(12, Math.round(countRaw) || 1));
    const curr = [...draft.problemsConfig];
    if (count === curr.length) return;
    if (count > curr.length) {
      const cleanExam = draft.id.replace(/[^a-zA-Z0-9_-]/g, '');
      for (let i = curr.length; i < count; i++) {
        curr.push({
          problemId: `__mockprob_${cleanExam}_${Date.now().toString(36)}_${i + 1}`,
          code: `BAI${i + 1}`,
          title: `BAI${i + 1}`,
          maxPoints: 10,
          timeLimit: 1.0,
          memoryLimit: 1024,
          testCount: 0,
          order: i + 1,
        });
      }
      setDraft({ ...draft, problemsConfig: curr });
    } else {
      const removed = curr.slice(count).map((p) => p.problemId).filter(Boolean);
      if (removed.length > 0) {
        setRemovedProblemIds((prev) => Array.from(new Set([...prev, ...removed])));
      }
      setDraft({ ...draft, problemsConfig: curr.slice(0, count) });
    }
  };

  const handleOpenTestModal = async (idx: number) => {
    if (!draft) return;
    try {
      // Đảm bảo bài tập ẩn đã tồn tại trong bảng `problems` trên Supabase trước khi mở modal nạp test
      const saved = await persistDraft(draft, true);
      setDraft(saved);
      setTestModalProblemIdx(idx);
    } catch (err: unknown) {
      showToast('Chưa thể mở trình nạp test', (err as Error)?.message || 'Vui lòng kiểm tra lại cấu hình bài', 'error');
    }
  };

  const testModalProblemObj: Problem | null = useMemo(() => {
    if (testModalProblemIdx === null || !draft) return null;
    const cfg = draft.problemsConfig[testModalProblemIdx];
    if (!cfg) return null;
    const nowIso = new Date().toISOString();
    return {
      id: cfg.problemId,
      code: buildHiddenMockProblemCode(draft.id, cfg.code),
      title: `[Thi thử] ${draft.title} - ${cfg.code}`,
      topicId: `${MOCK_TOPIC_PREFIX}${draft.id}`,
      difficulty: 'Thi thử',
      timeLimit: cfg.timeLimit || 1.0,
      memoryLimit: cfg.memoryLimit || 1024,
      totalPoints: cfg.maxPoints || 10,
      description: '',
      inputFormat: 'stdin',
      outputFormat: 'stdout',
      constraints: '',
      samples: [],
      testCases: [],
      videoConfig: { enabled: false, type: 'youtube', url: '', unlockRule: 'always' },
      teacherId: draft.teacherId,
      author: draft.teacherId,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  }, [testModalProblemIdx, draft]);

  // Thao tác Danh sách SBD
  const handleAddSingleRoster = () => {
    if (!draft) return;
    const sbd = normalizeSbd(newSbd);
    const fullName = newFullName.replace(/\s+/g, ' ').trim();
    if (!sbd || !fullName) {
      showToast('Thiếu thông tin', 'Vui lòng nhập đầy đủ SBD và Họ và Tên.', 'warning');
      return;
    }
    if (draft.roster.some((r) => normalizeSbd(r.sbd) === sbd)) {
      showToast('Trùng SBD', `Số báo danh "${sbd}" đã có trong danh sách.`, 'warning');
      return;
    }
    setDraft({
      ...draft,
      roster: [...draft.roster, { sbd, fullName }],
    });
    setNewSbd('');
    setNewFullName('');
  };

  const handleApplyPasteRoster = () => {
    if (!draft) return;
    const parsed = parseRosterText(pasteText);
    if (parsed.length === 0) {
      showToast('Không nhận diện được dữ liệu', 'Mỗi dòng cần có SBD và Họ tên cách nhau bởi Tab, dấu phẩy hoặc gạch ngang (vd: SBD01\tNguyễn Văn An).', 'warning');
      return;
    }
    const mergedMap = new Map<string, MockExamRosterEntry>();
    for (const r of draft.roster) mergedMap.set(normalizeSbd(r.sbd), r);
    for (const r of parsed) mergedMap.set(normalizeSbd(r.sbd), r);
    setDraft({
      ...draft,
      roster: Array.from(mergedMap.values()),
    });
    setPasteText('');
    setShowPasteBox(false);
    showToast('Đã nhập danh sách thi', `Đã cập nhật ${parsed.length} thí sinh vào danh sách.`, 'success');
  };

  const handleExcelRosterImport = async (file: File | undefined) => {
    if (!file || !draft) return;
    try {
      const parsed = await mockExamService.parseRosterExcelFile(file);
      if (parsed.length === 0) {
        showToast('File không có dữ liệu hợp lệ', 'Cần ít nhất 2 cột: SBD và Họ và Tên.', 'warning');
        return;
      }
      const mergedMap = new Map<string, MockExamRosterEntry>();
      for (const r of draft.roster) mergedMap.set(normalizeSbd(r.sbd), r);
      for (const r of parsed) mergedMap.set(normalizeSbd(r.sbd), r);
      setDraft({
        ...draft,
        roster: Array.from(mergedMap.values()),
      });
      showToast('Đã nhập file Excel', `Đã thêm/cập nhật ${parsed.length} thí sinh.`, 'success');
    } catch (err: unknown) {
      showToast('Lỗi đọc file Excel', (err as Error)?.message || 'File không hợp lệ', 'error');
    }
  };

  const filteredRoster = useMemo(() => {
    if (!draft) return [];
    const q = rosterSearch.trim().toLowerCase();
    if (!q) return draft.roster;
    return draft.roster.filter(
      (r) => r.sbd.toLowerCase().includes(q) || r.fullName.toLowerCase().includes(q)
    );
  }, [draft?.roster, rosterSearch]);

  // Tính bảng điểm & xếp hạng
  const scoreboardRows = useMemo(() => {
    if (!draft) return [];
    return computeMockExamRankings(draft.roster, attempts, submissions, draft.problemsConfig);
  }, [draft?.roster, draft?.problemsConfig, attempts, submissions]);

  const filteredScoreboard = useMemo(() => {
    const q = resultSearch.trim().toLowerCase();
    if (!q) return scoreboardRows;
    return scoreboardRows.filter(
      (r) => r.sbd.toLowerCase().includes(q) || r.fullName.toLowerCase().includes(q)
    );
  }, [scoreboardRows, resultSearch]);

  const resultStats = useMemo(() => {
    const submitted = scoreboardRows.filter((r) => r.attemptStatus === 'SUBMITTED');
    const grading = scoreboardRows.filter((r) => r.isGrading).length;
    const avg =
      submitted.length > 0
        ? +(submitted.reduce((acc, r) => acc + r.totalPoints, 0) / submitted.length).toFixed(2)
        : 0;
    const maxScore =
      submitted.length > 0
        ? Math.max(...submitted.map((r) => r.totalPoints))
        : 0;
    return {
      totalRoster: scoreboardRows.filter((r) => r.inRoster).length,
      submittedCount: submitted.length,
      gradingCount: grading,
      avg,
      maxScore,
    };
  }, [scoreboardRows]);

  const handleOpenCellDetail = async (submissionId?: string) => {
    if (!submissionId) return;
    setIsLoadingDetailSub(true);
    try {
      const full = await apiService.fetchSubmissionById(submissionId);
      if (full) {
        setDetailSubmission(full);
      } else {
        const light = submissions.find((s) => s.id === submissionId) || null;
        setDetailSubmission(light);
      }
    } finally {
      setIsLoadingDetailSub(false);
    }
  };

  const handleRegradeCell = async (submissionId: string) => {
    try {
      await mockExamService.regradeExamSubmission(submissionId);
      showToast('Đã gửi chấm lại', 'VPS worker sẽ chấm lại bài này trong vài giây.', 'info');
      if (draft?.id) await loadResultsForExam(draft.id, true);
    } catch (err: unknown) {
      showToast('Lỗi chấm lại', (err as Error)?.message || 'Không thể yêu cầu chấm lại', 'error');
    }
  };

  const handleResetAttempt = (row: (typeof scoreboardRows)[number]) => {
    if (!row.attemptId || !draft) return;
    const subIds = Object.values(row.problemScores)
      .map((c) => c.submissionId)
      .filter((id): id is string => Boolean(id));
    openConfirmModal({
      title: 'Mở lại lượt thi cho thí sinh',
      message: `Xóa lượt nộp hiện tại của "${row.sbd} - ${row.fullName}" để thí sinh có thể nộp lại (chỉ dùng khi gặp sự cố kỹ thuật)?`,
      confirmLabel: 'Xóa lượt nộp',
      onConfirm: async () => {
        try {
          await mockExamService.resetStudentAttempt(row.attemptId!, subIds);
          showToast('Đã mở lại lượt thi', `Thí sinh ${row.sbd} đã có thể vào thi lại.`, 'success');
          await loadResultsForExam(draft.id);
        } catch (err: unknown) {
          showToast('Lỗi thao tác', (err as Error)?.message || 'Không thể mở lại lượt thi', 'error');
        }
      },
    });
  };

  // ============================================================================
  // GIAO DIỆN 1: DANH SÁCH KỲ THI THỬ
  // ============================================================================
  if (!draft) {
    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-[22px] font-extrabold tracking-tight text-[#18181B]">
              Quản lý Kỳ thi thử
            </h1>
            <p className="text-[13.5px] text-[#52525B] mt-1">
              Tạo đề thi PDF, nạp test theo bài (BAI1, BAI2...), quản lý danh sách SBD và xuất bảng xếp hạng cuối giờ.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => void loadExams()}
              className="px-3.5 py-2 rounded-[6px] border border-[#D4D4D8] bg-white hover:bg-[#F4F4F6] text-[13.5px] font-semibold text-[#18181B] inline-flex items-center gap-2 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${isLoadingList ? 'animate-spin' : ''}`} />
              Làm mới
            </button>
            <button
              type="button"
              onClick={handleOpenCreate}
              className="px-4 py-2 rounded-[6px] bg-[#D32F2F] hover:bg-[#B71C1C] text-white text-[13.5px] font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Tạo kỳ thi thử
            </button>
          </div>
        </div>

        {loadError && (
          <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-[8px] p-4 flex items-start gap-3 text-[13.5px] text-[#991B1B]">
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-[#D32F2F]" />
            <div>
              <div className="font-bold">Chưa kết nối được bảng Thi thử trên Supabase</div>
              <div className="mt-1">{loadError}</div>
            </div>
          </div>
        )}

        {isLoadingList ? (
          <div className="bg-white border border-[#D4D4D8] rounded-[8px] p-10 text-center text-[14px] text-[#52525B]">
            Đang tải danh sách kỳ thi thử...
          </div>
        ) : exams.length === 0 ? (
          <div className="bg-white border border-[#D4D4D8] rounded-[8px] p-12 text-center">
            <Trophy className="w-10 h-10 text-[#D32F2F] mx-auto mb-3 opacity-85" />
            <h2 className="text-[16px] font-bold text-[#18181B]">Chưa có kỳ thi thử nào</h2>
            <p className="text-[13.5px] text-[#52525B] mt-1 max-w-md mx-auto">
              Bấm "Tạo kỳ thi thử" để tải lên đề PDF, cấu hình số lượng bài, nạp bộ test và nhập danh sách SBD.
            </p>
            <button
              type="button"
              onClick={handleOpenCreate}
              className="mt-5 px-4 py-2 rounded-[6px] bg-[#D32F2F] hover:bg-[#B71C1C] text-white text-[13.5px] font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Tạo kỳ thi thử đầu tiên
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4">
            {exams.map((ex) => {
              const win = getMockExamWindowState(ex, null, serverNowMs);
              const testedCount = ex.problemsConfig.filter((p) => (p.testCount || 0) > 0).length;
              const statusBadge = !ex.isPublished
                ? { text: 'Bản nháp', cls: 'bg-[#F4F4F5] text-[#52525B] border-[#D4D4D8]' }
                : win.phase === 'UPCOMING'
                ? { text: 'Sắp mở', cls: 'bg-[#FFF8EC] text-[#B35F00] border-[#F2C98A]' }
                : win.phase === 'ENDED'
                ? { text: 'Đã kết thúc', cls: 'bg-[#F4F4F5] text-[#3F3F46] border-[#D4D4D8]' }
                : { text: 'Đang mở thi', cls: 'bg-[#E6F4EC] text-[#1B8A4B] border-[#A7F3D0]' };

              return (
                <div
                  key={ex.id}
                  className="bg-white border border-[#D4D4D8] rounded-[8px] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:border-[#A1A1AA] transition-colors"
                >
                  <div className="space-y-2 min-w-0">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <h3 className="text-[16.5px] font-bold text-[#18181B] truncate">
                        {ex.title}
                      </h3>
                      <span
                        className={`px-2 py-0.5 text-[11.5px] font-bold rounded-[4px] border ${statusBadge.cls}`}
                      >
                        {statusBadge.text}
                      </span>
                      {ex.pdfUrl ? (
                        <span className="px-2 py-0.5 text-[11.5px] font-medium rounded-[4px] bg-[#EEF2FF] text-[#3730A3] border border-[#C7D2FE]">
                          PDF: {ex.pdfName || 'Đề thi.pdf'}
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 text-[11.5px] font-medium rounded-[4px] bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA]">
                          Chưa có PDF
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[13px] text-[#52525B]">
                      <span className="inline-flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5" />
                        Mở đề: <b className="text-[#18181B]">{formatVnDateTimeDisplay(ex.openAt)}</b> ·{' '}
                        <b className="text-[#18181B]">{ex.durationMinutes} phút</b>{' '}
                        ({ex.timingMode === 'sync' ? 'Đồng loạt' : 'Tính giờ riêng'})
                      </span>
                      <span>
                        Số bài: <b className="text-[#18181B]">{ex.problemsConfig.length}</b> ({testedCount}/{ex.problemsConfig.length} bài đã có test)
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5" />
                        Danh sách thi: <b className="text-[#18181B]">{ex.roster.length} SBD</b>
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap shrink-0">
                    <button
                      type="button"
                      onClick={() => handleOpenExam(ex, 'setup')}
                      className="px-3 py-1.5 rounded-[6px] border border-[#D4D4D8] bg-white hover:bg-[#F4F4F6] text-[13px] font-semibold text-[#18181B] cursor-pointer"
                    >
                      Thiết lập
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenExam(ex, 'problems')}
                      className="px-3 py-1.5 rounded-[6px] border border-[#D4D4D8] bg-white hover:bg-[#F4F4F6] text-[13px] font-semibold text-[#18181B] cursor-pointer"
                    >
                      Bài & Test
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenExam(ex, 'roster')}
                      className="px-3 py-1.5 rounded-[6px] border border-[#D4D4D8] bg-white hover:bg-[#F4F4F6] text-[13px] font-semibold text-[#18181B] cursor-pointer"
                    >
                      DS SBD
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenExam(ex, 'results')}
                      className="px-3 py-1.5 rounded-[6px] bg-[#18181B] hover:bg-[#27272A] text-white text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Trophy className="w-3.5 h-3.5" />
                      Kết quả & Xếp hạng
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteExam(ex)}
                      className="p-2 rounded-[6px] border border-[#FECACA] text-[#D32F2F] hover:bg-[#FEF2F2] cursor-pointer"
                      title="Xóa kỳ thi thử"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // ============================================================================
  // GIAO DIỆN 2: CHI TIẾT / CẤU HÌNH KỲ THI THỬ (4 TAB)
  // ============================================================================
  const openMs = Date.parse(draft.openAt);
  const closePreviewIso = Number.isFinite(openMs)
    ? new Date(openMs + (Number(draft.durationMinutes) || 120) * 60 * 1000).toISOString()
    : null;

  return (
    <div className="space-y-5">
      {/* Thanh tiêu đề & thao tác nhanh */}
      <div className="bg-white border border-[#D4D4D8] rounded-[8px] p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => {
              setSelectedExamId(null);
              setDraft(null);
              void loadExams();
            }}
            className="p-2 rounded-[6px] border border-[#D4D4D8] hover:bg-[#F4F4F6] text-[#18181B] cursor-pointer shrink-0"
            title="Quay lại danh sách"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-[19px] font-extrabold text-[#18181B] truncate">
                {draft.title || 'Kỳ thi thử mới'}
              </h1>
              <span
                className={`px-2 py-0.5 rounded-[4px] text-[11.5px] font-bold border ${
                  draft.isPublished
                    ? 'bg-[#E6F4EC] text-[#1B8A4B] border-[#A7F3D0]'
                    : 'bg-[#F4F4F5] text-[#52525B] border-[#D4D4D8]'
                }`}
              >
                {draft.isPublished ? 'Đã công bố cho HS' : 'Bản nháp (HS chưa thấy)'}
              </span>
            </div>
            <p className="text-[12.5px] text-[#52525B] mt-0.5">
              Mở đề: {formatVnDateTimeDisplay(draft.openAt)} · Thời lượng: {draft.durationMinutes} phút · {draft.problemsConfig.length} bài · {draft.roster.length} SBD
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap shrink-0">
          <button
            type="button"
            disabled={isSaving}
            onClick={() => void handleTogglePublished()}
            className={`px-3.5 py-2 rounded-[6px] border text-[13.5px] font-semibold cursor-pointer transition-colors ${
              draft.isPublished
                ? 'border-[#F2C98A] bg-[#FFF8EC] text-[#B35F00] hover:bg-[#FFF1DC]'
                : 'border-[#1B8A4B] bg-[#E6F4EC] text-[#1B8A4B] hover:bg-[#D1FAE5]'
            }`}
          >
            {draft.isPublished ? 'Ẩn về Bản nháp' : 'Công bố cho HS'}
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={() => void handleSaveClick()}
            className="px-4 py-2 rounded-[6px] bg-[#D32F2F] hover:bg-[#B71C1C] disabled:opacity-60 text-white text-[13.5px] font-semibold inline-flex items-center gap-2 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            {isSaving ? 'Đang lưu...' : 'Lưu kỳ thi'}
          </button>
        </div>
      </div>

      {/* 4 Tabs */}
      <div className="flex items-center gap-1 border-b border-[#D4D4D8] overflow-x-auto">
        {(
          [
            { id: 'setup', label: '1. Đề PDF & Lịch thi' },
            { id: 'problems', label: `2. Bài thi & Nạp Test (${draft.problemsConfig.length})` },
            { id: 'roster', label: `3. Danh sách thi SBD (${draft.roster.length})` },
            { id: 'results', label: '4. Kết quả & Xếp hạng' },
          ] as Array<{ id: EditorTab; label: string }>
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`px-4 py-2.5 text-[13.5px] font-semibold whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
              activeTab === t.id
                ? 'border-[#D32F2F] text-[#D32F2F] bg-white rounded-t-[6px]'
                : 'border-transparent text-[#52525B] hover:text-[#18181B]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: ĐỀ PDF & LỊCH THI */}
      {activeTab === 'setup' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-6 space-y-5">
            <div className="bg-white border border-[#D4D4D8] rounded-[8px] p-5 space-y-4">
              <h2 className="text-[15.5px] font-bold text-[#18181B]">Thông tin & Thời gian thi</h2>

              <div>
                <label className="block text-[13px] font-semibold text-[#18181B] mb-1.5">
                  Tên kỳ thi thử <span className="text-[#D32F2F]">*</span>
                </label>
                <input
                  type="text"
                  value={draft.title}
                  onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                  placeholder="VD: Thi thử HSG Tin học tỉnh lần 1"
                  className="w-full px-3 py-2 rounded-[6px] border border-[#D4D4D8] text-[14px] focus:outline-none focus:border-[#D32F2F]"
                />
              </div>

              <div>
                <label className="block text-[13px] font-semibold text-[#18181B] mb-1.5">
                  Ghi chú / Quy chế phòng thi (tùy chọn)
                </label>
                <textarea
                  rows={2}
                  value={draft.description}
                  onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                  placeholder="VD: Thí sinh tạo thư mục SBD0x, lưu file BAI1.cpp, BAI2.cpp... Chỉ được nộp 1 lần."
                  className="w-full px-3 py-2 rounded-[6px] border border-[#D4D4D8] text-[13.5px] focus:outline-none focus:border-[#D32F2F]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[13px] font-semibold text-[#18181B] mb-1.5">
                    Ngày giờ mở đề (Giờ VN)
                  </label>
                  <input
                    type="datetime-local"
                    value={toVnDateTimeInput(draft.openAt)}
                    onChange={(e) =>
                      setDraft({ ...draft, openAt: fromVnDateTimeInput(e.target.value) })
                    }
                    className="w-full px-3 py-2 rounded-[6px] border border-[#D4D4D8] text-[13.5px] focus:outline-none focus:border-[#D32F2F]"
                  />
                </div>
                <div>
                  <label className="block text-[13px] font-semibold text-[#18181B] mb-1.5">
                    Thời gian làm bài (phút)
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={600}
                    value={draft.durationMinutes}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        durationMinutes: Math.max(1, parseInt(e.target.value || '0', 10) || 120),
                      })
                    }
                    className="w-full px-3 py-2 rounded-[6px] border border-[#D4D4D8] text-[13.5px] focus:outline-none focus:border-[#D32F2F]"
                  />
                  <div className="flex flex-wrap gap-1.5 mt-1.5">
                    {[60, 90, 120, 150, 180].map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setDraft({ ...draft, durationMinutes: m })}
                        className={`px-2 py-0.5 rounded-[4px] text-[11.5px] font-semibold border cursor-pointer ${
                          draft.durationMinutes === m
                            ? 'bg-[#18181B] text-white border-[#18181B]'
                            : 'bg-[#F4F4F5] text-[#52525B] border-[#E4E4E7] hover:text-[#18181B]'
                        }`}
                      >
                        {m}p
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-[13px] font-semibold text-[#18181B] mb-1.5">
                  Chế độ tính giờ
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="flex items-start gap-2.5 p-3 rounded-[6px] border border-[#D4D4D8] cursor-pointer hover:bg-[#FAFAFA]">
                    <input
                      type="radio"
                      name="timingMode"
                      checked={draft.timingMode === 'sync'}
                      onChange={() => setDraft({ ...draft, timingMode: 'sync' })}
                      className="mt-1 accent-[#D32F2F]"
                    />
                    <div className="text-[12.5px]">
                      <div className="font-bold text-[#18181B]">Đồng loạt (Khuyên dùng)</div>
                      <div className="text-[#52525B]">
                        Đóng đề chung lúc {formatVnDateTimeDisplay(closePreviewIso)}
                      </div>
                    </div>
                  </label>
                  <label className="flex items-start gap-2.5 p-3 rounded-[6px] border border-[#D4D4D8] cursor-pointer hover:bg-[#FAFAFA]">
                    <input
                      type="radio"
                      name="timingMode"
                      checked={draft.timingMode === 'individual'}
                      onChange={() => setDraft({ ...draft, timingMode: 'individual' })}
                      className="mt-1 accent-[#D32F2F]"
                    />
                    <div className="text-[12.5px]">
                      <div className="font-bold text-[#18181B]">Đếm ngược riêng</div>
                      <div className="text-[#52525B]">
                        Mỗi HS được {draft.durationMinutes}p kể từ lúc bấm Vào thi
                      </div>
                    </div>
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-[13px] font-semibold text-[#18181B] mb-1.5">
                  Đối tượng học sinh được thi
                </label>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setDraft({ ...draft, audienceClassIds: [] })}
                    className={`px-3 py-1.5 rounded-[6px] text-[12.5px] font-semibold border cursor-pointer ${
                      draft.audienceClassIds.length === 0
                        ? 'bg-[#D32F2F] text-white border-[#D32F2F]'
                        : 'bg-white text-[#18181B] border-[#D4D4D8]'
                    }`}
                  >
                    Tất cả học sinh đăng nhập
                  </button>
                  {classes.map((cls) => {
                    const checked = draft.audienceClassIds.includes(cls.id);
                    return (
                      <button
                        key={cls.id}
                        type="button"
                        onClick={() => {
                          const next = checked
                            ? draft.audienceClassIds.filter((id) => id !== cls.id)
                            : [...draft.audienceClassIds, cls.id];
                          setDraft({ ...draft, audienceClassIds: next });
                        }}
                        className={`px-3 py-1.5 rounded-[6px] text-[12.5px] font-semibold border cursor-pointer ${
                          checked
                            ? 'bg-[#18181B] text-white border-[#18181B]'
                            : 'bg-white text-[#52525B] border-[#D4D4D8] hover:text-[#18181B]'
                        }`}
                      >
                        {cls.className}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 space-y-5">
            <div className="bg-white border border-[#D4D4D8] rounded-[8px] p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-[15.5px] font-bold text-[#18181B]">Đề thi PDF</h2>
                  <p className="text-[12.5px] text-[#52525B]">
                    File PDF được lưu trên CDN, học sinh chỉ mở được khi đến đúng giờ thi.
                  </p>
                </div>
                <input
                  ref={pdfInputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  className="hidden"
                  onChange={(e) => {
                    void handlePdfUpload(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  disabled={isUploadingPdf}
                  onClick={() => pdfInputRef.current?.click()}
                  className="px-3.5 py-2 rounded-[6px] border border-[#D4D4D8] bg-white hover:bg-[#F4F4F6] text-[13px] font-semibold text-[#18181B] inline-flex items-center gap-2 cursor-pointer shrink-0"
                >
                  <Upload className="w-4 h-4 text-[#D32F2F]" />
                  {isUploadingPdf ? 'Đang tải...' : draft.pdfUrl ? 'Thay file PDF' : 'Tải lên PDF'}
                </button>
              </div>

              {draft.pdfUrl ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-[6px] bg-[#F4F4F5] border border-[#E4E4E7] text-[13px]">
                    <span className="inline-flex items-center gap-2 font-semibold text-[#18181B] truncate">
                      <FileText className="w-4 h-4 text-[#D32F2F] shrink-0" />
                      <span className="truncate">{draft.pdfName || 'De-thi.pdf'}</span>
                    </span>
                    <a
                      href={draft.pdfUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[#D32F2F] font-semibold hover:underline shrink-0"
                    >
                      Mở tab mới <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                  <iframe
                    src={draft.pdfUrl}
                    title="Xem trước đề thi PDF"
                    className="w-full h-[460px] rounded-[6px] border border-[#D4D4D8] bg-[#F4F4F5]"
                  />
                </div>
              ) : (
                <div
                  onClick={() => pdfInputRef.current?.click()}
                  className="border-2 border-dashed border-[#D4D4D8] hover:border-[#D32F2F] rounded-[8px] p-12 text-center cursor-pointer transition-colors bg-[#FAFAFA]"
                >
                  <FileText className="w-9 h-9 text-[#A1A1AA] mx-auto mb-2.5" />
                  <div className="text-[14px] font-bold text-[#18181B]">
                    Bấm để chọn file Đề thi (.PDF)
                  </div>
                  <div className="text-[12.5px] text-[#52525B] mt-1">
                    Hỗ trợ dung lượng tối đa 25 MB.
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: BÀI THI & NẠP TEST */}
      {activeTab === 'problems' && (
        <div className="bg-white border border-[#D4D4D8] rounded-[8px] p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#E4E4E7]">
            <div>
              <h2 className="text-[15.5px] font-bold text-[#18181B]">
                Danh sách bài thi & Bộ test chấm điểm
              </h2>
              <p className="text-[12.5px] text-[#52525B] mt-0.5">
                Đặt tên từng bài khớp với tên file học sinh nộp trong thư mục SBD0x (vd: BAI1.cpp, BAI2.cpp...).
              </p>
            </div>
            <div className="flex items-center gap-2.5">
              <label className="text-[13px] font-semibold text-[#18181B] whitespace-nowrap">
                Số lượng bài:
              </label>
              <select
                value={draft.problemsConfig.length}
                onChange={(e) => handleChangeProblemCount(parseInt(e.target.value, 10))}
                className="px-3 py-1.5 rounded-[6px] border border-[#D4D4D8] text-[13.5px] font-semibold bg-white"
              >
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                  <option key={n} value={n}>
                    {n} bài
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13.5px]">
              <thead>
                <tr className="border-b border-[#E4E4E7] text-[#52525B] text-[12px] uppercase">
                  <th className="py-2.5 px-3 w-14">STT</th>
                  <th className="py-2.5 px-3">Tên bài / Tên file code</th>
                  <th className="py-2.5 px-3 w-32">Thang điểm</th>
                  <th className="py-2.5 px-3 w-36">Giới hạn (giây)</th>
                  <th className="py-2.5 px-3 w-44">Bộ test hiện tại</th>
                  <th className="py-2.5 px-3 text-right w-40">Nạp Test</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F4F4F5]">
                {draft.problemsConfig.map((pc, idx) => (
                  <tr key={pc.problemId || idx} className="hover:bg-[#FAFAFA]">
                    <td className="py-3 px-3 font-mono font-bold text-[#52525B]">#{idx + 1}</td>
                    <td className="py-3 px-3">
                      <input
                        type="text"
                        value={pc.code}
                        onChange={(e) => {
                          const val = e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '');
                          const next = [...draft.problemsConfig];
                          next[idx] = { ...pc, code: val, title: val };
                          setDraft({ ...draft, problemsConfig: next });
                        }}
                        placeholder={`BAI${idx + 1}`}
                        className="w-full max-w-[220px] px-2.5 py-1.5 rounded-[6px] border border-[#D4D4D8] font-mono font-bold text-[#18181B] focus:outline-none focus:border-[#D32F2F]"
                      />
                    </td>
                    <td className="py-3 px-3">
                      <input
                        type="number"
                        step="0.5"
                        min={0.5}
                        value={pc.maxPoints}
                        onChange={(e) => {
                          const next = [...draft.problemsConfig];
                          next[idx] = {
                            ...pc,
                            maxPoints: Math.max(0.5, parseFloat(e.target.value || '10') || 10),
                          };
                          setDraft({ ...draft, problemsConfig: next });
                        }}
                        className="w-24 px-2.5 py-1.5 rounded-[6px] border border-[#D4D4D8] font-mono text-[#18181B]"
                      />
                    </td>
                    <td className="py-3 px-3">
                      <input
                        type="number"
                        step="0.5"
                        min={0.5}
                        max={5}
                        value={pc.timeLimit}
                        onChange={(e) => {
                          const next = [...draft.problemsConfig];
                          next[idx] = {
                            ...pc,
                            timeLimit: Math.max(0.5, Math.min(5, parseFloat(e.target.value || '1') || 1)),
                          };
                          setDraft({ ...draft, problemsConfig: next });
                        }}
                        className="w-24 px-2.5 py-1.5 rounded-[6px] border border-[#D4D4D8] font-mono text-[#18181B]"
                      />
                    </td>
                    <td className="py-3 px-3">
                      {pc.testCount > 0 ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[4px] bg-[#E6F4EC] text-[#1B8A4B] text-[12px] font-bold">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {pc.testCount} test
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[4px] bg-[#FFF8EC] text-[#B35F00] text-[12px] font-bold">
                          Chưa có test
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => void handleOpenTestModal(idx)}
                        className="px-3 py-1.5 rounded-[6px] bg-[#18181B] hover:bg-[#27272A] text-white text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <FolderArchive className="w-3.5 h-3.5" />
                        Nạp Test
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: CỬA SỔ DANH SÁCH THI (SBD) */}
      {activeTab === 'roster' && (
        <div className="bg-white border border-[#D4D4D8] rounded-[8px] p-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-[#E4E4E7]">
            <div>
              <h2 className="text-[15.5px] font-bold text-[#18181B]">
                Cửa sổ Danh sách thí sinh (SBD & Họ và Tên)
              </h2>
              <p className="text-[12.5px] text-[#52525B] mt-0.5">
                Khi học sinh nộp thư mục mang tên SBD0x, hệ thống sẽ tự đối chiếu đúng Họ và Tên từ danh sách này.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowPasteBox((v) => !v)}
                className="px-3 py-1.5 rounded-[6px] border border-[#D4D4D8] bg-white hover:bg-[#F4F4F6] text-[12.5px] font-semibold text-[#18181B] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                Dán từ Excel
              </button>
              <input
                ref={excelRosterInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                onChange={(e) => {
                  void handleExcelRosterImport(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => excelRosterInputRef.current?.click()}
                className="px-3 py-1.5 rounded-[6px] border border-[#D4D4D8] bg-white hover:bg-[#F4F4F6] text-[12.5px] font-semibold text-[#18181B] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Nhập Excel (.xlsx)
              </button>
              <button
                type="button"
                onClick={() => mockExamService.downloadRosterTemplateExcel()}
                className="px-3 py-1.5 rounded-[6px] border border-[#D4D4D8] bg-white hover:bg-[#F4F4F6] text-[12.5px] font-semibold text-[#52525B] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                File mẫu
              </button>
              {draft.roster.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    openConfirmModal({
                      title: 'Xóa toàn bộ danh sách SBD',
                      message: `Xóa toàn bộ ${draft.roster.length} thí sinh khỏi danh sách SBD của kỳ thi này?`,
                      confirmLabel: 'Xóa hết',
                      onConfirm: () => setDraft({ ...draft, roster: [] }),
                    })
                  }
                  className="px-3 py-1.5 rounded-[6px] border border-[#FECACA] text-[#D32F2F] hover:bg-[#FEF2F2] text-[12.5px] font-semibold cursor-pointer"
                >
                  Xóa hết
                </button>
              )}
            </div>
          </div>

          {showPasteBox && (
            <div className="p-4 rounded-[8px] bg-[#FAFAFA] border border-[#D4D4D8] space-y-2.5">
              <div className="text-[12.5px] font-semibold text-[#18181B]">
                Dán danh sách từ Excel hoặc văn bản (mỗi dòng 1 thí sinh: <span className="font-mono">SBD01[Tab]Nguyễn Văn An</span>)
              </div>
              <textarea
                rows={5}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder={'SBD01\tNguyễn Văn An\nSBD02\tTrần Thị Bình\nSBD03 - Lê Hoàng Cường'}
                className="w-full px-3 py-2 rounded-[6px] border border-[#D4D4D8] font-mono text-[13px] bg-white"
              />
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] text-[#52525B]">
                  Nhận diện hợp lệ: <b>{parseRosterText(pasteText).length}</b> thí sinh
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowPasteBox(false)}
                    className="px-3 py-1.5 rounded-[6px] border border-[#D4D4D8] bg-white text-[12.5px] font-semibold cursor-pointer"
                  >
                    Đóng
                  </button>
                  <button
                    type="button"
                    onClick={handleApplyPasteRoster}
                    className="px-3.5 py-1.5 rounded-[6px] bg-[#18181B] text-white text-[12.5px] font-semibold cursor-pointer"
                  >
                    Áp dụng vào danh sách
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Thêm nhanh 1 dòng */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <input
              type="text"
              value={newSbd}
              onChange={(e) => setNewSbd(e.target.value.toUpperCase())}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleAddSingleRoster();
              }}
              placeholder="SBD (vd: SBD01)"
              className="sm:w-44 px-3 py-2 rounded-[6px] border border-[#D4D4D8] font-mono text-[13.5px] font-bold uppercase focus:outline-none focus:border-[#D32F2F]"
            />
            <input
              type="text"
              value={newFullName}
              onChange={(e) => setNewFullName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleAddSingleRoster();
              }}
              placeholder="Họ và Tên thí sinh (vd: Nguyễn Văn An)"
              className="flex-1 px-3 py-2 rounded-[6px] border border-[#D4D4D8] text-[13.5px] focus:outline-none focus:border-[#D32F2F]"
            />
            <button
              type="button"
              onClick={handleAddSingleRoster}
              className="px-4 py-2 rounded-[6px] bg-[#18181B] hover:bg-[#27272A] text-white text-[13.5px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Thêm thí sinh
            </button>
          </div>

          {draft.roster.length > 0 && (
            <div className="relative max-w-xs">
              <Search className="w-4 h-4 text-[#A1A1AA] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={rosterSearch}
                onChange={(e) => setRosterSearch(e.target.value)}
                placeholder="Tìm theo SBD hoặc Họ tên..."
                className="w-full pl-9 pr-3 py-1.5 rounded-[6px] border border-[#D4D4D8] text-[13px]"
              />
            </div>
          )}

          <div className="overflow-x-auto border border-[#E4E4E7] rounded-[6px]">
            <table className="w-full text-left border-collapse text-[13.5px]">
              <thead>
                <tr className="bg-[#FAFAFA] border-b border-[#E4E4E7] text-[#52525B] text-[12px] uppercase">
                  <th className="py-2.5 px-3 w-16">STT</th>
                  <th className="py-2.5 px-3 w-40">Số báo danh</th>
                  <th className="py-2.5 px-3">Họ và Tên</th>
                  <th className="py-2.5 px-3 text-right w-36">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F4F4F5]">
                {filteredRoster.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-[#52525B]">
                      {draft.roster.length === 0
                        ? 'Chưa có thí sinh nào trong danh sách thi. Hãy thêm trực tiếp hoặc dán/nhập từ Excel.'
                        : 'Không tìm thấy thí sinh khớp bộ lọc.'}
                    </td>
                  </tr>
                ) : (
                  filteredRoster.map((entry, idx) => {
                    const isEditing = editingRosterSbd === entry.sbd;
                    return (
                      <tr key={entry.sbd} className="hover:bg-[#FAFAFA]">
                        <td className="py-2.5 px-3 text-[#52525B] font-mono">{idx + 1}</td>
                        <td className="py-2.5 px-3 font-mono font-bold text-[#18181B]">
                          {entry.sbd}
                        </td>
                        <td className="py-2.5 px-3 text-[#18181B]">
                          {isEditing ? (
                            <input
                              type="text"
                              value={editRosterName}
                              onChange={(e) => setEditRosterName(e.target.value)}
                              className="w-full max-w-sm px-2.5 py-1 rounded-[4px] border border-[#D32F2F] text-[13.5px]"
                              autoFocus
                            />
                          ) : (
                            entry.fullName
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right space-x-2">
                          {isEditing ? (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  const clean = editRosterName.replace(/\s+/g, ' ').trim();
                                  if (!clean) return;
                                  setDraft({
                                    ...draft,
                                    roster: draft.roster.map((r) =>
                                      r.sbd === entry.sbd ? { ...r, fullName: clean } : r
                                    ),
                                  });
                                  setEditingRosterSbd(null);
                                }}
                                className="text-[12.5px] font-semibold text-[#1B8A4B] hover:underline cursor-pointer"
                              >
                                Lưu
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingRosterSbd(null)}
                                className="text-[12.5px] font-semibold text-[#52525B] hover:underline cursor-pointer"
                              >
                                Hủy
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingRosterSbd(entry.sbd);
                                  setEditRosterName(entry.fullName);
                                }}
                                className="text-[12.5px] font-semibold text-[#18181B] hover:underline cursor-pointer"
                              >
                                Sửa
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setDraft({
                                    ...draft,
                                    roster: draft.roster.filter((r) => r.sbd !== entry.sbd),
                                  })
                                }
                                className="text-[12.5px] font-semibold text-[#D32F2F] hover:underline cursor-pointer"
                              >
                                Xóa
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: KẾT QUẢ & XẾP HẠNG */}
      {activeTab === 'results' && (
        <div className="space-y-4">
          {/* Thẻ tóm tắt */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="bg-white border border-[#D4D4D8] rounded-[8px] p-4">
              <div className="text-[12px] text-[#52525B] font-medium">Sĩ số SBD</div>
              <div className="text-[22px] font-extrabold text-[#18181B] mt-1 font-mono">
                {resultStats.totalRoster}
              </div>
            </div>
            <div className="bg-white border border-[#D4D4D8] rounded-[8px] p-4">
              <div className="text-[12px] text-[#52525B] font-medium">Đã nộp bài</div>
              <div className="text-[22px] font-extrabold text-[#1B8A4B] mt-1 font-mono">
                {resultStats.submittedCount}
              </div>
            </div>
            <div className="bg-white border border-[#D4D4D8] rounded-[8px] p-4">
              <div className="text-[12px] text-[#52525B] font-medium">Đang chấm</div>
              <div className="text-[22px] font-extrabold text-[#B35F00] mt-1 font-mono">
                {resultStats.gradingCount}
              </div>
            </div>
            <div className="bg-white border border-[#D4D4D8] rounded-[8px] p-4">
              <div className="text-[12px] text-[#52525B] font-medium">Điểm trung bình</div>
              <div className="text-[22px] font-extrabold text-[#18181B] mt-1 font-mono">
                {resultStats.avg}
              </div>
            </div>
            <div className="bg-white border border-[#D4D4D8] rounded-[8px] p-4">
              <div className="text-[12px] text-[#52525B] font-medium">Điểm cao nhất</div>
              <div className="text-[22px] font-extrabold text-[#D32F2F] mt-1 font-mono">
                {resultStats.maxScore}
              </div>
            </div>
          </div>

          <div className="bg-white border border-[#D4D4D8] rounded-[8px] p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative max-w-xs w-full">
                <Search className="w-4 h-4 text-[#A1A1AA] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={resultSearch}
                  onChange={(e) => setResultSearch(e.target.value)}
                  placeholder="Tìm SBD hoặc Họ tên..."
                  className="w-full pl-9 pr-3 py-1.5 rounded-[6px] border border-[#D4D4D8] text-[13px]"
                />
              </div>

              <div className="flex items-center gap-2.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => void loadResultsForExam(draft.id)}
                  className="px-3.5 py-2 rounded-[6px] border border-[#D4D4D8] bg-white hover:bg-[#F4F4F6] text-[13px] font-semibold text-[#18181B] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 ${isLoadingResults ? 'animate-spin' : ''}`} />
                  Cập nhật điểm
                </button>
                <button
                  type="button"
                  onClick={() => mockExamService.exportScoreboardExcel(draft, scoreboardRows)}
                  className="px-4 py-2 rounded-[6px] bg-[#1B8A4B] hover:bg-[#15733D] text-white text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  Xuất Excel (.xlsx)
                </button>
              </div>
            </div>

            <div className="overflow-x-auto border border-[#E4E4E7] rounded-[6px]">
              <table className="w-full text-left border-collapse text-[13.5px]">
                <thead>
                  <tr className="bg-[#FAFAFA] border-b border-[#E4E4E7] text-[#52525B] text-[12px] uppercase">
                    <th className="py-2.5 px-3 w-16 text-center">Hạng</th>
                    <th className="py-2.5 px-3 w-28">SBD</th>
                    <th className="py-2.5 px-3 min-w-[180px]">Họ và Tên</th>
                    {draft.problemsConfig.map((pc) => (
                      <th key={pc.code} className="py-2.5 px-3 text-center whitespace-nowrap">
                        {pc.code} <span className="font-normal">({pc.maxPoints}đ)</span>
                      </th>
                    ))}
                    <th className="py-2.5 px-3 text-center whitespace-nowrap">Tổng điểm</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Trạng thái / Nộp lúc</th>
                    <th className="py-2.5 px-3 text-right w-20">Xử lý</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F4F4F5]">
                  {filteredScoreboard.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6 + draft.problemsConfig.length}
                        className="py-10 text-center text-[#52525B]"
                      >
                        Chưa có dữ liệu thí sinh hoặc bài nộp.
                      </td>
                    </tr>
                  ) : (
                    filteredScoreboard.map((row) => (
                      <tr key={`${row.sbd}_${row.attemptId || 'r'}`} className="hover:bg-[#FAFAFA]">
                        <td className="py-2.5 px-3 text-center font-mono font-extrabold">
                          {row.rank === 1 ? (
                            <span className="inline-block px-2 py-0.5 rounded-[4px] bg-[#FEF3C7] text-[#B45309]">
                              #1
                            </span>
                          ) : row.rank !== null ? (
                            `#${row.rank}`
                          ) : (
                            <span className="text-[#A1A1AA]">—</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-mono font-bold text-[#18181B]">
                          {row.sbd}
                        </td>
                        <td className="py-2.5 px-3 font-medium text-[#18181B]">{row.fullName}</td>
                        {draft.problemsConfig.map((pc) => {
                          const cell = row.problemScores[normalizeProblemCode(pc.code)];
                          if (!cell || cell.status === 'MISSING') {
                            return (
                              <td key={pc.code} className="py-2.5 px-3 text-center text-[#A1A1AA] font-mono">
                                —
                              </td>
                            );
                          }
                          if (cell.status === 'PENDING' || cell.status === 'RUNNING') {
                            return (
                              <td key={pc.code} className="py-2.5 px-3 text-center text-[#B35F00] text-[12px] font-semibold">
                                Đang chấm...
                              </td>
                            );
                          }
                          const isFull = cell.maxPoints > 0 && cell.pointsEarned >= cell.maxPoints - 1e-6;
                          return (
                            <td key={pc.code} className="py-2.5 px-3 text-center font-mono">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => void handleOpenCellDetail(cell.submissionId)}
                                  className={`px-2 py-0.5 rounded-[4px] font-bold cursor-pointer hover:underline ${
                                    isFull
                                      ? 'bg-[#E6F4EC] text-[#1B8A4B]'
                                      : cell.pointsEarned > 0
                                      ? 'bg-[#FFF8EC] text-[#B35F00]'
                                      : 'bg-[#FEF2F2] text-[#D32F2F]'
                                  }`}
                                  title="Xem code & chi tiết test"
                                >
                                  {cell.pointsEarned}
                                </button>
                                {cell.submissionId && (
                                  <button
                                    type="button"
                                    onClick={() => void handleRegradeCell(cell.submissionId!)}
                                    className="p-1 text-[#A1A1AA] hover:text-[#18181B] cursor-pointer"
                                    title="Chấm lại bài này"
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                  </button>
                                )}
                              </div>
                            </td>
                          );
                        })}
                        <td className="py-2.5 px-3 text-center font-mono font-extrabold text-[14.5px] text-[#18181B]">
                          {row.attemptStatus === 'SUBMITTED' ? row.totalPoints : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-[12.5px]">
                          {row.attemptStatus === 'SUBMITTED' ? (
                            <div>
                              <span className="font-semibold text-[#1B8A4B]">Đã nộp</span>
                              {row.autoSubmitted && (
                                <span className="ml-1.5 px-1.5 py-0.5 rounded-[4px] bg-[#FFF8EC] text-[#B35F00] text-[11px] font-bold">
                                  Tự thu
                                </span>
                              )}
                              <div className="text-[11.5px] text-[#52525B]">
                                {formatVnDateTimeDisplay(row.submittedAt)}
                              </div>
                            </div>
                          ) : row.attemptStatus === 'IN_PROGRESS' ? (
                            <span className="text-[#B35F00] font-semibold">Đang làm bài</span>
                          ) : (
                            <span className="text-[#A1A1AA]">Chưa vào thi</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          {row.attemptId && (
                            <button
                              type="button"
                              onClick={() => handleResetAttempt(row)}
                              className="text-[12px] font-semibold text-[#D32F2F] hover:underline cursor-pointer"
                              title="Xóa lượt nộp để thí sinh thi lại"
                            >
                              Mở lại
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Modal Nạp Test cho từng bài trong kỳ thi */}
      {testModalProblemObj && testModalProblemIdx !== null && (
        <TestCaseManagerModal
          problem={testModalProblemObj}
          onClose={() => setTestModalProblemIdx(null)}
          onCustomSave={async ({ timeLimit, memoryLimit, totalPoints, testCases, savePointerTestCases }) => {
            const cfg = draft.problemsConfig[testModalProblemIdx];
            const updatedProblem: Problem = {
              ...testModalProblemObj,
              timeLimit,
              memoryLimit,
              totalPoints,
              testCases,
              updatedAt: new Date().toISOString(),
            };
            if (savePointerTestCases) {
              await Promise.all([
                apiService.saveProblem(updatedProblem),
                apiService.saveTestCases(updatedProblem.id, testCases),
              ]);
            } else {
              await apiService.saveProblem(updatedProblem);
            }
            const nextConfigs = draft.problemsConfig.map((p, i) =>
              i === testModalProblemIdx
                ? {
                    ...p,
                    timeLimit,
                    memoryLimit,
                    maxPoints: totalPoints,
                    testCount: testCases.length,
                  }
                : p
            );
            const nextDraft: MockExam = { ...draft, problemsConfig: nextConfigs };
            await persistDraft(nextDraft, true);
            showToast(
              'Đã lưu bộ Test',
              `Bài ${cfg.code} đã cập nhật ${testCases.length} test (${totalPoints}đ).`,
              'success'
            );
          }}
        />
      )}

      {/* Modal xem chi tiết bài nộp & code của thí sinh */}
      {(detailSubmission || isLoadingDetailSub) && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setDetailSubmission(null);
          }}
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-[#D4D4D8] rounded-[10px] max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-[#E4E4E7] flex items-center justify-between">
              <div className="flex items-center gap-2.5 min-w-0">
                <Eye className="w-4 h-4 text-[#D32F2F] shrink-0" />
                <h3 className="text-[16px] font-bold text-[#18181B] truncate">
                  {detailSubmission
                    ? `${detailSubmission.userName} · ${detailSubmission.problemCode} (${detailSubmission.totalPointsEarned}/${detailSubmission.maxTotalPoints}đ)`
                    : 'Đang tải chi tiết...'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDetailSubmission(null)}
                className="p-1.5 rounded-[6px] hover:bg-[#F4F4F5] text-[#52525B] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-5">
              {isLoadingDetailSub && !detailSubmission ? (
                <div className="py-10 text-center text-[#52525B]">Đang tải code và chi tiết test...</div>
              ) : (
                detailSubmission && (
                  <>
                    {detailSubmission.sourceCode && (
                      <div>
                        <div className="text-[12.5px] font-bold text-[#52525B] mb-1.5">
                          Mã nguồn đã nộp ({detailSubmission.language.toUpperCase()})
                        </div>
                        <pre className="p-3.5 rounded-[6px] bg-[#1F1F23] text-[#E4E4E7] font-mono text-[12.5px] overflow-x-auto max-h-72">
                          {detailSubmission.sourceCode}
                        </pre>
                      </div>
                    )}
                    <ThemisGradingTable
                      submission={detailSubmission}
                      isGrading={
                        detailSubmission.status === 'PENDING' ||
                        detailSubmission.status === 'RUNNING'
                      }
                      showDetails
                    />
                  </>
                )
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
