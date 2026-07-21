import { VideoOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export function WebcamPreview() {
	const videoRef = useRef<HTMLVideoElement | null>(null);
	const [deviceId, setDeviceId] = useState<string | null>(() => {
		return new URLSearchParams(window.location.search).get("deviceId");
	});
	const [error, setError] = useState<string | null>(null);

	// Sync device ID from IPC
	useEffect(() => {
		if (!window.electronAPI?.onWebcamDeviceChanged) return;
		const unsubscribe = window.electronAPI.onWebcamDeviceChanged((nextId) => {
			setDeviceId(nextId);
		});
		return () => unsubscribe();
	}, []);

	// Acquire stream
	useEffect(() => {
		let cancelled = false;
		let activeStream: MediaStream | null = null;

		const startCamera = async () => {
			setError(null);
			try {
				const constraints: MediaStreamConstraints = {
					audio: false,
					video: deviceId ? { deviceId: { exact: deviceId } } : true,
				};

				const stream = await navigator.mediaDevices.getUserMedia(constraints);
				if (cancelled) {
					stream.getTracks().forEach((track) => track.stop());
					return;
				}

				activeStream = stream;
				if (videoRef.current) {
					videoRef.current.srcObject = stream;
				}
			} catch (err) {
				if (!cancelled) {
					console.error("Webcam preview access failed:", err);
					setError(String(err));
				}
			}
		};

		startCamera();

		return () => {
			cancelled = true;
			if (activeStream) {
				activeStream.getTracks().forEach((track) => track.stop());
			}
		};
	}, [deviceId]);

	return (
		<div
			style={
				{
					WebkitAppRegion: "drag",
					transform: "translateZ(0)",
				} as React.CSSProperties
			}
			className="w-screen h-screen rounded-[24px] overflow-hidden bg-black/90 border border-white/[0.12] shadow-2xl flex items-center justify-center select-none cursor-grab active:cursor-grabbing relative"
		>
			{error ? (
				<div className="flex flex-col items-center justify-center text-white/40 gap-1 p-3 text-center">
					<VideoOff size={22} />
					<span className="text-[9px] font-semibold">No Camera</span>
				</div>
			) : (
				<video
					ref={videoRef}
					autoPlay
					playsInline
					muted
					className="w-full h-full object-cover scale-x-[-1] rounded-[24px]"
				/>
			)}
		</div>
	);
}
