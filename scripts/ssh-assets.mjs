import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

function licenseText(root, pkg) {
  const file = readdirSync(root).find((name) => /^license(\.\w+)?$/i.test(name));
  if (file) return readFileSync(join(root, file), "utf8").trim();

  // err-code declares MIT and its author in package.json but ships no license file.
  if (pkg.name === "err-code" && pkg.license === "MIT") {
    return readFileSync(new URL("../LICENSE", import.meta.url), "utf8")
      .replace(/^Copyright .*$/m, "Copyright (c) IndigoUnited")
      .trim();
  }
  throw new Error(`Missing license for ${pkg.name}@${pkg.version}`);
}

export function sshAssets() {
  return {
    name: "ssh-assets",
    generateBundle() {
      const notices = new Map();
      for (const id of this.getModuleIds()) {
        if (id.startsWith("\0")) continue;
        const root = id
          .replaceAll("\\", "/")
          .match(/^.*\/node_modules\/(?:@[^/]+\/)?[^/]+/)?.[0];
        if (!root || notices.has(root)) continue;
        const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
        notices.set(root, `${pkg.name}@${pkg.version}\n\n${licenseText(root, pkg)}`);
      }
      this.emitFile({
        type: "asset",
        fileName: "THIRD-PARTY-LICENSES.txt",
        source: [...notices.values()].sort().join("\n\n---\n\n") + "\n"
      });

      // ssh2 resolves its Windows Pageant helper relative to __dirname.
      this.emitFile({
        type: "asset",
        fileName: "util/pagent.exe",
        source: readFileSync(new URL(import.meta.resolve("ssh2/util/pagent.exe")))
      });
    }
  };
}
