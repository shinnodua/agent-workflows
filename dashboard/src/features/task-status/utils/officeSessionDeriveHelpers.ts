import type {
	AgentWorkState,
	Artifact,
	OfficeAgentState,
	OfficeRoleId,
	OfficeZone,
} from "../../../types";
import { DEFAULT_MEETING_DIALOGUE } from "./officeSessionHistory";
import { isValidOfficeArtifactPath } from "./officeSessionSanitize";

export const OFFICE_ROLES: Array<{ roleId: OfficeRoleId; label: string }> = [
	{ roleId: "coordinator", label: "Coordinator" },
	{ roleId: "project-manager", label: "PM" },
	{ roleId: "tech-lead", label: "Tech Lead" },
	{ roleId: "ui-ux-designer", label: "UI/UX" },
	{ roleId: "backend-developer", label: "Backend Dev" },
	{ roleId: "frontend-developer", label: "Frontend Dev" },
	{ roleId: "security", label: "Security" },
];

export const MEETING_ROLES: OfficeRoleId[] = [
	"coordinator",
	"project-manager",
	"tech-lead",
	"ui-ux-designer",
	"backend-developer",
	"frontend-developer",
	"security",
];

const DETERMINISTIC_FALLBACK_ISO = "2026-01-01T00:00:00.000Z";

export function defaultAgents(now: string): OfficeAgentState[] {
	return OFFICE_ROLES.map(({ roleId, label }) => ({
		roleId,
		label,
		zone: "desk",
		state: "idle",
		updatedAt: now,
	}));
}

export function parseStepFromSummary(content: string): string | undefined {
	return content.match(/^- Current step:\s*(.+)$/im)?.[1]?.trim();
}

export function parseNextActionFromSummary(
	content: string,
): string | undefined {
	return content
		.match(/^- Next action or blocker, with owner:\s*(.+)$/im)?.[1]
		?.trim();
}

export function isTaskActive(status: string): boolean {
	const normalized = status.trim().toLowerCase();
	return (
		normalized === "in-progress" ||
		normalized === "in progress" ||
		normalized === "blocked" ||
		normalized === "need-design"
	);
}

export function isTaskCompleted(status: string): boolean {
	const normalized = status.trim().toLowerCase();
	return normalized === "complete" || normalized === "completed";
}

export function safeArtifactPath(
	rawPath: string | undefined,
): string | undefined {
	if (!rawPath) return undefined;
	const normalized = rawPath.trim().replace(/\\/g, "/");
	return isValidOfficeArtifactPath(normalized) ? normalized : undefined;
}

export function resolveBaseTimeMs(
	summaryArtifact: Artifact | undefined,
	artifacts: Artifact[] | undefined,
	explicitNow: string | undefined,
): number {
	const candidate =
		summaryArtifact?.modified ??
		artifacts?.[0]?.modified ??
		explicitNow ??
		DETERMINISTIC_FALLBACK_ISO;
	const parsed = Date.parse(candidate);
	return Number.isFinite(parsed)
		? parsed
		: Date.parse(DETERMINISTIC_FALLBACK_ISO);
}

export type PushAgentEventFn = (
	roleId: OfficeRoleId,
	patch: Partial<OfficeAgentState> & {
		zone?: OfficeZone;
		state?: AgentWorkState;
		stepLabel?: string;
		summary?: string;
	},
) => void;

export function emitWorkflowStepEvents(options: {
	stepName: string;
	outcome?: string;
	firstArtifactPath?: string;
	meetingArtifactPath?: string;
	dialogue: Partial<Record<OfficeRoleId, string>>;
	pushAgentEvent: PushAgentEventFn;
}) {
	const {
		stepName,
		outcome,
		firstArtifactPath,
		meetingArtifactPath,
		dialogue,
		pushAgentEvent,
	} = options;
	const lower = stepName.toLowerCase();
	if (lower.includes("research")) {
		pushAgentEvent("tech-lead", {
			zone: "desk",
			state: "working",
			stepLabel: stepName,
			bubbleText: outcome ?? "Researching requirements and codebase",
			activeArtifactPath: firstArtifactPath,
		});
	} else if (
		lower.includes("prd") &&
		!lower.includes("approve") &&
		!lower.includes("plan")
	) {
		pushAgentEvent("project-manager", {
			zone: "desk",
			state: "working",
			stepLabel: stepName,
			bubbleText: outcome ?? "Drafting Product Requirements Document",
			activeArtifactPath: firstArtifactPath,
		});
	} else if (lower.includes("design")) {
		pushAgentEvent("ui-ux-designer", {
			zone: "desk",
			state: "working",
			stepLabel: stepName,
			bubbleText: outcome ?? "Designing UI/UX flows and specs",
			activeArtifactPath: firstArtifactPath,
		});
	} else if (lower.includes("meeting") || lower.includes("sprint")) {
		for (const roleId of MEETING_ROLES) {
			const line = dialogue[roleId] ?? DEFAULT_MEETING_DIALOGUE[roleId];
			pushAgentEvent(roleId, {
				zone: "meeting-room",
				state: "meeting",
				stepLabel: stepName,
				bubbleText: line,
				detailText: line,
				activeArtifactPath: meetingArtifactPath ?? firstArtifactPath,
			});
		}
	} else if (lower.includes("plan")) {
		pushAgentEvent("tech-lead", {
			zone: "desk",
			state: "working",
			stepLabel: stepName,
			bubbleText: outcome ?? "Creating architecture & implementation plan",
			activeArtifactPath: firstArtifactPath,
		});
	} else if (lower.includes("implement")) {
		pushAgentEvent("coordinator", {
			zone: "desk",
			state: "working",
			stepLabel: stepName,
			bubbleText: "Coordinating implementation tasks",
			activeArtifactPath: firstArtifactPath,
		});
		pushAgentEvent("backend-developer", {
			zone: "desk",
			state: "working",
			stepLabel: stepName,
			bubbleText: outcome ?? "Implementing data models & utilities",
			activeArtifactPath: firstArtifactPath,
		});
		pushAgentEvent("frontend-developer", {
			zone: "desk",
			state: "working",
			stepLabel: stepName,
			bubbleText: outcome ?? "Implementing UI components & interactions",
			activeArtifactPath: firstArtifactPath,
		});
		if (lower.includes("review")) {
			pushAgentEvent("tech-lead", {
				zone: "review-bay",
				state: "reviewing",
				stepLabel: stepName,
				bubbleText: "Tech Lead code review",
				activeArtifactPath: firstArtifactPath,
			});
			pushAgentEvent("security", {
				zone: "review-bay",
				state: "reviewing",
				stepLabel: stepName,
				bubbleText: "Security review",
				activeArtifactPath: firstArtifactPath,
			});
		}
	} else if (lower.includes("review")) {
		pushAgentEvent("tech-lead", {
			zone: "review-bay",
			state: "reviewing",
			stepLabel: stepName,
			bubbleText: outcome ?? "Code review",
			activeArtifactPath: firstArtifactPath,
		});
		pushAgentEvent("security", {
			zone: "review-bay",
			state: "reviewing",
			stepLabel: stepName,
			bubbleText: "Security review",
			activeArtifactPath: firstArtifactPath,
		});
	} else if (lower.includes("validat")) {
		pushAgentEvent("coordinator", {
			zone: "review-bay",
			state: "reviewing",
			stepLabel: stepName,
			bubbleText: outcome ?? "Running lint, typecheck, tests & build",
			activeArtifactPath: firstArtifactPath,
		});
	}
}
