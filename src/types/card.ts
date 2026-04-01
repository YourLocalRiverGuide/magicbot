export type ManaColor = 'white' | 'blue' | 'black' | 'red' | 'green' | 'colorless';

export type Rarity = 'common' | 'uncommon' | 'rare' | 'mythic' | 'special';

export type CardType = 'creature' | 'artifact' | 'enchantment' | 'instant' | 'sorcery' | 'land' | 'planeswalker';

export interface ManaCost {
  colorless: number;
  white: number;
  blue: number;
  black: number;
  red: number;
  green: number;
}

export interface MTGCard {
  id: string;
  name: string;
  manaCost: ManaCost;
  convertedManaCost: number;
  colors: ManaColor[];
  type: CardType;
  subtypes: string[];
  rarity: Rarity;
  power?: number;
  toughness?: number;
  loyalty?: number;
  rulesText: string;
  flavorText?: string;
  artist: string;
  setCode: string;
  setName: string;
  collectorNumber: string;
  imageUrl?: string;
}

export interface CollectionCard extends MTGCard {
  quantity: number;
  foilQuantity: number;
  condition: 'mint' | 'near_mint' | 'excellent' | 'good' | 'fair' | 'poor';
  acquisitionDate: string;
  acquisitionPrice?: number;
}

export interface Deck {
  id: string;
  name: string;
  description: string;
  format: 'standard' | 'modern' | 'legacy' | 'vintage' | 'commander' | 'pauper';
  cards: DeckCard[];
  sideboard?: DeckCard[];
  createdAt: string;
  updatedAt: string;
}

export interface DeckCard {
  card: MTGCard;
  quantity: number;
  isCommander?: boolean;
}
