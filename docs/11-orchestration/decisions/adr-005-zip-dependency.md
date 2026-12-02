# ADR-005 — Dependência ZIP para o formato nativo .mixer3d (MIX-007)

- **Status:** accepted (orquestrador lead, 2026-12-02), com gates de verificação obrigatórios na execução de MIX-007.
- **Data:** 2026-12-02
- **Task:** [MIX-007](../tasks/MIX-007.md)
- **Contexto:** [storage-and-security.md](../../10-contracts/storage-and-security.md) define o formato `.mixer3d` v1 como ZIP sem criptografia com `manifest.json` + `document.json`, limites rígidos e parser strict. A arquitetura ([architecture.md](../../01-engine/architecture.md)) já propunha `fflate` para ZIP. O pacote MIX-007 exige ADR/licença para a dependência ZIP.

## Alternativas

| Opção | Avaliação |
|---|---|
| **fflate** | MIT, zero dependências transitivas, browser+Node, API sync/async, sem `eval`, amplamente usado, pequeno. Atende compressão/descompressão ZIP com controle de streaming para checar limites durante descompressão. |
| jszip | Maior, com dependências; promessa de alto nível desnecessária; superfície de suprimento maior. |
| adm-zip | Node-only; não serve ao bundle browser futuro (MIX-010). |
| ZIP próprio | Reinventar parser de formato hostil é risco de segurança desproporcional; AGENTS proíbe dependência/esforço sem necessidade comprovada — aqui a biblioteca é a necessidade comprovada. |

## Decisão

**`fflate`**, versão **exata** pinada na execução de MIX-007 (`npm view fflate version` no momento; registrar a versão escolhida no handoff e neste ADR como nota de implementação). Dependência de runtime direta, única adição ao package.json/lockfile nesta tarefa.

Justificativa: menor superfície que atende ao contrato (MIT, zero transitivos, isomórfico), permite checagem de limites antes/durante descompressão (exigência do threat model), sem `eval`/builtins Node no caminho browser.

## Gates de verificação (MIX-007)

1. `npm view fflate version license dependencies` — confirmar MIT e zero transitivos; registrar metadados reais.
2. `npm audit` 0 vulnerabilidades; varredura de licença do delta do lockfile (nenhum GPL).
3. Delta de bundle medido vs baseline (568,46/146,57 kB) — storage ainda fora do grafo do entry browser até MIX-010; registrar honestamente.
4. Guarda de build `mixer3d-reject-server-only-modules` continua passando; `node:crypto`/`node:fs` somente em adapters Node, nunca no codec isomórfico nem no bundle browser.
5. Limites do contrato checados antes E durante descompressão (não confiar no cabeçalho declarado): document.json 16 MiB, ZIP 32 MiB, total 64 MiB, 128 entradas, nomes exatos (`manifest.json`, `document.json`), rejeição de traversal/absoluto/`..`/NUL/duplicatas/symlinks.

## Consequências

- Codec isomórfico em `src/infrastructure/storage/` com porta de hash SHA-256 injetada (Node adapter usa `node:crypto`; browser adapter futuro usa WebCrypto; memory adapter de teste usa hash Node). SHA-256 dos bytes reais de `document.json`, não do objeto JS.
- Não exigir ZIP bytes determinísticos; comparar canonical document digest + manifest.
- Reavaliar se fflate mostrar lacuna de streaming/limites nos testes hostis; fallback exige novo ADR, não contorno silencioso.

## Evidência

Decisão do orquestrador baseada na arquitetura proposta e no contrato de storage; **metadados npm e medições são gates de MIX-007**, não fatos verificados nesta decisão. Nota de implementação com a versão pinada e os resultados dos gates deve ser anexada a este ADR no handoff.
