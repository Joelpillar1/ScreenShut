import fs from "node:fs/promises";
import { fixParsedWebmDuration } from "@fix-webm-duration/fix";
import { WebmFile } from "@fix-webm-duration/parser";

export type DurationPatchResult =
	| { patched: true }
	| { patched: false; reason: "no-section" | "already-valid" | "io-error" | "internal" };

function readVint(buffer: Uint8Array, offset: number): { value: number; length: number } | null {
	if (offset >= buffer.length) return null;
	const firstByte = buffer[offset];
	if (firstByte === 0) return null;
	const length = 8 - Math.floor(Math.log2(firstByte));
	if (offset + length > buffer.length) return null;

	let value = firstByte & ((1 << (8 - length)) - 1);
	for (let i = 1; i < length; i++) {
		value = (value << 8) | buffer[offset + i];
	}
	return { value, length };
}

function findElement(
	buffer: Uint8Array,
	targetId: number,
	start = 0,
	end = buffer.length,
): { offset: number; size: number } | null {
	let offset = start;
	while (offset < end) {
		const idInfo = readVint(buffer, offset);
		if (!idInfo) break;

		const sizeInfo = readVint(buffer, offset + idInfo.length);
		if (!sizeInfo) break;

		const contentOffset = offset + idInfo.length + sizeInfo.length;
		const contentSize = sizeInfo.value;
		const totalSize = idInfo.length + sizeInfo.length + contentSize;

		if (idInfo.value === targetId) {
			return { offset: contentOffset, size: contentSize };
		}

		if (idInfo.value === 0x8538067 || idInfo.value === 0x549a966) {
			const found = findElement(buffer, targetId, contentOffset, contentOffset + contentSize);
			if (found) return found;
		}

		offset += totalSize;
	}
	return null;
}

async function tryPatchWebmDurationInPlace(filePath: string, durationMs: number): Promise<boolean> {
	let fileHandle: fs.FileHandle | null = null;
	try {
		fileHandle = await fs.open(filePath, "r+");
		const headerBuffer = Buffer.alloc(2 * 1024 * 1024);
		const { bytesRead } = await fileHandle.read(headerBuffer, 0, headerBuffer.length, 0);
		const uint8 = new Uint8Array(headerBuffer.buffer, headerBuffer.byteOffset, bytesRead);

		const found = findElement(uint8, 0x489);
		if (found) {
			const { offset, size } = found;
			const floatBuffer = Buffer.alloc(size);
			if (size === 4) {
				floatBuffer.writeFloatBE(durationMs, 0);
			} else if (size === 8) {
				floatBuffer.writeDoubleBE(durationMs, 0);
			} else {
				return false;
			}
			await fileHandle.write(floatBuffer, 0, size, offset);
			return true;
		}
	} catch (error) {
		console.error("[webm-duration] failed to patch in-place:", error);
	} finally {
		if (fileHandle) {
			await fileHandle.close();
		}
	}
	return false;
}

/**
 * Patch the WebM Duration header on a finalized recording file.
 *
 * MediaRecorder writes WebM with no Duration EBML element, and the streaming-to-disk
 * path never holds the blob so the old `fixWebmDuration(blob, durationMs)` can't run.
 * Patching on disk after `WriteStream.end()` gives the editor a real duration instead of `N/A`.
 *
 * Chromium's MediaRecorder sometimes writes a small *non-zero* Duration (e.g. a few seconds
 * from the first chunk's metadata). `fixParsedWebmDuration` refuses to overwrite an already-
 * positive Duration, so we fall through to a force-override path that directly replaces the
 * value using the parser primitives — the same ones the library uses internally.
 *
 * Atomic: writes to `<filePath>.duration-patch.tmp` and renames in place, so a mid-rewrite
 * crash leaves the original intact. Best-effort: any read/parse/write failure logs and returns
 * a non-`patched` result rather than throwing; the file still plays without the patch (decoders
 * walk frames sequentially), only the seek bar and timeline break.
 *
 * Reads the whole file into a main-process Buffer, off the renderer so it dodges V8's heap cap.
 */
export async function patchWebmDurationOnDisk(
	filePath: string,
	durationMs: number,
): Promise<DurationPatchResult> {
	try {
		try {
			const inPlacePatched = await tryPatchWebmDurationInPlace(filePath, durationMs);
			if (inPlacePatched) {
				return { patched: true };
			}
		} catch (inPlaceError) {
			console.warn(
				`[webm-duration] in-place patch failed for ${filePath}, falling back to full parsing:`,
				inPlaceError,
			);
		}

		const fileBytes = await fs.readFile(filePath);
		const webm = new WebmFile(new Uint8Array(fileBytes));

		let patched = fixParsedWebmDuration(webm, durationMs, { logger: false });

		if (!patched) {
			const reason = inferUnpatchedReason(webm);

			if (reason === "no-section") {
				console.warn(
					`[webm-duration] no Segment/Info section in ${filePath}; file may be truncated`,
				);
				return { patched: false, reason };
			}

			// reason === "already-valid": the library saw a positive Duration and refused to
			// overwrite it. This happens when Chromium's MediaRecorder writes a small duration
			// from the first chunk (e.g. 2-3 s) even though the full recording is much longer.
			// Force-override: locate the Duration EBML element and replace its value directly.
			patched = forceOverrideDuration(webm, durationMs);
			if (!patched) {
				// Couldn't find the Duration element to override — leave the file unchanged.
				return { patched: false, reason: "already-valid" };
			}
		}

		if (!webm.source) {
			console.error(`[webm-duration] patched but source missing for ${filePath}`);
			return { patched: false, reason: "internal" };
		}

		const tmpPath = `${filePath}.duration-patch.tmp`;
		const patchedBytes = Buffer.from(
			webm.source.buffer,
			webm.source.byteOffset,
			webm.source.byteLength,
		);
		try {
			await fs.writeFile(tmpPath, patchedBytes);
			await fs.rename(tmpPath, filePath);
			return { patched: true };
		} catch (writeError) {
			console.error(`[webm-duration] failed to write patched ${filePath}:`, writeError);
			// Clean up the temp file; the original is untouched since the rename never ran.
			await fs.unlink(tmpPath).catch(() => undefined);
			return { patched: false, reason: "io-error" };
		}
	} catch (error) {
		console.error(`[webm-duration] failed to patch ${filePath}:`, error);
		return { patched: false, reason: "io-error" };
	}
}

/**
 * Distinguish "no Segment/Info section" (malformed/truncated file) from "Info present
 * but Duration already valid" (patch unnecessary per the library, but may be stale).
 *
 * The IDs are the length-descriptor-stripped form @fix-webm-duration/parser uses as lookup
 * keys (Segment `0x8538067`, Info `0x549a966`), per the parser's `src/lib/sections.js`, not
 * the canonical 4-byte EBML IDs (`0x18538067` / `0x1549A966`) that `getSectionById` never matches.
 */
function inferUnpatchedReason(webm: WebmFile): "no-section" | "already-valid" {
	const segment = webm.getSectionById?.(0x8538067);
	if (!segment) return "no-section";
	const info = (
		segment as unknown as { getSectionById?: (id: number) => unknown }
	).getSectionById?.(0x549a966);
	return info ? "already-valid" : "no-section";
}

/**
 * Force-set the Duration EBML element to `durationMs`, bypassing the library's guard that
 * refuses to overwrite a positive existing value.
 *
 * Uses the same parser primitives (`getSectionById` / `setValue` / `updateByData`) that
 * `fixParsedWebmDuration` uses internally, walking Segment → Info → Duration.
 * Returns true when the element was found and the file's in-memory representation was rebuilt.
 */
function forceOverrideDuration(webm: WebmFile, durationMs: number): boolean {
	try {
		const segment = webm.getSectionById(0x8538067);
		if (!segment) return false;

		const segmentAsContainer = segment as unknown as {
			getSectionById?: (id: number) => unknown;
			updateByData?: () => void;
		};
		const info = segmentAsContainer.getSectionById?.(0x549a966) as null | {
			getSectionById?: (id: number) => unknown;
			updateByData?: () => void;
		};
		if (!info) return false;

		const durationSection = info.getSectionById?.(0x489) as null | {
			setValue?: (v: number) => void;
			updateByData?: () => void;
		};
		if (!durationSection?.setValue) return false;

		durationSection.setValue(durationMs);
		// Rebuild the in-memory byte representation bottom-up.
		durationSection.updateByData?.();
		info.updateByData?.();
		segmentAsContainer.updateByData?.();
		webm.updateByData();
		return true;
	} catch {
		return false;
	}
}
