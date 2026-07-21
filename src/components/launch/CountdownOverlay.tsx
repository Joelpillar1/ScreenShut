import { useEffect, useState } from "react";

const PRIMARY = "#d97757";

export function CountdownOverlay() {
	const [value, setValue] = useState<number | null>(null);
	const [tick, setTick] = useState(0);

	useEffect(() => {
		const unsubscribe = window.electronAPI.onCountdownOverlayValue((nextValue) => {
			setValue(nextValue);
			setTick((n) => n + 1);
		});

		return () => unsubscribe();
	}, []);

	if (value === null) {
		return null;
	}

	return (
		<div className="pointer-events-none flex h-screen w-screen select-none items-center justify-center bg-transparent">
			<div className="relative flex h-[200px] w-[200px] items-center justify-center">
				{/* Soft brand bloom */}
				<div
					className="absolute inset-[18%] rounded-full blur-3xl"
					style={{
						background: `radial-gradient(circle, ${PRIMARY}55 0%, transparent 70%)`,
					}}
				/>

				{/* Outer accent ring */}
				<div
					className="absolute inset-[28px] rounded-full"
					style={{
						boxShadow: `0 0 0 1.5px ${PRIMARY}66, 0 0 48px ${PRIMARY}33, inset 0 0 24px rgba(0,0,0,0.35)`,
						background:
							"linear-gradient(160deg, rgba(255,255,255,0.12) 0%, rgba(0,0,0,0.45) 48%, rgba(0,0,0,0.55) 100%)",
					}}
				/>

				{/* Inner glass disc */}
				<div
					className="absolute inset-[36px] rounded-full"
					style={{
						background: "rgba(18, 18, 20, 0.72)",
						border: "1px solid rgba(255,255,255,0.10)",
						boxShadow: `inset 0 1px 0 rgba(255,255,255,0.14), 0 12px 40px rgba(0,0,0,0.45)`,
					}}
				/>

				{/* Number — remounts each tick for pop animation */}
				<div
					key={tick}
					className="relative z-10 tabular-nums leading-none text-white"
					style={{
						fontSize: 84,
						fontWeight: 600,
						letterSpacing: "-0.04em",
						textShadow: `0 2px 24px rgba(0,0,0,0.55), 0 0 32px ${PRIMARY}88`,
						animation: "countdown-pop 420ms cubic-bezier(0.16, 1, 0.3, 1) both",
					}}
				>
					{value}
				</div>
			</div>

			<style>{`
				@keyframes countdown-pop {
					0% {
						opacity: 0;
						transform: scale(0.72);
						filter: blur(4px);
					}
					55% {
						opacity: 1;
						filter: blur(0);
					}
					100% {
						opacity: 1;
						transform: scale(1);
						filter: blur(0);
					}
				}
			`}</style>
		</div>
	);
}
