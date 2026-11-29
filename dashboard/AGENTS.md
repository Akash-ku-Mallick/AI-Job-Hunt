<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

## Strict Data Fetching & Auth Rule (RTK Query Only)

- **NEVER use raw `fetch()` in client components, hooks, contexts, or pages** (`dashboard/src/components/**`, `dashboard/src/app/(dashboard)/**`, `dashboard/src/app/admin/**`, or any client module outside `src/lib/store/`). ESLint enforces this via `no-restricted-globals`.
- **ALWAYS inject endpoints into `baseApi`** (`dashboard/src/lib/store/api/baseApi.ts`) under `dashboard/src/lib/store/api/*Api.ts` and call the generated `use*Query` / `useLazy*Query` / `use*Mutation` hooks in UI components.
  - Why: `baseApi` attaches `Authorization: Bearer <accessToken>` from Redux/`localStorage`, serializes concurrent `401` token refreshes through `baseQueryWithReauth` (`/api/auth/refresh`), and keeps views synchronized via RTK `tagTypes`. Raw `fetch()` omits Bearer auth and triggers `401 Unauthorized` on protected routes.
- **NDJSON / `ReadableStream` Exception**: Only when consuming an incremental streaming endpoint via `resp.body.getReader()`, use `authorizedStreamPost()` from `@/lib/store/api/streamClient` (which mirrors `baseApi` Bearer token injection and `401` refresh).
- **Avoid `setState` inside `useEffect`**: Derive initial selections via `useMemo` and read query data directly from RTK Query hooks so `react-hooks/set-state-in-effect` never fires.

