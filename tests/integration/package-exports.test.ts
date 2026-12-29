import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createRequire, isBuiltin } from "node:module";

import { describe, expect, it } from "vitest";

import { createClient, download, upload } from "../../src/index.js";

const require = createRequire(import.meta.url);
const packageJson = require("../../package.json") as {
  name: string;
  version: string;
  dependencies: Record<string, string>;
  exports: {
    ".": {
      import: { types: string; default: string };
      require: { types: string; default: string };
    };
  };
};

describe("package exports", () => {
  it("exposes ESM exports from source", () => {
    expect(upload).toBeTypeOf("function");
    expect(download).toBeTypeOf("function");
    expect(createClient).toBeTypeOf("function");
  });

  it("provides module-specific declarations for ESM and CommonJS", () => {
    expect(packageJson.exports["."].import).toEqual({
      types: "./dist/index.d.ts",
      default: "./dist/index.js"
    });
    expect(packageJson.exports["."].require).toEqual({
      types: "./dist/index.d.cts",
      default: "./dist/index.cjs"
    });
  });

  it("does not install SSH packages at runtime", () => {
    for (const name of ["ssh2", "ssh2-sftp-client", "cpu-features"]) {
      expect(packageJson.dependencies).not.toHaveProperty(name);
    }
  });
});

describe.skipIf(!existsSync("dist"))("built package", () => {
  it("loads the SSH clients in both formats and starts the CLI", () => {
    execFileSync(process.execPath, [
      "--input-type=module",
      "-e",
      `import { createRequire } from "node:module";
       const esm = await import(process.argv[1]);
       const cjs = createRequire(import.meta.url)(process.argv[1]);
       for (const api of [esm, cjs]) {
         if (typeof api.upload !== "function" || typeof api.download !== "function")
           throw Error("Missing transfer exports");
         api.createClient({});
       }`,
      packageJson.name
    ]);
    const version = execFileSync(process.execPath, ["dist/cli/index.js", "--version"], {
      encoding: "utf8"
    });
    expect(version.trim()).toBe(packageJson.version);
  });

  it("loads the SSH fallbacks without caught TypeErrors", () => {
    // Observe first load in a fresh process without attaching to Vitest's debugger.
    execFileSync(process.execPath, [
      "-e",
      `const session = new (require("node:inspector").Session)();
       session.connect();
       session.post("Debugger.enable");
       session.on("Debugger.paused", ({ params }) => {
         if (params.data?.className === "TypeError") process.exitCode = 1;
         session.post("Debugger.resume");
       });
       session.post("Debugger.setPauseOnExceptions", { state: "all" });
       require("./dist/ssh/runtime.cjs");
       session.disconnect();`
    ]);
  });

  it("keeps the shared SSH runtime self-contained and includes its assets", () => {
    const runtime = readFileSync("dist/ssh/runtime.cjs", "utf8");
    for (const [, id] of runtime.matchAll(/\brequire\(["']([^"']+)["']\)/g)) {
      expect(isBuiltin(id ?? ""), id).toBe(true);
    }
    expect(readFileSync("dist/util/pagent.exe")).toEqual(
      readFileSync(require.resolve("ssh2/util/pagent.exe"))
    );
    const notices = readFileSync("dist/THIRD-PARTY-LICENSES.txt", "utf8");
    expect(notices).toContain("ssh2@");
    expect(notices).toContain("ssh2-sftp-client@");
  });
});
