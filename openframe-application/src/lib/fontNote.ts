// What an agent is told when the text it set names a font that is not here
// (ADR-159): the title draws in a fallback face, which only check_project
// said, a finished title later. A font added from a file goes by the file's
// name, not by the family inside it, so the near names are listed.

const letters = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

export function missingFontNote(family: string, imported: readonly string[]): string {
  const near = imported.filter((k) => letters(k).includes(letters(family)) || letters(family).includes(letters(k)));
  const q = (list: readonly string[]) => list.slice(0, 12).map((f) => `"${f}"`).join(", ");
  return `No font named "${family}" is here, so its text draws in a fallback face. ${near.length ? `Did you mean ${q(near)}? ` : ""}A font from a file goes by its file's name${imported.length && !near.length ? ` (added here: ${q(imported)})` : ""}; import_media adds one.`;
}