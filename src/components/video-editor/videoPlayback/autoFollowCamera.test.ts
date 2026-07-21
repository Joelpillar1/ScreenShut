import { describe, expect, it } from "vitest";
import { advanceAutoFollowPhase } from "./autoFollowCamera";

describe("advanceAutoFollowPhase", () => {
	it("snaps to raw while zooming in", () => {
		const raw = { cx: 0.8, cy: 0.2 };
		const result = advanceAutoFollowPhase({
			prevSmoothed: { cx: 0.5, cy: 0.5 },
			raw,
			targetProgress: 0.4,
			prevTargetProgress: 0.2,
			dtMs: 16,
			animating: true,
		});
		expect(result.focus).toEqual(raw);
		expect(result.smoothed).toEqual(raw);
	});

	it("springs toward raw at full zoom when animating", () => {
		const result = advanceAutoFollowPhase({
			prevSmoothed: { cx: 0.5, cy: 0.5 },
			raw: { cx: 0.9, cy: 0.1 },
			targetProgress: 1,
			prevTargetProgress: 1,
			dtMs: 40,
			animating: true,
		});
		expect(result.focus.cx).toBeGreaterThan(0.5);
		expect(result.focus.cx).toBeLessThan(0.9);
		expect(result.focus.cy).toBeLessThan(0.5);
		expect(result.focus.cy).toBeGreaterThan(0.1);
	});

	it("snaps when not animating", () => {
		const raw = { cx: 0.2, cy: 0.8 };
		const result = advanceAutoFollowPhase({
			prevSmoothed: { cx: 0.5, cy: 0.5 },
			raw,
			targetProgress: 1,
			prevTargetProgress: 1,
			dtMs: 40,
			animating: false,
		});
		expect(result.focus).toEqual(raw);
	});
});
