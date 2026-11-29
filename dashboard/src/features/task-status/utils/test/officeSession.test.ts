import { describe, expect, test } from "bun:test";
import type { Artifact } from "../../../../types";
import {
	applyReplayCursor,
	buildOfficeSessionSummary,
	deriveOfficeSession,
	isValidOfficeArtifactPath,
	MAX_ACTIVE_BUBBLE_CHARS,
	resolveOfficeSession,
	truncateBubbleText,
} from "../officeSession";

describe("officeSession utilities", () => {
	test("truncateBubbleText enforces 36-char limit with ellipsis", () => {
		expect(truncateBubbleText("Short note")).toBe("Short note");
		const longText = "Implementing backend API routes and tests";
		const truncated = truncateBubbleText(longText);
		expect(truncated?.length).toBeLessThanOrEqual(36);
		expect(truncated?.endsWith("…")).toBe(true);
	});

	test("isValidOfficeArtifactPath rejects traversal and schemes", () => {
		expect(isValidOfficeArtifactPath("prds/prd-20261129-demo.md")).toBe(true);
		expect(isValidOfficeArtifactPath("../secret.md")).toBe(false);
		expect(isValidOfficeArtifactPath("/etc/passwd.md")).toBe(false);
		expect(isValidOfficeArtifactPath("javascript:alert(1).md")).toBe(false);
		expect(isValidOfficeArtifactPath("scripts/run.ts")).toBe(false);
	});

	test("deriveOfficeSession maps blocked and meeting states deterministically", () => {
		const blocked = deriveOfficeSession({
			featureId: "prd-20261129-demo",
			title: "Demo Feature",
			taskStatus: "blocked",
			now: "2026-11-29T08:00:00Z",
		});
		expect(blocked.mode).toBe("derived");
		expect(blocked.hasSessionFile).toBe(false);
		const coord = blocked.agents.find((a) => a.roleId === "coordinator");
		expect(coord?.zone).toBe("lounge");
		expect(coord?.state).toBe("waiting-developer");

		const summary = buildOfficeSessionSummary(blocked);
		expect(summary.waitingDeveloper).toBe(true);
	});

	test("resolveOfficeSession distinguishes live vs replay and scrubs unsafe artifact paths", () => {
		const derived = deriveOfficeSession({
			featureId: "prd-20261129-demo",
			title: "Demo",
			taskStatus: "in-progress",
			now: "2026-11-29T08:00:00Z",
		});
		const nowMs = Date.parse("2026-11-29T08:02:00Z");
		const live = resolveOfficeSession({
			rawSession: {
				featureId: "prd-20261129-demo",
				taskStatus: "in-progress",
				updatedAt: "2026-11-29T08:01:00Z",
				agents: [
					{
						roleId: "backend-developer",
						label: "Backend Dev",
						zone: "desk",
						state: "working",
						activeArtifactPath: "../bad.md",
						updatedAt: "2026-11-29T08:01:00Z",
					},
				],
				events: [
					{
						id: "e1",
						timestamp: "2026-11-29T08:01:00Z",
						roleId: "backend-developer",
						toZone: "desk",
						state: "working",
						summary: "Coding API",
					},
				],
			},
			derived,
			nowMs,
		});
		expect(live.mode).toBe("live");
		expect(live.hasSessionFile).toBe(true);
		expect(
			live.agents.find((a) => a.roleId === "backend-developer")
				?.activeArtifactPath,
		).toBeUndefined();

		const staleMs = Date.parse("2026-11-29T08:30:00Z");
		const replay = resolveOfficeSession({
			rawSession: live,
			derived,
			nowMs: staleMs,
		});
		expect(replay.mode).toBe("replay");

		const replayedAgents = applyReplayCursor(replay, 0);
		expect(
			replayedAgents.find((a) => a.roleId === "backend-developer")?.state,
		).toBe("working");
	});

	test("deriveOfficeSession synthesizes multi-step timeline and meeting-room dialogue", () => {
		const taskSummary: Artifact = {
			type: "document",
			title: "Task Summary",
			status: "completed",
			modified: "2026-11-29T10:00:00.000Z",
			relatedArtifactIds: [],
			taskKey: "prd-20261129-demo",
			relativePath: "task-summary/prd-20261129-demo.md",
			sourceModule: "workspace",
			sourceHref: "#",
			content: [
				"- Current step: Completion handoff",
				"",
				"## Workflow steps",
				"| Step | Status | Outcome and decisions | Evidence | Next action or blocker |",
				"| --- | --- | --- | --- | --- |",
				"| Research | Completed | Explored office modal | [r.md](../research/r.md) | Next |",
				"| Sprint meeting | Completed | Reviewed design | [m.md](../meeting-logs/prd-20261129-demo-sprint.md) | Next |",
				"| Validation | Completed | All checks passed | [v.md](../plans/p.md) | None |",
			].join("\n"),
		};
		const meetingLog: Artifact = {
			type: "document",
			title: "Sprint Meeting",
			status: "reviewed",
			modified: "2026-11-29T09:30:00.000Z",
			relatedArtifactIds: [],
			taskKey: "prd-20261129-demo",
			relativePath:
				"meeting-logs/prd-20261129-demo-sprint-meeting-20261129-0930.md",
			sourceModule: "workspace",
			sourceHref: "#",
			content: [
				"## Design Review",
				"| Agent | Design reviewed | UI/UX contribution and rationale | Affected flow | Disposition |",
				"| --- | --- | --- | --- | --- |",
				"| `@workspace-ui-ux-designer` | D1 | Docked dialogue bar above scrubber | HUD | `accepted` |",
				"| `@workspace-tech-lead` | D1 | Guarded auto-start race condition | Polling | `accepted` |",
			].join("\n"),
		};

		const derived = deriveOfficeSession({
			featureId: "prd-20261129-demo",
			title: "Demo Feature",
			taskStatus: "completed",
			taskSummary,
			evidenceArtifacts: [meetingLog],
		});

		expect(derived.events.length).toBeGreaterThan(8);
		const meetingEvents = derived.events.filter(
			(e) => e.toZone === "meeting-room" && e.state === "meeting",
		);
		expect(meetingEvents.length).toBe(7);
		expect(
			meetingEvents.find((e) => e.roleId === "ui-ux-designer")?.summary,
		).toBe("Docked dialogue bar above scrubber");
		expect(meetingEvents.find((e) => e.roleId === "tech-lead")?.stepLabel).toBe(
			"Sprint meeting",
		);

		const uxIndex = derived.events.findIndex(
			(e) => e.toZone === "meeting-room" && e.roleId === "ui-ux-designer",
		);
		const atMeeting = applyReplayCursor(derived, uxIndex);
		const uxAgent = atMeeting.find((a) => a.roleId === "ui-ux-designer");
		expect(uxAgent?.zone).toBe("meeting-room");
		expect(uxAgent?.currentStep).toBe("Sprint meeting");
		expect(uxAgent?.bubbleText).toBe("Docked dialogue bar above scrubber");

		expect(
			truncateBubbleText("A".repeat(140), MAX_ACTIVE_BUBBLE_CHARS)?.length,
		).toBe(MAX_ACTIVE_BUBBLE_CHARS);
	});

	test("deriveOfficeSession sanitizes secrets/bidi, strips unsafe links, and avoids prefix collision", () => {
		const taskSummary: Artifact = {
			type: "document",
			title: "Task Summary",
			status: "completed",
			modified: "2026-11-29T10:00:00.000Z",
			relatedArtifactIds: [],
			taskKey: "prd-20261129-office",
			relativePath: "task-summary/prd-20261129-office.md",
			sourceModule: "workspace",
			sourceHref: "#",
			content: [
				"## Workflow steps",
				"| Step | Status | Outcome and decisions |",
				"| --- | --- | --- |",
				"| Research | Completed | Used Bearer secret_token_12345 and \u202e[click](javascript:alert(1)) |",
			].join("\n"),
		};
		const unrelatedMeeting: Artifact = {
			type: "document",
			title: "Other Meeting",
			status: "reviewed",
			modified: "2026-11-29T10:00:00.000Z",
			relatedArtifactIds: [],
			taskKey: "prd-20261129-office-replay-camera-simulation",
			relativePath:
				"meeting-logs/prd-20261129-office-replay-camera-simulation.md",
			sourceModule: "workspace",
			sourceHref: "#",
			content:
				"## Design Review\n| `@workspace-tech-lead` | D | Secret leak |\n",
		};

		const derived = deriveOfficeSession({
			featureId: "prd-20261129-office",
			title: "Office",
			taskStatus: "completed",
			taskSummary,
			evidenceArtifacts: [unrelatedMeeting],
		});

		expect(derived.meetingTopic).toBeUndefined();
		const researchEvent = derived.events[0];
		expect(researchEvent.summary).toContain("[REDACTED]");
		expect(researchEvent.summary).not.toContain("secret_token_12345");
		expect(researchEvent.summary).not.toContain("javascript:");
		expect(researchEvent.summary).not.toContain("\u202e");

		const sanitizedRaw = resolveOfficeSession({
			rawSession: {
				featureId: "prd-20261129-office",
				taskStatus: "in-progress",
				updatedAt: "2026-11-29T10:00:00.000Z",
				agents: [],
				events: [
					{
						id: "e1",
						timestamp: "2026-11-29T10:00:00.000Z",
						roleId: "tech-lead",
						toZone: "desk",
						state: "working",
						summary: "Working",
						stepLabel: "Step \u001b[31mBearer tok_12345678\u001b[0m",
					},
				],
			},
			derived,
			nowMs: Date.parse("2026-11-29T10:01:00.000Z"),
		});
		expect(sanitizedRaw.events[0]?.stepLabel).toBe("Step [REDACTED]");
	});
});
