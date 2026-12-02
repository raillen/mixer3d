import { describe, expect, it } from "vitest";
import { ARCHIVE_MAX_BYTES } from "../../src/infrastructure/storage/mixer3d-format.ts";
import {
  createBrowserProjectStorage,
  sanitizeFileName,
  type BrowserFileHandle,
  type BrowserStoragePlatform,
} from "../../src/infrastructure/storage/browser-project-storage.ts";

/**
 * Adapter browser de storage: grants opacos, picker/FSA confirmado vs fallback
 * downloadInitiated (nunca confirmed), caps, cancelamento e erros sem paths.
 */
function createFakeHandle(name: string, content: Uint8Array) {
  const written: Uint8Array[] = [];
  let closed = false;
  let arrayBufferCalls = 0;
  const handle: BrowserFileHandle = {
    name,
    getFile: () =>
      Promise.resolve({
        size: content.length,
        arrayBuffer: () => {
          arrayBufferCalls += 1;
          return Promise.resolve(content.slice().buffer);
        },
      }),
    createWritable: () =>
      Promise.resolve({
        write: (bytes: Uint8Array<ArrayBuffer>) => {
          written.push(bytes);
          return Promise.resolve();
        },
        close: () => {
          closed = true;
          return Promise.resolve();
        },
      }),
  };
  return { handle, written, isClosed: () => closed, arrayBufferCalls: () => arrayBufferCalls };
}

function createFakePlatform(options: {
  supportsDirectWrite: boolean;
  saveHandle?: BrowserFileHandle | null;
  openHandle?: BrowserFileHandle | null;
}) {
  const downloads: { fileName: string; bytes: Uint8Array }[] = [];
  const platform: BrowserStoragePlatform = {
    supportsDirectWrite: options.supportsDirectWrite,
    pickSaveFile: () => Promise.resolve(options.saveHandle ?? null),
    pickOpenFile: () => Promise.resolve(options.openHandle ?? null),
    downloadBytes: (fileName, bytes) => {
      downloads.push({ fileName, bytes });
    },
  };
  return { platform, downloads };
}

describe("browser project storage", () => {
  it("FSA: save confirmado reporta persistent e escreve bytes reais", async () => {
    const fake = createFakeHandle("projeto.mixer3d", new Uint8Array());
    const { platform } = createFakePlatform({ supportsDirectWrite: true, saveHandle: fake.handle });
    const storage = createBrowserProjectStorage(platform);
    const resourceIdentifier = await storage.prepareSaveTarget("projeto");
    expect(resourceIdentifier).toMatch(/^[0-9a-f-]{36}$/);
    const bytes = new Uint8Array([1, 2, 3, 4]);
    const result = await storage.write(resourceIdentifier ?? "", bytes);
    expect(result).toEqual({ success: true, durability: "persistent" });
    expect(fake.isClosed()).toBe(true);
    expect(fake.written[0]).toEqual(bytes);
  });

  it("fallback: download reporta downloadInitiated, nunca confirmed", async () => {
    const { platform, downloads } = createFakePlatform({ supportsDirectWrite: false });
    const storage = createBrowserProjectStorage(platform);
    const resourceIdentifier = await storage.prepareSaveTarget("Meu Projeto");
    expect(resourceIdentifier).not.toBeNull();
    const result = await storage.write(resourceIdentifier ?? "", new Uint8Array([9, 9]));
    expect(result).toEqual({ success: true, durability: "downloadInitiated" });
    expect(downloads.length).toBe(1);
    expect(downloads[0]?.fileName).toBe("Meu Projeto.mixer3d");
    expect(downloads[0]?.bytes).toEqual(new Uint8Array([9, 9]));
  });

  it("open: read devolve os bytes do handle concedido", async () => {
    const content = new Uint8Array([5, 6, 7]);
    const fake = createFakeHandle("projeto.mixer3d", content);
    const { platform } = createFakePlatform({ supportsDirectWrite: true, openHandle: fake.handle });
    const storage = createBrowserProjectStorage(platform);
    const resourceIdentifier = await storage.prepareOpenTarget();
    const result = await storage.read(resourceIdentifier ?? "");
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.value).toEqual(content);
    }
  });

  it("resourceIdentifier sem grant é PERMISSION_DENIED (read e write)", async () => {
    const { platform } = createFakePlatform({ supportsDirectWrite: false });
    const storage = createBrowserProjectStorage(platform);
    const read = await storage.read("grant-inexistente");
    expect(read.success).toBe(false);
    if (!read.success) {
      expect(read.code).toBe("PERMISSION_DENIED");
    }
    const write = await storage.write("grant-inexistente", new Uint8Array([1]));
    expect(write.success).toBe(false);
    if (!write.success) {
      expect(write.code).toBe("PERMISSION_DENIED");
    }
  });

  it("grant de download não concede leitura", async () => {
    const { platform } = createFakePlatform({ supportsDirectWrite: false });
    const storage = createBrowserProjectStorage(platform);
    const resourceIdentifier = await storage.prepareSaveTarget("projeto");
    const read = await storage.read(resourceIdentifier ?? "");
    expect(read.success).toBe(false);
    if (!read.success) {
      expect(read.code).toBe("PERMISSION_DENIED");
    }
  });

  it("write acima do cap falha sem efeito", async () => {
    const { platform, downloads } = createFakePlatform({ supportsDirectWrite: false });
    const storage = createBrowserProjectStorage(platform);
    const resourceIdentifier = await storage.prepareSaveTarget("projeto");
    const result = await storage.write(
      resourceIdentifier ?? "",
      new Uint8Array(ARCHIVE_MAX_BYTES + 1),
    );
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.code).toBe("LIMIT_EXCEEDED");
    }
    expect(downloads.length).toBe(0);
  });

  it("read acima do cap falha antes de ler o conteúdo", async () => {
    const fake = createFakeHandle("grande.mixer3d", new Uint8Array());
    const oversized = {
      ...fake.handle,
      getFile: () =>
        Promise.resolve({
          size: ARCHIVE_MAX_BYTES + 1,
          arrayBuffer: () => Promise.reject(new Error("não deve ler")),
        }),
    };
    const { platform } = createFakePlatform({ supportsDirectWrite: true, openHandle: oversized });
    const storage = createBrowserProjectStorage(platform);
    const resourceIdentifier = await storage.prepareOpenTarget();
    const result = await storage.read(resourceIdentifier ?? "");
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.code).toBe("LIMIT_EXCEEDED");
    }
    expect(fake.arrayBufferCalls()).toBe(0);
  });

  it("picker cancelado devolve null e não concede grant", async () => {
    const { platform } = createFakePlatform({
      supportsDirectWrite: true,
      saveHandle: null,
      openHandle: null,
    });
    const storage = createBrowserProjectStorage(platform);
    expect(await storage.prepareSaveTarget("projeto")).toBeNull();
    expect(await storage.prepareOpenTarget()).toBeNull();
  });

  it("NotAllowedError vira PERMISSION_DENIED; erro genérico vira IO_ERROR sem path", async () => {
    const denied = new Error("permissão negada");
    denied.name = "NotAllowedError";
    const failingHandle: BrowserFileHandle = {
      name: "projeto.mixer3d",
      getFile: () => Promise.reject(denied),
      createWritable: () => Promise.reject(new Error("disk full")),
    };
    const { platform } = createFakePlatform({
      supportsDirectWrite: true,
      saveHandle: failingHandle,
      openHandle: failingHandle,
    });
    const storage = createBrowserProjectStorage(platform);
    const openId = await storage.prepareOpenTarget();
    const read = await storage.read(openId ?? "");
    expect(read.success).toBe(false);
    if (!read.success) {
      expect(read.code).toBe("PERMISSION_DENIED");
    }
    const saveId = await storage.prepareSaveTarget("projeto");
    const write = await storage.write(saveId ?? "", new Uint8Array([1]));
    expect(write.success).toBe(false);
    if (!write.success) {
      expect(write.code).toBe("IO_ERROR");
      expect(write.message).not.toContain("projeto.mixer3d");
    }
  });

  it("cópia defensiva: mutar o input após write não altera o payload baixado", async () => {
    const { platform, downloads } = createFakePlatform({ supportsDirectWrite: false });
    const storage = createBrowserProjectStorage(platform);
    const resourceIdentifier = await storage.prepareSaveTarget("projeto");
    const bytes = new Uint8Array([1, 2, 3]);
    await storage.write(resourceIdentifier ?? "", bytes);
    bytes[0] = 99;
    expect(downloads[0]?.bytes).toEqual(new Uint8Array([1, 2, 3]));
  });
});

describe("sanitizeFileName", () => {
  it("remove separadores/controles e garante sufixo .mixer3d", () => {
    expect(sanitizeFileName("../evil/path\\name")).toBe("evilpathname.mixer3d");
    expect(sanitizeFileName("a\u0000b\u001fc")).toBe("abc.mixer3d");
    expect(sanitizeFileName("projeto.mixer3d")).toBe("projeto.mixer3d");
    expect(sanitizeFileName("   ")).toBe("projeto.mixer3d");
    expect(sanitizeFileName('a:b*c?d"e<f>g|h')).toBe("abcdefgh.mixer3d");
  });

  it("trunca em 128 caracteres", () => {
    const long = "x".repeat(200);
    expect(sanitizeFileName(long).length).toBeLessThanOrEqual(128);
  });

  it("F01: nome longo COM sufixo preserva a extensão dentro de 128 caracteres", () => {
    const result = sanitizeFileName("x".repeat(121) + ".mixer3d");
    expect(result.length).toBeLessThanOrEqual(128);
    expect(result.endsWith(".mixer3d")).toBe(true);
    const hostile = sanitizeFileName("a/".repeat(80) + "b\\c\u0000d".repeat(40) + ".mixer3d");
    expect(hostile.length).toBeLessThanOrEqual(128);
    expect(hostile.endsWith(".mixer3d")).toBe(true);
    for (const character of '/\\:*?"<>|') {
      expect(hostile.includes(character)).toBe(false);
    }
    expect(Array.from(hostile).every((c) => (c.codePointAt(0) ?? 0) > 0x1f)).toBe(true);
  });
});
