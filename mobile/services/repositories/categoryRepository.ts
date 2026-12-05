/**
 * @file categoryRepository.ts
 * @description Encapsulated repository for category retrieval and management.
 * Adheres to Dependency Inversion Principle (DIP) and Single Responsibility Principle (SRP).
 */

import { apiRequest } from '../api';
import { Category, CategoryRequest } from '../../types/domain';

export const categoryRepository = {
  /**
   * Fetches system global categories.
   */
  async getGlobal(): Promise<Category[]> {
    return apiRequest<Category[]>('/categories/global');
  },

  /**
   * Fetches user custom categories.
   */
  async getByUserId(userId: number | string): Promise<Category[]> {
    return apiRequest<Category[]>(`/categories/user/${userId}`);
  },

  /**
   * Fetches combined global and user categories.
   */
  async getAllForUser(userId: number | string): Promise<Category[]> {
    const [globalRes, userRes] = await Promise.allSettled([
      this.getGlobal(),
      this.getByUserId(userId),
    ]);

    for (const res of [globalRes, userRes]) {
      if (res.status === 'rejected') {
        const err = res.reason as { status?: number } | undefined;
        if (err?.status === 401) throw res.reason;
      }
    }

    if (globalRes.status === 'rejected' && userRes.status === 'rejected') {
      throw globalRes.reason;
    }

    const globalList = globalRes.status === 'fulfilled' ? globalRes.value : [];
    const userList = userRes.status === 'fulfilled' ? userRes.value : [];

    const combined: Category[] = [
      ...globalList.map((g) => ({ ...g, isCustom: false })),
      ...userList.map((u) => ({ ...u, isCustom: true })),
    ];
    return combined;
  },

  /**
   * Creates a custom category for the user.
   */
  async create(userId: number | string, data: CategoryRequest): Promise<Category> {
    return apiRequest<Category>(`/categories/user/${userId}`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  /**
   * Deletes a user custom category.
   */
  async delete(id: number | string, userId: number | string): Promise<void> {
    return apiRequest<void>(`/categories/${id}/user/${userId}`, {
      method: 'DELETE',
    });
  },
};
