#!/usr/bin/env node
/** Deterministic, explicit-save backend for the conversational add-project skill. */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { preview } from "./add-project-prepare.mjs";
import { save } from "./add-project-save.mjs";
import { fail, normalizeUrl } from "./add-project-validate.mjs";

export { normalizeUrl, preview, save };

if (
	process.argv[1] &&
	path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
	try {
		const [operation, ...args] = process.argv.slice(2);
		if (
			!["preview", "save"].includes(operation) ||
			args.length !== 4 ||
			args[0] !== "--root" ||
			args[2] !== "--request"
		)
			fail(
				"Usage: node add-project.mjs preview|save --root <workspace> --request <json-file>",
			);
		const request = JSON.parse(fs.readFileSync(args[3], "utf8"));
		const result =
			operation === "preview"
				? preview(args[1], request)
				: save(args[1], request, {
						onProgress: (state) =>
							process.stderr.write(`${JSON.stringify(state)}\n`),
					});
		process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
		if (!["preview", "saved", "empty"].includes(result.status))
			process.exitCode = 1;
	} catch (error) {
		process.stdout.write(
			`${JSON.stringify({ status: "conflict", error: error instanceof SyntaxError ? "Invalid request JSON." : error.message })}\n`,
		);
		process.exitCode = 1;
	}
}
