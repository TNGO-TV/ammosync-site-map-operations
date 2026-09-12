export type TervoryDelimitedRecord = {
  recordNumber: number;
  raw: string;
  values: Record<string, string>;
};

export type TervoryDelimitedDocument = {
  delimiter: "," | "\t" | "|";
  headers: string[];
  records: TervoryDelimitedRecord[];
};

export type TervoryDelimitedBatch = TervoryDelimitedDocument & {
  totalRecords: number;
};

export type TervoryAtfFflRecord = {
  licenseNumber: string;
  region: string;
  district: string;
  countyCode: string;
  licenseType: string;
  expirationCode: string;
  sequenceNumber: string;
  licenseName: string;
  businessName: string | null;
  premiseStreet: string;
  premiseCity: string;
  premiseState: string;
  premiseZip: string;
  mailingStreet: string | null;
  mailingCity: string | null;
  mailingState: string | null;
  mailingZip: string | null;
  voicePhone: string | null;
  warnings: string[];
};

export function tervoryAtfLicenseIdentityKey(
  record: Pick<TervoryAtfFflRecord, "region" | "district" | "countyCode" | "licenseType" | "sequenceNumber">,
): string {
  return `${record.region}-${record.district}-${record.countyCode}-${record.licenseType}-${record.sequenceNumber}`;
}

export class TervoryParseError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

const FFL_HEADERS = [
  "LIC_REGN",
  "LIC_DIST",
  "LIC_CNTY",
  "LIC_TYPE",
  "LIC_XPRDTE",
  "LIC_SEQN",
  "LICENSE_NAME",
  "BUSINESS_NAME",
  "PREMISE_STREET",
  "PREMISE_CITY",
  "PREMISE_STATE",
  "PREMISE_ZIP_CODE",
  "MAIL_STREET",
  "MAIL_CITY",
  "MAIL_STATE",
  "MAIL_ZIP_CODE",
  "VOICE_PHONE",
] as const;

function canonicalHeader(value: string): string {
  return value
    .replace(/^\uFEFF/u, "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/gu, "_")
    .replace(/^_+|_+$/gu, "");
}

function delimiterCount(source: string, delimiter: "," | "\t" | "|"): number {
  let quoted = false;
  let count = 0;
  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    if (character === '"') {
      if (quoted && source[index + 1] === '"') {
        index += 1;
      } else {
        quoted = !quoted;
      }
      continue;
    }
    if (!quoted && character === delimiter) count += 1;
    if (!quoted && (character === "\n" || character === "\r")) break;
  }
  return count;
}

function detectDelimiter(source: string): "," | "\t" | "|" {
  const candidates = ([",", "\t", "|"] as const)
    .map((delimiter) => ({ delimiter, count: delimiterCount(source, delimiter) }))
    .sort((left, right) => right.count - left.count);
  if (!candidates[0] || candidates[0].count < 1) {
    throw new TervoryParseError("DELIMITER_NOT_FOUND", "The source file is not a supported delimited text file.");
  }
  return candidates[0].delimiter;
}

type TervoryRawRow = { fields: string[]; raw: string };

function scanRawRows(
  source: string,
  delimiter: "," | "\t" | "|",
  visit: (row: TervoryRawRow) => void,
): void {
  let fields: string[] = [];
  let field = "";
  let raw = "";
  let quoted = false;

  const finish = () => {
    fields.push(field);
    if (fields.length > 1 || fields[0] !== "" || raw.trim() !== "") {
      visit({ fields, raw });
    }
    fields = [];
    field = "";
    raw = "";
  };

  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    if (character === '"') {
      raw += character;
      if (quoted && source[index + 1] === '"') {
        field += '"';
        raw += source[index + 1];
        index += 1;
      } else {
        quoted = !quoted;
      }
      continue;
    }
    if (!quoted && character === delimiter) {
      raw += character;
      fields.push(field);
      field = "";
      continue;
    }
    if (!quoted && (character === "\n" || character === "\r")) {
      finish();
      if (character === "\r" && source[index + 1] === "\n") index += 1;
      continue;
    }
    field += character;
    raw += character;
  }
  if (quoted) {
    throw new TervoryParseError("UNCLOSED_QUOTE", "The source file contains an unclosed quoted field.");
  }
  if (field !== "" || fields.length > 0 || raw.trim() !== "") finish();
}

function rawRows(source: string, delimiter: "," | "\t" | "|"): TervoryRawRow[] {
  const rows: TervoryRawRow[] = [];
  scanRawRows(source, delimiter, (row) => rows.push(row));
  return rows;
}

function headersFor(row: TervoryRawRow): string[] {
  const headers = row.fields.map(canonicalHeader);
  if (headers.some((header) => header.length === 0) || new Set(headers).size !== headers.length) {
    throw new TervoryParseError("INVALID_HEADERS", "The source file contains blank or duplicate headers.");
  }
  return headers;
}

function recordFor(
  row: TervoryRawRow,
  headers: readonly string[],
  delimiter: "," | "\t" | "|",
  recordNumber: number,
): TervoryDelimitedRecord {
  const values: Record<string, string> = {};
  for (let column = 0; column < headers.length; column += 1) {
    values[headers[column]] = (row.fields[column] ?? "").trim();
  }
  if (row.fields.length > headers.length && row.fields.slice(headers.length).some((value) => value.trim() !== "")) {
    values.__EXTRA_FIELDS__ = row.fields.slice(headers.length).join(delimiter);
  }
  return { recordNumber, raw: row.raw, values };
}

export function parseTervoryDelimitedDocument(source: string): TervoryDelimitedDocument {
  if (source.length === 0) {
    throw new TervoryParseError("EMPTY_SOURCE", "The source file is empty.");
  }
  const delimiter = detectDelimiter(source);
  const rows = rawRows(source, delimiter);
  if (rows.length < 2) {
    throw new TervoryParseError("NO_DATA_ROWS", "The source file must contain a header and at least one record.");
  }
  const headers = headersFor(rows[0]);
  const records = rows.slice(1).map((row, index) => recordFor(row, headers, delimiter, index + 1));
  return { delimiter, headers, records };
}

export function parseTervoryDelimitedBatch(
  source: string,
  startRecord: number,
  maximumRecords: number,
): TervoryDelimitedBatch {
  if (source.length === 0) throw new TervoryParseError("EMPTY_SOURCE", "The source file is empty.");
  if (!Number.isInteger(startRecord) || startRecord < 0 || !Number.isInteger(maximumRecords) || maximumRecords < 1 || maximumRecords > 1_000) {
    throw new TervoryParseError("INVALID_BATCH_RANGE", "The parser batch range is invalid.");
  }
  const delimiter = detectDelimiter(source);
  let headers: string[] | null = null;
  let totalRecords = 0;
  const records: TervoryDelimitedRecord[] = [];
  scanRawRows(source, delimiter, (row) => {
    if (!headers) {
      headers = headersFor(row);
      return;
    }
    totalRecords += 1;
    const zeroBasedRecord = totalRecords - 1;
    if (zeroBasedRecord >= startRecord && records.length < maximumRecords) {
      records.push(recordFor(row, headers, delimiter, totalRecords));
    }
  });
  if (!headers || totalRecords < 1) {
    throw new TervoryParseError("NO_DATA_ROWS", "The source file must contain a header and at least one record.");
  }
  return { delimiter, headers, records, totalRecords };
}

function requireHeaderSet(headers: readonly string[], required: readonly string[]): void {
  const missing = required.filter((header) => !headers.includes(header));
  if (missing.length > 0) {
    throw new TervoryParseError("REQUIRED_HEADERS_MISSING", `Required ATF headers are missing: ${missing.join(", ")}.`);
  }
}

export function validateTervoryAtfFflHeaders(headers: readonly string[]): void {
  requireHeaderSet(headers, FFL_HEADERS);
  const unexpected = headers.filter((header) => !(FFL_HEADERS as readonly string[]).includes(header));
  if (unexpected.length > 0) {
    throw new TervoryParseError("UNEXPECTED_HEADERS", `Unexpected ATF headers require a parser review: ${unexpected.join(", ")}.`);
  }
}

function normalizedText(value: string | undefined, maximum: number, field: string): string {
  const normalized = (value ?? "").trim().replace(/\s+/gu, " ");
  if (normalized.length > maximum) {
    throw new TervoryParseError(`INVALID_${field}`, `${field} exceeds ${maximum} characters.`);
  }
  return normalized;
}

function optionalText(value: string | undefined, maximum: number, field: string): string | null {
  const normalized = normalizedText(value, maximum, field);
  return normalized || null;
}

function requiredPattern(
  value: string | undefined,
  pattern: RegExp,
  field: string,
  message: string,
): string {
  const normalized = normalizedText(value, 160, field).toUpperCase();
  if (!pattern.test(normalized)) {
    throw new TervoryParseError(`INVALID_${field}`, message);
  }
  return normalized;
}

export function parseTervoryAtfFflRecord(values: Record<string, string>): TervoryAtfFflRecord {
  if (values.__EXTRA_FIELDS__) {
    throw new TervoryParseError("EXTRA_FIELDS", "The source record has more fields than the header.");
  }
  const region = requiredPattern(values.LIC_REGN, /^[0-9]$/u, "LIC_REGN", "LIC_REGN must be one digit.");
  const district = requiredPattern(values.LIC_DIST, /^[0-9]{2}$/u, "LIC_DIST", "LIC_DIST must be two digits.");
  const countyCode = requiredPattern(values.LIC_CNTY, /^[0-9]{3}$/u, "LIC_CNTY", "LIC_CNTY must be three digits.");
  const licenseType = requiredPattern(values.LIC_TYPE, /^[0-9]{2}$/u, "LIC_TYPE", "LIC_TYPE must be two digits.");
  const expirationCode = requiredPattern(values.LIC_XPRDTE, /^[0-9A-Z]{1,3}$/u, "LIC_XPRDTE", "LIC_XPRDTE is invalid.");
  const sequenceNumber = requiredPattern(values.LIC_SEQN, /^[0-9]{5}$/u, "LIC_SEQN", "LIC_SEQN must be five digits.");
  const licenseName = normalizedText(values.LICENSE_NAME, 240, "LICENSE_NAME");
  const premiseStreet = normalizedText(values.PREMISE_STREET, 240, "PREMISE_STREET");
  const premiseCity = normalizedText(values.PREMISE_CITY, 120, "PREMISE_CITY");
  const premiseState = requiredPattern(values.PREMISE_STATE, /^[A-Z]{2}$/u, "PREMISE_STATE", "PREMISE_STATE must be a two-letter code.");
  const premiseZip = requiredPattern(values.PREMISE_ZIP_CODE, /^[0-9]{5}(?:-?[0-9]{4})?$/u, "PREMISE_ZIP_CODE", "PREMISE_ZIP_CODE is invalid.");
  if (!licenseName || !premiseStreet || !premiseCity) {
    throw new TervoryParseError("MISSING_IDENTITY", "The ATF record is missing its licensee or premise identity.");
  }
  const mailingState = optionalText(values.MAIL_STATE, 2, "MAIL_STATE")?.toUpperCase() ?? null;
  if (mailingState && !/^[A-Z]{2}$/u.test(mailingState)) {
    throw new TervoryParseError("INVALID_MAIL_STATE", "MAIL_STATE must be a two-letter code when supplied.");
  }
  const suppliedPhone = optionalText(values.VOICE_PHONE, 32, "VOICE_PHONE")?.replace(/[^0-9+]/gu, "") ?? null;
  const voicePhone = suppliedPhone && /^\+?[0-9]{7,15}$/u.test(suppliedPhone) ? suppliedPhone : null;
  const warnings = suppliedPhone && !voicePhone ? ["INVALID_VOICE_PHONE"] : [];
  return {
    licenseNumber: `${region}-${district}-${countyCode}-${licenseType}-${expirationCode}-${sequenceNumber}`,
    region,
    district,
    countyCode,
    licenseType,
    expirationCode,
    sequenceNumber,
    licenseName,
    businessName: optionalText(values.BUSINESS_NAME, 240, "BUSINESS_NAME"),
    premiseStreet,
    premiseCity,
    premiseState,
    premiseZip: premiseZip.length === 9 && !premiseZip.includes("-")
      ? `${premiseZip.slice(0, 5)}-${premiseZip.slice(5)}`
      : premiseZip,
    mailingStreet: optionalText(values.MAIL_STREET, 240, "MAIL_STREET"),
    mailingCity: optionalText(values.MAIL_CITY, 120, "MAIL_CITY"),
    mailingState,
    mailingZip: optionalText(values.MAIL_ZIP_CODE, 16, "MAIL_ZIP_CODE"),
    voicePhone,
    warnings,
  };
}
