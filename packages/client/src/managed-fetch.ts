// A managed SDK can outlive its server decision. Cancellation cuts off the
// network read. Check the token too, since some transports buffer the entire
// response or ignore the supplied signal.
export function managedFetch(fetch: typeof globalThis.fetch, authority: AbortSignal): typeof globalThis.fetch {
  return (async (input, init) => {
    authority.throwIfAborted()
    const caller = init?.signal ?? (input instanceof Request ? input.signal : undefined)
    const signal = caller ? AbortSignal.any([authority, caller]) : authority
    try {
      const response = await fetch(input, { ...init, signal })
      if (authority.aborted) {
        void response.body?.cancel(authority.reason).catch(() => {})
        throw authority.reason
      }
      return response.body ? guardBody(response, authority) : response
    } catch (cause) {
      authority.throwIfAborted()
      throw cause
    }
  }) as typeof globalThis.fetch
}

function guardBody(response: ReturnType<Response["clone"]>, authority: AbortSignal): Response {
  // No prefetch. Bytes already queued by the transport still have to pass
  // admission at the next read, including reads through a retained clone.
  const open = () => response.body!.getReader()
  let reader: ReturnType<typeof open> | undefined
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const active = (reader ??= open())
      const abort = () => {
        controller.error(authority.reason)
        void active.cancel(authority.reason).catch(() => {})
      }
      if (authority.aborted) return abort()
      authority.addEventListener("abort", abort, { once: true })
      try {
        const chunk = await active.read()
        if (authority.aborted) return
        if (chunk.done) controller.close()
        else controller.enqueue(chunk.value)
      } finally {
        authority.removeEventListener("abort", abort)
      }
    },
    cancel(reason) {
      return reader ? reader.cancel(reason) : response.body!.cancel(reason)
    },
  }, { highWaterMark: 0 })

  const guarded = new Response(body, response)
  // The Response constructor copies headers and status only. Clone the
  // transport before wrapping so neither tee can retain unguarded bytes.
  return Object.defineProperties(guarded, {
    url: { value: response.url },
    redirected: { value: response.redirected },
    type: { value: response.type },
    clone: {
      value() {
        if (guarded.bodyUsed || body.locked) throw new TypeError("Body already used")
        return guardBody(response.clone(), authority)
      },
    },
  })
}
