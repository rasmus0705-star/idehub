export const statusLabels = {
  unknown: 'Ikke tjekket',
  delayed: 'Tjek forsinket',
  down: 'Siden svarer ikke',
  stale: 'Data kan være forældede',
  up: 'Siden svarer',
  unavailable: 'Status kunne ikke hentes',
};

const hour = 3600000;
const maxCheckAge = 3 * hour;

export function statusOf(project, check, { now = Date.now(), historical = false } = {}) {
  const checkedAt = Date.parse(check?.checked_at);
  if (!Number.isFinite(checkedAt)) return 'unknown';
  if (!historical && now - checkedAt > maxCheckAge) return 'delayed';
  if (!check.ok) return 'down';

  const freshnessAt = Date.parse(check.freshness_at);
  const reference = historical ? checkedAt : now;
  const maxDataAge = (project.freshness_max_hours || 48) * hour;
  if (project.freshness_url && (!Number.isFinite(freshnessAt) || reference - freshnessAt > maxDataAge)) return 'stale';
  return 'up';
}
