import type {
	OfficeAgentState,
	OfficeRoleId,
	OfficeZone,
} from "../../../../types";

export const SVG_WIDTH = 960;
export const SVG_HEIGHT = 560;

export type Point = { x: number; y: number };

export const ROLE_META: Record<
	OfficeRoleId,
	{ shortTag: string; title: string; color: string }
> = {
	coordinator: {
		shortTag: "COORD",
		title: "Coordinator",
		color: "#fff1a8",
	},
	"project-manager": {
		shortTag: "PM",
		title: "Project Manager",
		color: "#fff1a8",
	},
	"tech-lead": {
		shortTag: "TL",
		title: "Tech Lead",
		color: "#bfe4ff",
	},
	"ui-ux-designer": {
		shortTag: "UX",
		title: "UI/UX Designer",
		color: "#ffd0df",
	},
	"backend-developer": {
		shortTag: "BE",
		title: "Backend Dev",
		color: "#bfe4ff",
	},
	"frontend-developer": {
		shortTag: "FE",
		title: "Frontend Dev",
		color: "#ffd0df",
	},
	security: {
		shortTag: "SEC",
		title: "Security",
		color: "#ff9aa8",
	},
};

export const DESK_SLOTS: Record<OfficeRoleId, Point> = {
	coordinator: { x: 96, y: 122 },
	"project-manager": { x: 204, y: 122 },
	"tech-lead": { x: 312, y: 122 },
	"ui-ux-designer": { x: 420, y: 122 },
	"backend-developer": { x: 148, y: 232 },
	"frontend-developer": { x: 268, y: 232 },
	security: { x: 388, y: 232 },
};

export const ZONE_SLOTS: Record<Exclude<OfficeZone, "desk">, Point[]> = {
	"meeting-room": [
		{ x: 604, y: 132 },
		{ x: 696, y: 120 },
		{ x: 788, y: 120 },
		{ x: 874, y: 156 },
		{ x: 788, y: 224 },
		{ x: 696, y: 224 },
		{ x: 604, y: 208 },
	],
	"review-bay": [
		{ x: 118, y: 408 },
		{ x: 222, y: 408 },
		{ x: 326, y: 408 },
		{ x: 222, y: 486 },
	],
	lounge: [
		{ x: 584, y: 396 },
		{ x: 676, y: 396 },
		{ x: 774, y: 396 },
		{ x: 866, y: 396 },
		{ x: 626, y: 488 },
		{ x: 734, y: 488 },
		{ x: 842, y: 488 },
	],
};

export function computeAgentCoordinates(
	agents: OfficeAgentState[],
): Record<OfficeRoleId, Point> {
	const result = {} as Record<OfficeRoleId, Point>;
	const counters: Record<Exclude<OfficeZone, "desk">, number> = {
		"meeting-room": 0,
		"review-bay": 0,
		lounge: 0,
	};

	for (const agent of agents) {
		if (agent.zone === "desk") {
			result[agent.roleId] = DESK_SLOTS[agent.roleId];
			continue;
		}
		const slots = ZONE_SLOTS[agent.zone];
		const idx = counters[agent.zone] % slots.length;
		counters[agent.zone] += 1;
		result[agent.roleId] = slots[idx];
	}

	return result;
}
