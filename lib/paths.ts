/** Base path the site is served under ("" at root, "/aboutme" on GitHub Pages). */
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? '';

/** Prefixes an absolute site path ("/cv/x.pdf") with the base path. */
export function withBase(path: string): string {
  return `${BASE_PATH}${path}`;
}
