'use strict';

var STEP_GAP = 300;
var MOVE_GAP = 100;

var CROSS = "F D' R2 B' L D F' D2";
var F2L_1 = "U R U' R'";
var F2L_2 = "U' L' U L";
var F2L_3 = "U R' U' R";
var F2L_4 = "U' L U L'";
var OLL_SUNE = "R U R' U R U2 R'";
var PLL_T = "R U R' U' R' F R2 U' R' U' R U R' F'";
var PLL_H_SLICE = "M2 U M2 U2 M2 U M2";
var PLL_H_FACE = "R2 U2 R U2 R2 U2 R2 U2 R U2 R2";

function splitAlg(alg) {
	return alg.split(' ').filter(Boolean);
}

function invertAlg(alg) {
	return splitAlg(alg).reverse().map(function(move) {
		if (move.endsWith("'")) {
			return move.slice(0, -1);
		}
		return move.endsWith('2') ? move : move + "'";
	}).join(' ');
}

function mapFaces(alg, faceMap) {
	return alg.replace(/[URFDLB]/g, function(face) {
		return faceMap[face] || face;
	});
}

function buildSolve(name, stepAlgs, scramble) {
	var timestamp = 0;
	var timedMoves = [];
	var plainMoves = [];
	stepAlgs.forEach(function(stepAlg) {
		splitAlg(stepAlg).forEach(function(token, moveIdx) {
			var parsedToken = /^([^+]+)(?:\+(\d+))?$/.exec(token);
			var gap = parsedToken[2] ? ~~parsedToken[2] : (moveIdx == 0 ? STEP_GAP : MOVE_GAP);
			timestamp = timedMoves.length == 0 ? 0 : timestamp + gap;
			timedMoves.push(parsedToken[1] + '@' + timestamp);
			plainMoves.push(parsedToken[1]);
		});
	});
	scramble = scramble || invertAlg(plainMoves.join(' '));
	return {
		name: name,
		scramble: scramble,
		crossAlg: stepAlgs[0],
		times: [[0, timestamp], scramble, name, 0, [timedMoves.join(' '), '333']]
	};
}

var NORMAL_STEPS = [CROSS, F2L_1, F2L_2, F2L_3, F2L_4, OLL_SUNE, PLL_T];
var normal = buildSolve('normal', NORMAL_STEPS);
var Z2_FACES = { U: 'D', D: 'U', R: 'L', L: 'R' };
var Y_FACES = { R: 'F', B: 'R', L: 'B', F: 'L' };

module.exports = {
	invertAlg: invertAlg,
	solves: {
		normal: normal,
		longPause: buildSolve('long mid-pair pause', [CROSS, F2L_1, "U' L'+900 U L", F2L_3, F2L_4, OLL_SUNE, PLL_T]),
		ollSkip: buildSolve('OLL skip', [CROSS, F2L_1, F2L_2, F2L_3, F2L_4, PLL_T]),
		oneMoveStep: buildSolve('one-move step', [CROSS, F2L_1, F2L_2, F2L_3, F2L_4, OLL_SUNE, 'U+500']),
		sliceMoves: buildSolve('slice moves',
			[CROSS, F2L_1, F2L_2, F2L_3, F2L_4, OLL_SUNE, PLL_H_SLICE],
			PLL_H_FACE + ' ' + invertAlg([CROSS, F2L_1, F2L_2, F2L_3, F2L_4, OLL_SUNE].join(' '))),
		upCross: buildSolve('cross on U', NORMAL_STEPS.map(function(stepAlg) {
			return mapFaces(stepAlg, Z2_FACES);
		})),
		rotation: buildSolve('rotation',
			[CROSS, F2L_1 + ' y'].concat(NORMAL_STEPS.slice(2).map(function(stepAlg) {
				return mapFaces(stepAlg, Y_FACES);
			})),
			normal.scramble)
	}
};
