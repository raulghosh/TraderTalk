import { readFileSync, writeFileSync, existsSync } from 'fs';
import { join } from 'path';

const PROFILE_FILE = join(process.cwd(), 'data', 'profile.json');

const DEFAULT_PROFILE = {
    username: 'admin',
    name: '',
    email: '',
    phone: '',
    address: { street: '', city: '', state: '', zip: '' },
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
};

export function readProfile() {
    try {
        if (!existsSync(PROFILE_FILE)) return { ...DEFAULT_PROFILE };
        return JSON.parse(readFileSync(PROFILE_FILE, 'utf8'));
    } catch {
        return { ...DEFAULT_PROFILE };
    }
}

export function updateProfile(data) {
    const current = readProfile();
    const updated = {
        ...current,
        ...data,
        address:   { ...current.address, ...(data.address || {}) },
        updatedAt: new Date().toISOString(),
    };
    writeFileSync(PROFILE_FILE, JSON.stringify(updated, null, 2));
    return updated;
}
