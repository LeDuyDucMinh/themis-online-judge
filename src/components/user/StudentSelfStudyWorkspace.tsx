import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useJudge } from '../../context/JudgeContext';
import { useUnifiedFeatures } from '../../context/UnifiedFeatureContext';
import type { CourseSummary, SelfStudyPackage } from '../../types/unified';
import { StudentSelfStudyPractice } from './StudentSelfStudyPractice';
import { PaymentQrCard, buildTransferNote } from '../common/PaymentQrCard';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  KeyRound,
  Lock,
  Menu,
  Play,
  Pause,
  Plus,
  ExternalLink,
} from 'lucide-react';

type SelfStudyScreen =
  | { kind: 'roadmap' }
  | { kind: 'join' }
  | { kind: 'session0' }
  | { kind: 'session'; sessionId: string }
  | { kind: 'practice'; sessionId: string; problemId: string }
  | { kind: 'stage_complete'; stageIndex: number }
  | { kind: 'ask'; returnSessionId?: string; returnProblemId?: string }
  | { kind: 'pause' }
  | { kind: 'final_exam' }
  | { kind: 'final_exam_result' };

interface StudentSelfStudyWorkspaceProps {
  selectedCourseId?: string | null;
  onSelectCourse?: (courseId: string | null) => void;
  onBackToHome?: () => void;
  onOpenJoinCodeModal?: () => void;
}

const DEFAULT_FALLBACK_OUTCOMES = [
  'Nắm vững kiến thức cốt lõi theo lộ trình từng chặng và từng buổi học rõ ràng',
  'Thực hành lập trình và chấm tự động trực tiếp chuẩn trình chấm Themis',
  'Có hệ thống gợi ý 3 bậc và hỗ trợ giải đáp 1-1 từ giáo viên khi gặp bài khó',
];

const COURSE_ROADMAP_TIERS: Array<{
  key: string;
  num: string;
  label: string;
  match: RegExp;
  fallbackSubtitle: string;
}> = [
  {
    key: 'nen_tang',
    num: '01',
    label: 'NỀN TẢNG',
    match: /nền\s*tảng|mức\s*1|nhập\s*môn|khởi\s*động/i,
    fallbackSubtitle: 'Nhập môn C++ & Tư duy lập trình',
  },
  {
    key: 'co_ban',
    num: '02',
    label: 'CƠ BẢN',
    match: /cơ\s*bản|mảng|xâu/i,
    fallbackSubtitle: 'Mảng, Xâu & Kỹ thuật lập trình',
  },
  {
    key: 'nang_cao',
    num: '03',
    label: 'NÂNG CAO',
    match: /nâng\s*cao|mức\s*2|thuật\s*toán|hsg/i,
    fallbackSubtitle: 'Thuật toán & Luyện thi HSG',
  },
];

export const StudentSelfStudyWorkspace: React.FC<StudentSelfStudyWorkspaceProps> = ({
  selectedCourseId,
  onSelectCourse,
  onOpenJoinCodeModal,
}) => {
  const { openConfirmModal, showToast } = useJudge();
  const {
    selfStudyPackages,
    courseSummaries,
    enrolledPackageIds,
    pendingPackageIds,
    leaveCourse,
    setActiveCourseId,
  } = useUnifiedFeatures();

  const selectedPkg = useMemo(
    () => (selectedCourseId ? selfStudyPackages.find((p) => p.id === selectedCourseId) || null : null),
    [selectedCourseId, selfStudyPackages]
  );

  // Ánh xạ 3 bậc chuẩn (Nền tảng · Cơ bản · Nâng cao) với danh sách khóa học hiện có
  const tierNodes = useMemo(() => {
    const usedIds = new Set<string>();
    const firstPass = COURSE_ROADMAP_TIERS.map((tier) => {
      const matched =
        courseSummaries.find(
          (c) =>
            !usedIds.has(c.id) &&
            (tier.match.test(c.levelLabel) || tier.match.test(c.name))
        ) || null;
      if (matched) usedIds.add(matched.id);
      return { tier, course: matched as CourseSummary | null };
    });

    // Fallback theo vị trí nếu giáo viên đặt tên bậc tùy chỉnh khác
    const remaining = courseSummaries.filter((c) => !usedIds.has(c.id));
    let remIdx = 0;
    return firstPass.map((item) => {
      if (item.course) return item;
      const fallbackCourse = remaining[remIdx++] || null;
      return { ...item, course: fallbackCourse };
    });
  }, [courseSummaries]);

  // VIEW 2: CHI TIẾT 1 KHÓA HỌC (Độc lập 100% với Lớp gia sư)
  if (selectedPkg) {
    const isEnrolledInCourse = enrolledPackageIds.includes(selectedPkg.id);
    const isPendingInCourse =
      !isEnrolledInCourse &&
      (pendingPackageIds.includes(selectedPkg.id) ||
        selectedPkg.pendingTransfers.some((t) => Boolean(t.isCurrentLocalStudent)));

    return (
      <StudentCourseDetailWorkspace
        key={selectedPkg.id}
        pkg={selectedPkg}
        isEnrolledInCourse={isEnrolledInCourse}
        isPendingInCourse={isPendingInCourse}
        onBackToCourseList={() => onSelectCourse?.(null)}
        onOpenJoinCodeModal={onOpenJoinCodeModal}
      />
    );
  }

  // VIEW 1: DANH SÁCH KHÓA HỌC
  const enrolledSummaries = courseSummaries.filter((c) => c.isEnrolled);
  const otherSummaries = courseSummaries.filter((c) => !c.isEnrolled);

  const handleOpenCourse = (courseId: string) => {
    setActiveCourseId(courseId);
    onSelectCourse?.(courseId);
  };

  const handleLeaveCourse = (e: React.MouseEvent, courseId: string, courseName: string) => {
    e.stopPropagation();
    openConfirmModal({
      title: 'Rời khỏi khóa học',
      message: `Em có chắc muốn rời khỏi "${courseName}"? Em có thể nhập lại mã khóa học nếu muốn vào lại sau.`,
      confirmLabel: 'Xác nhận rời khóa',
      onConfirm: () => {
        leaveCourse(courseId);
        showToast('Đã rời khóa học', `Đã gỡ "${courseName}" khỏi danh sách đang học.`, 'info');
      },
    });
  };

  return (
    <main key="courses-catalog" className="fj-w fj-view-enter" style={{ paddingTop: 32, paddingBottom: 64 }}>
      <div className="flex flex-wrap justify-between items-end gap-4 mb-6">
        <div>
          <h1 style={{ fontSize: 36, lineHeight: 1.2, margin: 0 }}>Khóa học</h1>
          <p className="fj-m text-[14.5px] mt-2 mb-0">
            Mỗi khóa học có lộ trình chặng, video bài giảng, câu hỏi đoán output và bài tập code có gợi ý từng bậc.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onOpenJoinCodeModal?.()}
          className="fj-btn"
          style={{ padding: '10px 18px', fontSize: 14 }}
        >
          <Plus style={{ width: 16, height: 16 }} aria-hidden="true" />
          <span>Nhập mã khóa học</span>
        </button>
      </div>

      {/* Thanh Lộ trình Khóa học 3 bậc tại FAMINH (thuần Khóa học: Nền tảng → Cơ bản → Nâng cao) */}
      <section className="mb-7 bg-[#FFFFFF] border border-[#D4D4D8] border-t-2 border-t-[#18181B] rounded-[8px] p-4 sm:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
          <h2 className="text-[15.5px] font-bold text-[#18181B] m-0">
            Lộ trình Khóa học 3 bậc tại FAMINH
          </h2>
          <span className="text-[12.5px] text-[#52525B]">
            Từ nhập môn con số 0 đến luyện thi HSG — chọn từng bậc để xem thông tin hoặc tiếp tục học
          </span>
        </div>

        <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2.5">
          {tierNodes.map(({ tier, course }, idx) => (
            <React.Fragment key={tier.key}>
              <button
                type="button"
                disabled={!course}
                onClick={() => course && handleOpenCourse(course.id)}
                className={`flex-1 min-w-0 text-left rounded-[6px] px-3.5 py-2.5 border transition-colors ${
                  course
                    ? 'bg-[#FAFAFA] hover:bg-[#FEF2F2] border-[#E4E4E7] hover:border-[#D32F2F] cursor-pointer'
                    : 'bg-[#FAFAFA] border-[#E4E4E7] opacity-75 cursor-default'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span
                    className={`fj-mono text-[11.5px] font-bold ${
                      course?.isEnrolled ? 'text-[#D32F2F]' : 'text-[#52525B]'
                    }`}
                  >
                    {tier.num} · {tier.label}
                  </span>
                  {course ? (
                    course.isEnrolled ? (
                      <span className="px-1.5 py-0.5 rounded bg-[#FEF2F2] text-[#D32F2F] text-[10.5px] font-bold whitespace-nowrap">
                        Đang học
                      </span>
                    ) : course.isPendingApproval ? (
                      <span className="px-1.5 py-0.5 rounded bg-[#FFFBEB] text-[#B35F00] text-[10.5px] font-bold whitespace-nowrap">
                        Chờ duyệt
                      </span>
                    ) : (
                      <span className="px-1.5 py-0.5 rounded bg-[#E4E4E7] text-[#52525B] text-[10.5px] font-semibold whitespace-nowrap">
                        Chưa mở
                      </span>
                    )
                  ) : (
                    <span className="px-1.5 py-0.5 rounded bg-[#E4E4E7] text-[#52525B] text-[10.5px] font-semibold whitespace-nowrap">
                      Sắp mở
                    </span>
                  )}
                </div>
                <div className="text-[13.5px] font-bold text-[#18181B] truncate">
                  {course ? course.shortName : tier.fallbackSubtitle}
                </div>
              </button>
              {idx < tierNodes.length - 1 && (
                <ChevronRight
                  className="hidden md:block w-4 h-4 text-[#71717A] shrink-0"
                  aria-hidden="true"
                />
              )}
            </React.Fragment>
          ))}
        </div>
      </section>

      {/* Các khóa học đang tham gia */}
      <div style={{ borderTop: '2px solid #18181B', paddingTop: 20 }}>
        <h2 style={{ fontSize: 20, margin: '0 0 16px' }}>
          Các khóa học đang tham gia ({enrolledSummaries.length})
        </h2>

        {enrolledSummaries.length === 0 ? (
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
              Em chưa tham gia khóa học nào
            </h3>
            <p className="fj-m" style={{ fontSize: 14, maxWidth: 460, margin: '0 auto 20px' }}>
              Nhận mã khóa học 6 ký tự từ giáo viên rồi bấm nút bên dưới để mở lộ trình học.
            </p>
            <button type="button" onClick={() => onOpenJoinCodeModal?.()} className="fj-btn">
              <KeyRound style={{ width: 16, height: 16 }} aria-hidden="true" />
              <span>Nhập mã khóa học</span>
            </button>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 20 }}>
            {enrolledSummaries.map((course) => (
              <div
                key={course.id}
                role="button"
                tabIndex={0}
                onClick={() => handleOpenCourse(course.id)}
                onKeyDown={(e) => {
                  if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    handleOpenCourse(course.id);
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
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="inline-block px-2 py-0.5 rounded bg-[#FEF2F2] text-[#D32F2F] text-[11.5px] font-bold">
                      {course.levelLabel}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => handleLeaveCourse(e, course.id, course.shortName)}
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
                    >
                      Rời khóa
                    </button>
                  </div>

                  <h3 style={{ fontSize: 18, fontWeight: 700, margin: '0 0 8px' }}>{course.name}</h3>

                  <p className="fj-m" style={{ fontSize: 13, marginBottom: 16, minHeight: 38 }}>
                    {course.activeSessionLabel && course.activeSessionTitle
                      ? `Đang học: ${course.activeSessionLabel} — ${course.activeSessionTitle}`
                      : course.description || `${course.stageCount} chặng lộ trình, sẵn sàng bắt đầu.`}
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
                    Vào học <span className="fj-arrow">→</span>
                  </b>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Các khóa học khác chưa tham gia (hiển thị chuẩn đầu ra + bấm xem Đề cương & Đăng ký) */}
      {otherSummaries.length > 0 && (
        <div style={{ borderTop: '2px solid #18181B', paddingTop: 20, marginTop: 36 }}>
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
            <h2 style={{ fontSize: 20, margin: 0 }}>
              Khóa học khác ({otherSummaries.length})
            </h2>
            <span className="fj-m" style={{ fontSize: 13 }}>
              Chọn khóa học để xem chuẩn đầu ra, học phí và đăng ký
            </span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 20 }}>
            {otherSummaries.map((course) => (
              <div
                key={course.id}
                role="button"
                tabIndex={0}
                onClick={() => handleOpenCourse(course.id)}
                onKeyDown={(e) => {
                  if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    handleOpenCourse(course.id);
                  }
                }}
                className="fj-card-lift"
                style={{
                  background: '#FFFFFF',
                  border: course.isPendingApproval ? '1px solid #E07B00' : '1px solid #D4D4D8',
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

                  <h3 style={{ fontSize: 18, fontWeight: 700, margin: '0 0 6px' }}>{course.name}</h3>

                  {course.targetAudience && (
                    <p className="text-[12.5px] text-[#52525B] m-0 mb-2.5 leading-snug">
                      <b className="text-[#18181B] font-semibold">Phù hợp:</b> {course.targetAudience}
                    </p>
                  )}

                  {course.outcomes.length > 0 ? (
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
                  ) : (
                    <p className="fj-m" style={{ fontSize: 13, marginBottom: 16, minHeight: 38 }}>
                      {course.description ||
                        `Khóa học gồm ${course.stageCount} chặng, ${course.sessionCount} buổi và ${course.totalProblems} bài tập.`}
                    </p>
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
                    {course.stageCount} chặng · {course.sessionCount} buổi · {course.totalProblems} bài ·{' '}
                    {course.totalVideos} video
                  </span>
                  {course.isPendingApproval ? (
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
    </main>
  );
};

// ================================================================
// VIEW 2: KHÔNG GIAN CHI TIẾT 1 KHÓA HỌC
// ================================================================
interface StudentCourseDetailWorkspaceProps {
  pkg: SelfStudyPackage;
  isEnrolledInCourse: boolean;
  isPendingInCourse: boolean;
  onBackToCourseList: () => void;
  onOpenJoinCodeModal?: () => void;
}

const StudentCourseDetailWorkspace: React.FC<StudentCourseDetailWorkspaceProps> = ({
  pkg,
  isEnrolledInCourse,
  isPendingInCourse,
  onBackToCourseList,
  onOpenJoinCodeModal,
}) => {
  const { currentStudent, setIsChangeNameModalOpen, showToast } = useJudge();
  const {
    paymentConfig,
    studentEnrollment,
    enrollSelfStudy,
    submitCourseTransferRequest,
    cancelCourseTransferRequest,
    setStudentDeviceType,
    toggleSession0Step,
    markSessionVideoWatched,
    answerPredictOutput,
    submitSelfStudyQuestion,
    submitPauseRequest,
    updateFinalExamProblemStatus,
    submitFinalExam,
    resetFinalExam,
  } = useUnifiedFeatures();

  const [screen, setScreen] = useState<SelfStudyScreen>(() =>
    isEnrolledInCourse ? { kind: 'roadmap' } : { kind: 'join' }
  );

  // Khi giáo viên duyệt xong, tự mở màn lộ trình học
  useEffect(() => {
    if (isEnrolledInCourse && screen.kind === 'join') {
      setScreen({ kind: 'roadmap' });
    }
  }, [isEnrolledInCourse, screen.kind]);

  // Mở sẵn chặng đang học trên sidebar cây chặng
  const [expandedStageIds, setExpandedStageIds] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    pkg.stages.forEach((st) => {
      if (st.status === 'in_progress') initial[st.id] = true;
    });
    return initial;
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // State màn Chuyển khoản & Chờ duyệt (chỉ dùng khi !isEnrolledInCourse)
  const suggestedNote = useMemo(
    () => buildTransferNote(currentStudent?.fullName || 'HOC SINH', pkg.codePrefix || pkg.joinCode),
    [currentStudent?.fullName, pkg.codePrefix, pkg.joinCode]
  );
  const [studentNameInput, setStudentNameInput] = useState(currentStudent?.fullName || '');
  const [parentZalo, setParentZalo] = useState(studentEnrollment.parentZalo || '');
  const [transferNoteInput, setTransferNoteInput] = useState(suggestedNote);
  const [parentConsent, setParentConsent] = useState(true);
  const [showDirectCodeBox, setShowDirectCodeBox] = useState(false);
  const [joinCode, setJoinCode] = useState('');

  useEffect(() => {
    setTransferNoteInput(suggestedNote);
  }, [suggestedNote]);

  // State màn Buổi học
  const [activePredictIdx, setActivePredictIdx] = useState(0);
  const [predictInput, setPredictInput] = useState('');
  const [predictFeedback, setPredictFeedback] = useState<{ correct: boolean; text: string } | null>(
    null
  );
  const [isPlayingVideo, setIsPlayingVideo] = useState(false);

  // Ref cuộn tới đúng bước trong buổi học
  const videoSectionRef = useRef<HTMLDivElement | null>(null);
  const predictSectionRef = useRef<HTMLDivElement | null>(null);
  const problemsSectionRef = useRef<HTMLDivElement | null>(null);

  // State màn Hỏi thầy
  const [askCode, setAskCode] = useState('');
  const [askTried, setAskTried] = useState('');
  const [askSource, setAskSource] = useState('');
  const [askPrivate, setAskPrivate] = useState(true);

  // State màn Xin bảo lưu
  const [pauseFrom, setPauseFrom] = useState('07/12/2026');
  const [pauseTo, setPauseTo] = useState('13/12/2026');
  const [pauseReason, setPauseReason] = useState('');

  // Đồng hồ Kiểm tra cuối mức
  const [examSecondsLeft, setExamSecondsLeft] = useState(pkg.finalExam.remainingSeconds);

  useEffect(() => {
    if (screen.kind !== 'final_exam' || pkg.finalExam.isSubmitted) return;
    const t = setInterval(() => {
      setExamSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(t);
  }, [screen.kind, pkg.finalExam.isSubmitted]);

  const activeSessionIdInScreen = screen.kind === 'session' ? screen.sessionId : null;
  useEffect(() => {
    setIsPlayingVideo(false);
    setActivePredictIdx(0);
    setPredictInput('');
    setPredictFeedback(null);
  }, [activeSessionIdInScreen]);

  const allSessions = useMemo(() => pkg.stages.flatMap((st) => st.sessions), [pkg.stages]);
  const activeSession = useMemo(
    () => allSessions.find((s) => s.status === 'in_progress') || allSessions[0] || null,
    [allSessions]
  );

  // Thống kê động 100% — khớp hoàn toàn với StudentClassList.tsx
  const progressStats = useMemo(() => {
    const hasSession0 = pkg.session0Steps.length > 0;
    const doneSession0Steps = pkg.session0Steps.filter((s) => s.done).length;
    const session0Done = hasSession0 && doneSession0Steps === pkg.session0Steps.length;
    const totalSessions = Math.max(1, allSessions.length + (hasSession0 ? 1 : 0));
    const doneSessions = Math.min(
      totalSessions,
      (session0Done ? 1 : 0) + allSessions.filter((s) => s.status === 'done').length
    );
    const pct = Math.round((doneSessions / totalSessions) * 100);
    const allProblems = allSessions.flatMap((s) => s.problems);
    const acProblems = allProblems.filter((p) => p.status === 'ac').length;
    const activeStage =
      pkg.stages.find((st) => st.status === 'in_progress') ||
      pkg.stages.find((st) => st.isUnlocked) ||
      pkg.stages[0];
    return {
      hasSession0,
      doneSession0Steps,
      session0Done,
      totalSessions,
      doneSessions,
      pct,
      totalProblems: allProblems.length,
      acProblems,
      activeStage,
    };
  }, [pkg, allSessions]);

  const examCanOpen = pkg.finalExam.isUnlocked || pkg.finalExam.isSubmitted;

  const openSession = (sessionId: string) => {
    const targetStage = pkg.stages.find((st) => st.sessions.some((ss) => ss.id === sessionId));
    if (targetStage) {
      setExpandedStageIds((prev) => ({ ...prev, [targetStage.id]: true }));
    }
    setScreen({ kind: 'session', sessionId });
    setMobileMenuOpen(false);
  };

  const navigateAndCloseMobile = (next: SelfStudyScreen) => {
    setScreen(next);
    setMobileMenuOpen(false);
  };

  const toggleStageExpanded = (stageId: string) => {
    setExpandedStageIds((prev) => ({ ...prev, [stageId]: !prev[stageId] }));
  };

  // Chế độ làm bài toàn màn hình tập trung (có thanh chuyển nhanh các bài cùng buổi)
  if (isEnrolledInCourse && screen.kind === 'practice') {
    const sess = allSessions.find((s) => s.id === screen.sessionId) || activeSession;
    const prob = sess ? sess.problems.find((p) => p.id === screen.problemId) || sess.problems[0] : null;
    if (!sess || !prob) return null;

    const currentStage = pkg.stages.find((st) => st.index === sess.stageIndex);
    const stageSessions = currentStage?.sessions || [];
    const sessIdxInStage = stageSessions.findIndex((s) => s.id === sess.id);
    const nextUnlockedSession = stageSessions
      .slice(sessIdxInStage + 1)
      .find((s) => s.status !== 'locked');
    const stageCompleted =
      stageSessions.length > 0 && stageSessions.every((s) => s.status === 'done');

    const nextStepLabel = nextUnlockedSession
      ? `Sang Buổi ${nextUnlockedSession.sessionIndex}`
      : stageCompleted
        ? `Xem tổng kết Chặng ${sess.stageIndex}`
        : 'Quay lại buổi học';

    const handleNextStepAfterSession = () => {
      if (nextUnlockedSession) {
        openSession(nextUnlockedSession.id);
      } else if (stageCompleted) {
        setScreen({ kind: 'stage_complete', stageIndex: sess.stageIndex });
      } else {
        openSession(sess.id);
      }
    };

    return (
      <StudentSelfStudyPractice
        pkg={pkg}
        session={sess}
        problem={prob}
        onSelectProblem={(nextProblemId) =>
          setScreen({ kind: 'practice', sessionId: sess.id, problemId: nextProblemId })
        }
        onBackToSession={() => openSession(sess.id)}
        onBackToRoadmap={() => setScreen({ kind: 'roadmap' })}
        onOpenAskTeacher={(codeStr, src) => {
          setAskCode(codeStr);
          setAskSource(src);
          setScreen({
            kind: 'ask',
            returnSessionId: sess.id,
            returnProblemId: prob.id,
          });
        }}
        onOpenNextStepAfterSession={handleNextStepAfterSession}
        nextStepLabelAfterSession={nextStepLabel}
      />
    );
  }

  // ================================================================
  // CỔNG ĐĂNG KÝ & TRANG ĐỀ CƯƠNG HỌC THUẬT CHUYỂN ĐỔI CAO (!isEnrolledInCourse)
  // Bố cục 2 cột desktop cho cả khóa thu phí lẫn miễn phí
  // ================================================================
  if (!isEnrolledInCourse) {
    const isPaidCourse = pkg.requirePayment !== false;
    const myPendingTransfer =
      pkg.pendingTransfers.find((t) => Boolean(t.isCurrentLocalStudent)) || null;
    const isPending = isPendingInCourse || Boolean(myPendingTransfer);
    const displayOutcomes =
      Array.isArray(pkg.outcomes) && pkg.outcomes.length > 0
        ? pkg.outcomes
        : DEFAULT_FALLBACK_OUTCOMES;

    const handleSubmitTransfer = (e: React.FormEvent) => {
      e.preventDefault();
      const res = submitCourseTransferRequest(pkg.id, {
        studentName: studentNameInput || currentStudent?.fullName || 'Học sinh',
        parentZalo,
        parentConsent: isPaidCourse ? parentConsent : true,
        transferNote: isPaidCourse ? transferNoteInput || suggestedNote : 'Miễn phí · Yêu cầu tham gia',
      });
      if (!res.success) {
        showToast('Chưa thể gửi yêu cầu', res.message, 'warning');
        return;
      }
      showToast(
        isPaidCourse ? 'Đã gửi xác nhận chuyển khoản' : 'Đã gửi yêu cầu tham gia',
        res.message,
        'success'
      );
    };

    const handleDirectCodeEnroll = (e: React.FormEvent) => {
      e.preventDefault();
      const clean = joinCode.trim().toUpperCase();
      if (clean !== pkg.joinCode.toUpperCase()) {
        showToast(
          'Mã không khớp khóa học này',
          'Kiểm tra lại mã 6 ký tự do giáo viên cấp hoặc gửi yêu cầu duyệt ở trên.',
          'warning'
        );
        return;
      }
      const res = enrollSelfStudy(
        clean,
        parentZalo.trim() || 'Chưa cập nhật',
        true
      );
      if (!res.success) {
        showToast('Chưa thể kích hoạt', res.message, 'warning');
        return;
      }
      showToast('Đã mở khóa học', res.message, 'success');
      setScreen({ kind: 'roadmap' });
    };

    return (
      <main key={`course-gate-${pkg.id}`} className="fj-w fj-view-enter" style={{ paddingTop: 28, paddingBottom: 64 }}>
        <button
          type="button"
          onClick={onBackToCourseList}
          className="fj-link-quiet inline-flex items-center gap-1.5 text-[14px] p-0 mb-5 focus-visible:outline-2 focus-visible:outline-offset-2 active:translate-y-px"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Tất cả khóa học</span>
        </button>

        {/* Header khóa học */}
        <div style={{ borderBottom: '2px solid #18181B', paddingBottom: 20, marginBottom: 28 }}>
          <div className="flex flex-wrap items-baseline justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5 mb-2">
                <span className="fj-pill fj-pill-neutral">{pkg.levelLabel}</span>
                {!isPaidCourse && <span className="fj-pill fj-pill-green">Miễn phí</span>}
                {isPending && (
                  <span className="fj-pill fj-pill-amber inline-flex items-center gap-1">
                    <Clock className="w-3 h-3" aria-hidden="true" />
                    <span>Đang chờ giáo viên duyệt</span>
                  </span>
                )}
              </div>
              <h1 style={{ fontSize: 32, lineHeight: 1.2, margin: 0 }}>{pkg.name}</h1>
              <p className="fj-m text-[14.5px] mt-2 mb-0 max-w-[700px] leading-relaxed">
                {pkg.description ||
                  `Lộ trình ${pkg.stages.length} chặng, ${allSessions.length} buổi học kèm bài tập chấm chuẩn Themis và gợi ý từng bậc.`}
              </p>
            </div>

            {isPaidCourse && pkg.tuitionFee && (
              <div className="text-left sm:text-right shrink-0">
                <div className="text-[12.5px] fj-text-muted">Học phí khóa học</div>
                <div className="fj-mono text-[26px] font-bold text-[#D32F2F] leading-tight mt-0.5">
                  {pkg.tuitionFee}
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[13.5px] fj-text-muted mt-4">
            <span>
              <b className="fj-mono fj-text-ink">{pkg.stages.length}</b> chặng lộ trình
            </span>
            <span>·</span>
            <span>
              <b className="fj-mono fj-text-ink">{allSessions.length}</b> buổi học chi tiết
            </span>
            <span>·</span>
            <span>
              <b className="fj-mono fj-text-ink">{progressStats.totalProblems}</b> bài tập thực hành
            </span>
            {(pkg.finalExam?.problems?.length || 0) > 0 && (
              <>
                <span>·</span>
                <span>
                  <b className="fj-mono fj-text-ink">{pkg.finalExam.problems.length}</b> bài kiểm tra cuối khóa
                </span>
              </>
            )}
          </div>
        </div>

        {/* Nội dung chính 2 cột: Trái (Chuẩn đầu ra + QR nếu thu phí) | Phải (Form Đăng ký sticky + Hộp phân biệt Gia sư) */}
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_410px] gap-8 lg:gap-10 items-start">
          {/* CỘT TRÁI: CHUẨN ĐẦU RA & THANH TOÁN (ẩn chi tiết chặng/buổi trước khi duyệt) */}
          <div className="space-y-8 min-w-0">
            {/* Phần 1: Chuẩn đầu ra & Giá trị học thuật */}
            <section className="bg-[#FFFFFF] border border-[#D4D4D8] rounded-[8px] p-5 sm:p-6 space-y-4">
              {pkg.targetAudience && (
                <div className="bg-[#FAFAFA] border border-[#E4E4E7] rounded-[6px] px-3.5 py-2.5 text-[13.5px] text-[#18181B] leading-relaxed">
                  <b className="text-[#D32F2F]">Phù hợp cho:</b> {pkg.targetAudience}
                </div>
              )}

              <div>
                <h2 className="text-[19px] font-bold text-[#18181B] m-0">
                  Học xong khóa học, học sinh đạt được gì?
                </h2>
                <p className="text-[13px] text-[#52525B] mt-1 mb-0">
                  Chuẩn đầu ra thực hành đo lường được qua hệ thống chấm tự động chuẩn Themis.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {displayOutcomes.map((item, idx) => (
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

              {(pkg.tutorSupportLabel || pkg.officeHoursText) && (
                <div className="pt-3.5 border-t border-[#E4E4E7] space-y-1 text-[13px] text-[#52525B]">
                  {pkg.tutorSupportLabel && (
                    <div className="text-[#18181B] font-medium">
                      <span className="text-[#1B8A4B] font-bold">Đồng hành:</span> {pkg.tutorSupportLabel}
                    </div>
                  )}
                  {pkg.officeHoursText && (
                    <div>Khung giờ giáo viên giải đáp trực tiếp: {pkg.officeHoursText}</div>
                  )}
                </div>
              )}
            </section>

            {/* Phần 2: CHỈ HIỆN KHI KHÓA ĐANG GẮN ẢNH STK */}
            {isPaidCourse && (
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
                  tuitionFee={pkg.tuitionFee}
                />

                {(paymentConfig.note || pkg.refundPolicy) && (
                  <div className="text-[13px] fj-text-muted space-y-1 leading-relaxed">
                    {paymentConfig.note && <p className="m-0">{paymentConfig.note}</p>}
                    {pkg.refundPolicy && <p className="m-0">Chính sách hoàn phí: {pkg.refundPolicy}</p>}
                  </div>
                )}
              </section>
            )}
          </div>

          {/* CỘT PHẢI (STICKY): GỬI YÊU CẦU / TRẠNG THÁI CHỜ DUYỆT + HỘP KẾT NỐI LỚP GIA SƯ */}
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
                  {isPaidCourse
                    ? `Em đã gửi xác nhận chuyển khoản cho khóa học ${pkg.shortName}. Sau khi kiểm tra sao kê, giáo viên sẽ duyệt và mở toàn bộ bài học ngay tại tài khoản này.`
                    : `Em đã gửi yêu cầu tham gia khóa học miễn phí ${pkg.shortName}. Giáo viên sẽ duyệt và mở lộ trình học ngay tại tài khoản này.`}
                </p>

                {myPendingTransfer && (
                  <div className="p-3.5 rounded-[8px] bg-[#FAFAFA] border border-[#E4E4E7] space-y-1.5 text-[13.5px]">
                    <div className="flex justify-between gap-2">
                      <span className="fj-text-muted">Học sinh:</span>
                      <b className="fj-text-ink">{myPendingTransfer.studentName}</b>
                    </div>
                    {myPendingTransfer.parentZalo && (
                      <div className="flex justify-between gap-2">
                        <span className="fj-text-muted">Zalo phụ huynh:</span>
                        <b className="fj-mono fj-text-ink">{myPendingTransfer.parentZalo}</b>
                      </div>
                    )}
                    <div className="flex justify-between gap-2">
                      <span className="fj-text-muted">{isPaidCourse ? 'Nội dung CK:' : 'Ghi chú:'}</span>
                      <b className="fj-mono fj-text-ink">{myPendingTransfer.transferNote}</b>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="fj-text-muted">Thời điểm gửi:</span>
                      <span className="fj-text-muted">{myPendingTransfer.receivedAtLabel}</span>
                    </div>
                  </div>
                )}

                <div className="pt-2 border-t border-[#E4E4E7] flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={onBackToCourseList}
                    className="fj-b2"
                    style={{ padding: '8px 14px', fontSize: 13.5 }}
                  >
                    Quay lại danh sách
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      cancelCourseTransferRequest(pkg.id);
                      showToast(
                        'Đã hủy yêu cầu chờ duyệt',
                        'Em có thể chỉnh sửa lại thông tin và gửi duyệt lại.',
                        'info'
                      );
                    }}
                    className="text-[13px] fj-text-muted hover:text-[#D32F2F] bg-transparent border-none cursor-pointer underline underline-offset-2 p-0"
                  >
                    Hủy yêu cầu để sửa lại
                  </button>
                </div>
              </div>
            ) : (
              <form
                onSubmit={handleSubmitTransfer}
                className="p-6 rounded-[8px] bg-[#FFFFFF] border border-[#D4D4D8] border-t-2 border-t-[#18181B] space-y-4"
              >
                <div>
                  <h2 className="text-[19px] font-bold fj-text-ink m-0">
                    {isPaidCourse
                      ? '2. Xác nhận đã chuyển khoản'
                      : 'Đăng ký tham gia khóa học miễn phí'}
                  </h2>
                  <p className="text-[13px] fj-text-muted mt-1 mb-0">
                    {isPaidCourse
                      ? 'Sau khi chuyển khoản xong, điền thông tin dưới đây để giáo viên đối chiếu và duyệt vào khóa.'
                      : 'Khóa học hiện mở miễn phí (không cần chuyển khoản). Gửi yêu cầu để giáo viên duyệt cho em vào học.'}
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
                    {isPaidCourse ? (
                      '*'
                    ) : (
                      <span className="font-normal fj-text-muted">(không bắt buộc)</span>
                    )}
                  </label>
                  <input
                    type="tel"
                    value={parentZalo}
                    onChange={(e) => setParentZalo(e.target.value)}
                    className="fj-f fj-mono w-full"
                    placeholder="VD: 0912 345 678"
                    required={isPaidCourse}
                  />
                </div>

                {isPaidCourse && (
                  <>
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

                    <label className="flex items-start gap-2.5 cursor-pointer text-[13.5px] fj-text-ink">
                      <input
                        type="checkbox"
                        checked={parentConsent}
                        onChange={(e) => setParentConsent(e.target.checked)}
                        className="mt-1"
                      />
                      <span>
                        Phụ huynh đồng ý nhận báo cáo tiến độ học tập hằng tuần qua Zalo.
                      </span>
                    </label>
                  </>
                )}

                <button
                  type="submit"
                  className="fj-btn w-full justify-center whitespace-normal! text-center leading-snug"
                  style={{ padding: '11px 18px', fontSize: 14.5, whiteSpace: 'normal' }}
                >
                  {isPaidCourse
                    ? 'Tôi đã chuyển khoản — Gửi giáo viên duyệt'
                    : 'Gửi yêu cầu tham gia — Chờ giáo viên duyệt'}
                </button>
              </form>
            )}

            {/* Lối phụ kín đáo nếu giáo viên cấp mã kích hoạt riêng */}
            <div className="pt-2 border-t border-[#D4D4D8]">
              <button
                type="button"
                onClick={() => setShowDirectCodeBox((v) => !v)}
                className="text-[13px] fj-text-muted hover:text-[#18181B] bg-transparent border-none cursor-pointer underline underline-offset-2 p-0"
              >
                {showDirectCodeBox
                  ? 'Ẩn ô nhập mã mời'
                  : 'Đã được giáo viên cấp mã kích hoạt trực tiếp?'}
              </button>

              {showDirectCodeBox && (
                <form onSubmit={handleDirectCodeEnroll} className="mt-3 flex gap-2">
                  <input
                    type="text"
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    placeholder="Nhập mã 6 ký tự..."
                    className="fj-f fj-mono flex-1"
                    maxLength={10}
                    required
                  />
                  <button
                    type="submit"
                    className="fj-b2 shrink-0"
                    style={{ padding: '8px 14px', fontSize: 13.5 }}
                  >
                    Kích hoạt
                  </button>
                </form>
              )}
            </div>

            {/* Hộp phân biệt rõ giữa Tự học Khóa học & Học Lớp gia sư độc lập */}
            <div className="bg-[#FFFFFF] border border-[#D4D4D8] border-t-2 border-t-[#18181B] rounded-[8px] p-5 space-y-3">
              <h3 className="text-[15.5px] font-bold text-[#18181B] m-0 leading-snug">
                Phân vân giữa Tự học hay Học gia sư?
              </h3>
              <p className="text-[13px] text-[#52525B] m-0 leading-relaxed">
                Khóa học này thiết kế cho học sinh tự học chủ động theo video &amp; gợi ý 3 bậc. Nếu em muốn thầy kèm trực tiếp 1-1 hoặc nhóm nhỏ với giáo án riêng, hãy tham gia chương trình Lớp gia sư độc lập.
              </p>
              <button
                type="button"
                onClick={() => onOpenJoinCodeModal?.()}
                className="fj-b2 w-full justify-center"
                style={{ padding: '9px 14px', fontSize: 13.5 }}
              >
                Đã có mã Lớp gia sư? Nhập mã
              </button>
            </div>
          </aside>
        </div>
      </main>
    );
  }

  // NỘI DUNG CỘT PHẢI THEO MỤC ĐANG CHỌN (chỉ dành cho học sinh đã được duyệt vào khóa)
  const renderMainContent = () => {
    if (screen.kind === 'join') {
      return null;
    }

    // 2. BUỔI 0: CHUẨN BỊ
    if (screen.kind === 'session0') {
      const nextStep = pkg.session0Steps.find((s) => !s.done);
      const handleStep = (stepId: string, actionType: string) => {
        if (actionType === 'rename') setIsChangeNameModalOpen(true);
        toggleSession0Step(pkg.id, stepId);
      };

      return (
        <div className="space-y-8">
          <div>
            <div className="flex flex-wrap items-baseline justify-between gap-3 pb-4 border-b-2 border-[var(--fj-ink)]">
              <div>
                <p className="text-[13px] fj-text-muted m-0">Buổi 0: Chuẩn bị môi trường</p>
                <h1 className="text-[28px] font-bold fj-text-ink leading-tight mt-1 m-0">
                  5 việc để sẵn sàng vào học
                </h1>
              </div>
              <span className="fj-mono fj-num text-[14.5px] font-bold fj-text-success">
                Xong {progressStats.doneSession0Steps}/{pkg.session0Steps.length}
              </span>
            </div>

            <div className="fj-list-divider border-b border-[var(--fj-rule-soft)]">
              {pkg.session0Steps.map((step) => {
                const isCurrent = nextStep?.id === step.id;
                return (
                  <button
                    key={step.id}
                    type="button"
                    onClick={() => handleStep(step.id, step.actionType)}
                    className={`fj-row-btn py-3.5 px-3 flex items-center justify-between gap-4 focus-visible:outline-2 focus-visible:outline-offset-2 active:translate-y-px ${isCurrent ? 'fj-row-btn--active' : ''
                      }`}
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <span className="fj-mono fj-num text-[13px] fj-text-muted mt-0.5 shrink-0">
                        {step.order}.
                      </span>
                      <div className="min-w-0">
                        <b className="text-[14.5px] fj-text-ink block">{step.title}</b>
                        <div className="text-[13px] fj-text-muted">
                          {step.subtitle.replace(/\s*·\s*/g, ', ')}
                        </div>
                      </div>
                    </div>
                    <span className="shrink-0">
                      {step.done ? (
                        <span className="fj-pill fj-pill-green">Xong</span>
                      ) : isCurrent ? (
                        <span className="fj-pill fj-pill-red">Đang làm</span>
                      ) : (
                        <span className="fj-pill fj-pill-neutral">Chưa xong</span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="mt-5 flex flex-wrap gap-3">
              {nextStep ? (
                <button
                  type="button"
                  onClick={() => handleStep(nextStep.id, nextStep.actionType)}
                  className="fj-btn focus-visible:outline-2 focus-visible:outline-offset-2 active:translate-y-px"
                  style={{ padding: '9px 18px', fontSize: 14 }}
                >
                  Đánh dấu xong việc {nextStep.order}
                </button>
              ) : activeSession ? (
                <button
                  type="button"
                  onClick={() => openSession(activeSession.id)}
                  className="fj-btn focus-visible:outline-2 focus-visible:outline-offset-2 active:translate-y-px"
                  style={{ padding: '9px 18px', fontSize: 14 }}
                >
                  Vào học Buổi {activeSession.sessionIndex}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setScreen({ kind: 'roadmap' })}
                  className="fj-btn focus-visible:outline-2 focus-visible:outline-offset-2 active:translate-y-px"
                  style={{ padding: '9px 18px', fontSize: 14 }}
                >
                  Về tổng quan khóa học
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            <div className="fj-sec">
              <h2 className="text-[16px] font-bold fj-text-ink m-0 mb-2.5">Máy em đang dùng</h2>
              <div className="space-y-2 text-[14px] fj-text-ink">
                {[
                  { key: 'windows' as const, label: 'Windows (khuyên dùng)' },
                  { key: 'mac_linux' as const, label: 'Mac hoặc Linux' },
                  { key: 'phone' as const, label: 'Chỉ có điện thoại' },
                ].map((opt) => (
                  <label key={opt.key} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="may_tuhoc"
                      checked={studentEnrollment.deviceType === opt.key}
                      onChange={() => setStudentDeviceType(opt.key)}
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>
              <p className="fj-text-muted text-[12.5px] mt-3 mb-0">
                Nếu dùng Mac, Linux hoặc điện thoại, thầy sẽ nhắn hướng dẫn cài riêng.
              </p>
            </div>

            <div className="fj-sec">
              <h2 className="text-[16px] font-bold fj-text-ink m-0 mb-2.5">4 lỗi hay gặp khi cài</h2>
              <ul className="m-0 pl-4 space-y-1.5 text-[13.5px] fj-text-muted">
                <li>
                  Cài bản thiếu chữ <b className="fj-text-ink">mingw</b> nên bấm F9 không thấy
                  trình biên dịch.
                </li>
                <li>
                  Lưu file thiếu đuôi <code className="fj-mono fj-text-ink">.cpp</code>.
                </li>
                <li>
                  Thư mục có dấu tiếng Việt: đổi sang{' '}
                  <code className="fj-mono fj-text-ink">D:\FAMINH</code>.
                </li>
                <li>
                  Báo thiếu <code className="fj-mono fj-text-ink">bits/stdc++.h</code> do chưa dùng
                  GCC.
                </li>
              </ul>
            </div>
          </div>
        </div>
      );
    }

    // 3. BUỔI HỌC — ĐÚNG THỨ TỰ: BƯỚC 1 (VIDEO) → BƯỚC 2 (ĐOÁN OUTPUT) → BƯỚC 3 (BÀI TẬP CODE)
    if (screen.kind === 'session') {
      const sess = allSessions.find((s) => s.id === screen.sessionId) || activeSession;
      if (!sess) {
        return (
          <div className="fj-sec space-y-3">
            <h1 className="text-[24px] font-bold fj-text-ink m-0">Khóa học chưa có buổi học nào</h1>
            <p className="text-[14px] fj-text-muted m-0">
              Thầy/cô đang cập nhật nội dung buổi học đầu tiên cho khóa học này.
            </p>
          </div>
        );
      }
      const acCount = sess.problems.filter((p) => p.status === 'ac').length;
      const predictDoneCount = sess.predictQuestions.filter((q) => q.isCorrect).length;
      const predictAllDone =
        sess.predictQuestions.length === 0 || predictDoneCount === sess.predictQuestions.length;
      const problemsAllDone = sess.problems.length > 0 && acCount === sess.problems.length;
      const currentQ = sess.predictQuestions[activePredictIdx] || sess.predictQuestions[0] || null;
      const hasNextPredict = activePredictIdx < sess.predictQuestions.length - 1;
      const cleanSessionLabel = sess.label.replace(/\s*·\s*/g, ', ');

      const currentStage = pkg.stages.find((st) => st.index === sess.stageIndex);
      const stageSessions = currentStage?.sessions || [];
      const sessIdxInStage = stageSessions.findIndex((s) => s.id === sess.id);
      const nextSessionInStage = stageSessions[sessIdxInStage + 1] || null;
      const isStageCompleted =
        stageSessions.length > 0 && stageSessions.every((s) => s.status === 'done');

      const handleCheckPredict = (e: React.FormEvent) => {
        e.preventDefault();
        if (!currentQ || !predictInput.trim()) return;
        const res = answerPredictOutput(pkg.id, sess.id, currentQ.id, predictInput);
        setPredictFeedback({
          correct: res.correct,
          text: res.correct
            ? `Chính xác. ${res.explanation || ''}`
            : `Chưa đúng. Đáp án là ${res.expected}. ${res.explanation || ''}`,
        });
      };

      const handleGoNextPredict = () => {
        const nextIdx = activePredictIdx + 1;
        if (nextIdx < sess.predictQuestions.length) {
          setActivePredictIdx(nextIdx);
          setPredictInput(sess.predictQuestions[nextIdx].studentAnswer || '');
          setPredictFeedback(null);
        } else {
          problemsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      };

      const videoPct = sess.videoWatched ? 100 : isPlayingVideo ? Math.max(35, sess.videoProgressPercent) : sess.videoProgressPercent;

      return (
        <div className="space-y-8">
          {/* Header buổi học phẳng + Thanh 3 bước theo đúng trình tự 1 → 2 → 3 */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[13px] fj-text-muted m-0">{cleanSessionLabel}</p>
                <h1 className="text-[28px] font-bold fj-text-ink leading-tight mt-1 m-0">
                  {sess.title}
                </h1>
              </div>
              <span className="text-[13px] fj-text-muted fj-num whitespace-nowrap">
                Video {sess.videoCode} · {sess.videoDuration} · {sess.problems.length} bài tập
              </span>
            </div>

            <div className="flex flex-wrap gap-6 border-b border-[var(--fj-rule)]" role="navigation" aria-label="Các bước của buổi học">
              <button
                type="button"
                onClick={() => videoSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                className={`fj-step-btn focus-visible:outline-2 focus-visible:outline-offset-2 active:translate-y-px ${sess.videoWatched ? 'fj-step-btn--done' : 'fj-step-btn--active'
                  }`}
              >
                <span>Bước 1: Xem video</span>
                {sess.videoWatched && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
              </button>

              {sess.predictQuestions.length > 0 && (
                <button
                  type="button"
                  onClick={() => predictSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                  className={`fj-step-btn fj-num focus-visible:outline-2 focus-visible:outline-offset-2 active:translate-y-px ${predictAllDone
                    ? 'fj-step-btn--done'
                    : sess.videoWatched
                      ? 'fj-step-btn--active'
                      : ''
                    }`}
                >
                  <span>
                    Bước 2: Đoán output ({predictDoneCount}/{sess.predictQuestions.length})
                  </span>
                  {predictAllDone && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
                </button>
              )}

              <button
                type="button"
                onClick={() => problemsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                className={`fj-step-btn fj-num focus-visible:outline-2 focus-visible:outline-offset-2 active:translate-y-px ${problemsAllDone
                  ? 'fj-step-btn--done'
                  : sess.videoWatched && predictAllDone
                    ? 'fj-step-btn--active'
                    : ''
                  }`}
              >
                <span>
                  Bước {sess.predictQuestions.length > 0 ? '3' : '2'}: Bài tập code ({acCount}/
                  {sess.problems.length})
                </span>
                {problemsAllDone && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
              </button>
            </div>
          </div>

          {/* BƯỚC 1: VIDEO BÀI GIẢNG */}
          <section ref={videoSectionRef} className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[17px] font-bold fj-text-ink m-0">
                Bước 1: Xem video bài giảng ({sess.videoDuration})
              </h2>
              {sess.videoWatched ? (
                <span className="fj-pill fj-pill-green">Đã xem xong</span>
              ) : (
                <span className="fj-pill fj-pill-neutral">Chưa hoàn thành</span>
              )}
            </div>

            <button
              type="button"
              onClick={() => setIsPlayingVideo((v) => !v)}
              className="fj-video-box w-full border-none cursor-pointer select-none flex flex-col items-center justify-center gap-3 p-6 text-center focus-visible:outline-2 focus-visible:outline-offset-2"
              style={{ aspectRatio: '16 / 7' }}
              aria-label={
                isPlayingVideo
                  ? `Tạm dừng Video ${sess.videoCode}`
                  : `Phát Video ${sess.videoCode}`
              }
            >
              <span className="w-14 h-14 rounded-full border-2 border-current flex items-center justify-center">
                {isPlayingVideo ? (
                  <Pause className="w-6 h-6" aria-hidden="true" />
                ) : (
                  <Play className="w-6 h-6 ml-0.5" aria-hidden="true" />
                )}
              </span>
              <span className="text-[14px]">
                {isPlayingVideo
                  ? `Đang phát Video ${sess.videoCode}: ${sess.title} (bấm để tạm dừng)`
                  : `Bấm để xem Video ${sess.videoCode}: ${sess.title}`}
              </span>
            </button>

            <div className="fj-bar">
              <span
                className={`fj-bar-fill ${sess.videoWatched ? 'fj-bar-fill--success' : ''}`}
                style={{ transform: `scaleX(${videoPct / 100})` }}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-3 text-[13px] fj-text-muted">
                <span>Xem hết video rồi đánh dấu hoàn thành để sang Bước 2.</span>
                {sess.videoUrl && (
                  <a
                    href={sess.videoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="fj-link-accent inline-flex items-center gap-1 text-[13px] font-semibold"
                  >
                    <span>Mở video gốc</span>
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                )}
              </div>

              {!sess.videoWatched && (
                <button
                  type="button"
                  onClick={() => {
                    markSessionVideoWatched(pkg.id, sess.id);
                    setIsPlayingVideo(false);
                    showToast('Đã hoàn thành Bước 1', 'Em tiếp tục làm câu hỏi Đoán output bên dưới.', 'success');
                    if (sess.predictQuestions.length > 0) {
                      predictSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }
                  }}
                  className="fj-b2 shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 active:translate-y-px"
                  style={{ padding: '7px 14px', fontSize: 13.5 }}
                >
                  Đánh dấu đã xem xong
                </button>
              )}
            </div>
          </section>

          {/* BƯỚC 2: ĐOÁN OUTPUT (Đặt NGAY sau Video, TRƯỚC Bài tập code) */}
          {currentQ && (
            <section ref={predictSectionRef} className="fj-sec space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-[17px] font-bold fj-text-ink m-0">
                    Bước 2: Kiểm tra nhanh bằng Đoán output
                  </h2>
                  <p className="text-[13px] fj-text-muted mt-0.5 mb-0 fj-num">
                    Câu {activePredictIdx + 1}/{sess.predictQuestions.length}, đã đúng{' '}
                    {predictDoneCount}/{sess.predictQuestions.length} câu.
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  {sess.predictQuestions.map((q, idx) => (
                    <button
                      key={q.id}
                      type="button"
                      aria-label={`Câu ${idx + 1}`}
                      onClick={() => {
                        setActivePredictIdx(idx);
                        setPredictInput(q.studentAnswer || '');
                        setPredictFeedback(null);
                      }}
                      className={`fj-prob-tab fj-mono fj-num focus-visible:outline-2 focus-visible:outline-offset-2 active:translate-y-px ${idx === activePredictIdx ? 'fj-prob-tab--active' : ''
                        }`}
                      style={{ padding: '4px 10px' }}
                    >
                      <span>{idx + 1}</span>
                      {q.isCorrect && (
                        <Check
                          className={`w-3 h-3 ${idx === activePredictIdx ? '' : 'fj-text-success'}`}
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  ))}
                </div>
              </div>

              <p className="text-[14.5px] fj-text-ink m-0 leading-relaxed">{currentQ.prompt}</p>

              <form onSubmit={handleCheckPredict} className="flex flex-wrap gap-2">
                <input
                  className="fj-f fj-mono flex-1 min-w-[200px]"
                  style={{ padding: '8px 12px', fontSize: 14 }}
                  value={predictInput}
                  onChange={(e) => setPredictInput(e.target.value)}
                  placeholder="Nhập kết quả em đoán..."
                />
                <button
                  type="submit"
                  className="fj-b2 shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 active:translate-y-px"
                  style={{ padding: '7px 16px', fontSize: 13.5 }}
                >
                  Kiểm tra
                </button>
              </form>

              {predictFeedback && (
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <p
                    className={`text-[13.5px] m-0 ${predictFeedback.correct ? 'fj-ok' : 'fj-bad'
                      }`}
                  >
                    {predictFeedback.text}
                  </p>
                  <button
                    type="button"
                    onClick={handleGoNextPredict}
                    className="fj-link-accent text-[13.5px] font-semibold shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 active:translate-y-px"
                  >
                    {hasNextPredict ? 'Sang câu tiếp theo' : 'Xuống làm bài tập code'}
                  </button>
                </div>
              )}
            </section>
          )}

          {/* BƯỚC 3: BÀI TẬP CODE CỦA BUỔI */}
          <section ref={problemsSectionRef} className="fj-sec">
            <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
              <h2 className="text-[17px] font-bold fj-text-ink m-0">
                Bước {sess.predictQuestions.length > 0 ? '3' : '2'}: Bài tập code của buổi (
                {acCount}/{sess.problems.length} AC)
              </h2>
              <span className="text-[13px] fj-text-muted">
                Làm lần lượt từ bài Làm theo đến Tự nghĩ
              </span>
            </div>

            <div className="fj-list-divider border-t border-[var(--fj-rule-soft)]">
              {sess.problems.map((pr, idx) => {
                const isFirstPending =
                  pr.status !== 'ac' &&
                  sess.problems.slice(0, idx).every((prev) => prev.status === 'ac');
                return (
                  <button
                    key={pr.id}
                    type="button"
                    onClick={() =>
                      setScreen({ kind: 'practice', sessionId: sess.id, problemId: pr.id })
                    }
                    className={`fj-row-btn py-3.5 px-3 flex items-center justify-between gap-3 focus-visible:outline-2 focus-visible:outline-offset-2 active:translate-y-px ${pr.status === 'in_progress' || isFirstPending ? 'fj-row-btn--active' : ''
                      }`}
                  >
                    <div className="min-w-0">
                      <div className="text-[14.5px] fj-text-ink">
                        <b className="fj-mono">{pr.code}</b>: {pr.title}
                      </div>
                      <span className="text-[12.5px] fj-text-muted">
                        {pr.tag}, {pr.totalPoints} điểm
                      </span>
                    </div>

                    <span className="shrink-0">
                      {pr.status === 'ac' ? (
                        <span className="fj-pill fj-pill-green">AC</span>
                      ) : pr.status === 'in_progress' ? (
                        <span className="fj-pill fj-pill-red">Làm tiếp</span>
                      ) : (
                        <span className="fj-pill fj-pill-neutral">Mở bài</span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Chỉ hiện chuyển tiếp khi học sinh thực sự hoàn thành hết bài trong buổi */}
            {problemsAllDone && (
              <div className="mt-4 pt-4 fj-divider-t flex flex-wrap items-center justify-between gap-3">
                <span className="text-[13.5px] fj-text-success font-semibold">
                  Em đã hoàn thành toàn bộ bài code của buổi này.
                </span>
                {nextSessionInStage && nextSessionInStage.status !== 'locked' ? (
                  <button
                    type="button"
                    onClick={() => openSession(nextSessionInStage.id)}
                    className="fj-btn focus-visible:outline-2 focus-visible:outline-offset-2 active:translate-y-px"
                    style={{ padding: '8px 16px', fontSize: 13.5 }}
                  >
                    Sang Buổi {nextSessionInStage.sessionIndex}
                  </button>
                ) : isStageCompleted ? (
                  <button
                    type="button"
                    onClick={() => setScreen({ kind: 'stage_complete', stageIndex: sess.stageIndex })}
                    className="fj-btn focus-visible:outline-2 focus-visible:outline-offset-2 active:translate-y-px"
                    style={{ padding: '8px 16px', fontSize: 13.5 }}
                  >
                    Xem tổng kết Chặng {sess.stageIndex}
                  </button>
                ) : null}
              </div>
            )}
          </section>
        </div>
      );
    }

    // 4. TỔNG KẾT CHẶNG (Số liệu tính động 100%)
    if (screen.kind === 'stage_complete') {
      const st = pkg.stages.find((s) => s.index === screen.stageIndex) || pkg.stages[0];
      const nextStage = pkg.stages.find((s) => s.index === st.index + 1);
      const stProblems = st.sessions.flatMap((s) => s.problems);
      const stAcCount = stProblems.filter((p) => p.status === 'ac').length;
      const stDoneSessions = st.sessions.filter((s) => s.status === 'done').length;

      return (
        <div className="space-y-6">
          <div className="flex flex-wrap justify-between items-baseline gap-2">
            <div>
              <p className="text-[13px] fj-text-success font-semibold m-0">Tổng kết chặng</p>
              <h1 className="text-[26px] font-bold fj-text-ink leading-tight mt-1 m-0">
                {st.title.replace(/\s*·\s*/g, ': ')}
              </h1>
            </div>
            <span className="fj-text-muted text-[13.5px]">{pkg.levelLabel}</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 py-4 border-y border-[var(--fj-rule-soft)]">
            <div>
              <b className="fj-mono fj-num text-[26px] fj-text-ink leading-none">
                {stAcCount}/{stProblems.length}
              </b>
              <div className="fj-text-muted text-[13px] mt-1">bài tập đã AC</div>
            </div>
            <div>
              <b className="fj-mono fj-num text-[26px] fj-text-ink leading-none">
                {stDoneSessions}/{st.sessions.length}
              </b>
              <div className="fj-text-muted text-[13px] mt-1">buổi hoàn thành</div>
            </div>
            <div>
              <b className="fj-mono fj-num text-[26px] fj-text-ink leading-none">
                {st.challengeDone ? '1/1' : '0/1'}
              </b>
              <div className="fj-text-muted text-[13px] mt-1">bài thử thách</div>
            </div>
          </div>

          {nextStage && (
            <div className="fj-card-subtle p-4 flex flex-wrap justify-between items-center gap-3">
              <div>
                <b className="text-[15px] fj-text-ink block">
                  Tiếp theo: {nextStage.title.replace(/\s*·\s*/g, ': ')}
                </b>
                <span className="text-[13px] fj-text-muted">
                  {nextStage.isUnlocked
                    ? `Đã mở (${nextStage.sessions.length} buổi học)`
                    : `${nextStage.unlockShortLabel} (${nextStage.unlockDateLabel})`}
                </span>
              </div>
              {nextStage.isUnlocked && nextStage.sessions[0] && (
                <button
                  type="button"
                  onClick={() => openSession(nextStage.sessions[0].id)}
                  className="fj-b2 focus-visible:outline-2 focus-visible:outline-offset-2 active:translate-y-px"
                  style={{ padding: '7px 14px', fontSize: 13.5 }}
                >
                  Vào Chặng {nextStage.index}
                </button>
              )}
            </div>
          )}

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => setScreen({ kind: 'roadmap' })}
              className="fj-btn focus-visible:outline-2 focus-visible:outline-offset-2 active:translate-y-px"
              style={{ padding: '9px 18px', fontSize: 14 }}
            >
              Về tổng quan lộ trình
            </button>
          </div>
        </div>
      );
    }

    // 5. HỎI THẦY
    if (screen.kind === 'ask') {
      const returnSession = screen.returnSessionId
        ? allSessions.find((s) => s.id === screen.returnSessionId)
        : null;
      const returnProblem =
        returnSession && screen.returnProblemId
          ? returnSession.problems.find((p) => p.id === screen.returnProblemId)
          : null;

      const handleSend = (e: React.FormEvent) => {
        e.preventDefault();
        if (!askCode.trim() || !askTried.trim() || !askSource.trim()) {
          showToast(
            'Thiếu thông tin bắt buộc',
            'Vui lòng điền Mã bài, Điều em đã thử và Code dạng chữ.',
            'warning'
          );
          return;
        }
        submitSelfStudyQuestion(pkg.id, {
          studentName: currentStudent?.fullName || 'Đức Minh Tester',
          problemCode: askCode,
          triedText: askTried,
          sourceCode: askSource,
          isPrivate: askPrivate,
        });
        showToast(
          'Đã gửi câu hỏi cho thầy',
          'Câu hỏi đã hiện ở tab Hộp câu hỏi bên màn Giáo viên.',
          'success'
        );
        setAskTried('');
        if (returnSession && returnProblem) {
          setScreen({
            kind: 'practice',
            sessionId: returnSession.id,
            problemId: returnProblem.id,
          });
        } else {
          setScreen({ kind: 'roadmap' });
        }
      };

      return (
        <div className="space-y-6">
          <div className="flex flex-wrap justify-between items-start gap-3 pb-4 border-b-2 border-[var(--fj-ink)]">
            <div>
              {returnSession && returnProblem && (
                <button
                  type="button"
                  onClick={() =>
                    setScreen({
                      kind: 'practice',
                      sessionId: returnSession.id,
                      problemId: returnProblem.id,
                    })
                  }
                  className="fj-link-quiet inline-flex items-center gap-1.5 text-[13px] mb-2 p-0 focus-visible:outline-2 focus-visible:outline-offset-2 active:translate-y-px"
                >
                  <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Quay lại bài {returnProblem.code}</span>
                </button>
              )}
              <h1 className="text-[26px] font-bold fj-text-ink leading-tight m-0">Hỏi thầy</h1>
              <p className="fj-text-muted text-[13.5px] mt-1 mb-0">
                Khung trực giải đáp: <b className="fj-text-ink">{pkg.officeHoursText}</b>
              </p>
            </div>
            <a
              href={pkg.zaloGroupUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="fj-link-accent inline-flex items-center gap-1 text-[13.5px] font-semibold"
            >
              <span>Mở nhóm Zalo</span>
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
          </div>

          <form onSubmit={handleSend} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[13.5px] font-semibold fj-text-ink mb-1.5">
                  Mã bài (bắt buộc)
                </label>
                <input
                  className="fj-f fj-mono w-full"
                  value={askCode}
                  onChange={(e) => setAskCode(e.target.value.toUpperCase())}
                  placeholder="VD: MG2.06"
                  required
                />
              </div>
              <div className="flex items-end pb-2">
                <label className="flex items-center gap-2 cursor-pointer text-[14px] fj-text-ink">
                  <input
                    type="checkbox"
                    checked={askPrivate}
                    onChange={(e) => setAskPrivate(e.target.checked)}
                  />
                  <span>Gửi riêng cho thầy (không hiện tên trong nhóm)</span>
                </label>
              </div>
            </div>

            <div>
              <label className="block text-[13.5px] font-semibold fj-text-ink mb-1.5">
                Em đã thử gì (bắt buộc)
              </label>
              <textarea
                className="fj-f w-full"
                rows={3}
                value={askTried}
                onChange={(e) => setAskTried(e.target.value)}
                placeholder="VD: Em đã đổi sang long long nhưng vẫn WA ở test 7..."
                required
              />
            </div>

            <div>
              <label className="block text-[13.5px] font-semibold fj-text-ink mb-1.5">
                Code của em, dán dạng chữ (bắt buộc)
              </label>
              <textarea
                className="fj-f fj-mono w-full"
                rows={6}
                value={askSource}
                onChange={(e) => setAskSource(e.target.value)}
                placeholder="Dán code C++ vào đây, không gửi ảnh chụp màn hình..."
                required
              />
            </div>

            <button
              type="submit"
              className="fj-btn focus-visible:outline-2 focus-visible:outline-offset-2 active:translate-y-px disabled:opacity-55"
              style={{ padding: '9px 20px', fontSize: 14 }}
            >
              Gửi câu hỏi
            </button>
          </form>
        </div>
      );
    }

    // 6. XIN BẢO LƯU
    if (screen.kind === 'pause') {
      const remainPause = Math.max(
        0,
        studentEnrollment.pauseMaxCount - studentEnrollment.pauseUsedCount
      );
      const handlePause = (e: React.FormEvent) => {
        e.preventDefault();
        if (!pauseFrom.trim() || !pauseTo.trim() || !pauseReason.trim()) return;
        const res = submitPauseRequest(pkg.id, {
          studentName: currentStudent?.fullName || 'Đức Minh Tester',
          fromDate: pauseFrom,
          toDate: pauseTo,
          reason: pauseReason,
        });
        showToast(
          res.success ? 'Đã gửi đơn bảo lưu' : 'Không thể gửi',
          res.message,
          res.success ? 'success' : 'warning'
        );
        if (res.success) {
          setPauseReason('');
          setScreen({ kind: 'roadmap' });
        }
      };

      return (
        <div className="space-y-6">
          <div className="flex flex-wrap justify-between items-baseline gap-2 pb-4 border-b-2 border-[var(--fj-ink)]">
            <div>
              <h1 className="text-[26px] font-bold fj-text-ink leading-tight m-0">Xin bảo lưu</h1>
              <p className="fj-text-muted text-[13.5px] mt-1 mb-0">
                Các chặng đã học không bị khóa; báo cáo tuần sẽ ghi bảo lưu thay vì nghỉ học.
              </p>
            </div>
            <span className="fj-pill fj-pill-neutral fj-num">
              Còn {remainPause} lần ở {pkg.levelLabel}
            </span>
          </div>

          <form onSubmit={handlePause} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[13.5px] font-semibold fj-text-ink mb-1.5">
                  Nghỉ từ ngày
                </label>
                <input
                  className="fj-f fj-mono w-full"
                  value={pauseFrom}
                  onChange={(e) => setPauseFrom(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="block text-[13.5px] font-semibold fj-text-ink mb-1.5">
                  Đến ngày
                </label>
                <input
                  className="fj-f fj-mono w-full"
                  value={pauseTo}
                  onChange={(e) => setPauseTo(e.target.value)}
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-[13.5px] font-semibold fj-text-ink mb-1.5">
                Lý do ngắn
              </label>
              <textarea
                className="fj-f w-full"
                rows={3}
                value={pauseReason}
                onChange={(e) => setPauseReason(e.target.value)}
                placeholder="VD: Em bận ôn thi học kỳ..."
                required
              />
            </div>

            {studentEnrollment.activePauseNote && (
              <div className="fj-expiry-warn p-3 rounded-lg text-[13.5px]">
                {studentEnrollment.activePauseNote}
              </div>
            )}

            <button
              type="submit"
              disabled={remainPause === 0}
              className="fj-btn focus-visible:outline-2 focus-visible:outline-offset-2 active:translate-y-px disabled:opacity-55"
              style={{ padding: '9px 20px', fontSize: 14 }}
            >
              Gửi yêu cầu bảo lưu
            </button>
          </form>
        </div>
      );
    }

    // 7. KIỂM TRA CUỐI MỨC & KẾT QUẢ KIỂM TRA (Chỉ mở khi examCanOpen === true)
    if (screen.kind === 'final_exam' || screen.kind === 'final_exam_result') {
      if (!examCanOpen) {
        return (
          <div className="fj-sec space-y-3">
            <h1 className="text-[24px] font-bold fj-text-ink m-0">{pkg.finalExam.title}</h1>
            <p className="text-[14px] fj-text-muted m-0">
              Bài kiểm tra cuối mức dự kiến mở vào <b className="fj-text-ink">{pkg.finalExam.unlockDateLabel}</b>.
              Em hoàn thành các chặng trước rồi quay lại làm bài nhé.
            </p>
            <div>
              {activeSession ? (
                <button
                  type="button"
                  onClick={() => openSession(activeSession.id)}
                  className="fj-btn focus-visible:outline-2 focus-visible:outline-offset-2 active:translate-y-px"
                  style={{ padding: '9px 18px', fontSize: 14 }}
                >
                  Học tiếp Buổi {activeSession.sessionIndex}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setScreen({ kind: 'roadmap' })}
                  className="fj-btn focus-visible:outline-2 focus-visible:outline-offset-2 active:translate-y-px"
                  style={{ padding: '9px 18px', fontSize: 14 }}
                >
                  Về tổng quan khóa học
                </button>
              )}
            </div>
          </div>
        );
      }

      const mm = String(Math.floor(examSecondsLeft / 60)).padStart(2, '0');
      const ss = String(examSecondsLeft % 60).padStart(2, '0');
      const isResult = screen.kind === 'final_exam_result' || pkg.finalExam.isSubmitted;
      const totalEarned = pkg.finalExam.problems.reduce((s, p) => s + p.earnedPoints, 0);
      const passed = totalEarned >= pkg.finalExam.passScore;

      if (isResult) {
        const lostReasons = pkg.finalExam.problems
          .filter((p) => p.lostReason)
          .map((p) => `${p.code} ${p.lostReason}`)
          .join(' ');
        return (
          <div className="space-y-6">
            <div className="flex flex-wrap justify-between items-baseline gap-3 pb-4 border-b-2 border-[var(--fj-ink)]">
              <div>
                <p
                  className={`text-[13px] font-semibold m-0 ${passed ? 'fj-text-success' : 'fj-text-accent'
                    }`}
                >
                  {passed ? 'Đạt chuẩn lên Mức 2' : 'Chưa đạt ngưỡng'}
                </p>
                <h1 className="text-[26px] font-bold fj-text-ink leading-tight mt-1 m-0 fj-num">
                  Kết quả kiểm tra: {totalEarned}/{pkg.finalExam.totalPoints} điểm
                </h1>
              </div>
              <span className="fj-text-muted text-[13.5px] fj-num">
                Ngưỡng đạt: {pkg.finalExam.passScore}/{pkg.finalExam.totalPoints}
              </span>
            </div>

            <div className="border-t border-b border-[var(--fj-rule-soft)] fj-list-divider">
              {pkg.finalExam.problems.map((pr) => (
                <div key={pr.id} className="py-3 flex items-center justify-between text-[14.5px]">
                  <span className="fj-text-ink">
                    <b className="fj-mono">{pr.code}</b>: {pr.title}
                  </span>
                  <b className="fj-mono fj-num fj-text-ink">
                    {pr.earnedPoints}/{pr.maxPoints}
                  </b>
                </div>
              ))}
            </div>

            {lostReasons && (
              <p className="text-[13.5px] fj-text-muted m-0">
                <b className="fj-text-ink">Điểm cần rút kinh nghiệm:</b> {lostReasons}
              </p>
            )}

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() =>
                  showToast(
                    'Chúc mừng lên Mức 2',
                    'Bản xem thử đã ghi nhận hoàn thành Mức 1.',
                    'success'
                  )
                }
                className="fj-btn focus-visible:outline-2 focus-visible:outline-offset-2 active:translate-y-px"
                style={{ padding: '9px 18px', fontSize: 14 }}
              >
                Đăng ký lên Mức 2
              </button>
              <button
                type="button"
                onClick={() => {
                  resetFinalExam(pkg.id);
                  setScreen({ kind: 'final_exam' });
                }}
                className="fj-b2 focus-visible:outline-2 focus-visible:outline-offset-2 active:translate-y-px"
                style={{ padding: '8px 16px', fontSize: 14 }}
              >
                Làm lại bài kiểm tra
              </button>
            </div>
          </div>
        );
      }

      return (
        <div className="space-y-6">
          <div className="flex flex-wrap justify-between items-center gap-4 pb-4 border-b-2 border-[var(--fj-ink)]">
            <div>
              <h1 className="text-[26px] font-bold fj-text-ink leading-tight m-0">
                {pkg.finalExam.title}
              </h1>
              <p className="fj-text-muted text-[13.5px] mt-1 mb-0 fj-num">
                {pkg.finalExam.durationMinutes} phút, {pkg.finalExam.problems.length} bài, đạt từ{' '}
                {pkg.finalExam.passScore}/{pkg.finalExam.totalPoints} điểm.
              </p>
            </div>
            <div className="fj-banner px-4 py-2 rounded-lg text-center">
              <div className="text-[11.5px] fj-banner-sub">Còn lại</div>
              <b className="fj-mono fj-num text-[22px] leading-tight">
                {mm}:{ss}
              </b>
            </div>
          </div>

          <div className="fj-list-divider">
            {pkg.finalExam.problems.map((pr) => (
              <button
                key={pr.id}
                type="button"
                onClick={() =>
                  updateFinalExamProblemStatus(
                    pkg.id,
                    pr.id,
                    pr.status === 'submitted' ? 'in_progress' : 'submitted'
                  )
                }
                className={`fj-row-btn py-3.5 px-3 flex items-center justify-between gap-3 focus-visible:outline-2 focus-visible:outline-offset-2 active:translate-y-px ${pr.status === 'in_progress' ? 'fj-row-btn--active' : ''
                  }`}
              >
                <span className="fj-text-ink text-[14.5px]">
                  <b className="fj-mono">{pr.code}</b>: {pr.title}
                </span>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="fj-mono fj-num text-[13.5px] fj-text-muted">
                    {pr.maxPoints}đ
                  </span>
                  {pr.status === 'submitted' ? (
                    <span className="fj-pill fj-pill-green">Đã nộp</span>
                  ) : pr.status === 'in_progress' ? (
                    <span className="fj-pill fj-pill-red">Đang làm</span>
                  ) : (
                    <span className="fj-pill fj-pill-neutral">Chưa nộp</span>
                  )}
                </div>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 fj-divider-t">
            <span className="text-[13px] fj-text-muted">
              Không gợi ý và không xem lời giải trong lúc thi.
            </span>
            <button
              type="button"
              onClick={() => {
                submitFinalExam(pkg.id);
                setScreen({ kind: 'final_exam_result' });
              }}
              className="fj-btn focus-visible:outline-2 focus-visible:outline-offset-2 active:translate-y-px"
              style={{ padding: '9px 18px', fontSize: 14 }}
            >
              Nộp bài kiểm tra
            </button>
          </div>
        </div>
      );
    }

    // 8. MẶC ĐỊNH: TỔNG QUAN LỘ TRÌNH (Xử lý an toàn cả khóa mới chưa có buổi học nào)
    const cleanActiveLabel = activeSession ? activeSession.label.replace(/\s*·\s*/g, ', ') : '';

    return (
      <div className="space-y-9">
        {/* Khối 1: Việc cần làm hôm nay — phẳng trực tiếp trên nền giấy #FFFFFF */}
        <section className="space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[13px] fj-text-muted m-0">
                {activeSession ? 'Việc cần làm hôm nay' : 'Tổng quan khóa học'}
              </p>
              <h1 className="text-[28px] sm:text-[32px] font-bold fj-text-ink leading-tight mt-1 m-0">
                {activeSession
                  ? `${cleanActiveLabel}: ${activeSession.title}`
                  : pkg.name}
              </h1>
              <p className="fj-text-muted text-[14.5px] mt-2 mb-0">
                {activeSession
                  ? `Video ${activeSession.videoDuration} và ${activeSession.problems.length} bài tập code.`
                  : 'Khóa học mới được tạo, giáo viên đang cập nhật buổi học đầu tiên. Em có thể hoàn thành Buổi 0 chuẩn bị trước.'}
              </p>
            </div>
            {activeSession ? (
              <button
                type="button"
                onClick={() => openSession(activeSession.id)}
                className="fj-btn shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 active:translate-y-px"
                style={{ padding: '10px 20px', fontSize: 14.5 }}
              >
                Học tiếp Buổi {activeSession.sessionIndex}
              </button>
            ) : progressStats.hasSession0 ? (
              <button
                type="button"
                onClick={() => navigateAndCloseMobile({ kind: 'session0' })}
                className="fj-btn shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 active:translate-y-px"
                style={{ padding: '10px 20px', fontSize: 14.5 }}
              >
                Vào Buổi 0 chuẩn bị
              </button>
            ) : null}
          </div>

          {/* 3 chỉ số thật giữa đường kẻ 1px */}
          <div className="grid grid-cols-3 gap-6 py-4 border-y border-[var(--fj-rule)]">
            <div>
              <b className="fj-mono fj-num text-[26px] fj-text-ink leading-none block">
                {progressStats.doneSessions}/{progressStats.totalSessions}
              </b>
              <span className="text-[13px] fj-text-muted mt-1.5 block">buổi đã xong</span>
            </div>
            <div>
              <b className="fj-mono fj-num text-[26px] fj-text-success leading-none block">
                {progressStats.acProblems}/{progressStats.totalProblems}
              </b>
              <span className="text-[13px] fj-text-muted mt-1.5 block">bài tập đã AC</span>
            </div>
            <div>
              <b className="fj-num text-[26px] fj-text-ink leading-none block">
                Chặng {progressStats.activeStage?.index || 1}
              </b>
              <span className="text-[13px] fj-text-muted mt-1.5 block">đang học</span>
            </div>
          </div>

          {!progressStats.session0Done && progressStats.hasSession0 && (
            <div className="fj-card-subtle px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-[13.5px]">
              <span className="fj-text-ink">
                Buổi 0 còn {pkg.session0Steps.length - progressStats.doneSession0Steps} bước chuẩn
                bị môi trường chưa đánh dấu xong.
              </span>
              <button
                type="button"
                onClick={() => navigateAndCloseMobile({ kind: 'session0' })}
                className="fj-link-accent text-[13.5px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 active:translate-y-px"
              >
                Mở Buổi 0
              </button>
            </div>
          )}
        </section>

        {/* Khối 2: Tóm tắt các chặng dưới đường kẻ đen 2px */}
        <section className="fj-sec">
          <div className="pb-3.5 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-[19px] font-bold fj-text-ink m-0">
              Lộ trình {pkg.levelLabel} ({pkg.stages.length} chặng)
            </h2>
            <span className="text-[13px] fj-text-muted">
              Chọn chặng ở thanh bên trái để xem từng buổi
            </span>
          </div>

          <div className="fj-list-divider border-t border-b border-[var(--fj-rule)]">
            {pkg.stages.map((st) => {
              const stProbs = st.sessions.flatMap((s) => s.problems);
              const stAc = stProbs.filter((p) => p.status === 'ac').length;
              const stDone = st.sessions.filter((s) => s.status === 'done').length;
              const cleanTitle = st.title.replace(/\s*·\s*/g, ': ');
              const targetSession =
                st.sessions.find((s) => s.status === 'in_progress') || st.sessions[0];

              return (
                <div
                  key={st.id}
                  className="py-4 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <b
                      className={`text-[15px] block ${st.isUnlocked ? 'fj-text-ink' : 'fj-text-muted'
                        }`}
                    >
                      {cleanTitle}
                    </b>
                    <span className="text-[13px] fj-text-muted fj-num">
                      {st.isUnlocked
                        ? `${stDone}/${st.sessions.length} buổi xong, ${stAc}/${stProbs.length} bài AC`
                        : st.sessions.length > 0
                          ? `${st.sessions.length} buổi, dự kiến ${st.unlockShortLabel.toLowerCase()}`
                          : `Dự kiến ${st.unlockShortLabel.toLowerCase()}`}
                    </span>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    {st.status === 'done' ? (
                      <>
                        <span className="fj-pill fj-pill-green">Hoàn thành</span>
                        {targetSession && (
                          <button
                            type="button"
                            onClick={() => openSession(targetSession.id)}
                            className="fj-link-quiet text-[13px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 active:translate-y-px"
                          >
                            Xem lại
                          </button>
                        )}
                      </>
                    ) : st.status === 'in_progress' ? (
                      <>
                        <span className="fj-pill fj-pill-red">Đang học</span>
                        {targetSession && (
                          <button
                            type="button"
                            onClick={() => openSession(targetSession.id)}
                            className="fj-b2 focus-visible:outline-2 focus-visible:outline-offset-2 active:translate-y-px"
                            style={{ padding: '6px 12px', fontSize: 13 }}
                          >
                            Mở buổi {targetSession.sessionIndex}
                          </button>
                        )}
                      </>
                    ) : (
                      <span className="fj-pill fj-pill-neutral inline-flex items-center gap-1">
                        <Lock className="w-3 h-3" aria-hidden="true" />
                        <span>{st.unlockShortLabel}</span>
                      </span>
                    )}
                  </div>
                </div>
              );
            })}

            {/* Hàng Kiểm tra cuối mức */}
            <div className="py-4 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <b
                  className={`text-[15px] block ${examCanOpen ? 'fj-text-ink' : 'fj-text-muted'
                    }`}
                >
                  {pkg.finalExam.title}
                </b>
                <span className="text-[13px] fj-text-muted fj-num">
                  {pkg.finalExam.durationMinutes} phút, {pkg.finalExam.problems.length} bài, đạt từ{' '}
                  {pkg.finalExam.passScore}/{pkg.finalExam.totalPoints} điểm
                </span>
              </div>
              <div className="shrink-0">
                {examCanOpen ? (
                  <button
                    type="button"
                    onClick={() =>
                      navigateAndCloseMobile({
                        kind: pkg.finalExam.isSubmitted ? 'final_exam_result' : 'final_exam',
                      })
                    }
                    className="fj-b2 focus-visible:outline-2 focus-visible:outline-offset-2 active:translate-y-px"
                    style={{ padding: '6px 12px', fontSize: 13 }}
                  >
                    {pkg.finalExam.isSubmitted ? 'Xem kết quả' : 'Vào kiểm tra'}
                  </button>
                ) : (
                  <span className="fj-pill fj-pill-neutral inline-flex items-center gap-1">
                    <Lock className="w-3 h-3" aria-hidden="true" />
                    <span>
                      {/^\d/.test(pkg.finalExam.unlockDateLabel.trim())
                        ? `Mở ${pkg.finalExam.unlockDateLabel.split(' ')[0]}`
                        : pkg.finalExam.unlockDateLabel}
                    </span>
                  </span>
                )}
              </div>
            </div>
          </div>
        </section>
      </div>
    );
  };

  // ================================================================
  // KHUNG 2 CỘT: Sidebar cây chặng đóng/mở (268px, tự thu gọn trên mobile) | Nội dung chính
  // ================================================================
  return (
    <main key={`course-ws-${pkg.id}`} className="fj-w fj-view-enter" style={{ paddingTop: 24, paddingBottom: 60 }}>
      {/* Thanh mở nhanh mục lục trên màn hình nhỏ (< lg) */}
      <div className="lg:hidden mb-4 flex flex-wrap items-center justify-between gap-2.5">
        <button
          type="button"
          onClick={onBackToCourseList}
          className="fj-link-quiet inline-flex items-center gap-1.5 text-[13.5px] p-0 focus-visible:outline-2 focus-visible:outline-offset-2 active:translate-y-px"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Tất cả khóa học</span>
        </button>
        <button
          type="button"
          aria-expanded={mobileMenuOpen}
          onClick={() => setMobileMenuOpen((v) => !v)}
          className="fj-b2 focus-visible:outline-2 focus-visible:outline-offset-2 active:translate-y-px"
          style={{ padding: '7px 12px', fontSize: 13.5 }}
        >
          <Menu className="w-4 h-4" aria-hidden="true" />
          <span>{mobileMenuOpen ? 'Đóng lộ trình' : 'Mục lục lộ trình'}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[264px_1fr] gap-8 lg:gap-10 items-start">
        {/* CỘT TRÁI: SIDEBAR CÂY CHẶNG PHẲNG KHÔNG KHUNG HỘP */}
        <aside
          className={`lg:sticky lg:top-[76px] lg:border-r lg:border-[var(--fj-rule)] lg:pr-6 space-y-3 ${mobileMenuOpen ? 'block pb-4 border-b border-[var(--fj-rule)]' : 'hidden lg:block'
            }`}
        >
          <div>
            <button
              type="button"
              onClick={onBackToCourseList}
              className="hidden lg:inline-flex items-center gap-1.5 fj-link-quiet text-[12.5px] p-0 mb-2 focus-visible:outline-2 focus-visible:outline-offset-2 active:translate-y-px"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Tất cả khóa học</span>
            </button>
            <div className="font-bold text-[15px] fj-text-ink leading-snug">
              {pkg.shortName.replace(/\s*·\s*/g, ': ')}
            </div>
            <div className="flex justify-between text-[12px] fj-text-muted mt-2 mb-1 fj-num">
              <span>Tiến độ tổng</span>
              <b className="fj-mono fj-text-ink">
                {progressStats.doneSessions}/{progressStats.totalSessions} ({progressStats.pct}%)
              </b>
            </div>
            <div className="fj-bar">
              <span
                className="fj-bar-fill"
                style={{ transform: `scaleX(${progressStats.pct / 100})` }}
              />
            </div>
          </div>

          <nav aria-label="Lộ trình khóa học" className="pt-2 fj-divider-t space-y-1">
            <button
              type="button"
              onClick={() => navigateAndCloseMobile({ kind: 'roadmap' })}
              className={`fj-nav-item focus-visible:outline-2 focus-visible:outline-offset-2 active:translate-y-px ${screen.kind === 'roadmap' ? 'fj-nav-item--active' : ''
                }`}
            >
              <span>Tổng quan</span>
            </button>

            <button
              type="button"
              onClick={() => navigateAndCloseMobile({ kind: 'session0' })}
              className={`fj-nav-item focus-visible:outline-2 focus-visible:outline-offset-2 active:translate-y-px ${screen.kind === 'session0' ? 'fj-nav-item--active' : ''
                }`}
            >
              <span>Buổi 0: Chuẩn bị</span>
              <span className="fj-mono fj-num text-[12px] fj-text-success">
                {progressStats.doneSession0Steps}/{pkg.session0Steps.length}
              </span>
            </button>

            {/* Cây tất cả các chặng đóng/mở (mở lại được Chặng 1, khóa Chặng chưa mở) */}
            <div className="pt-2 fj-divider-t space-y-1">
              {pkg.stages.map((st) => {
                const isExpanded = Boolean(expandedStageIds[st.id]);
                const allStageDone =
                  st.sessions.length > 0 && st.sessions.every((ss) => ss.status === 'done');

                if (!st.isUnlocked) {
                  return (
                    <div
                      key={st.id}
                      className="fj-stage-toggle fj-stage-toggle--locked cursor-default"
                      title={`Chặng ${st.index} dự kiến mở ${st.unlockDateLabel}`}
                    >
                      <span className="truncate">Chặng {st.index}: {st.shortTitle}</span>
                      <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    </div>
                  );
                }

                return (
                  <div key={st.id} className="space-y-0.5">
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      onClick={() => toggleStageExpanded(st.id)}
                      className="fj-stage-toggle focus-visible:outline-2 focus-visible:outline-offset-2"
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        {isExpanded ? (
                          <ChevronDown className="w-3.5 h-3.5 shrink-0 fj-text-muted" aria-hidden="true" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5 shrink-0 fj-text-muted" aria-hidden="true" />
                        )}
                        <span className="truncate">
                          Chặng {st.index}: {st.shortTitle}
                        </span>
                      </span>
                      {allStageDone && (
                        <Check className="w-3.5 h-3.5 shrink-0 fj-text-success" aria-label="Hoàn thành" />
                      )}
                    </button>

                    {isExpanded && (
                      <div className="pl-4 space-y-0.5">
                        {st.sessions.map((ss) => {
                          const isSelected =
                            screen.kind === 'session' && screen.sessionId === ss.id;
                          return (
                            <button
                              key={ss.id}
                              type="button"
                              disabled={ss.status === 'locked'}
                              onClick={() => openSession(ss.id)}
                              title={
                                ss.status === 'locked'
                                  ? ss.unlockRequirementText || 'Chưa mở khóa'
                                  : ss.title
                              }
                              className={`fj-nav-item focus-visible:outline-2 focus-visible:outline-offset-2 active:translate-y-px disabled:opacity-55 ${isSelected ? 'fj-nav-item--active' : ''
                                }`}
                            >
                              <span className="truncate">
                                Buổi {ss.sessionIndex}: {ss.title}
                              </span>
                              <span className="shrink-0">
                                {ss.status === 'done' ? (
                                  <Check className="w-3.5 h-3.5 fj-text-success" aria-label="Đã xong" />
                                ) : ss.status === 'locked' ? (
                                  <Lock className="w-3 h-3 fj-text-muted" aria-label="Đang khóa" />
                                ) : null}
                              </span>
                            </button>
                          );
                        })}

                        {allStageDone && (
                          <button
                            type="button"
                            onClick={() =>
                              navigateAndCloseMobile({
                                kind: 'stage_complete',
                                stageIndex: st.index,
                              })
                            }
                            className={`fj-nav-item focus-visible:outline-2 focus-visible:outline-offset-2 active:translate-y-px ${screen.kind === 'stage_complete' && screen.stageIndex === st.index
                              ? 'fj-nav-item--active'
                              : ''
                              }`}
                          >
                            <span>Tổng kết Chặng {st.index}</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              <button
                type="button"
                disabled={!examCanOpen}
                onClick={() =>
                  navigateAndCloseMobile({
                    kind: pkg.finalExam.isSubmitted ? 'final_exam_result' : 'final_exam',
                  })
                }
                title={
                  examCanOpen
                    ? pkg.finalExam.title
                    : `Mở vào ${pkg.finalExam.unlockDateLabel}`
                }
                className={`fj-nav-item focus-visible:outline-2 focus-visible:outline-offset-2 active:translate-y-px disabled:opacity-55 ${screen.kind === 'final_exam' || screen.kind === 'final_exam_result'
                  ? 'fj-nav-item--active'
                  : ''
                  }`}
              >
                <span>Kiểm tra cuối mức</span>
                {examCanOpen ? (
                  <span className="fj-mono fj-num text-[11.5px] fj-text-muted">
                    {pkg.finalExam.durationMinutes}p
                  </span>
                ) : (
                  <Lock className="w-3.5 h-3.5 shrink-0 fj-text-muted" aria-hidden="true" />
                )}
              </button>
            </div>

            {/* Hỗ trợ — chỉ hiện mục Đăng ký khi chưa vào gói */}
            <div className="pt-2 fj-divider-t space-y-0.5">
              <div className="px-2.5 py-1 text-[12px] font-semibold fj-text-muted">Hỗ trợ</div>
              <button
                type="button"
                onClick={() => navigateAndCloseMobile({ kind: 'ask' })}
                className={`fj-nav-item focus-visible:outline-2 focus-visible:outline-offset-2 active:translate-y-px ${screen.kind === 'ask' ? 'fj-nav-item--active' : ''
                  }`}
              >
                <span>Hỏi thầy</span>
              </button>
              <button
                type="button"
                onClick={() => navigateAndCloseMobile({ kind: 'pause' })}
                className={`fj-nav-item focus-visible:outline-2 focus-visible:outline-offset-2 active:translate-y-px ${screen.kind === 'pause' ? 'fj-nav-item--active' : ''
                  }`}
              >
                <span>Xin bảo lưu</span>
              </button>
              {!isEnrolledInCourse && (
                <button
                  type="button"
                  onClick={() => navigateAndCloseMobile({ kind: 'join' })}
                  className={`fj-nav-item focus-visible:outline-2 focus-visible:outline-offset-2 active:translate-y-px ${screen.kind === 'join' ? 'fj-nav-item--active' : ''
                    }`}
                >
                  <span>Đăng ký và nhập mã</span>
                </button>
              )}
            </div>
          </nav>
        </aside>

        {/* CỘT PHẢI: NỘI DUNG CHÍNH */}
        <section
          key={screen.kind === 'session' ? `session-${screen.sessionId}` : screen.kind}
          className="min-w-0 fj-view-enter"
        >
          {renderMainContent()}
        </section>
      </div>
    </main>
  );
};
