import { Bell } from "lucide-react";
import type {
	OfficeAgentState,
	OfficeRoleId,
	OfficeZone,
} from "../../../../types";
import {
	MAX_ACTIVE_BUBBLE_CHARS,
	matchesOfficeAgentFilter,
	truncateBubbleText,
} from "../../utils/officeSession";
import styles from "./OfficeFloorplan.module.css";
import { ROLE_META, SVG_HEIGHT, SVG_WIDTH } from "./officeLayout";
import type { FilterKind } from "./officeModalTypes";

export type OfficeAgentOverlayProps = {
	displayedAgents: OfficeAgentState[];
	coords: Record<OfficeRoleId, { x: number; y: number }>;
	zoneCounts: Record<OfficeZone, number>;
	waitingAgent: OfficeAgentState | undefined;
	selectedRole: OfficeRoleId | null;
	activeSpeakerRoleId?: OfficeRoleId | null;
	filter: FilterKind;
	showBubbles: boolean;
	onSelectRole: (roleId: OfficeRoleId) => void;
};

export function OfficeAgentOverlay(props: OfficeAgentOverlayProps) {
	const {
		displayedAgents,
		coords,
		zoneCounts,
		waitingAgent,
		selectedRole,
		activeSpeakerRoleId = null,
		filter,
		showBubbles,
		onSelectRole,
	} = props;

	return (
		<div className={styles.overlayLayer}>
			{waitingAgent ? (
				<button
					className={styles.doorbellButton}
					type="button"
					onClick={() => onSelectRole(waitingAgent.roleId)}
				>
					<Bell size={13} />
					Waiting for you
				</button>
			) : null}

			{displayedAgents.map((agent) => {
				const point = coords[agent.roleId];
				const meta = ROLE_META[agent.roleId];
				const isSelected = selectedRole === agent.roleId;
				const isActiveSpeaker = activeSpeakerRoleId === agent.roleId;
				const dimmed = !matchesOfficeAgentFilter(agent, filter);
				const isUrgent =
					agent.state === "waiting-developer" ||
					agent.state === "rate-limited" ||
					agent.state === "token-exhausted";
				const crowded = (zoneCounts[agent.zone] ?? 0) >= 4;
				const showAgentBubble =
					showBubbles &&
					Boolean(agent.bubbleText) &&
					(isActiveSpeaker || !crowded || isSelected || isUrgent);
				const bubbleDisplay = truncateBubbleText(
					agent.bubbleText,
					isActiveSpeaker ? MAX_ACTIVE_BUBBLE_CHARS : undefined,
				);
				const flipBelow = isActiveSpeaker && point.y < 140;

				return (
					<div
						key={agent.roleId}
						className={[
							styles.agentNode,
							dimmed ? styles.agentNodeDimmed : "",
							isSelected ? styles.agentNodeSelected : "",
							isActiveSpeaker ? styles.agentNodeSpeaking : "",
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
									isActiveSpeaker ? styles.bubbleSpeaking : "",
									flipBelow ? styles.bubbleBelow : "",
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
								isActiveSpeaker ? styles.avatarSpeaking : "",
								agent.state === "working" || agent.state === "thinking"
									? styles.avatarWorking
									: "",
								agent.state === "waiting-developer" ? styles.avatarWaiting : "",
							]
								.filter(Boolean)
								.join(" ")}
							style={{ backgroundColor: meta.color }}
							type="button"
							onClick={() => onSelectRole(agent.roleId)}
						>
							<span className={styles.avatarTag}>{meta.shortTag}</span>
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
	);
}
