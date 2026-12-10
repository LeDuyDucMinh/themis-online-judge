-- ==============================================================================
-- MIGRATION: THÊM NHIỀU GIÁO VIÊN ĐỒNG GIẢNG DẠY VÀO 1 LỚP (CO-TEACHERS)
-- Hướng dẫn: Mở Supabase Dashboard -> SQL Editor -> Dán toàn bộ mã này -> Nhấn "Run"
-- Script an toàn để chạy lại nhiều lần (idempotent).
-- ==============================================================================

-- 1. THÊM CỘT co_teacher_ids TEXT[] VÀO BẢNG public.classrooms & ĐÁNH INDEX GIN
ALTER TABLE public.classrooms
  ADD COLUMN IF NOT EXISTS co_teacher_ids TEXT[] DEFAULT '{}'::TEXT[];

UPDATE public.classrooms
SET co_teacher_ids = '{}'::TEXT[]
WHERE co_teacher_ids IS NULL;

CREATE INDEX IF NOT EXISTS idx_classrooms_co_teacher_ids
  ON public.classrooms USING GIN (co_teacher_ids);

-- 2. HÀM KIỂM TRA GIÁO VIÊN CÓ ĐƯỢC PHÂN CÔNG DẠY LỚP (CHỦ LỚP HOẶC ĐỒNG GIẢNG DẠY) KHÔNG
CREATE OR REPLACE FUNCTION public.is_classroom_teacher(
  p_teacher_id TEXT,
  p_co_teacher_ids TEXT[]
)
RETURNS BOOLEAN AS $$
DECLARE
  v_email TEXT;
BEGIN
  v_email := public.current_user_email();
  IF v_email IS NULL OR v_email = '' THEN
    RETURN FALSE;
  END IF;

  RETURN (
    LOWER(TRIM(COALESCE(p_teacher_id, ''))) = v_email
    OR EXISTS (
      SELECT 1
      FROM unnest(COALESCE(p_co_teacher_ids, ARRAY[]::TEXT[])) AS co_email
      WHERE LOWER(TRIM(COALESCE(co_email, ''))) = v_email
    )
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth;

-- 3. CẬP NHẬT RLS CHO BẢNG public.classrooms
-- - Chỉ FAMINH Admin mới được thêm/gỡ co_teacher_ids hoặc đổi teacher_id.
-- - Giáo viên chủ lớp và giáo viên đồng giảng dạy đều xem/dạy được lớp.
-- - Chỉ FAMINH Admin hoặc Giáo viên chủ lớp được xóa lớp (giáo viên đồng giảng dạy không được xóa lớp).
DROP POLICY IF EXISTS "classrooms_select_policy" ON public.classrooms;
CREATE POLICY "classrooms_select_policy" ON public.classrooms
  FOR SELECT USING (
    (
      id LIKE '__system_%'
      AND (id <> '__system_admin_auth__' OR public.is_super_admin())
    )
    OR (
      id NOT LIKE '__system_%'
      AND (
        public.is_super_admin()
        OR (
          public.is_teacher_only()
          AND public.is_classroom_teacher(teacher_id, co_teacher_ids)
        )
        OR (NOT public.is_teacher_only())
      )
    )
  );

DROP POLICY IF EXISTS "classrooms_insert_policy" ON public.classrooms;
CREATE POLICY "classrooms_insert_policy" ON public.classrooms
  FOR INSERT WITH CHECK (
    (
      id IN ('__system_home_banners__', '__system_exam_countdowns__', '__system_user_roles__', '__system_admin_auth__')
      AND public.is_super_admin()
    )
    OR (
      id IN ('__system_class_students__', '__system_students__', '__system_active_sessions__')
      AND (public.is_admin() OR auth.role() = 'authenticated')
    )
    OR (
      id IN ('__system_topics__', '__system_resource_owners__')
      AND public.is_admin()
    )
    OR (
      id NOT LIKE '__system_%'
      AND (
        public.is_super_admin()
        OR (
          public.is_teacher_only()
          AND LOWER(TRIM(COALESCE(teacher_id, ''))) = public.current_user_email()
          AND COALESCE(cardinality(co_teacher_ids), 0) = 0
        )
      )
    )
  );

DROP POLICY IF EXISTS "classrooms_update_policy" ON public.classrooms;
CREATE POLICY "classrooms_update_policy" ON public.classrooms
  FOR UPDATE USING (
    (
      id IN ('__system_home_banners__', '__system_exam_countdowns__', '__system_user_roles__', '__system_admin_auth__')
      AND public.is_super_admin()
    )
    OR (
      id IN ('__system_class_students__', '__system_students__', '__system_active_sessions__')
      AND (public.is_admin() OR auth.role() = 'authenticated')
    )
    OR (
      id IN ('__system_topics__', '__system_resource_owners__')
      AND public.is_admin()
    )
    OR (
      id NOT LIKE '__system_%'
      AND (
        public.is_super_admin()
        OR (
          public.is_teacher_only()
          AND public.is_classroom_teacher(teacher_id, co_teacher_ids)
        )
      )
    )
  ) WITH CHECK (
    (
      id IN ('__system_home_banners__', '__system_exam_countdowns__', '__system_user_roles__', '__system_admin_auth__')
      AND public.is_super_admin()
    )
    OR (
      id IN ('__system_class_students__', '__system_students__', '__system_active_sessions__')
      AND (public.is_admin() OR auth.role() = 'authenticated')
    )
    OR (
      id IN ('__system_topics__', '__system_resource_owners__')
      AND public.is_admin()
    )
    OR (
      id NOT LIKE '__system_%'
      AND (
        public.is_super_admin()
        OR (
          public.is_teacher_only()
          AND public.is_classroom_teacher(teacher_id, co_teacher_ids)
          AND LOWER(TRIM(COALESCE(teacher_id, ''))) IS NOT DISTINCT FROM (
            SELECT LOWER(TRIM(COALESCE(c0.teacher_id, '')))
            FROM public.classrooms c0
            WHERE c0.id = classrooms.id
          )
          AND COALESCE(co_teacher_ids, ARRAY[]::TEXT[]) IS NOT DISTINCT FROM (
            SELECT COALESCE(c0.co_teacher_ids, ARRAY[]::TEXT[])
            FROM public.classrooms c0
            WHERE c0.id = classrooms.id
          )
        )
      )
    )
  );

DROP POLICY IF EXISTS "classrooms_delete_policy" ON public.classrooms;
CREATE POLICY "classrooms_delete_policy" ON public.classrooms
  FOR DELETE USING (
    (
      id IN ('__system_home_banners__', '__system_exam_countdowns__', '__system_user_roles__', '__system_admin_auth__')
      AND public.is_super_admin()
    )
    OR (
      id IN ('__system_class_students__', '__system_students__', '__system_active_sessions__')
      AND public.is_admin()
    )
    OR (
      id IN ('__system_topics__', '__system_resource_owners__')
      AND public.is_admin()
    )
    OR (
      id NOT LIKE '__system_%'
      AND (
        public.is_super_admin()
        OR (
          public.is_teacher_only()
          AND LOWER(TRIM(COALESCE(teacher_id, ''))) = public.current_user_email()
        )
      )
    )
  );
