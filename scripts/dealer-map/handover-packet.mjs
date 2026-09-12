import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
// Render untrusted text as text, never as Markdown links, HTML or table syntax.
const cell = value => String(value ?? '—').replace(/[&<>|\[\]`*_\\]/g, c => `&#${c.charCodeAt(0)};`).replace(/[\r\n]+/g, ' ');

export function handoverPacket(packageBytes, reportBytes) {
 const data = JSON.parse(packageBytes), report = JSON.parse(reportBytes);
 if (report.mode !== 'PRIVATE_PREFLIGHT_NO_WRITES' || report.packageSha256 !== hash(packageBytes) || report.batchId !== data.batchId) throw new Error('REPORT_PACKAGE_MISMATCH');
 const rows = new Map();
 for (const record of data.records) for (const field of record.fields) {
  const key = JSON.stringify([record.licenseId, field.field]);
  if (rows.has(key)) throw new Error('DUPLICATE_FIELD');
  rows.set(key, { record, field });
 }
 if (report.fields.length !== rows.size) throw new Error('INCOMPLETE_REPORT');
 const seen = new Set(), ready = [], held = [], decisions = [];
 for (const item of report.fields) {
  const key = JSON.stringify([item.licenseId, item.field]), row = rows.get(key);
  if (!row || seen.has(key)) throw new Error('REPORT_FIELD_MISMATCH');
  seen.add(key);
  const { record, field } = row;
  const identity = [record.identity.licenseName, record.licenseNumber, `${record.identity.premiseCity}, ${record.identity.premiseState}`];
  if (item.status === 'READY_FOR_OWNER_REVIEW') {
   if (!isDeepStrictEqual(item.proposed, field.value) || item.reasons.length) throw new Error('REPORT_VALUE_MISMATCH');
   const value = typeof item.proposed === 'string' ? item.proposed : JSON.stringify(item.proposed);
   ready.push([...identity, item.field, item.before === null ? 'Not recorded' : JSON.stringify(item.before), value, field.source.url, field.review.expiresAt]);
   decisions.push({ licenseId: item.licenseId, field: item.field, expectedOwnerVersion: item.expectedOwnerVersion, proposed: item.proposed, decision: 'PENDING', ownerNote: '' });
  } else if (item.status === 'HOLD') {
   if (!item.reasons.length || Object.hasOwn(item, 'proposed')) throw new Error('INVALID_HOLD');
   held.push([...identity, item.field, item.reasons.join(', ')]);
  } else throw new Error('INVALID_STATUS');
 }
 if (report.summary.total !== rows.size || report.summary.ready !== ready.length || report.summary.held !== held.length) throw new Error('SUMMARY_MISMATCH');
 const table = (headers, entries) => [headers, headers.map(() => '---'), ...entries].map(row => '| ' + row.map(cell).join(' | ') + ' |').join('\n');
 const manifest = {
  mode: 'PRIVATE_REVIEW_DRAFT_NOT_AUTHORIZATION', batchId: report.batchId,
  packageSha256: report.packageSha256, reportSha256: hash(reportBytes),
  assessedAt: report.assessedAt, contextCapturedAt: report.contextCapturedAt,
  replay: report.replay, ownerApprovedAt: null, decisions,
 };
 const markdown = `# AmmoSync private dealer website review\n\nBatch: ${cell(report.batchId)}\n\n${ready.length} ready for owner review; ${held.length} held. Assessment: ${cell(report.assessedAt)}.\n\nThis is a historical preflight snapshot, not current approval or publication. Tervory's source review is not dealer-owner verification. All decisions start PENDING. No websites, coordinates or participation statuses are changed by this packet.\n\nBefore any future apply: refresh registry identity, evidence/review expiry and owner versions, check prior batch receipts, obtain explicit field decisions, and use an audited atomic commit path. Editing the companion JSON does not execute or authorize a write.\n\nPackage SHA-256: ${report.packageSha256}\n\nReport SHA-256: ${hash(reportBytes)}\n\nReplay at assessment: ${report.replay ? 'yes' : 'no'}\n\n## Ready for review\n\n${table(['Dealer', 'License', 'City / state', 'Field', 'Previous value', 'Proposed value', 'Evidence source', 'Review expires'], ready)}\n\n## Held — excluded from decisions\n\n${held.length ? table(['Dealer', 'License', 'City / state', 'Field', 'Hold reason'], held) : 'None.'}\n`;
 return { markdown, manifest };
}
