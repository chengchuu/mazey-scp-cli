import { readFile } from "node:fs/promises";
import { URL } from "node:url";

import { describe, expect, it, vi } from "vitest";

import {
  copyExampleText,
  generateCliExample,
  generateTypeScriptExample,
  readValues
} from "../site/examples/index.ts";

const base = {
  exampleInterface: "cli",
  host: "deploy.example",
  localPath: "./build output",
  operation: "upload",
  recursive: true,
  remotePath: "/var/www/example",
  username: "deploy"
};

describe("website example generator", () => {
  it("prevents native GET submission and copying before initialization", async () => {
    const template = await readFile(
      new URL("../site/examples/index.html", import.meta.url),
      "utf8"
    );

    expect(template).toMatch(/data-copy-example\s+hidden/);
    expect(template).toMatch(/<button[^>]+type="submit"[^>]+disabled/);
  });

  it("maps upload from local source to remote destination", () => {
    expect(generateCliExample(base)).toContain(
      "scp-next upload './build output' /var/www/example"
    );
    expect(generateCliExample(base)).toContain("--dry-run");
  });

  it("preserves path whitespace without accepting blank paths", () => {
    const data = new Map([
      ["interface", "cli"],
      ["operation", "upload"],
      ["host", " deploy.example "],
      ["username", " deploy "],
      ["localPath", " file "],
      ["remotePath", "/var/www/file "]
    ]);
    const values = readValues(data);
    expect(generateCliExample(values)).toContain("upload ' file ' '/var/www/file '");
    expect(generateTypeScriptExample(values)).toContain('localPath: " file "');
    expect(values).toMatchObject({ host: "deploy.example", username: "deploy" });
    data.set("localPath", "   ");
    expect(() => readValues(data)).toThrow(/required/);
  });

  it("maps download from remote source to local destination", () => {
    const source = generateCliExample({
      ...base,
      operation: "download",
      recursive: false
    });
    expect(source).toContain("scp-next download /var/www/example './build output'");
    expect(source).toContain("  --username deploy \\\n  --dry-run");
    expect(source).not.toContain("--recursive");
  });

  it.each(["upload", "download"])(
    "protects option-like %s paths and values",
    (operation) => {
      const source = generateCliExample({
        ...base,
        operation,
        localPath: "--version",
        host: "--help",
        username: "-V"
      });
      const operands =
        operation === "upload"
          ? "--version /var/www/example"
          : "/var/www/example --version";
      expect(source.split(" \\\n  ")).toEqual([
        `scp-next ${operation}`,
        "--host=--help",
        "--username=-V",
        "--recursive",
        "--dry-run",
        `-- ${operands}`
      ]);
    }
  );

  it("uses entered connection values and keeps the password in the environment", () => {
    const source = generateTypeScriptExample({
      ...base,
      exampleInterface: "typescript"
    });
    expect(source).toContain('import { upload } from "scp-next";');
    expect(source).toContain('host: "deploy.example"');
    expect(source).toContain('username: "deploy"');
    expect(source).toContain("password: process.env.SCP_NEXT_PASSWORD");
    expect(source).toContain("dryRun: true");
    expect(source).not.toContain("your-password");
  });

  it("copies the complete generated example", async () => {
    const source = generateCliExample(base);
    const writeText = vi.fn().mockResolvedValue(undefined);

    await copyExampleText(source, writeText);

    expect(writeText).toHaveBeenCalledOnce();
    expect(writeText).toHaveBeenCalledWith(source);
  });
});

it("invalidates the previous command and pending copy feedback on edits", async () => {
  const listeners = {};
  let finishCopy;
  const pending = new Promise((resolve) => {
    finishCopy = resolve;
  });
  const output = { textContent: generateCliExample(base) };
  const copy = {
    addEventListener: (name, listener) => {
      listeners[name] = listener;
    }
  };
  const status = {};
  const data = new Map(
    Object.entries({ ...base, interface: "cli", operation: "download" })
  );
  const controls = {
    "[data-example-form]": { ...copy, querySelector: () => ({}) },
    "[data-example-output]": output,
    "[data-copy-example]": copy,
    "[data-copy-example-status]": status,
    "[data-example-error]": {}
  };
  vi.resetModules();
  vi.stubGlobal("document", { querySelector: (name) => controls[name] });
  vi.stubGlobal("navigator", { clipboard: { writeText: () => pending } });
  vi.stubGlobal(
    "FormData",
    class {
      get(name) {
        return data.get(name);
      }
    }
  );
  try {
    await import("../site/examples/index.ts");
    listeners.click();
    listeners.input();
    finishCopy();
    await pending;
    await Promise.resolve();
    expect(output.textContent).toBe("");
    expect(copy.disabled).toBe(true);
    expect(status.textContent).toBe("");
    listeners.submit({ preventDefault() {} });
    expect(output.textContent).toContain("scp-next download");
    expect(copy.disabled).toBe(false);
  } finally {
    vi.unstubAllGlobals();
  }
});
