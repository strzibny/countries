-- Suspending users from the admin area (/admin, see lib/admin.ts).
--
-- A suspended user can't sign in (lib/auth.ts refuses to create a session), their
-- sessions are deleted when they're suspended, their API keys are refused
-- (requireUser in lib/session.ts), and their public lists disappear from the
-- directory and their share links. Nothing is deleted: unsuspending restores it all.

ALTER TABLE profiles ADD COLUMN suspended_at TEXT;  -- NULL = active
