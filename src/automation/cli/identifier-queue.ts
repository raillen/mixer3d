import type { IdentifierCategory } from "../../application/commands/handlers/mutation-handler.ts";

/**
 * Gerador determinístico por categoria (controle de teste do host): consome a fila
 * confiável do fixture quando houver, senão sequência `${category}-${nnn}`. Sem IDs
 * fixos no produto; os IDs reais são capturados nos outputs dos responses.
 */
export function createQueueIdentifierGenerator(
  queues: Readonly<Record<string, readonly string[]>>,
): (category: IdentifierCategory) => string {
  const pending = new Map<string, string[]>(
    Object.entries(queues).map(([category, values]) => [category, [...values]]),
  );
  const counters = new Map<string, number>();
  return (category) => {
    const next = pending.get(category)?.shift();
    if (next !== undefined) {
      return next;
    }
    const count = (counters.get(category) ?? 0) + 1;
    counters.set(category, count);
    return `${category}-${String(count).padStart(3, "0")}`;
  };
}
