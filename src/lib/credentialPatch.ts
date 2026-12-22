import type { AuthFileFieldsPatch } from '@/services/api';
import { isRecord } from '@/utils/helpers';

/** Fields CPA clears when patched with null rather than an empty value. */
const nullable = new Set(['weight', 'request_retry']);

/**
 * Builds the credential patch for the account editor: every field that differs from `baseline`.
 *
 * A field the editor removed is sent so CPA forgets it, not overwritten with a default:
 * removed booleans are null, so an override such as `disable_cooling` falls back to the
 * provider and server settings (and its hyphenated spelling, if the file used it, is
 * cleared too); removed headers are sent with an empty value, which is how CPA deletes a
 * header, because it merges the headers it receives into the ones it already has.
 */
export function credentialPatch(
	baseline: Record<string, unknown>,
	fields: Record<string, unknown>,
	hyphenated: ReadonlySet<string> = new Set()
): AuthFileFieldsPatch {
	const patch: Record<string, unknown> = {};
	for (const key of new Set([...Object.keys(fields), ...Object.keys(baseline)])) {
		const before = baseline[key];
		const after = fields[key];
		if (JSON.stringify(after) === JSON.stringify(before)) continue;
		if (key === 'headers') {
			patch.headers = headersPatch(isRecord(before) ? before : {}, isRecord(after) ? after : {});
			continue;
		}
		patch[key] = after ?? cleared(key, before);
		if (after === undefined && hyphenated.has(key)) patch[key.replaceAll('_', '-')] = null;
	}
	return patch as AuthFileFieldsPatch;
}

function cleared(key: string, before: unknown) {
	if (nullable.has(key) || typeof before === 'boolean') return null;
	if (Array.isArray(before)) return [];
	if (isRecord(before)) return {};
	return typeof before === 'number' ? 0 : '';
}

function headersPatch(before: Record<string, unknown>, after: Record<string, unknown>) {
	const removed = Object.keys(before).filter((name) => !(name in after));
	return { ...after, ...Object.fromEntries(removed.map((name) => [name, ''])) };
}
