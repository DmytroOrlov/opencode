import { verifyTlsCaMode } from "@opencode/util/tls-ca"

// These hosts construct protected routes or bind a listener without the
// CLI entry point. Keep this out of embedded hosts and refusal fixtures.
verifyTlsCaMode("bundled")
