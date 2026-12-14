export type CourseLevelCode = 'MG' | 'CB' | 'HG' | 'OTHER';

export interface CourseSession {
  id: string;
  order: number;
  title: string;
  videoUrl?: string;
  videoTitle?: string;
  problemIds: string[];
}

export interface CourseModule {
  id: string;
  order: number;
  title: string;
  summary?: string;
  sessions: CourseSession[];
}

export interface CourseLiveRecording {
  id: string;
  title: string;
  dateLabel: string;
  videoUrl: string;
}

export interface CourseLiveConfig {
  scheduleText: string;
  platform: 'meet' | 'facebook';
  meetingUrl: string;
  cutoffHour: number;
  recordings: CourseLiveRecording[];
}

export interface Course {
  id: string;
  teacherId: string;
  levelCode: CourseLevelCode;
  title: string;
  subtitle: string;
  description: string;
  priceLabel: string;
  originalPriceLabel?: string;
  liveWeeksDefault: number;
  paymentNote?: string;
  paymentQrUrl?: string | null;
  placementNote?: string;
  modules: CourseModule[];
  liveConfig: CourseLiveConfig;
  isPublished: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CourseTestNote {
  testRange: string;
  note: string;
}

export interface CourseProblemGuide {
  courseId: string;
  problemId: string;
  hint1: string;
  hint2: string;
  hint3: string;
  solutionMarkdown: string;
  testNotes: CourseTestNote[];
}

export interface CourseProblemGuideView {
  serverNow: string;
  hint1: string | null;
  hint2: string | null;
  hint3: string | null;
  hasHint1: boolean;
  hasHint2: boolean;
  hasHint3: boolean;
  solutionMarkdown: string | null;
  hasSolution: boolean;
  testNotes: CourseTestNote[];
  unlocked: {
    hint1: boolean;
    hint2: boolean;
    hint3: boolean;
    solution: boolean;
  };
}

export interface CourseEnrollment {
  id: string;
  courseId: string;
  userId: string;
  studentEmail?: string | null;
  studentName?: string | null;
  parentZalo?: string | null;
  transferNote?: string | null;
  status: 'pending' | 'approved' | 'rejected';
  enrolledAt: string;
  approvedAt?: string | null;
  liveExpiresAt?: string | null;
}

export interface CourseProblemProgress {
  id: string;
  courseId: string;
  userId: string;
  problemId: string;
  wrongAttempts: number;
  firstAttemptAt?: string | null;
  watchedVideoAt?: string | null;
  solvedAt?: string | null;
  bestPoints: number;
  liveRequestedAt?: string | null;
  liveRequestNote?: string | null;
}

export interface CleanVideoSource {
  provider: 'youtube' | 'drive' | 'direct';
  embedUrl: string;
}

const HOUR_MS = 60 * 60 * 1000;
const VN_OFFSET_MS = 7 * HOUR_MS;

export function parseCleanVideoSource(rawUrl?: string | null): CleanVideoSource | null {
  const clean = String(rawUrl || '').trim();
  if (!clean) return null;

  let parsed: URL;
  try {
    parsed = new URL(clean);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }

  const host = parsed.hostname.toLowerCase();

  // YouTube (youtube.com, youtu.be, youtube-nocookie.com)
  if (
    host === 'youtu.be' ||
    host.endsWith('.youtube.com') ||
    host === 'youtube.com' ||
    host === 'www.youtube-nocookie.com'
  ) {
    let videoId = '';
    if (host === 'youtu.be') {
      videoId = parsed.pathname.replace(/^\/+/, '').split('/')[0] || '';
    } else if (parsed.pathname.startsWith('/watch')) {
      videoId = parsed.searchParams.get('v') || '';
    } else if (parsed.pathname.startsWith('/embed/')) {
      videoId = parsed.pathname.slice('/embed/'.length).split('/')[0] || '';
    } else if (parsed.pathname.startsWith('/shorts/')) {
      videoId = parsed.pathname.slice('/shorts/'.length).split('/')[0] || '';
    } else if (parsed.pathname.startsWith('/live/')) {
      videoId = parsed.pathname.slice('/live/'.length).split('/')[0] || '';
    }

    const safeId = videoId.replace(/[^a-zA-Z0-9_-]/g, '');
    if (!safeId) return null;
    return {
      provider: 'youtube',
      embedUrl: `https://www.youtube-nocookie.com/embed/${safeId}?rel=0&modestbranding=1&iv_load_policy=3`,
    };
  }

  // Google Drive (file/d/<ID>/view, open?id=<ID>, uc?id=<ID>)
  if (host === 'drive.google.com') {
    let fileId = '';
    const fileMatch = parsed.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
    if (fileMatch && fileMatch[1]) {
      fileId = fileMatch[1];
    } else {
      fileId = parsed.searchParams.get('id') || '';
    }
    const safeFileId = fileId.replace(/[^a-zA-Z0-9_-]/g, '');
    if (!safeFileId) return null;
    return {
      provider: 'drive',
      embedUrl: `https://drive.google.com/file/d/${safeFileId}/preview`,
    };
  }

  return {
    provider: 'direct',
    embedUrl: parsed.toString(),
  };
}

export interface HintUnlockState {
  hint1Unlocked: boolean;
  hint2Unlocked: boolean;
  hint3Unlocked: boolean;
  solutionUnlocked: boolean;
  wrongAttempts: number;
  hoursUntil24hUnlock: number | null;
}

export function computeHintUnlockState(
  progress: Pick<CourseProblemProgress, 'wrongAttempts' | 'firstAttemptAt' | 'solvedAt'> | null | undefined,
  nowMs: number = Date.now()
): HintUnlockState {
  const wrongAttempts = Math.max(0, Number(progress?.wrongAttempts) || 0);
  const isAc = Boolean(progress?.solvedAt);
  const firstMs = progress?.firstAttemptAt ? Date.parse(progress.firstAttemptAt) : NaN;
  const hasFirst = Number.isFinite(firstMs);
  const elapsedMs = hasFirst ? Math.max(0, nowMs - firstMs) : 0;
  const passed24h = hasFirst && elapsedMs >= 24 * HOUR_MS;

  let hoursUntil24hUnlock: number | null = null;
  if (!isAc && hasFirst && !passed24h) {
    hoursUntil24hUnlock = Math.max(1, Math.ceil((24 * HOUR_MS - elapsedMs) / HOUR_MS));
  }

  return {
    hint1Unlocked: isAc || passed24h || wrongAttempts >= 3,
    hint2Unlocked: isAc || passed24h || wrongAttempts >= 6,
    hint3Unlocked: isAc || passed24h || wrongAttempts >= 10,
    solutionUnlocked: isAc,
    wrongAttempts,
    hoursUntil24hUnlock,
  };
}

export function isLiveAccessActive(
  liveExpiresAt?: string | null,
  nowMs: number = Date.now()
): boolean {
  if (!liveExpiresAt) return false;
  const expMs = Date.parse(liveExpiresAt);
  if (!Number.isFinite(expMs)) return false;
  return nowMs <= expMs;
}

export interface LiveReviewEligibility {
  allowed: boolean;
  isAfterCutoffToday: boolean;
  reason?: string;
}

export function canRequestLiveReview(params: {
  enrollment: Pick<CourseEnrollment, 'status' | 'liveExpiresAt'> | null | undefined;
  progress: Pick<CourseProblemProgress, 'watchedVideoAt' | 'wrongAttempts' | 'solvedAt'> | null | undefined;
  cutoffHour?: number;
  nowMs?: number;
}): LiveReviewEligibility {
  const nowMs = params.nowMs ?? Date.now();
  const cutoffHour = Number.isFinite(Number(params.cutoffHour)) ? Number(params.cutoffHour) : 16;
  const vnDate = new Date(nowMs + VN_OFFSET_MS);
  const vnHour = vnDate.getUTCHours();
  const isAfterCutoffToday = vnHour >= cutoffHour;

  if (!params.enrollment || params.enrollment.status !== 'approved') {
    return {
      allowed: false,
      isAfterCutoffToday,
      reason: 'Bạn chưa được duyệt vào khóa học này.',
    };
  }

  if (!isLiveAccessActive(params.enrollment.liveExpiresAt, nowMs)) {
    return {
      allowed: false,
      isAfterCutoffToday,
      reason: 'Đã hết thời hạn tham gia buổi chữa bài trực tiếp (6 tuần). Bạn vẫn xem video và làm bài bình thường.',
    };
  }

  if (params.progress?.solvedAt) {
    return {
      allowed: false,
      isAfterCutoffToday,
      reason: 'Bài này bạn đã đạt AC, không cần đăng ký chữa bài.',
    };
  }

  if (!params.progress?.watchedVideoAt) {
    return {
      allowed: false,
      isAfterCutoffToday,
      reason: 'Cần mở xem video bài giảng của buổi này trước khi đăng ký chữa bài.',
    };
  }

  const wrong = Math.max(0, Number(params.progress?.wrongAttempts) || 0);
  if (wrong < 3) {
    return {
      allowed: false,
      isAfterCutoffToday,
      reason: `Cần nộp code thử sức ít nhất 3 lần chưa đạt AC (hiện tại: ${wrong}/3 lần).`,
    };
  }

  return {
    allowed: true,
    isAfterCutoffToday,
  };
}

export function buildWeeklyZaloReport(params: {
  courseTitle: string;
  studentName: string;
  weekLabel: string;
  completedSessionsInWeek: number;
  targetSessionsPerWeek?: number;
  solvedCount: number;
  totalProblems: number;
  liveActive: boolean;
}): string {
  const target = Math.max(1, params.targetSessionsPerWeek ?? 3);
  const isRegular = params.completedSessionsInWeek >= target;
  const statusLabel = isRegular
    ? `Học đều (${params.completedSessionsInWeek}/${target} buổi/tuần)`
    : `Chưa đủ nhịp tuần (${params.completedSessionsInWeek}/${target} buổi/tuần)`;

  return [
    `[FAMINH] Báo cáo học tập ${params.weekLabel} - ${params.courseTitle}`,
    `- Học sinh: ${params.studentName}`,
    `- Nhịp học tuần này: ${statusLabel}`,
    `- Tiến độ bài tập: ${params.solvedCount}/${params.totalProblems} bài đạt AC`,
    `- Quyền chữa bài trực tiếp: ${params.liveActive ? 'Đang hoạt động' : 'Đã hết hạn (vẫn giữ quyền xem video & nộp bài)'}`,
  ].join('\n');
}
