export function parseTotalTokensFromSummary(
	content: string,
): number | undefined {
	const lineMatch = content.match(
		/^- Cumulative input, output, and total tokens:\s*([^\n]+)$/im,
	);
	if (!lineMatch?.[1]) return undefined;

	const line = lineMatch[1];
	const countMatch =
		line.match(/\b(\d[\d,]*)\s+total\b/i) ??
		line.match(/\btotal\s+(\d[\d,]*)/i);
	if (!countMatch?.[1]) return undefined;

	const value = Number(countMatch[1].replace(/,/g, ""));
	return Number.isSafeInteger(value) && value > 0 ? value : undefined;
}
