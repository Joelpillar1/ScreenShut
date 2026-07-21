import { ALL_FORMATS, BlobSource, CanvasSink, Input } from "mediabunny";
import { fromFileUrl } from "@/components/video-editor/projectPersistence";
import { loadFileAsArrayBuffer } from "@/lib/exporter/streamingDecoder";

/** Keep preview sharp on typical Studio canvases; 4K is scaled to this edge. */
export const WEBCODECS_PREVIEW_MAX_EDGE = 2560;

type WrappedCanvasLike = {
	canvas: HTMLCanvasElement | OffscreenCanvas;
	timestamp: number;
	duration: number;
};

/**
 * Studio preview decoder via WebCodecs (mediabunny CanvasSink).
 * HTMLVideoElement still drives audio + transport; this paints pixels so Chromium's
 * media pipeline can't freeze on long 4K progressive MP4s.
 *
 * Presentation time is tracked separately so cursor/zoom stay locked to the frame
 * on screen, not the (possibly ahead) HTML clock.
 */
export class WebCodecsPreviewSession {
	private input: Input | null = null;
	private sink: CanvasSink | null = null;
	private readonly outputCanvas: HTMLCanvasElement;
	private readonly outputCtx: CanvasRenderingContext2D | null;
	private generation = 0;
	private presentationTimeSec = 0;
	private closed = false;
	private loopToken = 0;
	private nativeWidth = 0;
	private nativeHeight = 0;
	private seekEpoch = 0;

	constructor() {
		this.outputCanvas = document.createElement("canvas");
		this.outputCtx = this.outputCanvas.getContext("2d", {
			alpha: false,
			desynchronized: true,
		});
	}

	get canvas(): HTMLCanvasElement {
		return this.outputCanvas;
	}

	get frameGeneration(): number {
		return this.generation;
	}

	/** Seconds of the frame currently drawn — use for cursor/zoom while this session is active. */
	get presentationTimeMs(): number {
		return this.presentationTimeSec * 1000;
	}

	get videoWidth(): number {
		return this.nativeWidth;
	}

	get videoHeight(): number {
		return this.nativeHeight;
	}

	static async create(
		videoUrl: string,
		maxEdge = WEBCODECS_PREVIEW_MAX_EDGE,
	): Promise<WebCodecsPreviewSession> {
		const session = new WebCodecsPreviewSession();
		await session.load(videoUrl, maxEdge);
		return session;
	}

	private async load(videoUrl: string, maxEdge: number): Promise<void> {
		const pathOrUrl = videoUrl.startsWith("file://") ? fromFileUrl(videoUrl) : videoUrl;
		const { data } = await loadFileAsArrayBuffer(pathOrUrl);
		if (this.closed) {
			return;
		}

		this.input = new Input({
			source: new BlobSource(new Blob([data])),
			formats: ALL_FORMATS,
		});
		const track = await this.input.getPrimaryVideoTrack();
		if (!track) {
			throw new Error("No video track found for WebCodecs preview");
		}

		this.nativeWidth = track.displayWidth;
		this.nativeHeight = track.displayHeight;
		const longest = Math.max(this.nativeWidth, this.nativeHeight);
		const scale = longest > maxEdge ? maxEdge / longest : 1;
		const width = Math.max(2, Math.round(this.nativeWidth * scale));
		const height = Math.max(2, Math.round(this.nativeHeight * scale));

		this.sink = new CanvasSink(track, { width });
		const first = (await this.sink.getCanvas(0)) as WrappedCanvasLike | null;
		if (first) {
			this.outputCanvas.width = Math.max(1, Number(first.canvas.width));
			this.outputCanvas.height = Math.max(1, Number(first.canvas.height));
			this.blit(first);
		} else {
			this.outputCanvas.width = width;
			this.outputCanvas.height = height;
		}
	}

	private blit(wrapped: WrappedCanvasLike): void {
		if (!this.outputCtx) {
			return;
		}
		this.outputCtx.drawImage(
			wrapped.canvas,
			0,
			0,
			this.outputCanvas.width,
			this.outputCanvas.height,
		);
		this.presentationTimeSec = wrapped.timestamp;
		this.generation += 1;
	}

	/** Force a frame for scrub/seek. */
	async paintAt(timestampSec: number): Promise<boolean> {
		if (this.closed || !this.sink) {
			return false;
		}
		this.seekEpoch += 1;
		const wrapped = (await this.sink.getCanvas(
			Math.max(0, timestampSec),
		)) as WrappedCanvasLike | null;
		if (this.closed || !wrapped) {
			return false;
		}
		this.blit(wrapped);
		return true;
	}

	/**
	 * Sequential decode loop: wait for the HTML clock, skip late frames, only
	 * restart on backward seeks (not when decode briefly lags).
	 */
	startClockSync(getTimeSec: () => number): void {
		const token = ++this.loopToken;
		void this.runSequentialLoop(token, getTimeSec);
	}

	stopClockSync(): void {
		this.loopToken += 1;
	}

	private async runSequentialLoop(token: number, getTimeSec: () => number): Promise<void> {
		if (!this.sink) {
			return;
		}

		let startSec = Math.max(0, getTimeSec());
		let seekEpochAtStart = this.seekEpoch;

		try {
			for await (const wrapped of this.sink.canvases(
				startSec,
			) as AsyncGenerator<WrappedCanvasLike>) {
				if (token !== this.loopToken || this.closed) {
					return;
				}
				if (this.seekEpoch !== seekEpochAtStart) {
					break;
				}

				const frameStart = wrapped.timestamp;
				const frameEnd = wrapped.timestamp + Math.max(wrapped.duration, 1 / 60);

				// Wait until the transport clock reaches this frame.
				while (token === this.loopToken && !this.closed) {
					if (this.seekEpoch !== seekEpochAtStart) {
						break;
					}
					const clock = Math.max(0, getTimeSec());
					// Backward seek → restart from the new position.
					if (clock + 0.12 < startSec || clock + 0.12 < this.presentationTimeSec - 0.05) {
						startSec = clock;
						seekEpochAtStart = this.seekEpoch;
						break;
					}
					if (clock + 0.02 >= frameStart) {
						break;
					}
					await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
				}

				if (token !== this.loopToken || this.closed) {
					return;
				}
				if (this.seekEpoch !== seekEpochAtStart) {
					break;
				}

				const clock = Math.max(0, getTimeSec());
				// Skip frames we've already passed (decode fell behind).
				if (clock > frameEnd + 0.05) {
					continue;
				}

				this.blit(wrapped);
				startSec = frameStart;
			}
		} catch (error) {
			if (token === this.loopToken && !this.closed) {
				console.warn("[WebCodecsPreview] sequential loop error:", error);
			}
		}

		if (token === this.loopToken && !this.closed) {
			await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
			if (token === this.loopToken && !this.closed) {
				void this.runSequentialLoop(token, getTimeSec);
			}
		}
	}

	close(): void {
		this.closed = true;
		this.loopToken += 1;
		try {
			this.input?.dispose();
		} catch {
			// ignore
		}
		this.input = null;
		this.sink = null;
		this.outputCanvas.width = 0;
		this.outputCanvas.height = 0;
	}
}
