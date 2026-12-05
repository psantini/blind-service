import { describe, it, expect } from 'vitest';
import { missingFieldLabels, fieldLabel, fieldPlaceholder } from '@/lib/sampleFields';

describe('fieldLabel', () => {
  it('capitalizes field names', () => {
    expect(fieldLabel('age')).toBe('Age');
    expect(fieldLabel('bottle guess')).toBe('Bottle guess');
  });

  it('spells out finish_type', () => {
    expect(fieldLabel('finish_type')).toBe('Finish type');
  });
});

describe('fieldPlaceholder', () => {
  it('names the number to enter instead of showing 0', () => {
    expect(fieldPlaceholder('proof', 'numeric')).toBe('Enter proof');
    expect(fieldPlaceholder('', 'numeric')).toBe('Enter a number');
    expect(fieldPlaceholder('distillery', 'text')).toBe('Enter value');
  });
});

describe('missingFieldLabels', () => {
  it('returns nothing when every scored field has a value', () => {
    expect(missingFieldLabels([
      { name: 'type', value: 'Bourbon', inputType: 'dropdown', scoringType: 'exact' },
      { name: 'age', value: '8', inputType: 'numeric', scoringType: 'bracket' },
    ])).toEqual([]);
  });

  it('flags empty, whitespace-only and null values', () => {
    expect(missingFieldLabels([
      { name: 'type', value: '', inputType: 'dropdown', scoringType: 'exact' },
      { name: 'distillery', value: '   ', inputType: 'text', scoringType: 'exact' },
      { name: 'age', value: null, inputType: 'numeric', scoringType: 'bracket' },
    ])).toEqual(['Type', 'Distillery', 'Age']);
  });

  it('ignores unscored fields that tasters fill in', () => {
    expect(missingFieldLabels([
      { name: 'rating', value: '', inputType: 'numeric', scoringType: 'none' },
      { name: 'thoughts', value: '', inputType: 'textarea', scoringType: 'none' },
    ])).toEqual([]);
  });

  it('flags a custom attribute with no name', () => {
    expect(missingFieldLabels([
      { name: '  ', value: 'Oak', inputType: 'text', scoringType: 'exact' },
    ])).toEqual(['Custom attribute name']);
  });

  it('requires numeric fields to be greater than 0', () => {
    expect(missingFieldLabels([
      { name: 'proof', value: '0', inputType: 'numeric', scoringType: 'bracket' },
      { name: 'age', value: '-4', inputType: 'numeric', scoringType: 'bracket' },
      { name: 'proof', value: '0.5', inputType: 'numeric', scoringType: 'bracket' },
    ])).toEqual(['Proof', 'Age']);
  });
});
