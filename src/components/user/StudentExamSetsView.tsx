import React, { useState, useMemo, useEffect } from 'react';
import { useJudge } from '../../context/JudgeContext';
import { useUnifiedFeatures } from '../../context/UnifiedFeatureContext';
import type { Problem } from '../../types/judge';
import type { ExamPaper, ExamSet } from '../../types/unified';
import { PaymentQrCard, PaymentQrLightbox, buildTransferNote } from '../common/PaymentQrCard';
import { ArrowLeft, Check, Clock, Lock, Plus, QrCode } from 'lucide-react';

interface StudentExamSetsViewProps {
  selectedExamSetId?: string | null;
  onSelectExamSet?: (examSetId: string | null) => void;
  onSelectProblem: (problem: Problem, contextLabel?: string) => void;
  onOpenJoinCodeModal?: () => void;
}

export const StudentExamSetsView: React.FC<StudentExamSetsViewProps> = ({
  selectedExamSetId,
  onSelectExamSet,
  onSelectProblem,
  onOpenJoinCodeModal,
}) => {
  const { studentClasses, problems, submissions, currentStudent, showToast } = useJudge();
  const {
    examSets,
    unlockedExamSetIds,
    pendingExamSetIds,
    paymentConfig,
    demoExamScores,
    studentEnrollment,
    requestExamSetAccess,
    cancelExamSetRequest,
  } = useUnifiedFeatures();

  const [internalSelectedSetId, setInternalSelectedSetId] = useState<string | null>(null);
  const selectedSetId =
    selectedExamSetId !== undefined ? selectedExamSetId : internalSelectedSetId;
  const setSelectedSetId = (id: string | null) => {
    if (onSelectExamSet) {
      onSelectExamSet(id);
    } else {
      setInternalSelectedSetId(id);
    }
  };
  const [selectedPaperId, setSelectedPaperId] = useState<string | null>(null);
  const [paperFilter, setPaperFilter] = useState<'all' | 'doing' | 'todo' | 'done'>('all');
  const [qrPreviewExamSet, setQrPreviewExamSet] = useState<ExamSet | null>(null);

  useEffect(() => {
    setPaperFilter('all');
    setSelectedPaperId((currPaperId) => {
      if (!selectedSetId || !currPaperId) return null;
      const setObj = examSets.find((es) => es.id === selectedSetId);
      if (!setObj) return null;
      return setObj.papers.some((p) => p.id === currPaperId) ? currPaperId : null;
    });
  }, [selectedSetId, examSets]);

  const visibleExamSets = useMemo(() => {
    const enrolledIds = new Set(studentClasses.map((c) => c.id));
    const enrolledNames = new Set(studentClasses.map((c) => c.className.toLowerCase()));

    return examSets
      .map((es) => {
        const matchedClass = studentClasses.find(
          (c) =>
            es.assignedClassIds.includes(c.id) ||
            (es.assignedClassNames || []).some((nm) => nm.toLowerCase() === c.className.toLowerCase())
        );
        const byClass = Boolean(
          matchedClass ||
            es.assignedClassIds.some((cid) => enrolledIds.has(cid)) ||
            (es.assignedClassNames || []).some((nm) => enrolledNames.has(nm.toLowerCase())) ||
            (es.id === 'examset_bo_de_so_1' && (es.assignedClassNames || []).length > 0)
        );
        const byCode = unlockedExamSetIds.includes(es.id);
        if (!byClass && !byCode) return null;

        const sourceLabel = matchedClass
          ? `Từ lớp ${matchedClass.className}`
          : (es.assignedClassNames || []).length > 0 && byClass
          ? `Từ lớp ${es.assignedClassNames![0]}`
          : 'Mở bằng mã bộ đề';

        return { examSet: es, sourceLabel };
      })
      .filter((x): x is { examSet: ExamSet; sourceLabel: string } => x !== null);
  }, [examSets, studentClasses, unlockedExamSetIds]);

  const otherExamSets = useMemo(() => {
    const unlockedIds = new Set(visibleExamSets.map((x) => x.examSet.id));
    return examSets
      .filter((es) => !unlockedIds.has(es.id))
      .map((es) => {
        const isPendingApproval =
          pendingExamSetIds.includes(es.id) ||
          (es.pendingRequests || []).some((r) => Boolean(r.isCurrentLocalStudent));
        const totalProblems = es.papers.reduce((sum, p) => sum + p.problemIds.length, 0);
        const firstTimed = es.papers.find(
          (p) => typeof p.timeLimitMinutes === 'number' && p.timeLimitMinutes > 0
        );
        return {
          examSet: es,
          isPendingApproval,
          totalProblems,
          timeLimitMinutes: firstTimed?.timeLimitMinutes ?? null,
        };
      })
      .sort((a, b) => Number(b.isPendingApproval) - Number(a.isPendingApproval));
  }, [examSets, visibleExamSets, pendingExamSetIds]);

  const pendingOtherCount = useMemo(
    () => otherExamSets.filter((x) => x.isPendingApproval).length,
    [otherExamSets]
  );

  const getCodeScoreInfo = (code: string, paper: ExamPaper) => {
    const cleanCode = code.toUpperCase();
    const realProb = problems.find((p) => p.code.toUpperCase() === cleanCode || p.id === code);
    const fallback = (paper.fallbackProblems || []).find((f) => f.code.toUpperCase() === cleanCode);
    const maxPts = realProb?.totalPoints || fallback?.totalPoints || 10;

    if (realProb) {
      const mySubs = submissions.filter((s) => {
        if (s.problemId !== realProb.id && s.problemCode?.toUpperCase() !== cleanCode) return false;
        if (!currentStudent) return true;
        const sid = currentStudent.id.toLowerCase();
        const suser = currentStudent.username.toLowerCase();
        const sname = currentStudent.fullName.trim().toLowerCase();
        return (
          s.userId?.toLowerCase() === sid ||
          s.userId?.toLowerCase() === suser ||
          s.userName?.trim().toLowerCase() === sname
        );
      });
      if (mySubs.length > 0) {
        const best = Math.max(...mySubs.map((s) => Number(s.totalPointsEarned) || 0));
        const hasAc = mySubs.some((s) => s.overallVerdict === 'AC') || best >= maxPts;
        return {
          code: realProb.code,
          title: realProb.title || realProb.code,
          earned: Math.round(best * 100) / 100,
          max: maxPts,
          status: hasAc ? ('SOLVED' as const) : best > 0 ? ('PARTIAL' as const) : ('UNSOLVED' as const),
          realProblem: realProb,
          fallback,
        };
      }
    }

    const demo = demoExamScores[cleanCode];
    if (demo) {
      return {
        code: realProb?.code || fallback?.code || code,
        title: realProb?.title || fallback?.title || code,
        earned: demo.earned,
        max: demo.max,
        status: demo.status,
        realProblem: realProb || null,
        fallback,
      };
    }

    return {
      code: realProb?.code || fallback?.code || code,
      title: realProb?.title || fallback?.title || code,
      earned: 0,
      max: maxPts,
      status: 'UNSOLVED' as const,
      realProblem: realProb || null,
      fallback,
    };
  };

  const getPaperMetrics = (paper: ExamPaper) => {
    const items = paper.problemIds.map((code) => getCodeScoreInfo(code, paper));
    const maxScore = items.reduce((s, x) => s + x.max, 0);
    const earnedScore = items.reduce((s, x) => s + x.earned, 0);
    const allSolved = items.length > 0 && items.every((x) => x.status === 'SOLVED');
    const anyProgress = items.some((x) => x.status === 'SOLVED' || x.status === 'PARTIAL');
    const state: 'done' | 'doing' | 'todo' = allSolved ? 'done' : anyProgress ? 'doing' : 'todo';
    const pct = maxScore > 0 ? Math.round((earnedScore / maxScore) * 100) : 0;
    return { items, maxScore, earnedScore, state, pct };
  };

  const getSetMetrics = (es: ExamSet) => {
    let totalProblems = 0;
    let donePapers = 0;
    let earnedTotal = 0;
    let maxTotal = 0;
    let firstDoingPaper: ExamPaper | null = null;
    es.papers.forEach((p) => {
      const m = getPaperMetrics(p);
      totalProblems += p.problemIds.length;
      earnedTotal += m.earnedScore;
      maxTotal += m.maxScore;
      if (m.state === 'done') donePapers += 1;
      if (m.state === 'doing' && !firstDoingPaper) firstDoingPaper = p;
    });
    const pct = es.papers.length > 0 ? Math.round((donePapers / es.papers.length) * 100) : 0;
    return { totalProblems, donePapers, earnedTotal, maxTotal, pct, firstDoingPaper };
  };

  const handleOpenProblemFromPaper = (es: ExamSet, paper: ExamPaper, code: string) => {
    const info = getCodeScoreInfo(code, paper);
    if (info.realProblem) {
      onSelectProblem(info.realProblem, `${es.name} / ${paper.name}`);
      return;
    }
    const fp = info.fallback;
    const tempProblem: Problem = {
      id: fp?.id || `demo_${code}`,
      code: info.code,
      title: info.title,
      topicId: 'NONE',
      difficulty: fp?.difficulty || 'Trung bình',
      timeLimit: fp?.timeLimit || 1,
      memoryLimit: fp?.memoryLimit || 1024,
      totalPoints: fp?.totalPoints || 10,
      description:
        fp?.description ||
        `Đề bài **${info.code} — ${info.title}** thuộc **${paper.name}** (${es.name}).`,
      inputFormat: 'Đọc dữ liệu từ stdin hoặc file `.INP`.',
      outputFormat: 'In kết quả ra stdout hoặc file `.OUT`.',
      constraints: 'Giới hạn thời gian 1.0 giây, bộ nhớ 1024 MB.',
      samples: [{ id: 's1', input: '5\n1 2 3 4 5', output: '15' }],
      testCases: [],
      videoConfig: { enabled: false, type: 'youtube', url: '', unlockRule: 'always' },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    onSelectProblem(tempProblem, `${es.name} / ${paper.name}`);
  };

  const activeSetEntry = selectedSetId
    ? visibleExamSets.find((x) => x.examSet.id === selectedSetId) || null
    : null;
  const activeLockedEntry =
    selectedSetId && !activeSetEntry
      ? otherExamSets.find((x) => x.examSet.id === selectedSetId) || null
      : null;
  const activePaper =
    activeSetEntry && selectedPaperId
      ? activeSetEntry.examSet.papers.find((p) => p.id === selectedPaperId) || null
      : null;

  // VIEW 1B: TRANG ĐĂNG KÝ BỘ ĐỀ CHƯA THAM GIA (2 cột đồng bộ với Khóa học, không lộ đề bài)
  if (activeLockedEntry) {
    return (
      <StudentExamSetRegistrationGate
        key={`examset-gate-${activeLockedEntry.examSet.id}`}
        examSet={activeLockedEntry.examSet}
        isPendingApproval={activeLockedEntry.isPendingApproval}
        totalProblems={activeLockedEntry.totalProblems}
        timeLimitMinutes={activeLockedEntry.timeLimitMinutes}
        currentStudentName={currentStudent?.fullName || ''}
        defaultParentZalo={studentEnrollment.parentZalo || ''}
        paymentConfig={paymentConfig}
        onBack={() => setSelectedSetId(null)}
        onSubmitRequest={(payload) => {
          const res = requestExamSetAccess(activeLockedEntry.examSet.id, payload);
          if (!res.success) {
            showToast('Chưa thể gửi yêu cầu', res.message, 'warning');
            return;
          }
          showToast(
            activeLockedEntry.examSet.requirePayment
              ? 'Đã gửi xác nhận chuyển khoản'
              : 'Đã gửi yêu cầu tham gia bộ đề',
            res.message,
            'success'
          );
        }}
        onCancelRequest={() => {
          cancelExamSetRequest(activeLockedEntry.examSet.id);
          showToast(
            'Đã hủy yêu cầu chờ duyệt',
            'Em có thể chỉnh sửa lại thông tin và gửi duyệt lại.',
            'info'
          );
        }}
      />
    );
  }

  // VIEW 3: CHI TIẾT 1 ĐỀ
  if (activeSetEntry && activePaper) {
    const { examSet } = activeSetEntry;
    const metrics = getPaperMetrics(activePaper);

    return (
      <main key={`paper-${activePaper.id}`} className="fj-w fj-view-enter" style={{ paddingTop: 32, paddingBottom: 64 }}>
        <div className="mb-6 flex flex-wrap justify-between items-end gap-4">
          <div>
            <div className="text-[13px] text-[#52525B] mb-1.5">
              <button
                type="button"
                onClick={() => {
                  setSelectedSetId(null);
                  setSelectedPaperId(null);
                }}
                className="hover:text-[#D32F2F] underline underline-offset-[3px] bg-transparent border-none cursor-pointer p-0 text-inherit"
              >
                Luyện đề
              </button>{' '}
              /{' '}
              <button
                type="button"
                onClick={() => setSelectedPaperId(null)}
                className="hover:text-[#D32F2F] underline underline-offset-[3px] bg-transparent border-none cursor-pointer p-0 text-inherit"
              >
                {examSet.name}
              </button>{' '}
              / <span className="text-[#18181B] font-medium">{activePaper.name}</span>
            </div>
            <h1 style={{ fontSize: 34, lineHeight: 1.2, margin: 0 }}>{activePaper.name}</h1>
          </div>

          <div className="text-right">
            <b className="fj-mono fj-num text-[28px] leading-none text-[#18181B]">
              {metrics.earnedScore}/{metrics.maxScore}
            </b>
            <div className="text-[12.5px] text-[#52525B] mt-1">điểm đạt được</div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <div className="min-w-[560px]">
            <div
              className="grid grid-cols-[70px_1fr_95px_130px_110px] gap-4 py-2.5 text-[13px] text-[#52525B]"
              style={{ borderTop: '2px solid #18181B' }}
            >
              <span>Bài</span>
              <span>Mã &amp; Tên bài</span>
              <span>Điểm</span>
              <span>Trạng thái</span>
              <span />
            </div>

            <div className="border-b border-[#D4D4D8]">
              {metrics.items.map((item, idx) => (
                <div
                  key={`${item.code}-${idx}`}
                  onClick={() => handleOpenProblemFromPaper(examSet, activePaper, item.code)}
                  className="fj-r fj-row-hover grid grid-cols-[70px_1fr_95px_130px_110px] gap-4 items-center cursor-pointer"
                >
                  <span className="fj-m text-[13.5px]">Bài {idx + 1}</span>
                  <div>
                    <b className="fj-mono text-[14.5px]">{item.code}</b>
                    {item.title && item.title.toUpperCase() !== item.code.toUpperCase() && (
                      <span className="text-[13px] text-[#52525B] ml-2">· {item.title}</span>
                    )}
                  </div>
                  <span className="fj-mono fj-num text-[14px]">
                    {item.status === 'UNSOLVED' ? `0/${item.max}` : `${item.earned}/${item.max}`}
                  </span>
                  <div>
                    {item.status === 'SOLVED' ? (
                      <span className="fj-pill fj-pill-green">Hoàn thành</span>
                    ) : item.status === 'PARTIAL' ? (
                      <span className="fj-pill fj-pill-amber">Một phần</span>
                    ) : (
                      <span className="fj-pill fj-pill-neutral">Chưa làm</span>
                    )}
                  </div>
                  <span className="text-right font-semibold text-[13.5px] text-[#D32F2F]">
                    {item.status === 'SOLVED' ? 'Làm lại →' : 'Làm bài →'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </main>
    );
  }

  // VIEW 2: CÁC ĐỀ TRONG 1 BỘ ĐỀ
  if (activeSetEntry) {
    const { examSet, sourceLabel } = activeSetEntry;
    const setStats = getSetMetrics(examSet);
    const papersWithState = examSet.papers.map((paper) => ({
      paper,
      metrics: getPaperMetrics(paper),
    }));

    const counts = {
      all: papersWithState.length,
      doing: papersWithState.filter((x) => x.metrics.state === 'doing').length,
      todo: papersWithState.filter((x) => x.metrics.state === 'todo').length,
      done: papersWithState.filter((x) => x.metrics.state === 'done').length,
    };

    const filteredPapers = papersWithState.filter((x) =>
      paperFilter === 'all' ? true : x.metrics.state === paperFilter
    );

    return (
      <main key={`set-${examSet.id}`} className="fj-w fj-view-enter" style={{ paddingTop: 32, paddingBottom: 64 }}>
        <div className="mb-6 flex flex-wrap justify-between items-end gap-4">
          <div>
            <button
              type="button"
              onClick={() => {
                setSelectedSetId(null);
                setPaperFilter('all');
              }}
              className="text-[13px] text-[#52525B] hover:text-[#D32F2F] underline underline-offset-[3px] bg-transparent border-none cursor-pointer p-0 mb-1.5"
            >
              ← Tất cả bộ đề
            </button>
            <h1 style={{ fontSize: 34, lineHeight: 1.2, margin: 0 }}>{examSet.name}</h1>
            <p className="fj-m text-[14px] mt-1.5 mb-0">
              {sourceLabel} · {examSet.papers.length} đề · {setStats.totalProblems} bài
            </p>
          </div>

          <div className="flex gap-8">
            <div className="text-right">
              <b className="fj-mono fj-num text-[26px] leading-none block">
                {setStats.donePapers}/{examSet.papers.length}
              </b>
              <span className="text-[12.5px] text-[#52525B] mt-1 block">đề xong</span>
            </div>
            <div className="text-right pl-8 border-l border-[#D4D4D8]">
              <b className="fj-mono fj-num text-[26px] leading-none block text-[#1B8A4B]">
                {setStats.earnedTotal}/{setStats.maxTotal}
              </b>
              <span className="text-[12.5px] text-[#52525B] mt-1 block">tổng điểm</span>
            </div>
          </div>
        </div>

        <div style={{ borderTop: '2px solid #18181B', paddingTop: 12 }}>
          <div className="flex flex-wrap items-center gap-6 border-b border-[#D4D4D8] mb-1">
            {[
              { key: 'all' as const, label: `Tất cả (${counts.all})` },
              { key: 'doing' as const, label: `Đang làm (${counts.doing})` },
              { key: 'todo' as const, label: `Chưa làm (${counts.todo})` },
              { key: 'done' as const, label: `Đã xong (${counts.done})` },
            ].map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setPaperFilter(t.key)}
                className={`py-2.5 text-[14.5px] border-x-0 border-t-0 border-b-2 -mb-[1px] bg-transparent cursor-pointer transition-colors ${
                  paperFilter === t.key
                    ? 'border-[#D32F2F] text-[#18181B] font-semibold'
                    : 'border-transparent text-[#52525B] hover:text-[#18181B] font-medium'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="border-b border-[#D4D4D8]">
            {filteredPapers.map(({ paper, metrics }) => {
              const barColor =
                metrics.state === 'done'
                  ? '#1B8A4B'
                  : metrics.state === 'doing'
                  ? '#E07B00'
                  : '#D32F2F';
              return (
                <div
                  key={paper.id}
                  onClick={() => setSelectedPaperId(paper.id)}
                  className="fj-r fj-row-hover grid grid-cols-1 sm:grid-cols-[130px_1fr_160px_90px_125px] gap-3 items-center cursor-pointer"
                >
                  <b className="text-[15px]">{paper.name}</b>
                  <span className="fj-m text-[13.5px]">
                    {paper.problemIds.length} bài · tối đa {metrics.maxScore} điểm
                  </span>
                  <div className="fj-bar">
                    <i style={{ width: `${metrics.pct}%`, background: barColor }} />
                  </div>
                  <span className="fj-mono fj-num text-[14px]">
                    {metrics.earnedScore}/{metrics.maxScore}
                  </span>
                  <span className="sm:text-right text-[13.5px] font-semibold">
                    {metrics.state === 'doing' ? (
                      <span className="text-[#D32F2F]">Tiếp tục →</span>
                    ) : metrics.state === 'done' ? (
                      <span className="text-[#1B8A4B]">Xem lại</span>
                    ) : (
                      <span className="text-[#18181B]">Bắt đầu →</span>
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </main>
    );
  }

  // VIEW 1: DANH SÁCH BỘ ĐỀ CỦA TÔI
  return (
    <main key="examsets-list" className="fj-w fj-view-enter" style={{ paddingTop: 32, paddingBottom: 64 }}>
      <div className="flex flex-wrap justify-between items-end gap-4 mb-7">
        <div>
          <h1 style={{ fontSize: 36, lineHeight: 1.2, margin: 0 }}>Luyện đề</h1>
          <p className="fj-m text-[14.5px] mt-2 mb-0">
            Mỗi bộ đề gồm nhiều đề thi trọn vẹn. Chọn đề để làm và chấm tự động chuẩn Themis.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onOpenJoinCodeModal?.()}
          className="fj-btn"
          style={{ padding: '10px 18px', fontSize: 14 }}
        >
          <Plus style={{ width: 16, height: 16 }} aria-hidden="true" />
          <span>Nhập mã bộ đề</span>
        </button>
      </div>

      {/* Phần 1: Các bộ đề đang luyện */}
      <div style={{ borderTop: '2px solid #18181B', paddingTop: 20 }}>
        <h2 style={{ fontSize: 20, margin: '0 0 16px' }}>
          Các bộ đề đang luyện ({visibleExamSets.length})
        </h2>

        {visibleExamSets.length === 0 ? (
          <div
            style={{
              padding: '44px 24px',
              textAlign: 'center',
              background: '#FFFFFF',
              border: '1px dashed #D4D4D8',
              borderRadius: 8,
            }}
          >
            <p className="font-bold text-[16px] mb-1.5">Em chưa tham gia bộ đề nào</p>
            <p className="fj-m text-[13.5px] mb-4 max-w-[460px] mx-auto">
              Chọn một bộ đề bên dưới để xem chi tiết &amp; đăng ký, hoặc nhập mã 6 ký tự giáo viên cung cấp.
            </p>
            <button
              type="button"
              onClick={() => onOpenJoinCodeModal?.()}
              className="fj-btn"
              style={{ padding: '9px 18px', fontSize: 14 }}
            >
              <Plus style={{ width: 16, height: 16 }} aria-hidden="true" />
              <span>Nhập mã bộ đề</span>
            </button>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 20 }}>
            {visibleExamSets.map(({ examSet, sourceLabel }) => {
              const st = getSetMetrics(examSet);
              const hasStarted = st.earnedTotal > 0 || st.donePapers > 0;
              const ctaText = st.firstDoingPaper
                ? `Tiếp tục ${(st.firstDoingPaper as ExamPaper).name}`
                : hasStarted
                ? 'Xem các đề'
                : 'Bắt đầu làm';

              return (
                <div
                  key={examSet.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    setSelectedSetId(examSet.id);
                    setSelectedPaperId(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault();
                      setSelectedSetId(examSet.id);
                      setSelectedPaperId(null);
                    }
                  }}
                  className="fj-card-lift"
                  style={{
                    background: '#FFFFFF',
                    border: '1px solid #D4D4D8',
                    borderRadius: 8,
                    padding: 20,
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                  }}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="text-[12.5px] text-[#52525B]">{sourceLabel}</span>
                      <span className="fj-mono text-[12.5px] text-[#52525B]">
                        {examSet.papers.length} đề · {st.totalProblems} bài
                      </span>
                    </div>
                    <h3 className="text-[19px] font-bold text-[#18181B] mt-1 mb-4">{examSet.name}</h3>

                    <div className="flex justify-between text-[12.5px] mb-1.5">
                      <span className="text-[#52525B]">{st.donePapers}/{examSet.papers.length} đề hoàn thành</span>
                      <b className="fj-mono fj-num text-[#18181B]">{st.earnedTotal}/{st.maxTotal} điểm</b>
                    </div>
                    <div className="fj-bar">
                      <i
                        style={{
                          width: `${st.pct}%`,
                          background: st.pct === 100 && examSet.papers.length > 0 ? '#1B8A4B' : '#D32F2F',
                        }}
                      />
                    </div>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      borderTop: '1px solid #E4E4E7',
                      paddingTop: 12,
                      marginTop: 18,
                      fontSize: 13,
                    }}
                  >
                    <span className="fj-m fj-num">{st.pct}% hoàn thành</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedSetId(examSet.id);
                        if (st.firstDoingPaper) {
                          setSelectedPaperId((st.firstDoingPaper as ExamPaper).id);
                        } else {
                          setSelectedPaperId(null);
                        }
                      }}
                      className="bg-transparent border-none p-0 cursor-pointer font-semibold text-[#D32F2F] hover:underline"
                    >
                      {ctaText} <span className="fj-arrow">→</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Phần 2: Bộ đề luyện thi khác chưa tham gia (hiện tổng quan để học sinh bấm xem & đăng ký luôn, không lộ đề) */}
      {otherExamSets.length > 0 && (
        <div style={{ borderTop: '2px solid #18181B', paddingTop: 20, marginTop: 36 }}>
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 style={{ fontSize: 20, margin: 0 }}>
                Bộ đề luyện thi khác ({otherExamSets.length})
              </h2>
              {pendingOtherCount > 0 && (
                <span className="fj-pill fj-pill-amber inline-flex items-center gap-1">
                  <Clock className="w-3 h-3" aria-hidden="true" />
                  <span>{pendingOtherCount} chờ duyệt</span>
                </span>
              )}
            </div>
            <span className="fj-m" style={{ fontSize: 13 }}>
              Chọn bộ đề để xem thông tin chi tiết và gửi yêu cầu giáo viên duyệt
            </span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 20 }}>
            {otherExamSets.map(({ examSet, isPendingApproval, totalProblems, timeLimitMinutes }) => (
              <div
                key={examSet.id}
                role="button"
                tabIndex={0}
                onClick={() => setSelectedSetId(examSet.id)}
                onKeyDown={(e) => {
                  if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    setSelectedSetId(examSet.id);
                  }
                }}
                className="fj-card-lift"
                style={{
                  background: '#FFFFFF',
                  border: isPendingApproval ? '1px solid #E07B00' : '1px solid #D4D4D8',
                  borderRadius: 8,
                  padding: 20,
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                }}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="inline-block px-2 py-0.5 rounded bg-[#F4F4F5] text-[#18181B] text-[11.5px] font-semibold">
                      Luyện đề Themis
                    </span>
                    {isPendingApproval ? (
                      <span className="inline-block px-2 py-0.5 rounded bg-[#FFFBEB] text-[#B35F00] text-[12px] font-bold">
                        Chờ duyệt
                      </span>
                    ) : !examSet.requirePayment ? (
                      <span className="inline-block px-2 py-0.5 rounded bg-[#ECFDF5] text-[#1B8A4B] text-[12px] font-bold">
                        Miễn phí
                      </span>
                    ) : examSet.tuitionFee ? (
                      <span className="fj-mono text-[13.5px] font-bold text-[#D32F2F]">
                        {examSet.tuitionFee}
                      </span>
                    ) : (
                      <span className="inline-block px-2 py-0.5 rounded bg-[#FEF2F2] text-[#D32F2F] text-[12px] font-bold">
                        Có học phí
                      </span>
                    )}
                  </div>

                  <h3 style={{ fontSize: 18, fontWeight: 700, margin: '0 0 8px' }}>{examSet.name}</h3>

                  <p className="fj-m" style={{ fontSize: 13, marginBottom: 14, minHeight: 38, lineHeight: 1.55 }}>
                    {examSet.description ||
                      `Bộ gồm ${examSet.papers.length} đề thi trọn vẹn${
                        timeLimitMinutes ? ` (${timeLimitMinutes} phút/đề)` : ''
                      }, làm trực tiếp trên web và chấm tự động chuẩn Themis.`}
                  </p>

                  {isPendingApproval && examSet.requirePayment && (
                    <div className="mb-3">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setQrPreviewExamSet(examSet);
                        }}
                        className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#D32F2F] hover:underline bg-transparent border-none cursor-pointer p-0"
                      >
                        <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Xem nhanh ảnh STK</span>
                      </button>
                    </div>
                  )}
                </div>

                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 8,
                    borderTop: '1px solid #E4E4E7',
                    paddingTop: 12,
                    fontSize: 13,
                  }}
                >
                  <span className="fj-m fj-num text-[12.5px]">
                    {examSet.papers.length} đề
                    {timeLimitMinutes ? ` · ${timeLimitMinutes} phút/đề` : ''}
                    {totalProblems > 0 ? ` · ${totalProblems} bài` : ''}
                  </span>
                  {isPendingApproval ? (
                    <b style={{ color: '#B35F00' }}>
                      Đang chờ duyệt <span className="fj-arrow">→</span>
                    </b>
                  ) : (
                    <b style={{ color: '#D32F2F' }}>
                      Xem chi tiết &amp; Đăng ký <span className="fj-arrow">→</span>
                    </b>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {qrPreviewExamSet && (
        <PaymentQrLightbox
          isOpen={Boolean(qrPreviewExamSet)}
          onClose={() => setQrPreviewExamSet(null)}
          paymentConfig={paymentConfig}
          transferNote={
            (qrPreviewExamSet.pendingRequests || []).find((r) => Boolean(r.isCurrentLocalStudent))
              ?.transferNote ||
            buildTransferNote(currentStudent?.fullName || 'HOC SINH', qrPreviewExamSet.joinCode)
          }
          tuitionFee={qrPreviewExamSet.tuitionFee}
          title={`Ảnh STK · ${qrPreviewExamSet.name}`}
        />
      )}
    </main>
  );
};

// ================================================================
// VIEW 1B: TRANG ĐĂNG KÝ BỘ ĐỀ CHƯA THAM GIA (PA1 — ĐỒNG BỘ KHÓA HỌC)
// ================================================================
interface StudentExamSetRegistrationGateProps {
  examSet: ExamSet;
  isPendingApproval: boolean;
  totalProblems: number;
  timeLimitMinutes: number | null;
  currentStudentName: string;
  defaultParentZalo: string;
  paymentConfig: ReturnType<typeof useUnifiedFeatures>['paymentConfig'];
  onBack: () => void;
  onSubmitRequest: (payload: { studentName: string; parentZalo?: string; transferNote?: string }) => void;
  onCancelRequest: () => void;
}

const StudentExamSetRegistrationGate: React.FC<StudentExamSetRegistrationGateProps> = ({
  examSet,
  isPendingApproval,
  totalProblems,
  timeLimitMinutes,
  currentStudentName,
  defaultParentZalo,
  paymentConfig,
  onBack,
  onSubmitRequest,
  onCancelRequest,
}) => {
  const isPaid = Boolean(examSet.requirePayment);
  const myPendingReq =
    (examSet.pendingRequests || []).find((r) => Boolean(r.isCurrentLocalStudent)) || null;
  const isPending = isPendingApproval || Boolean(myPendingReq);

  const suggestedNote = useMemo(
    () => buildTransferNote(currentStudentName || 'HOC SINH', examSet.joinCode),
    [currentStudentName, examSet.joinCode]
  );

  const [studentNameInput, setStudentNameInput] = useState(currentStudentName);
  const [parentZaloInput, setParentZaloInput] = useState(defaultParentZalo);
  const [transferNoteInput, setTransferNoteInput] = useState(suggestedNote);

  useEffect(() => {
    setTransferNoteInput(suggestedNote);
  }, [suggestedNote]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmitRequest({
      studentName: studentNameInput.trim() || currentStudentName || 'Học sinh',
      parentZalo: parentZaloInput.trim() || undefined,
      transferNote: isPaid ? transferNoteInput.trim() || suggestedNote : 'Miễn phí · Yêu cầu tham gia',
    });
  };

  const benefits = [
    `Trọn bộ ${examSet.papers.length} đề thi chuẩn cấu trúc${
      timeLimitMinutes ? ` (${timeLimitMinutes} phút/đề)` : ''
    }`,
    'Chấm tự động tốc độ cao chuẩn trình chấm Themis (C++ / Python)',
    'Theo dõi chi tiết điểm từng đề, tiến độ AC và làm lại không giới hạn',
    'Tự động mở ngay trên tài khoản sau khi giáo viên xác nhận duyệt',
  ];

  return (
    <main className="fj-w fj-view-enter" style={{ paddingTop: 28, paddingBottom: 64 }}>
      <button
        type="button"
        onClick={onBack}
        className="fj-link-quiet inline-flex items-center gap-1.5 text-[14px] p-0 mb-5 focus-visible:outline-2 focus-visible:outline-offset-2 active:translate-y-px"
      >
        <ArrowLeft className="w-4 h-4" aria-hidden="true" />
        <span>Tất cả bộ đề</span>
      </button>

      {/* Header bộ đề */}
      <div style={{ borderBottom: '2px solid #18181B', paddingBottom: 20, marginBottom: 28 }}>
        <div className="flex flex-wrap items-baseline justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5 mb-2">
              <span className="fj-pill fj-pill-neutral">Luyện đề Themis</span>
              {!isPaid && <span className="fj-pill fj-pill-green">Miễn phí</span>}
              {isPending && (
                <span className="fj-pill fj-pill-amber inline-flex items-center gap-1">
                  <Clock className="w-3 h-3" aria-hidden="true" />
                  <span>Đang chờ giáo viên duyệt</span>
                </span>
              )}
            </div>
            <h1 style={{ fontSize: 32, lineHeight: 1.2, margin: 0 }}>{examSet.name}</h1>
            <p className="fj-m text-[14.5px] mt-2 mb-0 max-w-[700px] leading-relaxed">
              {examSet.description ||
                `Trọn bộ ${examSet.papers.length} đề luyện thi trực tuyến, chấm tự động chuẩn trình chấm Themis.`}
            </p>
          </div>

          {isPaid && examSet.tuitionFee && (
            <div className="text-left sm:text-right shrink-0">
              <div className="text-[12.5px] fj-text-muted">Lệ phí bộ đề</div>
              <div className="fj-mono text-[26px] font-bold text-[#D32F2F] leading-tight mt-0.5">
                {examSet.tuitionFee}
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[13.5px] fj-text-muted mt-4">
          <span>
            <b className="fj-mono fj-text-ink">{examSet.papers.length}</b> đề thi trọn vẹn
          </span>
          {totalProblems > 0 && (
            <>
              <span>·</span>
              <span>
                <b className="fj-mono fj-text-ink">{totalProblems}</b> bài tập chấm Themis
              </span>
            </>
          )}
          {timeLimitMinutes && (
            <>
              <span>·</span>
              <span>
                <b className="fj-mono fj-text-ink">{timeLimitMinutes}</b> phút/đề
              </span>
            </>
          )}
          <span>·</span>
          <span>Chấm tự động trực tiếp trên web</span>
        </div>
      </div>

      {/* Bố cục 2 cột đồng bộ với trang đăng ký Khóa học */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_410px] gap-8 lg:gap-10 items-start">
        {/* CỘT TRÁI: QUYỀN LỢI + ẢNH STK (KHÔNG LỘ DANH SÁCH ĐỀ/BÀI) */}
        <div className="space-y-8 min-w-0">
          <section className="bg-[#FFFFFF] border border-[#D4D4D8] rounded-[8px] p-5 sm:p-6 space-y-4">
            <div>
              <h2 className="text-[19px] font-bold text-[#18181B] m-0">
                Quyền lợi khi tham gia bộ đề
              </h2>
              <p className="text-[13px] text-[#52525B] mt-1 mb-0">
                Luyện thi sát cấu trúc thực tế, chấm điểm tức thì theo từng bộ test ẩn chuẩn Themis.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {benefits.map((item, idx) => (
                <div
                  key={idx}
                  className="flex items-start gap-2.5 p-3 rounded-[6px] bg-[#FAFAFA] border border-[#E4E4E7] text-[13.5px] text-[#18181B] leading-snug"
                >
                  <Check
                    className="w-4 h-4 text-[#1B8A4B] shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>{item}</span>
                </div>
              ))}
            </div>

            <div className="pt-3.5 border-t border-[#E4E4E7] flex items-start gap-2 text-[13px] text-[#52525B]">
              <Lock className="w-4 h-4 text-[#71717A] shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Nội dung chi tiết từng đề thi và danh sách bài tập được bảo mật, tự động mở đầy đủ ngay sau khi giáo viên phê duyệt.
              </span>
            </div>
          </section>

          {isPaid && (
            <section className="space-y-4">
              <div>
                <h2 className="text-[20px] font-bold fj-text-ink m-0">
                  1. Thông tin chuyển khoản &amp; Ảnh STK
                </h2>
                <p className="text-[13.5px] fj-text-muted mt-1 mb-0">
                  Quét mã QR (bấm vào ảnh để phóng to) hoặc chuyển khoản đúng số tài khoản và nội dung bên dưới.
                </p>
              </div>

              <PaymentQrCard
                paymentConfig={paymentConfig}
                transferNote={transferNoteInput || suggestedNote}
                tuitionFee={examSet.tuitionFee}
              />

              {paymentConfig.note && (
                <p className="text-[13px] fj-text-muted leading-relaxed m-0">{paymentConfig.note}</p>
              )}
            </section>
          )}
        </div>

        {/* CỘT PHẢI (STICKY): FORM ĐĂNG KÝ HOẶC TRẠNG THÁI CHỜ DUYỆT */}
        <aside className="space-y-5 lg:sticky lg:top-20">
          {isPending ? (
            <div className="p-6 rounded-[8px] bg-[#FFFFFF] border border-[#D4D4D8] border-t-2 border-t-[#E07B00] space-y-4">
              <div className="flex items-center gap-2 text-[#B35F00]">
                <Clock className="w-5 h-5 shrink-0" aria-hidden="true" />
                <h2 className="text-[19px] font-bold m-0 text-[#B35F00]">
                  Đang chờ giáo viên duyệt
                </h2>
              </div>

              <p className="text-[14px] fj-text-ink leading-relaxed m-0">
                {isPaid
                  ? `Em đã gửi xác nhận chuyển khoản cho "${examSet.name}". Sau khi kiểm tra sao kê, giáo viên sẽ duyệt và mở toàn bộ đề thi ngay tại tài khoản này.`
                  : `Em đã gửi yêu cầu tham gia "${examSet.name}". Giáo viên sẽ duyệt và mở toàn bộ đề thi ngay tại tài khoản này.`}
              </p>

              {myPendingReq && (
                <div className="p-3.5 rounded-[8px] bg-[#FAFAFA] border border-[#E4E4E7] space-y-1.5 text-[13.5px]">
                  <div className="flex justify-between gap-2">
                    <span className="fj-text-muted">Học sinh:</span>
                    <b className="fj-text-ink">{myPendingReq.studentName}</b>
                  </div>
                  {myPendingReq.parentZalo && (
                    <div className="flex justify-between gap-2">
                      <span className="fj-text-muted">Zalo phụ huynh:</span>
                      <b className="fj-mono fj-text-ink">{myPendingReq.parentZalo}</b>
                    </div>
                  )}
                  {myPendingReq.transferNote && (
                    <div className="flex justify-between gap-2">
                      <span className="fj-text-muted">{isPaid ? 'Nội dung CK:' : 'Ghi chú:'}</span>
                      <b className="fj-mono fj-text-ink">{myPendingReq.transferNote}</b>
                    </div>
                  )}
                  <div className="flex justify-between gap-2">
                    <span className="fj-text-muted">Thời điểm gửi:</span>
                    <span className="fj-text-muted">{myPendingReq.receivedAtLabel}</span>
                  </div>
                </div>
              )}

              <div className="pt-2 border-t border-[#E4E4E7] flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={onBack}
                  className="fj-b2"
                  style={{ padding: '8px 14px', fontSize: 13.5 }}
                >
                  Quay lại danh sách
                </button>
                <button
                  type="button"
                  onClick={onCancelRequest}
                  className="text-[13px] fj-text-muted hover:text-[#D32F2F] bg-transparent border-none cursor-pointer underline underline-offset-2 p-0"
                >
                  Hủy yêu cầu để sửa lại
                </button>
              </div>
            </div>
          ) : (
            <form
              onSubmit={handleSubmit}
              className="p-6 rounded-[8px] bg-[#FFFFFF] border border-[#D4D4D8] border-t-2 border-t-[#18181B] space-y-4"
            >
              <div>
                <h2 className="text-[19px] font-bold fj-text-ink m-0">
                  {isPaid ? '2. Xác nhận đã chuyển khoản' : 'Đăng ký tham gia bộ đề miễn phí'}
                </h2>
                <p className="text-[13px] fj-text-muted mt-1 mb-0">
                  {isPaid
                    ? 'Sau khi chuyển khoản xong, điền thông tin dưới đây để giáo viên đối chiếu và duyệt mở bộ đề.'
                    : 'Bộ đề hiện mở miễn phí (không cần chuyển khoản). Gửi yêu cầu để giáo viên duyệt cho em vào làm đề.'}
                </p>
              </div>

              <div>
                <label className="block text-[13.5px] font-semibold fj-text-ink mb-1.5">
                  Họ tên học sinh *
                </label>
                <input
                  type="text"
                  value={studentNameInput}
                  onChange={(e) => setStudentNameInput(e.target.value)}
                  className="fj-f w-full"
                  placeholder="VD: Nguyễn Minh Đức"
                  required
                />
              </div>

              <div>
                <label className="block text-[13.5px] font-semibold fj-text-ink mb-1.5">
                  Số Zalo phụ huynh{' '}
                  {isPaid ? (
                    '*'
                  ) : (
                    <span className="font-normal fj-text-muted">(không bắt buộc)</span>
                  )}
                </label>
                <input
                  type="tel"
                  value={parentZaloInput}
                  onChange={(e) => setParentZaloInput(e.target.value)}
                  className="fj-f fj-mono w-full"
                  placeholder="VD: 0912 345 678"
                  required={isPaid}
                />
              </div>

              {isPaid && (
                <div>
                  <label className="block text-[13.5px] font-semibold fj-text-ink mb-1.5">
                    Nội dung đã chuyển khoản *
                  </label>
                  <input
                    type="text"
                    value={transferNoteInput}
                    onChange={(e) => setTransferNoteInput(e.target.value.toUpperCase())}
                    className="fj-f fj-mono w-full"
                    placeholder={suggestedNote}
                    required
                  />
                </div>
              )}

              <button
                type="submit"
                className="fj-btn w-full justify-center whitespace-normal! text-center leading-snug"
                style={{ padding: '11px 18px', fontSize: 14.5, whiteSpace: 'normal' }}
              >
                {isPaid
                  ? 'Tôi đã chuyển khoản — Gửi giáo viên duyệt'
                  : 'Gửi yêu cầu tham gia — Chờ giáo viên duyệt'}
              </button>
            </form>
          )}
        </aside>
      </div>
    </main>
  );
};
