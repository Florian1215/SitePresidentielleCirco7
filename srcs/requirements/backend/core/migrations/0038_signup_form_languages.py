from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('core', '0037_zetkin_notifications'),
    ]

    operations = [
        migrations.AlterField(
            model_name='signupform',
            name='url',
            field=models.URLField(help_text='Ex. https://app.zetkin.org/o/1030/surveys/1234', verbose_name='formulaire Zetkin (français)'),
        ),
        migrations.AddField(
            model_name='signupform',
            name='url_en',
            field=models.URLField(blank=True, help_text='Vide : le formulaire en français.', verbose_name='formulaire Zetkin (anglais)'),
        ),
        migrations.AddField(
            model_name='signupform',
            name='url_de',
            field=models.URLField(blank=True, help_text='Vide : le formulaire en français.', verbose_name='formulaire Zetkin (allemand)'),
        ),
    ]
