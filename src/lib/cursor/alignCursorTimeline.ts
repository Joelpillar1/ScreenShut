/**
 * Align cursor sample times onto the video timeline.
 * Samples are recorded on a wall clock that starts before the first encoded
 * frame; subtract that lead-in, then clamp to the finished video duration.
 */
export function alignCursorSampleTimes<T extends { timeMs: number }>(
	samples: T[],
	options: { offsetMs?: number; durationMs?: number | null },
): T[] {
	const offsetMs =
		typeof options.offsetMs === "number" && Number.isFinite(options.offsetMs)
			? Math.max(0, options.offsetMs)
			: 0;
	const durationMs =
		typeof options.durationMs === "number" &&
		Number.isFinite(options.durationMs) &&
		options.durationMs > 0
			? options.durationMs
			: null;

	return samples
		.map((sample) => {
			let timeMs = Math.max(0, sample.timeMs - offsetMs);
			if (durationMs != null) {
				timeMs = Math.min(timeMs, durationMs);
			}
			return { ...sample, timeMs };
		})
		.sort((a, b) => a.timeMs - b.timeMs);
}
