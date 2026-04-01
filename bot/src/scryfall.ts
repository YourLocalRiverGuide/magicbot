import fetch from 'node-fetch';

export type ScryfallCard = {
  id: string;
  name: string;
  scryfall_uri: string;
  prices?: {
    usd?: string | null;
    usd_foil?: string | null;
  };
  image_uris?: {
    small?: string;
    normal?: string;
    large?: string;
    png?: string;
    art_crop?: string;
    border_crop?: string;
  };
  card_faces?: Array<{
    name: string;
    image_uris?: ScryfallCard['image_uris'];
  }>;
};

const cardCache = new Map<string, ScryfallCard>();

async function sleep(ms: number): Promise<void> {
  await new Promise((r) => setTimeout(r, ms));
}

async function fetchJsonWithTimeout(url: string, timeoutMs: number): Promise<unknown> {
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'mtg-trade-bot/1.0'
      },
      signal: controller.signal
    });

    if (!res.ok) {
      const text = await res.text();
      if (res.status === 404) throw new Error('Scryfall: card not found');
      throw new Error(`Scryfall lookup failed: ${res.status} ${text}`);
    }

    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

export async function lookupCardByName(cardName: string): Promise<ScryfallCard> {
  const key = cardName.trim().toLowerCase();
  if (!key) throw new Error('Card name is empty');
  const cached = cardCache.get(key);
  if (cached) return cached;

  const url = new URL('https://api.scryfall.com/cards/named');
  url.searchParams.set('fuzzy', cardName);

  const timeoutMs = 8_000;
  const retries = 2;
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const json = await fetchJsonWithTimeout(url.toString(), timeoutMs);
      const card = json as ScryfallCard;
      cardCache.set(key, card);
      return card;
    } catch (e) {
      lastErr = e;
      if (attempt < retries) {
        await sleep(350 * (attempt + 1));
        continue;
      }
      if (lastErr instanceof Error && /card not found/i.test(lastErr.message)) {
        throw new Error(`Card not found: ${cardName}`);
      }
      throw lastErr instanceof Error ? lastErr : new Error('Scryfall lookup failed');
    }
  }

  throw new Error('Scryfall lookup failed');
}

export function getBestImageUrl(card: ScryfallCard): string | undefined {
  return (
    card.image_uris?.large ||
    card.image_uris?.png ||
    card.image_uris?.normal ||
    card.card_faces?.[0]?.image_uris?.normal ||
    card.card_faces?.[0]?.image_uris?.large ||
    card.card_faces?.[0]?.image_uris?.png
  );
}

export function getRoughUsdPrice(card: ScryfallCard, isFoil: boolean): number | undefined {
  const raw = isFoil ? card.prices?.usd_foil : card.prices?.usd;
  if (!raw) return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
}
