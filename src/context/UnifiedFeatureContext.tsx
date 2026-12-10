import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, type ReactNode } from 'react';
import type {
  ClassAcademicProfile,
  ClassPaymentSetting,
  CoursePaymentConfig,
  ExamSet,
  ExamPaper,
  UnifiedLocalState,
} from '../types/unified';
import {
  loadUnifiedLocalState,
  saveUnifiedLocalState,
  generateShortCode,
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
  paymentConfig: CoursePaymentConfig;
  classPaymentSettings: Record<string, ClassPaymentSetting>;
  classAcademicProfiles: Record<string, ClassAcademicProfile>;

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

  // Thanh toán & Hồ sơ lớp học (GV)
  updatePaymentConfig: (patch: Partial<CoursePaymentConfig>) => void;
  setClassPaymentSetting: (classId: string, setting: ClassPaymentSetting) => void;
  setClassAcademicProfile: (classId: string, profile: ClassAcademicProfile) => void;
}

const UnifiedFeatureContext = createContext<UnifiedFeatureContextValue | undefined>(undefined);

export const UnifiedFeatureProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [state, setState] = useState<UnifiedLocalState>(() => loadUnifiedLocalState());

  useEffect(() => {
    saveUnifiedLocalState(state);
  }, [state]);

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
        return { success: false, message: `Không tìm thấy bộ đề nào với mã "${clean}".` };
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

  // ---------------- THANH TOÁN & HỒ SƠ LỚP ----------------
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
    setState((prev) => ({
      ...prev,
      classAcademicProfiles: {
        ...(prev.classAcademicProfiles || {}),
        [classId]: {
          formatLabel: (profile.formatLabel || '').trim() || undefined,
          scheduleLabel: (profile.scheduleLabel || '').trim() || undefined,
          targetAudience: (profile.targetAudience || '').trim() || undefined,
        },
      },
    }));
  }, []);

  const classAcademicProfiles = useMemo(
    () => state.classAcademicProfiles || {},
    [state.classAcademicProfiles]
  );

  return (
    <UnifiedFeatureContext.Provider
      value={{
        state,
        examSets: state.examSets,
        unlockedExamSetIds: state.unlockedExamSetIds,
        pendingExamSetIds: state.pendingExamSetIds || [],
        paymentConfig: state.paymentConfig,
        classPaymentSettings: state.classPaymentSettings || {},
        classAcademicProfiles,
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
        updatePaymentConfig,
        setClassPaymentSetting,
        setClassAcademicProfile,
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
