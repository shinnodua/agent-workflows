import { Building2, CalendarDays, Coins, Play, Search } from "lucide-react";
import { Button, Card } from "../../../../shared/design-system";
import type {
	Artifact,
	OfficeSessionSummaries,
	TaskGroup,
} from "../../../../types";
import { type artifactTypes, taskArtifactTypes } from "../../taskStatusConfig";
import { parseTotalTokensFromSummary } from "../../utils/summaryTokenParser";
import { StatusBadge } from "../StatusBadge/StatusBadge";
import styles from "./TaskOverview.module.css";

type TaskOverviewProps = {
	onOpenOffice: (task: TaskGroup) => void;
	onSelectArtifact: (artifact: Artifact) => void;
	officeSessionSummaries?: OfficeSessionSummaries;
	taskGroups: TaskGroup[];
};

export function TaskOverview(props: TaskOverviewProps) {
	const {
		onOpenOffice,
		onSelectArtifact,
		officeSessionSummaries = {},
		taskGroups,
	} = props;

	return (
		<section>
			<div className={styles.sectionHeader}>
				<Search className={styles.sectionIcon} />
				<h2 className={styles.sectionTitle}>Task overview</h2>
			</div>
			<div className={styles.taskGrid}>
				{taskGroups.length > 0 ? (
					taskGroups.map((task) => (
						<TaskCard
							key={task.key}
							officeSummary={officeSessionSummaries[task.key]}
							onOpenOffice={onOpenOffice}
							onSelectArtifact={onSelectArtifact}
							task={task}
						/>
					))
				) : (
					<Card className={styles.emptyCard} variant="white">
						<p className={styles.emptyTitle}>No matching tasks found.</p>
						<p className={styles.emptyCopy}>
							Try a broader search or clear the filter.
						</p>
					</Card>
				)}
			</div>
		</section>
	);
}

function TaskCard(props: {
	officeSummary?: OfficeSessionSummaries[string];
	onOpenOffice: (task: TaskGroup) => void;
	onSelectArtifact: (artifact: Artifact) => void;
	task: TaskGroup;
}) {
	const { officeSummary, onOpenOffice, onSelectArtifact, task } = props;

	return (
		<Card variant="white" className={styles.taskCard}>
			<TaskCardHeader
				officeSummary={officeSummary}
				onOpenOffice={onOpenOffice}
				onSelectArtifact={onSelectArtifact}
				task={task}
			/>
			<div className={styles.columns}>
				{taskArtifactTypes.map((artifactType) => (
					<TaskArtifactColumn
						artifactType={artifactType}
						key={artifactType.type}
						onSelectArtifact={onSelectArtifact}
						task={task}
					/>
				))}
			</div>
		</Card>
	);
}

function TaskCardHeader(props: {
	officeSummary?: OfficeSessionSummaries[string];
	onOpenOffice: (task: TaskGroup) => void;
	onSelectArtifact: (artifact: Artifact) => void;
	task: TaskGroup;
}) {
	const { officeSummary, onOpenOffice, onSelectArtifact, task } = props;
	const summary = task.summary;
	const totalTokens =
		summary && summary !== "unavailable"
			? parseTotalTokensFromSummary(summary.content)
			: undefined;
	const normalizedStatus = task.status.trim().toLowerCase();
	const isLive =
		normalizedStatus === "in-progress" ||
		normalizedStatus === "blocked" ||
		officeSummary?.mode === "live";

	return (
		<div className={styles.header}>
			<div className={styles.headerMain}>
				<div className={styles.meta}>
					<StatusBadge status={task.status} />
					<span className={styles.artifactCount}>
						{task.artifacts.length} artifacts
					</span>
					{totalTokens !== undefined && totalTokens > 0 ? (
						<span className={styles.tokenCount}>
							<Coins size={12} aria-hidden="true" />
							{totalTokens.toLocaleString()} tokens
						</span>
					) : null}
				</div>
				<h2 className={styles.title}>{task.title}</h2>
				{task.description ? (
					<p className={styles.description}>{task.description}</p>
				) : null}
				<p className={styles.key}>{task.key}</p>
				<div className={styles.cardActions}>
					{summary && summary !== "unavailable" ? (
						<Button size="sm" onClick={() => onSelectArtifact(summary)}>
							Task Summary
						</Button>
					) : (
						<p className={styles.missing}>
							{summary === "unavailable"
								? "Summary unavailable"
								: "No summary yet"}
						</p>
					)}
					<Button
						size="sm"
						variant={isLive ? "lime" : "white"}
						onClick={() => onOpenOffice(task)}
					>
						{isLive ? <Building2 size={14} /> : <Play size={14} />}
						{isLive ? "Live Office" : "Replay Office"}
					</Button>
				</div>
			</div>
			{task.updated ? (
				<div className={styles.updated}>
					<CalendarDays className={styles.updatedIcon} />
					{task.updated}
				</div>
			) : null}
		</div>
	);
}

function TaskArtifactColumn(props: {
	artifactType: (typeof artifactTypes)[number];
	onSelectArtifact: (artifact: Artifact) => void;
	task: TaskGroup;
}) {
	const { artifactType, onSelectArtifact, task } = props;
	const items = task.byType[artifactType.type];
	const firstStatus = items[0]?.status ?? "missing";

	return (
		<div className={styles.column}>
			<div className={styles.columnHeader}>
				<div className={styles.columnLabel}>{artifactType.label}</div>
				<StatusBadge status={firstStatus} />
			</div>
			<div className={styles.columnItems}>
				{items.length > 0 ? (
					items.map((artifact) => (
						<button
							className={styles.artifactButton}
							key={artifact.relativePath}
							onClick={() => onSelectArtifact(artifact)}
							type="button"
						>
							{artifact.title}
						</button>
					))
				) : (
					<span className={styles.missing}>Missing</span>
				)}
			</div>
		</div>
	);
}
