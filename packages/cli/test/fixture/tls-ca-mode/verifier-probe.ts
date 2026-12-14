import tls from "node:tls"
import {
  getVerifiedTlsCaMode,
  getVerifiedTlsCaModeIfAvailable,
  verifyTlsCaMode,
  type TlsCaMode,
} from "@opencode/util/tls-ca"

type Scenario = {
  readonly mode: TlsCaMode
  readonly bundled?: string[]
  readonly system?: string[]
  readonly extra?: string[]
  readonly default?: string[]
  readonly missingAccessor?: boolean
}

const scenarios: Record<string, Scenario> = {
  "empty-bundled": { mode: "bundled", bundled: [], system: [], extra: [], default: [] },
  "empty-default": { mode: "bundled", bundled: ["BUNDLED"], system: [], extra: [], default: [] },
  "bundled-system-root": {
    mode: "bundled",
    bundled: ["BUNDLED"],
    system: ["SYSTEM"],
    extra: [],
    default: ["BUNDLED", "SYSTEM"],
  },
  "bundled-extra": {
    mode: "bundled",
    bundled: ["BUNDLED"],
    system: [],
    extra: ["EXTRA"],
    default: ["BUNDLED"],
  },
  "ambient-certificate": {
    mode: "bundled",
    bundled: ["BUNDLED"],
    system: [],
    extra: [],
    default: ["BUNDLED"],
  },
  "system-missing": {
    mode: "system",
    bundled: ["BUNDLED"],
    system: ["SYSTEM"],
    extra: [],
    default: ["BUNDLED"],
  },
  "system-unexpected": {
    mode: "system",
    bundled: ["BUNDLED"],
    system: ["SYSTEM"],
    extra: [],
    default: ["BUNDLED", "SYSTEM", "UNEXPECTED"],
  },
  "system-discarded-extra": {
    mode: "system",
    bundled: ["BUNDLED"],
    system: ["SYSTEM"],
    extra: [],
    default: ["BUNDLED", "SYSTEM"],
  },
  "system-unreflected-ssl-cert-file": {
    mode: "system",
    bundled: ["BUNDLED"],
    system: ["SYSTEM"],
    extra: [],
    default: ["BUNDLED", "SYSTEM"],
  },
  "system-unreflected-ssl-cert-dir": {
    mode: "system",
    bundled: ["BUNDLED"],
    system: ["SYSTEM"],
    extra: [],
    default: ["BUNDLED", "SYSTEM"],
  },
  "system-explicit-extra-with-ssl": {
    mode: "system",
    bundled: ["BUNDLED"],
    system: ["SYSTEM"],
    extra: ["EXTRA"],
    default: ["BUNDLED", "SYSTEM", "EXTRA"],
  },
  "success-bundled": {
    mode: "bundled",
    bundled: ["BUNDLED"],
    system: ["SYSTEM"],
    extra: [],
    default: ["BUNDLED"],
  },
  "success-system": {
    mode: "system",
    bundled: ["BUNDLED"],
    system: ["SYSTEM"],
    extra: ["EXTRA"],
    default: ["BUNDLED", "SYSTEM", "EXTRA"],
  },
  disabled: { mode: "bundled" },
  missing: { mode: "bundled", missingAccessor: true },
}

const name = process.argv[2]

function strictStillThrows() {
  try {
    getVerifiedTlsCaMode()
    return false
  } catch {
    return true
  }
}

function strictValue() {
  try {
    return getVerifiedTlsCaMode()
  } catch {
    return "throws"
  }
}

type TrustState = {
  bundled: string[]
  system: string[]
  extra: string[]
  default: string[]
}

type Control = {
  state: TrustState
  getterCalls: number
  setterCalls: number
  setterInputs: string[][]
  apply: "full" | "partial"
}

function instrument(state: TrustState): Control {
  const control: Control = { state, getterCalls: 0, setterCalls: 0, setterInputs: [], apply: "full" }

  Object.defineProperty(tls, "getCACertificates", {
    configurable: true,
    value: (type: "default" | "bundled" | "system" | "extra") => {
      control.getterCalls++
      return control.state[type] ?? []
    },
  })
  Object.defineProperty(tls, "setDefaultCACertificates", {
    configurable: true,
    value: (values: readonly string[]) => {
      const requested = [...values]
      control.setterCalls++
      control.setterInputs.push(requested)
      control.state.default = control.apply === "partial" ? requested.slice(0, 2) : requested
    },
  })

  return control
}

function removeAccessor() {
  Object.defineProperty(tls, "getCACertificates", { configurable: true, value: undefined })
}

function attempt(control: Control, label: string, run: () => unknown) {
  const getters = control.getterCalls
  const setters = control.setterCalls
  try {
    const selected = run()
    return {
      label,
      ok: true,
      selected,
      optional: getVerifiedTlsCaModeIfAvailable() ?? null,
      strict: strictValue(),
      getterCalls: control.getterCalls - getters,
      setterCalls: control.setterCalls - setters,
    }
  } catch (error) {
    return {
      label,
      ok: false,
      message: error instanceof Error ? error.message : String(error),
      optional: getVerifiedTlsCaModeIfAvailable() ?? null,
      strictThrows: strictStillThrows(),
      getterCalls: control.getterCalls - getters,
      setterCalls: control.setterCalls - setters,
    }
  }
}

function verifyUnknown(value: unknown) {
  // The verifier is a runtime boundary for untyped callers. The production
  // signature intentionally remains limited to supported modes.
  return (verifyTlsCaMode as (mode: unknown) => unknown)(value)
}

function runSequence(name: string) {
  const state: TrustState = { bundled: ["BUNDLED"], system: ["SYSTEM"], extra: [], default: ["BUNDLED"] }
  const control = instrument(state)
  const attempts: unknown[] = []
  let partialPackaged:
    | {
        readonly before: string[]
        readonly intended: string[]
        readonly actual: string[]
        readonly afterFailure: string[]
        readonly setterCalls: number
      }
    | undefined

  if (name === "sequence-invalid") {
    for (const [label, value] of [
      ["string", "openssl"],
      ["number", 1],
      ["null", null],
      ["undefined", undefined],
    ] as const)
      attempts.push(attempt(control, label, () => verifyUnknown(value)))
  } else if (name === "sequence-invalid-after-success") {
    attempts.push(attempt(control, "success", () => verifyUnknown("bundled")))
    attempts.push(attempt(control, "invalid", () => verifyUnknown("openssl")))
  } else if (name === "sequence-disabled") {
    attempts.push(attempt(control, "success", () => verifyUnknown("bundled")))
    process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0"
    attempts.push(attempt(control, "disabled", () => verifyUnknown("bundled")))
    delete process.env.NODE_TLS_REJECT_UNAUTHORIZED
  } else if (name === "sequence-missing") {
    attempts.push(attempt(control, "success", () => verifyUnknown("bundled")))
    removeAccessor()
    attempts.push(attempt(control, "missing", () => verifyUnknown("bundled")))
  } else if (name === "sequence-mismatch") {
    attempts.push(attempt(control, "success", () => verifyUnknown("bundled")))
    control.state.default = ["BUNDLED", "UNEXPECTED"]
    attempts.push(attempt(control, "mismatch", () => verifyUnknown("bundled")))
  } else if (name === "sequence-partial-packaged") {
    process.argv[1] = "/$bunfs/root/opencode"
    attempts.push(attempt(control, "success", () => verifyUnknown("bundled")))
    const before = [...control.state.default]
    control.state.extra = ["EXTRA"]
    control.apply = "partial"
    const intended = [...control.state.bundled, ...control.state.system, ...control.state.extra]
    attempts.push(attempt(control, "partial", () => verifyUnknown("system")))
    const actual = [...control.state.default]
    partialPackaged = {
      before,
      intended,
      actual,
      afterFailure: [...control.state.default],
      setterCalls: control.setterCalls,
    }
  } else if (name === "sequence-reverify") {
    attempts.push(attempt(control, "success", () => verifyUnknown("bundled")))
    attempts.push(attempt(control, "invalid", () => verifyUnknown("openssl")))
    attempts.push(attempt(control, "reverify", () => verifyUnknown("bundled")))
  } else {
    return false
  }

  console.log(
    `VERIFIER_EVIDENCE ${JSON.stringify({
      scenario: name,
      sequence: true,
      attempts,
      optional: getVerifiedTlsCaModeIfAvailable() ?? null,
      strict: strictValue(),
      strictThrows: strictStillThrows(),
      getterCalls: control.getterCalls,
      setterCalls: control.setterCalls,
      setterInputs: control.setterInputs,
      defaults: control.state.default,
      partialPackaged,
    })}`,
  )
  return true
}

if (!runSequence(name)) {
  const scenario = scenarios[name]
  if (!scenario) throw new Error(`Unknown verifier scenario: ${name}`)

  if (scenario.missingAccessor) {
    removeAccessor()
  } else {
    Object.defineProperty(tls, "getCACertificates", {
      configurable: true,
      value: (type: "default" | "bundled" | "system" | "extra") => scenario[type] ?? [],
    })
  }

  try {
    const selected = verifyTlsCaMode(scenario.mode)
    console.log(
      `VERIFIER_EVIDENCE ${JSON.stringify({
        scenario: name,
        ok: true,
        selected,
        optional: getVerifiedTlsCaModeIfAvailable(),
        strict: getVerifiedTlsCaMode(),
      })}`,
    )
  } catch (error) {
    console.log(
      `VERIFIER_EVIDENCE ${JSON.stringify({
        scenario: name,
        ok: false,
        message: error instanceof Error ? error.message : String(error),
        optional: getVerifiedTlsCaModeIfAvailable() ?? null,
        strictThrows: strictStillThrows(),
      })}`,
    )
  }
}
