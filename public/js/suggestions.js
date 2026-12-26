import { api } from './api.js?v=20261226';
import {
  ICONS, esc, categoryInfo, imageBlock, locationText,
  openPlaceDialog, openDayPicker, confirmDialog, toast,
} from './ui.js?v=20261226';

export function createSuggestionsView() {
  let container = null;
  let ctx = null;
  let candidates = null;
  let notice = null;
  let loading = false;
  let picking = false;
  let pendingValue = '';
  let filterCategory = 'todas';
  let filterLocation = 'todas';
  let lastQuery = '';

  function render(root, context) {
    container = root;
    ctx = context;
    const { places, config } = ctx.state;
    const byLocation = filterLocation === 'todas' ? places : places.filter((place) => place.location === filterLocation);
    const categoryCounts = new Map();
    for (const place of byLocation) {
      categoryCounts.set(place.category, (categoryCounts.get(place.category) || 0) + 1);
    }
    if (filterCategory !== 'todas' && !categoryCounts.has(filterCategory)) filterCategory = 'todas';
    const locations = [...new Set(places.map((place) => place.location).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt'));
    if (filterLocation !== 'todas' && !locations.includes(filterLocation)) filterLocation = 'todas';

    container.innerHTML = `
      <div class="add-card">
        <form class="add-form" id="add-form" autocomplete="off">
          <div class="add-input-wrap">
            ${ICONS.search}
            <input id="add-input" type="text" value="${esc(pendingValue)}" placeholder="Cola um link do Google Maps ou procura um lugar…" aria-label="Colar link do Google Maps ou procurar um lugar" />
          </div>
          <button class="btn btn-primary" type="submit" ${loading ? 'disabled' : ''}>${loading ? 'A procurar…' : 'Adicionar'}</button>
        </form>
        <div class="add-hint">
          <span>Ex.: “Tivoli”, “Nyhavn”, “La Glace” ou um link do Google Maps.</span>
          <button type="button" class="link-btn" id="manual-add">Adicionar manualmente</button>
        </div>
        <div id="resolve-area">${renderResolveArea(config)}</div>
      </div>
      ${renderFilters(config, places, byLocation, categoryCounts, locations)}
      <div id="places-area">${renderPlaces(places, config)}</div>
    `;
    bind();
  }

  function renderResolveArea(config) {
    if (candidates && candidates.length) {
      return `<div class="candidate-list">
        <p class="candidate-title">Escolhe o lugar certo <button type="button" class="link-btn" id="cancel-resolve">Cancelar</button></p>
        ${candidates
          .map((candidate, index) => {
            const category = categoryInfo(config, candidate.category);
            const location = locationText(candidate);
            return `<button type="button" class="candidate" data-candidate="${index}" ${picking ? 'disabled' : ''}>
              ${imageBlock(candidate, config, { className: 'mini-thumb', badge: false })}
              <span class="candidate-info">
                <strong>${esc(candidate.name)}</strong>
                <small>${category.emoji} ${esc(category.label)}${location ? ` · ${esc(location)}` : ''}</small>
              </span>
              <span class="btn btn-ghost btn-sm">Escolher</span>
            </button>`;
          })
          .join('')}
      </div>`;
    }
    if (notice) {
      return `<div class="notice notice-${notice.type}">
        <span>${esc(notice.text)}</span>
        ${notice.type === 'empty' ? '<button type="button" class="link-btn" id="manual-from-notice">Adicionar manualmente</button>' : ''}
      </div>`;
    }
    return '';
  }

  function renderFilters(config, places, byLocation, categoryCounts, locations) {
    if (!places.length) return '';
    const chips = config.categories
      .filter((category) => categoryCounts.get(category.id))
      .map((category) => `<button type="button" class="chip${filterCategory === category.id ? ' is-active' : ''}" data-filter-cat="${category.id}">
        ${category.emoji} ${esc(category.label)} <span class="chip-count">${categoryCounts.get(category.id)}</span>
      </button>`)
      .join('');
    const locationSelect = locations.length > 1
      ? `<label class="loc-filter"><span>Zona</span>
          <select id="loc-filter">
            <option value="todas">Todas as zonas</option>
            ${locations.map((location) => `<option value="${esc(location)}" ${filterLocation === location ? 'selected' : ''}>${esc(location)}</option>`).join('')}
          </select>
        </label>`
      : '';
    return `<div class="filters">
      <div class="chips" role="group" aria-label="Filtrar por categoria">
        <button type="button" class="chip${filterCategory === 'todas' ? ' is-active' : ''}" data-filter-cat="todas">Todos <span class="chip-count">${byLocation.length}</span></button>
        ${chips}
      </div>
      ${locationSelect}
    </div>`;
  }

  function renderPlaces(places, config) {
    if (!places.length) {
      return `<div class="empty-card">
        <div class="empty-mark" aria-hidden="true">❄</div>
        <h2>Ainda não há sugestões</h2>
        <p>Cola um link do Google Maps ou procura um lugar para começar a preencher o teu caderno de Copenhaga.</p>
      </div>`;
    }
    const filtered = places.filter((place) => (
      (filterCategory === 'todas' || place.category === filterCategory)
      && (filterLocation === 'todas' || place.location === filterLocation)
    ));
    if (!filtered.length) {
      return `<div class="empty-card">
        <h2>Nenhum lugar corresponde aos filtros</h2>
        <p>Experimenta outra categoria ou zona.</p>
        <button type="button" class="btn btn-ghost btn-sm" data-clear-filters>Limpar filtros</button>
      </div>`;
    }
    const sections = [];
    for (const category of config.categories) {
      const inCategory = filtered
        .filter((place) => place.category === category.id)
        .sort((a, b) => {
          const locationA = a.location || 'zzz';
          const locationB = b.location || 'zzz';
          if (locationA !== locationB) return locationA.localeCompare(locationB, 'pt');
          return a.name.localeCompare(b.name, 'pt');
        });
      if (!inCategory.length) continue;
      sections.push(`<section class="cat-section" data-category="${category.id}">
        <header class="section-head">
          <span class="cat-mark" style="--cat-color:${category.color}" aria-hidden="true">${category.emoji}</span>
          <h2>${esc(category.label)}</h2>
          <span class="section-count">${inCategory.length}</span>
        </header>
        <div class="place-grid">${inCategory.map((place) => cardHtml(place, config)).join('')}</div>
      </section>`);
    }
    return sections.join('');
  }

  function cardHtml(place, config) {
    const location = locationText(place);
    return `<article class="place-card" data-id="${esc(place.id)}">
      ${imageBlock(place, config)}
      <div class="place-body">
        <h3 class="place-name">${esc(place.name)}</h3>
        ${location ? `<p class="place-loc">${ICONS.pin}<span>${esc(location)}</span></p>` : ''}
        ${place.notes ? `<p class="place-note">${esc(place.notes)}</p>` : ''}
        <div class="place-actions">
          <button type="button" class="btn btn-primary btn-sm" data-act="plan">${ICONS.plus} Roteiro</button>
          <button type="button" class="icon-btn" data-act="map" title="Ver no mapa" aria-label="Ver ${esc(place.name)} no mapa">${ICONS.pin}</button>
          <button type="button" class="icon-btn" data-act="edit" title="Editar" aria-label="Editar ${esc(place.name)}">${ICONS.pencil}</button>
          <button type="button" class="icon-btn icon-danger" data-act="delete" title="Remover" aria-label="Remover ${esc(place.name)}">${ICONS.trash}</button>
        </div>
      </div>
    </article>`;
  }

  function bind() {
    const form = container.querySelector('#add-form');
    const input = container.querySelector('#add-input');
    input.addEventListener('input', () => { pendingValue = input.value; });

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (loading) return;
      const value = input.value.trim();
      if (!value) {
        input.focus();
        return;
      }
      lastQuery = value;
      pendingValue = value;
      loading = true;
      notice = null;
      candidates = null;
      render(container, ctx);
      let result;
      try {
        result = await api.resolve(value);
      } catch (error) {
        loading = false;
        notice = { type: 'error', text: error.message };
        render(container, ctx);
        return;
      }
      loading = false;
      if (result.kind === 'place') {
        pendingValue = '';
        try {
          const created = await ctx.actions.addPlace(result.place);
          toast(`«${created.name}» adicionado às sugestões.`);
        } catch (error) {
          pendingValue = value;
          notice = { type: 'error', text: error.message };
          render(container, ctx);
        }
        return;
      }
      if (result.kind === 'candidates') {
        candidates = result.candidates;
      } else {
        notice = { type: 'empty', text: 'Não encontrámos esse lugar. Tenta escrever o nome de outra forma ou adiciona-o manualmente.' };
      }
      render(container, ctx);
    });

    container.querySelector('#manual-add').addEventListener('click', () => openManualDialog(''));
    container.querySelectorAll('[data-candidate]').forEach((button) => {
      button.addEventListener('click', () => pickCandidate(Number(button.dataset.candidate)));
    });
    const cancelResolve = container.querySelector('#cancel-resolve');
    if (cancelResolve) {
      cancelResolve.addEventListener('click', () => {
        candidates = null;
        notice = null;
        render(container, ctx);
      });
    }
    const manualFromNotice = container.querySelector('#manual-from-notice');
    if (manualFromNotice) {
      manualFromNotice.addEventListener('click', () => openManualDialog(/^https?:\/\//i.test(lastQuery) ? '' : lastQuery));
    }
    container.querySelectorAll('[data-filter-cat]').forEach((chip) => {
      chip.addEventListener('click', () => {
        filterCategory = chip.dataset.filterCat;
        render(container, ctx);
      });
    });
    const locFilter = container.querySelector('#loc-filter');
    if (locFilter) {
      locFilter.addEventListener('change', () => {
        filterLocation = locFilter.value;
        render(container, ctx);
      });
    }
    const clearFilters = container.querySelector('[data-clear-filters]');
    if (clearFilters) {
      clearFilters.addEventListener('click', () => {
        filterCategory = 'todas';
        filterLocation = 'todas';
        render(container, ctx);
      });
    }
    container.querySelector('#places-area').addEventListener('click', (event) => {
      const button = event.target.closest('[data-act]');
      if (!button) return;
      const card = button.closest('.place-card');
      const place = ctx.state.places.find((item) => item.id === card?.dataset.id);
      if (!place) return;
      const action = button.dataset.act;
      if (action === 'plan') openDayPicker(place, ctx);
      if (action === 'map') ctx.actions.showOnMap(place.id);
      if (action === 'edit') openEditDialog(place);
      if (action === 'delete') {
        confirmDialog({
          title: 'Remover sugestão',
          message: `«${place.name}» será removido das sugestões e de qualquer dia do roteiro.`,
          confirmLabel: 'Remover',
          onConfirm: async () => {
            await ctx.actions.removePlace(place.id);
            toast(`«${place.name}» removido.`);
          },
        });
      }
    });
  }

  function openManualDialog(prefillName) {
    openPlaceDialog({
      config: ctx.state.config,
      prefillName,
      onSubmit: async (fields) => {
        const created = await ctx.actions.addPlace(fields);
        notice = null;
        toast(`«${created.name}» adicionado às sugestões.`);
      },
    });
  }

  function openEditDialog(place) {
    openPlaceDialog({
      place,
      config: ctx.state.config,
      onSubmit: async (fields) => {
        await ctx.actions.updatePlace(place.id, fields);
        toast('Lugar atualizado.');
      },
    });
  }

  async function pickCandidate(index) {
    if (picking) return;
    const candidate = candidates?.[index];
    if (!candidate) return;
    picking = true;
    candidates = null;
    notice = null;
    pendingValue = '';
    render(container, ctx);
    try {
      const created = await ctx.actions.addPlace(candidate);
      toast(`«${created.name}» adicionado às sugestões.`);
    } catch (error) {
      notice = { type: 'error', text: error.message };
      render(container, ctx);
    } finally {
      picking = false;
    }
  }

  return { render };
}
