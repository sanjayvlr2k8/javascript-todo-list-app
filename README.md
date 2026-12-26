# Taskflow — Client-Side To-Do List App

An interactive, state-driven To-Do List application built with pure HTML5, CSS3, and vanilla JavaScript (zero dependencies, no build step). Designed to demonstrate DOM manipulation, event delegation, state management, and automatic `window.localStorage` persistence.

## Features

- **Full CRUD**
  - **Create**: Add tasks with title, priority (`Low`, `Medium`, `High`), category (`General`, `Work`, `Study`, `Personal`, `Health`), and optional due date. Includes inline validation.
  - **Read**: Dynamic stats (`Total`, `Active`, `Completed`), live progress bar, overdue/today due date badges, search, and sorting.
  - **Update**: Toggle completion, inline edit (double-click a task or click the edit icon; `Enter` saves, `Esc` cancels), bulk toggle (`Mark all complete` / `Mark all active`), and drag-and-drop reordering.
  - **Delete**: Delete individual tasks or clear all completed tasks, with a 6-second **Undo** toast to recover removed items.
- **Filtering, Search & Sorting**
  - Status tabs: **All**, **Active**, and **Completed** with live count badges.
  - Live keyword search across title, category, and priority.
  - Sorting by newest, oldest, due date, priority, or manual drag-and-drop order.
- **Automatic Persistence (`window.localStorage`)**
  - Automatically saves tasks, active filter, sort order, and light/dark theme under `taskflow.state.v1`.
  - Defensive JSON parsing and schema normalization protect against corrupted storage entries.
  - Cross-tab synchronization using the `storage` event.
  - Built-in **Export JSON** / **Import JSON** and **Sample tasks** loader.
- **Accessible & Safe DOM Architecture**
  - All user-generated text is rendered via `document.createElement` and `textContent` (no raw `innerHTML` injection).
  - Event delegation attached to parent containers (`#task-list`, `#filter-bar`, `#empty-state`, `#toast-region`, `.footer-actions`).
  - Semantic HTML, ARIA roles/labels, keyboard shortcuts, and responsive light/dark themes.

## Project Structure

- [index.html](index.html) — Semantic markup and UI layout
- [styles.css](styles.css) — Light/dark theme tokens, layout, responsive styles, and subtle animations
- [app.js](app.js) — State store, pure selectors, CRUD transitions, `localStorage` sync, DOM rendering, and delegated event handlers

## Running Locally

Open `index.html` directly in any modern browser — no server or install step required.
