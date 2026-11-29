"""Génère src/data/livre.json : chapitres et mesures de L'Avenir en commun, lus sur https://melenchon2027.fr/programme/livre/.

Usage :

    python3 scripts/build_livre.py src/data/livre.json

Chaque chapitre du site est découpé en sections : un titre (h3), un texte, une « mesure clé », puis la liste des mesures.
Les titres et introductions des six parties, et les urgences de l'accueil, restent dans src/data/programme.data.ts
(le script affiche le nombre de mesures de chaque partie, à reporter dans `count`).
"""
import html
import json
import re
import sys
import urllib.request

BASE = "https://melenchon2027.fr/programme/livre"
# (adresse de la partie sur le site, ancre sur notre page Programme, nombre de chapitres)
PARTS = [
    ("pour-une-bifurcation-ecologique-et-sociale", "ecologie", 3),
    ("une-economie-au-service-des-besoins", "economie", 3),
    ("mettre-en-securite-sociale", "securite-sociale", 4),
    ("le-gout-du-futur-aux-nouvelles-frontieres-de-l-humanite", "futur", 7),
    ("fonder-la-6e-republique", "6e-republique", 3),
    ("un-monde-ordonne", "monde", 3),
]


def get(url):
    request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(request, timeout=30) as response:
        page = response.read().decode("utf-8")
    return re.sub(r"(?s)<(script|style|svg|noscript)[^>]*>.*?</\1>", "", page)


def text(fragment):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", fragment))).replace("­", "").strip()


def chapter(page):
    title = text(re.search(r'(?s)<h1 id="chapitre\d+">(.*?)</h1>', page).group(1))
    body = page[page.find("chapitre_sections"):]
    sections = []
    for section in re.findall(r"(?s)<section>(.*?)</section>", body):
        heading = re.search(r"(?s)<h3[^>]*>(.*?)</h3>", section)
        if not heading:
            continue
        key = re.search(r'(?s)<div class="mesure-cle">.*?<p>(.*?)</p>', section)
        sections.append({
            "title": text(heading.group(1)),
            "intro": " ".join(text(p) for p in re.findall(r'(?s)<p class="wp-block-paragraph">(.*?)</p>', section)),
            "key": text(key.group(1)) if key else "",
            "mesures": [text(m) for m in re.findall(r"(?s)<li class='mesure'>(.*?)</li>", section)],
        })
    return {"title": re.sub(r"^Chapitre \d+\s*:\s*", "", title), "sections": sections}


def main(out):
    livre = []
    for path, slug, count in PARTS:
        chapters = [chapter(get(f"{BASE}/{path}/chapitre{i}")) for i in range(1, count + 1)]
        livre.append({"slug": slug, "chapters": chapters})
        total = sum(len(s["mesures"]) + bool(s["key"]) for c in chapters for s in c["sections"])
        print(f"{slug} : {len(chapters)} chapitres, {total} mesures")
    with open(out, "w", encoding="utf-8") as f:
        json.dump(livre, f, ensure_ascii=False, separators=(",", ":"))


if __name__ == "__main__":
    main(sys.argv[1])
