import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
	contained,
	digest,
	fail,
	MODULES,
	normalizeUrl,
	read,
} from "./add-project-validate.mjs";

export const run = (root, args, options = {}) => {
	// Hooks export repository-local variables; every operation here selects its
	// repository by cwd, including checkouts whose Git metadata lives elsewhere.
	const environment = { ...process.env, ...options.env };
	for (const key of [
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
		delete environment[key];
	const result = spawnSync("git", ["-c", "core.hooksPath=/dev/null", ...args], {
		cwd: root,
		encoding: "utf8",
		env: {
			...environment,
			GIT_TERMINAL_PROMPT: "0",
			GIT_CONFIG_NOSYSTEM: "1",
		},
		input: options.input,
	});
	if (result.status !== 0 && !options.optional)
		fail(
			`Git operation failed (${args[0]}); check repository access and local Git state.`,
		);
	return result.status === 0
		? options.raw
			? result.stdout
			: result.stdout.trimEnd()
		: null;
};

export function indexEntry(root, name) {
	return run(root, ["ls-files", "--stage", "--", name]);
}

export function indexedText(root, name) {
	const entry = indexEntry(root, name);
	if (!entry) return null;
	if (!entry.startsWith("100644 ") && !entry.startsWith("100755 "))
		fail("Resolve nonregular or unmerged configuration index entries first.");
	if (entry.split("\n").length !== 1 || !entry.includes(" 0\t"))
		fail("Resolve unmerged configuration entries first.");
	return run(root, ["show", `:${name}`], { raw: true });
}

function configRead(text, key) {
	if (text === null) return null;
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "add-project-config-"));
	try {
		const name = path.join(dir, "config");
		fs.writeFileSync(name, text);
		return run(dir, ["config", "--file", name, "--get", key], {
			optional: true,
		});
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
}

export function moduleRecords(text) {
	if (text === null || !text.trim()) return [];
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "add-project-config-"));
	try {
		const name = path.join(dir, "config");
		fs.writeFileSync(name, text);
		run(dir, ["config", "--file", name, "--list"]);
		const result = run(
			dir,
			["config", "--file", name, "--get-regexp", "^submodule\\..*\\.path$"],
			{ optional: true },
		);
		return result
			? result.split("\n").map((line) => {
					const split = line.indexOf(" ");
					const key = line.slice(0, split);
					const section = key.slice(0, -5);
					return {
						section,
						path: line.slice(split + 1),
						url: configRead(text, `${section}.url`),
						keys: run(dir, [
							"config",
							"--file",
							name,
							"--name-only",
							"--get-regexp",
							`^${section.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\.`,
						]).split("\n"),
					};
				})
			: [];
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
}

export function editModules(text, entries, removals) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "add-project-config-"));
	try {
		const name = path.join(dir, "config");
		// git config --remove-section also discards trailing comments. Remove only
		// reviewed template headers/keys, retaining every standalone/inline comment.
		const sections = new Set(
			moduleRecords(text)
				.filter((record) => removals.includes(record.path))
				.map((record) => record.section),
		);
		let removing = false;
		const cleaned = (text ?? "")
			.split("\n")
			.flatMap((line) => {
				if (/^\s*\[/.test(line)) {
					const header = line.match(
						/^\s*\[submodule\s+("(?:[^"\\]|\\.)*")\]([\s\S]*)$/i,
					);
					const legacy = line.match(/^\s*\[submodule\.([^\]]+)\]([\s\S]*)$/i);
					const section = header
						? `submodule.${JSON.parse(header[1])}`
						: legacy
							? `submodule.${legacy[1]}`
							: null;
					removing = sections.has(section);
					if (removing)
						return (header?.[2] ?? legacy?.[2] ?? "").trim()
							? [(header?.[2] ?? legacy?.[2] ?? "").trimStart()]
							: [];
				}
				if (removing && /^\s*(?:path|url)\s*=/i.test(line)) {
					let quoted = false;
					let escaped = false;
					for (let i = 0; i < line.length; i++) {
						const character = line[i];
						if (escaped) {
							escaped = false;
							continue;
						}
						if (character === "\\") {
							escaped = true;
							continue;
						}
						if (character === '"') quoted = !quoted;
						if (!quoted && (character === "#" || character === ";"))
							return [line.slice(i)];
					}
					return [];
				}
				return [line];
			})
			.join("\n");
		fs.writeFileSync(name, cleaned);
		for (const entry of entries) {
			const existing = moduleRecords(fs.readFileSync(name, "utf8")).find(
				(record) => record.path === entry.path,
			);
			const section = existing?.section ?? `submodule.${entry.path}`;
			run(dir, ["config", "--file", name, `${section}.path`, entry.path]);
			run(dir, ["config", "--file", name, `${section}.url`, entry.url]);
		}
		return fs.readFileSync(name, "utf8");
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
}

export function checkoutState(root, entry, options) {
	const location = contained(root, entry.path, { module: true });
	const registered = moduleRecords(read(path.join(root, MODULES))).find(
		(record) => record.path === entry.path,
	);
	const indexed = indexEntry(root, entry.path);
	const exists = fs.existsSync(location);
	const revision =
		exists && fs.existsSync(path.join(location, ".git"))
			? run(location, ["rev-parse", "--verify", "HEAD"], { optional: true })
			: null;
	const remote = revision
		? run(location, ["remote", "get-url", "origin"], { optional: true })
		: null;
	const matching =
		remote &&
		normalizeUrl(remote, options) === normalizeUrl(entry.url, options);
	if (
		registered &&
		(!registered.url ||
			normalizeUrl(registered.url, options) !==
				normalizeUrl(entry.url, options))
	)
		fail("Conflicting submodule URL; resolve the existing registration first.");
	if (indexed && !indexed.startsWith("160000 "))
		fail("Repository destination conflicts with tracked files.");
	if (
		indexed &&
		(!registered ||
			!revision ||
			!matching ||
			!indexed.includes(` ${revision} 0\t`))
	)
		fail(
			"Existing gitlink, registration, checkout, or revision conflicts; resolve before saving.",
		);
	if (exists && fs.readdirSync(location).length && !indexed) {
		const marker = ownedMarker(root, entry);
		if (
			!revision ||
			!matching ||
			read(marker) !== normalizeUrl(entry.url, options)
		)
			fail("Nonempty unregistered destination will not be adopted.");
	}
	const localUrl = run(
		root,
		[
			"config",
			"--get",
			`${registered?.section ?? `submodule.${entry.path}`}.url`,
		],
		{ optional: true },
	);
	if (
		localUrl &&
		normalizeUrl(localUrl, options) !== normalizeUrl(entry.url, options)
	)
		fail("Local submodule configuration conflicts with the accepted URL.");
	return {
		id: entry.id,
		path: entry.path,
		revision,
		state:
			indexed && localUrl
				? "registered"
				: revision
					? "checkout-ready"
					: "pending",
	};
}

export function ownedMarker(root, entry) {
	const gitDir = run(root, ["rev-parse", "--absolute-git-dir"]);
	return contained(gitDir, `add-project/${digest(entry.path)}`);
}

export function replace(root, file, value, expected) {
	const target = contained(root, file);
	if (read(target) !== expected)
		fail(`Concurrent change to ${file}; review a fresh preview.`);
	if (value === null) {
		if (expected !== null) fs.unlinkSync(target);
		return;
	}
	const temporary = `${target}.add-project-${randomUUID()}`;
	try {
		fs.writeFileSync(temporary, value, {
			flag: "wx",
			mode: fs.existsSync(target) ? fs.statSync(target).mode : 0o644,
		});
		fs.renameSync(temporary, target);
	} finally {
		if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
	}
}

export function stageModules(root, text, expectedIndex) {
	if (indexEntry(root, MODULES) !== expectedIndex)
		fail(
			"Concurrent .gitmodules index change; review recovery before retrying.",
		);
	const object = run(root, ["hash-object", "-w", "--stdin"], { input: text });
	run(root, [
		"update-index",
		"--add",
		"--cacheinfo",
		`${expectedIndex?.split(" ")[0] || "100644"},${object},${MODULES}`,
	]);
}
