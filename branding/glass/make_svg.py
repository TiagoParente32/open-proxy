"""Generates the Liquid Glass app icon SVGs.

Usage: python3 make_svg.py light > app-icon-light.svg   (or: dark)
The glyph geometry is the original OpenProxy "op" mark, placed on the
macOS 824px icon grid. Render the SVG at 1024x1024 with a transparent
background, then build icon.icns (iconutil) and icon.ico from it.
"""
import sys
mode=sys.argv[1]  # light | dark
L = mode=='light'
body_top, body_bot = ('#ffffff','#e6edf8') if L else ('#232c3e','#0a0e16')
g_top, g_bot = ('#8cb6ff','#2f6ff0') if L else ('#b4d0ff','#3b7cf6')
rim_a = 0.95 if L else 0.45
edge = 'rgba(0,0,0,0.08)' if L else 'rgba(255,255,255,0.10)'
sheen_a = 0.85 if L else 0.10
shadow_c = '#2f6ff0'
# glyph in original 1024 space; placed into 824 grid at (100,100)
stem = "M536 581 A69 69 0 0 1 674 581 V779 A69 69 0 0 1 536 779 Z"
circL = (323.5,511.5,164); circR=(699.5,511.5,164)
def circle(c,**a): return f'<circle cx="{c[0]}" cy="{c[1]}" r="{c[2]}" {" ".join(f"{k}={chr(34)}{v}{chr(34)}" for k,v in a.items())}/>'
shapes = [("stem",f'<path d="{stem}"/>'),("cl",circle(circL)),("cr",circle(circR))]
svg=f'''<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
<defs>
  <linearGradient id="body" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{body_top}"/><stop offset="1" stop-color="{body_bot}"/></linearGradient>
  <linearGradient id="sheen" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="{sheen_a}"/><stop offset="0.5" stop-color="#fff" stop-opacity="0"/></linearGradient>
  <linearGradient id="rim" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="{rim_a}"/><stop offset="0.45" stop-color="#fff" stop-opacity="0.15"/><stop offset="1" stop-color="#fff" stop-opacity="{rim_a*0.6}"/></linearGradient>
  <linearGradient id="glyph" x1="0" y1="0" x2="0" y2="1" gradientUnits="objectBoundingBox"><stop offset="0" stop-color="{g_top}"/><stop offset="1" stop-color="{g_bot}"/></linearGradient>
  <linearGradient id="grim" x1="0.15" y1="0" x2="0.85" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.95"/><stop offset="0.4" stop-color="#fff" stop-opacity="0.1"/><stop offset="0.8" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff" stop-opacity="0.55"/></linearGradient>
  <radialGradient id="spec" cx="0.35" cy="0.25" r="0.5"><stop offset="0" stop-color="#fff" stop-opacity="0.75"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
  <filter id="iconShadow" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="12" stdDeviation="14" flood-color="#000" flood-opacity="{0.22 if L else 0.5}"/></filter>
  <filter id="glyphShadow" x="-30%" y="-30%" width="160%" height="170%"><feGaussianBlur stdDeviation="18"/></filter>
  <mask id="stemMask" maskUnits="userSpaceOnUse" x="0" y="0" width="1024" height="1024"><rect width="1024" height="1024" fill="#fff"/><circle cx="699.5" cy="511.5" r="164" fill="#000"/></mask>
  <clipPath id="bodyClip"><rect x="100" y="100" width="824" height="824" rx="185"/></clipPath>
  {''.join(f'<clipPath id="clip-{n}">{s}</clipPath>' for n,s in shapes)}
</defs>
<!-- frosted squircle body -->
<rect x="100" y="100" width="824" height="824" rx="185" fill="url(#body)" filter="url(#iconShadow)"/>
<g clip-path="url(#bodyClip)">
  <rect x="100" y="100" width="824" height="824" fill="url(#sheen)"/>
  <!-- glyph, scaled from the original full-bleed artwork into the icon grid -->
  <g transform="translate(100 100) scale(0.8047)">
    <g filter="url(#glyphShadow)" opacity="{0.30 if L else 0.55}" fill="{shadow_c}" transform="translate(0 34)">
      <path d="{stem}"/>{circle(circL)}{circle(circR)}
    </g>
    {''.join(f"""
    <g{' mask="url(#stemMask)"' if n=='stem' else ''}>
      <g clip-path="url(#clip-{n})">
        <rect x="0" y="0" width="1024" height="1024" fill="url(#glyph)" opacity="0.86"/>
        {f'<circle cx="{c[0]-48}" cy="{c[1]-70}" r="120" fill="url(#spec)"/>' if n!='stem' else ''}
      </g>
      <g clip-path="url(#clip-{n})" fill="none" stroke="url(#grim)" stroke-width="12">{s}</g>
    </g>""" for (n,s),c in zip(shapes,[None,circL,circR]))}
  </g>
</g>
<!-- glass rim: bright top edge + hairline outline -->
<rect x="101.5" y="101.5" width="821" height="821" rx="183.5" fill="none" stroke="url(#rim)" stroke-width="3"/>
<rect x="100.5" y="100.5" width="823" height="823" rx="184.5" fill="none" stroke="{edge}" stroke-width="1"/>
</svg>'''
# glyph gradient spans the glyph's own box: use userSpace for consistency across shapes
svg=svg.replace('gradientUnits="objectBoundingBox"','gradientUnits="userSpaceOnUse" x1="0" y1="347" x2="0" y2="848"').replace('<linearGradient id="glyph" x1="0" y1="0" x2="0" y2="1" ','<linearGradient id="glyph" ')
print(svg)
