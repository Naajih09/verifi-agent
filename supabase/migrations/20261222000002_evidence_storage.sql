-- Verifi evidence storage — private Supabase Storage bucket + RLS policies.
-- Run AFTER 20261222000001_verifi_init.sql, in the Supabase SQL editor
-- (storage schema only exists inside a Supabase project).
--
-- Object keys are per-user: users/<auth-uid>/businesses/<businessId>/<uuid>-<file>
-- (see server/storage.ts newSupabaseFileKey). Policies below let a signed-in
-- user insert/select/update/delete ONLY objects under their own prefix.
-- The bucket is private: no public reads; downloads need a signed URL or an
-- authenticated request (download endpoint is a roadmap item).

INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('evidence', 'evidence', FALSE, 5242880)  -- 5 MB, matches MAX_UPLOAD_BYTES
ON CONFLICT (id) DO UPDATE
  SET public = FALSE, file_size_limit = 5242880;

-- Drop-then-create keeps this migration idempotent in the SQL editor.
DROP POLICY IF EXISTS "evidence: users read own files" ON storage.objects;
DROP POLICY IF EXISTS "evidence: users upload own files" ON storage.objects;
DROP POLICY IF EXISTS "evidence: users update own files" ON storage.objects;
DROP POLICY IF EXISTS "evidence: users delete own files" ON storage.objects;

CREATE POLICY "evidence: users read own files"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'evidence'
    AND (storage.foldername(name))[1] = 'users'
    AND (storage.foldername(name))[2] = auth.uid()::text
  );

CREATE POLICY "evidence: users upload own files"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'evidence'
    AND (storage.foldername(name))[1] = 'users'
    AND (storage.foldername(name))[2] = auth.uid()::text
  );

CREATE POLICY "evidence: users update own files"
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'evidence'
    AND (storage.foldername(name))[1] = 'users'
    AND (storage.foldername(name))[2] = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = 'evidence'
    AND (storage.foldername(name))[1] = 'users'
    AND (storage.foldername(name))[2] = auth.uid()::text
  );

CREATE POLICY "evidence: users delete own files"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'evidence'
    AND (storage.foldername(name))[1] = 'users'
    AND (storage.foldername(name))[2] = auth.uid()::text
  );
