import { describe, expect, it } from 'vitest';
import { EN_STRINGS, LOCALES, t, ui } from '../src/data/locales.ts';
import tutorial from '../src/data/tutorial.json';

describe('Tutorial and locale content', () => {
  it('loads the 20-step skippable tutorial', () => {
    expect(tutorial.steps).toHaveLength(20);
    expect(tutorial.rules.player_can_skip_tutorial).toBe(true);
    const boost = tutorial.steps.find((step) => step.id === 'tut_18_optional_boost');
    expect(boost?.optional).toBe(true);
    for (const step of tutorial.steps) {
      expect(step.dialogue.length).toBeLessThanOrEqual(2);
      for (const line of step.dialogue) {
        expect(line.text.length).toBeLessThanOrEqual(80);
      }
    }
  });

  it('keeps legacy locale keys and falls back to English for new strings', () => {
    expect(Object.keys(EN_STRINGS)).toHaveLength(422);
    expect(t('tab_managers', 'es')).toBe(LOCALES.es.tab_managers);
    expect(ui('tutorial.skip', 'ja')).toBe('Skip Tutorial');
    expect(ui('hud.nominal', 'en')).toBe('All Lines Nominal');
  });
});
