import React from 'react';
import { ManaCost } from '../types/card';

interface ManaCostDisplayProps {
  manaCost: ManaCost;
  size?: 'small' | 'medium' | 'large';
}

const ManaCostDisplay: React.FC<ManaCostDisplayProps> = ({ manaCost, size = 'medium' }) => {
  const sizeClasses = {
    small: 'w-4 h-4 text-xs',
    medium: 'w-6 h-6 text-sm',
    large: 'w-8 h-8 text-base'
  };

  const renderManaSymbol = (color: string, count: number) => {
    if (count === 0) return null;
    
    const colorClasses = {
      white: 'mana-white',
      blue: 'mana-blue',
      black: 'mana-black',
      red: 'mana-red',
      green: 'mana-green',
      colorless: 'mana-colorless'
    };

    const symbols = {
      white: 'W',
      blue: 'U',
      black: 'B',
      red: 'R',
      green: 'G',
      colorless: count.toString()
    };

    return Array.from({ length: color === 'colorless' ? 1 : count }, (_, i) => (
      <span
        key={`${color}-${i}`}
        className={`mana-symbol ${sizeClasses[size]} ${colorClasses[color as keyof typeof colorClasses]}`}
      >
        {symbols[color as keyof typeof symbols]}
      </span>
    ));
  };

  return (
    <div className="flex gap-1 items-center">
      {manaCost.colorless > 0 && renderManaSymbol('colorless', manaCost.colorless)}
      {manaCost.white > 0 && renderManaSymbol('white', manaCost.white)}
      {manaCost.blue > 0 && renderManaSymbol('blue', manaCost.blue)}
      {manaCost.black > 0 && renderManaSymbol('black', manaCost.black)}
      {manaCost.red > 0 && renderManaSymbol('red', manaCost.red)}
      {manaCost.green > 0 && renderManaSymbol('green', manaCost.green)}
    </div>
  );
};

export default ManaCostDisplay;
