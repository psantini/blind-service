import { describe, it, expect } from 'vitest';
import { blankFieldLabels, fieldLabel } from '@/lib/sampleFields';

describe('fieldLabel', () => {
  it('capitalizes field names', () => {
    expect(fieldLabel('age')).toBe('Age');
    expect(fieldLabel('bottle guess')).toBe('Bottle guess');
  });

  it('spells out finish_type', () => {
    expect(fieldLabel('finish_type')).toBe('Finish type');
  });
});

describe('blankFieldLabels', () => {
  it('returns nothing when every scored field has a value', () => {
    expect(blankFieldLabels([
      { name: 'type', value: 'Bourbon', scoringType: 'exact' },
      { name: 'age', value: '8', scoringType: 'bracket' },
    ])).toEqual([]);
  });

  it('flags empty, whitespace-only and null values', () => {
    expect(blankFieldLabels([
      { name: 'type', value: '', scoringType: 'exact' },
      { name: 'distillery', value: '   ', scoringType: 'exact' },
      { name: 'age', value: null, scoringType: 'bracket' },
    ])).toEqual(['Type', 'Distillery', 'Age']);
  });

  it('ignores unscored fields that tasters fill in', () => {
    expect(blankFieldLabels([
      { name: 'rating', value: '', scoringType: 'none' },
      { name: 'thoughts', value: '', scoringType: 'none' },
    ])).toEqual([]);
  });

  it('flags a custom attribute with no name', () => {
    expect(blankFieldLabels([
      { name: '  ', value: 'Oak', scoringType: 'exact' },
    ])).toEqual(['Custom attribute name']);
  });
});
