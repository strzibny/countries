import { randomUUID } from 'node:crypto'
import { auth } from '@/lib/auth'
import { run } from '@/lib/db'
import * as lists from '@/app/api/lists/route'
import * as list from '@/app/api/lists/[id]/route'
import * as countries from '@/app/api/lists/[id]/countries/route'
import * as country from '@/app/api/lists/[id]/countries/[countryId]/route'
import { requestHeaders } from './request'

// Each route types its own params; `never` lets one helper call them all
type Handler = (request: Request, context: { params: Promise<never> }) => Promise<Response>

export interface ApiResponse {
  status: number
  headers: Headers
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  json: any
}

/** Call a route handler the way Next.js would. `body` is sent as JSON unless it's a string. */
export async function call(handler: Handler, options: {
  method?: string
  params?: Record<string, string>
  body?: unknown
  headers?: Record<string, string>
} = {}): Promise<ApiResponse> {
  const headers = new Headers(options.headers)
  const init: RequestInit = { method: options.method ?? 'GET', headers }
  if (options.body !== undefined) {
    headers.set('content-type', 'application/json')
    init.body = typeof options.body === 'string' ? options.body : JSON.stringify(options.body)
  }
  requestHeaders.current = headers
  const response = await handler(new Request('http://localhost:3000/api/lists', init), {
    params: Promise.resolve(options.params ?? {}) as Promise<never>,
  })
  return { status: response.status, headers: response.headers, json: await response.json() }
}

/** A user with a real API key, created through Better Auth like the Settings dialog does. */
export async function createUser(options: { rateLimitMax?: number } = {}) {
  const id = randomUUID()
  run('INSERT INTO profiles (id, email, full_name) VALUES (?, ?, ?)', id, `${id}@example.test`, 'Test user')
  const created = await auth.api.createApiKey({
    body: {
      name: 'Tests',
      userId: id,
      // Tests make many requests; the rate limit has its own test
      rateLimitEnabled: options.rateLimitMax !== undefined,
      ...(options.rateLimitMax !== undefined && { rateLimitMax: options.rateLimitMax, rateLimitTimeWindow: 60_000 }),
    },
  })
  return { id, key: created.key }
}

/** The lists API as a client holding `key` sees it. */
export function client(key: string) {
  const headers = { 'x-api-key': key }
  const c = (handler: Handler, method: string, params?: Record<string, string>, body?: unknown) =>
    call(handler, { method, params, body, headers })
  return {
    getLists: () => c(lists.GET, 'GET'),
    createList: (body: unknown) => c(lists.POST, 'POST', {}, body),
    getList: (id: string) => c(list.GET, 'GET', { id }),
    updateList: (id: string, body: unknown) => c(list.PATCH, 'PATCH', { id }, body),
    deleteList: (id: string) => c(list.DELETE, 'DELETE', { id }),
    addCountry: (id: string, body: unknown) => c(countries.POST, 'POST', { id }, body),
    updateCountry: (id: string, countryId: string, body: unknown) =>
      c(country.PATCH, 'PATCH', { id, countryId }, body),
    deleteCountry: (id: string, countryId: string) => c(country.DELETE, 'DELETE', { id, countryId }),
  }
}

export type Client = ReturnType<typeof client>

/** Create a list and return it with its countries, failing the test if that doesn't work. */
export async function createList(api: Client, body: Record<string, unknown>) {
  const created = await api.createList({ name: 'Test list', ...body })
  if (created.status !== 201) throw new Error(`createList: ${created.status} ${JSON.stringify(created.json)}`)
  return (await api.getList(created.json.list.id)).json.list
}
