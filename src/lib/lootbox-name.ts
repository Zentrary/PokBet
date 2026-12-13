/**
 * Loot-box names are bilingual in the database (`name_th` / `name_en`), never translated in the
 * browser — the owner's complaint was that boxes stayed Thai (or English) when the site language
 * changed, because there was nothing to switch to. `name` is kept as the English fallback for old
 * rows and for anything that still reads a single string (share text, admin list).
 */
export type BoxNameFields = {
  name?: string | null;
  name_th?: string | null;
  name_en?: string | null;
};

export function boxName(box: BoxNameFields | null | undefined, th: boolean): string {
  if (!box) return "";
  const thName = box.name_th?.trim();
  const enName = box.name_en?.trim();
  const fallback = box.name?.trim();
  return (th ? thName || fallback : enName || fallback) || "";
}

export type ItemNameFields = BoxNameFields;

/** Same rule as boxes: the stored Thai / English names win, `name` is the fallback. */
export function itemName(item: ItemNameFields | null | undefined, th: boolean): string {
  if (!item) return "";
  const thName = item.name_th?.trim();
  const enName = item.name_en?.trim();
  const fallback = item.name?.trim();
  return (th ? thName || fallback : enName || fallback) || "";
}

/**
 * The second line of an item label, or "" when it would only repeat what is already on screen.
 * Legacy vault items read "นาฬิกา Casio F-91W" / "Casio F-91W", so the English line is skipped
 * there; the starter crates have genuinely different names in each language and show both.
 */
export function itemSubName(item: ItemNameFields | null | undefined, th: boolean): string {
  const primary = itemName(item, th);
  const other = itemName(item, !th);
  if (!primary || !other) return "";
  if (primary.toLowerCase().includes(other.toLowerCase())) return "";
  if (other.toLowerCase().includes(primary.toLowerCase())) return "";
  return other;
}
