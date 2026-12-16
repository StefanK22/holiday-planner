import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = path.join(ROOT, 'data');
const DATA_FILE = path.join(DATA_DIR, 'holiday.json');

function emptyData() {
  return { places: [], itinerary: [] };
}

export function readData() {
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      places: Array.isArray(parsed.places) ? parsed.places : [],
      itinerary: Array.isArray(parsed.itinerary) ? parsed.itinerary : [],
    };
  } catch (error) {
    if (error.code === 'ENOENT') return emptyData();
    throw error;
  }
}

export function writeData(data) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${DATA_FILE}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  fs.renameSync(tmp, DATA_FILE);
}

export function mutateData(change) {
  const data = readData();
  const result = change(data);
  writeData(data);
  return result;
}

export const dataFilePath = DATA_FILE;
