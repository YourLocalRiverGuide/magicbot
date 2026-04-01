import { MTGCard, ManaColor, ManaCost, CardType, Rarity } from '../types/card';

type ScryfallCard = {
  id: string;
  name: string;
  mana_cost: string;
  cmc: number;
  colors: string[];
  type_line: string;
  rarity: string;
  oracle_text: string;
  flavor_text?: string;
  artist: string;
  set: string;
  set_name: string;
  collector_number: string;
  power?: string;
  toughness?: string;
  loyalty?: string;
  image_uris?: {
    normal?: string;
    large?: string;
    png?: string;
  };
  card_faces?: Array<{
    mana_cost?: string;
    oracle_text?: string;
    image_uris?: {
      normal?: string;
      large?: string;
      png?: string;
    };
    power?: string;
    toughness?: string;
    loyalty?: string;
    type_line?: string;
  }>;
};

export class ScryfallError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = 'ScryfallError';
    this.status = status;
  }
}

const SCRYFALL_API_BASE = 'https://api.scryfall.com';

function parseManaCost(manaCostString: string | undefined): ManaCost {
  const base: ManaCost = { colorless: 0, white: 0, blue: 0, black: 0, red: 0, green: 0 };
  if (!manaCostString) return base;

  // Example: "{1}{R}{R}" or "{2}{U}"
  const tokens = manaCostString.match(/\{[^}]+\}/g) ?? [];

  for (const raw of tokens) {
    const t = raw.replace(/[{}]/g, '').toUpperCase();

    if (/^\d+$/.test(t)) {
      base.colorless += Number(t);
      continue;
    }

    // Handle simple colors. (We intentionally ignore hybrids/phyrexian/etc for now.)
    if (t === 'W') base.white += 1;
    else if (t === 'U') base.blue += 1;
    else if (t === 'B') base.black += 1;
    else if (t === 'R') base.red += 1;
    else if (t === 'G') base.green += 1;
  }

  return base;
}

function mapColors(colors: string[] | undefined): ManaColor[] {
  const c = (colors ?? []).map(x => x.toUpperCase());
  const mapped: ManaColor[] = [];

  if (c.includes('W')) mapped.push('white');
  if (c.includes('U')) mapped.push('blue');
  if (c.includes('B')) mapped.push('black');
  if (c.includes('R')) mapped.push('red');
  if (c.includes('G')) mapped.push('green');

  if (mapped.length === 0) mapped.push('colorless');
  return mapped;
}

function mapRarity(rarity: string): Rarity {
  switch (rarity) {
    case 'common':
    case 'uncommon':
    case 'rare':
    case 'mythic':
      return rarity;
    default:
      return 'special';
  }
}

function mapType(typeLine: string): { type: CardType; subtypes: string[] } {
  // Examples:
  // "Creature — Elf Warrior"
  // "Instant"
  const [left, right] = typeLine.split('—').map(s => s.trim());
  const primary = left.split(' ')[0].toLowerCase();

  const typeMap: Record<string, CardType> = {
    creature: 'creature',
    artifact: 'artifact',
    enchantment: 'enchantment',
    instant: 'instant',
    sorcery: 'sorcery',
    land: 'land',
    planeswalker: 'planeswalker',
  };

  const type = typeMap[primary] ?? 'artifact';
  const subtypes = right ? right.split(' ').filter(Boolean) : [];

  return { type, subtypes };
}

function toMaybeNumber(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

function mapScryfallToMTGCard(card: ScryfallCard): MTGCard {
  const face = card.card_faces?.[0];

  const mana_cost = face?.mana_cost ?? card.mana_cost;
  const oracle_text = face?.oracle_text ?? card.oracle_text;
  const imageUrl = face?.image_uris?.normal ?? card.image_uris?.normal ?? face?.image_uris?.png ?? card.image_uris?.png;
  const typeLine = face?.type_line ?? card.type_line;

  const { type, subtypes } = mapType(typeLine);

  return {
    id: card.id,
    name: card.name,
    manaCost: parseManaCost(mana_cost),
    convertedManaCost: card.cmc,
    colors: mapColors(card.colors),
    type,
    subtypes,
    rarity: mapRarity(card.rarity),
    power: toMaybeNumber(face?.power ?? card.power),
    toughness: toMaybeNumber(face?.toughness ?? card.toughness),
    loyalty: toMaybeNumber(face?.loyalty ?? card.loyalty),
    rulesText: oracle_text ?? '',
    flavorText: card.flavor_text,
    artist: card.artist,
    setCode: card.set.toUpperCase(),
    setName: card.set_name,
    collectorNumber: card.collector_number,
    imageUrl,
  };
}

export async function fetchCardByName(name: string): Promise<MTGCard> {
  const trimmed = name.trim();
  if (!trimmed) throw new ScryfallError('Card name is required');

  const url = `${SCRYFALL_API_BASE}/cards/named?exact=${encodeURIComponent(trimmed)}`;
  const res = await fetch(url);

  if (!res.ok) {
    let msg = `Failed to fetch card: ${res.status}`;
    try {
      const data = (await res.json()) as any;
      if (typeof data?.details === 'string') msg = data.details;
    } catch {
      // ignore
    }
    throw new ScryfallError(msg, res.status);
  }

  const data = (await res.json()) as ScryfallCard;
  return mapScryfallToMTGCard(data);
}
