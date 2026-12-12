/* Step-by-step explainer runtime.
   Each explainer script calls Explainer.register(id, { setup, steps }).
   A step is { label, caption, enter(ctx) }. The figure starts on step 1, paused
   until it scrolls into view; buttons (and arrow keys) move between steps.
   Colors come from CSS custom properties so the figure follows the site theme. */
(function () {
    "use strict";

    var W = 800, H = 320;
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
                return svg.append("g").attr("class", "layer").attr("opacity", 0)
                    .call(function (g) { g.transition().duration(ctx.dur(400)).attr("opacity", 1); });
            },
            label: function (parent, x, y, text, anchor) {
                return parent.append("text").attr("x", x).attr("y", y).text(text)
                    .attr("text-anchor", anchor || "middle").attr("fill", colors.muted)
                    .attr("font-size", ctx.labelSize).attr("font-family", "inherit");
            },
            // Diverging color for values in [-1, 1]: accent ← surface → field.
            diverging: function (v) {
                v = Math.max(-1, Math.min(1, v));
                return v < 0 ? d3.interpolateLab(colors.surface, colors.accent)(-v)
                             : d3.interpolateLab(colors.surface, colors.field)(v);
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
