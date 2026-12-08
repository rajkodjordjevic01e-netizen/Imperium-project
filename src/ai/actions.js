// 1.4.5: every system's AI actions, registered once (design section 4). A new system adds its file here.
import { registerActions } from './registry.js';
import { ECONOMY_AI_ACTIONS } from '../economy/ai-actions.js';
import { MILITARY_AI_ACTIONS } from '../military/ai-actions.js';
import { DIPLOMACY_AI_ACTIONS } from '../diplomacy/ai-actions.js';
import { FAITH_AI_ACTIONS } from '../faith/ai-actions.js';
import { INTEL_AI_ACTIONS } from '../intel/ai-actions.js';

registerActions([...ECONOMY_AI_ACTIONS, ...MILITARY_AI_ACTIONS, ...DIPLOMACY_AI_ACTIONS, ...FAITH_AI_ACTIONS, ...INTEL_AI_ACTIONS]);
