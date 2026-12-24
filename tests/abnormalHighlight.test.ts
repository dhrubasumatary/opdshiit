import { describe, expect, it } from "vitest";
import {
  isResultAbnormal,
  parseNumericValue,
  updateAbnormalHighlights,
} from "../src/lib/abnormalHighlight";

describe("abnormalHighlight", () => {
  it("parses plain numbers, commas, and trailing units while rejecting ranges", () => {
    expect(parseNumericValue("14.2")).toBe(14.2);
    expect(parseNumericValue("1,250")).toBe(1250);
    expect(parseNumericValue("25 /hpf")).toBe(25);
    expect(parseNumericValue("2-4 /hpf")).toBeNull();
    expect(parseNumericValue("Nil")).toBeNull();
  });

  it("handles both gender prefix (M:/F:) and suffix ((M)/(F)) intervals", () => {
    expect(isResultAbnormal("12.5", "M: 13.0 – 17.0 | F: 12.0 – 15.0", "male")).toBe("low");
    expect(isResultAbnormal("12.5", "M: 13.0 – 17.0 | F: 12.0 – 15.0", "female")).toBeNull();

    // TPL-LIPID HDL style suffix
    expect(isResultAbnormal("45", "> 40 (M) | > 50 (F)", "male")).toBeNull();
    expect(isResultAbnormal("45", "> 40 (M) | > 50 (F)", "female")).toBe("low");
    expect(isResultAbnormal("35", "> 40 (M) | > 50 (F)", "male")).toBe("low");
  });

  it("highlights 3-column Urine R/E tables as well as 4-column tables", () => {
    const mockCell = (text: string) => ({
      textContent: text,
      dataset: {} as Record<string, string>,
    });

    const threeColResult = mockCell("12 /hpf");
    const threeColRow = {
      querySelectorAll: () => [
        mockCell("Pus Cells"),
        threeColResult,
        mockCell("0 – 5 /hpf"),
      ],
    };

    const fourColResult = mockCell("9.5");
    const fourColRow = {
      querySelectorAll: () => [
        mockCell("Hemoglobin (Hb)"),
        fourColResult,
        mockCell("g/dL"),
        mockCell("M: 13.0 – 17.0 | F: 12.0 – 15.0"),
      ],
    };

    const container = {
      querySelectorAll: () => [threeColRow, fourColRow],
    } as unknown as ParentNode;

    updateAbnormalHighlights(container, "female");
    expect(threeColResult.dataset.abnormal).toBe("high");
    expect(fourColResult.dataset.abnormal).toBe("low");
  });
});
