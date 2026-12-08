# Brainbench High School: website v2 (local preview)

A separate redesign of brainbenchschool.com. **It does not touch the live website.**

## Run it on your computer

1. Download this folder (`site-v2`).
2. Open a terminal in it and run:
   ```
   python3 -m http.server 8080
   ```
   (On Windows, `py -m http.server 8080`.)
3. Open http://localhost:8080 in a browser.

Opening `index.html` directly also works, but the film and map behave best through the local server.

## What it is built on

- **LectureNotes site structure:** full-screen scenes, each with its own colour tone. The whole page glides from tone to tone as you scroll. It has a floating glass capsule nav, huge serif display type, a sentence that lights up word by word, and a framed film with chapter bars.
- **Design research** (xdlq `docs/design-research`, the Apple playbook):
  - Type comes in named roles that bundle size, leading, weight and tracking. Only two weights are used: 400 and 600.
  - Each tone has one accent colour, and each view has one tinted action.
  - Interface motion uses one easing curve (`cubic-bezier(.4,0,.6,1)`) at 160–320 ms. Springs are kept for a few moments: the crest and the hero cards.
  - Headlines end with a full stop and eyebrow labels don't. Every claim carries a footnote. Buttons name the outcome ("Send on WhatsApp", "Save to contacts").
  - Reduced motion is detected once and stored as `html.reduced`. Pinned scenes become normal sections and movement becomes fades. Reduced transparency and high contrast make the glass opaque.
  - A single animation loop reads the scroll position. Heavy effects are skipped on touch screens and under reduced motion.
- **School materials:** every photo, both posters, the toppers, the medical-college alumni and state toppers (cropped from the 10-year poster), the Chairman's message, the film with music, the WhatsApp enquiry with the class finder, the FAQ, the map and the QR code.

## Files

- `index.html`: the page
- `assets/site.css`: the design system and scenes
- `assets/site.js`: the behaviour (tones, pinned scenes, film, lightbox, enquiry, map)
- `assets/fonts/`: Newsreader and Hanken Grotesk (SIL Open Font License, see `OFL.txt`)
- `img/`, `media/`: the school's photos, posters and films

## Not yet included

- Hindi, Telugu and Urdu (the live site has them). The films for those languages are already in `media/`.
