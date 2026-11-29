import { Pause, Play } from "lucide-react";
import { Button } from "../../../../shared/design-system";
import type { OfficeSessionMode } from "../../../../types";
import styles from "./OfficeSimulationModal.module.css";

export type OfficeScrubberFooterProps = {
	eventCount: number;
	cursorIndex: number | null;
	isPlaying: boolean;
	speed: 0.5 | 1 | 2 | 5;
	isScrubbing: boolean;
	mode: OfficeSessionMode;
	activeStepLabel?: string;
	onSetCursorIndex: (index: number | null) => void;
	onSetIsPlaying: (value: boolean | ((prev: boolean) => boolean)) => void;
	onSetSpeed: (speed: 0.5 | 1 | 2 | 5) => void;
};

export function OfficeScrubberFooter(props: OfficeScrubberFooterProps) {
	const {
		eventCount,
		cursorIndex,
		isPlaying,
		speed,
		isScrubbing,
		mode,
		activeStepLabel,
		onSetCursorIndex,
		onSetIsPlaying,
		onSetSpeed,
	} = props;

	return (
		<footer className={styles.scrubberBar}>
			{eventCount > 0 ? (
				<>
					<Button
						size="sm"
						variant="yellow"
						onClick={() => {
							if (cursorIndex === null || cursorIndex >= eventCount - 1) {
								onSetCursorIndex(0);
								onSetIsPlaying(true);
							} else {
								onSetIsPlaying((prev) => !prev);
							}
						}}
					>
						{isPlaying ? <Pause size={14} /> : <Play size={14} />}
						{isPlaying ? "Pause" : "Replay"}
					</Button>

					{([0.5, 1, 2, 5] as const).map((nextSpeed) => (
						<Button
							key={nextSpeed}
							size="sm"
							variant={speed === nextSpeed ? "blue" : "white"}
							onClick={() => onSetSpeed(nextSpeed)}
						>
							{nextSpeed}x
						</Button>
					))}

					<input
						aria-label="Replay timeline scrubber"
						className={styles.scrubberRange}
						max={eventCount - 1}
						min={0}
						type="range"
						value={cursorIndex ?? eventCount - 1}
						onChange={(event) => {
							onSetIsPlaying(false);
							onSetCursorIndex(Number(event.target.value));
						}}
					/>

					<span className={styles.subtitle}>
						{activeStepLabel ? `${activeStepLabel} · ` : ""}
						Event {(cursorIndex ?? eventCount - 1) + 1} / {eventCount}
					</span>

					{isScrubbing && mode === "live" ? (
						<Button
							size="sm"
							variant="lime"
							onClick={() => {
								onSetIsPlaying(false);
								onSetCursorIndex(null);
							}}
						>
							Jump to Live
						</Button>
					) : null}
				</>
			) : (
				<span className={styles.subtitle}>
					No timeline events recorded — showing current snapshot.
				</span>
			)}
		</footer>
	);
}
