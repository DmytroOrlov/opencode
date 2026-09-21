import fs from "node:fs/promises"
import path from "node:path"
import { Npm } from "@opencode/util/npm"

const writePackage = (dir: string, pkg: Record<string, unknown>) =>
  Bun.write(
    path.join(dir, "package.json"),
    JSON.stringify({
      version: "1.0.0",
      ...pkg,
    }),
  )

export type RegistryFixtureOptions = {
  readonly tls?: { readonly cert: string; readonly key: string }
}

export async function createRegistryFixture(directory: string, options: RegistryFixtureOptions = {}) {
  const tarballs = new Map<string, Uint8Array>()
  for (const version of ["1.0.0", "1.1.0"]) {
    const root = path.join(directory, version)
    await fs.mkdir(path.join(root, "package"), { recursive: true })
    await writePackage(path.join(root, "package"), {
      name: "@fixture/registry-plugin",
      version,
      exports: "./index.js",
    })
    await Bun.write(path.join(root, "package", "index.js"), `export const version = "${version}"\n`)
    await Bun.$`tar -czf package.tgz package`.cwd(root)
    tarballs.set(version, await Bun.file(path.join(root, "package.tgz")).bytes())
  }
  const state = { latest: "1.0.0", audits: 0, metadataRequests: 0, tarballRequests: 0 }
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    ...(options.tls ? { tls: options.tls } : {}),
    fetch(request) {
      const url = new URL(request.url)
      if (url.pathname.startsWith("/-/npm/v1/security/")) {
        state.audits++
        return Response.json({})
      }
      if (decodeURIComponent(url.pathname) === "/@fixture/registry-plugin") {
        state.metadataRequests++
        return Response.json({
          name: "@fixture/registry-plugin",
          "dist-tags": { latest: state.latest },
          versions: Object.fromEntries(
            [...tarballs.keys()].map((version) => [
              version,
              { name: "@fixture/registry-plugin", version, dist: { tarball: `${url.origin}/${version}.tgz` } },
            ]),
          ),
        })
      }
      const tarball = tarballs.get(url.pathname.slice(1).replace(".tgz", ""))
      if (!tarball) return new Response("missing", { status: 404 })
      state.tarballRequests++
      return new Response(tarball.slice().buffer as ArrayBuffer)
    },
  })
  return {
    state,
    url: server.url.toString().replace(/\/$/, ""),
    async configure(cache: string, spec: string, extra = "") {
      const root = path.join(cache, "npm", await Npm.cacheKey(spec))
      await fs.mkdir(root, { recursive: true })
      await Bun.write(
        path.join(root, ".npmrc"),
        `registry=${server.url}\n@fixture:registry=${server.url}\ncache=${path.join(directory, "npm-cache")}\nfetch-retries=0\naudit=true\n${extra}`,
      )
      return root
    },
    async [Symbol.asyncDispose]() {
      await server.stop(true)
    },
  }
}
