async function request(url, options = {}) {
  const config = { method: options.method || 'GET', headers: {} };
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

export const api = {
  getHoliday: () => request('/api/holiday'),
  resolve: (input) => request('/api/resolve', { method: 'POST', body: { input } }),
  createPlace: (place) => request('/api/places', { method: 'POST', body: place }),
  updatePlace: (id, patch) => request(`/api/places/${id}`, { method: 'PATCH', body: patch }),
  deletePlace: (id) => request(`/api/places/${id}`, { method: 'DELETE' }),
  createItem: (item) => request('/api/itinerary', { method: 'POST', body: item }),
  updateItem: (id, patch) => request(`/api/itinerary/${id}`, { method: 'PATCH', body: patch }),
  deleteItem: (id) => request(`/api/itinerary/${id}`, { method: 'DELETE' }),
};
