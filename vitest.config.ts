import { defineConfig } from "vitest/config"
import path from "node:path"

// Standalone vitest config (does not extend vite.config.ts): the unit tests cover
// pure model/handler logic only, so the React and Tailwind plugins are unnecessary.
// Only the "@" alias must match vite.config.ts (project root, not src/).
export default defineConfig({
  resolve: {
    alias: { "@": path.resolve(__dirname, ".") },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
})
