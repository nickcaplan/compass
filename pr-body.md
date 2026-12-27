## Button icons now follow the words, grouped and centred with the label

Every button and CTA puts its icon immediately after the words with a normal small gap, and the label and icon centre together as one unit. The icon is as strong as the label, and it never drops onto a line of its own: when a label wraps at enlarged text the icon follows the last word. List rows and cards keep their far-edge arrows, plain text links and cookie banners are untouched, and the brand wordmark is not treated as a CTA.

### Generate my plan

| Before | After |
| --- | --- |
| <img src="https://raw.githubusercontent.com/nickcaplan/compass/evidence/cta-arrow-39418db/01-before-gen-390-light.png" width="300"> | <img src="https://raw.githubusercontent.com/nickcaplan/compass/evidence/cta-arrow-39418db/02-after-gen-390-light.png" width="300"> |
| <img src="https://raw.githubusercontent.com/nickcaplan/compass/evidence/cta-arrow-39418db/03-before-gen-1440-light.png" width="560"> | <img src="https://raw.githubusercontent.com/nickcaplan/compass/evidence/cta-arrow-39418db/04-after-gen-1440-light.png" width="560"> |

Dark, phone:

<img src="https://raw.githubusercontent.com/nickcaplan/compass/evidence/cta-arrow-39418db/05-after-gen-390-dark.png" width="300">

Disabled state, arrow as strong as the label:

<img src="https://raw.githubusercontent.com/nickcaplan/compass/evidence/cta-arrow-39418db/17-disabled-390-light.png" width="300">

At 31px text the label wraps and the arrow follows the last word, still centred:

<img src="https://raw.githubusercontent.com/nickcaplan/compass/evidence/cta-arrow-39418db/18-gen-31px-390-light.png" width="300">

### Saved-plan card actions

| Before | After |
| --- | --- |
| <img src="https://raw.githubusercontent.com/nickcaplan/compass/evidence/cta-arrow-39418db/06-before-actions-390-light.png" width="300"> | <img src="https://raw.githubusercontent.com/nickcaplan/compass/evidence/cta-arrow-39418db/07-after-actions-390-light.png" width="300"> |

Dark, phone:

<img src="https://raw.githubusercontent.com/nickcaplan/compass/evidence/cta-arrow-39418db/08-after-actions-390-dark.png" width="300">

At 31px text the two card buttons stack full width, so the label and its icon stay on one line:

<img src="https://raw.githubusercontent.com/nickcaplan/compass/evidence/cta-arrow-39418db/19-card-actions-31px-390-light.png" width="300">

### Objective, KPI and market pills

Ticks now follow the words instead of sitting at the pill edge.

<img src="https://raw.githubusercontent.com/nickcaplan/compass/evidence/cta-arrow-39418db/12-after-objkpi-390.png" width="300"> <img src="https://raw.githubusercontent.com/nickcaplan/compass/evidence/cta-arrow-39418db/13-after-objkpi-1440.png" width="480">

<img src="https://raw.githubusercontent.com/nickcaplan/compass/evidence/cta-arrow-39418db/14-after-pills-390.png" width="300"> <img src="https://raw.githubusercontent.com/nickcaplan/compass/evidence/cta-arrow-39418db/16-after-markets-1440.png" width="480">

### My plans list

| Before | After |
| --- | --- |
| <img src="https://raw.githubusercontent.com/nickcaplan/compass/evidence/cta-arrow-39418db/09-before-plans-390-light.png" width="300"> | <img src="https://raw.githubusercontent.com/nickcaplan/compass/evidence/cta-arrow-39418db/10-after-plans-390-light.png" width="300"> |

Dark, phone:

<img src="https://raw.githubusercontent.com/nickcaplan/compass/evidence/cta-arrow-39418db/11-after-plans-390-dark.png" width="300">

### What changed

- Every button icon sits after the words with a small gap, and the label and icon centre together as one group. The old two-column layout that pushed the icon to the far edge is gone, and left-edge icons on the primary buttons moved to the right.
- Button icons are drawn as masked inline icons rather than separate SVG elements. An inline box has no line break before it, so the icon always follows the last word of a wrapped label instead of dropping onto its own line.
- Labels wrap inside their own box, which keeps room for the icon after the last word and stops a button clipping its own content at 200% text.
- The saved-plan card actions stack full width at enlarged text, where a half-width button can no longer hold a label plus its icon.
- Objective, KPI and market pills put their tick after the words, so the pill keeps its shape as the label grows.
- Far-edge arrows on list rows and cards, plain text links and cookie banners are unchanged.

### Tests

- `tests/cta-icon-position.test.mjs` measures the gap, the grouped centring, the icon's full strength and the absence of clipping for the primary button and the card actions, at 320 / 390 / 1440, light and dark, at normal and enlarged text.
- `tests/button-icon-side.test.mjs` covers every button in the app, including the pills: the icon never comes before the label.
- `tests/saved-plan-text-reflow.test.mjs` keeps its rule that My plans and saved details reflow at 200% text without losing actions.
- `tests/results-pdf-download.test.mjs` checks the PDF tick after the icon change.
