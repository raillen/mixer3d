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

## Nota de implementação — MIX-007 fase 1 (2026-12-02, baseline 4120e9f)

**Versão pinada:** `fflate@0.8.3` exata (`npm install --save-exact fflate`). Única adição ao package.json; o lockfile já continha fflate como transitivo dev — o delta apenas o promove a dependência de runtime direta (`+"fflate":"0.8.3"` no root, `-"dev":true` na entrada). Nenhum pacote novo.

**Gates executados (resultados reais):**
1. `npm view fflate version license dependencies` → version **0.8.3**, license **MIT**, dependencies **ausente** (zero transitivos de runtime). Sem scripts de install/postinstall (apenas build/prepack, não executados na instalação); devDependencies não instaladas em runtime.
2. `npm audit` → **0 vulnerabilidades** (no `npm ci` baseline e após o pin). Varredura de licença do delta do lockfile: apenas fflate **MIT**; **0 GPL/AGPL/LGPL** em todo o lockfile.
3. Delta de bundle vs baseline (568,46/146,57 kB): **568,46 kB / gzip 146,57 kB — delta 0**. Storage permanece **fora do grafo do entry browser** até MIX-010; `grep` em `dist/` para builtins Node, marcadores dos adapters Node, fflate e literais do formato = **0**.
4. Guarda `mixer3d-reject-server-only-modules`: **passa** (`tests/server-only-modules.test.ts` 2/2; `vite build` sem erro). `node:crypto`/`node:fs`/`node:path` confinados a `node-sha256.ts`/`node-project-storage.ts`; o codec isomórfico importa `fflate/browser` (JS puro, sem builtins Node).
5. Limites antes E durante descompressão: streaming fflate `Unzip` com acumulação da saída **real** capped (chunks de entrada de 4 KiB); o cabeçalho declarado nunca é usado para alocar nem aceitar. Testes hostis passam: zip bomb (20 MiB), cabeçalho mentiroso (originalSize 100, expansão real 20 MiB), limites exatos/+1 de 16/32/64 MiB, cap de 128 entradas (subset v1 mais restrito: 2 nomes exatos), rejeição de traversal/absoluto/`..`/NUL/backslash/duplicatas/symlink.

**Porta de hash injetada:** interface `Sha256Port`; adapter Node `node-sha256.ts` (`node:crypto`); SHA-256 dos bytes reais de `document.json`. Codec/ports/memory adapter isomórficos; browser futuro (MIX-010) usará WebCrypto.

**Exceção de configuração D-M7-2 (autorizada pelo orquestrador):** `svelte-check` type-checa todo `src/**/*.ts` com `types:["vite/client"]` (sem tipos Node), então adapters Node em `src/infrastructure/storage/` não passariam no projeto browser. Seguindo o padrão de `src/entries/node.ts`: `tsconfig.browser.json` exclui `src/infrastructure/storage/node-*.ts`; `tsconfig.node.json` inclui `src/infrastructure/storage/**/*.ts`. Somente os dois `node-*.ts` são Node-only; codec, ports e memory adapter permanecem no projeto browser. Sem `/// <reference types="node" />`.

**Proveniência deste arquivo:** ADR-005 não existia no baseline 4120e9f (aceito no main em 24ebce7). Materializado no worktree a partir do conteúdo aceito (somente leitura do main) + esta nota; **checkout main não modificado**.

**Gate consolidado:** `npm run check` **exit 0** — typecheck/lint/format/build limpos, **397 testes** (345 preservados byte-idênticos + 52 novos: 31 contrato de formato + 21 unit codec/ports).

**Limitações honestas:** rename atômico em POSIX same-filesystem (best-effort onde não suportado); sem fsync do diretório (durabilidade da entrada de diretório contra queda de energia não garantida); defesa de symlink = whitelist de nomes exatos + nunca extrair para filesystem + validação de conteúdo (fflate não expõe attrs no read, e ADR-005 proíbe parser ZIP próprio); memory adapter volátil.

**Fase 2 pendente (NOT RUN):** handlers `project.save`/`project.open`, extensão do lifecycle no dispatcher, bindings no registry, F-13/F-14/F-15 em nível de comando, dirty confirmation, stale during IO, `downloadInitiated ≠ confirmed`. Liberados apenas após aceite de MIX-006.

## Nota de implementação — MIX-010 (browser SHA-256, decisão D-M10-1)

**Desvio da expectativa "WebCrypto":** a porta `Sha256Port.sha256(bytes): string` é SYNC, chamada pelo codec e pelo `contentDirty()` do dispatcher em todo commit autoral/history/save. WebCrypto `crypto.subtle.digest` é ASYNC-only; browsers não têm API SHA-256 sync. A expectativa original do ADR-005 ("browser futuro usará WebCrypto") é inviável sem mudar interfaces compartilhadas.

**Decisão D-M10-1 (orquestrador, 2026-12-02):** adapter browser sync via **`js-sha256@1.1.0`** (MIT, zero transitivos, unpacked 91 kB, mantido por emn178, modificado 2026-11-18 — metadados verificados via `npm view`). Dependência de runtime exata, única adição. `browser-sha256.ts` satisfaz a interface SYNC existente — zero mudanças na porta/dispatcher/codec/Node/CLI.

**Alternativas rejeitadas:** (A) SHA-256 pure-TS próprio (~120 linhas) — reinventa algoritmo especializado que biblioteca proven resolve (architecture.md: "Bibliotecas resolvem algoritmos especializados"; "reutilize antes de reescrever"); (B) porta async + codec/handlers/dispatcher async — toca `src/application`, quebra paridade de dispatch sync, desproporcional à fatia mínima; (C) digest pré-computado no save async — insuficiente (contentDirty em undo/redo também precisa de hash sync); (D) escolhido.

**Gates obrigatórios (MIX-010):** testes diferenciais do adapter vs `node:crypto` (FIPS vectors, fronteiras 0/1/55/56/64/127/128 bytes, buffers aleatórios até 1 MiB, bytes de documento canônico); `npm audit` 0; varredura de licença (MIT, sem GPL); delta de bundle medido vs baseline; guarda de build browser (js-sha256 JS puro, sem Node/MCP). É digest de conteúdo/checksum, não primitiva de autenticação.

## Nota de implementação — MIX-007 fase 2 (2026-12-02, baseline bebaccd)

**Escopo entregue:** handlers `project.save`/`project.open` (`src/application/commands/handlers/project-save.ts`/`project-open.ts`) reutilizando `encodeMixer3d`/`decodeMixer3d` e os ports memory/Node da fase 1 **sem alteração**; extensão do contrato de lifecycle no dispatcher (`WriterState.savedCheckpoint`; outcome `lifecycle` com `savedRevision`/`dirty`/`checkpointDigest` para open; novo outcome `checkpoint` para save sem substituir documento nem incrementar revision); `AsyncMutationHandler` + entrada `dispatchAsync` (mesmo pipeline serializado, target capturado antes do I/O e revalidado no commit, sem lock através do I/O/consentimento); bindings em `createFoundationStorageRegistry(storage, hash)` (18 handlers reais, discovery anuncia save/open; composições MIX-004/005/006 preservadas). Replay determinístico **completo de 23 steps sem overrides**; F-13/F-14/F-15 em nível de **COMANDO**.

**F01 (MIX-007-F01, decisão D-M7-3 opção a) — limitação de semântica streaming documentada + teste de comportamento:** o leitor `readStrictZipEntries` usa fflate `Unzip` (parser de local headers em streaming) que **não exige EOCD/central directory**. Archive sem EOCD/central directory (ou com lixo após EOCD) mas com todo o conteúdo das entradas presente e completo é **aceito** (integridade de conteúdo fully validated: canonical JSON + schema/semântica + SHA-256; caps aplicados). **Truncamento é rejeitado (`INVALID_ARCHIVE`) quando qualquer entrada falta/incompleta.** Nenhuma checagem de magic EOCD na cauda foi adicionada (opção b NÃO adotada: ADR-005 proíbe parser ZIP próprio; risco de falso-reject de ZIPs válidos com comentário/zip64; completude estrita de container registrada como hardening futuro, não requisito da v0.1). Documentado em `docs/07-platform/local-first.md` (§Limitação de semântica streaming) e nesta nota; teste de comportamento `tests/unit/storage-streaming-limitation.test.ts` (EOCD-less com conteúdo completo aceito; truncamento mid-content rejeitado).

**Durability:** `StorageWriteSuccess.durability` ganha o valor `downloadInitiated` (ajuste mínimo ao port), **reservado ao adapter browser futuro (MIX-010)** — memory (`volatile`) e Node (`persistent`) nunca o reportam. A camada de comando trata `downloadInitiated` como não confirmado: não registra checkpoint, não limpa dirty, não emite `saved`. Testado em nível de comando com port stub do host (não é adapter browser real shipping). `downloadInitiated ≠ confirmed` exercised; nenhuma promessa falsa de durabilidade.

**Gates executados (resultados reais):** `npm ci` exit 0 (Node v26.13.0, npm 11.20.0; fflate 0.8.3 já pinado, nenhuma dependência nova). `npm run check` **exit 0** — typecheck (tsc engine + svelte-check 0 errors/0 warnings + tsc node), eslint `--max-warnings=0`, prettier check, **vitest 37 arquivos / 485 testes** (448 preservados byte-idênticos + 37 novos: replay completo 4 + save/open comando 27 + lifecycle 5 + F01 streaming 1), vite build OK. Delta de bundle vs baseline (568,46/146,57 kB): **0** — application/storage permanecem **fora do grafo do entry browser** (o shell Svelte importa apenas rendering); guarda `mixer3d-reject-server-only-modules` passa; `node:crypto/fs/path` confinados aos adapters Node, `node:zlib` (crc32) apenas em fixture de teste. Nenhum `any`/suppression/non-null assertion injustificado nos módulos novos.

**Limitações honestas (fase 2):** rename atômico POSIX same-filesystem (best-effort onde não suportado), sem fsync de diretório (fase 1); memory adapter volátil; `downloadInitiated` real/browser file adapter/OPFS recovery/migrations/multiple tabs permanecem MIX-010+ (não implementados nem fingidos). Save memory adapter confirma bytes armazenados, não prova atomicidade no browser/Node real. F-13/F-14/F-15 agora exercitados como COMANDO; aceitação/verified depende do orquestrador.
