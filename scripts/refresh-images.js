import { readData, mutateData, dataFilePath } from '../src/store.js';
import { searchPlaces, websiteImage } from '../src/lookup.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const force = process.argv.includes('--force');

function distanceMeters(lat1, lng1, lat2, lng2) {
  const toRad = (degrees) => (degrees * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function nearestCandidate(candidates, place) {
  if (!candidates.length) return null;
  if (place.lat == null || place.lng == null || !Number.isFinite(place.lat) || !Number.isFinite(place.lng)) return candidates[0];
  const sorted = [...candidates].sort(
    (a, b) => distanceMeters(place.lat, place.lng, a.lat, a.lng) - distanceMeters(place.lat, place.lng, b.lat, b.lng),
  );
  const best = sorted[0];
  return distanceMeters(place.lat, place.lng, best.lat, best.lng) <= 500 ? best : null;
}

const places = readData().places.filter((place) => force || !place.image);
if (!places.length) {
  console.log('Todos os lugares já têm imagem.');
  process.exit(0);
}

let updated = 0;

for (const place of places) {
  let image = null;
  let website = place.website || null;

  let candidates = [];
  try {
    candidates = await searchPlaces(place.name, 5);
  } catch (error) {
    console.warn(`(${place.name}) ${error.message}`);
  }
  const match = nearestCandidate(candidates, place);
  if (match) {
    image = match.image || null;
    if (!website && match.website) website = match.website;
  }

  await sleep(1100);

  if (!image && website) image = await websiteImage(website);

  if (!image) {
    console.log(`- ${place.name}: sem imagem encontrada`);
    continue;
  }

  mutateData((data) => {
    const target = data.places.find((item) => item.id === place.id);
    if (!target) return;
    target.image = image;
    if (website && !target.website) target.website = website;
  });
  updated += 1;
  console.log(`+ ${place.name}`);
  console.log(`  imagem: ${image}`);
  if (website) console.log(`  website: ${website}`);
}

console.log(`\n${updated} de ${places.length} lugares atualizados em ${dataFilePath}`);
