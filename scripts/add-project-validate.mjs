import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const PROFILE = "project/repositories.json";
export const WORKFLOWS = "project/workflows.json";
export const MODULES = ".gitmodules";
export const files = [PROFILE, WORKFLOWS, MODULES];
export const artifacts = ["plans", "designs", "research", "docs"];
export const own = (value, key) => Object.hasOwn(value, key);
export const hasControl = (value) =>
	[...value].some((character) => character.charCodeAt(0) < 32);
export const digest = (value) =>
	createHash("sha256").update(value).digest("hex");
export const json = (value) => `${JSON.stringify(value, null, "\t")}\n`;
export const fail = (message) => {
	throw new Error(message);
};
export const read = (name) =>
	fs.existsSync(name) ? fs.readFileSync(name, "utf8") : null;

/** Equivalent HTTPS/SSH forms share an identity; paths retain case on unknown hosts. */
export function normalizeUrl(value, { allowLocal = false } = {}) {
	if (
		typeof value !== "string" ||
		/\s/.test(value) ||
		hasControl(value) ||
		value.startsWith("-")
	)
		fail("Use a clean HTTPS or SSH repository URL without credentials.");
	if (allowLocal && path.isAbsolute(value))
		return `local:${path.resolve(value)}`;
	let host;
	let pathname;
	if (/^https:\/\//.test(value) || /^ssh:\/\//.test(value)) {
		let parsed;
		try {
			parsed = new URL(value);
		} catch {
			fail("Invalid repository URL.");
		}
		if (
			parsed.password ||
			(parsed.protocol === "https:" && parsed.username) ||
			parsed.search ||
			parsed.hash
		)
			fail(
				"Use a clean repository URL without embedded credentials, query, or fragment.",
			);
		host = parsed.host.toLowerCase();
		pathname = parsed.pathname;
		if (parsed.protocol === "ssh:" && parsed.port === "22")
			host = parsed.hostname.toLowerCase();
	} else {
		const scp = value.match(/^(?:[a-zA-Z0-9_.-]+@)?([a-zA-Z0-9.-]+):([^:]+)$/);
		if (!scp)
			fail("Use a clean HTTPS or SSH repository URL without credentials.");
		host = scp[1].toLowerCase();
		pathname = scp[2];
	}
	pathname = pathname.replace(/^\/+|\/+$/g, "").replace(/\.git$/, "");
	if (
		!host ||
		host.startsWith("-") ||
		!pathname ||
		pathname
			.split("/")
			.some((part) => !part || part === "." || part === "..") ||
		/[%\\]/.test(pathname)
	)
		fail("Invalid repository identity.");
	if (host === "github.com") pathname = pathname.toLowerCase();
	return `${host}/${pathname}`;
}

export function contained(root, relative, { module = false } = {}) {
	if (
		typeof relative !== "string" ||
		!relative ||
		path.isAbsolute(relative) ||
		relative.includes("\\") ||
		relative
			.split("/")
			.some((part) => !part || part === "." || part === "..") ||
		hasControl(relative)
	)
		fail("Paths must be normalized workspace-relative paths.");
	if (module && (!relative.startsWith("modules/") || relative === "modules/"))
		fail("Repository paths must be below modules/.");
	let cursor = root;
	for (const part of relative.split("/")) {
		cursor = path.join(cursor, part);
		let stat;
		try {
			stat = fs.lstatSync(cursor);
		} catch (error) {
			if (error.code !== "ENOENT") throw error;
		}
		if (stat?.isSymbolicLink())
			fail("Symlink paths require explicit resolution before saving.");
	}
	return path.join(root, relative);
}

export function validateEntry(root, entry, options) {
	if (!entry || typeof entry !== "object" || Array.isArray(entry))
		fail("Each entry must be a repository profile object.");
	for (const key of ["id", "name", "path", "url", "purpose", "agentGuide"])
		if (typeof entry[key] !== "string" || !entry[key].trim())
			fail(`Entry requires a nonempty ${key}.`);
	if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(entry.id))
		fail(
			"Repository IDs must contain only letters, digits, hyphens, or underscores.",
		);
	normalizeUrl(entry.url, options);
	contained(root, entry.path, { module: true });
	for (const key of ["scope", "platforms", "codeScanDirectories", "validation"])
		if (
			!Array.isArray(entry[key]) ||
			entry[key].some((item) => typeof item !== "string" || !item.trim())
		)
			fail(`${key} must be an array of nonempty strings.`);
	if (!entry.scope.length || !entry.platforms.length)
		fail("Accept at least one scope and platform.");
	if (
		!entry.artifactDirectories ||
		typeof entry.artifactDirectories !== "object" ||
		Array.isArray(entry.artifactDirectories)
	)
		fail("artifactDirectories must be an object.");
	for (const relative of [
		entry.agentGuide,
		...artifacts.map((key) => entry.artifactDirectories[key]),
		...Object.values(entry.artifactDirectories),
		...entry.codeScanDirectories,
	]) {
		contained(root, relative);
		if (!relative.startsWith(`${entry.path}/`))
			fail(
				"Repository guidance, artifacts, and scan paths must be inside its checkout.",
			);
	}
}

// Exact shipped records, independent of the consuming workspace's current profile.
export const templateProfiles = JSON.parse(
	fs.readFileSync(
		new URL("../project/repositories.json", import.meta.url),
		"utf8",
	),
).repositories;

export function isTemplate(entry) {
	const shipped = templateProfiles.find(
		(item) =>
			item.id === entry.id &&
			item.url &&
			normalizeUrl(item.url).startsWith("github.com/example/"),
	);
	return shipped && stable(shipped) === stable(entry);
}

export function stable(value) {
	if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
	if (value && typeof value === "object")
		return `{${Object.keys(value)
			.sort()
			.map((key) => `${JSON.stringify(key)}:${stable(value[key])}`)
			.join(",")}}`;
	return JSON.stringify(value);
}
