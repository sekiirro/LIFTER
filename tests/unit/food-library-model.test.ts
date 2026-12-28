import { describe, expect, it } from 'vitest';
import { templatesHref } from '../../lib/food-library/model';

describe('address of the nutrition templates', () => {
  it('builds template links that keep the workspace and drop empty params', () => {
    expect(templatesHref()).toBe('/nutrition-templates');
    expect(templatesHref('w', 'new')).toBe(
      '/nutrition-templates?workspace=w&template=new',
    );
  });
});
