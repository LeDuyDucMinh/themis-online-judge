-- Cho phép lưu nhiều bài tập trùng mã `code` (phân biệt theo Chủ đề `topic_id`)
DO $$
DECLARE
  r RECORD;
BEGIN
  -- 1. Gỡ mọi UNIQUE constraint trên cột `code` của bảng `public.problems`
  FOR r IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON c.conrelid = t.oid
    JOIN pg_namespace n ON t.relnamespace = n.oid
    WHERE n.nspname = 'public'
      AND t.relname = 'problems'
      AND c.contype = 'u'
      AND array_length(c.conkey, 1) = 1
      AND EXISTS (
        SELECT 1 FROM pg_attribute a
        WHERE a.attrelid = t.oid
          AND a.attnum = c.conkey[1]
          AND a.attname = 'code'
      )
  LOOP
    EXECUTE format('ALTER TABLE public.problems DROP CONSTRAINT IF EXISTS %I', r.conname);
  END LOOP;

  -- 2. Gỡ mọi UNIQUE index độc lập trên cột `code` của bảng `public.problems`
  FOR r IN
    SELECT i.relname AS index_name
    FROM pg_index ix
    JOIN pg_class t ON ix.indrelid = t.oid
    JOIN pg_class i ON ix.indexrelid = i.oid
    JOIN pg_namespace n ON t.relnamespace = n.oid
    WHERE n.nspname = 'public'
      AND t.relname = 'problems'
      AND ix.indisunique = true
      AND ix.indisprimary = false
      AND ix.indnatts = 1
      AND EXISTS (
        SELECT 1 FROM pg_attribute a
        WHERE a.attrelid = t.oid
          AND a.attnum = ix.indkey[0]
          AND a.attname = 'code'
      )
  LOOP
    EXECUTE format('DROP INDEX IF EXISTS public.%I', r.index_name);
  END LOOP;
END $$;

-- Tạo lại index thường (không unique) để tìm kiếm theo mã bài vẫn nhanh
CREATE INDEX IF NOT EXISTS idx_problems_code ON public.problems (code);
