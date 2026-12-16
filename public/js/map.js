import {
  ICONS, esc, categoryInfo, imageBlock, locationText, googleMapsUrl,
  openDayPicker, toast,
} from './ui.js';

export function createMapView() {
  let container = null;
  let ctx = null;
  let map = null;
  let markersLayer = null;
  const markerById = new Map();
  let dom = {};

  function render(root, context) {
    container = root;
    ctx = context;
    if (!container.querySelector('#map-canvas')) build();
    sync();
    requestAnimationFrame(() => map?.invalidateSize());
  }

  function build() {
    container.innerHTML = `<div class="map-layout">
      <div class="map-card">
        <div id="map-canvas" class="map-canvas"></div>
        <div id="map-empty" class="map-empty" hidden>
          <div class="empty-mark" aria-hidden="true">🗺️</div>
          <h2>Ainda não há lugares no mapa</h2>
          <p>Adiciona sugestões com localização para as veres aqui.</p>
        </div>
      </div>
      <aside class="map-side">
        <h2 class="side-title">Lugares no mapa</h2>
        <p class="side-hint">Clica num lugar para o destacares no mapa. Podes arrastar os marcadores para ajustar a localização.</p>
        <div id="map-list" class="map-list"></div>
      </aside>
    </div>`;
    dom = {
      canvas: container.querySelector('#map-canvas'),
      empty: container.querySelector('#map-empty'),
      list: container.querySelector('#map-list'),
    };

    if (!window.L) {
      dom.empty.hidden = false;
      dom.empty.querySelector('h2').textContent = 'Não foi possível carregar o mapa';
      dom.empty.querySelector('p').textContent = 'Verifica a ligação à internet e recarrega a página.';
      return;
    }

    map = L.map(dom.canvas, {
      center: ctx.state.config.map.center,
      zoom: ctx.state.config.map.zoom,
      scrollWheelZoom: true,
    });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(map);
    markersLayer = L.layerGroup().addTo(map);
    dom.list.onclick = (event) => {
      const item = event.target.closest('[data-place-id]');
      if (item) focus(item.dataset.placeId);
    };
  }

  function sync() {
    if (!map) return;
    const { places, config } = ctx.state;
    markersLayer.clearLayers();
    markerById.clear();

    const located = places.filter((place) => Number.isFinite(place.lat) && Number.isFinite(place.lng));
    for (const place of located) {
      const category = categoryInfo(config, place.category);
      const marker = L.marker([place.lat, place.lng], {
        draggable: true,
        title: place.name,
        icon: L.divIcon({
          className: 'map-pin-wrap',
          html: `<div class="map-pin" style="background:${category.color};--pin-color:${category.color}"><span>${category.emoji}</span></div>`,
          iconSize: [34, 42],
          iconAnchor: [17, 40],
          popupAnchor: [0, -38],
        }),
      });
      marker.bindPopup(buildPopup(place, config), { minWidth: 220, maxWidth: 240, autoPanPadding: [24, 24] });
      marker.on('dragend', async () => {
        const position = marker.getLatLng();
        try {
          await ctx.actions.updatePlace(place.id, {
            lat: Number(position.lat.toFixed(6)),
            lng: Number(position.lng.toFixed(6)),
          });
          toast('Localização atualizada.');
        } catch (error) {
          toast(error.message || 'Não foi possível guardar a localização.', { tone: 'error' });
          render(container, ctx);
        }
      });
      marker.addTo(markersLayer);
      markerById.set(place.id, marker);
    }

    dom.empty.hidden = located.length > 0;
    renderList(located, config);
  }

  function buildPopup(place, config) {
    const category = categoryInfo(config, place.category);
    const location = locationText(place);
    const el = document.createElement('div');
    el.className = 'popup-card';
    el.innerHTML = `
      ${imageBlock(place, config, { className: 'popup-img', badge: false })}
      <div class="popup-body">
        <span class="popup-cat">${category.emoji} ${esc(category.label)}</span>
        <strong class="popup-name">${esc(place.name)}</strong>
        ${location ? `<span class="popup-loc">${esc(location)}</span>` : ''}
        <div class="popup-actions">
          <button type="button" class="btn btn-primary btn-sm" data-plan>${ICONS.plus} Roteiro</button>
          <a class="btn btn-ghost btn-sm" href="${esc(googleMapsUrl(place))}" target="_blank" rel="noopener">Google Maps</a>
        </div>
      </div>`;
    el.querySelector('[data-plan]').addEventListener('click', () => {
      map.closePopup();
      openDayPicker(place, ctx);
    });
    return el;
  }

  function renderList(located, config) {
    if (!located.length) {
      dom.list.innerHTML = '<p class="side-empty">Os lugares que adicionares aparecem aqui.</p>';
      return;
    }
    dom.list.innerHTML = located
      .map((place) => {
        const category = categoryInfo(config, place.category);
        const location = locationText(place);
        return `<button type="button" class="map-list-item" data-place-id="${esc(place.id)}">
          ${imageBlock(place, config, { className: 'mini-thumb', badge: false })}
          <span class="map-list-info">
            <strong>${esc(place.name)}</strong>
            <small>${category.emoji} ${esc(category.label)}${location ? ` · ${esc(location)}` : ''}</small>
          </span>
        </button>`;
      })
      .join('');
  }

  function focus(placeId) {
    if (!map) return;
    requestAnimationFrame(() => {
      map.invalidateSize();
      const marker = markerById.get(placeId);
      if (!marker) return;
      map.setView(marker.getLatLng(), Math.max(map.getZoom(), 15), { animate: true });
      marker.openPopup();
    });
  }

  return { render, focus };
}
