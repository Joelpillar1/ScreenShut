import {
	AppWindow,
	ChevronDown,
	Clapperboard,
	GripVertical,
	Loader2,
	Mic,
	MicOff,
	Minus,
	Monitor,
	MousePointer,
	Pause,
	Play,
	RotateCcw,
	Scan,
	Trash2,
	Video,
	VideoOff,
	Volume2,
	VolumeX,
	X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useScopedT } from "@/contexts/I18nContext";
import { nativeBridgeClient } from "@/native";
import { useAudioLevelMeter } from "../../hooks/useAudioLevelMeter";
import { useCameraDevices } from "../../hooks/useCameraDevices";
import { useMicrophoneDevices } from "../../hooks/useMicrophoneDevices";
import { useScreenRecorder } from "../../hooks/useScreenRecorder";
import { requestCameraAccess } from "../../lib/requestCameraAccess";
import { formatTimePadded } from "../../utils/timeUtils";
import { AudioLevelMeter } from "../ui/audio-level-meter";
import styles from "./LaunchWindow.module.css";
import { openSourceSelectorWithPermissionRetry } from "./openSourceSelectorFlow";

// Vertical tray gap (px) for floating overlays above the HUD bar
const HUD_DEVICE_POPUP_GAP = 20;

export function LaunchWindow() {
	const t = useScopedT("launch");

	const {
		recording,
		paused,
		finalizing,
		elapsedSeconds,
		toggleRecording,
		togglePaused,
		canPauseRecording,
		restartRecording,
		cancelRecording,
		microphoneEnabled,
		setMicrophoneEnabled,
		microphoneDeviceId,
		setMicrophoneDeviceId,
		setMicrophoneDeviceName,
		systemAudioEnabled,
		setSystemAudioEnabled,
		webcamEnabled,
		setWebcamEnabled,
		webcamDeviceId,
		setWebcamDeviceId,
		setWebcamDeviceName,
		cursorCaptureMode,
		setCursorCaptureMode,
	} = useScreenRecorder();

	const showMicControls = microphoneEnabled && !recording;
	const showWebcamControls = webcamEnabled && !recording;

	const [isMicHovered, setIsMicHovered] = useState(false);
	const [isMicFocused, setIsMicFocused] = useState(false);
	const micExpanded = isMicHovered || isMicFocused;

	const [isWebcamHovered, setIsWebcamHovered] = useState(false);
	const [isWebcamFocused, setIsWebcamFocused] = useState(false);
	const webcamExpanded = isWebcamHovered || isWebcamFocused;

	const hudBarRef = useRef<HTMLDivElement | null>(null);
	const deviceSelectorRef = useRef<HTMLDivElement | null>(null);
	const [hudBarHeight, setHudBarHeight] = useState(0);
	const [supportsCursorModeToggle, setSupportsCursorModeToggle] = useState(false);

	const {
		devices: micDevices,
		selectedDeviceId: selectedMicId,
		setSelectedDeviceId: setSelectedMicId,
	} = useMicrophoneDevices(microphoneEnabled);
	const {
		devices: cameraDevices,
		selectedDeviceId: selectedCameraId,
		setSelectedDeviceId: setSelectedCameraId,
		isLoading: isCameraDevicesLoading,
		error: cameraDevicesError,
	} = useCameraDevices(webcamEnabled);

	const selectedMicLabel =
		micDevices.find((d) => d.deviceId === (microphoneDeviceId || selectedMicId))?.label ||
		t("audio.defaultMicrophone");
	const selectedCameraDevice = cameraDevices.find(
		(d) => d.deviceId === (webcamDeviceId || selectedCameraId),
	);
	const selectedCameraLabel = isCameraDevicesLoading
		? t("webcam.searching")
		: cameraDevicesError
			? t("webcam.unavailable")
			: cameraDevices.length === 0
				? t("webcam.noneFound")
				: selectedCameraDevice?.label || t("webcam.defaultCamera");

	const { level } = useAudioLevelMeter({
		enabled: showMicControls,
		deviceId: microphoneDeviceId,
	});

	useEffect(() => {
		if (selectedMicId && selectedMicId !== "default") {
			setMicrophoneDeviceId(selectedMicId);
			setMicrophoneDeviceName(micDevices.find((d) => d.deviceId === selectedMicId)?.label);
		}
	}, [selectedMicId, micDevices, setMicrophoneDeviceId, setMicrophoneDeviceName]);

	useEffect(() => {
		if (selectedCameraId) {
			setWebcamDeviceId(selectedCameraId);
			setWebcamDeviceName(cameraDevices.find((d) => d.deviceId === selectedCameraId)?.label);
		}
	}, [selectedCameraId, cameraDevices, setWebcamDeviceId, setWebcamDeviceName]);

	useEffect(() => {
		let cancelled = false;
		nativeBridgeClient.system
			.getPlatform()
			.then((platform) => {
				if (!cancelled) {
					setSupportsCursorModeToggle(platform === "win32" || platform === "darwin");
				}
			})
			.catch(() => {
				if (!cancelled) {
					setSupportsCursorModeToggle(false);
				}
			});

		return () => {
			cancelled = true;
		};
	}, []);

	useEffect(() => {
		if (!import.meta.env.DEV) {
			return;
		}

		void requestCameraAccess().catch((error) => {
			console.warn("Failed to trigger camera access request during development:", error);
		});
	}, []);

	// Resize the overlay window to fit content
	const lastHudSizeRef = useRef({ width: 0, height: 0 });
	const measureHudSize = useCallback(() => {
		const barEl = hudBarRef.current;
		if (!barEl || !window.electronAPI?.setHudOverlaySize) return;

		const SIDE_MARGIN = 24;
		const TOP_MARGIN = 72; // room for toasts above the bar without covering it
		const MIN_WIDTH = 220;

		const viewportHeight = window.innerHeight;

		let topFromBottom = viewportHeight - barEl.getBoundingClientRect().bottom + barEl.scrollHeight;
		let halfWidth = barEl.scrollWidth / 2;

		if (deviceSelectorRef.current) {
			const rect = deviceSelectorRef.current.getBoundingClientRect();
			if (rect.width !== 0 || rect.height !== 0) {
				const popupBottomOffset = barEl.scrollHeight + HUD_DEVICE_POPUP_GAP + 10;
				topFromBottom = Math.max(topFromBottom, popupBottomOffset + rect.height);
				halfWidth = Math.max(halfWidth, rect.width / 2);
			}
		}

		setHudBarHeight((prev) => {
			const next = Math.round(barEl.scrollHeight);
			return Math.abs(prev - next) > 1 ? next : prev;
		});

		const width = Math.max(MIN_WIDTH, Math.ceil(halfWidth * 2) + SIDE_MARGIN);
		const height = Math.ceil(topFromBottom) + TOP_MARGIN;
		if (width === lastHudSizeRef.current.width && height === lastHudSizeRef.current.height) {
			return;
		}
		lastHudSizeRef.current = { width, height };
		window.electronAPI.setHudOverlaySize(width, height);
	}, []);

	// Observe sizing changes
	const hudResizeObserverRef = useRef<ResizeObserver | null>(null);
	useEffect(() => {
		const observer = new ResizeObserver(() => measureHudSize());
		hudResizeObserverRef.current = observer;
		if (hudBarRef.current) observer.observe(hudBarRef.current);
		if (deviceSelectorRef.current) observer.observe(deviceSelectorRef.current);
		measureHudSize();
		return () => {
			observer.disconnect();
			hudResizeObserverRef.current = null;
		};
	}, [measureHudSize]);

	// Finalizing swaps to a wider single-line pill; remeasure so the overlay
	// window expands before the text would wrap in the previous narrow bounds.
	useEffect(() => {
		measureHudSize();
	}, [finalizing, measureHudSize]);

	const observeHudElement = useCallback(
		<T extends HTMLElement>(el: T | null, ref: React.MutableRefObject<T | null>) => {
			const observer = hudResizeObserverRef.current;
			if (ref.current && observer) observer.unobserve(ref.current);
			ref.current = el;
			if (el && observer) observer.observe(el);
			measureHudSize();
		},
		[measureHudSize],
	);
	const setHudBarEl = useCallback(
		(el: HTMLDivElement | null) => observeHudElement(el, hudBarRef),
		[observeHudElement],
	);
	const setDeviceSelectorEl = useCallback(
		(el: HTMLDivElement | null) => observeHudElement(el, deviceSelectorRef),
		[observeHudElement],
	);

	const hudMouseEventsEnabledRef = useRef<boolean | undefined>(undefined);
	const setHudMouseEventsEnabled = useCallback((enabled: boolean) => {
		if (hudMouseEventsEnabledRef.current === enabled) {
			return;
		}
		hudMouseEventsEnabledRef.current = enabled;
		window.electronAPI?.setHudOverlayIgnoreMouseEvents?.(!enabled);
	}, []);

	useEffect(() => {
		setHudMouseEventsEnabled(false);
		return () => {
			window.electronAPI?.setHudOverlayIgnoreMouseEvents?.(false);
		};
	}, [setHudMouseEventsEnabled]);

	const [selectedSourceObj, setSelectedSourceObj] = useState<ProcessedDesktopSource | null>(null);
	const [hasSelectedSource, setHasSelectedSource] = useState(false);

	useEffect(() => {
		const checkSelectedSource = async () => {
			if (window.electronAPI) {
				const source = await window.electronAPI.getSelectedSource();
				if (source) {
					setSelectedSourceObj(source);
					setHasSelectedSource(true);
				} else {
					setSelectedSourceObj(null);
					setHasSelectedSource(false);
				}
			}
		};

		checkSelectedSource();

		const interval = setInterval(checkSelectedSource, 500);
		return () => clearInterval(interval);
	}, []);

	const openSourceSelector = async (defaultTab?: string) => {
		if (window.electronAPI) {
			await openSourceSelectorWithPermissionRetry({
				openSourceSelector: () => window.electronAPI.openSourceSelector(defaultTab),
				requestScreenAccess: () => window.electronAPI.requestScreenAccess(),
			});
		}
	};

	const selectDisplaySource = async () => {
		if (window.electronAPI) {
			const access = await window.electronAPI.requestScreenAccess();
			if (!access.granted) {
				await openSourceSelector("screens");
				return;
			}
			try {
				const sources = await window.electronAPI.getSources({
					types: ["screen"],
					thumbnailSize: { width: 0, height: 0 },
				});
				const screenSource = sources.find((s) => s.id.startsWith("screen:"));
				if (screenSource) {
					await window.electronAPI.selectSource(screenSource);
				} else {
					toast.error("No screen found");
				}
			} catch (error) {
				console.error("Failed to select display source:", error);
				await openSourceSelector("screens");
			}
		}
	};

	const sendHudOverlayClose = () => {
		if (window.electronAPI && window.electronAPI.hudOverlayClose) {
			window.electronAPI.hudOverlayClose();
		}
	};

	const sendHudOverlayHide = () => {
		if (window.electronAPI && window.electronAPI.hudOverlayHide) {
			window.electronAPI.hudOverlayHide();
		}
	};

	const toggleMicrophone = () => {
		if (!recording) {
			setMicrophoneEnabled(!microphoneEnabled);
		}
	};

	const dragLastPositionRef = useRef<{ x: number; y: number } | null>(null);
	const isHudDraggingRef = useRef(false);
	const handleHudDragPointerDown = (event: React.PointerEvent<HTMLElement>) => {
		if (event.button !== 0) return;
		event.preventDefault();
		event.stopPropagation();
		isHudDraggingRef.current = true;
		setHudMouseEventsEnabled(true);
		event.currentTarget.setPointerCapture(event.pointerId);
		dragLastPositionRef.current = { x: event.screenX, y: event.screenY };
	};
	const handleHudDragPointerMove = (event: React.PointerEvent<HTMLElement>) => {
		if (!isHudDraggingRef.current) return;
		const lastPosition = dragLastPositionRef.current;
		if (!lastPosition) return;
		const deltaX = event.screenX - lastPosition.x;
		const deltaY = event.screenY - lastPosition.y;
		if (deltaX === 0 && deltaY === 0) return;
		dragLastPositionRef.current = { x: event.screenX, y: event.screenY };
		window.electronAPI?.moveHudOverlayBy?.(deltaX, deltaY);
	};
	const handleHudDragPointerEnd = (event: React.PointerEvent<HTMLElement>) => {
		isHudDraggingRef.current = false;
		dragLastPositionRef.current = null;
		if (event.currentTarget.hasPointerCapture(event.pointerId)) {
			event.currentTarget.releasePointerCapture(event.pointerId);
		}
		const stillOverInteractive = Boolean(
			(event.target as HTMLElement | null)?.closest?.("[data-hud-interactive='true']"),
		);
		setHudMouseEventsEnabled(stillOverInteractive);
	};

	const renderHudDragHandle = (compact = false) => (
		<button
			type="button"
			data-hud-interactive="true"
			data-testid="hud-drag-handle"
			aria-label={t("tooltips.dragHUD") || "Drag HUD"}
			title={t("tooltips.dragHUD") || "Drag HUD"}
			onPointerDown={handleHudDragPointerDown}
			onPointerMove={handleHudDragPointerMove}
			onPointerUp={handleHudDragPointerEnd}
			onPointerCancel={handleHudDragPointerEnd}
			className={`flex items-center justify-center rounded-md text-white/35 hover:text-white/70 hover:bg-white/[0.06] active:bg-white/[0.1] transition-colors cursor-grab active:cursor-grabbing border-0 bg-transparent touch-none ${
				compact ? "w-6 h-6" : "w-7 h-8"
			} ${styles.electronNoDrag}`}
		>
			<GripVertical size={compact ? 14 : 15} strokeWidth={2} />
		</button>
	);

	const renderHUDButton = ({
		icon: Icon,
		label,
		isActive,
		onClick,
		disabled = false,
		testId,
		className = "",
		title,
	}: {
		icon: React.ComponentType<{ size?: number | string; className?: string; strokeWidth?: number }>;
		label: string;
		isActive: boolean;
		onClick: () => void;
		disabled?: boolean;
		testId?: string;
		className?: string;
		title?: string;
	}) => {
		return (
			<button
				type="button"
				data-testid={testId}
				disabled={disabled}
				title={title || label}
				aria-label={label}
				aria-pressed={isActive}
				onPointerDown={(e) => e.stopPropagation()}
				onClick={onClick}
				className={`flex items-center justify-center w-8 h-8 rounded-[7px] border-0 transition-colors duration-150 cursor-pointer ${
					disabled
						? "opacity-30 cursor-not-allowed text-white/30"
						: isActive
							? "bg-[#d97757] text-white"
							: "text-white/75 hover:bg-white/[0.08] hover:text-white"
				} ${styles.electronNoDrag} ${className}`}
			>
				<Icon size={16} strokeWidth={1.75} className="shrink-0" />
			</button>
		);
	};

	const Separator = () => <div className="h-5 w-px bg-white/[0.12] mx-1 flex-shrink-0" />;

	const hudChromeClass =
		"border border-white/[0.08] shadow-[0_10px_28px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.05)]";
	const hudBarBg = "#191919";

	if (finalizing) {
		return (
			<div
				className="h-full w-full min-w-0 max-w-full overflow-hidden bg-transparent"
				onPointerMove={(event) => {
					if (isHudDraggingRef.current) {
						setHudMouseEventsEnabled(true);
						return;
					}
					const target = event.target as HTMLElement | null;
					const shouldCapture = Boolean(target?.closest("[data-hud-interactive='true']"));
					setHudMouseEventsEnabled(shouldCapture);
				}}
				onPointerLeave={() => {
					if (isHudDraggingRef.current) return;
					setHudMouseEventsEnabled(false);
				}}
			>
				<div
					ref={setHudBarEl}
					data-hud-interactive="true"
					style={{ backgroundColor: hudBarBg }}
					className={`fixed bottom-5 left-1/2 -translate-x-1/2 flex flex-nowrap items-center justify-center gap-2 px-3 py-1.5 h-9 rounded-[12px] select-none text-white ${hudChromeClass} ${styles.electronNoDrag}`}
				>
					{renderHudDragHandle(true)}
					<Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin text-[#d97757]" />
					<span className="whitespace-nowrap text-xs font-medium tracking-wide leading-none">
						Processing recording...
					</span>
				</div>
			</div>
		);
	}

	return (
		<div
			className="h-full w-full min-w-0 max-w-full overflow-hidden bg-transparent"
			onPointerMove={(event) => {
				if (isHudDraggingRef.current) {
					setHudMouseEventsEnabled(true);
					return;
				}
				const target = event.target as HTMLElement | null;
				const shouldCapture = Boolean(target?.closest("[data-hud-interactive='true']"));
				setHudMouseEventsEnabled(shouldCapture);
			}}
			onPointerLeave={() => {
				if (isHudDraggingRef.current) return;
				setHudMouseEventsEnabled(false);
			}}
		>
			{/* Device selectors, fixed above HUD bar */}
			{(showMicControls || showWebcamControls) && (
				<div
					ref={setDeviceSelectorEl}
					data-hud-interactive="true"
					className={`fixed left-1/2 -translate-x-1/2 flex items-center gap-2 animate-mic-panel-in ${styles.electronNoDrag}`}
					style={{ bottom: hudBarHeight + HUD_DEVICE_POPUP_GAP }}
				>
					{/* Mic selector */}
					{showMicControls && (
						<div
							className={`flex h-9 items-center gap-2 overflow-hidden rounded-[10px] border border-white/[0.08] bg-[#191919] px-3 py-1.5 shadow-[0_10px_28px_rgba(0,0,0,0.45)] transition-all duration-300 ${!micExpanded ? "opacity-60 grayscale-[0.5]" : "opacity-100"}`}
							onMouseEnter={() => setIsMicHovered(true)}
							onMouseLeave={() => setIsMicHovered(false)}
							onFocus={() => setIsMicFocused(true)}
							onBlur={() => setIsMicFocused(false)}
							style={{ width: micExpanded ? "240px" : "140px", transition: "width 300ms ease" }}
						>
							<div className="relative flex-1 min-w-0">
								{!micExpanded && (
									<div className="text-white/60 text-[10px] font-medium truncate">
										{selectedMicLabel}
									</div>
								)}
								<select
									value={microphoneDeviceId || selectedMicId}
									onChange={(e) => {
										const selectedDevice = micDevices.find((d) => d.deviceId === e.target.value);
										setSelectedMicId(e.target.value);
										setMicrophoneDeviceId(e.target.value);
										setMicrophoneDeviceName(selectedDevice?.label);
									}}
									className={`w-full appearance-none bg-white/5 text-white text-[11px] rounded-lg pl-2 pr-6 py-1 border border-white/10 outline-none hover:bg-white/10 transition-colors cursor-pointer ${!micExpanded ? "sr-only" : ""}`}
								>
									{micDevices.map((device) => (
										<option key={device.deviceId} value={device.deviceId} className="bg-[#1c1c24]">
											{device.label}
										</option>
									))}
								</select>
								{micExpanded && (
									<ChevronDown
										size={12}
										className="absolute right-1.5 top-1/2 -translate-y-1/2 text-white/40 pointer-events-none"
									/>
								)}
							</div>
							<AudioLevelMeter
								level={level}
								className={`${micExpanded ? "w-16" : "w-8"} h-2 transition-all duration-300`}
							/>
						</div>
					)}

					{/* Webcam selector */}
					{showWebcamControls && (
						<div
							className={`flex h-9 items-center gap-2 overflow-hidden rounded-[10px] border border-white/[0.08] bg-[#191919] px-3 py-1.5 shadow-[0_10px_28px_rgba(0,0,0,0.45)] transition-all duration-300 ${!webcamExpanded ? "opacity-60 grayscale-[0.5]" : "opacity-100"}`}
							onMouseEnter={() => setIsWebcamHovered(true)}
							onMouseLeave={() => setIsWebcamHovered(false)}
							onFocus={() => setIsWebcamFocused(true)}
							onBlur={() => setIsWebcamFocused(false)}
							style={{ width: webcamExpanded ? "240px" : "140px", transition: "width 300ms ease" }}
						>
							<div className="relative flex-1 min-w-0">
								{!webcamExpanded && (
									<div className="text-white/60 text-[10px] font-medium truncate">
										{selectedCameraLabel}
									</div>
								)}
								{webcamExpanded &&
									(isCameraDevicesLoading ? (
										<span className="text-white/40 text-[10px] italic">
											{t("webcam.searching")}
										</span>
									) : cameraDevicesError ? (
										<span className="text-white/40 text-[10px] italic">
											{t("webcam.unavailable")}
										</span>
									) : cameraDevices.length === 0 ? (
										<span className="text-white/40 text-[10px] italic">
											{t("webcam.noneFound")}
										</span>
									) : (
										<select
											value={webcamDeviceId || selectedCameraId}
											onChange={(e) => {
												const selectedDevice = cameraDevices.find(
													(d) => d.deviceId === e.target.value,
												);
												setSelectedCameraId(e.target.value);
												setWebcamDeviceId(e.target.value);
												setWebcamDeviceName(selectedDevice?.label);
											}}
											className="w-full appearance-none bg-white/5 text-white text-[11px] rounded-lg pl-2 pr-6 py-1 border border-white/10 outline-none hover:bg-white/10 transition-colors cursor-pointer"
										>
											{cameraDevices.map((device) => (
												<option
													key={device.deviceId}
													value={device.deviceId}
													className="bg-[#1c1c24]"
												>
													{device.label}
												</option>
											))}
										</select>
									))}
								{webcamExpanded && cameraDevices.length > 0 && !isCameraDevicesLoading && (
									<ChevronDown
										size={12}
										className="absolute right-1.5 top-1/2 -translate-y-1/2 text-white/40 pointer-events-none"
									/>
								)}
							</div>
						</div>
					)}
				</div>
			)}

			{/* Main HUD Bar — Figma-style tool strip */}
			<div
				ref={setHudBarEl}
				data-hud-interactive="true"
				style={{ backgroundColor: hudBarBg }}
				className={`fixed bottom-5 left-1/2 -translate-x-1/2 flex items-center gap-0.5 px-1.5 py-1.5 rounded-[12px] select-none ${hudChromeClass} ${styles.electronNoDrag}`}
			>
				{renderHudDragHandle()}

				<div className="flex items-center gap-0.5">
					<button
						type="button"
						onPointerDown={(e) => e.stopPropagation()}
						onClick={sendHudOverlayHide}
						className={`flex items-center justify-center w-8 h-8 rounded-[7px] text-white/55 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer border-0 bg-transparent ${styles.electronNoDrag}`}
						title={t("tooltips.hideHUD") || "Minimize HUD"}
						aria-label={t("tooltips.hideHUD") || "Minimize HUD"}
					>
						<Minus size={15} strokeWidth={1.75} />
					</button>
					<button
						type="button"
						onPointerDown={(e) => e.stopPropagation()}
						onClick={sendHudOverlayClose}
						className={`flex items-center justify-center w-8 h-8 rounded-[7px] text-white/55 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer border-0 bg-transparent ${styles.electronNoDrag}`}
						title={t("tooltips.closeApp") || "Close App"}
						aria-label={t("tooltips.closeApp") || "Close App"}
					>
						<X size={15} strokeWidth={1.75} />
					</button>
				</div>

				<Separator />

				{/* Capture source */}
				<div className="flex items-center gap-0.5">
					{renderHUDButton({
						icon: Monitor,
						label: "Display",
						isActive: Boolean(hasSelectedSource && selectedSourceObj?.id?.startsWith("screen:")),
						onClick: selectDisplaySource,
						disabled: recording,
						testId: "launch-display-button",
					})}

					{renderHUDButton({
						icon: AppWindow,
						label: "Window",
						isActive: Boolean(hasSelectedSource && selectedSourceObj?.id?.startsWith("window:")),
						onClick: () => openSourceSelector("windows"),
						disabled: recording,
						testId: "launch-window-button",
					})}

					{renderHUDButton({
						icon: Scan,
						label: "Area",
						isActive: false,
						onClick: () => toast.info("Area selection is coming soon!"),
						disabled: recording,
						testId: "launch-area-button",
					})}
				</div>

				<Separator />

				{/* Inputs */}
				<div className="flex items-center gap-0.5">
					{renderHUDButton({
						icon: webcamEnabled ? Video : VideoOff,
						label: "Camera",
						isActive: webcamEnabled,
						onClick: () => setWebcamEnabled(!webcamEnabled),
						disabled: recording,
						testId: "launch-webcam-button",
					})}

					{renderHUDButton({
						icon: microphoneEnabled ? Mic : MicOff,
						label: "Mic",
						isActive: microphoneEnabled,
						onClick: toggleMicrophone,
						disabled: recording,
						testId: "launch-microphone-button",
					})}

					{supportsCursorModeToggle &&
						renderHUDButton({
							icon: MousePointer,
							label: "Cursor",
							isActive: cursorCaptureMode === "editable-overlay",
							onClick: () =>
								setCursorCaptureMode(
									cursorCaptureMode === "editable-overlay" ? "system" : "editable-overlay",
								),
							disabled: recording,
							testId: "launch-cursor-mode-button",
							title:
								cursorCaptureMode === "editable-overlay"
									? "Editable cursor on — tracks clicks for auto-zoom"
									: "System cursor — auto-zoom click tracking is off",
						})}

					{renderHUDButton({
						icon: systemAudioEnabled ? Volume2 : VolumeX,
						label: "System Audio",
						isActive: systemAudioEnabled,
						onClick: () => setSystemAudioEnabled(!systemAudioEnabled),
						disabled: recording,
						testId: "launch-system-audio-button",
					})}
				</div>

				<Separator />

				{/* Actions — nested cluster like Figma's right tools */}
				<div className="flex items-center gap-0.5 rounded-[8px] bg-white/[0.06] p-0.5">
					{!recording ? (
						<>
							<button
								type="button"
								data-testid="launch-record-button"
								disabled={!hasSelectedSource}
								title="Record"
								aria-label="Record"
								onPointerDown={(e) => e.stopPropagation()}
								onClick={toggleRecording}
								className={`flex items-center justify-center w-8 h-8 rounded-[7px] border-0 transition-colors duration-150 cursor-pointer ${
									!hasSelectedSource
										? "opacity-30 cursor-not-allowed text-white/30"
										: "text-white/80 hover:bg-white/[0.1] hover:text-white"
								} ${styles.electronNoDrag}`}
							>
								<div
									className={`w-3 h-3 bg-red-500 rounded-full ${hasSelectedSource ? "animate-pulse" : "opacity-60"}`}
								/>
							</button>

							{renderHUDButton({
								icon: Clapperboard,
								label: "Studio",
								isActive: false,
								onClick: () => window.electronAPI.switchToEditor(),
								testId: "launch-open-studio-button",
							})}
						</>
					) : (
						<>
							<button
								type="button"
								data-testid="launch-record-button"
								title="Stop"
								aria-label={`Stop recording ${formatTimePadded(elapsedSeconds)}`}
								onPointerDown={(e) => e.stopPropagation()}
								onClick={toggleRecording}
								className={`flex items-center gap-1.5 h-8 px-2 rounded-[7px] bg-[#d97757]/18 text-white hover:bg-[#d97757]/28 border-0 transition-colors duration-150 cursor-pointer ${styles.electronNoDrag}`}
							>
								<div className="w-2.5 h-2.5 bg-red-500 rounded-[2px] animate-pulse shrink-0" />
								<span className="text-[11px] font-medium tabular-nums tracking-wide">
									{formatTimePadded(elapsedSeconds)}
								</span>
							</button>

							{canPauseRecording &&
								renderHUDButton({
									icon: paused ? Play : Pause,
									label: paused ? "Resume" : "Pause",
									isActive: paused,
									onClick: togglePaused,
								})}

							{renderHUDButton({
								icon: RotateCcw,
								label: "Restart",
								isActive: false,
								onClick: restartRecording,
							})}

							{renderHUDButton({
								icon: Trash2,
								label: "Cancel",
								isActive: false,
								onClick: cancelRecording,
							})}
						</>
					)}
				</div>
			</div>
		</div>
	);
}
