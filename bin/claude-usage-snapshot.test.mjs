import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
	claudeThreadAlias,
	readClaudeSnapshot,
} from "./claude-usage-snapshot.mjs";
import { taskSummaryCheckpointCommand } from "./task-summary-checkpoints.mjs";

const SAMPLE_UUID = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

function createClaudeSession(projectsRoot, projectSlug, sessionId, lines) {
	const dir = path.join(projectsRoot, projectSlug);
	fs.mkdirSync(dir, { recursive: true });
	const filePath = path.join(dir, `${sessionId}.jsonl`);
	fs.writeFileSync(filePath, lines.join("\n"), "utf8");
	return filePath;
}

test("readClaudeSnapshot sums assistant usage and deduplicates by message.id", () => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "claude-snap-"));
	try {
		createClaudeSession(root, "-Users-demo-project", SAMPLE_UUID, [
			JSON.stringify({ type: "user", timestamp: "2026-11-29T09:00:00Z" }),
			JSON.stringify({
				type: "assistant",
				timestamp: "2026-11-29T09:01:00Z",
				message: {
					id: "msg_1",
					role: "assistant",
					model: "claude-sonnet-4-5",
					usage: {
						input_tokens: 100,
						cache_read_input_tokens: 200,
						cache_creation_input_tokens: 50,
						output_tokens: 10,
					},
				},
			}),
			JSON.stringify({
				type: "assistant",
				timestamp: "2026-11-29T09:01:05Z",
				message: {
					id: "msg_1",
					role: "assistant",
					model: "claude-sonnet-4-5",
					usage: {
						input_tokens: 100,
						cache_read_input_tokens: 200,
						cache_creation_input_tokens: 50,
						output_tokens: 40,
					},
				},
			}),
			"{truncated-json-line",
		]);

		const snapshot = readClaudeSnapshot(SAMPLE_UUID, root);
		assert.deepEqual(snapshot, {
			runtime: "claude",
			threadAlias: claudeThreadAlias(SAMPLE_UUID),
			asOf: "2026-11-29T09:01:05.000Z",
			model: "claude-sonnet-4-5",
			total: {
				inputTokens: 350,
				outputTokens: 40,
				totalTokens: 390,
			},
		});
		assert.equal(snapshot.threadAlias.length, 64);
		assert.ok(!snapshot.threadAlias.includes(SAMPLE_UUID));
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
	}
});

test("readClaudeSnapshot rejects path traversal and symlinks", () => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "claude-sec-"));
	try {
		assert.equal(readClaudeSessionSafe("../bad", root), null);
		const target = path.join(root, "real.jsonl");
		fs.writeFileSync(target, "{}");
		const dir = path.join(root, "proj");
		fs.mkdirSync(dir, { recursive: true });
		fs.symlinkSync(target, path.join(dir, `${SAMPLE_UUID}.jsonl`));
		assert.equal(readClaudeSnapshot(SAMPLE_UUID, root), null);
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
	}
});

function readClaudeSessionSafe(id, root) {
	return readClaudeSnapshot(id, root);
}

test("taskSummaryCheckpointCommand records Claude Code interactive delta", () => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "claude-cp-"));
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
				runtime: "claude",
				threadAlias: claudeThreadAlias(SAMPLE_UUID),
				asOf: "2026-11-29T09:01:00.000Z",
				model: "claude-sonnet-4-5",
				total: { inputTokens: 300, outputTokens: 50, totalTokens: 350 },
			},
			{
				runtime: "claude",
				threadAlias: claudeThreadAlias(SAMPLE_UUID),
				asOf: "2026-11-29T09:05:00.000Z",
				model: "claude-sonnet-4-5",
				total: { inputTokens: 900, outputTokens: 150, totalTokens: 1050 },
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
		assert.equal(result.receipt.runtime, "claude");
		assert.equal(result.receipt.input, 600);
		assert.equal(result.receipt.output, 100);
		assert.equal(result.receipt.total, 700);
		assert.equal(result.receipt.source, "Claude Code transcript logs");

		const updated = fs.readFileSync(summaryPath, "utf8");
		assert.ok(updated.includes("600 input, 100 output, 700 total"));
		assert.ok(!updated.includes(SAMPLE_UUID));
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
	}
});
