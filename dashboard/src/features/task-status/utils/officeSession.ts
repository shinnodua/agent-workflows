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

export const LIVE_FRESHNESS_MS = 10 * 60 * 1000;
export const MAX_RENDERED_BUBBLE_CHARS = 36;

export const OFFICE_ROLES: Array<{ roleId: OfficeRoleId; label: string }> = [
	{ roleId: "coordinator", label: "Coordinator" },
	{ roleId: "project-manager", label: "PM" },
	{ roleId: "tech-lead", label: "Tech Lead" },
	{ roleId: "ui-ux-designer", label: "UI/UX" },
	{ roleId: "backend-developer", label: "Backend Dev" },
	{ roleId: "frontend-developer", label: "Frontend Dev" },
	{ roleId: "security", label: "Security" },
];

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

const READ_SECRET_PATTERNS = [
	/\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi,
	/\bBasic\s+[A-Za-z0-9+/=]{8,}/gi,
	/\b(?:sk|pk)_(?:live|test)_[A-Za-z0-9]{12,}/g,
	/\bsk-[A-Za-z0-9_-]{16,}/g,
	/\bgh[pousr]_[A-Za-z0-9]{16,}/g,
	/\bxox[baprs]-[A-Za-z0-9-]{10,}/g,
	/\bAIza[0-9A-Za-z_-]{20,}/g,
	/https?:\/\/[^/\s:@]+:[^/\s@]+@[^\s]+/gi,
];

function sanitizeReadText(value: string | undefined): {
	text: string | undefined;
	redacted: boolean;
} {
	if (typeof value !== "string") return { text: undefined, redacted: false };
	let cleaned = value
		// biome-ignore lint/suspicious/noControlCharactersInRegex: intentional sanitization of ANSI/control chars
		.replace(/\u001b\[[0-9;]*[A-Za-z]/g, "")
		// biome-ignore lint/suspicious/noControlCharactersInRegex: intentional sanitization of control chars
		.replace(/[\u0000-\u001f\u007f-\u009f]/g, " ")
		.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "")
		.replace(/\s+/g, " ")
		.trim();
	let redacted = false;
	for (const pattern of READ_SECRET_PATTERNS) {
		pattern.lastIndex = 0;
		if (pattern.test(cleaned)) {
			redacted = true;
			pattern.lastIndex = 0;
			cleaned = cleaned.replace(pattern, "[REDACTED]");
		}
	}
	return { text: cleaned || undefined, redacted };
}

export function truncateBubbleText(
	text: string | undefined,
	maxChars = MAX_RENDERED_BUBBLE_CHARS,
): string | undefined {
	if (!text) return undefined;
	const trimmed = text.trim();
	if (!trimmed) return undefined;
	if (trimmed.length <= maxChars) return trimmed;
	return `${trimmed.slice(0, maxChars - 1).trimEnd()}…`;
}

export function isValidOfficeArtifactPath(
	rawPath: string | undefined,
): boolean {
	if (!rawPath) return false;
	const normalized = rawPath.trim().replace(/\\/g, "/");
	return (
		normalized.length > 0 &&
		!normalized.startsWith("/") &&
		!normalized.includes("..") &&
		!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(normalized) &&
		normalized.endsWith(".md")
	);
}

function defaultAgents(now: string): OfficeAgentState[] {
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

function isTaskActive(status: string): boolean {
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

export function deriveOfficeSession(options: {
	featureId: string;
	title: string;
	taskStatus: string;
	taskSummary?: Artifact | "unavailable";
	artifacts?: Artifact[];
	evidenceArtifacts?: Artifact[];
	now?: string;
}): OfficeSession {
	const now = options.now ?? new Date().toISOString();
	const summaryArtifact =
		options.taskSummary && options.taskSummary !== "unavailable"
			? options.taskSummary
			: undefined;
	const content = summaryArtifact?.content ?? "";
	const currentStep = content ? parseStepFromSummary(content) : undefined;
	const nextAction = content ? parseNextActionFromSummary(content) : undefined;
	const totalTokens = content
		? parseTotalTokensFromSummary(content)
		: undefined;
	const normalizedStatus = options.taskStatus.trim().toLowerCase();
	const agents = defaultAgents(now);
	const events: OfficeEvent[] = [];

	const firstArtifactPath =
		summaryArtifact?.relativePath ?? options.artifacts?.[0]?.relativePath;
	const meetingArtifact = (options.evidenceArtifacts ?? []).find((item) =>
		item.relativePath.includes(options.featureId),
	);

	const setAgent = (roleId: OfficeRoleId, patch: Partial<OfficeAgentState>) => {
		const index = agents.findIndex((a) => a.roleId === roleId);
		if (index === -1) return;
		const current = agents[index];
		const nextZone = patch.zone ?? current.zone;
		const nextState = patch.state ?? current.state;
		agents[index] = {
			...current,
			...patch,
			zone: nextZone,
			state: nextState,
		};
		if (nextState !== "idle") {
			events.push({
				id: `derived-${roleId}-${events.length + 1}`,
				timestamp: summaryArtifact?.modified ?? now,
				roleId,
				fromZone: "desk",
				toZone: nextZone,
				state: nextState,
				summary: patch.bubbleText ?? `${current.label} ${nextState}`,
			});
		}
	};

	if (isTaskCompleted(normalizedStatus)) {
		for (const { roleId } of OFFICE_ROLES) {
			setAgent(roleId, {
				zone: "desk",
				state: "completed",
				bubbleText: "Task completed",
				currentStep: currentStep ?? "Completed",
				activeArtifactPath: firstArtifactPath,
			});
		}
	} else if (normalizedStatus === "blocked") {
		setAgent("coordinator", {
			zone: "lounge",
			state: "waiting-developer",
			bubbleText: "Waiting for developer",
			detailText: nextAction ?? "Task is blocked awaiting developer input.",
			currentStep,
			activeArtifactPath: firstArtifactPath,
		});
		setAgent("tech-lead", {
			zone: "lounge",
			state: "waiting-developer",
			bubbleText: "On break until unblocked",
			currentStep,
		});
	} else if (isTaskActive(normalizedStatus)) {
		const stepLower = (currentStep ?? "").toLowerCase();
		if (stepLower.includes("meeting") || stepLower.includes("sprint")) {
			for (const roleId of [
				"project-manager",
				"tech-lead",
				"ui-ux-designer",
				"backend-developer",
				"frontend-developer",
				"security",
			] as OfficeRoleId[]) {
				setAgent(roleId, {
					zone: "meeting-room",
					state: "meeting",
					bubbleText: "In sprint meeting",
					currentStep,
					activeArtifactPath:
						meetingArtifact?.relativePath ?? firstArtifactPath,
				});
			}
		} else if (stepLower.includes("review")) {
			setAgent("tech-lead", {
				zone: "review-bay",
				state: "reviewing",
				bubbleText: "Code review",
				currentStep,
				activeArtifactPath: firstArtifactPath,
			});
			setAgent("security", {
				zone: "review-bay",
				state: "reviewing",
				bubbleText: "Security review",
				currentStep,
				activeArtifactPath: firstArtifactPath,
			});
		} else if (stepLower.includes("design")) {
			setAgent("ui-ux-designer", {
				zone: "desk",
				state: "working",
				bubbleText: "Designing UI/UX",
				currentStep,
				activeArtifactPath: firstArtifactPath,
			});
		} else if (stepLower.includes("prd")) {
			setAgent("project-manager", {
				zone: "desk",
				state: "working",
				bubbleText: "Drafting PRD",
				currentStep,
				activeArtifactPath: firstArtifactPath,
			});
		} else if (stepLower.includes("plan")) {
			setAgent("tech-lead", {
				zone: "desk",
				state: "working",
				bubbleText: "Writing architecture plan",
				currentStep,
				activeArtifactPath: firstArtifactPath,
			});
		} else {
			setAgent("coordinator", {
				zone: "desk",
				state: "working",
				bubbleText: currentStep
					? `Running: ${currentStep}`
					: "Coordinating task",
				detailText: nextAction,
				currentStep,
				activeArtifactPath: firstArtifactPath,
			});
			setAgent("backend-developer", {
				zone: "desk",
				state: "working",
				bubbleText: "Implementing backend",
				currentStep,
				activeArtifactPath: firstArtifactPath,
			});
			setAgent("frontend-developer", {
				zone: "desk",
				state: "working",
				bubbleText: "Implementing UI",
				currentStep,
				activeArtifactPath: firstArtifactPath,
			});
		}
	}

	return {
		featureId: options.featureId,
		title: options.title,
		taskStatus: options.taskStatus,
		currentStep,
		mode: "derived",
		hasSessionFile: false,
		totalTokens,
		meetingTopic: meetingArtifact ? "Sprint Meeting" : undefined,
		agents,
		events,
		updatedAt: summaryArtifact?.modified ?? now,
	};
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
		return {
			...fromRaw,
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
			zone: event.toZone,
			state: event.state,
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
