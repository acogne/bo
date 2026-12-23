// Onglet Enfant : agrège 6 onglets Sheet (garde, événements, absences nounou,
// affaires/tailles, suivi santé). Contrairement à Ménage/Courses, la plupart
// des sections ici sont informatives (pas de "coché = disparaît") ; seule la
// section Affaires utilise le pattern chip cliquable, pour basculer
// À_racheter Oui/Non.

(function registerEnfantTab() {
  const SHEET_EVENEMENTS = CONFIG.SHEETS.ENFANT_EVENEMENTS;
  const SHEET_GARDE_HEBDO = CONFIG.SHEETS.ENFANT_GARDE_HEBDO;
  const SHEET_GARDE_ROTATION = CONFIG.SHEETS.ENFANT_GARDE_ROTATION;
  const SHEET_NOUNOU_ABSENCES = CONFIG.SHEETS.ENFANT_NOUNOU_ABSENCES;
  const SHEET_INFOS = CONFIG.SHEETS.ENFANT_INFOS;
  const SHEET_SUIVI_MALADIE = CONFIG.SHEETS.ENFANT_SUIVI_MALADIE;
  const SHEET_MALADIE_EPISODES = CONFIG.SHEETS.ENFANT_MALADIE_EPISODES;
  const SHEET_PROFIL = CONFIG.SHEETS.ENFANT_PROFIL;

  const JSPDF_URL = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';
  const CHARTJS_URL = 'https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js';

  // Règles du docteur pour l'alternance Dafalgan/Algifor : 3h minimum entre
  // deux prises quelconques (ce qui permet d'alterner toutes les 3h), 6h
  // minimum entre deux prises du MÊME médicament. Les deux combinées donnent
  // le bon résultat même si l'alternance n'est pas parfaitement respectée.
  const ALTERNANCE_MS = 3 * 3600 * 1000;
  const MEME_MED_MS = 6 * 3600 * 1000;

  async function render(container) {
    container.innerHTML = `
      <section class="tab-header accent-enfant">
        <h2>Enfant</h2>
        <p class="week-info" id="enfant-garde-week-info">Chargement de la garde…</p>
        <p class="week-info" id="enfant-garde-week-next"></p>
      </section>

      <section class="card">
        <h3>Planning type de la semaine</h3>
        <div id="enfant-garde-hebdo" class="schedule-table">
          <p class="text-muted">Chargement…</p>
        </div>
      </section>

      <section class="card">
        <h3>Absences nounou</h3>
        <div id="enfant-absences-list">
          <p class="text-muted">Chargement…</p>
        </div>
      </section>
      <form id="enfant-absence-add-form" class="quick-add-form">
        <input type="date" id="enfant-absence-debut" required />
        <input type="date" id="enfant-absence-fin" required />
        <input type="text" id="enfant-absence-motif" placeholder="Motif (ex. congés, maladie)" />
        <input type="text" id="enfant-absence-notes" placeholder="Notes (optionnel)" />
        <button type="submit" class="btn">Ajouter une absence</button>
      </form>

      <section class="card">
        <h3>Prochains événements</h3>
        <div id="enfant-evenements-list">
          <p class="text-muted">Chargement…</p>
        </div>
      </section>
      <form id="enfant-evenement-add-form" class="quick-add-form">
        <input type="date" id="enfant-evt-date" required />
        <input type="time" id="enfant-evt-heure" />
        <select id="enfant-evt-type">
          <option value="RDV médecin">RDV médecin</option>
          <option value="École">École</option>
          <option value="Anniversaire">Anniversaire</option>
          <option value="Activité">Activité</option>
          <option value="Vacances">Vacances</option>
          <option value="Autre">Autre</option>
        </select>
        <input type="text" id="enfant-evt-description" placeholder="Description" required />
        <input type="text" id="enfant-evt-lieu" placeholder="Lieu (optionnel)" />
        <label class="checkbox-label">
          <input type="checkbox" id="enfant-evt-rappel" /> Ajouter un rappel agenda
        </label>
        <button type="submit" class="btn">Ajouter un événement</button>
      </form>

      <section id="enfant-affaires-section" class="task-list">
        <h3 class="section-title">Affaires enfant</h3>
        <div id="enfant-affaires-list">
          <p class="text-muted">Chargement…</p>
        </div>
      </section>
      <form id="enfant-affaire-add-form" class="quick-add-form">
        <input type="text" id="enfant-affaire-categorie" placeholder="Catégorie (ex. Vêtements, Chaussures)" required />
        <input type="text" id="enfant-affaire-element" placeholder="Élément (ex. Pantalon hiver)" required />
        <input type="text" id="enfant-affaire-taille" placeholder="Taille actuelle" />
        <input type="text" id="enfant-affaire-notes" placeholder="Notes (optionnel)" />
        <button type="submit" class="btn">Ajouter une affaire</button>
      </form>

      <section id="enfant-suivi-section" class="card">
        <h3>Suivi santé</h3>
        <div id="enfant-suivi-content">
          <p class="text-muted">Chargement…</p>
        </div>
      </section>
    `;

    container.querySelector('#enfant-absence-add-form').addEventListener('submit', (e) => onAddAbsence(e, container));
    container.querySelector('#enfant-evenement-add-form').addEventListener('submit', (e) => onAddEvenement(e, container));
    container.querySelector('#enfant-affaire-add-form').addEventListener('submit', (e) => onAddAffaire(e, container));

    await Promise.all([
      renderGardeWeekInfo(container),
      renderGardeHebdo(container),
      renderAbsences(container),
      renderEvenements(container),
      renderAffaires(container),
      renderSuivi(container)
    ]);
  }

  // ---------- Garde : rotation de la semaine ----------

  async function renderGardeWeekInfo(container) {
    const el = container.querySelector('#enfant-garde-week-info');
    const nextEl = container.querySelector('#enfant-garde-week-next');
    try {
      const { rows } = await SheetsAPI.getRows(SHEET_GARDE_ROTATION);
      const now = new Date();
      const currentWeek = DateUtils.isoWeekNumber(now);
      const nextWeek = DateUtils.isoWeekNumber(new Date(now.getTime() + 7 * 86400000));
      const row = rows.find((r) => DateUtils.parseWeekNumber(r['Semaine']) === currentWeek);
      const nextRow = rows.find((r) => DateUtils.parseWeekNumber(r['Semaine']) === nextWeek);

      if (!row) {
        el.textContent = 'Aucune rotation définie pour cette semaine.';
      } else {
        el.innerHTML = `Cette semaine : <strong>${escapeHtml(row['Lieu_alternant'] || '?')}</strong>`;
      }

      if (!nextRow) {
        nextEl.textContent = 'Semaine prochaine : aucune rotation définie.';
      } else {
        nextEl.innerHTML = `Semaine prochaine : <strong>${escapeHtml(nextRow['Lieu_alternant'] || '?')}</strong>`;
      }
    } catch (err) {
      console.error(err);
      el.textContent = 'Impossible de charger la rotation.';
    }
  }

  // ---------- Garde : planning type (Matin / Après-midi par jour) ----------

  async function renderGardeHebdo(container) {
    const el = container.querySelector('#enfant-garde-hebdo');
    try {
      const { rows } = await SheetsAPI.getRows(SHEET_GARDE_HEBDO);

      if (rows.length === 0) {
        el.innerHTML = '<p class="text-muted">Aucun planning défini.</p>';
        return;
      }

      el.innerHTML = '';
      rows.forEach((row) => {
        const line = document.createElement('div');
        line.className = 'schedule-row';
        line.innerHTML = `
          <span class="schedule-day">${escapeHtml(row['Jour'] || '')}</span>
          <span class="schedule-detail">${escapeHtml(row['Matin'] || '?')} · ${escapeHtml(row['Après-midi_type'] || '?')}</span>
        `;
        el.appendChild(line);
      });
    } catch (err) {
      console.error(err);
      el.innerHTML = '<p class="text-muted">Impossible de charger le planning.</p>';
    }
  }

  // ---------- Absences nounou ----------

  async function renderAbsences(container) {
    const el = container.querySelector('#enfant-absences-list');
    try {
      const { rows } = await SheetsAPI.getRows(SHEET_NOUNOU_ABSENCES);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const upcoming = rows
        .filter((a) => {
          const fin = parseFrDate(a['Date_fin']);
          return !fin || fin >= today;
        })
        .sort((a, b) => {
          const da = parseFrDate(a['Date_début']);
          const db = parseFrDate(b['Date_début']);
          if (!da) return 1;
          if (!db) return -1;
          return da - db;
        });

      if (upcoming.length === 0) {
        el.innerHTML = '<p class="text-muted">Aucune absence prévue 🎉</p>';
        return;
      }

      el.innerHTML = '';
      const wrap = document.createElement('div');
      wrap.className = 'info-rows';
      upcoming.forEach((a) => {
        const row = document.createElement('div');
        row.className = 'info-row accent-enfant';
        const metaParts = [];
        if (a['Motif']) metaParts.push(a['Motif']);
        if (a['Notes']) metaParts.push(a['Notes']);
        row.innerHTML = `
          <div class="info-row-title">${escapeHtml(formatDateRange(a['Date_début'], a['Date_fin']))}</div>
          <div class="info-row-meta">${escapeHtml(metaParts.join(' · '))}</div>
        `;
        wrap.appendChild(row);
      });
      el.appendChild(wrap);
    } catch (err) {
      console.error(err);
      el.innerHTML = '<p class="text-muted">Impossible de charger les absences.</p>';
    }
  }

  async function onAddAbsence(e, container) {
    e.preventDefault();
    const debutInput = container.querySelector('#enfant-absence-debut');
    const finInput = container.querySelector('#enfant-absence-fin');
    const motifInput = container.querySelector('#enfant-absence-motif');
    const notesInput = container.querySelector('#enfant-absence-notes');

    const debut = debutInput.value;
    const fin = finInput.value;
    if (!debut || !fin) return;

    const submitBtn = e.target.querySelector('button[type="submit"]');
    submitBtn.disabled = true;

    try {
      const id = await nextId(SHEET_NOUNOU_ABSENCES);
      await SheetsAPI.appendRow(SHEET_NOUNOU_ABSENCES, {
        'ID': id,
        'Date_début': isoInputToFr(debut),
        'Date_fin': isoInputToFr(fin),
        'Motif': motifInput.value.trim(),
        'Notes': notesInput.value.trim()
      });

      debutInput.value = '';
      finInput.value = '';
      motifInput.value = '';
      notesInput.value = '';

      await renderAbsences(container);
    } catch (err) {
      console.error(err);
      alert("Impossible d'ajouter cette absence, réessaie.");
    } finally {
      submitBtn.disabled = false;
    }
  }

  // ---------- Événements ----------

  async function renderEvenements(container) {
    const el = container.querySelector('#enfant-evenements-list');
    try {
      const { rows } = await SheetsAPI.getRows(SHEET_EVENEMENTS);
      const today = DateUtils.toISODate();
      const upcoming = rows
        .filter((ev) => (ev['Date'] || '') >= today)
        .sort((a, b) => {
          const da = `${a['Date'] || ''} ${a['Heure'] || ''}`;
          const db = `${b['Date'] || ''} ${b['Heure'] || ''}`;
          return da.localeCompare(db);
        });

      if (upcoming.length === 0) {
        el.innerHTML = '<p class="text-muted">Aucun événement à venir.</p>';
        return;
      }

      el.innerHTML = '';
      const wrap = document.createElement('div');
      wrap.className = 'info-rows';
      upcoming.forEach((ev) => {
        const row = document.createElement('div');
        row.className = 'info-row accent-enfant';
        const metaParts = [ev['Type']];
        if (ev['Lieu']) metaParts.push(ev['Lieu']);
        const when = [formatDate(ev['Date']), ev['Heure']].filter(Boolean).join(' · ');
        row.innerHTML = `
          <div class="info-row-title">${escapeHtml(ev['Description'] || '')}</div>
          <div class="info-row-meta">${escapeHtml(when)} · ${escapeHtml(metaParts.filter(Boolean).join(' · '))}</div>
        `;
        wrap.appendChild(row);
      });
      el.appendChild(wrap);
    } catch (err) {
      console.error(err);
      el.innerHTML = '<p class="text-muted">Impossible de charger les événements.</p>';
    }
  }

  async function onAddEvenement(e, container) {
    e.preventDefault();
    const dateInput = container.querySelector('#enfant-evt-date');
    const heureInput = container.querySelector('#enfant-evt-heure');
    const typeSelect = container.querySelector('#enfant-evt-type');
    const descInput = container.querySelector('#enfant-evt-description');
    const lieuInput = container.querySelector('#enfant-evt-lieu');
    const rappelInput = container.querySelector('#enfant-evt-rappel');

    const date = dateInput.value;
    const description = descInput.value.trim();
    if (!date || !description) return;

    const submitBtn = e.target.querySelector('button[type="submit"]');
    submitBtn.disabled = true;

    try {
      const id = await nextId(SHEET_EVENEMENTS);
      await SheetsAPI.appendRow(SHEET_EVENEMENTS, {
        'ID': id,
        'Date': date,
        'Heure': heureInput.value,
        'Type': typeSelect.value,
        'Description': description,
        'Lieu': lieuInput.value.trim(),
        'Rappel_agenda': rappelInput.checked ? 'Oui' : 'Non'
      });

      if (rappelInput.checked) {
        try {
          await CalendarAPI.createEvent({
            summary: `Enfant : ${description}`,
            description: [typeSelect.value, lieuInput.value.trim()].filter(Boolean).join(' · '),
            date,
            time: heureInput.value
          });
        } catch (calErr) {
          console.error(calErr);
          alert("Événement enregistré, mais impossible de créer le rappel dans l'agenda.");
        }
      }

      dateInput.value = '';
      heureInput.value = '';
      typeSelect.value = 'RDV médecin';
      descInput.value = '';
      lieuInput.value = '';
      rappelInput.checked = false;

      await renderEvenements(container);
    } catch (err) {
      console.error(err);
      alert("Impossible d'ajouter cet événement, réessaie.");
    } finally {
      submitBtn.disabled = false;
    }
  }

  // ---------- Affaires enfant (tailles / à racheter) ----------

  function isARacheter(item) {
    return (item['À_racheter'] || '').trim().toLowerCase() === 'oui';
  }

  async function renderAffaires(container) {
    const el = container.querySelector('#enfant-affaires-list');
    try {
      const { rows } = await SheetsAPI.getRows(SHEET_INFOS);

      if (rows.length === 0) {
        el.innerHTML = '<p class="text-muted">Aucune affaire enregistrée.</p>';
        return;
      }

      const byCategorie = new Map();
      rows.forEach((item) => {
        const cat = item['Catégorie'] || 'Autre';
        if (!byCategorie.has(cat)) byCategorie.set(cat, []);
        byCategorie.get(cat).push(item);
      });

      el.innerHTML = '';
      byCategorie.forEach((items, categorie) => {
        const group = document.createElement('div');
        group.className = 'task-group';
        group.innerHTML = `<h4 class="task-group-title">${escapeHtml(categorie)}</h4>`;

        const chipsWrap = document.createElement('div');
        chipsWrap.className = 'task-chips';
        items.forEach((item) => chipsWrap.appendChild(renderAffaireChip(item)));

        group.appendChild(chipsWrap);
        el.appendChild(group);
      });
    } catch (err) {
      console.error(err);
      el.innerHTML = '<p class="text-muted">Impossible de charger les affaires.</p>';
    }
  }

  function renderAffaireChip(item) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'task-chip accent-enfant';
    chip.dataset.rowIndex = item._rowIndex;
    if (isARacheter(item)) chip.classList.add('task-chip--done');

    fillAffaireChip(chip, item);

    chip.addEventListener('click', () => onToggleAffaire(chip, item));
    return chip;
  }

  function fillAffaireChip(chip, item) {
    const metaParts = [];
    if (item['Taille_actuelle']) metaParts.push(`Taille ${item['Taille_actuelle']}`);
    metaParts.push(isARacheter(item) ? 'À racheter' : 'OK');
    if (item['Notes']) metaParts.push(item['Notes']);

    chip.innerHTML = `
      <span class="task-chip-check" aria-hidden="true"></span>
      <span class="task-chip-body">
        <span class="task-chip-name"><span class="task-chip-icon">${Icons.svg('enfant')}</span>${escapeHtml(item['Élément'] || '')}</span>
        <span class="task-chip-meta">${escapeHtml(metaParts.join(' · '))}</span>
      </span>
    `;
  }

  async function onToggleAffaire(chip, item) {
    if (chip.classList.contains('task-chip--busy')) return;
    chip.classList.add('task-chip--busy');

    const nextValue = isARacheter(item) ? 'Non' : 'Oui';
    const updated = { ...item, 'À_racheter': nextValue };

    try {
      await SheetsAPI.updateRow(SHEET_INFOS, item._rowIndex, updated);
      Object.assign(item, updated);
      chip.classList.toggle('task-chip--done', isARacheter(item));
      fillAffaireChip(chip, item);
    } catch (err) {
      console.error(err);
      alert("Impossible d'enregistrer cette affaire, réessaie.");
    } finally {
      chip.classList.remove('task-chip--busy');
    }
  }

  async function onAddAffaire(e, container) {
    e.preventDefault();
    const categorieInput = container.querySelector('#enfant-affaire-categorie');
    const elementInput = container.querySelector('#enfant-affaire-element');
    const tailleInput = container.querySelector('#enfant-affaire-taille');
    const notesInput = container.querySelector('#enfant-affaire-notes');

    const categorie = categorieInput.value.trim();
    const element = elementInput.value.trim();
    if (!categorie || !element) return;

    const submitBtn = e.target.querySelector('button[type="submit"]');
    submitBtn.disabled = true;

    try {
      const id = await nextId(SHEET_INFOS);
      await SheetsAPI.appendRow(SHEET_INFOS, {
        'ID': id,
        'Catégorie': categorie,
        'Élément': element,
        'Taille_actuelle': tailleInput.value.trim(),
        'À_racheter': 'Non',
        'Notes': notesInput.value.trim()
      });

      categorieInput.value = '';
      elementInput.value = '';
      tailleInput.value = '';
      notesInput.value = '';

      await renderAffaires(container);
    } catch (err) {
      console.error(err);
      alert("Impossible d'ajouter cette affaire, réessaie.");
    } finally {
      submitBtn.disabled = false;
    }
  }

  // ---------- Suivi santé (dossier maladie) ----------
  // Un seul dossier ouvert à la fois (Enfant_Maladie_Episodes.Statut = 'Ouvert').
  // Toutes les entrées de suivi (Enfant_Suivi_Maladie) sont rattachées au
  // dossier via Episode_ID et s'affichent dans une timeline unique.

  async function getOpenEpisode() {
    const { rows } = await SheetsAPI.getRows(SHEET_MALADIE_EPISODES);
    return rows.find((r) => (r['Statut'] || '').trim().toLowerCase() === 'ouvert') || null;
  }

  async function renderSuivi(container) {
    const el = container.querySelector('#enfant-suivi-content');
    try {
      const episode = await getOpenEpisode();

      // Un dossier ouvert doit sauter aux yeux : la section remonte tout en
      // haut de l'onglet (juste sous le titre) tant qu'il reste ouvert. Sans
      // dossier, elle garde sa place naturelle en bas du template.
      const suiviSection = container.querySelector('#enfant-suivi-section');
      const header = container.querySelector('.tab-header');
      if (episode && suiviSection && header) {
        header.after(suiviSection);
      }

      if (!episode) {
        el.innerHTML = `
          <p class="text-muted">Aucun dossier en cours.</p>
          <button type="button" class="btn" id="enfant-suivi-open-btn">🤒 L'enfant est malade</button>
        `;
        el.querySelector('#enfant-suivi-open-btn').addEventListener('click', () => onOpenDossier(container));
        return;
      }

      warmShareDeps();

      const { rows: allEntries } = await SheetsAPI.getRows(SHEET_SUIVI_MALADIE);
      const entries = allEntries.filter((e) => String(e['Episode_ID']) === String(episode['ID']));
      const sorted = [...entries].sort((a, b) => (b['Date_heure'] || '').localeCompare(a['Date_heure'] || ''));

      const now = new Date();
      const dafalgan = computeMedStatus(entries, 'Dafalgan', now);
      const algifor = computeMedStatus(entries, 'Algifor', now);

      el.innerHTML = `
        <p class="week-info">Dossier ouvert le ${escapeHtml(formatDateTime(episode['Date_ouverture']))}</p>

        <div class="suivi-meds">
          ${renderMedButton('Dafalgan', dafalgan)}
          ${renderMedButton('Algifor', algifor)}
        </div>

        <form id="enfant-suivi-temp-form" class="quick-add-form">
          <input type="text" inputmode="decimal" id="enfant-suivi-temp-valeur" placeholder="Température (ex. 38.5)" required />
          <button type="submit" class="btn">Ajouter une température</button>
        </form>

        <form id="enfant-suivi-obs-form" class="quick-add-form">
          <input type="text" id="enfant-suivi-obs-valeur" placeholder="Observation (ex. régurgite, refuse de manger…)" required />
          <select id="enfant-suivi-obs-categorie">
            ${OBSERVATION_CATEGORIES.map((c) => `<option value="${c}">${c}</option>`).join('')}
          </select>
          <button type="submit" class="btn">Ajouter une observation</button>
        </form>

        <div class="info-rows" id="enfant-suivi-timeline"></div>

        <div class="suivi-actions">
          <button type="button" class="btn-secondary" id="enfant-suivi-share-btn"><span class="inline-icon">${Icons.svg('partager')}</span>Partager le dossier (PDF)</button>
          <button type="button" class="btn-secondary" id="enfant-suivi-close-btn">Clôturer ce dossier</button>
        </div>
      `;

      const timelineEl = el.querySelector('#enfant-suivi-timeline');
      if (sorted.length === 0) {
        timelineEl.innerHTML = '<p class="text-muted">Aucun relevé pour ce dossier.</p>';
      } else {
        sorted.forEach((entry) => {
          const row = document.createElement('div');
          row.className = 'info-row accent-enfant';
          const metaParts = [formatDateTime(entry['Date_heure'])];
          if (entry['Saisi_par']) metaParts.push(entry['Saisi_par']);
          row.innerHTML = `
            <div class="info-row-title">${escapeHtml(suiviEntryLabel(entry))}</div>
            <div class="info-row-meta">${escapeHtml(metaParts.join(' · '))}</div>
          `;
          timelineEl.appendChild(row);
        });
      }

      el.querySelectorAll('.suivi-med-btn').forEach((btn) => {
        btn.addEventListener('click', () => onGiveMedicament(container, episode, btn.dataset.med));
      });
      el.querySelector('#enfant-suivi-temp-form').addEventListener('submit', (e) => onAddTemp(e, container, episode));
      el.querySelector('#enfant-suivi-obs-form').addEventListener('submit', (e) => onAddObs(e, container, episode));
      el.querySelector('#enfant-suivi-share-btn').addEventListener('click', () => onShareDossier(container, episode, entries));
      el.querySelector('#enfant-suivi-close-btn').addEventListener('click', () => onCloseDossier(container, episode));
    } catch (err) {
      console.error(err);
      el.innerHTML = '<p class="text-muted">Impossible de charger le suivi santé.</p>';
    }
  }

  function suiviEntryLabel(entry) {
    const type = entry['Type'];
    const valeur = entry['Valeur'] || '';
    if (type === 'Observation') return valeur;
    if (type === 'Médicament') return `${valeur} donné`;
    return `${type} — ${valeur}`;
  }

  function computeMedStatus(entries, med, now) {
    const doses = entries
      .filter((e) => e['Type'] === 'Médicament')
      .map((e) => ({ med: e['Valeur'], time: DateUtils.parseDate(e['Date_heure']) }))
      .filter((d) => d.time)
      .sort((a, b) => b.time - a.time);

    const lastAny = doses[0];
    const lastSame = doses.find((d) => d.med === med);

    let nextAllowedMs = 0;
    if (lastAny) nextAllowedMs = Math.max(nextAllowedMs, lastAny.time.getTime() + ALTERNANCE_MS);
    if (lastSame) nextAllowedMs = Math.max(nextAllowedMs, lastSame.time.getTime() + MEME_MED_MS);

    const nextAllowed = new Date(nextAllowedMs);
    return { ok: now.getTime() >= nextAllowedMs, nextAllowed };
  }

  function renderMedButton(med, status) {
    if (status.ok) {
      return `<button type="button" class="btn suivi-med-btn" data-med="${med}">Donner ${med}</button>`;
    }
    return `<button type="button" class="btn suivi-med-btn" data-med="${med}" disabled>${escapeHtml(med)} — possible ${escapeHtml(formatCountdown(status.nextAllowed))}</button>`;
  }

  function formatCountdown(nextAllowed) {
    const diffMs = nextAllowed.getTime() - Date.now();
    if (diffMs <= 0) return 'maintenant';
    const totalMin = Math.ceil(diffMs / 60000);
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    const remaining = h > 0 ? `${h}h${String(m).padStart(2, '0')}` : `${m}min`;
    const timeLabel = nextAllowed.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    return `dans ${remaining} (${timeLabel})`;
  }

  async function addSuiviEntry(episode, type, valeur, categorie) {
    const id = await nextId(SHEET_SUIVI_MALADIE);
    const user = Auth.getUser();
    const rowObject = {
      'ID': id,
      'Date_heure': new Date().toISOString(),
      'Type': type,
      'Valeur': valeur,
      'Saisi_par': user ? (user.name || user.email) : '',
      'Episode_ID': episode['ID']
    };

    // SheetsAPI.appendRow ne retient, pour chaque clé de rowObject, que
    // celles qui correspondent MOT POUR MOT à un en-tête réel du Sheet —
    // écrire sous une orthographe devinée (ex. "Categorie" vs "Catégorie")
    // ne suffit pas si la colonne réelle diffère encore (accent, casse,
    // espace). On résout donc l'en-tête RÉEL de la colonne catégorie en le
    // cherchant dans les en-têtes effectifs du Sheet (normalisés), et on
    // écrit sous CE nom exact pour garantir la correspondance.
    if (categorie !== undefined) {
      const { headers } = await SheetsAPI.getRows(SHEET_SUIVI_MALADIE);
      const categorieHeader = headers.find((h) => normalizeCategoryKey(h) === 'categorie');
      // TEMPORAIRE (diagnostic) — à retirer une fois confirmé que la
      // catégorie est bien écrite dans la bonne colonne du Sheet.
      console.log('[DEBUG Categorie écriture]', { categorie, headers, categorieHeaderTrouve: categorieHeader });
      if (categorieHeader) rowObject[categorieHeader] = categorie;
    }

    await SheetsAPI.appendRow(SHEET_SUIVI_MALADIE, rowObject);
  }

  async function onOpenDossier(container) {
    const btn = container.querySelector('#enfant-suivi-open-btn');
    if (btn) btn.disabled = true;
    try {
      const id = await nextId(SHEET_MALADIE_EPISODES);
      const user = Auth.getUser();
      await SheetsAPI.appendRow(SHEET_MALADIE_EPISODES, {
        'ID': id,
        'Date_ouverture': new Date().toISOString(),
        'Date_fermeture': '',
        'Statut': 'Ouvert',
        'Saisi_par': user ? (user.name || user.email) : ''
      });
      await renderSuivi(container);
      refreshMaladieShortcut();
    } catch (err) {
      console.error(err);
      alert("Impossible d'ouvrir le dossier, réessaie.");
      if (btn) btn.disabled = false;
    }
  }

  async function onCloseDossier(container, episode) {
    if (!confirm('Clôturer ce dossier maladie ?')) return;
    const btn = container.querySelector('#enfant-suivi-close-btn');
    if (btn) btn.disabled = true;
    try {
      await SheetsAPI.updateRow(SHEET_MALADIE_EPISODES, episode._rowIndex, {
        ...episode,
        'Date_fermeture': new Date().toISOString(),
        'Statut': 'Fermé'
      });
      await renderSuivi(container);
      refreshMaladieShortcut();
    } catch (err) {
      console.error(err);
      alert('Impossible de clôturer le dossier, réessaie.');
      if (btn) btn.disabled = false;
    }
  }

  async function onGiveMedicament(container, episode, med) {
    const btn = container.querySelector(`.suivi-med-btn[data-med="${med}"]`);
    if (btn) btn.disabled = true;
    try {
      await addSuiviEntry(episode, 'Médicament', med);
      await renderSuivi(container);
    } catch (err) {
      console.error(err);
      alert("Impossible d'enregistrer cette prise, réessaie.");
      if (btn) btn.disabled = false;
    }
  }

  async function onAddTemp(e, container, episode) {
    e.preventDefault();
    const input = container.querySelector('#enfant-suivi-temp-valeur');
    const valeur = input.value.trim();
    if (!valeur) return;

    const submitBtn = e.target.querySelector('button[type="submit"]');
    submitBtn.disabled = true;

    try {
      await addSuiviEntry(episode, 'Température', valeur);
      await renderSuivi(container);
    } catch (err) {
      console.error(err);
      alert("Impossible d'ajouter cette température, réessaie.");
    } finally {
      submitBtn.disabled = false;
    }
  }

  async function onAddObs(e, container, episode) {
    e.preventDefault();
    const input = container.querySelector('#enfant-suivi-obs-valeur');
    const categorieSelect = container.querySelector('#enfant-suivi-obs-categorie');
    const valeur = input.value.trim();
    if (!valeur) return;

    const submitBtn = e.target.querySelector('button[type="submit"]');
    submitBtn.disabled = true;

    try {
      await addSuiviEntry(episode, 'Observation', valeur, categorieSelect.value);
      await renderSuivi(container);
    } catch (err) {
      console.error(err);
      alert("Impossible d'ajouter cette observation, réessaie.");
    } finally {
      submitBtn.disabled = false;
    }
  }

  // ---------- Partage du dossier en PDF ----------
  // Génère un PDF (jsPDF, chargé à la demande depuis un CDN — pas de build
  // step dans ce projet) résumant tout le dossier, du plus ancien au plus
  // récent, et ouvre l'écran de partage natif (Gmail/Drive/WhatsApp sur iOS)
  // via l'API Web Share. Les infos de l'encadré (naissance, adresse,
  // contacts parents) viennent d'Enfant_Profil — jamais de config.js, qui
  // est un fichier public servi sans authentification par GitHub Pages.

  // iOS/Safari n'autorise navigator.share() que s'il est appelé de façon
  // SYNCHRONE dans le geste utilisateur (le clic) — le moindre `await` avant
  // (même un chargement CDN quasi instantané) fait échouer l'appel avec
  // NotAllowedError. On précharge donc jsPDF et le profil en arrière-plan dès
  // que le dossier s'affiche (warmShareDeps), pour que le clic sur "Partager"
  // puisse tout faire en synchrone si le préchargement a eu le temps d'aboutir.
  let jsPdfCtorCache = null;
  let jsPdfLoadPromise = null;
  function loadJsPDF() {
    if (jsPdfCtorCache) return Promise.resolve(jsPdfCtorCache);
    if (window.jspdf && window.jspdf.jsPDF) {
      jsPdfCtorCache = window.jspdf.jsPDF;
      return Promise.resolve(jsPdfCtorCache);
    }
    if (!jsPdfLoadPromise) {
      jsPdfLoadPromise = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = JSPDF_URL;
        script.onload = () => {
          jsPdfCtorCache = window.jspdf.jsPDF;
          resolve(jsPdfCtorCache);
        };
        script.onerror = () => {
          jsPdfLoadPromise = null;
          reject(new Error('Impossible de charger la librairie PDF.'));
        };
        document.head.appendChild(script);
      });
    }
    return jsPdfLoadPromise;
  }

  // Chart.js sert uniquement à rendre le graphique de température en image
  // (canvas hors-écran -> PNG -> doc.addImage) : le rendu doit rester correct
  // à l'impression, donc pas de dépendance à l'interactivité (tooltips,
  // zoom…), seulement le dessin statique.
  let chartJsCtorCache = null;
  let chartJsLoadPromise = null;
  function loadChartJS() {
    if (chartJsCtorCache) return Promise.resolve(chartJsCtorCache);
    if (window.Chart) {
      chartJsCtorCache = window.Chart;
      return Promise.resolve(chartJsCtorCache);
    }
    if (!chartJsLoadPromise) {
      chartJsLoadPromise = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = CHARTJS_URL;
        script.onload = () => {
          chartJsCtorCache = window.Chart;
          resolve(chartJsCtorCache);
        };
        script.onerror = () => {
          chartJsLoadPromise = null;
          reject(new Error('Impossible de charger la librairie de graphiques.'));
        };
        document.head.appendChild(script);
      });
    }
    return chartJsLoadPromise;
  }

  let profileCache = null;
  let profileLoaded = false;
  let profileLoadPromise = null;
  function getEnfantProfile() {
    if (profileLoaded) return Promise.resolve(profileCache);
    if (!profileLoadPromise) {
      profileLoadPromise = SheetsAPI.getRows(SHEET_PROFIL).then(({ rows }) => {
        profileCache = rows[0] || null;
        profileLoaded = true;
        return profileCache;
      }).catch((err) => {
        profileLoadPromise = null;
        throw err;
      });
    }
    return profileLoadPromise;
  }

  function warmShareDeps() {
    loadJsPDF().catch(() => {});
    loadChartJS().catch(() => {});
    getEnfantProfile().catch(() => {});
  }

  function formatDatePdf(value) {
    const d = DateUtils.parseDate(value);
    if (!d) return '';
    return d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  }

  function formatDayHeading(value) {
    const d = DateUtils.parseDate(value);
    if (!d) return '';
    const label = d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    return label.charAt(0).toUpperCase() + label.slice(1);
  }

  function isoDateOnly(value) {
    const d = DateUtils.parseDate(value);
    return d ? DateUtils.toISODate(d) : '';
  }

  function slugifyName(name) {
    return String(name || 'Enfant')
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
  }

  // ---- Helpers de calcul pour le rapport PDF (résumé, graphique, frise,
  // synthèse par jour) — séparés de la génération jsPDF elle-même pour rester
  // testables indépendamment des coordonnées de dessin. ----

  function parseTempValue(raw) {
    const num = parseFloat(String(raw || '').replace(',', '.'));
    return isNaN(num) ? null : num;
  }

  function formatTempLabel(num) {
    return `${num.toFixed(1).replace('.', ',')}°C`;
  }

  function formatHourLabel(date) {
    return date ? date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '';
  }

  function formatDurationLabel(ms) {
    const totalMin = Math.max(0, Math.round(ms / 60000));
    const days = Math.floor(totalMin / (60 * 24));
    const hours = Math.floor((totalMin % (60 * 24)) / 60);
    const minutes = totalMin % 60;
    const parts = [];
    if (days > 0) parts.push(`${days} j`);
    parts.push(`${hours} h`);
    if (days === 0) parts.push(`${String(minutes).padStart(2, '0')} min`);
    return parts.join(' ');
  }

  function getTempEntries(entries) {
    return entries
      .filter((e) => e['Type'] === 'Température')
      .map((e) => ({ time: DateUtils.parseDate(e['Date_heure']), value: parseTempValue(e['Valeur']) }))
      .filter((t) => t.time && t.value !== null)
      .sort((a, b) => a.time - b.time);
  }

  function getMedEntries(entries) {
    return entries
      .filter((e) => e['Type'] === 'Médicament')
      .map((e) => ({ time: DateUtils.parseDate(e['Date_heure']), name: e['Valeur'] }))
      .filter((m) => m.time)
      .sort((a, b) => a.time - b.time);
  }

  function getObservationEntries(entries) {
    return entries
      .filter((e) => e['Type'] === 'Observation')
      .map((e) => {
        // Tolère que la colonne du Sheet réel s'appelle "Catégorie" (avec
        // accent, comme Enfant_Infos) plutôt que "Categorie" : on cherche la
        // clé de la ligne qui correspond une fois accents/casse/espaces
        // normalisés, plutôt que d'exiger la clé 'Categorie' exacte.
        const categorieKey = Object.keys(e).find((k) => normalizeCategoryKey(k) === 'categorie');
        const categorie = categorieKey ? (e[categorieKey] || '') : '';
        // TEMPORAIRE (diagnostic) — à retirer une fois confirmé que la
        // catégorie remonte bien jusqu'au pictogramme du graphique.
        if (e['Valeur']) {
          console.log('[DEBUG Categorie observation]', {
            Valeur: e['Valeur'],
            categorieKey,
            categorieValue: categorie,
            rawKeys: Object.keys(e)
          });
        }
        return { time: DateUtils.parseDate(e['Date_heure']), text: e['Valeur'] || '', categorie };
      })
      .filter((o) => o.time)
      .sort((a, b) => a.time - b.time);
  }

  function computeSummaryFacts(episode, entries, now) {
    const temps = getTempEntries(entries);
    const meds = getMedEntries(entries);

    const currentTemp = temps.length ? temps[temps.length - 1] : null;
    const maxTemp = temps.reduce((max, t) => (!max || t.value > max.value ? t : max), null);
    const lastMed = meds.length ? meds[meds.length - 1] : null;

    const openTime = DateUtils.parseDate(episode['Date_ouverture']) || now;
    const endTime = episode['Date_fermeture'] ? (DateUtils.parseDate(episode['Date_fermeture']) || now) : now;
    const durationMs = endTime.getTime() - openTime.getTime();

    return { currentTemp, maxTemp, lastMed, durationMs };
  }

  // Pictogramme FIXE par catégorie (pas de déduction depuis le texte libre) —
  // la catégorie est choisie explicitement dans le formulaire de saisie d'une
  // observation (champ "Categorie" dans Enfant_Suivi_Maladie).
  const OBSERVATION_CATEGORIES = [
    'Repas', 'Toilettes', 'Vomi', 'Bain/Douche', 'Soins/Médicament',
    'Sommeil', 'Toux/Respiration', 'Douleur/Plainte', 'Autre'
  ];
  const CATEGORY_ICONS = {
    'Repas': '🍽️',
    'Toilettes': '🚽',
    'Vomi': '🤮',
    'Bain/Douche': '🛁',
    'Soins/Médicament': '💊',
    'Sommeil': '😴',
    'Toux/Respiration': '🤧',
    'Douleur/Plainte': '😣',
    'Autre': '📝'
  };
  // Normalise une clé de catégorie (accents, casse, espaces superflus) pour
  // ne pas dépendre d'une correspondance strictement exacte avec les
  // libellés du menu déroulant — utile si la valeur stockée ou le nom de la
  // colonne du Sheet diffère légèrement (accent, casse, espace en trop).
  function normalizeCategoryKey(value) {
    return String(value || '')
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .trim()
      .toLowerCase();
  }
  const CATEGORY_ICONS_BY_NORMALIZED_KEY = OBSERVATION_CATEGORIES.reduce((map, c) => {
    map[normalizeCategoryKey(c)] = CATEGORY_ICONS[c];
    return map;
  }, {});
  function observationIcon(categorie) {
    return CATEGORY_ICONS_BY_NORMALIZED_KEY[normalizeCategoryKey(categorie)] || CATEGORY_ICONS['Autre'];
  }

  // Plage temporelle couverte par le rapport : de l'ouverture du dossier à
  // maintenant (ou à la clôture), en incluant aussi les relevés eux-mêmes
  // (au cas où l'un d'eux serait antérieur à l'ouverture officielle).
  function computeTimeDomain(episode, entries, now) {
    const times = entries
      .map((e) => DateUtils.parseDate(e['Date_heure']))
      .filter(Boolean)
      .map((d) => d.getTime());
    const openTime = DateUtils.parseDate(episode['Date_ouverture']);
    if (openTime) times.push(openTime.getTime());
    const endTime = episode['Date_fermeture'] ? DateUtils.parseDate(episode['Date_fermeture']) : now;
    if (endTime) times.push(endTime.getTime());
    if (times.length === 0) return null;
    let min = Math.min(...times);
    let max = Math.max(...times);
    if (min === max) {
      min -= 30 * 60000;
      max += 30 * 60000;
    }
    return { min, max };
  }

  function interpolateTempAt(temps, timeMs) {
    if (temps.length === 0) return null;
    if (timeMs <= temps[0].time.getTime()) return temps[0].value;
    const lastT = temps[temps.length - 1];
    if (timeMs >= lastT.time.getTime()) return lastT.value;
    for (let i = 0; i < temps.length - 1; i++) {
      const a = temps[i];
      const b = temps[i + 1];
      const at = a.time.getTime();
      const bt = b.time.getTime();
      if (timeMs >= at && timeMs <= bt) {
        const ratio = bt === at ? 0 : (timeMs - at) / (bt - at);
        return a.value + (b.value - a.value) * ratio;
      }
    }
    return lastT.value;
  }

  function computeDailySynthesis(entries, domain) {
    if (!domain) return [];
    const foodSleepKeywords = /mang|repas|app[ée]tit|biberon|dorm|sommeil|sieste|nuit/i;

    const startDate = new Date(domain.min);
    startDate.setHours(0, 0, 0, 0);
    const endDate = new Date(domain.max);
    endDate.setHours(0, 0, 0, 0);

    const days = [];
    const cursor = new Date(startDate);
    while (cursor.getTime() <= endDate.getTime()) {
      const iso = DateUtils.toISODate(cursor);
      const dayEntries = entries.filter((e) => isoDateOnly(e['Date_heure']) === iso);

      const temps = dayEntries
        .filter((e) => e['Type'] === 'Température')
        .map((e) => parseTempValue(e['Valeur']))
        .filter((v) => v !== null);
      const maxTemp = temps.length ? Math.max(...temps) : null;

      const dafalganCount = dayEntries.filter((e) => e['Type'] === 'Médicament' && e['Valeur'] === 'Dafalgan').length;
      const algiforCount = dayEntries.filter((e) => e['Type'] === 'Médicament' && e['Valeur'] === 'Algifor').length;

      const obsTexts = dayEntries.filter((e) => e['Type'] === 'Observation').map((e) => e['Valeur']).filter(Boolean);
      const noteLine = obsTexts.filter((t) => foodSleepKeywords.test(t)).join(' · ');

      days.push({ label: formatDate(cursor), maxTemp, dafalganCount, algiforCount, noteLine });
      cursor.setDate(cursor.getDate() + 1);
    }
    return days;
  }

  // ---- Rendu du graphique de température (incluant les pictogrammes
  // d'observations, sous la courbe) en image : un <canvas> hors-écran
  // dessiné de façon synchrone (animation désactivée), puis exporté en PNG
  // et inséré dans le PDF via addImage. Cette approche contourne la limite
  // de jsPDF à ne savoir afficher que des caractères Latin-1 (les
  // pictogrammes/emoji ne passeraient pas en texte jsPDF direct, mais
  // s'affichent normalement dans un <canvas> du navigateur). ----

  function createOffscreenCanvas(widthPx, heightPx) {
    const canvas = document.createElement('canvas');
    canvas.width = widthPx;
    canvas.height = heightPx;
    canvas.style.position = 'fixed';
    canvas.style.left = '-99999px';
    canvas.style.top = '0';
    document.body.appendChild(canvas);
    return canvas;
  }

  const CHART_PX_WIDTH = 1200;
  // +50px par rapport à la hauteur "graphique seul" : réservés en bas (voir
  // layout.padding.bottom plus bas) pour la bande de pictogrammes d'observations.
  const CHART_PX_HEIGHT = 530;

  function buildTemperatureChartImage(ChartCtor, temps, meds, observations, domain) {
    if (!domain || temps.length === 0) return null;

    const canvas = createOffscreenCanvas(CHART_PX_WIDTH, CHART_PX_HEIGHT);
    let chart = null;
    try {
      const values = temps.map((t) => t.value);
      const minVal = Math.min(...values, 36);
      const maxVal = Math.max(...values, 38);
      const yMin = Math.floor((minVal - 0.5) * 2) / 2;
      const yMax = Math.ceil((maxVal + 0.5) * 2) / 2;

      const spanMs = domain.max - domain.min;
      const tickFormatter = (ms) => {
        const d = new Date(ms);
        return spanMs > 36 * 3600 * 1000
          ? d.toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
          : d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
      };

      const medPoints = meds.map((m) => ({
        x: m.time.getTime(),
        y: interpolateTempAt(temps, m.time.getTime()),
        name: m.name
      }));

      // Les noms de médicaments sont dessinés directement sur le graphique
      // (pas seulement en tooltip) pour rester lisibles sans interaction,
      // comme demandé pour un rendu correct à l'impression/export PDF.
      const medLabelPlugin = {
        id: 'medLabels',
        afterDatasetsDraw(c) {
          const meta = c.getDatasetMeta(2);
          if (!meta || !meta.data) return;
          const ctx = c.ctx;
          ctx.save();
          ctx.font = '600 20px sans-serif';
          ctx.fillStyle = '#92400e';
          ctx.textAlign = 'center';
          meta.data.forEach((point, i) => {
            const d = medPoints[i];
            if (!d) return;
            const offset = 16 + (i % 2) * 22;
            ctx.fillText(`💊 ${d.name}`, point.x, point.y - offset);
          });
          ctx.restore();
        }
      };

      // Pictogrammes d'observation (Type = "Observation") sous la courbe,
      // dans la bande réservée par layout.padding.bottom — uniquement le
      // pictogramme (pas de texte : le détail reste dans la liste
      // chronologique plus bas, pour éviter la surcharge visuelle). Deux
      // "lanes" verticales pour espacer les pictogrammes trop proches dans
      // le temps ; si même les deux lanes restent trop proches, on tasse
      // légèrement sur l'axe X plutôt que de les superposer.
      const obsPoints = observations
        .map((o) => {
          const icon = observationIcon(o.categorie);
          // TEMPORAIRE (diagnostic) — à retirer une fois confirmé que le bon
          // pictogramme ressort pour chaque observation du graphique.
          console.log('[DEBUG Categorie -> icone graphique]', { text: o.text, categorie: o.categorie, icon });
          return { time: o.time.getTime(), icon };
        })
        .sort((a, b) => a.time - b.time);
      const obsIconPlugin = {
        id: 'obsIcons',
        afterDraw(c) {
          if (obsPoints.length === 0) return;
          const ctx = c.ctx;
          const xScale = c.scales.x;
          const laneY = [CHART_PX_HEIGHT - 34, CHART_PX_HEIGHT - 14];
          const minGapPx = 26;
          const laneLastX = [-Infinity, -Infinity];

          ctx.save();
          ctx.font = '22px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          obsPoints.forEach((pt) => {
            const targetX = xScale.getPixelForValue(pt.time);
            const lane = laneLastX[0] <= laneLastX[1] ? 0 : 1;
            const x = Math.max(targetX, laneLastX[lane] + minGapPx);
            laneLastX[lane] = x;
            ctx.fillText(pt.icon, x, laneY[lane]);
          });
          ctx.restore();
        }
      };

      chart = new ChartCtor(canvas.getContext('2d'), {
        type: 'line',
        data: {
          datasets: [
            {
              label: 'Seuil fièvre (38°C)',
              data: [{ x: domain.min, y: 38 }, { x: domain.max, y: 38 }],
              borderColor: '#dc2626',
              borderDash: [8, 6],
              borderWidth: 1.5,
              pointRadius: 0,
              fill: false,
              tension: 0,
              order: 3
            },
            {
              label: 'Température',
              data: temps.map((t) => ({ x: t.time.getTime(), y: t.value })),
              borderColor: '#2563eb',
              backgroundColor: 'rgba(37,99,235,0.08)',
              pointBackgroundColor: '#2563eb',
              pointBorderColor: '#2563eb',
              pointRadius: 4,
              borderWidth: 2.5,
              tension: 0.25,
              spanGaps: true,
              // Zone rouge clair sur les segments au-dessus du seuil de fièvre.
              fill: { target: { value: 38 }, above: 'rgba(220,38,38,0.2)', below: 'rgba(37,99,235,0.08)' },
              order: 2
            },
            {
              type: 'scatter',
              label: 'Médicament donné',
              data: medPoints,
              showLine: false,
              pointStyle: 'rectRot',
              radius: 8,
              backgroundColor: '#f59e0b',
              borderColor: '#92400e',
              borderWidth: 1.5,
              order: 1
            }
          ]
        },
        options: {
          responsive: false,
          animation: false,
          layout: { padding: { top: 40, right: 20, left: 8, bottom: 54 } },
          scales: {
            x: {
              type: 'linear',
              min: domain.min,
              max: domain.max,
              ticks: { callback: tickFormatter, maxRotation: 0, autoSkip: true, color: '#374151', font: { size: 16 } },
              title: { display: true, text: 'Heure', font: { size: 16 } },
              grid: { color: '#e5e7eb' }
            },
            y: {
              min: yMin,
              max: yMax,
              ticks: { stepSize: 0.5, color: '#374151', font: { size: 16 } },
              title: { display: true, text: 'Température (°C)', font: { size: 16 } },
              grid: { color: '#e5e7eb' }
            }
          },
          plugins: {
            legend: { display: true, position: 'bottom', labels: { font: { size: 15 }, boxHeight: 12 } },
            tooltip: { enabled: false }
          }
        },
        plugins: [medLabelPlugin, obsIconPlugin]
      });

      return { dataUrl: canvas.toDataURL('image/png', 1.0), pxWidth: CHART_PX_WIDTH, pxHeight: CHART_PX_HEIGHT };
    } finally {
      if (chart) chart.destroy();
      canvas.remove();
    }
  }

  function buildDossierPdfBlob(jsPDFCtor, ChartCtor, episode, entries, profile) {
    const doc = new jsPDFCtor({ unit: 'mm', format: 'a4' });
    const now = new Date();

    const marginX = 18;
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const contentWidth = pageWidth - marginX * 2;
    let y = 20;

    function ensureSpace(needed) {
      if (y + needed > pageHeight - 15) {
        doc.addPage();
        y = 20;
      }
    }

    function addImageFitWidth(dataUrl, pxWidth, pxHeight, maxHeightMm) {
      let imgWidth = contentWidth;
      let imgHeight = imgWidth * (pxHeight / pxWidth);
      if (maxHeightMm && imgHeight > maxHeightMm) {
        imgHeight = maxHeightMm;
        imgWidth = imgHeight * (pxWidth / pxHeight);
      }
      ensureSpace(imgHeight + 4);
      // Compression explicite : sans elle, jsPDF embarque le bitmap quasi
      // brut et le PDF gonfle à plusieurs Mo (gênant pour un partage
      // WhatsApp/mail), alors que ces graphiques sont surtout des aplats
      // blancs qui compressent très bien.
      doc.addImage(dataUrl, 'PNG', marginX, y, imgWidth, imgHeight, undefined, 'MEDIUM');
      y += imgHeight + 8;
    }

    function sectionTitle(label) {
      ensureSpace(10);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.text(label, marginX, y);
      y += 7;
    }

    const enfantNom = (profile && profile['Nom']) || 'Enfant';

    // ---- En-tête (inchangé) ----
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.text(`Évolution ${enfantNom}`, marginX, y);
    y += 7;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(12);
    doc.text(`${formatDatePdf(episode['Date_ouverture'])} - ${formatDatePdf(now)}`, marginX, y);
    y += 10;

    if (profile) {
      const lines = [];
      if (profile['Date_naissance']) lines.push(`Né(e) le ${profile['Date_naissance']}`);
      if (profile['Adresse']) lines.push(profile['Adresse']);
      if (profile['Pere_nom']) lines.push(`Père : ${profile['Pere_nom']}${profile['Pere_tel'] ? ' — ' + profile['Pere_tel'] : ''}`);
      if (profile['Mere_nom']) lines.push(`Mère : ${profile['Mere_nom']}${profile['Mere_tel'] ? ' — ' + profile['Mere_tel'] : ''}`);
      if (profile['Medecin_nom']) lines.push(`Médecin traitant : ${profile['Medecin_nom']}${profile['Medecin_tel'] ? ' — ' + profile['Medecin_tel'] : ''}`);

      if (lines.length > 0) {
        const boxWidth = 100;
        const lineHeight = 5.5;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(10);
        const wrappedLines = lines.flatMap((line) => doc.splitTextToSize(line, boxWidth - 8));
        const boxHeight = wrappedLines.length * lineHeight + 6;

        doc.setDrawColor(150);
        doc.setLineWidth(0.3);
        doc.rect(marginX, y, boxWidth, boxHeight);

        let boxY = y + 6;
        wrappedLines.forEach((line) => {
          doc.text(line, marginX + 4, boxY);
          boxY += lineHeight;
        });

        y += boxHeight + 10;
      }
    }

    // ---- 1. Bloc résumé ----
    const summary = computeSummaryFacts(episode, entries, now);
    const summaryLines = [];
    summaryLines.push(summary.currentTemp
      ? `Température actuelle : ${formatTempLabel(summary.currentTemp.value)} (${formatHourLabel(summary.currentTemp.time)})`
      : 'Température actuelle : aucune mesure');
    summaryLines.push(summary.maxTemp
      ? `Température maximale : ${formatTempLabel(summary.maxTemp.value)} (${formatHourLabel(summary.maxTemp.time)})`
      : 'Température maximale : aucune mesure');
    summaryLines.push(`Durée de l'épisode : ${formatDurationLabel(summary.durationMs)}`);
    summaryLines.push(summary.lastMed
      ? `Dernier médicament donné : ${summary.lastMed.name} (${formatHourLabel(summary.lastMed.time)})`
      : 'Dernier médicament donné : aucun');

    sectionTitle('Résumé');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10.5);
    const summaryLineHeight = 6;
    const summaryBoxHeight = summaryLines.length * summaryLineHeight + 6;
    ensureSpace(summaryBoxHeight);
    doc.setDrawColor(200);
    doc.setLineWidth(0.3);
    doc.setFillColor(248, 249, 251);
    doc.rect(marginX, y, contentWidth, summaryBoxHeight, 'FD');
    let summaryY = y + 7;
    summaryLines.forEach((line) => {
      doc.text(line, marginX + 4, summaryY);
      summaryY += summaryLineHeight;
    });
    y += summaryBoxHeight + 10;

    // ---- 2. Graphique de température (pictogrammes d'observations fusionnés
    // sous la courbe — voir buildTemperatureChartImage/obsIconPlugin) ----
    const temps = getTempEntries(entries);
    const meds = getMedEntries(entries);
    const observations = getObservationEntries(entries);
    const domain = computeTimeDomain(episode, entries, now);

    sectionTitle('Évolution de la température');
    if (temps.length > 0 && ChartCtor) {
      const chartImage = buildTemperatureChartImage(ChartCtor, temps, meds, observations, domain);
      if (chartImage) {
        addImageFitWidth(chartImage.dataUrl, chartImage.pxWidth, chartImage.pxHeight, 90);
      }
    } else {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(10);
      ensureSpace(7);
      doc.text('Aucune mesure de température enregistrée.', marginX, y);
      y += 10;
    }

    // ---- 3. Synthèse par jour (si l'épisode dure plus d'un jour) ----
    const dailySynthesis = computeDailySynthesis(entries, domain);
    if (dailySynthesis.length > 1) {
      sectionTitle('Synthèse par jour');

      const col = { date: marginX, temp: marginX + 38, dafalgan: marginX + 64, algifor: marginX + 90, note: marginX + 116 };
      const noteWidth = pageWidth - marginX - col.note;

      // Toutes les lignes (en-tête comme jours) suivent le même modèle de
      // boîte : "y" est le HAUT de la ligne, le texte est posé à
      // y + baselineOffset, et la ligne de séparation (ou le bas de la
      // bande grisée de l'en-tête) est tracée exactement à y + hauteur —
      // bordures et contenu restent ainsi alignés quel que soit le nombre
      // de lignes de la colonne "Alimentation / sommeil".
      const lineHeight = 4.5;
      const baselineOffset = 4;
      const rowPaddingBottom = 2;
      const rowHeightFor = (nLines) => Math.max(1, nLines) * lineHeight + rowPaddingBottom;

      function drawDayHeaderRow() {
        const h = rowHeightFor(1);
        ensureSpace(h);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9);
        doc.setFillColor(240, 241, 243);
        doc.rect(marginX, y, contentWidth, h, 'F');
        const textY = y + baselineOffset;
        doc.text('Jour', col.date, textY);
        doc.text('Temp. max', col.temp, textY);
        doc.text('Dafalgan', col.dafalgan, textY);
        doc.text('Algifor', col.algifor, textY);
        doc.text('Alimentation / sommeil', col.note, textY);
        y += h;
      }

      drawDayHeaderRow();
      dailySynthesis.forEach((day) => {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        const noteLines = day.noteLine ? doc.splitTextToSize(day.noteLine, noteWidth) : [''];
        const h = rowHeightFor(noteLines.length);
        ensureSpace(h);

        const textY = y + baselineOffset;
        doc.text(day.label, col.date, textY);
        doc.text(day.maxTemp !== null ? formatTempLabel(day.maxTemp) : '—', col.temp, textY);
        doc.text(String(day.dafalganCount), col.dafalgan, textY);
        doc.text(String(day.algiforCount), col.algifor, textY);
        noteLines.forEach((line, i) => {
          doc.text(line, col.note, textY + i * lineHeight);
        });

        y += h;
        doc.setDrawColor(230);
        doc.setLineWidth(0.2);
        doc.line(marginX, y, pageWidth - marginX, y);
      });
      y += 6;
    }

    // ---- 4. Détail chronologique (liste existante, inchangée) ----
    sectionTitle('Détail chronologique');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    ensureSpace(6);
    doc.text(`Ouverture du dossier — ${formatDateTime(episode['Date_ouverture'])}`, marginX, y);
    y += 7;

    const chronological = [...entries].sort((a, b) => (a['Date_heure'] || '').localeCompare(b['Date_heure'] || ''));
    let lastDay = isoDateOnly(episode['Date_ouverture']);

    chronological.forEach((entry) => {
      const entryDay = isoDateOnly(entry['Date_heure']);
      if (entryDay && entryDay !== lastDay) {
        lastDay = entryDay;
        ensureSpace(9);
        y += 2;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10);
        doc.text(formatDayHeading(entry['Date_heure']), marginX, y);
        y += 6;
      }

      const heure = DateUtils.parseDate(entry['Date_heure']);
      const heureLabel = heure ? heure.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '';
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      const wrapped = doc.splitTextToSize(`${heureLabel} — ${suiviEntryLabel(entry)}`, pageWidth - marginX * 2);
      wrapped.forEach((line) => {
        ensureSpace(6);
        doc.text(line, marginX, y);
        y += 5.5;
      });
    });

    if (episode['Date_fermeture']) {
      ensureSpace(9);
      y += 2;
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(10);
      doc.text(`Clôture du dossier — ${formatDateTime(episode['Date_fermeture'])}`, marginX, y);
    }

    return doc.output('blob');
  }

  function filenameForDossier(episode, enfantNom) {
    const dateOuvertureIso = isoDateOnly(episode['Date_ouverture']) || DateUtils.toISODate();
    const dateAujourdhuiIso = DateUtils.toISODate();
    return `Evolution_${slugifyName(enfantNom)}_${dateOuvertureIso}_${dateAujourdhuiIso}.pdf`;
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  // Doit rester synchrone jusqu'à l'appel à share() inclus (voir warmShareDeps
  // ci-dessus) : construit le PDF et tente le partage natif, sans passer par
  // aucun await avant navigator.share().
  function shareOrDownloadDossier(btn, episode, entries, jsPDFCtor, ChartCtor, profile) {
    const enfantNom = (profile && profile['Nom']) || 'Enfant';
    const filename = filenameForDossier(episode, enfantNom);
    const blob = buildDossierPdfBlob(jsPDFCtor, ChartCtor, episode, entries, profile);
    const file = new File([blob], filename, { type: 'application/pdf' });

    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      if (btn) btn.disabled = true;
      navigator.share({ files: [file], title: `Évolution ${enfantNom}` })
        .catch((err) => {
          if (err && err.name === 'AbortError') return; // partage annulé par l'utilisateur
          console.error(err);
          downloadBlob(blob, filename);
        })
        .finally(() => { if (btn) btn.disabled = false; });
    } else {
      downloadBlob(blob, filename);
    }
  }

  function onShareDossier(container, episode, entries) {
    const btn = container.querySelector('#enfant-suivi-share-btn');

    if (jsPdfCtorCache && profileLoaded && chartJsCtorCache) {
      try {
        shareOrDownloadDossier(btn, episode, entries, jsPdfCtorCache, chartJsCtorCache, profileCache);
      } catch (err) {
        console.error(err);
        alert('Impossible de générer le PDF, réessaie.');
      }
      return;
    }

    // Préchargement pas encore terminé (réseau lent ou clic très rapide) : le
    // partage natif ne sera de toute façon plus disponible une fois ces
    // chargements résolus (le geste utilisateur aura expiré), donc on
    // télécharge directement le PDF une fois prêt.
    if (btn) btn.disabled = true;
    Promise.all([loadJsPDF(), loadChartJS(), getEnfantProfile()])
      .then(([jsPDFCtor, ChartCtor, profile]) => {
        const enfantNom = (profile && profile['Nom']) || 'Enfant';
        const blob = buildDossierPdfBlob(jsPDFCtor, ChartCtor, episode, entries, profile);
        downloadBlob(blob, filenameForDossier(episode, enfantNom));
      })
      .catch((err) => {
        console.error(err);
        alert('Impossible de générer le PDF, réessaie.');
      })
      .finally(() => { if (btn) btn.disabled = false; });
  }

  // ---------- Utilitaires ----------

  async function nextId(sheetName) {
    const { rows } = await SheetsAPI.getRows(sheetName);
    const maxId = rows.reduce((max, r) => {
      const id = parseInt(r['ID'], 10);
      return isNaN(id) ? max : Math.max(max, id);
    }, 0);
    return maxId + 1;
  }

  function formatDate(value) {
    const d = DateUtils.parseDate(value);
    if (!d) return value || '';
    return d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  }

  function formatDateTime(value) {
    const d = DateUtils.parseDate(value);
    if (!d) return value || '';
    return d.toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  }

  // Les absences nounou sont saisies via <input type="date"> (valeur ISO
  // yyyy-mm-dd) mais stockées et affichées au format européen jj/mm/aaaa,
  // comme demandé — d'où ces deux helpers dédiés plutôt que DateUtils, qui
  // lui reste en ISO pour tout le reste de l'app.
  function isoInputToFr(isoValue) {
    const [y, m, d] = String(isoValue).split('-');
    return `${d}/${m}/${y}`;
  }

  function parseFrDate(value) {
    const match = String(value || '').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (!match) return DateUtils.parseDate(value);
    const [, d, m, y] = match;
    const date = new Date(Number(y), Number(m) - 1, Number(d));
    return isNaN(date.getTime()) ? null : date;
  }

  function formatDateRange(debut, fin) {
    if (!debut && !fin) return '';
    if (debut && fin) return `Du ${debut} au ${fin}`;
    return debut || fin;
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = String(str);
    return div.innerHTML;
  }

  TabRegistry.register('enfant', { title: 'Enfant', accent: 'enfant', render });
})();
