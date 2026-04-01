import React from 'react';
import { MTGCard } from '../types/card';
import ManaCostDisplay from './ManaCost';

interface CardDisplayProps {
  card: MTGCard;
  onClick?: () => void;
  showQuantity?: boolean;
  quantity?: number;
  foilQuantity?: number;
}

const CardDisplay: React.FC<CardDisplayProps> = ({ 
  card, 
  onClick, 
  showQuantity = false, 
  quantity = 0, 
  foilQuantity = 0 
}) => {
  const getRarityColor = (rarity: string) => {
    switch (rarity) {
      case 'common': return 'text-gray-400';
      case 'uncommon': return 'text-green-400';
      case 'rare': return 'text-blue-400';
      case 'mythic': return 'text-orange-400';
      case 'special': return 'text-purple-400';
      default: return 'text-gray-400';
    }
  };

  const getTypeColor = (type: string) => {
    switch (type) {
      case 'creature': return 'text-orange-300';
      case 'artifact': return 'text-gray-300';
      case 'enchantment': return 'text-purple-300';
      case 'instant': return 'text-red-300';
      case 'sorcery': return 'text-blue-300';
      case 'land': return 'text-green-300';
      case 'planeswalker': return 'text-yellow-300';
      default: return 'text-gray-300';
    }
  };

  const renderStats = () => {
    if (card.type === 'creature' && card.power !== undefined && card.toughness !== undefined) {
      return (
        <div className="text-right font-bold text-lg">
          {card.power}/{card.toughness}
        </div>
      );
    }
    if (card.type === 'planeswalker' && card.loyalty !== undefined) {
      return (
        <div className="text-right font-bold text-lg">
          {card.loyalty}
        </div>
      );
    }
    return null;
  };

  return (
    <div 
      className="card-frame cursor-pointer hover:border-mtg-gold transition-all duration-200"
      onClick={onClick}
    >
      {card.imageUrl && (
        <div className="mb-3">
          <img
            src={card.imageUrl}
            alt={card.name}
            className="w-full h-auto rounded-md"
            loading="lazy"
          />
        </div>
      )}

      <div className="flex justify-between items-start mb-2">
        <h3 className="font-bold text-lg text-gray-100">{card.name}</h3>
        {renderStats()}
      </div>
      
      <div className="flex items-center gap-2 mb-2">
        <ManaCostDisplay manaCost={card.manaCost} size="small" />
        <span className={`text-sm ${getRarityColor(card.rarity)}`}>
          {card.rarity.toUpperCase()}
        </span>
      </div>

      <div className="mb-2">
        <span className={`text-sm font-semibold ${getTypeColor(card.type)}`}>
          {card.type}
        </span>
        {card.subtypes.length > 0 && (
          <span className="text-sm text-gray-400 ml-1">
            — {card.subtypes.join(' ')}
          </span>
        )}
      </div>

      <div className="text-sm text-gray-300 mb-2 min-h-[3rem]">
        {card.rulesText}
      </div>

      {card.flavorText && (
        <div className="text-xs text-gray-400 italic mb-2">
          {card.flavorText}
        </div>
      )}

      <div className="text-xs text-gray-500 mb-2">
        {card.setName} — {card.artist}
      </div>

      {showQuantity && (quantity > 0 || foilQuantity > 0) && (
        <div className="flex justify-between text-sm">
          <span className="text-gray-300">
            Normal: {quantity}
          </span>
          {foilQuantity > 0 && (
            <span className="text-mtg-gold">
              Foil: {foilQuantity}
            </span>
          )}
        </div>
      )}
    </div>
  );
};

export default CardDisplay;
