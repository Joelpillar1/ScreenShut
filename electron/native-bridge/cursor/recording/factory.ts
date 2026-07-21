import type { Rectangle } from "electron";
import { MacNativeCursorRecordingSession } from "./macNativeCursorRecordingSession";
import type { CursorRecordingSession } from "./session";
import { TelemetryRecordingSession } from "./telemetryRecordingSession";
import { isWindowsCursorSamplerAvailable } from "./windowsCursorSamplerPath";
import { WindowsNativeRecordingSession } from "./windowsNativeRecordingSession";

interface CreateCursorRecordingSessionOptions {
	getDisplayBounds: () => Rectangle | null;
	maxSamples: number;
	platform: NodeJS.Platform;
	sampleIntervalMs: number;
	sourceId?: string | null;
	startTimeMs?: number;
}

export function createCursorRecordingSession(
	options: CreateCursorRecordingSessionOptions,
): CursorRecordingSession {
	if (options.platform === "win32") {
		if (isWindowsCursorSamplerAvailable()) {
			return new WindowsNativeRecordingSession({
				getDisplayBounds: options.getDisplayBounds,
				maxSamples: options.maxSamples,
				sampleIntervalMs: options.sampleIntervalMs,
				sourceId: options.sourceId,
				startTimeMs: options.startTimeMs,
			});
		}

		// Dev machines without `npm run build:native:win` still get position
		// telemetry (dwells / auto-zoom) via Electron's screen API. Clicks need
		// cursor-sampler.exe.
		console.warn(
			"[cursor] Windows cursor-sampler.exe not found; falling back to Electron position telemetry. Run `npm run build:native:win` for click tracking and native cursor assets.",
		);
		return new TelemetryRecordingSession({
			getDisplayBounds: options.getDisplayBounds,
			maxSamples: options.maxSamples,
			sampleIntervalMs: options.sampleIntervalMs,
			startTimeMs: options.startTimeMs,
			trackMouseButtons: true,
		});
	}

	if (options.platform === "darwin") {
		return new MacNativeCursorRecordingSession({
			getDisplayBounds: options.getDisplayBounds,
			maxSamples: options.maxSamples,
			sampleIntervalMs: options.sampleIntervalMs,
			startTimeMs: options.startTimeMs,
		});
	}

	// Linux: capture cursor positions via Electron's `screen` API on an interval.
	// No cursor sprites/assets and no clicks, just position telemetry.
	return new TelemetryRecordingSession({
		getDisplayBounds: options.getDisplayBounds,
		maxSamples: options.maxSamples,
		sampleIntervalMs: options.sampleIntervalMs,
		startTimeMs: options.startTimeMs,
	});
}
