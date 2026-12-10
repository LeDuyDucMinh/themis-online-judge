-- ==============================================================================
-- HỆ SINH THÁI PHÂN QUYỀN 3 CẤP (ADMIN TỐI CAO - GIÁO VIÊN - HỌC SINH) & RLS
-- Hướng dẫn: Mở Supabase Dashboard -> Vào mục "SQL Editor" -> Dán toàn bộ mã này và nhấn "Run"
-- ==============================================================================

-- 1. TẠO BẢNG HỒ SƠ NGƯỜI DÙNG (PROFILES) NẾU CHƯA TỒN TẠI & BỔ SUNG CỘT
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT,
  full_name TEXT,
  role TEXT DEFAULT 'student',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Tự động bổ sung các cột nếu bảng profiles đã được tạo từ trước mà thiếu cột
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS full_name TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS role TEXT DEFAULT 'student';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

-- Đồng bộ mọi tài khoản từ auth.users sang public.profiles nếu chưa có dòng
INSERT INTO public.profiles (id, email, full_name, role)
SELECT
  u.id,
  LOWER(TRIM(u.email)),
  COALESCE(
    u.raw_user_meta_data->>'custom_full_name',
    u.raw_user_meta_data->>'full_name',
    u.raw_user_meta_data->>'name',
    split_part(u.email, '@', 1)
  ),
  CASE
    WHEN LOWER(TRIM(u.email)) = 'leduyducminh@gmail.com' THEN 'teacher'
    ELSE 'student'
  END
FROM auth.users u
WHERE u.email IS NOT NULL
ON CONFLICT (id) DO UPDATE
SET email = COALESCE(public.profiles.email, EXCLUDED.email);

-- 2. HÀM KIỂM TRA QUYỀN ADMIN TỐI CAO & GIÁO VIÊN (SECURITY DEFINER)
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

-- 2b. TRIGGER BẢO VỆ HỆ THỐNG LUÔN CÓ ÍT NHẤT 1 ADMIN TỐI CAO TRONG SUPABASE
CREATE OR REPLACE FUNCTION public.ensure_minimum_one_admin()
RETURNS TRIGGER AS $$
DECLARE
  remaining_admins INTEGER;
BEGIN
  IF (TG_OP = 'DELETE' AND LOWER(TRIM(OLD.role)) = 'admin') THEN
    SELECT COUNT(*) INTO remaining_admins
    FROM public.profiles
    WHERE LOWER(TRIM(role)) = 'admin' AND id <> OLD.id;

    IF remaining_admins < 1 THEN
      RAISE EXCEPTION 'Hệ thống bắt buộc phải có ít nhất 1 Admin tối cao (role = admin) để duy trì! Vui lòng cấp quyền admin cho tài khoản khác trước khi xóa tài khoản này.';
    END IF;
    RETURN OLD;
  END IF;

  IF (TG_OP = 'UPDATE' AND LOWER(TRIM(OLD.role)) = 'admin' AND LOWER(TRIM(NEW.role)) <> 'admin') THEN
    SELECT COUNT(*) INTO remaining_admins
    FROM public.profiles
    WHERE LOWER(TRIM(role)) = 'admin' AND id <> OLD.id;

    IF remaining_admins < 1 THEN
      RAISE EXCEPTION 'Hệ thống bắt buộc phải có ít nhất 1 Admin tối cao (role = admin) để duy trì! Vui lòng cấp quyền admin cho tài khoản khác trước khi hạ quyền tài khoản này.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_ensure_minimum_one_admin ON public.profiles;
CREATE TRIGGER trg_ensure_minimum_one_admin
  BEFORE UPDATE OR DELETE ON public.profiles
  FOR EACH ROW EXECUTE PROCEDURE public.ensure_minimum_one_admin();

-- 3. TRIGGER TỰ ĐỘNG KHỞI TẠO PROFILE HỌC SINH KHI ĐĂNG KÝ SUPABASE AUTH MỚI (AN TOÀN TUYỆT ĐỐI)
-- CHỈ TẠO PROFILE CHO TÀI KHOẢN ĐÃ XÁC THỰC EMAIL (HOẶC GOOGLE OAUTH)
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  -- NẾU TÀI KHOẢN CHƯA XÁC THỰC EMAIL: KHÔNG TẠO PROFILE!
  IF NEW.email_confirmed_at IS NULL THEN
    RETURN NEW;
  END IF;

  BEGIN
    INSERT INTO public.profiles (id, email, full_name, role)
    VALUES (
      NEW.id,
      LOWER(TRIM(NEW.email)),
      COALESCE(
        NEW.raw_user_meta_data->>'custom_full_name',
        NEW.raw_user_meta_data->>'full_name',
        NEW.raw_user_meta_data->>'name',
        split_part(NEW.email, '@', 1)
      ),
      CASE
        WHEN LOWER(TRIM(NEW.email)) = 'leduyducminh@gmail.com' THEN 'teacher'
        ELSE 'student'
      END
    )
    ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email,
        full_name = COALESCE(EXCLUDED.full_name, profiles.full_name);
  EXCEPTION WHEN OTHERS THEN
    BEGIN
      INSERT INTO public.profiles (id, email, role)
      VALUES (
        NEW.id,
        LOWER(TRIM(NEW.email)),
        CASE
          WHEN LOWER(TRIM(NEW.email)) = 'leduyducminh@gmail.com' THEN 'teacher'
          ELSE 'student'
        END
      )
      ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email;
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT OR UPDATE OF email_confirmed_at ON auth.users
  FOR EACH ROW EXECUTE PROCEDURE public.handle_new_user();

-- ==============================================================================
-- BẬT ROW LEVEL SECURITY (RLS) TRÊN TẤT CẢ CÁC BẢNG DỮ LIỆU
-- ==============================================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.classrooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.problems ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.test_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.submissions ENABLE ROW LEVEL SECURITY;

-- ==============================================================================
-- CHÍNH SÁCH BẢO MẬT (POLICIES) CHO BẢNG PROFILES
-- ==============================================================================
DROP POLICY IF EXISTS "profiles_select_policy" ON public.profiles;
CREATE POLICY "profiles_select_policy" ON public.profiles
  FOR SELECT USING (
    auth.uid() = id OR public.is_admin() OR auth.role() = 'authenticated'
  );

DROP POLICY IF EXISTS "profiles_insert_policy" ON public.profiles;
CREATE POLICY "profiles_insert_policy" ON public.profiles
  FOR INSERT WITH CHECK (
    auth.uid() = id AND (role IS NULL OR role = 'student' OR public.is_admin())
  );

-- Chỉ Admin tối cao mới được nâng/hạ quyền Giáo viên trên bảng profiles (Không ai trên web được phép tự nâng lên 'admin')
DROP POLICY IF EXISTS "profiles_update_policy" ON public.profiles;
CREATE POLICY "profiles_update_policy" ON public.profiles
  FOR UPDATE USING (
    auth.uid() = id OR public.is_super_admin()
  ) WITH CHECK (
    (public.is_super_admin() AND LOWER(TRIM(role)) IN ('teacher', 'student', 'admin'))
    OR (auth.uid() = id AND role = (SELECT role FROM public.profiles WHERE id = auth.uid()))
  );

DROP POLICY IF EXISTS "profiles_delete_policy" ON public.profiles;
CREATE POLICY "profiles_delete_policy" ON public.profiles
  FOR DELETE USING (
    public.is_super_admin()
  );

-- ==============================================================================
-- CHÍNH SÁCH BẢO MẬT (POLICIES) CHO BẢNG CLASSROOMS
-- ==============================================================================
ALTER TABLE public.classrooms ADD COLUMN IF NOT EXISTS teacher_id TEXT;
ALTER TABLE public.classrooms ADD COLUMN IF NOT EXISTS co_teacher_ids TEXT[] DEFAULT '{}'::TEXT[];
CREATE INDEX IF NOT EXISTS idx_classrooms_teacher_id
  ON public.classrooms (LOWER(TRIM(teacher_id)));
CREATE INDEX IF NOT EXISTS idx_classrooms_co_teacher_ids
  ON public.classrooms USING GIN (co_teacher_ids);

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

-- ==============================================================================
-- CHÍNH SÁCH BẢO MẬT (POLICIES) CHO BẢNG PROBLEMS (ĐỀ BÀI)
-- ==============================================================================
DROP POLICY IF EXISTS "problems_select_policy" ON public.problems;
CREATE POLICY "problems_select_policy" ON public.problems
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "problems_modify_policy" ON public.problems;
CREATE POLICY "problems_modify_policy" ON public.problems
  FOR ALL USING (
    public.is_admin()
  ) WITH CHECK (
    public.is_admin()
  );

-- ==============================================================================
-- CHÍNH SÁCH BẢO MẬT (POLICIES) CHO BẢNG TEST_CASES
-- ==============================================================================
DROP POLICY IF EXISTS "test_cases_select_policy" ON public.test_cases;
CREATE POLICY "test_cases_select_policy" ON public.test_cases
  FOR SELECT USING (
    public.is_admin() OR is_hidden = false OR auth.role() = 'service_role'
  );

DROP POLICY IF EXISTS "test_cases_modify_policy" ON public.test_cases;
CREATE POLICY "test_cases_modify_policy" ON public.test_cases
  FOR ALL USING (
    public.is_admin()
  ) WITH CHECK (
    public.is_admin()
  );

-- ==============================================================================
-- CHÍNH SÁCH BẢO MẬT (POLICIES) CHO BẢNG SUBMISSIONS (LỊCH SỬ NỘP BÀI)
-- ==============================================================================
DROP POLICY IF EXISTS "submissions_select_policy" ON public.submissions;
CREATE POLICY "submissions_select_policy" ON public.submissions
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "submissions_insert_policy" ON public.submissions;
CREATE POLICY "submissions_insert_policy" ON public.submissions
  FOR INSERT WITH CHECK (
    public.is_admin() OR auth.role() = 'authenticated' OR user_id = auth.uid()::text
  );

DROP POLICY IF EXISTS "submissions_update_policy" ON public.submissions;
CREATE POLICY "submissions_update_policy" ON public.submissions
  FOR UPDATE USING (
    public.is_admin() OR auth.role() = 'service_role' OR auth.role() = 'anon' OR auth.role() = 'authenticated'
  ) WITH CHECK (
    public.is_admin() OR auth.role() = 'service_role' OR auth.role() = 'anon' OR auth.role() = 'authenticated'
  );

DROP POLICY IF EXISTS "submissions_delete_policy" ON public.submissions;
CREATE POLICY "submissions_delete_policy" ON public.submissions
  FOR DELETE USING (
    public.is_admin() OR user_id = auth.uid()::text
  );

-- ==============================================================================
-- HƯỚNG DẪN THÊM HOẶC BỎ QUYỀN ADMIN TỐI CAO TRỰC TIẾP TRÊN SUPABASE:
-- ==============================================================================
-- 1. Thêm 1 tài khoản mới làm Admin tối cao:
--    UPDATE public.profiles SET role = 'admin' WHERE LOWER(TRIM(email)) = 'email_admin_moi@gmail.com';
--
-- 2. Bỏ quyền Admin tối cao của 1 tài khoản (chuyển xuống làm Giáo viên hoặc Học sinh):
--    (Lưu ý: Hệ thống bắt buộc phải còn ít nhất 1 tài khoản role = 'admin' khác thì mới hạ quyền được)
--    UPDATE public.profiles SET role = 'teacher' WHERE LOWER(TRIM(email)) = 'email_admin_cu@gmail.com';
-- ==============================================================================
