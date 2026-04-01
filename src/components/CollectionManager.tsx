import React, { useState } from 'react';
import { CollectionCard } from '../types/card';
import CardDisplay from './CardDisplay';

interface CollectionManagerProps {
  collection: CollectionCard[];
  onUpdateCard: (cardId: string, updates: Partial<CollectionCard>) => void;
  onRemoveCard: (cardId: string) => void;
}

const CollectionManager: React.FC<CollectionManagerProps> = ({
  collection,
  onUpdateCard,
  onRemoveCard
}) => {
  const [selectedCard, setSelectedCard] = useState<CollectionCard | null>(null);

  const getTotalValue = () => {
    return collection.reduce((total, card) => {
      const cardValue = (card.acquisitionPrice || 0) * (card.quantity + card.foilQuantity);
      return total + cardValue;
    }, 0);
  };

  const getTotalCards = () => {
    return collection.reduce((total, card) => total + card.quantity + card.foilQuantity, 0);
  };

  const getUniqueCards = () => collection.length;

  return (
    <div className="p-6">
      <div className="mb-6">
        <h2 className="text-2xl font-bold text-gray-100 mb-4">Card Collection</h2>
        
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
          <div className="card-frame">
            <h3 className="text-lg font-semibold text-gray-100">Total Cards</h3>
            <p className="text-2xl font-bold text-mtg-gold">{getTotalCards()}</p>
          </div>
          <div className="card-frame">
            <h3 className="text-lg font-semibold text-gray-100">Unique Cards</h3>
            <p className="text-2xl font-bold text-mtg-blue">{getUniqueCards()}</p>
          </div>
          <div className="card-frame">
            <h3 className="text-lg font-semibold text-gray-100">Total Value</h3>
            <p className="text-2xl font-bold text-mtg-green">${getTotalValue().toFixed(2)}</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {collection.map((card) => (
          <CardDisplay
            key={card.id}
            card={card}
            showQuantity={true}
            quantity={card.quantity}
            foilQuantity={card.foilQuantity}
            onClick={() => setSelectedCard(card)}
          />
        ))}
      </div>

      {selectedCard && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
          <div className="bg-gray-800 rounded-lg p-6 max-w-2xl w-full max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-start mb-4">
              <h3 className="text-xl font-bold text-gray-100">{selectedCard.name}</h3>
              <button
                onClick={() => setSelectedCard(null)}
                className="text-gray-400 hover:text-gray-200"
              >
                ✕
              </button>
            </div>

            <CardDisplay card={selectedCard} showQuantity={true} quantity={selectedCard.quantity} foilQuantity={selectedCard.foilQuantity} />

            <div className="mt-4 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-1">Normal Quantity</label>
                <input
                  type="number"
                  min="0"
                  value={selectedCard.quantity}
                  onChange={(e) => onUpdateCard(selectedCard.id, { quantity: parseInt(e.target.value) || 0 })}
                  className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-gray-100"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-300 mb-1">Foil Quantity</label>
                <input
                  type="number"
                  min="0"
                  value={selectedCard.foilQuantity}
                  onChange={(e) => onUpdateCard(selectedCard.id, { foilQuantity: parseInt(e.target.value) || 0 })}
                  className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-gray-100"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-300 mb-1">Condition</label>
                <select
                  value={selectedCard.condition}
                  onChange={(e) => onUpdateCard(selectedCard.id, { condition: e.target.value as any })}
                  className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-gray-100"
                >
                  <option value="mint">Mint</option>
                  <option value="near_mint">Near Mint</option>
                  <option value="excellent">Excellent</option>
                  <option value="good">Good</option>
                  <option value="fair">Fair</option>
                  <option value="poor">Poor</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-300 mb-1">Acquisition Price ($)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={selectedCard.acquisitionPrice || ''}
                  onChange={(e) => onUpdateCard(selectedCard.id, { acquisitionPrice: parseFloat(e.target.value) || undefined })}
                  className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-gray-100"
                />
              </div>

              <div className="flex gap-2">
                <button
                  onClick={() => onRemoveCard(selectedCard.id)}
                  className="bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded-lg transition-colors"
                >
                  Remove from Collection
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default CollectionManager;
