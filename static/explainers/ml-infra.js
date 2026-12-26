/* ML infrastructure for research, in three steps:
   1 standalone workstations, jobs launched by hand → 2 a central queue with agents on each machine
   → 3 every run tracked in one place, where LLM agents can read it.
   The job timelines are illustrative, not measured data. */
(function () {
    "use strict";

    var M = 4, TX0 = 250, TX1 = 760, LANE0 = 60, LANE_H = 52;
    var tx = d3.scaleLinear().domain([0, 48]).range([TX0, TX1]);
    var NIGHTS = [[0, 8], [19, 32], [43, 48]];

    function rng(seed) {
        return function () {
            seed = seed + 0x6D2B79F5 | 0;
            var t = Math.imul(seed ^ seed >>> 15, 1 | seed);
            t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
            return ((t ^ t >>> 14) >>> 0) / 4294967296;
        };
    }
    // By hand: a couple of runs per machine during working hours.
    function manualJobs() {
        var r = rng(3), jobs = [];
        for (var m = 0; m < M; m++) [9, 33].forEach(function (day) {
            var t = day + r() * 2;
            for (var k = 0; k < 2; k++) {
                var len = 0.8 + r() * 1.6;
                if (r() < 0.8) jobs.push({ m: m, a: t, b: t + len });
                t += len + 1.5 + r() * 2.5;
            }
        });
        return jobs;
    }
    // Queued: agents pull the next job as soon as a GPU is free, day and night.
    function queuedJobs() {
        var r = rng(5), jobs = [];
        for (var m = 0; m < M; m++) {
            var t = 0.3 + r();
            while (t < 48) { var len = 1.5 + r() * 3; jobs.push({ m: m, a: t, b: Math.min(48, t + len) }); t += len + 0.15; }
        }
        return jobs;
    }

    function lanes(ctx, L) {
        var c = ctx.colors;
        NIGHTS.forEach(function (n) {
            L.append("rect").attr("x", tx(n[0])).attr("width", tx(n[1]) - tx(n[0]))
                .attr("y", LANE0 - 8).attr("height", M * LANE_H).attr("fill", c.hairline).attr("fill-opacity", 0.45);
        });
        for (var m = 0; m < M; m++) {
            var y = LANE0 + m * LANE_H;
            L.append("rect").attr("x", 150).attr("y", y).attr("width", 74).attr("height", 30).attr("rx", 5)
                .attr("fill", c.canvas).attr("stroke", c.hairline);
            ctx.label(L, 187, y + 20, "GPU " + (m + 1)).attr("fill", c.ink);
            L.append("line").attr("x1", TX0).attr("x2", TX1).attr("y1", y + 15).attr("y2", y + 15).attr("stroke", c.hairline);
        }
        ctx.label(L, tx(4), LANE0 + M * LANE_H + 14, "night");
        ctx.label(L, tx(13.5), LANE0 + M * LANE_H + 14, "day 1");
        ctx.label(L, tx(37.5), LANE0 + M * LANE_H + 14, "day 2");
    }
    function drawJobs(ctx, L, jobs, fill) {
        var bars = L.append("g").selectAll("rect").data(jobs).join("rect")
            .attr("x", function (j) { return tx(j.a); }).attr("y", function (j) { return LANE0 + j.m * LANE_H + 3; })
            .attr("height", 24).attr("rx", 3).attr("fill", fill);
        var head = L.append("line").attr("y1", LANE0 - 10).attr("y2", LANE0 + M * LANE_H - 6)
            .attr("stroke", ctx.colors.ink).attr("stroke-width", 1);
        return function (t) {
            bars.attr("width", function (j) { return Math.max(0, tx(Math.min(j.b, t)) - tx(j.a)); });
            head.attr("x1", tx(t)).attr("x2", tx(t));
        };
    }
    var SWEEP = 11000;
    function sweep(ctx, draw) {
        ctx.loop(function (ms) { draw(ms === Infinity ? 48 : Math.min(48, (ms % (SWEEP + 1500)) / SWEEP * 48)); });
    }

    Explainer.register("ml-infra", {
        steps: [
            {
                label: "Before",
                caption: "Our team trained on several standalone single-GPU workstations. Each run was started by hand on a specific machine, so GPUs sat idle at night, over weekends, and whenever their owner was busy with something else.",
                enter: function (ctx) {
                    var L = ctx.layer(), c = ctx.colors;
                    lanes(ctx, L);
                    L.append("circle").attr("cx", 70).attr("cy", LANE0 + 1.5 * LANE_H + 15).attr("r", 16)
                        .attr("fill", c.canvas).attr("stroke", c.muted);
                    ctx.label(L, 70, LANE0 + 1.5 * LANE_H + 52, "by hand");
                    for (var m = 0; m < M; m++) {
                        L.append("line").attr("x1", 88).attr("y1", LANE0 + 1.5 * LANE_H + 15)
                            .attr("x2", 148).attr("y2", LANE0 + m * LANE_H + 15)
                            .attr("stroke", c.hairline).attr("stroke-dasharray", "3 3");
                    }
                    sweep(ctx, drawJobs(ctx, L, manualJobs(), c.muted));
                }
            },
            {
                label: "Job queue",
                caption: "I built a queue-based training system: experiments go to a central server, and a small agent on each workstation pulls the next job as soon as its GPU is free. Machines stay busy around the clock, and team GPU utilization rose by more than 6×.",
                enter: function (ctx) {
                    var L = ctx.layer(), c = ctx.colors;
                    lanes(ctx, L);
                    var qy = LANE0 + 1.5 * LANE_H - 20;
                    L.append("rect").attr("x", 30).attr("y", qy).attr("width", 80).attr("height", 70).attr("rx", 6)
                        .attr("fill", c.canvas).attr("stroke", c.accent).attr("stroke-width", 1.5);
                    for (var k = 0; k < 4; k++) {
                        L.append("rect").attr("x", 42).attr("y", qy + 10 + k * 13).attr("width", 56).attr("height", 9)
                            .attr("rx", 2).attr("fill", c.accent).attr("fill-opacity", 0.25 + 0.15 * k);
                    }
                    ctx.label(L, 70, qy + 92, "queue");
                    for (var m = 0; m < M; m++) {
                        L.append("line").attr("x1", 110).attr("y1", qy + 35)
                            .attr("x2", 148).attr("y2", LANE0 + m * LANE_H + 15).attr("stroke", c.accent).attr("stroke-opacity", 0.5);
                    }
                    sweep(ctx, drawJobs(ctx, L, queuedJobs(), c.accent));
                }
            },
            {
                label: "Tracked runs",
                caption: "Every run then logs to one MLflow server, and training requests are standardized: a GitHub issue template plus continuous integration (CI) generate each run's configuration, so nobody types it by hand. With all experiments in one queryable place, large language model (LLM) agents can compare runs and report results on their own. Agents work freely only when the infrastructure around them is solid.",
                enter: function (ctx) {
                    var L = ctx.layer(), c = ctx.colors;
                    var steps = ["issue", "config", "queue", "GPUs", "MLflow", "AI agent"];
                    // Wide: one row. Narrow: a two-row snake with bigger boxes, so the labels
                    // (enlarged on small screens) fit inside them.
                    var narrow = ctx.labelSize > 20, BW, BH, P;
                    if (narrow) {
                        BW = 230; BH = 66;
                        P = [[140, 50], [400, 50], [660, 50], [660, 160], [400, 160], [140, 160]];
                    } else {
                        BW = 88; BH = 46;
                        P = steps.map(function (_, i) { return [75 + i * 130, 110]; });
                    }
                    var below = BH / 2 + 16, dotR = narrow ? 10 : 6, cell = narrow ? 24 : 12;
                    L.append("path").attr("d", d3.line()(P)).attr("fill", "none").attr("stroke", c.hairline).attr("stroke-width", 2);
                    var runs = L.append("g");   // under the boxes: runs show only between stages
                    steps.forEach(function (s, i) {
                        var hub = i === 4;
                        L.append("rect").attr("x", P[i][0] - BW / 2).attr("y", P[i][1] - BH / 2).attr("width", BW).attr("height", BH).attr("rx", 8)
                            .attr("fill", c.canvas).attr("stroke", hub ? c.accent : c.hairline).attr("stroke-width", hub ? 1.8 : 1);
                        ctx.label(L, P[i][0], P[i][1] + ctx.labelSize * 0.35, s).attr("fill", c.ink);
                    });
                    // Runs collected in MLflow
                    var grid = L.append("g"), cells = d3.range(24);
                    grid.selectAll("rect").data(cells).join("rect")
                        .attr("x", function (k) { return P[4][0] - 4 * cell + (k % 8) * cell; })
                        .attr("y", function (k) { return P[4][1] + below + Math.floor(k / 8) * cell; })
                        .attr("width", cell - 3).attr("height", cell - 3).attr("rx", 2).attr("fill", c.surface).attr("stroke", c.hairline);
                    if (!narrow) ctx.label(L, P[4][0], P[4][1] + below + 60, "every run");
                    // The agent's report: a learning-curve comparison
                    var pw = narrow ? 200 : 100, ph = narrow ? 76 : 50, px = P[5][0] - pw / 2, py = P[5][1] + below;
                    L.append("rect").attr("x", px).attr("y", py).attr("width", pw).attr("height", ph).attr("rx", 4)
                        .attr("fill", c.canvas).attr("stroke", c.hairline);
                    // Two learning curves: the agent compares runs.
                    var curve = function (k) {
                        return d3.line()(d3.range(0, 1.001, 0.05).map(function (u) {
                            var acc = 1 - Math.exp(-u * (2 + k * 2.5));
                            return [px + 6 + u * (pw - 12), py + ph - 8 - (ph - 16) * 0.92 * acc];
                        }));
                    };
                    var report = L.append("g").attr("opacity", 0);
                    report.append("path").attr("d", curve(0)).attr("fill", "none").attr("stroke", c.muted).attr("stroke-width", 1.5);
                    report.append("path").attr("d", curve(1)).attr("fill", "none").attr("stroke", c.accent).attr("stroke-width", 1.8);
                    if (!narrow) ctx.label(L, P[5][0], P[5][1] + below + 68, "report");

                    var filled = 0, lastSpawn = -1;
                    function spawn() {
                        var dot = runs.append("circle").attr("r", dotR).attr("cx", P[0][0]).attr("cy", P[0][1]).attr("fill", c.accent);
                        var tr = dot;
                        for (var i = 1; i <= 4; i++) tr = tr.transition().duration(ctx.dur(450)).ease(d3.easeLinear).attr("cx", P[i][0]).attr("cy", P[i][1]);
                        tr.on("end", function () {
                            dot.remove();
                            grid.selectAll("rect").filter(function (k) { return k === filled % 24; })
                                .attr("fill", c.accent).attr("stroke", c.accent);
                            filled++;
                            if (filled === 6) report.transition().duration(ctx.dur(600)).attr("opacity", 1);
                            if (filled % 24 === 0) {
                                grid.selectAll("rect").transition().delay(ctx.dur(400)).attr("fill", c.surface).attr("stroke", c.hairline);
                            }
                        });
                    }
                    ctx.loop(function (ms) {
                        if (ms === Infinity) {
                            grid.selectAll("rect").attr("fill", c.accent).attr("stroke", c.accent);
                            report.attr("opacity", 1); return;
                        }
                        var k = Math.floor(ms / 650);
                        if (k !== lastSpawn) { lastSpawn = k; spawn(); }
                    });
                }
            }
        ]
    });
})();
