"use client"

import { useSearchParams } from "next/navigation"

/** Why the last Google sign-in failed, from the ?error / ?error_description Better Auth redirects back with. */
export function SignInError() {
  const params = useSearchParams()
  const error = params.get("error")
  if (!error) return null
  const message = error === "ACCOUNT_SUSPENDED"
    ? params.get("error_description") || "Your account has been suspended."
    : "Could not sign you in. Please try again."
  return (
    <p role="alert" className="rounded-md bg-red-500/10 px-3 py-2 text-center text-sm text-red-300">
      {message}
    </p>
  )
}
