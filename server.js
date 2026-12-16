import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { HOLIDAY, CATEGORIES, publicConfig } from './src/config.js';
import { readData, mutateData, dataFilePath } from './src/store.js';
import { resolveInput, validCoordinates, websiteImage } from './src/lookup.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;

const CATEGORY_IDS = new Set(CATEGORIES.map((category) => category.id));
const DAY_IDS = new Set(HOLIDAY.days.map((day) => day.id));
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const newId = (prefix) => `${prefix}_${crypto.randomBytes(5).toString('hex')}`;
const cleanText = (value, max = 300) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

function cleanUrl(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

function cleanCategory(value) {
  return CATEGORY_IDS.has(value) ? value : 'outro';
}

function parseCoordinatesFromBody(body) {
  const hasLat = 'lat' in body;
  const hasLng = 'lng' in body;
  if (!hasLat && !hasLng) return undefined;
  const latEmpty = body.lat === null || body.lat === undefined || body.lat === '';
  const lngEmpty = body.lng === null || body.lng === undefined || body.lng === '';
  if (latEmpty && lngEmpty) return { lat: null, lng: null };
  if (latEmpty || lngEmpty) throw new HttpError(400, 'Indica a latitude e a longitude em conjunto.');
  const lat = Number(body.lat);
  const lng = Number(body.lng);
  if (!validCoordinates(lat, lng)) throw new HttpError(400, 'As coordenadas não são válidas.');
  return { lat, lng };
}

function cleanTime(value) {
  const time = cleanText(value, 5);
  if (!time) return '';
  if (!TIME_RE.test(time)) throw new HttpError(400, 'A hora tem de estar no formato HH:MM.');
  return time;
}

function cleanDay(value) {
  if (!DAY_IDS.has(value)) throw new HttpError(400, 'Escolhe um dia válido das férias.');
  return value;
}

function cleanPlaceFields(body) {
  const place = {};
  if ('name' in body) place.name = cleanText(body.name, 120);
  if ('category' in body) place.category = cleanCategory(body.category);
  if ('location' in body) place.location = cleanText(body.location, 80);
  if ('city' in body) place.city = cleanText(body.city, 80);
  if ('address' in body) place.address = cleanText(body.address, 300);
  if ('notes' in body) place.notes = cleanText(body.notes, 500);
  if ('image' in body) place.image = cleanUrl(body.image);
  if ('website' in body) place.website = cleanUrl(body.website);
  if ('sourceUrl' in body) place.sourceUrl = cleanUrl(body.sourceUrl);
  const coords = parseCoordinatesFromBody(body);
  if (coords !== undefined) {
    place.lat = coords.lat;
    place.lng = coords.lng;
  }
  return place;
}

const wrap = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);

const app = express();
app.use(express.json({ limit: '100kb' }));
app.use((req, res, next) => {
  if (req.path !== '/api.php') return next();
  const route = typeof req.query.route === 'string' ? req.query.route : '';
  const id = typeof req.query.id === 'string' ? req.query.id : '';
  const override = typeof req.query._method === 'string' ? req.query._method.toUpperCase() : '';
  if (req.method === 'POST' && (override === 'PATCH' || override === 'DELETE')) {
    req.method = override;
  }
  const endpoints = { holiday: 'holiday', resolve: 'resolve', places: 'places', itinerary: 'itinerary' };
  const endpoint = endpoints[route];
  if (!endpoint || (id && route !== 'places' && route !== 'itinerary')) {
    return res.status(404).json({ error: 'Rota não encontrada.' });
  }
  const params = new URLSearchParams(req.query);
  params.delete('route');
  params.delete('id');
  params.delete('_method');
  const qs = params.toString();
  req.url = `/api/${endpoint}${id ? `/${encodeURIComponent(id)}` : ''}${qs ? `?${qs}` : ''}`;
  next();
});
app.use(express.static(path.join(ROOT, 'public')));

app.get('/api/holiday', (req, res) => {
  const data = readData();
  res.json({ ...data, config: publicConfig() });
});

app.post('/api/resolve', wrap(async (req, res) => {
  const input = cleanText(req.body?.input, 1000);
  if (!input) throw new HttpError(400, 'Escreve ou cola um lugar para procurar.');
  try {
    const result = await resolveInput(input);
    res.json(result);
  } catch (error) {
    throw new HttpError(502, error.message || 'Não foi possível procurar esse lugar. Tenta novamente.');
  }
}));

app.post('/api/places', wrap(async (req, res) => {
  const body = req.body || {};
  const fields = cleanPlaceFields(body);
  if (!fields.name) throw new HttpError(400, 'O nome do lugar é obrigatório.');
  let image = fields.image || null;
  if (!image && fields.website) image = await websiteImage(fields.website);
  const place = {
    id: newId('p'),
    name: fields.name,
    category: fields.category || 'outro',
    location: fields.location || '',
    city: fields.city || '',
    address: fields.address || '',
    lat: fields.lat ?? null,
    lng: fields.lng ?? null,
    image,
    website: fields.website || null,
    notes: fields.notes || '',
    sourceUrl: fields.sourceUrl || null,
    createdAt: new Date().toISOString(),
  };
  mutateData((data) => data.places.unshift(place));
  res.status(201).json(place);
}));

app.patch('/api/places/:id', wrap(async (req, res) => {
  const body = req.body || {};
  const fields = cleanPlaceFields(body);
  if ('name' in fields && !fields.name) throw new HttpError(400, 'O nome do lugar é obrigatório.');
  const snapshot = readData().places.find((item) => item.id === req.params.id);
  if (!snapshot) throw new HttpError(404, 'Lugar não encontrado.');
  let fetchedImage = null;
  const nextImage = 'image' in fields ? fields.image : snapshot.image;
  const nextWebsite = 'website' in fields ? fields.website : snapshot.website;
  if (!nextImage && nextWebsite && ('website' in fields || 'image' in fields)) {
    fetchedImage = await websiteImage(nextWebsite);
  }
  const updated = mutateData((data) => {
    const place = data.places.find((item) => item.id === req.params.id);
    if (!place) throw new HttpError(404, 'Lugar não encontrado.');
    Object.assign(place, fields);
    if (fetchedImage) place.image = fetchedImage;
    return place;
  });
  res.json(updated);
}));

app.delete('/api/places/:id', (req, res) => {
  mutateData((data) => {
    const index = data.places.findIndex((item) => item.id === req.params.id);
    if (index === -1) throw new HttpError(404, 'Lugar não encontrado.');
    data.places.splice(index, 1);
    data.itinerary = data.itinerary.filter((item) => item.placeId !== req.params.id);
  });
  res.json({ ok: true });
});

app.post('/api/itinerary', (req, res) => {
  const body = req.body || {};
  const day = cleanDay(body.day);
  const time = cleanTime(body.time);
  const note = cleanText(body.note, 500);
  const item = mutateData((data) => {
    const entry = { id: newId('i'), day, time, note, placeId: null, title: '', createdAt: new Date().toISOString() };
    if (body.placeId) {
      const place = data.places.find((candidate) => candidate.id === body.placeId);
      if (!place) throw new HttpError(404, 'A sugestão escolhida já não existe.');
      entry.placeId = place.id;
    } else {
      entry.title = cleanText(body.title, 120);
      if (!entry.title) throw new HttpError(400, 'Dá um título à atividade ou escolhe uma sugestão.');
    }
    data.itinerary.push(entry);
    return entry;
  });
  res.status(201).json(item);
});

app.patch('/api/itinerary/:id', (req, res) => {
  const body = req.body || {};
  const updated = mutateData((data) => {
    const item = data.itinerary.find((entry) => entry.id === req.params.id);
    if (!item) throw new HttpError(404, 'Atividade não encontrada.');
    if ('day' in body) item.day = cleanDay(body.day);
    if ('time' in body) item.time = cleanTime(body.time);
    if ('note' in body) item.note = cleanText(body.note, 500);
    if (!item.placeId && 'title' in body) {
      const title = cleanText(body.title, 120);
      if (!title) throw new HttpError(400, 'Dá um título à atividade.');
      item.title = title;
    }
    return item;
  });
  res.json(updated);
});

app.delete('/api/itinerary/:id', (req, res) => {
  mutateData((data) => {
    const index = data.itinerary.findIndex((entry) => entry.id === req.params.id);
    if (index === -1) throw new HttpError(404, 'Atividade não encontrada.');
    data.itinerary.splice(index, 1);
  });
  res.json({ ok: true });
});

app.use('/api', (req, res) => {
  res.status(404).json({ error: 'Rota não encontrada.' });
});

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error instanceof HttpError) {
    return res.status(error.status).json({ error: error.message });
  }
  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Pedido inválido.' });
  }
  console.error(error);
  return res.status(500).json({ error: 'Ocorreu um erro inesperado. Tenta novamente.' });
});

app.listen(PORT, () => {
  console.log(`Copenhaga · Férias de inverno → http://localhost:${PORT}`);
  console.log(`Dados guardados em ${dataFilePath}`);
});
