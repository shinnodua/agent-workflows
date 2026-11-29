import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
	clearOfficeSession,
	MAX_OFFICE_EVENTS,
	setOfficeAgentState,
} from "./office-sessions.mjs";

test("office-sessions set/clear normalizes ID, redacts secrets, caps events, and rejects unsafe paths", () => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "aw-office-"));
	try {
		const session = setOfficeAgentState(root, {
			featureId: "PRD-20261129-demo-task",
			role: "backend-developer",
			state: "rate-limited",
			bubble: "Bearer super_secret_token_123456\u001b[31m\u202e",
			detail: "Waiting on sk-1234567890abcdef1234567890abcdef",
			artifact: "../secrets.md",
			retryAfter: 42,
			tokens: 1500,
		});
		assert.equal(session.featureId, "prd-20261129-demo-task");
		const backend = session.agents.find(
			(a) => a.roleId === "backend-developer",
		);
		assert.equal(backend.zone, "lounge");
		assert.equal(backend.state, "rate-limited");
		assert.equal(backend.redacted, true);
		assert.ok(backend.bubbleText.includes("[REDACTED]"));
		assert.ok(!backend.bubbleText.includes("\u202e"));
		assert.ok(backend.detailText.includes("[REDACTED]"));
		assert.equal(backend.activeArtifactPath, undefined);
		assert.equal(backend.retryAfterSec, 42);
		assert.equal(backend.tokenUsage, 1500);

		for (let i = 0; i < MAX_OFFICE_EVENTS + 15; i += 1) {
			setOfficeAgentState(root, {
				featureId: "prd-20261129-demo-task",
				role: "tech-lead",
				state: "working",
				bubble: `Step ${i}`,
				artifact: "plans/plan-20261129-demo-task.md",
			});
		}
		const after = JSON.parse(
			fs.readFileSync(
				path.join(
					root,
					".agent-workflows/office-sessions/prd-20261129-demo-task.json",
				),
				"utf8",
			),
		);
		assert.equal(after.events.length, MAX_OFFICE_EVENTS);
		const lead = after.agents.find((a) => a.roleId === "tech-lead");
		assert.equal(lead.activeArtifactPath, "plans/plan-20261129-demo-task.md");

		assert.throws(() =>
			setOfficeAgentState(root, {
				featureId: "../bad",
				role: "tech-lead",
				state: "working",
			}),
		);

		const cleared = clearOfficeSession(root, "PRD-20261129-demo-task");
		assert.deepEqual(cleared, {
			cleared: true,
			existed: true,
			featureId: "prd-20261129-demo-task",
		});
		const clearedAgain = clearOfficeSession(root, "prd-20261129-demo-task");
		assert.equal(clearedAgain.existed, false);
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
	}
});
