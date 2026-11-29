import { describe, expect, test } from "bun:test";
import {
	applyReplayCursor,
	buildOfficeSessionSummary,
	deriveOfficeSession,
	isValidOfficeArtifactPath,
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
});
