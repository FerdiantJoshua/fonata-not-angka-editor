// Single ID generator for all model objects (notes, measures via factory, slurs,
// annotations, parts). Previously triplicated: mutations.ts ("m" prefix), factory.ts
// ("n" prefix), and App.tsx (Math.random). Timestamp + counter keeps IDs short for
// localStorage payloads while remaining unique within and across sessions.

let _counter = 0

export function makeId(prefix: string = "n"): string {
  return `${prefix}${Date.now().toString(36)}${(++_counter).toString(36)}`
}
