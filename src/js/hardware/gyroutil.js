/**
 * Smart-cube gyroscope support.
 *
 * Drivers push raw orientation quaternions via gyroutil.pushRaw([x, y, z, w], locTime) in the cube's
 * own sensor frame (GAN convention). This module converts them to the twisty/three.js frame
 * (y up, z towards the viewer), applies the user's calibration ("basis"), corrects drift by snapping
 * the start of every solve to the nearest square orientation, notifies live listeners, and records a
 * compact orientation track during solves so the replay can follow how the cube was held.
 *
 * Quaternions are plain arrays [x, y, z, w].
 */
var gyroutil = execMain(function() {
	var IDENT = [0, 0, 0, 1];
	var REC_INTERVAL = 15; // ms between recorded samples (effectively every reading the cube sends)
	var LIVE_TAU = 30; // ms, time constant of the live view's easing towards the latest reading
	var REPLAY_SMOOTH = 35; // ms, half-width of the replay's smoothing window
	var QSCALE = 1000; // stored quaternion components are rounded to 1/QSCALE

	var basis = null; // conj(raw) at calibration time
	var corr = IDENT; // drift correction, updated at each solve start
	var lastRaw = null;
	var lastRawTs = 0;
	var listeners = [];

	var liveCur = null; // orientation currently shown in live views
	var liveTarget = null; // latest reading
	var liveTs = 0;
	var liveRaf = 0;

	function liveLoop() {
		liveRaf = 0;
		if (!liveTarget) {
			return;
		}
		var now = performance.now();
		var dt = Math.min(100, now - liveTs);
		liveTs = now;
		if (!liveCur) {
			liveCur = liveTarget;
		} else {
			liveCur = slerp(liveCur, liveTarget, 1 - Math.exp(-dt / LIVE_TAU));
		}
		for (var i = 0; i < listeners.length; i++) {
			listeners[i](liveCur);
		}
		if (Math.abs(qdot(liveCur, liveTarget)) < 0.999999) {
			liveRaf = requestAnimationFrame(liveLoop);
		}
	}

	function pushLive(q, immediate) {
		liveTarget = q;
		if (immediate) {
			liveCur = q;
		}
		if (!liveRaf) {
			liveTs = performance.now();
			liveRaf = requestAnimationFrame(liveLoop);
		}
	}

	var recording = false;
	var recStart = 0;
	var recLastTs = -1e9;
	var track = [];

	function qmul(a, b) {
		return [
			a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
			a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
			a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
			a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]
		];
	}

	function qconj(a) {
		return [-a[0], -a[1], -a[2], a[3]];
	}

	function qnorm(a) {
		var l = Math.hypot(a[0], a[1], a[2], a[3]) || 1;
		return [a[0] / l, a[1] / l, a[2] / l, a[3] / l];
	}

	function qdot(a, b) {
		return a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
	}

	function slerp(a, b, t) {
		var d = qdot(a, b);
		if (d < 0) {
			b = [-b[0], -b[1], -b[2], -b[3]];
			d = -d;
		}
		if (d > 0.9995) {
			return qnorm([
				a[0] + (b[0] - a[0]) * t,
				a[1] + (b[1] - a[1]) * t,
				a[2] + (b[2] - a[2]) * t,
				a[3] + (b[3] - a[3]) * t
			]);
		}
		var th = Math.acos(d);
		var s = Math.sin(th);
		var wa = Math.sin((1 - t) * th) / s;
		var wb = Math.sin(t * th) / s;
		return [a[0] * wa + b[0] * wb, a[1] * wa + b[1] * wb, a[2] * wa + b[2] * wb, a[3] * wa + b[3] * wb];
	}

	// the 24 axis-aligned orientations of a cube
	var SQUARE_ROTS = (function() {
		var h = Math.SQRT1_2;
		var gens = [[h, 0, 0, h], [0, h, 0, h]];
		var ret = [IDENT];
		for (var i = 0; i < ret.length; i++) {
			for (var g = 0; g < gens.length; g++) {
				var q = qnorm(qmul(gens[g], ret[i]));
				var dup = false;
				for (var j = 0; j < ret.length; j++) {
					if (Math.abs(qdot(q, ret[j])) > 0.999) {
						dup = true;
						break;
					}
				}
				if (!dup) {
					ret.push(q);
				}
			}
		}
		return ret;
	})();

	function snapSquare(q) {
		var best = IDENT;
		var bestDot = -1;
		for (var i = 0; i < SQUARE_ROTS.length; i++) {
			var d = Math.abs(qdot(q, SQUARE_ROTS[i]));
			if (d > bestDot) {
				bestDot = d;
				best = SQUARE_ROTS[i];
			}
		}
		return best;
	}

	function display(raw) {
		return qnorm(qmul(corr, qmul(basis || IDENT, raw)));
	}

	// raw: [x, y, z, w] in the GAN sensor frame
	function pushRaw(raw, locTime) {
		// GAN sensor axes -> three.js axes (y up, z towards viewer), as in gan-web-bluetooth's demo
		var q = qnorm([raw[0], raw[2], -raw[1], raw[3]]);
		if (!isFinite(q[0] + q[1] + q[2] + q[3])) {
			return;
		}
		lastRaw = q;
		lastRawTs = locTime || $.now();
		if (!basis) {
			// not calibrated yet: assume the cube is in the standard orientation right now
			basis = qconj(q);
		}
		var cur = display(q);
		if (recording && lastRawTs - recLastTs >= REC_INTERVAL) {
			recLastTs = lastRawTs;
			pushSample(lastRawTs - recStart, cur);
		}
		pushLive(cur);
	}

	function pushSample(t, q) {
		track.push(Math.max(0, Math.round(t)),
			Math.round(q[0] * QSCALE), Math.round(q[1] * QSCALE), Math.round(q[2] * QSCALE), Math.round(q[3] * QSCALE));
	}

	// hold the cube white (U) on top, green (F) facing you, then call this
	function calibrate() {
		if (!lastRaw) {
			return false;
		}
		basis = qconj(lastRaw);
		corr = IDENT;
		pushLive(display(lastRaw), true);
		return true;
	}

	function reset() {
		basis = null;
		corr = IDENT;
		lastRaw = null;
		liveCur = liveTarget = null;
		recording = false;
		track = [];
	}

	function isActive() {
		return lastRaw != null && $.now() - lastRawTs < 10000;
	}

	// called when a solve starts (first turn)
	function startRecord(locTime) {
		track = [];
		recording = false;
		if (!isActive()) {
			return;
		}
		// correct drift: the cube is held squarely when a solve starts, so snap to the nearest square pose
		var cur = qmul(basis || IDENT, lastRaw);
		corr = qnorm(qmul(snapSquare(qmul(corr, cur)), qconj(cur)));
		pushLive(display(lastRaw), true);
		recording = true;
		recStart = locTime;
		recLastTs = -1e9;
		pushSample(0, display(lastRaw));
	}

	// called when a solve ends; returns the compact track or undefined
	function stopRecord() {
		if (!recording) {
			return;
		}
		recording = false;
		if (lastRaw) {
			pushSample($.now() - recStart, display(lastRaw));
		}
		var ret = track;
		track = [];
		return ret.length >= 10 ? ret : undefined;
	}

	function cancelRecord() {
		recording = false;
		track = [];
	}

	// orientation at time t (ms from solve start) from a compact track
	function trackAt(trk, t) {
		if (!trk || trk.length < 5) {
			return null;
		}
		var n = trk.length / 5;
		var lo = 0;
		var hi = n - 1;
		if (t <= trk[0]) {
			hi = 0;
		} else if (t >= trk[(n - 1) * 5]) {
			lo = n - 1;
		} else {
			while (hi - lo > 1) {
				var mid = (lo + hi) >> 1;
				if (trk[mid * 5] <= t) {
					lo = mid;
				} else {
					hi = mid;
				}
			}
		}
		var a = [trk[lo * 5 + 1], trk[lo * 5 + 2], trk[lo * 5 + 3], trk[lo * 5 + 4]];
		if (lo >= hi) {
			return qnorm(a);
		}
		var b = [trk[hi * 5 + 1], trk[hi * 5 + 2], trk[hi * 5 + 3], trk[hi * 5 + 4]];
		var span = trk[hi * 5] - trk[lo * 5];
		return slerp(qnorm(a), qnorm(b), span > 0 ? (t - trk[lo * 5]) / span : 0);
	}

	// smoothed orientation: [1, 2, 1]-weighted blend of the track around t, so motion between
	// readings has continuous speed instead of changing direction at every sample
	function trackAtSmooth(trk, t) {
		var c = trackAt(trk, t);
		if (!c) {
			return c;
		}
		var a = trackAt(trk, t - REPLAY_SMOOTH);
		var b = trackAt(trk, t + REPLAY_SMOOTH);
		var ret = [0, 0, 0, 0];
		var parts = [[a, 1], [c, 2], [b, 1]];
		for (var i = 0; i < parts.length; i++) {
			var q = parts[i][0];
			var w = qdot(q, c) < 0 ? -parts[i][1] : parts[i][1];
			for (var k = 0; k < 4; k++) {
				ret[k] += q[k] * w;
			}
		}
		return qnorm(ret);
	}

	return {
		trackAtSmooth: trackAtSmooth,
		pushRaw: pushRaw,
		calibrate: calibrate,
		reset: reset,
		isActive: isActive,
		startRecord: startRecord,
		stopRecord: stopRecord,
		cancelRecord: cancelRecord,
		trackAt: trackAt,
		addListener: function(func) {
			listeners.push(func);
		},
		decodeGanQ: function(bits) { // 16-bit sign-magnitude component
			var v = parseInt(bits, 2);
			return (1 - (v >> 15) * 2) * (v & 0x7FFF) / 0x7FFF;
		}
	};
});
