/**
 * Studio preview frame pump: draw the <video> into a capped canvas so Pixi never
 * uploads native 4K VideoSource textures (which stall mid-playback in Chromium).
 * The canvas also forces a frame readback even when the video element is opacity:0.
 */

export const PREVIEW_MAX_EDGE = 2560;

export function resolvePreviewCanvasSize(
	videoWidth: number,
	videoHeight: number,
	maxEdge = PREVIEW_MAX_EDGE,
): { width: number; height: number; scale: number } {
	const w = Math.max(1, Math.round(videoWidth));
	const h = Math.max(1, Math.round(videoHeight));
	const longest = Math.max(w, h);
	const scale = longest > maxEdge ? maxEdge / longest : 1;
	return {
		width: Math.max(1, Math.round(w * scale)),
		height: Math.max(1, Math.round(h * scale)),
		scale,
	};
}

export function createPreviewFramePump(video: HTMLVideoElement, options?: { maxEdge?: number }) {
	const maxEdge = options?.maxEdge ?? PREVIEW_MAX_EDGE;
	const canvas = document.createElement("canvas");
	const ctx = canvas.getContext("2d", {
		alpha: false,
		desynchronized: true,
	});
	let lastPaintedTime = Number.NaN;
	let lastWidth = 0;

	const resizeToVideo = () => {
		const vw = video.videoWidth;
		const vh = video.videoHeight;
		if (!vw || !vh || !ctx) {
			return false;
		}
		const size = resolvePreviewCanvasSize(vw, vh, maxEdge);
		if (canvas.width !== size.width || canvas.height !== size.height) {
			canvas.width = size.width;
			canvas.height = size.height;
			lastWidth = size.width;
			lastPaintedTime = Number.NaN;
		}
		return true;
	};

	/**
	 * Draw the current decoded frame. Returns true when the canvas pixels changed
	 * (or were force-refreshed) and the Pixi CanvasSource should call update().
	 */
	const paint = (force = false): boolean => {
		if (!ctx) {
			return false;
		}
		if (!resizeToVideo()) {
			return false;
		}
		if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
			return false;
		}
		const time = video.currentTime;
		if (!force && time === lastPaintedTime && lastWidth === canvas.width) {
			return false;
		}
		try {
			ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
			lastPaintedTime = time;
			return true;
		} catch {
			// decode / tainted edge cases — keep last good frame
			return false;
		}
	};

	return {
		canvas,
		paint,
		resizeToVideo,
		destroy: () => {
			canvas.width = 0;
			canvas.height = 0;
		},
	};
}

export type PreviewFramePump = ReturnType<typeof createPreviewFramePump>;
