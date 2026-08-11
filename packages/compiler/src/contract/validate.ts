import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import type { ApprovedAsset } from "./types.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

/** Absolute path to the versioned contract schema (repo root/contracts). */
export const CONTRACT_SCHEMA_PATH = resolve(
  __dirname,
  "../../../../contracts/approved-asset.v1.schema.json",
);

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

let cachedValidator: ReturnType<Ajv2020["compile"]> | null = null;

function getValidator() {
  if (cachedValidator) return cachedValidator;
  const schema = JSON.parse(readFileSync(CONTRACT_SCHEMA_PATH, "utf8"));
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  addFormats(ajv);
  cachedValidator = ajv.compile(schema);
  return cachedValidator;
}

/**
 * Validate an unknown object against ApprovedAsset.v1. This is the single
 * boundary check between Intelligence V2 output and the Deployment Engine.
 */
export function validateApprovedAsset(data: unknown): ValidationResult {
  const validate = getValidator();
  const valid = validate(data) as boolean;
  const errors = (validate.errors ?? []).map(
    (e) => `${e.instancePath || "(root)"} ${e.message ?? "is invalid"}`.trim(),
  );
  return { valid, errors };
}

/**
 * Load and validate an ApprovedAsset fixture from disk. Throws with a
 * readable message if the fixture violates the contract — the compiler must
 * never proceed on an invalid asset.
 */
export function loadApprovedAsset(fixturePath: string): ApprovedAsset {
  const raw = readFileSync(fixturePath, "utf8");
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new Error(`Fixture is not valid JSON: ${fixturePath}\n${(err as Error).message}`);
  }
  const { valid, errors } = validateApprovedAsset(parsed);
  if (!valid) {
    throw new Error(
      `Fixture does not conform to ApprovedAsset.v1:\n  - ${errors.join("\n  - ")}\n(${fixturePath})`,
    );
  }
  return parsed as ApprovedAsset;
}
