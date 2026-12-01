import { apiKeyClient } from '@better-auth/api-key/client'
import { createAuthClient } from 'better-auth/react'

// Same-origin: the auth API lives at /api/auth on this app.
export const authClient = createAuthClient({
  plugins: [apiKeyClient()],
})
