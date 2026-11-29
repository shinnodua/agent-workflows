import fs from "node:fs";
import path from "node:path";
import {
	checkoutState,
	editModules,
	indexEntry,
	indexedText,
	moduleRecords,
	run,
} from "./add-project-git.mjs";
import {
	contained,
	digest,
	fail,
	files,
	isTemplate,
	json,
	MODULES,
	normalizeUrl,
	own,
	PROFILE,
	read,
	stable,
	templateProfiles,
	validateEntry,
	WORKFLOWS,
} from "./add-project-validate.mjs";

export function prepare(rootInput, request, options = {}) {
	const root = fs.realpathSync(rootInput);
	if (!request || !Array.isArray(request.entries))
		fail("Request must contain entries[].");
	if (run(root, ["rev-parse", "--show-toplevel"]) !== root)
		fail("Target must be the parent Git workspace root.");
	for (const file of files) contained(root, file);
	const original = Object.fromEntries(
		files.map((file) => [file, read(path.join(root, file))]),
	);
	const profile = JSON.parse(
		original[PROFILE] ?? fail("Repository profile is missing."),
	);
	if (!Array.isArray(profile.repositories))
		fail("Profile requires repositories[].");
	const entries = request.entries;
	for (const [i, entry] of entries.entries()) {
		validateEntry(root, entry, options);
		if (
			entries
				.slice(0, i)
				.some(
					(pending) =>
						pending.id === entry.id ||
						normalizeUrl(pending.url, options) ===
							normalizeUrl(entry.url, options) ||
						pending.path === entry.path ||
						pending.path.startsWith(`${entry.path}/`) ||
						entry.path.startsWith(`${pending.path}/`),
				)
		)
			fail("Duplicate pending repository identity, URL, or path.");
	}
	const explicit = request.removeExamples ?? [];
	if (!Array.isArray(explicit) || explicit.some((id) => typeof id !== "string"))
		fail("removeExamples must be an array of reviewed IDs.");
	const remove = entries.length
		? profile.repositories.filter(
				(entry) => isTemplate(entry) || explicit.includes(entry.id),
			)
		: [];
	if (
		explicit.some(
			(id) =>
				!profile.repositories.some(
					(entry) =>
						entry.id === id &&
						(templateProfiles.some((shipped) => shipped.id === entry.id) ||
							templateProfiles.some(
								(shipped) =>
									normalizeUrl(shipped.url, options) ===
									normalizeUrl(entry.url, options),
							)),
				),
		)
	)
		fail("Cleanup selections must name existing template-like entries.");
	const retained = profile.repositories.filter(
		(entry) => !remove.includes(entry),
	);
	const all = [...retained];
	for (const entry of entries) {
		const match = all.find(
			(saved) => saved.id === entry.id && stable(saved) === stable(entry),
		);
		if (match && retained.includes(match)) continue;
		for (const saved of all) {
			if (
				saved.id === entry.id ||
				normalizeUrl(saved.url, options) === normalizeUrl(entry.url, options) ||
				saved.path === entry.path ||
				saved.path.startsWith(`${entry.path}/`) ||
				entry.path.startsWith(`${saved.path}/`)
			)
				fail(
					"Duplicate or overlapping repository identity, URL, or path; resolve before saving.",
				);
		}
		all.push(entry);
	}
	const records = moduleRecords(original[MODULES]);
	if (new Set(records.map((record) => record.path)).size !== records.length)
		fail("Duplicate .gitmodules paths require resolution before saving.");
	const indexText = indexedText(root, MODULES);
	for (const removed of remove) {
		if (indexEntry(root, removed.path))
			fail(
				"Template cleanup would remove a registered checkout; resolve it explicitly first.",
			);
		for (const record of [...records, ...moduleRecords(indexText)].filter(
			(item) => item.path === removed.path,
		))
			if (
				record.url !== removed.url ||
				record.section !== `submodule.${removed.path}` ||
				record.keys.length !== 2
			)
				fail(
					"Template .gitmodules reference was modified; resolve it explicitly first.",
				);
	}
	for (const entry of entries) {
		for (const record of [...records, ...moduleRecords(indexText)]) {
			if (
				record.path !== entry.path &&
				(record.path.startsWith(`${entry.path}/`) ||
					entry.path.startsWith(`${record.path}/`) ||
					(record.url &&
						normalizeUrl(record.url, options) ===
							normalizeUrl(entry.url, options)))
			)
				fail("Submodule registration conflicts with the reviewed repository.");
			if (
				record.path === entry.path &&
				normalizeUrl(record.url, options) !== normalizeUrl(entry.url, options)
			)
				fail("Submodule URL conflicts with the reviewed repository.");
		}
	}
	const states = entries.map((entry) => checkoutState(root, entry, options));
	const removedIds = remove.map((entry) => entry.id);
	let workflows =
		original[WORKFLOWS] === null ? null : JSON.parse(original[WORKFLOWS]);
	if (workflows && removedIds.length) {
		if (!Array.isArray(workflows.implementationStages))
			fail("Workflow implementationStages must be an array.");
		workflows = {
			...workflows,
			implementationStages: workflows.implementationStages.flatMap((stage) => {
				const affected =
					stage.repositoryIds?.filter((id) => removedIds.includes(id)) ?? [];
				if (!affected.length) return [stage];
				const templateId = {
					shared: "example-core",
					backend: "example-service",
					frontend: "example-web",
				}[stage.id];
				const exact =
					stable(stage) ===
					stable({
						id: stage.id,
						repositoryIds: [templateId],
						parallel: stage.id === "frontend",
						...(stage.id === "frontend"
							? {
									condition:
										"Run after required shared contracts and APIs are available locally.",
								}
							: {}),
					});
				if (
					exact &&
					affected.every((id) => !own(request.workflowReplacements ?? {}, id))
				)
					return [];
				const repositoryIds = stage.repositoryIds.flatMap((id) => {
					if (!removedIds.includes(id)) return [id];
					const replacements = request.workflowReplacements?.[id];
					if (
						!Array.isArray(replacements) ||
						replacements.some(
							(replacement) => !all.some((entry) => entry.id === replacement),
						)
					)
						fail(
							"Custom workflow references require reviewed workflowReplacements arrays.",
						);
					return replacements;
				});
				return [{ ...stage, repositoryIds: [...new Set(repositoryIds)] }];
			}),
		};
	}
	const removals = remove.map((entry) => entry.path);
	const next = entries.length
		? {
				[PROFILE]: json({ ...profile, repositories: all }),
				[WORKFLOWS]: workflows === null ? null : json(workflows),
				[MODULES]: editModules(original[MODULES], entries, removals),
			}
		: { ...original };
	const effects = {
		repositories: entries.map((entry) => ({
			id: entry.id,
			url: entry.url,
			path: entry.path,
		})),
		removeExamples: removedIds,
		files: files.filter((file) => next[file] !== original[file]),
		index: entries.length
			? [MODULES, ...entries.map((entry) => entry.path)]
			: [],
		workflowReplacements: request.workflowReplacements ?? {},
	};
	const token = digest(
		stable({
			root,
			entries,
			effects,
			removedRecords: remove,
			workflowTouched:
				original[WORKFLOWS] === null
					? []
					: JSON.parse(original[WORKFLOWS]).implementationStages?.filter(
							(stage) =>
								stage.repositoryIds?.some((id) => removedIds.includes(id)),
						),
			index: indexEntry(root, MODULES),
			states,
		}),
	);
	return {
		root,
		entries,
		original,
		next,
		indexText,
		removals,
		effects,
		token,
		states,
	};
}

export function preview(root, request, options = {}) {
	try {
		const prepared = prepare(root, request, options);
		return {
			status: "preview",
			token: prepared.token,
			effects: prepared.effects,
			repositories: prepared.states,
			note: "Ready to save — not saved yet. Save clones and registers submodules; it creates no commits.",
		};
	} catch (error) {
		return {
			status: "conflict",
			error:
				error instanceof SyntaxError
					? "Invalid configuration JSON."
					: error.message,
		};
	}
}
