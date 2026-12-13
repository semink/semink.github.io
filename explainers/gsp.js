/* Graph signal processing in three steps:
   1 a signal on a graph and its spectrum → 2 graph frequencies (Laplacian eigenvectors)
   → 3 directed graphs and filtering in the graph frequency domain.
   Everything is computed from the graph shown: Laplacian, eigenvectors (Jacobi), transforms. */
(function () {
    "use strict";

    var N = 40, GX0 = 30, GX1 = 465, GY0 = 46, GY1 = 282;     // graph area
    var SX0 = 520, SX1 = 778, SY0 = 66, SY1 = 236;            // spectrum area (baseline at SY1)

    // ---- A fixed, evenly spread random graph: random points relaxed with a force layout,
    // joined to their 3 nearest neighbors, then stitched into one connected component.
    var nodes, edges;
    function buildGraph() {
        var r = d3.randomLcg(7);
        nodes = d3.range(N).map(function (i) {
            return { i: i, x: GX0 + r() * (GX1 - GX0), y: GY0 + r() * (GY1 - GY0) };
        });
        var sim = d3.forceSimulation(nodes)
            .force("charge", d3.forceManyBody().strength(-70))
            .force("collide", d3.forceCollide(23))
            .force("x", d3.forceX((GX0 + GX1) / 2).strength(0.035))
            .force("y", d3.forceY((GY0 + GY1) / 2).strength(0.09))
            .stop();
        for (var t = 0; t < 320; t++) {
            sim.tick();
            nodes.forEach(function (n) {
                n.x = Math.max(GX0 + 8, Math.min(GX1 - 8, n.x));
                n.y = Math.max(GY0 + 30, Math.min(GY1 - 8, n.y));   // room above for stems
            });
        }
        var seen = {};
        edges = [];
        function add(a, b) {
            var key = Math.min(a.i, b.i) + "-" + Math.max(a.i, b.i);
            if (!seen[key]) { seen[key] = 1; edges.push(a.x <= b.x ? [a, b] : [b, a]); }   // directed left → right
        }
        nodes.forEach(function (a) {
            nodes.filter(function (b) { return b !== a; })
                .sort(function (p, q) { return dist(a, p) - dist(a, q); }).slice(0, 3)
                .forEach(function (b) { add(a, b); });
        });
        // connect components
        for (;;) {
            var comp = components();
            if (comp.count === 1) break;
            var best = null;
            nodes.forEach(function (a) {
                if (comp.id[a.i] !== 0) return;
                nodes.forEach(function (b) {
                    if (comp.id[b.i] === 0) return;
                    var d = dist(a, b);
                    if (!best || d < best.d) best = { a: a, b: b, d: d };
                });
            });
            add(best.a, best.b);
        }
    }
    function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
    function components() {
        var id = new Array(N).fill(-1), count = 0, adj = nodes.map(function () { return []; });
        edges.forEach(function (e) { adj[e[0].i].push(e[1].i); adj[e[1].i].push(e[0].i); });
        for (var s = 0; s < N; s++) {
            if (id[s] >= 0) continue;
            var stack = [s]; id[s] = count;
            while (stack.length) { var v = stack.pop(); adj[v].forEach(function (w) { if (id[w] < 0) { id[w] = count; stack.push(w); } }); }
            count++;
        }
        return { id: id, count: count };
    }

    // ---- Laplacian L = D − W and its eigen-decomposition (cyclic Jacobi)
    function eig() {
        var A = d3.range(N).map(function () { return new Float64Array(N); });
        edges.forEach(function (e) {
            var a = e[0].i, b = e[1].i;
            A[a][b] -= 1; A[b][a] -= 1; A[a][a] += 1; A[b][b] += 1;
        });
        var V = d3.range(N).map(function (i) { var row = new Float64Array(N); row[i] = 1; return row; });
        for (var sweep = 0; sweep < 60; sweep++) {
            var off = 0;
            for (var p = 0; p < N; p++) for (var q = p + 1; q < N; q++) off += A[p][q] * A[p][q];
            if (off < 1e-20) break;
            for (p = 0; p < N; p++) for (q = p + 1; q < N; q++) {
                if (Math.abs(A[p][q]) < 1e-14) continue;
                var th = (A[q][q] - A[p][p]) / (2 * A[p][q]);
                var t = (th >= 0 ? 1 : -1) / (Math.abs(th) + Math.sqrt(th * th + 1));
                var cs = 1 / Math.sqrt(t * t + 1), sn = t * cs, k, x, y;
                for (k = 0; k < N; k++) { x = A[k][p]; y = A[k][q]; A[k][p] = cs * x - sn * y; A[k][q] = sn * x + cs * y; }
                for (k = 0; k < N; k++) { x = A[p][k]; y = A[q][k]; A[p][k] = cs * x - sn * y; A[q][k] = sn * x + cs * y; }
                for (k = 0; k < N; k++) { x = V[k][p]; y = V[k][q]; V[k][p] = cs * x - sn * y; V[k][q] = sn * x + cs * y; }
            }
        }
        return d3.range(N).sort(function (a, b) { return A[a][a] - A[b][b]; }).map(function (j) {
            var v = Float64Array.from(d3.range(N), function (k) { return V[k][j]; });
            // fix the sign so modes look the same on every load
            var s = d3.sum(v, function (x, k) { return x * (k + 1); }) < 0 ? -1 : 1;
            return { lambda: Math.max(0, A[j][j]), v: v.map(function (x) { return s * x; }) };
        });
    }

    var modes, smooth, noisy, filtered, cNoisy, cSmooth, H;
    function gft(x) { return modes.map(function (m) { return d3.sum(m.v, function (v, k) { return v * x[k]; }); }); }
    function igft(c) {
        var x = new Float64Array(N);
        modes.forEach(function (m, j) { for (var k = 0; k < N; k++) x[k] += c[j] * m.v[k]; });
        return x;
    }
    function scaleTo(x, m) { return Array.from(x, function (v) { return v / m; }); }

    function prepare() {
        buildGraph();
        modes = eig();
        // A signal that varies smoothly over space is smooth on the graph, since edges join nearby nodes.
        var raw = nodes.map(function (n) {
            var u = (n.x - GX0) / (GX1 - GX0), w = (n.y - GY0) / (GY1 - GY0);
            return Math.cos(2 * Math.PI * (u * 0.85 + 0.1)) + 0.55 * Math.sin(Math.PI * (w + 0.2 * u));
        });
        var mean = d3.mean(raw); raw = raw.map(function (v) { return v - mean; });
        var amp = d3.max(raw, Math.abs), r = d3.randomLcg(11), noise = d3.range(N).map(function () { return (r() * 2 - 1) * 0.45 * amp; });
        var noisyRaw = raw.map(function (v, k) { return v + noise[k]; });
        var lmax = modes[N - 1].lambda;
        H = modes.map(function (m) { return Math.exp(-0.9 * m.lambda); });   // low-pass h(λ)
        var cN = gft(noisyRaw), fRaw = igft(cN.map(function (c, j) { return c * H[j]; }));
        var m = d3.max(noisyRaw, Math.abs);
        noisy = scaleTo(noisyRaw, m); filtered = scaleTo(fRaw, m);
        smooth = scaleTo(raw, d3.max(raw, Math.abs));
        cNoisy = gft(noisy); cSmooth = gft(smooth);
        void lmax;
    }

    // ---- Drawing
    function drawGraph(ctx, L, directed) {
        var c = ctx.colors;
        if (directed) {
            L.append("defs").append("marker").attr("id", "gsp-arrow").attr("viewBox", "0 0 10 10")
                .attr("refX", 9).attr("refY", 5).attr("markerWidth", 6).attr("markerHeight", 6)
                .attr("orient", "auto").append("path").attr("d", "M0,1L10,5L0,9Z").attr("fill", c.muted);
        }
        L.append("g").selectAll("line").data(edges).join("line")
            .attr("x1", function (e) { return e[0].x; }).attr("y1", function (e) { return e[0].y; })
            .attr("x2", function (e) { return end(e, directed)[0]; }).attr("y2", function (e) { return end(e, directed)[1]; })
            .attr("stroke", directed ? c.muted : c.hairline).attr("stroke-width", directed ? 1 : 1.5)
            .attr("stroke-opacity", directed ? 0.55 : 1)
            .attr("marker-end", directed ? "url(#gsp-arrow)" : null);
        var stems = L.append("g").selectAll("line").data(nodes).join("line")
            .attr("x1", function (n) { return n.x; }).attr("x2", function (n) { return n.x; })
            .attr("y1", function (n) { return n.y; }).attr("y2", function (n) { return n.y; })
            .attr("stroke-width", 2.2).attr("stroke-linecap", "round");
        var caps = L.append("g").selectAll("circle").data(nodes).join("circle")
            .attr("cx", function (n) { return n.x; }).attr("cy", function (n) { return n.y; }).attr("r", 2.6);
        var dots = L.append("g").selectAll("circle").data(nodes).join("circle")
            .attr("cx", function (n) { return n.x; }).attr("cy", function (n) { return n.y; })
            .attr("r", 7).attr("stroke", c.canvas).attr("stroke-width", 1.8).attr("fill", c.surface);
        return function show(values, ms) {
            var col = function (n) { return ctx.diverging(values[n.i]); };
            stems.transition().duration(ctx.dur(ms)).attr("y2", function (n) { return n.y - 30 * values[n.i]; }).attr("stroke", col);
            caps.transition().duration(ctx.dur(ms)).attr("cy", function (n) { return n.y - 30 * values[n.i]; }).attr("fill", col);
            dots.transition().duration(ctx.dur(ms)).attr("fill", col);
        };
    }
    function end(e, directed) {
        if (!directed) return [e[1].x, e[1].y];
        var dx = e[1].x - e[0].x, dy = e[1].y - e[0].y, d = Math.hypot(dx, dy), k = (d - 10) / d;
        return [e[0].x + dx * k, e[0].y + dy * k];
    }

    // Spectrum: one bar per graph frequency, low → high.
    function spectrum(ctx, L) {
        var c = ctx.colors, bw = (SX1 - SX0) / N, narrow = ctx.labelSize > 20;
        ctx.title(L, SX0, SY0 - 28, "graph spectrum");
        L.append("line").attr("x1", SX0).attr("x2", SX1).attr("y1", SY1).attr("y2", SY1).attr("stroke", c.muted).attr("stroke-width", 1);
        ctx.label(L, SX0, SY1 + (narrow ? 32 : 22), "low", "start");
        ctx.label(L, SX1, SY1 + (narrow ? 32 : 22), "high", "end");
        if (!narrow) ctx.label(L, (SX0 + SX1) / 2, SY1 + 22, "frequency");
        var bars = L.append("g").selectAll("rect").data(modes).join("rect")
            .attr("x", function (_, j) { return SX0 + j * bw + 0.8; }).attr("width", bw - 1.6)
            .attr("y", SY1).attr("height", 0).attr("rx", 1.2).attr("fill", c.muted);
        var hmax = SY1 - SY0;
        return {
            bars: bars, bw: bw,
            show: function (coef, ms, highlight) {
                var m = Math.max(d3.max(cNoisy, Math.abs), d3.max(cSmooth, Math.abs));
                bars.transition().duration(ctx.dur(ms))
                    .attr("y", function (_, j) { return SY1 - hmax * Math.abs(coef[j]) / m; })
                    .attr("height", function (_, j) { return hmax * Math.abs(coef[j]) / m; })
                    .attr("fill", function (_, j) { return highlight === j ? c.accent : c.muted; });
            },
            only: function (j, ms) {
                bars.transition().duration(ctx.dur(ms))
                    .attr("y", function (_, k) { return k === j ? SY0 : SY1 - 3; })
                    .attr("height", function (_, k) { return k === j ? hmax : 3; })
                    .attr("fill", function (_, k) { return k === j ? c.accent : c.hairline; });
            }
        };
    }

    var SHOW = [1, 2, 4, 8, 16, 39];   // modes to cycle through, low → high

    Explainer.register("gsp", {
        setup: prepare,
        steps: [
            {
                label: "Signal on a graph",
                caption: "A graph signal assigns a value to every node of a network: a sensor reading, a temperature, a user's activity. The graph Fourier transform rewrites it as a spectrum of graph frequencies; a smooth signal like this one lives mostly at low frequencies.",
                enter: function (ctx) {
                    var L = ctx.layer(), show = drawGraph(ctx, L, false), sp = spectrum(ctx, L);
                    show(smooth.map(function () { return 0; }), 0);
                    show(smooth, 900);
                    sp.show(cSmooth, 900);
                }
            },
            {
                label: "Graph frequencies",
                caption: "The eigenvectors of the graph Laplacian are the graph's Fourier modes. Low frequencies vary slowly between connected nodes; high frequencies flip sign from neighbor to neighbor. Each mode is a single bar in the spectrum.",
                enter: function (ctx) {
                    var L = ctx.layer(), show = drawGraph(ctx, L, false), sp = spectrum(ctx, L);
                    var tag = ctx.title(L, GX0, GY0 - 22, "");
                    var last = -1;
                    function at(j) {
                        var k = SHOW[j], v = modes[k].v, m = d3.max(v, Math.abs);
                        show(Array.from(v, function (x) { return x / m; }), 700);
                        sp.only(k, 500);
                        tag.text("mode " + k + " · " + (j < 2 ? "low" : j < 4 ? "middle" : "high") + " frequency");
                    }
                    ctx.loop(function (t) {
                        if (t === Infinity) { at(0); return; }
                        var j = Math.floor(t / 2000) % SHOW.length;
                        if (j !== last) { last = j; at(j); }
                    });
                }
            },
            {
                label: "Directed graphs",
                caption: "Many real networks are directed: traffic flows one way and influence is not symmetric, and there the usual graph Fourier transform breaks down. In my postdoc work I used the polar decomposition of the directed graph operator to define frequencies and design filters. Here, a low-pass filter (the curve) keeps the low frequencies and removes the noise.",
                enter: function (ctx) {
                    var L = ctx.layer(), c = ctx.colors, show = drawGraph(ctx, L, true), sp = spectrum(ctx, L);
                    var hmax = SY1 - SY0, bw = sp.bw;
                    var curve = L.append("path").attr("fill", "none").attr("stroke", c.accent).attr("stroke-width", 2)
                        .attr("d", d3.line().curve(d3.curveMonotoneX)(H.map(function (h, j) { return [SX0 + (j + 0.5) * bw, SY1 - hmax * h]; })));
                    ctx.label(L, SX0 + 8 * bw, SY0 + 14, "filter", "start").attr("fill", c.accent);
                    var tag = ctx.title(L, GX0, GY0 - 22, "");
                    var cFilt = cNoisy.map(function (v, j) { return v * H[j]; });
                    var last = -1;
                    function phase(k) {
                        show(k ? filtered : noisy, 900);
                        sp.show(k ? cFilt : cNoisy, 900);
                        curve.transition().duration(ctx.dur(500)).attr("opacity", k ? 1 : 0.45);
                        tag.text(k ? "after low-pass filter" : "noisy signal");
                    }
                    ctx.loop(function (t) {
                        if (t === Infinity) { phase(1); return; }
                        var k = Math.floor(t / 2600) % 2;
                        if (k !== last) { last = k; phase(k); }
                    });
                }
            }
        ]
    });
})();
