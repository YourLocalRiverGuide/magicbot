import React, { useState, useMemo } from 'react';
import { MTGCard, ManaColor, CardType, Rarity } from '../types/card';
import CardDisplay from './CardDisplay';

interface CardSearchProps {
  cards: MTGCard[];
  onAddToCollection: (card: MTGCard) => void;
}

const CardSearch: React.FC<CardSearchProps> = ({ cards, onAddToCollection }) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedColors, setSelectedColors] = useState<ManaColor[]>([]);
  const [selectedTypes, setSelectedTypes] = useState<CardType[]>([]);
  const [selectedRarity, setSelectedRarity] = useState<Rarity[]>([]);
  const [cmcRange, setCmcRange] = useState({ min: 0, max: 20 });

  const colors: ManaColor[] = ['white', 'blue', 'black', 'red', 'green', 'colorless'];
  const types: CardType[] = ['creature', 'artifact', 'enchantment', 'instant', 'sorcery', 'land', 'planeswalker'];
  const rarities: Rarity[] = ['common', 'uncommon', 'rare', 'mythic', 'special'];

  const filteredCards = useMemo(() => {
    return cards.filter(card => {
      const matchesSearch = card.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                           card.rulesText.toLowerCase().includes(searchTerm.toLowerCase()) ||
                           card.subtypes.some(subtype => subtype.toLowerCase().includes(searchTerm.toLowerCase()));

      const matchesColors = selectedColors.length === 0 || 
                           selectedColors.some(color => card.colors.includes(color));

      const matchesTypes = selectedTypes.length === 0 || 
                         selectedTypes.includes(card.type);

      const matchesRarity = selectedRarity.length === 0 || 
                           selectedRarity.includes(card.rarity);

      const matchesCMC = card.convertedManaCost >= cmcRange.min && 
                        card.convertedManaCost <= cmcRange.max;

      return matchesSearch && matchesColors && matchesTypes && matchesRarity && matchesCMC;
    });
  }, [cards, searchTerm, selectedColors, selectedTypes, selectedRarity, cmcRange]);

  const toggleColor = (color: ManaColor) => {
    setSelectedColors(prev => 
      prev.includes(color) 
        ? prev.filter(c => c !== color)
        : [...prev, color]
    );
  };

  const toggleType = (type: CardType) => {
    setSelectedTypes(prev => 
      prev.includes(type) 
        ? prev.filter(t => t !== type)
        : [...prev, type]
    );
  };

  const toggleRarity = (rarity: Rarity) => {
    setSelectedRarity(prev => 
      prev.includes(rarity) 
        ? prev.filter(r => r !== rarity)
        : [...prev, rarity]
    );
  };

  const getColorSymbol = (color: ManaColor) => {
    const symbols = {
      white: 'W',
      blue: 'U',
      black: 'B',
      red: 'R',
      green: 'G',
      colorless: 'C'
    };
    return symbols[color];
  };

  const getColorClass = (color: ManaColor) => {
    const classes = {
      white: 'mana-white',
      blue: 'mana-blue',
      black: 'mana-black',
      red: 'mana-red',
      green: 'mana-green',
      colorless: 'mana-colorless'
    };
    return classes[color];
  };

  const clearFilters = () => {
    setSearchTerm('');
    setSelectedColors([]);
    setSelectedTypes([]);
    setSelectedRarity([]);
    setCmcRange({ min: 0, max: 20 });
  };

  return (
    <div className="p-6">
      <h2 className="text-2xl font-bold text-gray-100 mb-6">Card Search</h2>

      <div className="card-frame mb-6">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">Search</label>
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Card name, rules text, or subtype..."
              className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-gray-100"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">
              Converted Mana Cost: {cmcRange.min} - {cmcRange.max}
            </label>
            <div className="flex gap-2">
              <input
                type="range"
                min="0"
                max="20"
                value={cmcRange.min}
                onChange={(e) => setCmcRange(prev => ({ ...prev, min: parseInt(e.target.value) }))}
                className="flex-1"
              />
              <input
                type="range"
                min="0"
                max="20"
                value={cmcRange.max}
                onChange={(e) => setCmcRange(prev => ({ ...prev, max: parseInt(e.target.value) }))}
                className="flex-1"
              />
            </div>
          </div>

          <div className="flex items-end">
            <button
              onClick={clearFilters}
              className="bg-gray-600 hover:bg-gray-500 text-white px-4 py-2 rounded-lg transition-colors"
            >
              Clear Filters
            </button>
          </div>
        </div>

        <div className="mt-4">
          <div className="mb-4">
            <label className="block text-sm font-medium text-gray-300 mb-2">Colors</label>
            <div className="flex gap-2">
              {colors.map(color => (
                <button
                  key={color}
                  onClick={() => toggleColor(color)}
                  className={`mana-symbol w-8 h-8 ${getColorClass(color)} ${
                    selectedColors.includes(color) ? 'ring-2 ring-mtg-gold' : ''
                  }`}
                >
                  {getColorSymbol(color)}
                </button>
              ))}
            </div>
          </div>

          <div className="mb-4">
            <label className="block text-sm font-medium text-gray-300 mb-2">Types</label>
            <div className="flex flex-wrap gap-2">
              {types.map(type => (
                <button
                  key={type}
                  onClick={() => toggleType(type)}
                  className={`px-3 py-1 rounded-lg border transition-colors ${
                    selectedTypes.includes(type)
                      ? 'bg-mtg-blue border-mtg-blue text-white'
                      : 'bg-gray-700 border-gray-600 text-gray-300 hover:border-gray-500'
                  }`}
                >
                  {type}
                </button>
              ))}
            </div>
          </div>

          <div className="mb-4">
            <label className="block text-sm font-medium text-gray-300 mb-2">Rarity</label>
            <div className="flex flex-wrap gap-2">
              {rarities.map(rarity => (
                <button
                  key={rarity}
                  onClick={() => toggleRarity(rarity)}
                  className={`px-3 py-1 rounded-lg border transition-colors ${
                    selectedRarity.includes(rarity)
                      ? 'bg-mtg-green border-mtg-green text-white'
                      : 'bg-gray-700 border-gray-600 text-gray-300 hover:border-gray-500'
                  }`}
                >
                  {rarity.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="mb-4 text-gray-300">
        Found {filteredCards.length} cards
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {filteredCards.map(card => (
          <div key={card.id}>
            <CardDisplay card={card} />
            <button
              onClick={() => onAddToCollection(card)}
              className="w-full mt-2 bg-mtg-green hover:bg-green-600 text-white px-3 py-1 rounded-lg transition-colors text-sm"
            >
              Add to Collection
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

export default CardSearch;
