import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, type ReactNode } from 'react';
import type {
  ClassAcademicProfile,
  ClassPaymentSetting,
  CoursePaymentConfig,
  CourseSummary,
  ExamSet,
  ExamPaper,
  SelfStudyPackage,
  SelfStudyProblem,
  SelfStudyProblemHints,
  SelfStudyTestNote,
  StudentSelfStudyEnrollment,
  UnifiedLocalState,
} from '../types/unified';
import {
  loadUnifiedLocalState,
  saveUnifiedLocalState,
  resetUnifiedLocalState,
  generateShortCode,
  createDefaultSession0Steps,
  computeCourseSummary,
} from '../services/unifiedLocalStore';

interface CreateExamSetInput {
  name: string;
  paperCount: number;
  timeLimitMinutes: number | null;
  paperNamePattern: string; // VD: "Đề số {số}"
  accessMode: 'classes' | 'code' | 'both';
  assignedClassIds: string[];
  assignedClassNames?: string[];
  requirePayment?: boolean;
  tuitionFee?: string;
}

interface UnifiedFeatureContextValue {
  state: UnifiedLocalState;
  examSets: ExamSet[];
  unlockedExamSetIds: string[];
  pendingExamSetIds: string[];
  demoExamScores: UnifiedLocalState['demoExamScores'];
  selfStudyPackages: SelfStudyPackage[];
  activeSelfStudyPackage: SelfStudyPackage | null;
  paymentConfig: CoursePaymentConfig;
  classPaymentSettings: Record<string, ClassPaymentSetting>;
  classAcademicProfiles: Record<string, ClassAcademicProfile>;
  enrolledPackageIds: string[];
  pendingPackageIds: string[];
  enrolledPackages: SelfStudyPackage[];
  courseSummaries: CourseSummary[];
  studentEnrollment: StudentSelfStudyEnrollment;

  // Bộ đề actions (GV + HS)
  createExamSet: (input: CreateExamSetInput) => ExamSet;
  updateExamSet: (id: string, patch: Partial<ExamSet>) => void;
  deleteExamSet: (id: string) => void;
  addPaperToExamSet: (examSetId: string, name?: string) => ExamPaper | null;
  updatePaperProblems: (examSetId: string, paperId: string, problemIds: string[]) => void;
  renamePaperInExamSet: (examSetId: string, paperId: string, newName: string) => void;
  assignClassesToExamSet: (examSetId: string, classIds: string[], classNames: string[], openFromDate?: string) => void;
  unassignClassFromExamSet: (examSetId: string, classIdOrName: string) => void;
  unlockExamSetByCode: (code: string) => { success: boolean; message: string; examSet?: ExamSet };
  requestExamSetAccess: (
    examSetId: string,
    payload: { studentName: string; parentZalo?: string; transferNote?: string }
  ) => { success: boolean; message: string };
  cancelExamSetRequest: (examSetId: string) => void;
  approveExamSetRequest: (examSetId: string, requestId: string) => void;
  rejectExamSetRequest: (examSetId: string, requestId: string) => void;

  // Khóa học actions (HS)
  enrollSelfStudy: (joinCode: string, parentZalo: string, parentConsent: boolean) => { success: boolean; message: string; pkg?: SelfStudyPackage };
  enrollCourseByCode: (joinCode: string) => { success: boolean; message: string; pkg?: SelfStudyPackage };
  submitCourseTransferRequest: (
    pkgId: string,
    payload: { studentName: string; parentZalo?: string; parentConsent?: boolean; transferNote?: string }
  ) => { success: boolean; message: string };
  cancelCourseTransferRequest: (pkgId: string) => void;
  leaveCourse: (pkgId: string) => void;
  setActiveCourseId: (pkgId: string) => void;
  setStudentDeviceType: (device: 'windows' | 'mac_linux' | 'phone') => void;
  toggleSession0Step: (pkgId: string, stepId: string) => void;
  markSessionVideoWatched: (pkgId: string, sessionId: string) => void;
  answerPredictOutput: (pkgId: string, sessionId: string, questionId: string, answer: string) => { correct: boolean; expected: string; explanation?: string };
  recordSelfStudySubmission: (pkgId: string, sessionId: string, problemId: string, verdict: 'AC' | 'WA', customNote?: string) => void;
  submitSelfStudyQuestion: (pkgId: string, payload: { studentName: string; problemCode: string; triedText: string; sourceCode: string; isPrivate: boolean }) => void;
  submitPauseRequest: (pkgId: string, payload: { studentName: string; fromDate: string; toDate: string; reason: string }) => { success: boolean; message: string };
  updateFinalExamProblemStatus: (pkgId: string, problemId: string, status: 'submitted' | 'in_progress' | 'todo') => void;
  submitFinalExam: (pkgId: string) => void;
  resetFinalExam: (pkgId: string) => void;

  // Thanh toán & Khóa học actions (GV)
  updatePaymentConfig: (patch: Partial<CoursePaymentConfig>) => void;
  setClassPaymentSetting: (classId: string, setting: ClassPaymentSetting) => void;
  setClassAcademicProfile: (classId: string, profile: ClassAcademicProfile) => void;
  seedInitialClassCourseLink: (classId: string, courseId: string) => void;
  getLinkedCoursesForClass: (classId: string) => {
    profile: ClassAcademicProfile | null;
    courses: CourseSummary[];
  };
  getCompanionClassesForCourse: (
    courseId: string,
    enrolledClassIds: string[]
  ) => {
    includedByClassIds: string[];
    recommendedByClassIds: string[];
  };
  createSelfStudyPackage: (
    name: string,
    levelLabel: string,
    codePrefix: string,
    description?: string,
    tuitionFee?: string,
    requirePayment?: boolean,
    academic?: {
      targetAudience?: string;
      outcomes?: string[];
      tutorSupportLabel?: string;
      recommendedClassId?: string;
    }
  ) => SelfStudyPackage;
  updateSelfStudyPackage: (
    pkgId: string,
    patch: {
      name?: string;
      shortName?: string;
      description?: string;
      targetAudience?: string;
      outcomes?: string[];
      tutorSupportLabel?: string;
      recommendedClassId?: string;
      requirePayment?: boolean;
      tuitionFee?: string;
      levelLabel?: string;
      codePrefix?: string;
    }
  ) => void;
  deleteSelfStudyPackage: (pkgId: string) => boolean;
  confirmPendingTransfer: (pkgId: string, transferId: string) => void;
  rejectPendingTransfer: (pkgId: string, transferId: string) => void;
  updateLearnerZalo: (pkgId: string, learnerId: string, phone: string) => void;
  updateLearnerNote: (pkgId: string, learnerId: string, note: string) => void;
  toggleLearnerLocked: (pkgId: string, learnerId: string) => void;
  removeLearnerFromPackage: (pkgId: string, learnerId: string) => void;
  markLearnerReportSent: (pkgId: string, learnerId: string, sent?: boolean) => void;
  addStageToPackage: (pkgId: string, title: string, unlockDateLabel: string) => void;
  updateStageTitle: (pkgId: string, stageId: string, newTitle: string) => void;
  deleteStageFromPackage: (pkgId: string, stageId: string) => void;
  addSessionToStage: (pkgId: string, stageId: string, title?: string) => void;
  deleteSessionFromStage: (pkgId: string, stageId: string, sessionId: string) => void;
  updateSessionDraft: (
    pkgId: string,
    sessionId: string,
    patch: { title?: string; videoUrl?: string; predictQuestions?: Array<{ id: string; prompt: string; expectedAnswer: string; explanation?: string }> }
  ) => void;
  addProblemToSession: (pkgId: string, sessionId: string, problem: Omit<SelfStudyProblem, 'id'>) => void;
  removeProblemFromSession: (pkgId: string, sessionId: string, problemId: string) => void;
  updateProblemHints: (pkgId: string, problemCode: string, hints: SelfStudyProblemHints, testNotes: SelfStudyTestNote[]) => void;
  unlockStageNow: (pkgId: string, stageIndex: number | 'exam') => void;
  setStageLockState: (pkgId: string, stageIdOrExam: string | 'exam', unlock: boolean) => void;
  updateStageUnlockDate: (pkgId: string, stageIndex: number | 'exam', newDateLabel: string) => void;
  resolvePauseRequest: (pkgId: string, requestId: string, decision: 'approved' | 'rejected') => void;
  markQuestionAnswered: (pkgId: string, questionId: string) => void;
  toggleQuestionCommonSolution: (pkgId: string, questionId: string) => void;

  // Reset dữ liệu mẫu cục bộ
  resetAllLocalDemoData: () => void;
}

const UnifiedFeatureContext = createContext<UnifiedFeatureContextValue | undefined>(undefined);

export const UnifiedFeatureProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [state, setState] = useState<UnifiedLocalState>(() => loadUnifiedLocalState());

  useEffect(() => {
    saveUnifiedLocalState(state);
  }, [state]);

  const mutatePackage = useCallback(
    (pkgId: string, updater: (pkg: SelfStudyPackage) => SelfStudyPackage) => {
      const nowIso = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        selfStudyPackages: prev.selfStudyPackages.map((p) =>
          p.id === pkgId ? { ...updater(p), updatedAt: nowIso } : p
        ),
      }));
    },
    []
  );

  // ---------------- BỘ ĐỀ ----------------
  const createExamSet = useCallback((input: CreateExamSetInput): ExamSet => {
    const count = Math.max(1, Math.min(30, Number(input.paperCount) || 1));
    const pattern = (input.paperNamePattern || 'Đề số {số}').trim() || 'Đề số {số}';
    const id = `examset_${Date.now()}`;
    const papers: ExamPaper[] = Array.from({ length: count }, (_, idx) => ({
      id: `${id}_p_${idx + 1}`,
      name: pattern.replace(/\{số\}/gi, String(idx + 1)),
      order: idx + 1,
      timeLimitMinutes: input.timeLimitMinutes,
      problemIds: [],
      fallbackProblems: [],
    }));
    const created: ExamSet = {
      id,
      name: input.name.trim(),
      createdAt: new Date().toISOString(),
      accessMode: input.accessMode,
      assignedClassIds: input.assignedClassIds,
      assignedClassNames: input.assignedClassNames || [],
      joinCode: generateShortCode(6),
      requirePayment: Boolean(input.requirePayment),
      tuitionFee: (input.tuitionFee || '').trim() || undefined,
      pendingRequests: [],
      papers,
    };
    setState((prev) => ({
      ...prev,
      examSets: [created, ...prev.examSets],
    }));
    return created;
  }, []);

  const updateExamSet = useCallback((id: string, patch: Partial<ExamSet>) => {
    setState((prev) => ({
      ...prev,
      examSets: prev.examSets.map((es) => (es.id === id ? { ...es, ...patch } : es)),
    }));
  }, []);

  const deleteExamSet = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      examSets: prev.examSets.filter((es) => es.id !== id),
      unlockedExamSetIds: prev.unlockedExamSetIds.filter((uid) => uid !== id),
      pendingExamSetIds: (prev.pendingExamSetIds || []).filter((pid) => pid !== id),
    }));
  }, []);

  const addPaperToExamSet = useCallback((examSetId: string, name?: string): ExamPaper | null => {
    let created: ExamPaper | null = null;
    setState((prev) => ({
      ...prev,
      examSets: prev.examSets.map((es) => {
        if (es.id !== examSetId) return es;
        const nextOrder = es.papers.length + 1;
        created = {
          id: `${examSetId}_p_${Date.now()}`,
          name: (name || `Đề số ${nextOrder}`).trim(),
          order: nextOrder,
          timeLimitMinutes: es.papers[0]?.timeLimitMinutes ?? null,
          problemIds: [],
          fallbackProblems: [],
        };
        return { ...es, papers: [...es.papers, created] };
      }),
    }));
    return created;
  }, []);

  const updatePaperProblems = useCallback((examSetId: string, paperId: string, problemIds: string[]) => {
    setState((prev) => ({
      ...prev,
      examSets: prev.examSets.map((es) => {
        if (es.id !== examSetId) return es;
        return {
          ...es,
          papers: es.papers.map((p) => (p.id === paperId ? { ...p, problemIds } : p)),
        };
      }),
    }));
  }, []);

  const renamePaperInExamSet = useCallback((examSetId: string, paperId: string, newName: string) => {
    const clean = newName.trim();
    if (!clean) return;
    setState((prev) => ({
      ...prev,
      examSets: prev.examSets.map((es) => {
        if (es.id !== examSetId) return es;
        return {
          ...es,
          papers: es.papers.map((p) => (p.id === paperId ? { ...p, name: clean } : p)),
        };
      }),
    }));
  }, []);

  const assignClassesToExamSet = useCallback(
    (examSetId: string, classIds: string[], classNames: string[], openFromDate?: string) => {
      setState((prev) => ({
        ...prev,
        examSets: prev.examSets.map((es) => {
          if (es.id !== examSetId) return es;
          const mergedIds = Array.from(new Set([...es.assignedClassIds, ...classIds]));
          const mergedNames = Array.from(new Set([...(es.assignedClassNames || []), ...classNames]));
          return {
            ...es,
            assignedClassIds: mergedIds,
            assignedClassNames: mergedNames,
            openFromDate: openFromDate !== undefined ? openFromDate : es.openFromDate,
            accessMode: mergedIds.length > 0 || mergedNames.length > 0 ? 'both' : es.accessMode,
          };
        }),
      }));
    },
    []
  );

  const unassignClassFromExamSet = useCallback((examSetId: string, classIdOrName: string) => {
    setState((prev) => ({
      ...prev,
      examSets: prev.examSets.map((es) => {
        if (es.id !== examSetId) return es;
        return {
          ...es,
          assignedClassIds: es.assignedClassIds.filter((c) => c !== classIdOrName),
          assignedClassNames: (es.assignedClassNames || []).filter((n) => n !== classIdOrName),
        };
      }),
    }));
  }, []);

  const unlockExamSetByCode = useCallback(
    (rawCode: string): { success: boolean; message: string; examSet?: ExamSet } => {
      const clean = (rawCode || '').trim().toUpperCase();
      if (!clean) {
        return { success: false, message: 'Vui lòng nhập mã bộ đề.' };
      }
      const found = state.examSets.find((es) => es.joinCode.toUpperCase() === clean);
      if (!found) {
        return { success: false, message: `Không tìm thấy bộ đề nào với mã "${clean}". Thử mã 93VLKG hoặc BODE02.` };
      }
      setState((prev) => ({
        ...prev,
        unlockedExamSetIds: Array.from(new Set([...prev.unlockedExamSetIds, found.id])),
      }));
      return { success: true, message: `Đã mở khóa "${found.name}".`, examSet: found };
    },
    [state.examSets]
  );

  const requestExamSetAccess = useCallback(
    (
      examSetId: string,
      payload: { studentName: string; parentZalo?: string; transferNote?: string }
    ): { success: boolean; message: string } => {
      const target = state.examSets.find((es) => es.id === examSetId);
      if (!target) {
        return { success: false, message: 'Không tìm thấy bộ đề này.' };
      }
      const cleanName = (payload.studentName || '').trim() || 'Học sinh';
      const cleanZalo = (payload.parentZalo || '').trim();
      const cleanNote = (payload.transferNote || '').trim();
      const now = new Date();
      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');

      setState((prev) => {
        const nextPending = Array.from(
          new Set([...(prev.pendingExamSetIds || []), examSetId])
        ).filter((id) => !prev.unlockedExamSetIds.includes(id));

        return {
          ...prev,
          pendingExamSetIds: nextPending,
          examSets: prev.examSets.map((es) => {
            if (es.id !== examSetId) return es;
            const others = (es.pendingRequests || []).filter((r) => !r.isCurrentLocalStudent);
            return {
              ...es,
              pendingRequests: [
                {
                  id: `esreq_${Date.now()}`,
                  studentName: cleanName,
                  parentZalo: cleanZalo || undefined,
                  transferNote: es.requirePayment
                    ? cleanNote || `${cleanName.toUpperCase()} ${es.joinCode}`
                    : cleanNote || 'Miễn phí · Đăng ký bằng mã',
                  receivedAtLabel: `${hh}:${mm} hôm nay`,
                  isCurrentLocalStudent: true,
                },
                ...others,
              ],
            };
          }),
        };
      });

      return {
        success: true,
        message: target.requirePayment
          ? `Đã gửi xác nhận chuyển khoản cho "${target.name}". Chờ giáo viên duyệt để mở đề.`
          : `Đã gửi yêu cầu tham gia "${target.name}". Chờ giáo viên duyệt để mở đề.`,
      };
    },
    [state.examSets]
  );

  const cancelExamSetRequest = useCallback((examSetId: string) => {
    setState((prev) => ({
      ...prev,
      pendingExamSetIds: (prev.pendingExamSetIds || []).filter((id) => id !== examSetId),
      examSets: prev.examSets.map((es) =>
        es.id === examSetId
          ? {
              ...es,
              pendingRequests: (es.pendingRequests || []).filter((r) => !r.isCurrentLocalStudent),
            }
          : es
      ),
    }));
  }, []);

  const approveExamSetRequest = useCallback((examSetId: string, requestId: string) => {
    setState((prev) => {
      const targetSet = prev.examSets.find((es) => es.id === examSetId);
      const targetReq = (targetSet?.pendingRequests || []).find((r) => r.id === requestId);
      if (!targetSet || !targetReq) return prev;

      const unlockLocal =
        Boolean(targetReq.isCurrentLocalStudent) ||
        (prev.pendingExamSetIds || []).includes(examSetId);

      return {
        ...prev,
        unlockedExamSetIds: unlockLocal
          ? Array.from(new Set([...prev.unlockedExamSetIds, examSetId]))
          : prev.unlockedExamSetIds,
        pendingExamSetIds: unlockLocal
          ? (prev.pendingExamSetIds || []).filter((id) => id !== examSetId)
          : prev.pendingExamSetIds || [],
        examSets: prev.examSets.map((es) =>
          es.id === examSetId
            ? {
                ...es,
                pendingRequests: (es.pendingRequests || []).filter((r) => r.id !== requestId),
              }
            : es
        ),
      };
    });
  }, []);

  const rejectExamSetRequest = useCallback((examSetId: string, requestId: string) => {
    setState((prev) => {
      const targetSet = prev.examSets.find((es) => es.id === examSetId);
      const targetReq = (targetSet?.pendingRequests || []).find((r) => r.id === requestId);
      if (!targetSet || !targetReq) return prev;
      const clearLocal = Boolean(targetReq.isCurrentLocalStudent);

      return {
        ...prev,
        pendingExamSetIds: clearLocal
          ? (prev.pendingExamSetIds || []).filter((id) => id !== examSetId)
          : prev.pendingExamSetIds || [],
        examSets: prev.examSets.map((es) =>
          es.id === examSetId
            ? {
                ...es,
                pendingRequests: (es.pendingRequests || []).filter((r) => r.id !== requestId),
              }
            : es
        ),
      };
    });
  }, []);

  // ---------------- KHÓA HỌC (HS) ----------------
  const enrollSelfStudy = useCallback(
    (joinCode: string, parentZalo: string, parentConsent: boolean) => {
      const cleanCode = (joinCode || '').trim().toUpperCase();
      const found = state.selfStudyPackages.find(
        (p) => p.joinCode.toUpperCase() === cleanCode
      );
      if (!found) {
        const sampleHint = state.selfStudyPackages[0]?.joinCode;
        return {
          success: false,
          message: sampleHint
            ? `Mã "${cleanCode}" không khớp khóa học nào. Thử mã mẫu: ${sampleHint}.`
            : `Mã "${cleanCode}" không khớp khóa học nào.`,
        };
      }
      if (!parentConsent) {
        return { success: false, message: 'Cần phụ huynh đồng ý nhận báo cáo tuần qua Zalo.' };
      }
      if (!parentZalo.trim()) {
        return { success: false, message: 'Vui lòng nhập số điện thoại Zalo của phụ huynh.' };
      }
      setState((prev) => {
        const nextEnrolledIds = Array.from(
          new Set([...(prev.studentEnrollment.enrolledPackageIds || []), found.id])
        );
        const nextPendingIds = (prev.studentEnrollment.pendingPackageIds || []).filter(
          (id) => id !== found.id
        );
        return {
          ...prev,
          selfStudyPackages: prev.selfStudyPackages.map((p) =>
            p.id === found.id
              ? {
                  ...p,
                  pendingTransfers: p.pendingTransfers.filter((t) => !t.isCurrentLocalStudent),
                }
              : p
          ),
          studentEnrollment: {
            ...prev.studentEnrollment,
            enrolled: true,
            packageId: found.id,
            enrolledPackageIds: nextEnrolledIds,
            pendingPackageIds: nextPendingIds,
            parentZalo: parentZalo.trim(),
            parentConsent: true,
          },
        };
      });
      return { success: true, message: `Đã vào ${found.name}.`, pkg: found };
    },
    [state.selfStudyPackages]
  );

  const enrollCourseByCode = useCallback(
    (joinCode: string): { success: boolean; message: string; pkg?: SelfStudyPackage } => {
      const cleanCode = (joinCode || '').trim().toUpperCase();
      const found = state.selfStudyPackages.find(
        (p) => p.joinCode.toUpperCase() === cleanCode
      );
      if (!found) {
        return { success: false, message: `Không tìm thấy khóa học nào khớp mã "${cleanCode}".` };
      }
      setState((prev) => {
        const nextEnrolledIds = Array.from(
          new Set([...(prev.studentEnrollment.enrolledPackageIds || []), found.id])
        );
        const nextPendingIds = (prev.studentEnrollment.pendingPackageIds || []).filter(
          (id) => id !== found.id
        );
        return {
          ...prev,
          selfStudyPackages: prev.selfStudyPackages.map((p) =>
            p.id === found.id
              ? {
                  ...p,
                  pendingTransfers: p.pendingTransfers.filter((t) => !t.isCurrentLocalStudent),
                }
              : p
          ),
          studentEnrollment: {
            ...prev.studentEnrollment,
            enrolled: true,
            packageId: found.id,
            enrolledPackageIds: nextEnrolledIds,
            pendingPackageIds: nextPendingIds,
          },
        };
      });
      return { success: true, message: `Đã mở khóa học "${found.shortName}".`, pkg: found };
    },
    [state.selfStudyPackages]
  );

  const submitCourseTransferRequest = useCallback(
    (
      pkgId: string,
      payload: { studentName: string; parentZalo?: string; parentConsent?: boolean; transferNote?: string }
    ): { success: boolean; message: string } => {
      const targetPkg = state.selfStudyPackages.find((p) => p.id === pkgId);
      if (!targetPkg) {
        return { success: false, message: 'Không tìm thấy khóa học này.' };
      }
      const isPaid = targetPkg.requirePayment !== false;
      const cleanName = (payload.studentName || '').trim();
      const cleanZalo = (payload.parentZalo || '').trim();
      const cleanNote = (payload.transferNote || '').trim();

      if (!cleanName) {
        return { success: false, message: 'Vui lòng nhập họ tên học sinh.' };
      }
      if (isPaid && !cleanZalo) {
        return { success: false, message: 'Vui lòng nhập số Zalo phụ huynh để giáo viên liên hệ.' };
      }
      if (isPaid && payload.parentConsent === false) {
        return { success: false, message: 'Cần xác nhận phụ huynh đồng ý nhận báo cáo qua Zalo.' };
      }

      const now = new Date();
      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      const nowIso = now.toISOString();

      setState((prev) => {
        const nextPendingIds = Array.from(
          new Set([...(prev.studentEnrollment.pendingPackageIds || []), pkgId])
        ).filter((id) => !(prev.studentEnrollment.enrolledPackageIds || []).includes(id));

        return {
          ...prev,
          selfStudyPackages: prev.selfStudyPackages.map((p) => {
            if (p.id !== pkgId) return p;
            const withoutOldSelf = p.pendingTransfers.filter((t) => !t.isCurrentLocalStudent);
            return {
              ...p,
              updatedAt: nowIso,
              pendingTransfers: [
                {
                  id: `tr_${Date.now()}`,
                  studentName: cleanName,
                  parentZalo: cleanZalo,
                  transferNote: isPaid
                    ? cleanNote || `${cleanName.toUpperCase()} ${p.joinCode}`
                    : cleanNote || 'Miễn phí · Yêu cầu tham gia',
                  receivedAtLabel: `${hh}:${mm} hôm nay`,
                  isCurrentLocalStudent: true,
                },
                ...withoutOldSelf,
              ],
            };
          }),
          studentEnrollment: {
            ...prev.studentEnrollment,
            pendingPackageIds: nextPendingIds,
            parentZalo: cleanZalo || prev.studentEnrollment.parentZalo,
            parentConsent: payload.parentConsent ?? prev.studentEnrollment.parentConsent,
          },
        };
      });

      return {
        success: true,
        message: isPaid
          ? `Đã gửi xác nhận chuyển khoản cho "${targetPkg.shortName}". Chờ giáo viên đối chiếu và duyệt vào khóa.`
          : `Đã gửi yêu cầu tham gia "${targetPkg.shortName}". Chờ giáo viên duyệt vào khóa.`,
      };
    },
    [state.selfStudyPackages]
  );

  const cancelCourseTransferRequest = useCallback((pkgId: string) => {
    const nowIso = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      selfStudyPackages: prev.selfStudyPackages.map((p) =>
        p.id === pkgId
          ? {
              ...p,
              updatedAt: nowIso,
              pendingTransfers: p.pendingTransfers.filter((t) => !t.isCurrentLocalStudent),
            }
          : p
      ),
      studentEnrollment: {
        ...prev.studentEnrollment,
        pendingPackageIds: (prev.studentEnrollment.pendingPackageIds || []).filter((id) => id !== pkgId),
      },
    }));
  }, []);

  const leaveCourse = useCallback((pkgId: string) => {
    setState((prev) => {
      const nextIds = (prev.studentEnrollment.enrolledPackageIds || []).filter((id) => id !== pkgId);
      const nextPrimary =
        prev.studentEnrollment.packageId === pkgId
          ? nextIds[0] || ''
          : prev.studentEnrollment.packageId;
      return {
        ...prev,
        studentEnrollment: {
          ...prev.studentEnrollment,
          enrolled: nextIds.length > 0,
          packageId: nextPrimary,
          enrolledPackageIds: nextIds,
        },
      };
    });
  }, []);

  const setActiveCourseId = useCallback((pkgId: string) => {
    setState((prev) => ({
      ...prev,
      studentEnrollment: {
        ...prev.studentEnrollment,
        packageId: pkgId,
      },
    }));
  }, []);

  const setStudentDeviceType = useCallback((deviceType: 'windows' | 'mac_linux' | 'phone') => {
    setState((prev) => ({
      ...prev,
      studentEnrollment: { ...prev.studentEnrollment, deviceType },
    }));
  }, []);

  const toggleSession0Step = useCallback(
    (pkgId: string, stepId: string) => {
      mutatePackage(pkgId, (pkg) => ({
        ...pkg,
        session0Steps: pkg.session0Steps.map((s) => (s.id === stepId ? { ...s, done: !s.done } : s)),
      }));
    },
    [mutatePackage]
  );

  const markSessionVideoWatched = useCallback(
    (pkgId: string, sessionId: string) => {
      mutatePackage(pkgId, (pkg) => ({
        ...pkg,
        stages: pkg.stages.map((st) => ({
          ...st,
          sessions: st.sessions.map((ss) =>
            ss.id === sessionId ? { ...ss, videoWatched: true, videoProgressPercent: 100 } : ss
          ),
        })),
      }));
    },
    [mutatePackage]
  );

  const answerPredictOutput = useCallback(
    (pkgId: string, sessionId: string, questionId: string, answer: string) => {
      let result = { correct: false, expected: '', explanation: undefined as string | undefined };
      const pkg = state.selfStudyPackages.find((p) => p.id === pkgId);
      const session = pkg?.stages.flatMap((s) => s.sessions).find((ss) => ss.id === sessionId);
      const q = session?.predictQuestions.find((item) => item.id === questionId);
      if (q) {
        const cleanAns = answer.trim().toLowerCase();
        const cleanExp = q.expectedAnswer.trim().toLowerCase();
        const isCorrect = cleanAns === cleanExp;
        result = { correct: isCorrect, expected: q.expectedAnswer, explanation: q.explanation };
        mutatePackage(pkgId, (p) => ({
          ...p,
          stages: p.stages.map((st) => ({
            ...st,
            sessions: st.sessions.map((ss) =>
              ss.id !== sessionId
                ? ss
                : {
                    ...ss,
                    predictQuestions: ss.predictQuestions.map((pq) =>
                      pq.id === questionId
                        ? { ...pq, studentAnswer: answer.trim(), checked: true, isCorrect }
                        : pq
                    ),
                  }
            ),
          })),
        }));
      }
      return result;
    },
    [state.selfStudyPackages, mutatePackage]
  );

  const recordSelfStudySubmission = useCallback(
    (pkgId: string, sessionId: string, problemId: string, verdict: 'AC' | 'WA', customNote?: string) => {
      mutatePackage(pkgId, (pkg) => ({
        ...pkg,
        stages: pkg.stages.map((st) => ({
          ...st,
          sessions: st.sessions.map((ss) => {
            if (ss.id !== sessionId) return ss;
            const nextProblems = ss.problems.map((pr) => {
              if (pr.id !== problemId) return pr;
              const nextSubCount = (pr.submissionCount || 0) + 1;
              if (verdict === 'AC') {
                return {
                  ...pr,
                  status: 'ac' as const,
                  submissionCount: nextSubCount,
                  lastVerdict: 'AC' as const,
                  lastPassedTests: 10,
                  lastTotalTests: 10,
                  lastTestVerdicts: Array(10).fill('AC') as Array<'AC' | 'WA' | 'TLE'>,
                };
              }
              return {
                ...pr,
                status: 'in_progress' as const,
                failCount: (pr.failCount || 0) + 1,
                submissionCount: nextSubCount,
                lastVerdict: 'WA' as const,
                lastPassedTests: 6,
                lastTotalTests: 10,
                lastTestVerdicts: ['AC', 'AC', 'AC', 'AC', 'AC', 'AC', 'WA', 'WA', 'WA', 'WA'] as Array<'AC' | 'WA' | 'TLE'>,
                lastMistakeNote: customNote || pr.lastMistakeNote || 'dùng int nên tích bị tràn ở test 7.',
              };
            });
            const allAc = nextProblems.length > 0 && nextProblems.every((p) => p.status === 'ac');
            return {
              ...ss,
              problems: nextProblems,
              status: allAc ? ('done' as const) : ss.status,
            };
          }),
        })),
      }));
    },
    [mutatePackage]
  );

  const submitSelfStudyQuestion = useCallback(
    (
      pkgId: string,
      payload: { studentName: string; problemCode: string; triedText: string; sourceCode: string; isPrivate: boolean }
    ) => {
      mutatePackage(pkgId, (pkg) => ({
        ...pkg,
        questions: [
          {
            id: `q_${Date.now()}`,
            studentName: payload.studentName,
            problemCode: payload.problemCode.trim().toUpperCase(),
            triedText: payload.triedText.trim(),
            sourceCode: payload.sourceCode,
            isPrivate: payload.isPrivate,
            receivedLabel: 'Vừa xong',
            status: 'pending',
          },
          ...pkg.questions,
        ],
      }));
    },
    [mutatePackage]
  );

  const submitPauseRequest = useCallback(
    (pkgId: string, payload: { studentName: string; fromDate: string; toDate: string; reason: string }) => {
      if (state.studentEnrollment.pauseUsedCount >= state.studentEnrollment.pauseMaxCount) {
        return { success: false, message: 'Em đã dùng hết lượt bảo lưu của Mức 1.' };
      }
      mutatePackage(pkgId, (pkg) => ({
        ...pkg,
        pauseRequests: [
          {
            id: `pr_${Date.now()}`,
            studentName: payload.studentName,
            fromDate: payload.fromDate.trim(),
            toDate: payload.toDate.trim(),
            reason: payload.reason.trim(),
            usedCount: state.studentEnrollment.pauseUsedCount,
            maxCount: state.studentEnrollment.pauseMaxCount,
            status: 'pending',
          },
          ...pkg.pauseRequests,
        ],
      }));
      setState((prev) => ({
        ...prev,
        studentEnrollment: {
          ...prev.studentEnrollment,
          activePauseNote: `Đã gửi đơn bảo lưu ${payload.fromDate} – ${payload.toDate} (đang chờ thầy duyệt).`,
        },
      }));
      return { success: true, message: 'Đã gửi yêu cầu bảo lưu tới giáo viên.' };
    },
    [state.studentEnrollment, mutatePackage]
  );

  const updateFinalExamProblemStatus = useCallback(
    (pkgId: string, problemId: string, status: 'submitted' | 'in_progress' | 'todo') => {
      mutatePackage(pkgId, (pkg) => ({
        ...pkg,
        finalExam: {
          ...pkg.finalExam,
          problems: pkg.finalExam.problems.map((p) => (p.id === problemId ? { ...p, status } : p)),
        },
      }));
    },
    [mutatePackage]
  );

  const submitFinalExam = useCallback(
    (pkgId: string) => {
      mutatePackage(pkgId, (pkg) => ({
        ...pkg,
        finalExam: { ...pkg.finalExam, isSubmitted: true },
      }));
    },
    [mutatePackage]
  );

  const resetFinalExam = useCallback(
    (pkgId: string) => {
      mutatePackage(pkgId, (pkg) => ({
        ...pkg,
        finalExam: { ...pkg.finalExam, isSubmitted: false },
      }));
    },
    [mutatePackage]
  );

  // ---------------- KHÓA HỌC (GV) ----------------
  const updatePaymentConfig = useCallback((patch: Partial<CoursePaymentConfig>) => {
    const nowIso = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      paymentConfig: {
        ...prev.paymentConfig,
        ...patch,
        updatedAt: nowIso,
      },
    }));
  }, []);

  const setClassPaymentSetting = useCallback((classId: string, setting: ClassPaymentSetting) => {
    setState((prev) => ({
      ...prev,
      classPaymentSettings: {
        ...(prev.classPaymentSettings || {}),
        [classId]: {
          requirePayment: Boolean(setting.requirePayment),
          tuitionFee: (setting.tuitionFee || '').trim() || undefined,
        },
      },
    }));
  }, []);

  const setClassAcademicProfile = useCallback((classId: string, profile: ClassAcademicProfile) => {
    if (!classId) return;
    setState((prev) => {
      const validIds = new Set(prev.selfStudyPackages.map((p) => p.id));
      const cleanLinkedIds = Array.from(
        new Set((profile.linkedCourseIds || []).filter((id) => validIds.has(id)))
      );
      return {
        ...prev,
        classAcademicProfiles: {
          ...(prev.classAcademicProfiles || {}),
          [classId]: {
            linkedCourseIds: cleanLinkedIds,
            includeCourseAccess: Boolean(profile.includeCourseAccess),
            formatLabel: (profile.formatLabel || '').trim() || undefined,
            scheduleLabel: (profile.scheduleLabel || '').trim() || undefined,
            targetAudience: (profile.targetAudience || '').trim() || undefined,
          },
        },
      };
    });
  }, []);

  const seedInitialClassCourseLink = useCallback((classId: string, courseId: string) => {
    if (!classId || !courseId) return;
    setState((prev) => {
      if (prev.hasSeededClassCourseLink) return prev;
      const hasCourse = prev.selfStudyPackages.some((p) => p.id === courseId);
      if (!hasCourse) return prev;
      const existingProfiles = prev.classAcademicProfiles || {};
      if (existingProfiles[classId]) {
        return { ...prev, hasSeededClassCourseLink: true };
      }
      return {
        ...prev,
        hasSeededClassCourseLink: true,
        classAcademicProfiles: {
          ...existingProfiles,
          [classId]: {
            linkedCourseIds: [courseId],
            includeCourseAccess: true,
            formatLabel: 'Gia sư kèm nhóm nhỏ',
            scheduleLabel: 'Thứ 3 & Thứ 6 · 19:30–21:00',
            targetAudience: 'Học sinh luyện thi HSG Tin học & Chuyên Tin',
          },
        },
      };
    });
  }, []);

  const createSelfStudyPackage = useCallback(
    (
      name: string,
      levelLabel: string,
      codePrefix: string,
      description?: string,
      tuitionFee?: string,
      requirePayment: boolean = true,
      academic?: {
        targetAudience?: string;
        outcomes?: string[];
        tutorSupportLabel?: string;
        recommendedClassId?: string;
      }
    ): SelfStudyPackage => {
      const now = Date.now();
      const nowIso = new Date(now).toISOString();
      const cleanName = name.trim();
      const cleanLevel = levelLabel.trim() || 'Cơ bản';
      const cleanPrefix = (codePrefix.trim() || 'KH').toUpperCase();
      const cleanDesc = (description || '').trim();
      const cleanFee = (tuitionFee || '').trim();
      const cleanOutcomes = Array.isArray(academic?.outcomes)
        ? academic.outcomes.map((o) => o.trim()).filter(Boolean)
        : undefined;
      const joinCode = generateShortCode(6);
      const created: SelfStudyPackage = {
        id: `course_${now}`,
        name: cleanName,
        shortName: cleanName,
        description: cleanDesc,
        targetAudience: (academic?.targetAudience || '').trim() || undefined,
        outcomes: cleanOutcomes && cleanOutcomes.length > 0 ? cleanOutcomes : undefined,
        tutorSupportLabel: (academic?.tutorSupportLabel || '').trim() || undefined,
        recommendedClassId: (academic?.recommendedClassId || '').trim() || undefined,
        requirePayment,
        tuitionFee: cleanFee || undefined,
        levelLabel: cleanLevel,
        codePrefix: cleanPrefix,
        joinCode,
        updatedAt: nowIso,
        totalWeeks: 4,
        currentWeek: 1,
        reportWeekNumber: 1,
        reportWeekRange: 'Tuần hiện tại',
        zaloGroupUrl: 'https://zalo.me/',
        officeHoursText: 'Thứ Tư 19:30–20:30 và Chủ nhật 19:30–20:30',
        bankTransferSyntax: `[HỌ TÊN EM] ${cleanPrefix}`,
        bankAccountNumber: state.paymentConfig.bankAccountNumber,
        bankName: `${state.paymentConfig.bankName} · ${state.paymentConfig.accountHolder}`,
        refundPolicy: 'Hoàn 100% học phí trong 7 ngày đầu nếu chưa phù hợp.',
        session0Steps: createDefaultSession0Steps(String(now)),
        stages: [
          {
            id: `stage_${now}_1`,
            index: 1,
            title: 'Chặng 1 · Khởi động lộ trình',
            shortTitle: 'Khởi động lộ trình',
            subtitle: '0 buổi',
            unlockDateLabel: 'Chưa đặt lịch',
            unlockShortLabel: 'Đã mở',
            isUnlocked: true,
            status: 'in_progress',
            sessions: [],
          },
        ],
        finalExam: {
          title: `Kiểm tra cuối ${cleanLevel}`,
          durationMinutes: 60,
          totalPoints: 100,
          passScore: 60,
          unlockDateLabel: 'Chưa đặt lịch',
          isUnlocked: false,
          remainingSeconds: 3600,
          isSubmitted: false,
          problems: [],
        },
        pendingTransfers: [],
        learners: [],
        questions: [],
        pauseRequests: [],
      };
      setState((prev) => ({
        ...prev,
        selfStudyPackages: [...prev.selfStudyPackages, created],
      }));
      return created;
    },
    [state.paymentConfig]
  );

  const updateSelfStudyPackage = useCallback(
    (
      pkgId: string,
      patch: {
        name?: string;
        shortName?: string;
        description?: string;
        targetAudience?: string;
        outcomes?: string[];
        tutorSupportLabel?: string;
        recommendedClassId?: string;
        requirePayment?: boolean;
        tuitionFee?: string;
        levelLabel?: string;
        codePrefix?: string;
      }
    ) => {
      mutatePackage(pkgId, (pkg) => {
        const nextName = patch.name !== undefined ? patch.name.trim() || pkg.name : pkg.name;
        const nextShort =
          patch.shortName !== undefined
            ? patch.shortName.trim() || nextName
            : patch.name !== undefined
            ? nextName
            : pkg.shortName;
        const nextOutcomes =
          patch.outcomes !== undefined
            ? patch.outcomes.map((o) => o.trim()).filter(Boolean)
            : pkg.outcomes;
        return {
          ...pkg,
          name: nextName,
          shortName: nextShort,
          description: patch.description !== undefined ? patch.description.trim() : pkg.description,
          targetAudience:
            patch.targetAudience !== undefined
              ? patch.targetAudience.trim() || undefined
              : pkg.targetAudience,
          outcomes: nextOutcomes && nextOutcomes.length > 0 ? nextOutcomes : undefined,
          tutorSupportLabel:
            patch.tutorSupportLabel !== undefined
              ? patch.tutorSupportLabel.trim() || undefined
              : pkg.tutorSupportLabel,
          recommendedClassId:
            patch.recommendedClassId !== undefined
              ? patch.recommendedClassId.trim() || undefined
              : pkg.recommendedClassId,
          requirePayment:
            patch.requirePayment !== undefined ? patch.requirePayment : pkg.requirePayment,
          tuitionFee:
            patch.tuitionFee !== undefined ? patch.tuitionFee.trim() || undefined : pkg.tuitionFee,
          levelLabel: patch.levelLabel !== undefined ? patch.levelLabel.trim() || pkg.levelLabel : pkg.levelLabel,
          codePrefix:
            patch.codePrefix !== undefined
              ? (patch.codePrefix.trim() || pkg.codePrefix).toUpperCase()
              : pkg.codePrefix,
        };
      });
    },
    [mutatePackage]
  );

  const deleteSelfStudyPackage = useCallback((pkgId: string): boolean => {
    setState((prev) => {
      const remaining = prev.selfStudyPackages.filter((p) => p.id !== pkgId);
      const nextEnrolledIds = (prev.studentEnrollment.enrolledPackageIds || []).filter(
        (id) => id !== pkgId
      );
      const nextPendingIds = (prev.studentEnrollment.pendingPackageIds || []).filter(
        (id) => id !== pkgId
      );
      const nextPackageId =
        prev.studentEnrollment.packageId === pkgId
          ? nextEnrolledIds[0] || remaining[0]?.id || ''
          : prev.studentEnrollment.packageId;
      const nextClassProfiles: Record<string, ClassAcademicProfile> = {};
      Object.entries(prev.classAcademicProfiles || {}).forEach(([cid, prof]) => {
        nextClassProfiles[cid] = {
          ...prof,
          linkedCourseIds: (prof.linkedCourseIds || []).filter((id) => id !== pkgId),
        };
      });
      return {
        ...prev,
        classAcademicProfiles: nextClassProfiles,
        selfStudyPackages: remaining,
        studentEnrollment: {
          ...prev.studentEnrollment,
          enrolled: nextEnrolledIds.length > 0,
          packageId: nextPackageId,
          enrolledPackageIds: nextEnrolledIds,
          pendingPackageIds: nextPendingIds,
        },
      };
    });
    return true;
  }, []);

  const confirmPendingTransfer = useCallback((pkgId: string, transferId: string) => {
    const nowIso = new Date().toISOString();
    setState((prev) => {
      const targetPkg = prev.selfStudyPackages.find((p) => p.id === pkgId);
      const target = targetPkg?.pendingTransfers.find((t) => t.id === transferId);
      if (!targetPkg || !target) return prev;

      const stageProgress =
        targetPkg.stages.length > 0
          ? targetPkg.stages.map((st) => ({
              stageIndex: st.index,
              title: st.title,
              ac: 0,
              total: st.sessions.reduce((sum, ss) => sum + ss.problems.length, 0),
            }))
          : [{ stageIndex: 1, title: 'Chặng 1', ac: 0, total: 0 }];

      const firstStageTotal = stageProgress[0]?.total || 0;
      const shouldUnlockLocalStudent =
        Boolean(target.isCurrentLocalStudent) ||
        (prev.studentEnrollment.pendingPackageIds || []).includes(pkgId);

      const nextEnrolledIds = shouldUnlockLocalStudent
        ? Array.from(new Set([...(prev.studentEnrollment.enrolledPackageIds || []), pkgId]))
        : prev.studentEnrollment.enrolledPackageIds || [];
      const nextPendingIds = shouldUnlockLocalStudent
        ? (prev.studentEnrollment.pendingPackageIds || []).filter((id) => id !== pkgId)
        : prev.studentEnrollment.pendingPackageIds || [];

      return {
        ...prev,
        selfStudyPackages: prev.selfStudyPackages.map((pkg) => {
          if (pkg.id !== pkgId) return pkg;
          return {
            ...pkg,
            updatedAt: nowIso,
            pendingTransfers: pkg.pendingTransfers.filter((t) => t.id !== transferId),
            learners: [
              {
                id: `ln_${Date.now()}`,
                fullName: target.studentName,
                parentZalo: target.parentZalo,
                parentZaloSubmittedAt: 'Vừa duyệt chuyển khoản',
                parentConsent: true,
                lastReportSentLabel: 'Chưa gửi báo cáo',
                currentStage: 1,
                acThisStage: 0,
                totalThisStage: firstStageTotal,
                prevWeekAc: 0,
                prevWeekTotal: firstStageTotal,
                sessionsThisWeek: 0,
                submissionsThisWeek: 0,
                weekStatus: 'steady',
                stuckNote: 'không',
                teacherNote: `Đã duyệt CK: ${target.transferNote}`,
                last7Days: [false, false, false, false, false, false, false],
                locked: false,
                weeklyReportSent: false,
                stageProgress,
              },
              ...pkg.learners,
            ],
          };
        }),
        studentEnrollment: {
          ...prev.studentEnrollment,
          enrolled: nextEnrolledIds.length > 0,
          enrolledPackageIds: nextEnrolledIds,
          pendingPackageIds: nextPendingIds,
        },
      };
    });
  }, []);

  const rejectPendingTransfer = useCallback((pkgId: string, transferId: string) => {
    const nowIso = new Date().toISOString();
    setState((prev) => {
      const targetPkg = prev.selfStudyPackages.find((p) => p.id === pkgId);
      const target = targetPkg?.pendingTransfers.find((t) => t.id === transferId);
      if (!targetPkg || !target) return prev;

      const clearLocalPending = Boolean(target.isCurrentLocalStudent);
      return {
        ...prev,
        selfStudyPackages: prev.selfStudyPackages.map((pkg) =>
          pkg.id === pkgId
            ? {
                ...pkg,
                updatedAt: nowIso,
                pendingTransfers: pkg.pendingTransfers.filter((t) => t.id !== transferId),
              }
            : pkg
        ),
        studentEnrollment: clearLocalPending
          ? {
              ...prev.studentEnrollment,
              pendingPackageIds: (prev.studentEnrollment.pendingPackageIds || []).filter(
                (id) => id !== pkgId
              ),
            }
          : prev.studentEnrollment,
      };
    });
  }, []);

  const updateLearnerZalo = useCallback(
    (pkgId: string, learnerId: string, phone: string) => {
      mutatePackage(pkgId, (pkg) => ({
        ...pkg,
        learners: pkg.learners.map((l) =>
          l.id === learnerId
            ? {
                ...l,
                parentZalo: phone.trim(),
                parentConsent: phone.trim() ? true : l.parentConsent,
                parentZaloSubmittedAt: phone.trim() ? 'Giáo viên cập nhật hôm nay' : 'Chưa nhập',
              }
            : l
        ),
      }));
    },
    [mutatePackage]
  );

  const updateLearnerNote = useCallback(
    (pkgId: string, learnerId: string, note: string) => {
      mutatePackage(pkgId, (pkg) => ({
        ...pkg,
        learners: pkg.learners.map((l) => (l.id === learnerId ? { ...l, teacherNote: note } : l)),
      }));
    },
    [mutatePackage]
  );

  const toggleLearnerLocked = useCallback(
    (pkgId: string, learnerId: string) => {
      mutatePackage(pkgId, (pkg) => ({
        ...pkg,
        learners: pkg.learners.map((l) => (l.id === learnerId ? { ...l, locked: !l.locked } : l)),
      }));
    },
    [mutatePackage]
  );

  const removeLearnerFromPackage = useCallback(
    (pkgId: string, learnerId: string) => {
      mutatePackage(pkgId, (pkg) => ({
        ...pkg,
        learners: pkg.learners.filter((l) => l.id !== learnerId),
      }));
    },
    [mutatePackage]
  );

  const markLearnerReportSent = useCallback(
    (pkgId: string, learnerId: string, sent: boolean = true) => {
      mutatePackage(pkgId, (pkg) => ({
        ...pkg,
        learners: pkg.learners.map((l) =>
          l.id === learnerId
            ? {
                ...l,
                weeklyReportSent: sent,
                lastReportSentLabel: sent ? `Tuần ${pkg.reportWeekNumber} · vừa đánh dấu đã gửi` : l.lastReportSentLabel,
              }
            : l
        ),
      }));
    },
    [mutatePackage]
  );

  const addStageToPackage = useCallback(
    (pkgId: string, title: string, unlockDateLabel: string) => {
      mutatePackage(pkgId, (pkg) => {
        const nextIdx = pkg.stages.length + 1;
        const raw = title.trim();
        const shortTitle = raw.replace(/^Chặng\s*\d+\s*[·:\-–—]?\s*/i, '').trim() || `Chủ đề mới`;
        const fullTitle = raw
          ? /^Chặng\s*\d+/i.test(raw)
            ? raw
            : `Chặng ${nextIdx} · ${shortTitle}`
          : `Chặng ${nextIdx} · Chủ đề mới`;
        const cleanDate = unlockDateLabel.trim() || 'Chưa đặt lịch';
        return {
          ...pkg,
          stages: [
            ...pkg.stages,
            {
              id: `stage_${Date.now()}`,
              index: nextIdx,
              title: fullTitle,
              shortTitle,
              subtitle: '0 buổi',
              unlockDateLabel: cleanDate,
              unlockShortLabel: cleanDate === 'Chưa đặt lịch' ? 'Chưa mở' : `Mở ${cleanDate.split(' ')[0]}`,
              isUnlocked: false,
              status: 'locked',
              sessions: [],
            },
          ],
        };
      });
    },
    [mutatePackage]
  );

  const updateStageTitle = useCallback(
    (pkgId: string, stageId: string, newTitle: string) => {
      const raw = newTitle.trim();
      if (!raw) return;
      mutatePackage(pkgId, (pkg) => ({
        ...pkg,
        stages: pkg.stages.map((st) => {
          if (st.id !== stageId) return st;
          const shortTitle = raw.replace(/^Chặng\s*\d+\s*[·:\-–—]?\s*/i, '').trim() || raw;
          const fullTitle = /^Chặng\s*\d+/i.test(raw) ? raw : `Chặng ${st.index} · ${shortTitle}`;
          return { ...st, title: fullTitle, shortTitle };
        }),
      }));
    },
    [mutatePackage]
  );

  const deleteStageFromPackage = useCallback(
    (pkgId: string, stageId: string) => {
      mutatePackage(pkgId, (pkg) => {
        const remaining = pkg.stages
          .filter((st) => st.id !== stageId)
          .map((st, idx) => {
            const nextIndex = idx + 1;
            const shortTitle =
              st.shortTitle || st.title.replace(/^Chặng\s*\d+\s*[·:\-–—]?\s*/i, '').trim() || `Chặng ${nextIndex}`;
            return {
              ...st,
              index: nextIndex,
              title: `Chặng ${nextIndex} · ${shortTitle}`,
              shortTitle,
              sessions: st.sessions.map((ss, sIdx) => ({
                ...ss,
                stageIndex: nextIndex,
                sessionIndex: sIdx + 1,
                label: `Chặng ${nextIndex} · Buổi ${sIdx + 1}`,
                videoCode: `V${nextIndex}.${sIdx + 1}`,
              })),
            };
          });
        return { ...pkg, stages: remaining };
      });
    },
    [mutatePackage]
  );

  const addSessionToStage = useCallback(
    (pkgId: string, stageId: string, title?: string) => {
      mutatePackage(pkgId, (pkg) => ({
        ...pkg,
        stages: pkg.stages.map((st) => {
          if (st.id !== stageId) return st;
          const nextSessionIdx = st.sessions.length + 1;
          const cleanTitle = (title || '').trim() || `Buổi ${nextSessionIdx}`;
          const nextSessions = [
            ...st.sessions,
            {
              id: `s${st.index}_${nextSessionIdx}_${Date.now()}`,
              stageIndex: st.index,
              sessionIndex: nextSessionIdx,
              label: `Chặng ${st.index} · Buổi ${nextSessionIdx}`,
              shortLabel: `Buổi ${nextSessionIdx} · ${cleanTitle}`,
              title: cleanTitle,
              videoCode: `V${st.index}.${nextSessionIdx}`,
              videoDuration: '10 phút',
              videoUrl: '',
              videoWatched: false,
              videoProgressPercent: 0,
              status: st.isUnlocked ? ('in_progress' as const) : ('locked' as const),
              predictQuestions: [],
              problems: [],
            },
          ];
          return {
            ...st,
            subtitle: `${nextSessions.length} buổi`,
            sessions: nextSessions,
          };
        }),
      }));
    },
    [mutatePackage]
  );

  const deleteSessionFromStage = useCallback(
    (pkgId: string, stageId: string, sessionId: string) => {
      mutatePackage(pkgId, (pkg) => ({
        ...pkg,
        stages: pkg.stages.map((st) => {
          if (st.id !== stageId) return st;
          const nextSessions = st.sessions
            .filter((ss) => ss.id !== sessionId)
            .map((ss, idx) => {
              const sIdx = idx + 1;
              return {
                ...ss,
                sessionIndex: sIdx,
                label: `Chặng ${st.index} · Buổi ${sIdx}`,
                shortLabel: `Buổi ${sIdx} · ${ss.title}`,
                videoCode: `V${st.index}.${sIdx}`,
              };
            });
          return {
            ...st,
            subtitle: `${nextSessions.length} buổi`,
            sessions: nextSessions,
          };
        }),
      }));
    },
    [mutatePackage]
  );

  const updateSessionDraft = useCallback(
    (
      pkgId: string,
      sessionId: string,
      patch: {
        title?: string;
        videoUrl?: string;
        predictQuestions?: Array<{ id: string; prompt: string; expectedAnswer: string; explanation?: string }>;
      }
    ) => {
      mutatePackage(pkgId, (pkg) => ({
        ...pkg,
        stages: pkg.stages.map((st) => ({
          ...st,
          sessions: st.sessions.map((ss) => {
            if (ss.id !== sessionId) return ss;
            const nextTitle = patch.title !== undefined ? patch.title : ss.title;
            return {
              ...ss,
              title: nextTitle,
              shortLabel: `Buổi ${ss.sessionIndex} · ${nextTitle}`,
              videoUrl: patch.videoUrl !== undefined ? patch.videoUrl : ss.videoUrl,
              predictQuestions:
                patch.predictQuestions !== undefined
                  ? patch.predictQuestions.map((pq) => ({ ...pq }))
                  : ss.predictQuestions,
            };
          }),
        })),
      }));
    },
    [mutatePackage]
  );

  const addProblemToSession = useCallback(
    (pkgId: string, sessionId: string, problem: Omit<SelfStudyProblem, 'id'>) => {
      mutatePackage(pkgId, (pkg) => ({
        ...pkg,
        stages: pkg.stages.map((st) => ({
          ...st,
          sessions: st.sessions.map((ss) =>
            ss.id !== sessionId
              ? ss
              : {
                  ...ss,
                  problems: [...ss.problems, { ...problem, id: `ssp_${Date.now()}` }],
                }
          ),
        })),
      }));
    },
    [mutatePackage]
  );

  const removeProblemFromSession = useCallback(
    (pkgId: string, sessionId: string, problemId: string) => {
      mutatePackage(pkgId, (pkg) => ({
        ...pkg,
        stages: pkg.stages.map((st) => ({
          ...st,
          sessions: st.sessions.map((ss) =>
            ss.id !== sessionId
              ? ss
              : {
                  ...ss,
                  problems: ss.problems.filter((pr) => pr.id !== problemId),
                }
          ),
        })),
      }));
    },
    [mutatePackage]
  );

  const updateProblemHints = useCallback(
    (pkgId: string, problemCode: string, hints: SelfStudyProblemHints, testNotes: SelfStudyTestNote[]) => {
      mutatePackage(pkgId, (pkg) => ({
        ...pkg,
        stages: pkg.stages.map((st) => ({
          ...st,
          sessions: st.sessions.map((ss) => ({
            ...ss,
            problems: ss.problems.map((pr) =>
              pr.code === problemCode ? { ...pr, hints, testNotes } : pr
            ),
          })),
        })),
      }));
    },
    [mutatePackage]
  );

  const setStageLockState = useCallback(
    (pkgId: string, stageIdOrExam: string | 'exam', unlock: boolean) => {
      mutatePackage(pkgId, (pkg) => {
        if (stageIdOrExam === 'exam') {
          return {
            ...pkg,
            finalExam: { ...pkg.finalExam, isUnlocked: unlock },
          };
        }
        return {
          ...pkg,
          stages: pkg.stages.map((st) => {
            if (st.id !== stageIdOrExam) return st;
            if (unlock) {
              const allDone = st.sessions.length > 0 && st.sessions.every((ss) => ss.status === 'done');
              return {
                ...st,
                isUnlocked: true,
                status: allDone ? 'done' : 'in_progress',
                unlockShortLabel: 'Đã mở',
                sessions: st.sessions.map((ss, i) =>
                  i === 0 && ss.status === 'locked' ? { ...ss, status: 'in_progress' } : ss
                ),
              };
            }
            return {
              ...st,
              isUnlocked: false,
              status: 'locked',
              unlockShortLabel:
                st.unlockDateLabel && st.unlockDateLabel !== 'Chưa đặt lịch'
                  ? `Mở ${st.unlockDateLabel.split(' ')[0]}`
                  : 'Đang khóa',
              sessions: st.sessions.map((ss) =>
                ss.status === 'done' ? ss : { ...ss, status: 'locked' }
              ),
            };
          }),
        };
      });
    },
    [mutatePackage]
  );

  const unlockStageNow = useCallback(
    (pkgId: string, stageIndex: number | 'exam') => {
      if (stageIndex === 'exam') {
        setStageLockState(pkgId, 'exam', true);
        return;
      }
      const targetPkg = state.selfStudyPackages.find((p) => p.id === pkgId);
      const targetStage = targetPkg?.stages.find((s) => s.index === stageIndex);
      if (targetStage) {
        setStageLockState(pkgId, targetStage.id, true);
      }
    },
    [state.selfStudyPackages, setStageLockState]
  );

  const updateStageUnlockDate = useCallback(
    (pkgId: string, stageIndex: number | 'exam', newDateLabel: string) => {
      mutatePackage(pkgId, (pkg) => {
        if (stageIndex === 'exam') {
          return {
            ...pkg,
            finalExam: { ...pkg.finalExam, unlockDateLabel: newDateLabel },
          };
        }
        return {
          ...pkg,
          stages: pkg.stages.map((st) =>
            st.index === stageIndex
              ? { ...st, unlockDateLabel: newDateLabel, unlockShortLabel: `Mở ${newDateLabel.split(' ')[0]}` }
              : st
          ),
        };
      });
    },
    [mutatePackage]
  );

  const resolvePauseRequest = useCallback(
    (pkgId: string, requestId: string, decision: 'approved' | 'rejected') => {
      mutatePackage(pkgId, (pkg) => ({
        ...pkg,
        pauseRequests: pkg.pauseRequests.map((r) => (r.id === requestId ? { ...r, status: decision } : r)),
      }));
      if (decision === 'approved') {
        setState((prev) => ({
          ...prev,
          studentEnrollment: {
            ...prev.studentEnrollment,
            pauseUsedCount: Math.min(prev.studentEnrollment.pauseMaxCount, prev.studentEnrollment.pauseUsedCount + 1),
            activePauseNote: 'Yêu cầu bảo lưu đã được thầy duyệt.',
          },
        }));
      }
    },
    [mutatePackage]
  );

  const markQuestionAnswered = useCallback(
    (pkgId: string, questionId: string) => {
      mutatePackage(pkgId, (pkg) => ({
        ...pkg,
        questions: pkg.questions.map((q) => (q.id === questionId ? { ...q, status: 'answered' } : q)),
      }));
    },
    [mutatePackage]
  );

  const toggleQuestionCommonSolution = useCallback(
    (pkgId: string, questionId: string) => {
      mutatePackage(pkgId, (pkg) => ({
        ...pkg,
        questions: pkg.questions.map((q) =>
          q.id === questionId ? { ...q, addedToCommonSolution: !q.addedToCommonSolution } : q
        ),
      }));
    },
    [mutatePackage]
  );

  const resetAllLocalDemoData = useCallback(() => {
    setState(resetUnifiedLocalState());
  }, []);

  const enrolledPackageIds = useMemo(
    () => state.studentEnrollment.enrolledPackageIds || [],
    [state.studentEnrollment.enrolledPackageIds]
  );

  const pendingPackageIds = useMemo(
    () => state.studentEnrollment.pendingPackageIds || [],
    [state.studentEnrollment.pendingPackageIds]
  );

  const enrolledPackages = useMemo(
    () => state.selfStudyPackages.filter((p) => enrolledPackageIds.includes(p.id)),
    [state.selfStudyPackages, enrolledPackageIds]
  );

  const courseSummaries = useMemo(
    () =>
      state.selfStudyPackages.map((p) =>
        computeCourseSummary(p, enrolledPackageIds, pendingPackageIds)
      ),
    [state.selfStudyPackages, enrolledPackageIds, pendingPackageIds]
  );

  const classAcademicProfiles = useMemo(
    () => state.classAcademicProfiles || {},
    [state.classAcademicProfiles]
  );

  const getLinkedCoursesForClass = useCallback(
    (classId: string): { profile: ClassAcademicProfile | null; courses: CourseSummary[] } => {
      const profile = classAcademicProfiles[classId] || null;
      if (!profile || !Array.isArray(profile.linkedCourseIds) || profile.linkedCourseIds.length === 0) {
        return { profile, courses: [] };
      }
      const summaryMap = new Map(courseSummaries.map((c) => [c.id, c]));
      const courses = profile.linkedCourseIds
        .map((id) => summaryMap.get(id))
        .filter((c): c is CourseSummary => Boolean(c));
      return { profile, courses };
    },
    [classAcademicProfiles, courseSummaries]
  );

  const getCompanionClassesForCourse = useCallback(
    (
      courseId: string,
      enrolledClassIds: string[]
    ): { includedByClassIds: string[]; recommendedByClassIds: string[] } => {
      const includedByClassIds: string[] = [];
      const recommendedByClassIds: string[] = [];
      enrolledClassIds.forEach((cid) => {
        const prof = classAcademicProfiles[cid];
        if (!prof || !Array.isArray(prof.linkedCourseIds)) return;
        if (!prof.linkedCourseIds.includes(courseId)) return;
        if (prof.includeCourseAccess) {
          includedByClassIds.push(cid);
        } else {
          recommendedByClassIds.push(cid);
        }
      });
      return { includedByClassIds, recommendedByClassIds };
    },
    [classAcademicProfiles]
  );

  const activeSelfStudyPackage =
    state.selfStudyPackages.find((p) => p.id === state.studentEnrollment.packageId) ||
    enrolledPackages[0] ||
    state.selfStudyPackages[0] ||
    null;

  return (
    <UnifiedFeatureContext.Provider
      value={{
        state,
        examSets: state.examSets,
        unlockedExamSetIds: state.unlockedExamSetIds,
        pendingExamSetIds: state.pendingExamSetIds || [],
        demoExamScores: state.demoExamScores,
        selfStudyPackages: state.selfStudyPackages,
        activeSelfStudyPackage,
        paymentConfig: state.paymentConfig,
        classPaymentSettings: state.classPaymentSettings || {},
        classAcademicProfiles,
        enrolledPackageIds,
        pendingPackageIds,
        enrolledPackages,
        courseSummaries,
        studentEnrollment: state.studentEnrollment,
        createExamSet,
        updateExamSet,
        deleteExamSet,
        addPaperToExamSet,
        updatePaperProblems,
        renamePaperInExamSet,
        assignClassesToExamSet,
        unassignClassFromExamSet,
        unlockExamSetByCode,
        requestExamSetAccess,
        cancelExamSetRequest,
        approveExamSetRequest,
        rejectExamSetRequest,
        enrollSelfStudy,
        enrollCourseByCode,
        submitCourseTransferRequest,
        cancelCourseTransferRequest,
        leaveCourse,
        setActiveCourseId,
        setStudentDeviceType,
        toggleSession0Step,
        markSessionVideoWatched,
        answerPredictOutput,
        recordSelfStudySubmission,
        submitSelfStudyQuestion,
        submitPauseRequest,
        updateFinalExamProblemStatus,
        submitFinalExam,
        resetFinalExam,
        updatePaymentConfig,
        setClassPaymentSetting,
        setClassAcademicProfile,
        seedInitialClassCourseLink,
        getLinkedCoursesForClass,
        getCompanionClassesForCourse,
        createSelfStudyPackage,
        updateSelfStudyPackage,
        deleteSelfStudyPackage,
        confirmPendingTransfer,
        rejectPendingTransfer,
        updateLearnerZalo,
        updateLearnerNote,
        toggleLearnerLocked,
        removeLearnerFromPackage,
        markLearnerReportSent,
        addStageToPackage,
        updateStageTitle,
        deleteStageFromPackage,
        addSessionToStage,
        deleteSessionFromStage,
        updateSessionDraft,
        addProblemToSession,
        removeProblemFromSession,
        updateProblemHints,
        unlockStageNow,
        setStageLockState,
        updateStageUnlockDate,
        resolvePauseRequest,
        markQuestionAnswered,
        toggleQuestionCommonSolution,
        resetAllLocalDemoData,
      }}
    >
      {children}
    </UnifiedFeatureContext.Provider>
  );
};

export function useUnifiedFeatures(): UnifiedFeatureContextValue {
  const ctx = useContext(UnifiedFeatureContext);
  if (!ctx) {
    throw new Error('useUnifiedFeatures must be used within UnifiedFeatureProvider');
  }
  return ctx;
}
