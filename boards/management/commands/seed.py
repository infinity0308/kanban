from django.core.management.base import BaseCommand
from boards.models import Board, Column, Card


SEED = [
    {
        'name': 'Q3 PRODUCT PUSH',
        'accent': '#C8341A',
        'columns': [
            ('BACKLOG', [
                ('Audit onboarding copy',          'Bring voice closer to the field manual tone. Three pages deep.', 'COPY', 'NORMAL'),
                ('Self-host install wizard',       'Step-by-step for unix. Tested on debian + mac.',                   'FEATURE','HIGH'),
                ('Card cover images',              'Optional thumbnail via /upload. Reuse upload pipeline.',           'IDEA',  'LOW'),
                ('Refactor session middleware',    'Currently coupled to legacy auth header.',                        'TECH',  'NORMAL'),
            ]),
            ('IN PROGRESS', [
                ('Drag-and-drop persistence',      'Wire HTML5 DnD to /api/action/. Optimistic insert + reorder.',     'CORE',  'CRIT'),
                ('Print stylesheet',               'A4 + Letter. Avoid breaking boards across pages.',                  'POLISH','NORMAL'),
            ]),
            ('IN REVIEW', [
                ('Editorial theme tokens',         'Cream / ink / vermillion. Pass WCAG AA on body text.',             'DESIGN','NORMAL'),
            ]),
            ('SHIPPED', [
                ('Project skeleton',               'Django 6 + static. Boots clean.',                                  'INFRA', 'NORMAL'),
                ('Masthead & ticker',              'Sets the tone. Confetti for the soul.',                            'POLISH','LOW'),
            ]),
        ],
    },
    {
        'name': 'STUDIO OPS',
        'accent': '#4A5A2E',
        'columns': [
            ('INBOX', [
                ('Quarterly zine',                 'Submit by 15 Aug. Theme: restraint.',                              'ZINE',  'HIGH'),
                ('Print run #0427',                '500 copies, cream paper, vermillion ink.',                         'PRINT', 'NORMAL'),
            ]),
            ('DOING', [
                ('Office plant rotation',          'Ficus is plotting.',                                               'OPS',   'LOW'),
            ]),
            ('DONE', [
                ('Annual insurance renewal',       'Paid. Filed. Forgotten.',                                          'OPS',   'NORMAL'),
            ]),
        ],
    },
]


class Command(BaseCommand):
    help = 'seed the database with sample boards'

    def handle(self, *args, **opts):
        Board.objects.all().delete()
        for i, b in enumerate(SEED):
            board = Board.objects.create(name=b['name'], accent=b['accent'], order=i)
            for ci, (title, cards) in enumerate(b['columns']):
                col = Column.objects.create(board=board, title=title, order=ci)
                for oi, (t, body, tag, prio) in enumerate(cards):
                    Card.objects.create(column=col, title=t, body=body, tag=tag, priority=prio, order=oi)
        self.stdout.write(self.style.SUCCESS(f'seeded {Board.objects.count()} boards, {Column.objects.count()} columns, {Card.objects.count()} cards'))
