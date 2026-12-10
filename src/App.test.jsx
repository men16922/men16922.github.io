import React from "react";
import {act} from "react";
import {createRoot} from "react-dom/client";
import App from "./App";

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: vi.fn().mockImplementation(query => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn()
  }))
});

it("renders without crashing", async () => {
  const div = document.createElement("div");
  const root = createRoot(div);
  await act(async () => root.render(<App />));
  await act(async () => root.unmount());
});

it.each([
  ["/articles", "en"],
  ["/kr/articles", "ko"]
])("renders the article list at %s", async (path, language) => {
  window.history.replaceState(null, "", path);
  const div = document.createElement("div");
  const root = createRoot(div);
  try {
    await act(async () => root.render(<App />));
    expect(div.querySelector(".articles-page").getAttribute("lang")).toBe(
      language
    );
    expect(div.textContent).toContain("REANIMATOR");
  } finally {
    await act(async () => root.unmount());
    window.history.replaceState(null, "", "/");
  }
});

it.each([
  ["/articles/reanimator", "en"],
  ["/kr/articles/reanimator", "ko"]
])("renders a Markdown article at %s", async (path, language) => {
  window.history.replaceState(null, "", path);
  const fetchMock = vi.fn().mockResolvedValue({
    ok: true,
    text: async () => "# Test article\n\n![Image](./img/stage1.png)"
  });
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  const div = document.createElement("div");
  const root = createRoot(div);
  try {
    await act(async () => root.render(<App />));
    expect(div.querySelector(".articles-page").getAttribute("lang")).toBe(
      language
    );
    expect(div.querySelector(".post-body h1").textContent).toBe("Test article");
    expect(div.querySelector(".post-body img").getAttribute("src")).toContain(
      "/posts/reanimator/img/stage1.png"
    );
    expect(fetchMock).toHaveBeenCalledWith(`/posts/reanimator/${language}.md`);
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    window.history.replaceState(null, "", "/");
  }
});
