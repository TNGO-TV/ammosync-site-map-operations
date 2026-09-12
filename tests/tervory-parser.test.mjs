import assert from "node:assert/strict";
import test from "node:test";
import {
  parseTervoryAtfFflRecord,
  parseTervoryDelimitedBatch,
  parseTervoryDelimitedDocument,
  tervoryAtfLicenseIdentityKey,
  TervoryParseError,
  validateTervoryAtfFflHeaders,
} from "../lib/tervory/atf-parser.ts";

const headers = [
  "LIC_REGN", "LIC_DIST", "LIC_CNTY", "LIC_TYPE", "LIC_XPRDTE", "LIC_SEQN",
  "LICENSE_NAME", "BUSINESS_NAME", "PREMISE_STREET", "PREMISE_CITY",
  "PREMISE_STATE", "PREMISE_ZIP_CODE", "MAIL_STREET", "MAIL_CITY",
  "MAIL_STATE", "MAIL_ZIP_CODE", "VOICE_PHONE",
];

function documentFor(phone = "602-555-0123") {
  return `${headers.join(",")}\r\n9,86,013,01,7L,03046,"DOE, JOHN","DESERT\nARMORY",123 MAIN ST,PHOENIX,AZ,850011234,PO BOX 1,PHOENIX,AZ,85002,${phone}\r\n`;
}

test("parses the original ATF FFL shape without flattening quoted evidence", () => {
  const document = parseTervoryDelimitedDocument(documentFor());
  validateTervoryAtfFflHeaders(document.headers);
  assert.equal(document.delimiter, ",");
  assert.equal(document.records.length, 1);
  assert.match(document.records[0].raw, /"DOE, JOHN"/u);
  const record = parseTervoryAtfFflRecord(document.records[0].values);
  assert.equal(record.licenseNumber, "9-86-013-01-7L-03046");
  assert.equal(record.licenseName, "DOE, JOHN");
  assert.equal(record.businessName, "DESERT ARMORY");
  assert.equal(record.premiseZip, "85001-1234");
  assert.equal(record.voicePhone, "6025550123");
  assert.deepEqual(record.warnings, []);
});

test("scans the whole source for accounting while retaining only the requested batch", () => {
  const first = documentFor().trimEnd();
  const secondRow = "9,86,013,07,7L,03047,SECOND LICENSEE,SECOND BUSINESS,456 MAIN ST,TUCSON,AZ,85701,,,,,5205550123";
  const source = `${first}\n${secondRow}\n`;
  const batch = parseTervoryDelimitedBatch(source, 1, 1);
  validateTervoryAtfFflHeaders(batch.headers);
  assert.equal(batch.totalRecords, 2);
  assert.equal(batch.records.length, 1);
  assert.equal(batch.records[0].recordNumber, 2);
  assert.equal(parseTervoryAtfFflRecord(batch.records[0].values).licenseType, "07");
});

test("accounts for malformed optional phone evidence as a warning, not a lost licence", () => {
  const document = parseTervoryDelimitedDocument(documentFor("16"));
  const record = parseTervoryAtfFflRecord(document.records[0].values);
  assert.equal(record.voicePhone, null);
  assert.deepEqual(record.warnings, ["INVALID_VOICE_PHONE"]);
  assert.equal(record.licenseNumber, "9-86-013-01-7L-03046");
});

test("keeps a durable licence identity when only the renewal expiration segment changes", () => {
  const document = parseTervoryDelimitedDocument(documentFor());
  const current = parseTervoryAtfFflRecord(document.records[0].values);
  const renewed = { ...current, expirationCode: "8L", licenseNumber: "9-86-013-01-8L-03046" };
  assert.equal(tervoryAtfLicenseIdentityKey(current), tervoryAtfLicenseIdentityKey(renewed));
  assert.notEqual(current.licenseNumber, renewed.licenseNumber);
});

test("rejects malformed required licence identity fields", () => {
  const document = parseTervoryDelimitedDocument(documentFor());
  document.records[0].values.PREMISE_STATE = "ARIZONA";
  assert.throws(
    () => parseTervoryAtfFflRecord(document.records[0].values),
    (error) => error instanceof TervoryParseError && error.code === "INVALID_PREMISE_STATE",
  );
});

test("rejects extra source fields instead of silently discarding them", () => {
  const source = `${headers.join("|")}\n9|86|013|01|7L|03046|DOE|DESERT|123 MAIN|PHOENIX|AZ|85001|||||6025550123|UNACCOUNTED`;
  const document = parseTervoryDelimitedDocument(source);
  assert.equal(document.delimiter, "|");
  assert.throws(
    () => parseTervoryAtfFflRecord(document.records[0].values),
    (error) => error instanceof TervoryParseError && error.code === "EXTRA_FIELDS",
  );
});

test("fails closed when the ATF header contract changes", () => {
  const document = parseTervoryDelimitedDocument(documentFor().replace("VOICE_PHONE", "VOICE_PHONE,NEW_ATF_FIELD").replace("602-555-0123", "602-555-0123,new"));
  assert.throws(
    () => validateTervoryAtfFflHeaders(document.headers),
    (error) => error instanceof TervoryParseError && error.code === "UNEXPECTED_HEADERS",
  );
});

test("rejects overlong source values rather than truncating evidence", () => {
  const document = parseTervoryDelimitedDocument(documentFor());
  document.records[0].values.LICENSE_NAME = "A".repeat(241);
  assert.throws(
    () => parseTervoryAtfFflRecord(document.records[0].values),
    (error) => error instanceof TervoryParseError && error.code === "INVALID_LICENSE_NAME",
  );
});
