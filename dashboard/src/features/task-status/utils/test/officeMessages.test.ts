import { describe, expect, test } from "bun:test";
import type { Artifact } from "../../../../types";
import {
	messagesUpTo,
	parseMeetingMessages,
	sanitizeOfficeMessages,
} from "../officeMessages";
import { deriveOfficeSession, resolveOfficeSession } from "../officeSession";

const MEETING_PATH = "meeting-logs/prd-20261129-demo-sprint-meeting-1.md";

const MEETING_CONTENT = [
	"## Design Review",
	"| Agent | Design reviewed | UI/UX contribution and rationale | Affected flow | Disposition |",
	"| --- | --- | --- | --- | --- |",
	"| `@workspace-tech-lead` | D1 | First point | Polling | `accepted` |",
	"| `@workspace-tech-lead` | D2 | Second point with [link](x.md) | Polling | `accepted` |",
	"",
	"## Security Review",
	"| Finding | Severity | Disposition |",
	"| --- | --- | --- |",
	"| Path traversal in artifact link | high | `fixed` |",
].join("\n");

function meetingArtifact(): Artifact {
	return {
		type: "document",
		title: "Sprint Meeting",
		status: "reviewed",
		modified: "2026-11-29T09:30:00.000Z",
		relatedArtifactIds: [],
		taskKey: "prd-20261129-demo",
		relativePath: MEETING_PATH,
		sourceModule: "workspace",
		sourceHref: "#",
		content: MEETING_CONTENT,
	};
}

describe("office agent messages", () => {
	test("parseMeetingMessages keeps every row per role with source path", () => {
		const messages = parseMeetingMessages(MEETING_CONTENT, MEETING_PATH);
		const techLead = messages.filter((m) => m.roleId === "tech-lead");
		expect(techLead.map((m) => m.text)).toEqual([
			"First point",
			"Second point with link",
		]);
		expect(techLead.every((m) => m.origin === "source")).toBe(true);
		expect(techLead[0].sourcePath).toBe(MEETING_PATH);
		const security = messages.filter((m) => m.roleId === "security");
		expect(security[0].kind).toBe("finding");
		expect(security[0].text).toBe("Path traversal in artifact link");
	});

	test("derived session marks default meeting lines as placeholders", () => {
		const derived = deriveOfficeSession({
			featureId: "prd-20261129-demo",
			title: "Demo",
			taskStatus: "in-progress",
			evidenceArtifacts: [meetingArtifact()],
		});
		const techLead = derived.agents.find((a) => a.roleId === "tech-lead");
		expect(techLead?.messages?.map((m) => m.origin)).toEqual([
			"source",
			"source",
		]);
		const pm = derived.agents.find((a) => a.roleId === "project-manager");
		expect(pm?.messages?.length).toBe(1);
		expect(pm?.messages?.[0].origin).toBe("placeholder");
	});

	test("sanitizeOfficeMessages redacts secrets, forbids source origin and bad paths", () => {
		const messages = sanitizeOfficeMessages(
			[
				{
					id: "a",
					roleId: "security",
					context: "review",
					kind: "reported",
					origin: "source",
					text: "Found Bearer super_secret_token_123456 leak",
					sourcePath: "../etc.md",
					timestamp: "2026-11-29T10:00:00.000Z",
				},
				{ roleId: "tech-lead", context: "review", kind: "reported", text: "x" },
				{ roleId: "security", context: "bogus", kind: "reported", text: "x" },
			],
			"security",
		);
		expect(messages.length).toBe(1);
		expect(messages[0].origin).toBe("reported");
		expect(messages[0].text).toContain("[REDACTED]");
		expect(messages[0].redacted).toBe(true);
		expect(messages[0].sourcePath).toBeUndefined();
	});

	test("resolveOfficeSession merges reported messages and drops placeholder when real meeting messages exist", () => {
		const derived = deriveOfficeSession({
			featureId: "prd-20261129-demo",
			title: "Demo",
			taskStatus: "in-progress",
			evidenceArtifacts: [meetingArtifact()],
		});
		const resolved = resolveOfficeSession({
			derived,
			nowMs: Date.parse("2026-11-29T10:05:00.000Z"),
			rawSession: {
				updatedAt: "2026-11-29T10:00:00.000Z",
				taskStatus: "in-progress",
				agents: [
					{
						roleId: "project-manager",
						label: "PM",
						zone: "meeting-room",
						state: "meeting",
						updatedAt: "2026-11-29T10:00:00.000Z",
						messages: [
							{
								id: "m1",
								roleId: "project-manager",
								context: "meeting",
								kind: "reported",
								origin: "reported",
								text: "Scope confirmed",
								timestamp: "2026-11-29T10:00:00.000Z",
							},
						],
					},
				],
			},
		});
		const pm = resolved.agents.find((a) => a.roleId === "project-manager");
		expect(pm?.messages?.map((m) => m.text)).toEqual(["Scope confirmed"]);
	});

	test("messagesUpTo hides messages newer than the replay time", () => {
		const base = {
			roleId: "tech-lead" as const,
			context: "review" as const,
			kind: "reported" as const,
			origin: "reported" as const,
		};
		const result = messagesUpTo(
			[
				{
					...base,
					id: "1",
					text: "old",
					timestamp: "2026-11-29T10:00:00.000Z",
				},
				{
					...base,
					id: "2",
					text: "new",
					timestamp: "2026-11-29T11:00:00.000Z",
				},
				{ ...base, id: "3", text: "undated" },
			],
			"2026-11-29T10:30:00.000Z",
		);
		expect(result?.map((m) => m.id)).toEqual(["1", "3"]);
	});

	test("redacts key=value, JWT, AWS and PEM patterns on read", () => {
		const raw = [
			["password", "hunter2xyz"].join("="),
			`AKIA${"ABCDEFGHIJKLMNOP"}`,
			"eyJhbGciOiJIUzI1.eyJzdWIiOiIxMjM0.abcdefghijklmnop",
			`-----BEGIN ${"PRIVATE KEY-----"}`,
		];
		for (const text of raw) {
			const [m] = sanitizeOfficeMessages(
				[
					{
						id: "x",
						roleId: "security",
						context: "review",
						kind: "reported",
						text,
					},
				],
				"security",
			);
			expect(m.text).toContain("[REDACTED]");
			expect(m.redacted).toBe(true);
		}
	});

	test("hostile payloads stay cheap and placeholders cannot be forged", () => {
		const start = performance.now();
		const [m] = sanitizeOfficeMessages(
			[
				{
					id: "big",
					roleId: "tech-lead",
					context: "review",
					kind: "reported",
					origin: "placeholder",
					text: "[".repeat(500_000),
				},
			],
			"tech-lead",
		);
		expect(performance.now() - start).toBeLessThan(500);
		expect(m.origin).toBe("reported");
		expect(m.truncated).toBe(true);
		expect(m.text.length).toBeLessThanOrEqual(1000);
	});
});
