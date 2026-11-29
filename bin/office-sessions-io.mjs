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
	/\bAKIA[0-9A-Z]{16}\b/g,
	/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g,
	/-----BEGIN [A-Z ]*PRIVATE KEY-----/g,
	/\b(?:npm_[A-Za-z0-9]{20,}|glpat-[A-Za-z0-9_-]{16,})/g,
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

	let truncated = false;
	if (cleaned.length > maxLength) {
		truncated = true;
		cleaned = `${cleaned.slice(0, maxLength - 1).trimEnd()}…`;
	}

	return { text: cleaned || undefined, redacted, truncated };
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

export function resolveSessionsDir(workspaceRoot) {
	const rootReal = fs.realpathSync(workspaceRoot);
	const agentDir = path.join(rootReal, ".agent-workflows");
	ensureSafeDirectory(agentDir, rootReal);
	const sessionsDir = path.join(agentDir, "office-sessions");
	return ensureSafeDirectory(sessionsDir, rootReal);
}

export function acquireLock(lockPath) {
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

export function readExistingSession(filePath) {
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
