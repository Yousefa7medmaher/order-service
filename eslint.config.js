import js from "@eslint/js";
import globals from "globals";
import { defineConfig } from "eslint/config";

export default defineConfig([
  {
    files: ["**/*.{js,mjs,cjs}"],
    plugins: { js },
    extends: ["js/recommended"],
    languageOptions: { globals: globals.node },
    // Names that start with _ are unused on purpose (Express error handlers need 4 arguments)
    rules: { "no-unused-vars": ["error", { argsIgnorePattern: "^_" }] },
  },
]);
