import type {
	AgentWorkState,
	Artifact,
	OfficeAgentState,
	OfficeEvent,
	OfficeRoleId,
	OfficeSession,
	OfficeSessionMode,
	OfficeSessionSummary,
	OfficeZone,
} from "../../../types";
import { messagesUpTo, sanitizeOfficeMessages } from "./officeMessages";
import { isTaskActive, OFFICE_ROLES } from "./officeSessionDerive";
import {
	isValidOfficeArtifactPath,
	sanitizeReadText,
} from "./officeSessionSanitize";

export const LIVE_FRESHNESS_MS = 10 * 60 * 1000;
export { deriveOfficeSession, OFFICE_ROLES } from "./officeSessionDerive";
export {
	isValidOfficeArtifactPath,
	MAX_ACTIVE_BUBBLE_CHARS,
	MAX_PREVIEW_SUMMARY_CHARS,
	MAX_RENDERED_BUBBLE_CHARS,
	truncateBubbleText,
} from "./officeSessionSanitize";

const VALID_ROLES = new Set<OfficeRoleId>(OFFICE_ROLES.map((r) => r.roleId));
const VALID_ZONES = new Set<OfficeZone>([
	"desk",
	"meeting-room",
	"lounge",
	"review-bay",
]);
const VALID_STATES = new Set<AgentWorkState>([
	"working",
	"thinking",
	"meeting",
	"reviewing",
	"waiting-developer",
	"rate-limited",
	"token-exhausted",
	"completed",
	"idle",
]);

export type OfficeAgentFilter =
	| "all"
	| "active"
	| "waiting"
	| "working"
	| "meeting"
	| "review"
	| "break"
	| "blocked";

export function matchesOfficeAgentFilter(
	agent: OfficeAgentState,
	filter: OfficeAgentFilter,
): boolean {
	if (filter === "all") return true;
	if (filter === "working") {
		return agent.state === "working" || agent.state === "thinking";
	}
	if (filter === "meeting") return agent.zone === "meeting-room";
	if (filter === "review") return agent.zone === "review-bay";
	if (filter === "break") return agent.zone === "lounge";
	if (filter === "waiting" || filter === "blocked") {
		return (
			agent.state === "waiting-developer" ||
			agent.state === "rate-limited" ||
			agent.state === "token-exhausted"
		);
	}
	return (
		agent.state === "working" ||
		agent.state === "thinking" ||
		agent.state === "meeting" ||
		agent.state === "reviewing"
	);
}

export function countAgentsByZone(
	agents: OfficeAgentState[],
): Record<OfficeZone, number> {
	const counts: Record<OfficeZone, number> = {
		desk: 0,
		"meeting-room": 0,
		lounge: 0,
		"review-bay": 0,
	};
	for (const agent of agents) {
		counts[agent.zone] = (counts[agent.zone] ?? 0) + 1;
	}
	return counts;
}

export function findLinkedArtifact(
	artifacts: Artifact[],
	activeArtifactPath: string | undefined,
): Artifact | undefined {
	if (!activeArtifactPath) return undefined;
	return artifacts.find((a) => a.relativePath === activeArtifactPath);
}

export function resolveOfficeSession(options: {
	rawSession: Partial<OfficeSession> | null;
	derived: OfficeSession;
	nowMs?: number;
}): OfficeSession {
	const { rawSession, derived } = options;
	const nowMs = options.nowMs ?? Date.now();
	if (!rawSession || !Array.isArray(rawSession.agents)) {
		return derived;
	}

	const sessionUpdatedMs = Date.parse(rawSession.updatedAt ?? "");
	const isFreshTimestamp =
		Number.isFinite(sessionUpdatedMs) &&
		nowMs - sessionUpdatedMs <= LIVE_FRESHNESS_MS;

	const agents: OfficeAgentState[] = OFFICE_ROLES.map(({ roleId, label }) => {
		const fromRaw = rawSession.agents?.find((a) => a.roleId === roleId);
		if (!fromRaw) {
			return (
				derived.agents.find((a) => a.roleId === roleId) ?? {
					roleId,
					label,
					zone: "desk",
					state: "idle",
					updatedAt: derived.updatedAt,
				}
			);
		}
		const bubble = sanitizeReadText(fromRaw.bubbleText);
		const detail = sanitizeReadText(fromRaw.detailText);
		const step = sanitizeReadText(fromRaw.currentStep);
		const derivedAgent = derived.agents.find((a) => a.roleId === roleId);
		const reported = sanitizeOfficeMessages(fromRaw.messages, roleId);
		const hasReportedMeeting = reported.some((m) => m.context === "meeting");
		const derivedMessages = (derivedAgent?.messages ?? []).filter(
			(m) => !(m.origin === "placeholder" && hasReportedMeeting),
		);
		const messages = [...derivedMessages, ...reported];
		return {
			...fromRaw,
			messages: messages.length > 0 ? messages : undefined,
			roleId,
			label: fromRaw.label || label,
			zone: VALID_ZONES.has(fromRaw.zone) ? fromRaw.zone : "desk",
			state: VALID_STATES.has(fromRaw.state) ? fromRaw.state : "idle",
			bubbleText: bubble.text,
			detailText: detail.text,
			currentStep: step.text,
			redacted: Boolean(fromRaw.redacted || bubble.redacted || detail.redacted),
			activeArtifactPath: isValidOfficeArtifactPath(fromRaw.activeArtifactPath)
				? fromRaw.activeArtifactPath
				: undefined,
		};
	});

	const hasWaitingDeveloper = agents.some(
		(a) => a.state === "waiting-developer",
	);
	const taskActive = isTaskActive(rawSession.taskStatus ?? derived.taskStatus);
	const mode: OfficeSessionMode =
		taskActive && (isFreshTimestamp || hasWaitingDeveloper) ? "live" : "replay";

	const safeEvents: OfficeEvent[] = Array.isArray(rawSession.events)
		? rawSession.events
				.filter(
					(event): event is OfficeEvent =>
						Boolean(event) &&
						VALID_ROLES.has(event.roleId) &&
						VALID_ZONES.has(event.toZone) &&
						VALID_STATES.has(event.state),
				)
				.map((event) => ({
					...event,
					summary:
						sanitizeReadText(event.summary).text ??
						`${event.roleId} ${event.state}`,
					stepLabel: sanitizeReadText(event.stepLabel).text,
				}))
		: [];

	return {
		featureId: derived.featureId,
		title:
			sanitizeReadText(derived.title || rawSession.title).text ??
			derived.featureId,
		taskStatus: derived.taskStatus || rawSession.taskStatus || "unknown",
		currentStep: sanitizeReadText(rawSession.currentStep ?? derived.currentStep)
			.text,
		mode,
		hasSessionFile: true,
		totalTokens: rawSession.totalTokens ?? derived.totalTokens,
		meetingTopic: sanitizeReadText(
			rawSession.meetingTopic ?? derived.meetingTopic,
		).text,
		openQuestionsCount: rawSession.openQuestionsCount,
		agents,
		events: safeEvents,
		updatedAt: rawSession.updatedAt ?? derived.updatedAt,
	};
}

export function buildOfficeSessionSummary(
	session: OfficeSession,
): OfficeSessionSummary {
	return {
		mode: session.mode,
		waitingDeveloper: session.agents.some(
			(agent) => agent.state === "waiting-developer",
		),
		rateLimited: session.agents.some(
			(agent) =>
				agent.state === "rate-limited" || agent.state === "token-exhausted",
		),
		updatedAt: session.updatedAt,
	};
}

export function applyReplayCursor(
	session: OfficeSession,
	eventIndex: number,
): OfficeAgentState[] {
	if (session.events.length === 0) {
		return session.agents;
	}
	const clamped = Math.max(0, Math.min(eventIndex, session.events.length - 1));
	const baseMap = new Map<OfficeRoleId, OfficeAgentState>(
		OFFICE_ROLES.map(({ roleId, label }) => [
			roleId,
			{
				roleId,
				label,
				zone: "desk" as OfficeZone,
				state: "idle" as AgentWorkState,
				updatedAt: session.updatedAt,
			},
		]),
	);

	for (let i = 0; i <= clamped; i += 1) {
		const event = session.events[i];
		const prev = baseMap.get(event.roleId);
		if (!prev) continue;
		const latest = session.agents.find((a) => a.roleId === event.roleId);
		baseMap.set(event.roleId, {
			...prev,
			model: latest?.model,
			activeArtifactPath: latest?.activeArtifactPath,
			messages: messagesUpTo(latest?.messages, event.timestamp),
			zone: event.toZone,
			state: event.state,
			currentStep: event.stepLabel ?? prev.currentStep,
			bubbleText: event.summary,
			updatedAt: event.timestamp,
		});
	}

	return OFFICE_ROLES.map(
		({ roleId, label }) =>
			baseMap.get(roleId) ?? {
				roleId,
				label,
				zone: "desk",
				state: "idle",
				updatedAt: session.updatedAt,
			},
	);
}
