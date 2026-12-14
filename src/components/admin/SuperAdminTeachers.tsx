import React, { useState, useMemo, useEffect } from 'react';
import { useJudge } from '../../context/JudgeContext';
import { courseService } from '../../services/courseService';
import {
  isClassOwner,
  normalizeCoTeacherIds,
  normalizeOwnerEmail,
  type Classroom,
  type StudentUser,
} from '../../types/judge';

interface SuperAdminTeachersProps {
  onOpenTeacherClasses: (teacherEmail: string, classId?: string) => void;
}

interface TeacherStatsRow {
  email: string;
  fullName: string;
  role: 'teacher' | 'admin';
  classes: Classroom[];
  studentCount: number;
  pendingCount: number;
}

export const SuperAdminTeachers: React.FC<SuperAdminTeachersProps> = ({
  onOpenTeacherClasses,
}) => {
  const { teachers, allStudents, allClasses, getStudentsInClass, getPendingStudentsInClass, showToast } =
    useJudge();

  const [searchTerm, setSearchTerm] = useState('');
  const [allowedCourseEmails, setAllowedCourseEmails] = useState<Set<string>>(new Set());
  const [togglingCourseEmail, setTogglingCourseEmail] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    courseService
      .fetchCourseCreatorPermissions()
      .then((res) => {
        if (mounted) {
          setAllowedCourseEmails(new Set(res.allowedTeacherEmails));
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const handleToggleCoursePermission = async (email: string, nextEnabled: boolean) => {
    setTogglingCourseEmail(email);
    try {
      await courseService.setTeacherCoursePermission(email, nextEnabled);
      setAllowedCourseEmails((prev) => {
        const next = new Set(prev);
        if (nextEnabled) next.add(email.toLowerCase());
        else next.delete(email.toLowerCase());
        return next;
      });
      showToast(
        nextEnabled ? 'Đã cấp quyền tạo khóa học' : 'Đã thu hồi quyền tạo khóa học',
        `Giáo viên ${email} ${nextEnabled ? 'đã được phép tạo và quản lý Khóa học.' : 'không còn quyền tạo Khóa học mới.'}`,
        'success'
      );
    } catch (err: unknown) {
      showToast(
        'Không thể cập nhật quyền',
        (err as Error)?.message || 'Vui lòng kiểm tra cấu hình SQL trên Supabase.',
        'error'
      );
    } finally {
      setTogglingCourseEmail(null);
    }
  };

  const teacherRows = useMemo<TeacherStatsRow[]>(() => {
    const map = new Map<string, TeacherStatsRow>();

    const getOrCreate = (rawEmail: string, fallbackUser?: StudentUser): TeacherStatsRow => {
      const email = normalizeOwnerEmail(rawEmail);
      let row = map.get(email);
      if (!row) {
        const matched =
          fallbackUser ||
          allStudents.find((s) => (s.email || s.username || '').trim().toLowerCase() === email);
        row = {
          email,
          fullName:
            matched?.fullName && matched.fullName.trim() && matched.fullName !== 'Học sinh'
              ? matched.fullName.trim()
              : email.split('@')[0],
          role: matched?.role === 'admin' ? 'admin' : 'teacher',
          classes: [],
          studentCount: 0,
          pendingCount: 0,
        };
        map.set(email, row);
      }
      return row;
    };

    teachers.forEach((t) => {
      const email = (t.email || t.username || '').trim().toLowerCase();
      if (email) {
        getOrCreate(email, t);
      }
    });

    allClasses.forEach((cls) => {
      const assignedEmails = new Set<string>([
        normalizeOwnerEmail(cls.teacherId),
        ...normalizeCoTeacherIds(cls.coTeacherIds, cls.teacherId),
      ]);
      assignedEmails.forEach((email) => {
        if (!email) return;
        const row = getOrCreate(email);
        if (!row.classes.some((c) => c.id === cls.id)) {
          row.classes.push(cls);
        }
      });
    });

    map.forEach((row) => {
      const distinctStudents = new Set<string>();
      let pending = 0;
      row.classes.forEach((cls) => {
        getStudentsInClass(cls.id).forEach((stu) => {
          const key = (stu.email || stu.username || stu.id || '').trim().toLowerCase();
          if (key) distinctStudents.add(key);
        });
        pending += getPendingStudentsInClass(cls.id).length;
      });
      row.studentCount = distinctStudents.size;
      row.pendingCount = pending;
    });

    return Array.from(map.values()).sort((a, b) => {
      if (a.role !== b.role) return a.role === 'teacher' ? -1 : 1;
      if (b.classes.length !== a.classes.length) return b.classes.length - a.classes.length;
      return a.fullName.localeCompare(b.fullName, 'vi');
    });
  }, [teachers, allStudents, allClasses, getStudentsInClass, getPendingStudentsInClass]);

  const filteredRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return teacherRows;
    return teacherRows.filter(
      (r) =>
        r.fullName.toLowerCase().includes(q) ||
        r.email.toLowerCase().includes(q) ||
        r.classes.some((c) => c.className.toLowerCase().includes(q))
    );
  }, [teacherRows, searchTerm]);

  return (
    <div
      className="banner-editorial-page w-full space-y-6 text-[#18181B] animate-in fade-in duration-150"
      style={{ fontFamily: "'Be Vietnam Pro', sans-serif" }}
    >
      {/* Header */}
      <div className="flex flex-wrap justify-between items-end gap-4">
        <div>
          <h1 className="text-[32px] font-bold tracking-tight text-[#18181B] leading-tight">
            Giáo viên
          </h1>
          <p className="text-[14.5px] text-[#52525B] mt-1.5 max-w-[680px]">
            Danh sách các tài khoản giáo viên trên hệ thống cùng các lớp học và sĩ số đang phụ trách.
          </p>
        </div>
      </div>

      {/* Lưu ý cấp quyền trên Supabase */}
      <div className="fj-card-subtle px-4 py-3 rounded-lg border border-[#D4D4D8] text-[13.5px] text-[#52525B]">
        Quyền Giáo viên (<code className="font-mono text-[#18181B]">role = &apos;teacher&apos;</code>) được Admin
        cấp và thu hồi trực tiếp trên Supabase Dashboard (<code className="font-mono text-[#18181B]">public.profiles</code>).
        Mỗi giáo viên chỉ nhìn thấy các lớp học và học sinh do mình phụ trách hoặc được Admin gán đồng giảng dạy.
      </div>

      {/* Tìm kiếm */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder="Tìm theo tên giáo viên, email hoặc tên lớp..."
          className="w-full max-w-xl px-4 py-2.5 bg-white border border-[#D4D4D8] rounded-lg text-sm text-[#18181B] placeholder-[#9CA3AF] focus:outline-none focus:border-[#18181B]"
        />
        <div className="text-sm text-[#52525B] whitespace-nowrap">
          Tổng cộng {filteredRows.length} giáo viên / chủ sở hữu lớp
        </div>
      </div>

      {/* Bảng danh sách */}
      <div className="overflow-x-auto pt-1">
        <div className="min-w-[920px]">
          <div className="border-t-2 border-[#18181B] py-3 grid grid-cols-[40px_190px_220px_70px_80px_140px_1fr] items-center gap-3 text-[13px] text-[#52525B]">
            <div>#</div>
            <div>Giáo viên</div>
            <div>Email đăng nhập</div>
            <div className="text-right">Số lớp</div>
            <div className="text-right">Học sinh</div>
            <div>Tạo khóa học</div>
            <div>Các lớp đang phụ trách</div>
          </div>

          {filteredRows.length === 0 ? (
            <div className="border-t border-b border-[#D4D4D8] py-12 text-center text-[#52525B]">
              <p className="text-base font-bold text-[#18181B]">
                {searchTerm ? 'Không tìm thấy giáo viên phù hợp' : 'Chưa có giáo viên nào'}
              </p>
              <p className="text-xs text-[#52525B] mt-1">
                {searchTerm
                  ? 'Thử đổi từ khóa tìm kiếm.'
                  : "Cấp role = 'teacher' cho tài khoản trong bảng public.profiles trên Supabase."}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#D4D4D8] border-b border-[#D4D4D8]">
              {filteredRows.map((row, idx) => {
                const canCreateCourse =
                  row.role === 'admin' || allowedCourseEmails.has(row.email.toLowerCase());
                const isToggling = togglingCourseEmail === row.email;
                return (
                <div
                  key={row.email}
                  className="py-4 grid grid-cols-[40px_190px_220px_70px_80px_140px_1fr] items-center gap-3 text-sm hover:bg-black/[0.01] transition-colors"
                >
                  <div className="text-sm text-[#52525B]">{idx + 1}</div>

                  <div className="min-w-0 flex items-center gap-2">
                    <span className="font-bold text-[#18181B] truncate">{row.fullName}</span>
                    {row.role === 'admin' && (
                      <span className="px-1.5 py-0.5 rounded-[4px] bg-[#FDECEC] text-[#D32F2F] text-[11px] font-semibold shrink-0">
                        Admin
                      </span>
                    )}
                  </div>

                  <div className="min-w-0">
                    <span className="font-mono text-[13px] text-[#18181B] block truncate">
                      {row.email}
                    </span>
                  </div>

                  <div className="text-right font-mono font-semibold text-[#18181B]">
                    {row.classes.length}
                  </div>

                  <div className="text-right font-mono text-[#18181B]">
                    {row.studentCount}
                    {row.pendingCount > 0 && (
                      <span className="text-[11.5px] text-[#B35F00] ml-1">(+{row.pendingCount})</span>
                    )}
                  </div>

                  <div>
                    {row.role === 'admin' ? (
                      <span className="text-xs font-semibold text-[#52525B]">Mặc định</span>
                    ) : (
                      <button
                        type="button"
                        disabled={isToggling}
                        onClick={() =>
                          void handleToggleCoursePermission(row.email, !canCreateCourse)
                        }
                        className={`px-2.5 py-1 rounded-[4px] border text-[12px] font-semibold cursor-pointer transition-colors disabled:opacity-50 ${
                          canCreateCourse
                            ? 'bg-[#E6F4EC] text-[#2F6B3F] border-[#A7F3D0] hover:bg-[#D1FAE5]'
                            : 'bg-white text-[#52525B] border-[#D4D4D8] hover:border-[#18181B] hover:text-[#18181B]'
                        }`}
                        title={
                          canCreateCourse
                            ? 'Bấm để thu hồi quyền tạo khóa học'
                            : 'Bấm để cấp quyền tạo khóa học'
                        }
                      >
                        {isToggling
                          ? 'Đang lưu...'
                          : canCreateCourse
                          ? 'Đã cấp quyền'
                          : 'Chưa cấp'}
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {row.classes.length === 0 ? (
                      <span className="text-xs text-[#52525B]">Chưa mở lớp nào</span>
                    ) : (
                      <>
                        {row.classes.map((cls) => {
                          const isOwner = isClassOwner(cls, row.email);
                          return (
                            <button
                              key={cls.id}
                              type="button"
                              onClick={() => onOpenTeacherClasses(row.email, cls.id)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] border border-[#D4D4D8] bg-[#FFFFFF] hover:border-[#18181B] text-[12.5px] font-semibold text-[#18181B] transition-colors cursor-pointer"
                              title={
                                isOwner
                                  ? 'Bấm để mở quản lý lớp này'
                                  : 'Giáo viên đồng giảng dạy — Bấm để mở quản lý lớp'
                              }
                            >
                              <span>{cls.className}</span>
                              {!isOwner && (
                                <span className="px-1 py-0.2 rounded bg-[#FEF3C7] text-[#92400E] text-[10.5px] font-bold">
                                  Đồng dạy
                                </span>
                              )}
                              <span className="font-mono text-[11px] text-[#52525B]">
                                {cls.joinCode}
                              </span>
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          onClick={() => onOpenTeacherClasses(row.email)}
                          className="text-[12.5px] font-semibold text-[#D32F2F] hover:underline cursor-pointer ml-1"
                        >
                          Lọc tất cả →
                        </button>
                      </>
                    )}
                  </div>
                </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
