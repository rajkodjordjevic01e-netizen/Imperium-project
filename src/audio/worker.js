// Renders synthesized sounds off the main thread so the game never stutters while the library is built.
import { renderSound } from './sounds.js';
self.onmessage = (e) => {
  const { id } = e.data;
  try {
    const vars = renderSound(id);
    self.postMessage({ id, vars }, vars.map((v) => v.buffer));
  } catch (err) { self.postMessage({ id, error: String(err && err.message || err) }); }
};
