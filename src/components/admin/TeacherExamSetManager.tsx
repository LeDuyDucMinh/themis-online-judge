import React, { useState, useMemo } from 'react';
import { useJudge } from '../../context/JudgeContext';
import { useUnifiedFeatures } from '../../context/UnifiedFeatureContext';
import type { ExamSet, ExamPaper } from '../../types/unified';
import {
  formatProblemDisplayCode,
  getDuplicateProblemCodeSet,
  resolveProblemByRef,
} from '../../types/judge';
import { getEffectiveTestCount } from '../../utils/teacherMetrics';
import { PaymentConfigModal } from './PaymentConfigModal';
import { X, ArrowLeft, Plus, QrCode } from 'lucide-react';

interface TeacherExamSetManagerProps {
  onOpenProblemEditor: (problemId: string | 'NEW', focusSection?: 'info' | 'de' | 'test' | 'giao') => void;
  onBreadcrumbChange?: (parts: string[]) => void;
}

type ExamSetSubView =
  | { mode: 'list' }
  | { mode: 'create' }
  | { mode: 'detail'; examSetId: string }
  | { mode: 'pick_problems'; examSetId: string; paperId: string };

export const TeacherExamSetManager: React.FC<TeacherExamSetManagerProps> = ({
  onOpenProblemEditor,
  onBreadcrumbChange,
}) => {
  const {
    classes,
    topics,
    problems,
    problemTestCounts,
    getStudentsInClass,
    showToast,
    openConfirmModal,
  } = useJudge();

  const {
    examSets,
    paymentConfig,
    createExamSet,
    updateExamSet,
    deleteExamSet,
    addPaperToExamSet,
    updatePaperProblems,
    renamePaperInExamSet,
    assignClassesToExamSet,
    unassignClassFromExamSet,
    approveExamSetRequest,
    rejectExamSetRequest,
  } = useUnifiedFeatures();

  const [view, setView] = useState<ExamSetSubView>({ mode: 'list' });
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);

  // State tạo bộ đề
  const [createName, setCreateName] = useState('');
  const [createCount, setCreateCount] = useState('10');
  const [createTimeLimit, setCreateTimeLimit] = useState('');
  const [createPattern, setCreatePattern] = useState('Đề số {số}');
  const [createAccess, setCreateAccess] = useState<'classes' | 'code'>('code');
  const [createSelectedClassIds, setCreateSelectedClassIds] = useState<string[]>(() =>
    classes[0] ? [classes[0].id] : []
  );
  const [createRequirePayment, setCreateRequirePayment] = useState(false);
  const [createTuitionFee, setCreateTuitionFee] = useState('');

  // Modal Giao bộ đề cho lớp
  const [assignModalSetId, setAssignModalSetId] = useState<string | null>(null);
  const [assignClassChecked, setAssignClassChecked] = useState<string[]>([]);
  const [assignOpenFromDate, setAssignOpenFromDate] = useState('');

  // Đổi tên bộ đề / đề & xem kết quả nhanh
  const [renamingSetId, setRenamingSetId] = useState<string | null>(null);
  const [renameSetValue, setRenameSetValue] = useState('');
  const [renamingPaperId, setRenamingPaperId] = useState<string | null>(null);
  const [renamePaperValue, setRenamePaperValue] = useState('');
  const [showResultsSummary, setShowResultsSummary] = useState(false);

  // State màn Thêm bài vào đề
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerTopicId, setPickerTopicId] = useState('ALL');
  const [pickerSelectedCodes, setPickerSelectedCodes] = useState<string[]>([]);

  const goView = (next: ExamSetSubView) => {
    setView(next);
    setShowResultsSummary(false);
    if (!onBreadcrumbChange) return;
    if (next.mode === 'list') {
      onBreadcrumbChange(['Kho học liệu', 'Bộ đề']);
    } else if (next.mode === 'create') {
      onBreadcrumbChange(['Kho học liệu', 'Bộ đề', 'Tạo bộ đề']);
    } else if (next.mode === 'detail') {
      const es = examSets.find((e) => e.id === next.examSetId);
      onBreadcrumbChange(['Kho học liệu', 'Bộ đề', es?.name || 'Chi tiết']);
    } else if (next.mode === 'pick_problems') {
      const es = examSets.find((e) => e.id === next.examSetId);
      const pa = es?.papers.find((p) => p.id === next.paperId);
      onBreadcrumbChange(['Kho học liệu', 'Bộ đề', es?.name || 'Bộ đề', pa?.name || 'Đề']);
    }
  };

  const duplicateCodes = useMemo(() => getDuplicateProblemCodeSet(problems), [problems]);

  const problemCatalog = useMemo(() => {
    const map = new Map<
      string,
      {
        id: string;
        code: string;
        displayCode: string;
        topicName: string;
        title: string;
        difficulty: string;
        topicId: string;
        testCount: number;
      }
    >();
    const topicNameMap = new Map(topics.map((t) => [t.id, t.name]));
    problems.forEach((p) => {
      const tc = getEffectiveTestCount(p, problemTestCounts);
      const displayCode = formatProblemDisplayCode(p, topics, { duplicateCodes });
      map.set(p.id, {
        id: p.id,
        code: p.code,
        displayCode,
        topicName: p.topicId ? topicNameMap.get(p.topicId) || 'Chưa gắn chủ đề' : 'Chưa gắn chủ đề',
        title: p.title || p.code,
        difficulty: p.difficulty || 'Trung bình',
        topicId: p.topicId || '',
        testCount: tc,
      });
    });
    examSets.forEach((es) => {
      es.papers.forEach((pa) => {
        (pa.fallbackProblems || []).forEach((fp) => {
          const existsById = map.has(fp.id);
          const existsByCode = Array.from(map.values()).some(
            (x) => x.code.toUpperCase() === fp.code.toUpperCase()
          );
          if (!existsById && !existsByCode) {
            map.set(fp.id, {
              id: fp.id,
              code: fp.code,
              displayCode: fp.code,
              topicName: '',
              title: fp.title,
              difficulty: fp.difficulty,
              topicId: '',
              testCount: fp.code === 'TONG2SO' ? 0 : 20,
            });
          }
        });
      });
    });
    return Array.from(map.values());
  }, [problems, topics, duplicateCodes, problemTestCounts, examSets]);

  const getRefDisplayCode = (ref: string): string => {
    const resolved = resolveProblemByRef(ref, problems);
    if (resolved) {
      return formatProblemDisplayCode(resolved, topics, { duplicateCodes });
    }
    return ref;
  };

  const formatDateVN = (iso: string) => {
    try {
      return new Date(iso).toLocaleDateString('vi-VN');
    } catch {
      return '18/11/2026';
    }
  };

  const getExamSetAudienceLabels = (
    es: ExamSet
  ): Array<{ key: string; name: string; studentCount: number }> => {
    const result: Array<{ key: string; name: string; studentCount: number }> = [];
    es.assignedClassIds.forEach((cid) => {
      const cls = classes.find((c) => c.id === cid);
      if (cls) {
        result.push({ key: cls.id, name: cls.className, studentCount: getStudentsInClass(cls.id).length });
      }
    });
    (es.assignedClassNames || []).forEach((cname) => {
      if (!result.some((r) => r.name.toLowerCase() === cname.toLowerCase())) {
        const matched = classes.find((c) => c.className.toLowerCase() === cname.toLowerCase());
        result.push({
          key: cname,
          name: matched ? matched.className : cname,
          studentCount: matched ? getStudentsInClass(matched.id).length : 12,
        });
      }
    });
    return result;
  };

  const handleOpenPicker = (es: ExamSet, paper: ExamPaper) => {
    setPickerSearch('');
    setPickerTopicId('ALL');
    const normalizedRefs = paper.problemIds.map((ref) => {
      const resolved = resolveProblemByRef(ref, problems);
      return resolved ? resolved.id : ref;
    });
    setPickerSelectedCodes(Array.from(new Set(normalizedRefs)));
    goView({ mode: 'pick_problems', examSetId: es.id, paperId: paper.id });
  };

  const handleOpenAssignModal = (es: ExamSet) => {
    setAssignModalSetId(es.id);
    setAssignClassChecked([]);
    setAssignOpenFromDate(es.openFromDate || '');
  };

  // ================================================================
  // VIEW 2: TẠO BỘ ĐỀ (1 BƯỚC)
  // ================================================================
  if (view.mode === 'create') {
    const parsedCount = Math.max(1, Math.min(30, parseInt(createCount, 10) || 1));
    const previewNames: string[] = [];
    const pattern = createPattern.trim() || 'Đề số {số}';
    if (parsedCount <= 6) {
      for (let i = 1; i <= parsedCount; i++) {
        previewNames.push(pattern.replace(/\{số\}/gi, String(i)));
      }
    } else {
      for (let i = 1; i <= 4; i++) {
        previewNames.push(pattern.replace(/\{số\}/gi, String(i)));
      }
      previewNames.push('…');
      previewNames.push(pattern.replace(/\{số\}/gi, String(parsedCount)));
    }

    const handleSubmitCreate = (e: React.FormEvent) => {
      e.preventDefault();
      if (!createName.trim()) {
        showToast('Thiếu tên bộ đề', 'Vui lòng nhập tên bộ đề.', 'warning');
        return;
      }
      const chosenNames = classes
        .filter((c) => createSelectedClassIds.includes(c.id))
        .map((c) => c.className);
      const created = createExamSet({
        name: createName.trim(),
        paperCount: parsedCount,
        timeLimitMinutes: createTimeLimit.trim() ? Number(createTimeLimit) || null : null,
        paperNamePattern: pattern,
        accessMode: createAccess === 'classes' ? 'both' : 'code',
        assignedClassIds: createAccess === 'classes' ? createSelectedClassIds : [],
        assignedClassNames: createAccess === 'classes' ? chosenNames : [],
        requirePayment: createRequirePayment,
        tuitionFee: createRequirePayment ? createTuitionFee.trim() : undefined,
      });
      showToast(
        'Đã tạo bộ đề (cục bộ)',
        `Đã tạo "${created.name}" gồm ${created.papers.length} đề · Mã bộ đề: ${created.joinCode}`,
        'success'
      );
      goView({ mode: 'detail', examSetId: created.id });
    };

    return (
      <div className="space-y-8">
        <div>
          <button
            type="button"
            onClick={() => goView({ mode: 'list' })}
            className="inline-flex items-center gap-1.5 text-[13.5px] text-[#52525B] hover:text-[#D32F2F] underline underline-offset-[3px] mb-2 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Về danh sách Bộ đề</span>
          </button>
          <h2 className="text-[26px] font-bold tracking-tight text-[#18181B] leading-tight">
            Tạo bộ đề mới
          </h2>
          <p className="text-[14px] text-[#52525B] mt-1 mb-0">
            Đặt tên và chọn số đề — hệ thống sinh sẵn Đề số 1, Đề số 2… để bạn gắn bài ngay sau đó.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_310px] gap-10 items-start">
          <form onSubmit={handleSubmitCreate} className="border-t-2 border-[#18181B] pt-5 space-y-5">
            <div>
              <label className="block font-semibold text-[13.5px] mb-1.5">Tên bộ đề</label>
              <input
                type="text"
                value={createName}
                onChange={(e) => setCreateName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-[8px] border border-[#D4D4D8] bg-white text-[14.5px] text-[#18181B] focus:outline-none focus:border-[#18181B]"
                placeholder="VD: Bộ Đề Số 1"
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-semibold text-[13.5px] mb-1.5">Số đề</label>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={createCount}
                  onChange={(e) => setCreateCount(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-[8px] border border-[#D4D4D8] bg-white text-[14.5px] font-mono text-[#18181B]"
                />
              </div>
              <div>
                <label className="block font-semibold text-[13.5px] mb-1.5">
                  Thời gian mỗi đề (phút)
                </label>
                <input
                  type="number"
                  min={10}
                  max={360}
                  value={createTimeLimit}
                  onChange={(e) => setCreateTimeLimit(e.target.value)}
                  placeholder="Bỏ trống nếu không giới hạn"
                  className="w-full px-3.5 py-2.5 rounded-[8px] border border-[#D4D4D8] bg-white text-[14.5px] font-mono text-[#18181B]"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-[13.5px] mb-1.5">Mẫu tên từng đề</label>
              <input
                type="text"
                value={createPattern}
                onChange={(e) => setCreatePattern(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-[8px] border border-[#D4D4D8] bg-white text-[14.5px] text-[#18181B]"
              />
              <p className="text-[12.5px] text-[#52525B] mt-1">
                {'{số}'} tự động thay bằng 1, 2, 3… Có thể sửa riêng từng đề sau.
              </p>
            </div>

            <div className="pt-3 border-t border-[#E4E4E7]">
              <h3 className="text-[15.5px] font-bold text-[#18181B] mb-2">Ai làm được bộ đề này</h3>

              <label className="flex items-center gap-2.5 my-2 cursor-pointer text-[14px]">
                <input
                  type="radio"
                  name="examSetAccess"
                  checked={createAccess === 'classes'}
                  onChange={() => setCreateAccess('classes')}
                />
                <span>Giao trực tiếp cho các lớp tôi chọn</span>
              </label>

              {createAccess === 'classes' && (
                <div className="ml-6 mb-3 space-y-1.5 p-3 rounded-[8px] bg-[#FAFAFA] border border-[#E4E4E7]">
                  {classes.length === 0 ? (
                    <p className="text-[13px] text-[#52525B]">Chưa có lớp nào. Bạn có thể giao sau.</p>
                  ) : (
                    classes.map((cls) => (
                      <label key={cls.id} className="flex items-center gap-2 text-[13.5px] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={createSelectedClassIds.includes(cls.id)}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setCreateSelectedClassIds((prev) => [...prev, cls.id]);
                            } else {
                              setCreateSelectedClassIds((prev) => prev.filter((id) => id !== cls.id));
                            }
                          }}
                        />
                        <span className="font-medium">{cls.className}</span>
                        <span className="text-[12px] text-[#52525B]">
                          · {getStudentsInClass(cls.id).length} HS
                        </span>
                      </label>
                    ))
                  )}
                </div>
              )}

              <label className="flex items-center gap-2.5 my-2 cursor-pointer text-[14px]">
                <input
                  type="radio"
                  name="examSetAccess"
                  checked={createAccess === 'code'}
                  onChange={() => setCreateAccess('code')}
                />
                <span>Học sinh nhập mã bộ đề &amp; chờ giáo viên duyệt</span>
              </label>
              <p className="text-[12.5px] text-[#52525B] ml-6">
                Mã bộ đề 6 ký tự tự tạo sau khi lưu. Học sinh nhập mã sẽ vào hàng chờ để bạn bấm <b>Duyệt</b> mới được làm đề.
              </p>
            </div>

            <div className="p-4 rounded-[8px] bg-[#FAFAFA] border border-[#D4D4D8] space-y-2.5">
              <label className="flex items-start gap-2.5 cursor-pointer text-[13.5px] text-[#18181B]">
                <input
                  type="checkbox"
                  checked={createRequirePayment}
                  onChange={(e) => setCreateRequirePayment(e.target.checked)}
                  className="mt-1 accent-[#D32F2F]"
                />
                <span>
                  <b>Gắn ảnh STK chuyển khoản (Thu phí)</b>
                  <span className="block text-[12px] text-[#52525B] mt-0.5">
                    Bật để hiện ảnh QR/STK chung khi học sinh nhập mã xin vào bộ đề; tắt nếu muốn mở miễn phí.
                  </span>
                </span>
              </label>
              {createRequirePayment && (
                <div className="pl-6">
                  <label className="block text-[12.5px] font-semibold text-[#18181B] mb-1">
                    Học phí bộ đề <span className="font-normal text-[#52525B]">(không bắt buộc)</span>
                  </label>
                  <input
                    type="text"
                    value={createTuitionFee}
                    onChange={(e) => setCreateTuitionFee(e.target.value)}
                    placeholder="VD: 150.000đ"
                    className="w-full max-w-[240px] px-3 py-1.5 rounded-[8px] border border-[#D4D4D8] bg-[#FFFFFF] text-[13.5px] font-mono"
                  />
                </div>
              )}
            </div>

            <div className="flex items-center gap-3 pt-3 border-t border-[#E4E4E7]">
              <button
                type="submit"
                className="px-5 py-2.5 rounded-[8px] bg-[#D32F2F] hover:bg-[#B71C1C] text-white text-[14px] font-semibold cursor-pointer"
              >
                Tạo bộ đề và {parsedCount} đề
              </button>
              <button
                type="button"
                onClick={() => goView({ mode: 'list' })}
                className="px-4 py-2.5 rounded-[8px] border border-[#D4D4D8] bg-[#FFFFFF] hover:border-[#18181B] text-[#18181B] text-[14px] font-semibold cursor-pointer"
              >
                Hủy
              </button>
            </div>
          </form>

          <aside className="border-t-2 border-[#18181B] pt-4">
            <h3 className="text-[17px] font-bold text-[#18181B] mb-3">Danh sách đề sẽ tạo</h3>
            <div className="border-t border-b border-[#D4D4D8] divide-y divide-[#D4D4D8]">
              {previewNames.map((nm, idx) => (
                <div key={`${nm}-${idx}`} className="py-2.5 flex justify-between text-[13.5px]">
                  <span className="font-medium text-[#18181B]">{nm}</span>
                  <span className="text-[#52525B] font-mono text-[12.5px]">0 bài</span>
                </div>
              ))}
            </div>
          </aside>
        </div>
      </div>
    );
  }

  // ================================================================
  // VIEW 4: THÊM BÀI VÀO MỘT ĐỀ
  // ================================================================
  if (view.mode === 'pick_problems') {
    const activeSet = examSets.find((e) => e.id === view.examSetId);
    const activePaper = activeSet?.papers.find((p) => p.id === view.paperId);
    if (!activeSet || !activePaper) return null;

    const q = pickerSearch.trim().toLowerCase();
    const filteredCatalog = problemCatalog.filter((item) => {
      if (pickerTopicId !== 'ALL' && item.topicId !== pickerTopicId) return false;
      if (q && !item.code.toLowerCase().includes(q) && !item.title.toLowerCase().includes(q)) return false;
      return true;
    });

    const toggleCode = (code: string) => {
      setPickerSelectedCodes((prev) =>
        prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
      );
    };

    const moveCode = (idx: number, dir: -1 | 1) => {
      setPickerSelectedCodes((prev) => {
        const target = idx + dir;
        if (target < 0 || target >= prev.length) return prev;
        const copy = [...prev];
        [copy[idx], copy[target]] = [copy[target], copy[idx]];
        return copy;
      });
    };

    const handleSavePaper = () => {
      updatePaperProblems(activeSet.id, activePaper.id, pickerSelectedCodes);
      showToast(
        `Đã lưu ${activePaper.name}`,
        `${activePaper.name} hiện có ${pickerSelectedCodes.length} bài tập.`,
        'success'
      );
      goView({ mode: 'detail', examSetId: activeSet.id });
    };

    return (
      <div className="space-y-8">
        <div className="flex flex-wrap justify-between items-end gap-4">
          <div>
            <button
              type="button"
              onClick={() => goView({ mode: 'detail', examSetId: activeSet.id })}
              className="inline-flex items-center gap-1.5 text-[13.5px] text-[#52525B] hover:text-[#D32F2F] underline underline-offset-[3px] mb-2 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Về {activeSet.name}</span>
            </button>
            <h2 className="text-[26px] font-bold tracking-tight text-[#18181B] leading-tight">
              Chọn bài cho {activePaper.name}
            </h2>
            <p className="text-[14px] text-[#52525B] mt-1 mb-0">
              Tick chọn bài từ Kho học liệu bên trái, sắp xếp thứ tự ở cột bên phải.
            </p>
          </div>

          <button
            type="button"
            onClick={() => onOpenProblemEditor('NEW')}
            className="px-4 py-2 rounded-[8px] border-[1.5px] border-[#18181B] bg-transparent hover:bg-[#F4F4F5] text-[14px] font-semibold text-[#18181B] cursor-pointer"
          >
            + Tạo bài mới
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-10 items-start">
          <section>
            <div className="mb-4 flex flex-wrap items-center gap-3">
              <input
                type="text"
                value={pickerSearch}
                onChange={(e) => setPickerSearch(e.target.value)}
                placeholder="Tìm mã bài hoặc tên"
                className="flex-1 min-w-[200px] px-3.5 py-2 rounded-[8px] border border-[#D4D4D8] bg-[#FFFFFF] text-[14px]"
              />
              <select
                value={pickerTopicId}
                onChange={(e) => setPickerTopicId(e.target.value)}
                className="px-3 py-2 rounded-[8px] border border-[#D4D4D8] bg-[#FFFFFF] text-[14px]"
              >
                <option value="ALL">Mọi chủ đề</option>
                {topics.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="overflow-x-auto">
              <div className="min-w-[520px]">
                <div className="border-t-2 border-[#18181B] py-2.5 grid grid-cols-[28px_minmax(130px,1.1fr)_1fr_95px_90px] gap-3 text-[13px] text-[#52525B]">
                  <span />
                  <span>Mã bài</span>
                  <span>Tên bài</span>
                  <span>Độ khó</span>
                  <span className="text-right">Test</span>
                </div>

                <div className="border-b border-[#D4D4D8] divide-y divide-[#D4D4D8]">
                  {filteredCatalog.map((item) => {
                    const checked = pickerSelectedCodes.includes(item.id);
                    return (
                      <label
                        key={item.id}
                        className={`py-3 px-2 -mx-2 rounded-[6px] grid grid-cols-[28px_minmax(130px,1.1fr)_1fr_95px_90px] gap-3 items-center text-[13.5px] cursor-pointer ${
                          checked ? 'bg-[#FDECEC]' : 'fj-row-hover'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleCode(item.id)}
                        />
                        <b className="font-mono text-[#18181B] truncate" title={item.displayCode}>
                          {item.displayCode}
                        </b>
                        <span className="truncate text-[#18181B]">{item.title}</span>
                        <span className="text-[#52525B]">{item.difficulty}</span>
                        <div className="text-right">
                          {item.testCount > 0 ? (
                            <span className="font-mono font-semibold text-[#1B8A4B]">{item.testCount}</span>
                          ) : (
                            <span className="font-semibold text-[#B35F00]">Thiếu test</span>
                          )}
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>

          <aside className="border-t-2 border-[#18181B] pt-4 sticky top-4 space-y-4">
            <div className="flex items-baseline justify-between">
              <h3 className="text-[18px] font-bold text-[#18181B]">{activePaper.name}</h3>
              <span className="font-mono text-[13px] text-[#52525B]">{pickerSelectedCodes.length} bài</span>
            </div>

            {pickerSelectedCodes.length === 0 ? (
              <div className="border-y border-[#D4D4D8] py-6 text-[13.5px] text-[#52525B]">
                Chưa chọn bài nào. Tick bài ở cột trái để thêm vào đề.
              </div>
            ) : (
              <div className="border-y border-[#D4D4D8] divide-y divide-[#D4D4D8]">
                {pickerSelectedCodes.map((code, idx) => (
                  <div key={code} className="py-2.5 flex justify-between items-center text-[13.5px] gap-2">
                    <span className="truncate" title={getRefDisplayCode(code)}>
                      <span className="text-[#52525B] font-mono mr-2">{idx + 1}.</span>
                      <b className="font-mono">{getRefDisplayCode(code)}</b>
                    </span>
                    <span className="flex items-center gap-2 text-[#52525B] text-[12.5px]">
                      <button
                        type="button"
                        onClick={() => moveCode(idx, -1)}
                        disabled={idx === 0}
                        className="hover:text-[#18181B] disabled:opacity-30 cursor-pointer"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        onClick={() => moveCode(idx, 1)}
                        disabled={idx === pickerSelectedCodes.length - 1}
                        className="hover:text-[#18181B] disabled:opacity-30 cursor-pointer"
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleCode(code)}
                        className="hover:text-[#D32F2F] font-medium cursor-pointer"
                      >
                        Bỏ
                      </button>
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={handleSavePaper}
                className="flex-1 py-2.5 rounded-[8px] bg-[#D32F2F] hover:bg-[#B71C1C] text-white text-[13.5px] font-semibold cursor-pointer"
              >
                Lưu {activePaper.name}
              </button>
              <button
                type="button"
                onClick={() => goView({ mode: 'detail', examSetId: activeSet.id })}
                className="px-4 py-2.5 rounded-[8px] border-[1.5px] border-[#18181B] bg-transparent hover:bg-[#F4F4F5] text-[#18181B] text-[13.5px] font-semibold cursor-pointer"
              >
                Hủy
              </button>
            </div>
          </aside>
        </div>
      </div>
    );
  }

  // ================================================================
  // VIEW 3: CHI TIẾT BỘ ĐỀ
  // ================================================================
  if (view.mode === 'detail') {
    const activeSet = examSets.find((e) => e.id === view.examSetId);
    if (!activeSet) {
      return (
        <div>
          <button type="button" onClick={() => goView({ mode: 'list' })} className="underline text-[#D32F2F]">
            ← Về danh sách Bộ đề
          </button>
        </div>
      );
    }

    const totalProblems = activeSet.papers.reduce((sum, p) => sum + p.problemIds.length, 0);
    const audienceList = getExamSetAudienceLabels(activeSet);

    return (
      <div className="space-y-8">
        <div className="flex flex-wrap justify-between items-end gap-4">
          <div>
            <button
              type="button"
              onClick={() => goView({ mode: 'list' })}
              className="inline-flex items-center gap-1.5 text-[13.5px] text-[#52525B] hover:text-[#D32F2F] underline underline-offset-[3px] mb-2 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Về danh sách Bộ đề</span>
            </button>

            {renamingSetId === activeSet.id ? (
              <div className="flex items-center gap-2 mt-1">
                <input
                  type="text"
                  value={renameSetValue}
                  onChange={(e) => setRenameSetValue(e.target.value)}
                  className="px-3 py-1.5 rounded-lg border border-[#18181B] bg-[#FFFFFF] text-[18px] font-bold"
                  autoFocus
                />
                <button
                  type="button"
                  onClick={() => {
                    if (renameSetValue.trim()) {
                      updateExamSet(activeSet.id, { name: renameSetValue.trim() });
                    }
                    setRenamingSetId(null);
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-[#D32F2F] text-white text-[13px] font-semibold cursor-pointer"
                >
                  Lưu
                </button>
                <button
                  type="button"
                  onClick={() => setRenamingSetId(null)}
                  className="px-2.5 py-1.5 text-[13px] text-[#52525B] cursor-pointer"
                >
                  Hủy
                </button>
              </div>
            ) : (
              <h2 className="text-[28px] font-bold tracking-tight text-[#18181B] leading-tight">
                {activeSet.name}
              </h2>
            )}
            <p className="text-[13.5px] text-[#52525B] mt-1 mb-0">
              {activeSet.papers.length} đề · {totalProblems} bài · tạo ngày {formatDateVN(activeSet.createdAt)}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                setRenamingSetId(activeSet.id);
                setRenameSetValue(activeSet.name);
              }}
              className="px-4 py-2 rounded-[8px] border-[1.5px] border-[#18181B] bg-transparent hover:bg-[#F4F4F5] text-[13.5px] font-semibold cursor-pointer"
            >
              Đổi tên
            </button>
            <button
              type="button"
              onClick={() => setShowResultsSummary((prev) => !prev)}
              className="px-4 py-2 rounded-[8px] border-[1.5px] border-[#18181B] bg-transparent hover:bg-[#F4F4F5] text-[13.5px] font-semibold cursor-pointer"
            >
              {showResultsSummary ? 'Ẩn kết quả' : 'Xem kết quả'}
            </button>
          </div>
        </div>

        {showResultsSummary && (
          <div className="fj-card-subtle p-4">
            <div className="font-bold text-[15px] mb-1">Tóm tắt kết quả làm bộ đề</div>
            <p className="text-[13.5px] text-[#52525B] m-0">
              Bộ đề hiện có {activeSet.papers.length} đề ({totalProblems} bài, tổng {Math.max(10, totalProblems * 10)} điểm tối đa). Xem chi tiết điểm từng học sinh trong mục Lịch sử nộp bài.
            </p>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_310px] gap-10 items-start">
          <div className="space-y-8 min-w-0">
            {/* HÀNG CHỜ DUYỆT VÀO BỘ ĐỀ */}
            {(activeSet.pendingRequests || []).length > 0 && (
              <section>
                <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
                  <h3 className="text-[19px] font-bold text-[#D32F2F]">
                    Chờ duyệt vào bộ đề ({(activeSet.pendingRequests || []).length})
                  </h3>
                  <span className="text-[13px] text-[#52525B]">
                    Chỉ khi giáo viên bấm Duyệt học sinh mới mở làm đề được
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <div className="min-w-[540px]">
                    <div className="border-t-2 border-[#D32F2F] py-2.5 grid grid-cols-[1.1fr_1.4fr_95px_190px] gap-3 text-[13px] text-[#52525B]">
                      <span>Học sinh</span>
                      <span>Nội dung CK / Ghi chú</span>
                      <span>Nhận lúc</span>
                      <span className="text-right">Thao tác</span>
                    </div>
                    <div className="border-b border-[#D4D4D8] divide-y divide-[#D4D4D8]">
                      {(activeSet.pendingRequests || []).map((req) => (
                        <div
                          key={req.id}
                          className="py-3.5 grid grid-cols-[1.1fr_1.4fr_95px_190px] gap-3 items-center text-[13.5px]"
                        >
                          <div className="min-w-0">
                            <b className="text-[#18181B] block truncate">{req.studentName}</b>
                            {req.parentZalo && (
                              <span className="font-mono text-[12px] text-[#52525B]">
                                Zalo: {req.parentZalo}
                              </span>
                            )}
                          </div>
                          <span className="font-mono text-[12.5px] text-[#18181B] break-all">
                            {req.transferNote || 'Đăng ký bằng mã'}
                          </span>
                          <span className="text-[12.5px] text-[#52525B]">{req.receivedAtLabel}</span>
                          <div className="text-right flex items-center justify-end gap-3">
                            <button
                              type="button"
                              onClick={() => {
                                approveExamSetRequest(activeSet.id, req.id);
                                showToast(
                                  `Đã duyệt ${req.studentName}`,
                                  `Đã mở "${activeSet.name}" cho ${req.studentName}.`,
                                  'success'
                                );
                              }}
                              className="px-3 py-1.5 rounded-[7px] bg-[#1B8A4B] hover:bg-[#146B39] text-white text-[12.5px] font-semibold cursor-pointer"
                            >
                              Duyệt vào đề
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                openConfirmModal({
                                  title: `Từ chối "${req.studentName}"`,
                                  message: `Gỡ yêu cầu xin vào "${activeSet.name}" của ${req.studentName}?`,
                                  confirmLabel: 'Xác nhận từ chối',
                                  onConfirm: () => {
                                    rejectExamSetRequest(activeSet.id, req.id);
                                    showToast(`Đã từ chối ${req.studentName}`, 'Đã gỡ khỏi danh sách chờ duyệt.', 'info');
                                  },
                                });
                              }}
                              className="text-[12.5px] text-[#52525B] hover:text-[#D32F2F] font-medium cursor-pointer"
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

            <section>
              <div className="flex items-baseline justify-between mb-3">
                <h3 className="text-[19px] font-bold text-[#18181B]">Danh sách đề trong bộ</h3>
              <button
                type="button"
                onClick={() => {
                  const added = addPaperToExamSet(activeSet.id);
                  if (added) {
                    showToast('Đã thêm đề mới', `Đã tạo "${added.name}" trong ${activeSet.name}.`, 'success');
                  }
                }}
                className="inline-flex items-center gap-1 text-[#D32F2F] hover:text-[#B71C1C] font-semibold text-[13.5px] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Thêm đề</span>
              </button>
            </div>

            <div className="overflow-x-auto">
              <div className="min-w-[540px]">
                <div className="border-t-2 border-[#18181B] py-2.5 grid grid-cols-[40px_1fr_70px_1.5fr_140px] gap-3 text-[13px] text-[#52525B]">
                  <span>#</span>
                  <span>Đề</span>
                  <span>Số bài</span>
                  <span>Các bài</span>
                  <span />
                </div>

                <div className="border-b border-[#D4D4D8] divide-y divide-[#D4D4D8]">
                  {activeSet.papers.map((paper, idx) => {
                    const isEmpty = paper.problemIds.length === 0;
                    const displayCodes = paper.problemIds.map((ref) => getRefDisplayCode(ref));
                    const previewCodes =
                      displayCodes.length <= 3
                        ? displayCodes.join(', ')
                        : `${displayCodes.slice(0, 2).join(', ')}, +${displayCodes.length - 2}`;

                    return (
                      <div
                        key={paper.id}
                        className="fj-row-hover py-3.5 grid grid-cols-[40px_1fr_70px_1.5fr_140px] gap-3 items-center text-[13.5px]"
                      >
                        <span className="text-[#52525B] font-mono">{idx + 1}</span>
                        <div>
                          {renamingPaperId === paper.id ? (
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                value={renamePaperValue}
                                onChange={(e) => setRenamePaperValue(e.target.value)}
                                className="px-2 py-1 rounded border border-[#18181B] bg-[#FFFFFF] text-[13px] w-32"
                                autoFocus
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  renamePaperInExamSet(activeSet.id, paper.id, renamePaperValue);
                                  setRenamingPaperId(null);
                                }}
                                className="text-[12px] font-semibold text-[#D32F2F] cursor-pointer"
                              >
                                Lưu
                              </button>
                            </div>
                          ) : (
                            <b className="text-[#18181B]">{paper.name}</b>
                          )}
                        </div>

                        <span className="font-mono font-semibold">{paper.problemIds.length}</span>

                        <div className="truncate">
                          {isEmpty ? (
                            <span className="font-semibold text-[#B35F00]">Chưa có bài</span>
                          ) : (
                            <span className="font-mono text-[12.5px] text-[#3F3F46]">{previewCodes}</span>
                          )}
                        </div>

                        <div className="text-right whitespace-nowrap space-x-3">
                          <button
                            type="button"
                            onClick={() => handleOpenPicker(activeSet, paper)}
                            className="text-[#D32F2F] hover:underline font-semibold cursor-pointer"
                          >
                            Chọn bài
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingPaperId(paper.id);
                              setRenamePaperValue(paper.name);
                            }}
                            className="text-[#52525B] hover:text-[#18181B] cursor-pointer"
                          >
                            Đổi tên
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>
          </div>

          <aside className="border-t-2 border-[#18181B] pt-4 sticky top-4 space-y-6">
            <div className="space-y-3">
              <div className="flex items-baseline justify-between">
                <h3 className="text-[18px] font-bold text-[#18181B]">Phạm vi truy cập</h3>
                <button
                  type="button"
                  onClick={() => handleOpenAssignModal(activeSet)}
                  className="text-[13px] font-semibold text-[#D32F2F] hover:underline cursor-pointer"
                >
                  + Giao lớp
                </button>
              </div>

              <div className="border-y border-[#D4D4D8] divide-y divide-[#D4D4D8]">
                <div className="py-3.5 flex justify-between items-center text-[13.5px]">
                  <div>
                    <div className="text-[12px] text-[#52525B]">Mã bộ đề (nhập mã cần GV duyệt)</div>
                    <b className="font-mono text-[16px] text-[#18181B]">{activeSet.joinCode}</b>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(activeSet.joinCode);
                      showToast('Đã sao chép mã bộ đề', `Mã "${activeSet.joinCode}" đã lưu.`, 'success');
                    }}
                    className="text-[13px] text-[#52525B] hover:text-[#18181B] underline underline-offset-2 cursor-pointer"
                  >
                    Sao chép
                  </button>
                </div>

                {audienceList.map((item) => (
                  <div
                    key={item.key}
                    className="py-3 flex justify-between items-center text-[13.5px]"
                  >
                    <div>
                      <b className="text-[#18181B]">Lớp {item.name}</b>
                      <div className="text-[12px] text-[#52525B]">{item.studentCount} học sinh</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => unassignClassFromExamSet(activeSet.id, item.key)}
                      className="text-[12.5px] text-[#52525B] hover:text-[#D32F2F] cursor-pointer"
                    >
                      Bỏ giao
                    </button>
                  </div>
                ))}

                {activeSet.openFromDate && (
                  <div className="py-3 text-[13px] text-[#52525B]">
                    Mở từ ngày: <b className="font-mono text-[#18181B]">{activeSet.openFromDate}</b>
                  </div>
                )}
              </div>
            </div>

            {/* Cài đặt Gắn / Bỏ ảnh STK cho bộ đề này */}
            <div className="border-t-2 border-[#18181B] pt-4 space-y-3">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-[17px] font-bold text-[#18181B]">Thu phí &amp; Ảnh STK</h3>
                <button
                  type="button"
                  onClick={() => setIsPaymentModalOpen(true)}
                  className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-[#D32F2F] hover:underline cursor-pointer"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  <span>{paymentConfig.qrImageUrl ? 'Sửa ảnh STK' : 'Thêm ảnh STK'}</span>
                </button>
              </div>

              <label className="flex items-start gap-2.5 cursor-pointer text-[13.5px] text-[#18181B]">
                <input
                  type="checkbox"
                  checked={Boolean(activeSet.requirePayment)}
                  onChange={(e) => {
                    const next = e.target.checked;
                    updateExamSet(activeSet.id, { requirePayment: next });
                    showToast(
                      next ? 'Đã gắn ảnh STK cho bộ đề' : 'Đã bỏ ảnh STK (Miễn phí)',
                      next
                        ? 'Học sinh nhập mã bộ đề sẽ thấy ảnh STK chuyển khoản trước khi gửi duyệt.'
                        : 'Bộ đề chuyển sang Miễn phí (không hiện ảnh STK).',
                      'info'
                    );
                  }}
                  className="mt-1 accent-[#D32F2F]"
                />
                <span>
                  <b>Gắn ảnh STK chuyển khoản</b>
                  <span className="block text-[12px] text-[#52525B] mt-0.5">
                    {activeSet.requirePayment
                      ? 'Đang thu phí — hiện ảnh STK chung.'
                      : 'Đang miễn phí — bỏ chọn để ẩn STK.'}
                  </span>
                </span>
              </label>

              {activeSet.requirePayment && (
                <div>
                  <label className="block text-[12.5px] font-semibold text-[#52525B] mb-1">
                    Học phí bộ đề (tùy chọn)
                  </label>
                  <input
                    type="text"
                    value={activeSet.tuitionFee || ''}
                    onChange={(e) => updateExamSet(activeSet.id, { tuitionFee: e.target.value })}
                    placeholder="VD: 150.000đ"
                    className="w-full px-3 py-1.5 rounded-[7px] border border-[#D4D4D8] bg-[#FFFFFF] text-[13.5px] font-mono"
                  />
                </div>
              )}
            </div>
          </aside>
        </div>

        <PaymentConfigModal
          isOpen={isPaymentModalOpen}
          onClose={() => setIsPaymentModalOpen(false)}
        />

        {/* Modal Giao bộ đề cho lớp */}
        {assignModalSetId === activeSet.id && (
          <div
            onClick={() => setAssignModalSetId(null)}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[460px] bg-[#FFFFFF] border border-[#D4D4D8] p-6 text-[#18181B] shadow-2xl rounded-xl space-y-4"
            >
              <div className="flex items-center justify-between pb-3 border-b border-[#D4D4D8]">
                <div>
                  <h3 className="text-[19px] font-bold">Giao bộ đề cho lớp</h3>
                  <p className="text-[13px] text-[#52525B]">
                    {activeSet.name} · {activeSet.papers.length} đề · {totalProblems} bài
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAssignModalSetId(null)}
                  className="p-1 text-[#52525B] hover:text-[#18181B] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-2 max-h-[220px] overflow-y-auto">
                {classes.map((cls) => {
                  const already =
                    activeSet.assignedClassIds.includes(cls.id) ||
                    (activeSet.assignedClassNames || []).some(
                      (n) => n.toLowerCase() === cls.className.toLowerCase()
                    );
                  const checked = already || assignClassChecked.includes(cls.id);
                  return (
                    <label
                      key={cls.id}
                      className="flex items-center gap-2.5 p-2.5 rounded-[8px] bg-[#FAFAFA] text-[14px] cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={already}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setAssignClassChecked((prev) => [...prev, cls.id]);
                          } else {
                            setAssignClassChecked((prev) => prev.filter((id) => id !== cls.id));
                          }
                        }}
                      />
                      <span>
                        <b>{cls.className}</b> · {getStudentsInClass(cls.id).length} HS
                        {already && <span className="text-[#52525B]"> (đã giao)</span>}
                      </span>
                    </label>
                  );
                })}
              </div>

              <label className="block text-[13.5px]">
                <span className="text-[#52525B] font-semibold block mb-1">
                  Mở từ ngày (không bắt buộc)
                </span>
                <input
                  type="date"
                  value={assignOpenFromDate}
                  onChange={(e) => setAssignOpenFromDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-[8px] border border-[#D4D4D8] bg-white text-[#18181B]"
                />
              </label>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#D4D4D8]">
                <button
                  type="button"
                  onClick={() => setAssignModalSetId(null)}
                  className="px-4 py-2 rounded-[8px] border border-[#D4D4D8] text-[13.5px] font-semibold cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const names = classes
                      .filter((c) => assignClassChecked.includes(c.id))
                      .map((c) => c.className);
                    assignClassesToExamSet(
                      activeSet.id,
                      assignClassChecked,
                      names,
                      assignOpenFromDate || undefined
                    );
                    showToast('Đã giao bộ đề', `Đã cập nhật danh sách lớp cho "${activeSet.name}".`, 'success');
                    setAssignModalSetId(null);
                  }}
                  className="px-5 py-2 rounded-[8px] bg-[#D32F2F] hover:bg-[#B71C1C] text-white font-semibold text-[13.5px] cursor-pointer"
                >
                  Giao bộ đề
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ================================================================
  // VIEW 1: DANH SÁCH BỘ ĐỀ PHẲNG TRỰC TIẾP TRÊN GIẤY #FFFFFF
  // ================================================================
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-[20px] font-bold text-[#18181B]">Danh sách Bộ đề ({examSets.length})</h2>
          <p className="text-[13.5px] text-[#52525B] mt-0.5 mb-0">
            Tạo 1 bộ gồm nhiều đề thi, giao cho nhiều lớp hoặc phát mã trực tiếp.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setIsPaymentModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[8px] border border-[#D4D4D8] bg-[#FFFFFF] hover:border-[#18181B] text-[#18181B] text-[13.5px] font-semibold transition-colors cursor-pointer"
          >
            <QrCode className="w-4 h-4 text-[#D32F2F]" />
            <span>{paymentConfig.qrImageUrl ? 'Ảnh STK (Đã gắn)' : 'Cài đặt ảnh STK'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setCreateName(`Bộ Đề Số ${examSets.length + 1}`);
              setCreateCount('10');
              setCreateTimeLimit('');
              setCreatePattern('Đề số {số}');
              setCreateRequirePayment(false);
              setCreateTuitionFee('');
              goView({ mode: 'create' });
            }}
            className="px-4 py-2 rounded-[8px] bg-[#D32F2F] hover:bg-[#B71C1C] text-white text-[14px] font-semibold transition-colors cursor-pointer shrink-0"
          >
            + Tạo bộ đề
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <div className="min-w-[680px]">
          <div className="border-t-2 border-[#18181B] py-2.5 grid grid-cols-[1.6fr_80px_80px_1.6fr_180px] gap-4 items-center text-[13px] text-[#52525B]">
            <span>Tên bộ đề</span>
            <span>Số đề</span>
            <span>Số bài</span>
            <span>Phạm vi &amp; Mã</span>
            <span />
          </div>

          {examSets.length === 0 ? (
            <div className="border-t border-b border-[#D4D4D8] py-12 text-center text-[14px] text-[#52525B]">
              Chưa có bộ đề nào. Bấm <b>+ Tạo bộ đề</b> để tạo nhanh trong 1 bước.
            </div>
          ) : (
            <div className="border-b border-[#D4D4D8] divide-y divide-[#D4D4D8]">
              {examSets.map((es) => {
                const totalProbs = es.papers.reduce((s, p) => s + p.problemIds.length, 0);
                const audience = getExamSetAudienceLabels(es);
                const pendingCount = (es.pendingRequests || []).length;
                const hasStk = Boolean(es.requirePayment);

                return (
                  <div
                    key={es.id}
                    className="fj-row-hover py-4 grid grid-cols-[1.6fr_80px_80px_1.6fr_180px] gap-4 items-center text-[14px]"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <b className="text-[15px] text-[#18181B] truncate">{es.name}</b>
                        {pendingCount > 0 && (
                          <span className="font-mono text-[12px] font-bold text-[#D32F2F] shrink-0">
                            · {pendingCount} chờ duyệt
                          </span>
                        )}
                      </div>
                      <div className="text-[12.5px] text-[#52525B] flex flex-wrap items-center gap-x-2 mt-0.5">
                        <span className={hasStk ? 'text-[#B35F00] font-semibold' : 'text-[#1B8A4B] font-semibold'}>
                          {hasStk ? (es.tuitionFee ? `Có STK · ${es.tuitionFee}` : 'Có STK') : 'Miễn phí'}
                        </span>
                        <span>·</span>
                        <button
                          type="button"
                          onClick={() => {
                            updateExamSet(es.id, { requirePayment: !hasStk });
                            showToast(
                              !hasStk ? 'Đã gắn ảnh STK cho bộ đề' : 'Đã bỏ ảnh STK (Miễn phí)',
                              !hasStk
                                ? `Bộ đề "${es.name}" sẽ hiện ảnh STK khi học sinh nhập mã xin vào.`
                                : `Bộ đề "${es.name}" đã chuyển sang Miễn phí.`,
                              'info'
                            );
                          }}
                          className="text-[12px] text-[#52525B] hover:text-[#D32F2F] underline underline-offset-2 cursor-pointer"
                        >
                          {hasStk ? 'Bỏ STK' : 'Gắn STK'}
                        </button>
                        <span>·</span>
                        <span>{formatDateVN(es.createdAt)}</span>
                      </div>
                    </div>

                    <span className="font-mono font-semibold">{es.papers.length}</span>
                    <span className="font-mono font-semibold">{totalProbs}</span>

                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className="font-mono text-[13.5px] font-bold text-[#18181B]">
                        {es.joinCode}
                      </span>
                      <span className="text-[#D4D4D8]">·</span>
                      {audience.length > 0 ? (
                        <span className="text-[13.5px] text-[#3F3F46] truncate">
                          {audience.map((a) => a.name).join(', ')}
                        </span>
                      ) : (
                        <span className="text-[13px] text-[#52525B]">Chưa giao lớp</span>
                      )}
                    </div>

                    <div className="text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          goView({ mode: 'detail', examSetId: es.id });
                          setRenamingSetId(es.id);
                          setRenameSetValue(es.name);
                        }}
                        className="text-[13.5px] text-[#52525B] hover:text-[#18181B] cursor-pointer"
                      >
                        Sửa
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          openConfirmModal({
                            title: `Xóa "${es.name}"`,
                            message:
                              'Xóa bộ đề này khỏi danh sách cục bộ? Các bài tập gốc trong Kho bài vẫn được giữ nguyên.',
                            confirmLabel: 'Xóa bộ đề',
                            onConfirm: () => deleteExamSet(es.id),
                          });
                        }}
                        className="text-[13.5px] text-[#52525B] hover:text-[#D32F2F] cursor-pointer ml-3"
                      >
                        Xóa
                      </button>
                      <button
                        type="button"
                        onClick={() => goView({ mode: 'detail', examSetId: es.id })}
                        className="text-[14px] font-semibold text-[#D32F2F] hover:underline cursor-pointer ml-4"
                      >
                        Mở →
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <p className="pt-3 text-[12.5px] text-[#52525B] m-0">
            Dữ liệu Bộ đề đang lưu cục bộ trên trình duyệt để xem thử giao diện localhost.
          </p>
        </div>
      </div>

      <PaymentConfigModal
        isOpen={isPaymentModalOpen}
        onClose={() => setIsPaymentModalOpen(false)}
      />
    </div>
  );
};
