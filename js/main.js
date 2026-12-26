/* Portfolio gallery: build-time GitHub manifest, with public API fallback. */
'use strict';
const GITHUB_USERNAME = 'Ali-Razeghi';
const PER_PAGE = 10;
const EXCLUDED_REPOS = new Set(['ali-razeghi.github.io']);
let allProjects = [];
let currentPage = 1;

const menuToggle = document.getElementById('menu-toggle');
const navLinks = document.getElementById('nav-links');
if (menuToggle && navLinks) {
  menuToggle.addEventListener('click', () => {
    const isOpen = navLinks.classList.toggle('open');
    menuToggle.setAttribute('aria-expanded', String(isOpen));
    menuToggle.textContent = isOpen ? '×' : '☰';
  });
  navLinks.querySelectorAll('a').forEach(link => link.addEventListener('click', () => {
    navLinks.classList.remove('open');
    menuToggle.setAttribute('aria-expanded', 'false');
    menuToggle.textContent = '☰';
  }));
}

const IMAGE_FALLBACK = {
  'astrotarget': 'astrotarget', 'exoplanet-radial-velocity-simulator': 'rv',
  'exoplanet-transit-lab': 'transit', 'exoplanet-transit-trapezoid': 'trapezoid',
  'exoplanet-radius-explorer': 'radius', 'exoplanet-aitoff-map': 'aitoff',
  'exoplanets-hz-plot': 'hz', 'sdss-sql-analysis': 'sdss',
  'globular-cluster-populations': 'cluster', 'galaxy-ml-case-study': 'galaxy',
  'lightcurve-analyzer': 'variable', 'astropulse-analytics-api': 'api',
  'marketpulse-analytics-api': 'market', 'daily-sales-briefing': 'dashboard',
  'astronomy-articles': 'sky', 'flowpilot-landing': 'web',
  'restaurant-website': 'web', 'real-estate': 'web',
  'stellar-pulsation-pipeline': 'variable', 'lunar-hemisphere-analysis': 'lunar',
  'protostellar-disc-stability-simulator': 'sky'
};
const VISUAL_RULES = [
  ['lunar', /lunar|moon|crater/], ['variable', /cepheid|pulsat|variable|light.?curve|photometr/],
  ['transit', /transit/], ['rv', /radial|velocity|kepler/],
  ['galaxy', /galaxy|galaxies|morphology/], ['dashboard', /dashboard|analytics|report/],
  ['web', /website|landing|html|css/], ['sky', /astro|star|space|planet/]
];
function kindFor(repo) {
  const name = repo.name.toLowerCase();
  if (IMAGE_FALLBACK[name]) return IMAGE_FALLBACK[name];
  const haystack = [name, repo.description || '', ...(repo.topics || [])].join(' ').toLowerCase();
  return VISUAL_RULES.find(([, rx]) => rx.test(haystack))?.[0] || 'sky';
}
function formatName(name) {
  return name.replace(/[-_]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}
function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? '' : new Intl.DateTimeFormat('en-CA', {
    year: 'numeric', month: 'short', day: 'numeric'
  }).format(date);
}
function makeEl(tag, className, textContent) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (textContent !== undefined) el.textContent = textContent;
  return el;
}
function mediaNode(repo, kind) {
  const frame = makeEl('div', 'project-visual pv-' + kind);
  frame.setAttribute('aria-label', `${formatName(repo.name)} project preview`);
  const media = repo.media;
  if (!media?.url || !/^https:\/\/(?:raw\.githubusercontent\.com|[\w.-]+\.github\.io)\//i.test(media.url)) {
    return frame;
  }
  const img = makeEl('img', 'project-preview');
  img.src = media.url;
  img.alt = `${formatName(repo.name)} — ${media.alt || 'project output'}`;
  img.loading = 'lazy';
  img.decoding = 'async';
  // Keep the existing project-specific preview if a remote resource disappears.
  img.addEventListener('error', () => img.remove(), { once: true });
  frame.appendChild(img);
  if (media.type === 'gif') {
    const pill = makeEl('span', 'media-label', 'GIF · Animated output');
    frame.appendChild(pill);
  }
  return frame;
}
function createProjectCard(repo) {
  const kind = kindFor(repo);
  const card = makeEl('article', 'card');
  card.dataset.kind = kind;
  const title = makeEl('h3', '', formatName(repo.name));
  const meta = makeEl('div', 'repo-meta', `Updated ${formatDate(repo.pushed_at)}${repo.language ? ' · ' + repo.language : ''}`);
  const description = makeEl('p', '', repo.description || 'Public GitHub repository with source code and technical documentation.');
  const tags = makeEl('div', 'tags');
  (repo.topics?.length ? repo.topics : [repo.language || 'GitHub']).slice(0, 5).forEach(t => {
    tags.appendChild(makeEl('span', 'tag', t));
  });
  const link = makeEl('a', 'repo-link', 'View Repository →');
  link.href = repo.html_url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  card.append(mediaNode(repo, kind), title, meta, description, tags, link);
  return card;
}
function renderPagination() {
  const pagination = document.getElementById('project-pagination');
  if (!pagination) return;
  pagination.replaceChildren();
  const pages = Math.ceil(allProjects.length / PER_PAGE);
  for (let page = 1; page <= pages && pages > 1; page++) {
    const button = makeEl('button', `page-button${page === currentPage ? ' active' : ''}`, String(page));
    button.type = 'button';
    button.setAttribute('aria-label', `Show project page ${page}`);
    if (page === currentPage) button.setAttribute('aria-current', 'page');
    button.addEventListener('click', () => {
      renderProjects(page);
      document.getElementById('projects')?.scrollIntoView({ behavior: 'smooth' });
    });
    pagination.append(button);
  }
}
function renderProjects(page) {
  const container = document.getElementById('github-projects');
  if (!container) return;
  currentPage = Math.min(Math.max(1, page), Math.ceil(allProjects.length / PER_PAGE) || 1);
  const start = (currentPage - 1) * PER_PAGE;
  container.replaceChildren(...allProjects.slice(start, start + PER_PAGE).map(createProjectCard));
  renderPagination();
}
async function loadPublicRepos() {
  const repos = [];
  for (let page = 1; page <= 10; page++) {
    const response = await fetch(`https://api.github.com/users/${GITHUB_USERNAME}/repos?per_page=100&page=${page}&sort=pushed`, {
      headers: { Accept: 'application/vnd.github+json' }
    });
    if (!response.ok) throw new Error(`GitHub API ${response.status}`);
    const batch = await response.json();
    repos.push(...batch);
    if (batch.length < 100) break;
  }
  return repos;
}
async function loadGitHubProjects() {
  const container = document.getElementById('github-projects');
  if (!container) return;
  try {
    // Scheduled GitHub Actions creates this file and avoids API calls for visitors.
    const manifestResponse = await fetch('data/projects.json', { cache: 'no-cache' });
    if (!manifestResponse.ok) throw new Error('No generated manifest yet');
    const payload = await manifestResponse.json();
    if (!Array.isArray(payload.projects)) throw new Error('Invalid manifest');
    allProjects = payload.projects;
  } catch (_) {
    try {
      // Safe fallback while setting up Actions, using curated image mappings.
      const [repos, mappingResponse] = await Promise.all([
        loadPublicRepos(), fetch('data/project-media.json')
      ]);
      const mapping = mappingResponse.ok ? await mappingResponse.json() : {};
      allProjects = repos.map(repo => ({ ...repo, media: mapping[repo.name.toLowerCase()] || null }));
    } catch (error) {
      container.replaceChildren(makeEl('p', 'loading', 'Projects are temporarily unavailable. Please view my GitHub repositories.'));
      console.error('Portfolio projects:', error);
      return;
    }
  }
  allProjects = allProjects.filter(repo => !repo.fork && !repo.archived && !repo.private &&
    !EXCLUDED_REPOS.has(repo.name.toLowerCase()));
  allProjects.sort((a, b) => new Date(b.pushed_at) - new Date(a.pushed_at));
  if (!allProjects.length) {
    container.replaceChildren(makeEl('p', 'loading', 'No public projects found.'));
    return;
  }
  renderProjects(1);
}
loadGitHubProjects();

(async function showVisitorCount() {
  const output = document.getElementById('visitor-count');
  if (!output) return;
  try {
    const response = await fetch('https://alirazeghi.goatcounter.com/counter/TOTAL.json');
    if (!response.ok) throw new Error(`Visitor counter ${response.status}`);
    const data = await response.json();
    const value = data.count ?? data.count_unique ?? data.visits ?? data.value ?? data.total;
    output.textContent = value == null ? '—' : String(value);
  } catch (error) {
    output.textContent = '—';
    console.warn('Visitor counter:', error);
  }
})();
