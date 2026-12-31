import type { TextDirection } from "./textDirection.ts";

interface DirectionPatterns {
  rtlLetter: RegExp;
  letter: RegExp;
  sentenceEnd: RegExp;
  wordSeparator: RegExp;
}

function wordDirection(
  word: string,
  { rtlLetter, letter }: DirectionPatterns,
): TextDirection | undefined {
  if (rtlLetter.test(word)) {
    // The RTL blocks also contain digits and punctuation. Only a letter counts as a suffix.
    for (const character of word) {
      if (rtlLetter.test(character) && letter.test(character)) return "rtl";
    }
  }
  return letter.test(word) ? "ltr" : undefined;
}

function sentenceDirection(
  sentence: string,
  patterns: DirectionPatterns,
): TextDirection | undefined {
  let rtl = 0;
  let ltr = 0;
  let first: TextDirection | undefined;
  for (const word of sentence.split(patterns.wordSeparator)) {
    const direction = wordDirection(word, patterns);
    if (!direction) continue;
    first ??= direction;
    if (direction === "rtl") rtl += 1;
    else ltr += 1;
  }
  if (rtl === 0) return ltr > 0 ? "ltr" : undefined;
  if (ltr === 0) return "rtl";

  // Multi-word product names can outnumber the prose in a short RTL title.
  return first === "rtl" || rtl >= ltr || rtl + ltr <= 6 ? "rtl" : "ltr";
}

export function resolveMixedTextDirection(
  text: string,
  patterns: DirectionPatterns,
): TextDirection | undefined {
  if (!patterns.rtlLetter.test(text)) return patterns.letter.test(text) ? "ltr" : undefined;

  let rtl = 0;
  let ltr = 0;
  for (const sentence of text.split(patterns.sentenceEnd)) {
    const direction = sentenceDirection(sentence, patterns);
    if (direction === "rtl") rtl += 1;
    if (direction === "ltr") ltr += 1;
  }
  if (rtl === ltr) return sentenceDirection(text, patterns);
  return rtl > ltr ? "rtl" : "ltr";
}
