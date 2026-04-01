import React, { useState } from 'react';
import { CollectionCard, Deck, MTGCard } from './types/card';
import { mockCards } from './data/mockCards';
import CollectionManager from './components/CollectionManager';
import CardLookup from './components/CardLookup';
import CardSearch from './components/CardSearch';
import DeckBuilder from './components/DeckBuilder';
import Statistics from './components/Statistics';

function App() {
  const [collection, setCollection] = useState<CollectionCard[]>([
    {
      ...mockCards[0],
      quantity: 4,
      foilQuantity: 1,
      condition: 'near_mint',
      acquisitionDate: '2024-01-15',
      acquisitionPrice: 2.50
    },
    {
      ...mockCards[2],
      quantity: 2,
      foilQuantity: 0,
      condition: 'mint',
      acquisitionDate: '2024-02-20',
      acquisitionPrice: 45.00
    },
    {
      ...mockCards[3],
      quantity: 3,
      foilQuantity: 0,
      condition: 'excellent',
      acquisitionDate: '2024-03-10',
      acquisitionPrice: 8.00
    }
  ]);

  const [decks, setDecks] = useState<Deck[]>([]);
  const [activeTab, setActiveTab] = useState<'collection' | 'lookup' | 'search' | 'deckbuilder' | 'statistics'>('collection');

  const handleAddCard = (card: CollectionCard) => {
    setCollection(prev => [...prev, card]);
  };

  const handleUpdateCard = (cardId: string, updates: Partial<CollectionCard>) => {
    setCollection(prev => 
      prev.map(card => 
        card.id === cardId ? { ...card, ...updates } : card
      )
    );
  };

  const handleRemoveCard = (cardId: string) => {
    setCollection(prev => prev.filter(card => card.id !== cardId));
  };

  const handleAddToCollection = (card: MTGCard) => {
    const existingCard = collection.find(c => c.id === card.id);
    if (existingCard) {
      handleUpdateCard(card.id, { quantity: existingCard.quantity + 1 });
    } else {
      const newCard: CollectionCard = {
        ...card,
        quantity: 1,
        foilQuantity: 0,
        condition: 'near_mint',
        acquisitionDate: new Date().toISOString().split('T')[0],
        acquisitionPrice: undefined
      };
      handleAddCard(newCard);
    }
  };

  const handleSaveDeck = (deck: Deck) => {
    setDecks(prev => [...prev, deck]);
  };

  const tabs = [
    { id: 'collection' as const, label: 'Collection', icon: '📚' },
    { id: 'lookup' as const, label: 'Lookup', icon: '⌨️' },
    { id: 'search' as const, label: 'Card Search', icon: '🔍' },
    { id: 'deckbuilder' as const, label: 'Deck Builder', icon: '🏗️' },
    { id: 'statistics' as const, label: 'Statistics', icon: '📊' }
  ];

  return (
    <div className="min-h-screen bg-gray-900">
      <header className="bg-gray-800 border-b border-gray-700">
        <div className="max-w-7xl mx-auto px-4 py-4">
          <h1 className="text-3xl font-bold text-mtg-gold">MTG Card Tracker</h1>
          <p className="text-gray-400 mt-1">Manage your Magic: The Gathering collection</p>
        </div>
      </header>

      <nav className="bg-gray-800 border-b border-gray-700">
        <div className="max-w-7xl mx-auto px-4">
          <div className="flex space-x-8">
            {tabs.map(tab => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`py-4 px-1 border-b-2 font-medium text-sm transition-colors ${
                  activeTab === tab.id
                    ? 'border-mtg-gold text-mtg-gold'
                    : 'border-transparent text-gray-400 hover:text-gray-300 hover:border-gray-600'
                }`}
              >
                <span className="mr-2">{tab.icon}</span>
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </nav>

      <main>
        {activeTab === 'collection' && (
          <CollectionManager
            collection={collection}
            onUpdateCard={handleUpdateCard}
            onRemoveCard={handleRemoveCard}
          />
        )}

        {activeTab === 'lookup' && (
          <CardLookup
            onAddToCollection={handleAddToCollection}
          />
        )}
        
        {activeTab === 'search' && (
          <CardSearch
            cards={mockCards}
            onAddToCollection={handleAddToCollection}
          />
        )}
        
        {activeTab === 'deckbuilder' && (
          <DeckBuilder
            availableCards={mockCards}
            onSaveDeck={handleSaveDeck}
          />
        )}
        
        {activeTab === 'statistics' && (
          <Statistics
            collection={collection}
            decks={decks}
          />
        )}
      </main>
    </div>
  );
}

export default App;
