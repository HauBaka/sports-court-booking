export function sortPhotos(photos) {
  return [...(photos ?? [])].sort((a, b) =>
    Number(Boolean(b.is_primary)) - Number(Boolean(a.is_primary)) ||
    a.sort_order - b.sort_order || a.id - b.id);
}