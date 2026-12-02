import { describe, expect, it } from "vitest";
import {
  DIAGNOSTICS_LIMIT,
  FIELD_PATH_MAX_LENGTH,
  MESSAGE_MAX_LENGTH,
  validateEnvelopeRequest,
  validateEnvelopeResponse,
} from "../../src/application/commands/command-validation.ts";
import { expectValidationFailure, expectValidationSuccess } from "./contract-test-helpers.ts";

const validRequest = {
  commandIdentifier: "object.list",
  schemaVersion: 1,
  requestIdentifier: "request-001",
  arguments: { offset: 0, limit: 100 },
};

function responseWithStatus(status: string, output?: unknown): Record<string, unknown> {
  const response: Record<string, unknown> = {
    requestIdentifier: "request-001",
    status,
    documentRevision: 1,
    changedIdentifiers: [],
    diagnostics: [],
  };
  if (output !== undefined) {
    response.output = output;
  }
  return response;
}

describe("envelope request", () => {
  it("aceita request completo e mínimo", () => {
    expectValidationSuccess(validateEnvelopeRequest(validRequest));
    expectValidationSuccess(
      validateEnvelopeRequest({
        commandIdentifier: "selection.get",
        schemaVersion: 1,
        requestIdentifier: "request-002",
        arguments: {},
      }),
    );
    expectValidationSuccess(
      validateEnvelopeRequest({
        ...validRequest,
        documentIdentifier: "document-001",
        expectedRevision: 3,
      }),
    );
  });

  it("rejeita required ausente, additionalProperties e tipos errados", () => {
    expectValidationFailure(
      validateEnvelopeRequest({
        schemaVersion: 1,
        requestIdentifier: "request-001",
        arguments: {},
      }),
    );
    expectValidationFailure(validateEnvelopeRequest({ ...validRequest, extra: true }));
    expectValidationFailure(validateEnvelopeRequest({ ...validRequest, requestIdentifier: 42 }));
    expectValidationFailure(validateEnvelopeRequest({ ...validRequest, arguments: [] }));
    expectValidationFailure(validateEnvelopeRequest(null));
    expectValidationFailure(validateEnvelopeRequest("request"));
  });

  it("aplica pattern e maxLength de commandIdentifier", () => {
    for (const identifier of ["Object.list", "object", "object.list.extra", "1object.list", ""]) {
      expectValidationFailure(
        validateEnvelopeRequest({ ...validRequest, commandIdentifier: identifier }),
      );
    }
    expectValidationFailure(
      validateEnvelopeRequest({ ...validRequest, commandIdentifier: "a".repeat(129) + ".list" }),
    );
  });

  it("aplica limites de expectedRevision e documentIdentifier opcional", () => {
    expectValidationFailure(validateEnvelopeRequest({ ...validRequest, expectedRevision: -1 }));
    expectValidationFailure(validateEnvelopeRequest({ ...validRequest, expectedRevision: 1.5 }));
    expectValidationFailure(validateEnvelopeRequest({ ...validRequest, expectedRevision: "1" }));
    expectValidationFailure(validateEnvelopeRequest({ ...validRequest, documentIdentifier: "" }));
    expectValidationSuccess(validateEnvelopeRequest({ ...validRequest, expectedRevision: 0 }));
  });

  it("duas etapas G6: versão futura → UNSUPPORTED_SCHEMA_VERSION antes da validação completa", () => {
    const diagnostics = expectValidationFailure(
      validateEnvelopeRequest({ ...validRequest, schemaVersion: 2 }),
      "UNSUPPORTED_SCHEMA_VERSION",
    );
    expect(diagnostics[0]?.fieldPath).toBe("/schemaVersion");
    // Versão futura wins mesmo com arguments estruturalmente inválidos.
    expectValidationFailure(
      validateEnvelopeRequest({ ...validRequest, schemaVersion: 9, arguments: "invalid" }),
      "UNSUPPORTED_SCHEMA_VERSION",
    );
  });

  it("versão malformada/ausente → INVALID_INPUT (não UNSUPPORTED)", () => {
    for (const version of ["1", 1.5, 0, -2, null, Number.NaN]) {
      expectValidationFailure(validateEnvelopeRequest({ ...validRequest, schemaVersion: version }));
    }
    expectValidationFailure(
      validateEnvelopeRequest({
        commandIdentifier: "object.list",
        requestIdentifier: "request-001",
        arguments: {},
      }),
    );
    // Acima de MAX_SAFE_INTEGER não é inteiro seguro: malformada, não futura.
    expectValidationFailure(
      validateEnvelopeRequest({ ...validRequest, schemaVersion: 9007199254740992 }),
    );
  });

  it("guarda finita: NaN em arguments de chamada direta é INVALID_INPUT com pointer", () => {
    const diagnostics = expectValidationFailure(
      validateEnvelopeRequest({ ...validRequest, arguments: { value: Number.NaN } }),
    );
    expect(diagnostics.some((diagnostic) => diagnostic.fieldPath === "/arguments/value")).toBe(
      true,
    );
    expectValidationFailure(
      validateEnvelopeRequest({
        ...validRequest,
        arguments: { nested: [Number.POSITIVE_INFINITY] },
      }),
    );
  });
});

describe("envelope response", () => {
  it("aceita ok/applied/noChange com output e rejected/cancelled sem output", () => {
    for (const status of ["ok", "applied", "noChange"]) {
      expectValidationSuccess(validateEnvelopeResponse(responseWithStatus(status, { total: 0 })));
    }
    for (const status of ["rejected", "cancelled"]) {
      expectValidationSuccess(validateEnvelopeResponse(responseWithStatus(status)));
    }
  });

  it("if/then: ok/applied/noChange sem output é rejeitado", () => {
    for (const status of ["ok", "applied", "noChange"]) {
      const diagnostics = expectValidationFailure(
        validateEnvelopeResponse(responseWithStatus(status)),
      );
      expect(diagnostics.some((diagnostic) => diagnostic.message.includes("output"))).toBe(true);
    }
  });

  it("else/not: rejected/cancelled com output é rejeitado", () => {
    for (const status of ["rejected", "cancelled"]) {
      expectValidationFailure(validateEnvelopeResponse(responseWithStatus(status, { total: 0 })));
    }
  });

  it("G9: status ausente → rejeição limpa, sem erro vacante de output", () => {
    const response = responseWithStatus("ok");
    delete response.status;
    const diagnostics = expectValidationFailure(validateEnvelopeResponse(response));
    expect(diagnostics.some((diagnostic) => diagnostic.message.includes("status"))).toBe(true);
    expect(diagnostics.some((diagnostic) => diagnostic.message.includes("output"))).toBe(false);
  });

  it("status fora do enum e campos required ausentes são rejeitados", () => {
    expectValidationFailure(validateEnvelopeResponse(responseWithStatus("pending", {})));
    expectValidationFailure(validateEnvelopeResponse({ status: "ok" }));
    expectValidationFailure(validateEnvelopeResponse(null));
  });

  it("requestIdentifier/documentRevision null são aceitos; changedIdentifiers uniqueItems/maxItems", () => {
    expectValidationSuccess(
      validateEnvelopeResponse({
        ...responseWithStatus("rejected"),
        requestIdentifier: null,
        documentRevision: null,
      }),
    );
    expectValidationFailure(
      validateEnvelopeResponse({
        ...responseWithStatus("ok", {}),
        changedIdentifiers: ["object-001", "object-001"],
      }),
    );
    expectValidationFailure(
      validateEnvelopeResponse({
        ...responseWithStatus("ok", {}),
        changedIdentifiers: Array.from({ length: 10001 }, (_, index) => `object-${index}`),
      }),
    );
  });

  it("diagnostics.items usa $ref diagnostic: item inválido é rejeitado", () => {
    expectValidationFailure(
      validateEnvelopeResponse({
        ...responseWithStatus("rejected"),
        diagnostics: [
          { code: "NOT_A_CODE", severity: "error", message: "x", relatedIdentifiers: [] },
        ],
      }),
    );
    expectValidationFailure(
      validateEnvelopeResponse({
        ...responseWithStatus("rejected"),
        diagnostics: [{ code: "NOT_FOUND", severity: "error", message: "x" }],
      }),
    );
    expectValidationSuccess(
      validateEnvelopeResponse({
        ...responseWithStatus("rejected"),
        diagnostics: [
          {
            code: "NOT_FOUND",
            severity: "warning",
            message: "objeto ausente",
            relatedIdentifiers: ["object-001"],
            fieldPath: "/objectIdentifier",
          },
        ],
      }),
    );
  });

  it("output não objeto e historyEntryIdentifier inválido são rejeitados", () => {
    expectValidationFailure(validateEnvelopeResponse(responseWithStatus("ok", [])));
    expectValidationFailure(
      validateEnvelopeResponse({ ...responseWithStatus("ok", {}), historyEntryIdentifier: "" }),
    );
  });
});

describe("política de diagnostics (G8)", () => {
  it("cap runtime de 32 diagnostics por validação", () => {
    const extras = Object.fromEntries(
      Array.from({ length: 40 }, (_, index) => [`extra${index}`, index]),
    );
    const diagnostics = expectValidationFailure(
      validateEnvelopeRequest({ ...validRequest, ...extras }),
    );
    expect(diagnostics).toHaveLength(DIAGNOSTICS_LIMIT);
  });

  it("relatedIdentifiers é sempre [] e severity error nas falhas de validação", () => {
    const diagnostics = expectValidationFailure(
      validateEnvelopeRequest({ ...validRequest, extra: true }),
    );
    for (const diagnostic of diagnostics) {
      expect(diagnostic.relatedIdentifiers).toEqual([]);
      expect(diagnostic.severity).toBe("error");
      expect(diagnostic.code).toBe("INVALID_INPUT");
    }
  });

  it("fieldPath é JSON Pointer sem '#' e truncado em 512; message truncada em 2048", () => {
    const longName = "x".repeat(3000);
    const diagnostics = expectValidationFailure(
      validateEnvelopeRequest({ ...validRequest, [longName]: 1 }),
    );
    for (const diagnostic of diagnostics) {
      expect(diagnostic.fieldPath?.startsWith("#")).toBe(false);
      expect(diagnostic.fieldPath?.length).toBeLessThanOrEqual(FIELD_PATH_MAX_LENGTH);
      expect(diagnostic.message.length).toBeLessThanOrEqual(MESSAGE_MAX_LENGTH);
    }
    expect(diagnostics.some((diagnostic) => diagnostic.fieldPath?.length === 512)).toBe(true);
    expect(diagnostics.some((diagnostic) => diagnostic.message.length === 2048)).toBe(true);
  });

  it("pointer de raiz é string vazia e tokens escapam ~ e / (RFC 6901)", () => {
    const diagnostics = expectValidationFailure(validateEnvelopeRequest(42));
    expect(diagnostics.some((diagnostic) => diagnostic.fieldPath === "")).toBe(true);
    const escaped = expectValidationFailure(
      validateEnvelopeRequest({ ...validRequest, "a/b~c": 1 }),
    );
    expect(escaped.some((diagnostic) => diagnostic.fieldPath === "/a~1b~0c")).toBe(true);
  });
});
