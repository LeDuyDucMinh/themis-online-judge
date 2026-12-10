import type { Topic, Problem, Submission, UserStats, StudentUser, Classroom, ClassStudent, UserRole, AccountRole, HomeBanner, ExamCountdown } from '../types/judge.ts';
import { isProblemInClass, normalizeOwnerEmail, normalizeCoTeacherIds } from '../types/judge.ts';
import { idbService } from './db.ts';
import { isClassMembershipExpired } from '../utils/serverTime.ts';

export interface ResourceOwnersMap {
  classes: Record<string, string>;
  classCoTeachers?: Record<string, string[]>;
  topics: Record<string, string>;
  problems: Record<string, string>;
}

const STORAGE_KEYS = {
  TOPICS: 'faminh_judge_topics_v2',
  PROBLEMS: 'faminh_judge_problems_v2',
  SUBMISSIONS: 'faminh_judge_submissions_v2',
  ADMIN_PASSWORD: 'faminh_admin_password_v1',
  ADMIN_SESSION: 'faminh_admin_session_active_v1',
  USER_ROLE: 'faminh_user_role_v1',
  RESOURCE_OWNERS: 'faminh_resource_owners_v1',
  USER_ROLES_MAP: 'faminh_user_roles_map_v1',
  STUDENTS: 'faminh_judge_students_v1',
  STUDENT_SESSION: 'faminh_judge_student_session_v1',
  THEME: 'faminh_judge_theme_v1',
  CLASSES: 'faminh_judge_classes_v1',
  CLASS_STUDENTS: 'faminh_judge_class_students_v1',
  ACTIVE_CLASS_ID: 'faminh_judge_active_class_id_v1',
  CURRENT_TAB: 'faminh_judge_current_tab_v1',
  SELECTED_PROBLEM_ID: 'faminh_judge_selected_problem_id_v1',
  ACTIVE_TOPIC_ID: 'faminh_judge_active_topic_id_v1',
  TEACHER_CLASS_TAB: 'faminh_judge_teacher_class_tab_v1',
  TOPIC_MANAGER_TAB: 'faminh_judge_topic_manager_tab_v1',
  SUBMISSIONS_CLASS_FILTER: 'faminh_judge_submissions_class_filter_v1',
  SUBMISSIONS_VIEW_MODE: 'faminh_judge_submissions_view_mode_v1',
  STUDENT_CUSTOM_NAMES: 'faminh_student_custom_names_v1',
  ADMIN_EMAIL: 'faminh_admin_email_v1',
  HOME_BANNERS: 'faminh_judge_home_banners_v1',
  HOME_BANNERS_VER: 'faminh_judge_home_banners_ver_v1',
  EXAM_COUNTDOWNS: 'faminh_judge_exam_countdowns_v1',
  EXAM_COUNTDOWNS_VER: 'faminh_judge_exam_countdowns_ver_v1',
};

// Dọn dẹp bộ nhớ đệm mẫu cũ (v1) nếu có trong trình duyệt người dùng
if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
  try {
    if (localStorage.getItem('faminh_judge_topics_v1')) {
      localStorage.removeItem('faminh_judge_topics_v1');
    }
    if (localStorage.getItem('faminh_judge_problems_v1')) {
      localStorage.removeItem('faminh_judge_problems_v1');
    }
  } catch {
    // Bỏ qua lỗi truy cập localStorage
  }
}

export const DEFAULT_ADMIN_PASSWORD = 'faminh@2026';

// Khởi tạo danh sách học sinh mặc định là mảng rỗng để hoàn toàn phụ thuộc vào Supabase Cloud
export const DEFAULT_STUDENTS: StudentUser[] = [];

// Lớp học chung mặc định (dùng cho Fallback và gom bài tập cũ)
export const DEFAULT_CLASS: Classroom = {
  id: 'class_default_faminh',
  className: 'Lớp Học Chung',
  description: 'Lớp học chung mặc định dành cho toàn bộ học sinh và bài tập tiêu chuẩn FAMINH.',
  teacherId: 'admin',
  joinCode: 'OXYZ',
  createdAt: '2026-01-01T00:00:00.000Z',
};

/**
 * Sinh mã tham gia lớp học ngẫu nhiên 6 ký tự viết hoa (không lẫn lộn 0/O, 1/I)
 */
export function generateJoinCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let result = '';
  for (let i = 0; i < 6; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

// Không tự động tạo chủ đề hoặc bài tập mẫu. Bắt đầu từ danh sách trống để giáo viên/người dùng tự tạo.
export const INITIAL_TOPICS: Topic[] = [];
export const INITIAL_PROBLEMS: Problem[] = [];


export const storageService = {
  getTopics(): Topic[] {
    const raw = localStorage.getItem(STORAGE_KEYS.TOPICS);
    if (!raw) {
      return [];
    }
    try {
      const list: Topic[] = JSON.parse(raw);
      const classes = this.getClasses();
      const existingClassIds = new Set(classes.map((c) => c.id));
      let changed = false;

      const cleaned = list.map((t) => {
        let classIds = t.classIds && t.classIds.length > 0
          ? t.classIds
          : (t.classId ? [t.classId] : ['ALL']);

        // Loại bỏ các classId của lớp học đã bị xóa
        if (!classIds.includes('ALL') && classes.length > 0) {
          const filtered = classIds.filter((cId) => existingClassIds.has(cId));
          if (filtered.length !== classIds.length) {
            classIds = filtered.length > 0 ? filtered : ['ALL'];
            changed = true;
          }
        }

        const classId = t.classId && (t.classId === 'ALL' || existingClassIds.has(t.classId))
          ? t.classId
          : (classIds[0] || 'ALL');
        if (classId !== t.classId) {
          changed = true;
        }

        return {
          ...t,
          classId,
          classIds,
          teacherId: normalizeOwnerEmail(t.teacherId),
        };
      });

      if (changed) {
        this.saveTopics(cleaned);
      }
      return cleaned;
    } catch {
      return [];
    }
  },

  saveTopics(topics: Topic[]): void {
    localStorage.setItem(STORAGE_KEYS.TOPICS, JSON.stringify(topics));
  },

  getProblems(classId?: string | null): Problem[] {
    const raw = localStorage.getItem(STORAGE_KEYS.PROBLEMS);
    if (!raw) {
      return [];
    }
    try {
      const list: Problem[] = JSON.parse(raw);
      const topics = this.getTopics();
      const classes = this.getClasses();
      const owners = this.getResourceOwners();
      // Fallback migration: gán classId nếu bài cũ chưa có hoặc tự động đồng bộ theo chủ đề
      let changed = false;
      const existingClassIds = new Set(classes.map((c) => c.id));
      const migrated = list.map((p) => {
        const parentTopic = p.topicId ? topics.find((t) => t.id === p.topicId) : undefined;
        const resolvedOwner = normalizeOwnerEmail(
          p.teacherId || p.author || owners.problems[p.id] || parentTopic?.teacherId
        );

        // 1. Nếu bài tập đang trỏ đến ID lớp học đã bị xóa (và không phải NONE)
        if (p.classId && p.classId !== 'ALL' && p.classId !== 'NONE' && !existingClassIds.has(p.classId)) {
          changed = true;
          if (parentTopic) {
            const ids = parentTopic.classIds && parentTopic.classIds.length > 0
              ? parentTopic.classIds
              : (parentTopic.classId ? [parentTopic.classId] : ['ALL']);
            return { ...p, classId: ids[0] || 'ALL', teacherId: resolvedOwner, author: resolvedOwner };
          }
          return { ...p, classId: 'ALL', teacherId: resolvedOwner, author: resolvedOwner };
        }

        // 2. Nếu bài tập chưa có classId
        if (!p.classId) {
          changed = true;
          if (parentTopic) {
            const ids = parentTopic.classIds && parentTopic.classIds.length > 0
              ? parentTopic.classIds
              : (parentTopic.classId ? [parentTopic.classId] : ['ALL']);
            return { ...p, classId: ids[0] || 'ALL', teacherId: resolvedOwner, author: resolvedOwner };
          }
          return { ...p, classId: 'ALL', teacherId: resolvedOwner, author: resolvedOwner };
        }

        return {
          ...p,
          teacherId: resolvedOwner,
          author: resolvedOwner,
        };
      });
      if (changed) {
        try {
          localStorage.setItem(STORAGE_KEYS.PROBLEMS, JSON.stringify(migrated));
        } catch {
          // Tránh ghi đè IndexedDB khi chỉ đọc dữ liệu
        }
      }
      if (classId) {
        return migrated.filter((p) => isProblemInClass(p, classId, topics, classes));
      }
      return migrated;
    } catch {
      return [];
    }
  },

  saveProblems(problems: Problem[]): void {
    if (!problems) return;

    // 1. Lưu đồng bộ vào localStorage (TUYỆT ĐỐI KHÔNG cắt cụt input/output test case gây hỏng dữ liệu!)
    // Nếu vượt hạn mức 5MB của localStorage, chỉ lưu metadata test (input/expectedOutput rỗng) để hệ thống luôn đọc test thật từ IndexedDB/Cloud.
    try {
      localStorage.setItem(STORAGE_KEYS.PROBLEMS, JSON.stringify(problems));
    } catch {
      try {
        const headerOnly = problems.map((p) => ({
          ...p,
          attachedFile: p.attachedFile?.dataUrl && p.attachedFile.dataUrl.length > 5000
            ? { ...p.attachedFile, dataUrl: '' }
            : p.attachedFile,
          testCases: (p.testCases || []).map((tc) => ({
            id: tc.id,
            name: tc.name,
            points: tc.points,
            isHidden: tc.isHidden,
            input: '',
            expectedOutput: '',
          })),
        }));
        localStorage.setItem(STORAGE_KEYS.PROBLEMS, JSON.stringify(headerOnly));
      } catch {
        try {
          const minimal = problems.map((p) => ({
            ...p,
            attachedFile: undefined,
            testCases: (p.testCases || []).map((tc) => ({
              id: tc.id,
              name: tc.name,
              points: tc.points,
              isHidden: tc.isHidden,
              input: '',
              expectedOutput: '',
            })),
          }));
          localStorage.setItem(STORAGE_KEYS.PROBLEMS, JSON.stringify(minimal));
        } catch {
          // IndexedDB là kho lưu trữ bền vững hoàn chỉnh
        }
      }
    }

    // 2. Lưu toàn bộ 100% dữ liệu vào IndexedDB bền vững (chỉ ghi test_cases khi thực sự có nội dung đầy đủ)
    idbService.saveProblems(problems).catch((err) => {
      console.warn('[storageService] Lỗi khi lưu problems vào IndexedDB:', err);
    });
    for (const p of problems) {
      const hasRealTestContent = Boolean(
        p.testCases &&
          p.testCases.length > 0 &&
          p.testCases.some((tc) => (tc.input && tc.input.trim().length > 0) || (tc.expectedOutput && tc.expectedOutput.trim().length > 0))
      );
      if (hasRealTestContent) {
        idbService.saveTestCases(p.id, p.testCases).catch(() => {});
      }
    }
  },

  getSubmissions(classId?: string | null): Submission[] {
    const raw = localStorage.getItem(STORAGE_KEYS.SUBMISSIONS);
    if (!raw) return [];
    try {
      const list: Submission[] = JSON.parse(raw);
      if (classId) {
        return list.filter((s) => s.classId === classId);
      }
      return list;
    } catch {
      return [];
    }
  },

  saveSubmission(submission: Submission): void {
    // 1. Lưu đồng bộ ngay vào localStorage phiên bản rút gọn
    const lightSubmission: Submission = {
      ...submission,
      sourceCode: submission.sourceCode && submission.sourceCode.length > 2000
        ? submission.sourceCode.substring(0, 2000)
        : submission.sourceCode,
      compilationMessage: submission.compilationMessage && submission.compilationMessage.length > 1000
        ? submission.compilationMessage.substring(0, 1000)
        : submission.compilationMessage,
      testResults: (submission.testResults || []).map((tr) => ({
        testId: tr.testId,
        testName: tr.testName,
        verdict: tr.verdict,
        time: tr.time,
        memory: tr.memory,
        pointsEarned: tr.pointsEarned,
        maxPoints: tr.maxPoints,
        errorMessage: tr.errorMessage,
        actualOutput: tr.actualOutput && tr.actualOutput.length > 150 ? tr.actualOutput.substring(0, 150) : tr.actualOutput,
        expectedOutput: tr.expectedOutput && tr.expectedOutput.length > 150 ? tr.expectedOutput.substring(0, 150) : tr.expectedOutput,
      })),
    };

    const subs = this.getSubmissions();
    const existingIdx = subs.findIndex((s) => s.id === submission.id);
    if (existingIdx >= 0) {
      subs[existingIdx] = lightSubmission;
    } else {
      subs.unshift(lightSubmission);
    }
    const trimmed = subs.slice(0, 1000);
    try {
      localStorage.setItem(STORAGE_KEYS.SUBMISSIONS, JSON.stringify(trimmed));
    } catch (err) {
      console.warn('[storageService] Lỗi lưu trữ submissions vào localStorage, thử giảm kích thước:', err);
      try {
        localStorage.setItem(STORAGE_KEYS.SUBMISSIONS, JSON.stringify(subs.slice(0, 200)));
      } catch {
        try {
          localStorage.setItem(STORAGE_KEYS.SUBMISSIONS, JSON.stringify(subs.slice(0, 50)));
        } catch {
          // IndexedDB đã lưu đầy đủ
        }
      }
    }

    // 2. Lưu vào IndexedDB đầy đủ
    idbService.saveSubmission(submission).catch((err) => {
      console.warn('[storageService] Lỗi khi lưu submission vào IndexedDB:', err);
    });
  },

  saveSubmissions(submissions: Submission[]): void {
    const trimmed = (submissions || []).slice(0, 1000).map((submission) => ({
      ...submission,
      sourceCode: submission.sourceCode && submission.sourceCode.length > 2000
        ? submission.sourceCode.substring(0, 2000)
        : submission.sourceCode,
      compilationMessage: submission.compilationMessage && submission.compilationMessage.length > 1000
        ? submission.compilationMessage.substring(0, 1000)
        : submission.compilationMessage,
      testResults: (submission.testResults || []).map((tr) => ({
        testId: tr.testId,
        testName: tr.testName,
        verdict: tr.verdict,
        time: tr.time,
        memory: tr.memory,
        pointsEarned: tr.pointsEarned,
        maxPoints: tr.maxPoints,
        errorMessage: tr.errorMessage,
        actualOutput: tr.actualOutput && tr.actualOutput.length > 150 ? tr.actualOutput.substring(0, 150) : tr.actualOutput,
        expectedOutput: tr.expectedOutput && tr.expectedOutput.length > 150 ? tr.expectedOutput.substring(0, 150) : tr.expectedOutput,
      })),
    }));

    try {
      localStorage.setItem(STORAGE_KEYS.SUBMISSIONS, JSON.stringify(trimmed));
    } catch (err) {
      console.warn('[storageService] Lỗi lưu trữ submissions vào localStorage, thử giảm kích thước:', err);
      try {
        localStorage.setItem(STORAGE_KEYS.SUBMISSIONS, JSON.stringify(trimmed.slice(0, 200)));
      } catch {
        try {
          localStorage.setItem(STORAGE_KEYS.SUBMISSIONS, JSON.stringify(trimmed.slice(0, 50)));
        } catch {
          // IndexedDB đã lưu đầy đủ
        }
      }
    }
  },

  // ==========================================
  // MULTI-CLASSROOM (LỚP HỌC ĐỘC LẬP)
  // ==========================================

  getResourceOwners(): ResourceOwnersMap {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.RESOURCE_OWNERS);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          classes: parsed?.classes || {},
          classCoTeachers: parsed?.classCoTeachers || {},
          topics: parsed?.topics || {},
          problems: parsed?.problems || {},
        };
      }
    } catch {}
    return { classes: {}, classCoTeachers: {}, topics: {}, problems: {} };
  },

  saveResourceOwners(owners: ResourceOwnersMap): void {
    try {
      localStorage.setItem(STORAGE_KEYS.RESOURCE_OWNERS, JSON.stringify(owners));
    } catch {}
  },

  getUserRolesMap(): Record<string, AccountRole> {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.USER_ROLES_MAP);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return parsed;
        }
      }
    } catch {}
    return {};
  },

  saveUserRolesMap(map: Record<string, AccountRole>): void {
    try {
      localStorage.setItem(STORAGE_KEYS.USER_ROLES_MAP, JSON.stringify(map));
    } catch {}
  },

  getUserRole(): UserRole {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.USER_ROLE) || sessionStorage.getItem(STORAGE_KEYS.USER_ROLE);
      if (saved === 'ADMIN' || saved === 'TEACHER' || saved === 'USER') {
        return saved;
      }
      if (this.isAdminSessionActive()) {
        const email = (this.getAdminEmail() || '').trim().toLowerCase();
        const roleMap = this.getUserRolesMap();
        if (email && roleMap[email] === 'admin') return 'ADMIN';
        return 'TEACHER';
      }
    } catch {}
    return 'USER';
  },

  setUserRole(role: UserRole): void {
    try {
      localStorage.setItem(STORAGE_KEYS.USER_ROLE, role);
      sessionStorage.setItem(STORAGE_KEYS.USER_ROLE, role);
    } catch {}
  },

  getClasses(): Classroom[] {
    const raw = localStorage.getItem(STORAGE_KEYS.CLASSES);
    if (raw === null) {
      return [];
    }
    try {
      const list: Classroom[] = JSON.parse(raw);
      if (!Array.isArray(list)) {
        return [];
      }
      const owners = this.getResourceOwners();
      // Loại bỏ các lớp học mặc định hệ thống rác hoặc zombie tự sinh
      const filtered = list
        .filter(
          (c) =>
            c &&
            c.id !== 'class_default_faminh' &&
            c.id !== 'ALL' &&
            c.joinCode !== 'OXYZ' &&
            c.className !== 'Lớp Học FAMINH'
        )
        .map((c) => {
          const resolvedTeacherId = normalizeOwnerEmail(owners.classes[c.id] || c.teacherId);
          return {
            ...c,
            teacherId: resolvedTeacherId,
            coTeacherIds: normalizeCoTeacherIds(
              c.coTeacherIds || owners.classCoTeachers?.[c.id],
              resolvedTeacherId
            ),
          };
        });
      if (filtered.length !== list.length) {
        this.saveClasses(filtered);
      }
      return filtered;
    } catch {
      return [];
    }
  },

  saveClasses(classes: Classroom[]): void {
    localStorage.setItem(STORAGE_KEYS.CLASSES, JSON.stringify(classes));
  },

  addClass(data: { className: string; description: string; teacherId?: string; joinCode?: string }): Classroom {
    const classes = this.getClasses();
    const ownerEmail = normalizeOwnerEmail(data.teacherId || this.getAdminEmail());
    const newClass: Classroom = {
      id: `class_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      className: data.className.trim(),
      description: data.description.trim(),
      teacherId: ownerEmail,
      joinCode: (data.joinCode || generateJoinCode()).toUpperCase().trim(),
      createdAt: new Date().toISOString(),
    };
    const owners = this.getResourceOwners();
    owners.classes[newClass.id] = ownerEmail;
    this.saveResourceOwners(owners);
    this.saveClasses([newClass, ...classes]);
    return newClass;
  },

  updateClass(id: string, data: Partial<Classroom>): void {
    const classes = this.getClasses().map((c) => (c.id === id ? { ...c, ...data } : c));
    this.saveClasses(classes);
  },

  deleteClass(id: string): void {
    const classes = this.getClasses().filter((c) => c.id !== id);
    this.saveClasses(classes);
    // Dọn dẹp quan hệ học sinh
    const relations = this.getClassStudents().filter((cs) => cs.classId !== id);
    this.saveClassStudents(relations);

    // Dọn dẹp id lớp học đã xóa khỏi toàn bộ các chủ đề
    const topics = this.getTopics().map((t) => {
      let classIds = (t.classIds || []).filter((cId) => cId !== id);
      if (classIds.length === 0) classIds = ['ALL'];
      const classId = t.classId === id ? classIds[0] || 'ALL' : t.classId;
      return { ...t, classId, classIds };
    });
    this.saveTopics(topics);

    // Dọn dẹp bài tập thuộc lớp đã xóa
    const problems = this.getProblems().map((p) => {
      if (p.classId === id) {
        return { ...p, classId: 'ALL' };
      }
      return p;
    });
    this.saveProblems(problems);
  },

  getClassById(id: string): Classroom | null {
    return this.getClasses().find((c) => c.id === id) || null;
  },

  getClassByJoinCode(code: string): Classroom | null {
    const clean = code.trim().toUpperCase();
    return this.getClasses().find((c) => c.joinCode.toUpperCase() === clean) || null;
  },

  getClassStudents(): ClassStudent[] {
    const raw = localStorage.getItem(STORAGE_KEYS.CLASS_STUDENTS);
    if (!raw) {
      return [];
    }
    try {
      const list: ClassStudent[] = JSON.parse(raw);
      if (!Array.isArray(list)) return [];
      return list.filter((rel) => rel.classId !== 'class_default_faminh');
    } catch {
      return [];
    }
  },

  saveClassStudents(list: ClassStudent[]): void {
    localStorage.setItem(STORAGE_KEYS.CLASS_STUDENTS, JSON.stringify(list));
  },

  getActiveClassId(): string | null {
    try {
      return localStorage.getItem(STORAGE_KEYS.ACTIVE_CLASS_ID) || null;
    } catch {
      return null;
    }
  },

  setActiveClassId(id: string | null): void {
    try {
      if (id) {
        localStorage.setItem(STORAGE_KEYS.ACTIVE_CLASS_ID, id);
      } else {
        localStorage.removeItem(STORAGE_KEYS.ACTIVE_CLASS_ID);
      }
    } catch {
      // ignore
    }
  },

  getCurrentTab(): string | null {
    try {
      return localStorage.getItem(STORAGE_KEYS.CURRENT_TAB) || null;
    } catch {
      return null;
    }
  },

  setCurrentTab(tab: string): void {
    try {
      localStorage.setItem(STORAGE_KEYS.CURRENT_TAB, tab);
    } catch {
      // ignore
    }
  },

  getSelectedProblemId(): string | null {
    try {
      return localStorage.getItem(STORAGE_KEYS.SELECTED_PROBLEM_ID) || null;
    } catch {
      return null;
    }
  },

  setSelectedProblemId(id: string | null): void {
    try {
      if (id) {
        localStorage.setItem(STORAGE_KEYS.SELECTED_PROBLEM_ID, id);
      } else {
        localStorage.removeItem(STORAGE_KEYS.SELECTED_PROBLEM_ID);
      }
    } catch {
      // ignore
    }
  },

  getActiveTopicId(): string | null {
    try {
      return localStorage.getItem(STORAGE_KEYS.ACTIVE_TOPIC_ID) || null;
    } catch {
      return null;
    }
  },

  setActiveTopicId(id: string | null): void {
    try {
      if (id) {
        localStorage.setItem(STORAGE_KEYS.ACTIVE_TOPIC_ID, id);
      } else {
        localStorage.removeItem(STORAGE_KEYS.ACTIVE_TOPIC_ID);
      }
    } catch {
      // ignore
    }
  },

  getTeacherClassTab(): string {
    try {
      return localStorage.getItem(STORAGE_KEYS.TEACHER_CLASS_TAB) || 'assignments';
    } catch {
      return 'assignments';
    }
  },

  setTeacherClassTab(tab: string): void {
    try {
      localStorage.setItem(STORAGE_KEYS.TEACHER_CLASS_TAB, tab);
    } catch {
      // ignore
    }
  },

  getTopicManagerTab(): string {
    try {
      return localStorage.getItem(STORAGE_KEYS.TOPIC_MANAGER_TAB) || 'topics';
    } catch {
      return 'topics';
    }
  },

  setTopicManagerTab(tab: string): void {
    try {
      localStorage.setItem(STORAGE_KEYS.TOPIC_MANAGER_TAB, tab);
    } catch {
      // ignore
    }
  },

  getSubmissionsClassFilter(): string | null {
    try {
      return localStorage.getItem(STORAGE_KEYS.SUBMISSIONS_CLASS_FILTER) || null;
    } catch {
      return null;
    }
  },

  setSubmissionsClassFilter(classId: string): void {
    try {
      localStorage.setItem(STORAGE_KEYS.SUBMISSIONS_CLASS_FILTER, classId);
    } catch {
      // ignore
    }
  },

  getSubmissionsViewMode(): string | null {
    try {
      return localStorage.getItem(STORAGE_KEYS.SUBMISSIONS_VIEW_MODE) || null;
    } catch {
      return null;
    }
  },

  setSubmissionsViewMode(mode: string): void {
    try {
      localStorage.setItem(STORAGE_KEYS.SUBMISSIONS_VIEW_MODE, mode);
    } catch {
      // ignore
    }
  },

  getStudentsInClass(classId: string): StudentUser[] {
    const relations = this.getClassStudents().filter(
      (cs) =>
        cs.classId === classId &&
        (!cs.status || cs.status === 'approved') &&
        !isClassMembershipExpired(cs.expiresAt)
    );
    const studentMap = new Map<string, StudentUser>();
    this.getStudents().forEach((s) => {
      studentMap.set(s.id, s);
      if (s.username) studentMap.set(s.username.toLowerCase(), s);
      if (s.email) studentMap.set(s.email.toLowerCase(), s);
      if (s.fullName) studentMap.set(s.fullName.toLowerCase(), s);
    });

    return relations.map((rel) => {
      const found = studentMap.get(rel.studentId) ||
        (rel.studentEmail ? studentMap.get(rel.studentEmail.toLowerCase()) : undefined) ||
        (rel.studentUsername ? studentMap.get(rel.studentUsername.toLowerCase()) : undefined) ||
        (rel.studentName ? studentMap.get(rel.studentName.toLowerCase()) : undefined);
      if (found) {
        const studentEmail = found.email || rel.studentEmail || (found.username?.includes('@') ? found.username : rel.studentUsername?.includes('@') ? rel.studentUsername : undefined);
        return {
          ...found,
          fullName: found.fullName && found.fullName !== 'Học sinh' ? found.fullName : (rel.studentName || found.fullName || 'Học sinh'),
          email: studentEmail,
          username: studentEmail || found.username,
        };
      }
      const studentEmail = rel.studentEmail || (rel.studentUsername?.includes('@') ? rel.studentUsername : undefined);
      return {
        id: rel.studentId,
        fullName: rel.studentName || 'Học sinh',
        username: studentEmail || rel.studentUsername || rel.studentId,
        email: studentEmail,
        password: '',
        createdAt: rel.joinedAt,
      };
    });
  },

  getPendingStudentsInClass(classId: string): Array<{ student: StudentUser; joinedAt: string }> {
    const relations = this.getClassStudents().filter(
      (cs) => cs.classId === classId && cs.status === 'pending'
    );
    const studentMap = new Map<string, StudentUser>();
    this.getStudents().forEach((s) => {
      studentMap.set(s.id, s);
      if (s.username) studentMap.set(s.username.toLowerCase(), s);
      if (s.email) studentMap.set(s.email.toLowerCase(), s);
      if (s.fullName) studentMap.set(s.fullName.toLowerCase(), s);
    });
    const result: Array<{ student: StudentUser; joinedAt: string }> = [];
    for (const rel of relations) {
      const found = studentMap.get(rel.studentId) ||
        (rel.studentEmail ? studentMap.get(rel.studentEmail.toLowerCase()) : undefined) ||
        (rel.studentUsername ? studentMap.get(rel.studentUsername.toLowerCase()) : undefined) ||
        (rel.studentName ? studentMap.get(rel.studentName.toLowerCase()) : undefined);
      const studentEmail = (found?.email) || rel.studentEmail || (found?.username?.includes('@') ? found.username : rel.studentUsername?.includes('@') ? rel.studentUsername : undefined);
      const stu: StudentUser = found ? {
        ...found,
        fullName: found.fullName && found.fullName !== 'Học sinh' ? found.fullName : (rel.studentName || found.fullName || 'Học sinh'),
        email: studentEmail,
        username: studentEmail || found.username,
      } : {
        id: rel.studentId,
        fullName: rel.studentName || 'Học sinh',
        username: studentEmail || rel.studentUsername || rel.studentId,
        email: studentEmail,
        password: '',
        createdAt: rel.joinedAt,
      };
      result.push({ student: stu, joinedAt: rel.joinedAt });
    }
    return result;
  },

  getClassesForStudent(studentId: string, studentUsername?: string, studentEmail?: string): Classroom[] {
    const sId = (studentId || '').trim().toLowerCase();
    const sUser = (studentUsername || '').trim().toLowerCase();
    const sEmail = (studentEmail || '').trim().toLowerCase();

    const relations = this.getClassStudents().filter((cs) => {
      if (cs.status && cs.status !== 'approved') return false;
      if (isClassMembershipExpired(cs.expiresAt)) return false;
      const cId = (cs.studentId || '').trim().toLowerCase();
      const cUser = (cs.studentUsername || '').trim().toLowerCase();
      const cEmail = (cs.studentEmail || '').trim().toLowerCase();

      const matchId = Boolean(sId && (cId === sId || cUser === sId || cEmail === sId));
      const matchUser = Boolean(sUser && (cId === sUser || cUser === sUser || cEmail === sUser));
      const matchEmail = Boolean(sEmail && (cId === sEmail || cUser === sEmail || cEmail === sEmail));
      return matchId || matchUser || matchEmail;
    });
    const classIds = new Set(relations.map((cs) => cs.classId));
    return this.getClasses().filter((c) => classIds.has(c.id));
  },

  getPendingClassesForStudent(studentId: string, studentUsername?: string, studentEmail?: string): Classroom[] {
    const sId = (studentId || '').trim().toLowerCase();
    const sUser = (studentUsername || '').trim().toLowerCase();
    const sEmail = (studentEmail || '').trim().toLowerCase();

    const relations = this.getClassStudents().filter((cs) => {
      if (cs.status !== 'pending') return false;
      const cId = (cs.studentId || '').trim().toLowerCase();
      const cUser = (cs.studentUsername || '').trim().toLowerCase();
      const cEmail = (cs.studentEmail || '').trim().toLowerCase();

      const matchId = Boolean(sId && (cId === sId || cUser === sId || cEmail === sId));
      const matchUser = Boolean(sUser && (cId === sUser || cUser === sUser || cEmail === sUser));
      const matchEmail = Boolean(sEmail && (cId === sEmail || cUser === sEmail || cEmail === sEmail));
      return matchId || matchUser || matchEmail;
    });
    const classIds = new Set(relations.map((cs) => cs.classId));
    return this.getClasses().filter((c) => classIds.has(c.id));
  },

  joinClassByCode(studentId: string, joinCode: string): {
    success: boolean;
    message: string;
    pending?: boolean;
    classroom?: Classroom;
  } {
    const targetClass = this.getClassByJoinCode(joinCode);
    if (!targetClass) {
      return { success: false, message: 'Mã tham gia lớp học không hợp lệ hoặc lớp không tồn tại!' };
    }
    const relations = this.getClassStudents();
    const existing = relations.find((cs) => cs.classId === targetClass.id && cs.studentId === studentId);
    if (existing) {
      if ((!existing.status || existing.status === 'approved') && !isClassMembershipExpired(existing.expiresAt)) {
        return {
          success: true,
          pending: false,
          message: `Bạn đã là thành viên chính thức của lớp "${targetClass.className}"!`,
          classroom: targetClass,
        };
      } else if (existing.status === 'pending') {
        return {
          success: true,
          pending: true,
          message: `Yêu cầu tham gia lớp "${targetClass.className}" của bạn đang chờ giáo viên duyệt. Vui lòng liên hệ giáo viên để được vào lớp!`,
          classroom: targetClass,
        };
      } else {
        existing.status = 'pending';
        existing.expiresAt = null;
        existing.joinedAt = new Date().toISOString();
        this.saveClassStudents(relations);
        return {
          success: true,
          pending: true,
          message: `Đã gửi lại yêu cầu tham gia lớp "${targetClass.className}". Vui lòng chờ giáo viên duyệt!`,
          classroom: targetClass,
        };
      }
    }
    const newRelation: ClassStudent = {
      classId: targetClass.id,
      studentId,
      joinedAt: new Date().toISOString(),
      status: 'pending',
    };
    this.saveClassStudents([...relations, newRelation]);
    return {
      success: true,
      pending: true,
      message: `Đã gửi yêu cầu tham gia lớp "${targetClass.className}". Vui lòng chờ giáo viên duyệt!`,
      classroom: targetClass,
    };
  },

  approveStudentJoin(classId: string, studentId: string): void {
    const relations = this.getClassStudents();
    const updated = relations.map((cs) => {
      if (cs.classId === classId && cs.studentId === studentId) {
        return { ...cs, status: 'approved' as const };
      }
      return cs;
    });
    this.saveClassStudents(updated);
  },

  rejectStudentJoin(classId: string, studentId: string): void {
    const relations = this.getClassStudents().filter(
      (cs) => !(cs.classId === classId && cs.studentId === studentId)
    );
    this.saveClassStudents(relations);
  },

  enrollStudentToClass(classId: string, studentId: string): void {
    const relations = this.getClassStudents();
    const existing = relations.find((cs) => cs.classId === classId && cs.studentId === studentId);
    if (existing) {
      existing.status = 'approved';
      this.saveClassStudents([...relations]);
    } else {
      this.saveClassStudents([...relations, { classId, studentId, joinedAt: new Date().toISOString(), status: 'approved' }]);
    }
  },

  removeStudentFromClass(classId: string, studentId: string, studentUsername?: string, studentEmail?: string): void {
    const sId = (studentId || '').trim().toLowerCase();
    const sUser = (studentUsername || '').trim().toLowerCase();
    const sEmail = (studentEmail || '').trim().toLowerCase();

    const relations = this.getClassStudents().filter((cs) => {
      if (cs.classId !== classId) return true;
      const cId = (cs.studentId || '').trim().toLowerCase();
      const cUser = (cs.studentUsername || '').trim().toLowerCase();
      const cEmail = (cs.studentEmail || '').trim().toLowerCase();

      const matchId = Boolean(sId && (cId === sId || cUser === sId || cEmail === sId));
      const matchUser = Boolean(sUser && (cId === sUser || cUser === sUser || cEmail === sUser));
      const matchEmail = Boolean(sEmail && (cId === sEmail || cUser === sEmail || cEmail === sEmail));
      return !(matchId || matchUser || matchEmail);
    });
    this.saveClassStudents(relations);
  },

  getUserStats(
    student?: StudentUser | null,
    classId?: string | null,
    customSubs?: Submission[]
  ): UserStats {
    let subs = customSubs ? [...customSubs] : this.getSubmissions(classId);
    if (classId && customSubs) {
      subs = subs.filter((s) => s.classId === classId);
    }
    if (student) {
      const sId = (student.id || '').trim().toLowerCase();
      const sUser = (student.username || '').trim().toLowerCase();
      const sEmail = (student.email || '').trim().toLowerCase();
      const sName = (student.fullName || '').trim().toLowerCase();
      const customName = this.getStudentCustomName(student.id, student.email)?.trim().toLowerCase();

      subs = subs.filter((s) => {
        const subUser = (s.userId || '').trim().toLowerCase();
        const subName = (s.userName || '').trim().toLowerCase();
        const matchId = Boolean(sId && subUser && subUser === sId);
        const matchUser = Boolean(sUser && subUser && subUser === sUser);
        const matchEmail = Boolean(sEmail && subUser && subUser === sEmail);
        const matchName = Boolean(sName && subName && subName === sName);
        const matchCustom = Boolean(customName && subName && subName === customName);
        return matchId || matchName || matchUser || matchEmail || matchCustom;
      });
    }
    const solvedProblemIds = new Set<string>();
    const attemptedProblemIds = new Set<string>();
    let pointsAccumulated = 0;

    // Tính điểm cao nhất của mỗi bài
    const bestScoreMap = new Map<string, number>();

    for (const sub of subs) {
      attemptedProblemIds.add(sub.problemId);
      const currentBest = bestScoreMap.get(sub.problemId) || 0;
      if (sub.totalPointsEarned > currentBest) {
        bestScoreMap.set(sub.problemId, sub.totalPointsEarned);
      }
      const isFull =
        (Number(sub.passedCount) === Number(sub.totalTests) && Number(sub.totalTests) > 0) ||
        (Number(sub.maxTotalPoints) > 0 && Number(sub.totalPointsEarned) >= Number(sub.maxTotalPoints));
      if (isFull) {
        solvedProblemIds.add(sub.problemId);
      }
    }

    bestScoreMap.forEach((score) => {
      pointsAccumulated += score;
    });

    return {
      solvedCount: solvedProblemIds.size,
      attemptedCount: attemptedProblemIds.size,
      totalSubmissions: subs.length,
      pointsAccumulated: +pointsAccumulated.toFixed(1),
    };
  },

  getProblemStatus(problemId: string, maxPoints: number, student?: StudentUser | null, classId?: string | null): 'UNSOLVED' | 'PARTIAL' | 'SOLVED' {
    let subs = this.getSubmissions(classId).filter((s) => s.problemId === problemId);
    if (student) {
      const sId = (student.id || '').trim().toLowerCase();
      const sUser = (student.username || '').trim().toLowerCase();
      const sEmail = (student.email || '').trim().toLowerCase();
      const sName = (student.fullName || '').trim().toLowerCase();
      const customName = this.getStudentCustomName(student.id, student.email)?.trim().toLowerCase();

      subs = subs.filter((s) => {
        const subUser = (s.userId || '').trim().toLowerCase();
        const subName = (s.userName || '').trim().toLowerCase();
        const matchId = Boolean(sId && subUser && subUser === sId);
        const matchUser = Boolean(sUser && subUser && subUser === sUser);
        const matchEmail = Boolean(sEmail && subUser && subUser === sEmail);
        const matchName = Boolean(sName && subName && subName === sName);
        const matchCustom = Boolean(customName && subName && subName === customName);
        return matchId || matchName || matchUser || matchEmail || matchCustom;
      });
    }
    if (subs.length === 0) return 'UNSOLVED';

    const maxEarned = Math.max(...subs.map((s) => s.totalPointsEarned));
    if (maxEarned >= maxPoints) return 'SOLVED';
    if (maxEarned > 0) return 'PARTIAL';
    return 'UNSOLVED';
  },

  getAdminPassword(): string {
    return localStorage.getItem(STORAGE_KEYS.ADMIN_PASSWORD) || DEFAULT_ADMIN_PASSWORD;
  },

  setAdminPassword(newPassword: string): void {
    localStorage.setItem(STORAGE_KEYS.ADMIN_PASSWORD, newPassword);
  },

  verifyAdminPassword(password: string): boolean {
    const stored = this.getAdminPassword();
    return password.trim() === stored.trim();
  },

  // ==========================================
  // QUẢN LÝ COOKIE & TOKEN SESSION BỀN VỮNG
  // ==========================================
  getCookie(name: string): string | null {
    if (typeof document === 'undefined' || typeof document.cookie !== 'string') return null;
    try {
      const match = document.cookie.match(new RegExp('(^|;\\s*)(' + name + ')=([^;]*)'));
      return match ? decodeURIComponent(match[3]) : null;
    } catch {
      return null;
    }
  },

  setCookie(name: string, value: string, days = 30): void {
    if (typeof document === 'undefined') return;
    try {
      const expires = new Date(Date.now() + days * 864e5).toUTCString();
      document.cookie = `${name}=${encodeURIComponent(value)}; expires=${expires}; path=/; SameSite=Lax`;
    } catch {}
  },

  deleteCookie(name: string): void {
    if (typeof document === 'undefined') return;
    try {
      document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; SameSite=Lax`;
    } catch {}
  },

  isAdminSessionActive(): boolean {
    try {
      // 1. Đọc từ sessionStorage hoặc localStorage (đồng bộ, tức thì)
      const fromSession = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(STORAGE_KEYS.ADMIN_SESSION) === 'true' : false;
      const fromLocal = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEYS.ADMIN_SESSION) === 'true' : false;
      if (fromSession || fromLocal) {
        return true;
      }

      // 2. Fallback sang Cookie
      const fromCookie = this.getCookie(STORAGE_KEYS.ADMIN_SESSION);
      if (fromCookie === 'true') {
        try { sessionStorage.setItem(STORAGE_KEYS.ADMIN_SESSION, 'true'); } catch {}
        return true;
      }

      return false;
    } catch {
      return false;
    }
  },

  setAdminSessionActive(active: boolean): void {
    if (active) {
      try { sessionStorage.setItem(STORAGE_KEYS.ADMIN_SESSION, 'true'); } catch {}
      try { localStorage.setItem(STORAGE_KEYS.ADMIN_SESSION, 'true'); } catch {}
      this.setCookie(STORAGE_KEYS.ADMIN_SESSION, 'true', 30);
    } else {
      this.deleteCookie(STORAGE_KEYS.ADMIN_SESSION);
      try { sessionStorage.removeItem(STORAGE_KEYS.ADMIN_SESSION); } catch {}
      try { localStorage.removeItem(STORAGE_KEYS.ADMIN_SESSION); } catch {}
    }
  },

  getAdminEmail(): string | null {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(STORAGE_KEYS.ADMIN_EMAIL);
      if (saved && saved.trim()) return saved.trim();

      // Fallback: Tìm trong Supabase Auth Session từ localStorage
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && key.startsWith('sb-') && key.endsWith('-auth-token')) {
            const raw = localStorage.getItem(key);
            if (raw) {
              const parsed = JSON.parse(raw);
              if (parsed?.user?.email) {
                return parsed.user.email;
              }
            }
          }
        }
      } catch {}
    }
    return null;
  },

  setAdminEmail(email: string | null): void {
    if (typeof localStorage !== 'undefined') {
      if (email && email.trim()) {
        try { localStorage.setItem(STORAGE_KEYS.ADMIN_EMAIL, email.trim()); } catch {}
      } else {
        try { localStorage.removeItem(STORAGE_KEYS.ADMIN_EMAIL); } catch {}
      }
    }
  },

  getStudents(): StudentUser[] {
    const raw = localStorage.getItem(STORAGE_KEYS.STUDENTS);
    if (!raw) {
      return [];
    }
    try {
      const parsed: StudentUser[] = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];

      // Loại bỏ toàn bộ tài khoản cơ chế cũ không có email (chỉ giữ tài khoản email/gmail hoặc mock test nội bộ)
      const filtered = parsed.filter((s) => {
        if (!s) return false;
        const isTest = (s.id && s.id.startsWith('test_')) || (s.username && (s.username.startsWith('test_') || s.username.startsWith('stu_')));
        const hasEmail = Boolean(
          (s.email && s.email.includes('@')) ||
          (s.username && s.username.includes('@'))
        );
        return isTest || hasEmail;
      });

      // DEDUPLICATION: Mỗi email chỉ được có duy nhất 1 tài khoản trong toàn bộ hệ thống
      // Ưu tiên tài khoản Supabase Auth (UUID) hơn ID mock cũ ("student_...") hoặc bản ghi mới hơn
      const deduplicatedMap = new Map<string, StudentUser>();
      filtered.forEach((s) => {
        const email = (s.email || (s.username && s.username.includes('@') ? s.username : '')).trim().toLowerCase();
        const key = email || (s.id || s.username || '').trim().toLowerCase();
        if (!key) return;

        const existing = deduplicatedMap.get(key);
        if (!existing) {
          deduplicatedMap.set(key, s);
        } else {
          const isExistingUUID = existing.id && !existing.id.startsWith('student_');
          const isNewUUID = s.id && !s.id.startsWith('student_');
          if (isNewUUID && !isExistingUUID) {
            deduplicatedMap.set(key, s);
          } else if (new Date(s.createdAt || 0).getTime() >= new Date(existing.createdAt || 0).getTime()) {
            deduplicatedMap.set(key, s);
          }
        }
      });

      const uniqueList = Array.from(deduplicatedMap.values());

      // Nếu có tài khoản rác từ cơ chế cũ hoặc tài khoản trùng email, tự động dọn dẹp localStorage đồng bộ
      if (uniqueList.length !== parsed.length) {
        try {
          localStorage.setItem(STORAGE_KEYS.STUDENTS, JSON.stringify(uniqueList));
        } catch {}
      }

      const rolesMap = this.getUserRolesMap();
      return uniqueList.map((s) => {
        const cleanEmail = (s.email || (s.username && s.username.includes('@') ? s.username : '')).trim().toLowerCase();
        const role = (cleanEmail && rolesMap[cleanEmail]) || s.role || 'student';
        return {
          ...s,
          role,
        };
      });
    } catch {
      return [];
    }
  },

  saveStudents(students: StudentUser[]): void {
    localStorage.setItem(STORAGE_KEYS.STUDENTS, JSON.stringify(students));
  },

  addStudent(student: StudentUser): void {
    const list = this.getStudents();
    this.saveStudents([student, ...list]);
  },

  deleteStudent(id: string, username?: string, email?: string): void {
    const cleanId = (id || '').trim().toLowerCase();
    const cleanUser = (username || '').trim().toLowerCase();
    const cleanEmail = (email || '').trim().toLowerCase();
    const list = this.getStudents().filter((s) => {
      const sId = (s.id || '').trim().toLowerCase();
      const sUser = (s.username || '').trim().toLowerCase();
      const sEmail = (s.email || '').trim().toLowerCase();
      if (cleanId && sId === cleanId) return false;
      if (cleanUser && (sUser === cleanUser || sId === cleanUser)) return false;
      if (cleanEmail && (sEmail === cleanEmail || sUser === cleanEmail)) return false;
      return true;
    });
    this.saveStudents(list);
  },

  getStudentCustomName(userId?: string | null, emailOrUser?: string | null): string | null {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.STUDENT_CUSTOM_NAMES);
      if (!raw) return null;
      const map: Record<string, string> = JSON.parse(raw);
      if (typeof map !== 'object' || !map) return null;
      if (userId && map[userId] && map[userId].trim()) return map[userId].trim();
      if (emailOrUser && map[emailOrUser.toLowerCase()] && map[emailOrUser.toLowerCase()].trim()) {
        return map[emailOrUser.toLowerCase()].trim();
      }
      return null;
    } catch {
      return null;
    }
  },

  setStudentCustomName(userId?: string | null, emailOrUser?: string | null, name?: string | null): void {
    if (!name || !name.trim()) return;
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.STUDENT_CUSTOM_NAMES);
      const map: Record<string, string> = raw ? JSON.parse(raw) : {};
      const clean = name.trim();
      if (userId) map[userId] = clean;
      if (emailOrUser) map[emailOrUser.toLowerCase()] = clean;
      localStorage.setItem(STORAGE_KEYS.STUDENT_CUSTOM_NAMES, JSON.stringify(map));
    } catch {}
  },

  removeStudentCustomName(userId?: string | null, emailOrUser?: string | null): void {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.STUDENT_CUSTOM_NAMES);
      if (!raw) return;
      const map: Record<string, string> = JSON.parse(raw);
      if (userId && map[userId]) delete map[userId];
      if (emailOrUser && map[emailOrUser.toLowerCase()]) delete map[emailOrUser.toLowerCase()];
      localStorage.setItem(STORAGE_KEYS.STUDENT_CUSTOM_NAMES, JSON.stringify(map));
    } catch {}
  },

  updateStudentPassword(id: string, newPassword: string): void {
    const list = this.getStudents().map((s) =>
      s.id === id ? { ...s, password: newPassword.trim() } : s
    );
    this.saveStudents(list);
  },

  deleteSubmissionsForStudent(studentId: string, username?: string, fullName?: string, email?: string): void {
    const cleanId = studentId ? studentId.trim().toLowerCase() : '';
    const cleanUser = username ? username.trim().toLowerCase() : '';
    const cleanName = fullName ? fullName.trim().toLowerCase() : '';
    const cleanEmail = email ? email.trim().toLowerCase() : '';

    const subs = this.getSubmissions().filter((s) => {
      const sUserId = s.userId ? s.userId.trim().toLowerCase() : '';
      const sUserName = s.userName ? s.userName.trim().toLowerCase() : '';
      const matchId = cleanId && sUserId === cleanId;
      const matchUser = cleanUser && sUserId === cleanUser;
      const matchEmail = cleanEmail && sUserId === cleanEmail;
      const matchName = cleanName && sUserName === cleanName;
      return !(matchId || matchUser || matchEmail || matchName);
    });
    localStorage.setItem(STORAGE_KEYS.SUBMISSIONS, JSON.stringify(subs));
  },

  removeStudentFromAllClasses(studentId: string, username?: string, email?: string): void {
    const cleanId = studentId ? studentId.trim().toLowerCase() : '';
    const cleanUser = username ? username.trim().toLowerCase() : '';
    const cleanEmail = email ? email.trim().toLowerCase() : '';
    const list = this.getClassStudents().filter((cs) => {
      const csId = (cs.studentId || '').trim().toLowerCase();
      const csUser = (cs.studentUsername || '').trim().toLowerCase();
      if (cleanId && csId === cleanId) return false;
      if (cleanUser && (csId === cleanUser || csUser === cleanUser)) return false;
      if (cleanEmail && (csId === cleanEmail || csUser === cleanEmail)) return false;
      return true;
    });
    this.saveClassStudents(list);
  },

  getStudentSession(): StudentUser | null {
    try {
      let student: StudentUser | null = null;

      // 1. Luôn ưu tiên đọc từ localStorage (đồng bộ, tức thì, không bị lỗi SameSite/domain/4KB)
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(STORAGE_KEYS.STUDENT_SESSION);
        if (raw) {
          try {
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === 'object' && parsed.username) {
              student = parsed;
            }
          } catch {}
        }
      }

      // 2. Fallback sang sessionStorage
      if (!student && typeof sessionStorage !== 'undefined') {
        const raw = sessionStorage.getItem(STORAGE_KEYS.STUDENT_SESSION);
        if (raw) {
          try {
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === 'object' && parsed.username) {
              student = parsed;
            }
          } catch {}
        }
      }

      // 3. Fallback sang Cookie
      if (!student) {
        const fromCookie = this.getCookie(STORAGE_KEYS.STUDENT_SESSION);
        if (fromCookie) {
          try {
            const parsed = JSON.parse(fromCookie);
            if (parsed && typeof parsed === 'object' && parsed.username) {
              student = parsed;
            }
          } catch {}
        }
      }

      // Đồng bộ lại vào cả 3 nơi
      if (student && student.username) {
        const str = JSON.stringify(student);
        try { localStorage.setItem(STORAGE_KEYS.STUDENT_SESSION, str); } catch {}
        try { sessionStorage.setItem(STORAGE_KEYS.STUDENT_SESSION, str); } catch {}
        this.setCookie(STORAGE_KEYS.STUDENT_SESSION, str, 30);
        return student;
      }
      return null;
    } catch {
      return null;
    }
  },

  setStudentSession(student: StudentUser | null): void {
    if (student) {
      if (student.fullName && student.fullName !== 'Học sinh' && student.fullName.trim()) {
        this.setStudentCustomName(student.id, student.email || student.username, student.fullName.trim());
      }
      const str = JSON.stringify(student);
      // Ghi đồng thời vào Cookie (30 ngày), localStorage và sessionStorage
      this.setCookie(STORAGE_KEYS.STUDENT_SESSION, str, 30);
      try { localStorage.setItem(STORAGE_KEYS.STUDENT_SESSION, str); } catch {}
      try { sessionStorage.setItem(STORAGE_KEYS.STUDENT_SESSION, str); } catch {}
    } else {
      this.deleteCookie(STORAGE_KEYS.STUDENT_SESSION);
      try { localStorage.removeItem(STORAGE_KEYS.STUDENT_SESSION); } catch {}
      try { sessionStorage.removeItem(STORAGE_KEYS.STUDENT_SESSION); } catch {}
    }
  },

  clearStudentSession(): void {
    this.setStudentSession(null);
  },

  /**
   * Tự động gia hạn thời hạn token/session (Sliding Expiry)
   * Giữ phiên đăng nhập luôn sống 30 ngày mỗi khi người dùng có tương tác
   */
  refreshSessionExpiry(overrideStudent?: StudentUser | null): void {
    const student = overrideStudent || this.getStudentSession();
    if (student) {
      this.setStudentSession(student);
    }
    if (this.isAdminSessionActive()) {
      this.setAdminSessionActive(true);
    }
  },

  resetToDefault(): void {
    localStorage.setItem(STORAGE_KEYS.TOPICS, JSON.stringify([]));
    localStorage.setItem(STORAGE_KEYS.PROBLEMS, JSON.stringify([]));
    localStorage.setItem(STORAGE_KEYS.CLASSES, JSON.stringify([]));
    localStorage.setItem(STORAGE_KEYS.CLASS_STUDENTS, JSON.stringify([]));
    localStorage.removeItem(STORAGE_KEYS.SUBMISSIONS);
    localStorage.removeItem(STORAGE_KEYS.ADMIN_PASSWORD);
    localStorage.removeItem(STORAGE_KEYS.STUDENTS);
    sessionStorage.removeItem(STORAGE_KEYS.ADMIN_SESSION);
    sessionStorage.removeItem(STORAGE_KEYS.STUDENT_SESSION);
  },

  /**
   * XÓA TOÀN BỘ STORAGE, COOKIES VÀ STATE KHI LOGOUT
   * - Xóa toàn bộ sessionStorage
   * - Xóa toàn bộ Cookies trình duyệt
   * - Xóa các khóa dữ liệu phiên, người dùng, lớp học, bài tập trong localStorage
   */
  clearAllStorageAndCookies(): void {
    // Lưu lại theme giao diện nếu có trước khi dọn dẹp
    let savedTheme: string | null = null;
    if (typeof localStorage !== 'undefined') {
      try {
        savedTheme = localStorage.getItem(STORAGE_KEYS.THEME);
      } catch {
        // Bỏ qua lỗi truy cập localStorage
      }
    }

    // 1. Dọn dẹp sessionStorage
    if (typeof sessionStorage !== 'undefined') {
      try {
        sessionStorage.clear();
      } catch {
        // Bỏ qua lỗi truy cập sessionStorage
      }
    }

    // 2. Dọn dẹp localStorage (giữ lại theme giao diện nếu có)
    if (typeof localStorage !== 'undefined') {
      try {

        // Xóa tất cả các khóa lưu trữ của FAMINH
        Object.values(STORAGE_KEYS).forEach((k) => {
          if (k !== STORAGE_KEYS.THEME) {
            localStorage.removeItem(k);
          }
        });

        // Quét và xóa toàn bộ các khóa bắt đầu bằng faminh_ khác (ngoại trừ theme)
        const keysToRemove: string[] = [];
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.startsWith('faminh_') && k !== STORAGE_KEYS.THEME) {
            keysToRemove.push(k);
          }
        }
        keysToRemove.forEach((k) => localStorage.removeItem(k));

        if (savedTheme) {
          localStorage.setItem(STORAGE_KEYS.THEME, savedTheme);
        }
      } catch {
        // Bỏ qua lỗi truy cập localStorage
      }
    }

    // 3. Dọn dẹp Cookies
    if (typeof document !== 'undefined' && typeof document.cookie === 'string') {
      try {
        const cookies = document.cookie.split(';');
        for (const cookie of cookies) {
          const eqPos = cookie.indexOf('=');
          const name = eqPos > -1 ? cookie.substring(0, eqPos).trim() : cookie.trim();
          if (name) {
            document.cookie = `${name}=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/`;
            if (typeof window !== 'undefined' && window.location && window.location.hostname) {
              const host = window.location.hostname;
              document.cookie = `${name}=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/;domain=${host}`;
              document.cookie = `${name}=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/;domain=.${host}`;
            }
          }
        }
      } catch {
        // Bỏ qua lỗi cookies
      }
    }

    // 4. Dọn dẹp bộ đệm submissions trong IndexedDB
    try {
      idbService.clearSubmissions();
    } catch {
      // Bỏ qua lỗi
    }
  },

  getHomeBanners(): HomeBanner[] {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(STORAGE_KEYS.HOME_BANNERS);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return [...parsed].sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
    } catch {
      return [];
    }
  },

  hasHomeBannersCache(): boolean {
    if (typeof localStorage === 'undefined') return false;
    try {
      return localStorage.getItem(STORAGE_KEYS.HOME_BANNERS) !== null;
    } catch {
      return false;
    }
  },

  getHomeBannersVersion(): string | null {
    if (typeof localStorage === 'undefined') return null;
    try {
      return localStorage.getItem(STORAGE_KEYS.HOME_BANNERS_VER);
    } catch {
      return null;
    }
  },

  setHomeBannersVersion(ver: string | null): void {
    if (typeof localStorage === 'undefined') return;
    try {
      if (ver) {
        localStorage.setItem(STORAGE_KEYS.HOME_BANNERS_VER, ver);
      } else {
        localStorage.removeItem(STORAGE_KEYS.HOME_BANNERS_VER);
      }
    } catch {
      // Bỏ qua
    }
  },

  saveHomeBanners(list: HomeBanner[]): boolean {
    if (typeof localStorage === 'undefined') return false;
    const sorted = [...list]
      .map((b, idx) => ({ ...b, order: Number.isFinite(Number(b.order)) ? Number(b.order) : idx + 1 }))
      .sort((a, b) => a.order - b.order);
    try {
      localStorage.setItem(STORAGE_KEYS.HOME_BANNERS, JSON.stringify(sorted));
      return true;
    } catch {
      // Nếu ảnh base64 lớn làm đầy localStorage, lưu bản metadata rút gọn và xóa dấu phiên bản để không nhầm cache đầy đủ
      try {
        localStorage.removeItem(STORAGE_KEYS.HOME_BANNERS_VER);
        const slim = sorted.map((b) => ({
          ...b,
          imageUrl: b.imageUrl && b.imageUrl.length > 50000 ? undefined : b.imageUrl,
        }));
        localStorage.setItem(STORAGE_KEYS.HOME_BANNERS, JSON.stringify(slim));
      } catch {
        // Bỏ qua nếu trình duyệt chặn localStorage
      }
      return false;
    }
  },

  getExamCountdowns(): ExamCountdown[] {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(STORAGE_KEYS.EXAM_COUNTDOWNS);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  },

  hasExamCountdownsCache(): boolean {
    if (typeof localStorage === 'undefined') return false;
    try {
      return localStorage.getItem(STORAGE_KEYS.EXAM_COUNTDOWNS) !== null;
    } catch {
      return false;
    }
  },

  getExamCountdownsVersion(): string | null {
    if (typeof localStorage === 'undefined') return null;
    try {
      return localStorage.getItem(STORAGE_KEYS.EXAM_COUNTDOWNS_VER);
    } catch {
      return null;
    }
  },

  setExamCountdownsVersion(ver: string | null): void {
    if (typeof localStorage === 'undefined') return;
    try {
      if (ver) {
        localStorage.setItem(STORAGE_KEYS.EXAM_COUNTDOWNS_VER, ver);
      } else {
        localStorage.removeItem(STORAGE_KEYS.EXAM_COUNTDOWNS_VER);
      }
    } catch {
      // Bỏ qua
    }
  },

  saveExamCountdowns(list: ExamCountdown[]): boolean {
    if (typeof localStorage === 'undefined') return false;
    try {
      localStorage.setItem(STORAGE_KEYS.EXAM_COUNTDOWNS, JSON.stringify(list));
      return true;
    } catch {
      try {
        localStorage.removeItem(STORAGE_KEYS.EXAM_COUNTDOWNS_VER);
        const slim = list.map((e) => ({
          ...e,
          bgImageUrl: e.bgImageUrl && e.bgImageUrl.length > 50000 ? undefined : e.bgImageUrl,
        }));
        localStorage.setItem(STORAGE_KEYS.EXAM_COUNTDOWNS, JSON.stringify(slim));
      } catch {
        // Bỏ qua
      }
      return false;
    }
  },
};

/**
 * Hàm phân giải Họ và tên chính xác của học sinh:
 * Ưu tiên tuyệt đối tên học sinh đã tự đổi trong FAMINH,
 * không bao giờ để tên mặc định từ Google OAuth (u.user_metadata) đè mất tên người dùng.
 */
export function resolveStudentFullName(
  userId?: string | null,
  userEmail?: string | null,
  fallbackFromOAuth?: string | null
): string {
  // 1. Kiểm tra trong danh sách học sinh lưu trữ từ Cloud (students)
  const localStudents = storageService.getStudents();
  const foundStu = localStudents.find((s) => {
    const matchId = Boolean(userId && s.id === userId);
    const matchEmail = Boolean(userEmail && s.email && s.email.toLowerCase() === userEmail.toLowerCase());
    const matchUser = Boolean(userEmail && s.username && s.username.toLowerCase() === userEmail.toLowerCase());
    return matchId || matchEmail || matchUser;
  });
  if (foundStu?.fullName && foundStu.fullName !== 'Học sinh' && foundStu.fullName.trim()) {
    storageService.setStudentCustomName(userId, userEmail, foundStu.fullName.trim());
    return foundStu.fullName.trim();
  }

  // 2. Kiểm tra bảng tên tùy chỉnh bền vững (nếu danh sách chưa tải kịp)
  const customName = storageService.getStudentCustomName(userId, userEmail);
  if (customName && customName.trim() && customName !== 'Học sinh') {
    return customName.trim();
  }

  // 3. Kiểm tra trong danh sách quan hệ lớp học (class_students)
  const classStudents = storageService.getClassStudents();
  const foundRel = classStudents.find((r) => {
    const matchId = Boolean(userId && r.studentId === userId);
    const matchEmail = Boolean(userEmail && r.studentEmail && r.studentEmail.toLowerCase() === userEmail.toLowerCase());
    const matchUser = Boolean(userEmail && r.studentUsername && r.studentUsername.toLowerCase() === userEmail.toLowerCase());
    return matchId || matchEmail || matchUser;
  });
  if (foundRel?.studentName && foundRel.studentName !== 'Học sinh' && foundRel.studentName.trim()) {
    storageService.setStudentCustomName(userId, userEmail, foundRel.studentName.trim());
    return foundRel.studentName.trim();
  }

  // 4. Fallback: Nếu là tài khoản hoàn toàn mới chưa từng đổi tên, dùng tên từ Google OAuth hoặc email
  const oauthName = (fallbackFromOAuth || '').trim();
  if (oauthName && oauthName !== 'Học sinh') {
    return oauthName;
  }

  return userEmail?.split('@')[0] || 'Học sinh';
}

