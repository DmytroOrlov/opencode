import { readFile, rm } from "node:fs/promises"
import type { DiscoverOptions, Endpoint, Info, EnsureOptions, StopOptions } from "../service.js"
import { contenderPool, spawnServiceContender } from "../service-contender.js"
import { defaultEnsureTiming, ensureTiming, type EnsureTiming } from "../service-timing.js"
import { matchesVersion } from "../service-version.js"
import { PtyHandoff } from "../pty-handoff.js"
import {
  decide,
  fallback,
  headers,
  interpretCompletedProbe,
  ownerAbsent,
  probeResult,
  same,
  sameObservedRegistration,
  sameOwner,
  type LocalService,
} from "../service-probe.js"

export * from "../service.js"
export { fallback, headers }

// Find, start, and stop the local opencode background service.
//
// The registration file is the complete discovery contract. This module is
// intentionally implemented with Node APIs so Promise clients do not need
// Effect or @effect/platform-node at runtime.

/** Discover a healthy, compatible local service without starting one. */
export async function discover(options: DiscoverOptions = {}) {
  // A probe awaits the network. If the registration changes while it is pending, the answer belongs to
  // a superseded owner and cannot grant authority or decide the replacement's policy. Re-observe until
  // the checked registration is still current; churn without a stable owner is an unproven absence.
  for (let attempt = 0; attempt < 4; attempt++) {
    const registration = await registered(options.file, undefined, options.requiredTlsCaMode)
    if (registration.info === undefined) return undefined
    const current = await read(options.file)
    if (current === undefined) return undefined
    const interpreted = interpretCompletedProbe(registration, current, options.requiredTlsCaMode)
    if (interpreted._tag === "stale") continue
    if (interpreted._tag === "refused") throw interpreted.error
    const found = interpreted.registration.service
    if (found?.state !== "ready") return undefined
    if (!found.compatible) return undefined
    if (!matchesVersion(found.version, options)) return undefined
    return found.endpoint
  }
  if (options.requiredTlsCaMode !== undefined)
    throw new Error("Could not establish a stable authenticated background service registration")
  return undefined
}

/** Ensure a healthy, compatible local service is running. */
export async function ensure(options: EnsureOptions = {}): Promise<Endpoint> {
  const timing = ensureTiming(options)
  const deadline = Date.now() + timing.promiseTimeout
  const pool = contenderPool(timing)
  let timeouts: { readonly info: Info; readonly count: number } | undefined
  let announced = false

  const announce = (reason: "missing" | "version-mismatch", previousVersion?: string) => {
    if (announced) return
    announced = true
    options.onStart?.(reason, previousVersion)
  }
  const spawnContender = async (expected: Info | undefined) => {
    const [command, ...args] = options.command ?? ["opencode", "serve", "--service"]
    if (command === undefined) throw new Error("Missing service command")
    try {
      const env = await PtyHandoff.environment(options.file ?? fallback(), options.env)
      // Preparation awaits file work. Only the registration observed before it may authorize a
      // spawn; a successor's absence or owner cannot inherit the old recruitment decision.
      const current = await read(options.file)
      if (!sameObservedRegistration(current, expected)) {
        timeouts = undefined
        return
      }
      return spawnServiceContender(command, args, env)
    } catch (cause) {
      throw new Error("Failed to start server", { cause })
    }
  }

  const replace = async (service: LocalService, pty: "handoff" | "clear") => {
    const current = await read(options.file)
    if (current === undefined || !sameOwner(current, service.info)) return false
    announce("version-mismatch", service.version)
    if (service.state !== "ready")
      console.warn("Background service is not ready; replacement cannot preserve persistent terminals")
    return stopOwned(options.file ?? fallback(), service.info, pty, timing, true).catch(() => false)
  }

  const recover = async (info: Info) => {
    const current = await read(options.file)
    if (current === undefined || !sameOwner(current, info)) return false
    await PtyHandoff.clear(options.file ?? fallback())
    return terminate(info, options, timing, true)
  }

  try {
    while (true) {
      if (Date.now() >= deadline)
        throw pool.failure() ?? new Error("Timed out waiting for the background service to start")
      const registration = await registered(options.file, timing.requestTimeout, options.requiredTlsCaMode)
      // The probe awaited the network. A changed registration or credential means this observation
      // belongs to a superseded owner and cannot drive policy, recruitment, timeout recovery or handoff.
      const current = await read(options.file)
      const interpreted = interpretCompletedProbe(registration, current, options.requiredTlsCaMode)
      if (interpreted._tag === "stale") {
        timeouts = undefined
        await delay(timing.pollInterval)
        continue
      }
      if (interpreted._tag === "refused") throw interpreted.error
      if (registration.timedOut && registration.info !== undefined) {
        timeouts = {
          info: registration.info,
          count: timeouts !== undefined && sameOwner(timeouts.info, registration.info) ? timeouts.count + 1 : 1,
        }
        if (timeouts.count >= 3) {
          announce("missing")
          console.warn("Background service is unresponsive; recovery cannot preserve persistent terminals")
          const recovered = await recover(registration.info)
          timeouts = undefined
          // A failed or superseded recovery cannot authorize recruitment from the old observation.
          if (!recovered) {
            await delay(timing.pollInterval)
            continue
          }
          pool.evict(registration.info.pid)
          pool.recruitNow()
        }
      } else timeouts = undefined

      if (registration.service !== undefined) {
        pool.serviceAnswered()
        const service = registration.service
        const decision = decide(service, options)
        if (decision._tag === "fail") throw decision.error
        if (decision._tag === "reuse") {
          await PtyHandoff.complete(options.file ?? fallback(), service.info)
          // The handoff awaited file work; only the same authenticated owner may now receive authority.
          const current = await read(options.file)
          if (current !== undefined && sameOwner(current, service.info)) return service.endpoint
          continue
        }
        if (decision._tag === "replace") {
          if (await replace(service, decision.pty)) pool.evict(service.info.pid)
        }
      } else {
        const failed = pool.reap()
        if (failed !== undefined) throw failed
        if (pool.shouldRecruit(registration.info !== undefined)) {
          announce("missing")
          const contender = await spawnContender(registration.info)
          if (contender !== undefined) pool.add(contender)
        }
      }
      await delay(timing.pollInterval)
    }
  } finally {
    pool.releaseAll()
  }
}

async function stopOwned(
  file: string,
  info: Info | undefined,
  pty: StopOptions["pty"],
  timing: EnsureTiming,
  ownerQualified = false,
) {
  // Terminal handoff is best-effort; it must never keep the old service running.
  await (
    pty === "handoff" && info !== undefined
      ? PtyHandoff.prepare(file, info, defaultEnsureTiming.requestTimeout)
      : PtyHandoff.clear(file)
  ).catch((cause: unknown) => console.warn("Failed to prepare persistent terminals for replacement", cause))
  if (ownerQualified && info !== undefined) {
    const current = await read(file)
    if (current === undefined || !sameOwner(current, info)) return false
  }
  if (info === undefined) return true
  return terminate(info, { file }, timing, ownerQualified)
}

/** Stop the registered local service. */
export async function stop(options: StopOptions = {}) {
  const info = await read(options.file)
  await stopOwned(options.file ?? fallback(), info, options.pty, ensureTiming(options))
}

async function read(file?: string) {
  const text = await readFile(file ?? fallback(), "utf8").catch(() => undefined)
  if (text === undefined) return undefined
  try {
    return JSON.parse(text) as Info
  } catch {
    return undefined
  }
}

async function registered(file?: string, timeout?: number, requiredTlsCaMode?: DiscoverOptions["requiredTlsCaMode"]) {
  const info = await read(file)
  if (info === undefined) return { info: undefined, service: undefined, timedOut: false, observed: false }
  // A registration whose owner process is gone is genuine absence for required-policy work. Keep the
  // policy-neutral probe path unchanged when no requirement is imposed.
  if (requiredTlsCaMode !== undefined && ownerAbsent(info.pid))
    return { info, service: undefined, timedOut: false, observed: false }
  return { info, ...(await probeResult(info, timeout, requiredTlsCaMode)) }
}

function signal(pid: number, name: NodeJS.Signals) {
  try {
    process.kill(pid, name)
  } catch {}
}

function stopped(pid: number) {
  try {
    process.kill(pid, 0)
    return false
  } catch {
    return true
  }
}

async function waitUntilStopped(pid: number, timing: EnsureTiming) {
  for (let attempt = 0; attempt <= timing.stopPollAttempts; attempt++) {
    if (stopped(pid)) return true
    if (attempt < timing.stopPollAttempts) await delay(timing.stopPollInterval)
  }
  return false
}

async function terminate(
  info: Info,
  options: { readonly file?: string },
  timing: EnsureTiming,
  ownerQualified = false,
) {
  const matches = ownerQualified ? sameOwner : same
  const current = await read(options.file)
  if (current === undefined || !matches(current, info)) return false
  signal(info.pid, "SIGTERM")
  // The registration can disappear or change hands before this process exits. Only the PID we
  // signalled can tell us whether it has stopped, so escalate based on that process.
  if (!(await waitUntilStopped(info.pid, timing))) {
    signal(info.pid, "SIGKILL")
    if (!(await waitUntilStopped(info.pid, timing))) throw new Error(`Server process ${info.pid} is still running`)
  }
  const latest = await read(options.file)
  // Termination succeeded even if another owner now owns the registration.
  if (latest === undefined || !matches(latest, info)) return true
  await rm(options.file ?? fallback(), { force: true })
  return true
}

function delay(milliseconds: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, milliseconds))
}

/** Promise-based local service lifecycle operations. */
export const Service = { discover, ensure, stop, headers }
