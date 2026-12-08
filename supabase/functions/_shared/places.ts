// Profile labels are plain words. Catalogue tags may still use the older phrases.
export function placeLabel(value: string) {
  return value
    .trim()
    .replace(/^with(?:\s+|$)/i, "")
    .trim();
}

export function placePhrase(value: string) {
  const label = placeLabel(value);
  if (!label) return "";
  if (/^(myself|me)$/i.test(label)) return "for myself";
  return /^(at|in|on|for)\b/i.test(label) ? label : `with ${label}`;
}

export function placeKey(value: string) {
  const label = placeLabel(value).toLowerCase();
  if (["for myself", "for me", "me"].includes(label)) return "myself";
  if (label === "in my community") return "my community";
  return label;
}
