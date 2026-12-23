import js from "@eslint/js";
import ts from "typescript-eslint";
export default [
  {
    ignores: [
      "**/dist/**",
      "**/generated/**",
      ".local/**",
      ".native-audit/**",
      "playwright-report/**",
      "test-results/**",
    ],
  },
  js.configs.recommended,
  ...ts.configs.recommended,
];
