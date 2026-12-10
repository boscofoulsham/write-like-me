import { defineConfig } from "vitest/config";

// testTimeout: some tests spawn the CLI several times or feed 200k-line inputs, and on a slow CI runner they can pass
// 5 s (vitest's default) with nothing wrong. The speed limits that matter are asserted inside the perf tests.
export default defineConfig({ test: { include: ["tests/**/*.test.ts"], testTimeout: 30_000 } });
