var recons = execMain(function() {
	var isEnable;
	var titleStr = TOOLS_RECONS_TITLE.split('|');

	var div = $('<div style="font-size:0.9em;">');
	// drag-to-resize: grab the top-left corner of the panel (it is pinned to the bottom-right of the window).
	// the text scales with the panel width; double-click the corner to go back to the default size
	var BASE_FONT = 0.9;
	var curFdiv;
	var grip = $('<div class="rcgrip" title="Drag to resize (double-click to reset)">').css({
		position: 'absolute', left: 0, top: 0, width: '16px', height: '16px', cursor: 'nwse-resize', 'z-index': 5,
		background: 'linear-gradient(135deg, #888 0, #888 2px, transparent 2px, transparent 5px, #888 5px, #888 7px, transparent 7px, transparent 10px, #888 10px, #888 12px, transparent 12px)',
		opacity: 0.7, 'touch-action': 'none'
	});
	div.css('position', 'relative').css('padding-top', '4px');

	function getSize() {
		return [~~kernel.getProp('rcW', 0), ~~kernel.getProp('rcH', 0)];
	}

	function applySize() {
		if (!curFdiv) {
			return;
		}
		var size = getSize();
		if (!size[0]) {
			curFdiv.css({ width: '', height: '', 'max-height': '' });
			table.css('width', '');
			div.css('font-size', BASE_FONT + 'em');
			fitTimerText();
			return;
		}
		var w = Math.min(size[0], window.innerWidth - 8);
		var h = Math.min(size[1], window.innerHeight - 8);
		curFdiv.css({ width: w + 'px', height: h + 'px', 'max-height': h + 'px' });
		// fit the text to the width: measure the table's natural width at the base font, then scale
		div.css('font-size', BASE_FONT + 'em');
		table.css('width', 'auto');
		var natW = table[0].getBoundingClientRect().width;
		var avail = curFdiv[0].clientWidth - (parseFloat(curFdiv.css('padding-right')) || 0) - 6; // padding-right hides the scrollbar
		var font = BASE_FONT;
		if (natW > 0 && avail > 0) {
			font = Math.max(0.5, Math.min(6, BASE_FONT * avail / natW));
		}
		div.css('font-size', font + 'em');
		table.css('width', '100%');
		fitTimerText();
	}

	// when the panel is enlarged, move (and if needed shrink) the timer digits + readout into the free space
	// left of or above the panel instead of letting the panel cover them
	var TIMER_SEL = '#lcd, #avgstr, #multiphase > div';
	var TIMER_GROUPS = ['#lcd, #avgstr', '#multiphase > div']; // each group is moved as one block

	function textBox(els) {
		var box = null;
		var range = document.createRange();
		els.each(function() {
			var walker = document.createTreeWalker(this, NodeFilter.SHOW_TEXT);
			var node;
			while ((node = walker.nextNode())) {
				if (!$.trim(node.nodeValue)) {
					continue;
				}
				range.selectNodeContents(node);
				var rects = range.getClientRects();
				for (var i = 0; i < rects.length; i++) {
					var r = rects[i];
					if (r.width <= 0 || r.height <= 0) {
						continue;
					}
					box = box ? {
						left: Math.min(box.left, r.left), top: Math.min(box.top, r.top),
						right: Math.max(box.right, r.right), bottom: Math.max(box.bottom, r.bottom)
					} : { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
				}
			}
		});
		return box;
	}

	function fitTimerText() {
		$(TIMER_SEL).css({ transform: '', 'transform-origin': '' });
		var panel = $('#toolsDiv')[0];
		if (!curFdiv || !isEnable || !getSize()[0] || !panel || $('html').hasClass('m')) {
			return;
		}
		for (var g = 0; g < TIMER_GROUPS.length; g++) {
			fitGroup($(TIMER_GROUPS[g]).filter(':visible'), panel);
		}
	}

	function fitGroup(els, panel) {
		var b = textBox(els);
		var p = panel.getBoundingClientRect();
		if (!b || !(b.left < p.right && p.left < b.right && b.top < p.bottom && p.top < b.bottom)) {
			return; // nothing covered
		}
		var lb = $('#leftbar:visible')[0];
		var minX = lb ? lb.getBoundingClientRect().right : 0;
		var minY = 0;
		var sd = $('#scrambleDiv:visible')[0];
		if (sd) {
			minY = sd.getBoundingClientRect().bottom;
		}
		var pad = 8;
		// candidate regions: left of the panel (full height), above the panel (full width)
		var regions = [
			{ left: minX, top: minY, right: p.left, bottom: window.innerHeight },
			{ left: minX, top: minY, right: window.innerWidth, bottom: p.top }
		];
		// carve the live 3D cube (and its battery/reset bar) out of the free space so the digits never land behind it
		$('#container canvas:visible, .gyroreset:visible').each(function() {
			var o = this.getBoundingClientRect();
			if (o.width <= 0 || o.height <= 0) {
				return;
			}
			var next = [];
			for (var i = 0; i < regions.length; i++) {
				var r = regions[i];
				if (!(o.left < r.right && r.left < o.right && o.top < r.bottom && r.top < o.bottom)) {
					next.push(r);
					continue;
				}
				next.push({ left: r.left, top: r.top, right: Math.min(r.right, o.left), bottom: r.bottom }); // left of it
				next.push({ left: Math.max(r.left, o.right), top: r.top, right: r.right, bottom: r.bottom }); // right of it
				next.push({ left: r.left, top: r.top, right: r.right, bottom: Math.min(r.bottom, o.top) }); // above it
				next.push({ left: r.left, top: Math.max(r.top, o.bottom), right: r.right, bottom: r.bottom }); // below it
			}
			regions = next;
		});
		var bw = b.right - b.left, bh = b.bottom - b.top;
		var best = null, bestK = 0;
		for (var i = 0; i < regions.length; i++) {
			var r = regions[i];
			var rw = r.right - r.left - pad * 2, rh = r.bottom - r.top - pad * 2;
			if (rw <= 0 || rh <= 0) {
				continue;
			}
			var k = Math.min(1, rw / bw, rh / bh);
			if (k > bestK + 0.01) {
				bestK = k;
				best = r;
			}
		}
		if (!best) {
			return;
		}
		var bcx = (b.left + b.right) / 2, bcy = (b.top + b.bottom) / 2;
		// keep the text where it is along an axis if it already fits there, else center it in the region
		var tcx = Math.min(Math.max(bcx, best.left + pad + bw * bestK / 2), best.right - pad - bw * bestK / 2);
		var tcy = Math.min(Math.max(bcy, best.top + pad + bh * bestK / 2), best.bottom - pad - bh * bestK / 2);
		els.each(function() {
			var er = this.getBoundingClientRect();
			$(this).css({
				'transform-origin': (bcx - er.left) + 'px ' + (bcy - er.top) + 'px',
				transform: 'translate(' + Math.round(tcx - bcx) + 'px,' + Math.round(tcy - bcy) + 'px) scale(' + bestK.toFixed(3) + ')'
			});
		});
	}

	$(function() {
		if (typeof MutationObserver == 'undefined') {
			return;
		}
		// the readout (time, turns, tps, ao5...) changes after each solve: re-place it
		var obs = new MutationObserver(function() {
			if (isEnable && getSize()[0]) {
				$.delayExec('recons_timerfit', fitTimerText, 150);
			}
		});
		$(TIMER_SEL).each(function() {
			obs.observe(this, { childList: true, subtree: true, characterData: true });
		});
	});

	$(window).resize(function() {
		$.delayExec('recons_size', applySize, 100);
	});

	(function() {
		var drag = null;

		function pt(e) {
			var t = e.originalEvent && e.originalEvent.touches ? e.originalEvent.touches[0] : e;
			return [t.clientX, t.clientY];
		}
		grip.on('mousedown touchstart', function(e) {
			if (!curFdiv) {
				return;
			}
			var p = pt(e);
			var r = curFdiv[0].getBoundingClientRect();
			drag = [p[0], p[1], r.width, r.height];
			e.preventDefault();
			e.stopPropagation();
		}).on('dblclick', function(e) {
			kernel.setProp('rcW', 0);
			kernel.setProp('rcH', 0);
			applySize();
			e.stopPropagation();
		}).on('click mouseup touchend keydown keyup', function(e) {
			if (e.type != 'click' && e.type != 'keydown' && e.type != 'keyup') {
				drag = null;
			}
			e.stopPropagation();
		});
		$(document).on('mousemove touchmove', function(e) {
			if (!drag) {
				return;
			}
			if (e.type == 'mousemove' && e.buttons === 0) {
				drag = null; // button was released somewhere we did not hear about (outside the window, etc.)
				return;
			}
			var p = pt(e);
			var w = Math.round(Math.max(150, Math.min(window.innerWidth - 8, drag[2] + drag[0] - p[0])));
			var h = Math.round(Math.max(60, Math.min(window.innerHeight - 8, drag[3] + drag[1] - p[1])));
			kernel.setProp('rcW', w);
			kernel.setProp('rcH', h);
			applySize();
			e.preventDefault();
		}).on('mouseup touchend touchcancel', function() {
			drag = null;
		});
		$(window).on('blur', function() {
			drag = null;
		});
	})();

	var reconsClick = $('<div>').append('<a target="_blank" class="exturl click"></a>');
	var table = $('<table class="table">');
	var rangeSelect = $('<select>');
	var methodSelect = $('<select>');
	var requestBack = $('<span class="click">');
	var tableTh = $('<tr>').append($('<th style="padding:0;">').append(methodSelect),
		'<th>' + titleStr[0] + '</th><th>' + titleStr[1] + '</th><th>' + titleStr[2] + '</th><th>' + titleStr[3] + '</th>');
	var detailTitleStr = TOOLS_RECONS_DETAIL.split('|');
	var detailTh = $('<th>' + detailTitleStr[0] + '</th><th>' + detailTitleStr[1] + '</th><th>' + detailTitleStr[2] + '</th>');
	var crossTitleStr = TOOLS_RECONS_CROSS.split('|');
	var crossTable = $('<table class="table">');
	var CROSS_REPLAY_MOVE_INTERVAL = 1200;
	var CROSS_REPLAY_TURN_DURATION = 700;
	var COLCUBE_FACE_ORDER = 'DLBURF';

	function parseMove(moveStr) {
		var movere = /^([URFDLB]w?|[EMSyxz]|2-2[URFDLB]w)(['2]?)@(\d+)$/;
		return movere.exec(moveStr);
	}

	function MoveCounterHTM() {
		this.clear();
	}

	MoveCounterHTM.prototype.push = function(move) {
		var axis = ~~(move / 3);
		var amask = 1 << axis;
		if (axis % 3 != this.lastMove % 3) {
			this.lastMove = axis;
			this.lastPow = 0;
		}
		this.moveCnt += (this.lastPow & amask) == amask ? 0 : 1;
		this.lastPow |= amask;
		this.moves.push(move);
	}

	MoveCounterHTM.prototype.clear = function() {
		this.lastPow = 0;
		this.lastMove = -3;
		this.moveCnt = 0;
		this.moves = [];
	}

	function MoveCounterLFMC() {
		this.clear();
	}

	MoveCounterLFMC.prototype.push = function(move) {
		var axis = ~~(move / 3);
		var pow = move % 3 + 1;
		if (axis != this.lastAxis) {
			this.lastAxis = axis;
			this.lastPow = 0;
		}
		var newPow = (this.lastPow + pow) % 4;
		var axisCnt = axis >= 6 ? 2 : 1; // slice move counted as 2 moves
		this.moveCnt += (newPow == 0 ? 0 : axisCnt) - (this.lastPow == 0 ? 0 : axisCnt);
		this.lastPow = newPow;
	}

	MoveCounterLFMC.prototype.clear = function() {
		this.lastPow = 0;
		this.lastAxis = -3;
		this.moveCnt = 0;
	}

	function getMoveCnt(sol, metric) {
		sol = sol.split(/ +/);
		var c = new mathlib.CubieCube();
		c.ori = 0;
		var cnter = metric == 'lfmc' ? new MoveCounterLFMC() : new MoveCounterHTM();
		for (var i = 0; i < sol.length; i++) {
			var effMove = c.selfMoveStr(sol[i], false);
			if (effMove != undefined) {
				cnter.push(effMove);
			}
		}
		return cnter.moveCnt;
	}

	function getScrambledCubie(solution) {
		var c = new mathlib.CubieCube();
		c.ori = 0;
		for (var i = solution.length - 1; i >= 0; i--) {
			c.selfMoveStr(solution[i], true);
		}
		c.selfConj();
		return c;
	}

	function calcRecons(times, method) {
		if (!times || !times[4] || times[0][0] < 0) {
			return;
		}
		var solution = times[4][0].split(/ +/);
		var c = getScrambledCubie(solution);
		var data = []; //[[start, firstMove, end, moveCnt, stepTransCubie, stepMoves, effMoves], [...], ...]
		var cnter = new MoveCounterHTM();
		var startCubieI = new mathlib.CubieCube();
		startCubieI.invFrom(c);
		// inspection duration (ms) recorded by smart-cube timers at times[4][3]; count it as the
		// first step's (cross) inspection, since the timer starts on the first turn
		var preInsp = Math.max(0, ~~times[4][3]);
		var tsStart = -preInsp;
		var tsFirst = 0;
		var stepMoves = [];
		var progress = cubeutil.getProgress(c, method);
		for (var i = 0; i < solution.length; i++) {
			var effMove = c.selfMoveStr(solution[i], false);
			if (effMove != undefined) {
				tsFirst = Math.min(tsFirst, c.tstamp);
				cnter.push(effMove);
				var axis = ~~(effMove / 3);
				stepMoves.push(["URFDLB".charAt(axis % 6) + " 2'".charAt(effMove % 3), c.tstamp]);
				if (axis >= 6) { // slice move
					stepMoves.push(["DLBURF".charAt(axis % 6) + "'2 ".charAt(effMove % 3), c.tstamp]);
				}
			}
			var curProg = cubeutil.getProgress(c, method);
			if (curProg < progress) {
				var transCubie = new mathlib.CubieCube();
				mathlib.CubieCube.CubeMult(startCubieI, c, transCubie);
				data[--progress] = [tsStart, tsFirst, c.tstamp, cnter.moveCnt, transCubie, stepMoves, cnter.moves.slice()];
				while (progress > curProg) {
					data[--progress] = [c.tstamp, c.tstamp, c.tstamp, 0, new mathlib.CubieCube(), [], []];
				}
				startCubieI.invFrom(c);
				tsStart = c.tstamp;
				cnter.clear();
				stepMoves = [];
				tsFirst = 1e9;
			}
		}

		for (var i = 0; i < data.length; i++) {
			if (data[i][3] != 1) {
				continue;
			}
			var j = i + 1;
			while (j < data.length && data[j][3] == 0) {
				j++;
			}
			if (j == data.length) {
				break;
			}
			cnter.clear();
			var ts = data[i][2];
			Array.prototype.push.apply(data[j][5], data[i][5]);
			Array.prototype.push.apply(data[j][6], data[i][6]);
			for (var m = 0; m < data[j][6].length; m++) {
				cnter.push(data[j][6][m]);
			}
			for (var m = 0; m < data[i][5].length; m++) {
				data[j][4].selfMoveStr(data[i][5][m][0], false);
			}
			data[j][2] = ts;
			data[j][3] = cnter.moveCnt;
			data[i] = [ts, ts, ts, 0, new mathlib.CubieCube(), [], []];
		}

		var stepCount = cubeutil.getStepCount(method);
		var rawMoves = [];
		for (var i = 0; i < stepCount; i++) {
			rawMoves[i] = (data[i] || [])[5] || [];
		}
		return {
			data: data,
			rawMoves: rawMoves.reverse(),
			preInsp: preInsp
		}
	}

	// which color the cross was built on, how many turns it took, and the optimal cross for that color
	var CROSS_EDGES = { U: [0, 1, 2, 3], R: [0, 4, 8, 11], F: [1, 5, 8, 9], D: [4, 5, 6, 7], L: [2, 6, 9, 10], B: [3, 7, 10, 11] };
	var CROSS_COLOR = { U: 'white', D: 'yellow', F: 'green', B: 'blue', R: 'red', L: 'orange' };
	var CROSS_ROT = { D: '', U: 'z2', L: "z'", R: 'z', F: "x'", B: 'x' };
	var crossCache = {};

	function crossSolvedFace(c) {
		for (var face in CROSS_EDGES) {
			var edges = CROSS_EDGES[face];
			var ok = true;
			for (var i = 0; i < 4; i++) {
				if (c.ea[edges[i]] != edges[i] << 1) {
					ok = false;
					break;
				}
			}
			if (ok) {
				return face;
			}
		}
		return null;
	}

	function getCrossInfo(times) {
		if (!times || !times[4] || typeof cross == 'undefined' || !cross.solve) {
			return null;
		}
		var key = times[4][0];
		if (key in crossCache) {
			return crossCache[key];
		}
		var moves = [];
		var toks = (times[4][0] || '').split(/ +/);
		for (var i = 0; i < toks.length; i++) {
			var m = /^([URFDLB])(['2]?)@/.exec(toks[i]);
			if (m) {
				moves.push(m[1] + m[2]);
			}
		}
		var ret = null;
		if (moves.length > 0) {
			// start state = inverse of the solution, so this works regardless of the scramble text
			var c = new mathlib.CubieCube();
			for (var i = moves.length - 1; i >= 0; i--) {
				c.selfMoveStr(moves[i], true);
			}
			var face = crossSolvedFace(c);
			var cnter = new MoveCounterHTM();
			for (var i = 0; i < moves.length && !face; i++) {
				var eff = c.selfMoveStr(moves[i], false);
				if (eff != undefined) {
					cnter.push(eff);
				}
				face = crossSolvedFace(c);
			}
			if (face) {
				var inv = [];
				for (var i = moves.length - 1; i >= 0; i--) {
					var mv = moves[i];
					inv.push(mv.length == 1 ? mv + "'" : (mv[1] == "'" ? mv[0] : mv));
				}
				var sols = cross.solve(cubeutil.parseScramble(inv.join(' '), 'FRUBLD'));
				var sol = sols['DULRFB'.indexOf(face)] || [];
				ret = {
					face: face,
					color: CROSS_COLOR[face],
					yours: cnter.moveCnt,
					optimal: sol.length,
					solution: (CROSS_ROT[face] ? CROSS_ROT[face] + ' ' : '') + sol.join(' ').replace(/ +/g, ' ').trim()
				};
			}
		}
		crossCache[key] = ret;
		return ret;
	}

	// identify the OLL/PLL/ZBLL case of one solve: {stepName: [caseName, imgSrc]}
	var CASE_STEPS = {
		cf4op: [['oll', 'cf4op_OLL', 'oll'], ['pll', 'cf4op_PLL', 'pll']],
		cf3zb: [['zbll', 'cf3zb_ZBLL', 'zbll']]
	};
	var caseImg = $('<img>');

	function getCaseInfo(method, idx) {
		var ret = {};
		var list = CASE_STEPS[method] || [];
		for (var i = 0; i < list.length; i++) {
			var caseData = stats.getExtraInfo('recons_' + list[i][1], idx);
			if (!caseData || caseData[0] == undefined) {
				continue;
			}
			var names = scrMgr.getExtra(list[i][2], 0) || [];
			var imgGen = scrMgr.getExtra(list[i][2], 2);
			var src = '';
			if (imgGen && names[caseData[0]] != undefined) {
				caseImg.removeAttr('src');
				try {
					imgGen(caseData[0], caseImg);
					src = caseImg.attr('src') || '';
				} catch (e) {} // e.g. a skip case with no picture
			}
			ret[list[i][0]] = [names[caseData[0]] || (caseData[0] == names.length ? 'skip' : '#' + caseData[0]), src]; // one past the last case = already solved
		}
		return ret;
	}

	function getPauseThreshold() {
		return kernel.getProp('rcDetail') ? ~~kernel.getProp('rcPauseT') : 0;
	}

	function calcStepPauses(stepMoves, pauseThreshold) {
		var pauseTime = 0;
		var pauseCnt = 0;
		for (var i = 1; i < stepMoves.length; i++) {
			var gap = stepMoves[i][1] - stepMoves[i - 1][1];
			if (gap > pauseThreshold) {
				pauseTime += gap;
				pauseCnt++;
			}
		}
		return [pauseTime, pauseCnt];
	}

	function getStepStats(stepName, stepRecons, pauseThreshold) {
		var stepStats = [stepName, stepRecons[1] - stepRecons[0], stepRecons[2] - stepRecons[1], stepRecons[3]];
		return pauseThreshold ? stepStats.concat(calcStepPauses(stepRecons[5] || [], pauseThreshold)) : stepStats;
	}

	function calcCross(times) {
		if (!times || !times[4] || times[0][0] < 0) {
			return;
		}
		var solution = times[4][0].split(/ +/);
		var c = getScrambledCubie(solution);
		var cnter = new MoveCounterHTM();
		var setupMoves = [];
		var crossFaces = [];
		var crossMoveCnt = 0;
		var crossTokenCnt = 0;
		var crossFace;
		var checkCross = function(replayedTokenCnt) {
			if (crossFaces.length == 0) {
				crossFaces = cubeutil.getStepSolvedFaces('cross', c);
				crossMoveCnt = cnter.moveCnt;
				crossTokenCnt = replayedTokenCnt;
			}
			if (crossFaces.length == 1) {
				crossFace = crossFaces[0];
			} else if (crossFaces.length > 1 && !crossFace) {
				crossFace = cubeutil.getStepSolvedFaces('f2l', c).filter(function(face) {
					return crossFaces.indexOf(face) != -1;
				})[0];
			}
		};
		checkCross(0);
		for (var i = 0; i < solution.length; i++) {
			var effMove = c.selfMoveStr(solution[i], false);
			if (effMove == undefined) {
				continue;
			}
			cnter.push(effMove);
			var axis = ~~(effMove / 3);
			var pow = effMove % 3;
			setupMoves.unshift(["FRUBLD".indexOf("URFDLB".charAt(axis % 6)), 1, 3 - pow]);
			if (axis >= 6) {
				setupMoves.unshift(["FRUBLD".indexOf("DLBURF".charAt(axis % 6)), 1, pow + 1]);
			}
			checkCross(i + 1);
		}
		var setupScramble = setupMoves.map(function(setupMove) {
			return "FRUBLD".charAt(setupMove[0]) + ['', '2', "'"][setupMove[2] - 1];
		}).join(' ');
		var optSols = cross.solve(setupMoves);
		var faceIdx = cross.faceStr.indexOf(crossFace);
		var bestIdx = faceIdx;
		for (var face = 0; face < optSols.length; face++) {
			if (optSols[face].length < optSols[bestIdx].length) {
				bestIdx = face;
			}
		}
		return {
			face: crossFace,
			moveCnt: crossMoveCnt,
			setupScramble: setupScramble,
			crossRecons: solution.slice(0, crossTokenCnt).join(' '),
			optSol: optSols[faceIdx],
			optCnt: getMoveCnt(optSols[faceIdx].join(' ')),
			bestFace: cross.faceStr[bestIdx],
			bestSol: optSols[bestIdx],
			bestCnt: getMoveCnt(optSols[bestIdx].join(' '))
		};
	}

	function detailTds(stepStats, sumSubt, isPercent, tdOpen) {
		if (stepStats.length < 6) {
			return '';
		}
		var turnTime = stepStats[2] - stepStats[4];
		return tdOpen + [
			isPercent ? Math.round(stepStats[4] / sumSubt * 1000) / 10 + '%' : kernel.pretty(stepStats[4]),
			Math.round(stepStats[5] * 10) / 10,
			stepStats[3] > 0 && turnTime > 0 ? Math.round(stepStats[3] / turnTime * 10000) / 10 : 'N/A'
		].join('</td>' + tdOpen) + '</td>';
	}

	function renderCross(solveCrosses) {
		var nCross = solveCrosses.length;
		if (nCross == 0) {
			crossTable.detach();
			return;
		}
		var moveCnt = 0;
		var optCnt = 0;
		var bestCnt = 0;
		for (var i = 0; i < nCross; i++) {
			moveCnt += solveCrosses[i].moveCnt;
			optCnt += solveCrosses[i].optCnt;
			bestCnt += solveCrosses[i].bestCnt;
		}
		var avgCntTd = function(cnt, isExtraShown) {
			var extraCnt = Math.round((moveCnt - cnt) / nCross * 10) / 10;
			return '<td>' + Math.round(cnt / nCross * 10) / 10 + (isExtraShown ? ' (+' + extraCnt + ')' : '') + '</td>';
		};
		var replayLink = function(setupScramble, crossMoves) {
			var slowCrossRecons = crossMoves.map(function(move, moveIdx) {
				return $.trim(move) + '@' + moveIdx * CROSS_REPLAY_MOVE_INTERVAL;
			}).join(' ');
			var link = $('<span class="click">').html('\u25b6');
			replay.bindDomElem(link, setupScramble, slowCrossRecons, '333', CROSS_REPLAY_TURN_DURATION);
			return link;
		};
		var crossColorSwatch = function(face) {
			var faceColors = kernel.getProp('colcube').match(/#[0-9a-fA-F]{3}/g);
			return $('<span>').attr('title', face).css({
				'display': 'inline-block',
				'width': '0.8em',
				'height': '0.8em',
				'border': '1px solid #000',
				'vertical-align': 'middle',
				'background-color': faceColors[COLCUBE_FACE_ORDER.indexOf(face)]
			});
		};
		var crossMovesTd = function(setupScramble, face, crossMoves) {
			return $('<td style="text-align:left;">').append(
				replayLink(setupScramble, crossMoves), ' ', crossColorSwatch(face), ' ' + $.map(crossMoves, $.trim).join(' '));
		};
		var optimalCrossTd = function(setupScramble, face, crossSol) {
			var rotation = cross.rotIdx[cross.faceStr.indexOf(face)].replace(/&nbsp;/g, '');
			return crossMovesTd(setupScramble, face, (rotation ? [rotation] : []).concat(crossSol));
		};
		var trs = [
			$('<tr>').append('<th>' + crossTitleStr[0] + '</th>' + avgCntTd(moveCnt, false)),
			$('<tr>').append('<th>' + crossTitleStr[1] + '</th>' + avgCntTd(optCnt, true)),
			$('<tr>').append('<th>' + crossTitleStr[2] + '</th>' + avgCntTd(bestCnt, true))
		];
		if (nCross == 1) {
			var solveCross = solveCrosses[0];
			var solveCrossMoves = solveCross.crossRecons ? solveCross.crossRecons.replace(/@\d+/g, '').split(' ') : [];
			trs[0].append(crossMovesTd(solveCross.setupScramble, solveCross.face, solveCrossMoves));
			trs[1].append(optimalCrossTd(solveCross.setupScramble, solveCross.face, solveCross.optSol));
			trs[2].append(optimalCrossTd(solveCross.setupScramble, solveCross.bestFace, solveCross.bestSol));
		}
		var headingTr = $('<tr>').append($('<th>').attr('colspan', nCross == 1 ? 3 : 2).text(crossTitleStr[3]));
		crossTable.empty().append(headingTr, trs[0], trs[1], trs[2]);
		table.after(crossTable);
	}

	// data = [[name, insp, exec, turn(, pause, pauseCnt)], ...]; preInsp: inspection counted in the first step
	function renderResult(stepData, tidx, isPercent, scramble, solve, solveCrosses, caseInfo, crossInfo, preInsp) {
		var isDetail = stepData[0].length > 4;
		preInsp = preInsp || 0;
		var infoColspan = isDetail ? 5 + detailTh.length : 5;
		if (solveCrosses && solveCrosses.length) {
			crossInfo = null; // the detailed cross table below already covers it
		}
		var maxSubt = 0;
		var sumSubt = 0;
		var stepSData = [];
		var sDataIdx = [];
		for (var i = 0; i < stepData.length; i++) {
			var subt = stepData[i][1] + stepData[i][2];
			sumSubt += subt;
			var names = stepData[i][0].split('-');
			if (stepSData.length == 0 || stepSData.at(-1)[0] != names[0]) {
				stepSData.push([names[0], 0, 0, 0]);
			}
			sDataIdx[i] = stepSData.length - 1;
			var lData = stepSData.at(-1);
			for (var j = 1; j < stepData[i].length; j++) {
				lData[j] = (lData[j] || 0) + stepData[i][j];
			}
			maxSubt = Math.max(lData[1] + lData[2], maxSubt);
		}

		var tdOpen = '<td style="padding-bottom:0;padding-top:0;">';
		var trTpl =
			'<tr style="{0}" data="{1}"><td rowspan=2 class="{8}" style="padding-bottom:0;padding-top:0;">{1}</td><td colspan=' + (isDetail ? 4 + detailTh.length : 4) + ' style="padding:0;">' +
			'<span class="cntbar sty2" style="height:0.2em;float:left;border:none;width:{2}%;">&nbsp;</span>' +
			'<span class="cntbar" style="height:0.2em;float:left;border:none;width:{3}%;">&nbsp;</span></td></tr>' +
			'<tr style="{0}" data="{1}">' +
			'<td style="padding-bottom:0;padding-top:0;">{4}</td>' +
			'<td style="padding-bottom:0;padding-top:0;">{5}</td>' +
			'<td style="padding-bottom:0;padding-top:0;">{6}</td>' +
			'<td style="padding-bottom:0;padding-top:0;">{7}</td>{9}' +
			'</tr>';

		var str = [];
		var totIns = 0;
		var totExec = 0;
		var totMov = 0;
		var totPre = 0;
		var totPause = 0;
		var totPauseCnt = 0;
		var curSIdx = -1;
		for (var i = 0; i < stepData.length; i++) {
			var val = stepData[i];
			totIns += val[1];
			totExec += val[2];
			totMov += val[3];
			totPre += i == 0 ? preInsp : 0;
			totPause += val[4] || 0;
			totPauseCnt += val[5] || 0;
			var isSuperStep = sDataIdx[i] == sDataIdx[i + 1] && sDataIdx[i] != sDataIdx[i - 1];
			if (isSuperStep) {
				curSIdx = sDataIdx[i];
				var sval = stepSData[curSIdx];
				str.push($.format(trTpl, [
					'',
					sval[0],
					sval[1] / maxSubt * 100,
					sval[2] / maxSubt * 100,
					isPercent ? Math.round(sval[1] / sumSubt * 1000) / 10 + '%' : kernel.pretty(sval[1]),
					isPercent ? Math.round(sval[2] / sumSubt * 1000) / 10 + '%' : kernel.pretty(sval[2]),
					Math.round(sval[3] * 10) / 10,
					sval[3] > 0 && sval[1] + sval[2] > 0 ? Math.round(sval[3] / (sval[1] + sval[2]) * 10000 ) / 10 : 'N/A',
					'click sstep',
					detailTds(sval, sumSubt, isPercent, tdOpen)
				]));
			}
			str.push($.format(trTpl, [
				sDataIdx[i] == curSIdx ? 'display:none;' : '',
				val[0],
				val[1] / maxSubt * 100,
				val[2] / maxSubt * 100,
				isPercent ? Math.round(val[1] / sumSubt * 1000) / 10 + '%' : kernel.pretty(val[1]),
				isPercent ? Math.round(val[2] / sumSubt * 1000) / 10 + '%' : kernel.pretty(val[2]),
				Math.round(val[3] * 10) / 10,
				val[3] > 0 && val[1] + val[2] - (i == 0 ? preInsp : 0) > 0 ? Math.round(val[3] / (val[1] + val[2] - (i == 0 ? preInsp : 0)) * 10000 ) / 10 : 'N/A',
				['oll', 'pll', 'zbll'].indexOf(val[0]) != -1 ? 'click' : '',
				detailTds(val, sumSubt, isPercent, tdOpen)
			]));
			if (val[0] == 'cross' && crossInfo) {
				var diff = crossInfo.yours - crossInfo.optimal;
				str.push('<tr data="xinfo"><td colspan=' + infoColspan + ' style="text-align:left;padding:0.1em 0.3em;font-size:0.8em;">' +
					'&#8627; ' + crossInfo.color + ' cross: you <b>' + crossInfo.yours + '</b> &middot; optimal <b>' + crossInfo.optimal + '</b>' +
					(diff > 0 ? ' <span style="opacity:0.7;">(+' + diff + ')</span>' : ' &#10003;') +
					'<br><span style="opacity:0.8;">' + crossInfo.solution + '</span></td></tr>');
			}
			var cinfo = caseInfo && caseInfo[val[0]];
			if (cinfo) {
				str.push('<tr><td colspan=' + infoColspan + ' style="text-align:left;padding:0.1em 0.3em;font-size:0.8em;">' +
					'&#8627; ' + val[0].toUpperCase() + ' case: <b>' + cinfo[0] + '</b>' +
					(cinfo[1] ? ' <img src="' + cinfo[1] + '" style="display:inline-block;width:1.6em;height:1.6em;vertical-align:middle;">' : '') +
					'</td></tr>');
			}
		}
		var totStats = isDetail ? [null, totIns, totExec, totMov, totPause, totPauseCnt] : [];
		var endTr = $('<tr>').append(tidx ? $('<td>').append(requestBack) : $('<td style="padding:0;">').append(rangeSelect),
			'<td>' + (isPercent ? Math.round(totIns / sumSubt * 1000) / 10 + '%' : kernel.pretty(totIns)) + '</td>' +
			'<td>' + (isPercent ? Math.round(totExec / sumSubt * 1000) / 10 + '%' : kernel.pretty(totExec)) + '</td>',
			$('<td>').append((scramble || solve) ? reconsClick : Math.round(totMov * 10) / 10),
			'<td>' + (totMov > 0 && totIns + totExec - totPre > 0 ? Math.round(totMov / (totIns + totExec - totPre) * 10000 ) / 10 : 'N/A') + '</td>' +
			detailTds(totStats, sumSubt, isPercent, '<td>'));
		syncDetailTh(isDetail);
		renderCross(solveCrosses || []);
		table.empty().append(tableTh);
		tableTh.after(str.join(''), endTr);
		rangeSelect.unbind('change').change(procClick);
		methodSelect.unbind('change').change(procClick);
		table.unbind('click').click(procClick);
		requestBack.text('No.' + tidx);
		applySize();
		if (scramble || solve) {
			reconsClick.children('a').attr('href', cubeutil.getAlgCubingUrl(solve, scramble, tools.getCurPuzzle())).text(Math.round(totMov * 10) / 10);
		}
	}

	function syncDetailTh(isDetail) {
		tableTh.addClass('stickyhead'); // header row stays put while the table scrolls
		if (isDetail) {
			tableTh.append(detailTh);
		} else {
			detailTh.detach();
		}
	}

	function renderEmpty(isRequest) {
		syncDetailTh(false);
		renderCross([]);
		table.empty().append(tableTh);
		tableTh.after(
			$('<tr>').append(
				isRequest ? $('<td>').append(requestBack) : $('<td style="padding:0;">').append(rangeSelect),
				'<td colspan=4>' + TOOLS_RECONS_NODATA + '</td>')
		);
		rangeSelect.unbind('change').change(procClick);
		methodSelect.unbind('change').change(procClick);
		table.unbind('click').click(procClick);
		requestBack.text('---');
		applySize();
	}

	function execFunc(fdiv, signal) {
		if (!(isEnable = (fdiv != undefined))) {
			if (curFdiv) {
				curFdiv.css({ width: '', height: '', 'max-height': '' });
				curFdiv = undefined;
			}
			$(TIMER_SEL).css({ transform: '', 'transform-origin': '' });
			return;
		}
		if (/^scr/.exec(signal)) {
			return;
		}
		curFdiv = fdiv;
		fdiv.empty().append(div.append(grip, table));
		applySize();
		update();
	}

	function reqRecons(signal, value) {
		if (!isEnable) {
			return;
		}
		var method = methodSelect.val() || 'cf4op';
		var isPercent = method.endsWith('%');
		method = method.replace('%', '');
		var times = value[0];
		var rec = calcRecons(times, method);
		if (!rec) {
			renderEmpty(true);
			return;
		}
		var data = rec.data;
		var steps = cubeutil.getStepNames(method);
		var stepData = [];
		var pauseThreshold = getPauseThreshold();
		for (var i = steps.length - 1; i >= 0; i--) {
			stepData.push(getStepStats(steps[i], data[i] || [0, 0, 0, 0], pauseThreshold));
		}
		var solveCross = pauseThreshold && steps.indexOf('cross') != -1 && calcCross(times);
		var solve = cubeutil.getPrettyReconstruction(rec.rawMoves, method).prettySolve;
		renderResult(stepData, value[1] + 1, isPercent, times[1], solve, solveCross ? [solveCross] : [], getCaseInfo(method, value[1]),
			method != 'roux' ? getCrossInfo(times) : null, rec.preInsp || 0);
	}

	function update() {
		if (!isEnable) {
			return;
		}
		var nsolv = stats.getTimesStatsTable().timesLen;
		var nrec = rangeSelect.val();
		if (nrec == 'single') {
			nrec = Math.min(1, nsolv);
		} else if (nrec == 'mo5') {
			nrec = Math.min(5, nsolv);
		} else if (nrec == 'mo12') {
			nrec = Math.min(12, nsolv);
		} else if (nrec == 'mo100') {
			nrec = Math.min(100, nsolv);
		} else {
			nrec = nsolv;
		}
		if (!nrec) {
			renderEmpty(false);
			return;
		}
		var method = methodSelect.val() || 'cf4op';
		var isPercent = method.endsWith('%');
		method = method.replace('%', '');
		var steps = cubeutil.getStepNames(method);
		var nvalid = 0;
		var totPreInsp = 0;
		var stepData = [];
		var pauseThreshold = getPauseThreshold();
		var isCrossShown = pauseThreshold && steps.indexOf('cross') != -1;
		var solveCrosses = [];
		for (var s = nsolv - 1; s >= nsolv - nrec; s--) {
			var rec = stats.getExtraInfo('recons_' + method, s);
			if (!rec) {
				continue;
			}
			var data = rec.data;
			nvalid++;
			totPreInsp += rec.preInsp || 0;
			for (var i = steps.length - 1; i >= 0; i--) {
				var stepStats = getStepStats(steps[i], data[i] || [0, 0, 0, 0], pauseThreshold);
				var sidx = steps.length - i - 1;
				stepData[sidx] = stepData[sidx] || [steps[i]];
				for (var j = 1; j < stepStats.length; j++) {
					stepData[sidx][j] = (stepData[sidx][j] || 0) + stepStats[j];
				}
			}
			var solveCross = isCrossShown && stats.getExtraInfo('recons_cross', s);
			if (solveCross) {
				solveCrosses.push(solveCross);
			}
		}
		if (nvalid == 0) {
			renderEmpty(false);
			return;
		}
		for (var i = 0; i < steps.length; i++) {
			for (var j = 1; j < stepData[i].length; j++) {
				stepData[i][j] /= nvalid;
			}
		}
		if (nrec == 1) {
			var solve = cubeutil.getPrettyReconstruction(rec.rawMoves, method).prettySolve;
			renderResult(stepData, null, isPercent, stats.timesAt(nsolv - 1)[1], solve, solveCrosses, getCaseInfo(method, nsolv - 1),
				method != 'roux' ? getCrossInfo(stats.timesAt(nsolv - 1)) : null, totPreInsp / nvalid);
		} else {
			renderResult(stepData, null, isPercent, undefined, undefined, solveCrosses, null, null, totPreInsp / nvalid);
		}
	}

	var casesDialogContent = $('<div>').css('padding', '1em');
	var casesDataLink = $('<a>').css('display', 'none');
	var casesDialog = $('<div>').append(casesDialogContent, casesDataLink);

	function exportCaseStatsData() {
		var [method, data] = caseStat.update();
		data = data.map(function (c) {
			return {
				caseId: c[0],
				caseName: c[1],
				count: c[2],
				inspPct: Number(c[3]),
				execPct: Number(c[4]),
				insp: Number(c[5]),
				exec: Number(c[6]),
				turns: Number(c[7]),
				tps: Number(c[8]),
				caseImage: c[9]
			}
		});
		var blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
		var url = URL.createObjectURL(blob);
		casesDataLink.attr({
			href: url,
			download: method + '_cases_stats.json'
		}).get(0).click();
		setTimeout(function () {
			URL.revokeObjectURL(blob);
		}, 5000);
		return false;
	}

	function showCasesDialog(method) {
		kernel.setProp('rcCaseMthd', (method == 'ZBLL' ? 'cf3zb_' : 'cf4op_') + method);
		caseStat.execFunc(casesDialogContent);
		var onCloseDialog = function () {
			caseStat.execFunc();
		}
		kernel.showDialog([casesDialog, onCloseDialog, undefined, onCloseDialog, [EXPORT_TOFILE, exportCaseStatsData]], 'casestats', TOOLS_RECONS_CASESSTAT);
	}

	function procClick(e) {
		if (e.type == 'change') {
			kernel.setProp('rcMthd', methodSelect.val());
			update();
			return;
		}
		var target = $(e.target);
		if (['oll', 'pll', 'zbll'].indexOf(target.text()) != -1) {
			return showCasesDialog(target.text().toUpperCase());
		}
		if (!target.is('.click') || target.is('.exturl')) {
			return;
		}
		if (!target.is('.sstep')) {
			update();
			return;
		}
		var obj = target.parent();
		var prefix = obj.attr('data') + '-';
		obj = obj.next().next();
		while (obj && obj.attr('data').startsWith(prefix)) {
			obj.toggle();
			obj = obj.next();
		}
	}

	function substepMetric(method, start, end, times, idx) {
		var rec = stats.getExtraInfo('recons_' + method, idx);
		if (!rec) {
			return -1;
		}
		var startTime = (rec.data[start[0]] || [0, 0, 0, 0])[start[1]];
		var endTime = (rec.data[end[0]] || [0, 0, 0, 0])[end[1]];
		return endTime - startTime;
	}

	function cumStepMetric(method, isInsp, times, idx) {
		var rec = stats.getExtraInfo('recons_' + method, idx);
		if (!rec) {
			return -1;
		}
		var ret = 0;
		for (var i = 0; i < rec.data.length; i++) {
			var stepData = rec.data[i] || [0, 0, 0, 0];
			ret += isInsp ? stepData[1] - stepData[0] : stepData[2] - stepData[1];
		}
		return ret;
	}

	$(function() {
		if (typeof tools != "undefined") {
			tools.regTool('recons', TOOLS_RECONS + '>' + TOOLS_RECONS_SUB.split('|')[0], execFunc);
			kernel.regProp('tools', 'rcDetail', 0, PROPERTY_RCDETAIL, [false], 1);
			kernel.regProp('tools', 'rcPauseT', 1, PROPERTY_RCPAUSET, [400, [200, 300, 400, 500, 600, 800, 1000, 1500], ['200ms', '300ms', '400ms', '500ms', '600ms', '800ms', '1000ms', '1500ms']], 1);
			kernel.regListener('recons', 'property', update, /^rc(?:Detail|PauseT)$/);
		}
		kernel.regListener('recons', 'reqrec', reqRecons);
		var ranges = ['single', 'mo5', 'mo12', 'mo100', 'all'];
		for (var i = 0; i < ranges.length; i++) {
			rangeSelect.append('<option value="' + ranges[i] + '">' + ranges[i] + '</option>');
		}
		var methods = [['cf4op', 'cfop'], ['roux', 'roux'], ['cf3zb', 'cfzb']];
		for (var i = 0; i < methods.length; i++) {
			methodSelect.append('<option value="' + methods[i][0] + '">' + methods[i][1] + '</option>');
			methodSelect.append('<option value="' + methods[i][0] + '%">' + methods[i][1] + '%</option>');
		}
		methodSelect.val(kernel.getProp('rcMthd', 'cf4op'));

	});

	(function() {
		stats.regUtil('recons', update);
		stats.regExtraInfo('recons_n', (times) => calcRecons(times, 'n'));
		stats.regExtraInfo('recons_cf4op', (times) => calcRecons(times, 'cf4op'));
		stats.regExtraInfo('recons_roux', (times) => calcRecons(times, 'roux'));
		stats.regExtraInfo('recons_cf3zb', (times) => calcRecons(times, 'cf3zb'));
		stats.regExtraInfo('recons_cross', calcCross);
		stats.regExtraInfo('recons_cfop_ct',
			substepMetric.bind(null, 'cf4op', [6, 0], [6, 2]),
			['cross ' + STATS_TIME, kernel.pretty]);
		stats.regExtraInfo('recons_cfop_ft',
			substepMetric.bind(null, 'cf4op', [5, 0], [2, 2]),
			['F2L ' + STATS_TIME, kernel.pretty]);
		stats.regExtraInfo('recons_cfop_ot',
			substepMetric.bind(null, 'cf4op', [1, 0], [1, 2]),
			['OLL ' + STATS_TIME, kernel.pretty]);
		stats.regExtraInfo('recons_cfop_pt',
			substepMetric.bind(null, 'cf4op', [0, 0], [0, 2]),
			['PLL ' + STATS_TIME, kernel.pretty]);
		stats.regExtraInfo('recons_cfop_it',
			cumStepMetric.bind(null, 'cf4op', true),
			['CFOP ' + titleStr[0], kernel.pretty]);
		stats.regExtraInfo('recons_cfop_et',
			cumStepMetric.bind(null, 'cf4op', false),
			['CFOP ' + titleStr[1], kernel.pretty]);
		stats.regExtraInfo('mvcnt_htm', function(times, idx) {
			return (!times || !times[4]) ? -1 : getMoveCnt(times[4][0]);
		}, ['HTM', function(val) {
			return "" + (val >= 0 ? val.toFixed(kernel.getProp('useMilli') ? 3 : 2).replace(/\.?0+$/, '') : 'N/A');
		}, function(val) {
			return "" + (val >= 0 ? val.toFixed(kernel.getProp('useMilli') ? 3 : 2) : 'N/A');
		}]);
		stats.regExtraInfo('recons_n_fps', function(times, idx) {
			var moveCnt = stats.getExtraInfo('mvcnt_htm', idx);
			if (!moveCnt || moveCnt == -1 || times[0][0] < 0) {
				return -1;
			}
			return 1e9 - moveCnt / Math.max(1, times[0][1]) * 1000;
		}, ['FPS', function(val) {
			return "" + (val > 0 ? (1e9 - val).toFixed(kernel.getProp('useMilli') ? 3 : 2) : 'N/A');
		}]);
		stats.regExtraInfo('mvcnt_lfmc', function(times, idx) {
			return (!times || !times[4]) ? -1 : getMoveCnt(times[4][0], 'lfmc');
		}, ['Linear FMC', function(val) {
			return "" + (val >= 0 ? val.toFixed(kernel.getProp('useMilli') ? 3 : 2).replace(/\.?0+$/, '') : 'N/A');
		}, function(val) {
			return "" + (val >= 0 ? val.toFixed(kernel.getProp('useMilli') ? 3 : 2) : 'N/A');
		}]);
	})();

	return {
		calcRecons: calcRecons,
		calcStepPauses: calcStepPauses,
		calcCross: calcCross,
		getMoveCnt: getMoveCnt
	}
});

var caseStat = execMain(function() {
	var isEnable;
	var titleStr = TOOLS_RECONS_TITLE.split('|');

	var div = $('<div style="font-size:0.9em;">');
	var table = $('<table class="table">');
	var methodStepSelect = $('<select>');
	var tableTh = $('<tr class="stickyhead">').append(
		$('<th>').attr('colspan', 2).css('padding', '0').append(methodStepSelect),
		$('<th>').addClass('click').attr('data-sort-column', 2).append('N'),
		$('<th>').addClass('click').attr('data-sort-column', 5).append(titleStr[0]),
		$('<th>').addClass('click').attr('data-sort-column', 6).append(titleStr[1]),
		$('<th>').addClass('click').attr('data-sort-column', 7).append(titleStr[2]),
		$('<th>').addClass('click').attr('data-sort-column', 8).append(titleStr[3])
	);
	var steps = {
		cf4op_PLL: { method: 'cf4op', step: 'PLL', type: 'pll', stage: 0, start: 0, end: 21 },
		cf4op_OLL: { method: 'cf4op', step: 'OLL', type: 'oll', stage: 1, start: 1, end: 58 },
		cf3zb_ZBLL: { method: 'cf3zb', step: 'ZBLL', type: 'zbll', stage: 0, start: 0, end: 493 }
	};

	function update() {
		if (!isEnable) {
			return;
		}
		var nsolv = stats.getTimesStatsTable().timesLen;
		var nrec = nsolv;
		var methodStep = methodStepSelect.val() || 'cf4op_PLL';
		var cfg = steps[methodStep] || steps.cf4op_PLL;
		var names = scrMgr.getExtra(cfg.type, 0);
		var imgGen = scrMgr.getExtra(cfg.type, 2);
		var nvalid = 0;
		var caseCnts = [];
		for (var s = nsolv - 1; s >= nsolv - nrec; s--) {
			var caseData = stats.getExtraInfo('recons_' + methodStep, s);
			if (!caseData) {
				continue;
			}
			nvalid++;
			var cur = caseData[0];
			caseCnts[cur] = caseCnts[cur] || [0, 0, 0, 0];
			var cumData = [1].concat(caseData.slice(1));
			for (var i = 0; i < 4; i++) {
				caseCnts[cur][i] += cumData[i];
			}
		}

		var trTpl =
			'<tr><td rowspan=2 style="padding-bottom:0;padding-top:0;">{1}</td>' +
			'<td rowspan=2 style="padding:0;width:2em;"><img/></td>' +
			'<td rowspan=2 style="padding-bottom:0;padding-top:0;">{2}</td>' +
			'<td colspan=4 style="padding:0;">' +
			'<span class="cntbar sty2" style="height:0.25em;float:left;border:none;width:{3}%;">&nbsp;</span>' +
			'<span class="cntbar" style="height:0.25em;float:left;border:none;width:{4}%;">&nbsp;</span></td></tr>' +
			'<tr>' +
			'<td style="padding-bottom:0;padding-top:0;">{5}</td>' +
			'<td style="padding-bottom:0;padding-top:0;">{6}</td>' +
			'<td style="padding-bottom:0;padding-top:0;">{7}</td>' +
			'<td style="padding-bottom:0;padding-top:0;">{8}</td>' +
			'</tr>';

		table.empty().append(tableTh.unbind('click').click(procHeaderClick));

		var maxSubt = 0;
		for (var i = cfg.start; i < cfg.end; i++) {
			if (!caseCnts[i]) {
				continue;
			}
			maxSubt = Math.max(maxSubt, (caseCnts[i][1] + caseCnts[i][2]) / caseCnts[i][0]);
		}

		var trdata = [];
		for (var i = cfg.start; i < cfg.end; i++) {
			if (!caseCnts[i]) {
				continue;
			}
			var caseCnt = caseCnts[i];
			trdata.push([
				i,
				names[i],
				caseCnt[0],
				caseCnt[1] / caseCnt[0] / maxSubt * 100,
				caseCnt[2] / caseCnt[0] / maxSubt * 100,
				kernel.pretty(caseCnt[1] / caseCnt[0]),
				kernel.pretty(caseCnt[2] / caseCnt[0]),
				Math.round(caseCnt[3] / caseCnt[0] * 10) / 10,
				Math.round(caseCnt[3] / (caseCnt[1] + caseCnt[2]) * 10000) / 10
			]);
		}

		var sortCol = kernel.getProp('rcCaseSortCol', 2);
		var sortDir = kernel.getProp('rcCaseSortDir', 'desc');
		trdata.sort(function (a, b) {
			if (sortDir == 'desc') [a, b] = [b, a];
			return a[sortCol] - b[sortCol];
		});

		for (var row of trdata) {
			var curTr = $($.format(trTpl, row));
			var img = curTr.find('img');
			img.css({
				'width': '2em',
				'height': '2em',
				'display': 'block'
			});
			imgGen(row[0], img);
			row.push(img.attr('src'));
			table.append(curTr);
		}
		methodStepSelect.unbind('change').change(procMethodChange);
		if (nvalid == 0) {
			tableTh.after('<tr><td colspan=7>' + TOOLS_RECONS_NODATA + '</td></tr>');
			return [cfg.step, []];
		}
		return [cfg.step, trdata];
	}

	function procMethodChange(e) {
		kernel.setProp('rcCaseMthd', methodStepSelect.val());
		update();
	}

	function procHeaderClick(e) {
		var sortCol = $(e.target).data('sort-column');
		if (sortCol) {
			var prevSortCol = kernel.getProp('rcCaseSortCol');
			kernel.setProp('rcCaseSortCol', sortCol);
			if (prevSortCol == sortCol) {
				kernel.setProp('rcCaseSortDir', kernel.getProp('rcCaseSortDir') == 'desc' ? 'asc' : 'desc');
			}
			update();
		}
	}

	function execFunc(fdiv, signal) {
		if (!(isEnable = (fdiv != undefined))) {
			return;
		}
		if (/^scr/.exec(signal)) {
			return;
		}
		fdiv.empty().append(div.append(table));
		methodStepSelect.val(kernel.getProp('rcCaseMthd', 'cf4op_PLL'));
		update();
	}

	var c;

	function calcCaseExtra(cfg, time, idx) {
		var rec = stats.getExtraInfo('recons_' + cfg.method, idx);
		if (!rec) {
			return;
		}
		var data = rec.data;
		var sdata = data[cfg.stage];
		if (!sdata) {
			return;
		}
		c = c || new mathlib.CubieCube();
		c.invFrom(sdata[4]);
		var facelet = c.toFaceCube();
		var cur = scrMgr.identCase(cfg.type, facelet, { input: 'facelet' });
		return [cur, sdata[1] - sdata[0], sdata[2] - sdata[1], sdata[3]];
	}

	$(function() {
		if (typeof tools != "undefined") {
			tools.regTool('casestat', TOOLS_RECONS + '>' + TOOLS_RECONS_SUB.split('|')[1], execFunc);
		}
		stats.regUtil('casestat', update);
		Object.keys(steps).forEach((methodStep) => {
			var cfg = steps[methodStep];
			methodStepSelect.append(`<option value="${methodStep}">${cfg.step}</option>`);
			stats.regExtraInfo(`recons_${methodStep}`, calcCaseExtra.bind(null, cfg));
		});
	});

	return {
		execFunc: execFunc,
		update: update
	}

});

var scatter = execMain(function() {
	var canvas = $('<canvas>'), ctx;
	var scatterDiv = $('<div style="text-align:center">');
	var methodSelect = $('<select>');
	var slowSpan = $('<span style="font-size:0.8em;">');

	var isEnable = false;

	var offx = 0,
		offy = 0;
	var width, height;

	var offtx = 0;
	var amptx = 1;
	var offty = 0;
	var ampty = 1;

	function renderEmpty() {
		slowSpan.html(TOOLS_RECONS_NODATA);
		methodSelect.unbind('change').change(procClick);
		scatterDiv.hide();
	}

	function renderRecons(times, method) {
		if (!times || !times[4]) {
			return renderEmpty();
		}
		var rec = recons.calcRecons(times, method);
		if (!rec) {
			return renderEmpty();
		}
		scatterDiv.show();
		ctx = canvas[0].getContext('2d');
		var imgSize = kernel.getProp('imgSize') / 10;
		width = 50;
		canvas.width(8 * imgSize * 1.2 + 'em');
		canvas.height(4 * imgSize * 1.2 + 'em');
		canvas.attr('width', 8 * width + 1);
		canvas.attr('height', 4 * width + 5);
		height = 4 * width;
		width = 8 * width;

		var finalTime = rec.data[0][2];
		var moveLen = 0;
		for (var i = 0; i < rec.data.length; i++) {
			moveLen += rec.data[i][5].length;
		}
		var avgGap = finalTime / (moveLen - 1);
		fill([0, 1, 1, 0, 0], [0, 0, 1, 1, 0], '#fff');
		var curMoveIdx = 0;
		var lastTime = 0;
		var xs = [];
		var ys = [];
		var arcs = [];
		var slow0 = 0;
		var slow1 = 0;
		for (var i = rec.data.length - 1; i >= 0; i--) {
			var substep = rec.data[i];
			for (var j = 0; j < substep[5].length; j++) {
				ys.push(curMoveIdx / (moveLen - 1));
				xs.push(substep[5][j][1] / finalTime);
				curMoveIdx++;
				if (xs.length > 1) {
					ctx.lineWidth = 3;
					var col = '#888';
					if (xs[1] - xs[0] > 3 / (moveLen - 1)) {
						col = '#f00';
						slow0 += xs[1] - xs[0];
					} else if (xs[1] - xs[0] > 2 / (moveLen - 1)) {
						col = '#00f';
						slow1 += xs[1] - xs[0];
					}
					plot(xs, ys, col);
					xs = xs.slice(xs.length - 1);
					ys = ys.slice(ys.length - 1);
				}
			}
			if (i != 0) {
				arcs.push([xs[0] * (width - offx) + offx, (1 - ys[0]) * (height - offy) + offy]);
			}
		}
		for (var i = 0; i < arcs.length; i++) {
			ctx.strokeStyle = '#000';
			ctx.lineWidth = 1;
			ctx.beginPath();
			ctx.arc(arcs[i][0], arcs[i][1], 4, 0, 2 * Math.PI);
			ctx.stroke();
			ctx.closePath();
		}
		var spanT = '<span style="color:$">$</span>';
		slowSpan.html(' ' + 
			spanT.replace('$', '#f00').replace('$', kernel.pretty(slow0 * finalTime)) + ' ' + 
			spanT.replace('$', '#00f').replace('$', kernel.pretty(slow1 * finalTime)) + ' ' + 
			spanT.replace('$', '#888').replace('$', kernel.pretty((1 - slow0 - slow1) * finalTime))
		);
	}

	function updateScatter() {
		if (!isEnable || !canvas[0].getContext) {
			return;
		}
		var nsolv = stats.getTimesStatsTable().timesLen;
		renderRecons(stats.timesAt(nsolv - 1), methodSelect.val() || 'cf4op');
	}

	function reqRecons(signal, value) {
		if (!isEnable || !canvas[0].getContext) {
			return;
		}
		renderRecons(value[0], methodSelect.val() || 'cf4op');
	}

	function plot(x, y, color) {
		ctx.strokeStyle = color;
		ctx.beginPath();
		for (var i = 0; i < x.length; i++) {
			x[i] = (x[i] - offtx) / amptx;
			y[i] = (y[i] - offty) / ampty;
		}
		ctx.moveTo(x[0] * (width - offx) + offx, (1 - y[0]) * (height - offy) + offy);
		for (var i = 1; i < x.length; i++) {
			ctx.lineTo(x[i] * (width - offx) + offx, (1 - y[i]) * (height - offy) + offy);
		}
		ctx.stroke();
		ctx.closePath();
	}

	function fill(x, y, color) {
		ctx.fillStyle = color;
		ctx.beginPath();
		ctx.moveTo(x[0] * (width - offx) + offx, (1 - y[0]) * (height - offy) + offy);
		for (var i = 1; i < x.length; i++) {
			ctx.lineTo(x[i] * (width - offx) + offx, (1 - y[i]) * (height - offy) + offy);
		}
		ctx.fill();
		ctx.closePath();
	}

	var curAdj = 'x';

	function procClick(e) {
		if (e.type == 'change') {
			return updateScatter();
		}
		var target = $(e.target);
		if (!target.hasClass('click')) {
			return;
		}
		var key = target.attr('data');
		if (key == 'x') {
			curAdj = 'y';
			target.attr('data', 'y');
			target.html('\ue80d');
			return;
		} else if (key == 'y') {
			curAdj = 'x';
			target.attr('data', 'x');
			target.html('\ue80e');
			return;
		}
		var off = {'p': 1, 'm': -1}[key] || 0;
		var amp = {'l': Math.sqrt(0.5), 's': Math.sqrt(2)}[key] || 1;
		if (curAdj == 'x') {
			offtx += off * amptx * 0.25 + amptx * (1 - amp) / 2;
			amptx *= amp;
			amptx = Math.min(Math.max(amptx, 0.1), 1.0);
			offtx = Math.min(Math.max(offtx, 0), 1 - amptx);
		} else {
			offty += off * ampty * 0.25 + ampty * (1 - amp) / 2;
			ampty *= amp;
			ampty = Math.min(Math.max(ampty, 0.1), 1.0);
			offty = Math.min(Math.max(offty, 0), 1 - ampty);
		}
		updateScatter();
	}

	function execFunc(fdiv, signal) {
		if (!(isEnable = (fdiv != undefined))) {
			return;
		}
		if (/^scr/.exec(signal)) {
			return;
		}
		var span = '<span class="click" data="%" style="font-family: iconfont, Arial;display:inline-block;width:2em;">$</span>';
		fdiv.empty().append(methodSelect, slowSpan, scatterDiv.empty().append(canvas
/*		, '<br>', [
			span.replace('$', '\ue80e').replace('%', 'x'),
			span.replace('$', '&lt;').replace('%', 'p'),
			span.replace('$', '&gt;').replace('%', 'm'),
			span.replace('$', '\ue80f').replace('%', 'l'),
			span.replace('$', '\ue810').replace('%', 's')
		].join('')
*/		).unbind('click').click(procClick));
		methodSelect.unbind('change').change(procClick);
		updateScatter();
	}

	$(function() {
		if (typeof tools != "undefined") {
			if (canvas[0].getContext) {
				tools.regTool('scatter', TOOLS_RECONS + '>' + TOOLS_RECONS_SUB.split('|')[2], execFunc);
			}
		}
		stats.regUtil('scatter', updateScatter);
		kernel.regListener('scatter', 'reqrec', reqRecons);
		var methods = [['cf4op', 'cfop'], ['roux', 'roux'], ['cf3zb', 'cfzb']];
		for (var i = 0; i < methods.length; i++) {
			methodSelect.append('<option value="' + methods[i][0] + '">' + methods[i][1] + '</option>');
		}
	});

	return {
		update: updateScatter
	}

});

// Reconstruct > averages: per-session averages of each CFOP step (cross, per F2L pair, last layer),
// recognition vs turning, inspection, pauses and TPS, from smart-cube (or virtual cube) solves
var reconsAvg = execMain(function() {
	var isEnable = false;
	var div = $('<div style="font-size:0.7em;">');
	var rangeSelect = $('<select>');
	var table = $('<table class="table">');
	var RANGES = [['all', 'session'], ['100', 'last 100'], ['50', 'last 50'], ['12', 'last 12'], ['5', 'last 5']];
	for (var i = 0; i < RANGES.length; i++) {
		rangeSelect.append($('<option>').val(RANGES[i][0]).text(RANGES[i][1]));
	}

	function fmt(ms) {
		return ms == null || isNaN(ms) ? '-' : kernel.pretty(Math.round(ms));
	}

	function r1(x) {
		return isNaN(x) ? '-' : Math.round(x * 10) / 10;
	}

	function update() {
		if (!isEnable) {
			return;
		}
		var method = 'cf4op';
		var names = cubeutil.getStepNames(method); // pll, oll, f2l-4 .. f2l-1, cross
		var nsolv = stats.getTimesStatsTable().timesLen;
		var range = rangeSelect.val() || 'all';
		var nrec = range == 'all' ? nsolv : Math.min(~~range, nsolv);
		var pauseT = ~~kernel.getProp('rcPauseT', 400) || 400;
		// per step accumulators: [time, recog, exec, moves, pauseTime, pauseCnt]
		var acc = {};
		names.forEach(function(n) {
			acc[n] = [0, 0, 0, 0, 0, 0];
		});
		var n = 0, totTime = 0, totMoves = 0, totInsp = 0, nInsp = 0, totPause = 0, totPauseCnt = 0;
		for (var s = nsolv - 1; s >= nsolv - nrec; s--) {
			var rec = stats.getExtraInfo('recons_' + method, s);
			if (!rec || !rec.data) {
				continue;
			}
			n++;
			var solveEnd = 0;
			for (var i = 0; i < names.length; i++) {
				var d = rec.data[i];
				if (!d) {
					continue;
				}
				// the cross step starts at -inspection; measure it from the start of the solve instead
				var start = names[i] == 'cross' ? 0 : d[0];
				var first = Math.max(start, Math.min(d[1], d[2]));
				var p = recons.calcStepPauses(d[5] || [], pauseT);
				var a = acc[names[i]];
				a[0] += d[2] - start;
				a[1] += first - start;
				a[2] += d[2] - first;
				a[3] += d[3];
				a[4] += p[0];
				a[5] += p[1];
				totMoves += d[3];
				totPause += p[0];
				totPauseCnt += p[1];
				solveEnd = Math.max(solveEnd, d[2]);
			}
			totTime += solveEnd;
			if (rec.preInsp > 0) {
				totInsp += rec.preInsp;
				nInsp++;
			}
		}
		table.empty();
		if (n == 0) {
			table.append('<tr><td>' + TOOLS_RECONS_NODATA + '</td></tr>');
			return;
		}
		var avgTot = totTime / n;
		function sum(keys, idx) {
			var t = 0;
			keys.forEach(function(k) {
				t += acc[k][idx];
			});
			return t / n;
		}
		var pairs = ['f2l-1', 'f2l-2', 'f2l-3', 'f2l-4'];
		var rows = [
			['cross', ['cross'], 1],
			['F2L', pairs, 1],
			['&nbsp;&nbsp;per pair', pairs, 4],
			['last layer', ['oll', 'pll'], 1],
			['&nbsp;&nbsp;OLL', ['oll'], 1],
			['&nbsp;&nbsp;PLL', ['pll'], 1]
		];
		var td = '<td style="text-align:right;padding:0.1em 0.4em;">';
		var html = '<tr class="stickyhead"><th style="text-align:left;">step</th><th>time</th><th>%</th><th title="time before the first turn of the step (recognition / lookahead)">recog</th>' +
			'<th>turning</th><th>moves</th><th title="pauses longer than ' + pauseT + 'ms: total time (count)">pauses</th></tr>';
		rows.forEach(function(row) {
			var div_ = row[2];
			var time = sum(row[1], 0) / div_;
			html += '<tr><td style="text-align:left;padding:0.1em 0.4em;white-space:nowrap;">' + row[0] + '</td>' +
				td + '<b>' + fmt(time) + '</b></td>' +
				td + r1(time / avgTot * 100) + '%</td>' +
				td + fmt(sum(row[1], 1) / div_) + '</td>' +
				td + fmt(sum(row[1], 2) / div_) + '</td>' +
				td + r1(sum(row[1], 3) / div_) + '</td>' +
				td + fmt(sum(row[1], 4) / div_) + ' (' + r1(sum(row[1], 5) / div_) + ')</td></tr>';
		});
		html += '<tr style="border-top:1px solid #888;"><td style="text-align:left;padding:0.1em 0.4em;"><b>solve</b></td>' +
			td + '<b>' + fmt(avgTot) + '</b></td>' + td + '100%</td>' +
			td + fmt(sum(names, 1)) + '</td>' + td + fmt(sum(names, 2)) + '</td>' +
			td + r1(totMoves / n) + '</td>' + td + fmt(totPause / n) + ' (' + r1(totPauseCnt / n) + ')</td></tr>';
		var tps = totMoves / totTime * 1000;
		var pureTps = totMoves / Math.max(1, totTime - totPause) * 1000;
		html += '<tr><td colspan=7 style="text-align:left;padding:0.3em 0.4em;font-size:0.85em;line-height:1.5;">' +
			n + ' solve' + (n == 1 ? '' : 's') + ' with move data' +
			(nInsp ? ' &middot; inspection <b>' + fmt(totInsp / nInsp) + '</b>' : '') +
			' &middot; pauses <b>' + r1(totPause / totTime * 100) + '%</b> of solve time' +
			' &middot; TPS <b>' + r1(tps) + '</b> (' + r1(pureTps) + ' without pauses)' +
			'</td></tr>';
		table.html(html);
	}

	function execFunc(fdiv, signal) {
		if (!(isEnable = (fdiv != undefined))) {
			return;
		}
		if (/^scr/.exec(signal)) {
			return;
		}
		rangeSelect.val(kernel.getProp('rcAvgRange', 'all'));
		fdiv.empty().append(div.empty().append($('<div style="text-align:left;margin-bottom:0.2em;">').append('CFOP averages: ', rangeSelect), table));
		rangeSelect.unbind('change').change(function() {
			kernel.setProp('rcAvgRange', rangeSelect.val());
			update();
		});
		update();
	}

	$(function() {
		if (typeof tools != "undefined") {
			tools.regTool('reconsavg', TOOLS_RECONS + '>averages', execFunc);
		}
		stats.regUtil('reconsavg', update);
	});

	return {
		update: update
	};
});
