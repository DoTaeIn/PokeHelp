/* Engine barrel: import each module for its side effects (they attach their API
 * to the shared Engine object), then re-export the assembled Engine. */
import { Engine } from './core.js';
import './stats.js';
import './typechart.js';
import './damage.js';
import './uncertainty.js';
import './recommend.js';

export { Engine };
