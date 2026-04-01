import React, { useMemo, useState } from 'react';
import { Deck, DeckCard, MTGCard } from '../types/card';
import CardDisplay from './CardDisplay';

interface DeckBuilderProps {
  availableCards: MTGCard[];
  onSaveDeck: (deck: Deck) => void;
}

const DeckBuilder: React.FC<DeckBuilderProps> = ({ availableCards, onSaveDeck }) => {
  const [deckName, setDeckName] = useState('');
  const [deckDescription, setDeckDescription] = useState('');
  const [deckFormat, setDeckFormat] = useState<Deck['format']>('standard');
  const [mainDeck, setMainDeck] = useState<DeckCard[]>([]);
  const [sideboard, setSideboard] = useState<DeckCard[]>([]);
  const [availableSearch, setAvailableSearch] = useState('');

  const formats: Deck['format'][] = ['standard', 'modern', 'legacy', 'vintage', 'commander', 'pauper'];

  const getDeckSize = () => {
    switch (deckFormat) {
      case 'commander': return 100;
      case 'standard':
      case 'modern':
      case 'pauper': return 60;
      case 'legacy':
      case 'vintage': return 60;
      default: return 60;
    }
  };

  const getSideboardSize = () => {
    return deckFormat === 'commander' ? 0 : 15;
  };

  const addCardToMainDeck = (card: MTGCard) => {
    const existingCard = mainDeck.find(dc => dc.card.id === card.id);
    const maxCopies = deckFormat === 'commander' ? 1 : 4;
    
    if (existingCard && existingCard.quantity >= maxCopies) {
      alert(`Maximum ${maxCopies} copies allowed in ${deckFormat}`);
      return;
    }

    if (mainDeck.reduce((sum, dc) => sum + dc.quantity, 0) >= getDeckSize()) {
      alert(`Main deck is full (${getDeckSize()} cards)`);
      return;
    }

    if (existingCard) {
      setMainDeck(prev => prev.map(dc => 
        dc.card.id === card.id 
          ? { ...dc, quantity: dc.quantity + 1 }
          : dc
      ));
    } else {
      setMainDeck(prev => [...prev, { card, quantity: 1 }]);
    }
  };

  const addCardToSideboard = (card: MTGCard) => {
    if (deckFormat === 'commander') {
      alert('Commander format does not use sideboards');
      return;
    }

    const existingCard = sideboard.find(dc => dc.card.id === card.id);
    const maxCopies = 4;
    
    if (existingCard && existingCard.quantity >= maxCopies) {
      alert(`Maximum ${maxCopies} copies allowed in sideboard`);
      return;
    }

    if (sideboard.reduce((sum, dc) => sum + dc.quantity, 0) >= getSideboardSize()) {
      alert(`Sideboard is full (${getSideboardSize()} cards)`);
      return;
    }

    if (existingCard) {
      setSideboard(prev => prev.map(dc => 
        dc.card.id === card.id 
          ? { ...dc, quantity: dc.quantity + 1 }
          : dc
      ));
    } else {
      setSideboard(prev => [...prev, { card, quantity: 1 }]);
    }
  };

  const updateCardQuantity = (deckCard: DeckCard, newQuantity: number, isSideboard: boolean) => {
    if (newQuantity <= 0) {
      if (isSideboard) {
        setSideboard(prev => prev.filter(dc => dc.card.id !== deckCard.card.id));
      } else {
        setMainDeck(prev => prev.filter(dc => dc.card.id !== deckCard.card.id));
      }
    } else {
      const deckCards = isSideboard ? sideboard : mainDeck;
      const currentTotal = deckCards.reduce((sum, dc) => sum + dc.quantity, 0);
      const deckSize = isSideboard ? getSideboardSize() : getDeckSize();
      const quantityChange = newQuantity - deckCard.quantity;

      if (currentTotal + quantityChange > deckSize) {
        alert(`${isSideboard ? 'Sideboard' : 'Main deck'} would exceed size limit`);
        return;
      }

      if (isSideboard) {
        setSideboard(prev => prev.map(dc => 
          dc.card.id === deckCard.card.id 
            ? { ...dc, quantity: newQuantity }
            : dc
        ));
      } else {
        setMainDeck(prev => prev.map(dc => 
          dc.card.id === deckCard.card.id 
            ? { ...dc, quantity: newQuantity }
            : dc
        ));
      }
    }
  };

  const saveDeck = () => {
    if (!deckName.trim()) {
      alert('Please enter a deck name');
      return;
    }

    if (mainDeck.reduce((sum, dc) => sum + dc.quantity, 0) !== getDeckSize()) {
      alert(`Main deck must have exactly ${getDeckSize()} cards`);
      return;
    }

    if (deckFormat !== 'commander' && sideboard.reduce((sum, dc) => sum + dc.quantity, 0) > getSideboardSize()) {
      alert(`Sideboard cannot exceed ${getSideboardSize()} cards`);
      return;
    }

    const newDeck: Deck = {
      id: Date.now().toString(),
      name: deckName,
      description: deckDescription,
      format: deckFormat,
      cards: mainDeck,
      sideboard: sideboard.length > 0 ? sideboard : undefined,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    onSaveDeck(newDeck);
    
    setDeckName('');
    setDeckDescription('');
    setMainDeck([]);
    setSideboard([]);
  };

  const filteredAvailableCards = useMemo(() => {
    const q = availableSearch.trim().toLowerCase();
    if (!q) return availableCards;

    return availableCards.filter((c) => {
      return (
        c.name.toLowerCase().includes(q) ||
        c.rulesText.toLowerCase().includes(q) ||
        c.subtypes.some((st) => st.toLowerCase().includes(q))
      );
    });
  }, [availableCards, availableSearch]);

  return (
    <div className="p-6">
      <h2 className="text-2xl font-bold text-gray-100 mb-6">Deck Builder</h2>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
        <div className="card-frame">
          <h3 className="text-lg font-semibold text-gray-100 mb-4">Deck Information</h3>
          
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-1">Deck Name</label>
              <input
                type="text"
                value={deckName}
                onChange={(e) => setDeckName(e.target.value)}
                placeholder="Enter deck name..."
                className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-gray-100"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-300 mb-1">Description</label>
              <textarea
                value={deckDescription}
                onChange={(e) => setDeckDescription(e.target.value)}
                placeholder="Optional deck description..."
                rows={3}
                className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-gray-100"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-300 mb-1">Format</label>
              <select
                value={deckFormat}
                onChange={(e) => setDeckFormat(e.target.value as Deck['format'])}
                className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-gray-100"
              >
                {formats.map(format => (
                  <option key={format} value={format}>
                    {format.charAt(0).toUpperCase() + format.slice(1)} ({getDeckSize()} cards)
                  </option>
                ))}
              </select>
            </div>

            <div className="flex gap-2">
              <button
                onClick={saveDeck}
                className="bg-mtg-green hover:bg-green-600 text-white px-4 py-2 rounded-lg transition-colors"
              >
                Save Deck
              </button>
              <button
                onClick={() => {
                  setMainDeck([]);
                  setSideboard([]);
                }}
                className="bg-gray-600 hover:bg-gray-500 text-white px-4 py-2 rounded-lg transition-colors"
              >
                Clear Deck
              </button>
            </div>
          </div>

          <div className="mt-6 space-y-2">
            <div className="text-sm text-gray-300">
              Main Deck: {mainDeck.reduce((sum, dc) => sum + dc.quantity, 0)}/{getDeckSize()}
            </div>
            {deckFormat !== 'commander' && (
              <div className="text-sm text-gray-300">
                Sideboard: {sideboard.reduce((sum, dc) => sum + dc.quantity, 0)}/{getSideboardSize()}
              </div>
            )}
          </div>
        </div>

        <div className="card-frame">
          <h3 className="text-lg font-semibold text-gray-100 mb-4">Available Cards</h3>
          
          <div className="mb-4">
            <input
              type="text"
              value={availableSearch}
              onChange={(e) => setAvailableSearch(e.target.value)}
              placeholder="Search cards..."
              className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-gray-100"
            />
          </div>

          <div className="max-h-96 overflow-y-auto space-y-2">
            {filteredAvailableCards.slice(0, 50).map(card => (
              <div key={card.id} className="flex items-center gap-2">
                <div className="flex-1">
                  <CardDisplay card={card} />
                </div>
                <div className="flex flex-col gap-1">
                  <button
                    onClick={() => addCardToMainDeck(card)}
                    className="bg-mtg-blue hover:bg-blue-600 text-white px-2 py-1 rounded text-xs"
                  >
                    Main
                  </button>
                  {deckFormat !== 'commander' && (
                    <button
                      onClick={() => addCardToSideboard(card)}
                      className="bg-mtg-black hover:bg-gray-700 text-white px-2 py-1 rounded text-xs"
                    >
                      Side
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card-frame">
          <h3 className="text-lg font-semibold text-gray-100 mb-4">Main Deck</h3>
          
          {mainDeck.length === 0 ? (
            <p className="text-gray-400">No cards in main deck</p>
          ) : (
            <div className="space-y-2">
              {mainDeck.map(deckCard => (
                <div key={deckCard.card.id} className="flex items-center gap-2">
                  <div className="flex-1">
                    <CardDisplay card={deckCard.card} />
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => updateCardQuantity(deckCard, deckCard.quantity - 1, false)}
                      className="bg-red-600 hover:bg-red-700 text-white px-2 py-1 rounded text-xs"
                    >
                      -
                    </button>
                    <span className="text-gray-300 w-8 text-center">{deckCard.quantity}</span>
                    <button
                      onClick={() => updateCardQuantity(deckCard, deckCard.quantity + 1, false)}
                      className="bg-green-600 hover:bg-green-700 text-white px-2 py-1 rounded text-xs"
                    >
                      +
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {deckFormat !== 'commander' && (
          <div className="card-frame">
            <h3 className="text-lg font-semibold text-gray-100 mb-4">Sideboard</h3>
            
            {sideboard.length === 0 ? (
              <p className="text-gray-400">No cards in sideboard</p>
            ) : (
              <div className="space-y-2">
                {sideboard.map(deckCard => (
                  <div key={deckCard.card.id} className="flex items-center gap-2">
                    <div className="flex-1">
                      <CardDisplay card={deckCard.card} />
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => updateCardQuantity(deckCard, deckCard.quantity - 1, true)}
                        className="bg-red-600 hover:bg-red-700 text-white px-2 py-1 rounded text-xs"
                      >
                        -
                      </button>
                      <span className="text-gray-300 w-8 text-center">{deckCard.quantity}</span>
                      <button
                        onClick={() => updateCardQuantity(deckCard, deckCard.quantity + 1, true)}
                        className="bg-green-600 hover:bg-green-700 text-white px-2 py-1 rounded text-xs"
                      >
                        +
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default DeckBuilder;
