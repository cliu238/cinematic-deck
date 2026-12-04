// List scenes in presentation order. Each scene file default-exports one scene definition.
import { runDeck } from '@engine';
import open from './scenes/01-open.js';
import curve from './scenes/02-curve.js';
import swarm from './scenes/03-swarm.js';
import thanks from './scenes/04-thanks.js';

runDeck({ scenes: [open, curve, swarm, thanks] });
