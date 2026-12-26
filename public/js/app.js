import { api } from './api.js?v=20261226';
import { esc } from './ui.js?v=20261226';
import { createSuggestionsView } from './suggestions.js?v=20261226';
import { createItineraryView } from './itinerary.js?v=20261226';
import { createMapView } from './map.js?v=20261226';

const state = { places: [], itinerary: [], config: null };
const views = {
  sugestoes: createSuggestionsView(),
  roteiro: createItineraryView(),
  mapa: createMapView(),
};
const els = {
  sugestoes: document.getElementById('view-sugestoes'),
  roteiro: document.getElementById('view-roteiro'),
  mapa: document.getElementById('view-mapa'),
};
const tabs = [...document.querySelectorAll('.tab')];
let activeTab = 'sugestoes';

async function loadState() {
  const data = await api.getHoliday();
  state.places = data.places;
  state.itinerary = data.itinerary;
  state.config = data.config;
  document.getElementById('count-sugestoes').textContent = String(state.places.length);
  document.getElementById('count-roteiro').textContent = String(state.itinerary.length);
}

function renderActive() {
  views[activeTab].render(els[activeTab], ctx);
}

async function reload() {
  await loadState();
  renderActive();
}

const ctx = {
  state,
  actions: {
    async addPlace(fields) {
      const created = await api.createPlace(fields);
      await reload();
      return created;
    },
    async updatePlace(id, patch) {
      await api.updatePlace(id, patch);
      await reload();
    },
    async removePlace(id) {
      await api.deletePlace(id);
      await reload();
    },
    async addItem(item) {
      await api.createItem(item);
      await reload();
    },
    async updateItem(id, patch) {
      await api.updateItem(id, patch);
      await reload();
    },
    async removeItem(id) {
      await api.deleteItem(id);
      await reload();
    },
    showOnMap(placeId) {
      activateTab('mapa');
      views.mapa.focus(placeId);
    },
  },
};

function activateTab(name) {
  if (!els[name]) return;
  activeTab = name;
  for (const key of Object.keys(els)) els[key].hidden = key !== name;
  for (const tab of tabs) {
    const isActive = tab.dataset.tab === name;
    tab.classList.toggle('is-active', isActive);
    if (isActive) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
  renderActive();
}

for (const tab of tabs) {
  tab.addEventListener('click', () => {
    if (tab.dataset.tab !== activeTab) activateTab(tab.dataset.tab);
  });
}

async function init() {
  try {
    await loadState();
    activateTab('sugestoes');
  } catch (error) {
    els.sugestoes.hidden = false;
    els.sugestoes.innerHTML = `<div class="empty-card">
      <div class="empty-mark" aria-hidden="true">❄</div>
      <h2>Não foi possível carregar as férias</h2>
      <p>${esc(error.message)}</p>
      <button type="button" class="btn btn-primary" id="retry-load">Tentar novamente</button>
    </div>`;
    document.getElementById('retry-load')?.addEventListener('click', () => {
      els.sugestoes.innerHTML = '<p class="loading">A carregar as tuas férias…</p>';
      init();
    });
  }
}

init();
