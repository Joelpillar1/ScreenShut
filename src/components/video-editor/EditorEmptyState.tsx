import { AlertCircle, FolderOpen, Upload } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useScopedT } from "@/contexts/I18nContext";
import { getProjectFolder, parentDirectoryOf, saveUserPreferences } from "@/lib/userPreferences";
import { nativeBridgeClient } from "@/native";

interface EditorEmptyStateProps {
	onVideoImported: (videoPath: string) => void;
	/** Called with the loaded project data; handles both button click and drag-drop */
	onProjectOpened: (project: unknown, path: string | null) => void;
}

type DropError = "unsupported-format" | "load-failed" | null;

export function EditorEmptyState({ onVideoImported, onProjectOpened }: EditorEmptyStateProps) {
	const te = useScopedT("editor");
	const tc = useScopedT("common");
	const [isDraggingOver, setIsDraggingOver] = useState(false);
	const [dropError, setDropError] = useState<DropError>(null);
	// Freeze the last non-null error type so dialog content doesn't snap to the else-branch
	// during the closing animation (same pattern as UnsavedChangesDialog).
	const lastDropErrorRef = useRef<Exclude<DropError, null>>("unsupported-format");
	if (dropError !== null) {
		lastDropErrorRef.current = dropError;
	}

	const handleImportVideo = useCallback(async () => {
		const result = await window.electronAPI.openVideoFilePicker();
		if (result.canceled || !result.success || !result.path) return;

		const setResult = await nativeBridgeClient.project.setCurrentVideoPath(result.path);
		if (!setResult.success) return;

		onVideoImported(result.path);
	}, [onVideoImported]);

	const handleLoadProject = useCallback(async () => {
		const result = await nativeBridgeClient.project.loadProjectFile(getProjectFolder());
		if (result.canceled || !result.success || !result.project) return;
		if (result.path) {
			const folder = parentDirectoryOf(result.path);
			if (folder) {
				saveUserPreferences({ projectFolder: folder });
			}
		}
		onProjectOpened(result.project, result.path ?? null);
	}, [onProjectOpened]);

	const handleDragOver = useCallback((e: React.DragEvent) => {
		e.preventDefault();
		if (e.dataTransfer.items.length > 0) {
			setIsDraggingOver(true);
		}
	}, []);

	const handleDragLeave = useCallback((e: React.DragEvent) => {
		if (!e.currentTarget.contains(e.relatedTarget as Node)) {
			setIsDraggingOver(false);
		}
	}, []);

	const handleDrop = useCallback(
		async (e: React.DragEvent) => {
			e.preventDefault();
			setIsDraggingOver(false);

			const files = Array.from(e.dataTransfer.files);
			if (files.length === 0) return;

			const projectFile = files.find((f) => f.name.endsWith(".screenshut"));
			if (!projectFile) {
				setDropError("unsupported-format");
				return;
			}

			// Use Electron's webUtils.getPathForFile; File.path was removed in Electron 32+
			let filePath: string;
			try {
				filePath = window.electronAPI.getPathForFile(projectFile);
			} catch {
				setDropError("load-failed");
				return;
			}
			if (!filePath) {
				setDropError("load-failed");
				return;
			}

			let result: Awaited<ReturnType<typeof window.electronAPI.loadProjectFileFromPath>>;
			try {
				result = await window.electronAPI.loadProjectFileFromPath(filePath);
			} catch {
				setDropError("load-failed");
				return;
			}
			if (!result.success || !result.project) {
				setDropError("load-failed");
				return;
			}

			onProjectOpened(result.project, result.path ?? null);
		},
		[onProjectOpened],
	);

	return (
		<div
			className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden"
			style={{
				background:
					"radial-gradient(ellipse 80% 55% at 50% 42%, rgba(255,255,255,0.035) 0%, transparent 70%), #0a0a0a",
			}}
			onDragOver={handleDragOver}
			onDragLeave={handleDragLeave}
			onDrop={handleDrop}
		>
			{isDraggingOver && (
				<div className="pointer-events-none absolute inset-6 z-50 flex flex-col items-center justify-center rounded-2xl border border-white/20 bg-white/[0.04] backdrop-blur-sm">
					<Upload className="mb-3 h-7 w-7 text-white/70" strokeWidth={1.5} />
					<p className="text-[13px] font-medium tracking-tight text-white/80">
						{te("emptyState.dropOverlay")}
					</p>
				</div>
			)}

			<Dialog open={dropError !== null} onOpenChange={(open) => !open && setDropError(null)}>
				<DialogContent className="max-w-[340px] gap-0 rounded-2xl border-white/10 bg-[#1c1c1e] p-0 shadow-2xl">
					<DialogHeader className="px-5 pt-5 pb-0">
						<div className="flex items-start gap-3">
							<div className="mt-0.5 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-white/10">
								<AlertCircle className="h-4 w-4 text-white/70" strokeWidth={1.75} />
							</div>
							<div className="min-w-0 flex-1 pt-0.5">
								<DialogTitle className="text-[15px] font-semibold tracking-tight text-white">
									{lastDropErrorRef.current === "unsupported-format"
										? te("emptyState.dropErrors.unsupportedFormatTitle")
										: te("emptyState.dropErrors.couldNotOpenTitle")}
								</DialogTitle>
								<p className="mt-1.5 text-[13px] leading-relaxed text-white/55">
									{lastDropErrorRef.current === "unsupported-format"
										? te("emptyState.dropErrors.unsupportedFormatMessage")
										: te("emptyState.dropErrors.couldNotOpenMessage")}
								</p>
							</div>
						</div>
					</DialogHeader>
					<div className="mt-5 border-t border-white/10">
						<button
							type="button"
							onClick={() => setDropError(null)}
							className="flex w-full items-center justify-center px-4 py-3 text-[13px] font-medium text-[#0a84ff] transition-colors hover:bg-white/[0.04] outline-none focus-visible:bg-white/[0.06]"
						>
							{tc("actions.close")}
						</button>
					</div>
				</DialogContent>
			</Dialog>

			<div className="relative flex w-full max-w-[320px] flex-col items-center px-6 text-center">
				<img
					src="./screenshut.png"
					alt=""
					aria-hidden="true"
					className="mb-7 h-14 w-14 rounded-[14px] shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
				/>

				<h2 className="text-[22px] font-semibold tracking-[-0.02em] text-white/95">
					{te("emptyState.title")}
				</h2>
				<p className="mt-2 max-w-[280px] text-[13px] leading-[1.45] text-white/40">
					{te("emptyState.description")}
				</p>

				<div className="mt-8 flex w-full flex-col items-center gap-3">
					<button
						type="button"
						onClick={handleImportVideo}
						className="h-9 w-full max-w-[220px] rounded-full bg-white text-[13px] font-medium tracking-tight text-black transition-[opacity,transform] hover:opacity-90 active:scale-[0.98] outline-none focus-visible:ring-2 focus-visible:ring-white/40 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0a0a0a]"
					>
						{te("emptyState.importVideoButton")}
					</button>
					<button
						type="button"
						onClick={handleLoadProject}
						className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium tracking-tight text-white/55 transition-colors hover:bg-white/[0.06] hover:text-white/80 outline-none focus-visible:ring-2 focus-visible:ring-white/20"
					>
						<FolderOpen className="h-3.5 w-3.5" strokeWidth={1.75} />
						{te("emptyState.loadProjectButton")}
					</button>
				</div>

				<p className="mt-10 text-[11px] leading-relaxed tracking-wide text-white/25">
					{te("emptyState.supportedFormats")}
				</p>
				<p className="mt-2 text-[11px] text-white/20">{te("emptyState.dragDropHint")}</p>
			</div>
		</div>
	);
}
