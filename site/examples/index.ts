type Operation = "upload" | "download";
type ExampleInterface = "cli" | "typescript";

interface ExampleValues {
  exampleInterface: ExampleInterface;
  operation: Operation;
  localPath: string;
  remotePath: string;
  host: string;
  username: string;
  recursive: boolean;
}

function shellArgument(value: string): string {
  return /^[A-Za-z0-9_./:@-]+$/.test(value)
    ? value
    : `'${value.replaceAll("'", "'\"'\"'")}'`;
}

export function generateCliExample(values: ExampleValues): string {
  const source = values.operation === "upload" ? values.localPath : values.remotePath;
  const destination =
    values.operation === "upload" ? values.remotePath : values.localPath;
  const operands = `${shellArgument(source)} ${shellArgument(destination)}`;
  const option = (name: string, value: string) =>
    `--${name}${value.startsWith("-") ? "=" : " "}${shellArgument(value)}`;
  const options = [
    option("host", values.host),
    option("username", values.username),
    ...(values.recursive ? ["--recursive"] : []),
    "--dry-run"
  ];
  // Commander needs the option terminator before dash-prefixed paths.
  const command = `scp-next ${values.operation}`;
  const lines =
    source.startsWith("-") || destination.startsWith("-")
      ? [command, ...options, `-- ${operands}`]
      : [`${command} ${operands}`, ...options];
  return lines.join(" \\\n  ");
}

export function generateTypeScriptExample(values: ExampleValues): string {
  const options = [
    `  host: ${JSON.stringify(values.host)},`,
    `  username: ${JSON.stringify(values.username)},`,
    "  password: process.env.SCP_NEXT_PASSWORD,",
    `  localPath: ${JSON.stringify(values.localPath)},`,
    `  remotePath: ${JSON.stringify(values.remotePath)},`,
    ...(values.recursive ? ["  recursive: true,"] : []),
    "  dryRun: true,"
  ];
  return [
    `import { ${values.operation} } from "scp-next";`,
    "",
    `await ${values.operation}({`,
    ...options,
    "});"
  ].join("\n");
}

export async function copyExampleText(
  text: string,
  writeText: (value: string) => Promise<void> = (value) =>
    navigator.clipboard.writeText(value)
): Promise<void> {
  await writeText(text);
}

export function readValues(data: FormData): ExampleValues {
  const value = (name: string) => {
    const entry = data.get(name);
    return typeof entry === "string" ? entry : "";
  };
  const exampleInterface = value("interface");
  const operation = value("operation");
  if (
    (exampleInterface !== "cli" && exampleInterface !== "typescript") ||
    (operation !== "upload" && operation !== "download")
  ) {
    throw new Error("Choose a supported example format and operation.");
  }
  const values: ExampleValues = {
    exampleInterface,
    operation,
    localPath: value("localPath"),
    remotePath: value("remotePath"),
    host: value("host").trim(),
    username: value("username").trim(),
    recursive: data.get("recursive") === "on"
  };
  if (
    !values.localPath.trim() ||
    !values.remotePath.trim() ||
    !values.host ||
    !values.username
  ) {
    throw new Error("Local path, remote path, host, and username are required.");
  }
  if (
    [values.localPath, values.remotePath, values.host, values.username].some((item) =>
      /[\r\n]/.test(item)
    )
  ) {
    throw new Error("Example values cannot contain line breaks.");
  }
  return values;
}

if (typeof document !== "undefined") {
  const form = document.querySelector<HTMLFormElement>("[data-example-form]");
  const output = document.querySelector<HTMLElement>("[data-example-output]");
  const errorRegion = document.querySelector<HTMLElement>("[data-example-error]");
  const copyButton = document.querySelector<HTMLButtonElement>("[data-copy-example]");
  const copyStatus = document.querySelector<HTMLElement>("[data-copy-example-status]");
  let copyRequestId = 0;

  const resetCopyFeedback = (available: boolean) => {
    copyRequestId += 1;
    if (copyButton) {
      copyButton.disabled = !available;
      copyButton.textContent = "Copy code";
    }
    if (copyStatus) copyStatus.textContent = "";
  };

  form?.addEventListener("submit", (event) => {
    event.preventDefault();
    try {
      const values = readValues(new FormData(form));
      if (output) {
        output.textContent =
          values.exampleInterface === "cli"
            ? generateCliExample(values)
            : generateTypeScriptExample(values);
      }
      resetCopyFeedback(true);
      if (errorRegion) errorRegion.textContent = "";
    } catch (error) {
      if (output) output.textContent = "";
      resetCopyFeedback(false);
      if (errorRegion) {
        errorRegion.textContent =
          error instanceof Error ? error.message : "The example could not be generated.";
      }
    }
  });

  // Keep native GET submission disabled until the local handler is installed.
  const submit = form?.querySelector<HTMLButtonElement>('button[type="submit"]');
  if (submit) submit.disabled = false;

  copyButton?.addEventListener("click", () => {
    const text = output?.textContent ?? "";
    const requestId = ++copyRequestId;
    copyButton.disabled = true;
    copyButton.textContent = "Copying...";
    void copyExampleText(text)
      .then(() => {
        if (requestId !== copyRequestId) return;
        copyButton.disabled = false;
        copyButton.textContent = "Copied";
        if (copyStatus) copyStatus.textContent = "Generated example copied.";
      })
      .catch(() => {
        if (requestId !== copyRequestId) return;
        copyButton.disabled = false;
        copyButton.textContent = "Copy code";
        if (copyStatus) {
          copyStatus.textContent =
            "Copy was unavailable. Select the generated example manually.";
        }
      });
  });
  if (copyButton) copyButton.hidden = false;
}
