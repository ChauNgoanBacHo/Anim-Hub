export function catalogPreviewColumn(tab, item) {
  const special = tab.source === 'ui' && String(tab.title || '').replace(/^\d+_/, '').toLowerCase() === 'bigwin-jpwin-totalwin';
  return special && /^\d+_view(?:[_\-. ]|$)/i.test(String(item.name || '')) ? 'H' : 'C';
}
