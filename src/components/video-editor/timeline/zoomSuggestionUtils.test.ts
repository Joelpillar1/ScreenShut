import { describe, expect, it } from "vitest";
import {
	applyClickHoldIntentBonus,
	buildAutoZoomSuggestions,
	CLICK_CANDIDATE_STRENGTH,
	CLICK_DEBOUNCE_MS,
	CLICK_HOLD_INTENT_BONUS,
	detectZoomClickCandidates,
	detectZoomDwellCandidates,
	SUGGESTION_SPACING_MS,
} from "./zoomSuggestionUtils";

describe("detectZoomClickCandidates", () => {
	it("creates a candidate for each spaced click", () => {
		const candidates = detectZoomClickCandidates(
			[
				{ timeMs: 1000, cx: 0.2, cy: 0.3 },
				{ timeMs: 4000, cx: 0.8, cy: 0.7 },
			],
			10_000,
		);

		expect(candidates).toHaveLength(2);
		expect(candidates[0]).toMatchObject({
			centerTimeMs: 1000,
			focus: { cx: 0.2, cy: 0.3 },
			strength: CLICK_CANDIDATE_STRENGTH,
		});
		expect(candidates[1].centerTimeMs).toBe(4000);
	});

	it("debounces rapid successive clicks", () => {
		const candidates = detectZoomClickCandidates(
			[
				{ timeMs: 1000, cx: 0.2, cy: 0.3 },
				{ timeMs: 1000 + CLICK_DEBOUNCE_MS - 1, cx: 0.21, cy: 0.31 },
				{ timeMs: 1000 + CLICK_DEBOUNCE_MS + 50, cx: 0.5, cy: 0.5 },
			],
			10_000,
		);

		expect(candidates).toHaveLength(2);
		expect(candidates[0].centerTimeMs).toBe(1000);
		expect(candidates[1].centerTimeMs).toBe(1000 + CLICK_DEBOUNCE_MS + 50);
	});
});

describe("buildAutoZoomSuggestions", () => {
	it("prefers click candidates over nearby dwells", () => {
		const dwellTelemetry = [
			{ timeMs: 900, cx: 0.1, cy: 0.1 },
			{ timeMs: 1100, cx: 0.1, cy: 0.1 },
			{ timeMs: 1400, cx: 0.1, cy: 0.1 },
		];
		const suggestions = buildAutoZoomSuggestions({
			cursorTelemetry: dwellTelemetry,
			clickPoints: [{ timeMs: 1200, cx: 0.75, cy: 0.25 }],
			totalMs: 10_000,
			existingRegions: [],
			defaultDurationMs: 1000,
		});

		expect(suggestions).toHaveLength(1);
		expect(suggestions[0].focus).toEqual({ cx: 0.75, cy: 0.25 });
		// Full zoom lands on the click (start = click - ZOOM_IN_OVERLAP).
		expect(suggestions[0].span.start).toBe(1000);
		expect(suggestions[0].span.end).toBe(2000);
	});

	it("builds suggestions from clicks alone when telemetry is sparse", () => {
		const suggestions = buildAutoZoomSuggestions({
			cursorTelemetry: [{ timeMs: 0, cx: 0.5, cy: 0.5 }],
			clickPoints: [
				{ timeMs: 2000, cx: 0.3, cy: 0.4 },
				{ timeMs: 2000 + SUGGESTION_SPACING_MS + 100, cx: 0.7, cy: 0.6 },
			],
			totalMs: 10_000,
			existingRegions: [],
			defaultDurationMs: 1000,
		});

		expect(suggestions).toHaveLength(2);
		expect(suggestions[0].focus).toEqual({ cx: 0.3, cy: 0.4 });
		expect(suggestions[1].focus).toEqual({ cx: 0.7, cy: 0.6 });
	});

	it("spaces accepted click suggestions", () => {
		const suggestions = buildAutoZoomSuggestions({
			cursorTelemetry: [],
			clickPoints: [
				{ timeMs: 1000, cx: 0.2, cy: 0.2 },
				{ timeMs: 1000 + SUGGESTION_SPACING_MS - 100, cx: 0.8, cy: 0.8 },
			],
			totalMs: 10_000,
			existingRegions: [],
			defaultDurationMs: 1000,
		});

		expect(suggestions).toHaveLength(1);
	});

	it("suggests from dwells when there are no clicks", () => {
		const samples = [
			{ timeMs: 0, cx: 0.5, cy: 0.5 },
			{ timeMs: 200, cx: 0.5, cy: 0.5 },
			{ timeMs: 500, cx: 0.5, cy: 0.5 },
			{ timeMs: 800, cx: 0.5, cy: 0.5 },
		];
		const dwells = detectZoomDwellCandidates(samples);
		expect(dwells.length).toBeGreaterThan(0);

		const suggestions = buildAutoZoomSuggestions({
			cursorTelemetry: samples,
			clickPoints: [],
			totalMs: 10_000,
			existingRegions: [],
			defaultDurationMs: 1000,
		});

		expect(suggestions.length).toBeGreaterThan(0);
		expect(suggestions[0].focus.cx).toBeCloseTo(0.5, 5);
	});

	it("boosts click-and-hold intent strength", () => {
		const clicks = detectZoomClickCandidates([{ timeMs: 1000, cx: 0.4, cy: 0.4 }], 10_000);
		const dwells = [
			{
				centerTimeMs: 1300,
				focus: { cx: 0.41, cy: 0.39 },
				strength: 600,
				kind: "dwell" as const,
			},
		];
		const boosted = applyClickHoldIntentBonus(clicks, dwells);
		expect(boosted[0].strength).toBeGreaterThan(
			CLICK_CANDIDATE_STRENGTH + CLICK_HOLD_INTENT_BONUS - 1,
		);
	});
});
