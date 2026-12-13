/* Traffic forecasting on a freeway sensor network, in three steps:
   1 sensors and daily patterns → 2 forecasting the next hours → 3 two resolutions (regions + sensors).
   The data are synthetic: rush-hour congestion forms at a bottleneck and spreads upstream. */
(function () {
    "use strict";

    var MAIN = [[46, 268], [130, 228], [214, 182], [292, 118], [384, 62]];
    var BRANCH = [[196, 194], [270, 232], [384, 262]];
    var sensors = [], roads = [], HIGHLIGHT;

    // ---- Synthetic speed field (km/h). s: position along the road, 0 = upstream.
    function rush(t, delay, amp) {
        var d = 0;
        [8, 17.5, 32, 41.5].forEach(function (tc) { var z = (t - tc - delay) / 0.9; d += amp * Math.exp(-z * z); });
        return d;
    }
    function speed(sen, t, clean) {
        var up = Math.max(0, sen.bottleneck - sen.s);
        var dip = rush(t, up * 2.2, sen.amp) * Math.exp(-up * 1.4);
        var noise = clean ? 0 : 2 * Math.sin(t * 2.3 + sen.s * 13) + 1.2 * Math.sin(t * 4.1 + sen.s * 5);
        return 105 - 78 * Math.min(1, dip) + noise;
    }
    // Speed colors: free flow (cool indigo) → slowing (amber) → congested (ruby).
    var speedRamp = d3.piecewise(d3.interpolateLab, ["#8f7dfe", "#ffb36b", "#ea2261"]);
    function color(v) { return speedRamp(Math.max(0, Math.min(1, (100 - v) / 65))); }

    function placeSensors(ctx) {
        var line = d3.line().curve(d3.curveCatmullRom);
        function road(pts, n, opts) {
            var p = ctx.svg.append("path").attr("d", line(pts)), node = p.node(), len = node.getTotalLength();
            var list = [];
            for (var k = 0; k < n; k++) {
                var s = k / (n - 1), pt = node.getPointAtLength(s * len);
                var sen = Object.assign({ x: pt.x, y: pt.y, s: s }, opts);
                sensors.push(sen); list.push(sen);
            }
            // segments between consecutive sensors, as sampled sub-paths
            var segs = d3.range(n - 1).map(function (k) {
                var a = k / (n - 1) * len, b = (k + 1) / (n - 1) * len, pts2 = [];
                for (var u = 0; u <= 8; u++) { var q = node.getPointAtLength(a + (b - a) * u / 8); pts2.push([q.x, q.y]); }
                return { a: list[k], b: list[k + 1], d: d3.line()(pts2), offset: 0 };
            });
            roads.push({ pts: pts, segs: segs });
            p.remove();
        }
        road(MAIN, 16, { road: "main", bottleneck: 0.92, amp: 1.0, region: 0 });
        road(BRANCH, 7, { road: "branch", bottleneck: 1.0, amp: 0.6, region: 2 });
        sensors.forEach(function (s) { if (s.road === "main" && s.s > 0.5) s.region = 1; });
        HIGHLIGHT = sensors[9];
    }

    // ---- Map
    function drawMap(ctx, L, opts) {
        opts = opts || {};
        var c = ctx.colors, line = d3.line().curve(d3.curveCatmullRom);
        L.append("rect").attr("x", 16).attr("y", 18).attr("width", 394).attr("height", 284).attr("rx", 8)
            .attr("fill", c.surface).attr("stroke", c.hairline);
        // faint city blocks for context
        var r = d3.randomLcg(3);
        L.append("g").selectAll("rect").data(d3.range(26)).join("rect")
            .attr("x", function () { return 30 + r() * 340; }).attr("y", function () { return 30 + r() * 250; })
            .attr("width", function () { return 14 + r() * 26; }).attr("height", function () { return 10 + r() * 20; })
            .attr("rx", 2).attr("fill", c.hairline).attr("opacity", 0.55);
        roads.forEach(function (rd) {
            L.append("path").attr("d", line(rd.pts)).attr("fill", "none").attr("stroke", c.hairline).attr("stroke-width", 19).attr("stroke-linecap", "round");
            L.append("path").attr("d", line(rd.pts)).attr("fill", "none").attr("stroke", c.canvas).attr("stroke-width", 15).attr("stroke-linecap", "round");
        });
        var segs = roads.reduce(function (a, rd) { return a.concat(rd.segs); }, []);
        var traffic = L.append("g").selectAll("path").data(segs).join("path").attr("d", function (s) { return s.d; })
            .attr("fill", "none").attr("stroke-width", 7).attr("stroke-linecap", "round");
        var flow = L.append("g").selectAll("path").data(segs).join("path").attr("d", function (s) { return s.d; })
            .attr("fill", "none").attr("stroke", "#ffffff").attr("stroke-opacity", 0.85).attr("stroke-width", 2)
            .attr("stroke-dasharray", "1.5 11").attr("stroke-linecap", "round");
        L.append("circle").attr("cx", HIGHLIGHT.x).attr("cy", HIGHLIGHT.y).attr("r", 12)
            .attr("fill", "none").attr("stroke", c.ink).attr("stroke-width", 1.6);
        var dots = L.append("g").selectAll("circle").data(sensors).join("circle")
            .attr("cx", function (s) { return s.x; }).attr("cy", function (s) { return s.y; })
            .attr("r", 3.6).attr("fill", c.canvas).attr("stroke", c.ink).attr("stroke-width", 1.1);
        if (!opts.noLegend) legend(ctx, L);
        var lastMs = null;
        return {
            dots: dots, traffic: traffic, flow: flow,
            paint: function (t, ms) {
                var dt = lastMs == null || ms == null ? 0 : Math.min(60, ms - lastMs);
                lastMs = ms;
                traffic.attr("stroke", function (s) { return color((speed(s.a, t) + speed(s.b, t)) / 2); });
                // dashes move with the local speed: congested segments crawl
                flow.attr("stroke-dashoffset", function (s) {
                    s.offset -= dt * 0.00045 * (speed(s.a, t) + speed(s.b, t)) / 2;
                    return s.offset;
                });
            }
        };
    }
    function legend(ctx, L) {
        if (ctx.labelSize > 20) return;
        var id = "tr-leg-" + Math.random().toString(36).slice(2, 7), x = 30, y = 286, w = 150;
        var g = L.append("defs").append("linearGradient").attr("id", id);
        [0, 0.5, 1].forEach(function (o) { g.append("stop").attr("offset", o).attr("stop-color", speedRamp(o)); });
        L.append("rect").attr("x", x).attr("y", y).attr("width", w).attr("height", 6).attr("rx", 3).attr("fill", "url(#" + id + ")");
        L.append("text").attr("x", x).attr("y", y - 6).text("free flow").attr("font-size", 11).attr("fill", ctx.colors.muted);
        L.append("text").attr("x", x + w).attr("y", y - 6).text("congested").attr("text-anchor", "end").attr("font-size", 11).attr("fill", ctx.colors.muted);
    }

    // ---- Chart of the circled sensor over two days
    var CX0 = 470, CX1 = 778, CY0 = 58, CY1 = 252;
    var tx = d3.scaleLinear().domain([0, 48]).range([CX0, CX1]);
    var vy = d3.scaleLinear().domain([15, 115]).range([CY1, CY0]);
    var T = d3.range(0, 48.01, 0.1);
    var NIGHTS = [[0, 6], [21, 30], [45, 48]];

    function axes(ctx, L) {
        var c = ctx.colors, narrow = ctx.labelSize > 20;
        NIGHTS.forEach(function (n) {
            L.append("rect").attr("x", tx(n[0])).attr("width", tx(n[1]) - tx(n[0])).attr("y", CY0).attr("height", CY1 - CY0)
                .attr("fill", c.surface);
        });
        [40, 80].forEach(function (v) {
            L.append("line").attr("x1", CX0).attr("x2", CX1).attr("y1", vy(v)).attr("y2", vy(v)).attr("stroke", c.hairline);
            if (!narrow) L.append("text").attr("x", CX0 - 6).attr("y", vy(v) + 4).text(v).attr("text-anchor", "end")
                .attr("font-size", 11).attr("fill", c.muted).attr("font-variant-numeric", "tabular-nums");
        });
        L.append("line").attr("x1", CX0).attr("x2", CX1).attr("y1", CY1).attr("y2", CY1).attr("stroke", c.muted);
        d3.range(0, 49, 6).forEach(function (h) {
            L.append("line").attr("x1", tx(h)).attr("x2", tx(h)).attr("y1", CY1).attr("y2", CY1 + (h % 24 ? 3 : 6)).attr("stroke", c.muted);
        });
        ctx.label(L, tx(12), CY1 + (narrow ? 34 : 22), "day 1");
        ctx.label(L, tx(36), CY1 + (narrow ? 34 : 22), "day 2");
        ctx.title(L, CX0, CY0 - 18, narrow ? "speed" : "speed at circled sensor · km/h");
    }
    function series(fn, t0, t1) {
        return d3.line().x(tx).y(function (t) { return vy(fn(t)); })(T.filter(function (t) { return t >= t0 && t <= t1; }));
    }
    function nowMarker(ctx, L) {
        var line = L.append("line").attr("y1", CY0).attr("y2", CY1).attr("stroke", ctx.colors.ink).attr("stroke-opacity", 0.5);
        var dot = L.append("circle").attr("r", 4.5).attr("fill", ctx.colors.ink).attr("stroke", ctx.colors.canvas).attr("stroke-width", 1.5);
        return function (t) {
            line.attr("x1", tx(t)).attr("x2", tx(t));
            dot.attr("cx", tx(t)).attr("cy", vy(speed(HIGHLIGHT, t)));
        };
    }

    var SWEEP = 15000;   // ms for the two days

    Explainer.register("traffic", {
        setup: placeSensors,
        steps: [
            {
                label: "Sensor network",
                caption: "Loop detectors along a freeway report speed every few minutes. Each sensor follows a strong daily pattern, and congestion that forms at a bottleneck spreads upstream, sensor by sensor.",
                enter: function (ctx) {
                    var L = ctx.layer(), c = ctx.colors, map = drawMap(ctx, L);
                    axes(ctx, L);
                    L.append("path").attr("d", series(function (t) { return speed(HIGHLIGHT, t); }, 0, 48))
                        .attr("fill", "none").attr("stroke", c.ink).attr("stroke-width", 1.5);
                    var now = nowMarker(ctx, L);
                    ctx.loop(function (ms) {
                        var t = ms === Infinity ? 8.6 : (ms % SWEEP) / SWEEP * 48;
                        map.paint(t, ms === Infinity ? null : ms); now(t);
                    });
                }
            },
            {
                label: "Forecasting",
                caption: "Forecasting predicts the next hours from the past. My Ph.D. models combined the daily periodicity with how congestion diffuses through the network, first as an analytic linear predictor, then with Bayesian updates.",
                enter: function (ctx) {
                    var L = ctx.layer(), c = ctx.colors, map = drawMap(ctx, L);
                    axes(ctx, L);
                    var past = L.append("path").attr("fill", "none").attr("stroke", c.ink).attr("stroke-width", 1.5);
                    var band = L.append("path").attr("fill", c.accent).attr("fill-opacity", 0.14);
                    var fut = L.append("path").attr("fill", "none").attr("stroke", c.accent).attr("stroke-width", 2.2).attr("stroke-dasharray", "5 4");
                    var now = nowMarker(ctx, L);
                    var tag = ctx.title(L, 0, CY0 + 14, "forecast").attr("fill", c.accent);
                    function draw(t, ms) {
                        map.paint(t, ms); now(t);
                        past.attr("d", series(function (u) { return speed(HIGHLIGHT, u); }, 0, t));
                        var Hh = Math.min(48, t + 4), win = T.filter(function (u) { return u >= t && u <= Hh; });
                        fut.attr("d", series(function (u) { return speed(HIGHLIGHT, u, true); }, t, Hh));
                        band.attr("d", d3.area().x(tx)
                            .y0(function (u) { return vy(speed(HIGHLIGHT, u, true) - 3 - 3.5 * (u - t)); })
                            .y1(function (u) { return vy(speed(HIGHLIGHT, u, true) + 3 + 3.5 * (u - t)); })(win));
                        tag.attr("x", Math.min(tx(t) + 8, CX1 - 70));
                    }
                    ctx.loop(function (ms) {
                        if (ms === Infinity) { draw(6.5, null); return; }
                        draw(2 + (ms % SWEEP) / SWEEP * 43, ms);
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
                    var map = drawMap(ctx, L, { noLegend: true });
                    var T0 = 8.6;
                    var blobs = L.insert("g", function () { return map.traffic.node().parentNode; }).selectAll("path").data(regions).join("path")
                        .attr("d", function (g) { return line(g.pts); }).attr("fill", "none")
                        .attr("stroke-width", 40).attr("stroke-linecap", "round").attr("stroke-opacity", 0.42)
                        .attr("stroke", function (g) { return color(d3.mean(g.members, function (s) { return speed(s, T0); })); });
                    map.paint(T0, null);
                    var tagMap = ctx.title(L, 30, 296 - 6, "");

                    axes(ctx, L);
                    var reg = regions[HIGHLIGHT.region];
                    function regional(t) { return d3.mean(reg.members, function (s) { return speed(s, t, true); }); }
                    L.append("path").attr("d", series(regional, 0, 48)).attr("fill", "none")
                        .attr("stroke", c.accent).attr("stroke-width", 7).attr("stroke-opacity", 0.28).attr("stroke-linecap", "round");
                    var fine = L.append("path").attr("d", series(function (t) { return speed(HIGHLIGHT, t); }, 0, 48))
                        .attr("fill", "none").attr("stroke", c.ink).attr("stroke-width", 1.5);
                    var last = -1;
                    function phase(k) {
                        [map.traffic, map.flow, map.dots, fine].forEach(function (sel) { sel.transition().duration(ctx.dur(600)).attr("opacity", k ? 1 : 0); });
                        blobs.transition().duration(ctx.dur(600)).attr("stroke-opacity", k ? 0.22 : 0.55);
                        tagMap.text(k ? "regions + sensors" : "coarse: regions");
                    }
                    ctx.loop(function (ms) {
                        if (ms === Infinity) { phase(1); return; }
                        var k = Math.floor(ms / 2800) % 2;
                        if (k !== last) { last = k; phase(k); }
                    });
                }
            }
        ]
    });
})();
