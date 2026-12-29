import { createQueue } from './core/queue.mjs';
export const actors = ['Builder', 'Archivist', 'Checker'];
export function openQueue(dir) {
  return createQueue(dir, { actors, filename: 'sample.sqlite', reviewer: 'Checker' });
}
