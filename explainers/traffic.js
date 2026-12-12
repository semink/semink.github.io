/* Traffic forecasting on a freeway sensor network, in three steps:
   1 sensors and daily patterns → 2 forecasting the next hours → 3 two resolutions (regions + sensors).
   The data are synthetic: rush-hour congestion forms at a bottleneck and spreads upstream. */
(function () {
    "use strict";

    var MAIN = [[50, 275], [140, 230], [225, 180], [300, 115], [385, 60]];
    var BRANCH = [[205, 192], [275, 230], [385, 268]];
    var sensors = [], HIGHLIGHT;

    // ---- Synthetic speed field (km/h). s: position along the road, 0 = upstream.
    function rush(t, delay, amp) {
        var d = 0;
        [8, 17.5, 32, 41.5].forEach(function (tc) {
            var z = (t - tc - delay) / 0.9;
            d += amp * Math.exp(-z * z);
        });
        return d;
    }
    function speed(sen, t, clean) {
        var up = Math.max(0, sen.bottleneck - sen.s);
        var dip = rush(t, up * 2.2, sen.amp) * Math.exp(-up * 1.4);
        var noise = clean ? 0 : 2 * Math.sin(t * 2.3 + sen.s * 13) + 1.2 * Math.sin(t * 4.1 + sen.s * 5);
        return 105 - 78 * Math.min(1, dip) + noise;
    }
    function color(ctx, v) { return ctx.diverging((62 - v) / 42); }   // fast: accent, slow: field color

    function placeSensors(ctx) {
        var line = d3.line().curve(d3.curveCatmullRom);
        function along(pts, n, opts) {
            var p = ctx.svg.append("path").attr("d", line(pts)), len = p.node().getTotalLength();
            for (var k = 0; k < n; k++) {
                var s = k / (n - 1), pt = p.node().getPointAtLength(s * len);
                sensors.push(Object.assign({ x: pt.x, y: pt.y, s: s }, opts));
            }
            p.remove();
        }
        along(MAIN, 16, { road: "main", bottleneck: 0.92, amp: 1.0, region: 0 });
        along(BRANCH, 7, { road: "branch", bottleneck: 1.0, amp: 0.6, region: 2 });
        sensors.forEach(function (s) { if (s.road === "main" && s.s > 0.5) s.region = 1; });
        HIGHLIGHT = sensors[9];
    }

    // ---- Map
    function drawMap(ctx, L) {
        var c = ctx.colors, line = d3.line().curve(d3.curveCatmullRom);
        [MAIN, BRANCH].forEach(function (pts) {
            L.append("path").attr("d", line(pts)).attr("fill", "none")
                .attr("stroke", c.hairline).attr("stroke-width", 14).attr("stroke-linecap", "round");
        });
        L.append("circle").attr("cx", HIGHLIGHT.x).attr("cy", HIGHLIGHT.y).attr("r", 12)
            .attr("fill", "none").attr("stroke", c.ink).attr("stroke-width", 1.5);
        var dots = L.append("g").selectAll("circle").data(sensors).join("circle")
            .attr("cx", function (s) { return s.x; }).attr("cy", function (s) { return s.y; })
            .attr("r", 5.5).attr("stroke", c.canvas).attr("stroke-width", 1.5);
        return function paint(t) { dots.attr("fill", function (s) { return color(ctx, speed(s, t)); }); };
    }

    // ---- Chart of the highlighted sensor over two days
    var CX0 = 455, CX1 = 770, CY0 = 55, CY1 = 265;
    var tx = d3.scaleLinear().domain([0, 48]).range([CX0, CX1]);
    var vy = d3.scaleLinear().domain([15, 115]).range([CY1, CY0]);
    var T = d3.range(0, 48.01, 0.1);

    function axes(ctx, L) {
        var c = ctx.colors;
        L.append("line").attr("x1", CX0).attr("x2", CX1).attr("y1", CY1).attr("y2", CY1).attr("stroke", c.hairline);
        L.append("line").attr("x1", tx(24)).attr("x2", tx(24)).attr("y1", CY0).attr("y2", CY1)
            .attr("stroke", c.hairline).attr("stroke-dasharray", "2 4");
        ctx.label(L, tx(12), CY1 + 26, "day 1");
        ctx.label(L, tx(36), CY1 + 26, "day 2");
        ctx.label(L, CX0, CY0 - 18, "speed at the circled sensor", "start");
    }
    function series(fn, t0, t1) {
        return d3.line().x(function (t) { return tx(t); }).y(function (t) { return vy(fn(t)); })(
            T.filter(function (t) { return t >= t0 && t <= t1; }));
    }
    function nowLine(ctx, L) {
        return L.append("line").attr("y1", CY0).attr("y2", CY1).attr("stroke", ctx.colors.ink).attr("stroke-width", 1);
    }

    var SWEEP = 14000;   // ms for the two days

    Explainer.register("traffic", {
        setup: placeSensors,
        steps: [
            {
                label: "Sensor network",
                caption: "Loop detectors along a freeway report speed every few minutes. Each sensor shows a strong daily pattern, and congestion that forms at a bottleneck spreads upstream from sensor to sensor.",
                enter: function (ctx) {
                    var L = ctx.layer(), c = ctx.colors, paint = drawMap(ctx, L);
                    axes(ctx, L);
                    L.append("path").attr("d", series(function (t) { return speed(HIGHLIGHT, t); }, 0, 48))
                        .attr("fill", "none").attr("stroke", c.ink).attr("stroke-width", 1.4);
                    var now = nowLine(ctx, L);
                    ctx.loop(function (ms) {
                        var t = ms === Infinity ? 8.6 : (ms % SWEEP) / SWEEP * 48;
                        paint(t); now.attr("x1", tx(t)).attr("x2", tx(t));
                    });
                }
            },
            {
                label: "Forecasting",
                caption: "Forecasting predicts the next hours from the past. My Ph.D. models combined the daily periodicity with how congestion diffuses through the network, first as an analytic linear predictor, then with Bayesian updates.",
                enter: function (ctx) {
                    var L = ctx.layer(), c = ctx.colors, paint = drawMap(ctx, L);
                    axes(ctx, L);
                    var past = L.append("path").attr("fill", "none").attr("stroke", c.ink).attr("stroke-width", 1.4);
                    var band = L.append("path").attr("fill", c.accent).attr("fill-opacity", 0.12);
                    var fut = L.append("path").attr("fill", "none").attr("stroke", c.accent)
                        .attr("stroke-width", 2).attr("stroke-dasharray", "5 4");
                    var now = nowLine(ctx, L);
                    var tag = ctx.label(L, 0, CY0 + 4, "forecast", "start").attr("fill", c.accent);
                    function draw(t) {
                        paint(t);
                        past.attr("d", series(function (u) { return speed(HIGHLIGHT, u); }, 0, t));
                        var H = Math.min(48, t + 4);
                        fut.attr("d", series(function (u) { return speed(HIGHLIGHT, u, true); }, t, H));
                        band.attr("d", d3.area().x(function (u) { return tx(u); })
                            .y0(function (u) { return vy(speed(HIGHLIGHT, u, true) - 4 - 3 * (u - t)); })
                            .y1(function (u) { return vy(speed(HIGHLIGHT, u, true) + 4 + 3 * (u - t)); })(
                                T.filter(function (u) { return u >= t && u <= H; })));
                        now.attr("x1", tx(t)).attr("x2", tx(t));
                        tag.attr("x", Math.min(tx(t) + 6, CX1 - 60));
                    }
                    ctx.loop(function (ms) {
                        draw(ms === Infinity ? 6.5 : 2 + (ms % SWEEP) / SWEEP * 43);
                    });
                }
            },
            {
                label: "Two resolutions",
                caption: "To scale to large networks, TwoResNet forecasts at two resolutions: a coarse model captures how whole regions of the network evolve, and a fine model adds the detail of each sensor.",
                enter: function (ctx) {
                    var L = ctx.layer(), c = ctx.colors, line = d3.line().curve(d3.curveCatmullRom);
                    var regions = [0, 1, 2].map(function (r) {
                        var members = sensors.filter(function (s) { return s.region === r; });
                        return { r: r, members: members, pts: members.map(function (s) { return [s.x, s.y]; }) };
                    });
                    [MAIN, BRANCH].forEach(function (pts) {
                        L.append("path").attr("d", line(pts)).attr("fill", "none")
                            .attr("stroke", c.hairline).attr("stroke-width", 14).attr("stroke-linecap", "round");
                    });
                    var blobs = L.append("g").selectAll("path").data(regions).join("path")
                        .attr("d", function (g) { return line(g.pts); }).attr("fill", "none")
                        .attr("stroke-width", 30).attr("stroke-linecap", "round").attr("stroke-opacity", 0.55);
                    var dots = L.append("g").selectAll("circle").data(sensors).join("circle")
                        .attr("cx", function (s) { return s.x; }).attr("cy", function (s) { return s.y; })
                        .attr("r", 5.5).attr("stroke", c.canvas).attr("stroke-width", 1.5);
                    var tagMap = ctx.label(L, 215, 310, "");

                    axes(ctx, L);
                    var reg = regions[HIGHLIGHT.region];
                    function regional(t) { return d3.mean(reg.members, function (s) { return speed(s, t, true); }); }
                    L.append("path").attr("d", series(regional, 0, 48)).attr("fill", "none")
                        .attr("stroke", c.accent).attr("stroke-width", 6).attr("stroke-opacity", 0.35);
                    var fine = L.append("path").attr("d", series(function (t) { return speed(HIGHLIGHT, t); }, 0, 48))
                        .attr("fill", "none").attr("stroke", c.ink).attr("stroke-width", 1.4);

                    var T0 = 8.6, last = -1;
                    blobs.attr("stroke", function (g) { return color(ctx, d3.mean(g.members, function (s) { return speed(s, T0); })); });
                    dots.attr("fill", function (s) { return color(ctx, speed(s, T0)); });
                    function phase(k) {
                        dots.transition().duration(ctx.dur(600)).attr("opacity", k ? 1 : 0);
                        fine.transition().duration(ctx.dur(600)).attr("opacity", k ? 1 : 0);
                        tagMap.text(k ? "coarse regions + fine sensors" : "coarse: regions");
                    }
                    ctx.loop(function (ms) {
                        if (ms === Infinity) { phase(1); return; }
                        var k = Math.floor(ms / 2600) % 2;
                        if (k !== last) { last = k; phase(k); }
                    });
                }
            }
        ]
    });
})();
