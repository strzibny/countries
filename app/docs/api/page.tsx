import type { Metadata } from 'next'
import Link from 'next/link'
import { Globe } from 'lucide-react'

export const metadata: Metadata = {
  title: 'API - MyCountryList',
  description: 'Manage your country lists from scripts and other apps with the MyCountryList API.',
  openGraph: {
    title: 'API - MyCountryList',
    description: 'Manage your country lists from scripts and other apps with the MyCountryList API.',
  },
}

const BASE_URL = process.env.NEXT_PUBLIC_APP_URL || 'https://mycountrylist.com'

function Code({ children }: { children: React.ReactNode }) {
  return <code className="rounded bg-gray-100 px-1.5 py-0.5 font-mono text-[0.85em] text-gray-800">{children}</code>
}

function Pre({ children }: { children: string }) {
  return (
    <pre className="overflow-x-auto rounded-lg bg-gray-900 p-4 font-mono text-xs leading-relaxed text-gray-100">
      {children.trim()}
    </pre>
  )
}

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-8 space-y-4">
      <h2 className="text-xl font-semibold text-gray-900">
        <a href={`#${id}`} className="hover:underline">{title}</a>
      </h2>
      {children}
    </section>
  )
}

const METHOD_COLORS: Record<string, string> = {
  GET: 'bg-blue-100 text-blue-800',
  POST: 'bg-green-100 text-green-800',
  PATCH: 'bg-amber-100 text-amber-800',
  DELETE: 'bg-red-100 text-red-800',
}

function Endpoint({
  id, method, path, title, children,
}: { id: string; method: string; path: string; title: string; children: React.ReactNode }) {
  return (
    <div id={id} className="scroll-mt-8 space-y-3 rounded-lg border border-gray-200 p-5">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded px-2 py-0.5 font-mono text-xs font-semibold ${METHOD_COLORS[method]}`}>{method}</span>
        <code className="font-mono text-sm text-gray-900">{path}</code>
      </div>
      <p className="font-medium text-gray-900">{title}</p>
      <div className="space-y-3 text-sm text-gray-700">{children}</div>
    </div>
  )
}

function Fields({ rows }: { rows: [name: string, type: string, description: React.ReactNode][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-gray-200 text-gray-500">
            <th className="py-2 pr-4 font-medium">Field</th>
            <th className="py-2 pr-4 font-medium">Type</th>
            <th className="py-2 font-medium">Description</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, type, description]) => (
            <tr key={name} className="border-b border-gray-100 align-top">
              <td className="py-2 pr-4 font-mono text-xs text-gray-900">{name}</td>
              <td className="py-2 pr-4 font-mono text-xs text-gray-500 whitespace-nowrap">{type}</td>
              <td className="py-2 text-gray-700">{description}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const NAV = [
  ['authentication', 'Authentication'],
  ['errors', 'Errors and limits'],
  ['objects', 'Objects'],
  ['lists', 'Lists'],
  ['countries', 'Countries'],
  ['regions', 'US states'],
  ['public', 'Public lists'],
] as const

export default function ApiDocsPage() {
  return (
    <div className="min-h-screen bg-white text-gray-900">
      <header className="border-b border-gray-200">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600">
              <Globe className="h-5 w-5 text-white" />
            </div>
            <span className="font-semibold">MyCountryList</span>
            <span className="text-gray-400">/ API</span>
          </Link>
          <Link href="/settings" className="text-sm font-medium text-blue-600 hover:underline">
            Get an API key
          </Link>
        </div>
      </header>

      <div className="mx-auto flex max-w-5xl gap-10 px-4 py-10 sm:px-6">
        <nav className="hidden w-44 shrink-0 md:block">
          <ul className="sticky top-8 space-y-2 text-sm">
            {NAV.map(([id, label]) => (
              <li key={id}>
                <a href={`#${id}`} className="text-gray-600 hover:text-gray-900">{label}</a>
              </li>
            ))}
          </ul>
        </nav>

        <main className="min-w-0 flex-1 space-y-12">
          <div className="space-y-3">
            <h1 className="text-3xl font-bold">API</h1>
            <p className="text-gray-600">
              Everything you can do with your lists in the app, you can do over HTTP: create lists,
              rename them, share them, and add or remove countries. Requests and responses are JSON.
            </p>
            <Pre>{`
curl ${BASE_URL}/api/lists \\
  -H "x-api-key: mcl_your_key"
`}</Pre>
          </div>

          <Section id="authentication" title="Authentication">
            <p className="text-gray-700">
              Create a key under <Link href="/settings" className="text-blue-600 hover:underline">Settings → API keys</Link>.
              The key is shown once, so store it somewhere safe. Send it with every request, either as a header of its own
              or as a bearer token:
            </p>
            <Pre>{`
x-api-key: mcl_your_key
Authorization: Bearer mcl_your_key
`}</Pre>
            <p className="text-gray-700">
              A key acts as you, on your lists only. It can&apos;t sign in to the app, change your profile or create
              more keys. Revoke a key in settings at any time; requests with it fail straight away.
            </p>
          </Section>

          <Section id="errors" title="Errors and limits">
            <p className="text-gray-700">
              Errors come back with a matching status code and a JSON body with a message:
            </p>
            <Pre>{`{ "error": "List not found" }`}</Pre>
            <Fields rows={[
              ['400', 'Bad Request', 'The body isn\'t a JSON object, or a field is missing or invalid.'],
              ['401', 'Unauthorized', 'No key, or the key is invalid, revoked or expired.'],
              ['404', 'Not Found', 'The list or country doesn\'t exist, or isn\'t yours.'],
              ['409', 'Conflict', 'The country is already in the list.'],
              ['429', 'Too Many Requests', <>Over the rate limit. Wait the number of seconds in the <Code>Retry-After</Code> header.</>],
            ]} />
            <p className="text-gray-700">
              Each key can make <strong>100 requests a minute</strong>. To add many countries at once, send them in one
              request when you <a href="#create-list" className="text-blue-600 hover:underline">create the list</a>.
            </p>
          </Section>

          <Section id="objects" title="Objects">
            <h3 className="font-semibold">List</h3>
            <Fields rows={[
              ['id', 'string', 'UUID.'],
              ['user_id', 'string', 'Your user id.'],
              ['name', 'string', 'Name of the list.'],
              ['description', 'string | null', 'Optional description.'],
              ['groups', 'Group[]', 'Groups that countries can be sorted into, e.g. “Visited” and “Want to go”.'],
              ['is_public', 'boolean', 'Anyone with the link can view the list.'],
              ['is_discoverable', 'boolean', 'The list also appears on the public Explore page. Requires is_public.'],
              ['created_at, updated_at', 'string', 'ISO 8601 timestamps in UTC.'],
              ['countries', 'Country[]', <>Only in <a href="#get-list" className="text-blue-600 hover:underline">GET /api/lists/:id</a>.</>],
              ['country_count', 'number', <>Only in <a href="#list-lists" className="text-blue-600 hover:underline">GET /api/lists</a>. Counts countries, not states.</>],
            ]} />

            <h3 className="pt-2 font-semibold">Group</h3>
            <Fields rows={[
              ['id', 'string', 'Any unique string you choose; countries refer to it as group_id.'],
              ['name', 'string', 'Shown in the legend.'],
              ['color', 'string', <>Hex color, e.g. <Code>#22c55e</Code>. Countries in the group are drawn in it.</>],
            ]} />

            <h3 className="pt-2 font-semibold">Country</h3>
            <p className="text-sm text-gray-700">One row of a list: a country, or a US state.</p>
            <Fields rows={[
              ['id', 'string', 'UUID of the row. Use it to update or remove the country.'],
              ['list_id', 'string', 'The list it belongs to.'],
              ['country_code', 'string', <>ISO 3166-1 alpha-2 code, e.g. <Code>FR</Code>.</>],
              ['region_code', 'string | null', <>ISO 3166-2 code for a US state, e.g. <Code>US-TX</Code>. <Code>null</Code> for the country itself.</>],
              ['country_name', 'string', 'Display name. For a state, the state\'s name.'],
              ['notes', 'string | null', 'Your notes.'],
              ['color', 'string | null', 'Hex color for a country outside any group.'],
              ['group_id', 'string | null', 'Id of one of the list\'s groups, or null.'],
              ['created_at, updated_at', 'string', 'ISO 8601 timestamps in UTC.'],
            ]} />
          </Section>

          <Section id="lists" title="Lists">
            <Endpoint id="list-lists" method="GET" path="/api/lists" title="Get all your lists">
              <p>Most recently updated first. Countries aren&apos;t included; each list has a <Code>country_count</Code>.</p>
              <Pre>{`
{ "lists": [ { "id": "5aa682a2-…", "name": "Visited", "country_count": 24, … } ] }
`}</Pre>
            </Endpoint>

            <Endpoint id="create-list" method="POST" path="/api/lists" title="Create a list">
              <Fields rows={[
                ['name', 'string', 'Required, not blank.'],
                ['description', 'string', 'Optional.'],
                ['groups', 'Group[]', 'Optional.'],
                ['countries', 'object[]', <>Optional. Countries to add, with the same fields as <a href="#add-country" className="text-blue-600 hover:underline">adding a country</a>. Invalid entries and duplicates are skipped.</>],
              ]} />
              <Pre>{`
curl -X POST ${BASE_URL}/api/lists \\
  -H "x-api-key: mcl_your_key" \\
  -H "Content-Type: application/json" \\
  -d '{
    "name": "Europe",
    "groups": [{ "id": "visited", "name": "Visited", "color": "#22c55e" }],
    "countries": [
      { "country_code": "FR", "country_name": "France", "group_id": "visited" },
      { "country_code": "IT", "country_name": "Italy", "notes": "Rome, 2024" }
    ]
  }'
`}</Pre>
              <p>Returns <Code>201</Code> with <Code>{'{ "list": List }'}</Code>.</p>
            </Endpoint>

            <Endpoint id="get-list" method="GET" path="/api/lists/:id" title="Get a list with its countries">
              <Pre>{`
{ "list": { "id": "5aa682a2-…", "name": "Europe", …, "countries": [ Country, … ] } }
`}</Pre>
            </Endpoint>

            <Endpoint id="update-list" method="PATCH" path="/api/lists/:id" title="Update a list">
              <p>Send only the fields you want to change.</p>
              <Fields rows={[
                ['name', 'string', 'New name. Can\'t be blank.'],
                ['description', 'string | null', 'New description; empty or null clears it.'],
                ['groups', 'Group[]', 'Replaces all groups.'],
                ['is_public', 'boolean', 'Share by link. Setting it to false also makes the list undiscoverable.'],
                ['is_discoverable', 'boolean', 'Show on the Explore page. The list must be public, or become public in the same request.'],
              ]} />
              <Pre>{`
curl -X PATCH ${BASE_URL}/api/lists/5aa682a2-… \\
  -H "x-api-key: mcl_your_key" \\
  -H "Content-Type: application/json" \\
  -d '{ "is_public": true }'
`}</Pre>
              <p>Returns <Code>{'{ "list": List }'}</Code>.</p>
            </Endpoint>

            <Endpoint id="delete-list" method="DELETE" path="/api/lists/:id" title="Delete a list">
              <p>Deletes the list and all its countries. Returns <Code>{'{ "success": true }'}</Code>.</p>
            </Endpoint>
          </Section>

          <Section id="countries" title="Countries">
            <Endpoint id="list-countries" method="GET" path="/api/lists/:id/countries" title="Get the countries in a list">
              <p>In the order they were added. Returns <Code>{'{ "countries": Country[] }'}</Code>.</p>
            </Endpoint>

            <Endpoint id="add-country" method="POST" path="/api/lists/:id/countries" title="Add a country">
              <Fields rows={[
                ['country_code', 'string', 'Required. ISO 3166-1 alpha-2, e.g. JP.'],
                ['country_name', 'string', 'Required. Display name.'],
                ['region_code', 'string', <>Optional. A US state; see <a href="#regions" className="text-blue-600 hover:underline">US states</a>.</>],
                ['notes', 'string', 'Optional.'],
                ['color', 'string', 'Optional hex color.'],
                ['group_id', 'string', 'Optional id of one of the list\'s groups.'],
              ]} />
              <Pre>{`
curl -X POST ${BASE_URL}/api/lists/5aa682a2-…/countries \\
  -H "x-api-key: mcl_your_key" \\
  -H "Content-Type: application/json" \\
  -d '{ "country_code": "JP", "country_name": "Japan", "notes": "Spring 2027" }'
`}</Pre>
              <p>
                Returns <Code>201</Code> with <Code>{'{ "country": Country }'}</Code>, or <Code>409</Code> if
                the country is already in the list.
              </p>
            </Endpoint>

            <Endpoint id="update-country" method="PATCH" path="/api/lists/:id/countries/:countryId" title="Update a country">
              <p>
                <Code>:countryId</Code> is the row&apos;s <Code>id</Code>, not its country code. Send any of
                <Code>notes</Code>, <Code>color</Code> and <Code>group_id</Code>; <Code>null</Code> or an empty
                string clears a field. Returns <Code>{'{ "country": Country }'}</Code>.
              </p>
            </Endpoint>

            <Endpoint id="remove-country" method="DELETE" path="/api/lists/:id/countries/:countryId" title="Remove a country">
              <p>
                Removing a country also removes its states in the same group. Returns <Code>{'{ "success": true }'}</Code>.
              </p>
            </Endpoint>
          </Section>

          <Section id="regions" title="US states">
            <p className="text-gray-700">
              Lists can hold US states as well as countries. A state is a country row with <Code>country_code</Code>{' '}
              <Code>US</Code> and a <Code>region_code</Code> such as <Code>US-CA</Code> (all 50 states and{' '}
              <Code>US-DC</Code>). The state&apos;s name is filled in for you.
            </p>
            <ul className="list-disc space-y-1 pl-5 text-gray-700">
              <li>Add the United States itself first, in the same group as the state.</li>
              <li>
                Unlike other countries, the US can be in several groups at once, one row per group, and each of those
                rows has its own states.
              </li>
              <li>
                To move the US or a state to another group, remove it and add it again; <Code>PATCH</Code> can&apos;t
                change their <Code>group_id</Code>.
              </li>
            </ul>
            <Pre>{`
# The US in the "visited" group, then Texas in the same group
-d '{ "country_code": "US", "country_name": "United States", "group_id": "visited" }'
-d '{ "country_code": "US", "region_code": "US-TX", "country_name": "Texas", "group_id": "visited" }'
`}</Pre>
          </Section>

          <Section id="public" title="Public lists">
            <p className="text-gray-700">These don&apos;t need a key and work for anyone&apos;s shared lists.</p>
            <Endpoint id="explore" method="GET" path="/api/lists/public?q=" title="Search discoverable lists">
              <p>
                The 50 most recently updated lists on the Explore page. <Code>q</Code> optionally filters by name.
                Each list has <Code>id</Code>, <Code>name</Code>, <Code>description</Code>, <Code>updated_at</Code>,{' '}
                <Code>country_count</Code> and <Code>owner_name</Code>.
              </p>
            </Endpoint>
            <Endpoint id="public-list" method="GET" path="/api/lists/:id/public" title="Get a public list">
              <p>Any list shared by link, with its groups, countries and the owner&apos;s name.</p>
            </Endpoint>
          </Section>
        </main>
      </div>
    </div>
  )
}
