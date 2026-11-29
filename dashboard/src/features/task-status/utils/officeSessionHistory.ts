import type { Artifact, OfficeRoleId } from "../../../types";
import {
	MAX_PREVIEW_SUMMARY_CHARS,
	sanitizeReadText,
	stripMarkdownLinksToPlainText,
	truncateBubbleText,
} from "./officeSessionSanitize";

export type ParsedWorkflowStep = {
	step: string;
	status: string;
	outcome?: string;
	redacted: boolean;
};

export type MeetingDialogueMap = Partial<Record<OfficeRoleId, string>>;

const ROLE_ALIAS_MAP: Array<[RegExp, OfficeRoleId]> = [
	[/coordinator/i, "coordinator"],
	[/project-manager|\bpm\b/i, "project-manager"],
	[/tech-lead|\btl\b/i, "tech-lead"],
	[/ui-ux-designer|\bui\/ux\b|\bux\b/i, "ui-ux-designer"],
	[/backend-developer|\bbackend\b|\bbe\b/i, "backend-developer"],
	[/frontend-developer|\bfrontend\b|\bfe\b/i, "frontend-developer"],
	[/security|\bsec\b/i, "security"],
];

export const DEFAULT_MEETING_DIALOGUE: Record<OfficeRoleId, string> = {
	coordinator: "Kicking off Sprint Meeting: reviewing PRD & Design.",
	"project-manager": "Confirmed user stories, scope, and acceptance criteria.",
	"tech-lead": "Aligned on architecture, contracts, and edge cases.",
	"ui-ux-designer": "Verified UI/UX flows, layout, and accessibility.",
	"backend-developer": "Checked API compatibility, data flow, and performance.",
	"frontend-developer": "Reviewed React state, hooks, and design-system reuse.",
	security: "Assessed sanitization, path validation, and threat boundaries.",
};

function cleanMarkdownCell(raw: string): {
	text: string | undefined;
	redacted: boolean;
} {
	const plain = stripMarkdownLinksToPlainText(raw);
	const sanitized = sanitizeReadText(plain);
	const bounded = truncateBubbleText(sanitized.text, MAX_PREVIEW_SUMMARY_CHARS);
	return { text: bounded, redacted: sanitized.redacted };
}

export function normalizeRoleId(rawCell: string): OfficeRoleId | null {
	for (const [pattern, roleId] of ROLE_ALIAS_MAP) {
		if (pattern.test(rawCell)) return roleId;
	}
	return null;
}

export function splitMarkdownRow(line: string): string[] | null {
	const trimmed = line.trim();
	if (!trimmed.startsWith("|") || !trimmed.endsWith("|")) return null;
	const cells = trimmed
		.slice(1, -1)
		.split("|")
		.map((c) => c.trim());
	if (cells.every((c) => /^:?-{2,}:?$/.test(c))) return null;
	return cells;
}

export function findMeetingArtifact(
	evidenceArtifacts: Artifact[],
	featureId: string,
): Artifact | undefined {
	const normalizedId = featureId.trim().toLowerCase();
	return evidenceArtifacts.find((item) => {
		const rel = item.relativePath.trim().replace(/\\/g, "/").toLowerCase();
		if (!rel.startsWith("meeting-logs/")) return false;
		const fileName = rel.slice("meeting-logs/".length);
		return (
			fileName === `${normalizedId}.md` ||
			fileName.startsWith(`${normalizedId}-sprint-meeting`)
		);
	});
}

export function parseWorkflowSteps(content: string): ParsedWorkflowStep[] {
	const lines = content.split(/\r?\n/);
	const steps: ParsedWorkflowStep[] = [];
	let inSection = false;

	for (const line of lines) {
		const trimmed = line.trim();
		if (/^##\s+Workflow steps\b/i.test(trimmed)) {
			inSection = true;
			continue;
		}
		if (inSection && /^##\s+/.test(trimmed)) {
			break;
		}
		if (!inSection) continue;

		const cells = splitMarkdownRow(trimmed);
		if (!cells || cells.length < 2) continue;
		if (/^step$/i.test(cells[0]) && /^status$/i.test(cells[1])) continue;

		const stepClean = cleanMarkdownCell(cells[0]);
		const statusClean = cleanMarkdownCell(cells[1]);
		if (!stepClean.text || !statusClean.text) continue;
		const statusLower = statusClean.text.toLowerCase();
		if (statusLower === "pending" || statusLower === "skipped") continue;

		const outcomeClean = cells[2]
			? cleanMarkdownCell(cells[2])
			: { text: undefined, redacted: false };

		steps.push({
			step: stepClean.text,
			status: statusClean.text,
			outcome: outcomeClean.text,
			redacted:
				stepClean.redacted || statusClean.redacted || outcomeClean.redacted,
		});
	}

	return steps;
}

export function parseMeetingDialogue(content: string): {
	dialogue: MeetingDialogueMap;
	redacted: boolean;
} {
	const lines = content.split(/\r?\n/);
	const dialogue: MeetingDialogueMap = {};
	let redacted = false;
	let section: "design" | "security" | "roster" | null = null;

	for (const line of lines) {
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
			if (!roleId) continue;
			const contribution = cleanMarkdownCell(cells[2]);
			if (contribution.redacted) redacted = true;
			if (contribution.text && !dialogue[roleId]) {
				dialogue[roleId] = contribution.text;
			}
		} else if (section === "roster") {
			const roleId = normalizeRoleId(cells[0]);
			if (!roleId) continue;
			const note = cleanMarkdownCell(cells[3] ?? cells[2]);
			if (note.redacted) redacted = true;
			if (note.text && !dialogue[roleId]) {
				dialogue[roleId] = note.text;
			}
		} else if (section === "security") {
			const finding = cleanMarkdownCell(cells[0]);
			if (finding.redacted) redacted = true;
			if (finding.text && !dialogue.security) {
				dialogue.security = `Security check: ${finding.text}`;
			}
		}
	}

	return { dialogue, redacted };
}
