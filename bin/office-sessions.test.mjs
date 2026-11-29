import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
	clearOfficeSession,
	MAX_MESSAGES_PER_ROLE,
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

test("office-sessions set appends capped, redacted, timestamped message history per role", () => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "aw-office-msg-"));
	try {
		setOfficeAgentState(root, {
			featureId: "prd-20261129-demo-task",
			role: "security",
			state: "reviewing",
			bubble: "Reviewing",
			detail: "Finding: token=abcdef123456 leaked in log",
			artifact: "plans/plan-20261129-demo-task.md",
		});
		const session = setOfficeAgentState(root, {
			featureId: "prd-20261129-demo-task",
			role: "security",
			state: "meeting",
			detail: "Meeting note",
			context: "meeting",
		});
		const security = session.agents.find((a) => a.roleId === "security");
		assert.equal(security.messages.length, 2);
		assert.equal(security.messages[0].context, "review");
		assert.equal(security.messages[0].origin, "reported");
		assert.equal(security.messages[0].redacted, true);
		assert.ok(security.messages[0].text.includes("[REDACTED]"));
		assert.equal(
			security.messages[0].sourcePath,
			"plans/plan-20261129-demo-task.md",
		);
		assert.equal(security.messages[1].context, "meeting");
		assert.ok(Number.isFinite(Date.parse(security.messages[1].timestamp)));

		assert.throws(() =>
			setOfficeAgentState(root, {
				featureId: "prd-20261129-demo-task",
				role: "security",
				state: "working",
				detail: "x",
				context: "bogus",
			}),
		);

		// Plain status bubbles and consecutive duplicates are not recorded.
		const quiet = setOfficeAgentState(root, {
			featureId: "prd-20261129-demo-task",
			role: "security",
			state: "working",
			bubble: "Just a status bubble",
		});
		assert.equal(
			quiet.agents.find((a) => a.roleId === "security").messages.length,
			2,
		);
		const dup = setOfficeAgentState(root, {
			featureId: "prd-20261129-demo-task",
			role: "security",
			state: "meeting",
			detail: "Meeting note",
			context: "meeting",
		});
		assert.equal(
			dup.agents.find((a) => a.roleId === "security").messages.length,
			2,
		);
		const long = setOfficeAgentState(root, {
			featureId: "prd-20261129-demo-task",
			role: "security",
			state: "reviewing",
			detail: "L".repeat(2000),
			context: "review",
		});
		const longMsg = long.agents
			.find((a) => a.roleId === "security")
			.messages.at(-1);
		assert.equal(longMsg.truncated, true);

		for (let i = 0; i < MAX_MESSAGES_PER_ROLE + 5; i += 1) {
			setOfficeAgentState(root, {
				featureId: "prd-20261129-demo-task",
				role: "security",
				state: "working",
				detail: `Note ${i}`,
			});
		}
		const capped = JSON.parse(
			fs.readFileSync(
				path.join(
					root,
					".agent-workflows/office-sessions/prd-20261129-demo-task.json",
				),
				"utf8",
			),
		).agents.find((a) => a.roleId === "security");
		assert.equal(capped.messages.length, MAX_MESSAGES_PER_ROLE);
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
	}
});
