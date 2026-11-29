export type ArtifactType = "prd" | "plan" | "design" | "research" | "document";

export type DashboardView =
	| "task"
	| "workflow"
	| "hardness"
	| "action-required"
	| "lifecycle"
	| ArtifactType;

export type WorkspaceModule = "workspace" | string;

export type DocumentModuleFilter = "all" | WorkspaceModule;

export type ProjectRepository = {
	id: string;
	name: string;
	path: string;
	url?: string;
	purpose: string;
	scope: string[];
	platforms: string[];
	agentGuide?: string;
	artifactDirectories?: Partial<
		Record<"plans" | "designs" | "research" | "docs", string>
	>;
	codeScanDirectories?: string[];
	validation?: string[];
};

export type ProjectProfile = {
	repositories: ProjectRepository[];
};

export type DocumentModuleTab = {
	module: DocumentModuleFilter;
	label: string;
};

export type Artifact = {
	type: ArtifactType;
	title: string;
	status: string;
	goal?: string;
	created?: string;
	modified: string;
	updated?: string;
	id?: string;
	prdId?: string;
	planId?: string;
	parentPlanId?: string;
	relatedArtifactIds: string[];
	taskKey: string;
	relativePath: string;
	sourceModule: WorkspaceModule;
	sourceHref: string;
	content: string;
	metadataFormat?: "structured" | "markdown";
	metadataWarnings?: string[];
	metadataErrors?: string[];
	owner?: string;
	isTaskSummary?: boolean;
};

export type TaskSummaries = Record<string, Artifact | "unavailable">;

export type TaskGroup = {
	key: string;
	title: string;
	artifacts: Artifact[];
	byType: Record<ArtifactType, Artifact[]>;
	status: string;
	description?: string;
	updated?: string;
	summary?: Artifact | "unavailable";
};

export type HardnessCategory =
	| "Code Architecture"
	| "Component Primitives"
	| "Code Quality"
	| "React Hooks"
	| "API & Platform";

export type HardnessItemEvidence = {
	file: string;
	status: "pass" | "violation" | "not-scanned";
	detail?: string;
};

export type HardnessItem = {
	id: string;
	category: HardnessCategory;
	title: string;
	description: string;
	checked: boolean;
	state: "pass" | "violation" | "not-scanned";
	passCount: number;
	totalCount: number;
	score: string;
	whatWasDone: string;
	whatNeedsToBeDone: string;
	evidence: HardnessItemEvidence[];
};

export type HardnessScanReport = {
	generatedAt: string;
	items: HardnessItem[];
	totalChecked: number;
	totalItems: number;
	healthScore: string;
	notScanned: number;
};

export type LifecycleStageState =
	| "complete"
	| "current"
	| "missing"
	| "blocked"
	| "not-verified";

export type LifecycleStage = {
	name: string;
	state: LifecycleStageState;
	artifacts: Artifact[];
};

export type ActionItemSeverity = "blocked" | "high" | "medium" | "low";

export type ActionItem = {
	id: string;
	severity: ActionItemSeverity;
	title: string;
	reason: string;
	artifact: Artifact;
	date: string;
};

export type OfficeRoleId =
	| "coordinator"
	| "project-manager"
	| "tech-lead"
	| "ui-ux-designer"
	| "backend-developer"
	| "frontend-developer"
	| "security";

export type OfficeZone = "desk" | "meeting-room" | "lounge" | "review-bay";

export type AgentWorkState =
	| "working"
	| "thinking"
	| "meeting"
	| "reviewing"
	| "waiting-developer"
	| "rate-limited"
	| "token-exhausted"
	| "completed"
	| "idle";

export type OfficeMessageContext = "meeting" | "review" | "other";

export type OfficeMessageKind =
	| "contribution"
	| "note"
	| "finding"
	| "verdict"
	| "reported";

/** `source` = parsed from an artifact, `reported` = pushed by the agent, `placeholder` = not real speech. */
export type OfficeMessageOrigin = "source" | "reported" | "placeholder";

export type OfficeMessage = {
	id: string;
	roleId: OfficeRoleId;
	context: OfficeMessageContext;
	kind: OfficeMessageKind;
	origin: OfficeMessageOrigin;
	text: string;
	timestamp?: string;
	sourcePath?: string;
	truncated?: boolean;
	redacted?: boolean;
};

export type OfficeAgentState = {
	messages?: OfficeMessage[];
	roleId: OfficeRoleId;
	label: string;
	model?: string;
	zone: OfficeZone;
	state: AgentWorkState;
	bubbleText?: string;
	detailText?: string;
	redacted?: boolean;
	currentStep?: string;
	activeArtifactPath?: string;
	tokenUsage?: number;
	retryAfterSec?: number;
	updatedAt: string;
};

export type OfficeEvent = {
	id: string;
	timestamp: string;
	roleId: OfficeRoleId;
	fromZone?: OfficeZone;
	toZone: OfficeZone;
	state: AgentWorkState;
	summary: string;
	stepLabel?: string;
};

export type OfficeSessionMode = "live" | "replay" | "derived";

export type OfficeSession = {
	featureId: string;
	title: string;
	taskStatus: string;
	currentStep?: string;
	mode: OfficeSessionMode;
	hasSessionFile: boolean;
	totalTokens?: number;
	meetingTopic?: string;
	openQuestionsCount?: number;
	agents: OfficeAgentState[];
	events: OfficeEvent[];
	updatedAt: string;
};

export type OfficeSessionSummary = {
	mode: OfficeSessionMode;
	waitingDeveloper: boolean;
	rateLimited: boolean;
	updatedAt: string;
};

export type OfficeSessionSummaries = Record<string, OfficeSessionSummary>;
