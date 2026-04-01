import React, { useState } from 'react';
import { MTGCard } from '../types/card';
import { fetchCardByName, ScryfallError } from '../services/scryfall';
import CardDisplay from './CardDisplay';

interface CardLookupProps {
  onAddToCollection: (card: MTGCard) => void;
}

const CardLookup: React.FC<CardLookupProps> = ({ onAddToCollection }) => {
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<MTGCard | null>(null);

  const lookup = async () => {
    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const card = await fetchCardByName(name);
      setResult(card);
    } catch (e) {
      if (e instanceof ScryfallError) {
        setError(e.message);
      } else {
        setError('Unknown error while fetching card');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-6">
      <h2 className="text-2xl font-bold text-gray-100 mb-6">Lookup Card by Name</h2>

      <div className="card-frame mb-6">
        <div className="flex flex-col md:flex-row gap-3">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder='e.g. "Lightning Bolt"'
            className="flex-1 px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-gray-100"
            onKeyDown={(e) => {
              if (e.key === 'Enter') lookup();
            }}
          />
          <button
            onClick={lookup}
            disabled={loading || !name.trim()}
            className="bg-mtg-blue hover:bg-blue-600 disabled:opacity-50 disabled:cursor-not-allowed text-white px-4 py-2 rounded-lg transition-colors"
          >
            {loading ? 'Searching...' : 'Search'}
          </button>
        </div>

        {error && (
          <div className="mt-4 text-red-400">
            {error}
          </div>
        )}
      </div>

      {result && (
        <div>
          <div className="max-w-xl">
            <CardDisplay card={result} />
            <button
              onClick={() => onAddToCollection(result)}
              className="w-full mt-3 bg-mtg-green hover:bg-green-600 text-white px-4 py-2 rounded-lg transition-colors"
            >
              Add to Collection
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default CardLookup;
