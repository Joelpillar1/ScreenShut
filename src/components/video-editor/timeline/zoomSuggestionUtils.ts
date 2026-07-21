import type { CursorTelemetryPoint, ZoomFocus } from "../types";
import { ZOOM_IN_OVERLAP_MS } from "../videoPlayback/constants";

export const MIN_DWELL_DURATION_MS = 450;
export const MAX_DWELL_DURATION_MS = 2600;
export const DWELL_MOVE_THRESHOLD = 0.02;
/** Minimum spacing between two accepted suggestion centres. */
export const SUGGESTION_SPACING_MS = 1800;
/** Hold after the click once full zoom is reached. */
export const AUTO_ZOOM_HOLD_AFTER_CLICK_MS = 800;
/** Slightly longer hold for dwell-only attention moments. */
export const AUTO_ZOOM_HOLD_AFTER_DWELL_MS = 1000;
/**
 * Clicks outrank dwells when competing for nearby slots. Kept above
 * MAX_DWELL_DURATION_MS so intentional clicks always win ranking.
 */
export const CLICK_CANDIDATE_STRENGTH = MAX_DWELL_DURATION_MS + 1000;
/** Extra strength when a click is followed by a short dwell (click-and-hold intent). */
export const CLICK_HOLD_INTENT_BONUS = 800;
/** Ignore successive clicks closer than this (double-click / bounce). */
export const CLICK_DEBOUNCE_MS = 350;
/** Max zooms per minute of footage — keeps the Director pass cinematic. */
export const MAX_SUGGESTIONS_PER_MINUTE = 8;

export interface ZoomDwellCandidate {
	centerTimeMs: number;
	focus: ZoomFocus;
	strength: number;
	kind?: "click" | "dwell";
}

export type ZoomSuggestionCandidate = ZoomDwellCandidate;

export interface ZoomClickPoint {
	timeMs: number;
	cx: number;
	cy: number;
}

function normalizeTelemetrySample(
	sample: CursorTelemetryPoint,
	totalMs: number,
): CursorTelemetryPoint {
	return {
		timeMs: Math.max(0, Math.min(sample.timeMs, totalMs)),
		cx: Math.max(0, Math.min(sample.cx, 1)),
		cy: Math.max(0, Math.min(sample.cy, 1)),
		interactionType: sample.interactionType,
	};
}

export function normalizeCursorTelemetry(
	telemetry: CursorTelemetryPoint[],
	totalMs: number,
): CursorTelemetryPoint[] {
	return [...telemetry]
		.filter(
			(sample) =>
				Number.isFinite(sample.timeMs) && Number.isFinite(sample.cx) && Number.isFinite(sample.cy),
		)
		.sort((a, b) => a.timeMs - b.timeMs)
		.map((sample) => normalizeTelemetrySample(sample, totalMs));
}

function isClickInteractionType(interactionType: string | null | undefined): boolean {
	return (
		interactionType === "click" ||
		interactionType === "double-click" ||
		interactionType === "right-click" ||
		interactionType === "middle-click"
	);
}

export function detectZoomDwellCandidates(samples: CursorTelemetryPoint[]): ZoomDwellCandidate[] {
	if (samples.length < 2) {
		return [];
	}

	const dwellCandidates: ZoomDwellCandidate[] = [];
	let runStart = 0;

	const pushRunIfDwell = (startIndex: number, endIndexExclusive: number) => {
		if (endIndexExclusive - startIndex < 2) {
			return;
		}

		const start = samples[startIndex];
		const end = samples[endIndexExclusive - 1];
		const runDuration = end.timeMs - start.timeMs;
		if (runDuration < MIN_DWELL_DURATION_MS || runDuration > MAX_DWELL_DURATION_MS) {
			return;
		}

		const runSamples = samples.slice(startIndex, endIndexExclusive);
		const avgCx = runSamples.reduce((sum, sample) => sum + sample.cx, 0) / runSamples.length;
		const avgCy = runSamples.reduce((sum, sample) => sum + sample.cy, 0) / runSamples.length;

		dwellCandidates.push({
			centerTimeMs: Math.round((start.timeMs + end.timeMs) / 2),
			focus: { cx: avgCx, cy: avgCy },
			strength: runDuration,
			kind: "dwell",
		});
	};

	for (let index = 1; index < samples.length; index += 1) {
		const prev = samples[index - 1];
		const curr = samples[index];
		const distance = Math.hypot(curr.cx - prev.cx, curr.cy - prev.cy);

		if (distance > DWELL_MOVE_THRESHOLD) {
			pushRunIfDwell(runStart, index);
			runStart = index;
		}
	}
	pushRunIfDwell(runStart, samples.length);

	return dwellCandidates;
}

/**
 * Build zoom candidates from click points. Debounces rapid successive clicks
 * so a double-click yields a single suggestion.
 */
export function detectZoomClickCandidates(
	clicks: ZoomClickPoint[],
	totalMs: number,
): ZoomSuggestionCandidate[] {
	if (clicks.length === 0 || totalMs <= 0) {
		return [];
	}

	const normalized = clicks
		.filter(
			(click) =>
				Number.isFinite(click.timeMs) && Number.isFinite(click.cx) && Number.isFinite(click.cy),
		)
		.map((click) => ({
			timeMs: Math.max(0, Math.min(click.timeMs, totalMs)),
			cx: Math.max(0, Math.min(click.cx, 1)),
			cy: Math.max(0, Math.min(click.cy, 1)),
		}))
		.sort((a, b) => a.timeMs - b.timeMs);

	const candidates: ZoomSuggestionCandidate[] = [];
	for (const click of normalized) {
		const previous = candidates[candidates.length - 1];
		if (previous && click.timeMs - previous.centerTimeMs < CLICK_DEBOUNCE_MS) {
			continue;
		}
		candidates.push({
			centerTimeMs: Math.round(click.timeMs),
			focus: { cx: click.cx, cy: click.cy },
			strength: CLICK_CANDIDATE_STRENGTH,
			kind: "click",
		});
	}

	return candidates;
}

/** Prefer explicit click points; fall back to interactionType on telemetry samples. */
export function extractZoomClickPoints(options: {
	clickPoints?: ZoomClickPoint[];
	cursorTelemetry?: CursorTelemetryPoint[];
}): ZoomClickPoint[] {
	const { clickPoints, cursorTelemetry } = options;
	if (clickPoints && clickPoints.length > 0) {
		return clickPoints;
	}

	if (!cursorTelemetry || cursorTelemetry.length === 0) {
		return [];
	}

	return cursorTelemetry
		.filter((sample) => isClickInteractionType(sample.interactionType))
		.map((sample) => ({
			timeMs: sample.timeMs,
			cx: sample.cx,
			cy: sample.cy,
		}));
}

/**
 * Boost clicks that are followed by a short dwell nearby — classic "click and look" intent.
 */
export function applyClickHoldIntentBonus(
	clickCandidates: ZoomSuggestionCandidate[],
	dwellCandidates: ZoomSuggestionCandidate[],
): ZoomSuggestionCandidate[] {
	if (clickCandidates.length === 0 || dwellCandidates.length === 0) {
		return clickCandidates;
	}

	return clickCandidates.map((click) => {
		const matchingDwell = dwellCandidates.find((dwell) => {
			const dt = dwell.centerTimeMs - click.centerTimeMs;
			if (dt < -100 || dt > 900) {
				return false;
			}
			return Math.hypot(dwell.focus.cx - click.focus.cx, dwell.focus.cy - click.focus.cy) < 0.08;
		});
		if (!matchingDwell) {
			return click;
		}
		return {
			...click,
			strength: click.strength + CLICK_HOLD_INTENT_BONUS + matchingDwell.strength * 0.25,
		};
	});
}

function selectSuggestionsFromCandidates(options: {
	candidates: ZoomSuggestionCandidate[];
	totalMs: number;
	existingRegions: { startMs: number; endMs: number }[];
	defaultDuration: number;
}): AutoZoomSuggestion[] {
	const { candidates, totalMs, existingRegions, defaultDuration } = options;
	if (candidates.length === 0) {
		return [];
	}

	const reservedSpans = existingRegions
		.map((region) => ({ start: region.startMs, end: region.endMs }))
		.sort((a, b) => a.start - b.start);

	const sortedCandidates = [...candidates].sort((a, b) => {
		if (b.strength !== a.strength) {
			return b.strength - a.strength;
		}
		return a.centerTimeMs - b.centerTimeMs;
	});
	const acceptedCenters: number[] = [];
	const suggestions: AutoZoomSuggestion[] = [];
	const maxSuggestions = Math.max(1, Math.ceil((totalMs / 60_000) * MAX_SUGGESTIONS_PER_MINUTE));

	for (const candidate of sortedCandidates) {
		if (suggestions.length >= maxSuggestions) {
			break;
		}

		const tooCloseToAccepted = acceptedCenters.some(
			(center) => Math.abs(center - candidate.centerTimeMs) < SUGGESTION_SPACING_MS,
		);
		if (tooCloseToAccepted) {
			continue;
		}

		// Place the region so full zoom lands on the moment (playback reaches
		// strength=1 at startMs + ZOOM_IN_OVERLAP_MS), then hold briefly after.
		const baseHold =
			candidate.kind === "dwell" ? AUTO_ZOOM_HOLD_AFTER_DWELL_MS : AUTO_ZOOM_HOLD_AFTER_CLICK_MS;
		const holdMs = Math.max(defaultDuration, baseHold);
		const candidateStart = Math.max(
			0,
			Math.min(
				Math.round(candidate.centerTimeMs - ZOOM_IN_OVERLAP_MS),
				Math.max(0, totalMs - holdMs),
			),
		);
		const candidateEnd = Math.min(totalMs, candidateStart + holdMs);
		const hasOverlap = reservedSpans.some(
			(span) => candidateEnd > span.start && candidateStart < span.end,
		);
		if (hasOverlap) {
			continue;
		}

		reservedSpans.push({ start: candidateStart, end: candidateEnd });
		acceptedCenters.push(candidate.centerTimeMs);
		suggestions.push({
			span: { start: candidateStart, end: candidateEnd },
			focus: candidate.focus,
		});
	}

	return suggestions.sort((a, b) => a.span.start - b.span.start);
}

export interface AutoZoomSuggestion {
	span: { start: number; end: number };
	focus: ZoomFocus;
}

/**
 * Build non-overlapping zoom suggestions from cursor clicks (preferred) and
 * dwell moments. Rank clicks above dwells, boost click-and-hold intent, pace
 * by SUGGESTION_SPACING_MS and MAX_SUGGESTIONS_PER_MINUTE.
 */
export function buildAutoZoomSuggestions(options: {
	cursorTelemetry: CursorTelemetryPoint[];
	clickPoints?: ZoomClickPoint[];
	totalMs: number;
	existingRegions: { startMs: number; endMs: number }[];
	defaultDurationMs: number;
}): AutoZoomSuggestion[] {
	const { cursorTelemetry, clickPoints, totalMs, existingRegions, defaultDurationMs } = options;
	if (totalMs <= 0) {
		return [];
	}

	const defaultDuration = Math.min(defaultDurationMs, totalMs);
	if (defaultDuration <= 0) {
		return [];
	}

	const normalizedSamples = normalizeCursorTelemetry(cursorTelemetry, totalMs);
	const resolvedClicks = extractZoomClickPoints({
		clickPoints,
		cursorTelemetry: normalizedSamples,
	});
	const clickCandidates = detectZoomClickCandidates(resolvedClicks, totalMs);
	const dwellCandidates = detectZoomDwellCandidates(normalizedSamples);
	const boostedClicks = applyClickHoldIntentBonus(clickCandidates, dwellCandidates);
	const candidates = [...boostedClicks, ...dwellCandidates];

	if (candidates.length === 0) {
		return [];
	}

	return selectSuggestionsFromCandidates({
		candidates,
		totalMs,
		existingRegions,
		defaultDuration,
	});
}
