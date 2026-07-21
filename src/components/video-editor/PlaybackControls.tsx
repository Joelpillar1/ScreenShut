import { Maximize, Minimize, Pause, Play, SkipBack, SkipForward } from "lucide-react";
import { useScopedT } from "@/contexts/I18nContext";
import { cn } from "@/lib/utils";
import { Button } from "../ui/button";

/** Skip amount for back/forward transport buttons. */
export const PLAYBACK_SKIP_SECONDS = 5;

interface PlaybackControlsProps {
	isPlaying: boolean;
	currentTime: number;
	duration: number;
	isFullscreen?: boolean;
	onToggleFullscreen?: () => void;
	onTogglePlayPause: () => void;
	onSeek: (time: number) => void;
	/** Denser styling for embedding in the timeline toolbar. */
	compact?: boolean;
}

/** `0:29.68` — minutes:seconds.centiseconds */
function formatClock(seconds: number): string {
	if (!Number.isFinite(seconds) || seconds < 0) return "0:00.00";
	const totalCs = Math.floor(seconds * 100);
	const mins = Math.floor(totalCs / 6000);
	const secs = Math.floor((totalCs % 6000) / 100);
	const cs = totalCs % 100;
	return `${mins}:${secs.toString().padStart(2, "0")}.${cs.toString().padStart(2, "0")}`;
}

function clampSeek(time: number, duration: number): number {
	if (!Number.isFinite(duration) || duration <= 0) return Math.max(0, time);
	return Math.min(duration, Math.max(0, time));
}

export default function PlaybackControls({
	isPlaying,
	currentTime,
	duration,
	isFullscreen = false,
	onToggleFullscreen,
	onTogglePlayPause,
	onSeek,
	compact = false,
}: PlaybackControlsProps) {
	const t = useScopedT("common");

	function handleSeekChange(e: React.ChangeEvent<HTMLInputElement>) {
		onSeek(parseFloat(e.target.value));
	}

	const progress = duration > 0 ? (currentTime / duration) * 100 : 0;
	const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 0;

	const skipBackward = () => onSeek(clampSeek(currentTime - PLAYBACK_SKIP_SECONDS, safeDuration));
	const skipForward = () => onSeek(clampSeek(currentTime + PLAYBACK_SKIP_SECONDS, safeDuration));

	return (
		<div
			className={cn(
				"flex items-center gap-2 rounded-full border border-white/10 bg-[#191919] transition-colors",
				compact
					? "px-1.5 py-0.5 shadow-none hover:border-white/15"
					: "px-1 py-0.5 bg-black/60 backdrop-blur-md shadow-xl hover:bg-black/70 hover:border-white/20",
			)}
		>
			<div className="flex items-center gap-0.5 shrink-0">
				<Button
					onClick={skipBackward}
					size="icon"
					variant="ghost"
					className={cn(
						"rounded-full border-0 bg-transparent text-white/70 hover:text-white hover:bg-white/10 shadow-none",
						compact ? "w-6 h-6" : "w-7 h-7",
					)}
					aria-label={t("playback.skipBackward", { seconds: PLAYBACK_SKIP_SECONDS })}
					title={t("playback.skipBackward", { seconds: PLAYBACK_SKIP_SECONDS })}
				>
					<SkipBack className={compact ? "w-3 h-3" : "w-3.5 h-3.5"} />
				</Button>
				<Button
					onClick={onTogglePlayPause}
					size="icon"
					className={cn(
						"rounded-full transition-all duration-200 border border-white/10",
						compact ? "w-7 h-7" : "w-8 h-8",
						isPlaying
							? "bg-white/10 text-white hover:bg-white/20"
							: "bg-white text-black hover:bg-white/90 hover:scale-105 shadow-[0_0_15px_rgba(255,255,255,0.3)]",
					)}
					aria-label={isPlaying ? t("playback.pause") : t("playback.play")}
				>
					{isPlaying ? (
						<Pause className={cn("fill-current", compact ? "w-3 h-3" : "w-3.5 h-3.5")} />
					) : (
						<Play className={cn("fill-current ml-0.5", compact ? "w-3 h-3" : "w-3.5 h-3.5")} />
					)}
				</Button>
				<Button
					onClick={skipForward}
					size="icon"
					variant="ghost"
					className={cn(
						"rounded-full border-0 bg-transparent text-white/70 hover:text-white hover:bg-white/10 shadow-none",
						compact ? "w-6 h-6" : "w-7 h-7",
					)}
					aria-label={t("playback.skipForward", { seconds: PLAYBACK_SKIP_SECONDS })}
					title={t("playback.skipForward", { seconds: PLAYBACK_SKIP_SECONDS })}
				>
					<SkipForward className={compact ? "w-3 h-3" : "w-3.5 h-3.5"} />
				</Button>
			</div>

			<span
				className={cn(
					"font-medium text-slate-300 tabular-nums whitespace-nowrap shrink-0 tracking-tight",
					compact ? "text-[10px]" : "text-[11px]",
				)}
			>
				{formatClock(currentTime)}
				<span className="text-slate-500"> / </span>
				{formatClock(safeDuration)}
			</span>

			<div
				className={cn("flex-1 relative flex items-center group min-w-0", compact ? "h-5" : "h-6")}
			>
				<div className="absolute left-0 right-0 h-0.5 bg-white/10 rounded-full overflow-hidden">
					<div className="h-full bg-[#d97757] rounded-full" style={{ width: `${progress}%` }} />
				</div>

				<input
					type="range"
					min="0"
					max={safeDuration || 100}
					value={currentTime}
					onChange={handleSeekChange}
					step="0.01"
					className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
				/>

				<div
					className={cn(
						"absolute bg-white rounded-full shadow-lg pointer-events-none group-hover:scale-125 transition-transform duration-100",
						compact ? "w-2 h-2" : "w-2.5 h-2.5",
					)}
					style={{
						left: `${progress}%`,
						transform: "translateX(-50%)",
					}}
				/>
			</div>

			{onToggleFullscreen && (
				<Button
					onClick={onToggleFullscreen}
					size="icon"
					variant="ghost"
					className={cn(
						"rounded-full transition-all duration-200 border border-transparent bg-transparent hover:bg-white/10 text-white hover:text-white hover:border-white/10 shrink-0 shadow-none ml-0.5",
						compact ? "w-6 h-6" : "w-7 h-7",
					)}
					aria-label={isFullscreen ? t("playback.exitFullscreen") : t("playback.fullscreen")}
				>
					{isFullscreen ? (
						<Minimize className={compact ? "w-3 h-3" : "w-3.5 h-3.5"} />
					) : (
						<Maximize className={compact ? "w-3 h-3" : "w-3.5 h-3.5"} />
					)}
				</Button>
			)}
		</div>
	);
}
