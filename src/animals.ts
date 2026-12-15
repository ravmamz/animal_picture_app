export const ANIMALS = ['cat', 'dog', 'bear'] as const;

export type Animal = (typeof ANIMALS)[number];

export function isAnimal(value: unknown): value is Animal {
  return typeof value === 'string' && (ANIMALS as readonly string[]).includes(value);
}
