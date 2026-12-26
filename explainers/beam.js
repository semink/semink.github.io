/* Beam-pattern synthesis in two steps:
   1 waves from an antenna array interfere → 2 phase weights steer the beam and place a null.
   The field is the real part of the sum of cylindrical waves from each element. */
(function () {
    "use strict";

    var LAMBDA = 36, K = 2 * Math.PI / LAMBDA, D = LAMBDA / 2, N = 8, OMEGA = 2 * Math.PI / 1100; // rad per ms

    // Wave field on a canvas; distances to each element precomputed per grid cell.
    function makeField(ctx, x0, y0, w, h, nx, ax, ay) {
        var ny = Math.round(nx * h / w);
        var elems = d3.range(N).map(function (n) { return (n - (N - 1) / 2) * D; });
        var f = ctx.field(x0, y0, w, h, { nx: nx, ny: ny, cmap: "div", radius: 6 });
        var P = nx * ny, kr = new Float32Array(P * N), amp = new Float32Array(P * N), vals = new Float32Array(P);
        for (var j = 0; j < ny; j++) for (var i = 0; i < nx; i++) {
            var p = f.at(i, j), base = (j * nx + i) * N;
            for (var n = 0; n < N; n++) {
                var r = Math.hypot(p[0] - (ax + elems[n]), p[1] - ay);
                kr[base + n] = K * r; amp[base + n] = 1.35 / Math.sqrt(Math.max(r, LAMBDA));
            }
        }
        return {
            elems: elems,
            paint: function (t, phases) {
                var wt = OMEGA * t;
                for (var c = 0; c < P; c++) {
                    var base = c * N, re = 0;
                    for (var n = 0; n < N; n++) re += amp[base + n] * Math.cos(kr[base + n] - wt + phases[n]);
                    vals[c] = Math.max(-1, Math.min(1, re));
                }
                f.draw(vals);
            }
        };
    }
    function antennas(ctx, L, ax, ay, elems) {
        L.append("rect").attr("x", ax + elems[0] - 9).attr("y", ay - 6).attr("width", elems[N - 1] - elems[0] + 18).attr("height", 16)
            .attr("rx", 4).attr("fill", ctx.colors.canvas).attr("stroke", ctx.colors.hairline);
        L.append("g").selectAll("rect").data(elems).join("rect")
            .attr("x", function (e) { return ax + e - 2.5; }).attr("y", ay - 3).attr("width", 5).attr("height", 10).attr("rx", 1.5)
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
    var FLOOR = -30;   // dB at the center of the polar plot
    function rOf(dB, R) { return R * Math.max(0, 1 - dB / FLOOR); }

    Explainer.register("beam", {
        steps: [
            {
                label: "Interference",
                caption: "Drop several pebbles into a pond and their ripples add up: in some directions the waves reinforce, in others they cancel. An antenna array works the same way. Each element radiates a wave, and together they form a beam.",
                enter: function (ctx) {
                    var L = ctx.layer(), ax = 400, ay = 290;
                    var f = makeField(ctx, 30, 14, 740, 266, 220, ax, ay);
                    antennas(ctx, L, ax, ay, f.elems);
                    var zero = f.elems.map(function () { return 0; });
                    ctx.loop(function (t) { f.paint(t === Infinity ? 0 : t, zero); });
                }
            },
            {
                label: "Steering the beam",
                caption: "Changing the phase of each element steers the main beam toward the intended user, while a null in the pattern points at another user so that the signal does not interfere. During my M.S. at the Korea Advanced Institute of Science and Technology (KAIST), with Samsung Electronics, I formulated beam-pattern synthesis as a convex program to reach the global optimum; the work led to a US patent and journal papers.",
                enter: function (ctx) {
                    var L = ctx.layer(), c = ctx.colors, ax = 190, ay = 290;
                    var f = makeField(ctx, 20, 14, 340, 266, 116, ax, ay);
                    antennas(ctx, L, ax, ay, f.elems);

                    // Polar plot of the array factor in dB (upper half plane, 0° = straight up).
                    var cx = 590, cy = 290, R = 190;
                    function pt(theta, r) { return [cx + r * Math.sin(theta), cy - r * Math.cos(theta)]; }
                    var grid = L.append("g").attr("fill", "none").attr("stroke", c.hairline);
                    [0, -10, -20].forEach(function (dB) {
                        var r = rOf(dB, R);
                        grid.append("path").attr("transform", "translate(" + cx + "," + cy + ")")
                            .attr("d", d3.arc()({ innerRadius: r, outerRadius: r, startAngle: -Math.PI / 2, endAngle: Math.PI / 2 }));
                        if (ctx.labelSize < 20 && dB < 0) ctx.label(L, cx + 4, cy - r - 4, "−" + (-dB) + " dB", "start").attr("font-size", 11);
                    });
                    [-60, -30, 0, 30, 60].forEach(function (deg) {
                        var p = pt(deg * Math.PI / 180, R);
                        grid.append("line").attr("x1", cx).attr("y1", cy).attr("x2", p[0]).attr("y2", p[1]);
                        var q = pt(deg * Math.PI / 180, R + 12);
                        if (ctx.labelSize < 20 && Math.abs(deg) === 60) ctx.label(L, q[0], q[1] + 4, deg + "°").attr("font-size", 11);
                    });
                    grid.append("line").attr("x1", cx - R).attr("x2", cx + R).attr("y1", cy).attr("y2", cy);

                    var gid = "beam-grad-" + Math.random().toString(36).slice(2, 7);
                    var rg = L.append("defs").append("radialGradient").attr("id", gid).attr("gradientUnits", "userSpaceOnUse")
                        .attr("cx", cx).attr("cy", cy).attr("r", R);
                    rg.append("stop").attr("offset", 0).attr("stop-color", c.accent).attr("stop-opacity", 0.05);
                    rg.append("stop").attr("offset", 1).attr("stop-color", c.accent).attr("stop-opacity", 0.35);
                    var nullRay = L.append("line").attr("stroke", c.muted).attr("stroke-dasharray", "3 4");
                    var lobe = L.append("path").attr("fill", "url(#" + gid + ")").attr("stroke", c.accent).attr("stroke-width", 1.6).attr("stroke-linejoin", "round");
                    var halo = L.append("circle").attr("r", 12).attr("fill", c.accent).attr("opacity", 0.18);
                    var user = L.append("circle").attr("r", 6.5).attr("fill", c.accent);
                    var other = L.append("circle").attr("r", 6.5).attr("fill", c.canvas).attr("stroke", c.muted).attr("stroke-width", 1.6);
                    var uTag = ctx.label(L, 0, 0, "user").attr("fill", c.accent);
                    var oTag = ctx.label(L, 0, 0, ctx.labelSize > 20 ? "other" : "other user");
                    var TH = d3.range(-90, 90.25, 0.5).map(function (d) { return d * Math.PI / 180; });

                    function draw(t) {
                        var th0 = 0.6 * Math.sin(2 * Math.PI * t / 9000);           // steer within ±34°
                        var s1 = Math.sin(th0) + 2 / N;                             // first null of the pattern
                        var th1 = Math.asin(s1 <= 1 ? s1 : Math.sin(th0) - 2 / N);
                        lobe.attr("d", d3.line()(TH.map(function (th) {
                            return pt(th, rOf(20 * Math.log10(Math.max(1e-4, af(th, th0))), R));
                        })) + "Z");
                        var pu = pt(th0, R + 2), po = pt(th1, R + 2), z = pt(th1, R - 8);
                        nullRay.attr("x1", cx).attr("y1", cy).attr("x2", z[0]).attr("y2", z[1]);
                        user.attr("cx", pu[0]).attr("cy", pu[1]);
                        halo.attr("cx", pu[0]).attr("cy", pu[1]).attr("r", 10 + 4 * Math.sin(t / 220));
                        other.attr("cx", po[0]).attr("cy", po[1]);
                        // Tags sit just outside the arc; near the horizon they move inside so they stay in frame.
                        function place(tag, th) {
                            var p = pt(th, R + 26), far = Math.abs(th) > 0.75;
                            var side = th > 0.15 ? 1 : th < -0.15 ? -1 : 0;
                            if (far) side = -side;   // near the horizon, text runs back toward the plot
                            tag.attr("x", p[0]).attr("y", p[1] + (far ? -6 : 4)).attr("text-anchor", side > 0 ? "start" : side < 0 ? "end" : "middle");
                        }
                        place(uTag, th0); place(oTag, th1);
                        f.paint(t, steerPhases(f.elems, th0));
                    }
                    ctx.loop(function (t) { draw(t === Infinity ? 2250 : t); });
                }
            }
        ]
    });
})();
