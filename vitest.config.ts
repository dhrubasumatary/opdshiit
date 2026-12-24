import { readFileSync } from "node:fs";
import { defineConfig } from "vitest/config";

function wasmModulePlugin() {
  return {
    name: "convex-wasm-module",
    enforce: "pre" as const,
    load(id: string) {
      const cleanId = id.split("?", 1)[0];
      if (!cleanId.endsWith(".wasm")) {
        return null;
      }
      const base64 = readFileSync(cleanId).toString("base64");
      return `
        const binary = atob(${JSON.stringify(base64)});
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        export default new WebAssembly.Module(bytes);
      `;
    },
  };
}

export default defineConfig({
  plugins: [wasmModulePlugin()],
  test: {
    environment: "edge-runtime",
    env: {
      CONVEX_CLOUD_URL: "https://opd-desk.convex.test",
    },
    server: {
      deps: {
        inline: ["convex-test", "password-hash-wasm"],
      },
    },
  },
});
