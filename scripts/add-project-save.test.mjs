import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { afterEach, test } from "node:test";
import { preview, save } from "./add-project.mjs";
import {
	cleanupTemporaryDirs,
	fixture,
	git,
	options,
	reviewed,
} from "./add-project-fixture.mjs";

afterEach(cleanupTemporaryDirs);

test("preview and empty Save leave configuration, Git index, and examples untouched", () => {
	const f = fixture();
	const entry = f.entry();
	const before = git(f.root, "status", "--porcelain=v1");
	const result = preview(f.root, { entries: [entry] }, options);
	assert.equal(result.status, "preview");
	assert.equal(result.effects.removeExamples.length, 3);
	assert.equal(fs.existsSync(path.join(f.root, entry.path)), false);
	assert.equal(save(f.root, { entries: [] }, options).status, "empty");
	assert.equal(git(f.root, "status", "--porcelain=v1"), before);
	assert.equal(
		JSON.parse(f.read("project/repositories.json")).repositories.length,
		3,
	);
});

test("multi-add clones, registers real submodules, reports revisions and removes exact examples", () => {
	const f = fixture();
	const entries = [f.entry("alpha"), f.entry("beta")];
	const result = save(f.root, reviewed(f.root, entries), options);
	assert.equal(result.status, "saved", result.error);
	assert.deepEqual(
		result.repositories.map((state) => state.state),
		["registered", "registered"],
	);
	for (const entry of entries) {
		const revision = git(path.join(f.root, entry.path), "rev-parse", "HEAD");
		assert.match(
			git(f.root, "ls-files", "--stage", "--", entry.path),
			new RegExp(`160000 ${revision}`),
		);
		assert.equal(
			git(
				f.root,
				"config",
				"--file",
				".gitmodules",
				"--get",
				`submodule.${entry.path}.url`,
			),
			entry.url,
		);
		assert.match(
			git(f.root, "submodule", "status", "--", entry.path),
			new RegExp(revision),
		);
	}
	assert.deepEqual(
		JSON.parse(f.read("project/repositories.json")).repositories,
		entries,
	);
	assert.deepEqual(
		JSON.parse(f.read("project/workflows.json")).implementationStages,
		[],
	);
	assert.doesNotMatch(f.read(".gitmodules"), /example-/);
	assert.equal(git(f.root, "rev-list", "--count", "HEAD"), "1");
	assert.equal(
		save(f.root, reviewed(f.root, entries), options).status,
		"saved",
	);
});

test("unrelated staged and unstaged changes, including mixed .gitmodules, survive", () => {
	const f = fixture({ examples: false });
	const entry = f.entry();
	f.write("notes", "staged\n");
	git(f.root, "add", "notes");
	f.write("notes", "working\n");
	f.write(".gitmodules", "# staged comment\n[custom]\n\tkeep = staged\n");
	git(f.root, "add", ".gitmodules");
	f.write(".gitmodules", "# working comment\n[custom]\n\tkeep = working\n");
	const result = save(f.root, reviewed(f.root, [entry]), options);
	assert.equal(result.status, "saved", result.error);
	assert.equal(git(f.root, "show", ":notes"), "staged");
	assert.equal(f.read("notes"), "working\n");
	assert.match(git(f.root, "show", ":.gitmodules"), /keep = staged/);
	assert.doesNotMatch(git(f.root, "show", ":.gitmodules"), /working comment/);
	assert.match(f.read(".gitmodules"), /keep = working/);
	assert.match(git(f.root, "show", ":.gitmodules"), /modules\/alpha/);
});

test("B failure keeps A registered and examples; fresh preview retries only missing B", () => {
	const f = fixture();
	const first = f.entry();
	const missing = path.join(f.dir, "later");
	const second = f.entry("beta", missing);
	const result = save(f.root, reviewed(f.root, [first, second]), options);
	assert.equal(result.status, "incomplete");
	assert.equal(result.repositories[0].state, "registered");
	assert.equal(result.repositories[1].state, "failed");
	assert.equal(
		JSON.parse(f.read("project/repositories.json")).repositories.length,
		3,
	);
	assert.match(f.read(".gitmodules"), /example-core/);
	f.remote("later");
	const before = git(path.join(f.root, first.path), "rev-parse", "HEAD");
	const retry = save(f.root, reviewed(f.root, [first, second]), options);
	assert.equal(retry.status, "saved", retry.error);
	assert.equal(git(path.join(f.root, first.path), "rev-parse", "HEAD"), before);
	assert.equal(f.read(".gitmodules").match(/path = modules\/alpha/g).length, 1);
});

test("failure after clone keeps an owned checkout that can finish registration on retry", () => {
	const f = fixture();
	const entry = f.entry();
	const result = save(f.root, reviewed(f.root, [entry]), {
		...options,
		beforeRegister() {
			throw new Error("Injected registration failure");
		},
	});
	assert.equal(result.status, "incomplete");
	assert.equal(result.repositories[0].state, "checkout-ready");
	assert.equal(
		save(f.root, reviewed(f.root, [entry]), options).status,
		"saved",
	);
});

test("materially changed cleanup returns a revised preview without cloning or overwriting edits", () => {
	const f = fixture();
	const entry = f.entry();
	const request = reviewed(f.root, [entry]);
	const config = JSON.parse(f.read("project/repositories.json"));
	config.custom = "intervening";
	config.repositories[0].purpose = "A retained real repository";
	f.write("project/repositories.json", config);
	const result = save(f.root, request, options);
	assert.equal(result.status, "conflict");
	assert.equal(result.preview.status, "preview");
	assert.equal(fs.existsSync(path.join(f.root, entry.path)), false);
	assert.equal(
		save(f.root, { ...request, token: result.preview.token }, options).status,
		"saved",
	);
	assert.equal(
		JSON.parse(f.read("project/repositories.json")).custom,
		"intervening",
	);
});

test("write failure restores only owned JSON and retains examples and successful registrations", () => {
	const f = fixture();
	const entry = f.entry();
	const original = f.read("project/workflows.json");
	const result = save(f.root, reviewed(f.root, [entry]), {
		...options,
		beforeWrite(file) {
			if (file === "project/repositories.json")
				throw new Error("Injected write failure");
		},
	});
	assert.equal(result.status, "incomplete");
	assert.equal(f.read("project/workflows.json"), original);
	assert.equal(
		JSON.parse(f.read("project/repositories.json")).repositories.length,
		3,
	);
	assert.match(f.read(".gitmodules"), /example-core/);
	assert.deepEqual(result.restoredFiles, ["project/workflows.json"]);
	assert.equal(
		save(f.root, reviewed(f.root, [entry]), options).status,
		"saved",
	);
});

test("concurrent newer JSON is never overwritten by failure recovery", () => {
	const f = fixture();
	const entry = f.entry();
	const result = save(f.root, reviewed(f.root, [entry]), {
		...options,
		beforeWrite(file) {
			if (file === "project/repositories.json") {
				f.write("project/workflows.json", {
					implementationStages: [],
					newer: true,
				});
				throw new Error("Injected");
			}
		},
	});
	assert.equal(result.status, "incomplete");
	assert.equal(JSON.parse(f.read("project/workflows.json")).newer, true);
	assert.deepEqual(result.restoredFiles, []);
});
