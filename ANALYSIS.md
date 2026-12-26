# Pause and Cross Analysis

This file describes what this copy adds to upstream [csTimer](https://github.com/cs0x7f/cstimer). To start the timer, see [README.md](README.md).

Everything here lives in the Reconstruct tool and is off by default. It is switched on by the option "Reconstruct: show pause and cross analysis" (Options > tools). With the option off, the tool's output is identical to upstream.

## What you see

With the option on, the Reconstruct table gets three more columns, and a second table appears under it.

| Column | Meaning |
| --- | --- |
| `pause` | Time spent in pauses inside the step. |
| `pauses` | Number of pauses inside the step. |
| `pure tps` | Turns per second with pauses removed: turns divided by the time spent turning, where turning time is `exec` minus `pause`. |

| Row of the second table, headed `Cross (moves)` | Meaning |
| --- | --- |
| `your cross` | Moves you used for the cross, and the face it was solved on. |
| `optimal, same color` | Fewest moves possible for a cross on that same face, how many more you used (`+2`), and one optimal solution. |
| `optimal, any color` | Fewest moves possible on any of the six faces, how many more you used, the face, and one optimal solution. |

- With the range selector on `single` you get the values for the latest solve. With `mo5`, `mo12`, `mo100` or `all` you get averages; the cross rows then show numbers only, without faces or solutions.
- With `single`, each cross row has a ▶ button. It opens csTimer's own 3D replay player on that solve's starting position and plays the moves: your real cross with your real timing, or the optimal solution at two moves per second.
- The header row stays in place when the tool is scrolled.
- The cross table appears only for methods that have a cross step, so not for `roux`.

## How a pause is defined

- Inside one step, look at the time between each move and the move before it. If that gap is longer than the threshold, it is a pause.
- The whole gap counts as pause time, not just the part above the threshold.
- The threshold is the option "Reconstruct: pause threshold". It is 400ms by default and can be 200, 300, 400, 500, 600, 800, 1000 or 1500ms.
- The wait before the first move of a step is never a pause. csTimer already reports it in the `insp` column.
- Steps that are grouped in the table (the four F2L pairs under `f2l`) add up their pauses.

Special cases:

- **Skipped step** (for example an OLL skip): zero pause, zero turns, `pure tps` shows `N/A`.
- **One-move step**: csTimer merges a step of exactly one move into the step before it. This is upstream behaviour. In CFOP it only happens to a last step that is a single U turn. The wait before that turn then counts as a pause in the step it was merged into.
- **Slice moves** (M, E, S): the smart cube reports them as one move. csTimer's move counter counts a slice as one turn, and this analysis uses the same counter.
- **Rotations** (x, y, z): they are not turns and do not start or end a pause.

## How the cross comparison works

- The solve is replayed move by move. The cross counts as done the first time any face has its four cross edges solved; the move count at that moment is "your cross". This is the same test the Reconstruct table uses, so the two numbers agree.
- The face is reported as a letter (D, U, L, R, F, B) in the cube's starting orientation, the same way csTimer's Cross solver names faces. It is not turned into a colour name, because that would depend on how you hold the cube.
- The optimal solutions come from csTimer's own Cross solver, the one behind Tools > Solvers > Cross.
- The starting position is rebuilt from the recorded solution, by undoing the solution from a solved cube. The scramble text is not used. This means the result is right even if the scramble shown was not exactly what was on the cube.
- If two faces have a cross at the same moment, the one you went on to build F2L on is used.
- Results are stored per solve, so each solve is only computed once.

## Files changed

| File | Change |
| --- | --- |
| `src/js/stats/recons.js` | All the logic and display. New functions: `getScrambledCubie`, `getPauseThreshold`, `calcStepPauses`, `getStepStats`, `calcCross`, `detailTds`, `renderCross`, `syncDetailTh`. The two options are registered near the end of the first module. |
| `src/js/lib/cubeutil.js` | New `getStepSolvedFaces(step, facelet)`: which faces currently have the given step solved. |
| `src/js/tools/cross.js` | Exposes `faceStr` and `rotIdx`, so the face order and rotation prefixes of the solver's answers can be read from outside. |
| `src/js/kernel.js` | The frozen header row takes the panel's background colour from the colour theme. |
| `src/css/style.css` | Styles for the frozen header row (`.stickyhead`). |
| `src/js/lib/utillib.js`, `src/lang/*.js` | Four new text strings, in English in every language file. |
| `test/` | Tests and sample solves. See below. |
| `README.md`, `ANALYSIS.md` | Documentation. |

No new source file was added, so the `Makefile` and `src/index.php` are unchanged. The licence and copyright notices are unchanged.

## Tests

`node test/recons_test.js` runs thirteen checks without a browser.

- `test/load_cstimer.js` loads the real source files into Node with stand-ins for the browser parts.
- `test/fixtures.js` builds seven solves from known algorithms: a normal solve, a long pause in the middle of an F2L pair, an OLL skip, a one-move last step, a last step with slice moves, a cross on U, and a solve with a rotation.
- `test/fixture_session.txt` is the same seven solves as a file that csTimer can import. `node test/make_session.js > test/fixture_session.txt` regenerates it.

The cross results are checked against the output of csTimer's Cross solver for the same scramble.

## Not tested

- No real smart cube was used. All checks use built or sample solves with even timing (100ms per move), so real solves have not been looked at.
- Only the default colour theme and the desktop layout were looked at in a browser.
- The compressed build was looked at in a browser before the frozen header was added. After that, the compressed build was only compiled, and the frozen header was looked at in the uncompressed version served from `src/`.

## If you change this later

These are the rules that are easy to break.

1. After any change, run `node test/recons_test.js` and the `make ... check` command from the README. Both must pass.
2. Every text string shown to the user is a global variable such as `TOOLS_RECONS_DETAIL`. A new one must be added to **every** file in `src/lang/` and to the list in `src/js/lib/utillib.js`.3. A new source file must be added to both the `Makefile` (`timerSrc`) and `src/index.php`, in the same position. Prefer adding to an existing file.
4. The compressed build renames properties. Only names listed in a module's `return { ... }` are reachable from other modules. Do not read a property by a string name unless existing code already does so for that property.
5. Per-solve results are cached under the name `recons_cross`. The cache is not cleared when an option changes. Never store anything in it that depends on an option; the pause numbers are computed fresh each time for this reason.
6. With the option off, the Reconstruct tool must produce exactly the same page content as upstream. Keep every new element and class behind the `rcDetail` option.
7. In `calcRecons` the list of steps is stored backwards: index 0 is the last step of the method. For CFOP, 6 is the cross, 5 to 2 are the four pairs, 1 is OLL and 0 is PLL.
8. `cross.solve` wants moves as `[face, 1, power]`, where `face` is the position of the letter in `"FRUBLD"` and `power` is 1, 2 or 3. It returns six solutions in the order D, U, L, R, F, B, each written for the cube after the rotation in `cross.rotIdx`.
