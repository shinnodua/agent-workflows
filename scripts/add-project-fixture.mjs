import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach } from "node:test";
import { preview } from "./add-project.mjs";

const temporary = [];
export const options = { allowLocal: true };
export const template = JSON.parse(
	fs.readFileSync(
		new URL("../project/repositories.json", import.meta.url),
		"utf8",
	),
);
export const workflowTemplate = JSON.parse(
	fs.readFileSync(
		new URL("../project/workflows.json", import.meta.url),
		"utf8",
	),
);
export function git(root, ...args) {
	const environment = { ...process.env };
	for (const name of [
		"GIT_DIR",
		"GIT_WORK_TREE",
		"GIT_INDEX_FILE",
		"GIT_COMMON_DIR",
		"GIT_OBJECT_DIRECTORY",
		"GIT_ALTERNATE_OBJECT_DIRECTORIES",
		"GIT_PREFIX",
		"GIT_SHALLOW_FILE",
		"GIT_GRAFT_FILE",
		"GIT_IMPLICIT_WORK_TREE",
	])
		delete environment[name];
	const result = spawnSync(
		"git",
		[
			"-c",
			"core.hooksPath=/dev/null",
			"-c",
			"user.name=Fixture",
			"-c",
			"user.email=fixture@example.com",
			...args,
		],
		{ cwd: root, encoding: "utf8", env: environment },
	);
	assert.equal(result.status, 0, result.stderr);
	return result.stdout.trim();
}
export function fixture({ examples = true } = {}) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "add-project-test-"));
	temporary.push(dir);
	const root = path.join(dir, "workspace");
	fs.mkdirSync(path.join(root, "project"), { recursive: true });
	git(root, "init", "-q");
	fs.writeFileSync(
		path.join(root, "project/repositories.json"),
		JSON.stringify(examples ? template : { repositories: [] }, null, "\t") +
			"\n",
	);
	fs.writeFileSync(
		path.join(root, "project/workflows.json"),
		`${JSON.stringify(
			examples ? workflowTemplate : { implementationStages: [] },
			null,
			"\t",
		)}\n`,
	);
	fs.writeFileSync(
		path.join(root, ".gitmodules"),
		examples
			? fs.readFileSync(
					new URL("../.gitmodules.example", import.meta.url),
					"utf8",
				)
			: "",
	);
	fs.writeFileSync(path.join(root, "notes"), "baseline\n");
	git(root, "add", ".");
	git(root, "commit", "-qm", "fixture");
	function remote(id) {
		const location = path.join(dir, id);
		fs.mkdirSync(location);
		git(location, "init", "-q");
		fs.writeFileSync(path.join(location, "README.md"), id);
		git(location, "add", ".");
		git(location, "commit", "-qm", "fixture");
		return location;
	}
	function entry(id = "alpha", url = remote(id)) {
		const local = `modules/${id}`;
		return {
			id,
			name: id,
			path: local,
			url,
			purpose: "Test repository",
			scope: ["logic"],
			platforms: ["backend"],
			agentGuide: `${local}/AGENTS.md`,
			artifactDirectories: Object.fromEntries(
				["plans", "designs", "research", "docs"].map((key) => [
					key,
					`${local}/${key}`,
				]),
			),
			codeScanDirectories: [],
			validation: [],
		};
	}
	const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
	const write = (file, value) =>
		fs.writeFileSync(
			path.join(root, file),
			typeof value === "string"
				? value
				: `${JSON.stringify(value, null, "\t")}\n`,
		);
	return { root, dir, remote, entry, read, write };
}
export function reviewed(root, entries, extra = {}) {
	const request = { entries, ...extra };
	const result = preview(root, request, options);
	assert.equal(result.status, "preview", result.error);
	return { ...request, token: result.token };
}
afterEach(() => {
	for (const dir of temporary.splice(0))
		fs.rmSync(dir, { recursive: true, force: true });
});

export function cleanupTemporaryDirs() {
	while (temporary.length)
		fs.rmSync(temporary.pop(), { recursive: true, force: true });
}
