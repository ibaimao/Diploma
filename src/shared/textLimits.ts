export const titleLimit = 120;
const segmenter = new Intl.Segmenter("ru", { granularity: "grapheme" });
export function textCharacters(value: string) {
  return Array.from(segmenter.segment(value), (part) => part.segment);
}
