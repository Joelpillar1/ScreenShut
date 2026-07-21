import { getAssetPath } from "@/lib/assetPath";

export const WALLPAPER_COUNT = 69;

export const WALLPAPER_PATHS: readonly string[] = [
	...Array.from({ length: 18 }, (_, i) => `/wallpapers/wallpaper${i + 1}.jpg`),
	"/wallpapers/wallpaper19.png",
	"/wallpapers/wallpaper20.png",
	"/wallpapers/wallpaper21.png",
	"/wallpapers/wallpaper22.png",
	"/wallpapers/wallpaper23.png",
	"/wallpapers/wallpaper24.png",
	"/wallpapers/wallpaper25.png",
	"/wallpapers/wallpaper26.png",
	"/wallpapers/wallpaper27.png",
	"/wallpapers/wallpaper28.png",
	"/wallpapers/wallpaper29.png",
	"/wallpapers/wallpaper30.png",
	"/wallpapers/wallpaper31.png",
	"/wallpapers/wallpaper32.png",
	"/wallpapers/wallpaper33.png",
	"/wallpapers/wallpaper34.png",
	"/wallpapers/wallpaper35.png",
	"/wallpapers/wallpaper36.png",
	"/wallpapers/wallpaper37.png",
	"/wallpapers/wallpaper38.png",
	"/wallpapers/wallpaper39.png",
	"/wallpapers/wallpaper40.png",
	"/wallpapers/wallpaper41.png",
	"/wallpapers/wallpaper42.png",
	"/wallpapers/wallpaper43.png",
	"/wallpapers/wallpaper44.png",
	"/wallpapers/wallpaper45.png",
	"/wallpapers/wallpaper46.png",
	"/wallpapers/wallpaper47.png",
	"/wallpapers/wallpaper48.png",
	"/wallpapers/wallpaper49.png",
	"/wallpapers/wallpaper50.png",
	"/wallpapers/wallpaper51.png",
	"/wallpapers/wallpaper52.png",
	"/wallpapers/wallpaper53.png",
	"/wallpapers/wallpaper54.png",
	"/wallpapers/004c2bb054049d06b9544e94792e1ff7.jpg",
	"/wallpapers/4fab80812d6217a72746eca62d5a2809.jpg",
	"/wallpapers/50b775e2adc5ee27284b2d71eac01aaa.jpg",
	"/wallpapers/8e2b943a517014c877bc7f688c5bdad9.jpg",
	"/wallpapers/95b4e60a0135dff8548ee4b570f18e08.jpg",
	"/wallpapers/Generate_high_quality_backgrounds_2K_202607171438.jpeg",
	"/wallpapers/pexels-cara-denison-886614634-35386667.jpg",
	"/wallpapers/pexels-codioful-6985047.jpg",
	"/wallpapers/pexels-kienvirak-5887039.jpg",
	"/wallpapers/pexels-mikhail-peace-939247406-30263787.jpg",
	"/wallpapers/pexels-nextvoyage-4061007.jpg",
	"/wallpapers/pexels-resourceboy-18541708.jpg",
	"/wallpapers/pexels-robert-clark-504241532-21302488.jpg",
	"/wallpapers/pexels-steve-29450017.jpg",
	"/wallpapers/pexels-vladimir-sladek-127740023-10059336.jpg",
];

export const DEFAULT_WALLPAPER = "/wallpapers/wallpaper52.png";

export type WallpaperClassification =
	| { kind: "color"; value: string }
	| { kind: "gradient"; value: string }
	| { kind: "image"; path: string };

const GRADIENT_RE = /^(repeating-)?(linear|radial|conic)-gradient\(/;
const COLOR_FUNC_RE = /^(rgb|rgba|hsl|hsla|hwb|lab|lch|oklab|oklch|color)\(/;
const IMAGE_URL_RE = /^(\/|https?:\/\/|file:\/\/|data:)/;

export function classifyWallpaper(value: string): WallpaperClassification {
	const trimmed = value.trim();
	if (trimmed === "") {
		return { kind: "color", value: "#000000" };
	}
	if (trimmed.startsWith("#") || COLOR_FUNC_RE.test(trimmed)) {
		return { kind: "color", value: trimmed };
	}
	if (GRADIENT_RE.test(trimmed)) {
		return { kind: "gradient", value: trimmed };
	}
	if (IMAGE_URL_RE.test(trimmed)) {
		return { kind: "image", path: trimmed };
	}
	return { kind: "color", value: trimmed };
}

const ALLOWED_IMAGE_PREFIX = "/wallpapers/";

export class UnsafeImagePrefixError extends Error {
	constructor(prefix: string) {
		super(`Image wallpaper path must live under ${prefix}`);
		this.name = "UnsafeImagePrefixError";
	}
}

export function resolveImageWallpaperUrl(imagePath: string): string {
	if (
		imagePath.startsWith("http://") ||
		imagePath.startsWith("https://") ||
		imagePath.startsWith("file://") ||
		imagePath.startsWith("data:")
	) {
		return imagePath;
	}
	const withLeadingSlash = imagePath.startsWith("/") ? imagePath : `/${imagePath}`;
	if (!withLeadingSlash.startsWith(ALLOWED_IMAGE_PREFIX)) {
		throw new BackgroundLoadError(imagePath, new UnsafeImagePrefixError(ALLOWED_IMAGE_PREFIX));
	}
	try {
		return getAssetPath(withLeadingSlash.slice(1));
	} catch (cause) {
		if (cause instanceof BackgroundLoadError) throw cause;
		throw new BackgroundLoadError(imagePath, cause);
	}
}

export class BackgroundLoadError extends Error {
	readonly url: string;
	readonly cause?: unknown;

	constructor(url: string, cause?: unknown) {
		super(`Failed to load background image: ${displayBasename(url)}`);
		this.name = "BackgroundLoadError";
		this.url = url;
		this.cause = cause;
	}

	get displayUrl(): string {
		return displayBasename(this.url);
	}
}

function displayBasename(url: string): string {
	if (url.startsWith("data:")) {
		return "data:…";
	}
	try {
		const parsed = new URL(url);
		const last = parsed.pathname.split("/").filter(Boolean).pop();
		return last ? decodeURIComponent(last) : "(unknown)";
	} catch {
		const last = url.split("/").filter(Boolean).pop();
		return last ?? "(unknown)";
	}
}
