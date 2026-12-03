import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/app/api/**", "src/app/lib/**", "src/lib/store/**"],
    rules: {
      "no-restricted-globals": [
        "error",
        {
          name: "fetch",
          message:
            "Raw fetch() is forbidden in dashboard client code. Use RTK Query endpoints via baseApi (@/lib/store/api/) — or authorizedStreamPost() in @/lib/store/api/streamClient for NDJSON streams — so Bearer auth tokens, automatic 401 refresh, and tag invalidation work.",
        },
      ],
    },
  },
]);

export default eslintConfig;
