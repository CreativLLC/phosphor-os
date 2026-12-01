// Types for shell/pathlinks.mjs (plain JS, shared by the desktop app and the server's phone file route).
export function resolveRaw(raw: string, cwd: string, home: string, platform: string): string | null;
export function statPaths(cwd: string, list: string[], platform?: string, home?: string): Promise<({ path: string; kind: 'file' | 'dir' } | null)[]>;
export function openDecision(abs: string, platform?: string): Promise<'open' | 'show' | null>;
export function openPathLink(shell: unknown, abs: string, platform?: string): Promise<'opened' | 'shown' | false>;
