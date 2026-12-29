// Compatibility API for locally registered single-project clients.
import { registered, connect } from './core/registry.mjs';
export { identify, kinds } from './core/queue.mjs';
export function openQueue() {
  return connect(registered());
}
