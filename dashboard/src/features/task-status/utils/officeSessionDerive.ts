import type {
	AgentWorkState,
	Artifact,
	OfficeAgentState,
	OfficeEvent,
	OfficeRoleId,
	OfficeSession,
	OfficeZone,
} from "../../../types";
import {
	DEFAULT_MEETING_DIALOGUE,
	findMeetingArtifact,
	parseMeetingDialogue,
	parseWorkflowSteps,
} from "./officeSessionHistory";
import {
	isValidOfficeArtifactPath,
	MAX_PREVIEW_SUMMARY_CHARS,
	sanitizeReadText,
	truncateBubbleText,
} from "./officeSessionSanitize";

export const OFFICE_ROLES: Array<{ roleId: OfficeRoleId; label: string }> = [
	{ roleId: "coordinator", label: "Coordinator" },
	{ roleId: "project-manager", label: "PM" },
	{ roleId: "tech-lead", label: "Tech Lead" },
	{ roleId: "ui-ux-designer", label: "UI/UX" },
	{ roleId: "backend-developer", label: "Backend Dev" },
	{ roleId: "frontend-developer", label: "Frontend Dev" },
	{ roleId: "security", label: "Security" },
];

const MEETING_ROLES: OfficeRoleId[] = [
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

function parseStepFromSummary(content: string): string | undefined {
	return content.match(/^- Current step:\s*(.+)$/im)?.[1]?.trim();
}

function parseNextActionFromSummary(content: string): string | undefined {
	return content
		.match(/^- Next action or blocker, with owner:\s*(.+)$/im)?.[1]
		?.trim();
}

function parseTotalTokensFromSummary(content: string): number | undefined {
	const match = content.match(
		/^- Cumulative input, output, and total tokens:[^\n]*?\btotal\s+(\d[\d,]*)/im,
	);
	if (!match?.[1]) return undefined;
	const value = Number(match[1].replace(/,/g, ""));
	return Number.isFinite(value) ? value : undefined;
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

function isTaskCompleted(status: string): boolean {
	const normalized = status.trim().toLowerCase();
	return normalized === "complete" || normalized === "completed";
}

function safeArtifactPath(rawPath: string | undefined): string | undefined {
	if (!rawPath) return undefined;
	const normalized = rawPath.trim().replace(/\\/g, "/");
	return isValidOfficeArtifactPath(normalized) ? normalized : undefined;
}

function resolveBaseTimeMs(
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

export function deriveOfficeSession(options: {
	featureId: string;
	title: string;
	taskStatus: string;
	taskSummary?: Artifact | "unavailable";
	artifacts?: Artifact[];
	evidenceArtifacts?: Artifact[];
	now?: string;
}): OfficeSession {
	const summaryArtifact =
		options.taskSummary && options.taskSummary !== "unavailable"
			? options.taskSummary
			: undefined;
	const baseTimeMs = resolveBaseTimeMs(
		summaryArtifact,
		options.artifacts,
		options.now,
	);
	const baseIso = new Date(baseTimeMs).toISOString();

	const titleClean = sanitizeReadText(options.title);
	const content = summaryArtifact?.content ?? "";
	const rawStep = content ? parseStepFromSummary(content) : undefined;
	const stepClean = sanitizeReadText(rawStep);
	const rawNextAction = content
		? parseNextActionFromSummary(content)
		: undefined;
	const nextActionClean = sanitizeReadText(rawNextAction);

	const currentStep = stepClean.text;
	const nextAction = truncateBubbleText(
		nextActionClean.text,
		MAX_PREVIEW_SUMMARY_CHARS,
	);
	const totalTokens = content
		? parseTotalTokensFromSummary(content)
		: undefined;
	const normalizedStatus = options.taskStatus.trim().toLowerCase();
	const agents = defaultAgents(baseIso);
	const events: OfficeEvent[] = [];

	const firstArtifactPath = safeArtifactPath(
		summaryArtifact?.relativePath ?? options.artifacts?.[0]?.relativePath,
	);
	const meetingArtifact = findMeetingArtifact(
		options.evidenceArtifacts ?? [],
		options.featureId,
	);
	const meetingArtifactPath = safeArtifactPath(meetingArtifact?.relativePath);
	const parsedMeeting = meetingArtifact
		? parseMeetingDialogue(meetingArtifact.content)
		: { dialogue: {}, redacted: false };

	const pushAgentEvent = (
		roleId: OfficeRoleId,
		patch: Partial<OfficeAgentState> & {
			zone?: OfficeZone;
			state?: AgentWorkState;
			stepLabel?: string;
			summary?: string;
		},
	) => {
		const index = agents.findIndex((a) => a.roleId === roleId);
		if (index === -1) return;
		const current = agents[index];
		const fromZone = current.zone;
		const nextZone = patch.zone ?? current.zone;
		const nextState = patch.state ?? current.state;

		const bubbleClean = sanitizeReadText(patch.bubbleText);
		const detailClean = sanitizeReadText(patch.detailText);
		const summaryClean = sanitizeReadText(patch.summary ?? patch.bubbleText);
		const stepLabelClean = sanitizeReadText(patch.stepLabel);
		const eventTime = new Date(baseTimeMs + events.length * 1000).toISOString();

		agents[index] = {
			...current,
			...patch,
			zone: nextZone,
			state: nextState,
			bubbleText: bubbleClean.text,
			detailText: detailClean.text,
			currentStep:
				stepLabelClean.text ?? patch.currentStep ?? current.currentStep,
			redacted: Boolean(
				current.redacted ||
					titleClean.redacted ||
					stepClean.redacted ||
					nextActionClean.redacted ||
					parsedMeeting.redacted ||
					bubbleClean.redacted ||
					detailClean.redacted ||
					summaryClean.redacted,
			),
			activeArtifactPath:
				safeArtifactPath(patch.activeArtifactPath) ??
				current.activeArtifactPath,
			updatedAt: eventTime,
		};

		if (nextState !== "idle") {
			events.push({
				id: `derived-${roleId}-${events.length + 1}`,
				timestamp: eventTime,
				roleId,
				fromZone,
				toZone: nextZone,
				state: nextState,
				stepLabel: stepLabelClean.text,
				summary:
					truncateBubbleText(summaryClean.text, MAX_PREVIEW_SUMMARY_CHARS) ??
					`${current.label} ${nextState}`,
			});
		}
	};

	const workflowSteps = content ? parseWorkflowSteps(content) : [];
	const hasMeetingEvidence =
		Boolean(meetingArtifact) ||
		workflowSteps.some((s) => /meeting|sprint/i.test(s.step));

	const emitStepEvents = (stepName: string, outcome?: string) => {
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
				const line =
					parsedMeeting.dialogue[roleId] ?? DEFAULT_MEETING_DIALOGUE[roleId];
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
	};

	if (workflowSteps.length > 0) {
		for (const row of workflowSteps) {
			emitStepEvents(row.step, row.outcome);
		}
	} else if (isTaskCompleted(normalizedStatus)) {
		const artifacts = options.artifacts ?? [];
		if (artifacts.some((a) => a.type === "research")) {
			emitStepEvents("Research");
		}
		if (artifacts.some((a) => a.type === "prd")) {
			emitStepEvents("Create PRD");
		}
		if (artifacts.some((a) => a.type === "design")) {
			emitStepEvents("Create design");
		}
		if (hasMeetingEvidence) {
			emitStepEvents("Sprint meeting");
		}
		if (artifacts.some((a) => a.type === "plan")) {
			emitStepEvents("Create plan");
		}
	}

	if (isTaskCompleted(normalizedStatus)) {
		for (const { roleId } of OFFICE_ROLES) {
			pushAgentEvent(roleId, {
				zone: "desk",
				state: "completed",
				stepLabel: currentStep ?? "Completed",
				bubbleText: "Task completed",
				activeArtifactPath: firstArtifactPath,
			});
		}
	} else if (normalizedStatus === "blocked") {
		pushAgentEvent("coordinator", {
			zone: "lounge",
			state: "waiting-developer",
			stepLabel: currentStep ?? "Blocked",
			bubbleText: "Waiting for developer",
			detailText: nextAction ?? "Task is blocked awaiting developer input.",
			activeArtifactPath: firstArtifactPath,
		});
		pushAgentEvent("tech-lead", {
			zone: "lounge",
			state: "waiting-developer",
			stepLabel: currentStep ?? "Blocked",
			bubbleText: "On break until unblocked",
		});
	} else if (isTaskActive(normalizedStatus) && workflowSteps.length === 0) {
		const stepLower = (currentStep ?? "").toLowerCase();
		if (stepLower.includes("meeting") || stepLower.includes("sprint")) {
			emitStepEvents(currentStep ?? "Sprint meeting");
		} else if (stepLower.includes("review")) {
			emitStepEvents(currentStep ?? "Review");
		} else if (stepLower.includes("design")) {
			emitStepEvents(currentStep ?? "Create design");
		} else if (stepLower.includes("prd")) {
			emitStepEvents(currentStep ?? "Create PRD");
		} else if (stepLower.includes("plan")) {
			emitStepEvents(currentStep ?? "Create plan");
		} else {
			pushAgentEvent("coordinator", {
				zone: "desk",
				state: "working",
				stepLabel: currentStep ?? "Working",
				bubbleText: currentStep
					? `Running: ${currentStep}`
					: "Coordinating task",
				detailText: nextAction,
				activeArtifactPath: firstArtifactPath,
			});
			pushAgentEvent("backend-developer", {
				zone: "desk",
				state: "working",
				stepLabel: currentStep ?? "Working",
				bubbleText: "Implementing backend",
				activeArtifactPath: firstArtifactPath,
			});
			pushAgentEvent("frontend-developer", {
				zone: "desk",
				state: "working",
				stepLabel: currentStep ?? "Working",
				bubbleText: "Implementing UI",
				activeArtifactPath: firstArtifactPath,
			});
		}
	}

	return {
		featureId: options.featureId,
		title: titleClean.text ?? options.featureId,
		taskStatus: options.taskStatus,
		currentStep,
		mode: "derived",
		hasSessionFile: false,
		totalTokens,
		meetingTopic: hasMeetingEvidence ? "Sprint Meeting" : undefined,
		agents,
		events,
		updatedAt: summaryArtifact?.modified ?? baseIso,
	};
}
