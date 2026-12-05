# experiments/half-edge

Spike MIX-012 ([ADR-002](../../docs/11-orchestration/decisions/adr-002-half-edge-representation.md)).
O kernel virou código de produção em MIX-018 e **mora em
`src/engine/geometry/editable-mesh/`** — este diretório não tem mais uma segunda
cópia da implementação.

O que ficou aqui:

- `corpus.ts` — polygon soups determinísticos (cubo, plano aberto, n-gon côncavo,
  non-manifold) usados pelos testes do kernel e pelo benchmark.
- `library-half-edge-adapter.ts` — adaptador de `three-mesh-halfedge`, a
  biblioteca descartada; serve à comparação e à documentação dos defeitos.
- `measure-corpus.ts`, `run-memory-measurement.ts` — medições do spike.
- `three-mesh-halfedge-esm.d.ts` — tipos mínimos da biblioteca.

`docs/11-orchestration/reviews/MIX-012.md` cita caminhos e linhas da cópia do
spike como evidência histórica da revisão; o código correspondente está no
kernel de produção.
