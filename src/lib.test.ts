import { describe, expect, it } from 'vitest';
import { blankAthlete, isMinor, validateAthlete } from './lib';

describe('perfil de atleta', () => {
  const today = new Date(2026, 11, 5);
  it('calcula maioridade considerando aniversário', () => {
    expect(isMinor('2008-12-05', today)).toBe(false);
    expect(isMinor('2008-12-06', today)).toBe(true);
  });
  it('exige nome e data', () => {
    expect(validateAthlete(blankAthlete)).toMatch(/nome/i);
    expect(validateAthlete({...blankAthlete, sporting_name: 'Atleta'})).toMatch(/nascimento/i);
  });
  it('exige autorização para menores e valida medidas', () => {
    const minor = {...blankAthlete, sporting_name: 'Atleta', birth_date: '2020-01-01'};
    expect(validateAthlete(minor)).toMatch(/responsável/i);
    expect(validateAthlete({...minor, guardian_consent: true, height_cm: 300})).toMatch(/altura/i);
    expect(validateAthlete({...minor, guardian_consent: true, height_cm: 150, weight_kg: 40})).toBeNull();
  });
});
