import { NextResponse } from 'next/server'

// Request bodies are untrusted; routes check each field they use.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type JsonBody = Record<string, any>

/**
 * The request's JSON body if it is an object, or a ready 400 response.
 *
 *   const body = await readJson(request)
 *   if (body instanceof Response) return body
 */
export async function readJson(request: Request): Promise<JsonBody | Response> {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Request body must be valid JSON' }, { status: 400 })
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return NextResponse.json({ error: 'Request body must be a JSON object' }, { status: 400 })
  }
  return body as JsonBody
}
