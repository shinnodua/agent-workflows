import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
	acquireLock,
	inferZoneFromState,
	MAX_BUBBLE_LENGTH,
	MAX_DETAIL_LENGTH,
	MAX_OFFICE_EVENTS,
	MAX_SUMMARY_LENGTH,
	normalizeFeatureId,
	readExistingSession,
	resolveSessionsDir,
	sanitizeArtifactPath,
	sanitizeOfficeText,
} from "./office-sessions-io.mjs";

export {
	FEATURE_ID_PATTERN,
	inferZoneFromState,
	MAX_BUBBLE_LENGTH,
	MAX_DETAIL_LENGTH,
	MAX_FEATURE_ID_LENGTH,
	MAX_OFFICE_EVENTS,
	MAX_SUMMARY_LENGTH,
	normalizeFeatureId,
	sanitizeArtifactPath,
	sanitizeOfficeText,
} from "./office-sessions-io.mjs";

export const OFFICE_ROLES = [
	"coordinator",
	"project-manager",
	"tech-lead",
	"ui-ux-designer",
	"backend-developer",
	"frontend-developer",
	"security",
];

export const OFFICE_STATES = [
	"working",
	"thinking",
	"meeting",
	"reviewing",
	"waiting-developer",
	"rate-limited",
	"token-exhausted",
	"completed",
	"idle",
];

export const OFFICE_ZONES = ["desk", "meeting-room", "lounge", "review-bay"];
export const OFFICE_MESSAGE_CONTEXTS = ["meeting", "review", "other"];
export const MAX_MESSAGES_PER_ROLE = 50;
const MAX_MESSAGE_LENGTH = 500;

const ROLE_LABELS = {
	coordinator: "Coordinator",
	"project-manager": "PM",
	"tech-lead": "Tech Lead",
	"ui-ux-designer": "UI/UX",
	"backend-developer": "Backend Dev",
	"frontend-developer": "Frontend Dev",
	security: "Security",
};

function parseFlags(args) {
	const flags = {};
	const positional = [];
	for (let i = 0; i < args.length; i += 1) {
		const token = args[i];
		if (token.startsWith("--")) {
			const key = token.slice(2);
			const next = args[i + 1];
			if (next === undefined || next.startsWith("--")) {
				flags[key] = true;
			} else {
				flags[key] = next;
				i += 1;
			}
		} else {
			positional.push(token);
		}
	}
	return { positional, flags };
}

export function setOfficeAgentState(workspaceRoot, options) {
	const featureId = normalizeFeatureId(options.featureId);
	if (!OFFICE_ROLES.includes(options.role)) {
		throw new Error(
			`Invalid --role "${options.role}". Expected one of: ${OFFICE_ROLES.join(", ")}`,
		);
	}
	if (!OFFICE_STATES.includes(options.state)) {
		throw new Error(
			`Invalid --state "${options.state}". Expected one of: ${OFFICE_STATES.join(", ")}`,
		);
	}
	const zone = options.zone ?? inferZoneFromState(options.state);
	if (!OFFICE_ZONES.includes(zone)) {
		throw new Error(
			`Invalid --zone "${zone}". Expected one of: ${OFFICE_ZONES.join(", ")}`,
		);
	}
	const messageContext =
		options.context ??
		(options.state === "meeting"
			? "meeting"
			: options.state === "reviewing"
				? "review"
				: "other");
	if (!OFFICE_MESSAGE_CONTEXTS.includes(messageContext)) {
		throw new Error(
			`Invalid --context "${messageContext}". Expected one of: ${OFFICE_MESSAGE_CONTEXTS.join(", ")}`,
		);
	}

	const sessionsDir = resolveSessionsDir(workspaceRoot);
	const sessionFile = path.join(sessionsDir, `${featureId}.json`);
	const lockFile = path.join(sessionsDir, `${featureId}.lock`);
	const release = acquireLock(lockFile);

	try {
		const now = new Date().toISOString();
		const existing = readExistingSession(sessionFile);
		const baseAgents = Array.isArray(existing?.agents)
			? existing.agents
			: OFFICE_ROLES.map((roleId) => ({
					roleId,
					label: ROLE_LABELS[roleId],
					zone: "desk",
					state: "idle",
					updatedAt: now,
				}));

		const bubble = sanitizeOfficeText(options.bubble, MAX_BUBBLE_LENGTH);
		const detail = sanitizeOfficeText(options.detail, MAX_DETAIL_LENGTH);
		const step = sanitizeOfficeText(options.step, 120);
		const model = sanitizeOfficeText(options.model, 80);
		const title = sanitizeOfficeText(options.title, 160);
		const taskStatus = sanitizeOfficeText(options.taskStatus, 60);
		const meetingTopic = sanitizeOfficeText(options.meetingTopic, 120);
		const artifactPath = sanitizeArtifactPath(options.artifact);
		const wasRedacted = Boolean(
			bubble.redacted || detail.redacted || step.redacted,
		);

		const prevAgent = baseAgents.find((a) => a.roleId === options.role);
		const fromZone = prevAgent?.zone;

		const updatedAgent = {
			...(prevAgent ?? {}),
			roleId: options.role,
			label: ROLE_LABELS[options.role],
			zone,
			state: options.state,
			updatedAt: now,
		};

		if (bubble.text !== undefined) updatedAgent.bubbleText = bubble.text;
		if (detail.text !== undefined) updatedAgent.detailText = detail.text;
		if (step.text !== undefined) updatedAgent.currentStep = step.text;
		if (model.text !== undefined) updatedAgent.model = model.text;
		if (artifactPath !== undefined)
			updatedAgent.activeArtifactPath = artifactPath;
		if (wasRedacted) updatedAgent.redacted = true;
		const messageText = sanitizeOfficeText(
			options.detail ?? options.bubble,
			MAX_MESSAGE_LENGTH,
		);
		const recordMessage =
			messageText.text !== undefined &&
			(options.detail !== undefined || options.context !== undefined);
		if (recordMessage) {
			const prevMessages = Array.isArray(prevAgent?.messages)
				? prevAgent.messages
				: [];
			const last = prevMessages[prevMessages.length - 1];
			const isDuplicate =
				last?.text === messageText.text && last?.context === messageContext;
			if (!isDuplicate) {
				updatedAgent.messages = [
					...prevMessages,
					{
						id: randomUUID(),
						roleId: options.role,
						context: messageContext,
						kind: "reported",
						origin: "reported",
						text: messageText.text,
						timestamp: now,
						...(artifactPath !== undefined ? { sourcePath: artifactPath } : {}),
						...(messageText.redacted ? { redacted: true } : {}),
						...(messageText.truncated ? { truncated: true } : {}),
					},
				].slice(-MAX_MESSAGES_PER_ROLE);
			}
			if (messageText.redacted) updatedAgent.redacted = true;
		}
		if (options.retryAfter !== undefined) {
			const parsedRetry = Number(options.retryAfter);
			if (Number.isFinite(parsedRetry) && parsedRetry >= 0) {
				updatedAgent.retryAfterSec = Math.round(parsedRetry);
			}
		} else if (options.state !== "rate-limited") {
			delete updatedAgent.retryAfterSec;
		}
		if (options.tokens !== undefined) {
			const parsedTokens = Number(options.tokens);
			if (Number.isFinite(parsedTokens) && parsedTokens >= 0) {
				updatedAgent.tokenUsage = Math.round(parsedTokens);
			}
		}

		const nextAgents = baseAgents.some((a) => a.roleId === options.role)
			? baseAgents.map((a) => (a.roleId === options.role ? updatedAgent : a))
			: [...baseAgents, updatedAgent];

		const eventSummary = sanitizeOfficeText(
			bubble.text ?? `${ROLE_LABELS[options.role]} ${options.state} (${zone})`,
			MAX_SUMMARY_LENGTH,
		).text;

		const existingEvents = Array.isArray(existing?.events)
			? existing.events
			: [];
		const nextEvents = [
			...existingEvents,
			{
				id: randomUUID(),
				timestamp: now,
				roleId: options.role,
				fromZone,
				toZone: zone,
				state: options.state,
				summary: eventSummary,
			},
		].slice(-MAX_OFFICE_EVENTS);

		const nextSession = {
			featureId,
			title: title.text ?? existing?.title ?? featureId,
			taskStatus:
				taskStatus.text ??
				existing?.taskStatus ??
				(options.state === "completed" ? "complete" : "in-progress"),
			currentStep: step.text ?? existing?.currentStep,
			meetingTopic: meetingTopic.text ?? existing?.meetingTopic,
			openQuestionsCount:
				options.openQuestions !== undefined
					? Math.max(0, Math.round(Number(options.openQuestions) || 0))
					: existing?.openQuestionsCount,
			agents: nextAgents,
			events: nextEvents,
			updatedAt: now,
		};

		const tmpFile = path.join(
			sessionsDir,
			`.${featureId}.${process.pid}.${randomUUID()}.tmp`,
		);
		fs.writeFileSync(tmpFile, `${JSON.stringify(nextSession, null, 2)}\n`, {
			mode: 0o644,
		});
		fs.renameSync(tmpFile, sessionFile);
		return nextSession;
	} finally {
		release();
	}
}

export function clearOfficeSession(workspaceRoot, rawFeatureId) {
	const featureId = normalizeFeatureId(rawFeatureId);
	const sessionsDir = resolveSessionsDir(workspaceRoot);
	const sessionFile = path.join(sessionsDir, `${featureId}.json`);
	if (!fs.existsSync(sessionFile)) {
		return { cleared: true, existed: false, featureId };
	}
	const stat = fs.lstatSync(sessionFile);
	if (stat.isSymbolicLink() || !stat.isFile()) {
		throw new Error(`Unsafe session file: ${sessionFile}`);
	}
	fs.unlinkSync(sessionFile);
	return { cleared: true, existed: true, featureId };
}

export function officeCommand(workspaceRoot, args) {
	const [subcommand, ...rest] = args;
	const { positional, flags } = parseFlags(rest);

	if (subcommand === "set") {
		const featureId = positional[0];
		return setOfficeAgentState(workspaceRoot, {
			featureId,
			role: flags.role,
			state: flags.state,
			zone: flags.zone,
			bubble: flags.bubble,
			detail: flags.detail,
			context: flags.context,
			step: flags.step,
			model: flags.model,
			artifact: flags.artifact,
			tokens: flags.tokens,
			retryAfter: flags["retry-after"],
			title: flags.title,
			taskStatus: flags["task-status"],
			meetingTopic: flags["meeting-topic"],
			openQuestions: flags["open-questions"],
		});
	}

	if (subcommand === "clear") {
		return clearOfficeSession(workspaceRoot, positional[0]);
	}

	throw new Error(
		"Usage: workflows office set <feature-id> --role <role> --state <state> [--zone <zone>] [--bubble <text>] [--detail <text>] [--context <meeting|review|other>] [--step <step>] [--model <model>] [--artifact <path>] [--tokens <n>] [--retry-after <sec>] | workflows office clear <feature-id>",
	);
}
