# RTK Query & API Definition Standard Operating Procedure (SOP)

This document establishes the mandatory standards for API definitions and Redux Toolkit Query (RTK Query) integration across the `AI-Job-Hunt-Agent` dashboard codebase. All future API endpoints, state management hooks, and UI data-fetching logic MUST strictly follow these rules.

---

## 1. Core Architectural Rules

1. **Zero Client Direct `fetch()`**: All client-side HTTP requests in React components and page routes MUST use RTK Query hooks injected into `baseApi`. Direct `fetch()` in React components is strictly forbidden.
2. **Server-Side Exemption**: Next.js App Router server handlers (`src/app/api/**`) executing Node.js server-to-server operations (e.g., calling Ollama, Telegram, Google API) retain standard Node `fetch()`.
3. **Streaming Exemption**: Custom line-by-line response reader streams (`Response.body.getReader()`) for real-time prompt generation remain custom stream fetches.
4. **Single Source of Truth**: All API endpoints inject into the global [`baseApi`](file:///e:/Personal%20Projects/AI-Job-Hunt-Agent/dashboard/src/lib/store/api/baseApi.ts).

---

## 2. Base API Architecture (`baseApi.ts`)

**File Path**: `dashboard/src/lib/store/api/baseApi.ts`

### Standards:
- **Base URL**: `/api`
- **Authentication**: Automatically attach `Authorization: Bearer <token>` from Redux state or `localStorage`.
- **Mutex Re-Authentication**: Use `async-mutex` inside `baseQueryWithReauth` to prevent token refresh race conditions when receiving `401 Unauthorized`.
- **Registered Tag Types**:
  ```ts
  tagTypes: [
    'User',
    'Jobs',
    'HRContacts',
    'Activities',
    'Portals',
    'EmailConfig',
    'JdHistory',
    'Offers'
  ]
  ```

---

## 3. Domain API Slice Definition Standard

**File Path Pattern**: `dashboard/src/lib/store/api/<sliceName>Api.ts`

### Mandatory Code Structure:
1. **Types First**: Define explicit TypeScript interfaces for request bodies, response shapes, and query params.
2. **`baseApi.injectEndpoints`**: Inject domain endpoints into `baseApi`.
3. **Cache Tag Management**:
   - Queries MUST declare `providesTags`.
   - Mutations MUST declare `invalidatesTags` to auto-trigger background cache re-fetching for dependent components.
4. **Hook Exports**: Always export auto-generated hooks at the bottom.

### Standard Template:
```typescript
import { baseApi } from './baseApi';

// 1. TypeScript Interfaces
export interface MyResourceItem {
  _id: string;
  name: string;
  status: string;
  [key: string]: any;
}

export interface MyResourceResponse {
  items: MyResourceItem[];
  total: number;
}

// 2. Inject Endpoints
export const myResourceApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    // GET Query
    getMyResources: builder.query<MyResourceResponse, { search?: string } | void>({
      query: (params) => {
        const qStr = params?.search ? `?search=${encodeURIComponent(params.search)}` : '';
        return `/my-resources${qStr}`;
      },
      providesTags: ['Jobs'],
    }),

    // POST Mutation
    updateMyResource: builder.mutation<
      { success: boolean; message: string },
      { id: string; name: string }
    >({
      query: (body) => ({
        url: '/my-resources',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Jobs', 'Activities'],
    }),
  }),
});

// 3. Export Hooks
export const {
  useGetMyResourcesQuery,
  useLazyGetMyResourcesQuery,
  useUpdateMyResourceMutation,
} = myResourceApi;
```

---

## 4. Optimistic UI Updates Standard (`onQueryStarted`)

For high-frequency user actions (e.g. deleting a record, blacklisting a company, toggling status), use `onQueryStarted` to optimistically mutate the cache before the server responds.

### Standard Optimistic Mutation Pattern:
```typescript
deleteItem: builder.mutation<{ success: boolean }, { id: string }>({
  query: ({ id }) => ({
    url: `/my-resources?id=${encodeURIComponent(id)}`,
    method: 'DELETE',
  }),
  async onQueryStarted({ id }, { dispatch, queryFulfilled }) {
    // 1. Instantly update RTK Query cache
    const patchResult = dispatch(
      myResourceApi.util.updateQueryData('getMyResources', undefined, (draft) => {
        if (draft && Array.isArray(draft.items)) {
          draft.items = draft.items.filter((item) => item._id !== id);
          draft.total = Math.max(0, draft.total - 1);
        }
      })
    );
    try {
      // 2. Wait for network response
      await queryFulfilled;
    } catch {
      // 3. Rollback cache to previous state if HTTP request fails
      patchResult.undo();
    }
  },
  invalidatesTags: ['Jobs', 'Activities'],
})
```

---

## 5. Real-Time SSE Streaming Standard (`onCacheEntryAdded`)

For live logs and real-time execution monitoring (e.g. background AI pipeline, stealth scraper engine), use **Server-Sent Events (SSE)**.

### A. Next.js SSE Route Standard (`src/app/api/<feature>/events/route.ts`)
```typescript
import { NextRequest } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      // Stream data chunk: data: JSON.stringify(payload)\n\n
      const interval = setInterval(() => {
        try {
          const currentData = fetchCurrentState();
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(currentData)}\n\n`));
        } catch {
          // Closed
        }
      }, 1000);

      req.signal.addEventListener('abort', () => {
        clearInterval(interval);
        try { controller.close(); } catch {}
      });
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
    },
  });
}
```

### B. RTK Query SSE Integration Standard
```typescript
getStatusStream: builder.query<StatusResponse, void>({
  query: () => '/feature/status',
  providesTags: ['Activities'],
  async onCacheEntryAdded(arg, { updateCachedData, cacheDataLoaded, cacheEntryRemoved }) {
    if (typeof window === 'undefined') return;
    let eventSource: EventSource | null = null;
    try {
      await cacheDataLoaded;
      eventSource = new EventSource('/api/feature/events');
      eventSource.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          updateCachedData((draft) => {
            if (data.status) draft.status = data.status;
            if (data.logs !== undefined) draft.logs = data.logs;
          });
        } catch (err) {
          console.error('Error parsing SSE event:', err);
        }
      };
    } catch {}
    await cacheEntryRemoved;
    if (eventSource) eventSource.close();
  },
})
```
> **CRITICAL**: Components consuming SSE-backed query hooks MUST NOT pass `pollingInterval`, ensuring zero duplicate HTTP GET requests.

---

## 6. React Component Consumption Guidelines

In React components (`src/components/ui/*.tsx` or `src/app/(dashboard)/**/page.tsx`):
1. **Hook Import**: Import hooks from `@/lib/store/api/<sliceName>Api`.
2. **Query Usage**:
   ```typescript
   const { data, isLoading, isFetching, refetch } = useGetMyResourcesQuery({ search: term });
   ```
3. **Mutation Usage & Toast Error Handling**:
   ```typescript
   const [updateResource, { isLoading: isSaving }] = useUpdateMyResourceMutation();

   const handleSave = async () => {
     try {
       await updateResource({ id, name }).unwrap();
       toast.success("Updated successfully!");
     } catch (err: any) {
       toast.error(err?.data?.error || err?.message || "Update failed");
     }
   };
   ```

---

## 7. Verification Checklist for New API Additions

- [ ] New endpoints inject into `baseApi.ts`.
- [ ] TypeScript interfaces are defined for requests and responses.
- [ ] Queries declare `providesTags` and mutations declare `invalidatesTags`.
- [ ] High-frequency mutations implement `onQueryStarted` optimistic cache updates.
- [ ] Real-time progress endpoints use SSE with `onCacheEntryAdded` instead of polling loops.
- [ ] `npm run build` compiles with **0 TypeScript errors**.
