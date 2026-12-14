import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    coverage: {
      provider: "v8",
      include: ["src/domain/**/*.ts"],
      exclude: ["src/domain/index.ts", "src/domain/types.ts"],
      reporter: ["text", "html", "lcov"],
      thresholds: {
        lines: 95,
        functions: 95,
        statements: 95,
        branches: 90,
      },
    },
    projects: [
      {
        test: {
          name: "domain",
          environment: "node",
          globals: true,
          include: ["test/domain/**/*.test.ts"],
        },
      },
      {
        plugins: [react()],
        test: {
          name: "components",
          environment: "jsdom",
          globals: true,
          setupFiles: ["test/components/setup.ts"],
          include: ["test/components/**/*.test.tsx"],
        },
      },
    ],
  },
});
