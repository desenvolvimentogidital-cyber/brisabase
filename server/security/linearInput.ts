// Bound work to one pass; avoid ambiguous repeated regex quantifiers on input.
export function trimHyphens(value: string): string {
  let start = 0, end = value.length;
  while (start < end && value[start] === '-') start++;
  while (end > start && value[end - 1] === '-') end--;
  return value.slice(start, end);
}

export function isSimpleEmail(value: string): boolean {
  if (value.length > 254 || /\s/.test(value)) return false;
  const at = value.indexOf('@'), dot = value.lastIndexOf('.');
  return at > 0 && value.lastIndexOf('@') === at && dot > at + 1 && dot < value.length - 1;
}
