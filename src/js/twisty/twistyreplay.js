var replay = execMain(function() {

	var div;
	var puzzleDiv;
	var puzzleObj;
	var puzzle;
	var options = {};;
	var rawRecons;
	var autoOri = true;
	var gyroTrack = null; // compact orientation track recorded by gyroutil, or null
	var useGyro = true;
	var gyroSpan;

	var rangeTime;
	var txtTime;
	var speeds = [0.05, 0.1, 0.25, 0.5, 0.75, 1.0, 1.5, 2.0, 3.0, 5.0];
	var speedIdx = 5;
	var SLOWMO_PRESETS = [0.1, 0.25, 0.5, 1.0];
	var baseTurnDuration; // turn animation length at 1x (undefined = the vrcSpeed setting)

	// slow motion: below 1x the turn animation is stretched too, so each turn is visibly slowed down
	function applyTurnSpeed() {
		if (!puzzleObj) {
			return;
		}
		var speed = speeds[speedIdx];
		if (speed >= 1) {
			puzzleObj.setTurnDuration(baseTurnDuration);
			return;
		}
		var base = baseTurnDuration === undefined ? ~~kernel.getProp('vrcSpeed', 100) : baseTurnDuration;
		puzzleObj.setTurnDuration(Math.round((base || 100) / speed));
	}

	function setSpeedIdx(idx, ctime, wasPlaying) {
		speedIdx = Math.max(0, Math.min(speeds.length - 1, idx));
		txtSpeed.html(speeds[speedIdx] + 'x');
		presetSpans && presetSpans.each(function() {
			$(this).css('font-weight', +$(this).attr('data').slice(3) == speeds[speedIdx] ? 'bold' : '');
		});
		curTime = normTime(ctime);
		applyTurnSpeed();
		if (wasPlaying) {
			startPlayMoves();
		} else {
			updateTime();
		}
	}
	var presetSpans;

	// drag to look around: a user rotation (world frame) applied on top of the replay's orientation
	var userQ = [0, 0, 0, 1]; // [x, y, z, w]
	var snapSpan;
	var snapAnim = 0;

	function qmul(a, b) {
		return [
			a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
			a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
			a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
			a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]
		];
	}

	function qaxis(x, y, z, ang) {
		var s = Math.sin(ang / 2);
		return [x * s, y * s, z * s, Math.cos(ang / 2)];
	}

	function qnorm(q) {
		var n = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
		return [q[0] / n, q[1] / n, q[2] / n, q[3] / n];
	}

	function isUserRotated() {
		return Math.abs(userQ[3]) < 0.9999;
	}

	function setUserQ(q) {
		userQ = qnorm(q);
		snapSpan && snapSpan.toggle(isUserRotated());
		updateGyro();
	}

	function snapBack() {
		var from = userQ.slice();
		var t0 = $.now();
		var dur = 250;
		cancelAnimationFrame(snapAnim);
		(function step() {
			var k = Math.min(1, ($.now() - t0) / dur);
			k = k * (2 - k); // ease out
			var to = [0, 0, 0, from[3] < 0 ? -1 : 1];
			setUserQ(k >= 1 ? [0, 0, 0, 1] : [from[0] * (1 - k), from[1] * (1 - k), from[2] * (1 - k), from[3] * (1 - k) + to[3] * k]);
			if (k < 1) {
				snapAnim = requestAnimationFrame(step);
			}
		})();
	}

	function bindDragRotate(elem) {
		var last = null;

		function pt(e) {
			var oe = e.originalEvent || e;
			var t = oe.touches && oe.touches.length ? oe.touches[0] : oe;
			return [t.clientX, t.clientY];
		}
		elem.css('cursor', 'grab').on('mousedown touchstart', function(e) {
			if (!puzzleObj) {
				return;
			}
			last = pt(e);
			cancelAnimationFrame(snapAnim);
			elem.css('cursor', 'grabbing');
			e.preventDefault();
		});
		$(document).on('mousemove touchmove', function(e) {
			if (!last) {
				return;
			}
			var p = pt(e);
			var dx = p[0] - last[0], dy = p[1] - last[1];
			last = p;
			// camera sits at angle theta around the vertical axis (vrcOri), so "screen right" is (cos, 0, -sin)
			var theta = (~~(kernel.getProp('vrcOri', '6,12') + '').split(',')[0] - 6) * Math.PI * 2 / 48;
			var k = 0.01;
			var q = qmul(qaxis(0, 1, 0, dx * k), userQ);
			q = qmul(qaxis(Math.cos(theta), 0, -Math.sin(theta), dy * k), q);
			setUserQ(q);
			e.preventDefault();
		}).on('mouseup touchend touchcancel', function() {
			if (last) {
				last = null;
				elem.css('cursor', 'grab');
			}
		});
	}

	// live step splits (3x3 CFOP): which step the replay is in, each step's duration, pauses and running total
	var splitsTd;
	var splits = null; // [{name, start, end, moves, pauseCnt, pauseTime}] in solve ms, first step first
	var splitsKey = '';

	function calcSplits(reconsStr) {
		if (puzzle != '333' || typeof recons == 'undefined' || !recons.calcRecons || !/@\d+/.test(reconsStr || '')) {
			return null;
		}
		var method = 'cf4op';
		var rec;
		try {
			rec = recons.calcRecons([[0, 1], '', '', 0, [reconsStr, '333']], method);
		} catch (e) {
			return null;
		}
		if (!rec) {
			return null;
		}
		var names = cubeutil.getStepNames(method);
		var pauseT = ~~kernel.getProp('rcPauseT', 400) || 400;
		var ret = [];
		for (var i = names.length - 1; i >= 0; i--) {
			var d = rec.data[i];
			if (!d) {
				continue;
			}
			var pauses = recons.calcStepPauses ? recons.calcStepPauses(d[5] || [], pauseT) : [0, 0];
			ret.push({ name: names[i], start: d[0], end: d[2], moves: d[3], pauseTime: pauses[0], pauseCnt: pauses[1] });
		}
		return ret.length ? ret : null;
	}

	function updateSplits() {
		if (!splitsTd) {
			return;
		}
		if (!splits) {
			splitsTd.hide();
			return;
		}
		var t = Math.max(-1, normTime(curTime, true));
		var key = '';
		var rows = [];
		var tdS = '<td style="padding:0.1em 0.35em;text-align:right;">';
		for (var i = 0; i < splits.length; i++) {
			var sp = splits[i];
			var state = sp.moves == 0 ? 'skip' : t >= sp.end ? 'done' : t >= sp.start ? 'live' : 'todo';
			var dur = state == 'done' || state == 'skip' ? sp.end - sp.start : state == 'live' ? t - sp.start : -1;
			var pauseCnt = 0, pauseTime = 0;
			if (state == 'done') {
				pauseCnt = sp.pauseCnt;
				pauseTime = sp.pauseTime;
			}
			var cells = [
				'<td style="padding:0.1em 0.35em;text-align:left;">' + (state == 'live' ? '&#9654; ' : state == 'done' ? '&#10003; ' : '&nbsp;&nbsp; ') + sp.name + '</td>',
				tdS + (state == 'skip' ? 'skip' : dur >= 0 ? kernel.pretty(dur) : '&ndash;') + '</td>',
				tdS + (state == 'done' && pauseCnt ? pauseCnt + ' / ' + kernel.pretty(pauseTime) : state == 'done' ? '0' : '&ndash;') + '</td>'
			];
			key += state + (state == 'live' ? Math.floor(t / 10) : '') + ',';
			rows.push('<tr style="' + (state == 'live' ? 'font-weight:bold;background:rgba(255,220,0,0.35);' : state == 'todo' ? 'opacity:0.45;' : '') + '">' + cells.join('') + '</tr>');
		}
		if (key == splitsKey) {
			return;
		}
		splitsKey = key;
		var last = splits.at(-1);
		var totPause = 0, totPauseCnt = 0;
		for (var i = 0; i < splits.length; i++) {
			if (t >= splits[i].end) {
				totPause += splits[i].pauseTime;
				totPauseCnt += splits[i].pauseCnt;
			}
		}
		splitsTd.show().html('<table style="border-collapse:collapse;font-family:monospace;font-size:0.8em;white-space:nowrap;">' +
			'<tr style="opacity:0.7;"><th style="text-align:left;padding:0 0.35em;">step</th><th style="padding:0 0.35em;">time</th>' +
			'<th style="padding:0 0.35em;" title="pauses longer than ' + (~~kernel.getProp('rcPauseT', 400) || 400) + 'ms: count / total">pauses</th></tr>' +
			rows.join('') +
			'<tr style="border-top:1px solid #888;font-weight:bold;"><td style="padding:0.1em 0.35em;text-align:left;">total</td>' +
			tdS + kernel.pretty(Math.max(0, Math.min(t, last.end))) + '<span style="opacity:0.6;font-weight:normal;"> / ' + kernel.pretty(last.end) + '</span></td>' +
			tdS + (totPauseCnt ? totPauseCnt + ' / ' + kernel.pretty(totPause) : '0') + '</td></tr></table>');
	}
	var txtSpeed;
	var shareURL;
	var algSpan;
	var playSpan;
	var curScramble;
	var moveSeqTd;

	var startTs = 0;
	var activeTid = 0;
	var scrMoves = [];
	var playMoves = []; //[[move, time], ...]
	var curPlayIdx = 0;
	var curTime = 0;
	var status = 0; // 0 - idle, 1 - play
	var maxMoveLen = 0;

	var vrcOriStr = VRCREPLAY_ORI.split('|');

	function setStatus(_status) {
		if (_status != status) {
			status = _status;
			playSpan.html(status ? '\ue801' : '\ue800');
		}
	}

	function startPlayMoves() {
		if (activeTid) {
			clearTimeout(activeTid);
			activeTid = 0;
		}
		startTs = +new Date - curTime;
		setStatus(1);
		updateTime();
	}

	function normTime(ts, inv) {
		if (inv) {
			return ts < 0 ? -1 : ts * speeds[speedIdx];
		} else {
			return ts < 0 ? -2000 : ts / speeds[speedIdx];
		}
	}

	function goToTime(tt) {
		for (var i = 0; i < playMoves.length; i++) {
			if (playMoves[i][1] >= tt) {
				return goToStep(i);
			}
		}
		return goToStep(playMoves.length);
	}

	function goToStep(step) {
		if (step > curPlayIdx) {
			for (var i = curPlayIdx; i < step; i++) {
				if (Math.abs(step - 1 - i) > 3) {
					puzzleObj.applyMoves([playMoves[i][0]]);
				} else {
					puzzleObj.addMoves([playMoves[i][0]]);
				}
			}
		} else if (step < curPlayIdx) {
			for (var i = curPlayIdx - 1; i >= step; i--) {
				var move = puzzleObj.moveInv(playMoves[i][0])
				if (Math.abs(step - 1 - i) > 3) {
					puzzleObj.applyMoves([move]);
				} else {
					puzzleObj.addMoves([move]);
				}
			}
		}
		curPlayIdx = step;
		var movets = playMoves[Math.max(0, step - 1)];
		curTime = normTime(movets ? movets[1] : 0);
		updateTime();
	}

	function procClick(e) {
		var obj = $(e.target);
		if (!obj.hasClass('click') && !obj.is('input')) {
			return;
		}
		var key = obj.attr('data');
		var _status = status;
		var ctime = normTime(curTime, true);
		setStatus(0);
		if (key == 'l') {
			if (curPlayIdx > 0) {
				goToStep(curPlayIdx - 1);
			}
		} else if (key == 'n') {
			if (curPlayIdx < playMoves.length) {
				goToStep(curPlayIdx + 1);
			}
		} else if (key == 'p') {
			if (_status == 0 && playMoves.length > 0 && curTime >= normTime(playMoves.at(-1)[1])) {
				goToStep(0);
			}
			setStatus(1 - _status);
			if (status == 1) {
				startPlayMoves();
			}
		} else if (key == 's') {
			goToStep(0);
		} else if (key == 'e') {
			goToStep(playMoves.length);
		} else if (key == 'r') {
			goToTime(rangeTime.val());
		} else if (key == 's+') {
			setSpeedIdx(speedIdx + 1, ctime, _status == 1);
		} else if (key == 's-') {
			setSpeedIdx(speedIdx - 1, ctime, _status == 1);
		} else if (key && key.startsWith('sp:')) {
			setSpeedIdx(speeds.indexOf(+key.slice(3)), ctime, _status == 1);
		} else if (key == 'snap') {
			snapBack();
			if (_status == 1) {
				setStatus(1);
				startPlayMoves();
			}
			return;
		} else if (key == 'a') {
			$.clipboardCopy(shareURL).then(
				logohint.push.bind(logohint, LGHINT_LINKCOPY),
				logohint.push.bind(logohint, LGHINT_COPYFAIL)
			);
		} else if (key == 'g') {
			useGyro = !useGyro;
			gyroSpan.html(useGyro ? 'Gyro: on' : 'Gyro: off');
			goToStep(0);
			parseRecons(rawRecons);
		} else if (key == 'o') {
			autoOri = !autoOri;
			if (autoOri) {
				obj.html(vrcOriStr[1]);
			} else {
				obj.html(vrcOriStr[0]);
			}
			goToStep(0);
			parseRecons(rawRecons);
		}
	}

	function execLoop() {
		var ts = +new Date - startTs;
		if (activeTid) {
			clearTimeout(activeTid);
			activeTid = 0;
		}
		if (status == 0) {
			return curTime;
		}
		while (curPlayIdx < playMoves.length && normTime(playMoves[curPlayIdx][1]) <= ts) {
			puzzleObj.addMoves([playMoves[curPlayIdx][0]]);
			curPlayIdx++;
		}
		if (curPlayIdx >= playMoves.length) {
			return ts;
		}
		activeTid = setTimeout(execLoop, normTime(playMoves[curPlayIdx][1]) - ts);
		return ts;
	}

	function updateTime() {
		curTime = execLoop();
		var lastTs = playMoves.length > 0 ? playMoves.at(-1)[1] : 0;
		curTime = Math.min(curTime, normTime(lastTs));
		rangeTime.val(normTime(curTime, true));
		updateGyro();
		updateSplits();
		txtTime.html((curTime >= 0 ? kernel.pretty(normTime(curTime, true)) : '--') + '/' + kernel.pretty(lastTs));
		updateMoveTd();
		if (curTime >= normTime(lastTs)) {
			setStatus(0);
		}
		if (status == 1) {
			requestAnimFrame(updateTime);
		}
	}

	function updateGyro() {
		if (!puzzleObj || !puzzleObj.setOrientation) {
			return;
		}
		var base = gyroTrack && useGyro ? gyroutil.trackAtSmooth(gyroTrack, Math.max(0, normTime(curTime, true))) : null;
		if (!isUserRotated()) {
			puzzleObj.setOrientation(base);
			return;
		}
		puzzleObj.setOrientation(qmul(userQ, base || [0, 0, 0, 1]));
	}

	function updateMoveTd() {
		var startIdx = Math.max(curPlayIdx - 4, 0);
		var endIdx = Math.min(curPlayIdx + 5, playMoves.length);
		var moves = [];
		for (var i = -4; i < 5; i++) {
			var idx = i + curPlayIdx;
			var pad;
			if (idx < 0 || idx >= playMoves.length) {
				moves[i + 4] = '<span style="color:#888;">~</span>';
				pad = mathlib.valuedArray(maxMoveLen - 1, ' ').join('');
			} else {
				var move = puzzleObj.move2str(playMoves[idx][0]);
				pad = mathlib.valuedArray(maxMoveLen - move.length, ' ').join('');
				var isRot = puzzleObj.isRotation(playMoves[idx][0]);
				if (isRot) {
					move = '<span style="color:#888;">' + move + '</span>';
				}
				moves[i + 4] = move;
			}
			if (i == 0) {
				moves[i + 4] = '<b><u>' + moves[i + 4] + '</u></b>';
			}
			moves[i + 4] = pad + moves[i + 4];
		}
		moveSeqTd.empty();
		moveSeqTd.html(moves.join('<br>'));
	}

	function fixMoveOri(move, isInit) {
		if (!autoOri || !/^\d+$/.exec(puzzle) || (gyroTrack && useGyro)) {
			return isInit ? [] : move;
		}
		var targetOri = kernel.getProp('giiOri');
		if (targetOri == 'auto') {
			return isInit ? [] : move;
		}
		if (isInit) {
			return puzzleObj.parseScramble(mathlib.CubieCube.rot2str[targetOri]);
		}
		targetOri = mathlib.CubieCube.rotMulI[0][~~targetOri];
		var axis = 'URFDLB'.indexOf(move[2]);
		axis = mathlib.CubieCube.rotMulM[targetOri][axis * 3] / 3;
		move = move.slice();
		move[2] = 'URFDLB'.charAt(axis);
		return move;
	}

	function parseRecons(recons) {
		rawRecons = recons;
		if (splitsKey != 'off') {
			splits = calcSplits(recons);
			splitsKey = '';
		}
		algSpan.attr('href', cubeutil.getAlgCubingUrl(
			(recons || '').replace(/@(\d+)/g, '/*$1*/').replace(/-/g, '&#45;'),
			curScramble || '',
			puzzle
		));
		var movets = recons.split(' ');
		var moves = [];
		var tstamp = [];
		for (var i = 0; i < movets.length; i++) {
			var m = /^(.*)@(\d+)$/.exec(movets[i]);
			if (!m) {
				continue;
			}
			moves.push(m[1]);
			tstamp.push(~~m[2]);
		}
		var puzzleMoves = puzzleObj.parseScramble(moves.join(' '));
		if (puzzleMoves.length != tstamp.length) {
			console.log('parse error');
			return;
		}
		rangeTime.attr('min', -1);
		rangeTime.attr('max', tstamp.at(-1));
		playMoves = fixMoveOri(null, true);
		for (var i = 0; i < playMoves.length; i++) {
			playMoves[i] = [playMoves[i], -1];
		}
		for (var i = 0; i < puzzleMoves.length; i++) {
			if (tstamp[i] == 0 && puzzleObj.isRotation(puzzleMoves[i])) {
				tstamp[i] -= 1;
			}
			playMoves.push([fixMoveOri(puzzleMoves[i]), tstamp[i]]);
		}
		maxMoveLen = 0;
		for (var i = 0; i < playMoves.length; i++) {
			maxMoveLen = Math.max(maxMoveLen, ("" + puzzleObj.move2str(playMoves[i][0])).length);
		}
		curPlayIdx = 0;
		curTime = normTime(-1);
		startPlayMoves();
	}

	function popupReplay(scramble, recons, _puzzle, _gyroTrack, turnDuration) {
		userQ = [0, 0, 0, 1];
		snapSpan && snapSpan.hide();
		gyroTrack = Array.isArray(_gyroTrack) && _gyroTrack.length >= 10 ? _gyroTrack : null;
		gyroSpan.html(useGyro ? 'Gyro: on' : 'Gyro: off');
		gyroSpan.add(gyroSpan.next()).toggle(!!gyroTrack);
		puzzle = _puzzle || tools.puzzleType(tools.getCurScramble()[0]) || '333';
		// Accept scramble types (222so) or puzzle ids (222)
		if (tools.puzzleType(puzzle)) {
			puzzle = tools.puzzleType(puzzle);
		}
		var size = ['222', '333', '444', '555', '666', '777', '888', '999', '101010', '111111'].indexOf(puzzle);
		curScramble = scramble;
		shareURL = new URL('?vrcreplay=' + LZString.compressToEncodedURIComponent(JSON.stringify([scramble, recons, puzzle])), location).toString();
		var options = {
			puzzle: 'cube3',
		};
		if (size != -1) {
			options['puzzle'] = 'cube' + (size + 2);
		} else if (/^udpoly$/.exec(puzzle)) {
			options.puzzle = puzzle;
			options.scramble = scramble;
		} else if (puzzleFactory.twistyre.exec(puzzle)) {
			options.puzzle = puzzle;
		}
		kernel.showDialog([div, function() {
			setStatus(0);
		}, undefined, function() {
			setStatus(0);
		}], 'share', VRCREPLAY_TITLE, function() {
			puzzleFactory.init(options, $.noop, puzzleDiv, function(ret, isInit) {
				div.unbind('click').click(procClick);
				rangeTime.unbind('input click').bind('input', procClick);
				puzzleObj = ret;
				if (!puzzleObj) {
					return;
				}
				puzzleObj.resize();
				baseTurnDuration = turnDuration == null ? undefined : turnDuration;
				splitsKey = turnDuration == null ? '' : 'off'; // cross-only replays from the Reconstruct table: no splits
				if (splitsKey == 'off') {
					splits = null;
				}
				applyTurnSpeed();
				scrMoves = puzzleObj.parseScramble(scramble);
				puzzleObj.applyMoves(scrMoves);
				parseRecons(recons);
			});
		});
	}

	function bindDomElem(elem, scramble, recons, puzzle, turnDuration) {
		if (!elem.hasClass('click')) {
			elem.addClass('click');
		}
		elem.unbind('click').click(popupReplay.bind(null, scramble, recons, puzzle, null, turnDuration));
	}

	$(function() {
		div = $('<table style="height:98%">');
		puzzleDiv = $('<td style="height:80%" title="Drag to look around">');
		bindDragRotate(puzzleDiv);
		var spanTpl = $.format.bind(null, '<span class="click playbutton" data="{0}">{1}</span>');
		rangeTime = $('<input type="range" style="width:50%;" data="r">');
		txtTime = $('<span style="user-select:none;"></span>');
		txtSpeed = $('<span style="user-select:none;">1x</span>');
		algSpan = $('<a target="_blank">\u23efAlg</a>');
		playSpan = $(spanTpl(['p', '\ue800']));
		moveSeqTd = $('<td style="width:0%;font-family:monospace;white-space:pre;">');
		splitsTd = $('<td style="width:0%;vertical-align:middle;padding-left:0.5em;">').hide();
		div.append(
			$('<tr>').append($('<td>').append(
				spanTpl(['o', vrcOriStr[1]]), '| ',
				gyroSpan = $(spanTpl(['g', 'Gyro: on'])), $('<span>| </span>'),
				algSpan, ' |',
				spanTpl(['a', VRCREPLAY_SHARE]),
				snapSpan = $('<span class="click" data="snap" style="margin-left:0.6em;font-weight:bold;" title="Back to the orientation recorded in the replay">&#10226; Snap back</span>').hide()
			)),
			$('<tr>').append(puzzleDiv, moveSeqTd, splitsTd),
			$('<tr>').append($('<td style="display:flex;justify-content:center;">').append(txtSpeed, ' ', rangeTime, ' ', txtTime)),
			$('<tr>').append($('<td style="font-size:0.8em;">').append('Slow-mo: ',
				presetSpans = $(SLOWMO_PRESETS.map(function(sp) {
					return '<span class="click" data="sp:' + sp + '" style="margin:0 0.4em;' + (sp == 1 ? 'font-weight:bold;' : '') + '">' + sp + 'x</span>';
				}).join('')))),
			$('<tr>').append($('<td>').append(
				spanTpl(['s-', '\ue807']),
				spanTpl(['s+', '\ue806']),
				spanTpl(['s', '\ue802']),
				spanTpl(['l', '\ue804']),
				playSpan,
				spanTpl(['n', '\ue805']),
				spanTpl(['e', '\ue803'])
			))
		);
		var req = $.urlParam('vrcreplay');
		if (req) {
			$.clearUrl('vrcreplay');
			try {
				req = JSON.parse(LZString.decompressFromEncodedURIComponent(decodeURIComponent(req)));
				setTimeout(function() {
					popupReplay(req[0], req[1], req[2]);
				}, 500);
			} catch (e) {
				console.log(e);
			}
		}
	});

	return {
		popupReplay: popupReplay,
		bindDomElem: bindDomElem
	}
});
