import type { FamilyPantryItem, FamilyRecipe } from './FamilyHubService';

export type MealSlotFilter = 'any' | 'breakfast' | 'lunch' | 'dinner';
export type MealMoodTag =
  | 'Anything'
  | 'Quick'
  | 'Healthy'
  | 'Comfort'
  | 'High Protein'
  | 'Vegetarian';

export interface SuggestedMeal {
  id: string;
  title: string;
  slot: 'breakfast' | 'lunch' | 'dinner';
  prepMinutes: number;
  tags: string[];
  ingredients: string[];
  matchedIngredients: string[];
  missingIngredients: string[];
  matchPct: number;
  isFamilyRecipe: boolean;
}

interface MealCatalogEntry {
  id: string;
  title: string;
  slot: 'breakfast' | 'lunch' | 'dinner';
  prepMinutes: number;
  tags: string[];
  ingredients: string[];
}

const CURATED_MEALS: MealCatalogEntry[] = [
  // Breakfast
  { id: 'cat-b1', title: 'Veggie Masala Omelette', slot: 'breakfast', prepMinutes: 10, tags: ['Quick', 'Healthy', 'High Protein', 'Vegetarian'], ingredients: ['Eggs', 'Onions', 'Tomatoes', 'Green Chili', 'Oil'] },
  { id: 'cat-b2', title: 'Fluffy Banana Pancakes', slot: 'breakfast', prepMinutes: 15, tags: ['Quick', 'Comfort', 'Vegetarian'], ingredients: ['Flour', 'Milk', 'Eggs', 'Banana', 'Butter'] },
  { id: 'cat-b3', title: 'Creamy Oats & Fruit Bowl', slot: 'breakfast', prepMinutes: 8, tags: ['Quick', 'Healthy', 'Vegetarian'], ingredients: ['Oats', 'Milk', 'Banana', 'Honey'] },
  { id: 'cat-b4', title: 'Avocado Egg Toast', slot: 'breakfast', prepMinutes: 10, tags: ['Quick', 'Healthy', 'High Protein', 'Vegetarian'], ingredients: ['Bread', 'Eggs', 'Avocado', 'Salt'] },
  { id: 'cat-b5', title: 'Aloo Paratha with Curd', slot: 'breakfast', prepMinutes: 25, tags: ['Comfort', 'Vegetarian', 'Spicy'], ingredients: ['Flour', 'Potatoes', 'Onions', 'Yogurt', 'Oil'] },
  { id: 'cat-b6', title: 'Cheesy Scrambled Eggs & Toast', slot: 'breakfast', prepMinutes: 10, tags: ['Quick', 'Comfort', 'High Protein', 'Vegetarian'], ingredients: ['Eggs', 'Cheese', 'Bread', 'Butter', 'Milk'] },
  { id: 'cat-b7', title: 'Greek Yogurt Berry Parfait', slot: 'breakfast', prepMinutes: 5, tags: ['Quick', 'Healthy', 'High Protein', 'Vegetarian'], ingredients: ['Yogurt', 'Oats', 'Honey', 'Berries'] },
  { id: 'cat-b8', title: 'Peanut Butter Banana Smoothie', slot: 'breakfast', prepMinutes: 5, tags: ['Quick', 'Healthy', 'High Protein', 'Vegetarian'], ingredients: ['Milk', 'Banana', 'Peanut Butter', 'Oats'] },
  { id: 'cat-b9', title: 'Shakshuka Skillet', slot: 'breakfast', prepMinutes: 20, tags: ['Healthy', 'High Protein', 'Vegetarian', 'Spicy'], ingredients: ['Eggs', 'Tomatoes', 'Onions', 'Garlic', 'Bell Pepper', 'Oil'] },

  // Lunch
  { id: 'cat-l1', title: 'Egg Fried Rice', slot: 'lunch', prepMinutes: 15, tags: ['Quick', 'Comfort', 'High Protein', 'Asian'], ingredients: ['Rice', 'Eggs', 'Onions', 'Garlic', 'Soy Sauce', 'Oil'] },
  { id: 'cat-l2', title: 'Tomato Soup & Grilled Cheese', slot: 'lunch', prepMinutes: 20, tags: ['Comfort', 'Vegetarian'], ingredients: ['Tomatoes', 'Bread', 'Cheese', 'Butter', 'Garlic'] },
  { id: 'cat-l3', title: 'Chicken Caesar Wrap', slot: 'lunch', prepMinutes: 15, tags: ['Quick', 'Healthy', 'High Protein'], ingredients: ['Chicken', 'Tortilla', 'Lettuce', 'Cheese', 'Yogurt'] },
  { id: 'cat-l4', title: 'Veg Hakka Fried Noodles', slot: 'lunch', prepMinutes: 18, tags: ['Quick', 'Vegetarian', 'Spicy', 'Asian'], ingredients: ['Noodles', 'Onions', 'Carrot', 'Bell Pepper', 'Soy Sauce', 'Garlic'] },
  { id: 'cat-l5', title: 'Chickpea Power Salad', slot: 'lunch', prepMinutes: 12, tags: ['Quick', 'Healthy', 'High Protein', 'Vegetarian'], ingredients: ['Chickpeas', 'Cucumber', 'Tomatoes', 'Onions', 'Olive Oil', 'Lemon'] },
  { id: 'cat-l6', title: 'Classic Club Sandwich', slot: 'lunch', prepMinutes: 12, tags: ['Quick', 'Comfort', 'High Protein'], ingredients: ['Bread', 'Chicken', 'Eggs', 'Tomatoes', 'Lettuce', 'Cheese'] },
  { id: 'cat-l7', title: 'Burrito Rice Bowl', slot: 'lunch', prepMinutes: 20, tags: ['Healthy', 'High Protein', 'Spicy'], ingredients: ['Rice', 'Beans', 'Corn', 'Tomatoes', 'Cheese', 'Avocado'] },
  { id: 'cat-l8', title: 'Tuna Melt Toast', slot: 'lunch', prepMinutes: 10, tags: ['Quick', 'High Protein', 'Comfort'], ingredients: ['Bread', 'Tuna', 'Cheese', 'Onions'] },
  { id: 'cat-l9', title: 'Spinach & Paneer Roll', slot: 'lunch', prepMinutes: 20, tags: ['Healthy', 'High Protein', 'Vegetarian', 'Spicy'], ingredients: ['Paneer', 'Spinach', 'Tortilla', 'Onions', 'Tomatoes'] },
  { id: 'cat-l10', title: 'Pesto Pasta Salad', slot: 'lunch', prepMinutes: 15, tags: ['Quick', 'Healthy', 'Vegetarian'], ingredients: ['Pasta', 'Tomatoes', 'Cheese', 'Olive Oil', 'Garlic'] },

  // Dinner
  { id: 'cat-d1', title: 'Traditional Dal Bhat Tarkari', slot: 'dinner', prepMinutes: 35, tags: ['Healthy', 'Comfort', 'Vegetarian', 'Nepali'], ingredients: ['Rice', 'Lentils', 'Potatoes', 'Onions', 'Tomatoes', 'Garlic', 'Oil'] },
  { id: 'cat-d2', title: 'Creamy Garlic Pasta', slot: 'dinner', prepMinutes: 20, tags: ['Quick', 'Comfort', 'Vegetarian', 'Pasta'], ingredients: ['Pasta', 'Garlic', 'Butter', 'Milk', 'Cheese'] },
  { id: 'cat-d3', title: 'Chicken Veggie Stir-Fry', slot: 'dinner', prepMinutes: 20, tags: ['Quick', 'Healthy', 'High Protein', 'Asian'], ingredients: ['Chicken', 'Rice', 'Bell Pepper', 'Broccoli', 'Garlic', 'Soy Sauce'] },
  { id: 'cat-d4', title: 'Rich Chickpea Curry (Chana)', slot: 'dinner', prepMinutes: 30, tags: ['Healthy', 'Comfort', 'Vegetarian', 'Spicy'], ingredients: ['Chickpeas', 'Tomatoes', 'Onions', 'Garlic', 'Rice', 'Oil'] },
  { id: 'cat-d5', title: 'Home-Style Chicken Curry', slot: 'dinner', prepMinutes: 35, tags: ['Comfort', 'High Protein', 'Spicy', 'Nepali'], ingredients: ['Chicken', 'Onions', 'Tomatoes', 'Garlic', 'Ginger', 'Oil', 'Rice'] },
  { id: 'cat-d6', title: 'Steamed Chicken Momo', slot: 'dinner', prepMinutes: 40, tags: ['Comfort', 'High Protein', 'Nepali'], ingredients: ['Flour', 'Chicken', 'Onions', 'Garlic', 'Ginger', 'Tomatoes'] },
  { id: 'cat-d7', title: 'Family Taco Night', slot: 'dinner', prepMinutes: 25, tags: ['Comfort', 'High Protein', 'Spicy'], ingredients: ['Tortilla', 'Chicken', 'Beans', 'Tomatoes', 'Cheese', 'Lettuce'] },
  { id: 'cat-d8', title: 'Butter Chicken & Rice', slot: 'dinner', prepMinutes: 35, tags: ['Comfort', 'High Protein', 'Spicy'], ingredients: ['Chicken', 'Tomatoes', 'Butter', 'Cream', 'Garlic', 'Rice'] },
  { id: 'cat-d9', title: 'Tofu & Broccoli Teriyaki Bowl', slot: 'dinner', prepMinutes: 20, tags: ['Quick', 'Healthy', 'High Protein', 'Vegetarian', 'Asian'], ingredients: ['Tofu', 'Broccoli', 'Rice', 'Soy Sauce', 'Garlic'] },
  { id: 'cat-d10', title: 'Classic Spaghetti Marinara', slot: 'dinner', prepMinutes: 25, tags: ['Comfort', 'Vegetarian', 'Pasta'], ingredients: ['Pasta', 'Tomatoes', 'Garlic', 'Onions', 'Olive Oil', 'Cheese'] },
  { id: 'cat-d11', title: 'Vegetable Khichdi', slot: 'dinner', prepMinutes: 25, tags: ['Healthy', 'Comfort', 'Vegetarian', 'Nepali'], ingredients: ['Rice', 'Lentils', 'Potatoes', 'Carrot', 'Butter', 'Salt'] },
  { id: 'cat-d12', title: 'Garlic Butter Salmon & Rice', slot: 'dinner', prepMinutes: 22, tags: ['Healthy', 'High Protein'], ingredients: ['Salmon', 'Rice', 'Garlic', 'Butter', 'Lemon', 'Broccoli'] },
  { id: 'cat-d13', title: 'Homemade Cheese Pizza', slot: 'dinner', prepMinutes: 30, tags: ['Comfort', 'Vegetarian'], ingredients: ['Flour', 'Tomatoes', 'Cheese', 'Olive Oil', 'Garlic'] },
  { id: 'cat-d14', title: 'Spicy Chicken Fried Noodles', slot: 'dinner', prepMinutes: 20, tags: ['Quick', 'High Protein', 'Spicy', 'Asian'], ingredients: ['Noodles', 'Chicken', 'Onions', 'Bell Pepper', 'Soy Sauce', 'Garlic'] },
];

function normalize(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').trim();
}

function ingredientInStock(ingredient: string, inStockNames: string[]): boolean {
  const ing = normalize(ingredient);
  if (!ing) return false;
  const ingWords = ing.split(/\s+/).filter((w) => w.length >= 3);
  return inStockNames.some((stock) => {
    if (!stock) return false;
    if (stock.includes(ing) || ing.includes(stock)) return true;
    const stockWords = stock.split(/\s+/).filter((w) => w.length >= 3);
    return stockWords.some((sw) => ingWords.includes(sw) || ing.includes(sw));
  });
}

export function suggestMealsFromPantry(params: {
  pantry: FamilyPantryItem[];
  recipes: FamilyRecipe[];
  cravingText: string;
  moodTag: MealMoodTag;
  mealSlot: MealSlotFilter;
}): SuggestedMeal[] {
  const { pantry, recipes, cravingText, moodTag, mealSlot } = params;
  const inStockNames = (pantry || [])
    .filter((p) => Number(p.quantity) > 0)
    .map((p) => normalize(p.name))
    .filter(Boolean);

  const familyEntries: MealCatalogEntry[] = (recipes || []).map((r) => ({
    id: `rec-${r.id}`,
    title: r.title,
    slot: 'dinner',
    prepMinutes: Math.max(5, parseInt(String(r.prepTime || '25'), 10) || 25),
    tags: ['Family Recipe'],
    ingredients: Array.isArray(r.ingredients) ? r.ingredients.filter(Boolean) : [],
  }));

  const combined: Array<MealCatalogEntry & { isFamilyRecipe: boolean }> = [
    ...familyEntries.map((e) => ({ ...e, isFamilyRecipe: true })),
    ...CURATED_MEALS.map((e) => ({ ...e, isFamilyRecipe: false })),
  ];

  const query = normalize(cravingText);
  const queryTerms = query.split(/\s+/).filter((w) => w.length >= 2);

  const scored = combined
    .filter((meal) => mealSlot === 'any' || meal.slot === mealSlot || meal.isFamilyRecipe)
    .map((meal) => {
      const matched: string[] = [];
      const missing: string[] = [];
      meal.ingredients.forEach((ing) => {
        if (ingredientInStock(ing, inStockNames)) {
          matched.push(ing);
        } else {
          missing.push(ing);
        }
      });

      const matchPct =
        meal.ingredients.length > 0
          ? Math.round((matched.length / meal.ingredients.length) * 100)
          : 0;

      const haystack = normalize(
        `${meal.title} ${meal.tags.join(' ')} ${meal.ingredients.join(' ')}`
      );

      let cravingHits = 0;
      queryTerms.forEach((term) => {
        if (haystack.includes(term)) cravingHits += 1;
      });

      const moodMatch =
        moodTag === 'Anything' ||
        meal.tags.some((t) => t.toLowerCase() === moodTag.toLowerCase()) ||
        (moodTag === 'Quick' && meal.prepMinutes <= 20);

      // Weighted score: pantry availability + craving relevance + mood preference + slight boost for user's own recipes
      const rankScore =
        matchPct * 1.2 +
        cravingHits * 35 +
        (moodMatch ? 22 : -18) +
        (meal.isFamilyRecipe ? 10 : 0);

      return {
        suggestion: {
          id: meal.id,
          title: meal.title,
          slot: meal.slot,
          prepMinutes: meal.prepMinutes,
          tags: meal.tags,
          ingredients: meal.ingredients,
          matchedIngredients: matched,
          missingIngredients: missing,
          matchPct,
          isFamilyRecipe: meal.isFamilyRecipe,
        } as SuggestedMeal,
        rankScore,
        cravingHits,
        moodMatch,
      };
    });

  // If user typed a craving, prefer meals that hit at least one term (fallback to all if none matched)
  const filteredByCraving =
    queryTerms.length > 0 && scored.some((s) => s.cravingHits > 0)
      ? scored.filter((s) => s.cravingHits > 0)
      : scored;

  return filteredByCraving
    .sort((a, b) => b.rankScore - a.rankScore || b.suggestion.matchPct - a.suggestion.matchPct)
    .slice(0, 12)
    .map((s) => s.suggestion);
}
