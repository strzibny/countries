-- Initial schema for self-hosted Postgres (replaces Supabase).
--
-- `profiles` doubles as Better Auth's user table (see lib/auth.ts for the
-- field mapping), so user ids stay the same UUIDs they were in Supabase and
-- every existing foreign key keeps working.

CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ------------------------------------------------------------------
-- Auth (Better Auth)
-- ------------------------------------------------------------------

CREATE TABLE profiles (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email          text NOT NULL UNIQUE,
  email_verified boolean NOT NULL DEFAULT false,
  full_name      text NOT NULL DEFAULT '',
  avatar_url     text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  token       text NOT NULL UNIQUE,
  expires_at  timestamptz NOT NULL,
  ip_address  text,
  user_agent  text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_sessions_user_id ON sessions(user_id);

CREATE TABLE accounts (
  id                        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                   uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  account_id                text NOT NULL,  -- provider's user id (Google "sub")
  provider_id               text NOT NULL,  -- e.g. 'google'
  access_token              text,
  refresh_token             text,
  id_token                  text,
  access_token_expires_at   timestamptz,
  refresh_token_expires_at  timestamptz,
  scope                     text,
  password                  text,
  created_at                timestamptz NOT NULL DEFAULT now(),
  updated_at                timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider_id, account_id)
);
CREATE INDEX idx_accounts_user_id ON accounts(user_id);

CREATE TABLE verifications (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  identifier  text NOT NULL,
  value       text NOT NULL,
  expires_at  timestamptz NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_verifications_identifier ON verifications(identifier);

-- ------------------------------------------------------------------
-- App data
-- ------------------------------------------------------------------

CREATE TABLE country_lists (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  name             text NOT NULL,
  description      text,
  groups           jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_public        boolean NOT NULL DEFAULT false,
  is_discoverable  boolean NOT NULL DEFAULT false,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_country_lists_user_id ON country_lists(user_id);
CREATE INDEX idx_country_lists_public_discoverable
  ON country_lists(updated_at DESC)
  WHERE is_public AND is_discoverable;

CREATE TABLE list_countries (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  list_id       uuid NOT NULL REFERENCES country_lists(id) ON DELETE CASCADE,
  country_code  char(2) NOT NULL,
  country_name  text NOT NULL,
  notes         text,
  color         text,
  group_id      text,  -- id of an entry in country_lists.groups
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (list_id, country_code)
);
CREATE INDEX idx_list_countries_list_id ON list_countries(list_id);

CREATE TRIGGER profiles_updated_at       BEFORE UPDATE ON profiles       FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER sessions_updated_at       BEFORE UPDATE ON sessions       FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER accounts_updated_at       BEFORE UPDATE ON accounts       FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER verifications_updated_at  BEFORE UPDATE ON verifications  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER country_lists_updated_at  BEFORE UPDATE ON country_lists  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER list_countries_updated_at BEFORE UPDATE ON list_countries FOR EACH ROW EXECUTE FUNCTION set_updated_at();
