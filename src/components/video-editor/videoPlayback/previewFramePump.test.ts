import { describe, expect, it } from "vitest";
import { resolvePreviewCanvasSize } from "./previewFramePump";

describe("resolvePreviewCanvasSize", () => {
	it("keeps small videos at native size", () => {
		expect(resolvePreviewCanvasSize(1280, 720)).toEqual({
			width: 1280,
			height: 720,
			scale: 1,
		});
	});

	it("caps 4K to the max edge while preserving aspect", () => {
		const size = resolvePreviewCanvasSize(3840, 2160, 2560);
		expect(size.width).toBe(2560);
		expect(size.height).toBe(1440);
		expect(size.scale).toBeCloseTo(2560 / 3840);
	});
});
