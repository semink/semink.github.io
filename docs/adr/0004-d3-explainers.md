---
status: accepted
---

# Explain research with step-by-step D3 figures

Each research topic gets a small figure that walks the reader through the idea in a few steps, with one or two sentences per step. We chose D3 over pre-rendered Manim video: SVG stays sharp at any size, weighs far less than video, takes its colors from the site's CSS tokens, and needs no rendering pipeline. Readers move between steps with buttons (or arrow keys) rather than autoplay or scroll-driven animation, so the figure keeps pace with reading and stays usable on mobile.

D3 is vendored as `static/vendor/d3.v7.min.js` and loaded with a plain `<script>` tag by the `explainer` shortcode, so ADR 0002's "no JavaScript build step" still holds. `static/explainers/explainer.js` is the shared runtime (steps, buttons, pause off-screen, `prefers-reduced-motion`); each topic adds one `static/explainers/<id>.js`.

Consequence to remember: explainer figures read colors from CSS custom properties, so a theme change restyles them. Keep on-figure text to short labels; explanation belongs in the step captions.

Update (Dec 2026): scalar fields (heat, waves) render through `ctx.field`, a HiDPI canvas laid over the SVG with bilinear upscaling and optional d3 isolines, using two colormaps built from the site palette (`heat`, sequential; `div`, diverging). The homepage hero uses the same visual idea in `static/hero-field.js`, a dependency-free canvas of drifting isolines that pauses off screen and stays still for `prefers-reduced-motion`.
