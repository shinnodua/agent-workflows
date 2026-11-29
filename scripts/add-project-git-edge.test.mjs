import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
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
	template,
} from "./add-project-fixture.mjs";

afterEach(cleanupTemporaryDirs);

test("mixed index blob whitespace is preserved exactly outside newly appended registrations", () => {
	const f = fixture({ examples: false });
	const original = "# staged trailing text\n\n\n";
	f.write(".gitmodules", original);
	git(f.root, "add", ".gitmodules");
	f.write(".gitmodules", "# work only\n");
	const entry = f.entry();
	assert.equal(
		save(f.root, reviewed(f.root, [entry]), options).status,
		"saved",
	);
	const result = spawnSync("git", ["show", ":.gitmodules"], {
		cwd: f.root,
		encoding: "utf8",
	});
	assert.ok(result.stdout.startsWith(original));
	assert.ok(f.read(".gitmodules").startsWith("# work only\n"));
});

test("final cleanup index conflict restores template references and JSON without overwriting new index work", () => {
	const f = fixture();
	const entry = f.entry();
	const result = save(f.root, reviewed(f.root, [entry]), {
		...options,
		beforeWrite(file) {
			if (file !== ".gitmodules") return;
			const staged = spawnSync("git", ["show", ":.gitmodules"], {
				cwd: f.root,
				encoding: "utf8",
			}).stdout;
			const object = spawnSync("git", ["hash-object", "-w", "--stdin"], {
				cwd: f.root,
				input: `${staged}# concurrent index\n`,
				encoding: "utf8",
			}).stdout.trim();
			git(
				f.root,
				"update-index",
				"--cacheinfo",
				`100644,${object},.gitmodules`,
			);
		},
	});
	assert.equal(result.status, "incomplete");
	assert.match(f.read(".gitmodules"), /example-core/);
	assert.match(git(f.root, "show", ":.gitmodules"), /concurrent index/);
	assert.equal(
		JSON.parse(f.read("project/repositories.json")).repositories.length,
		3,
	);
	assert.equal(result.repositories[0].state, "registered");
});

test("concurrent metadata changes during cloning stop registration and preserve the checkout", () => {
	const f = fixture();
	const entry = f.entry();
	const result = save(f.root, reviewed(f.root, [entry]), {
		...options,
		beforeRegister() {
			f.write(".gitmodules", `${f.read(".gitmodules")}# concurrent work\n`);
		},
	});
	assert.equal(result.status, "incomplete");
	assert.equal(result.repositories[0].state, "checkout-ready");
	assert.match(f.read(".gitmodules"), /concurrent work/);
	assert.equal(
		save(f.root, reviewed(f.root, [entry]), options).status,
		"saved",
	);
	assert.match(f.read(".gitmodules"), /concurrent work/);
});

test("unrelated intervening profile, workflow, and working .gitmodules edits merge without another Save", () => {
	const f = fixture();
	const entry = f.entry();
	const request = reviewed(f.root, [entry]);
	const config = JSON.parse(f.read("project/repositories.json"));
	config.custom = "newer";
	f.write("project/repositories.json", config);
	const workflows = JSON.parse(f.read("project/workflows.json"));
	workflows.custom = true;
	workflows.implementationStages.push({
		id: "independent",
		repositoryIds: [],
		custom: true,
	});
	f.write("project/workflows.json", workflows);
	f.write(
		".gitmodules",
		`${f.read(".gitmodules")}# preserve unrelated new comment\n`,
	);
	const result = save(f.root, request, options);
	assert.equal(result.status, "saved", result.error);
	assert.equal(JSON.parse(f.read("project/repositories.json")).custom, "newer");
	assert.equal(JSON.parse(f.read("project/workflows.json")).custom, true);
	assert.deepEqual(
		JSON.parse(f.read("project/workflows.json")).implementationStages,
		[{ id: "independent", repositoryIds: [], custom: true }],
	);
	assert.match(f.read(".gitmodules"), /preserve unrelated new comment/);
});

test("explicit reviewed cleanup accepts a modified known template identity with an HTTPS URL", () => {
	const f = fixture({ examples: false });
	const modified = structuredClone(template.repositories[0]);
	modified.url = "https://github.com/example/example-core.git";
	modified.purpose = "Changed";
	f.write("project/repositories.json", { repositories: [modified] });
	const entry = f.entry();
	const first = preview(f.root, { entries: [entry] }, options);
	assert.equal(first.status, "preview");
	assert.deepEqual(first.effects.removeExamples, []);
	const request = reviewed(f.root, [entry], { removeExamples: [modified.id] });
	assert.equal(save(f.root, request, options).status, "saved");
	assert.deepEqual(
		JSON.parse(f.read("project/repositories.json")).repositories,
		[entry],
	);
});

test("concurrent staged destination is preserved rather than overwritten with a gitlink", () => {
	const f = fixture();
	const entry = f.entry();
	let stagedObject;
	const result = save(f.root, reviewed(f.root, [entry]), {
		...options,
		beforeRegister() {
			stagedObject = git(f.root, "hash-object", "-w", "notes");
			git(
				f.root,
				"update-index",
				"--add",
				"--cacheinfo",
				`100644,${stagedObject},${entry.path}`,
			);
		},
	});
	assert.equal(result.status, "incomplete");
	assert.match(
		git(f.root, "ls-files", "--stage", "--", entry.path),
		new RegExp(`100644 ${stagedObject}`),
	);
	assert.equal(
		JSON.parse(f.read("project/repositories.json")).repositories.length,
		3,
	);
});

test("matching existing submodules with custom section names are reused without duplicate local configuration", () => {
	const f = fixture({ examples: false });
	const entry = f.entry();
	assert.equal(
		save(f.root, reviewed(f.root, [entry]), options).status,
		"saved",
	);
	git(
		f.root,
		"config",
		"--file",
		".gitmodules",
		"--rename-section",
		`submodule.${entry.path}`,
		"submodule.custom-name",
	);
	git(f.root, "add", ".gitmodules");
	git(
		f.root,
		"config",
		"--rename-section",
		`submodule.${entry.path}`,
		"submodule.custom-name",
	);
	const request = reviewed(f.root, [entry]);
	const result = save(f.root, request, options);
	assert.equal(result.status, "saved", result.error);
	assert.equal(result.repositories[0].state, "registered");
	assert.equal(
		git(f.root, "config", "--get", "submodule.custom-name.url"),
		entry.url,
	);
	const missing = spawnSync(
		"git",
		["config", "--get", `submodule.${entry.path}.url`],
		{ cwd: f.root },
	);
	assert.equal(missing.status, 1);
	assert.deepEqual(result.createdPaths, []);
});

test("concurrent target local configuration changes are conflicts and never overwritten", () => {
	const f = fixture();
	const entry = f.entry();
	const result = save(f.root, reviewed(f.root, [entry]), {
		...options,
		beforeRegister() {
			git(
				f.root,
				"config",
				`submodule.${entry.path}.url`,
				"https://other.example/other/repo",
			);
		},
	});
	assert.equal(result.status, "incomplete");
	assert.equal(
		git(f.root, "config", "--get", `submodule.${entry.path}.url`),
		"https://other.example/other/repo",
	);
	assert.equal(git(f.root, "ls-files", "--stage", "--", entry.path), "");
});

test("template cleanup retains standalone and inline comments in working and indexed .gitmodules", () => {
	const f = fixture();
	const entry = f.entry();
	const original = `${f
		.read(".gitmodules")
		.replace(
			'[submodule "modules/example-core"]',
			'[submodule "modules/example-core"] # keep header comment',
		)
		.replace(
			"path = modules/example-core",
			"path = modules/example-core # keep path comment",
		)}# keep trailing comment\n`;
	f.write(".gitmodules", original);
	git(f.root, "add", ".gitmodules");
	const result = save(f.root, reviewed(f.root, [entry]), options);
	assert.equal(result.status, "saved", result.error);
	for (const text of [
		f.read(".gitmodules"),
		git(f.root, "show", ":.gitmodules"),
	]) {
		assert.match(text, /keep header comment/);
		assert.match(text, /keep path comment/);
		assert.match(text, /keep trailing comment/);
		assert.doesNotMatch(text, /path = modules\/example-core/);
	}
});

test("save isolates repository-local Git hook variables from fixture clones", () => {
	const f = fixture();
	const entry = f.entry();
	const parentIndex = fs.readFileSync(path.join(f.root, ".git/index"));
	const helperUrl = new URL("./add-project.mjs", import.meta.url).href;
	const child = spawnSync(
		process.execPath,
		[
			"--input-type=module",
			"-e",
			`
		import { preview, save } from ${JSON.stringify(helperUrl)};
		const root = process.argv[1];
		const request = JSON.parse(process.argv[2]);
		const result = preview(root, request, { allowLocal: true });
		console.log(JSON.stringify(save(root, { ...request, token: result.token }, { allowLocal: true })));
	`,
			f.root,
			JSON.stringify({ entries: [entry] }),
		],
		{
			encoding: "utf8",
			env: {
				...process.env,
				GIT_INDEX_FILE: ".git/index",
				GIT_DIR: path.join(f.root, ".git"),
				GIT_WORK_TREE: f.root,
			},
		},
	);
	assert.equal(child.status, 0, child.stderr);
	const result = JSON.parse(child.stdout);
	assert.equal(result.status, "saved", result.error);
	assert.equal(
		git(path.join(f.root, entry.path), "rev-parse", "HEAD"),
		result.repositories[0].revision,
	);
	assert.notDeepEqual(
		fs.readFileSync(path.join(f.root, ".git/index")),
		parentIndex,
	);
	assert.match(
		git(f.root, "ls-files", "--stage", "--", entry.path),
		/^160000 /,
	);
});
