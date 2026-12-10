import type {
  ClassAcademicProfile,
  ClassPaymentSetting,
  CoursePaymentConfig,
  ExamSet,
  UnifiedLocalState,
} from '../types/unified';

const STORAGE_KEY = 'faminh_unified_local_preview_v1';
const CURRENT_VERSION = 3;

export const DEFAULT_COURSE_PAYMENT_CONFIG: CoursePaymentConfig = {
  bankName: 'Techcombank',
  bankAccountNumber: '1903 xxxx xxxx 01',
  accountHolder: 'LE DUY DUC MINH',
  qrImageUrl: '',
  note: 'Chuyển khoản xong bấm "Tôi đã chuyển khoản — Gửi duyệt", giáo viên đối chiếu sao kê và duyệt mở quyền truy cập trực tiếp.',
  updatedAt: '2026-12-02T08:00:00.000Z',
};

export function createInitialUnifiedLocalState(): UnifiedLocalState {
  return {
    version: CURRENT_VERSION,
    examSets: [],
    unlockedExamSetIds: [],
    pendingExamSetIds: [],
    paymentConfig: { ...DEFAULT_COURSE_PAYMENT_CONFIG },
    classPaymentSettings: {},
    classAcademicProfiles: {},
  };
}

function normalizeAndCompactState(parsed: any): UnifiedLocalState {
  const rawExamSets: ExamSet[] = Array.isArray(parsed.examSets) ? parsed.examSets : [];
  // Loại bỏ toàn bộ bộ đề mẫu giả, chỉ giữ lại các bộ đề thật do giáo viên tự tạo
  const filteredSets = rawExamSets.filter(
    (es) => es && es.id !== 'examset_bo_de_so_1' && es.id !== 'examset_bo_de_so_2'
  );

  const normalizedExamSets: ExamSet[] = filteredSets.map((es) => ({
    ...es,
    requirePayment: Boolean(es.requirePayment),
    pendingRequests: Array.isArray(es.pendingRequests) ? es.pendingRequests : [],
  }));

  const validExamSetIds = new Set(normalizedExamSets.map((e) => e.id));
  const unlockedExamSetIds = Array.isArray(parsed.unlockedExamSetIds)
    ? parsed.unlockedExamSetIds.filter((id: string) => validExamSetIds.has(id))
    : [];
  const unlockedSet = new Set(unlockedExamSetIds);

  const rawPendingExamIds = Array.isArray(parsed.pendingExamSetIds) ? parsed.pendingExamSetIds : [];
  const pendingFromReqs = normalizedExamSets
    .filter((es) => (es.pendingRequests || []).some((r) => Boolean(r.isCurrentLocalStudent)))
    .map((es) => es.id);
  const pendingExamSetIds = Array.from(new Set([...rawPendingExamIds, ...pendingFromReqs])).filter(
    (id) => validExamSetIds.has(id) && !unlockedSet.has(id)
  );

  const paymentConfig: CoursePaymentConfig = {
    ...DEFAULT_COURSE_PAYMENT_CONFIG,
    ...(parsed.paymentConfig || {}),
  };

  const classPaymentSettings: Record<string, ClassPaymentSetting> =
    parsed.classPaymentSettings && typeof parsed.classPaymentSettings === 'object'
      ? parsed.classPaymentSettings
      : {};

  const rawProfiles =
    parsed.classAcademicProfiles && typeof parsed.classAcademicProfiles === 'object'
      ? parsed.classAcademicProfiles
      : {};
  const classAcademicProfiles: Record<string, ClassAcademicProfile> = {};
  Object.entries(rawProfiles).forEach(([cid, prof]: [string, any]) => {
    if (!prof || typeof prof !== 'object') return;
    classAcademicProfiles[cid] = {
      formatLabel:
        typeof prof.formatLabel === 'string' && prof.formatLabel.trim()
          ? prof.formatLabel.trim()
          : undefined,
      scheduleLabel:
        typeof prof.scheduleLabel === 'string' && prof.scheduleLabel.trim()
          ? prof.scheduleLabel.trim()
          : undefined,
      targetAudience:
        typeof prof.targetAudience === 'string' && prof.targetAudience.trim()
          ? prof.targetAudience.trim()
          : undefined,
    };
  });

  return {
    version: CURRENT_VERSION,
    examSets: normalizedExamSets,
    unlockedExamSetIds,
    pendingExamSetIds,
    paymentConfig,
    classPaymentSettings,
    classAcademicProfiles,
  };
}

export function loadUnifiedLocalState(): UnifiedLocalState {
  try {
    if (typeof localStorage === 'undefined') {
      return createInitialUnifiedLocalState();
    }
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seed = createInitialUnifiedLocalState();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.examSets)) {
      const seed = createInitialUnifiedLocalState();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }
    const migrated = normalizeAndCompactState(parsed);
    if (parsed.version !== CURRENT_VERSION) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
    }
    return migrated;
  } catch {
    return createInitialUnifiedLocalState();
  }
}

export function saveUnifiedLocalState(state: UnifiedLocalState): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    }
  } catch {
    // Bỏ qua lỗi quota
  }
}

export function resetUnifiedLocalState(): UnifiedLocalState {
  const seed = createInitialUnifiedLocalState();
  saveUnifiedLocalState(seed);
  return seed;
}

export function generateShortCode(length: number = 6): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < length; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}
