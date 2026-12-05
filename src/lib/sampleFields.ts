// A scored field with no correct answer can't be won by anyone and creates
// review noise (short guesses fuzzy-match an empty string), so setup forms
// require every scored field to be filled in or removed. Unscored fields
// (advent rating/thoughts) are answered by tasters and have no correct value.
// Numeric fields (proof, age) must be greater than 0.

export function fieldLabel(name: string): string {
  if (name === 'finish_type') return 'Finish type';
  return name.charAt(0).toUpperCase() + name.slice(1);
}

export function fieldPlaceholder(name: string, inputType: string): string {
  if (inputType === 'numeric') return name ? `Enter ${name}` : 'Enter a number';
  return 'Enter value';
}

export function missingFieldLabels(
  fields: Array<{ name: string; value: string | null; inputType: string; scoringType: string }>,
): string[] {
  return fields
    .filter(f => f.scoringType !== 'none')
    .flatMap(f => {
      if (!f.name.trim()) return ['Custom attribute name'];
      const value = f.value?.trim();
      if (!value) return [fieldLabel(f.name)];
      if (f.inputType === 'numeric' && !(Number(value) > 0)) return [fieldLabel(f.name)];
      return [];
    });
}
