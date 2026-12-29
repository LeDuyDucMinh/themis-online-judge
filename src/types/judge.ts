export type UserRole = 'ADMIN' | 'TEACHER' | 'USER';
export type AccountRole = 'admin' | 'teacher' | 'student';
export type AdminWorkspaceMode = 'admin' | 'teacher';

export interface StudentUser {
  id: string;
  fullName: string; // Họ và tên người dùng (ví dụ: "Nguyễn Văn An")
  username: string; // Tên đăng nhập hoặc Email
  email?: string; // Email tài khoản Supabase Auth
  password?: string; // Mật khẩu (nếu có)
  role?: AccountRole; // Vai trò hệ thống: 'admin' | 'teacher' | 'student'
  createdAt: string;
}

export type Verdict = 'AC' | 'WA' | 'TLE' | 'RTE' | 'MLE' | 'CE' | 'SYS' | 'PENDING' | 'RUNNING';

export interface TestCase {
  id: string;
  name: string; // e.g. "Test #01", "Test #02"
  input: string;
  expectedOutput: string;
  points: number; // Điểm của test này (ví dụ: 1.0 hoặc 10)
  isHidden?: boolean; // Test ẩn hay hiện
  explanation?: string;
}

export interface VideoConfig {
  enabled: boolean;
  type: 'youtube' | 'drive' | 'direct';
  url: string; // YouTube URL, Drive URL, or mp4 direct link
  title?: string;
  unlockRule: 'always' | 'after_submission' | 'full_score';
}

export interface SampleIO {
  id: string;
  input: string;
  output: string;
  explanation?: string;
}

export interface Classroom {
  id: string;
  className: string;
  description: string;
  teacherId: string;
  coTeacherIds?: string[]; // Danh sách email giáo viên đồng giảng dạy lớp này (chỉ FAMINH Admin chỉnh sửa)
  joinCode: string; // Mã tham gia lớp (6 ký tự viết hoa)
  createdAt: string;
}

export interface ClassStudent {
  classId: string;
  studentId: string;
  studentName?: string;
  studentUsername?: string;
  studentEmail?: string;
  joinedAt: string;
  status?: 'pending' | 'approved' | 'rejected';
  expiresAt?: string | null; // ISO hạn tham gia lớp (null/undefined = không giới hạn)
}

export interface Problem {
  id: string;
  code: string; // Mã bài, ví dụ: "TONG2SO", "PRIME", "SUBARRAY"
  title: string;
  classId?: string; // ID lớp học sở hữu bài tập này (Multi-Classroom)
  topicId: string;
  difficulty: string; // Tự do cho Admin đặt (Dễ, Trung bình, Khó, HSG Tỉnh, Olympic...)
  timeLimit: number; // Giây, e.g. 1.0
  memoryLimit: number; // Megabytes, e.g. 1024
  totalPoints: number; // Thang điểm: 10 hoặc 100
  description: string; // Markdown + LaTeX math ($...$, $$...$$)
  inputFormat: string;
  outputFormat: string;
  constraints: string;
  samples: SampleIO[];
  testCases: TestCase[];
  videoConfig: VideoConfig;
  author?: string;
  teacherId?: string; // Email hoặc ID của Giáo viên sở hữu bài tập
  createdAt: string;
  updatedAt: string;
  // Đính kèm file đề gốc (.docx hoặc .pdf) để giữ nguyên 100% định dạng đề thi
  attachedFile?: {
    name: string;
    size: number;
    type: 'docx' | 'pdf';
    dataUrl?: string; // File base64 để tải về hoặc hiển thị trực tiếp
    rawHtml?: string; // HTML giữ nguyên bảng biểu, định dạng từ Word
  };
  // Templates code mẫu cho học sinh
  starterCode?: {
    cpp?: string;
    python?: string;
    pascal?: string;
    java?: string;
  };
}

export interface Topic {
  id: string;
  name: string; // e.g. "Mảng 1 chiều", "Số học & Nguyên tố", "Quy hoạch động"
  description?: string;
  order: number;
  icon?: string;
  classId?: string; // (Tương thích ngược) ID lớp học nếu chỉ gán 1 lớp ('ALL' là tất cả các lớp của giáo viên đó)
  classIds?: string[]; // Danh sách các ID lớp học được giao chủ đề này (Hỗ trợ tích chọn nhiều lớp)
  teacherId?: string; // Email hoặc ID của Giáo viên sở hữu chủ đề
}

export interface TestResult {
  testId: string;
  testName: string;
  verdict: Verdict;
  time: number; // Giây (e.g. 0.04)
  memory: number; // Megabytes (e.g. 3.2)
  pointsEarned: number;
  maxPoints: number;
  actualOutput?: string;
  expectedOutput?: string;
  errorMessage?: string;
  errorLog?: string;
}

export interface Submission {
  id: string;
  problemId: string;
  problemCode: string;
  problemTitle: string;
  classId?: string; // Lớp học liên kết với bài nộp
  userId: string;
  userName: string;
  language: 'cpp' | 'python' | 'pascal' | 'java';
  sourceCode: string;
  submittedAt: string;
  status: 'PENDING' | 'RUNNING' | 'COMPLETED' | 'ERROR';
  totalPointsEarned: number;
  maxTotalPoints: number;
  passedCount: number;
  totalTests: number;
  overallVerdict: Verdict;
  executionTime: number; // Tổng hoặc max thời gian chạy
  memory: number;
  compilationMessage?: string;
  testResults: TestResult[];
  freopenHandled?: boolean; // Cờ báo đã xử lý freopen
}

export interface UserStats {
  solvedCount: number;
  attemptedCount: number;
  totalSubmissions: number;
  pointsAccumulated: number;
}

export type BannerLinkType = 'none' | 'internal' | 'external';

export interface HomeBanner {
  id: string;
  title: string;
  imageUrl?: string;
  linkType: BannerLinkType;
  targetClassId?: string;
  targetProblemId?: string;
  externalUrl?: string;
  audienceClassId: string; // 'ALL' = Tất cả học sinh, hoặc ID lớp học cụ thể
  startDate?: string; // YYYY-MM-DD
  endDate?: string; // YYYY-MM-DD
  isActive: boolean;
  order: number;
  createdAt: string;
  updatedAt: string;
}

export type ExamBackgroundType = 'color' | 'image';
export type ExamExpireBehavior = 'ongoing_1d' | 'hide_immediately' | 'keep_ended';

export interface ExamCountdown {
  id: string;
  title: string; // Ví dụ: "Thi HSG cấp huyện"
  note?: string; // Địa điểm, phòng thi... (không bắt buộc)
  examDate: string; // YYYY-MM-DD (giờ Việt Nam UTC+7)
  examTime: string; // HH:mm (ví dụ "07:30")
  bgType: ExamBackgroundType;
  bgColor: string; // Mã màu HEX (ví dụ "#18181B", "#D32F2F")
  bgImageUrl?: string; // Data URL ảnh nền tùy chọn (tự làm tối nhẹ)
  audienceClassId: string; // 'ALL' = Tất cả học sinh, hoặc ID lớp cụ thể
  expireBehavior: ExamExpireBehavior;
  isActive: boolean; // Đang hiện trên trang chủ học sinh
  createdAt: string;
  updatedAt: string;
}

/**
 * Chuẩn hóa định danh chủ sở hữu (Giáo viên / Admin).
 * Dữ liệu gốc chưa gắn chủ sở hữu hoặc gắn 'admin' mặc định thuộc về giáo viên gốc leduyducminh@gmail.com
 */
export function normalizeOwnerEmail(owner?: string | null): string {
  const clean = (owner || '').trim().toLowerCase();
  if (!clean || clean === 'admin' || clean === 'abf4d6f8-b481-490b-b36e-5fbb30409d48') {
    return 'leduyducminh@gmail.com';
  }
  if (clean === '44a78249-dd15-4011-b1de-e8190b4352fa') {
    return 'minh.ldd2610979@sis.hust.edu.vn';
  }
  return clean;
}

/**
 * Kiểm tra xem một tài nguyên (Lớp học, Chủ đề, Bài tập) có thuộc quyền sở hữu của Giáo viên hiện tại không
 */
export function isResourceOwnedByTeacher(
  resourceOwner: string | undefined | null,
  teacherEmail?: string | null,
  teacherId?: string | null
): boolean {
  const normResource = normalizeOwnerEmail(resourceOwner);
  const normTeacherEmail = (teacherEmail || '').trim().toLowerCase();
  const normTeacherId = (teacherId || '').trim().toLowerCase();

  if (normTeacherEmail && normResource === normTeacherEmail) return true;
  if (normTeacherId && normResource === normalizeOwnerEmail(normTeacherId)) return true;
  return false;
}

/**
 * Chuẩn hóa danh sách email giáo viên đồng giảng dạy (loại trùng, loại email không hợp lệ và loại giáo viên chủ lớp).
 */
export function normalizeCoTeacherIds(
  list?: string[] | null,
  ownerEmail?: string | null
): string[] {
  if (!Array.isArray(list) || list.length === 0) return [];
  const cleanOwner = ownerEmail ? normalizeOwnerEmail(ownerEmail) : '';
  const seen = new Set<string>();
  const out: string[] = [];

  for (const raw of list) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim().toLowerCase();
    if (!trimmed || !trimmed.includes('@')) continue;
    const norm = normalizeOwnerEmail(trimmed);
    if (!norm || !norm.includes('@')) continue;
    if (cleanOwner && norm === cleanOwner) continue;
    if (!seen.has(norm)) {
      seen.add(norm);
      out.push(norm);
    }
  }
  return out;
}

/**
 * Kiểm tra xem người dùng có phải là Giáo viên chủ lớp (sở hữu chính) của lớp học hay không.
 */
export function isClassOwner(
  classroom: Pick<Classroom, 'teacherId'> | null | undefined,
  teacherEmail?: string | null,
  teacherId?: string | null
): boolean {
  if (!classroom) return false;
  return isResourceOwnedByTeacher(classroom.teacherId, teacherEmail, teacherId);
}

/**
 * Kiểm tra xem giáo viên có được phân công giảng dạy lớp học (là chủ lớp hoặc đồng giảng dạy) hay không.
 */
export function isTeacherAssignedToClass(
  classroom: Pick<Classroom, 'teacherId' | 'coTeacherIds'> | null | undefined,
  teacherEmail?: string | null,
  teacherId?: string | null
): boolean {
  if (!classroom) return false;
  if (isClassOwner(classroom, teacherEmail, teacherId)) return true;
  const coList = classroom.coTeacherIds || [];
  return coList.some((co) => isResourceOwnedByTeacher(co, teacherEmail, teacherId));
}

/**
 * Kiểm tra xem một bài tập có hiển thị trong lớp học cụ thể hay không:
 * 1. Khớp trực tiếp problem.classId
 * 2. Thuộc về chủ đề (Topic) được giao cho lớp này (hỗ trợ cả topic.classIds và topic.classId === 'ALL')
 * 3. Đảm bảo tính cô lập giữa các Giáo viên: 'ALL' chỉ áp dụng cho các lớp học thuộc cùng Giáo viên sở hữu bài tập/chủ đề đó
 */
export function isProblemInClass(
  problem: Problem,
  classId?: string | null,
  topics: Topic[] = [],
  classes: Classroom[] = []
): boolean {
  if (!classId) return true;

  // 1. Trực tiếp khớp classId cụ thể của bài tập
  if (problem.classId === classId) return true;

  const targetClass = classes.find((c) => c.id === classId);
  const parentTopic = problem.topicId ? topics.find((t) => t.id === problem.topicId) : undefined;

  const problemOwner = normalizeOwnerEmail(problem.teacherId || problem.author || parentTopic?.teacherId);
  const classOwner = targetClass ? normalizeOwnerEmail(targetClass.teacherId) : null;
  const isSameTeacher = !classOwner || problemOwner === classOwner;

  if (problem.classId === 'ALL' && isSameTeacher) return true;

  // 2. Kế thừa từ chủ đề (Topic) chứa bài tập
  if (parentTopic) {
    const topicClassIds = parentTopic.classIds && parentTopic.classIds.length > 0
      ? parentTopic.classIds
      : (parentTopic.classId ? [parentTopic.classId] : ['ALL']);

    if (topicClassIds.includes(classId)) {
      return true;
    }
    if (topicClassIds.includes('ALL') && isSameTeacher) {
      return true;
    }
  }

  return false;
}

/**
 * Kiểm tra xem một chủ đề (Topic) có đang được giao cho lớp học cụ thể hay không:
 * - Nếu gán đích danh classId -> luôn khớp.
 * - Nếu gán 'ALL' -> chỉ áp dụng cho các lớp học thuộc cùng Giáo viên sở hữu chủ đề đó (cô lập giữa các giáo viên).
 */
export function isTopicAssignedToClass(
  topic: Topic,
  classId: string,
  classroom?: Classroom | null
): boolean {
  if (!classId) return false;
  const ids =
    topic.classIds && topic.classIds.length > 0
      ? topic.classIds
      : topic.classId
      ? [topic.classId]
      : ['ALL'];
  if (ids.includes(classId)) return true;
  if (ids.includes('ALL')) {
    return !classroom?.teacherId || isResourceOwnedByTeacher(topic.teacherId, classroom.teacherId);
  }
  return false;
}

/**
 * Trộn danh sách classIds khi một Giáo viên chỉnh sửa phần giao lớp của một Chủ đề dùng chung,
 * đảm bảo KHÔNG làm mất các lớp thuộc Giáo viên khác (hoặc trạng thái 'ALL' của chủ đề không thuộc mình).
 */
export function mergeTeacherTopicClassIds(
  existingIds: string[],
  myClassIds: string[],
  nextMySelectedIds: string[],
  isTopicOwnedByMe: boolean
): string[] {
  const mySet = new Set(myClassIds);
  const otherIds = existingIds.filter((id) => id && id !== 'ALL' && !mySet.has(id));
  const preserveOthersAll = existingIds.includes('ALL') && !isTopicOwnedByMe;

  if (isTopicOwnedByMe && otherIds.length === 0 && nextMySelectedIds.includes('ALL')) {
    return ['ALL'];
  }

  const normalizedMy = nextMySelectedIds.includes('ALL')
    ? myClassIds
    : nextMySelectedIds.filter((id) => id && id !== 'ALL');

  const merged = Array.from(new Set([...otherIds, ...normalizedMy]));
  if (preserveOthersAll && !merged.includes('ALL')) {
    return ['ALL', ...merged];
  }
  return merged;
}

/**
 * Chuẩn hóa tên file .zip (hoặc tên thư mục) thành mã bài tập.
 * Ví dụ: "tong 2 so.zip" -> "TONG_2_SO", "ANDANH.ZIP" -> "ANDANH".
 */
export function normalizeProblemCodeFromFilename(rawName: string): string {
  const withoutExt = (rawName || '').trim().replace(/\.zip$/i, '');
  return withoutExt.trim().toUpperCase().replace(/\s+/g, '_');
}

/**
 * Trả về tập hợp các mã bài (đã chuẩn hóa IN HOA) xuất hiện từ 2 bài tập trở lên.
 */
export function getDuplicateProblemCodeSet(
  problems: Array<Pick<Problem, 'code'>>
): Set<string> {
  const counts = new Map<string, number>();
  for (const p of problems) {
    const key = (p.code || '').trim().toUpperCase();
    if (!key) continue;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  const dupes = new Set<string>();
  counts.forEach((count, key) => {
    if (count >= 2) dupes.add(key);
  });
  return dupes;
}

/**
 * Hiển thị mã bài kèm tên chủ đề nếu mã bài bị trùng (hoặc khi alwaysShowTopic = true).
 * Ví dụ: "TONG (CĐ1 : SNT)" hoặc "ANDANH (Chưa gắn chủ đề)".
 */
export function formatProblemDisplayCode(
  problem: Pick<Problem, 'code' | 'topicId'>,
  topics: Array<Pick<Topic, 'id' | 'name'>>,
  options?: { duplicateCodes?: Set<string>; alwaysShowTopic?: boolean }
): string {
  const baseCode = (problem.code || '').trim();
  const topic = problem.topicId
    ? topics.find((t) => t.id === problem.topicId)
    : undefined;
  const topicName = topic?.name?.trim() || '';

  if (options?.alwaysShowTopic && topicName) {
    return `${baseCode} (${topicName})`;
  }
  if (options?.duplicateCodes?.has(baseCode.toUpperCase())) {
    return `${baseCode} (${topicName || 'Chưa gắn chủ đề'})`;
  }
  return baseCode;
}

/**
 * Tìm bài tập ưu tiên theo `id`, chỉ fallback theo `code` cho dữ liệu Bộ đề cũ.
 */
export function resolveProblemByRef(
  ref: string,
  problems: Problem[]
): Problem | undefined {
  if (!ref) return undefined;
  const byId = problems.find((p) => p.id === ref);
  if (byId) return byId;
  const upperRef = ref.trim().toUpperCase();
  return problems.find((p) => (p.code || '').trim().toUpperCase() === upperRef);
}

/**
 * Kiểm tra một bài nộp có thuộc về một bài tập cụ thể hay không.
 * - Nếu bài nộp có `problemId`: BẮT BUỘC khớp chính xác theo `problemId`
 *   (tránh nhận nhầm trạng thái/điểm khi nhiều chủ đề có bài trùng mã như `BAI_01`).
 * - Chỉ fallback so sánh theo `problemCode` cho bản ghi cũ không có `problemId`.
 */
export function isSubmissionForProblem(
  submission: Pick<Submission, 'problemId' | 'problemCode'>,
  problemId: string,
  problemCode?: string
): boolean {
  const subPid = (submission.problemId || '').trim();
  if (subPid) {
    return subPid === (problemId || '').trim();
  }
  const subCode = (submission.problemCode || '').trim().toUpperCase();
  const targetCode = (problemCode || '').trim().toUpperCase();
  return Boolean(subCode && targetCode && subCode === targetCode);
}

export interface StorageFolderFileEntry {
  name: string;
  size: number;
}

/**
 * Phân loại các file trong thư mục `<problemId>/` của bucket `testcases`:
 * - Nếu `problemId` không còn trong `activeProblemIds`: toàn bộ file là rác (mồ côi).
 * - Nếu `problemId` còn tồn tại: giữ toàn bộ file thuộc phiên bản `tests_<timestamp>` mới nhất
 *   (bảo toàn đầy đủ các gói con `_p1`, `_p2` cùng timestamp) và file không theo mẫu `tests_<digits>`;
 *   các file có timestamp cũ hơn là phiên bản sót cần dọn.
 */
export function classifyProblemStorageFolderFiles(
  folderProblemId: string,
  files: StorageFolderFileEntry[],
  activeProblemIds: Set<string>
): {
  activeFiles: StorageFolderFileEntry[];
  orphanFiles: StorageFolderFileEntry[];
} {
  if (!activeProblemIds.has(folderProblemId)) {
    return { activeFiles: [], orphanFiles: [...files] };
  }

  let maxVersion = -1;
  const versionRegex = /^tests_(\d+)/i;

  for (const f of files) {
    const match = f.name.match(versionRegex);
    if (match) {
      const ver = Number(match[1]);
      if (Number.isFinite(ver) && ver > maxVersion) {
        maxVersion = ver;
      }
    }
  }

  const activeFiles: StorageFolderFileEntry[] = [];
  const orphanFiles: StorageFolderFileEntry[] = [];

  for (const f of files) {
    const match = f.name.match(versionRegex);
    if (match && maxVersion >= 0) {
      const ver = Number(match[1]);
      if (Number.isFinite(ver) && ver < maxVersion) {
        orphanFiles.push(f);
        continue;
      }
    }
    activeFiles.push(f);
  }

  return { activeFiles, orphanFiles };
}




