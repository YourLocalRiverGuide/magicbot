import React from 'react';
import { CollectionCard, Deck } from '../types/card';

interface StatisticsProps {
  collection: CollectionCard[];
  decks: Deck[];
}

const Statistics: React.FC<StatisticsProps> = ({ collection, decks }) => {
  const getTotalCards = () => {
    return collection.reduce((total, card) => total + card.quantity + card.foilQuantity, 0);
  };

  const getTotalValue = () => {
    return collection.reduce((total, card) => {
      const cardValue = (card.acquisitionPrice || 0) * (card.quantity + card.foilQuantity);
      return total + cardValue;
    }, 0);
  };

  const getUniqueCards = () => collection.length;

  const getRarityDistribution = () => {
    const distribution: { [key: string]: number } = {};
    collection.forEach(card => {
      distribution[card.rarity] = (distribution[card.rarity] || 0) + card.quantity + card.foilQuantity;
    });
    return distribution;
  };

  const getColorDistribution = () => {
    const distribution: { [key: string]: number } = {};
    collection.forEach(card => {
      card.colors.forEach(color => {
        distribution[color] = (distribution[color] || 0) + card.quantity + card.foilQuantity;
      });
    });
    return distribution;
  };

  const getTypeDistribution = () => {
    const distribution: { [key: string]: number } = {};
    collection.forEach(card => {
      distribution[card.type] = (distribution[card.type] || 0) + card.quantity + card.foilQuantity;
    });
    return distribution;
  };

  const getConditionDistribution = () => {
    const distribution: { [key: string]: number } = {};
    collection.forEach(card => {
      distribution[card.condition] = (distribution[card.condition] || 0) + card.quantity + card.foilQuantity;
    });
    return distribution;
  };

  const getMostValuableCards = () => {
    return collection
      .filter(card => card.acquisitionPrice && card.acquisitionPrice > 0)
      .sort((a, b) => (b.acquisitionPrice || 0) - (a.acquisitionPrice || 0))
      .slice(0, 5);
  };

  const getDeckStatistics = () => {
    return {
      totalDecks: decks.length,
      formats: decks.reduce((acc, deck) => {
        acc[deck.format] = (acc[deck.format] || 0) + 1;
        return acc;
      }, {} as { [key: string]: number })
    };
  };

  const rarityDist = getRarityDistribution();
  const colorDist = getColorDistribution();
  const typeDist = getTypeDistribution();
  const conditionDist = getConditionDistribution();
  const valuableCards = getMostValuableCards();
  const deckStats = getDeckStatistics();

  const getRarityColor = (rarity: string) => {
    switch (rarity) {
      case 'common': return 'bg-gray-400';
      case 'uncommon': return 'bg-green-400';
      case 'rare': return 'bg-blue-400';
      case 'mythic': return 'bg-orange-400';
      case 'special': return 'bg-purple-400';
      default: return 'bg-gray-400';
    }
  };

  const getColorClass = (color: string) => {
    switch (color) {
      case 'white': return 'bg-mtg-white';
      case 'blue': return 'bg-mtg-blue';
      case 'black': return 'bg-mtg-black';
      case 'red': return 'bg-mtg-red';
      case 'green': return 'bg-mtg-green';
      case 'colorless': return 'bg-mtg-colorless';
      default: return 'bg-gray-400';
    }
  };

  return (
    <div className="p-6">
      <h2 className="text-2xl font-bold text-gray-100 mb-6">Collection Statistics</h2>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <div className="card-frame">
          <h3 className="text-lg font-semibold text-gray-100">Total Cards</h3>
          <p className="text-3xl font-bold text-mtg-gold">{getTotalCards()}</p>
        </div>
        <div className="card-frame">
          <h3 className="text-lg font-semibold text-gray-100">Unique Cards</h3>
          <p className="text-3xl font-bold text-mtg-blue">{getUniqueCards()}</p>
        </div>
        <div className="card-frame">
          <h3 className="text-lg font-semibold text-gray-100">Total Value</h3>
          <p className="text-3xl font-bold text-mtg-green">${getTotalValue().toFixed(2)}</p>
        </div>
        <div className="card-frame">
          <h3 className="text-lg font-semibold text-gray-100">Decks Built</h3>
          <p className="text-3xl font-bold text-mtg-red">{deckStats.totalDecks}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
        <div className="card-frame">
          <h3 className="text-lg font-semibold text-gray-100 mb-4">Rarity Distribution</h3>
          <div className="space-y-2">
            {Object.entries(rarityDist).map(([rarity, count]) => (
              <div key={rarity} className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className={`w-4 h-4 rounded ${getRarityColor(rarity)}`}></div>
                  <span className="text-gray-300 capitalize">{rarity}</span>
                </div>
                <span className="text-gray-100 font-semibold">{count}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="card-frame">
          <h3 className="text-lg font-semibold text-gray-100 mb-4">Color Distribution</h3>
          <div className="space-y-2">
            {Object.entries(colorDist).map(([color, count]) => (
              <div key={color} className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className={`w-4 h-4 rounded ${getColorClass(color)}`}></div>
                  <span className="text-gray-300 capitalize">{color}</span>
                </div>
                <span className="text-gray-100 font-semibold">{count}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="card-frame">
          <h3 className="text-lg font-semibold text-gray-100 mb-4">Card Types</h3>
          <div className="space-y-2">
            {Object.entries(typeDist).map(([type, count]) => (
              <div key={type} className="flex items-center justify-between">
                <span className="text-gray-300 capitalize">{type}</span>
                <span className="text-gray-100 font-semibold">{count}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="card-frame">
          <h3 className="text-lg font-semibold text-gray-100 mb-4">Condition Distribution</h3>
          <div className="space-y-2">
            {Object.entries(conditionDist).map(([condition, count]) => (
              <div key={condition} className="flex items-center justify-between">
                <span className="text-gray-300 capitalize">{condition.replace('_', ' ')}</span>
                <span className="text-gray-100 font-semibold">{count}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {valuableCards.length > 0 && (
        <div className="card-frame mb-8">
          <h3 className="text-lg font-semibold text-gray-100 mb-4">Most Valuable Cards</h3>
          <div className="space-y-2">
            {valuableCards.map(card => (
              <div key={card.id} className="flex items-center justify-between">
                <div>
                  <span className="text-gray-100 font-medium">{card.name}</span>
                  <span className="text-gray-400 ml-2">({card.quantity + card.foilQuantity}x)</span>
                </div>
                <span className="text-mtg-gold font-semibold">
                  ${((card.acquisitionPrice || 0) * (card.quantity + card.foilQuantity)).toFixed(2)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {deckStats.totalDecks > 0 && (
        <div className="card-frame">
          <h3 className="text-lg font-semibold text-gray-100 mb-4">Deck Formats</h3>
          <div className="space-y-2">
            {Object.entries(deckStats.formats).map(([format, count]) => (
              <div key={format} className="flex items-center justify-between">
                <span className="text-gray-300 capitalize">{format}</span>
                <span className="text-gray-100 font-semibold">{count} decks</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default Statistics;
