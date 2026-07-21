import { describe, expect, it } from "vitest";
import { alignCursorSampleTimes } from "./alignCursorTimeline";

describe("alignCursorSampleTimes", () => {
	it("subtracts capture lead-in so samples start near video t=0", () => {
		const aligned = alignCursorSampleTimes(
			[
				{ timeMs: 1500, id: "a" },
				{ timeMs: 2500, id: "b" },
			],
			{ offsetMs: 1500 },
		);
		expect(aligned.map((s) => s.timeMs)).toEqual([0, 1000]);
	});

	it("clamps samples to the finished video duration", () => {
		const aligned = alignCursorSampleTimes(
			[
				{ timeMs: 100, id: "a" },
				{ timeMs: 5000, id: "b" },
			],
			{ offsetMs: 0, durationMs: 4000 },
		);
		expect(aligned.map((s) => s.timeMs)).toEqual([100, 4000]);
	});

	it("applies offset then duration clamp", () => {
		const aligned = alignCursorSampleTimes([{ timeMs: 3200, id: "a" }], {
			offsetMs: 200,
			durationMs: 2500,
		});
		expect(aligned[0].timeMs).toBe(2500);
	});
});
