-- ═══════════════════════════════════════════════════════════════════
-- Startnook — hard deletes only. Run once in the Supabase SQL editor.
-- The app now removes rows for good when you delete something (no hidden "deleted_at" copies).
-- This removes any copies the old behaviour left behind, and the legacy settings rows.
-- ═══════════════════════════════════════════════════════════════════

DELETE FROM public.notes                 WHERE deleted_at IS NOT NULL;
DELETE FROM public.todos                 WHERE deleted_at IS NOT NULL;
DELETE FROM public.pomodoro_sessions     WHERE deleted_at IS NOT NULL;
DELETE FROM public.user_settings;                                                -- legacy table, replaced by user_data

-- Every table that holds a user's data must let that user delete their own rows
DROP POLICY IF EXISTS "todos_delete" ON public.todos;
CREATE POLICY "todos_delete" ON public.todos FOR DELETE USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "folders_delete_own" ON public.note_folders;
CREATE POLICY "folders_delete_own" ON public.note_folders FOR DELETE USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "notes_delete_own" ON public.notes;
CREATE POLICY "notes_delete_own" ON public.notes FOR DELETE USING (auth.uid() = user_id);

-- Deleting an account (see the delete-account function) removes the auth user; every table above is
-- declared ON DELETE CASCADE from public.users, which cascades from auth.users, so all of the user's data goes with it.
