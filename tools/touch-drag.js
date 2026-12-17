/**
 * Ops Workspace — Universal Touch + Mouse Drag-to-Reorder & Kanban Board Engine
 * Pure Pointer Events implementation so drag-reordering & cross-column dragging work seamlessly on:
 *  - Mobile touchscreens (iOS Safari, Android Chrome)
 *  - Tablets & stylus pens
 *  - Desktop mice & trackpads
 *  - Keyboards (Alt + ArrowUp / ArrowDown / ArrowLeft / ArrowRight)
 *
 * Physics & ergonomics:
 *  - Velocity-responsive subtle ghost tilt (clamped -4deg..+4deg)
 *  - -26px vertical touch-occlusion lift on coarse touch inputs so fingers never hide the item
 *  - Target-crossing micro-haptic (6ms) + dual-pulse drop confirmation ([10, 22, 14]ms)
 *  - Polite ARIA live-region announcements for screen-reader accessibility
 *  - Prevents scroll hijacking on mobile via explicit drag handles (.ow-drag-handle)
 *    or a clean 170ms press-and-hold threshold on touch inputs.
 */

export function reorderArray(list, fromIndex, toIndex) {
  if (!Array.isArray(list)) return [];
  const next = list.slice();
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= next.length ||
    toIndex >= next.length
  ) {
    return next;
  }
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

/**
 * Computes a gentle, clamped physical tilt angle (in degrees) from pointer horizontal velocity.
 * Pure function suitable for unit testing and compositor-only transform updates.
 *
 * @param {number} vx - Horizontal delta in pixels since previous pointer frame
 * @returns {number} Tilt angle in degrees between -4 and 4
 */
export function computeDragTilt(vx) {
  const n = Number(vx);
  if (!Number.isFinite(n) || Math.abs(n) < 0.4) return 0;
  const raw = n * 0.22;
  return Math.max(-4, Math.min(4, Math.round(raw * 100) / 100));
}

function vibrateSafe(pattern) {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore browsers that block or do not implement Vibration API
  }
}

function isReducedMotionPreferred() {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * Announces drag-and-drop actions to assistive technologies via a shared polite ARIA live region.
 * @param {string} message
 */
export function announceDragStatus(message) {
  if (typeof document === 'undefined' || !message) return;
  let region = document.getElementById('owDragLiveRegion');
  if (!region) {
    region = document.createElement('div');
    region.id = 'owDragLiveRegion';
    region.setAttribute('role', 'status');
    region.setAttribute('aria-live', 'polite');
    region.setAttribute('aria-atomic', 'true');
    region.style.cssText =
      'position:fixed;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0;pointer-events:none;';
    document.body.appendChild(region);
  }
  region.textContent = '';
  requestAnimationFrame(() => {
    if (region) region.textContent = String(message);
  });
}

function buildDragGhost(itemEl, rect, isTouch) {
  const ghost = itemEl.cloneNode(true);
  ghost.classList.add('ow-drag-ghost');
  ghost.removeAttribute('id');
  ghost.setAttribute('aria-hidden', 'true');
  ghost.style.position = 'fixed';
  ghost.style.pointerEvents = 'none';
  ghost.style.zIndex = '9999';
  ghost.style.margin = '0';
  ghost.style.width = `${rect.width}px`;
  ghost.style.height = `${rect.height}px`;
  ghost.style.left = `${rect.left}px`;
  ghost.style.top = `${rect.top}px`;
  const liftY = isTouch ? -26 : 0;
  ghost.style.transform = `translate3d(0px, ${liftY}px, 0) scale(1.03)`;
  document.body.appendChild(ghost);
  return ghost;
}

/**
 * Attaches universal touch + mouse + keyboard drag-to-reorder to a container.
 * Safe to call once on a dynamic container whose children are re-rendered.
 *
 * @param {HTMLElement} container - Parent list or grid element
 * @param {object} options
 * @param {string} options.itemSelector - CSS selector for each sortable item
 * @param {string} [options.handleSelector] - Optional drag handle selector (instant grab on touch)
 * @param {function(HTMLElement): number} [options.getIndex] - Returns item index (defaults to DOM index)
 * @param {function(number, number): void} options.onReorder - Called with (fromIndex, toIndex)
 * @param {number} [options.touchHoldMs=170] - Hold duration before starting touch drag when not on handle
 */
export function enableTouchSortable(container, options = {}) {
  if (typeof document === 'undefined' || !container || container.dataset.owTouchSortable === '1') {
    return () => {};
  }
  const {
    itemSelector,
    handleSelector = '.ow-drag-handle',
    getIndex,
    onReorder,
    touchHoldMs = 170,
  } = options;
  if (!itemSelector || typeof onReorder !== 'function') return () => {};

  container.dataset.owTouchSortable = '1';

  let drag = null;
  let holdTimer = null;
  let autoScrollRaf = null;

  const getItems = () => Array.from(container.querySelectorAll(itemSelector));
  const resolveIndex = (el) => {
    if (!el) return -1;
    if (typeof getIndex === 'function') {
      const idx = Number(getIndex(el));
      if (Number.isInteger(idx) && idx >= 0) return idx;
    }
    return getItems().indexOf(el);
  };

  function clearHoldTimer() {
    if (holdTimer) {
      clearTimeout(holdTimer);
      holdTimer = null;
    }
  }

  function stopAutoScroll() {
    if (autoScrollRaf) {
      cancelAnimationFrame(autoScrollRaf);
      autoScrollRaf = null;
    }
  }

  function cleanupDrag() {
    clearHoldTimer();
    stopAutoScroll();
    if (!drag) return;
    if (drag.ghost && drag.ghost.parentNode) drag.ghost.remove();
    if (drag.itemEl) {
      drag.itemEl.classList.remove('ow-dragging-src', 'dragging');
    }
    container.querySelectorAll('.ow-drag-target, .drag-over').forEach((el) => {
      el.classList.remove('ow-drag-target', 'drag-over');
    });
    document.documentElement.classList.remove('ow-is-touch-dragging');
    window.removeEventListener('pointermove', onPointerMove, { passive: false });
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerCancel);
    drag = null;
  }

  function beginActiveDrag() {
    if (!drag || drag.active) return;
    drag.active = true;
    const rect = drag.itemEl.getBoundingClientRect();
    drag.offsetX = drag.lastX - rect.left;
    drag.offsetY = drag.lastY - rect.top;
    drag.baseLeft = rect.left;
    drag.baseTop = rect.top;

    drag.ghost = buildDragGhost(drag.itemEl, rect, drag.isTouch);
    drag.itemEl.classList.add('ow-dragging-src', 'dragging');
    document.documentElement.classList.add('ow-is-touch-dragging');
    vibrateSafe(12);
    announceDragStatus(`Picked up item at position ${drag.fromIndex + 1}. Drag to reorder.`);
  }

  function updateDropTarget(clientX, clientY) {
    if (!drag || !drag.active) return;
    const items = getItems();
    let bestEl = null;
    let bestDist = Infinity;

    for (const el of items) {
      const r = el.getBoundingClientRect();
      if (clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) {
        bestEl = el;
        bestDist = 0;
        break;
      }
      const cx = (r.left + r.right) / 2;
      const cy = (r.top + r.bottom) / 2;
      const d = Math.hypot(clientX - cx, clientY - cy);
      if (d < bestDist) {
        bestDist = d;
        bestEl = el;
      }
    }

    container.querySelectorAll('.ow-drag-target, .drag-over').forEach((el) => {
      if (el !== bestEl) el.classList.remove('ow-drag-target', 'drag-over');
    });

    if (bestEl && bestDist < 160) {
      const idx = resolveIndex(bestEl);
      if (idx !== drag.toIndex) {
        drag.toIndex = idx;
        vibrateSafe(6);
      }
      if (bestEl !== drag.itemEl) {
        bestEl.classList.add('ow-drag-target', 'drag-over');
      }
    }
  }

  function maybeAutoScroll(clientY) {
    stopAutoScroll();
    const edge = 64;
    const vh = window.innerHeight || 800;
    let delta = 0;
    if (clientY < edge) delta = -Math.round(((edge - clientY) / edge) * 14);
    else if (clientY > vh - edge) delta = Math.round(((clientY - (vh - edge)) / edge) * 14);
    if (!delta) return;

    const tick = () => {
      if (!drag || !drag.active) return;
      window.scrollBy(0, delta);
      autoScrollRaf = requestAnimationFrame(tick);
    };
    autoScrollRaf = requestAnimationFrame(tick);
  }

  function onPointerMove(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const prevX = drag.lastX;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    drag.lastX = e.clientX;
    drag.lastY = e.clientY;

    if (!drag.active) {
      const dist = Math.hypot(dx, dy);
      if (drag.isTouch && !drag.onHandle) {
        if (dist > 10) cleanupDrag();
        return;
      }
      if (dist > 6) {
        clearHoldTimer();
        beginActiveDrag();
      } else {
        return;
      }
    }

    if (e.cancelable) e.preventDefault();
    const liftY = drag.isTouch ? -26 : 0;
    const tx = e.clientX - drag.offsetX - drag.baseLeft;
    const ty = e.clientY - drag.offsetY - drag.baseTop + liftY;
    const vx = e.clientX - prevX;
    const tilt = isReducedMotionPreferred() ? 0 : computeDragTilt(vx);
    if (drag.ghost) {
      drag.ghost.style.transform = `translate3d(${tx}px, ${ty}px, 0) scale(1.03) rotate(${tilt}deg)`;
    }
    updateDropTarget(e.clientX, e.clientY);
    maybeAutoScroll(e.clientY);
  }

  function onPointerUp(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const wasActive = drag.active;
    const fromIdx = drag.fromIndex;
    const toIdx = drag.toIndex;
    cleanupDrag();
    if (wasActive && fromIdx >= 0 && toIdx >= 0 && fromIdx !== toIdx) {
      vibrateSafe([10, 22, 14]);
      announceDragStatus(`Moved item from position ${fromIdx + 1} to position ${toIdx + 1}.`);
      onReorder(fromIdx, toIdx);
    }
  }

  function onPointerCancel(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    cleanupDrag();
  }

  function onPointerDown(e) {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const onHandle = Boolean(handleSelector && e.target.closest(handleSelector));
    if (!onHandle && e.target.closest('button, input, select, textarea, a, label')) return;

    const itemEl = e.target.closest(itemSelector);
    if (!itemEl || !container.contains(itemEl)) return;

    const fromIndex = resolveIndex(itemEl);
    if (fromIndex < 0) return;

    const isTouch = e.pointerType === 'touch';
    if (onHandle && e.cancelable) {
      e.preventDefault();
    }

    drag = {
      pointerId: e.pointerId,
      itemEl,
      fromIndex,
      toIndex: fromIndex,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      offsetX: 0,
      offsetY: 0,
      baseLeft: 0,
      baseTop: 0,
      isTouch,
      onHandle,
      active: false,
      ghost: null,
    };

    if (isTouch && !onHandle) {
      holdTimer = setTimeout(() => {
        if (drag && !drag.active) beginActiveDrag();
      }, touchHoldMs);
    } else if (isTouch && onHandle) {
      beginActiveDrag();
    }

    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
  }

  function onKeyDown(e) {
    if (!e.altKey) return;
    const itemEl = e.target.closest(itemSelector);
    if (!itemEl || !container.contains(itemEl)) return;
    const items = getItems();
    const fromIdx = resolveIndex(itemEl);
    if (fromIdx < 0) return;
    let delta = 0;
    if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') delta = -1;
    else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') delta = 1;
    if (!delta) return;
    const toIdx = Math.max(0, Math.min(items.length - 1, fromIdx + delta));
    if (toIdx !== fromIdx) {
      e.preventDefault();
      announceDragStatus(`Moved item from position ${fromIdx + 1} to position ${toIdx + 1}.`);
      onReorder(fromIdx, toIdx);
    }
  }

  const onNativeDragStart = (e) => {
    if (drag && (drag.active || drag.onHandle)) {
      e.preventDefault();
    }
  };

  container.addEventListener('pointerdown', onPointerDown);
  container.addEventListener('keydown', onKeyDown);
  container.addEventListener('dragstart', onNativeDragStart);

  return () => {
    cleanupDrag();
    container.removeEventListener('pointerdown', onPointerDown);
    container.removeEventListener('keydown', onKeyDown);
    container.removeEventListener('dragstart', onNativeDragStart);
    delete container.dataset.owTouchSortable;
  };
}

/**
 * Attaches universal touch + mouse cross-column drag-and-drop to a Kanban board container.
 * Uses pure Pointer Events with velocity tilt, touch-occlusion lift, column highlighting,
 * edge auto-scroll, micro-haptics, and polite ARIA announcements.
 *
 * @param {HTMLElement} boardEl - Parent board container holding columns
 * @param {object} options
 * @param {string} options.cardSelector - CSS selector for each draggable card
 * @param {string} options.columnSelector - CSS selector for each stage column
 * @param {string} [options.handleSelector='.ow-drag-handle'] - Drag handle selector
 * @param {function(HTMLElement): string} options.getCardId - Extracts unique card ID
 * @param {function(HTMLElement): string} options.getColumnId - Extracts unique column/stage ID
 * @param {function(string, string, string): void} options.onMoveCard - Called with (cardId, fromColId, toColId)
 * @param {number} [options.touchHoldMs=170] - Hold duration before starting touch drag when not on handle
 */
export function enableTouchBoard(boardEl, options = {}) {
  if (typeof document === 'undefined' || !boardEl || boardEl.dataset.owTouchBoard === '1') {
    return () => {};
  }
  const {
    cardSelector,
    columnSelector,
    handleSelector = '.ow-drag-handle',
    getCardId,
    getColumnId,
    onMoveCard,
    touchHoldMs = 170,
  } = options;
  if (!cardSelector || !columnSelector || typeof onMoveCard !== 'function') return () => {};

  boardEl.dataset.owTouchBoard = '1';

  let drag = null;
  let holdTimer = null;
  let autoScrollRaf = null;

  const getColumns = () => Array.from(boardEl.querySelectorAll(columnSelector));
  const resolveCardId = (el) => (typeof getCardId === 'function' ? String(getCardId(el) || '') : (el?.dataset?.cardId || el?.dataset?.taskId || ''));
  const resolveColumnId = (el) => (typeof getColumnId === 'function' ? String(getColumnId(el) || '') : (el?.dataset?.stage || el?.dataset?.columnId || ''));

  function clearHoldTimer() {
    if (holdTimer) {
      clearTimeout(holdTimer);
      holdTimer = null;
    }
  }

  function stopAutoScroll() {
    if (autoScrollRaf) {
      cancelAnimationFrame(autoScrollRaf);
      autoScrollRaf = null;
    }
  }

  function cleanupDrag() {
    clearHoldTimer();
    stopAutoScroll();
    if (!drag) return;
    if (drag.ghost && drag.ghost.parentNode) drag.ghost.remove();
    if (drag.cardEl) drag.cardEl.classList.remove('ow-dragging-src', 'dragging');
    boardEl.querySelectorAll('.ow-board-col-over').forEach((col) => col.classList.remove('ow-board-col-over'));
    document.documentElement.classList.remove('ow-is-touch-dragging');
    window.removeEventListener('pointermove', onPointerMove, { passive: false });
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerCancel);
    drag = null;
  }

  function beginActiveDrag() {
    if (!drag || drag.active) return;
    drag.active = true;
    const rect = drag.cardEl.getBoundingClientRect();
    drag.offsetX = drag.lastX - rect.left;
    drag.offsetY = drag.lastY - rect.top;
    drag.baseLeft = rect.left;
    drag.baseTop = rect.top;

    drag.ghost = buildDragGhost(drag.cardEl, rect, drag.isTouch);
    drag.cardEl.classList.add('ow-dragging-src', 'dragging');
    document.documentElement.classList.add('ow-is-touch-dragging');
    vibrateSafe(12);
    announceDragStatus(`Picked up card from ${drag.fromColId}. Drag onto another column to move.`);
  }

  function updateTargetColumn(clientX, clientY) {
    if (!drag || !drag.active) return;
    const cols = getColumns();
    let bestCol = null;
    let bestDist = Infinity;

    for (const col of cols) {
      const r = col.getBoundingClientRect();
      if (clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) {
        bestCol = col;
        bestDist = 0;
        break;
      }
      const cx = (r.left + r.right) / 2;
      const cy = (r.top + r.bottom) / 2;
      const d = Math.hypot(clientX - cx, clientY - cy);
      if (d < bestDist) {
        bestDist = d;
        bestCol = col;
      }
    }

    cols.forEach((c) => {
      if (c !== bestCol) c.classList.remove('ow-board-col-over');
    });

    if (bestCol && bestDist < 220) {
      const colId = resolveColumnId(bestCol);
      if (colId && colId !== drag.toColId) {
        drag.toColId = colId;
        vibrateSafe(6);
      }
      bestCol.classList.add('ow-board-col-over');
    }
  }

  function maybeAutoScroll(clientX, clientY) {
    stopAutoScroll();
    const edge = 60;
    const vw = window.innerWidth || 1000;
    const vh = window.innerHeight || 800;
    let dx = 0;
    let dy = 0;
    if (clientX < edge) dx = -Math.round(((edge - clientX) / edge) * 14);
    else if (clientX > vw - edge) dx = Math.round(((clientX - (vw - edge)) / edge) * 14);
    if (clientY < edge) dy = -Math.round(((edge - clientY) / edge) * 14);
    else if (clientY > vh - edge) dy = Math.round(((clientY - (vh - edge)) / edge) * 14);
    if (!dx && !dy) return;

    const tick = () => {
      if (!drag || !drag.active) return;
      if (dx && boardEl.scrollWidth > boardEl.clientWidth) {
        boardEl.scrollLeft += dx;
      }
      if (dy) window.scrollBy(0, dy);
      autoScrollRaf = requestAnimationFrame(tick);
    };
    autoScrollRaf = requestAnimationFrame(tick);
  }

  function onPointerMove(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const prevX = drag.lastX;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    drag.lastX = e.clientX;
    drag.lastY = e.clientY;

    if (!drag.active) {
      const dist = Math.hypot(dx, dy);
      if (drag.isTouch && !drag.onHandle) {
        if (dist > 10) cleanupDrag();
        return;
      }
      if (dist > 6) {
        clearHoldTimer();
        beginActiveDrag();
      } else {
        return;
      }
    }

    if (e.cancelable) e.preventDefault();
    const liftY = drag.isTouch ? -26 : 0;
    const tx = e.clientX - drag.offsetX - drag.baseLeft;
    const ty = e.clientY - drag.offsetY - drag.baseTop + liftY;
    const tilt = isReducedMotionPreferred() ? 0 : computeDragTilt(e.clientX - prevX);
    if (drag.ghost) {
      drag.ghost.style.transform = `translate3d(${tx}px, ${ty}px, 0) scale(1.03) rotate(${tilt}deg)`;
    }
    updateTargetColumn(e.clientX, e.clientY);
    maybeAutoScroll(e.clientX, e.clientY);
  }

  function onPointerUp(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const wasActive = drag.active;
    const { cardId, fromColId, toColId } = drag;
    cleanupDrag();
    if (wasActive && cardId && fromColId && toColId && fromColId !== toColId) {
      vibrateSafe([10, 22, 14]);
      announceDragStatus(`Moved card from ${fromColId} to ${toColId}.`);
      onMoveCard(cardId, fromColId, toColId);
    }
  }

  function onPointerCancel(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    cleanupDrag();
  }

  function onPointerDown(e) {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const onHandle = Boolean(handleSelector && e.target.closest(handleSelector));
    if (!onHandle && e.target.closest('button, input, select, textarea, a, label')) return;

    const cardEl = e.target.closest(cardSelector);
    const colEl = cardEl ? cardEl.closest(columnSelector) : null;
    if (!cardEl || !colEl || !boardEl.contains(cardEl)) return;

    const cardId = resolveCardId(cardEl);
    const fromColId = resolveColumnId(colEl);
    if (!cardId || !fromColId) return;

    const isTouch = e.pointerType === 'touch';
    if (onHandle && e.cancelable) e.preventDefault();

    drag = {
      pointerId: e.pointerId,
      cardEl,
      cardId,
      fromColId,
      toColId: fromColId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      offsetX: 0,
      offsetY: 0,
      baseLeft: 0,
      baseTop: 0,
      isTouch,
      onHandle,
      active: false,
      ghost: null,
    };

    if (isTouch && !onHandle) {
      holdTimer = setTimeout(() => {
        if (drag && !drag.active) beginActiveDrag();
      }, touchHoldMs);
    } else if (isTouch && onHandle) {
      beginActiveDrag();
    }

    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
  }

  const onNativeDragStart = (e) => {
    if (drag && (drag.active || drag.onHandle)) e.preventDefault();
  };

  boardEl.addEventListener('pointerdown', onPointerDown);
  boardEl.addEventListener('dragstart', onNativeDragStart);

  return () => {
    cleanupDrag();
    boardEl.removeEventListener('pointerdown', onPointerDown);
    boardEl.removeEventListener('dragstart', onNativeDragStart);
    delete boardEl.dataset.owTouchBoard;
  };
}
