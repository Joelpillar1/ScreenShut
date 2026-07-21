import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { type Rectangle, screen } from "electron";
import type { CursorRecordingData, CursorRecordingSample } from "../../../../src/native/contracts";
import type { CursorRecordingSession } from "./session";

interface TelemetryRecordingSessionOptions {
	getDisplayBounds: () => Rectangle | null;
	maxSamples: number;
	sampleIntervalMs: number;
	startTimeMs?: number;
	/**
	 * When true on Windows, tag samples with click/mouseup via a lightweight
	 * PowerShell GetAsyncKeyState poller (used when cursor-sampler.exe is missing).
	 */
	trackMouseButtons?: boolean;
}

function clamp(value: number, min: number, max: number) {
	return Math.min(max, Math.max(min, value));
}

/**
 * Long-lived PowerShell that prints "1" / "0" each interval for left-button down.
 * Compiled Add-Type once at startup; cheap to poll thereafter.
 */
function createWindowsButtonPoller(sampleIntervalMs: number): ChildProcessWithoutNullStreams {
	const interval = Math.max(8, Math.round(sampleIntervalMs));
	const script = `
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class OpenscreenMouse {
  [DllImport("user32.dll")]
  public static extern short GetAsyncKeyState(int vKey);
}
"@
[void][OpenscreenMouse]::GetAsyncKeyState(0x01)
while ($true) {
  $down = ([OpenscreenMouse]::GetAsyncKeyState(0x01) -band 0x8000) -ne 0
  if ($down) { Write-Output "1" } else { Write-Output "0" }
  Start-Sleep -Milliseconds ${interval}
}
`.trim();

	return spawn(
		"powershell.exe",
		["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script],
		{
			stdio: ["ignore", "pipe", "pipe"],
			windowsHide: true,
		},
	);
}

export class TelemetryRecordingSession implements CursorRecordingSession {
	private samples: CursorRecordingSample[] = [];
	private interval: NodeJS.Timeout | null = null;
	private startTimeMs = 0;
	private previousLeftButtonDown = false;
	private latestLeftButtonDown = false;
	private buttonPoller: ChildProcessWithoutNullStreams | null = null;
	private buttonLineBuffer = "";

	constructor(private readonly options: TelemetryRecordingSessionOptions) {}

	async start(): Promise<void> {
		this.samples = [];
		this.startTimeMs = this.options.startTimeMs ?? Date.now();
		this.previousLeftButtonDown = false;
		this.latestLeftButtonDown = false;
		this.buttonLineBuffer = "";

		if (this.options.trackMouseButtons && process.platform === "win32") {
			this.startButtonPoller();
		}

		this.captureSample();
		this.interval = setInterval(() => {
			this.captureSample();
		}, this.options.sampleIntervalMs);
	}

	async stop(): Promise<CursorRecordingData> {
		if (this.interval) {
			clearInterval(this.interval);
			this.interval = null;
		}
		this.stopButtonPoller();

		return {
			version: 2,
			provider: "none",
			samples: this.samples,
			assets: [],
		};
	}

	private startButtonPoller() {
		try {
			const child = createWindowsButtonPoller(this.options.sampleIntervalMs);
			this.buttonPoller = child;
			child.stdout.setEncoding("utf8");
			child.stdout.on("data", (chunk: string) => {
				this.buttonLineBuffer += chunk;
				const lines = this.buttonLineBuffer.split(/\r?\n/);
				this.buttonLineBuffer = lines.pop() ?? "";
				for (const line of lines) {
					const trimmed = line.trim();
					if (trimmed === "1") {
						this.latestLeftButtonDown = true;
					} else if (trimmed === "0") {
						this.latestLeftButtonDown = false;
					}
				}
			});
			child.stderr.setEncoding("utf8");
			child.stderr.on("data", (chunk: string) => {
				const message = chunk.trim();
				if (message) {
					console.warn("[cursor-telemetry-buttons]", message);
				}
			});
			child.once("exit", () => {
				this.buttonPoller = null;
			});
		} catch (error) {
			console.warn("[cursor] Failed to start Windows button poller:", error);
			this.buttonPoller = null;
		}
	}

	private stopButtonPoller() {
		const child = this.buttonPoller;
		this.buttonPoller = null;
		if (!child || child.killed) {
			return;
		}
		try {
			child.kill();
		} catch {
			// ignore
		}
	}

	private captureSample() {
		const cursor = screen.getCursorScreenPoint();
		const display = this.options.getDisplayBounds() ?? screen.getDisplayNearestPoint(cursor).bounds;
		const width = Math.max(1, display.width);
		const height = Math.max(1, display.height);

		let interactionType: CursorRecordingSample["interactionType"] = "move";
		if (this.buttonPoller) {
			const leftButtonDown = this.latestLeftButtonDown;
			if (leftButtonDown && !this.previousLeftButtonDown) {
				interactionType = "click";
			} else if (!leftButtonDown && this.previousLeftButtonDown) {
				interactionType = "mouseup";
			}
			this.previousLeftButtonDown = leftButtonDown;
		}

		this.samples.push({
			timeMs: Math.max(0, Date.now() - this.startTimeMs),
			cx: clamp((cursor.x - display.x) / width, 0, 1),
			cy: clamp((cursor.y - display.y) / height, 0, 1),
			visible: true,
			interactionType,
		});

		if (this.samples.length > this.options.maxSamples) {
			this.samples.shift();
		}
	}
}
