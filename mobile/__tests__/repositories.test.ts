/**
 * @file repositories.test.ts
 * @description Unit tests for all mobile API repositories (budget, category, expense,
 * income, savingsGoal, and mlRepository) verifying endpoints, methods, payloads, defaults, and fallbacks.
 */

jest.mock('../services/api', () => ({
  apiRequest: jest.fn(),
}));

import { apiRequest } from '../services/api';
import { budgetRepository } from '../services/repositories/budgetRepository';
import { categoryRepository } from '../services/repositories/categoryRepository';
import { expenseRepository } from '../services/repositories/expenseRepository';
import { incomeRepository } from '../services/repositories/incomeRepository';
import { savingsGoalRepository } from '../services/repositories/savingsGoalRepository';
import { mlRepository } from '../services/repositories/mlRepository';

const mockApi = apiRequest as unknown as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  mockApi.mockResolvedValue({});
});

describe('budgetRepository', () => {
  it('fetches status, sets budget with optional fields or minimal limitAmount, and deletes by id or category', async () => {
    await budgetRepository.getStatusByUserId(1, { skipCache: true });
    expect(mockApi).toHaveBeenLastCalledWith('/expenses/budget/status/user/1', { skipCache: true });

    await budgetRepository.setBudget(1, {
      categoryId: 2,
      amount: 500,
      period: 'MONTHLY',
      intervalDays: 30,
      startDate: '2026-12-01',
      endDate: '2026-12-31',
    } as Parameters<typeof budgetRepository.setBudget>[1]);
    expect(mockApi).toHaveBeenLastCalledWith('/expenses/budget/user/1', {
      method: 'POST',
      body: JSON.stringify({
        categoryId: 2,
        limitAmount: 500,
        period: 'MONTHLY',
        intervalDays: 30,
        startDate: '2026-12-01',
        endDate: '2026-12-31',
      }),
    });

    await budgetRepository.setBudget(1, {
      categoryId: 3,
      limitAmount: 750,
    } as Parameters<typeof budgetRepository.setBudget>[1]);
    expect(mockApi).toHaveBeenLastCalledWith('/expenses/budget/user/1', {
      method: 'POST',
      body: JSON.stringify({ categoryId: 3, limitAmount: 750 }),
    });

    await budgetRepository.deleteById(9);
    expect(mockApi).toHaveBeenLastCalledWith('/expenses/budget/9', { method: 'DELETE' });

    await budgetRepository.deleteByUserAndCategory(1, 2);
    expect(mockApi).toHaveBeenLastCalledWith('/expenses/budget/user/1/category/2', { method: 'DELETE' });
  });
});

describe('categoryRepository', () => {
  it('fetches global/user categories, creates, and deletes custom categories', async () => {
    await categoryRepository.create(3, { name: 'Pets' } as Parameters<typeof categoryRepository.create>[1]);
    expect(mockApi).toHaveBeenLastCalledWith('/categories/user/3', {
      method: 'POST',
      body: JSON.stringify({ name: 'Pets' }),
    });
    await categoryRepository.delete(7, 3);
    expect(mockApi).toHaveBeenLastCalledWith('/categories/7/user/3', { method: 'DELETE' });
  });

  it('combines global and user categories, handles partial failure, and throws on 401 or double failure', async () => {
    mockApi
      .mockResolvedValueOnce([{ id: 1, name: 'Food' }])
      .mockResolvedValueOnce([{ id: 2, name: 'Coffee' }]);
    const combined = await categoryRepository.getAllForUser(5);
    expect(combined).toEqual([
      { id: 1, name: 'Food', isCustom: false },
      { id: 2, name: 'Coffee', isCustom: true },
    ]);

    mockApi.mockRejectedValueOnce(new Error('global down')).mockResolvedValueOnce([{ id: 2, name: 'Coffee' }]);
    expect(await categoryRepository.getAllForUser(5)).toEqual([{ id: 2, name: 'Coffee', isCustom: true }]);

    mockApi.mockRejectedValueOnce({ status: 401 }).mockResolvedValueOnce([]);
    await expect(categoryRepository.getAllForUser(5)).rejects.toEqual({ status: 401 });

    mockApi.mockRejectedValueOnce(new Error('errA')).mockRejectedValueOnce(new Error('errB'));
    await expect(categoryRepository.getAllForUser(5)).rejects.toThrow('errA');
  });
});

describe('expenseRepository, incomeRepository, and savingsGoalRepository', () => {
  it('dispatches CRUD and recurring requests for expenses', async () => {
    const payload = { amount: 120, description: 'Tea' } as Parameters<typeof expenseRepository.create>[1];
    await expenseRepository.getByUserId(1);
    await expenseRepository.create(1, payload);
    await expenseRepository.createRecurring(1, payload);
    await expenseRepository.update(10, 1, payload);
    await expenseRepository.delete(10, 1);
    await expenseRepository.getRecurring(1);
    await expenseRepository.updateRecurring(4, { amount: 99 });
    await expenseRepository.deleteRecurring(4);
    expect(mockApi).toHaveBeenCalledTimes(8);
  });

  it('dispatches CRUD requests for incomes', async () => {
    const payload = { amount: 5000, source: 'Salary' } as Parameters<typeof incomeRepository.create>[1];
    await incomeRepository.getByUserId(1, { skipCache: true });
    await incomeRepository.create(1, payload);
    await incomeRepository.update(2, 1, payload);
    await incomeRepository.delete(2, 1);
    expect(mockApi).toHaveBeenCalledTimes(4);
    expect(mockApi).toHaveBeenLastCalledWith('/incomes/2/user/1', { method: 'DELETE' });
  });

  it('dispatches CRUD and deposit requests for savings goals', async () => {
    const payload = { name: 'Trip', targetAmount: 10000 } as Parameters<typeof savingsGoalRepository.create>[1];
    await savingsGoalRepository.getByUserId(1);
    await savingsGoalRepository.create(1, payload);
    await savingsGoalRepository.update(3, 1, payload);
    await savingsGoalRepository.deposit(3, 1, 250);
    expect(mockApi).toHaveBeenLastCalledWith('/savings/goals/3/deposit/user/1?amount=250', { method: 'POST' });
    await savingsGoalRepository.delete(3, 1);
    expect(mockApi).toHaveBeenLastCalledWith('/savings/goals/3/user/1', { method: 'DELETE' });
  });
});

describe('mlRepository', () => {
  it('returns offline telemetry fallback when /ml/health rejects', async () => {
    mockApi.mockRejectedValueOnce(new Error('offline'));
    const health = await mlRepository.getHealth();
    expect(health.status).toBe('offline');
    expect(health.auxiliary_models).toEqual({});
  });

  it('dispatches classify, merchant match, duplicate check, anomaly score, and forecast with explicit and default args', async () => {
    await mlRepository.getHealth();
    await mlRepository.classify('Swiggy order');
    expect(mockApi).toHaveBeenLastCalledWith('/ml/classify', {
      method: 'POST',
      body: JSON.stringify({ description: 'Swiggy order', top_n: 3 }),
    });
    await mlRepository.classify('Swiggy order', 2);
    expect(mockApi).toHaveBeenLastCalledWith('/ml/classify', {
      method: 'POST',
      body: JSON.stringify({ description: 'Swiggy order', top_n: 2 }),
    });
    await mlRepository.matchMerchant('AMZN');
    expect(mockApi).toHaveBeenLastCalledWith('/ml/merchants/match', {
      method: 'POST',
      body: JSON.stringify({ raw_merchant: 'AMZN', top_k: 5 }),
    });
    await mlRepository.matchMerchant('SWIGGY*123', 4);
    await mlRepository.checkDuplicates({ amount: 10 }, { amount: 10 });
    await mlRepository.scoreAnomalies([{ amount: 9999 }]);
    await mlRepository.forecastSpending([100, 200]);
    expect(mockApi).toHaveBeenLastCalledWith('/ml/forecast/spending', {
      method: 'POST',
      body: JSON.stringify({ daily_amounts: [100, 200], horizon_days: 30 }),
    });
    await mlRepository.forecastSpending([100, 200], 14);
    expect(mockApi).toHaveBeenLastCalledWith('/ml/forecast/spending', {
      method: 'POST',
      body: JSON.stringify({ daily_amounts: [100, 200], horizon_days: 14 }),
    });
  });
});
