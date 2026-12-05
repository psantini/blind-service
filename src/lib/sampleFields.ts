// A scored field with no correct answer can't be won by anyone and creates
// review noise (short guesses fuzzy-match an empty string), so setup forms
// require every scored field to be filled in or removed. Unscored fields
// (advent rating/thoughts) are answered by tasters and have no correct value.

export function fieldLabel(name: string): string {
  if (name === 'finish_type') return 'Finish type';
  return name.charAt(0).toUpperCase() + name.slice(1);
}

export function blankFieldLabels(
  fields: Array<{ name: string; value: string | null; scoringType: string }>,
): string[] {
  return fields
    .filter(f => f.scoringType !== 'none')
    .flatMap(f => {
      if (!f.name.trim()) return ['Custom attribute name'];
      return f.value?.trim() ? [] : [fieldLabel(f.name)];
    });
}
