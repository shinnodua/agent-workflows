import type {
	HardnessItem,
	HardnessItemEvidence,
	HardnessScanReport,
} from "../../../types";
import { hardnessRuleCatalog } from "./hardnessRuleCatalog";

export { hardnessRuleCatalog } from "./hardnessRuleCatalog";

export type FileScanResult = {
	relativePath: string;
	lineCount: number;
	rawHtmlTagsCount: number;
	destructuredParamPropsCount: number;
	missingBlockBracesCount: number;
	useCallbackCount: number;
	rawUseEffectCount: number;
	stateSyncEffectCount: number;
	consoleErrorCount: number;
	longFunctionCount: number;
	hardcodedStringJsxCount: number;
};

export function filterHardnessItems(
	items: HardnessItem[],
	query: string,
	filterCategory: string,
	filterStatus: string,
): HardnessItem[] {
	const normalizedQuery = query.trim().toLowerCase();
	return items.filter((item) => {
		if (filterCategory !== "all" && item.category !== filterCategory) {
			return false;
		}
		if (filterStatus === "passed" && item.state !== "pass") {
			return false;
		}
		if (filterStatus === "violations" && item.state !== "violation") {
			return false;
		}
		if (filterStatus === "not-scanned" && item.state !== "not-scanned") {
			return false;
		}
		if (!normalizedQuery) {
			return true;
		}
		return (
			item.title.toLowerCase().includes(normalizedQuery) ||
			item.description.toLowerCase().includes(normalizedQuery) ||
			item.whatWasDone.toLowerCase().includes(normalizedQuery) ||
			item.whatNeedsToBeDone.toLowerCase().includes(normalizedQuery)
		);
	});
}

export function buildScanReportFromResults(
	scannedFiles: FileScanResult[],
	timestamp?: string,
): HardnessScanReport {
	const generatedAt = timestamp ?? new Date().toISOString();
	const totalFilesScanned = scannedFiles.length;

	const items: HardnessItem[] = hardnessRuleCatalog.map((catalogItem) => {
		let evidence: HardnessItemEvidence[] = [];
		let passCount = 0;
		let totalCount = 0;
		let state: HardnessItem["state"] = "not-scanned";

		if (catalogItem.id === "file-size-limitations") {
			const overLimitFiles = scannedFiles.filter((f) => f.lineCount > 350);
			passCount = totalFilesScanned - overLimitFiles.length;
			totalCount = totalFilesScanned;
			state = passCount === totalCount ? "pass" : "violation";
			evidence = scannedFiles.map((f) => ({
				file: f.relativePath,
				status: f.lineCount <= 350 ? "pass" : "violation",
				detail: `${f.lineCount} lines (limit: 350)`,
			}));
		} else if (catalogItem.id === "enforce-design-system-primitives") {
			const violatingFiles = scannedFiles.filter((f) => f.rawHtmlTagsCount > 0);
			passCount = totalFilesScanned - violatingFiles.length;
			totalCount = totalFilesScanned;
			state = passCount === totalCount ? "pass" : "violation";
			evidence = scannedFiles.map((f) => ({
				file: f.relativePath,
				status: f.rawHtmlTagsCount === 0 ? "pass" : "violation",
				detail:
					f.rawHtmlTagsCount === 0
						? "100% DS Primitives"
						: `${f.rawHtmlTagsCount} raw HTML tags found`,
			}));
		} else if (catalogItem.id === "unpack-props-in-body") {
			const violatingFiles = scannedFiles.filter(
				(f) => f.destructuredParamPropsCount > 0,
			);
			passCount = totalFilesScanned - violatingFiles.length;
			totalCount = totalFilesScanned;
			state = passCount === totalCount ? "pass" : "violation";
			evidence = scannedFiles.map((f) => ({
				file: f.relativePath,
				status: f.destructuredParamPropsCount === 0 ? "pass" : "violation",
				detail:
					f.destructuredParamPropsCount === 0
						? "Single props parameter signature"
						: `${f.destructuredParamPropsCount} destructured parameter signatures`,
			}));
		} else if (catalogItem.id === "require-block-braces") {
			const violatingFiles = scannedFiles.filter(
				(f) => f.missingBlockBracesCount > 0,
			);
			passCount = totalFilesScanned - violatingFiles.length;
			totalCount = totalFilesScanned;
			state = passCount === totalCount ? "pass" : "violation";
			evidence = scannedFiles.map((f) => ({
				file: f.relativePath,
				status: f.missingBlockBracesCount === 0 ? "pass" : "violation",
				detail:
					f.missingBlockBracesCount === 0
						? "All control flows use block braces"
						: `${f.missingBlockBracesCount} single-line unbraced statements`,
			}));
		} else if (catalogItem.id === "limit-memoization") {
			const violatingFiles = scannedFiles.filter((f) => f.useCallbackCount > 0);
			passCount = totalFilesScanned - violatingFiles.length;
			totalCount = totalFilesScanned;
			state = passCount === totalCount ? "pass" : "violation";
			evidence = scannedFiles.map((f) => ({
				file: f.relativePath,
				status: f.useCallbackCount === 0 ? "pass" : "violation",
				detail:
					f.useCallbackCount === 0
						? "No raw useCallback dependencies"
						: `${f.useCallbackCount} raw useCallback instances (prefer useMemoizedFn)`,
			}));
		} else if (catalogItem.id === "enforce-i18n") {
			const violatingFiles = scannedFiles.filter(
				(f) => f.hardcodedStringJsxCount > 0,
			);
			passCount = totalFilesScanned - violatingFiles.length;
			totalCount = totalFilesScanned;
			state = passCount === totalCount ? "pass" : "violation";
			evidence = scannedFiles.map((f) => ({
				file: f.relativePath,
				status: f.hardcodedStringJsxCount === 0 ? "pass" : "violation",
				detail:
					f.hardcodedStringJsxCount === 0
						? "No hardcoded JSX text candidates"
						: `${f.hardcodedStringJsxCount} hardcoded JSX text candidates`,
			}));
		} else if (catalogItem.id === "restrict-use-effect") {
			const violatingFiles = scannedFiles.filter(
				(f) => f.stateSyncEffectCount > 0,
			);
			passCount = totalFilesScanned - violatingFiles.length;
			totalCount = totalFilesScanned;
			state = passCount === totalCount ? "pass" : "violation";
			evidence = scannedFiles.map((f) => ({
				file: f.relativePath,
				status: f.stateSyncEffectCount === 0 ? "pass" : "violation",
				detail:
					f.stateSyncEffectCount === 0
						? `${f.rawUseEffectCount} useEffect hooks; no state-sync pattern detected`
						: `${f.stateSyncEffectCount} useEffect state-sync patterns detected`,
			}));
		} else if (catalogItem.id === "error-logging-redaction") {
			const violatingFiles = scannedFiles.filter(
				(f) => f.consoleErrorCount > 0,
			);
			passCount = totalFilesScanned - violatingFiles.length;
			totalCount = totalFilesScanned;
			state = passCount === totalCount ? "pass" : "violation";
			evidence = scannedFiles.map((f) => ({
				file: f.relativePath,
				status: f.consoleErrorCount === 0 ? "pass" : "violation",
				detail:
					f.consoleErrorCount === 0
						? "No raw console.error calls"
						: `${f.consoleErrorCount} raw console.error calls; use redacted logging`,
			}));
		} else if (catalogItem.id === "keep-functions-simple") {
			const violatingFiles = scannedFiles.filter(
				(f) => f.longFunctionCount > 0,
			);
			passCount = totalFilesScanned - violatingFiles.length;
			totalCount = totalFilesScanned;
			state = passCount === totalCount ? "pass" : "violation";
			evidence = scannedFiles.map((f) => ({
				file: f.relativePath,
				status: f.longFunctionCount === 0 ? "pass" : "violation",
				detail:
					f.longFunctionCount === 0
						? "No function exceeds the 50-line heuristic"
						: `${f.longFunctionCount} functions exceed the 50-line heuristic`,
			}));
		} else {
			evidence = [
				{
					file: "workspace scan",
					status: "not-scanned",
					detail: "No evidence-producing scanner is implemented for this rule.",
				},
			];
		}

		const isChecked = state === "pass";
		const percentage =
			totalCount > 0 ? Math.round((passCount / totalCount) * 100) : 0;

		return {
			...catalogItem,
			checked: isChecked,
			passCount,
			totalCount,
			score: `${percentage}%`,
			state,
			evidence,
		};
	});

	const totalChecked = items.filter((i) => i.checked).length;
	const totalItems = items.length;
	const notScanned = items.filter(
		(item) => item.state === "not-scanned",
	).length;
	const scannedItems = totalItems - notScanned;
	const healthPercentage =
		scannedItems > 0 ? Math.round((totalChecked / scannedItems) * 100) : 0;

	return {
		generatedAt,
		items,
		totalChecked,
		totalItems,
		healthScore: `${healthPercentage}%`,
		notScanned,
	};
}
