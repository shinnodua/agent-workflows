import type {
	AgentWorkState,
	Artifact,
	OfficeAgentState,
	OfficeEvent,
	OfficeRoleId,
	OfficeSession,
	OfficeZone,
} from "../../../types";
import { parseMeetingMessages, placeholderMessage } from "./officeMessages";
import {
	defaultAgents,
	emitWorkflowStepEvents,
	isTaskActive,
	isTaskCompleted,
	MEETING_ROLES,
	OFFICE_ROLES,
	parseNextActionFromSummary,
	parseStepFromSummary,
	resolveBaseTimeMs,
	safeArtifactPath,
} from "./officeSessionDeriveHelpers";
import {
	DEFAULT_MEETING_DIALOGUE,
	findMeetingArtifact,
	parseMeetingDialogue,
	parseWorkflowSteps,
} from "./officeSessionHistory";
import {
	MAX_PREVIEW_SUMMARY_CHARS,
	sanitizeReadText,
	truncateBubbleText,
} from "./officeSessionSanitize";
import { parseTotalTokensFromSummary } from "./summaryTokenParser";

export { defaultAgents, isTaskActive, OFFICE_ROLES };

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

	const emitStepEvents = (stepName: string, outcome?: string) =>
		emitWorkflowStepEvents({
			stepName,
			outcome,
			firstArtifactPath,
			meetingArtifactPath,
			dialogue: parsedMeeting.dialogue,
			pushAgentEvent,
		});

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

	if (hasMeetingEvidence) {
		const meetingMessages = meetingArtifact
			? parseMeetingMessages(meetingArtifact.content, meetingArtifactPath)
			: [];
		for (const roleId of MEETING_ROLES) {
			const index = agents.findIndex((a) => a.roleId === roleId);
			if (index === -1) continue;
			const real = meetingMessages.filter((m) => m.roleId === roleId);
			agents[index] = {
				...agents[index],
				messages:
					real.length > 0
						? real
						: [placeholderMessage(roleId, DEFAULT_MEETING_DIALOGUE[roleId])],
			};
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
