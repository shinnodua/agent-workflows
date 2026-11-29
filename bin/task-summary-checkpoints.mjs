import { createHash } from "node:crypto";
import fs from "node:fs";
import {
	readCodexSnapshot,
	verifyCodexChildSnapshots,
} from "./codex-usage-snapshot.mjs";
import {
	atomicWrite,
	readState,
	validateStep,
	withFeatureLock,
	writeMeasurement,
} from "./task-summary-ledger.mjs";
import { normalizeUsage } from "./task-summary-usage.mjs";

const threadAliasPattern = /^[a-f0-9]{64}$/;

function snapshotReport(snapshot) {
	return {
		method: "thread/tokenUsage/updated",
		params: {
			threadId: snapshot.threadAlias,
			tokenUsage: { total: snapshot.total },
		},
	};
}

function checkpointReceipt(before, after, step, identity) {
	if (
		!before ||
		!after ||
		!threadAliasPattern.test(before.threadAlias) ||
		before.threadAlias !== after.threadAlias ||
		!(before.asOf < after.asOf)
	)
		return null;
	const id = createHash("sha256")
		.update(JSON.stringify([before.threadAlias, ...identity]))
		.digest("hex");
	try {
		return normalizeUsage("codex", {
			id: `checkpoint-${id}`,
			step,
			asOf: after.asOf,
			before: snapshotReport(before),
			report: snapshotReport(after),
		});
	} catch {
		// A reset or incomplete native sample has no attributable interval.
		return null;
	}
}

function readEnvelope() {
	try {
		return JSON.parse(fs.readFileSync(0, "utf8"));
	} catch {
		throw new Error("Pass valid JSON on stdin.");
	}
}

function normalizeCoverage(coverage) {
	if (coverage !== "complete" && coverage !== "partial")
		throw new Error("Use complete or partial for step coverage.");
	return coverage === "complete" ? "Complete" : "Partial";
}

function checkpoint(
	root,
	takeSnapshot,
	action,
	feature,
	step,
	attempt,
	nextStep,
	nextAttempt,
) {
	validateStep(step, attempt);
	if (action === "next") validateStep(nextStep, nextAttempt);
	return withFeatureLock(root, feature, (filename) => {
		const key = JSON.stringify([step, attempt]);
		const state = readState(filename);
		if (action === "start") {
			if (state.completed[key]) return { status: "finished" };
			if (state.active && state.active.key !== key)
				throw new Error("Finish the active step before starting another.");
			if (state.active?.sample) return { status: "started", available: true };

			const sample = takeSnapshot();
			state.active = { key, sample };
			atomicWrite(filename, JSON.stringify(state));
			return { status: "started", available: Boolean(sample) };
		}

		let sealed = state.completed[key];
		if (!sealed) {
			if (state.active?.key !== key)
				throw new Error(
					"Start this exact step and attempt before finishing it.",
				);
			const following =
				action === "next" ? JSON.stringify([nextStep, nextAttempt]) : null;
			if (following && (following === key || state.completed[following])) {
				throw new Error("The next step needs a new attempt.");
			}
			const sample = takeSnapshot();
			sealed = {
				receipt: checkpointReceipt(state.active.sample, sample, step, [
					"main",
					step,
					attempt,
				]),
				following,
			};
			state.completed[key] = sealed;
			state.active = following ? { key: following, sample } : null;
			// Preserve the cutoff before writing the summary so a failed write can be retried.
			atomicWrite(filename, JSON.stringify(state));
		} else if (
			action === "next" &&
			sealed.following !== JSON.stringify([nextStep, nextAttempt])
		) {
			throw new Error("The sealed checkpoint has a different next step.");
		}
		return writeMeasurement(
			root,
			feature,
			step,
			sealed.receipt,
			"Partial",
			sealed.receipt
				? "Main Codex thread measured. Reconcile any worker or unobserved usage."
				: "No distinct, monotonic Codex counter was available for both boundaries.",
		);
	});
}

function recordChild(
	root,
	feature,
	step,
	attempt,
	accounting,
	parent,
	before,
	after,
) {
	validateStep(step, attempt);
	if (!verifyCodexChildSnapshots(parent, before, after)) {
		throw new Error(
			"Could not match both usage samples to the current thread's native child rollout.",
		);
	}
	const receipt = checkpointReceipt(before, after, step, [
		"child",
		before.asOf,
		after.asOf,
	]);
	if (!receipt)
		throw new Error("No distinct, monotonic child counter was available.");

	return withFeatureLock(root, feature, (filename) => {
		const state = readState(filename);
		const children = state.children ?? {};
		const previous = children[receipt.id];
		if (
			previous &&
			(previous.step !== step ||
				previous.attempt !== attempt ||
				(previous.accounting !== "unknown" &&
					previous.accounting !== accounting))
		) {
			throw new Error(
				"This native child interval was already assigned a different step, attempt, or accounting scope.",
			);
		}
		if (
			accounting !== "unknown" &&
			Object.entries(children).some(
				([id, child]) =>
					id !== receipt.id &&
					child.threadAlias === before.threadAlias &&
					child.accounting !== "unknown" &&
					(accounting === "excluded" || child.accounting === "excluded") &&
					child.start < after.asOf &&
					before.asOf < child.end,
			)
		) {
			throw new Error(
				"This interval overlaps already assigned usage from the same child.",
			);
		}
		children[receipt.id] = {
			step,
			attempt,
			accounting,
			threadAlias: before.threadAlias,
			start: before.asOf,
			end: after.asOf,
		};
		atomicWrite(filename, JSON.stringify({ ...state, children }));
		if (accounting === "included") return { status: "covered-by-parent" };
		return writeMeasurement(
			root,
			feature,
			step,
			accounting === "excluded" ? receipt : null,
			"Partial",
			accounting === "excluded"
				? "Separate child usage recorded. Verify full step scope."
				: "Child usage was observed, but overlap with parent counters was not verified.",
		);
	});
}

export function taskSummaryCheckpointCommand(
	root,
	args,
	takeSnapshot = readCodexSnapshot,
) {
	const [command, first, second, third, fourth, fifth, sixth] = args;
	if (command === "snapshot" && args.length === 1) {
		return { snapshot: takeSnapshot() };
	}
	if (
		command === "checkpoint" &&
		((args.length === 5 && ["start", "finish"].includes(first)) ||
			(args.length === 7 && first === "next"))
	) {
		return checkpoint(
			root,
			takeSnapshot,
			first,
			second,
			third,
			fourth,
			fifth,
			sixth,
		);
	}
	if (command === "record" && args.length === 4) {
		const coverage = normalizeCoverage(third);
		const envelope = readEnvelope();
		const receipt = normalizeUsage(second, envelope);
		validateStep(receipt.step, receipt.id);
		return withFeatureLock(root, first, () =>
			writeMeasurement(
				root,
				first,
				receipt.step,
				receipt,
				coverage,
				"Scoped native runtime result.",
			),
		);
	}
	if (command === "reconcile" && args.length === 4) {
		validateStep(second, "reconcile");
		const coverage = normalizeCoverage(third);
		return withFeatureLock(root, first, () =>
			writeMeasurement(
				root,
				first,
				second,
				null,
				coverage,
				"Coordinator reconciled all known receipts for this step.",
				true,
			),
		);
	}
	if (
		command === "record-child" &&
		args.length === 5 &&
		["excluded", "included", "unknown"].includes(fourth)
	) {
		const { before, after } = readEnvelope();
		return recordChild(
			root,
			first,
			second,
			third,
			fourth,
			takeSnapshot()?.threadAlias,
			before,
			after,
		);
	}
	throw new Error(
		"Usage: workflows summary snapshot | checkpoint start/finish/next <feature> <step> <attempt> [<next-step> <next-attempt>] | record <feature> <runtime> <complete|partial> | reconcile <feature> <step> <complete|partial> | record-child <feature> <step> <attempt> <excluded|included|unknown>",
	);
}
