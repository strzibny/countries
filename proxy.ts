import { getSessionCookie } from 'better-auth/cookies'
import { NextResponse, type NextRequest } from 'next/server'

// Routes that require authentication
const protectedRoutes = ['/lists', '/settings']

// Routes that should redirect to lists if already authenticated
const authRoutes = ['/login', '/register', '/forgot-password']

// Optimistic check on the session cookie only (no DB hit per request).
// API routes still validate the session for real via getCurrentUser().
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl

  // www.mycountrylist.com -> mycountrylist.com (Vercel did this before). Also keeps
  // sign-in on one origin, which Better Auth's origin check requires.
  const host = request.headers.get('host') ?? ''
  if (host.startsWith('www.')) {
    return NextResponse.redirect(`https://${host.slice(4)}${pathname}${search}`, 308)
  }

  const hasSession = Boolean(getSessionCookie(request))

  const isProtectedRoute = protectedRoutes.some(route => pathname.startsWith(route))
  const isAuthRoute = authRoutes.some(route => pathname.startsWith(route))

  if (isProtectedRoute && !hasSession) {
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    url.searchParams.set('redirect', pathname)
    return NextResponse.redirect(url)
  }

  if (isAuthRoute && hasSession) {
    const url = request.nextUrl.clone()
    url.pathname = '/lists'
    return NextResponse.redirect(url)
  }

  return NextResponse.next()
}

export const config = {
  matcher: [
    '/((?!api/|up$|_next/static|_next/image|favicon.ico|data/|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
