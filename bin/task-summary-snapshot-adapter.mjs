import { createHash } from "node:crypto";
import { readAntigravitySnapshot } from "./antigravity-usage-snapshot.mjs";
import { readClaudeSnapshot } from "./claude-usage-snapshot.mjs";
import { readCodexSnapshot } from "./codex-usage-snapshot.mjs";
import { normalizeUsage } from "./task-summary-usage.mjs";

const threadAliasPattern = /^[a-f0-9]{64}$/;
export const antigravityTranscriptSource = "Antigravity transcript logs";
export const claudeTranscriptSource = "Claude Code transcript logs";

function snapshotReport(snapshot) {
	return {
		method: "thread/tokenUsage/updated",
		params: {
			threadId: snapshot.threadAlias,
			tokenUsage: { total: snapshot.total },
		},
	};
}

export function resolveRuntimeSnapshot(takeSnapshot) {
	if (typeof takeSnapshot === "function") return takeSnapshot();
	return (
		readCodexSnapshot() ?? readAntigravitySnapshot() ?? readClaudeSnapshot()
	);
}

export function buildCheckpointReceipt(before, after, step, identity) {
	if (
		!before ||
		!after ||
		!threadAliasPattern.test(before.threadAlias) ||
		before.threadAlias !== after.threadAlias ||
		!(before.asOf < after.asOf)
	) {
		return null;
	}
	const id = createHash("sha256")
		.update(JSON.stringify([before.threadAlias, ...identity]))
		.digest("hex");

	if (
		after.runtime === "antigravity" ||
		before.runtime === "antigravity" ||
		after.runtime === "claude" ||
		before.runtime === "claude"
	) {
		if (before.runtime !== after.runtime) {
			return null;
		}
		const input = after.total.inputTokens - before.total.inputTokens;
		const output = after.total.outputTokens - before.total.outputTokens;
		const cacheRead =
			(after.total.cacheReadTokens ?? 0) - (before.total.cacheReadTokens ?? 0);
		if (
			!Number.isSafeInteger(input) ||
			!Number.isSafeInteger(output) ||
			!Number.isSafeInteger(cacheRead) ||
			input < 0 ||
			output < 0 ||
			cacheRead < 0
		) {
			return null;
		}
		return {
			runtime: after.runtime,
			id: `checkpoint-${id}`,
			step,
			...(after.model ? { model: after.model } : {}),
			asOf: after.asOf,
			source:
				after.runtime === "claude"
					? claudeTranscriptSource
					: antigravityTranscriptSource,
			input,
			output,
			total: input + output,
			...(after.runtime === "antigravity" && cacheRead > 0
				? { cacheRead }
				: {}),
		};
	}

	try {
		return normalizeUsage("codex", {
			id: `checkpoint-${id}`,
			step,
			asOf: after.asOf,
			before: snapshotReport(before),
			report: snapshotReport(after),
		});
	} catch {
		return null;
	}
}

export function checkpointCoverageNote(receipt) {
	if (!receipt) {
		return "No distinct, monotonic runtime counter was available for both boundaries.";
	}
	if (receipt.runtime === "antigravity") {
		return "Main Antigravity transcript measured. Reconcile any subagent or unobserved usage.";
	}
	if (receipt.runtime === "claude") {
		return "Main Claude Code session measured. Reconcile any subagent or unobserved usage.";
	}
	return "Main Codex thread measured. Reconcile any worker or unobserved usage.";
}
