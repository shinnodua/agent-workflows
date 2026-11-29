import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { StringDecoder } from "node:string_decoder";

const uuidPattern =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const modelPattern = /^[a-z0-9][a-z0-9 ._:/-]{0,119}$/i;
const MAX_TRANSCRIPT_BYTES = 64 * 1024 * 1024;
const MAX_LINE_BYTES = 2 * 1024 * 1024;
const CHUNK_BYTES = 64 * 1024;

export function claudeProjectsDirectory() {
	return path.join(
		process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude"),
		"projects",
	);
}

export function claudeThreadAlias(sessionId) {
	return createHash("sha256")
		.update(`workflow-claude-usage:${sessionId.toLowerCase()}`)
		.digest("hex");
}

function isRegularDirectory(targetPath) {
	try {
		const stat = fs.lstatSync(targetPath);
		return stat.isDirectory() && !stat.isSymbolicLink();
	} catch {
		return false;
	}
}

export function findClaudeSessionFile(
	sessionId,
	projectsRoot = claudeProjectsDirectory(),
) {
	if (typeof sessionId !== "string") return null;
	const trimmed = sessionId.trim().toLowerCase();
	if (!uuidPattern.test(trimmed)) return null;

	const resolvedRoot = path.resolve(projectsRoot);
	if (!isRegularDirectory(resolvedRoot)) return null;

	const targetName = `${trimmed}.jsonl`;
	const candidates = [];
	for (const entry of fs.readdirSync(resolvedRoot, { withFileTypes: true })) {
		if (!entry.isDirectory() || entry.isSymbolicLink()) continue;
		const projectDir = path.join(resolvedRoot, entry.name);
		if (!isRegularDirectory(projectDir)) continue;
		const candidate = path.resolve(projectDir, targetName);
		if (!candidate.startsWith(`${resolvedRoot}${path.sep}`)) continue;
		try {
			const stat = fs.lstatSync(candidate);
			if (stat.isFile() && !stat.isSymbolicLink()) {
				candidates.push(candidate);
			}
		} catch {
			// Ignore missing session files in unrelated project folders.
		}
	}
	return candidates.length === 1 ? candidates[0] : null;
}

function parseLine(line) {
	if (!line || Buffer.byteLength(line, "utf8") > MAX_LINE_BYTES) {
		return undefined;
	}
	try {
		return JSON.parse(line);
	} catch {
		return undefined;
	}
}

function isNonNegativeInt(value) {
	return Number.isSafeInteger(value) && value >= 0;
}

export function sumClaudeTranscriptFd(fd, fileSize, threadAlias) {
	if (!Number.isSafeInteger(fileSize) || fileSize <= 0) return null;
	if (fileSize > MAX_TRANSCRIPT_BYTES) return null;

	const buffer = Buffer.alloc(CHUNK_BYTES);
	const decoder = new StringDecoder("utf8");
	let position = 0;
	let carry = "";
	const byMessage = new Map();
	let anonymousIndex = 0;
	let latestAsOf = "";
	let latestModel;

	const processLine = (rawLine) => {
		const entry = parseLine(rawLine);
		const usage = entry?.message?.usage;
		if (
			(entry?.type !== "assistant" && entry?.message?.role !== "assistant") ||
			!usage ||
			!Number.isFinite(Date.parse(entry?.timestamp))
		) {
			return;
		}
		const baseInput = usage.input_tokens ?? 0;
		const cacheRead = usage.cache_read_input_tokens ?? 0;
		const cacheCreate = usage.cache_creation_input_tokens ?? 0;
		const output = usage.output_tokens ?? 0;
		if (
			!isNonNegativeInt(baseInput) ||
			!isNonNegativeInt(cacheRead) ||
			!isNonNegativeInt(cacheCreate) ||
			!isNonNegativeInt(output)
		) {
			return;
		}
		const input = baseInput + cacheRead + cacheCreate;
		if (!isNonNegativeInt(input) || !isNonNegativeInt(input + output)) return;

		const messageKey =
			typeof entry.message?.id === "string" && entry.message.id
				? `id:${entry.message.id}`
				: `anon:${anonymousIndex++}`;
		byMessage.set(messageKey, { input, output });

		const iso = new Date(entry.timestamp).toISOString();
		if (!latestAsOf || iso > latestAsOf) {
			latestAsOf = iso;
			const model = entry.message?.model;
			if (typeof model === "string" && modelPattern.test(model)) {
				latestModel = model;
			}
		}
	};

	while (position < fileSize) {
		const toRead = Math.min(CHUNK_BYTES, fileSize - position);
		const bytesRead = fs.readSync(fd, buffer, 0, toRead, position);
		if (bytesRead <= 0) break;
		position += bytesRead;

		const text = carry + decoder.write(buffer.subarray(0, bytesRead));
		const lines = text.split("\n");
		carry = lines.pop() ?? "";
		for (const line of lines) {
			processLine(line);
		}
		if (Buffer.byteLength(carry, "utf8") > MAX_LINE_BYTES) {
			carry = "";
		}
	}
	const tail = carry + decoder.end();
	if (tail) processLine(tail);
	if (byMessage.size === 0 || !latestAsOf) return null;

	let inputTokens = 0;
	let outputTokens = 0;
	for (const item of byMessage.values()) {
		inputTokens += item.input;
		outputTokens += item.output;
	}
	if (!isNonNegativeInt(inputTokens + outputTokens)) return null;

	return {
		runtime: "claude",
		threadAlias,
		asOf: latestAsOf,
		...(latestModel ? { model: latestModel } : {}),
		total: {
			inputTokens,
			outputTokens,
			totalTokens: inputTokens + outputTokens,
		},
	};
}

export function readClaudeSnapshot(
	sessionId = process.env.CLAUDE_SESSION_ID,
	projectsRoot = claudeProjectsDirectory(),
) {
	const sessionPath = findClaudeSessionFile(sessionId, projectsRoot);
	if (!sessionPath) return null;

	let fd;
	try {
		fd = fs.openSync(
			sessionPath,
			fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK,
		);
		const stat = fs.fstatSync(fd);
		if (!stat.isFile()) return null;
		return sumClaudeTranscriptFd(
			fd,
			stat.size,
			claudeThreadAlias(sessionId.trim()),
		);
	} catch {
		return null;
	} finally {
		if (fd !== undefined) fs.closeSync(fd);
	}
}
