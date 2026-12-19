/**
 * @module core/event-bus
 * @description Decoupled Pub/Sub Mediator
 * @exports EventBus
 */
export class EventBus {
  constructor() { this._map = new Map(); }
  on(event, fn) {
    if (!this._map.has(event)) this._map.set(event, new Set());
    this._map.get(event).add(fn);
    return () => this._map.get(event)?.delete(fn);
  }
  emit(event, payload) {
    this._map.get(event)?.forEach(fn => { try { fn(payload); } catch (e) { console.error(e); } });
  }
}
