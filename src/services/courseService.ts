import { ENV, apiService, isSupabaseConfigured } from './apiService';
import type {
  Course,
  CourseEnrollment,
  CourseLevelCode,
  CourseLiveConfig,
  CourseModule,
  CourseProblemGuide,
  CourseProblemGuideView,
  CourseProblemProgress,
  CourseSession,
  CourseTestNote,
} from '../types/course';
import { observeCloudTimestamp, observeResponseDateHeader } from '../utils/serverTime';

function getBaseUrl(): string {
  return ENV.SUPABASE_URL.replace(/\/+$/, '');
}

function parseCourseApiError(status: number, bodyText: string): string {
  const raw = String(bodyText || '').trim();
  let msg = raw;
  try {
    const json = JSON.parse(raw);
    if (json?.message) msg = String(json.message);
    else if (json?.error_description) msg = String(json.error_description);
    else if (json?.hint) msg = String(json.hint);
  } catch {
    // giữ nguyên raw
  }
  const lower = msg.toLowerCase();
  if (
    status === 404 ||
    lower.includes('42p01') ||
    lower.includes('42883') ||
    lower.includes('does not exist') ||
    lower.includes('could not find the table') ||
    lower.includes('could not find the function')
  ) {
    return 'Cơ sở dữ liệu chưa được nâng cấp cho mục Khóa học. Admin vui lòng chạy file "supabase-courses.sql" trong Supabase SQL Editor (1 lần duy nhất).';
  }
  if (
    status === 401 ||
    status === 403 ||
    lower.includes('row-level security') ||
    lower.includes('permission denied')
  ) {
    return 'Bạn chưa có quyền thực hiện thao tác này hoặc phiên đăng nhập đã hết hạn.';
  }
  return msg || `Lỗi máy chủ (${status})`;
}

function normalizeLevelCode(raw?: string): CourseLevelCode {
  const u = String(raw || '').trim().toUpperCase();
  if (u === 'MG' || u === 'CB' || u === 'HG') return u;
  return 'OTHER';
}

function mapCourseRow(row: any): Course {
  const rawModules = Array.isArray(row?.modules) ? row.modules : [];
  const modules: CourseModule[] = rawModules.map((m: any, mIdx: number) => {
    const rawSessions = Array.isArray(m?.sessions) ? m.sessions : [];
    const sessions: CourseSession[] = rawSessions.map((s: any, sIdx: number) => ({
      id: String(s?.id || `sess_${mIdx + 1}_${sIdx + 1}`),
      order: Number(s?.order) > 0 ? Number(s.order) : sIdx + 1,
      title: String(s?.title || `Buổi ${sIdx + 1}`),
      videoUrl: s?.videoUrl ? String(s.videoUrl) : '',
      videoTitle: s?.videoTitle ? String(s.videoTitle) : '',
      problemIds: Array.isArray(s?.problemIds)
        ? s.problemIds.map((pid: unknown) => String(pid)).filter(Boolean)
        : [],
    }));
    return {
      id: String(m?.id || `mod_${mIdx + 1}`),
      order: Number(m?.order) > 0 ? Number(m.order) : mIdx + 1,
      title: String(m?.title || `Chặng ${mIdx + 1}`),
      summary: m?.summary ? String(m.summary) : '',
      sessions,
    };
  });

  const lc = row?.live_config || {};
  const liveConfig: CourseLiveConfig = {
    scheduleText: String(lc?.scheduleText || ''),
    platform: lc?.platform === 'facebook' ? 'facebook' : 'meet',
    meetingUrl: String(lc?.meetingUrl || ''),
    cutoffHour: Number.isFinite(Number(lc?.cutoffHour)) ? Number(lc.cutoffHour) : 16,
    recordings: Array.isArray(lc?.recordings)
      ? lc.recordings.map((r: any, rIdx: number) => ({
          id: String(r?.id || `rec_${rIdx + 1}`),
          title: String(r?.title || `Buổi chữa bài ${rIdx + 1}`),
          dateLabel: String(r?.dateLabel || ''),
          videoUrl: String(r?.videoUrl || ''),
        }))
      : [],
  };

  return {
    id: String(row.id),
    teacherId: String(row.teacher_id || ''),
    levelCode: normalizeLevelCode(row.level_code),
    title: String(row.title || 'Khóa học'),
    subtitle: String(row.subtitle || ''),
    description: String(row.description || ''),
    priceLabel: String(row.price_label || '299.000đ'),
    originalPriceLabel: row.original_price_label ? String(row.original_price_label) : undefined,
    liveWeeksDefault: Math.max(1, Number(row.live_weeks_default) || 6),
    paymentNote: row.payment_note ? String(row.payment_note) : '',
    paymentQrUrl: row.payment_qr_url ? String(row.payment_qr_url) : null,
    placementNote: row.placement_note ? String(row.placement_note) : '',
    modules,
    liveConfig,
    isPublished: Boolean(row.is_published),
    createdAt: String(row.created_at || new Date().toISOString()),
    updatedAt: String(row.updated_at || new Date().toISOString()),
  };
}

function mapEnrollmentRow(row: any): CourseEnrollment {
  return {
    id: String(row.id),
    courseId: String(row.course_id || ''),
    userId: String(row.user_id || ''),
    studentEmail: row.student_email ? String(row.student_email) : null,
    studentName: row.student_name ? String(row.student_name) : null,
    parentZalo: row.parent_zalo ? String(row.parent_zalo) : null,
    transferNote: row.transfer_note ? String(row.transfer_note) : null,
    status:
      row.status === 'approved' || row.status === 'rejected' ? row.status : 'pending',
    enrolledAt: String(row.enrolled_at || new Date().toISOString()),
    approvedAt: row.approved_at ? String(row.approved_at) : null,
    liveExpiresAt: row.live_expires_at ? String(row.live_expires_at) : null,
  };
}

function mapProgressRow(row: any): CourseProblemProgress {
  return {
    id: String(row.id || ''),
    courseId: String(row.course_id ?? row.courseId ?? ''),
    userId: String(row.user_id ?? row.userId ?? ''),
    problemId: String(row.problem_id ?? row.problemId ?? ''),
    wrongAttempts: Math.max(0, Number(row.wrong_attempts ?? row.wrongAttempts) || 0),
    firstAttemptAt: row.first_attempt_at ?? row.firstAttemptAt ?? null,
    watchedVideoAt: row.watched_video_at ?? row.watchedVideoAt ?? null,
    solvedAt: row.solved_at ?? row.solvedAt ?? null,
    bestPoints: Number(row.best_points ?? row.bestPoints) || 0,
    liveRequestedAt: row.live_requested_at ?? row.liveRequestedAt ?? null,
    liveRequestNote: row.live_request_note ?? row.liveRequestNote ?? null,
  };
}

function mapGuideRow(row: any): CourseProblemGuide {
  const rawNotes = Array.isArray(row?.test_notes) ? row.test_notes : [];
  const testNotes: CourseTestNote[] = rawNotes
    .map((n: any) => ({
      testRange: String(n?.testRange || '').trim(),
      note: String(n?.note || '').trim(),
    }))
    .filter((n: CourseTestNote) => Boolean(n.testRange || n.note));

  return {
    courseId: String(row.course_id || ''),
    problemId: String(row.problem_id || ''),
    hint1: String(row.hint_1 || ''),
    hint2: String(row.hint_2 || ''),
    hint3: String(row.hint_3 || ''),
    solutionMarkdown: String(row.solution_markdown || ''),
    testNotes,
  };
}

const GUIDE_CACHE_PREFIX = 'faminh_course_guide_v1_';

export const courseService = {
  /**
   * Lấy trạng thái quyền tạo khóa học của người dùng hiện tại + danh sách email giáo viên được cấp quyền (nếu là Admin)
   */
  async fetchCourseCreatorPermissions(): Promise<{
    canCreateCourses: boolean;
    allowedTeacherEmails: string[];
  }> {
    if (!isSupabaseConfigured()) {
      return { canCreateCourses: false, allowedTeacherEmails: [] };
    }
    try {
      const res = await fetch(`${getBaseUrl()}/rest/v1/rpc/get_course_creator_permissions`, {
        method: 'POST',
        headers: {
          ...apiService.getAntiCacheHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({}),
        cache: 'no-store',
      });
      if (!res.ok) {
        return { canCreateCourses: false, allowedTeacherEmails: [] };
      }
      const data = await res.json();
      const allowed = Array.isArray(data?.allowed_teacher_emails)
        ? data.allowed_teacher_emails.map((e: unknown) => String(e).trim().toLowerCase()).filter(Boolean)
        : [];
      return {
        canCreateCourses: Boolean(data?.can_create_courses),
        allowedTeacherEmails: allowed,
      };
    } catch {
      return { canCreateCourses: false, allowedTeacherEmails: [] };
    }
  },

  /**
   * Admin tối cao cấp hoặc thu hồi quyền tạo khóa học cho Giáo viên
   */
  async setTeacherCoursePermission(
    teacherEmail: string,
    enabled: boolean
  ): Promise<{ ok: boolean; email: string; canCreateCourses: boolean }> {
    const res = await fetch(`${getBaseUrl()}/rest/v1/rpc/set_teacher_course_permission`, {
      method: 'POST',
      headers: {
        ...apiService.getAntiCacheHeaders(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        p_teacher_email: teacherEmail.trim().toLowerCase(),
        p_enabled: enabled,
      }),
      cache: 'no-store',
    });

    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(parseCourseApiError(res.status, txt));
    }
    const data = await res.json();
    return {
      ok: Boolean(data?.ok),
      email: String(data?.email || teacherEmail),
      canCreateCourses: Boolean(data?.can_create_courses),
    };
  },

  async fetchCourses(options?: { onlyPublished?: boolean }): Promise<Course[]> {
    if (!isSupabaseConfigured()) return [];
    const base = getBaseUrl();
    const filter = options?.onlyPublished ? '&is_published=eq.true' : '';
    const res = await fetch(`${base}/rest/v1/courses?select=*${filter}&order=created_at.desc`, {
      headers: apiService.getAntiCacheHeaders(),
      cache: 'no-store',
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(parseCourseApiError(res.status, txt));
    }
    const rows = await res.json();
    return Array.isArray(rows) ? rows.map(mapCourseRow) : [];
  },

  async saveCourse(course: Course): Promise<Course> {
    if (!isSupabaseConfigured()) {
      throw new Error('Hệ thống chưa kết nối Supabase Cloud.');
    }
    const nowIso = new Date().toISOString();
    const payload = {
      id: course.id,
      teacher_id: course.teacherId.trim().toLowerCase(),
      level_code: course.levelCode || 'MG',
      title: course.title.trim() || 'Khóa học mới',
      subtitle: course.subtitle || '',
      description: course.description || '',
      price_label: course.priceLabel || '299.000đ',
      original_price_label: course.originalPriceLabel || '',
      live_weeks_default: Math.max(1, Number(course.liveWeeksDefault) || 6),
      payment_note: course.paymentNote || '',
      payment_qr_url: course.paymentQrUrl || null,
      placement_note: course.placementNote || '',
      modules: course.modules || [],
      live_config: course.liveConfig || {
        scheduleText: '',
        platform: 'meet',
        meetingUrl: '',
        cutoffHour: 16,
        recordings: [],
      },
      is_published: Boolean(course.isPublished),
      created_at: course.createdAt || nowIso,
      updated_at: nowIso,
    };

    const res = await fetch(`${getBaseUrl()}/rest/v1/courses?on_conflict=id`, {
      method: 'POST',
      headers: {
        ...apiService.getAntiCacheHeaders(),
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=representation',
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(parseCourseApiError(res.status, txt));
    }

    const rows = await res.json();
    if (Array.isArray(rows) && rows.length > 0) {
      return mapCourseRow(rows[0]);
    }
    return { ...course, updatedAt: nowIso };
  },

  async deleteCourse(courseId: string): Promise<void> {
    if (!isSupabaseConfigured() || !courseId) return;
    const res = await fetch(
      `${getBaseUrl()}/rest/v1/courses?id=eq.${encodeURIComponent(courseId)}`,
      {
        method: 'DELETE',
        headers: apiService.getAntiCacheHeaders(),
      }
    );
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(parseCourseApiError(res.status, txt));
    }
  },

  async fetchCourseGuidesForTeacher(courseId: string): Promise<CourseProblemGuide[]> {
    if (!isSupabaseConfigured() || !courseId) return [];
    const res = await fetch(
      `${getBaseUrl()}/rest/v1/course_problem_guides?course_id=eq.${encodeURIComponent(courseId)}`,
      {
        headers: apiService.getAntiCacheHeaders(),
        cache: 'no-store',
      }
    );
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(parseCourseApiError(res.status, txt));
    }
    const rows = await res.json();
    return Array.isArray(rows) ? rows.map(mapGuideRow) : [];
  },

  async saveCourseProblemGuide(guide: CourseProblemGuide): Promise<CourseProblemGuide> {
    const id = `${guide.courseId}__${guide.problemId}`;
    const nowIso = new Date().toISOString();
    const res = await fetch(`${getBaseUrl()}/rest/v1/course_problem_guides?on_conflict=id`, {
      method: 'POST',
      headers: {
        ...apiService.getAntiCacheHeaders(),
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=representation',
      },
      body: JSON.stringify({
        id,
        course_id: guide.courseId,
        problem_id: guide.problemId,
        hint_1: guide.hint1 || '',
        hint_2: guide.hint2 || '',
        hint_3: guide.hint3 || '',
        solution_markdown: guide.solutionMarkdown || '',
        test_notes: guide.testNotes || [],
        updated_at: nowIso,
      }),
    });

    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(parseCourseApiError(res.status, txt));
    }
    const rows = await res.json();
    if (Array.isArray(rows) && rows.length > 0) {
      return mapGuideRow(rows[0]);
    }
    return guide;
  },

  /**
   * Tải on-demand gợi ý 3 bậc, lời giải sau AC và ghi chú test cho học sinh
   * Có cache nhẹ theo cấp độ mở khóa để không tốn Egress lặp lại.
   */
  async fetchCourseProblemGuideForStudent(
    courseId: string,
    problemId: string,
    unlockSignature: string = ''
  ): Promise<CourseProblemGuideView> {
    const cacheKey = `${GUIDE_CACHE_PREFIX}${courseId}_${problemId}`;
    if (typeof localStorage !== 'undefined' && unlockSignature) {
      try {
        const raw = localStorage.getItem(cacheKey);
        if (raw) {
          const parsed = JSON.parse(raw) as {
            sig: string;
            at: number;
            data: CourseProblemGuideView;
          };
          if (parsed.sig === unlockSignature && Date.now() - parsed.at < 5 * 60 * 1000) {
            return parsed.data;
          }
        }
      } catch {
        // bỏ qua lỗi đọc cache
      }
    }

    const res = await fetch(`${getBaseUrl()}/rest/v1/rpc/get_course_problem_guide`, {
      method: 'POST',
      headers: {
        ...apiService.getAntiCacheHeaders(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        p_course_id: courseId,
        p_problem_id: problemId,
      }),
      cache: 'no-store',
    });

    observeResponseDateHeader(res);
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(parseCourseApiError(res.status, txt));
    }

    const data = await res.json();
    if (data?.server_now) observeCloudTimestamp(String(data.server_now));

    const view: CourseProblemGuideView = {
      serverNow: String(data?.server_now || new Date().toISOString()),
      hint1: data?.hint_1 ?? null,
      hint2: data?.hint_2 ?? null,
      hint3: data?.hint_3 ?? null,
      hasHint1: Boolean(data?.has_hint_1),
      hasHint2: Boolean(data?.has_hint_2),
      hasHint3: Boolean(data?.has_hint_3),
      solutionMarkdown: data?.solution_markdown ?? null,
      hasSolution: Boolean(data?.has_solution),
      testNotes: Array.isArray(data?.test_notes)
        ? data.test_notes.map((n: any) => ({
            testRange: String(n?.testRange || ''),
            note: String(n?.note || ''),
          }))
        : [],
      unlocked: {
        hint1: Boolean(data?.unlocked?.hint1),
        hint2: Boolean(data?.unlocked?.hint2),
        hint3: Boolean(data?.unlocked?.hint3),
        solution: Boolean(data?.unlocked?.solution),
      },
    };

    if (typeof localStorage !== 'undefined' && unlockSignature) {
      try {
        localStorage.setItem(
          cacheKey,
          JSON.stringify({ sig: unlockSignature, at: Date.now(), data: view })
        );
      } catch {
        // bỏ qua quota
      }
    }

    return view;
  },

  async fetchEnrollments(courseId?: string): Promise<CourseEnrollment[]> {
    if (!isSupabaseConfigured()) return [];
    const filter = courseId ? `&course_id=eq.${encodeURIComponent(courseId)}` : '';
    const res = await fetch(
      `${getBaseUrl()}/rest/v1/course_enrollments?select=*${filter}&order=enrolled_at.desc`,
      {
        headers: apiService.getAntiCacheHeaders(),
        cache: 'no-store',
      }
    );
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(parseCourseApiError(res.status, txt));
    }
    const rows = await res.json();
    return Array.isArray(rows) ? rows.map(mapEnrollmentRow) : [];
  },

  async requestCourseEnrollment(payload: {
    courseId: string;
    userId: string;
    studentEmail: string;
    studentName: string;
    parentZalo: string;
    transferNote: string;
  }): Promise<CourseEnrollment> {
    const id = `cenr_${payload.courseId}_${payload.userId}`;
    const nowIso = new Date().toISOString();
    const res = await fetch(`${getBaseUrl()}/rest/v1/course_enrollments?on_conflict=course_id,user_id`, {
      method: 'POST',
      headers: {
        ...apiService.getAntiCacheHeaders(),
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=representation',
      },
      body: JSON.stringify({
        id,
        course_id: payload.courseId,
        user_id: payload.userId,
        student_email: payload.studentEmail.trim().toLowerCase(),
        student_name: payload.studentName.trim(),
        parent_zalo: payload.parentZalo.trim(),
        transfer_note: payload.transferNote.trim(),
        status: 'pending',
        enrolled_at: nowIso,
        updated_at: nowIso,
      }),
    });

    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(parseCourseApiError(res.status, txt));
    }
    const rows = await res.json();
    if (Array.isArray(rows) && rows.length > 0) return mapEnrollmentRow(rows[0]);
    return {
      id,
      courseId: payload.courseId,
      userId: payload.userId,
      studentEmail: payload.studentEmail,
      studentName: payload.studentName,
      parentZalo: payload.parentZalo,
      transferNote: payload.transferNote,
      status: 'pending',
      enrolledAt: nowIso,
    };
  },

  async upsertApprovedEnrollment(params: {
    courseId: string;
    userId: string;
    studentEmail: string;
    studentName: string;
    liveWeeks: number;
  }): Promise<CourseEnrollment> {
    const now = new Date();
    const liveExp = new Date(
      now.getTime() + Math.max(1, params.liveWeeks) * 7 * 24 * 60 * 60 * 1000
    );
    const id = `cenr_${params.courseId}_${params.userId}`;
    const res = await fetch(`${getBaseUrl()}/rest/v1/course_enrollments?on_conflict=course_id,user_id`, {
      method: 'POST',
      headers: {
        ...apiService.getAntiCacheHeaders(),
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=representation',
      },
      body: JSON.stringify({
        id,
        course_id: params.courseId,
        user_id: params.userId,
        student_email: params.studentEmail.trim().toLowerCase(),
        student_name: params.studentName.trim(),
        status: 'approved',
        approved_at: now.toISOString(),
        live_expires_at: liveExp.toISOString(),
        updated_at: now.toISOString(),
      }),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(parseCourseApiError(res.status, txt));
    }
    const rows = await res.json();
    if (Array.isArray(rows) && rows.length > 0) return mapEnrollmentRow(rows[0]);
    return {
      id,
      courseId: params.courseId,
      userId: params.userId,
      studentEmail: params.studentEmail,
      studentName: params.studentName,
      status: 'approved',
      enrolledAt: now.toISOString(),
      approvedAt: now.toISOString(),
      liveExpiresAt: liveExp.toISOString(),
    };
  },

  async updateEnrollmentStatus(
    enrollmentId: string,
    status: 'approved' | 'rejected',
    liveWeeks: number = 6
  ): Promise<void> {
    const now = new Date();
    const body: Record<string, unknown> = {
      status,
      updated_at: now.toISOString(),
    };
    if (status === 'approved') {
      const liveExp = new Date(
        now.getTime() + Math.max(1, liveWeeks) * 7 * 24 * 60 * 60 * 1000
      );
      body.approved_at = now.toISOString();
      body.live_expires_at = liveExp.toISOString();
    }
    const res = await fetch(
      `${getBaseUrl()}/rest/v1/course_enrollments?id=eq.${encodeURIComponent(enrollmentId)}`,
      {
        method: 'PATCH',
        headers: {
          ...apiService.getAntiCacheHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      }
    );
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(parseCourseApiError(res.status, txt));
    }
  },

  async updateEnrollmentLiveExpiry(
    enrollmentId: string,
    liveExpiresAtIso: string | null
  ): Promise<void> {
    const res = await fetch(
      `${getBaseUrl()}/rest/v1/course_enrollments?id=eq.${encodeURIComponent(enrollmentId)}`,
      {
        method: 'PATCH',
        headers: {
          ...apiService.getAntiCacheHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          live_expires_at: liveExpiresAtIso,
          updated_at: new Date().toISOString(),
        }),
      }
    );
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(parseCourseApiError(res.status, txt));
    }
  },

  async removeCourseEnrollment(enrollmentId: string): Promise<void> {
    const res = await fetch(
      `${getBaseUrl()}/rest/v1/course_enrollments?id=eq.${encodeURIComponent(enrollmentId)}`,
      {
        method: 'DELETE',
        headers: apiService.getAntiCacheHeaders(),
      }
    );
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(parseCourseApiError(res.status, txt));
    }
  },

  async fetchCourseProgress(
    courseId: string,
    userId?: string
  ): Promise<CourseProblemProgress[]> {
    if (!isSupabaseConfigured() || !courseId) return [];
    const userFilter = userId ? `&user_id=eq.${encodeURIComponent(userId)}` : '';
    const res = await fetch(
      `${getBaseUrl()}/rest/v1/course_problem_progress?course_id=eq.${encodeURIComponent(courseId)}${userFilter}`,
      {
        headers: apiService.getAntiCacheHeaders(),
        cache: 'no-store',
      }
    );
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(parseCourseApiError(res.status, txt));
    }
    const rows = await res.json();
    return Array.isArray(rows) ? rows.map(mapProgressRow) : [];
  },

  async markCourseVideoWatched(courseId: string, problemIds: string[]): Promise<void> {
    if (!isSupabaseConfigured() || !courseId || problemIds.length === 0) return;
    await fetch(`${getBaseUrl()}/rest/v1/rpc/mark_course_video_watched`, {
      method: 'POST',
      headers: {
        ...apiService.getAntiCacheHeaders(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        p_course_id: courseId,
        p_problem_ids: problemIds,
      }),
    }).catch(() => {});
  },

  async recordCourseProblemAttempt(
    courseId: string,
    problemId: string,
    isAc: boolean,
    pointsEarned: number
  ): Promise<CourseProblemProgress | null> {
    if (!isSupabaseConfigured() || !courseId || !problemId) return null;
    const res = await fetch(`${getBaseUrl()}/rest/v1/rpc/record_course_problem_attempt`, {
      method: 'POST',
      headers: {
        ...apiService.getAntiCacheHeaders(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        p_course_id: courseId,
        p_problem_id: problemId,
        p_is_ac: isAc,
        p_points: pointsEarned,
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data ? mapProgressRow(data) : null;
  },

  async requestCourseLiveReview(
    courseId: string,
    problemId: string,
    note: string
  ): Promise<{ ok: boolean; liveRequestedAt: string; liveRequestNote: string }> {
    const res = await fetch(`${getBaseUrl()}/rest/v1/rpc/request_course_live_review`, {
      method: 'POST',
      headers: {
        ...apiService.getAntiCacheHeaders(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        p_course_id: courseId,
        p_problem_id: problemId,
        p_note: note,
      }),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(parseCourseApiError(res.status, txt));
    }
    const data = await res.json();
    return {
      ok: Boolean(data?.ok),
      liveRequestedAt: String(data?.live_requested_at || new Date().toISOString()),
      liveRequestNote: String(data?.live_request_note || note),
    };
  },
};
