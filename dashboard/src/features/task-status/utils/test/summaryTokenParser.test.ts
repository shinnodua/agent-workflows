import { describe, expect, it } from "bun:test";
import { parseTotalTokensFromSummary } from "../summaryTokenParser";

describe("parseTotalTokensFromSummary", () => {
	it("parses ledger-formatted cumulative total tokens", () => {
		const content =
			"- Cumulative input, output, and total tokens: 43,776,624 input, 89,435 output, 43,866,059 total.";
		expect(parseTotalTokensFromSummary(content)).toBe(43866059);
	});

	it("returns undefined for unavailable, zero, or unsafe numbers", () => {
		expect(
			parseTotalTokensFromSummary(
				"- Cumulative input, output, and total tokens: Unavailable.",
			),
		).toBeUndefined();
		expect(
			parseTotalTokensFromSummary(
				"- Cumulative input, output, and total tokens: 0 input, 0 output, 0 total.",
			),
		).toBeUndefined();
		expect(
			parseTotalTokensFromSummary(
				"- Cumulative input, output, and total tokens: 99999999999999999999 total.",
			),
		).toBeUndefined();
	});
});
