// Init général + routing entre écrans (dashboard <-> onglets) + menu burger.

const ROUTES = {
  MENAGE: 'menage', COURSES: 'courses', JARDIN: 'jardin', BRICOLAGE: 'bricolage',
  ENFANT: 'enfant', CHAT: 'chat', BUDGET: 'budget', ADMIN: 'admin',
  CONTACTS: 'contacts', REPAS: 'repas', STOCK: 'stock', VEHICULE: 'vehicule',
  COMPTEURS: 'compteurs'
};

document.addEventListener('DOMContentLoaded', () => {
  ThemeManager.init();
  updateThemeToggleIcon();

  Auth.init();
  Auth.onAuthChange(renderAuthState);
  renderAuthState(Auth.getUser());

  document.getElementById('login-btn').addEventListener('click', () => Auth.login());
  document.getElementById('logout-btn').addEventListener('click', () => Auth.logout());

  document.getElementById('refresh-btn').addEventListener('click', onRefreshClick);
  document.getElementById('theme-toggle-btn').addEventListener('click', () => {
    ThemeManager.toggle();
    updateThemeToggleIcon();
  });

  document.getElementById('menu-btn').addEventListener('click', openMenu);
  document.getElementById('menu-close-btn').addEventListener('click', closeMenu);
  document.querySelectorAll('#menu-overlay a[href^="#/"]').forEach((link) => {
    link.addEventListener('click', closeMenu);
  });

  injectMenuIcons();
  initCoursesShortcutIcon();
  initMaladieShortcutIcon();
  initFieldBlurOnOutsideTap();

  window.addEventListener('hashchange', renderRoute);

  registerServiceWorker();
});

// Sur mobile, taper dans un champ zoome légèrement l'écran (comportement
// natif iOS). En tapant en dehors de tout champ, on force la perte de focus
// (ce qui referme le clavier) puis on force Safari à recalculer le zoom de
// la page — sans quoi, en PWA/standalone, la page peut rester zoomée même
// une fois le clavier fermé. Passer directement d'un champ à un autre ne
// doit rien déclencher ici : le navigateur gère déjà cette transition tout
// seul, sans à-coup de zoom.
function initFieldBlurOnOutsideTap() {
  document.addEventListener('pointerdown', (event) => {
    const active = document.activeElement;
    if (!active || !active.matches('input, textarea, select')) return;
    if (active.contains(event.target)) return;
    if (event.target.closest && event.target.closest('input, textarea, select')) return;
    active.blur();
    resetIOSZoom();
  });
}

function resetIOSZoom() {
  const viewport = document.querySelector('meta[name="viewport"]');
  if (!viewport) return;
  const original = viewport.getAttribute('content');
  viewport.setAttribute('content', `${original}, maximum-scale=1`);
  setTimeout(() => viewport.setAttribute('content', original), 100);
}

function initCoursesShortcutIcon() {
  const btn = document.getElementById('courses-shortcut-btn');
  btn.innerHTML = Icons.svg('courses');

  const badge = document.createElement('span');
  badge.id = 'courses-badge';
  badge.className = 'icon-badge';
  badge.hidden = true;
  btn.appendChild(badge);
}

// Affiche/masque le badge rouge sur le raccourci Courses du header. Le
// nombre d'articles restants est calculé par courses.js (qui a déjà les
// lignes en main après chaque chargement/ajout/modification) ; les autres
// déclencheurs (login, refresh global) passent par refreshCoursesBadge()
// ci-dessous, qui va chercher les lignes lui-même.
function setCoursesBadgeCount(count) {
  const badge = document.getElementById('courses-badge');
  if (!badge) return;
  if (count > 0) {
    badge.textContent = count > 99 ? '99+' : String(count);
    badge.hidden = false;
  } else {
    badge.hidden = true;
  }
}

async function refreshCoursesBadge() {
  if (!Auth.isLoggedIn()) return;
  try {
    const { rows } = await SheetsAPI.getRows(CONFIG.SHEETS.COURSES);
    const count = rows.filter((r) => (r['Acheté'] || '').trim().toLowerCase() !== 'oui').length;
    setCoursesBadgeCount(count);
  } catch (err) {
    console.error(err);
  }
}

function initMaladieShortcutIcon() {
  const btn = document.getElementById('maladie-shortcut-btn');
  btn.innerHTML = Icons.svg('croix');
}

// Affiche/masque le raccourci croix rouge du header selon qu'un dossier
// maladie (Enfant_Maladie_Episodes) est ouvert ou non. Appelé au login, au
// refresh global, et par enfant.js juste après l'ouverture/fermeture d'un
// dossier — même schéma que refreshCoursesBadge() ci-dessus.
async function refreshMaladieShortcut() {
  if (!Auth.isLoggedIn()) return;
  const btn = document.getElementById('maladie-shortcut-btn');
  try {
    const { rows } = await SheetsAPI.getRows(CONFIG.SHEETS.ENFANT_MALADIE_EPISODES);
    const hasOpenEpisode = rows.some((r) => (r['Statut'] || '').trim().toLowerCase() === 'ouvert');
    btn.hidden = !hasOpenEpisode;
  } catch (err) {
    console.error(err);
  }
}

function renderAuthState(user) {
  const loginView = document.getElementById('login-view');
  const appView = document.getElementById('app-view');
  const userLabel = document.getElementById('user-label');

  if (user) {
    loginView.hidden = true;
    appView.hidden = false;
    userLabel.textContent = user.email;
    renderRoute();
    refreshCoursesBadge();
    refreshMaladieShortcut();
  } else {
    loginView.hidden = false;
    appView.hidden = true;
  }
}

function injectMenuIcons() {
  document.querySelectorAll('#menu-overlay a.menu-link[href^="#/"]').forEach((link) => {
    const route = link.getAttribute('href').replace(/^#\//, '');
    const iconKey = route === 'dashboard' ? 'accueil' : route;
    const svg = Icons.svg(iconKey);
    if (!svg) return;
    link.innerHTML = `<span class="menu-icon">${svg}</span><span>${link.textContent}</span>`;
  });
}

function openMenu() {
  document.getElementById('menu-overlay').hidden = false;
}

function closeMenu() {
  document.getElementById('menu-overlay').hidden = true;
}

function updateThemeToggleIcon() {
  const btn = document.getElementById('theme-toggle-btn');
  const isDark = ThemeManager.current() === 'dark';
  btn.textContent = isDark ? '☀️' : '🌙';
  btn.setAttribute('aria-label', isDark ? 'Passer en mode clair' : 'Passer en mode nuit');
}

function onRefreshClick() {
  const btn = document.getElementById('refresh-btn');
  btn.classList.remove('icon-btn--spin');
  void btn.offsetWidth; // relance l'animation même si elle vient de tourner
  btn.classList.add('icon-btn--spin');
  renderRoute();
  refreshCoursesBadge();
  refreshMaladieShortcut();
}

function currentRoute() {
  const hash = window.location.hash.replace(/^#\//, '');
  return hash || 'dashboard';
}

function renderRoute() {
  const container = document.getElementById('app-content');
  const route = currentRoute();

  if (route === 'dashboard') {
    renderDashboard(container);
    return;
  }

  const tab = TabRegistry.get(route);
  if (tab) {
    tab.render(container);
  } else {
    container.innerHTML = `
      <section class="tab-header">
        <h2>Bientôt disponible</h2>
        <p class="text-muted">Cet onglet n'est pas encore construit.</p>
      </section>
    `;
  }
}

async function renderDashboard(container) {
  container.innerHTML = `
    <p id="dash-quote" class="dash-quote" hidden></p>
    <section class="card dash-card">
      <h3>Aujourd'hui</h3>
      <div id="dash-today-agenda"><p class="text-muted">Chargement…</p></div>
      <div id="dash-today-garde"></div>
      <div id="dash-today-repas"></div>
    </section>
    <details class="card dash-card">
      <summary class="dash-card-summary"><h3>Cette semaine</h3></summary>
      <div class="dash-card-body">
        <p id="dash-week-info" class="text-muted">Chargement…</p>
        <div id="dash-week-events"><p class="text-muted">Chargement des événements…</p></div>
        <button type="button" id="dash-add-event-toggle" class="btn btn-secondary">+ Ajouter un événement</button>
        <form id="dash-add-event-form" class="quick-add-form" hidden>
          <input type="text" id="dash-event-titre" placeholder="Titre" required />
          <input type="date" id="dash-event-date" required />
          <input type="time" id="dash-event-heure" required />
          <input type="text" id="dash-event-lieu" placeholder="Lieu (optionnel)" />
          <button type="submit" class="btn">Ajouter au calendrier</button>
        </form>
      </div>
    </details>
    <details class="card dash-card">
      <summary class="dash-card-summary"><h3>Prochains week-ends</h3></summary>
      <div class="dash-card-body">
        <div id="dash-weekends"><p class="text-muted">Chargement…</p></div>
      </div>
    </details>
    <section class="card dash-card">
      <div class="dash-card-header">
        <h3>Tâches du jour</h3>
        <button type="button" id="dash-add-task-toggle" class="btn-add-icon" aria-label="Ajouter une tâche">+</button>
      </div>
      <form id="dash-add-task-form" class="quick-add-form" hidden>
        <input type="text" id="dash-task-nom" placeholder="Nouvelle tâche" required />
        <select id="dash-task-frequence">
          <option value="ponctuel">Ponctuel</option>
          <option value="quotidien">Quotidienne</option>
          <option value="hebdo">Hebdo</option>
          <option value="occasionnel">Occasionnel</option>
        </select>
        <input type="number" id="dash-task-seuil-orange" class="dash-task-occasionnel-field" placeholder="Seuil orange (jours)" min="0" inputmode="numeric" hidden />
        <input type="number" id="dash-task-seuil-rouge" class="dash-task-occasionnel-field" placeholder="Seuil rouge (jours)" min="0" inputmode="numeric" hidden />
        <button type="submit" class="btn">Ajouter</button>
      </form>
      <div id="dash-today-tasks"><p class="text-muted">Chargement…</p></div>
    </section>
    <section class="card dash-card">
      <h3>Tube de vape</h3>
      <div id="dash-vape-content"><p class="text-muted">Chargement…</p></div>
    </section>
    <section class="card dash-card">
      <h3>Tâches de la semaine</h3>
      <div id="dash-week-tasks"><p class="text-muted">Chargement…</p></div>
    </section>
    <section class="card dash-card" id="dash-jardin-card" hidden>
      <h3>Jardin</h3>
      <div id="dash-jardin-list"><p class="text-muted">Chargement…</p></div>
    </section>
    <section class="card dash-card" id="dash-bricolage-card" hidden>
      <h3>Bricolage</h3>
      <div id="dash-bricolage-list"><p class="text-muted">Chargement…</p></div>
    </section>
    <section class="card dash-card">
      <h3>Tâches occasionnelles</h3>
      <div id="dash-occasionnel-tasks"><p class="text-muted">Chargement…</p></div>
    </section>
    <section class="card dash-card" id="dash-compteurs-card" hidden>
      <h3>Compteurs à relever</h3>
      <div id="dash-compteurs-list"><p class="text-muted">Chargement…</p></div>
    </section>
    <section class="card dash-card" id="dash-vehicule-card" hidden>
      <h3>Entretien véhicule</h3>
      <div id="dash-vehicule-list"><p class="text-muted">Chargement…</p></div>
    </section>
  `;

  initDashAddEventForm();
  initDashAddTaskForm();

  renderDashboardQuote();
  renderDashboardTodayAgenda();
  renderDashboardTodayGarde();
  renderDashboardTodayRepas();
  renderDashboardWeekInfo();
  renderDashboardWeekEvents();
  renderDashboardWeekends();
  renderDashboardTodayTasks();
  renderDashboardVapeCharge();
  renderDashboardOccasionnelTasks();
  renderDashboardJardin();
  renderDashboardBricolage();
  renderDashboardCompteurs();
  renderDashboardVehicule();
}

async function renderDashboardJardin() {
  const card = document.getElementById('dash-jardin-card');
  const el = document.getElementById('dash-jardin-list');
  try {
    await JardinTab.renderDashboardCard(card, el);
  } catch (err) {
    console.error(err);
  }
}

async function renderDashboardBricolage() {
  const card = document.getElementById('dash-bricolage-card');
  const el = document.getElementById('dash-bricolage-list');
  try {
    await BricolageTab.renderDashboardCard(card, el);
  } catch (err) {
    console.error(err);
  }
}

// Citation du jour : sélection déterministe sur le jour de l'année (et non
// aléatoire) pour que les deux téléphones du foyer affichent la même
// citation sans synchronisation entre eux, stable jusqu'à minuit.
async function renderDashboardQuote() {
  const el = document.getElementById('dash-quote');
  try {
    const { rows } = await SheetsAPI.getRows(CONFIG.SHEETS.CITATIONS);
    if (rows.length === 0) return;

    const sorted = [...rows].sort((a, b) => (parseInt(a['ID'], 10) || 0) - (parseInt(b['ID'], 10) || 0));

    const now = new Date();
    const startOfYear = new Date(now.getFullYear(), 0, 1);
    const dayOfYear = Math.floor((now - startOfYear) / 86400000) + 1;
    const quote = sorted[(dayOfYear - 1) % sorted.length];

    el.textContent = `« ${quote['Texte'] || ''} »`;
    el.hidden = false;
  } catch (err) {
    console.error(err);
  }
}

// L'écran natif "Ajouter l'événement" d'iOS, ouvert depuis un lien .ics,
// n'autorise à modifier que le calendrier de destination (titre/heure/lieu
// affichés en lecture seule). On récupère donc titre/date/heure/lieu ici,
// dans un mini-formulaire, et on les injecte directement dans le .ics
// généré — il ne reste plus qu'à choisir le calendrier côté iOS.
function initDashAddEventForm() {
  const toggleBtn = document.getElementById('dash-add-event-toggle');
  const form = document.getElementById('dash-add-event-form');
  const dateInput = document.getElementById('dash-event-date');
  const heureInput = document.getElementById('dash-event-heure');

  const pad = (n) => String(n).padStart(2, '0');
  const defaultStart = new Date();
  defaultStart.setMinutes(0, 0, 0);
  defaultStart.setHours(defaultStart.getHours() + 1);
  dateInput.value = `${defaultStart.getFullYear()}-${pad(defaultStart.getMonth() + 1)}-${pad(defaultStart.getDate())}`;
  heureInput.value = `${pad(defaultStart.getHours())}:${pad(defaultStart.getMinutes())}`;

  toggleBtn.addEventListener('click', () => {
    form.hidden = !form.hidden;
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();

    const titre = document.getElementById('dash-event-titre').value.trim();
    const lieu = document.getElementById('dash-event-lieu').value.trim();
    const [year, month, day] = dateInput.value.split('-').map(Number);
    const [hours, minutes] = heureInput.value.split(':').map(Number);
    const start = new Date(year, month - 1, day, hours, minutes);
    const end = new Date(start.getTime() + 60 * 60 * 1000);

    window.location.href = buildAddEventIcsUrl({ titre, lieu, start, end });
  });
}

// Tâche manuelle ponctuelle : stockée dans Ménage_Taches avec Fréquence
// "ponctuel" (une valeur que ni le filtre Quotidien/Hebdo/Occasionnel de
// l'onglet Ménage ni celui de la carte "Tâches occasionnelles" ne reconnaît,
// donc elle n'apparaît que sur cette carte du dashboard). Cocher la tâche la
// marque juste "Fait" (comme les autres tâches Ménage) au lieu de supprimer
// la ligne — elle disparaît de la carte sans repartir de zéro si on rouvre le Sheet.
function initDashAddTaskForm() {
  const toggleBtn = document.getElementById('dash-add-task-toggle');
  const form = document.getElementById('dash-add-task-form');
  const nomInput = document.getElementById('dash-task-nom');
  const frequenceSelect = document.getElementById('dash-task-frequence');
  const occasionnelFields = form.querySelectorAll('.dash-task-occasionnel-field');

  toggleBtn.addEventListener('click', () => {
    form.hidden = !form.hidden;
    if (!form.hidden) nomInput.focus();
  });

  frequenceSelect.addEventListener('change', () => {
    const isOccasionnel = frequenceSelect.value === 'occasionnel';
    occasionnelFields.forEach((el) => { el.hidden = !isOccasionnel; });
  });

  form.addEventListener('submit', (event) => onAddDashboardTask(event, form, nomInput, frequenceSelect));
}

async function onAddDashboardTask(event, form, nomInput, frequenceSelect) {
  event.preventDefault();
  const nom = nomInput.value.trim();
  if (!nom) return;

  const seuilOrangeInput = document.getElementById('dash-task-seuil-orange');
  const seuilRougeInput = document.getElementById('dash-task-seuil-rouge');
  const frequence = frequenceSelect.value;

  const submitBtn = form.querySelector('button[type="submit"]');
  submitBtn.disabled = true;

  try {
    const { rows } = await SheetsAPI.getRows(CONFIG.SHEETS.MENAGE_TACHES);
    const maxId = rows.reduce((max, r) => {
      const id = parseInt(r['ID'], 10);
      return isNaN(id) ? max : Math.max(max, id);
    }, 0);

    const newTask = {
      'ID': maxId + 1,
      'Nom': nom,
      'Fréquence': frequence,
      'Dernière_fois': '',
      'Assigné_à': '',
      'Statut': 'À faire'
    };
    if (frequence === 'occasionnel') {
      newTask['Seuil_orange'] = seuilOrangeInput.value.trim();
      newTask['Seuil_rouge'] = seuilRougeInput.value.trim();
    }

    await SheetsAPI.appendRow(CONFIG.SHEETS.MENAGE_TACHES, newTask);

    nomInput.value = '';
    frequenceSelect.value = 'ponctuel';
    seuilOrangeInput.value = '';
    seuilRougeInput.value = '';
    seuilOrangeInput.hidden = true;
    seuilRougeInput.hidden = true;
    form.hidden = true;
    await Promise.all([renderDashboardTodayTasks(), renderDashboardOccasionnelTasks()]);
  } catch (err) {
    console.error(err);
    alert("Impossible d'ajouter cette tâche, réessaie.");
  } finally {
    submitBtn.disabled = false;
  }
}

function buildAddEventIcsUrl({ titre, lieu, start, end }) {
  const pad = (n) => String(n).padStart(2, '0');

  const escapeIcsText = (str) =>
    str.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,');

  const formatLocal = (date) =>
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}T${pad(date.getHours())}${pad(date.getMinutes())}00`;

  const formatUtc = (date) =>
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`;

  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Dashboard Foyer//FR',
    'BEGIN:VEVENT',
    `UID:${Date.now()}@dashboard-foyer`,
    `DTSTAMP:${formatUtc(new Date())}`,
    `DTSTART:${formatLocal(start)}`,
    `DTEND:${formatLocal(end)}`,
    `SUMMARY:${escapeIcsText(titre)}`,
    lieu ? `LOCATION:${escapeIcsText(lieu)}` : null,
    'END:VEVENT',
    'END:VCALENDAR'
  ].filter(Boolean).join('\r\n');

  return `data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}`;
}

const FR_DAYS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];

function startOfDay(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

async function renderDashboardTodayAgenda() {
  const el = document.getElementById('dash-today-agenda');
  try {
    const start = startOfDay(new Date());
    const end = new Date(start);
    end.setDate(end.getDate() + 1);

    const events = await CalendarAPI.listEventsInRange({ timeMin: start, timeMax: end });

    if (events.length === 0) {
      el.innerHTML = '<p class="text-muted">Rien de prévu aujourd\'hui.</p>';
      return;
    }
    el.innerHTML = '<div class="event-rows"></div>';
    const wrap = el.querySelector('.event-rows');
    events.forEach((ev) => wrap.appendChild(buildEventRow(ev)));
  } catch (err) {
    console.error(err);
    el.innerHTML = '<p class="text-muted">Impossible de charger l\'agenda du jour.</p>';
  }
}

const GENEVA_TZ = 'Europe/Zurich';

// Combine le planning type (Enfant_Garde_Hebdo, par jour de semaine) avec la
// rotation (Enfant_Garde_Rotation, par numéro de semaine) : quand une case du
// planning type vaut "Alternant", on la remplace par la valeur Lieu_alternant
// de la semaine en cours.
// Dès 18h (heure de Genève, indépendamment du fuseau de l'appareil), le
// schéma du lendemain s'affiche en plus de celui du jour — pour préparer la
// garde du lendemain en fin de journée. Minuit fait retomber l'affichage sur
// le seul jour courant jusqu'au prochain 18h.
async function renderDashboardTodayGarde() {
  const el = document.getElementById('dash-today-garde');
  try {
    const { date: today, hour } = DateUtils.zonedNow(GENEVA_TZ);

    const [hebdoRes, rotationRes] = await Promise.all([
      SheetsAPI.getRows(CONFIG.SHEETS.ENFANT_GARDE_HEBDO),
      SheetsAPI.getRows(CONFIG.SHEETS.ENFANT_GARDE_ROTATION)
    ]);

    const blocks = [];
    const todayBlock = buildGardeBlock(today, hebdoRes.rows, rotationRes.rows, 'Garde');
    if (todayBlock) blocks.push(todayBlock);

    if (hour >= 18) {
      const tomorrow = new Date(today);
      tomorrow.setDate(tomorrow.getDate() + 1);
      const tomorrowBlock = buildGardeBlock(tomorrow, hebdoRes.rows, rotationRes.rows, 'Demain');
      if (tomorrowBlock) blocks.push(tomorrowBlock);
    }

    el.innerHTML = blocks.join('');
  } catch (err) {
    console.error(err);
    el.innerHTML = '<p class="text-muted">Impossible de charger la garde du jour.</p>';
  }
}

function buildGardeBlock(date, hebdoRows, rotationRows, label) {
  const dayName = FR_DAYS[date.getDay()];
  const hebdoRow = hebdoRows.find((r) => (r['Jour'] || '').trim() === dayName);
  if (!hebdoRow) return null;

  const weekNum = DateUtils.isoWeekNumber(date);
  const rotationRow = rotationRows.find((r) => DateUtils.parseWeekNumber(r['Semaine']) === weekNum);
  const alternantValue = (rotationRow && rotationRow['Lieu_alternant']) || '';

  const resolve = (value) => {
    const v = (value || '').trim();
    return /^alternant$/i.test(v) ? (alternantValue || v) : v;
  };

  const matin = resolve(hebdoRow['Matin']);
  const apresMidi = resolve(hebdoRow['Après-midi_type']);
  const parts = [
    matin ? `Matin : <strong>${escapeHtml(matin)}</strong>` : null,
    apresMidi ? `Après-midi : <strong>${escapeHtml(apresMidi)}</strong>` : null
  ].filter(Boolean);

  if (parts.length === 0) return null;
  return `<p class="text-muted">${escapeHtml(label)} — ${parts.join(' · ')}</p>`;
}

async function renderDashboardTodayRepas() {
  const el = document.getElementById('dash-today-repas');
  try {
    const REPAS_ORDER = ['Petit-déjeuner', 'Midi', 'Soir'];
    const todayName = FR_DAYS[new Date().getDay()];
    const currentWeek = DateUtils.isoWeekNumber(new Date());

    const { rows } = await SheetsAPI.getRows(CONFIG.SHEETS.REPAS);
    const repasOrderIndex = (value) => {
      const i = REPAS_ORDER.indexOf((value || '').trim());
      return i === -1 ? REPAS_ORDER.length : i;
    };
    // Une ligne sans Semaine (donnée d'avant cette colonne) est traitée comme
    // "cette semaine" — voir repas.js pour la même règle côté planning.
    const todayRepas = rows
      .filter((r) => {
        if ((r['Jour'] || '').trim() !== todayName || !(r['Plat'] || '').trim()) return false;
        const weekNum = DateUtils.parseWeekNumber(r['Semaine']);
        return weekNum === null || weekNum === currentWeek;
      })
      .sort((a, b) => repasOrderIndex(a['Repas']) - repasOrderIndex(b['Repas']));

    el.innerHTML = todayRepas
      .map((r) => `<p class="text-muted">${escapeHtml(r['Repas'] || '')} : <strong>${platHtml(r)}</strong></p>`)
      .join('');
  } catch (err) {
    console.error(err);
    el.innerHTML = '<p class="text-muted">Impossible de charger les menus du jour.</p>';
  }
}

async function renderDashboardWeekInfo() {
  const el = document.getElementById('dash-week-info');
  try {
    const { rows } = await SheetsAPI.getRows(CONFIG.SHEETS.MENAGE_ROTATION);
    const currentWeek = DateUtils.isoWeekNumber(new Date());
    const row = rows.find((r) => DateUtils.parseWeekNumber(r['Semaine']) === currentWeek);

    if (!row) {
      el.textContent = 'Aucune rotation définie pour cette semaine.';
      return;
    }
    el.innerHTML = `Ménage : <strong>${row['Ménage_assigné_à'] || '?'}</strong> · Courses : <strong>${row['Courses_assigné_à'] || '?'}</strong>`;
  } catch (err) {
    console.error(err);
    el.textContent = 'Impossible de charger la rotation.';
  }
}

function parseCalendarDate(start) {
  if (start.dateTime) return new Date(start.dateTime);
  const [y, m, d] = start.date.split('-').map(Number);
  return new Date(y, m - 1, d);
}

// Chevauchement [start, end) de l'événement avec [rangeStart, rangeEnd) —
// nécessaire pour les événements "journée entière" multi-jours (ex. vacances
// du jeudi au lundi), dont la date de début peut précéder le samedi.
function eventOverlapsRange(ev, rangeStart, rangeEnd) {
  const start = parseCalendarDate(ev.start || {});
  const end = ev.end ? parseCalendarDate(ev.end) : start;
  return start < rangeEnd && end > rangeStart;
}

function formatEventParts(event) {
  const start = event.start || {};
  const date = parseCalendarDate(start);
  const dayAbbrev = date.toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '');
  const dayNum = date.getDate();
  const timeLabel = start.dateTime
    ? date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
    : 'Toute la journée';
  return { dayAbbrev, dayNum, timeLabel };
}

function buildEventRow(ev) {
  const { dayAbbrev, dayNum, timeLabel } = formatEventParts(ev);
  const row = document.createElement('div');
  row.className = 'event-row';
  row.innerHTML = `
    <span class="event-badge">
      <span class="event-badge-day">${escapeHtml(dayAbbrev)}</span>
      <span class="event-badge-num">${dayNum}</span>
    </span>
    <span class="event-row-body">
      <span class="event-row-title">${escapeHtml(ev.summary || '(Sans titre)')}</span>
      <span class="event-row-time">${escapeHtml(timeLabel)}</span>
    </span>
  `;
  return row;
}

// Ligne d'événement pour un groupe déjà sous-titré par jour (voir
// renderEventDayGroups) : plus besoin du badge jour/date sur chaque ligne
// puisqu'il est déjà donné une fois par le sous-titre du groupe.
function buildEventRowForGroup(ev) {
  const { timeLabel } = formatEventParts(ev);
  const row = document.createElement('div');
  row.className = 'event-row event-row--grouped';
  row.innerHTML = `
    <span class="event-row-body">
      <span class="event-row-title">${escapeHtml(ev.summary || '(Sans titre)')}</span>
      <span class="event-row-time">${escapeHtml(timeLabel)}</span>
    </span>
  `;
  return row;
}

function dayKey(date) {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

// Regroupe une liste d'événements par jour de début (ordre chronologique),
// pour éviter d'afficher plusieurs lignes portant la même date.
function groupEventsByDay(events) {
  const map = new Map();
  events.forEach((ev) => {
    const date = parseCalendarDate(ev.start || {});
    const key = dayKey(date);
    if (!map.has(key)) map.set(key, { date, events: [] });
    map.get(key).events.push(ev);
  });
  return [...map.values()].sort((a, b) => a.date - b.date);
}

function formatDayGroupLabel(date) {
  const label = date.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'short' });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

// Affiche `events` dans `container`, regroupés sous un sous-titre par jour.
function renderEventDayGroups(container, events) {
  container.innerHTML = '';
  groupEventsByDay(events).forEach(({ date, events: dayEvents }) => {
    const block = document.createElement('div');
    block.className = 'day-group';
    block.innerHTML = `<h5 class="day-group-title">${escapeHtml(formatDayGroupLabel(date))}</h5>`;

    const wrap = document.createElement('div');
    wrap.className = 'event-rows';
    dayEvents.forEach((ev) => wrap.appendChild(buildEventRowForGroup(ev)));
    block.appendChild(wrap);

    container.appendChild(block);
  });
}

async function renderDashboardWeekEvents() {
  const el = document.getElementById('dash-week-events');
  try {
    const [events, repasByDay] = await Promise.all([
      CalendarAPI.listUpcomingEvents({ days: 7 }),
      getUpcomingRepasByDay(7)
    ]);

    if (events.length === 0 && repasByDay.size === 0) {
      el.innerHTML = '<p class="text-muted">Aucun événement dans les 7 prochains jours.</p>';
      return;
    }

    renderWeekEventsWithRepas(el, events, repasByDay);
  } catch (err) {
    console.error(err);
    el.innerHTML = '<p class="text-muted">Impossible de charger les événements de l\'agenda.</p>';
  }
}

const REPAS_MOMENT_ORDER = ['Petit-déjeuner', 'Midi', 'Soir'];

// Menus planifiés (onglet Repas) tombant dans les `days` prochains jours,
// regroupés par jour (clé dayKey). Reprend la même règle que repas.js pour
// une ligne sans Semaine : elle appartient à la semaine ISO courante (celle
// de "maintenant"), pas à celle du jour testé — donc si la fenêtre de 7
// jours déborde sur la semaine ISO suivante, une ligne sans Semaine ne
// "fuit" pas sur ces jours-là.
async function getUpcomingRepasByDay(days) {
  const map = new Map();
  const { rows } = await SheetsAPI.getRows(CONFIG.SHEETS.REPAS);
  const now = new Date();
  const currentWeek = DateUtils.isoWeekNumber(now);
  const momentOrderIndex = (value) => {
    const i = REPAS_MOMENT_ORDER.indexOf((value || '').trim());
    return i === -1 ? REPAS_MOMENT_ORDER.length : i;
  };

  for (let i = 0; i < days; i++) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    const weekdayName = FR_DAYS[date.getDay()];
    const isoWeek = DateUtils.isoWeekNumber(date);

    const dayRepas = rows
      .filter((r) => {
        if ((r['Jour'] || '').trim() !== weekdayName || !(r['Plat'] || '').trim()) return false;
        const weekNum = DateUtils.parseWeekNumber(r['Semaine']);
        return (weekNum === null ? currentWeek : weekNum) === isoWeek;
      })
      .sort((a, b) => momentOrderIndex(a['Repas']) - momentOrderIndex(b['Repas']));

    if (dayRepas.length > 0) {
      map.set(dayKey(date), { date, repas: dayRepas });
    }
  }
  return map;
}

function buildRepasRow(r) {
  const row = document.createElement('div');
  row.className = 'event-row event-row--grouped event-row--repas';
  row.innerHTML = `
    <span class="event-row-body">
      <span class="event-row-title event-row-title--repas">
        <span class="task-chip-icon">${Icons.svg('repas')}</span>
        ${escapeHtml(r['Repas'] || '')} : ${platHtml(r)}
      </span>
    </span>
  `;
  return row;
}

// Comme renderEventDayGroups, mais fusionne dans chaque groupe de jour les
// menus planifiés (Repas) avec les événements d'agenda — utilisé uniquement
// par la cartouche "Cette semaine" (7 prochains jours). Les menus sont listés
// avant les événements du jour puisqu'ils n'ont pas d'heure exacte à trier.
function renderWeekEventsWithRepas(container, events, repasByDay) {
  container.innerHTML = '';

  const eventGroups = new Map(groupEventsByDay(events).map((g) => [dayKey(g.date), g]));
  const allKeys = new Set([...eventGroups.keys(), ...repasByDay.keys()]);
  const sortedDays = [...allKeys]
    .map((key) => (eventGroups.get(key) || repasByDay.get(key)).date)
    .sort((a, b) => a - b);

  sortedDays.forEach((date) => {
    const key = dayKey(date);
    const block = document.createElement('div');
    block.className = 'day-group';
    block.innerHTML = `<h5 class="day-group-title">${escapeHtml(formatDayGroupLabel(date))}</h5>`;

    const wrap = document.createElement('div');
    wrap.className = 'event-rows';

    const dayRepas = repasByDay.get(key);
    if (dayRepas) dayRepas.repas.forEach((r) => wrap.appendChild(buildRepasRow(r)));

    const eventGroup = eventGroups.get(key);
    if (eventGroup) eventGroup.events.forEach((ev) => wrap.appendChild(buildEventRowForGroup(ev)));

    block.appendChild(wrap);
    container.appendChild(block);
  });
}

// Regroupe les 4 prochains week-ends (samedi-dimanche) — celui en cours
// compte comme le premier si on est déjà samedi ou dimanche.
function getNextWeekends(now, count) {
  const monday = DateUtils.startOfWeekMonday(now);
  const saturday = new Date(monday);
  saturday.setDate(saturday.getDate() + 5);

  const sundayEnd = new Date(saturday);
  sundayEnd.setDate(sundayEnd.getDate() + 1);
  sundayEnd.setHours(23, 59, 59, 999);
  if (sundayEnd < now) {
    saturday.setDate(saturday.getDate() + 7);
  }

  const weekends = [];
  for (let i = 0; i < count; i++) {
    const sat = new Date(saturday);
    sat.setDate(sat.getDate() + i * 7);
    const sun = new Date(sat);
    sun.setDate(sun.getDate() + 1);
    weekends.push({ saturday: sat, sunday: sun });
  }
  return weekends;
}

function formatWeekendLabel(weekend) {
  const satLabel = weekend.saturday.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  const sunLabel = weekend.sunday.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  return `${satLabel} - ${sunLabel}`;
}

async function renderDashboardWeekends() {
  const el = document.getElementById('dash-weekends');
  try {
    const now = new Date();
    const weekends = getNextWeekends(now, 4);
    const lastSunday = weekends[weekends.length - 1].sunday;
    const daysNeeded = Math.ceil((lastSunday - now) / 86400000) + 1;

    const events = await CalendarAPI.listUpcomingEvents({ days: daysNeeded, maxResults: 100 });

    el.innerHTML = '';
    weekends.forEach((weekend) => {
      const rangeStart = new Date(weekend.saturday);
      rangeStart.setHours(0, 0, 0, 0);
      const rangeEnd = new Date(weekend.sunday);
      rangeEnd.setHours(0, 0, 0, 0);
      rangeEnd.setDate(rangeEnd.getDate() + 1);

      const weekendEvents = events.filter((ev) => eventOverlapsRange(ev, rangeStart, rangeEnd));

      const group = document.createElement('div');
      group.className = 'weekend-group';
      group.innerHTML = `<h4 class="weekend-group-title">${escapeHtml(formatWeekendLabel(weekend))}</h4>`;

      if (weekendEvents.length === 0) {
        group.innerHTML += '<p class="text-muted">Rien de prévu.</p>';
      } else {
        const daysWrap = document.createElement('div');
        renderEventDayGroups(daysWrap, weekendEvents);
        group.appendChild(daysWrap);
      }

      el.appendChild(group);
    });
  } catch (err) {
    console.error(err);
    el.innerHTML = '<p class="text-muted">Impossible de charger les événements des week-ends.</p>';
  }
}

async function renderDashboardTodayTasks() {
  const dailyEl = document.getElementById('dash-today-tasks');
  const weeklyEl = document.getElementById('dash-week-tasks');
  try {
    const now = new Date();
    const [menageRes, dueMedicaments, booksByUrgency] = await Promise.all([
      SheetsAPI.getRows(CONFIG.SHEETS.MENAGE_TACHES),
      ChatTab.getDueMedicaments(now),
      EnfantBibliothequeTab.getBooksByUrgency(now)
    ]);

    const visibleTasks = menageRes.rows.filter((t) => TaskReset.isVisible(t, now));
    const dailyTasks = visibleTasks.filter((t) => (t['Fréquence'] || '').trim().toLowerCase() === 'quotidien');
    const weeklyTasks = visibleTasks.filter((t) => (t['Fréquence'] || '').trim().toLowerCase() === 'hebdo');
    const ponctuelTasks = menageRes.rows.filter((t) =>
      (t['Fréquence'] || '').trim().toLowerCase() === 'ponctuel' &&
      (t['Statut'] || '').trim().toLowerCase() !== 'fait'
    );

    // Une tâche occasionnelle en retard remonte aussi dans "Tâches de la
    // semaine" (seuil orange) ou "Tâches du jour" (seuil rouge), en plus de
    // rester listée dans sa propre carte "Tâches occasionnelles" — la cocher
    // ici la marque faite comme n'importe quelle tâche Ménage, ce qui remet
    // son compteur de jours à 0 et la fait ressortir des deux listes.
    const occasionnelTasks = menageRes.rows.filter((t) => (t['Fréquence'] || '').trim().toLowerCase() === 'occasionnel');
    const orangeOccasionnel = occasionnelTasks.filter((t) => TaskReset.occasionnelSeverity(t, now) === 'orange');
    const redOccasionnel = occasionnelTasks.filter((t) => TaskReset.occasionnelSeverity(t, now) === 'red');

    const dailyItems = [
      ...dailyTasks.map((t) => ({ type: 'menage', task: t, label: t['Nom'] || '' })),
      ...ponctuelTasks.map((t) => ({ type: 'menage', task: t, label: t['Nom'] || '' })),
      ...redOccasionnel.map((t) => ({ type: 'menage', task: t, label: t['Nom'] || '' })),
      ...dueMedicaments.map((m) => ({ type: 'medicament', task: m, label: ChatTab.formatMedicamentLabel(m) })),
      ...booksByUrgency.due.map((b) => ({ type: 'bibliotheque', task: b, label: EnfantBibliothequeTab.formatBookLabel(b) }))
    ];
    const weeklyItems = [
      ...weeklyTasks.map((t) => ({ type: 'menage', task: t, label: t['Nom'] || '' })),
      ...orangeOccasionnel.map((t) => ({ type: 'menage', task: t, label: t['Nom'] || '' })),
      ...booksByUrgency.upcoming.map((b) => ({ type: 'bibliotheque', task: b, label: EnfantBibliothequeTab.formatBookLabel(b) }))
    ];

    renderDashboardTaskList(dailyEl, dailyItems, "Rien à faire aujourd'hui 🎉");
    renderDashboardTaskList(weeklyEl, weeklyItems, 'Rien à faire cette semaine 🎉');
  } catch (err) {
    console.error(err);
    dailyEl.innerHTML = '<p class="text-muted">Impossible de charger les tâches.</p>';
    weeklyEl.innerHTML = '<p class="text-muted">Impossible de charger les tâches.</p>';
  }
}

// Suivi de la charge partagée des tubes de vape : un bouton "Tube en charge"
// désactivé pendant l'heure qui suit le dernier branchement enregistré,
// même logique que le blocage du bouton "prochain médicament autorisé" du
// mode Enfant malade (voir js/tabs/enfant.js, computeMedStatus).
const VAPE_COOLDOWN_MS = 60 * 60 * 1000;

async function renderDashboardVapeCharge() {
  const el = document.getElementById('dash-vape-content');
  try {
    const { rows } = await SheetsAPI.getRows(CONFIG.SHEETS.VAPE_CHARGE);
    const last = rows.length > 0 ? rows[rows.length - 1] : null;
    renderVapeChargeState(el, last);
  } catch (err) {
    console.error(err);
    el.innerHTML = '<p class="text-muted">Impossible de charger le suivi du tube.</p>';
  }
}

function renderVapeChargeState(el, lastEntry) {
  const lastTime = lastEntry ? DateUtils.parseDate(lastEntry['Date_heure']) : null;
  const elapsedMs = lastTime ? Date.now() - lastTime.getTime() : null;
  const ok = elapsedMs === null || elapsedMs >= VAPE_COOLDOWN_MS;

  const lastLabel = lastTime
    ? `Dernier branchement il y a ${formatMinutesLabel(elapsedMs, Math.floor)}`
    : 'Aucun branchement enregistré';
  const remainingLabel = !ok
    ? `<p class="text-muted">Prochain branchement possible dans ${formatMinutesLabel(VAPE_COOLDOWN_MS - elapsedMs, Math.ceil)}</p>`
    : '';

  el.innerHTML = `
    <p>${escapeHtml(lastLabel)}</p>
    ${remainingLabel}
    <button type="button" class="btn" id="dash-vape-charge-btn" ${ok ? '' : 'disabled'}>Tube en charge</button>
  `;

  el.querySelector('#dash-vape-charge-btn').addEventListener('click', () => onVapeCharge(el));
}

// mins < 1 n'est affiché ni "0 minute" (pas assez précis) ni au pluriel par
// défaut — on force "moins d'une minute" / "1 minute" selon le sens (écoulé
// vs restant) via l'arrondi fourni par l'appelant (floor pour l'écoulé,
// ceil pour le restant, pour que "possible dans 0 minute" n'apparaisse
// jamais pendant que le bouton est encore grisé).
function formatMinutesLabel(ms, round) {
  const mins = Math.max(0, round(ms / 60000));
  if (mins === 0) return "moins d'une minute";
  return `${mins} minute${mins > 1 ? 's' : ''}`;
}

async function onVapeCharge(el) {
  const btn = el.querySelector('#dash-vape-charge-btn');
  if (btn) btn.disabled = true;
  try {
    const user = Auth.getUser();
    await SheetsAPI.appendRow(CONFIG.SHEETS.VAPE_CHARGE, {
      'Date_heure': new Date().toISOString(),
      'Branché_par': user ? (user.name || user.email) : ''
    });
    await renderDashboardVapeCharge();
  } catch (err) {
    console.error(err);
    alert("Impossible d'enregistrer ce branchement, réessaie.");
    if (btn) btn.disabled = false;
  }
}

// Applique le texte + la couleur d'alerte (orange/rouge selon les seuils
// Seuil_orange/Seuil_rouge propres à la tâche) sur le badge de décompte.
function setOccasionnelMeta(el, task) {
  el.textContent = TaskReset.daysSinceLabel(task);
  el.classList.remove('task-chip-meta--orange', 'task-chip-meta--red');
  const severity = TaskReset.occasionnelSeverity(task);
  if (severity) el.classList.add(`task-chip-meta--${severity}`);
}

async function renderDashboardOccasionnelTasks() {
  const el = document.getElementById('dash-occasionnel-tasks');
  try {
    const { rows } = await SheetsAPI.getRows(CONFIG.SHEETS.MENAGE_TACHES);
    const tasks = rows.filter((t) => (t['Fréquence'] || '').trim().toLowerCase() === 'occasionnel');

    if (tasks.length === 0) {
      el.innerHTML = '<p class="text-muted">Aucune tâche occasionnelle.</p>';
      return;
    }

    el.innerHTML = '';
    const chipsWrap = document.createElement('div');
    chipsWrap.className = 'task-chips';
    tasks.forEach((task) => chipsWrap.appendChild(renderOccasionnelChip(task)));
    el.appendChild(chipsWrap);
  } catch (err) {
    console.error(err);
    el.innerHTML = '<p class="text-muted">Impossible de charger les tâches occasionnelles.</p>';
  }
}

function renderOccasionnelChip(task) {
  const chip = document.createElement('button');
  chip.type = 'button';
  chip.className = 'task-chip accent-menage';
  chip.innerHTML = `
    <span class="task-chip-check" aria-hidden="true"></span>
    <span class="task-chip-body">
      <span class="task-chip-name"><span class="task-chip-icon">${Icons.svg('menage')}</span>${escapeHtml(task['Nom'] || '')}</span>
      <span class="task-chip-meta"></span>
    </span>
  `;
  setOccasionnelMeta(chip.querySelector('.task-chip-meta'), task);
  chip.addEventListener('click', () => onOccasionnelTaskDone(chip, task));
  return chip;
}

// Contrairement aux tâches quotidien/hebdo, une tâche occasionnelle ne
// disparaît jamais de la liste : on remet juste son compteur de jours à 0.
async function onOccasionnelTaskDone(chip, task) {
  if (chip.classList.contains('task-chip--busy')) return;
  chip.classList.add('task-chip--busy', 'task-chip--done');
  Confetti.burst();

  try {
    const updated = { ...task, ...TaskReset.markDoneFields() };
    await SheetsAPI.updateRow(CONFIG.SHEETS.MENAGE_TACHES, task._rowIndex, updated);
    Object.assign(task, updated);

    setOccasionnelMeta(chip.querySelector('.task-chip-meta'), task);
    chip.classList.remove('task-chip--busy');
    setTimeout(() => chip.classList.remove('task-chip--done'), 700);

    // Si cette tâche était remontée dans "Tâches du jour"/"de la semaine"
    // (seuil orange/rouge atteint), la cocher ici doit aussi l'en faire
    // disparaître immédiatement plutôt qu'attendre un rechargement complet.
    renderDashboardTodayTasks();
  } catch (err) {
    console.error(err);
    chip.classList.remove('task-chip--busy', 'task-chip--done');
    alert("Impossible d'enregistrer cette tâche, réessaie.");
  }
}

function renderDashboardTaskList(el, items, emptyText) {
  if (items.length === 0) {
    el.innerHTML = `<p class="text-muted">${emptyText}</p>`;
    return;
  }

  el.innerHTML = '';
  const chipsWrap = document.createElement('div');
  chipsWrap.className = 'task-chips';
  items.forEach((item) => chipsWrap.appendChild(renderDashboardTaskChip(item, emptyText)));
  el.appendChild(chipsWrap);
}

const DASHBOARD_TASK_DOMAIN_BY_TYPE = { medicament: 'chat', bibliotheque: 'enfant' };
const DASHBOARD_TASK_ICON_BY_TYPE = { bibliotheque: 'livre' };

function renderDashboardTaskChip(item, emptyText) {
  const domain = DASHBOARD_TASK_DOMAIN_BY_TYPE[item.type] || 'menage';
  const iconKey = DASHBOARD_TASK_ICON_BY_TYPE[item.type] || domain;
  const chip = document.createElement('button');
  chip.type = 'button';
  chip.className = `task-chip accent-${domain}`;
  chip.innerHTML = `
    <span class="task-chip-check" aria-hidden="true"></span>
    <span class="task-chip-body">
      <span class="task-chip-name"><span class="task-chip-icon">${Icons.svg(iconKey)}</span>${escapeHtml(item.label)}</span>
    </span>
  `;
  chip.addEventListener('click', () => onDashboardTaskDone(chip, item, emptyText));
  return chip;
}

async function onDashboardTaskDone(chip, item, emptyText) {
  if (chip.classList.contains('task-chip--busy')) return;
  chip.classList.add('task-chip--busy', 'task-chip--done');
  Confetti.burst();

  try {
    if (item.type === 'menage') {
      const updated = { ...item.task, ...TaskReset.markDoneFields() };
      await SheetsAPI.updateRow(CONFIG.SHEETS.MENAGE_TACHES, item.task._rowIndex, updated);
      Object.assign(item.task, updated);

      // Une tâche occasionnelle remontée ici par seuil orange/rouge doit
      // aussi voir son badge se réinitialiser dans sa carte d'origine.
      if ((item.task['Fréquence'] || '').trim().toLowerCase() === 'occasionnel') {
        renderDashboardOccasionnelTasks();
      }
    } else if (item.type === 'medicament') {
      await ChatTab.markMedicamentDone(item.task);
    } else if (item.type === 'bibliotheque') {
      await EnfantBibliothequeTab.markBookReturned(item.task);
    }

    setTimeout(() => {
      chip.classList.add('task-chip--exit');
      setTimeout(() => {
        const wrap = chip.closest('.task-chips');
        chip.remove();
        if (wrap && wrap.querySelectorAll('.task-chip').length === 0) {
          wrap.parentElement.innerHTML = `<p class="text-muted">${emptyText}</p>`;
          celebrateListCleared();
        }
      }, 300);
    }, 500);
  } catch (err) {
    console.error(err);
    chip.classList.remove('task-chip--busy', 'task-chip--done');
    alert("Impossible d'enregistrer cette tâche, réessaie.");
  }
}

// Petit gif de célébration affiché quand on coche la dernière tâche restante
// d'une des cartes "Tâches du jour"/"Tâches de la semaine" (pas à l'ouverture
// de la page, seulement au moment où la liste vient de se vider).
function celebrateListCleared() {
  const overlay = document.createElement('div');
  overlay.className = 'celebrate-overlay';
  overlay.innerHTML = `<img src="icons/funny-celebrate-40.gif" alt="Bravo, tout est fait !" />`;
  document.body.appendChild(overlay);

  setTimeout(() => {
    overlay.classList.add('celebrate-overlay--exit');
    setTimeout(() => overlay.remove(), 400);
  }, 2200);
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = String(str);
  return div.innerHTML;
}

// Utilisé pour les valeurs insérées dans un attribut (href) — escapeHtml
// seul ne protège pas les guillemets hors contexte texte.
function escapeAttr(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// Même logique que repas.js: plat cliquable si une URL_recette valide
// (http/https) est renseignée, sinon texte simple.
function platHtml(r) {
  const plat = escapeHtml(r['Plat'] || '');
  const url = (r['URL_recette'] || '').trim();
  if (!url || !/^https?:\/\//i.test(url)) return plat;
  return `<a href="${escapeAttr(url)}" target="_blank" rel="noopener noreferrer">${plat}</a>`;
}

async function renderDashboardCompteurs() {
  const card = document.getElementById('dash-compteurs-card');
  const el = document.getElementById('dash-compteurs-list');
  try {
    await CompteursTab.renderDashboardCard(card, el);
  } catch (err) {
    console.error(err);
    card.hidden = false;
    el.innerHTML = '<p class="text-muted">Impossible de charger les compteurs.</p>';
  }
}

async function renderDashboardVehicule() {
  const card = document.getElementById('dash-vehicule-card');
  const el = document.getElementById('dash-vehicule-list');
  try {
    await VehiculeTab.renderDashboardCard(card, el);
  } catch (err) {
    console.error(err);
    card.hidden = false;
    el.innerHTML = '<p class="text-muted">Impossible de charger l\'entretien du véhicule.</p>';
  }
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    // updateViaCache: 'none' — sans ça, service-worker.js lui-même hérite du
    // Cache-Control: max-age=600 de GitHub Pages, et le navigateur peut
    // mettre jusqu'à 10 min à remarquer qu'une nouvelle version existe.
    navigator.serviceWorker.register('service-worker.js', { updateViaCache: 'none' }).catch((err) => {
      console.error('Échec enregistrement du service worker :', err);
    });
  }
}
