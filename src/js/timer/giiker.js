execMain(function(timer) {
	var enable = false;
	var enableVRC = false;
	var waitReadyTid = 0;
	var moveReadyTid = 0;
	var insTime = 0;
	var div = $('<div />');
	// re-calibrates the gyro: hold the cube white on top, green facing you, then click
	var gyroResetBtn = $('<div style="text-align:center;font-family:Arial,sans-serif;font-size:16px;line-height:1.6;display:none;position:relative;z-index:20;pointer-events:none;">').append(
		$('<button type="button" class="gyroreset" title="Hold the cube white on top, green facing you, then click">&#10226; Reset orientation</button>').css({
			'font': 'bold 15px Arial, sans-serif',
			'padding': '6px 14px',
			'border': '2px solid #666',
			'border-radius': '8px',
			'background': '#fff',
			'color': '#222',
			'cursor': 'pointer',
			'position': 'relative', // the timer's #lcd overlaps this area: stay above it to receive clicks
			'z-index': 21,
			'pointer-events': 'auto',
			'box-shadow': '0 2px 4px rgba(0,0,0,0.2)'
		}).on('click', function(e) {
			e.preventDefault();
			e.stopPropagation();
			logohint.push(gyroutil.calibrate() ? 'Orientation reset' : 'No gyro data from this cube');
			this.blur(); // keep keyboard focus away so space/enter still drive the timer
		}).on('mousedown touchstart touchend keydown keyup', function(e) {
			e.stopPropagation();
		}),
		$('<div style="font-size:12px;color:#666;margin-top:2px;">hold white on top, green facing you, then click</div>')
	);

	// battery readout above the live cube
	var batteryDiv = $('<div style="text-align:center;font:bold 13px Arial,sans-serif;display:none;position:relative;z-index:20;margin-bottom:2px;">');
	var batteryLevel = 0;

	function isSolving() { // inspection or solving: keep the area above the cube clear
		return timer.status() != -1;
	}

	function updateBattery() {
		if (!enableVRC || !batteryLevel || !GiikerCube.isConnected() || isSolving()) {
			batteryDiv.hide();
			return;
		}
		var color = batteryLevel <= 15 ? '#d00' : batteryLevel <= 35 ? '#d80' : '#2a2';
		var w = Math.max(2, Math.round(batteryLevel / 100 * 22));
		batteryDiv.html('<span style="display:inline-block;vertical-align:middle;width:24px;height:11px;border:2px solid #555;border-radius:3px;position:relative;padding:1px;box-sizing:content-box;">' +
			'<span style="display:block;height:100%;width:' + w + 'px;background:' + color + ';border-radius:1px;"></span>' +
			'<span style="position:absolute;right:-5px;top:3px;width:3px;height:5px;background:#555;border-radius:0 1px 1px 0;"></span></span>' +
			' <span style="vertical-align:middle;color:' + (batteryLevel <= 15 ? '#d00' : '#444') + ';">' + batteryLevel + '%</span>').show();
	}

	function updateGyroBtn() {
		gyroResetBtn.toggle(enableVRC && gyroutil.isActive() && !isSolving());
	}
	var spaceSolved = false; // space mode: cube is solved, waiting for the spacebar to stop
	var lastSpaceStop = 0;
	var spaceHoldTid = 0; // space held, waiting for the hold time (preTime) to pass
	var spaceReady = false; // held long enough: releasing starts the solve

	function clearSpaceHold() {
		if (spaceHoldTid) {
			clearTimeout(spaceHoldTid);
			spaceHoldTid = 0;
		}
		spaceReady = false;
	}

	// spacebar mode: the timer starts on space release and stops on space press, like a real timer;
	// the cube still records moves for the step breakdown / replay
	function spaceMode() {
		return kernel.getProp('giiSpace', true) && kernel.getProp('giiMode') == 'n';
	}
	var totPhases = 1;
	var currentFacelet = mathlib.SOLVED_FACELET;
	var rawMoves = [];
	var curPuzzle = '333';

	var giikerVRC = (function() {
		var isReseted = false;
		var curVRCCubie = new mathlib.CubieCube();
		var tmpCubie1 = new mathlib.CubieCube();
		var puzzleObj;
		var curOri = -1;
		var vrcPuzzle = '333';

		function resetVRC(temp, force, targetPuzzle) {
			if ((isReseted && !force) || !enableVRC) {
				return;
			}
			targetPuzzle = targetPuzzle || tools.getCurPuzzle() || '333';
			var size = ['', '', '222', '333'].indexOf(targetPuzzle);
			var options = {
				puzzle: size >= 2 ? ('cube' + size) : 'cube3',
				style: kernel.getProp('giiVRC')
			};
			puzzleFactory.init(options, $.noop, div, function(ret, isInit) {
				puzzleObj = ret;
				if (isInit && !puzzleObj) {
					div.css('height', '');
					div.html('--:--');
				}
				if (!temp || isInit) {
					timer.lcd.fixDisplay(false, true);
					setSize(kernel.getProp('timerSize'));
				}
				curVRCCubie.fromFacelet(mathlib.SOLVED_FACELET);
				if (!puzzleObj) {
					return;
				}
				vrcPuzzle = targetPuzzle;
				var preScramble = puzzleObj.parseScramble('U2 U2', true);
				curVRCCubie.ori = 0;
				for (var i = 0; i < preScramble.length; i++) {
					curVRCCubie.selfMoveStr(puzzleObj.move2str(preScramble[i]));
				}
				puzzleObj.applyMoves(preScramble); // process pre scramble (cube orientation)
				var targetOri = kernel.getProp('giiOri');
				targetOri = targetOri == 'auto' ? -1 : ~~targetOri;
				setOri(targetOri);
			});
			isReseted = true;
		}

		function setSize(value) {
			div.css('height', value * $('#logo').width() / 9 + 'px');
			puzzleObj && puzzleObj.resize();
		}

		// Reconstruct URFDLB alg for 2x2 corner state (BFS). Avoid scramble_333 —
		// corner-only facelets are illegal 3x3 → Error → cube2 mesh explodes.
		function gen222Facelet(facelet) {
			var goal = new mathlib.CubieCube();
			goal.fromFacelet(facelet);
			var gkey = goal.ca.join(',');
			var start = new mathlib.CubieCube();
			if (start.ca.join(',') == gkey) {
				return '';
			}
			var moveList = [];
			for (var ax = 0; ax < 6; ax++) {
				for (var pow = 0; pow < 3; pow++) {
					moveList.push(['URFDLB'.charAt(ax) + " 2'".charAt(pow), ax * 3 + pow, ax]);
				}
			}
			var q = [{ ca: start.ca.slice(), path: '', last: -1 }];
			var vis = {};
			vis[start.ca.join(',')] = 1;
			for (var qi = 0; qi < q.length; qi++) {
				var node = q[qi];
				if (node.path.split(/\s+/).filter(Boolean).length >= 14) {
					continue;
				}
				var cur = new mathlib.CubieCube();
				cur.ca = node.ca;
				for (var mi = 0; mi < moveList.length; mi++) {
					var mv = moveList[mi];
					if (mv[2] == node.last) {
						continue;
					}
					var next = new mathlib.CubieCube();
					mathlib.CubieCube.CornMult(cur, mathlib.CubieCube.moveCube[mv[1]], next);
					var k = next.ca.join(',');
					if (vis[k]) {
						continue;
					}
					vis[k] = 1;
					var path = node.path ? node.path + ' ' + mv[0] : mv[0];
					if (k == gkey) {
						return path;
					}
					q.push({ ca: next.ca.slice(), path: path, last: mv[2] });
				}
			}
			return '';
		}

		function setState(state, prevMoves, isFast, puzzle) {
			if (puzzleObj == undefined || !enableVRC) {
				return;
			}
			if (puzzle != vrcPuzzle) {
				resetVRC(true, true, puzzle);
			}
			var is222 = vrcPuzzle == '222';
			tmpCubie1.fromFacelet(state);
			var todoMoves = [];
			var shouldReset = true;
			for (var i = 0; i < prevMoves.length; i++) {
				todoMoves.push(prevMoves[i]);
				tmpCubie1.selfMoveStr(prevMoves[i], true);
				if (cubeutil.cubiesMatch(tmpCubie1, curVRCCubie, is222)) {
					shouldReset = false;
					break;
				}
			}
			if (shouldReset) { //cannot get current state according to prevMoves
				resetVRC(false, false, vrcPuzzle);
				curVRCCubie.fromFacelet(mathlib.SOLVED_FACELET);
				if (is222) {
					todoMoves = gen222Facelet(state);
				} else {
					todoMoves = scramble_333.genFacelet(state);
				}
			} else {
				todoMoves = todoMoves.reverse().join(' ');
			}
			var scramble;
			if (todoMoves.match(/^\s*$/) || !puzzleObj) {
				scramble = [];
			} else {
				scramble = puzzleObj.parseScramble(cubeutil.getConjMoves(todoMoves, true, curVRCCubie.ori));
			}
			if (scramble.length < 5) {
				puzzleObj.addMoves(scramble);
			} else {
				puzzleObj.applyMoves(scramble);
			}
			isReseted = false;
			curVRCCubie.fromFacelet(state);
		}

		function setOri(ori) {
			curOri = ori;
			if (curOri == -1 || curVRCCubie.ori == curOri) {
				return;
			}
			var todoRot = mathlib.CubieCube.rotMulI[curOri][curVRCCubie.ori];
			var todoMoves = mathlib.CubieCube.rot2str[todoRot].split(/\s+/);
			for (var i = 0; i < todoMoves.length; i++) {
				curVRCCubie.selfMoveStr(todoMoves[i]);
			}
			puzzleObj.applyMoves(puzzleObj.parseScramble(todoMoves.join(' ')));
		}

		$(function() { // gyroutil loads after this file
			gyroutil.addListener(function(q) {
				if (puzzleObj && enableVRC && curOri == -1 && puzzleObj.setOrientation) {
					puzzleObj.setOrientation(q);
				}
			});
		});

		return {
			resetVRC: resetVRC, //reset to solved
			setState: setState,
			setOri: setOri,
			setSize: setSize
		}
	})();

	function clearReadyTid() {
		if (waitReadyTid) {
			clearTimeout(waitReadyTid);
			waitReadyTid = 0;
		}
		if (moveReadyTid) {
			clearTimeout(moveReadyTid);
			moveReadyTid = 0;
		}
	}

	function giikerCallback(facelet, prevMoves, lastTs, puzzle) {
		var locTime = lastTs[1] || $.now();
		var prevFacelet = currentFacelet;
		currentFacelet = facelet;
		curPuzzle = puzzle || '333';
		if (!enable) {
			return;
		}
		if (enableVRC) {
			giikerVRC.setState(facelet, prevMoves, false, curPuzzle);
		}
		clearReadyTid();
		var solvingMethod = kernel.getProp('vrcMP', 'n');
		if (timer.status() == -1) {
			if (canStart(currentFacelet) && !spaceMode()) {
				var delayStart = kernel.getProp('giiSD');
				if (delayStart == 's') {
					//according to scramble
					if (giikerutil.checkScramble()) {
						markScrambled(locTime);
					}
				} else if (delayStart != 'n') {
					waitReadyTid = setTimeout(function() {
						markScrambled(locTime);
					}, ~~delayStart * 1000);
				}
				var moveStart = kernel.getProp('giiSM');
				if (moveStart != 'n') {
					var movere = {
						'x4': /^([URFDLB][ '])\1\1\1/,
						'xi2': /^([URFDLB])( \1'\1 \1'|'\1 \1'\1 )/
					} [moveStart];
					if (movere.exec(prevMoves.join(''))) {
						moveReadyTid = setTimeout(function() {
							markScrambled(locTime);
						}, 1000);
					}
				}
			}
		} else if ((timer.status() == -3 || timer.status() == -2) && !spaceMode()) {
			startSolve(locTime, prevFacelet);
		}
		if (timer.status() >= 1) {
			if (prevMoves.length > 0)
				rawMoves[timer.status() - 1].push([prevMoves[0], lastTs[0], lastTs[1]]);
			var curProgress = cubeutil.getProgress(facelet, solvingMethod);
			timer.updateMulPhase(totPhases, curProgress, locTime);

			if (isGiiSolved(currentFacelet)) {
				if (spaceMode()) {
					spaceSolved = true; // keep timing until the spacebar is pressed
				} else {
					finishSolve(false, locTime);
				}
			} else {
				spaceSolved = false;
			}
		}
	}

	function startSolve(locTime, prevFacelet) {
		var solvingMethod = kernel.getProp('vrcMP', 'n');
		spaceSolved = false;
		if (timer.checkUseIns()) {
			insTime = locTime - timer.startTime();
		} else {
			insTime = 0;
		}
		timer.startTime(locTime);
		timer.curTime([insTime > 17000 ? -1 : (insTime > 15000 ? 2000 : 0)]);
		// record cube orientation (gyro) for the replay; skipped with a pre-scramble rotation, since the
		// recorded moves are then conjugated away from the physical cube's frame
		if (cubeutil.getConjMoves('U', true) == 'U' && cubeutil.getConjMoves('F', true) == 'F') {
			gyroutil.startRecord(locTime);
		} else {
			gyroutil.cancelRecord();
		}
		timer.status(cubeutil.getStepCount(solvingMethod));
		updateGyroBtn();
		updateBattery();
		rawMoves = [];
		for (var i = 0; i < timer.status(); i++) {
			rawMoves[i] = [];
		}
		totPhases = timer.status();
		var initialProgress = cubeutil.getProgress(prevFacelet, solvingMethod);
		timer.updateMulPhase(totPhases, initialProgress, locTime);
		timer.lcd.reset(enableVRC);
		timer.lcd.fixDisplay(false, true);
	}

	// ends the solve. stopTime: local time the timer stopped (last move, or the spacebar press in space mode)
	function finishSolve(isDNF, stopTime) {
		var solvingMethod = kernel.getProp('vrcMP', 'n');
		var useSpace = spaceMode();
		rawMoves.reverse();
		var pretty = cubeutil.getPrettyReconstruction(rawMoves, solvingMethod);
		giikerutil.setLastSolve(pretty.prettySolve);
		var total = stopTime - timer.startTime();
		timer.curTime()[1] = total;
		if (isDNF) {
			timer.curTime()[0] = -1;
		}
		timer.status(-1);
		updateGyroBtn();
		updateBattery();
		spaceSolved = false;
		giikerutil.reSync();
		timer.lcd.fixDisplay(false, true);
		if (total == 0 && !isDNF) {
			if (kernel.getProp('giiMode') != 'n') {
				kernel.pushSignal('ctrl', ['scramble', 'next']);
			}
			return;
		}
		// fit deviceTime to locTime; in space mode, move times count from the spacebar release
		var sol = useSpace ? giikerutil.tsLinearFix(rawMoves.flat(), timer.startTime(), stopTime) : giikerutil.tsLinearFix(rawMoves.flat());
		var cnt = 0;
		DEBUG && console.log('time fit, old=', timer.curTime());
		for (var i = 0; i < rawMoves.length; i++) {
			cnt += rawMoves[i].length;
			timer.curTime()[rawMoves.length - i] = cnt == 0 ? 0 : sol[cnt - 1][1];
		}
		if (useSpace) {
			timer.curTime()[1] = total; // the time is the spacebar press, not the last move
		}
		DEBUG && console.log('time fit, new=', timer.curTime());
		sol = cubeutil.getConjMoves(cubeutil.moveSeq2str(sol), true);
		kernel.pushSignal('time', ["", 0, timer.curTime(), 0, [sol, curPuzzle || '333', null, insTime, gyroutil.stopRecord()]]);
	}

	function canStart(facelet) {
		return facelet != mathlib.SOLVED_FACELET || kernel.getProp('giiMode') != 'n';
	}

	function isGiiSolved(facelet) {
		if (kernel.getProp('giiMode') != 'n') {
			var curScrType = (tools.getCurScramble() || [])[0];
			var chkstep = {
				'coll': 'cpll',
				'cmll': 'cmll',
				'oll': 'oll',
				'eols': 'oll',
				'wvls': 'oll',
				'zbls': 'eoll',
				'f2l': 'f2l',
				'lsll2': 'f2l'
			}[curScrType];
			if (chkstep) {
				return cubeutil.getStepProgress(chkstep, facelet) == 0;
			}
		}
		return cubeutil.isFaceletSolved(facelet, curPuzzle == '222');
	}

	function markScrambled(now) {
		clearReadyTid();
		if (timer.status() == -1) {
			if (kernel.getProp('giiMode') == 'n') {
				if (!giikerutil.checkScramble()) {
					if (curPuzzle == '333') {
						var gen = scramble_333.genFacelet(currentFacelet);
						kernel.pushSignal('scramble', ['333', cubeutil.getConjMoves(gen, true), 0]);
					}
				}
				giikerutil.markScrambled();
			} else {
				giikerutil.markScrambled(true);
			}
			timer.status(-2);
			updateGyroBtn();
			updateBattery();
			timer.startTime(now);
			timer.lcd.reset(enableVRC);
			timer.lcd.fixDisplay(true, true);
			if (kernel.getProp('giiBS')) {
				metronome.playTick();
			}
		}
	}

	function setVRC(enable) {
		enableVRC = enable;
		enable ? div.show() : div.hide();
		updateGyroBtn();
		updateBattery();
		if (enable) {
			giikerVRC.resetVRC(true, true, curPuzzle);
		}
	}

	$(function() {
		div.appendTo("#container");
		gyroResetBtn.insertBefore(div); // above the cube: below it can end up under the tools panel
		batteryDiv.insertBefore(gyroResetBtn);
		giikerutil.addBatteryListener(function(level) {
			batteryLevel = level;
			updateBattery();
		});
		gyroutil.addListener(function() {
			if (gyroResetBtn.is(':hidden') && enableVRC) {
				updateGyroBtn();
			}
		});
		// re-check every 2s: gyro data can stop (disconnect), and the battery level often arrives while the cube
		// is still connecting (isConnected() false), so it would otherwise stay hidden until the next solve
		setInterval(function() {
			updateGyroBtn();
			updateBattery();
		}, 2000);
		kernel.regListener('giikerVRC', 'property', function(signal, value) {
			if (enableVRC) {
				giikerVRC.resetVRC(true, true, curPuzzle);
				giikerVRC.setState(currentFacelet, [], false, curPuzzle);
			}
		}, /^(?:preScrT?|isTrainScr|giiOri|giiVRC)$/);
		kernel.regListener('giikerVRC', 'scramble', function(signal, value) {
			if (enableVRC && timer.status() == -1 && kernel.getProp('giiMode') == 'at' && GiikerCube.isConnected()) {
				clearReadyTid();
				waitReadyTid = setTimeout(function() {
					markScrambled($.now());
				}, 500);
			}
		});
	});

	function startConnect() {
		giikerutil.setCallback(giikerCallback);
		kernel.showDialog([$('<div>' + BT_CONNECT_MSG.split('|')[0] + '</div>').append(timer.getBTDiv()), function () {
			giikerutil.init().catch(function(error) {
				giikerutil.log('[giiker] init failed', error);
				alert(error);
			});
		}, 0, 0], 'share', BT_CONNECT_TITLE.split('|')[0]);
	}

	timer.giiker = {
		setEnable: function(input) { //s: stackmat, m: moyu
			enable = input == 'g';
			if (enable && !GiikerCube.isConnected()) {
				startConnect();
			} else if (!enable) {
				giikerutil.stop();
			}
			setVRC(enable && kernel.getProp('giiVRC') != 'n');
		},
		onkeydown: function(keyCode) {
			var now = $.now();
			if (keyCode == 27 || keyCode == 28) {
				var recordDNF = timer.status() >= 1;
				clearReadyTid();
				clearSpaceHold();
				if (recordDNF) {
					finishSolve(true, now);
				} else {
					timer.status(-1);
					updateGyroBtn();
					updateBattery();
					giikerutil.reSync();
					timer.lcd.fixDisplay(false, true);
				}
			} else if (keyCode == 32 && spaceMode()) {
				if (timer.status() >= 1) { // stop: unsolved cube is a DNF
					lastSpaceStop = now;
					clearSpaceHold();
					finishSolve(!spaceSolved, now);
					return;
				}
				// like the keyboard timer: hold space until the display turns green, then release to start.
				// (from idle with inspection on, a plain tap starts inspection instead - see onkeyup)
				var inspecting = timer.status() == -2 || timer.status() == -3;
				var idleNoIns = timer.status() == -1 && !timer.checkUseIns() && canStart(currentFacelet);
				if ((inspecting || idleNoIns) && !spaceHoldTid && !spaceReady && now - lastSpaceStop >= 500) {
					timer.lcd.color(inspecting ? 'y' : 'r');
					spaceHoldTid = setTimeout(function() {
						spaceHoldTid = 0;
						spaceReady = true;
						timer.lcd.color('g');
					}, ~~kernel.getProp('preTime', 300));
				}
			} else if (keyCode == 32 && timer.status() == -1 && kernel.getProp('giiSK') && canStart(currentFacelet)) {
				markScrambled($.now());
			}
		},
		onkeyup: function(keyCode) {
			if (enable && keyCode == 32 && !GiikerCube.isConnected()) {
				startConnect();
				return;
			}
			var now = $.now();
			if (!enable || keyCode != 32 || !spaceMode() || now - lastSpaceStop < 500) {
				return;
			}
			var ready = spaceReady;
			var held = ready || spaceHoldTid;
			clearSpaceHold();
			if (ready) {
				if (timer.status() == -1) {
					markScrambled(now);
				}
				if (timer.status() == -1 || timer.status() == -2 || timer.status() == -3) {
					startSolve(now, currentFacelet);
				}
				return;
			}
			if (held) { // released too early: back to normal colour, nothing starts
				timer.lcd.color(timer.status() == -2 || timer.status() == -3 ? 'r' : '');
				return;
			}
			if (timer.status() == -1 && timer.checkUseIns() && canStart(currentFacelet)) {
				markScrambled(now); // tap: starts inspection
				timer.lcd.color('r'); // red during inspection, like the keyboard timer
			}
		},
		setVRC: setVRC,
		setSize: giikerVRC.setSize
	};
}, [timer]);
