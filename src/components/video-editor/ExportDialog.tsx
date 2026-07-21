import { Download, Film, Image, Loader2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useScopedT } from "@/contexts/I18nContext";
import type {
	ExportFormat,
	ExportProgress,
	ExportQuality,
	GifFrameRate,
	GifSizePreset,
} from "@/lib/exporter";
import { GIF_FRAME_RATES, GIF_SIZE_PRESETS } from "@/lib/exporter";
import { cn } from "@/lib/utils";

interface ExportDialogProps {
	isOpen: boolean;
	onClose: () => void;
	progress: ExportProgress | null;
	isExporting: boolean;
	error: string | null;
	onCancel?: () => void;
	exportFormat: ExportFormat;
	onExportFormatChange: (format: ExportFormat) => void;
	exportQuality: ExportQuality;
	onExportQualityChange: (quality: ExportQuality) => void;
	gifFrameRate: GifFrameRate;
	onGifFrameRateChange: (rate: GifFrameRate) => void;
	gifLoop: boolean;
	onGifLoopChange: (loop: boolean) => void;
	gifSizePreset: GifSizePreset;
	onGifSizePresetChange: (preset: GifSizePreset) => void;
	onStartExport: () => void;
	exportedFilePath?: string;
	onShowInFolder?: () => void;
	sourceDimensions: { width: number; height: number; shortSide: number } | null;
	gifOutputDimensions: { width: number; height: number };
}

const MP4_EXPORT_SHORT_SIDES = {
	medium: 720,
	good: 1080,
};

export function ExportDialog({
	isOpen,
	onClose,
	progress,
	isExporting,
	error,
	onCancel,
	exportFormat,
	onExportFormatChange,
	exportQuality,
	onExportQualityChange,
	gifFrameRate,
	onGifFrameRateChange,
	gifLoop,
	onGifLoopChange,
	gifSizePreset,
	onGifSizePresetChange,
	onStartExport,
	exportedFilePath,
	onShowInFolder,
	sourceDimensions,
	gifOutputDimensions,
}: ExportDialogProps) {
	const t = useScopedT("dialogs");
	const ts = useScopedT("settings");
	const [showSuccess, setShowSuccess] = useState(false);

	useEffect(() => {
		if (isExporting) {
			setShowSuccess(false);
		}
	}, [isExporting]);

	// Reset when the dialog opens fresh (not mid-export).
	useEffect(() => {
		if (isOpen && !isExporting && !progress) {
			setShowSuccess(false);
		}
	}, [isOpen, isExporting, progress]);

	useEffect(() => {
		if (!isExporting && progress && progress.percentage >= 100 && !error) {
			setShowSuccess(true);
			const timer = setTimeout(() => {
				setShowSuccess(false);
				onClose();
			}, 2000);
			return () => clearTimeout(timer);
		}
	}, [isExporting, progress, error, onClose]);

	if (!isOpen) return null;

	const formatLabel = exportFormat === "gif" ? "GIF" : "Video";

	// Compiling phase: frames are done but the export is still finishing.
	const isCompiling =
		isExporting && progress && progress.percentage >= 100 && exportFormat === "gif";
	const isFinalizing = progress?.phase === "finalizing";
	const renderProgress = progress?.renderProgress;

	const getStatusMessage = () => {
		if (error) return t("export.tryAgain");
		if (isCompiling || isFinalizing) {
			if (exportFormat === "mp4") {
				return t("export.finalizingVideo");
			}
			if (renderProgress !== undefined && renderProgress > 0) {
				return t("export.compilingGifProgress", { progress: String(renderProgress) });
			}
			return t("export.compilingGifWait");
		}
		return t("export.takeMoment");
	};

	const getTitle = () => {
		if (error) return t("export.failed");
		if (isFinalizing && exportFormat === "mp4") return t("export.finalizingVideoTitle");
		if (isCompiling || isFinalizing) return t("export.compilingGif");
		return t("export.exportingFormat", { format: formatLabel });
	};

	const isProcessing = isExporting || progress || showSuccess;

	return (
		<>
			<div
				className="fixed inset-0 bg-black/80 backdrop-blur-md z-50 animate-in fade-in duration-200"
				onClick={isExporting ? undefined : onClose}
			/>
			<div className="fixed top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 z-[60] bg-[#1c1c1c] rounded-2xl shadow-2xl border border-white/10 p-7 w-[95vw] max-w-sm animate-in zoom-in-95 duration-200 select-none">
				<div className="flex items-center justify-between mb-5">
					<div className="flex items-center gap-3">
						{showSuccess ? (
							<>
								<div className="w-10 h-10 rounded-full bg-[#d97757]/20 flex items-center justify-center ring-1 ring-[#d97757]/50">
									<Download className="w-5 h-5 text-[#d97757]" />
								</div>
								<div className="flex flex-col">
									<span className="text-base font-bold text-slate-200 block">
										{t("export.complete")}
									</span>
									<span className="text-xs text-slate-400">
										{t("export.yourFormatReady", { format: formatLabel.toLowerCase() })}
									</span>
								</div>
							</>
						) : isProcessing ? (
							<>
								{isExporting ? (
									<div className="w-10 h-10 rounded-full bg-[#d97757]/10 flex items-center justify-center">
										<Loader2 className="w-5 h-5 text-[#d97757] animate-spin" />
									</div>
								) : (
									<div className="w-10 h-10 rounded-full bg-white/5 flex items-center justify-center border border-white/10">
										<Download className="w-5 h-5 text-slate-200" />
									</div>
								)}
								<div>
									<span className="text-base font-bold text-slate-200 block">{getTitle()}</span>
									<span className="text-xs text-slate-400">{getStatusMessage()}</span>
								</div>
							</>
						) : (
							<div className="flex items-center gap-2.5">
								<div className="w-9 h-9 rounded-xl bg-[#d97757]/10 flex items-center justify-center border border-[#d97757]/20">
									<Download className="w-4 h-4 text-[#d97757]" />
								</div>
								<span className="text-base font-bold text-slate-100">
									{t("export.dialogTitle")}
								</span>
							</div>
						)}
					</div>
					{!isExporting && (
						<Button
							variant="ghost"
							size="icon"
							onClick={onClose}
							className="h-8 w-8 hover:bg-white/10 text-slate-400 hover:text-white rounded-full"
						>
							<X className="w-4 h-4" />
						</Button>
					)}
				</div>

				{/* 1. Setup Phase Screen */}
				{!isProcessing && (
					<div className="space-y-4 animate-in fade-in duration-200">
						{/* Format Switcher */}
						<div className="space-y-1">
							<span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
								{t("export.format")}
							</span>
							<div className="flex items-center gap-2">
								<button
									type="button"
									onClick={() => onExportFormatChange("mp4")}
									className={cn(
										"flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-lg border transition-all text-xs font-semibold",
										exportFormat === "mp4"
											? "bg-[#d97757]/10 border-[#d97757]/40 text-[#d97757] shadow-sm"
											: "bg-white/5 border-white/10 text-slate-400 hover:bg-white/10 hover:text-slate-200",
									)}
								>
									<Film className="w-3.5 h-3.5" />
									{ts("exportFormat.mp4") || "Video"}
								</button>
								<button
									type="button"
									onClick={() => onExportFormatChange("gif")}
									className={cn(
										"flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-lg border transition-all text-xs font-semibold",
										exportFormat === "gif"
											? "bg-[#d97757]/10 border-[#d97757]/40 text-[#d97757] shadow-sm"
											: "bg-white/5 border-white/10 text-slate-400 hover:bg-white/10 hover:text-slate-200",
									)}
								>
									<Image className="w-3.5 h-3.5" />
									{ts("exportFormat.gif") || "GIF"}
								</button>
							</div>
						</div>

						{/* MP4 Settings */}
						{exportFormat === "mp4" && (
							<div className="space-y-1.5 animate-in slide-in-from-top-1 duration-150">
								<div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-500">
									<span>{ts("exportQuality.title") || "Resolution"}</span>
									{sourceDimensions && (
										<span className="normal-case tracking-normal text-slate-600">
											Source: {sourceDimensions.width}x{sourceDimensions.height}
										</span>
									)}
								</div>
								<div className="bg-white/5 border border-white/10 p-0.5 w-full grid grid-cols-3 h-9 rounded-lg">
									<button
										type="button"
										onClick={() => onExportQualityChange("medium")}
										className={cn(
											"rounded-md transition-all text-[10px] font-medium flex flex-col items-center justify-center leading-none gap-0.5",
											exportQuality === "medium"
												? "bg-[#d97757] text-white"
												: "text-slate-400 hover:text-slate-200",
										)}
									>
										<span>{ts("exportQuality.low") || "720p"}</span>
										{sourceDimensions &&
											sourceDimensions.shortSide < MP4_EXPORT_SHORT_SIDES.medium && (
												<span className="text-[7px] font-medium opacity-80">Upscale</span>
											)}
									</button>
									<button
										type="button"
										onClick={() => onExportQualityChange("good")}
										className={cn(
											"rounded-md transition-all text-[10px] font-medium flex flex-col items-center justify-center leading-none gap-0.5",
											exportQuality === "good"
												? "bg-[#d97757] text-white"
												: "text-slate-400 hover:text-slate-200",
										)}
									>
										<span>{ts("exportQuality.medium") || "1080p"}</span>
										{sourceDimensions &&
											sourceDimensions.shortSide < MP4_EXPORT_SHORT_SIDES.good && (
												<span className="text-[7px] font-medium opacity-80">Upscale</span>
											)}
									</button>
									<button
										type="button"
										onClick={() => onExportQualityChange("source")}
										className={cn(
											"rounded-md transition-all text-[10px] font-medium flex flex-col items-center justify-center leading-none gap-0.5",
											exportQuality === "source"
												? "bg-[#d97757] text-white"
												: "text-slate-400 hover:text-slate-200",
										)}
									>
										<span>{ts("exportQuality.high") || "Source"}</span>
										{sourceDimensions && (
											<span className="text-[7px] font-medium opacity-80">
												{sourceDimensions.shortSide}p
											</span>
										)}
									</button>
								</div>
							</div>
						)}

						{/* GIF Settings */}
						{exportFormat === "gif" && (
							<div className="space-y-3 animate-in slide-in-from-top-1 duration-150">
								<div className="grid grid-cols-2 gap-3">
									<div className="space-y-1">
										<span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
											{t("export.frameRate")}
										</span>
										<div className="bg-white/5 border border-white/10 p-0.5 grid grid-cols-4 h-8 rounded-lg">
											{GIF_FRAME_RATES.map((rate) => (
												<button
													key={rate.value}
													type="button"
													onClick={() => onGifFrameRateChange(rate.value)}
													className={cn(
														"rounded-md transition-all text-[10px] font-semibold",
														gifFrameRate === rate.value
															? "bg-[#d97757] text-white"
															: "text-slate-400 hover:text-slate-200",
													)}
												>
													{rate.value}
												</button>
											))}
										</div>
									</div>
									<div className="space-y-1">
										<span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
											{t("export.sizePreset")}
										</span>
										<div className="bg-white/5 border border-white/10 p-0.5 grid grid-cols-4 h-8 rounded-lg">
											{Object.keys(GIF_SIZE_PRESETS).map((key) => (
												<button
													key={key}
													type="button"
													onClick={() => onGifSizePresetChange(key as GifSizePreset)}
													className={cn(
														"rounded-md transition-all text-[10px] font-semibold",
														gifSizePreset === key
															? "bg-[#d97757] text-white"
															: "text-slate-400 hover:text-slate-200",
													)}
												>
													{key === "original"
														? "Orig"
														: key.charAt(0).toUpperCase() + key.slice(1, 3)}
												</button>
											))}
										</div>
									</div>
								</div>
								<div className="flex items-center justify-between bg-white/5 p-2.5 rounded-xl border border-white/5">
									<div className="flex flex-col">
										<span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">
											{t("export.gifLoop")}
										</span>
										<span className="text-xs text-slate-400">
											{gifOutputDimensions.width} × {gifOutputDimensions.height}px
										</span>
									</div>
									<div className="flex items-center gap-2">
										<Switch
											checked={gifLoop}
											onCheckedChange={onGifLoopChange}
											className="data-[state=checked]:bg-[#d97757]"
										/>
									</div>
								</div>
							</div>
						)}

						<Button
							type="button"
							onClick={onStartExport}
							className="w-full py-5 text-sm font-bold flex items-center justify-center gap-2 bg-[#d97757] text-white rounded-xl shadow-lg shadow-[#d97757]/20 hover:bg-[#d97757]/90 active:scale-[0.98] transition-all duration-150"
						>
							<Download className="w-4 h-4" />
							{t("export.startExport")}
						</Button>
					</div>
				)}

				{/* 2. Processing Screen */}
				{error && (
					<div className="mb-5 animate-in slide-in-from-top-2">
						<div className="bg-red-500/10 border border-red-500/20 rounded-xl p-4 flex items-start gap-3">
							<div className="p-1 bg-red-500/20 rounded-full">
								<X className="w-3 h-3 text-red-400" />
							</div>
							<p className="whitespace-pre-wrap break-words text-sm text-red-400 leading-relaxed">
								{error}
							</p>
						</div>
					</div>
				)}

				{isProcessing && progress && (
					<div className="space-y-5">
						<div className="space-y-1.5">
							<div className="flex justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-400">
								<span>
									{isCompiling || isFinalizing
										? t("export.compiling")
										: t("export.renderingFrames")}
								</span>
								<span className="font-mono text-slate-200">
									{isCompiling || isFinalizing ? (
										renderProgress !== undefined && renderProgress > 0 ? (
											`${renderProgress}%`
										) : (
											<span className="flex items-center gap-1.5">
												<Loader2 className="w-3 h-3 animate-spin text-[#d97757]" />
												{t("export.processing")}
											</span>
										)
									) : (
										`${progress.percentage.toFixed(0)}%`
									)}
								</span>
							</div>
							<div className="h-2 bg-white/5 rounded-full overflow-hidden border border-white/5">
								{isCompiling || isFinalizing ? (
									renderProgress !== undefined && renderProgress > 0 ? (
										<div
											className="h-full bg-[#d97757] shadow-[0_0_10px_rgba(217,119,87,0.3)] transition-all duration-300 ease-out"
											style={{ width: `${renderProgress}%` }}
										/>
									) : (
										<div className="h-full w-full relative overflow-hidden">
											<div
												className="absolute h-full w-1/3 bg-[#d97757] shadow-[0_0_10px_rgba(217,119,87,0.3)]"
												style={{
													animation: "indeterminate 1.5s ease-in-out infinite",
												}}
											/>
											<style>{`
												@keyframes indeterminate {
													0% { transform: translateX(-100%); }
													100% { transform: translateX(400%); }
												}
											`}</style>
										</div>
									)
								) : (
									<div
										className="h-full bg-[#d97757] shadow-[0_0_10px_rgba(217,119,87,0.3)] transition-all duration-300 ease-out"
										style={{ width: `${Math.min(progress.percentage, 100)}%` }}
									/>
								)}
							</div>
						</div>

						<div className="grid grid-cols-2 gap-3">
							<div className="bg-white/5 rounded-xl p-2.5 border border-white/5">
								<div className="text-[9px] text-slate-500 uppercase tracking-wider mb-0.5">
									{isCompiling || isFinalizing ? t("export.status") : t("export.format")}
								</div>
								<div className="text-slate-200 font-semibold text-xs truncate">
									{isFinalizing && exportFormat === "mp4"
										? t("export.finalizing")
										: isCompiling || isFinalizing
											? t("export.compilingStatus")
											: formatLabel}
								</div>
							</div>
							<div className="bg-white/5 rounded-xl p-2.5 border border-white/5">
								<div className="text-[9px] text-slate-500 uppercase tracking-wider mb-0.5">
									{t("export.frames")}
								</div>
								<div className="text-slate-200 font-semibold text-xs">
									{progress.currentFrame} / {progress.totalFrames}
								</div>
							</div>
						</div>

						{exportedFilePath && (
							<div className="flex flex-col gap-2 p-3 bg-white/5 border border-white/5 rounded-xl animate-in slide-in-from-bottom-2 duration-200">
								{exportedFilePath && (
									<span className="text-[10px] text-slate-500 font-semibold truncate">
										File: {exportedFilePath.split("/").pop()}
									</span>
								)}
								{onShowInFolder && (
									<Button
										type="button"
										onClick={onShowInFolder}
										className="w-full py-2 bg-white/5 text-xs text-slate-200 hover:bg-white/10 active:scale-[0.98] transition-all rounded-lg"
									>
										{t("export.showInFolder")}
									</Button>
								)}
							</div>
						)}

						{onCancel && (
							<div className="pt-1">
								<Button
									type="button"
									onClick={onCancel}
									variant="destructive"
									className="w-full py-5 bg-red-500/10 text-red-400 border border-red-500/20 hover:bg-red-500/20 hover:border-red-500/30 active:scale-[0.98] transition-all rounded-xl text-xs font-semibold"
								>
									{t("export.cancelExport")}
								</Button>
							</div>
						)}
					</div>
				)}

				{showSuccess && !progress && (
					<div className="text-center py-3 animate-in zoom-in-95">
						<p className="text-sm text-slate-200 font-semibold">
							{t("export.exportedSuccessfully", { format: formatLabel })}
						</p>
					</div>
				)}
			</div>
		</>
	);
}
