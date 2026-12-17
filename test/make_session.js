'use strict';

var fs = require('fs');
var path = require('path');
var fixtures = require('./fixtures');

var baseDate = 1700000000;
var sessionSolves = Object.keys(fixtures.solves).map(function(solveKey, solveIdx) {
	var times = fixtures.solves[solveKey].times.slice();
	times[3] = baseDate + solveIdx * 60;
	return times;
});
var sessionFile = path.join(__dirname, 'fixture_session.txt');
fs.writeFileSync(sessionFile, JSON.stringify({ session1: sessionSolves }) + '\n');
console.log('wrote ' + sessionSolves.length + ' solves to ' + sessionFile);
