import type { Artifact, ArtifactType, TaskGroup } from "../../../types";
import { artifactTypes, statusRank } from "../taskStatusConfig";
import { normalizeStatus } from "./status";

export function getArtifactSearchValues(artifact: Artifact) {
	return [
		artifact.title,
		artifact.status,
		artifact.id,
		artifact.prdId,
		artifact.planId,
		...artifact.relatedArtifactIds,
		artifact.relativePath,
		artifact.sourceModule,
		artifact.taskKey,
	].filter((value): value is string => Boolean(value));
}

export function getCanonicalPrdId(artifact: Artifact) {
	const canonical = /^prd-\d{8}-[a-z0-9-]+$/i;
	const explicit =
		artifact.type === "prd" ? (artifact.id ?? artifact.prdId) : artifact.prdId;
	if (explicit && canonical.test(explicit)) return explicit.toLowerCase();

	if (artifact.type === "prd") return;
	const references = new Set(
		artifact.relatedArtifactIds
			.filter((id) => canonical.test(id))
			.map((id) => id.toLowerCase()),
	);
	return references.size === 1 ? references.values().next().value : undefined;
}

export function getRelatedArtifactIds(artifact: Artifact) {
	return [
		artifact.prdId,
		artifact.planId,
		artifact.parentPlanId,
		...artifact.relatedArtifactIds,
	].filter((id): id is string => Boolean(id));
}

export function getTaskGroupKey(groupArtifacts: Artifact[]) {
	const preferred =
		groupArtifacts.find((artifact) => artifact.type === "prd") ??
		groupArtifacts.find((artifact) => artifact.type === "plan") ??
		groupArtifacts.find((artifact) => artifact.type === "research") ??
		groupArtifacts[0];

	return preferred?.taskKey || "ungrouped";
}

export function buildTaskGroup(
	key: string,
	groupArtifacts: Artifact[],
	summary: TaskGroup["summary"],
): TaskGroup {
	return {
		artifacts: groupArtifacts,
		byType: buildArtifactsByType(groupArtifacts),
		key,
		description: getTaskDescription(groupArtifacts),
		status: getGroupStatus(groupArtifacts),
		title: getTaskTitle(groupArtifacts),
		updated: getLatestArtifactDate(groupArtifacts),
		summary,
	};
}

function getTaskDescription(groupArtifacts: Artifact[]) {
	const preferred =
		groupArtifacts.find(
			(artifact) => artifact.type === "prd" && artifact.goal,
		) ??
		groupArtifacts.find(
			(artifact) => artifact.type === "plan" && artifact.goal,
		);

	return preferred?.goal;
}

function buildArtifactsByType(groupArtifacts: Artifact[]) {
	return Object.fromEntries(
		artifactTypes.map((artifactType) => [
			artifactType.type,
			sortArtifactsByTime(
				groupArtifacts.filter(
					(artifact) => artifact.type === artifactType.type,
				),
			),
		]),
	) as Record<ArtifactType, Artifact[]>;
}

function getGroupStatus(groupArtifacts: Artifact[]) {
	const statuses = groupArtifacts.map((artifact) =>
		normalizeStatus(artifact.status),
	);

	return (
		statusRank.find((status) => statuses.includes(status)) ??
		statuses[0] ??
		"unknown"
	);
}

function getTaskTitle(groupArtifacts: Artifact[]) {
	const preferred =
		groupArtifacts.find((artifact) => artifact.type === "prd") ??
		groupArtifacts.find((artifact) => artifact.type === "plan") ??
		groupArtifacts[0];

	return preferred?.title ?? "Untitled task";
}

function getLatestArtifactDate(groupArtifacts: Artifact[]) {
	return groupArtifacts
		.map(getArtifactTime)
		.filter((date): date is string => Boolean(date))
		.sort()
		.at(-1);
}

function getArtifactTime(artifact: Artifact) {
	return artifact.updated ?? artifact.created ?? artifact.modified;
}

export function sortArtifactsByTime(artifacts: Artifact[]) {
	return [...artifacts].sort((first, second) => {
		const firstDate = getArtifactTime(first);
		const secondDate = getArtifactTime(second);

		return (
			secondDate.localeCompare(firstDate) ||
			first.relativePath.localeCompare(second.relativePath, "en")
		);
	});
}

export function sortTaskGroups(first: TaskGroup, second: TaskGroup) {
	const firstDate = first.updated ?? "";
	const secondDate = second.updated ?? "";

	return (
		secondDate.localeCompare(firstDate) ||
		first.title.localeCompare(second.title)
	);
}

export class UnionFind {
	private readonly parents: number[];

	constructor(size: number) {
		this.parents = Array.from({ length: size }, (_value, index) => index);
	}

	find(index: number): number {
		const parent = this.parents[index] ?? index;

		if (parent === index) {
			return index;
		}

		const root = this.find(parent);
		this.parents[index] = root;
		return root;
	}

	union(first: number, second: number) {
		const firstRoot = this.find(first);
		const secondRoot = this.find(second);

		if (firstRoot !== secondRoot) {
			this.parents[secondRoot] = firstRoot;
		}
	}
}
