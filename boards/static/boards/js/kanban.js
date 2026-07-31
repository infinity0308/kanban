/* ============================================================
   FIELD MANUAL KANBAN — drag/drop + REST sync + advanced features
   ============================================================ */

const $  = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => Array.from(root.querySelectorAll(s));

const state = {
  activeBoard: null,
  boardData: null,              // cached board state from API
  pendingColumn: null,
  pendingCardColumn: null,
  pendingCardEdit: null,        // { id, title, body, tag, priority, due_date }
  pendingColumnDialogBoard: null,
  pendingAccent: '#C8341A',
  editingColumnId: null,
  filters: {
    priority: null,
    overdue: false,
    tags: new Set(),
  },
  undoStack: [],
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
// toast with Undo support
// ------------------------------------------------------------
function toast(msg, onUndo = null){
  // Remove existing toasts of same action to prevent stacking issues
  $$('.toast').forEach(t => {
    if (onUndo && t.querySelector('.btn-undo')) t.remove();
  });

  const t = document.createElement('div');
  t.className = 'toast';
  t.innerHTML = msg;

  if (onUndo) {
    const btn = document.createElement('button');
    btn.className = 'btn-undo';
    btn.textContent = 'undo';
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      btn.disabled = true;
      btn.textContent = 'restoring...';
      await onUndo();
      t.remove();
    });
    t.appendChild(btn);
  }

  $('#toasts').appendChild(t);
  setTimeout(() => { t.style.opacity = '0'; t.style.transition = 'opacity .3s'; }, onUndo ? 6000 : 2800);
  setTimeout(() => t.remove(), onUndo ? 6400 : 3200);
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
// BOARD STATE CACHE & ENHANCEMENTS
// ------------------------------------------------------------
async function fetchActiveBoardData() {
  if (!state.activeBoard) return;
  try {
    const res = await fetch(`/api/state/${state.activeBoard}/`);
    state.boardData = await res.json();
    updateWipLimits();
    renderCardSubtaskProgress();
    populateFilterTags();
    applyFilters();
  } catch (e) {
    console.error("Error fetching board state:", e);
  }
}

// ------------------------------------------------------------
// WIP LIMIT ENFORCEMENT
// ------------------------------------------------------------
function updateWipLimits() {
  if (!state.boardData) return;
  state.boardData.columns.forEach(colData => {
    const colEl = $(`.column[data-column="${colData.id}"]`);
    if (!colEl) return;

    // WIP limit evaluation should count all cards in the DOM belonging to this column
    const cardsContainer = colEl.querySelector('.cards');
    const totalCards = cardsContainer ? cardsContainer.querySelectorAll('.card').length : 0;
    const limit = parseInt(colEl.dataset.wipLimit) || 0;

    const badge = colEl.querySelector('.wip-badge');
    if (limit > 0) {
      if (badge) {
        badge.innerHTML = `(wip: <span class="cur-count">${totalCards}</span>/${limit})`;
        badge.style.display = '';
      }
      if (totalCards > limit) {
        colEl.classList.add('wip-exceeded');
      } else {
        colEl.classList.remove('wip-exceeded');
      }
    } else {
      if (badge) badge.style.display = 'none';
      colEl.classList.remove('wip-exceeded');
    }
  });
}

// ------------------------------------------------------------
// RENDER SUBTASK PROGRESS
// ------------------------------------------------------------
function renderCardSubtaskProgress() {
  if (!state.boardData) return;
  state.boardData.columns.forEach(col => {
    col.cards.forEach(card => {
      const cardEl = $(`.card[data-card="${card.id}"]`);
      if (!cardEl) return;

      const progressContainer = cardEl.querySelector('.card-subtask-progress');
      if (!progressContainer) return;

      if (card.subtasks && card.subtasks.length > 0) {
        const total = card.subtasks.length;
        const done = card.subtasks.filter(s => s.done).length;
        const percent = Math.round((done / total) * 100);

        progressContainer.innerHTML = `
          <div class="fraction">
            <span>⚬ checklist</span>
            <span>${done}/${total} done</span>
          </div>
          <div class="bar">
            <i style="width: ${percent}%"></i>
          </div>
        `;
        progressContainer.style.display = '';
      } else {
        progressContainer.innerHTML = '';
        progressContainer.style.display = 'none';
      }
    });
  });
}

// ------------------------------------------------------------
// TAG CLOUD FOR FILTERS
// ------------------------------------------------------------
function populateFilterTags() {
  if (!state.boardData) return;
  const tags = new Set();
  state.boardData.columns.forEach(col => {
    col.cards.forEach(card => {
      if (card.tag) tags.add(card.tag.toUpperCase());
    });
  });

  const listContainer = $('#filterTagsList');
  if (!listContainer) return;
  listContainer.innerHTML = '';

  if (tags.size === 0) {
    listContainer.innerHTML = '<span style="opacity: 0.5; font-style: italic;">none</span>';
    return;
  }

  tags.forEach(tag => {
    const chip = document.createElement('span');
    chip.className = `filter-tag-chip ${state.filters.tags.has(tag) ? 'active' : ''}`;
    chip.textContent = tag;
    chip.addEventListener('click', () => {
      if (state.filters.tags.has(tag)) {
        state.filters.tags.delete(tag);
        chip.classList.remove('active');
      } else {
        state.filters.tags.add(tag);
        chip.classList.add('active');
      }
      applyFilters();
    });
    listContainer.appendChild(chip);
  });
}

// ------------------------------------------------------------
// FILTER LOGIC
// ------------------------------------------------------------
function applyFilters() {
  const q = $('#searchInput').value.toLowerCase().trim();
  const fPrio = state.filters.priority;
  const fOverdue = state.filters.overdue;
  const fTags = state.filters.tags;
  const todayStr = new Date().toISOString().split('T')[0];

  let activeFilterCount = 0;
  if (q) activeFilterCount++;
  if (fPrio) activeFilterCount++;
  if (fOverdue) activeFilterCount++;
  if (fTags.size > 0) activeFilterCount++;

  if (activeFilterCount > 0) {
    $('#filterClearBtn').style.display = '';
  } else {
    $('#filterClearBtn').style.display = 'none';
  }

  // Filter Cards
  $$('.card').forEach(cardEl => {
    const cardId = +cardEl.dataset.card;
    const title = cardEl.querySelector('.card-title').textContent.toLowerCase();
    const body = cardEl.querySelector('.card-body').textContent.toLowerCase();
    const tag = (cardEl.dataset.tag || '').toUpperCase();
    const prio = cardEl.dataset.prio;
    const due = cardEl.dataset.due || '';

    let match = true;

    // Search Query
    if (q && !title.includes(q) && !body.includes(q)) {
      match = false;
    }
    // Priority
    if (fPrio && prio !== fPrio) {
      match = false;
    }
    // Overdue
    if (fOverdue) {
      if (!due || due >= todayStr) {
        match = false;
      }
    }
    // Tags
    if (fTags.size > 0 && !fTags.has(tag)) {
      match = false;
    }

    cardEl.style.display = match ? '' : 'none';
  });

  // Update Column Item Counts & Metadata dynamically based on filters
  $$('.column').forEach(colEl => {
    const cardsContainer = colEl.querySelector('.cards');
    if (!cardsContainer) return;

    const allCards = cardsContainer.querySelectorAll('.card');
    const visibleCards = cardsContainer.querySelectorAll('.card:not([style*="display: none"])');
    
    // WIP Warning should always count all cards in lane (to adhere to hard WIP limit rules)
    // Metadata item count shows active filter results vs total
    const colId = colEl.dataset.column;
    const countEl = colEl.querySelector('.item-count');
    if (countEl) {
      if (activeFilterCount > 0) {
        countEl.textContent = `${visibleCards.length}/${allCards.length} items`;
      } else {
        countEl.textContent = `${allCards.length} items`;
      }
    }

    const progressInner = colEl.querySelector('.column-meta .bar > i');
    if (progressInner) {
      const percentage = allCards.length > 0 ? Math.min(100, Math.round((visibleCards.length / allCards.length) * 100)) : 0;
      progressInner.style.setProperty('--p', `${percentage}%`);
    }
  });

  // Evaluate due date stamp badges
  $$('.card-due-badge').forEach(badge => {
    const dueStr = badge.dataset.due;
    if (!dueStr) return;
    badge.classList.remove('overdue', 'today');
    if (dueStr < todayStr) {
      badge.classList.add('overdue');
      badge.textContent = 'overdue';
    } else if (dueStr === todayStr) {
      badge.classList.add('today');
      badge.textContent = 'today';
    }
  });
}

// ------------------------------------------------------------
// FILTER BUTTON HANDLERS
// ------------------------------------------------------------
$$('.filter-btn[data-prio]').forEach(btn => {
  btn.addEventListener('click', () => {
    const prio = btn.dataset.prio;
    if (state.filters.priority === prio) {
      state.filters.priority = null;
      btn.classList.remove('active');
    } else {
      state.filters.priority = prio;
      $$('.filter-btn[data-prio]').forEach(b => b.classList.toggle('active', b === btn));
    }
    applyFilters();
  });
});

$('#filterOverdueBtn').addEventListener('click', () => {
  state.filters.overdue = !state.filters.overdue;
  $('#filterOverdueBtn').classList.toggle('active', state.filters.overdue);
  applyFilters();
});

$('#filterClearBtn').addEventListener('click', () => {
  state.filters.priority = null;
  state.filters.overdue = false;
  state.filters.tags.clear();
  $('#searchInput').value = '';
  $$('.filter-btn').forEach(btn => btn.classList.remove('active'));
  $$('.filter-tag-chip').forEach(chip => chip.classList.remove('active'));
  applyFilters();
});

// ------------------------------------------------------------
// BOARD SWITCHER
// ------------------------------------------------------------
$$('.board-tab').forEach(tab => {
  tab.addEventListener('click', e => {
    if (e.target.dataset.delBoard) return;
    const id = tab.dataset.board;
    state.activeBoard = id;
    localStorage.setItem('kanban_active_board', id);
    $$('.board-tab').forEach(t => t.classList.toggle('active', t === tab));
    $$('.board').forEach(b => b.style.display = (b.dataset.board === id) ? '' : 'none');
    fetchActiveBoardData();
  });
  // set first default
  if (!state.activeBoard) state.activeBoard = tab.dataset.board;
});

$$('[data-del-board]').forEach(btn => {
  btn.addEventListener('click', async e => {
    e.stopPropagation();
    if (!confirm('delete this board and all its content?')) return;
    const boardIdToDelete = +btn.dataset.delBoard;
    await api({ action: 'delete_board', id: boardIdToDelete });
    if (localStorage.getItem('kanban_active_board') === String(boardIdToDelete)) {
      localStorage.removeItem('kanban_active_board');
    }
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
  if (r && r.ok) {
    localStorage.setItem('kanban_active_board', r.id);
    location.reload();
  }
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
  $('#cardDueDate').value = opts.edit ? (opts.edit.due_date || '') : '';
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
    due_date: $('#cardDueDate').value || null,
  };
  if (state.pendingCardEdit) {
    payload.action = 'update_card';
    payload.id = state.pendingCardEdit.id;
  } else {
    payload.action = 'create_card';
    payload.column_id = state.pendingCardColumn;
  }
  const r = await api(payload);
  if (r && r.ok) {
    location.reload();
  }
});

// ------------------------------------------------------------
// COLUMN DIALOG (CREATE)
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
// COLUMN SETTINGS DIALOG (EDIT)
// ------------------------------------------------------------
function openColumnSettingsDialog(columnId, title, wipLimit) {
  state.editingColumnId = columnId;
  $('#columnSettingsTitle').value = title;
  $('#columnSettingsWip').value = wipLimit;
  $('#columnSettingsDialog').classList.add('open');
  setTimeout(() => $('#columnSettingsTitle').focus(), 30);
}
$('#confirmColumnSettings').addEventListener('click', async () => {
  const title = $('#columnSettingsTitle').value.trim();
  if (!title) { toast('!! title required'); return; }
  const wip = parseInt($('#columnSettingsWip').value) || 0;
  const r = await api({ action: 'update_column', id: state.editingColumnId, title, wip_limit: wip });
  if (r && r.ok) location.reload();
});

// ------------------------------------------------------------
// CLOSE DIALOGS
// ------------------------------------------------------------
$$('[data-close]').forEach(b => b.addEventListener('click', () => {
  b.closest('.scrim').classList.remove('open');
}));
$$('.scrim').forEach(s => s.addEventListener('click', e => {
  if (e.target === s) s.classList.remove('open');
}));

// ------------------------------------------------------------
// SIMPLE MARKDOWN PARSER FOR CARD DETAIL
// ------------------------------------------------------------
function parseMarkdown(text) {
  if (!text) return '<p style="font-style:italic;color:var(--ink-soft);opacity:0.5;">No description provided.</p>';
  let html = text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  // Bold
  html = html.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
  // Italic
  html = html.replace(/\*(.*?)\*/g, '<em>$1</em>');
  // Inline Code
  html = html.replace(/`(.*?)`/g, '<code>$1</code>');
  // Links
  html = html.replace(/\[(.*?)\]\((.*?)\)/g, '<a href="$2" target="_blank" style="text-decoration:underline;">$1</a>');

  const lines = html.split('\n');
  let inList = false;
  let result = [];

  for (let line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      if (!inList) {
        result.push('<ul>');
        inList = true;
      }
      result.push(`<li>${trimmed.substring(2)}</li>`);
    } else {
      if (inList) {
        result.push('</ul>');
        inList = false;
      }
      if (trimmed.length > 0) {
        result.push(`<p>${line}</p>`);
      } else {
        result.push('<br>');
      }
    }
  }
  if (inList) result.push('</ul>');

  return result.join('\n');
}

// ------------------------------------------------------------
// CARD DETAIL DIALOG LOGIC
// ------------------------------------------------------------
let activeDetailCardId = null;

function openCardDetailDialog(cardId) {
  if (!state.boardData) return;
  let cardData = null;
  state.boardData.columns.forEach(col => {
    col.cards.forEach(c => {
      if (c.id === cardId) cardData = c;
    });
  });
  if (!cardData) return;

  activeDetailCardId = cardId;
  $('#detailCardId').textContent = `№${String(cardId).padStart(4, '0')}`;
  $('#detailCardTitle').textContent = cardData.title;
  $('#detailCardTag').textContent = cardData.tag || '';
  $('#detailCardPriority').textContent = `${cardData.priority} PRIORITY`;
  
  // Date Stamp
  const due = $('#detailCardDue');
  due.className = 'card-detail-due';
  if (cardData.due_date) {
    due.textContent = `due ${cardData.due_date}`;
    const todayStr = new Date().toISOString().split('T')[0];
    if (cardData.due_date < todayStr) {
      due.classList.add('overdue');
      due.textContent = `overdue (${cardData.due_date})`;
    }
  } else {
    due.textContent = 'no due date';
  }

  // Markdown Body
  $('#detailCardBody').innerHTML = parseMarkdown(cardData.body);

  // Subtasks list
  renderSubtaskList(cardData.subtasks || []);

  $('#cardDetailDialog').classList.add('open');
}

function renderSubtaskList(subtasks) {
  const container = $('#detailSubtasksList');
  container.innerHTML = '';
  subtasks.sort((a,b) => a.order - b.order);

  const bar = $('#detailSubtaskBar');
  if (subtasks.length === 0) {
    container.innerHTML = '<p style="opacity:0.5; font-style:italic; font-size:12px;">No items filed.</p>';
    bar.style.width = '0%';
    return;
  }

  const doneCount = subtasks.filter(s => s.done).length;
  bar.style.width = `${Math.round((doneCount / subtasks.length) * 100)}%`;

  subtasks.forEach(st => {
    const div = document.createElement('div');
    div.className = `subtask-item ${st.done ? 'completed' : ''}`;
    div.innerHTML = `
      <input type="checkbox" ${st.done ? 'checked' : ''} data-st-id="${st.id}">
      <span class="st-title">${st.title}</span>
      <button class="st-delete" data-st-del-id="${st.id}">✕</button>
    `;

    // Checkbox Listener
    div.querySelector('input').addEventListener('change', async (e) => {
      const done = e.target.checked;
      div.classList.toggle('completed', done);
      
      // Update local cache
      st.done = done;

      // Update Database
      await api({ action: 'update_subtask', id: st.id, title: st.title, done });
      
      // Recalculate progress bars
      const activeDone = subtasks.filter(s => s.done).length;
      bar.style.width = `${Math.round((activeDone / subtasks.length) * 100)}%`;
      renderCardSubtaskProgress();
    });

    // Delete subtask listener
    div.querySelector('.st-delete').addEventListener('click', async () => {
      // Remove from Database
      await api({ action: 'delete_subtask', id: st.id });
      // Remove from cache
      const index = subtasks.indexOf(st);
      if (index > -1) subtasks.splice(index, 1);
      
      renderSubtaskList(subtasks);
      renderCardSubtaskProgress();
    });

    container.appendChild(div);
  });
}

// Add Subtask Click
$('#addSubtaskBtn').addEventListener('click', async () => {
  const title = $('#newSubtaskTitle').value.trim();
  if (!title || !activeDetailCardId) return;

  const card = findCachedCard(activeDetailCardId);
  if (!card) return;

  const order = card.subtasks ? card.subtasks.length : 0;
  const res = await api({ action: 'create_subtask', card_id: activeDetailCardId, title, order });

  if (res && res.ok) {
    if (!card.subtasks) card.subtasks = [];
    card.subtasks.push({ id: res.id, title, done: false, order });
    $('#newSubtaskTitle').value = '';
    renderSubtaskList(card.subtasks);
    renderCardSubtaskProgress();
  }
});
$('#newSubtaskTitle').addEventListener('keypress', (e) => {
  if (e.key === 'Enter') $('#addSubtaskBtn').click();
});

function findCachedCard(cardId) {
  if (!state.boardData) return null;
  let card = null;
  state.boardData.columns.forEach(col => {
    col.cards.forEach(c => {
      if (c.id === cardId) card = c;
    });
  });
  return card;
}

// Detail View Footer buttons
$('#detailDeleteCard').addEventListener('click', () => {
  if (!activeDetailCardId) return;
  const btn = $(`.card[data-card="${activeDetailCardId}"] [data-del-card]`);
  if (btn) {
    $('#cardDetailDialog').classList.remove('open');
    btn.click();
  }
});
$('#detailEditCard').addEventListener('click', () => {
  if (!activeDetailCardId) return;
  const btn = $(`.card[data-card="${activeDetailCardId}"] [data-edit-card]`);
  if (btn) {
    $('#cardDetailDialog').classList.remove('remove');
    btn.click();
  }
});

// ------------------------------------------------------------
// INTERACTION DELEGATION (edit / delete / detail click)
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

  const editColBtn = e.target.closest('[data-edit-column]');
  if (editColBtn) {
    const colId = +editColBtn.dataset.editColumn;
    const colEl = $(`.column[data-column="${colId}"]`);
    const title = colEl.querySelector('.column-head .label').textContent;
    const wip = colEl.dataset.wipLimit || 0;
    openColumnSettingsDialog(colId, title, wip);
    return;
  }

  const editBtn = e.target.closest('[data-edit-card]');
  if (editBtn) {
    e.stopPropagation();
    const cardEl = editBtn.closest('.card');
    const cardId = +editBtn.dataset.editCard;
    const cache = findCachedCard(cardId);
    
    openCardDialog({
      edit: {
        id: cardId,
        title: cardEl.querySelector('.card-title').textContent,
        body:  cardEl.querySelector('.card-body').textContent,
        tag:   (cardEl.querySelector('.card-tag')||{}).textContent || '',
        priority: (cardEl.className.match(/priority-(\w+)/)||[])[1] || 'NORMAL',
        due_date: cache ? cache.due_date : null,
      }
    });
    return;
  }

  const delBtn = e.target.closest('[data-del-card]');
  if (delBtn) {
    e.stopPropagation();
    const cardId = +delBtn.dataset.delCard;
    const cardCache = findCachedCard(cardId);
    if (!cardCache) return;

    if (!confirm('delete this card?')) return;

    // Cache for Undo
    const undoAction = async () => {
      const r = await api({
        action: 'create_card',
        column_id: cardCache.column_id || cardCache.column || 0,
        title: cardCache.title,
        body: cardCache.body,
        tag: cardCache.tag,
        priority: cardCache.priority,
        due_date: cardCache.due_date,
      });
      if (r && r.ok && cardCache.subtasks) {
        for (const st of cardCache.subtasks) {
          await api({
            action: 'create_subtask',
            card_id: r.id,
            title: st.title,
            done: st.done,
            order: st.order
          });
        }
      }
      location.reload();
    };

    api({ action:'delete_card', id: cardId }).then(() => {
      const cardEl = delBtn.closest('.card');
      if (cardEl) cardEl.remove();
      toast('Card deleted.', undoAction);
      fetchActiveBoardData();
    });
    return;
  }

  // Column collapse / expand triggers
  const collBtn = e.target.closest('[data-collapse-column]');
  if (collBtn) {
    const colId = collBtn.dataset.collapseColumn;
    const colEl = $(`.column[data-column="${colId}"]`);
    if (colEl) {
      colEl.classList.toggle('collapsed');
      const collapsed = colEl.classList.contains('collapsed');
      
      // Save to local storage
      let collapsedLanes = JSON.parse(localStorage.getItem('kanban_collapsed_lanes') || '[]');
      if (collapsed) {
        if (!collapsedLanes.includes(colId)) collapsedLanes.push(colId);
      } else {
        collapsedLanes = collapsedLanes.filter(id => id !== colId);
      }
      localStorage.setItem('kanban_collapsed_lanes', JSON.stringify(collapsedLanes));
    }
    return;
  }

  // Click on card body opens details dialog
  const cardEl = e.target.closest('.card');
  if (cardEl && !e.target.closest('button') && !e.target.closest('a')) {
    openCardDetailDialog(+cardEl.dataset.card);
  }
});

// Command Bar triggers
$('#newCardBtn').addEventListener('click', () => {
  const board = $(`.board[data-board="${state.activeBoard}"]`);
  const col = board && board.querySelector('.cards');
  if (!col) return toast('!! no column');
  openCardDialog({ columnId: +col.dataset.column });
});
$('#newColumnBtn').addEventListener('click', () => openColumnDialog(+state.activeBoard));
$('#newBoardBtn').addEventListener('click', openBoardDialog);

// ------------------------------------------------------------
// SEARCH & INPUT
// ------------------------------------------------------------
$('#searchInput').addEventListener('input', () => {
  applyFilters();
});

// ------------------------------------------------------------
// KEYBOARD SHORTCUTS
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
// DRAG & DROP — HTML5 native
// ============================================================
let dragId = null;
let placeholder = null;
let lastOver = null;
let originalColumnId = null;
let originalOrder = [];

document.addEventListener('dragstart', e => {
  const card = e.target.closest('.card');
  if (!card) return;
  dragId = +card.dataset.card;
  card.classList.add('dragging');

  // Cache original position for Undo
  const cardsContainer = card.parentNode;
  originalColumnId = +cardsContainer.dataset.column;
  originalOrder = Array.from(cardsContainer.querySelectorAll('.card')).map(c => +c.dataset.card);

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

  // Set up Undo trigger
  const origColId = originalColumnId;
  const origOrder = [...originalOrder];
  const targetId = dragId;

  const undoMoveAction = async () => {
    await api({ action: 'move_card', card_id: targetId, to_column_id: origColId, order: origOrder });
    await api({ action: 'reorder_cards', column_id: origColId, order: origOrder });
    location.reload();
  };

  // persist
  await api({ action: 'move_card', card_id: dragId, to_column_id: toColumnId, order: ids });
  await api({ action: 'reorder_cards', column_id: toColumnId, order: ids });
  
  toast(`moved → column ${String(toColumnId).padStart(2,'0')} <em>OK</em>`, undoMoveAction);
  fetchActiveBoardData();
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

// ------------------------------------------------------------
// RETRO INK-INVERSION MODE (DARK MODE)
// ------------------------------------------------------------
const invertBtn = $('#invertInkBtn');
if (invertBtn) {
  invertBtn.addEventListener('click', () => {
    document.body.classList.toggle('dark-mode');
    const isDark = document.body.classList.contains('dark-mode');
    localStorage.setItem('kanban_dark_mode', isDark ? 'true' : 'false');
    invertBtn.textContent = isDark ? '[restore ink]' : '[invert ink]';
  });
}

// ------------------------------------------------------------
// INITIALIZATION
// ------------------------------------------------------------
function init() {
  // Restore Dark Mode preference
  const isDark = localStorage.getItem('kanban_dark_mode') === 'true';
  if (isDark) {
    document.body.classList.add('dark-mode');
    if (invertBtn) invertBtn.textContent = '[restore ink]';
  }

  // Restore Collapsed Columns preference
  const collapsedLanes = JSON.parse(localStorage.getItem('kanban_collapsed_lanes') || '[]');
  collapsedLanes.forEach(colId => {
    const colEl = $(`.column[data-column="${colId}"]`);
    if (colEl) colEl.classList.add('collapsed');
  });

  // Restore Active Board preference
  const savedBoardId = localStorage.getItem('kanban_active_board');
  if (savedBoardId && $(`.board-tab[data-board="${savedBoardId}"]`)) {
    state.activeBoard = savedBoardId;
    $$('.board-tab').forEach(t => t.classList.toggle('active', t.dataset.board === savedBoardId));
    $$('.board').forEach(b => b.style.display = (b.dataset.board === savedBoardId) ? '' : 'none');
  } else {
    const firstTab = $('.board-tab');
    if (firstTab) {
      const firstId = firstTab.dataset.board;
      state.activeBoard = firstId;
      $$('.board-tab').forEach(t => t.classList.toggle('active', t === firstTab));
      $$('.board').forEach(b => b.style.display = (b.dataset.board === firstId) ? '' : 'none');
    }
  }

  // Load state and run updates
  fetchActiveBoardData();
}

// run
document.addEventListener('DOMContentLoaded', init);
// Run init immediately if DOMContentLoaded already fired
if (document.readyState === 'interactive' || document.readyState === 'complete') {
  init();
}

// expose a tiny test hook
window.__kanban = { state, api, fetchActiveBoardData };
