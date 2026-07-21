import { useTimelineContext } from "dnd-timeline";
import { useEffect, useMemo, useRef, useState } from "react";

// Perceptual gamma – lifts quiet passages so one loud spike doesn't flatten the rest
const WAVEFORM_GAMMA = 0.55;

// Anthropic palette colors (coral/orange theme)
const FILL_TOP = "rgba(217, 119, 87, 0.82)"; // #d97757 vivid
const FILL_BOTTOM = "rgba(150, 68, 38, 0.75)"; // deep coral
const WAVEFORM_FILL = "rgba(255, 190, 160, 0.55)"; // lighter highlight for wave peaks
const WAVEFORM_STROKE = "rgba(255, 220, 200, 0.90)"; // bright edge stroke

export interface BackgroundWaveformProps {
	/** Pre-computed peaks: pairs of [min, max] per block (length = 2 * N). */
	peaks: Float32Array | null;
	videoDurationMs: number;
	/** Inset from canvas top so the waveform aligns with item content top. Defaults to 0. */
	topInset?: number;
	/** Inset from canvas bottom so the waveform aligns with item content bottom. Defaults to 0. */
	bottomInset?: number;
}

/**
 * Renders a DAW-style clip block: a solid coral-gradient fill with a centered,
 * mirror-symmetric waveform. Pass as the `background` prop of `<Row>`.
 * `pointer-events: none` keeps drag-to-create working.
 */
export default function BackgroundWaveform({
	peaks,
	videoDurationMs,
	topInset = 0,
	bottomInset = 0,
}: BackgroundWaveformProps) {
	const { range } = useTimelineContext();
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const [canvasSize, setCanvasSize] = useState({ w: 0, h: 0 });

	// Normalize against the track's own loudest peak
	const normFactor = useMemo(() => {
		if (!peaks || peaks.length === 0) return 0;
		let globalMax = 0;
		for (let i = 0; i < peaks.length; i++) {
			const a = Math.abs(peaks[i]);
			if (a > globalMax) globalMax = a;
		}
		return globalMax > 0 ? 1 / globalMax : 0;
	}, [peaks]);

	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const ro = new ResizeObserver((entries) => {
			const { width, height } = entries[0].contentRect;
			setCanvasSize({ w: width, h: height });
		});
		ro.observe(canvas);
		return () => ro.disconnect();
	}, []);

	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas || canvasSize.w <= 0 || canvasSize.h <= 0) return;

		const dpr = window.devicePixelRatio || 1;
		canvas.width = Math.round(canvasSize.w * dpr);
		canvas.height = Math.round(canvasSize.h * dpr);

		const ctx = canvas.getContext("2d");
		if (!ctx) return;

		ctx.scale(dpr, dpr);
		ctx.clearRect(0, 0, canvasSize.w, canvasSize.h);

		const W = canvasSize.w;
		const H = canvasSize.h;

		const topY = topInset;
		const bottomY = H - bottomInset;
		const drawHeight = bottomY - topY;
		if (drawHeight <= 0) return;

		// ── 1. Solid block background (dark base fill inside the clip area) ──
		const bgGrad = ctx.createLinearGradient(0, topY, 0, bottomY);
		bgGrad.addColorStop(0, "rgba(100, 35, 12, 0.70)");
		bgGrad.addColorStop(1, "rgba(70, 20, 5, 0.60)");
		ctx.fillStyle = bgGrad;
		ctx.fillRect(0, topY, W, drawHeight);

		// ── 2. Subtle vertical grain lines for texture ──
		ctx.fillStyle = "rgba(255,255,255,0.018)";
		for (let x = 0; x < W; x += 4) {
			ctx.fillRect(x, topY, 1, drawHeight);
		}

		// ── 3. Compute per-column amplitude ──
		const rangeMs = range.end - range.start;
		if (rangeMs <= 0 || videoDurationMs <= 0 || !peaks || peaks.length === 0 || normFactor === 0) {
			// No peaks yet — still render the solid block, skip waveform
			return;
		}

		const N = peaks.length / 2;
		const mid = topY + drawHeight / 2;
		const amp = (drawHeight / 2) * 0.82; // max half-height for wave

		const topEdge = new Float32Array(W);
		const botEdge = new Float32Array(W);

		for (let x = 0; x < W; x++) {
			const startMs = range.start + (x / W) * rangeMs;
			const endMs = range.start + ((x + 1) / W) * rangeMs;
			const lo = Math.max(0, Math.floor((startMs / videoDurationMs) * N));
			const hi = Math.min(N - 1, Math.ceil((endMs / videoDurationMs) * N));

			let absMax = 0;
			for (let i = lo; i <= hi; i++) {
				const a = Math.abs(peaks[i * 2]);
				const b = Math.abs(peaks[i * 2 + 1]);
				if (a > absMax) absMax = a;
				if (b > absMax) absMax = b;
			}
			const normalized = Math.min(1, absMax * normFactor);
			const display = normalized > 0 ? normalized ** WAVEFORM_GAMMA : 0;
			topEdge[x] = mid - display * amp;
			botEdge[x] = mid + display * amp;
		}

		// ── 4. Filled waveform body (coral gradient) ──
		const waveGrad = ctx.createLinearGradient(0, topY, 0, bottomY);
		waveGrad.addColorStop(0, FILL_TOP);
		waveGrad.addColorStop(0.5, "rgba(217, 119, 87, 0.65)");
		waveGrad.addColorStop(1, FILL_BOTTOM);

		ctx.beginPath();
		ctx.moveTo(0, topEdge[0]);
		for (let x = 1; x < W; x++) ctx.lineTo(x, topEdge[x]);
		for (let x = W - 1; x >= 0; x--) ctx.lineTo(x, botEdge[x]);
		ctx.closePath();
		ctx.fillStyle = waveGrad;
		ctx.fill();

		// ── 5. Inner highlight fill (lighter center peak glow) ──
		const hlGrad = ctx.createLinearGradient(0, topY, 0, bottomY);
		hlGrad.addColorStop(0, WAVEFORM_FILL);
		hlGrad.addColorStop(0.5, "rgba(255,200,175,0.10)");
		hlGrad.addColorStop(1, WAVEFORM_FILL);

		ctx.beginPath();
		ctx.moveTo(0, topEdge[0]);
		for (let x = 1; x < W; x++) ctx.lineTo(x, topEdge[x]);
		for (let x = W - 1; x >= 0; x--) ctx.lineTo(x, botEdge[x]);
		ctx.closePath();
		ctx.fillStyle = hlGrad;
		ctx.fill();

		// ── 6. Top edge stroke ──
		ctx.beginPath();
		ctx.moveTo(0, topEdge[0]);
		for (let x = 1; x < W; x++) ctx.lineTo(x, topEdge[x]);
		ctx.strokeStyle = WAVEFORM_STROKE;
		ctx.lineWidth = 1.5;
		ctx.stroke();

		// ── 7. Bottom edge stroke ──
		ctx.beginPath();
		ctx.moveTo(0, botEdge[0]);
		for (let x = 1; x < W; x++) ctx.lineTo(x, botEdge[x]);
		ctx.strokeStyle = WAVEFORM_STROKE;
		ctx.lineWidth = 1.5;
		ctx.stroke();

		// ── 8. Centre line ──
		ctx.beginPath();
		ctx.moveTo(0, mid);
		ctx.lineTo(W, mid);
		ctx.strokeStyle = "rgba(255,255,255,0.10)";
		ctx.lineWidth = 1;
		ctx.stroke();

		// ── 9. Outer block border glow ──
		const borderGrad = ctx.createLinearGradient(0, topY, 0, bottomY);
		borderGrad.addColorStop(0, "rgba(253, 186, 116, 0.55)");
		borderGrad.addColorStop(1, "rgba(217, 119, 87, 0.25)");
		ctx.strokeStyle = borderGrad;
		ctx.lineWidth = 1;
		ctx.strokeRect(0.5, topY + 0.5, W - 1, drawHeight - 1);
	}, [peaks, normFactor, range, canvasSize, videoDurationMs, topInset, bottomInset]);

	return <canvas ref={canvasRef} className="absolute inset-0 pointer-events-none w-full h-full" />;
}
