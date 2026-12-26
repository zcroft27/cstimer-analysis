'use strict';

var fs = require('fs');
var path = require('path');
var vm = require('vm');

var SRC = path.join(__dirname, '..', 'src');
var SOURCES = [
	'lang/en-us.js',
	'js/lib/isaac.js',
	'js/lib/mathlib.js',
	'js/lib/cubeutil.js',
	'js/tools/cross.js',
	'js/stats/recons.js'
];

function makeJqueryStub(readyFuncs) {
	var chain = new Proxy(function() {}, {
		get: function(target, prop) {
			return prop == 'length' ? 0 : chain;
		},
		apply: function() {
			return chain;
		}
	});
	var $ = function(arg) {
		if (typeof arg == 'function') {
			readyFuncs.push(arg);
		}
		return chain;
	};
	$.isArray = Array.isArray;
	$.noop = function() {};
	$.now = Date.now;
	$.trim = function(str) {
		return str.trim();
	};
	$.map = function(arr, func) {
		return [].concat.apply([], arr.map(func));
	};
	$.format = function(format, args) {
		return format.replace(/{(\d+)}/g, function(m, num) {
			return args[~~num] || '';
		});
	};
	return $;
}

function loadCstimer(props) {
	var readyFuncs = [];
	var extraFuncs = {};
	var solves = [];
	var noop = function() {};
	var sandbox = {
		console: console,
		window: {}, // recons.js binds resize / drag handlers on window and document (via the jQuery stub)
		document: {},
		ISCSTIMER: true,
		DEBUG: false,
		$: makeJqueryStub(readyFuncs),
		execMain: function(func, params) {
			return func.apply(null, params || []);
		},
		execWorker: function() {
			return {};
		},
		kernel: {
			getProp: function(key, defaultVal) {
				return key in props ? props[key] : defaultVal;
			},
			setProp: noop,
			regProp: noop,
			regListener: noop,
			pretty: function(time) {
				return (time / 1000).toFixed(2);
			}
		},
		stats: {
			regUtil: noop,
			regExtraInfo: function(key, genFunc) {
				extraFuncs[key] = genFunc;
			},
			getExtraInfo: function(key, idx) {
				return extraFuncs[key](solves[idx], idx);
			}
		},
		tools: {
			regTool: noop
		}
	};
	vm.createContext(sandbox);
	SOURCES.forEach(function(source) {
		vm.runInContext(fs.readFileSync(path.join(SRC, source), 'utf8'), sandbox, { filename: source });
	});
	readyFuncs.forEach(function(readyFunc) {
		readyFunc();
	});
	return {
		mathlib: vm.runInContext('mathlib', sandbox),
		cubeutil: vm.runInContext('cubeutil', sandbox),
		cross: vm.runInContext('cross', sandbox),
		recons: vm.runInContext('recons', sandbox),
		setSolves: function(newSolves) {
			solves = newSolves;
		},
		getExtraInfo: sandbox.stats.getExtraInfo
	};
}

module.exports = loadCstimer;
