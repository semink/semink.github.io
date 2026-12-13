/* Traffic forecasting on a freeway sensor network, in three steps:
   1 sensors and daily patterns → 2 forecasting the next hours → 3 two resolutions (regions + sensors).
   The data are synthetic: rush-hour congestion forms near downtown and spreads outward. */
(function () {
    "use strict";

    // ---- A metropolitan freeway network: an orbital ring around downtown and six
    // radial freeways. Map panel: x 16–410, y 18–302; downtown at C.
    var C = [213, 160], RING = [92, 72], INNER = [32, 25];
    var RADIALS = [   // angle (deg, 0 = east, clockwise), outer radius, bend, congestion strength
        [-158, 196, 10, 1.0], [-95, 140, -8, 0.8], [-28, 200, 12, 1.1],
        [32, 198, -10, 0.9], [96, 140, 8, 0.7], [152, 196, -12, 0.85]
    ];
    var sensors = [], roads = [], HIGHLIGHT;
    function polar(deg, rx, ry) { var a = deg * Math.PI / 180; return [C[0] + rx * Math.cos(a), C[1] + ry * Math.sin(a)]; }

    // ---- Synthetic speed field (km/h). d: distance from downtown, 0 (center) … 1 (edge).
    // Morning and evening rush form near downtown and spread outward along the radials;
    // on the ring, congestion builds at the interchanges.
    function rush(t, delay, amp) {
        var v = 0;
        [8, 17.5, 32, 41.5].forEach(function (tc) { var z = (t - tc - delay) / 0.9; v += amp * Math.exp(-z * z); });
        return v;
    }
    function speed(sen, t, clean) {
        var dip = rush(t, sen.d * 2.0, sen.amp) * Math.max(0, 1.25 - 0.75 * sen.d);
        var noise = clean ? 0 : 2 * Math.sin(t * 2.3 + sen.phase * 13) + 1.2 * Math.sin(t * 4.1 + sen.phase * 5);
        return 105 - 80 * Math.min(1, dip) + noise;
    }
    // Region identity colors for the two-resolution view.
    var REGION_COLORS = ["#533afd", "#ea2261", "#f0a020", "#1a9e84"];
    // Speed colors: free flow (cool indigo) → slowing (amber) → congested (ruby).
    var speedRamp = d3.piecewise(d3.interpolateLab, ["#8f7dfe", "#ffb36b", "#ea2261"]);
    function color(v) { return speedRamp(Math.max(0, Math.min(1, (100 - v) / 65))); }

    function placeSensors(ctx) {
        var curve = d3.line().curve(d3.curveCatmullRom);
        function addRoad(pts, closed, n, info) {
            var gen = closed ? d3.line().curve(d3.curveCatmullRomClosed) : curve;
            var p = ctx.svg.append("path").attr("d", gen(pts)), node = p.node(), len = node.getTotalLength();
            var list = [];
            for (var k = 0; k < n; k++) {
                var u = closed ? k / n : k / (n - 1), pt = node.getPointAtLength(u * len);
                var sen = info(pt, u);
                sen.x = pt.x; sen.y = pt.y; sen.phase = sensors.length * 0.37;
                sensors.push(sen); list.push(sen);
            }
            var pairs = d3.range(closed ? n : n - 1);
            var segs = pairs.map(function (k) {
                var a = (closed ? k / n : k / (n - 1)) * len, b = (closed ? (k + 1) / n : (k + 1) / (n - 1)) * len, sp = [];
                for (var q = 0; q <= 8; q++) { var r = node.getPointAtLength(Math.min(len, a + (b - a) * q / 8)); sp.push([r.x, r.y]); }
                return { a: list[k], b: list[(k + 1) % n], d: d3.line()(sp), offset: 0 };
            });
            roads.push({ d: gen(pts), segs: segs, ring: closed });
            p.remove();
        }
        // radials run inbound: from the edge toward downtown
        RADIALS.forEach(function (r, i) {
            var a = r[0], outer = polar(a, r[1] * 1.12, r[1] * 0.78), inner = polar(a, INNER[0], INNER[1]);   // ends on the inner loop
            var mid = polar(a + r[2], r[1] * 0.62, r[1] * 0.45);
            addRoad([outer, mid, inner], false, 8, function (pt, u) {
                return { road: i, d: 1 - u, amp: r[3], region: sector(a) };
            });
        });
        addRoad(d3.range(0, 360, 30).map(function (a) { return polar(a, RING[0], RING[1]); }), true, 16, function (pt) {
            var ang = Math.atan2((pt.y - C[1]) / RING[1], (pt.x - C[0]) / RING[0]) * 180 / Math.PI;
            var near = d3.min(RADIALS, function (r) { var dd = Math.abs(((ang - r[0]) % 360 + 540) % 360 - 180); return dd; });
            return { road: "ring", d: 0.45, amp: 0.9 * Math.exp(-near * near / 500), region: sector(ang) };
        });
        // downtown inner loop: every radial terminates on it
        addRoad(d3.range(0, 360, 30).map(function (a) { return polar(a, INNER[0], INNER[1]); }), true, 8, function (pt) {
            var ang = Math.atan2((pt.y - C[1]) / INNER[1], (pt.x - C[0]) / INNER[0]) * 180 / Math.PI;
            return { road: "inner", d: 0.05, amp: 0.95, region: sector(ang) };
        });
        HIGHLIGHT = sensors.filter(function (s) { return s.road === 2; })[3];
    }
    function sector(deg) { var a = ((deg % 360) + 360) % 360; return a < 90 ? 0 : a < 180 ? 1 : a < 270 ? 2 : 3; }

    // ---- Map
    function drawMap(ctx, L, opts) {
        opts = opts || {};
        var c = ctx.colors, clipId = "tr-clip-" + Math.random().toString(36).slice(2, 7);
        L.append("clipPath").attr("id", clipId).append("rect").attr("x", 16).attr("y", 18).attr("width", 394).attr("height", 284).attr("rx", 8);
        L.append("rect").attr("x", 16).attr("y", 18).attr("width", 394).attr("height", 284).attr("rx", 8)
            .attr("fill", c.surface).attr("stroke", c.hairline);
        var base = L.append("g").attr("clip-path", "url(#" + clipId + ")");
        // local street grid and downtown, for context only
        var grid = base.append("g").attr("stroke", c.hairline).attr("stroke-width", 1).attr("opacity", 0.7);
        d3.range(16, 411, 22).forEach(function (x) { grid.append("line").attr("x1", x).attr("x2", x).attr("y1", 18).attr("y2", 302); });
        d3.range(18, 303, 22).forEach(function (y) { grid.append("line").attr("y1", y).attr("y2", y).attr("x1", 16).attr("x2", 410); });
        base.append("ellipse").attr("cx", C[0]).attr("cy", C[1]).attr("rx", INNER[0] + 14).attr("ry", INNER[1] + 12)
            .attr("fill", c.hairline).attr("opacity", 0.8);
        roads.forEach(function (rd) {
            base.append("path").attr("d", rd.d).attr("fill", "none").attr("stroke", c.hairline).attr("stroke-width", 16).attr("stroke-linecap", "round");
        });
        roads.forEach(function (rd) {
            base.append("path").attr("d", rd.d).attr("fill", "none").attr("stroke", c.canvas).attr("stroke-width", 12).attr("stroke-linecap", "round");
        });
        var segs = roads.reduce(function (a, rd) { return a.concat(rd.segs); }, []);
        var under = base.append("g");   // slot for region blobs (step 3)
        var traffic = base.append("g").selectAll("path").data(segs).join("path").attr("d", function (s) { return s.d; })
            .attr("fill", "none").attr("stroke-width", 6).attr("stroke-linecap", "round");
        var flow = base.append("g").selectAll("path").data(segs).join("path").attr("d", function (s) { return s.d; })
            .attr("fill", "none").attr("stroke", "#ffffff").attr("stroke-opacity", 0.85).attr("stroke-width", 1.8)
            .attr("stroke-dasharray", "1.5 10").attr("stroke-linecap", "round");
        var dots = base.append("g").selectAll("circle").data(sensors).join("circle")
            .attr("cx", function (s) { return s.x; }).attr("cy", function (s) { return s.y; })
            .attr("r", 3.2).attr("fill", c.canvas).attr("stroke", c.ink).attr("stroke-width", 1);
        L.append("circle").attr("cx", HIGHLIGHT.x).attr("cy", HIGHLIGHT.y).attr("r", 11)
            .attr("fill", "none").attr("stroke", c.ink).attr("stroke-width", 1.6);
        if (!opts.noLegend) legend(ctx, L);
        var lastMs = null;
        return {
            under: under, dots: dots, traffic: traffic, flow: flow,
            paint: function (t, ms) {
                var dt = lastMs == null || ms == null ? 0 : Math.min(60, ms - lastMs);
                lastMs = ms;
                traffic.attr("stroke", function (s) { return color((speed(s.a, t) + speed(s.b, t)) / 2); });
                // dashes move with the local speed: congested segments crawl
                flow.attr("stroke-dashoffset", function (s) {
                    s.offset -= dt * 0.0004 * (speed(s.a, t) + speed(s.b, t)) / 2;
                    return s.offset;
                });
            }
        };
    }
    function legend(ctx, L) {
        if (ctx.labelSize > 20) return;
        var id = "tr-leg-" + Math.random().toString(36).slice(2, 7), x = 28, y = 288, w = 132;
        L.append("rect").attr("x", x - 8).attr("y", y - 20).attr("width", w + 16).attr("height", 34).attr("rx", 5)
            .attr("fill", ctx.colors.canvas).attr("opacity", 0.92);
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
                caption: "Loop detectors across a city's freeway network report speed every few minutes. Each sensor follows a strong daily pattern: at rush hour, congestion forms near downtown and at the ring-road interchanges, then spreads outward along the freeways, sensor by sensor.",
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
                    var regions = [0, 1, 2, 3].map(function (r) {
                        return { r: r, members: sensors.filter(function (s) { return s.region === r; }) };
                    });
                    var map = drawMap(ctx, L, { noLegend: true });
                    var T0 = 8.6;
                    // each region: its freeway segments, drawn as one thick soft band
                    var segs = roads.reduce(function (acc, rd) { return acc.concat(rd.segs); }, []);
                    var blobs = map.under.selectAll("path").data(regions).join("path")
                        .attr("d", function (g) {
                            return segs.filter(function (sg) { return sg.a.region === g.r && sg.b.region === g.r; })
                                .map(function (sg) { return sg.d; }).join("");
                        })
                        .attr("fill", "none").attr("stroke-width", 26).attr("stroke-linecap", "round").attr("stroke-linejoin", "round")
                        .attr("stroke", function (g) { return REGION_COLORS[g.r]; })
                        .attr("opacity", 0.5);
                    map.paint(T0, null);
                    var tagMap = ctx.title(L, 28, 292, "");

                    axes(ctx, L);
                    var reg = regions[HIGHLIGHT.region];
                    function regional(t) { return d3.mean(reg.members, function (s) { return speed(s, t, true); }); }
                    L.append("path").attr("d", series(regional, 0, 48)).attr("fill", "none")
                        .attr("stroke", REGION_COLORS[HIGHLIGHT.region]).attr("stroke-width", 7).attr("stroke-opacity", 0.28).attr("stroke-linecap", "round");
                    var fine = L.append("path").attr("d", series(function (t) { return speed(HIGHLIGHT, t); }, 0, 48))
                        .attr("fill", "none").attr("stroke", c.ink).attr("stroke-width", 1.5);
                    var last = -1;
                    function phase(k) {
                        [map.traffic, map.flow, map.dots, fine].forEach(function (sel) { sel.transition().duration(ctx.dur(600)).attr("opacity", k ? 1 : 0); });
                        blobs.transition().duration(ctx.dur(600)).attr("opacity", k ? 0.22 : 0.55);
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
