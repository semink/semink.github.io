---
status: accepted
---

# Switch the design language from Apple to Stripe

Supersedes ADR 0001. The site's job changed from a profile page to one that is read: research tiles now carry step-by-step D3 explainers and their captions. Apple's dark hero and alternating light/dark tiles read as product marketing and compete with the figures. We compared Apple, Notion and Stripe DESIGN.md files (VoltAgent/awesome-design-md) on the same pages and chose Stripe: light chrome, deep-navy ink, a single indigo accent, thin display type, and hairline cards suit technical explanation.

The tokens in `static/style.css` now come from `designmd/stripe-DESIGN.md`; Inter with `ss01` stands in for Sohne. Body text stays at weight 400 (not Stripe's 300) because long prose needs the contrast. Only colors, type and spacing are taken — no brand marks, gradients or illustrations.

Consequence to remember: the no-framework rule from ADR 0001 still holds. Explainer figures read the same tokens, so a future token change restyles them too.
