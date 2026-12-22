import React, { useState, useEffect, useMemo } from 'react';
import {
  formatProblemDisplayCode,
  getDuplicateProblemCodeSet,
  type Problem,
  type Submission,
} from '../../types/judge';
import { useJudge } from '../../context/JudgeContext';
import { MathRenderer } from '../common/MathRenderer';
import { ThemisGradingTable } from './ThemisGradingTable';
import { VideoSection } from './VideoSection';
import Editor from '@monaco-editor/react';
import DOMPurify from 'dompurify';
import {
  LANGUAGE_CONFIG,
  type SupportedLanguage,
} from '../../services/judgeEngine';
import { apiService } from '../../services/apiService';
import { courseService } from '../../services/courseService';
import {
  canRequestLiveReview,
  computeHintUnlockState,
  type CourseProblemGuideView,
  type CourseProblemProgress,
} from '../../types/course';
import type { ProblemCourseContext } from './StudentCoursesView';

interface ProblemViewProps {
  problem: Problem;
  onBackToList: () => void;
  contextLabel?: string;
  courseContext?: ProblemCourseContext;
}

export const ProblemView: React.FC<ProblemViewProps> = ({
  problem,
  onBackToList,
  contextLabel,
  courseContext,
}) => {
  const {
    submitCode,
    submissions,
    isAdminAuthenticated,
    currentStudent,
    activeClass,
    topics,
    problems,
    showToast,
    serverNowMs,
  } = useJudge();

  const [courseProgress, setCourseProgress] = useState<CourseProblemProgress | null>(
    courseContext?.progress || null
  );
  const [courseGuide, setCourseGuide] = useState<CourseProblemGuideView | null>(null);
  const [isLoadingGuide, setIsLoadingGuide] = useState(false);
  const [isGuideExpanded, setIsGuideExpanded] = useState(false);
  const [liveNote, setLiveNote] = useState('');
  const [isRequestingLive, setIsRequestingLive] = useState(false);

  useEffect(() => {
    setCourseProgress(courseContext?.progress || null);
    setCourseGuide(null);
    setIsGuideExpanded(false);
    setLiveNote('');
  }, [problem.id, courseContext?.courseId]);

  const [language, setLanguage] = useState<SupportedLanguage>('cpp');
  const [code, setCode] = useState<string>(() => {
    return problem.starterCode?.cpp || LANGUAGE_CONFIG.cpp.defaultCode;
  });

  const [isGrading, setIsGrading] = useState<boolean>(false);
  const [currentRunningIndex, setCurrentRunningIndex] = useState<number>(0);
  const [totalTestsRunning, setTotalTestsRunning] = useState<number>(problem.testCases?.length || 0);
  const [latestSubmission, setLatestSubmission] = useState<Submission | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const problemTopicName = useMemo(() => {
    if (!problem.topicId || problem.topicId === 'NONE') return 'Bài tập lớp';
    const found = topics.find((t) => t.id === problem.topicId);
    return found ? found.name : 'Bài tập lớp';
  }, [problem.topicId, topics]);

  const duplicateCodes = useMemo(() => getDuplicateProblemCodeSet(problems), [problems]);
  const displayProblemCode = useMemo(
    () => formatProblemDisplayCode(problem, topics, { duplicateCodes }) || problem.code || problem.title,
    [problem, topics, duplicateCodes]
  );

  const handleCopy = (text: string, key: string) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => {
      setCopiedKey((curr) => (curr === key ? null : curr));
    }, 2000);
  };

  const handleDownloadAttached = () => {
    if (!attachment?.dataUrl) return;
    const a = document.createElement('a');
    a.href = attachment.dataUrl;
    a.download = attachment.name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  // Danh sách bài tập chỉ mang tên file đính kèm; nội dung (Word/PDF) được tải riêng khi mở đề
  const [attachment, setAttachment] = useState<Problem['attachedFile']>(problem.attachedFile);
  useEffect(() => {
    const f = problem.attachedFile;
    setAttachment(f);
    if (!f || f.dataUrl || f.rawHtml) return;
    let cancelled = false;
    apiService
      .fetchProblemAttachment(problem.id)
      .then((full) => {
        if (!cancelled && full) setAttachment(full);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [problem.id, problem.updatedAt, problem.attachedFile?.name]);

  // Lấy lịch sử nộp bài gần nhất của bài này (cho đúng học sinh đang đăng nhập)
  useEffect(() => {
    let isMounted = true;
    const existing = submissions.find((s) => {
      if (s.problemId !== problem.id) return false;
      if (isAdminAuthenticated) return true;
      if (!currentStudent) return false;
      return (
        (s.userId && (
          s.userId.toLowerCase() === currentStudent.username.toLowerCase() ||
          s.userId === currentStudent.id
        )) ||
        (s.userName && s.userName.trim().toLowerCase() === currentStudent.fullName.trim().toLowerCase())
      );
    });

    if (existing) {
      setLatestSubmission((prev) => {
        if (
          prev &&
          prev.id === existing.id &&
          prev.testResults &&
          prev.testResults.length > 0 &&
          (!existing.testResults || existing.testResults.length === 0)
        ) {
          return { ...existing, testResults: prev.testResults };
        }
        return existing;
      });

      if ((!existing.testResults || existing.testResults.length === 0) && existing.id) {
        apiService.fetchSubmissionById(existing.id).then((full) => {
          if (isMounted && full?.testResults && full.testResults.length > 0) {
            setLatestSubmission((prev) =>
              prev?.id === existing.id ? { ...prev, testResults: full.testResults } : prev
            );
          }
        }).catch(() => {});
      }
    } else {
      setLatestSubmission(null);
    }

    return () => {
      isMounted = false;
    };
  }, [problem.id, submissions, isAdminAuthenticated, currentStudent]);

  // Cập nhật code khi chuyển đổi ngôn ngữ
  const handleLanguageChange = (newLang: SupportedLanguage) => {
    setLanguage(newLang);
    const starter = problem.starterCode?.[newLang];
    if (starter) {
      setCode(starter);
    } else {
      setCode(LANGUAGE_CONFIG[newLang].defaultCode);
    }
  };

  // Reset về template mặc định
  const handleResetCode = () => {
    if (confirm('Khôi phục code về khung mẫu mặc định ban đầu?')) {
      const starter = problem.starterCode?.[language];
      setCode(starter || LANGUAGE_CONFIG[language].defaultCode);
    }
  };

  // Đồng bộ số lượng test cases từ metadata đề bài (đã tải phân trang đầy đủ từ Cloud)
  useEffect(() => {
    if (problem.testCases && problem.testCases.length > 0) {
      setTotalTestsRunning(problem.testCases.length);
    }
  }, [problem.id, problem.testCases?.length]);

  // Nộp bài và chạy chấm điểm Themis
  const handleSubmit = async () => {
    if (isGrading) return;
    setIsGrading(true);
    setCurrentRunningIndex(0);
    const initialTests = Math.max(problem.testCases?.length || 0, totalTestsRunning || 0);
    setTotalTestsRunning(initialTests);

    try {
      const sub = await submitCode(
        problem.id,
        code,
        language,
        (currentIdx: number, totalTests?: number) => {
          setCurrentRunningIndex(currentIdx);
          if (totalTests && totalTests > 0) {
            setTotalTestsRunning(totalTests);
          }
        }
      );
      setLatestSubmission(sub);
      if (sub.totalTests > 0) {
        setTotalTestsRunning(sub.totalTests);
      }
      if (courseContext) {
        const isAc =
          sub.overallVerdict === 'AC' ||
          (sub.totalTests > 0 && sub.passedCount === sub.totalTests);
        courseService
          .recordCourseProblemAttempt(
            courseContext.courseId,
            problem.id,
            isAc,
            sub.totalPointsEarned
          )
          .then((updated) => {
            if (updated) {
              setCourseProgress(updated);
              courseContext.onProgressUpdated(updated);
              if (isGuideExpanded) {
                const sig = `${updated.wrongAttempts}_${updated.solvedAt ? 1 : 0}`;
                courseService
                  .fetchCourseProblemGuideForStudent(courseContext.courseId, problem.id, sig)
                  .then((g) => setCourseGuide(g))
                  .catch(() => {});
              }
            }
          })
          .catch(() => {});
      }
    } catch (err: unknown) {
      console.error(err);
      const msg = (err as Error)?.message || 'Có lỗi xảy ra khi nộp bài hoặc lưu vào cơ sở dữ liệu';
      showToast('Lỗi nộp bài', msg, 'error');
    } finally {
      setIsGrading(false);
    }
  };

  const studentProblemSubs = submissions.filter((s) => {
    if (s.problemId !== problem.id) return false;
    if (isAdminAuthenticated) return true;
    if (!currentStudent) return false;
    return (
      (s.userId && s.userId.toLowerCase() === currentStudent.username.toLowerCase()) ||
      (s.userName && s.userName.trim().toLowerCase() === currentStudent.fullName.trim().toLowerCase())
    );
  });
  const hasSubmitted = studentProblemSubs.length > 0;
  const isFullScore = studentProblemSubs.some(
    (s) => s.passedCount === s.totalTests && s.totalTests > 0
  );

  return (
    <main className="fj-w" style={{ paddingTop: 32, paddingBottom: 64 }}>
      {/* Breadcrumb */}
      <p className="fj-m" style={{ margin: '0 0 16px' }}>
        {contextLabel ? (
          <>
            <button
              type="button"
              onClick={onBackToList}
              className="hover:text-[#D32F2F] bg-transparent border-none cursor-pointer p-0 text-inherit underline underline-offset-[3px]"
            >
              {contextLabel}
            </button>{' '}
            / <span className="text-[#18181B] font-medium">{displayProblemCode}</span>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={onBackToList}
              className="hover:text-[#D32F2F] bg-transparent border-none cursor-pointer p-0 text-inherit underline underline-offset-[3px]"
            >
              Lớp {activeClass?.className || 'CPP04'} · {problemTopicName}
            </button>{' '}
            / <span className="text-[#18181B] font-medium">{displayProblemCode}</span>
          </>
        )}
      </p>

      {/* Tiêu đề & Giới hạn bài — phẳng trực tiếp trên nền giấy */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'baseline',
          marginBottom: 28,
          flexWrap: 'wrap',
          gap: 16,
        }}
      >
        <h1 style={{ fontSize: 36, lineHeight: 1.2, margin: 0 }}>
          {displayProblemCode}
          {problem.title && problem.title.trim().toUpperCase() !== problem.code.trim().toUpperCase()
            ? ` · ${problem.title}`
            : ''}
        </h1>
        <p className="fj-m fj-num" style={{ margin: 0 }}>
          {problem.difficulty || 'Trung bình'} · {problem.timeLimit} giây · {problem.memoryLimit} MB ·{' '}
          <b className="fj-mono text-[#D32F2F]">{problem.totalPoints} điểm</b>
        </p>
      </div>

      {/* 2 Cột: Đề bài (trái, đường kẻ đen 2px) và Soạn thảo/Chấm (phải) */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(320px,40%)_1fr] gap-10 items-start">
        <aside
          className="lg:sticky lg:top-[76px] lg:max-h-[calc(100vh-100px)] lg:overflow-y-auto"
          style={{ borderTop: '2px solid #18181B', paddingTop: 16 }}
        >
          <h2 style={{ fontSize: 18, marginBottom: 12 }}>
            Đề bài
          </h2>

          {/* Đính kèm file tài liệu gốc nếu có */}
          {attachment ? (
            <div style={{ marginBottom: 16 }}>
              <button
                type="button"
                className="fj-btn"
                style={{ padding: '8px 14px', fontSize: 13, marginBottom: 12, width: '100%' }}
                onClick={handleDownloadAttached}
                disabled={!attachment.dataUrl}
              >
                {attachment.dataUrl ? `Tải file gốc (${attachment.name})` : `Đang tải file gốc (${attachment.name})...`}
              </button>
              {attachment.type === 'docx' && attachment.rawHtml ? (
                <div
                  className="prose max-w-none text-sm text-[#18181B] leading-relaxed font-sans"
                  dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(attachment.rawHtml) }}
                />
              ) : (
                <MathRenderer content={problem.description || ''} />
              )}
            </div>
          ) : (
            <div style={{ fontSize: 14, lineHeight: 1.6, color: '#18181B', marginBottom: 20 }}>
              {problem.description ? (
                <MathRenderer content={problem.description} />
              ) : (
                <p className="fj-m" style={{ margin: 0 }}>Chưa có mô tả cho bài này.</p>
              )}
            </div>
          )}

          {/* Ví dụ mẫu (Sample Tests) */}
          {problem.samples && problem.samples.length > 0 && (
            <div style={{ marginTop: 24, borderTop: '1px solid #D4D4D8', paddingTop: 16 }}>
              <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 12 }}>Ví dụ mẫu</h3>
              {problem.samples.map((sample, idx) => (
                <div key={sample.id || idx} style={{ marginBottom: 16, background: '#FFFFFF', border: '1px solid #D4D4D8', borderRadius: 8, padding: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: '#52525B' }}>Input</span>
                    <button
                      type="button"
                      onClick={() => handleCopy(sample.input, `in-${idx}`)}
                      style={{ background: 'none', border: 'none', color: copiedKey === `in-${idx}` ? '#1B8A4B' : '#D32F2F', fontSize: 12, cursor: 'pointer', fontWeight: 600 }}
                    >
                      {copiedKey === `in-${idx}` ? 'Đã chép!' : 'Sao chép'}
                    </button>
                  </div>
                  <pre className="fj-mono" style={{ background: '#FFFFFF', padding: 8, borderRadius: 6, fontSize: 13, margin: '0 0 10px', overflowX: 'auto', whiteSpace: 'pre-wrap' }}>
                    {sample.input || ' '}
                  </pre>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: '#52525B' }}>Output</span>
                    <button
                      type="button"
                      onClick={() => handleCopy(sample.output, `out-${idx}`)}
                      style={{ background: 'none', border: 'none', color: copiedKey === `out-${idx}` ? '#1B8A4B' : '#D32F2F', fontSize: 12, cursor: 'pointer', fontWeight: 600 }}
                    >
                      {copiedKey === `out-${idx}` ? 'Đã chép!' : 'Sao chép'}
                    </button>
                  </div>
                  <pre className="fj-mono" style={{ background: '#FFFFFF', padding: 8, borderRadius: 6, fontSize: 13, margin: 0, overflowX: 'auto', whiteSpace: 'pre-wrap' }}>
                    {sample.output || ' '}
                  </pre>

                  {sample.explanation && (
                    <div style={{ marginTop: 8, fontSize: 12, color: '#52525B', borderTop: '1px dashed #D4D4D8', paddingTop: 6 }}>
                      <b>Giải thích: </b> <MathRenderer content={sample.explanation} />
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Video hướng dẫn nếu có */}
          {problem.videoConfig && (
            <div style={{ marginTop: 20 }}>
              <VideoSection
                videoConfig={problem.videoConfig}
                hasSubmitted={hasSubmitted}
                isFullScore={isFullScore}
              />
            </div>
          )}

          {/* Khối Gợi ý 3 bậc, Lời giải sau AC, Ghi chú test & Đăng ký chữa bài Live (chỉ hiện trong Khóa học) */}
          {courseContext && (() => {
            const hintState = computeHintUnlockState(courseProgress, serverNowMs);
            const liveEligibility = canRequestLiveReview({
              enrollment: courseContext.enrollment,
              progress: courseProgress,
              cutoffHour: courseContext.cutoffHour,
              nowMs: serverNowMs,
            });
            const sig = `${hintState.wrongAttempts}_${hintState.solutionUnlocked ? 1 : 0}`;

            const handleLoadGuide = async () => {
              const nextOpen = !isGuideExpanded;
              setIsGuideExpanded(nextOpen);
              if (nextOpen && !courseGuide) {
                setIsLoadingGuide(true);
                try {
                  const g = await courseService.fetchCourseProblemGuideForStudent(
                    courseContext.courseId,
                    problem.id,
                    sig
                  );
                  setCourseGuide(g);
                } catch (err: unknown) {
                  showToast(
                    'Không tải được gợi ý',
                    (err as Error)?.message || 'Vui lòng thử lại',
                    'error'
                  );
                } finally {
                  setIsLoadingGuide(false);
                }
              }
            };

            return (
              <div
                className="mt-6 border border-[#D9D2C3] bg-[#FFFDF8] p-4 space-y-3"
                style={{ borderRadius: 4, fontFamily: "'Be Vietnam Pro', sans-serif" }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[14px] font-bold text-[#1F1D1A]">
                      Hỗ trợ trong khóa học
                    </div>
                    <div className="text-[12px] text-[#6B655C]">
                      Số lần nộp chưa AC: <b className="font-mono">{hintState.wrongAttempts}</b>
                      {hintState.hoursUntil24hUnlock !== null && !hintState.hint1Unlocked
                        ? ` · Mở gợi ý theo thời gian sau ~${hintState.hoursUntil24hUnlock}h`
                        : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleLoadGuide()}
                    className="px-3 py-1.5 border border-[#1F1D1A] bg-[#F4F0E8] hover:bg-[#EAE3D5] text-[12.5px] font-semibold text-[#1F1D1A] cursor-pointer"
                    style={{ borderRadius: 4 }}
                  >
                    {isGuideExpanded ? 'Ẩn gợi ý & lời giải' : 'Mở gợi ý & lời giải'}
                  </button>
                </div>

                {isGuideExpanded && (
                  <div className="space-y-3 pt-2 border-t border-[#D9D2C3] text-[13px]">
                    {isLoadingGuide ? (
                      <div className="text-[#6B655C]">Đang tải hướng dẫn bài tập...</div>
                    ) : courseGuide ? (
                      <>
                        {([
                          {
                            idx: 1,
                            label: 'Gợi ý bậc 1 (Mở sau 3 lần sai hoặc 24h)',
                            unlocked: courseGuide.unlocked.hint1,
                            has: courseGuide.hasHint1,
                            content: courseGuide.hint1,
                          },
                          {
                            idx: 2,
                            label: 'Gợi ý bậc 2 (Mở sau 6 lần sai hoặc 24h)',
                            unlocked: courseGuide.unlocked.hint2,
                            has: courseGuide.hasHint2,
                            content: courseGuide.hint2,
                          },
                          {
                            idx: 3,
                            label: 'Gợi ý bậc 3 (Mở sau 10 lần sai hoặc 24h)',
                            unlocked: courseGuide.unlocked.hint3,
                            has: courseGuide.hasHint3,
                            content: courseGuide.hint3,
                          },
                        ] as const).map((h) => (
                          <div
                            key={h.idx}
                            className="p-3 border border-[#D9D2C3] bg-[#F4F0E8]"
                            style={{ borderRadius: 4 }}
                          >
                            <div className="font-bold text-[#1F1D1A] text-[12.5px]">{h.label}</div>
                            {!h.has ? (
                              <div className="text-[#6B655C] mt-1">Giáo viên chưa nhập mục này.</div>
                            ) : h.unlocked && h.content ? (
                              <div className="mt-1 text-[#1F1D1A]">
                                <MathRenderer content={h.content} />
                              </div>
                            ) : (
                              <div className="text-[#6B655C] mt-1">
                                Đang khóa — nộp thử thêm hoặc chờ đủ 24 giờ để mở.
                              </div>
                            )}
                          </div>
                        ))}

                        <div
                          className="p-3 border border-[#D9D2C3] bg-[#F4F0E8]"
                          style={{ borderRadius: 4 }}
                        >
                          <div className="font-bold text-[#1F1D1A] text-[12.5px]">
                            Lời giải chi tiết (Mở sau khi đạt AC)
                          </div>
                          {!courseGuide.hasSolution ? (
                            <div className="text-[#6B655C] mt-1">Chưa có lời giải chi tiết.</div>
                          ) : courseGuide.unlocked.solution && courseGuide.solutionMarkdown ? (
                            <div className="mt-1.5 text-[#1F1D1A]">
                              <MathRenderer content={courseGuide.solutionMarkdown} />
                            </div>
                          ) : (
                            <div className="text-[#B4281F] mt-1 font-medium">
                              Hoàn thành bài (AC 100%) để mở khóa lời giải chi tiết.
                            </div>
                          )}
                        </div>

                        {courseGuide.testNotes.length > 0 && (
                          <div
                            className="p-3 border border-[#D9D2C3] bg-[#FFFDF8] space-y-1.5"
                            style={{ borderRadius: 4 }}
                          >
                            <div className="font-bold text-[#1F1D1A] text-[12.5px]">
                              Ghi chú giáo viên theo từng Test
                            </div>
                            {courseGuide.testNotes.map((tn, idx) => (
                              <div key={idx} className="text-[12.5px] text-[#1F1D1A]">
                                <span className="font-mono font-bold text-[#B4281F]">
                                  {tn.testRange}:
                                </span>{' '}
                                {tn.note}
                              </div>
                            ))}
                          </div>
                        )}
                      </>
                    ) : null}
                  </div>
                )}

                {/* Đăng ký chữa bài Live */}
                <div className="pt-3 border-t border-[#D9D2C3] space-y-2">
                  <div className="text-[12.5px] font-bold text-[#1F1D1A]">
                    Đăng ký chữa bài tại buổi Live
                  </div>
                  {courseProgress?.liveRequestedAt ? (
                    <div className="text-[12.5px] font-semibold text-[#2F6B3F]">
                      Đã gửi yêu cầu chữa bài này cho giáo viên.
                      {courseProgress.liveRequestNote
                        ? ` Ghi chú: "${courseProgress.liveRequestNote}"`
                        : ''}
                    </div>
                  ) : liveEligibility.allowed ? (
                    <div className="space-y-2">
                      {liveEligibility.isAfterCutoffToday && (
                        <div className="text-[12px] text-[#8C620B]">
                          Hiện đã qua {courseContext.cutoffHour}:00 — yêu cầu này sẽ được chuyển sang buổi Live tiếp theo.
                        </div>
                      )}
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={liveNote}
                          onChange={(e) => setLiveNote(e.target.value)}
                          placeholder="Ghi chú phần bạn đang vướng (tùy chọn)..."
                          className="flex-1 px-2.5 py-1.5 border border-[#D9D2C3] bg-[#FFFDF8] text-[12.5px]"
                        />
                        <button
                          type="button"
                          disabled={isRequestingLive}
                          onClick={async () => {
                            setIsRequestingLive(true);
                            try {
                              const res = await courseService.requestCourseLiveReview(
                                courseContext.courseId,
                                problem.id,
                                liveNote
                              );
                              const updated: CourseProblemProgress = {
                                ...(courseProgress || {
                                  id: '',
                                  courseId: courseContext.courseId,
                                  userId: currentStudent?.id || '',
                                  problemId: problem.id,
                                  wrongAttempts: hintState.wrongAttempts,
                                  bestPoints: 0,
                                }),
                                liveRequestedAt: res.liveRequestedAt,
                                liveRequestNote: res.liveRequestNote,
                              };
                              setCourseProgress(updated);
                              courseContext.onProgressUpdated(updated);
                              showToast(
                                'Đã đăng ký chữa bài Live',
                                'Giáo viên đã nhận bài vào danh sách chữa trực tiếp.',
                                'success'
                              );
                            } catch (err: unknown) {
                              showToast(
                                'Chưa thể đăng ký chữa bài',
                                (err as Error)?.message || 'Vui lòng kiểm tra điều kiện',
                                'error'
                              );
                            } finally {
                              setIsRequestingLive(false);
                            }
                          }}
                          className="px-3 py-1.5 bg-[#B4281F] hover:bg-[#961F17] text-[#FFFDF8] text-[12.5px] font-bold cursor-pointer shrink-0"
                          style={{ borderRadius: 4 }}
                        >
                          {isRequestingLive ? 'Đang gửi...' : 'Đăng ký chữa bài'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="text-[12px] text-[#6B655C]">{liveEligibility.reason}</div>
                  )}
                </div>
              </div>
            );
          })()}
        </aside>

        {/* CỘT PHẢI: TRÌNH SOẠN THẢO CODE & KẾT QUẢ CHẤM */}
        <div>
          {/* Hộp soạn code */}
          <div style={{ border: '1px solid #D4D4D8', borderRadius: 8, overflow: 'hidden' }}>
            {/* Top Toolbar */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px', background: '#FFFFFF' }}>
              <select
                className="fj-f"
                aria-label="Ngôn ngữ"
                value={language}
                onChange={(e) => handleLanguageChange(e.target.value as SupportedLanguage)}
              >
                <option value="cpp">C++ (G++ 10.2 / 17)</option>
                <option value="python">Python 3</option>
                <option value="pascal">Pascal</option>
              </select>
              <button
                type="button"
                className="fj-m"
                onClick={handleResetCode}
                style={{ background: 'none', border: 'none', cursor: 'pointer', font: 'inherit', textDecoration: 'underline' }}
              >
                Khôi phục mẫu
              </button>
            </div>

            {/* Trình soạn Monaco Editor nền #1F1F23 */}
            <div style={{ background: '#1F1F23', padding: '6px 0' }}>
              <Editor
                height="420px"
                language={language === 'cpp' ? 'cpp' : language === 'python' ? 'python' : 'pascal'}
                theme="vs-dark"
                value={code}
                onChange={(val) => setCode(val || '')}
                options={{
                  fontSize: 14,
                  fontFamily: 'JetBrains Mono, monospace',
                  fontLigatures: false,
                  minimap: { enabled: false },
                  scrollBeyondLastLine: false,
                  lineNumbers: 'on',
                  roundedSelection: true,
                  padding: { top: 12, bottom: 12 },
                  tabSize: 4,
                  automaticLayout: true,
                }}
              />
            </div>

            {/* Bottom Toolbar & Nút Nộp bài */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, padding: '14px 16px', background: '#FFFFFF', flexWrap: 'wrap' }}>
              <span className="fj-m" style={{ fontSize: 13 }}>
                Hệ thống tự hỗ trợ đọc/ghi file kiểu Themis (freopen).
              </span>
              <button
                className="fj-btn"
                onClick={handleSubmit}
                disabled={isGrading}
              >
                {isGrading ? (currentRunningIndex === 0 ? 'Đang trong hàng đợi...' : `Đang chấm test ${currentRunningIndex}/${totalTestsRunning}...`) : 'Nộp bài'}
              </button>
            </div>
          </div>

          {/* Vùng Kết quả chấm bài */}
          {!latestSubmission && !isGrading ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 24, marginTop: 24, padding: '20px 24px', border: '1.5px dashed #BDB5A3', borderRadius: 8, background: '#FFFFFF' }}>
              <svg viewBox="60 14 230 210" width="96" height="88" aria-hidden="true">
                <g transform="rotate(-3 175 119)">
                  <rect x="70" y="24" width="210" height="190" rx="6" fill="#FFFFFF" stroke="#18181B" strokeWidth="5"></rect>
                  <path d="M94 62h60M110 86h90M110 110h50M94 134h70M110 158h100" stroke="#18181B" strokeWidth="5" strokeLinecap="round" fill="none"></path>
                </g>
              </svg>
              <div>
                <b style={{ fontSize: 16 }}>Chưa có kết quả chấm</b>
                <p className="fj-m" style={{ margin: '4px 0 0', fontSize: 14 }}>
                  Soạn hoặc dán code rồi nhấn “Nộp bài”. Kết quả từng test sẽ hiện ở đây.
                </p>
              </div>
            </div>
          ) : (
            <div style={{ marginTop: 24 }}>
              <ThemisGradingTable
                submission={latestSubmission}
                isGrading={isGrading}
                currentRunningIndex={currentRunningIndex}
                totalTestsToRun={totalTestsRunning}
              />
            </div>
          )}
        </div>
      </div>
    </main>
  );
};
