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

export function antigravityBrainDirectory() {
	return path.join(
		process.env.ANTIGRAVITY_HOME ||
			path.join(os.homedir(), ".gemini", "antigravity"),
		"brain",
	);
}

export function antigravityThreadAlias(conversationId) {
	return createHash("sha256")
		.update(`workflow-antigravity-usage:${conversationId.toLowerCase()}`)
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

export function resolveAntigravityTranscriptPath(
	conversationId,
	brainRoot = antigravityBrainDirectory(),
) {
	if (typeof conversationId !== "string") return null;
	const trimmed = conversationId.trim();
	if (!uuidPattern.test(trimmed)) return null;

	const resolvedRoot = path.resolve(brainRoot);
	if (!isRegularDirectory(resolvedRoot)) return null;

	const segments = [trimmed, ".system_generated", "logs"];
	let current = resolvedRoot;
	for (const segment of segments) {
		current = path.join(current, segment);
		if (!isRegularDirectory(current)) return null;
	}

	const transcriptPath = path.resolve(current, "transcript.jsonl");
	if (!transcriptPath.startsWith(`${resolvedRoot}${path.sep}`)) return null;
	return transcriptPath;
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

export function sumAntigravityTranscriptFd(fd, fileSize, threadAlias) {
	if (!Number.isSafeInteger(fileSize) || fileSize <= 0) return null;
	if (fileSize > MAX_TRANSCRIPT_BYTES) return null;

	const buffer = Buffer.alloc(CHUNK_BYTES);
	const decoder = new StringDecoder("utf8");
	let position = 0;
	let carry = "";
	let inputTokens = 0;
	let outputTokens = 0;
	let cacheReadTokens = 0;
	let turns = 0;
	let latestAsOf = "";
	let latestModel;

	const processLine = (rawLine) => {
		const entry = parseLine(rawLine);
		if (entry?.type !== "PLANNER_RESPONSE" || entry?.status !== "DONE") return;
		const cacheRead = entry.cache_read_tokens ?? 0;
		if (
			!isNonNegativeInt(entry.input_tokens) ||
			!isNonNegativeInt(entry.output_tokens) ||
			!isNonNegativeInt(cacheRead) ||
			!Number.isFinite(Date.parse(entry.created_at))
		) {
			return;
		}
		const nextInput = inputTokens + entry.input_tokens;
		const nextOutput = outputTokens + entry.output_tokens;
		const nextCache = cacheReadTokens + cacheRead;
		if (
			!isNonNegativeInt(nextInput) ||
			!isNonNegativeInt(nextOutput) ||
			!isNonNegativeInt(nextInput + nextOutput) ||
			!isNonNegativeInt(nextCache)
		) {
			return;
		}
		inputTokens = nextInput;
		outputTokens = nextOutput;
		cacheReadTokens = nextCache;
		turns += 1;
		const iso = new Date(entry.created_at).toISOString();
		if (!latestAsOf || iso > latestAsOf) {
			latestAsOf = iso;
			if (typeof entry.model === "string" && modelPattern.test(entry.model)) {
				latestModel = entry.model;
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
	if (turns === 0 || !latestAsOf) return null;

	return {
		runtime: "antigravity",
		threadAlias,
		asOf: latestAsOf,
		...(latestModel ? { model: latestModel } : {}),
		total: {
			inputTokens,
			outputTokens,
			totalTokens: inputTokens + outputTokens,
			cacheReadTokens,
		},
	};
}

export function readAntigravitySnapshot(
	conversationId = process.env.ANTIGRAVITY_CONVERSATION_ID,
	brainRoot = antigravityBrainDirectory(),
) {
	const transcriptPath = resolveAntigravityTranscriptPath(
		conversationId,
		brainRoot,
	);
	if (!transcriptPath) return null;

	let fd;
	try {
		fd = fs.openSync(
			transcriptPath,
			fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK,
		);
		const stat = fs.fstatSync(fd);
		if (!stat.isFile()) return null;
		return sumAntigravityTranscriptFd(
			fd,
			stat.size,
			antigravityThreadAlias(conversationId.trim()),
		);
	} catch {
		return null;
	} finally {
		if (fd !== undefined) fs.closeSync(fd);
	}
}
