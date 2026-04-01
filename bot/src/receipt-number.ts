export type ReceiptTypeCode = 'IRL' | 'SHP' | 'HYD';

export type ReceiptPrefix = {
  letters: string; // AAA..ZZZ
  digits: number; // 111..999
};

function nextLetters(letters: string): string {
  const arr = letters.split('').map((c) => c.charCodeAt(0) - 65);
  for (let i = arr.length - 1; i >= 0; i--) {
    arr[i]++;
    if (arr[i] < 26) break;
    arr[i] = 0;
  }
  return arr.map((n) => String.fromCharCode(65 + n)).join('');
}

export function formatReceipt(prefix: ReceiptPrefix, type: ReceiptTypeCode): string {
  const digits = String(prefix.digits).padStart(3, '0');
  return `${prefix.letters}-${digits}-${type}`;
}

export function parseReceiptPrefix(value: string | null | undefined): ReceiptPrefix {
  if (!value) return { letters: 'AAA', digits: 111 };
  const m = /^([A-Z]{3})-(\d{3})$/.exec(value);
  if (!m) return { letters: 'AAA', digits: 111 };
  return { letters: m[1], digits: Number(m[2]) };
}

export function bumpPrefix(prefix: ReceiptPrefix): ReceiptPrefix {
  if (prefix.digits < 999) {
    return { ...prefix, digits: prefix.digits + 1 };
  }
  return { letters: nextLetters(prefix.letters), digits: 111 };
}
