import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"

async function buildNodeFixtureFile(prefix: string, entrypoint: string, naming: string) {
  const directory = await mkdtemp(path.join(tmpdir(), prefix))
  try {
    const result = await Bun.build({
      entrypoints: [entrypoint],
      target: "node",
      format: "esm",
      outdir: directory,
      naming,
      throw: false,
      plugins: [
        {
          name: "jsonc-parser-esm",
          setup(build) {
            build.onResolve({ filter: /^jsonc-parser$/ }, () => ({
              path: Bun.resolveSync("jsonc-parser/lib/esm/main.js", import.meta.dirname),
            }))
          },
        },
      ],
    })
    if (!result.success || !result.outputs[0]) {
      for (const log of result.logs) console.error(log)
      throw new Error("Failed to build the Node source fixture")
    }
    return {
      file: result.outputs[0].path,
      dispose: () => rm(directory, { recursive: true, force: true }),
    }
  } catch (error) {
    await rm(directory, { recursive: true, force: true })
    throw error
  }
}

function buildNodeFixture(prefix: string, source: string, naming: string) {
  return buildNodeFixtureFile(prefix, path.join(import.meta.dirname, source), naming)
}

export function buildNodeBootstrapObservation() {
  return buildNodeFixture("opencode-node-tls-bootstrap-", "bootstrap-observation.ts", "bootstrap-observation.mjs")
}

export function buildNodeSelfCommandObservation() {
  return buildNodeFixture("opencode-node-self-command-", "self-command-probe.ts", "self-command-observation.mjs")
}

export function buildNodeManagedAcquisition() {
  return buildNodeFixture(
    "opencode-node-managed-acquisition-",
    "node-managed-acquisition.ts",
    "managed-acquisition.mjs",
  )
}

export async function buildNodeInferenceProbe() {
  const probe = await buildNodeFixture("opencode-node-tls-inference-", "inference-probe.ts", "inference-probe.mjs")
  try {
    const driver = await buildNodeFixtureFile(
      "opencode-node-tls-inference-driver-",
      path.join(import.meta.dirname, "../../../../core/test/fixture/tls-ca-inference.ts"),
      "tls-ca-inference.mjs",
    )
    return {
      file: probe.file,
      driver: driver.file,
      dispose: () => Promise.all([probe.dispose(), driver.dispose()]),
    }
  } catch (error) {
    await probe.dispose()
    throw error
  }
}

export async function buildNodeNpmProbe() {
  const probe = await buildNodeFixture("opencode-node-tls-npm-", "npm-probe.ts", "npm-probe.mjs")
  try {
    const driver = await buildNodeFixtureFile(
      "opencode-node-tls-npm-driver-",
      path.join(import.meta.dirname, "../../../../core/test/fixture/tls-ca-npm.ts"),
      "tls-ca-npm.mjs",
    )
    return {
      file: probe.file,
      driver: driver.file,
      dispose: () => Promise.all([probe.dispose(), driver.dispose()]),
    }
  } catch (error) {
    await probe.dispose()
    throw error
  }
}
