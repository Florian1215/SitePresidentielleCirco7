from django.core.management.base import BaseCommand
from django.db import transaction

from core.action_populaire import fetch_groups
from core.berlin import HUB_SLUG, attach_neighborhood
from core.models import ActionGroup


class Command(BaseCommand):
    help = (
        "Importe ou met à jour les groupes d'action de la circonscription depuis Action populaire. "
        "Les groupes masqués dans l'admin restent masqués ; rien n'est supprimé."
    )

    def handle(self, *args, **options):
        groups = fetch_groups()
        created = updated = 0
        hub = ActionGroup.objects.filter(slug=HUB_SLUG).first()
        with transaction.atomic():
            for ap_id, data in groups.items():
                group, was_created = ActionGroup.objects.update_or_create(ap_id=ap_id, defaults=data)
                # Nouveau groupe à Berlin ou Potsdam : groupe de quartier de Berlin Insoumise (les déjà connus gardent
                # le rattachement choisi dans l'admin)
                if was_created and attach_neighborhood(group, hub):
                    group.save(update_fields=["parent", "district"])
                created += was_created
                updated += not was_created
        self.stdout.write(self.style.SUCCESS(
            f"{len(groups)} groupes trouvés sur Action populaire : {created} ajoutés, {updated} mis à jour."
        ))
