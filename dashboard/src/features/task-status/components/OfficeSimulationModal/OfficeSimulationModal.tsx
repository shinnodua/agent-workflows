import {
	ArrowLeft,
	Bell,
	Building2,
	MessageSquare,
	Pause,
	Play,
	Radio,
	Trash2,
	X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, Card } from "../../../../shared/design-system";
import type {
	Artifact,
	OfficeAgentState,
	OfficeRoleId,
	OfficeSession,
	TaskGroup,
} from "../../../../types";
import {
	applyReplayCursor,
	deriveOfficeSession,
	isValidOfficeArtifactPath,
	truncateBubbleText,
} from "../../utils/officeSession";
import styles from "./OfficeSimulationModal.module.css";
import {
	computeAgentCoordinates,
	ROLE_META,
	SVG_HEIGHT,
	SVG_WIDTH,
} from "./officeLayout";

type FilterKind =
	| "all"
	| "working"
	| "meeting"
	| "review"
	| "break"
	| "blocked";

type OfficeSimulationModalProps = {
	task: TaskGroup;
	artifacts: Artifact[];
	evidenceArtifacts: Artifact[];
	hasTopmostDialog: boolean;
	onClose: () => void;
	onOpenArtifact: (artifact: Artifact) => void;
	onSessionCleared: () => void;
};

const FILTER_OPTIONS: Array<{ id: FilterKind; label: string }> = [
	{ id: "all", label: "All" },
	{ id: "working", label: "Working" },
	{ id: "meeting", label: "Meeting" },
	{ id: "review", label: "Review" },
	{ id: "break", label: "Break" },
	{ id: "blocked", label: "Blocked" },
];

function matchesFilter(agent: OfficeAgentState, filter: FilterKind): boolean {
	if (filter === "all") return true;
	if (filter === "working") {
		return agent.state === "working" || agent.state === "thinking";
	}
	if (filter === "meeting") return agent.zone === "meeting-room";
	if (filter === "review") return agent.zone === "review-bay";
	if (filter === "break") return agent.zone === "lounge";
	if (filter === "blocked") {
		return (
			agent.state === "waiting-developer" ||
			agent.state === "rate-limited" ||
			agent.state === "token-exhausted"
		);
	}
	return true;
}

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

	const [session, setSession] = useState<OfficeSession>(initialDerived);
	const [selectedRole, setSelectedRole] = useState<OfficeRoleId | null>(null);
	const [filter, setFilter] = useState<FilterKind>("all");
	const [showBubbles, setShowBubbles] = useState(true);
	const [confirmClear, setConfirmClear] = useState(false);
	const [isClearing, setIsClearing] = useState(false);
	const [errorBanner, setErrorBanner] = useState<string | null>(null);

	const [cursorIndex, setCursorIndex] = useState<number | null>(null);
	const [isPlaying, setIsPlaying] = useState(false);
	const [speed, setSpeed] = useState<1 | 2 | 5>(1);

	const dialogRef = useRef<HTMLDivElement | null>(null);
	const etagRef = useRef<string | null>(null);
	const [isTabVisible, setIsTabVisible] = useState(
		typeof document === "undefined"
			? true
			: document.visibilityState === "visible",
	);

	const isScrubbing = cursorIndex !== null;

	const fetchSession = useCallback(
		async (signal?: AbortSignal) => {
			try {
				const headers: HeadersInit = {};
				if (etagRef.current) {
					headers["If-None-Match"] = etagRef.current;
				}
				const response = await fetch(
					`/__office-session.json?featureId=${encodeURIComponent(task.key.toLowerCase())}`,
					{ cache: "no-store", headers, signal },
				);
				if (response.status === 304) return;
				if (!response.ok) {
					setErrorBanner("Unable to load live session; showing derived state.");
					return;
				}
				const nextEtag = response.headers.get("ETag");
				if (nextEtag) etagRef.current = nextEtag;
				const data = (await response.json()) as OfficeSession;
				setSession(data);
				setErrorBanner(null);
			} catch (error) {
				if (!signal?.aborted) {
					setErrorBanner("Connection interrupted; showing last known state.");
					console.warn("Office session fetch error:", error);
				}
			}
		},
		[task.key],
	);

	useEffect(() => {
		function handleVisibility() {
			const visible = document.visibilityState === "visible";
			setIsTabVisible(visible);
			if (visible && session.mode !== "replay" && !isScrubbing) {
				fetchSession();
			}
		}
		document.addEventListener("visibilitychange", handleVisibility);
		return () =>
			document.removeEventListener("visibilitychange", handleVisibility);
	}, [fetchSession, isScrubbing, session.mode]);

	useEffect(() => {
		const controller = new AbortController();
		fetchSession(controller.signal);

		if (session.mode === "replay" || !isTabVisible || isScrubbing) {
			return () => controller.abort();
		}

		const timer = window.setInterval(() => {
			fetchSession(controller.signal);
		}, 1500);

		return () => {
			controller.abort();
			window.clearInterval(timer);
		};
	}, [fetchSession, isScrubbing, isTabVisible, session.mode]);

	useEffect(() => {
		if (!isPlaying || session.events.length === 0) return;
		const intervalMs = Math.max(250, Math.round(1200 / speed));
		const timer = window.setInterval(() => {
			setCursorIndex((prev) => {
				const current = prev ?? 0;
				if (current >= session.events.length - 1) {
					setIsPlaying(false);
					return current;
				}
				return current + 1;
			});
		}, intervalMs);
		return () => window.clearInterval(timer);
	}, [isPlaying, session.events.length, speed]);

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

	const zoneCounts = useMemo(() => {
		const counts: Record<string, number> = {};
		for (const agent of displayedAgents) {
			counts[agent.zone] = (counts[agent.zone] ?? 0) + 1;
		}
		return counts;
	}, [displayedAgents]);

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
		if (!selectedAgent?.activeArtifactPath) return null;
		if (!isValidOfficeArtifactPath(selectedAgent.activeArtifactPath)) {
			return null;
		}
		return (
			[...artifacts, ...evidenceArtifacts].find(
				(item) => item.relativePath === selectedAgent.activeArtifactPath,
			) ?? null
		);
	}, [artifacts, evidenceArtifacts, selectedAgent]);

	async function handleConfirmClear() {
		setIsClearing(true);
		try {
			const response = await fetch(
				`/__office-session.json?featureId=${encodeURIComponent(session.featureId)}`,
				{ method: "DELETE" },
			);
			if (!response.ok) {
				setErrorBanner("Failed to clear replay log.");
				return;
			}
			etagRef.current = null;
			setConfirmClear(false);
			setCursorIndex(null);
			setIsPlaying(false);
			await fetchSession();
			onSessionCleared();
		} catch {
			setErrorBanner("Failed to clear replay log.");
		} finally {
			setIsClearing(false);
		}
	}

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
								<Building2
									size={16}
									style={{ display: "inline", marginRight: 6 }}
								/>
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
						<fieldset
							aria-label="Filter agents"
							className={styles.filterGroup}
							style={{ border: 0, margin: 0, padding: 0 }}
						>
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
							size="sm"
							variant={showBubbles ? "blue" : "white"}
							onClick={() => setShowBubbles((prev) => !prev)}
						>
							<MessageSquare size={14} />
							Bubbles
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

						<div className={styles.canvasScroll}>
							<div className={styles.stage}>
								<svg
									aria-hidden="true"
									className={styles.floorSvg}
									viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
								>
									<rect
										x="0"
										y="0"
										width={SVG_WIDTH}
										height={SVG_HEIGHT}
										fill="#f6f4ee"
									/>
									{/* Workstations */}
									<rect
										x="18"
										y="24"
										width="490"
										height="268"
										rx="10"
										fill="#ffffff"
										stroke="#1c2430"
										strokeWidth="2.5"
									/>
									<text
										x="32"
										y="48"
										fontSize="13"
										fontWeight="900"
										fill="#1c2430"
									>
										WORKSTATIONS (DESKS)
									</text>
									{[96, 204, 312, 420].map((dx) => (
										<rect
											key={`d1-${dx}`}
											x={dx - 34}
											y="86"
											width="68"
											height="24"
											rx="4"
											fill="#bfe4ff"
											stroke="#1c2430"
											strokeWidth="2"
										/>
									))}
									{[148, 268, 388].map((dx) => (
										<rect
											key={`d2-${dx}`}
											x={dx - 34}
											y="196"
											width="68"
											height="24"
											rx="4"
											fill="#bfe4ff"
											stroke="#1c2430"
											strokeWidth="2"
										/>
									))}

									{/* Meeting Room */}
									<rect
										x="524"
										y="24"
										width="418"
										height="268"
										rx="10"
										fill="#ffffff"
										stroke="#1c2430"
										strokeWidth="2.5"
									/>
									<text
										x="540"
										y="48"
										fontSize="13"
										fontWeight="900"
										fill="#1c2430"
									>
										MEETING ROOM
									</text>
									<rect
										x="546"
										y="58"
										width="374"
										height="30"
										rx="6"
										fill="#fff1a8"
										stroke="#1c2430"
										strokeWidth="2"
									/>
									<text
										x="558"
										y="77"
										fontSize="11"
										fontWeight="800"
										fill="#1c2430"
									>
										Whiteboard:{" "}
										{session.meetingTopic ?? "Sprint / Architecture Sync"}
										{session.openQuestionsCount !== undefined
											? ` (${session.openQuestionsCount} open)`
											: ""}
									</text>
									<rect
										x="636"
										y="144"
										width="202"
										height="62"
										rx="24"
										fill="#f6f4ee"
										stroke="#1c2430"
										strokeWidth="2"
									/>

									{/* Wall Kanban TV */}
									<rect
										x="388"
										y="6"
										width="184"
										height="36"
										rx="6"
										fill="#1c2430"
									/>
									<text
										x="480"
										y="22"
										textAnchor="middle"
										fontSize="10"
										fontWeight="800"
										fill="#d8f99d"
									>
										{session.currentStep ?? session.taskStatus}
									</text>
									<text
										x="480"
										y="35"
										textAnchor="middle"
										fontSize="9"
										fontWeight="700"
										fill="#ffffff"
									>
										{session.totalTokens !== undefined
											? `Tokens: ${session.totalTokens.toLocaleString()}`
											: `Status: ${session.taskStatus}`}
									</text>

									{/* Review Bay */}
									<rect
										x="18"
										y="308"
										width="420"
										height="234"
										rx="10"
										fill="#ffffff"
										stroke="#1c2430"
										strokeWidth="2.5"
									/>
									<text
										x="32"
										y="332"
										fontSize="13"
										fontWeight="900"
										fill="#1c2430"
									>
										REVIEW BAY (CODE &amp; SECURITY)
									</text>
									<rect
										x="86"
										y="436"
										width="274"
										height="30"
										rx="6"
										fill="#ffd0df"
										stroke="#1c2430"
										strokeWidth="2"
									/>

									{/* Break Lounge / Pantry */}
									<rect
										x="454"
										y="308"
										width="488"
										height="234"
										rx="10"
										fill={anyBreak ? "#fffbeb" : "#ffffff"}
										stroke="#1c2430"
										strokeWidth="2.5"
									/>
									<text
										x="470"
										y="332"
										fontSize="13"
										fontWeight="900"
										fill="#1c2430"
									>
										BREAK LOUNGE / PANTRY
									</text>
									<rect
										x="738"
										y="316"
										width="188"
										height="26"
										rx="6"
										fill={anyBreak ? "#fff1a8" : "#f6f4ee"}
										stroke="#1c2430"
										strokeWidth="2"
									/>
									<text
										x="832"
										y="333"
										textAnchor="middle"
										fontSize="10"
										fontWeight="900"
										fill="#1c2430"
									>
										{anyBreak ? "COOLDOWN / BREAK ACTIVE" : "COFFEE & SNACKS"}
									</text>
									<rect
										x="546"
										y="428"
										width="330"
										height="30"
										rx="8"
										fill="#d8f99d"
										stroke="#1c2430"
										strokeWidth="2"
									/>
								</svg>

								<div className={styles.overlayLayer}>
									{waitingAgent ? (
										<button
											className={styles.doorbellButton}
											type="button"
											onClick={() => setSelectedRole(waitingAgent.roleId)}
										>
											<Bell size={13} />
											Waiting for you
										</button>
									) : null}

									{displayedAgents.map((agent) => {
										const point = coords[agent.roleId];
										const meta = ROLE_META[agent.roleId];
										const isSelected = selectedRole === agent.roleId;
										const dimmed = !matchesFilter(agent, filter);
										const isUrgent =
											agent.state === "waiting-developer" ||
											agent.state === "rate-limited" ||
											agent.state === "token-exhausted";
										const crowded = (zoneCounts[agent.zone] ?? 0) >= 4;
										const showAgentBubble =
											showBubbles &&
											Boolean(agent.bubbleText) &&
											(!crowded || isSelected || isUrgent);
										const bubbleDisplay = truncateBubbleText(agent.bubbleText);

										return (
											<div
												key={agent.roleId}
												className={[
													styles.agentNode,
													dimmed ? styles.agentNodeDimmed : "",
													isSelected ? styles.agentNodeSelected : "",
												]
													.filter(Boolean)
													.join(" ")}
												style={{
													left: `${(point.x / SVG_WIDTH) * 100}%`,
													top: `${(point.y / SVG_HEIGHT) * 100}%`,
												}}
											>
												{showAgentBubble && bubbleDisplay ? (
													<div
														className={[
															styles.bubble,
															isUrgent ? styles.bubbleUrgent : "",
														]
															.filter(Boolean)
															.join(" ")}
													>
														{bubbleDisplay}
													</div>
												) : null}

												<button
													aria-label={`${meta.title}, ${agent.zone}, ${agent.state}`}
													className={[
														styles.avatarButton,
														isSelected ? styles.avatarSelected : "",
														agent.state === "working" ||
														agent.state === "thinking"
															? styles.avatarWorking
															: "",
														agent.state === "waiting-developer"
															? styles.avatarWaiting
															: "",
													]
														.filter(Boolean)
														.join(" ")}
													style={{ backgroundColor: meta.color }}
													type="button"
													onClick={() => setSelectedRole(agent.roleId)}
												>
													<span className={styles.avatarTag}>
														{meta.shortTag}
													</span>
												</button>
												<span className={styles.avatarStateSub}>
													{agent.state === "rate-limited" &&
													agent.retryAfterSec !== undefined
														? `${agent.retryAfterSec}s`
														: agent.state}
												</span>
											</div>
										);
									})}
								</div>
							</div>
						</div>
					</div>

					<aside className={styles.sidebarColumn}>
						<Card className={styles.drawerCard} variant="white">
							{selectedAgent ? (
								<>
									<div className={styles.drawerHeader}>
										<div>
											<h3 className={styles.drawerTitle}>
												{ROLE_META[selectedAgent.roleId].title}
											</h3>
											<p className={styles.drawerMeta}>
												{selectedAgent.model
													? `Model: ${selectedAgent.model}`
													: "Model: runtime default"}
											</p>
										</div>
										<Button
											aria-label="Close agent details"
											size="icon"
											onClick={() => setSelectedRole(null)}
										>
											<X size={16} />
										</Button>
									</div>

									<div className={styles.drawerBadges}>
										<span className={styles.badge}>
											Zone: {selectedAgent.zone}
										</span>
										<span className={styles.badge}>
											State: {selectedAgent.state}
										</span>
										{selectedAgent.tokenUsage !== undefined ? (
											<span className={styles.badge}>
												Tokens: {selectedAgent.tokenUsage.toLocaleString()}
											</span>
										) : null}
										{selectedAgent.redacted ? (
											<span
												className={`${styles.badge} ${styles.badgeRedacted}`}
											>
												Sensitive pattern redacted
											</span>
										) : null}
									</div>

									{selectedAgent.currentStep ? (
										<p className={styles.drawerDetail}>
											<strong>Step:</strong> {selectedAgent.currentStep}
										</p>
									) : null}

									<p className={styles.drawerDetail}>
										{selectedAgent.detailText ??
											selectedAgent.bubbleText ??
											"No additional status details."}
									</p>

									{linkedArtifact ? (
										<Button
											size="sm"
											variant="blue"
											onClick={() => onOpenArtifact(linkedArtifact)}
										>
											Open {linkedArtifact.title}
										</Button>
									) : null}
								</>
							) : (
								<>
									<h3 className={styles.drawerTitle}>Agent Inspector</h3>
									<p className={styles.drawerMeta}>
										Click any employee in the office to inspect their current
										task, zone, token usage, or blocker.
									</p>
								</>
							)}
						</Card>

						<Card className={styles.tickerCard} variant="white">
							<h3 className={styles.drawerTitle}>Live Activity Ticker</h3>
							<div className={styles.tickerList}>
								{session.events.length > 0 ? (
									[...session.events].reverse().map((event) => (
										<button
											key={event.id}
											className={styles.tickerItem}
											type="button"
											onClick={() => setSelectedRole(event.roleId)}
										>
											<span className={styles.tickerTime}>
												{new Date(event.timestamp).toLocaleTimeString()} ·{" "}
												{ROLE_META[event.roleId].shortTag} → {event.toZone}
											</span>
											<span>{event.summary}</span>
										</button>
									))
								) : (
									<p className={styles.drawerMeta}>
										No timeline events recorded yet.
									</p>
								)}
							</div>
						</Card>
					</aside>
				</div>

				<footer className={styles.scrubberBar}>
					{session.events.length > 0 ? (
						<>
							<Button
								size="sm"
								variant="yellow"
								onClick={() => {
									if (cursorIndex === null) {
										setCursorIndex(0);
										setIsPlaying(true);
									} else {
										setIsPlaying((prev) => !prev);
									}
								}}
							>
								{isPlaying ? <Pause size={14} /> : <Play size={14} />}
								{isPlaying ? "Pause" : "Replay"}
							</Button>

							{([1, 2, 5] as const).map((nextSpeed) => (
								<Button
									key={nextSpeed}
									size="sm"
									variant={speed === nextSpeed ? "blue" : "white"}
									onClick={() => setSpeed(nextSpeed)}
								>
									{nextSpeed}x
								</Button>
							))}

							<input
								aria-label="Replay timeline scrubber"
								className={styles.scrubberRange}
								max={session.events.length - 1}
								min={0}
								type="range"
								value={cursorIndex ?? session.events.length - 1}
								onChange={(event) => {
									setIsPlaying(false);
									setCursorIndex(Number(event.target.value));
								}}
							/>

							<span className={styles.subtitle}>
								Event {(cursorIndex ?? session.events.length - 1) + 1} /{" "}
								{session.events.length}
							</span>

							{isScrubbing && session.mode === "live" ? (
								<Button
									size="sm"
									variant="lime"
									onClick={() => {
										setIsPlaying(false);
										setCursorIndex(null);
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

				<div aria-live="polite" className={styles.srOnly}>
					{waitingAgent
						? `${ROLE_META[waitingAgent.roleId].title} is waiting for developer input.`
						: ""}
				</div>
			</div>
		</div>
	);
}
