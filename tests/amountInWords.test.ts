import { describe, expect, it } from "vitest";
import { paiseToIndianWords } from "../src/lib/amountInWords";

describe("paiseToIndianWords", () => {
  it("formats zero and singular rupee correctly", () => {
    expect(paiseToIndianWords(0)).toBe("Rupees Zero Only");
    expect(paiseToIndianWords(100)).toBe("Rupee One Only");
    expect(paiseToIndianWords(50)).toBe("Rupees Zero and Fifty Paise Only");
  });

  it("formats thousands, lakhs, crores, and paise using Indian grouping", () => {
    expect(paiseToIndianWords(155000)).toBe(
      "Rupees One Thousand Five Hundred Fifty Only"
    );
    expect(paiseToIndianWords(12500050)).toBe(
      "Rupees One Lakh Twenty Five Thousand and Fifty Paise Only"
    );
    expect(paiseToIndianWords(10502500)).toBe(
      "Rupees One Lakh Five Thousand Twenty Five Only"
    );
    expect(paiseToIndianWords(2000000000)).toBe("Rupees Two Crore Only");
  });
});
