import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useJudge } from '../../context/JudgeContext';
import { useUnifiedFeatures } from '../../context/UnifiedFeatureContext';
import type { Classroom, ExamCountdown, HomeBanner, Problem } from '../../types/judge';
import { isProblemInClass } from '../../types/judge';
import { Check, ChevronLeft, ChevronRight, KeyRound, Pause, Play, Plus, QrCode } from 'lucide-react';
import { PaymentQrLightbox, buildTransferNote } from '../common/PaymentQrCard';
import {
  ExamCountdownCard,
  computeExamState,
  sortExamCountdowns,
} from '../common/ExamCountdownCard';
import {
  formatExpiryDateVN,
  getRemainingDays,
  EXPIRY_WARNING_DAYS,
} from '../../utils/serverTime';

interface StudentClassListProps {
  onSelectProblem?: (problem: Problem) => void;
  onOpenSelfStudy?: (courseId?: string) => void;
  onOpenExamSets?: (examSetId?: string) => void;
  onOpenJoinCodeModal?: () => void;
}

const PREVIEW_SAMPLE_EXAMS: ExamCountdown[] = [
  {
    id: 'preview_exam_huyen',
    title: 'Thi HSG cấp huyện',
    examDate: '2026-12-20',
    examTime: '07:30',
    bgType: 'color',
    bgColor: '#18181B',
    audienceClassId: 'ALL',
    expireBehavior: 'ongoing_1d',
    isActive: true,
    createdAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-11-01T00:00:00.000Z',
  },
  {
    id: 'preview_exam_tinh',
    title: 'Thi HSG cấp tỉnh',
    examDate: '2027-01-15',
    examTime: '07:30',
    bgType: 'color',
    bgColor: '#D32F2F',
    audienceClassId: 'ALL',
    expireBehavior: 'ongoing_1d',
    isActive: true,
    createdAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-11-01T00:00:00.000Z',
  },
];

function getLocalTodayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function normalizeSafeExternalUrl(raw?: string): string | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;
  if (/^(javascript|data|vbscript):/i.test(trimmed)) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export const StudentClassList: React.FC<StudentClassListProps> = ({
  onSelectProblem,
  onOpenSelfStudy,
  onOpenExamSets,
  onOpenJoinCodeModal,
}) => {
  const {
    classes,
    studentClasses,
    pendingClasses,
    setActiveClassId,
    currentStudent,
    problems,
    submissions,
    topics,
    homeBanners,
    examCountdowns,
    getProblemStatus,
    refreshAllData,
    showToast,
    leaveClass,
    openConfirmModal,
    getStudentClassExpiry,
    serverNowMs,
    isLocalPreviewHost,
  } = useJudge();

  const {
    courseSummaries,
    examSets,
    unlockedExamSetIds,
    pendingExamSetIds,
    demoExamScores,
    paymentConfig,
    classPaymentSettings,
    classAcademicProfiles,
  } = useUnifiedFeatures();

  const [hasLoaded, setHasLoaded] = useState(false);
  const [qrPreviewClass, setQrPreviewClass] = useState<Classroom | null>(null);

  useEffect(() => {
    Promise.resolve(refreshAllData())
      .catch(() => {})
      .finally(() => setHasLoaded(true));
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      refreshAllData().catch(() => {});
    }, 60000);
    return () => clearInterval(interval);
  }, []);

  const [activeBannerIdx, setActiveBannerIdx] = useState(0);
  const [loadedBannerIndices, setLoadedBannerIndices] = useState<Set<number>>(() => new Set([0]));
  const [isBannerHovered, setIsBannerHovered] = useState(false);
  const [isBannerFocused, setIsBannerFocused] = useState(false);
  const [isBannerPaused, setIsBannerPaused] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });
  const bannerTouchStartXRef = useRef<number | null>(null);
  const bannerSwipedRef = useRef(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const visibleExams = useMemo(() => {
    const enrolledIds = new Set(studentClasses.map((c) => c.id));
    const realVisible = sortExamCountdowns(examCountdowns, nowMs).filter((exam) => {
      if (exam.audienceClassId && exam.audienceClassId !== 'ALL') {
        if (!enrolledIds.has(exam.audienceClassId)) return false;
      }
      return computeExamState(exam, nowMs).isVisibleToStudent;
    });
    if (realVisible.length > 0) return realVisible;
    if (isLocalPreviewHost) return PREVIEW_SAMPLE_EXAMS;
    return [];
  }, [examCountdowns, studentClasses, Math.floor(nowMs / 10000), isLocalPreviewHost]);

  const visibleBanners = useMemo(() => {
    const today = getLocalTodayIso();
    const enrolledIds = new Set(studentClasses.map((c) => c.id));
    return [...homeBanners]
      .sort((a, b) => (a.order || 0) - (b.order || 0))
      .filter((b) => {
        if (!b.isActive) return false;
        if (b.startDate && today < b.startDate) return false;
        if (b.endDate && today > b.endDate) return false;
        if (b.audienceClassId && b.audienceClassId !== 'ALL') {
          return enrolledIds.has(b.audienceClassId);
        }
        return true;
      });
  }, [homeBanners, studentClasses]);

  useEffect(() => {
    if (activeBannerIdx >= visibleBanners.length && visibleBanners.length > 0) {
      setActiveBannerIdx(0);
    }
  }, [visibleBanners.length, activeBannerIdx]);

  // Lazy-load tối ưu Egress: chỉ nạp ảnh của slide hiện tại, và chỉ nạp sẵn slide kế tiếp
  // sau 4.5s (1.5s trước khi tự trượt) để không tải thừa nếu học sinh vào lớp ngay.
  useEffect(() => {
    setLoadedBannerIndices((prev) => {
      if (prev.has(activeBannerIdx)) return prev;
      const next = new Set(prev);
      next.add(activeBannerIdx);
      return next;
    });

    if (visibleBanners.length <= 1 || isBannerPaused) return;
    const nextIdx = (activeBannerIdx + 1) % visibleBanners.length;
    const preloadTimer = setTimeout(() => {
      setLoadedBannerIndices((prev) => {
        if (prev.has(nextIdx)) return prev;
        const next = new Set(prev);
        next.add(nextIdx);
        return next;
      });
    }, 4500);
    return () => clearTimeout(preloadTimer);
  }, [activeBannerIdx, visibleBanners.length, isBannerPaused]);

  useEffect(() => {
    if (visibleBanners.length <= 1 || isBannerHovered || isBannerFocused || isBannerPaused) return;
    const timer = setInterval(() => {
      setActiveBannerIdx((prev) => (prev + 1) % visibleBanners.length);
    }, 6000);
    return () => clearInterval(timer);
  }, [visibleBanners.length, isBannerHovered, isBannerFocused, isBannerPaused]);

  const handleBannerClick = (banner: HomeBanner) => {
    if (banner.linkType === 'none') return;
    if (banner.linkType === 'external') {
      const safeUrl = normalizeSafeExternalUrl(banner.externalUrl);
      if (safeUrl) window.open(safeUrl, '_blank', 'noopener,noreferrer');
      return;
    }
    if (banner.linkType === 'internal') {
      if (banner.targetProblemId) {
        const targetProb = problems.find((p) => p.id === banner.targetProblemId);
        if (targetProb) {
          const matchingEnrolled = studentClasses.find((cls) =>
            isProblemInClass(targetProb, cls.id, topics, classes)
          );
          if (matchingEnrolled) setActiveClassId(matchingEnrolled.id);
          onSelectProblem?.(targetProb);
          return;
        }
      }
      if (banner.targetClassId) {
        const isEnrolled = studentClasses.some((c) => c.id === banner.targetClassId);
        if (isEnrolled) {
          setActiveClassId(banner.targetClassId);
        } else {
          showToast(
            'Chưa tham gia lớp học',
            'Em hãy bấm "+ Nhập mã" để nhập mã lớp do thầy/cô cung cấp nhé!',
            'info'
          );
          onOpenJoinCodeModal?.();
        }
      }
    }
  };

  const handleLeaveClass = (e: React.MouseEvent, cls: Classroom) => {
    e.stopPropagation();
    openConfirmModal({
      title: 'Rời khỏi lớp học',
      message: `Em có chắc chắn muốn rời khỏi lớp "${cls.className}"? Em sẽ cần nhập lại mã mời nếu muốn tham gia lại sau.`,
      confirmLabel: 'Xác nhận rời lớp',
      onConfirm: () => leaveClass(cls.id),
    });
  };

  const handleCardKeyDown = (e: React.KeyboardEvent, action: () => void) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      action();
    }
  };

  const totalSolvedCount = useMemo(() => {
    const ids = new Set<string>();
    problems.forEach((p) => {
      if (getProblemStatus(p.id) === 'SOLVED') ids.add(p.id);
    });
    return ids.size;
  }, [problems, getProblemStatus]);

  const enrolledCourseSummaries = useMemo(
    () => courseSummaries.filter((c) => c.isEnrolled),
    [courseSummaries]
  );

  const discoverCourseSummaries = useMemo(
    () => courseSummaries.filter((c) => !c.isEnrolled).slice(0, 3),
    [courseSummaries]
  );

  const { accessibleExamSets, discoverExamSets } = useMemo(() => {
    const enrolledIds = new Set(studentClasses.map((c) => c.id));
    const enrolledNames = new Set(studentClasses.map((c) => c.className.toLowerCase()));

    const accessible: typeof examSets = [];
    const discover: Array<{
      examSet: (typeof examSets)[number];
      isPendingApproval: boolean;
      totalProblems: number;
      timeLimitMinutes: number | null;
    }> = [];

    for (const es of examSets) {
      const byClass = Boolean(
        es.assignedClassIds.some((cid) => enrolledIds.has(cid)) ||
          (es.assignedClassNames || []).some((nm) => enrolledNames.has(nm.toLowerCase())) ||
          (es.id === 'examset_bo_de_so_1' && (es.assignedClassNames || []).length > 0)
      );
      const byCode = unlockedExamSetIds.includes(es.id);
      if (byClass || byCode) {
        accessible.push(es);
      } else {
        const isPendingApproval =
          pendingExamSetIds.includes(es.id) ||
          (es.pendingRequests || []).some((r) => Boolean(r.isCurrentLocalStudent));
        const totalProblems = es.papers.reduce((sum, p) => sum + p.problemIds.length, 0);
        const firstTimed = es.papers.find((p) => typeof p.timeLimitMinutes === 'number' && p.timeLimitMinutes > 0);
        discover.push({
          examSet: es,
          isPendingApproval,
          totalProblems,
          timeLimitMinutes: firstTimed?.timeLimitMinutes ?? null,
        });
      }
    }

    discover.sort((a, b) => Number(b.isPendingApproval) - Number(a.isPendingApproval));
    return { accessibleExamSets: accessible, discoverExamSets: discover };
  }, [examSets, studentClasses, unlockedExamSetIds, pendingExamSetIds]);

  // Chỉ hiển thị trong "Khóa học & Luyện đề của tôi" những bộ đề học sinh ĐÃ tham gia / đã mở
  const featuredExamSet = useMemo(() => {
    if (accessibleExamSets.length === 0) return null;
    const withProblems = accessibleExamSets.find((es) =>
      es.papers.some((p) => p.problemIds.length > 0)
    );
    return withProblems || accessibleExamSets[0];
  }, [accessibleExamSets]);

  const featuredExamStats = useMemo(() => {
    if (!featuredExamSet) return null;
    const sid = currentStudent?.id?.toLowerCase() || '';
    const suser = currentStudent?.username?.toLowerCase() || '';
    const sname = currentStudent?.fullName?.trim().toLowerCase() || '';

    let totalProblems = 0;
    let doingPaperName: string | null = null;
    let doingEarned = 0;
    let doingMax = 0;

    for (const paper of featuredExamSet.papers) {
      totalProblems += paper.problemIds.length;
      if (doingPaperName) continue;

      let paperEarned = 0;
      let paperMax = 0;
      let anyProgress = false;
      let allSolved = paper.problemIds.length > 0;

      for (const code of paper.problemIds) {
        const cleanCode = code.toUpperCase();
        const realProb = problems.find((p) => p.code.toUpperCase() === cleanCode || p.id === code);
        const fallback = (paper.fallbackProblems || []).find(
          (f) => f.code.toUpperCase() === cleanCode
        );
        const maxPts = realProb?.totalPoints || fallback?.totalPoints || 10;
        paperMax += maxPts;

        let earned = 0;
        let solved = false;
        let partial = false;

        if (realProb) {
          const mySubs = submissions.filter((s) => {
            if (s.problemId !== realProb.id && s.problemCode?.toUpperCase() !== cleanCode) {
              return false;
            }
            if (!currentStudent) return true;
            return (
              s.userId?.toLowerCase() === sid ||
              s.userId?.toLowerCase() === suser ||
              s.userName?.trim().toLowerCase() === sname
            );
          });
          if (mySubs.length > 0) {
            const best = Math.max(...mySubs.map((s) => Number(s.totalPointsEarned) || 0));
            earned = Math.round(best * 100) / 100;
            solved = mySubs.some((s) => s.overallVerdict === 'AC') || best >= maxPts;
            partial = !solved && best > 0;
          }
        }

        if (!solved && !partial) {
          const demo = demoExamScores[cleanCode];
          if (demo) {
            earned = demo.earned;
            solved = demo.status === 'SOLVED';
            partial = demo.status === 'PARTIAL';
          }
        }

        paperEarned += earned;
        if (solved || partial) anyProgress = true;
        if (!solved) allSolved = false;
      }

      if (anyProgress && !allSolved) {
        doingPaperName = paper.name;
        doingEarned = Math.round(paperEarned * 100) / 100;
        doingMax = Math.round(paperMax * 100) / 100;
      }
    }

    return {
      paperCount: featuredExamSet.papers.length,
      totalProblems,
      doingPaperName,
      doingEarned,
      doingMax,
    };
  }, [featuredExamSet, problems, submissions, currentStudent, demoExamScores]);

  const currentBanner = visibleBanners[activeBannerIdx] || visibleBanners[0] || null;
  const bannerProblemCountById = useMemo(() => {
    const map: Record<string, number> = {};
    visibleBanners.forEach((b) => {
      if (b.linkType === 'internal' && b.targetClassId) {
        map[b.id] = problems.filter((p) => isProblemInClass(p, b.targetClassId, topics, classes)).length;
      }
    });
    return map;
  }, [visibleBanners, problems, topics, classes]);

  return (
    <div className="fj-w" style={{ paddingTop: 32, paddingBottom: 64 }}>
      {/* Header & Chào mừng — đúng phong cách Trang chủ học sinh FAMINH Judge */}
      <div
        style={{
          position: 'relative',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-end',
          gap: 24,
          marginBottom: 28,
          flexWrap: 'wrap',
        }}
      >
        {/* Dấu ấn khối FAMINH chìm nhẹ ở khoảng trống vùng tiêu đề */}
        <img
          src="/faminh-mark.webp"
          alt=""
          aria-hidden="true"
          className="hidden md:block pointer-events-none select-none"
          style={{
            position: 'absolute',
            right: 296,
            top: '50%',
            transform: 'translateY(-50%)',
            width: 118,
            height: 118,
            objectFit: 'contain',
            opacity: 0.085,
            zIndex: 0,
          }}
        />

        <div style={{ position: 'relative', zIndex: 1 }}>
          <p className="fj-m" style={{ margin: '0 0 8px' }}>
            Xin chào, {currentStudent?.fullName || 'Học sinh'}
          </p>
          <h1 style={{ fontSize: 36, margin: 0 }}>Lớp học của tôi</h1>
          <p className="fj-m" style={{ margin: '8px 0 0', maxWidth: 520, lineHeight: 1.55 }}>
            Chọn lớp học bên dưới để xem chủ đề bài tập, nộp code chuẩn Themis và theo dõi kết quả chấm.
          </p>
        </div>

        <div style={{ position: 'relative', zIndex: 1, display: 'flex', alignItems: 'center', gap: 20 }}>
          <div style={{ textAlign: 'right' }}>
            <div
              className="fj-mono fj-num"
              style={{ fontSize: 28, fontWeight: 700, color: '#1B8A4B', lineHeight: 1.1 }}
            >
              {totalSolvedCount}
            </div>
            <div className="fj-m" style={{ fontSize: 12, fontWeight: 500, marginTop: 2 }}>
              bài Full AC
            </div>
          </div>

          <button
            type="button"
            onClick={() => onOpenJoinCodeModal?.()}
            className="fj-btn focus-visible:outline-2 focus-visible:outline-offset-2 active:translate-y-px"
          >
            <Plus style={{ width: 16, height: 16 }} aria-hidden="true" />
            <span>Tham gia lớp học</span>
          </button>
        </div>
      </div>

      {/* Banner trang chủ (Trượt ngang băng chuyền + Lazy-load tối ưu Egress) */}
      {currentBanner && (
        <div
          onMouseEnter={() => setIsBannerHovered(true)}
          onMouseLeave={() => setIsBannerHovered(false)}
          onFocus={() => setIsBannerFocused(true)}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setIsBannerFocused(false);
            }
          }}
          onTouchStart={(e) => {
            if (visibleBanners.length <= 1) return;
            bannerTouchStartXRef.current = e.touches[0]?.clientX ?? null;
            bannerSwipedRef.current = false;
          }}
          onTouchEnd={(e) => {
            if (visibleBanners.length <= 1 || bannerTouchStartXRef.current === null) return;
            const endX = e.changedTouches[0]?.clientX ?? bannerTouchStartXRef.current;
            const deltaX = endX - bannerTouchStartXRef.current;
            bannerTouchStartXRef.current = null;
            if (Math.abs(deltaX) >= 40) {
              bannerSwipedRef.current = true;
              setActiveBannerIdx((p) =>
                deltaX < 0
                  ? (p + 1) % visibleBanners.length
                  : (p - 1 + visibleBanners.length) % visibleBanners.length
              );
            }
          }}
          onClick={() => {
            if (bannerSwipedRef.current) {
              bannerSwipedRef.current = false;
              return;
            }
            handleBannerClick(currentBanner);
          }}
          role={currentBanner.linkType !== 'none' ? 'button' : undefined}
          tabIndex={currentBanner.linkType !== 'none' ? 0 : undefined}
          onKeyDown={
            currentBanner.linkType !== 'none'
              ? (e) => handleCardKeyDown(e, () => handleBannerClick(currentBanner))
              : undefined
          }
          aria-label={currentBanner.title}
          style={{
            position: 'relative',
            borderRadius: 14,
            overflow: 'hidden',
            marginBottom: 28,
            background: '#111113',
            cursor: currentBanner.linkType !== 'none' ? 'pointer' : 'default',
            minHeight: 196,
            boxShadow: '0 2px 12px rgba(24, 24, 27, 0.08)',
          }}
        >
          {/* Dải slide ngang mượt GPU translate3d */}
          <div
            className="fj-banner-track"
            style={{
              display: 'flex',
              width: '100%',
              transform: `translate3d(-${activeBannerIdx * 100}%, 0, 0)`,
            }}
          >
            {visibleBanners.map((banner, idx) => {
              const shouldMountImg = loadedBannerIndices.has(idx) || idx === activeBannerIdx;
              const problemCount =
                banner.linkType === 'internal' && banner.targetClassId
                  ? bannerProblemCountById[banner.id] ?? null
                  : null;

              return (
                <div
                  key={banner.id}
                  aria-hidden={idx !== activeBannerIdx}
                  style={{ flex: '0 0 100%', minWidth: '100%' }}
                >
                  {banner.imageUrl ? (
                    <div
                      style={{
                        width: '100%',
                        aspectRatio: '24 / 5',
                        minHeight: 185,
                        maxHeight: 260,
                        position: 'relative',
                        background: '#111113',
                      }}
                    >
                      {shouldMountImg && (
                        <img
                          src={banner.imageUrl}
                          alt={banner.title}
                          loading={idx === 0 ? 'eager' : 'lazy'}
                          decoding="async"
                          style={{
                            width: '100%',
                            height: '100%',
                            objectFit: 'cover',
                            objectPosition: 'center',
                            display: 'block',
                          }}
                        />
                      )}
                    </div>
                  ) : (
                    <div
                      style={{
                        padding: '32px 44px 40px',
                        minHeight: 218,
                        height: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 28,
                        color: '#FFFFFF',
                        background: '#111113',
                      }}
                    >
                      <div style={{ minWidth: 0, maxWidth: 640 }}>
                        <div style={{ fontSize: 13, fontWeight: 600, color: '#F87171', marginBottom: 8 }}>
                          {banner.linkType === 'external' ? 'Thông báo' : 'Bộ đề mới'}
                        </div>
                        <h2
                          style={{
                            fontSize: 'clamp(22px, 3vw, 34px)',
                            fontWeight: 700,
                            color: '#FFFFFF',
                            margin: 0,
                            lineHeight: 1.2,
                            letterSpacing: '-0.02em',
                          }}
                        >
                          {banner.title}
                        </h2>
                        <p
                          style={{
                            fontSize: 14.5,
                            color: '#A1A1AA',
                            margin: '10px 0 0',
                            lineHeight: 1.5,
                          }}
                        >
                          {problemCount !== null
                            ? `${problemCount} bài tập · làm trực tiếp trên web · chấm tự động chuẩn Themis`
                            : banner.linkType === 'external' && banner.externalUrl
                            ? banner.externalUrl.replace(/^https?:\/\//i, '')
                            : 'Luyện tập trực tiếp trên FAMINH Judge'}
                        </p>

                        {banner.linkType !== 'none' && (
                          <div style={{ marginTop: 20 }}>
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 6,
                                background: '#D32F2F',
                                color: '#FFFFFF',
                                padding: '10px 18px',
                                borderRadius: 8,
                                fontSize: 13.5,
                                fontWeight: 600,
                              }}
                            >
                              {banner.linkType === 'external' ? 'Mở liên kết →' : 'Xem các đề →'}
                            </span>
                          </div>
                        )}
                      </div>

                      <svg
                        viewBox="0 0 64 64"
                        fill="none"
                        style={{ width: 120, height: 120, color: '#E4E4E7', flexShrink: 0 }}
                        className="hidden sm:block"
                        aria-hidden="true"
                      >
                        <path
                          d="M32 6L55 19V45L32 58L9 45V19L32 6Z"
                          stroke="currentColor"
                          strokeWidth="4.5"
                          strokeLinejoin="round"
                        />
                        <path
                          d="M32 32V58M32 32L55 19M32 32L9 19"
                          stroke="currentColor"
                          strokeWidth="4.5"
                          strokeLinejoin="round"
                        />
                        <path
                          d="M20 26L32 33L44 26"
                          stroke="currentColor"
                          strokeWidth="4"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {visibleBanners.length > 1 && (
            <>
              <div
                onClick={(e) => e.stopPropagation()}
                style={{
                  position: 'absolute',
                  left: 24,
                  bottom: 14,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '5px 10px',
                  borderRadius: 999,
                  background: 'rgba(25, 23, 21, 0.45)',
                  backdropFilter: 'blur(4px)',
                  zIndex: 2,
                }}
              >
                <button
                  type="button"
                  aria-label={isBannerPaused ? 'Tiếp tục chuyển banner' : 'Tạm dừng chuyển banner'}
                  aria-pressed={isBannerPaused}
                  onClick={() => setIsBannerPaused((prev) => !prev)}
                  style={{
                    background: 'none',
                    border: 'none',
                    padding: 0,
                    color: '#FFFFFF',
                    display: 'inline-flex',
                    alignItems: 'center',
                    cursor: 'pointer',
                  }}
                >
                  {isBannerPaused ? (
                    <Play style={{ width: 11, height: 11 }} aria-hidden="true" />
                  ) : (
                    <Pause style={{ width: 11, height: 11 }} aria-hidden="true" />
                  )}
                </button>
                {visibleBanners.map((b, idx) => (
                  <button
                    key={b.id}
                    type="button"
                    aria-label={`Xem banner ${idx + 1}: ${b.title}`}
                    aria-current={idx === activeBannerIdx ? 'true' : undefined}
                    onClick={() => setActiveBannerIdx(idx)}
                    style={{
                      width: idx === activeBannerIdx ? 18 : 7,
                      height: 7,
                      borderRadius: 999,
                      border: 'none',
                      padding: 0,
                      cursor: 'pointer',
                      background: idx === activeBannerIdx ? '#FFFFFF' : 'rgba(255,255,255,0.45)',
                      transition: 'width 260ms cubic-bezier(0.22, 1, 0.36, 1), background-color 200ms ease',
                    }}
                  />
                ))}
              </div>

              {(isBannerHovered || isBannerFocused) && (
                <>
                  <button
                    type="button"
                    aria-label="Banner trước"
                    onClick={(e) => {
                      e.stopPropagation();
                      setActiveBannerIdx((p) => (p - 1 + visibleBanners.length) % visibleBanners.length);
                    }}
                    className="fj-banner-nav-btn"
                    style={{
                      position: 'absolute',
                      left: 12,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      width: 34,
                      height: 34,
                      borderRadius: '50%',
                      border: 'none',
                      background: 'rgba(25, 23, 21, 0.6)',
                      color: '#FFFFFF',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                    }}
                  >
                    <ChevronLeft style={{ width: 18, height: 18 }} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label="Banner tiếp theo"
                    onClick={(e) => {
                      e.stopPropagation();
                      setActiveBannerIdx((p) => (p + 1) % visibleBanners.length);
                    }}
                    className="fj-banner-nav-btn"
                    style={{
                      position: 'absolute',
                      right: 12,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      width: 34,
                      height: 34,
                      borderRadius: '50%',
                      border: 'none',
                      background: 'rgba(25, 23, 21, 0.6)',
                      color: '#FFFFFF',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                    }}
                  >
                    <ChevronRight style={{ width: 18, height: 18 }} aria-hidden="true" />
                  </button>
                </>
              )}
            </>
          )}
        </div>
      )}

      {/* Yêu cầu chờ giáo viên duyệt */}
      {pendingClasses.length > 0 && (
        <div
          style={{
            marginBottom: 28,
            padding: 16,
            background: '#FFFFFF',
            border: '1px solid #D4D4D8',
            borderRadius: 8,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, gap: 12, flexWrap: 'wrap' }}>
            <h3 style={{ fontSize: 14, fontWeight: 700, color: '#B35F00', margin: 0 }}>
              Yêu cầu chờ giáo viên duyệt ({pendingClasses.length})
            </h3>
            <span className="fj-m" style={{ fontSize: 12.5 }}>
              Tự mở ngay khi thầy/cô xác nhận
            </span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 12 }}>
            {pendingClasses.map((cls) => {
              const payCfg = classPaymentSettings[cls.id];
              return (
                <div
                  key={cls.id}
                  onClick={() =>
                    showToast(
                      'Đang chờ duyệt',
                      `Yêu cầu tham gia lớp "${cls.className}" đang chờ giáo viên phê duyệt.`,
                      'info'
                    )
                  }
                  style={{
                    padding: 12,
                    background: '#FFFFFF',
                    border: '1px solid #D4D4D8',
                    borderRadius: 6,
                    cursor: 'pointer',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <b style={{ fontSize: 14 }}>{cls.className}</b>
                    {payCfg?.requirePayment && payCfg.tuitionFee && (
                      <span className="fj-mono text-[12px] font-bold text-[#D32F2F]">
                        {payCfg.tuitionFee}
                      </span>
                    )}
                  </div>
                  <p className="fj-m" style={{ fontSize: 12, margin: '4px 0 0' }}>
                    Mã lớp:{' '}
                    <span className="fj-mono" style={{ color: '#D32F2F', fontWeight: 700 }}>
                      {cls.joinCode}
                    </span>
                  </p>
                  {payCfg?.requirePayment && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setQrPreviewClass(cls);
                      }}
                      className="inline-flex items-center gap-1 mt-2 text-[12.5px] font-semibold text-[#D32F2F] hover:underline bg-transparent border-none cursor-pointer p-0"
                    >
                      <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Xem ảnh STK chuyển khoản</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {qrPreviewClass && (
        <PaymentQrLightbox
          isOpen={Boolean(qrPreviewClass)}
          onClose={() => setQrPreviewClass(null)}
          paymentConfig={paymentConfig}
          transferNote={buildTransferNote(currentStudent?.fullName || 'HOC SINH', qrPreviewClass.joinCode)}
          tuitionFee={classPaymentSettings[qrPreviewClass.id]?.tuitionFee}
          title={`Ảnh STK · Lớp ${qrPreviewClass.className}`}
        />
      )}

      {/* Danh sách lớp đang tham gia — đường kẻ 2px + lưới thẻ giấy ấm chuẩn FAMINH */}
      <div style={{ borderTop: '2px solid #18181B', paddingTop: 20 }}>
        <h2 style={{ fontSize: 20, margin: '0 0 16px' }}>
          Các lớp đang tham gia ({studentClasses.length})
        </h2>

        {!hasLoaded && studentClasses.length === 0 ? (
          <div
            aria-busy="true"
            aria-live="polite"
            style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 20 }}
          >
            {[0, 1].map((i) => (
              <div
                key={i}
                style={{
                  background: '#FFFFFF',
                  border: '1px solid #D4D4D8',
                  borderRadius: 8,
                  padding: 20,
                }}
              >
                <div className="fj-bar" style={{ width: '40%', height: 14, marginBottom: 14 }} />
                <div className="fj-bar" style={{ width: '72%', height: 10, marginBottom: 24 }} />
                <div className="fj-bar" style={{ width: '100%' }} />
              </div>
            ))}
          </div>
        ) : studentClasses.length === 0 ? (
          <div
            style={{
              padding: '44px 24px',
              textAlign: 'center',
              background: '#FFFFFF',
              border: '1px dashed #D4D4D8',
              borderRadius: 8,
            }}
          >
            <h3 style={{ fontSize: 16, fontWeight: 700, marginBottom: 8 }}>
              Em chưa tham gia lớp học nào
            </h3>
            <p className="fj-m" style={{ fontSize: 14, maxWidth: 460, margin: '0 auto 20px' }}>
              Hãy hỏi giáo viên để nhận mã lớp học (6 ký tự) rồi bấm nút bên dưới để tham gia vào lớp.
            </p>
            <button type="button" onClick={() => onOpenJoinCodeModal?.()} className="fj-btn">
              <KeyRound style={{ width: 16, height: 16 }} aria-hidden="true" />
              <span>Nhập mã lớp để vào học</span>
            </button>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 20 }}>
            {studentClasses.map((cls: Classroom) => {
              const classProblems = problems.filter((p) =>
                isProblemInClass(p, cls.id, topics, classes)
              );
              const totalProblems = classProblems.length;
              const solvedInClass = classProblems.filter(
                (p) => getProblemStatus(p.id) === 'SOLVED'
              ).length;
              const percent =
                totalProblems > 0 ? Math.round((solvedInClass / totalProblems) * 100) : 0;
              const classExpiresAt = getStudentClassExpiry(cls.id);
              const remainingDays = getRemainingDays(classExpiresAt, serverNowMs);
              const isExpiringSoon =
                remainingDays !== null && remainingDays <= EXPIRY_WARNING_DAYS;
              const classProfile = classAcademicProfiles[cls.id];
              const metaParts = [classProfile?.formatLabel, classProfile?.scheduleLabel].filter(Boolean);

              return (
                <div
                  key={cls.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setActiveClassId(cls.id)}
                  onKeyDown={(e) => handleCardKeyDown(e, () => setActiveClassId(cls.id))}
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
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'flex-start',
                        gap: 8,
                        marginBottom: metaParts.length > 0 ? 4 : 8,
                      }}
                    >
                      <h3 style={{ fontSize: 18, fontWeight: 700, margin: 0 }}>{cls.className}</h3>
                      <button
                        type="button"
                        onClick={(e) => handleLeaveClass(e, cls)}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: '#52525B',
                          cursor: 'pointer',
                          padding: '2px 4px',
                          fontSize: 12.5,
                          fontWeight: 500,
                          whiteSpace: 'nowrap',
                        }}
                        title="Rời khỏi lớp này"
                      >
                        Rời lớp
                      </button>
                    </div>

                    {metaParts.length > 0 && (
                      <div className="text-[12px] text-[#52525B] font-medium mb-2 leading-snug">
                        {metaParts.join(' · ')}
                      </div>
                    )}

                    <p
                      className="fj-m"
                      style={{
                        fontSize: 13,
                        marginBottom: classExpiresAt ? 10 : 16,
                        minHeight: classExpiresAt ? 24 : 38,
                      }}
                    >
                      {cls.description || 'Chưa có mô tả cho lớp học này.'}
                    </p>

                    {classExpiresAt && (
                      <div
                        style={{
                          marginBottom: 14,
                          padding: isExpiringSoon ? '6px 10px' : '0',
                          borderRadius: isExpiringSoon ? 6 : 0,
                          background: isExpiringSoon ? '#FFFBEB' : 'transparent',
                          border: isExpiringSoon ? '1px solid rgba(224, 123, 0, 0.45)' : 'none',
                          fontSize: 12,
                          fontWeight: isExpiringSoon ? 600 : 500,
                          color: isExpiringSoon ? '#B35F00' : '#52525B',
                        }}
                      >
                        {isExpiringSoon
                          ? remainingDays === 0
                            ? `Hết hạn hôm nay (${formatExpiryDateVN(classExpiresAt)}) — hãy nhắn thầy/cô gia hạn`
                            : `Sắp hết hạn · còn ${remainingDays} ngày (${formatExpiryDateVN(classExpiresAt)})`
                          : `Hạn tham gia đến ${formatExpiryDateVN(classExpiresAt)} · còn ${remainingDays} ngày`}
                      </div>
                    )}

                    <div style={{ marginBottom: 16 }}>
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          fontSize: 12,
                          marginBottom: 6,
                        }}
                      >
                        <span className="fj-m">Tiến độ bài tập</span>
                        <b className="fj-mono fj-num">
                          {solvedInClass}/{totalProblems} ({percent}%)
                        </b>
                      </div>
                      <div className="fj-bar">
                        <i
                          style={{
                            width: `${percent}%`,
                            background: percent === 100 && totalProblems > 0 ? '#1B8A4B' : '#D32F2F',
                          }}
                        />
                      </div>
                    </div>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      borderTop: '1px solid #E4E4E7',
                      paddingTop: 12,
                      fontSize: 13,
                    }}
                  >
                    <span className="fj-m fj-num">{totalProblems} bài tập</span>
                    <b style={{ color: '#D32F2F' }}>
                      Vào làm bài <span className="fj-arrow">→</span>
                    </b>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Khóa học & Luyện đề của tôi (độc lập với Lớp gia sư) */}
      {(enrolledCourseSummaries.length > 0 ||
        discoverCourseSummaries.length > 0 ||
        discoverExamSets.length > 0 ||
        (featuredExamSet && featuredExamStats)) && (
        <div style={{ borderTop: '2px solid #18181B', paddingTop: 20, marginTop: 36 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, marginBottom: 16, flexWrap: 'wrap' }}>
            <h2 style={{ fontSize: 20, margin: 0 }}>Khóa học &amp; Luyện đề của tôi</h2>
            {courseSummaries.length > enrolledCourseSummaries.length && (
              <button
                type="button"
                onClick={() => onOpenSelfStudy?.()}
                style={{ background: 'none', border: 'none', color: '#D32F2F', fontWeight: 600, fontSize: 13.5, cursor: 'pointer', padding: 0 }}
              >
                Xem tất cả {courseSummaries.length} khóa học →
              </button>
            )}
          </div>

          {(enrolledCourseSummaries.length > 0 || (featuredExamSet && featuredExamStats)) && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 20 }}>
              {enrolledCourseSummaries.map((course) => (
                <div
                  key={course.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => onOpenSelfStudy?.(course.id)}
                  onKeyDown={(e) => handleCardKeyDown(e, () => onOpenSelfStudy?.(course.id))}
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
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'flex-start',
                        gap: 10,
                        marginBottom: 8,
                      }}
                    >
                      <h3 style={{ fontSize: 18, fontWeight: 700, margin: 0 }}>
                        {course.name}
                      </h3>
                      <span className="inline-block px-2 py-0.5 rounded bg-[#FEF2F2] text-[#D32F2F] text-[11.5px] font-bold whitespace-nowrap shrink-0">
                        {course.levelLabel}
                      </span>
                    </div>

                    <p className="fj-m" style={{ fontSize: 13, marginBottom: 16, minHeight: 38 }}>
                      {course.activeSessionLabel && course.activeSessionTitle
                        ? `Đang học: ${course.activeSessionLabel} — ${course.activeSessionTitle}`
                        : course.description || `${course.stageCount} chặng lộ trình tự học có hướng dẫn.`}
                    </p>

                    <div style={{ marginBottom: 16 }}>
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          fontSize: 12,
                          marginBottom: 6,
                        }}
                      >
                        <span className="fj-m">Tiến độ lộ trình</span>
                        <b className="fj-mono fj-num">
                          {course.doneSessions}/{course.totalSessionsWithPrep} buổi ({course.pct}%)
                        </b>
                      </div>
                      <div className="fj-bar">
                        <i
                          style={{
                            width: `${course.pct}%`,
                            background: course.pct === 100 ? '#1B8A4B' : '#D32F2F',
                          }}
                        />
                      </div>
                    </div>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      borderTop: '1px solid #E4E4E7',
                      paddingTop: 12,
                      fontSize: 13,
                    }}
                  >
                    <span className="fj-m fj-num">
                      {course.stageCount} chặng · {course.totalProblems} bài
                    </span>
                    <b style={{ color: '#D32F2F' }}>
                      Học tiếp <span className="fj-arrow">→</span>
                    </b>
                  </div>
                </div>
              ))}

              {featuredExamSet && featuredExamStats && (
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => onOpenExamSets?.(featuredExamSet.id)}
                  onKeyDown={(e) => handleCardKeyDown(e, () => onOpenExamSets?.(featuredExamSet.id))}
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
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'flex-start',
                        gap: 12,
                        marginBottom: 8,
                      }}
                    >
                      <h3 style={{ fontSize: 18, fontWeight: 700, margin: 0 }}>
                        {featuredExamSet.name}
                      </h3>
                      <span className="fj-m" style={{ fontSize: 12.5, whiteSpace: 'nowrap' }}>
                        Luyện đề
                      </span>
                    </div>

                    <p className="fj-m" style={{ fontSize: 13, marginBottom: 16, minHeight: 38 }}>
                      {featuredExamStats.doingPaperName
                        ? `Đang làm dở ${featuredExamStats.doingPaperName} (${featuredExamStats.doingEarned}/${featuredExamStats.doingMax} điểm).`
                        : `Bộ gồm ${featuredExamStats.paperCount} đề thi trọn vẹn với ${featuredExamStats.totalProblems} bài chấm tự động chuẩn Themis.`}
                    </p>

                    {featuredExamStats.doingPaperName && featuredExamStats.doingMax > 0 && (
                      <div style={{ marginBottom: 16 }}>
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            fontSize: 12,
                            marginBottom: 6,
                          }}
                        >
                          <span className="fj-m">{featuredExamStats.doingPaperName}</span>
                          <b className="fj-mono fj-num">
                            {featuredExamStats.doingEarned}/{featuredExamStats.doingMax} điểm
                          </b>
                        </div>
                        <div className="fj-bar">
                          <i
                            style={{
                              width: `${Math.min(
                                100,
                                Math.round((featuredExamStats.doingEarned / featuredExamStats.doingMax) * 100)
                              )}%`,
                              background: '#D32F2F',
                            }}
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      borderTop: '1px solid #E4E4E7',
                      paddingTop: 12,
                      fontSize: 13,
                    }}
                  >
                    <span className="fj-m fj-num">
                      {featuredExamStats.paperCount} đề · {featuredExamStats.totalProblems} bài
                    </span>
                    <b style={{ color: '#D32F2F' }}>
                      {featuredExamStats.doingPaperName ? 'Làm tiếp' : 'Vào luyện đề'}{' '}
                      <span className="fj-arrow">→</span>
                    </b>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Lộ trình Khóa học 3 bậc (Nền tảng · Cơ bản · Nâng cao) */}
          {discoverCourseSummaries.length > 0 && (
            <div className="mt-7 pt-5 border-t border-[#E4E4E7]">
              <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3.5">
                <h3 className="text-[16.5px] font-bold text-[#18181B] m-0">
                  Lộ trình Khóa học 3 bậc (Nền tảng · Cơ bản · Nâng cao)
                </h3>
                <button
                  type="button"
                  onClick={() => onOpenSelfStudy?.()}
                  className="text-[13px] font-semibold text-[#D32F2F] hover:underline bg-transparent border-none p-0 cursor-pointer"
                >
                  Xem toàn bộ lộ trình →
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {discoverCourseSummaries.map((course) => (
                  <div
                    key={course.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => onOpenSelfStudy?.(course.id)}
                    onKeyDown={(e) => handleCardKeyDown(e, () => onOpenSelfStudy?.(course.id))}
                    className="fj-card-lift bg-[#FFFFFF] rounded-[8px] p-5 cursor-pointer flex flex-col justify-between"
                    style={{
                      border: course.isPendingApproval ? '1px solid #E07B00' : '1px solid #D4D4D8',
                    }}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <span className="inline-block px-2 py-0.5 rounded bg-[#F4F4F5] text-[#18181B] text-[11.5px] font-bold">
                          {course.levelLabel}
                        </span>
                        {course.isPendingApproval ? (
                          <span className="inline-block px-2 py-0.5 rounded bg-[#FFFBEB] text-[#B35F00] text-[12px] font-bold">
                            Chờ duyệt
                          </span>
                        ) : !course.requirePayment ? (
                          <span className="inline-block px-2 py-0.5 rounded bg-[#ECFDF5] text-[#1B8A4B] text-[12px] font-bold">
                            Miễn phí
                          </span>
                        ) : course.tuitionFee ? (
                          <span className="fj-mono text-[13.5px] font-bold text-[#D32F2F]">
                            {course.tuitionFee}
                          </span>
                        ) : null}
                      </div>

                      <h4 className="text-[17px] font-bold text-[#18181B] m-0 leading-snug">
                        {course.name}
                      </h4>
                      <p className="fj-m text-[13px] mt-1.5 mb-3 leading-relaxed">
                        {course.description ||
                          `Lộ trình ${course.stageCount} chặng, ${course.sessionCount} buổi và ${course.totalProblems} bài tập chuẩn Themis.`}
                      </p>

                      {course.outcomes.length > 0 && (
                        <ul className="list-none m-0 p-0 space-y-1.5 mb-4">
                          {course.outcomes.slice(0, 2).map((item, idx) => (
                            <li
                              key={idx}
                              className="flex items-start gap-2 text-[12.5px] text-[#18181B] leading-snug"
                            >
                              <Check
                                className="w-3.5 h-3.5 text-[#1B8A4B] shrink-0 mt-0.5"
                                aria-hidden="true"
                              />
                              <span>{item}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#E4E4E7] text-[13px]">
                      <span className="fj-m fj-num">
                        {course.stageCount} chặng · {course.sessionCount} buổi · {course.totalProblems} bài
                      </span>
                      <b style={{ color: course.isPendingApproval ? '#B35F00' : '#D32F2F' }}>
                        {course.isPendingApproval ? 'Đang chờ duyệt' : 'Xem chi tiết & Đăng ký'}{' '}
                        <span className="fj-arrow">→</span>
                      </b>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Bộ đề luyện thi khác chưa tham gia (hiện tách riêng để học sinh bấm xem & đăng ký ngay) */}
          {discoverExamSets.length > 0 && (
            <div className="mt-7 pt-5 border-t border-[#E4E4E7]">
              <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3.5">
                <h3 className="text-[16.5px] font-bold text-[#18181B] m-0">
                  Bộ đề luyện thi khác ({discoverExamSets.length})
                </h3>
                <button
                  type="button"
                  onClick={() => onOpenExamSets?.()}
                  className="text-[13px] font-semibold text-[#D32F2F] hover:underline bg-transparent border-none p-0 cursor-pointer"
                >
                  Xem tất cả bộ đề →
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {discoverExamSets.slice(0, 2).map(({ examSet, isPendingApproval, totalProblems, timeLimitMinutes }) => (
                  <div
                    key={examSet.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => onOpenExamSets?.(examSet.id)}
                    onKeyDown={(e) => handleCardKeyDown(e, () => onOpenExamSets?.(examSet.id))}
                    className="fj-card-lift bg-[#FFFFFF] rounded-[8px] p-5 cursor-pointer flex flex-col justify-between"
                    style={{
                      border: isPendingApproval ? '1px solid #E07B00' : '1px solid #D4D4D8',
                    }}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <span className="inline-block px-2 py-0.5 rounded bg-[#F4F4F5] text-[#18181B] text-[11.5px] font-bold">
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

                      <h4 className="text-[17px] font-bold text-[#18181B] m-0 leading-snug">
                        {examSet.name}
                      </h4>
                      <p className="fj-m text-[13px] mt-1.5 mb-3 leading-relaxed">
                        {examSet.description ||
                          `Trọn bộ ${examSet.papers.length} đề luyện thi trực tuyến, chấm tự động chuẩn trình chấm Themis.`}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#E4E4E7] text-[13px]">
                      <span className="fj-m fj-num">
                        {examSet.papers.length} đề
                        {timeLimitMinutes ? ` · ${timeLimitMinutes} phút/đề` : ''}
                        {totalProblems > 0 ? ` · ${totalProblems} bài` : ''}
                      </span>
                      <b style={{ color: isPendingApproval ? '#B35F00' : '#D32F2F' }}>
                        {isPendingApproval ? 'Đang chờ duyệt' : 'Xem chi tiết & Đăng ký'}{' '}
                        <span className="fj-arrow">→</span>
                      </b>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Dải Hai chương trình đào tạo độc lập tại FAMINH (Academic & Marketing Strip — Palette A) */}
      <section className="mt-9 bg-[#FFFFFF] border border-[#D4D4D8] border-t-2 border-t-[#18181B] rounded-[8px] overflow-hidden">
        <div className="px-5 py-5 sm:px-6 border-b border-[#E4E4E7]">
          <h2 className="text-[19px] sm:text-[20px] font-bold text-[#18181B] m-0">
            Hai chương trình đào tạo độc lập tại FAMINH
          </h2>
          <p className="text-[13.5px] text-[#52525B] mt-1 mb-0 leading-relaxed">
            Chọn hình thức học phù hợp nhất với mục tiêu và thời gian của học sinh — cả hai đều thực hành trực tiếp trên trình chấm chuẩn Themis.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[#E4E4E7]">
          {/* Cột 1: Chương trình 01 · Lớp học Gia sư */}
          <div className="p-5 sm:p-6 flex flex-col justify-between gap-5">
            <div>
              <div className="fj-mono text-[11.5px] font-bold tracking-wide text-[#18181B] uppercase">
                CHƯƠNG TRÌNH 01 · LỚP HỌC GIA SƯ
              </div>
              <h3 className="text-[17px] font-bold text-[#18181B] mt-1.5 mb-2 leading-snug">
                Dạy kèm trực tiếp 1-1 / Nhóm nhỏ
              </h3>
              <p className="text-[13.5px] text-[#52525B] m-0 mb-3.5 leading-relaxed">
                Thầy dạy trực tiếp theo năng lực và mục tiêu riêng của từng em, giao bài tập phân hóa, chữa tư duy sâu từng buổi và theo dõi tiến độ qua bảng xếp hạng lớp.
              </p>
              <ul className="list-none m-0 p-0 space-y-1.5">
                {[
                  'Giáo án cá nhân hóa theo sức học từng em',
                  'Chữa bài & sửa lỗi tư duy trực tiếp cùng thầy',
                  'Quản lý bài tập và xếp hạng riêng theo lớp',
                ].map((bullet) => (
                  <li
                    key={bullet}
                    className="flex items-start gap-2 text-[13px] text-[#18181B] leading-snug"
                  >
                    <Check
                      className="w-3.5 h-3.5 text-[#1B8A4B] shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span>{bullet}</span>
                  </li>
                ))}
              </ul>
            </div>
            <button
              type="button"
              onClick={() => onOpenJoinCodeModal?.()}
              className="self-start text-[13.5px] font-semibold text-[#D32F2F] hover:text-[#B71C1C] hover:underline bg-transparent border-none p-0 cursor-pointer"
            >
              Nhập mã vào lớp gia sư →
            </button>
          </div>

          {/* Cột 2: Chương trình 02 · Khóa học trực tuyến */}
          <div className="p-5 sm:p-6 flex flex-col justify-between gap-5">
            <div>
              <div className="fj-mono text-[11.5px] font-bold tracking-wide text-[#D32F2F] uppercase">
                CHƯƠNG TRÌNH 02 · KHÓA HỌC TRỰC TUYẾN
              </div>
              <h3 className="text-[17px] font-bold text-[#18181B] mt-1.5 mb-2 leading-snug">
                Tự học bài bản theo 3 bậc: Nền tảng · Cơ bản · Nâng cao
              </h3>
              <p className="text-[13.5px] text-[#52525B] m-0 mb-3.5 leading-relaxed">
                Lộ trình quay sẵn chuẩn học thuật theo từng chặng: xem video ngắn, làm câu hỏi đoán output kiểm tra hiểu, giải bài tập có gợi ý 3 bậc và kiểm tra đầu ra.
              </p>
              <ul className="list-none m-0 p-0 space-y-1.5">
                {[
                  '3 bậc học rõ ràng: Nền tảng → Cơ bản → Nâng cao',
                  'Chủ động học mọi lúc, gợi ý thuật toán 3 bậc',
                  'Gửi báo cáo tiến độ hằng tuần qua Zalo phụ huynh',
                ].map((bullet) => (
                  <li
                    key={bullet}
                    className="flex items-start gap-2 text-[13px] text-[#18181B] leading-snug"
                  >
                    <Check
                      className="w-3.5 h-3.5 text-[#1B8A4B] shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span>{bullet}</span>
                  </li>
                ))}
              </ul>
            </div>
            <button
              type="button"
              onClick={() => onOpenSelfStudy?.()}
              className="self-start text-[13.5px] font-semibold text-[#D32F2F] hover:text-[#B71C1C] hover:underline bg-transparent border-none p-0 cursor-pointer"
            >
              Khám phá lộ trình 3 bậc khóa học →
            </button>
          </div>
        </div>

        {/* Chân dải: Quyền lợi chung + Lối tắt Phòng luyện đề Themis */}
        <div className="bg-[#FAFAFA] border-t border-[#E4E4E7] px-5 py-3 sm:px-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-[12.5px] text-[#52525B]">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
            <span className="inline-flex items-center gap-1.5 font-medium text-[#18181B]">
              <Check className="w-3.5 h-3.5 text-[#1B8A4B] shrink-0" aria-hidden="true" />
              <span>Chấm tự động chuẩn Themis (C++/Python)</span>
            </span>
            <span className="inline-flex items-center gap-1.5 font-medium text-[#18181B]">
              <Check className="w-3.5 h-3.5 text-[#1B8A4B] shrink-0" aria-hidden="true" />
              <span>Bộ đề HSG cấp Huyện/Tỉnh bấm giờ</span>
            </span>
          </div>
          <button
            type="button"
            onClick={() => onOpenExamSets?.()}
            className="text-[13px] font-semibold text-[#D32F2F] hover:text-[#B71C1C] hover:underline bg-transparent border-none p-0 cursor-pointer whitespace-nowrap"
          >
            Vào phòng Luyện đề Themis →
          </button>
        </div>
      </section>

      {/* Bộ đếm ngược kỳ thi */}
      {visibleExams.length > 0 && (
        <div style={{ marginTop: 36, maxWidth: 680 }}>
          <h2 style={{ fontSize: 20, margin: '0 0 16px' }}>Đếm ngược kỳ thi</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {visibleExams.map((exam) => (
              <ExamCountdownCard key={exam.id} exam={exam} nowMs={nowMs} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
