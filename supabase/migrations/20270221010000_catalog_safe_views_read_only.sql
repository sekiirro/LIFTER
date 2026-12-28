-- The catalogue's read views become read only, as they were always meant to be.
-- Default privileges had left write grants on them. Reading stays exactly as it was.
-- Changes no data and no function. Running it twice is harmless.
revoke insert, update, delete, truncate, references, trigger on
  public.catalog_exercises_safe,
  public.catalog_exercise_versions_safe,
  public.catalog_foods_safe,
  public.catalog_food_versions_safe,
  public.catalog_food_serving_units_safe,
  public.catalog_food_export_safe
from public, anon, authenticated;
