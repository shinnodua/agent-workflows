import type {
	OfficeMessage,
	OfficeMessageContext,
	OfficeMessageKind,
	OfficeMessageOrigin,
	OfficeRoleId,
} from "../../../types";
import { normalizeRoleId, splitMarkdownRow } from "./officeSessionHistory";
import {
	isValidOfficeArtifactPath,
	sanitizeReadText,
	stripMarkdownLinksToPlainText,
} from "./officeSessionSanitize";

export const MAX_MESSAGE_CHARS = 1000;
export const MAX_MESSAGES_PER_ROLE = 50;
const MAX_RAW_INPUT_CHARS = MAX_MESSAGE_CHARS * 4;
const MAX_RAW_MESSAGES = 100;

const VALID_ROLES = new Set<string>([
	"coordinator",
	"project-manager",
	"tech-lead",
	"ui-ux-designer",
	"backend-developer",
	"frontend-developer",
	"security",
]);
const VALID_CONTEXTS = new Set<string>(["meeting", "review", "other"]);
const VALID_KINDS = new Set<string>([
	"contribution",
	"note",
	"finding",
	"verdict",
	"reported",
]);

function cleanMessageText(raw: string | undefined): {
	text: string | undefined;
	truncated: boolean;
	redacted: boolean;
} {
	if (typeof raw !== "string") {
		return { text: undefined, truncated: false, redacted: false };
	}
	// Bound the input before any regex so hostile payloads stay cheap.
	const bounded = raw.slice(0, MAX_RAW_INPUT_CHARS);
	const sanitized = sanitizeReadText(stripMarkdownLinksToPlainText(bounded));
	const text = sanitized.text;
	if (!text) return { text: undefined, truncated: false, redacted: false };
	if (text.length <= MAX_MESSAGE_CHARS) {
		return {
			text,
			truncated: raw.length > MAX_RAW_INPUT_CHARS,
			redacted: sanitized.redacted,
		};
	}
	return {
		text: `${text.slice(0, MAX_MESSAGE_CHARS - 1).trimEnd()}…`,
		truncated: true,
		redacted: sanitized.redacted,
	};
}

/**
 * Parses every attributable row of a meeting log into per-role messages.
 * Unlike `parseMeetingDialogue`, all rows are kept (not only the first).
 */
export function parseMeetingMessages(
	content: string,
	sourcePath: string | undefined,
): OfficeMessage[] {
	const messages: OfficeMessage[] = [];
	let section: "design" | "security" | "roster" | null = null;
	const counters = new Map<string, number>();

	const push = (
		roleId: OfficeRoleId,
		kind: OfficeMessageKind,
		rawText: string | undefined,
	) => {
		const count = (counters.get(roleId) ?? 0) + 1;
		if (count > MAX_MESSAGES_PER_ROLE) return;
		const cleaned = cleanMessageText(rawText);
		if (!cleaned.text) return;
		counters.set(roleId, count);
		messages.push({
			id: `meeting-${roleId}-${count}`,
			roleId,
			context: "meeting",
			kind,
			origin: "source",
			text: cleaned.text,
			sourcePath: isValidOfficeArtifactPath(sourcePath)
				? sourcePath
				: undefined,
			truncated: cleaned.truncated || undefined,
			redacted: cleaned.redacted || undefined,
		});
	};

	for (const line of content.split(/\r?\n/)) {
		const trimmed = line.trim();
		if (/^##\s+Design Review\b/i.test(trimmed)) {
			section = "design";
			continue;
		}
		if (/^##\s+Security Review\b/i.test(trimmed)) {
			section = "security";
			continue;
		}
		if (/^##\s+Agent Roster\b/i.test(trimmed)) {
			section = "roster";
			continue;
		}
		if (/^##\s+/.test(trimmed)) {
			section = null;
			continue;
		}
		if (!section) continue;

		const cells = splitMarkdownRow(trimmed);
		if (!cells || cells.length < 3) continue;
		if (/^(agent|finding)$/i.test(cells[0])) continue;

		if (section === "design") {
			const roleId = normalizeRoleId(cells[0]);
			if (roleId) push(roleId, "contribution", cells[2]);
		} else if (section === "roster") {
			const roleId = normalizeRoleId(cells[0]);
			if (roleId) push(roleId, "note", cells[3] ?? cells[2]);
		} else {
			push("security", "finding", cells[0]);
		}
	}
	return messages;
}

export function placeholderMessage(
	roleId: OfficeRoleId,
	text: string,
): OfficeMessage {
	return {
		id: `placeholder-${roleId}`,
		roleId,
		context: "meeting",
		kind: "contribution",
		origin: "placeholder",
		text,
	};
}

/** Validates and sanitizes messages read from an untrusted session file. */
export function sanitizeOfficeMessages(
	raw: unknown,
	roleId: OfficeRoleId,
): OfficeMessage[] {
	if (!Array.isArray(raw)) return [];
	const result: OfficeMessage[] = [];
	for (const item of (raw as Array<Partial<OfficeMessage> | null>).slice(
		-MAX_RAW_MESSAGES,
	)) {
		if (!item || typeof item !== "object") continue;
		if (item.roleId !== roleId || !VALID_ROLES.has(item.roleId)) continue;
		if (!VALID_CONTEXTS.has(item.context as string)) continue;
		if (!VALID_KINDS.has(item.kind as string)) continue;
		// Session files can only report their own messages: they can never claim
		// "source" text or forge derive-only "placeholder" labels.
		const origin: OfficeMessageOrigin = "reported";
		const cleaned = cleanMessageText(item.text);
		if (!cleaned.text) continue;
		const timestamp =
			typeof item.timestamp === "string" &&
			Number.isFinite(Date.parse(item.timestamp))
				? item.timestamp
				: undefined;
		result.push({
			id:
				typeof item.id === "string"
					? item.id.slice(0, 80)
					: `raw-${result.length}`,
			roleId,
			context: item.context as OfficeMessageContext,
			kind: item.kind as OfficeMessageKind,
			origin,
			text: cleaned.text,
			timestamp,
			sourcePath: isValidOfficeArtifactPath(item.sourcePath)
				? item.sourcePath
				: undefined,
			truncated: cleaned.truncated || item.truncated === true || undefined,
			redacted: cleaned.redacted || item.redacted === true || undefined,
		});
	}
	return result.slice(-MAX_MESSAGES_PER_ROLE);
}

/** Keeps messages visible at a replay time: undated source messages stay. */
export function messagesUpTo(
	messages: OfficeMessage[] | undefined,
	untilIso: string,
): OfficeMessage[] | undefined {
	if (!messages) return undefined;
	const until = Date.parse(untilIso);
	if (!Number.isFinite(until)) return messages;
	return messages.filter((m) => {
		if (!m.timestamp) return true;
		const t = Date.parse(m.timestamp);
		return !Number.isFinite(t) || t <= until;
	});
}
