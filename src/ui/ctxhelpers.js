// Small helpers shared by the map context menu.
/** A kingdom's field armies on land (not embarked, not garrisons). */
export function landArmiesOf(state, kid) {
  return Object.values(state.armies).filter((a) => a.owner === kid && !a.embarked);
}
