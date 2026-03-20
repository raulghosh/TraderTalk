import fs from 'fs';
import path from 'path';

const DATA_DIR = path.join(process.cwd(), 'data');
const WATCHLIST_FILE = path.join(DATA_DIR, 'watchlist.json');

function readWatchlist() {
    try {
        if (!fs.existsSync(WATCHLIST_FILE)) return { items: [] };
        return JSON.parse(fs.readFileSync(WATCHLIST_FILE, 'utf8'));
    } catch { return { items: [] }; }
}

function writeWatchlist(data) {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(WATCHLIST_FILE, JSON.stringify(data, null, 2), 'utf8');
}

export function getWatchlist() {
    return readWatchlist().items;
}

export function addToWatchlist(symbol, note = '') {
    const data = readWatchlist();
    const sym = symbol.toUpperCase().trim();
    if (data.items.find(i => i.symbol === sym)) return { added: false, message: `${sym} already on watchlist` };
    data.items.push({ symbol: sym, note, addedAt: new Date().toISOString() });
    writeWatchlist(data);
    return { added: true, symbol: sym };
}

export function removeFromWatchlist(symbol) {
    const data = readWatchlist();
    const sym = symbol.toUpperCase().trim();
    const before = data.items.length;
    data.items = data.items.filter(i => i.symbol !== sym);
    writeWatchlist(data);
    return { removed: data.items.length < before, symbol: sym };
}
