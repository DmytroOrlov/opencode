/**
 * `service set <key> <value>` and `service set env <name> <value>` carry secrets such as the
 * password or a provider key. Keep command and key arguments for diagnosis, but never log the
 * value or later arguments. Flags may precede the command, so find the pair anywhere.
 */
export function redactServiceSetArguments(args: readonly string[]) {
  const set = args.findIndex((arg, index) => arg === "service" && args[index + 1] === "set")
  const kept = set === -1 ? args.length : set + (args[set + 2] === "env" ? 4 : 3)
  return args.map((arg, index) => (index < kept ? arg : "<redacted>"))
}
