'use strict';

var assert = require('assert');
var loadCstimer = require('./load_cstimer');
var fixtures = require('./fixtures');

var cstimer = loadCstimer({});
var recons = cstimer.recons;
var solves = fixtures.solves;
var STEP_NAMES = cstimer.cubeutil.getStepNames('cf4op');
var PAUSE_THRESHOLD = 400;

function calcStepPauses(stepMoves, pauseThreshold) {
	return Array.from(recons.calcStepPauses(stepMoves, pauseThreshold));
}

function getStepPauses(times, pauseThreshold) {
	var stepRecons = recons.calcRecons(times, 'cf4op').data;
	var stepPauses = {};
	STEP_NAMES.forEach(function(stepName, stepIdx) {
		stepPauses[stepName] = calcStepPauses((stepRecons[stepIdx] || [])[5] || [], pauseThreshold);
	});
	return stepPauses;
}

function getTotalPauseCnt(stepPauses) {
	return STEP_NAMES.reduce(function(pauseCnt, stepName) {
		return pauseCnt + stepPauses[stepName][1];
	}, 0);
}

function getCrossToolSolutions(scramble) {
	return cstimer.cross.solve(cstimer.cubeutil.parseScramble(scramble, 'FRUBLD'));
}

var tests = {
	'calcStepPauses counts only gaps above the threshold': function() {
		var stepMoves = [['R ', 0], ['U ', 400], ["R'", 801], ['U2', 900]];
		assert.deepStrictEqual(calcStepPauses(stepMoves, 400), [401, 1]);
		assert.deepStrictEqual(calcStepPauses(stepMoves, 300), [801, 2]);
		assert.deepStrictEqual(calcStepPauses([], 400), [0, 0]);
		assert.deepStrictEqual(calcStepPauses([['R ', 5000]], 400), [0, 0]);
	},

	'normal solve has no pauses even though steps are 300ms apart': function() {
		assert.strictEqual(getTotalPauseCnt(getStepPauses(solves.normal.times, PAUSE_THRESHOLD)), 0);
	},

	'long mid-pair pause is attributed to its own step only': function() {
		var stepPauses = getStepPauses(solves.longPause.times, PAUSE_THRESHOLD);
		assert.deepStrictEqual(stepPauses['f2l-2'], [900, 1]);
		assert.strictEqual(getTotalPauseCnt(stepPauses), 1);
		assert.strictEqual(getTotalPauseCnt(getStepPauses(solves.longPause.times, 1000)), 0);
	},

	'skipped OLL has a zero-length entry and no pause': function() {
		var stepRecons = recons.calcRecons(solves.ollSkip.times, 'cf4op').data;
		assert.strictEqual(stepRecons[1][3], 0);
		assert.strictEqual(stepRecons[1][5].length, 0);
		assert.strictEqual(getTotalPauseCnt(getStepPauses(solves.ollSkip.times, PAUSE_THRESHOLD)), 0);
	},

	'one-move PLL is merged into OLL and the gap before it becomes a pause': function() {
		var stepRecons = recons.calcRecons(solves.oneMoveStep.times, 'cf4op').data;
		assert.strictEqual(stepRecons[0][3], 0);
		assert.strictEqual(stepRecons[1][5].length, 8);
		var stepPauses = getStepPauses(solves.oneMoveStep.times, PAUSE_THRESHOLD);
		assert.deepStrictEqual(stepPauses['oll'], [500, 1]);
		assert.deepStrictEqual(stepPauses['pll'], [0, 0]);
	},

	'slice moves add two same-timestamp entries and no pause': function() {
		var stepRecons = recons.calcRecons(solves.sliceMoves.times, 'cf4op').data;
		assert.strictEqual(stepRecons[0][3], 7);
		assert.strictEqual(stepRecons[0][5].length, 11);
		assert.strictEqual(getTotalPauseCnt(getStepPauses(solves.sliceMoves.times, PAUSE_THRESHOLD)), 0);
	},

	'cross comparison matches the Cross tool for the same scramble': function() {
		Object.keys(solves).forEach(function(solveKey) {
			var solve = solves[solveKey];
			var solveCross = recons.calcCross(solve.times);
			var toolSolutions = getCrossToolSolutions(solve.scramble);
			var faceIdx = cstimer.cross.faceStr.indexOf(solveCross.face);
			var toolBestCnt = Math.min.apply(null, toolSolutions.map(function(toolSolution) {
				return toolSolution.length;
			}));
			assert.deepStrictEqual(Array.from(solveCross.optSol), Array.from(toolSolutions[faceIdx]), solveKey);
			assert.strictEqual(solveCross.optCnt, toolSolutions[faceIdx].length, solveKey);
			assert.strictEqual(solveCross.bestCnt, toolBestCnt, solveKey);
			assert.strictEqual(toolSolutions[cstimer.cross.faceStr.indexOf(solveCross.bestFace)].length, toolBestCnt, solveKey);
			assert.strictEqual(solveCross.moveCnt, recons.getMoveCnt(solve.crossAlg), solveKey);
			assert.ok(solveCross.bestCnt <= solveCross.optCnt && solveCross.optCnt <= solveCross.moveCnt, solveKey);
		});
	},

	'cross face follows the colour that was actually solved': function() {
		assert.strictEqual(recons.calcCross(solves.normal.times).face, 'D');
		assert.strictEqual(recons.calcCross(solves.upCross.times).face, 'U');
		assert.strictEqual(recons.calcCross(solves.rotation.times).face, 'D');
	},

	'cross move count matches the cross step of the reconstruction': function() {
		Object.keys(solves).forEach(function(solveKey) {
			var times = solves[solveKey].times;
			assert.strictEqual(recons.calcCross(times).moveCnt, recons.calcRecons(times, 'cf4op').data[6][3], solveKey);
		});
	},

	'cross replay starts from the solved-for position and stops when the cross is done': function() {
		Object.keys(solves).forEach(function(solveKey) {
			var solve = solves[solveKey];
			var solveCross = recons.calcCross(solve.times);
			var faceIdx = cstimer.cross.faceStr.indexOf(solveCross.face);
			assert.deepStrictEqual(
				Array.from(getCrossToolSolutions(solveCross.setupScramble)[faceIdx]), Array.from(solveCross.optSol), solveKey);
			assert.ok(solve.times[4][0].indexOf(solveCross.crossRecons) == 0, solveKey);
			var crossMoves = solveCross.crossRecons.replace(/@\d+/g, '');
			assert.strictEqual(recons.getMoveCnt(crossMoves), solveCross.moveCnt, solveKey);
		});
	},

	'cross already solved in the scramble counts zero moves': function() {
		var solveCross = recons.calcCross([[0, 600], "R U2 R' U' R U' R'", '', 0, ["R@0 U@100 R'@200 U@300 R@400 U2@500 R'@600", '333']]);
		assert.strictEqual(solveCross.face, 'D');
		assert.strictEqual(solveCross.moveCnt, 0);
		assert.strictEqual(solveCross.optCnt, 0);
	},

	'no cross data for a solve without a reconstruction or a DNF': function() {
		assert.strictEqual(recons.calcCross([[0, 1000], "R U R'", '', 0]), undefined);
		assert.strictEqual(recons.calcCross([[-1, 1000], "R U R'", '', 0, ["R@0 U'@100 R'@200", '333']]), undefined);
	},

	'cross data is served through the extra-info registry': function() {
		cstimer.setSolves([solves.normal.times]);
		assert.strictEqual(cstimer.getExtraInfo('recons_cross', 0).optCnt, 6);
	}
};

var failedCnt = 0;
Object.keys(tests).forEach(function(testName) {
	try {
		tests[testName]();
		console.log('ok   - ' + testName);
	} catch (err) {
		failedCnt++;
		console.log('FAIL - ' + testName + '\n' + err.stack);
	}
});
console.log(failedCnt ? failedCnt + ' test(s) failed' : 'all ' + Object.keys(tests).length + ' tests passed');
process.exit(failedCnt ? 1 : 0);
