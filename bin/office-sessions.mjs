import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const FEATURE_ID_PATTERN =
	/^(?:prd|pending-research|research)-\d{8}-[a-z0-9-]+$/;
export const MAX_FEATURE_ID_LENGTH = 128;
export const MAX_OFFICE_EVENTS = 200;
export const MAX_BUBBLE_LENGTH = 80;
export const MAX_DETAIL_LENGTH = 500;
export const MAX_SUMMARY_LENGTH = 200;
const LOCK_STALE_MS = 10_000;
const LOCK_RETRY_ATTEMPTS = 40;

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

const ROLE_LABELS = {
	coordinator: "Coordinator",
	"project-manager": "PM",
	"tech-lead": "Tech Lead",
	"ui-ux-designer": "UI/UX",
	"backend-developer": "Backend Dev",
	"frontend-developer": "Frontend Dev",
	security: "Security",
};

const SECRET_PATTERNS = [
	/\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi,
	/\bBasic\s+[A-Za-z0-9+/=]{8,}/gi,
	/\b(?:sk|pk)_(?:live|test)_[A-Za-z0-9]{12,}/g,
	/\bsk-[A-Za-z0-9_-]{16,}/g,
	/\bgh[pousr]_[A-Za-z0-9]{16,}/g,
	/\bxox[baprs]-[A-Za-z0-9-]{10,}/g,
	/\bAIza[0-9A-Za-z_-]{20,}/g,
	/https?:\/\/[^/\s:@]+:[^/\s@]+@[^\s]+/gi,
	/\b(?:api[_-]?key|token|secret|password)\s*[:=]\s*["']?[^\s"']{6,}["']?/gi,
];

export function normalizeFeatureId(rawFeatureId) {
	if (typeof rawFeatureId !== "string") {
		throw new Error("Missing feature ID.");
	}
	const normalized = rawFeatureId.trim().toLowerCase();
	if (
		normalized.length > MAX_FEATURE_ID_LENGTH ||
		!FEATURE_ID_PATTERN.test(normalized)
	) {
		throw new Error(
			"Invalid feature ID. Expected lowercase prd-YYYYMMDD-slug, pending-research-YYYYMMDD-slug, or research-YYYYMMDD-slug.",
		);
	}
	return normalized;
}

export function sanitizeOfficeText(value, maxLength) {
	if (typeof value !== "string") {
		return { text: undefined, redacted: false };
	}
	// Strip ANSI escape codes, control chars, and Unicode bidi overrides
	let cleaned = value
		// biome-ignore lint/suspicious/noControlCharactersInRegex: intentional sanitization of ANSI/control chars
		.replace(/\u001b\[[0-9;]*[A-Za-z]/g, "")
		// biome-ignore lint/suspicious/noControlCharactersInRegex: intentional sanitization of control chars
		.replace(/[\u0000-\u001f\u007f-\u009f]/g, " ")
		.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "")
		.replace(/\s+/g, " ")
		.trim();

	let redacted = false;
	for (const pattern of SECRET_PATTERNS) {
		pattern.lastIndex = 0;
		if (pattern.test(cleaned)) {
			redacted = true;
			pattern.lastIndex = 0;
			cleaned = cleaned.replace(pattern, "[REDACTED]");
		}
	}

	if (cleaned.length > maxLength) {
		cleaned = `${cleaned.slice(0, maxLength - 1).trimEnd()}…`;
	}

	return { text: cleaned || undefined, redacted };
}

export function sanitizeArtifactPath(rawPath) {
	if (typeof rawPath !== "string" || !rawPath.trim()) {
		return undefined;
	}
	const trimmed = rawPath.trim().replace(/\\/g, "/");
	if (
		trimmed.startsWith("/") ||
		trimmed.includes("..") ||
		/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) ||
		!trimmed.endsWith(".md")
	) {
		return undefined;
	}
	return trimmed;
}

export function inferZoneFromState(state) {
	if (state === "meeting") return "meeting-room";
	if (state === "reviewing") return "review-bay";
	if (
		state === "waiting-developer" ||
		state === "rate-limited" ||
		state === "token-exhausted"
	) {
		return "lounge";
	}
	return "desk";
}

function ensureSafeDirectory(dirPath, rootRealPath) {
	if (fs.existsSync(dirPath)) {
		const stat = fs.lstatSync(dirPath);
		if (stat.isSymbolicLink() || !stat.isDirectory()) {
			throw new Error(`Unsafe office directory: ${dirPath}`);
		}
	} else {
		fs.mkdirSync(dirPath, { mode: 0o755 });
	}
	const real = fs.realpathSync(dirPath);
	if (real !== rootRealPath && !real.startsWith(`${rootRealPath}${path.sep}`)) {
		throw new Error(`Directory escapes workspace root: ${dirPath}`);
	}
	return real;
}

function resolveSessionsDir(workspaceRoot) {
	const rootReal = fs.realpathSync(workspaceRoot);
	const agentDir = path.join(rootReal, ".agent-workflows");
	ensureSafeDirectory(agentDir, rootReal);
	const sessionsDir = path.join(agentDir, "office-sessions");
	return ensureSafeDirectory(sessionsDir, rootReal);
}

function acquireLock(lockPath) {
	for (let attempt = 0; attempt < LOCK_RETRY_ATTEMPTS; attempt += 1) {
		try {
			const fd = fs.openSync(
				lockPath,
				fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_WRONLY,
				0o600,
			);
			fs.writeFileSync(fd, `${process.pid}\n`);
			fs.closeSync(fd);
			return () => {
				try {
					fs.unlinkSync(lockPath);
				} catch {
					// ignore cleanup errors
				}
			};
		} catch (error) {
			if (error && error.code === "EEXIST") {
				try {
					const stat = fs.lstatSync(lockPath);
					if (Date.now() - stat.mtimeMs > LOCK_STALE_MS) {
						fs.unlinkSync(lockPath);
						continue;
					}
				} catch {
					continue;
				}
				const waitUntil = Date.now() + 25;
				while (Date.now() < waitUntil) {
					// short synchronous backoff
				}
				continue;
			}
			throw error;
		}
	}
	throw new Error(`Timed out waiting for office session lock: ${lockPath}`);
}

function readExistingSession(filePath) {
	if (!fs.existsSync(filePath)) return null;
	const stat = fs.lstatSync(filePath);
	if (stat.isSymbolicLink() || !stat.isFile()) {
		throw new Error(`Unsafe session file: ${filePath}`);
	}
	const fd = fs.openSync(
		filePath,
		fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW,
	);
	try {
		const raw = fs.readFileSync(fd, "utf8");
		return JSON.parse(raw);
	} catch {
		return null;
	} finally {
		fs.closeSync(fd);
	}
}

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
		"Usage: workflows office set <feature-id> --role <role> --state <state> [--zone <zone>] [--bubble <text>] [--detail <text>] [--step <step>] [--model <model>] [--artifact <path>] [--tokens <n>] [--retry-after <sec>] | workflows office clear <feature-id>",
	);
}
