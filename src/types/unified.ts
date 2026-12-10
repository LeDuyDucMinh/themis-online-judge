// Kiểu dữ liệu cục bộ cho Bộ đề & Cấu hình thanh toán / hồ sơ lớp học
// Lưu nhẹ ở localStorage trên thiết bị hiện tại (0 byte ghi lên Supabase)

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
  assignedClassNames?: string[]; // Tên lớp hiển thị nếu lớp chưa có ID tương ứng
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

/** Hồ sơ thông tin lớp học (lưu nhẹ theo classId, không sửa schema classrooms) */
export interface ClassAcademicProfile {
  formatLabel?: string; // VD: "Lớp kèm nhóm nhỏ" hoặc "Kèm 1-1"
  scheduleLabel?: string; // VD: "Thứ 3 & Thứ 6 · 19:30–21:00"
  targetAudience?: string; // VD: "HS lớp 8–10 mục tiêu HSG Tin học"
}

/** Cấu hình tài khoản ngân hàng & ảnh STK dùng chung cho Lớp học & Bộ đề */
export interface CoursePaymentConfig {
  bankName: string;
  bankAccountNumber: string;
  accountHolder: string;
  qrImageUrl: string;
  note?: string;
  updatedAt?: string;
}

export interface UnifiedLocalState {
  version: number;
  examSets: ExamSet[];
  unlockedExamSetIds: string[];
  pendingExamSetIds: string[];
  paymentConfig: CoursePaymentConfig;
  classPaymentSettings: Record<string, ClassPaymentSetting>;
  classAcademicProfiles: Record<string, ClassAcademicProfile>;
}
