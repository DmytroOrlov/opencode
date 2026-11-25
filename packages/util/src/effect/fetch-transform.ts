import { Context } from "effect"

/** The platform fetch shape, independent of a runtime's `typeof fetch` extensions. */
export type Fetch = (input: Request | string | URL, init?: RequestInit) => Promise<Response>

/**
 * Request-local transformation of the already-selected platform fetch. The default is identity.
 *
 * The configured HTTP client and certificate-capable sender apply this immediately before providing
 * `FetchHttpClient.Fetch`, so a caller cannot replace an outer transport owner but can still gate the actual
 * selected function. Independent recursive requests start with the identity transform.
 */
export const CurrentFetchTransform = Context.Reference<(fetch: Fetch) => Fetch>("@opencode/Platform/FetchTransform", {
  defaultValue: () => (fetch) => fetch,
})
