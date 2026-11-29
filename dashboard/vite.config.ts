import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin, type ViteDevServer } from "vite";
import { loadHardnessScanReport } from "./src/features/task-status/utils/hardnessCodeScanner";
import {
	computeSessionEtag,
	deleteOfficeSessionFile,
	isSameOriginDeleteRequest,
	loadOfficeSessionForFeature,
	loadOfficeSessionSummaries,
	parseValidatedFeatureId,
} from "./src/features/task-status/utils/officeSessionServer";
import {
	readTaskSummaries,
	readTaskSummaryEvidence,
} from "./src/features/task-status/utils/taskSummaryFiles";
import {
	buildArtifactTargets,
	loadArtifacts,
	loadProjectProfile,
	loadWorkspaceConfig,
} from "./src/features/task-status/utils/workspaceArtifactsLoader";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const packageRoot = path.resolve(currentDir, "..");
const workspaceRoot = path.resolve(
	process.env.WORKFLOWS_WORKSPACE_ROOT ?? packageRoot,
);
const virtualModuleId = "virtual:workspace-artifacts";
const resolvedVirtualModuleId = `\0${virtualModuleId}`;
const artifactEndpoint = "/__workspace-artifacts.json";
const officeSessionEndpoint = "/__office-session.json";
const workspaceConfig = loadWorkspaceConfig(workspaceRoot);
const projectProfile = loadProjectProfile(workspaceRoot, workspaceConfig);
const artifactTargets = buildArtifactTargets(workspaceConfig, projectProfile);

function loadArtifactPayload() {
	const generatedAt = new Date().toISOString();
	return {
		artifacts: loadArtifacts(workspaceRoot, artifactTargets),
		hardnessReport: loadHardnessScanReport(
			workspaceRoot,
			projectProfile,
			generatedAt,
		),
		projectProfile,
		generatedAt,
	};
}

function workspaceArtifactsPlugin(): Plugin {
	function liveArtifacts(server: Pick<ViteDevServer, "middlewares">) {
		server.middlewares.use((request, response, next) => {
			const pathname = request.url?.split("?")[0];
			if (pathname === officeSessionEndpoint) {
				if (request.method !== "GET" && request.method !== "DELETE") {
					response.statusCode = 405;
					response.setHeader("Allow", "GET, DELETE");
					response.end("Method Not Allowed");
					return;
				}

				const featureId = parseValidatedFeatureId(request.url);
				if (!featureId) {
					response.statusCode = 400;
					response.setHeader("Content-Type", "application/json");
					response.end(JSON.stringify({ error: "Invalid featureId" }));
					return;
				}

				if (request.method === "DELETE") {
					if (!isSameOriginDeleteRequest(request.headers)) {
						response.statusCode = 403;
						response.setHeader("Content-Type", "application/json");
						response.end(JSON.stringify({ error: "Forbidden origin" }));
						return;
					}
					try {
						const result = deleteOfficeSessionFile(workspaceRoot, featureId);
						response.setHeader("Cache-Control", "no-store");
						response.setHeader("Content-Type", "application/json");
						response.end(JSON.stringify(result));
					} catch {
						response.statusCode = 400;
						response.setHeader("Content-Type", "application/json");
						response.end(JSON.stringify({ error: "Unable to delete session" }));
					}
					return;
				}

				const artifacts = loadArtifacts(workspaceRoot, artifactTargets);
				const taskSummaries = readTaskSummaries(workspaceRoot);
				const evidenceArtifacts = readTaskSummaryEvidence(workspaceRoot);
				const session = loadOfficeSessionForFeature({
					workspaceRoot,
					featureId,
					artifacts,
					taskSummaries,
					evidenceArtifacts,
				});
				const etag = computeSessionEtag(session);
				if (request.headers["if-none-match"] === etag) {
					response.statusCode = 304;
					response.end();
					return;
				}
				response.setHeader("Cache-Control", "no-store");
				response.setHeader("ETag", etag);
				response.setHeader("Content-Type", "application/json");
				response.end(JSON.stringify(session));
				return;
			}

			if (pathname !== artifactEndpoint) return next();

			const payload = loadArtifactPayload();
			const taskSummaries = readTaskSummaries(workspaceRoot);
			const taskSummaryEvidence = readTaskSummaryEvidence(workspaceRoot);
			const officeSessionSummaries = loadOfficeSessionSummaries({
				workspaceRoot,
				artifacts: payload.artifacts,
				taskSummaries,
				evidenceArtifacts: taskSummaryEvidence,
			});

			response.setHeader("Cache-Control", "no-store");
			response.setHeader("Content-Type", "application/json");
			response.end(
				JSON.stringify({
					...payload,
					taskSummaries,
					taskSummaryEvidence,
					officeSessionSummaries,
				}),
			);
		});
	}

	return {
		name: "workspace-artifacts",
		resolveId(id) {
			if (id === virtualModuleId) {
				return resolvedVirtualModuleId;
			}
			return null;
		},
		load(id) {
			if (id !== resolvedVirtualModuleId) {
				return null;
			}

			const payload = loadArtifactPayload();

			return `export const artifacts = ${JSON.stringify(payload.artifacts)};
export const hardnessReport = ${JSON.stringify(payload.hardnessReport)};
export const projectProfile = ${JSON.stringify(payload.projectProfile)};
export const artifactEndpoint = ${JSON.stringify(artifactEndpoint)};
export const generatedAt = ${JSON.stringify(payload.generatedAt)};`;
		},
		handleHotUpdate({ file, server }) {
			if (!file.endsWith(".md") && !file.endsWith(".json")) {
				return;
			}

			const isArtifactFile = artifactTargets.some(({ directory }) => {
				const targetPath = path.join(workspaceRoot, directory);
				return file.startsWith(targetPath);
			});

			if (!isArtifactFile) {
				return;
			}

			const module = server.moduleGraph.getModuleById(resolvedVirtualModuleId);
			if (module) {
				server.moduleGraph.invalidateModule(module);
			}

			server.ws.send({ type: "full-reload" });
		},
		configureServer(server) {
			liveArtifacts(server);

			for (const target of artifactTargets) {
				const targetPath = path.join(workspaceRoot, target.directory);
				if (fs.existsSync(targetPath)) {
					server.watcher.add(targetPath);
				}
			}
		},
		configurePreviewServer: liveArtifacts,
	};
}

export default defineConfig({
	plugins: [workspaceArtifactsPlugin(), tailwindcss(), react()],
	server: {
		fs: {
			allow: [packageRoot, workspaceRoot],
		},
	},
});
