async function request(url, options = {}) {
  const config = { method: options.method || 'GET', headers: {}, cache: 'no-store' };
  if (options.body !== undefined) {
    config.headers['Content-Type'] = 'application/json';
    config.body = JSON.stringify(options.body);
  }
  let response;
  try {
    response = await fetch(url, config);
  } catch {
    throw new Error('Não foi possível ligar ao servidor. Verifica se a aplicação está a correr.');
  }
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  if (!response.ok) {
    throw new Error(data?.error || 'Algo correu mal. Tenta novamente.');
  }
  return data;
}

function routeUrl(route, id, method) {
  const params = new URLSearchParams({ route });
  if (id) params.set('id', id);
  if (method) params.set('_method', method);
  return `api.php?${params}`;
}

export const api = {
  getHoliday: () => request(`${routeUrl('holiday')}&_=${Date.now()}`),
  resolve: (input) => request(routeUrl('resolve'), { method: 'POST', body: { input } }),
  createPlace: (place) => request(routeUrl('places'), { method: 'POST', body: place }),
  updatePlace: (id, patch) => request(routeUrl('places', id, 'PATCH'), { method: 'POST', body: patch }),
  deletePlace: (id) => request(routeUrl('places', id, 'DELETE'), { method: 'POST' }),
  createItem: (item) => request(routeUrl('itinerary'), { method: 'POST', body: item }),
  updateItem: (id, patch) => request(routeUrl('itinerary', id, 'PATCH'), { method: 'POST', body: patch }),
  deleteItem: (id) => request(routeUrl('itinerary', id, 'DELETE'), { method: 'POST' }),
};
