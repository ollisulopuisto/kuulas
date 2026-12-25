// A look at the server that follows every edit (the sync badges): while one runs, more calls
// make one more after it, not one each. A run of quick cuts had the server work out the
// badges of every step in between, and none of those was shown.

/** `ask` (async, never throws) as a function that runs one at a time; every call resolves
 *  when an ask that started after it is done. */
export function oneAtATime(ask) {
  let running = null;
  let again = false;
  const run = async () => {
    do {
      again = false;
      await ask();
    } while (again);
    running = null;
  };
  return () => {
    if (running) again = true;
    else running = run();
    return running;
  };
}
