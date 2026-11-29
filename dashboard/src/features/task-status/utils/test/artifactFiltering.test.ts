import { describe, expect, test } from "bun:test";
import type { Artifact } from "../../../../types";
import {
	buildTaskGroups,
	countDocumentsByModule,
	filterArtifacts,
	filterDocumentsByModule,
	getVisibleFiles,
} from "../artifactGrouping";

function createArtifact(overrides: Partial<Artifact> = {}): Artifact {
	return {
		content: "# Example",
		modified: "2026-08-13T00:00:00.000Z",
		relatedArtifactIds: [],
		relativePath: "prds/example.md",
		sourceModule: "workspace",
		sourceHref: "/@fs/example.md",
		status: "draft",
		taskKey: "example",
		title: "Example",
		type: "prd",
		...overrides,
	};
}

describe("artifactFiltering", () => {
	test("filters artifacts by title, status, and path", () => {
		const artifacts = [
			createArtifact({ status: "approved", title: "Launcher Plan" }),
			createArtifact({
				relativePath: "docs/preferences.md",
				status: "unknown",
				title: "Settings",
			}),
		];

		expect(filterArtifacts(artifacts, "approved")).toHaveLength(1);
		expect(filterArtifacts(artifacts, "preferences.md")).toHaveLength(1);
	});

	test("returns all files for task view and category files for artifact views", () => {
		const artifacts = [
			createArtifact({ type: "prd" }),
			createArtifact({ type: "document" }),
		];

		expect(getVisibleFiles(artifacts, "task")).toHaveLength(1);
		expect(getVisibleFiles(artifacts, "document")).toHaveLength(1);
		expect(getVisibleFiles(artifacts, "workflow")).toHaveLength(0);
	});

	test("does not create task groups from documents", () => {
		const groups = buildTaskGroups([
			createArtifact({ type: "document" }),
			createArtifact({ type: "document" }),
		]);

		expect(groups).toHaveLength(0);
	});

	test("filters documents by workspace module", () => {
		const artifacts = [
			createArtifact({
				relativePath: "docs/workspace.md",
				sourceModule: "workspace",
				type: "document",
			}),
			createArtifact({
				relativePath: "modules/example-web/docs/app.md",
				sourceModule: "example-web",
				type: "document",
			}),
			createArtifact({
				relativePath: "plans/app.md",
				sourceModule: "workspace",
				type: "plan",
			}),
		];

		expect(filterDocumentsByModule(artifacts, "all")).toHaveLength(2);
		expect(filterDocumentsByModule(artifacts, "workspace")).toHaveLength(1);
		expect(filterDocumentsByModule(artifacts, "example-web")).toHaveLength(1);
		expect(filterDocumentsByModule(artifacts, "example-core")).toHaveLength(0);
	});

	test("counts document tabs by workspace module", () => {
		const counts = countDocumentsByModule(
			[
				createArtifact({
					sourceModule: "workspace",
					type: "document",
				}),
				createArtifact({
					sourceModule: "example-web",
					type: "document",
				}),
				createArtifact({
					sourceModule: "example-web",
					type: "document",
				}),
			],
			[
				{ module: "all", label: "All" },
				{ module: "workspace", label: "Workspace" },
				{ module: "example-web", label: "example-web" },
				{ module: "example-core", label: "example-core" },
			],
		);

		expect(counts.all).toBe(3);
		expect(counts.workspace).toBe(1);
		expect(counts["example-web"]).toBe(2);
		expect(counts["example-core"]).toBe(0);
	});

	test("sorts visible artifact lists by latest time first", () => {
		const artifacts = [
			createArtifact({
				modified: "2026-08-14T00:00:00.000Z",
				relativePath: "plans/older.md",
				title: "Older",
				type: "plan",
			}),
			createArtifact({
				created: "2026-08-16",
				modified: "2026-08-13T00:00:00.000Z",
				relativePath: "plans/newer.md",
				title: "Newer",
				type: "plan",
			}),
			createArtifact({
				modified: "2026-08-15T00:00:00.000Z",
				relativePath: "docs/middle.md",
				title: "Middle",
				type: "document",
			}),
		];

		expect(
			filterArtifacts(artifacts, "").map((artifact) => artifact.title),
		).toEqual(["Newer", "Middle", "Older"]);
		expect(
			getVisibleFiles(filterArtifacts(artifacts, ""), "plan").map(
				(artifact) => artifact.title,
			),
		).toEqual(["Newer", "Older"]);
	});

	test("sorts artifacts inside each task column by latest time first", () => {
		const groups = buildTaskGroups([
			createArtifact({
				modified: "2026-08-14T00:00:00.000Z",
				relativePath: "plans/older.md",
				title: "Older",
				type: "plan",
			}),
			createArtifact({
				modified: "2026-08-16T00:00:00.000Z",
				relativePath: "plans/newer.md",
				title: "Newer",
				type: "plan",
			}),
		]);

		expect(groups[0]?.byType.plan.map((artifact) => artifact.title)).toEqual([
			"Newer",
			"Older",
		]);
	});
});
