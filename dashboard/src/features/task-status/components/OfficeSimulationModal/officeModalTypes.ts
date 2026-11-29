import type { OfficeAgentFilter } from "../../utils/officeSession";

export type FilterKind = Extract<
	OfficeAgentFilter,
	"all" | "working" | "meeting" | "review" | "break" | "blocked"
>;

export const FILTER_OPTIONS: Array<{ id: FilterKind; label: string }> = [
	{ id: "all", label: "All" },
	{ id: "working", label: "Working" },
	{ id: "meeting", label: "Meeting" },
	{ id: "review", label: "Review" },
	{ id: "break", label: "Break" },
	{ id: "blocked", label: "Blocked" },
];
