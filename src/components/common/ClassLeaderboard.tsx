import React, { useEffect, useState, useMemo } from 'react';
import { useJudge } from '../../context/JudgeContext';
import { apiService } from '../../services/apiService';
import {
  formatProblemDisplayCode,
  getDuplicateProblemCodeSet,
  isProblemInClass,
} from '../../types/judge';
import { Trophy, Medal, CheckCircle2, Sparkles } from 'lucide-react';

interface ClassLeaderboardProps {
  classId: string;
  hideSubtitle?: boolean;
  hideCountBadge?: boolean;
  variant?: 'default' | 'editorial' | 'teacher-compact' | 'teacher-full';
  maxItems?: number;
  onViewFullLeaderboard?: () => void;
}

interface LeaderboardEntry {
  studentId: string;
  fullName: string;
  email?: string;
  acCount: number;
  solvedCodes: string[];
  lastSolvedAt: string;
  isCurrentUser: boolean;
}

export const ClassLeaderboard: React.FC<ClassLeaderboardProps> = ({
  classId,
  hideSubtitle,
  hideCountBadge,
  variant,
  maxItems,
  onViewFullLeaderboard,
}) => {
  const [expandedStudentIds, setExpandedStudentIds] = useState<Record<string, boolean>>({});
  const [teacherSearch, setTeacherSearch] = useState('');
  const {
    classes,
    topics,
    problems,
    submissions,
    students,
    getStudentsInClass,
    currentStudent,
    isAdminAuthenticated,
    theme,
  } = useJudge();

  const showSubtitle = hideSubtitle !== undefined ? !hideSubtitle : isAdminAuthenticated;
  const showCountBadge = hideCountBadge !== undefined ? !hideCountBadge : isAdminAuthenticated;

  const [cloudAcSubs, setCloudAcSubs] = useState<Array<{
    id: string;
    problemId: string;
    problemCode: string;
    userId: string;
    userName: string;
    classId: string;
    verdict: string;
    submittedAt: string;
  }> | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  // Chỉ thực hiện truy vấn SELECT danh sách bài nộp AC theo class_id hiện tại từ Supabase
  useEffect(() => {
    let isMounted = true;
    if (!classId) {
      setCloudAcSubs([]);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    apiService
      .fetchClassAcSubmissions(classId)
      .then((rows) => {
        if (!isMounted) return;
        if (rows !== null) {
          setCloudAcSubs(rows);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (isMounted) setIsLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [classId, submissions.length]);

  const currentClass = useMemo(
    () => classes.find((c) => c.id === classId) || null,
    [classes, classId]
  );

  const classProblems = useMemo(
    () => problems.filter((p) => isProblemInClass(p, classId, topics, classes)),
    [problems, classId, topics, classes]
  );

  const enrolledStudents = useMemo(
    () => getStudentsInClass(classId),
    [getStudentsInClass, classId, students]
  );

  // Group By student_id và đếm DISTINCT problem_id có trạng thái AC trong class_id hiện tại
  const leaderboardEntries = useMemo<LeaderboardEntry[]>(() => {
    if (!classId) return [];

    // 1. Tạo bản đồ tra cứu bài tập để chuẩn hóa problem_id (ưu tiên id trước code, phân biệt bài trùng mã qua tên chủ đề)
    const duplicateCodes = getDuplicateProblemCodeSet(problems);
    const problemByIdMap = new Map<string, { id: string; code: string }>();
    const problemByCodeMap = new Map<string, { id: string; code: string }>();
    problems.forEach((p) => {
      const pid = (p.id || '').trim().toLowerCase();
      const pcode = (p.code || '').trim().toLowerCase();
      const info = {
        id: p.id,
        code: formatProblemDisplayCode(p, topics, { duplicateCodes }) || p.id,
      };
      if (pid) problemByIdMap.set(pid, info);
      if (pcode && !problemByCodeMap.has(pcode)) problemByCodeMap.set(pcode, info);
    });

    // 2. Tạo bản đồ học sinh của lớp & hệ thống để chuẩn hóa định danh học sinh (Group By ID học sinh)
    const studentLookup = new Map<
      string,
      { id: string; fullName: string; email?: string; role?: string }
    >();

    // Danh sách tài khoản giáo viên / admin cần loại trừ khỏi bảng xếp hạng học sinh
    const staffIdentifiers = new Set<string>(['admin_faminh', 'leduyducminh@gmail.com']);
    students.forEach((s) => {
      if (s.role === 'admin' || s.role === 'teacher') {
        if (s.id) staffIdentifiers.add(s.id.trim().toLowerCase());
        if (s.email) staffIdentifiers.add(s.email.trim().toLowerCase());
        if (s.username) staffIdentifiers.add(s.username.trim().toLowerCase());
      }
    });

    const registerStudent = (stu: {
      id: string;
      fullName: string;
      email?: string;
      username?: string;
      role?: string;
    }) => {
      const canonical = {
        id: stu.id,
        fullName: stu.fullName || stu.email?.split('@')[0] || 'Học sinh',
        email: stu.email || (stu.username?.includes('@') ? stu.username : undefined),
        role: stu.role,
      };
      if (stu.id) studentLookup.set(stu.id.trim().toLowerCase(), canonical);
      if (stu.email) studentLookup.set(stu.email.trim().toLowerCase(), canonical);
      if (stu.username) studentLookup.set(stu.username.trim().toLowerCase(), canonical);
    };

    students.forEach(registerStudent);
    enrolledStudents.forEach(registerStudent);
    if (currentStudent) {
      registerStudent(currentStudent);
    }

    // Tập hợp học sinh chính thức thuộc lớp học này (nếu lớp đã có danh sách thành viên)
    const enrolledKeys = new Set<string>();
    enrolledStudents.forEach((s) => {
      if (s.id) enrolledKeys.add(s.id.trim().toLowerCase());
      if (s.email) enrolledKeys.add(s.email.trim().toLowerCase());
      if (s.username) enrolledKeys.add(s.username.trim().toLowerCase());
      if (s.fullName) enrolledKeys.add(s.fullName.trim().toLowerCase());
    });

    // 3. Hợp nhất nguồn dữ liệu SELECT từ Supabase Cloud và bộ nhớ phiên hiện tại (BẮT BUỘC lọc theo classId và verdict === 'AC')
    const rawAcList: Array<{
      id: string;
      problemId: string;
      problemCode: string;
      userId: string;
      userName: string;
      classId?: string;
      verdict: string;
      submittedAt: string;
    }> = [];

    const seenSubIds = new Set<string>();

    if (cloudAcSubs) {
      cloudAcSubs.forEach((s) => {
        if (s.classId === classId && s.verdict === 'AC') {
          if (s.id) seenSubIds.add(s.id);
          rawAcList.push(s);
        }
      });
    }

    submissions.forEach((s) => {
      if (s.classId === classId && s.overallVerdict === 'AC') {
        if (s.id && seenSubIds.has(s.id)) return;
        if (s.id) seenSubIds.add(s.id);
        rawAcList.push({
          id: s.id,
          problemId: s.problemId,
          problemCode: s.problemCode,
          userId: s.userId,
          userName: s.userName,
          classId: s.classId,
          verdict: s.overallVerdict,
          submittedAt: s.submittedAt,
        });
      }
    });

    // Sắp xếp theo thời gian nộp tăng dần để ghi nhận thời điểm đạt AC đầu tiên của từng bài
    rawAcList.sort(
      (a, b) => new Date(a.submittedAt || 0).getTime() - new Date(b.submittedAt || 0).getTime()
    );

    // 4. GROUP BY ID HỌC SINH & ĐẾM DISTINCT PROBLEM_ID
    const groupedMap = new Map<
      string,
      {
        studentId: string;
        fullName: string;
        email?: string;
        distinctProblems: Map<string, string>; // canonicalProblemId -> problemCode
        lastSolvedAt: string;
      }
    >();

    for (const sub of rawAcList) {
      const rawUid = (sub.userId || '').trim();
      const lowerUid = rawUid.toLowerCase();
      const lowerUname = (sub.userName || '').trim().toLowerCase();

      if (!lowerUid) continue;
      if (staffIdentifiers.has(lowerUid) || lowerUname.startsWith('giáo viên')) continue;

      // Nếu lớp học đã có danh sách thành viên, kiểm tra học sinh có thuộc lớp học này không
      if (enrolledKeys.size > 0) {
        const matchedProfile = studentLookup.get(lowerUid);
        const isMember =
          enrolledKeys.has(lowerUid) ||
          enrolledKeys.has(lowerUname) ||
          (matchedProfile?.id && enrolledKeys.has(matchedProfile.id.toLowerCase())) ||
          (matchedProfile?.email && enrolledKeys.has(matchedProfile.email.toLowerCase()));
        if (!isMember) continue;
      }

      const resolvedStudent = studentLookup.get(lowerUid);
      if (resolvedStudent?.role === 'admin' || resolvedStudent?.role === 'teacher') continue;

      const canonicalStudentId = (resolvedStudent?.id || rawUid).trim();
      const groupKey = canonicalStudentId.toLowerCase();

      const rawPid = (sub.problemId || '').trim().toLowerCase();
      const rawPcode = (sub.problemCode || '').trim().toLowerCase();
      const canonicalProb =
        (rawPid ? problemByIdMap.get(rawPid) : problemByCodeMap.get(rawPcode)) || {
          id: rawPid || rawPcode,
          code: (sub.problemCode || sub.problemId || '').toUpperCase(),
        };

      const distinctProbKey = (canonicalProb.id || rawPid || rawPcode).trim().toLowerCase();
      if (!distinctProbKey) continue;

      let group = groupedMap.get(groupKey);
      if (!group) {
        group = {
          studentId: canonicalStudentId,
          fullName:
            resolvedStudent?.fullName && resolvedStudent.fullName !== 'Học sinh'
              ? resolvedStudent.fullName
              : sub.userName || 'Học sinh',
          email: resolvedStudent?.email,
          distinctProblems: new Map<string, string>(),
          lastSolvedAt: sub.submittedAt || '',
        };
        groupedMap.set(groupKey, group);
      } else if (
        resolvedStudent?.fullName &&
        resolvedStudent.fullName !== 'Học sinh' &&
        group.fullName !== resolvedStudent.fullName
      ) {
        group.fullName = resolvedStudent.fullName;
      }

      // CHỈ ĐẾM DISTINCT PROBLEM_ID: Nếu bài tập này đã AC trước đó thì bỏ qua, không cộng dồn trùng lặp
      if (!group.distinctProblems.has(distinctProbKey)) {
        group.distinctProblems.set(distinctProbKey, canonicalProb.code);
        group.lastSolvedAt = sub.submittedAt || group.lastSolvedAt;
      }
    }

    const curId = (currentStudent?.id || '').trim().toLowerCase();
    const curEmail = (currentStudent?.email || '').trim().toLowerCase();

    const result: LeaderboardEntry[] = [];
    groupedMap.forEach((val) => {
      const acCount = val.distinctProblems.size;
      if (acCount <= 0) return;

      const isCurrentUser = Boolean(
        (curId && val.studentId.toLowerCase() === curId) ||
          (curEmail && val.email && val.email.toLowerCase() === curEmail)
      );

      result.push({
        studentId: val.studentId,
        fullName: val.fullName,
        email: val.email,
        acCount,
        solvedCodes: Array.from(val.distinctProblems.values()),
        lastSolvedAt: val.lastSolvedAt,
        isCurrentUser,
      });
    });

    // Sắp xếp giảm dần theo số bài FULL AC; nếu bằng nhau thì ưu tiên ai hoàn thành sớm hơn
    result.sort((a, b) => {
      if (b.acCount !== a.acCount) return b.acCount - a.acCount;
      const timeA = new Date(a.lastSolvedAt || 0).getTime();
      const timeB = new Date(b.lastSolvedAt || 0).getTime();
      if (timeA !== timeB) return timeA - timeB;
      return a.fullName.localeCompare(b.fullName, 'vi');
    });

    return result;
  }, [classId, cloudAcSubs, submissions, problems, students, enrolledStudents, currentStudent]);

  // Hàm render huy chương cho Top 1, 2, 3 và số thứ tự cho Top 4 trở đi
  const renderRankBadge = (rankIndex: number) => {
    const rank = rankIndex + 1;

    if (rank === 1) {
      return (
        <div
          className={`w-9 h-9 rounded-xl flex items-center justify-center border shrink-0 shadow-2xs ${
            theme === 'light'
              ? 'bg-amber-50 border-amber-300 text-amber-500'
              : 'bg-amber-500/15 border-amber-500/40 text-amber-400'
          }`}
          title="Hạng 1 - Huy chương Vàng"
        >
          <Medal className="w-5 h-5" />
        </div>
      );
    }

    if (rank === 2) {
      return (
        <div
          className={`w-9 h-9 rounded-xl flex items-center justify-center border shrink-0 shadow-2xs ${
            theme === 'light'
              ? 'bg-slate-100 border-slate-300 text-slate-500'
              : 'bg-slate-400/15 border-slate-400/40 text-slate-300'
          }`}
          title="Hạng 2 - Huy chương Bạc"
        >
          <Medal className="w-5 h-5" />
        </div>
      );
    }

    if (rank === 3) {
      return (
        <div
          className={`w-9 h-9 rounded-xl flex items-center justify-center border shrink-0 shadow-2xs ${
            theme === 'light'
              ? 'bg-orange-50 border-orange-300 text-amber-700'
              : 'bg-amber-700/20 border-amber-600/40 text-amber-500'
          }`}
          title="Hạng 3 - Huy chương Đồng"
        >
          <Medal className="w-5 h-5" />
        </div>
      );
    }

    // Top 4 trở đi dùng số
    return (
      <div
        className={`w-9 h-9 rounded-xl flex items-center justify-center font-mono text-xs font-extrabold border shrink-0 ${
          theme === 'light'
            ? 'bg-stone-50 border-stone-200 text-stone-600'
            : 'bg-stone-900 border-stone-800 text-stone-400'
        }`}
        title={`Hạng ${rank}`}
      >
        #{rank}
      </div>
    );
  };

  // Giao diện Editorial ấm áp cho màn Giáo viên (Đứng đầu lớp / Bảng xếp hạng đầy đủ)
  if (variant === 'teacher-compact' || variant === 'teacher-full') {
    const isCompact = variant === 'teacher-compact';
    const totalProbs = classProblems.length;
    const q = teacherSearch.trim().toLowerCase();
    const filteredEntries =
      !isCompact && q
        ? leaderboardEntries.filter(
            (e) =>
              e.fullName.toLowerCase().includes(q) ||
              (e.email ? e.email.toLowerCase().includes(q) : false)
          )
        : leaderboardEntries;
    const visibleEntries = isCompact
      ? filteredEntries.slice(0, maxItems ?? 2)
      : filteredEntries;

    return (
      <section style={{ fontFamily: "'Be Vietnam Pro', sans-serif" }}>
        {/* Header section */}
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2 mb-2.5">
          <h2
            className="text-[20px] font-bold tracking-tight text-[#18181B]"
            style={{ fontFamily: "'Be Vietnam Pro', sans-serif" }}
          >
            {isCompact ? 'Đứng đầu lớp' : 'Bảng xếp hạng'}
          </h2>
          <p className="text-[13px] text-[#52525B]">
            Xếp theo số bài đúng 100%, không tính trùng bài nộp lại · {leaderboardEntries.length} học sinh đã có bài Full AC
          </p>
        </div>

        {/* Ô tìm kiếm trong chế độ Bảng xếp hạng đầy đủ khi lớp đông */}
        {!isCompact && leaderboardEntries.length >= 6 && (
          <div className="mb-3 flex justify-end">
            <input
              type="text"
              value={teacherSearch}
              onChange={(e) => setTeacherSearch(e.target.value)}
              placeholder="Tìm học sinh theo họ tên hoặc email"
              className="w-full sm:w-[300px] px-3.5 py-2 bg-white border border-[#D4D4D8] rounded-lg text-[13px] text-[#18181B] placeholder-[#71717A] focus:outline-none focus:border-[#18181B]"
            />
          </div>
        )}

        {/* Nội dung danh sách xếp hạng */}
        {isLoading && leaderboardEntries.length === 0 ? (
          <div className="border-t-[1.5px] border-[#18181B] border-b border-[#D4D4D8] py-6 text-[13.5px] text-[#52525B]">
            Đang tải bảng xếp hạng lớp học...
          </div>
        ) : visibleEntries.length === 0 ? (
          <div className="border-t-[1.5px] border-[#18181B] border-b border-[#D4D4D8] py-6 text-[13.5px] text-[#52525B]">
            {!isCompact && q
              ? 'Không tìm thấy học sinh phù hợp với từ khóa tìm kiếm.'
              : 'Chưa có học sinh nào đạt Full AC trong lớp học này.'}
          </div>
        ) : (
          <div className="border-t-[1.5px] border-[#18181B] border-b border-[#D4D4D8] divide-y divide-[#D4D4D8]">
            {visibleEntries.map((entry) => {
              const rank = leaderboardEntries.findIndex((x) => x.studentId === entry.studentId) + 1;
              const pct =
                totalProbs > 0 ? Math.min(100, Math.round((entry.acCount / totalProbs) * 1000) / 10) : 0;
              const isExpanded = !isCompact && Boolean(expandedStudentIds[entry.studentId]);
              const shownCodes = isExpanded ? entry.solvedCodes : entry.solvedCodes.slice(0, 6);
              const remainingCount = Math.max(0, entry.solvedCodes.length - shownCodes.length);

              return (
                <div
                  key={entry.studentId}
                  className="py-4 grid grid-cols-1 sm:grid-cols-[36px_minmax(0,1fr)_210px] items-center gap-x-4 gap-y-2.5"
                >
                  {/* Hạng */}
                  <div className="hidden sm:block font-mono text-[13.5px] text-[#52525B] tabular-nums">
                    {rank}
                  </div>

                  {/* Tên học sinh & danh sách mã bài Full AC */}
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-2.5">
                      <span className="sm:hidden font-mono text-[13px] text-[#52525B] tabular-nums">
                        {rank}.
                      </span>
                      <span className="text-[15px] font-bold text-[#18181B] leading-snug truncate">
                        {entry.fullName}
                      </span>
                      {!isCompact && entry.email && (
                        <span className="hidden md:inline font-mono text-[12px] text-[#71717A] truncate">
                          {entry.email}
                        </span>
                      )}
                    </div>

                    {entry.solvedCodes.length > 0 && (
                      <div className="mt-1 text-[11.5px] text-[#52525B] leading-relaxed break-words">
                        <span className="font-mono tracking-[0.01em]">
                          {shownCodes.join(' · ')}
                        </span>
                        {remainingCount > 0 && (
                          isCompact ? (
                            <span> và {remainingCount} bài khác</span>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedStudentIds((prev) => ({
                                  ...prev,
                                  [entry.studentId]: true,
                                }))
                              }
                              className="ml-1 text-[#D32F2F] hover:underline cursor-pointer"
                            >
                              và {remainingCount} bài khác
                            </button>
                          )
                        )}
                        {isExpanded && entry.solvedCodes.length > 6 && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedStudentIds((prev) => ({
                                ...prev,
                                [entry.studentId]: false,
                              }))
                            }
                            className="ml-2 text-[#52525B] hover:text-[#18181B] underline cursor-pointer"
                          >
                            Thu gọn
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Cột phải: Full AC + thanh tiến độ */}
                  <div className="w-full sm:w-[210px] shrink-0">
                    <div className="flex items-baseline justify-between gap-2 mb-2">
                      <span className="text-[12px] text-[#52525B]">Full AC</span>
                      <span className="font-mono text-[13.5px] font-bold text-[#18181B] tabular-nums">
                        {entry.acCount}
                        {totalProbs > 0 ? ` / ${totalProbs}` : ''} bài
                      </span>
                    </div>
                    <div className="h-[5px] w-full rounded-full bg-[#E5DEC9] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${pct}%`,
                          backgroundColor: totalProbs > 0 && entry.acCount >= totalProbs ? '#2D6A4F' : '#D32F2F',
                        }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Liên kết chuyển sang tab Bảng xếp hạng đầy đủ */}
        {isCompact && onViewFullLeaderboard && leaderboardEntries.length > 0 && (
          <div className="mt-3.5">
            <button
              type="button"
              onClick={onViewFullLeaderboard}
              className="text-[13px] font-semibold text-[#D32F2F] hover:text-[#B71C1C] hover:underline transition-colors cursor-pointer"
            >
              Xem bảng xếp hạng đầy đủ →
            </button>
          </div>
        )}
      </section>
    );
  }

  // Giao diện Editorial cho màn học sinh khớp 100% bản mẫu
  if (variant === 'editorial' || (!isAdminAuthenticated && variant !== 'default')) {
    const totalProbs = classProblems.length;
    return (
      <section>
        <h2 style={{ fontSize: 22, fontWeight: 700 }}>Bảng xếp hạng</h2>
        <p className="fj-m" style={{ margin: '4px 0 16px' }}>Số bài Full AC trên {totalProbs} bài</p>
        {isLoading && leaderboardEntries.length === 0 ? (
          <div className="fj-r fj-m" style={{ padding: '16px 0', fontSize: 14 }}>Đang tải bảng xếp hạng...</div>
        ) : leaderboardEntries.length === 0 ? (
          <div className="fj-r fj-m" style={{ padding: '16px 0', fontSize: 14 }}>Chưa có học sinh nào nộp bài Full AC.</div>
        ) : (
          leaderboardEntries.map((entry, idx) => {
            const rank = idx + 1;
            return (
              <div
                key={entry.studentId}
                className="fj-r fj-lb"
                style={entry.isCurrentUser ? { background: '#FDECEC', borderRadius: 6 } : {}}
              >
                <span className="fj-mono fj-m">{rank}</span>
                <b style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {entry.fullName} {entry.isCurrentUser ? '(bạn)' : ''}
                </b>
                <span className="fj-mono">{entry.acCount}/{totalProbs}</span>
              </div>
            );
          })
        )}
      </section>
    );
  }

  return (
    <div
      className={`rounded-2xl border p-5 sm:p-6 transition-colors ${
        theme === 'light'
          ? 'bg-white border-stone-200 shadow-2xs'
          : 'bg-[#0d121d] border-stone-800'
      }`}
    >
      {/* Header Bảng Xếp Hạng Lớp Học */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4 pb-3.5 border-b border-stone-200 dark:border-stone-800">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-500 flex items-center justify-center shrink-0">
            <Trophy className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3
                className={`text-base sm:text-lg font-black tracking-tight ${
                  theme === 'light' ? 'text-stone-900' : 'text-white'
                }`}
              >
                Bảng Xếp Hạng Lớp Học
              </h3>
              {currentClass && (
                <span className="px-2.5 py-0.5 rounded-lg text-[11px] font-mono font-bold bg-red-500/15 text-[#c51f26] dark:text-red-400 border border-red-500/20">
                  {currentClass.className}
                </span>
              )}
            </div>
            {showSubtitle && (
              <p className={`text-xs mt-0.5 ${theme === 'light' ? 'text-stone-500' : 'text-stone-400'}`}>
                Xếp hạng theo số bài giải đúng 100% (Full AC) trong lớp • Không tính trùng bài nộp lại
              </p>
            )}
          </div>
        </div>

        {showCountBadge && (
          <div className="flex items-center gap-2">
            <span
              className={`text-xs font-mono font-bold px-3 py-1.5 rounded-xl border ${
                theme === 'light'
                  ? 'bg-stone-50 border-stone-200 text-stone-700'
                  : 'bg-stone-900 border-stone-800 text-stone-300'
              }`}
            >
              {leaderboardEntries.length} học sinh đạt AC
            </span>
          </div>
        )}
      </div>

      {/* Nội dung Bảng Xếp Hạng */}
      {isLoading && leaderboardEntries.length === 0 ? (
        <div className="py-8 text-center text-xs text-stone-400 dark:text-stone-500 animate-pulse">
          Đang tải dữ liệu bảng xếp hạng lớp học...
        </div>
      ) : leaderboardEntries.length === 0 ? (
        /* Empty State khi chưa có học sinh nào nộp bài AC trong lớp này */
        <div
          className={`rounded-xl py-10 px-4 text-center border border-dashed ${
            theme === 'light'
              ? 'bg-stone-50/60 border-stone-200'
              : 'bg-stone-950/40 border-stone-800/80'
          }`}
        >
          <Trophy
            className={`w-8 h-8 mx-auto mb-2.5 opacity-40 ${
              theme === 'light' ? 'text-stone-400' : 'text-stone-500'
            }`}
          />
          <p
            className={`text-xs sm:text-sm font-medium ${
              theme === 'light' ? 'text-stone-400' : 'text-stone-500'
            }`}
          >
            Chưa có dữ liệu xếp hạng cho lớp học này
          </p>
        </div>
      ) : (
        /* Dynamic List: Hiển thị đúng số lượng học sinh thực tế có trong mảng */
        <div className="space-y-2.5">
          {leaderboardEntries.map((entry, idx) => {
            const rank = idx + 1;
            const totalProbs = classProblems.length;

            return (
              <div
                key={entry.studentId}
                className={`p-3.5 sm:px-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-all ${
                  entry.isCurrentUser
                    ? theme === 'light'
                      ? 'bg-red-50/60 border-red-300 shadow-2xs'
                      : 'bg-red-950/20 border-red-500/40'
                    : rank === 1
                    ? theme === 'light'
                      ? 'bg-amber-50/40 border-amber-200/90'
                      : 'bg-amber-500/5 border-amber-500/25'
                    : theme === 'light'
                    ? 'bg-stone-50/50 border-stone-200/80 hover:border-stone-300'
                    : 'bg-stone-900/50 border-stone-800/80 hover:border-stone-700'
                }`}
              >
                {/* Cột Trái: Huy chương / Thứ hạng + Avatar + Họ tên học sinh */}
                <div className="flex items-center gap-3 min-w-0">
                  {renderRankBadge(idx)}

                  <div
                    className={`w-9 h-9 rounded-xl font-bold text-xs flex items-center justify-center shrink-0 border ${
                      rank === 1
                        ? 'bg-amber-500 text-white border-amber-400'
                        : rank === 2
                        ? 'bg-slate-500 text-white border-slate-400'
                        : rank === 3
                        ? 'bg-amber-700 text-white border-amber-600'
                        : theme === 'light'
                        ? 'bg-red-50 text-[#c51f26] border-red-200'
                        : 'bg-red-950/50 text-red-400 border-red-900/50'
                    }`}
                  >
                    {entry.fullName.charAt(0).toUpperCase()}
                  </div>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`font-bold text-sm truncate ${
                          theme === 'light' ? 'text-stone-900' : 'text-white'
                        }`}
                      >
                        {entry.fullName}
                      </span>

                      {rank <= 3 && (
                        <span
                          className={`text-[10px] font-mono font-extrabold px-2 py-0.5 rounded-md border ${
                            rank === 1
                              ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30'
                              : rank === 2
                              ? 'bg-slate-400/15 text-slate-600 dark:text-slate-300 border-slate-400/30'
                              : 'bg-amber-700/15 text-amber-700 dark:text-amber-500 border-amber-700/30'
                          }`}
                        >
                          TOP {rank}
                        </span>
                      )}

                      {entry.isCurrentUser && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-[#c51f26] text-white">
                          <Sparkles className="w-2.5 h-2.5" /> Bạn
                        </span>
                      )}
                    </div>

                    {/* Danh sách mã bài đã giải đúng (distinct) */}
                    {entry.solvedCodes.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1 mt-1">
                        {entry.solvedCodes.slice(0, 6).map((code) => (
                          <span
                            key={code}
                            className={`font-mono text-[10px] px-1.5 py-0.2 rounded border ${
                              theme === 'light'
                                ? 'bg-white text-stone-600 border-stone-200'
                                : 'bg-stone-950 text-stone-400 border-stone-800'
                            }`}
                          >
                            {code}
                          </span>
                        ))}
                        {entry.solvedCodes.length > 6 && (
                          <span className="font-mono text-[10px] text-stone-400">
                            +{entry.solvedCodes.length - 6} bài
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Cột Phải: Tổng số bài FULL AC */}
                <div className="flex items-center justify-end gap-3 shrink-0">
                  <div
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl font-mono text-xs font-extrabold border ${
                      theme === 'light'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                    }`}
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>
                      {entry.acCount}
                      {totalProbs > 0 ? ` / ${totalProbs}` : ''} bài Full AC
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

