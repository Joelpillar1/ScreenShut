import * as SliderPrimitive from "@radix-ui/react-slider";
import {
	Download,
	Film,
	Image,
	Info,
	LayoutPanelTop,
	MousePointerClick,
	Music,
	Palette,
	SlidersHorizontal,
	Sparkles,
	Trash2,
	Upload,
	X,
} from "lucide-react";
import { type ComponentType, useCallback, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import defaultCursorPreviewUrl from "@/assets/cursors/Cursor=Default.svg";
import {
	Accordion,
	AccordionContent,
	AccordionItem,
	AccordionTrigger,
} from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip } from "@/components/ui/tooltip";
import { useScopedT } from "@/contexts/I18nContext";
import { getAssetPath } from "@/lib/assetPath";
import { WEBCAM_LAYOUT_PRESETS } from "@/lib/compositeLayout";
import { CURSOR_THEMES, DEFAULT_CURSOR_THEME_ID } from "@/lib/cursor/cursorThemes";
import type { ExportFormat, ExportQuality, GifFrameRate, GifSizePreset } from "@/lib/exporter";
import {
	calculateEffectiveSourceDimensions,
	GIF_FRAME_RATES,
	GIF_SIZE_PRESETS,
} from "@/lib/exporter";
import { cn } from "@/lib/utils";
import { resolveImageWallpaperUrl, WALLPAPER_PATHS } from "@/lib/wallpaper";
import { type AspectRatio, isPortraitAspectRatio } from "@/utils/aspectRatioUtils";
import { getTestId } from "@/utils/getTestId";
import ColorPicker from "../ui/color-picker";
import { AnnotationSettingsPanel } from "./AnnotationSettingsPanel";
import { BlurSettingsPanel } from "./BlurSettingsPanel";
import { BACKGROUND_IMAGE_ACCEPT, isSupportedBackgroundImageType } from "./backgroundImageUpload";
import { parseCustomPlaybackSpeedInput } from "./customPlaybackSpeed";
import {
	DEFAULT_CURSOR_SETTINGS,
	DEFAULT_EDITOR_LAYOUT_SETTINGS,
	DEFAULT_EXPORT_SETTINGS,
	DEFAULT_GIF_SETTINGS,
	DEFAULT_SOURCE_DIMENSIONS,
	DEFAULT_WEBCAM_SETTINGS,
} from "./editorDefaults";
import { BLUR_REGIONS_ENABLED } from "./featureFlags";
import { KeyboardShortcutsHelp } from "./KeyboardShortcutsHelp";
import type {
	AnnotationRegion,
	AnnotationType,
	BlurData,
	CropRegion,
	FigureData,
	PlaybackSpeed,
	Rotation3DPreset,
	WebcamLayoutPreset,
	WebcamMaskShape,
	WebcamSizePreset,
	ZoomDepth,
	ZoomFocus,
	ZoomFocusMode,
} from "./types";
import {
	DEFAULT_WEBCAM_MIRRORED,
	DEFAULT_WEBCAM_REACTIVE_ZOOM,
	MAX_ZOOM_SCALE,
	MIN_ZOOM_SCALE,
	ROTATION_3D_PRESET_ORDER,
	SPEED_OPTIONS,
	ZOOM_DEPTH_SCALES,
} from "./types";
import { getFocusBoundsForScale } from "./videoPlayback/focusUtils";

function CustomSpeedInput({
	value,
	onChange,
	onError,
}: {
	value: number;
	onChange: (val: number) => void;
	onError: () => void;
}) {
	const isPreset = SPEED_OPTIONS.some((o) => o.speed === value);
	const [draft, setDraft] = useState(isPreset ? "" : String(value));
	const [isFocused, setIsFocused] = useState(false);

	const prevValue = useRef(value);
	if (!isFocused && prevValue.current !== value) {
		prevValue.current = value;
		setDraft(isPreset ? "" : String(value));
	}

	const handleChange = useCallback(
		(e: React.ChangeEvent<HTMLInputElement>) => {
			const result = parseCustomPlaybackSpeedInput(e.target.value);
			if (result.status === "too-fast") {
				onError();
				return;
			}

			setDraft(result.draft);
			if (result.status === "valid") {
				onChange(result.speed);
			}
		},
		[onChange, onError],
	);

	const handleBlur = useCallback(() => {
		setIsFocused(false);
		const result = parseCustomPlaybackSpeedInput(draft);
		if (result.status === "valid") {
			setDraft(String(result.speed));
		} else {
			setDraft(isPreset ? "" : String(value));
		}
	}, [draft, isPreset, value]);

	return (
		<div className="flex items-center gap-1">
			<input
				type="text"
				inputMode="decimal"
				pattern="[0-9]*[.]?[0-9]*"
				placeholder="--"
				value={draft}
				onFocus={() => setIsFocused(true)}
				onChange={handleChange}
				onBlur={handleBlur}
				onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
				className="w-12 bg-white/5 border border-white/10 rounded-md px-1 py-0.5 text-[11px] font-semibold text-[#d97706] text-center focus:outline-none focus:border-[#d97706]/40"
			/>
			<span className="text-[11px] font-semibold text-white/50">×</span>
		</div>
	);
}

function ZoomFocusCoordInput({
	percent,
	onChange,
	onCommit,
	disabled,
	ariaLabel,
}: {
	percent: number;
	onChange: (nextPercent: number) => void;
	onCommit?: () => void;
	disabled?: boolean;
	ariaLabel: string;
}) {
	// While focused, show the draft so partial entries like "5" or "" survive re-renders.
	// While not focused, mirror the live prop so overlay drags update the number live.
	const [draft, setDraft] = useState<string | null>(null);
	const display = percent.toFixed(1);

	return (
		<input
			type="number"
			inputMode="decimal"
			min={0}
			max={100}
			step={0.1}
			value={draft ?? display}
			disabled={disabled}
			aria-label={ariaLabel}
			onFocus={() => setDraft(display)}
			onChange={(e) => {
				const next = e.target.value;
				setDraft(next);
				const parsed = Number(next);
				if (next !== "" && Number.isFinite(parsed)) {
					const clamped = Math.min(100, Math.max(0, parsed));
					onChange(clamped);
				}
			}}
			onBlur={() => {
				setDraft(null);
				onCommit?.();
			}}
			onKeyDown={(e) => {
				if (e.key === "Enter") (e.target as HTMLInputElement).blur();
			}}
			className="h-7 w-full rounded-md border border-white/10 bg-white/5 px-2 text-[11px] text-white outline-none focus:border-[#d97757]/50 focus:ring-1 focus:ring-[#d97757]/30 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none disabled:opacity-50 disabled:cursor-not-allowed"
		/>
	);
}

const GRADIENTS = [
	"linear-gradient( 111.6deg,  rgba(114,167,232,1) 9.4%, rgba(253,129,82,1) 43.9%, rgba(253,129,82,1) 54.8%, rgba(249,202,86,1) 86.3% )",
	"linear-gradient(120deg, #d4fc79 0%, #96e6a1 100%)",
	"radial-gradient( circle farthest-corner at 3.2% 49.6%,  rgba(80,12,139,0.87) 0%, rgba(161,10,144,0.72) 83.6% )",
	"linear-gradient( 111.6deg,  rgba(0,56,68,1) 0%, rgba(163,217,185,1) 51.5%, rgba(231, 148, 6, 1) 88.6% )",
	"linear-gradient( 107.7deg,  rgba(235,230,44,0.55) 8.4%, rgba(252,152,15,1) 90.3% )",
	"linear-gradient( 91deg,  rgba(72,154,78,1) 5.2%, rgba(251,206,70,1) 95.9% )",
	"radial-gradient( circle farthest-corner at 10% 20%,  rgba(2,37,78,1) 0%, rgba(4,56,126,1) 19.7%, rgba(85,245,221,1) 100.2% )",
	"linear-gradient( 109.6deg,  rgba(15,2,2,1) 11.2%, rgba(36,163,190,1) 91.1% )",
	"linear-gradient(135deg, #FBC8B4, #2447B1)",
	"linear-gradient(109.6deg, #F635A6, #36D860)",
	"linear-gradient(90deg, #FF0101, #4DFF01)",
	"linear-gradient(315deg, #EC0101, #5044A9)",
	"linear-gradient(45deg, #ff9a9e 0%, #fad0c4 99%, #fad0c4 100%)",
	"linear-gradient(to top, #a18cd1 0%, #fbc2eb 100%)",
	"linear-gradient(to right, #ff8177 0%, #ff867a 0%, #ff8c7f 21%, #f99185 52%, #cf556c 78%, #b12a5b 100%)",
	"linear-gradient(120deg, #84fab0 0%, #8fd3f4 100%)",
	"linear-gradient(to right, #4facfe 0%, #00f2fe 100%)",
	"linear-gradient(to top, #fcc5e4 0%, #fda34b 15%, #ff7882 35%, #c8699e 52%, #7046aa 71%, #0c1db8 87%, #020f75 100%)",
	"linear-gradient(to right, #fa709a 0%, #fee140 100%)",
	"linear-gradient(to top, #30cfd0 0%, #330867 100%)",
	"linear-gradient(to top, #c471f5 0%, #fa71cd 100%)",
	"linear-gradient(to right, #f78ca0 0%, #f9748f 19%, #fd868c 60%, #fe9a8b 100%)",
	"linear-gradient(to top, #48c6ef 0%, #6f86d6 100%)",
	"linear-gradient(to right, #0acffe 0%, #495aff 100%)",
];

interface SettingsPanelProps {
	selected: string;
	onWallpaperChange: (path: string) => void;
	selectedZoomDepth?: ZoomDepth | null;
	onZoomDepthChange?: (depth: ZoomDepth) => void;
	selectedZoomCustomScale?: number | null;
	onZoomCustomScaleChange?: (scale: number) => void;
	onZoomCustomScaleCommit?: () => void;
	onZoomPreviewStart?: () => void;
	onZoomPreviewEnd?: () => void;
	selectedZoomFocusMode?: ZoomFocusMode | null;
	onZoomFocusModeChange?: (mode: ZoomFocusMode) => void;
	/** When the global Auto-Focus toggle is on, the per-zoom selector is locked. */
	focusModeLocked?: boolean;
	selectedZoomFocus?: ZoomFocus | null;
	onZoomFocusCoordinateChange?: (focus: ZoomFocus) => void;
	onZoomFocusCoordinateCommit?: () => void;
	hasCursorTelemetry?: boolean;
	selectedZoomId?: string | null;
	onZoomDelete?: (id: string) => void;
	selectedZoomRotationPreset?: Rotation3DPreset | null;
	onZoomRotationPresetChange?: (preset: Rotation3DPreset | null) => void;
	selectedTrimId?: string | null;
	onTrimDelete?: (id: string) => void;
	shadowIntensity?: number;
	onShadowChange?: (intensity: number) => void;
	onShadowCommit?: () => void;
	showBlur?: boolean;
	onBlurChange?: (showBlur: boolean) => void;
	motionBlurAmount?: number;
	onMotionBlurChange?: (amount: number) => void;
	onMotionBlurCommit?: () => void;
	borderRadius?: number;
	onBorderRadiusChange?: (radius: number) => void;
	onBorderRadiusCommit?: () => void;
	padding?: number;
	onPaddingChange?: (padding: number) => void;
	onPaddingCommit?: () => void;
	cropRegion?: CropRegion;
	onCropChange?: (region: CropRegion) => void;
	aspectRatio: AspectRatio;
	videoElement?: HTMLVideoElement | null;
	exportQuality?: ExportQuality;
	onExportQualityChange?: (quality: ExportQuality) => void;
	// Export format settings
	exportFormat?: ExportFormat;
	onExportFormatChange?: (format: ExportFormat) => void;
	gifFrameRate?: GifFrameRate;
	onGifFrameRateChange?: (rate: GifFrameRate) => void;
	gifLoop?: boolean;
	onGifLoopChange?: (loop: boolean) => void;
	gifSizePreset?: GifSizePreset;
	onGifSizePresetChange?: (preset: GifSizePreset) => void;
	gifOutputDimensions?: { width: number; height: number };
	onExport?: () => void;

	unsavedExport?: {
		arrayBuffer: ArrayBuffer;
		fileName: string;
		format: string;
	} | null;
	onSaveUnsavedExport?: () => void;
	selectedAnnotationId?: string | null;
	annotationRegions?: AnnotationRegion[];
	onAnnotationContentChange?: (id: string, content: string) => void;
	onAnnotationTypeChange?: (id: string, type: AnnotationType) => void;
	onAnnotationStyleChange?: (id: string, style: Partial<AnnotationRegion["style"]>) => void;
	onAnnotationFigureDataChange?: (id: string, figureData: FigureData) => void;
	onAnnotationDuplicate?: (id: string) => void;
	onAnnotationDelete?: (id: string) => void;
	selectedBlurId?: string | null;
	blurRegions?: AnnotationRegion[];
	onBlurDataChange?: (id: string, blurData: BlurData) => void;
	onBlurDataCommit?: () => void;
	onBlurDelete?: (id: string) => void;
	selectedSpeedId?: string | null;
	selectedSpeedValue?: PlaybackSpeed | null;
	onSpeedChange?: (speed: PlaybackSpeed) => void;
	onSpeedDelete?: (id: string) => void;
	hasWebcam?: boolean;
	webcamLayoutPreset?: WebcamLayoutPreset;
	onWebcamLayoutPresetChange?: (preset: WebcamLayoutPreset) => void;
	webcamMaskShape?: import("./types").WebcamMaskShape;
	onWebcamMaskShapeChange?: (shape: import("./types").WebcamMaskShape) => void;
	webcamMirrored?: boolean;
	onWebcamMirroredChange?: (mirrored: boolean) => void;
	webcamReactiveZoom?: boolean;
	onWebcamReactiveZoomChange?: (reactive: boolean) => void;
	webcamSizePreset?: WebcamSizePreset;
	onWebcamSizePresetChange?: (size: WebcamSizePreset) => void;
	onWebcamSizePresetCommit?: () => void;
	webcamBorderRadius?: number;
	onWebcamBorderRadiusChange?: (radius: number) => void;
	onWebcamBorderRadiusCommit?: () => void;
	webcamShadowIntensity?: number;
	onWebcamShadowChange?: (intensity: number) => void;
	onWebcamShadowCommit?: () => void;
	onSaveDiagnostic?: () => Promise<void>;
	showCursor?: boolean;
	onShowCursorChange?: (show: boolean) => void;
	cursorSize?: number;
	onCursorSizeChange?: (size: number) => void;
	cursorSmoothing?: number;
	onCursorSmoothingChange?: (smoothing: number) => void;
	cursorMotionBlur?: number;
	onCursorMotionBlurChange?: (blur: number) => void;
	cursorClickBounce?: number;
	onCursorClickBounceChange?: (bounce: number) => void;
	cursorClipToBounds?: boolean;
	onCursorClipToBoundsChange?: (clip: boolean) => void;
	cursorTheme?: string;
	onCursorThemeChange?: (theme: string) => void;
	hasCursorData?: boolean;
	showCursorSettings?: boolean;
	backgroundMusicUrl?: string;
	onBackgroundMusicUrlChange?: (url: string) => void;
	backgroundMusicVolume?: number;
	onBackgroundMusicVolumeChange?: (volume: number) => void;
}

export default SettingsPanel;

const ZOOM_DEPTH_OPTIONS: Array<{ depth: ZoomDepth; label: string }> = [
	{ depth: 1, label: "1.25×" },
	{ depth: 2, label: "1.5×" },
	{ depth: 3, label: "1.8×" },
	{ depth: 4, label: "2.2×" },
	{ depth: 5, label: "3.5×" },
	{ depth: 6, label: "5×" },
];

type SettingsPanelMode = "background" | "effects" | "layout" | "cursor" | "export" | "music";

const MP4_EXPORT_SHORT_SIDES = {
	medium: 720,
	good: 1080,
} as const;

function formatSourceDimensions(videoElement?: HTMLVideoElement | null, cropRegion?: CropRegion) {
	const width = videoElement?.videoWidth ?? 0;
	const height = videoElement?.videoHeight ?? 0;

	if (width <= 0 || height <= 0) {
		return null;
	}

	const dimensions = calculateEffectiveSourceDimensions(width, height, cropRegion);
	return { ...dimensions, shortSide: Math.min(dimensions.width, dimensions.height) };
}

export function SettingsPanel({
	selected,
	onWallpaperChange,
	selectedZoomDepth,
	onZoomDepthChange,
	selectedZoomCustomScale,
	onZoomCustomScaleChange,
	onZoomCustomScaleCommit,
	onZoomPreviewStart,
	onZoomPreviewEnd,
	selectedZoomFocusMode,
	onZoomFocusModeChange,
	focusModeLocked = false,
	selectedZoomFocus,
	onZoomFocusCoordinateChange,
	onZoomFocusCoordinateCommit,
	hasCursorTelemetry = false,
	selectedZoomId,
	onZoomDelete,
	selectedZoomRotationPreset,
	onZoomRotationPresetChange,
	selectedTrimId,
	onTrimDelete,
	shadowIntensity = 0,
	onShadowChange,
	onShadowCommit,
	showBlur,
	onBlurChange,
	motionBlurAmount = 0,
	onMotionBlurChange,
	onMotionBlurCommit,
	borderRadius = 0,
	onBorderRadiusChange,
	onBorderRadiusCommit,
	padding = DEFAULT_EDITOR_LAYOUT_SETTINGS.padding,
	onPaddingChange,
	onPaddingCommit,
	cropRegion,
	aspectRatio,
	videoElement,
	exportQuality = DEFAULT_EXPORT_SETTINGS.quality,
	onExportQualityChange,
	exportFormat = DEFAULT_EXPORT_SETTINGS.format,
	onExportFormatChange,
	gifFrameRate = DEFAULT_GIF_SETTINGS.frameRate,
	onGifFrameRateChange,
	gifLoop = DEFAULT_GIF_SETTINGS.loop,
	onGifLoopChange,
	gifSizePreset = DEFAULT_GIF_SETTINGS.sizePreset,
	onGifSizePresetChange,
	gifOutputDimensions = DEFAULT_GIF_SETTINGS.outputDimensions,

	unsavedExport,
	onSaveUnsavedExport,
	selectedAnnotationId,
	annotationRegions = [],
	onAnnotationContentChange,
	onAnnotationTypeChange,
	onAnnotationStyleChange,
	onAnnotationFigureDataChange,
	onAnnotationDuplicate,
	onAnnotationDelete,
	selectedBlurId,
	blurRegions = [],
	onBlurDataChange,
	onBlurDataCommit,
	onBlurDelete,
	selectedSpeedId,
	selectedSpeedValue,
	onSpeedChange,
	onSpeedDelete,
	hasWebcam = false,
	webcamLayoutPreset = DEFAULT_WEBCAM_SETTINGS.layoutPreset,
	onWebcamLayoutPresetChange,
	webcamMaskShape = DEFAULT_WEBCAM_SETTINGS.maskShape,
	onWebcamMaskShapeChange,
	webcamMirrored = DEFAULT_WEBCAM_MIRRORED,
	onWebcamMirroredChange,
	webcamReactiveZoom = DEFAULT_WEBCAM_REACTIVE_ZOOM,
	onWebcamReactiveZoomChange,
	webcamSizePreset = DEFAULT_WEBCAM_SETTINGS.sizePreset,
	onWebcamSizePresetChange,
	onWebcamSizePresetCommit,
	webcamBorderRadius = DEFAULT_WEBCAM_SETTINGS.borderRadius,
	onWebcamBorderRadiusChange,
	onWebcamBorderRadiusCommit,
	webcamShadowIntensity = DEFAULT_WEBCAM_SETTINGS.shadowIntensity,
	onWebcamShadowChange,
	onWebcamShadowCommit,
	showCursor = DEFAULT_CURSOR_SETTINGS.show,
	onShowCursorChange,
	cursorSize = DEFAULT_CURSOR_SETTINGS.size,
	onCursorSizeChange,
	cursorSmoothing = DEFAULT_CURSOR_SETTINGS.smoothing,
	onCursorSmoothingChange,
	cursorMotionBlur = DEFAULT_CURSOR_SETTINGS.motionBlur,
	onCursorMotionBlurChange,
	cursorClickBounce = DEFAULT_CURSOR_SETTINGS.clickBounce,
	onCursorClickBounceChange,
	cursorClipToBounds = DEFAULT_CURSOR_SETTINGS.clipToBounds,
	onCursorClipToBoundsChange,
	cursorTheme = DEFAULT_CURSOR_SETTINGS.theme,
	onCursorThemeChange,
	hasCursorData = false,
	showCursorSettings = true,
	backgroundMusicUrl = "",
	onBackgroundMusicUrlChange,
	backgroundMusicVolume = 0.5,
	onBackgroundMusicVolumeChange,
}: SettingsPanelProps) {
	const t = useScopedT("settings");
	const [activePanelMode, setActivePanelMode] = useState<SettingsPanelMode>("background");
	const sourceDimensions = formatSourceDimensions(videoElement, cropRegion);
	// Resolved URLs are for DOM rendering only. We persist the canonical
	// `/wallpapers/wallpaperN.jpg` form from WALLPAPER_PATHS, never the file:// URL.
	const wallpaperPreviewUrls = useMemo(() => WALLPAPER_PATHS.map(resolveImageWallpaperUrl), []);
	// Built-in "Default" plus each bundled theme. Thumbnails use the theme's arrow asset;
	// the persisted value is the theme id.
	const cursorThemeOptions = useMemo(
		() => [
			{
				id: DEFAULT_CURSOR_THEME_ID,
				name: t("cursor.themeDefault"),
				previewUrl: defaultCursorPreviewUrl,
			},
			...CURSOR_THEMES.map((theme) => {
				const previewPath = (theme.assets.arrow ?? theme.assets.pointer)?.assetPath;
				return {
					id: theme.id,
					name: theme.name,
					previewUrl: previewPath ? getAssetPath(previewPath) : defaultCursorPreviewUrl,
				};
			}),
		],
		[t],
	);
	const [customImages, setCustomImages] = useState<string[]>([]);
	const fileInputRef = useRef<HTMLInputElement>(null);
	const [customAudioTracks, setCustomAudioTracks] = useState<Array<{ name: string; url: string }>>(
		[],
	);
	const audioInputRef = useRef<HTMLInputElement>(null);
	const colorPalette = [
		"#FF0000",
		"#FFD700",
		"#00FF00",
		"#FFFFFF",
		"#0000FF",
		"#FF6B00",
		"#9B59B6",
		"#E91E63",
		"#00BCD4",
		"#FF5722",
		"#8BC34A",
		"#FFC107",
		"#d97757",
		"#000000",
		"#607D8B",
		"#795548",
	];

	const [selectedColor, setSelectedColor] = useState("#ADADAD");
	const [gradient, setGradient] = useState<string>(GRADIENTS[0]);
	const isPortraitCanvas = isPortraitAspectRatio(aspectRatio);

	const zoomEnabled = Boolean(selectedZoomDepth);
	const trimEnabled = Boolean(selectedTrimId);
	const hasTimelineSelection = Boolean(selectedZoomId || selectedTrimId || selectedSpeedId);
	const hasCursorPanel = showCursorSettings;
	const panelModes: Array<{
		id: SettingsPanelMode;
		label: string;
		navLabel: string;
		icon: ComponentType<{ className?: string }>;
		disabled?: boolean;
	}> = [
		{
			id: "background",
			label: t("background.title"),
			navLabel: t("background.nav"),
			icon: Palette,
		},
		{ id: "music", label: t("music.title"), navLabel: t("music.nav"), icon: Music },
		{
			id: "effects",
			label: t("effects.title"),
			navLabel: t("effects.nav"),
			icon: SlidersHorizontal,
		},
		{
			id: "layout",
			label: t("layout.title"),
			navLabel: t("layout.nav"),
			icon: LayoutPanelTop,
			disabled: !hasWebcam,
		},
		...(hasCursorPanel
			? [
					{
						id: "cursor" as const,
						label: t("cursor.title"),
						navLabel: t("cursor.nav"),
						icon: MousePointerClick,
					},
				]
			: []),
	];
	const exportPanelMode = {
		id: "export" as const,
		label: exportFormat === "gif" ? t("export.gifButton") : t("export.videoButton"),
		navLabel: exportFormat === "gif" ? t("export.gifButton") : t("export.videoButton"),
		icon: Download,
	};
	const activeModeLabel = hasTimelineSelection
		? selectedZoomId
			? t("zoom.level")
			: selectedSpeedId
				? t("speed.playbackSpeed")
				: t("trim.deleteRegion")
		: ([...panelModes, exportPanelMode].find((mode) => mode.id === activePanelMode)?.label ??
			t("background.title"));

	const handleDeleteClick = () => {
		if (selectedZoomId && onZoomDelete) {
			onZoomDelete(selectedZoomId);
		}
	};

	const handleTrimDeleteClick = () => {
		if (selectedTrimId && onTrimDelete) {
			onTrimDelete(selectedTrimId);
		}
	};

	const handleImageUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
		const files = event.target.files;
		if (!files || files.length === 0) return;

		const file = files[0];

		if (!isSupportedBackgroundImageType(file.type, file.name)) {
			toast.error(t("imageUpload.invalidFileType"), {
				description: t("imageUpload.jpgOnly"),
			});
			event.target.value = "";
			return;
		}

		const reader = new FileReader();

		reader.onload = (e) => {
			const dataUrl = e.target?.result as string;
			if (dataUrl) {
				setCustomImages((prev) => [...prev, dataUrl]);
				onWallpaperChange(dataUrl);
				toast.success(t("imageUpload.uploadSuccess"));
			}
		};

		reader.onerror = () => {
			toast.error(t("imageUpload.failedToUpload"), {
				description: t("imageUpload.errorReading"),
			});
		};

		reader.readAsDataURL(file);
		// Reset input so the same file can be selected again
		event.target.value = "";
	};

	const handleRemoveCustomImage = (imageUrl: string, event: React.MouseEvent) => {
		event.stopPropagation();
		setCustomImages((prev) => prev.filter((img) => img !== imageUrl));
		// If the removed image was selected, reset to the first wallpaper.
		if (selected === imageUrl) {
			onWallpaperChange(WALLPAPER_PATHS[0]);
		}
	};

	const handleAudioUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
		const files = event.target.files;
		if (!files || files.length === 0) return;

		const file = files[0];

		const isSupportedAudio =
			file.type.startsWith("audio/") ||
			[".mp3", ".wav", ".m4a", ".ogg", ".aac"].some((ext) => file.name.toLowerCase().endsWith(ext));

		if (!isSupportedAudio) {
			toast.error(t("music.invalidFileType"), {
				description: t("music.audioOnly"),
			});
			event.target.value = "";
			return;
		}

		const reader = new FileReader();

		reader.onload = (e) => {
			const dataUrl = e.target?.result as string;
			if (dataUrl) {
				setCustomAudioTracks((prev) => [...prev, { name: file.name, url: dataUrl }]);
				onBackgroundMusicUrlChange?.(dataUrl);
				toast.success(t("music.uploadSuccess"));
			}
		};

		reader.onerror = () => {
			toast.error(t("music.failedToUpload"));
		};

		reader.readAsDataURL(file);
		event.target.value = "";
	};

	const selectedAnnotation = selectedAnnotationId
		? annotationRegions.find((a) => a.id === selectedAnnotationId)
		: null;
	const selectedBlur = selectedBlurId
		? blurRegions.find((region) => region.id === selectedBlurId)
		: null;

	// Annotation selected: show its settings panel instead.
	if (
		selectedAnnotation &&
		onAnnotationContentChange &&
		onAnnotationTypeChange &&
		onAnnotationStyleChange &&
		onAnnotationDelete
	) {
		return (
			<div className="editor-inspector-shell flex min-w-0 flex-col h-full overflow-hidden">
				<div className="min-h-0 flex-1 overflow-hidden">
					<AnnotationSettingsPanel
						annotation={selectedAnnotation}
						onContentChange={(content) => onAnnotationContentChange(selectedAnnotation.id, content)}
						onTypeChange={(type) => onAnnotationTypeChange(selectedAnnotation.id, type)}
						onStyleChange={(style) => onAnnotationStyleChange(selectedAnnotation.id, style)}
						onFigureDataChange={
							onAnnotationFigureDataChange
								? (figureData) => onAnnotationFigureDataChange(selectedAnnotation.id, figureData)
								: undefined
						}
						onDuplicate={
							onAnnotationDuplicate ? () => onAnnotationDuplicate(selectedAnnotation.id) : undefined
						}
						onDelete={() => onAnnotationDelete(selectedAnnotation.id)}
					/>
				</div>
			</div>
		);
	}

	if (BLUR_REGIONS_ENABLED && selectedBlur && onBlurDataChange && onBlurDelete) {
		return (
			<div className="editor-inspector-shell flex min-w-0 flex-col h-full overflow-hidden">
				<div className="min-h-0 flex-1 overflow-hidden">
					<BlurSettingsPanel
						blurRegion={selectedBlur}
						onBlurDataChange={(blurData) => onBlurDataChange(selectedBlur.id, blurData)}
						onBlurDataCommit={onBlurDataCommit}
						onDelete={() => onBlurDelete(selectedBlur.id)}
					/>
				</div>
			</div>
		);
	}

	return (
		<div className="editor-inspector-shell flex min-w-0 flex-col h-full overflow-hidden">
			<div className="flex min-h-0 flex-1">
				<div className="settings-mode-rail flex w-[72px] shrink-0 flex-col items-stretch gap-0.5 border-r border-white/[0.06] px-1.5 py-3">
					{panelModes.map((mode) => {
						const Icon = mode.icon;
						const isActive = activePanelMode === mode.id && !hasTimelineSelection;
						return (
							<button
								key={mode.id}
								type="button"
								title={mode.label}
								disabled={mode.disabled}
								onClick={() => {
									if (mode.id === "layout" && mode.disabled) return;
									setActivePanelMode(mode.id);
								}}
								className={cn(
									"settings-mode-item flex flex-col items-center justify-center gap-1 rounded-[10px] px-1 py-2 transition-all",
									mode.disabled
										? "cursor-not-allowed text-white/25"
										: isActive
											? "bg-[#d97757]/18 text-[#d97757]"
											: "text-white/45 hover:bg-white/[0.05] hover:text-white/85",
								)}
							>
								<Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.75} />
								<span className="max-w-full truncate text-center text-[9px] font-medium leading-tight tracking-tight">
									{mode.navLabel}
								</span>
							</button>
						);
					})}
				</div>
				<div className="flex min-h-0 flex-1 flex-col overflow-hidden">
					{/* Keep Background mounted so wallpaper thumbnails don't reload on nav */}
					<div
						className={cn(
							"flex h-full min-h-0 flex-col",
							(hasTimelineSelection || activePanelMode !== "background") && "hidden",
						)}
						aria-hidden={hasTimelineSelection || activePanelMode !== "background"}
					>
						<Tabs defaultValue="image" className="flex h-full min-h-0 flex-col">
							<div className="settings-inspector-header shrink-0 space-y-2.5 px-3.5 pt-3.5 pb-2.5">
								<div className="flex items-center justify-between">
									<span className="text-[15px] font-semibold tracking-tight text-white">
										{activeModeLabel}
									</span>
									<KeyboardShortcutsHelp />
								</div>
								<TabsList className="bg-white/[0.04] border border-white/[0.06] p-0.5 w-full grid grid-cols-3 h-8 rounded-[10px]">
									<TabsTrigger
										value="image"
										className="data-[state=active]:bg-[#d97757] data-[state=active]:text-white data-[state=active]:shadow-none text-white/55 text-[11px] font-medium py-1.5 rounded-lg transition-all"
									>
										{t("background.image")}
									</TabsTrigger>
									<TabsTrigger
										value="color"
										className="data-[state=active]:bg-[#d97757] data-[state=active]:text-white data-[state=active]:shadow-none text-white/55 text-[11px] font-medium py-1.5 rounded-lg transition-all"
									>
										{t("background.color")}
									</TabsTrigger>
									<TabsTrigger
										value="gradient"
										className="data-[state=active]:bg-[#d97757] data-[state=active]:text-white data-[state=active]:shadow-none text-white/55 text-[11px] font-medium py-1.5 rounded-lg transition-all"
									>
										{t("background.gradient")}
									</TabsTrigger>
								</TabsList>
							</div>
							<div className="min-h-0 flex-1 overflow-y-auto custom-scrollbar px-3.5 py-3">
								<TabsContent
									value="image"
									forceMount
									className="mt-0 space-y-2 data-[state=inactive]:hidden"
								>
									<input
										type="file"
										ref={fileInputRef}
										onChange={handleImageUpload}
										accept={BACKGROUND_IMAGE_ACCEPT}
										className="hidden"
									/>
									<Button
										onClick={() => fileInputRef.current?.click()}
										variant="outline"
										className="w-full gap-2 bg-white/[0.04] text-white/80 border-white/[0.08] hover:bg-[#d97757] hover:text-white hover:border-[#d97757] transition-all h-8 text-[11px] font-medium rounded-[10px]"
									>
										<Upload className="w-3 h-3" />
										{t("background.uploadCustom")}
									</Button>

									<div className="grid grid-cols-3 gap-2.5">
										{customImages.map((imageUrl, idx) => {
											const isSelected = selected === imageUrl;
											return (
												<div
													key={`custom-${idx}`}
													className={cn(
														"aspect-square w-full rounded-[12px] border overflow-hidden cursor-pointer transition-all duration-150 relative group shadow-sm",
														isSelected
															? "border-[#d97757] ring-1 ring-[#d97757]/30"
															: "border-white/[0.08] hover:border-[#d97757]/40 opacity-85 hover:opacity-100 bg-white/[0.04]",
													)}
													style={{
														backgroundImage: `url(${imageUrl})`,
														backgroundSize: "cover",
														backgroundPosition: "center",
													}}
													onClick={() => onWallpaperChange(imageUrl)}
													role="button"
												>
													<button
														onClick={(e) => handleRemoveCustomImage(imageUrl, e)}
														className="absolute top-0.5 right-0.5 w-3 h-3 bg-red-500/90 hover:bg-red-500 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity z-10"
													>
														<X className="w-2 h-2 text-white" />
													</button>
												</div>
											);
										})}

										{WALLPAPER_PATHS.map((canonicalPath, i) => {
											const previewUrl = wallpaperPreviewUrls[i] ?? canonicalPath;
											const isSelected = selected === canonicalPath;
											return (
												<div
													key={canonicalPath}
													className={cn(
														"aspect-square w-full rounded-[12px] border overflow-hidden cursor-pointer transition-all duration-150 shadow-sm",
														isSelected
															? "border-[#d97757] ring-1 ring-[#d97757]/30"
															: "border-white/[0.08] hover:border-[#d97757]/40 opacity-85 hover:opacity-100 bg-white/[0.04]",
													)}
													style={{
														backgroundImage: `url(${previewUrl})`,
														backgroundSize: "cover",
														backgroundPosition: "center",
													}}
													onClick={() => onWallpaperChange(canonicalPath)}
													role="button"
												/>
											);
										})}
									</div>
								</TabsContent>

								<TabsContent value="color" className="mt-0">
									<ColorPicker
										selectedColor={selectedColor}
										colorPalette={colorPalette}
										translations={{
											colorWheel: t("background.colorWheel"),
											colorPalette: t("background.colorPalette"),
										}}
										onUpdateColor={(color) => {
											setSelectedColor(color);
											onWallpaperChange(color);
										}}
									/>
								</TabsContent>

								<TabsContent value="gradient" className="mt-0">
									<div className="grid grid-cols-3 gap-2.5">
										{GRADIENTS.map((g, idx) => (
											<div
												key={g}
												className={cn(
													"aspect-square w-full rounded-[12px] border overflow-hidden cursor-pointer transition-all duration-150 shadow-sm",
													gradient === g
														? "border-[#d97757] ring-1 ring-[#d97757]/30"
														: "border-white/[0.08] hover:border-[#d97757]/40 opacity-85 hover:opacity-100 bg-white/[0.04]",
												)}
												style={{ background: g }}
												aria-label={t("background.gradientLabel", {
													index: idx + 1,
												})}
												onClick={() => {
													setGradient(g);
													onWallpaperChange(g);
												}}
												role="button"
											/>
										))}
									</div>
								</TabsContent>
							</div>
						</Tabs>
					</div>

					{(hasTimelineSelection || activePanelMode !== "background") && (
						<>
							<div className="settings-inspector-header shrink-0 px-3.5 pt-3.5 pb-2.5">
								<div className="flex items-center justify-between">
									<span className="text-[15px] font-semibold tracking-tight text-white">
										{activeModeLabel}
									</span>
									<KeyboardShortcutsHelp />
								</div>
							</div>
							<div className="min-h-0 flex-1 overflow-y-auto custom-scrollbar px-3.5 pb-0 pt-3">
								{zoomEnabled && (
									<div className="editor-panel-section mb-3 space-y-3 px-1">
										<div className="flex items-center justify-between">
											<span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/50">
												{t("zoom.level")}
											</span>
											<span className="rounded-full border border-[#d97757]/25 bg-[#d97757]/10 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-[#d97757]">
												{(
													selectedZoomCustomScale ??
													(selectedZoomDepth != null
														? ZOOM_DEPTH_SCALES[selectedZoomDepth]
														: MIN_ZOOM_SCALE)
												).toFixed(2)}
												×
											</span>
										</div>
										<div className="grid grid-cols-6 gap-1">
											{ZOOM_DEPTH_OPTIONS.map((option) => {
												const effectiveScale =
													selectedZoomCustomScale ??
													(selectedZoomDepth != null ? ZOOM_DEPTH_SCALES[selectedZoomDepth] : null);
												const isActive = effectiveScale === ZOOM_DEPTH_SCALES[option.depth];
												return (
													<Button
														key={option.depth}
														type="button"
														disabled={!zoomEnabled}
														onClick={() => onZoomDepthChange?.(option.depth)}
														className={cn(
															"h-8 w-full rounded-lg border px-1 text-center transition-all duration-150 ease-out",
															zoomEnabled
																? "opacity-100 cursor-pointer"
																: "opacity-40 cursor-not-allowed",
															isActive
																? "border-[#d97757]/70 bg-[#d97757] text-white shadow-[0_8px_20px_rgba(217, 119, 87,0.18)]"
																: "border-white/[0.06] bg-white/[0.035] text-white/70 hover:bg-white/[0.075] hover:border-white/15 hover:text-white",
														)}
													>
														<span className="text-[11px] font-semibold">{option.label}</span>
													</Button>
												);
											})}
										</div>
										{zoomEnabled && (
											<div>
												<SliderPrimitive.Root
													min={MIN_ZOOM_SCALE}
													max={MAX_ZOOM_SCALE}
													step={0.01}
													value={[
														selectedZoomCustomScale ??
															(selectedZoomDepth != null
																? ZOOM_DEPTH_SCALES[selectedZoomDepth]
																: MIN_ZOOM_SCALE),
													]}
													onValueChange={(values) => onZoomCustomScaleChange?.(values[0])}
													onValueCommit={() => onZoomCustomScaleCommit?.()}
													disabled={!zoomEnabled}
													className="relative flex w-full touch-none select-none items-center py-1"
												>
													<SliderPrimitive.Track className="relative h-1.5 w-full grow overflow-hidden rounded-full border border-white/10 bg-white/5">
														<SliderPrimitive.Range
															className={cn(
																"absolute h-full transition-colors duration-150",
																selectedZoomCustomScale != null ? "bg-[#d97757]" : "bg-white/20",
															)}
														/>
													</SliderPrimitive.Track>
													<SliderPrimitive.Thumb
														className={cn(
															"block h-3.5 w-3.5 rounded-full border-2 shadow transition-all duration-150",
															"focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d97757]/50",
															"disabled:pointer-events-none disabled:opacity-50 cursor-grab active:cursor-grabbing",
															selectedZoomCustomScale != null
																? "border-[#d97757] bg-[#d97757] shadow-[0_0_6px_rgba(217, 119, 87,0.4)]"
																: "border-white/20 bg-[#2a2a30] hover:border-white/40",
														)}
													/>
												</SliderPrimitive.Root>
												<div className="flex justify-between text-[10px] text-white/50 mt-1">
													<span>{MIN_ZOOM_SCALE.toFixed(1)}×</span>
													<span>{MAX_ZOOM_SCALE.toFixed(1)}×</span>
												</div>
											</div>
										)}
										{zoomEnabled && hasCursorTelemetry && (
											<div className="space-y-1.5">
												<div className="flex items-center justify-between gap-3">
													<span className="text-[11px] font-medium text-white/70">
														{t("zoom.focusMode.title")}
													</span>
													<div className="grid w-32 grid-cols-2 gap-0.5 rounded-lg border border-white/[0.06] bg-white/[0.035] p-0.5">
														{(["manual", "auto"] as const).map((mode) => {
															const isActive = selectedZoomFocusMode === mode;
															return (
																<Button
																	key={mode}
																	type="button"
																	disabled={focusModeLocked}
																	onClick={() => !focusModeLocked && onZoomFocusModeChange?.(mode)}
																	className={cn(
																		"h-6 w-full rounded-md border px-1 text-center transition-all duration-150 ease-out",
																		isActive
																			? "border-[#d97757]/50 bg-[#d97757] text-white"
																			: "border-transparent bg-transparent text-white/70 hover:bg-white/[0.06] hover:text-white",
																		focusModeLocked
																			? "cursor-not-allowed opacity-50"
																			: "cursor-pointer",
																	)}
																>
																	<span className="text-[10px] font-semibold capitalize">
																		{t(`zoom.focusMode.${mode}`)}
																	</span>
																</Button>
															);
														})}
													</div>
												</div>
												{focusModeLocked && (
													<div className="flex items-start gap-1 text-[10px] leading-snug text-white/50">
														<Info size={11} className="mt-px shrink-0" />
														<span>{t("zoom.focusMode.lockedDisclaimer")}</span>
													</div>
												)}
											</div>
										)}
										{zoomEnabled && onZoomPreviewStart && onZoomPreviewEnd && (
											<Button
												type="button"
												onPointerDown={() => onZoomPreviewStart()}
												onPointerUp={() => onZoomPreviewEnd()}
												onPointerLeave={() => onZoomPreviewEnd()}
												onPointerCancel={() => onZoomPreviewEnd()}
												onKeyDown={(e) => {
													if ((e.key === " " || e.key === "Enter") && !e.repeat) {
														e.preventDefault();
														onZoomPreviewStart();
													}
												}}
												onKeyUp={(e) => {
													if (e.key === " " || e.key === "Enter") {
														e.preventDefault();
														onZoomPreviewEnd();
													}
												}}
												onBlur={() => onZoomPreviewEnd()}
												className="h-7 w-full select-none rounded-md border border-white/[0.08] bg-white/[0.04] text-[10px] font-semibold text-white transition-all duration-150 ease-out hover:bg-white/[0.08] hover:text-white active:border-[#d97757]/50 active:bg-[#d97757] active:text-white cursor-pointer"
											>
												{t("zoom.previewHold")}
											</Button>
										)}
										{zoomEnabled &&
											selectedZoomFocusMode !== "auto" &&
											selectedZoomFocus &&
											onZoomFocusCoordinateChange &&
											(() => {
												const effectiveZoomScale =
													selectedZoomCustomScale ??
													(selectedZoomDepth != null
														? ZOOM_DEPTH_SCALES[selectedZoomDepth]
														: MIN_ZOOM_SCALE);
												const bounds = getFocusBoundsForScale(effectiveZoomScale);
												const xRange = bounds.maxX - bounds.minX;
												const yRange = bounds.maxY - bounds.minY;
												const focusToPercentX = (cx: number) =>
													xRange <= 0
														? 50
														: Math.max(0, Math.min(100, ((cx - bounds.minX) / xRange) * 100));
												const focusToPercentY = (cy: number) =>
													yRange <= 0
														? 50
														: Math.max(0, Math.min(100, ((cy - bounds.minY) / yRange) * 100));
												const percentToFocusX = (p: number) =>
													xRange <= 0 ? bounds.minX : bounds.minX + (p / 100) * xRange;
												const percentToFocusY = (p: number) =>
													yRange <= 0 ? bounds.minY : bounds.minY + (p / 100) * yRange;
												return (
													<div>
														<span className="text-[11px] font-medium text-white/70 mb-1.5 block">
															{t("zoom.position.title")}
														</span>
														<div className="grid grid-cols-2 gap-2">
															<div className="flex flex-col gap-1">
																<label className="text-[10px] font-medium text-white/70 uppercase tracking-wider">
																	{t("zoom.position.x")}
																</label>
																<ZoomFocusCoordInput
																	ariaLabel={t("zoom.position.x")}
																	percent={focusToPercentX(selectedZoomFocus.cx)}
																	onChange={(p) =>
																		onZoomFocusCoordinateChange({
																			cx: percentToFocusX(p),
																			cy: selectedZoomFocus.cy,
																		})
																	}
																	onCommit={onZoomFocusCoordinateCommit}
																/>
															</div>
															<div className="flex flex-col gap-1">
																<label className="text-[10px] font-medium text-white/70 uppercase tracking-wider">
																	{t("zoom.position.y")}
																</label>
																<ZoomFocusCoordInput
																	ariaLabel={t("zoom.position.y")}
																	percent={focusToPercentY(selectedZoomFocus.cy)}
																	onChange={(p) =>
																		onZoomFocusCoordinateChange({
																			cx: selectedZoomFocus.cx,
																			cy: percentToFocusY(p),
																		})
																	}
																	onCommit={onZoomFocusCoordinateCommit}
																/>
															</div>
														</div>
													</div>
												);
											})()}
										{zoomEnabled && (
											<div>
												<span className="text-[11px] font-medium text-white/70 mb-1.5 block">
													{t("zoom.threeD.title")}
												</span>
												<div className="grid grid-cols-3 gap-1.5">
													{ROTATION_3D_PRESET_ORDER.map((preset) => {
														const isActive = selectedZoomRotationPreset === preset;
														return (
															<Button
																key={preset}
																type="button"
																onClick={() =>
																	onZoomRotationPresetChange?.(isActive ? null : preset)
																}
																className={cn(
																	"h-8 w-full rounded-lg border px-1 text-center transition-all duration-150 ease-out cursor-pointer",
																	isActive
																		? "border-[#d97757]/60 bg-[#d97757] text-white"
																		: "border-white/[0.06] bg-white/[0.035] text-white/70 hover:bg-white/[0.075] hover:border-white/15 hover:text-white",
																)}
															>
																<span className="text-xs font-semibold capitalize">
																	{t(`zoom.threeD.preset.${preset}`)}
																</span>
															</Button>
														);
													})}
												</div>
											</div>
										)}

										{zoomEnabled && (
											<Button
												onClick={handleDeleteClick}
												variant="destructive"
												size="sm"
												className="mt-1 w-full gap-2 bg-red-500/10 text-red-400 border border-red-500/20 hover:bg-red-500/20 hover:border-red-500/30 transition-all h-8 text-xs"
											>
												<Trash2 className="w-3 h-3" />
												{t("zoom.deleteZoom")}
											</Button>
										)}
									</div>
								)}

								{trimEnabled && (
									<div className="mb-4">
										<Button
											onClick={handleTrimDeleteClick}
											variant="destructive"
											size="sm"
											className="w-full gap-2 bg-red-500/10 text-red-400 border border-red-500/20 hover:bg-red-500/20 hover:border-red-500/30 transition-all h-8 text-xs"
										>
											<Trash2 className="w-3 h-3" />
											{t("trim.deleteRegion")}
										</Button>
									</div>
								)}

								{selectedSpeedId && (
									<div className="editor-panel-section mb-3 space-y-3 px-1">
										<div className="flex items-center justify-between">
											<span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/50">
												{t("speed.playbackSpeed")}
											</span>
											{selectedSpeedId && selectedSpeedValue && (
												<span className="rounded-full border border-[#d97706]/25 bg-[#d97706]/10 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-[#d97706]">
													{SPEED_OPTIONS.find((o) => o.speed === selectedSpeedValue)?.label ??
														`${selectedSpeedValue}×`}
												</span>
											)}
										</div>
										<div className="grid grid-cols-5 gap-1">
											{SPEED_OPTIONS.map((option) => {
												const isActive = selectedSpeedValue === option.speed;
												return (
													<Button
														key={option.speed}
														type="button"
														disabled={!selectedSpeedId}
														onClick={() => onSpeedChange?.(option.speed)}
														className={cn(
															"h-8 w-full rounded-lg border px-1 text-center transition-all duration-150 ease-out",
															selectedSpeedId
																? "opacity-100 cursor-pointer"
																: "opacity-40 cursor-not-allowed",
															isActive
																? "border-[#d97706]/70 bg-[#d97706] text-white shadow-[0_8px_20px_rgba(217,119,6,0.16)]"
																: "border-white/[0.06] bg-white/[0.035] text-white/70 hover:bg-white/[0.075] hover:border-white/15 hover:text-white",
														)}
													>
														<span className="text-[11px] font-semibold">{option.label}</span>
													</Button>
												);
											})}
										</div>
										<div className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-white/[0.03] px-2 py-1.5">
											<span
												className={cn(
													"text-[11px]",
													selectedSpeedId ? "text-white/50" : "text-white/50",
												)}
											>
												{t("speed.customPlaybackSpeed")}
											</span>
											{selectedSpeedId ? (
												<CustomSpeedInput
													value={selectedSpeedValue ?? 1}
													onChange={(val) => onSpeedChange?.(val)}
													onError={() => toast.error(t("speed.maxSpeedError"))}
												/>
											) : (
												<div className="flex items-center gap-1 opacity-40">
													<div className="w-12 bg-white/5 border border-white/10 rounded-md px-1 py-0.5 text-[11px] font-semibold text-white/50 text-center">
														--
													</div>
													<span className="text-[11px] font-semibold text-white/50">×</span>
												</div>
											)}
										</div>
										{selectedSpeedId && (
											<Button
												onClick={() => selectedSpeedId && onSpeedDelete?.(selectedSpeedId)}
												variant="destructive"
												size="sm"
												className="w-full gap-2 bg-red-500/10 text-red-400 border border-red-500/20 hover:bg-red-500/20 hover:border-red-500/30 transition-all h-8 text-xs"
											>
												<Trash2 className="w-3 h-3" />
												{t("speed.deleteRegion")}
											</Button>
										)}
									</div>
								)}

								{!hasTimelineSelection && (
									<Accordion type="multiple" value={[activePanelMode]} className="space-y-2">
										{hasWebcam && activePanelMode === "layout" && (
											<AccordionItem value="layout" className="editor-panel-section px-3">
												<AccordionTrigger className="py-2.5 hover:no-underline">
													<div className="flex items-center gap-2">
														<Sparkles className="w-4 h-4 text-[#d97757]" />
														<span className="text-xs font-medium">{t("layout.title")}</span>
													</div>
												</AccordionTrigger>
												<AccordionContent className="pb-3">
													<div className="p-2 rounded-lg editor-control-surface">
														<div className="text-[10px] font-medium text-white mb-1.5">
															{t("layout.preset")}
														</div>
														<Select
															value={webcamLayoutPreset}
															onValueChange={(value: WebcamLayoutPreset) =>
																onWebcamLayoutPresetChange?.(value)
															}
														>
															<SelectTrigger className="h-8 bg-black/20 border-white/10 text-xs">
																<SelectValue placeholder={t("layout.selectPreset")} />
															</SelectTrigger>
															<SelectContent>
																{WEBCAM_LAYOUT_PRESETS.filter((preset) => {
																	if (preset.value === "picture-in-picture") return true;
																	if (preset.value === "no-webcam") return true;
																	if (preset.value === "vertical-stack") return isPortraitCanvas;
																	return !isPortraitCanvas;
																}).map((preset) => (
																	<SelectItem
																		key={preset.value}
																		value={preset.value}
																		className="text-xs"
																	>
																		{preset.value === "picture-in-picture"
																			? t("layout.pictureInPicture")
																			: preset.value === "vertical-stack"
																				? t("layout.verticalStack")
																				: preset.value === "no-webcam"
																					? t("layout.noWebcam")
																					: t("layout.dualFrame")}
																	</SelectItem>
																))}
															</SelectContent>
														</Select>
													</div>
													{webcamLayoutPreset !== "no-webcam" && (
														<div className="mt-2 flex items-center justify-between p-2 rounded-lg editor-control-surface">
															<div className="text-[10px] font-medium text-white">
																{t("layout.mirrorWebcam")}
															</div>
															<Switch
																checked={webcamMirrored}
																onCheckedChange={onWebcamMirroredChange}
																className="data-[state=checked]:bg-[#d97757] scale-90"
																aria-label={t("layout.mirrorWebcam")}
															/>
														</div>
													)}
													{webcamLayoutPreset === "picture-in-picture" && (
														<div className="mt-2 flex items-center justify-between p-2 rounded-lg editor-control-surface">
															<div className="flex items-center gap-1 text-[10px] font-medium text-white">
																<span>{t("layout.reactiveWebcam")}</span>
																<Tooltip
																	content={t("layout.reactiveWebcamDescription")}
																	className="max-w-[220px] leading-snug whitespace-normal"
																>
																	<button
																		type="button"
																		className="text-white/70 transition-colors hover:text-white"
																		aria-label={t("layout.reactiveWebcamDescription")}
																	>
																		<Info size={11} />
																	</button>
																</Tooltip>
															</div>
															<Switch
																checked={webcamReactiveZoom}
																onCheckedChange={onWebcamReactiveZoomChange}
																className="data-[state=checked]:bg-[#d97757] scale-90"
																aria-label={t("layout.reactiveWebcam")}
															/>
														</div>
													)}
													{webcamLayoutPreset === "picture-in-picture" && (
														<div className="mt-2 p-2 rounded-lg editor-control-surface">
															<div className="text-[10px] font-medium text-white mb-1.5">
																{t("layout.webcamShape")}
															</div>
															<div className="grid grid-cols-4 gap-1.5">
																{(
																	[
																		{ value: "rectangle", label: "Rect" },
																		{ value: "circle", label: "Circle" },
																		{ value: "square", label: "Square" },
																		{ value: "rounded", label: "Rounded" },
																	] as Array<{ value: WebcamMaskShape; label: string }>
																).map((shape) => (
																	<button
																		key={shape.value}
																		type="button"
																		onClick={() => onWebcamMaskShapeChange?.(shape.value)}
																		className={cn(
																			"h-10 rounded-lg border flex flex-col items-center justify-center gap-0.5 transition-all",
																			webcamMaskShape === shape.value
																				? "bg-[#d97757] border-[#d97757] text-white"
																				: "bg-white/5 border-white/10 hover:bg-white/10 hover:border-white/20 text-white/70",
																		)}
																	>
																		<svg
																			width="16"
																			height="16"
																			viewBox="0 0 16 16"
																			fill="none"
																			xmlns="http://www.w3.org/2000/svg"
																		>
																			{shape.value === "rectangle" && (
																				<rect
																					x="1"
																					y="3"
																					width="14"
																					height="10"
																					rx="2"
																					stroke="currentColor"
																					strokeWidth="1.5"
																				/>
																			)}
																			{shape.value === "circle" && (
																				<circle
																					cx="8"
																					cy="8"
																					r="6.5"
																					stroke="currentColor"
																					strokeWidth="1.5"
																				/>
																			)}
																			{shape.value === "square" && (
																				<rect
																					x="2"
																					y="2"
																					width="12"
																					height="12"
																					rx="1"
																					stroke="currentColor"
																					strokeWidth="1.5"
																				/>
																			)}
																			{shape.value === "rounded" && (
																				<rect
																					x="1"
																					y="3"
																					width="14"
																					height="10"
																					rx="5"
																					stroke="currentColor"
																					strokeWidth="1.5"
																				/>
																			)}
																		</svg>
																		<span className="text-[8px] leading-none">{shape.label}</span>
																	</button>
																))}
															</div>
														</div>
													)}
													{webcamLayoutPreset === "picture-in-picture" && (
														<div className="p-2 rounded-lg editor-control-surface mt-2">
															<div className="flex items-center justify-between mb-1.5">
																<div className="text-[10px] font-medium text-white">
																	{t("layout.webcamSize")}
																</div>
																<div className="text-[10px] font-medium text-white/70">
																	{webcamSizePreset}%
																</div>
															</div>
															<Slider
																value={[webcamSizePreset]}
																onValueChange={(values) => onWebcamSizePresetChange?.(values[0])}
																onValueCommit={() => onWebcamSizePresetCommit?.()}
																min={10}
																max={50}
																step={1}
																className="w-full"
															/>
														</div>
													)}
													{webcamLayoutPreset === "picture-in-picture" &&
														(webcamMaskShape === "rectangle" || webcamMaskShape === "square") && (
															<div className="p-2 rounded-lg editor-control-surface mt-2">
																<div className="flex items-center justify-between mb-1.5">
																	<div className="text-[10px] font-medium text-white">
																		Camera Corner Radius
																	</div>
																	<div className="text-[10px] font-medium text-white/70">
																		{webcamBorderRadius}px
																	</div>
																</div>
																<Slider
																	value={[webcamBorderRadius]}
																	onValueChange={(values) =>
																		onWebcamBorderRadiusChange?.(values[0])
																	}
																	onValueCommit={() => onWebcamBorderRadiusCommit?.()}
																	min={0}
																	max={50}
																	step={1}
																	className="w-full"
																/>
															</div>
														)}
													{webcamLayoutPreset === "picture-in-picture" && (
														<div className="p-2 rounded-lg editor-control-surface mt-2">
															<div className="flex items-center justify-between mb-1.5">
																<div className="text-[10px] font-medium text-white">
																	Camera Shadow Intensity
																</div>
																<div className="text-[10px] font-medium text-white/70">
																	{Math.round(webcamShadowIntensity * 100)}%
																</div>
															</div>
															<Slider
																value={[webcamShadowIntensity]}
																onValueChange={(values) => onWebcamShadowChange?.(values[0])}
																onValueCommit={() => onWebcamShadowCommit?.()}
																min={0}
																max={1}
																step={0.01}
																className="w-full"
															/>
														</div>
													)}
												</AccordionContent>
											</AccordionItem>
										)}

										{(activePanelMode === "effects" || activePanelMode === "cursor") && (
											<AccordionItem value={activePanelMode} className="editor-panel-section px-3">
												<AccordionTrigger className="py-2.5 hover:no-underline">
													<div className="flex items-center gap-2">
														{activePanelMode === "cursor" ? (
															<MousePointerClick className="w-4 h-4 text-[#d97757]" />
														) : (
															<SlidersHorizontal className="w-4 h-4 text-[#d97757]" />
														)}
														<span className="text-xs font-medium">{t("effects.title")}</span>
													</div>
												</AccordionTrigger>
												<AccordionContent className="pb-3">
													{activePanelMode === "effects" && (
														<>
															<div className="mb-3">
																<div className="flex items-center justify-between p-2 rounded-lg editor-control-surface">
																	<div className="text-[10px] font-medium text-white">
																		{t("effects.blurBg")}
																	</div>
																	<Switch
																		checked={showBlur}
																		onCheckedChange={onBlurChange}
																		className="data-[state=checked]:bg-[#d97757] scale-90"
																	/>
																</div>
															</div>

															<div className="grid grid-cols-2 gap-2">
																<div className="p-2 rounded-lg editor-control-surface">
																	<div className="flex items-center justify-between mb-1">
																		<div className="text-[10px] font-medium text-white">
																			{t("effects.motionBlur")}
																		</div>
																		<span className="text-[10px] text-white/50 font-mono">
																			{motionBlurAmount === 0
																				? t("effects.off")
																				: motionBlurAmount.toFixed(2)}
																		</span>
																	</div>
																	<Slider
																		value={[motionBlurAmount]}
																		onValueChange={(values) => onMotionBlurChange?.(values[0])}
																		onValueCommit={() => onMotionBlurCommit?.()}
																		min={0}
																		max={1}
																		step={0.01}
																		className="w-full [&_[role=slider]]:bg-[#d97757] [&_[role=slider]]:border-[#d97757] [&_[role=slider]]:h-3 [&_[role=slider]]:w-3"
																	/>
																</div>
																<div className="p-2 rounded-lg editor-control-surface">
																	<div className="flex items-center justify-between mb-1">
																		<div className="text-[10px] font-medium text-white">
																			{t("effects.shadow")}
																		</div>
																		<span className="text-[10px] text-white/50 font-mono">
																			{Math.round(shadowIntensity * 100)}%
																		</span>
																	</div>
																	<Slider
																		value={[shadowIntensity]}
																		onValueChange={(values) => onShadowChange?.(values[0])}
																		onValueCommit={() => onShadowCommit?.()}
																		min={0}
																		max={1}
																		step={0.01}
																		className="w-full [&_[role=slider]]:bg-[#d97757] [&_[role=slider]]:border-[#d97757] [&_[role=slider]]:h-3 [&_[role=slider]]:w-3"
																	/>
																</div>
																<div className="p-2 rounded-lg editor-control-surface">
																	<div className="flex items-center justify-between mb-1">
																		<div className="text-[10px] font-medium text-white">
																			{t("effects.roundness")}
																		</div>
																		<span className="text-[10px] text-white/50 font-mono">
																			{borderRadius}px
																		</span>
																	</div>
																	<Slider
																		value={[borderRadius]}
																		onValueChange={(values) => onBorderRadiusChange?.(values[0])}
																		onValueCommit={() => onBorderRadiusCommit?.()}
																		min={0}
																		max={64}
																		step={0.5}
																		className="w-full [&_[role=slider]]:bg-[#d97757] [&_[role=slider]]:border-[#d97757] [&_[role=slider]]:h-3 [&_[role=slider]]:w-3"
																	/>
																</div>
																<div
																	className={`p-2 rounded-lg editor-control-surface ${webcamLayoutPreset === "vertical-stack" ? "opacity-40 pointer-events-none" : ""}`}
																>
																	<div className="flex items-center justify-between mb-1">
																		<div className="text-[10px] font-medium text-white">
																			{t("effects.padding")}
																		</div>
																		<span className="text-[10px] text-white/50 font-mono">
																			{webcamLayoutPreset === "vertical-stack"
																				? "—"
																				: `${padding}%`}
																		</span>
																	</div>
																	<Slider
																		value={[webcamLayoutPreset === "vertical-stack" ? 0 : padding]}
																		onValueChange={(values) => onPaddingChange?.(values[0])}
																		onValueCommit={() => onPaddingCommit?.()}
																		min={0}
																		max={100}
																		step={1}
																		disabled={webcamLayoutPreset === "vertical-stack"}
																		className="w-full [&_[role=slider]]:bg-[#d97757] [&_[role=slider]]:border-[#d97757] [&_[role=slider]]:h-3 [&_[role=slider]]:w-3"
																	/>
																</div>
															</div>
														</>
													)}

													{activePanelMode === "cursor" && showCursorSettings && (
														<div className="p-2 rounded-lg editor-control-surface mt-2 space-y-3">
															{!hasCursorData && (
																<div className="flex gap-2 rounded-lg border border-amber-500/20 bg-amber-500/5 p-2.5 text-[10px] text-amber-200/80 leading-normal">
																	<Info className="w-3.5 h-3.5 shrink-0 text-amber-500/80 mt-0.5" />
																	<span>
																		No custom cursor data was recorded for this video. To customize,
																		select "Cursor" in the HUD before recording.
																	</span>
																</div>
															)}
															<div className="flex items-center justify-between">
																<div className="text-[10px] font-medium text-white">
																	{t("cursor.show")}
																</div>
																<Switch
																	checked={showCursor}
																	onCheckedChange={onShowCursorChange}
																	className="data-[state=checked]:bg-[#d97757] scale-90"
																/>
															</div>
															{showCursor && (
																<>
																	<div className="flex items-center justify-between">
																		<div className="flex items-center gap-1 text-[10px] font-medium text-white">
																			<span>{t("cursor.clipToBounds")}</span>
																			<Tooltip
																				content={t("cursor.clipToBoundsDescription")}
																				className="max-w-[220px] leading-snug whitespace-normal"
																			>
																				<button
																					type="button"
																					className="text-white/70 transition-colors hover:text-white"
																					aria-label={t("cursor.clipToBoundsDescription")}
																				>
																					<Info size={11} />
																				</button>
																			</Tooltip>
																		</div>
																		<Switch
																			checked={cursorClipToBounds}
																			onCheckedChange={onCursorClipToBoundsChange}
																			className="data-[state=checked]:bg-[#d97757] scale-90"
																			aria-label={t("cursor.clipToBounds")}
																		/>
																	</div>
																	{cursorThemeOptions.length > 1 && (
																		<div className="space-y-1.5">
																			<div className="text-[10px] font-medium text-white">
																				{t("cursor.theme")}
																			</div>
																			<div className="flex flex-wrap gap-1.5">
																				{cursorThemeOptions.map((option) => {
																					const isSelected = cursorTheme === option.id;
																					return (
																						<button
																							type="button"
																							key={option.id}
																							title={option.name}
																							aria-label={option.name}
																							aria-pressed={isSelected}
																							onClick={() => onCursorThemeChange?.(option.id)}
																							className={cn(
																								"flex items-center justify-center w-8 h-8 rounded-lg border overflow-hidden transition-all duration-150 shadow-sm bg-white/5",
																								isSelected
																									? "border-[#d97757] ring-1 ring-[#d97757]/30"
																									: "border-white/10 hover:border-[#d97757]/40 opacity-80 hover:opacity-100",
																							)}
																						>
																							<img
																								src={option.previewUrl}
																								alt=""
																								className="w-5 h-5 object-contain"
																								draggable={false}
																							/>
																						</button>
																					);
																				})}
																			</div>
																		</div>
																	)}
																	<div className="grid grid-cols-2 gap-2">
																		<div className="p-2 rounded-lg bg-white/5 border border-white/5">
																			<div className="flex items-center justify-between mb-1">
																				<div className="text-[10px] font-medium text-white">
																					{t("cursor.size")}
																				</div>
																				<span className="text-[10px] text-white/50 font-mono">
																					{cursorSize.toFixed(1)}
																				</span>
																			</div>
																			<Slider
																				value={[cursorSize]}
																				onValueChange={(values) => onCursorSizeChange?.(values[0])}
																				min={0.5}
																				max={10}
																				step={0.1}
																				className="w-full [&_[role=slider]]:bg-[#d97757] [&_[role=slider]]:border-[#d97757] [&_[role=slider]]:h-3 [&_[role=slider]]:w-3"
																			/>
																		</div>
																		<div className="p-2 rounded-lg bg-white/5 border border-white/5">
																			<div className="flex items-center justify-between mb-1">
																				<div className="text-[10px] font-medium text-white">
																					{t("cursor.smoothing")}
																				</div>
																				<span className="text-[10px] text-white/50 font-mono">
																					{Math.round(cursorSmoothing * 100)}%
																				</span>
																			</div>
																			<Slider
																				value={[cursorSmoothing]}
																				onValueChange={(values) =>
																					onCursorSmoothingChange?.(values[0])
																				}
																				min={0}
																				max={1}
																				step={0.01}
																				className="w-full [&_[role=slider]]:bg-[#d97757] [&_[role=slider]]:border-[#d97757] [&_[role=slider]]:h-3 [&_[role=slider]]:w-3"
																			/>
																		</div>
																		<div className="p-2 rounded-lg bg-white/5 border border-white/5">
																			<div className="flex items-center justify-between mb-1">
																				<div className="text-[10px] font-medium text-white">
																					{t("cursor.motionBlur")}
																				</div>
																				<span className="text-[10px] text-white/50 font-mono">
																					{Math.round(cursorMotionBlur * 100)}%
																				</span>
																			</div>
																			<Slider
																				value={[cursorMotionBlur]}
																				onValueChange={(values) =>
																					onCursorMotionBlurChange?.(values[0])
																				}
																				min={0}
																				max={1}
																				step={0.01}
																				className="w-full [&_[role=slider]]:bg-[#d97757] [&_[role=slider]]:border-[#d97757] [&_[role=slider]]:h-3 [&_[role=slider]]:w-3"
																			/>
																		</div>
																		<div className="p-2 rounded-lg bg-white/5 border border-white/5">
																			<div className="flex items-center justify-between mb-1">
																				<div className="text-[10px] font-medium text-white">
																					{t("cursor.clickBounce")}
																				</div>
																				<span className="text-[10px] text-white/50 font-mono">
																					{cursorClickBounce.toFixed(1)}
																				</span>
																			</div>
																			<Slider
																				value={[cursorClickBounce]}
																				onValueChange={(values) =>
																					onCursorClickBounceChange?.(values[0])
																				}
																				min={0}
																				max={5}
																				step={0.1}
																				className="w-full [&_[role=slider]]:bg-[#d97757] [&_[role=slider]]:border-[#d97757] [&_[role=slider]]:h-3 [&_[role=slider]]:w-3"
																			/>
																		</div>
																	</div>
																</>
															)}
														</div>
													)}
												</AccordionContent>
											</AccordionItem>
										)}

										{activePanelMode === "music" && (
											<AccordionItem value="music" className="editor-panel-section px-3">
												<AccordionTrigger className="py-2.5 hover:no-underline">
													<div className="flex items-center gap-2">
														<Music className="w-4 h-4 text-[#d97757]" />
														<span className="text-xs font-medium">{t("music.title")}</span>
													</div>
												</AccordionTrigger>
												<AccordionContent className="pb-3 space-y-4">
													<div className="space-y-1.5 p-2 rounded-lg bg-white/5 border border-white/5">
														<div className="flex items-center justify-between">
															<span className="text-[10px] font-medium text-white">
																{t("music.volume")}
															</span>
															<span className="text-[10px] text-white/50 font-mono">
																{Math.round((backgroundMusicVolume ?? 0.5) * 100)}%
															</span>
														</div>
														<Slider
															value={[backgroundMusicVolume ?? 0.5]}
															onValueChange={(values) => onBackgroundMusicVolumeChange?.(values[0])}
															min={0}
															max={1}
															step={0.01}
															className="w-full [&_[role=slider]]:bg-[#d97757] [&_[role=slider]]:border-[#d97757] [&_[role=slider]]:h-3 [&_[role=slider]]:w-3"
														/>
													</div>

													<div className="space-y-1.5">
														<span className="text-[10px] font-medium text-white/70 uppercase tracking-wider">
															{t("music.presets")}
														</span>
														<div className="grid grid-cols-2 gap-2">
															{[
																{ id: "", name: t("music.none") },
																{
																	id: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3",
																	name: t("music.lofi"),
																},
																{
																	id: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-2.mp3",
																	name: t("music.corporate"),
																},
																{
																	id: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-3.mp3",
																	name: t("music.ambient"),
																},
															].map((track) => {
																const isSelected = backgroundMusicUrl === track.id;
																return (
																	<Button
																		key={track.id}
																		type="button"
																		variant="outline"
																		onClick={() => onBackgroundMusicUrlChange?.(track.id)}
																		className={cn(
																			"h-10 text-[10px] px-2 flex flex-col justify-center items-center text-center transition-all w-full border text-white",
																			isSelected
																				? "border-[#d97757] bg-[#d97757]/10"
																				: "border-white/10 bg-white/5 hover:border-[#d97757]/40 hover:bg-white/10",
																		)}
																	>
																		<span className="font-semibold">{track.name}</span>
																	</Button>
																);
															})}
														</div>
													</div>

													<div className="space-y-2 pt-2 border-t border-white/5">
														<input
															type="file"
															ref={audioInputRef}
															onChange={handleAudioUpload}
															accept="audio/*,.mp3,.wav,.m4a,.ogg,.aac"
															className="hidden"
														/>
														<Button
															onClick={() => audioInputRef.current?.click()}
															variant="outline"
															className="w-full gap-2 bg-white/5 text-white border-white/10 hover:bg-[#d97757] hover:text-white hover:border-[#d97757] transition-all h-7 text-[10px]"
														>
															<Upload className="w-3 h-3" />
															{t("music.uploadCustom")}
														</Button>

														{customAudioTracks.length > 0 && (
															<div className="space-y-1.5 mt-2">
																{customAudioTracks.map((track, idx) => {
																	const isSelected = backgroundMusicUrl === track.url;
																	return (
																		<div
																			key={idx}
																			onClick={() => onBackgroundMusicUrlChange?.(track.url)}
																			className={cn(
																				"flex items-center justify-between p-2 rounded-lg border cursor-pointer transition-all duration-150 relative text-[10px] text-white",
																				isSelected
																					? "border-[#d97757] bg-[#d97757]/10"
																					: "border-white/10 bg-white/5 hover:border-[#d97757]/40 hover:bg-white/10",
																			)}
																		>
																			<span className="truncate max-w-[80%] font-semibold">
																				{track.name}
																			</span>
																			<button
																				onClick={(e) => {
																					e.stopPropagation();
																					setCustomAudioTracks((prev) =>
																						prev.filter((t) => t.url !== track.url),
																					);
																					if (isSelected) {
																						onBackgroundMusicUrlChange?.("");
																					}
																				}}
																				className="w-4 h-4 bg-red-500/80 hover:bg-red-500 rounded-full flex items-center justify-center transition-colors"
																			>
																				<X className="w-2.5 h-2.5 text-white" />
																			</button>
																		</div>
																	);
																})}
															</div>
														)}
													</div>
												</AccordionContent>
											</AccordionItem>
										)}
									</Accordion>
								)}
							</div>
						</>
					)}
				</div>
			</div>

			<div className="flex-shrink-0 p-3 border-t border-white/[0.06]">
				{activePanelMode === "export" && !hasTimelineSelection && (
					<>
						<div className="flex items-center gap-2 mb-3">
							<button
								data-testid={getTestId("mp4-format-button")}
								onClick={() => onExportFormatChange?.("mp4")}
								className={cn(
									"flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg border transition-all text-xs font-medium",
									exportFormat === "mp4"
										? "bg-[#d97757]/10 border-[#d97757]/50 text-white"
										: "bg-white/5 border-white/10 text-white/70 hover:bg-white/10 hover:text-white",
								)}
							>
								<Film className="w-3.5 h-3.5" />
								{t("exportFormat.mp4")}
							</button>
							<button
								data-testid={getTestId("gif-format-button")}
								onClick={() => onExportFormatChange?.("gif")}
								className={cn(
									"flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg border transition-all text-xs font-medium",
									exportFormat === "gif"
										? "bg-[#d97757]/10 border-[#d97757]/50 text-white"
										: "bg-white/5 border-white/10 text-white/70 hover:bg-white/10 hover:text-white",
								)}
							>
								<Image className="w-3.5 h-3.5" />
								{t("exportFormat.gif")}
							</button>
						</div>

						{exportFormat === "mp4" && (
							<div className="mb-3 space-y-1.5">
								{sourceDimensions && (
									<div className="flex items-center justify-between px-0.5 text-[10px] leading-none text-white/50">
										<span>{t("exportQuality.title")}</span>
										<span>
											Source {sourceDimensions.width}x{sourceDimensions.height}
										</span>
									</div>
								)}
								<div className="bg-white/5 border border-white/5 p-0.5 w-full grid grid-cols-3 h-9 rounded-lg">
									<button
										onClick={() => onExportQualityChange?.("medium")}
										className={cn(
											"rounded-md transition-all text-[10px] font-medium flex flex-col items-center justify-center leading-none gap-0.5",
											exportQuality === "medium"
												? "bg-white text-black"
												: "text-white/70 hover:text-white",
										)}
									>
										<span>{t("exportQuality.low")}</span>
										{sourceDimensions &&
											sourceDimensions.shortSide < MP4_EXPORT_SHORT_SIDES.medium && (
												<span
													className={cn(
														"text-[8px] font-medium",
														exportQuality === "medium" ? "text-black/55" : "text-amber-300/80",
													)}
												>
													Upscale
												</span>
											)}
									</button>
									<button
										onClick={() => onExportQualityChange?.("good")}
										className={cn(
											"rounded-md transition-all text-[10px] font-medium flex flex-col items-center justify-center leading-none gap-0.5",
											exportQuality === "good"
												? "bg-white text-black"
												: "text-white/70 hover:text-white",
										)}
									>
										<span>{t("exportQuality.medium")}</span>
										{sourceDimensions &&
											sourceDimensions.shortSide < MP4_EXPORT_SHORT_SIDES.good && (
												<span
													className={cn(
														"text-[8px] font-medium",
														exportQuality === "good" ? "text-black/55" : "text-amber-300/80",
													)}
												>
													Upscale
												</span>
											)}
									</button>
									<button
										onClick={() => onExportQualityChange?.("source")}
										className={cn(
											"rounded-md transition-all text-[10px] font-medium flex flex-col items-center justify-center leading-none gap-0.5",
											exportQuality === "source"
												? "bg-white text-black"
												: "text-white/70 hover:text-white",
										)}
									>
										<span>{t("exportQuality.high")}</span>
										{sourceDimensions && (
											<span
												className={cn(
													"text-[8px] font-medium",
													exportQuality === "source" ? "text-black/55" : "text-white/50",
												)}
											>
												{sourceDimensions.shortSide}p
											</span>
										)}
									</button>
								</div>
							</div>
						)}

						{exportFormat === "gif" && (
							<div className="mb-3 space-y-2">
								<div className="flex items-center gap-2">
									<div className="flex-1 bg-white/5 border border-white/5 p-0.5 grid grid-cols-4 h-7 rounded-lg">
										{GIF_FRAME_RATES.map((rate) => (
											<button
												key={rate.value}
												onClick={() => onGifFrameRateChange?.(rate.value)}
												className={cn(
													"rounded-md transition-all text-[10px] font-medium",
													gifFrameRate === rate.value
														? "bg-white text-black"
														: "text-white/70 hover:text-white",
												)}
											>
												{rate.value}
											</button>
										))}
									</div>
									<div className="flex-1 bg-white/5 border border-white/5 p-0.5 grid grid-cols-3 h-7 rounded-lg">
										{Object.entries(GIF_SIZE_PRESETS).map(([key, _preset]) => (
											<button
												key={key}
												data-testid={getTestId(`gif-size-button-${key}`)}
												onClick={() => onGifSizePresetChange?.(key as GifSizePreset)}
												className={cn(
													"rounded-md transition-all text-[10px] font-medium",
													gifSizePreset === key
														? "bg-white text-black"
														: "text-white/70 hover:text-white",
												)}
											>
												{key === "original"
													? "Orig"
													: key.charAt(0).toUpperCase() + key.slice(1, 3)}
											</button>
										))}
									</div>
								</div>
								<div className="flex items-center justify-between">
									<span className="text-[10px] text-white/50">
										{gifOutputDimensions.width} × {gifOutputDimensions.height}px
									</span>
									<div className="flex items-center gap-2">
										<span className="text-[10px] text-white/70">{t("gifSettings.loop")}</span>
										<Switch
											checked={gifLoop}
											onCheckedChange={onGifLoopChange}
											className="data-[state=checked]:bg-[#d97757] scale-75"
										/>
									</div>
								</div>
							</div>
						)}

						{unsavedExport && (
							<Button
								type="button"
								size="lg"
								onClick={onSaveUnsavedExport}
								className="w-full mb-2 py-5 text-sm font-semibold flex items-center justify-center gap-2 bg-indigo-500 text-white rounded-xl shadow-lg shadow-indigo-500/20 hover:bg-indigo-500/90 hover:scale-[1.02] active:scale-[0.98] transition-all duration-200"
							>
								<Download className="w-4 h-4" />
								{t("export.chooseSaveLocation")}
							</Button>
						)}
					</>
				)}
			</div>
		</div>
	);
}
