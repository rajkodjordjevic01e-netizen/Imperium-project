// Browser entry point.
import { initTooltips, toast } from './dom.js';
import { App } from './app.js';
import { startDomTranslation } from '../i18n/i18n.js';
import { installAudio } from '../audio/game.js';

initTooltips();
startDomTranslation(); // 1.4.2: English / Српски / Srpski
const app = new App(document.getElementById('app'));
window.imperium = app; // handy for debugging from the console
installAudio(app); // sound effects and ambience (no music)
window.addEventListener('error', (e) => { console.error(e.error || e.message); toast('Error: ' + (e.message || 'unknown'), 'warning'); });
window.addEventListener('unhandledrejection', (e) => { console.error(e.reason); toast('Error: ' + (e.reason?.message || e.reason), 'warning'); });
app.menu();
