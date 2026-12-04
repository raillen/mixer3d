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

/** Devolve o identificador a selecionar, ou null quando o clique foi no vazio. */
export function choosePick(request: PickRequest): string | null {
  // TODO(human): ciclo de seleção em cliques repetidos (MIX-017; remover quando
  // o ciclo entre objetos sobrepostos estiver implementado e testado).
  return request.hits[0]?.identifier ?? null;
}
