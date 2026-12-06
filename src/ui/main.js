// Browser entry point.
import { initTooltips, toast } from './dom.js';
import { App } from './app.js';

initTooltips();
const app = new App(document.getElementById('app'));
window.imperium = app; // handy for debugging from the console
window.addEventListener('error', (e) => { console.error(e.error || e.message); toast('Error: ' + (e.message || 'unknown'), 'warning'); });
window.addEventListener('unhandledrejection', (e) => { console.error(e.reason); toast('Error: ' + (e.reason?.message || e.reason), 'warning'); });
app.menu();
