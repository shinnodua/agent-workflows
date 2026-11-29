import {
	artifactEndpoint,
	artifacts as initialArtifacts,
	generatedAt as initialGeneratedAt,
	hardnessReport as initialHardnessReport,
	projectProfile as initialProjectProfile,
} from "virtual:workspace-artifacts";
import { useEffect, useRef, useState } from "react";
import type {
	Artifact,
	DashboardView,
	DocumentModuleFilter,
	HardnessScanReport,
	OfficeSessionSummaries,
	ProjectProfile,
	TaskGroup,
	TaskSummaries,
} from "../../../../types";
import { artifactTypes } from "../../taskStatusConfig";
import { buildActionItems, filterActionItems } from "../../utils/actionItems";
import {
	buildDocumentModuleTabs,
	buildTaskGroups,
	countDocumentsByModule,
	filterArtifacts,
	filterDocumentsByModule,
	getVisibleFiles,
} from "../../utils/artifactGrouping";
import { DashboardHeader } from "../DashboardHeader/DashboardHeader";
import { MarkdownDialog } from "../MarkdownDialog/MarkdownDialog";
import { OfficeSimulationModal } from "../OfficeSimulationModal/OfficeSimulationModal";
import { Sidebar } from "../Sidebar/Sidebar";
import { TaskStatusContentPanel } from "./TaskStatusContentPanel";
import styles from "./TaskStatusDashboard.module.css";

type WorkspaceArtifactPayload = {
	artifacts: Artifact[];
	hardnessReport?: HardnessScanReport;
	projectProfile: ProjectProfile;
	generatedAt: string;
	taskSummaries?: TaskSummaries;
	taskSummaryEvidence?: Artifact[];
	officeSessionSummaries?: OfficeSessionSummaries;
};

export function TaskStatusDashboard() {
	const [activeView, setActiveView] = useState<DashboardView>("task");
	const [artifactHistory, setArtifactHistory] = useState<Artifact[]>([]);
	const [activeOfficeTaskKey, setActiveOfficeTaskKey] = useState<string | null>(
		null,
	);
	const [activeDocumentModule, setActiveDocumentModule] =
		useState<DocumentModuleFilter>("all");
	const [artifactPayload, setArtifactPayload] =
		useState<WorkspaceArtifactPayload>({
			artifacts: initialArtifacts,
			hardnessReport: initialHardnessReport,
			projectProfile: initialProjectProfile,
			generatedAt: initialGeneratedAt,
		});
	const [query, setQuery] = useState("");
	const previewTrigger = useRef<HTMLElement | null>(null);
	const officeTrigger = useRef<HTMLElement | null>(null);
	const {
		artifacts,
		generatedAt,
		hardnessReport = initialHardnessReport,
		officeSessionSummaries,
		projectProfile,
		taskSummaries,
		taskSummaryEvidence = [],
	} = artifactPayload;
	const activeArtifact = artifactHistory.at(-1) ?? null;
	const filteredArtifacts = filterArtifacts(artifacts, query);
	const actionItems = filterActionItems(
		buildActionItems(artifacts, projectProfile.repositories),
		query,
	);
	const markdownMetadataCount = artifacts.filter(
		(artifact) => artifact.metadataFormat === "markdown",
	).length;
	const taskGroups = buildTaskGroups(
		artifacts,
		taskSummaries,
		filteredArtifacts,
	);
	const activeOfficeTask =
		taskGroups.find((group) => group.key === activeOfficeTaskKey) ?? null;
	const selectedType = artifactTypes.find((type) => type.type === activeView);
	const visibleFiles = getVisibleFiles(filteredArtifacts, activeView);
	const documentModuleTabs = buildDocumentModuleTabs(projectProfile);
	const documentModuleCounts = countDocumentsByModule(
		getVisibleFiles(filteredArtifacts, "document"),
		documentModuleTabs,
	);
	const visibleFilesForView =
		activeView === "document"
			? filterDocumentsByModule(visibleFiles, activeDocumentModule)
			: visibleFiles;
	const visibleFilesTitle =
		activeView === "task"
			? "Task files"
			: activeView === "workflow"
				? "Workflow files"
				: `${selectedType?.label ?? "Selected"} files`;

	useEffect(() => {
		const controller = new AbortController();

		async function refreshArtifacts() {
			try {
				const response = await fetch(
					`${artifactEndpoint}?updated=${Date.now().toString()}`,
					{
						cache: "no-store",
						signal: controller.signal,
					},
				);

				if (!response.ok) {
					return;
				}

				const nextPayload = (await response.json()) as WorkspaceArtifactPayload;
				setArtifactPayload(nextPayload);
			} catch (error) {
				if (!controller.signal.aborted) {
					console.warn("Unable to refresh workspace artifacts.", error);
				}
			}
		}

		refreshArtifacts();

		return () => controller.abort();
	}, []);

	function handleSelectView(view: DashboardView) {
		setActiveView(view);
		setArtifactHistory([]);
	}

	function handleSelectArtifact(artifact: Artifact) {
		previewTrigger.current =
			document.activeElement instanceof HTMLElement
				? document.activeElement
				: null;
		setArtifactHistory([artifact]);
	}

	function handleNavigateArtifact(artifact: Artifact) {
		setArtifactHistory((currentHistory) => {
			const currentArtifact = currentHistory.at(-1);

			if (currentArtifact?.relativePath === artifact.relativePath) {
				return currentHistory;
			}

			return [...currentHistory, artifact];
		});
	}

	function handleBackArtifact() {
		setArtifactHistory((currentHistory) => currentHistory.slice(0, -1));
	}

	function handleCloseDialog() {
		setArtifactHistory([]);
		const trigger = previewTrigger.current;
		previewTrigger.current = null;
		window.requestAnimationFrame(() => trigger?.focus());
	}

	function handleOpenOffice(task: TaskGroup) {
		officeTrigger.current =
			document.activeElement instanceof HTMLElement
				? document.activeElement
				: null;
		setActiveOfficeTaskKey(task.key);
	}

	function handleCloseOffice() {
		setActiveOfficeTaskKey(null);
		const trigger = officeTrigger.current;
		officeTrigger.current = null;
		window.requestAnimationFrame(() => trigger?.focus());
	}

	async function handleRefreshPayload() {
		try {
			const response = await fetch(
				`${artifactEndpoint}?updated=${Date.now().toString()}`,
				{ cache: "no-store" },
			);
			if (response.ok) {
				setArtifactPayload((await response.json()) as WorkspaceArtifactPayload);
			}
		} catch {
			// ignore refresh error
		}
	}

	return (
		<>
			<main
				className={styles.layout}
				inert={Boolean(activeArtifact || activeOfficeTask)}
			>
				<Sidebar
					activeView={activeView}
					filteredArtifacts={filteredArtifacts}
					actionItems={actionItems}
					hardnessReport={hardnessReport}
					onSelectView={handleSelectView}
					query={query}
					setQuery={setQuery}
				/>

				<section className={styles.content}>
					<DashboardHeader
						artifactCount={artifacts.length}
						generatedAt={generatedAt}
						markdownMetadataCount={markdownMetadataCount}
					/>
					<TaskStatusContentPanel
						activeArtifact={activeArtifact}
						actionItems={actionItems}
						activeView={activeView}
						activeDocumentModule={activeDocumentModule}
						artifacts={artifacts}
						documentModuleCounts={documentModuleCounts}
						documentModuleTabs={documentModuleTabs}
						hardnessReport={hardnessReport}
						officeSessionSummaries={officeSessionSummaries}
						onOpenOffice={handleOpenOffice}
						onSelectArtifact={handleSelectArtifact}
						onSelectDocumentModule={setActiveDocumentModule}
						selectedType={selectedType}
						taskGroups={taskGroups}
						visibleFiles={visibleFilesForView}
						visibleFilesTitle={visibleFilesTitle}
					/>
				</section>
			</main>
			{activeOfficeTask ? (
				<OfficeSimulationModal
					artifacts={artifacts}
					evidenceArtifacts={taskSummaryEvidence}
					hasTopmostDialog={Boolean(activeArtifact)}
					onClose={handleCloseOffice}
					onOpenArtifact={handleSelectArtifact}
					onSessionCleared={handleRefreshPayload}
					task={activeOfficeTask}
				/>
			) : null}
			{activeArtifact ? (
				<MarkdownDialog
					artifact={activeArtifact}
					artifacts={[...artifacts, ...taskSummaryEvidence]}
					canGoBack={artifactHistory.length > 1}
					onBack={handleBackArtifact}
					onClose={handleCloseDialog}
					onNavigate={handleNavigateArtifact}
				/>
			) : null}
		</>
	);
}
