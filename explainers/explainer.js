/* Step-by-step explainer runtime.
   Each explainer script calls Explainer.register(id, { setup, steps }).
   A step is { label, caption, enter(ctx) }. The figure starts on step 1, paused
   until it scrolls into view; buttons (and arrow keys) move between steps.
   Colors come from CSS custom properties so the figure follows the site theme. */
(function () {
    "use strict";

    var W = 800, H = 320;

    // Colormaps built from the site palette. "heat" is sequential with monotonic
    // lightness (dark navy → indigo → ruby → warm white); "div" is diverging
    // around the page surface (indigo ← surface → ruby).
    var CMAPS = {
        heat: ["#0d253d", "#28207a", "#533afd", "#a92aa4", "#ea2261", "#ff8f5e", "#ffe6b8"],
        div: ["#1c1e54", "#533afd", "#b9b9f9", "#f6f9fc", "#ffb3c7", "#ea2261", "#6e0d2f"]
    };
    var LUTS = {};
    function lut(name) {
        if (!LUTS[name]) {
            var f = d3.piecewise(d3.interpolateLab, CMAPS[name]);
            LUTS[name] = d3.range(256).map(function (i) { return d3.rgb(f(i / 255)); });
        }
        return LUTS[name];
    }
    var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    function cssVar(el, name, fallback) {
        var v = getComputedStyle(el).getPropertyValue(name).trim();
        return v || fallback;
    }

    function register(id, def) {
        document.querySelectorAll('[data-explainer="' + id + '"]').forEach(function (fig) {
            mount(fig, def);
        });
    }

    function mount(fig, def) {
        var stage = fig.querySelector(".explainer__stage");
        var caption = fig.querySelector(".explainer__caption");
        var nav = fig.querySelector(".explainer__steps");

        var svg = d3.select(stage).append("svg")
            .attr("viewBox", "0 0 " + W + " " + H)
            .attr("preserveAspectRatio", "xMidYMid meet");

        var colors = {
            ink: cssVar(fig, "--color-ink", "#1d1d1f"),
            muted: cssVar(fig, "--color-ink-muted-48", "#7a7a7a"),
            hairline: cssVar(fig, "--color-hairline", "#e0e0e0"),
            surface: cssVar(fig, "--color-canvas-parchment", "#f5f5f7"),
            canvas: cssVar(fig, "--color-canvas", "#ffffff"),
            accent: cssVar(fig, "--color-primary", "#0066cc"),
            field: cssVar(fig, "--color-field-hot", "#e8590c")
        };

        var timers = [];
        var visible = false;
        var current = -1;

        var ctx = {
            svg: svg, W: W, H: H, colors: colors, reduceMotion: reduceMotion,
            // On narrow screens the 800-unit viewBox shrinks; enlarge labels to stay readable.
            labelSize: stage.clientWidth < 560 ? 26 : 15,
            dur: function (ms) { return reduceMotion ? 0 : ms; },
            // Run fn(elapsedMs) every frame while this step is active and on screen.
            // A fresh, fading-in drawing layer for a step (removes the previous one).
            layer: function () {
                svg.selectAll("g.layer").interrupt().remove();
                d3.select(stage).selectAll("canvas").remove();
                return svg.append("g").attr("class", "layer").attr("opacity", 0)
                    .call(function (g) { g.transition().duration(ctx.dur(400)).attr("opacity", 1); });
            },
            label: function (parent, x, y, text, anchor) {
                return parent.append("text").attr("x", x).attr("y", y).text(text)
                    .attr("text-anchor", anchor || "middle").attr("fill", colors.muted)
                    .attr("font-size", ctx.labelSize).attr("font-family", "inherit");
            },
            // Colormap lookups as CSS colors: heat(v) for v in [0, 1], diverging(v) for v in [-1, 1].
            heat: function (v) {
                var c = lut("heat")[Math.max(0, Math.min(255, Math.round(v * 255)))];
                return c.formatHex();
            },
            diverging: function (v) {
                var c = lut("div")[Math.max(0, Math.min(255, Math.round((v + 1) * 127.5)))];
                return c.formatHex();
            },
            cmapStops: function (name) { return CMAPS[name]; },
            // Small uppercase panel title.
            title: function (parent, x, y, text, anchor) {
                return parent.append("text").attr("x", x).attr("y", y).text(text.toUpperCase())
                    .attr("text-anchor", anchor || "start").attr("fill", colors.muted)
                    .attr("font-size", ctx.labelSize * 0.78).attr("font-weight", 600)
                    .attr("letter-spacing", "0.08em").attr("font-family", "inherit");
            },
            // A scalar field drawn on a HiDPI canvas laid over the SVG at viewBox
            // coordinates (x, y, w, h). Values live on an nx × ny grid and are
            // upscaled with bilinear filtering; optional isolines are drawn at full
            // resolution. draw(values, { contours, overlay }) — values in [0, 1] for
            // "heat", [-1, 1] for "div". overlay(g, sx, sy, dpr) draws in canvas pixels
            // (sx, sy = pixels per grid cell).
            field: function (x, y, w, h, o) {
                o = o || {};
                var nx = o.nx, ny = o.ny, name = o.cmap || "heat", table = lut(name), div = name === "div";
                var off = document.createElement("canvas"); off.width = nx; off.height = ny;
                var og = off.getContext("2d"), img = og.createImageData(nx, ny);
                var dpr = Math.min(2, window.devicePixelRatio || 1), scale = stage.clientWidth / W;
                var cw = Math.max(2, Math.round(w * scale * dpr)), ch = Math.max(2, Math.round(h * scale * dpr));
                var cv = document.createElement("canvas");
                cv.width = cw; cv.height = ch; cv.className = "explainer__canvas";
                cv.style.left = (x / W * 100) + "%"; cv.style.top = (y / H * 100) + "%";
                cv.style.width = (w / W * 100) + "%"; cv.style.height = (h / H * 100) + "%";
                cv.style.borderRadius = ((o.radius == null ? 6 : o.radius) * scale) + "px";
                if (o.delay) cv.style.animationDelay = o.delay + "ms";
                stage.appendChild(cv);
                var g = cv.getContext("2d"), sx = cw / nx, sy = ch / ny;
                var proj = d3.geoTransform({ point: function (px, py) { this.stream.point(px * sx, py * sy); } });
                var path = d3.geoPath(proj, g);
                return {
                    el: cv, nx: nx, ny: ny,
                    at: function (i, j) { return [x + (i + 0.5) * w / nx, y + (j + 0.5) * h / ny]; },
                    draw: function (vals, opt) {
                        opt = opt || {};
                        var d = img.data;
                        for (var k = 0, n = nx * ny; k < n; k++) {
                            var v = vals[k], idx = div ? (v + 1) * 127.5 : v * 255;
                            var c = table[idx < 0 ? 0 : idx > 255 ? 255 : Math.round(idx)];
                            d[4 * k] = c.r; d[4 * k + 1] = c.g; d[4 * k + 2] = c.b; d[4 * k + 3] = 255;
                        }
                        og.putImageData(img, 0, 0);
                        g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
                        g.clearRect(0, 0, cw, ch);
                        // drawImage maps pixel centers to cell centers: shift by half a cell
                        g.drawImage(off, 0, 0, nx, ny, 0, 0, cw, ch);
                        if (opt.contours) {
                            var cs = d3.contours().size([nx, ny]).thresholds(opt.contours)(vals);
                            g.save(); g.translate(sx / 2, sy / 2);
                            g.lineWidth = (opt.lineWidth || 0.9) * dpr;
                            g.strokeStyle = opt.contourColor || "rgba(255,255,255,0.38)";
                            cs.forEach(function (c) { g.beginPath(); path(c); g.stroke(); });
                            g.restore();
                        }
                        if (opt.overlay) opt.overlay(g, sx, sy, dpr);
                    }
                };
            },
            loop: function (fn) {
                var t = { fn: fn, timer: null, elapsed: 0 };
                timers.push(t);
                if (reduceMotion) { fn(Infinity); return; }
                if (visible) start(t);
            }
        };

        function start(t) {
            var base = t.elapsed;
            t.timer = d3.timer(function (e) { t.elapsed = base + e; t.fn(t.elapsed); });
        }
        function stopAll() { timers.forEach(function (t) { if (t.timer) t.timer.stop(); }); timers = []; }

        if (def.setup) def.setup(ctx);

        var buttons = def.steps.map(function (s, i) {
            var b = document.createElement("button");
            b.type = "button";
            b.className = "explainer__step";
            b.innerHTML = '<span class="explainer__num">' + (i + 1) + "</span>" + s.label;
            b.addEventListener("click", function () { go(i); });
            nav.appendChild(b);
            return b;
        });

        function go(i) {
            if (i < 0 || i >= def.steps.length || i === current) return;
            current = i;
            stopAll();
            buttons.forEach(function (b, j) {
                b.classList.toggle("is-active", j === i);
                b.setAttribute("aria-current", j === i ? "step" : "false");
            });
            caption.textContent = def.steps[i].caption;
            def.steps[i].enter(ctx);
        }

        fig.tabIndex = 0;
        fig.addEventListener("keydown", function (e) {
            if (e.key === "ArrowRight") { go(current + 1); e.preventDefault(); }
            if (e.key === "ArrowLeft") { go(current - 1); e.preventDefault(); }
        });

        new IntersectionObserver(function (entries) {
            visible = entries[0].isIntersecting;
            timers.forEach(function (t) {
                if (visible && !t.timer && !reduceMotion) start(t);
                if (!visible && t.timer) { t.timer.stop(); t.timer = null; }
            });
        }, { threshold: 0.2 }).observe(fig);

        go(0);
    }

    window.Explainer = { register: register };
})();
