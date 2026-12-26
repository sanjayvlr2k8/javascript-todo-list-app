/* ==========================================================================
   Taskflow — State-Driven Client-Side To-Do List Application
   Concepts demonstrated:
     1. Centralized state management & pure selectors
     2. Full CRUD (Create, Read, Update, Delete) with Undo recovery
     3. Safe dynamic DOM creation (no raw innerHTML for user content)
     4. Event delegation on parent containers
     5. Automatic persistence via window.localStorage + cross-tab sync
   ========================================================================== */

(() => {
  'use strict';

  /* ------------------------------------------------------------------------
     1. Constants & Configuration
     ------------------------------------------------------------------------ */
  const STORAGE_KEY = 'taskflow.state.v1';
  const VALID_FILTERS = new Set(['all', 'active', 'completed']);
  const VALID_PRIORITIES = new Set(['low', 'medium', 'high']);
  const VALID_SORTS = new Set(['newest', 'oldest', 'due-asc', 'priority-desc', 'manual']);
  const VALID_THEMES = new Set(['light', 'dark']);
  const VALID_CATEGORIES = new Set(['General', 'Work', 'Study', 'Personal', 'Health']);
  const PRIORITY_WEIGHT = { high: 3, medium: 2, low: 1 };
  const PRIORITY_LABEL = { high: 'High', medium: 'Medium', low: 'Low' };

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const ICONS = {
    check: ['M20 6L9 17l-5-5'],
    edit: [
      'M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7',
      'M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z',
    ],
    trash: [
      'M3 6h18',
      'M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6',
      'M10 11v6',
      'M14 11v6',
      'M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2',
    ],
    grip: [
      'M9 6h.01', 'M15 6h.01',
      'M9 12h.01', 'M15 12h.01',
      'M9 18h.01', 'M15 18h.01',
    ],
    sun: [
      'M12 12m-4 0a4 4 0 1 0 8 0a4 4 0 1 0 -8 0',
      'M12 2v2', 'M12 20v2',
      'M4.93 4.93l1.41 1.41', 'M17.66 17.66l1.41 1.41',
      'M2 12h2', 'M20 12h2',
      'M6.34 17.66l-1.41 1.41', 'M19.07 4.93l-1.41 1.41',
    ],
    moon: ['M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z'],
    inbox: [
      'M22 12h-6l-2 3h-4l-2-3H2',
      'M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z',
    ],
    sparkle: [
      'M9 11l3 3L22 4',
      'M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11',
    ],
    search: ['M11 11m-7 0a7 7 0 1 0 14 0a7 7 0 1 0 -14 0', 'M21 21l-4.35-4.35'],
  };

  /* ------------------------------------------------------------------------
     2. Utility & Date Helpers
     ------------------------------------------------------------------------ */
  function createId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return `task_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  }

  function getTodayISO() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function offsetDateISO(daysFromToday) {
    const d = new Date();
    d.setDate(d.getDate() + daysFromToday);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function formatDueDate(isoDate, isCompleted) {
    if (!isoDate) return null;
    const today = getTodayISO();
    const tomorrow = offsetDateISO(1);

    if (isoDate === today) {
      return { label: 'Today', status: isCompleted ? 'normal' : 'today' };
    }
    if (isoDate === tomorrow) {
      return { label: 'Tomorrow', status: 'normal' };
    }

    const [year, month, day] = isoDate.split('-').map(Number);
    const dateObj = new Date(year, (month || 1) - 1, day || 1);
    const sameYear = dateObj.getFullYear() === new Date().getFullYear();
    const formatted = dateObj.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      ...(sameYear ? {} : { year: 'numeric' }),
    });

    if (!isCompleted && isoDate < today) {
      return { label: `Overdue · ${formatted}`, status: 'overdue' };
    }
    return { label: `Due ${formatted}`, status: 'normal' };
  }

  function createSvgIcon(name, strokeWidth = 2) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', String(strokeWidth));
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');

    for (const d of ICONS[name] || []) {
      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', d);
      svg.appendChild(path);
    }
    return svg;
  }

  function createEl(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  /* ------------------------------------------------------------------------
     3. Storage Layer (window.localStorage with defensive validation)
     ------------------------------------------------------------------------ */
  function normalizeTask(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const title = typeof raw.title === 'string' ? raw.title.trim().slice(0, 180) : '';
    if (!title) return null;

    return {
      id: typeof raw.id === 'string' && raw.id ? raw.id : createId(),
      title,
      completed: Boolean(raw.completed),
      priority: VALID_PRIORITIES.has(raw.priority) ? raw.priority : 'medium',
      category: VALID_CATEGORIES.has(raw.category) ? raw.category : 'General',
      dueDate: typeof raw.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.dueDate)
        ? raw.dueDate
        : '',
      createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt : Date.now(),
      updatedAt: Number.isFinite(raw.updatedAt) ? raw.updatedAt : Date.now(),
    };
  }

  function createSampleTasks() {
    const now = Date.now();
    return [
      {
        id: createId(),
        title: 'Review DOM manipulation and event delegation patterns',
        completed: true,
        priority: 'medium',
        category: 'Study',
        dueDate: getTodayISO(),
        createdAt: now - 300000,
        updatedAt: now - 100000,
      },
      {
        id: createId(),
        title: 'Implement full CRUD actions backed by localStorage',
        completed: false,
        priority: 'high',
        category: 'Work',
        dueDate: getTodayISO(),
        createdAt: now - 200000,
        updatedAt: now - 200000,
      },
      {
        id: createId(),
        title: 'Test All, Active, and Completed filters across reloads',
        completed: false,
        priority: 'medium',
        category: 'Study',
        dueDate: offsetDateISO(1),
        createdAt: now - 100000,
        updatedAt: now - 100000,
      },
      {
        id: createId(),
        title: 'Go for a 20-minute evening walk',
        completed: false,
        priority: 'low',
        category: 'Health',
        dueDate: '',
        createdAt: now - 50000,
        updatedAt: now - 50000,
      },
    ];
  }

  function getDefaultTheme() {
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }
    return 'light';
  }

  function loadState() {
    const defaults = {
      tasks: [],
      filter: 'all',
      search: '',
      sort: 'newest',
      editingId: null,
      theme: getDefaultTheme(),
    };

    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaults;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return defaults;

      const tasks = Array.isArray(parsed.tasks)
        ? parsed.tasks.map(normalizeTask).filter(Boolean)
        : [];

      return {
        tasks,
        filter: VALID_FILTERS.has(parsed.filter) ? parsed.filter : 'all',
        search: '',
        sort: VALID_SORTS.has(parsed.sort) ? parsed.sort : 'newest',
        editingId: null,
        theme: VALID_THEMES.has(parsed.theme) ? parsed.theme : defaults.theme,
      };
    } catch {
      return defaults;
    }
  }

  function saveState(currentState) {
    try {
      const payload = {
        tasks: currentState.tasks,
        filter: currentState.filter,
        sort: currentState.sort,
        theme: currentState.theme,
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      showToast('Could not save changes to localStorage (storage may be full).');
    }
  }

  /* ------------------------------------------------------------------------
     4. Application State & Ephemeral UI State
     ------------------------------------------------------------------------ */
  let state = loadState();
  let lastAddedId = null;
  let draggedTaskId = null;
  let undoPayload = null;
  let toastTimer = null;

  /* ------------------------------------------------------------------------
     5. Cached DOM References
     ------------------------------------------------------------------------ */
  const dom = {
    root: document.documentElement,
    themeToggle: document.getElementById('theme-toggle'),
    themeIcon: document.querySelector('#theme-toggle .theme-icon'),

    statTotal: document.getElementById('stat-total'),
    statActive: document.getElementById('stat-active'),
    statCompleted: document.getElementById('stat-completed'),
    statPercent: document.getElementById('stat-percent'),
    progressBarWrap: document.getElementById('progress-bar-wrap'),
    progressFill: document.getElementById('progress-fill'),

    taskForm: document.getElementById('task-form'),
    taskInput: document.getElementById('task-input'),
    taskPriority: document.getElementById('task-priority'),
    taskCategory: document.getElementById('task-category'),
    taskDue: document.getElementById('task-due'),
    formError: document.getElementById('form-error'),

    filterBar: document.getElementById('filter-bar'),
    countAll: document.getElementById('count-all'),
    countActive: document.getElementById('count-active'),
    countCompleted: document.getElementById('count-completed'),
    searchInput: document.getElementById('search-input'),
    sortSelect: document.getElementById('sort-select'),

    toggleAllBtn: document.getElementById('toggle-all-btn'),
    itemsLeft: document.getElementById('items-left'),
    clearCompletedBtn: document.getElementById('clear-completed-btn'),
    bulkBar: document.getElementById('bulk-bar'),

    taskList: document.getElementById('task-list'),
    emptyState: document.getElementById('empty-state'),

    importFileInput: document.getElementById('import-file-input'),
    toastRegion: document.getElementById('toast-region'),
  };

  /* ------------------------------------------------------------------------
     6. Pure Selectors (Deriving view data from state)
     ------------------------------------------------------------------------ */
  function getCounts(tasks) {
    const total = tasks.length;
    const completed = tasks.filter((t) => t.completed).length;
    const active = total - completed;
    const percent = total === 0 ? 0 : Math.round((completed / total) * 100);
    return { total, active, completed, percent };
  }

  function getVisibleTasks(currentState) {
    const query = currentState.search.trim().toLowerCase();

    const filtered = currentState.tasks.filter((task) => {
      if (currentState.filter === 'active' && task.completed) return false;
      if (currentState.filter === 'completed' && !task.completed) return false;
      if (query) {
        const haystack = `${task.title} ${task.category} ${task.priority}`.toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });

    if (currentState.sort === 'manual') {
      return filtered;
    }

    return [...filtered].sort((a, b) => {
      switch (currentState.sort) {
        case 'oldest':
          return a.createdAt - b.createdAt;
        case 'priority-desc': {
          const diff = (PRIORITY_WEIGHT[b.priority] || 0) - (PRIORITY_WEIGHT[a.priority] || 0);
          return diff !== 0 ? diff : b.createdAt - a.createdAt;
        }
        case 'due-asc': {
          if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
          if (a.dueDate) return -1;
          if (b.dueDate) return 1;
          return b.createdAt - a.createdAt;
        }
        case 'newest':
        default:
          return b.createdAt - a.createdAt;
      }
    });
  }

  /* ------------------------------------------------------------------------
     7. State Transitions (CRUD + UI Actions)
     ------------------------------------------------------------------------ */
  function commit(nextState, { persist = true } = {}) {
    state = nextState;
    if (persist) {
      saveState(state);
    }
    render();
  }

  function addTask({ title, priority, category, dueDate }) {
    const now = Date.now();
    const newTask = {
      id: createId(),
      title: title.trim(),
      completed: false,
      priority: VALID_PRIORITIES.has(priority) ? priority : 'medium',
      category: VALID_CATEGORIES.has(category) ? category : 'General',
      dueDate: dueDate || '',
      createdAt: now,
      updatedAt: now,
    };

    lastAddedId = newTask.id;

    // If user adds while viewing "Completed", switch to "All" so the new task is visible.
    const nextFilter = state.filter === 'completed' ? 'all' : state.filter;

    commit({
      ...state,
      tasks: [newTask, ...state.tasks],
      filter: nextFilter,
      editingId: null,
    });
  }

  function toggleTask(id) {
    const tasks = state.tasks.map((task) =>
      task.id === id
        ? { ...task, completed: !task.completed, updatedAt: Date.now() }
        : task
    );
    commit({ ...state, tasks });
  }

  function updateTask(id, updates) {
    const tasks = state.tasks.map((task) =>
      task.id === id
        ? {
            ...task,
            title: updates.title.trim(),
            priority: VALID_PRIORITIES.has(updates.priority) ? updates.priority : task.priority,
            category: VALID_CATEGORIES.has(updates.category) ? updates.category : task.category,
            dueDate: updates.dueDate || '',
            updatedAt: Date.now(),
          }
        : task
    );
    commit({ ...state, tasks, editingId: null });
  }

  function deleteTask(id) {
    const index = state.tasks.findIndex((t) => t.id === id);
    if (index === -1) return;

    const removed = state.tasks[index];
    undoPayload = { type: 'restore', items: [{ task: removed, index }] };

    commit({
      ...state,
      tasks: state.tasks.filter((t) => t.id !== id),
      editingId: state.editingId === id ? null : state.editingId,
    });

    showToast(`Deleted "${truncate(removed.title, 34)}"`, 'Undo');
  }

  function toggleAll() {
    if (state.tasks.length === 0) return;
    const allCompleted = state.tasks.every((t) => t.completed);
    const now = Date.now();
    const tasks = state.tasks.map((task) => ({
      ...task,
      completed: !allCompleted,
      updatedAt: now,
    }));
    commit({ ...state, tasks });
  }

  function clearCompleted() {
    const removedItems = [];
    const remaining = [];

    state.tasks.forEach((task, index) => {
      if (task.completed) {
        removedItems.push({ task, index });
      } else {
        remaining.push(task);
      }
    });

    if (removedItems.length === 0) return;

    undoPayload = { type: 'restore', items: removedItems };
    commit({
      ...state,
      tasks: remaining,
      editingId: null,
    });

    const noun = removedItems.length === 1 ? 'task' : 'tasks';
    showToast(`Cleared ${removedItems.length} completed ${noun}`, 'Undo');
  }

  function restoreUndo() {
    if (!undoPayload || undoPayload.type !== 'restore') return;

    const nextTasks = [...state.tasks];
    const sorted = [...undoPayload.items].sort((a, b) => a.index - b.index);
    for (const { task, index } of sorted) {
      if (!nextTasks.some((t) => t.id === task.id)) {
        nextTasks.splice(Math.min(index, nextTasks.length), 0, task);
      }
    }

    undoPayload = null;
    clearToast();
    commit({ ...state, tasks: nextTasks });
  }

  function reorderTasks(sourceId, targetId) {
    if (!sourceId || !targetId || sourceId === targetId) return;

    // Normalize list to current visual order before moving so drag matches what the user sees.
    const visible = getVisibleTasks(state);
    const visibleIds = new Set(visible.map((t) => t.id));
    const ordered = [
      ...visible,
      ...state.tasks.filter((t) => !visibleIds.has(t.id)),
    ];

    const fromIndex = ordered.findIndex((t) => t.id === sourceId);
    const toIndex = ordered.findIndex((t) => t.id === targetId);
    if (fromIndex === -1 || toIndex === -1) return;

    const [moved] = ordered.splice(fromIndex, 1);
    ordered.splice(toIndex, 0, moved);

    commit({ ...state, tasks: ordered, sort: 'manual' });
  }

  function loadSamples() {
    const samples = createSampleTasks();
    commit({
      ...state,
      tasks: [...samples, ...state.tasks],
      filter: 'all',
      search: '',
    });
    dom.searchInput.value = '';
    showToast(`Added ${samples.length} sample tasks`);
  }

  /* ------------------------------------------------------------------------
     8. Toast & Inline Validation Helpers
     ------------------------------------------------------------------------ */
  function truncate(text, max) {
    return text.length > max ? `${text.slice(0, max - 1)}…` : text;
  }

  function clearToast() {
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    dom.toastRegion.replaceChildren();
  }

  function showToast(message, actionLabel = null) {
    clearToast();

    const toast = createEl('div', 'toast');
    toast.setAttribute('role', 'status');

    toast.appendChild(createEl('span', 'toast-message', message));

    if (actionLabel) {
      const actionBtn = createEl('button', 'toast-action', actionLabel);
      actionBtn.type = 'button';
      actionBtn.dataset.action = 'undo';
      toast.appendChild(actionBtn);
    }

    const closeBtn = createEl('button', 'toast-close', '×');
    closeBtn.type = 'button';
    closeBtn.dataset.action = 'dismiss-toast';
    closeBtn.setAttribute('aria-label', 'Dismiss notification');
    toast.appendChild(closeBtn);

    dom.toastRegion.appendChild(toast);

    toastTimer = window.setTimeout(() => {
      undoPayload = null;
      clearToast();
    }, 6000);
  }

  function setFormError(message) {
    if (!message) {
      dom.formError.hidden = true;
      dom.formError.textContent = '';
      dom.taskInput.classList.remove('is-invalid');
      return;
    }
    dom.formError.hidden = false;
    dom.formError.textContent = message;
    dom.taskInput.classList.add('is-invalid');
  }

  /* ------------------------------------------------------------------------
     9. Dynamic DOM Rendering
     ------------------------------------------------------------------------ */
  function renderTheme() {
    dom.root.setAttribute('data-theme', state.theme);
    const isDark = state.theme === 'dark';
    dom.themeToggle.setAttribute(
      'aria-label',
      isDark ? 'Switch to light theme' : 'Switch to dark theme'
    );
    dom.themeIcon.replaceChildren(createSvgIcon(isDark ? 'sun' : 'moon', 2));
  }

  function renderStatsAndControls(counts) {
    dom.statTotal.textContent = String(counts.total);
    dom.statActive.textContent = String(counts.active);
    dom.statCompleted.textContent = String(counts.completed);
    dom.statPercent.textContent = `${counts.percent}%`;
    dom.progressFill.style.width = `${counts.percent}%`;
    dom.progressBarWrap.setAttribute('aria-valuenow', String(counts.percent));

    dom.countAll.textContent = String(counts.total);
    dom.countActive.textContent = String(counts.active);
    dom.countCompleted.textContent = String(counts.completed);

    dom.filterBar.querySelectorAll('[data-filter]').forEach((btn) => {
      const active = btn.dataset.filter === state.filter;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    });

    if (dom.sortSelect.value !== state.sort) {
      dom.sortSelect.value = state.sort;
    }

    const noun = counts.active === 1 ? 'item' : 'items';
    dom.itemsLeft.textContent = `${counts.active} ${noun} left`;

    const allCompleted = counts.total > 0 && counts.active === 0;
    dom.toggleAllBtn.textContent = allCompleted ? 'Mark all active' : 'Mark all complete';
    dom.toggleAllBtn.disabled = counts.total === 0;
    dom.clearCompletedBtn.disabled = counts.completed === 0;
    dom.bulkBar.hidden = counts.total === 0;
  }

  function buildSelect(options, selectedValue, className, ariaLabel, name) {
    const select = createEl('select', className);
    select.name = name;
    select.setAttribute('aria-label', ariaLabel);
    for (const { value, label } of options) {
      const opt = createEl('option', '', label);
      opt.value = value;
      if (value === selectedValue) opt.selected = true;
      select.appendChild(opt);
    }
    return select;
  }

  function createEditTaskElement(task) {
    const li = createEl('li', 'task-item is-editing');
    li.dataset.id = task.id;

    const form = createEl('form', 'edit-form');
    form.dataset.id = task.id;
    form.noValidate = true;

    const input = createEl('input', 'edit-input');
    input.type = 'text';
    input.name = 'title';
    input.maxLength = 180;
    input.value = task.title;
    input.setAttribute('aria-label', 'Edit task title');

    const errorEl = createEl('p', 'edit-error');
    errorEl.hidden = true;
    errorEl.setAttribute('role', 'alert');

    const controls = createEl('div', 'edit-controls');
    const metaGroup = createEl('div', 'edit-meta-group');

    const prioritySelect = buildSelect(
      [
        { value: 'low', label: 'Low' },
        { value: 'medium', label: 'Medium' },
        { value: 'high', label: 'High' },
      ],
      task.priority,
      'select-input',
      'Task priority',
      'priority'
    );

    const categorySelect = buildSelect(
      Array.from(VALID_CATEGORIES).map((c) => ({ value: c, label: c })),
      task.category,
      'select-input',
      'Task category',
      'category'
    );

    const dueInput = createEl('input', 'date-input');
    dueInput.type = 'date';
    dueInput.name = 'dueDate';
    dueInput.value = task.dueDate || '';
    dueInput.setAttribute('aria-label', 'Task due date');

    metaGroup.append(prioritySelect, categorySelect, dueInput);

    const btnGroup = createEl('div', 'edit-btn-group');
    const cancelBtn = createEl('button', 'btn btn-secondary btn-sm', 'Cancel');
    cancelBtn.type = 'button';
    cancelBtn.dataset.action = 'cancel-edit';

    const saveBtn = createEl('button', 'btn btn-primary btn-sm', 'Save');
    saveBtn.type = 'submit';

    btnGroup.append(cancelBtn, saveBtn);
    controls.append(metaGroup, btnGroup);
    form.append(input, errorEl, controls);
    li.appendChild(form);

    return li;
  }

  function createTaskElement(task) {
    if (state.editingId === task.id) {
      return createEditTaskElement(task);
    }

    const li = createEl('li', 'task-item');
    li.dataset.id = task.id;
    li.draggable = true;

    if (task.completed) li.classList.add('is-completed');
    if (task.id === lastAddedId) li.classList.add('is-entering');

    // Drag handle
    const handle = createEl('span', 'drag-handle');
    handle.title = 'Drag to reorder';
    handle.setAttribute('aria-hidden', 'true');
    handle.appendChild(createSvgIcon('grip', 2.4));

    // Completion toggle checkbox button
    const checkBtn = createEl('button', 'task-check-btn');
    checkBtn.type = 'button';
    checkBtn.dataset.action = 'toggle';
    checkBtn.setAttribute('aria-pressed', String(task.completed));
    checkBtn.setAttribute(
      'aria-label',
      task.completed ? `Mark "${task.title}" as active` : `Mark "${task.title}" as completed`
    );
    checkBtn.appendChild(createSvgIcon('check', 2.8));

    // Content body
    const body = createEl('div', 'task-body');
    const titleEl = createEl('p', 'task-title', task.title);
    titleEl.dataset.action = 'title';
    titleEl.title = 'Double-click to edit';

    const meta = createEl('div', 'task-meta');

    const prioBadge = createEl('span', `badge badge-prio-${task.priority}`);
    prioBadge.appendChild(createEl('span', 'badge-dot'));
    prioBadge.appendChild(document.createTextNode(PRIORITY_LABEL[task.priority] || 'Medium'));
    meta.appendChild(prioBadge);

    const catBadge = createEl('span', 'badge badge-category', task.category);
    meta.appendChild(catBadge);

    const dueInfo = formatDueDate(task.dueDate, task.completed);
    if (dueInfo) {
      const dueClass =
        dueInfo.status === 'overdue'
          ? 'badge badge-due is-overdue'
          : dueInfo.status === 'today'
            ? 'badge badge-due is-today'
            : 'badge badge-due';
      meta.appendChild(createEl('span', dueClass, dueInfo.label));
    }

    body.append(titleEl, meta);

    // Actions
    const actions = createEl('div', 'task-actions');

    const editBtn = createEl('button', 'icon-btn action-edit');
    editBtn.type = 'button';
    editBtn.dataset.action = 'edit';
    editBtn.setAttribute('aria-label', `Edit "${task.title}"`);
    editBtn.title = 'Edit task';
    editBtn.appendChild(createSvgIcon('edit', 2));

    const deleteBtn = createEl('button', 'icon-btn action-delete');
    deleteBtn.type = 'button';
    deleteBtn.dataset.action = 'delete';
    deleteBtn.setAttribute('aria-label', `Delete "${task.title}"`);
    deleteBtn.title = 'Delete task';
    deleteBtn.appendChild(createSvgIcon('trash', 2));

    actions.append(editBtn, deleteBtn);

    li.append(handle, checkBtn, body, actions);
    return li;
  }

  function renderEmptyState(counts, hasSearch) {
    dom.emptyState.replaceChildren();
    dom.emptyState.hidden = false;

    const iconWrap = createEl('div', 'empty-icon');
    let title = '';
    let desc = '';
    let buttonLabel = null;
    let buttonAction = null;

    if (hasSearch) {
      iconWrap.appendChild(createSvgIcon('search', 2));
      title = 'No matching tasks';
      desc = `Nothing matches "${state.search.trim()}" in this view.`;
      buttonLabel = 'Clear search';
      buttonAction = 'reset-search';
    } else if (counts.total === 0) {
      iconWrap.appendChild(createSvgIcon('inbox', 1.9));
      title = 'Your task list is empty';
      desc = 'Add your first task above, or load a few sample tasks to explore filtering, inline editing, and persistence.';
      buttonLabel = 'Load sample tasks';
      buttonAction = 'load-samples';
    } else if (state.filter === 'active') {
      iconWrap.appendChild(createSvgIcon('sparkle', 2));
      title = 'All caught up!';
      desc = 'Every task is complete. Switch to Completed to review what you finished.';
      buttonLabel = 'View all tasks';
      buttonAction = 'show-all';
    } else {
      iconWrap.appendChild(createSvgIcon('inbox', 1.9));
      title = 'No completed tasks yet';
      desc = 'Check off an active task and it will show up here automatically.';
      buttonLabel = 'View active tasks';
      buttonAction = 'show-active';
    }

    dom.emptyState.append(
      iconWrap,
      createEl('h2', 'empty-title', title),
      createEl('p', 'empty-desc', desc)
    );

    if (buttonLabel && buttonAction) {
      const btn = createEl('button', 'btn btn-secondary btn-sm', buttonLabel);
      btn.type = 'button';
      btn.dataset.action = buttonAction;
      dom.emptyState.appendChild(btn);
    }
  }

  function render() {
    renderTheme();

    const counts = getCounts(state.tasks);
    renderStatsAndControls(counts);

    const visibleTasks = getVisibleTasks(state);
    const hasSearch = state.search.trim().length > 0;

    if (visibleTasks.length === 0) {
      dom.taskList.replaceChildren();
      renderEmptyState(counts, hasSearch);
    } else {
      dom.emptyState.hidden = true;
      dom.emptyState.replaceChildren();

      const fragment = document.createDocumentFragment();
      for (const task of visibleTasks) {
        fragment.appendChild(createTaskElement(task));
      }
      dom.taskList.replaceChildren(fragment);
    }

    lastAddedId = null;

    if (state.editingId) {
      const editInput = dom.taskList.querySelector('.edit-input');
      if (editInput) {
        editInput.focus();
        editInput.select();
      }
    }
  }

  /* ------------------------------------------------------------------------
     10. Export / Import Helpers
     ------------------------------------------------------------------------ */
  function exportTasksJson() {
    const data = JSON.stringify(
      { exportedAt: new Date().toISOString(), tasks: state.tasks },
      null,
      2
    );
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `taskflow-backup-${getTodayISO()}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showToast(`Exported ${state.tasks.length} tasks to JSON`);
  }

  function importTasksFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const rawList = Array.isArray(parsed) ? parsed : parsed?.tasks;
        if (!Array.isArray(rawList)) {
          showToast('Invalid JSON format. Expected a list of tasks.');
          return;
        }
        const imported = rawList.map(normalizeTask).filter(Boolean);
        if (imported.length === 0) {
          showToast('No valid tasks found in the selected file.');
          return;
        }
        commit({
          ...state,
          tasks: imported,
          editingId: null,
          filter: 'all',
        });
        showToast(`Imported ${imported.length} tasks`);
      } catch {
        showToast('Could not parse JSON file.');
      }
    };
    reader.readAsText(file);
  }

  /* ------------------------------------------------------------------------
     11. Event Listeners (Heavy use of Event Delegation)
     ------------------------------------------------------------------------ */
  function bindEvents() {
    // Create task form submission
    dom.taskForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const title = dom.taskInput.value.trim();

      if (!title) {
        setFormError('Please enter a task description before adding.');
        dom.taskInput.focus();
        return;
      }

      setFormError('');
      addTask({
        title,
        priority: dom.taskPriority.value,
        category: dom.taskCategory.value,
        dueDate: dom.taskDue.value,
      });

      dom.taskInput.value = '';
      dom.taskDue.value = '';
      dom.taskInput.focus();
    });

    // Clear inline validation feedback as the user types
    dom.taskInput.addEventListener('input', () => {
      if (!dom.formError.hidden && dom.taskInput.value.trim()) {
        setFormError('');
      }
    });

    // Theme toggle
    dom.themeToggle.addEventListener('click', () => {
      commit({
        ...state,
        theme: state.theme === 'dark' ? 'light' : 'dark',
      });
    });

    // Delegated filter tab clicks
    dom.filterBar.addEventListener('click', (event) => {
      const tab = event.target.closest('[data-filter]');
      if (!tab) return;
      const nextFilter = tab.dataset.filter;
      if (!VALID_FILTERS.has(nextFilter) || nextFilter === state.filter) return;
      commit({ ...state, filter: nextFilter, editingId: null });
    });

    // Live search & sorting
    dom.searchInput.addEventListener('input', (event) => {
      state = { ...state, search: event.target.value };
      render();
    });

    dom.sortSelect.addEventListener('change', (event) => {
      const nextSort = event.target.value;
      if (!VALID_SORTS.has(nextSort)) return;
      commit({ ...state, sort: nextSort });
    });

    // Bulk actions
    dom.toggleAllBtn.addEventListener('click', toggleAll);
    dom.clearCompletedBtn.addEventListener('click', clearCompleted);

    // Delegated task list click handler (toggle, edit, delete, cancel-edit)
    dom.taskList.addEventListener('click', (event) => {
      const actionEl = event.target.closest('[data-action]');
      if (!actionEl) return;

      const taskItem = actionEl.closest('.task-item');
      if (!taskItem) return;

      const id = taskItem.dataset.id;
      const action = actionEl.dataset.action;

      if (action === 'toggle') {
        toggleTask(id);
      } else if (action === 'edit') {
        commit({ ...state, editingId: id }, { persist: false });
      } else if (action === 'cancel-edit') {
        commit({ ...state, editingId: null }, { persist: false });
      } else if (action === 'delete') {
        deleteTask(id);
      }
    });

    // Delegated double-click on task title to enter inline edit mode
    dom.taskList.addEventListener('dblclick', (event) => {
      const titleEl = event.target.closest('[data-action="title"]');
      if (!titleEl) return;
      const taskItem = titleEl.closest('.task-item');
      if (!taskItem) return;
      commit({ ...state, editingId: taskItem.dataset.id }, { persist: false });
    });

    // Delegated inline edit form submission
    dom.taskList.addEventListener('submit', (event) => {
      const form = event.target.closest('.edit-form');
      if (!form) return;
      event.preventDefault();

      const id = form.dataset.id;
      const title = form.elements.title.value.trim();
      const errorEl = form.querySelector('.edit-error');

      if (!title) {
        if (errorEl) {
          errorEl.textContent = 'Task title cannot be empty.';
          errorEl.hidden = false;
        }
        form.elements.title.focus();
        return;
      }

      updateTask(id, {
        title,
        priority: form.elements.priority.value,
        category: form.elements.category.value,
        dueDate: form.elements.dueDate.value,
      });
    });

    // Delegated keyboard shortcut (Escape cancels inline editing)
    dom.taskList.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && state.editingId) {
        event.preventDefault();
        commit({ ...state, editingId: null }, { persist: false });
      }
    });

    // Delegated Drag-and-Drop reordering
    dom.taskList.addEventListener('dragstart', (event) => {
      const item = event.target.closest('.task-item');
      if (!item || item.classList.contains('is-editing')) return;
      draggedTaskId = item.dataset.id;
      item.classList.add('is-dragging');
      if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', draggedTaskId);
      }
    });

    dom.taskList.addEventListener('dragover', (event) => {
      if (!draggedTaskId) return;
      const target = event.target.closest('.task-item');
      if (!target || target.dataset.id === draggedTaskId) return;
      event.preventDefault();
      dom.taskList.querySelectorAll('.is-drop-target').forEach((el) => {
        if (el !== target) el.classList.remove('is-drop-target');
      });
      target.classList.add('is-drop-target');
    });

    dom.taskList.addEventListener('drop', (event) => {
      if (!draggedTaskId) return;
      const target = event.target.closest('.task-item');
      event.preventDefault();
      dom.taskList.querySelectorAll('.is-drop-target, .is-dragging').forEach((el) => {
        el.classList.remove('is-drop-target', 'is-dragging');
      });
      if (target && target.dataset.id !== draggedTaskId) {
        reorderTasks(draggedTaskId, target.dataset.id);
      }
      draggedTaskId = null;
    });

    dom.taskList.addEventListener('dragend', () => {
      draggedTaskId = null;
      dom.taskList.querySelectorAll('.is-drop-target, .is-dragging').forEach((el) => {
        el.classList.remove('is-drop-target', 'is-dragging');
      });
    });

    // Delegated empty-state actions
    dom.emptyState.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;

      if (action === 'load-samples') {
        loadSamples();
      } else if (action === 'reset-search') {
        dom.searchInput.value = '';
        state = { ...state, search: '' };
        render();
      } else if (action === 'show-all') {
        commit({ ...state, filter: 'all' });
      } else if (action === 'show-active') {
        commit({ ...state, filter: 'active' });
      }
    });

    // Delegated footer utility actions
    document.querySelector('.footer-actions').addEventListener('click', (event) => {
      const btn = event.target.closest('[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;

      if (action === 'load-samples') {
        loadSamples();
      } else if (action === 'export-json') {
        exportTasksJson();
      } else if (action === 'import-json') {
        dom.importFileInput.click();
      }
    });

    dom.importFileInput.addEventListener('change', (event) => {
      const file = event.target.files?.[0];
      if (file) importTasksFile(file);
      event.target.value = '';
    });

    // Delegated toast actions (Undo / Close)
    dom.toastRegion.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-action]');
      if (!btn) return;
      if (btn.dataset.action === 'undo') {
        restoreUndo();
      } else if (btn.dataset.action === 'dismiss-toast') {
        undoPayload = null;
        clearToast();
      }
    });

    // Cross-tab synchronization via the storage event
    window.addEventListener('storage', (event) => {
      if (event.key !== STORAGE_KEY) return;
      state = { ...loadState(), search: state.search };
      render();
    });
  }

  /* ------------------------------------------------------------------------
     12. Bootstrap
     ------------------------------------------------------------------------ */
  bindEvents();
  render();
})();
