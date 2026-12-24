const ONES = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];

const TENS = [
  "",
  "",
  "Twenty",
  "Thirty",
  "Forty",
  "Fifty",
  "Sixty",
  "Seventy",
  "Eighty",
  "Ninety",
];

function twoDigits(n: number): string {
  if (n < 20) return ONES[n];
  const ten = Math.floor(n / 10);
  const one = n % 10;
  return one > 0 ? `${TENS[ten]} ${ONES[one]}` : TENS[ten];
}

function threeDigits(n: number): string {
  const hundred = Math.floor(n / 100);
  const rest = n % 100;
  if (hundred === 0) return twoDigits(rest);
  if (rest === 0) return `${ONES[hundred]} Hundred`;
  return `${ONES[hundred]} Hundred ${twoDigits(rest)}`;
}

function integerToIndianWords(n: number): string {
  if (n === 0) return "Zero";
  const parts: string[] = [];
  let rem = Math.floor(n);

  const crore = Math.floor(rem / 10000000);
  if (crore > 0) {
    parts.push(`${integerToIndianWords(crore)} Crore`);
    rem %= 10000000;
  }

  const lakh = Math.floor(rem / 100000);
  if (lakh > 0) {
    parts.push(`${twoDigits(lakh)} Lakh`);
    rem %= 100000;
  }

  const thousand = Math.floor(rem / 1000);
  if (thousand > 0) {
    parts.push(`${twoDigits(thousand)} Thousand`);
    rem %= 1000;
  }

  if (rem > 0) {
    parts.push(threeDigits(rem));
  }

  return parts.join(" ");
}

/**
 * Formats integer paise in Indian Rupees words (Crore / Lakh / Thousand / Hundred).
 * Example: 155000 -> "Rupees One Thousand Five Hundred Fifty Only"
 */
export function paiseToIndianWords(paise: number): string {
  const safe = Math.max(0, Math.round(paise));
  const rupees = Math.floor(safe / 100);
  const frac = safe % 100;

  if (rupees === 0 && frac === 0) {
    return "Rupees Zero Only";
  }

  const rupeeText =
    rupees === 1
      ? "Rupee One"
      : `Rupees ${integerToIndianWords(rupees)}`;

  if (frac === 0) {
    return `${rupeeText} Only`;
  }
  return `${rupeeText} and ${twoDigits(frac)} Paise Only`;
}
