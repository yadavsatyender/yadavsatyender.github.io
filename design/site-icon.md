# The icon of Satyender Yadav's website

Design document. Version 1, 1 January 2027.

![The icon at 192, 96, 48, 32 and 16 pixels, on an iPhone, on Android and on a dark browser tab](site-icon-sizes.png)

## The story

The icon is a **Y, for Yadav, drawn as two rivers that meet**.

At Devprayag in the Indian Himalaya, the Bhagirathi and the Alaknanda join and become the Ganga. Seen from above, a confluence is already a letter Y: two arms from the mountains, one river below.

The shape says three things at once:

- **A name.** It is the initial of the surname.
- **A place.** The research is about the Indian Himalaya, where landslides, floods and glacial lake outburst floods follow the valleys.
- **An idea.** Multi-hazard research asks what happens when separate processes meet. In the icon the two rivers meet and still keep their own colours, side by side.

The rivers run out of the bottom of the tile, because the story goes on downstream, where people live.

## Why a new icon

The website used to carry the Hazcade logo. That logo belongs to [hazcade.org](https://hazcade.org/), the open data platform. A person and a platform need different marks, so that a reader with both open can tell them apart.

| Date | Icon |
|---|---|
| Until 1 January 2027 | The Hazcade logo |
| 1 January 2027, for a few hours | The letters "SY" on flat teal: clear, but plain |
| Since 1 January 2027 | The river Y |

Other ideas were drawn and compared at the size of a browser tab: an S-shaped river on a peak, a single S, twin peaks, and a Y with one river crossing the other. The peaks lost their detail when small. The S was clear but said nothing about rivers or mountains. The Y with two rivers side by side stayed clear at 16 pixels and carried the whole story.

## Construction

![The icon on its grid of 64 by 64 units, with the centre line and the circle a round crop keeps](site-icon-construction.png)

- The tile is 64 by 64 units with corners of radius 14.
- Each river starts with a round end near a top corner, curves inwards and is 11 units wide at the foot.
- The second river is the first one mirrored on the centre line.
- The inner edges meet 39 units from the top. From there the rivers flow side by side.

## Colours

| Part | Name | Value |
|---|---|---|
| Tile, top left | Glacial turquoise | `#12B3AE` |
| Tile, bottom right | Deep valley blue | `#0B2E66` |
| Left river | Snow white | `#FFFFFF` |
| Right river | Meltwater aqua | `#63F0D6` |

The tile runs in one straight blend from top left to bottom right.

**Contrast.** Measured at eight points along each river, against the tile behind it: white 3.3 to 7.5, aqua 3.7 to 7.2. Web accessibility guidance (WCAG 2.2, success criterion 1.4.11) asks for at least 3 for graphics that carry meaning. The two rivers differ little in lightness (1.4), so the letter never depends on telling their colours apart.

These colours belong to the icon. The website's own palette stays as it is in `assets/site.css`.

## Files

| File | Use |
|---|---|
| `favicon.svg` | Master drawing, and the icon in modern browsers |
| `favicon.ico` | 16, 32 and 48 pixels, for search engines and older browsers |
| `apple-touch-icon.png` | 180 pixels, full square; the iPhone rounds the corners itself |
| `icon-192.png`, `icon-512.png` | For the web app manifest |
| `icon-maskable-512.png` | Android; the Y is smaller, so that any crop keeps it whole |
| `design/make_icon.py` | Draws all of the above |

The 16 pixel version is drawn separately. Its rivers are 12 units wide, which is exactly 3 pixels, so their edges stay sharp.

## Rules for use

**Do**

- Use `favicon.svg` or `icon-512.png`, and keep the proportions.
- Leave free space around the icon of at least one river's width.
- Use it for the person: this website, a profile, a slide or a CV.

**Do not**

- Use it for Hazcade, or use the Hazcade logo for the person.
- Change the colours, turn the icon, add a shadow or put text inside the tile.
- Use it smaller than 16 pixels.
- Use it in a way that suggests an endorsement by an institution.

## Changing it

1. Change the shape or the colours in `design/make_icon.py`.
2. Inside the website folder run `python3 design/make_icon.py .` (it needs Playwright with Chrome).
3. Look at the result at 16 pixels, on a light and on a dark tab.
4. Raise `?v=N` in the icon links of every page, so that browsers fetch the new file.
5. Update this document.

Browsers show a new icon after a reload or a restart. Search engines show it after their next visit, which can take days or weeks.
