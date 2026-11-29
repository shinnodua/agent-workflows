import {
	ArrowLeft,
	Building2,
	MessageSquare,
	Radio,
	Trash2,
	Video,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "../../../../shared/design-system";
import { useBodyScrollLock } from "../../../../shared/useBodyScrollLock";
import type { Artifact, OfficeRoleId, TaskGroup } from "../../../../types";
import {
	applyReplayCursor,
	countAgentsByZone,
	deriveOfficeSession,
	findLinkedArtifact,
	isValidOfficeArtifactPath,
} from "../../utils/officeSession";
import { OfficeAgentOverlay } from "./OfficeAgentOverlay";
import floorStyles from "./OfficeFloorplan.module.css";
import { OfficeFloorplanSvg } from "./OfficeFloorplanSvg";
import { OfficeInspectorSidebar } from "./OfficeInspectorSidebar";
import { OfficeScrubberFooter } from "./OfficeScrubberFooter";
import styles from "./OfficeSimulationModal.module.css";
import { computeAgentCoordinates, ROLE_META } from "./officeLayout";
import { FILTER_OPTIONS, type FilterKind } from "./officeModalTypes";
import { useOfficeSessionPolling } from "./useOfficeSessionPolling";

type OfficeSimulationModalProps = {
	task: TaskGroup;
	artifacts: Artifact[];
	evidenceArtifacts: Artifact[];
	hasTopmostDialog: boolean;
	onClose: () => void;
	onOpenArtifact: (artifact: Artifact) => void;
	onSessionCleared: () => void;
};

export function OfficeSimulationModal(props: OfficeSimulationModalProps) {
	const {
		task,
		artifacts,
		evidenceArtifacts,
		hasTopmostDialog,
		onClose,
		onOpenArtifact,
		onSessionCleared,
	} = props;

	const initialDerived = useMemo(
		() =>
			deriveOfficeSession({
				featureId: task.key.toLowerCase(),
				title: task.title,
				taskStatus: task.status,
				taskSummary: task.summary,
				artifacts: task.artifacts,
				evidenceArtifacts,
			}),
		[task, evidenceArtifacts],
	);

	const {
		session,
		confirmClear,
		setConfirmClear,
		isClearing,
		errorBanner,
		cursorIndex,
		setCursorIndex,
		isPlaying,
		setIsPlaying,
		speed,
		setSpeed,
		isScrubbing,
		handleConfirmClear,
	} = useOfficeSessionPolling({
		featureKey: task.key.toLowerCase(),
		initialDerived,
		onSessionCleared,
	});

	const [selectedRole, setSelectedRole] = useState<OfficeRoleId | null>(null);
	const [filter, setFilter] = useState<FilterKind>("all");
	const [showBubbles, setShowBubbles] = useState(true);
	const [cameraFocus, setCameraFocus] = useState(
		() => initialDerived.mode !== "live",
	);
	const dialogRef = useRef<HTMLDivElement | null>(null);
	useBodyScrollLock();

	useEffect(() => {
		setCameraFocus(session.mode !== "live");
	}, [session.mode]);

	useEffect(() => {
		dialogRef.current?.focus();
	}, []);

	useEffect(() => {
		function handleKeyDown(event: KeyboardEvent) {
			if (hasTopmostDialog) return;
			if (event.key === "Escape") {
				event.preventDefault();
				onClose();
				return;
			}
			if (event.key === "Tab" && dialogRef.current) {
				const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
					'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])',
				);
				if (focusable.length === 0) return;
				const first = focusable[0];
				const last = focusable[focusable.length - 1];
				if (event.shiftKey && document.activeElement === first) {
					event.preventDefault();
					last.focus();
				} else if (!event.shiftKey && document.activeElement === last) {
					event.preventDefault();
					first.focus();
				}
			}
		}
		window.addEventListener("keydown", handleKeyDown);
		return () => window.removeEventListener("keydown", handleKeyDown);
	}, [hasTopmostDialog, onClose]);

	const displayedAgents = useMemo(() => {
		if (cursorIndex !== null && session.events.length > 0) {
			return applyReplayCursor(session, cursorIndex);
		}
		return session.agents;
	}, [cursorIndex, session]);

	const coords = useMemo(
		() => computeAgentCoordinates(displayedAgents),
		[displayedAgents],
	);
	const zoneCounts = useMemo(
		() => countAgentsByZone(displayedAgents),
		[displayedAgents],
	);

	const waitingAgent = displayedAgents.find(
		(a) => a.state === "waiting-developer",
	);
	const anyBreak = displayedAgents.some(
		(a) =>
			a.state === "waiting-developer" ||
			a.state === "rate-limited" ||
			a.state === "token-exhausted",
	);
	const selectedAgent =
		displayedAgents.find((a) => a.roleId === selectedRole) ?? null;

	const linkedArtifact = useMemo(() => {
		if (
			!selectedAgent?.activeArtifactPath ||
			!isValidOfficeArtifactPath(selectedAgent.activeArtifactPath)
		) {
			return null;
		}
		return (
			findLinkedArtifact(
				[...artifacts, ...evidenceArtifacts],
				selectedAgent.activeArtifactPath,
			) ?? null
		);
	}, [artifacts, evidenceArtifacts, selectedAgent]);

	const activeEvent =
		cursorIndex !== null && session.events.length > 0
			? session.events[Math.min(cursorIndex, session.events.length - 1)]
			: null;
	const activeSpeakerRoleId = activeEvent?.roleId ?? null;
	const activeStepLabel = activeEvent?.stepLabel ?? session.currentStep;

	const cameraTransform = useMemo(() => {
		if (!cameraFocus || !activeEvent) return undefined;
		switch (activeEvent.toZone) {
			case "desk":
				return "translate(2.5%, 2.5%) scale(1.06)";
			case "meeting-room":
				return "translate(-2.5%, 2.5%) scale(1.06)";
			case "review-bay":
				return "translate(2.5%, -2.5%) scale(1.06)";
			case "lounge":
				return "translate(-2.5%, -2.5%) scale(1.06)";
		}
	}, [activeEvent, cameraFocus]);

	const canClearReplay = session.hasSessionFile && session.mode !== "live";
	const modeClass =
		session.mode === "live"
			? styles.modeLive
			: session.mode === "replay"
				? styles.modeReplay
				: styles.modeDerived;

	return (
		<div className={styles.backdrop}>
			<div
				aria-labelledby="office-modal-title"
				aria-modal="true"
				className={styles.dialog}
				inert={hasTopmostDialog}
				ref={dialogRef}
				role="dialog"
				tabIndex={-1}
			>
				<header className={styles.topBar}>
					<div className={styles.topLeft}>
						<Button size="sm" onClick={onClose}>
							<ArrowLeft size={16} />
							Back
						</Button>
						<div className={styles.titleGroup}>
							<h2 className={styles.title} id="office-modal-title">
								<Building2 className={styles.titleIcon} size={16} />
								{session.title}
							</h2>
							<p className={styles.subtitle}>{session.featureId}</p>
						</div>
						<span className={`${styles.modePill} ${modeClass}`}>
							{session.mode === "live" ? (
								<span className={styles.liveDot} />
							) : (
								<Radio size={12} />
							)}
							{session.mode === "derived"
								? "Derived from Task Summary"
								: session.mode.toUpperCase()}
						</span>
					</div>

					<div className={styles.topControls}>
						<fieldset aria-label="Filter agents" className={styles.filterGroup}>
							{FILTER_OPTIONS.map((option) => (
								<Button
									key={option.id}
									size="sm"
									variant={filter === option.id ? "yellow" : "white"}
									onClick={() => setFilter(option.id)}
								>
									{option.label}
								</Button>
							))}
						</fieldset>

						<Button
							aria-label="Toggle speech bubbles"
							aria-pressed={showBubbles}
							size="sm"
							variant={showBubbles ? "blue" : "white"}
							onClick={() => setShowBubbles((prev) => !prev)}
						>
							<MessageSquare size={14} />
							Bubbles
						</Button>

						<Button
							aria-label="Toggle camera follow"
							aria-pressed={cameraFocus}
							size="sm"
							variant={cameraFocus ? "blue" : "white"}
							onClick={() => setCameraFocus((prev) => !prev)}
						>
							<Video size={14} />
							Camera
						</Button>

						{canClearReplay ? (
							confirmClear ? (
								<div className={styles.confirmInline}>
									<span>
										Delete replay log only? (PRD, Plan &amp; Task Summary kept)
									</span>
									<Button
										disabled={isClearing}
										size="sm"
										variant="red"
										onClick={handleConfirmClear}
									>
										Confirm Clear
									</Button>
									<Button
										size="sm"
										variant="white"
										onClick={() => setConfirmClear(false)}
									>
										Cancel
									</Button>
								</div>
							) : (
								<Button
									size="sm"
									variant="red"
									onClick={() => setConfirmClear(true)}
								>
									<Trash2 size={14} />
									Clear Replay
								</Button>
							)
						) : null}
					</div>
				</header>

				<div className={styles.body}>
					<div className={styles.canvasColumn}>
						{errorBanner ? (
							<div className={styles.bannerWarning} role="status">
								{errorBanner}
							</div>
						) : null}

						<div
							className={[
								styles.cameraViewport,
								cameraTransform ? styles.cameraViewportFocused : "",
							]
								.filter(Boolean)
								.join(" ")}
						>
							<div className={styles.cameraHudTopLeft}>
								<span
									className={
										isPlaying
											? styles.recDot
											: session.mode === "live" && !isScrubbing
												? styles.liveDot
												: styles.recPausedDot
									}
								/>
								<span>
									{isPlaying
										? "REC"
										: session.mode === "live" && !isScrubbing
											? "LIVE"
											: "PAUSED"}
								</span>
								<span>· CAM-01</span>
								{activeStepLabel ? (
									<span className={styles.recStepBadge}>{activeStepLabel}</span>
								) : null}
							</div>

							<div className={styles.canvasScroll}>
								<div
									className={floorStyles.stage}
									style={
										cameraTransform ? { transform: cameraTransform } : undefined
									}
								>
									<OfficeFloorplanSvg anyBreak={anyBreak} session={session} />
									<OfficeAgentOverlay
										activeSpeakerRoleId={activeSpeakerRoleId}
										coords={coords}
										displayedAgents={displayedAgents}
										filter={filter}
										selectedRole={selectedRole}
										showBubbles={showBubbles}
										waitingAgent={waitingAgent}
										zoneCounts={zoneCounts}
										onSelectRole={setSelectedRole}
									/>
								</div>
							</div>
						</div>
					</div>

					<OfficeInspectorSidebar
						artifacts={[...artifacts, ...evidenceArtifacts]}
						inferredStatus={!session.hasSessionFile}
						events={session.events}
						linkedArtifact={linkedArtifact}
						selectedAgent={selectedAgent}
						onOpenArtifact={onOpenArtifact}
						onSelectRole={setSelectedRole}
					/>
				</div>

				{activeEvent ? (
					<div
						aria-live={speed <= 1 ? "polite" : "off"}
						className={styles.dialoguePreviewBar}
					>
						<span
							className={styles.dialogueRoleTag}
							style={{
								backgroundColor: ROLE_META[activeEvent.roleId].color,
							}}
						>
							{ROLE_META[activeEvent.roleId].shortTag}
						</span>
						<div className={styles.dialogueContent}>
							<p className={styles.dialogueMeta}>
								{ROLE_META[activeEvent.roleId].title} · {activeEvent.toZone}
								{activeStepLabel ? ` · ${activeStepLabel}` : ""}
							</p>
							<p className={styles.dialogueText}>{activeEvent.summary}</p>
						</div>
					</div>
				) : null}

				<OfficeScrubberFooter
					activeStepLabel={activeStepLabel}
					cursorIndex={cursorIndex}
					eventCount={session.events.length}
					isPlaying={isPlaying}
					isScrubbing={isScrubbing}
					mode={session.mode}
					onSetCursorIndex={setCursorIndex}
					onSetIsPlaying={setIsPlaying}
					onSetSpeed={setSpeed}
					speed={speed}
				/>

				<div aria-live="polite" className={styles.srOnly}>
					{waitingAgent
						? `${ROLE_META[waitingAgent.roleId].title} is waiting for developer input.`
						: ""}
				</div>
			</div>
		</div>
	);
}
