import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type {
	Artifact,
	OfficeSession,
	OfficeSessionSummaries,
	TaskSummaries,
} from "../../../types";
import { buildTaskGroups } from "./artifactGrouping";
import {
	buildOfficeSessionSummary,
	deriveOfficeSession,
	resolveOfficeSession,
} from "./officeSession";

const FEATURE_ID_PATTERN =
	/^(?:prd|pending-research|research)-\d{8}-[a-z0-9-]+$/;
const MAX_FEATURE_ID_LENGTH = 128;
const MAX_SESSION_BYTES = 512 * 1024;

export function parseValidatedFeatureId(
	rawUrl: string | undefined,
): string | null {
	if (!rawUrl) return null;
	const url = new URL(rawUrl, "http://localhost");
	const params = url.searchParams.getAll("featureId");
	if (params.length !== 1) return null;
	const normalized = params[0].trim().toLowerCase();
	if (
		normalized.length === 0 ||
		normalized.length > MAX_FEATURE_ID_LENGTH ||
		!FEATURE_ID_PATTERN.test(normalized)
	) {
		return null;
	}
	return normalized;
}

export function isSameOriginDeleteRequest(headers: {
	origin?: string | string[];
	host?: string | string[];
	"sec-fetch-site"?: string | string[];
}): boolean {
	const secFetchSite = Array.isArray(headers["sec-fetch-site"])
		? headers["sec-fetch-site"][0]
		: headers["sec-fetch-site"];
	if (
		secFetchSite &&
		secFetchSite !== "same-origin" &&
		secFetchSite !== "none"
	) {
		return false;
	}

	const origin = Array.isArray(headers.origin)
		? headers.origin[0]
		: headers.origin;
	if (!origin) return true;

	const host = Array.isArray(headers.host) ? headers.host[0] : headers.host;
	if (!host) return false;
	try {
		const parsedOrigin = new URL(origin);
		return parsedOrigin.host === host;
	} catch {
		return false;
	}
}

function resolveSafeSessionsDir(workspaceRoot: string): string | null {
	try {
		const rootReal = fs.realpathSync(workspaceRoot);
		const agentDir = path.join(rootReal, ".agent-workflows");
		if (!fs.existsSync(agentDir)) return null;
		const agentStat = fs.lstatSync(agentDir);
		if (agentStat.isSymbolicLink() || !agentStat.isDirectory()) return null;

		const sessionsDir = path.join(agentDir, "office-sessions");
		if (!fs.existsSync(sessionsDir)) return null;
		const sessionsStat = fs.lstatSync(sessionsDir);
		if (sessionsStat.isSymbolicLink() || !sessionsStat.isDirectory()) {
			return null;
		}
		const sessionsReal = fs.realpathSync(sessionsDir);
		if (
			sessionsReal !== rootReal &&
			!sessionsReal.startsWith(`${rootReal}${path.sep}`)
		) {
			return null;
		}
		return sessionsReal;
	} catch {
		return null;
	}
}

export function readRawOfficeSession(
	workspaceRoot: string,
	featureId: string,
): Partial<OfficeSession> | null {
	const sessionsDir = resolveSafeSessionsDir(workspaceRoot);
	if (!sessionsDir) return null;
	const filePath = path.join(sessionsDir, `${featureId}.json`);
	try {
		const stat = fs.lstatSync(filePath);
		if (
			stat.isSymbolicLink() ||
			!stat.isFile() ||
			stat.size > MAX_SESSION_BYTES
		) {
			return null;
		}
		const fd = fs.openSync(
			filePath,
			fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK,
		);
		try {
			const content = fs.readFileSync(fd, "utf8");
			return JSON.parse(content) as Partial<OfficeSession>;
		} finally {
			fs.closeSync(fd);
		}
	} catch {
		return null;
	}
}

export function deleteOfficeSessionFile(
	workspaceRoot: string,
	featureId: string,
): { cleared: boolean; existed: boolean } {
	const sessionsDir = resolveSafeSessionsDir(workspaceRoot);
	if (!sessionsDir) return { cleared: true, existed: false };
	const filePath = path.join(sessionsDir, `${featureId}.json`);
	if (!fs.existsSync(filePath)) {
		return { cleared: true, existed: false };
	}
	const stat = fs.lstatSync(filePath);
	if (stat.isSymbolicLink() || !stat.isFile()) {
		throw new Error("Unsafe office session file.");
	}
	fs.unlinkSync(filePath);
	return { cleared: true, existed: true };
}

export function loadOfficeSessionForFeature(options: {
	workspaceRoot: string;
	featureId: string;
	artifacts: Artifact[];
	taskSummaries: TaskSummaries;
	evidenceArtifacts: Artifact[];
}): OfficeSession {
	const groups = buildTaskGroups(options.artifacts, options.taskSummaries);
	const group = groups.find(
		(item) => item.key.toLowerCase() === options.featureId,
	);
	const derived = deriveOfficeSession({
		featureId: options.featureId,
		title: group?.title ?? options.featureId,
		taskStatus: group?.status ?? "unknown",
		taskSummary: group?.summary ?? options.taskSummaries[options.featureId],
		artifacts: group?.artifacts ?? [],
		evidenceArtifacts: options.evidenceArtifacts,
	});
	const rawSession = readRawOfficeSession(
		options.workspaceRoot,
		options.featureId,
	);
	return resolveOfficeSession({ rawSession, derived });
}

export function loadOfficeSessionSummaries(options: {
	workspaceRoot: string;
	artifacts: Artifact[];
	taskSummaries: TaskSummaries;
	evidenceArtifacts: Artifact[];
}): OfficeSessionSummaries {
	const groups = buildTaskGroups(options.artifacts, options.taskSummaries);
	const summaries: OfficeSessionSummaries = {};
	for (const group of groups) {
		const featureId = group.key.toLowerCase();
		if (!FEATURE_ID_PATTERN.test(featureId)) continue;
		const derived = deriveOfficeSession({
			featureId,
			title: group.title,
			taskStatus: group.status,
			taskSummary: group.summary,
			artifacts: group.artifacts,
			evidenceArtifacts: options.evidenceArtifacts,
		});
		const rawSession = readRawOfficeSession(options.workspaceRoot, featureId);
		const resolved = resolveOfficeSession({ rawSession, derived });
		summaries[group.key] = buildOfficeSessionSummary(resolved);
	}
	return summaries;
}

export function computeSessionEtag(session: OfficeSession): string {
	const digest = createHash("sha1")
		.update(JSON.stringify(session))
		.digest("hex")
		.slice(0, 16);
	return `W/"${digest}"`;
}
