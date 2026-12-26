import {
  ICONS, esc, categoryInfo, imageBlock, locationText,
  openItemDialog, confirmDialog, toast,
} from './ui.js?v=20261226';

export function createItineraryView() {
  let container = null;
  let ctx = null;

  function render(root, context) {
    container = root;
    ctx = context;
    const { itinerary, places, config } = ctx.state;
    const total = itinerary.length;
    const summary = total === 0
      ? 'Distribui as sugestões pelos cinco dias ou acrescenta atividades livres.'
      : `${total} ${total === 1 ? 'atividade planeada' : 'atividades planeadas'} nos cinco dias.`;
    container.innerHTML = `
      <div class="itinerary-head">
        <div>
          <h2 class="page-title">Roteiro</h2>
          <p class="section-lead">${summary}</p>
        </div>
        <button type="button" class="btn btn-primary" data-new-item>${ICONS.plus} Nova atividade</button>
      </div>
      <div class="day-list">
        ${config.days.map((day) => dayCard(day, itinerary, places, config)).join('')}
      </div>
    `;
    bind();
  }

  function dayCard(day, itinerary, places, config) {
    const items = itinerary
      .filter((item) => item.day === day.id)
      .sort((a, b) => {
        const timeA = a.time || '99:99';
        const timeB = b.time || '99:99';
        if (timeA !== timeB) return timeA.localeCompare(timeB);
        return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
      });
    const placeById = new Map(places.map((place) => [place.id, place]));
    return `<article class="day-card" data-day="${day.id}">
      <header class="day-head">
        <div class="date-badge" aria-hidden="true">
          <span class="date-num">${esc(day.num)}</span>
          <span class="date-mon">${esc(day.mon)}</span>
        </div>
        <div class="day-heading">
          <h3 class="day-title">${esc(day.weekday)}</h3>
          <p class="day-sub">${esc(day.dateLabel)}</p>
        </div>
        ${day.tag ? `<span class="day-tag">${esc(day.tag)}</span>` : ''}
        <span class="day-count">${items.length} ${items.length === 1 ? 'atividade' : 'atividades'}</span>
      </header>
      <div class="day-items">
        ${items.length
          ? items.map((item) => itemRow(item, placeById.get(item.placeId), config)).join('')
          : '<p class="day-empty">Dia livre — adiciona uma atividade quando quiseres.</p>'}
      </div>
      <button type="button" class="btn btn-ghost btn-sm add-day-btn" data-add-day="${day.id}">${ICONS.plus} Adicionar a este dia</button>
    </article>`;
  }

  function itemRow(item, place, config) {
    const title = place ? place.name : item.title || 'Atividade';
    const category = place ? categoryInfo(config, place.category) : null;
    const metaParts = [];
    if (category) metaParts.push(`${category.emoji} ${category.label}`);
    if (place) {
      const location = locationText(place);
      if (location) metaParts.push(location);
    }
    const thumb = place
      ? imageBlock(place, config, { className: 'item-thumb', badge: false })
      : `<div class="item-thumb item-thumb-custom" aria-hidden="true"><span>✨</span></div>`;
    return `<div class="item" data-item-id="${esc(item.id)}">
      ${thumb}
      <div class="item-main">
        <div class="item-top">
          ${item.time ? `<span class="item-time">${ICONS.clock}${esc(item.time)}</span>` : ''}
          <strong class="item-title">${esc(title)}</strong>
        </div>
        ${metaParts.length ? `<p class="item-meta">${esc(metaParts.join(' · '))}</p>` : ''}
        ${item.note ? `<p class="item-note">${esc(item.note)}</p>` : ''}
      </div>
      <div class="item-actions">
        <button type="button" class="icon-btn" data-act="edit" title="Editar" aria-label="Editar ${esc(title)}">${ICONS.pencil}</button>
        <button type="button" class="icon-btn icon-danger" data-act="delete" title="Remover" aria-label="Remover ${esc(title)} do roteiro">${ICONS.trash}</button>
      </div>
    </div>`;
  }

  function bind() {
    container.onclick = (event) => {
      const target = event.target.closest('[data-new-item], [data-add-day], [data-act]');
      if (!target) return;
      if (target.hasAttribute('data-new-item')) {
        openItemDialog({ places: ctx.state.places, ctx });
        return;
      }
      if (target.hasAttribute('data-add-day')) {
        openItemDialog({ places: ctx.state.places, ctx, presetDay: target.dataset.addDay });
        return;
      }
      const row = target.closest('.item');
      const item = ctx.state.itinerary.find((entry) => entry.id === row?.dataset.itemId);
      if (!item) return;
      if (target.dataset.act === 'edit') {
        openItemDialog({ item, places: ctx.state.places, ctx });
      }
      if (target.dataset.act === 'delete') {
        const place = ctx.state.places.find((entry) => entry.id === item.placeId);
        const title = place ? place.name : item.title || 'Atividade';
        confirmDialog({
          title: 'Remover do roteiro',
          message: `«${title}» será removido do roteiro. A sugestão mantém-se guardada.`,
          confirmLabel: 'Remover',
          onConfirm: async () => {
            await ctx.actions.removeItem(item.id);
            toast('Atividade removida do roteiro.');
          },
        });
      }
    };
  }

  return { render };
}
