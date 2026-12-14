import type { Submission, Verdict } from './judge.ts';

export type MockExamTimingMode = 'sync' | 'individual';

export interface MockExamProblemConfig {
  problemId: string;
  code: string;
  title?: string;
  maxPoints: number;
  timeLimit: number;
  memoryLimit: number;
  testCount: number;
  order: number;
}

export interface MockExamRosterEntry {
  sbd: string;
  fullName: string;
}

export interface MockExam {
  id: string;
  teacherId: string;
  title: string;
  description: string;
  pdfUrl?: string | null;
  pdfPath?: string | null;
  pdfName?: string | null;
  openAt: string;
  durationMinutes: number;
  timingMode: MockExamTimingMode;
  audienceClassIds: string[];
  problemsConfig: MockExamProblemConfig[];
  roster: MockExamRosterEntry[];
  isPublished: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MockExamAttemptFileMeta {
  problemCode: string;
  fileName: string;
  language: 'cpp' | 'python' | 'pascal' | 'java';
  size?: number;
  submissionId?: string;
}

export interface MockExamAttempt {
  id: string;
  examId: string;
  userId: string;
  userEmail?: string | null;
  sbd?: string | null;
  studentName?: string | null;
  startedAt: string;
  deadlineAt: string;
  submittedAt?: string | null;
  autoSubmitted: boolean;
  status: 'IN_PROGRESS' | 'SUBMITTED';
  filesMeta: MockExamAttemptFileMeta[];
}

export interface StudentMockExamItem {
  id: string;
  title: string;
  description: string;
  openAt: string;
  durationMinutes: number;
  timingMode: MockExamTimingMode;
  audienceClassIds: string[];
  problemCodes: string[];
  problemsConfig: MockExamProblemConfig[];
  pdfUrl?: string | null;
  pdfName?: string | null;
  roster?: MockExamRosterEntry[];
  attempt?: MockExamAttempt | null;
}

export interface ParsedMockCodeFile {
  problemCode: string;
  fileName: string;
  relativePath: string;
  language: 'cpp' | 'python' | 'pascal' | 'java';
  size: number;
  sourceCode: string;
}

export interface ParsedMockSubmissionFolder {
  folderName: string;
  normalizedSbd: string;
  matchedStudent: MockExamRosterEntry | null;
  matchedFiles: ParsedMockCodeFile[];
  missingProblemCodes: string[];
  ignoredFileCount: number;
  errorMessage?: string;
}

export interface MockExamProblemScoreCell {
  problemCode: string;
  maxPoints: number;
  pointsEarned: number;
  status: 'MISSING' | 'PENDING' | 'RUNNING' | 'COMPLETED' | 'ERROR';
  verdict?: Verdict;
  passedCount?: number;
  totalTests?: number;
  submissionId?: string;
  fileName?: string;
  language?: string;
}

export interface MockExamScoreboardRow {
  rank: number | null;
  sbd: string;
  fullName: string;
  inRoster: boolean;
  attemptStatus: 'NOT_SUBMITTED' | 'IN_PROGRESS' | 'SUBMITTED';
  submittedAt?: string | null;
  autoSubmitted?: boolean;
  attemptId?: string;
  problemScores: Record<string, MockExamProblemScoreCell>;
  totalPoints: number;
  maxTotalPoints: number;
  isGrading: boolean;
}

export const MOCK_PROBLEM_ID_PREFIX = '__mockprob_';
export const MOCK_SUBMISSION_ID_PREFIX = 'mocksub_';
export const MOCK_TOPIC_PREFIX = '__mock_exam__:';

const MAX_SOURCE_CODE_BYTES = 262144; // 256 KB
const SYSTEM_JUNK_FILE_RE = /^(?:\._|\.DS_Store|desktop\.ini|Thumbs\.db|\.)/i;
const SYSTEM_JUNK_PATH_RE = /(?:^|\/)(?:__MACOSX|\.git|\.svn|\.vscode|\.idea)(?:\/|$)/i;

export function normalizeSbd(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/\s+/g, '')
    .toUpperCase();
}

export function normalizeProblemCode(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .toUpperCase();
}

export function buildHiddenMockProblemId(examId: string, order: number): string {
  const cleanExam = String(examId || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '');
  return `${MOCK_PROBLEM_ID_PREFIX}${cleanExam}_${order}`;
}

export function buildHiddenMockProblemCode(examId: string, displayCode: string): string {
  const shortExam = String(examId || '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(-8)
    .toUpperCase();
  const cleanCode = normalizeProblemCode(displayCode) || 'BAI';
  return `MOCK_${shortExam}_${cleanCode}`;
}

export function detectLanguageFromExtension(
  fileName: string
): 'cpp' | 'python' | 'pascal' | 'java' | null {
  const clean = String(fileName || '').trim();
  const dotIdx = clean.lastIndexOf('.');
  if (dotIdx <= 0) return null;
  const ext = clean.slice(dotIdx).toLowerCase();
  if (ext === '.cpp' || ext === '.cc' || ext === '.cxx' || ext === '.c') return 'cpp';
  if (ext === '.py') return 'python';
  if (ext === '.pas' || ext === '.pp') return 'pascal';
  if (ext === '.java') return 'java';
  return null;
}

function stripFileExtension(fileName: string): string {
  const clean = String(fileName || '').trim();
  const dotIdx = clean.lastIndexOf('.');
  return dotIdx > 0 ? clean.slice(0, dotIdx) : clean;
}

export function parseRosterText(rawText: string): MockExamRosterEntry[] {
  const lines = String(rawText || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n');

  const seen = new Set<string>();
  const result: MockExamRosterEntry[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    let sbdRaw = '';
    let nameRaw = '';

    if (line.includes('\t')) {
      const parts = line.split('\t').map((p) => p.trim()).filter(Boolean);
      if (parts.length >= 2) {
        sbdRaw = parts[0];
        nameRaw = parts.slice(1).join(' ');
      }
    } else if (line.includes('|')) {
      const parts = line.split('|').map((p) => p.trim()).filter(Boolean);
      if (parts.length >= 2) {
        sbdRaw = parts[0];
        nameRaw = parts.slice(1).join(' ');
      }
    } else if (line.includes(';')) {
      const parts = line.split(';').map((p) => p.trim()).filter(Boolean);
      if (parts.length >= 2) {
        sbdRaw = parts[0];
        nameRaw = parts.slice(1).join(' ');
      }
    } else if (line.includes(',')) {
      const idx = line.indexOf(',');
      sbdRaw = line.slice(0, idx).trim();
      nameRaw = line.slice(idx + 1).trim();
    } else {
      const dashMatch = line.match(/^([^\s]+)\s*[-–—:]\s*(.+)$/);
      if (dashMatch) {
        sbdRaw = dashMatch[1].trim();
        nameRaw = dashMatch[2].trim();
      } else {
        const spaceMatch = line.match(/^([^\s]+)\s+(.+)$/);
        if (spaceMatch) {
          sbdRaw = spaceMatch[1].trim();
          nameRaw = spaceMatch[2].trim();
        }
      }
    }

    const cleanSbd = normalizeSbd(sbdRaw);
    const cleanName = nameRaw.replace(/\s+/g, ' ').trim();
    if (!cleanSbd || !cleanName) continue;

    // Bỏ qua dòng tiêu đề thường gặp khi copy từ Excel
    const lowerSbd = cleanSbd.toLowerCase();
    const lowerName = cleanName.toLowerCase();
    if (
      (lowerSbd === 'sbd' || lowerSbd === 'stt' || lowerSbd === 'sobaodanh' || lowerSbd === 'mã') &&
      (lowerName.includes('họ') || lowerName.includes('tên') || lowerName.includes('name'))
    ) {
      continue;
    }

    if (seen.has(cleanSbd)) continue;
    seen.add(cleanSbd);
    result.push({ sbd: cleanSbd, fullName: cleanName });
  }

  return result;
}

export function findRosterStudentBySbd(
  roster: MockExamRosterEntry[],
  folderName: string
): MockExamRosterEntry | null {
  const target = normalizeSbd(folderName);
  if (!target) return null;
  return roster.find((r) => normalizeSbd(r.sbd) === target) || null;
}

export function matchSubmissionFolderFiles(
  folderName: string,
  files: Array<{ relativePath: string; name: string; size: number; content: string }>,
  problemConfigs: MockExamProblemConfig[],
  roster: MockExamRosterEntry[]
): ParsedMockSubmissionFolder {
  const normalizedSbd = normalizeSbd(folderName);
  const matchedStudent = findRosterStudentBySbd(roster, normalizedSbd);
  const problemCodeSet = new Set(problemConfigs.map((p) => normalizeProblemCode(p.code)).filter(Boolean));

  const bestByProblem = new Map<
    string,
    { file: ParsedMockCodeFile; priority: number }
  >();
  let ignoredFileCount = 0;

  for (const item of files) {
    const rel = String(item.relativePath || item.name || '').replace(/\\/g, '/');
    const fileName = String(item.name || rel.split('/').pop() || '').trim();
    if (!fileName || SYSTEM_JUNK_FILE_RE.test(fileName) || SYSTEM_JUNK_PATH_RE.test(rel)) {
      ignoredFileCount++;
      continue;
    }

    const lang = detectLanguageFromExtension(fileName);
    if (!lang) {
      ignoredFileCount++;
      continue;
    }

    if ((item.size || 0) > MAX_SOURCE_CODE_BYTES || !String(item.content || '').trim()) {
      ignoredFileCount++;
      continue;
    }

    // Hỗ trợ SBD01/BAI1.cpp (segments <= 2) hoặc SBD01/BAI1/BAI1.cpp (segments === 3 với thư mục con trùng tên bài)
    const segments = rel.split('/').filter(Boolean);
    const stem = normalizeProblemCode(stripFileExtension(fileName));
    if (!stem || !problemCodeSet.has(stem)) {
      ignoredFileCount++;
      continue;
    }

    let isRootFile = false;
    if (segments.length <= 2) {
      isRootFile = true;
    } else if (segments.length === 3 && normalizeProblemCode(segments[1]) === stem) {
      isRootFile = false;
    } else {
      ignoredFileCount++;
      continue;
    }

    const langScore = lang === 'cpp' ? 4 : lang === 'python' ? 3 : lang === 'pascal' ? 2 : 1;
    const priority = (isRootFile ? 10 : 0) + langScore;

    const existing = bestByProblem.get(stem);
    if (!existing || priority > existing.priority) {
      bestByProblem.set(stem, {
        priority,
        file: {
          problemCode: stem,
          fileName,
          relativePath: rel,
          language: lang,
          size: Number(item.size) || item.content.length,
          sourceCode: item.content.slice(0, MAX_SOURCE_CODE_BYTES),
        },
      });
    }
  }

  const matchedFiles = problemConfigs
    .map((pc) => bestByProblem.get(normalizeProblemCode(pc.code))?.file)
    .filter((f): f is ParsedMockCodeFile => Boolean(f));

  const matchedSet = new Set(matchedFiles.map((f) => f.problemCode));
  const missingProblemCodes = problemConfigs
    .map((pc) => normalizeProblemCode(pc.code))
    .filter((code) => Boolean(code) && !matchedSet.has(code));

  let errorMessage: string | undefined;
  if (!normalizedSbd) {
    errorMessage = 'Tên thư mục không hợp lệ.';
  } else if (!matchedStudent) {
    errorMessage = `Không tìm thấy số báo danh "${normalizedSbd}" trong danh sách thi do giáo viên nạp.`;
  }

  return {
    folderName,
    normalizedSbd,
    matchedStudent,
    matchedFiles,
    missingProblemCodes,
    ignoredFileCount,
    errorMessage,
  };
}

export interface MockExamWindowState {
  phase: 'UPCOMING' | 'OPEN' | 'IN_PROGRESS' | 'SUBMITTED' | 'ENDED';
  openMs: number;
  syncEndMs: number;
  deadlineMs: number;
  remainingMs: number;
  untilOpenMs: number;
}

export function getMockExamWindowState(
  exam: Pick<MockExam, 'openAt' | 'durationMinutes' | 'timingMode'>,
  attempt: Pick<MockExamAttempt, 'startedAt' | 'deadlineAt' | 'status'> | null | undefined,
  nowMs: number
): MockExamWindowState {
  const openMs = Date.parse(exam.openAt);
  const durationMs = Math.max(1, Number(exam.durationMinutes) || 1) * 60 * 1000;
  const syncEndMs = Number.isFinite(openMs) ? openMs + durationMs : nowMs + durationMs;

  if (attempt?.status === 'SUBMITTED') {
    const attemptDeadline = Date.parse(attempt.deadlineAt);
    const deadlineMs = Number.isFinite(attemptDeadline) ? attemptDeadline : syncEndMs;
    return {
      phase: 'SUBMITTED',
      openMs,
      syncEndMs,
      deadlineMs,
      remainingMs: 0,
      untilOpenMs: 0,
    };
  }

  if (Number.isFinite(openMs) && nowMs < openMs) {
    return {
      phase: 'UPCOMING',
      openMs,
      syncEndMs,
      deadlineMs: syncEndMs,
      remainingMs: durationMs,
      untilOpenMs: Math.max(0, openMs - nowMs),
    };
  }

  if (attempt && attempt.status === 'IN_PROGRESS') {
    const attemptDeadline = Date.parse(attempt.deadlineAt);
    const deadlineMs = Number.isFinite(attemptDeadline) ? attemptDeadline : syncEndMs;
    const remainingMs = Math.max(0, deadlineMs - nowMs);
    return {
      phase: remainingMs > 0 ? 'IN_PROGRESS' : 'ENDED',
      openMs,
      syncEndMs,
      deadlineMs,
      remainingMs,
      untilOpenMs: 0,
    };
  }

  if (exam.timingMode === 'sync') {
    const remainingMs = Math.max(0, syncEndMs - nowMs);
    return {
      phase: remainingMs > 0 ? 'OPEN' : 'ENDED',
      openMs,
      syncEndMs,
      deadlineMs: syncEndMs,
      remainingMs,
      untilOpenMs: 0,
    };
  }

  // Chế độ individual chưa bắt đầu thi
  return {
    phase: 'OPEN',
    openMs,
    syncEndMs,
    deadlineMs: nowMs + durationMs,
    remainingMs: durationMs,
    untilOpenMs: 0,
  };
}

function naturalSbdCompare(a: string, b: string): number {
  return String(a || '').localeCompare(String(b || ''), undefined, {
    numeric: true,
    sensitivity: 'base',
  });
}

export function computeMockExamRankings(
  roster: MockExamRosterEntry[],
  attempts: MockExamAttempt[],
  submissions: Submission[],
  problemConfigs: MockExamProblemConfig[]
): MockExamScoreboardRow[] {
  const subById = new Map<string, Submission>();
  const subByProbAndUser = new Map<string, Submission>();
  for (const s of submissions) {
    subById.set(s.id, s);
    subByProbAndUser.set(`${s.problemId}::${s.userId}`, s);
  }

  const maxTotalPoints = +problemConfigs
    .reduce((acc, pc) => acc + (Number(pc.maxPoints) || 0), 0)
    .toFixed(2);

  const attemptBySbd = new Map<string, MockExamAttempt>();
  const orphanAttempts: MockExamAttempt[] = [];
  const rosterSbdSet = new Set(roster.map((r) => normalizeSbd(r.sbd)));

  for (const att of attempts) {
    const sbdKey = normalizeSbd(att.sbd || '');
    if (sbdKey && rosterSbdSet.has(sbdKey)) {
      const prev = attemptBySbd.get(sbdKey);
      if (!prev || att.status === 'SUBMITTED') {
        attemptBySbd.set(sbdKey, att);
      }
    } else {
      orphanAttempts.push(att);
    }
  }

  const buildRow = (
    sbd: string,
    fullName: string,
    inRoster: boolean,
    att?: MockExamAttempt
  ): MockExamScoreboardRow => {
    const problemScores: Record<string, MockExamProblemScoreCell> = {};
    let totalPoints = 0;
    let isGrading = false;

    for (const pc of problemConfigs) {
      const codeKey = normalizeProblemCode(pc.code);
      const maxPoints = Number(pc.maxPoints) || 0;
      const meta = att?.filesMeta?.find((m) => normalizeProblemCode(m.problemCode) === codeKey);
      let sub: Submission | undefined;
      if (meta?.submissionId) {
        sub = subById.get(meta.submissionId);
      }
      if (!sub && att?.userId && pc.problemId) {
        sub = subByProbAndUser.get(`${pc.problemId}::${att.userId}`);
      }

      if (!sub) {
        problemScores[codeKey] = {
          problemCode: codeKey,
          maxPoints,
          pointsEarned: 0,
          status: meta ? 'PENDING' : 'MISSING',
          submissionId: meta?.submissionId,
          fileName: meta?.fileName,
          language: meta?.language,
        };
        if (meta) isGrading = true;
      } else {
        const st = sub.status || 'COMPLETED';
        if (st === 'PENDING' || st === 'RUNNING') isGrading = true;
        const pts = st === 'COMPLETED' ? +(Number(sub.totalPointsEarned) || 0).toFixed(2) : 0;
        totalPoints += pts;
        problemScores[codeKey] = {
          problemCode: codeKey,
          maxPoints,
          pointsEarned: pts,
          status: st,
          verdict: sub.overallVerdict,
          passedCount: sub.passedCount,
          totalTests: sub.totalTests,
          submissionId: sub.id,
          fileName: meta?.fileName,
          language: meta?.language || sub.language,
        };
      }
    }

    return {
      rank: null,
      sbd,
      fullName,
      inRoster,
      attemptStatus: att?.status || 'NOT_SUBMITTED',
      submittedAt: att?.submittedAt || null,
      autoSubmitted: att?.autoSubmitted || false,
      attemptId: att?.id,
      problemScores,
      totalPoints: +totalPoints.toFixed(2),
      maxTotalPoints,
      isGrading,
    };
  };

  const rows: MockExamScoreboardRow[] = [];
  for (const r of roster) {
    const sbdKey = normalizeSbd(r.sbd);
    rows.push(buildRow(sbdKey, r.fullName, true, attemptBySbd.get(sbdKey)));
  }

  for (const att of orphanAttempts) {
    const sbdLabel = normalizeSbd(att.sbd || '') || '—';
    const nameLabel = att.studentName || att.userEmail || att.userId;
    rows.push(buildRow(sbdLabel, nameLabel, false, att));
  }

  rows.sort((a, b) => {
    const aSub = a.attemptStatus === 'SUBMITTED';
    const bSub = b.attemptStatus === 'SUBMITTED';
    if (aSub !== bSub) return aSub ? -1 : 1;
    if (aSub && bSub) {
      if (Math.abs(b.totalPoints - a.totalPoints) > 1e-6) {
        return b.totalPoints - a.totalPoints;
      }
      const ta = a.submittedAt ? Date.parse(a.submittedAt) : Number.MAX_SAFE_INTEGER;
      const tb = b.submittedAt ? Date.parse(b.submittedAt) : Number.MAX_SAFE_INTEGER;
      if (ta !== tb) return ta - tb;
    }
    return naturalSbdCompare(a.sbd, b.sbd);
  });

  // Standard Competition Ranking (1, 2, 2, 4) theo tổng điểm cho thí sinh đã nộp
  let submittedIndex = 0;
  let lastRank = 0;
  let lastScore: number | null = null;
  for (const row of rows) {
    if (row.attemptStatus !== 'SUBMITTED') {
      row.rank = null;
      continue;
    }
    submittedIndex++;
    if (lastScore !== null && Math.abs(row.totalPoints - lastScore) <= 1e-6) {
      row.rank = lastRank;
    } else {
      row.rank = submittedIndex;
      lastRank = submittedIndex;
      lastScore = row.totalPoints;
    }
  }

  return rows;
}
