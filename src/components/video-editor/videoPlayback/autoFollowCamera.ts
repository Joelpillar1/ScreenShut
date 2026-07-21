import type { ZoomFocus } from "../types";
import { AUTO_FOLLOW_PARAMS } from "./constants";
import { advanceFollowFocus, type FollowParams } from "./cursorFollowUtils";

/**
 * Shared auto-follow phase for Studio preview and export.
 * Full zoom: spring toward cursor. Zoom-in: snap to raw so the landing target is exact.
 * Zoom-out: keep smoothing so the camera doesn't pop.
 */
export function advanceAutoFollowPhase(options: {
	prevSmoothed: ZoomFocus | null;
	raw: ZoomFocus;
	targetProgress: number;
	prevTargetProgress: number;
	dtMs: number;
	/** When false (paused/seek/scrub), snap to raw instead of springing. */
	animating: boolean;
	params?: FollowParams;
}): { focus: ZoomFocus; smoothed: ZoomFocus } {
	const params = options.params ?? AUTO_FOLLOW_PARAMS;
	const { raw, targetProgress, prevTargetProgress, dtMs, animating } = options;
	const isZoomingIn = targetProgress < 0.999 && targetProgress >= prevTargetProgress;

	if (targetProgress >= 0.999) {
		const prev = options.prevSmoothed ?? raw;
		const smoothed = animating ? advanceFollowFocus(prev, raw, dtMs, params) : raw;
		return { focus: smoothed, smoothed };
	}

	if (isZoomingIn) {
		return { focus: raw, smoothed: raw };
	}

	const prev = options.prevSmoothed ?? raw;
	const smoothed = animating ? advanceFollowFocus(prev, raw, dtMs, params) : raw;
	return { focus: smoothed, smoothed };
}
