export function newCardId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return `crd_${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}
