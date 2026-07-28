/* ============================================================
   FIELD MANUAL KANBAN — drag/drop + REST sync
   ============================================================ */

const $  = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => Array.from(root.querySelectorAll(s));

const state = {
  activeBoard: null,
  pendingColumn: null,
  pendingCardColumn: null,
  pendingCardEdit: null,        // { id, title, body, tag, priority }
  pendingColumnDialogBoard: null,
  pendingAccent: '#C8341A',
};

// ------------------------------------------------------------
// today string
// ------------------------------------------------------------
(function today(){
  const d = new Date();
  const opts = { weekday:'long', day:'2-digit', month:'short', year:'numeric'};
  $('#today').textContent = d.toLocaleDateString('en-GB', opts).toLowerCase();
})();

// ------------------------------------------------------------
// toast
// ------------------------------------------------------------
function toast(msg){
  const t = document.createElement('div');
  t.className = 'toast';
  t.innerHTML = msg;
  $('#toasts').appendChild(t);
  setTimeout(() => { t.style.opacity = '0'; t.style.transition = 'opacity .3s'; }, 2400);
  setTimeout(() => t.remove(), 2800);
}

// ------------------------------------------------------------
// API
// ------------------------------------------------------------
async function api(payload){
  try {
    const r = await fetch('/api/action/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return await r.json();
  } catch (e) {
    console.error(e);
    toast('!! network error');
  }
}

// ------------------------------------------------------------
// BOARD TABS
// ------------------------------------------------------------
$$('.board-tab').forEach(tab => {
  tab.addEventListener('click', e => {
    if (e.target.dataset.delBoard) return;
    const id = tab.dataset.board;
    state.activeBoard = id;
    $$('.board-tab').forEach(t => t.classList.toggle('active', t === tab));
    $$('.board').forEach(b => b.style.display = (b.dataset.board === id) ? '' : 'none');
  });
  // set first
  if (!state.activeBoard) state.activeBoard = tab.dataset.board;
});

$$('[data-del-board]').forEach(btn => {
  btn.addEventListener('click', async e => {
    e.stopPropagation();
    if (!confirm('delete this board and all its content?')) return;
    await api({ action: 'delete_board', id: +btn.dataset.delBoard });
    location.reload();
  });
});

$('#addBoardTab').addEventListener('click', openBoardDialog);

// ------------------------------------------------------------
// BOARD DIALOG
// ------------------------------------------------------------
function openBoardDialog(){
  $('#boardName').value = '';
  state.pendingAccent = '#C8341A';
  $$('#swatches button').forEach(b => b.classList.toggle('active', b.dataset.c === state.pendingAccent));
  $('#boardDialog').classList.add('open');
  setTimeout(() => $('#boardName').focus(), 30);
}
$$('#swatches button').forEach(b => {
  b.addEventListener('click', () => {
    state.pendingAccent = b.dataset.c;
    $$('#swatches button').forEach(x => x.classList.toggle('active', x === b));
  });
});
$('#confirmBoard').addEventListener('click', async () => {
  const name = $('#boardName').value.trim();
  if (!name) { toast('!! name required'); return; }
  const r = await api({ action:'create_board', name, accent: state.pendingAccent });
  if (r && r.ok) location.reload();
});

// ------------------------------------------------------------
// CARD DIALOG (new / edit)
// ------------------------------------------------------------
function openCardDialog(opts = {}){
  state.pendingCardColumn = opts.columnId || null;
  state.pendingCardEdit = opts.edit || null;
  $('#cardTitle').value = opts.edit ? opts.edit.title : '';
  $('#cardBody').value  = opts.edit ? opts.edit.body  : '';
  $('#cardTag').value   = opts.edit ? opts.edit.tag   : '';
  $('#cardPriority').value = opts.edit ? opts.edit.priority : 'NORMAL';
  $('#cardDialogMode').textContent = opts.edit ? 'edit' : 'new';
  $('#cardDialog').classList.add('open');
  setTimeout(() => $('#cardTitle').focus(), 30);
}
$('#confirmCard').addEventListener('click', async () => {
  const title = $('#cardTitle').value.trim();
  if (!title) { toast('!! title required'); return; }
  const payload = {
    title,
    body: $('#cardBody').value,
    tag: $('#cardTag').value.trim().toUpperCase(),
    priority: $('#cardPriority').value,
  };
  if (state.pendingCardEdit) {
    payload.action = 'update_card';
    payload.id = state.pendingCardEdit.id;
  } else {
    payload.action = 'create_card';
    payload.column_id = state.pendingCardColumn;
  }
  const r = await api(payload);
  if (r && r.ok) location.reload();
});

// ------------------------------------------------------------
// COLUMN DIALOG
// ------------------------------------------------------------
function openColumnDialog(boardId){
  state.pendingColumnDialogBoard = boardId;
  $('#columnTitle').value = '';
  $('#columnDialog').classList.add('open');
  setTimeout(() => $('#columnTitle').focus(), 30);
}
$('#confirmColumn').addEventListener('click', async () => {
  const title = $('#columnTitle').value.trim();
  if (!title) { toast('!! title required'); return; }
  const r = await api({ action:'create_column', board_id: state.pendingColumnDialogBoard, title });
  if (r && r.ok) location.reload();
});

// ------------------------------------------------------------
// close dialogs
// ------------------------------------------------------------
$$('[data-close]').forEach(b => b.addEventListener('click', () => {
  b.closest('.scrim').classList.remove('open');
}));
$$('.scrim').forEach(s => s.addEventListener('click', e => {
  if (e.target === s) s.classList.remove('open');
}));

// ------------------------------------------------------------
// card create / edit / delete  (delegated)
// ------------------------------------------------------------
document.addEventListener('click', e => {
  const addCardBtn = e.target.closest('[data-add-card]');
  if (addCardBtn) { openCardDialog({ columnId: +addCardBtn.dataset.addCard }); return; }

  const addColBtn = e.target.closest('[data-add-column]');
  if (addColBtn) { openColumnDialog(+addColBtn.dataset.addColumn); return; }

  const delColBtn = e.target.closest('[data-del-column]');
  if (delColBtn) {
    if (!confirm('delete this column and its cards?')) return;
    api({ action:'delete_column', id: +delColBtn.dataset.delColumn }).then(() => location.reload());
    return;
  }

  const editBtn = e.target.closest('[data-edit-card]');
  if (editBtn) {
    const cardEl = editBtn.closest('.card');
    openCardDialog({
      edit: {
        id: +editBtn.dataset.editCard,
        title: cardEl.querySelector('.card-title').textContent,
        body:  cardEl.querySelector('.card-body').textContent,
        tag:   (cardEl.querySelector('.card-tag')||{}).textContent || '',
        priority: (cardEl.className.match(/priority-(\w+)/)||[])[1] || 'NORMAL',
      }
    });
    return;
  }

  const delBtn = e.target.closest('[data-del-card]');
  if (delBtn) {
    if (!confirm('delete this card?')) return;
    api({ action:'delete_card', id: +delBtn.dataset.delCard }).then(() => location.reload());
    return;
  }
});

// command bar buttons
$('#newCardBtn').addEventListener('click', () => {
  // open in the first column of the active board
  const board = $(`.board[data-board="${state.activeBoard}"]`);
  const col = board && board.querySelector('.cards');
  if (!col) return toast('!! no column');
  openCardDialog({ columnId: +col.dataset.column });
});
$('#newColumnBtn').addEventListener('click', () => openColumnDialog(+state.activeBoard));
$('#newBoardBtn').addEventListener('click', openBoardDialog);

// ------------------------------------------------------------
// SEARCH
// ------------------------------------------------------------
$('#searchInput').addEventListener('input', e => {
  const q = e.target.value.toLowerCase().trim();
  $$('.card').forEach(c => {
    const txt = c.textContent.toLowerCase();
    c.style.display = (!q || txt.includes(q)) ? '' : 'none';
  });
});

// ------------------------------------------------------------
// KEYBOARD
// ------------------------------------------------------------
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') $$('.scrim.open').forEach(s => s.classList.remove('open'));
  if ((e.key === '/' || e.key === 's') && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA') {
    e.preventDefault(); $('#searchInput').focus();
  }
  if (e.key === 'n' && !e.metaKey && !e.ctrlKey && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA') {
    $('#newCardBtn').click();
  }
  if (e.key === 'b' && !e.metaKey && !e.ctrlKey && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA') {
    openBoardDialog();
  }
});

// ============================================================
//  DRAG & DROP — HTML5 native
// ============================================================
let dragId = null;
let placeholder = null;
let lastOver = null;

document.addEventListener('dragstart', e => {
  const card = e.target.closest('.card');
  if (!card) return;
  dragId = +card.dataset.card;
  card.classList.add('dragging');
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', String(dragId));
});

document.addEventListener('dragend', e => {
  const card = e.target.closest('.card');
  if (card) card.classList.remove('dragging');
  $$('.cards').forEach(c => c.classList.remove('drop-target'));
  $$('.column').forEach(c => c.classList.remove('drop-target'));
  if (placeholder) { placeholder.remove(); placeholder = null; }
  dragId = null; lastOver = null;
});

function makePlaceholder(){
  const d = document.createElement('div');
  d.className = 'dropzone-marker show';
  return d;
}

function getInsertionIndex(container, y){
  const cards = Array.from(container.querySelectorAll('.card:not(.dragging)'));
  for (let i = 0; i < cards.length; i++) {
    const r = cards[i].getBoundingClientRect();
    if (y < r.top + r.height / 2) return i;
  }
  return cards.length;
}

document.addEventListener('dragover', e => {
  const cardsEl = e.target.closest('.cards');
  if (!cardsEl) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  if (lastOver !== cardsEl) {
    $$('.cards').forEach(c => c.classList.remove('drop-target'));
    cardsEl.classList.add('drop-target');
    lastOver = cardsEl;
  }
  // position placeholder
  const idx = getInsertionIndex(cardsEl, e.clientY);
  if (placeholder && placeholder.parentNode !== cardsEl) {
    placeholder.remove(); placeholder = null;
  }
  if (!placeholder) {
    placeholder = makePlaceholder();
    cardsEl.appendChild(placeholder);
  }
  const ref = cardsEl.querySelectorAll('.card:not(.dragging)')[idx];
  if (ref) cardsEl.insertBefore(placeholder, ref);
  else cardsEl.appendChild(placeholder);
});

document.addEventListener('drop', async e => {
  const cardsEl = e.target.closest('.cards');
  if (!cardsEl || dragId == null) return;
  e.preventDefault();
  const toColumnId = +cardsEl.dataset.column;
  const idx = getInsertionIndex(cardsEl, e.clientY);
  if (placeholder) { placeholder.remove(); placeholder = null; }

  // build final order for that column
  const ids = Array.from(cardsEl.querySelectorAll('.card:not(.dragging)')).map(c => +c.dataset.card);
  ids.splice(idx, 0, dragId);

  // optimistic: insert DOM
  const dragged = document.querySelector(`.card[data-card="${dragId}"]`);
  if (dragged) {
    const ref = cardsEl.querySelectorAll('.card')[idx];
    if (ref) cardsEl.insertBefore(dragged, ref); else cardsEl.appendChild(dragged);
  }

  // persist
  await api({ action: 'move_card', card_id: dragId, to_column_id: toColumnId, order: ids });
  await api({ action: 'reorder_cards', column_id: toColumnId, order: ids });
  toast(`moved → column ${String(toColumnId).padStart(2,'0')} <em>OK</em>`);
});

// prevent column containers from hijacking drops visually
$$('.column').forEach(col => {
  col.addEventListener('dragover', e => {
    if (!e.target.closest('.cards')) {
      e.preventDefault();
      col.classList.add('drop-target');
    }
  });
  col.addEventListener('dragleave', e => {
    if (!col.contains(e.relatedTarget)) col.classList.remove('drop-target');
  });
  col.addEventListener('drop', e => {
    if (!e.target.closest('.cards')) col.classList.remove('drop-target');
  });
});

// init: ensure first board visible
$$('.board').forEach((b, i) => { if (i > 0) b.style.display = 'none'; });

// expose a tiny test hook
window.__kanban = { state, api };
