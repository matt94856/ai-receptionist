const fs = require('fs');
const path = require('path');

const CACHE_DIR = path.join(__dirname, '..', 'cache');
const CACHE_FILE = path.join(CACHE_DIR, 'calendlyCache.json');
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

function ensureCacheDir() {
  if (!fs.existsSync(CACHE_DIR)) {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
  }
}

function readCache() {
  try {
    if (!fs.existsSync(CACHE_FILE)) {
      return null;
    }
    const raw = fs.readFileSync(CACHE_FILE, 'utf8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function isCacheValid(cache) {
  if (!cache || !cache.eventTypeUri || !cache.timestamp) {
    return false;
  }
  const age = Date.now() - cache.timestamp;
  return age >= 0 && age < CACHE_TTL_MS;
}

function writeCache({ uri, name, duration }) {
  ensureCacheDir();
  const payload = {
    eventTypeUri: uri,
    eventTypeName: name,
    duration: duration ?? null,
    timestamp: Date.now(),
  };
  fs.writeFileSync(CACHE_FILE, JSON.stringify(payload, null, 2), 'utf8');
  return payload;
}

function clearCache() {
  if (fs.existsSync(CACHE_FILE)) {
    fs.unlinkSync(CACHE_FILE);
  }
}

module.exports = {
  CACHE_FILE,
  CACHE_TTL_MS,
  readCache,
  isCacheValid,
  writeCache,
  clearCache,
};
