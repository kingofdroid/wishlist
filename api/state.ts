import { route } from '../lib/http.js';
import { visibleState } from '../lib/state.js';

export default route(async (_req, _res, me) => visibleState(me));
