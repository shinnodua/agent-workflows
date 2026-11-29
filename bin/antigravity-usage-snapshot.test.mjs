import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
	antigravityThreadAlias,
	readAntigravitySnapshot,
} from "./antigravity-usage-snapshot.mjs";
import { taskSummaryCheckpointCommand } from "./task-summary-checkpoints.mjs";

const SAMPLE_UUID = "11111111-2222-4333-8444-555555555555";

function createTranscript(brainRoot, conversationId, lines) {
	const logsDir = path.join(
		brainRoot,
		conversationId,
		".system_generated",
		"logs",
	);
	fs.mkdirSync(logsDir, { recursive: true });
	const filePath = path.join(logsDir, "transcript.jsonl");
	fs.writeFileSync(filePath, lines.join("\n"), "utf8");
	return filePath;
}

test("readAntigravitySnapshot sums PLANNER_RESPONSE turns and hashes conversation id", () => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "agy-snap-"));
	try {
		createTranscript(root, SAMPLE_UUID, [
			JSON.stringify({
				type: "USER_INPUT",
				status: "DONE",
				created_at: "2026-11-29T08:00:00Z",
			}),
			JSON.stringify({
				type: "PLANNER_RESPONSE",
				status: "DONE",
				created_at: "2026-11-29T08:01:00Z",
				model: "gemini-4-hydrogen-medium",
				input_tokens: 1000,
				cache_read_tokens: 200,
				output_tokens: 150,
			}),
			JSON.stringify({
				type: "PLANNER_RESPONSE",
				status: "DONE",
				created_at: "2026-11-29T08:02:00Z",
				model: "gemini-4-hydrogen-medium",
				input_tokens: 500,
				cache_read_tokens: 800,
				output_tokens: 75,
			}),
			"{truncated-json-line",
		]);

		const snapshot = readAntigravitySnapshot(SAMPLE_UUID, root);
		assert.deepEqual(snapshot, {
			runtime: "antigravity",
			threadAlias: antigravityThreadAlias(SAMPLE_UUID),
			asOf: "2026-11-29T08:02:00.000Z",
			model: "gemini-4-hydrogen-medium",
			total: {
				inputTokens: 1500,
				outputTokens: 225,
				totalTokens: 1725,
				cacheReadTokens: 1000,
			},
		});
		assert.equal(snapshot.threadAlias.length, 64);
		assert.ok(!snapshot.threadAlias.includes(SAMPLE_UUID));
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
	}
});

test("readAntigravitySnapshot rejects path traversal, symlinks, and invalid counts", () => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "agy-sec-"));
	try {
		assert.equal(readAntigravitySnapshot("../etc/passwd", root), null);
		assert.equal(readAntigravitySnapshot("not-a-uuid", root), null);

		const target = path.join(root, "real.jsonl");
		fs.writeFileSync(
			target,
			JSON.stringify({
				type: "PLANNER_RESPONSE",
				status: "DONE",
				created_at: "2026-11-29T08:00:00Z",
				input_tokens: 10,
				output_tokens: 5,
			}),
		);
		const logsDir = path.join(root, SAMPLE_UUID, ".system_generated", "logs");
		fs.mkdirSync(logsDir, { recursive: true });
		fs.symlinkSync(target, path.join(logsDir, "transcript.jsonl"));
		assert.equal(readAntigravitySnapshot(SAMPLE_UUID, root), null);
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
	}
});

test("taskSummaryCheckpointCommand records Antigravity interactive delta without raw id", () => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "agy-cp-"));
	try {
		fs.mkdirSync(path.join(root, "task-summary"), { recursive: true });
		const template = fs.readFileSync(
			new URL("../templates/task-summary-template.md", import.meta.url),
			"utf8",
		);
		const summaryPath = path.join(root, "task-summary", "prd-20261129-demo.md");
		fs.writeFileSync(summaryPath, template, "utf8");

		const samples = [
			{
				runtime: "antigravity",
				threadAlias: antigravityThreadAlias(SAMPLE_UUID),
				asOf: "2026-11-29T08:01:00.000Z",
				model: "gemini-4-hydrogen-medium",
				total: {
					inputTokens: 1000,
					outputTokens: 100,
					totalTokens: 1100,
					cacheReadTokens: 200,
				},
			},
			{
				runtime: "antigravity",
				threadAlias: antigravityThreadAlias(SAMPLE_UUID),
				asOf: "2026-11-29T08:05:00.000Z",
				model: "gemini-4-hydrogen-medium",
				total: {
					inputTokens: 2500,
					outputTokens: 350,
					totalTokens: 2850,
					cacheReadTokens: 900,
				},
			},
		];
		let idx = 0;
		const takeSnapshot = () => samples[idx++];

		taskSummaryCheckpointCommand(
			root,
			["checkpoint", "start", "prd-20261129-demo", "Research", "attempt-1"],
			takeSnapshot,
		);
		const result = taskSummaryCheckpointCommand(
			root,
			["checkpoint", "finish", "prd-20261129-demo", "Research", "attempt-1"],
			takeSnapshot,
		);

		assert.equal(result.status, "recorded");
		assert.equal(result.receipt.runtime, "antigravity");
		assert.equal(result.receipt.input, 1500);
		assert.equal(result.receipt.output, 250);
		assert.equal(result.receipt.total, 1750);
		assert.equal(result.receipt.cacheRead, 700);
		assert.equal(result.receipt.source, "Antigravity transcript logs");

		const updated = fs.readFileSync(summaryPath, "utf8");
		assert.ok(updated.includes("1,500 input, 250 output, 1,750 total"));
		assert.ok(!updated.includes(SAMPLE_UUID));
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
	}
});
