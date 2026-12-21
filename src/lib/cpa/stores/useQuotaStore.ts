import { apiClient } from '../services/api/client';
const revisions = new Map<string, number>();
export function invalidateQuota(name: string) {
	revisions.set(name, (revisions.get(name) ?? 0) + 1);
}
export const captureQuotaCacheGeneration = (name: string) => ({
	name,
	session: apiClient.getConnectionRevision(),
	file: revisions.get(name) ?? 0
});
export function commitIfQuotaCacheCurrent(
	previous: ReturnType<typeof captureQuotaCacheGeneration>,
	commit: () => void
) {
	const now = captureQuotaCacheGeneration(previous.name);
	if (now.file !== previous.file || now.session !== previous.session) return false;
	commit();
	return true;
}
