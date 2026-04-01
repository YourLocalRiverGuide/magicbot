# MTG Card Tracker

A comprehensive Magic: The Gathering collection management application built with React, TypeScript, and TailwindCSS.

## Features

### 📚 Collection Management
- Track your MTG card collection with quantities and conditions
- Monitor foil cards separately
- Track acquisition prices and dates
- Calculate total collection value

### 🔍 Card Search & Filtering
- Search cards by name, rules text, or subtypes
- Filter by mana colors, card types, and rarity
- Converted mana cost range filtering
- Real-time search results

### 🏗️ Deck Builder
- Build decks for multiple formats (Standard, Modern, Legacy, Vintage, Commander, Pauper)
- Enforce deck size restrictions and card copy limits
- Main deck and sideboard management
- Save and organize your decks

### 📊 Statistics Dashboard
- Collection overview with total cards, unique cards, and value
- Rarity, color, and type distribution charts
- Most valuable cards tracking
- Deck format statistics

## Tech Stack

- **React 18** - UI framework
- **TypeScript** - Type safety
- **TailwindCSS** - Styling
- **Vite** - Build tool and dev server

## Getting Started

### Prerequisites
- Node.js (version 16 or higher)
- npm or yarn

### Installation

1. Clone the repository:
```bash
git clone <repository-url>
cd mtg-card-tracker
```

2. Install dependencies:
```bash
npm install
```

3. Start the development server:
```bash
npm run dev
```

4. Open your browser and navigate to `http://localhost:5173`

### Building for Production

```bash
npm run build
```

The built files will be in the `dist` directory.

## Project Structure

```
src/
├── components/          # React components
│   ├── CardDisplay.tsx  # Individual card display component
│   ├── ManaCost.tsx     # Mana cost visualization
│   ├── CollectionManager.tsx  # Collection management interface
│   ├── CardSearch.tsx   # Card search and filtering
│   ├── DeckBuilder.tsx  # Deck building interface
│   └── Statistics.tsx   # Analytics dashboard
├── types/
│   └── card.ts          # TypeScript type definitions
├── data/
│   └── mockCards.ts     # Sample card data
├── App.tsx              # Main application component
├── main.tsx             # Application entry point
└── index.css            # Global styles
```

## Usage

### Managing Your Collection

1. **View Collection**: Navigate to the Collection tab to see all cards in your collection
2. **Add Cards**: Use the Card Search tab to find and add cards to your collection
3. **Edit Card Details**: Click on any card in your collection to update quantity, condition, or price
4. **Remove Cards**: Delete cards from your collection when needed

### Building Decks

1. **Select Deck Builder**: Navigate to the Deck Builder tab
2. **Choose Format**: Select the format for your deck (Standard, Modern, etc.)
3. **Add Cards**: Search for cards and add them to your main deck or sideboard
4. **Validate Deck**: The app will enforce format-specific rules
5. **Save Deck**: Save your completed deck for future reference

### Viewing Statistics

1. **Analytics Dashboard**: Visit the Statistics tab to see comprehensive collection insights
2. **Track Value**: Monitor your collection's total value over time
3. **Distribution Analysis**: View breakdowns by rarity, color, and card type

## Customization

### Adding New Cards

The application uses mock data for demonstration. To add more cards:

1. Edit `src/data/mockCards.ts`
2. Follow the existing card structure in the `MTGCard` interface
3. Add new card objects to the `mockCards` array

### Styling

The application uses TailwindCSS with custom MTG-themed colors:

- **MTG Blue**: `#0066CC`
- **MTG Black**: `#1A1A1A`
- **MTG Gold**: `#D4AF37`
- **MTG Green**: `#228B22`
- **MTG Red**: `#CC0000`
- **MTG White**: `#F5F5DC`
- **MTG Colorless**: `#808080`

These can be customized in `tailwind.config.js`.

## Future Enhancements

- [ ] Integration with Scryfall API for real card data
- [ ] Collection import/export functionality
- [ ] Price tracking and historical data
- [ ] Deck sharing and community features
- [ ] Mobile app version
- [ ] Advanced deck statistics and analysis
- [ ] Trade management system

## Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add some amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## License

This project is licensed under the MIT License - see the LICENSE file for details.

## Acknowledgments

- Magic: The Gathering is a trademark of Wizards of the Coast
- Card data and imagery used for demonstration purposes only
- Built with ❤️ for the MTG community
