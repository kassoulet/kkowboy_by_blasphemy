// tools/assets.mjs: the assets of the port in node (test tools), from the same file the player loads.
import fs from 'fs'; import zlib from 'zlib';
import { loadAssets as load } from '../web/js/assets.js';
export const loadAssets = () => load(fs.readFileSync(new URL('../web/assets/kkowboy.dat', import.meta.url)), b => zlib.inflateSync(b));
