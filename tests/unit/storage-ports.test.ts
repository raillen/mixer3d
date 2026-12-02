import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { createMemoryProjectStorage } from "../../src/infrastructure/storage/memory-project-storage.ts";
import { createNodeProjectStorage } from "../../src/infrastructure/storage/node-project-storage.ts";
import { createNodeSha256 } from "../../src/infrastructure/storage/node-sha256.ts";

const encoder = new TextEncoder();

describe("node-sha256: vetores conhecidos", () => {
  it("SHA-256 lowercase hex de bytes reais", () => {
    const hash = createNodeSha256();
    expect(hash.sha256(encoder.encode("abc"))).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
    expect(hash.sha256(new Uint8Array(0))).toBe(
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    );
  });
});

describe("memory adapter: Map volátil com cópias defensivas", () => {
  it("write/read roundtrip e durabilidade volátil", async () => {
    const storage = createMemoryProjectStorage();
    const bytes = encoder.encode("conteudo");
    const written = await storage.write("resource-1", bytes);
    expect(written.success).toBe(true);
    if (written.success) {
      expect(written.durability).toBe("volatile");
    }
    const read = await storage.read("resource-1");
    expect(read.success).toBe(true);
    if (read.success) {
      expect(read.value).toEqual(bytes);
    }
  });

  it("read de recurso ausente → NOT_FOUND", async () => {
    const storage = createMemoryProjectStorage();
    const read = await storage.read("missing");
    expect(read.success).toBe(false);
    if (!read.success) {
      expect(read.code).toBe("NOT_FOUND");
    }
  });

  it("cópias defensivas: mutar o retornado ou o input não altera o armazenado", async () => {
    const storage = createMemoryProjectStorage();
    const input = encoder.encode("abc");
    await storage.write("resource-1", input);
    input[0] = 0x78;
    const read = await storage.read("resource-1");
    expect(read.success).toBe(true);
    if (read.success) {
      expect(read.value[0]).toBe(0x61);
      read.value[0] = 0x79;
    }
    const again = await storage.read("resource-1");
    expect(again.success).toBe(true);
    if (again.success) {
      expect(again.value[0]).toBe(0x61);
    }
  });

  it("write acima do cap falha e preserva o valor anterior", async () => {
    const storage = createMemoryProjectStorage({ maxBytes: 8 });
    await storage.write("resource-1", encoder.encode("12345678"));
    const over = await storage.write("resource-1", encoder.encode("123456789"));
    expect(over.success).toBe(false);
    if (!over.success) {
      expect(over.code).toBe("LIMIT_EXCEEDED");
    }
    const read = await storage.read("resource-1");
    expect(read.success).toBe(true);
    if (read.success) {
      expect(read.value).toEqual(encoder.encode("12345678"));
    }
  });
});

describe("Node adapter: filesystem real em diretório temporário", () => {
  let root: string;

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), "mixer3d-storage-"));
  });

  afterEach(async () => {
    await fs.chmod(root, 0o700).catch(() => undefined);
    await fs.rm(root, { recursive: true, force: true });
  });

  function storageWith(grants: ReadonlyMap<string, string>, maxBytes?: number) {
    return createNodeProjectStorage(
      maxBytes === undefined
        ? { rootDirectory: root, grants }
        : { rootDirectory: root, grants, maxBytes },
    );
  }

  it("write/read roundtrip com durabilidade persistente e replace same-filesystem", async () => {
    const storage = storageWith(new Map([["project", "project.mixer3d"]]));
    const first = encoder.encode("versao-1");
    const written = await storage.write("project", first);
    expect(written.success).toBe(true);
    if (written.success) {
      expect(written.durability).toBe("persistent");
    }
    const second = encoder.encode("versao-2-mais-longa");
    expect((await storage.write("project", second)).success).toBe(true);
    const read = await storage.read("project");
    expect(read.success).toBe(true);
    if (read.success) {
      expect(read.value).toEqual(second);
    }
    expect(await fs.readdir(root)).toEqual(["project.mixer3d"]);
  });

  it("falha de IO preserva o arquivo anterior e não deixa temporário", async () => {
    const storage = storageWith(new Map([["project", "project.mixer3d"]]));
    const original = encoder.encode("conteudo-original");
    await storage.write("project", original);
    await fs.chmod(root, 0o500);
    const failed = await storage.write("project", encoder.encode("novo-conteudo"));
    expect(failed.success).toBe(false);
    if (!failed.success) {
      expect(failed.code).toBe("IO_ERROR");
    }
    const read = await storage.read("project");
    expect(read.success).toBe(true);
    if (read.success) {
      expect(read.value).toEqual(original);
    }
    expect(await fs.readdir(root)).toEqual(["project.mixer3d"]);
    await fs.chmod(root, 0o700);
  });

  it("resourceIdentifier sem grant → PERMISSION_DENIED (read e write)", async () => {
    const storage = storageWith(new Map([["project", "project.mixer3d"]]));
    const read = await storage.read("unknown");
    expect(read.success).toBe(false);
    if (!read.success) {
      expect(read.code).toBe("PERMISSION_DENIED");
    }
    const write = await storage.write("unknown", encoder.encode("x"));
    expect(write.success).toBe(false);
    if (!write.success) {
      expect(write.code).toBe("PERMISSION_DENIED");
    }
  });

  it.each([
    ["../escape.mixer3d", "traversal"],
    ["/tmp/escape.mixer3d", "absoluto fora do root"],
  ])("grant inseguro %s (%s) → PERMISSION_DENIED", async (granted) => {
    const storage = storageWith(new Map([["bad", granted]]));
    const write = await storage.write("bad", encoder.encode("x"));
    expect(write.success).toBe(false);
    if (!write.success) {
      expect(write.code).toBe("PERMISSION_DENIED");
    }
  });

  it("alvo symlink: read rejeitado (O_NOFOLLOW) e write recusado", async () => {
    const outside = path.join(root, "..", `outside-${path.basename(root)}`);
    await fs.writeFile(outside, "segredo");
    await fs.symlink(outside, path.join(root, "link"));
    const storage = storageWith(new Map([["link", "link"]]));
    const read = await storage.read("link");
    expect(read.success).toBe(false);
    const write = await storage.write("link", encoder.encode("x"));
    expect(write.success).toBe(false);
    if (!write.success) {
      expect(write.code).toBe("PERMISSION_DENIED");
    }
    await fs.rm(outside, { force: true });
  });

  it("diretório pai symlink para fora do root → PERMISSION_DENIED", async () => {
    const outsideDirectory = await fs.mkdtemp(path.join(os.tmpdir(), "mixer3d-outside-"));
    await fs.symlink(outsideDirectory, path.join(root, "sub"));
    const storage = storageWith(new Map([["escaped", "sub/file.mixer3d"]]));
    const write = await storage.write("escaped", encoder.encode("x"));
    expect(write.success).toBe(false);
    if (!write.success) {
      expect(write.code).toBe("PERMISSION_DENIED");
    }
    await fs.rm(outsideDirectory, { recursive: true, force: true });
  });

  it("write acima do cap preserva o arquivo anterior", async () => {
    const storage = storageWith(new Map([["project", "project.mixer3d"]]), 8);
    await storage.write("project", encoder.encode("12345678"));
    const over = await storage.write("project", encoder.encode("123456789"));
    expect(over.success).toBe(false);
    if (!over.success) {
      expect(over.code).toBe("LIMIT_EXCEEDED");
    }
    const read = await storage.read("project");
    expect(read.success).toBe(true);
    if (read.success) {
      expect(read.value).toEqual(encoder.encode("12345678"));
    }
  });

  it("read de arquivo acima do cap → LIMIT_EXCEEDED antes de carregar", async () => {
    const storage = storageWith(new Map([["project", "project.mixer3d"]]), 8);
    await fs.writeFile(path.join(root, "project.mixer3d"), encoder.encode("123456789"));
    const read = await storage.read("project");
    expect(read.success).toBe(false);
    if (!read.success) {
      expect(read.code).toBe("LIMIT_EXCEEDED");
    }
  });

  it("read de arquivo inexistente → IO_ERROR", async () => {
    const storage = storageWith(new Map([["project", "missing.mixer3d"]]));
    const read = await storage.read("project");
    expect(read.success).toBe(false);
    if (!read.success) {
      expect(read.code).toBe("IO_ERROR");
    }
  });
});
