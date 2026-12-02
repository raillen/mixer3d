import js from "@eslint/js";
import svelte from "eslint-plugin-svelte";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist/", "node_modules/"] },
  {
    ...js.configs.recommended,
    // TypeScript and Svelte compilers resolve identifiers, runes and type-only globals.
    rules: { ...js.configs.recommended.rules, "no-undef": "off" },
  },
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{ts,svelte}"],
    extends: [tseslint.configs.strictTypeChecked, tseslint.configs.stylisticTypeChecked],
    languageOptions: {
      parserOptions: {
        project: ["./tsconfig.browser.json", "./tsconfig.node.json"],
        tsconfigRootDir: import.meta.dirname,
        extraFileExtensions: [".svelte"],
      },
    },
    rules: {
      // Diagnósticos e chaves interpolam coordenadas numéricas; String() explícito
      // continua exigido para objetos e símbolos.
      "@typescript-eslint/restrict-template-expressions": ["error", { allowNumber: true }],
    },
  },
  ...svelte.configs.recommended,
  {
    files: ["**/*.svelte"],
    languageOptions: {
      parserOptions: { parser: tseslint.parser },
    },
  },
);
