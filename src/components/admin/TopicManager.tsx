import React, { useState, useMemo, useEffect } from 'react';
import { useJudge } from '../../context/JudgeContext';
import {
  isTopicAssignedToClass,
  isResourceOwnedByTeacher,
  mergeTeacherTopicClassIds,
  type Topic,
  type Problem,
  type Classroom,
} from '../../types/judge';
import { idbService } from '../../services/db';
import { storageService } from '../../services/storageService';
import { ProblemEditorModal } from './ProblemEditorModal';
import { TestCaseManagerModal } from './TestCaseManagerModal';
import { VideoConfigModal } from './VideoConfigModal';
import { ErrorBoundary } from '../common/ErrorBoundary';
import { X, ChevronDown } from 'lucide-react';

interface TopicManagerProps {
  initialClassId?: string;
}

export const TopicManager: React.FC<TopicManagerProps> = ({ initialClassId }) => {
  const {
    topics,
    problems,
    classes,
    adminEmail,
    activeClassId,
    addTopic,
    updateTopic,
    deleteTopic,
    deleteProblem,
    reorderTopics,
    openConfirmModal,
  } = useJudge();

  const [isAddingTopic, setIsAddingTopic] = useState(false);
  const [editingTopicId, setEditingTopicId] = useState<string | null>(null);
  const [expandedTopicId, setExpandedTopicId] = useState<string | null>(null);

  // Tab switcher: 'topics' (Danh sách chủ đề) vs 'problems' (Các bài tập)
  const [activeTab, setActiveTabState] = useState<'topics' | 'problems'>(() => {
    return (storageService.getTopicManagerTab() as any) || 'topics';
  });
  const setActiveTab = (tab: 'topics' | 'problems') => {
    setActiveTabState(tab);
    storageService.setTopicManagerTab(tab);
  };

  // Filter & Search states cho Tab "Các bài tập"
  const [problemSearch, setProblemSearch] = useState('');
  const [problemTopicFilter, setProblemTopicFilter] = useState<string>('ALL'); // 'ALL' | '__UNASSIGNED__' | topicId

  // Bộ lọc chủ đề theo lớp học
  const [selectedClassFilter, setSelectedClassFilter] = useState<string>(initialClassId || 'ALL');

  // Drag and drop state để kéo thả sắp xếp chủ đề
  const [draggedIdx, setDraggedIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);

  // Form states for Topic
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  // Danh sách các classId được tích chọn (Hỗ trợ chọn nhiều lớp)
  const [selectedClassIds, setSelectedClassIds] = useState<string[]>(initialClassId ? [initialClassId] : ['ALL']);

  // Modals for Problem Actions
  const [creatingForTopicId, setCreatingForTopicId] = useState<string | null>(null);
  const [editingProblem, setEditingProblem] = useState<Problem | null>(null);
  const [managingTestsProblem, setManagingTestsProblem] = useState<Problem | null>(null);
  const [configuringVideoProblem, setConfiguringVideoProblem] = useState<Problem | null>(null);

  // Bộ đệm số lượng test case thực tế từ IndexedDB
  const [asyncTestCounts, setAsyncTestCounts] = useState<Record<string, number>>({});
  useEffect(() => {
    let isMounted = true;
    (async () => {
      const counts: Record<string, number> = {};
      for (const p of problems) {
        if (p.testCases && p.testCases.length > 0) {
          counts[p.id] = p.testCases.length;
        } else {
          const dbTests = await idbService.getTestCases(p.id);
          if (dbTests && dbTests.length > 0) {
            counts[p.id] = dbTests.length;
          }
        }
      }
      if (isMounted) setAsyncTestCounts(counts);
    })();
    return () => {
      isMounted = false;
    };
  }, [problems]);

  // Helper kiểm tra một chủ đề có thuộc lớp học được lọc không
  const isTopicInClass = (t: Topic, filterClassId: string): boolean => {
    if (filterClassId === 'ALL') return true;
    const targetCls = classes.find((c) => c.id === filterClassId);
    return isTopicAssignedToClass(t, filterClassId, targetCls);
  };

  // Danh sách các lớp học hợp lệ thực tế đang được chọn
  const selectedClassObjects: Classroom[] = useMemo(() => {
    if (selectedClassIds.includes('ALL')) {
      return classes;
    }
    const idSet = new Set(selectedClassIds);
    return classes.filter((c: Classroom) => idSet.has(c.id));
  }, [classes, selectedClassIds]);

  const isAllClasses =
    selectedClassIds.includes('ALL') ||
    (classes.length > 0 && selectedClassObjects.length === classes.length);

  const handleToggleClass = (classIdToToggle: string) => {
    setSelectedClassIds((prev) => {
      const validClassIdSet = new Set(classes.map((c) => c.id));
      const currentlySelected = prev.includes('ALL')
        ? classes.map((c) => c.id)
        : prev.filter((id) => validClassIdSet.has(id));

      if (currentlySelected.includes(classIdToToggle)) {
        return currentlySelected.filter((id) => id !== classIdToToggle);
      } else {
        const next = [...currentlySelected, classIdToToggle];
        if (next.length >= classes.length && classes.length > 0) {
          return ['ALL'];
        }
        return next;
      }
    });
  };

  const handleSelectAllClasses = () => {
    setSelectedClassIds(['ALL']);
  };

  const handleClearAllClasses = () => {
    setSelectedClassIds([]);
  };

  const handleStartAddTopic = () => {
    setIsAddingTopic(true);
    setEditingTopicId(null);
    setName('');
    setDescription('');
    if (initialClassId) {
      setSelectedClassIds([initialClassId]);
    } else if (selectedClassFilter !== 'ALL') {
      setSelectedClassIds([selectedClassFilter]);
    } else if (activeClassId) {
      setSelectedClassIds([activeClassId]);
    } else {
      setSelectedClassIds(['ALL']);
    }
  };

  const handleStartEditTopic = (t: Topic) => {
    setEditingTopicId(t.id);
    setIsAddingTopic(false);
    setName(t.name);
    setDescription(t.description || '');

    const validClassIdSet = new Set(classes.map((c) => c.id));
    const isOwnedByMe = isResourceOwnedByTeacher(t.teacherId, adminEmail);
    if (t.classIds && t.classIds.length > 0) {
      if (t.classIds.includes('ALL') && isOwnedByMe) {
        setSelectedClassIds(['ALL']);
      } else {
        const valid = t.classIds.filter((id) => validClassIdSet.has(id));
        setSelectedClassIds(valid);
      }
    } else if (t.classId) {
      if (t.classId === 'ALL' && isOwnedByMe) {
        setSelectedClassIds(['ALL']);
      } else if (validClassIdSet.has(t.classId)) {
        setSelectedClassIds([t.classId]);
      } else {
        setSelectedClassIds([]);
      }
    } else {
      setSelectedClassIds(isOwnedByMe ? ['ALL'] : []);
    }
  };

  const handleSaveTopic = () => {
    if (!name.trim()) return;

    if (!isAllClasses && selectedClassObjects.length === 0) {
      return;
    }

    const mySelectedIds = isAllClasses
      ? ['ALL']
      : selectedClassObjects.map((c: Classroom) => c.id);

    if (isAddingTopic) {
      const primaryClassId = mySelectedIds.includes('ALL') ? 'ALL' : (mySelectedIds[0] || '');
      addTopic({
        name: name.trim(),
        description: description.trim(),
        order: topics.length + 1,
        classId: primaryClassId,
        classIds: mySelectedIds,
      });
      setIsAddingTopic(false);
    } else if (editingTopicId) {
      const existing = topics.find((t) => t.id === editingTopicId);
      const existingIds =
        existing?.classIds && existing.classIds.length > 0
          ? existing.classIds
          : existing?.classId
          ? [existing.classId]
          : [];
      const isOwnedByMe = isResourceOwnedByTeacher(existing?.teacherId, adminEmail);
      const finalClassIds = mergeTeacherTopicClassIds(
        existingIds,
        classes.map((c) => c.id),
        mySelectedIds,
        isOwnedByMe
      );
      const primaryClassId = finalClassIds.includes('ALL') ? 'ALL' : (finalClassIds[0] || '');
      updateTopic(editingTopicId, {
        name: name.trim(),
        description: description.trim(),
        classId: primaryClassId,
        classIds: finalClassIds,
      });
      setEditingTopicId(null);
    }
    setName('');
    setDescription('');
    setSelectedClassIds(initialClassId ? [initialClassId] : ['ALL']);
  };

  const handleCancelTopic = () => {
    setIsAddingTopic(false);
    setEditingTopicId(null);
    setName('');
    setDescription('');
    setSelectedClassIds(initialClassId ? [initialClassId] : ['ALL']);
  };

  const handleDragStart = (e: React.DragEvent, index: number) => {
    setDraggedIdx(index);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', index.toString());
  };

  const handleDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverIdx !== index) {
      setDragOverIdx(index);
    }
  };

  const handleDrop = (e: React.DragEvent, dropIndex: number) => {
    e.preventDefault();
    if (draggedIdx === null || draggedIdx === dropIndex) {
      setDraggedIdx(null);
      setDragOverIdx(null);
      return;
    }

    const reordered = [...topics];
    const [draggedItem] = reordered.splice(draggedIdx, 1);
    reordered.splice(dropIndex, 0, draggedItem);

    reorderTopics(reordered.map((t) => t.id));
    setDraggedIdx(null);
    setDragOverIdx(null);
  };

  const handleDragEnd = () => {
    setDraggedIdx(null);
    setDragOverIdx(null);
  };

  // Thống kê số lượng bài tập chưa phân vào chủ đề
  const unassignedProblemsCount = useMemo(() => {
    const validTopicIds = new Set(topics.map((t) => t.id));
    return problems.filter((p) => !p.topicId || !validTopicIds.has(p.topicId)).length;
  }, [problems, topics]);

  // Danh sách bài tập hiển thị trong Tab "Các bài tập"
  const filteredProblems = useMemo(() => {
    const validTopicIds = new Set(topics.map((t) => t.id));
    const q = problemSearch.toLowerCase().trim();

    return problems.filter((p) => {
      // 1. Tìm kiếm theo mã hoặc tiêu đề hoặc tác giả
      if (q) {
        const matchCode = (p.code || '').toLowerCase().includes(q);
        const matchTitle = (p.title || '').toLowerCase().includes(q);
        const matchAuthor = (p.author || '').toLowerCase().includes(q);
        if (!matchCode && !matchTitle && !matchAuthor) return false;
      }

      // 2. Lọc theo chủ đề
      if (problemTopicFilter === '__UNASSIGNED__') {
        if (p.topicId && validTopicIds.has(p.topicId)) return false;
      } else if (problemTopicFilter !== 'ALL') {
        if (p.topicId !== problemTopicFilter) return false;
      }

      return true;
    });
  }, [problems, topics, problemSearch, problemTopicFilter]);

  const [problemsLimit, setProblemsLimit] = useState<number>(15);
  const displayedProblems = useMemo(() => {
    return filteredProblems.slice(0, problemsLimit);
  }, [filteredProblems, problemsLimit]);

  // Danh sách chủ đề sau khi áp dụng bộ lọc theo lớp
  const displayedTopics = topics.filter((t) => isTopicInClass(t, selectedClassFilter));

  return (
    <div className="space-y-6" style={{ fontFamily: "'Be Vietnam Pro', sans-serif" }}>
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-[#18181B] tracking-tight">
            Chủ đề & bài tập
          </h1>
          <p className="text-sm text-[#52525B] mt-1">
            Tạo chủ đề, chọn lớp được giao, thêm bài tập vào từng chủ đề. Kéo thả hàng để đổi thứ tự.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {activeTab === 'problems' ? (
            <button
              onClick={() => setCreatingForTopicId('')}
              className="px-4 py-2 rounded-lg bg-[#D32F2F] hover:bg-[#B71C1C] text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              Thêm bài tập mới
            </button>
          ) : (
            <>
              <button
                onClick={() => setCreatingForTopicId(topics[0]?.id || '')}
                className="px-4 py-2 rounded-lg border border-[#D4D4D8] bg-white hover:bg-[#F4F4F5] text-[#18181B] text-sm font-medium transition-colors cursor-pointer"
              >
                Thêm bài tập mới
              </button>

              {!isAddingTopic && !editingTopicId && (
                <button
                  onClick={handleStartAddTopic}
                  className="px-4 py-2 rounded-lg bg-[#D32F2F] hover:bg-[#B71C1C] text-white text-sm font-semibold transition-colors cursor-pointer"
                >
                  Thêm chủ đề mới
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Tab Switcher: Danh sách Chủ đề vs Các bài tập */}
      <div className="flex items-center gap-6 border-b border-[#D4D4D8] pb-0 pt-1">
        <button
          type="button"
          onClick={() => setActiveTab('topics')}
          className={`pb-2.5 text-sm font-bold transition-colors cursor-pointer ${activeTab === 'topics'
            ? 'border-b-2 border-[#D32F2F] text-[#18181B]'
            : 'border-b-2 border-transparent text-[#52525B] hover:text-[#18181B]'
            }`}
        >
          Danh sách chủ đề ({topics.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('problems')}
          className={`pb-2.5 text-sm font-bold transition-colors cursor-pointer ${activeTab === 'problems'
            ? 'border-b-2 border-[#D32F2F] text-[#18181B]'
            : 'border-b-2 border-transparent text-[#52525B] hover:text-[#18181B]'
            }`}
        >
          Các bài tập ({problems.length})
        </button>
      </div>

      {activeTab === 'topics' && (
        <>
          {/* Bộ lọc chủ đề theo lớp */}
          <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
            <div className="flex items-center gap-2">
              <span className="text-sm text-[#52525B]">Lọc theo lớp</span>
              <select
                value={selectedClassFilter}
                onChange={(e) => setSelectedClassFilter(e.target.value)}
                className="px-3 py-1.5 bg-[#FAFAFA] border border-[#D4D4D8] rounded text-sm text-[#18181B] outline-none cursor-pointer"
              >
                <option value="ALL">Tất cả lớp học ({topics.length} chủ đề)</option>
                {classes.map((cls) => {
                  const count = topics.filter((t) => isTopicInClass(t, cls.id)).length;
                  return (
                    <option key={cls.id} value={cls.id}>
                      {cls.className} ({count} chủ đề)
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="text-sm text-[#52525B]">
              Đang hiển thị {displayedTopics.length} / {topics.length} chủ đề
            </div>
          </div>

          {/* Add / Edit Form Box for Topic */}
          {(isAddingTopic || editingTopicId) && (
            <div className="bg-[#FFFFFF] border border-[#D4D4D8] rounded-2xl p-6 shadow-xl space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-[#E4E4E7]">
                <h4 className="text-base font-bold text-[#18181B]">
                  {isAddingTopic ? 'Tạo chủ đề bài tập mới' : 'Chỉnh sửa chủ đề'}
                </h4>
                <button
                  onClick={handleCancelTopic}
                  className="text-[#52525B] hover:text-[#18181B] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-[#18181B] mb-1">
                    Tên chủ đề: *
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ví dụ: CĐ1 - NHẬP XUẤT VÀ ĐIỀU KIỆN"
                    className="w-full px-3.5 py-2 bg-white border border-[#18181B] rounded-lg text-sm text-[#18181B] placeholder-[#9CA3AF] focus:outline-none focus:ring-1 focus:ring-[#18181B]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#18181B] mb-1">
                    Mô tả ngắn:
                  </label>
                  <input
                    type="text"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Mô tả tóm tắt nội dung chủ đề..."
                    className="w-full px-3.5 py-2 bg-white border border-[#D4D4D8] rounded-lg text-sm text-[#18181B] placeholder-[#9CA3AF] focus:outline-none focus:border-[#18181B]"
                  />
                </div>
              </div>

              {/* Tích chọn lớp học */}
              <div className="space-y-2.5 pt-3 border-t border-[#E4E4E7]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="block text-xs font-bold text-[#18181B]">
                    Giao vào các Lớp học:
                  </label>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSelectAllClasses}
                      className={`px-2.5 py-1 rounded text-xs font-medium border cursor-pointer ${isAllClasses
                        ? 'bg-[#18181B] text-white border-[#18181B]'
                        : 'bg-white text-[#18181B] border-[#D4D4D8]'
                        }`}
                    >
                      Tất cả các lớp
                    </button>
                    <button
                      type="button"
                      onClick={handleClearAllClasses}
                      className="px-2.5 py-1 rounded text-xs font-medium text-[#52525B] bg-white border border-[#D4D4D8] cursor-pointer"
                    >
                      Bỏ chọn
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                  {classes.map((cls) => {
                    const isSelected = isAllClasses || selectedClassObjects.some((c: Classroom) => c.id === cls.id);
                    return (
                      <div
                        key={cls.id}
                        onClick={() => handleToggleClass(cls.id)}
                        className={`p-3 rounded-lg border transition-all cursor-pointer flex items-center justify-between gap-2 select-none ${isSelected
                          ? 'bg-[#FAFAFA] border-[#D32F2F] text-[#18181B]'
                          : 'bg-white border-[#D4D4D8] text-[#52525B]'
                          }`}
                      >
                        <span className="text-xs font-bold truncate">{cls.className}</span>
                        {isSelected && (
                          <span className="text-[10px] font-bold text-[#D32F2F]">Đã chọn</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#E4E4E7]">
                <button
                  onClick={handleCancelTopic}
                  className="px-4 py-2 rounded-lg text-sm font-medium text-[#18181B] hover:text-[#52525B] cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  onClick={handleSaveTopic}
                  disabled={!isAllClasses && selectedClassObjects.length === 0}
                  className="px-5 py-2.5 rounded-lg text-sm font-semibold bg-[#D32F2F] hover:bg-[#B71C1C] text-white transition-colors cursor-pointer disabled:opacity-50"
                >
                  Lưu chủ đề
                </button>
              </div>
            </div>
          )}

          {/* Table */}
          <div className="overflow-x-auto pt-2">
            <div className="min-w-[760px]">
              {/* Table Column Headers */}
              <div className="border-t-2 border-[#18181B] py-3 grid grid-cols-[40px_260px_160px_1fr_100px_160px] items-center gap-3 text-[13px] text-[#52525B] font-normal">
                <div>#</div>
                <div>Tên chủ đề</div>
                <div>Lớp được giao</div>
                <div>Mô tả</div>
                <div>Số bài</div>
                <div></div>
              </div>

              {displayedTopics.length === 0 ? (
                <div className="border-t border-[#D4D4D8] py-12 text-center text-[#52525B]">
                  <p className="text-base font-bold text-[#18181B]">Chưa có chủ đề nào phù hợp</p>
                  <p className="text-xs text-[#52525B] mt-1">
                    Nhấp vào nút "Thêm chủ đề mới" ở trên để bắt đầu tạo chủ đề.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[#D4D4D8]">
                  {displayedTopics.map((t, idx) => {
                    const topicProblems = problems.filter((p) => p.topicId === t.id);
                    const isExpanded = expandedTopicId === t.id;

                    const ids =
                      t.classIds && t.classIds.length > 0
                        ? t.classIds
                        : t.classId
                          ? [t.classId]
                          : ['ALL'];
                    const isOwnedByMe = isResourceOwnedByTeacher(t.teacherId, adminEmail);
                    const isAll = ids.includes('ALL') && isOwnedByMe;
                    const targetClasses = classes.filter((c) => isTopicAssignedToClass(t, c.id, c));
                    const assignedLabel = isAll
                      ? 'Tất cả các lớp'
                      : targetClasses.length > 0
                        ? targetClasses.map((c) => c.className).join(', ')
                        : 'Chưa giao lớp của bạn';

                    return (
                      <div key={t.id}>
                        <div
                          draggable={!editingTopicId}
                          onDragStart={(e) => handleDragStart(e, idx)}
                          onDragOver={(e) => handleDragOver(e, idx)}
                          onDrop={(e) => handleDrop(e, idx)}
                          onDragEnd={handleDragEnd}
                          onClick={() => setExpandedTopicId(isExpanded ? null : t.id)}
                          className={`py-3.5 grid grid-cols-[40px_260px_160px_1fr_100px_160px] items-center gap-3 text-sm hover:bg-black/[0.01] transition-colors cursor-pointer select-none ${draggedIdx === idx ? 'opacity-40' : ''
                            }`}
                        >
                          {/* # */}
                          <div className="text-sm text-[#52525B]">
                            {idx + 1}
                          </div>

                          {/* Tên chủ đề */}
                          <div>
                            <span className="font-bold text-[#18181B] text-sm hover:text-[#D32F2F]">
                              {t.name}
                            </span>
                          </div>

                          {/* Lớp được giao */}
                          <div className="text-sm text-[#18181B] truncate" title={assignedLabel}>
                            {assignedLabel}
                          </div>

                          {/* Mô tả */}
                          <div className="text-sm text-[#52525B] truncate">
                            {t.description || 'Chưa có mô tả'}
                          </div>

                          {/* Số bài */}
                          <div className="text-sm text-[#18181B]">
                            {topicProblems.length} bài
                          </div>

                          {/* Thao tác */}
                          <div className="text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                            <button
                              onClick={() => setCreatingForTopicId(t.id)}
                              className="text-sm font-semibold text-[#D32F2F] hover:underline cursor-pointer"
                            >
                              + Thêm bài
                            </button>
                            <button
                              onClick={() => handleStartEditTopic(t)}
                              className="text-sm text-[#52525B] hover:text-[#18181B] cursor-pointer ml-3"
                            >
                              Sửa
                            </button>
                            <button
                              onClick={() => {
                                openConfirmModal({
                                  title: 'Xác nhận xóa chủ đề',
                                  message: `Bạn có chắc chắn muốn xóa chủ đề "${t.name}"? Các bài tập trong chủ đề này vẫn được bảo lưu.`,
                                  confirmLabel: 'Xác nhận xóa',
                                  onConfirm: () => deleteTopic(t.id),
                                });
                              }}
                              className="text-sm text-[#52525B] hover:text-[#D32F2F] cursor-pointer ml-3"
                            >
                              Xóa
                            </button>
                          </div>
                        </div>

                        {/* Expanded Drill-down Problems list */}
                        {isExpanded && (
                          <div className="bg-[#FAFAFA] border-t border-[#E4E4E7] p-4 sm:p-5 space-y-3">
                            <div className="flex items-center justify-between pb-2 border-b border-[#D4D4D8]">
                              <span className="font-bold text-xs uppercase text-[#18181B]">
                                Danh sách bài tập trong chủ đề: {t.name}
                              </span>
                              <button
                                onClick={() => setCreatingForTopicId(t.id)}
                                className="text-xs font-semibold text-[#D32F2F] hover:underline"
                              >
                                + Thêm bài tập
                              </button>
                            </div>

                            {topicProblems.length === 0 ? (
                              <div className="py-4 text-center text-xs text-[#52525B]">
                                Chủ đề này chưa có bài tập nào. Bấm "+ Thêm bài" để nạp bài tập mới.
                              </div>
                            ) : (
                              <div className="divide-y divide-[#E4E4E7]">
                                {topicProblems.map((prob) => {
                                  const testCount =
                                    prob.testCases && prob.testCases.length > 0
                                      ? prob.testCases.length
                                      : asyncTestCounts[prob.id] || 0;
                                  return (
                                    <div
                                      key={prob.id}
                                      className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                                    >
                                      <div className="flex items-center gap-3">
                                        <span className="font-mono font-bold text-[#18181B]">
                                          {prob.code}
                                        </span>
                                        <span className="font-medium text-[#18181B]">
                                          {prob.title}
                                        </span>
                                        <span className="text-[#52525B]">
                                          • {prob.totalPoints}đ
                                        </span>
                                      </div>

                                      <div className="flex items-center gap-3">
                                        <button
                                          onClick={() => setManagingTestsProblem(prob)}
                                          className="text-xs font-semibold text-[#18181B] hover:underline"
                                        >
                                          {testCount > 0 ? `${testCount} Tests` : 'Chưa có Test!'}
                                        </button>
                                        <button
                                          onClick={() => setConfiguringVideoProblem(prob)}
                                          className="text-xs text-[#52525B] hover:text-[#18181B]"
                                        >
                                          Video
                                        </button>
                                        <button
                                          onClick={() => setEditingProblem(prob)}
                                          className="text-xs text-[#52525B] hover:text-[#18181B]"
                                        >
                                          Sửa
                                        </button>
                                        <button
                                          onClick={() => {
                                            openConfirmModal({
                                              title: 'Xác nhận xóa bài tập',
                                              message: `Bạn có chắc chắn muốn xóa bài [${prob.code}] "${prob.title}"?`,
                                              confirmLabel: 'Xác nhận xóa',
                                              onConfirm: () => deleteProblem(prob.id),
                                            });
                                          }}
                                          className="text-xs text-[#52525B] hover:text-[#D32F2F]"
                                        >
                                          Xóa
                                        </button>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* Tab Các bài tập */}
      {activeTab === 'problems' && (
        <div className="space-y-4 animate-in fade-in duration-200">
          {/* Bộ lọc & Tìm kiếm bài tập */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
            <div className="flex flex-wrap items-center gap-3 flex-1">
              <input
                type="text"
                value={problemSearch}
                onChange={(e) => setProblemSearch(e.target.value)}
                placeholder="Tìm theo mã bài, tiêu đề hoặc tác giả"
                className="flex-1 max-w-xl px-4 py-2 bg-white border border-[#D4D4D8] rounded-lg text-sm text-[#18181B] placeholder-[#9CA3AF] focus:outline-none focus:border-[#18181B]"
              />

              <div className="relative">
                <select
                  value={problemTopicFilter}
                  onChange={(e) => setProblemTopicFilter(e.target.value)}
                  className="appearance-none bg-white border border-[#D4D4D8] rounded-lg px-3.5 py-2 pr-8 text-sm font-medium text-[#18181B] focus:outline-none focus:border-[#18181B] cursor-pointer"
                >
                  <option value="ALL">Tất cả chủ đề ({problems.length} bài)</option>
                  <option value="__UNASSIGNED__">
                    Chưa phân vào chủ đề ({unassignedProblemsCount} bài)
                  </option>
                  {topics.map((t) => {
                    const count = problems.filter((p) => p.topicId === t.id).length;
                    return (
                      <option key={t.id} value={t.id}>
                        {t.name} ({count} bài)
                      </option>
                    );
                  })}
                </select>
                <ChevronDown className="w-4 h-4 text-[#52525B] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            <div className="text-sm text-[#52525B] whitespace-nowrap">
              Hiện {filteredProblems.length} / {problems.length} bài
            </div>
          </div>

          {/* Bảng danh sách tất cả các bài tập */}
          <div className="overflow-x-auto pt-2">
            <div className="min-w-[760px]">
              {/* Header */}
              <div className="border-t-2 border-[#18181B] py-3 grid grid-cols-[40px_160px_180px_100px_160px_100px_1fr] items-center gap-3 text-xs text-[#52525B] font-normal">
                <div>#</div>
                <div>Mã bài</div>
                <div>Chủ đề</div>
                <div>Lớp</div>
                <div>Thông số</div>
                <div>Test</div>
                <div></div>
              </div>

              {filteredProblems.length === 0 ? (
                <div className="border-t border-[#D4D4D8] py-12 text-center text-[#52525B]">
                  <p className="text-base font-bold text-[#18181B]">Không tìm thấy bài tập nào phù hợp</p>
                  <p className="text-xs text-[#52525B] mt-1">
                    Thử thay đổi bộ lọc tìm kiếm hoặc nhấp vào "Thêm bài tập mới" để tạo bài tập.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[#E4E4E7]">
                  {displayedProblems.map((prob, idx) => {
                    const topic = topics.find((t) => t.id === prob.topicId);
                    const targetClass = classes.find((c) => c.id === prob.classId);
                    const testCount =
                      prob.testCases && prob.testCases.length > 0
                        ? prob.testCases.length
                        : (asyncTestCounts[prob.id] || 0);

                    // Xác định lớp được giao
                    let assignedClassLabel = 'Tất cả';
                    if (topic) {
                      const topicClassIds = topic.classIds && topic.classIds.length > 0
                        ? topic.classIds
                        : (topic.classId ? [topic.classId] : ['ALL']);
                      if (!topicClassIds.includes('ALL')) {
                        const targetClasses = classes.filter((c) => topicClassIds.includes(c.id));
                        assignedClassLabel = targetClasses.length > 0
                          ? targetClasses.map((c) => c.className).join(', ')
                          : 'Chưa giao';
                      }
                    } else if (prob.classId && prob.classId !== 'ALL' && prob.classId !== 'NONE') {
                      assignedClassLabel = targetClass?.className || prob.classId;
                    } else if (prob.classId === 'NONE') {
                      assignedClassLabel = 'Lưu trữ';
                    }

                    return (
                      <div
                        key={prob.id}
                        className="py-3.5 grid grid-cols-[40px_160px_180px_100px_160px_100px_1fr] items-center gap-3 text-sm hover:bg-[#FAFAFA] transition-colors"
                      >
                        {/* # */}
                        <div className="text-sm text-[#52525B]">
                          {idx + 1}
                        </div>

                        {/* Mã bài */}
                        <div>
                          <span className="font-bold font-mono text-[#18181B] text-sm">
                            {prob.code}
                          </span>
                        </div>

                        {/* Chủ đề */}
                        <div className="text-sm text-[#18181B] truncate" title={topic?.name || 'Chưa phân chủ đề'}>
                          {topic?.name || 'Chưa phân chủ đề'}
                        </div>

                        {/* Lớp */}
                        <div className="text-sm text-[#18181B] truncate" title={assignedClassLabel}>
                          {assignedClassLabel}
                        </div>

                        {/* Thông số */}
                        <div>
                          <div className="text-sm text-[#18181B] font-medium">
                            {prob.totalPoints || 10} điểm · {prob.difficulty || 'Dễ'}
                          </div>
                          <div className="text-xs text-[#52525B]">
                            {prob.timeLimit || 1} giây · {prob.memoryLimit || 1024} MB
                          </div>
                        </div>

                        {/* Test */}
                        <div>
                          <button
                            type="button"
                            onClick={() => setManagingTestsProblem(prob)}
                            className="font-mono font-bold text-sm text-[#D32F2F] hover:underline cursor-pointer"
                          >
                            {testCount} test
                          </button>
                        </div>

                        {/* Thao tác */}
                        <div className="text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setConfiguringVideoProblem(prob)}
                            className="text-sm text-[#52525B] hover:text-[#18181B] cursor-pointer"
                          >
                            Gắn video
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingProblem(prob)}
                            className="text-sm text-[#52525B] hover:text-[#18181B] cursor-pointer ml-3"
                          >
                            Sửa
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              openConfirmModal({
                                title: 'Xác nhận xóa bài tập',
                                message: `Bạn có chắc chắn muốn xóa bài [${prob.code}] "${prob.title}"? Tất cả bài nộp liên quan cũng sẽ bị gỡ bỏ.`,
                                confirmLabel: 'Xác nhận xóa',
                                onConfirm: () => deleteProblem(prob.id),
                              });
                            }}
                            className="text-sm text-[#52525B] hover:text-[#D32F2F] cursor-pointer ml-3"
                          >
                            Xóa
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Footer */}
              <div className="border-t border-[#D4D4D8] pt-4 mt-2 flex items-center justify-between text-xs text-[#52525B]">
                <div>
                  Hiện {displayedProblems.length} trong {filteredProblems.length} bài
                </div>
                {filteredProblems.length > problemsLimit && (
                  <button
                    type="button"
                    onClick={() => setProblemsLimit((prev) => prev + 20)}
                    className="text-[#D32F2F] font-semibold hover:underline cursor-pointer"
                  >
                    Xem thêm →
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Problem Editor Modal */}
      {(creatingForTopicId !== null || editingProblem !== null) && (
        <ProblemEditorModal
          problem={editingProblem}
          initialTopicId={creatingForTopicId || undefined}
          classId={
            creatingForTopicId
              ? (() => {
                const targetTopic = topics.find((t) => t.id === creatingForTopicId);
                if (!targetTopic) return undefined;
                const ids = targetTopic.classIds && targetTopic.classIds.length > 0
                  ? targetTopic.classIds
                  : (targetTopic.classId ? [targetTopic.classId] : ['ALL']);
                return ids[0] !== 'ALL' ? ids[0] : undefined;
              })()
              : undefined
          }
          onClose={() => {
            setCreatingForTopicId(null);
            setEditingProblem(null);
          }}
        />
      )}

      {/* Test Case Manager Modal */}
      {managingTestsProblem && (
        <ErrorBoundary
          fallback={(_err, reset) => (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
              <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-sm w-full p-6 text-center shadow-2xl space-y-4">
                <h4 className="text-sm font-bold text-white">Đã lưu trữ an toàn cấu hình</h4>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Dữ liệu bài tập của bạn đã được bảo vệ. Vui lòng thử mở lại cửa sổ test case.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    reset();
                    setManagingTestsProblem(null);
                  }}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold transition-all"
                >
                  Đóng cửa sổ
                </button>
              </div>
            </div>
          )}
        >
          <TestCaseManagerModal
            problem={managingTestsProblem}
            onClose={() => setManagingTestsProblem(null)}
          />
        </ErrorBoundary>
      )}

      {/* Video Config Modal */}
      {configuringVideoProblem && (
        <VideoConfigModal
          problem={configuringVideoProblem}
          onClose={() => setConfiguringVideoProblem(null)}
        />
      )}
    </div>
  );
};
