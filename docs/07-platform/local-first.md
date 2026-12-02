# Plataforma local-first, segurança e interoperabilidade

Site estático GitHub Pages entrega HTML/JS/CSS/WASM, não recebe modelos. PWA service worker versionado e precache essencial, offline após instalação/cache; atualizações só quando seguras para projeto não salvo. Browser processa CPU/GPU/RAM local; APIs e quotas limitam acesso. Sem analytics/upload padrão, fonts e WASM self-hosted. Node companion opcional só automação, não backend obrigatório.

## Persistência
File System Access API quando suportada/permitida; fallback input file + download; OPFS para autosave binário e recuperação, IndexedDB para metadata/handles autorizados, LocalStorage só preferências pequenas. navigator.storage.estimate/persist quando disponível; não prometer persistência garantida, mostrar quota/backup. OPFS não é backup; clearing site data pode apagar autosaves. Checkpoint versionado com manifesto/checksum e journal/atomic pointer, verificar load antes de substituir último bom; autosave coalescido, revisão, sem bloquear UI. Detectar projeto modificado, close confirmation, recovery dialog, export backup. Multiple tabs: lock/lease ou read-only, BroadcastChannel/Web Locks onde suportado; evitar concorrência de autosaves.

## Formato nativo .mixer3d v1 (implementado — MIX-007 fase 1)
ZIP sem criptografia com **exatamente** `manifest.json` + `document.json`, UTF-8 sem BOM. `document.json` é o JSON canônico D2 de `DocumentData` (reusa `engine/document/canonical-json.ts`); `manifest.json` = `{format:"mixer3d", schemaVersion:1, documentIdentifier, documentRevision, entries:[{path:"document.json", byteLength, sha256}]}`. SHA-256 dos **bytes reais** de `document.json` (não do objeto JS) via porta de hash injetada. Bytes do ZIP não precisam ser determinísticos (timestamps/compressão variam); a igualdade de conteúdo compara digest canônico + manifest. Revision é salva no manifest para reabertura; histórico/session tokens não persistem.

Módulos em `src/infrastructure/storage/`:
- `mixer3d-codec.ts` — `encodeMixer3d(document, revision, hash)` / `decodeMixer3d(bytes, hash)`. Encode valida o documento antes de persistir; decode é o **staging strict**: valida assinatura, estrutura ZIP, nomes, limites, manifest, checksums e schema/semântica (`validateDocumentData`) ANTES de devolver documento. Puro: nunca muta input nem estado externo; falha (incluindo versão futura) devolve diagnóstico sem substituir nada. A troca do documento ativo e a decisão sobre dirty são da camada de comando (fase 2).
- `strict-zip-entries.ts` — leitor ZIP streaming (fflate `Unzip` + `UnzipInflate`/`UnzipPassThrough`) com caps rígidos na acumulação real; o tamanho declarado no cabeçalho nunca é usado para alocar nem aceitar.
- `mixer3d-manifest.ts` / `mixer3d-format.ts` — schema do manifest, serialização canônica e constantes/limites.
- `sha256-port.ts` (interface) + `node-sha256.ts` (adapter Node `node:crypto`); browser futuro (MIX-010) usa WebCrypto.
- `project-storage.ts` (port) + `memory-project-storage.ts` (Map, volátil) + `node-project-storage.ts` (fs real).

**Ports `ProjectStorage`** read/write por `resourceIdentifier` **opaco** (capability concedida pelo host, nunca caminho cru do payload). Memory adapter: Map com cópias defensivas, durabilidade `volatile`. Node adapter: grants `identifier→caminho` dentro de um root autorizado; write = arquivo temporário no MESMO diretório (`O_CREAT|O_EXCL` 0600) + `fsync` + `rename` sobre o alvo; read = `O_NOFOLLOW` + `fstat` no mesmo fd com cap de bytes. **Limites reais declarados:** rename é atômico em POSIX same-filesystem; em filesystems sem rename atômico a substituição é best-effort — **sem promessa universal de atomicidade**; não há fsync do diretório (entrada de diretório sem durabilidade garantida contra queda de energia). Qualquer falha antes do rename **preserva o arquivo anterior** e remove o temporário best-effort. Staging nunca limpa dirty (semântica de dirty é da fase 2/comando).

**Limites (checados antes E durante a descompressão):**
| Limite | Valor |
|---|---:|
| document.json descomprimido | 16 MiB |
| ZIP compactado | 32 MiB |
| total descomprimido | 64 MiB |
| entradas ZIP | 128 (subset v1 é mais restrito: 2 nomes exatos) |

A descompressão alimenta o inflater em chunks pequenos (4 KiB) e aborta assim que a saída real acumulada cruza o cap, limitando o overshoot de um zip bomb mesmo com cabeçalho mentiroso.

**Segurança do parser:** rejeita checksum/byteLength incorretos, schema futuro (`UNSUPPORTED_SCHEMA_VERSION`), chaves JSON duplicadas e forma não canônica (igualdade byte-a-byte com canonical JSON), nomes duplicados, entradas extras, traversal/`..`/absoluto/NUL/backslash e symlinks. **Symlinks:** o subset aceita apenas os 2 nomes exatos e o codec **nunca extrai entradas para o filesystem** (o Node adapter grava o arquivo `.mixer3d` inteiro como blob opaco via temp+rename); uma entrada symlink com nome fora do subset é rejeitada pelo nome, e uma nomeada `document.json` carrega o caminho alvo como conteúdo, que falha a validação de documento — nenhum symlink é materializado. fflate não expõe attrs no read, então a defesa é whitelist + nunca-extrair + validação de conteúdo, não um parser ZIP próprio (ADR-005). Erros de IO não expõem paths sensíveis (apenas operação + errno).

**Exceção de configuração D-M7-2 (autorizada pelo orquestrador):** `svelte-check` type-checa todo `src/**/*.ts` com `types:["vite/client"]` (sem tipos Node), então adapters Node em `src/infrastructure/storage/` não passariam no projeto browser. Seguindo o padrão de `src/entries/node.ts`, `tsconfig.browser.json` exclui `src/infrastructure/storage/node-*.ts` e `tsconfig.node.json` inclui `src/infrastructure/storage/**/*.ts`. Somente os dois arquivos `node-*.ts` são Node-only; codec, ports e memory adapter permanecem isomórficos no projeto browser, sem builtins Node. A guarda `mixer3d-reject-server-only-modules` continua ativa e o bundle browser não inclui storage até MIX-010.

**Testes:** `tests/contracts/format-mixer3d.test.ts` (roundtrip vazio/cubo/transformado, matriz hostil, limites exatos/+1, zip bomb, cabeçalho mentiroso), `tests/unit/storage-codec.test.ts` (validação de encode, staging puro, hash injetado, ordem/compressão), `tests/unit/storage-ports.test.ts` (memory + Node fs real em temp dir, IO failure preserva anterior, grants/symlink/traversal, caps).

**Pendente (fase 2, após MIX-006):** handlers `project.save`/`project.open`, extensão do lifecycle no dispatcher, bindings no registry, dirty confirmation, stale during IO, `downloadInitiated ≠ confirmed`. Expansões futuras do formato (meshes/*.bin, materials/, textures/, skeletons/, animations/, references/, procedural/, thumbnail.webp), migrações versionadas, OPFS robusto e adapter browser file permanecem no roadmap (MIX-010+); não implementadas nem fingidas nesta fase.

## Interchange
MVP GLB/glTF, OBJ, PNG/JPEG/WebP, projeto nativo. V1 SVG paths, JSON CraftSuite, atlas ZIP; futuro FBX/STL/PLY e Petunia. GLB principal com materiais compatíveis, skeleton/animations; OBJ não suporta rig/anim e perde atributos. Three.js GLTFLoader/Exporter; glTF Transform opcional, glTF Validator. Export snapshot + validation report: transforms, normals, UV, texture sizes, bone influences, triangles, materials, unsupported shaders/recipes, missing resources. Bake ou avisar, nunca silenciar perda. Referências/overlays não são exportados por default. Exportar arquivo local autorizado; nenhum caminho remoto por MCP sem escolha explícita.
