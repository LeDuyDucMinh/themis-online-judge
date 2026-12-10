import React, { useState, useMemo, useEffect } from 'react';
import { useJudge } from '../../context/JudgeContext';
import { useUnifiedFeatures } from '../../context/UnifiedFeatureContext';
import type {
  SelfStudyPackage,
  SelfStudyProblem,
  SelfStudyProblemHints,
  SelfStudySession,
  SelfStudyTestNote,
} from '../../types/unified';
import {
  X,
  Plus,
  Trash2,
  ArrowLeft,
  Lock,
  Unlock,
  Pencil,
  Check,
} from 'lucide-react';

// ================================================================
// SLIDE-OVER DRAWER: SỬA GỢI Ý 3 BẬC + LỜI GIẢI + GHI CHÚ TEST
// Dùng chung từ Soạn buổi học VÀ từ Hộp câu hỏi (không nhảy trang!)
// ================================================================
export const HintEditorDrawer: React.FC<{
  pkg: SelfStudyPackage;
  problemCode: string;
  onClose: () => void;
}> = ({ pkg, problemCode, onClose }) => {
  const { showToast } = useJudge();
  const { updateProblemHints } = useUnifiedFeatures();

  const targetProb: SelfStudyProblem | undefined = useMemo(() => {
    return pkg.stages
      .flatMap((st) => st.sessions)
      .flatMap((s) => s.problems)
      .find((p) => p.code.toUpperCase() === problemCode.toUpperCase());
  }, [pkg.stages, problemCode]);

  const [hintForm, setHintForm] = useState<SelfStudyProblemHints>({
    level1: '',
    level2: '',
    level2AfterFails: 6,
    level3: '',
    level3AfterFails: 10,
    level3AfterHours: 24,
    fullSolutionText: '',
    fullSolutionCode: '',
  });
  const [testNotesForm, setTestNotesForm] = useState<SelfStudyTestNote[]>([]);
  const [newTestRange, setNewTestRange] = useState('');
  const [newTestNoteText, setNewTestNoteText] = useState('');

  useEffect(() => {
    if (targetProb) {
      setHintForm({ ...targetProb.hints });
      setTestNotesForm(targetProb.testNotes.map((t) => ({ ...t })));
    }
    setNewTestRange('');
    setNewTestNoteText('');
  }, [targetProb, problemCode]);

  const handleSave = () => {
    updateProblemHints(pkg.id, problemCode, hintForm, testNotesForm);
    showToast(
      `Đã lưu gợi ý cho ${problemCode}`,
      'Gợi ý 3 bậc, lời giải mẫu và ghi chú theo test đã đồng bộ ngay sang màn Học sinh.',
      'success'
    );
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[580px] h-full bg-[#FFFFFF] border-l border-[#D4D4D8] shadow-2xl flex flex-col text-[#18181B] animate-in slide-in-from-right duration-150"
      >
        {/* Header cố định */}
        <div className="px-6 py-4 border-b border-[#D4D4D8] flex items-start justify-between gap-4 shrink-0 bg-[#FAFAFA]">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="fj-pill fj-pill-red font-mono">{problemCode}</span>
              <span className="text-[12.5px] text-[#52525B]">Gợi ý theo số lần nộp sai</span>
            </div>
            <h3 className="text-[19px] font-bold text-[#18181B] mt-1 truncate">
              {targetProb?.title || 'Chỉnh sửa gợi ý bài luyện tập'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#52525B] hover:text-[#18181B] hover:bg-[#F4F4F5] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Nội dung cuộn */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          <div>
            <label className="block text-[13.5px] font-bold text-[#18181B] mb-1.5">
              Bậc 1 · Hướng nghĩ <span className="font-normal text-[#52525B]">(mở từ đầu)</span>
            </label>
            <textarea
              rows={2}
              value={hintForm.level1}
              onChange={(e) => setHintForm((f) => ({ ...f, level1: e.target.value }))}
              placeholder="Gợi mở hướng suy nghĩ ban đầu..."
              className="w-full px-3.5 py-2.5 rounded-[8px] border border-[#D4D4D8] bg-white text-[14px] focus:outline-none focus:border-[#18181B]"
            />
          </div>

          <div>
            <label className="block text-[13.5px] font-bold text-[#18181B] mb-1.5">
              Bậc 2 · Thuật toán{' '}
              <span className="font-normal text-[#52525B]">
                (mở sau {hintForm.level2AfterFails} lần nộp sai)
              </span>
            </label>
            <textarea
              rows={2}
              value={hintForm.level2}
              onChange={(e) => setHintForm((f) => ({ ...f, level2: e.target.value }))}
              placeholder="Nêu công thức hoặc ý tưởng thuật toán chính..."
              className="w-full px-3.5 py-2.5 rounded-[8px] border border-[#D4D4D8] bg-white text-[14px] focus:outline-none focus:border-[#18181B]"
            />
          </div>

          <div>
            <label className="block text-[13.5px] font-bold text-[#18181B] mb-1.5">
              Bậc 3 · Khung code{' '}
              <span className="font-normal text-[#52525B]">
                (mở sau {hintForm.level3AfterFails} lần sai hoặc {hintForm.level3AfterHours} giờ)
              </span>
            </label>
            <textarea
              rows={3}
              value={hintForm.level3}
              onChange={(e) => setHintForm((f) => ({ ...f, level3: e.target.value }))}
              placeholder="long long n; cin >> n; ..."
              className="w-full px-3.5 py-2.5 rounded-[8px] border border-[#D4D4D8] bg-white text-[13.5px] font-mono focus:outline-none focus:border-[#18181B]"
            />
          </div>

          <div className="pt-3 border-t border-[#E4E4E7] space-y-4">
            <div>
              <label className="block text-[13.5px] font-bold text-[#18181B] mb-1.5">
                Lời giải đầy đủ <span className="font-normal text-[#52525B]">(mở sau khi AC)</span>
              </label>
              <textarea
                rows={2}
                value={hintForm.fullSolutionText}
                onChange={(e) => setHintForm((f) => ({ ...f, fullSolutionText: e.target.value }))}
                placeholder="Giải thích ngắn gọn lời giải chuẩn..."
                className="w-full px-3.5 py-2.5 rounded-[8px] border border-[#D4D4D8] bg-white text-[14px] focus:outline-none focus:border-[#18181B]"
              />
            </div>

            <div>
              <label className="block text-[13.5px] font-bold text-[#18181B] mb-1.5">
                Code lời giải mẫu <span className="font-normal text-[#52525B]">(mở sau khi AC)</span>
              </label>
              <textarea
                rows={4}
                value={hintForm.fullSolutionCode}
                onChange={(e) => setHintForm((f) => ({ ...f, fullSolutionCode: e.target.value }))}
                className="w-full px-3.5 py-2.5 rounded-[8px] border border-[#D4D4D8] bg-white text-[13px] font-mono focus:outline-none focus:border-[#18181B]"
              />
            </div>
          </div>

          {/* Ghi chú theo test */}
          <div className="pt-3 border-t border-[#E4E4E7]">
            <div className="text-[14px] font-bold text-[#18181B] mb-2">
              Ghi chú theo nhóm test ({testNotesForm.length})
            </div>

            <div className="space-y-2 mb-3">
              {testNotesForm.map((tn, idx) => (
                <div
                  key={tn.id}
                  className="p-2.5 rounded-[8px] bg-[#FAFAFA] border border-[#E4E4E7] flex items-center gap-2.5"
                >
                  <span className="font-mono text-[12.5px] font-bold text-[#18181B] w-[86px] shrink-0">
                    {tn.testRange}
                  </span>
                  <input
                    type="text"
                    value={tn.note}
                    onChange={(e) => {
                      const val = e.target.value;
                      setTestNotesForm((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, note: val } : item))
                      );
                    }}
                    placeholder="Gợi ý khi sai test này..."
                    className="flex-1 px-2.5 py-1.5 rounded-[6px] border border-[#D4D4D8] bg-white text-[13.5px]"
                  />
                  <button
                    type="button"
                    onClick={() => setTestNotesForm((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-1 text-[#52525B] hover:text-[#D32F2F] cursor-pointer"
                    title="Xóa ghi chú"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap gap-2 items-center">
              <input
                type="text"
                value={newTestRange}
                onChange={(e) => setNewTestRange(e.target.value)}
                placeholder="VD: Test 8–10"
                className="w-[120px] px-3 py-2 rounded-[8px] border border-[#D4D4D8] bg-white text-[13px] font-mono"
              />
              <input
                type="text"
                value={newTestNoteText}
                onChange={(e) => setNewTestNoteText(e.target.value)}
                placeholder="Nhắc học sinh lưu ý tràn số / biên..."
                className="flex-1 min-w-[180px] px-3 py-2 rounded-[8px] border border-[#D4D4D8] bg-white text-[13.5px]"
              />
              <button
                type="button"
                onClick={() => {
                  if (!newTestRange.trim()) return;
                  setTestNotesForm((prev) => [
                    ...prev,
                    {
                      id: `tn_${Date.now()}`,
                      testRange: newTestRange.trim(),
                      note: newTestNoteText.trim(),
                    },
                  ]);
                  setNewTestRange('');
                  setNewTestNoteText('');
                }}
                className="px-3 py-2 rounded-[8px] border border-[#D4D4D8] bg-[#FAFAFA] hover:border-[#18181B] text-[13px] font-semibold cursor-pointer"
              >
                + Thêm
              </button>
            </div>
          </div>
        </div>

        {/* Footer cố định */}
        <div className="px-6 py-4 border-t border-[#D4D4D8] bg-[#FAFAFA] flex items-center justify-end gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-[8px] border border-[#D4D4D8] bg-[#FFFFFF] hover:border-[#18181B] text-[14px] font-semibold text-[#18181B] cursor-pointer"
          >
            Hủy
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="px-5 py-2 rounded-[8px] bg-[#D32F2F] hover:bg-[#B71C1C] text-white text-[14px] font-semibold cursor-pointer"
          >
            Lưu gợi ý
          </button>
        </div>
      </div>
    </div>
  );
};

// ================================================================
// TAB 2: NỘI DUNG & LỊCH MỞ (Đầy đủ Tạo/Sửa/Xóa Chặng & Buổi, Mở/Khóa 2 chiều)
// ================================================================
interface ContentAndScheduleTabProps {
  pkg: SelfStudyPackage;
  onSubCrumbChange?: (subLabel: string | null) => void;
  onOpenHintDrawer: (problemCode: string) => void;
}

export const TeacherSelfStudyContentTab: React.FC<ContentAndScheduleTabProps> = ({
  pkg,
  onSubCrumbChange,
  onOpenHintDrawer,
}) => {
  const { problems, showToast, openConfirmModal } = useJudge();
  const {
    addStageToPackage,
    updateStageTitle,
    deleteStageFromPackage,
    addSessionToStage,
    deleteSessionFromStage,
    updateSessionDraft,
    addProblemToSession,
    removeProblemFromSession,
    setStageLockState,
    updateStageUnlockDate,
  } = useUnifiedFeatures();

  const allSessions = useMemo(() => pkg.stages.flatMap((st) => st.sessions), [pkg.stages]);

  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);

  // Thêm chặng mới
  const [isAddingStage, setIsAddingStage] = useState(false);
  const [newStageTitle, setNewStageTitle] = useState('');
  const [newStageUnlock, setNewStageUnlock] = useState('21/12 07:00');

  // Sửa tên chặng inline
  const [editingStageId, setEditingStageId] = useState<string | null>(null);
  const [stageTitleDraft, setStageTitleDraft] = useState('');

  // Thêm buổi mới vào từng chặng
  const [addingSessionStageId, setAddingSessionStageId] = useState<string | null>(null);
  const [newSessionTitle, setNewSessionTitle] = useState('');

  // Lịch mở chặng (đồng bộ theo stage.id + exam, tự lưu khi blur/Enter)
  const [dateDrafts, setDateDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    setEditingSessionId(null);
    setIsAddingStage(false);
    setEditingStageId(null);
    setAddingSessionStageId(null);
    const fresh: Record<string, string> = { exam: pkg.finalExam.unlockDateLabel };
    pkg.stages.forEach((s) => {
      fresh[s.id] = s.unlockDateLabel;
    });
    setDateDrafts(fresh);
  }, [pkg.id]);

  useEffect(() => {
    setDateDrafts((prev) => {
      const next: Record<string, string> = { ...prev };
      pkg.stages.forEach((s) => {
        if (next[s.id] === undefined) next[s.id] = s.unlockDateLabel;
      });
      if (next.exam === undefined) next.exam = pkg.finalExam.unlockDateLabel;
      return next;
    });
  }, [pkg.stages, pkg.finalExam.unlockDateLabel]);

  // Form Soạn buổi học
  const [draftTitle, setDraftTitle] = useState('');
  const [draftVideoUrl, setDraftVideoUrl] = useState('');
  const [draftPredicts, setDraftPredicts] = useState<
    Array<{ id: string; prompt: string; expectedAnswer: string }>
  >([]);
  const [newPredictPrompt, setNewPredictPrompt] = useState('');
  const [newPredictAnswer, setNewPredictAnswer] = useState('');
  const [showPickProblemBox, setShowPickProblemBox] = useState(false);
  const [pickProblemSearch, setPickProblemSearch] = useState('');

  const openSessionEditor = (sess: SelfStudySession) => {
    setEditingSessionId(sess.id);
    setDraftTitle(sess.title);
    setDraftVideoUrl(sess.videoUrl || '');
    setDraftPredicts(
      sess.predictQuestions.map((q) => ({
        id: q.id,
        prompt: q.prompt,
        expectedAnswer: q.expectedAnswer,
      }))
    );
    setShowPickProblemBox(false);
    setPickProblemSearch('');
    onSubCrumbChange?.(`Soạn ${sess.label}`);
  };

  const commitStageDate = (stageIndex: number, stageId: string, currentVal: string) => {
    const val = (dateDrafts[stageId] ?? currentVal).trim();
    if (!val || val === currentVal) return;
    updateStageUnlockDate(pkg.id, stageIndex, val);
    showToast('Đã lưu lịch mở chặng', `Cập nhật lịch mở Chặng ${stageIndex}: ${val}.`, 'success');
  };

  const commitExamDate = () => {
    const val = (dateDrafts.exam ?? pkg.finalExam.unlockDateLabel).trim();
    if (!val || val === pkg.finalExam.unlockDateLabel) return;
    updateStageUnlockDate(pkg.id, 'exam', val);
    showToast('Đã lưu lịch mở kiểm tra', `Cập nhật lịch mở Kiểm tra cuối mức: ${val}.`, 'success');
  };

  const handleConfirmDeleteStage = (stageId: string, stageTitle: string, sessionCount: number) => {
    openConfirmModal({
      title: `Xóa "${stageTitle}"`,
      message:
        sessionCount > 0
          ? `Bạn có chắc muốn xóa chặng này cùng toàn bộ ${sessionCount} buổi học bên trong? Các chặng phía sau sẽ tự đánh lại số thứ tự.`
          : 'Bạn có chắc muốn xóa chặng này khỏi lộ trình khóa học? Các chặng phía sau sẽ tự đánh lại số thứ tự.',
      confirmLabel: 'Xác nhận xóa chặng',
      onConfirm: () => {
        deleteStageFromPackage(pkg.id, stageId);
        if (editingStageId === stageId) setEditingStageId(null);
        if (addingSessionStageId === stageId) setAddingSessionStageId(null);
        showToast('Đã xóa chặng', `Đã gỡ "${stageTitle}" khỏi lộ trình.`, 'info');
      },
    });
  };

  const handleConfirmDeleteSession = (stageId: string, sess: SelfStudySession) => {
    openConfirmModal({
      title: `Xóa "${sess.label}"`,
      message: `Bạn có chắc muốn xóa buổi "${sess.title}" (${sess.problems.length} bài tập) khỏi chặng này?`,
      confirmLabel: 'Xác nhận xóa buổi',
      onConfirm: () => {
        deleteSessionFromStage(pkg.id, stageId, sess.id);
        showToast('Đã xóa buổi học', `Đã gỡ ${sess.label} khỏi lộ trình.`, 'info');
      },
    });
  };

  // ================================================================
  // CHẾ ĐỘ SOẠN BUỔI HỌC (Nằm gọn dạng 2 thẻ #FFFFFF — Bấm Sửa gợi ý mở Drawer)
  // ================================================================
  if (editingSessionId) {
    const sess = allSessions.find((s) => s.id === editingSessionId);
    if (!sess) return null;

    const handleSaveSession = () => {
      updateSessionDraft(pkg.id, sess.id, {
        title: draftTitle,
        videoUrl: draftVideoUrl,
        predictQuestions: draftPredicts,
      });
      showToast(`Đã lưu ${sess.label}`, 'Thông tin buổi học đã cập nhật cục bộ.', 'success');
      setEditingSessionId(null);
      onSubCrumbChange?.(null);
    };

    const handlePickRealProblem = (probId: string) => {
      const real = problems.find((p) => p.id === probId);
      if (!real) return;
      addProblemToSession(pkg.id, sess.id, {
        code: real.code,
        title: real.title || real.code,
        tag: 'Áp dụng',
        timeLimit: real.timeLimit || 1,
        memoryLimit: real.memoryLimit || 1024,
        totalPoints: real.totalPoints || 10,
        // Tối ưu dữ liệu: chỉ lưu tham chiếu linkedProblemId, không nhân bản đề/test mẫu/starterCode
        statement: '',
        inputFile: `${real.code.replace(/[^A-Z0-9]/gi, '').toUpperCase()}.INP`,
        outputFile: `${real.code.replace(/[^A-Z0-9]/gi, '').toUpperCase()}.OUT`,
        sampleInput: '',
        sampleOutput: '',
        starterCode: '',
        hints: {
          level1: 'Đọc kỹ dữ liệu vào và giới hạn của bài.',
          level2: '',
          level2AfterFails: 6,
          level3: '',
          level3AfterFails: 10,
          level3AfterHours: 24,
          fullSolutionText: '',
          fullSolutionCode: '',
        },
        testNotes: [],
        status: 'todo',
        failCount: 0,
        submissionCount: 0,
        linkedProblemId: real.id,
      });
      showToast('Đã thêm bài vào buổi', `Đã gắn ${real.code} vào ${sess.label} (tham chiếu trực tiếp Kho bài).`, 'success');
    };

    const q = pickProblemSearch.trim().toLowerCase();
    const filteredPickProblems = problems
      .filter(
        (p) =>
          !q ||
          p.code.toLowerCase().includes(q) ||
          (p.title || '').toLowerCase().includes(q)
      )
      .slice(0, 20);

    return (
      <div className="space-y-8">
        {/* Thanh đầu Soạn buổi phẳng trực tiếp trên nền giấy */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <button
              type="button"
              onClick={() => {
                setEditingSessionId(null);
                onSubCrumbChange?.(null);
              }}
              className="inline-flex items-center gap-1.5 text-[13.5px] text-[#52525B] hover:text-[#D32F2F] underline underline-offset-[3px] mb-2 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Quay lại Nội dung &amp; Lịch mở</span>
            </button>
            <h2 className="text-[26px] font-bold text-[#18181B] leading-tight">
              Soạn {sess.label}: {draftTitle || sess.title}
            </h2>
            <div className="text-[13.5px] text-[#52525B] mt-1">
              Mã video: <span className="font-mono">{sess.videoCode}</span> · {sess.problems.length} bài tập
            </div>
          </div>

          <button
            type="button"
            onClick={handleSaveSession}
            className="px-5 py-2.5 rounded-[8px] bg-[#D32F2F] hover:bg-[#B71C1C] text-white text-[14px] font-semibold cursor-pointer shrink-0"
          >
            Lưu buổi học
          </button>
        </div>

        {/* 2 Cột phẳng dưới đường kẻ đen 2px: Trái (Video + Đoán output) | Phải (Bài của buổi) */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 items-start">
          {/* CỘT TRÁI */}
          <div className="space-y-8">
            <div className="border-t-2 border-[#18181B] pt-4 space-y-4">
              <h3 className="text-[18px] font-bold text-[#18181B]">Thông tin &amp; Video bài giảng</h3>
              <div>
                <label className="block text-[13.5px] font-semibold text-[#18181B] mb-1.5">
                  Tên buổi học
                </label>
                <input
                  type="text"
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  placeholder="VD: int, long long, double"
                  className="w-full px-3.5 py-2.5 rounded-[8px] border border-[#D4D4D8] bg-[#FFFFFF] text-[14.5px] focus:outline-none focus:border-[#18181B]"
                />
              </div>

              <div>
                <label className="block text-[13.5px] font-semibold text-[#18181B] mb-1.5">
                  Link video bài giảng
                </label>
                <input
                  type="url"
                  value={draftVideoUrl}
                  onChange={(e) => setDraftVideoUrl(e.target.value)}
                  placeholder="Dán link YouTube hoặc Google Drive..."
                  className="w-full px-3.5 py-2.5 rounded-[8px] border border-[#D4D4D8] bg-[#FFFFFF] text-[13.5px] font-mono focus:outline-none focus:border-[#18181B]"
                />
                <p className="text-[12.5px] text-[#52525B] mt-1.5 mb-0">
                  Chỉ lưu link video ngoài (YouTube/Drive) để không tốn dung lượng Supabase Storage.
                </p>
              </div>
            </div>

            <div className="border-t-2 border-[#18181B] pt-4 space-y-3">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-[18px] font-bold text-[#18181B]">
                  Câu hỏi đoán output ({draftPredicts.length})
                </h3>
                <span className="text-[12.5px] text-[#52525B]">Làm trước khi code</span>
              </div>

              <div className="border-t border-b border-[#D4D4D8] divide-y divide-[#D4D4D8]">
                {draftPredicts.length === 0 ? (
                  <div className="py-4 text-[13.5px] text-[#52525B]">
                    Chưa có câu đoán output nào cho buổi này.
                  </div>
                ) : (
                  draftPredicts.map((pq) => (
                    <div
                      key={pq.id}
                      className="py-3 flex items-center justify-between gap-3 text-[13.5px]"
                    >
                      <span className="min-w-0 flex-1 text-[#18181B]">{pq.prompt}</span>
                      <span className="font-mono font-semibold text-[#18181B] shrink-0">
                        {pq.expectedAnswer}
                      </span>
                      <button
                        type="button"
                        onClick={() => setDraftPredicts((prev) => prev.filter((x) => x.id !== pq.id))}
                        className="text-[13px] text-[#52525B] hover:text-[#D32F2F] cursor-pointer shrink-0"
                      >
                        Xóa
                      </button>
                    </div>
                  ))
                )}
              </div>

              <div className="flex flex-wrap gap-2 items-center pt-1">
                <input
                  type="text"
                  value={newPredictPrompt}
                  onChange={(e) => setNewPredictPrompt(e.target.value)}
                  placeholder="Nhập câu hỏi đoán output..."
                  className="flex-1 min-w-[170px] px-3 py-2 rounded-[8px] border border-[#D4D4D8] bg-[#FFFFFF] text-[13.5px]"
                />
                <input
                  type="text"
                  value={newPredictAnswer}
                  onChange={(e) => setNewPredictAnswer(e.target.value)}
                  placeholder="Đáp án"
                  className="w-[95px] px-3 py-2 rounded-[8px] border border-[#D4D4D8] bg-[#FFFFFF] text-[13px] font-mono"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!newPredictPrompt.trim() || !newPredictAnswer.trim()) return;
                    setDraftPredicts((prev) => [
                      ...prev,
                      {
                        id: `pq_${Date.now()}`,
                        prompt: newPredictPrompt.trim(),
                        expectedAnswer: newPredictAnswer.trim(),
                      },
                    ]);
                    setNewPredictPrompt('');
                    setNewPredictAnswer('');
                  }}
                  className="px-3.5 py-2 rounded-[8px] bg-[#18181B] text-[#FFFFFF] text-[13px] font-semibold cursor-pointer"
                >
                  + Thêm
                </button>
              </div>
            </div>
          </div>

          {/* CỘT PHẢI: BÀI CỦA BUỔI (GIỮ ĐẦY ĐỦ NÚT SỬA GỢI Ý + XÓA) */}
          <div className="border-t-2 border-[#18181B] pt-4 space-y-4">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-[18px] font-bold text-[#18181B]">
                Bài của buổi ({sess.problems.length})
              </h3>
              <button
                type="button"
                onClick={() => setShowPickProblemBox((v) => !v)}
                className="text-[13.5px] font-semibold text-[#D32F2F] hover:underline cursor-pointer"
              >
                {showPickProblemBox ? 'Đóng kho bài' : '+ Thêm từ Kho bài'}
              </button>
            </div>

            {showPickProblemBox && (
              <div className="p-3.5 rounded-[8px] bg-[#F4F4F5] space-y-2.5">
                <input
                  type="text"
                  value={pickProblemSearch}
                  onChange={(e) => setPickProblemSearch(e.target.value)}
                  placeholder={`Tìm trong ${problems.length} bài ở Kho bài...`}
                  className="w-full px-3 py-2 rounded-[7px] border border-[#D4D4D8] bg-[#FFFFFF] text-[13.5px]"
                />
                <div className="max-h-[190px] overflow-y-auto divide-y divide-[#E4E4E7] rounded-[7px] border border-[#D4D4D8] bg-[#FFFFFF]">
                  {filteredPickProblems.length === 0 ? (
                    <div className="p-3 text-[12.5px] text-[#52525B] text-center">
                      Không tìm thấy bài phù hợp.
                    </div>
                  ) : (
                    filteredPickProblems.map((p) => (
                      <div
                        key={p.id}
                        className="px-3 py-2 flex items-center justify-between gap-2 text-[13px]"
                      >
                        <span className="truncate">
                          <b className="font-mono text-[#18181B]">{p.code}</b> · {p.title}
                        </span>
                        <button
                          type="button"
                          onClick={() => handlePickRealProblem(p.id)}
                          className="text-[#D32F2F] font-semibold hover:underline shrink-0 cursor-pointer"
                        >
                          + Thêm
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            <div className="border-t border-b border-[#D4D4D8] divide-y divide-[#D4D4D8]">
              {sess.problems.length === 0 ? (
                <div className="py-8 text-center text-[13.5px] text-[#52525B]">
                  Chưa có bài nào trong buổi này. Bấm <b>+ Thêm từ Kho bài</b> ở trên.
                </div>
              ) : (
                sess.problems.map((pr) => {
                  const missingHints = !pr.hints.level1.trim() || !pr.hints.level2.trim();
                  return (
                    <div
                      key={pr.id}
                      className="fj-row-hover py-3.5 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline gap-2 flex-wrap">
                          <span className="font-mono font-bold text-[14.5px] text-[#18181B]">
                            {pr.code}
                          </span>
                          <span className="text-[14px] text-[#18181B] truncate">{pr.title}</span>
                        </div>
                        <div className="text-[12.5px] mt-0.5 flex items-center gap-2">
                          <span className="text-[#52525B]">{pr.tag}</span>
                          <span className="text-[#D4D4D8]">·</span>
                          {missingHints ? (
                            <span className="text-[#B35F00] font-semibold">Thiếu gợi ý</span>
                          ) : (
                            <span className="text-[#1B8A4B] font-semibold">Đủ gợi ý</span>
                          )}
                        </div>
                      </div>

                      {/* GIỮ NGUYÊN CẢ 2 NÚT: Sửa gợi ý (mở Drawer) + Xóa */}
                      <div className="flex items-center gap-4 shrink-0">
                        <button
                          type="button"
                          onClick={() => onOpenHintDrawer(pr.code)}
                          className="text-[13.5px] font-semibold text-[#D32F2F] hover:underline cursor-pointer"
                        >
                          Sửa gợi ý
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            removeProblemFromSession(pkg.id, sess.id, pr.id);
                            showToast(
                              'Đã xóa bài khỏi buổi',
                              `Đã gỡ ${pr.code} khỏi ${sess.label}.`,
                              'info'
                            );
                          }}
                          className="text-[13px] text-[#52525B] hover:text-[#D32F2F] cursor-pointer"
                          title={`Xóa ${pr.code} khỏi ${sess.label}`}
                        >
                          Xóa
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ================================================================
  // MÀN CHÍNH TAB 2: LỘ TRÌNH THEO TỪNG CHẶNG + LỊCH MỞ (Đầy đủ CRUD + Mở/Khóa 2 chiều)
  // ================================================================
  const readySessions = allSessions.filter((s) => s.problems.length > 0).length;
  const examDateDirty =
    (dateDrafts.exam ?? pkg.finalExam.unlockDateLabel).trim() !== pkg.finalExam.unlockDateLabel;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_310px] gap-10 lg:gap-12 items-start">
      {/* CỘT TRÁI: LỘ TRÌNH PHẲNG TRÊN GIẤY, CHIA CHẶNG BẰNG ĐƯỜNG KẺ ĐEN 2PX */}
      <div className="min-w-0 space-y-8">
        {/* Thanh công cụ lộ trình gọn 1 nút chính */}
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-[20px] font-bold text-[#18181B]">Lộ trình các chặng</h2>
            <p className="text-[13.5px] text-[#52525B] mt-0.5 mb-0">
              {pkg.stages.length} chặng · {readySessions}/{allSessions.length} buổi đã có bài tập · Lịch mở tự lưu khi nhập xong.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsAddingStage((v) => !v)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[8px] bg-[#D32F2F] hover:bg-[#B71C1C] text-white text-[13.5px] font-semibold cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Thêm chặng</span>
          </button>
        </div>

        {/* Form thêm chặng */}
        {isAddingStage && (
          <div className="p-4 rounded-[8px] bg-[#F4F4F5] flex flex-wrap gap-3 items-end">
            <div className="flex-1 min-w-[200px]">
              <label className="block text-[12.5px] font-semibold mb-1">Tên chặng mới</label>
              <input
                type="text"
                value={newStageTitle}
                onChange={(e) => setNewStageTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && newStageTitle.trim()) {
                    e.preventDefault();
                    addStageToPackage(pkg.id, newStageTitle, newStageUnlock);
                    setNewStageTitle('');
                    setIsAddingStage(false);
                    showToast('Đã thêm chặng mới', 'Chặng mới đang ở trạng thái khóa; bấm + Thêm buổi để soạn nội dung.', 'success');
                  }
                }}
                placeholder={`VD: Mảng 1 chiều`}
                className="w-full px-3 py-2 rounded-[8px] border border-[#D4D4D8] bg-[#FFFFFF] text-[13.5px]"
                autoFocus
              />
            </div>
            <div className="w-[155px]">
              <label className="block text-[12.5px] font-semibold mb-1">Lịch mở dự kiến</label>
              <input
                type="text"
                value={newStageUnlock}
                onChange={(e) => setNewStageUnlock(e.target.value)}
                className="w-full px-3 py-2 rounded-[8px] border border-[#D4D4D8] bg-[#FFFFFF] text-[13.5px] font-mono"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setIsAddingStage(false);
                  setNewStageTitle('');
                }}
                className="px-3.5 py-2 text-[#52525B] hover:text-[#18181B] text-[13.5px] font-semibold cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => {
                  addStageToPackage(pkg.id, newStageTitle, newStageUnlock);
                  setNewStageTitle('');
                  setIsAddingStage(false);
                  showToast(
                    'Đã thêm chặng mới',
                    'Chặng mới đang ở trạng thái khóa; bấm + Thêm buổi để soạn nội dung.',
                    'success'
                  );
                }}
                className="px-4 py-2 rounded-[8px] bg-[#D32F2F] hover:bg-[#B71C1C] text-white text-[13.5px] font-semibold cursor-pointer"
              >
                Tạo chặng
              </button>
            </div>
          </div>
        )}

        {/* Buổi 0 cố định */}
        <div className="border-t-2 border-t-[#18181B] border-b border-b-[#D4D4D8] py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-baseline gap-2.5">
            <b className="text-[15px] text-[#18181B]">Buổi 0: Cài đặt môi trường và làm quen</b>
            <span className="text-[12.5px] font-semibold text-[#1B8A4B]">Mở sẵn</span>
          </div>
          <span className="text-[13px] text-[#52525B]">
            {pkg.session0Steps.length} bước chuẩn bị
          </span>
        </div>

        {/* Các chặng phẳng dưới đường kẻ đen 2px */}
        {pkg.stages.length === 0 ? (
          <div className="border-t-2 border-[#18181B] py-8 text-center text-[14px] text-[#52525B]">
            Khóa học chưa có chặng nào. Bấm <b>+ Thêm chặng</b> ở trên để bắt đầu xây lộ trình.
          </div>
        ) : (
          pkg.stages.map((st) => {
            const isRenaming = editingStageId === st.id;
            const isAddingHere = addingSessionStageId === st.id;
            const draftDate = dateDrafts[st.id] ?? st.unlockDateLabel;

            return (
              <section key={st.id} className="border-t-2 border-[#18181B] pt-4">
                {/* Header Chặng phẳng 2 dòng rõ ràng */}
                <div className="pb-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      {isRenaming ? (
                        <div className="flex items-center gap-1.5 flex-1 min-w-[200px]">
                          <input
                            type="text"
                            value={stageTitleDraft}
                            onChange={(e) => setStageTitleDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && stageTitleDraft.trim()) {
                                updateStageTitle(pkg.id, st.id, stageTitleDraft);
                                setEditingStageId(null);
                                showToast('Đã đổi tên chặng', stageTitleDraft.trim(), 'success');
                              } else if (e.key === 'Escape') {
                                setEditingStageId(null);
                              }
                            }}
                            className="flex-1 px-2.5 py-1 rounded-[6px] border border-[#18181B] bg-[#FFFFFF] text-[14.5px] font-semibold"
                            autoFocus
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (stageTitleDraft.trim()) {
                                updateStageTitle(pkg.id, st.id, stageTitleDraft);
                                showToast('Đã đổi tên chặng', stageTitleDraft.trim(), 'success');
                              }
                              setEditingStageId(null);
                            }}
                            className="p-1.5 rounded-[6px] bg-[#18181B] text-white cursor-pointer"
                            title="Lưu tên chặng"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingStageId(null)}
                            className="p-1.5 rounded-[6px] text-[#52525B] hover:text-[#18181B] cursor-pointer"
                            title="Hủy"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <>
                          <h3 className="text-[17px] font-bold text-[#18181B] m-0">{st.title}</h3>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingStageId(st.id);
                              setStageTitleDraft(st.shortTitle || st.title);
                            }}
                            className="p-1 rounded text-[#52525B] hover:text-[#18181B] hover:bg-[#F4F4F5] cursor-pointer shrink-0"
                            title="Đổi tên chặng"
                            aria-label={`Đổi tên ${st.title}`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <span
                            className={`text-[12.5px] font-semibold shrink-0 ${st.isUnlocked ? 'text-[#1B8A4B]' : 'text-[#B35F00]'
                              }`}
                          >
                            {st.isUnlocked ? 'Đang mở' : 'Đang khóa'}
                          </span>
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      {st.isUnlocked ? (
                        <button
                          type="button"
                          onClick={() => {
                            setStageLockState(pkg.id, st.id, false);
                            showToast(
                              `Đã khóa ${st.title}`,
                              'Học viên tạm thời không vào được các buổi chưa hoàn thành của chặng này.',
                              'info'
                            );
                          }}
                          className="inline-flex items-center gap-1 text-[13px] font-medium text-[#52525B] hover:text-[#18181B] cursor-pointer"
                          title="Khóa chặng này lại"
                        >
                          <Lock className="w-3.5 h-3.5" />
                          <span>Khóa lại</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setStageLockState(pkg.id, st.id, true);
                            showToast(
                              `Đã mở ${st.title}`,
                              'Học viên đã có thể vào học chặng này ngay.',
                              'success'
                            );
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1 rounded-[6px] bg-[#18181B] hover:bg-[#D32F2F] text-white text-[12.5px] font-semibold transition-colors cursor-pointer"
                          title="Mở chặng này cho học viên ngay"
                        >
                          <Unlock className="w-3 h-3" />
                          <span>Mở ngay</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleConfirmDeleteStage(st.id, st.title, st.sessions.length)}
                        className="inline-flex items-center gap-1 text-[13px] font-medium text-[#52525B] hover:text-[#D32F2F] transition-colors cursor-pointer"
                        title={`Xóa ${st.title}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Xóa chặng</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-[#52525B]">
                    <span>{st.sessions.length} buổi học</span>
                    <label className="inline-flex items-center gap-2">
                      <span>Lịch mở:</span>
                      <input
                        type="text"
                        value={draftDate}
                        onChange={(e) =>
                          setDateDrafts((prev) => ({ ...prev, [st.id]: e.target.value }))
                        }
                        onBlur={() => commitStageDate(st.index, st.id, st.unlockDateLabel)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.currentTarget.blur();
                          }
                        }}
                        className="w-[125px] px-2.5 py-1 rounded-[6px] border border-[#D4D4D8] bg-[#FFFFFF] font-mono text-[12.5px] text-[#18181B]"
                      />
                    </label>
                  </div>
                </div>

                {/* Danh sách buổi trong chặng */}
                {st.sessions.length === 0 ? (
                  <div className="border-t border-[#D4D4D8] py-4 text-[13.5px] text-[#52525B]">
                    Chặng này chưa có buổi học nào. Bấm <b>+ Thêm buổi</b> bên dưới để tạo buổi đầu tiên.
                  </div>
                ) : (
                  <div className="border-t border-[#D4D4D8] divide-y divide-[#D4D4D8]">
                    {st.sessions.map((ss) => {
                      const hasVideo = Boolean(ss.videoUrl && ss.videoUrl.trim().length > 0);
                      const missingHintCount = ss.problems.filter(
                        (p) => !p.hints.level1.trim() || !p.hints.level2.trim()
                      ).length;
                      const needsHint = ss.problems.length > 0 && missingHintCount > 0;

                      return (
                        <div
                          key={ss.id}
                          className="fj-row-hover py-3.5 flex flex-wrap items-center justify-between gap-3 text-[14px]"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="text-[#18181B]">
                              <b>Buổi {ss.sessionIndex}:</b> {ss.title}
                            </div>
                            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 mt-1 text-[12.5px] text-[#52525B]">
                              <span className={hasVideo ? 'text-[#1B8A4B] font-medium' : ''}>
                                Video: {hasVideo ? 'Đã gắn link' : 'Chưa gắn'}
                              </span>
                              <span>·</span>
                              <span>Đoán output: {ss.predictQuestions.length}</span>
                              <span>·</span>
                              <span className="font-mono">{ss.problems.length} bài</span>
                              {needsHint ? (
                                <>
                                  <span>·</span>
                                  <span className="text-[#D32F2F] font-semibold">
                                    Thiếu {missingHintCount} gợi ý
                                  </span>
                                </>
                              ) : ss.problems.length > 0 ? (
                                <>
                                  <span>·</span>
                                  <span className="text-[#1B8A4B] font-medium">Đủ gợi ý</span>
                                </>
                              ) : null}
                            </div>
                          </div>

                          <div className="flex items-center gap-4 shrink-0">
                            <button
                              type="button"
                              onClick={() => openSessionEditor(ss)}
                              className="text-[13.5px] font-semibold text-[#D32F2F] hover:underline cursor-pointer"
                            >
                              Soạn buổi →
                            </button>
                            <button
                              type="button"
                              onClick={() => handleConfirmDeleteSession(st.id, ss)}
                              className="text-[13px] text-[#52525B] hover:text-[#D32F2F] cursor-pointer"
                              title={`Xóa ${ss.label}`}
                            >
                              Xóa
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Thanh thêm buổi ngay dưới mỗi chặng */}
                <div className="border-t border-[#D4D4D8] pt-3">
                  {isAddingHere ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={newSessionTitle}
                        onChange={(e) => setNewSessionTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addSessionToStage(pkg.id, st.id, newSessionTitle);
                            setNewSessionTitle('');
                            setAddingSessionStageId(null);
                            showToast(
                              `Đã thêm buổi vào Chặng ${st.index}`,
                              'Bấm Soạn buổi để gắn video và thêm bài tập.',
                              'success'
                            );
                          } else if (e.key === 'Escape') {
                            setAddingSessionStageId(null);
                            setNewSessionTitle('');
                          }
                        }}
                        placeholder={`Tên Buổi ${st.sessions.length + 1} (VD: Vòng lặp for cơ bản)...`}
                        className="flex-1 min-w-[200px] px-3 py-1.5 rounded-[7px] border border-[#D4D4D8] bg-[#FFFFFF] text-[13.5px]"
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={() => {
                          addSessionToStage(pkg.id, st.id, newSessionTitle);
                          setNewSessionTitle('');
                          setAddingSessionStageId(null);
                          showToast(
                            `Đã thêm buổi vào Chặng ${st.index}`,
                            'Bấm Soạn buổi để gắn video và thêm bài tập.',
                            'success'
                          );
                        }}
                        className="px-3.5 py-1.5 rounded-[7px] bg-[#18181B] hover:bg-[#D32F2F] text-white text-[13px] font-semibold cursor-pointer"
                      >
                        Thêm buổi
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAddingSessionStageId(null);
                          setNewSessionTitle('');
                        }}
                        className="px-2.5 py-1.5 text-[13px] text-[#52525B] hover:text-[#18181B] cursor-pointer"
                      >
                        Hủy
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setAddingSessionStageId(st.id);
                        setNewSessionTitle('');
                      }}
                      className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-[#52525B] hover:text-[#D32F2F] cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Thêm buổi vào Chặng {st.index}</span>
                    </button>
                  )}
                </div>
              </section>
            );
          })
        )}
      </div>

      {/* CỘT PHẢI: KIỂM TRA CUỐI MỨC PHẲNG DƯỚI ĐƯỜNG KẺ ĐEN 2PX */}
      <aside className="min-w-0 xl:sticky xl:top-4 border-t-2 border-[#18181B] pt-4 space-y-3.5">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-[18px] font-bold text-[#18181B] m-0">{pkg.finalExam.title}</h3>
          <span
            className={`text-[12.5px] font-semibold ${pkg.finalExam.isUnlocked ? 'text-[#1B8A4B]' : 'text-[#B35F00]'
              }`}
          >
            {pkg.finalExam.isUnlocked ? 'Đang mở' : 'Đang khóa'}
          </span>
        </div>

        <p className="text-[13.5px] text-[#52525B] m-0">
          {pkg.finalExam.durationMinutes} phút · {pkg.finalExam.problems.length} bài · đạt từ{' '}
          {pkg.finalExam.passScore}/{pkg.finalExam.totalPoints} điểm.
        </p>

        <div>
          <label className="block text-[12.5px] font-semibold text-[#52525B] mb-1">
            Thời điểm mở dự kiến
          </label>
          <input
            type="text"
            value={dateDrafts.exam ?? pkg.finalExam.unlockDateLabel}
            onChange={(e) => setDateDrafts((prev) => ({ ...prev, exam: e.target.value }))}
            onBlur={commitExamDate}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
            }}
            className="w-full px-3 py-2 rounded-[8px] border border-[#D4D4D8] bg-[#FFFFFF] font-mono text-[13.5px]"
          />
        </div>

        <div className="flex items-center gap-2 pt-1">
          {examDateDirty && (
            <button
              type="button"
              onClick={commitExamDate}
              className="flex-1 py-2 rounded-[8px] border border-[#18181B] bg-transparent hover:bg-[#F4F4F5] text-[13px] font-semibold cursor-pointer"
            >
              Lưu lịch
            </button>
          )}
          {pkg.finalExam.isUnlocked ? (
            <button
              type="button"
              onClick={() => {
                setStageLockState(pkg.id, 'exam', false);
                showToast(
                  'Đã khóa bài kiểm tra cuối mức',
                  'Học viên tạm thời chưa vào được bài kiểm tra cuối mức.',
                  'info'
                );
              }}
              className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-[8px] border-[1.5px] border-[#18181B] bg-transparent hover:bg-[#F4F4F5] text-[#18181B] text-[13.5px] font-semibold cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Khóa lại</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setStageLockState(pkg.id, 'exam', true);
                showToast(
                  'Đã mở bài kiểm tra cuối mức',
                  'Học viên đã có thể làm bài kiểm tra cuối mức.',
                  'success'
                );
              }}
              className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-[8px] bg-[#18181B] hover:bg-[#D32F2F] text-white text-[13.5px] font-semibold cursor-pointer"
            >
              <Unlock className="w-3.5 h-3.5" />
              <span>Mở ngay</span>
            </button>
          )}
        </div>
      </aside>
    </div>
  );
};

// ================================================================
// TAB 3: HỘP CÂU HỎI (Master-Detail 2 thẻ #FFFFFF + Mở Drawer gợi ý tại chỗ)
// ================================================================
export const TeacherSelfStudyQuestionsTab: React.FC<{
  pkg: SelfStudyPackage;
  onOpenProblemHint: (problemCode: string) => void;
}> = ({ pkg, onOpenProblemHint }) => {
  const { showToast } = useJudge();
  const { markQuestionAnswered, toggleQuestionCommonSolution } = useUnifiedFeatures();

  const [filter, setFilter] = useState<'all' | 'pending' | 'answered'>('all');
  const [selectedQId, setSelectedQId] = useState<string>(() => pkg.questions[0]?.id || '');

  const filteredQuestions = useMemo(() => {
    return pkg.questions.filter((q) => {
      if (filter === 'pending') return q.status === 'pending';
      if (filter === 'answered') return q.status === 'answered';
      return true;
    });
  }, [pkg.questions, filter]);

  const selectedQ =
    filteredQuestions.find((q) => q.id === selectedQId) || filteredQuestions[0] || null;

  const topStuck = useMemo(() => {
    if (pkg.questions.length === 0) return null;
    const counts = new Map<string, number>();
    pkg.questions.forEach((q) => {
      counts.set(q.problemCode, (counts.get(q.problemCode) || 0) + 1);
    });
    let bestCode = '';
    let bestCount = 0;
    counts.forEach((cnt, code) => {
      if (cnt > bestCount) {
        bestCount = cnt;
        bestCode = code;
      }
    });
    if (!bestCode) return null;
    const sampleQuestion = pkg.questions.find((q) => q.problemCode === bestCode) || null;
    return { code: bestCode, count: bestCount, sampleQuestion };
  }, [pkg.questions]);

  return (
    <div className="space-y-6">
      {/* Thanh thống kê bài nhiều em kẹt nhất (chỉ hiện khi thật sự có câu hỏi) */}
      {topStuck && (
        <div className="py-3 border-y border-[#D32F2F]/35 flex flex-wrap items-center justify-between gap-3 text-[14px]">
          <div>
            <span className="font-semibold text-[#D32F2F] mr-2">Hỏi nhiều nhất:</span>
            <b className="font-mono text-[#18181B]">{topStuck.code}</b> ({topStuck.count} lượt hỏi)
          </div>
          <button
            type="button"
            onClick={() => {
              if (topStuck.sampleQuestion) {
                toggleQuestionCommonSolution(pkg.id, topStuck.sampleQuestion.id);
              }
              showToast(
                'Đã đưa vào bài giải chung',
                `Đã đánh dấu ${topStuck.code} để giải chung trên nhóm Zalo (ẩn danh học sinh).`,
                'success'
              );
            }}
            className="text-[13.5px] font-semibold text-[#D32F2F] hover:underline cursor-pointer"
          >
            {topStuck.sampleQuestion?.addedToCommonSolution
              ? 'Đã đưa vào bài giải chung'
              : 'Đưa vào bài giải chung →'}
          </button>
        </div>
      )}

      {/* Master-Detail phẳng trực tiếp trên giấy */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_430px] gap-10 items-start">
        <div>
          <div className="flex flex-wrap items-baseline justify-between gap-3 mb-3">
            <h3 className="text-[19px] font-bold text-[#18181B]">
              Danh sách câu hỏi ({filteredQuestions.length})
            </h3>
            <div className="flex items-center gap-5">
              {(
                [
                  { id: 'all', label: 'Tất cả' },
                  { id: 'pending', label: 'Chưa trả lời' },
                  { id: 'answered', label: 'Đã xong' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  className={`pb-1 text-[13.5px] border-b-2 cursor-pointer transition-colors ${filter === f.id
                    ? 'border-[#D32F2F] text-[#18181B] font-semibold'
                    : 'border-transparent text-[#52525B] hover:text-[#18181B]'
                    }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="border-t-2 border-[#18181B] py-2.5 grid grid-cols-[1.2fr_90px_95px_100px] gap-3 text-[13px] text-[#52525B]">
            <span>Học viên</span>
            <span>Mã bài</span>
            <span>Nhận lúc</span>
            <span className="text-right">Trạng thái</span>
          </div>

          <div className="border-b border-[#D4D4D8] divide-y divide-[#D4D4D8]">
            {filteredQuestions.length === 0 ? (
              <div className="py-8 text-center text-[13.5px] text-[#52525B]">
                Không có câu hỏi nào trong mục này.
              </div>
            ) : (
              filteredQuestions.map((q) => {
                const isSelected = selectedQ?.id === q.id;
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setSelectedQId(q.id)}
                    className={`w-full text-left py-3.5 px-2 -mx-2 rounded-[6px] grid grid-cols-[1.2fr_90px_95px_100px] gap-3 items-center text-[14px] cursor-pointer transition-colors ${isSelected ? 'bg-[#FDECEC]' : 'fj-row-hover'
                      }`}
                  >
                    <b className="text-[#18181B] truncate">{q.studentName}</b>
                    <span className="font-mono text-[13px] font-semibold text-[#18181B]">
                      {q.problemCode}
                    </span>
                    <span className="text-[13px] text-[#52525B]">{q.receivedLabel}</span>
                    <div className="text-right">
                      {q.status === 'pending' ? (
                        <span className="fj-pill fj-pill-red">Chờ trả lời</span>
                      ) : (
                        <span className="fj-pill fj-pill-green">Đã trả lời</span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Chi tiết câu hỏi bên phải dưới đường kẻ đen 2px */}
        {selectedQ && (
          <aside className="border-t-2 border-[#18181B] pt-4 space-y-4 sticky top-4">
            <div className="flex items-start justify-between gap-2 pb-3 border-b border-[#D4D4D8]">
              <div>
                <h3 className="text-[19px] font-bold text-[#18181B]">{selectedQ.studentName}</h3>
                <div className="text-[13px] text-[#52525B] mt-0.5">
                  Bài <b className="font-mono text-[#18181B]">{selectedQ.problemCode}</b> · gửi{' '}
                  {selectedQ.receivedLabel}
                </div>
              </div>
              {selectedQ.status === 'pending' ? (
                <span className="fj-pill fj-pill-red">Chờ trả lời</span>
              ) : (
                <span className="fj-pill fj-pill-green">Đã trả lời</span>
              )}
            </div>

            <div className="fj-card-subtle p-3.5 text-[13.5px]">
              <div className="text-[12px] font-semibold text-[#52525B] mb-1">Học viên đã thử:</div>
              <p className="text-[#18181B] leading-relaxed m-0">{selectedQ.triedText}</p>
            </div>

            <div>
              <div className="text-[12px] font-semibold text-[#52525B] mb-1.5">Code học viên gửi:</div>
              <pre className="fj-dark-code m-0 p-4 bg-[#1F1F23] text-[#F4F4F5] font-mono text-[12.5px] leading-relaxed rounded-[8px] overflow-x-auto max-h-[260px]">
                {selectedQ.sourceCode}
              </pre>
            </div>

            <div className="flex flex-wrap gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  markQuestionAnswered(pkg.id, selectedQ.id);
                  showToast(
                    'Đã đánh dấu đã trả lời',
                    `Câu hỏi của ${selectedQ.studentName} đã hoàn tất.`,
                    'success'
                  );
                }}
                disabled={selectedQ.status === 'answered'}
                className="flex-1 px-4 py-2.5 rounded-[8px] bg-[#D32F2F] hover:bg-[#B71C1C] text-white font-semibold text-[13.5px] cursor-pointer disabled:opacity-50"
              >
                {selectedQ.status === 'answered' ? 'Đã trả lời' : 'Đánh dấu đã trả lời'}
              </button>
              <button
                type="button"
                onClick={() => onOpenProblemHint(selectedQ.problemCode)}
                className="px-4 py-2.5 rounded-[8px] border-[1.5px] border-[#18181B] bg-transparent hover:bg-[#F4F4F5] text-[#18181B] font-semibold text-[13.5px] cursor-pointer"
              >
                Sửa gợi ý bài này
              </button>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};
