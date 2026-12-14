import * as XLSX from 'xlsx';
import { ENV, apiService, isSupabaseConfigured } from './apiService';
import type { Problem, Submission } from '../types/judge';
import {
  MOCK_TOPIC_PREFIX,
  buildHiddenMockProblemCode,
  normalizeProblemCode,
  normalizeSbd,
  parseRosterText,
  type MockExam,
  type MockExamAttempt,
  type MockExamAttemptFileMeta,
  type MockExamProblemConfig,
  type MockExamRosterEntry,
  type MockExamScoreboardRow,
  type StudentMockExamItem,
} from '../types/mockExam';
import { observeCloudTimestamp, observeResponseDateHeader } from '../utils/serverTime';

const EXAM_PDF_BUCKET = 'exam-pdfs';
const MAX_PDF_BYTES = 25 * 1024 * 1024; // 25 MB

function getBaseUrl(): string {
  return ENV.SUPABASE_URL.replace(/\/+$/, '');
}

function parseSupabaseError(status: number, bodyText: string): string {
  const raw = String(bodyText || '').trim();
  let parsedMsg = raw;
  try {
    const json = JSON.parse(raw);
    if (json?.message) parsedMsg = String(json.message);
    else if (json?.error_description) parsedMsg = String(json.error_description);
    else if (json?.hint) parsedMsg = String(json.hint);
  } catch {
    // giữ nguyên raw text
  }
  const lower = parsedMsg.toLowerCase();
  if (
    status === 404 ||
    lower.includes('42p01') ||
    lower.includes('does not exist') ||
    lower.includes('could not find the table') ||
    lower.includes('could not find the function')
  ) {
    return 'Cơ sở dữ liệu chưa được nâng cấp cho Chế độ Thi thử. Giáo viên / Admin vui lòng chạy file "supabase-mock-exams.sql" trong Supabase SQL Editor (1 lần duy nhất).';
  }
  if (status === 401 || status === 403 || lower.includes('row-level security') || lower.includes('permission denied')) {
    return 'Phiên đăng nhập đã hết hạn hoặc không có quyền thực hiện thao tác này. Vui lòng đăng xuất và đăng nhập lại.';
  }
  return parsedMsg || `Lỗi máy chủ (${status})`;
}

function mapExamRow(row: any): MockExam {
  const problemsRaw = Array.isArray(row?.problems_config) ? row.problems_config : [];
  const problemsConfig: MockExamProblemConfig[] = problemsRaw.map((p: any, idx: number) => ({
    problemId: String(p?.problemId || ''),
    code: normalizeProblemCode(p?.code || `BAI${idx + 1}`),
    title: p?.title ? String(p.title) : undefined,
    maxPoints: Number(p?.maxPoints) > 0 ? Number(p.maxPoints) : 10,
    timeLimit: Number(p?.timeLimit) > 0 ? Number(p.timeLimit) : 1.0,
    memoryLimit: Number(p?.memoryLimit) > 0 ? Number(p.memoryLimit) : 1024,
    testCount: Math.max(0, Number(p?.testCount) || 0),
    order: Number(p?.order) > 0 ? Number(p.order) : idx + 1,
  }));

  const rosterRaw = Array.isArray(row?.roster) ? row.roster : [];
  const roster: MockExamRosterEntry[] = rosterRaw
    .map((r: any) => ({
      sbd: normalizeSbd(r?.sbd || ''),
      fullName: String(r?.fullName || '').trim(),
    }))
    .filter((r: MockExamRosterEntry) => Boolean(r.sbd && r.fullName));

  return {
    id: String(row.id),
    teacherId: String(row.teacher_id || ''),
    title: String(row.title || 'Kỳ thi thử'),
    description: String(row.description || ''),
    pdfUrl: row.pdf_url ? String(row.pdf_url) : null,
    pdfPath: row.pdf_path ? String(row.pdf_path) : null,
    pdfName: row.pdf_name ? String(row.pdf_name) : null,
    openAt: String(row.open_at || new Date().toISOString()),
    durationMinutes: Math.max(1, Number(row.duration_minutes) || 120),
    timingMode: row.timing_mode === 'individual' ? 'individual' : 'sync',
    audienceClassIds: Array.isArray(row.audience_class_ids)
      ? row.audience_class_ids.map((x: unknown) => String(x)).filter(Boolean)
      : [],
    problemsConfig,
    roster,
    isPublished: Boolean(row.is_published),
    createdAt: String(row.created_at || new Date().toISOString()),
    updatedAt: String(row.updated_at || new Date().toISOString()),
  };
}

function mapAttemptRow(row: any): MockExamAttempt {
  const filesRaw = Array.isArray(row?.files_meta ?? row?.filesMeta)
    ? (row?.files_meta ?? row?.filesMeta)
    : [];
  const filesMeta: MockExamAttemptFileMeta[] = filesRaw.map((f: any) => ({
    problemCode: normalizeProblemCode(f?.problemCode || ''),
    fileName: String(f?.fileName || ''),
    language:
      f?.language === 'python' || f?.language === 'pascal' || f?.language === 'java'
        ? f.language
        : 'cpp',
    size: Number(f?.size) || 0,
    submissionId: f?.submissionId ? String(f.submissionId) : undefined,
  }));

  return {
    id: String(row.id),
    examId: String(row.exam_id ?? row.examId ?? ''),
    userId: String(row.user_id ?? row.userId ?? ''),
    userEmail: row.user_email ?? row.userEmail ?? null,
    sbd: row.sbd ? normalizeSbd(row.sbd) : null,
    studentName: row.student_name ?? row.studentName ?? null,
    startedAt: String(row.started_at ?? row.startedAt ?? new Date().toISOString()),
    deadlineAt: String(row.deadline_at ?? row.deadlineAt ?? new Date().toISOString()),
    submittedAt: row.submitted_at ?? row.submittedAt ?? null,
    autoSubmitted: Boolean(row.auto_submitted ?? row.autoSubmitted),
    status: (row.status === 'SUBMITTED' ? 'SUBMITTED' : 'IN_PROGRESS'),
    filesMeta,
  };
}

export const mockExamService = {
  /**
   * Tải đề PDF lên Supabase Storage bucket 'exam-pdfs'
   */
  async uploadExamPdf(
    examId: string,
    file: File
  ): Promise<{ pdfUrl: string; pdfPath: string; pdfName: string }> {
    if (!isSupabaseConfigured()) {
      throw new Error('Hệ thống chưa kết nối Supabase Cloud.');
    }
    const isPdf =
      file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (!isPdf) {
      throw new Error('Vui lòng chọn đúng định dạng file PDF (.pdf).');
    }
    if (file.size > MAX_PDF_BYTES) {
      throw new Error('File đề thi PDF vượt quá giới hạn 25 MB.');
    }

    const base = getBaseUrl();
    const cleanExam = String(examId).replace(/[^a-zA-Z0-9_-]/g, '');
    const rand = Math.random().toString(36).slice(2, 8);
    const objectPath = `exam_${cleanExam}/${Date.now()}_${rand}.pdf`;
    const uploadUrl = `${base}/storage/v1/object/${EXAM_PDF_BUCKET}/${objectPath}`;

    const res = await fetch(uploadUrl, {
      method: 'POST',
      headers: {
        ...apiService.getAntiCacheHeaders(),
        'Content-Type': 'application/pdf',
        'x-upsert': 'true',
        'cache-control': 'public, max-age=31536000, immutable',
      },
      body: file,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      if (res.status === 404 || errText.toLowerCase().includes('bucket')) {
        throw new Error(
          'Bucket lưu đề thi "exam-pdfs" chưa được tạo. Vui lòng chạy file "supabase-mock-exams.sql" trong Supabase SQL Editor.'
        );
      }
      throw new Error(parseSupabaseError(res.status, errText));
    }

    return {
      pdfUrl: `${base}/storage/v1/object/public/${EXAM_PDF_BUCKET}/${objectPath}`,
      pdfPath: objectPath,
      pdfName: file.name,
    };
  },

  async deleteExamPdf(pdfPath?: string | null): Promise<void> {
    if (!pdfPath || !isSupabaseConfigured()) return;
    try {
      const base = getBaseUrl();
      await fetch(`${base}/storage/v1/object/${EXAM_PDF_BUCKET}`, {
        method: 'DELETE',
        headers: {
          ...apiService.getAntiCacheHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ prefixes: [pdfPath] }),
      });
    } catch {
      // Bỏ qua lỗi dọn PDF cũ
    }
  },

  /**
   * Đồng bộ bài tập ẩn vào bảng `problems` để VPS `worker.js` chấm bài thi thử như bài thường.
   * Không chạm vào `testCases` đang có trên Cloud nếu chỉ đổi tên bài / điểm / timeLimit.
   */
  async syncHiddenMockProblems(exam: MockExam): Promise<MockExamProblemConfig[]> {
    const nowIso = new Date().toISOString();
    const cleanExamId = String(exam.id).replace(/[^a-zA-Z0-9_-]/g, '');
    const nextConfigs: MockExamProblemConfig[] = [];

    for (let idx = 0; idx < exam.problemsConfig.length; idx++) {
      const cfg = exam.problemsConfig[idx];
      const displayCode = normalizeProblemCode(cfg.code) || `BAI${idx + 1}`;
      const problemId =
        cfg.problemId && cfg.problemId.startsWith('__mockprob_')
          ? cfg.problemId
          : `__mockprob_${cleanExamId}_${Date.now().toString(36)}_${idx + 1}`;
      const hiddenProblemCode = buildHiddenMockProblemCode(exam.id, displayCode);

      const hiddenProblem: Problem = {
        id: problemId,
        code: hiddenProblemCode,
        title: `[Thi thử] ${exam.title} - ${displayCode}`,
        description: `Bài thi thử ${displayCode} thuộc kỳ thi "${exam.title}"`,
        difficulty: 'Thi thử',
        topicId: `${MOCK_TOPIC_PREFIX}${exam.id}`,
        classId: undefined,
        timeLimit: Number(cfg.timeLimit) > 0 ? Number(cfg.timeLimit) : 1.0,
        memoryLimit: Number(cfg.memoryLimit) > 0 ? Number(cfg.memoryLimit) : 1024,
        totalPoints: Number(cfg.maxPoints) > 0 ? Number(cfg.maxPoints) : 10,
        inputFormat: 'stdin',
        outputFormat: 'stdout',
        constraints: '',
        samples: [],
        testCases: [],
        videoConfig: { enabled: false, type: 'youtube', url: '', unlockRule: 'always' },
        author: exam.teacherId,
        teacherId: exam.teacherId,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      await apiService.saveProblem(hiddenProblem);

      nextConfigs.push({
        ...cfg,
        problemId,
        code: displayCode,
        title: cfg.title || displayCode,
        maxPoints: hiddenProblem.totalPoints,
        timeLimit: hiddenProblem.timeLimit,
        memoryLimit: hiddenProblem.memoryLimit,
        order: idx + 1,
      });
    }

    return nextConfigs;
  },

  async deleteHiddenMockProblems(problemIds: string[]): Promise<void> {
    for (const pid of problemIds) {
      if (!pid || !pid.startsWith('__mockprob_')) continue;
      try {
        await apiService.deleteProblem(pid);
      } catch (err) {
        console.warn('[mockExamService] Không xóa được hidden problem:', pid, err);
      }
    }
  },

  /**
   * Đếm số lượng test case thực tế của các bài thi thử (chỉ lấy cột problem_id, cực nhẹ)
   */
  async fetchMockProblemTestCounts(problemIds: string[]): Promise<Record<string, number>> {
    const counts: Record<string, number> = {};
    if (!isSupabaseConfigured() || problemIds.length === 0) return counts;
    try {
      const base = getBaseUrl();
      const res = await fetch(
        `${base}/rest/v1/test_cases?problem_id=like.__mockprob_%25&select=problem_id&limit=10000`,
        {
          headers: apiService.getAntiCacheHeaders(),
          cache: 'no-store',
        }
      );
      if (res.ok) {
        const rows = await res.json();
        if (Array.isArray(rows)) {
          for (const r of rows) {
            const pid = String(r?.problem_id || '');
            if (pid) counts[pid] = (counts[pid] || 0) + 1;
          }
        }
      }
    } catch {
      // Bỏ qua lỗi mạng tạm thời
    }
    return counts;
  },

  async fetchTeacherMockExams(): Promise<MockExam[]> {
    if (!isSupabaseConfigured()) return [];
    const base = getBaseUrl();
    const res = await fetch(`${base}/rest/v1/mock_exams?order=open_at.desc`, {
      headers: apiService.getAntiCacheHeaders(),
      cache: 'no-store',
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(parseSupabaseError(res.status, text));
    }
    const rows = await res.json();
    const exams = Array.isArray(rows) ? rows.map(mapExamRow) : [];

    // Cập nhật số lượng test thực tế từ bảng test_cases
    const allIds = exams.flatMap((e) => e.problemsConfig.map((p) => p.problemId)).filter(Boolean);
    if (allIds.length > 0) {
      const tcCounts = await this.fetchMockProblemTestCounts(allIds);
      if (Object.keys(tcCounts).length > 0) {
        for (const ex of exams) {
          ex.problemsConfig = ex.problemsConfig.map((p) => ({
            ...p,
            testCount: tcCounts[p.problemId] ?? p.testCount ?? 0,
          }));
        }
      }
    }
    return exams;
  },

  async saveMockExam(exam: MockExam): Promise<MockExam> {
    if (!isSupabaseConfigured()) {
      throw new Error('Hệ thống chưa kết nối Supabase Cloud.');
    }
    const base = getBaseUrl();
    const syncedConfigs = await this.syncHiddenMockProblems(exam);
    const nowIso = new Date().toISOString();

    const payload = {
      id: exam.id,
      teacher_id: exam.teacherId,
      title: exam.title.trim() || 'Kỳ thi thử mới',
      description: exam.description || '',
      pdf_url: exam.pdfUrl || null,
      pdf_path: exam.pdfPath || null,
      pdf_name: exam.pdfName || null,
      open_at: exam.openAt,
      duration_minutes: Math.max(1, Number(exam.durationMinutes) || 120),
      timing_mode: exam.timingMode === 'individual' ? 'individual' : 'sync',
      audience_class_ids: exam.audienceClassIds || [],
      problems_config: syncedConfigs,
      roster: exam.roster || [],
      is_published: Boolean(exam.isPublished),
      created_at: exam.createdAt || nowIso,
      updated_at: nowIso,
    };

    const res = await fetch(`${base}/rest/v1/mock_exams?on_conflict=id`, {
      method: 'POST',
      headers: {
        ...apiService.getAntiCacheHeaders(),
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=representation',
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(parseSupabaseError(res.status, errText));
    }

    const rows = await res.json();
    if (Array.isArray(rows) && rows.length > 0) {
      return mapExamRow(rows[0]);
    }
    return {
      ...exam,
      problemsConfig: syncedConfigs,
      updatedAt: nowIso,
    };
  },

  async deleteMockExam(exam: MockExam): Promise<void> {
    if (!isSupabaseConfigured()) return;
    const base = getBaseUrl();
    const cleanId = encodeURIComponent(exam.id);

    // 1. Xóa PDF trên Storage
    if (exam.pdfPath) {
      await this.deleteExamPdf(exam.pdfPath);
    }

    // 2. Xóa các bài nộp mocksub_<examId>_%
    try {
      await fetch(`${base}/rest/v1/submissions?id=like.mocksub_${cleanId}_%25`, {
        method: 'DELETE',
        headers: apiService.getAntiCacheHeaders(),
      });
    } catch {
      // tiếp tục dọn
    }

    // 3. Xóa các bài tập ẩn + test_cases
    await this.deleteHiddenMockProblems(
      exam.problemsConfig.map((p) => p.problemId).filter(Boolean)
    );

    // 4. Xóa kỳ thi thử (attempts tự xóa theo ON DELETE CASCADE)
    const res = await fetch(`${base}/rest/v1/mock_exams?id=eq.${cleanId}`, {
      method: 'DELETE',
      headers: apiService.getAntiCacheHeaders(),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(parseSupabaseError(res.status, errText));
    }
  },

  async fetchExamAttempts(examId: string): Promise<MockExamAttempt[]> {
    if (!isSupabaseConfigured() || !examId) return [];
    const base = getBaseUrl();
    const res = await fetch(
      `${base}/rest/v1/mock_exam_attempts?exam_id=eq.${encodeURIComponent(examId)}&order=submitted_at.asc.nullslast`,
      {
        headers: apiService.getAntiCacheHeaders(),
        cache: 'no-store',
      }
    );
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(parseSupabaseError(res.status, errText));
    }
    const rows = await res.json();
    return Array.isArray(rows) ? rows.map(mapAttemptRow) : [];
  },

  async fetchExamSubmissions(examId: string): Promise<Submission[]> {
    if (!isSupabaseConfigured() || !examId) return [];
    const base = getBaseUrl();
    const select =
      'id,problem_id,problem_code,problem_title,user_id,user_name,class_id,language,status,verdict,total_points_earned,max_total_points,passed_count,total_tests,execution_time,memory,submitted_at';
    const res = await fetch(
      `${base}/rest/v1/submissions?id=like.mocksub_${encodeURIComponent(examId)}_%25&select=${select}&limit=2500`,
      {
        headers: apiService.getAntiCacheHeaders(),
        cache: 'no-store',
      }
    );
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(parseSupabaseError(res.status, errText));
    }
    const rows = await res.json();
    if (!Array.isArray(rows)) return [];
    return rows.map((item: any): Submission => ({
      id: String(item.id),
      problemId: String(item.problem_id),
      problemCode: String(item.problem_code || ''),
      problemTitle: String(item.problem_title || item.problem_code || ''),
      classId: item.class_id || undefined,
      userId: String(item.user_id || ''),
      userName: String(item.user_name || ''),
      language: (item.language || 'cpp') as Submission['language'],
      sourceCode: '',
      submittedAt: String(item.submitted_at || new Date().toISOString()),
      status: (item.status || 'COMPLETED') as Submission['status'],
      totalPointsEarned: Number(item.total_points_earned) || 0,
      maxTotalPoints: Number(item.max_total_points) || 10,
      passedCount: Number(item.passed_count) || 0,
      totalTests: Number(item.total_tests) || 0,
      overallVerdict: (item.verdict || 'PENDING') as Submission['overallVerdict'],
      executionTime: Number(item.execution_time) || 0,
      memory: Number(item.memory) || 0,
      testResults: [],
    }));
  },

  async regradeExamSubmission(submissionId: string): Promise<void> {
    if (!isSupabaseConfigured() || !submissionId) return;
    const base = getBaseUrl();
    const res = await fetch(
      `${base}/rest/v1/submissions?id=eq.${encodeURIComponent(submissionId)}`,
      {
        method: 'PATCH',
        headers: {
          ...apiService.getAntiCacheHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          status: 'PENDING',
          verdict: 'PENDING',
        }),
      }
    );
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(parseSupabaseError(res.status, errText));
    }
  },

  async resetStudentAttempt(
    attemptId: string,
    submissionIds: string[]
  ): Promise<void> {
    if (!isSupabaseConfigured() || !attemptId) return;
    const base = getBaseUrl();
    for (const sid of submissionIds) {
      if (!sid) continue;
      await fetch(`${base}/rest/v1/submissions?id=eq.${encodeURIComponent(sid)}`, {
        method: 'DELETE',
        headers: apiService.getAntiCacheHeaders(),
      }).catch(() => {});
    }
    const res = await fetch(
      `${base}/rest/v1/mock_exam_attempts?id=eq.${encodeURIComponent(attemptId)}`,
      {
        method: 'DELETE',
        headers: apiService.getAntiCacheHeaders(),
      }
    );
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(parseSupabaseError(res.status, errText));
    }
  },

  /**
   * RPC Học sinh: lấy danh sách kỳ thi thử đã công bố (ẩn PDF trước giờ mở đề)
   */
  async fetchStudentMockExams(): Promise<{
    serverNowMs: number;
    exams: StudentMockExamItem[];
  }> {
    if (!isSupabaseConfigured()) {
      return { serverNowMs: Date.now(), exams: [] };
    }
    const base = getBaseUrl();
    const res = await fetch(`${base}/rest/v1/rpc/get_student_mock_exams`, {
      method: 'POST',
      headers: {
        ...apiService.getAntiCacheHeaders(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
      cache: 'no-store',
    });

    observeResponseDateHeader(res);
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(parseSupabaseError(res.status, errText));
    }

    const data = await res.json();
    if (data?.server_now) observeCloudTimestamp(String(data.server_now));
    const serverNowMs = data?.server_now ? Date.parse(String(data.server_now)) : Date.now();
    const rawExams = Array.isArray(data?.exams) ? data.exams : [];

    const exams: StudentMockExamItem[] = rawExams.map((e: any) => ({
      id: String(e.id),
      title: String(e.title || 'Kỳ thi thử'),
      description: String(e.description || ''),
      openAt: String(e.openAt),
      durationMinutes: Math.max(1, Number(e.durationMinutes) || 120),
      timingMode: e.timingMode === 'individual' ? 'individual' : 'sync',
      audienceClassIds: Array.isArray(e.audienceClassIds)
        ? e.audienceClassIds.map((x: unknown) => String(x)).filter(Boolean)
        : [],
      problemCodes: Array.isArray(e.problemCodes)
        ? e.problemCodes.map((c: unknown) => normalizeProblemCode(String(c)))
        : [],
      problemsConfig: Array.isArray(e.problemsConfig)
        ? e.problemsConfig.map((p: any, idx: number) => ({
            problemId: String(p?.problemId || ''),
            code: normalizeProblemCode(p?.code || `BAI${idx + 1}`),
            title: p?.title ? String(p.title) : undefined,
            maxPoints: Number(p?.maxPoints) > 0 ? Number(p.maxPoints) : 10,
            timeLimit: Number(p?.timeLimit) > 0 ? Number(p.timeLimit) : 1.0,
            memoryLimit: Number(p?.memoryLimit) > 0 ? Number(p.memoryLimit) : 1024,
            testCount: Math.max(0, Number(p?.testCount) || 0),
            order: Number(p?.order) > 0 ? Number(p.order) : idx + 1,
          }))
        : [],
      pdfUrl: e.pdfUrl ? String(e.pdfUrl) : null,
      pdfName: e.pdfName ? String(e.pdfName) : null,
      roster: Array.isArray(e.roster)
        ? e.roster.map((r: any) => ({
            sbd: normalizeSbd(r?.sbd || ''),
            fullName: String(r?.fullName || '').trim(),
          }))
        : [],
      attempt: e.attempt ? mapAttemptRow(e.attempt) : null,
    }));

    return {
      serverNowMs: Number.isFinite(serverNowMs) ? serverNowMs : Date.now(),
      exams,
    };
  },

  /**
   * RPC Học sinh: bắt đầu bấm giờ làm bài thi thử
   */
  async startStudentMockExam(examId: string): Promise<{
    serverNowMs: number;
    attempt: MockExamAttempt;
    pdfUrl?: string | null;
    pdfName?: string | null;
    roster: MockExamRosterEntry[];
  }> {
    const base = getBaseUrl();
    const res = await fetch(`${base}/rest/v1/rpc/start_mock_exam_attempt`, {
      method: 'POST',
      headers: {
        ...apiService.getAntiCacheHeaders(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ p_exam_id: examId }),
      cache: 'no-store',
    });

    observeResponseDateHeader(res);
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(parseSupabaseError(res.status, errText));
    }

    const data = await res.json();
    if (data?.server_now) observeCloudTimestamp(String(data.server_now));
    const serverNowMs = data?.server_now ? Date.parse(String(data.server_now)) : Date.now();
    const rosterRaw = Array.isArray(data?.roster) ? data.roster : [];

    return {
      serverNowMs: Number.isFinite(serverNowMs) ? serverNowMs : Date.now(),
      attempt: mapAttemptRow(data.attempt),
      pdfUrl: data?.pdf_url ? String(data.pdf_url) : null,
      pdfName: data?.pdf_name ? String(data.pdf_name) : null,
      roster: rosterRaw
        .map((r: any) => ({
          sbd: normalizeSbd(r?.sbd || ''),
          fullName: String(r?.fullName || '').trim(),
        }))
        .filter((r: MockExamRosterEntry) => Boolean(r.sbd && r.fullName)),
    };
  },

  /**
   * RPC Học sinh: nộp bài thi thử (chỉ được 1 lần, không trả kết quả chấm)
   */
  async submitStudentMockExam(params: {
    examId: string;
    sbd: string;
    files: Array<{
      problemCode: string;
      fileName: string;
      language: string;
      size: number;
      sourceCode: string;
    }>;
    autoSubmitted: boolean;
  }): Promise<{
    ok: boolean;
    sbd?: string | null;
    studentName?: string | null;
    submittedAt: string;
    autoSubmitted: boolean;
    submittedFiles: MockExamAttemptFileMeta[];
  }> {
    const base = getBaseUrl();
    const res = await fetch(`${base}/rest/v1/rpc/submit_mock_exam_attempt`, {
      method: 'POST',
      headers: {
        ...apiService.getAntiCacheHeaders(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        p_exam_id: params.examId,
        p_sbd: params.sbd,
        p_files: params.files,
        p_auto_submitted: params.autoSubmitted,
      }),
      cache: 'no-store',
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(parseSupabaseError(res.status, errText));
    }

    const data = await res.json();
    const filesRaw = Array.isArray(data?.submitted_files) ? data.submitted_files : [];
    return {
      ok: Boolean(data?.ok),
      sbd: data?.sbd ? normalizeSbd(data.sbd) : null,
      studentName: data?.student_name ? String(data.student_name) : null,
      submittedAt: String(data?.submitted_at || new Date().toISOString()),
      autoSubmitted: Boolean(data?.auto_submitted),
      submittedFiles: filesRaw.map((f: any) => ({
        problemCode: normalizeProblemCode(f?.problemCode || ''),
        fileName: String(f?.fileName || ''),
        language:
          f?.language === 'python' || f?.language === 'pascal' || f?.language === 'java'
            ? f.language
            : 'cpp',
        size: Number(f?.size) || 0,
        submissionId: f?.submissionId ? String(f.submissionId) : undefined,
      })),
    };
  },

  /**
   * Đọc danh sách thí sinh (SBD, Họ và Tên) từ file Excel (.xlsx/.xls/.csv)
   */
  async parseRosterExcelFile(file: File): Promise<MockExamRosterEntry[]> {
    const buffer = await file.arrayBuffer();
    const wb = XLSX.read(buffer, { type: 'array' });
    const firstSheet = wb.SheetNames[0];
    if (!firstSheet) return [];
    const ws = wb.Sheets[firstSheet];
    const aoa: unknown[][] = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
    if (!Array.isArray(aoa) || aoa.length === 0) return [];

    const lines: string[] = [];
    for (const row of aoa) {
      if (!Array.isArray(row) || row.length < 2) continue;
      const col0 = String(row[0] ?? '').trim();
      const col1 = String(row[1] ?? '').trim();
      if (!col0 || !col1) continue;
      // Nếu cột 0 là STT (chỉ toàn số 1, 2, 3...) và có cột 2 là tên -> hỗ trợ cả bảng 3 cột (STT | SBD | Họ tên)
      if (/^\d+$/.test(col0) && row.length >= 3 && String(row[2] ?? '').trim()) {
        lines.push(`${col1}\t${String(row[2]).trim()}`);
      } else {
        lines.push(`${col0}\t${col1}`);
      }
    }
    return parseRosterText(lines.join('\n'));
  },

  downloadRosterTemplateExcel(): void {
    const rows = [
      ['SBD', 'Họ và Tên'],
      ['SBD01', 'Nguyễn Văn An'],
      ['SBD02', 'Trần Thị Bình'],
      ['SBD03', 'Lê Hoàng Cường'],
    ];
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = [{ wch: 14 }, { wch: 30 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'DanhSachThi');
    XLSX.writeFile(wb, 'Mau-Danh-Sach-Thi-SBD.xlsx');
  },

  exportScoreboardExcel(exam: MockExam, rows: MockExamScoreboardRow[]): void {
    const headers = [
      'Hạng',
      'SBD',
      'Họ và Tên',
      ...exam.problemsConfig.map((p) => `${p.code} (${p.maxPoints}đ)`),
      `Tổng điểm (${rows[0]?.maxTotalPoints ?? exam.problemsConfig.reduce((a, b) => a + b.maxPoints, 0)}đ)`,
      'Trạng thái',
      'Thời gian nộp',
    ];

    const dataRows = rows.map((row) => {
      const statusText =
        row.attemptStatus === 'SUBMITTED'
          ? row.autoSubmitted
            ? 'Đã nộp (Tự thu)'
            : 'Đã nộp'
          : row.attemptStatus === 'IN_PROGRESS'
          ? 'Đang thi (Chưa nộp)'
          : 'Chưa vào thi';

      const timeText = row.submittedAt
        ? new Date(row.submittedAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })
        : '';

      return [
        row.rank ?? '',
        row.sbd,
        row.fullName,
        ...exam.problemsConfig.map((p) => {
          const cell = row.problemScores[normalizeProblemCode(p.code)];
          if (!cell || cell.status === 'MISSING') return 0;
          if (cell.status === 'PENDING' || cell.status === 'RUNNING') return 'Đang chấm';
          return cell.pointsEarned;
        }),
        row.attemptStatus === 'SUBMITTED' ? row.totalPoints : 0,
        statusText,
        timeText,
      ];
    });

    const ws = XLSX.utils.aoa_to_sheet([headers, ...dataRows]);
    ws['!cols'] = [
      { wch: 8 },
      { wch: 12 },
      { wch: 28 },
      ...exam.problemsConfig.map(() => ({ wch: 14 })),
      { wch: 16 },
      { wch: 18 },
      { wch: 22 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'BangDiemThiThu');
    const safeTitle = exam.title
      .replace(/[^a-zA-Z0-9\u00C0-\u1EF9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 40) || 'ThiThu';
    XLSX.writeFile(wb, `Bang-Diem-${safeTitle}.xlsx`);
  },
};
