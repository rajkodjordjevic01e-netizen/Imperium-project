// Peace terms in words (moved out of the 1.4.4 AI in 1.4.5).
export function describeTerms(state, t) {
  if (t.type === 'white') return 'white peace (status quo)';
  if (t.type === 'cede') return `cede ${t.provinces.map((p) => state.provinces[p].name).join(', ')}`;
  if (t.type === 'vassalize') return 'loser becomes a vassal';
  if (t.type === 'tribute') return `tribute of ${t.gold} gold/month for 5 years`;
  if (t.type === 'independence') return 'independence for the vassal';
  return t.type;
}
