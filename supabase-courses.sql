-- ==============================================================================
-- HỆ THỐNG KHÓA HỌC TỰ HỌC C++ (FAMINH) & PHÂN QUYỀN TẠO KHÓA HỌC
-- Hướng dẫn: Mở Supabase Dashboard -> SQL Editor -> Dán toàn bộ mã này -> Nhấn "Run"
-- Script an toàn để chạy lại nhiều lần (idempotent).
-- ==============================================================================

-- 1. THÊM CỘT QUYỀN TẠO KHÓA HỌC VÀO BẢNG public.profiles & KHÓA BẢO MẬT
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS can_create_courses BOOLEAN NOT NULL DEFAULT FALSE;

CREATE OR REPLACE FUNCTION public.can_create_courses()
RETURNS BOOLEAN AS $$
BEGIN
  IF public.is_super_admin() THEN
    RETURN TRUE;
  END IF;
  RETURN EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND LOWER(TRIM(role)) IN ('teacher', 'giao_vien')
      AND can_create_courses = TRUE
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth;

-- Cập nhật RLS bảng profiles để giáo viên/học sinh không tự sửa cột can_create_courses
DROP POLICY IF EXISTS "profiles_update_policy" ON public.profiles;
CREATE POLICY "profiles_update_policy" ON public.profiles
  FOR UPDATE USING (
    auth.uid() = id OR public.is_super_admin()
  ) WITH CHECK (
    (public.is_super_admin() AND LOWER(TRIM(role)) IN ('teacher', 'student', 'admin'))
    OR (
      auth.uid() = id
      AND role = (SELECT p2.role FROM public.profiles p2 WHERE p2.id = auth.uid())
      AND can_create_courses = (SELECT p2.can_create_courses FROM public.profiles p2 WHERE p2.id = auth.uid())
    )
  );

-- RPC lấy trạng thái quyền tạo khóa học của người dùng hiện tại (và danh sách GV được cấp quyền nếu là Admin)
CREATE OR REPLACE FUNCTION public.get_course_creator_permissions()
RETURNS JSONB AS $$
DECLARE
  v_allowed TEXT[] := ARRAY[]::TEXT[];
BEGIN
  IF public.is_super_admin() THEN
    SELECT COALESCE(array_agg(LOWER(TRIM(email))), ARRAY[]::TEXT[])
    INTO v_allowed
    FROM public.profiles
    WHERE can_create_courses = TRUE
      AND email IS NOT NULL
      AND TRIM(email) <> '';
  END IF;

  RETURN jsonb_build_object(
    'can_create_courses', public.can_create_courses(),
    'allowed_teacher_emails', to_jsonb(v_allowed)
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth;

-- RPC chỉ dành cho Admin tối cao cấp/thu hồi quyền tạo khóa học cho Giáo viên
CREATE OR REPLACE FUNCTION public.set_teacher_course_permission(
  p_teacher_email TEXT,
  p_enabled BOOLEAN
)
RETURNS JSONB AS $$
DECLARE
  v_email TEXT;
  v_updated INTEGER := 0;
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Chỉ Admin tối cao mới có quyền cấp hoặc thu hồi quyền tạo khóa học.';
  END IF;

  v_email := LOWER(TRIM(COALESCE(p_teacher_email, '')));
  IF v_email = '' THEN
    RAISE EXCEPTION 'Email giáo viên không hợp lệ.';
  END IF;

  UPDATE public.profiles
  SET
    can_create_courses = COALESCE(p_enabled, FALSE),
    updated_at = NOW()
  WHERE LOWER(TRIM(email)) = v_email;

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  IF v_updated = 0 THEN
    RAISE EXCEPTION 'Không tìm thấy tài khoản "%" trong bảng profiles trên Supabase.', v_email;
  END IF;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'email', v_email,
    'can_create_courses', COALESCE(p_enabled, FALSE)
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth;

REVOKE ALL ON FUNCTION public.get_course_creator_permissions() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_course_creator_permissions() TO authenticated;

REVOKE ALL ON FUNCTION public.set_teacher_course_permission(TEXT, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_teacher_course_permission(TEXT, BOOLEAN) TO authenticated;

-- 2. TẠO BẢNG KHÓA HỌC (public.courses)
CREATE TABLE IF NOT EXISTS public.courses (
  id TEXT PRIMARY KEY,
  teacher_id TEXT NOT NULL,
  level_code TEXT NOT NULL DEFAULT 'MG',
  title TEXT NOT NULL,
  subtitle TEXT DEFAULT '',
  description TEXT DEFAULT '',
  price_label TEXT DEFAULT '299.000đ',
  original_price_label TEXT DEFAULT '499.000đ',
  live_weeks_default INTEGER NOT NULL DEFAULT 6,
  payment_note TEXT DEFAULT '',
  payment_qr_url TEXT,
  placement_note TEXT DEFAULT '',
  modules JSONB NOT NULL DEFAULT '[]'::JSONB,
  live_config JSONB NOT NULL DEFAULT '{}'::JSONB,
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_courses_teacher_id ON public.courses (LOWER(TRIM(teacher_id)));
CREATE INDEX IF NOT EXISTS idx_courses_published ON public.courses (is_published);

ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "courses_select_policy" ON public.courses;
CREATE POLICY "courses_select_policy" ON public.courses
  FOR SELECT USING (
    is_published = TRUE
    OR public.is_super_admin()
    OR (public.can_create_courses() AND LOWER(TRIM(teacher_id)) = public.current_user_email())
  );

DROP POLICY IF EXISTS "courses_insert_policy" ON public.courses;
CREATE POLICY "courses_insert_policy" ON public.courses
  FOR INSERT WITH CHECK (
    public.is_super_admin()
    OR (public.can_create_courses() AND LOWER(TRIM(teacher_id)) = public.current_user_email())
  );

DROP POLICY IF EXISTS "courses_update_policy" ON public.courses;
CREATE POLICY "courses_update_policy" ON public.courses
  FOR UPDATE USING (
    public.is_super_admin()
    OR (public.can_create_courses() AND LOWER(TRIM(teacher_id)) = public.current_user_email())
  ) WITH CHECK (
    public.is_super_admin()
    OR (public.can_create_courses() AND LOWER(TRIM(teacher_id)) = public.current_user_email())
  );

DROP POLICY IF EXISTS "courses_delete_policy" ON public.courses;
CREATE POLICY "courses_delete_policy" ON public.courses
  FOR DELETE USING (
    public.is_super_admin()
    OR (public.can_create_courses() AND LOWER(TRIM(teacher_id)) = public.current_user_email())
  );

-- 3. BẢNG GỢI Ý 3 BẬC, LỜI GIẢI SAU AC & GHI CHÚ THEO TEST (TẢI ON-DEMAND)
CREATE TABLE IF NOT EXISTS public.course_problem_guides (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  problem_id TEXT NOT NULL,
  hint_1 TEXT DEFAULT '',
  hint_2 TEXT DEFAULT '',
  hint_3 TEXT DEFAULT '',
  solution_markdown TEXT DEFAULT '',
  test_notes JSONB NOT NULL DEFAULT '[]'::JSONB,
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT uq_course_problem_guide UNIQUE (course_id, problem_id)
);

CREATE INDEX IF NOT EXISTS idx_course_problem_guides_course ON public.course_problem_guides (course_id);

ALTER TABLE public.course_problem_guides ENABLE ROW LEVEL SECURITY;

-- Học sinh KHÔNG được SELECT trực tiếp bảng này để tránh lộ lời giải trước AC; đọc qua RPC get_course_problem_guide
DROP POLICY IF EXISTS "course_problem_guides_owner_all" ON public.course_problem_guides;
CREATE POLICY "course_problem_guides_owner_all" ON public.course_problem_guides
  FOR ALL USING (
    public.is_super_admin()
    OR EXISTS (
      SELECT 1 FROM public.courses c
      WHERE c.id = course_id
        AND public.can_create_courses()
        AND LOWER(TRIM(c.teacher_id)) = public.current_user_email()
    )
  ) WITH CHECK (
    public.is_super_admin()
    OR EXISTS (
      SELECT 1 FROM public.courses c
      WHERE c.id = course_id
        AND public.can_create_courses()
        AND LOWER(TRIM(c.teacher_id)) = public.current_user_email()
    )
  );

-- 4. BẢNG HỌC VIÊN KHÓA HỌC & HẠN LIVE 6 TUẦN
CREATE TABLE IF NOT EXISTS public.course_enrollments (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  student_email TEXT,
  student_name TEXT,
  parent_zalo TEXT,
  transfer_note TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  enrolled_at TIMESTAMPTZ DEFAULT NOW(),
  approved_at TIMESTAMPTZ,
  live_expires_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT uq_course_enrollment_user UNIQUE (course_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_course_enrollments_course ON public.course_enrollments (course_id);
CREATE INDEX IF NOT EXISTS idx_course_enrollments_user ON public.course_enrollments (user_id);

ALTER TABLE public.course_enrollments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "course_enrollments_select" ON public.course_enrollments;
CREATE POLICY "course_enrollments_select" ON public.course_enrollments
  FOR SELECT USING (
    user_id = auth.uid()::text
    OR public.is_super_admin()
    OR EXISTS (
      SELECT 1 FROM public.courses c
      WHERE c.id = course_id
        AND public.can_create_courses()
        AND LOWER(TRIM(c.teacher_id)) = public.current_user_email()
    )
  );

DROP POLICY IF EXISTS "course_enrollments_insert" ON public.course_enrollments;
CREATE POLICY "course_enrollments_insert" ON public.course_enrollments
  FOR INSERT WITH CHECK (
    (user_id = auth.uid()::text AND status = 'pending')
    OR public.is_super_admin()
    OR EXISTS (
      SELECT 1 FROM public.courses c
      WHERE c.id = course_id
        AND public.can_create_courses()
        AND LOWER(TRIM(c.teacher_id)) = public.current_user_email()
    )
  );

DROP POLICY IF EXISTS "course_enrollments_update" ON public.course_enrollments;
CREATE POLICY "course_enrollments_update" ON public.course_enrollments
  FOR UPDATE USING (
    public.is_super_admin()
    OR EXISTS (
      SELECT 1 FROM public.courses c
      WHERE c.id = course_id
        AND public.can_create_courses()
        AND LOWER(TRIM(c.teacher_id)) = public.current_user_email()
    )
  ) WITH CHECK (
    public.is_super_admin()
    OR EXISTS (
      SELECT 1 FROM public.courses c
      WHERE c.id = course_id
        AND public.can_create_courses()
        AND LOWER(TRIM(c.teacher_id)) = public.current_user_email()
    )
  );

DROP POLICY IF EXISTS "course_enrollments_delete" ON public.course_enrollments;
CREATE POLICY "course_enrollments_delete" ON public.course_enrollments
  FOR DELETE USING (
    public.is_super_admin()
    OR EXISTS (
      SELECT 1 FROM public.courses c
      WHERE c.id = course_id
        AND public.can_create_courses()
        AND LOWER(TRIM(c.teacher_id)) = public.current_user_email()
    )
  );

-- 5. BẢNG TIẾN ĐỘ BÀI TẬP TRONG KHÓA (ĐẾM LẦN SAI 3/6/10, XEM VIDEO, ĐĂNG KÝ LIVE)
CREATE TABLE IF NOT EXISTS public.course_problem_progress (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  problem_id TEXT NOT NULL,
  wrong_attempts INTEGER NOT NULL DEFAULT 0,
  first_attempt_at TIMESTAMPTZ,
  watched_video_at TIMESTAMPTZ,
  solved_at TIMESTAMPTZ,
  best_points DOUBLE PRECISION NOT NULL DEFAULT 0,
  live_requested_at TIMESTAMPTZ,
  live_request_note TEXT,
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT uq_course_problem_progress UNIQUE (course_id, user_id, problem_id)
);

CREATE INDEX IF NOT EXISTS idx_course_progress_course_user ON public.course_problem_progress (course_id, user_id);

ALTER TABLE public.course_problem_progress ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "course_progress_select" ON public.course_problem_progress;
CREATE POLICY "course_progress_select" ON public.course_problem_progress
  FOR SELECT USING (
    user_id = auth.uid()::text
    OR public.is_super_admin()
    OR EXISTS (
      SELECT 1 FROM public.courses c
      WHERE c.id = course_id
        AND public.can_create_courses()
        AND LOWER(TRIM(c.teacher_id)) = public.current_user_email()
    )
  );

DROP POLICY IF EXISTS "course_progress_owner_manage" ON public.course_problem_progress;
CREATE POLICY "course_progress_owner_manage" ON public.course_problem_progress
  FOR ALL USING (
    public.is_super_admin()
    OR EXISTS (
      SELECT 1 FROM public.courses c
      WHERE c.id = course_id
        AND public.can_create_courses()
        AND LOWER(TRIM(c.teacher_id)) = public.current_user_email()
    )
  ) WITH CHECK (
    public.is_super_admin()
    OR EXISTS (
      SELECT 1 FROM public.courses c
      WHERE c.id = course_id
        AND public.can_create_courses()
        AND LOWER(TRIM(c.teacher_id)) = public.current_user_email()
    )
  );

-- 6. RPC: GHI NHẬN ĐÃ MỞ XEM VIDEO BÀI GIẢNG CHO CÁC BÀI TRONG BUỔI
CREATE OR REPLACE FUNCTION public.mark_course_video_watched(
  p_course_id TEXT,
  p_problem_ids TEXT[]
)
RETURNS JSONB AS $$
DECLARE
  v_uid TEXT;
  v_now TIMESTAMPTZ := NOW();
  v_is_enrolled BOOLEAN := FALSE;
  v_pid TEXT;
  v_id TEXT;
BEGIN
  v_uid := auth.uid()::text;
  IF v_uid IS NULL OR TRIM(v_uid) = '' THEN
    RAISE EXCEPTION 'Vui lòng đăng nhập để ghi nhận tiến độ xem bài giảng.';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.course_enrollments e
    WHERE e.course_id = p_course_id AND e.user_id = v_uid AND e.status = 'approved'
  ) OR public.is_admin()
  INTO v_is_enrolled;

  IF NOT v_is_enrolled THEN
    RAISE EXCEPTION 'Bạn chưa được duyệt tham gia khóa học này.';
  END IF;

  IF p_problem_ids IS NOT NULL THEN
    FOREACH v_pid IN ARRAY p_problem_ids LOOP
      IF v_pid IS NULL OR TRIM(v_pid) = '' THEN
        CONTINUE;
      END IF;
      v_id := p_course_id || '__' || v_uid || '__' || v_pid;
      INSERT INTO public.course_problem_progress (
        id, course_id, user_id, problem_id, watched_video_at, updated_at
      )
      VALUES (v_id, p_course_id, v_uid, v_pid, v_now, v_now)
      ON CONFLICT (course_id, user_id, problem_id) DO UPDATE
      SET
        watched_video_at = COALESCE(public.course_problem_progress.watched_video_at, v_now),
        updated_at = v_now;
    END LOOP;
  END IF;

  RETURN jsonb_build_object('ok', TRUE, 'watched_at', v_now);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth;

-- 7. RPC: GHI NHẬN MỖI LẦN NỘP CODE TRONG KHÓA HỌC (ĐẾM CHUẨN 3 / 6 / 10 LẦN SAI)
CREATE OR REPLACE FUNCTION public.record_course_problem_attempt(
  p_course_id TEXT,
  p_problem_id TEXT,
  p_is_ac BOOLEAN,
  p_points DOUBLE PRECISION DEFAULT 0
)
RETURNS JSONB AS $$
DECLARE
  v_uid TEXT;
  v_now TIMESTAMPTZ := NOW();
  v_is_enrolled BOOLEAN := FALSE;
  v_id TEXT;
  v_row public.course_problem_progress%ROWTYPE;
BEGIN
  v_uid := auth.uid()::text;
  IF v_uid IS NULL OR TRIM(v_uid) = '' THEN
    RAISE EXCEPTION 'Vui lòng đăng nhập.';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.course_enrollments e
    WHERE e.course_id = p_course_id AND e.user_id = v_uid AND e.status = 'approved'
  ) OR public.is_admin()
  INTO v_is_enrolled;

  IF NOT v_is_enrolled THEN
    RAISE EXCEPTION 'Bạn chưa được duyệt tham gia khóa học này.';
  END IF;

  v_id := p_course_id || '__' || v_uid || '__' || p_problem_id;

  INSERT INTO public.course_problem_progress (
    id, course_id, user_id, problem_id, wrong_attempts, first_attempt_at, solved_at, best_points, updated_at
  )
  VALUES (
    v_id,
    p_course_id,
    v_uid,
    p_problem_id,
    CASE WHEN COALESCE(p_is_ac, FALSE) THEN 0 ELSE 1 END,
    v_now,
    CASE WHEN COALESCE(p_is_ac, FALSE) THEN v_now ELSE NULL END,
    GREATEST(0, COALESCE(p_points, 0)),
    v_now
  )
  ON CONFLICT (course_id, user_id, problem_id) DO UPDATE
  SET
    first_attempt_at = COALESCE(public.course_problem_progress.first_attempt_at, v_now),
    wrong_attempts = CASE
      WHEN COALESCE(p_is_ac, FALSE) THEN public.course_problem_progress.wrong_attempts
      ELSE public.course_problem_progress.wrong_attempts + 1
    END,
    solved_at = CASE
      WHEN COALESCE(p_is_ac, FALSE) THEN COALESCE(public.course_problem_progress.solved_at, v_now)
      ELSE public.course_problem_progress.solved_at
    END,
    best_points = GREATEST(public.course_problem_progress.best_points, COALESCE(p_points, 0)),
    updated_at = v_now
  RETURNING * INTO v_row;

  RETURN jsonb_build_object(
    'id', v_row.id,
    'courseId', v_row.course_id,
    'userId', v_row.user_id,
    'problemId', v_row.problem_id,
    'wrongAttempts', v_row.wrong_attempts,
    'firstAttemptAt', v_row.first_attempt_at,
    'watchedVideoAt', v_row.watched_video_at,
    'solvedAt', v_row.solved_at,
    'bestPoints', v_row.best_points,
    'liveRequestedAt', v_row.live_requested_at,
    'liveRequestNote', v_row.live_request_note
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth;

-- 8. RPC: ĐỌC GỢI Ý 3 BẬC, LỜI GIẢI SAU AC & GHI CHÚ TEST (ON-DEMAND + BẢO MẬT)
CREATE OR REPLACE FUNCTION public.get_course_problem_guide(
  p_course_id TEXT,
  p_problem_id TEXT
)
RETURNS JSONB AS $$
DECLARE
  v_uid TEXT;
  v_now TIMESTAMPTZ := NOW();
  v_is_owner BOOLEAN := FALSE;
  v_is_enrolled BOOLEAN := FALSE;
  v_guide public.course_problem_guides%ROWTYPE;
  v_prog public.course_problem_progress%ROWTYPE;
  v_is_ac BOOLEAN := FALSE;
  v_passed_24h BOOLEAN := FALSE;
  v_wrong INTEGER := 0;
  v_u1 BOOLEAN := FALSE;
  v_u2 BOOLEAN := FALSE;
  v_u3 BOOLEAN := FALSE;
  v_usol BOOLEAN := FALSE;
BEGIN
  v_uid := auth.uid()::text;
  IF v_uid IS NULL OR TRIM(v_uid) = '' THEN
    RAISE EXCEPTION 'Vui lòng đăng nhập.';
  END IF;

  SELECT (
    public.is_super_admin()
    OR EXISTS (
      SELECT 1 FROM public.courses c
      WHERE c.id = p_course_id
        AND public.can_create_courses()
        AND LOWER(TRIM(c.teacher_id)) = public.current_user_email()
    )
  ) INTO v_is_owner;

  SELECT EXISTS (
    SELECT 1 FROM public.course_enrollments e
    WHERE e.course_id = p_course_id AND e.user_id = v_uid AND e.status = 'approved'
  ) INTO v_is_enrolled;

  IF NOT v_is_owner AND NOT v_is_enrolled THEN
    RAISE EXCEPTION 'Bạn chưa được duyệt tham gia khóa học này.';
  END IF;

  SELECT * INTO v_guide
  FROM public.course_problem_guides
  WHERE course_id = p_course_id AND problem_id = p_problem_id
  LIMIT 1;

  SELECT * INTO v_prog
  FROM public.course_problem_progress
  WHERE course_id = p_course_id AND user_id = v_uid AND problem_id = p_problem_id
  LIMIT 1;

  v_wrong := COALESCE(v_prog.wrong_attempts, 0);
  v_is_ac := (v_prog.solved_at IS NOT NULL);
  v_passed_24h := (v_prog.first_attempt_at IS NOT NULL AND v_now >= v_prog.first_attempt_at + INTERVAL '24 hours');

  v_u1 := v_is_owner OR v_is_ac OR v_passed_24h OR (v_wrong >= 3);
  v_u2 := v_is_owner OR v_is_ac OR v_passed_24h OR (v_wrong >= 6);
  v_u3 := v_is_owner OR v_is_ac OR v_passed_24h OR (v_wrong >= 10);
  v_usol := v_is_owner OR v_is_ac;

  RETURN jsonb_build_object(
    'server_now', v_now,
    'hint_1', CASE WHEN v_u1 THEN COALESCE(v_guide.hint_1, '') ELSE NULL END,
    'hint_2', CASE WHEN v_u2 THEN COALESCE(v_guide.hint_2, '') ELSE NULL END,
    'hint_3', CASE WHEN v_u3 THEN COALESCE(v_guide.hint_3, '') ELSE NULL END,
    'has_hint_1', TRIM(COALESCE(v_guide.hint_1, '')) <> '',
    'has_hint_2', TRIM(COALESCE(v_guide.hint_2, '')) <> '',
    'has_hint_3', TRIM(COALESCE(v_guide.hint_3, '')) <> '',
    'solution_markdown', CASE WHEN v_usol THEN COALESCE(v_guide.solution_markdown, '') ELSE NULL END,
    'has_solution', TRIM(COALESCE(v_guide.solution_markdown, '')) <> '',
    'test_notes', COALESCE(v_guide.test_notes, '[]'::JSONB),
    'unlocked', jsonb_build_object(
      'hint1', v_u1,
      'hint2', v_u2,
      'hint3', v_u3,
      'solution', v_usol
    )
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth;

-- 9. RPC: ĐĂNG KÝ CHỮA BÀI Ở BUỔI LIVE (CHỈ HỢP LỆ KHI ĐÃ XEM VIDEO + >= 3 LẦN SAI + CÒN HẠN LIVE)
CREATE OR REPLACE FUNCTION public.request_course_live_review(
  p_course_id TEXT,
  p_problem_id TEXT,
  p_note TEXT DEFAULT ''
)
RETURNS JSONB AS $$
DECLARE
  v_uid TEXT;
  v_now TIMESTAMPTZ := NOW();
  v_enroll public.course_enrollments%ROWTYPE;
  v_prog public.course_problem_progress%ROWTYPE;
BEGIN
  v_uid := auth.uid()::text;
  IF v_uid IS NULL OR TRIM(v_uid) = '' THEN
    RAISE EXCEPTION 'Vui lòng đăng nhập.';
  END IF;

  SELECT * INTO v_enroll
  FROM public.course_enrollments
  WHERE course_id = p_course_id AND user_id = v_uid AND status = 'approved'
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Bạn chưa được duyệt tham gia khóa học này.';
  END IF;

  IF v_enroll.live_expires_at IS NULL OR v_now > v_enroll.live_expires_at THEN
    RAISE EXCEPTION 'Quyền tham gia buổi chữa bài trực tiếp của bạn đã hết hạn.';
  END IF;

  SELECT * INTO v_prog
  FROM public.course_problem_progress
  WHERE course_id = p_course_id AND user_id = v_uid AND problem_id = p_problem_id
  LIMIT 1;

  IF NOT FOUND OR v_prog.watched_video_at IS NULL THEN
    RAISE EXCEPTION 'Theo quy định buổi chữa bài, bạn cần mở xem video bài giảng của buổi này trước.';
  END IF;

  IF COALESCE(v_prog.wrong_attempts, 0) < 3 THEN
    RAISE EXCEPTION 'Theo quy định buổi chữa bài, bạn cần có ít nhất 3 lần nộp code thử sức trước khi đăng ký chữa bài.';
  END IF;

  UPDATE public.course_problem_progress
  SET
    live_requested_at = v_now,
    live_request_note = LEFT(TRIM(COALESCE(p_note, '')), 300),
    updated_at = v_now
  WHERE id = v_prog.id;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'live_requested_at', v_now,
    'live_request_note', LEFT(TRIM(COALESCE(p_note, '')), 300)
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth;

REVOKE ALL ON FUNCTION public.mark_course_video_watched(TEXT, TEXT[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mark_course_video_watched(TEXT, TEXT[]) TO authenticated;

REVOKE ALL ON FUNCTION public.record_course_problem_attempt(TEXT, TEXT, BOOLEAN, DOUBLE PRECISION) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_course_problem_attempt(TEXT, TEXT, BOOLEAN, DOUBLE PRECISION) TO authenticated;

REVOKE ALL ON FUNCTION public.get_course_problem_guide(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_course_problem_guide(TEXT, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.request_course_live_review(TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.request_course_live_review(TEXT, TEXT, TEXT) TO authenticated;
