/* What a neural PDE surrogate is, in four steps:
   1 PDE → 2 numerical solver → 3 training on solver runs → 4 one-pass inference.
   The field is a real 2-D heat equation, solved here with an explicit scheme. */
(function () {
    "use strict";

    var NX = 48, NY = 27;

    // ---- Heat equation: u_t = Δu, insulated walls, hot spots as the initial state.
    function initial(sources) {
        var u = new Float32Array(NX * NY);
        sources.forEach(function (s) {
            for (var j = 0; j < NY; j++) for (var i = 0; i < NX; i++) {
                var dx = i - s[0] * NX, dy = j - s[1] * NY;
                u[j * NX + i] += Math.exp(-(dx * dx + dy * dy) / 6);
            }
        });
        return u;
    }
    function step(u) {
        var v = new Float32Array(u.length), a = 0.2;
        for (var j = 0; j < NY; j++) for (var i = 0; i < NX; i++) {
            var k = j * NX + i, c = u[k];
            var l = i > 0 ? u[k - 1] : c, r = i < NX - 1 ? u[k + 1] : c;
            var t = j > 0 ? u[k - NX] : c, b = j < NY - 1 ? u[k + NX] : c;
            v[k] = c + a * (l + r + t + b - 4 * c);
        }
        return v;
    }
    function solve(sources, n) {
        var u = initial(sources);
        for (var s = 0; s < n; s++) u = step(u);
        return u;
    }

    // ---- Drawing helpers
    var ramp, labelSize = 15;
    function color(v) { return ramp(Math.pow(Math.min(1, Math.max(0, v)), 0.55)); }

    function fieldGroup(parent, x, y, w, h) {
        var g = parent.append("g").attr("transform", "translate(" + x + "," + y + ")");
        var cw = w / NX, ch = h / NY;
        var cells = g.selectAll("rect").data(d3.range(NX * NY)).join("rect")
            .attr("x", function (k) { return (k % NX) * cw; })
            .attr("y", function (k) { return Math.floor(k / NX) * ch; })
            .attr("width", cw + 0.4).attr("height", ch + 0.4);
        return {
            g: g, w: w, h: h,
            // Normalized per frame: the figure shows how the field spreads, not its absolute level.
            paint: function (u) {
                var m = d3.max(u) || 1;
                cells.attr("fill", function (k) { return color(u[k] / m); });
            }
        };
    }

    function frame(parent, x, y, w, h, c) {
        return parent.append("rect").attr("x", x).attr("y", y).attr("width", w).attr("height", h)
            .attr("fill", "none").attr("stroke", c.hairline);
    }

    function inputGlyph(parent, x, y, w, h, sources, c, highlight) {
        var g = parent.append("g").attr("transform", "translate(" + x + "," + y + ")");
        g.append("rect").attr("width", w).attr("height", h).attr("rx", 3)
            .attr("fill", c.surface).attr("stroke", highlight ? c.accent : c.hairline)
            .attr("stroke-width", highlight ? 1.5 : 1);
        g.selectAll("circle").data(sources).join("circle")
            .attr("cx", function (s) { return s[0] * w; }).attr("cy", function (s) { return s[1] * h; })
            .attr("r", Math.max(3, w / 28)).attr("fill", c.field);
        return g;
    }

    function label(parent, x, y, text, c, anchor) {
        return parent.append("text").attr("x", x).attr("y", y).text(text)
            .attr("text-anchor", anchor || "middle").attr("fill", c.muted)
            .attr("font-size", labelSize).attr("font-family", "inherit");
    }

    function network(parent, x, y, w, h, c) {
        var layers = [3, 5, 5, 3], nodes = [], edges = [];
        layers.forEach(function (n, li) {
            for (var i = 0; i < n; i++) nodes.push({ l: li, x: x + li * w / (layers.length - 1), y: y + h / 2 + (i - (n - 1) / 2) * (h / 5) });
        });
        nodes.forEach(function (a) { nodes.forEach(function (b) { if (b.l === a.l + 1) edges.push([a, b]); }); });
        var g = parent.append("g");
        var lines = g.selectAll("line").data(edges).join("line")
            .attr("x1", function (e) { return e[0].x; }).attr("y1", function (e) { return e[0].y; })
            .attr("x2", function (e) { return e[1].x; }).attr("y2", function (e) { return e[1].y; })
            .attr("stroke", c.hairline).attr("stroke-width", 1);
        var dots = g.selectAll("circle").data(nodes).join("circle")
            .attr("cx", function (n) { return n.x; }).attr("cy", function (n) { return n.y; })
            .attr("r", 6).attr("fill", c.canvas).attr("stroke", c.muted).attr("stroke-width", 1.2);
        return {
            // Light the network up layer by layer.
            pulse: function (ctx, delay) {
                dots.transition().delay(function (n) { return delay + ctx.dur(n.l * 180); }).duration(ctx.dur(250))
                    .attr("fill", c.accent).attr("stroke", c.accent)
                    .transition().duration(ctx.dur(500)).attr("fill", c.canvas).attr("stroke", c.muted);
                lines.transition().delay(function (e) { return delay + ctx.dur(e[0].l * 180); }).duration(ctx.dur(250))
                    .attr("stroke", c.accent).attr("stroke-opacity", 0.6)
                    .transition().duration(ctx.dur(500)).attr("stroke", c.hairline).attr("stroke-opacity", 1);
            },
            left: x, right: x + w, mid: y + h / 2
        };
    }

    function arrow(parent, x1, y, x2, c) {
        parent.append("line").attr("x1", x1).attr("y1", y).attr("x2", x2 - 6).attr("y2", y)
            .attr("stroke", c.muted).attr("stroke-width", 1.2);
        parent.append("path").attr("d", "M" + (x2 - 7) + "," + (y - 4) + "L" + x2 + "," + y + "L" + (x2 - 7) + "," + (y + 4))
            .attr("fill", "none").attr("stroke", c.muted).attr("stroke-width", 1.2);
    }

    function freshLayer(ctx) {
        ctx.svg.selectAll("g.layer").interrupt().remove();
        return ctx.svg.append("g").attr("class", "layer").attr("opacity", 0)
            .call(function (g) { g.transition().duration(ctx.dur(400)).attr("opacity", 1); });
    }

    var MAIN = [[0.3, 0.4], [0.68, 0.62]];
    var TRAIN = [[[0.25, 0.5]], [[0.7, 0.3], [0.35, 0.7]], [[0.5, 0.5], [0.15, 0.2], [0.85, 0.8]]];
    var NEW = [[0.62, 0.35], [0.3, 0.72]];

    Explainer.register("pde-surrogate", {
        setup: function (ctx) {
            ramp = d3.interpolateLab(ctx.colors.surface, ctx.colors.field);
            labelSize = ctx.labelSize;
        },
        steps: [
            {
                label: "PDE",
                caption: "A partial differential equation describes how a quantity changes across space and time. Here, heat spreads out from two hot spots.",
                enter: function (ctx) {
                    var L = freshLayer(ctx), c = ctx.colors;
                    var f = fieldGroup(L, 200, 40, 400, 225);
                    frame(L, 200, 40, 400, 225, c);
                    label(L, 400, 300, "temperature  u(x, t)", c);
                    var u = initial(MAIN), last = 0;
                    f.paint(u);
                    ctx.loop(function (t) {
                        if (t === Infinity) { f.paint(solve(MAIN, 160)); return; }
                        var target = Math.floor((t % 6000) / 30);       // replay every 6 s
                        if (target < last) { u = initial(MAIN); last = 0; }
                        while (last < target && last < 160) { u = step(u); last++; }
                        f.paint(u);
                    });
                }
            },
            {
                label: "Numerical solver",
                caption: "A numerical solver splits the domain into a mesh and advances the solution in many small time steps. It is accurate, but every new case has to be computed from scratch.",
                enter: function (ctx) {
                    var L = freshLayer(ctx), c = ctx.colors;
                    var f = fieldGroup(L, 200, 40, 400, 225);
                    var mesh = L.append("g").attr("stroke", c.canvas).attr("stroke-opacity", 0.7).attr("stroke-width", 0.6);
                    for (var i = 1; i < NX; i++) mesh.append("line").attr("x1", 200 + i * 400 / NX).attr("x2", 200 + i * 400 / NX).attr("y1", 40).attr("y2", 265);
                    for (var j = 1; j < NY; j++) mesh.append("line").attr("y1", 40 + j * 225 / NY).attr("y2", 40 + j * 225 / NY).attr("x1", 200).attr("x2", 600);
                    frame(L, 200, 40, 400, 225, c);
                    var counter = label(L, 400, 300, "", c).attr("font-variant-numeric", "tabular-nums");
                    var u = initial(MAIN), n = 0;
                    f.paint(u);
                    ctx.loop(function (t) {
                        if (t === Infinity) { f.paint(solve(MAIN, 160)); counter.text("time step 160"); return; }
                        var target = Math.min(160, Math.floor(t / 90));  // deliberately slow
                        while (n < target) { u = step(u); n++; }
                        f.paint(u);
                        counter.text("time step " + n);
                    });
                }
            },
            {
                label: "Training",
                caption: "Run the solver for many different inputs and keep each input–solution pair. A neural network is trained to map an input directly to its solution.",
                enter: function (ctx) {
                    var L = freshLayer(ctx), c = ctx.colors;
                    label(L, 170, 28, "solver runs", c);
                    var net = network(L, 520, 70, 200, 220, c);
                    label(L, 620, 28, "neural network", c);
                    TRAIN.forEach(function (src, i) {
                        var y = 50 + i * 100;
                        var row = L.append("g").attr("opacity", 0);
                        inputGlyph(row, 40, y, 96, 54, src, c);
                        arrow(row, 146, y + 27, 186, c);
                        fieldGroup(row, 196, y, 96, 54).paint(solve(src, 120));
                        frame(row, 196, y, 96, 54, c);
                        arrow(row, 304, y + 27, 500, c);
                        row.transition().delay(ctx.dur(300 + i * 700)).duration(ctx.dur(400)).attr("opacity", 1);
                        net.pulse(ctx, ctx.dur(600 + i * 700));
                    });
                }
            },
            {
                label: "Inference",
                caption: "For a new input, the trained surrogate predicts the whole field in a single forward pass — orders of magnitude faster than the solver, at the cost of a small approximation error.",
                enter: function (ctx) {
                    var L = freshLayer(ctx), c = ctx.colors;
                    label(L, 98, 120, "new input", c);
                    inputGlyph(L, 40, 140, 116, 66, NEW, c, true);
                    arrow(L, 166, 173, 236, c);
                    var net = network(L, 250, 63, 160, 220, c);
                    arrow(L, 424, 173, 494, c);
                    var out = L.append("g").attr("opacity", 0);
                    fieldGroup(out, 504, 105, 256, 144).paint(solve(NEW, 120));
                    frame(out, 504, 105, 256, 144, c);
                    label(out, 632, 280, "one forward pass", c);
                    function run(delay) {
                        out.interrupt().attr("opacity", 0);
                        net.pulse(ctx, delay);
                        out.transition().delay(delay + ctx.dur(700)).duration(ctx.dur(300)).attr("opacity", 1);
                    }
                    var lastRun = -1;
                    ctx.loop(function (t) {
                        if (t === Infinity) { out.attr("opacity", 1); return; }
                        var k = Math.floor(t / 4000);                     // repeat every 4 s
                        if (k !== lastRun) { lastRun = k; run(ctx.dur(400)); }
                    });
                }
            }
        ]
    });
})();
