#!/usr/bin/env python3
"""Work projects: the homepage tiles (one per company) and one page per company.

All of the content lives in WORK below. Edit it, then run from the repo root:

    python3 tools/work_projects.py

It rewrites the section between <!-- work:start --> and <!-- work:end --> in index.html,
writes projectpages/work-<slug>.html for every company, and refreshes the stylesheet's
cache tag (?v=...) on every page so browsers pick up CSS changes.

Most of this work is under NDA, so it stays brief: a title, a sentence or two, and one
number where it can be shared. Text is drawn from the résumé.

Photos: give a project a "photo" (a path from the repo root, e.g.
"assets/img/work/valve.webp") and it shows as that project's thumbnail on the homepage tile
and as a picture on the company page. Without one, the thumbnail is the project's number.
"""
import hashlib
import html
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parent.parent

# blurb: the role's line from the Experience section, used to open the company page.
# projects: (title, text, (number, caption) or None, photo or None)
WORK = [
    dict(slug="rocket-lab", name="Rocket Lab", role="Development Intern", when="May to Aug 2026", year="2026",
         where="Auckland, NZ", logo="RL.webp", banner="RL-banner.webp",
         blurb="Engineered and tested in-space propulsion hardware (mostly injectors), as well as quality control processes.",
         projects=[
             ("Additively manufactured injector elements",
              "Designed additively manufactured injector elements for a classified in-space propulsion system, "
              "along with the analysis software and quality control workflows that go with them.", None, None),
             ("Fluid test rig bring-up",
              "Brought up and overhauled a fluid test rig, from calibrating Coriolis flowmeters and load cells to "
              "automating discharge coefficient and Reynolds number calculation across thousands of test cycles.",
              ("1,000s", "test cycles, processed automatically"), None),
         ]),
    dict(slug="reflect-orbital", name="Reflect Orbital", role="Mechanical Intern", when="Jan to Apr 2026", year="2026",
         where="Hawthorne, CA", logo="RO.webp", banner="ro-banner.webp",
         blurb="Designed, qualified, and integrated spacecraft hardware for the biggest solar sail and mirror in the world.",
         projects=[
             ("Deployment stabilizer",
              "Resolved a mission-critical deployment failure by designing a stabilizing boundary condition device "
              "with an aramid lockdown mechanism, all within a frozen design space.",
              ("&gt;67 N&middot;m", "stabilizing moment"), None),
             ("Payload hold-down release mechanisms",
              "Designed, qualified, and integrated compliant hold-down release mechanisms for the main payload, in "
              "line with aerospace standards and practices, including full component release flows.", None, None),
             ("Qualification payload",
              "Built a qualification vehicle payload to specification for vibration testing, and wrote the "
              "manufacturing flow process documents alongside it.", None, None),
         ]),
    dict(slug="atomic-semi", name="Atomic Semi", role="Mechanical Intern", when="May to Aug 2025", year="2025",
         where="San Francisco, CA", logo="atomic.webp", banner="atomic-banner.webp",
         blurb="Developed and deployed 5 projects, including a novel non-contact &ldquo;tractor beam&rdquo; for wafer handling and a performant, cost-effective, automated vacuum valve.",
         projects=[
             ("Solid-state &ldquo;tractor beam&rdquo;",
              "Invented a solid-state tractor beam for wafer transport, exploiting squeeze-film levitation and local "
              "Bernoulli effects through a vacuum feedthrough Langevin transducer. Modal analysis tuned the gripper to "
              "hold objects stably in three axes on under 5&nbsp;W of steady-state power.",
              ("40 &micro;m", "levitation gap"), None),
             ("Automated butterfly vacuum valve",
              "Engineered an automated butterfly vacuum valve with better-than-industry helium-tight sealing, while "
              "cutting manufacturing cost by 86% and extending its lifetime by over 15&times;.",
              ("10<sup>&minus;10</sup>", "torr&middot;l/s leak rate"), None),
             ("Automated ALD chamber door",
              "Rapidly prototyped and installed an automated door for an ALD vacuum chamber. It was productionized "
              "and deployed, eliminating manual operation.",
              ("1,000s", "lights-out cycles"), None),
         ]),
    dict(slug="artms", name="ARTMS", role="Mechatronics Intern", when="May to Dec 2024", year="2024",
         where="Burnaby, BC", logo="ARTMS.webp", banner="artms-banner.webp",
         blurb="Designed and manufactured components for a cyclotron-based isotope production system, conducting validation tests in-lab and building tools for streamlining production processes.",
         projects=[
             ("Solid target leak-check station",
              "Designed and implemented a leak check station for solid targets using Festo and Swagelok pneumatic "
              "components, bringing target manufacturing success to 100%.",
              ("100%", "target manufacturing success"), None),
             ("Radioisotope recycling electronics",
              "Generated schematics and board layouts with a constant current and voltage architecture for an "
              "automated radioisotope recycling product in KiCad, cutting the space it takes by 85%.",
              ("&minus;85%", "board space"), None),
         ]),
]

GO = ('<span class="go"><svg class="i" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg" '
      'viewBox="0 0 256 256" fill="currentColor"><path d="M200,64V168a8,8,0,0,1-16,0V83.31L69.66,197.66a8,8,0,0,1'
      '-11.32-11.32L172.69,72H88a8,8,0,0,1,0-16H192A8,8,0,0,1,200,64Z"/></svg></span>')


def slugify(t):
    t = re.sub(r"&[a-z]+;", "", t.lower())
    return re.sub(r"[^a-z0-9]+", "-", t).strip("-")


def plain(t):
    return html.unescape(re.sub(r"<[^>]+>", "", t))


def size(rel):
    try:
        from PIL import Image
        return Image.open(ROOT / rel).size
    except Exception:
        return (1600, 900)


def thumb(i, photo, prefix):
    if photo:
        return f'<img src="{prefix}{photo}" alt="" loading="lazy" decoding="async">'
    return f'<i aria-hidden="true">{i:02d}</i>'


def section():
    tiles = []
    for c in WORK:
        b = f"assets/img/timeline/banners/{c['banner']}"
        w, h = size(b)
        li = "".join(f'<li>{thumb(i, p[3], "")}<span>{p[0]}</span></li>' for i, p in enumerate(c["projects"], 1))
        tiles.append(
            f'<a class="tile wtile reveal" href="projectpages/work-{c["slug"]}.html">'
            f'<div class="tile-img"><img src="{b}" width="{w}" height="{h}" alt="" loading="lazy" decoding="async"></div>'
            f'<div class="tile-body"><div class="meta"><span>{c["role"]}</span><span>{c["year"]}</span></div>'
            f'<h3><img class="wt-logo" src="assets/img/timeline/icons/{c["logo"]}" alt="" loading="lazy" decoding="async">{c["name"]}</h3>'
            f'<ul class="wt-list" aria-label="Projects">{li}</ul></div>{GO}</a>')
    return ('<!-- work:start (generated by tools/work_projects.py; edit the content there) -->\n'
            '<section class="sec" id="work" aria-labelledby="work-title">\n'
            '  <div class="wrap port-head reveal"><h2 class="h2" id="work-title">Work projects</h2>'
            '<p class="lead">Some of what I&rsquo;ve built at my internships. Most of it is under NDA, so these stay brief.</p></div>\n'
            '  <div class="wrap wgrid">' + "".join(tiles) + '</div>\n'
            '</section>\n<!-- work:end -->\n')


def page(c, prev, nxt, shell_top, shell_bottom):
    b = f"assets/img/timeline/banners/{c['banner']}"
    w, h = size(b)
    toc, secs = [], []
    secs.append(f'<section><p>{c["blurb"]} Most of this work is under NDA, so each project stays brief: '
                f'what it was, and a number where I&rsquo;m able to share one.</p></section>')
    for i, (t, d, fig, photo) in enumerate(c["projects"], 1):
        sid = slugify(t)
        toc.append(f'<a href="#{sid}">{t}</a>')
        f = (f'<p class="wstat"><b>{fig[0]}</b><span>{fig[1]}</span></p>' if fig else "")
        ph = ""
        if photo:
            pw, phh = size(photo)
            ph = (f'<figure class="media"><a href="../{photo}" data-lb data-alt="{html.escape(plain(t), quote=True)}">'
                  f'<img src="../{photo}" width="{pw}" height="{phh}" alt="{html.escape(plain(t), quote=True)}" loading="lazy" decoding="async"></a></figure>')
        secs.append(f'<section id="{sid}"><h2><span class="wnum">{i:02d}</span>{t}</h2>{ph}<p>{d}</p>{f}</section>')
    nav = (f'<nav class="wrap p-next" aria-label="More work projects">'
           f'<a href="work-{prev["slug"]}.html"><img src="../assets/img/timeline/banners/{prev["banner"]}" alt="" loading="lazy"><div><span>Previous</span><b>{prev["name"]}</b></div></a>'
           f'<a href="work-{nxt["slug"]}.html"><img src="../assets/img/timeline/banners/{nxt["banner"]}" alt="" loading="lazy"><div><span>Next</span><b>{nxt["name"]}</b></div></a></nav>')
    back = ('<a class="back" href="../index.html#work"><svg class="i" aria-hidden="true" focusable="false" '
            'xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="currentColor"><path d="M224,128a8,8,0,0,1-8,8H59.31l58.35,58.34a8,8,0,0,1'
            '-11.32,11.32l-72-72a8,8,0,0,1,0-11.32l72-72a8,8,0,0,1,11.32,11.32L59.31,120H216A8,8,0,0,1,224,128Z"/></svg> Work projects</a>')
    main = (f'<main>\n<div class="wrap p-head">\n  {back}\n  <h1 class="p-title">{c["name"]}</h1>\n'
            f'  <p class="p-sub">{c["role"]}</p>\n'
            f'  <div class="facts"><div class="fact"><span>When</span><p>{c["when"]}</p></div>'
            f'<div class="fact"><span>Where</span><p>{c["where"]}</p></div>'
            f'<div class="fact"><span>Projects</span><p>{len(c["projects"])}</p></div></div>\n'
            f'  <figure class="p-cover" style="margin-inline:0"><img src="../{b}" width="{w}" height="{h}" alt="{c["name"]}" fetchpriority="high"></figure>\n'
            f'</div><div class="wrap p-layout"><nav class="toc" aria-label="On this page">{"".join(toc)}</nav>'
            f'<article class="prose wprose">{"".join(secs)}</article></div>{nav}')
    title = f"{c['name']}: Work Projects | Timothy Cai"
    top = re.sub(r"<title>.*?</title>", f"<title>{title}</title>", shell_top, count=1)
    desc = html.escape(f"{c['role']} at {c['name']}: {plain(c['blurb'])}", quote=True)
    top = re.sub(r'(<meta name="description" content=")[^"]*', r"\g<1>" + desc, top, count=1)
    top = re.sub(r'(<meta property="og:title" content=")[^"]*', r"\g<1>" + html.escape(title, quote=True), top, count=1)
    top = re.sub(r'(<meta property="og:description" content=")[^"]*', r"\g<1>" + desc, top, count=1)
    top = top.replace("data-here=portfolio", "data-here=experience")
    return top + main + shell_bottom


def main():
    tpl = (ROOT / "projectpages/copilot.html").read_text(encoding="utf-8")
    shell_top, shell_bottom = tpl[:tpl.index("<main>")], tpl[tpl.index("</main>"):]

    idx_p = ROOT / "index.html"
    s = idx_p.read_text(encoding="utf-8")
    if "<!-- work:start" in s:
        s = re.sub(r"<!-- work:start.*?<!-- work:end -->\n", lambda m: section(), s, count=1, flags=re.S)
    else:
        anchor = '<section class="sec" id="portfolio"'
        assert s.count(anchor) == 1
        s = s.replace(anchor, section() + anchor)
    loc = '<a href="#portfolio" data-loc="portfolio" tabindex="-1">'
    if 'data-loc="work"' not in s:
        s = s.replace(loc, '<a href="#work" data-loc="work" tabindex="-1"><i></i><span>Work</span></a>' + loc)
    idx_p.write_text(s, encoding="utf-8")

    for k, c in enumerate(WORK):
        prev, nxt = WORK[k - 1], WORK[(k + 1) % len(WORK)]
        (ROOT / f"projectpages/work-{c['slug']}.html").write_text(
            page(c, prev, nxt, shell_top, shell_bottom), encoding="utf-8")

    # stylesheet cache tag on every page
    v = hashlib.md5((ROOT / "assets/css/site.css").read_bytes()).hexdigest()[:8]
    for f in [ROOT / "index.html", ROOT / "404.html", *sorted((ROOT / "projectpages").glob("*.html"))]:
        t = f.read_text(encoding="utf-8")
        t2 = re.sub(r"site\.css\?v=[0-9a-f]+", f"site.css?v={v}", t)
        if t2 != t:
            f.write_text(t2, encoding="utf-8")
    print(f"wrote the section, {len(WORK)} company pages, css v={v}")


if __name__ == "__main__":
    main()
