import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { patchWebmDurationOnDisk } from "./webm-duration";

describe("webm-duration in-place patching", () => {
	let dir: string;
	const pathFor = (name: string) => path.join(dir, name);

	beforeEach(async () => {
		dir = await mkdtemp(path.join(tmpdir(), "openscreen-duration-"));
	});

	afterEach(async () => {
		await rm(dir, { recursive: true, force: true });
	});

	it("patches the Duration element in-place correctly on disk", async () => {
		// Assemble a minimal mock WebM structure with Segment -> Info -> Duration (8 bytes float)
		const mockWebm = new Uint8Array([
			// EBML Header
			0x1a,
			0x45,
			0xdf,
			0xa3, // ID: EBML (4 bytes)
			0x85, // Size = 5 (1 byte)
			0x00,
			0x00,
			0x00,
			0x00,
			0x00, // Content (5 bytes)

			// Segment
			0x18,
			0x53,
			0x80,
			0x67, // ID: Segment (4 bytes)
			0x01,
			0x00,
			0x00,
			0x00,
			0x00,
			0x00,
			0x01,
			0x00, // Size = 256 (8 bytes)

			// Segment Info
			0x15,
			0x49,
			0xa9,
			0x66, // ID: Info (4 bytes)
			0x90, // Size = 16 (1 byte)

			// Duration
			0x44,
			0x89, // ID: Duration (2 bytes)
			0x88, // Size = 8 (1 byte)
			0x00,
			0x00,
			0x00,
			0x00,
			0x00,
			0x00,
			0x00,
			0x00, // Value = 0.0 (8 bytes)

			...new Array(232).fill(0), // Extra padding to satisfy the 256 Segment size
		]);

		const testFile = pathFor("test.webm");
		await writeFile(testFile, mockWebm);

		const patchResult = await patchWebmDurationOnDisk(testFile, 12345.67);
		expect(patchResult.patched).toBe(true);

		// Read the file and verify the patched double value at offset 30
		const updatedBytes = await readFile(testFile);
		const view = new DataView(updatedBytes.buffer, updatedBytes.byteOffset, updatedBytes.length);
		const patchedDuration = view.getFloat64(30, false); // big-endian
		expect(patchedDuration).toBeCloseTo(12345.67, 2);
	});

	it("patches the Duration element in-place correctly for 4-byte floats", async () => {
		// Assemble a minimal mock WebM structure with Segment -> Info -> Duration (4 bytes float)
		const mockWebm = new Uint8Array([
			// EBML Header
			0x1a,
			0x45,
			0xdf,
			0xa3, // ID: EBML (4 bytes)
			0x85, // Size = 5 (1 byte)
			0x00,
			0x00,
			0x00,
			0x00,
			0x00, // Content (5 bytes)

			// Segment
			0x18,
			0x53,
			0x80,
			0x67, // ID: Segment (4 bytes)
			0x01,
			0x00,
			0x00,
			0x00,
			0x00,
			0x00,
			0x01,
			0x00, // Size = 256 (8 bytes)

			// Segment Info
			0x15,
			0x49,
			0xa9,
			0x66, // ID: Info (4 bytes)
			0x8c, // Size = 12 (1 byte)

			// Duration
			0x44,
			0x89, // ID: Duration (2 bytes)
			0x84, // Size = 4 (1 byte)
			0x00,
			0x00,
			0x00,
			0x00, // Value = 0.0 (4 bytes)

			...new Array(236).fill(0), // Extra padding to satisfy the 256 Segment size
		]);

		const testFile = pathFor("test-4b.webm");
		await writeFile(testFile, mockWebm);

		const patchResult = await patchWebmDurationOnDisk(testFile, 9876.5);
		expect(patchResult.patched).toBe(true);

		const updatedBytes = await readFile(testFile);
		const view = new DataView(updatedBytes.buffer, updatedBytes.byteOffset, updatedBytes.length);
		const patchedDuration = view.getFloat32(30, false); // big-endian
		expect(patchedDuration).toBeCloseTo(9876.5, 1);
	});
});
