-- ==============================================================================
-- MIGRATION PA 2: CÔ LẬP LỚP HỌC THEO GIÁO VIÊN + PHÂN QUYỀN FAMINH ADMIN
-- Hướng dẫn: Mở Supabase Dashboard -> SQL Editor -> Dán toàn bộ mã này -> Nhấn "Run"
-- Script an toàn để chạy lại nhiều lần (idempotent).
-- ==============================================================================

-- 1. THÊM CỘT teacher_id & co_teacher_ids VÀO BẢNG public.classrooms & ĐÁNH INDEX
ALTER TABLE public.classrooms ADD COLUMN IF NOT EXISTS teacher_id TEXT;
ALTER TABLE public.classrooms ADD COLUMN IF NOT EXISTS co_teacher_ids TEXT[] DEFAULT '{}'::TEXT[];

UPDATE public.classrooms
SET co_teacher_ids = '{}'::TEXT[]
WHERE co_teacher_ids IS NULL;

CREATE INDEX IF NOT EXISTS idx_classrooms_teacher_id
  ON public.classrooms (LOWER(TRIM(teacher_id)));

CREATE INDEX IF NOT EXISTS idx_classrooms_co_teacher_ids
  ON public.classrooms USING GIN (co_teacher_ids);

-- 2. BACKFILL teacher_id CHO CÁC LỚP HỌC HIỆN CÓ TỪ __system_resource_owners__
DO $$
DECLARE
  owners_json JSONB;
  classes_map JSONB;
BEGIN
  SELECT CASE
    WHEN description IS NOT NULL AND description ~ '^\s*\{' THEN description::jsonb
    ELSE '{}'::jsonb
  END
  INTO owners_json
  FROM public.classrooms
  WHERE id = '__system_resource_owners__'
  LIMIT 1;

  classes_map := COALESCE(owners_json->'classes', '{}'::jsonb);

  UPDATE public.classrooms c
  SET teacher_id = CASE
    WHEN LOWER(TRIM(COALESCE(c.teacher_id, classes_map->>c.id, ''))) IN ('', 'admin', 'abf4d6f8-b481-490b-b36e-5fbb30409d48')
      THEN 'leduyducminh@gmail.com'
    WHEN LOWER(TRIM(COALESCE(c.teacher_id, classes_map->>c.id, ''))) = '44a78249-dd15-4011-b1de-e8190b4352fa'
      THEN 'minh.ldd2610979@sis.hust.edu.vn'
    ELSE LOWER(TRIM(COALESCE(c.teacher_id, classes_map->>c.id)))
  END
  WHERE c.id NOT LIKE '__system_%'
    AND (c.teacher_id IS NULL OR TRIM(c.teacher_id) = '');
END $$;

-- 3. HÀM HELPER PHÂN QUYỀN (SECURITY DEFINER)
CREATE OR REPLACE FUNCTION public.current_user_email()
RETURNS TEXT AS $$
BEGIN
  RETURN LOWER(TRIM(COALESCE(
    (SELECT p.email FROM public.profiles p WHERE p.id = auth.uid() LIMIT 1),
    auth.jwt()->>'email',
    ''
  )));
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth;

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
      AND LOWER(TRIM(role)) IN ('admin', 'super_admin')
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth;

CREATE OR REPLACE FUNCTION public.is_teacher_only()
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
      AND LOWER(TRIM(role)) IN ('teacher', 'giao_vien')
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
      AND LOWER(TRIM(role)) IN ('admin', 'super_admin', 'teacher', 'giao_vien')
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth;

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

-- 4. CẬP NHẬT RLS CHO BẢNG public.classrooms (CÔ LẬP LỚP GIỮA CÁC GIÁO VIÊN + CO-TEACHERS)
ALTER TABLE public.classrooms ENABLE ROW LEVEL SECURITY;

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

DROP POLICY IF EXISTS "classrooms_modify_policy" ON public.classrooms;
DROP POLICY IF EXISTS "classrooms_insert_policy" ON public.classrooms;
DROP POLICY IF EXISTS "classrooms_update_policy" ON public.classrooms;
DROP POLICY IF EXISTS "classrooms_delete_policy" ON public.classrooms;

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

-- 5. CHỈ ADMIN TỐI CAO ĐƯỢC XÓA TÀI KHOẢN KHỎI BẢNG public.profiles
DROP POLICY IF EXISTS "profiles_delete_policy" ON public.profiles;
CREATE POLICY "profiles_delete_policy" ON public.profiles
  FOR DELETE USING (
    public.is_super_admin()
  );

-- ==============================================================================
-- HƯỚNG DẪN CẤP / THU HỒI QUYỀN GIÁO VIÊN & ADMIN TRÊN SUPABASE:
-- ==============================================================================
-- 1. Cấp quyền Giáo viên (teacher) cho 1 tài khoản đã đăng ký:
--    UPDATE public.profiles SET role = 'teacher' WHERE LOWER(TRIM(email)) = 'giaovien@gmail.com';
--
-- 2. Thu hồi quyền Giáo viên (chuyển về học sinh):
--    UPDATE public.profiles SET role = 'student' WHERE LOWER(TRIM(email)) = 'giaovien@gmail.com';
--
-- 3. Cấp quyền Admin tối cao (FAMINH Admin):
--    UPDATE public.profiles SET role = 'admin' WHERE LOWER(TRIM(email)) = 'admin@gmail.com';
-- ==============================================================================
