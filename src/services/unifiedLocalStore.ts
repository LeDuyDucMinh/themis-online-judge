import type {
  ClassAcademicProfile,
  ClassPaymentSetting,
  CoursePaymentConfig,
  ExamSet,
  UnifiedLocalState,
} from '../types/unified';

const STORAGE_KEY = 'faminh_unified_local_preview_v1';
const CURRENT_VERSION = 2;

export const DEFAULT_COURSE_PAYMENT_CONFIG: CoursePaymentConfig = {
  bankName: 'Techcombank',
  bankAccountNumber: '1903 xxxx xxxx 01',
  accountHolder: 'LE DUY DUC MINH',
  qrImageUrl: '',
  note: 'Chuyển khoản xong bấm "Tôi đã chuyển khoản — Gửi duyệt", giáo viên đối chiếu sao kê và duyệt mở quyền truy cập trực tiếp.',
  updatedAt: '2026-12-02T08:00:00.000Z',
};

function createInitialExamSets(): ExamSet[] {
  return [
    {
      id: 'examset_bo_de_so_1',
      name: 'Bộ Đề Số 1',
      description: '10 đề thi HSG Tin học các tỉnh · làm trực tiếp trên web · có test mẫu',
      createdAt: '2026-11-18T08:00:00.000Z',
      accessMode: 'both',
      assignedClassIds: [],
      assignedClassNames: ['CPP04'],
      joinCode: '93VLKG',
      papers: [
        {
          id: 'paper_1_1',
          name: 'Đề số 1',
          order: 1,
          timeLimitMinutes: 90,
          problemIds: ['TONGDC', 'TONGCOT', 'SECOND', 'MAXDUONG'],
          fallbackProblems: [
            {
              id: 'demo_tongdc',
              code: 'TONGDC',
              title: 'Tổng đường chéo',
              difficulty: 'Dễ',
              totalPoints: 10,
              timeLimit: 1,
              memoryLimit: 1024,
              description:
                'Cho ma trận vuông kích thước $n \\times n$. Tính tổng các phần tử nằm trên đường chéo chính.',
            },
            {
              id: 'demo_tongcot',
              code: 'TONGCOT',
              title: 'Tổng từng cột',
              difficulty: 'Dễ',
              totalPoints: 10,
              timeLimit: 1,
              memoryLimit: 1024,
              description: 'Cho ma trận $m \\times n$. Tính tổng các phần tử trên mỗi cột.',
            },
            {
              id: 'demo_second',
              code: 'SECOND',
              title: 'Số lớn thứ hai',
              difficulty: 'Dễ',
              totalPoints: 10,
              timeLimit: 1,
              memoryLimit: 1024,
              description: 'Tìm giá trị lớn thứ hai khác nhau trong mảng gồm $n$ số nguyên.',
            },
            {
              id: 'demo_maxduong',
              code: 'MAXDUONG',
              title: 'Đoạn con dương dài nhất',
              difficulty: 'Trung bình',
              totalPoints: 10,
              timeLimit: 1,
              memoryLimit: 1024,
              description: 'Tìm độ dài đoạn con liên tiếp gồm toàn số nguyên dương dài nhất.',
            },
          ],
        },
        {
          id: 'paper_1_2',
          name: 'Đề số 2',
          order: 2,
          timeLimitMinutes: 90,
          problemIds: ['ROTARRAY', 'SORTARR', 'SAMEARR', 'DOCNHAT1'],
          fallbackProblems: [
            {
              id: 'demo_rotarray',
              code: 'ROTARRAY',
              title: 'Xoay mảng k bước',
              difficulty: 'Dễ',
              totalPoints: 10,
              timeLimit: 1,
              memoryLimit: 1024,
            },
            {
              id: 'demo_sortarr',
              code: 'SORTARR',
              title: 'Sắp xếp mảng tăng dần',
              difficulty: 'Dễ',
              totalPoints: 10,
              timeLimit: 1,
              memoryLimit: 1024,
            },
            {
              id: 'demo_samearr',
              code: 'SAMEARR',
              title: 'Kiểm tra hai mảng bằng nhau',
              difficulty: 'Dễ',
              totalPoints: 10,
              timeLimit: 1,
              memoryLimit: 1024,
            },
            {
              id: 'demo_docnhat1',
              code: 'DOCNHAT1',
              title: 'Phần tử xuất hiện đúng một lần',
              difficulty: 'Trung bình',
              totalPoints: 10,
              timeLimit: 1,
              memoryLimit: 1024,
            },
          ],
        },
        {
          id: 'paper_1_3',
          name: 'Đề số 3',
          order: 3,
          timeLimitMinutes: 90,
          problemIds: ['TONG2SO', 'SORT1', 'MAXSUM'],
          fallbackProblems: [
            {
              id: 'demo_tong2so',
              code: 'TONG2SO',
              title: 'Tổng hai số',
              difficulty: 'Dễ',
              totalPoints: 10,
              timeLimit: 1,
              memoryLimit: 1024,
            },
            {
              id: 'demo_sort1',
              code: 'SORT1',
              title: 'Sắp xếp cơ bản',
              difficulty: 'Dễ',
              totalPoints: 10,
              timeLimit: 1,
              memoryLimit: 1024,
            },
            {
              id: 'demo_maxsum',
              code: 'MAXSUM',
              title: 'Tổng đoạn con lớn nhất',
              difficulty: 'Trung bình',
              totalPoints: 10,
              timeLimit: 1,
              memoryLimit: 1024,
            },
          ],
        },
        {
          id: 'paper_1_4',
          name: 'Đề số 4',
          order: 4,
          timeLimitMinutes: 90,
          problemIds: ['FIB', 'GCD', 'PRIME', 'AVERAGE'],
          fallbackProblems: [
            {
              id: 'demo_fib',
              code: 'FIB',
              title: 'Số Fibonacci thứ n',
              difficulty: 'Dễ',
              totalPoints: 10,
              timeLimit: 1,
              memoryLimit: 1024,
            },
            {
              id: 'demo_gcd',
              code: 'GCD',
              title: 'Ước chung lớn nhất',
              difficulty: 'Dễ',
              totalPoints: 10,
              timeLimit: 1,
              memoryLimit: 1024,
            },
            {
              id: 'demo_prime',
              code: 'PRIME',
              title: 'Kiểm tra nguyên tố',
              difficulty: 'Trung bình',
              totalPoints: 10,
              timeLimit: 1,
              memoryLimit: 1024,
            },
            {
              id: 'demo_average',
              code: 'AVERAGE',
              title: 'Trung bình cộng',
              difficulty: 'Dễ',
              totalPoints: 10,
              timeLimit: 1,
              memoryLimit: 1024,
            },
          ],
        },
        {
          id: 'paper_1_5',
          name: 'Đề số 5',
          order: 5,
          timeLimitMinutes: 90,
          problemIds: ['STRREV', 'COUNTA', 'ARRPALIN', 'ARRZIP'],
          fallbackProblems: [
            {
              id: 'demo_strrev',
              code: 'STRREV',
              title: 'Đảo ngược xâu',
              difficulty: 'Dễ',
              totalPoints: 10,
              timeLimit: 1,
              memoryLimit: 1024,
            },
            {
              id: 'demo_counta',
              code: 'COUNTA',
              title: 'Đếm ký tự chữ cái',
              difficulty: 'Dễ',
              totalPoints: 10,
              timeLimit: 1,
              memoryLimit: 1024,
            },
            {
              id: 'demo_arrpalin',
              code: 'ARRPALIN',
              title: 'Mảng đối xứng',
              difficulty: 'Dễ',
              totalPoints: 10,
              timeLimit: 1,
              memoryLimit: 1024,
            },
            {
              id: 'demo_arrzip',
              code: 'ARRZIP',
              title: 'Nén mảng',
              difficulty: 'Trung bình',
              totalPoints: 10,
              timeLimit: 1,
              memoryLimit: 1024,
            },
          ],
        },
        ...[6, 7, 8, 9].map((num) => ({
          id: `paper_1_${num}`,
          name: `Đề số ${num}`,
          order: num,
          timeLimitMinutes: 90,
          problemIds: [`D${num}_B1`, `D${num}_B2`, `D${num}_B3`, `D${num}_B4`],
          fallbackProblems: [1, 2, 3, 4].map((bi) => ({
            id: `demo_d${num}_b${bi}`,
            code: `D${num}_B${bi}`,
            title: `Bài ${bi} · Đề số ${num}`,
            difficulty: bi <= 2 ? 'Dễ' : bi === 3 ? 'Trung bình' : 'Khó',
            totalPoints: 10,
            timeLimit: 1,
            memoryLimit: 1024,
          })),
        })),
        {
          id: 'paper_1_10',
          name: 'Đề số 10',
          order: 10,
          timeLimitMinutes: 90,
          problemIds: [],
          fallbackProblems: [],
        },
      ],
    },
  ];
}

export function createInitialUnifiedLocalState(): UnifiedLocalState {
  return {
    version: CURRENT_VERSION,
    examSets: createInitialExamSets(),
    unlockedExamSetIds: [],
    pendingExamSetIds: [],
    paymentConfig: { ...DEFAULT_COURSE_PAYMENT_CONFIG },
    classPaymentSettings: {},
    classAcademicProfiles: {},
  };
}

function normalizeAndCompactState(parsed: any): UnifiedLocalState {
  const rawExamSets: ExamSet[] = Array.isArray(parsed.examSets) ? parsed.examSets : [];
  // Lọc bỏ Bộ Đề Số 2 mẫu nếu có từ v1, giữ lại Bộ Đề Số 1 và các bộ đề thật do GV tạo
  const filteredSets = rawExamSets.filter((es) => es && es.id !== 'examset_bo_de_so_2');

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
