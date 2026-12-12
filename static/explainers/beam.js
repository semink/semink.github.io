/* Beam-pattern synthesis in two steps:
   1 waves from an antenna array interfere → 2 phase weights steer the beam and place a null.
   The field is the real part of the sum of cylindrical waves from each element. */
(function () {
    "use strict";

    var LAMBDA = 36, K = 2 * Math.PI / LAMBDA, D = LAMBDA / 2, N = 8, OMEGA = 2 * Math.PI / 1100; // rad per ms

    // Precompute distances from each antenna to each cell of a grid.
    function makeField(L, x0, y0, w, h, nx, ny, ax, ay) {
        var cw = w / nx, ch = h / ny, cells = [], elems = d3.range(N).map(function (n) { return (n - (N - 1) / 2) * D; });
        for (var j = 0; j < ny; j++) for (var i = 0; i < nx; i++) {
            var px = x0 + (i + 0.5) * cw, py = y0 + (j + 0.5) * ch;
            cells.push({
                i: i, j: j,
                r: elems.map(function (ex) { return Math.hypot(px - (ax + ex), py - ay); })
            });
        }
        var g = L.append("g");
        var rects = g.selectAll("rect").data(cells).join("rect")
            .attr("x", function (c) { return x0 + c.i * cw; }).attr("y", function (c) { return y0 + c.j * ch; })
            .attr("width", cw + 0.4).attr("height", ch + 0.4);
        return {
            elems: elems,
            paint: function (ctx, t, phases) {
                rects.attr("fill", function (c) {
                    var re = 0;
                    for (var n = 0; n < N; n++) re += Math.cos(K * c.r[n] - OMEGA * t + phases[n]) / Math.sqrt(Math.max(c.r[n], LAMBDA));
                    return ctx.diverging(re * 1.5);
                });
            }
        };
    }
    function antennas(ctx, L, ax, ay, elems) {
        L.append("g").selectAll("rect").data(elems).join("rect")
            .attr("x", function (e) { return ax + e - 3; }).attr("y", ay - 3).attr("width", 6).attr("height", 10)
            .attr("fill", ctx.colors.ink);
    }
    function steerPhases(elems, theta) {
        return elems.map(function (ex) { return K * ex * Math.sin(theta); });
    }
    // Array factor magnitude of a uniform, phase-steered half-wavelength array.
    function af(theta, theta0) {
        var psi = Math.PI * (Math.sin(theta) - Math.sin(theta0));
        var den = N * Math.sin(psi / 2);
        return Math.abs(den) < 1e-9 ? 1 : Math.abs(Math.sin(N * psi / 2) / den);
    }

    Explainer.register("beam", {
        steps: [
            {
                label: "Interference",
                caption: "Drop several pebbles into a pond and their ripples add up: in some directions the waves reinforce, in others they cancel. An antenna array works the same way. Each element radiates a wave, and together they form a beam.",
                enter: function (ctx) {
                    var L = ctx.layer(), ax = 400, ay = 288;
                    var f = makeField(L, 40, 20, 720, 260, 96, 36, ax, ay);
                    antennas(ctx, L, ax, ay, f.elems);
                    ctx.label(L, ax, ay + 28, "antenna array");
                    var zero = f.elems.map(function () { return 0; });
                    f.paint(ctx, 0, zero);
                    ctx.loop(function (t) { f.paint(ctx, t === Infinity ? 0 : t, zero); });
                }
            },
            {
                label: "Steering the beam",
                caption: "Changing the phase of each element steers the main beam toward the intended user, while a null in the pattern points at another user so that the signal does not interfere. During my M.S. at KAIST, with Samsung Electronics, I formulated beam-pattern synthesis as a convex program to reach the global optimum; the work led to a US patent and journal papers.",
                enter: function (ctx) {
                    var L = ctx.layer(), c = ctx.colors, ax = 235, ay = 288;
                    var f = makeField(L, 40, 20, 390, 260, 52, 36, ax, ay);
                    antennas(ctx, L, ax, ay, f.elems);

                    // Polar plot of the array factor (upper half plane, 0° = straight up).
                    var cx = 610, cy = 280, R = 170;
                    function pt(theta, r) { return [cx + r * Math.sin(theta), cy - r * Math.cos(theta)]; }
                    var grid = L.append("g").attr("stroke", c.hairline).attr("fill", "none");
                    [0.5, 1].forEach(function (k) {
                        grid.append("path").attr("d", d3.arc()({ innerRadius: R * k, outerRadius: R * k, startAngle: -Math.PI / 2, endAngle: Math.PI / 2 }))
                            .attr("transform", "translate(" + cx + "," + cy + ")");
                    });
                    [-60, -30, 0, 30, 60].forEach(function (deg) {
                        var p = pt(deg * Math.PI / 180, R);
                        grid.append("line").attr("x1", cx).attr("y1", cy).attr("x2", p[0]).attr("y2", p[1]);
                    });
                    var lobe = L.append("path").attr("fill", c.accent).attr("fill-opacity", 0.15)
                        .attr("stroke", c.accent).attr("stroke-width", 1.6);
                    var user = L.append("circle").attr("r", 7).attr("fill", c.accent);
                    var other = L.append("circle").attr("r", 7).attr("fill", c.canvas).attr("stroke", c.muted).attr("stroke-width", 1.6);
                    var uTag = ctx.label(L, 0, 0, "user").attr("fill", c.accent);
                    var oTag = ctx.label(L, 0, 0, "other user");
                    var TH = d3.range(-90, 90.5, 1).map(function (d) { return d * Math.PI / 180; });

                    function draw(t) {
                        var th0 = 0.6 * Math.sin(2 * Math.PI * t / 9000);           // steer within ±34°
                        var s1 = Math.sin(th0) + 2 / N;                             // first null of the pattern
                        var th1 = Math.asin(s1 <= 1 ? s1 : Math.sin(th0) - 2 / N);
                        lobe.attr("d", d3.line()(TH.map(function (th) { return pt(th, R * af(th, th0)); })) + "Z");
                        var pu = pt(th0, R + 16), po = pt(th1, R + 16);
                        user.attr("cx", pu[0]).attr("cy", pu[1]);
                        other.attr("cx", po[0]).attr("cy", po[1]);
                        uTag.attr("x", pu[0]).attr("y", pu[1] - 14);
                        oTag.attr("x", po[0]).attr("y", po[1] - 14);
                        f.paint(ctx, t, steerPhases(f.elems, th0));
                    }
                    ctx.loop(function (t) { draw(t === Infinity ? 2250 : t); });
                }
            }
        ]
    });
})();
