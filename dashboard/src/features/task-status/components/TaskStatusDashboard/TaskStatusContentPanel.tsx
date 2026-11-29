import type {
	ActionItem,
	Artifact,
	DashboardView,
	DocumentModuleFilter,
	DocumentModuleTab,
	HardnessScanReport,
	OfficeSessionSummaries,
	TaskGroup,
} from "../../../../types";
import type { artifactTypes } from "../../taskStatusConfig";
import type { buildTaskGroups } from "../../utils/artifactGrouping";
import { ActionRequiredPanel } from "../ActionRequiredPanel/ActionRequiredPanel";
import { ArtifactSummaryCards } from "../ArtifactSummaryCards/ArtifactSummaryCards";
import { CategoryPanel } from "../CategoryPanel/CategoryPanel";
import { FilesPanel } from "../FilesPanel/FilesPanel";
import { HardnessEngineeringPanel } from "../HardnessEngineeringPanel/HardnessEngineeringPanel";
import { LifecyclePanel } from "../LifecyclePanel/LifecyclePanel";
import { TaskOverview } from "../TaskOverview/TaskOverview";
import { WorkflowPanel } from "../WorkflowPanel/WorkflowPanel";

export type TaskStatusContentPanelProps = {
	activeArtifact: Artifact | null;
	actionItems: ActionItem[];
	activeView: DashboardView;
	activeDocumentModule: DocumentModuleFilter;
	artifacts: Artifact[];
	documentModuleCounts: Record<DocumentModuleFilter, number>;
	documentModuleTabs: DocumentModuleTab[];
	hardnessReport: HardnessScanReport;
	officeSessionSummaries?: OfficeSessionSummaries;
	onOpenOffice: (task: TaskGroup) => void;
	onSelectArtifact: (artifact: Artifact) => void;
	onSelectDocumentModule: (module: DocumentModuleFilter) => void;
	selectedType: (typeof artifactTypes)[number] | undefined;
	taskGroups: ReturnType<typeof buildTaskGroups>;
	visibleFiles: Artifact[];
	visibleFilesTitle: string;
};

export function TaskStatusContentPanel(props: TaskStatusContentPanelProps) {
	const {
		activeArtifact,
		actionItems,
		activeView,
		activeDocumentModule,
		artifacts,
		documentModuleCounts,
		documentModuleTabs,
		hardnessReport,
		officeSessionSummaries,
		onOpenOffice,
		onSelectArtifact,
		onSelectDocumentModule,
		selectedType,
		taskGroups,
		visibleFiles,
		visibleFilesTitle,
	} = props;

	if (activeView === "task") {
		return (
			<>
				<ArtifactSummaryCards artifacts={artifacts} />
				<TaskOverview
					officeSessionSummaries={officeSessionSummaries}
					onOpenOffice={onOpenOffice}
					onSelectArtifact={onSelectArtifact}
					taskGroups={taskGroups}
				/>
				<FilesPanel
					activeArtifact={activeArtifact}
					files={visibleFiles}
					onSelectArtifact={onSelectArtifact}
					title={visibleFilesTitle}
				/>
			</>
		);
	}

	if (activeView === "workflow") {
		return <WorkflowPanel />;
	}

	if (activeView === "action-required") {
		return (
			<ActionRequiredPanel
				items={actionItems}
				onSelectArtifact={(item) => onSelectArtifact(item.artifact)}
			/>
		);
	}

	if (activeView === "lifecycle") {
		return (
			<LifecyclePanel
				onSelectArtifact={onSelectArtifact}
				taskGroups={taskGroups}
			/>
		);
	}

	if (activeView === "hardness") {
		return <HardnessEngineeringPanel report={hardnessReport} />;
	}

	if (!selectedType) {
		return null;
	}

	return (
		<>
			<CategoryPanel
				activeDocumentModule={activeDocumentModule}
				artifactsForType={visibleFiles}
				documentModuleCounts={documentModuleCounts}
				documentModuleTabs={documentModuleTabs}
				onSelectArtifact={onSelectArtifact}
				onSelectDocumentModule={onSelectDocumentModule}
				type={selectedType}
			/>
			<FilesPanel
				activeArtifact={activeArtifact}
				files={visibleFiles}
				onSelectArtifact={onSelectArtifact}
				title={visibleFilesTitle}
			/>
		</>
	);
}
