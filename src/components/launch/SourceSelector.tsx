import { AppWindow, Check, Monitor, RefreshCw, Search, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useScopedT } from "@/contexts/I18nContext";
import { Button } from "../ui/button";
import styles from "./SourceSelector.module.css";

interface DesktopSource {
	id: string;
	name: string;
	thumbnail: string | null;
	display_id: string;
	appIcon: string | null;
}

export function SourceSelector() {
	const t = useScopedT("launch");
	const tc = useScopedT("common");
	const [sources, setSources] = useState<DesktopSource[]>([]);
	const [selectedSource, setSelectedSource] = useState<DesktopSource | null>(null);
	const [loading, setLoading] = useState(true);
	const [loadFailed, setLoadFailed] = useState(false);
	const [activeTab, setActiveTab] = useState<"screens" | "windows">(() => {
		const param = new URLSearchParams(window.location.search).get("defaultTab");
		return param === "windows" ? "windows" : "screens";
	});
	const [searchQuery, setSearchQuery] = useState("");

	const fetchSources = useCallback(async () => {
		setLoading(true);
		setLoadFailed(false);
		try {
			const rawSources = await window.electronAPI.getSources({
				types: ["screen", "window"],
				thumbnailSize: { width: 320, height: 180 },
				fetchWindowIcons: true,
			});
			setSources(
				rawSources.map((source) => ({
					id: source.id,
					name:
						source.id.startsWith("window:") && source.name.includes(" — ")
							? source.name.split(" — ")[1] || source.name
							: source.name,
					thumbnail: source.thumbnail,
					display_id: source.display_id,
					appIcon: source.appIcon,
				})),
			);
			setSelectedSource((current) =>
				current && rawSources.some((source) => source.id === current.id) ? current : null,
			);
		} catch (error) {
			console.error("Error loading sources:", error);
			setSources([]);
			setSelectedSource(null);
			setLoadFailed(true);
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => {
		void fetchSources();
	}, [fetchSources]);

	const screenSources = sources.filter((s) => s.id.startsWith("screen:"));
	const windowSources = sources.filter((s) => s.id.startsWith("window:"));
	const hasNoSources = !loading && sources.length === 0;

	// Set active tab to windows if there are no screen sources
	useEffect(() => {
		if (!loading && screenSources.length === 0 && windowSources.length > 0) {
			setActiveTab("windows");
		}
	}, [loading, screenSources.length, windowSources.length]);

	const handleSourceSelect = (source: DesktopSource) => setSelectedSource(source);

	const handleShare = async () => {
		if (selectedSource) await window.electronAPI.selectSource(selectedSource);
	};

	const handleDoubleClick = async (source: DesktopSource) => {
		setSelectedSource(source);
		await window.electronAPI.selectSource(source);
	};

	// Filter sources based on active tab and search query
	const displaySources =
		activeTab === "screens"
			? screenSources
			: windowSources.filter((s) => s.name.toLowerCase().includes(searchQuery.toLowerCase()));

	if (loading) {
		return (
			<div className={`${styles.glassContainer} ${styles.centerState}`}>
				<div className="text-center">
					<div className={styles.premiumSpinner}>
						<div className={styles.spinnerRing} />
						<div className={styles.spinnerDot} />
					</div>
					<p className="text-[11px] font-medium tracking-wide text-zinc-400 mt-4">
						{t("sourceSelector.loading")}
					</p>
				</div>
			</div>
		);
	}

	if (hasNoSources) {
		return (
			<div className={`${styles.glassContainer} ${styles.centerState}`}>
				<div className="max-w-[280px] px-4 text-center">
					<div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-white/[0.03] border border-white/[0.06]">
						<RefreshCw size={16} className="text-zinc-500" />
					</div>
					<h2 className="text-xs font-semibold text-white/90">{t("sourceSelector.emptyTitle")}</h2>
					<p className="mt-1.5 text-[10px] leading-relaxed text-zinc-400">
						{loadFailed
							? t("sourceSelector.loadFailedDescription")
							: t("sourceSelector.emptyDescription")}
					</p>
					<Button
						onClick={() => void fetchSources()}
						className="mt-4 h-7 rounded-lg bg-gradient-to-r from-[#d97757] to-[#ec9e75] px-4 text-[10px] font-semibold text-white shadow-lg shadow-[#d97757]/20 transition-all hover:brightness-110 active:scale-95 border-0"
					>
						{tc("actions.reload")}
					</Button>
				</div>
			</div>
		);
	}

	return (
		<div className={`min-h-screen flex ${styles.glassContainer}`}>
			{/* Left Sidebar */}
			<div className={styles.sidebar}>
				<div>
					<div className={styles.sidebarHeader}>
						<span className="text-[9px] font-bold tracking-[0.12em] text-zinc-500 uppercase">
							{t("recording.selectSource") || "Select Source"}
						</span>
					</div>
					<nav className="space-y-1.5 px-2">
						<button
							type="button"
							className={`${styles.sidebarItem} ${activeTab === "screens" ? styles.sidebarItemActive : ""}`}
							onClick={() => {
								setActiveTab("screens");
								setSearchQuery("");
							}}
						>
							<div className="flex items-center gap-2">
								<Monitor
									size={14}
									className={activeTab === "screens" ? "text-[#d97757]" : "text-zinc-500"}
								/>
								<span className="text-[11px] font-medium">
									{t("sourceSelector.screens", { count: "" }).split("(")[0]?.trim() || "Screens"}
								</span>
							</div>
							<span className={styles.countBadge}>{screenSources.length}</span>
						</button>

						<button
							type="button"
							className={`${styles.sidebarItem} ${activeTab === "windows" ? styles.sidebarItemActive : ""}`}
							onClick={() => {
								setActiveTab("windows");
								setSearchQuery("");
							}}
						>
							<div className="flex items-center gap-2">
								<AppWindow
									size={14}
									className={activeTab === "windows" ? "text-[#d97757]" : "text-zinc-500"}
								/>
								<span className="text-[11px] font-medium">
									{t("sourceSelector.windows", { count: "" }).split("(")[0]?.trim() || "Windows"}
								</span>
							</div>
							<span className={styles.countBadge}>{windowSources.length}</span>
						</button>
					</nav>
				</div>

				{/* Sidebar Footer Cancel Button */}
				<div className="p-3">
					<Button
						data-testid="source-selector-cancel-button"
						variant="ghost"
						onClick={() => window.close()}
						className="w-full h-8 rounded-xl px-3 text-[10px] text-zinc-400 hover:bg-white/[0.04] hover:text-white transition-all border border-white/[0.04] active:scale-95"
					>
						{tc("actions.cancel")}
					</Button>
				</div>
			</div>

			{/* Right Content Area */}
			<div className={styles.contentArea}>
				{/* Top Bar with title & optional search */}
				<div className={styles.contentHeader}>
					<span className="text-[12px] font-semibold text-white/90">
						{activeTab === "screens" ? "Screens" : "Windows"}
					</span>

					{activeTab === "windows" && (
						<div className={styles.searchWrapper}>
							<Search
								size={11}
								className="text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2"
							/>
							<input
								type="text"
								placeholder="Search..."
								value={searchQuery}
								onChange={(e) => setSearchQuery(e.target.value)}
								className={styles.searchInput}
							/>
							{searchQuery && (
								<button
									type="button"
									onClick={() => setSearchQuery("")}
									className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white"
								>
									<X size={10} />
								</button>
							)}
						</div>
					)}
				</div>

				{/* Source Grid */}
				<div className="flex-1 min-h-0 px-4 pb-2">
					{displaySources.length === 0 ? (
						<div className="h-full flex items-center justify-center text-center">
							<p className="text-[10px] text-zinc-500">
								{activeTab === "windows" && searchQuery
									? "No windows match your search"
									: "No sources found"}
							</p>
						</div>
					) : (
						<div className={`${styles.sourceGrid} ${styles.sourceGridScroll}`}>
							{displaySources.map((source) => {
								const isSelected = selectedSource?.id === source.id;
								const sourceKind = source.id.startsWith("screen:") ? "screen" : "window";
								return (
									<div
										key={source.id}
										data-testid="source-selector-card"
										data-source-kind={sourceKind}
										className={`${styles.sourceCard} ${isSelected ? styles.selected : ""}`}
										onClick={() => handleSourceSelect(source)}
										onDoubleClick={() => handleDoubleClick(source)}
									>
										<div className={styles.thumbnailWrapper}>
											<img
												src={source.thumbnail || ""}
												alt={source.name}
												className="w-full h-full object-cover"
											/>

											{/* Application Icon overlay for Windows */}
											{sourceKind === "window" && source.appIcon && (
												<div className={styles.appIconBadge}>
													<img src={source.appIcon} alt="" className="w-3.5 h-3.5" />
												</div>
											)}

											{isSelected && (
												<div className="absolute right-1.5 top-1.5 z-10 animate-in zoom-in-75 duration-100">
													<div className={styles.checkBadge}>
														<Check size={9} strokeWidth={3} className="text-white" />
													</div>
												</div>
											)}
										</div>
										<div className={styles.cardInfo}>
											<span className={styles.name}>{source.name}</span>
										</div>
									</div>
								);
							})}
						</div>
					)}
				</div>

				{/* Footer with Select/Share button */}
				<div className={styles.contentFooter}>
					<Button
						data-testid="source-selector-share-button"
						onClick={handleShare}
						disabled={!selectedSource}
						className="h-8 rounded-xl bg-gradient-to-r from-[#d97757] to-[#ec9e75] px-6 text-[10px] font-bold text-white shadow-lg shadow-[#d97757]/15 hover:brightness-110 active:scale-95 disabled:bg-zinc-800 disabled:opacity-30 disabled:shadow-none border-0 transition-all cursor-pointer"
					>
						{tc("actions.share")}
					</Button>
				</div>
			</div>
		</div>
	);
}
