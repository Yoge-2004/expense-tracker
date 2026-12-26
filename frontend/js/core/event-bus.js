/**
 * @module core/event-bus
 * @description Decoupled synchronous Pub/Sub mediator used by web components and
 * feature plugins to communicate without direct module coupling.
 * @exports EventBus
 *
 * @example
 *
 * const bus = new EventBus();
 * const off = bus.on("expense:created", ({ id, amount }) => {
 *   console.info(`Logged expense #${id}: ${amount}`);
 * });
 * bus.emit("expense:created", { id: 101, amount: 450 });
 * off();
 */
export class EventBus {
  constructor() { this._map = new Map(); }

  /**
   * Registers a listener for a named event and returns an unsubscribe handle.
   *
   * @param {string} event - Namespaced event key (e.g. `"ledger:updated"`).
   * @param {(payload: any) => void} fn - Callback invoked when the event is emitted.
   * @returns {() => void} Cleanup function that detaches this listener.
   */
  on(event, fn) {
    if (!this._map.has(event)) this._map.set(event, new Set());
    this._map.get(event).add(fn);
    return () => this._map.get(event)?.delete(fn);
  }

  /**
   * Dispatches an event payload to all registered listeners.
   * Listener exceptions are isolated and logged so one failing plugin cannot block others.
   *
   * @param {string} event - Namespaced event key to broadcast.
   * @param {any} [payload] - Optional data passed to each listener.
   */
  emit(event, payload) {
    this._map.get(event)?.forEach(fn => { try { fn(payload); } catch (e) { console.error(e); } });
  }
}
