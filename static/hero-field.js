/* Hero background: slowly drifting isolines of a smooth scalar field, like a temperature
   map seen from above. Pure canvas, no dependencies. Calm by design: ~20 fps, slow motion,
   faint lines; paused off screen or in a background tab; a still frame for reduced motion. */
(function () {
    "use strict";
    var cv = document.querySelector(".hero__field");
    if (!cv || !cv.getContext) return;
    var g = cv.getContext("2d");
    var still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var NX = 96, NY = 54, vals = new Float32Array((NX + 1) * (NY + 1));
    var LEVELS = 13, color = "83,58,253";

    // Five soft bumps drifting on slow Lissajous paths (periods of a minute or more).
    var bumps = [
        { x: 0.30, y: 0.45, ax: 0.18, ay: 0.20, px: 71, py: 53, a: 1.00, s: 0.20 },
        { x: 0.68, y: 0.40, ax: 0.15, ay: 0.22, px: 89, py: 61, a: 0.85, s: 0.17 },
        { x: 0.55, y: 0.75, ax: 0.22, ay: 0.12, px: 64, py: 97, a: 0.70, s: 0.22 },
        { x: 0.82, y: 0.70, ax: 0.10, ay: 0.18, px: 113, py: 79, a: -0.55, s: 0.15 },
        { x: 0.15, y: 0.20, ax: 0.12, ay: 0.10, px: 101, py: 67, a: -0.45, s: 0.16 }
    ];
    function sample(t) {
        var ar = cv.width / Math.max(1, cv.height), lo = Infinity, hi = -Infinity;
        var pos = bumps.map(function (b) {
            return [b.x + b.ax * Math.sin(2 * Math.PI * t / b.px), b.y + b.ay * Math.cos(2 * Math.PI * t / b.py), b.a, b.s * b.s];
        });
        for (var j = 0; j <= NY; j++) for (var i = 0; i <= NX; i++) {
            var x = i / NX, y = j / NY, v = 0;
            for (var k = 0; k < pos.length; k++) {
                var dx = (x - pos[k][0]) * ar, dy = y - pos[k][1];
                v += pos[k][2] * Math.exp(-(dx * dx + dy * dy) / pos[k][3]);
            }
            vals[j * (NX + 1) + i] = v;
            if (v < lo) lo = v; if (v > hi) hi = v;
        }
        return [lo, hi];
    }
    // Marching squares for one level; segments go straight into the current path.
    function iso(level, sx, sy) {
        var W1 = NX + 1;
        for (var j = 0; j < NY; j++) for (var i = 0; i < NX; i++) {
            var a = vals[j * W1 + i], b = vals[j * W1 + i + 1], c = vals[(j + 1) * W1 + i + 1], d = vals[(j + 1) * W1 + i];
            var idx = (a > level ? 8 : 0) | (b > level ? 4 : 0) | (c > level ? 2 : 0) | (d > level ? 1 : 0);
            if (idx === 0 || idx === 15) continue;
            var x0 = i * sx, y0 = j * sy;
            var top = [x0 + sx * (level - a) / (b - a), y0], right = [x0 + sx, y0 + sy * (level - b) / (c - b)];
            var bottom = [x0 + sx * (level - d) / (c - d), y0 + sy], left = [x0, y0 + sy * (level - a) / (d - a)];
            var segs;
            switch (idx) {
                case 1: case 14: segs = [left, bottom]; break;
                case 2: case 13: segs = [bottom, right]; break;
                case 3: case 12: segs = [left, right]; break;
                case 4: case 11: segs = [top, right]; break;
                case 6: case 9: segs = [top, bottom]; break;
                case 7: case 8: segs = [left, top]; break;
                case 5: segs = [left, top, bottom, right]; break;
                case 10: segs = [left, bottom, top, right]; break;
            }
            for (var s = 0; s < segs.length; s += 2) { g.moveTo(segs[s][0], segs[s][1]); g.lineTo(segs[s + 1][0], segs[s + 1][1]); }
        }
    }
    function resize() {
        var dpr = Math.min(2, window.devicePixelRatio || 1), r = cv.getBoundingClientRect();
        cv.width = Math.max(1, Math.round(r.width * dpr)); cv.height = Math.max(1, Math.round(r.height * dpr));
        g.lineWidth = dpr;
    }
    function draw(t) {
        var range = sample(t), sx = cv.width / NX, sy = cv.height / NY;
        g.clearRect(0, 0, cv.width, cv.height);
        for (var l = 1; l <= LEVELS; l++) {
            var f = l / (LEVELS + 1), level = range[0] + f * (range[1] - range[0]);
            g.beginPath(); iso(level, sx, sy);
            g.strokeStyle = "rgba(" + color + "," + (0.07 + 0.22 * f).toFixed(3) + ")";
            g.stroke();
        }
    }

    resize();
    var t0 = performance.now(), last = 0, running = false, onScreen = true, raf = 0;
    function frame(now) {
        if (!running) return;
        if (now - last > 50) { last = now; draw((now - t0) / 1000); }
        raf = requestAnimationFrame(frame);
    }
    function update() {
        var should = !still && onScreen && document.visibilityState === "visible";
        if (should && !running) { running = true; raf = requestAnimationFrame(frame); }
        if (!should && running) { running = false; cancelAnimationFrame(raf); }
    }
    draw(0);
    if (!still) {
        new IntersectionObserver(function (e) { onScreen = e[0].isIntersecting; update(); }).observe(cv);
        document.addEventListener("visibilitychange", update);
    }
    var rt;
    window.addEventListener("resize", function () {
        clearTimeout(rt);
        rt = setTimeout(function () { resize(); draw((performance.now() - t0) / 1000); }, 150);
    });
})();
