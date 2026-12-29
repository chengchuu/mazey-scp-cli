import { rmSync } from "node:fs";
import { isBuiltin } from "node:module";

import commonjs from "@rollup/plugin-commonjs";
import json from "@rollup/plugin-json";
import { nodeResolve } from "@rollup/plugin-node-resolve";
import typescript from "@rollup/plugin-typescript";
import { dts } from "rollup-plugin-dts";

import { sshAssets } from "./ssh-assets.mjs";
import pkg from "../package.json" with { type: "json" };

const runtime = "./ssh-runtime.js";
const dependencies = Object.keys(pkg.dependencies);
const external = (id) =>
  id === runtime ||
  isBuiltin(id) ||
  dependencies.some((name) => id === name || id.startsWith(`${name}/`));

const sourcePlugins = () => [
  nodeResolve({ extensions: [".mjs", ".js", ".json", ".ts"] }),
  typescript({
    tsconfig: "./tsconfig.json",
    declaration: false,
    declarationMap: false,
    noEmit: false,
    sourceMap: true
  })
];

// ssh2 calls the CPU probe and destructures the binding before checking availability.
// A false binding is destructurable and keeps ssh2's bindingAvailable flag false.
const sshFallbacks = {
  name: "ssh-fallbacks",
  resolveId(id) {
    if (id === "cpu-features") return "\0no-cpu-features.cjs";
    if (id === "./crypto/build/Release/sshcrypto.node") return "\0no-sshcrypto.cjs";
  },
  load(id) {
    if (id === "\0no-cpu-features.cjs") return "module.exports = () => undefined;";
    if (id === "\0no-sshcrypto.cjs") return "module.exports = false;";
  }
};
const libraryPaths = { [runtime]: "./ssh/runtime.cjs" };

export default [
  {
    input: "src/client/ssh-runtime.ts",
    external: isBuiltin,
    plugins: [
      {
        name: "clean-dist",
        buildStart() {
          rmSync("dist", { recursive: true, force: true });
        }
      },
      sshAssets(),
      sshFallbacks,
      nodeResolve(),
      commonjs({ ignoreTryCatch: false }),
      json()
    ],
    output: {
      dir: "dist",
      entryFileNames: "ssh/runtime.cjs",
      format: "cjs",
      exports: "named",
      sourcemap: true
    }
  },
  {
    input: "src/index.ts",
    external,
    makeAbsoluteExternalsRelative: false,
    plugins: sourcePlugins(),
    output: [
      { file: "dist/index.js", format: "esm", paths: libraryPaths, sourcemap: true },
      {
        file: "dist/index.cjs",
        format: "cjs",
        paths: libraryPaths,
        exports: "named",
        sourcemap: true
      }
    ]
  },
  {
    input: "src/cli/index.ts",
    external,
    makeAbsoluteExternalsRelative: false,
    plugins: sourcePlugins(),
    output: {
      file: "dist/cli/index.js",
      format: "esm",
      paths: { [runtime]: "../ssh/runtime.cjs" },
      sourcemap: true,
      banner: "#!/usr/bin/env node"
    }
  },
  {
    input: "src/index.ts",
    external,
    plugins: [dts({ tsconfig: "./tsconfig.json" })],
    output: [
      { file: "dist/index.d.ts", format: "esm" },
      { file: "dist/index.d.cts", format: "esm" }
    ]
  }
];
