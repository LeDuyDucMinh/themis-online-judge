import React, { useState, useEffect, useMemo } from 'react';
import { useJudge } from '../../context/JudgeContext';
import { useUnifiedFeatures } from '../../context/UnifiedFeatureContext';
import { TopicManager } from './TopicManager';
import { TeacherExamSetManager } from './TeacherExamSetManager';
import { BatchZipImportModal } from './BatchZipImportModal';
import { getDuplicateProblemCodeSet } from '../../types/judge';
import { getEffectiveTestCount, getProblemAssignedClasses } from '../../utils/teacherMetrics';

export type ProblemBankFilterMode = 'all' | 'missing_tests' | 'unassigned';

interface ProblemBankProps {
  initialFilter?: ProblemBankFilterMode;
  onOpenProblemEditor: (problemId: string | 'NEW', focusSection?: 'info' | 'de' | 'test' | 'giao') => void;
  onOpenClass: (classId: string) => void;
  onBreadcrumbChange?: (parts: string[] | null) => void;
}

export const ProblemBank: React.FC<ProblemBankProps> = ({
  initialFilter = 'all',
  onOpenProblemEditor,
  onBreadcrumbChange,
}) => {
  const {
    problems,
    topics,
    classes,
    problemTestCounts,
    refreshProblemTestCounts,
  } = useJudge();

  const { examSets } = useUnifiedFeatures();

  const [activeTab, setActiveTab] = useState<'problems' | 'topics' | 'sets'>('problems');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedTopicId, setSelectedTopicId] = useState<string>('ALL');
  const [chipFilter, setChipFilter] = useState<ProblemBankFilterMode>(initialFilter);
  const [isBatchImportOpen, setIsBatchImportOpen] = useState(false);

  useEffect(() => {
    setChipFilter(initialFilter);
    if (initialFilter !== 'all') {
      setActiveTab('problems');
    }
  }, [initialFilter]);

  useEffect(() => {
    if (!onBreadcrumbChange) return;
    if (activeTab === 'sets') {
      onBreadcrumbChange(['Kho học liệu', 'Bộ đề']);
    } else if (activeTab === 'topics') {
      onBreadcrumbChange(['Kho học liệu', 'Chủ đề']);
    } else {
      onBreadcrumbChange(null);
    }
  }, [activeTab]);

  useEffect(() => {
    refreshProblemTestCounts(false).catch(() => {});
  }, []);

  const topicMap = useMemo(() => {
    const m = new Map<string, string>();
    topics.forEach((t) => m.set(t.id, t.name));
    return m;
  }, [topics]);

  const duplicateCodes = useMemo(() => getDuplicateProblemCodeSet(problems), [problems]);

  const enrichedProblems = useMemo(() => {
    return problems.map((p) => {
      const testCount = getEffectiveTestCount(p, problemTestCounts);
      const assignedClasses = getProblemAssignedClasses(p, topics, classes);
      const topicName = p.topicId ? topicMap.get(p.topicId) || 'Chưa rõ chủ đề' : 'Chưa gắn chủ đề';
      return {
        problem: p,
        testCount,
        assignedClasses,
        topicName,
      };
    });
  }, [problems, problemTestCounts, topics, classes, topicMap]);

  const missingTestCount = useMemo(
    () => enrichedProblems.filter((x) => x.testCount === 0).length,
    [enrichedProblems]
  );

  const unassignedCount = useMemo(
    () => enrichedProblems.filter((x) => x.assignedClasses.length === 0).length,
    [enrichedProblems]
  );

  const filteredProblems = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return enrichedProblems.filter(({ problem, testCount, assignedClasses, topicName }) => {
      if (chipFilter === 'missing_tests' && testCount > 0) return false;
      if (chipFilter === 'unassigned' && assignedClasses.length > 0) return false;
      if (selectedTopicId === '__NONE__' && problem.topicId) return false;
      if (selectedTopicId !== 'ALL' && selectedTopicId !== '__NONE__' && problem.topicId !== selectedTopicId) {
        return false;
      }
      if (q) {
        const matchCode = (problem.code || '').toLowerCase().includes(q);
        const matchTitle = (problem.title || '').toLowerCase().includes(q);
        const matchTopic = topicName.toLowerCase().includes(q);
        if (!matchCode && !matchTitle && !matchTopic) return false;
      }
      return true;
    });
  }, [enrichedProblems, chipFilter, selectedTopicId, searchTerm]);

  return (
    <div
      className="banner-editorial-page w-full text-[#18181B] animate-in fade-in duration-150 space-y-6"
      style={{ fontFamily: "'Be Vietnam Pro', sans-serif" }}
    >
      {/* Header */}
      <div className="flex flex-wrap justify-between items-end gap-4">
        <div>
          <h1 className="text-[32px] font-bold tracking-tight text-[#18181B] leading-tight">
            Kho học liệu
          </h1>
          <p className="text-[14.5px] text-[#52525B] mt-1.5 max-w-[640px]">
            {activeTab === 'sets'
              ? 'Quản lý Bộ đề thi: tạo một lần, giao cho nhiều lớp hoặc chia sẻ qua mã.'
              : 'Tạo đề bài, nạp bộ test chuẩn Themis và phân nhóm theo Chủ đề hoặc Bộ đề.'}
          </p>
        </div>

        {activeTab !== 'sets' && (
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setIsBatchImportOpen(true)}
              className="px-4 py-2.5 rounded-[8px] border-[1.5px] border-[#18181B] bg-[#FFFFFF] hover:bg-[#F4F0E8] text-[#18181B] text-[14px] font-semibold transition-colors cursor-pointer"
            >
              Nạp test hàng loạt (.zip)
            </button>
            <button
              type="button"
              onClick={() => onOpenProblemEditor('NEW')}
              className="px-5 py-2.5 rounded-[8px] bg-[#D32F2F] hover:bg-[#B71C1C] text-white text-[14.5px] font-semibold transition-colors cursor-pointer"
            >
              + Thêm bài mới
            </button>
          </div>
        )}
      </div>

      {/* Thanh chuyển 3 tab gạch chân chuẩn GV v2 */}
      <div className="flex flex-wrap items-center gap-x-7 gap-y-1 border-b border-[#D4D4D8]">
        {(
          [
            { id: 'problems', label: `Bài tập (${problems.length})` },
            { id: 'topics', label: `Chủ đề (${topics.length})` },
            { id: 'sets', label: `Bộ đề (${examSets.length})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`py-2.5 text-[15px] whitespace-nowrap border-b-2 -mb-[1px] transition-colors cursor-pointer ${
              activeTab === tab.id
                ? 'border-[#D32F2F] text-[#18181B] font-semibold'
                : 'border-transparent text-[#52525B] hover:text-[#18181B] font-medium'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* TAB 1: DANH SÁCH BÀI TẬP */}
      {activeTab === 'problems' && (
        <div>
          {/* Thanh tìm kiếm & chip lọc nhanh */}
          <div className="flex flex-wrap items-center gap-3 mb-5">
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Tìm theo mã bài hoặc tên"
              aria-label="Tìm bài"
              className="w-full sm:w-[300px] px-3 py-2.5 rounded-[8px] border border-[#D4D4D8] bg-[#FFFFFF] text-[14.5px] text-[#18181B] placeholder-[#71717A] focus:outline-none focus:border-[#18181B]"
            />

            <select
              value={selectedTopicId}
              onChange={(e) => setSelectedTopicId(e.target.value)}
              aria-label="Chủ đề"
              className="px-3 py-2.5 rounded-[8px] border border-[#D4D4D8] bg-[#FFFFFF] text-[14.5px] text-[#18181B] focus:outline-none focus:border-[#18181B] max-w-[260px]"
            >
              <option value="ALL">Mọi chủ đề</option>
              {topics.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
              <option value="__NONE__">Chưa gắn chủ đề</option>
            </select>

            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: 'all', label: 'Tất cả' },
                  { id: 'missing_tests', label: `Thiếu test (${missingTestCount})` },
                  { id: 'unassigned', label: `Chưa giao lớp (${unassignedCount})` },
                ] as const
              ).map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setChipFilter(chip.id)}
                  className={`px-3.5 py-[7px] rounded-[6px] text-[14px] border transition-colors cursor-pointer ${
                    chipFilter === chip.id
                      ? 'banner-pill-active bg-[#18181B] text-[#FFFFFF] border-[#18181B] font-medium'
                      : 'bg-[#FFFFFF] text-[#18181B] border-[#D4D4D8] hover:border-[#18181B]'
                  }`}
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>

          {/* Bảng danh sách bài tập phẳng dưới đường kẻ đen 2px */}
          <div className="overflow-x-auto">
            <div className="min-w-[820px]">
              <div className="border-t-2 border-[#18181B] py-2.5 grid grid-cols-[120px_minmax(170px,1.2fr)_100px_135px_130px_minmax(140px,1fr)_70px] gap-4 items-center text-[13px] text-[#52525B]">
                <span>Mã bài</span>
                <span>Chủ đề</span>
                <span>Độ khó</span>
                <span>Giới hạn</span>
                <span>Bộ test</span>
                <span>Đang giao cho</span>
                <span />
              </div>

              {filteredProblems.length === 0 ? (
                <div className="border-t border-b border-[#D4D4D8] py-10 text-center text-[14px] text-[#52525B]">
                  {problems.length === 0
                    ? 'Kho bài chưa có bài tập nào. Bấm "+ Thêm bài mới" ở góc trên phải.'
                    : 'Không tìm thấy bài tập nào khớp bộ lọc hiện tại.'}
                </div>
              ) : (
                <div className="border-b border-[#D4D4D8]">
                  {filteredProblems.map(({ problem, testCount, assignedClasses, topicName }) => {
                    const showSubTitle =
                      problem.title &&
                      problem.title.trim().toUpperCase() !== problem.code.trim().toUpperCase();
                    return (
                      <div
                        key={problem.id}
                        className="fj-row-hover border-t border-[#D4D4D8] py-3.5 grid grid-cols-[120px_minmax(170px,1.2fr)_100px_135px_130px_minmax(140px,1fr)_70px] gap-4 items-center"
                      >
                        <div className="min-w-0">
                          <div
                            className="font-mono font-bold text-[14.5px] text-[#18181B] truncate"
                            title={
                              duplicateCodes.has((problem.code || '').trim().toUpperCase())
                                ? `${problem.code} (${topicName})`
                                : problem.code
                            }
                          >
                            {problem.code}
                            {duplicateCodes.has((problem.code || '').trim().toUpperCase()) && (
                              <span className="font-sans font-normal text-[11.5px] text-[#52525B] ml-1">
                                ({topicName})
                              </span>
                            )}
                          </div>
                          {showSubTitle && (
                            <div className="text-[12px] text-[#52525B] truncate" title={problem.title}>
                              {problem.title}
                            </div>
                          )}
                        </div>

                        <div className="text-[14px] text-[#18181B] truncate" title={topicName}>
                          {topicName}
                        </div>

                        <div className="text-[13.5px] text-[#3F3F46]">
                          {problem.difficulty || 'Trung bình'}
                        </div>

                        <div className="text-[13px] text-[#52525B] whitespace-nowrap font-mono tabular-nums">
                          {problem.timeLimit || 1}s · {problem.memoryLimit || 1024}MB
                        </div>

                        <div className="whitespace-nowrap text-[13.5px]">
                          {testCount > 0 ? (
                            <span className="font-mono font-semibold text-[#1B8A4B]">{testCount} test</span>
                          ) : (
                            <span className="font-semibold text-[#B35F00]">Chưa có test</span>
                          )}
                        </div>

                        <div
                          className={`text-[13.5px] truncate ${
                            assignedClasses.length > 0 ? 'text-[#18181B]' : 'text-[#52525B]'
                          }`}
                          title={assignedClasses.map((c) => c.className).join(', ')}
                        >
                          {assignedClasses.length > 0
                            ? assignedClasses.map((c) => c.className).join(', ')
                            : 'Chưa giao lớp'}
                        </div>

                        <div className="text-right">
                          <button
                            type="button"
                            onClick={() => onOpenProblemEditor(problem.id)}
                            className="text-[13.5px] font-semibold text-[#D32F2F] hover:text-[#B71C1C] hover:underline whitespace-nowrap cursor-pointer"
                          >
                            Sửa →
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="pt-3 text-[13px] text-[#52525B]">
                Hiển thị <b className="font-mono text-[#18181B]">{filteredProblems.length}</b> /{' '}
                <span className="font-mono">{problems.length}</span> bài tập
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: CHỦ ĐỀ */}
      {activeTab === 'topics' && (
        <div>
          <TopicManager />
        </div>
      )}

      {/* TAB 3: BỘ ĐỀ */}
      {activeTab === 'sets' && (
        <TeacherExamSetManager
          onOpenProblemEditor={onOpenProblemEditor}
          onBreadcrumbChange={(parts) => onBreadcrumbChange?.(parts)}
        />
      )}

      {isBatchImportOpen && (
        <BatchZipImportModal
          initialTopicId={
            selectedTopicId !== 'ALL' && selectedTopicId !== '__NONE__'
              ? selectedTopicId
              : undefined
          }
          onClose={() => setIsBatchImportOpen(false)}
        />
      )}
    </div>
  );
};
