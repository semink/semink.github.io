/* What a neural PDE surrogate is, in four steps:
   1 a PDE (heat conduction around insulating inserts) → 2 a numerical solver on a mesh
   → 3 training a network on solver runs → 4 one-pass inference, much faster than the solver.
   The physics is real: the heat equation with hot sources, cold walls and insulated inserts,
   solved here in the browser (explicit time stepping for the animation, SOR for steady states). */
(function () {
    "use strict";

    var NX = 96, NY = 54, AR = NX / NY;

    // ---- Geometry in [0, 1] × [0, 1]. Sources: [x, y, r] (r in units of height).
    // Inserts: [x, y, rx, ry] (rx in units of width, ry in units of height).
    var MAIN = { src: [[0.16, 0.32, 0.1], [0.24, 0.74, 0.09]], obs: [[0.58, 0.48, 0.1, 0.26], [0.83, 0.25, 0.06, 0.1]] };
    var TRAIN = [
        { src: [[0.2, 0.5, 0.11]], obs: [[0.62, 0.5, 0.12, 0.2]] },
        { src: [[0.15, 0.25, 0.09], [0.8, 0.75, 0.09]], obs: [[0.5, 0.45, 0.08, 0.3]] },
        { src: [[0.5, 0.2, 0.1]], obs: [[0.3, 0.65, 0.1, 0.12], [0.72, 0.65, 0.1, 0.12]] }
    ];
    var NEW = { src: [[0.82, 0.3, 0.1], [0.18, 0.7, 0.09]], obs: [[0.48, 0.5, 0.13, 0.18]] };

    // Cell types: 0 free, 1 source (u = 1), 2 insert (no flux). Walls are cold (u = 0).
    function mask(cfg, nx, ny) {
        var m = new Uint8Array(nx * ny);
        for (var j = 0; j < ny; j++) for (var i = 0; i < nx; i++) {
            var x = (i + 0.5) / nx, y = (j + 0.5) / ny, k = j * nx + i;
            cfg.obs.forEach(function (o) {
                var dx = (x - o[0]) / o[2], dy = (y - o[1]) / o[3];
                if (dx * dx + dy * dy < 1) m[k] = 2;
            });
            cfg.src.forEach(function (s) {
                var dx = (x - s[0]) * AR, dy = y - s[1];
                if (dx * dx + dy * dy < s[2] * s[2]) m[k] = 1;
            });
        }
        return m;
    }
    function initial(m) {
        var u = new Float32Array(m.length);
        for (var k = 0; k < m.length; k++) if (m[k] === 1) u[k] = 1;
        return u;
    }
    // One explicit time step of u_t = Δu.
    function step(u, m, nx, ny) {
        var v = new Float32Array(u.length), a = 0.24;
        for (var j = 0; j < ny; j++) for (var i = 0; i < nx; i++) {
            var k = j * nx + i;
            if (m[k] !== 0) { v[k] = u[k]; continue; }
            var c = u[k], s = 0;
            s += i > 0 ? (m[k - 1] === 2 ? c : u[k - 1]) : 0;
            s += i < nx - 1 ? (m[k + 1] === 2 ? c : u[k + 1]) : 0;
            s += j > 0 ? (m[k - nx] === 2 ? c : u[k - nx]) : 0;
            s += j < ny - 1 ? (m[k + nx] === 2 ? c : u[k + nx]) : 0;
            v[k] = c + a * (s - 4 * c);
        }
        return v;
    }
    // Steady state Δu = 0 by successive over-relaxation.
    function steady(m, nx, ny) {
        var u = initial(m), w = 1.9;
        for (var it = 0; it < 700; it++) {
            for (var j = 0; j < ny; j++) for (var i = 0; i < nx; i++) {
                var k = j * nx + i;
                if (m[k] !== 0) continue;
                var nb = 0, cnt = 0;   // walls count as u = 0; inserts drop out (no flux)
                if (i === 0) cnt++; else if (m[k - 1] !== 2) { nb += u[k - 1]; cnt++; }
                if (i === nx - 1) cnt++; else if (m[k + 1] !== 2) { nb += u[k + 1]; cnt++; }
                if (j === 0) cnt++; else if (m[k - nx] !== 2) { nb += u[k - nx]; cnt++; }
                if (j === ny - 1) cnt++; else if (m[k + nx] !== 2) { nb += u[k + nx]; cnt++; }
                if (cnt) u[k] += w * (nb / cnt - u[k]);
            }
        }
        return u;
    }
    // Values to display: lift the far field with a gamma, and fill inserts with their
    // neighbors' mean so isolines pass smoothly underneath the drawn insert.
    function display(u, m, nx, ny) {
        var v = new Float32Array(u.length);
        for (var k = 0; k < u.length; k++) v[k] = Math.pow(Math.max(0, u[k]), 0.55);
        for (var pass = 0; pass < 8; pass++) for (var j = 0; j < ny; j++) for (var i = 0; i < nx; i++) {
            var k2 = j * nx + i;
            if (m[k2] !== 2) continue;
            var s = 0, n = 0;
            if (i > 0) { s += v[k2 - 1]; n++; } if (i < nx - 1) { s += v[k2 + 1]; n++; }
            if (j > 0) { s += v[k2 - nx]; n++; } if (j < ny - 1) { s += v[k2 + nx]; n++; }
            v[k2] = s / n;
        }
        return v;
    }
    var LEVELS = d3.range(0.1, 0.96, 0.1);

    // Inserts (and optionally sources) drawn on top of a field, in canvas pixels.
    function geometryOverlay(cfg, c, opts) {
        opts = opts || {};
        return function (g, sx, sy, dpr) {
            var Wp = g.canvas.width, Hp = g.canvas.height;
            cfg.obs.forEach(function (o) {
                g.beginPath();
                g.ellipse(o[0] * Wp, o[1] * Hp, o[2] * Wp, o[3] * Hp, 0, 0, 2 * Math.PI);
                g.fillStyle = c.surface; g.fill();
                g.lineWidth = 1.2 * dpr; g.strokeStyle = "rgba(13,37,61,0.35)"; g.stroke();
            });
            if (opts.sources) cfg.src.forEach(function (s) {
                g.beginPath();
                g.arc(s[0] * Wp, s[1] * Hp, s[2] * Hp, 0, 2 * Math.PI);
                g.fillStyle = "#ffe6b8"; g.fill();
            });
            if (opts.extra) opts.extra(g, sx, sy, dpr);
        };
    }

    // An "input" panel: the problem geometry only (dark field, bright sources, inserts).
    function drawInput(ctx, x, y, w, h, cfg, delay) {
        var f = ctx.field(x, y, w, h, { nx: 48, ny: 27, cmap: "heat", radius: 4, delay: delay });
        f.draw(new Float32Array(48 * 27), { overlay: geometryOverlay(cfg, ctx.colors, { sources: true }) });
        return f;
    }
    // A "solution" panel at the full grid resolution (steady state, cached).
    var cache = new Map();
    function solution(cfg) {
        if (!cache.has(cfg)) { var m = mask(cfg, NX, NY); cache.set(cfg, display(steady(m, NX, NY), m, NX, NY)); }
        return cache.get(cfg);
    }
    function drawSolution(ctx, x, y, w, h, cfg, delay) {
        var f = ctx.field(x, y, w, h, { nx: NX, ny: NY, cmap: "heat", radius: 4, delay: delay });
        f.draw(solution(cfg), { contours: LEVELS, lineWidth: 0.6, overlay: geometryOverlay(cfg, ctx.colors) });
        return f;
    }

    // Vertical colorbar in SVG.
    function colorbar(ctx, L, x, y, h) {
        var id = "pde-cbar-" + Math.random().toString(36).slice(2, 7);
        var grad = L.append("defs").append("linearGradient").attr("id", id).attr("x1", 0).attr("x2", 0).attr("y1", 1).attr("y2", 0);
        ctx.cmapStops("heat").forEach(function (col, i, a) { grad.append("stop").attr("offset", i / (a.length - 1)).attr("stop-color", col); });
        L.append("rect").attr("x", x).attr("y", y).attr("width", 10).attr("height", h).attr("rx", 3).attr("fill", "url(#" + id + ")");
        ctx.label(L, x + 18, y + 10, "hot", "start");
        ctx.label(L, x + 18, y + h, "cold", "start");
    }

    // A small neural network with curved edges; pulse() sends activity through it.
    function network(ctx, L, x, y, w, h, layers) {
        var c = ctx.colors, nodes = [], edges = [], most = Math.max.apply(null, layers);
        layers.forEach(function (n, li) {
            for (var i = 0; i < n; i++) nodes.push({ l: li, x: x + li * w / (layers.length - 1), y: y + h / 2 + (i - (n - 1) / 2) * (h / most) });
        });
        nodes.forEach(function (a) { nodes.forEach(function (b) { if (b.l === a.l + 1) edges.push({ s: a, t: b }); }); });
        var link = d3.linkHorizontal().source(function (e) { return [e.s.x, e.s.y]; }).target(function (e) { return [e.t.x, e.t.y]; });
        var g = L.append("g");
        var paths = g.append("g").selectAll("path").data(edges).join("path").attr("d", link)
            .attr("fill", "none").attr("stroke", c.hairline).attr("stroke-width", 1);
        var dots = g.append("g").selectAll("circle").data(nodes).join("circle")
            .attr("cx", function (n) { return n.x; }).attr("cy", function (n) { return n.y; })
            .attr("r", 6.5).attr("fill", c.canvas).attr("stroke", c.muted).attr("stroke-width", 1.3);
        return {
            inputs: nodes.filter(function (n) { return n.l === 0; }),
            pulse: function (delay) {
                var st = ctx.dur(170);
                paths.transition().delay(function (e) { return delay + e.s.l * st; }).duration(ctx.dur(220))
                    .attr("stroke", c.accent).attr("stroke-opacity", 0.55)
                    .transition().duration(ctx.dur(600)).attr("stroke", c.hairline).attr("stroke-opacity", 1);
                dots.transition().delay(function (n) { return delay + n.l * st; }).duration(ctx.dur(200))
                    .attr("fill", c.accent).attr("stroke", c.accent)
                    .transition().duration(ctx.dur(600)).attr("fill", c.canvas).attr("stroke", c.muted);
            }
        };
    }

    // A dot that travels along a path given as an SVG path string.
    function particle(ctx, L, d, ms, color) {
        var path = L.append("path").attr("d", d).attr("fill", "none").attr("stroke", "none"), node = path.node();
        var len = node.getTotalLength(), dot = L.append("circle").attr("r", 3.4).attr("fill", color).attr("opacity", 0);
        dot.transition().duration(ctx.dur(ms)).ease(d3.easeCubicInOut).attr("opacity", 1)
            .attrTween("transform", function () {
                return function (t) { var p = node.getPointAtLength(t * len); return "translate(" + p.x + "," + p.y + ")"; };
            })
            .on("end", function () { dot.remove(); path.remove(); });
    }

    // Unstructured triangular mesh (Delaunay), refined around sources and inserts.
    function meshFor(cfg) {
        var r = d3.randomLcg(42), pts = [];
        for (var j = 0; j <= 14; j++) for (var i = 0; i <= 26; i++) {
            var jx = (i === 0 || i === 26) ? 0 : (r() - 0.5) * 0.6, jy = (j === 0 || j === 14) ? 0 : (r() - 0.5) * 0.6;
            pts.push([(i + jx) / 26, (j + jy) / 14]);
        }
        cfg.obs.forEach(function (o) {
            for (var a = 0; a < 2 * Math.PI - 1e-6; a += Math.PI / 14) {
                [1.0, 1.2].forEach(function (k) { pts.push([o[0] + k * o[2] * Math.cos(a), o[1] + k * o[3] * Math.sin(a)]); });
            }
        });
        cfg.src.forEach(function (s) {
            for (var a = 0; a < 2 * Math.PI - 1e-6; a += Math.PI / 6) pts.push([s[0] + 1.25 * s[2] * Math.cos(a) / AR, s[1] + 1.25 * s[2] * Math.sin(a)]);
        });
        pts = pts.filter(function (p) {
            if (p[0] < 0 || p[0] > 1 || p[1] < 0 || p[1] > 1) return false;
            return !cfg.obs.some(function (o) { var dx = (p[0] - o[0]) / o[2], dy = (p[1] - o[1]) / o[3]; return dx * dx + dy * dy < 0.97; });
        });
        return d3.Delaunay.from(pts);
    }

    var MASK, MESH;
    var PX = 160, PY = 24, PW = 440, PH = 248;   // main panel (steps 1–2)

    // Animate the transient from a cold start; schedule maps progress p ∈ [0, 1] to solver progress.
    function transient(ctx, f, durationMs, schedule, extra, onProgress) {
        var u = initial(MASK), done = 0, TOTAL = 5200;
        ctx.loop(function (ms) {
            if (ms === Infinity) { u = steady(MASK, NX, NY); done = TOTAL; }
            else {
                var p = Math.min(1, (ms % (durationMs + 2500)) / durationMs), target = Math.round(TOTAL * schedule(p));
                if (target < done) { u = initial(MASK); done = 0; }
                while (done < target) { u = step(u, MASK, NX, NY); done++; }
            }
            f.draw(display(u, MASK, NX, NY), { contours: LEVELS, overlay: geometryOverlay(MAIN, ctx.colors, { extra: extra }) });
            if (onProgress) onProgress(done / TOTAL);
        });
    }

    Explainer.register("pde-surrogate", {
        setup: function () { MASK = mask(MAIN, NX, NY); MESH = meshFor(MAIN); },
        steps: [
            {
                label: "Equation",
                caption: "A partial differential equation (PDE) describes how a quantity changes across space and time. Here, heat flows from two hot sources toward the cold walls and around insulating inserts; the lines are isotherms.",
                enter: function (ctx) {
                    var L = ctx.layer();
                    var f = ctx.field(PX, PY, PW, PH, { nx: NX, ny: NY, cmap: "heat" });
                    colorbar(ctx, L, PX + PW + 18, PY, PH);
                    ctx.label(L, PX, PY + PH + 30, "∂u/∂t = ∇²u", "start").attr("font-style", "italic").attr("fill", ctx.colors.ink);
                    // diffusion length grows like √t: square the schedule so the front moves evenly
                    transient(ctx, f, 6500, function (p) { return p * p; });
                }
            },
            {
                label: "Numerical solver",
                caption: "A numerical solver covers the domain with a mesh, refined around every feature, and advances the solution in thousands of small time steps. It is accurate, but every new geometry has to be solved again from scratch.",
                enter: function (ctx) {
                    var L = ctx.layer(), c = ctx.colors;
                    var f = ctx.field(PX, PY, PW, PH, { nx: NX, ny: NY, cmap: "heat" });
                    colorbar(ctx, L, PX + PW + 18, PY, PH);
                    var barY = PY + PH + 16;
                    L.append("rect").attr("x", PX).attr("y", barY).attr("width", PW).attr("height", 4).attr("rx", 2).attr("fill", c.hairline);
                    var bar = L.append("rect").attr("x", PX).attr("y", barY).attr("height", 4).attr("rx", 2).attr("fill", c.accent);
                    var counter = ctx.label(L, PX + PW, barY + 26, "", "end").attr("font-variant-numeric", "tabular-nums");
                    ctx.title(L, PX, barY + 26, "solving");
                    var mesh = function (g, sx, sy, dpr) {
                        g.save(); g.scale(g.canvas.width, g.canvas.height);
                        g.beginPath(); MESH.render(g);
                        g.restore();
                        g.lineWidth = 0.6 * dpr; g.strokeStyle = "rgba(255,255,255,0.26)"; g.stroke();
                    };
                    transient(ctx, f, 14000, function (p) { return p; }, mesh, function (p) {
                        bar.attr("width", PW * p);
                        counter.text("time step " + d3.format(",")(Math.round(p * 5200)));
                    });
                }
            },
            {
                label: "Training",
                caption: "Run the solver for many geometries and keep each input–solution pair. A neural network learns to map the geometry directly to the temperature field.",
                enter: function (ctx) {
                    var L = ctx.layer(), c = ctx.colors, narrow = ctx.labelSize > 20;
                    var iw = 104, ih = 58, ix = 36, sx = 186, top = narrow ? 36 : 28;
                    ctx.title(L, ix, top - 10, "geometry");
                    ctx.title(L, sx, top - 10, narrow ? "result" : "solver result");
                    var net = network(ctx, L, 470, 46, 260, 226, [4, 6, 6, 4]);
                    ctx.title(L, 600, top - 10, "neural network", "middle");
                    var rows = TRAIN.map(function (cfg, i) {
                        var y = top + i * 96, d = 250 + i * 350;
                        drawInput(ctx, ix, y, iw, ih, cfg, d);
                        drawSolution(ctx, sx, y, iw, ih, cfg, d + 150);
                        L.append("path").attr("d", "M" + (ix + iw + 10) + "," + (y + ih / 2) + "H" + (sx - 10))
                            .attr("stroke", c.muted).attr("stroke-width", 1.2);
                        L.append("path").attr("d", "M" + (sx - 15) + "," + (y + ih / 2 - 4) + "l5,4l-5,4")
                            .attr("fill", "none").attr("stroke", c.muted).attr("stroke-width", 1.2);
                        return { y: y + ih / 2 };
                    });
                    var last = -1;
                    ctx.loop(function (ms) {
                        if (ms === Infinity) return;
                        var k = Math.floor(ms / 900);
                        if (k === last) return;
                        last = k;
                        var row = rows[k % rows.length], target = net.inputs[k % net.inputs.length];
                        var d = "M" + (sx + iw + 6) + "," + row.y + "C" + (sx + iw + 90) + "," + row.y + " " +
                            (target.x - 90) + "," + target.y + " " + (target.x - 8) + "," + target.y;
                        particle(ctx, L, d, 700, c.field);
                        net.pulse(ctx.dur(700));
                    });
                }
            },
            {
                label: "Inference",
                caption: "For a new geometry, the trained surrogate predicts the whole field in a single forward pass, orders of magnitude faster than the solver, at the cost of a small approximation error.",
                enter: function (ctx) {
                    var L = ctx.layer(), c = ctx.colors, narrow = ctx.labelSize > 20;
                    var ix = 30, iy = 92, iw = 150, ih = 84;
                    L.append("rect").attr("x", ix - 4).attr("y", iy - 4).attr("width", iw + 8).attr("height", ih + 8).attr("rx", 7)
                        .attr("fill", "none").attr("stroke", c.accent).attr("stroke-width", 1.6);
                    ctx.title(L, ix, iy - 16, narrow ? "new input" : "new geometry");
                    drawInput(ctx, ix, iy, iw, ih, NEW, 0);
                    var net = network(ctx, L, 232, 50, 150, 170, [4, 6, 6, 4]);
                    var ox = 450, oy = 34, ow = 320, oh = 180;
                    L.append("rect").attr("x", ox).attr("y", oy).attr("width", ow).attr("height", oh).attr("rx", 6)
                        .attr("fill", c.surface).attr("stroke", c.hairline).attr("stroke-dasharray", "4 4");
                    ctx.title(L, ox, oy - 12, "prediction");
                    // Speed comparison: qualitative, no numbers.
                    var bx, bw, rowsY;
                    if (narrow) {
                        bx = 30; bw = 740; rowsY = [oy + oh + 40, oy + oh + 82];
                        ctx.label(L, bx, rowsY[0] - 8, "numerical solver", "start");
                        ctx.label(L, bx, rowsY[1] - 8, "surrogate", "start").attr("fill", c.accent);
                    } else {
                        bx = ox + 130; bw = ow - 130; rowsY = [oy + oh + 28, oy + oh + 54];
                        ctx.label(L, bx - 12, rowsY[0] + 9, "numerical solver", "end");
                        ctx.label(L, bx - 12, rowsY[1] + 9, "surrogate", "end").attr("fill", c.accent);
                    }
                    rowsY.forEach(function (y) {
                        L.append("rect").attr("x", bx).attr("y", y).attr("width", bw).attr("height", 10).attr("rx", 5).attr("fill", c.hairline).attr("opacity", 0.6);
                    });
                    var solverBar = L.append("rect").attr("x", bx).attr("y", rowsY[0]).attr("height", 10).attr("rx", 5).attr("fill", c.muted).attr("width", 0);
                    var surBar = L.append("rect").attr("x", bx).attr("y", rowsY[1]).attr("height", 10).attr("rx", 5).attr("fill", c.accent).attr("width", 0);

                    var out = null, lastCycle = -1, CYCLE = 7500;
                    function show() { if (L.node().isConnected && !out) out = drawSolution(ctx, ox, oy, ow, oh, NEW, 0); }
                    function run() {
                        if (out) { out.el.remove(); out = null; }
                        solverBar.interrupt().attr("width", 0).transition().duration(ctx.dur(6500)).ease(d3.easeLinear).attr("width", bw);
                        surBar.interrupt().attr("width", 0);
                        particle(ctx, L, "M" + (ix + iw + 8) + "," + (iy + ih / 2) + "L" + (net.inputs[1].x - 8) + "," + net.inputs[1].y, 350, c.accent);
                        net.pulse(ctx.dur(350));
                        d3.timeout(function () {
                            show();
                            surBar.transition().duration(ctx.dur(250)).attr("width", bw);
                        }, ctx.dur(1000));
                    }
                    ctx.loop(function (ms) {
                        if (ms === Infinity) { show(); solverBar.attr("width", bw); surBar.attr("width", bw); return; }
                        var k = Math.floor(ms / CYCLE);
                        if (k !== lastCycle) { lastCycle = k; run(); }
                    });
                }
            }
        ]
    });
})();
