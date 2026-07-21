import { useEffect, useState } from "react";
import type { CursorRecordingData } from "@/native/contracts";
import { nativeBridgeClient } from "../client";

interface UseCursorRecordingDataResult {
	data: CursorRecordingData | null;
	loading: boolean;
	error: string | null;
}

interface RecordingDataState {
	path: string | null;
	data: CursorRecordingData | null;
	loading: boolean;
	error: string | null;
}

export function useCursorRecordingData(videoPath: string | null): UseCursorRecordingDataResult {
	const [state, setState] = useState<RecordingDataState>(() => ({
		path: videoPath,
		data: null,
		loading: Boolean(videoPath),
		error: null,
	}));

	useEffect(() => {
		let cancelled = false;

		async function loadCursorRecordingData() {
			if (!videoPath) {
				setState({
					path: null,
					data: null,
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
				const nextData = await nativeBridgeClient.cursor.getRecordingData(videoPath);
				if (!cancelled) {
					setState({
						path: videoPath,
						data: nextData,
						loading: false,
						error: null,
					});
				}
			} catch (nextError) {
				if (!cancelled) {
					setState({
						path: videoPath,
						data: null,
						loading: false,
						error:
							nextError instanceof Error
								? nextError.message
								: "Failed to load cursor recording data",
					});
				}
			}
		}

		loadCursorRecordingData();

		return () => {
			cancelled = true;
		};
	}, [videoPath]);

	// Treat a path mismatch as still loading so consumers never see a stale empty
	// result for the new path before the effect runs.
	const loading = state.loading || state.path !== videoPath;
	const data = state.path === videoPath ? state.data : null;
	const error = state.path === videoPath ? state.error : null;

	return {
		data,
		loading,
		error,
	};
}
