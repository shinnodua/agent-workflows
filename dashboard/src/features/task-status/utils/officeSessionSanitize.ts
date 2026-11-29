export const MAX_RENDERED_BUBBLE_CHARS = 36;
export const MAX_ACTIVE_BUBBLE_CHARS = 110;
export const MAX_PREVIEW_SUMMARY_CHARS = 240;

const READ_SECRET_PATTERNS = [
	/\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi,
	/\bBasic\s+[A-Za-z0-9+/=]{8,}/gi,
	/\b(?:sk|pk)_(?:live|test)_[A-Za-z0-9]{12,}/g,
	/\bsk-[A-Za-z0-9_-]{16,}/g,
	/\bgh[pousr]_[A-Za-z0-9]{16,}/g,
	/\bxox[baprs]-[A-Za-z0-9-]{10,}/g,
	/\bAIza[0-9A-Za-z_-]{20,}/g,
	/https?:\/\/[^/\s:@]+:[^/\s@]+@[^\s]+/gi,
	/\b(?:api[_-]?key|token|secret|password)\s*[:=]\s*["']?[^\s"']{6,}["']?/gi,
	/\bAKIA[0-9A-Z]{16}\b/g,
	/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g,
	/-----BEGIN [A-Z ]*PRIVATE KEY-----/g,
	/\b(?:npm_[A-Za-z0-9]{20,}|glpat-[A-Za-z0-9_-]{16,})/g,
];

export function sanitizeReadText(value: string | undefined): {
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

export function stripMarkdownLinksToPlainText(value: string): string {
	return value
		.replace(/\[([^\]]{1,200})\]\([^)]{1,500}\)/g, "$1")
		.replace(/`([^`]+)`/g, "$1")
		.trim();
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
