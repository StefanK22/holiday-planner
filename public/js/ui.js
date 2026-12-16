const icon = (paths) =>
  `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

export const ICONS = {
  pin: icon('<path d="M12 21s-7-5.6-7-11a7 7 0 1 1 14 0c0 5.4-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>'),
  pencil: icon('<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/>'),
  trash: icon('<path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/><path d="M10 11v6M14 11v6"/>'),
  plus: icon('<path d="M12 5v14M5 12h14"/>'),
  clock: icon('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  close: icon('<path d="M6 6l12 12M18 6L6 18"/>'),
  search: icon('<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>'),
  external: icon('<path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M18 13v6H5V6h6"/>'),
  snow: icon('<path d="M12 2v20M4 6l16 12M20 6L4 18"/><path d="M9.5 3.5L12 6l2.5-2.5M9.5 20.5L12 18l2.5 2.5"/>'),
};

export function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function safeImageUrl(value) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : '';
}

export function categoryInfo(config, id) {
  const categories = config?.categories || [];
  return categories.find((category) => category.id === id) || categories[categories.length - 1] || { id: 'outro', label: 'Outro', emoji: '📍', color: '#7a7468' };
}

export function imageBlock(place, config, { className = 'place-img', badge = true } = {}) {
  const category = categoryInfo(config, place.category);
  const url = safeImageUrl(place.image);
  const img = url
    ? `<img src="${esc(url)}" alt="${esc(place.name)}" loading="lazy" onerror="this.remove()">`
    : '';
  return `<div class="${className}" style="--cat-color:${category.color}">
    <span class="placeholder-emoji" aria-hidden="true">${category.emoji}</span>
    ${img}
    ${badge ? `<span class="badge">${category.emoji} ${esc(category.label)}</span>` : ''}
  </div>`;
}

export function locationText(place) {
  if (!place.location) return place.city || '';
  if (place.city && place.city !== place.location) return `${place.location} · ${place.city}`;
  return place.location;
}

export function googleMapsUrl(place) {
  const sourceUrl = String(place.sourceUrl || '').trim();
  if (/^https?:\/\//i.test(sourceUrl)) return sourceUrl;
  const name = String(place.name || '').trim();
  const address = String(place.address || '').trim();
  if (name) {
    const query = address && address.toLowerCase().startsWith(name.toLowerCase())
      ? address
      : [name, address || [place.location, place.city].filter(Boolean).join(', ')].filter(Boolean).join(', ');
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
  }
  if (place.lat != null && place.lng != null) {
    return `https://www.google.com/maps/search/?api=1&query=${place.lat},${place.lng}`;
  }
  const query = [place.location, place.city].filter(Boolean).join(', ');
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

export function dayInfo(config, dayId) {
  return config.days.find((day) => day.id === dayId) || config.days[0];
}

export function toast(message, options = {}) {
  const root = document.getElementById('toast-root');
  if (!root) return;
  while (root.children.length >= 2) root.firstElementChild.remove();
  const el = document.createElement('div');
  el.className = `toast${options.tone === 'error' ? ' toast-error' : ''}`;
  const text = document.createElement('span');
  text.textContent = message;
  el.appendChild(text);
  if (options.actionLabel && options.onAction) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'toast-action';
    button.textContent = options.actionLabel;
    button.addEventListener('click', () => {
      el.remove();
      options.onAction();
    });
    el.appendChild(button);
  }
  root.appendChild(el);
  setTimeout(() => {
    el.classList.add('is-leaving');
    setTimeout(() => el.remove(), 260);
  }, options.actionLabel ? 6500 : 4000);
}

export function openModal(title, content) {
  const root = document.getElementById('modal-root');
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
    <header class="modal-head">
      <h2 id="modal-title">${esc(title)}</h2>
      <button type="button" class="icon-btn" data-close aria-label="Fechar">${ICONS.close}</button>
    </header>
    <div class="modal-body"></div>
  </div>`;
  const modal = overlay.querySelector('.modal');
  const body = overlay.querySelector('.modal-body');
  if (typeof content === 'string') body.innerHTML = content;
  else body.appendChild(content);
  root.appendChild(overlay);

  const previousFocus = document.activeElement;
  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey);
    overlay.remove();
    if (previousFocus && typeof previousFocus.focus === 'function') previousFocus.focus();
  }
  function onKey(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    }
  }
  document.addEventListener('keydown', onKey);
  overlay.addEventListener('mousedown', (event) => {
    if (event.target === overlay) close();
  });
  overlay.querySelector('[data-close]').addEventListener('click', close);
  requestAnimationFrame(() => {
    const target = modal.querySelector('input:not([type="hidden"]):not([disabled]), select, textarea') || modal.querySelector('button');
    target?.focus();
  });
  return { close, modal, body };
}

function setFormError(form, message) {
  const el = form.querySelector('.form-error');
  if (el) el.textContent = message || '';
}

export function openPlaceDialog({ place = null, config, onSubmit, prefillName = '' }) {
  const isEdit = Boolean(place);
  const categoryOptions = config.categories
    .map((category) => `<option value="${category.id}" ${category.id === (place?.category || 'outro') ? 'selected' : ''}>${category.emoji} ${esc(category.label)}</option>`)
    .join('');
  const form = document.createElement('form');
  form.className = 'form';
  form.noValidate = true;
  form.innerHTML = `
    <div class="field">
      <label for="place-name">Nome <span class="req">*</span></label>
      <input id="place-name" name="name" maxlength="120" value="${esc(place?.name || prefillName)}" placeholder="Ex.: Jardins de Tivoli" />
    </div>
    <div class="field">
      <label for="place-category">Categoria</label>
      <select id="place-category" name="category">${categoryOptions}</select>
    </div>
    <div class="field-row">
      <div class="field">
        <label for="place-location">Zona / bairro</label>
        <input id="place-location" name="location" maxlength="80" value="${esc(place?.location || '')}" placeholder="Ex.: Indre By" />
      </div>
      <div class="field">
        <label for="place-city">Cidade</label>
        <input id="place-city" name="city" maxlength="80" value="${esc(place?.city || '')}" placeholder="Ex.: Copenhaga" />
      </div>
    </div>
    <div class="field">
      <label for="place-address">Endereço <span class="opt">(opcional)</span></label>
      <input id="place-address" name="address" maxlength="300" value="${esc(place?.address || '')}" placeholder="Rua, código postal, cidade" />
    </div>
    <div class="field">
      <label for="place-website">Website <span class="opt">(opcional)</span></label>
      <input id="place-website" name="website" type="url" maxlength="500" value="${esc(place?.website || '')}" placeholder="https://…" />
    </div>
    <div class="field">
      <label for="place-image">Link da imagem <span class="opt">(opcional)</span></label>
      <input id="place-image" name="image" type="url" maxlength="500" value="${esc(place?.image || '')}" placeholder="https://…" />
    </div>
    <p class="hint">Se não tiveres link de imagem, indica o website: tentamos ir buscá-la automaticamente.</p>
    <div class="field-row">
      <div class="field">
        <label for="place-lat">Latitude <span class="opt">(opcional)</span></label>
        <input id="place-lat" name="lat" inputmode="decimal" value="${place?.lat != null ? esc(place.lat) : ''}" placeholder="55.6734" />
      </div>
      <div class="field">
        <label for="place-lng">Longitude <span class="opt">(opcional)</span></label>
        <input id="place-lng" name="lng" inputmode="decimal" value="${place?.lng != null ? esc(place.lng) : ''}" placeholder="12.5692" />
      </div>
    </div>
    <p class="hint">Com latitude e longitude, o lugar aparece no mapa. Podes preencher só a morada e ajustar depois no mapa.</p>
    <div class="field">
      <label for="place-notes">Notas <span class="opt">(opcional)</span></label>
      <textarea id="place-notes" name="notes" rows="2" maxlength="500" placeholder="Horários, dicas, reservas…">${esc(place?.notes || '')}</textarea>
    </div>
    <p class="form-error" role="alert"></p>
    <div class="form-actions">
      <button type="button" class="btn btn-ghost" data-cancel>Cancelar</button>
      <button type="submit" class="btn btn-primary">${isEdit ? 'Guardar alterações' : 'Adicionar sugestão'}</button>
    </div>
  `;

  const { close } = openModal(isEdit ? 'Editar lugar' : 'Novo lugar', form);
  form.querySelector('[data-cancel]').addEventListener('click', close);
  const submitButton = form.querySelector('button[type="submit"]');
  const submitLabel = submitButton.textContent;

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(form).entries());
    const fields = {
      name: String(data.name || '').trim(),
      category: data.category,
      location: String(data.location || '').trim(),
      city: String(data.city || '').trim(),
      address: String(data.address || '').trim(),
      website: String(data.website || '').trim(),
      image: String(data.image || '').trim(),
      notes: String(data.notes || '').trim(),
    };
    const latRaw = String(data.lat || '').trim().replace(',', '.');
    const lngRaw = String(data.lng || '').trim().replace(',', '.');
    try {
      if (!fields.name) throw new Error('O nome do lugar é obrigatório.');
      if ((latRaw === '') !== (lngRaw === '')) throw new Error('Indica a latitude e a longitude em conjunto.');
      if (latRaw !== '') {
        const lat = Number(latRaw);
        const lng = Number(lngRaw);
        if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
          throw new Error('As coordenadas não são válidas.');
        }
        fields.lat = lat;
        fields.lng = lng;
      } else {
        fields.lat = null;
        fields.lng = null;
      }
      if (fields.website && !/^https?:\/\//i.test(fields.website)) {
        throw new Error('O link do website tem de começar por http:// ou https://.');
      }
      if (!fields.website) fields.website = null;
      if (fields.image && !/^https?:\/\//i.test(fields.image)) {
        throw new Error('O link da imagem tem de começar por http:// ou https://.');
      }
      if (!fields.image) fields.image = null;
      submitButton.disabled = true;
      submitButton.textContent = 'A guardar…';
      setFormError(form, '');
      await onSubmit(fields);
      close();
    } catch (error) {
      setFormError(form, error.message || 'Não foi possível guardar. Tenta novamente.');
      submitButton.disabled = false;
      submitButton.textContent = submitLabel;
    }
  });
}

export function openDayPicker(place, ctx) {
  const { config, itinerary } = ctx.state;
  const body = document.createElement('div');
  body.innerHTML = `
    <p class="dialog-lead">Em que dia queres incluir <strong>${esc(place.name)}</strong>?</p>
    <div class="field day-time-field">
      <label for="day-picker-time">Hora <span class="opt">(opcional)</span></label>
      <input id="day-picker-time" name="time" type="time" />
    </div>
    <div class="day-options">
      ${config.days
        .map((day) => {
          const already = itinerary.some((item) => item.placeId === place.id && item.day === day.id);
          return `<button type="button" class="day-option${already ? ' is-added' : ''}" data-day="${day.id}">
            <span class="day-option-date">${esc(day.short)}</span>
            <span class="day-option-meta">${esc(day.tag || day.weekday)}${already ? ' · já adicionado' : ''}</span>
            <span class="day-option-icon">${ICONS.plus}</span>
          </button>`;
        })
        .join('')}
    </div>
    <p class="form-error" role="alert"></p>
  `;
  const { close } = openModal('Adicionar ao roteiro', body);
  const errorEl = body.querySelector('.form-error');
  const timeInput = body.querySelector('#day-picker-time');
  body.querySelectorAll('.day-option').forEach((button) => {
    button.addEventListener('click', async () => {
      const day = dayInfo(config, button.dataset.day);
      const time = timeInput.value || '';
      body.querySelectorAll('.day-option').forEach((option) => { option.disabled = true; });
      errorEl.textContent = '';
      try {
        await ctx.actions.addItem({ day: day.id, placeId: place.id, time, note: '' });
        close();
        toast(`«${place.name}» adicionado ao roteiro de ${day.short}${time ? ` às ${time}` : ''}.`);
      } catch (error) {
        errorEl.textContent = error.message || 'Não foi possível adicionar ao roteiro.';
        body.querySelectorAll('.day-option').forEach((option) => { option.disabled = false; });
      }
    });
  });
}

export function openItemDialog({ item = null, places, ctx, presetDay = null }) {
  const { config } = ctx.state;
  const isEdit = Boolean(item);
  const linkedPlace = item?.placeId ? places.find((place) => place.id === item.placeId) : null;
  let mode = isEdit ? (item.placeId ? 'place' : 'free') : places.length ? 'place' : 'free';
  const selectedDay = item?.day || presetDay || config.days[0].id;

  const dayOptions = config.days
    .map((day) => `<option value="${day.id}" ${day.id === selectedDay ? 'selected' : ''}>${esc(day.short)}${day.tag ? ` · ${esc(day.tag)}` : ''}</option>`)
    .join('');

  let placeField = '';
  if (isEdit && item.placeId) {
    placeField = linkedPlace
      ? `<div class="linked-place">${imageBlock(linkedPlace, config, { className: 'mini-thumb', badge: false })}<span>${esc(linkedPlace.name)}</span></div>`
      : `<p class="hint">A sugestão associada já não existe.</p>`;
  } else if (places.length) {
    placeField = `<select id="item-place" name="placeId">
      <option value="" disabled ${item?.placeId ? '' : 'selected'}>Escolhe uma sugestão…</option>
      ${[...places]
        .sort((a, b) => a.name.localeCompare(b.name, 'pt'))
        .map((place) => `<option value="${place.id}" ${item?.placeId === place.id ? 'selected' : ''}>${esc(place.name)}${place.location ? ` — ${esc(place.location)}` : ''}</option>`)
        .join('')}
    </select>`;
  } else {
    placeField = '<p class="hint">Ainda não tens sugestões guardadas. Adiciona uma na secção Sugestões ou usa uma atividade livre.</p>';
  }

  const form = document.createElement('form');
  form.className = 'form';
  form.noValidate = true;
  form.innerHTML = `
    ${!isEdit ? `<div class="segmented" role="group" aria-label="Tipo de atividade">
      <button type="button" class="seg-btn${mode === 'place' ? ' is-active' : ''}" data-mode="place" ${places.length ? '' : 'disabled'}>Sugestão guardada</button>
      <button type="button" class="seg-btn${mode === 'free' ? ' is-active' : ''}" data-mode="free">Atividade livre</button>
    </div>` : ''}
    <div class="field" data-group="place" ${mode === 'place' ? '' : 'hidden'}>
      ${isEdit ? `<label>Sugestão</label>${placeField}` : `<label for="item-place">Escolhe a sugestão</label>${placeField}`}
    </div>
    <div class="field" data-group="free" ${mode === 'free' ? '' : 'hidden'}>
      <label for="item-title">Título <span class="req">*</span></label>
      <input id="item-title" name="title" maxlength="120" value="${esc(item?.title || '')}" placeholder="Ex.: Jantar de Ano Novo" />
    </div>
    <div class="field-row">
      <div class="field">
        <label for="item-day">Dia</label>
        <select id="item-day" name="day">${dayOptions}</select>
      </div>
      <div class="field">
        <label for="item-time">Hora <span class="opt">(opcional)</span></label>
        <input id="item-time" name="time" type="time" value="${esc(item?.time || '')}" />
      </div>
    </div>
    <div class="field">
      <label for="item-note">Nota <span class="opt">(opcional)</span></label>
      <textarea id="item-note" name="note" rows="2" maxlength="500" placeholder="Reserva, bilhetes, ponto de encontro…">${esc(item?.note || '')}</textarea>
    </div>
    <p class="hint">As atividades com hora aparecem por ordem ao longo do dia.</p>
    <p class="form-error" role="alert"></p>
    <div class="form-actions">
      <button type="button" class="btn btn-ghost" data-cancel>Cancelar</button>
      <button type="submit" class="btn btn-primary">${isEdit ? 'Guardar alterações' : 'Adicionar ao roteiro'}</button>
    </div>
  `;

  const title = isEdit ? 'Editar atividade' : 'Nova atividade';
  const { close } = openModal(title, form);
  form.querySelector('[data-cancel]').addEventListener('click', close);

  const placeGroup = form.querySelector('[data-group="place"]');
  const freeGroup = form.querySelector('[data-group="free"]');
  const placeSelect = form.querySelector('select[name="placeId"]');
  const titleInput = form.querySelector('input[name="title"]');

  function applyMode() {
    placeGroup.hidden = mode !== 'place';
    freeGroup.hidden = mode !== 'free';
    if (placeSelect) placeSelect.required = mode === 'place';
    if (titleInput) titleInput.required = mode === 'free';
    form.querySelectorAll('.seg-btn').forEach((button) => {
      button.classList.toggle('is-active', button.dataset.mode === mode);
    });
    setFormError(form, '');
  }
  applyMode();
  form.querySelectorAll('.seg-btn').forEach((button) => {
    button.addEventListener('click', () => {
      if (button.disabled) return;
      mode = button.dataset.mode;
      applyMode();
    });
  });

  const submitButton = form.querySelector('button[type="submit"]');
  const submitLabel = submitButton.textContent;

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const day = form.day.value;
    const time = form.time.value || '';
    const note = form.note.value.trim();
    try {
      setFormError(form, '');
      submitButton.disabled = true;
      submitButton.textContent = 'A guardar…';
      if (isEdit) {
        const patch = { day, time, note };
        if (!item.placeId) {
          const titleValue = titleInput.value.trim();
          if (!titleValue) throw new Error('Dá um título à atividade.');
          patch.title = titleValue;
        }
        await ctx.actions.updateItem(item.id, patch);
        close();
        toast('Atividade atualizada.');
        return;
      }
      let payload;
      if (mode === 'place') {
        if (!placeSelect || !placeSelect.value) throw new Error('Escolhe uma sugestão guardada ou usa uma atividade livre.');
        payload = { day, time, note, placeId: placeSelect.value };
      } else {
        const titleValue = titleInput.value.trim();
        if (!titleValue) throw new Error('Dá um título à atividade.');
        payload = { day, time, note, title: titleValue };
      }
      await ctx.actions.addItem(payload);
      close();
      toast('Atividade adicionada ao roteiro.');
    } catch (error) {
      setFormError(form, error.message || 'Não foi possível guardar. Tenta novamente.');
      submitButton.disabled = false;
      submitButton.textContent = submitLabel;
    }
  });
}

export function confirmDialog({ title, message, confirmLabel = 'Remover', onConfirm }) {
  const body = document.createElement('div');
  body.innerHTML = `
    <p class="dialog-lead">${esc(message)}</p>
    <p class="form-error" role="alert"></p>
    <div class="form-actions">
      <button type="button" class="btn btn-ghost" data-cancel>Cancelar</button>
      <button type="button" class="btn btn-danger" data-confirm>${esc(confirmLabel)}</button>
    </div>
  `;
  const { close } = openModal(title, body);
  body.querySelector('[data-cancel]').addEventListener('click', close);
  const confirmButton = body.querySelector('[data-confirm]');
  confirmButton.addEventListener('click', async () => {
    confirmButton.disabled = true;
    try {
      await onConfirm();
      close();
    } catch (error) {
      body.querySelector('.form-error').textContent = error.message || 'Não foi possível concluir. Tenta novamente.';
      confirmButton.disabled = false;
    }
  });
}
