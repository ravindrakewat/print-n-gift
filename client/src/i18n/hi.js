/** Hindi translations, keyed by the English text used in the code (split across files by letter). */
import a from './hi-a';
import b from './hi-b';
import c from './hi-c';
import d from './hi-d';
import e from './hi-e';
import f from './hi-f';

// Billing words (e) first, so an existing translation elsewhere always wins.
const hi = { ...e, ...f, ...a, ...b, ...c, ...d };

export default hi;
