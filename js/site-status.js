import { supabase } from './supabase.js';
import { button, el, notice } from './dom.js';
import { displayDate } from './components/date-chip.js';
import { statusLabels, statusOf } from './lib/site-state.js';

const workflow = 'https://github.com/rasmus0705-star/idehub/actions/workflows/site-check.yml';
const summaryLabels = {
  up: 'svarer',
  down: 'svarer ikke',
  stale: 'svarer med muligvis forældede data',
  delayed: 'med forsinket tjek',
  unknown: 'afventer tjek',
  unavailable: 'uden tilgængelig status',
};
const statusDot = state => el('span', { class: 'site-dot ' + state, 'aria-hidden': 'true' });

export async function loadSiteChecks(project, limit = 1) {
  if (!navigator.onLine) return null;
  try {
    const { data, error } = await supabase.from('hub_site_checks').select('checked_at,ok,http_status,response_ms,freshness_at,error')
      .eq('project_id', project.id).or('error.is.null,error.neq.Not implemented: ClientRequest.options.lookup').order('checked_at', { ascending: false }).limit(limit);
    return error ? null : data;
  } catch {
    return null;
  }
}
function checkState(project, checks) {
  return checks === null ? 'unavailable' : statusOf(project, checks[0]);
}
function checkDetails(latest) {
  if (!latest) return [];
  return [
    'Tjekket ' + displayDate(latest.checked_at),
    latest.response_ms == null ? null : latest.response_ms + ' ms',
    latest.freshness_at ? 'Data fra ' + displayDate(latest.freshness_at) : null,
  ].filter(Boolean);
}
export function siteStatus(project, { detail = false, checks } = {}) {
  if (!project.status_url) return null;
  const content = el('div', { class: 'stack' }, el('small', { class: 'muted' }, 'Henter status…'));
  const container = detail ? el('section', { class: 'panel stack' }, el('h2', {}, 'Site-status'), content) : content;
  void (checks || loadSiteChecks(project, detail ? 14 : 1)).then(rows => {
    const latest = rows?.[0];
    const state = checkState(project, rows);
    const description = [statusLabels[state], ...checkDetails(latest)].join(' · ');
    const row = el('div', { class: 'row' }, statusDot(state), el('small', { class: 'muted' }, description));
    const history = detail && rows?.length
      ? el('div', { class: 'row', 'aria-label': 'Seneste statustjek' }, [...rows].reverse().map(check => {
          const stateAtCheck = statusOf(project, check, { historical: true });
          const label = statusLabels[stateAtCheck] + ' · ' + displayDate(check.checked_at);
          return el('span', { class: 'site-dot ' + stateAtCheck, title: label, 'aria-label': label, role: 'img' });
        }))
      : null;
    content.replaceChildren(row);
    if (detail && latest?.error) content.append(el('small', { class: 'muted' }, latest.error));
    if (history) content.append(history);
  });
  return container;
}

export function siteOverview(projects, requests, projectHref, refresh) {
  if (!requests.size) return null;
  const content = el('div', { class: 'stack', 'aria-live': 'polite' }, el('p', { class: 'muted' }, 'Henter status for ' + requests.size + ' sider…'));
  void Promise.all(projects.filter(project => requests.has(project.id)).map(async project => {
    const checks = await requests.get(project.id);
    return { project, state: checkState(project, checks), checkedAt: Date.parse(checks?.[0]?.checked_at) };
  })).then(results => {
    const totals = new Map();
    for (const result of results) totals.set(result.state, (totals.get(result.state) || 0) + 1);
    const summary = Object.entries(summaryLabels).flatMap(([state, label]) => totals.has(state)
      ? [el('li', { class: 'status-count' }, statusDot(state), totals.get(state) + ' ' + label)]
      : []);
    const latest = Math.max(...results.map(result => result.checkedAt).filter(Number.isFinite));
    const lastRun = Number.isFinite(latest) ? el('small', { class: 'muted' }, 'Seneste registrerede tjek ' + displayDate(new Date(latest))) : null;
    const needsAttention = results.filter(({state}) => ['down','stale','delayed'].includes(state));
    const details = needsAttention.length
      ? el('ul', { class: 'site-issues' }, needsAttention.map(({project, state}) =>
          el('li', {}, el('a', { href: projectHref(project) }, project.name), ' · ' + statusLabels[state])))
      : null;
    content.replaceChildren(...[el('ul', { class: 'site-counts' }, summary), lastRun, details].filter(Boolean));
  });
  const feedback = el('small', { class: 'muted', role: 'status' });
  const run = button('Tjek status nu', async () => {
    if (!navigator.onLine) {
      feedback.textContent = 'Tilslut til nettet for at tjekke sidestatus.';
      return;
    }
    run.disabled = true;
    run.textContent = 'Tjekker siderne\u2026';
    feedback.textContent = 'Resultatet vises her, n\u00e5r tjekket er f\u00e6rdigt.';
    try {
      const { data, error } = await supabase.functions.invoke('site-status');
      if (error) throw error;
      if (run.isConnected) {
        refresh();
        notice(data?.skipped
          ? data.checked + ' sider tjekket. ' + data.skipped + ' afventer det automatiske tjek.'
          : 'Sidestatus er opdateret.');
      }
    } catch {
      feedback.textContent = 'Tjekket kunne ikke gennemf\u00f8res. Pr\u00f8v igen om lidt.';
    } finally {
      run.disabled = false;
      run.textContent = 'Tjek status nu';
    }
  });
  return el('section', { class: 'panel stack site-overview', 'aria-labelledby': 'site-overview-title' },
    el('h2', { id: 'site-overview-title' }, 'Sidestatus'), content,
    el('div', { class: 'row' }, run,
      el('a', { class: 'touch', href: workflow, target: '_blank', rel: 'noopener noreferrer' }, 'Se tjek i GitHub')), feedback);
}
