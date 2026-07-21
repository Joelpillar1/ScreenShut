import { existsSync } from "node:fs";
import { join, resolve as resolvePath } from "node:path";
import { app } from "electron";

/**
 * Resolve candidate paths for the Windows cursor-sampler helper.
 * Mirrors macOS helper lookup: env override, APP_ROOT/cwd, then packaged resources.
 */
export function getCursorSamplerCandidates(): string[] {
	const envPath =
		process.env.SCREENSHUT_CURSOR_SAMPLER_EXE?.trim() ||
		process.env.OPENSCREEN_CURSOR_SAMPLER_EXE?.trim();
	const archTag = process.arch === "arm64" ? "win32-arm64" : "win32-x64";
	const appRoot = process.env.APP_ROOT
		? resolvePath(process.env.APP_ROOT)
		: typeof app?.getAppPath === "function"
			? app.getAppPath()
			: process.cwd();
	const cwdRoot = process.cwd();

	const unpackAsar = (p: string) =>
		app?.isPackaged ? p.replace(/\.asar([/\\])/, ".asar.unpacked$1") : p;

	const fromRoot = (root: string, ...segs: string[]) => unpackAsar(join(root, ...segs));

	const packaged =
		app?.isPackaged && typeof process.resourcesPath === "string"
			? join(process.resourcesPath, "electron", "native", "bin", archTag, "cursor-sampler.exe")
			: null;

	return [
		envPath,
		fromRoot(appRoot, "electron", "native", "wgc-capture", "build", "cursor-sampler.exe"),
		fromRoot(appRoot, "electron", "native", "bin", archTag, "cursor-sampler.exe"),
		fromRoot(cwdRoot, "electron", "native", "wgc-capture", "build", "cursor-sampler.exe"),
		fromRoot(cwdRoot, "electron", "native", "bin", archTag, "cursor-sampler.exe"),
		packaged,
	].filter((c): c is string => Boolean(c));
}

export function findCursorSamplerPath(): string | null {
	for (const candidate of getCursorSamplerCandidates()) {
		if (existsSync(candidate)) return candidate;
	}
	return null;
}

export function isWindowsCursorSamplerAvailable(): boolean {
	return findCursorSamplerPath() != null;
}
