import fs from "node:fs";
import path from "node:path";
import {
	checkoutState,
	editModules,
	indexEntry,
	moduleRecords,
	ownedMarker,
	replace,
	run,
	stageModules,
} from "./add-project-git.mjs";
import { prepare, preview } from "./add-project-prepare.mjs";
import {
	contained,
	fail,
	MODULES,
	normalizeUrl,
	PROFILE,
	read,
	WORKFLOWS,
} from "./add-project-validate.mjs";

/** Save only the exact preview the user reviewed. Partial Git work is retained for retry. */
export function save(rootInput, request, options = {}) {
	let prepared;
	try {
		prepared = prepare(rootInput, request, options);
	} catch (error) {
		return {
			status: "conflict",
			error:
				error instanceof SyntaxError
					? "Invalid configuration JSON."
					: error.message,
			changedFiles: [],
			restoredFiles: [],
		};
	}
	if (!prepared.entries.length)
		return {
			status: "empty",
			repositories: [],
			changedFiles: [],
			restoredFiles: [],
		};
	if (!request.token || request.token !== prepared.token)
		return {
			status: "conflict",
			error:
				"A current reviewed preview token is required; review this preview before choosing Save again.",
			preview: preview(rootInput, request, options),
			changedFiles: [],
			restoredFiles: [],
		};
	const { root, entries, original, next, indexText, removals } = prepared;
	const states = prepared.states.map((state) => ({ ...state }));
	const changedFiles = [];
	const restoredFiles = [];
	const createdPaths = [];
	const configWritten = [];
	const initialIndexEntries = Object.fromEntries(
		[MODULES, ...entries.map((entry) => entry.path)].map((file) => [
			file,
			indexEntry(root, file),
		]),
	);
	const initialPaths = new Set(
		entries
			.filter((entry) => fs.existsSync(path.join(root, entry.path)))
			.map((entry) => entry.path),
	);
	const actualIndexEffects = () =>
		Object.keys(initialIndexEntries).filter(
			(file) => indexEntry(root, file) !== initialIndexEntries[file],
		);
	let currentModules = original[MODULES];
	let currentIndex = indexEntry(root, MODULES);
	let currentIndexText = indexText;
	let active = -1;
	let cleanupSnapshot = null;
	try {
		for (let i = 0; i < entries.length; i++) {
			active = i;
			const entry = entries[i];
			const state = states[i];
			if (state.state === "registered") continue;
			for (const file of [PROFILE, WORKFLOWS])
				if (read(path.join(root, file)) !== original[file])
					fail(`Concurrent change to ${file}; review a fresh preview.`);
			if (
				read(path.join(root, MODULES)) !== currentModules ||
				indexEntry(root, MODULES) !== currentIndex
			)
				fail("Concurrent .gitmodules change; stop and review before retrying.");
			if (state.state !== "checkout-ready") {
				const gitDir = run(root, ["rev-parse", "--absolute-git-dir"]);
				const metadata = contained(gitDir, `modules/${entry.path}`);
				if (fs.existsSync(metadata))
					fail(
						"Existing submodule Git metadata conflicts; inspect recovery before retrying.",
					);
				fs.mkdirSync(path.dirname(metadata), { recursive: true });
				const marker = ownedMarker(root, entry);
				fs.mkdirSync(path.dirname(marker), { recursive: true });
				fs.writeFileSync(marker, normalizeUrl(entry.url, options));
				const destination = contained(root, entry.path, { module: true });
				fs.mkdirSync(path.dirname(destination), { recursive: true });
				state.state = "cloning";
				options.onProgress?.({ ...state });
				run(root, [
					...(options.allowLocal ? ["-c", "protocol.file.allow=always"] : []),
					"clone",
					"--no-recurse-submodules",
					"--separate-git-dir",
					metadata,
					"--",
					entry.url,
					destination,
				]);
				createdPaths.push(entry.path);
				state.revision = run(destination, ["rev-parse", "--verify", "HEAD"]);
				state.state = "checkout-ready";
			}
			options.beforeRegister?.(entry);
			if (
				read(path.join(root, MODULES)) !== currentModules ||
				indexEntry(root, MODULES) !== currentIndex
			)
				fail(
					"Concurrent .gitmodules change during clone; checkout retained for retry.",
				);
			if (indexEntry(root, entry.path) !== initialIndexEntries[entry.path])
				fail(
					"Concurrent destination index change; preserve staged work and resolve before retrying.",
				);
			checkoutState(root, entry, options);
			const modules = editModules(currentModules, [entry], []);
			replace(root, MODULES, modules, currentModules);
			currentModules = modules;
			if (!changedFiles.includes(MODULES)) changedFiles.push(MODULES);
			currentIndexText = editModules(currentIndexText, [entry], []);
			stageModules(root, currentIndexText, currentIndex);
			currentIndex = indexEntry(root, MODULES);
			run(root, [
				"update-index",
				"--add",
				"--cacheinfo",
				`160000,${state.revision},${entry.path}`,
			]);
			const section =
				moduleRecords(currentModules).find(
					(record) => record.path === entry.path,
				)?.section ?? `submodule.${entry.path}`;
			run(root, ["config", `${section}.url`, entry.url]);
			run(root, ["config", `${section}.active`, "true"]);
			state.state = "registered";
			options.onProgress?.({ ...state });
		}
		active = -1;
		// Configuration is published only after every checkout and registration succeeded.
		for (const entry of entries) checkoutState(root, entry, options);
		for (const file of [PROFILE, WORKFLOWS])
			if (read(path.join(root, file)) !== original[file])
				fail(
					`Concurrent change to ${file}; registered repositories retained for retry.`,
				);
		if (
			read(path.join(root, MODULES)) !== currentModules ||
			indexEntry(root, MODULES) !== currentIndex
		)
			fail("Concurrent .gitmodules change before cleanup.");
		for (const file of [WORKFLOWS, PROFILE]) {
			if (next[file] === original[file]) continue;
			options.beforeWrite?.(file);
			replace(root, file, next[file], original[file]);
			configWritten.push(file);
			changedFiles.push(file);
		}
		const finalModules = editModules(currentModules, [], removals);
		cleanupSnapshot = {
			working: currentModules,
			index: currentIndex,
			indexText: currentIndexText,
			next: finalModules,
			stagedNext: editModules(currentIndexText, [], removals),
		};
		options.beforeWrite?.(MODULES);
		replace(root, MODULES, finalModules, currentModules);
		currentModules = finalModules;
		stageModules(root, cleanupSnapshot.stagedNext, currentIndex);
		cleanupSnapshot.writtenIndex = indexEntry(root, MODULES);
		for (const entry of entries) checkoutState(root, entry, options);
		return {
			status: "saved",
			repositories: states,
			changedFiles,
			restoredFiles,
			createdPaths,
			indexEffects: actualIndexEffects(),
			setupActions: entries.flatMap((entry) =>
				[entry.agentGuide, ...Object.values(entry.artifactDirectories)]
					.filter((relative) => !fs.existsSync(path.join(root, relative)))
					.map((relative) => `Unverified or missing: ${relative}`),
			),
			recovery: [],
		};
	} catch (error) {
		// Undo only the final cleanup, retaining successful new registrations.
		const recoveryErrors = [];
		try {
			if (cleanupSnapshot) {
				if (read(path.join(root, MODULES)) === cleanupSnapshot.next) {
					replace(root, MODULES, cleanupSnapshot.working, cleanupSnapshot.next);
					restoredFiles.push(MODULES);
				}
				if (
					cleanupSnapshot.writtenIndex &&
					indexEntry(root, MODULES) === cleanupSnapshot.writtenIndex
				)
					stageModules(
						root,
						cleanupSnapshot.indexText,
						cleanupSnapshot.writtenIndex,
					);
			}
		} catch {
			recoveryErrors.push(
				"Could not restore final .gitmodules cleanup; inspect working-tree and index references before retrying.",
			);
		}
		for (const file of configWritten.reverse()) {
			try {
				if (read(path.join(root, file)) === next[file]) {
					replace(root, file, original[file], next[file]);
					restoredFiles.push(file);
				}
			} catch {
				recoveryErrors.push(
					`Could not restore ${file}; inspect the actual configuration before retrying.`,
				);
			}
		}
		for (let i = 0; i < entries.length; i++) {
			try {
				states[i] = checkoutState(root, entries[i], options);
			} catch {
				states[i] = { ...states[i], state: "needs-recovery" };
			}
		}
		if (active >= 0 && states[active].state === "pending")
			states[active].state = "failed";
		return {
			status: "incomplete",
			error:
				error instanceof SyntaxError
					? "Invalid configuration JSON."
					: error.message,
			repositories: states,
			changedFiles: [...new Set(changedFiles)].filter((file) => {
				try {
					return read(path.join(root, file)) !== original[file];
				} catch {
					return true;
				}
			}),
			restoredFiles,
			createdPaths: entries
				.filter(
					(entry) =>
						!initialPaths.has(entry.path) &&
						fs.existsSync(path.join(root, entry.path)),
				)
				.map((entry) => entry.path),
			indexEffects: (() => {
				try {
					return actualIndexEffects();
				} catch {
					return ["Unknown — inspect Git index"];
				}
			})(),
			recovery: [
				...recoveryErrors,
				"Keep accepted entries. Inspect the reported checkouts, .gitmodules, and Git index; request a new preview and Save to resume. No existing checkout or unrelated index entry was reset.",
			],
		};
	}
}
