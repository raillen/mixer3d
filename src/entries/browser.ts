import { mount } from "svelte";
import { createFoundationStorageRegistry } from "../application/commands/command-registry.ts";
import { createCommandDispatcher } from "../application/transactions/command-dispatcher.ts";
import { createBrowserProjectStorage } from "../infrastructure/storage/browser-project-storage.ts";
import type {
  BrowserFileHandle,
  BrowserStoragePlatform,
} from "../infrastructure/storage/browser-project-storage.ts";
import { createBrowserSha256 } from "../infrastructure/storage/browser-sha256.ts";
import ApplicationShell from "../interface/application-shell.svelte";
import { createEditorController } from "../interface/editor-controller.ts";

/**
 * Composition root browser (MIX-010): monta registry/dispatcher/ports concretos
 * explicitamente. O cliente local "browser-owner" recebe capabilities de owner
 * porque os grants de arquivo são mediados por pickers com gesto do usuário
 * (filesystem.readGranted/writeGranted nunca vêm do payload).
 */
const OWNER_CAPABILITIES: readonly string[] = [
  "project.create",
  "document.read",
  "document.write",
  "session.control",
  "project.save",
  "project.open",
  "filesystem.readGranted",
  "filesystem.writeGranted",
];

const CLIENT_IDENTIFIER = "browser-owner";

const MIXER3D_FILE_TYPES = [
  { description: "Projeto Mixer3D", accept: { "application/zip": [".mixer3d"] } },
];

interface SaveFilePickerOptions {
  suggestedName?: string;
  types?: typeof MIXER3D_FILE_TYPES;
}

interface OpenFilePickerOptions {
  types?: typeof MIXER3D_FILE_TYPES;
  multiple?: boolean;
}

// File System Access API não está no lib.dom padrão; tipos mínimos locais.
declare global {
  interface Window {
    showSaveFilePicker?: (options?: SaveFilePickerOptions) => Promise<FileSystemFileHandle>;
    showOpenFilePicker?: (
      options?: OpenFilePickerOptions,
    ) => Promise<readonly FileSystemFileHandle[]>;
  }
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

async function pickSaveFile(suggestedName: string): Promise<BrowserFileHandle | null> {
  if (window.showSaveFilePicker === undefined) {
    return null;
  }
  try {
    return await window.showSaveFilePicker({ suggestedName, types: MIXER3D_FILE_TYPES });
  } catch (error) {
    if (isAbortError(error)) {
      return null;
    }
    throw error;
  }
}

async function pickOpenFile(): Promise<BrowserFileHandle | null> {
  if (window.showOpenFilePicker !== undefined) {
    try {
      const handles = await window.showOpenFilePicker({
        types: MIXER3D_FILE_TYPES,
        multiple: false,
      });
      return handles[0] ?? null;
    } catch (error) {
      if (isAbortError(error)) {
        return null;
      }
      throw error;
    }
  }
  return pickOpenFileViaInput();
}

/** Fallback explícito de abertura: input file nativo (sem File System Access API). */
function pickOpenFileViaInput(): Promise<BrowserFileHandle | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".mixer3d,application/zip";
    input.addEventListener("change", () => {
      const file = input.files?.[0];
      if (file === undefined) {
        resolve(null);
        return;
      }
      resolve({
        name: file.name,
        getFile: () => Promise.resolve(file),
        createWritable: () => Promise.reject(new Error("handle de abertura é somente leitura.")),
      });
    });
    input.addEventListener("cancel", () => {
      resolve(null);
    });
    input.click();
  });
}

/** Fallback explícito de save: download iniciado NÃO confirma gravação (downloadInitiated). */
function downloadBytes(fileName: string, bytes: Uint8Array<ArrayBuffer>): void {
  const blob = new Blob([bytes], { type: "application/zip" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  // Revoga depois do clique: o navegador precisa do URL vivo para iniciar o download.
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}

const platform: BrowserStoragePlatform = {
  supportsDirectWrite: typeof window.showSaveFilePicker === "function",
  pickSaveFile,
  pickOpenFile,
  downloadBytes,
};

const storage = createBrowserProjectStorage(platform);
const hash = createBrowserSha256();
const registry = createFoundationStorageRegistry(storage, hash);

const dispatcher = createCommandDispatcher({
  registry,
  clients: new Map([[CLIENT_IDENTIFIER, OWNER_CAPABILITIES]]),
  createIdentifier: () => crypto.randomUUID(),
  reportError: (diagnostic) => {
    controller.reportDiagnostic(diagnostic);
  },
  subscribers: [
    (changeSet) => {
      controller.handleChangeSet(changeSet);
    },
  ],
  // P2-F01: o MESMO hash do registry alimenta o dirty content-based do dispatcher.
  hash,
  // Confirmações síncronas do host: dialog nativo tem cancelamento e restauração de foco.
  confirmDirtyReplacement: () =>
    window.confirm("O projeto atual tem alterações não salvas. Substituir mesmo assim?"),
  confirmHistoryOverflow: (request) =>
    window.confirm(
      `Histórico no limite (${request.reason}). Aplicar a mudança sem entrada de Undo?`,
    )
      ? "applyWithoutUndo"
      : "cancel",
});

const controller = createEditorController({
  dispatcher,
  clientIdentifier: CLIENT_IDENTIFIER,
  prepareSaveTarget: (suggestedName) => storage.prepareSaveTarget(suggestedName),
  prepareOpenTarget: () => storage.prepareOpenTarget(),
  createRequestIdentifier: () => crypto.randomUUID(),
});

const mountPoint = document.querySelector<HTMLDivElement>("#app");
if (mountPoint === null) {
  throw new Error('Elemento de montagem "#app" não encontrado em index.html.');
}

mount(ApplicationShell, { target: mountPoint, props: { controller, registry } });
