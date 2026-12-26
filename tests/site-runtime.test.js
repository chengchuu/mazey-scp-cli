import { readFileSync } from "node:fs";
import { URL } from "node:url";
import { runInNewContext } from "node:vm";

import { afterEach, describe, expect, it, vi } from "vitest";

import { initializeNavigation } from "../site/navigation.ts";
import { initializeInstallExperience } from "../site/pwa.ts";
import { initializeThemeControls } from "../site/theme.ts";

afterEach(() => vi.unstubAllGlobals());

it("honors Escape during the mobile menu's opening transition", () => {
  const listeners = {};
  const addEventListener = (name, callback) => {
    listeners[name] = callback;
  };
  const classes = new Set();
  const navigation = {
    addEventListener,
    classList: { add: (name) => classes.add(name), contains: (name) => classes.has(name) }
  };
  const toggle = {
    addEventListener,
    focus: vi.fn(),
    getAttribute: (key) => toggle[key],
    setAttribute: (key, value) => {
      toggle[key] = value;
    }
  };
  const navbar = {
    dataset: {},
    querySelector: (selector) => (selector === "[data-nav-toggle]" ? toggle : navigation)
  };
  const hide = vi.fn();
  initializeNavigation(
    { getOrCreateInstance: () => ({ hide }) },
    {
      documentElement: { dataset: {} },
      querySelectorAll: () => [navbar],
      addEventListener
    }
  );
  listeners["show.bs.collapse"]();
  classes.add("collapsing");
  listeners.keydown({ key: "Escape" });
  expect(hide).not.toHaveBeenCalled();
  classes.delete("collapsing");
  classes.add("show");
  listeners["shown.bs.collapse"]();
  expect(hide).toHaveBeenCalledOnce();
  expect(toggle.focus).toHaveBeenCalledOnce();
});

it("leaves browser installation available without a custom install button", () => {
  const browser = { addEventListener: vi.fn() };
  initializeInstallExperience({ querySelectorAll: () => [] }, browser);
  expect(browser.addEventListener).not.toHaveBeenCalledWith(
    "beforeinstallprompt",
    expect.any(Function)
  );
});

it("synchronizes the TypeDoc and toolbar selectors in both directions", () => {
  class Select {
    matches() {
      return this === toolbar;
    }
  }
  const toolbar = new Select();
  const settings = new Select();
  const root = { dataset: {}, style: {} };
  const storage = new Map();
  const listeners = {};
  vi.stubGlobal("HTMLSelectElement", Select);
  vi.stubGlobal("window", {
    matchMedia: () => ({ matches: true }),
    localStorage: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value)
    }
  });
  vi.stubGlobal("document", {
    documentElement: root,
    querySelector: (selector) => (selector === "#tsd-theme" ? settings : null),
    querySelectorAll: () => [toolbar],
    addEventListener: (name, listener) => {
      listeners[name] = listener;
    }
  });
  initializeThemeControls("scp-next-theme");
  toolbar.value = "light";
  listeners.change({ target: toolbar });
  expect(settings.value).toBe("light");
  settings.value = "os";
  listeners.change({ target: settings });
  expect(toolbar.value).toBe("system");
  expect(root.dataset).toMatchObject({ theme: "dark", bsTheme: "dark" });
  expect(storage.get("scp-next-theme")).toBe("system");
  expect(storage.get("tsd-theme")).toBe("os");
});

describe("offline documentation", () => {
  const origin = "https://example.org";
  const source = readFileSync(
    new URL("../site/service-worker.js", import.meta.url),
    "utf8"
  ).replaceAll("__BASE_PATH__", "/scp-next/");
  const pages = [
    "/scp-next/",
    "/scp-next/examples/",
    "/scp-next/api/",
    "/scp-next/manifest.webmanifest"
  ];

  function request(path, destination = "document") {
    const listeners = {};
    const cache = {
      match: (key) => {
        const path = typeof key === "string" ? key : key.url.slice(origin.length);
        return pages.includes(path) || path === "/scp-next/api/functions/download.html"
          ? path
          : undefined;
      }
    };
    runInNewContext(source, {
      URL,
      Response: { redirect: (url) => ({ redirect: url.href }) },
      __APP_SHELL__: pages,
      self: {
        location: { origin },
        addEventListener: (name, handler) => {
          listeners[name] = handler;
        }
      },
      caches: { open: async () => cache },
      fetch: async () => {
        throw new Error("Offline");
      }
    });
    let response;
    listeners.fetch({
      request: {
        url: origin + path,
        method: "GET",
        mode: destination === "document" ? "navigate" : "cors",
        destination
      },
      respondWith: (promise) => {
        response = promise;
      }
    });
    return response;
  }

  it("resolves static routes with query strings or explicit index filenames", async () => {
    expect(await request("/scp-next/examples/?ref=docs")).toBe("/scp-next/examples/");
    expect(await request("/scp-next/api/index.html")).toBe("/scp-next/api/");
    expect(await request("/scp-next/examples?ref=docs")).toEqual({
      redirect: origin + "/scp-next/examples/?ref=docs"
    });
  });

  it("reuses a visited API page when only the theme query changes", async () => {
    const path = "/scp-next/api/functions/download.html";
    expect(await request(path + "?scp-next-theme=dark")).toBe(path);
  });

  it("serves the precached manifest during an offline launch", async () => {
    const path = "/scp-next/manifest.webmanifest";
    expect(await request(path, "manifest")).toBe(path);
  });

  it("redirects uncached deep links so relative home links still resolve", async () => {
    expect(await request("/scp-next/api/functions/upload.html")).toEqual({
      redirect: origin + "/scp-next/"
    });
    expect(request("/other/")).toBeUndefined();
  });
});
