from django.http import JsonResponse, HttpResponseBadRequest
from django.shortcuts import render, get_object_or_404
from django.views.decorators.http import require_POST
from django.views.decorators.csrf import csrf_exempt
import json

from .models import Board, Column, Card, Subtask


def index(request):
    boards = Board.objects.prefetch_related('columns__cards__subtasks').all()
    return render(request, 'boards/index.html', {'boards': boards})


def board_state(request, pk):
    board = get_object_or_404(Board.objects.prefetch_related('columns__cards__subtasks'), pk=pk)
    data = {
        'id': board.id,
        'name': board.name,
        'accent': board.accent,
        'columns': [
            {
                'id': c.id,
                'title': c.title,
                'wip_limit': c.wip_limit,
                'order': c.order,
                'cards': [
                    {
                        'id': card.id,
                        'title': card.title,
                        'body': card.body,
                        'tag': card.tag,
                        'priority': card.priority,
                        'due_date': card.due_date.strftime('%Y-%m-%d') if card.due_date else None,
                        'order': card.order,
                        'subtasks': [
                            {
                                'id': st.id,
                                'title': st.title,
                                'done': st.done,
                                'order': st.order,
                            }
                            for st in card.subtasks.all()
                        ],
                    }
                    for card in c.cards.all()
                ],
            }
            for c in board.columns.all()
        ],
    }
    return JsonResponse(data)


@csrf_exempt
@require_POST
def api_action(request):
    try:
        payload = json.loads(request.body or '{}')
    except json.JSONDecodeError:
        return HttpResponseBadRequest('invalid json')

    action = payload.get('action')

    if action == 'create_board':
        b = Board.objects.create(name=payload.get('name', 'UNTITLED'),
                                 accent=payload.get('accent', '#FF3B30'))
        return JsonResponse({'ok': True, 'id': b.id})

    if action == 'delete_board':
        Board.objects.filter(pk=payload['id']).delete()
        return JsonResponse({'ok': True})

    if action == 'create_column':
        c = Column.objects.create(board_id=payload['board_id'],
                                  title=payload.get('title', 'NEW LANE'),
                                  order=payload.get('order', 0))
        return JsonResponse({'ok': True, 'id': c.id})

    if action == 'update_column':
        Column.objects.filter(pk=payload['id']).update(
            title=payload.get('title', 'LANE'),
            wip_limit=payload.get('wip_limit', 0)
        )
        return JsonResponse({'ok': True})

    if action == 'delete_column':
        Column.objects.filter(pk=payload['id']).delete()
        return JsonResponse({'ok': True})

    if action == 'create_card':
        card = Card.objects.create(
            column_id=payload['column_id'],
            title=payload.get('title', 'NEW ITEM'),
            body=payload.get('body', ''),
            tag=payload.get('tag', ''),
            priority=payload.get('priority', 'NORMAL'),
            due_date=payload.get('due_date') or None,
            order=payload.get('order', 0),
        )
        return JsonResponse({'ok': True, 'id': card.id})

    if action == 'update_card':
        Card.objects.filter(pk=payload['id']).update(
            title=payload.get('title', ''),
            body=payload.get('body', ''),
            tag=payload.get('tag', ''),
            priority=payload.get('priority', 'NORMAL'),
            due_date=payload.get('due_date') or None,
        )
        return JsonResponse({'ok': True})

    if action == 'delete_card':
        Card.objects.filter(pk=payload['id']).delete()
        return JsonResponse({'ok': True})

    if action == 'reorder_cards':
        col_id = payload['column_id']
        order = payload.get('order', [])
        for idx, card_id in enumerate(order):
            Card.objects.filter(pk=card_id, column_id=col_id).update(order=idx)
        return JsonResponse({'ok': True})

    if action == 'move_card':
        card = get_object_or_404(Card, pk=payload['card_id'])
        card.column_id = payload['to_column_id']
        card.save()
        order = payload.get('order', [])
        for idx, card_id in enumerate(order):
            Card.objects.filter(pk=card_id, column_id=payload['to_column_id']).update(order=idx)
        return JsonResponse({'ok': True})

    if action == 'create_subtask':
        st = Subtask.objects.create(
            card_id=payload['card_id'],
            title=payload.get('title', 'New subtask'),
            done=payload.get('done', False),
            order=payload.get('order', 0)
        )
        return JsonResponse({'ok': True, 'id': st.id})

    if action == 'update_subtask':
        Subtask.objects.filter(pk=payload['id']).update(
            title=payload.get('title', ''),
            done=payload.get('done', False)
        )
        return JsonResponse({'ok': True})

    if action == 'delete_subtask':
        Subtask.objects.filter(pk=payload['id']).delete()
        return JsonResponse({'ok': True})

    if action == 'reorder_subtasks':
        order = payload.get('order', [])
        for idx, st_id in enumerate(order):
            Subtask.objects.filter(pk=st_id, card_id=payload['card_id']).update(order=idx)
        return JsonResponse({'ok': True})

    return HttpResponseBadRequest('unknown action')
