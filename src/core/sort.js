// Shared natural ("numeric") string order. One Intl.Collator for the whole extension:
// localeCompare() with options builds a new ICU collator on every call, which made
// sorting /proc (hundreds of entries) stall the Shell's main loop for ~30 ms.
export const byNameNumeric = new Intl.Collator('en', {numeric: true}).compare;
