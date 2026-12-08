"""Berlin s'organise par quartier : les groupes d'action de Berlin (et de Potsdam) sont des « groupes de quartier »
rattachés à Berlin Insoumise.

Un groupe de quartier n'apparaît pas sur la carte de la circonscription : seulement sur la page de Berlin Insoumise,
dans la section « par quartier » (carte de Berlin, un point par groupe, lien vers sa page Action populaire).

Les groupes trouvés sur Action populaire dans Berlin ou à Potsdam sont rattachés automatiquement à l'import, et leur
quartier est deviné d'après leur nom (« Neukölln Insoumise » → Neukölln). Les deux restent modifiables dans l'admin.
"""
import unicodedata

#: Groupe qui rassemble les groupes de quartier (adresse de sa page : elle ne change pas s'il est renommé)
HUB_SLUG = "berlin-insoumise"

#: Berlin et Potsdam (latitude, longitude)
AREA = {"lat": (52.32, 52.69), "lng": (12.95, 13.80)}

#: Arrondissements de Berlin (et Potsdam), et le groupe des jeunes : identifiant (logo /kiez/<id>.webp, carte du site), nom, mots du nom
#: d'un groupe qui le désignent (sans accents, en minuscules)
DISTRICTS = [
    # Pas un arrondissement : le groupe des jeunes de toute la ville, mis en avant sous la carte (pas de point)
    ("jeunes", "Jeunes (toute la ville)", ["jeune", "jugend", "young", "youth"]),
    ("mitte", "Mitte", ["mitte", "wedding", "moabit", "tiergarten", "gesundbrunnen"]),
    ("friedrichshain-kreuzberg", "Friedrichshain-Kreuzberg", ["kreuzberg", "friedrichshain", "xberg", "fhain"]),
    ("pankow", "Pankow", ["pankow", "prenzlauer", "prenzlberg", "weissensee", "weißensee"]),
    ("charlottenburg-wilmersdorf", "Charlottenburg-Wilmersdorf", ["charlottenburg", "wilmersdorf"]),
    ("spandau", "Spandau", ["spandau"]),
    ("steglitz-zehlendorf", "Steglitz-Zehlendorf", ["steglitz", "zehlendorf"]),
    ("tempelhof-schoeneberg", "Tempelhof-Schöneberg", ["tempelhof", "schoneberg", "schoeneberg"]),
    ("neukoelln", "Neukölln", ["neukolln", "neukoelln"]),
    ("treptow-koepenick", "Treptow-Köpenick", ["treptow", "kopenick", "koepenick"]),
    ("marzahn-hellersdorf", "Marzahn-Hellersdorf", ["marzahn", "hellersdorf"]),
    ("lichtenberg", "Lichtenberg", ["lichtenberg"]),
    ("reinickendorf", "Reinickendorf", ["reinickendorf"]),
    ("potsdam", "Potsdam", ["potsdam"]),
]
DISTRICT_CHOICES = [(code, name) for code, name, _ in DISTRICTS]


def _fold(text):
    text = unicodedata.normalize("NFD", text or "").encode("ascii", "ignore").decode()
    return text.casefold()


def detect_district(*texts):
    """Quartier d'après le nom (ou la ville) du groupe ; "" si aucun ne correspond."""
    folded = " ".join(_fold(t) for t in texts)
    for code, _, words in DISTRICTS:
        if any(_fold(w) in folded for w in words):
            return code
    return ""


def in_area(latitude, longitude):
    return AREA["lat"][0] <= latitude <= AREA["lat"][1] and AREA["lng"][0] <= longitude <= AREA["lng"][1]


def attach_neighborhood(group, hub=None):
    """Rattache un groupe nouvellement importé à Berlin Insoumise s'il est à Berlin ou Potsdam (sans enregistrer).
    Renvoie True s'il a été rattaché."""
    from .models import ActionGroup

    hub = hub if hub is not None else ActionGroup.objects.filter(slug=HUB_SLUG).first()
    if hub is None or group.parent_id or (group.pk and group.pk == hub.pk) or group.slug == HUB_SLUG:
        return False
    if not in_area(group.latitude, group.longitude):
        return False
    group.parent = hub
    group.district = group.district or detect_district(group.name, group.city)
    return True
