/* Graph signal processing in three steps:
   1 a signal on a graph → 2 graph frequencies (Laplacian eigenvectors) → 3 directed graphs and filtering.
   The eigenvectors are computed here from the graph shown (Jacobi method). */
(function () {
    "use strict";

    // ---- A fixed random geometric graph (seeded, so it looks the same on every visit)
    function rng(seed) {
        return function () {
            seed |= 0; seed = seed + 0x6D2B79F5 | 0;
            var t = Math.imul(seed ^ seed >>> 15, 1 | seed);
            t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
            return ((t ^ t >>> 14) >>> 0) / 4294967296;
        };
    }
    var rand = rng(7), N = 38, X0 = 70, X1 = 730, Y0 = 50, Y1 = 270;
    var nodes = d3.range(N).map(function (i) {
        return { i: i, x: X0 + rand() * (X1 - X0), y: Y0 + rand() * (Y1 - Y0) };
    });
    var edgeSet = {}, edges = [];
    nodes.forEach(function (a) {
        var near = nodes.filter(function (b) { return b !== a; })
            .sort(function (p, q) { return dist(a, p) - dist(a, q); }).slice(0, 3);
        near.forEach(function (b) {
            var key = Math.min(a.i, b.i) + "-" + Math.max(a.i, b.i);
            if (!edgeSet[key]) { edgeSet[key] = 1; edges.push(a.x <= b.x ? [a, b] : [b, a]); } // directed left → right
        });
    });
    function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }

    // ---- Laplacian L = D − W and its eigenvectors (symmetric Jacobi rotations)
    function laplacian() {
        var L = d3.range(N).map(function () { return new Float64Array(N); });
        edges.forEach(function (e) {
            var a = e[0].i, b = e[1].i;
            L[a][b] -= 1; L[b][a] -= 1; L[a][a] += 1; L[b][b] += 1;
        });
        return L;
    }
    function eig(A) {
        var n = A.length, V = d3.range(n).map(function (i) { var r = new Float64Array(n); r[i] = 1; return r; });
        for (var sweep = 0; sweep < 60; sweep++) {
            var off = 0;
            for (var p = 0; p < n; p++) for (var q = p + 1; q < n; q++) off += A[p][q] * A[p][q];
            if (off < 1e-18) break;
            for (p = 0; p < n; p++) for (q = p + 1; q < n; q++) {
                if (Math.abs(A[p][q]) < 1e-12) continue;
                var th = (A[q][q] - A[p][p]) / (2 * A[p][q]);
                var t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1));
                var c = 1 / Math.sqrt(t * t + 1), s = t * c;
                for (var k = 0; k < n; k++) {
                    var akp = A[k][p], akq = A[k][q];
                    A[k][p] = c * akp - s * akq; A[k][q] = s * akp + c * akq;
                }
                for (k = 0; k < n; k++) {
                    var apk = A[p][k], aqk = A[q][k];
                    A[p][k] = c * apk - s * aqk; A[q][k] = s * apk + c * aqk;
                }
                for (k = 0; k < n; k++) {
                    var vkp = V[k][p], vkq = V[k][q];
                    V[k][p] = c * vkp - s * vkq; V[k][q] = s * vkp + c * vkq;
                }
            }
        }
        var order = d3.range(n).sort(function (a, b) { return A[a][a] - A[b][b]; });
        return order.map(function (j) {
            return { lambda: A[j][j], v: Float64Array.from(d3.range(n), function (k) { return V[k][j]; }) };
        });
    }
    var modes = eig(laplacian());

    function normalize(v) {
        var m = d3.max(v, Math.abs) || 1;
        return Array.from(v, function (x) { return x / m; });
    }
    // Smooth signal = a few low-frequency modes; noisy = plus high-frequency noise.
    var smooth = normalize(d3.range(N).map(function (k) {
        return 1.0 * modes[1].v[k] + 0.6 * modes[2].v[k] + 0.35 * modes[3].v[k];
    }));
    var nrand = rng(11);
    var noisy = normalize(smooth.map(function (x) { return x + 0.55 * (nrand() * 2 - 1); }));
    // Low-pass filter h(λ) = exp(−0.8 λ) applied in the graph Fourier domain.
    function lowpass(sig) {
        var out = new Float64Array(N);
        modes.forEach(function (m) {
            var c = 0; for (var k = 0; k < N; k++) c += m.v[k] * sig[k];
            var h = Math.exp(-0.8 * m.lambda);
            for (k = 0; k < N; k++) out[k] += h * c * m.v[k];
        });
        return normalize(out);
    }
    var filtered = lowpass(noisy);

    // ---- Drawing: edges, nodes colored by value, and a stem showing the value as height
    function drawGraph(ctx, L, directed) {
        var c = ctx.colors;
        if (directed) {
            L.append("defs").append("marker").attr("id", "gsp-arrow").attr("viewBox", "0 0 10 10")
                .attr("refX", 10).attr("refY", 5).attr("markerWidth", 7).attr("markerHeight", 7)
                .attr("orient", "auto").append("path").attr("d", "M0,1L10,5L0,9").attr("fill", c.muted);
        }
        L.append("g").selectAll("line").data(edges).join("line")
            .attr("x1", function (e) { return e[0].x; }).attr("y1", function (e) { return e[0].y; })
            .attr("x2", function (e) { return shorten(e, directed)[0]; })
            .attr("y2", function (e) { return shorten(e, directed)[1]; })
            .attr("stroke", directed ? c.muted : c.hairline).attr("stroke-width", directed ? 1 : 1.4)
            .attr("stroke-opacity", directed ? 0.7 : 1)
            .attr("marker-end", directed ? "url(#gsp-arrow)" : null);
        var stems = L.append("g").selectAll("line").data(nodes).join("line")
            .attr("x1", function (n) { return n.x; }).attr("x2", function (n) { return n.x; })
            .attr("y1", function (n) { return n.y; }).attr("y2", function (n) { return n.y; })
            .attr("stroke-width", 2.5).attr("stroke-linecap", "round");
        var dots = L.append("g").selectAll("circle").data(nodes).join("circle")
            .attr("cx", function (n) { return n.x; }).attr("cy", function (n) { return n.y; })
            .attr("r", 7).attr("stroke", c.canvas).attr("stroke-width", 1.5).attr("fill", c.surface);
        return function show(values, ms) {
            stems.transition().duration(ctx.dur(ms)).attr("y2", function (n) { return n.y - 34 * values[n.i]; })
                .attr("stroke", function (n) { return ctx.diverging(values[n.i]); });
            dots.transition().duration(ctx.dur(ms)).attr("fill", function (n) { return ctx.diverging(values[n.i]); });
        };
    }
    function shorten(e, directed) {
        if (!directed) return [e[1].x, e[1].y];
        var dx = e[1].x - e[0].x, dy = e[1].y - e[0].y, d = Math.hypot(dx, dy), k = (d - 9) / d;
        return [e[0].x + dx * k, e[0].y + dy * k];
    }

    var SHOW = [1, 2, 4, 8, 16, 37];   // which eigenvectors to cycle through, low → high

    Explainer.register("gsp", {
        steps: [
            {
                label: "Signal on a graph",
                caption: "A graph signal assigns a value to every node of a network — a sensor reading, a temperature, a user's activity. The edges say which values are related, so the signal lives on an irregular structure instead of a regular grid.",
                enter: function (ctx) {
                    var L = ctx.layer(), show = drawGraph(ctx, L, false);
                    show(smooth.map(function () { return 0; }), 0);
                    show(smooth, 900);
                }
            },
            {
                label: "Graph frequencies",
                caption: "The eigenvectors of the graph Laplacian play the role of Fourier modes. Low frequencies vary slowly across connected nodes; high frequencies flip sign between neighbors. Any graph signal can be written as a mix of them.",
                enter: function (ctx) {
                    var L = ctx.layer(), show = drawGraph(ctx, L, false);
                    var tag = ctx.label(L, 400, 310, "");
                    var last = -1;
                    function at(j) {
                        show(normalize(modes[SHOW[j]].v), 700);
                        tag.text((j < 2 ? "low" : j < 4 ? "middle" : "high") + " frequency · mode " + SHOW[j]);
                    }
                    ctx.loop(function (t) {
                        if (t === Infinity) { at(0); return; }
                        var j = Math.floor(t / 1800) % SHOW.length;
                        if (j !== last) { last = j; at(j); }
                    });
                }
            },
            {
                label: "Directed graphs",
                caption: "Many real networks are directed: traffic flows one way and influence is not symmetric. There, the usual graph Fourier transform breaks down. In my postdoc work I used the polar decomposition of the directed graph operator to define frequencies and design filters. Here a low-pass filter removes noise and keeps the smooth structure.",
                enter: function (ctx) {
                    var L = ctx.layer(), show = drawGraph(ctx, L, true);
                    var tag = ctx.label(L, 400, 310, "");
                    var last = -1;
                    ctx.loop(function (t) {
                        if (t === Infinity) { show(filtered, 0); tag.text("filtered"); return; }
                        var k = Math.floor(t / 2200) % 2;
                        if (k !== last) { last = k; show(k ? filtered : noisy, 900); tag.text(k ? "filtered" : "noisy"); }
                    });
                }
            }
        ]
    });
})();
