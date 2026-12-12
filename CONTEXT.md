# Personal Site Design Language

The visual vocabulary for semink.github.io, adopted from `designmd/stripe-DESIGN.md` (ADR 0005). Each term maps to a CSS custom property in `static/style.css`.

## Language

**Indigo**:
The single interactive accent (#533afd) used for links, pill buttons, the active explainer step and the focus ring. No second accent exists.
_Avoid_: brand purple, link color

**Ink**:
The deep navy (#0d253d) used for headings and text. Never pure black.
_Avoid_: black, dark gray

**Canvas soft**:
The cool off-white (#f6f9fc) used for the hero, alternating tiles and the footer.
_Avoid_: parchment, light gray

**Hairline card**:
A white surface with a 1px #e3e8ee border and the soft blue-tinted card shadow. Used for research interests.
_Avoid_: panel, box

**Field color**:
The data color (#ea2261) for physical fields in explainer figures. It is never used for interface elements.
_Avoid_: accent, highlight

# Publications

How the publication list is sourced and organized.

## Language

**ORCID record**:
The site owner's public ORCID profile (0000-0002-8713-4428). It is the only place publications are added, corrected, or hidden; the site never edits it.
_Avoid_: Google Scholar profile, publication database

**Publication list**:
The Publications page, a read-only mirror of the public works in the ORCID record. Hiding a work in ORCID removes it from the list.
_Avoid_: bibliography, CV list

**Publication section**:
A grouping of the publication list by ORCID work type: Journal papers, Conferences, Patents. A work whose type belongs to no section (preprint, dataset, "other") is public in ORCID but not listed.
_Avoid_: category, venue type
