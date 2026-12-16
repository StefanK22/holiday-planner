import fs from 'node:fs';
import { readData, writeData, dataFilePath } from '../src/store.js';
import { searchPlaces } from '../src/lookup.js';

const SEEDS = [
  { query: 'Tivoli Gardens' },
  { query: 'Nyhavn' },
  { query: 'Ny Carlsberg Glyptotek' },
  { query: 'Nationalmuseet' },
  { query: 'Rundetårn' },
  { query: 'Kongens Have' },
  { query: 'Torvehallerne' },
  { query: 'Konditori La Glace', pick: (candidate) => candidate.category === 'cafe' },
  { query: 'Bæst Copenhagen' },
  { query: 'Church of Our Saviour Copenhagen' },
  { query: 'Louisiana Museum of Modern Art' },
];

const force = process.argv.includes('--force');
if (!force && fs.existsSync(dataFilePath)) {
  console.log('Já existem dados em data/holiday.json. Usa "npm run seed -- --force" para substituir pelas sugestões iniciais.');
  process.exit(0);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const places = [];

for (const seed of SEEDS) {
  let candidates = [];
  try {
    candidates = await searchPlaces(seed.query, 4);
  } catch (error) {
    console.warn(`Falhou "${seed.query}": ${error.message}`);
  }
  const chosen = (seed.pick && candidates.find(seed.pick)) || candidates[0];
  if (!chosen) {
    console.warn(`Sem resultados para "${seed.query}".`);
    continue;
  }
  places.push({
    id: `p_seed${String(places.length + 1).padStart(2, '0')}`,
    name: chosen.name,
    category: chosen.category,
    location: chosen.location,
    city: chosen.city,
    address: chosen.address,
    lat: chosen.lat,
    lng: chosen.lng,
    image: chosen.image,
    website: chosen.website || null,
    notes: '',
    sourceUrl: null,
    createdAt: new Date().toISOString(),
  });
  console.log(`+ ${chosen.name} (${chosen.category}, ${chosen.location || chosen.city})`);
  await sleep(1100);
}

const existing = force ? { itinerary: [] } : readData();
writeData({ places, itinerary: existing.itinerary });
console.log(`${places.length} sugestões guardadas em ${dataFilePath}`);
