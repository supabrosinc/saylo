import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  WalletRow,
  WalletTransactionRow,
  UserBankAccountRow,
} from '@/types/database.types';
import {
  getOrCreateUserWallet,
  fetchWalletTransactions,
  fetchRegisteredProfiles,
  fetchUserBankAccounts,
  isValidUuid,
} from '@/services/supabase-service';

const CONTACT_BG_COLORS = ['#DCFCE7', '#DBEAFE', '#FFEDD5', '#F3E8FF', '#FEE2E2', '#E0E7FF'];

function getContactBgColor(name?: string | null): string {
  if (!name) return '#DCFCE7';
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  return CONTACT_BG_COLORS[Math.abs(hash) % CONTACT_BG_COLORS.length];
}

export interface QuickContact {
  id: string;
  name: string;
  handle?: string;
  avatarUrl?: string | null;
  bgColor: string;
  initial: string;
}

export interface WalletCacheData {
  wallet: WalletRow | null;
  transactions: WalletTransactionRow[];
  bankAccounts: UserBankAccountRow[];
  quickContacts: QuickContact[];
  lastFetched: number;
}

const CACHED_WALLET_PREFIX = '@saylo_cached_wallet_v2_';
const CACHE_TTL_MS = 30000; // 30 seconds freshness window for background revalidation

// Global In-Memory Singletons (instant 0ms response across tab switches and navigations)
const inMemoryWallet: Record<string, WalletCacheData> = {};
const walletListeners = new Set<(userId: string, data: WalletCacheData) => void>();
let isFetchingWallet: Record<string, boolean> = {};

/**
 * Register a listener for wallet cache updates (e.g. background sync or realtime topups/transfers)
 */
export function subscribeToCachedWallet(listener: (userId: string, data: WalletCacheData) => void) {
  walletListeners.add(listener);
  return () => {
    walletListeners.delete(listener);
  };
}

function notifyWalletListeners(userId: string, data: WalletCacheData) {
  walletListeners.forEach((fn) => {
    try {
      fn(userId, data);
    } catch (err) {
      console.warn('Error in wallet cache listener:', err);
    }
  });
}

/**
 * Get cached wallet data immediately from in-memory cache (synchronous 0ms)
 */
export function getInMemoryWalletData(userId?: string): WalletCacheData | null {
  if (!userId) return null;
  return inMemoryWallet[userId] || null;
}

/**
 * Load cached wallet data from AsyncStorage or in-memory
 */
export async function loadCachedWalletData(userId: string): Promise<WalletCacheData | null> {
  if (!userId) return null;

  // 1. Fast in-memory cache
  if (inMemoryWallet[userId]) {
    return inMemoryWallet[userId];
  }

  // 2. Persistent storage
  try {
    const raw = await AsyncStorage.getItem(CACHED_WALLET_PREFIX + userId);
    if (raw) {
      const parsed: WalletCacheData = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        inMemoryWallet[userId] = parsed;
        return parsed;
      }
    }
  } catch (err) {
    console.warn('Error reading wallet cache from AsyncStorage:', err);
  }

  return null;
}

/**
 * Save wallet data to both in-memory cache and persistent storage
 */
export async function saveCachedWalletData(
  userId: string,
  updates: Partial<WalletCacheData>
): Promise<WalletCacheData> {
  const existing = inMemoryWallet[userId] || {
    wallet: null,
    transactions: [],
    bankAccounts: [],
    quickContacts: [],
    lastFetched: 0,
  };

  const updated: WalletCacheData = {
    ...existing,
    ...updates,
    lastFetched: updates.lastFetched || Date.now(),
  };

  inMemoryWallet[userId] = updated;
  notifyWalletListeners(userId, updated);

  try {
    await AsyncStorage.setItem(CACHED_WALLET_PREFIX + userId, JSON.stringify(updated));
  } catch (err) {
    console.warn('Error saving wallet cache to AsyncStorage:', err);
  }

  return updated;
}

/**
 * Fetch all wallet-related data from Supabase backend
 */
export async function fetchFullWalletData(userId: string): Promise<WalletCacheData> {
  const [walletRow, txs, profiles, banks] = await Promise.all([
    getOrCreateUserWallet(userId),
    fetchWalletTransactions(userId),
    fetchRegisteredProfiles(userId),
    fetchUserBankAccounts(userId),
  ]);

  const contacts: QuickContact[] = (profiles || [])
    .filter((p) => p.id !== userId)
    .map((p) => ({
      id: p.id,
      name: p.name,
      handle: p.handle,
      avatarUrl: p.avatar_url,
      bgColor: getContactBgColor(p.name),
      initial: (p.name?.charAt(0) || 'U').toUpperCase(),
    }));

  return {
    wallet: walletRow,
    transactions: txs || [],
    bankAccounts: banks || [],
    quickContacts: contacts,
    lastFetched: Date.now(),
  };
}

/**
 * Stale-While-Revalidate fetch for wallet data:
 * 1. Returns cached wallet data immediately (0ms).
 * 2. Only fetches from Supabase if cache is missing, stale (>30s), or forced.
 * 3. Never blocks the UI or displays loading spinners if cache exists.
 */
export async function getWalletDataWithCache(
  userId: string,
  options: { force?: boolean } = {}
): Promise<{ data: WalletCacheData; isFresh: boolean }> {
  if (!userId || !isValidUuid(userId)) {
    return {
      data: {
        wallet: null,
        transactions: [],
        bankAccounts: [],
        quickContacts: [],
        lastFetched: 0,
      },
      isFresh: true,
    };
  }

  const cached = await loadCachedWalletData(userId);
  const now = Date.now();
  const lastFetched = cached?.lastFetched || 0;
  const isStale = options.force || !cached || now - lastFetched > CACHE_TTL_MS;

  // If cache exists and is fresh, return immediately without network query!
  if (cached && !isStale) {
    return { data: cached, isFresh: true };
  }

  // If cache exists but is stale, return cache immediately and revalidate quietly in background
  if (cached && isStale) {
    if (!isFetchingWallet[userId]) {
      isFetchingWallet[userId] = true;
      fetchFullWalletData(userId)
        .then(async (fresh) => {
          await saveCachedWalletData(userId, fresh);
        })
        .catch((err) => {
          console.warn('Background refresh error in getWalletDataWithCache:', err);
        })
        .finally(() => {
          isFetchingWallet[userId] = false;
        });
    }
    return { data: cached, isFresh: false };
  }

  // If already fetching in background, return cached data while in-flight
  if (isFetchingWallet[userId]) {
    return {
      data: cached || {
        wallet: null,
        transactions: [],
        bankAccounts: [],
        quickContacts: [],
        lastFetched: 0,
      },
      isFresh: false,
    };
  }

  // Fetch in foreground only if there is no cache at all
  isFetchingWallet[userId] = true;
  try {
    const fresh = await fetchFullWalletData(userId);
    await saveCachedWalletData(userId, fresh);
    return { data: fresh, isFresh: true };
  } catch (err) {
    console.warn('Error fetching fresh wallet data in getWalletDataWithCache:', err);
    return {
      data: cached || {
        wallet: null,
        transactions: [],
        bankAccounts: [],
        quickContacts: [],
        lastFetched: 0,
      },
      isFresh: false,
    };
  } finally {
    isFetchingWallet[userId] = false;
  }
}

/**
 * Optimistically update balance in cache after top-up or transfer
 */
export async function updateCachedWalletBalance(userId: string, newBalance: number): Promise<void> {
  const current = inMemoryWallet[userId] || (await loadCachedWalletData(userId));
  if (!current) return;

  const updatedWallet = current.wallet ? { ...current.wallet, balance: newBalance } : null;
  await saveCachedWalletData(userId, {
    wallet: updatedWallet,
  });
}

/**
 * Optimistically add a new transaction to the cached list
 */
export async function addCachedTransaction(userId: string, tx: WalletTransactionRow): Promise<void> {
  const current = inMemoryWallet[userId] || (await loadCachedWalletData(userId));
  if (!current) return;

  const updatedTxs = [tx, ...current.transactions.filter((t) => t.id !== tx.id)];
  await saveCachedWalletData(userId, {
    transactions: updatedTxs,
  });
}

/**
 * Update cached bank accounts
 */
export async function updateCachedBankAccounts(
  userId: string,
  bankAccounts: UserBankAccountRow[]
): Promise<void> {
  await saveCachedWalletData(userId, {
    bankAccounts,
  });
}
