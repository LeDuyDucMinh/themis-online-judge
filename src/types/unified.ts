// Kiểu dữ liệu cục bộ cho 2 phân hệ mới: Bộ đề & Gói tự học
// Chỉ lưu ở localStorage trên máy local khi chạy thử nghiệm (0 byte ghi lên Supabase thật)

export interface ExamPaperFallbackProblem {
  id: string;
  code: string;
  title: string;
  difficulty: string;
  totalPoints: number;
  timeLimit: number;
  memoryLimit: number;
  description?: string;
}

export interface ExamPaper {
  id: string;
  name: string; // Ví dụ: "Đề số 1"
  order: number;
  timeLimitMinutes?: number | null;
  problemIds: string[]; // Tham chiếu ID hoặc code bài tập trong Kho bài
  fallbackProblems?: ExamPaperFallbackProblem[];
}

export interface ExamSetPendingRequest {
  id: string;
  studentName: string;
  parentZalo?: string;
  transferNote?: string;
  receivedAtLabel: string;
  isCurrentLocalStudent?: boolean;
  studentId?: string;
}

export interface ExamSet {
  id: string;
  name: string; // Ví dụ: "Bộ Đề Số 1"
  description?: string;
  createdAt: string; // ISO
  accessMode: 'classes' | 'code' | 'both';
  assignedClassIds: string[]; // IDs của Classroom thật
  assignedClassNames?: string[]; // Tên lớp hiển thị nếu lớp mẫu chưa có ID tương ứng
  joinCode: string; // 6 ký tự in hoa, ví dụ: "93VLKG"
  openFromDate?: string; // YYYY-MM-DD (tùy chọn)
  requirePayment?: boolean; // Bật/tắt gắn ảnh STK thu phí (tắt = Miễn phí)
  tuitionFee?: string; // VD: "150.000đ"
  pendingRequests?: ExamSetPendingRequest[]; // Học sinh nhập mã đang chờ GV duyệt
  papers: ExamPaper[];
}

/** Cài đặt gắn/bỏ STK cho từng Lớp học (lưu tách nhẹ ~40 bytes/lớp, không thay đổi schema bảng classrooms) */
export interface ClassPaymentSetting {
  requirePayment: boolean;
  tuitionFee?: string;
}

/** Hồ sơ học thuật & liên kết Khóa học đồng hành của 1 Lớp gia sư (lưu nhẹ theo classId, không sửa schema classrooms) */
export interface ClassAcademicProfile {
  linkedCourseIds: string[];        // IDs của các Khóa học gắn với lớp gia sư
  includeCourseAccess: boolean;     // true = mở sẵn khóa học cho HS đã vào lớp (Combo Gia sư); false = gợi ý đăng ký bổ trợ
  formatLabel?: string;             // VD: "Gia sư kèm nhóm nhỏ" hoặc "Kèm 1-1"
  scheduleLabel?: string;           // VD: "Thứ 3 & Thứ 6 · 19:30–21:00"
  targetAudience?: string;          // VD: "HS lớp 8–10 mục tiêu HSG Tin học"
}

// ====================================================
// GÓI TỰ HỌC (SELF-STUDY PACKAGE)
// ====================================================

export interface SelfStudySession0Step {
  id: string;
  order: number;
  title: string;
  subtitle: string;
  actionType: 'video' | 'rename' | 'problem' | 'zalo';
  done: boolean;
}

export interface PredictOutputQuestion {
  id: string;
  prompt: string;
  expectedAnswer: string;
  explanation?: string;
  studentAnswer?: string;
  checked?: boolean;
  isCorrect?: boolean;
}

export interface SelfStudyProblemHints {
  level1: string; // Hướng nghĩ (mở từ đầu)
  level2: string; // Thuật toán (mở sau X lần sai)
  level2AfterFails: number;
  level3: string; // Khung code (mở sau Y lần sai hoặc Z giờ)
  level3AfterFails: number;
  level3AfterHours: number;
  fullSolutionText: string; // Lời giải đầy đủ (mở sau AC)
  fullSolutionCode: string;
}

export interface SelfStudyTestNote {
  id: string;
  testRange: string; // VD: "Test 7", "Test 1–3"
  note: string;
}

export interface SelfStudyProblem {
  id: string;
  code: string; // VD: "MG2.06"
  title: string; // VD: "Tổng 1 + 2 + … + n"
  tag: 'Làm theo' | 'Áp dụng' | 'Tự nghĩ';
  timeLimit: number;
  memoryLimit: number;
  totalPoints: number;
  statement: string;
  inputFile: string; // VD: "MG206.INP"
  outputFile: string; // VD: "MG206.OUT"
  sampleInput: string;
  sampleOutput: string;
  starterCode: string;
  hints: SelfStudyProblemHints;
  testNotes: SelfStudyTestNote[];
  // Trạng thái thực hành cục bộ của học sinh
  status: 'ac' | 'in_progress' | 'todo';
  failCount: number;
  submissionCount: number;
  lastVerdict?: 'AC' | 'WA' | 'TLE' | 'RTE';
  lastPassedTests?: number;
  lastTotalTests?: number;
  lastTestVerdicts?: Array<'AC' | 'WA' | 'TLE'>;
  lastMistakeNote?: string;
  linkedProblemId?: string; // Nếu gắn với 1 bài thật từ Kho bài
}

export interface SelfStudySession {
  id: string;
  stageIndex: number; // 0 = Buổi 0, 1..4 = Chặng 1..4
  sessionIndex: number; // 1..3
  label: string; // VD: "Chặng 2 · Buổi 2"
  shortLabel: string; // VD: "Buổi 2 · int, long long, double"
  title: string; // VD: "int, long long, double"
  videoCode: string; // VD: "V2.2"
  videoDuration: string; // VD: "9 phút"
  videoUrl: string;
  videoWatched: boolean;
  videoProgressPercent: number;
  predictQuestions: PredictOutputQuestion[];
  problems: SelfStudyProblem[];
  status: 'done' | 'in_progress' | 'locked';
  unlockRequirementText?: string; // VD: "Mở khi xong Buổi 2"
}

export interface SelfStudyStage {
  id: string;
  index: number; // 1..4
  title: string; // VD: "Chặng 2 · Biến, kiểu dữ liệu, phép toán"
  shortTitle: string; // VD: "Biến, kiểu dữ liệu"
  subtitle: string; // VD: "3 buổi · tuần này"
  unlockDateLabel: string; // VD: "30/11 07:00"
  unlockShortLabel: string; // VD: "Mở thứ Hai 30/11"
  isUnlocked: boolean;
  status: 'done' | 'in_progress' | 'locked';
  challengeProblemCode?: string;
  challengeProblemTitle?: string;
  challengeDone?: boolean;
  sessions: SelfStudySession[];
}

export interface SelfStudyFinalExamProblem {
  id: string;
  code: string; // VD: "MGKT.1"
  title: string;
  maxPoints: number;
  status: 'submitted' | 'in_progress' | 'todo';
  earnedPoints: number;
  lostReason?: string;
}

export interface SelfStudyFinalExam {
  title: string; // "Kiểm tra cuối Mức 1"
  durationMinutes: number; // 60
  totalPoints: number; // 100
  passScore: number; // 60
  unlockDateLabel: string; // "14/12 07:00"
  isUnlocked: boolean;
  remainingSeconds: number;
  isSubmitted: boolean;
  problems: SelfStudyFinalExamProblem[];
}

export type LearnerWeekStatus = 'steady' | 'slow' | 'stuck' | 'risk';

export interface SelfStudyPendingTransfer {
  id: string;
  studentName: string;
  parentZalo: string;
  transferNote: string; // VD: "VU VAN F TUHOC1"
  receivedAtLabel: string; // VD: "09:12 hôm nay"
  isCurrentLocalStudent?: boolean; // Đánh dấu yêu cầu do học sinh trên phiên local này gửi để tự mở khóa khi GV duyệt
  studentId?: string;
}

/** Cấu hình tài khoản ngân hàng & ảnh STK dùng chung cho mọi Khóa học (PA1 — tối ưu dung lượng) */
export interface CoursePaymentConfig {
  bankName: string;
  bankAccountNumber: string;
  accountHolder: string;
  qrImageUrl: string; // Ảnh QR/STK đã nén nhẹ (WebP/JPEG <= 480px) hoặc URL public-media
  note?: string;
  updatedAt?: string;
}

export interface SelfStudyLearner {
  id: string;
  fullName: string;
  parentZalo: string; // rỗng = thiếu số
  parentZaloSubmittedAt: string;
  parentConsent: boolean;
  lastReportSentLabel: string;
  currentStage: number;
  acThisStage: number;
  totalThisStage: number;
  prevWeekAc: number;
  prevWeekTotal: number;
  sessionsThisWeek: number;
  submissionsThisWeek: number;
  weekStatus: LearnerWeekStatus;
  stuckNote: string;
  teacherNote: string;
  last7Days: boolean[]; // 7 ngày gần nhất
  locked: boolean;
  weeklyReportSent: boolean;
  stageProgress: Array<{
    stageIndex: number;
    title: string;
    ac: number;
    total: number;
  }>;
}

export interface SelfStudyQuestion {
  id: string;
  studentName: string;
  problemCode: string;
  triedText: string;
  sourceCode: string;
  isPrivate: boolean;
  receivedLabel: string; // "Hôm nay", "Hôm qua"
  status: 'pending' | 'answered';
  addedToCommonSolution?: boolean;
}

export interface SelfStudyPauseRequest {
  id: string;
  studentName: string;
  fromDate: string; // "07/12/2026"
  toDate: string; // "13/12/2026"
  reason: string;
  usedCount: number;
  maxCount: number;
  status: 'pending' | 'approved' | 'rejected';
}

export interface SelfStudyPackage {
  id: string;
  name: string; // "Khóa học · Mức 1 · Khởi động"
  shortName: string; // "Khóa học · Mức 1 Khởi động"
  description?: string;
  targetAudience?: string;            // Đối tượng phù hợp
  outcomes?: string[];                // 3–4 chuẩn đầu ra học thuật rõ ràng
  tutorSupportLabel?: string;         // Hình thức đồng hành của giáo viên
  recommendedClassId?: string;        // ID lớp gia sư nâng cao/kèm trực tiếp gợi ý sau hoặc song song khóa này
  requirePayment?: boolean; // Bật/tắt gắn ảnh STK thu phí (mặc định true cho Khóa học, tắt = Miễn phí)
  tuitionFee?: string; // VD: "490.000đ" (tùy chọn, dùng chung ảnh STK toàn hệ thống)
  levelLabel: string; // "Mức 1"
  codePrefix: string; // "MG"
  joinCode: string; // "TUHOC1"
  updatedAt?: string; // ISO — phục vụ cache 2 lớp select=updated_at khi đồng bộ Supabase
  totalWeeks: number; // 5
  currentWeek: number; // 2
  reportWeekNumber: number; // 3
  reportWeekRange: string; // "30/11 đến 06/12"
  zaloGroupUrl: string;
  officeHoursText: string;
  bankTransferSyntax: string;
  bankAccountNumber: string;
  bankName: string;
  refundPolicy: string;
  session0Steps: SelfStudySession0Step[];
  stages: SelfStudyStage[];
  finalExam: SelfStudyFinalExam;
  pendingTransfers: SelfStudyPendingTransfer[];
  learners: SelfStudyLearner[];
  questions: SelfStudyQuestion[];
  pauseRequests: SelfStudyPauseRequest[];
}

/** Bản tóm tắt nhẹ cho danh sách Khóa học (tối ưu dung lượng & Egress khi mở rộng nhiều khóa) */
export interface CourseSummary {
  id: string;
  name: string;
  shortName: string;
  description: string;
  targetAudience: string;
  outcomes: string[];
  tutorSupportLabel: string;
  recommendedClassId?: string;
  requirePayment: boolean;
  tuitionFee: string;
  levelLabel: string;
  joinCode: string;
  stageCount: number;
  sessionCount: number;
  doneSessions: number;
  totalSessionsWithPrep: number;
  totalProblems: number;
  acProblems: number;
  totalVideos: number;
  pct: number;
  isEnrolled: boolean;
  isPendingApproval: boolean;
  activeSessionLabel: string | null;
  activeSessionTitle: string | null;
  updatedAt?: string;
}

export interface StudentSelfStudyEnrollment {
  enrolled: boolean;
  packageId: string; // Khóa học mở gần nhất
  enrolledPackageIds: string[]; // Danh sách tất cả khóa học học sinh đã được duyệt / đang tham gia
  pendingPackageIds: string[]; // Danh sách khóa học học sinh đã báo CK và đang chờ GV duyệt
  parentZalo: string;
  parentConsent: boolean;
  deviceType: 'windows' | 'mac_linux' | 'phone';
  pauseUsedCount: number;
  pauseMaxCount: number;
  activePauseNote?: string;
}

export interface UnifiedLocalState {
  version: number;
  examSets: ExamSet[];
  unlockedExamSetIds: string[];
  pendingExamSetIds: string[];
  // Điểm demo theo mã bài trong Bộ đề (ưu tiên điểm nộp bài thật từ JudgeContext nếu có)
  demoExamScores: Record<string, { earned: number; max: number; status: 'SOLVED' | 'PARTIAL' | 'UNSOLVED' }>;
  paymentConfig: CoursePaymentConfig;
  classPaymentSettings: Record<string, ClassPaymentSetting>;
  classAcademicProfiles: Record<string, ClassAcademicProfile>;
  hasSeededCatalogV2?: boolean;
  hasSeededClassCourseLink?: boolean;
  hasMigratedIndependentTracksV3?: boolean;
  selfStudyPackages: SelfStudyPackage[];
  studentEnrollment: StudentSelfStudyEnrollment;
}
