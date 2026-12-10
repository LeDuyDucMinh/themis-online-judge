import React, { useState, useMemo } from 'react';
import { useJudge } from '../../context/JudgeContext';
import { storageService } from '../../services/storageService';
import { normalizeOwnerEmail, type StudentUser, type Classroom } from '../../types/judge';
import { ClassExpiryModal } from './ClassExpiryModal';
import {
  formatExpiryDateVN,
  getRemainingDays,
  isClassMembershipExpired,
  EXPIRY_WARNING_DAYS,
} from '../../utils/serverTime';

interface EnrolledClassEntry {
  classroom: Classroom;
  expiresAt: string | null;
}

interface UserManagerProps {
  mode?: 'admin' | 'teacher';
}

export const UserManager: React.FC<UserManagerProps> = ({ mode = 'teacher' }) => {
  const {
    students,
    allStudents,
    classes,
    allClasses,
    classStudents,
    serverNowMs,
    adminEmail,
    isSuperAdmin,
    deleteStudent,
    updateStudentClassExpiry,
    openConfirmModal,
  } = useJudge();

  const isAdminMode = mode === 'admin' && isSuperAdmin;
  const scopedClasses = isAdminMode ? allClasses : classes;
  const sourceStudents = isAdminMode ? allStudents : students;

  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState<'students_only' | 'all'>('students_only');
  const [teacherFilter, setTeacherFilter] = useState<string>('ALL');
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [expiryTarget, setExpiryTarget] = useState<{
    student: StudentUser;
    classroom: Classroom;
    expiresAt: string | null;
  } | null>(null);

  const liveClassStudents = useMemo(() => {
    return classStudents.length > 0 ? classStudents : storageService.getClassStudents();
  }, [classStudents]);

  const getDisplayName = (student: StudentUser): string => {
    if (student.fullName && student.fullName.trim() && student.fullName !== 'Học sinh') {
      return student.fullName.trim();
    }
    const custom = storageService.getStudentCustomName(student.id, student.email || student.username);
    if (custom && custom.trim() && custom !== 'Học sinh') return custom.trim();
    return student.username || 'Chưa đặt tên';
  };

  const getDisplayEmail = (student: StudentUser): string => {
    const raw = student.email || (student.username && student.username.includes('@') ? student.username : null);
    return (raw || student.username || 'Chưa cập nhật email').trim().toLowerCase();
  };

  const isTeacherAccount = (student: StudentUser): boolean => {
    if (student.role === 'admin' || student.role === 'teacher') return true;
    if (student.role === 'student') return false;
    const email = getDisplayEmail(student);
    if (!isAdminMode && adminEmail && email === adminEmail.toLowerCase().trim()) return true;
    const rolesMap = storageService.getUserRolesMap();
    if (rolesMap[email] === 'admin' || rolesMap[email] === 'teacher') return true;
    return false;
  };

  const getUserClassesWithExpiry = (student: StudentUser): EnrolledClassEntry[] => {
    const cleanId = (student.id || '').trim().toLowerCase();
    const cleanUser = (student.username || '').trim().toLowerCase();
    const cleanEmail = (student.email || '').trim().toLowerCase();

    const enrolledMap = new Map<string, string | null>();
    liveClassStudents.forEach((cs) => {
      if (cs.status && cs.status !== 'approved') return;
      if (isClassMembershipExpired(cs.expiresAt, serverNowMs)) return;
      const csId = (cs.studentId || '').trim().toLowerCase();
      const csUser = (cs.studentUsername || '').trim().toLowerCase();
      const csEmail = (cs.studentEmail || '').trim().toLowerCase();
      if (
        (cleanId && (csId === cleanId || csUser === cleanId || csEmail === cleanId)) ||
        (cleanUser && (csId === cleanUser || csUser === cleanUser || csEmail === cleanUser)) ||
        (cleanEmail && (csEmail === cleanEmail || csUser === cleanEmail || csId === cleanEmail))
      ) {
        enrolledMap.set(cs.classId, cs.expiresAt || null);
      }
    });

    return scopedClasses
      .filter((c) => enrolledMap.has(c.id))
      .map((c) => ({
        classroom: c,
        expiresAt: enrolledMap.get(c.id) || null,
      }));
  };

  const myClassIdSet = useMemo(() => new Set(scopedClasses.map((c) => c.id)), [scopedClasses]);

  const teacherStudentKeySet = useMemo(() => {
    const keys = new Set<string>();
    if (isAdminMode) return keys;
    liveClassStudents.forEach((cs) => {
      if (!myClassIdSet.has(cs.classId)) return;
      if (cs.status === 'rejected') return;
      if ((!cs.status || cs.status === 'approved') && isClassMembershipExpired(cs.expiresAt, serverNowMs)) return;
      if (cs.studentId) keys.add(cs.studentId.trim().toLowerCase());
      if (cs.studentUsername) keys.add(cs.studentUsername.trim().toLowerCase());
      if (cs.studentEmail) keys.add(cs.studentEmail.trim().toLowerCase());
    });
    return keys;
  }, [isAdminMode, liveClassStudents, myClassIdSet, serverNowMs]);

  const adminTeacherFilterOptions = useMemo(() => {
    if (!isAdminMode) return [];
    const set = new Set<string>();
    allClasses.forEach((c) => {
      const owner = normalizeOwnerEmail(c.teacherId);
      if (owner) set.add(owner);
    });
    return Array.from(set).sort();
  }, [isAdminMode, allClasses]);

  const validEmailStudents = useMemo(() => {
    const studentMap = new Map<string, StudentUser>();
    sourceStudents.forEach((s) => {
      const email = (s.email || (s.username && s.username.includes('@') ? s.username : '')).trim().toLowerCase();
      if (!email || !email.includes('@')) return;
      const existing = studentMap.get(email);
      if (!existing) {
        studentMap.set(email, s);
      } else {
        const isExistingUUID = existing.id && !existing.id.startsWith('student_');
        const isNewUUID = s.id && !s.id.startsWith('student_');
        if (isNewUUID && !isExistingUUID) {
          studentMap.set(email, s);
        } else if (new Date(s.createdAt || 0).getTime() >= new Date(existing.createdAt || 0).getTime()) {
          studentMap.set(email, s);
        }
      }
    });
    return Array.from(studentMap.values());
  }, [sourceStudents]);

  const filteredStudents = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return validEmailStudents.filter((s) => {
      const isStaff = isTeacherAccount(s);
      if (!isAdminMode) {
        if (isStaff) return false;
        const sId = (s.id || '').trim().toLowerCase();
        const sUser = (s.username || '').trim().toLowerCase();
        const sEmail = (s.email || '').trim().toLowerCase();
        const inMyClasses =
          (sId && teacherStudentKeySet.has(sId)) ||
          (sUser && teacherStudentKeySet.has(sUser)) ||
          (sEmail && teacherStudentKeySet.has(sEmail));
        if (!inMyClasses) return false;
      } else {
        if (roleFilter === 'students_only' && isStaff) return false;
        if (teacherFilter !== 'ALL') {
          const enrolled = getUserClassesWithExpiry(s);
          if (!enrolled.some((e) => normalizeOwnerEmail(e.classroom.teacherId) === teacherFilter)) {
            return false;
          }
        }
      }
      if (!q) return true;
      const name = getDisplayName(s).toLowerCase();
      const email = getDisplayEmail(s).toLowerCase();
      const username = (s.username || '').toLowerCase();
      return name.includes(q) || email.includes(q) || username.includes(q);
    });
  }, [
    validEmailStudents,
    searchTerm,
    isAdminMode,
    teacherStudentKeySet,
    roleFilter,
    teacherFilter,
    liveClassStudents,
    scopedClasses,
  ]);

  const handleDeleteUserCompletely = (student: StudentUser) => {
    const name = getDisplayName(student);
    const email = getDisplayEmail(student);

    openConfirmModal({
      title: 'Xóa tài khoản người dùng',
      message: `Bạn có chắc chắn muốn xóa vĩnh viễn tài khoản "${name}" (${email})? Toàn bộ bài nộp và liên kết lớp học của người dùng này sẽ bị hủy.`,
      confirmLabel: 'Xóa tài khoản',
      onConfirm: async () => {
        try {
          setDeletingId(student.id);
          await deleteStudent(student.id);
        } finally {
          setDeletingId(null);
        }
      },
    });
  };

  return (
    <div className="space-y-6" style={{ fontFamily: "'Be Vietnam Pro', sans-serif" }}>
      {/* Header */}
      <div>
        <h1 className="text-3xl font-bold text-[#18181B] tracking-tight">
          {isAdminMode ? 'Tất cả học sinh' : 'Học sinh trong lớp của bạn'}
        </h1>
        <p className="text-sm text-[#52525B] mt-1">
          {isAdminMode
            ? 'Danh sách toàn bộ tài khoản học sinh trên hệ thống, lớp đang học và thao tác quản trị.'
            : 'Danh sách học sinh đang theo học các lớp do bạn phụ trách.'}
        </p>
      </div>

      {/* Search Bar & Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-2">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Tìm theo tên, email hoặc username"
            className="w-full sm:max-w-md px-4 py-2.5 bg-white border border-[#D4D4D8] rounded-lg text-sm text-[#18181B] placeholder-[#9CA3AF] focus:outline-none focus:border-[#18181B]"
          />

          {isAdminMode && (
            <>
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value as 'students_only' | 'all')}
                className="px-3.5 py-2.5 bg-white border border-[#D4D4D8] rounded-lg text-sm text-[#18181B] focus:outline-none focus:border-[#18181B]"
              >
                <option value="students_only">Chỉ tài khoản Học sinh</option>
                <option value="all">Tất cả tài khoản</option>
              </select>

              <select
                value={teacherFilter}
                onChange={(e) => setTeacherFilter(e.target.value)}
                className="px-3.5 py-2.5 bg-white border border-[#D4D4D8] rounded-lg text-sm text-[#18181B] focus:outline-none focus:border-[#18181B]"
              >
                <option value="ALL">Lọc theo giáo viên: Tất cả</option>
                {adminTeacherFilterOptions.map((email) => (
                  <option key={email} value={email}>
                    GV: {email}
                  </option>
                ))}
              </select>
            </>
          )}
        </div>

        <div className="text-sm text-[#52525B] whitespace-nowrap">
          Tổng cộng {filteredStudents.length} tài khoản
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto pt-2">
        <div className="min-w-[760px]">
          {/* Table Header */}
          <div className="border-t-2 border-[#18181B] py-3 grid grid-cols-[40px_200px_240px_1fr_60px] items-center gap-3 text-[13px] text-[#52525B] font-normal">
            <div>#</div>
            <div>Học sinh</div>
            <div>Email đăng nhập</div>
            <div>Lớp tham gia & thời hạn (bấm để gia hạn)</div>
            <div className="text-right"></div>
          </div>

          {filteredStudents.length === 0 ? (
            <div className="border-t border-[#D4D4D8] py-12 text-center text-[#52525B]">
              <p className="text-base font-bold text-[#18181B]">
                {searchTerm ? 'Không tìm thấy học sinh nào' : 'Chưa có học sinh nào đăng ký'}
              </p>
              <p className="text-xs text-[#52525B] mt-1">
                {searchTerm ? 'Thử tìm với từ khóa khác.' : 'Học sinh sẽ xuất hiện ở đây khi tham gia lớp học.'}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#D4D4D8]">
              {filteredStudents.map((student, idx) => {
                const displayName = getDisplayName(student);
                const displayEmail = getDisplayEmail(student);
                const userClasses = getUserClassesWithExpiry(student);
                const isTeacher = isTeacherAccount(student);
                const isBusy = deletingId === student.id;

                return (
                  <div
                    key={student.id || displayEmail}
                    className="py-4 grid grid-cols-[40px_200px_240px_1fr_60px] items-center gap-3 text-sm hover:bg-black/[0.01] transition-colors"
                  >
                    {/* Cột # */}
                    <div className="text-sm text-[#52525B]">
                      {idx + 1}
                    </div>

                    {/* Cột Học sinh */}
                    <div className="min-w-0">
                      <span className="font-bold text-[#18181B] text-sm block truncate">
                        {displayName}
                      </span>
                    </div>

                    {/* Cột Email đăng nhập */}
                    <div className="min-w-0">
                      <span className="font-mono text-sm text-[#18181B] block truncate">
                        {displayEmail}
                      </span>
                    </div>

                    {/* Cột Lớp tham gia & Thời hạn */}
                    <div>
                      {isTeacher ? (
                        <span className="font-medium text-xs text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                          Giáo viên
                        </span>
                      ) : userClasses.length > 0 ? (
                        <div className="flex flex-wrap gap-2">
                          {userClasses.map(({ classroom, expiresAt }) => {
                            const daysLeft = getRemainingDays(expiresAt, serverNowMs);
                            const isSoon = daysLeft !== null && daysLeft <= EXPIRY_WARNING_DAYS;
                            return (
                              <button
                                key={classroom.id}
                                type="button"
                                onClick={() =>
                                  setExpiryTarget({
                                    student,
                                    classroom,
                                    expiresAt,
                                  })
                                }
                                title="Bấm để đặt hoặc gia hạn thời gian của học sinh trong lớp này"
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] border text-[12.5px] transition-colors cursor-pointer ${
                                  isSoon
                                    ? 'bg-[#FEF3C7] border-[#F59E0B]/50 text-[#92400E] hover:bg-[#FDE68A]'
                                    : expiresAt
                                    ? 'bg-[#FFFFFF] border-[#D4D4D8] text-[#18181B] hover:border-[#18181B]'
                                    : 'bg-[#FFFFFF] border-[#D4D4D8] text-[#18181B] hover:border-[#18181B]'
                                }`}
                              >
                                <b className="font-semibold">{classroom.className}</b>
                                {isAdminMode && classroom.teacherId && (
                                  <span className="text-[11px] text-[#52525B]">
                                    ({normalizeOwnerEmail(classroom.teacherId).split('@')[0]})
                                  </span>
                                )}
                                <span className="text-[11.5px] opacity-80">
                                  · {expiresAt ? `đến ${formatExpiryDateVN(expiresAt)}` : 'Không giới hạn'}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <span className="text-sm text-[#52525B]">
                          Chưa vào lớp nào
                        </span>
                      )}
                    </div>

                    {/* Cột Xóa (Chỉ FAMINH Admin có quyền xóa vĩnh viễn tài khoản) */}
                    <div className="text-right">
                      {isAdminMode && !isTeacher && (
                        <button
                          onClick={() => handleDeleteUserCompletely(student)}
                          disabled={isBusy}
                          className="text-sm text-[#52525B] hover:text-[#D32F2F] underline cursor-pointer disabled:opacity-50"
                        >
                          Xóa
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Modal điều chỉnh / gia hạn thời gian của học sinh trong 1 lớp */}
      <ClassExpiryModal
        isOpen={Boolean(expiryTarget)}
        onClose={() => setExpiryTarget(null)}
        className={expiryTarget?.classroom.className || ''}
        studentName={expiryTarget ? getDisplayName(expiryTarget.student) : ''}
        studentEmail={expiryTarget ? getDisplayEmail(expiryTarget.student) : ''}
        currentExpiresAt={expiryTarget?.expiresAt || null}
        nowMs={serverNowMs}
        onSave={async (newExpiresAt) => {
          if (!expiryTarget) return;
          await updateStudentClassExpiry(
            expiryTarget.classroom.id,
            expiryTarget.student.id,
            newExpiresAt,
            expiryTarget.student.username,
            expiryTarget.student.email
          );
        }}
      />
    </div>
  );
};
