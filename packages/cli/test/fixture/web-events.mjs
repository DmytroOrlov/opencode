// Observe complete SSE records at Web's actual reader. Move only this page's
// wall clock when the selected update reaches it. Gap cases pass every byte
// unchanged. Restart resets the attempt counter after a second handshake.
// Deletion replays an old child before the real creation.
export function observeEvents(mode) {
  const trace = (window.sessionTrace = { events: [], opens: 0, skew: 0, reloaded: [] })
  const now = Date.now
  if (mode === "gap" || mode === "restart") Date.now = () => now() + trace.skew
  function history(event) {
    const { sessionID } = event.data
    const parentID = sessionID.slice(0, -1) + (sessionID.endsWith("0") ? "1" : "0")
    const old = {
      sessionID, assistantMessageID: "msg_stale", attemptID: "evt_stale",
      attemptSequence: 500, phase: "start", generationState: "awaiting-output", measurements: [],
    }
    const prefill = { metric: "prefill-progress", processed: 96, total: 100, source: "provider-native", approximate: false }
    const prior = [
      ["session.created", { ...event.data, parentID }],
      ["session.telemetry", old],
      ["session.telemetry", { ...old, phase: "prefill", measurements: [prefill] }],
      ["session.deleted", { sessionID: parentID }],
    ]
    trace.child = sessionID
    return prior.map(([type, data], i) =>
      "data: " + JSON.stringify({ ...event, id: event.id.slice(0, -4) + "old" + i, type, data }) + "\n\n",
    ).join("")
  }
  const fetch = window.fetch
  window.fetch = async (...args) => {
    const request = args[0]
    const path = new URL(request.url ?? request, location.href).pathname
    if (trace.skew) trace.reloaded.push(path)
    if (path !== "/api/event") return fetch.apply(window, args)
    const connection = ++trace.opens
    const response = await fetch.apply(window, args)
    const create = response.body.getReader.bind(response.body)
    response.body.getReader = (...args) => {
      const reader = create(...args)
      if (mode === "restart" && connection === 1) window.closeSessionStream = () => reader.cancel()
      const read = reader.read.bind(reader)
      const decoder = new TextDecoder()
      let partial = ""
      reader.read = async () => {
        let chunk = await read()
        if (chunk.done) return chunk
        if ((mode === "deletion" && !trace.child) || (mode === "restart" && connection === 2)) {
          // Buffer through a record boundary so a split JSON line is never
          // mistaken for the point at which to insert the earlier events.
          let text = new TextDecoder().decode(chunk.value)
          while (!text.endsWith("\n\n")) {
            const next = await read()
            if (next.done) throw Error("Incomplete session stream")
            const joined = new Uint8Array(chunk.value.length + next.value.length)
            joined.set(chunk.value)
            joined.set(next.value, chunk.value.length)
            chunk = { value: joined, done: false }
            text = new TextDecoder().decode(joined)
          }
          if (mode === "restart") {
            // The reader really reconnects. Simulate only the process-local sequence reset
            // on the new stream, and let the wall jump coincide with its first handshake.
            const lines = text.split("\n").map((line) => {
              if (!line.startsWith("data:")) return line
              const event = JSON.parse(line.slice(5))
              if (event.type === "server.connected") trace.skew = 15_000
              if (event.type !== "session.telemetry") return line
              event.data.attemptSequence = 1
              return "data: " + JSON.stringify(event)
            })
            chunk = { value: new TextEncoder().encode(lines.join("\n")), done: false }
          } else {
            for (const line of text.split("\n")) {
              if (!line.startsWith("data:")) continue
              const event = JSON.parse(line.slice(5))
              if (event.type !== "session.created") continue
              chunk = { value: new TextEncoder().encode(history(event) + text), done: false }
              break
            }
          }
        }
        const lines = (partial + decoder.decode(chunk.value, { stream: true })).split("\n")
        partial = lines.pop()
        for (const line of lines) {
          if (!line.startsWith("data:") || !line.includes("session.telemetry")) continue
          const event = JSON.parse(line.slice(5))
          if (event.type !== "session.telemetry") continue
          const data = event.data
          if (trace.arm === data.phase && data.attemptID === trace.attempt && !trace.skew) {
            trace.skew = 15_000
            trace.gap = trace.events.length
          }
          trace.events.push(data)
        }
        return chunk
      }
      return reader
    }
    return response
  }
}
