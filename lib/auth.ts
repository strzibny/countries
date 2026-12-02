import { apiKey } from '@better-auth/api-key'
import { betterAuth } from 'better-auth'
import { APIError } from 'better-auth/api'
import { nextCookies } from 'better-auth/next-js'
import { isSuspended } from '@/lib/admin-data'
import { db } from '@/lib/db'

// Table and column names match db/migrations/001_initial.sql. `profiles` is the
// user table, referenced by every other table's user_id.
// With SQLite, Better Auth stores dates as ISO strings and booleans as 0/1.
export const auth = betterAuth({
  database: db,
  baseURL: process.env.BETTER_AUTH_URL,
  // `next build` loads this module but never serves requests; a placeholder keeps
  // Better Auth from erroring there. At runtime the real secret is required.
  secret:
    process.env.BETTER_AUTH_SECRET ??
    (process.env.NEXT_PHASE === 'phase-production-build' ? 'build-time-placeholder-never-used-at-runtime' : undefined),

  socialProviders: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID as string,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET as string,
    },
  },

  user: {
    modelName: 'profiles',
    fields: {
      name: 'full_name',
      image: 'avatar_url',
      emailVerified: 'email_verified',
      createdAt: 'created_at',
      updatedAt: 'updated_at',
    },
  },
  session: {
    modelName: 'sessions',
    fields: {
      userId: 'user_id',
      expiresAt: 'expires_at',
      ipAddress: 'ip_address',
      userAgent: 'user_agent',
      createdAt: 'created_at',
      updatedAt: 'updated_at',
    },
  },
  account: {
    modelName: 'accounts',
    fields: {
      userId: 'user_id',
      accountId: 'account_id',
      providerId: 'provider_id',
      accessToken: 'access_token',
      refreshToken: 'refresh_token',
      idToken: 'id_token',
      accessTokenExpiresAt: 'access_token_expires_at',
      refreshTokenExpiresAt: 'refresh_token_expires_at',
      createdAt: 'created_at',
      updatedAt: 'updated_at',
    },
    // A Google account signing in with the email of an existing profile is linked
    // to it (Google verifies the email).
    accountLinking: {
      enabled: true,
      trustedProviders: ['google'],
    },
  },
  verification: {
    modelName: 'verifications',
    fields: {
      expiresAt: 'expires_at',
      createdAt: 'created_at',
      updatedAt: 'updated_at',
    },
  },

  // Suspended users (see /admin) can't sign in. Their existing sessions are deleted
  // when they're suspended; a Google sign-in lands back on /login with this message.
  databaseHooks: {
    session: {
      create: {
        async before(session) {
          if (isSuspended(session.userId)) {
            throw new APIError('FORBIDDEN', {
              code: 'ACCOUNT_SUSPENDED',
              message: 'Your account has been suspended.',
            })
          }
        },
      },
    },
  },

  // Per client IP and endpoint, in production only. Reads the app polls (the session
  // is refetched whenever the window regains focus, keys whenever Settings opens) are
  // not limited; sign-in keeps Better Auth's stricter built-in rule (3 per 10s).
  rateLimit: {
    window: 60,
    max: 300,
    customRules: {
      '/get-session': false,
      '/api-key/list': false,
    },
  },

  advanced: {
    database: { generateId: 'uuid' },
  },

  plugins: [
    // Keys for the lists API. Verified in lib/session.ts (requireUser), not through
    // Better Auth sessions (enableSessionForAPIKeys stays off), so a key can't call
    // /api/auth/* endpoints such as creating more keys or changing the profile.
    apiKey(
      {
        defaultPrefix: 'mcl_',
        // Rate limit per key; the default (10 a day) is too low for scripts
        rateLimit: { enabled: true, timeWindow: 60_000, maxRequests: 100 },
        requireName: true,
      },
      {
        schema: {
          apikey: {
            modelName: 'api_keys',
            fields: {
              configId: 'config_id',
              referenceId: 'reference_id',
              refillInterval: 'refill_interval',
              refillAmount: 'refill_amount',
              lastRefillAt: 'last_refill_at',
              rateLimitEnabled: 'rate_limit_enabled',
              rateLimitTimeWindow: 'rate_limit_time_window',
              rateLimitMax: 'rate_limit_max',
              requestCount: 'request_count',
              lastRequest: 'last_request',
              expiresAt: 'expires_at',
              createdAt: 'created_at',
              updatedAt: 'updated_at',
            },
          },
        },
      },
    ),
    nextCookies(), // must stay last
  ],
})

export type AuthUser = typeof auth.$Infer.Session.user
