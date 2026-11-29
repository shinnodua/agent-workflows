import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { afterEach, test } from "node:test";
import { normalizeUrl, preview, save } from "./add-project.mjs";
import {
	cleanupTemporaryDirs,
	fixture,
	git,
	options,
	reviewed,
} from "./add-project-fixture.mjs";

afterEach(cleanupTemporaryDirs);

test("modified examples and custom metadata survive automatic cleanup", () => {
	const f = fixture();
	const profile = JSON.parse(f.read("project/repositories.json"));
	profile.repositories[0].purpose = "My real service";
	profile.repositories[0].custom = true;
	profile.custom = 42;
	f.write("project/repositories.json", profile);
	const result = save(f.root, reviewed(f.root, [f.entry()]), options);
	assert.equal(result.status, "saved", result.error);
	const saved = JSON.parse(f.read("project/repositories.json"));
	assert.equal(saved.custom, 42);
	assert.equal(saved.repositories[0].custom, true);
	assert.equal(saved.repositories.length, 2);
});

test("custom stages require explicit reference decisions and retain their metadata", () => {
	const f = fixture();
	f.write("project/workflows.json", {
		implementationStages: [
			{ id: "custom", repositoryIds: ["example-core"], custom: "retain" },
		],
		custom: true,
	});
	const entry = f.entry();
	assert.equal(
		preview(f.root, { entries: [entry] }, options).status,
		"conflict",
	);
	const request = reviewed(f.root, [entry], {
		workflowReplacements: { "example-core": [entry.id] },
	});
	assert.equal(save(f.root, request, options).status, "saved");
	assert.deepEqual(JSON.parse(f.read("project/workflows.json")), {
		implementationStages: [
			{ id: "custom", repositoryIds: [entry.id], custom: "retain" },
		],
		custom: true,
	});
});

test("duplicate IDs, URLs, and overlapping paths in pending or saved records conflict", () => {
	const f = fixture({ examples: false });
	const a = f.entry();
	const b = f.entry("beta");
	for (const changed of [
		{ ...b, id: a.id },
		{ ...b, url: a.url },
		{ ...b, path: a.path },
	])
		assert.equal(
			preview(f.root, { entries: [a, changed] }, options).status,
			"conflict",
		);
	assert.equal(
		preview(f.root, { entries: [a, a] }, options).status,
		"conflict",
	);
	assert.equal(save(f.root, reviewed(f.root, [a]), options).status, "saved");
	assert.equal(
		preview(f.root, { entries: [{ ...b, url: a.url }] }, options).status,
		"conflict",
	);
});

test("reject escaping, symlink, nonempty, and tracked-file destinations before mutation", () => {
	const f = fixture({ examples: false });
	const entry = f.entry();
	for (const local of [
		"../outside",
		"modules/../outside",
		"/tmp/outside",
		".git/evil",
	])
		assert.equal(
			preview(f.root, { entries: [{ ...entry, path: local }] }, options).status,
			"conflict",
		);
	fs.mkdirSync(path.join(f.root, "modules"));
	fs.symlinkSync(f.dir, path.join(f.root, "modules/link"));
	assert.equal(
		preview(
			f.root,
			{ entries: [{ ...entry, path: "modules/link/repo" }] },
			options,
		).status,
		"conflict",
	);
	fs.mkdirSync(path.join(f.root, entry.path));
	fs.writeFileSync(path.join(f.root, entry.path, "work"), "preserve");
	assert.equal(
		preview(f.root, { entries: [entry] }, options).status,
		"conflict",
	);
	assert.equal(
		fs.readFileSync(path.join(f.root, entry.path, "work"), "utf8"),
		"preserve",
	);
});

test("clean URL canonicalization keeps host and unknown-host path identity; rejects secrets without echo", () => {
	assert.equal(
		normalizeUrl("github.com:Owner/Repo.git"),
		normalizeUrl("https://github.com/owner/repo"),
	);
	assert.equal(
		normalizeUrl("ssh://git@example.com/Owner/Repo.git"),
		normalizeUrl("https://example.com/Owner/Repo"),
	);
	assert.notEqual(
		normalizeUrl("https://a.example/Owner/Repo"),
		normalizeUrl("https://b.example/Owner/Repo"),
	);
	assert.notEqual(
		normalizeUrl("https://a.example/Owner/Repo"),
		normalizeUrl("https://a.example/owner/repo"),
	);
	const f = fixture();
	const entry = f.entry();
	for (const url of [
		"https://token-secret@example.com/owner/repo",
		"ssh://git:token-secret@host/repo",
		"https://host/repo?token=token-secret",
		"ext::token-secret",
		"--upload-pack=token-secret",
	]) {
		const result = preview(f.root, { entries: [{ ...entry, url }] });
		assert.equal(result.status, "conflict");
		assert.doesNotMatch(JSON.stringify(result), /token-secret/);
	}
});

test("CLI requires an explicit operation and refuses malformed or secret requests safely", () => {
	const f = fixture();
	const script = new URL("./add-project.mjs", import.meta.url).pathname;
	const request = path.join(f.dir, "request.json");
	fs.writeFileSync(request, JSON.stringify({ entries: [] }));
	const empty = spawnSync(
		process.execPath,
		[script, "save", "--root", f.root, "--request", request],
		{ encoding: "utf8" },
	);
	assert.equal(empty.status, 0);
	assert.equal(JSON.parse(empty.stdout).status, "empty");
	fs.writeFileSync(request, '{"secret":"should-not-echo"');
	const malformed = spawnSync(
		process.execPath,
		[script, "preview", "--root", f.root, "--request", request],
		{ encoding: "utf8" },
	);
	assert.equal(malformed.status, 1);
	assert.doesNotMatch(malformed.stdout, /should-not-echo/);
});

test("malformed and modified template .gitmodules are conflicts, never cleanup candidates", () => {
	const f = fixture();
	const entry = f.entry();
	f.write(".gitmodules", "[broken\n");
	assert.equal(
		preview(f.root, { entries: [entry] }, options).status,
		"conflict",
	);
	f.write(
		".gitmodules",
		fs.readFileSync(new URL("../.gitmodules.example", import.meta.url), "utf8"),
	);
	git(
		f.root,
		"config",
		"--file",
		".gitmodules",
		"submodule.modules/example-core.branch",
		"custom",
	);
	assert.equal(
		preview(f.root, { entries: [entry] }, options).status,
		"conflict",
	);
	assert.match(f.read(".gitmodules"), /branch = custom/);
});

test("empty preview proposes no formatting writes and optional arrays remain honest", () => {
	const f = fixture({ examples: false });
	f.write("project/repositories.json", '{"repositories":[]}');
	const result = preview(f.root, { entries: [] }, options);
	assert.equal(result.status, "preview");
	assert.deepEqual(result.effects.files, []);
	assert.deepEqual(result.effects.index, []);
	assert.deepEqual(result.effects.removeExamples, []);
	const entry = f.entry();
	entry.artifactDirectories.custom = 1;
	assert.equal(
		preview(f.root, { entries: [entry] }, options).status,
		"conflict",
	);
});
