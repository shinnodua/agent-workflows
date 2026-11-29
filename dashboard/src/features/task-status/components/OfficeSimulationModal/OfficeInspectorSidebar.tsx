import { X } from "lucide-react";
import { useEffect, useState } from "react";
import { Button, Card } from "../../../../shared/design-system";
import type {
	Artifact,
	OfficeAgentState,
	OfficeEvent,
	OfficeRoleId,
} from "../../../../types";
import { OfficeMessageList } from "./OfficeMessageList";
import styles from "./OfficeSidebar.module.css";
import { ROLE_META } from "./officeLayout";

type SidebarTab = "inspector" | "activity";

export type OfficeInspectorSidebarProps = {
	selectedAgent: OfficeAgentState | null;
	linkedArtifact: Artifact | null;
	artifacts: Artifact[];
	/** True when the session is derived from artifacts rather than reported by agents. */
	inferredStatus: boolean;
	events: OfficeEvent[];
	onSelectRole: (roleId: OfficeRoleId | null) => void;
	onOpenArtifact: (artifact: Artifact) => void;
};

export function OfficeInspectorSidebar(props: OfficeInspectorSidebarProps) {
	const {
		selectedAgent,
		linkedArtifact,
		artifacts,
		inferredStatus,
		events,
		onSelectRole,
		onOpenArtifact,
	} = props;
	const [activeTab, setActiveTab] = useState<SidebarTab>(
		selectedAgent ? "inspector" : "activity",
	);
	const selectedRoleId = selectedAgent?.roleId ?? null;

	useEffect(() => {
		setActiveTab(selectedRoleId ? "inspector" : "activity");
	}, [selectedRoleId]);

	return (
		<aside className={styles.sidebarColumn}>
			<div aria-label="Sidebar view" className={styles.tabBar} role="tablist">
				<button
					aria-selected={activeTab === "inspector"}
					className={`${styles.tabButton} ${
						activeTab === "inspector" ? styles.tabButtonActive : ""
					}`}
					role="tab"
					type="button"
					onClick={() => setActiveTab("inspector")}
				>
					{selectedAgent
						? `Inspector · ${ROLE_META[selectedAgent.roleId].shortTag}`
						: "Inspector"}
				</button>
				<button
					aria-selected={activeTab === "activity"}
					className={`${styles.tabButton} ${
						activeTab === "activity" ? styles.tabButtonActive : ""
					}`}
					role="tab"
					type="button"
					onClick={() => setActiveTab("activity")}
				>
					Activity ({events.length})
				</button>
			</div>

			{activeTab === "inspector" ? (
				<div role="tabpanel">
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
										onClick={() => onSelectRole(null)}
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
										<span className={`${styles.badge} ${styles.badgeRedacted}`}>
											Sensitive pattern redacted
										</span>
									) : null}
								</div>

								{selectedAgent.currentStep ? (
									<p className={styles.drawerDetail}>
										<strong>Step:</strong> {selectedAgent.currentStep}
									</p>
								) : null}

								{inferredStatus &&
								(selectedAgent.detailText ?? selectedAgent.bubbleText) ? (
									<p className={styles.drawerMeta}>
										Status (inferred from artifacts, not agent speech)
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

								<OfficeMessageList
									artifacts={artifacts}
									messages={selectedAgent.messages}
									onOpenArtifact={onOpenArtifact}
								/>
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
				</div>
			) : (
				<div role="tabpanel">
					<Card className={styles.tickerCard} variant="white">
						<h3 className={styles.drawerTitle}>Live Activity Ticker</h3>
						<p className={styles.drawerMeta}>
							All roles in this task. Click an event to inspect that role.
						</p>
						<div className={styles.tickerList}>
							{events.length > 0 ? (
								[...events].reverse().map((event) => (
									<button
										key={event.id}
										className={styles.tickerItem}
										type="button"
										onClick={() => onSelectRole(event.roleId)}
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
				</div>
			)}
		</aside>
	);
}
