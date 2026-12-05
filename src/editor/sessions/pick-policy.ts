/**
 * Política de seleção por clique no viewport (v0.2). Pura: o renderer informa os
 * objetos sob o ponteiro e o host despacha selection.set com o resultado.
 */
export interface PickRequest {
  /** Objetos sob o ponteiro, do mais próximo ao mais distante, sem repetição. */
  readonly hits: readonly { readonly identifier: string }[];
  readonly activeIdentifier: string | null;
  /** Clique no mesmo ponto (≤ 4 px) do clique anterior. */
  readonly repeated: boolean;
}

/**
 * Devolve o identificador a selecionar, ou null quando o clique foi no vazio.
 * Clique repetido no mesmo ponto avança para o próximo objeto sobreposto e
 * fecha o ciclo, a única forma de alcançar um objeto atrás de outro no viewport.
 */
export function choosePick(request: PickRequest): string | null {
  const first = request.hits[0];
  if (first === undefined) {
    return null;
  }
  if (!request.repeated || request.activeIdentifier === null) {
    return first.identifier;
  }
  const activeIndex = request.hits.findIndex((hit) => hit.identifier === request.activeIdentifier);
  if (activeIndex === -1) {
    return first.identifier;
  }
  return request.hits[(activeIndex + 1) % request.hits.length]?.identifier ?? first.identifier;
}
