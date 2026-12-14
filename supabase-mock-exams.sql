-- ==============================================================================
-- CHẾ ĐỘ THI THỬ (MOCK EXAM MODE) - PA 1: BẢNG CHUYÊN BIỆT + RLS + RPC BẢO MẬT
-- Hướng dẫn: Mở Supabase Dashboard -> SQL Editor -> Dán toàn bộ mã này -> Nhấn "Run"
-- Script an toàn để chạy lại nhiều lần (idempotent).
-- ==============================================================================

-- 1. TẠO KHO LƯU TRỮ ĐỀ THI PDF ('exam-pdfs', tối đa 25MB/file)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'exam-pdfs',
  'exam-pdfs',
  true,
  26214400,
  ARRAY['application/pdf']
)
ON CONFLICT (id) DO UPDATE SET
  public = true,
  file_size_limit = 26214400,
  allowed_mime_types = ARRAY['application/pdf'];

DROP POLICY IF EXISTS "exam_pdfs_storage_select" ON storage.objects;
CREATE POLICY "exam_pdfs_storage_select" ON storage.objects
  FOR SELECT USING (bucket_id = 'exam-pdfs');

DROP POLICY IF EXISTS "exam_pdfs_storage_insert" ON storage.objects;
CREATE POLICY "exam_pdfs_storage_insert" ON storage.objects
  FOR INSERT WITH CHECK (bucket_id = 'exam-pdfs' AND public.is_admin());

DROP POLICY IF EXISTS "exam_pdfs_storage_update" ON storage.objects;
CREATE POLICY "exam_pdfs_storage_update" ON storage.objects
  FOR UPDATE USING (bucket_id = 'exam-pdfs' AND public.is_admin())
  WITH CHECK (bucket_id = 'exam-pdfs' AND public.is_admin());

DROP POLICY IF EXISTS "exam_pdfs_storage_delete" ON storage.objects;
CREATE POLICY "exam_pdfs_storage_delete" ON storage.objects
  FOR DELETE USING (bucket_id = 'exam-pdfs' AND public.is_admin());

-- 2. TẠO BẢNG KỲ THI THỬ (public.mock_exams)
CREATE TABLE IF NOT EXISTS public.mock_exams (
  id TEXT PRIMARY KEY,
  teacher_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  pdf_url TEXT,
  pdf_path TEXT,
  pdf_name TEXT,
  open_at TIMESTAMPTZ NOT NULL,
  duration_minutes INTEGER NOT NULL DEFAULT 120,
  timing_mode TEXT NOT NULL DEFAULT 'sync',
  audience_class_ids TEXT[] DEFAULT '{}'::TEXT[],
  problems_config JSONB NOT NULL DEFAULT '[]'::JSONB,
  roster JSONB NOT NULL DEFAULT '[]'::JSONB,
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mock_exams_open_at ON public.mock_exams (open_at DESC);
CREATE INDEX IF NOT EXISTS idx_mock_exams_teacher_id ON public.mock_exams (LOWER(TRIM(teacher_id)));
CREATE INDEX IF NOT EXISTS idx_mock_exams_published ON public.mock_exams (is_published);

ALTER TABLE public.mock_exams ENABLE ROW LEVEL SECURITY;

-- Học sinh KHÔNG được SELECT trực tiếp bảng mock_exams (tránh lộ pdf_url trước giờ mở đề).
-- Mọi thao tác của học sinh đi qua 3 hàm RPC SECURITY DEFINER bên dưới.
DROP POLICY IF EXISTS "mock_exams_admin_all" ON public.mock_exams;
CREATE POLICY "mock_exams_admin_all" ON public.mock_exams
  FOR ALL USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 3. TẠO BẢNG LƯỢT THI THỬ (public.mock_exam_attempts)
CREATE TABLE IF NOT EXISTS public.mock_exam_attempts (
  id TEXT PRIMARY KEY,
  exam_id TEXT NOT NULL REFERENCES public.mock_exams(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  user_email TEXT,
  sbd TEXT,
  student_name TEXT,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deadline_at TIMESTAMPTZ NOT NULL,
  submitted_at TIMESTAMPTZ,
  auto_submitted BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'IN_PROGRESS',
  files_meta JSONB NOT NULL DEFAULT '[]'::JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT uq_mock_exam_attempt_user UNIQUE (exam_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_mock_exam_attempts_exam_id ON public.mock_exam_attempts (exam_id);
CREATE INDEX IF NOT EXISTS idx_mock_exam_attempts_user_id ON public.mock_exam_attempts (user_id);

-- Khóa cứng: mỗi SBD chỉ được nộp thành công tối đa 1 lần trong 1 kỳ thi
CREATE UNIQUE INDEX IF NOT EXISTS idx_mock_exam_attempts_unique_sbd
  ON public.mock_exam_attempts (exam_id, UPPER(TRIM(sbd)))
  WHERE sbd IS NOT NULL AND TRIM(sbd) <> '' AND status = 'SUBMITTED';

ALTER TABLE public.mock_exam_attempts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "mock_exam_attempts_admin_all" ON public.mock_exam_attempts;
CREATE POLICY "mock_exam_attempts_admin_all" ON public.mock_exam_attempts
  FOR ALL USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "mock_exam_attempts_student_select" ON public.mock_exam_attempts;
CREATE POLICY "mock_exam_attempts_student_select" ON public.mock_exam_attempts
  FOR SELECT USING (user_id = auth.uid()::text);

-- 4. CẬP NHẬT RLS BẢNG SUBMISSIONS: HỌC SINH KHÔNG XEM ĐƯỢC KẾT QUẢ THI THỬ (id LIKE 'mocksub_%')
-- VPS Worker (service_role hoặc anon khi status IN ('PENDING', 'RUNNING')) vẫn lấy & chấm bình thường.
DROP POLICY IF EXISTS "submissions_select_policy" ON public.submissions;
CREATE POLICY "submissions_select_policy" ON public.submissions
  FOR SELECT USING (
    id NOT LIKE 'mocksub_%'
    OR public.is_admin()
    OR auth.role() = 'service_role'
    OR (auth.role() = 'anon' AND status IN ('PENDING', 'RUNNING'))
  );

-- 5. RPC CHO HỌC SINH: LẤY DANH SÁCH KỲ THI THỬ (ẨN PDF & ROSTER TRƯỚC GIỜ MỞ ĐỀ)
CREATE OR REPLACE FUNCTION public.get_student_mock_exams()
RETURNS JSONB AS $$
DECLARE
  v_uid TEXT;
  v_now TIMESTAMPTZ := NOW();
  v_exams JSONB := '[]'::JSONB;
BEGIN
  v_uid := auth.uid()::text;
  IF v_uid IS NULL OR TRIM(v_uid) = '' THEN
    RAISE EXCEPTION 'Vui lòng đăng nhập để xem danh sách kỳ thi thử.';
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', e.id,
        'title', e.title,
        'description', COALESCE(e.description, ''),
        'openAt', e.open_at,
        'durationMinutes', e.duration_minutes,
        'timingMode', e.timing_mode,
        'audienceClassIds', COALESCE(to_jsonb(e.audience_class_ids), '[]'::JSONB),
        'problemsConfig', (
          SELECT COALESCE(
            jsonb_agg(
              jsonb_build_object(
                'problemId', p->>'problemId',
                'code', p->>'code',
                'title', COALESCE(p->>'title', p->>'code'),
                'maxPoints', COALESCE((p->>'maxPoints')::DOUBLE PRECISION, 10),
                'timeLimit', COALESCE((p->>'timeLimit')::DOUBLE PRECISION, 1.0),
                'memoryLimit', COALESCE((p->>'memoryLimit')::INTEGER, 1024),
                'testCount', COALESCE((p->>'testCount')::INTEGER, 0),
                'order', COALESCE((p->>'order')::INTEGER, 1)
              )
              ORDER BY COALESCE((p->>'order')::INTEGER, 1) ASC
            ),
            '[]'::JSONB
          )
          FROM jsonb_array_elements(COALESCE(e.problems_config, '[]'::JSONB)) p
        ),
        'problemCodes', (
          SELECT COALESCE(jsonb_agg(p->>'code' ORDER BY COALESCE((p->>'order')::INTEGER, 1) ASC), '[]'::JSONB)
          FROM jsonb_array_elements(COALESCE(e.problems_config, '[]'::JSONB)) p
        ),
        'pdfUrl', CASE WHEN v_now >= e.open_at THEN e.pdf_url ELSE NULL END,
        'pdfName', CASE WHEN v_now >= e.open_at THEN e.pdf_name ELSE NULL END,
        'roster', CASE WHEN v_now >= e.open_at THEN COALESCE(e.roster, '[]'::JSONB) ELSE '[]'::JSONB END,
        'attempt', (
          SELECT jsonb_build_object(
            'id', a.id,
            'examId', a.exam_id,
            'userId', a.user_id,
            'userEmail', a.user_email,
            'sbd', a.sbd,
            'studentName', a.student_name,
            'startedAt', a.started_at,
            'deadlineAt', a.deadline_at,
            'submittedAt', a.submitted_at,
            'autoSubmitted', a.auto_submitted,
            'status', a.status,
            'filesMeta', COALESCE(a.files_meta, '[]'::JSONB)
          )
          FROM public.mock_exam_attempts a
          WHERE a.exam_id = e.id AND a.user_id = v_uid
          LIMIT 1
        )
      )
      ORDER BY e.open_at DESC
    ),
    '[]'::JSONB
  )
  INTO v_exams
  FROM public.mock_exams e
  WHERE e.is_published = TRUE;

  RETURN jsonb_build_object(
    'server_now', v_now,
    'exams', v_exams
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth;

-- 6. RPC CHO HỌC SINH: BẮT ĐẦU VÀO THI (BẤM GIỜ SERVER & TRẢ PDF + ROSTER)
CREATE OR REPLACE FUNCTION public.start_mock_exam_attempt(p_exam_id TEXT)
RETURNS JSONB AS $$
DECLARE
  v_uid TEXT;
  v_email TEXT;
  v_now TIMESTAMPTZ := NOW();
  v_exam public.mock_exams%ROWTYPE;
  v_attempt public.mock_exam_attempts%ROWTYPE;
  v_sync_end TIMESTAMPTZ;
  v_deadline TIMESTAMPTZ;
  v_attempt_id TEXT;
BEGIN
  v_uid := auth.uid()::text;
  IF v_uid IS NULL OR TRIM(v_uid) = '' THEN
    RAISE EXCEPTION 'Vui lòng đăng nhập để tham gia thi thử.';
  END IF;
  v_email := public.current_user_email();

  SELECT * INTO v_exam
  FROM public.mock_exams
  WHERE id = p_exam_id AND is_published = TRUE
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Kỳ thi thử không tồn tại hoặc chưa được mở.';
  END IF;

  IF v_now < v_exam.open_at THEN
    RAISE EXCEPTION 'Chưa đến giờ mở đề thi.';
  END IF;

  SELECT * INTO v_attempt
  FROM public.mock_exam_attempts
  WHERE exam_id = p_exam_id AND user_id = v_uid
  LIMIT 1;

  IF NOT FOUND THEN
    v_sync_end := v_exam.open_at + make_interval(mins => GREATEST(1, v_exam.duration_minutes));
    IF v_exam.timing_mode = 'sync' THEN
      IF v_now >= v_sync_end THEN
        RAISE EXCEPTION 'Kỳ thi thử đã kết thúc thời gian làm bài.';
      END IF;
      v_deadline := v_sync_end;
    ELSE
      v_deadline := v_now + make_interval(mins => GREATEST(1, v_exam.duration_minutes));
    END IF;

    v_attempt_id := 'att_' || p_exam_id || '_' || replace(v_uid, '-', '');
    INSERT INTO public.mock_exam_attempts (
      id, exam_id, user_id, user_email, started_at, deadline_at, status, created_at, updated_at
    )
    VALUES (
      v_attempt_id, p_exam_id, v_uid, v_email, v_now, v_deadline, 'IN_PROGRESS', v_now, v_now
    )
    ON CONFLICT (exam_id, user_id) DO NOTHING;

    SELECT * INTO v_attempt
    FROM public.mock_exam_attempts
    WHERE exam_id = p_exam_id AND user_id = v_uid
    LIMIT 1;
  END IF;

  RETURN jsonb_build_object(
    'server_now', v_now,
    'pdf_url', v_exam.pdf_url,
    'pdf_name', v_exam.pdf_name,
    'roster', COALESCE(v_exam.roster, '[]'::JSONB),
    'attempt', jsonb_build_object(
      'id', v_attempt.id,
      'examId', v_attempt.exam_id,
      'userId', v_attempt.user_id,
      'userEmail', v_attempt.user_email,
      'sbd', v_attempt.sbd,
      'studentName', v_attempt.student_name,
      'startedAt', v_attempt.started_at,
      'deadlineAt', v_attempt.deadline_at,
      'submittedAt', v_attempt.submitted_at,
      'autoSubmitted', v_attempt.auto_submitted,
      'status', v_attempt.status,
      'filesMeta', COALESCE(v_attempt.files_meta, '[]'::JSONB)
    )
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth;

-- 7. RPC CHO HỌC SINH: NỘP BÀI (CHỈ ĐƯỢC NỘP 1 LẦN, KHÔNG TRẢ KẾT QUẢ CHẤM)
CREATE OR REPLACE FUNCTION public.submit_mock_exam_attempt(
  p_exam_id TEXT,
  p_sbd TEXT,
  p_files JSONB DEFAULT '[]'::JSONB,
  p_auto_submitted BOOLEAN DEFAULT FALSE
)
RETURNS JSONB AS $$
DECLARE
  v_uid TEXT;
  v_email TEXT;
  v_now TIMESTAMPTZ := NOW();
  v_exam public.mock_exams%ROWTYPE;
  v_attempt public.mock_exam_attempts%ROWTYPE;
  v_sync_end TIMESTAMPTZ;
  v_deadline TIMESTAMPTZ;
  v_attempt_id TEXT;
  v_sbd TEXT;
  v_student_name TEXT;
  v_roster_item JSONB;
  v_dup_count INTEGER := 0;
  v_files_meta JSONB := '[]'::JSONB;
  v_file JSONB;
  v_code TEXT;
  v_lang TEXT;
  v_fname TEXT;
  v_source TEXT;
  v_size INTEGER;
  v_prob_cfg JSONB;
  v_prob_id TEXT;
  v_max_pts DOUBLE PRECISION;
  v_sub_id TEXT;
  v_safe_sbd TEXT;
  v_submitted_codes TEXT[] := ARRAY[]::TEXT[];
BEGIN
  v_uid := auth.uid()::text;
  IF v_uid IS NULL OR TRIM(v_uid) = '' THEN
    RAISE EXCEPTION 'Vui lòng đăng nhập để nộp bài thi thử.';
  END IF;
  v_email := public.current_user_email();

  SELECT * INTO v_exam
  FROM public.mock_exams
  WHERE id = p_exam_id AND is_published = TRUE
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Kỳ thi thử không tồn tại hoặc đã đóng.';
  END IF;

  IF v_now < v_exam.open_at THEN
    RAISE EXCEPTION 'Chưa đến giờ mở đề thi.';
  END IF;

  SELECT * INTO v_attempt
  FROM public.mock_exam_attempts
  WHERE exam_id = p_exam_id AND user_id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    v_sync_end := v_exam.open_at + make_interval(mins => GREATEST(1, v_exam.duration_minutes));
    IF v_exam.timing_mode = 'sync' THEN
      v_deadline := v_sync_end;
    ELSE
      v_deadline := v_now + make_interval(mins => GREATEST(1, v_exam.duration_minutes));
    END IF;

    IF v_now > v_deadline + INTERVAL '90 seconds' THEN
      RAISE EXCEPTION 'Đã quá thời gian nộp bài của kỳ thi thử.';
    END IF;

    v_attempt_id := 'att_' || p_exam_id || '_' || replace(v_uid, '-', '');
    INSERT INTO public.mock_exam_attempts (
      id, exam_id, user_id, user_email, started_at, deadline_at, status, created_at, updated_at
    )
    VALUES (
      v_attempt_id, p_exam_id, v_uid, v_email, v_now, v_deadline, 'IN_PROGRESS', v_now, v_now
    )
    ON CONFLICT (exam_id, user_id) DO NOTHING;

    SELECT * INTO v_attempt
    FROM public.mock_exam_attempts
    WHERE exam_id = p_exam_id AND user_id = v_uid
    FOR UPDATE;
  END IF;

  IF v_attempt.status = 'SUBMITTED' THEN
    RAISE EXCEPTION 'Bạn đã nộp bài cho kỳ thi này rồi. Mỗi thí sinh chỉ được nộp 1 lần duy nhất.';
  END IF;

  IF v_now > v_attempt.deadline_at + INTERVAL '90 seconds' THEN
    RAISE EXCEPTION 'Đã quá hạn nộp bài của kỳ thi này.';
  END IF;

  v_sbd := UPPER(TRIM(COALESCE(p_sbd, '')));
  v_student_name := NULL;

  IF v_sbd <> '' THEN
    SELECT r INTO v_roster_item
    FROM jsonb_array_elements(COALESCE(v_exam.roster, '[]'::JSONB)) r
    WHERE UPPER(TRIM(COALESCE(r->>'sbd', ''))) = v_sbd
    LIMIT 1;

    IF v_roster_item IS NOT NULL THEN
      v_student_name := TRIM(COALESCE(v_roster_item->>'fullName', ''));
      SELECT COUNT(*) INTO v_dup_count
      FROM public.mock_exam_attempts a
      WHERE a.exam_id = p_exam_id
        AND UPPER(TRIM(COALESCE(a.sbd, ''))) = v_sbd
        AND a.status = 'SUBMITTED'
        AND a.user_id <> v_uid;

      IF v_dup_count > 0 THEN
        IF p_auto_submitted THEN
          v_sbd := NULL;
        ELSE
          RAISE EXCEPTION 'Số báo danh % đã được thí sinh khác nộp bài trước đó.', v_sbd;
        END IF;
      END IF;
    ELSE
      IF p_auto_submitted THEN
        v_sbd := NULL;
      ELSE
        RAISE EXCEPTION 'Thư mục "%" không có trong danh sách SBD của kỳ thi.', v_sbd;
      END IF;
    END IF;
  ELSIF NOT p_auto_submitted THEN
    RAISE EXCEPTION 'Vui lòng chọn thư mục mang tên SBD hợp lệ trước khi nộp bài.';
  ELSE
    v_sbd := NULL;
  END IF;

  IF v_student_name IS NULL OR v_student_name = '' THEN
    SELECT COALESCE(NULLIF(TRIM(p.full_name), ''), split_part(COALESCE(p.email, v_email, v_uid), '@', 1))
    INTO v_student_name
    FROM public.profiles p
    WHERE p.id::text = v_uid
    LIMIT 1;
  END IF;
  IF v_student_name IS NULL OR v_student_name = '' THEN
    v_student_name := COALESCE(NULLIF(v_email, ''), 'Thí sinh');
  END IF;

  IF v_sbd IS NOT NULL AND jsonb_typeof(COALESCE(p_files, '[]'::JSONB)) = 'array' THEN
    v_safe_sbd := regexp_replace(v_sbd, '[^A-Za-z0-9_-]', '', 'g');
    IF v_safe_sbd = '' THEN
      v_safe_sbd := replace(v_uid, '-', '');
    END IF;

    FOR v_file IN SELECT * FROM jsonb_array_elements(p_files) LOOP
      v_code := UPPER(TRIM(COALESCE(v_file->>'problemCode', '')));
      v_lang := LOWER(TRIM(COALESCE(v_file->>'language', 'cpp')));
      v_fname := COALESCE(v_file->>'fileName', v_code || '.cpp');
      v_source := LEFT(COALESCE(v_file->>'sourceCode', ''), 262144);
      v_size := GREATEST(0, COALESCE((v_file->>'size')::INTEGER, octet_length(v_source)));

      IF v_code = '' OR v_code = ANY(v_submitted_codes) THEN
        CONTINUE;
      END IF;
      IF v_lang NOT IN ('cpp', 'python', 'pascal', 'java') THEN
        CONTINUE;
      END IF;
      IF char_length(TRIM(v_source)) = 0 THEN
        CONTINUE;
      END IF;

      SELECT pc INTO v_prob_cfg
      FROM jsonb_array_elements(COALESCE(v_exam.problems_config, '[]'::JSONB)) pc
      WHERE UPPER(TRIM(COALESCE(pc->>'code', ''))) = v_code
      LIMIT 1;

      IF v_prob_cfg IS NULL THEN
        CONTINUE;
      END IF;

      v_prob_id := COALESCE(v_prob_cfg->>'problemId', '');
      IF v_prob_id = '' THEN
        CONTINUE;
      END IF;
      v_max_pts := COALESCE((v_prob_cfg->>'maxPoints')::DOUBLE PRECISION, 10);
      v_sub_id := 'mocksub_' || p_exam_id || '_' || v_safe_sbd || '_' || regexp_replace(v_code, '[^A-Za-z0-9_-]', '', 'g');

      INSERT INTO public.submissions (
        id,
        problem_id,
        problem_code,
        problem_title,
        user_id,
        user_name,
        class_id,
        language,
        source_code,
        verdict,
        status,
        total_points_earned,
        max_total_points,
        passed_count,
        total_tests,
        execution_time,
        memory,
        submitted_at,
        test_results
      )
      VALUES (
        v_sub_id,
        v_prob_id,
        v_code,
        '[Thi thử] ' || v_exam.title || ' - ' || v_code,
        v_uid,
        v_student_name || ' (' || v_sbd || ')',
        NULL,
        v_lang,
        v_source,
        'PENDING',
        'PENDING',
        0,
        v_max_pts,
        0,
        COALESCE((v_prob_cfg->>'testCount')::INTEGER, 0),
        0,
        0,
        v_now,
        '[]'::JSONB
      )
      ON CONFLICT (id) DO NOTHING;

      v_submitted_codes := array_append(v_submitted_codes, v_code);
      v_files_meta := v_files_meta || jsonb_build_array(
        jsonb_build_object(
          'problemCode', v_code,
          'fileName', v_fname,
          'language', v_lang,
          'size', v_size,
          'submissionId', v_sub_id
        )
      );
    END LOOP;
  END IF;

  UPDATE public.mock_exam_attempts
  SET
    sbd = v_sbd,
    student_name = v_student_name,
    submitted_at = v_now,
    auto_submitted = COALESCE(p_auto_submitted, FALSE),
    status = 'SUBMITTED',
    files_meta = v_files_meta,
    updated_at = v_now
  WHERE id = v_attempt.id;

  -- Tuyệt đối KHÔNG trả về điểm số hay kết quả chấm
  RETURN jsonb_build_object(
    'ok', TRUE,
    'server_now', v_now,
    'sbd', v_sbd,
    'student_name', v_student_name,
    'submitted_at', v_now,
    'auto_submitted', COALESCE(p_auto_submitted, FALSE),
    'submitted_files', v_files_meta
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth;

REVOKE ALL ON FUNCTION public.get_student_mock_exams() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_student_mock_exams() TO authenticated;

REVOKE ALL ON FUNCTION public.start_mock_exam_attempt(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.start_mock_exam_attempt(TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.submit_mock_exam_attempt(TEXT, TEXT, JSONB, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_mock_exam_attempt(TEXT, TEXT, JSONB, BOOLEAN) TO authenticated;
