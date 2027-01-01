#!/usr/bin/env python3
"""Draws the personal site's icon: a Y (Yadav) made of two rivers that meet and flow on side by side.
Run inside the website folder: python3 design/make_icon.py .     (needs Playwright with Chrome)
The story and the rules are in design/site-icon.md.
Writes favicon.svg, favicon.ico (16, 32, 48), apple-touch-icon.png, icon-192/512.png and icon-maskable-512.png."""
import base64, pathlib, struct, sys
from playwright.sync_api import sync_playwright
OUT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '.')
TOP, DEEP, SNOW, LAKE = '#12B3AE', '#0B2E66', '#FFFFFF', '#63F0D6'

def rivers(w=11, a=(8.5, 19), b=(17, 10.5)):
    """One river from its source (a to b, rounded) to the meeting point, then the same river mirrored."""
    (ax, ay), (bx, by) = a, b
    r = ((ax - bx) ** 2 + (ay - by) ** 2) ** .5 / 2
    d = (f'M{32-w} 76V46C{32-w} 34 {ax+7} {ay+8} {ax} {ay}A{r:.2f} {r:.2f} 0 0 1 {bx} {by}'
         f'C{bx+8} {by+9} 32 27 32 39V76Z')
    return f'<path fill="{LAKE}" transform="matrix(-1 0 0 1 64 0)" d="{d}"/><path fill="{SNOW}" d="{d}"/>'

def icon(body, radius):
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><title>Satyender Yadav</title><defs>'
            f'<linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="{TOP}"/><stop offset="1" stop-color="{DEEP}"/></linearGradient>'
            f'<clipPath id="c"><rect width="64" height="64" rx="{radius}"/></clipPath></defs>'
            f'<g clip-path="url(#c)"><path fill="url(#g)" d="M0 0h64v64H0z"/>{body}</g></svg>\n')

MAIN = icon(rivers(), 14)
SMALL = icon(rivers(12, (7, 19), (16, 10)), 12)                     # 16 px: edges fall on whole pixels
SQUARE = icon(rivers(), 0)                              # iPhone rounds the corners itself
MASK = icon(f'<g transform="translate(32 34) scale(.76) translate(-32 -32)">{rivers()}</g>', 0)

def ico(images):
    """An .ico file that holds one PNG per size."""
    head, body, at = struct.pack('<HHH', 0, 1, len(images)), b'', 6 + 16 * len(images)
    for size, data in images:
        head += struct.pack('<BBBBHHII', size, size, 0, 0, 1, 32, len(data), at + len(body)); body += data
    return head + body

def main():
    (OUT / 'favicon.svg').write_text(MAIN)
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='chrome')
        def png(svg, size):
            page = browser.new_page(viewport=dict(width=size, height=size))
            src = base64.b64encode(svg.encode()).decode()
            page.set_content(f'<style>body{{margin:0;background:transparent}}img{{display:block}}</style><img width={size} height={size} src="data:image/svg+xml;base64,{src}">')
            page.wait_for_timeout(80)
            data = page.screenshot(omit_background=True); page.close()
            return data
        (OUT / 'favicon.ico').write_bytes(ico([(16, png(SMALL, 16)), (32, png(MAIN, 32)), (48, png(MAIN, 48))]))
        for name, svg, size in (('icon-192', MAIN, 192), ('icon-512', MAIN, 512), ('icon-maskable-512', MASK, 512), ('apple-touch-icon', SQUARE, 180)):
            (OUT / f'{name}.png').write_bytes(png(svg, size))
        browser.close()

if __name__ == '__main__':
    main()
