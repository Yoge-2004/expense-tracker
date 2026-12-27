/**
 * @module hooks/expense/expenseMlHelpers
 * @description Shared ML types, canonical category mapping, merchant normalization,
 * cached duplicate candidate filtering, and fire-and-forget feedback submission.
 */
import { apiRequest } from '../../services/api';

export interface ExpenseCategoryOption {
  id: number;
  name: string;
}

export interface AiCategorySuggestion {
  category: string;
  confidence: number;
  matchedCatId?: number;
  matchedCatName?: string;
}

export interface MerchantSuggestion {
  merchant: string;
  similarity: number;
}

export interface DuplicateSuggestion {
  text: string;
  similarity: number;
}

export interface MerchantMatchCandidate {
  merchant?: string;
  similarity?: number;
}

interface CachedExpenseCandidate {
  amount?: string | number;
  description?: string;
  [key: string]: unknown;
}

const CATEGORY_ALIAS_MAP: Record<string, string[]> = {
  'food dining': ['food & dining', 'food', 'groceries'],
  transportation: ['transportation', 'transport', 'travel'],
  'shopping retail': ['shopping & retail', 'shopping'],
  'entertainment recreation': ['entertainment & recreation', 'entertainment'],
  'healthcare medical': ['healthcare & medical', 'health', 'personal care'],
  'utilities services': ['utilities & services', 'utilities', 'bills', 'housing'],
  'financial services': ['financial services', 'finance', 'insurance', 'loan', 'savings', 'investments'],
  'government legal': ['government & legal', 'general'],
  'charity donations': ['charity & donations', 'general'],
};

function normalizeLabel(val: string): string {
  return val.trim().toLowerCase().replace(/[_&-]+/g, ' ').replace(/\s+/g, ' ');
}

/** Maps a human-readable category name to the ML service's canonical snake_case key. */
export function toCanonicalCategory(raw: string): string {
  const norm = (raw || '').toLowerCase().trim().replace(/[\s&-]+/g, '_');
  if (norm.includes('food') || norm.includes('dining') || norm.includes('restaurant') || norm.includes('grocer')) return 'food_dining';
  if (norm.includes('transport') || norm.includes('travel') || norm.includes('fuel') || norm.includes('cab')) return 'transportation';
  if (norm.includes('shop') || norm.includes('retail') || norm.includes('cloth') || norm.includes('store')) return 'shopping_retail';
  if (norm.includes('entertain') || norm.includes('movie') || norm.includes('recreat') || norm.includes('game')) return 'entertainment_recreation';
  if (norm.includes('health') || norm.includes('medic') || norm.includes('doctor') || norm.includes('pharm')) return 'healthcare_medical';
  if (norm.includes('util') || norm.includes('bill') || norm.includes('electric') || norm.includes('water')) return 'utilities_services';
  if (norm.includes('financ') || norm.includes('bank') || norm.includes('invest') || norm.includes('fee')) return 'financial_services';
  if (norm.includes('gov') || norm.includes('legal') || norm.includes('tax') || norm.includes('fine')) return 'government_legal';
  if (norm.includes('charity') || norm.includes('donat')) return 'charity_donations';
  if (norm.includes('income') || norm.includes('salary')) return 'income';
  return 'shopping_retail';
}

export function matchCategoryFromCanonical(
  canonical: string,
  categories: ExpenseCategoryOption[]
): ExpenseCategoryOption | undefined {
  const normCanonical = normalizeLabel(canonical);
  const candidates = [normCanonical, ...(CATEGORY_ALIAS_MAP[normCanonical] || [])];
  for (const candidate of candidates) {
    const normCandidate = normalizeLabel(candidate);
    const matched =
      categories.find((cat) => normalizeLabel(cat.name || '') === normCandidate) ||
      categories.find((cat) => {
        const name = normalizeLabel(cat.name || '');
        return Boolean(name) && (name.includes(normCandidate) || normCandidate.includes(name));
      });
    if (matched) return matched;
  }
  return undefined;
}

export function normalizeMerchantMatches(matches: MerchantMatchCandidate[]): MerchantSuggestion[] {
  return matches
    .filter((m) => (m.similarity || 0) >= 0.30)
    .map((m) => {
      let name = String(m.merchant || '').trim();
      name = name.replace(/^(?:parse this banking sms and extract entities|extract financial entities from this message|identify transaction details in this message)\s*/i, '');
      name = name.replace(/\b(?:hdfc|sbi|icici|axis|xx|rs|inr|vpa|upi|ref|ac|a\/c|ybl|okaxis)\b/gi, ' ');
      name = name.replace(/\s+/g, ' ').trim();
      const words = name.split(' ').filter((w) => w.length > 1).slice(0, 3);
      const clean = words.join(' ');
      const finalName = clean ? clean.charAt(0).toUpperCase() + clean.slice(1) : String(m.merchant || '').slice(0, 20);
      return { merchant: finalName, similarity: Number(m.similarity) || 0 };
    })
    .slice(0, 4);
}

export function findDuplicateCandidateDescriptions(storedJson: string, numAmt: number): string[] {
  const parsed: unknown = JSON.parse(storedJson);
  const list: unknown = Array.isArray(parsed)
    ? parsed
    : typeof parsed === 'object' && parsed !== null && Array.isArray((parsed as { expenses?: unknown }).expenses)
    ? (parsed as { expenses: unknown[] }).expenses
    : [];
  if (!Array.isArray(list) || list.length === 0) return [];
  return (list as CachedExpenseCandidate[])
    .filter((e) => {
      const a = Number.parseFloat(String(e.amount ?? ''));
      return !Number.isNaN(a) && (Math.abs(a - numAmt) <= 2.0 || Math.abs(a - numAmt) / numAmt <= 0.15);
    })
    .map((e) => e.description)
    .filter((desc): desc is string => Boolean(desc))
    .slice(0, 15);
}

/** Fire-and-forget ML feedback submission when a user saves an expense after a prediction. */
export function submitCategoryMlFeedback(params: {
  transactionId: string;
  description: string;
  aiSuggestion: AiCategorySuggestion | null;
  categories: ExpenseCategoryOption[];
  categoryId: number | null;
}): void {
  const { transactionId, description, aiSuggestion, categories, categoryId } = params;
  if (!aiSuggestion || !aiSuggestion.category) return;
  const selectedCatName = categories.find((cat) => cat.id === categoryId)?.name || '';
  const chosenCanonical = toCanonicalCategory(selectedCatName);
  apiRequest('/ml/feedback', {
    method: 'POST',
    body: JSON.stringify({
      transactionId,
      text: description,
      predictedCategory: aiSuggestion.category,
      correctedCategory: chosenCanonical,
      confidence: Math.min(1.0, Math.max(0.0, aiSuggestion.confidence || 0.95)),
      modelVersion: 'production',
    }),
  }).catch(() => {});
}
