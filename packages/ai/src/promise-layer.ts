import type { Layer } from "effect"
import type { Services } from "./ai.js"
import type { ClientOptions } from "./index.js"

export const TestLayer = Symbol("TestLayer")

export interface TestClientOptions extends ClientOptions {
  readonly [TestLayer]: Layer.Layer<Services>
}
