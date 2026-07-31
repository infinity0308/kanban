from django.test import TestCase, Client
from django.urls import reverse
from .models import Board, Column, Card, Subtask
import json
import datetime


class KanbanBackendTests(TestCase):
    def setUp(self):
        self.client = Client()
        self.board = Board.objects.create(name="Test Board", accent="#C8341A")
        self.column1 = Column.objects.create(board=self.board, title="Lane 1", wip_limit=2, order=0)
        self.column2 = Column.objects.create(board=self.board, title="Lane 2", wip_limit=0, order=1)
        self.card = Card.objects.create(
            column=self.column1,
            title="Card 1",
            body="Description 1",
            tag="BUG",
            priority="HIGH",
            due_date=datetime.date(2026, 8, 1),
            order=0
        )

    def test_board_state_serialization(self):
        url = reverse('boards:board_state', args=[self.board.pk])
        response = self.client.get(url)
        self.assertEqual(response.status_code, 200)
        
        data = response.json()
        self.assertEqual(data['id'], self.board.id)
        self.assertEqual(data['name'], self.board.name)
        
        columns = data['columns']
        self.assertEqual(len(columns), 2)
        self.assertEqual(columns[0]['title'], "Lane 1")
        self.assertEqual(columns[0]['wip_limit'], 2)
        
        cards = columns[0]['cards']
        self.assertEqual(len(cards), 1)
        self.assertEqual(cards[0]['title'], "Card 1")
        self.assertEqual(cards[0]['tag'], "BUG")
        self.assertEqual(cards[0]['due_date'], "2026-08-01")
        self.assertEqual(len(cards[0]['subtasks']), 0)

    def test_create_subtask_api(self):
        url = reverse('boards:api_action')
        payload = {
            'action': 'create_subtask',
            'card_id': self.card.id,
            'title': 'Verify edge cases',
            'done': False,
            'order': 0
        }
        response = self.client.post(url, json.dumps(payload), content_type='application/json')
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()['ok'])
        
        subtask_id = response.json()['id']
        subtask = Subtask.objects.get(pk=subtask_id)
        self.assertEqual(subtask.title, 'Verify edge cases')
        self.assertFalse(subtask.done)
        self.assertEqual(subtask.card_id, self.card.id)

    def test_update_subtask_api(self):
        subtask = Subtask.objects.create(card=self.card, title="Old Subtask", done=False, order=0)
        url = reverse('boards:api_action')
        payload = {
            'action': 'update_subtask',
            'id': subtask.id,
            'title': 'New Subtask Title',
            'done': True
        }
        response = self.client.post(url, json.dumps(payload), content_type='application/json')
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()['ok'])
        
        subtask.refresh_from_db()
        self.assertEqual(subtask.title, 'New Subtask Title')
        self.assertTrue(subtask.done)

    def test_delete_subtask_api(self):
        subtask = Subtask.objects.create(card=self.card, title="To Delete", done=False, order=0)
        url = reverse('boards:api_action')
        payload = {
            'action': 'delete_subtask',
            'id': subtask.id
        }
        response = self.client.post(url, json.dumps(payload), content_type='application/json')
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()['ok'])
        self.assertFalse(Subtask.objects.filter(pk=subtask.id).exists())

    def test_update_column_settings_api(self):
        url = reverse('boards:api_action')
        payload = {
            'action': 'update_column',
            'id': self.column1.id,
            'title': 'Lane 1 Updated',
            'wip_limit': 5
        }
        response = self.client.post(url, json.dumps(payload), content_type='application/json')
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()['ok'])
        
        self.column1.refresh_from_db()
        self.assertEqual(self.column1.title, 'Lane 1 Updated')
        self.assertEqual(self.column1.wip_limit, 5)

    def test_update_card_with_due_date_api(self):
        url = reverse('boards:api_action')
        payload = {
            'action': 'update_card',
            'id': self.card.id,
            'title': 'Card 1 Updated',
            'body': 'Body updated',
            'tag': 'FIX',
            'priority': 'CRIT',
            'due_date': '2026-09-10'
        }
        response = self.client.post(url, json.dumps(payload), content_type='application/json')
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()['ok'])
        
        self.card.refresh_from_db()
        self.assertEqual(self.card.title, 'Card 1 Updated')
        self.assertEqual(self.card.tag, 'FIX')
        self.assertEqual(self.card.priority, 'CRIT')
        self.assertEqual(self.card.due_date, datetime.date(2026, 9, 10))
