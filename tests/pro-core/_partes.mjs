// A file of tests/pro-core by parts, when all of it is long: PARTE=scenes (what has to be the same) or PARTE=mistakes (the ones put there on purpose, which the
// comparator has to notice). Without PARTE, everything. Not a test.
const asked = process.env.PARTE;
if (asked && !["scenes", "mistakes"].includes(asked)) throw new Error(`PARTE=${asked}: scenes or mistakes`);
export const part = (name, tests) => { if (!asked || asked === name) tests(); };
