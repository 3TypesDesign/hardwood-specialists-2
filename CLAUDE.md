# Hardwood Specialists — website

Static one-page site for Hardwood Specialists, Inc. (hardwood flooring contractor, St. Petersburg, FL).
Exported from a Claude Design canvas; no build step, no framework. Open `index.html` or serve the folder.

## Business facts (source of truth — keep consistent everywhere: page, schema, Google Business Profile, BBB)
- Name: Hardwood Specialists (legal: Hardwood Specialists, Inc.)
- Address: 2595 30th Avenue North, St. Petersburg, FL 33713
- Phone: (727) 322-9663 · Email: info@hardwoodspecialists.com
- Hours: Mon–Fri 9:00am–5:00pm, closed Sat–Sun
- In business since 1989 · Florida contractor license C9359
- Service area: St. Petersburg, FL ONLY (do not mention Tampa Bay / Clearwater / Pinellas)
- Services: hardwood floor installation, custom staircases, recoating & refinishing, custom work (inlays, borders, medallions)
- Confirmed by client (Nov 2026): installs over concrete slabs (and wood subfloors); does patterned floors (parquet, patterns).
- Site copy is in English.

## Structure
- `index.html` — all markup; many styles are inline (from the design export). JSON-LD LocalBusiness schema is in `<head>`.
- `assets/css/site.css` — global styles, animations, responsive rules. Brand: gold `#c9a86a`, near-black `#0a0c0e`, cream `#f2efe8`; font Hanken Grotesk.
  PROPOSAL 2 IS A LIGHT THEME: white page/sections, light grey `#eeeeee` for the service marquee, service cards, stats band and footer,
  white translucent sticky header, text `#0a0c0e`, eyebrows/links/check icons in dark gold `#7a5d26` (light gold fails contrast on white).
  Top bar and stats band are white; action buttons (.hs-btn-gold, name kept) are BLACK #0a0c0e with white text;
  the Get Directions map label is white. Only the hero photo (light text), photo caption pills and the lightbox stay dark.
- `assets/js/site.js` — mobile menu, header solid-on-scroll, hero spatial scene, gallery ENDLESS inline slider (full-width centre-snap track `#gal-track`; JS clones the 19 slides before + after and, once scrolling settles on a clone, jumps one set width back to the matching real slide; the centred photo is full size and the rest scale to 0.8 + fade via a `--f` 0..1 var set on scroll; swipe, mouse drag, click a side photo, keyboard, and white round arrows overlaid at the vertical middle of the photos (no captions, counter or progress bar — removed at client request); no popup), Showroom uses the SAME endless slider (`initSlider('show')`, #show-track: Main showroom = the hero photo, Finish sample wall + 4 photos from Images/Nikon/hardwoodfloor*.jpg); the swipe lightbox code is now unused (no data-lb-set triggers left); form submit.
- `assets/images/*.webp` — ALL site photos are WebP (only og-image.jpg for social sharing, logo.png for schema, the depth-map PNG and the icons are not). `assets/images/originals/*.jpg` — source JPGs (not referenced; keep for re-exports).
- `404.html` (branded, noindex), `_headers` (Netlify: security headers, long cache for images, noindex on originals/notes).
- `assets/images/logo.png` (1280×413, full client logo on white; used as schema `logo`). JSON-LD is an `@graph`: business `#business` + `WebSite` `#website`.
- `robots.txt`, `sitemap.xml` (includes image entries), `llms.txt`, `_redirects` (Netlify 301s from old site URLs; also returns 404 for /CLAUDE.md and /README.md), `favicon.ico`, `favicon-32.png`, `favicon-192.png`, `apple-touch-icon.png`, `assets/images/og-image.jpg`.

## Logo (proposal 2)
Client logo `assets/images/hardwood-specialists-logo.webp` (720x200, from Images/logoharwoodspecialist.png: gold parquet mark +
magenta wordmark) in the header (`.hs-brand`, "St. Petersburg · Florida" centred underneath) and in the footer (56px tall).
Icons come from the gold parquet mark of that logo: favicon.ico (16/32/48), favicon-32.png + favicon-192.png (linked in <head>; favicon.svg removed),
apple-touch-icon.png (180, opaque). Schema `logo` = assets/images/logo.png, the full logo on white, 1280x413.

## Brands strip (proposal 2)
Right under the hero: `#brands` endless logo ticker (pure CSS, two identical `<ul>` sets, track slides -50%, pauses on hover,
static wrap with reduced motion). Logos in `assets/images/brands/` made MONOCHROME DARK from the client files in `Images/`
(logohakwood.png, logolamont.png — its white text inverted to dark, Logoteka.avif — greyscale, logomirage.svg — gold oval
recoloured #0a0c0e). Lamont is not in the "brands carried" list below — confirm with client.

## Contact map
Team photo card (proposal 2: `hardwood-specialists-team-trucks.webp` from Images/team1.jpeg, crew + box truck + van; building number edited out by the client) with `.hs-map-thumb` at bottom-left: a Google Maps embed (no API key, `output=embed`, lazy)
rendered at 800×560 and scaled 0.45 so only the pin area shows (Google's place card/UI is cropped), plus a gold "Get Directions"
label. The thumbnail and the photo both link to Google Maps directions (`/maps/dir/?api=1&destination=…`).

## Hero (proposal 2)
Static showroom photo (`assets/images/hero-showroom-hardwood-floor-st-petersburg-1200.webp` / `-2400.webp`, via srcset; exported to sRGB
from the CMYK print file `Images/HARDWOODSPECIALISTS_300DPI.jpg`, WebP q80/82). The same two files are the first photo ("Main showroom") of the Showroom slider. No flat dark overlay — only the radial + top/bottom gradients.
Spatial scene: `<canvas id="hero-3d">` over the photo; `site.js` renders a WebGL layered depth-parallax ("3D photo"):
pointer-driven on desktop, automatic drift on touch / when the mouse is idle 3s; paused off-screen; skipped with reduced motion or
no WebGL (the <img> stays as fallback). Strength 0.05 (0.06 under 700px), canvas DPR capped at 1.5.
Three layers sorted by distance, each ray-marched; where a layer is torn open at an object edge (>2x stretch) the next one shows:
  1. the photo — depth in R of `hero-showroom-depth.png`
  2. `hero-showroom-mid.webp` — near furniture (sofa, armchair, table + flowers, chest) removed + LaMa-inpainted — depth in G
  3. `hero-showroom-bg.webp` — pillars / stands / crate removed too — depth in B
Regenerate (only if the hero photo changes; needs onnxruntime<1.20, numpy, pillow, opencv-python-headless + models
huggingface.co/onnx-community/depth-anything-v2-small and huggingface.co/Carve/LaMa-ONNX):
  `python tools/ai_depth.py depth_model.onnx assets/images/hero-showroom-hardwood-floor-st-petersburg-2400.jpg depth_raw.png /tmp/unused.png`
  `python tools/spatial_layers.py assets/images/hero-showroom-hardwood-floor-st-petersburg-2400.jpg depth_raw.png lama_fp32.onnx assets/images`
`spatial_layers.py` writes the plates as .jpg — convert them to .webp (q84) for the site. It has hand-marked boxes for THIS photo (NEAR_BOX, MID_BOXES, FLOWER_BOX) — redo them for a new photo.
Bump the `?v=N` on data-depth / data-mid / data-bg when those files change (images are cached immutable).
The 5s blur was removed at the client's request (no blur on the photo).
Copy: eyebrow "Exotic & Native Hardwood"; H1 "Hardwood Flooring in St. Petersburg, crafted to outlast." (no subtitle).
The plank-drop animation from proposal 1 was removed (HTML, CSS, JS). Old hero-before/after webp files are no longer referenced.
CSS/JS are linked with `?v=N` — bump it when they change so browsers don't serve a stale cached copy.

## Open TODOs before launch
1. Estimate form: replace `YOUR_FORM_ID` in the form `action` (Formspree) or wire another endpoint. Until then, submitting opens the
   visitor's email app with the request pre-filled to info@ (no lead is dropped). Form has a `_gotcha` honeypot and `_subject`.
2. Deploy to hardwoodspecialists.com (Netlify/Vercel/etc.); confirm old site URLs in Search Console and adjust `_redirects`.
3. Google Search Console + Bing Webmaster Tools: verify, submit sitemap. Add the GA4 gtag snippet to `<head>` — `site.js` already
   sends `phone_click`, `email_click`, `get_directions`, `generate_lead` whenever `window.gtag` exists (mark generate_lead as key event).
4. Lighthouse: target 90+ mobile. Consider moving inline styles into site.css, `srcset` sizes for large images.
5. Keyword study (AnswerThePublic CSV, "hardwood installation", US, Nov 2026 — free plan, partial): top intents = cost/price
   (33K+), engineered hardwood install (8.1K), "near me" (2.9K, CPC $18–24), underlayment/vapor barrier (2.9K), patterns (1.3K),
   STAIRS (3×720 + "installation stairs" CPC $104), glue-down (720), on concrete (480), quote (210). Ignore DIY/tools/laminate.
   SEO backlog: FAQ section (+ FAQPage schema) — 10 Q&As drafted (Nov 2026), WAITING on client to confirm: free estimates,
   slab install method (glue-down/floating — slab installs themselves are confirmed), typical install time, showroom walk-in vs appointment, insurance. Once confirmed: accordion section
   before Contact, FAQPage JSON-LD in <head>, link in llms.txt. Then: more specific gallery captions (species + neighborhood), service pages,
   real Google reviews (a hidden Reviews section and a Brands section were removed from the export — brands carried:
   Hakwood, Schotten & Hansen, Mirage, Provenza, Grafch, Boischamois, Grato, Vision Wood, Teka Hardwood).
6. Copy claim to CONFIRM with client before launch (added Nov 2026 from AnswerThePublic keyword study): meta/og description says
   "Free estimates" — remove it if estimates are not free. (Concrete-slab installs and patterned floors are confirmed.)
7. Off-site: update BBB listing address (still shows 3111 22nd Ave N) and year (1989).
