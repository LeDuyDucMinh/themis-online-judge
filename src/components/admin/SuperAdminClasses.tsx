import React, { useState, useEffect, useMemo } from 'react';
import { useJudge } from '../../context/JudgeContext';
import { normalizeOwnerEmail, type Classroom, type StudentUser } from '../../types/judge';
import { ClassExpiryModal } from './ClassExpiryModal';
import {
  formatExpiryDateVN,
  getRemainingDays,
  EXPIRY_WARNING_DAYS,
} from '../../utils/serverTime';
import { ArrowLeft, Check, Copy, UserCheck, X } from 'lucide-react';

interface SuperAdminClassesProps {
  initialTeacherFilter?: string;
  selectedClassId: string | null;
  onSelectClassId: (classId: string | null) => void;
}

export const SuperAdminClasses: React.FC<SuperAdminClassesProps> = ({
  initialTeacherFilter = 'ALL',
  selectedClassId,
  onSelectClassId,
}) => {
  const {
    allClasses,
    allStudents,
    teachers,
    serverNowMs,
    getStudentsInClass,
    getPendingStudentsInClass,
    approveStudentJoin,
    rejectStudentJoin,
    removeStudentFromClass,
    updateStudentClassExpiry,
    getStudentClassExpiry,
    updateClass,
    deleteClass,
    reassignClassTeacher,
    updateClassCoTeachers,
    openConfirmModal,
    showToast,
  } = useJudge();

  // State modal quản lý giáo viên đồng giảng dạy (bảng Tất cả lớp học)
  const [coTeacherModalClass, setCoTeacherModalClass] = useState<(typeof allClasses)[number] | null>(null);
  const [coTeacherSelection, setCoTeacherSelection] = useState<string[]>([]);
  const [customCoTeacherInput, setCustomCoTeacherInput] = useState('');
  const [savingCoTeachers, setSavingCoTeachers] = useState(false);

  // State thêm đồng giảng dạy trong màn Chi tiết lớp
  const [detailCoTeacherSelect, setDetailCoTeacherSelect] = useState('');
  const [detailCustomEmail, setDetailCustomEmail] = useState('');
  const [savingDetailCoTeachers, setSavingDetailCoTeachers] = useState(false);

  const getCoTeachers = (cls: (typeof allClasses)[number] | null | undefined): string[] => {
    if (!cls || !Array.isArray(cls.coTeacherIds)) return [];
    const owner = normalizeOwnerEmail(cls.teacherId);
    const seen = new Set<string>();
    const result: string[] = [];
    for (const raw of cls.coTeacherIds) {
      const email = normalizeOwnerEmail(raw);
      if (!email || email === 'admin' || email === owner || seen.has(email)) continue;
      seen.add(email);
      result.push(email);
    }
    return result;
  };

  const handleOpenCoTeacherModal = (cls: (typeof allClasses)[number]) => {
    setCoTeacherModalClass(cls);
    setCoTeacherSelection(getCoTeachers(cls));
    setCustomCoTeacherInput('');
  };

  const handleToggleCoTeacherInModal = (rawEmail: string) => {
    const email = normalizeOwnerEmail(rawEmail);
    if (!email) return;
    setCoTeacherSelection((prev) =>
      prev.includes(email) ? prev.filter((item) => item !== email) : [...prev, email]
    );
  };

  const handleAddCustomCoTeacherInModal = () => {
    if (!coTeacherModalClass) return;
    const email = customCoTeacherInput.trim().toLowerCase();
    if (!email || !email.includes('@')) {
      showToast('Vui lòng nhập địa chỉ email giáo viên hợp lệ.', 'error');
      return;
    }
    if (email === normalizeOwnerEmail(coTeacherModalClass.teacherId)) {
      showToast('Email này đã là giáo viên phụ trách chính của lớp.', 'info');
      return;
    }
    setCoTeacherSelection((prev) => (prev.includes(email) ? prev : [...prev, email]));
    setCustomCoTeacherInput('');
  };

  const handleConfirmCoTeachersModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!coTeacherModalClass || savingCoTeachers) return;
    setSavingCoTeachers(true);
    try {
      await updateClassCoTeachers(coTeacherModalClass.id, coTeacherSelection);
      setCoTeacherModalClass(null);
    } finally {
      setSavingCoTeachers(false);
    }
  };

  const handleAddDetailCoTeacher = async (
    targetClass: (typeof allClasses)[number],
    rawEmail: string,
    clearInput: () => void
  ) => {
    const email = rawEmail.trim().toLowerCase();
    if (!email || !email.includes('@')) {
      showToast('Vui lòng nhập hoặc chọn email giáo viên hợp lệ.', 'error');
      return;
    }
    if (email === normalizeOwnerEmail(targetClass.teacherId)) {
      showToast('Giáo viên này đang là người phụ trách chính của lớp.', 'info');
      return;
    }
    const existing = getCoTeachers(targetClass);
    if (existing.includes(email)) {
      showToast('Giáo viên này đã được gán đồng giảng dạy lớp.', 'info');
      return;
    }
    setSavingDetailCoTeachers(true);
    try {
      await updateClassCoTeachers(targetClass.id, [...existing, email]);
      clearInput();
    } finally {
      setSavingDetailCoTeachers(false);
    }
  };

  const handleRemoveDetailCoTeacher = async (
    targetClass: (typeof allClasses)[number],
    rawEmail: string
  ) => {
    const targetEmail = normalizeOwnerEmail(rawEmail);
    const next = getCoTeachers(targetClass).filter((e) => e !== targetEmail);
    setSavingDetailCoTeachers(true);
    try {
      await updateClassCoTeachers(targetClass.id, next);
    } finally {
      setSavingDetailCoTeachers(false);
    }
  };

  const [teacherFilter, setTeacherFilter] = useState<string>(initialTeacherFilter || 'ALL');
  const [searchTerm, setSearchTerm] = useState('');

  // Chi tiết 1 lớp
  const [studentSearch, setStudentSearch] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [expiryTarget, setExpiryTarget] = useState<StudentUser | null>(null);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [isSavingClassInfo, setIsSavingClassInfo] = useState(false);

  // Modal đổi giáo viên phụ trách
  const [reassignTargetClass, setReassignTargetClass] = useState<Classroom | null>(null);
  const [reassignEmailInput, setReassignEmailInput] = useState('');
  const [isReassigning, setIsReassigning] = useState(false);

  useEffect(() => {
    setTeacherFilter(initialTeacherFilter || 'ALL');
  }, [initialTeacherFilter]);

  const selectedClass = useMemo(
    () => (selectedClassId ? allClasses.find((c) => c.id === selectedClassId) || null : null),
    [selectedClassId, allClasses]
  );

  useEffect(() => {
    if (selectedClass) {
      setEditName(selectedClass.className);
      setEditDesc(selectedClass.description || '');
      setStudentSearch('');
    }
  }, [selectedClass?.id, selectedClass?.className, selectedClass?.description]);

  // Danh sách các email giáo viên (và admin đang đứng tên lớp) cho dropdown lọc & chuyển GV
  const teacherOptions = useMemo(() => {
    const map = new Map<string, { email: string; fullName: string; role: string }>();
    teachers.forEach((t) => {
      const email = normalizeOwnerEmail(t.email || t.username);
      if (email) {
        map.set(email, {
          email,
          fullName: t.fullName || email.split('@')[0],
          role: 'teacher',
        });
      }
    });
    allClasses.forEach((c) => {
      const email = normalizeOwnerEmail(c.teacherId);
      if (email && !map.has(email)) {
        const matched = allStudents.find(
          (s) => (s.email || s.username || '').trim().toLowerCase() === email
        );
        map.set(email, {
          email,
          fullName: matched?.fullName || email.split('@')[0],
          role: matched?.role || 'teacher',
        });
      }
    });
    return Array.from(map.values()).sort((a, b) => a.fullName.localeCompare(b.fullName, 'vi'));
  }, [teachers, allClasses, allStudents]);

  const teacherNameMap = useMemo(() => {
    const m = new Map<string, string>();
    teacherOptions.forEach((t) => m.set(t.email, t.fullName));
    return m;
  }, [teacherOptions]);

  const filteredClasses = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const filterEmail = teacherFilter !== 'ALL' ? normalizeOwnerEmail(teacherFilter) : '';
    return allClasses.filter((cls) => {
      const owner = normalizeOwnerEmail(cls.teacherId);
      const coTeachers = getCoTeachers(cls);
      if (filterEmail && owner !== filterEmail && !coTeachers.includes(filterEmail)) {
        return false;
      }
      if (!q) return true;
      const ownerName = (teacherNameMap.get(owner) || '').toLowerCase();
      const matchesCoTeacher = coTeachers.some((email) => {
        const name = (teacherNameMap.get(email) || '').toLowerCase();
        return email.includes(q) || name.includes(q);
      });
      return (
        cls.className.toLowerCase().includes(q) ||
        (cls.joinCode || '').toLowerCase().includes(q) ||
        owner.includes(q) ||
        ownerName.includes(q) ||
        matchesCoTeacher
      );
    });
  }, [allClasses, teacherFilter, searchTerm, teacherNameMap]);

  const handleOpenReassign = (cls: Classroom) => {
    setReassignTargetClass(cls);
    setReassignEmailInput(normalizeOwnerEmail(cls.teacherId));
  };

  const handleConfirmReassign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reassignTargetClass) return;
    setIsReassigning(true);
    try {
      await reassignClassTeacher(reassignTargetClass.id, reassignEmailInput);
      setReassignTargetClass(null);
    } finally {
      setIsReassigning(false);
    }
  };

  const handleDeleteClass = (cls: Classroom) => {
    openConfirmModal({
      title: 'Xóa lớp học',
      message: `Bạn có chắc chắn muốn xóa lớp "${cls.className}"? Danh sách thành viên của lớp này sẽ bị gỡ bỏ.`,
      confirmLabel: 'Xóa lớp',
      onConfirm: async () => {
        await deleteClass(cls.id);
        if (selectedClassId === cls.id) {
          onSelectClassId(null);
        }
      },
    });
  };

  // Màn hình chi tiết 1 lớp (Chế độ FAMINH Admin - Không có Kho bài tập)
  if (selectedClass) {
    const enrolledStudents = getStudentsInClass(selectedClass.id);
    const pendingStudents = getPendingStudentsInClass(selectedClass.id);
    const ownerEmail = normalizeOwnerEmail(selectedClass.teacherId);
    const ownerName = teacherNameMap.get(ownerEmail) || ownerEmail.split('@')[0];

    const qStu = studentSearch.trim().toLowerCase();
    const filteredEnrolled = qStu
      ? enrolledStudents.filter((s) => {
          const name = (s.fullName || '').toLowerCase();
          const email = (s.email || s.username || '').toLowerCase();
          return name.includes(qStu) || email.includes(qStu);
        })
      : enrolledStudents;

    const handleSaveInfo = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!editName.trim()) {
        showToast('Thiếu tên lớp', 'Tên lớp học không được để trống.', 'warning');
        return;
      }
      setIsSavingClassInfo(true);
      try {
        await updateClass(selectedClass.id, {
          className: editName.trim(),
          description: editDesc.trim(),
        });
      } finally {
        setIsSavingClassInfo(false);
      }
    };

    return (
      <div
        className="banner-editorial-page w-full space-y-7 text-[#18181B] animate-in fade-in duration-150"
        style={{ fontFamily: "'Be Vietnam Pro', sans-serif" }}
      >
        {/* Top Back + Header */}
        <div className="space-y-3">
          <button
            type="button"
            onClick={() => onSelectClassId(null)}
            className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-[#52525B] hover:text-[#18181B] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Quay lại tất cả lớp học
          </button>

          <div className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-[#D4D4D8]">
            <div>
              <div className="flex flex-wrap items-center gap-3">
                <h1 className="text-[30px] font-bold tracking-tight text-[#18181B]">
                  {selectedClass.className}
                </h1>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(selectedClass.joinCode);
                    setCopiedCode(true);
                    setTimeout(() => setCopiedCode(false), 1800);
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] border border-[#D4D4D8] bg-[#FFFFFF] hover:border-[#18181B] font-mono text-[13px] font-bold text-[#18181B] cursor-pointer"
                  title="Sao chép mã tham gia lớp"
                >
                  <span>{selectedClass.joinCode}</span>
                  {copiedCode ? (
                    <Check className="w-3.5 h-3.5 text-[#1B8A4B]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-[#52525B]" />
                  )}
                </button>
              </div>
              <p className="text-[14px] text-[#52525B] mt-1">
                Giáo viên phụ trách: <b className="text-[#18181B]">{ownerName}</b>{' '}
                <span className="font-mono text-[13px]">({ownerEmail})</span>
                {getCoTeachers(selectedClass).length > 0 && (
                  <span className="ml-2 inline-flex items-center px-2 py-0.5 rounded-[4px] bg-[#FEF3C7] text-[#92400E] text-[12px] font-semibold">
                    +{getCoTeachers(selectedClass).length} đồng dạy
                  </span>
                )}
              </p>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => handleOpenReassign(selectedClass)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[8px] border border-[#18181B] bg-[#FFFFFF] hover:bg-[#F4F4F5] text-[13.5px] font-semibold text-[#18181B] cursor-pointer"
              >
                <UserCheck className="w-4 h-4 text-[#D32F2F]" />
                Đổi giáo viên phụ trách
              </button>
              <button
                type="button"
                onClick={() => handleDeleteClass(selectedClass)}
                className="px-3.5 py-2 rounded-[8px] border border-[#D4D4D8] hover:border-[#D32F2F] text-[13.5px] font-semibold text-[#D32F2F] cursor-pointer"
              >
                Xóa lớp
              </button>
            </div>
          </div>
        </div>

        {/* Giáo viên giảng dạy & Đồng giảng dạy */}
        {(() => {
          const detailCoTeachers = getCoTeachers(selectedClass);
          const availableChoices = Array.from(teacherNameMap.entries())
            .filter(
              ([email]) =>
                email &&
                email !== 'admin' &&
                email !== ownerEmail &&
                !detailCoTeachers.includes(email)
            )
            .sort((a, b) => a[1].localeCompare(b[1], 'vi'));

          return (
            <section className="rounded-xl border border-[#D4D4D8] bg-[#FFFFFF] p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-[16px] font-bold text-[#18181B]">
                    Giáo viên giảng dạy &amp; Đồng giảng dạy
                  </h2>
                  <p className="text-[13px] text-[#52525B] mt-0.5">
                    Giáo viên đồng giảng dạy có quyền quản lý học sinh, chủ đề, bài tập và xem bài nộp của lớp, nhưng không thể xóa lớp. Chỉ FAMINH Admin mới thêm/gỡ được giáo viên đồng giảng dạy.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[#18181B] bg-[#F4F4F5] text-[13px]">
                  <span className="px-1.5 py-0.5 rounded bg-[#18181B] text-white text-[10.5px] font-bold uppercase">
                    Chính
                  </span>
                  <span className="font-semibold text-[#18181B]">{ownerName}</span>
                  <span className="font-mono text-[12px] text-[#52525B]">{ownerEmail}</span>
                </div>

                {detailCoTeachers.map((coEmail) => {
                  const coName = teacherNameMap.get(coEmail) || coEmail.split('@')[0];
                  return (
                    <div
                      key={coEmail}
                      className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[#F59E0B]/50 bg-[#FFFBEB] text-[13px]"
                    >
                      <span className="px-1.5 py-0.5 rounded bg-[#FEF3C7] text-[#92400E] text-[10.5px] font-bold uppercase">
                        Đồng dạy
                      </span>
                      <span className="font-semibold text-[#18181B]">{coName}</span>
                      <span className="font-mono text-[12px] text-[#52525B]">{coEmail}</span>
                      <button
                        type="button"
                        disabled={savingDetailCoTeachers}
                        onClick={() => handleRemoveDetailCoTeacher(selectedClass, coEmail)}
                        className="p-0.5 text-[#52525B] hover:text-[#D32F2F] disabled:opacity-50 cursor-pointer"
                        title={`Gỡ ${coEmail} khỏi lớp`}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}

                {detailCoTeachers.length === 0 && (
                  <span className="text-[13px] text-[#52525B] italic">
                    Chưa có giáo viên đồng giảng dạy nào.
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 pt-2 border-t border-[#E4E4E7]">
                <div className="flex items-center gap-2">
                  <select
                    value={detailCoTeacherSelect}
                    onChange={(e) => setDetailCoTeacherSelect(e.target.value)}
                    className="flex-1 min-w-0 px-3 py-2 bg-white border border-[#D4D4D8] rounded-lg text-[13.5px] text-[#18181B] focus:outline-none focus:border-[#18181B]"
                  >
                    <option value="">-- Chọn giáo viên trên hệ thống --</option>
                    {availableChoices.map(([email, name]) => (
                      <option key={email} value={email}>
                        {name} ({email})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!detailCoTeacherSelect || savingDetailCoTeachers}
                    onClick={() =>
                      handleAddDetailCoTeacher(selectedClass, detailCoTeacherSelect, () =>
                        setDetailCoTeacherSelect('')
                      )
                    }
                    className="px-3.5 py-2 rounded-lg bg-[#18181B] hover:bg-[#27272A] disabled:opacity-45 text-white text-[13px] font-semibold whitespace-nowrap cursor-pointer"
                  >
                    Thêm vào lớp
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="email"
                    value={detailCustomEmail}
                    onChange={(e) => setDetailCustomEmail(e.target.value)}
                    placeholder="Hoặc nhập email giáo viên khác..."
                    className="flex-1 min-w-0 px-3 py-2 bg-white border border-[#D4D4D8] rounded-lg text-[13.5px] text-[#18181B] placeholder-[#9CA3AF] focus:outline-none focus:border-[#18181B]"
                  />
                  <button
                    type="button"
                    disabled={!detailCustomEmail.trim() || savingDetailCoTeachers}
                    onClick={() =>
                      handleAddDetailCoTeacher(selectedClass, detailCustomEmail, () =>
                        setDetailCustomEmail('')
                      )
                    }
                    className="px-3.5 py-2 rounded-lg border border-[#18181B] bg-white hover:bg-[#F4F4F5] disabled:opacity-45 text-[#18181B] text-[13px] font-semibold whitespace-nowrap cursor-pointer"
                  >
                    Thêm email
                  </button>
                </div>
              </div>
            </section>
          );
        })()}

        {/* Yêu cầu chờ duyệt */}
        {pendingStudents.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-[18px] font-bold text-[#18181B]">
              Chờ duyệt vào lớp ({pendingStudents.length})
            </h2>
            <div className="border-t-2 border-t-[#18181B] border-b border-b-[#D4D4D8] divide-y divide-[#D4D4D8]">
              {pendingStudents.map(({ student, joinedAt }) => (
                <div
                  key={student.id}
                  className="py-3.5 flex flex-wrap items-center justify-between gap-3 text-[14px]"
                >
                  <div>
                    <div className="font-bold text-[#18181B]">{student.fullName}</div>
                    <div className="font-mono text-[12.5px] text-[#52525B]">
                      {student.email || student.username} · gửi lúc{' '}
                      {new Date(joinedAt).toLocaleString('vi-VN')}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => approveStudentJoin(selectedClass.id, student.id)}
                      className="px-3 py-1.5 rounded-[6px] bg-[#1B8A4B] hover:bg-[#15703C] text-white text-[13px] font-semibold cursor-pointer"
                    >
                      Duyệt
                    </button>
                    <button
                      type="button"
                      onClick={() => rejectStudentJoin(selectedClass.id, student.id)}
                      className="px-3 py-1.5 rounded-[6px] border border-[#D4D4D8] hover:border-[#D32F2F] text-[#52525B] hover:text-[#D32F2F] text-[13px] font-semibold cursor-pointer"
                    >
                      Từ chối
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Danh sách học sinh trong lớp */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-[18px] font-bold text-[#18181B]">
              Học sinh trong lớp ({enrolledStudents.length})
            </h2>
            <input
              type="text"
              value={studentSearch}
              onChange={(e) => setStudentSearch(e.target.value)}
              placeholder="Tìm học sinh theo tên hoặc email..."
              className="w-full sm:w-80 px-3.5 py-2 rounded-lg border border-[#D4D4D8] bg-white text-[13.5px] text-[#18181B] focus:outline-none focus:border-[#18181B]"
            />
          </div>

          <div className="overflow-x-auto">
            <div className="min-w-[680px]">
              <div className="border-t-2 border-[#18181B] py-2.5 grid grid-cols-[40px_1fr_1fr_200px_110px] gap-3 text-[12.5px] text-[#52525B]">
                <div>#</div>
                <div>Học sinh</div>
                <div>Email</div>
                <div>Thời hạn (bấm để sửa)</div>
                <div className="text-right">Thao tác</div>
              </div>

              {filteredEnrolled.length === 0 ? (
                <div className="border-t border-b border-[#D4D4D8] py-10 text-center text-[14px] text-[#52525B]">
                  {studentSearch ? 'Không tìm thấy học sinh phù hợp.' : 'Lớp chưa có học sinh nào.'}
                </div>
              ) : (
                <div className="divide-y divide-[#D4D4D8] border-b border-[#D4D4D8]">
                  {filteredEnrolled.map((stu, idx) => {
                    const exp = getStudentClassExpiry(selectedClass.id, stu);
                    const daysLeft = getRemainingDays(exp, serverNowMs);
                    const isSoon = daysLeft !== null && daysLeft <= EXPIRY_WARNING_DAYS;

                    return (
                      <div
                        key={stu.id || stu.email || idx}
                        className="py-3 grid grid-cols-[40px_1fr_1fr_200px_110px] items-center gap-3 text-[13.5px]"
                      >
                        <div className="text-[#52525B]">{idx + 1}</div>
                        <div className="font-bold text-[#18181B] truncate">{stu.fullName}</div>
                        <div className="font-mono text-[13px] text-[#52525B] truncate">
                          {stu.email || stu.username}
                        </div>
                        <div>
                          <button
                            type="button"
                            onClick={() => setExpiryTarget(stu)}
                            className={`px-2.5 py-1 rounded-[6px] border text-[12.5px] cursor-pointer ${
                              isSoon
                                ? 'bg-[#FEF3C7] border-[#F59E0B]/50 text-[#92400E]'
                                : 'bg-white border-[#D4D4D8] text-[#18181B] hover:border-[#18181B]'
                            }`}
                          >
                            {exp ? `Đến ${formatExpiryDateVN(exp)}` : 'Không giới hạn'}
                          </button>
                        </div>
                        <div className="text-right">
                          <button
                            type="button"
                            onClick={() =>
                              openConfirmModal({
                                title: 'Rút học sinh khỏi lớp',
                                message: `Đưa học sinh "${stu.fullName}" ra khỏi lớp "${selectedClass.className}"?`,
                                confirmLabel: 'Rút khỏi lớp',
                                onConfirm: () =>
                                  removeStudentFromClass(
                                    selectedClass.id,
                                    stu.id,
                                    stu.username,
                                    stu.email
                                  ),
                              })
                            }
                            className="text-[13px] text-[#52525B] hover:text-[#D32F2F] underline cursor-pointer"
                          >
                            Rút khỏi lớp
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Thông tin cơ bản lớp học */}
        <section className="pt-2">
          <h2 className="text-[18px] font-bold text-[#18181B] mb-3">Thông tin lớp học</h2>
          <form
            onSubmit={handleSaveInfo}
            className="fj-card-subtle p-5 rounded-xl border border-[#D4D4D8] space-y-4 max-w-2xl"
          >
            <div>
              <label className="block text-[13px] font-semibold mb-1.5">Tên lớp</label>
              <input
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg border border-[#D4D4D8] bg-white text-[14px] text-[#18181B] focus:outline-none focus:border-[#18181B]"
              />
            </div>
            <div>
              <label className="block text-[13px] font-semibold mb-1.5">Mô tả lớp</label>
              <textarea
                rows={2}
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg border border-[#D4D4D8] bg-white text-[14px] text-[#18181B] focus:outline-none focus:border-[#18181B] resize-none"
              />
            </div>
            <button
              type="submit"
              disabled={isSavingClassInfo}
              className="px-4 py-2 rounded-lg bg-[#D32F2F] hover:bg-[#B71C1C] text-white text-[13.5px] font-semibold cursor-pointer disabled:opacity-60"
            >
              {isSavingClassInfo ? 'Đang lưu...' : 'Lưu thông tin lớp'}
            </button>
          </form>
        </section>

        <ClassExpiryModal
          isOpen={Boolean(expiryTarget)}
          onClose={() => setExpiryTarget(null)}
          className={selectedClass.className}
          studentName={expiryTarget?.fullName || ''}
          studentEmail={expiryTarget?.email || expiryTarget?.username || ''}
          currentExpiresAt={
            expiryTarget ? getStudentClassExpiry(selectedClass.id, expiryTarget) : null
          }
          nowMs={serverNowMs}
          onSave={async (newExpiresAt) => {
            if (!expiryTarget) return;
            await updateStudentClassExpiry(
              selectedClass.id,
              expiryTarget.id,
              newExpiresAt,
              expiryTarget.username,
              expiryTarget.email
            );
          }}
        />

      {/* Modal đổi giáo viên phụ trách */}
        {reassignTargetClass && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs"
            onClick={() => !isReassigning && setReassignTargetClass(null)}
          >
            <form
              onSubmit={handleConfirmReassign}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-xl bg-white border border-[#D4D4D8] p-6 shadow-xl space-y-4 text-[#18181B]"
            >
              <div className="flex items-center justify-between pb-3 border-b border-[#D4D4D8]">
                <h3 className="text-[18px] font-bold">Đổi giáo viên phụ trách</h3>
                <button
                  type="button"
                  onClick={() => setReassignTargetClass(null)}
                  className="p-1 text-[#52525B] hover:text-[#18181B] cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <p className="text-[13.5px] text-[#52525B]">
                Lớp: <b className="text-[#18181B]">{reassignTargetClass.className}</b>
              </p>
              <div>
                <label className="block text-[13px] font-semibold mb-1.5">Chọn giáo viên mới</label>
                <select
                  value={
                    teacherOptions.some((t) => t.email === normalizeOwnerEmail(reassignEmailInput))
                      ? normalizeOwnerEmail(reassignEmailInput)
                      : '__CUSTOM__'
                  }
                  onChange={(e) => {
                    if (e.target.value !== '__CUSTOM__') {
                      setReassignEmailInput(e.target.value);
                    }
                  }}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#D4D4D8] bg-white text-[14px] text-[#18181B] mb-2.5"
                >
                  {teacherOptions.map((t) => (
                    <option key={t.email} value={t.email}>
                      {t.fullName} ({t.email})
                    </option>
                  ))}
                  <option value="__CUSTOM__">Nhập email giáo viên khác...</option>
                </select>
                <input
                  type="email"
                  value={reassignEmailInput}
                  onChange={(e) => setReassignEmailInput(e.target.value)}
                  placeholder="email_giaovien@gmail.com"
                  className="w-full px-3.5 py-2 rounded-lg border border-[#D4D4D8] bg-white font-mono text-[13.5px] text-[#18181B]"
                  required
                />
              </div>
              <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#D4D4D8]">
                <button
                  type="button"
                  onClick={() => setReassignTargetClass(null)}
                  className="px-4 py-2 text-[13.5px] font-semibold text-[#52525B] cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isReassigning}
                  className="px-4 py-2 rounded-lg bg-[#D32F2F] hover:bg-[#B71C1C] text-white text-[13.5px] font-semibold cursor-pointer disabled:opacity-60"
                >
                  {isReassigning ? 'Đang chuyển...' : 'Xác nhận chuyển'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className="banner-editorial-page w-full space-y-6 text-[#18181B] animate-in fade-in duration-150"
      style={{ fontFamily: "'Be Vietnam Pro', sans-serif" }}
    >
      {/* Header */}
      <div>
        <h1 className="text-[32px] font-bold tracking-tight text-[#18181B] leading-tight">
          Tất cả lớp học
        </h1>
        <p className="text-[14.5px] text-[#52525B] mt-1.5 max-w-[680px]">
          Quản lý toàn bộ lớp học của tất cả giáo viên, duyệt học sinh, gia hạn lớp và điều phối giáo viên phụ trách.
        </p>
      </div>

      {/* Bộ lọc */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Tìm tên lớp, mã tham gia hoặc email giáo viên..."
            className="w-full sm:max-w-sm px-4 py-2.5 bg-white border border-[#D4D4D8] rounded-lg text-sm text-[#18181B] placeholder-[#9CA3AF] focus:outline-none focus:border-[#18181B]"
          />
          <select
            value={teacherFilter}
            onChange={(e) => setTeacherFilter(e.target.value)}
            className="px-3.5 py-2.5 bg-white border border-[#D4D4D8] rounded-lg text-sm text-[#18181B] focus:outline-none focus:border-[#18181B]"
          >
            <option value="ALL">Tất cả giáo viên ({allClasses.length} lớp)</option>
            {teacherOptions.map((t) => (
              <option key={t.email} value={t.email}>
                {t.fullName} ({t.email})
              </option>
            ))}
          </select>
        </div>

        <div className="text-sm text-[#52525B] whitespace-nowrap">
          Hiển thị {filteredClasses.length} lớp học
        </div>
      </div>

      {/* Bảng tất cả lớp */}
      <div className="overflow-x-auto">
        <div className="min-w-[820px]">
          <div className="border-t-2 border-[#18181B] py-3 grid grid-cols-[40px_220px_240px_140px_1fr] items-center gap-3 text-[13px] text-[#52525B]">
            <div>#</div>
            <div>Lớp học &amp; Mã tham gia</div>
            <div>Giáo viên phụ trách</div>
            <div>Sĩ số</div>
            <div className="text-right">Thao tác</div>
          </div>

          {filteredClasses.length === 0 ? (
            <div className="border-t border-b border-[#D4D4D8] py-12 text-center text-[#52525B]">
              <p className="text-base font-bold text-[#18181B]">Không có lớp học nào khớp bộ lọc</p>
            </div>
          ) : (
            <div className="divide-y divide-[#D4D4D8] border-b border-[#D4D4D8]">
              {filteredClasses.map((cls, idx) => {
                const ownerEmail = normalizeOwnerEmail(cls.teacherId);
                const ownerName = teacherNameMap.get(ownerEmail) || ownerEmail.split('@')[0];
                const coTeachers = getCoTeachers(cls);
                const studentCount = getStudentsInClass(cls.id).length;
                const pendingCount = getPendingStudentsInClass(cls.id).length;

                return (
                  <div
                    key={cls.id}
                    className="py-4 grid grid-cols-[40px_220px_240px_140px_1fr] items-center gap-3 text-sm hover:bg-black/[0.01] transition-colors"
                  >
                    <div className="text-[#52525B]">{idx + 1}</div>

                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onSelectClassId(cls.id)}
                        className="font-bold text-[#18181B] hover:text-[#D32F2F] text-left truncate block max-w-full cursor-pointer"
                      >
                        {cls.className}
                      </button>
                      <span className="font-mono text-[12px] text-[#52525B]">
                        Mã: {cls.joinCode}
                      </span>
                    </div>

                    <div className="min-w-0">
                      <div className="font-semibold text-[#18181B] truncate">{ownerName}</div>
                      <div className="font-mono text-[12px] text-[#52525B] truncate">{ownerEmail}</div>
                      {coTeachers.length > 0 && (
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded-[4px] bg-[#FEF3C7] text-[#92400E] text-[11px] font-semibold shrink-0">
                            +{coTeachers.length} đồng dạy
                          </span>
                          <span
                            className="text-[11.5px] text-[#52525B] truncate max-w-[140px]"
                            title={coTeachers
                              .map((e) => `${teacherNameMap.get(e) || e.split('@')[0]} (${e})`)
                              .join(', ')}
                          >
                            {coTeachers
                              .map((e) => teacherNameMap.get(e) || e.split('@')[0])
                              .join(', ')}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="text-[13.5px]">
                      <b className="font-mono text-[#18181B]">{studentCount}</b> học sinh
                      {pendingCount > 0 && (
                        <div className="text-[12px] font-semibold text-[#B35F00]">
                          +{pendingCount} chờ duyệt
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-3.5 text-[13.5px]">
                      <button
                        type="button"
                        onClick={() => onSelectClassId(cls.id)}
                        className="font-semibold text-[#D32F2F] hover:text-[#B71C1C] cursor-pointer"
                      >
                        Quản lý lớp
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenCoTeacherModal(cls)}
                        className="text-[#18181B] hover:text-[#D32F2F] underline underline-offset-3 cursor-pointer"
                      >
                        Đồng dạy
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenReassign(cls)}
                        className="text-[#18181B] hover:text-[#D32F2F] underline underline-offset-3 cursor-pointer"
                      >
                        Đổi GV
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteClass(cls)}
                        className="text-[#52525B] hover:text-[#D32F2F] underline underline-offset-3 cursor-pointer"
                      >
                        Xóa
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Modal quản lý giáo viên đồng giảng dạy */}
      {coTeacherModalClass && (() => {
        const modalOwnerEmail = normalizeOwnerEmail(coTeacherModalClass.teacherId);
        const modalOwnerName = teacherNameMap.get(modalOwnerEmail) || modalOwnerEmail.split('@')[0];
        const candidateEmails = Array.from(
          new Set<string>([
            ...Array.from(teacherNameMap.keys()),
            ...coTeacherSelection,
          ])
        )
          .filter((email) => email && email !== 'admin' && email !== modalOwnerEmail)
          .sort((a, b) =>
            (teacherNameMap.get(a) || a).localeCompare(teacherNameMap.get(b) || b, 'vi')
          );

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs"
            onClick={() => !savingCoTeachers && setCoTeacherModalClass(null)}
          >
            <form
              onSubmit={handleConfirmCoTeachersModal}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg rounded-xl bg-white border border-[#D4D4D8] p-6 shadow-xl space-y-4 text-[#18181B]"
            >
              <div className="flex items-center justify-between pb-3 border-b border-[#D4D4D8]">
                <div>
                  <h3 className="text-[18px] font-bold">Giáo viên đồng giảng dạy</h3>
                  <p className="text-[13px] text-[#52525B] mt-0.5">
                    Lớp <b className="text-[#18181B]">{coTeacherModalClass.className}</b> · GV chính:{' '}
                    <span className="font-mono text-[12px]">{modalOwnerName} ({modalOwnerEmail})</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => !savingCoTeachers && setCoTeacherModalClass(null)}
                  className="p-1 text-[#52525B] hover:text-[#18181B] cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {candidateEmails.length === 0 ? (
                  <p className="text-[13px] text-[#52525B] py-3">
                    Chưa có tài khoản giáo viên nào khác trên hệ thống. Bạn có thể thêm trực tiếp bằng email bên dưới.
                  </p>
                ) : (
                  candidateEmails.map((email) => {
                    const checked = coTeacherSelection.includes(email);
                    const displayName = teacherNameMap.get(email) || email.split('@')[0];
                    return (
                      <label
                        key={email}
                        className={`flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg border cursor-pointer transition-colors ${
                          checked
                            ? 'border-[#18181B] bg-[#FFFBEB]'
                            : 'border-[#E4E4E7] hover:border-[#D4D4D8]'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => handleToggleCoTeacherInModal(email)}
                            className="w-4 h-4 accent-[#D32F2F]"
                          />
                          <div className="min-w-0">
                            <div className="font-semibold text-[13.5px] text-[#18181B] truncate">
                              {displayName}
                            </div>
                            <div className="font-mono text-[12px] text-[#52525B] truncate">
                              {email}
                            </div>
                          </div>
                        </div>
                        {checked && (
                          <span className="px-2 py-0.5 rounded bg-[#FEF3C7] text-[#92400E] text-[11px] font-bold shrink-0">
                            Đồng dạy
                          </span>
                        )}
                      </label>
                    );
                  })
                )}
              </div>

              <div className="pt-2 border-t border-[#E4E4E7] space-y-2">
                <label className="block text-[12.5px] font-semibold text-[#52525B]">
                  Thêm giáo viên bằng email (nếu chưa hiện trong danh sách)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="email"
                    value={customCoTeacherInput}
                    onChange={(e) => setCustomCoTeacherInput(e.target.value)}
                    placeholder="giaovien@gmail.com"
                    className="flex-1 px-3 py-2 bg-white border border-[#D4D4D8] rounded-lg text-[13.5px] text-[#18181B] focus:outline-none focus:border-[#18181B]"
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomCoTeacherInModal}
                    className="px-3.5 py-2 rounded-lg border border-[#18181B] bg-white hover:bg-[#F4F4F5] text-[13px] font-semibold cursor-pointer"
                  >
                    Thêm
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#E4E4E7]">
                <button
                  type="button"
                  disabled={savingCoTeachers}
                  onClick={() => setCoTeacherModalClass(null)}
                  className="px-4 py-2 rounded-lg border border-[#D4D4D8] text-[13.5px] font-semibold text-[#52525B] hover:text-[#18181B] cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingCoTeachers}
                  className="px-4 py-2 rounded-lg bg-[#D32F2F] hover:bg-[#B71C1C] disabled:opacity-50 text-white text-[13.5px] font-semibold cursor-pointer"
                >
                  {savingCoTeachers
                    ? 'Đang lưu...'
                    : `Lưu (${coTeacherSelection.length} giáo viên đồng dạy)`}
                </button>
              </div>
            </form>
          </div>
        );
      })()}

      {/* Modal đổi giáo viên phụ trách */}
      {reassignTargetClass && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs"
          onClick={() => !isReassigning && setReassignTargetClass(null)}
        >
          <form
            onSubmit={handleConfirmReassign}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl bg-white border border-[#D4D4D8] p-6 shadow-xl space-y-4 text-[#18181B]"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#D4D4D8]">
              <h3 className="text-[18px] font-bold">Đổi giáo viên phụ trách</h3>
              <button
                type="button"
                onClick={() => setReassignTargetClass(null)}
                className="p-1 text-[#52525B] hover:text-[#18181B] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-[13.5px] text-[#52525B]">
              Lớp: <b className="text-[#18181B]">{reassignTargetClass.className}</b>
            </p>
            <div>
              <label className="block text-[13px] font-semibold mb-1.5">Chọn giáo viên mới</label>
              <select
                value={
                  teacherOptions.some((t) => t.email === normalizeOwnerEmail(reassignEmailInput))
                    ? normalizeOwnerEmail(reassignEmailInput)
                    : '__CUSTOM__'
                }
                onChange={(e) => {
                  if (e.target.value !== '__CUSTOM__') {
                    setReassignEmailInput(e.target.value);
                  }
                }}
                className="w-full px-3.5 py-2.5 rounded-lg border border-[#D4D4D8] bg-white text-[14px] text-[#18181B] mb-2.5"
              >
                {teacherOptions.map((t) => (
                  <option key={t.email} value={t.email}>
                    {t.fullName} ({t.email})
                  </option>
                ))}
                <option value="__CUSTOM__">Nhập email giáo viên khác...</option>
              </select>
              <input
                type="email"
                value={reassignEmailInput}
                onChange={(e) => setReassignEmailInput(e.target.value)}
                placeholder="email_giaovien@gmail.com"
                className="w-full px-3.5 py-2 rounded-lg border border-[#D4D4D8] bg-white font-mono text-[13.5px] text-[#18181B]"
                required
              />
            </div>
            <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#D4D4D8]">
              <button
                type="button"
                onClick={() => setReassignTargetClass(null)}
                className="px-4 py-2 text-[13.5px] font-semibold text-[#52525B] cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isReassigning}
                className="px-4 py-2 rounded-lg bg-[#D32F2F] hover:bg-[#B71C1C] text-white text-[13.5px] font-semibold cursor-pointer disabled:opacity-60"
              >
                {isReassigning ? 'Đang chuyển...' : 'Xác nhận chuyển'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
