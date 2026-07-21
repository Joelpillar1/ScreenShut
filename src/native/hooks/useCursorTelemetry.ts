import { useEffect, useState } from "react";
import type { CursorTelemetryPoint } from "@/components/video-editor/types";
import { nativeBridgeClient } from "../client";

interface UseCursorTelemetryResult {
	samples: CursorTelemetryPoint[];
	loading: boolean;
	error: string | null;
}

interface TelemetryState {
	path: string | null;
	samples: CursorTelemetryPoint[];
	loading: boolean;
	error: string | null;
}

export function useCursorTelemetry(videoPath: string | null): UseCursorTelemetryResult {
	const [state, setState] = useState<TelemetryState>(() => ({
		path: videoPath,
		samples: [],
		loading: Boolean(videoPath),
		error: null,
	}));

	useEffect(() => {
		let cancelled = false;

		async function loadCursorTelemetry() {
			if (!videoPath) {
				setState({
					path: null,
					samples: [],
					loading: false,
					error: null,
				});
				return;
			}

			setState((prev) => ({
				...prev,
				path: videoPath,
				loading: true,
				error: null,
			}));

			try {
				const nextSamples = await nativeBridgeClient.cursor.getTelemetry(videoPath);
				if (!cancelled) {
					setState({
						path: videoPath,
						samples: nextSamples,
						loading: false,
						error: null,
					});
				}
			} catch (nextError) {
				if (!cancelled) {
					setState({
						path: videoPath,
						samples: [],
						loading: false,
						error:
							nextError instanceof Error ? nextError.message : "Failed to load cursor telemetry",
					});
				}
			}
		}

		loadCursorTelemetry();

		return () => {
			cancelled = true;
		};
	}, [videoPath]);

	// Treat a path mismatch as still loading so consumers never see a stale empty
	// result for the new path before the effect runs.
	const loading = state.loading || state.path !== videoPath;
	const samples = state.path === videoPath ? state.samples : [];
	const error = state.path === videoPath ? state.error : null;

	return {
		samples,
		loading,
		error,
	};
}
