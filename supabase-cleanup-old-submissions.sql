-- ==============================================================================
-- TỰ ĐỘNG DỌN LỊCH SỬ & XÓA SẠCH CODE BÀI LÀM QUÁ 15 NGÀY (PA 1 - TIẾT KIỆM DATA)
-- Hướng dẫn: Mở Supabase Dashboard -> SQL Editor -> Dán toàn bộ mã này -> Nhấn "Run"
-- Script an toàn để chạy lại nhiều lần (idempotent).
--
-- Nguyên tắc bảo toàn dữ liệu:
--   1. Mỗi cặp (học sinh, bài tập) luôn giữ lại 1 dòng tốt nhất (Full AC sớm nhất / điểm cao nhất).
--   2. Các bản nộp quá 15 ngày sẽ:
--      - Xóa sạch toàn bộ lịch sử phụ thừa (rn > 1).
--      - Xóa trắng source_code, test_results, compilation_message trên dòng giữ lại (chỉ giữ điểm & verdict).
--   3. Không đụng tới bài nộp Thi thử (id LIKE 'mocksub_%') và các bài đang PENDING / RUNNING.
-- ==============================================================================

-- 1. Index hỗ trợ lọc nhanh bài cũ theo thời gian nộp
CREATE INDEX IF NOT EXISTS idx_submissions_submitted_at
  ON public.submissions (submitted_at);

-- 2. Hàm dọn dữ liệu bài làm cũ quá p_retention_days ngày (mặc định 15 ngày)
CREATE OR REPLACE FUNCTION public.cleanup_old_submissions(
  p_retention_days INTEGER DEFAULT 15
)
RETURNS JSONB AS $$
DECLARE
  v_days INTEGER;
  v_cutoff TIMESTAMPTZ;
  v_deleted_count INTEGER := 0;
  v_compacted_count INTEGER := 0;
BEGIN
  -- Chỉ cho phép hệ thống (pg_cron / SQL Editor / service_role) hoặc Giáo viên / Admin gọi
  IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Chỉ Giáo viên hoặc Quản trị viên mới được phép dọn dữ liệu bài nộp cũ.';
  END IF;

  v_days := GREATEST(1, LEAST(365, COALESCE(p_retention_days, 15)));
  v_cutoff := NOW() - make_interval(days => v_days);

  -- Bước A: Xóa toàn bộ lịch sử phụ thừa quá 15 ngày, luôn giữ lại 1 dòng tốt nhất cho mỗi (user_id, problem_id)
  WITH ranked AS (
    SELECT
      id,
      ROW_NUMBER() OVER (
        PARTITION BY user_id, problem_id
        ORDER BY
          CASE
            WHEN verdict = 'AC'
              OR (COALESCE(max_total_points, 0) > 0 AND COALESCE(total_points_earned, 0) >= max_total_points)
            THEN 1
            ELSE 0
          END DESC,
          COALESCE(total_points_earned, 0) DESC,
          submitted_at ASC,
          id ASC
      ) AS rn
    FROM public.submissions
    WHERE id NOT LIKE 'mocksub_%'
      AND COALESCE(status, 'COMPLETED') NOT IN ('PENDING', 'RUNNING')
  )
  DELETE FROM public.submissions s
  USING ranked r
  WHERE s.id = r.id
    AND r.rn > 1
    AND s.submitted_at < v_cutoff;

  GET DIAGNOSTICS v_deleted_count = ROW_COUNT;

  -- Bước B: Xóa sạch code, chi tiết test và log biên dịch trên các bài quá 15 ngày (chỉ giữ lại điểm số)
  UPDATE public.submissions
  SET
    source_code = '',
    test_results = '[]'::JSONB,
    compilation_message = NULL
  WHERE id NOT LIKE 'mocksub_%'
    AND COALESCE(status, 'COMPLETED') NOT IN ('PENDING', 'RUNNING')
    AND submitted_at < v_cutoff
    AND (
      COALESCE(source_code, '') <> ''
      OR COALESCE(test_results, '[]'::JSONB) <> '[]'::JSONB
      OR compilation_message IS NOT NULL
    );

  GET DIAGNOSTICS v_compacted_count = ROW_COUNT;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'retention_days', v_days,
    'deleted_count', v_deleted_count,
    'compacted_count', v_compacted_count,
    'ran_at', NOW()
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth;

REVOKE ALL ON FUNCTION public.cleanup_old_submissions(INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cleanup_old_submissions(INTEGER) TO authenticated;

-- 3. Tự động lên lịch chạy lúc 03:00 sáng giờ VN (20:00 UTC) mỗi ngày qua pg_cron (nếu đã bật)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    BEGIN
      PERFORM cron.unschedule('faminh_cleanup_old_submissions_15d');
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;

    PERFORM cron.schedule(
      'faminh_cleanup_old_submissions_15d',
      '0 20 * * *',
      $cron$SELECT public.cleanup_old_submissions(15);$cron$
    );
  ELSE
    RAISE NOTICE 'pg_cron chưa được bật trên project này. Hệ thống sẽ tự dọn dự phòng mỗi 24h khi Giáo viên mở web hoặc khi bấm nút Dọn dữ liệu.';
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Không thể tự đăng ký pg_cron (%). Vẫn có thể gọi trực tiếp qua RPC hoặc nút Dọn dữ liệu trên web.', SQLERRM;
END $$;

-- Để chạy dọn ngay lập tức trong SQL Editor sau khi cài đặt, bỏ comment dòng dưới và Run:
-- SELECT public.cleanup_old_submissions(15);
