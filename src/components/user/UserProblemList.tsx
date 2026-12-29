import React, { useState, useMemo } from 'react';
import { useJudge } from '../../context/JudgeContext';
import { useUnifiedFeatures } from '../../context/UnifiedFeatureContext';
import type { Problem } from '../../types/judge';
import {
  formatProblemDisplayCode,
  getDuplicateProblemCodeSet,
  isProblemInClass,
  isResourceOwnedByTeacher,
  isSubmissionForProblem,
} from '../../types/judge';
import { storageService } from '../../services/storageService';
import { ClassLeaderboard } from '../common/ClassLeaderboard';

interface UserProblemListProps {
  onSelectProblem: (problem: Problem) => void;
  onBackToClasses?: () => void;
}

export const UserProblemList: React.FC<UserProblemListProps> = ({
  onSelectProblem,
  onBackToClasses,
}) => {
  const {
    classes,
    topics,
    problems,
    getProblemStatus,
    submissions,
    isAdminAuthenticated,
    currentStudent,
    activeClassId,
    activeClass,
  } = useJudge();
  const { classAcademicProfiles } = useUnifiedFeatures();

  // Chủ đề đang chọn bên cột trái (null = Tổng quan lớp gồm Chủ đề + Bảng xếp hạng)
  const [activeTopicId, setActiveTopicIdState] = useState<string | null>(() => {
    return storageService.getActiveTopicId();
  });

  const setActiveTopicId = (id: string | null) => {
    setActiveTopicIdState(id);
    storageService.setActiveTopicId(id);
  };

  // Bộ lọc nhanh trong cột phải
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedDifficulty, setSelectedDifficulty] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'SOLVED' | 'UNSOLVED'>('ALL');

  const currentStudentCustomName = useMemo(() => {
    if (!currentStudent) return null;
    return (
      storageService
        .getStudentCustomName(currentStudent.id, currentStudent.email)
        ?.trim()
        .toLowerCase() || null
    );
  }, [currentStudent]);

  const getProblemScore = (problemId: string) => {
    const prob = problems.find((p) => p.id === problemId);
    let subs = submissions.filter((s) => isSubmissionForProblem(s, problemId, prob?.code));
    if (!isAdminAuthenticated && currentStudent) {
      const sId = (currentStudent.id || '').trim().toLowerCase();
      const sUser = (currentStudent.username || '').trim().toLowerCase();
      const sEmail = (currentStudent.email || '').trim().toLowerCase();
      const sName = (currentStudent.fullName || '').trim().toLowerCase();
      const customName = currentStudentCustomName;

      subs = subs.filter((s) => {
        const subUser = (s.userId || '').trim().toLowerCase();
        const subName = (s.userName || '').trim().toLowerCase();
        return (
          Boolean(sId && subUser && subUser === sId) ||
          Boolean(sUser && subUser && subUser === sUser) ||
          Boolean(sEmail && subUser && subUser === sEmail) ||
          Boolean(sName && subName && subName === sName) ||
          Boolean(customName && subName && subName === customName)
        );
      });
    }
    if (subs.length === 0) return null;
    return Math.max(...subs.map((s) => s.totalPointsEarned));
  };

  const duplicateCodes = useMemo(() => getDuplicateProblemCodeSet(problems), [problems]);

  const classScopedProblems = useMemo(() => {
    return activeClassId
      ? problems.filter((p) => isProblemInClass(p, activeClassId, topics, classes))
      : problems;
  }, [activeClassId, problems, topics, classes]);

  const visibleTopics = useMemo(() => {
    return activeClassId
      ? topics
        .filter((t) => {
          const assignedIds =
            t.classIds && t.classIds.length > 0
              ? t.classIds
              : t.classId
                ? [t.classId]
                : ['ALL'];

          if (assignedIds.includes(activeClassId)) return true;
          if (assignedIds.includes('ALL')) {
            if (activeClass?.teacherId && !isResourceOwnedByTeacher(t.teacherId, activeClass.teacherId)) {
              return false;
            }
            const hasClassProblems = classScopedProblems.some((p) => p.topicId === t.id);
            const totalInTopic = problems.filter((p) => p.topicId === t.id).length;
            return hasClassProblems || totalInTopic === 0;
          }
          return false;
        })
        .sort((a, b) => (a.order || 0) - (b.order || 0))
      : [...topics].sort((a, b) => (a.order || 0) - (b.order || 0));
  }, [activeClassId, topics, activeClass, classScopedProblems, problems]);

  const unassignedProblems = useMemo(() => {
    return classScopedProblems.filter((p) => {
      if (!p.topicId || p.topicId === 'NONE' || p.topicId === '') return true;
      return !topics.some((t) => t.id === p.topicId);
    });
  }, [classScopedProblems, topics]);

  const effectiveTopicId = useMemo(() => {
    if (activeTopicId === 'UNASSIGNED') {
      return unassignedProblems.length > 0 ? 'UNASSIGNED' : null;
    }
    if (activeTopicId && visibleTopics.some((t) => t.id === activeTopicId)) {
      return activeTopicId;
    }
    return null;
  }, [activeTopicId, visibleTopics, unassignedProblems.length]);

  const currentTopic =
    effectiveTopicId && effectiveTopicId !== 'UNASSIGNED'
      ? visibleTopics.find((t) => t.id === effectiveTopicId) || null
      : null;

  const topicProblems = useMemo(() => {
    if (effectiveTopicId === 'UNASSIGNED') return unassignedProblems;
    if (effectiveTopicId) return classScopedProblems.filter((p) => p.topicId === effectiveTopicId);
    return classScopedProblems;
  }, [effectiveTopicId, unassignedProblems, classScopedProblems]);

  const difficultyOptions = useMemo(() => {
    const set = new Set<string>();
    classScopedProblems.forEach((p) => {
      if (p.difficulty) set.add(p.difficulty);
    });
    return Array.from(set);
  }, [classScopedProblems]);

  const filteredProblems = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return topicProblems.filter((prob) => {
      if (q) {
        const match =
          (prob.title || '').toLowerCase().includes(q) ||
          (prob.code || '').toLowerCase().includes(q);
        if (!match) return false;
      }
      if (selectedDifficulty !== 'ALL' && prob.difficulty !== selectedDifficulty) return false;
      const st = getProblemStatus(prob.id);
      if (statusFilter === 'SOLVED' && st !== 'SOLVED') return false;
      if (statusFilter === 'UNSOLVED' && st === 'SOLVED') return false;
      return true;
    });
  }, [topicProblems, searchTerm, selectedDifficulty, statusFilter, getProblemStatus]);

  const totalClassProblems = classScopedProblems.length;
  const solvedClassProblems = useMemo(
    () => classScopedProblems.filter((p) => getProblemStatus(p.id) === 'SOLVED').length,
    [classScopedProblems, getProblemStatus]
  );
  const classPercent =
    totalClassProblems > 0 ? Math.round((solvedClassProblems / totalClassProblems) * 100) : 0;

  const isUnassignedSelected = effectiveTopicId === 'UNASSIGNED';

  const tutorProfile = useMemo(() => {
    const cid = activeClass?.id || activeClassId || '';
    return cid ? classAcademicProfiles[cid] || null : null;
  }, [activeClass?.id, activeClassId, classAcademicProfiles]);

  // ==========================================
  // VIEW 1: DANH SÁCH BÀI TRONG 1 CHỦ ĐỀ (PALETTE A)
  // ==========================================
  if (currentTopic || isUnassignedSelected) {
    const topicTitle = currentTopic ? currentTopic.name : 'Bài tập bổ sung';
    const topicDesc = currentTopic
      ? currentTopic.description || 'Chưa có mô tả cho chủ đề này.'
      : 'Các bài tập được giao trực tiếp cho lớp.';
    const totalInTopic = topicProblems.length;
    const solvedInTopic = topicProblems.filter((p) => getProblemStatus(p.id) === 'SOLVED').length;
    const progressPercent = totalInTopic > 0 ? Math.round((solvedInTopic / totalInTopic) * 100) : 0;

    return (
      <main key={`topic-${activeTopicId}`} className="fj-w fj-view-enter" style={{ paddingTop: 32, paddingBottom: 64 }}>
        {/* Breadcrumb */}
        <p className="fj-m" style={{ margin: '0 0 16px' }}>
          {onBackToClasses && (
            <>
              <button
                type="button"
                onClick={onBackToClasses}
                className="bg-transparent border-none p-0 cursor-pointer text-inherit hover:text-[#D32F2F] underline underline-offset-[3px]"
              >
                Lớp học của tôi
              </button>{' '}
              /{' '}
            </>
          )}
          <button
            type="button"
            onClick={() => {
              setActiveTopicId(null);
              setSearchTerm('');
              setSelectedDifficulty('ALL');
              setStatusFilter('ALL');
            }}
            className="bg-transparent border-none p-0 cursor-pointer text-inherit hover:text-[#D32F2F] underline underline-offset-[3px]"
          >
            Lớp {activeClass?.className || 'CPP04'}
          </button>{' '}
          / <span className="text-[#18181B] font-medium">{topicTitle}</span>
        </p>

        {/* Header Chủ Đề & Tiến độ */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-end',
            gap: 32,
            marginBottom: 28,
            flexWrap: 'wrap',
          }}
        >
          <div>
            <h1 style={{ fontSize: 36, margin: 0 }}>{topicTitle}</h1>
            <p className="fj-m" style={{ margin: '8px 0 0' }}>
              {topicDesc}
            </p>
          </div>
          <div style={{ width: 260 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
              <span className="fj-num">
                Đã giải {solvedInTopic}/{totalInTopic} bài
              </span>
              <b className="fj-mono fj-num">{progressPercent}%</b>
            </div>
            <div className="fj-bar">
              <i
                style={{
                  width: `${progressPercent}%`,
                  background: progressPercent === 100 && totalInTopic > 0 ? '#1B8A4B' : '#D32F2F',
                }}
              />
            </div>
          </div>
        </div>

        {/* Thanh tìm kiếm & bộ lọc */}
        <div style={{ display: 'flex', gap: 12, marginBottom: 28, flexWrap: 'wrap' }}>
          <input
            className="fj-f"
            style={{ flex: 1, minWidth: 200 }}
            placeholder="Tìm bài theo tên hoặc mã bài"
            aria-label="Tìm bài tập"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
          <select
            className="fj-f"
            aria-label="Độ khó"
            value={selectedDifficulty}
            onChange={(e) => setSelectedDifficulty(e.target.value)}
          >
            <option value="ALL">Tất cả độ khó</option>
            {difficultyOptions.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
          <select
            className="fj-f"
            aria-label="Trạng thái"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'SOLVED' | 'UNSOLVED')}
          >
            <option value="ALL">Tất cả trạng thái</option>
            <option value="SOLVED">Đã làm</option>
            <option value="UNSOLVED">Chưa làm</option>
          </select>
        </div>

        {/* Bảng bài tập phẳng (đường kẻ đen 2px + đường mảnh 1px) */}
        <div className="overflow-x-auto">
          <div className="min-w-[680px]">
            <div
              className="fj-g fj-m"
              style={{ borderTop: '2px solid #18181B', padding: '10px 0', fontSize: 13 }}
            >
              <span>#</span>
              <span>Tên bài</span>
              <span>Độ khó</span>
              <span>Giới hạn</span>
              <span>Điểm</span>
              <span>Trạng thái</span>
              <span />
            </div>

            {filteredProblems.length === 0 ? (
              <div className="fj-r fj-m" style={{ textAlign: 'center', padding: '36px 0', fontSize: 14 }}>
                Không tìm thấy bài tập nào phù hợp với bộ lọc tìm kiếm.
              </div>
            ) : (
              filteredProblems.map((prob, index) => {
                const status = getProblemStatus(prob.id);
                const userScore = getProblemScore(prob.id);
                const diffColor =
                  prob.difficulty === 'Khó'
                    ? '#D32F2F'
                    : prob.difficulty === 'Trung bình'
                      ? '#B35F00'
                      : '#1B8A4B';
                const showSubtitle =
                  prob.title &&
                  prob.title.trim().toUpperCase() !== prob.code.trim().toUpperCase();

                return (
                  <div
                    className="fj-r fj-g fj-row-hover cursor-pointer"
                    key={prob.id}
                    onClick={() => onSelectProblem(prob)}
                  >
                    <span className="fj-mono fj-m">{index + 1}</span>
                    <div className="min-w-0">
                      <b className="fj-mono block truncate" title={prob.title}>
                        {formatProblemDisplayCode(prob, topics, { duplicateCodes }) || prob.title}
                      </b>
                      {showSubtitle && (
                        <span className="text-[12.5px] fj-m block truncate">{prob.title}</span>
                      )}
                    </div>
                    <span style={{ color: diffColor, fontWeight: 500 }}>
                      {prob.difficulty || 'Trung bình'}
                    </span>
                    <span className="fj-m fj-num">
                      {prob.timeLimit}s · {prob.memoryLimit} MB
                    </span>
                    <span className="fj-mono fj-num">
                      {userScore !== null ? `${userScore}/${prob.totalPoints}` : `–/${prob.totalPoints}`}
                    </span>
                    {status === 'SOLVED' ? (
                      <b style={{ color: '#1B8A4B' }}>Hoàn thành</b>
                    ) : status === 'PARTIAL' ? (
                      <b style={{ color: '#B35F00' }}>Đang làm ({userScore}đ)</b>
                    ) : (
                      <span className="fj-m">Chưa làm</span>
                    )}
                    <span style={{ color: '#D32F2F', fontWeight: 600, textAlign: 'right' }}>
                      Làm bài →
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </main>
    );
  }

  // ==========================================
  // VIEW 2: TRANG TỔNG QUAN LỚP HỌC (PALETTE A)
  // ==========================================
  const createdDateStr = activeClass?.createdAt
    ? new Date(activeClass.createdAt).toLocaleDateString('vi-VN')
    : '26/10/2026';
  const studentName = currentStudent?.fullName || 'Học sinh';
  const tutorMetaParts = [
    `Lớp ${activeClass?.className || 'CPP04'}`,
    tutorProfile?.formatLabel || null,
    tutorProfile?.scheduleLabel || null,
  ].filter(Boolean);
  const hasTutorMeta = Boolean(tutorProfile?.formatLabel || tutorProfile?.scheduleLabel);

  return (
    <main key="class-overview" className="fj-w fj-view-enter" style={{ paddingTop: 44, paddingBottom: 64 }}>
      {/* Hero Section */}
      <section
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 40,
          paddingBottom: 34,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ maxWidth: 560 }}>
          <p className="fj-m" style={{ margin: '0 0 8px' }}>
            {hasTutorMeta
              ? tutorMetaParts.join(' · ')
              : `Lớp ${activeClass?.className || 'CPP04'} · tạo ngày ${createdDateStr}`}
          </p>
          <h1 style={{ fontSize: 44, lineHeight: 1.15, margin: 0 }}>
            Xin chào, {studentName}
          </h1>
          <p className="fj-m fj-num" style={{ fontSize: 17, margin: '16px 0 28px', lineHeight: 1.55 }}>
            Bạn đã giải xong {solvedClassProblems} trên {totalClassProblems} bài của lớp ({classPercent}%). Chọn một chủ đề bên dưới để làm tiếp.
          </p>
          <button
            type="button"
            className="fj-btn focus-visible:outline-2 focus-visible:outline-offset-2 active:translate-y-px"
            onClick={() => {
              if (visibleTopics.length > 0) {
                setActiveTopicId(visibleTopics[0].id);
              } else if (unassignedProblems.length > 0) {
                setActiveTopicId('UNASSIGNED');
              }
            }}
          >
            Vào làm bài
          </button>
        </div>

        {/* Minh họa giấy viết code, dấu tích đỏ và bút chì (Palette A) */}
        <svg
          viewBox="0 0 360 240"
          width="340"
          height="227"
          role="img"
          aria-label="Tờ giấy ghi mã nguồn, dấu tích và cây bút chì"
          className="hidden md:block shrink-0"
        >
          <g transform="rotate(-3 175 119)">
            <rect
              x="70"
              y="24"
              width="210"
              height="190"
              rx="6"
              fill="#FFFFFF"
              stroke="#18181B"
              strokeWidth="2.5"
            />
            <path
              d="M94 62h60M110 86h90M110 110h50M94 134h70M110 158h100"
              stroke="#18181B"
              strokeWidth="2.5"
              strokeLinecap="round"
              fill="none"
            />
          </g>
          <path
            d="M232 150l20 22 44-54"
            stroke="#D32F2F"
            strokeWidth="9"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <g transform="rotate(35 300 190)">
            <rect
              x="262"
              y="184"
              width="100"
              height="14"
              fill="#E07B00"
              stroke="#18181B"
              strokeWidth="2.5"
            />
            <path
              d="M262 184l-18 7 18 7z"
              fill="#FFFFFF"
              stroke="#18181B"
              strokeWidth="2.5"
            />
          </g>
        </svg>
      </section>

      {/* 2 Cột: Chủ đề & Bảng xếp hạng dưới đường kẻ đen 2px */}
      <div
        className="grid grid-cols-1 lg:grid-cols-[1fr_380px] gap-12 lg:gap-14"
        style={{ borderTop: '2px solid #18181B', paddingTop: 28 }}
      >
        {/* Cột Trái: Danh sách chủ đề */}
        <section>
          <h2 style={{ fontSize: 22, margin: 0 }}>Chủ đề</h2>
          <p className="fj-m fj-num" style={{ margin: '4px 0 16px' }}>
            {visibleTopics.length + (unassignedProblems.length > 0 ? 1 : 0)} chủ đề · {totalClassProblems} bài tập
          </p>

          {visibleTopics.length === 0 && unassignedProblems.length === 0 ? (
            <div className="fj-r fj-m" style={{ padding: '16px 0', fontSize: 14 }}>
              Chưa có chủ đề hoặc bài tập nào được giao cho lớp này.
            </div>
          ) : (
            <>
              {visibleTopics.map((topic) => {
                const pInTopic = classScopedProblems.filter((p) => p.topicId === topic.id);
                const sInTopic = pInTopic.filter((p) => getProblemStatus(p.id) === 'SOLVED').length;
                const percent =
                  pInTopic.length > 0 ? Math.round((sInTopic / pInTopic.length) * 100) : 0;

                return (
                  <button
                    key={topic.id}
                    type="button"
                    className="fj-r fj-t w-full bg-transparent border-x-0 border-b-0 text-left"
                    onClick={() => setActiveTopicId(topic.id)}
                  >
                    <div className="min-w-0">
                      <b className="block truncate">{topic.name}</b>
                      <div className="fj-m fj-num">
                        {sInTopic}/{pInTopic.length} bài
                      </div>
                    </div>
                    <div className="fj-bar">
                      <i
                        style={{
                          width: `${percent}%`,
                          background: percent === 100 && pInTopic.length > 0 ? '#1B8A4B' : '#D32F2F',
                        }}
                      />
                    </div>
                    <b className="fj-mono fj-num" style={{ textAlign: 'right' }}>
                      {percent}%
                    </b>
                  </button>
                );
              })}

              {unassignedProblems.length > 0 && (() => {
                const sUnassigned = unassignedProblems.filter(
                  (p) => getProblemStatus(p.id) === 'SOLVED'
                ).length;
                const pctUnassigned = Math.round((sUnassigned / unassignedProblems.length) * 100);
                return (
                  <button
                    type="button"
                    className="fj-r fj-t w-full bg-transparent border-x-0 border-b-0 text-left"
                    onClick={() => setActiveTopicId('UNASSIGNED')}
                  >
                    <div className="min-w-0">
                      <b className="block truncate">Bài tập bổ sung</b>
                      <div className="fj-m fj-num">
                        {sUnassigned}/{unassignedProblems.length} bài
                      </div>
                    </div>
                    <div className="fj-bar">
                      <i
                        style={{
                          width: `${pctUnassigned}%`,
                          background: pctUnassigned === 100 ? '#1B8A4B' : '#D32F2F',
                        }}
                      />
                    </div>
                    <b className="fj-mono fj-num" style={{ textAlign: 'right' }}>
                      {pctUnassigned}%
                    </b>
                  </button>
                );
              })()}
            </>
          )}
        </section>

        {/* Cột Phải: Bảng xếp hạng phẳng Palette A */}
        <ClassLeaderboard classId={activeClass?.id || activeClassId || ''} variant="editorial" />
      </div>
    </main>
  );
};
